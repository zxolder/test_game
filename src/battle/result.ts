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
const fl: { el: HTMLElement; p: THREE.Vector3; h: number; until: number }[] = [];
const v = new THREE.Vector3();
function tick() {
  const now = performance.now();
  for (const f of [...fl]) {
    if (now > f.until) { f.el.remove(); fl.splice(fl.indexOf(f), 1); continue; }
    if (!cam) continue;
    v.copy(f.p); v.y += f.h; v.project(cam);
    f.el.style.display = v.z < 1 ? '' : 'none';
    f.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
  }
  if (fl.length) requestAnimationFrame(tick);
}
function follow(el: HTMLElement, p: THREE.Vector3, h: number, ms: number) {
  if (!layer.isConnected) document.body.appendChild(layer);
  layer.appendChild(el); fl.push({ el, p, h, until: performance.now() + ms });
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
export const icoRow = (list: Got[]) => list.map(g => `<span class="rico"><img src="${g.img ?? icoURL(g.id)}" alt="">×${g.n}</span>`).join('');

// ---------------------------------------------------------------- layer 1: the strip over the hero
const q: (() => void)[] = []; let busy = false;
function next() { const f = q.shift(); busy = !!f; if (f) f(); }
export function strip(html: string, p: THREE.Vector3, h = 2.4) {
  q.push(() => {
    const el = Object.assign(document.createElement('div'), { className: 'rstrip' }); el.innerHTML = html;
    follow(el, p, h, 2000); setTimeout(next, 2150);
  });
  if (!busy) next();
}
/** a beast's head portrait (its sprite sheet, front) as a canvas, filled after it is in the page */
export function avatar(sp: string, cls = 'rav') {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; cv.className = cls;
  if (drawSprite(cv, sp, false, 2)) setTimeout(() => drawSprite(cv, sp, false, 2, false, -260), 0);
  return cv;
}
export function tameStrip(sp: string, name: string, p: THREE.Vector3) {
  q.push(() => {
    const el = Object.assign(document.createElement('div'), { className: 'rstrip tame' });
    el.append(avatar(sp)); el.insertAdjacentHTML('beforeend', `<b>締約！${name}</b>`);
    follow(el, p, 2.4, 2000); setTimeout(next, 2150);
  });
  if (!busy) next();
}

/** XP bar over a beast: from → to (0..1); `up` fills it, flashes gold with 「Lv↑」 and pulses its party-panel row */
export function xpBar(p: THREE.Vector3, h: number, from: number, to: number, up: boolean, seed: number) {
  const el = Object.assign(document.createElement('div'), { className: 'rxp' }); el.innerHTML = `<i style="width:${from * 100}%"></i>`;
  follow(el, p, h + 0.25, up ? 1700 : 1100);
  const bar = el.firstElementChild as HTMLElement;
  setTimeout(() => { bar.style.width = `${(up ? 1 : to) * 100}%`; }, 60);
  if (up) setTimeout(() => {
    el.classList.add('up'); el.insertAdjacentHTML('beforeend', '<b>Lv↑</b>'); bar.style.transition = 'none'; bar.style.width = `${to * 100}%`;
    document.querySelectorAll(`.party .pm[data-seed="${seed}"]`).forEach(r => { r.classList.remove('lvup'); void (r as HTMLElement).offsetWidth; r.classList.add('lvup'); });
  }, 700);
}

// ---------------------------------------------------------------- layer 2: the big settlement card
export interface Row { sp: string; name: string; xp: number; from: number; to: number; lv0: number; lv1: number; dmg: number }
let open = false;
export const resultOpen = () => open;
export function resultCard(o: { title: string; bad?: boolean; loot: Got[]; rows: Row[] }) {
  document.querySelector('.rcard-wrap')?.remove();
  const wrap = Object.assign(document.createElement('div'), { className: 'rcard-wrap' });
  const mvp = o.rows.reduce<Row | null>((b, r) => !b || r.dmg > b.dmg ? r : b, null), top = Math.max(1, ...o.rows.map(r => r.dmg));
  const rank = [...o.rows].sort((a, b) => b.dmg - a.dmg);
  wrap.innerHTML = `<div class="rcard${o.bad ? ' bad' : ''}"><h2>${o.title}</h2>
    ${o.loot.length ? `<div class="rloot">${icoRow(o.loot)}</div>` : ''}
    <div class="rrows">${o.rows.map((r, i) => `<div class="rrow${r === mvp && r.dmg > 0 ? ' mvp' : ''}" data-i="${i}"><span class="rav-slot"></span><b>${r.name}</b>${r === mvp && r.dmg > 0 ? '<em>MVP</em>' : ''}
      <span class="rx">+${r.xp} EXP</span><span class="rbar"><i style="width:${r.from * 100}%"></i></span>${r.lv1 > r.lv0 ? `<span class="rlv">Lv${r.lv0}→${r.lv1}</span>` : `<span class="rlv dim">Lv${r.lv0}</span>`}</div>`).join('')}</div>
    ${rank.some(r => r.dmg > 0) ? `<div class="rdmg">${rank.map(r => `<div><span>${r.name}</span><i style="width:${r.dmg / top * 100}%"></i><b>${Math.round(r.dmg)}</b></div>`).join('')}</div>` : ''}
    <button class="wbtn gold" data-go>繼續</button></div>`;
  o.rows.forEach((r, i) => wrap.querySelector(`.rrow[data-i="${i}"] .rav-slot`)!.replaceWith(avatar(r.sp)));
  document.body.appendChild(wrap); open = true; sfx(o.bad ? 'bindFail' : 'levelup');
  // the bars run from the old value to the new one (a level-up fills, then starts over)
  setTimeout(() => o.rows.forEach((r, i) => {
    const bar = wrap.querySelector<HTMLElement>(`.rrow[data-i="${i}"] .rbar i`)!;
    bar.style.width = `${(r.lv1 > r.lv0 ? 1 : r.to) * 100}%`;
    if (r.lv1 > r.lv0) setTimeout(() => { bar.style.transition = 'none'; bar.style.width = '0%'; void bar.offsetWidth; bar.style.transition = ''; bar.style.width = `${r.to * 100}%`; bar.parentElement!.parentElement!.classList.add('up'); }, 750);
  }), 250);
  const t0 = performance.now();
  const close = () => { if (performance.now() - t0 < 500) return; open = false; wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.code === 'F1' || e.repeat) return; e.stopImmediatePropagation(); e.preventDefault(); close(); };
  addEventListener('keydown', key, true);
  wrap.addEventListener('click', close);
}
