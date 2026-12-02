// @ts-nocheck
/**
 * Art direction: the protagonist (火花劍士) as hand-composed 2D pixel art at the beasts' density
 * (64x80 px, ~0.023 m/px), after the user's design sheet: chibi, short wavy red bob with small curled
 * horns, big amber eyes, crimson armour with gold trim, gauntlets, armoured boots, a flaming sword.
 * Shapes are filled with dome shading (light from the upper left), quantised to 5-tone ramps, then
 * outlined (light outline on the lit side, dark on the shadow side, contact lines where parts overlap).
 * Views: 3/4 front and 3/4 back, mirrored for left; frames 0-1 idle, 2-5 walk. Atlas rows = 8 directions.
 */
import { ramp, bayer, mk } from '../creatures/pixelBeast';

export const HW = 64, HH = 80, HOX = 32, HOY = 78, HDIRS = 8, HFR = 6;
const PAL = { skin: 0xffd2b8, hair: 0xc8301f, armor: 0x7a1822, gold: 0xe8b048, boot: 0x4e2c24, cape: 0xb02a22, horn: 0x6a1c1c, glove: 0x3a2228 };
const RAMP = {}; for (const k in PAL) RAMP[k] = ramp(PAL[k]);
const FIRE = [[255, 246, 200], [255, 214, 90], [255, 150, 50], [232, 70, 30], [150, 30, 20]];

function canvasOf() {
  const N = HW * HH;
  return { mat: new Array(N).fill(null), tone: new Int8Array(N), ord: new Int16Array(N).fill(-1), fix: new Array(N).fill(null), glow: new Array(N).fill(null), n: 0 };
}
function painter(C, flip) {
  const put = (x, y, mat, t, fix, glow) => {
    x = Math.round(x); y = Math.round(y); if (flip) x = HW - 1 - x;
    if (x < 0 || y < 0 || x >= HW || y >= HH) return; const k = y * HW + x;
    C.mat[k] = mat; C.tone[k] = t; C.ord[k] = C.n; C.fix[k] = fix || null; C.glow[k] = glow || null;
  };
  // light from the upper left (mirrored views keep the light on the same screen side)
  const toneOf = (nx, ny, x, y, bias = 0) => {
    const lx = flip ? 0.55 : -0.55, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const s = 0.5 + 0.5 * (lx * nx - 0.62 * ny + 0.56 * nz) + bias + bayer(flip ? HW - x : x, y) * 0.06;
    return s < .3 ? 0 : s < .46 ? 1 : s < .63 ? 2 : s < .8 ? 3 : 4;
  };
  const P = {
    ell(cx, cy, rx, ry, mat, bias = 0) { C.n++;
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const nx = (x + .5 - cx) / rx, ny = (y + .5 - cy) / ry; if (nx * nx + ny * ny > 1) continue;
        put(x, y, mat, toneOf(nx * (flip ? -1 : 1), ny, x, y, bias));
      } },
    // tapered limb between two points, shaded like a cylinder
    cap(x1, y1, x2, y2, r1, r2, mat, bias = 0) { C.n++;
      const minx = Math.floor(Math.min(x1, x2) - Math.max(r1, r2)), maxx = Math.ceil(Math.max(x1, x2) + Math.max(r1, r2));
      const miny = Math.floor(Math.min(y1, y2) - Math.max(r1, r2)), maxy = Math.ceil(Math.max(y1, y2) + Math.max(r1, r2));
      const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
      for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
        const px = x + .5 - x1, py = y + .5 - y1, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2));
        const qx = px - dx * t, qy = py - dy * t, r = r1 + (r2 - r1) * t, d = Math.hypot(qx, qy); if (d > r) continue;
        put(x, y, mat, toneOf((qx / r) * (flip ? -1 : 1), qy / r * .6, x, y, bias));
      } },
    // flat polygon with a vertical light gradient
    poly(pts, mat, bias = 0) { C.n++;
      const ys = pts.map(p => p[1]), y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
      for (let y = y0; y <= y1; y++) { const xs = [];
        for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; if ((ay <= y + .5) !== (by <= y + .5)) xs.push(ax + (y + .5 - ay) / (by - ay) * (bx - ax)); }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] - .5); x <= Math.floor(xs[i + 1] - .5); x++) {
          const u = (x + .5 - xs[i]) / Math.max(1, xs[i + 1] - xs[i]) * 2 - 1;
          put(x, y, mat, toneOf(u * .7 * (flip ? -1 : 1), (y - (y0 + y1) / 2) / Math.max(1, y1 - y0) * 1.2, x, y, bias));
        } } },
    px(x, y, rgb, glow) { put(x, y, 'fix', 0, rgb, glow); },
    raw(x, y, mat, t) { put(x, y, mat, t); },
    glowPx(x, y, rgb) { put(x, y, 'fix', 0, rgb, rgb); },
  };
  return P;
}

function sword(P, hx, hy, t, back) {
  // hilt and guard
  P.cap(hx - 1, hy + 3, hx + 1, hy - 1, 1.3, 1.3, 'glove');
  P.cap(hx - 3, hy - 1, hx + 4, hy - 3, 1.2, 1.2, 'gold');
  // blade: bright core, then flames licking up both edges
  const bx = hx + 2, by = hy - 3, ex = hx + 15, ey = hy - 27;
  const L = Math.hypot(ex - bx, ey - by), ux = (ex - bx) / L, uy = (ey - by) / L, nx = -uy, ny = ux;
  for (let i = 0; i <= L; i++) {
    const w = 1.6 - i / L * .8, x = bx + ux * i, y = by + uy * i;
    for (let j = -2; j <= 2; j++) { if (Math.abs(j) > w + .4) continue; const c = Math.abs(j) < .6 ? FIRE[0] : FIRE[1]; P.glowPx(x + nx * j, y + ny * j, c); }
    // flame wisps on both sides, flickering per frame
    for (const side of [-1, 1]) {
      const h = (Math.sin(i * .9 + t * 2.3 + side) * .5 + .5) * 3.2 * (1 - i / L * .3);
      for (let k = 2; k < 2 + h; k++) { const c = FIRE[Math.min(4, 1 + Math.floor((k - 2) / h * 3))]; P.glowPx(x + nx * side * k - ux * k * .5, y + ny * side * k - uy * k * .5, c); }
    }
  }
  if (!back) P.px(ex, ey - 1, FIRE[0], FIRE[0]);
  return [ex, ey];
}

function eye(P, x, y, w) {
  // big amber anime eye, 8 tall: heavy lash, dark top, orange middle, gold bottom, two catch-lights
  const LASH = [42, 12, 14], D = [92, 22, 20], M = [214, 72, 34], B = [250, 170, 60], W = [255, 252, 240], PUP = [40, 10, 12];
  for (let i = -1; i <= w; i++) P.px(x + i, y, LASH); P.px(x + w, y + 1, LASH); P.px(x - 1, y - 1, LASH);
  for (let j = 1; j <= 6; j++) for (let i = 0; i < w; i++) {
    const c = j <= 1 ? D : j <= 3 ? M : B; P.px(x + i, y + j, c);
  }
  for (let i = 1; i < w - 1; i++) { P.px(x + i, y + 3, PUP); P.px(x + i, y + 4, PUP); }
  P.px(x + 1, y + 2, W); P.px(x + 2, y + 2, W); P.px(x + 1, y + 3, W); P.px(x + 2, y + 3, W); P.px(x + w - 1, y + 5, W);
  for (let i = 0; i < w; i++) P.px(x + i, y + 7, [200, 110, 90]);
}

function horns(P, o) {
  // short thick ram-style horns curling outward and down, gold tips
  P.cap(22, 10 + o, 19, 5 + o, 2.6, 2, 'horn'); P.cap(19, 5 + o, 15, 6 + o, 2, 1.4, 'horn'); P.cap(15, 6 + o, 15, 9 + o, 1.4, 1, 'horn');
  P.cap(40, 10 + o, 43, 5 + o, 2.6, 2, 'horn'); P.cap(43, 5 + o, 47, 6 + o, 2, 1.4, 'horn'); P.cap(47, 6 + o, 47, 9 + o, 1.4, 1, 'horn');
  P.px(15, 9 + o, [232, 176, 72]); P.px(47, 9 + o, [232, 176, 72]);
}

function drawFront(P, f) {
  const walk = f >= 2, ph = walk ? (f - 2) : 0, bob = walk ? (ph % 2) : f;
  const step = walk ? [2, 0, -2, 0][ph] : 0, lift = walk ? [0, 1, 0, 1][ph] : 0, t = f;
  const o = bob; // upper body offset
  // cape flaps behind the hips
  P.poly([[18, 52 + o], [24, 54 + o], [22, 70], [14, 68], [16, 60]], 'cape', -.05);
  P.poly([[40, 52 + o], [46, 54 + o], [51, 66], [45, 70], [42, 62]], 'cape', -.08);
  // back hair mass and hanging locks
  P.ell(31, 24 + o, 17, 16, 'hair', -.18);
  for (const [x, y, r] of [[16, 34, 5], [19, 40, 4.5], [44, 36, 4.5], [41, 41, 4]]) P.ell(x, y + o, r, r * 1.2, 'hair', -.12);
  // far arm
  P.cap(20, 44 + o, 17, 54 + o, 2.6, 2.2, 'glove', -.1);
  // legs: far leg then near leg (boots with gold knee caps)
  const leg = (x, dx, l, far) => {
    P.cap(x, 60, x + dx * .4, 66 - l, 3.2, 3, 'skin', far ? -.12 : 0);
    P.poly([[x - 3.5 + dx * .5, 65 - l], [x + 3.5 + dx * .5, 65 - l], [x + 3.2 + dx, 76 - l], [x + 6 + dx, 77 - l], [x + 6 + dx, 79 - l], [x - 3.5 + dx, 79 - l]], 'boot', far ? -.1 : 0);
    P.ell(x + dx * .5, 66 - l, 3.2, 2.2, 'gold', far ? -.1 : 0);
  };
  leg(26, -step, step < 0 ? lift : 0, true);
  leg(36, step, step > 0 ? lift : 0, false);
  // skirt plates
  P.poly([[21, 55 + o], [43, 55 + o], [46, 63 + o], [18, 63 + o]], 'armor');
  for (let x = 21; x <= 43; x += 6) P.cap(x, 56 + o, x - (x < 32 ? 1.5 : -1.5), 62 + o, 1, 1, 'gold', -.05);
  // torso bodice, gold neckline and belt
  P.poly([[23, 40 + o], [40, 40 + o], [42, 55 + o], [21, 55 + o]], 'armor', .05);
  P.cap(26, 41 + o, 31, 47 + o, .9, .9, 'gold'); P.cap(36, 41 + o, 31, 47 + o, .9, .9, 'gold');
  P.cap(21, 54 + o, 42, 54 + o, 1.4, 1.4, 'gold');
  P.ell(31.5, 54 + o, 2.2, 1.8, 'gold', .1);
  // shoulders
  P.ell(20, 42 + o, 4.5, 3.6, 'armor', -.05); P.ell(43, 42 + o, 5.5, 4.2, 'armor', .05);
  P.cap(39, 40 + o, 47, 44 + o, .8, .8, 'gold');
  // near arm with gauntlet, hand at the hilt
  P.cap(43, 45 + o, 45, 53 + o, 2.6, 2.4, 'skin');
  P.cap(45, 50 + o, 46, 56 + o, 3, 2.8, 'glove');
  P.cap(44, 50 + o, 48, 50 + o, .8, .8, 'gold');
  const tip = sword(P, 46, 56 + o, t, false);
  // neck and face
  P.cap(31, 35 + o, 31, 40 + o, 3, 3, 'skin', -.1);
  P.ell(31.5, 25 + o, 12.5, 12, 'skin', .1);
  // cheeks, mouth
  for (const [x, y] of [[24, 31], [25, 31], [39, 31], [40, 31]]) P.px(x, y + o, [255, 150, 140]);
  P.px(33, 33 + o, [150, 50, 50]); P.px(34, 33 + o, [190, 80, 70]);
  // eyes (near eye wider in 3/4)
  eye(P, 24, 22 + o, 5); eye(P, 34, 22 + o, 6);
  // bangs: spiky strands over the forehead, side locks curling in towards the chin
  P.ell(31, 14 + o, 15, 7, 'hair');
  const spikes = [[17, 12, 19, 26], [21, 11, 22, 21], [25, 11, 26, 19], [29, 11, 30, 20], [33, 11, 34, 18], [37, 11, 39, 19], [41, 12, 44, 24], [45, 14, 46, 27]];
  for (const [x1, y1, x2, y2] of spikes) P.cap(x1, y1 + o, x2, y2 + o, 3, .6, 'hair', .05);
  P.cap(18, 18 + o, 19, 36 + o, 3.4, 1.4, 'hair'); P.cap(19, 36 + o, 22, 39 + o, 1.4, .6, 'hair');
  P.cap(44, 18 + o, 44, 34 + o, 3.2, 1.4, 'hair'); P.cap(44, 34 + o, 41, 37 + o, 1.4, .6, 'hair');
  // crown shine
  for (let x = 24; x < 36; x++) if ((x + f) % 5 !== 0) P.raw(x, 9 + o + (x < 30 ? 0 : 1), 'hair', 4);
  // small curled horns
  horns(P, o);
  return tip;
}

function drawBack(P, f) {
  const walk = f >= 2, ph = walk ? (f - 2) : 0, bob = walk ? (ph % 2) : f;
  const step = walk ? [2, 0, -2, 0][ph] : 0, lift = walk ? [0, 1, 0, 1][ph] : 0, o = bob;
  const tip = sword(P, 47, 56 + o, f, true);
  const leg = (x, dx, l) => { P.cap(x, 60, x + dx * .4, 66 - l, 3.2, 3, 'skin', -.05); P.poly([[x - 3.5, 65 - l], [x + 3.5, 65 - l], [x + 3.5 + dx, 79 - l], [x - 3.5 + dx, 79 - l]], 'boot'); };
  leg(26, step, step > 0 ? lift : 0); leg(36, -step, step < 0 ? lift : 0);
  P.poly([[21, 55 + o], [43, 55 + o], [46, 63 + o], [18, 63 + o]], 'armor', -.05);
  P.poly([[23, 40 + o], [40, 40 + o], [42, 55 + o], [21, 55 + o]], 'armor');
  P.cap(21, 54 + o, 42, 54 + o, 1.4, 1.4, 'gold');
  // cape hangs in the middle at the back
  P.poly([[22, 44 + o], [41, 44 + o], [45, 70], [38, 67], [32, 71], [26, 67], [19, 70]], 'cape');
  P.ell(20, 42 + o, 5, 4, 'armor'); P.ell(43, 42 + o, 5, 4, 'armor');
  P.cap(20, 45 + o, 18, 54 + o, 2.6, 2.4, 'glove'); P.cap(43, 45 + o, 46, 54 + o, 2.6, 2.4, 'glove');
  // hair from behind: full rounded bob with scalloped ends
  P.ell(31, 23 + o, 16.5, 16, 'hair');
  for (let i = 0; i < 6; i++) P.ell(18 + i * 5.2, 37 + o + (i % 2), 3.6, 4.4, 'hair', -.08);
  for (let x = 22; x < 40; x++) if ((x + f) % 4 !== 0) P.raw(x, 11 + o + (Math.abs(x - 31) > 5 ? 1 : 0), 'hair', 4);
  for (const x of [25, 31, 37]) for (let y = 26; y < 38; y++) if ((y + x) % 3) P.raw(x + ((y >> 2) & 1), y + o, 'hair', 1);
  horns(P, o);
  return tip;
}

function finish(C) {
  const N = HW * HH, out = new Array(N).fill(null), glow = new Array(N).fill(null);
  const E = (x, y) => x < 0 || y < 0 || x >= HW || y >= HH || C.mat[y * HW + x] === null;
  for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
    const k = y * HW + x, m = C.mat[k]; if (m === null) continue;
    if (m === 'fix') { out[k] = C.fix[k]; glow[k] = C.glow[k]; continue; }
    let t = C.tone[k];
    if (E(x, y + 1) || E(x + 1, y) || E(x - 1, y) && E(x, y - 1)) t = 0;
    else if (E(x, y - 1) || E(x - 1, y)) t = Math.min(1, t);
    else for (const q of [k + 1, k - 1, k + HW, k - HW]) { const mq = C.mat[q]; if (mq !== null && mq !== m && C.ord[q] > C.ord[k]) { t = Math.max(0, t - 2); break; } }
    out[k] = RAMP[m][t];
  }
  return { out, glow };
}

// direction rows: 0 side-right, 1 front-right, 2 front, 3 front-left, 4 side-left, 5 back-left, 6 back, 7 back-right
const VIEW = [[0, 0], [0, 0], [0, 0], [0, 1], [0, 1], [1, 1], [1, 0], [1, 0]];
export function heroAtlas() {
  const base = mk(HW * HFR, HH * HDIRS), glowC = mk(HW * HFR, HH * HDIRS);
  const bx = base.getContext('2d'), gx = glowC.getContext('2d');
  const bi = bx.createImageData(base.width, base.height), gi = gx.createImageData(glowC.width, glowC.height), B = bi.data, G = gi.data;
  for (let i = 3; i < G.length; i += 4) G[i] = 255;
  const tips = [];
  for (let d = 0; d < HDIRS; d++) { tips[d] = []; const [back, flip] = VIEW[d];
    for (let f = 0; f < HFR; f++) {
      const C = canvasOf(), P = painter(C, !!flip), tp = back ? drawBack(P, f) : drawFront(P, f), { out, glow } = finish(C);
      tips[d][f] = [flip ? HW - 1 - tp[0] : tp[0], tp[1]];
      for (let i = 0; i < HW * HH; i++) { const c = out[i]; if (!c) continue;
        const X = f * HW + (i % HW), Y = d * HH + Math.floor(i / HW), o = (Y * base.width + X) * 4;
        B[o] = c[0]; B[o + 1] = c[1]; B[o + 2] = c[2]; B[o + 3] = 255;
        if (glow[i]) { G[o] = glow[i][0]; G[o + 1] = glow[i][1]; G[o + 2] = glow[i][2]; } }
    } }
  bx.putImageData(bi, 0, 0); gx.putImageData(gi, 0, 0);
  return { base, glow: glowC, tips };
}
