// Bake the 森冠巨龜 boss sprite sheets (src/creatures/boss/turtleShape.ts) into PNG atlases, because one 360×360 cell
// takes ~10 s to ray-march. Needs the vite dev server on :5173. Output: src/creatures/art/turtle{C,P}{,Glow}.png,
// 8 directions (rows, yaw = d·45°) × 4 walk frames (cols, pose frames 4–7).
// usage: npx vite --port 5173 & node tools/bakeBoss.mjs /tmp/out (then copy; writing into src/ while baking reloads the dev page)
import { createRequire } from 'module'; import { writeFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DIRS = 8, FR = 4, SIZE = 360;
const b = await chromium.launch();
const jobs = []; for (const corrupt of [true, false]) for (let d = 0; d < DIRS; d++) for (let f = 0; f < FR; f++) jobs.push({ corrupt, d, f });
const out = new Map();
async function worker() {
  const p = await b.newPage(); await p.goto('http://localhost:5173/');
  for (let j; (j = jobs.shift());) {
    const r = await p.evaluate(async ({ corrupt, d, f, SIZE }) => { const M = await import('/src/creatures/boss/turtleShape.ts'); const { c, gc } = M.sprite(corrupt, d * Math.PI / 4, 4 + f, SIZE); return [c.toDataURL(), gc.toDataURL()]; }, { ...j, SIZE });
    out.set(`${j.corrupt ? 'C' : 'P'}${j.d}_${j.f}`, r); process.stdout.write('.');
  }
}
await Promise.all([0, 1, 2, 3].map(worker));
const p = await b.newPage(); await p.goto('http://localhost:5173/');
for (const v of ['C', 'P']) for (const g of [0, 1]) {
  const cells = Object.fromEntries([...out].filter(([k]) => k[0] === v).map(([k, r]) => [k, r[g]]));
  const url = await p.evaluate(async ({ cells, DIRS, FR, SIZE }) => {
    const c = document.createElement('canvas'); c.width = FR * SIZE; c.height = DIRS * SIZE; const x = c.getContext('2d');
    for (const [k, u] of Object.entries(cells)) { const [d, f] = k.slice(1).split('_').map(Number); const im = new Image(); im.src = u; await im.decode(); x.drawImage(im, f * SIZE, d * SIZE); }
    return c.toDataURL('image/png');
  }, { cells, DIRS, FR, SIZE });
  writeFileSync(`${process.argv[2] ?? new URL('../src/creatures/art', import.meta.url).pathname}/turtle${v}${g ? 'Glow' : ''}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
console.log('\ndone'); await b.close();
