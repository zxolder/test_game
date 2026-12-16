import { gfxCap, onSettings, saveSettings, settings } from './settings';
import { toast } from './toast';

// 畫質 (12/16 LAG 修正): three levels, picked in 設定 or automatically. Auto starts at 中 and steps down one level
// when the game stays under ~30 FPS for a while (never back up by itself; the player can pick a level).
export type Level = 'high' | 'mid' | 'low';
export interface Q { shadow: number; points: number; grass: number; dof: boolean; bloom: boolean; cap: number }
export const LEVELS: Record<Level, Q> = {
  high: { shadow: 2048, points: 8, grass: 1, dof: true, bloom: true, cap: 1.25 },
  mid: { shadow: 1024, points: 4, grass: 1, dof: true, bloom: true, cap: 1.25 },
  low: { shadow: 1024, points: 4, grass: 0.55, dof: false, bloom: false, cap: 0.75 },
};
export const LEVEL_NAME: Record<Level, string> = { high: '高', mid: '中', low: '低' };

let auto: Level = (() => { try { const v = localStorage.getItem('bf.autogfx'); return v === 'low' || v === 'high' ? v : 'mid'; } catch { return 'mid'; } })();
export const level = (): Level => settings.gfx && settings.gfx !== 'auto' ? settings.gfx : auto;
export const q = (): Q => LEVELS[level()];

const subs: ((q: Q) => void)[] = [];
/** Called now and whenever the level changes. */
export function onQuality(f: (q: Q) => void) { subs.push(f); f(q()); }
let last = level();
const apply = () => { gfxCap.v = q().cap; const l = level(); if (l !== last) { last = l; subs.forEach(f => f(q())); } };
gfxCap.v = q().cap;
onSettings(apply);

// ------------------------------------------------------------------ FPS counter + auto step-down
let el: HTMLElement | null = null;
let t0 = performance.now(), frames = 0, slow = 0, shown = 0, since = performance.now(), prev = performance.now();
const WIN = 2000;
/** Once a frame. `live` = the game is actually running (not the title, a pause menu or a hidden tab). */
export function fpsFrame(live: boolean) {
  const now = performance.now(), gap = now - prev; prev = now;
  // a long gap (tab switched, loading) or a paused game says nothing about how fast the game runs
  if (!live || gap > 500) { t0 = now; frames = 0; if (!live) slow = 0; return; }
  frames++;
  if (now - t0 < WIN) return;
  const fps = frames * 1000 / (now - t0); t0 = now; frames = 0; shown = fps;
  if (settings.showFps !== false) {
    if (!el) { el = Object.assign(document.createElement('div'), { className: 'fps' }); document.body.appendChild(el); }
    el.style.display = ''; el.textContent = `${Math.round(fps)} FPS · ${LEVEL_NAME[level()]}`; el.classList.toggle('low', fps < 30);
  } else if (el) el.style.display = 'none';
  // auto: 3 slow windows in a row (6 s under 30 FPS), not in the first 10 s after loading → one level down
  if (settings.gfx && settings.gfx !== 'auto') return;
  slow = fps < 30 && now - since > 10000 ? slow + 1 : 0;
  if (slow >= 3 && auto !== 'low') {
    auto = auto === 'high' ? 'mid' : 'low'; slow = 0;
    try { localStorage.setItem('bf.autogfx', auto); } catch { /* ignore */ }
    apply();
    toast(`畫面有點卡，已自動改成「${LEVEL_NAME[auto]}」畫質（Esc → 設定 可改）`, '#ffd27a', 4200);
  }
}
export const fpsNow = () => shown;
/** Settings menu: pick a level (or auto). */
export function setGfx(v: Level | 'auto') { settings.gfx = v; saveSettings(); }
