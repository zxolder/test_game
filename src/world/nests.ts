import * as THREE from 'three';
import { SPECIES } from '../creatures/species';
import { lordAptitude } from '../battle/aptitude';
import { heightAt } from './height';
import { TABLE, type Wild, type Wildlife } from './wildlife';
import { BIOMES, type BiomeId, zoneAt } from './zones';

// 巢主 (planning spec "巢主與天氣", kin count from the balance pass): one nest in the middle of every eco-zone
// except the camp slope, from day 2. The lord is the zone's main species at the zone's top level +1, 1.4x size
// with a crown, health x2.5, attack x1.2, aptitude A 70% / S 30%, contract odds −15%, with 1 kin of the same
// species at the zone's lowest level. Beaten or contracted: the nest is calm for 3 days (A/S odds x2 in the
// zone), then a new lord moves in. Placeholder look: a ring of stones and a crown of gold blocks.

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

  constructor(scene: THREE.Scene, private wild: Wildlife) {
    try { this.back = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* ignore */ }
    // the nests themselves: a ring of grey stones and a few bones
    const g = new THREE.Group(), stone = new THREE.MeshStandardMaterial({ color: 0x6e6a62, roughness: 1 }), box = new THREE.BoxGeometry(1, 1, 1);
    for (const n of NESTS) for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, x = n.x + Math.cos(a) * 3.2, z = n.z + Math.sin(a) * 3.2, s = 0.45 + (i % 3) * 0.15;
      const m = new THREE.Mesh(box, stone); m.scale.set(s, s * 0.8, s); m.position.set(x, heightAt(x, z) + s * 0.3, z); m.rotation.y = a; m.castShadow = true; g.add(m);
    }
    scene.add(g);
  }

  private has(b: BiomeId) { return this.day() >= Math.max(2, this.back[b] ?? 0); }
  /** Calm days after a lord fell: A/S odds x2 in that zone. */
  calm(b: BiomeId) { return (this.back[b] ?? 0) > this.day(); }

  update(player: THREE.Vector3) {
    for (const n of NESTS) {
      // spawn once per lord: a lord (or its kin) still around blocks the next one
      if (!this.has(n.biome) || this.spawned[n.biome] === (this.back[n.biome] ?? 0) || this.wild.list.some(w => w.lord === n.biome || w.kin === n.biome)) continue;
      if (Math.hypot(player.x - n.x, player.z - n.z) > 30) continue;
      this.spawned[n.biome] = this.back[n.biome] ?? 0;
      const sp = SPECIES.find(s => s.id === TABLE[n.biome][0])!, [lo, hi] = zoneAt(n.x, n.z).lv;
      const w = this.wild.spawnAt(sp, hi + 1, n.x, n.z, { lord: n.biome, apt: lordAptitude() });
      w.c.root.scale.multiplyScalar(1.4); (w.c as { height: number }).height *= 1.4;
      this.crown(w);
      this.wild.spawnAt(sp, lo, n.x + 2.5, n.z + 1.5, { kin: n.biome });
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
