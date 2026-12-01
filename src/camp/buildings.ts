import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';

// Camp buildings, built from voxels around the origin (footprint about 4 × 4 m).
// Every building has three levels (makeshift → built → finished) and takes a style palette,
// so one shape can be tried in timber, stone or forest materials.

export interface Style {
  id: string; name: string;
  wall: number[]; frame: number; wood: number[]; roof: number[]; stone: number[]; cloth: number; metal: number; plant: number[];
}
export const STYLES: Style[] = [
  { id: 'timber', name: '原木', wall: [0xeee4cc, 0xe6dcc2], frame: 0x5a3a22, wood: [0x8a5a34, 0x7a4e2c, 0x96643a], roof: [0xa04a2c, 0x8e3f26, 0xb0573a], stone: [0x8c8a84, 0x7c7a74, 0x9c9a92], cloth: 0xd8a050, metal: 0x4a4e56, plant: [0x5f9a30, 0x447a26] },
  { id: 'stone', name: '石砌', wall: [0xb8b4aa, 0xa8a49a, 0xc4c0b4], frame: 0x4a4a50, wood: [0x6a4a30, 0x5a3e28, 0x74523a], roof: [0x4a5668, 0x3e4858, 0x56627a], stone: [0x7a7870, 0x6a6862, 0x8a887e], cloth: 0x4a7ab8, metal: 0x3a3e46, plant: [0x5f9a30, 0x447a26] },
  { id: 'forest', name: '林居', wall: [0x8a6a44, 0x7e603c, 0x94744a], frame: 0x4a3420, wood: [0x6e5232, 0x5e442a, 0x7a5c38], roof: [0x5e8a34, 0x4e7a2c, 0x6c9a3c], stone: [0x7e8a72, 0x6e7a64, 0x8a9480], cloth: 0xc86a8a, metal: 0x5a5040, plant: [0x6fa83a, 0x4a7a2a] },
];

export interface Built { lights: { x: number; y: number; z: number; color: number; power: number }[]; height: number }
type Col = number | number[] | null;
interface Kit {
  vb: VoxelBuilder; rng: Rng; st: Style; s: number;
  c(col: number | number[]): number;
  fill(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: (x: number, y: number, z: number) => Col, shell?: boolean): void;
  gable(x0: number, x1: number, z0: number, z1: number, y: number, rise: number, eave?: number): void;
  post(x: number, z: number, h: number, col?: number, w?: number): void;
  glow(x: number, y: number, z: number, size: number, col: number, k?: number): void;
  lights: Built['lights'];
}

function kit(vb: VoxelBuilder, rng: Rng, st: Style): Kit {
  const s = 0.25;
  const k: Kit = {
    vb, rng, st, s, lights: [],
    c: col => Array.isArray(col) ? rng.pick(col) : col,
    fill(x0, x1, y0, y1, z0, z1, col, shell = true) {
      for (let x = x0 + s / 2; x < x1; x += s) for (let y = y0 + s / 2; y < y1; y += s) for (let z = z0 + s / 2; z < z1; z += s) {
        if (shell && x > x0 + s && x < x1 - s && z > z0 + s && z < z1 - s && y > y0 + s && y < y1 - s) continue;
        const cc = col(x, y, z); if (cc != null) vb.add(x, y, z, s, k.c(cc));
      }
    },
    /** Gable roof running along x, ridge at z centre. */
    gable(x0, x1, z0, z1, y, rise, eave = 0.25) {
      const zc = (z0 + z1) / 2, half = (z1 - z0) / 2 + eave;
      for (let z = zc - half + s / 2; z < zc + half; z += s) {
        const t = 1 - Math.abs(z - zc) / half, yy = y + t * rise;
        const row = Math.round((z - zc) / s);
        for (let x = x0 - eave + s / 2; x < x1 + eave; x += s)
          vb.add(x, yy, z, s, row % 2 ? st.roof[0] : st.roof[1], { sy: s * 1.3 });
      }
      // gable ends
      for (const x of [x0 + s / 2, x1 - s / 2]) for (let z = z0 + s / 2; z < z1; z += s) {
        const top = y + (1 - Math.abs(z - zc) / half) * rise;
        for (let yy = y + s / 2; yy < top - s * 0.3; yy += s) vb.add(x, yy, z, s, k.c(st.wall));
      }
      // ridge beam
      vb.add((x0 + x1) / 2, y + rise + s * 0.6, zc, s, st.frame, { sx: x1 - x0 + eave * 2 + s });
    },
    post(x, z, h, col = st.frame, w = s) { vb.add(x, h / 2, z, s, col, { sx: w, sy: h, sz: w }); },
    glow(x, y, z, size, col, kk = 2.2) { vb.add(x, y, z, size, col, { glow: kk, jitter: 0.25 }); },
  };
  return k;
}

const flame = (k: Kit, x: number, y: number, z: number, scale = 1) => {
  const s = 0.12 * scale;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = (i % 3) * s * 0.6, h = y + (i / 9) * 0.45 * scale;
    k.glow(x + Math.cos(a) * r, h, z + Math.sin(a) * r, s * (1 - i / 14), i < 4 ? 0xff7a2a : i < 7 ? 0xffb43a : 0xffe08a, 2.6);
  }
  k.lights.push({ x, y: y + 0.4 * scale, z, color: 0xff8a3a, power: 3 * scale });
};
const lantern = (k: Kit, x: number, y: number, z: number) => {
  k.vb.add(x, y + 0.14, z, 0.1, k.st.metal, { sx: 0.2, sz: 0.2, sy: 0.05 });
  k.glow(x, y, z, 0.15, 0xffc46a, 2.4);
  k.lights.push({ x, y, z, color: 0xffb45a, power: 1.2 });
};
const crate = (k: Kit, x: number, y: number, z: number, w = 0.5) => {
  k.vb.add(x, y + w / 2, z, w, k.c(k.st.wood));
  k.vb.add(x, y + w / 2, z, w, k.st.frame, { sx: w + 0.02, sy: 0.06, sz: w + 0.02 });
};
const barrel = (k: Kit, x: number, z: number) => {
  for (let y = 0.1; y < 0.75; y += 0.15) k.vb.add(x, y, z, 0.42 + (y > 0.2 && y < 0.6 ? 0.06 : 0), y === 0.1 || y > 0.6 ? k.st.metal : k.c(k.st.wood), { sy: 0.15 });
};
const fire = (k: Kit, x: number, z: number, r = 0.55) => {
  for (let a = 0; a < 6.28; a += 0.55) k.vb.add(x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r, 0.22, k.c(k.st.stone));
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; k.vb.add(x + Math.cos(a) * 0.18, 0.1, z + Math.sin(a) * 0.18, 0.12, 0x5a3a22, { sx: 0.45, sz: 0.12 }); }
  flame(k, x, 0.15, z);
};

// ------------------------------------------------------------------ the seven buildings
type Maker = (k: Kit, lv: number) => number;

const campfire: Maker = (k, lv) => {
  fire(k, 0, 0, lv >= 3 ? 0.65 : 0.55);
  if (lv >= 2) for (const [x, z, r] of [[0, 1.5, 0], [-1.5, 0, 1.57], [1.3, -0.9, 0.9]] as const) {
    const cx = Math.cos(r), sx = Math.sin(r);
    for (let t = -0.6; t <= 0.6; t += 0.25) k.vb.add(x + cx * t, 0.28, z + sx * t, 0.25, k.c(k.st.wood));
    for (const t of [-0.45, 0.45]) k.vb.add(x + cx * t, 0.1, z + sx * t, 0.2, k.st.frame);
  }
  if (lv >= 3) {
    // tripod and cooking pot, lantern posts
    for (const a of [0, 2.1, 4.2]) for (let y = 0.1; y < 1.3; y += 0.12) k.vb.add(Math.cos(a) * (0.6 - y * 0.42), y, Math.sin(a) * (0.6 - y * 0.42), 0.08, k.st.frame);
    for (let y = 0.55; y < 0.85; y += 0.1) k.vb.add(0, y, 0, 0.1, k.st.metal, { sx: 0.32, sz: 0.32 });
    for (const [x, z] of [[-1.6, 1.4], [1.6, 1.4]]) { k.post(x, z, 1.6); lantern(k, x, 1.5, z + 0.12); }
    for (let a = 0; a < 6.28; a += 0.3) k.vb.add(Math.cos(a) * 2.1, 0.03, Math.sin(a) * 2.1, 0.25, k.c(k.st.stone), { sy: 0.06 });
  }
  return lv >= 3 ? 1.7 : 1;
};

const den: Maker = (k, lv) => {
  const { st } = k;
  if (lv === 1) {
    // lean-to on four posts with a hay bed
    for (const [x, z, h] of [[-1, -0.8, 1.6], [1, -0.8, 1.6], [-1, 0.8, 0.9], [1, 0.8, 0.9]] as const) k.post(x, z, h, k.c(st.wood));
    for (let z = -1.05; z < 1.1; z += 0.25) for (let x = -1.25; x < 1.3; x += 0.25) k.vb.add(x, 1.62 - (z + 0.8) * 0.44, z, 0.25, k.c(st.roof), { sy: 0.1 });
    for (let x = -0.7; x < 0.75; x += 0.2) for (let z = -0.5; z < 0.4; z += 0.2) k.vb.add(x, 0.08 + k.rng.next() * 0.06, z, 0.2, k.rng.next() < 0.5 ? 0xd8b85a : 0xc4a24a, { sy: 0.16 });
    return 1.7;
  }
  const w = lv >= 3 ? 1.75 : 1.25, d = 1.25, h = lv >= 3 ? 1.75 : 1.5;
  k.fill(-w, w, 0, h, -d, d, (x, y, z) => {
    const doorX = lv >= 3 ? [-0.8, 0.8] : [0];
    if (z > d - 0.3 && y < 1.05 && doorX.some(dx => Math.hypot(x - dx, (y - 0.15) * 0.7) < 0.42)) return null;
    if (y < 0.3) return st.stone;
    if (Math.abs(x) > w - 0.3 || y > h - 0.3) return st.frame;
    return st.wall;
  });
  k.gable(-w, w, -d, d, h, 1.0, 0.3);
  // round door frame & paw sign
  for (const dx of lv >= 3 ? [-0.8, 0.8] : [0]) for (let a = 0; a <= Math.PI; a += 0.3) k.vb.add(dx + Math.cos(a) * 0.45, 0.6 + Math.sin(a) * 0.45, d + 0.05, 0.12, st.frame);
  const sign = (x: number) => { k.vb.add(x, h - 0.15, d + 0.15, 0.4, k.c(st.wood), { sz: 0.08, sy: 0.32 }); k.glow(x, h - 0.15, d + 0.2, 0.08, st.cloth, lv >= 3 ? 2 : 1.1); for (const [ox, oy] of [[-0.09, 0.08], [0, 0.11], [0.09, 0.08]]) k.glow(x + ox, h - 0.15 + oy, d + 0.2, 0.05, st.cloth, lv >= 3 ? 2 : 1.1); };
  sign(0);
  // hay bales
  for (const x of [-w - 0.45, w + 0.45]) k.vb.add(x, 0.22, 0.6, 0.45, 0xd8b85a, { sx: 0.5, sz: 0.7 });
  if (lv >= 3) { k.fill(1, 1.5, h, h + 1.6, -0.6, -0.1, () => st.stone, false); lantern(k, -w - 0.1, 1.3, d + 0.2); }
  return h + 1.2;
};

const storage: Maker = (k, lv) => {
  const { st } = k;
  if (lv === 1) {
    crate(k, -0.5, 0, 0); crate(k, 0.05, 0, 0.1); crate(k, -0.25, 0.5, 0.05, 0.42); barrel(k, 0.75, -0.3); barrel(k, 0.7, 0.4);
    // tarp over sticks
    for (const [x, z] of [[-1, -0.7], [1.1, -0.7], [-1, 0.8], [1.1, 0.8]]) k.post(x, z, 1.2, k.c(st.wood), 0.1);
    for (let x = -1.1; x < 1.25; x += 0.25) for (let z = -0.8; z < 0.95; z += 0.25) k.vb.add(x, 1.22 + Math.sin(x * 2) * 0.03 - Math.abs(z) * 0.08, z, 0.25, st.cloth, { sy: 0.05 });
    return 1.4;
  }
  const w = 1.75, d = 1.25, h = 1.75;
  if (lv === 2) {
    for (const [x, z] of [[-w, -d], [w, -d], [-w, d], [w, d], [0, -d], [0, d]]) k.post(x, z, h, k.c(st.wood));
    k.fill(-w, w, 0, 0.12, -d, d, () => st.wood, false);
    k.fill(-w, w, 0, h, -d - 0.25, -d, (x, y) => (y < 0.3 ? st.stone : st.wall));
    k.gable(-w, w, -d, d, h, 0.8, 0.3);
    for (const x of [-1.2, -0.6, 0.6]) crate(k, x, 0.12, -0.6, 0.45);
    crate(k, -0.9, 0.57, -0.6, 0.4); barrel(k, 1.2, 0.5); barrel(k, 1.2, -0.3);
    return h + 1;
  }
  k.fill(-w, w, 0, h + 0.5, -d, d, (x, y, z) => {
    if (z > d - 0.3 && Math.abs(x) < 0.7 && y < 1.6) return null;
    if (y < 0.3) return st.stone;
    if (Math.abs(x) > w - 0.3 || Math.abs(y - 1.1) < 0.1 || y > h + 0.2) return st.frame;
    return st.wall;
  });
  k.gable(-w, w, -d, d, h + 0.5, 1.2, 0.3);
  // big barn doors swung open, with cross braces
  for (const sx of [-1, 1]) { k.vb.add(sx * 1.15, 0.8, d + 0.35, 0.25, k.c(st.wood), { sx: 0.7, sy: 1.6, sz: 0.1 }); k.vb.add(sx * 1.15, 0.8, d + 0.42, 0.25, st.frame, { sx: 0.08, sy: 1.6, sz: 0.06 }); }
  crate(k, -0.3, 0, 0.6, 0.45); barrel(k, 0.3, 0.6);
  for (let y = 0; y < 0.5; y += 0.25) for (let z = 0.4; z < 1.2; z += 0.25) k.vb.add(w + 0.3, y + 0.125, z, 0.25, k.c(st.wood), { sx: 0.9 });
  lantern(k, 0, h + 0.1, d + 0.2);
  return h + 1.8;
};

const forge: Maker = (k, lv) => {
  const { st } = k;
  // furnace
  const fw = lv >= 3 ? 0.75 : 0.5, fh = lv >= 3 ? 1.25 : 0.9;
  k.fill(-0.8 - fw, -0.8 + fw, 0, fh, -fw, fw, (x, y, z) => (z > fw - 0.3 && Math.abs(x + 0.8) < 0.2 && y > 0.25 && y < 0.6 ? null : st.stone));
  k.glow(-0.8, 0.4, fw - 0.2, 0.3, lv >= 3 ? 0x9d7cff : 0xff6a2a, 2.6);
  k.lights.push({ x: -0.8, y: 0.45, z: fw + 0.2, color: lv >= 3 ? 0xa48aff : 0xff6a2a, power: 2.5 });
  // chimney
  k.fill(-1, -0.6, fh, fh + (lv >= 2 ? 1.6 : 0.6), -0.2, 0.2, () => st.stone, false);
  // anvil on a stump
  for (let y = 0.12; y < 0.5; y += 0.25) k.vb.add(0.7, y, 0.2, 0.4, k.c(st.wood), { sy: 0.25 });
  k.vb.add(0.7, 0.58, 0.2, 0.2, st.metal, { sx: 0.55, sy: 0.12, sz: 0.25 }); k.vb.add(0.98, 0.6, 0.2, 0.1, st.metal);
  if (lv >= 2) {
    for (const [x, z] of [[-1.75, -1.25], [1.6, -1.25], [-1.75, 1.25], [1.6, 1.25]]) k.post(x, z, 2.1, k.c(st.wood));
    for (let x = -1.9; x < 1.8; x += 0.25) for (let z = -1.4; z < 1.45; z += 0.25) { if (x > -1.05 && x < -0.55 && Math.abs(z) < 0.25) continue; k.vb.add(x, 2.12 + (z + 1.4) * 0.12, z, 0.25, k.c(st.roof), { sy: 0.1 }); }
    // tool rack
    k.vb.add(1.6, 1.1, 0, 0.1, k.c(st.wood), { sz: 1.6 });
    for (const z of [-0.5, 0, 0.5]) k.vb.add(1.55, 0.85, z, 0.06, st.metal, { sy: 0.5 });
  }
  if (lv >= 3) {
    // bellows and a crystal crucible
    k.vb.add(-0.8, 0.35, -fw - 0.35, 0.3, 0x8a5a34, { sx: 0.6, sz: 0.45 });
    for (let i = 0; i < 5; i++) k.glow(0.2 + (i % 2) * 0.12, 0.15 + i * 0.1, -0.7, 0.1, 0xb49cff, 2);
    lantern(k, 1.6, 1.9, 1.35);
  }
  return lv >= 2 ? 2.6 : 1.6;
};

const tower: Maker = (k, lv) => {
  const { st } = k;
  const H = lv === 1 ? 2.5 : lv === 2 ? 4 : 4.75, r = lv === 1 ? 0.6 : 0.85;
  if (lv >= 3) k.fill(-1, 1, 0, 1.5, -1, 1, (x, y, z) => (z > 0.7 && Math.abs(x) < 0.3 && y < 1.1 ? null : st.stone));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let y = 0.125; y < H; y += 0.25) { const t = 1 - y / H * 0.25; k.vb.add(sx * r * t, y, sz * r * t, 0.2, k.c(st.wood)); }
  }
  // cross braces
  for (let y = 0.6; y < H - 0.3; y += 1.1) for (let t = 0; t < 1; t += 0.12) for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [-1, -1, 1, -1], [1, -1, 1, 1], [-1, -1, -1, 1]])
    k.vb.add((ax + (bx - ax) * t) * r * 0.95, y + t * 0.7, (az + (bz - az) * t) * r * 0.95, 0.1, st.frame);
  // ladder
  for (let y = 0.3; y < H; y += 0.3) k.vb.add(0, y, r + 0.12, 0.08, k.c(st.wood), { sx: 0.45 });
  for (const sx of [-0.25, 0.25]) k.vb.add(sx, H / 2, r + 0.12, 0.08, st.frame, { sy: H });
  // platform
  const pr = r + 0.4;
  k.fill(-pr, pr, H, H + 0.15, -pr, pr, () => st.wood, false);
  if (lv >= 2) {
    for (let a = -pr; a <= pr; a += 0.25) for (const [x, z] of [[a, -pr], [a, pr], [-pr, a], [pr, a]]) k.vb.add(x, H + 0.35, z, 0.1, st.frame, { sy: 0.4 });
    for (const [x, z] of [[-pr, -pr], [pr, -pr], [-pr, pr], [pr, pr]]) k.vb.add(x, H + 0.9, z, 0.15, st.frame, { sy: 1.5 });
    for (let x = -pr - 0.3; x <= pr + 0.3; x += 0.25) for (let z = -pr - 0.3; z <= pr + 0.3; z += 0.25) {
      const t = Math.max(Math.abs(x), Math.abs(z)) / (pr + 0.3); k.vb.add(x, H + 1.65 + (1 - t) * 0.6, z, 0.25, k.c(st.roof), { sy: 0.1 });
    }
  }
  if (lv >= 3) { k.vb.add(0, H + 0.4, 0, 0.3, st.metal, { sy: 0.3 }); flame(k, 0, H + 0.55, 0, 0.9); }
  else if (lv === 2) lantern(k, pr - 0.1, H + 1.3, pr - 0.1);
  // banner
  k.vb.add(pr + 0.05, H - 0.4, 0, 0.1, st.cloth, { sx: 0.05, sy: 0.7, sz: 0.4 });
  return H + (lv >= 2 ? 2.4 : 0.6);
};

const farm: Maker = (k, lv) => {
  const { st } = k;
  const n = lv === 1 ? 2 : 3, half = n * 0.6;
  for (let i = 0; i < n; i++) {
    const z = -half + 0.6 + i * 1.2;
    k.fill(-half, half, 0, 0.18, z - 0.35, z + 0.35, () => [0x6e5236, 0x5e4630], false);
    for (let x = -half + 0.4; x < half; x += lv === 1 ? 0.5 : 0.6) {
      if (lv === 1) { k.vb.add(x, 0.28, z, 0.12, k.c(st.plant), { sy: 0.2 }); continue; }
      for (let a = 0; a < 6.28; a += 0.9) for (let y = 0.3; y < 0.7; y += 0.15) k.vb.add(x + Math.cos(a) * 0.14, y, z + Math.sin(a) * 0.14, 0.14, k.c(st.plant));
      for (let b = 0; b < 3; b++) k.glow(x + Math.cos(b * 2.1) * 0.2, 0.45 + b * 0.08, z + Math.sin(b * 2.1) * 0.2, 0.08, 0xe8344a, 1.1);
    }
  }
  if (lv >= 2) {
    const fr = half + 0.3;
    for (let a = -fr; a <= fr + 0.01; a += 0.5) for (const [x, z] of [[a, -fr], [a, fr], [-fr, a], [fr, a]]) if (!(z === fr && Math.abs(x) < 0.4)) k.vb.add(x, 0.3, z, 0.12, k.c(st.wood), { sy: 0.6 });
    for (const [x0, z0, x1, z1] of [[-fr, -fr, fr, -fr], [-fr, fr, -0.4, fr], [0.4, fr, fr, fr], [-fr, -fr, -fr, fr], [fr, -fr, fr, fr]])
      k.vb.add((x0 + x1) / 2, 0.45, (z0 + z1) / 2, 0.08, st.frame, { sx: Math.abs(x1 - x0) + 0.08, sz: Math.abs(z1 - z0) + 0.08 });
  }
  if (lv >= 3) {
    // scarecrow, water barrel, trellis arch at the gate
    const sx = -half - 0.9; k.post(sx, 0, 1.6, k.c(st.wood), 0.12); k.vb.add(sx, 1.2, 0, 0.12, k.c(st.wood), { sx: 0.9 });
    k.vb.add(sx, 1.05, 0, 0.3, st.cloth, { sx: 0.4, sy: 0.5 }); k.vb.add(sx, 1.55, 0, 0.26, 0xe8d8a0); k.vb.add(sx, 1.72, 0, 0.12, 0x8a6a3a, { sx: 0.5, sz: 0.5, sy: 0.06 });
    barrel(k, half + 0.9, -0.6);
    const fr = half + 0.3;
    for (const x of [-0.45, 0.45]) k.vb.add(x, 0.8, fr, 0.1, k.c(st.wood), { sy: 1.6 });
    for (let a = 0; a <= Math.PI; a += 0.25) { k.vb.add(Math.cos(a) * 0.45, 1.6 + Math.sin(a) * 0.25, fr, 0.1, k.c(st.wood)); k.vb.add(Math.cos(a) * 0.45, 1.62 + Math.sin(a) * 0.28, fr + 0.05, 0.12, k.c(st.plant)); }
  }
  return lv >= 3 ? 2 : 1;
};

const wall: Maker = (k, lv) => {
  const { st } = k, L = 2;
  if (lv === 1) {
    for (let x = -L; x <= L; x += 0.35) { const h = 1.1 + Math.sin(x * 7) * 0.15; k.vb.add(x, h / 2, 0, 0.18, k.c(st.wood), { sy: h }); k.vb.add(x, h + 0.08, 0, 0.1, st.frame); }
    k.vb.add(0, 0.7, 0.12, 0.08, st.frame, { sx: L * 2 + 0.2 });
    return 1.4;
  }
  if (lv === 2) {
    for (let x = -L; x <= L; x += 0.26) { const h = 2 + (Math.round(x / 0.26) % 2) * 0.15; k.vb.add(x, h / 2, 0, 0.26, k.c(st.wood), { sy: h }); k.vb.add(x, h + 0.1, 0, 0.14, k.c(st.wood)); }
    k.fill(-L, L, 1.2, 1.32, -0.75, -0.13, () => st.wood, false);
    for (let x = -L + 0.2; x < L; x += 0.9) k.vb.add(x, 0.6, -0.55, 0.12, st.frame, { sy: 1.2 });
    for (const x of [-0.8, 0.8]) k.vb.add(x, 1.1, 0.16, 0.08, st.frame, { sx: 0.12, sy: 1.8, sz: 0.06 });
    return 2.4;
  }
  k.fill(-L, L, 0, 2, -0.5, 0.5, (x, y) => (y < 0.25 ? st.stone : st.stone));
  for (let x = -L + 0.125; x < L; x += 0.5) k.vb.add(x, 2.15, 0.375, 0.25, k.c(st.stone), { sy: 0.3 });
  k.fill(-L, L, 2, 2.06, -0.5, 0.25, () => st.wood, false);
  // banner and torches
  k.vb.add(0, 1.3, 0.56, 0.1, st.cloth, { sx: 0.7, sy: 1.2, sz: 0.04 });
  k.glow(0, 1.45, 0.6, 0.18, 0xffe08a, 1.4);
  for (const x of [-1.3, 1.3]) { k.vb.add(x, 1.4, 0.6, 0.1, st.metal, { sy: 0.3 }); flame(k, x, 1.5, 0.62, 0.45); }
  return 2.6;
};

export interface BuildingDef { id: string; name: string; desc: string; levels: [string, string, string]; make: Maker }
export const BUILDINGS: BuildingDef[] = [
  { id: 'campfire', name: '營火', desc: '營地的核心。在這裡結束一天、存檔，旁邊的契獸會回復體力。', levels: ['石圈火堆', '圍坐營火', '炊事營火'], make: campfire },
  { id: 'den', name: '契獸小屋', desc: '讓契獸住下來。等級越高，能帶著的隊伍和留守的契獸越多。', levels: ['草棚', '小木屋', '雙門獸舍'], make: den },
  { id: 'storage', name: '倉庫', desc: '存放木材、石材和漿果，擴充背包上限。', levels: ['堆貨篷', '開放貨棚', '穀倉'], make: storage },
  { id: 'forge', name: '鍛造爐', desc: '用晶石打造契約道具與裝備。三級會冒出晶石紫火。', levels: ['簡易爐', '鍛造棚', '晶石熔爐'], make: forge },
  { id: 'tower', name: '瞭望塔', desc: '擴大小地圖的視野，夜晚提早發現來襲的契獸。', levels: ['木架台', '瞭望塔', '烽火塔'], make: tower },
  { id: 'farm', name: '漿果田', desc: '每天早上收成漿果，締約和料理都用得到。', levels: ['小菜圃', '圍籬果田', '大農園'], make: farm },
  { id: 'wall', name: '圍牆', desc: '擋住夜晚來襲的野生契獸。', levels: ['木樁', '木柵與走道', '石牆'], make: wall },
];

export function buildInto(vb: VoxelBuilder, b: BuildingDef, lv: number, style: Style, seed = 7): Built {
  const k = kit(vb, new Rng(seed), style);
  const height = b.make(k, lv);
  return { lights: k.lights, height };
}
