/** 紀錄 (O): what each fight gave — drops and every beast's XP, with the low-level XP cut marked. Last 60 entries in bf.log. */
export interface LogXp { name: string; lv: number; xp: number; up?: number; note?: string; /** 戰鬥結算 v1: this fight's damage dealt / taken / healed */ dmg?: number; taken?: number; heal?: number; /** species, for the 24px head in the opened row */ sp?: string }
export interface LogEntry { day: number; at: string; title: string; got: string[]; xp: LogXp[]; note?: string; /** 手冊第二批 colour band; guessed from the title for old entries */ kind?: Kind; /** fights: result and the best XP */ res?: 'win' | 'lose' | 'tame'; exp?: number; /** the foe's (or the new beast's) species, for its head */ sp?: string; /** the loot as icons [image url, count] */ ico?: [string, number][] }
type Kind = 'day' | 'lord' | 'night' | 'contract' | 'loss' | 'event';

import { dockPop } from './dock';
import { iconURL } from '../camp/icons';
import { drawSprite } from '../camp/beastCard';

const KEY = 'bf.log', MAX = 60, FIGHTS = 20;
let when = () => ({ day: 1, at: '' });
/** the camp tells the log what day and time it is */
export function logClock(f: () => { day: number; at: string }) { when = f; }
export const logNow = () => when();
function read(): LogEntry[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }
export function logAdd(e: Omit<LogEntry, 'day' | 'at'>) {
  const a = read(); a.unshift({ ...when(), ...e }); a.length = Math.min(a.length, MAX);
  // 戰鬥結算 v1: the last 20 fights are kept (other entries keep the old limit)
  let n = 0; for (let i = 0; i < a.length; i++) if (a[i].res && ++n > FIGHTS) a.splice(i--, 1);
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
  if (el.isConnected) render();
  btnPop();
}
/** the newest fight's loot icons (known only once the fight's drops are all in) */
export function logIcons(ico: [string, number][]) {
  const a = read(); if (!a[0]?.res || !ico.length) return;
  a[0].ico = ico; try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
  if (el.isConnected) render();
}
/** XP cut for a foe below your level (xpFor in battle.ts): text for the log, '' when none */
export function xpCut(mine: number, foeLv: number) {
  const d = foeLv - mine;
  return d >= 0 ? '' : d === -1 ? '對手低 1 級：×0.5' : d === -2 ? '對手低 2 級：×0.1' : `對手低 ${-d} 級：只給 1`;
}

const el = document.createElement('div'); el.className = 'logp';
type F = 'all' | 'day' | 'lord' | 'night' | 'event';
let filter: F = 'all', sel = 0;
export const logOpen = () => el.isConnected;
const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const kindOf = (e: LogEntry): Kind => e.kind ?? (e.title.startsWith('夜襲') ? 'night' : /巢主|王/.test(e.title) ? 'lord' : e.title.startsWith('締約') ? 'contract' : /倒下|失守|被偷/.test(e.title) ? 'loss' : e.title.startsWith('勝利') ? 'day' : 'event');
const inF = (e: LogEntry, f: F) => f === 'all' || (f === 'event' ? ['contract', 'loss', 'event'].includes(kindOf(e)) : kindOf(e) === f);
const ICON: Record<Kind, string> = { day: 'ui_log', lord: 'ui_crest', night: 'b_campfire', contract: 'ui_paw', loss: 'ui_menu', event: 'ui_quest' };
const CLS: Record<Kind, string> = { day: '', lord: 'lord', night: 'night', contract: 'good', loss: 'bad', event: '' };
// the newest entries stay at the top, one band per day (第 N 天 / 第 N 天・夜 for entries from 18:00 on)
let opened = -1;
// 戰鬥結算 v1 + art final (mock3 log): one row per entry — time | foe head + name | result | EXP | loot | ▸; F or a click opens it below
function render() {
  const all = read(), a = all.filter(e => inF(e, filter)); sel = Math.max(0, Math.min(sel, a.length - 1));
  const cnt = (f: F) => all.filter(e => inF(e, f)).length;
  const RS: Record<string, [string, string]> = { win: ['w', '勝'], tame: ['c', '締約'], lose: ['l', '全滅'] };
  const rows = a.map((e, i) => {
    const k = kindOf(e), ups = e.xp.filter(x => x.up).map(x => `${esc(x.name)} 升到 Lv${x.up}`);
    const rs = e.res ? RS[e.res] : k === 'night' ? ['w', '守住'] : null;
    const exp = e.res ? e.exp ?? 0 : e.xp.length ? Math.max(...e.xp.map(x => x.xp)) : null;
    const loot = e.ico ? e.ico.map(([u, n]) => `<span class="lt"><img src="${u}" alt=""><b>${n}</b></span>`).join('') : `<small>${[...e.got.map(esc), ...ups].join('・')}</small>`;
    const cls = [CLS[k] === 'good' ? '' : CLS[k], i === sel ? 'sel' : '', e.res === 'win' && !e.exp && !(e.ico ?? []).length ? 'dim' : ''].filter(Boolean).join(' ');
    const isOpen = i === opened;
    const det = !isOpen ? '' : e.res
      ? (() => { const m = (f: (x: LogXp) => number) => Math.max(1, ...e.xp.map(f)), md = m(x => x.dmg ?? 0), mt = m(x => x.taken ?? 0), mh = m(x => x.heal ?? 0);
        const bar = (c: string, v: number, mx: number) => `<div class="hb ${c}"><i style="width:${v / mx * 100}%"></i></div><span>${v ? Math.round(v) : '—'}</span>`;
        return `<div class="lopen"><table><tr><th></th><th>傷害</th><th>承傷</th><th>治療</th></tr>${e.xp.map(x => `<tr><td>${x.sp ? `<canvas width="64" height="64" data-sp="${x.sp}"></canvas>` : ''}<b>${esc(x.name)}</b></td><td>${bar('d', x.dmg ?? 0, md)}</td><td>${bar('t', x.taken ?? 0, mt)}</td><td>${bar('h', x.heal ?? 0, mh)}</td></tr>`).join('')}</table></div>`; })()
      : `<div class="lopen">${e.got.length ? `<div class="lgot2">${e.got.map(g => `<span class="chip">${esc(g)}</span>`).join('')}</div>` : ''}${e.xp.length ? `<table>${e.xp.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>Lv${x.lv}${x.up ? ` → Lv${x.up}` : ''}</td><td>+${x.xp}</td></tr>${x.note ? `<tr><td colspan="3" class="cut">${esc(x.note)}</td></tr>` : ''}`).join('')}</table>` : ''}${e.note ? `<small style="color:#a89878">${esc(e.note)}</small>` : ''}</div>`;
    const head = e.sp ? `<canvas width="64" height="64" data-sp="${e.sp}"></canvas>` : `<img src="${iconURL(ICON[k], 2)}" alt="">`;
    return `<div class="lrow ${cls}" data-s="${i}"><em class="tm">${e.day}・${e.at}</em><span class="fo">${head}<b>${esc(e.title.replace(/^(勝利|戰敗)：/, ''))}</b></span><span class="rs ${rs?.[0] ?? ''}">${rs?.[1] ?? ''}</span><span class="ex">${exp === null ? '' : `+${exp}`}</span><span class="lts">${loot}</span><span class="ar">${isOpen ? '▾' : '▸'}</span></div>${det}`;
  }).join('');
  el.innerHTML = `<header><h3>戰鬥紀錄</h3><button class="x" data-close>✕</button></header><div class="pg2 lpg2">
    <div class="sub"><h4>篩選</h4>${(['all', 'day', 'lord', 'night', 'event'] as F[]).map(k => `<span data-f="${k}" class="${filter === k ? 'on' : ''}">${{ all: '全部', day: '白天', lord: '巢主', night: '夜襲', event: '事件' }[k]}<b>${cnt(k)}</b></span>`).join('')}</div>
    <div class="llist2"><div class="lhd"><em class="tm">時間</em><span class="fo">對手</span><span class="rs">結果</span><span class="ex">EXP</span><span class="lts">戰利品</span><span class="ar"></span></div>${rows || '<p class="empty">還沒有紀錄。</p>'}</div></div>`;
  el.querySelectorAll<HTMLCanvasElement>('canvas[data-sp]').forEach(c => { if (drawSprite(c, c.dataset.sp!, false, 1)) setTimeout(() => drawSprite(c, c.dataset.sp!, false, 1, false, -260), 0); });
  el.querySelector('.lrow.sel')?.scrollIntoView({ block: 'nearest' });
}
el.addEventListener('click', e => {
  const t = e.target as HTMLElement, f = t.closest('[data-f]') as HTMLElement | null;
  if (f) { filter = f.dataset.f as typeof filter; sel = 0; opened = -1; render(); }
  const r = t.closest('[data-s]') as HTMLElement | null; if (r) { const i = +r.dataset.s!; opened = opened === i ? -1 : i; sel = i; render(); }
  if (t.closest('[data-close]')) el.remove();
});
export function toggleLog() { if (el.isConnected) el.remove(); else { render(); document.body.appendChild(el); el.scrollTop = 0; } }
addEventListener('keydown', e => {
  if (e.code === 'Escape' && el.isConnected) { e.stopImmediatePropagation(); el.remove(); }
  else if (el.isConnected && /^(ArrowUp|ArrowDown|KeyW|KeyS)$/.test(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); sel += /Down|KeyS/.test(e.code) ? 1 : -1; if (opened >= 0) opened = sel; render(); }
  else if (el.isConnected && (e.code === 'KeyF' || e.code === 'Enter') && !e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); opened = opened === sel ? -1 : sel; render(); }
}, true);

// 常駐紀錄 (12/14): the newest entries stay docked at the bottom; the arrow folds it down to one line (bf.logdock)
const dock = document.createElement('div'); dock.className = 'logdock';
let folded = (() => { try { return localStorage.getItem('bf.logdock') === '1'; } catch { return false; } })();
function renderDock(fresh = false) {
  const a = read().slice(0, 8), row = (e: LogEntry) => {
    const ups = e.xp.filter(x => x.up).map(x => `${esc(x.name)} 升到 Lv${x.up}`);
    const more = [...e.got.map(esc), ...ups].join('、');
    return `<b>${esc(e.title)}</b>${more ? `<span>${more}</span>` : ''}`;
  };
  dock.classList.toggle('folded', folded);
  dock.innerHTML = `<header><button class="lt" data-full title="看全部紀錄（O）">戰鬥紀錄</button>` +
    (folded && a[0] ? `<span class="last">${row(a[0])}</span>` : '') +
    `<button class="fold" data-fold title="${folded ? '展開' : '收起'}">${folded ? '▴' : '▾'}</button></header>` +
    (folded ? '' : a.length ? `<ul>${a.map((e, i) => `<li class="${fresh && i === 0 ? 'new' : ''}"><small>第${e.day}天 ${e.at}</small>${row(e)}</li>`).join('')}</ul>`
      : '<p>打贏戰鬥後，得到的東西會記在這裡。</p>');
  // the party panel above rides on this (style.css .party)
  requestAnimationFrame(() => document.documentElement.style.setProperty('--logdock', `${dock.isConnected ? dock.getBoundingClientRect().height : 0}px`));
}
dock.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-fold]')) { folded = !folded; try { localStorage.setItem('bf.logdock', folded ? '1' : '0'); } catch { /* ignore */ } renderDock(); }
  else if (t.closest('[data-full]')) toggleLog();
});
export function mountQuickbar() { if (!dock.isConnected) { renderDock(); document.body.appendChild(dock); } }
function btnPop() { if (dock.isConnected) renderDock(true); dockPop('KeyO'); }
