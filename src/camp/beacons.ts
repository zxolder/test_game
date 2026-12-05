import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { BASE, spById, type Battle, type Member } from '../battle/battle';
import { RES_INFO, type Explore, type Res } from '../world/explore';
import { heightAt } from '../world/height';
import type { Element } from '../creatures/species';
import { itemDef } from '../items';
import { perk } from '../world/heroPerks';

// 派駐信標 (v2): at a rich spot press V and pick a beast that is staying at camp. It walks out from the camp
// (20–40 s), plants a beacon and gathers one share every 45 s, holding up to 6. Every 3 shares it also turns
// up one rich product you can only get this way. When the store is full it carries everything home by
// itself and goes back to the stay list; at 18:00 everyone comes home. Walk up and press F to take the haul
// early (the beast keeps working). Posted beasts do not use party places. Beacon count follows the den level.

const SHARE_SEC = 45, MAX_STOCK = 6, HOME = { x: 0, z: 0 };
/** The rich product each spot yields every 3 shares. */
export const RICH_ITEM: Record<Res, string> = { wood: 'fine_wood', stone: 'fine_stone', berry: 'honeyberry', crystal: 'purecrystal' };
/** Elements that work a spot faster (x1.5). */
const FIT: Record<Res, Element[]> = { wood: ['plant'], berry: ['plant'], stone: ['rock'], crystal: ['light', 'thunder'] };

type Phase = 'go' | 'work' | 'back';
export interface Beacon {
  seed: number; node?: string; type: Res; amount: number; x: number; z: number;
  stock: number; t: number; total: number; rich: number; phase: Phase; p: number; T: number; fx: number; fz: number;
  g?: THREE.Group; m?: Member;
}

export class Beacons {
  list: Beacon[] = [];
  private menu = document.createElement('div');
  private prompt = document.createElement('div');
  private pending: { type: Res; amount: number; x: number; z: number } | null = null;
  private near: Beacon | null = null;

  constructor(private scene: THREE.Scene, private explore: Explore, private battle: Battle,
    private player: { p: THREE.Vector3 }, private ui: {
      toast(t: string, c: string): void; isNight(): boolean; denLv(): number; addLoot(id: string, n: number): number; home: { x: number; z: number };
    }) {
    Object.assign(HOME, ui.home);
    this.menu.className = 'menu'; this.prompt.className = 'prompt'; document.body.appendChild(this.prompt);
    try {
      for (const b of JSON.parse(localStorage.getItem('bf.beacons') ?? '[]') as Partial<Beacon>[] as Beacon[])
        this.list.push({ ...({ total: 0, rich: 0, fx: b.x, fz: b.z, T: 1 } as object), ...b, phase: b.phase === 'back' ? 'back' : 'work', p: 1, g: undefined, m: undefined });
    } catch { /* ignore */ }
    addEventListener('keydown', e => {
      if (this.menu.isConnected) {
        if (e.code === 'Escape' || e.code === 'KeyV') { this.menu.remove(); this.pending = null; }
        else if (/^Digit[1-9]$/.test(e.code)) { e.stopImmediatePropagation(); this.place(+e.code.slice(5) - 1); }
        return;
      }
      if (e.code === 'KeyV' && !this.battle.active) { if ((this.openDay?.() ?? 9) < 3) return this.ui.toast('派駐信標第 3 天開放', '#ffd27a'); this.openPicker(); }
      if (e.code === 'KeyF' && this.near && !this.battle.active) this.takeEarly(this.near);
    }, true);
  }

  /** Set by the camp: the current day (beacons open on day 3). */
  openDay?: () => number;
  /** Beacons the den can support: Lv1 one, Lv2 two, then one more every two levels. */
  max() { const d = this.ui.denLv(); return d ? 1 + Math.floor(d / 2) : 0; }
  private candidates() { return this.battle.party.filter(m => m.stay && !m.away && m.hp > 0); }
  private bonus(b: Beacon) { const m = b.m; return m && FIT[b.type].includes(spById(m.sp).element) ? 1.5 : 1; }

  private openPicker() {
    const nd = this.explore.nearNode;
    if (!nd) { if (this.explore.nearAny) this.ui.toast('只有豐饒點（發光的大資源點，小地圖上插旗子）才能派駐', '#ffd27a'); return; }
    if (this.ui.isNight()) return this.ui.toast('天黑了，契獸不肯出門', '#ff8a7a');
    if (!this.max()) return this.ui.toast('先蓋契獸小屋，才有留守的契獸可以派駐', '#ff8a7a');
    if (this.list.length >= this.max()) return this.ui.toast(`信標最多 ${this.max()} 支（升級契獸小屋可以多插）`, '#ff8a7a');
    const list = this.candidates();
    if (!list.length) return this.ui.toast('沒有留守的契獸可以派（在 Tab 總覽把契獸設成留守）', '#ff8a7a');
    this.pending = { type: nd.type, amount: nd.amount, x: nd.x, z: nd.z };
    this.menu.innerHTML = `<h3>派駐到${RES_INFO[nd.type].name}豐饒點</h3><p>從營地派一隻留守的契獸走過來（不佔出營名額）。每 45 秒採 ${nd.amount} 個，最多存 6 次；每 3 次多得 1 個${itemDef(RICH_ITEM[nd.type]).name}。採滿會自己背回營地。</p>` +
      list.map((m, i) => {
        const fits = FIT[nd.type].includes(spById(m.sp).element);
        return `<div class="opt"><kbd>${i + 1}</kbd>${m.c.name} Lv${m.lv}${fits ? ' <small style="color:#9ff0a0">屬性相合 ×1.5</small>' : ''}</div>`;
      }).join('') + `<p>信標 ${this.list.length} / ${this.max()} · <kbd>V</kbd> 取消</p>`;
    document.body.appendChild(this.menu);
  }

  private place(i: number) {
    const m = this.candidates()[i], nd = this.pending; if (!m || !nd) return;
    this.menu.remove(); this.pending = null;
    const tk = this.explore.takeNear(); if (!tk) return;
    const from = m.c.root.position, dist = Math.hypot(nd.x - from.x, nd.z - from.z);
    const T = Math.min(40, Math.max(20, dist / (BASE[m.sp]?.move ?? 2.5)));
    const b: Beacon = { seed: m.seed, ...nd, node: tk.node, stock: 0, t: 0, total: 0, rich: 0, phase: 'go', p: 0, T, fx: from.x, fz: from.z };
    m.job = undefined; m.away = { x: nd.x, z: nd.z }; (m as { walking?: boolean }).walking = true; (m as { posted?: boolean }).posted = true;
    b.m = m; this.list.push(b); this.save(); this.battle.save();
    this.ui.toast(`${m.c.name} 從營地出發，約 ${Math.round(T)} 秒後到達${RES_INFO[nd.type].name}豐饒點`, '#ffe7a0');
  }

  /** Link a beacon to its beast; build the flag once it is working there. */
  private attach(b: Beacon) {
    b.m ??= this.battle.party.find(o => o.seed === b.seed);
    if (!b.m) return;
    b.m.away = { x: b.x, z: b.z }; b.m.stay = true;
    if (b.phase !== 'work' || b.g) return;
    const vb = new VoxelBuilder(new Rng(b.seed)), col = parseInt(RES_INFO[b.type].color.slice(1), 16);
    for (let y = 0; y < 1.6; y += 0.2) vb.add(0, y + 0.1, 0, 0.09, 0x6a4a2c, { sy: 0.2 });
    for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) vb.add(0.1 + x * 0.14, 1.4 - y * 0.14, 0, 0.14, col, { sz: 0.04 });
    vb.add(0, 1.72, 0, 0.16, 0xffe7a0, { glow: 2.4 });
    for (let k = 0; k < 4; k++) { const a = k * 1.57; vb.add(Math.cos(a) * 0.22, 0.05, Math.sin(a) * 0.22, 0.14, 0x8a867c); }
    b.g = vb.build(this.scene); b.g.position.set(b.x, heightAt(b.x, b.z), b.z);
  }

  private save() {
    try { localStorage.setItem('bf.beacons', JSON.stringify(this.list.map(({ g, m, ...r }) => r))); } catch { /* ignore */ }
  }

  /** Hand over what the beacon holds right now. */
  private haul(b: Beacon) {
    const base = Math.round(b.stock * b.amount * this.bonus(b)), n = base + (perk('home') && b.m && base > 0 ? 1 : 0), r = b.rich; // 興家 +1
    if (n) this.explore.give(b.type, n);
    const kept = r ? this.ui.addLoot(RICH_ITEM[b.type], r) : 0;
    b.stock = 0; b.rich = 0;
    return [n ? `${RES_INFO[b.type].name} +${n}` : '', kept ? `${itemDef(RICH_ITEM[b.type]).name} +${kept}` : ''].filter(Boolean).join('、');
  }

  /** F at the beacon: take the haul now, the beast keeps working. */
  private takeEarly(b: Beacon) {
    if (b.phase !== 'work') return;
    const got = this.haul(b); this.save();
    this.ui.toast(got ? `從信標拿到 ${got}，${b.m?.c.name ?? '契獸'} 繼續採` : '小倉還是空的', '#ffe7a0');
  }

  /** Pack up and walk home with everything (store full, or recalled from the roster). */
  private goHome(b: Beacon) {
    if (b.phase === 'back') return;
    if (b.g) { disposeGroup(b.g); b.g = undefined; }
    const at = b.m?.c.root.position ?? new THREE.Vector3(b.x, 0, b.z);
    b.phase = 'back'; b.p = 0; b.fx = at.x; b.fz = at.z; b.T = Math.min(40, Math.max(20, Math.hypot(HOME.x - at.x, HOME.z - at.z) / (BASE[b.m?.sp ?? '']?.move ?? 2.5)));
    if (b.m) (b.m as { walking?: boolean }).walking = true;
    this.save();
  }

  /** Arrived home (or dusk): the haul goes into the store, the beast is back on the stay list. */
  private arrive(b: Beacon, quiet = false) {
    const got = this.haul(b), m = b.m;
    if (b.g) disposeGroup(b.g);
    if (m) { m.away = undefined; m.stay = true; (m as { walking?: boolean }).walking = false; }
    this.list = this.list.filter(o => o !== b); this.save(); this.battle.save();
    if (!quiet || got) this.ui.toast(`${m?.c.name ?? '契獸'} 回到營地${got ? `，帶回 ${got}` : ''}`, '#ffe7a0');
  }

  /** 18:00: everyone comes home with everything. */
  dusk() { for (const b of [...this.list]) { if (b.m) b.m.c.root.position.set(HOME.x, 0, HOME.z); this.arrive(b, true); } }
  /** Recall from the roster: it walks home with the whole haul. */
  recall(m: Member) { const b = this.list.find(o => o.m === m); if (b) { this.goHome(b); this.ui.toast(`${m.c.name} 收工，背著收穫走回營地`, '#ffe7a0'); } }
  info(m: Member) {
    const b = this.list.find(o => o.m === m); if (!b) return '';
    const where = `${RES_INFO[b.type].name}豐饒點`;
    return b.phase === 'go' ? `正走向${where}` : b.phase === 'back' ? '背著收穫走回營地' : `派駐在${where}，小倉 ${b.stock}/${MAX_STOCK}`;
  }

  update(dt: number, cam: THREE.Camera) {
    for (const b of this.list) if (!b.m || (b.phase === 'work' && !b.g)) this.attach(b);
    const p = this.player.p;
    this.near = null;
    for (const b of [...this.list]) {
      const m = b.m; if (!m) continue;
      if (b.phase === 'go' || b.phase === 'back') {
        if (this.battle.active) continue;
        b.p = Math.min(1, b.p + dt / b.T);
        const tx = b.phase === 'go' ? b.x + 0.9 : HOME.x, tz = b.phase === 'go' ? b.z + 0.4 : HOME.z;
        const x = b.fx + (tx - b.fx) * b.p, z = b.fz + (tz - b.fz) * b.p, g = m.c.root;
        g.rotation.y = Math.atan2(tx - b.fx, tz - b.fz); g.position.set(x, 0, z);
        if (b.p >= 1) {
          if (b.phase === 'go') { b.phase = 'work'; (m as { walking?: boolean }).walking = false; this.attach(b); this.save(); this.ui.toast(`${m.c.name} 到了，插好信標開始採`, '#ffe7a0'); }
          else this.arrive(b);
        }
        continue;
      }
      if (!this.battle.active && b.stock < MAX_STOCK) {
        b.t += dt;
        if (b.t >= SHARE_SEC) {
          b.t = 0; b.stock++; b.total++;
          if (b.total % 3 === 0) b.rich++;
          if (b.stock >= MAX_STOCK) this.goHome(b);
          this.save();
        }
      }
      if (b.phase === 'work' && Math.hypot(b.x - p.x, b.z - p.z) < 2.5) this.near = b;
    }
    const n = this.near;
    if (n && !this.battle.active) {
      const v = new THREE.Vector3(n.x, heightAt(n.x, n.z) + 2.2, n.z).project(cam);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      const fit = this.bonus(n) > 1 ? '（屬性相合 ×1.5）' : '';
      this.prompt.innerHTML = `<b>${n.m?.c.name ?? ''} 的信標</b>${fit}<br>${RES_INFO[n.type].name} 小倉 ${n.stock}/${MAX_STOCK}（${Math.ceil(SHARE_SEC - n.t)} 秒後再採一次）${n.rich ? `<br>${itemDef(RICH_ITEM[n.type]).name} ×${n.rich}` : ''}<br><kbd>F</kbd> 先拿走收穫（牠繼續採）`;
    } else this.prompt.style.display = 'none';
  }

  markers() { return this.list.filter(b => b.phase === 'work').map(b => ({ x: b.x, z: b.z, lit: true, color: RES_INFO[b.type].color })); }
}
