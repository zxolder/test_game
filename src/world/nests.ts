import { sunk } from './sink';
import { lmOn } from './landmarks';
import * as THREE from 'three';
import { SPECIES } from '../creatures/species';
import { lordAptitude } from '../battle/aptitude';
import { addFlat, heightAt } from './height';
import { VoxelBuilder } from '../core/voxel';
import { Rng } from '../core/rng';
import { addCollider } from './collision';
import { ELEMENT_INFO } from '../creatures/species';
import type { Terrain } from './terrain';
import { weather } from './weather';
import { lordTitle } from './lordTitle';
import type { MapMark } from './mapIcons';
import { TABLE, type Wild, type Wildlife } from './wildlife';
import { BIOMES, CAMP, type BiomeId, zoneAt } from './zones';
import { perk } from './heroPerks';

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
interface Cave { n: typeof NESTS[number]; y: number; yaw: number; /** cave only */ roof?: THREE.Group; claw: THREE.MeshBasicMaterial; /** where the lord sits (local) */ throne: { x: number; z: number }; bubbles?: THREE.Mesh[]; crystal?: THREE.MeshBasicMaterial; /** swaying cloth strips, the sky-light shaft, the water ripple texture */ sway?: THREE.Group; shaft?: THREE.Group; ripple?: THREE.Texture }

export const NESTS: { biome: BiomeId; x: number; z: number }[] = [
  { biome: 'wind', x: 31.8, z: -49.3 }, { biome: 'moss', x: -49.3, z: 31.8 }, { biome: 'lake', x: 0.7, z: 66.8 },
  { biome: 'shroom', x: -82.3, z: -45 }, { biome: 'thunder', x: 63.3, z: 26.9 }, { biome: 'rim', x: -20, z: 153.7 },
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
  /** 菇林憶歌: true while the shroom nest is only 「沉睡的大蘑菇樹」 (no lord; grey, unlit cap) */
  sleep?: (b: BiomeId) => boolean;
  private capMat?: THREE.Material & { color: THREE.Color };
  /** world spot where the lord sits (story scenes use it) */
  throne(b: BiomeId) { const cv = this.caves.find(c => c.n.biome === b)!; return { ...this.toWorld(cv, cv.throne.x, cv.throne.z), y: cv.y }; }
  private crownMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x6a4a00, roughness: 0.4, metalness: 0.6 });

  private caves: Cave[] = [];
  /** two shared lights (a fixed light count keeps materials from recompiling): the cave's glow and the lord's */
  private caveLight = new THREE.PointLight(0xffffff, 0, 7, 1.6);
  private lordLight = new THREE.PointLight(0xffffff, 0, 4, 1.8);
  private mouthLight = new THREE.SpotLight(0xffe2b0, 0, 6, 0.3, 0.5, 1.4);
  private inCave: Cave | null = null;

  constructor(private scene: THREE.Scene, private wild: Wildlife, terrain: Terrain) {
    try { this.back = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* ignore */ }
    scene.add(this.caveLight, this.lordLight, this.mouthLight, this.mouthLight.target);
    // only the crab lives in a cave (by the cliff); the others get nests that suit them (art spec nest-spec-v2)
    // every nest sits on level ground (6 m fighting room around the throne)
    for (const n of NESTS) addFlat(n.x, n.z, n.biome === 'rim' ? 6 : 9);
    for (const n of NESTS) { terrain.clearings.push({ x: n.x, z: n.z, r: n.biome === 'rim' ? R + 1.5 : 9 }); this.caves.push(n.biome === 'rim' ? this.buildCave(n) : this.buildOpen(n)); }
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
      if (n.biome === 'wind' && y > 2 && Math.abs(x) < 0.5 && Math.abs(z + 0.4) < 0.5) return false; // the crack in the roof
      if ((x * x + z * z) / (R * R) + (Math.max(0, y) / H) ** 2 > 1) return false;
      if (y < 0) return true; // floor
      if ((x * x + (z + 0.4) ** 2) / (3 * 3) + (y / 2.7) ** 2 <= 1) return false; // the room (6 m across)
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
    const claw = new THREE.MeshBasicMaterial({ color: 0xff6a4a });
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.4), new THREE.MeshStandardMaterial({ color: L.dark, roughness: 0.95 }));
    st.position.set(-2.1, 0.7, R - 0.2); st.rotation.y = 0.2; st.castShadow = true; g.add(st);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.03), claw); m.position.set(-0.15 + i * 0.15, 0.1, 0.21); m.rotation.z = 0.35; st.add(m); }
    // the hill blocks you except at the mouth: boxes around the rim
    const cv: Cave = { n, y: y0, yaw, roof: rg, claw, throne: { x: 0, z: -1.1 } };
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.45) continue; // a = 0 is the mouth (+z)
      const p = this.toWorld(cv, Math.sin(a) * 3.7, Math.cos(a) * 3.7);
      addCollider(`nest-${n.biome}`, p.x - 0.8, p.x + 0.8, p.z - 0.8, p.z + 0.8, y0 - 1, y0 + 5);
    }
    this.decorate(cv, g);
    return cv;
  }

  private clawStone(g: THREE.Group, x: number, z: number, rock: number) {
    const claw = new THREE.MeshBasicMaterial({ color: 0xff6a4a });
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.4), new THREE.MeshStandardMaterial({ color: rock, roughness: 0.95 }));
    st.position.set(x, 0.7, z); st.rotation.y = 0.2; st.castShadow = true; g.add(st);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.03), claw); m.position.set(-0.15 + i * 0.15, 0.1, 0.21); m.rotation.z = 0.35; st.add(m); }
    return claw;
  }
  /** Open-air nests: tree stump, woven dome, lake island, giant mushroom ring, scorched stone circle. Local +z faces the camp. */
  private buildOpen(n: typeof NESTS[number]): Cave {
    const y0 = heightAt(n.x, n.z), yaw = Math.atan2(CAMP.x - n.x, CAMP.z - n.z), g = new THREE.Group();
    g.position.set(n.x, y0, n.z); g.rotation.y = yaw; this.scene.add(g);
    const b = new VoxelBuilder(new Rng(21)), f = new VoxelBuilder(new Rng(22)), rng = new Rng(n.x * 5 + n.z), U = 0.125;
    const cv: Cave = { n, y: y0, yaw, claw: undefined as unknown as THREE.MeshBasicMaterial, throne: { x: 0, z: 0 } };
    const wall = (r: number, w: number, gap: number) => { // colliders on a ring, leaving the front (+z) open
      for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < gap) continue;
        const p = this.toWorld(cv, Math.sin(a) * r, Math.cos(a) * r); addCollider(`nest-${n.biome}`, p.x - w, p.x + w, p.z - w, p.z + w, y0 - 1, y0 + 6); }
    };
    const disc = (r: number, color: number, y = 0.02, opacity = 1) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshStandardMaterial({ color, roughness: 0.95, transparent: opacity < 1, opacity })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; g.add(m); return m; };
    switch (n.biome) {
      case 'moss': { // hollow giant stump, 7 m across, 3 m tall, a 3 m split at the front
        disc(3, 0x4f7a3c, 0.03);
        for (let a = 0; a < Math.PI * 2; a += 0.09) {
          const d = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(d) < 0.44) continue;
          const h = 3 - Math.max(0, 0.6 - Math.abs(Math.abs(d) - 0.44)) * 1.5 + rng.range(-0.2, 0.2);
          for (let y = 0; y < h; y += 0.5) b.add(Math.sin(a) * 3.25, y + 0.25, Math.cos(a) * 3.25, 0.5, y + 0.5 >= h ? 0x5f8a48 : (Math.round(y * 2) % 3 ? 0x6b4a2e : 0x5a3e26), { sx: 0.6 });
        }
        for (let x = -1.25; x <= 1.26; x += 0.25) { const L = rng.range(0.4, 1); for (let d = 0; d < L; d += U) f.add(x, 2.6 - d, 3.3, U, d + U >= L ? 0xa7c86a : (Math.round(x * 4) % 2 ? 0x5c8f44 : 0x7fae4a)); }
        f.add(-1.5, 2.7, 3.3, U, 0x6b4a2e, { sx: 3.2 }); // the lintel the curtain hangs from
        for (let i = 0; i < 14; i++) { const a = rng.range(0, 6.28), r = rng.range(0.5, 2.8); f.add(Math.sin(a) * r, rng.range(0.05, 0.4), Math.cos(a) * r, U, 0xa7f08a, { glow: 1.5 }); }
        for (let i = 0; i < 6; i++) f.add(rng.range(-0.6, 0.6), 0.06 + i * 0.03, -0.6 + rng.range(-0.3, 0.3), U, 0x6a7a50, { sx: 0.4, sy: 0.06, sz: 0.3 }); // old shell plates = the bed
        for (let i = 0; i < 10; i++) { const a = rng.range(0.6, 5.7), r = rng.range(4, 6); b.add(Math.sin(a) * r, 0.2, Math.cos(a) * r, 0.5, 0x4f7a3c, { sx: 1, sy: 0.4 }); f.add(Math.sin(a) * r + 0.3, 0.5, Math.cos(a) * r, U, 0x3f6e35, { sx: 0.5, sy: U, sz: 0.2 }); }
        wall(3.25, 0.6, 0.44); cv.throne = { x: 0, z: -0.6 };
        cv.claw = this.clawStone(g, -1.9, 4.2, 0x555c4e);
        break;
      }
      case 'wind': { // grass mat 12 m across; a woven half-dome nest at the back; wind-chime poles at the corners
        disc(6, 0x9bb85a, 0.03);
        for (let a = 0; a < Math.PI; a += 0.12) for (let e = 0; e < Math.PI / 2; e += 0.16) {
          const x = Math.cos(a) * Math.cos(e) * 1.5, y = Math.sin(e) * 2, z = -3 - Math.sin(a) * Math.cos(e) * 1.5;
          if (Math.abs(x) < 0.6 && y < 1.2 && Math.sin(a) > 0.8) continue; // the opening
          f.add(x, y + 0.1, z, 0.25, (Math.round(a * 8 + e * 6) % 2) ? 0xc8a868 : 0xa88a4e);
        }
        for (let i = 0; i < 5; i++) f.add(rng.range(-0.4, 0.4), 0.1, -3 + rng.range(-0.4, 0.4), U, [0xfff3b0, 0xcfe7f2, 0xe8b048][i % 3], { glow: 1.3 });
        const sw = new THREE.Group();
        for (const [sx, sz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
          b.add(sx, 1.5, sz, 0.15, 0x6d5238, { sy: 3 }); f.add(sx, 2.9, sz, U, 0x6d5238, { sx: 0.8 });
          for (let i = 0; i < 3; i++) f.add(sx - 0.3, 2.75 - i * 0.15, sz, U, i === 2 ? 0xdff3ff : 0xcfe7f2, i === 2 ? { glow: 1.4 } : {});
          const cl = new VoxelBuilder(new Rng(3)), cg = new THREE.Group(); cg.position.set(sx + 0.3, 2.85, sz);
          cl.add(0, -0.3, 0, U, (sx + sz) % 8 ? 0xd8513e : 0xf4ead8, { sy: 0.6, sz: 0.04 }); cl.build(cg, { tex: true }); sw.add(cg);
        }
        g.add(sw); cv.sway = sw;
        cv.throne = { x: 0, z: -1.6 };
        cv.claw = this.clawStone(g, -2, 5.6, 0x7d6a44);
        break;
      }
      case 'lake': { // a round pond 16 m across, an 8 m grass island, stepping stones from the shore
        const water = new THREE.Mesh(new THREE.RingGeometry(4, 8, 40), new THREE.MeshStandardMaterial({ color: 0x4f8fb0, transparent: true, opacity: 0.85, roughness: 0.12 }));
        water.rotation.x = -Math.PI / 2; water.position.y = 0.04; g.add(water);
        disc(4, 0x6f9a5a, 0.06);
        b.add(0, 0.3, -0.4, 0.5, 0x8a9a9c, { sx: 1.6, sy: 0.6, sz: 1.4 }); // the throne stone
        for (let z = 8.4; z > 4; z -= 1.1) b.add(rng.range(-0.15, 0.15), 0.08, z, 0.9, 0x9aa4a6, { sy: 0.16 });
        for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.35) continue; const x = Math.sin(a) * 3.9, z = Math.cos(a) * 3.9, h = rng.range(0.8, 1.2); for (let y = 0; y < h; y += U) f.add(x, y + U / 2, z, U, 0x8aa65a); f.add(x, h + U / 2, z, U, 0x7a5a3a); }
        for (let i = 0; i < 5; i++) { const a = rng.range(0, 6.28), r = rng.range(5, 7.5); f.add(Math.sin(a) * r, 0.06, Math.cos(a) * r, U, 0x5c9a4a, { sx: 0.5, sy: 0.03, sz: 0.5 }); if (i < 2) f.add(Math.sin(a) * r, 0.14, Math.cos(a) * r, U, 0xe68aa0); }
        const bm = new THREE.MeshStandardMaterial({ color: 0xbfe8f4, transparent: true, opacity: 0.35, roughness: 0.05 });
        cv.bubbles = Array.from({ length: 5 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), bm); const a = i * 1.3; m.position.set(Math.sin(a) * 5.5, 0.4, Math.cos(a) * 5.5); m.userData.t = i * 0.7; g.add(m); return m; });
        // the water itself is not walkable: colliders on the ring, leaving the stepping stones
        for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.3) continue;
          for (const rr of [5, 6.5]) { const p = this.toWorld(cv, Math.sin(a) * rr, Math.cos(a) * rr); addCollider(`nest-${n.biome}`, p.x - 0.7, p.x + 0.7, p.z - 0.7, p.z + 0.7, y0 - 1, y0 + 6); } }
        cv.throne = { x: 0, z: -0.4 };
        cv.claw = this.clawStone(g, -1.3, 8.9, 0x4a5e62);
        break;
      }
      case 'shroom': { // a ring of glowing mushrooms 14 m across; a 6 m poison mushroom in the middle
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + rng.range(-0.1, 0.1), x = Math.sin(a) * 7, z = Math.cos(a) * 7, c = i % 2 ? 0x6ff0e0 : 0xc58cf0;
          f.add(x, 0.15, z, U, 0xd8e8e0, { sy: 0.3 }); f.add(x, 0.36, z, 0.4, c, { glow: 1.5, sy: U }); }
        b.add(1.6, 2.5, -1.6, 0.5, 0xe8dcc8, { sx: 0.9, sy: 5, sz: 0.9 }); // stem, off to one side so the lord sits under the cap
        const capB = new VoxelBuilder(new Rng(9));
        for (let a = 0; a < Math.PI * 2; a += 0.2) for (let r = 0; r < 3; r += 0.5) {
          const y = 5.4 - (r / 3) ** 2 * 1.1; capB.add(1.6 + Math.sin(a) * r, y, -1.6 + Math.cos(a) * r, 0.5, (Math.round(a * 3 + r * 2) % 7 === 0) ? 0xf4ead8 : 0x9a3a6a);
        }
        { const cg = capB.build(g, { tex: true }), mesh = cg.children[0] as THREE.Mesh; mesh.material = (mesh.material as THREE.Material).clone(); this.capMat = mesh.material as THREE.Material & { color: THREE.Color }; }
        for (let i = 0; i < 6; i++) { const a = rng.range(0, 6.28), r = rng.range(1, 2.8), L = rng.range(0.4, 1.2); for (let d = 0; d < L; d += U) f.add(1.6 + Math.sin(a) * r, 4.3 - d, -1.6 + Math.cos(a) * r, U, 0xe8dcc8); }
        for (let i = 0; i < 30; i++) { const a = rng.range(0, 6.28), r = rng.range(0, 6); f.add(Math.sin(a) * r, 0.03, Math.cos(a) * r, 0.08, i % 2 ? 0x6ff0e0 : 0xc58cf0, { glow: 1.2, sy: 0.03 }); }
        const st = this.toWorld(cv, 1.6, -1.6); addCollider(`nest-${n.biome}`, st.x - 0.5, st.x + 0.5, st.z - 0.5, st.z + 0.5, y0 - 1, y0 + 6);
        cv.throne = { x: -0.2, z: -0.4 };
        cv.claw = this.clawStone(g, -1.6, 7.6, 0x3a2c36);
        break;
      }
      case 'thunder': { // a scorched hollow 12 m across, six black pillars around, a thunder crystal cluster in the middle
        disc(6, 0x3a3230, 0.03);
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, x = Math.sin(a) * 6.5, z = Math.cos(a) * 6.5, h = rng.range(2.5, 4);
          b.add(x, h / 2, z, 0.5, 0x2b2626, { sx: 0.6, sy: h, sz: 0.6 });
          for (let k = 0; k < 3; k++) f.add(x - Math.sin(a) * 0.31, 0.7 + k * 0.7, z - Math.cos(a) * 0.31, U, 0xf2d45a, { glow: 1.6, sx: 0.4, sz: 0.04 });
          const p = this.toWorld(cv, x, z); addCollider(`nest-${n.biome}`, p.x - 0.4, p.x + 0.4, p.z - 0.4, p.z + 0.4, y0 - 1, y0 + 6); }
        const cr = new VoxelBuilder(new Rng(5));
        for (let i = 0; i < 5; i++) cr.add(rng.range(-0.4, 0.4), rng.range(0.3, 0.6), -2.2 + rng.range(-0.3, 0.3), 0.25, 0xf2d45a, { glow: 1.6, sy: rng.range(0.6, 1.2) });
        const cg = cr.build(g); cv.crystal = (cg.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
        cv.throne = { x: 0, z: -0.6 };
        cv.claw = this.clawStone(g, -1.8, 7.2, 0x2b2626);
        break;
      }
    }
    if (b.count) b.build(g, { tex: true }); if (f.count) f.build(g, { tex: true });
    return cv;
  }

  private has(b: BiomeId) { return this.day() >= Math.max(2, this.back[b] ?? 0); }
  /** Calm days after a lord fell: A/S odds x2 in that zone. */
  calm(b: BiomeId) { return (this.back[b] ?? 0) > this.day(); }

  /** Inside a cave: the hill's top fades out and it is darker (×0.45 light). */
  get inside() { return !!this.inCave; }
  /** Mouth decorations per zone (art spec supplement), 0.125 m blocks; origin = top of the arch. */
  private decorate(cv: Cave, g: THREE.Group) {
    const f = new VoxelBuilder(new Rng(11)), rng = new Rng(cv.n.x * 7 + 3), U = 0.125, ay = 2.2, az = 4.1;
    const arch = (x: number) => 1.5 + 0.7 * Math.sqrt(Math.max(0, 1 - (x / 1.25) ** 2));
    const col = (x: number, y0: number, h: number, z: number, c: number, glow?: number) => { for (let y = 0; y < h; y += U) f.add(x, y0 + y + U / 2, z, U, c, glow ? { glow } : {}); };
    switch (cv.n.biome) {
      case 'rim':
        for (const [x, z] of [[-0.5, az - 0.4], [0.55, az - 0.6]]) for (let i = 0; i < 6; i++) f.add(x + (i % 2) * 0.5 - 0.25, ay + 0.55 + Math.floor(i / 2) * 0.0, z + (i % 3) * 0.5 - 0.5, 0.5, 0x9aa0ac);
        for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
          const h = rng.range(0.5, 0.9), x = sx * (1.7 + i * 0.15), z = az + 0.4 + i * 0.12, c = i % 2 ? 0x8fe3f2 : 0xb79cf5;
          f.add(x, h / 2, z, 0.25, c, { glow: 1.4, sy: h }); f.add(x, h + 0.06, z, 0.18, 0xe8fbff, { glow: 1.8 });
        }
        break;
    }
    if (f.count) f.build(g, { tex: true });
  }

  update(player: THREE.Vector3, dt = 0.016) {
    const t = performance.now() / 1000;
    for (const cv of this.caves) {
      if (cv.sway) cv.sway.children.forEach(o => { o.rotation.x = Math.sin(t * Math.PI) * 0.15; });
      if (cv.shaft) { cv.shaft.visible = weather.now !== 'fog'; cv.shaft.children[1].position.y = Math.sin(t * 0.5) * 0.15; }
      if (cv.ripple) cv.ripple.offset.x = t * 0.1;
      cv.bubbles?.forEach(m => { const k = ((t * 0.12 + m.userData.t) % 1); m.position.y = 0.3 + k * 2.4; m.scale.setScalar(0.6 + k * 0.6); (m.material as THREE.Material).opacity = 0.35 * (1 - k); });
      if (cv.crystal) cv.crystal.color.setScalar(weather.now === 'storm' && Math.sin(t * 7) > 0.97 ? 3 : 1.6);
    }
    let near: Cave | null = null, nd = 18;
    for (const cv of this.caves) {
      if (!cv.roof) { cv.claw.color.setHex(this.has(cv.n.biome) ? 0xff6a4a : 0x8fe07a); continue; }
      const d = Math.hypot(player.x - cv.n.x, player.z - cv.n.z); if (d < nd) { nd = d; near = cv; }
      cv.claw.color.setHex(this.has(cv.n.biome) ? 0xff6a4a : 0x8fe07a);
    }
    this.inCave = near && nd < 3.4 ? near : null;
    for (const cv of this.caves) {
      if (!cv.roof) continue;
      const show = cv !== this.inCave, mats = cv.roof.userData.mats as THREE.Material[];
      for (const m of mats) { m.transparent = true; m.opacity += ((show ? 1 : 0) - m.opacity) * Math.min(1, dt * 6); }
      cv.roof.visible = mats[0].opacity > 0.03;
    }
    if (near) { const L = LOOK[near.n.biome], p = this.toWorld(near, 0, -0.4); this.caveLight.color.setHex(L.glow[0]); this.caveLight.position.set(p.x, near.y + 1.6, p.z); this.caveLight.intensity = 3; }
    else this.caveLight.intensity = 0;
    // warm light slanting in through the mouth (greyer and weaker in bad weather)
    if (near) {
      const bad = weather.now !== 'sun', a = this.toWorld(near, 0, 5.6), b = this.toWorld(near, 0, 1.2);
      this.mouthLight.position.set(a.x, near.y + 4.2, a.z); this.mouthLight.target.position.set(b.x, near.y, b.z);
      this.mouthLight.color.setHex(bad ? 0xc8d4e0 : 0xffe2b0); this.mouthLight.intensity = bad ? 2.5 : 5;
    } else this.mouthLight.intensity = 0;
    const lord = near && this.wild.list.find(w => w.lord === near!.n.biome);
    if (lord) { const q = lord.c.root.position; this.lordLight.color.set(ELEMENT_INFO[lord.c.species.element].color); this.lordLight.position.set(q.x, q.y + lord.c.height + 0.6, q.z); this.lordLight.intensity = 1.6; }
    else this.lordLight.intensity = 0;
    const dozing = !!this.sleep?.('shroom');
    this.capMat?.color.setScalar(dozing ? 0.5 : 1);
    if (dozing) for (const w of this.wild.list.filter(o => (o.lord === 'shroom' || o.kin === 'shroom') && !o.battle && !o.rotKing)) { this.wild.release(w); w.c.dispose(); }
    for (const n of NESTS) {
      if (n.biome === 'shroom' && dozing) continue;
      // spawn once per lord: a lord (or its kin) still around blocks the next one
      if (!this.has(n.biome) || this.spawned[n.biome] === (this.back[n.biome] ?? 0) || this.wild.list.some(w => w.lord === n.biome || w.kin === n.biome)) continue;
      if (Math.hypot(player.x - n.x, player.z - n.z) > 30 || sunk(n.x, n.z)) continue;
      this.spawned[n.biome] = this.back[n.biome] ?? 0;
      const sp = SPECIES.find(s => s.id === TABLE[n.biome][0][0])!, [lo, hi] = zoneAt(n.x, n.z).lv;
      const cv = this.caves.find(c => c.n === n)!, bed = this.toWorld(cv, cv.throne.x, cv.throne.z), door = this.toWorld(cv, cv.throne.x + 2, cv.throne.z + 0.6);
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

  /** Nest icons on the maps: a lord at home or calm (shown from day 2); the lord's title shows on hover. */
  markers(): MapMark[] {
    if (this.day() < 2) return [];
    return NESTS.map(n => n.biome === 'shroom' && this.sleep?.('shroom') ? { x: n.x, z: n.z, cat: 'nest' as const, icon: 'nest_calm' as const, always: lmOn('lookout'), name: '沉睡的大蘑菇樹（螢菇林）' } : this.has(n.biome)
      ? { x: n.x, z: n.z, cat: 'nest' as const, icon: 'nest_on' as const, always: perk('eye') || lmOn('lookout'), /* 慧眼 / 觀景台: lords show through the fog */ name: `${lordTitle(n.biome)}（${BIOMES[n.biome].name}巢穴）` }
      : { x: n.x, z: n.z, cat: 'nest' as const, icon: 'nest_calm' as const, always: lmOn('lookout'), name: `${BIOMES[n.biome].name}巢穴（平靜中）` });
  }
}
