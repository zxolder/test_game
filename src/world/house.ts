import * as THREE from 'three';
import { Rng, vnoise } from '../core/rng';
import { VoxelBuilder, setFade } from '../core/voxel';
import { addCollider, dropColliders, surfaces } from './collision';

// 舊屋: the previous contract-keeper's timber house, the camp landmark (planning spec 「舊屋修復規格 v1」).
// Lv0 broken: boarded windows and door, a hole in the roof, cold lamps, grime and moss, debris by the door; you can't go in.
// Lv1 (chapter 1): ground floor repaired: 1F windows lit, the door open, inside a bed, a desk with the diary, a fireplace,
// and the stairs boarded up (2F is chapter 2). 2F windows stay boarded and the roof hole stays until Lv2.
// Lv2+ are the later chapters: 2F lit and its stairs open (Lv2), the roof patched (Lv3), the flag and every window lit (Lv4).
// Walking in fades the front wall, the 2F floor and the roof (cutaway); production drives the camera.
export const HOUSE = { x0: 4, x1: 12, z0: -10, z1: -4 };
export const inHouse = (x: number, z: number, m = 0) => x > HOUSE.x0 - m && x < HOUSE.x1 + m && z > HOUSE.z0 - m && z < HOUSE.z1 + m;

function leafBall(vb: VoxelBuilder, rng: Rng, cx: number, cy: number, cz: number, r: number, s: number) {
  for (let x = -r; x <= r; x += s) for (let y = -r; y <= r; y += s) for (let z = -r; z <= r; z += s) {
    const d = Math.hypot(x, y * 1.15, z) + (vnoise(cx + x * 1.3, cz + z * 1.3 + y) - .5) * s * 1.6;
    if (d > r || d < r - s * 1.8) continue;
    vb.add(cx + x, cy + y, cz + z, s, rng.pick([0x5f9a30, 0x447a26]));
  }
}

export interface House {
  update(dt: number, p: THREE.Vector3): void;
  /** rebuild for a repair level 0–4 (cheap: about 2k boxes) */
  setLevel(lv: number): void;
  readonly level: number;
  /** door passable (Lv1+ and no raid on): program line, raid lock */
  door(open: boolean): void;
}
/** where things are, for prompts and interaction (world x/z; y is the floor) */
export const HOUSE_SPOTS = {
  door: { x: 8, z: -3.5 },       // stand here: F 進屋 / the repair card
  inside: { x: 8, z: -5.2 },     // just inside the door
  bed: { x: 5.3, z: -7.0 },      // R 睡覺
  desk: { x: 10.25, z: -7.0 },   // F 讀日記 (stand at the chair)
  stairs: { x: 6.0, z: -9.0 },   // blocked below Lv2: 「2 樓還沒修好（第 2 章）」
  fire: { x: 10.75, z: -8.4 },
};

const STONE = [0x8c8a84, 0x7c7a74, 0x9c9a92], PLASTER = 0xeee4cc, GRIME = [0xc8bc9e, 0xb4a888, 0xd8ccb0], TIMBER = 0x5a3a22, WOOD = 0x8a5a34;
const BOARD = [0x8a6a48, 0x7a5c3c, 0x9a7650], DARK = 0x1c1612, GLASS_LIT = 0xffd890, MOSS = [0x4e7a2a, 0x3e6a24, 0x5f8a30];

export function buildHouse(scene: THREE.Scene, lv = 1): House {
  surfaces.push(
    { x0: 6, x1: 10, z0: -9.5, z1: -8.5, solid: true, h: x => 0.25 * (Math.min(9, Math.floor((x - 6) / 0.4)) + 1) },
    { x0: 4.5, x1: 11.5, z0: -9.5, z1: -4.5, solid: false, h: (x, z) => (x >= 6 && x < 10 && z < -8.5) ? null : 2.5 },
  );
  // walls, stairs and the 2F colliders never change
  addCollider('camp', 4, 12, -10, -9.5, 0, 2.5); addCollider('camp', 4, 4.5, -10, -4, 0, 2.5); addCollider('camp', 11.5, 12, -10, -4, 0, 2.5);
  addCollider('camp', 4, 7, -4.5, -4, 0, 2.5); addCollider('camp', 9, 12, -4.5, -4, 0, 2.5);
  addCollider('camp', 6, 9.65, -8.56, -8.44, 2.5, 3.4); addCollider('camp', 5.92, 6.08, -9.5, -8.5, 2.5, 3.4);
  addCollider('camp', 4, 12, -10, -9.5, 2.5, 4.5); addCollider('camp', 4, 4.5, -10, -4, 2.5, 4.5); addCollider('camp', 11.5, 12, -10, -4, 2.5, 4.5); addCollider('camp', 4, 12, -4.5, -4, 2.5, 4.5);
  addCollider('camp', 10.1, 11.5, -7.5, -4.9, 2.5, 3.2); addCollider('camp', 4.6, 5.4, -5.4, -4.6, 2.5, 3.2); addCollider('camp', 4.6, 5.4, -9.4, -8.6, 2.5, 3.5);

  const lampLight = new THREE.PointLight(0xffb060, 4, 7, 1.6); lampLight.position.set(9.6, 1.7, -3.5); scene.add(lampLight);
  const in1 = new THREE.PointLight(0xffc488, 6, 9, 1.4); in1.position.set(7.5, 2.0, -6.5); scene.add(in1);
  const in2 = new THREE.PointLight(0xffc488, 5, 8, 1.4); in2.position.set(7.5, 4.1, -6.2); scene.add(in2);
  const hearth = new THREE.PointLight(0xff8a3a, 3, 5, 1.6); hearth.position.set(10.75, .7, -8.4); scene.add(hearth);

  let groups: THREE.Group[] = [], front!: THREE.Group, upper!: THREE.Group, roof!: THREE.Group, level = -1;

  function make(L: number) {
    for (const g of groups) { g.removeFromParent(); g.traverse(o => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) m.dispose(); }); for (const m of g.userData.mats ?? []) (m as THREE.Material).dispose(); }
    dropColliders('house');
    const rng = new Rng(4242);
    const vbBase = new VoxelBuilder(rng), vbFront = new VoxelBuilder(rng), vbUpper = new VoxelBuilder(rng), vbRoof = new VoxelBuilder(rng), vbLamp = new VoxelBuilder(rng);
    const lit1 = L >= 1, lit2 = L >= 2, roofOk = L >= 3;
    // grime: Lv0 everywhere, Lv1 only upstairs; moss climbs the stone footing until Lv1
    const wallC = (y: number, frame: boolean) => {
      if (y < .5) return !lit1 && rng.chance(.3) ? rng.pick(MOSS) : rng.pick(STONE);
      if (frame) return TIMBER;
      const dirty = y < 2.5 ? !lit1 : !lit2;
      return dirty && rng.chance(.35) ? rng.pick(GRIME) : PLASTER;
    };
    /** a window hole on a wall facing z (front, nx = 0) or x (sides): boards when shut, warm panes with a cross when lit */
    const pane = (vb: VoxelBuilder, cx: number, cy: number, cz: number, alongX: boolean, w: number, h: number, lit: boolean) => {
      const o = (u: number, v: number, d: number, sx: number, sy: number, sz: number, c: number, glow?: number) =>
        vb.add(alongX ? cx + u : cx + d, cy + v, alongX ? cz + d : cz + u, 1, c, { sx: alongX ? sx : sz, sy, sz: alongX ? sz : sx, glow, jitter: .04 });
      if (lit) {
        o(0, 0, 0, w, h, .06, GLASS_LIT, 2.2);
        o(0, 0, .05, .08, h, .06, TIMBER); o(0, 0, .05, w, .08, .06, TIMBER);
      } else {
        o(0, 0, 0, w, h, .06, DARK);
        // three planks, a little crooked (offset ends), nailed past the frame
        [-.32, .02, .34].forEach((v, i) => o((i - 1) * .06, v * h, .07, w + .22, .16, .07, BOARD[i]));
        o(-w / 2 + .05, -.3 * h, .12, .05, .05, .05, 0x3a3230); o(w / 2 - .08, .34 * h, .12, .05, .05, .05, 0x3a3230);
      }
    };
    // 1F floor
    for (let x = 4.25; x < 12; x += .5) for (let z = -9.75; z < -4; z += .5)
      vbBase.add(x, -.08, z, .5, (Math.round(z * 2) % 2) ? 0xa8743e : 0x98662f, { sy: .2 });
    // 1F walls
    for (let y = .25; y < 2.5; y += .5) {
      for (let x = 4.25; x < 12; x += .5) {
        const corner = x === 4.25 || x === 11.75, top = y === 2.25;
        vbBase.add(x, y, -9.75, .5, wallC(y, corner || top));
        const door = x > 7 && x < 9 && y < 2;
        const winX = (x > 4.9 && x < 6.1) || (x > 9.9 && x < 11.1);
        const win = winX && y > .9 && y < 1.9;
        if (!door && !win) vbFront.add(x, y, -4.25, .5, wallC(y, corner || top || x === 6.75 || x === 9.25 || (winX && y === .75)));
      }
      for (let z = -9.25; z < -4.5; z += .5) {
        const win = z > -7.6 && z < -6.4 && y > .9 && y < 1.9;
        if (!win) for (const x of [4.25, 11.75]) vbBase.add(x, y, z, .5, wallC(y, y === 2.25 || (z > -7.6 && z < -6.4 && y === .75)));
      }
    }
    // 1F windows: front two, the two sides
    pane(vbFront, 5.5, 1.5, -4.22, true, 1.1, .9, lit1); pane(vbFront, 10.5, 1.5, -4.22, true, 1.1, .9, lit1);
    pane(vbBase, 4.22, 1.5, -7, false, 1.1, .9, lit1); pane(vbBase, 11.78, 1.5, -7, false, 1.1, .9, lit1);
    // door: Lv0 shut and boarded with debris on the step; Lv1 open leaf
    vbFront.add(8, .03, -3.85, .5, 0x9c9a92, { sx: 2.2, sy: .1, sz: .5 });
    if (!lit1) {
      vbFront.add(8, 1, -4.25, .5, 0x5e3c22, { sx: 1.9, sy: 2, sz: .1 });
      for (let x = 7.2; x < 8.9; x += .4) vbFront.add(x, 1, -4.2, .5, 0x6a4628, { sx: .06, sy: 1.96, sz: .06 });
      [[.55, 0], [1.25, 1], [1.7, 2]].forEach(([y, i]) => vbFront.add(8 + (i - 1) * .08, y, -4.13, .5, BOARD[i], { sx: 2.3, sy: .2, sz: .08 }));
      vbFront.add(8, 1.95, -4.15, .5, 0x3a3230, { sx: .5, sy: .08, sz: .04 }); // rusted latch bar
      // debris: a fallen plank, broken tiles, stones
      vbFront.add(7.4, .14, -3.3, .5, BOARD[0], { sx: 1.4, sy: .1, sz: .22 });
      for (const [x, z] of [[8.7, -3.4], [9.0, -3.1], [6.8, -3.0], [9.4, -3.5]]) vbFront.add(x, .08, z, .2, rng.pick([0x3a5688, 0x31497a, ...STONE]), { sy: .1 });
      addCollider('house', 7, 9, -4.45, -4.05, 0, 2.2);
    } else vbBase.add(7.05, 1, -3.55, .5, 0x6e4426, { sx: .12, sy: 2, sz: .95 });
    // stairs, boarded below Lv2
    for (let i = 0; i < 10; i++) {
      const top = .25 * (i + 1), x = 6.2 + .4 * i;
      vbBase.add(x, top / 2, -9, .5, i % 2 ? 0x7a4e2c : 0x86582f, { sx: .4, sy: top, sz: 1 });
      vbBase.add(x, top - .03, -9, .5, 0xb4844a, { sx: .42, sy: .06, sz: 1.04 });
    }
    if (!lit2) {
      for (const [y, i, dx] of [[.35, 0, 0], [.8, 1, .04], [1.25, 2, -.03]] as const) vbBase.add(6.05 + dx, y, -9, .5, BOARD[i], { sx: .07, sy: .18, sz: 1.15 });
      vbBase.add(6.02, .62, -8.55, .5, 0x6a4628, { sx: .1, sy: 1.25, sz: .1 }); vbBase.add(6.02, .62, -9.45, .5, 0x6a4628, { sx: .1, sy: 1.25, sz: .1 });
      vbBase.add(6.12, 1.0, -9, .5, 0xe8d8b0, { sx: .03, sy: .26, sz: .4 }); // a note pinned on: 「2 樓還沒修好」
      vbBase.add(6.13, 1.08, -9, .5, 0x8a6a48, { sx: .03, sy: .03, sz: .28 }); vbBase.add(6.13, .98, -9.04, .5, 0x8a6a48, { sx: .03, sy: .03, sz: .2 });
      addCollider('house', 5.6, 10.1, -9.55, -8.42, 0, 2.6); // the whole flight, not only its foot (no stepping on from the side)
    }
    // ---- 1F room: bed (left), desk with the diary (right, under the side window), hearth (back right), rug, bookshelf ----
    // bed
    vbBase.add(5.3, .22, -7, .5, 0x6e4426, { sx: 1.15, sy: .36, sz: 2.2 });
    vbBase.add(5.3, .44, -7, .5, lit1 ? 0xf0ece0 : 0xb8ae98, { sx: 1.05, sy: .12, sz: 2.1 });
    vbBase.add(5.3, .5, -6.55, .5, lit1 ? 0x3a6aa8 : 0x5a6070, { sx: 1.12, sy: .1, sz: 1.35 }); // quilt
    for (let z = -7.1; z < -5.9; z += .3) vbBase.add(5.3, .56, z, .5, lit1 ? 0x5a8ac8 : 0x6a7080, { sx: 1.13, sy: .02, sz: .08 }); // quilt stitches
    vbBase.add(5.3, .56, -7.8, .5, lit1 ? 0xffffff : 0xc8c0b0, { sx: .75, sy: .14, sz: .38 }); // pillow
    vbBase.add(5.3, .6, -8.14, .5, 0x5a3a22, { sx: 1.2, sy: .9, sz: .1 }); // headboard
    addCollider('house', 4.7, 5.9, -8.2, -5.85, 0, .7);
    // desk + chair + the diary
    vbBase.add(11.0, .76, -7, .5, WOOD, { sx: .9, sy: .08, sz: 1.5 });
    for (const [ox, oz] of [[-.38, -.68], [.38, -.68], [-.38, .68], [.38, .68]]) vbBase.add(11 + ox, .36, -7 + oz, .1, 0x6a4024, { sy: .72 });
    vbBase.add(11.0, .55, -7.45, .5, 0x7a4e2c, { sx: .8, sy: .22, sz: .5 }); // drawer
    vbBase.add(11.0, .6, -7.45, .5, 0xd8b060, { sx: .1, sy: .04, sz: .04 });
    vbBase.add(10.25, .45, -7, .5, 0x7a4e2c, { sx: .45, sy: .08, sz: .45 }); vbBase.add(10.06, .78, -7, .1, 0x7a4e2c, { sx: .08, sy: .62, sz: .45 }); // chair
    vbBase.add(10.95, .82, -6.95, .5, 0x6a2a1a, { sx: .44, sy: .04, sz: .6 }); // diary cover
    vbBase.add(10.95, .845, -7.1, .5, 0xf4ead0, { sx: .4, sy: .02, sz: .26 }); vbBase.add(10.95, .845, -6.8, .5, 0xf4ead0, { sx: .4, sy: .02, sz: .26 });
    for (let k = 0; k < 3; k++) vbBase.add(10.95 - .1 + k * .1, .86, -7.1, .5, 0x8a7a68, { sx: .02, sy: .01, sz: .18 }); // writing
    vbBase.add(11.25, .87, -6.45, .14, lit1 ? 0xfff0c0 : 0xd8d0c0, lit1 ? { glow: 3, sy: .12 } : { sy: .12 }); // candle
    vbBase.add(11.3, .84, -7.55, .5, 0x2a2a3a, { sx: .1, sy: .1, sz: .1 }); // ink pot
    addCollider('house', 10.5, 11.5, -7.8, -6.2, 0, 1);
    // hearth in the back wall, under the chimney
    for (const [x, y] of [[10.3, .5], [11.2, .5], [10.3, 1], [11.2, 1]]) vbBase.add(x, y, -9.25, .5, rng.pick(STONE), { sx: .3, sz: .5 });
    vbBase.add(10.75, 1.35, -9.22, .5, rng.pick(STONE), { sx: 1.3, sy: .3, sz: .56 });
    vbBase.add(10.75, 1.53, -9.05, .5, TIMBER, { sx: 1.5, sy: .08, sz: .45 }); // mantel
    vbBase.add(10.75, .62, -9.44, .5, DARK, { sx: .62, sy: 1.0, sz: .1 }); // soot-black firebox
    vbBase.add(10.75, .05, -8.85, .5, 0x5a5650, { sx: 1.2, sy: .1, sz: .4 }); // hearthstone
    if (lit1) {
      for (const [x, h, c] of [[10.62, .32, 0xff8a2a], [10.8, .42, 0xffb040], [10.92, .26, 0xff6a20], [10.75, .2, 0xfff0a0]] as const) vbBase.add(x, .12 + h / 2, -9.3, .12, c, { glow: 3, sy: h });
      vbBase.add(10.75, .14, -9.22, .5, 0x4a2a16, { sx: .56, sy: .08, sz: .14 }); // log
    } else vbBase.add(10.75, .12, -9.25, .5, 0x6a6660, { sx: .5, sy: .06, sz: .3 }); // cold ash
    vbBase.add(10.45, 1.66, -9.05, .12, 0xd8b060, { sy: .18 }); vbBase.add(11.05, 1.64, -9.05, .1, 0x7a9ac8, { sy: .14 }); // things on the mantel
    addCollider('house', 10.1, 11.4, -9.5, -8.75, 0, 1.6);
    // bookshelf by the front right, rug in the middle
    for (let y = .3; y < 2.2; y += .45) vbBase.add(11.2, y, -5.2, .5, y < .4 ? 0x5a3a22 : 0x6e4426, { sx: .5, sy: .08, sz: 1.2 });
    for (let y = .55; y < 2; y += .45) for (let z = -5.7; z < -4.75; z += .16) vbBase.add(11.15, y + .08, z, .12, rng.pick([0xb03a2e, 0x2e5a9a, 0x3a7a3a, 0xd8b060]), { sy: rng.range(.2, .32), sz: .12 });
    addCollider('house', 10.9, 11.5, -5.8, -4.6, 0, 2.2);
    for (let x = 7; x < 9.6; x += .25) for (let z = -7.4; z < -5; z += .25) {
      const edge = x < 7.2 || x > 9.3 || z < -7.3 || z > -5.2;
      vbBase.add(x + .125, .035, z + .125, .25, edge ? 0xd8b060 : ((Math.floor(x * 4) + Math.floor(z * 4)) % 2 ? 0xa02a2a : 0x8a2024), { sy: .03, jitter: .05 });
    }
    if (!lit1) for (let k = 0; k < 7; k++) vbBase.add(rng.range(6.5, 10), .06, rng.range(-8, -5.5), .25, rng.pick([0x3a5688, 0x7c7a74, 0x5a4a3a]), { sy: .08 }); // fallen tiles inside
    // 2F slab (hole above stairs)
    for (let x = 4.75; x < 11.5; x += .5) for (let z = -9.25; z < -4.5; z += .5) {
      if (x > 6 && x < 10 && z < -8.5) continue;
      vbUpper.add(x, 2.42, z, .5, (Math.round(x * 2) % 2) ? 0xa8743e : 0x98662f, { sy: .16 });
    }
    for (let x = 4.75; x < 11.5; x += 2) vbUpper.add(x, 2.29, -7, .5, TIMBER, { sx: .25, sy: .12, sz: 5 });
    for (const x of [6.1, 7.3, 8.5, 9.6]) vbUpper.add(x, 2.95, -8.5, .1, 0x6a4024, { sy: .9 });
    vbUpper.add(7.85, 3.38, -8.5, .1, 0x7a4e2c, { sx: 3.6, sy: .1, sz: .12 });
    vbUpper.add(6.0, 2.95, -9.0, .1, 0x6a4024, { sy: .9 }); vbUpper.add(6.0, 3.38, -9.0, .1, 0x7a4e2c, { sy: .1, sz: 1 });
    // 2F walls and windows
    for (let y = 2.75; y < 4.5; y += .5) {
      const band = y === 2.75 || y === 4.25;
      for (let x = 4.25; x < 12; x += .5) {
        const corner = x === 4.25 || x === 11.75;
        vbUpper.add(x, y, -9.75, .5, wallC(y, corner || band));
        const winX = (x > 4.9 && x < 6.1) || (x > 9.9 && x < 11.1) || (x > 7.4 && x < 8.6);
        if (!(winX && (y === 3.25 || y === 3.75))) vbFront.add(x, y, -4.25, .5, wallC(y, corner || band));
      }
      for (let z = -9.25; z < -4.5; z += .5) {
        const win = z > -7.6 && z < -6.4 && (y === 3.25 || y === 3.75);
        if (!win) for (const x of [4.25, 11.75]) vbUpper.add(x, y, z, .5, wallC(y, band));
      }
    }
    for (const x of [5.5, 8, 10.5]) pane(vbFront, x, 3.5, -4.22, true, 1.1, .95, lit2);
    pane(vbUpper, 4.22, 3.5, -7, false, 1.1, .95, lit2); pane(vbUpper, 11.78, 3.5, -7, false, 1.1, .95, lit2);
    // 2F furniture (the study comes in chapter 2): a dusty old bed, candle, plant
    vbUpper.add(10.75, 2.7, -6.2, .5, 0x6e4426, { sx: 1.2, sy: .4, sz: 2.4 });
    vbUpper.add(10.75, 2.95, -6.2, .5, lit2 ? 0xf0ece0 : 0xb8ae98, { sx: 1.1, sy: .14, sz: 2.3 });
    vbUpper.add(10.75, 3.0, -5.85, .5, lit2 ? 0xb8302a : 0x7a5a50, { sx: 1.16, sy: .12, sz: 1.5 });
    vbUpper.add(11.25, 3.2, -7.45, .5, 0x6e4426, { sx: .2, sy: .8, sz: .1 });
    vbUpper.add(5, 2.8, -5, .5, 0x7a4e2c, { sx: .6, sy: .6, sz: .6 }); vbUpper.add(5, 3.16, -5, .12, lit2 ? 0xffd890 : 0xd8d0c0, lit2 ? { glow: 4, sy: .16 } : { sy: .16 });
    vbUpper.add(5, 2.75, -9, .4, 0xa0583a);
    if (lit2) leafBall(vbUpper, rng, 5, 3.2, -9, .4, .2); else for (const [dx, dz] of [[-.1, 0], [.1, .05]]) vbUpper.add(5 + dx, 3.05, -9 + dz, .1, 0x7a6a3a, { sy: .3 }); // a dried-up plant
    // roof, with a hole over the front-left until Lv3 (exposed rafters, a few slipped tiles on the slope)
    const hole = (x: number, j: number) => !roofOk && x > 5.6 && x < 7.9 && j >= 9 && j <= 11;
    for (let j = 0; j < 14; j++) {
      const z = -10.25 + .5 * j, Lr = Math.min(j, 13 - j);
      for (let x = 3.75; x < 12.5; x += .5) {
        const edge = x === 3.75 || x === 12.25;
        if (hole(x, j)) { if ((x * 2) % 2 === 0) vbRoof.add(x, 4.25 + .5 * Lr, z, .5, 0x3a2a20, { sx: .14 }); continue; } // rafter
        const c = Lr === 6 ? 0x2a3c62 : edge ? 0x2c406a : rng.pick([0x3a5688, 0x46649a, 0x31497a, 0x4e6ea6]);
        vbRoof.add(x, 4.75 + .5 * Lr, z, .5, !roofOk && !edge && rng.chance(.12) ? rng.pick([0x5a6a6a, 0x4a5a3a]) : c); // weathered / mossy tiles
        if (Lr > 0) vbRoof.add(x, 4.25 + .5 * Lr, z, .5, 0x3a2a20);
      }
      for (let y = 4.75; y < 4.75 + .5 * Lr - .01; y += .5) for (const x of [4.25, 11.75]) vbRoof.add(x, y, z, .5, (y + .25) % 1 === 0 ? TIMBER : PLASTER);
    }
    if (!roofOk) for (const [x, j] of [[6.0, 12], [7.4, 12.6], [8.6, 12.4]]) { const z = -10.25 + .5 * j; vbRoof.add(x, 4.75 + .5 * Math.min(j, 13 - j) + .02, z, .5, 0x31497a, { sy: .2 }); }
    for (let y = 5.25; y < 9; y += .5) for (const [ox, oz] of [[0, 0], [.5, 0], [0, .5], [.5, .5]]) vbRoof.add(10.25 + ox, y, -8.75 + oz, .5, rng.pick(STONE));
    if (lit1) for (let k = 0; k < 3; k++) vbRoof.add(10.5 + (k - 1) * .12, 9.3 + k * .35, -8.5, .18, 0xb8b0a8, { glow: .6 }); // chimney smoke puffs
    // Lv4: the flag on the roof ridge
    if (L >= 4) { vbRoof.add(4.6, 9.2, -7, .1, 0x5a3a22, { sy: 2.2 }); vbRoof.add(5.1, 9.95, -7, .5, 0xb8302a, { sx: .9, sy: .55, sz: .05 }); vbRoof.add(5.1, 9.95, -6.98, .5, 0xffd25a, { sx: .3, sy: .3, sz: .05 }); }
    // door lantern: cold and cracked at Lv0
    vbLamp.add(9.6, 1.95, -3.85, .5, 0x2a2220, { sx: .3, sy: .06, sz: .3 });
    vbLamp.add(9.6, 1.78, -3.85, .2, lit1 ? 0xffc070 : 0x5a5648, lit1 ? { glow: 4 } : {});
    vbLamp.add(9.6, 2.08, -4.0, .08, 0x2a2220, { sz: .3 });
    // moss and vines on the footing / corners while it is abandoned
    if (!lit1) for (let k = 0; k < 26; k++) { const side = k % 3, x = side === 0 ? rng.range(4.2, 11.8) : side === 1 ? 4.05 : 11.95, z = side === 0 ? -4.05 : rng.range(-9.8, -4.2); vbBase.add(x, rng.range(.05, 1.4), z, .14, rng.pick(MOSS), { sy: rng.range(.14, .5) }); }
    const base = vbBase.build(scene); front = vbFront.build(scene); upper = vbUpper.build(scene); roof = vbRoof.build(scene);
    groups = [base, front, upper, roof, vbLamp.build(scene)];
    // lightBudget owns .visible, so a dark house is intensity 0
    lampLight.intensity = lit1 ? 4 : 0; in2.intensity = lit2 ? 5 : 0;
    level = L;
  }
  make(lv);
  let flick = 0, doorOpen = true;
  return {
    get level() { return level; },
    door(o: boolean) { if (o === doorOpen) return; doorOpen = o; dropColliders('house-door'); if (!o) addCollider('house-door', 7, 9, -4.5, -3.9, 0, 2.5); },
    setLevel(n: number) { if (n !== level) make(n); },
    update(dt, p) {
      const inside = level >= 1 && inHouse(p.x, p.z, -.3);
      setFade(roof, inside ? 0 : 1, dt);
      setFade(front, inside ? 0 : 1, dt);
      setFade(upper, inside && p.y < 2 ? 0 : 1, dt);
      in1.intensity = level < 1 ? 0 : inside ? 7 : 3;
      flick += dt; hearth.intensity = level < 1 ? 0 : 2.6 + Math.sin(flick * 9) * .35 + Math.sin(flick * 23) * .2;
    },
  };
}
