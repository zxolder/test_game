// 戰鬥結算 v1 (12/16): two layers.
// 1. ordinary wild fights: a 2 s strip over the hero (queued, never stacked), XP bars over the beasts, Lv↑ flash.
// 2. big fights (nest lord, boss night, ruin trial, 腐傘之王): a card that stops the game until any key / 繼續.
import * as THREE from 'three';
import { iconURL } from '../camp/icons';
import { itemDef } from '../items';
import { drawSprite } from '../camp/beastCard';
import { sfx } from '../core/sfx';

let cam: THREE.Camera | undefined;
export function resultCam(c: THREE.Camera) { cam = c; }

// ---------------------------------------------------------------- DOM that follows a point in the world
const layer = Object.assign(document.createElement('div'), { className: 'rlayer' });
const fl: { el: HTMLElement; p: THREE.Vector3; h: number; until: number; t0: number; fade?: boolean }[] = [];
const v = new THREE.Vector3();
function tick() {
  const now = performance.now();
  for (const f of [...fl]) {
    if (now > f.until) { f.el.remove(); fl.splice(fl.indexOf(f), 1); continue; }
    if (!cam) continue;
    v.copy(f.p); v.y += f.h; v.project(cam);
    f.el.style.display = v.z < 1 ? '' : 'none';
    // the plate's rise and fade run on the clock here, not a CSS animation (a slow frame left a CSS one stuck at opacity 0)
    let dy = 0;
    if (f.fade) {
      const k = (now - f.t0) / (f.until - f.t0), op = k < 0.12 ? k / 0.12 : k > 0.8 ? (1 - k) / 0.2 : 1;
      dy = k < 0.12 ? 8 * (1 - k / 0.12) : k > 0.8 ? -12 * (k - 0.8) / 0.2 : 0;
      f.el.style.opacity = `${Math.max(0, op) * (f.el.classList.contains('q2') ? 0.55 : 1)}`;
    }
    f.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight + dy}px) translate(-50%, -100%)`;
  }
  if (fl.length) requestAnimationFrame(tick);
}
function follow(el: HTMLElement, p: THREE.Vector3, h: number, ms: number, fade = false) {
  if (!layer.isConnected) document.body.appendChild(layer);
  if (fade) el.style.opacity = '0';
  layer.appendChild(el); const now = performance.now(); fl.push({ el, p, h, until: now + ms, t0: now, fade });
  if (fl.length === 1) requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- what a fight gave (resources, items, shards)
const RES = new Set(['wood', 'stone', 'berry', 'crystal']);
export const icoURL = (id: string) => RES.has(id) ? iconURL(id, 2) : (() => { const d = itemDef(id); return iconURL(d.icon, 2, d.tint); })();
export interface Got { id: string; n: number; img?: string }
const cols = new Map<string, Map<string, Got>>();
/** start collecting drops under a name ('battle', 'night'); everything noted while it runs lands in it */
export function collectStart(k: string) { cols.set(k, new Map()); }
export function collectTake(k: string): Got[] { const c = cols.get(k); cols.delete(k); return [...(c?.values() ?? [])]; }
export function noteDrop(id: string, n: number, img?: string) {
  if (n <= 0) return;
  for (const c of cols.values()) { const g = c.get(id) ?? { id, n: 0, img }; g.n += n; c.set(id, g); }
}
export const icoRow = (list: Got[]) => list.map(g => `<span class="lt"><img src="${g.img ?? icoURL(g.id)}" alt=""><b>×${g.n}</b></span>`).join('');

// ---------------------------------------------------------------- layer 1: the strip over the hero
// art final (mock3): a wooden plate; a newer one pushes the older up (85%, faded) with a small number on it
const live: { el: HTMLElement; f: { h: number } }[] = [];
function plate(el: HTMLElement, p: THREE.Vector3, h: number) {
  for (const o of live) { o.el.classList.add('q2'); o.f.h += 0.55; }
  follow(el, p, h, 2000, true); const f = fl[fl.length - 1];
  if (live.length) el.insertAdjacentHTML('beforeend', `<i class="qn">${live.length + 1}</i>`);
  const o = { el, f }; live.push(o); setTimeout(() => live.splice(live.indexOf(o), 1), 2000);
}
export function strip(xp: number, loot: Got[], p: THREE.Vector3, h = 2.4) {
  if (!xp && !loot.length) return;
  const el = Object.assign(document.createElement('div'), { className: 'rfloat' });
  el.innerHTML = `${xp ? `<span class="xp">+${xp}<small>EXP</small></span>` : ''}${icoRow(loot)}`;
  plate(el, p, h);
}
/** a beast's head portrait (its sprite sheet, front) as a canvas, filled after it is in the page */
export function avatar(sp: string, cls = '') {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; if (cls) cv.className = cls;
  if (drawSprite(cv, sp, false, 1)) setTimeout(() => drawSprite(cv, sp, false, 1, false, -260), 0);
  return cv;
}
export function tameStrip(sp: string, name: string, p: THREE.Vector3) {
  const el = Object.assign(document.createElement('div'), { className: 'rfloat tame' });
  el.append(avatar(sp, 'av')); el.insertAdjacentHTML('beforeend', `<span class="tt">締約！</span><b class="nm">${name}</b>`);
  plate(el, p, 2.4);
}

/** XP bar over a beast: from → to (0..1); `up` fills it, flashes gold with 「Lv↑」 and pulses its party-panel row */
export function xpBar(p: THREE.Vector3, h: number, from: number, to: number, up: boolean, seed: number) {
  const el = Object.assign(document.createElement('div'), { className: 'rxp' }); el.innerHTML = `<div class="b"><i style="width:${from * 100}%"></i></div>`;
  follow(el, p, h + 0.25, up ? 1700 : 1100);
  const bar = el.querySelector('i') as HTMLElement;
  setTimeout(() => { bar.style.width = `${(up ? 1 : to) * 100}%`; }, 60);
  if (up) setTimeout(() => {
    el.classList.add('up'); el.insertAdjacentHTML('afterbegin', '<span class="lvup">Lv↑</span>'); bar.style.transition = 'none'; bar.style.width = `${to * 100}%`;
    document.querySelectorAll(`.party .pm[data-seed="${seed}"]`).forEach(r => { r.classList.remove('lvup'); void (r as HTMLElement).offsetWidth; r.classList.add('lvup'); });
  }, 700);
}

// ---------------------------------------------------------------- layer 2: the big settlement card (art final: .book.rcard)
export interface Row { sp: string; name: string; xp: number; from: number; to: number; lv0: number; lv1: number; dmg: number }
let open = false;
export const resultOpen = () => open;
export function resultCard(o: { title: string; sub: string; bad?: boolean; loot: Got[]; rows: Row[] }) {
  document.querySelectorAll('.rveil, .book.rcard').forEach(e => e.remove());
  const veil = Object.assign(document.createElement('div'), { className: 'bveil rveil' });
  const card = Object.assign(document.createElement('div'), { className: `book rcard${o.bad ? ' lose' : ''}` });
  const mvp = o.rows.reduce<Row | null>((b, r) => !b || r.dmg > b.dmg ? r : b, null), top = Math.max(1, ...o.rows.map(r => r.dmg));
  const isMvp = (r: Row) => r === mvp && r.dmg > 0;
  card.innerHTML = `<div class="rhead"><small>${o.sub}</small><div class="rt">${o.title}</div></div>
    ${o.loot.length ? `<div class="rloot">${o.loot.map(g => `<span class="lt"><img src="${g.img ?? icoURL(g.id)}" alt=""><b>×${g.n}</b></span>`).join('')}</div>` : ''}
    <div class="rteam">${o.rows.map((r, i) => `<div class="rm${isMvp(r) ? ' mvp' : ''}" data-i="${i}"><div class="av">${isMvp(r) ? '<i class="mv">MVP</i>' : ''}</div>
      <div class="mid"><div class="t"><b>${r.name}</b>${r.lv1 > r.lv0 ? `<span class="lv">Lv${r.lv0}→<em>${r.lv1}</em></span>` : `<span class="lv0">Lv${r.lv0}</span>`}<span class="gx">+${r.xp}</span></div>
        <div class="xb"><i class="old" style="width:${(r.lv1 > r.lv0 ? r.from : r.from) * 100}%"></i><i class="new" style="left:${r.from * 100}%;width:0%"></i></div></div>
      <div class="rdmg"><div class="db"><i style="width:${r.dmg / top * 100}%"></i></div><b>${Math.round(r.dmg).toLocaleString()}</b></div></div>`).join('')}</div>
    <div class="rft"><span class="wb main"><span class="k">任意鍵</span> 繼續</span></div>`;
  o.rows.forEach((r, i) => card.querySelector(`.rm[data-i="${i}"] .av`)!.prepend(avatar(r.sp)));
  const ui = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1.25;
  card.style.zoom = `${Math.min(ui, (innerWidth - 24) / 560, (innerHeight - 24) / 520)}`;
  const hadBook = document.body.classList.contains('bookopen');
  document.body.append(veil, card); document.body.classList.add('bookopen'); open = true; sfx(o.bad ? 'bindFail' : 'levelup');
  // the bars: this fight's part runs in bright gold after the old part (a level-up fills the old level, then shows the new one)
  setTimeout(() => o.rows.forEach((r, i) => {
    const old = card.querySelector<HTMLElement>(`.rm[data-i="${i}"] .xb .old`)!, nu = card.querySelector<HTMLElement>(`.rm[data-i="${i}"] .xb .new`)!;
    if (r.lv1 > r.lv0) {
      nu.style.width = `${(1 - r.from) * 100}%`;
      setTimeout(() => { old.style.transition = nu.style.transition = 'none'; old.style.width = '100%'; nu.style.left = '0%'; nu.style.width = '0%'; void nu.offsetWidth; nu.style.transition = ''; nu.style.width = `${r.to * 100}%`; }, 700);
    } else nu.style.width = `${Math.max(0, r.to - r.from) * 100}%`;
  }), 300);
  const t0 = performance.now();
  const close = () => {
    if (performance.now() - t0 < 500) return;
    open = false; veil.remove(); card.remove(); if (!hadBook && !document.querySelector('body > .book:not(.rcard)')) document.body.classList.remove('bookopen');
    removeEventListener('keydown', key, true);
  };
  const key = (e: KeyboardEvent) => { if (e.code === 'F1' || e.repeat) return; e.stopImmediatePropagation(); e.preventDefault(); close(); };
  addEventListener('keydown', key, true);
  card.addEventListener('click', close); veil.addEventListener('click', close);
}
