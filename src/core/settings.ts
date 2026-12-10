// Player settings (music & menu spec v1): kept in bf.settings, outside the save, so a new game keeps them.
export interface Settings { /** interface size, % (100 / 125 / 150) */ ui: number; master: number; music: number; amb: number; sfx: number; sens: number; seenHelp?: boolean; /** N by the campfire goes straight to night (「不再詢問」) */ skipNightAsk?: boolean }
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
