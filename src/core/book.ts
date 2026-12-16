// 營地手冊 (art line, plan B, 12/15): the six windows (bag I, beasts Tab, crest K, dex L, commissions J, log O) open as
// pages of one book. Each window still opens and closes itself (its own key); the book only catches the element when it
// lands on <body>, moves it into the page area, closes the page that was there, and draws the frame around it:
// tabs, Q / E to turn pages, Esc, the key strip at the bottom, the dark veil and the HUD fading out.
import { iconURL } from '../camp/icons';
import { pressKey } from './clickKeys';

interface Page { id: string; cls: string; code: string; icon: string; name: string; key: string; foot: string }
const K = (k: string) => `<span class="k">${k}</span>`;
const QE = `<span>${K('Q')}${K('E')} 換頁</span>`;
const PAGES: Page[] = [
  { id: 'bag', cls: 'bag', code: 'KeyI', icon: 'ui_bag', name: '背包', key: 'I', foot: `<span>${K('←→↑↓')} 選擇</span><span>${K('Enter')} 使用</span><span>${K('1')}${K('2')}${K('3')} 快速吃</span>${QE}<span>${K('I')} 關閉</span>` },
  { id: 'beast', cls: 'roster', code: 'Tab', icon: 'ui_paw', name: '契獸', key: 'Tab', foot: `<span>${K('拖曳')} 換位置</span><span>${K('點卡片')} 資料卡</span>${QE}<span>${K('Tab')} 關閉</span><span class="r">在營地外只能查看，不能換位置</span>` },
  { id: 'crest', cls: 'crest', code: 'KeyK', icon: 'ui_crest', name: '紋章', key: 'K', foot: `<span>${K('拖曳')} 移動盤面</span><span>${K('滾輪')} 縮放</span><span>${K('F')} 點格子</span><span>${K('R')} 重點</span>${QE}<span>${K('K')} 關閉</span><span class="r">金框＝現在可以點的格子</span>` },
  { id: 'dex', cls: 'dex', code: 'KeyL', icon: 'ui_dex', name: '圖鑑', key: 'L', foot: `<span>${K('←→↑↓')} 選擇</span><span>${K('F')} 完整頁</span><span>${K('T')} 相剋表</span>${QE}<span>${K('L')} 關閉</span><span class="r">剪影＝還沒見過・金框「契」＝已締約</span>` },
  { id: 'quest', cls: 'qpanel', code: 'KeyJ', icon: 'ui_quest', name: '委託', key: 'J', foot: `<span>${K('↑↓')} 選擇</span><span>${K('F')} 追蹤／取消</span><span>${K('M')} 地圖上看</span>${QE}<span>${K('J')} 關閉</span><span class="r">綠＝可以回報・黃旗＝追蹤中</span>` },
  { id: 'log', cls: 'logp', code: 'KeyO', icon: 'ui_log', name: '紀錄', key: 'O', foot: `<span>${K('↑↓')} 選擇</span><span>${K('F')} 展開</span>${QE}<span>${K('O')} 關閉</span><span class="r">最近 20 筆</span>` },
];
const pageOf = (n: Node) => n instanceof HTMLElement ? PAGES.find(p => n.classList.contains(p.cls)) : undefined;

const veil = Object.assign(document.createElement('div'), { className: 'bveil' });
const book = Object.assign(document.createElement('div'), { className: 'book' });
book.innerHTML = `<div class="hd"><span class="ttl">營地手冊</span><span class="k qe" data-turn="-1">Q</span><div class="tabs">${PAGES.map(p =>
  `<div class="tab" data-page="${p.id}" data-code="${p.code}"><img src="${iconURL(p.icon, 2)}" alt="">${p.name}<span class="k">${p.key}</span></div>`).join('')}</div><span class="k qe" data-turn="1">E</span><span class="x" data-shut>✕ <span class="k">Esc</span></span></div><div class="bd"></div><div class="ft"></div>`;
const bd = book.querySelector('.bd') as HTMLElement, ft = book.querySelector('.ft') as HTMLElement;
let cur: Page | undefined;

/** fit the 1000×600 book: the interface size, but never past the screen */
function fit() {
  const ui = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1.25;
  book.style.zoom = `${Math.min(ui, (innerWidth - 24) / 1000, (innerHeight - 24) / 600)}`;
}
function show(p: Page) {
  cur = p;
  if (!book.isConnected) { document.body.append(veil, book); document.body.classList.add('bookopen'); fit(); }
  book.dataset.page = p.id;
  book.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', (t as HTMLElement).dataset.page === p.id));
  ft.innerHTML = feet.get(p.id) ?? p.foot;
}
function shut() { veil.remove(); book.remove(); document.body.classList.remove('bookopen'); cur = undefined; }
/** turn to a page: press its key (the window opens itself and lands here); the old page closes when the new one arrives */
function go(p: Page) { if (p !== cur) pressKey(p.code); }
export const bookOpen = () => book.isConnected;
/** a page that changes mode (the beasts page's 防守配置 tab) swaps its key strip; undefined puts the page's own back */
const feet = new Map<string, string>();
export function bookFoot(id: string, html?: string) { if (html) feet.set(id, html); else feet.delete(id); if (cur?.id === id) { const h = html ?? cur.foot; if (ft.innerHTML !== h) ft.innerHTML = h; } }

export function mountBook() {
  // a window landing on <body>: take it into the book; the page it replaces closes itself by its own key
  new MutationObserver(list => {
    for (const r of list) for (const n of r.addedNodes) {
      const p = pageOf(n); if (!p || n.parentElement !== document.body) continue;
      const old = [...bd.children].map(pageOf).filter((o): o is Page => !!o && o !== p);
      bd.appendChild(n); show(p);
      for (const o of old) pressKey(o.code);
    }
  }).observe(document.body, { childList: true });
  // the last page closed (its own key, its ✕, Esc inside it): the book goes too
  new MutationObserver(() => {
    const left = [...bd.children].map(pageOf).find(Boolean);
    if (!left) shut(); else if (left !== cur) show(left);
  }).observe(bd, { childList: true });
  addEventListener('resize', () => { if (book.isConnected) fit(); });
  book.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const tab = t.closest('.tab[data-page]') as HTMLElement | null; if (tab) { const p = PAGES.find(o => o.id === tab.dataset.page); if (p) go(p); return; } // .tab: the book itself carries data-page too
    const tn = t.closest('[data-turn]') as HTMLElement | null; if (tn) return turn(+tn.dataset.turn!);
    if (t.closest('[data-shut]') && cur) pressKey(cur.code);
  });
  veil.addEventListener('click', () => { if (cur) pressKey(cur.code); });
  // Q / E turn pages (not while a beast's data card is open over the beasts page), Esc closes
  addEventListener('keydown', e => {
    if (!book.isConnected || !cur) return;
    if ((e.code === 'KeyQ' || e.code === 'KeyE') && !(e.target as HTMLElement)?.closest?.('input, textarea')) {
      if (document.querySelector('.bcard-wrap, .pcard')) return;
      e.stopImmediatePropagation(); e.preventDefault(); if (!e.repeat) turn(e.code === 'KeyE' ? 1 : -1);
    } else if (e.code === 'Escape' && !document.querySelector('.bcard-wrap, .offer-wrap, .pcard')) {
      e.stopImmediatePropagation(); e.preventDefault(); if (!e.repeat) pressKey(cur.code);
    }
  }, { capture: true });
}
function turn(d: number) { if (!cur) return; const i = PAGES.indexOf(cur); go(PAGES[(i + d + PAGES.length) % PAGES.length]); }
