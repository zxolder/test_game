import * as THREE from 'three';
import { VoxelBuilder } from '../core/voxel';
import { Rng } from '../core/rng';
import { heightAt } from './height';
import { CAMP } from './zones';
import { SINK_R, sunkEast, sunkWest } from './sink';

/**
 * 島心衰退: once a half has sunk (its ground stops drawing, sink.ts), a few broken pieces of it float in the sky
 * just past the edge, slowly bobbing and turning, so it reads as "this broke away, you can't go there".
 * Kept to a handful per half so it doesn't get busy.
 */
interface Chunk { g: THREE.Group; y: number; ph: number; east: boolean }

export class SinkChunks {
  private list: Chunk[] = [];
  /** the broken edge of each half: an earth-and-rock cliff under the rim, narrowing downward */
  private walls: { g: THREE.Group; east: boolean }[] = [];
  constructor(scene: THREE.Scene) {
    const rng = new Rng(606);
    for (const east of [true, false]) for (let i = 0; i < 6; i++) {
      // spread over the half, near the edge so they are seen from where you can still stand
      const a = (east ? -Math.PI / 2 : Math.PI / 2) + (i + 0.5) / 6 * Math.PI + rng.range(-0.15, 0.15);
      const r = SINK_R + rng.range(6, 16), x = CAMP.x + Math.cos(a) * r, z = CAMP.z + Math.sin(a) * r;
      const vb = new VoxelBuilder(new Rng(700 + i + (east ? 0 : 50)));
      const w = rng.range(3.5, 6), d = rng.range(3, 5.5), s = 0.6;
      // a slab of ground: grass on top, earth below that narrows into a jagged point
      for (let lx = -w / 2; lx < w / 2; lx += s) for (let lz = -d / 2; lz < d / 2; lz += s) {
        const e = Math.max(Math.abs(lx) / (w / 2), Math.abs(lz) / (d / 2));
        if (e > 0.9 && rng.next() < 0.45) continue; // ragged rim
        vb.add(lx, 0, lz, s, rng.next() < 0.5 ? 0x6fa54a : 0x5e9440);
        const depth = Math.max(1, Math.round((1 - e) * rng.range(3, 6)));
        for (let k = 1; k <= depth; k++) vb.add(lx, -k * s, lz, s, k < 2 ? 0x7a5a3a : rng.next() < 0.3 ? 0x6a6660 : 0x5e4632);
      }
      if (rng.next() < 0.5) vb.add(rng.range(-w / 4, w / 4), s, rng.range(-d / 4, d / 4), s * 1.4, 0x8a867c); // a stone on top
      const g = vb.build(scene, { cast: false, sinkable: false });
      const y = heightAt(CAMP.x + Math.cos(a) * SINK_R, CAMP.z + Math.sin(a) * SINK_R) + rng.range(-2.5, 3);
      g.position.set(x, y, z); g.rotation.set(rng.range(-0.15, 0.15), rng.range(0, 6.28), rng.range(-0.15, 0.15));
      g.visible = false;
      this.list.push({ g, y, ph: rng.range(0, 6.28), east });
    }
    for (const east of [true, false]) {
      const vb = new VoxelBuilder(new Rng(east ? 811 : 812)), steps = Math.ceil(Math.PI * SINK_R / 1.4);
      for (let i = 0; i <= steps; i++) {
        const a = (east ? -Math.PI / 2 : Math.PI / 2) + i / steps * Math.PI;
        const top = heightAt(CAMP.x + Math.cos(a) * SINK_R, CAMP.z + Math.sin(a) * SINK_R) - 0.12;
        const depth = Math.max(3, Math.round(6 + 2.5 * Math.sin(a * 7) + 1.5 * Math.sin(a * 23 + 1) + rng.range(-0.6, 0.6))); // layers of 1.2 m, a wavy underside
        for (let k = 0; k < depth; k++) {
          const r = SINK_R + 0.4 - k * k * 0.1, x = CAMP.x + Math.cos(a) * r, z = CAMP.z + Math.sin(a) * r, w = Math.max(1.2, 2.8 - k * 0.2);
          const c = k === 0 ? 0x6a4a2e : k < 3 ? (rng.next() < 0.3 ? 0x6a6660 : 0x5e4632) : rng.next() < 0.5 ? 0x5a5650 : 0x4e4238;
          vb.add(x, top - 0.6 - k * 1.2, z, w, c, { sy: 1.2, jitter: 0.2 });
        }
      }
      const g = vb.build(scene, { cast: false, sinkable: false }); g.visible = false;
      this.walls.push({ g, east });
    }
  }
  update(time: number) {
    const e = sunkEast(), w = sunkWest();
    for (const o of this.walls) o.g.visible = o.east ? e : w;
    for (const c of this.list) {
      c.g.visible = c.east ? e : w; if (!c.g.visible) continue;
      c.g.position.y = c.y + Math.sin(time * 0.4 + c.ph) * 0.4;
      c.g.rotation.y += 0.0008;
    }
  }
}
