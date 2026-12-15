import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';

// Camp buildings, built from voxels around the origin (footprint about 4 × 4 m).
// Every building has three levels (makeshift → built → finished) and takes a style palette,
// so one shape can be tried in timber, stone or forest materials.

export type Kind = 'fairy' | 'crystal' | 'mushroom';
export interface Style {
  id: Kind; name: string; blurb: string;
  wall: number[]; frame: number; wood: number[]; roof: number[]; stone: number[]; cloth: number; metal: number; plant: number[]; glow: number;
}
// Styles change the shapes, not only the colours: roofs, posts, wall outline and the decorations around each building.
export const STYLES: Style[] = [
  { id: 'fairy', name: '童話木屋', blurb: '陡峭歪斜的尖屋頂、捲起的屋簷、扭曲的木柱、窗台花箱和掛燈。',
    wall: [0xf2e6c8, 0xeadcbc], frame: 0x5a3a22, wood: [0x8a5a34, 0x7a4e2c, 0x96643a], roof: [0x4e6a90, 0x445e82, 0x5a769a], stone: [0x8c8a84, 0x7c7a74, 0x9c9a92], cloth: 0xd8604a, metal: 0x4a4e56, plant: [0x5f9a30, 0x447a26], glow: 0xffc46a },
  { id: 'crystal', name: '晶石遺跡', blurb: '石砌尖塔屋頂、粗石柱、牆上發光符文帶，屋頂上漂浮著晶石。',
    wall: [0xd6d2c6, 0xc8c4b8, 0xe0dcd0], frame: 0x6a6a74, wood: [0x6a4a30, 0x5a3e28], roof: [0x8a8aa0, 0x7a7a92, 0x9a9ab0], stone: [0xa8a49a, 0x98948a, 0xb4b0a6], cloth: 0x5a7ad8, metal: 0x3a3e46, plant: [0x5f9a30, 0x447a26], glow: 0x8ae8ff },
  { id: 'mushroom', name: '菇菇村', blurb: '圓滾滾的牆、巨大蘑菇傘屋頂、菇柄當柱子，地上長著會發光的小蘑菇。',
    wall: [0xf0e2c0, 0xe8d8b2], frame: 0x8a6a4a, wood: [0x9a7a50, 0x8a6a44], roof: [0xb4584a, 0xa44e42, 0xc06252], stone: [0x9a9080, 0x8a8070], cloth: 0x7ac4a0, metal: 0x5a5040, plant: [0x6fa83a, 0x4a7a2a], glow: 0x7af0c8 },
];

export interface Built { lights: { x: number; y: number; z: number; color: number; power: number }[]; height: number }
type Col = number | number[] | null;
interface Kit {
  vb: VoxelBuilder; rng: Rng; st: Style; s: number; kind: Kind;
  c(col: number | number[]): number;
  fill(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: (x: number, y: number, z: number) => Col, shell?: boolean): void;
  /** House walls: rounded for mushrooms, rune band for crystal, timber frame for fairy. */
  walls(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: (x: number, y: number, z: number) => Col): void;
  gable(x0: number, x1: number, z0: number, z1: number, y: number, rise: number, eave?: number): void;
  canopy(x0: number, x1: number, z0: number, z1: number, y: number, slope: number, hole?: (x: number, z: number) => boolean): void;
  peak(cx: number, cz: number, r: number, y: number, h: number): void;
  post(x: number, z: number, h: number, col?: number, w?: number): void;
  glow(x: number, y: number, z: number, size: number, col: number, k?: number): void;
  decor(r: number, top: number): void;
  lights: Built['lights'];
}

function kit(vb: VoxelBuilder, rng: Rng, st: Style): Kit {
  const s = 0.125, kind = st.id;
  const roofC = (row: number) => (row % 2 ? st.roof[0] : st.roof[1]);
  const spot = (x: number, z: number) => kind === 'mushroom' && Math.sin(x * 5.3 + z * 2.1) * Math.sin(z * 4.7 - x * 1.3) > 0.55;
  const crystalShard = (x: number, y: number, z: number, h: number, tilt = 0) => {
    for (let t = 0; t < h; t += 0.1) { const w = 0.16 * (1 - t / h * 0.8); k.glow(x + tilt * t, y + t, z, w, t > h * 0.6 ? 0xe8faff : st.glow, 2); }
  };
  const k: Kit = {
    vb, rng, st, s, kind, lights: [],
    c: col => Array.isArray(col) ? rng.pick(col) : col,
    fill(x0, x1, y0, y1, z0, z1, col, shell = true) {
      for (let x = x0 + s / 2; x < x1; x += s) for (let y = y0 + s / 2; y < y1; y += s) for (let z = z0 + s / 2; z < z1; z += s) {
        if (shell && x > x0 + s && x < x1 - s && z > z0 + s && z < z1 - s && y > y0 + s && y < y1 - s) continue;
        const cc = col(x, y, z); if (cc != null) vb.add(x, y, z, s, k.c(cc));
      }
    },
    walls(x0, x1, y0, y1, z0, z1, col) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
      for (let x = x0 + s / 2; x < x1; x += s) for (let y = y0 + s / 2; y < y1; y += s) for (let z = z0 + s / 2; z < z1; z += s) {
        const nx = (x - cx) / hx, nz = (z - cz) / hz;
        if (kind === 'mushroom') {
          // rounded, slightly bulging walls
          const bulge = 1 + Math.sin((y - y0) / (y1 - y0) * Math.PI) * 0.08, e = Math.abs(nx / bulge) ** 2.6 + Math.abs(nz / bulge) ** 2.6;
          const inner = Math.abs(nx / bulge * hx / (hx - s * 1.1)) ** 2.6 + Math.abs(nz / bulge * hz / (hz - s * 1.1)) ** 2.6;
          if (e > 1 || (inner < 1 && y > y0 + s)) continue;
        } else if (x > x0 + s && x < x1 - s && z > z0 + s && z < z1 - s && y > y0 + s) continue;
        let cc = col(x, y, z); if (cc == null) continue;
        if (kind === 'crystal' && Math.abs(y - (y0 + (y1 - y0) * 0.86)) < s * 0.5 && (Math.round(x / s) + Math.round(z / s)) % 3 !== 0) { k.glow(x, y, z, s, st.glow, 1.6); continue; }
        if (kind === 'crystal' && Math.abs(nx) > 0.82 && Math.abs(nz) > 0.7) cc = st.stone;
        vb.add(x, y, z, s, k.c(cc));
      }
      if (kind === 'crystal') for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { k.post(px, pz, y1 + 0.3, k.c(st.stone), 0.45); crystalShard(px, y1 + 0.35, pz, 0.5); }
      if (kind === 'fairy') for (const zz of [z1 + 0.15]) for (const xx of [x0 + 0.6, x1 - 0.6]) {
        vb.add(xx, y0 + 1.1, zz, 0.2, st.frame, { sx: 0.6, sy: 0.15, sz: 0.25 });
        for (let i = 0; i < 4; i++) vb.add(xx - 0.22 + i * 0.15, y0 + 1.25, zz, 0.12, i % 2 ? 0xe85a8a : 0xffd04a, { glow: 1.1 });
      }
    },
    gable(x0, x1, z0, z1, y, rise, eave = 0.25) {
      if (kind === 'crystal') { // stepped stone pyramid with a crystal spire
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        let hx = (x1 - x0) / 2 + 0.2, hz = (z1 - z0) / 2 + 0.2, yy = y;
        while (hx > 0.2 && hz > 0.2) { k.fill(cx - hx, cx + hx, yy, yy + s, cz - hz, cz + hz, () => st.roof, false); hx -= 0.3; hz -= 0.3; yy += s; }
        crystalShard(cx, yy, cz, 1.1); k.lights.push({ x: cx, y: yy + 0.6, z: cz, color: st.glow, power: 1.2 });
        return;
      }
      if (kind === 'mushroom') { // a big spotted cap
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2 + 0.7, rz = (z1 - z0) / 2 + 0.7, H = rise * 1.5 + 0.4;
        for (let x = -rx; x <= rx; x += s) for (let z = -rz; z <= rz; z += s) {
          const r = Math.hypot(x / rx, z / rz); if (r > 1) continue;
          const top = y - 0.2 + Math.sqrt(1 - r * r) * H;
          for (let yy = Math.max(y - 0.25, top - s * 2); yy <= top; yy += s) vb.add(cx + x, yy, cz + z, s, yy > top - s && spot(x, z) ? 0xfaf2e4 : k.c(st.roof));
          if (r > 0.86) vb.add(cx + x, y - 0.35, cz + z, s, 0xe8d0a8); // gills under the rim
        }
        return;
      }
      // fairy: steep, crooked, with eaves that curl up at both ends
      const zc = (z0 + z1) / 2 + 0.12, half = (z1 - z0) / 2 + eave + 0.1, R = rise * 1.5, xe0 = x0 - eave - 0.2, xe1 = x1 + eave + 0.2;
      const roofY = (x: number, z: number) => {
        const t = Math.max(0, 1 - Math.abs(z - zc) / half), u = (x - xe0) / (xe1 - xe0);
        return y + t * R + Math.pow(Math.abs(u - 0.5) * 2, 4) * 0.45 + Math.pow(1 - t, 5) * 0.35 + Math.sin(u * Math.PI) * -0.12 * t;
      };
      for (let z = zc - half + s / 2; z < zc + half; z += s) {
        const t = 1 - Math.abs(z - zc) / half, row = Math.round((z - zc) / s);
        for (let x = xe0 + s / 2; x < xe1; x += s) {
          const edgeRow = t < 0.08, endCol = x < xe0 + s || x > xe1 - s;
          // scalloped accent band across the middle of each slope, dark fascia along the eaves and gable ends
          const band = Math.abs(t - 0.45) < 0.07 && (Math.round(x / s) % 3 !== 0);
          const col = edgeRow || endCol ? st.frame : band ? st.roof[2] : roofC(row);
          vb.add(x, roofY(x, z), z, s, col, { sy: s * 1.4 });
          if (edgeRow && Math.round(x / s) % 4 === 0) vb.add(x, roofY(x, z) - s * 1.2, z, s * 0.8, st.frame); // hanging eave teeth
        }
      }
      // ridge cap: a raised beam along the top, with curled finials at both ends
      for (let x = xe0 + s / 2; x < xe1; x += s) vb.add(x, roofY(x, zc) + s * 1.1, zc, s, st.frame, { sz: s * 2 });
      for (const [xx, dir] of [[xe0, -1], [xe1, 1]] as const) for (let i = 0; i < 4; i++) vb.add(xx + dir * (i < 2 ? i : 2) * s, roofY(xx, zc) + s * (1.6 + Math.min(i, 2) + (i === 3 ? 0.6 : 0)), zc, s, i === 3 ? st.glow : st.frame, i === 3 ? { glow: 1.6 } : {});
      // wall plate: timber that fills the gap between the wall/post tops and the curled roof all the way round
      for (let x = x0 + s / 2; x < x1; x += s) for (const z of [z0 + s / 2, z1 - s / 2]) for (let yy = y + s / 2; yy < roofY(x, z) - s * 0.2; yy += s) vb.add(x, yy, z, s, st.frame);
      for (let z = z0 + s / 2; z < z1; z += s) for (const x of [x0 + s / 2, x1 - s / 2]) for (let yy = y + s / 2; yy < roofY(x, z) - s * 0.2 && yy < y + 0.6; yy += s) vb.add(x, yy, z, s, st.frame);
      // dormer window on the front slope of wider roofs
      if (x1 - x0 > 2.4) {
        const dz = zc + half * 0.45, dy = roofY(0, dz) - 0.05, dw = 0.45, dc = (x0 + x1) / 2;
        k.fill(dc - dw, dc + dw, dy - 0.2, dy + 0.55, dz - 0.3, dz + 0.15, (x, yy, z) => (z > dz && Math.abs(x - dc) < 0.2 && yy > dy && yy < dy + 0.4 ? st.glow : Math.abs(x - dc) > dw - s ? st.frame : st.wall), false);
        k.glow(dc, dy + 0.2, dz + 0.17, 0.12, st.glow, 1.4);
        for (let x = dc - dw - 0.1; x <= dc + dw + 0.1; x += s) { const tt = Math.abs(x - dc) / (dw + 0.1), hh = (1 - tt) * 0.35, ed = tt > 0.85; for (let z = dz - 0.45; z < dz + 0.3; z += s) vb.add(x, dy + 0.55 + hh, z, s, ed || z > dz + 0.2 ? st.frame : roofC(Math.round(x / s)), { sy: s * 1.6 }); }
      }
      for (const x of [x0 + s / 2, x1 - s / 2]) for (let z = z0 + s / 2; z < z1; z += s) {
        const top = y + (1 - Math.abs(z - zc) / half) * R;
        for (let yy = y + s / 2; yy < top - s * 0.3; yy += s) vb.add(x, yy, z, s, Math.abs(z - zc) < 0.2 && Math.abs(yy - y - R * 0.45) < 0.2 ? st.glow : k.c(st.wall), Math.abs(z - zc) < 0.2 && Math.abs(yy - y - R * 0.45) < 0.2 ? { glow: 1.6 } : {});
      }
      // leaning chimney
      for (let i = 0; i < 6; i++) vb.add(x1 - 0.5 + i * 0.04, y + R * 0.55 + i * s, zc - half * 0.45, s * 1.6, k.c(st.stone));
    },
    canopy(x0, x1, z0, z1, y, slope, hole) {
      if (kind === 'mushroom') {
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2 + 0.4, rz = (z1 - z0) / 2 + 0.4;
        for (let x = -rx; x <= rx; x += s) for (let z = -rz; z <= rz; z += s) {
          const r = Math.hypot(x / rx, z / rz); if (r > 1 || hole?.(cx + x, cz + z)) continue;
          vb.add(cx + x, y + Math.sqrt(1 - r * r) * 0.7, cz + z, s, spot(x, z) ? 0xfaf2e4 : k.c(st.roof), { sy: s * 1.5 });
        }
        return;
      }
      for (let x = x0 + s / 2; x < x1; x += s) for (let z = z0 + s / 2; z < z1; z += s) {
        if (hole?.(x, z)) continue;
        const u = Math.abs((x - (x0 + x1) / 2) / ((x1 - x0) / 2));
        const curl = kind === 'fairy' ? Math.pow(u, 5) * 0.4 : 0;
        vb.add(x, y + (z - z0) * slope + curl, z, s, kind === 'crystal' ? k.c(st.stone) : k.c(st.roof), { sy: kind === 'crystal' ? s * 1.2 : s * 0.5 });
      }
      if (kind === 'crystal') crystalShard((x0 + x1) / 2, y + (z1 - z0) * slope + 0.25, (z0 + z1) / 2, 0.7, 0.15);
    },
    peak(cx, cz, r, y, h) {
      if (kind === 'mushroom') { k.canopy(cx - r, cx + r, cz - r, cz + r, y, 0); return; }
      const H = kind === 'fairy' ? h * 2.2 : h * 1.6;
      for (let yy = 0; yy < H; yy += s) {
        const t = yy / H, w = r * (1 - t) + 0.08, bend = kind === 'fairy' ? Math.pow(t, 3) * 0.6 : 0;
        for (let x = -w; x <= w; x += s) for (let z = -w; z <= w; z += s) {
          if (Math.max(Math.abs(x), Math.abs(z)) < w - s * 1.2) continue;
          const hip = kind === 'fairy' && (Math.abs(Math.abs(x) - Math.abs(z)) < s * 0.6 || yy < s * 1.5);
          const bandP = kind === 'fairy' && Math.abs(t - 0.4) < 0.05;
          vb.add(cx + x + bend, y + yy, cz + z, s, kind === 'crystal' ? k.c(st.stone) : hip ? st.frame : bandP ? st.roof[2] : roofC(Math.round(yy / s)));
        }
      }
      if (kind === 'crystal') crystalShard(cx, y + H, cz, 0.9);
      else k.glow(cx + 0.6, y + H + 0.1, cz, 0.18, 0xffe08a, 2.2);
    },
    post(x, z, h, col = st.frame, w = 0.22) {
      if (kind === 'fairy') { for (let y = 0; y < h + s; y += s) vb.add(x + Math.sin(y * 1.3 + x) * 0.05, y + s / 2, z + Math.cos(y * 1.1 + z) * 0.04, s, col, { sx: w, sz: w }); return; }
      if (kind === 'mushroom') { vb.add(x, h / 2, z, s, 0xeee2c8, { sx: w * 1.6, sy: h, sz: w * 1.6 }); vb.add(x, h * 0.7, z, s, 0xe0d0b0, { sx: w * 2.2, sy: 0.08, sz: w * 2.2 }); return; }
      vb.add(x, h / 2, z, s, k.c(st.stone), { sx: Math.max(w, 0.3), sy: h, sz: Math.max(w, 0.3) });
      vb.add(x, h + 0.04, z, s, st.glow, { sx: Math.max(w, 0.3) + 0.06, sy: 0.08, sz: Math.max(w, 0.3) + 0.06, glow: 1.4 });
    },
    glow(x, y, z, size, col, kk = 2.2) { vb.add(x, y, z, size, col, { glow: kk, jitter: 0.25 }); },
    decor(r, top) {
      if (kind === 'mushroom') for (let i = 0; i < 7; i++) {
        const a = rng.range(0, 6.28), d = r + rng.range(0.2, 0.8), x = Math.cos(a) * d, z = Math.sin(a) * d, h = rng.range(0.15, 0.4);
        vb.add(x, h / 2, z, 0.06, 0xeee2c8, { sy: h }); k.glow(x, h + 0.04, z, 0.18, i % 2 ? st.glow : 0xffa0d8, 1.5);
      }
      if (kind === 'crystal') {
        for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; crystalShard(Math.cos(a) * (r * 0.6), top + 0.5 + i * 0.25, Math.sin(a) * (r * 0.6), 0.45); }
        for (let i = 0; i < 4; i++) { const a = rng.range(0, 6.28), d = r + rng.range(0.2, 0.6); crystalShard(Math.cos(a) * d, 0, Math.sin(a) * d, rng.range(0.25, 0.55), 0.3); }
      }
      if (kind === 'fairy') for (let i = 0; i < 5; i++) {
        const a = rng.range(0, 6.28), d = r + rng.range(0.2, 0.7), x = Math.cos(a) * d, z = Math.sin(a) * d;
        vb.add(x, 0.12, z, 0.2, 0x9a5a3a, { sy: 0.24 }); for (let j = 0; j < 3; j++) vb.add(x + (j - 1) * 0.07, 0.3, z, 0.08, rng.pick([0xe85a8a, 0xffd04a, 0xa070e0]), { glow: 1.05 });
      }
    },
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
  if (lv >= 2) k.decor(2.2, 0.5);
  return lv >= 3 ? 1.7 : 1;
};

const den: Maker = (k, lv) => {
  const { st, vb } = k;
  if (lv === 1) {
    // lean-to on four posts with a hay bed
    for (const [x, z, h] of [[-1, -0.8, 1.6], [1, -0.8, 1.6], [-1, 0.8, 0.9], [1, 0.8, 0.9]] as const) k.post(x, z, h, k.c(st.wood));
    k.canopy(-1.25, 1.3, -1.05, 1.1, 1.62 - 0.11, -0.44);
    for (let x = -0.7; x < 0.75; x += 0.2) for (let z = -0.5; z < 0.4; z += 0.2) vb.add(x, 0.08 + k.rng.next() * 0.06, z, 0.2, k.rng.next() < 0.5 ? 0xd8b85a : 0xc4a24a, { sy: 0.16 });
    return 1.7;
  }
  // Each level adds a new home for another kind of beast, so the hut grows into a small beast village:
  // Lv2 one-room cabin · Lv3 long two-door barn + pond (water) · Lv4 upstairs loft with balcony, stairs and a dovecote (birds/wind)
  // Lv5 mossy burrow (plants/earth) + ember kiln (fire) · Lv6 stone resonance tower with a lightning rod (light/dark/thunder)
  const two = lv >= 4, w = lv >= 3 ? 2 : 1.25, d = 1.25, h = 1.5;
  const doors = lv >= 3 ? [-0.9, 0.9] : [0];
  const eyes = (x: number, y: number, z: number, col = 0xfff2a0) => { for (const o of [-0.06, 0.06]) vb.add(x + o, y, z, 0.05, col, { glow: 2.4 }); };
  k.walls(-w, w, 0, h, -d, d, (x, y, z) => {
    if (z > d - 0.3 && y < 1.05 && doors.some(dx => Math.hypot(x - dx, (y - 0.15) * 0.7) < 0.42)) return null;
    if (y < 0.3) return st.stone;
    if (Math.abs(x) > w - 0.3 || y > h - 0.3) return st.frame;
    return st.wall;
  });
  for (const dx of doors) { for (let a = 0; a <= Math.PI; a += 0.3) vb.add(dx + Math.cos(a) * 0.45, 0.6 + Math.sin(a) * 0.45, d + 0.05, 0.12, st.frame); eyes(dx, 0.45, d - 0.2); }
  const sign = (x: number, y: number) => { vb.add(x, y, d + 0.15, 0.4, k.c(st.wood), { sz: 0.08, sy: 0.32 }); for (const [ox, oy] of [[0, 0], [-0.09, 0.08], [0, 0.11], [0.09, 0.08]]) k.glow(x + ox, y + oy, d + 0.2, oy ? 0.05 : 0.08, st.cloth, lv >= 3 ? 2 : 1.1); };
  let top = h + 1.2;
  if (!two) { k.gable(-w, w, -d, d, h, lv >= 3 ? 0.8 : 1.0, 0.3); sign(0, h - 0.15); }
  else {
    // flat plank deck over the ground floor; the loft sits at the back so the front is a balcony with a railing
    k.fill(-w - 0.1, w + 0.1, h, h + 0.12, -d - 0.1, d + 0.1, () => st.wood, false);
    for (let x = -w; x <= w + 0.01; x += 0.5) vb.add(x, h + 0.35, d, 0.1, st.frame, { sy: 0.5 });
    vb.add(0, h + 0.6, d, 0.1, k.c(st.wood), { sx: w * 2 + 0.2 });
    for (let z = 0.3; z <= d; z += 0.48) vb.add(-w, h + 0.35, z, 0.1, st.frame, { sy: 0.5 });
    vb.add(-w, h + 0.6, (0.3 + d) / 2, 0.1, k.c(st.wood), { sz: d - 0.2 });
    const y0 = h + 0.12, y1 = y0 + 1.3, w2 = 1.3;
    k.walls(-w2, w2, y0, y1, -d, 0.25, (x, y, z) => {
      if (z > 0 && y < y0 + 1 && Math.hypot(x, (y - y0 - 0.15) * 0.7) < 0.38) return null;
      if (z > 0 && Math.abs(Math.abs(x) - 0.85) < 0.15 && Math.abs(y - y0 - 0.75) < 0.2) return st.glow;
      if (Math.abs(x) > w2 - 0.3 || y > y1 - 0.3) return st.frame;
      return st.wall;
    });
    eyes(0, y0 + 0.35, 0.05, 0xc8f0ff);
    k.gable(-w2, w2, -d, 0.25, y1, 0.9, 0.3);
    sign(0, y1 - 0.15 - (d - 0.25));
    vb.add(0, y1 - 0.15, 0.4, 0.4, k.c(st.wood), { sz: 0.08, sy: 0.32 });
    // outside stairs up the right side
    for (let i = 0; i < 6; i++) { const y = (i + 1) * (h / 6), z = d - 0.2 - i * 0.4; vb.add(w + 0.35, y / 2, z, 0.25, i % 2 ? k.c(st.wood) : st.frame, { sx: 0.55, sy: y, sz: 0.4 }); }
    // dovecote on a tall pole behind the right corner: nest boxes with round holes, perches and a feather
    const px = w - 0.2, pz = -d - 0.45, py = h + 2.1;
    vb.add(px, py / 2, pz, 0.14, st.frame, { sy: py });
    k.fill(px - 0.4, px + 0.4, py, py + 0.7, pz - 0.3, pz + 0.3, (x, y, z) => (z > pz + 0.18 && Math.hypot(x - px, y - py - 0.35) < 0.12 ? null : y > py + 0.6 ? st.frame : st.wall), false);
    for (const ox of [-0.25, 0.25]) { vb.add(px + ox, py + 0.12, pz + 0.38, 0.06, k.c(st.wood), { sx: 0.3 }); }
    eyes(px, py + 0.35, pz + 0.12, 0xa8e8ff);
    for (let i = 0; i < 4; i++) vb.add(px - 0.45 + i * 0.3, py + 0.85 + (i % 2) * 0.06, pz, 0.25, k.c(st.roof), { sy: 0.12, sz: 0.85 });
    for (let i = 0; i < 4; i++) vb.add(px + 0.55 + i * 0.05, py + 0.9 + i * 0.07, pz + 0.1, 0.06, i === 3 ? 0xffffff : 0xd8f0ff, { glow: 1.3 });
    top = y1 + 1.6;
  }
  if (lv >= 3) {
    // pond in front for water beasts: stone rim, glowing blue water, lily pads, a bubble or two
    const cx = -0.2, cz = d + 1.25, rx = 1.1, rz = 0.6;
    for (let x = -rx; x <= rx; x += 0.2) for (let z = -rz; z <= rz; z += 0.2) {
      const r = Math.hypot(x / rx, z / rz); if (r > 1) continue;
      if (r > 0.8) vb.add(cx + x, 0.06, cz + z, 0.22, k.c(st.stone), { sy: 0.14 });
      else vb.add(cx + x, 0.04, cz + z, 0.2, r < 0.5 ? 0x3a7ab8 : 0x4a90c8, { sy: 0.06, glow: 0.5 });
    }
    for (const [x, z] of [[-0.5, 0.1], [0.3, -0.15], [0.55, 0.2]]) vb.add(cx + x, 0.09, cz + z, 0.18, st.plant[0], { sy: 0.03 });
    vb.add(cx + 0.3, 0.14, cz - 0.15, 0.07, 0xffa0d8, { glow: 1.6 });
    for (let i = 0; i < 3; i++) k.glow(cx - 0.1 + i * 0.12, 0.25 + i * 0.18, cz, 0.05, 0xc8f0ff, 1.8);
    // feeding trough between the doors, bond hearts above
    vb.add(0, 0.2, d + 0.35, 0.25, k.c(st.wood), { sx: 0.7, sy: 0.3, sz: 0.3 });
    for (let x = -0.25; x < 0.3; x += 0.12) vb.add(x, 0.38, d + 0.35, 0.1, k.rng.next() < 0.5 ? 0xd83a5a : 0x8a3ad8);
    for (const [ox, oy] of [[-0.08, 0], [0.08, 0], [0, -0.08], [-0.12, 0.06], [0.12, 0.06]]) k.glow(ox, (two ? h + 0.95 : h + 0.25) + oy, d + 0.2, 0.07, 0xff7aa8, 1.8);
    lantern(k, -w - 0.1, 1.3, d + 0.2);
  }
  if (lv >= 5) {
    // mossy burrow mound on the left for plant and earth beasts, with a round tunnel door and spores
    const cx = -w - 1.05, cz = 0.55, r = 0.85;
    k.fill(cx - r, cx + r, 0, r * 1.1, cz - r, cz + r, (x, y, z) => {
      const q = Math.hypot((x - cx) / r, y / (r * 1.1), (z - cz) / r); if (q > 1) return null;
      if (z > cz + r * 0.35 && Math.hypot(x - cx, y - r * 0.38) < r * 0.4) return null;
      return y > r * 0.7 ? st.plant : q > 0.85 && y > r * 0.4 ? st.plant[0] : st.stone;
    });
    eyes(cx, r * 0.38, cz + r * 0.2, 0xd8ff9a);
    for (let i = 0; i < 4; i++) k.glow(cx + k.rng.range(-0.4, 0.4), r * 1.2 + 0.2 + i * 0.18, cz + k.rng.range(-0.3, 0.3), 0.07, i % 2 ? 0xc4a0ff : 0xd8ff9a, 2);
    for (const [x, z] of [[-0.5, -0.2], [0.45, 0.3]]) { vb.add(cx + x, r * 0.95, cz + z, 0.06, 0xeee2c8, { sy: 0.2 }); k.glow(cx + x, r * 0.95 + 0.14, cz + z, 0.14, 0xffa0d8, 1.6); }
    // ember kiln at the front right for fire beasts: small stone dome, glowing mouth, chimney smoke-light
    const fx = w + 0.55, fz = d + 0.95;
    k.fill(fx - 0.5, fx + 0.5, 0, 0.75, fz - 0.45, fz + 0.45, (x, y, z) => {
      const q = Math.hypot((x - fx) / 0.5, y / 0.75, (z - fz) / 0.45); if (q > 1) return null;
      if (z > fz + 0.1 && y < 0.4 && Math.abs(x - fx) < 0.2) return null;
      return st.stone;
    });
    flame(k, fx, 0.02, fz + 0.15, 0.5);
    for (let y = 0.6; y < 1.1; y += 0.2) vb.add(fx + 0.2, y, fz - 0.15, 0.2, k.c(st.stone));
    eyes(fx, 0.3, fz + 0.32, 0xffe08a);
  }
  if (lv >= 6) {
    // round-ish stone tower at the back left: glowing windows, a pointed roof, lightning rod and the floating resonance shard
    const cx = -w - 0.75, cz = -0.75, tr = 0.6, H = 3.6;
    k.fill(cx - tr, cx + tr, 0, H, cz - tr, cz + tr, (x, y, z) => {
      if (Math.hypot(x - cx, z - cz) > tr + 0.05) return null;
      const win = Math.abs(y - 1.4) < 0.2 || Math.abs(y - 2.7) < 0.2;
      if (win && Math.abs(x - cx) < 0.15 && z > cz) return y > 2 ? 0xc8a0ff : st.glow;
      return y > H - 0.3 ? st.frame : st.stone;
    });
    k.glow(cx, 1.4, cz + tr + 0.05, 0.12, st.glow, 2); k.glow(cx, 2.7, cz + tr + 0.05, 0.12, 0xc8a0ff, 2);
    k.peak(cx, cz, tr + 0.2, H, 0.8);
    const rt = H + 2.0;
    vb.add(cx, rt, cz, 0.06, st.metal, { sy: 0.9 });
    for (let i = 0; i < 4; i++) k.glow(cx + (i % 2 ? 0.08 : -0.08), rt + 0.45 - i * 0.15, cz, 0.06, 0xfff07a, 2.4);
    for (let t = 0; t < 1.0; t += 0.1) k.glow(cx + 0.9, H + 0.6 + t, cz, 0.3 * (1 - Math.abs(t - 0.4) / 0.7), t > 0.7 ? 0xfff2fa : 0xff8ad8, 2.6);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; k.glow(cx + 0.9 + Math.cos(a) * 0.5, H + 1.0 + Math.sin(a * 2) * 0.08, cz + Math.sin(a) * 0.5, 0.1, 0xffd6f0, 2.2); }
    k.lights.push({ x: cx + 0.9, y: H + 1.1, z: cz, color: 0xff9ad8, power: 3 });
    top = Math.max(top, rt + 0.6);
  }
  if (lv === 2) vb.add(w + 0.45, 0.22, 0.6, 0.45, 0xd8b85a, { sx: 0.5, sz: 0.7 });
  k.decor(w + (lv >= 5 ? 2 : 0.6), top);
  return top;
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
    k.decor(w + 0.3, h + 1);
    return h + 1;
  }
  k.walls(-w, w, 0, h + 0.5, -d, d, (x, y, z) => {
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
  k.decor(w + 0.3, h + 1.7);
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
    k.canopy(-1.9, 1.8, -1.4, 1.45, 2.12, 0.12, (x, z) => x > -1.05 && x < -0.55 && Math.abs(z) < 0.25);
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
  if (lv >= 2) k.decor(2, 2.6);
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
    k.peak(0, 0, pr + 0.3, H + 1.65, 0.8);
  }
  if (lv >= 3) { k.vb.add(0, H + 0.4, 0, 0.3, st.metal, { sy: 0.3 }); flame(k, 0, H + 0.55, 0, 0.9); }
  else if (lv === 2) lantern(k, pr - 0.1, H + 1.3, pr - 0.1);
  // banner
  k.vb.add(pr + 0.05, H - 0.4, 0, 0.1, st.cloth, { sx: 0.05, sy: 0.7, sz: 0.4 });
  if (lv >= 2) k.decor(1.3, 0.2);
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
  if (lv >= 2) k.decor(2.4, 0.5);
  return lv >= 3 ? 2 : 1;
};

/* 圍牆工坊 (art 12/14): a workshop that makes the camp's fences, not a piece of fence. Front is +z.
   Lv1 木樁工棚: an open lean-to over a sawhorse, a log pile and a rack of sharpened stakes.
   Lv2 柵欄工坊: a timber shed with a workbench, finished fence panels and a hanging sign.
   Lv3 石牆工坊: a stone-footed workshop with a block crane, a pile of cut stone and a finished wall sample. */
const stake = (k: Kit, x: number, z: number, h: number, lean = 0, w = 0.14) => {
  const { st } = k, c = k.c(st.wood);
  for (let y = w / 2; y < h - w; y += w) k.vb.add(x + lean * y, y, z, w, c);
  k.vb.add(x + lean * h, h - w * 0.6, z, w * 0.6, st.frame); k.vb.add(x + lean * (h + 0.06), h - w * 0.1, z, w * 0.3, st.frame);
};
const panel = (k: Kit, x: number, z: number, h: number, n = 4, rot = false) => { // a finished fence panel: pointed stakes on two rails
  const { st } = k;
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.2; rot ? stake(k, x, z + o, h) : stake(k, x + o, z, h); }
  for (const y of [h * 0.3, h * 0.7]) k.vb.add(x, y, z + (rot ? 0 : 0.09), 0.08, st.frame, rot ? { sz: n * 0.2, sx: 0.06 } : { sx: n * 0.2, sz: 0.06 });
};
const logPile = (k: Kit, x: number, z: number, n: number, len = 1) => {
  const { st } = k; let i = 0;
  for (let row = 0; i < n; row++) for (let j = 0; j < n - row * 2 && i < n; j++, i++) {
    const xx = x + (j - (n - row * 2 - 1) / 2) * 0.24, y = 0.12 + row * 0.22;
    k.vb.add(xx, y, z, 0.22, k.c(st.wood), { sz: len }); k.vb.add(xx, y, z + len / 2 + 0.01, 0.16, 0xd8b070, { sz: 0.02 });
  }
};
const wall: Maker = (k, lv) => {
  const { st } = k;
  if (lv === 1) {
    // lean-to: tall back posts, short front posts, a plank roof sloping to the front
    for (const [x, z, h] of [[-1.3, -0.8, 1.7], [1.3, -0.8, 1.7], [-1.3, 0.7, 1.25], [1.3, 0.7, 1.25]]) k.post(x, z, h, k.c(st.wood), 0.16);
    for (let z = -0.95; z < 0.9; z += 0.125) for (let x = -1.45; x < 1.46; x += 0.25) k.vb.add(x, 1.72 - (z + 0.95) * 0.26, z, 0.25, k.c(st.wood), { sy: 0.08 });
    // sawhorse with a log on it and a saw stuck in the cut
    for (const x of [-0.25, 0.45]) for (const sz of [-1, 1]) k.vb.add(x, 0.3, sz * 0.12, 0.08, st.frame, { sy: 0.6 });
    k.vb.add(0.1, 0.62, 0, 0.24, k.c(st.wood), { sx: 1.3 }); k.vb.add(0.6, 0.62, 0, 0.18, 0xd8b070, { sx: 0.02 });
    k.vb.add(0.2, 0.86, 0, 0.04, 0xc8ccd4, { sx: 0.5, sy: 0.2 }); k.vb.add(0.48, 0.92, 0, 0.08, st.frame, { sy: 0.18 });
    // logs waiting at the back, sharpened stakes leaning on the rack
    logPile(k, -0.75, -0.45, 6, 0.8);
    for (let i = 0; i < 5; i++) stake(k, 1.6 + i * 0.17, -0.45, 1.15, -0.12); // finished stakes lean on a rail outside, where they can be seen
    k.vb.add(1.95, 0.9, -0.6, 0.08, st.frame, { sx: 1 }); k.post(2.45, -0.6, 1, k.c(st.wood), 0.12);
    panel(k, 0.5, -0.6, 1, 3);
    // chopping stump with an axe
    k.vb.add(-0.95, 0.2, 0.75, 0.4, k.c(st.wood), { sy: 0.4 }); k.vb.add(-0.95, 0.41, 0.75, 0.36, 0xd8b070, { sy: 0.02 });
    k.vb.add(-0.85, 0.6, 0.75, 0.06, st.frame, { sy: 0.4 }); k.vb.add(-0.85, 0.46, 0.75, 0.12, st.metal, { sx: 0.22, sz: 0.04 });
    // wood chips
    for (let i = 0; i < 8; i++) k.vb.add(-1.1 + k.rng.next() * 0.6, 0.02, 0.45 + k.rng.next() * 0.6, 0.06, 0xd8b070, { sy: 0.03 });
    return 1.9;
  }
  if (lv === 2) {
    const w = 1.5, d = 1, h = 1.6;
    for (const [x, z] of [[-w, -d], [w, -d], [-w, d], [w, d]]) k.post(x, z, h, k.c(st.wood));
    k.fill(-w, w, 0, 0.1, -d, d, () => st.wood, false);
    k.fill(-w, w, 0, h, -d - 0.2, -d, (x, y) => (y < 0.25 ? st.stone : Math.abs(y - 0.95) < 0.07 ? st.frame : st.wood), false);
    k.fill(-w - 0.2, -w, 0, h, -d, 0.2, (x, y) => (y < 0.25 ? st.stone : st.wood), false);
    k.gable(-w, w, -d, d, h, 0.75, 0.3);
    // workbench along the back wall: saw, hammer, a plank being cut
    k.fill(-1, 0.6, 0.6, 0.72, -0.85, -0.45, () => st.wood, false);
    for (const x of [-0.9, 0.5]) for (const z of [-0.8, -0.5]) k.vb.add(x, 0.3, z, 0.08, st.frame, { sy: 0.6 });
    k.vb.add(-0.3, 0.8, -0.65, 0.12, k.c(st.wood), { sx: 1, sz: 0.25 });
    k.vb.add(0.3, 0.78, -0.55, 0.04, 0xc8ccd4, { sx: 0.45, sz: 0.14 }); k.vb.add(-0.75, 0.8, -0.55, 0.08, st.metal, { sx: 0.2 });
    // tools on the back wall
    for (const [x, c] of [[-0.9, st.metal], [-0.5, 0xc8ccd4], [0.2, st.metal]] as [number, number][]) { k.vb.add(x, 1.25, -d + 0.04, 0.06, st.frame, { sy: 0.4 }); k.vb.add(x, 1.4, -d + 0.06, 0.1, c, { sx: 0.18 }); }
    // finished panels stacked at the side, a bundle of stakes, lumber outside
    panel(k, 1.1, 0.15, 1.15, 4, true); panel(k, 1.25, 0.15, 1.05, 4, true);
    for (let i = 0; i < 6; i++) stake(k, -1.15 + (i % 3) * 0.16, 0.35 + Math.floor(i / 3) * 0.16, 1.1, 0.05);
    k.vb.add(-0.99, 0.5, 0.43, 0.06, st.cloth, { sx: 0.5, sz: 0.36 });
    logPile(k, -w - 0.65, 0.55, 6, 0.9);
    // sign hanging from the front: a little fence drawn on it
    k.vb.add(w + 0.25, h - 0.05, d + 0.1, 0.08, st.frame, { sx: 0.5 });
    k.vb.add(w + 0.4, h - 0.45, d + 0.1, 0.1, k.c(st.wood), { sx: 0.55, sy: 0.4, sz: 0.06 });
    for (const x of [0.25, 0.4, 0.55]) k.vb.add(w + x, h - 0.45, d + 0.15, 0.04, st.cloth, { sy: 0.26 });
    k.vb.add(w + 0.4, h - 0.48, d + 0.15, 0.04, st.cloth, { sx: 0.4 });
    k.decor(w + 0.4, h + 0.8);
    return h + 1.1;
  }
  // Lv3: stone-footed workshop, open front, crane and cut stone
  const w = 1.6, d = 1.1, h = 1.9;
  k.walls(-w, w, 0, h, -d, d, (x, y, z) => {
    if (z > -d + 0.3 && !(Math.abs(x) > w - 0.3 && z < 0.1)) return null;   // open front and most of the sides
    if (y < 0.7) return st.stone;
    if (Math.abs(x) > w - 0.3 || y > h - 0.25) return st.frame;
    return st.wall;
  });
  for (const x of [-w, w]) k.post(x, d, h, k.c(st.wood));
  k.gable(-w, w, -d, d, h, 1, 0.3);
  // stone bench with a block being dressed: chisel, mallet, chips
  k.fill(-1, 0.4, 0, 0.6, -0.9, -0.4, () => st.stone, false);
  k.vb.add(-0.4, 0.78, -0.65, 0.3, k.c(st.stone), { sx: 0.5 }); k.vb.add(-0.05, 0.75, -0.6, 0.05, st.metal, { sy: 0.22 }); k.vb.add(0.2, 0.7, -0.55, 0.14, k.c(st.wood), { sx: 0.22 });
  // cut blocks stacked at the side
  for (let i = 0; i < 6; i++) k.vb.add(-w - 0.45 + (i % 2) * 0.38, 0.17 + Math.floor(i / 2) * 0.34, 0.35 + (Math.floor(i / 2) % 2) * 0.1, 0.32, k.c(st.stone), { sx: 1.1 });
  // A-frame crane: rope down to a hanging block
  for (const sz of [-1, 1]) { k.vb.add(w + 0.55, 1.2, sz * 0.35, 0.12, k.c(st.wood), { sy: 2.4 }); }
  k.vb.add(w + 0.55, 2.4, 0, 0.14, k.c(st.wood), { sz: 0.85 });
  k.vb.add(w + 0.55, 2.42, 0.6, 0.12, k.c(st.wood), { sz: 0.7, sy: 0.1 });
  k.vb.add(w + 0.55, 1.75, 0.9, 0.03, 0xd8c8a0, { sy: 1.25 });
  k.vb.add(w + 0.55, 1.05, 0.9, 0.36, k.c(st.stone)); k.vb.add(w + 0.55, 1.26, 0.9, 0.06, st.metal, { sx: 0.3, sz: 0.3 });
  // a finished wall sample out front: three merlons and the camp banner
  k.fill(-1.2, 0, 0, 0.8, 1.35, 1.6, () => st.stone, false);
  for (const x of [-1.1, -0.6, -0.1]) k.vb.add(x, 0.9, 1.47, 0.22, k.c(st.stone));
  k.vb.add(-0.6, 0.55, 1.62, 0.08, st.cloth, { sx: 0.3, sy: 0.45, sz: 0.03 });
  // a sign over the door and two lamps
  k.vb.add(0, h + 0.25, d + 0.12, 0.1, k.c(st.wood), { sx: 0.9, sy: 0.32, sz: 0.06 });
  for (const x of [-0.25, 0, 0.25]) k.vb.add(x, h + 0.25, d + 0.17, 0.04, st.cloth, { sy: 0.22 });
  for (const x of [-w, w]) lantern(k, x, h - 0.3, d + 0.2);
  k.decor(w + 0.5, h + 1.2);
  return h + 1.3;
};

export interface BuildingDef { id: string; name: string; desc: string; levels: string[]; make: Maker }
export const BUILDINGS: BuildingDef[] = [
  { id: 'campfire', name: '營火', desc: '營地的核心。在這裡結束一天、存檔，旁邊的契獸會回復體力。', levels: ['石圈火堆', '圍坐營火', '炊事營火'], make: campfire },
  { id: 'den', name: '契獸小屋', desc: '讓契獸住下來。等級越高，能帶著的隊伍和留守的契獸越多。', levels: ['草棚', '小木屋', '水池獸舍', '閣樓鳥巢舍', '窩穴與火窯', '共鳴高塔'], make: den },
  { id: 'storage', name: '倉庫', desc: '存放木材、石材和漿果，擴充背包上限。', levels: ['堆貨篷', '開放貨棚', '穀倉'], make: storage },
  { id: 'forge', name: '鍛造爐', desc: '用晶石打造契約道具與裝備。三級會冒出晶石紫火。', levels: ['簡易爐', '鍛造棚', '晶石熔爐'], make: forge },
  { id: 'tower', name: '瞭望塔', desc: '擴大小地圖的視野，夜晚提早發現來襲的契獸。', levels: ['木架台', '瞭望塔', '烽火塔'], make: tower },
  { id: 'farm', name: '漿果田', desc: '每天早上收成漿果，締約和料理都用得到；契獸每天都要吃漿果。', levels: ['小菜圃', '圍籬果田', '大農園'], make: farm },
  { id: 'wall', name: '圍牆工坊', desc: '做營地柵欄的工坊：管能擺幾段、每段多耐打。', levels: ['木樁工棚', '柵欄工坊', '石牆工坊'], make: wall },
];

export function buildInto(vb: VoxelBuilder, b: BuildingDef, lv: number, style: Style, seed = 7): Built {
  const k = kit(vb, new Rng(seed), style);
  const height = b.make(k, lv);
  return { lights: k.lights, height };
}
