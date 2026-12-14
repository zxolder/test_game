// 營地擺放 (camp layout spec v1, step 1): move the defence posts and lay straight fence segments, by day and at dusk.
// Opened from the 營地建設 panel (B → 防守點 / 柵欄 → Enter); 1 / 2 pick 防守點 / 柵欄. A see-through ghost follows the
// mouse, green where it can go, red with the reason where it can't. Locked once the night raid starts.
import { bowlHTML } from './feeding';
import * as THREE from 'three';
import { CAMP } from '../world/zones';
import { heightAt } from '../world/height';
import { disposeGroup } from '../core/voxel';
import { fenceGhost, postGhost, tintGhost, GHOST_TEXT } from './fenceArt';
import { LAYOUT, segDist, angOf, type Defense } from './defense';

type Slot = Defense['slots'][number];
type Fence = Defense['fences'][number];

export class Placement {
  open = false;
  private tab: 'post' | 'fence' | 'tower' = 'post';
  /** your turn on top of the automatic direction (along the camp circle), in 15° steps */
  private rot = 0;
  /** the direction the fence under the cursor actually takes */
  private dir = 0;
  private held: Slot | null = null;
  private ghost: THREE.Group | null = null; private ghostKey = ''; private ok = false; private why = '';
  private bar = Object.assign(document.createElement('div'), { className: 'placebar' });
  private tip = Object.assign(document.createElement('div'), { className: 'placewhy' });
  /** 防守點 tab: a name tag over every post (⚔ 近戰點 orange / ➶ 遠程高台 blue) so you can see what is what */
  private tags = Object.assign(document.createElement('div'), { className: 'placetags' });
  private tagV = new THREE.Vector3();
  private ndc = new THREE.Vector2(); private px = 0; private py = 0; private down: { x: number; y: number } | null = null;
  private at: { x: number; z: number } | null = null;
  private hover: Fence | Slot | null = null;
  private ray = new THREE.Raycaster();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private canvas: HTMLElement, private d: Defense,
    private ui: { toast(t: string, c: string): void; inv(): string; block(tab: string): string; whereWhy(id: string, x: number, z: number): string; moveTo(id: string, x: number, z: number): void; label(id: string): [string, string]; feet(): { x: number; z: number; r: number }[] }) {
    addEventListener('pointermove', e => { this.px = e.clientX; this.py = e.clientY; this.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
    canvas.addEventListener('pointerdown', e => { if (this.open) this.down = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerup', e => {
      if (!this.open || !this.down) return; const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6; this.down = null;
      if (moved) return; // that was a camera drag
      if (e.button === 0) this.confirm(); else if (e.button === 2) this.cancel();
    });
    canvas.addEventListener('contextmenu', e => { if (this.open) e.preventDefault(); });
    // on window: the canvas sits under the HUD layers, so a wheel over them never reached it
    addEventListener('wheel', e => { if (this.open && this.tab === 'fence' && Math.abs(e.deltaY) > 0) this.turn(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    addEventListener('keydown', e => {
      if (!this.open) return;
      const c = e.code; let used = true;
      if (c === 'Escape' || c === 'KeyB') { if (!e.repeat) this.close(); }
      else if (c === 'Digit1') this.setTab('post'); else if (c === 'Digit2') this.setTab('fence');
      else if (c === 'KeyF' || c === 'Enter') { if (!e.repeat) this.confirm(); }
      else if (c === 'KeyR') this.turn(e.shiftKey ? -1 : 1);
      else if (c === 'KeyX') this.cancel();
      else used = false;
      if (used) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true });
  }
  /** fences: the camera rises to show the whole ring */
  get wideView() { return this.open && (this.tab === 'fence' || this.tab === 'post'); }
  /** built buildings' footprints, drawn while placing */
  private feet: THREE.Group | null = null;
  private showFeet(on: boolean) {
    if (this.feet) { disposeGroup(this.feet); this.feet.removeFromParent(); this.feet = null; }
    if (!on) return;
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    for (const f of this.ui.feet()) {
      const m = new THREE.Mesh(new THREE.RingGeometry(f.r - 0.12, f.r, 40), mat);
      m.rotation.x = -Math.PI / 2; m.position.set(f.x, heightAt(f.x, f.z) + 0.08, f.z); m.renderOrder = 5; g.add(m);
    }
    this.scene.add(g); this.feet = g;
  }
  /** the mouse wheel turns the fence instead of zooming */
  get wheelBusy() { return this.open && this.tab === 'fence'; }

  toggle() { if (this.open) this.close(); else { const why = this.ui.block(this.tab); if (why) return this.ui.toast(why, '#ffd27a'); this.open = true; this.d.placing = true; document.body.append(this.bar, this.tip, this.tags); this.paintBar(); this.showFeet(true); } }
  /** from the 營地建設 panel: open straight on 防守點 or 柵欄 */
  /** the building being moved (tab 'tower' = move one building) */
  private moving = 'tower';
  openMove(id: string) { this.moving = id; this.openTab('tower'); }
  openTab(t: 'post' | 'fence' | 'tower') { this.tab = t; if (!this.open) this.toggle(); if (this.open) this.setTab(t); }
  close() { this.showFeet(false); this.open = false; this.d.placing = false; this.held = null; this.clearGhost(); this.bar.remove(); this.tip.remove(); this.tags.remove(); this.tags.innerHTML = ''; }
  private setTab(t: 'post' | 'fence' | 'tower') { this.tab = t; this.held = null; this.clearGhost(); this.paintBar(); this.showFeet(true); }
  private turn(k: number) { this.rot = (this.rot + 15 * k + 360) % 360; }
  private clearGhost() { if (this.ghost) { disposeGroup(this.ghost); this.ghost.removeFromParent(); } this.ghost = null; this.ghostKey = ''; }

  private paintBar() {
    const used = this.d.fences.length, max = this.d.segBudget();
    if (this.tab === 'tower') { const [nm, rule] = this.ui.label(this.moving); this.bar.innerHTML = `<b>${nm}</b><span>${rule}</span><small>左鍵放下 · <kbd>Esc</kbd> ${nm.startsWith('蓋') ? '取消（不花材料）' : '離開（移動免費）'}</small>`; return; }
    this.bar.innerHTML = `<b>營地擺放</b><span class="${this.tab === 'post' ? 'on' : ''}"><kbd>1</kbd> 防守點</span><span class="${this.tab === 'fence' ? 'on' : ''}"><kbd>2</kbd> 柵欄</span>`
      + (this.tab === 'fence' ? `<span>剩 <b>${max - used}</b> / ${max} 段 · 下一段 木材 ${LAYOUT.segWood}、石材 ${LAYOUT.segStone}（有 ${this.ui.inv()}）</span><small>左鍵放下 · 右鍵或 <kbd>X</kbd> 拆除（材料全退）· 被打垮的柵欄會整段消失 · 自動沿營火圓弧擺，滾輪或 <kbd>R</kbd> 再轉 15°（Shift+R 反轉）· <kbd>Esc</kbd> 離開</small>`
        : `<span class="what">${this.held ? `移動中：<b>${this.held.name}</b>，點地面放下（右鍵取消）` : '防守點＝夜襲時留守契獸站崗的位置。點一個拿起來，再點新位置放下'}</span>`
          + `<small><i class="pk melee">⚔ 近戰點</i> 擋在前面近身打（離營火 ${LAYOUT.melee[0]}–${LAYOUT.melee[1]} m、互隔 ${LAYOUT.meleeGap} m） · <i class="pk high">➶ 遠程高台</i> 站上去從高處遠程攻擊（${LAYOUT.high[0]}–${LAYOUT.high[1]} m、互隔 ${LAYOUT.highGap} m）${this.d.platUp() ? '' : '：<b>還沒有</b>，蓋瞭望塔 Lv1 後會出現第 1 座'} · 派誰站崗：走到點旁按 <kbd>G</kbd> · <kbd>Esc</kbd> 離開</small>`);
  }

  private confirm() {
    const a = this.at; if (!a) return;
    if (this.tab === 'tower') { if (!this.ok) return this.ui.toast(this.why, '#ff8a7a'); this.ui.moveTo(this.moving, a.x, a.z); this.close(); return; }
    if (this.tab === 'post') {
      if (!this.held) {
        let best: Slot | null = null, bd = 2.2; for (const s of this.d.slots) { const dd = Math.hypot(s.x - a.x, s.z - a.z); if (dd < bd) { bd = dd; best = s; } }
        if (best) { this.held = best; this.clearGhost(); } this.paintBar(); return;
      }
      if (!this.ok) return this.ui.toast(this.why, '#ff8a7a');
      const s = this.held; this.d.movePost(s, a.x, a.z); this.held = null; this.clearGhost(); this.paintBar();
      this.ui.toast(`${s.name}移好了`, '#ffe7a0'); return;
    }
    if (!this.ok) return this.ui.toast(this.why, '#ff8a7a');
    const strong = this.d.addFence(a.x, a.z, this.dir); this.paintBar();
    this.ui.toast(`柵欄 +1 段（木材 -${LAYOUT.segWood}、石材 -${LAYOUT.segStone}${strong ? '、紋石 -1，耐久 ×2' : ''}）`, '#ffe7a0');
  }
  private cancel() {
    if (this.tab === 'post') { if (this.held) { this.held = null; this.clearGhost(); this.paintBar(); } return; }
    const h = this.hover; if (!h || 'kind' in h) return;
    const back = this.d.removeFence(h); this.paintBar();
    this.ui.toast(back ? `拆掉一段柵欄（木材 +${LAYOUT.segWood}、石材 +${LAYOUT.segStone}）` : '拆掉一段柵欄', '#c8c8c8');
  }

  update() {
    if (!this.open) return;
    const why = this.ui.block(this.tab); if (why) { this.close(); this.ui.toast(why, '#ffd27a'); return; }
    this.ray.setFromCamera(this.ndc, this.camera);
    const y0 = heightAt(CAMP.x, CAMP.z), o = this.ray.ray.origin, dv = this.ray.ray.direction;
    if (dv.y >= -0.01) { this.at = null; return; }
    const t = (y0 - o.y) / dv.y; let x = o.x + dv.x * t, z = o.z + dv.z * t;
    // posts: the ghost shows only while one is held; fences: the ghost snaps its ends to a neighbour within 1 m
    let key = '', ok = true, why2 = '';
    this.hover = null;
    if (this.tab === 'tower') { ok = !(why2 = this.ui.whereWhy(this.moving, x, z)); key = 't'; }
    else if (this.tab === 'post') {
      if (this.held) { ok = !(why2 = this.d.postWhy(this.held, x, z)); key = `p${this.held.kind}`; }
      else { let bd = 2.2; for (const s of this.d.slots) { const dd = Math.hypot(s.x - x, s.z - z); if (dd < bd) { bd = dd; this.hover = s; } } }
    } else {
      for (const f of this.d.fences) if (segDist(f, x, z) < 1) { this.hover = f; break; }
      // by default a segment lies along the circle around the fire (15° steps); R / the wheel turn it from there
      const tang = Math.round(((angOf(x, z) + 90) % 180) / 15) * 15; this.dir = (tang + this.rot + 360) % 180;
      const sn = this.d.snapFence(x, z, this.dir); x = sn.x; z = sn.z;
      ok = !(why2 = this.d.fenceWhy(x, z, this.dir)); key = 'f';
    }
    this.at = { x, z }; this.ok = ok; this.why = why2;
    if (!key) this.clearGhost();
    else {
      if (key !== this.ghostKey) {
        this.clearGhost(); this.ghostKey = key;
        this.ghost = key === 'f' ? fenceGhost(this.scene, { x: -LAYOUT.seg / 2, z: 0 }, { x: LAYOUT.seg / 2, z: 0 }, ok) : postGhost(this.scene, 0, 0, key === 't' ? 1.8 : this.held?.kind === 'melee' ? 9.5 : 1.4, ok);
        (this.ghost as THREE.Group & { ok?: boolean }).ok = ok;
      }
      const g = this.ghost as THREE.Group & { ok?: boolean };
      g.position.set(x, heightAt(x, z) + (this.held?.kind === 'high' ? 0 : 0), z); g.rotation.y = key === 'f' ? (90 - this.dir) * Math.PI / 180 : 0;
      if (g.ok !== ok) { tintGhost(g, ok); g.ok = ok; }
    }
    // name tags over the posts (防守點 tab only)
    if (this.tab === 'post') {
      const list = this.d.slots, kids = this.tags.children;
      while (kids.length < list.length) this.tags.appendChild(document.createElement('div'));
      while (kids.length > list.length) kids[kids.length - 1].remove();
      list.forEach((s, i) => {
        const el = kids[i] as HTMLElement, hi = s.kind === 'high';
        this.tagV.set(s.x, heightAt(s.x, s.z) + (hi ? 3.6 : 2.4), s.z).project(this.camera);
        const vis = this.tagV.z < 1 && Math.abs(this.tagV.x) < 1.1 && Math.abs(this.tagV.y) < 1.1;
        el.style.display = vis ? '' : 'none'; if (!vis) return;
        const txt = `${hi ? '➶ 遠程高台' : '⚔ 近戰點'}<small>${s.member ? (s.member.nick ?? s.member.c.name) + bowlHTML(s.member, 12) : s.hero ? '主角' : '空著'}</small>`;
        if (el.dataset.t !== txt) { el.dataset.t = txt; el.innerHTML = txt; }
        el.className = `ptag ${hi ? 'high' : 'melee'}${s === this.held ? ' held' : s === this.hover ? ' hov' : ''}`;
        el.style.transform = `translate(${(this.tagV.x + 1) / 2 * innerWidth}px, ${(1 - this.tagV.y) / 2 * innerHeight}px) translate(-50%, -100%)`;
      });
    } else if (this.tags.childElementCount) this.tags.innerHTML = '';
    // the reason (or what a click does) next to the cursor
    const h = this.hover;
    const txt = this.tab === 'fence' && h && !('kind' in h) ? `右鍵拆除（退木材 ${LAYOUT.segWood}、石材 ${LAYOUT.segStone}）`
      : this.tab === 'post' && !this.held ? (h && 'kind' in h ? `左鍵拿起 ${h.name}` : '') : key ? (ok ? '可以放' : why2) : '';
    this.tip.textContent = txt; this.tip.style.display = txt ? '' : 'none';
    this.tip.style.color = (this.tab === 'fence' && h && !('kind' in h)) || (this.tab === 'post' && !this.held) ? '#ffe7a0' : ok ? GHOST_TEXT.ok : GHOST_TEXT.bad;
    this.tip.style.transform = `translate(${Math.min(this.px + 16, innerWidth - this.tip.offsetWidth - 8)}px, ${this.py + 12}px)`;
  }
}
