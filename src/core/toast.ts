// Centre-screen messages. They used to be separate absolutely-placed divs, so two or three at once printed on top
// of each other. Now they share one column: a new one joins at the bottom and pushes the older ones up, the same
// text is not shown twice, and at most 4 are on screen at once.
let box: HTMLDivElement | null = null;
export function toast(text: string, color: string, ms = 2600) {
  ms = Math.max(ms, 1200 + text.length * 80); // long lines stay long enough to read
  if (!box || !box.isConnected) { box = Object.assign(document.createElement('div'), { className: 'toasts' }); document.body.appendChild(box); }
  for (const o of box.children) if (o.textContent === text) o.remove();
  while (box.children.length >= 4) box.firstElementChild!.remove();
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
  t.style.color = color; t.style.animationDuration = `${Math.max(1.2, ms / 1000)}s`;
  box.appendChild(t); setTimeout(() => t.remove(), ms);
}
