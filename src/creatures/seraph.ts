// High-rarity humanoid test: 焰翼天使 (a legendary-rarity beast in human form), drawn in code.
// The design is described once in resolution-free coordinates (0..1 across, 0..1 down) and then
// rasterised at any pixel density, so we can compare how much detail survives at 32, 48 and 64 px.

type RGB = string;
interface Shape { hit: (u: number, v: number) => boolean; c: RGB | ((u: number, v: number) => RGB); glow?: boolean }

const C = {
  hairD: '#9c3c5c', hair: '#e07c8c', hairL: '#f8aab0', hairH: '#ffd6d0',
  sk: '#ffe2cc', skS: '#f0b49a', blush: '#ff9a9a', eye: '#a8202a', eyeD: '#4a0c14', eyeL: '#ff8a5a', lash: '#3a0c14',
  gold: '#f0b848', goldL: '#ffe08a', goldD: '#a8681e', white: '#fff6ec', whiteS: '#d8ccd8', red: '#c82a2a', redD: '#7a1418',
  wingW: '#ffffff', wingWS: '#cfd4e8', wingG: '#ffc860', wingR: '#e8582a', wingRD: '#a02818',
  blade: '#fff4c8', fire1: '#ffd040', fire2: '#ff7a20', fire3: '#d02810', steel: '#c8c0b8', outline: '#2a0c14',
};

const ell = (cx: number, cy: number, rx: number, ry: number, a = 0) => (u: number, v: number) => {
  const dx = u - cx, dy = v - cy, cs = Math.cos(a), sn = Math.sin(a);
  const x = dx * cs + dy * sn, y = -dx * sn + dy * cs;
  return (x / rx) ** 2 + (y / ry) ** 2 <= 1;
};
const poly = (pts: [number, number][]) => (u: number, v: number) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const seg = (ax: number, ay: number, bx: number, by: number, w: number) => (u: number, v: number) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(u - (ax + dx * t), v - (ay + dy * t)) <= w;
};
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

function design(frame: number): Shape[] {
  const S: Shape[] = [], add = (hit: Shape['hit'], c: Shape['c'], glow = false) => S.push({ hit, c, glow });
  const flap = Math.sin(frame / 6 * Math.PI * 2) * 0.03;
  // ---- wings (behind everything): left one burns red-gold, right one is white with gold tips
  for (const side of [-1, 1]) {
    const red = side < 0, bx = 0.5 + side * 0.1, by = 0.44;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 7; i++) {
      const k = i / 6, th = (68 - k * 95) * Math.PI / 180 + flap;    // fan from up-and-out to out-and-down
      const dx = side * Math.cos(th), dy = -Math.sin(th);
      const dist = 0.13 + (2 - row) * 0.075 - Math.abs(k - 0.35) * 0.05, len = 0.06 + (2 - row) * 0.035;
      const col = red ? (row === 0 ? C.wingRD : row === 1 ? C.wingR : C.wingG) : (row === 0 ? C.wingG : row === 1 ? C.wingWS : C.wingW);
      add(ell(bx + dx * dist, by + dy * dist, len, 0.026 - row * 0.002, Math.atan2(dy, dx)), col, red && row < 2);
    }
    add(ell(bx + side * 0.06, by - 0.05, 0.09, 0.07), red ? C.wingG : C.wingW); // wing root
  }
  // ---- long hair, back layer
  add(poly([[0.28, 0.32], [0.74, 0.3], [0.8, 0.55], [0.76, 0.78], [0.66, 0.74], [0.6, 0.6], [0.42, 0.6], [0.34, 0.76], [0.22, 0.78], [0.2, 0.55]]), (u, v) => v > 0.62 ? C.hairD : C.hair);
  add(poly([[0.22, 0.6], [0.3, 0.6], [0.3, 0.74], [0.24, 0.79]]), C.hairL);
  // ---- legs and boots
  for (const lx of [0.44, 0.55]) {
    add(poly([[lx, 0.74], [lx + 0.045, 0.74], [lx + 0.04, 0.88], [lx + 0.005, 0.88]]), C.sk);
    add(poly([[lx - 0.005, 0.85], [lx + 0.05, 0.85], [lx + 0.055, 0.95], [lx - 0.015, 0.95]]), (u, v) => v < 0.87 ? C.goldL : C.gold);
  }
  // ---- skirt: white cloth with a gold hem and red ribbons
  add(poly([[0.4, 0.62], [0.6, 0.62], [0.68, 0.79], [0.32, 0.79]]), (u, v) => v > 0.765 ? C.gold : u < 0.45 ? C.whiteS : C.white);
  add(seg(0.43, 0.66, 0.37, 0.84, 0.012), C.red);
  add(seg(0.58, 0.66, 0.64, 0.84, 0.012), C.redD);
  // ---- gold breastplate and pauldrons
  add(ell(0.5, 0.57, 0.11, 0.075), (u, v) => v < 0.55 ? C.goldL : u > 0.55 ? C.goldD : C.gold);
  add(ell(0.5, 0.56, 0.025, 0.02), C.fire2, true);
  add(ell(0.38, 0.51, 0.05, 0.035), C.gold);
  add(ell(0.62, 0.51, 0.05, 0.035), C.goldD);
  // ---- arms: the far one rests on the hip, the near one grips the sword low on the left
  add(seg(0.63, 0.53, 0.66, 0.63, 0.022), C.sk);
  add(seg(0.37, 0.53, 0.31, 0.64, 0.024), C.sk);
  add(ell(0.31, 0.655, 0.03, 0.025), C.goldD);
  // ---- flaming greatsword, hilt at the hand, blade sweeping down-left
  add(seg(0.33, 0.62, 0.27, 0.69, 0.012), C.goldD);                // grip
  add(seg(0.25, 0.64, 0.36, 0.71, 0.014), C.gold);                 // cross-guard
  add((u, v) => seg(0.29, 0.68, 0.04, 0.97, 0.045)(u, v) && hash(Math.floor(u * 60), Math.floor(v * 60) + frame) > 0.25, (u, v) => hash(u * 9 + frame, v * 7) > 0.5 ? C.fire2 : C.fire3, true);
  add(seg(0.29, 0.68, 0.05, 0.96, 0.024), C.fire1, true);
  add(seg(0.29, 0.68, 0.07, 0.94, 0.01), C.blade, true);
  // ---- head: hair mass, face, fringe, eyes
  add(ell(0.5, 0.27, 0.22, 0.2), C.hair);
  add(ell(0.51, 0.32, 0.155, 0.13), C.sk);
  add(ell(0.44, 0.36, 0.05, 0.05), (u, v) => C.skS);
  add(ell(0.5, 0.33, 0.15, 0.12), C.sk);
  // fringe: a row of pointed locks
  for (const [x, w, d] of [[0.37, 0.05, 0.08], [0.45, 0.05, 0.065], [0.53, 0.045, 0.06], [0.61, 0.05, 0.075], [0.67, 0.035, 0.1]] as [number, number, number][])
    add(poly([[x - w, 0.2], [x + w, 0.2], [x + w * 0.2, 0.22 + d]]), C.hair);
  add(poly([[0.3, 0.2], [0.72, 0.2], [0.7, 0.25], [0.32, 0.25]]), C.hair);
  add(ell(0.47, 0.16, 0.09, 0.02, -0.3), C.hairH);                // shine
  add(poly([[0.29, 0.24], [0.35, 0.24], [0.34, 0.5], [0.28, 0.52]]), C.hairL); // side lock (near)
  add(poly([[0.67, 0.24], [0.72, 0.24], [0.74, 0.48], [0.68, 0.46]]), C.hair);  // side lock (far)
  add(poly([[0.5, 0.08], [0.55, 0.0], [0.56, 0.09]]), C.hair);                  // ahoge
  add(ell(0.66, 0.17, 0.03, 0.025), C.gold);                                     // hair ornament
  add(ell(0.66, 0.17, 0.012, 0.01), C.fire2, true);
  // eyes: big, mirrored, highlight on the same side for both
  for (const ex of [0.45, 0.58]) {
    add(ell(ex, 0.335, 0.032, 0.042), C.eyeD);
    add(ell(ex, 0.345, 0.026, 0.032), C.eye);
    add(ell(ex, 0.365, 0.016, 0.014), C.eyeL);
    add(ell(ex - 0.01, 0.322, 0.011, 0.011), '#ffffff');
    add(poly([[ex - 0.04, 0.29], [ex + 0.04, 0.29], [ex + 0.035, 0.302], [ex - 0.035, 0.302]]), C.lash);
  }
  add(ell(0.415, 0.39, 0.02, 0.01), C.blush); add(ell(0.615, 0.39, 0.02, 0.01), C.blush);
  add(ell(0.515, 0.405, 0.012, 0.006), C.redD);
  // ---- embers
  for (let i = 0; i < 14; i++) {
    const a = hash(i, 3), b = hash(i, 7), rise = ((frame / 6 + b) % 1) * 0.15;
    const u = 0.05 + a * 0.3, v = 0.55 + b * 0.4 - rise;
    add(ell(u, v, 0.012, 0.012), i % 3 ? C.fire2 : C.fire1, true);
  }
  return S;
}

/** Rasterise the design at W×H pixels (with a 1 px dark outline). */
export function drawSeraph(W: number, H: number, frame = 0) {
  const shapes = design(frame), P: (string | null)[][] = [], G: boolean[][] = [];
  for (let y = 0; y < H; y++) {
    P.push([]); G.push([]);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H;
      let col: string | null = null, glow = false;
      for (const s of shapes) if (s.hit(u, v)) { col = typeof s.c === 'string' ? s.c : s.c(u, v); glow = !!s.glow; }
      P[y].push(col); G[y].push(glow);
    }
  }
  const out: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!P[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => P[y + dy]?.[x + dx])) out.push([x, y]);
  for (const [x, y] of out) P[y][x] = C.outline;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (P[y][x]) { g.fillStyle = P[y][x]!; g.fillRect(x, y, 1, 1); }
  return c;
}

/** Dev page (#sprite): the same design at three densities, enlarged with hard pixels. */
export function startSpriteLab(root: HTMLElement) {
  root.innerHTML = '';
  const wrap = Object.assign(document.createElement('div'), { className: 'lab' });
  wrap.innerHTML = '<h2>焰翼天使（傳說・人型）像素密度比較</h2><p>同一份設計，用三種解析度點陣化。主角目前是 32×40。</p>';
  const row = document.createElement('div'); row.className = 'row';
  for (const [w, h] of [[32, 40], [48, 60], [64, 80], [96, 120]]) {
    const box = document.createElement('div'); box.className = 'cell';
    const c = drawSeraph(w, h), big = document.createElement('canvas'); big.width = 240; big.height = 300;
    const g = big.getContext('2d')!; g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, 240, 300);
    box.append(big, Object.assign(document.createElement('div'), { textContent: `${w}×${h}` }));
    row.appendChild(box);
  }
  wrap.appendChild(row); root.appendChild(wrap);
}
