// 防守點卡 (指定替補, 12/15): F at a defence post (day and dusk; at night look only), or a cell in the beasts page's
// 防守配置 tab. Three cells — 站點, 替補 1, 替補 2 (the hero's party: 替補 1 / 2 only). Click a cell to pick a beast,
// ↑↓ reorders the subs, X clears the chosen cell. A beast already in another cell asks first.
// Layout borrows .bldcard until the art line's card arrives.
import { ELEMENT_INFO, type Element } from '../creatures/species';
import { BASE, memberStats, mult, spById, type Member } from '../battle/battle';
import { subs, TEAM } from './subs';
import { drawSprite } from './beastCard';
import { iconURL } from './icons';

export interface PostView { id: string; name: string; kind: 'melee' | 'high'; member?: Member; hero?: boolean }
export interface PostHost {
  posts(): PostView[];
  setStation(id: string, m: Member | undefined): void;
  night(): boolean;
  /** tonight's raider elements (for sorting the pick list) */
  foeEls(): Element[];
  party(): Member[];
  toast(t: string, c: string): void;
}

const nm = (m: Member) => m.nick ?? m.c.name;

export class PostCard {
  el = Object.assign(document.createElement('div'), { className: 'book mid pcard' });
  private key = ''; private sel = 1; private choosing = false; private ask?: { m: Member; row: number };
  onChange?: () => void;

  constructor(private h: PostHost) {
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-pclose]')) return this.close();
      const pk = t.closest('[data-pick]') as HTMLElement | null;
      if (pk) { const m = this.h.party().find(o => o.seed === +pk.dataset.pick!); if (m) this.pick(m); return; }
      if (t.closest('[data-yes]') && this.ask) { this.put(this.ask.m, this.ask.row); return; }
      if (t.closest('[data-no]')) { this.ask = undefined; return this.render(); }
      { const rr = t.closest('[data-row]') as HTMLElement | null; if (rr && t.closest('[data-pclear], [data-pmove]')) this.sel = +rr.dataset.row!; }
      if (t.closest('[data-pclear]')) return this.clear();
      const mv = t.closest('[data-pmove]') as HTMLElement | null; if (mv) return this.move(+mv.dataset.pmove!);
      const row = t.closest('[data-row]') as HTMLElement | null;
      if (row) { this.sel = +row.dataset.row!; this.ask = undefined; this.render(); }
    });
    addEventListener('keydown', e => {
      if (!this.open) return;
      const c = e.code, ro = this.ro;
      const own = ['Escape', 'KeyF', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyX', 'Enter', 'Space', 'Digit1', 'Digit2', 'Digit3', 'KeyQ', 'KeyE', 'Tab'];
      if (!own.includes(c)) return;
      e.stopImmediatePropagation(); e.preventDefault(); if (e.repeat) return;
      if (c === 'Escape') { if (this.ask || this.choosing) { this.ask = undefined; this.choosing = false; this.render(); } else this.close(); }
      else if (c === 'KeyF' || c === 'Tab') this.close();
      else if (c === 'Enter' || c === 'Space') { if (this.ask) this.put(this.ask.m, this.ask.row); else if (!ro) { this.choosing = !this.choosing; this.render(); } }
      else if (/^Digit[1-3]$/.test(c)) { const r = +c.slice(5) - (this.team ? 0 : 1); if (r >= this.first && r <= 2) { this.sel = r; this.choosing = !ro; this.ask = undefined; this.render(); } }
      else if (c === 'KeyW' || c === 'KeyS') { this.sel = Math.max(this.first, Math.min(2, this.sel + (c === 'KeyS' ? 1 : -1))); this.render(); }
      else if (c === 'ArrowUp' || c === 'ArrowDown') this.move(c === 'ArrowDown' ? 1 : -1);
      else if (c === 'KeyX') this.clear();
    }, true);
  }

  get open() { return this.el.isConnected; }
  private get team() { return this.key === TEAM; }
  /** rows: 0 = 站點 (posts only), 1 = 替補 1, 2 = 替補 2 */
  private get first() { return this.team ? 1 : 0; }
  private get ro() { return this.h.night(); }
  private get post() { return this.h.posts().find(p => p.id === this.key); }
  show(key: string, row?: number) {
    this.key = key; this.sel = row ?? 1; this.choosing = row !== undefined && !this.ro; this.ask = undefined;
    if (!this.open) { this.solo = !document.body.classList.contains('bookopen'); if (this.solo) { document.body.append(this.veil); document.body.classList.add('bookopen'); } document.body.appendChild(this.el); }
    this.render();
  }
  private veil = Object.assign(document.createElement('div'), { className: 'bveil' }); private solo = false;
  close() { if (this.solo && this.open) { this.veil.remove(); document.body.classList.remove('bookopen'); } this.el.remove(); this.choosing = false; this.ask = undefined; this.onChange?.(); }

  /** the cell a beast sits in, in words (undefined: free) */
  cellOf(m: Member): string | undefined {
    const st = this.h.posts().find(p => p.member === m); if (st) return `${st.name}・站點`;
    const w = subs.where(m.seed); if (!w) return;
    return `${w.key === TEAM ? '出營隊伍' : this.h.posts().find(p => p.id === w.key)?.name ?? '防守點'}・替補 ${w.i + 1}`;
  }
  private fits(m: Member) { return !!m.stay && !m.away && (this.team || this.post?.kind !== 'high' || BASE[m.sp].range > 2); }
  private good(m: Member) { const el = spById(m.sp).element; return this.h.foeEls().some(f => mult(el, f) > 1); }

  private pick(m: Member) {
    if (this.ro) return;
    const here = this.sel === 0 ? this.post?.member === m : subs.get(this.key)[this.sel - 1] === m.seed;
    if (here) { this.choosing = false; return this.render(); }
    if (this.cellOf(m)) { this.ask = { m, row: this.sel }; return this.render(); }
    this.put(m, this.sel);
  }
  private put(m: Member, row: number) {
    this.ask = undefined; this.choosing = false;
    if (row === 0) { subs.drop(m.seed); this.h.setStation(this.key, m); }
    else {
      const st = this.h.posts().find(p => p.member === m); if (st) this.h.setStation(st.id, undefined);
      subs.set(this.key, row - 1, m.seed);
    }
    this.sel = row === 0 ? 0 : Math.min(row, subs.count(this.key)); this.onChange?.(); this.render();
  }
  private clear() {
    if (this.ro) return;
    if (this.sel === 0) { if (this.post?.member || this.post?.hero) this.h.setStation(this.key, undefined); }
    else subs.clear(this.key, this.sel - 1);
    this.onChange?.(); this.render();
  }
  private move(d: number) {
    if (this.ro || this.sel < 1) return;
    if (subs.move(this.key, this.sel - 1, d)) { this.sel += d; this.onChange?.(); }
    this.render();
  }

  private chip(m: Member) { const el = ELEMENT_INFO[spById(m.sp).element]; return `<span class="chip" style="background:${el.color};color:#1b140e">${el.name}</span>`; }
  private beastLine(m: Member | undefined, empty = '空') {
    if (!m) return `<span class="pnone">${empty}</span>`;
    const el = ELEMENT_INFO[spById(m.sp).element], max = memberStats(m).max, low = m.hp <= max * 0.5;
    return `<b>${nm(m)}</b> <small>Lv${m.lv}</small> <span class="el" style="--c:${el.color}">${el.name}</span>${low ? ` <span class="ptg red">生命 ${Math.round(Math.max(0, m.hp) / max * 100)}%</span>` : ''}${subs.used.has(m.seed) ? ' <span class="ptg">今晚已上場</span>' : ''}`;
  }
  /** one slot of the left column (手冊第二批 .sslot): label, sprite, name/level/element, life bar, order arrows */
  private slot(r: number, m: Member | undefined, lab: string, hero = false) {
    const on = this.sel === r ? ' on' : '';
    if (hero) return `<div class="sslot${on}" data-row="${r}"><span class="sl">${lab}</span><img src="${iconURL('ui_crest', 3)}" alt=""><div><div class="t"><b>主角</b></div><small>站在點上自動揮劍</small></div></div>`;
    if (!m) return `<div class="sslot empty${on}" data-row="${r}"><span class="sl">${lab}</span><span class="add">${this.ro ? '空' : r === 2 && !subs.get(this.key)[0] ? '＋ 指派（先放替補 1）' : '＋ 指派'}</span></div>`;
    const max = memberStats(m).max, hp = Math.max(0, m.hp) / max * 100, low = hp <= 50;
    return `<div class="sslot${low ? ' low' : ''}${on}" data-row="${r}"><span class="sl">${lab}</span><canvas width="64" height="64" data-sp="${m.sp}" data-sh="${m.shiny ? 1 : 0}"></canvas><div><div class="t"><b>${nm(m)}</b><small>Lv${m.lv}</small>${this.chip(m)}</div><div class="bar"><i style="width:${hp}%;${low ? 'background:#e0483a' : ''}"></i></div>${low && r ? '<small class="red">生命不足，今晚不會上場</small>' : subs.used.has(m.seed) ? '<small class="red">今晚已上場</small>' : ''}</div>${r && !this.ro ? `<span class="ord"><i data-pmove="-1">▲</i><br><i data-pmove="1">▼</i></span><span class="clr" data-pclear>✕</span>` : ''}</div>`;
  }
  render() {
    const p = this.post, party = this.h.party(), ro = this.ro;
    if (!this.team && !p) return this.close();
    const list = subs.get(this.key).map(s => party.find(m => m.seed === s));
    const cells = (this.team ? '' : this.slot(0, p!.member, '站點', p!.hero)) + this.slot(1, list[0], '替補 1') + this.slot(2, list[1], '替補 2');
    const rowName = this.sel === 0 ? '站點' : `替補 ${this.sel}`;
    let right = '';
    if (this.ask) right = `<h4>改位置？</h4><div class="pconf">${nm(this.ask.m)} 現在是${this.cellOf(this.ask.m)}，改到「${rowName}」？原本的位置會空出來。<div class="acts"><button class="wbtn gold" data-yes>確定 <kbd>Enter</kbd></button><button class="wbtn" data-no>取消 <kbd>Esc</kbd></button></div></div>`;
    else if (ro) right = `<h4>今晚鎖定</h4><p class="pro">入夜後只能查看，天亮後才能改。</p>`;
    else {
      const cand = party.filter(m => this.fits(m)).sort((a, b) => (+!!this.cellOf(a) - +!!this.cellOf(b)) || (+this.good(b) - +this.good(a)));
      right = `<h4>選擇：${rowName} <small>${!this.team && p!.kind === 'high' ? '遠程高台只放遠程' : '只列留守契獸'}</small></h4>${cand.map(m => {
        const at = this.cellOf(m), max = memberStats(m).max, hp = Math.max(0, m.hp) / max * 100, here = this.sel === 0 ? p?.member === m : list[this.sel - 1] === m;
        const tag = here ? '<span class="ptag gold">在這裡</span>' : m.hp <= max * 0.5 ? '<span class="ptag red">生命不足</span>' : at ? `<span class="ptag gray">已在 ${at}</span>` : this.good(m) ? '<span class="ptag good">今晚有利 ✓</span>' : '';
        return `<div class="pr${here ? ' sel' : ''}" data-pick="${m.seed}"><canvas width="64" height="64" data-sp="${m.sp}" data-sh="${m.shiny ? 1 : 0}"></canvas><div><div class="t"><b>${nm(m)}</b><small>Lv${m.lv}</small>${this.chip(m)}</div><div class="bar"><i style="width:${hp}%;${hp <= 50 ? 'background:#e0483a' : ''}"></i></div></div>${tag}</div>`;
      }).join('') || '<p class="pnone">沒有可以放的留守契獸（只有留守的契獸能當替補）</p>'}`;
    }
    const kind = this.team ? '出營隊伍' : p!.kind === 'high' ? '遠程防守點' : '近戰防守點';
    const foes = [...new Set(this.h.foeEls())].map(e => `<b style="color:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</b>`).join('、');
    this.el.innerHTML = `<div class="hd"><img class="hic" src="${iconURL(this.team ? 'ui_paw' : p!.kind === 'high' ? 'b_tower' : 'b_wall', 2)}" alt=""><span class="ttl">${this.team ? '出營替補' : p!.name} <small>${kind}</small></span><span class="x" data-pclose>✕ <span class="k">Esc</span></span></div>
      <div class="bd pg2 ppg"><div><h4>站點與替補 <small>${this.team ? '跟你出營的契獸倒下時依序補上' : '站點倒下時，依序從營火跑來接手'}</small></h4><div class="slist">${cells}</div>
        <div class="panel2 pnote">${foes ? `今晚預告：${foes} 屬性的敵人<br>` : ''}每隻替補每晚只上場一次・生命不到一半不會上場</div></div>
        <div class="pick2">${right}</div></div>
      <div class="ft">${ro ? '' : `<span><span class="k">點格子</span> 選位置</span><span><span class="k">點契獸</span> 指派</span><span><span class="k">↑</span><span class="k">↓</span> 換順序</span><span><span class="k">X</span> 清空</span>`}<span><span class="k">F</span><span class="k">Esc</span> 關閉</span><span class="r">入夜後只能看，不能改</span></div>`;
    this.el.querySelectorAll<HTMLCanvasElement>('canvas[data-sp]').forEach(c => drawSprite(c, c.dataset.sp!, c.dataset.sh === '1', 2));
  }
}
