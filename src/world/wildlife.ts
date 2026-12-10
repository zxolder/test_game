import { sunk } from './sink';
import * as THREE from 'three';
import { Rng, seedOf } from '../core/rng';
import { Creature } from '../creatures/creature';
import { SPECIES, Species } from '../creatures/species';
import { blocked } from './collision';
import { CHUNK, Terrain } from './terrain';
import { BiomeId, CAMP, biomeAt, zoneAt } from './zones';
import { weather, isWet } from './weather';
import { aptitude } from '../battle/aptitude';

// Wild creatures that roam the loaded chunks. Each chunk decides deterministically who lives there.

const RADIUS = 2;
export interface Wild { c: Creature; chunk: string; state: 'idle' | 'move' | 'flee' | 'watch'; t: number; battle?: boolean; raid?: boolean; shadow?: boolean; tx: number; tz: number; speed: number; home?: BiomeId; /** a cleared 霧蝕獸 that stayed: contract it with C, no fight */ tame?: boolean; /** raiders: where it came from, and a speed multiplier (a thief running off with loot) */ from?: { x: number; z: number }; fast?: number;
  /** placed by the tutorial (kept until beaten) */ tut?: boolean; /** aptitude rolled at spawn (fog days and calm nests raise A/S odds) */ apt?: number; /** a nest lord (巢主) of this eco-zone */ lord?: BiomeId; /** the lord's kin */ kin?: BiomeId; /** stays within r of this spot (a lord in its cave) */ anchor?: { x: number; z: number; r: number } }

const byId = (id: string) => SPECIES.find(s => s.id === id)!;
function litRuins(): string[] { try { return JSON.parse(localStorage.getItem('bf.ruins') ?? '[]'); } catch { return []; } }
const TOWER = { x: CAMP.x + Math.cos(3.6) * 96, z: CAMP.z + Math.sin(3.6) * 96 };

// Chapter 1 spawn table (planning spec): main 60%, second 30%, rare 10%. A slot whose condition (time of day,
// lit ruin, ...) isn't met goes to the main species. Rain and thunderstorms don't exist yet, so those rares wait.
type Slot = [string, (h: number, lit: string[]) => boolean];
const ok = () => true, never = () => false;
export const TABLE: Record<BiomeId, [string, Slot, Slot]> = {
  camp: ['mossshell', ['emberfox', ok], ['dawnwing', h => h >= 6 && h < 9]],
  wind: ['windweasel', ['emberfox', ok], ['dawnwing', ok]],
  moss: ['mossshell', ['mushkin', ok], ['mossdeer', (_, lit) => lit.includes('苔語古門')]],
  lake: ['bubblefrog', ['mossshell', ok], ['bubblefrog', never]],
  shroom: ['mushkin', ['glowmoth', h => h >= 18 || h < 6 || weather.now === 'fog'], ['shadecat', never]],
  thunder: ['voltrhino', ['shardcrab', ok], ['voltrhino', never]],
  rim: ['shardcrab', ['voltrhino', ok], ['seraph', (h, lit) => lit.includes('碎空之眼') && h >= 5 && h < 8]],
};

function speciesFor(x: number, z: number, rng: Rng, hour: number): Species {
  if (Math.hypot(x - TOWER.x, z - TOWER.z) < 22 && rng.next() < 0.5) return byId('stonehound');
  const b = biomeAt(x, z), [main, sec, rare] = TABLE[b], lit = litRuins(), r = rng.next();
  // weather: rain brings frogs everywhere (+15%); storms double the thunder rhinos and bring them to the hills too
  const w = rng.next();
  if (isWet() && w < 0.15) return byId('bubblefrog');
  if (weather.now === 'storm' && (b === 'wind' ? w < 0.3 : b === 'thunder' && r >= 0.6 && r < 0.9)) return byId('voltrhino');
  const slot = r < 0.6 ? null : r < 0.9 ? sec : rare;
  return byId(slot && slot[1](hour, lit) ? slot[0] : main);
}

export class Wildlife {
  list: Wild[] = [];
  private seen = new Set<string>();
  /** Hour of the day (set by the camp clock): some species only come out at dawn or at night. */
  hour: () => number = () => 12;
  day: () => number = () => 1;
  /** A/S odds multiplier for a spot (fog day, calm nest zone). */
  boost: (biome: BiomeId) => number = () => 1;
  constructor(private scene: THREE.Scene, private terrain: Terrain) {}

  update(dt: number, time: number, player: THREE.Vector3) {
    const pcx = Math.floor(player.x / CHUNK), pcz = Math.floor(player.z / CHUNK);
    const near = (key: string) => { const [cx, cz] = key.split(',').map(Number); return Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= RADIUS; };
    // spawn
    for (const { cx, cz, key } of this.terrain.loadedChunks()) {
      if (this.seen.has(key) || !near(key)) continue;
      this.seen.add(key);
      const rng = new Rng(seedOf(cx, cz, 3));
      const n = rng.int(0, 2);
      for (let i = 0; i < n; i++) {
        const x = cx * CHUNK + rng.range(1, CHUNK - 1), z = cz * CHUNK + rng.range(1, CHUNK - 1);
        if (!this.terrain.isOpen(x, z) || Math.hypot(x - 6, z - 6) < 6 || sunk(x, z)) continue;
        const sp = speciesFor(x, z, rng, this.hour());
        // day 1 near camp: no +1 (a gentler first day)
        const zn = zoneAt(x, z), [lo, hi] = zn.lv, up = rng.next() < 0.35 && (zn.tier >= 1 || this.day() >= 2);
        const level = Math.min(hi, lo + (up ? 1 : 0));
        const c = new Creature(sp, { level, seed: seedOf(cx, cz, i), shiny: rng.next() < 0.03 });
        c.root.position.set(x, 0, z); c.root.rotation.y = rng.range(0, 6.28);
        this.scene.add(c.root);
        this.list.push({ c, chunk: key, state: 'idle', t: rng.range(0.5, 3), tx: x, tz: z, speed: 0, home: biomeAt(x, z), apt: aptitude(c.seed, this.boost(biomeAt(x, z))) });
      }
    }
    // despawn far chunks
    // nest lords and their kin stay put (the nest spawns them once, not every time their chunk loads)
    // sunk ground (島心衰退): everything that lived there is gone
    this.list = this.list.filter(w => { if (!w.battle && !w.raid && !w.tame && sunk(w.c.root.position.x, w.c.root.position.z)) { w.c.dispose(); return false; } return true; });
    this.list = this.list.filter(w => { if (near(w.chunk) || w.battle || w.raid || w.lord || w.kin || w.tut) return true; w.c.dispose(); this.seen.delete(w.chunk); return false; });
    for (const key of [...this.seen]) if (!near(key)) this.seen.delete(key);

    for (const w of this.list) if (!w.battle) this.think(w, dt, time, player);
  }

  /** Night raiders: they walk straight at the camp instead of wandering. */
  spawn(sp: Species, level: number, x: number, z: number, fog = 0): Wild {
    const c = new Creature(sp, { level, seed: Math.floor(Math.random() * 1e6), fog });
    c.root.position.set(x, 0, z); this.scene.add(c.root);
    const w: Wild = { c, chunk: this.terrain.keyOf(x, z), state: 'move', t: 0, tx: x, tz: z, speed: 0, raid: true, from: { x, z } };
    this.list.push(w); return w;
  }

  /** A beast placed by the world (nest lords and their kin, frogs by rain puddles). */
  spawnAt(sp: Species, level: number, x: number, z: number, o: Partial<Wild> = {}): Wild {
    const c = new Creature(sp, { level, seed: Math.floor(Math.random() * 1e6), evolved: !!o.lord });
    c.root.position.set(x, 0, z); c.root.rotation.y = Math.random() * 6.28; this.scene.add(c.root);
    const home = biomeAt(x, z);
    const w: Wild = { c, chunk: this.terrain.keyOf(x, z), state: 'idle', t: 1 + Math.random() * 2, tx: x, tz: z, speed: 0, home, apt: aptitude(c.seed, this.boost(home)), ...o };
    this.list.push(w); return w;
  }

  /** Put an existing creature (a cleared 霧蝕獸 that stayed) into the wild as a calm, contractable beast. */
  adopt(c: Creature): Wild {
    const p = c.root.position;
    if (!c.root.parent) this.scene.add(c.root);
    const w: Wild = { c, chunk: this.terrain.keyOf(p.x, p.z), state: 'idle', t: 2, tx: p.x, tz: p.z, speed: 0, tame: true };
    this.list.push(w); return w;
  }

  /** Take a creature out of the wild (defeated or contracted); the caller owns its Creature now. */
  release(w: Wild) { this.list = this.list.filter(o => o !== w); }

  private think(w: Wild, dt: number, time: number, player: THREE.Vector3) {
    const g = w.c.root, p = g.position, sp = w.c.species;
    const dx = p.x - player.x, dz = p.z - player.z, dd = Math.hypot(dx, dz);
    if (w.raid) {
      const mx = w.tx - p.x, mz = w.tz - p.z, d = Math.hypot(mx, mz);
      let speed = 0;
      if (d > 0.6) { turnTo(g, Math.atan2(mx, mz), dt * 5); const st = Math.min(d, dt * 1.3 * (w.fast ?? 1)); p.x += mx / d * st; p.z += mz / d * st; speed = 1; }
      w.speed += (speed - w.speed) * Math.min(1, dt * 6); w.c.update(dt, time, w.speed); return;
    }
    const shy = sp.gait === 'trot' && !w.tame;
    // creatures stay in their own eco-zone
    const homeOk = (x: number, z: number) => w.anchor ? Math.hypot(x - w.anchor.x, z - w.anchor.z) < w.anchor.r : !w.home || biomeAt(x, z) === w.home;
    if (!w.tame && dd < (shy ? 3.2 : 2.2) && w.state !== 'flee' && player.y < 0.5) {
      if (sp.gait === 'stomp') { w.state = 'watch'; w.t = 1.5; }
      else {
        const tx = p.x + (dx / dd) * 4, tz = p.z + (dz / dd) * 4;
        if (this.terrain.isOpen(tx, tz) && homeOk(tx, tz)) { w.state = 'flee'; w.tx = tx; w.tz = tz; }
      }
    }
    let speed = 0;
    if (w.state === 'idle' || w.state === 'watch') {
      w.t -= dt;
      if (w.state === 'watch') turnTo(g, Math.atan2(-dx, -dz), dt * 4);
      if (w.t < 0) {
        w.state = 'idle';
        for (let k = 0; k < 6; k++) {
          const tx = p.x + (Math.random() - 0.5) * 8, tz = p.z + (Math.random() - 0.5) * 8;
          if (this.terrain.isOpen(tx, tz) && homeOk(tx, tz)) { w.tx = tx; w.tz = tz; w.state = 'move'; break; }
        }
        w.t = 1 + Math.random() * 4;
      }
    } else {
      const mx = w.tx - p.x, mz = w.tz - p.z, d = Math.hypot(mx, mz);
      turnTo(g, Math.atan2(mx, mz), dt * 6);
      const base = sp.gait === 'trot' ? 1.4 : sp.gait === 'plod' ? 0.45 : 0.8;
      speed = w.state === 'flee' ? (sp.gait === 'trot' ? 2 : 1.4) : 1;
      const step = Math.min(d, dt * base * speed * g.scale.x * 1.3);
      const nx = p.x + (mx / d) * step, nz = p.z + (mz / d) * step;
      if (d < 0.15 || blocked(nx, nz, 0, 0.3)) { w.state = 'idle'; w.t = 1 + Math.random() * 3; speed = 0; }
      else { p.x = nx; p.z = nz; }
    }
    w.speed += (speed - w.speed) * Math.min(1, dt * 6);
    w.c.update(dt, time, w.speed);
  }
}

function turnTo(g: THREE.Object3D, want: number, k: number) {
  let dr = want - g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
  g.rotation.y += dr * Math.min(1, k);
}
