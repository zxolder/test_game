import * as THREE from 'three';
import { Rng, seedOf, fbm } from '../core/rng';
import { Creature } from '../creatures/creature';
import { SPECIES, Species } from '../creatures/species';
import { blocked } from './collision';
import { CHUNK, Terrain, forestness } from './terrain';
import { CAMP, zoneAt } from './zones';

// Wild creatures that roam the loaded chunks. Each chunk decides deterministically who lives there.

const RADIUS = 2;
export interface Wild { c: Creature; chunk: string; state: 'idle' | 'move' | 'flee' | 'watch'; t: number; battle?: boolean; raid?: boolean; shadow?: boolean; tx: number; tz: number; speed: number }

const byId = (id: string) => SPECIES.find(s => s.id === id)!;
function litRuins(): string[] { try { return JSON.parse(localStorage.getItem('bf.ruins') ?? '[]'); } catch { return []; } }
const TOWER = { x: CAMP.x + Math.cos(3.6) * 96, z: CAMP.z + Math.sin(3.6) * 96 };

function speciesFor(x: number, z: number, rng: Rng): Species {
  const f = forestness(x, z), dry = fbm(x * 0.04 + 90, z * 0.04 - 30), r0 = Math.hypot(x - CAMP.x, z - CAMP.z);
  const rim = Math.max(0, (r0 - 105) / 30), lit = litRuins();
  const w: [string, number][] = [
    ['emberfox', 0.5 + (0.5 - f)],
    ['mossshell', 0.3 + Math.max(0, f - 0.45) * 3],
    ['voltrhino', 0.2 + Math.max(0, 0.45 - dry) * 3],
    ['mushkin', 0.15 + Math.max(0, f - 0.5) * 4],
    ['dawnwing', 0.35 + Math.max(0, 0.5 - f)],
    ['bubblefrog', 0.1 + Math.max(0, dry - 0.55) * 4],
    ['windweasel', r0 > 35 && r0 < 85 ? 0.45 + Math.max(0, 0.4 - f) : 0.05],
    ['shardcrab', rim * 1.2],
    ['glowmoth', 0.06 + Math.max(0, f - 0.6) * 1.2],
    ['mossdeer', lit.includes('苔語古門') ? Math.max(0, f - 0.4) * 1.2 : 0],
    ['seraph', lit.includes('碎空之眼') && rim > 0.3 ? 0.08 : 0],
    ['stonehound', Math.hypot(x - TOWER.x, z - TOWER.z) < 22 ? 0.9 : 0],
  ];
  let r = rng.next() * w.reduce((s, [, v]) => s + v, 0);
  for (const [id, v] of w) { if ((r -= v) < 0) return byId(id); }
  return SPECIES[0];
}

export class Wildlife {
  list: Wild[] = [];
  private seen = new Set<string>();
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
        if (!this.terrain.isOpen(x, z) || Math.hypot(x - 6, z - 6) < 6) continue;
        const sp = speciesFor(x, z, rng);
        const [lo, hi] = zoneAt(x, z).lv, level = Math.min(hi, lo + (rng.next() < 0.35 ? 1 : 0));
        const c = new Creature(sp, { level, seed: seedOf(cx, cz, i), shiny: rng.next() < 0.03 });
        c.root.position.set(x, 0, z); c.root.rotation.y = rng.range(0, 6.28);
        this.scene.add(c.root);
        this.list.push({ c, chunk: key, state: 'idle', t: rng.range(0.5, 3), tx: x, tz: z, speed: 0 });
      }
    }
    // despawn far chunks
    this.list = this.list.filter(w => { if (near(w.chunk) || w.battle || w.raid) return true; w.c.dispose(); this.seen.delete(w.chunk); return false; });
    for (const key of [...this.seen]) if (!near(key)) this.seen.delete(key);

    for (const w of this.list) if (!w.battle) this.think(w, dt, time, player);
  }

  /** Night raiders: they walk straight at the camp instead of wandering. */
  spawn(sp: Species, level: number, x: number, z: number, fog = 0): Wild {
    const c = new Creature(sp, { level, seed: Math.floor(Math.random() * 1e6), fog });
    c.root.position.set(x, 0, z); this.scene.add(c.root);
    const w: Wild = { c, chunk: this.terrain.keyOf(x, z), state: 'move', t: 0, tx: x, tz: z, speed: 0, raid: true };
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
      if (d > 0.6) { turnTo(g, Math.atan2(mx, mz), dt * 5); const st = Math.min(d, dt * 1.3); p.x += mx / d * st; p.z += mz / d * st; speed = 1; }
      w.speed += (speed - w.speed) * Math.min(1, dt * 6); w.c.update(dt, time, w.speed); return;
    }
    const shy = sp.gait === 'trot';
    if (dd < (shy ? 3.2 : 2.2) && w.state !== 'flee' && player.y < 0.5) {
      if (sp.gait === 'stomp') { w.state = 'watch'; w.t = 1.5; }
      else {
        const tx = p.x + (dx / dd) * 4, tz = p.z + (dz / dd) * 4;
        if (this.terrain.isOpen(tx, tz)) { w.state = 'flee'; w.tx = tx; w.tz = tz; }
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
          if (this.terrain.isOpen(tx, tz)) { w.tx = tx; w.tz = tz; w.state = 'move'; break; }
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
