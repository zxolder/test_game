import * as THREE from 'three';
import { SPECIES } from '../creatures/species';
import { lordAptitude } from '../battle/aptitude';
import { heightAt } from './height';
import { VoxelBuilder } from '../core/voxel';
import { Rng } from '../core/rng';
import { addCollider } from './collision';
import { ELEMENT_INFO } from '../creatures/species';
import type { Terrain } from './terrain';
import { TABLE, type Wild, type Wildlife } from './wildlife';
import { BIOMES, CAMP, type BiomeId, zoneAt } from './zones';

// 巢主 (planning spec "巢主與天氣", kin count from the balance pass): one nest in the middle of every eco-zone
// except the camp slope, from day 2. The lord is the zone's main species at the zone's top level +1, 1.4x size
// with a crown, health x2.5, attack x1.2, aptitude A 70% / S 30%, contract odds −15%, with 1 kin of the same
// species at the zone's lowest level. Beaten or contracted: the nest is calm for 3 days (A/S odds x2 in the
// zone), then a new lord moves in. Each nest is a real cave (art spec nest-cave-spec.md, option A): a voxel
// hill 9 m across with an arched mouth facing the camp and a room 4–5 m deep; the hill's top fades away while
// you are inside. Light inside comes from the zone's glowing things; the lord gets a faint light of its own.

/** per zone: rock main / dark, top surface, glow colour (art spec table) */
const LOOK: Record<string, { rock: number; dark: number; top: number; glow: number[] }> = {
  moss: { rock: 0x7a8270, dark: 0x555c4e, top: 0x5f8a48, glow: [0xa7f08a] },
  wind: { rock: 0xb09a6a, dark: 0x7d6a44, top: 0x9bb85a, glow: [0xfff0c0] },
  lake: { rock: 0x6f8a8c, dark: 0x4a5e62, top: 0x6f9a5a, glow: [0x7fe0f0] },
  shroom: { rock: 0x5a4652, dark: 0x3a2c36, top: 0x4a3e4e, glow: [0x6ff0e0, 0xc58cf0] },
  thunder: { rock: 0x3a3230, dark: 0x2b2626, top: 0x5a4a3a, glow: [0xf2d45a] },
  rim: { rock: 0x8d93a0, dark: 0x545a66, top: 0x8d93a0, glow: [0x8fe3f2, 0xb79cf5] },
};
const R = 4.6, H = 4.6, V = 0.5;
interface Cave { n: typeof NESTS[number]; y: number; yaw: number; roof: THREE.Group; claw: THREE.MeshStandardMaterial }

export const NESTS: { biome: BiomeId; x: number; z: number }[] = [
  { biome: 'wind', x: 31.8, z: -49.3 }, { biome: 'moss', x: -49.3, z: 31.8 }, { biome: 'lake', x: 0.7, z: 66.8 },
  { biome: 'shroom', x: -82.3, z: -45 }, { biome: 'thunder', x: 63.3, z: 26.9 }, { biome: 'rim', x: -38.1, z: 127.2 },
];
const KEY = 'bf.nests';
export interface LordEvent { biome: BiomeId; species: string; how: 'ko' | 'contract'; day: number }

export class Nests {
  /** day the nest has a lord again (0 = from day 2 as usual) */
  private back: Partial<Record<BiomeId, number>> = {};
  /** which lord generation is already out (keyed by its return day): never spawn the same lord twice */
  private spawned: Partial<Record<BiomeId, number | undefined>> = {};
  day: () => number = () => 1;
  /** Fired when a lord is knocked out or contracted (for commissions later). Also sent as a 'bf:lord' DOM event. */
  onLordDown?: (e: LordEvent) => void;
  private crownMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x6a4a00, roughness: 0.4, metalness: 0.6 });

  private caves: Cave[] = [];
  /** two shared lights (a fixed light count keeps materials from recompiling): the cave's glow and the lord's */
  private caveLight = new THREE.PointLight(0xffffff, 0, 7, 1.6);
  private lordLight = new THREE.PointLight(0xffffff, 0, 4, 1.8);
  private inCave: Cave | null = null;

  constructor(private scene: THREE.Scene, private wild: Wildlife, terrain: Terrain) {
    try { this.back = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* ignore */ }
    scene.add(this.caveLight, this.lordLight);
    for (const n of NESTS) { terrain.clearings.push({ x: n.x, z: n.z, r: R + 1.5 }); this.caves.push(this.buildCave(n)); }
  }

  /** local cave space (mouth towards +z) to world */
  private toWorld(cv: Cave, lx: number, lz: number) {
    const c = Math.cos(cv.yaw), s = Math.sin(cv.yaw);
    return { x: cv.n.x + lx * c + lz * s, z: cv.n.z - lx * s + lz * c };
  }
  private buildCave(n: typeof NESTS[number]): Cave {
    const L = LOOK[n.biome], y0 = heightAt(n.x, n.z), yaw = Math.atan2(CAMP.x - n.x, CAMP.z - n.z);
    const solid = (x: number, y: number, z: number) => {
      if (y < -1) return true;
      if ((x * x + z * z) / (R * R) + (Math.max(0, y) / H) ** 2 > 1) return false;
      if (y < 0) return true; // floor
      if ((x * x + (z + 0.4) ** 2) / (2.7 * 2.7) + (y / 2.7) ** 2 <= 1) return false; // the room
      if (z > 0 && Math.abs(x) <= 1.25 && y < 1.5 + 0.7 * Math.sqrt(Math.max(0, 1 - (x / 1.25) ** 2))) return false; // the arched mouth
      return true;
    };
    const walls = new VoxelBuilder(new Rng(7)), roof = new VoxelBuilder(new Rng(8)), rng = new Rng(n.x * 13 + n.z);
    const N = Math.ceil(R / V);
    for (let i = -N; i <= N; i++) for (let k = -2; k <= Math.ceil(H / V); k++) for (let j = -N; j <= N; j++) {
      const x = i * V, y = k * V + V / 2, z = j * V;
      if (!solid(x, y, z) || y < -0.5) continue;
      const up = !solid(x, y + V, z), open = up || !solid(x + V, y, z) || !solid(x - V, y, z) || !solid(x, y, z + V) || !solid(x, y, z - V) || !solid(x, y - V, z);
      if (!open) continue;
      const inside = (x * x + (z + 0.4) ** 2) < 2.9 * 2.9 && y < 2.9;
      const col = y < 0 ? (inside ? L.dark : L.top) : up && !inside ? L.top : (k % 3 === 0 ? L.dark : L.rock);
      const b = y > 2.2 && x * x + z * z < 3.4 * 3.4 ? roof : walls;
      b.add(x, y, z, V, z > R - 1 && Math.abs(x) < 2 && !up ? L.dark : col, { jitter: 0.1 });
    }
    // glowing things inside, a nest bed at the back, a few bones
    for (let i = 0; i < 7; i++) {
      const a = rng.range(-2.6, 2.6) + Math.PI, x = Math.sin(a) * 2.3, z = Math.cos(a) * 2.3 - 0.4;
      walls.add(x, rng.range(0.15, 1.8), z, rng.range(0.14, 0.26), L.glow[i % L.glow.length], { glow: 1.6 });
    }
    walls.add(0, 0.08, -1.1, 1.3, 0x6a5232, { sy: 0.16 }); walls.add(0, 0.2, -1.1, 0.9, 0x8a6a3e, { sy: 0.1 });
    for (let i = 0; i < 4; i++) walls.add(rng.range(-1.6, 1.6), 0.05, rng.range(-1.2, 1.6), 0.1, 0xe8e0c8, { sx: 0.4, sy: 0.08 });
    const g = new THREE.Group(); g.position.set(n.x, y0, n.z); g.rotation.y = yaw; this.scene.add(g);
    walls.build(g, { tex: true }); const rg = roof.build(g, { tex: true });
    // claw-mark stone left of the mouth: red = lord at home, green = calm
    const claw = new THREE.MeshStandardMaterial({ color: L.rock, emissive: 0xff6a4a, emissiveIntensity: 0.8, roughness: 0.9 });
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.4), claw); st.position.set(-2.1, 0.7, R - 0.2); st.rotation.y = 0.2; st.castShadow = true; g.add(st);
    // the hill blocks you except at the mouth: boxes around the rim
    const cv: Cave = { n, y: y0, yaw, roof: rg, claw };
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.45) continue; // a = 0 is the mouth (+z)
      const p = this.toWorld(cv, Math.sin(a) * 3.7, Math.cos(a) * 3.7);
      addCollider(`nest-${n.biome}`, p.x - 0.8, p.x + 0.8, p.z - 0.8, p.z + 0.8, y0 - 1, y0 + 5);
    }
    return cv;
  }

  private has(b: BiomeId) { return this.day() >= Math.max(2, this.back[b] ?? 0); }
  /** Calm days after a lord fell: A/S odds x2 in that zone. */
  calm(b: BiomeId) { return (this.back[b] ?? 0) > this.day(); }

  /** Inside a cave: the hill's top fades out and it is darker (×0.45 light). */
  get inside() { return !!this.inCave; }
  update(player: THREE.Vector3, dt = 0.016) {
    let near: Cave | null = null, nd = 18;
    for (const cv of this.caves) {
      const d = Math.hypot(player.x - cv.n.x, player.z - cv.n.z); if (d < nd) { nd = d; near = cv; }
      cv.claw.emissive.setHex(this.has(cv.n.biome) ? 0xff6a4a : 0x8fe07a);
    }
    this.inCave = near && nd < 3.4 ? near : null;
    for (const cv of this.caves) {
      const show = cv !== this.inCave, mats = cv.roof.userData.mats as THREE.Material[];
      for (const m of mats) { m.transparent = true; m.opacity += ((show ? 1 : 0) - m.opacity) * Math.min(1, dt * 6); }
      cv.roof.visible = mats[0].opacity > 0.03;
    }
    if (near) { const L = LOOK[near.n.biome], p = this.toWorld(near, 0, -0.4); this.caveLight.color.setHex(L.glow[0]); this.caveLight.position.set(p.x, near.y + 1.6, p.z); this.caveLight.intensity = 3; }
    else this.caveLight.intensity = 0;
    const lord = near && this.wild.list.find(w => w.lord === near!.n.biome);
    if (lord) { const q = lord.c.root.position; this.lordLight.color.set(ELEMENT_INFO[lord.c.species.element].color); this.lordLight.position.set(q.x, q.y + lord.c.height + 0.6, q.z); this.lordLight.intensity = 1.6; }
    else this.lordLight.intensity = 0;
    for (const n of NESTS) {
      // spawn once per lord: a lord (or its kin) still around blocks the next one
      if (!this.has(n.biome) || this.spawned[n.biome] === (this.back[n.biome] ?? 0) || this.wild.list.some(w => w.lord === n.biome || w.kin === n.biome)) continue;
      if (Math.hypot(player.x - n.x, player.z - n.z) > 30) continue;
      this.spawned[n.biome] = this.back[n.biome] ?? 0;
      const sp = SPECIES.find(s => s.id === TABLE[n.biome][0])!, [lo, hi] = zoneAt(n.x, n.z).lv;
      const cv = this.caves.find(c => c.n === n)!, bed = this.toWorld(cv, 0, -1.1), door = this.toWorld(cv, 0.6, 2.6);
      const w = this.wild.spawnAt(sp, hi + 1, bed.x, bed.z, { lord: n.biome, apt: lordAptitude(), anchor: { ...bed, r: 1.2 } });
      w.c.root.scale.multiplyScalar(1.4); (w.c as { height: number }).height *= 1.4;
      this.crown(w);
      this.wild.spawnAt(sp, lo, door.x, door.z, { kin: n.biome, anchor: { ...door, r: 1.2 } });
    }
  }
  private crown(w: Wild) {
    const g = new THREE.Group(), k = w.c.root.scale.x, box = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.42), this.crownMat); g.add(ring);
    for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17], [0, -0.2], [0, 0.2], [-0.2, 0], [0.2, 0]]) { const p = new THREE.Mesh(box, this.crownMat); p.position.set(x, 0.09, z); g.add(p); }
    g.position.y = w.c.height / k + 0.12; g.userData.crown = true; w.c.root.add(g);
  }

  /** The battle reports a fallen or contracted lord. */
  down(w: Wild, how: 'ko' | 'contract') {
    if (!w.lord) return;
    const day = this.day(); this.back[w.lord] = day + 3;
    try { localStorage.setItem(KEY, JSON.stringify(this.back)); } catch { /* ignore */ }
    const e: LordEvent = { biome: w.lord, species: w.c.species.id, how, day };
    this.onLordDown?.(e); dispatchEvent(new CustomEvent('bf:lord', { detail: e }));
    w.c.root.children.filter(o => o.userData.crown).forEach(o => o.removeFromParent());
    // a contracted lord joins at normal size
    if (how === 'contract') { w.c.root.scale.multiplyScalar(1 / 1.4); (w.c as { height: number }).height /= 1.4; }
  }

  /** Claw marks on the maps: red = a lord lives there, green = calm (shown from day 2). */
  markers() {
    if (this.day() < 2) return [];
    return NESTS.map(n => ({ x: n.x, z: n.z, lit: false, color: this.has(n.biome) ? '#ff5a4a' : '#7cd38a', shape: 'claw' as const, name: `${BIOMES[n.biome].name}巢穴` }));
  }
}
