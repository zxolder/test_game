import * as THREE from 'three';
import { Rng, hash2, vnoise } from '../core/rng';
import { VoxelBuilder, setFade } from '../core/voxel';
import { addCollider, dropColliders, surfaces } from './collision';

// The timber house from the HD-2D prototype. It becomes the first camp building.
export const HOUSE = { x0: 4, x1: 12, z0: -10, z1: -4 };
export const inHouse = (x: number, z: number, m = 0) => x > HOUSE.x0 - m && x < HOUSE.x1 + m && z > HOUSE.z0 - m && z < HOUSE.z1 + m;

function leafBall(vb: VoxelBuilder, rng: Rng, cx: number, cy: number, cz: number, r: number, s: number) {
  for (let x = -r; x <= r; x += s) for (let y = -r; y <= r; y += s) for (let z = -r; z <= r; z += s) {
    const d = Math.hypot(x, y * 1.15, z) + (vnoise(cx + x * 1.3, cz + z * 1.3 + y) - .5) * s * 1.6;
    if (d > r || d < r - s * 1.8) continue;
    vb.add(cx + x, cy + y, cz + z, s, rng.pick([0x5f9a30, 0x447a26]));
  }
}

/** Old house spec v1: the previous contract master's house, repaired one floor per chapter (Lv1 = 1F). */
export const HOUSE_BED = { x: 5.15, z: -8.2 }, HOUSE_DESK = { x: 6.75, z: -6.25 }, HOUSE_DOOR = { x: 8, z: -3.4 };
export interface House {
  update(dt: number, p: THREE.Vector3): void;
  /** 0 = broken (boarded up, door shut), 1+ = 1F repaired */
  level(lv: number): void;
  /** door passable (Lv1 and no raid on) */
  door(open: boolean): void;
}

export function buildHouse(scene: THREE.Scene): House {
  const rng = new Rng(4242);
  surfaces.push(
    { x0: 6, x1: 10, z0: -9.5, z1: -8.5, solid: true, h: x => 0.25 * (Math.min(9, Math.floor((x - 6) / 0.4)) + 1) },
    { x0: 4.5, x1: 11.5, z0: -9.5, z1: -4.5, solid: false, h: (x, z) => (x >= 6 && x < 10 && z < -8.5) ? null : 2.5 },
  );
  const vbBase = new VoxelBuilder(rng), vbFront = new VoxelBuilder(rng), vbUpper = new VoxelBuilder(rng), vbRoof = new VoxelBuilder(rng), vbLamp = new VoxelBuilder(rng);
  const STONE = [0x8c8a84, 0x7c7a74, 0x9c9a92], PLASTER = 0xeee4cc, TIMBER = 0x5a3a22, WOOD = 0x8a5a34;
  const wallC = (y: number, frame: boolean) => y < .5 ? rng.pick(STONE) : frame ? TIMBER : PLASTER;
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
  addCollider('camp', 4, 12, -10, -9.5, 0, 2.5); addCollider('camp', 4, 4.5, -10, -4, 0, 2.5); addCollider('camp', 11.5, 12, -10, -4, 0, 2.5);
  addCollider('camp', 4, 7, -4.5, -4, 0, 2.5); addCollider('camp', 9, 12, -4.5, -4, 0, 2.5);
  // door frame step & open door leaf
  vbFront.add(8, .03, -3.85, .5, 0x9c9a92, { sx: 2.2, sy: .1, sz: .5 });
  vbBase.add(7.05, 1, -3.55, .5, 0x6e4426, { sx: .12, sy: 2, sz: .95 });
  // stairs
  for (let i = 0; i < 10; i++) {
    const top = .25 * (i + 1), x = 6.2 + .4 * i;
    vbBase.add(x, top / 2, -9, .5, i % 2 ? 0x7a4e2c : 0x86582f, { sx: .4, sy: top, sz: 1 });
    vbBase.add(x, top - .03, -9, .5, 0xb4844a, { sx: .42, sy: .06, sz: 1.04 });
  }
  // 1F furniture
  vbBase.add(6.75, .78, -6.25, .5, WOOD, { sx: 1.6, sy: .1, sz: 1 });
  for (const [ox, oz] of [[-.7, -.4], [.7, -.4], [-.7, .4], [.7, .4]]) vbBase.add(6.75 + ox, .38, -6.25 + oz, .1, 0x6a4024, { sy: .76 });
  vbBase.add(6.6, .86, -6.2, .14, 0xffffff, { glow: 3, sy: .1 });
  vbBase.add(5.6, .45, -6.25, .5, 0x7a4e2c, { sx: .4, sy: .1, sz: .5 }); vbBase.add(5.45, .75, -6.25, .1, 0x7a4e2c, { sy: .6, sz: .5 });
  addCollider('camp', 5.9, 7.6, -6.75, -5.75, 0, 1);
  for (let y = .3; y < 2.2; y += .45) vbBase.add(11.2, y, -6, .5, y < .4 ? 0x5a3a22 : 0x6e4426, { sx: .5, sy: .08, sz: 1.4 });
  for (let y = .55; y < 2; y += .45) for (let z = -6.55; z < -5.4; z += .16) vbBase.add(11.15, y + .08, z, .12, rng.pick([0xb03a2e, 0x2e5a9a, 0x3a7a3a, 0xd8b060]), { sy: rng.range(.2, .32), sz: .12 });
  addCollider('camp', 10.9, 11.5, -6.8, -5.2, 0, 2.2);
  vbBase.add(10.9, .4, -4.95, .6, 0x7a5030, { sy: .8 }); vbBase.add(10.9, .7, -4.95, .62, 0x4a3a30, { sy: .06 }); addCollider('camp', 10.55, 11.25, -5.3, -4.5, 0, 1);
  for (let x = 7; x < 9.6; x += .25) for (let z = -7.4; z < -5; z += .25) {
    const edge = x < 7.2 || x > 9.3 || z < -7.3 || z > -5.2;
    vbBase.add(x + .125, .035, z + .125, .25, edge ? 0xd8b060 : ((Math.floor(x * 4) + Math.floor(z * 4)) % 2 ? 0xa02a2a : 0x8a2024), { sy: .03, jitter: .05 });
  }
  // 1F bed (old house Lv1: sleep here) along the west wall
  vbBase.add(5.15, .25, -8.2, .5, 0x6e4426, { sx: 1.1, sy: .5, sz: 2.1 });
  vbBase.add(5.15, .53, -8.2, .5, 0xf0ece0, { sx: 1.0, sy: .1, sz: 2.0 });
  vbBase.add(5.15, .58, -7.85, .5, 0x3a6a8a, { sx: 1.04, sy: .1, sz: 1.3 });
  vbBase.add(5.15, .62, -9.0, .5, 0xffffff, { sx: .7, sy: .12, sz: .35 });
  addCollider('camp', 4.5, 5.75, -9.3, -7.1, 0, .6);
  // stairs sealed until chapter 2: crossed planks at the foot, and a wall over the whole flight
  vbBase.add(6.05, .7, -9, .1, 0x8a6a44, { sy: 1.4, sz: 1.1 });
  vbBase.add(6.0, .55, -9, .1, 0x9a7a50, { sx: .12, sy: .14, sz: 1.2 });
  vbBase.add(6.0, 1.05, -9, .1, 0x9a7a50, { sx: .12, sy: .14, sz: 1.2 });
  for (const y of [.45, 1.15]) vbBase.add(8, y, -8.42, .1, 0x9a7a50, { sx: 4.1, sy: .16, sz: .08 });
  addCollider('house-stairs', 5.95, 10.1, -9.55, -8.4, 0, 2.6);
  // 2F slab (hole above stairs)
  for (let x = 4.75; x < 11.5; x += .5) for (let z = -9.25; z < -4.5; z += .5) {
    if (x > 6 && x < 10 && z < -8.5) continue;
    vbUpper.add(x, 2.42, z, .5, (Math.round(x * 2) % 2) ? 0xa8743e : 0x98662f, { sy: .16 });
  }
  for (let x = 4.75; x < 11.5; x += 2) vbUpper.add(x, 2.29, -7, .5, TIMBER, { sx: .25, sy: .12, sz: 5 });
  // railing
  for (const x of [6.1, 7.3, 8.5, 9.6]) vbUpper.add(x, 2.95, -8.5, .1, 0x6a4024, { sy: .9 });
  vbUpper.add(7.85, 3.38, -8.5, .1, 0x7a4e2c, { sx: 3.6, sy: .1, sz: .12 });
  vbUpper.add(6.0, 2.95, -9.0, .1, 0x6a4024, { sy: .9 }); vbUpper.add(6.0, 3.38, -9.0, .1, 0x7a4e2c, { sy: .1, sz: 1 });
  addCollider('camp', 6, 9.65, -8.56, -8.44, 2.5, 3.4); addCollider('camp', 5.92, 6.08, -9.5, -8.5, 2.5, 3.4);
  // 2F walls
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
  addCollider('camp', 4, 12, -10, -9.5, 2.5, 4.5); addCollider('camp', 4, 4.5, -10, -4, 2.5, 4.5); addCollider('camp', 11.5, 12, -10, -4, 2.5, 4.5); addCollider('camp', 4, 12, -4.5, -4, 2.5, 4.5);
  // 2F furniture: bed, nightstand candle, plant
  vbUpper.add(10.75, 2.7, -6.2, .5, 0x6e4426, { sx: 1.2, sy: .4, sz: 2.4 });
  vbUpper.add(10.75, 2.95, -6.2, .5, 0xf0ece0, { sx: 1.1, sy: .14, sz: 2.3 });
  vbUpper.add(10.75, 3.0, -5.85, .5, 0xb8302a, { sx: 1.16, sy: .12, sz: 1.5 });
  vbUpper.add(10.75, 3.05, -7.1, .5, 0xffffff, { sx: .8, sy: .14, sz: .4 });
  vbUpper.add(11.25, 3.2, -7.45, .5, 0x6e4426, { sx: .2, sy: .8, sz: .1 });
  addCollider('camp', 10.1, 11.5, -7.5, -4.9, 2.5, 3.2);
  vbUpper.add(5, 2.8, -5, .5, 0x7a4e2c, { sx: .6, sy: .6, sz: .6 }); vbUpper.add(5, 3.16, -5, .12, 0xffd890, { glow: 4, sy: .16 });
  vbUpper.add(5, 2.75, -9, .4, 0xa0583a); leafBall(vbUpper, rng, 5, 3.2, -9, .4, .2);
  addCollider('camp', 4.6, 5.4, -5.4, -4.6, 2.5, 3.2); addCollider('camp', 4.6, 5.4, -9.4, -8.6, 2.5, 3.5);
  // roof
  for (let j = 0; j < 14; j++) {
    const z = -10.25 + .5 * j, L = Math.min(j, 13 - j);
    for (let x = 3.75; x < 12.5; x += .5) {
      const edge = x === 3.75 || x === 12.25;
      vbRoof.add(x, 4.75 + .5 * L, z, .5, L === 6 ? 0x2a3c62 : edge ? 0x2c406a : rng.pick([0x3a5688, 0x46649a, 0x31497a, 0x4e6ea6]));
      if (L > 0) vbRoof.add(x, 4.25 + .5 * L, z, .5, 0x3a2a20);
    }
    for (let y = 4.75; y < 4.75 + .5 * L - .01; y += .5) for (const x of [4.25, 11.75]) vbRoof.add(x, y, z, .5, (y + .25) % 1 === 0 ? TIMBER : PLASTER);
  }
  for (let y = 5.25; y < 9; y += .5) for (const [ox, oz] of [[0, 0], [.5, 0], [0, .5], [.5, .5]]) vbRoof.add(10.25 + ox, y, -8.75 + oz, .5, rng.pick(STONE));
  // door lantern
  vbLamp.add(9.6, 1.95, -3.85, .5, 0x2a2220, { sx: .3, sy: .06, sz: .3 });
  vbLamp.add(9.6, 1.78, -3.85, .2, 0xffc070, { glow: 4 });
  vbLamp.add(9.6, 2.08, -4.0, .08, 0x2a2220, { sz: .3 });
  // Lv0 (broken): boards over the door and the front windows
  const vbBoards = new VoxelBuilder(rng);
  for (const [cx, w] of [[8, 2.3], [5.5, 1.4], [10.5, 1.4]] as [number, number][]) {
    const ys = cx === 8 ? [.45, 1.0, 1.55] : [1.15, 1.6];
    for (const y of ys) vbBoards.add(cx, y + rng.range(-.05, .05), -4.05, .5, rng.pick([0x8a6a44, 0x7a5a3a, 0x9a7a50]), { sx: w, sy: .22, sz: .1 });
  }
  for (const [x, z] of [[7.2, -4.0], [8.8, -4.0]]) vbBoards.add(x, 1, z, .1, 0x5a3a22, { sy: 2 });
  vbBase.build(scene); const houseFront = vbFront.build(scene), houseUpper = vbUpper.build(scene), houseRoof = vbRoof.build(scene);
  //, houseFront = vbFront.build(scene), houseUpper = vbUpper.build(scene), houseRoof = vbRoof.build(scene);
  const lamp = vbLamp.build(scene);
  const boards = vbBoards.build(scene);
  const lampLight = new THREE.PointLight(0xffb060, 4, 7, 1.6); lampLight.position.set(9.6, 1.7, -3.5); scene.add(lampLight);
  const in1 = new THREE.PointLight(0xffc488, 6, 9, 1.4); in1.position.set(7.5, 2.0, -6.5); scene.add(in1);
  const in2 = new THREE.PointLight(0xffc488, 5, 8, 1.4); in2.position.set(7.5, 4.1, -6.2); scene.add(in2);
  void hash2;
  let lv = 0, open = false;
  const doorCol = () => { dropColliders('house-door'); if (!open) addCollider('house-door', 7, 9, -4.5, -3.9, 0, 2.5); };
  doorCol();
  return {
    level(l) { lv = l; boards.visible = l < 1; lamp.visible = l >= 1; lampLight.visible = l >= 1; },
    door(o) { if (o !== open) { open = o; doorCol(); } },
    update(dt, p) {
      void lv;
      const inside = inHouse(p.x, p.z, -.3);
      setFade(houseRoof, inside ? 0 : 1, dt);
      setFade(houseFront, inside ? 0 : 1, dt);
      setFade(houseUpper, inside && p.y < 2 ? 0 : 1, dt);
      in1.intensity = inside ? 7 : 3;
    },
  };
}
