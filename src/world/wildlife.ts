import { FOG_HUE } from '../creatures/pixelBeast';
import { sunk } from './sink';
import * as THREE from 'three';
import { Rng, seedOf } from '../core/rng';
import { Creature } from '../creatures/creature';
import { SPECIES, Species } from '../creatures/species';
import { blocked } from './collision';
import { CHUNK, Terrain } from './terrain';
import { BiomeId, CAMP, biomeAt, zoneAt } from './zones';
import { weather, isWet } from './weather';
import { aptitude, shinyFloor } from '../battle/aptitude';
import { dexSee } from '../dex';

// Wild creatures that roam the loaded chunks. Each chunk decides deterministically who lives there.

const RADIUS = 2;
export interface Wild { c: Creature; chunk: string; state: 'idle' | 'move' | 'flee' | 'watch'; t: number; battle?: boolean; raid?: boolean; shadow?: boolean; tx: number; tz: number; speed: number; home?: BiomeId; /** a cleared 霧蝕獸 that stayed: contract it with C, no fight */ tame?: boolean; /** raiders: where it came from, and a speed multiplier (a thief running off with loot) */ from?: { x: number; z: number }; fast?: number;
  /** placed by the tutorial (kept until beaten) */ tut?: boolean; /** aptitude rolled at spawn (fog days and calm nests raise A/S odds) */ apt?: number; /** a nest lord (巢主) of this eco-zone */ lord?: BiomeId; /** the lord's kin */ kin?: BiomeId; /** stays within r of this spot (a lord in its cave) */ anchor?: { x: number; z: number; r: number }; /** the tower's guardian / the legendary at the cloud falls (fixed encounters) */ guard?: 'tower' | 'seraph'; /** 野怪成群 (numbers AC-2): a pack follower keeps within 3 m of its leader */ lead?: Wild; /** 遺跡試煉: no drops, no contract, never stays behind; guardian health × */ trial?: boolean; hpMul?: number;
  /** 菇林憶歌: 腐傘之王 and its adds; a lord's own title */ rotKing?: boolean; rotAdd?: boolean; title?: string }

const byId = (id: string) => SPECIES.find(s => s.id === id)!;
function litRuins(): string[] { try { return JSON.parse(localStorage.getItem('bf.ruins') ?? '[]'); } catch { return []; } }

// Chapter 1 spawn table (numbers line V): up to four weighted slots per zone. A slot whose condition (time of
// day, lit ruin, weather, ...) isn't met gives its weight to the first one (the zone's main species).
type Slot = [string, number, ((h: number, lit: string[]) => boolean)?];
const night = (h: number) => h >= 18 || h < 6;
export const TABLE: Record<BiomeId, Slot[]> = {
  camp: [['mossshell', 45], ['fluffbun', 30], ['emberfox', 20], ['dawnwing', 5, h => h >= 6 && h < 9]],
  wind: [['windweasel', 45], ['fluffbun', 25], ['emberfox', 15], ['dawnwing', 15]],
  moss: [['mossshell', 45], ['mushkin', 25], ['bubblefrog', 20], ['mossdeer', 10, (_, lit) => lit.includes('苔語古門')]],
  lake: [['rippleduck', 40], ['bubblefrog', 30], ['tideshell', 20], ['mossshell', 10]],
  shroom: [['mossshell', 45], ['mushkin', 30], ['glowmoth', 25, h => night(h) || weather.now === 'fog']],
  thunder: [['staticmouse', 45], ['voltrhino', 30], ['shardcrab', 25]],
  rim: [['shardcrab', 45], ['voltrhino', 30], ['staticmouse', 25]],
};
/** the tower's guardian (stonehound) stands here; a few more roam within 22 m */
export const TOWER = { x: CAMP.x + Math.cos(3.6) * 96, z: CAMP.z + Math.sin(3.6) * 96 };

function speciesFor(x: number, z: number, rng: Rng, hour: number): Species {
  if (Math.hypot(x - TOWER.x, z - TOWER.z) < 22 && rng.next() < 0.1) return byId('stonehound');
  const b = biomeAt(x, z), lit = litRuins(), r = rng.next();
  // weather: rain brings frogs everywhere (+15%); storms double the thunder rhinos and bring them to the hills too
  const w = rng.next();
  if (isWet() && w < 0.15) return byId('bubblefrog');
  if (weather.now === 'storm' && b === 'wind' && w < 0.3) return byId('voltrhino');
  const slots = TABLE[b].map(([id, wt, cond]) => [id, cond && !cond(hour, lit) ? 0 : wt * (id === 'tideshell' && isWet() ? 2 : 1) * (id === 'voltrhino' && weather.now === 'storm' ? 2 : 1)] as [string, number]);
  slots[0][1] += TABLE[b].reduce((s, [, wt, cond]) => s + (cond && !cond(hour, lit) ? wt : 0), 0);
  const tot = slots.reduce((s, x) => s + x[1], 0); let k = r * tot;
  for (const [id, wt] of slots) { if ((k -= wt) < 0) return byId(id); }
  return byId(slots[0][0]);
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
        // 野怪成群 (numbers AC): the middle ring sometimes brings a second beast, the outer ring and 碎空之緣 always come in 2–3
        const zn = zoneAt(x, z), extra = zn.tier === 1 ? (rng.next() < 0.4 ? 1 : 0) : zn.tier >= 2 ? (rng.next() < 0.6 ? 1 : 2) : 0;
        let leader: Wild | undefined;
        for (let j = 0; j <= extra; j++) {
          let bx = x, bz = z;
          if (j) { const a = rng.range(0, 6.28), r = rng.range(1.4, 2.8); bx = x + Math.cos(a) * r; bz = z + Math.sin(a) * r; if (!this.terrain.isOpen(bx, bz) || sunk(bx, bz)) continue; }
          const sp = speciesFor(bx, bz, rng, this.hour());
          // day 1 near camp: no +1 (a gentler first day)
          const [lo, hi] = zn.lv, up = rng.next() < 0.35 && (zn.tier >= 1 || this.day() >= 2);
          const level = Math.min(hi, lo + (up ? 1 : 0));
          const c = new Creature(sp, { level, seed: seedOf(cx, cz, j ? 100 + i * 4 + j : i), shiny: rng.next() < 0.03 });
          c.root.position.set(bx, 0, bz); c.root.rotation.y = rng.range(0, 6.28);
          this.scene.add(c.root);
          const w: Wild = { c, chunk: key, state: 'idle', t: rng.range(0.5, 3), tx: bx, tz: bz, speed: 0, home: biomeAt(bx, bz), apt: shinyFloor(aptitude(c.seed, this.boost(biomeAt(bx, bz))), c.seed, c.shiny), lead: leader };
          this.list.push(w); if (!j) leader = w;
        }
      }
    }
    // despawn far chunks
    // nest lords and their kin stay put (the nest spawns them once, not every time their chunk loads)
    // sunk ground (島心衰退): everything that lived there is gone
    this.list = this.list.filter(w => { if (!w.battle && !w.raid && !w.tame && sunk(w.c.root.position.x, w.c.root.position.z)) { w.c.dispose(); return false; } return true; });
    this.list = this.list.filter(w => { if (near(w.chunk) || w.battle || w.raid || w.lord || w.kin || w.tut || w.guard) return true; w.c.dispose(); this.seen.delete(w.chunk); return false; });
    for (const key of [...this.seen]) if (!near(key)) this.seen.delete(key);

    this.towerGuard(player);
    if ((this.seeT -= dt) <= 0) { this.seeT = 0.5; for (const w of this.list) if (!w.raid && w.c.root.position.distanceTo(player) < 14) dexSee(w.c.species.id); }
    for (const w of this.list) if (!w.battle) this.think(w, dt, time, player);
  }

  /** 沉眠晶塔: one stonehound always guards it; once it is gone (beaten or contracted) a new one comes 3 days later */
  private hadGuard = false;
  private seeT = 0;
  private towerGuard(player: THREE.Vector3) {
    if (this.list.some(w => w.guard === 'tower')) { this.hadGuard = true; return; }
    const next = +(localStorage.getItem('bf.guard') ?? 0);
    if (this.hadGuard) { this.hadGuard = false; try { localStorage.setItem('bf.guard', String(this.day() + 3)); } catch { /* ignore */ } return; }
    if (this.day() < next || Math.hypot(player.x - TOWER.x, player.z - TOWER.z) > 60) return;
    const a = Math.atan2(CAMP.z - TOWER.z, CAMP.x - TOWER.x), x = TOWER.x + Math.cos(a) * 6, z = TOWER.z + Math.sin(a) * 6;
    this.spawnAt(byId('stonehound'), zoneAt(x, z).lv[1], x, z, { guard: 'tower', anchor: { x, z, r: 5 } });
  }

  /** Night raiders: they walk straight at the camp instead of wandering. */
  spawn(sp: Species, level: number, x: number, z: number, fog = 0): Wild {
    const c = new Creature(sp, { level, seed: Math.floor(Math.random() * 1e6), fog });
    c.root.position.set(x, 0, z); this.scene.add(c.root);
    const w: Wild = { c, chunk: this.terrain.keyOf(x, z), state: 'move', t: 0, tx: x, tz: z, speed: 0, raid: true, from: { x, z } };
    this.list.push(w); return w;
  }

  /** A beast placed by the world (nest lords and their kin, frogs by rain puddles). */
  spawnAt(sp: Species, level: number, x: number, z: number, o: Partial<Wild> = {}, fog = false): Wild {
    // nest lords can come shiny too (3%, same as the wild)
    const c = new Creature(sp, { level, seed: Math.floor(Math.random() * 1e6), evolved: !!o.lord, shiny: !!o.lord && !o.rotKing && !fog && Math.random() < 0.03, ...(fog ? { fog: FOG_HUE[1] } : {}) });
    c.root.position.set(x, 0, z); c.root.rotation.y = Math.random() * 6.28; this.scene.add(c.root);
    const home = biomeAt(x, z);
    const w: Wild = { c, chunk: this.terrain.keyOf(x, z), state: 'idle', t: 1 + Math.random() * 2, tx: x, tz: z, speed: 0, home, apt: aptitude(c.seed, this.boost(home)), ...o }; w.apt = shinyFloor(w.apt!, c.seed, c.shiny);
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
    // a pack follower whose leader is gone (beaten, contracted) is on its own; one that strayed past 3 m heads back
    if (w.lead && !this.list.includes(w.lead)) w.lead = undefined;
    const lp = w.lead?.c.root.position;
    if (lp && w.state === 'idle' && Math.hypot(lp.x - p.x, lp.z - p.z) > 3) w.t = -1;
    if (w.state === 'idle' || w.state === 'watch') {
      w.t -= dt;
      if (w.state === 'watch') turnTo(g, Math.atan2(-dx, -dz), dt * 4);
      if (w.t < 0) {
        w.state = 'idle';
        for (let k = 0; k < 6; k++) {
          const tx = lp ? lp.x + (Math.random() - 0.5) * 3.2 : p.x + (Math.random() - 0.5) * 8, tz = lp ? lp.z + (Math.random() - 0.5) * 3.2 : p.z + (Math.random() - 0.5) * 8;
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
