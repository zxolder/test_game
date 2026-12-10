// Mouse parity: clicking a key cap shown in a prompt or hint presses that key.
// Rows with their own click handling (buttons, [data-act], [data-i], [data-rel] …) are left alone.
const OWN = 'button, a, [data-act], [data-i], [data-rel], [data-c], [data-close], [data-tab], .skip, kbd.key, .pveil, .help';

export function keyCode(t: string): string | null {
  t = t.trim().split(/[／/]/)[0].trim();
  if (/^[A-Za-z]$/.test(t)) return 'Key' + t.toUpperCase();
  if (/^[0-9]$/.test(t)) return 'Digit' + t;
  const m: Record<string, string> = { Esc: 'Escape', Enter: 'Enter', Tab: 'Tab', Space: 'Space', F1: 'F1', 空白: 'Space' };
  return m[t] ?? null;
}

export function pressKey(code: string) {
  const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code === 'Space' ? ' ' : code;
  for (const type of ['keydown', 'keyup'] as const)
    document.body.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
}

// pointerdown, not click: many prompts are repainted every frame, so the cap under the press may be gone by pointerup
addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const t = e.target as HTMLElement | null; if (!t?.closest) return;
  const dc = t.closest('[data-code]') as HTMLElement | null;
  if (dc) { e.preventDefault(); e.stopPropagation(); return pressKey(dc.dataset.code!); }
  if (t.closest(OWN)) return;
  let k = t.closest('kbd') as HTMLElement | null;
  // a whole list row with no handler of its own (e.g. the beacon picker): its key cap
  if (!k) { const row = t.closest('.opt, .clickkey'); k = row?.querySelector('kbd') ?? null; }
  if (!k) return;
  const code = k.dataset.code ?? keyCode(k.textContent ?? ''); if (!code) return;
  e.preventDefault(); e.stopPropagation(); pressKey(code);
}, { capture: true });
