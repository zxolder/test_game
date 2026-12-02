// @ts-nocheck
/**
 * Art direction: the protagonist (火花劍士) as a hand-placed pixel sprite (chibi, ~2 heads tall), at the
 * beasts' density (~0.023 m/px). Only the left half of each view is authored as a character grid and mirrored,
 * then the eyes' catch-lights, the sword and walk/idle offsets are applied; a 1px dark sel-out outline is added.
 * Views: front, 3/4 front (face features nudged), back; mirrored for left. Frames 0-1 idle, 2-5 walk.
 */
export const HW = 64, HH = 80, HOX = 32, HOY = 78, HDIRS = 8, HFR = 6;

const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const PAL = {
  O: 0x2a1018, e: 0x4a1a1c, E: 0x9a3418, A: 0xeb9a30, Y: 0xffe486, W: 0xffffff,
  S: 0xffdcc8, s: 0xeeae9c, w: 0xfff2e8, b: 0xff9c9c, m: 0xb0485a,
  h: 0x7a1a26, H: 0xb82c2c, L: 0xe04c36, y: 0xff8e52,
  k: 0x3a2430, K: 0x5e3a4a, j: 0x9c7488,
  r: 0x661424, R: 0x9e2030, q: 0xd24442,
  g: 0xa86a1c, G: 0xe8b048,
  c: 0xf4e8e0, C: 0xcab4b6,
  N: 0x4c3c56, n: 0x2e2438,
  t: 0x3e2222, T: 0x70402e,
  p: 0x6a1620, P: 0xae2a28, o: 0xd84a3a,
};
const COL = {}; for (const k in PAL) COL[k] = hex(PAL[k]);
const FIRE = [[255, 248, 210], [255, 216, 96], [255, 150, 50], [230, 72, 32], [150, 34, 22]];

// full 3/4 view facing screen-left (32 cols); the head is ~55% of the height like the reference chibis
const FRONT = [
  '......kjj..............jjk......',
  '.....k...KK..........KK..k......',
  '.....k...KKhhhhhhhhhhKK..k......',
  '........hKKHHHHHHHHHHKKh........',
  '.......hHHHHLLLLLLLHHHHHh.......',
  '......hHHHLLLyyyyLLLhHHHHh.h....',
  '.....hHHHLLyyyyyyLLLHHHHHHh.....',
  '....hHHHLLLLyyyyLLLLhLLHHHHhh...',
  '....hHHLLLLLLLLLLLHhLLLHHhHHh...',
  '...hHHLLHHLLLHHLLHHhHLLLHHhHHHh.',
  '...hHHHLHhHLLHhHLHHHHHHHHHHHHh..',
  '...hHHHhSHhSHHhSHhHHhLLHHHhHHHh.',
  '...hHHhSSShSSShSSShSHHHHHHHHHHh.',
  '..hHHhSSSSSSSSSSSSSShHhLLHHhHHHh',
  '..hHHsSSOOSSSSOOOSSShHHLHHHHHHh.',
  '..hHHsSSWESSSSWEESSShHLHHHHHHHh.',
  '..hHHsSSAESSSSAAESSShHHLHhLLHHhh',
  '..hHhsSbbSSSSSSSbbSShHHLHHHHHHh.',
  '..hHhsSSSSSmmSSSSSShHHHLHHHHHh..',
  '..hHh.sSSSSSSSSSSSShHHHLHhLHHHh.',
  '..hHh..sssSSSSSSsshHHHLHHHHHh...',
  '..hh.....sssssss.hHHHLHHhHHh.h..',
  '..........sSSs...hHh.hHHh.h.....',
  '.......qqRWcWRRqqPPhhPPh........',
  '......qqRRcWcRRRqqPPPPPP........',
  '......qRRRRGRRRRRqPPPPPP........',
  '.....NqRRRRGRRRRRqNPPPPP........',
  '.....NNrRRRGRRRRrNNPPPPP........',
  '.....NNgGGGYGGGGgNNPPPPP........',
  '.....nNrRRRGRRRRrNnPPPPP........',
  '....rnNnRRRGRRRRnNnrPPPP........',
  '....rRRRRRRGRRRRRRRrPPP.........',
  '...rRRRRRRqGqRRRRRRRrPP.........',
  '...GGGGGGGGGGGGGGGGGGPP.........',
  '...cWcWcWcWcWcWcWcWcWP..........',
  '....cCcCcCcCcCcCcCc.............',
  '.......sSs....sSs...............',
  '......gGGg...gGGg...............',
  '......tTTt...tTTt...............',
  '.....tTTTt..tTTTt...............',
  '.....ttttt..ttttt...............',
];
const ROWS = FRONT.length, COLS = 32, GX = 16, GY = HOY - ROWS + 1, LEG = 36, LEGX = 12;

function compose(view, f) {
  const g = FRONT.map(r => r.split(''));
  if (view === 'back') {
    const FACE = new Set('SsOWEAbm'.split(''));
    for (let y = 9; y <= 22; y++) for (let x = 0; x < COLS; x++) if (FACE.has(g[y][x])) g[y][x] = (x + (y >> 2)) % 4 === 0 ? 'h' : y < 13 && x % 4 === 2 ? 'L' : 'H';
    for (let y = 23; y <= 35; y++) for (let x = 6; x <= 20; x++) if ('RrqWcCGgY'.includes(g[y][x])) g[y][x] = x === 9 ? 'o' : x === 7 || x === 18 || y >= 33 && x % 3 === 0 ? 'p' : 'P';
  }
  const walk = f >= 2, ph = (f - 2) & 3;
  const liftL = walk ? [1, 0, 0, 0][ph] : 0, liftR = walk ? [0, 0, 1, 0][ph] : 0, bob = walk ? (ph & 1) : f & 1;
  const swing = walk ? [1, 0, -1, 0][ph] : 0;
  const out = Array.from({ length: HH }, () => new Array(HW).fill('.'));
  const put = (x, y, c) => { if (c !== '.' && x >= 0 && y >= 0 && x < HW && y < HH) out[y][x] = c; };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const c = g[y][x]; if (c === '.') continue;
    let dy = 0;
    if (y >= LEG) dy = x < LEGX ? -liftL : -liftR;
    else { dy = bob; if (y >= 26 && y <= 30 && 'Nnr'.includes(c) && (x <= 7 || x >= 16)) dy += x <= 7 ? swing : -swing; }
    put(GX + x, GY + y + dy, c);
  }
  return { out, bob, swing };
}

function sword(glow, out, view, f, bob, swing) {
  // held in the screen-right hand, blade up and outwards; behind-the-back view keeps it on the same side
  const hx = GX + 18, hy = GY + 30 + bob - swing;
  const P = (x, y, c, g) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= HW || y >= HH) return; out[y][x] = c; if (g) glow[y * HW + x] = g; };
  for (let i = 0; i < 3; i++) P(hx + 1, hy + i, 'n');
  for (let i = -2; i <= 3; i++) P(hx + i, hy - 1, i === 0 ? 'Y' : 'G');
  const bx = hx + 1, by = hy - 2, ex = hx + 7, ey = hy - 18;
  const L = Math.hypot(ex - bx, ey - by), ux = (ex - bx) / L, uy = (ey - by) / L, nx = -uy, ny = ux;
  for (let i = 0; i <= L; i++) {
    const x = bx + ux * i, y = by + uy * i, w = i > L - 3 ? 0 : 1;
    for (let j = -w; j <= w; j++) P(x + nx * j, y + ny * j, '*', j === 0 ? FIRE[0] : FIRE[1]);
    for (const side of [-1, 1]) {
      const h = Math.floor((Math.sin(i * .8 + f * 2.1 + side * 1.7) * .5 + .5) * 2.2 * (1 - i / L * .4));
      for (let k = 1; k <= h; k++) P(x + nx * side * (w + k) - ux * k * .7, y + ny * side * (w + k) - uy * k * .7, '*', FIRE[Math.min(4, k + 1)]);
    }
  }
  return [Math.round(ex), Math.round(ey)];
}

function render(view, flip, f) {
  const { out, bob, swing } = compose(view, f), glow = new Array(HW * HH).fill(null);
  const tip = sword(glow, out, view, f, bob, swing);
  const px = new Array(HW * HH).fill(null);
  for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) { const c = out[y][x]; if (c === '.') continue; px[y * HW + x] = c === '*' ? glow[y * HW + x] : COL[c]; }
  // 1px sel-out outline: darkened, purple-shifted copy of the neighbour; never around the flames
  const res = px.slice();
  for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) { const k = y * HW + x; if (px[k]) continue;
    let n = null;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= HW || Y >= HH) continue; const q = Y * HW + X; if (px[q] && !glow[q]) { n = px[q]; break; } }
    if (n) res[k] = [n[0] * .32 + 14 | 0, n[1] * .22 + 6 | 0, n[2] * .3 + 18 | 0];
  }
  if (flip) { for (let y = 0; y < HH; y++) { const a = res.slice(y * HW, y * HW + HW).reverse(), b = glow.slice(y * HW, y * HW + HW).reverse(); for (let x = 0; x < HW; x++) { res[y * HW + x] = a[x]; glow[y * HW + x] = b[x]; } } }
  return { out: res, glow, tip: [flip ? HW - 1 - tip[0] : tip[0], tip[1]] };
}

// direction rows: 0 side-right, 1 front-right, 2 front, 3 front-left, 4 side-left, 5 back-left, 6 back, 7 back-right
const VIEW = [['front', 1], ['front', 1], ['front', 0], ['front', 0], ['front', 0], ['back', 0], ['back', 0], ['back', 1]];
const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export function heroAtlas() {
  const base = mk(HW * HFR, HH * HDIRS), glowC = mk(HW * HFR, HH * HDIRS);
  const bx = base.getContext('2d'), gx = glowC.getContext('2d');
  const bi = bx.createImageData(base.width, base.height), gi = gx.createImageData(glowC.width, glowC.height), B = bi.data, G = gi.data;
  for (let i = 3; i < G.length; i += 4) G[i] = 255;
  const tips = [];
  for (let d = 0; d < HDIRS; d++) { tips[d] = []; const [view, flip] = VIEW[d];
    for (let f = 0; f < HFR; f++) {
      const { out, glow, tip } = render(view, flip, f); tips[d][f] = tip;
      for (let i = 0; i < HW * HH; i++) { const c = out[i]; if (!c) continue;
        const X = f * HW + (i % HW), Y = d * HH + Math.floor(i / HW), o = (Y * base.width + X) * 4;
        B[o] = c[0]; B[o + 1] = c[1]; B[o + 2] = c[2]; B[o + 3] = 255;
        if (glow[i]) { G[o] = glow[i][0]; G[o + 1] = glow[i][1]; G[o + 2] = glow[i][2]; } }
    } }
  bx.putImageData(bi, 0, 0); gx.putImageData(gi, 0, 0);
  return { base, glow: glowC, tips };
}
