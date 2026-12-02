import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import type { Battle, Member } from '../battle/battle';
import { RES_INFO, type Explore, type Res } from '../world/explore';
import { heightAt } from '../world/height';

// 派駐信標: at a gathering spot press V and pick a beast from the party. It plants a beacon and gathers
// one share every 60 s, holding at most 3. Walk back and press F to collect everything (+10% chance of
// an extra crystal), or recall it from the roster (half the haul, it walks home to camp). At dusk every
// beacon is packed up and the haul brought home. A posted beast still takes one of the 5 out-of-camp places.

const SHARE_SEC = 60, MAX_STOCK = 3;
export interface Beacon { seed: number; node?: string; type: Res; amount: number; x: number; z: number; stock: number; t: number; g?: THREE.Group; m?: Member }

export class Beacons {
  list: Beacon[] = [];
  private menu = document.createElement('div');
  private prompt = document.createElement('div');
  private pending: { type: Res; amount: number; x: number; z: number } | null = null;
  private near: Beacon | null = null;

  constructor(private scene: THREE.Scene, private explore: Explore, private battle: Battle,
    private player: { p: THREE.Vector3 }, private ui: { toast(t: string, c: string): void; isNight(): boolean }) {
    this.menu.className = 'menu'; this.prompt.className = 'prompt'; document.body.appendChild(this.prompt);
    try { for (const b of JSON.parse(localStorage.getItem('bf.beacons') ?? '[]') as Beacon[]) this.list.push({ ...b, g: undefined, m: undefined }); } catch { /* ignore */ }
    addEventListener('keydown', e => {
      if (this.menu.isConnected) {
        if (e.code === 'Escape' || e.code === 'KeyV') { this.menu.remove(); this.pending = null; }
        else if (/^Digit[1-9]$/.test(e.code)) { e.stopImmediatePropagation(); this.place(+e.code.slice(5) - 1); }
        return;
      }
      if (e.code === 'KeyV' && !this.battle.active) this.openPicker();
      if (e.code === 'KeyF' && this.near && !this.battle.active) this.collect(this.near, 1, true);
    }, true);
  }

  private candidates() { return this.battle.party.filter(m => !m.stay && !m.away && m.hp > 0); }

  private openPicker() {
    const nd = this.explore.nearNode;
    if (!nd) { if (this.explore.nearAny) this.ui.toast('只有豐饒點（發光的大資源點，小地圖上插旗子）才能派駐', '#ffd27a'); return; }
    if (this.ui.isNight()) return this.ui.toast('天黑了，契獸不肯留在野外', '#ff8a7a');
    const list = this.candidates();
    if (!list.length) return this.ui.toast('身邊沒有可以派駐的契獸', '#ff8a7a');
    this.pending = { type: nd.type, amount: nd.amount, x: nd.x, z: nd.z };
    this.menu.innerHTML = `<h3>派駐到${RES_INFO[nd.type].name}豐饒點</h3><p>每 60 秒採 ${nd.amount} 個，最多存 3 次。派駐中仍佔出營名額。</p>` +
      list.map((m, i) => `<div class="opt"><kbd>${i + 1}</kbd>${m.c.name} Lv${m.lv}</div>`).join('') + '<p><kbd>V</kbd> 取消</p>';
    document.body.appendChild(this.menu);
  }

  private place(i: number) {
    const m = this.candidates()[i], nd = this.pending; if (!m || !nd) return;
    this.menu.remove(); this.pending = null;
    const tk = this.explore.takeNear(); if (!tk) return;
    const b: Beacon = { seed: m.seed, ...nd, node: tk.node, stock: 0, t: 0 };
    this.list.push(b); this.attach(b); this.save();
    this.ui.toast(`${m.c.name} 留在這裡採${RES_INFO[nd.type].name}，回來按 F 領取`, '#ffe7a0');
  }

  /** Link a beacon to its beast and build the flag. */
  private attach(b: Beacon) {
    b.m = this.battle.party.find(o => o.seed === b.seed);
    if (!b.m) return;
    b.m.away = { x: b.x, z: b.z }; b.m.stay = false;
    const vb = new VoxelBuilder(new Rng(b.seed)), col = parseInt(RES_INFO[b.type].color.slice(1), 16);
    for (let y = 0; y < 1.6; y += 0.2) vb.add(0, y + 0.1, 0, 0.09, 0x6a4a2c, { sy: 0.2 });
    for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) vb.add(0.1 + x * 0.14, 1.4 - y * 0.14, 0, 0.14, col, { sz: 0.04 });
    vb.add(0, 1.72, 0, 0.16, 0xffe7a0, { glow: 2.4 });
    for (let i = 0; i < 4; i++) { const a = i * 1.57; vb.add(Math.cos(a) * 0.22, 0.05, Math.sin(a) * 0.22, 0.14, 0x8a867c); }
    b.g = vb.build(this.scene); b.g.position.set(b.x, heightAt(b.x, b.z), b.z);
  }

  private save() { try { localStorage.setItem('bf.beacons', JSON.stringify(this.list.map(({ g, m, ...r }) => r))); } catch { /* ignore */ } }

  /** Bring the haul home. k: share of the haul kept (1 or 0.5). */
  collect(b: Beacon, k: number, here: boolean) {
    const n = Math.floor(b.stock * b.amount * k);
    if (n) this.explore.give(b.type, n);
    const bonus = here && n && Math.random() < 0.1;
    if (bonus) this.explore.give('crystal', 1);
    if (b.m) { b.m.away = undefined; if (!here) b.m.stay = true; }
    if (b.g) disposeGroup(b.g);
    this.list = this.list.filter(o => o !== b); this.save(); this.battle.save();
    const who = b.m?.c.name ?? '契獸';
    this.ui.toast(n ? `${who} 帶回 ${RES_INFO[b.type].name} +${n}${bonus ? '、晶石 +1' : ''}` : `${who} 還沒採到東西就回來了`, '#ffe7a0');
  }

  /** Dusk: everyone packs up and comes home with the whole haul. */
  dusk() { for (const b of [...this.list]) this.collect(b, 1, false); }
  /** Remote recall from the roster: half the haul, the beast walks home to camp. */
  recall(m: Member) { const b = this.list.find(o => o.m === m); if (b) this.collect(b, 0.5, false); }
  info(m: Member) { const b = this.list.find(o => o.m === m); return b ? `派駐在${RES_INFO[b.type].name}豐饒點，小倉 ${b.stock}/${MAX_STOCK}` : ''; }

  update(dt: number, cam: THREE.Camera) {
    for (const b of this.list) if (!b.g && this.battle.party.length) this.attach(b);
    const p = this.player.p;
    this.near = null;
    for (const b of this.list) {
      if (!this.battle.active && b.stock < MAX_STOCK) { b.t += dt; if (b.t >= SHARE_SEC) { b.t = 0; b.stock++; this.save(); } }
      if (Math.hypot(b.x - p.x, b.z - p.z) < 2.5) this.near = b;
    }
    const n = this.near;
    if (n && !this.battle.active) {
      const v = new THREE.Vector3(n.x, heightAt(n.x, n.z) + 2.2, n.z).project(cam);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = `<b>${n.m?.c.name ?? ''} 的信標</b><br>${RES_INFO[n.type].name} 小倉 ${n.stock}/${MAX_STOCK}${n.stock < MAX_STOCK ? `（${Math.ceil(SHARE_SEC - n.t)} 秒後再採一次）` : '（滿了）'}<br><kbd>F</kbd> 領回`;
    } else this.prompt.style.display = 'none';
  }

  markers() { return this.list.map(b => ({ x: b.x, z: b.z, lit: true, color: RES_INFO[b.type].color })); }
}
