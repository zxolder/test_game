/** 紀錄 (O): what each fight gave — drops and every beast's XP, with the low-level XP cut marked. Last 60 entries in bf.log. */
export interface LogXp { name: string; lv: number; xp: number; up?: number; note?: string }
export interface LogEntry { day: number; at: string; title: string; got: string[]; xp: LogXp[]; note?: string }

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

// quick buttons beside 背包: 圖鑑 L and 紀錄 O, so both can be found without knowing the keys
const bar = document.createElement('div'); bar.className = 'quickbar';
bar.innerHTML = `<button data-code="KeyL">圖鑑 <kbd>L</kbd></button><button data-code="KeyO">紀錄 <kbd>O</kbd></button>`; // clickKeys presses data-code
export function mountQuickbar() { if (!bar.isConnected) document.body.appendChild(bar); }
function btnPop() { const b = bar.querySelector('[data-code="KeyO"]'); if (!b) return; b.classList.remove('pop'); void (b as HTMLElement).offsetWidth; b.classList.add('pop'); }
