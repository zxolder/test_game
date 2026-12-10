import { addFlat } from './height';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';
import { addCollider } from './collision';
import type { Explore } from './explore';
import type { Terrain } from './terrain';
import { CAMP } from './zones';
import { sunk } from './sink';

// Ancient beacon ruins: the island's exploration goals. Each one sends a beam of light into the sky,
// dim violet while dormant, gold once you light it (F), so they double as landmarks to steer by.

const SITES: { name: string; a: number; r: number }[] = [
  { name: '風鈴石環', a: 0.6, r: 52 },
  { name: '苔語古門', a: 2.2, r: 78 },
  { name: '沉眠晶塔', a: 3.6, r: 96 },
  { name: '雷鳴祭壇', a: 4.9, r: 110 },
  { name: '碎空之眼', a: 5.8, r: 132 },
];
const beamGeo = new THREE.CylinderGeometry(0.7, 0.7, 70, 16, 1, true).translate(0, 35, 0);
const beamTex = (() => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 64; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,1)');
  x.fillStyle = g; x.fillRect(0, 0, 1, 64); return new THREE.CanvasTexture(c);
})();

interface Site { name: string; x: number; z: number; lit: boolean; beam: THREE.Mesh }

export class Ruins {
  sites: Site[] = [];
  private prompt = document.createElement('div');
  private near: Site | null = null;

  constructor(scene: THREE.Scene, terrain: Terrain, private explore: Explore, private ui: { toast(t: string, c: string): void }) {
    let lit: string[] = [];
    try { lit = JSON.parse(localStorage.getItem('bf.ruins') ?? '[]'); } catch { /* ignore */ }
    this.prompt.className = 'prompt'; document.body.appendChild(this.prompt);
    for (const s of SITES) {
      const x = CAMP.x + Math.cos(s.a) * s.r, z = CAMP.z + Math.sin(s.a) * s.r, rng = new Rng(Math.round(s.r * 7));
      terrain.clearings.push({ x, z, r: 7.5 }); addFlat(x, z, 8);
      const vb = new VoxelBuilder(rng);
      // cracked flagstone floor
      for (let gx = -4; gx <= 4; gx++) for (let gz = -4; gz <= 4; gz++) if (gx * gx + gz * gz < 19 && rng.next() > 0.12)
        vb.add(gx * 0.8, 0.04, gz * 0.8, 0.78, rng.pick([0x9a968c, 0x8a867c, 0xa8a498, 0x7e7a72]), { sy: 0.1 });
      // a ring of broken pillars
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2, px = Math.cos(a) * 4.6, pz = Math.sin(a) * 4.6, h = rng.range(0.8, 3.4);
        for (let y = 0; y < h; y += 0.5) vb.add(px, y + 0.25, pz, 0.62 - y * 0.03, rng.pick([0xb0ab9e, 0x9e998c, 0xc0bbae]), { sy: 0.5 });
        if (h > 2.6) vb.add(px * 1.05, h + 0.15, pz * 1.05, 0.7, 0x5f9a3a, { sy: 0.2 }); // moss cap
        else vb.add(px + rng.range(-1, 1), 0.2, pz + rng.range(-1, 1), 0.4, 0x9e998c); // fallen chunk
        addCollider(`ruin-${s.name}`, x + px - 0.4, x + px + 0.4, z + pz - 0.4, z + pz + 0.4);
      }
      // the obelisk with its sleeping crystal
      for (let y = 0; y < 2.2; y += 0.4) vb.add(0, y + 0.2, 0, 0.9 - y * 0.15, 0x6e6a7a, { sy: 0.4 });
      for (const [ox, oz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) vb.add(ox, 1.3, oz, 0.08, 0x9d7cff, { glow: 1.6, sy: 1.6 });
      vb.add(0, 2.75, 0, 0.5, 0xc8b4ff, { glow: 2.2 });
      addCollider(`ruin-${s.name}`, x - 0.55, x + 0.55, z - 0.55, z + 0.55);
      const g = vb.build(scene, { cutout: true }); g.position.set(x, 0, z);
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      beam.position.set(x, 2.6, z); beam.renderOrder = 3; scene.add(beam);
      const site = { name: s.name, x, z, lit: lit.includes(s.name), beam };
      this.paint(site); this.sites.push(site);
    }
    addEventListener('keydown', e => { if (e.code === 'KeyF' && this.near && !this.near.lit) this.light(this.near); });
  }

  get count() { return this.sites.filter(s => s.lit).length; }

  private paint(s: Site) {
    const m = s.beam.material as THREE.MeshBasicMaterial;
    m.color.set(s.lit ? 0xffd27a : 0x9d7cff).multiplyScalar(s.lit ? 1.1 : 0.55);
    s.beam.scale.set(s.lit ? 1.6 : 1, 1, s.lit ? 1.6 : 1);
  }

  private light(s: Site) {
    s.lit = true; this.paint(s);
    try { localStorage.setItem('bf.ruins', JSON.stringify(this.sites.filter(o => o.lit).map(o => o.name))); } catch { /* ignore */ }
    this.explore.give('crystal', 6); this.explore.give('stone', 6);
    this.ui.toast(`點亮了${s.name}（${this.count} / ${this.sites.length}）：晶石 +6、石材 +6`, '#ffe7a0');
    const n = this.count; if (n <= 5) setTimeout(() => this.ui.toast(`拿到前代契約師的日記第 ${n} 頁，回舊屋書桌讀`, '#e8d8b0'), 1800);
  }

  update(p: THREE.Vector3, cam: THREE.Camera, time: number) {
    this.near = null;
    for (const s of this.sites) {
      (s.beam.material as THREE.MeshBasicMaterial).opacity = 0.75 + Math.sin(time * 1.5 + s.x) * 0.2;
      s.beam.visible = !sunk(s.x, s.z); // sunk with its ground: no beam standing in the sky
      if (!s.beam.visible) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) < 2.6) this.near = s;
    }
    const n = this.near;
    if (n) {
      const v = new THREE.Vector3(n.x, 3.6, n.z).project(cam);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = `<b>${n.name}</b><br>${n.lit ? '<small>已點亮</small>' : '<kbd>F</kbd> 點亮遺跡'}<br><small>島上遺跡 ${this.count} / ${this.sites.length}</small>`;
    } else this.prompt.style.display = 'none';
  }
}
