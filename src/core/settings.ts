// Player settings (music & menu spec v1): kept in bf.settings, outside the save, so a new game keeps them.
export interface Settings { /** interface size, % (100 / 125 / 150) */ ui: number; master: number; music: number; amb: number; sfx: number; sens: number; seenHelp?: boolean; /** the tester notes were shown once */ seenTest?: boolean; /** N by the campfire goes straight to night (「不再詢問」) */ skipNightAsk?: boolean; /** render scale (pixel ratio): 0.75 / 1 / 1.25 (1.25 only on high-dpi screens) */ res?: number; /** edge smoothing (FXAA) */ aa?: boolean; /** 畫質: auto / high / mid / low (quality.ts) */ gfx?: 'auto' | 'high' | 'mid' | 'low'; /** FPS counter in the corner (default on) */ showFps?: boolean }
const DEF: Settings = { master: 80, music: 60, amb: 60, sfx: 80, sens: 50, ui: 125 };
export const settings: Settings = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('bf.settings') ?? '{}') }; } catch { return { ...DEF }; } })();
const subs: (() => void)[] = [];
export function onSettings(f: () => void) { subs.push(f); }
export function saveSettings() { try { localStorage.setItem('bf.settings', JSON.stringify(settings)); } catch { /* ignore */ } subs.forEach(f => f()); }
/** mouse camera turn per pixel (50 = the old 0.005) */
export const mouseSens = () => 0.005 * Math.pow(2, (settings.sens - 50) / 25);

/** interface size: every HUD panel and window scales together (CSS zoom via --ui; world-anchored labels are left alone) */
export function applyUiScale() { document.documentElement.style.setProperty('--ui', String((settings.ui ?? 125) / 100)); }
applyUiScale(); onSettings(applyUiScale);

/** pixel ratio the 3D view renders at: the chosen scale, capped by the screen (and never above 1.25) */
export const renderRatio = () => Math.min(settings.res ?? 1, gfxCap.v, Math.max(1, Math.min(devicePixelRatio, 1.25)));
/** the quality level's render-scale cap (quality.ts sets it; 低 = 0.75) */
export const gfxCap = { v: 1.25 };
