// 地標與發光物件 (planning spec v1 + numbers AN, 12/15).
// Glow nodes: 3 fixed harvest spots per zone (螢菇林 發光菇叢, 雷石荒原 雷紋石柱, 碎空之緣 晶刺叢), F once a day,
// dim until the next morning; the other deco stays deco. Landmarks: one per zone, a small task, then a lasting effect.
// Models are placeholder blocks until the art line's ones arrive.
import * as THREE from 'three';
import { heightAt, addFlat } from './height';
import { CAMP, biomeAt, waterAt, type BiomeId } from './zones';
import { inside } from './island';
import { NESTS } from './nests';
import { richBase } from './explore';
import { MILL } from './terrain';
import type { Terrain } from './terrain';
import { buildLandmark, buildNode, tickProps } from './landmarkArt';
/** groups that hold a landmark model built elsewhere (the lighthouse is story.ts's) */
export const lmHolder = new Map<string, THREE.Group>();
import { weather } from './weather';
import { sunk } from './sink';
import { SPECIES } from '../creatures/species';
import type { Wild, Wildlife } from './wildlife';

type GlowKind = 'shroom' | 'pillar' | 'spike';
const GLOW: Record<GlowKind, { biome: BiomeId; name: string; item: string; color: number }> = {
  shroom: { biome: 'shroom', name: '發光菇叢', item: 'ing_glowcap', color: 0x9affd0 },
  pillar: { biome: 'thunder', name: '雷紋石柱', item: 'voltshard', color: 0xffe14a },
  spike: { biome: 'rim', name: '晶刺叢', item: 'rimdust', color: 0xa8e0ff },
};
type LmId = 'light' | 'mill' | 'shrine' | 'dock' | 'circle' | 'rod' | 'lookout';
const LM: Record<LmId, { name: string; biome?: BiomeId; hint: string }> = {
  light: { name: '燈塔', hint: '歐拉：「燈塔的燈芯壞了。帶 3 個碎空晶屑來，我就能把燈修好。」' },
  mill: { name: '風車殘骸', hint: '旁白：風車的骨架還在。送 10 木材，也許修得好。' },
  shrine: { biome: 'moss', name: '古樹祠', hint: '旁白：樹洞裡有個空空的供台。白天供一道料理，森林好像會回應。' },
  dock: { biome: 'lake', name: '舊碼頭', hint: '旁白：三隻泡泡蛙佔住了碼頭，趕走牠們就能釣魚。' },
  circle: { biome: 'shroom', name: '石圈', hint: '旁白：石圈中間刻著光的紋路。黃昏 17:00 前，或濃霧天，帶光屬性契獸出營來這裡。' },
  rod: { biome: 'thunder', name: '避雷塔', hint: '旁白：塔頂的避雷針還在。雷雨天爬上去按 F，也許能把雷引下來。' },
  lookout: { biome: 'rim', name: '觀景台', hint: '旁白：從這裡可以看到整座島。' },
};

interface LmState { on: LmId[]; at: Partial<Record<LmId, number>>; glows: Record<string, number>; use: Record<string, { d: number; n: number }>; mill?: number; frogs?: number }
const KEY = 'bf.landmarks';
const st: LmState = (() => { try { return { on: [], at: {}, glows: {}, use: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { on: [], at: {}, glows: {}, use: {} }; } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* ignore */ } };
export const lmOn = (id: LmId) => st.on.includes(id);
/** 紋章碎片 from landmarks: one at the 4th and one at the 7th (numbers AN) */
export const lmShards = () => (st.on.length >= 4 ? 1 : 0) + (st.on.length >= 7 ? 1 : 0);
/** 古樹祠: 苔語林 rich spots +1 from the day after */
export const shrineBonus = (day: number) => lmOn('shrine') && (st.at.shrine ?? 99) < day;
/** light sources out in the wild at night (發光菇叢, 6 m) */
export const glowLights: { x: number; z: number; r: number }[] = [];
let spikes: { x: number; z: number }[] = [];
/** 晶刺叢 within 6 m of a fight (light beasts regain 1% a second) */
export const spikeNear = (x: number, z: number) => spikes.some(s => Math.hypot(s.x - x, s.z - z) < 6);

interface Spot { x: number; z: number }
export function findSpots(biome: BiomeId, n: number, avoid: Spot[], seed: number, pred: (x: number, z: number) => boolean = () => true): Spot[] {
  const out: Spot[] = [];
  for (let r = 36; r < 170 && out.length < n; r += 5) for (let k = 0; k < 64 && out.length < n; k++) {
    const a = (k / 64) * Math.PI * 2 + seed + r * 0.37, x = CAMP.x + Math.cos(a) * r, z = CAMP.z + Math.sin(a) * r;
    if ([[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].some(([dx, dz]) => biomeAt(x + dx, z + dz) !== biome) || inside(x, z) < 8 || waterAt(x, z).wet > 0.1 || !pred(x, z)) continue;
    if ([...avoid, ...out].some(o => Math.hypot(o.x - x, o.z - z) < (out.includes(o as never) ? 22 : 14))) continue;
    out.push({ x, z });
  }
  return out;
}

interface Glow { id: string; k: GlowKind; x: number; z: number; g: THREE.Group; orb: THREE.Mesh; light: THREE.PointLight }
interface Mark { id: LmId; x: number; z: number; g: THREE.Group; orb: THREE.Mesh; seen?: boolean }

export interface LmHost {
  day(): number; hour(): number; toast(t: string, c: string): void; banner(t: string, s: string): void;
  loot(id: string): number; addLoot(id: string, n: number): boolean; spendLoot(id: string, n: number): void;
  wood(): number; spendWood(n: number): void; hasDish(): string | undefined;
  /** false holds a landmark's first hint back (the lighthouse waits until 歐拉 has been met and the tutorial is over) */ hintOk?(id: string): boolean;
  /** a light beast out with you */ lightOut(): boolean; learn(r: string): void; revealAt(x: number, z: number, r: number): void;
  wild: Wildlife; busy(): boolean; tip(id: string): void;
}

export class Landmarks {
  glows: Glow[] = []; marks: Mark[] = [];
  host?: LmHost;
  private prompt = Object.assign(document.createElement('div'), { className: 'prompt' });
  private near: Glow | Mark | null = null;
  private fishT = 0;

  constructor(private scene: THREE.Scene, terrain: Terrain, ruins: Spot[], lighthouse: Spot) {
    document.body.appendChild(this.prompt);
    const avoid: Spot[] = [...NESTS, ...ruins, ...richBase(), MILL, lighthouse];
    // landmarks first (one per zone), then three glow spots per glowing zone clear of them
    const spot = (b: BiomeId, s: number, p?: (x: number, z: number) => boolean) => findSpots(b, 1, avoid, s, p)[0];
    const add = (id: LmId, q: Spot | undefined, color: number, h: number) => {
      if (!q) return; avoid.push(q); terrain.clearings.push({ x: q.x, z: q.z, r: 4 }); addFlat(q.x, q.z, 4);
      void color; void h; const g = new THREE.Group();
      g.position.set(q.x, heightAt(q.x, q.z), q.z); g.rotation.y = this.face(id, q); scene.add(g); lmHolder.set(id, g); this.marks.push({ id, x: q.x, z: q.z, g, orb: new THREE.Mesh() });
    };
    this.marks.push({ id: 'light', x: lighthouse.x, z: lighthouse.z, g: new THREE.Group(), orb: new THREE.Mesh() });
    { const g = new THREE.Group(); g.position.set(MILL.x, heightAt(MILL.x, MILL.z), MILL.z); scene.add(g); lmHolder.set('mill', g); this.marks.push({ id: 'mill', x: MILL.x, z: MILL.z, g, orb: new THREE.Mesh() }); }
    add('shrine', spot('moss', 0.3), 0x5a7a3a, 2.6);
    add('dock', spot('lake', 1.1, (x, z) => waterAt(x, z).shore > 0.05) ?? spot('lake', 1.1), 0x8a6a4a, 0.6);
    add('circle', spot('shroom', 2.2), 0x8a8690, 1.4);
    add('rod', spot('thunder', 0.7), 0x5a5660, 5);
    add('lookout', spot('rim', 4.1), 0x9a968c, 1.2);
    for (const k of Object.keys(GLOW) as GlowKind[]) findSpots(GLOW[k].biome, 3, avoid, k.length * 1.3).forEach((q, i) => {
      avoid.push(q); terrain.clearings.push({ x: q.x, z: q.z, r: 2 });
      const g = new THREE.Group(), col = GLOW[k].color;
      const orb = new THREE.Mesh(); orb.visible = false; const light = new THREE.PointLight(col, 0, 7, 1.6); light.position.y = 1.5; // unused: the art model brings its own light
      g.position.set(q.x, heightAt(q.x, q.z), q.z); scene.add(g);
      this.glows.push({ id: `${k}${i}`, k, x: q.x, z: q.z, g, orb, light });
      if (k === 'shroom') glowLights.push({ x: q.x, z: q.z, r: 6 });
    });
    spikes = this.glows.filter(o => o.k === 'spike');
    this.paint();
    addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat && this.near && !this.host?.busy()) this.use(this.near); });
  }

  private ready(g: Glow) { return (st.glows[g.id] ?? 0) < (this.host?.day() ?? 1); }
  private used(id: string, max: number) { const u = st.use[id], d = this.host!.day(); return u && u.d === d ? u.n >= max : false; }
  private bump(id: string) { const d = this.host!.day(), u = st.use[id]; st.use[id] = u && u.d === d ? { d, n: u.n + 1 } : { d, n: 1 }; save(); }

  private use(t: Glow | Mark) {
    const h = this.host; if (!h) return;
    if ('k' in t) {
      if (!this.ready(t)) return h.toast(`${GLOW[t.k].name}今天採過了，明天早上會再亮起來`, '#c9bfae');
      let n = 1, item = GLOW[t.k].item;
      if (t.k === 'pillar' && weather.now === 'storm') n = 2;
      if (t.k === 'spike' && Math.random() < 0.1) n = 2;
      h.addLoot(item, n); st.glows[t.id] = h.day(); save(); h.tip('glow');
      return h.toast(`${GLOW[t.k].name}：${item === 'ing_glowcap' ? '螢光菇' : item === 'voltshard' ? '雷晶碎片' : '碎空晶屑'} +${n}`, '#e8f4ff');
    }
    const on = lmOn(t.id);
    if (t.id === 'dock' && on) {
      if (this.used('fish', 2)) return h.toast('今天釣了 2 次，明天再來', '#c9bfae');
      if (this.fishT > 0) return;
      this.fishT = 3; h.toast('甩竿……等 3 秒', '#bfe6ff'); return;
    }
    if (t.id === 'circle' && on) {
      if (this.used('circle', 1)) return h.toast('石圈今天的螢光菇拿過了', '#c9bfae');
      this.bump('circle'); h.addLoot('ing_glowcap', 1); return h.toast('石圈：螢光菇 +1', '#e8f4ff');
    }
    if (on) return h.toast(`${LM[t.id].name}已經啟用了`, '#c9bfae');
    // activation
    if (t.id === 'light') { if (h.loot('rimdust') < 3) return h.toast('歐拉：「要 3 個碎空晶屑（碎空之緣的晶刺叢採得到）。」', '#ffd27a'); h.spendLoot('rimdust', 3); }
    else if (t.id === 'mill') { if (h.wood() < 10) return h.toast('修風車要 10 木材', '#ffd27a'); h.spendWood(10); }
    else if (t.id === 'shrine') { if (h.hour() >= 18 || h.hour() < 6) return h.toast('古樹祠只在白天接受供品', '#ffd27a'); const d = h.hasDish(); if (!d) return h.toast('要供一道料理（背包裡沒有）', '#ffd27a'); h.spendLoot(d, 1); }
    else if (t.id === 'dock') { return h.toast('先打倒佔據碼頭的泡泡蛙', '#ffd27a'); }
    else if (t.id === 'circle') { const ok = (h.hour() >= 6 && h.hour() < 17) || (weather.now === 'fog' && h.hour() < 18); if (!ok) return h.toast('石圈要在 17:00 前，或濃霧天的白天才有反應', '#ffd27a'); if (!h.lightOut()) return h.toast('要帶光屬性的契獸出營來', '#ffd27a'); h.learn('glownoodle'); }
    else if (t.id === 'rod') { if (weather.now !== 'storm') return h.toast('要等雷雨天才引得下雷', '#ffd27a'); }
    this.activate(t);
  }
  private activate(t: Mark) {
    const h = this.host!; st.on.push(t.id); st.at[t.id] = h.day(); save();
    const eff: Record<LmId, string> = {
      light: '營地夜裡照得更遠，防守點偵測範圍 +1 公尺', mill: '每天早上送 1 份麵粉', shrine: '明天起，苔語林的豐饒點產量 +1',
      dock: '可以釣魚了：按 F 等 3 秒，每天 2 次', circle: '學會食譜「螢菇燉麵」，之後每天可以在這裡拿 1 個螢光菇', rod: '雷屬性契獸在雷石荒原的能力 +10%', lookout: '周圍的霧散開了，小地圖標出全島巢穴',
    };
    h.banner(`${LM[t.id].name} 啟用了`, eff[t.id]);
    if (t.id === 'lookout') h.revealAt(t.x, t.z, 40);
    this.paint();
  }
  /** v186 art models: one per landmark (dormant / awake) and per glow node (lit / spent); rebuilt when the state flips */
  private built = new Map<string, boolean>(); private arts: THREE.Group[] = [];
  private swap(key: string, g: THREE.Group, on: boolean, make: () => THREE.Group) {
    if (this.built.get(key) === on && g.children.some(c => c.userData.lmArt)) return;
    this.built.set(key, on);
    for (const c of [...g.children]) if (c.userData.lmArt) { g.remove(c); c.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material; if (mt) (Array.isArray(mt) ? mt : [mt]).forEach(x => x.dispose()); }); }
    const n = make(); n.userData.lmArt = true; g.add(n);
  }
  private paint() { for (const [id, g] of lmHolder) this.swap(id, g, lmOn(id as LmId), () => buildLandmark(id as LmId, lmOn(id as LmId))); }
  /** the dock walks out over the water (+z of the model): turn it toward the wettest side */
  private face(id: LmId, q: Spot) {
    if (id !== 'dock') return 0;
    let best = 0, bw = -1; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, w = waterAt(q.x + Math.sin(a) * 4, q.z + Math.cos(a) * 4); const v = w.lake + w.shore + w.wet; if (v > bw) { bw = v; best = a; } }
    return best;
  }

  update(dt: number, p: THREE.Vector3, cam: THREE.Camera, time: number) {
    const h = this.host; if (!h) return;
    this.arts.length = 0; for (const g of lmHolder.values()) this.arts.push(g); for (const g of this.glows) this.arts.push(g.g);
    tickProps(this.arts.flatMap(g => g.children.filter(c => c.userData.lmArt)), dt, time);
    this.near = null; let bd = 1e9;
    for (const g of this.glows) {
      const on = this.ready(g); this.swap(g.id, g.g, on, () => buildNode(g.k, on, g.x * 7 + g.z));
      const L = g.g.children.find(c => c.userData.lmArt)?.userData.light as THREE.PointLight | undefined; if (L && on) L.intensity = (L.userData.i0 ??= L.intensity) * (1 + Math.sin(time * 2 + g.x) * 0.2);
      const d = Math.hypot(g.x - p.x, g.z - p.z); if (d < 2.4 && d < bd) { bd = d; this.near = g; }
    }
    for (const m of this.marks) {
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d < 14 && !m.seen && !lmOn(m.id) && (h.hintOk?.(m.id) ?? true)) { m.seen = true; h.toast(LM[m.id].hint, '#e8d8b0'); }
      if (d < (m.id === 'light' ? 4.5 : 3.6) && d < bd) { bd = d; this.near = m; }
    }
    // 觀景台: just walk up; 舊碼頭: three bubble frogs sit on it until beaten
    const lo = this.marks.find(m => m.id === 'lookout');
    if (lo && !lmOn('lookout') && Math.hypot(lo.x - p.x, lo.z - p.z) < 2.2 && !sunk(lo.x, lo.z)) this.activate(lo);
    this.frogs(p);
    // 風車: the morning flour
    if (lmOn('mill') && (st.mill ?? st.at.mill ?? 0) < h.day() && h.hour() >= 6) { st.mill = h.day(); save(); if (h.addLoot('ing_flour', 1)) h.toast('風車送來 1 份麵粉', '#ffe7a0'); }
    if (this.fishT > 0 && (this.fishT -= dt) <= 0) {
      const sp = ['bubblefrog', 'rippleduck', 'tideshell'][Math.floor(Math.random() * 3)];
      this.bump('fish'); h.addLoot(`ing_${sp}`, 1); h.toast(`釣到了！${SPECIES.find(s => s.id === sp)?.name ?? ''}的食材 +1`, '#9fe6ff');
    }
    const n = this.near;
    if (n) {
      const v = new THREE.Vector3(n.x, heightAt(n.x, n.z) + 2.6, n.z).project(cam);
      const txt = 'k' in n ? `<b>${GLOW[n.k].name}</b><br>${this.ready(n) ? '<kbd>F</kbd> 採集（每天 1 次）' : '<small>今天採過了</small>'}`
        : `<b>${LM[n.id].name}</b><br>${lmOn(n.id) ? (n.id === 'dock' ? (this.fishT > 0 ? '<small>釣魚中…</small>' : '<kbd>F</kbd> 釣魚（每天 2 次）') : n.id === 'circle' ? '<kbd>F</kbd> 拿螢光菇（每天 1 個）' : '<small>已啟用</small>') : n.id === 'lookout' ? '<small>走上去</small>' : n.id === 'dock' ? '<small>先趕走泡泡蛙</small>' : '<kbd>F</kbd> 啟用'}`;
      this.prompt.style.display = ''; this.prompt.innerHTML = txt;
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    } else this.prompt.style.display = 'none';
  }
  private frogList: Wild[] = [];
  private frogs(p: THREE.Vector3) {
    const d = this.marks.find(m => m.id === 'dock'); if (!d || lmOn('dock')) return;
    const near = Math.hypot(d.x - p.x, d.z - p.z) < 40;
    if (near && !this.frogList.length && (st.frogs ?? 0) < this.host!.day()) {
      const sp = SPECIES.find(s => s.id === 'bubblefrog')!;
      this.frogList = [0, 1, 2].map(i => this.host!.wild.spawnAt(sp, 3, d.x + Math.cos(i * 2.1) * 2.5, d.z + Math.sin(i * 2.1) * 2.5, { anchor: { x: d.x, z: d.z, r: 4 } }));
    }
    const gone = this.frogList.filter(w => !this.host!.wild.list.includes(w) || w.tame).length;
    if (!near && gone && gone < 3) { for (const w of this.frogList) if (this.host!.wild.list.includes(w)) { this.host!.wild.release(w); w.c.dispose(); } this.frogList = []; } // wandered off: they come back
    else if (near && this.frogList.length && gone === 3) { this.frogList = []; this.activate(d); }
  }
}
