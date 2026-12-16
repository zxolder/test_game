import * as THREE from 'three';
import { Rng, fbm, hash2, seedOf, vnoise } from '../core/rng';
import { VoxelBuilder, boxGeo, disposeGroup } from '../core/voxel';
import { U } from '../core/stage';
import { sinkPatch } from './sink';
import { addCollider, dropColliders } from './collision';
import { inHouse } from './house';
import { inside } from './island';
import { heightAt, steepness } from './height';
import { buildFoliage, Crown } from './pixelFoliage';
import { BiomeId, CAMP, biomeAt, biomeNear, waterAt } from './zones';

// The world is generated in square chunks around the player. Every chunk is deterministic
// (same coordinates → same trees), so walking away and back shows the same place.

export const CHUNK = 16;
const PROP_RADIUS = 3;  // chunks of ground + trees kept around the player
const GRASS_RADIUS = 2; // chunks that also get grass blades (the expensive part); the outer ring is thinner
const FULL = 11000, THIN = 4500; // blades per chunk near the player / in the outer grass ring
/** Area around the camp kept clear of trees. */
const CAMP_CLEAR = (x: number, z: number) => Math.hypot(x - 6, z - 6) < 16;

const LEAF = [0x9ccb4c, 0x7fb83e, 0x5f9a30, 0x447a26, 0x325f20];

// Per eco-zone look (terrain concept v1): ground colours, grass density / height / colours, flower colours.
interface Look { g: [number, number]; dens: number; hgt: number; ga: number; gb: number; fl: number[] }
const LOOK: Record<BiomeId, Look> = {
  camp: { g: [0x34541e, 0x527226], dens: 1, hgt: 1, ga: 0x56803a, gb: 0x8aac58, fl: [0xf6e2a0, 0xf2b8c6, 0xfaf4ea] },
  wind: { g: [0x56602a, 0x6e7832], dens: 1.1, hgt: 1.9, ga: 0x8a9c44, gb: 0xc9cf7a, fl: [0xdff3ff, 0xcfe7f2, 0xb8d8f0] },
  moss: { g: [0x26401a, 0x3c5c26], dens: 0.8, hgt: 0.9, ga: 0x3f6e35, gb: 0x7fae4a, fl: [0xfaf4ea] },
  lake: { g: [0x3a5a26, 0x50702e], dens: 0.9, hgt: 1, ga: 0x5f8a3a, gb: 0x8fb05a, fl: [0xf2b8c6, 0xfaf4ea] },
  shroom: { g: [0x161f1c, 0x222c24], dens: 0.3, hgt: 0.8, ga: 0x1f3a28, gb: 0x2f5a2c, fl: [] },
  thunder: { g: [0x7a6240, 0x8e7650], dens: 0.05, hgt: 0.6, ga: 0x8a7a4a, gb: 0xb5a46a, fl: [] },
  rim: { g: [0x5c626e, 0x767c88], dens: 0.03, hgt: 0.5, ga: 0x6c7280, gb: 0x8d93a0, fl: [] },
};
const ROCK = (rng: Rng, ny: number, b: BiomeId) => rng.pick(b === 'rim' ? (ny > 0.3 ? [0xb9c0c8, 0x8d93a0] : [0x6c7280, 0x545a66])
  : b === 'thunder' ? (ny > 0.3 ? [0x8f8b82, 0x8a7250] : [0x6f6c66, 0x5e5a52]) : (ny > 0.3 ? [0xa8a69c, 0x9a988c] : [0x7e7c74, 0x6e6c66]));
const waterMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false });
waterMat.onBeforeCompile = sh => {
  sh.uniforms.uTime = U.uTime;
  sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    'vec3 transformed = vec3(position); transformed.y += sin(uTime * 1.3 + position.x * .7 + position.z * .5) * .025;');
};
/** A small landmark per zone: 風車殘骸 in the wind hills (bearing 35°, 66 m out). */
export const MILL = { x: CAMP.x + Math.sin(0.61) * 66, z: CAMP.z - Math.cos(0.61) * 66 };

function leafBlob(vb: VoxelBuilder, rng: Rng, cx: number, cy: number, cz: number, r: number, s: number, color: (ny: number, nx: number, nz: number) => number, hole = 0.1) {
  for (let x = -r; x <= r; x += s) for (let y = -r; y <= r; y += s) for (let z = -r; z <= r; z += s) {
    const d = Math.hypot(x, y * 1.15, z) + (vnoise(cx + x * 1.3, cz + z * 1.3 + y) - 0.5) * s * 1.6;
    if (d > r || d < r - s * 1.8) continue;
    if (hash2(cx + x * 3.1 + y, cz + z * 2.7 - y) < hole) continue;
    vb.add(cx + x, cy + y, cz + z, s, color(y / r, x / r, z / r));
  }
}

/** Meadow / forest / dirt mix used by ground colour, grass density and tree placement. */
export const forestness = (x: number, z: number) => fbm(x * 0.025 + 40, z * 0.025 - 13);
export const dirtness = (x: number, z: number) => fbm(x * 0.06 - 7, z * 0.06 + 21);

export function swayMaterial(opts: THREE.MeshLambertMaterialParameters, flower = false) {
  const m = new THREE.MeshLambertMaterial(opts);
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uPlayer = U.uPlayer; sh.uniforms.uFlower = { value: flower ? 1 : 0 }; sh.uniforms.uSink = U.uSink;
    sh.vertexShader = 'uniform float uTime; uniform vec3 uPlayer; uniform float uFlower;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      mat3 sIm = mat3(instanceMatrix); vec3 ip = instanceMatrix[3].xyz;
      float wy = (sIm * position).y + (uFlower > 0.5 ? 0.45 : 0.); float k = clamp(wy / .8, 0., 1.5); k *= k;
      float wv = sin(uTime*1.7 + ip.x*.45 + ip.z*.3)*.5 + sin(uTime*2.9 + ip.x*1.3 - ip.z*.8)*.22;
      float gust = smoothstep(.35, 1., sin(uTime*.45 + ip.x*.07 - ip.z*.05)*.5+.5);
      vec2 b = vec2(1., .35) * (wv*.22 + gust*.45 + .12);
      vec2 dp = ip.xz - uPlayer.xz; float dl = length(dp);
      b += (dp / max(dl, .001)) * smoothstep(1.0, .15, dl) * smoothstep(1.4, .2, abs(uPlayer.y - ip.y)) * 1.1;
      vec3 bend = vec3(b.x, -.35 * length(b), b.y) * k;
      transformed += inverse(sIm) * bend;`);
    sinkPatch(sh, U.uSink);
    // blades carry an upward normal on both sides: don't flip it for back faces (they would go black)
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  return m;
}

const bladeGeo = (() => {
  const g = new THREE.BufferGeometry(), w = 0.07;
  const P = [-w, 0, 0, w, 0, 0, -w * 0.75, 0.4, 0, w * 0.75, 0.4, 0, -w * 0.4, 0.75, 0.02, w * 0.4, 0.75, 0.02, 0, 1, 0.05];
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(7).fill([0, 1, 0]).flat(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute([0.5, 0.5, 0.68, 0.68, 0.86, 0.86, 1.05].flatMap(v => [v, v, v * 0.92]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);
  return g;
})();
const grassMat = swayMaterial({ vertexColors: true, side: THREE.DoubleSide });
const flowerMat = swayMaterial({}, true);
const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
// 島心衰退: sunk ground is not drawn (sink.ts)
groundMat.onBeforeCompile = sh => sinkPatch(sh, U.uSink);
groundMat.customProgramCacheKey = () => 'ground-sink';
/** Grass shares geometry and materials between chunks, so only the instance buffers are freed. */
function dropGrass(g: THREE.Group) { g.children.forEach(m => (m as THREE.InstancedMesh).dispose()); g.removeFromParent(); }

interface Tree { x: number; z: number }

/**
 * Ground heights of one chunk sampled every 0.125 m (plus 1 m around it), filled once while the chunk is built.
 * Risers, ground vertices and grass read heights from here instead of running heightAt's noise
 * ~200 000 times per chunk (that was most of the hitch when a new chunk came into range).
 */
class HGrid {
  static readonly S = 0.125; static readonly M = 8; static readonly N = CHUNK / HGrid.S + 1 + HGrid.M * 2;
  readonly h = new Float32Array(HGrid.N * HGrid.N);
  constructor(readonly x0: number, readonly z0: number) {}
  /** fill one row at a time (the chunk build yields between rows) */
  *fill(): Generator<void> {
    const { S, M, N } = HGrid;
    for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) this.h[j * N + i] = heightAt(this.x0 + (i - M) * S, this.z0 + (j - M) * S); if ((j & 15) === 15) yield; }
  }
  /** height at any point in or near the chunk (exact on the 0.125 m lattice, bilinear between) */
  at(x: number, z: number) {
    const { S, M, N } = HGrid;
    const fx = (x - this.x0) / S + M, fz = (z - this.z0) / S + M;
    if (fx < 0 || fz < 0 || fx > N - 1 || fz > N - 1) return heightAt(x, z);
    const i = Math.min(N - 2, Math.floor(fx)), j = Math.min(N - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * N + i, h = this.h;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + N] * (1 - u) + h[k + N + 1] * u) * v;
  }
  /** same as height.ts steepness() */
  steep(x: number, z: number) { return (Math.abs(this.at(x + 0.375, z) - this.at(x - 0.375, z)) + Math.abs(this.at(x, z + 0.375) - this.at(x, z - 0.375))) / 0.75; }
}
interface Chunk { hg: HGrid; key: string; cx: number; cz: number; ground: THREE.Mesh; props: THREE.Group; grass?: THREE.Group; trees: Tree[]; foliage: THREE.Group; water?: THREE.Mesh }

export class Terrain {
  private chunks = new Map<string, Chunk>();
  private crowns: Crown[] = [];
  /** Circles kept free of grass and flowers (display areas, later camp plots). */
  readonly clearings: { x: number; z: number; r: number }[] = [];
  constructor(private scene: THREE.Scene) {}
  private cleared(x: number, z: number) { return this.clearings.some(c => Math.hypot(x - c.x, z - c.z) < c.r); }

  /** Free spot for spawning (not in a tree, rock, or the house). */
  isOpen(x: number, z: number): boolean {
    if (inHouse(x, z, 1.2) || inside(x, z) < 3 || waterAt(x, z).wet > 0) return false;
    const c = this.chunks.get(this.keyOf(x, z));
    if (!c) return false;
    return !c.trees.some(t => Math.hypot(x - t.x, z - t.z) < 1.3);
  }

  keyOf(x: number, z: number) { return `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`; }
  loadedChunks() { return [...this.chunks.values()].map(c => ({ cx: c.cx, cz: c.cz, key: c.key })); }

  /** chunk being built a slice at a time (one at a time: build() shares this.crowns) */
  private job?: { key: string; it: Generator<void, Chunk> };
  /** grass patch being planted a slice at a time */
  private grassJob?: { c: Chunk; it: Generator<void, THREE.Group> };
  private ring = new Map<string, number>();
  /** Share of the grass drawn (quality setting: 1 normal, lower on weak machines). */
  private grassScale = 1;
  setGrass(k: number) { this.grassScale = k; this.fitGrass(); }

  update(px: number, pz: number) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
    const want = new Set<string>();
    let far: { cx: number; cz: number; key: string; d: number } | undefined;
    this.ring.clear();
    for (let dz = -PROP_RADIUS; dz <= PROP_RADIUS; dz++) for (let dx = -PROP_RADIUS; dx <= PROP_RADIUS; dx++) {
      if (dx * dx + dz * dz > PROP_RADIUS * PROP_RADIUS + 1) continue;
      const cx = pcx + dx, cz = pcz + dz, key = `${cx},${cz}`;
      want.add(key);
      const ring = Math.max(Math.abs(dx), Math.abs(dz)); this.ring.set(key, ring);
      if (this.chunks.has(key)) continue;
      // the ground under and right around the player can't wait: build it now (finishing any half-built chunk first)
      if (ring <= 1) { this.finishJob(); if (!this.chunks.has(key)) this.chunks.set(key, this.runAll(this.build(cx, cz))); }
      else if (!far || dx * dx + dz * dz < far.d) far = { cx, cz, key, d: dx * dx + dz * dz };
    }
    // farther chunks are built a few milliseconds per frame (tick), nearest first
    if (!this.job && far) this.job = { key: far.key, it: this.build(far.cx, far.cz) };
    if (this.job && !want.has(this.job.key)) { dropColliders(this.job.key); this.job = undefined; } // walked away before it was done
    for (const [key, c] of this.chunks) if (!want.has(key)) {
      this.scene.remove(c.ground); c.ground.geometry.dispose();
      if (c.water) { this.scene.remove(c.water); c.water.geometry.dispose(); }
      disposeGroup(c.props); c.foliage.children.forEach(o => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose()); c.foliage.removeFromParent(); if (c.grass) dropGrass(c.grass);
      dropColliders(key);
      this.chunks.delete(key);
    }
    if (this.grassJob && !this.chunks.has(this.grassJob.c.key)) this.grassJob = undefined;
    this.fitGrass();
  }

  /** Grass is planted once per chunk at full density; the outer ring just draws the first part of it (same blades). */
  private fitGrass() {
    let next: Chunk | undefined, nr = 9;
    for (const c of this.chunks.values()) {
      const ring = this.ring.get(c.key) ?? 9;
      if (ring > GRASS_RADIUS) { if (c.grass) { dropGrass(c.grass); c.grass = undefined; } continue; }
      if (!c.grass) { if (ring < nr && this.grassJob?.c !== c) { next = c; nr = ring; } continue; }
      const m = c.grass.children[0] as THREE.InstancedMesh, n = c.grass.userData.n as number;
      m.count = Math.round(Math.min(n, ring <= 1 ? n : THIN) * this.grassScale);
    }
    // one patch at a time, nearest first; a half-planted patch is kept unless its chunk left the grass range
    if (next && (!this.grassJob || (this.ring.get(this.grassJob.c.key) ?? 9) > GRASS_RADIUS)) this.grassJob = { c: next, it: this.buildGrass(next) };
  }

  /** Spend up to `ms` milliseconds on chunks and grass still being built (call once a frame). */
  tick(ms = 3) {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (this.grassJob) {
        const r = this.grassJob.it.next();
        if (r.done) { const c = this.grassJob.c; this.grassJob = undefined; if (this.chunks.get(c.key) === c) { if (c.grass) dropGrass(c.grass); c.grass = r.value; this.fitGrass(); } else dropGrass(r.value); }
        continue;
      }
      if (this.job) {
        const r = this.job.it.next();
        if (r.done) { this.chunks.set(this.job.key, r.value); this.job = undefined; this.fitGrass(); }
        continue;
      }
      break;
    }
  }
  /** Load everything around a spot right away (start of the game, other views). */
  prime(px: number, pz: number) {
    for (let k = 0; k < 400; k++) { this.update(px, pz); if (!this.job && !this.grassJob) return; this.tick(1e4); }
  }
  private finishJob() { if (this.job) { const j = this.job; this.job = undefined; this.chunks.set(j.key, this.runAll(j.it)); } }
  private runAll<T>(it: Generator<void, T>): T { for (;;) { const r = it.next(); if (r.done) return r.value; } }

  private *build(cx: number, cz: number): Generator<void, Chunk> {
    const key = `${cx},${cz}`, x0 = cx * CHUNK, z0 = cz * CHUNK;
    const rng = new Rng(seedOf(cx, cz, 7));
    const hg = new HGrid(x0, z0), H = (x: number, z: number) => hg.at(x, z); yield* hg.fill();
    // ground
    const g = new THREE.PlaneGeometry(CHUNK, CHUNK, 32, 32); g.rotateX(-Math.PI / 2); g.translate(x0 + CHUNK / 2, 0, z0 + CHUNK / 2);
    const pos = g.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
    const forest = new THREE.Color(0x26401a), dirt = new THREE.Color(0x9c7a4e), dirtD = new THREE.Color(0x6e5436);
    const ca = new THREE.Color(), cb = new THREE.Color(), sand = new THREE.Color(0xa89868), bed = new THREE.Color(0x3a5a58);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), home = biomeAt(x, z), t = fbm(x * 0.15, z * 0.15);
      // average a few jittered zone samples so borders blend over a few metres instead of a hard line
      c.setRGB(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const L = LOOK[biomeNear(x, z, hash2(x * 1.7 + k * 13, z * 1.3 - k * 7))];
        c.add(ca.setHex(L.g[0]).lerp(cb.setHex(L.g[1]), t).multiplyScalar(0.25));
      }
      if (home === 'camp' || home === 'moss' || home === 'lake') c.lerp(forest, Math.max(0, forestness(x, z) - 0.5) * 1.6);
      if (home === 'moss' && vnoise(x * 0.4 + 9, z * 0.4) > 0.62) c.lerp(ca.setHex(0x5f7a30), 0.6);   // bright moss patches
      if (home === 'rim' && vnoise(x * 0.5, z * 0.5) > 0.6) c.lerp(ca.setHex(0x9aa0aa), 0.5);
      if (home === 'thunder' && vnoise(x * 0.6, z * 0.6 + 3) > 0.65) c.lerp(ca.setHex(0x5e4e36), 0.5);  // scorched patches
      const d = dirtness(x, z);
      if (d < 0.3 && (home === 'camp' || home === 'wind' || home === 'moss')) c.lerp(dirt.clone().lerp(dirtD, vnoise(x * 3, z * 3) * 0.6), Math.min(1, (0.3 - d) / 0.06));
      const w = waterAt(x, z);
      if (w.shore > 0) c.lerp(sand, Math.min(1, w.shore * 1.4) * 0.85);
      if (w.wet > 0) c.lerp(bed, w.wet);
      // past the rim the ground drops away into a rocky cliff
      const e = inside(x, z);
      if (e < 0.6) {
        const k = Math.min(1, (0.6 - e) / 1.2);
        c.lerp(new THREE.Color(vnoise(x * 2, z * 2) > 0.5 ? 0x6e6a62 : 0x585450), k);
        pos.setY(i, e < 0 ? Math.max(-60, e * 4 - 1.5 + (vnoise(x, z) - 0.5) * 2) : 0);
      } else {
        // sit under the terrace ledges, so the voxel riser blocks cover the step instead of a sloped triangle
        pos.setY(i, Math.min(H(x, z), H(x + 0.5, z), H(x - 0.5, z), H(x, z + 0.5), H(x, z - 0.5)));
        // terrace risers and ledges show bare earth and stone
        const st = hg.steep(x, z);
        if (st > 0.5) c.lerp(new THREE.Color(vnoise(x * 1.7, z * 1.7) > 0.45 ? 0x7a6450 : 0x8a8478), Math.min(1, (st - 0.5) * 1.5));
      }
      cols.set([c.r, c.g, c.b], i * 3);
      if ((i & 127) === 127) yield;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
    const ground = new THREE.Mesh(g, groundMat); ground.receiveShadow = true;

    // props on a jittered 4 m grid
    const vb = new VoxelBuilder(rng), trees: Tree[] = []; this.crowns = [];
    for (let gz = 0; gz < CHUNK; gz += 4) for (let gx = 0; gx < CHUNK; gx += 4) {
      if (gx === 0) yield;
      const x = x0 + gx + rng.range(0.6, 3.4), z = z0 + gz + rng.range(0.6, 3.4);
      if (CAMP_CLEAR(x, z) || this.cleared(x, z) || inside(x, z) < 2) { rng.next(); continue; }
      const f = forestness(x, z), roll = rng.next(), bi = biomeAt(x, z), w = waterAt(x, z), deco = rng.next();
      vb.yOff = heightAt(x, z);
      if (w.shore > 0.2) { if (w.wet > 0.4 && deco < 0.15) this.lily(vb, rng, x, z); continue; }
      const treeP = bi === 'moss' ? 0.2 + (f - 0.38) * 1.6 : bi === 'shroom' ? 0.7 : bi === 'camp' ? (f - 0.38) * 1.6 : bi === 'lake' ? (f - 0.45) * 1.2 : bi === 'wind' ? 0.03 : 0;
      const rockP = bi === 'rim' ? 0.55 : bi === 'thunder' ? 0.7 : 0.88;
      if (bi === 'thunder' && deco < 0.07) { this.pillar(vb, rng, x, z, key); trees.push({ x, z }); }
      else if (bi === 'thunder' && deco < 0.15) { this.deadTree(vb, rng, x, z, key); trees.push({ x, z }); }
      else if (bi === 'rim' && deco < 0.1) { this.crystal(vb, rng, x, z, key); trees.push({ x, z }); }
      else if (bi === 'moss' && deco < 0.06) { this.log(vb, rng, x, z, key); trees.push({ x, z }); }
      else if (roll < treeP) {
        this.tree(vb, rng, x, z, rng.range(0.8, 1.25) * (bi === 'shroom' ? rng.range(1.4, 1.8) : f > 0.55 && rng.next() < 0.45 ? 1.55 : 1), key); trees.push({ x, z });
        if (bi === 'shroom') this.shrooms(vb, rng, x, z, rng.int(2, 5));
      }
      else if (bi === 'shroom' && deco < 0.5) this.shrooms(vb, rng, x, z, rng.int(1, 4));
      else if (roll > 0.93 && bi !== 'thunder' && bi !== 'rim') this.crowns.push({ x, y: vb.yOff - 0.1, z, k: rng.range(0.8, 1.2), seed: Math.floor(rng.next() * 64), bush: true });
      else if (roll > rockP) {
        const r = rng.range(0.35, 0.8) * (bi === 'rim' || bi === 'thunder' ? 1.25 : 1);
        leafBlob(vb, rng, x, r * 0.45, z, r, 0.25, ny => ROCK(rng, ny, bi), 0);
        addCollider(key, x - r * 0.8, x + r * 0.8, z - r * 0.8, z + r * 0.8, vb.yOff, vb.yOff + r);
        trees.push({ x, z });
      }
    }
    // jagged rocks along the island rim, so the edge reads from a distance
    for (let i = 0; i < 40; i++) {
      const x = x0 + rng.next() * CHUNK, z = z0 + rng.next() * CHUNK, e = inside(x, z);
      if (e < 0.2 || e > 2.6) continue;
      const r = rng.range(0.4, 0.9);
      vb.yOff = heightAt(x, z);
      leafBlob(vb, rng, x, r * 0.4, z, r, 0.25, ny => ROCK(rng, ny, 'rim'), 0);
    }
    // the windmill is the art line's landmark model now (landmarks.ts); the chunk no longer bakes one
    void this.mill;
    vb.yOff = 0;
    // terrace risers and ledges as stacked voxel blocks: grass lip, earth, then stone further down
    const C = 0.25; // art direction: terrain detail at 0.25 m so ledges read as mossy rock, not big boxes
    for (let gz = 0; gz < CHUNK; gz += C) for (let gx = 0; gx < CHUNK; gx += C) {
      if (gx === 0 && (gz / C) % 4 === 0) yield;
      const x = x0 + gx + C / 2, z = z0 + gz + C / 2, hc = H(x, z);
      if (hc < 0.2) continue;
      const lo = Math.min(H(x + C, z), H(x - C, z), H(x, z + C), H(x, z - C));
      if (hc - lo < 0.22) continue;
      const top = hc, bot = Math.max(0, lo) - 0.1, rb = biomeAt(x, z), bare = rb === 'rim' || rb === 'thunder';
      const lip = rb === 'rim' ? [0x8d93a0, 0x9aa0aa, 0x7c828e] : rb === 'thunder' ? [0x8a7250, 0x9a8258, 0x7a6244] : rb === 'shroom' ? [0x24462f, 0x1f3a28, 0x2d4a34] : rb === 'wind' ? [0x8a9c44, 0x93a748, 0x7f9040] : [0x56803a, 0x4e7636, 0x628a40];
      vb.add(x, top - 0.03, z, C * 1.15, rng.pick(lip), { sy: 0.08, jitter: 0.3 });
      for (let y = top - 0.07; y > bot; y -= 0.2) {
        const s = Math.min(0.2, y - bot), depth = top - y, mossy = !bare && depth < 0.3 && rng.next() < 0.5;
        const col = mossy ? rng.pick([0x4e7636, 0x5c7a3a]) : depth < 0.45 ? rng.pick([0x7a5e44, 0x6e5440, 0x86684a]) : rng.pick([0x8a857c, 0x7a766e, 0x969086, 0x6e6a64]);
        vb.add(x + rng.range(-0.03, 0.03), y - s / 2, z + rng.range(-0.03, 0.03), C, col, { sy: s, jitter: 0.25 });
      }
    }
    yield;
    this.scene.add(ground);
    const props = vb.build(this.scene, { cutout: true });
    const foliage = buildFoliage(this.crowns); this.scene.add(foliage);
    const water = this.buildWater(x0, z0);
    return { hg, key, cx, cz, ground, props, trees, foliage, water };
  }

  private tree(_vb: VoxelBuilder, rng: Rng, tx: number, tz: number, k: number, key: string) {
    // art direction: the whole tree is one pixel-art billboard (trunk and crown drawn together)
    const y = heightAt(tx, tz);
    this.crowns.push({ x: tx, y: y - 0.05, z: tz, k, seed: Math.floor(rng.next() * 64), shaft: rng.next() < 0.3 });
    addCollider(key, tx - 0.4, tx + 0.4, tz - 0.4, tz + 0.4, y, y + 9);
  }

  /** 雷石荒原: a lightning-blackened stone pillar with glowing yellow cracks. */
  private pillar(vb: VoxelBuilder, rng: Rng, x: number, z: number, key: string) {
    const h = rng.int(5, 9) * 0.25, s = 0.25;
    for (let y = s / 2; y < h; y += s) for (const [a, b] of [[0, 0], [s, 0], [0, s], [s, s]]) {
      if (y > h - s * 2 && a + b > 0 && rng.next() < 0.5) continue;
      const crack = a === s && b === 0 && Math.round(y / s) % 3 === 1;
      vb.add(x + a - s / 2, y, z + b - s / 2, s, crack ? 0xf2d45a : rng.pick([0x2b2626, 0x3a3434, 0x332d2d]), crack ? { glow: 1.5 } : {});
    }
    addCollider(key, x - 0.35, x + 0.35, z - 0.35, z + 0.35, vb.yOff, vb.yOff + h);
  }
  private deadTree(vb: VoxelBuilder, rng: Rng, x: number, z: number, key: string) {
    const h = rng.range(1.2, 2), s = 0.16, col = () => rng.pick([0x8a8278, 0x7a7268, 0x6d665e]);
    for (let y = s / 2; y < h; y += s) vb.add(x, y, z, s, col());
    for (let k = 0; k < 3; k++) {
      const a = rng.range(0, 6.28), y0 = h * rng.range(0.45, 0.9);
      for (let i = 1; i <= 3; i++) vb.add(x + Math.cos(a) * i * s, y0 + i * s * 0.7, z + Math.sin(a) * i * s, s * 0.9, col());
    }
    addCollider(key, x - 0.2, x + 0.2, z - 0.2, z + 0.2, vb.yOff, vb.yOff + h);
  }
  /** 碎空之緣: a cluster of glowing crystal spikes. */
  private crystal(vb: VoxelBuilder, rng: Rng, x: number, z: number, key: string) {
    const c = rng.next() < 0.3 ? [0xb79cf5, 0xd8c8ff] : [0x8fe3f2, 0xd8f6ff];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + rng.next(), lean = 0.18 * i, h = rng.range(0.5, 1.1);
      for (let y = 0.06; y < h; y += 0.12) vb.add(x + Math.cos(a) * (0.08 + y * lean), y, z + Math.sin(a) * (0.08 + y * lean), 0.16 * (1 - y / h * 0.5), y > h * 0.6 ? c[1] : c[0], { glow: 1.4 });
    }
    addCollider(key, x - 0.4, x + 0.4, z - 0.4, z + 0.4, vb.yOff, vb.yOff + 1);
  }
  /** 苔語林: a mossy fallen log. */
  private log(vb: VoxelBuilder, rng: Rng, x: number, z: number, key: string) {
    const along = rng.next() < 0.5, n = rng.int(7, 11), s = 0.25;
    for (let i = 0; i < n; i++) {
      const o = (i - n / 2) * s, px = along ? x + o : x, pz = along ? z : z + o;
      vb.add(px, s / 2, pz, s, i === 0 ? 0xa07a52 : rng.pick([0x6b4a2e, 0x7a5638]));
      if (rng.next() < 0.5) vb.add(px, s + 0.04, pz, s * 0.9, rng.pick([0x7fae4a, 0x5c8f44]), { sy: 0.08 });
    }
    const L = n * s / 2;
    addCollider(key, along ? x - L : x - 0.2, along ? x + L : x + 0.2, along ? z - 0.2 : z - L, along ? z + 0.2 : z + L, vb.yOff, vb.yOff + s);
  }
  /** 螢菇林: little glowing mushrooms (cyan, some purple) around a spot. */
  private shrooms(vb: VoxelBuilder, rng: Rng, x: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, 6.28), r = rng.range(0.6, 1.6), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y0 = heightAt(px, pz) - vb.yOff;
      const h = rng.range(0.12, 0.3), cap = rng.next() < 0.3 ? 0xc58cf0 : 0x6ff0e0;
      vb.add(px, y0 + h / 2, pz, 0.06, 0xd8e8e0, { sy: h });
      vb.add(px, y0 + h + 0.04, pz, 0.16, cap, { sy: 0.07, glow: 1.6 });
    }
  }
  /** 鏡湖溪谷: water lily pads and a flower at the bank. */
  private lily(vb: VoxelBuilder, rng: Rng, x: number, z: number) {
    const y = -0.23 - vb.yOff;
    for (let i = 0; i < 3; i++) { const px = x + rng.range(-1, 1), pz = z + rng.range(-1, 1); vb.add(px, y, pz, 0.3, 0x5c9a4a, { sy: 0.04 }); }
    vb.add(x, y + 0.06, z, 0.1, 0xe68aa0);
  }
  /** 風鈴丘陵 landmark: a ruined windmill (stone tower, broken sails). */
  private mill(vb: VoxelBuilder, rng: Rng, key: string) {
    const { x, z } = MILL, s = 0.5; vb.yOff = heightAt(x, z);
    for (let y = s / 2; y < 3.6; y += s) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (y > 2.8 && Math.abs(a) + Math.abs(b) === 2 && rng.next() < 0.6) continue;
      vb.add(x + a * s, y, z + b * s, s, Math.round(y / s) % 3 === 0 ? 0x7a7266 : rng.pick([0x8f8b82, 0x9a968c]));
    }
    const hub = 3.4, fx = x, fz = z + 0.85;
    vb.add(fx, hub, fz, 0.3, 0x4a3a2a);
    for (let i = 1; i <= 5; i++) vb.add(fx + i * 0.3, hub + i * 0.3, fz, 0.22, 0x6d5238);  // one sail still up
    for (let i = 1; i <= 3; i++) vb.add(fx - i * 0.3, hub - i * 0.3, fz, 0.22, 0x6d5238);  // a broken one
    for (let i = 0; i < 4; i++) vb.add(x + 1.6 + i * 0.32, 0.1, z + 1.2 + (i % 2) * 0.2, 0.26, 0x6d5238, { sy: 0.14 }); // fallen sail
    addCollider(key, x - 0.8, x + 0.8, z - 0.8, z + 0.8, vb.yOff, vb.yOff + 3.6);
  }

  /** Water surface of the lake valley: flat, a block below the bank, teal where shallow, blue where deep, white foam at the edge. */
  private buildWater(x0: number, z0: number): THREE.Mesh | undefined {
    const N = CHUNK + 1, wet: number[] = [];
    let any = false;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const w = waterAt(x0 + i, z0 + j).wet; wet.push(w); if (w > 0) any = true; }
    if (!any) return undefined;
    const P: number[] = [], C: number[] = [], c = new THREE.Color(), deep = new THREE.Color(0x2f6f9a), shal = new THREE.Color(0x4f9fc4), foam = new THREE.Color(0xe8f6fb), Y = -0.25;
    const col = (w: number, x: number, z: number) => {
      c.copy(shal).lerp(deep, Math.max(0, (w - 0.5) * 2) * (0.6 + vnoise(x * 0.3, z * 0.3) * 0.4));
      if (w < 0.45) c.lerp(foam, Math.min(1, (0.45 - w) * 4) * (0.6 + hash2(x, z) * 0.4));
      return [c.r, c.g, c.b];
    };
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const k = [j * N + i, j * N + i + 1, (j + 1) * N + i, (j + 1) * N + i + 1];
      if (Math.max(...k.map(q => wet[q])) < 0.3) continue;
      const v = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, b], q) => ({ x: x0 + a, z: z0 + b, w: wet[k[q]] }));
      for (const q of [0, 2, 1, 1, 2, 3]) { P.push(v[q].x, Y, v[q].z); C.push(...col(v[q].w, v[q].x, v[q].z)); }
    }
    if (!P.length) return undefined;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(P.length / 3).fill([0, 1, 0]).flat(), 3));
    const m = new THREE.Mesh(g, waterMat); m.renderOrder = 2; this.scene.add(m);
    return m;
  }

  private *buildGrass(ch: Chunk): Generator<void, THREE.Group> {
    const rng = new Rng(seedOf(ch.cx, ch.cz, 99));
    const x0 = ch.cx * CHUNK, z0 = ch.cz * CHUNK, grp = new THREE.Group();
    const N = FULL, mesh = new THREE.InstancedMesh(bladeGeo, grassMat, N);
    const d = new THREE.Object3D(), c = new THREE.Color(), cB = new THREE.Color(), cDry = new THREE.Color(0xb0a460);
    // only the clearings that reach this chunk
    const near = this.clearings.filter(q => q.x + q.r > x0 && q.x - q.r < x0 + CHUNK && q.z + q.r > z0 && q.z - q.r < z0 + CHUNK);
    const cleared = (x: number, z: number) => near.some(q => Math.hypot(x - q.x, z - q.z) < q.r);
    // inside() changes by at most ~1.5 m per metre: a chunk whose centre is > 20 m in from the rim has no edge to check
    const hg = ch.hg, deep = inside(x0 + CHUNK / 2, z0 + CHUNK / 2) > 20, inIsland = (x: number, z: number, m: number) => deep || inside(x, z) >= m;
    let n = 0;
    for (let tries = 0; n < N && tries < N * 3; tries++) {
      if ((tries & 511) === 511) yield;
      const x = x0 + rng.next() * CHUNK, z = z0 + rng.next() * CHUNK;
      if (inHouse(x, z, 0.35) || cleared(x, z) || !inIsland(x, z, 0.4) || hg.steep(x, z) > 0.7) continue;
      const L = LOOK[biomeNear(x, z, rng.next())];
      if (rng.next() > L.dens) continue;
      const w = waterAt(x, z), reed = w.shore > 0.45 && w.wet < 0.5;
      if (w.wet > 0 && !reed) continue;
      if (reed ? rng.next() < 0.75 : w.shore > 0.15 && rng.next() < 0.8) continue; // sparse reeds, sandy bank
      const dd = dirtness(x, z); if (dd < 0.31 && rng.next() > (dd - 0.25) / 0.06) continue;
      if (ch.trees.some(t => Math.abs(x - t.x) < 0.6 && Math.abs(z - t.z) < 0.6)) continue;
      const dens = fbm(x * 0.2 + 3, z * 0.2); if (rng.next() > 0.35 + dens) continue;
      d.position.set(x, Math.max(hg.at(x, z), reed ? -0.3 : -9), z); d.rotation.set(rng.range(-0.15, 0.15), rng.next() * Math.PI, 0);
      const hgt = reed ? rng.range(0.6, 1) : rng.range(0.2, 0.36) * (0.7 + dens * 0.9) * L.hgt; d.scale.set(rng.range(0.8, 1.3), hgt, 1); d.updateMatrix(); mesh.setMatrixAt(n, d.matrix);
      if (reed) c.setHex(rng.pick([0x8aa65a, 0x7a9a4a, 0xa0b468]));
      else { c.setHex(L.ga).lerp(cB.setHex(L.gb), fbm(x * 0.12, z * 0.12 + 9) * 1.2 - 0.1 + rng.range(-0.15, 0.15)); if (rng.next() < 0.06) c.lerp(cDry, 0.6); }
      mesh.setColorAt(n++, c);
    }
    mesh.count = n; mesh.computeBoundingSphere(); mesh.receiveShadow = true; grp.add(mesh); grp.userData.n = n;
    yield;
    const FN = 140, heads = new THREE.InstancedMesh(boxGeo, flowerMat, FN);
    let f = 0;
    for (let tries = 0; f < FN && tries < FN * 6; tries++) {
      const x = x0 + rng.next() * CHUNK, z = z0 + rng.next() * CHUNK;
      const L = LOOK[biomeNear(x, z, rng.next())], wind = L === LOOK.wind;
      if (!L.fl.length || inHouse(x, z, 0.5) || cleared(x, z) || !inIsland(x, z, 0.8) || dirtness(x, z) < 0.33 || vnoise(x * 0.18 + 11, z * 0.18) < (wind ? 0.45 : 0.6) || waterAt(x, z).shore > 0) continue;
      const col = L.fl[Math.floor(vnoise(x * 0.3, z * 0.3 + 4) * 7 + rng.next() * 1.6) % L.fl.length];
      const y = rng.range(0.3, 0.6) * (wind ? 1.6 : 1), s = rng.range(0.08, 0.13);
      d.position.set(x, y + hg.at(x, z), z); d.rotation.set(0, rng.next() * 3, 0); d.scale.set(s, s * 0.8, s); d.updateMatrix(); heads.setMatrixAt(f, d.matrix);
      c.setHex(col).multiplyScalar(rng.range(0.9, 1.15)); heads.setColorAt(f++, c);
    }
    heads.count = f; heads.receiveShadow = true; grp.add(heads);
    this.scene.add(grp);
    return grp;
  }
}
