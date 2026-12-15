/** Bottom dock (12/14): one pixel-icon button per window, replacing the long key-help line. Clicks press the key (clickKeys data-code). */
import { iconURL } from '../camp/icons';

const ITEMS: [code: string, icon: string, label: string, key: string][] = [
  ['KeyI', 'ui_bag', '背包', 'I'],
  ['KeyM', 'ui_map', '地圖', 'M'],
  ['Tab', 'ui_paw', '契獸', 'Tab'],
  ['KeyB', 'b_house', '建造', 'B'],
  ['KeyK', 'ui_crest', '紋章', 'K'],
  ['KeyL', 'ui_dex', '圖鑑', 'L'],
  ['KeyJ', 'ui_quest', '委託', 'J'],
  ['KeyO', 'ui_log', '紀錄', 'O'],
  ['F1', 'ui_help', '說明', 'F1'],
  ['Escape', 'ui_menu', '選單', 'Esc'],
];

const el = document.createElement('nav'); el.className = 'dock';
export function mountDock() {
  if (el.isConnected) return;
  el.innerHTML = ITEMS.map(([code, icon, label, key]) =>
    `<button data-code="${code}" title="${label}（${key}）"><img src="${iconURL(icon, 2)}" alt=""><span>${label}</span><kbd>${key}</kbd></button>`).join('');
  document.body.appendChild(el);
}
/** a little hop on a dock button when something new lands there (bag item, log entry) */
export function dockPop(code: string) {
  const b = el.querySelector(`[data-code="${code}"]`) as HTMLElement | null; if (!b) return;
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
}
/** 12/14: a red count on a dock button (紋章: unspent points); 0 hides it */
export function dockBadge(code: string, n: number) {
  const tb = document.querySelector(`.book .tab[data-code="${code}"]`) as HTMLElement | null;
  if (tb) { let d = tb.querySelector('.tdot'); if (!n) d?.remove(); else { if (!d) { d = document.createElement('i'); d.className = 'tdot'; tb.appendChild(d); } d.textContent = n > 9 ? '9+' : `${n}`; } }
  const b = el.querySelector(`[data-code="${code}"]`) as HTMLElement | null; if (!b) return;
  let d = b.querySelector('.dbadge') as HTMLElement | null;
  b.title = b.title.replace(/（可用 \d+\+? 點）$/, '');
  if (!n) { d?.remove(); return; }
  if (!d) { d = document.createElement('i'); d.className = 'dbadge'; b.appendChild(d); }
  const t = n > 9 ? '9+' : `${n}`; if (d.textContent !== t) d.textContent = t;
  b.title += `（可用 ${t} 點）`;
}
