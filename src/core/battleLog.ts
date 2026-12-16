/** 紀錄 (O): what each fight gave — drops and every beast's XP, with the low-level XP cut marked. Last 60 entries in bf.log. */
export interface LogXp { name: string; lv: number; xp: number; up?: number; note?: string; /** 戰鬥結算 v1: this fight's damage dealt / taken / healed */ dmg?: number; taken?: number; heal?: number }
export interface LogEntry { day: number; at: string; title: string; got: string[]; xp: LogXp[]; note?: string; /** 手冊第二批 colour band; guessed from the title for old entries */ kind?: Kind; /** fights: result and the best XP */ res?: 'win' | 'lose'; exp?: number; /** the loot as icons [image url, count] */ ico?: [string, number][] }
type Kind = 'day' | 'lord' | 'night' | 'contract' | 'loss' | 'event';

import { dockPop } from './dock';
import { iconURL } from '../camp/icons';

const KEY = 'bf.log', MAX = 60, FIGHTS = 20;
let when = () => ({ day: 1, at: '' });
/** the camp tells the log what day and time it is */
export function logClock(f: () => { day: number; at: string }) { when = f; }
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
function render() {
  const all = read(), a = all.filter(e => inF(e, filter)); sel = Math.max(0, Math.min(sel, a.length - 1));
  const night = (e: LogEntry) => { const h = parseInt(e.at, 10); return h >= 18 || h < 6; };
  let band = '', list = '';
  a.forEach((e, i) => {
    const b = `第 ${e.day} 天${night(e) ? '・夜' : ''}`; if (b !== band) { band = b; list += `<div class="lday">${b}</div>`; }
    const k = kindOf(e), ups = e.xp.filter(x => x.up).map(x => `${esc(x.name)} 升到 Lv${x.up}`), sum = [...e.got.map(esc), ...ups].join('・') || (e.xp.length ? `+${Math.max(...e.xp.map(x => x.xp))} exp` : '');
    // fights (戰鬥結算 v1): one line — foe, result, EXP, loot icons; the rest only in the detail
    const fight = e.res ? `<span class="lres ${e.res}">${e.res === 'win' ? '勝' : '敗'}</span>${e.exp ? ` +${e.exp} EXP` : ''} ${(e.ico ?? []).map(([u, n]) => `<span class="rico"><img src="${u}" alt="">×${n}</span>`).join('')}` : '';
    list += `<div class="lr ${CLS[k]} ${i === sel ? 'sel' : ''} ${!e.res && !e.got.length && !ups.length && k === 'day' ? 'dim' : ''}" data-s="${i}"><img src="${iconURL(ICON[k], 2)}" alt=""><div><b>${esc(e.title.replace(/^(勝利|戰敗)：/, ''))}</b><small>${e.res ? fight : sum}</small></div><em>${e.at}</em></div>`;
  });
  const today = all.filter(e => e.day === (all[0]?.day ?? 0));
  const cnt = (f: F) => all.filter(e => inF(e, f)).length;
  const d = a[sel];
  const detail = d ? `<div class="panel2 detail"><div class="big"><img src="${iconURL(ICON[kindOf(d)], 4)}" alt=""><div><div class="nm" style="font-size:17px">${esc(d.title.replace(/^勝利：/, ''))}</div><span class="chip">第 ${d.day} 天 ${d.at}</span></div></div>
      ${d.got.length ? `<div class="lgot2">${d.got.map(g => `<span class="chip">${esc(g)}</span>`).join('')}</div>` : ''}
      ${d.xp.length ? (d.res ? `<table class="lxp"><tr><th></th><th></th><th>EXP</th><th>傷害</th><th>承受</th><th>治療</th></tr>${d.xp.map(x => `<tr><td>${esc(x.name)}</td><td>Lv${x.lv}${x.up ? ` → <b class="up">Lv${x.up}</b>` : ''}</td><td>+${x.xp}</td><td>${Math.round(x.dmg ?? 0)}</td><td>${Math.round(x.taken ?? 0)}</td><td>${Math.round(x.heal ?? 0)}</td></tr>${x.note ? `<tr><td colspan="6" class="cut">${esc(x.note)}</td></tr>` : ''}`).join('')}</table>`
        : `<table class="lxp">${d.xp.map(x => `<tr><td>${esc(x.name)}</td><td>Lv${x.lv}${x.up ? ` → <b class="up">Lv${x.up}</b>` : ''}</td><td>+${x.xp}</td></tr>${x.note ? `<tr><td colspan="3" class="cut">${esc(x.note)}</td></tr>` : ''}`).join('')}</table>`) : ''}
      ${d.note ? `<small style="color:#a89878">${esc(d.note)}</small>` : ''}</div>`
    : '<div class="panel2 detail"><p>還沒有紀錄。打贏一場戰鬥後，得到的東西和每隻契獸的經驗會記在這裡。</p></div>';
  el.innerHTML = `<header><h3>戰鬥紀錄</h3><button class="x" data-close>✕</button></header><div class="pg2 lpg">
    <div class="sub"><h4>篩選</h4>${(['all', 'day', 'lord', 'night', 'event'] as F[]).map(k => `<span data-f="${k}" class="${filter === k ? 'on' : ''}">${{ all: '全部', day: '白天戰鬥', lord: '巢主', night: '夜襲', event: '事件' }[k]}<b>${cnt(k)}</b></span>`).join('')}
      <div class="panel2 ltot"><small>今天合計</small><div class="stat"><span>戰鬥</span><b>${today.filter(e => ['day', 'lord'].includes(kindOf(e))).length} 場</b><span>升級</span><b>${today.reduce((n, e) => n + e.xp.filter(x => x.up).length, 0)} 次</b><span>締約</span><b>${today.filter(e => kindOf(e) === 'contract').length} 隻</b></div></div></div>
    <div class="llist">${list || '<p class="empty">這一類還沒有紀錄。</p>'}</div>${detail}</div>`;
  el.querySelector('.lr.sel')?.scrollIntoView({ block: 'nearest' });
}
el.addEventListener('click', e => {
  const t = e.target as HTMLElement, f = t.closest('[data-f]') as HTMLElement | null;
  if (f) { filter = f.dataset.f as typeof filter; sel = 0; render(); }
  const r = t.closest('[data-s]') as HTMLElement | null; if (r) { sel = +r.dataset.s!; render(); }
  if (t.closest('[data-close]')) el.remove();
});
export function toggleLog() { if (el.isConnected) el.remove(); else { render(); document.body.appendChild(el); el.scrollTop = 0; } }
addEventListener('keydown', e => {
  if (e.code === 'Escape' && el.isConnected) { e.stopImmediatePropagation(); el.remove(); }
  else if (el.isConnected && /^(ArrowUp|ArrowDown|KeyW|KeyS)$/.test(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); sel += /Down|KeyS/.test(e.code) ? 1 : -1; render(); }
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
