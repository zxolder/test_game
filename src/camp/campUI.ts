// Camp UI (planning spec 「營地操作介面全面檢視與改善規劃」, art mockup camp-ui.html):
//  · the building card (F at a building): now → next level, cost as have / need, damage, locks, the working beast,
//    the building's own function (料理 / 打護符 / 契獸總覽); U upgrades or repairs, the card stays and lights what changed
//  · the 營地建設 panel (B anywhere in camp): tabs 建築 / 防守點 / 柵欄 (Q E), rows W S, F opens a card, U acts, Enter places
//  · the N confirm by the campfire and the day-2 tip card
import { RES_INFO, type Res } from '../world/explore';
import { iconURL } from './icons';

export type Cost = Partial<Record<Res, number>>;
export interface BInfo {
  id: string; name: string; lv: number; max: number; what: string;
  /** label, now, next (null: already the top level) */
  rows: [string, string, string | null][];
  nextLv: number | null;
  /** ok: can be built or upgraded (given the resources) · max · cap: chapter 2 materials · day / story: not open yet · hurt */
  state: 'ok' | 'max' | 'cap' | 'day' | 'story' | 'hurt';
  lock?: string;
  cost?: Cost; repair?: Cost; repairNote?: string;
  work?: string; workHint?: string;
  fn?: { label: string; key: string };
  /** a second action on the card (營火 at dusk: H 加柴) */
  extra?: { label: string; key: string; run: () => void };
  /** can be picked up and put somewhere else around the fire */
  move?: boolean;
}
export interface PostsInfo {
  melee: { name: string; who: string }[];
  high: { name: string; who: string; state: 'up' | 'build' | 'lock'; need?: string }[];
  platCost: Cost;
  fence: { used: number; max: number; hp: number; wood: number; wallLv: number; next: string };
}
export interface UIHost {
  ids: string[];
  info(id: string): BInfo;
  inv(): Record<Res, number>;
  /** '' = done, otherwise why not */
  upgrade(id: string): string;
  repair(id: string): string;
  func(id: string): void;
  /** pick the building up and place it again */
  move(id: string): void;
  /** rows to make glow (guidance) */
  glow?(): string[];
  near(): string | null;
  placeBlock(): string;
  openPlace(tab: 'post' | 'fence'): void;
  posts(): PostsInfo;
  buildPlat(): string;
  toast(t: string, c: string): void;
}

const RES_ORDER: Res[] = ['wood', 'stone', 'berry', 'crystal'];
export const short = (c: Cost | undefined, inv: Record<Res, number>) => !!c && (Object.keys(c) as Res[]).some(r => inv[r] < c[r]!);
/** have / need per resource; the short ones red with 「差 N」 */
export function resHTML(c: Cost | undefined, inv: Record<Res, number>, compact = false) {
  if (!c || !Object.keys(c).length) return '<span class="res">免費</span>';
  return (Object.keys(c) as Res[]).sort((a, b) => RES_ORDER.indexOf(a) - RES_ORDER.indexOf(b)).map(r => {
    const need = c[r]!, have = inv[r], lack = have < need;
    return `<span class="res${lack ? ' short' : ''}" title="${RES_INFO[r].name}"><img src="${iconURL(r, 2)}" alt="${RES_INFO[r].name}">${compact && !lack ? need : `<b>${have}</b>／${need}`}${lack ? `<small>差 ${need - have}</small>` : ''}</span>`;
  }).join('');
}
const esc = (s: string) => s.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]!));
/** one line for the next level: what changes (the panel row, the upgrade toast) */
export function diffLine(i: BInfo, html = true) {
  if (i.nextLv == null) return '';
  const ch = i.rows.filter(r => r[2] != null && r[2] !== r[1]);
  const b = (s: string) => html ? `<b>${esc(s)}</b>` : s;
  if (!i.lv) return '蓋好後：' + ch.map(r => `${r[0]} ${b(r[2]!)}`).join('、');
  return `Lv${i.nextLv}：` + ch.map(r => `${r[0]} ${r[1]} → ${b(r[2]!)}`).join('、');
}

// ---------------------------------------------------------------------------------------------------- building card
export class BuildCard {
  el = Object.assign(document.createElement('div'), { className: 'bldcard' });
  id = '';
  /** opened from the panel: stays open away from the building */
  remote = false;
  private html = '';
  private hotUntil = 0; private hot = new Set<number>(); private doneLv = 0;
  private msg = '';
  constructor(private host: UIHost) {
    this.el.addEventListener('click', e => {
      const a = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null; if (!a || (a as HTMLButtonElement).disabled) return;
      this.act(a.dataset.act!);
    });
    addEventListener('keydown', e => {
      if (!this.open || e.repeat) return;
      const c = e.code; let used = true;
      if (c === 'Escape') this.close();
      else if (c === 'KeyU') this.act('main');
      else if (this.host.info(this.id).extra && c === `Key${this.host.info(this.id).extra!.key}`) this.act('extra');
      else if (c === 'KeyM' && this.host.info(this.id).move) { this.close(); this.host.move(this.id); }
      else if (c === 'KeyF') { if (this.host.info(this.id).fn && !this.host.info(this.id).repairNote && this.host.info(this.id).state !== 'hurt') this.act('fn'); else this.close(); }
      else used = false;
      if (used) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true });
  }
  get open() { return this.el.isConnected; }
  show(id: string, remote = false) { this.id = id; this.remote = remote; this.msg = ''; this.doneLv = 0; this.hot.clear(); this.html = ''; document.body.appendChild(this.el); this.render(); }
  close() { this.el.remove(); }
  private act(a: string) {
    const i = this.host.info(this.id);
    if (a === 'fn') { if (i.state === 'hurt') { this.msg = '受損了，先修理'; return this.render(); } this.close(); return this.host.func(this.id); }
    if (a === 'x') return this.close();
    if (a === 'extra') { i.extra?.run(); return this.render(); }
    if (a === 'move') { this.close(); return this.host.move(this.id); }
    if (a !== 'main') return;
    if (i.state === 'hurt') {
      const why = this.host.repair(this.id); this.msg = why;
      if (!why) { this.doneLv = 0; this.hotUntil = performance.now() + 2000; this.hot = new Set(i.rows.map((_, k) => k)); this.msg = ''; this.flash('修好了！'); }
      return this.render();
    }
    if (i.state !== 'ok') return;
    const before = i.rows.map(r => r[1]), why = this.host.upgrade(this.id);
    if (why) { this.msg = why; return this.render(); }
    const now = this.host.info(this.id);
    this.hot = new Set(now.rows.map((r, k) => r[1] !== before[k] ? k : -1).filter(k => k >= 0));
    this.hotUntil = performance.now() + 2000; this.msg = '';
    this.flash(now.lv === 1 ? (now.id === 'house' ? '修好了！Lv1' : '蓋好了！Lv1') : `升級完成！Lv${now.lv}`);
  }
  private doneText = '';
  private flash(t: string) { this.doneText = t; this.doneLv = performance.now() + 2000; this.html = ''; this.render(); }
  render() {
    if (!this.open) return;
    const i = this.host.info(this.id), inv = this.host.inv(), t = performance.now(), hot = t < this.hotUntil;
    const tags = [
      i.state === 'hurt' ? `<span class="tag hurt"><i class="bmark hurt" style="position:static;margin:0;width:14px;height:14px;animation:none"></i>受損：效果失效</span>` : '',
      i.lock ? `<span class="tag lock"><img src="${iconURL('b_lock', 1)}" alt="">${esc(i.lock)}</span>` : '',
      i.work ? `<span class="tag work">${esc(i.work)}</span>` : i.workHint ? `<span class="tag">${esc(i.workHint)}</span>` : '',
    ].join('');
    const rows = i.rows.map(([k, now, nx], n) => `<tr><td class="k">${k}</td><td class="now${hot && this.hot.has(n) ? ' hot' : ''}">${esc(now)}</td><td class="ar">→</td><td class="nx${nx == null || nx === now ? ' same' : ''}">${esc(nx ?? '—')}</td></tr>`).join('');
    let cost = '', main = '';
    if (i.state === 'hurt') {
      cost = `<span class="lbl">修理（當級花費 30%）</span>${resHTML(i.repair, inv)}`;
      main = `<button class="wbtn red" data-act="main" ${i.repairNote || short(i.repair, inv) ? 'disabled' : ''}>修理 <kbd>U</kbd>${i.repairNote ? `<small>${i.repairNote}</small>` : ''}</button>`;
    } else if (i.state === 'max') main = '<button class="wbtn" disabled>已經最高等級</button>';
    else if (i.state === 'cap') main = '<button class="wbtn" disabled>第 1 章已最高</button>';
    else {
      cost = `<span class="lbl">${i.lv ? '升級' : i.id === 'house' ? '修復' : '建造'}花費</span>${resHTML(i.cost, inv)}`;
      main = i.state === 'ok' ? `<button class="wbtn gold" data-act="main" ${short(i.cost, inv) ? 'disabled' : ''}>${i.lv ? '升級' : i.id === 'house' ? '修復' : '建造'} <kbd>U</kbd></button>`
        : `<button class="wbtn" disabled>${esc(i.lock ?? '還沒開放')}</button>`;
    }
    const mvBtn = i.move && i.fn?.label !== '移動' ? `<button class="wbtn" data-act="move">移動 <kbd>M</kbd></button>` : '';
    const exBtn = i.extra ? `<button class="wbtn" data-act="extra">${i.extra.label} <kbd>${i.extra.key}</kbd></button>` : '';
    const fnBtn = i.fn ? `<button class="wbtn" data-act="fn" ${i.state === 'hurt' ? 'disabled' : ''}>${i.fn.label} <kbd>${i.fn.key}</kbd></button>` : '';
    const foot = [i.state === 'ok' || i.state === 'hurt' ? `U ${i.state === 'hurt' ? '修理' : i.lv ? '升級' : i.id === 'house' ? '修復' : '建造'}` : '', i.fn ? `F ${i.fn.label}` : '', mvBtn ? 'M 移動' : '', '<kbd>Esc</kbd> 關閉'].filter(Boolean).join(' · ');
    const html = `${t < this.doneLv ? `<div class="done">${this.doneText}</div>` : ''}
      <div class="hd"><div class="port"><img src="${iconURL('b_' + i.id, 4)}" width="48" height="48" alt=""></div><div>
        <div class="nm">${i.name}<span class="lv${i.state === 'max' || i.state === 'cap' ? ' max' : ''}">${i.lv ? `Lv${i.lv}` : i.id === 'house' ? '破損' : '還沒蓋'}</span></div>
        <div class="what">${i.what}</div></div></div>
      ${tags ? `<div class="tags">${tags}</div>` : ''}
      <table><tr><th></th><th>現在</th><th></th><th>${i.nextLv ? `Lv${i.nextLv}` : '—'}</th></tr>${rows}</table>
      ${cost ? `<div class="cost">${cost}</div>` : ''}
      <div class="acts">${mvBtn}${fnBtn}${exBtn}${main}</div>${this.msg ? `<div class="msg">${esc(this.msg)}</div>` : ''}
      <div class="foot">${foot}</div>`;
    if (html !== this.html) { this.html = html; this.el.innerHTML = html; }
  }
}

// ---------------------------------------------------------------------------------------------------- 營地建設 panel
type Tab = 'build' | 'post' | 'fence';
const TABS: [Tab, string][] = [['build', '建築'], ['post', '防守點'], ['fence', '柵欄']];
export class BuildPanel {
  el = Object.assign(document.createElement('div'), { className: 'bpanel' });
  tab: Tab = 'build';
  sel = 0;
  private html = '';
  constructor(private host: UIHost, private card: BuildCard) {
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      const tb = t.closest('[data-tab]') as HTMLElement | null; if (tb) { this.tab = tb.dataset.tab as Tab; return this.render(); }
      const b = t.closest('[data-act]') as HTMLButtonElement | null;
      if (b && !b.disabled) { const row = b.closest('[data-i]') as HTMLElement | null; if (row) this.sel = +row.dataset.i!; return this.act(b.dataset.act!); }
      const row = t.closest('.brow[data-i], .btile[data-i]') as HTMLElement | null; if (row) { if (this.sel === +row.dataset.i!) this.act('card'); else { this.sel = +row.dataset.i!; this.render(); } }
    });
    addEventListener('keydown', e => {
      if (!this.open) return;
      const c = e.code; let used = true;
      if (c === 'Escape' || c === 'KeyB') { if (!e.repeat) this.close(); }
      else if (c === 'KeyQ' || c === 'KeyE') { const k = TABS.findIndex(o => o[0] === this.tab); this.tab = TABS[(k + (c === 'KeyE' ? 1 : 2)) % 3][0]; this.render(); }
      else if (c === 'KeyW' || c === 'ArrowUp' || c === 'KeyS' || c === 'ArrowDown') { if (this.tab === 'build') { const n = this.host.ids.length; this.sel = (this.sel + (c === 'KeyS' || c === 'ArrowDown' ? 1 : n - 1)) % n; this.render(); this.el.querySelector(`[data-i="${this.sel}"]`)?.scrollIntoView({ block: 'nearest' }); } }
      else if (c === 'KeyF') { if (!e.repeat && this.tab === 'build') this.act('card'); }
      else if (c === 'KeyU') { if (!e.repeat) this.act(this.tab === 'build' ? 'main' : this.tab === 'post' ? 'plat' : ''); }
      else if (c === 'KeyM') { if (!e.repeat && this.tab === 'build') this.act('move'); }
      else if (c === 'Enter') { if (!e.repeat && this.tab !== 'build') this.act('place'); }
      else if (/^Key[ADX]$|^Space$|^Tab$|^Digit/.test(c)) { /* swallowed while the panel is up */ }
      else used = false;
      if (used) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true });
  }
  get open() { return this.el.isConnected; }
  toggle(focus?: string) { if (this.open) this.close(); else { this.html = ''; document.body.appendChild(this.el); const n = focus ?? this.host.glow?.()[0] ?? this.host.near(); if (n) { this.sel = Math.max(0, this.host.ids.indexOf(n)); this.tab = 'build'; } this.render(); } }
  close() { this.el.remove(); }
  private act(a: string) {
    const id = this.host.ids[this.sel];
    if (a === 'card') { this.close(); return this.card.show(id, true); }
    if (a === 'move') { if (!this.host.info(id).move) return; this.close(); return this.host.move(id); }
    if (a === 'main' && this.tab === 'build') {
      const i = this.host.info(id);
      if (i.state === 'hurt') { const w = this.host.repair(id); if (w) this.host.toast(w, '#ff8a7a'); }
      else if (i.state === 'ok') { const w = this.host.upgrade(id); if (w) this.host.toast(w, '#ff8a7a'); }
      else this.host.toast(i.lock ?? (i.state === 'max' ? '已經最高等級' : '還不能升級'), '#ffd27a');
      return this.render();
    }
    if (a === 'plat') { const w = this.host.buildPlat(); if (w) this.host.toast(w, '#ff8a7a'); return this.render(); }
    if (a === 'place') {
      const why = this.host.placeBlock(); if (why) return this.host.toast(why, '#ffd27a');
      this.close(); this.host.openPlace(this.tab === 'fence' ? 'fence' : 'post');
    }
  }
  render() {
    if (!this.open) return;
    const inv = this.host.inv(), h = this.host;
    const bank = RES_ORDER.map(r => `<span class="res"><img src="${iconURL(r, 2)}" alt="">${RES_INFO[r].name} <b>${inv[r]}</b></span>`).join('');
    const tabs = TABS.map(([k, n]) => `<button data-tab="${k}" class="${this.tab === k ? 'on' : ''}">${n}</button>`).join('');
    let body = '';
    if (this.tab === 'build') {
      // v2 (user: too small, too busy): bigger rows for what you can act on now; everything not open yet folds into a
      // row of small grey tiles at the bottom. Costs are plain icon + number (short ones red), no boxes; the button says
      // what is missing instead of a disabled 「升級」.
      const lockedSt = (i: BInfo) => !i.lv && (i.state === 'day' || i.state === 'story' || i.state === 'cap');
      const costLine = (c: Cost | undefined) => !c || !Object.keys(c).length ? '<span class="cost0">免費</span>'
        : (Object.keys(c) as Res[]).sort((a, b) => RES_ORDER.indexOf(a) - RES_ORDER.indexOf(b)).map(r => {
          const lack = inv[r] < c[r]!;
          return `<span class="c${lack ? ' lack' : ''}"><img src="${iconURL(r, 2)}" alt="${RES_INFO[r].name}">${lack ? `${inv[r]}/` : ''}${c[r]}</span>`;
        }).join('');
      const missing = (c: Cost | undefined) => { const r = (Object.keys(c ?? {}) as Res[]).find(k => inv[k] < c![k]!); return r ? `缺${RES_INFO[r].name}` : ''; };
      const rows: string[] = [], tiles: string[] = [];
      h.ids.forEach((id, n) => {
        const i = h.info(id), sel = n === this.sel ? ' sel' : '', glow = this.host.glow?.().includes(id) ? ' glow' : '';
        if (lockedSt(i)) {
          tiles.push(`<div class="btile${sel}" data-i="${n}" title="${esc(i.what)}"><img src="${iconURL('b_' + id, 3)}" width="36" height="36" alt=""><b>${i.name}</b><small>${esc(i.state === 'cap' ? '第 2 章' : i.state === 'story' ? '完成委託' : (i.lock ?? '').replace(/開放$/, ''))}</small></div>`);
          return;
        }
        const hurt = i.state === 'hurt', c = hurt ? i.repair : i.cost, lack = short(c, inv);
        const badge = hurt ? '<i class="bmark hurt"></i>' : i.state === 'ok' && !lack ? '<i class="bmark up"></i>' : '';
        const t2 = hurt ? `<div class="t2 bad">受損：效果失效${i.repairNote ? `（${i.repairNote}）` : ''}</div>` : i.state === 'max' ? '<div class="t2 dim">已經最高等級</div>' : i.state !== 'ok' ? `<div class="t2 dim">${esc(i.what.split(/[，；]/)[0])}</div>`
          : `<div class="t2">${i.lv ? diffLine(i) : esc(i.what.split(/[，；]/)[0])}</div>`;
        const verb = hurt ? '修理' : i.lv ? '升級' : i.id === 'house' ? '修復' : '建造';
        const btn = i.state === 'max' ? '<button class="wbtn" disabled>最高</button>' : i.state === 'cap' ? '<button class="wbtn" disabled>第 2 章</button>' : i.state === 'day' || i.state === 'story' ? `<button class="wbtn" disabled>${esc(i.state === 'story' ? '完成委託' : (i.lock ?? '未開放').replace(/開放$/, ''))}</button>`
          : `<button class="wbtn ${hurt ? 'red' : 'gold'}" data-act="main" ${lack || i.repairNote ? 'disabled' : ''}>${lack ? missing(c) : verb}</button>`;
        const mv = i.move && sel ? `<button class="mv" data-act="move">移動 <kbd>M</kbd></button>` : '';
        rows.push(`<div class="brow${sel}${glow}" data-i="${n}"><div class="ic"><img src="${iconURL('b_' + id, 4)}" width="48" height="48" alt="">${badge}</div>
          <div class="tx"><div class="t1">${i.name}<span class="lv">${i.lv ? `Lv${i.lv}` : i.id === 'house' ? '破損' : '還沒蓋'}</span>${mv}</div>${t2}</div>
          <div class="cs">${i.state === 'ok' || hurt ? costLine(c) : ''}</div>${btn}</div>`);
      });
      body = `<div class="blist">${rows.join('')}</div>${tiles.length ? `<div class="bsoon"><h4>還沒開放</h4><div class="tiles">${tiles.join('')}</div></div>` : ''}
        <div class="foot"><kbd>W</kbd><kbd>S</kbd> 選擇　<kbd>U</kbd> 升級／修理　<kbd>F</kbd> 詳情　<kbd>Esc</kbd> 關閉</div>`;
    } else {
      const why = h.placeBlock().trim(), p = h.posts();
      if (this.tab === 'post') {
        const slots = p.melee.map(s => `<div class="slot"><b>${s.name}</b>${s.who}</div>`).join('') + p.high.map(s =>
          s.state === 'up' ? `<div class="slot"><b>${s.name}</b>${s.who}</div>`
          : s.state === 'build' ? `<div class="slot"><b>${s.name}</b>可以蓋 ${resHTML(p.platCost, inv, true)}<button class="wbtn gold" data-act="plat" ${short(p.platCost, inv) ? 'disabled' : ''}>蓋高台 <kbd>U</kbd></button></div>`
          : `<div class="slot off"><b>${s.name}</b>${s.need}</div>`).join('');
        body = `<div class="place"><p title="遠程高台座數＝瞭望塔等級（第 2、3 座要蓋）；移動、拆除都免費；站在點旁按 G 派留守契獸">近戰 ${p.melee.length}・高台 ${p.high.filter(s => s.state === 'up').length}/3　移動免費</p>
          <div class="slots">${slots}</div>${why ? `<p class="why">${esc(why)}</p>` : ''}
          <div class="go"><button class="wbtn gold" data-act="place" ${why ? 'disabled' : ''}>進入擺放：移動防守點 <kbd>Enter</kbd></button></div></div>`;
      } else {
        const f = p.fence;
        body = `<div class="place"><p title="被打垮會整段消失；段數由圍牆工坊決定（${f.wallLv ? `Lv${f.wallLv}` : '未蓋'}）">柵欄 <b>${f.used}</b>/${f.max}・每段 木${f.wood} 石1・耐久 ${f.hp}</p>
          <div class="meter">${Array.from({ length: f.max }, (_, k) => `<i class="${k < f.used ? '' : 'off'}"></i>`).join('')}</div>
          ${f.next ? `<p>${f.next}</p>` : ''}${why ? `<p class="why">${esc(why)}</p>` : ''}
          <div class="go"><button class="wbtn gold" data-act="place" ${why ? 'disabled' : ''}>進入擺放：擺柵欄 <kbd>Enter</kbd></button></div></div>`;
      }
      body += `<div class="foot"><kbd>Q</kbd><kbd>E</kbd> 換分頁 · ${this.tab === 'post' ? 'U 蓋高台 · ' : ''}<kbd>Enter</kbd> 進入擺放 · <kbd>B</kbd> 或 <kbd>Esc</kbd> 關閉</div>`;
    }
    const html = `<h3>營地建設</h3><div class="bank">${bank}</div><div class="tabs"><kbd>Q</kbd>${tabs}<kbd>E</kbd></div>${body}`;
    if (html !== this.html) { this.html = html; this.el.innerHTML = html; }
  }
}

// ---------------------------------------------------------------------------------------------------- N confirm, day-2 tip
export function askNight(yes: (never: boolean) => void) {
  if (document.querySelector('.ncheck')) return;
  const el = Object.assign(document.createElement('div'), { className: 'ncheck' });
  el.innerHTML = `<b>現在入夜？</b>
    <div class="acts"><button class="wbtn" data-no>再等等 <kbd>Esc</kbd></button><button class="wbtn gold" data-yes>入夜 <kbd>N</kbd></button></div>`;
  const done = (ok: boolean) => { el.remove(); removeEventListener('keydown', key, { capture: true }); if (ok) yes(false); };
  const key = (e: KeyboardEvent) => {
    if (e.code === 'Escape') done(false); else if ((e.code === 'KeyN' || e.code === 'Enter') && !e.repeat) done(true); else return;
    e.stopImmediatePropagation(); e.preventDefault();
  };
  el.addEventListener('click', e => { const t = e.target as HTMLElement; if (t.closest('[data-yes]')) done(true); else if (t.closest('[data-no]')) done(false); });
  addEventListener('keydown', key, { capture: true });
  document.body.appendChild(el);
}
export function buildTip() {
  const el = Object.assign(document.createElement('div'), { className: 'tipcard' });
  el.innerHTML = `<b>蓋建築</b><div><kbd>F</kbd> 靠近建築：看現在和下一級、升級、修理、料理</div><div><kbd>B</kbd> 營地任何地方：營地建設（全部建築、防守點、柵欄）</div><button class="wbtn">知道了</button>`;
  const done = () => { el.remove(); removeEventListener('keydown', key); };
  const key = (e: KeyboardEvent) => { if (e.code === 'KeyF' || e.code === 'KeyB') setTimeout(done, 0); };
  el.querySelector('button')!.addEventListener('click', done);
  addEventListener('keydown', key);
  setTimeout(done, 20000);
  document.body.appendChild(el);
}
