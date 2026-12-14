/** 紀錄 (O): what each fight gave — drops and every beast's XP, with the low-level XP cut marked. Last 60 entries in bf.log. */
export interface LogXp { name: string; lv: number; xp: number; up?: number; note?: string }
export interface LogEntry { day: number; at: string; title: string; got: string[]; xp: LogXp[]; note?: string }

import { dockPop } from './dock';

const KEY = 'bf.log', MAX = 60;
let when = () => ({ day: 1, at: '' });
/** the camp tells the log what day and time it is */
export function logClock(f: () => { day: number; at: string }) { when = f; }
function read(): LogEntry[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }
export function logAdd(e: Omit<LogEntry, 'day' | 'at'>) {
  const a = read(); a.unshift({ ...when(), ...e }); a.length = Math.min(a.length, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
  if (el.isConnected) render();
  btnPop();
}
/** XP cut for a foe below your level (xpFor in battle.ts): text for the log, '' when none */
export function xpCut(mine: number, foeLv: number) {
  const d = foeLv - mine;
  return d >= 0 ? '' : d === -1 ? '對手低 1 級：×0.5' : d === -2 ? '對手低 2 級：×0.1' : `對手低 ${-d} 級：只給 1`;
}

const el = document.createElement('div'); el.className = 'logp';
let filter: 'all' | 'day' | 'night' = 'all';
export const logOpen = () => el.isConnected;
const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
function render() {
  const a = read().filter(e => filter === 'all' || (filter === 'night') === e.title.startsWith('夜襲'));
  el.innerHTML = `<header><h3>戰鬥紀錄 <small>最近 ${MAX} 筆</small></h3>` +
    `<span class="lf">${(['all', 'day', 'night'] as const).map(k => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${{ all: '全部', day: '白天戰鬥', night: '夜襲' }[k]}</button>`).join('')}</span>` +
    `<button class="x" data-close>✕ <kbd>O</kbd></button></header>` +
    (a.length ? a.map(e => `<section><div class="lh"><b>${esc(e.title)}</b><small>第 ${e.day} 天 ${e.at}</small></div>` +
      (e.got.length ? `<div class="lg">得到：${e.got.map(esc).join('、')}</div>` : '') +
      (e.xp.length ? `<table>${e.xp.map(x => `<tr><td>${esc(x.name)}</td><td>Lv${x.lv}${x.up ? ` → <b class="up">Lv${x.up}</b>` : ''}</td><td class="n">+${x.xp} exp</td><td class="cut">${x.note ? esc(x.note) : ''}</td></tr>`).join('')}</table>` : '') +
      (e.note ? `<div class="ln">${esc(e.note)}</div>` : '') + `</section>`).join('')
      : '<p class="empty">還沒有紀錄。打贏一場戰鬥後，得到的東西和每隻契獸的經驗會記在這裡。</p>');
}
el.addEventListener('click', e => {
  const t = e.target as HTMLElement, f = t.closest('[data-f]') as HTMLElement | null;
  if (f) { filter = f.dataset.f as typeof filter; render(); }
  if (t.closest('[data-close]')) el.remove();
});
export function toggleLog() { if (el.isConnected) el.remove(); else { render(); document.body.appendChild(el); el.scrollTop = 0; } }
addEventListener('keydown', e => {
  if (e.code === 'Escape' && el.isConnected) { e.stopImmediatePropagation(); el.remove(); }
}, true);

// 常駐紀錄 (12/14): the newest entries stay docked at the bottom; the arrow folds it down to one line (bf.logdock)
const dock = document.createElement('div'); dock.className = 'logdock';
let folded = (() => { try { return localStorage.getItem('bf.logdock') === '1'; } catch { return false; } })();
function renderDock(fresh = false) {
  const a = read().slice(0, 4), row = (e: LogEntry) => {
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
