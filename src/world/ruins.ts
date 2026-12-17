import { addFlat } from './height';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';
import { addCollider } from './collision';
import type { Explore } from './explore';
import type { Terrain } from './terrain';
import { CAMP, zoneAt } from './zones';
import { sunk } from './sink';
import { TABLE, type Wild, type Wildlife } from './wildlife';
import { SPECIES } from '../creatures/species';
import type { Battle } from '../battle/battle';

// Ancient beacon ruins: the island's exploration goals. Each one sends a beam of light into the sky,
// dim violet while dormant, gold once you light it (F), so they double as landmarks to steer by.

// 12/15 (planning): the near ruin sits in 雷石荒原 and the far one in 風鈴丘陵, so their names were swapped
// (old saves map by position, see the constructor).
// 遺跡試煉 (planning pacing plan A, numbers AL): fog wave → fog wave → the guardian, a day fight with no healing in
// between; one ruin a day (the island's heart charges overnight). Fixed by ruin, not by day.
interface Trial { w1: [number, number]; g: string; glv: number; hp: number }
const SITES: { name: string; a: number; r: number; t: Trial }[] = [
  // 數值 AP (12/17): one fog wave, then the guardian — easier than a nest lord, leaves strength for the boss night
  { name: '雷鳴祭壇', a: 0.6, r: 52, t: { w1: [2, 1], g: 'staticmouse', glv: 2, hp: 1.2 } },
  { name: '苔語古門', a: 2.2, r: 78, t: { w1: [3, 2], g: 'mossshell', glv: 3, hp: 1.3 } },
  { name: '沉眠晶塔', a: 3.6, r: 96, t: { w1: [3, 3], g: 'stonehound', glv: 4, hp: 1.3 } },
  { name: '風鈴石環', a: 4.9, r: 110, t: { w1: [3, 4], g: 'windweasel', glv: 5, hp: 2.0 } },
  { name: '碎空之眼', a: 5.8, r: 132, t: { w1: [3, 5], g: 'shardcrab', glv: 6, hp: 1.3 } },
];
const beamGeo = new THREE.CylinderGeometry(0.7, 0.7, 70, 16, 1, true).translate(0, 35, 0);
const beamTex = (() => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 64; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,1)');
  x.fillStyle = g; x.fillRect(0, 0, 1, 64); return new THREE.CanvasTexture(c);
})();

interface Site { name: string; x: number; z: number; lit: boolean; beam: THREE.Mesh; t: Trial; ready?: boolean }

export class Ruins {
  sites: Site[] = [];
  private prompt = document.createElement('div');
  private near: Site | null = null;

  constructor(scene: THREE.Scene, terrain: Terrain, private explore: Explore, private ui: { toast(t: string, c: string): void }) {
    let lit: string[] = [];
    try { lit = JSON.parse(localStorage.getItem('bf.ruins') ?? '[]'); } catch { /* ignore */ }
    // the 風鈴石環 ⇄ 雷鳴祭壇 name swap: an old save's lit names follow their position
    try { if (!localStorage.getItem('bf.ruinSwap')) { lit = lit.map(n => n === '風鈴石環' ? '雷鳴祭壇' : n === '雷鳴祭壇' ? '風鈴石環' : n); localStorage.setItem('bf.ruins', JSON.stringify(lit)); localStorage.setItem('bf.ruinSwap', '1'); } } catch { /* ignore */ }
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
      const site = { name: s.name, x, z, lit: lit.includes(s.name), beam, t: s.t };
      this.paint(site); this.sites.push(site);
    }
    addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat && this.near && !this.near.lit) this.challenge(this.near); });
  }

  get count() { return this.sites.filter(s => s.lit).length; }
  /** the next ruin to aim for: the easiest one still dark (SITES run easy → hard) that has not sunk */
  get next(): Site | null { return this.sites.find(s => !s.lit && !sunk(s.x, s.z)) ?? null; }

  /** set by the world: the battle, the wildlife and the day */
  hook?: { battle: Battle; wild: Wildlife; day(): number };
  private lastDay() { try { return +(localStorage.getItem('bf.ruinDay') ?? '0'); } catch { return 0; } }
  /** a ruin can be tried today: none lit today yet (the first one any time) */
  /** ruins lit today (bf.ruinDay is the day, bf.ruinN how many that day) */
  litToday() { try { return this.hook && this.lastDay() === this.hook.day() ? +(localStorage.getItem('bf.ruinN') ?? '1') : 0; } catch { return 0; } }
  /** 企劃 12/17: one a day, catching up allowed — lit < day number, and at most 2 in one day */
  get open() { return !this.hook || (this.count < this.hook.day() && this.litToday() < 2); }
  /** nearest unlit ruin to a point (today's goal) */
  nearestUnlit(x: number, z: number) { let b: Site | null = null, bd = 1e9; for (const s of this.sites) if (!s.lit && !sunk(s.x, s.z)) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; b = s; } } return b; }
  /** how many more can be lit today */
  get todayLeft() { return !this.hook ? 0 : Math.max(0, Math.min(2 - this.litToday(), this.hook.day() - this.count, this.sites.length - this.count)); }
  private run?: { s: Site; wave: number; foes: Wild[] };
  /** set by the world: a ruin was just lit */
  onLit?: () => void;
  get trialOn() { return !!this.run; }
  /** the guardian fight (the trial's last) is on */
  get trialFinal() { return this.run?.wave === 1; }
  /** next to a ruin not lit yet: wild beasts leave you alone so you can start the trial */
  safeAt(x: number, z: number) { return this.sites.some(s => !s.lit && Math.hypot(s.x - x, s.z - z) < 14); }

  /** set by the world: why no trial can start yet (歐拉 not met, the tutorial not up to the ruin step), or null */
  gate?: () => string | null;
  private challenge(s: Site) {
    const h = this.hook; if (!h) return this.light(s);
    if (this.run || h.battle.active) return;
    const why = this.gate?.(); if (why) return this.ui.toast(why, '#ffd27a');
    if (!this.open) return this.ui.toast(this.litToday() >= 2 ? '今天點了兩座，明天再來' : '今天點過了，明天再來', '#ffd27a');
    this.run = { s, wave: 0, foes: [] };
    this.ui.toast('試煉開始：霧蝕獸＋守護者', '#ffe7a0');
    this.wave();
  }
  /** next wave next to you; the trial ends when the guardian falls */
  private wave() {
    const r = this.run!, h = this.hook!, s = r.s, t = s.t, p = this.player();
    const zone = zoneAt(s.x, s.z), pool = TABLE[zone.biome].map(([id]) => SPECIES.find(o => o.id === id)!).filter(o => (o.rarity ?? 0) === 0);
    const a0 = Math.atan2(p.z - s.z, p.x - s.x); const spot = (i: number) => ({ x: p.x + Math.cos(a0 + (i - 1) * 0.7) * 3.2, z: p.z + Math.sin(a0 + (i - 1) * 0.7) * 3.2 });
    if (r.wave < 1) {
      const [n, lv] = t.w1;
      r.foes = Array.from({ length: n }, (_, i) => { const q = spot(i); return h.wild.spawnAt(pool[Math.floor(Math.random() * pool.length)], lv, q.x, q.z, { trial: true }, true); });
    } else {
      const q = spot(1); r.foes = [h.wild.spawnAt(SPECIES.find(o => o.id === t.g)!, t.glv, q.x, q.z, { trial: true, hpMul: t.hp })];
    }
    h.battle.challenge(r.foes[0]);
    if (!h.battle.active) { for (const w of r.foes) { h.wild.release(w); w.c.dispose(); } this.run = undefined; return; }
    h.battle.show(r.wave < 1 ? '試煉' : `${s.name}的守護者`, r.wave < 1 ? `霧蝕獸 ${r.foes.length} 隻` : `${r.foes[0].c.name} Lv${t.glv}`);
  }
  /** the battle ended: next wave, the light, or a retry */
  ended(outcome: string) {
    const r = this.run; if (!r) return;
    if (outcome !== 'win') { this.run = undefined; for (const w of r.foes) if (this.hook!.wild.list.includes(w)) { this.hook!.wild.release(w); w.c.dispose(); } this.ui.toast(`${r.s.name}的試煉失敗了。沒有懲罰，今天可以再挑戰`, '#ffd27a'); return; }
    r.wave++;
    if (r.wave <= 1) setTimeout(() => { if (this.run === r) this.wave(); }, 1200);
    else { this.run = undefined; this.light(r.s); }
  }
  /** where the hero stands (set by the world) */
  player: () => { x: number; z: number } = () => ({ x: 0, z: 0 });

  private paint(s: Site) {
    const m = s.beam.material as THREE.MeshBasicMaterial;
    s.ready = !s.lit && this.open;
    m.color.set(s.lit ? 0xffd27a : s.ready ? 0xf4f0ff : 0x9d7cff).multiplyScalar(s.lit ? 1.1 : s.ready ? 0.8 : 0.55);
    s.beam.scale.set(s.lit ? 1.6 : 1, 1, s.lit ? 1.6 : 1);
  }

  private light(s: Site) {
    s.lit = true; this.paint(s);
    if (this.hook) try { const n = this.litToday() + 1; localStorage.setItem('bf.ruinDay', String(this.hook.day())); localStorage.setItem('bf.ruinN', String(n)); } catch { /* ignore */ }
    for (const o of this.sites) this.paint(o);
    try { localStorage.setItem('bf.ruins', JSON.stringify(this.sites.filter(o => o.lit).map(o => o.name))); } catch { /* ignore */ }
    this.explore.give('crystal', 3); this.explore.give('stone', 3);
    this.ui.toast(`點亮了${s.name}（${this.count} / ${this.sites.length}）：晶石 +3、石材 +3`, '#ffe7a0');
    this.onLit?.();
    const n = this.count; if (n <= 5) setTimeout(() => this.ui.toast(`拿到前代契約師的日記第 ${n} 頁，回舊屋書桌讀`, '#e8d8b0'), 1800);
  }

  update(p: THREE.Vector3, cam: THREE.Camera, time: number) {
    this.near = null;
    for (const s of this.sites) {
      (s.beam.material as THREE.MeshBasicMaterial).opacity = 0.75 + Math.sin(time * 1.5 + s.x) * 0.2;
      if (!s.lit && s.ready !== this.open) this.paint(s);
      s.beam.visible = !sunk(s.x, s.z); // sunk with its ground: no beam standing in the sky
      if (!s.beam.visible) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) < 2.6) this.near = s;
    }
    const n = this.near;
    if (n) {
      const v = new THREE.Vector3(n.x, 3.6, n.z).project(cam);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      const why = !n.lit && !this.run ? this.gate?.() : null;
      this.prompt.innerHTML = `<b>${n.name}</b><br>${n.lit ? '<small>已點亮</small>' : this.run ? '<small>試煉中</small>' : why ? `<small>${why}</small>` : this.open ? `<kbd>F</kbd> 挑戰試煉（過了就點亮）<br><small>守護者 Lv${n.t.glv}</small>` : '<small>島心充能中：明天早上才能挑戰</small>'}<br><small>島上遺跡 ${this.count} / ${this.sites.length}</small>`;
    } else this.prompt.style.display = 'none';
  }
}
