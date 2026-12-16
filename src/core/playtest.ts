// Friend playtest helpers: build version, error log, the 回報問題 text, and save export / import (all bf.* keys).
declare const __BUILD__: string;
/** e.g. "v196 · d6367b6 · 12/16" (set by vite.config.ts from git) */
export const BUILD: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/** dev tools (page tabs, test buttons): ?dev in the address, or Ctrl+Shift+D on this browser (kept in bf.dev) */
export const DEV: boolean = (() => {
  try { return /[?&]dev\b/.test(location.search) || localStorage.getItem('bf.dev') === '1'; } catch { return /[?&]dev\b/.test(location.search); }
})();
addEventListener('keydown', e => {
  if (e.code !== 'KeyD' || !e.ctrlKey || !e.shiftKey || e.repeat) return;
  e.preventDefault(); e.stopImmediatePropagation();
  try { if (DEV) localStorage.removeItem('bf.dev'); else localStorage.setItem('bf.dev', '1'); } catch { /* ignore */ }
  location.reload();
}, { capture: true });

// ------------------------------------------------------------------ errors (last 12, kept for this tab)
const errs: string[] = (() => { try { return JSON.parse(sessionStorage.getItem('bf.errs') ?? '[]'); } catch { return []; } })();
function logErr(msg: string) {
  msg = msg.replace(/\s+/g, ' ').slice(0, 300);
  if (errs[errs.length - 1]?.endsWith(msg)) return;
  const t = new Date(); errs.push(`${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')} ${msg}`);
  if (errs.length > 12) errs.shift();
  try { sessionStorage.setItem('bf.errs', JSON.stringify(errs)); } catch { /* ignore */ }
}
addEventListener('error', e => logErr(`${e.message} @${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}${e.error?.stack ? ' | ' + String(e.error.stack).split('\n').slice(1, 3).join(' ') : ''}`));
addEventListener('unhandledrejection', e => logErr(`(promise) ${e.reason?.message ?? e.reason}`));
const ce = console.error.bind(console);
console.error = (...a: unknown[]) => { try { logErr(a.map(x => x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); } catch { /* ignore */ } ce(...a); };

// ------------------------------------------------------------------ report text
const get = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
export interface Live { day: number; hour: number; info?: string }
export function reportText(live?: Live): string {
  const camp = get<{ day?: number; hour?: number }>('bf.camp') ?? {};
  const party = get<{ sp: string; lv?: number; stay?: boolean }[]>('bf.party') ?? [];
  const tut = get<{ on: boolean; done: string[] }>('bf.tut');
  const st = get<Record<string, unknown>>('bf.settings') ?? {};
  const day = live?.day ?? camp.day ?? 1, h = live?.hour ?? camp.hour ?? 7;
  const out = party.filter(m => !m.stay), home = party.length - out.length;
  let gpu = '';
  try { const gl = document.createElement('canvas').getContext('webgl2'); const x = gl?.getExtension('WEBGL_debug_renderer_info'); gpu = x ? String(gl!.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ''; } catch { /* ignore */ }
  return [
    '【發生什麼事】（請寫在這裡：在做什麼、看到什麼、怎樣能再發生）',
    '',
    '',
    '---- 以下自動產生，請一起貼上 ----',
    `版本：${BUILD}`,
    `進度：第 ${day} 天 ${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}・教學 ${tut ? (tut.on ? `進行中（完成 ${tut.done.length} 步：${tut.done.slice(-3).join(',') || '無'}）` : '跳過/關閉') : '無'}`,
    `隊伍：${out.map(m => `${m.sp} Lv${m.lv ?? '?'}`).join('、') || '無'}${home ? `（營地留守 ${home} 隻）` : ''}`,
    live?.info ? `狀態：${live.info}` : null,
    `設定：算圖 ${st.res ?? 1}・介面 ${st.ui ?? 125}%・相容畫面 ${localStorage.getItem('bf.safegfx') ? '開' : '關'}`,
    `環境：${innerWidth}×${innerHeight} @${devicePixelRatio}・${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '')}${gpu ? `・${gpu}` : ''}`,
    `錯誤訊息：${errs.length ? '\n' + errs.map(e => '  ' + e).join('\n') : '無'}`,
  ].filter(s => s !== null).join('\n');
}

// ------------------------------------------------------------------ save export / import
/** device-only keys that never travel with a save */
const LOCAL = ['bf.safegfx', 'bf.dev'];
export function exportSave(): string {
  const o: Record<string, string> = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith('bf.') && !LOCAL.includes(k)) o[k] = localStorage.getItem(k)!;
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, build: BUILD, at: Date.now(), keys: o }));
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'BFSAVE1:' + btoa(bin);
}
/** err set = not a save; otherwise the keys to write */
export function importSave(text: string): { err?: string; day?: number; keys?: Record<string, string> } {
  const m = text.trim().replace(/\s+/g, '').match(/^BFSAVE1:([A-Za-z0-9+/=]+)$/);
  if (!m) return { err: '這不是存檔文字（要從「BFSAVE1:」開頭整段貼上）' };
  try {
    const bin = atob(m[1]), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    const o = JSON.parse(new TextDecoder().decode(bytes)) as { keys: Record<string, string> };
    if (!o.keys || typeof o.keys !== 'object' || !Object.keys(o.keys).every(k => k.startsWith('bf.'))) return { err: '存檔內容不對' };
    let day: number | undefined; try { day = JSON.parse(o.keys['bf.camp'] ?? '{}').day; } catch { /* no day */ }
    return { day, keys: o.keys };
  } catch { return { err: '存檔文字不完整，請確認整段都有複製到' }; }
}
export function applySave(keys: Record<string, string>) {
  for (const k of Object.keys(localStorage)) if (k.startsWith('bf.') && !LOCAL.includes(k)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(keys)) if (!LOCAL.includes(k)) localStorage.setItem(k, v);
}
export function saveSummary(): string {
  const c = get<{ day?: number }>('bf.camp'), p = get<unknown[]>('bf.party');
  return c || p ? `第 ${c?.day ?? 1} 天・${p?.length ?? 0} 隻契獸` : '目前沒有存檔';
}

/** copy text; falls back to selecting it (the page may be in a frame without clipboard access) */
export async function copyText(text: string, ta?: HTMLTextAreaElement | null): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  if (ta) { ta.focus(); ta.select(); try { return document.execCommand('copy'); } catch { return false; } }
  return false;
}
/** download as a file (may be blocked inside a sandboxed frame: the copy box still works) */
export function downloadText(name: string, text: string) {
  try { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); } catch { /* ignore */ }
}
