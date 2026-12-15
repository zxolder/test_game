import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';

// 菇林憶歌 (蘑菇少女任務線, planning spec 12/15) art: 薇拉小屋廢墟, 記憶孢子, the 蕈音 bloom effect.
// The big mushroom's looks live in nests.ts (Nests.shroomTree), 蕈音 / 菌林隱者 sprites in pixelBeast.ts ('shino').
// Builders return Groups in local metres: origin on the ground, +z = front (the side you walk up to).
// userData.tick(dt, t) animates; userData.light is a PointLight already parented.
type Tick = (dt: number, t: number) => void;

// ---------------------------------------------------------------- 薇拉小屋廢墟
/**
 * Vera's hut, a ruin in the outer ring of 螢菇林: 4 m x 3.4 m, stone footing, plank walls, the door facing +z.
 * The front half of the roof has fallen in (planks on the floor); glowing mushrooms grow up the walls.
 * Inside: the desk with the fungus-wrapped notebook (back left) and the stove 灶 with a pot (back right).
 * stoveLit = the soup is cooking / has been cooked (fire, warm light, steam). Spots for F prompts (local):
 * userData.desk, userData.stove ({x, z}); colliders are the caller's (walls run along the edges below).
 */
export function buildVeraHut(stoveLit = false): THREE.Group {
  const g = new THREE.Group(), rng = new Rng(77), vb = new VoxelBuilder(rng), b = (x: number, y: number, z: number, s: number, c: number, o = {}) => vb.add(x, y, z, s, c, o);
  const W = 2, D = 1.7, STONE = [0x7a7670, 0x6a6660, 0x8a857c], PLANK = [0x7a5a3a, 0x6a4c30, 0x5e4228], MOSS = [0x4e6a3a, 0x5a7a40];
  // footing and floor
  for (let x = -W; x <= W + 0.01; x += 0.4) for (const z of [-D, D]) b(x, 0.15, z, 0.42, rng.pick(STONE), { sy: 0.3, jitter: 0.12 });
  for (let z = -D + 0.4; z < D; z += 0.4) for (const x of [-W, W]) b(x, 0.15, z, 0.42, rng.pick(STONE), { sy: 0.3, jitter: 0.12 });
  b(0, 0.04, 0, 3.8, 0x5a4a36, { sz: 3.2, sy: 0.08 });
  for (let i = 0; i < 9; i++) b(rng.range(-1.7, 1.7), 0.09, rng.range(-1.4, 1.4), 0.3, rng.pick(MOSS), { sy: 0.03 });
  // walls: planks, broken off higher at the back and lower at the front; door gap on +z, a window on -x
  const wallH = (x: number, z: number) => z > 0 ? 1.0 + (Math.sin(x * 3.1) * 0.25) - Math.max(0, x) * 0.3 : 2.2 + Math.sin(x * 2.3 + z) * 0.12;
  for (let x = -W + 0.1; x < W; x += 0.2) {
    for (const z of [-D, D]) {
      if (z > 0 && Math.abs(x + 0.2) < 0.5) continue;                                   // the doorway
      const h = wallH(x, z); for (let y = 0.4; y < h; y += 0.3) b(x, y, z, 0.2, rng.pick(PLANK), { sy: 0.3, sz: 0.1, jitter: 0.08 });
    }
  }
  for (let z = -D + 0.1; z < D; z += 0.2) for (const x of [-W, W]) {
    const h = z > 0.3 ? 1.2 - z * 0.3 : 2.1;
    for (let y = 0.4; y < h; y += 0.3) {
      if (x < 0 && Math.abs(z + 0.5) < 0.35 && y > 1.0 && y < 1.6) continue;              // window
      b(x, y, z, 0.2, rng.pick(PLANK), { sy: 0.3, sx: 0.1, jitter: 0.08 });
    }
  }
  // door frame posts and a lintel stub, the door itself fallen inside
  for (const x of [-0.75, 0.35]) b(x, 1.0, D + 0.04, 0.16, 0x4a3622, { sy: 1.6 });
  b(-0.2, 1.75, D + 0.04, 0.16, 0x4a3622, { sx: 1.3 });
  b(-0.3, 0.12, D - 0.8, 0.9, 0x6a4c30, { sz: 1.4, sy: 0.08 });
  // roof: the back half still on its rafters (sloping up toward the ridge at z=0), the front half fallen in pieces
  for (let x = -W - 0.2; x <= W + 0.2; x += 0.3) for (let z = -D - 0.3; z < -0.1; z += 0.3) {
    if (rng.next() < 0.12) continue;                                                         // holes in the old roof
    b(x, 2.3 + (z + D + 0.3) * 0.45, z, 0.32, rng.pick([0x5a4a3a, 0x4e3e30, 0x66503a]), { sy: 0.1, jitter: 0.1 });
  }
  b(-0.4, 3.05, -0.05, 0.18, 0x3e2e20, { sx: 3.6 }); b(1.75, 2.5, 0.15, 0.18, 0x3e2e20, { sx: 1.1, sy: 0.18 });  // the ridge beam, its end snapped off
  for (const x of [-1.5, 0.9]) for (let k = 0; k < 18; k++) b(x + k * 0.01, 0.3 + k * 0.13, 1.35 - k * 0.075, 0.14, 0x4a3622);  // broken rafters leaning in from the front
  for (let i = 0; i < 7; i++) b(rng.range(-1.4, 1.4), 0.14, rng.range(0.2, 1.2), 0.3, rng.pick([0x5a4a3a, 0x4e3e30]), { sx: rng.range(0.6, 1.1), sy: 0.08, jitter: 0.2 });
  // desk with the notebook wrapped in fungus (back left)
  const desk = { x: -1.1, z: -1.15 };
  b(desk.x, 0.75, desk.z, 1.1, 0x6a4c30, { sy: 0.08, sz: 0.55 });
  for (const [dx, dz] of [[-0.45, -0.2], [0.45, -0.2], [-0.45, 0.2], [0.45, 0.2]]) b(desk.x + dx, 0.37, desk.z + dz, 0.07, 0x4a3622, { sy: 0.7 });
  b(desk.x + 0.05, 0.83, desk.z + 0.02, 0.36, 0x8a6a4a, { sy: 0.07, sz: 0.28 });                 // notebook
  for (const [dx, dz, c] of [[-0.12, -0.08, 0xeef4e4], [0.1, 0.07, 0xd8ecd0], [0.15, -0.1, 0xf4f8ee], [-0.05, 0.1, 0xe4f0dc]] as const)
    b(desk.x + 0.05 + dx, 0.88, desk.z + 0.02 + dz, 0.12, c, { sy: 0.05, glow: 1.1 });                               // white mycelium on it
  b(desk.x + 0.4, 0.85, desk.z - 0.12, 0.08, 0x7fae9a, { sy: 0.12 });                                             // a dried-up ink jar
  b(desk.x + 0.15, 0.25, desk.z + 0.6, 0.3, 0x5e4228, { sy: 0.5 });                                       // stool, knocked aside
  // shelf on the back wall with jars
  b(0, 1.4, -D + 0.16, 1.0, 0x5e4228, { sy: 0.06, sz: 0.25 });
  for (const [x, c] of [[-0.35, 0x8aa0a0], [-0.1, 0x9a8a6a], [0.15, 0x7a9a7a], [0.35, 0xa0907a]] as const) b(x, 1.53, -D + 0.16, 0.13, c, { sy: 0.2 });
  // the stove 灶 (back right): stone box, chimney through the roof, a pot on top
  const stove = { x: 1.25, z: -1.05 };
  for (let y = 0.2; y < 0.8; y += 0.2) for (const [dx, dz] of [[-0.25, -0.2], [0.25, -0.2], [-0.25, 0.2], [0.25, 0.2]]) b(stove.x + dx, y, stove.z + dz, 0.26, rng.pick(STONE), { jitter: 0.1 });
  b(stove.x, 0.35, stove.z + 0.42, 0.3, 0x1e1a18, { sy: 0.24, sz: 0.04 });                                       // fire mouth
  for (let y = 0.9; y < 3.4; y += 0.25) b(stove.x + 0.2, y, stove.z - 0.32, 0.24, rng.pick(STONE), { jitter: 0.06 });
  b(stove.x - 0.05, 0.98, stove.z + 0.05, 0.38, 0x3a3634, { sy: 0.26 }); b(stove.x - 0.05, 1.12, stove.z + 0.05, 0.42, 0x2e2a28, { sy: 0.06 }); // pot
  let light: THREE.PointLight | undefined, tick: Tick | undefined;
  if (stoveLit) {
    b(stove.x - 0.06, 0.32, stove.z + 0.44, 0.12, 0xffb03a, { glow: 2.6 }); b(stove.x + 0.07, 0.36, stove.z + 0.44, 0.1, 0xffe27a, { glow: 2.8 });
    b(stove.x - 0.05, 1.13, stove.z + 0.05, 0.32, 0x9affd0, { sy: 0.04, glow: 1.6 });                                             // glowing soup
    light = new THREE.PointLight(0xffb060, 3, 6, 1.6); light.position.set(stove.x, 0.6, stove.z + 0.5);
  } else {
    b(stove.x, 0.26, stove.z + 0.43, 0.2, 0x6a6460, { sy: 0.06 });                                               // cold ash
  }
  // glowing mushrooms up the walls (cyan / violet like the forest), little shelf brackets on the outside too
  const caps = [0x6ff0e0, 0x8ff8ee, 0xc58cf0];
  for (let i = 0; i < 16; i++) {
    const side = i % 4, t = rng.range(-0.85, 0.85), y = rng.range(0.4, 1.7), c = rng.pick(caps);
    const [x, z, nx, nz] = side === 0 ? [t * W, -D, 0, 1] : side === 1 ? [W, t * D, -1, 0] : side === 2 ? [-W, t * D, 1, 0] : [t * W, D, 0, -1];
    if (side === 3 && y > wallH(x, D) - 0.1) continue;
    const w = rng.range(0.14, 0.26); for (const k of [1, -1]) b(x + nx * k * 0.12, y, z + nz * k * 0.12, w, c, { sy: 0.06, glow: 1.6 });
  }
  for (let i = 0; i < 8; i++) { const a = rng.range(0, 6.28), r = rng.range(2.3, 3.1); b(Math.cos(a) * r, 0.12, Math.sin(a) * r, 0.08, 0xd8e8e0, { sy: 0.24 }); b(Math.cos(a) * r, 0.27, Math.sin(a) * r, 0.24, rng.pick(caps), { sy: 0.08, glow: 1.4 }); }
  vb.build(g, { cast: true });
  if (stoveLit) {
    // steam curling out of the pot
    const sv = new VoxelBuilder(new Rng(78)), sg = new THREE.Group();
    for (let i = 0; i < 6; i++) sv.add(0, i * 0.18, 0, 0.12, 0xf4fff8, { glow: 0.8 });
    const mg = sv.build(sg, { cast: false }); sg.position.set(stove.x, 1.15, stove.z); g.add(sg);
    for (const m of mg.userData.mats as THREE.Material[]) { m.transparent = true; m.opacity = 0.45; m.depthWrite = false; }
    tick = (_dt, t) => { sg.children.forEach(c => { c.position.x = Math.sin(t * 2) * 0.05; }); sg.rotation.y = t; sg.scale.y = 0.9 + Math.sin(t * 3) * 0.1; if (light) light.intensity = 2.6 + Math.sin(t * 13) * 0.3 + Math.sin(t * 7.3) * 0.3; };
  }
  if (tick) g.userData.tick = tick;
  if (light) { g.add(light); g.userData.light = light; }
  g.userData.desk = desk; g.userData.stove = stove;
  return g;
}

// ---------------------------------------------------------------- 記憶孢子
/**
 * One memory spore: a pale green light ball (0.3 m) floating 1.1 m up, a slow halo, three motes orbiting it and a faint
 * light column so it reads in daylight from ~25 m. No PointLight (5 of them on screen). Call pick(g) style removal yourself;
 * userData.burst(scene) is not provided: use spawnShinoBloom(..., 'spore') for the pickup flash.
 */
export function buildMemorySpore(seed = 1): THREE.Group {
  const g = new THREE.Group(), core = new THREE.Group(), vb = new VoxelBuilder(new Rng(500 + seed));
  vb.add(0, 0, 0, 0.2, 0xd8ffd0, { glow: 1.5 });
  for (const [x, y, z] of [[0.12, 0, 0], [-0.12, 0, 0], [0, 0.12, 0], [0, -0.12, 0], [0, 0, 0.12], [0, 0, -0.12]]) vb.add(x, y, z, 0.11, 0x8ef08a, { glow: 1.3 });
  vb.build(core, { cast: false }); core.position.y = 1.1; g.add(core);
  const orb = new VoxelBuilder(new Rng(510 + seed)), og = new THREE.Group();
  for (let i = 0; i < 3; i++) orb.add(Math.cos(i * 2.09) * 0.38, (i - 1) * 0.08, Math.sin(i * 2.09) * 0.38, 0.06, 0xd4ffc8, { glow: 2.4 });
  orb.build(og, { cast: false }); core.add(og);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshBasicMaterial({ color: 0x9af0a0, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
  core.add(halo);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.22, 3.2, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xa8f0a0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  col.position.y = 1.6; g.add(col);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.4, 16), new THREE.MeshBasicMaterial({ color: 0xb8ffb0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  const ph = seed * 1.7;
  g.userData.tick = ((_dt, t) => {
    core.position.y = 1.1 + Math.sin(t * 1.6 + ph) * 0.09; og.rotation.y = t * 1.3 + ph; og.rotation.z = Math.sin(t * 0.7) * 0.3;
    const p = 0.5 + 0.5 * Math.sin(t * 2.4 + ph); halo.scale.setScalar(0.9 + p * 0.25); (halo.material as THREE.MeshBasicMaterial).opacity = 0.12 + p * 0.12;
    (col.material as THREE.MeshBasicMaterial).opacity = 0.07 + p * 0.06; ring.scale.setScalar(0.9 + p * 0.3);
  }) as Tick;
  return g;
}

// ---------------------------------------------------------------- 蕈音 bloom (變身) and fade (力量消退)
/**
 * Square pixel-like particles + a ground ring + a light column, added to `scene` at `pos` (the beast's feet).
 *  'bloom' (2.0 s): the cloth strip burns into green light at cap height (0–0.6 s), the light gathers into a bright
 *    column (0.6–1.1 s, flash), then unfolds: ring on the ground, leaves and motes thrown outward (1.1–2.0 s).
 *    Swap the sprite to the girl form at userData.swapAt (1.1 s).
 *  'fade'  (1.4 s): motes pull in from around the girl to the cap, shrink to a point and wink out. Swap back at 0.7 s.
 *  'spore' (0.8 s): memory spore pickup: a soft green pop and motes rising.
 * Returns the effect's Group; call userData.tick(dt) every frame, it returns false (and removes itself) when finished.
 */
export function spawnShinoBloom(scene: THREE.Scene, pos: THREE.Vector3, kind: 'bloom' | 'fade' | 'spore' = 'bloom', capY = 0.55): THREE.Group {
  const g = new THREE.Group(); g.position.copy(pos); scene.add(g);
  const N = kind === 'spore' ? 40 : 140, rng = new Rng(Math.floor(pos.x * 31 + pos.z * 17) + (kind === 'fade' ? 7 : 0));
  const geo = new THREE.BufferGeometry(), P = new Float32Array(N * 3), C = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  pts.frustumCulled = false; g.add(pts);
  const GREEN = [new THREE.Color(0xf4fff0), new THREE.Color(0xc8ffb8), new THREE.Color(0x8ef08a), new THREE.Color(0x5ac870)], CLOTH = new THREE.Color(0x9ab0d0), LEAF = new THREE.Color(0x7aa04a);
  // particle state: [x, y, z, vx, vy, vz, born, life, colour index (-1 cloth, -2 leaf)]
  const S = Array.from({ length: N }, (_, i) => {
    const a = rng.range(0, Math.PI * 2), r = rng.range(0, 1);
    if (kind === 'spore') return [Math.cos(a) * 0.15, 1.1, Math.sin(a) * 0.15, Math.cos(a) * rng.range(0.3, 0.9), rng.range(0.6, 1.6), Math.sin(a) * rng.range(0.3, 0.9), rng.range(0, 0.15), rng.range(0.4, 0.7), i % 4];
    if (kind === 'fade') { const R = rng.range(0.6, 1.3); return [Math.cos(a) * R, rng.range(0.1, 1.4), Math.sin(a) * R, 0, 0, 0, rng.range(0, 0.5), rng.range(0.5, 0.8), i % 4]; }
    if (i < 50) return [Math.cos(a) * 0.32, capY + rng.range(-0.05, 0.05), Math.sin(a) * 0.32, 0, rng.range(0.4, 1.0), 0, rng.range(0, 0.55), rng.range(0.35, 0.6), i % 7 === 0 ? -1 : i % 3]; // the strip burning up
    const sp = rng.range(2.6, 5.2) * (0.5 + r * 0.5); return [0, capY + 0.3, 0, Math.cos(a) * sp, rng.range(0.4, 2.2), Math.sin(a) * sp, 1.1 + rng.range(0, 0.25), rng.range(0.6, 0.9), i % 5 === 0 ? -2 : i % 4];
  });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 4, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x5ac870, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  col.position.y = 2; g.add(col);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: 0xa8f0a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0xa8f0a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  ball.position.y = capY + 0.2; g.add(ball);
  const light = new THREE.PointLight(0x9af0a0, 0, 7, 1.6); light.position.y = 1; g.add(light);
  const dur = kind === 'bloom' ? 2.0 : kind === 'fade' ? 1.4 : 0.8;
  g.userData.swapAt = kind === 'bloom' ? 1.1 : kind === 'fade' ? 0.7 : -1;
  let t = 0;
  const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  g.userData.tick = (dt: number) => {
    t += dt;
    for (let i = 0; i < N; i++) {
      const s = S[i], age = t - s[6], live = age >= 0 && age < s[7];
      let x = 0, y = -99, z = 0;
      if (live) {
        if (kind === 'fade') { const k = sm(0, 1, age / s[7]); x = s[0] * (1 - k); z = s[2] * (1 - k); y = s[1] + (capY + 0.2 - s[1]) * k; }
        else { x = s[0] + s[3] * age; y = s[1] + s[4] * age - (kind === 'bloom' && i >= 50 ? 1.6 * age * age : 0); z = s[2] + s[5] * age; if (s[3]) { const d = Math.exp(-age * 1.6); x = s[0] + s[3] * (1 - d) / 1.6; z = s[2] + s[5] * (1 - d) / 1.6; } }
      }
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      const c = s[8] === -1 ? CLOTH : s[8] === -2 ? LEAF : GREEN[s[8] as number], f = live ? 1 - Math.max(0, age / s[7] - 0.6) / 0.4 : 0;
      C[i * 3] = c.r * f; C[i * 3 + 1] = c.g * f; C[i * 3 + 2] = c.b * f;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    const cm = col.material as THREE.MeshBasicMaterial, rm = ring.material as THREE.MeshBasicMaterial, bm = ball.material as THREE.MeshBasicMaterial;
    if (kind === 'bloom') {
      cm.opacity = sm(0.5, 1.0, t) * 0.4 * (1 - sm(1.2, 1.8, t)); col.scale.set(1 - sm(0.9, 1.15, t) * 0.4 + sm(1.15, 1.7, t) * 1.6, 1, 1 - sm(0.9, 1.15, t) * 0.4 + sm(1.15, 1.7, t) * 1.6);
      bm.opacity = sm(0.4, 1.05, t) * 0.75 * (1 - sm(1.05, 1.35, t)); ball.scale.setScalar(0.4 + sm(0.4, 1.05, t) * 0.9 + sm(1.05, 1.35, t) * 1.8);
      const rk = sm(1.1, 1.9, t); rm.opacity = (t > 1.1 ? 0.7 : 0) * (1 - rk); ring.scale.setScalar(0.3 + rk * 3.2);
      light.intensity = sm(0.3, 1.05, t) * 10 * (1 - sm(1.2, 2.0, t)) + 2;
    } else if (kind === 'fade') {
      bm.opacity = sm(0.4, 0.8, t) * (1 - sm(0.9, 1.3, t)); ball.scale.setScalar(1.4 - sm(0.6, 1.3, t) * 1.3);
      light.intensity = 4 * (1 - sm(0.6, 1.4, t));
    } else {
      bm.opacity = (1 - sm(0, 0.5, t)) * 0.9; ball.position.y = 1.1; ball.scale.setScalar(0.6 + sm(0, 0.5, t) * 1.6);
      rm.opacity = 0.5 * (1 - sm(0, 0.7, t)); ring.scale.setScalar(0.3 + sm(0, 0.7, t) * 1.5);
      light.intensity = 3 * (1 - sm(0, 0.8, t));
    }
    if (t >= dur) { scene.remove(g); geo.dispose(); for (const m of [pts, col, ring, ball]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } return false; }
    return true;
  };
  return g;
}

// ---------------------------------------------------------------- 螢菇林 big mushroom (the nest's centrepiece)
/** normal = old magenta; sleep = before quest step 5 (grey, droopy, no glow); rot = 腐傘之王 awake (grey-violet, glowing
 *  fog cracks); warm = after the quest (brown cap like 蕈音's, warm glowing spots and lamps under the gills) */
export type TreeLook = 'normal' | 'sleep' | 'rot' | 'warm';
const TREE: Record<TreeLook, { cap: number; spot: number; strand: number; glow?: number }> = {
  normal: { cap: 0x9a3a6a, spot: 0xf4ead8, strand: 0xe8dcc8 },
  sleep: { cap: 0x6c6870, spot: 0x8e8a86, strand: 0xa8a29a },
  rot: { cap: 0x5e4670, spot: 0x2e2438, strand: 0x8a7a96 },
  warm: { cap: 0xa8683e, spot: 0xffe2a8, strand: 0xf0e2c8, glow: 1.6 },
};
/** The 3 m cap (top at 5.4 m) and its hanging strands, centred on the stem (the stem itself is the nest's). */
export function buildShroomCap(look: TreeLook, seed = 1): THREE.Group {
  const T = TREE[look], cb = new VoxelBuilder(new Rng(23)), cr = new Rng(seed), drop = look === 'sleep' ? 0.35 : 0, U = 0.125;
  for (let a = 0; a < Math.PI * 2; a += 0.2) for (let r = 0; r < 3; r += 0.5) {
    const y = 5.4 - (r / 3) ** 2 * (1.1 + drop * 2) - drop * 0.3, spot = Math.round(a * 3 + r * 2) % 7 === 0;
    cb.add(Math.sin(a) * r, y, Math.cos(a) * r, 0.5, spot ? T.spot : T.cap, spot && T.glow ? { glow: T.glow } : {});
  }
  if (look === 'rot') for (let i = 0; i < 9; i++) { const a = cr.range(0, 6.28), r = cr.range(0.6, 2.8); cb.add(Math.sin(a) * r, 5.4 - (r / 3) ** 2 * 1.1 + 0.27, Math.cos(a) * r, 0.14, 0xb48cff, { glow: 1.4, sx: cr.range(0.5, 1.1) }); } // fog cracks
  if (look === 'warm') for (let i = 0; i < 10; i++) { const a = cr.range(0, 6.28), r = cr.range(0.8, 2.7); cb.add(Math.sin(a) * r, 4.45 - (r / 3) ** 2 * 1.1, Math.cos(a) * r, 0.18, 0xfff0b0, { glow: 2.0 }); }        // lamps under the gills
  for (let i = 0; i < 6; i++) { const a = cr.range(0, 6.28), r = cr.range(1, 2.8), L = cr.range(0.4, 1.2) + drop * 1.4; for (let d = 0; d < L; d += U) cb.add(Math.sin(a) * r, 4.3 - d - drop, Math.cos(a) * r, U, T.strand); }
  const g = new THREE.Group(); cb.build(g, { tex: true }); return g;
}

// ---------------------------------------------------------------- 薇拉的菌盆 (old house study, 憶歸 ritual)
/**
 * A cutting of the big mushroom in a clay pot, ~0.75 m tall, for a desk or the floor of the study.
 * awake = the cutting has woken (after the quest / during the 憶歸 ritual): spots and gill lamps glow warm, motes drift up.
 * Otherwise it looks like the sleeping tree: grey cap, no glow. A faded blue strip (the same cloth as 蕈音's) is tied round the pot.
 */
export function buildVeraPot(awake = false): THREE.Group {
  const g = new THREE.Group(), rng = new Rng(91), vb = new VoxelBuilder(rng), b = (x: number, y: number, z: number, s: number, c: number, o = {}) => vb.add(x, y, z, s, c, o);
  const CLAY = [0xa0603a, 0x8e5232, 0xb06c42], U = 0.06;
  for (let y = U / 2; y < 0.3; y += U) for (let a = 0; a < 14; a++) {             // the pot, flaring out to a rim
    const t = a / 14 * Math.PI * 2, r = 0.16 + y * 0.25;
    b(Math.cos(t) * r, y, Math.sin(t) * r, 0.08, y > 0.26 ? 0xc07a4e : rng.pick(CLAY), { jitter: 0.08 });
  }
  b(0, 0.27, 0, 0.36, 0x3a2a1c, { sy: 0.04 });                                     // soil
  for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; b(Math.cos(t) * 0.25, 0.15 + Math.sin(t) * 0.02, Math.sin(t) * 0.25, 0.06, 0x7f97b0); } // the cloth strip
  b(0.25, 0.1, 0.08, 0.05, 0x7f97b0, { sy: 0.12 }); b(0.26, 0.08, 0.02, 0.04, 0x7f97b0, { sy: 0.1 }); // its tails
  b(0, 0.44, 0, 0.07, 0xe8dcc8, { sy: 0.34 });                                     // stem
  const cap = awake ? 0xa8683e : 0x6c6870, spot = awake ? 0xffe2a8 : 0x8e8a86;
  for (let a = 0; a < Math.PI * 2; a += 0.35) for (let r = 0; r < 0.28; r += 0.06) {
    const s = Math.round(a * 3 + r * 30) % 5 === 0;
    b(Math.sin(a) * r, 0.68 - (r / 0.28) ** 2 * (awake ? 0.1 : 0.15), Math.cos(a) * r, 0.07, s ? spot : cap, s && awake ? { glow: 1.6 } : {});
  }
  for (const [x, z] of [[0.12, 0.05], [-0.08, 0.1], [0.02, -0.13]]) { b(x, 0.31, z, 0.025, 0xe8dcc8, { sy: 0.06 }); b(x, 0.35, z, 0.06, awake ? 0x8ef08a : 0x7a7670, awake ? { sy: 0.025, glow: 1.4 } : { sy: 0.025 }); } // sprouts in the soil
  let tick: Tick | undefined, light: THREE.PointLight | undefined;
  if (awake) {
    for (let i = 0; i < 5; i++) { const t = i * 1.26; b(Math.cos(t) * 0.17, 0.58, Math.sin(t) * 0.17, 0.04, 0xfff0b0, { glow: 2 }); } // lamps under the gills
    const mv = new VoxelBuilder(new Rng(92)), mg = new THREE.Group();
    for (let i = 0; i < 4; i++) mv.add(Math.cos(i * 1.6) * 0.18, i * 0.12, Math.sin(i * 1.6) * 0.18, 0.025, 0xd4ffc8, { glow: 2.4 });
    mv.build(mg, { cast: false }); mg.position.y = 0.75; g.add(mg);
    light = new THREE.PointLight(0xffd8a0, 1.2, 3, 1.6); light.position.y = 0.6;
    tick = (_dt, t) => { mg.rotation.y = t * 0.8; mg.position.y = 0.72 + ((t * 0.15) % 0.12); };
  }
  vb.build(g, { cast: true });
  if (tick) g.userData.tick = tick;
  if (light) { g.add(light); g.userData.light = light; }
  return g;
}
