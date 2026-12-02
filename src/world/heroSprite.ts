// @ts-nocheck
/**
 * Art direction: the protagonist (火花劍士) drawn the same way as the pixel beasts — SDF shapes ray-marched
 * into 5-tone ramps with selective outlines and a pixel face — at the beasts' density (64x80 px, ~0.023 m/px),
 * baked into an 8-direction atlas: frames 0-1 idle, 2-5 walk.
 */
import { ramp, bayer, vnoise, sdEll, sdRC, smin, cam, dot, mk } from '../creatures/pixelBeast';

export const HW = 64, HH = 80, HOX = 32, HOY = 77, HDIRS = 8, HFR = 6;
const HPAL = { 0: 0xf6c4a8, 1: 0xc8301f, 2: 0x5a1c26, 3: 0xe8b048, 4: 0x2c1420, 5: 0x5e3a2a, 6: 0x3a2224, 7: 0xffc040 };
const FIXC = { 16: [110, 10, 18], 10: [58, 10, 12], 11: [226, 44, 40], 12: [255, 252, 240], 13: [255, 150, 96], 14: [255, 154, 144], 15: [150, 50, 44] };

function pose(f) {
  const walk = f >= 2, ph = walk ? (f - 2) / 4 * Math.PI * 2 : 0, br = walk ? Math.abs(Math.sin(ph)) : f;
  const leg = s => { if (!walk) return [0, 3]; const a = ph + (s > 0 ? 0 : Math.PI); return [Math.sin(a) * 5, 3 + Math.max(0, Math.cos(a)) * 3]; };
  const arm = s => walk ? Math.sin(ph + (s > 0 ? Math.PI : 0)) * 3 : 0;
  return { br, legs: [-1, 1].map(s => [s, ...leg(s)]), arms: [-1, 1].map(s => [s, arm(s)]), cape: walk ? Math.sin(ph) * 1.5 - 2 : br * .5 };
}
let MAT = 0;
function heroMap(x, y, z, P) {
  let best = 1e9, m = 0, d = 1e9;
  const u = (v, mm) => { if (v < best) { best = v; m = mm; } };
  const by = -P.br;
  // legs + boots
  for (const [s, fx, fy] of P.legs) { const v = sdRC(x, y, z, [0, 19, s * 4], [fx, fy, s * 4], 3.4, 3); u(v, y < 10 + (fy - 3) ? 5 : 0); d = Math.min(d, v); }
  // skirt, torso, belt
  const sk = sdEll(x, y - (21 + by), z, 10.5, 5.5, 11); u(sk, 2); d = smin(d, sk, 2);
  const to = sdEll(x, y - (31 + by), z, 8, 10, 8.5); u(to, y > 25.5 + by && y < 27.5 + by ? 3 : 2); d = smin(d, to, 3);
  // cape behind the shoulders
  const ca = sdEll(x + 6.5 - P.cape * .3, y - (30 + by), z, 2.4, 13, 10.5); u(ca, 4); d = Math.min(d, ca);
  // arms (near arm holds the sword forward)
  for (const [s, sw] of P.arms) { const hand = s > 0 ? [6, 27 + by, 10] : [sw, 25 + by, -10]; const v = sdRC(x, y, z, [0, 37 + by, s * 8.5], hand, 3, 2.4); u(v, (s > 0 ? x > 4 : y < 28 + by) ? 0 : 2); d = smin(d, v, 1.5); }
  // head
  const hy = 51 + by;
  const he = sdEll(x - 2.5, y - hy, z, 13.5, 13, 13.5); u(he, 0); d = smin(d, he, 2);
  // hair: big mass with the face carved out, spiky bangs, side locks, long back hair
  let ha = sdEll(x + 4, y - (hy + 3.5), z, 14, 13.5, 15);
  ha = Math.max(ha, -sdEll(x - 9, y - (hy - 3.5), z, 10.5, 11, 11.5));
  if (ha < 2) ha += (vnoise(x * .35, y * .35, z * .35) - .5) * 1.6;
  u(ha, 1); d = Math.min(d, ha);
  for (const bz of [-7, 0, 7]) { const v = sdRC(x, y, z, [7, hy + 13, bz], [14.5, hy + 5 - Math.abs(bz) * .2, bz * 1.1], 4, 1); u(v, 1); d = smin(d, v, 1.5); }
  for (const s of [-1, 1]) { const v = sdRC(x, y, z, [-1.5, hy + 5, s * 12.5], [-2.5, hy - 13, s * 12], 3.4, 1.8); u(v, 1); d = smin(d, v, 1.5); }
  const bk = sdRC(x, y, z, [-6, hy, 0], [-9, hy - 20, 0], 11, 6); u(bk, 1); d = smin(d, bk, 3);
  // horns
  for (const s of [-1, 1]) { const v = sdRC(x, y, z, [-1, hy + 12, s * 7], [-3, hy + 21, s * 8.5], 2.4, .5); u(v, 6); d = Math.min(d, v); }
  // flaming sword
  const sw = sdRC(x, y, z, [7, 28 + by, 12], [20, 46 + by, 12], 1.6, 1.1); u(sw, 7); d = Math.min(d, sw);
  MAT = m; return d;
}

export function renderHero(yaw, f) {
  const P = pose(f), { v, r, u } = cam(yaw);
  const L = [0, 1, 2].map(i => -.55 * r[i] + .75 * u[i] + .5 * v[i]), ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
  const N = HW * HH, mat = new Int8Array(N).fill(-1), tone = new Int8Array(N), dep = new Float32Array(N).fill(1e9);
  const C = [0, 40, 0], R = 44;
  for (let py = 0; py < HH; py++) for (let px = 0; px < HW; px++) {
    const sx = px + .5 - HOX, sy = HOY - (py + .5);
    const ox = r[0] * sx + u[0] * sy + v[0] * 60, oy = r[1] * sx + u[1] * sy + v[1] * 60, oz = r[2] * sx + u[2] * sy + v[2] * 60;
    // bounding sphere: skip rays that miss the figure
    const qx = ox - C[0], qy = oy - C[1], qz = oz - C[2], b = -(qx * v[0] + qy * v[1] + qz * v[2]), cc = qx * qx + qy * qy + qz * qz - R * R, disc = b * b - cc;
    if (disc < 0) continue;
    let t = Math.max(0, -b - Math.sqrt(disc)), tmax = -b + Math.sqrt(disc), hit = false;
    for (let i = 0; i < 80; i++) { const d = heroMap(ox - v[0] * t, oy - v[1] * t, oz - v[2] * t, P); if (d < .05) { hit = true; break; } t += Math.max(d * .85, .03); if (t > tmax) break; }
    if (!hit) continue;
    const x = ox - v[0] * t, y = oy - v[1] * t, z = oz - v[2] * t; heroMap(x, y, z, P); const m = MAT, e = .3;
    let nx = heroMap(x + e, y, z, P) - heroMap(x - e, y, z, P), ny = heroMap(x, y + e, z, P) - heroMap(x, y - e, z, P), nz = heroMap(x, y, z + e, P) - heroMap(x, y, z - e, P);
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const lam = nx * L[0] + ny * L[1] + nz * L[2];
    const ao = .6 + .4 * Math.min(1, Math.max(0, heroMap(x + nx * 3, y + ny * 3, z + nz * 3, P) / 3));
    const s = (lam * .5 + .5) * ao + (y - 40) * .003 + bayer(px, py) * .035;
    const k = py * HW + px; mat[k] = m; dep[k] = t;
    tone[k] = m === 0 ? Math.min(3, s < .4 ? 1 : s < .62 ? 2 : 3) : m === 7 ? 4 - (((Math.floor((y - 28) / 5) % 3) + 3) % 3) : s < .36 ? 0 : s < .5 ? 1 : s < .68 ? 2 : s < .84 ? 3 : 4;
  }
  const out = tone.slice();
  const E = (x, y) => x < 0 || y < 0 || x >= HW || y >= HH || mat[y * HW + x] < 0;
  for (let py = 0; py < HH; py++) for (let px = 0; px < HW; px++) {
    const k = py * HW + px; if (mat[k] < 0 || mat[k] === 7) continue;
    if (E(px, py + 1) || E(px + 1, py)) out[k] = 0;
    else if (E(px, py - 1) || E(px - 1, py)) out[k] = Math.min(1, tone[k]);
    else for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (py + dy) * HW + px + dx; if (dep[q] < dep[k] - 3) { out[k] = Math.max(0, tone[k] - 2); break; } }
  }
  // anime pixel face: lash line, red iris, white catch-light, warm lower iris, blush, mouth
  const proj = p => [Math.floor(dot(p, r) + HOX), Math.floor(HOY - dot(p, u)), 60 - dot(p, v)];
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < HW && y < HH && mat[y * HW + x] >= 0) mat[y * HW + x] = c; };
  const hy = 51 - P.br;
  for (const s of [-1, 1]) {
    const n = [.86, -.16, s * .5], p = [2.5 + 13.5 * n[0], hy + 13 * n[1], 13.5 * n[2]], f = dot(n, v); if (f < .15) continue;
    const [ex, ey, et] = proj(p), k = ey * HW + ex; if (ex < 0 || ey < 0 || ex >= HW || ey >= HH || mat[k] < 0 || et - dep[k] > 7 || dep[k] - et > 5) continue; // anime rule: eyes may show through bangs/locks
    const w = f > .7 ? 4 : f > .33 ? 3 : 2;
    // big anime eye: lash, dark top of iris, red, warm bottom, two catch-lights
    for (let i = -1; i <= w; i++) set(ex + i, ey - 4, 10);
    for (let i = 0; i < w; i++) { set(ex + i, ey - 3, 16); set(ex + i, ey - 2, 16); set(ex + i, ey - 1, 11); set(ex + i, ey, 11); set(ex + i, ey + 1, 13); }
    set(ex, ey - 3, 12); set(ex, ey - 2, 12); if (w >= 3) set(ex + 1, ey - 3, 12); if (w >= 3) set(ex + w - 1, ey, 12);
    const outward = dot(p, r) > dot([2.5, hy, 0], r) ? w : -1; set(ex + outward, ey + 2, 14);
  }
  const mp = [15.5, hy - 6.5, 0], mq = proj(mp); if (dot([1, 0, 0], v) > -.1) set(mq[0], mq[1], 15);
  const tip = proj([20, 46 - P.br, 12]);
  return { mat, tone: out, tip: [tip[0], tip[1]] };
}

export function heroAtlas() {
  const R = {}; for (const k in HPAL) R[k] = ramp(HPAL[k]);
  const base = mk(HW * HFR, HH * HDIRS), glow = mk(HW * HFR, HH * HDIRS), bx = base.getContext('2d'), gx = glow.getContext('2d');
  gx.fillStyle = '#000'; gx.fillRect(0, 0, glow.width, glow.height);
  const bi = bx.createImageData(base.width, base.height), gi = gx.getImageData(0, 0, glow.width, glow.height), B = bi.data, G = gi.data;
  const tips = [];
  for (let d = 0; d < HDIRS; d++) { tips[d] = []; for (let f = 0; f < HFR; f++) {
    const g = renderHero(d * Math.PI / 4, f); tips[d][f] = g.tip;
    for (let i = 0; i < HW * HH; i++) { const m = g.mat[i]; if (m < 0) continue; const col = m >= 10 ? FIXC[m] : R[m][g.tone[i]];
      const X = f * HW + (i % HW), Y = d * HH + Math.floor(i / HW), o = (Y * base.width + X) * 4;
      B[o] = col[0]; B[o + 1] = col[1]; B[o + 2] = col[2]; B[o + 3] = 255;
      if (m === 7) { G[o] = col[0]; G[o + 1] = col[1]; G[o + 2] = col[2]; } }
  } }
  bx.putImageData(bi, 0, 0); gx.putImageData(gi, 0, 0);
  return { base, glow, tips };
}
