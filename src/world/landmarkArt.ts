import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';

// 地標 and the daily glow nodes: the art models for landmarks.ts (art thread, 12/15 landmark spec §2–§3).
// Every builder returns a Group in local metres: origin on the ground at the centre, +z = "front"
// (the side the player walks up to; the pier runs out along +z). Each one comes in two states:
// dormant (before the little quest) and awake (after). Rebuild to switch: dispose the old group and build the other state.
// A group may carry userData.tick(dt, t) (spinning sails, pulsing glow) and userData.light (a PointLight already parented).

export type LandmarkId = 'shrine' | 'dock' | 'circle' | 'rod' | 'lookout' | 'mill' | 'light'; // same ids as landmarks.ts LmId
export type NodeKind = 'shroom' | 'pillar' | 'spike'; // same ids as landmarks.ts GlowKind
type Tick = (dt: number, t: number) => void;

const box = (vb: VoxelBuilder) => (x: number, y: number, z: number, s: number, c: number, o: Parameters<VoxelBuilder['add']>[5] = {}) => vb.add(x, y, z, s, c, o);
function finish(g: THREE.Group, vb: VoxelBuilder, tick?: Tick, light?: THREE.PointLight) {
  vb.build(g, { cast: true });
  if (tick) g.userData.tick = tick;
  if (light) { g.add(light); g.userData.light = light; }
  return g;
}
const pointLight = (c: number, i: number, d: number, x: number, y: number, z: number) => { const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); return l; };

// ---------------------------------------------------------------- landmarks
export function buildLandmark(id: LandmarkId, awake: boolean): THREE.Group {
  return ({ shrine, dock: pier, circle: stones, rod, lookout, mill, light: lighthouse } as Record<LandmarkId, (a: boolean) => THREE.Group>)[id](awake);
}

/** 苔語林 古樹祠: a huge hollow old stump with a sacred rope, a little stone altar in front.
 *  dormant: dry brown moss, empty altar, dead rope tassels. awake: green moss with glowing spores, a sapling on top, a dish on the altar, green lanterns. */
function shrine(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(301), vb = new VoxelBuilder(rng), b = box(vb);
  const BARK = [0x5a3e28, 0x4a3220, 0x664630], MOSS = awake ? [0x5f9a3a, 0x7cb848, 0x4e8a30] : [0x8a7a4a, 0x7a6a40, 0x9a8656];
  const s = 0.4;
  for (let y = s / 2; y < 3.4; y += s) for (let a = 0; a < 16; a++) {
    const t = a / 16 * Math.PI * 2, r = 1.25 + (y < 0.9 ? 0.35 - y * 0.25 : 0) + Math.sin(a * 2.3) * 0.08;
    if (y < 1.7 && (a === 4 || a === 5)) continue;                       // the hollow opening, facing front (+z)
    if (y > 2.6 && rng.next() < (y - 2.6) * 0.9) continue;               // broken jagged top
    const top = y > 3.0 || rng.next() < 0.16;
    b(Math.cos(t) * r, y, Math.sin(t) * r, s, top ? rng.pick(MOSS) : rng.pick(BARK), { jitter: 0.14 });
  }
  for (let a = 0; a < 6; a++) { const t = a / 6 * Math.PI * 2 + 0.3; for (let i = 1; i <= 3; i++) b(Math.cos(t) * (1.5 + i * 0.35), 0.12, Math.sin(t) * (1.5 + i * 0.35), 0.36, rng.pick(BARK), { sy: 0.24 }); } // roots
  b(0, 0.1, 0, 2.0, awake ? 0x2e4a22 : 0x3a2a1c, { sy: 0.2 });           // floor of the hollow
  // sacred rope round the trunk with paper tassels
  for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; b(Math.cos(t) * 1.62, 2.2 + Math.sin(a * 0.9) * 0.04, Math.sin(t) * 1.62, 0.14, 0xd8c48a); }
  for (const t of [1.1, 1.57, 2.04]) {
    b(Math.cos(t) * 1.66, 1.95, Math.sin(t) * 1.66, 0.12, awake ? 0xf4f0e6 : 0xb0a68e, { sy: 0.4, sx: 0.12, sz: 0.04 });
  }
  // altar: two stone steps and a slab
  b(0, 0.15, 2.3, 1.2, 0x8a8880, { sy: 0.3, sz: 0.8 }); b(0, 0.45, 2.3, 0.9, 0x9a988e, { sy: 0.3, sz: 0.6 }); b(0, 0.64, 2.3, 1.0, 0x7a786f, { sy: 0.08, sz: 0.7 });
  if (awake) {
    b(0, 0.72, 2.3, 0.36, 0xf4ead8, { sy: 0.06 }); b(-0.06, 0.8, 2.28, 0.12, 0xe0384a); b(0.08, 0.8, 2.34, 0.12, 0xff8a9a); // a dish of berries
    for (let y = 3.0; y < 4.1; y += 0.18) b(0.2, y, -0.2, 0.12, 0x6a4a2e);                                                // the sapling
    for (const [x, y, z] of [[0.2, 4.2, -0.2], [0.45, 4.0, -0.1], [-0.05, 4.05, -0.35], [0.3, 3.8, -0.45], [0.05, 3.85, 0.05]]) b(x, y, z, 0.28, rng.pick([0x7cc04a, 0x9ad85a]));
    for (const sx of [-0.9, 0.9]) { b(sx, 0.5, 2.6, 0.1, 0x5a3a22, { sy: 1.0 }); b(sx, 1.08, 2.6, 0.22, 0xb8f08a, { glow: 2.2 }); }
  } else {
    for (let i = 0; i < 4; i++) b(rng.range(-1, 1), 0.06, 2.0 + rng.range(-0.6, 0.8), 0.2, 0x8a6a3a, { sy: 0.04 });          // dead leaves
  }
  // spores drift up out of the hollow when awake
  let tick: Tick | undefined;
  if (awake) {
    const sp = new VoxelBuilder(new Rng(302)), sg = new THREE.Group();
    for (let i = 0; i < 14; i++) sp.add(Math.cos(i * 2.4) * 0.6 * (i % 3), (i * 0.29) % 3.5, Math.sin(i * 2.4) * 0.6 * (i % 3) + 0.3, 0.07, 0xd8ffb0, { glow: 2.4 });
    sp.build(sg, { cast: false }); g.add(sg);
    tick = (_dt, t) => { sg.position.y = (t * 0.35) % 1; sg.rotation.y = t * 0.2; };
  }
  return finish(g, vb, tick, awake ? pointLight(0xb8f08a, 4, 8, 0, 1.4, 2.4) : undefined);
}

/** 鏡湖溪谷 舊碼頭: a plank pier on posts running out along +z over the water (deck 0.35 m above the bank).
 *  dormant: missing planks, leaning posts, a sunk boat, mooring rope slack. awake: whole deck, a lit lantern post, rod rack, fish basket, little flag. */
function pier(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(311), vb = new VoxelBuilder(rng), b = box(vb);
  const PLANK = [0x8a6a48, 0x7a5c3c, 0x9a7650], OLD = [0x6a5a48, 0x5e5040, 0x726250], POST = 0x4a3626, DY = 0.35;
  for (let i = 0; i < 16; i++) {
    const z = -0.6 + i * 0.42;
    if (!awake && [5, 6, 10, 13].includes(i)) continue;                // holes in the old deck
    b(0, DY, z, 0.4, awake ? rng.pick(PLANK) : rng.pick(OLD), { sx: 1.8, sy: 0.1, jitter: 0.12 });
  }
  for (const z of [0, 2.2, 4.4, 6.2]) for (const x of [-0.85, 0.85]) {
    const lean = !awake && z > 4 && x > 0 ? 0.12 : 0;
    for (let y = -0.9; y < DY + 0.2; y += 0.25) b(x + lean * (y + 0.9), y, z, 0.18, POST);
  }
  // mooring posts at the end
  for (const x of [-0.85, 0.85]) b(x, DY + 0.3, 6.4, 0.16, POST, { sy: 0.6 });
  if (awake) {
    b(-0.75, DY + 0.8, 6.3, 0.08, 0x3a2a1c, { sy: 1.6 }); b(-0.75, DY + 1.65, 6.3, 0.24, 0xffd27a, { glow: 2.4 }); b(-0.75, DY + 1.82, 6.3, 0.3, 0x3a2a1c, { sy: 0.06 });  // lantern post
    b(0.6, DY + 0.25, 1.0, 0.5, 0x8a6a3a, { sy: 0.4, sx: 0.4 }); b(0.6, DY + 0.46, 1.0, 0.44, 0x5a8aa8, { sy: 0.04 });      // fish basket with water
    for (let i = 0; i < 3; i++) b(-0.7 + i * 0.12, DY + 0.7, 0.6, 0.04, 0xc8a06a, { sy: 1.2 });                            // rod rack
    b(-0.58, DY + 0.25, 0.6, 0.4, 0x5a3a22, { sy: 0.08, sz: 0.1 });
    b(0.85, DY + 1.0, 6.4, 0.05, 0x5a3a22, { sy: 0.8 }); for (let k = 0; k < 3; k++) b(0.85, DY + 1.3 - k * 0.1, 6.55 + k * 0.05, 0.1, 0x4a9af0, { sx: 0.04 }); // flag
    for (let i = 0; i < 6; i++) b(0.85, DY + 0.55, 6.4 - i * 0.12, 0.05, 0xd8c48a);                                         // tied rope
  } else {
    // a half-sunk rowing boat beside the pier
    for (let i = 0; i < 6; i++) b(1.9, -0.35 + Math.abs(i - 2.5) * 0.06, 3.2 + i * 0.32, 0.34, rng.pick(OLD), { sx: 0.9, sy: 0.18 });
    for (let i = 0; i < 5; i++) b(0.95 + i * 0.12, DY - 0.2 - i * 0.12, 4.2, 0.05, 0xb8a47a);                              // slack rope into the water
    for (let i = 0; i < 3; i++) b(rng.range(-1.2, 1.2), DY + 0.06, rng.range(0, 6), 0.3, 0x5a7a3a, { sy: 0.04 });          // pond weed on the planks
  }
  return finish(g, vb, undefined, awake ? pointLight(0xffd27a, 4, 9, -0.75, DY + 1.7, 6.3) : undefined);
}

/** 螢菇林 石圈: six standing stones round a flat altar stone.
 *  dormant: dark mossy stones, faint rune grooves. awake: runes glow cyan/violet, a floating light orb over the altar, a ring of glow mushrooms. */
function stones(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(321), vb = new VoxelBuilder(rng), b = box(vb), R = 2.6;
  for (let k = 0; k < 6; k++) {
    const t = k / 6 * Math.PI * 2, x = Math.cos(t) * R, z = Math.sin(t) * R, h = [2.2, 1.8, 2.4, 1.6, 2.1, 1.9][k];
    for (let y = 0.15; y < h; y += 0.3) for (const [a, c] of [[-0.18, -0.12], [0.18, -0.12], [-0.18, 0.12], [0.18, 0.12]]) {
      if (y > h - 0.4 && rng.next() < 0.4) continue;
      const ca = Math.cos(t), sa = Math.sin(t);                                // face the stone toward the centre
      b(x + a * -sa + c * ca, y, z + a * ca + c * sa, 0.34, rng.pick([0x4a4e5a, 0x5a5e68, 0x444852]), { sy: 0.3, jitter: 0.12 });
    }
    b(x, h * 0.25, z, 0.42, 0x3e6a3a, { sy: 0.3 });                           // moss at the foot
    // the rune on the inner face: three little marks
    for (let r = 0; r < 3; r++) b(x - Math.cos(t) * 0.25, 0.7 + r * 0.38, z - Math.sin(t) * 0.25, 0.14, awake ? (k % 2 ? 0x6ff0e0 : 0xc58cf0) : 0x34363e, awake ? { glow: 2.2, sy: 0.22 } : { sy: 0.22 });
  }
  b(0, 0.2, 0, 1.4, 0x6a6e78, { sy: 0.4 }); b(0, 0.44, 0, 1.2, 0x7a7e88, { sy: 0.08 });  // altar
  let tick: Tick | undefined;
  if (awake) {
    for (let k = 0; k < 14; k++) { const t = k / 14 * Math.PI * 2 + 0.2, r = R + 0.8 + (k % 2) * 0.3; b(Math.cos(t) * r, 0.12, Math.sin(t) * r, 0.05, 0xd8e8e0, { sy: 0.22 }); b(Math.cos(t) * r, 0.26, Math.sin(t) * r, 0.16, k % 3 ? 0x6ff0e0 : 0xc58cf0, { sy: 0.07, glow: 1.8 }); }
    const ob = new VoxelBuilder(new Rng(322)), og = new THREE.Group();
    ob.add(0, 0, 0, 0.34, 0xd8fff8, { glow: 3 }); for (const [x, y, z] of [[0.22, 0, 0], [-0.22, 0, 0], [0, 0.22, 0], [0, -0.22, 0], [0, 0, 0.22], [0, 0, -0.22]]) ob.add(x, y, z, 0.12, 0x6ff0e0, { glow: 2.4 });
    ob.build(og, { cast: false }); og.position.set(0, 1.3, 0); g.add(og);
    tick = (_dt, t) => { og.position.y = 1.3 + Math.sin(t * 1.6) * 0.12; og.rotation.y = t * 0.8; og.rotation.x = t * 0.5; };
  } else {
    for (let i = 0; i < 6; i++) b(rng.range(-2, 2), 0.05, rng.range(-2, 2), 0.3, 0x2e4a2a, { sy: 0.06 });
  }
  return finish(g, vb, tick, awake ? pointLight(0x8ff0e8, 5, 10, 0, 1.4, 0) : undefined);
}

/** 雷石荒原 避雷塔: a stone-and-iron spire with copper coil rings and a rod on top (~5.4 m).
 *  dormant: dark iron, green-stained copper, no light. awake: coils glow yellow, the rod tip blazes, sparks orbit the top. */
function rod(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(331), vb = new VoxelBuilder(rng), b = box(vb);
  const ST = [0x3a3434, 0x2b2626, 0x463e3a];
  for (let y = 0.2; y < 3.2; y += 0.4) { const w = 1.4 - y * 0.22; for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b(a * w / 4, y, c * w / 4, w / 2, rng.pick(ST), { sy: 0.4, jitter: 0.15 }); }
  b(0, 0.12, 0, 2.2, 0x4a4240, { sy: 0.24 });                                            // plinth
  for (let y = 3.2; y < 5.2; y += 0.2) b(0, y, 0, 0.16, 0x5a5a62);                       // iron rod
  for (const y of [1.2, 2.2, 3.4, 4.2]) {                                                // coil rings
    const r = y < 3 ? (1.4 - y * 0.22) / 2 + 0.12 : 0.28;          // just outside the tapering stone
    for (let a = 0; a < 12; a++) { const t = a / 12 * Math.PI * 2; b(Math.cos(t) * r, y, Math.sin(t) * r, 0.12, awake ? 0xffd25a : 0x5a8a6a, awake ? { glow: 2, sy: 0.1 } : { sy: 0.1 }); }
  }
  for (const [x, z] of [[1.0, 0.9], [-1.1, 0.7], [0.8, -1.0]]) for (let y = 0.1; y < 0.7; y += 0.2) b(x, y, z, 0.22, rng.pick(ST));   // broken stones round it
  b(0, 5.3, 0, 0.28, awake ? 0xfff6b0 : 0x6a6a72, awake ? { glow: 3 } : {});
  let tick: Tick | undefined;
  if (awake) {
    const sp = new VoxelBuilder(new Rng(332)), sg = new THREE.Group();
    for (let i = 0; i < 6; i++) { const t = i / 6 * Math.PI * 2; sp.add(Math.cos(t) * 0.5, (i % 2) * 0.25, Math.sin(t) * 0.5, 0.08, 0xfff0a0, { glow: 3 }); }
    sp.build(sg, { cast: false }); sg.position.y = 5.0; g.add(sg);
    tick = (_dt, t) => { sg.rotation.y = t * 3; sg.visible = Math.sin(t * 13) > -0.6; };
  }
  return finish(g, vb, tick, awake ? pointLight(0xffe07a, 6, 12, 0, 5.2, 0) : undefined);
}

/** 碎空之緣 觀景台: a stone platform (1.8 m) at the island's edge, stairs on the -z side, railing, a brass telescope looking out (+z).
 *  dormant: broken railing, telescope fallen over, no banner. awake: railing whole, telescope up, a gold banner and a glowing crystal brazier. */
function lookout(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(341), vb = new VoxelBuilder(rng), b = box(vb), H = 1.8;
  for (let x = -1.2; x <= 1.21; x += 0.6) for (let z = -1.2; z <= 1.21; z += 0.6) b(x, H / 2, z, 0.62, rng.pick([0x9aa0aa, 0x8a909a, 0xa8aeb8]), { sy: H, jitter: 0.12 });
  b(0, H + 0.04, 0, 3.0, 0x7a6a58, { sy: 0.08 });                                         // wooden deck top
  for (let i = 0; i < 6; i++) b(0, 0.15 + i * 0.3, -1.75 - i * 0 - (5 - i) * 0.32, 1.0, 0x8a909a, { sy: 0.3, sz: 0.34 }); // stairs (lowest step furthest out)
  for (let i = 0; i < 12; i++) {                                                           // railing round three sides
    const side = Math.floor(i / 4), k = i % 4 - 1.5, px = side === 0 ? -1.45 : side === 1 ? 1.45 : k * 0.8, pz = side === 2 ? 1.45 : k * 0.8;
    if (!awake && (i === 5 || i === 6 || i === 9)) continue;
    b(px, H + 0.45, pz, 0.12, 0x6a4a2e, { sy: 0.8 });
  }
  for (const [x, z, sx, sz] of [[-1.45, 0, 0.1, 3.0], [1.45, 0, 0.1, 3.0], [0, 1.45, 3.0, 0.1]] as const) {
    if (!awake && x === 1.45) { b(x, H + 0.8, -0.9, 0.1, 0x7a5232, { sx, sz: 1.2 }); continue; }   // only a stub of the right rail left
    b(x, H + 0.85, z, 0.1, 0x7a5232, { sx, sz });
  }
  if (awake) {
    for (let i = 0; i < 3; i++) b(0.5 + [-0.25, 0.25, 0][i], H + 0.5, 0.6 + [0, 0, -0.3][i], 0.06, 0x6a4a2e, { sy: 1.0 });  // tripod
    for (let i = 0; i < 5; i++) b(0.5, H + 1.05 + i * 0.03, 0.55 + i * 0.16, 0.14 - i * 0.008, i === 4 ? 0x9ad8ff : 0xc8a050); // brass tube, lens out front
    b(-1.1, H + 1.3, -1.1, 0.08, 0x5a3a22, { sy: 2.6 });                                   // banner pole
    for (let r = 0; r < 6; r++) for (let k = 0; k < 4; k++) b(-1.1 + 0.12 + k * 0.14, H + 2.4 - r * 0.14, -1.1, 0.14, r === 5 && k % 2 ? 0x1b140e : (k + r) % 2 ? 0xe8b048 : 0xd8a038, { sz: 0.04 });
    b(-1.0, H + 0.3, 1.0, 0.4, 0x5a5e68, { sy: 0.5 }); for (const [x, z] of [[-1.0, 1.0], [-0.92, 0.92], [-1.08, 1.06]]) b(x, H + 0.72, z, 0.14, 0xd8c8ff, { glow: 2.4, sy: 0.4 }); // crystal brazier
  } else {
    for (let i = 0; i < 5; i++) b(0.2 + i * 0.16, H + 0.12, 0.3 + i * 0.04, 0.13, 0x8a7040);   // telescope lying on the deck
    for (let i = 0; i < 3; i++) b(1.7 + i * 0.2, 0.1, 0.4 + i * 0.3, 0.12, 0x6a4a2e, { sy: 0.06, sz: 0.5 }); // fallen rail pieces
  }
  return finish(g, vb, undefined, awake ? pointLight(0xd8c8ff, 4, 9, -1, H + 1, 1) : undefined);
}

/** 風鈴丘陵 風車殘骸 rebuilt as a group so the sails can turn. (Replaces terrain.ts mill() — drop that bake when this is placed.)
 *  dormant: as before, one sail up and one broken, a fallen sail on the grass. awake: four patched sails turning, door lit, flour sacks. */
function mill(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(351), vb = new VoxelBuilder(rng), b = box(vb), s = 0.5;
  // footing: stone carried 3 m down so the tower meets the slope instead of hanging over it (12/16 使用者回報浮空)
  for (let y = -2.75; y < 0; y += s) for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) b(a * s, y, c * s, s, 0x7a7266);
  for (let y = s / 2; y < 3.6; y += s) for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
    if (!awake && y > 2.8 && Math.abs(a) + Math.abs(c) === 2 && rng.next() < 0.6) continue;
    if (y < 1.2 && a === 0 && c === -1) continue;                                         // doorway (faces -z, away from the sails)
    b(a * s, y, c * s, s, Math.round(y / s) % 3 === 0 ? 0x7a7266 : rng.pick([0x8f8b82, 0x9a968c]));
  }
  if (awake) {
    for (let x = -0.8; x <= 0.81; x += 0.4) b(x, 3.85, 0, 0.42, 0x8a4a2e, { sz: 1.7, sy: 0.3 }); b(0, 4.15, 0, 0.42, 0x8a4a2e, { sx: 1.0, sz: 1.2, sy: 0.3 }); // new roof
    b(0, 0.55, -0.76, 0.4, 0xffd890, { glow: 1.6, sy: 0.9, sz: 0.04 });
    for (const [x, z] of [[-1.1, -1.0], [-0.7, -1.2]]) { b(x, 0.25, z, 0.42, 0xe8dcc0, { sy: 0.5 }); b(x, 0.55, z, 0.2, 0xd8c8a0); } // flour sacks
  } else {
    for (let i = 0; i < 4; i++) b(1.6 + i * 0.32, 0.1, 1.2 + (i % 2) * 0.2, 0.26, 0x6d5238, { sy: 0.14 });
  }
  // the sails: their own group spinning about z at the hub
  const sv = new VoxelBuilder(new Rng(352)), sg = new THREE.Group();
  sv.add(0, 0, 0, 0.3, 0x4a3a2a);
  const arms = awake ? [0, 1, 2, 3] : [0, 2];
  for (const k of arms) {
    const t = k * Math.PI / 2 + Math.PI / 4, n = awake || k === 0 ? 6 : 3;
    for (let i = 1; i <= n; i++) {
      sv.add(Math.cos(t) * i * 0.3, Math.sin(t) * i * 0.3, 0, 0.12, 0x6d5238);
      if (i > 1) sv.add(Math.cos(t) * i * 0.3 - Math.sin(t) * 0.18, Math.sin(t) * i * 0.3 + Math.cos(t) * 0.18, 0.02, 0.24, awake ? (i % 2 ? 0xe8dcc0 : 0xd0c4a8) : 0x9a8a70, { sz: 0.03 }); // cloth
    }
  }
  sv.build(sg, { cast: true }); sg.position.set(0, 3.4, 0.85); g.add(sg);
  const tick: Tick | undefined = awake ? (dt) => { sg.rotation.z -= dt * 0.9; } : undefined;
  return finish(g, vb, tick);
}

/** 燈塔小屋 (歐拉): same tower as story.ts lighthouse(), with the lamp dark or lit. Lit: bright lamp, a slow sweeping beam, a warm light.
 *  Swap story.ts lighthouse() for buildLandmark('light', fixed) — dormant until 歐拉's 晶屑 quest is done. */
function lighthouse(awake: boolean) {
  const g = new THREE.Group(), rng = new Rng(71), vb = new VoxelBuilder(rng), b = box(vb);
  for (let y = 0; y < 4.5; y += 0.5) for (let a = 0; a < 12; a++) { const t = a / 12 * Math.PI * 2; if (y < 2 && a === 3) continue; b(Math.cos(t) * 1.5, y + 0.25, Math.sin(t) * 1.5, 0.82, rng.pick([0xb0ab9e, 0x9e998c, 0xc0bbae]), { sy: 0.5 }); }
  b(0, 4.65, 0, 3.4, 0x6a4a3a, { sy: 0.3 });
  b(0, 5.2, 0, 0.9, awake ? 0xffd25a : 0x5a6470, awake ? { glow: 2.8 } : {});            // the lamp: lit gold, or cold dark glass
  if (!awake) b(0.3, 5.35, 0.3, 0.3, 0x8a96a2);                                         // cracked pane glint
  for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) b(x, 5.2, z, 0.12, 0x3a2a22, { sy: 0.8 });
  b(0, 5.85, 0, 1.4, 0x6a4a3a, { sy: 0.3 });
  for (let i = 0; i < 4; i++) b(1.9 + (i % 2) * 0.2, 1.4, -0.6 + i * 0.35, 0.18, 0x7aa84a, { sy: 0.5 });
  let tick: Tick | undefined;
  if (awake) {
    const bv = new VoxelBuilder(new Rng(72)), bg = new THREE.Group();
    for (let i = 1; i <= 7; i++) { bv.add(i * 0.55, 0, 0, 0.5, 0xfff0b0, { glow: 1.4, sy: 0.18 + i * 0.05, sz: 0.18 + i * 0.05 }); bv.add(-i * 0.55, 0, 0, 0.5, 0xfff0b0, { glow: 1.4, sy: 0.18 + i * 0.05, sz: 0.18 + i * 0.05 }); }
    const mg = bv.build(bg, { cast: false }); bg.position.y = 5.2; g.add(bg);
    for (const m of mg.userData.mats as THREE.Material[]) { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; }
    tick = (_dt, t) => { bg.rotation.y = t * 0.5; };
  }
  return finish(g, vb, tick, awake ? pointLight(0xffd27a, 8, 18, 0, 5.3, 0) : undefined);
}

// ---------------------------------------------------------------- daily glow nodes (press F once a day)
/** A daily glow node. lit = can be picked today; picked = dim until next morning. Bigger than the plain decoration of the same zone so it reads as "something to press F on". */
export function buildNode(kind: NodeKind, lit: boolean, seed = 1): THREE.Group {
  const g = new THREE.Group(), rng = new Rng(400 + seed), vb = new VoxelBuilder(rng), b = box(vb);
  let light: THREE.PointLight | undefined, tick: Tick | undefined;
  if (kind === 'shroom') {
    // 發光菇叢: a mossy mound with 6 mushrooms, one big; caps cyan with pale spots (dim: grey-teal, no glow)
    b(0, 0.08, 0, 1.3, 0x2e4a2a, { sy: 0.16 }); b(0, 0.18, 0, 0.8, 0x3e6a3a, { sy: 0.1 });
    const caps = lit ? [0x6ff0e0, 0x8ff8ee, 0xc58cf0] : [0x4a6a68, 0x56706e, 0x5e5468];
    for (let i = 0; i < 6; i++) {
      const big = i === 0, a = i * 1.15, r = big ? 0 : 0.35 + (i % 2) * 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r, h = big ? 0.75 : rng.range(0.25, 0.45), w = big ? 0.6 : rng.range(0.22, 0.32);
      b(x, 0.2 + h / 2, z, big ? 0.14 : 0.07, 0xd8e8e0, { sy: h });
      b(x, 0.2 + h + 0.06, z, w, big ? caps[0] : rng.pick(caps), lit ? { sy: 0.12, glow: 1.9 } : { sy: 0.12 });
      if (big) { b(x, 0.2 + h + 0.16, z, w * 0.6, caps[1], lit ? { sy: 0.08, glow: 2 } : { sy: 0.08 }); for (const [dx, dz] of [[0.18, 0.05], [-0.12, 0.16], [0.02, -0.2]]) b(x + dx, 0.2 + h + 0.13, z + dz, 0.07, lit ? 0xf4fff8 : 0x8a9a98, lit ? { glow: 2.4 } : {}); }
    }
    if (lit) light = pointLight(0x6ff0e0, 2.5, 6, 0, 1, 0);
  } else if (kind === 'pillar') {
    // 雷紋石柱: a 2.4 m black pillar with a zigzag crack running round it and a crown of rough stones (dim: crack dull ochre)
    const s = 0.3;
    for (let y = s / 2; y < 2.4; y += s) for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b(a * s / 2, y, c * s / 2, s, rng.pick([0x2b2626, 0x3a3434, 0x332d2d]));
    }
    // the zigzag crack: a bright inlaid strip on the front and right faces, stepping side to side as it climbs
    for (let i = 0; i < 8; i++) {
      const y = 0.25 + i * 0.27, o = (i % 2 ? 0.14 : -0.14), col = lit ? 0xf2d45a : 0x6a5a3a, op = lit ? { glow: 2.4, sy: 0.3 } : { sy: 0.3 };
      b(o, y, s + 0.02, 0.1, col, { ...op, sz: 0.04 }); b(s + 0.02, y + 0.13, -o, 0.1, col, { ...op, sx: 0.04 });
      if (i < 7) { b(0, y + 0.14, s + 0.02, 0.38, col, { ...op, sy: 0.07, sz: 0.04 }); }
    }
    for (const [x, z] of [[0.35, 0.2], [-0.3, 0.35], [0.1, -0.38]]) b(x, 2.45, z, 0.2, 0x3a3434);
    b(0, 0.1, 0, 1.3, 0x4a4240, { sy: 0.2 });
    if (lit) {
      light = pointLight(0xffe07a, 3, 7, 0, 1.6, 0);
      const sp = new VoxelBuilder(new Rng(410 + seed)), sg = new THREE.Group();
      for (let i = 0; i < 4; i++) sp.add(Math.cos(i * 1.57) * 0.5, i * 0.5, Math.sin(i * 1.57) * 0.5, 0.07, 0xfff0a0, { glow: 3 });
      sp.build(sg, { cast: false }); sg.position.y = 0.6; g.add(sg);
      tick = (_dt, t) => { sg.rotation.y = t * 2.2; sg.visible = Math.sin(t * 11 + seed) > -0.3; };
    }
  } else {
    // 晶刺叢: a big crystal cluster, 7 spikes up to 1.6 m (dim: matte grey-blue)
    const pal = lit ? (seed % 3 === 0 ? [0xb79cf5, 0xd8c8ff] : [0x8fe3f2, 0xd8f6ff]) : [0x6a7480, 0x8a929c];
    b(0, 0.06, 0, 1.2, 0x545a66, { sy: 0.12 });
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + rng.next() * 0.4, lean = i === 0 ? 0 : 0.22 + (i % 3) * 0.06, h = i === 0 ? 1.6 : rng.range(0.6, 1.2), w = i === 0 ? 0.26 : 0.18;
      for (let y = 0.08; y < h; y += 0.13) b(Math.cos(a) * (0.06 + y * lean), y, Math.sin(a) * (0.06 + y * lean), w * (1 - y / h * 0.55), y > h * 0.6 ? pal[1] : pal[0], lit ? { glow: 1.7 } : { jitter: 0.06 });
    }
    if (lit) light = pointLight(0x9fe8ff, 2.5, 6, 0, 1, 0);
  }
  return finish(g, vb, tick, light);
}

/** Call once per frame for every placed landmark / node group. */
export function tickProps(groups: Iterable<THREE.Object3D>, dt: number, t: number) {
  for (const g of groups) (g.userData.tick as Tick | undefined)?.(dt, t);
}
