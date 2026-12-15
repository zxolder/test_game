// 防守點卡 (指定替補, 12/15): F at a defence post (day and dusk; at night look only), or a cell in the beasts page's
// 防守配置 tab. Three cells — 站點, 替補 1, 替補 2 (the hero's party: 替補 1 / 2 only). Click a cell to pick a beast,
// ↑↓ reorders the subs, X clears the chosen cell. A beast already in another cell asks first.
// Layout borrows .bldcard until the art line's card arrives.
import { ELEMENT_INFO, type Element } from '../creatures/species';
import { BASE, memberStats, mult, spById, type Member } from '../battle/battle';
import { subs, TEAM } from './subs';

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
  el = Object.assign(document.createElement('div'), { className: 'bldcard pcard' });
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
      if (t.closest('[data-pclear]')) return this.clear();
      const mv = t.closest('[data-pmove]') as HTMLElement | null; if (mv) return this.move(+mv.dataset.pmove!);
      const row = t.closest('[data-row]') as HTMLElement | null;
      if (row) { this.sel = +row.dataset.row!; this.choosing = !this.ro && !(this.choosing && this.sel === +row.dataset.row!) ; this.ask = undefined; this.render(); }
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
    if (!this.open) document.body.appendChild(this.el);
    this.render();
  }
  close() { this.el.remove(); this.choosing = false; this.ask = undefined; this.onChange?.(); }

  /** the cell a beast sits in, in words (undefined: free) */
  cellOf(m: Member): string | undefined {
    const st = this.h.posts().find(p => p.member === m); if (st) return `${st.name}站點`;
    const w = subs.where(m.seed); if (!w) return;
    return `${w.key === TEAM ? '出營隊伍' : this.h.posts().find(p => p.id === w.key)?.name ?? '防守點'}替補 ${w.i + 1}`;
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

  private beastLine(m: Member | undefined, empty = '空') {
    if (!m) return `<span class="pnone">${empty}</span>`;
    const el = ELEMENT_INFO[spById(m.sp).element], max = memberStats(m).max, low = m.hp <= max * 0.5;
    return `<b>${nm(m)}</b> <small>Lv${m.lv}</small> <span class="el" style="--c:${el.color}">${el.name}</span>${low ? ` <span class="ptg red">生命 ${Math.round(Math.max(0, m.hp) / max * 100)}%</span>` : ''}${subs.used.has(m.seed) ? ' <span class="ptg">今晚已上場</span>' : ''}`;
  }
  render() {
    const p = this.post, party = this.h.party(), ro = this.ro;
    if (!this.team && !p) return this.close();
    const list = subs.get(this.key).map(s => party.find(m => m.seed === s));
    const rows: string[] = [];
    if (!this.team) rows.push(`<tr class="prow${this.sel === 0 ? ' on' : ''}" data-row="0"><td class="k">站點</td><td>${p!.hero ? '<b>主角</b>（站在點上自動揮劍）' : this.beastLine(p!.member)}</td></tr>`);
    for (const r of [1, 2]) rows.push(`<tr class="prow${this.sel === r ? ' on' : ''}" data-row="${r}"><td class="k">替補 ${r}</td><td>${this.beastLine(list[r - 1], r === 2 && !list[0] ? '空（先放替補 1）' : '空')}</td></tr>`);
    let chooser = '';
    if (this.ask) {
      chooser = `<div class="pconf">${nm(this.ask.m)} 現在是${this.cellOf(this.ask.m)}，改到這裡？原本的位置會空出來。<div class="acts"><button class="wbtn gold" data-yes>確定 <kbd>Enter</kbd></button><button class="wbtn" data-no>取消 <kbd>Esc</kbd></button></div></div>`;
    } else if (this.choosing && !ro) {
      const cand = party.filter(m => this.fits(m)).sort((a, b) => (+!!this.cellOf(a) - +!!this.cellOf(b)) || (+this.good(b) - +this.good(a)));
      chooser = `<div class="plist"><div class="ph">選一隻放到「${this.sel === 0 ? '站點' : `替補 ${this.sel}`}」${!this.team && p!.kind === 'high' ? '（遠程高台只放遠程）' : ''}</div>${cand.map(m => {
        const at = this.cellOf(m), max = memberStats(m).max;
        return `<button class="popt" data-pick="${m.seed}">${this.beastLine(m).replace(/ <span class="ptg red">.*?<\/span>/, '')}${this.good(m) ? ' <span class="ptg good">今晚有利</span>' : ''}${at ? ` <span class="ptg">已在${at}</span>` : ''}${m.hp <= max * 0.5 ? ` <span class="ptg red">生命 ${Math.round(Math.max(0, m.hp) / max * 100)}%</span>` : ''}</button>`;
      }).join('') || '<p class="pnone">沒有可以放的留守契獸（只有留守的契獸能當替補）</p>'}</div>`;
    }
    const kind = this.team ? '出營隊伍' : p!.kind === 'high' ? '遠程高台' : '近戰點';
    this.el.innerHTML = `<div class="hd"><div><div class="nm">${this.team ? '出營替補' : p!.name}<span class="lv">${kind}</span></div>
      <div class="what">${this.team ? '跟你出營的契獸倒下時（夜襲，或營火 16 公尺內的白天戰鬥），先上替補 1，不行再上替補 2。' : '站點的契獸倒下時，先上替補 1；替補 1 倒下、用過或生命不到一半，就上替補 2。'}每隻替補每晚只上一次，名單用完這裡就空著。</div></div>
      <span class="x" data-pclose>✕ <kbd>Esc</kbd></span></div>
      <table>${rows.join('')}</table>${chooser}
      ${ro ? '<p class="pro">入夜後只能查看，天亮後才能改。</p>' : ''}
      <div class="foot">${ro ? '' : `<kbd>點格子</kbd> 指派 · <kbd>↑</kbd><kbd>↓</kbd> 調整替補順序 <button class="mini" data-pmove="-1">↑</button><button class="mini" data-pmove="1">↓</button> · <kbd>X</kbd> 清空 <button class="mini" data-pclear>清空</button> · `}<kbd>F</kbd> 關閉</div>`;
  }
}
