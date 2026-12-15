import { FOG_HUE } from '../creatures/pixelBeast';
import { glowLights } from '../world/landmarks';
import { heightAt } from '../world/height';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { SPECIES, WILD_SPECIES } from '../creatures/species';
import type { Battle } from '../battle/battle';
import type { Explore } from '../world/explore';
import type { Wild, Wildlife } from '../world/wildlife';
import { isWet } from '../world/weather';
import { CAMP, zoneAt } from '../world/zones';

// 荒夜: being out in the wild after dark. Away from the camp and any torch the fog closes in to a few
// metres and shadow beasts keep coming. A torch (T) makes a safe circle; the homing feather (H) takes
// you straight back to the campfire.

const CAMP_R = 16, TORCH_R = 7.5, MAX_TORCH = 3;
interface Torch { g: THREE.Group; l: THREE.PointLight; x: number; z: number; ph: number; /** seconds left (rain: it burns out; dry nights: till dawn) */ life: number }

export class WildNight {
  inWild = false;
  private torches: Torch[] = [];
  private pool: THREE.PointLight[] = [];
  private lantern = new THREE.PointLight(0xffc27a, 0, 9, 1.5);
  private shadows: Wild[] = [];
  private timer = 10;
  private count = 0;
  private gloom = 0;
  private warned = false;
  private rings = new Map<Wild, THREE.Mesh>();
  private ringGeo = new THREE.RingGeometry(0.5, 0.9, 24).rotateX(-Math.PI / 2);
  private ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9a4aff).multiplyScalar(1.6), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });

  constructor(private scene: THREE.Scene, private wild: Wildlife, private explore: Explore, private battle: Battle,
    private player: { p: THREE.Vector3 }, private ui: { toast(t: string, c: string): void; banner(t: string, s: string): void; fadeTo(fn: () => void): void }) {
    // lights are created up front: changing the number of lights recompiles every material
    scene.add(this.lantern);
    for (let i = 0; i < MAX_TORCH; i++) { const l = new THREE.PointLight(0xff9a40, 0, 12, 1.4); scene.add(l); this.pool.push(l); }
    addEventListener('keydown', e => {
      if (e.code === 'KeyT') this.placeTorch();
      if (e.code === 'KeyH') this.feather();
    });
  }

  private placeTorch() {
    if (this.battle.active) return;
    if (this.explore.inv.wood < 2) return this.ui.toast('木材不夠（火把要 2 木材）', '#ff8a7a');
    this.explore.spend('wood', 2);
    if (this.torches.length >= MAX_TORCH) this.drop(this.torches.shift()!);
    const { x, z } = this.player.p, vb = new VoxelBuilder(new Rng(5));
    vb.add(0, 0.55, 0, 0.12, 0x6a4024, { sy: 1.1 });
    vb.add(0, 1.12, 0, 0.2, 0x3a2a1a, { sy: 0.1 });
    vb.add(0, 1.26, 0, 0.18, 0xffb040, { glow: 2.6 });
    vb.add(0.03, 1.42, 0.02, 0.11, 0xffe080, { glow: 3.2 });
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; vb.add(Math.cos(a) * 0.32, 0.06, Math.sin(a) * 0.32, 0.16, 0x7a7068); }
    const gy = heightAt(x + 0.6, z + 0.3), g = vb.build(this.scene); g.position.set(x + 0.6, gy, z + 0.3);
    const l = this.pool.find(o => !this.torches.some(t => t.l === o))!;
    l.position.set(x + 0.6, gy + 1.6, z + 0.3);
    this.torches.push({ g, l, x: x + 0.6, z: z + 0.3, ph: Math.random() * 9, life: isWet() ? 150 : Infinity });
    this.ui.toast('點起火把：周圍的影獸不敢靠近（木材 -2）', '#ffd27a');
  }
  private drop(t: Torch) { t.l.intensity = 0; disposeGroup(t.g); }

  /** Set by the camp: use a 歸巢羽 from the bag if there is one. */
  useFeather?: () => boolean;
  private feather() {
    if (this.battle.active) return;
    if (Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) < CAMP_R) return;
    const own = this.useFeather?.() ?? false;
    if (!own && this.explore.inv.crystal < 1) return this.ui.toast('歸巢羽要 1 晶石', '#ff8a7a');
    if (!own) this.explore.spend('crystal', 1);
    this.ui.fadeTo(() => { this.player.p.set(CAMP.x + 0.5, 0, CAMP.z + 2.8); });
    this.ui.toast(`歸巢羽帶你回到營火旁（${own ? '歸巢羽' : '晶石'} -1）`, '#bfe6ff');
  }

  private safe(x: number, z: number) {
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP_R) return true;
    return this.torches.some(t => Math.hypot(x - t.x, z - t.z) < TORCH_R) || glowLights.some(g => Math.hypot(x - g.x, z - g.z) < g.r); // 發光菇叢 (AN)
  }

  /** Dawn: torches burn out and the shadows fade away. */
  morning() {
    this.torches.forEach(t => this.drop(t)); this.torches = [];
    for (const w of this.shadows) if (!w.battle) { this.wild.release(w); w.c.dispose(); }
    this.shadows = []; this.count = 0; this.timer = 10; this.warned = false;
    this.rings.forEach(r => r.removeFromParent()); this.rings.clear();
  }

  update(dt: number, time: number, dark: number, night: boolean) {
    const p = this.player.p;
    this.inWild = night && !this.safe(p.x, p.z);
    this.gloom += ((this.inWild ? 1 : 0) - this.gloom) * Math.min(1, dt * 1.5);
    this.battle.noRegen = this.inWild;

    // the player always carries a small lantern; it is the only light out in the wild
    this.lantern.position.set(p.x, p.y + 1.7, p.z);
    this.lantern.intensity = 4.5 * dark;
    this.lantern.distance = this.inWild ? 6.5 : 9;
    for (const t of [...this.torches]) if ((t.life -= dt) <= 0) { this.drop(t); this.torches.splice(this.torches.indexOf(t), 1); this.ui.toast('雨把火把澆熄了', '#ffd27a'); }
    for (const t of this.torches) t.l.intensity = 9 * Math.max(0.35, dark) * (0.88 + Math.sin(time * 11 + t.ph) * 0.07 + Math.sin(time * 19 + t.ph) * 0.05);

    // shadow beasts
    this.shadows = this.shadows.filter(w => this.wild.list.includes(w));
    for (const [w, r] of this.rings) if (!this.shadows.includes(w)) { r.removeFromParent(); this.rings.delete(w); }
    if (this.inWild && !this.battle.active) {
      if (!this.warned) { this.warned = true; this.ui.banner('荒夜', '沒有光的地方，影獸會不斷襲擊。T 點火把（木材 2）· H 歸巢羽回營（晶石 1）'); }
      this.timer -= dt;
      if (this.timer < 0) { this.timer = 30; this.summon(); }
    }
    for (const w of this.shadows) {
      if (w.battle) continue;
      const q = w.c.root.position;
      if (this.safe(p.x, p.z) || !night) {
        // the light pushes them back into the dark
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1;
        w.tx = q.x + dx / d * 3; w.tz = q.z + dz / d * 3;
      } else { w.tx = p.x; w.tz = p.z; }
      const r = this.rings.get(w); if (r) { r.position.set(q.x, 0.06, q.z); r.scale.setScalar(1 + Math.sin(time * 4) * 0.12); }
    }
  }

  private summon() {
    const p = this.player.p, a = Math.random() * Math.PI * 2, d = 9;
    const [, hi] = zoneAt(p.x, p.z).lv, lv = Math.min(6, hi + Math.floor(this.count / 2));
    const pool = WILD_SPECIES.filter(s => (s.rarity ?? 0) < 2 || s.id === 'shadecat');
    const r = Math.random(), sp = r < 0.3 ? SPECIES.find(s => s.id === 'shadecat')! : r < 0.5 ? SPECIES.find(s => s.id === 'mushkin')! : pool[Math.floor(Math.random() * pool.length)];
    const w = this.wild.spawn(sp, lv, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, FOG_HUE[1]);
    w.shadow = true; (w.c as { name: string }).name = '影·' + w.c.name;
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat); this.scene.add(ring); this.rings.set(w, ring);
    this.shadows.push(w); this.count++;
    this.ui.toast(`黑暗中有東西靠近了…（${w.c.name} Lv${lv}）`, '#c9a0ff');
  }
}
