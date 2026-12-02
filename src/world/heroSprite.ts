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

// left halves (cols 0-19); row 55 = feet
const FRONT = [
  '....................',
  '.....kkk............',
  '....kKjKk...........',
  '...kKk.kKk..........',
  '...kK..kKk..........',
  '...k...kKKk.hhhhhhhh',
  '........kKkhHHHHHHHH',
  '.........hHHHHHLLLLL',
  '........hHHHHLLLLyyy',
  '.......hHHHHLLLyyyyL',
  '......hHHHHLLLLLLLLL',
  '......hHHHLLLLHHLLLL',
  '.....hHHHLLLHHhHHLLH',
  '.....hHHLLHHHHHHHHHH',
  '....hHHHLHHhHHHhHHHH',
  '....hHHLHHhSHHhSHHhH',
  '....hHHHHhSShHhSShhS',
  '...hHHHHhSSSShSSSSSS',
  '...hHHHhSSSOOOOOOSSS',
  '...hHHHsSSSSeWWeeSSS',
  '..hHHHHsSSSSeWeeeSSS',
  '..hHHHhsSSSSEeeeESSS',
  '..hHHHhsSSSSEAAAESSS',
  '..hHHHhsSSSSSAAASSSS',
  '..hHHHhssSbbSSSSSSSS',
  '..hHHHh.sSSSSSSSSSSS',
  '..hHHhh..sSSSSSSSSSS',
  '..hHHHh...ssSSSSSSSm',
  '...hHHh....sssSSSSSS',
  '..hHHHHh.....sssssss',
  '.hHHhHHh..........ss',
  '.hHh.hHh...qqRRRGccc',
  '..hh..hh..qqRRRrRGcc',
  '.........pqRRRrrRRGc',
  '.........pqRRrRRRRRG',
  '.........pqRRrRRRRqG',
  '........ppGGGrRRRqqG',
  '........ppnNNrRRRRRG',
  '........ppNNNgGGGGYG',
  '........ppNNNrRRRqRR',
  '.......ppnNNNRRRqRRR',
  '.......prnNNnRRqRRRR',
  '......pprRRRRRqRRRRR',
  '......prRRRRqRRRRRRR',
  '......pGGGGGGGGGGGGG',
  '......pcWcWcWcWcWcWc',
  '.......pcCcCcCcCcCcC',
  '..............sSSs..',
  '.............gGGGGg.',
  '.............gGYGGg.',
  '..............tTTt..',
  '..............tTTt..',
  '..............tTTt..',
  '.............tTTTt..',
  '.............tTTTTt.',
  '.............tttttt.',
];
const BACK = FRONT.slice(0, 5).concat([
  '.......kKKk.hhhhhhhh',
  '........kKkhHHHHHHHH',
  '.........hHHHHHLLLLL',
  '........hHHHHLLLLyyy',
  '.......hHHHHLLLyyyyL',
  '......hHHHHLLLLLLLLL',
  '......hHHHLLLLLLLLLL',
  '.....hHHHLLLLHLLLLLH',
  '.....hHHLLLLHHLLLLHH',
  '....hHHHLLLHHLLLLHHL',
  '....hHHLLLHHLLLLHHLL',
  '....hHHLLHHLLLLHHLLL',
  '...hHHHLHHLLLLHHLLLH',
  '...hHHHHHLLLLHHLLLHH',
  '...hHHHHLLLLHHLLLHHL',
  '..hHHHHHLLLHHLLLHHLL',
  '..hHHHHLLLHHLLLHHLLL',
  '..hHHHHLLHHLLLHHLLLH',
  '..hHHHHHHHLLLHHLLLHH',
  '..hHHHHHHLLLHHLLLHHH',
  '..hHHHHHLLLHHLLHHHHH',
  '..hHHHHHHLHHLLHHHHHH',
  '..hhHHHHHHHHHHHHHHHH',
  '...hHHhHHHhHHHhHHHHh',
  '...hHh.hHh.hHh.hHHh.',
  '..................ss',
  '...........qqRRPPPPP',
  '..........qqRRRPPPPP',
  '..........qRRRpPPPPP',
  '..........qRRpPPPoPP',
  '..........qRRpPPPoPP',
  '..........GGGpPPoPPP',
  '..........nNNpPPoPPP',
  '..........NNNpPPoPPP',
  '..........NNNpPoPPPP',
  '.........rNNNpPoPPPP',
  '........rRnNnpPoPPPP',
  '........rRRRpPPoPPPP',
  '.......rRRRRpPoPPPPP',
  '.......GGGGGpPoPPPPP',
  '.......cWcWcpPoPPPPP',
  '........cCcCpPPPPPPP',
  '............ppPPPPpp',
]).concat(FRONT.slice(48));

const ROWS = FRONT.length, GX = 12, GY = HOY - ROWS + 1;
const full = (half) => half.map(r => (r + r.split('').reverse().join('')).split(''));

function compose(view, f) {
  const g = full(view === 'back' ? BACK : FRONT);
  if (view === 'back') { // hair strands falling from the crown, slightly curving outwards
    for (let y = 9; y <= 27; y++) for (let x = 0; x < 40; x++) { const c = g[y][x]; if (!'HLy'.includes(c)) continue;
      const u = x < 20 ? 19.5 - x : x - 19.5, s = Math.round(u + (y - 9) * u / 22);
      g[y][x] = y < 12 ? (u < 8 ? 'y' : 'L') : s % 6 === 0 && y > 13 ? 'h' : y < 16 && s % 6 === 3 ? 'L' : 'H'; }
  }
  if (view !== 'back') {
    // both catch-lights on the upper left
    for (const [y, s] of [[19, 'eWWee'], [20, 'eWeee']]) for (let i = 0; i < 5; i++) g[y][23 + i] = s[i];
    if (view === 'three') { // face turned towards screen right: shift eyes/mouth/blush by 2
      const F = new Set('OeWEAmb'.split(''));
      const src = g.map(r => r.slice());
      for (let y = 17; y <= 28; y++) for (let x = 8; x <= 31; x++) if (F.has(src[y][x])) g[y][x] = 'S';
      for (let y = 17; y <= 28; y++) for (let x = 8; x <= 31; x++) if (F.has(src[y][x]) && x + 2 <= 31) g[y][x + 2] = src[y][x];
      for (let y = 21; y <= 29; y++) if (g[y][8] === 's' || g[y][9] === 's') { /* far cheek */ }
    }
  }
  // animation: legs (rows >= 47) split at the middle; upper body bobs
  const walk = f >= 2, ph = (f - 2) & 3;
  const liftL = walk ? [2, 0, 0, 0][ph] : 0, liftR = walk ? [0, 0, 2, 0][ph] : 0, bob = walk ? (ph & 1) : f & 1;
  const swing = walk ? [1, 0, -1, 0][ph] : 0;
  const out = Array.from({ length: HH }, () => new Array(HW).fill('.'));
  const put = (x, y, c) => { if (c !== '.' && x >= 0 && y >= 0 && x < HW && y < HH) out[y][x] = c; };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < 40; x++) {
    const c = g[y][x]; if (c === '.') continue;
    let dy = 0;
    if (y >= 47) dy = x < 20 ? -liftL : -liftR;
    else { dy = bob; if (y >= 34 && y <= 41 && (x <= 12 || x >= 27) && 'Nn'.includes(c)) dy += x <= 12 ? swing : -swing; }
    put(GX + x, GY + y + dy, c);
  }
  return { out, bob, swing };
}

function sword(glow, out, view, f, bob, swing) {
  // held in the screen-right hand, blade up and outwards; behind-the-back view keeps it on the same side
  const hx = GX + 28, hy = GY + 40 + bob - swing;
  const P = (x, y, c, g) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= HW || y >= HH) return; out[y][x] = c; if (g) glow[y * HW + x] = g; };
  for (let i = 0; i < 3; i++) P(hx + 1, hy + i, 'n');
  for (let i = -2; i <= 3; i++) P(hx + i, hy - 1, i === 0 ? 'Y' : 'G');
  const bx = hx + 1, by = hy - 2, ex = hx + 11, ey = hy - 28;
  const L = Math.hypot(ex - bx, ey - by), ux = (ex - bx) / L, uy = (ey - by) / L, nx = -uy, ny = ux;
  for (let i = 0; i <= L; i++) {
    const x = bx + ux * i, y = by + uy * i, w = i > L - 3 ? 0 : 1;
    for (let j = -w; j <= w; j++) P(x + nx * j, y + ny * j, '*', j === 0 ? FIRE[0] : FIRE[1]);
    for (const side of [-1, 1]) {
      const h = Math.floor((Math.sin(i * .8 + f * 2.1 + side * 1.7) * .5 + .5) * 3.4 * (1 - i / L * .4));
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
const VIEW = [['three', 0], ['three', 0], ['front', 0], ['three', 1], ['three', 1], ['back', 1], ['back', 0], ['back', 0]];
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
