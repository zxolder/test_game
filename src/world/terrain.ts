import * as THREE from 'three';
import { Rng, fbm, hash2, seedOf, vnoise } from '../core/rng';
import { VoxelBuilder, boxGeo, disposeGroup } from '../core/voxel';
import { U } from '../core/stage';
import { addCollider, dropColliders } from './collision';
import { inHouse } from './house';
import { inside } from './island';
import { heightAt, steepness } from './height';
import { buildFoliage, Crown } from './pixelFoliage';

// The world is generated in square chunks around the player. Every chunk is deterministic
// (same coordinates → same trees), so walking away and back shows the same place.

export const CHUNK = 16;
const PROP_RADIUS = 3;  // chunks of ground + trees kept around the player
const GRASS_RADIUS = 2; // chunks that also get grass blades (the expensive part); the outer ring is thinner
/** Area around the camp kept clear of trees. */
const CAMP_CLEAR = (x: number, z: number) => Math.hypot(x - 6, z - 6) < 16;

const LEAF = [0x9ccb4c, 0x7fb83e, 0x5f9a30, 0x447a26, 0x325f20];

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
    sh.uniforms.uTime = U.uTime; sh.uniforms.uPlayer = U.uPlayer; sh.uniforms.uFlower = { value: flower ? 1 : 0 };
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
/** Grass shares geometry and materials between chunks, so only the instance buffers are freed. */
function dropGrass(g: THREE.Group) { g.children.forEach(m => (m as THREE.InstancedMesh).dispose()); g.removeFromParent(); }

interface Tree { x: number; z: number }
interface Chunk { key: string; cx: number; cz: number; ground: THREE.Mesh; props: THREE.Group; grass?: THREE.Group; trees: Tree[]; foliage: THREE.Group }

export class Terrain {
  private chunks = new Map<string, Chunk>();
  private crowns: Crown[] = [];
  /** Circles kept free of grass and flowers (display areas, later camp plots). */
  readonly clearings: { x: number; z: number; r: number }[] = [];
  constructor(private scene: THREE.Scene) {}
  private cleared(x: number, z: number) { return this.clearings.some(c => Math.hypot(x - c.x, z - c.z) < c.r); }

  /** Free spot for spawning (not in a tree, rock, or the house). */
  isOpen(x: number, z: number): boolean {
    if (inHouse(x, z, 1.2) || inside(x, z) < 3) return false;
    const c = this.chunks.get(this.keyOf(x, z));
    if (!c) return false;
    return !c.trees.some(t => Math.hypot(x - t.x, z - t.z) < 1.3);
  }

  keyOf(x: number, z: number) { return `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`; }
  loadedChunks() { return [...this.chunks.values()].map(c => ({ cx: c.cx, cz: c.cz, key: c.key })); }

  update(px: number, pz: number) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
    const want = new Set<string>(), todo: { c: Chunk; ring: number }[] = [];
    let built = 0;
    for (let dz = -PROP_RADIUS; dz <= PROP_RADIUS; dz++) for (let dx = -PROP_RADIUS; dx <= PROP_RADIUS; dx++) {
      if (dx * dx + dz * dz > PROP_RADIUS * PROP_RADIUS + 1) continue;
      const cx = pcx + dx, cz = pcz + dz, key = `${cx},${cz}`;
      want.add(key);
      let c = this.chunks.get(key);
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (!c) { if (ring > 1 && built++ > 0) continue; c = this.build(cx, cz); this.chunks.set(key, c); } // far chunks: one per frame
      const near = ring <= GRASS_RADIUS;
      // grass is the expensive part: build at most one patch per frame (closest first) so walking never hitches
      if (near && !c.grass) todo.push({ c, ring });
      else if (near && ring <= 1 && c.grass?.userData.full === false) todo.push({ c, ring });
      if (!near && c.grass) { dropGrass(c.grass); c.grass = undefined; }
    }
    todo.sort((a, b) => a.ring - b.ring);
    if (todo.length) { const t = todo[0], old = t.c.grass; t.c.grass = this.buildGrass(t.c, t.ring <= 1); if (old) dropGrass(old); }
    for (const [key, c] of this.chunks) if (!want.has(key)) {
      this.scene.remove(c.ground); c.ground.geometry.dispose();
      disposeGroup(c.props); c.foliage.removeFromParent(); if (c.grass) dropGrass(c.grass);
      dropColliders(key);
      this.chunks.delete(key);
    }
  }

  private build(cx: number, cz: number): Chunk {
    const key = `${cx},${cz}`, x0 = cx * CHUNK, z0 = cz * CHUNK;
    const rng = new Rng(seedOf(cx, cz, 7));
    // ground
    const g = new THREE.PlaneGeometry(CHUNK, CHUNK, 32, 32); g.rotateX(-Math.PI / 2); g.translate(x0 + CHUNK / 2, 0, z0 + CHUNK / 2);
    const pos = g.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
    const grassA = new THREE.Color(0x2f4d1c), grassB = new THREE.Color(0x4f6e22), forest = new THREE.Color(0x26401a), dirt = new THREE.Color(0x9c7a4e), dirtD = new THREE.Color(0x6e5436);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      c.copy(grassA).lerp(grassB, fbm(x * 0.15, z * 0.15)).lerp(forest, Math.max(0, forestness(x, z) - 0.5) * 1.6);
      const d = dirtness(x, z);
      if (d < 0.3) c.lerp(dirt.clone().lerp(dirtD, vnoise(x * 3, z * 3) * 0.6), Math.min(1, (0.3 - d) / 0.06));
      // past the rim the ground drops away into a rocky cliff
      const e = inside(x, z);
      if (e < 0.6) {
        const k = Math.min(1, (0.6 - e) / 1.2);
        c.lerp(new THREE.Color(vnoise(x * 2, z * 2) > 0.5 ? 0x6e6a62 : 0x585450), k);
        pos.setY(i, e < 0 ? Math.max(-60, e * 4 - 1.5 + (vnoise(x, z) - 0.5) * 2) : 0);
      } else {
        // sit under the terrace ledges, so the voxel riser blocks cover the step instead of a sloped triangle
        pos.setY(i, Math.min(heightAt(x, z), heightAt(x + 0.5, z), heightAt(x - 0.5, z), heightAt(x, z + 0.5), heightAt(x, z - 0.5)));
        // terrace risers and ledges show bare earth and stone
        const st = steepness(x, z);
        if (st > 0.5) c.lerp(new THREE.Color(vnoise(x * 1.7, z * 1.7) > 0.45 ? 0x7a6450 : 0x8a8478), Math.min(1, (st - 0.5) * 1.5));
      }
      cols.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
    const ground = new THREE.Mesh(g, groundMat); ground.receiveShadow = true; this.scene.add(ground);

    // props on a jittered 4 m grid
    const vb = new VoxelBuilder(rng), trees: Tree[] = []; this.crowns = [];
    for (let gz = 0; gz < CHUNK; gz += 4) for (let gx = 0; gx < CHUNK; gx += 4) {
      const x = x0 + gx + rng.range(0.6, 3.4), z = z0 + gz + rng.range(0.6, 3.4);
      if (CAMP_CLEAR(x, z) || this.cleared(x, z) || inside(x, z) < 2) { rng.next(); continue; }
      const f = forestness(x, z), roll = rng.next();
      vb.yOff = heightAt(x, z);
      if (roll < (f - 0.38) * 1.6) { this.tree(vb, rng, x, z, rng.range(0.8, 1.3), key); trees.push({ x, z }); }
      else if (roll > 0.93) this.crowns.push({ x, y: vb.yOff - 0.1, z, k: rng.range(0.8, 1.2), seed: Math.floor(rng.next() * 64), bush: true });
      else if (roll > 0.88) {
        const r = rng.range(0.35, 0.8);
        leafBlob(vb, rng, x, r * 0.45, z, r, 0.25, ny => rng.pick(ny > 0.3 ? [0xa8a69c, 0x9a988c] : [0x7e7c74, 0x6e6c66]), 0);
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
      leafBlob(vb, rng, x, r * 0.4, z, r, 0.25, ny => rng.pick(ny > 0.3 ? [0xa8a69c, 0x9a988c] : [0x7e7c74, 0x6e6c66]), 0);
    }
    vb.yOff = 0;
    // terrace risers and ledges as stacked voxel blocks: grass lip, earth, then stone further down
    const C = 0.5;
    for (let gz = 0; gz < CHUNK; gz += C) for (let gx = 0; gx < CHUNK; gx += C) {
      const x = x0 + gx + C / 2, z = z0 + gz + C / 2, hc = heightAt(x, z);
      if (hc < 0.2) continue;
      const lo = Math.min(heightAt(x + C, z), heightAt(x - C, z), heightAt(x, z + C), heightAt(x, z - C));
      if (hc - lo < 0.22) continue;
      const top = hc, bot = Math.max(0, lo) - 0.1;
      vb.add(x, top - 0.04, z, C, 0x5f8a2a, { sy: 0.1, jitter: 0.2 });
      for (let y = top - 0.09; y > bot; y -= 0.25) {
        const s = Math.min(0.25, y - bot), depth = top - y;
        const col = depth < 0.55 ? rng.pick([0x8a6a48, 0x7d5e3e, 0x94744e]) : rng.pick([0x8c8880, 0x7a766e, 0x98948a]);
        vb.add(x, y - s / 2, z, C, col, { sy: s, jitter: 0.15 });
      }
    }
    const props = vb.build(this.scene, { cutout: true });
    const foliage = buildFoliage(this.crowns); this.scene.add(foliage);
    return { key, cx, cz, ground, props, trees, foliage };
  }

  private tree(vb: VoxelBuilder, rng: Rng, tx: number, tz: number, k: number, key: string) {
    const H = 3.2 * k;
    for (let y = 0.25; y < H; y += 0.5) for (const [ox, oz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]])
      vb.add(tx + ox, y, tz + oz, 0.5, rng.pick([0x6a4a2c, 0x5a3c22, 0x75533a]));
    for (const [ox, oz] of [[-0.75, 0], [0.75, 0], [0, 0.75], [0, -0.75]]) vb.add(tx + ox, 0.2, tz + oz, 0.4, 0x5a3c22);
    // crown: pixel-art billboard (art direction), trunk stays voxel; a short fork pokes into the crown
    for (const s of [-1, 1]) vb.add(tx + s * 0.45, H + 0.2, tz, 0.35, 0x5a3c22);
    this.crowns.push({ x: tx, y: vb.yOff + H - 1.1 * k, z: tz, k, seed: Math.floor(rng.next() * 64), shaft: rng.next() < 0.3 });
    addCollider(key, tx - 0.55, tx + 0.55, tz - 0.55, tz + 0.55, vb.yOff, vb.yOff + 9);
  }

  private buildGrass(ch: Chunk, full = true): THREE.Group {
    const rng = new Rng(seedOf(ch.cx, ch.cz, 99));
    const x0 = ch.cx * CHUNK, z0 = ch.cz * CHUNK, grp = new THREE.Group();
    const N = full ? 11000 : 4500, mesh = new THREE.InstancedMesh(bladeGeo, grassMat, N);
    const d = new THREE.Object3D(), c = new THREE.Color(), cA = new THREE.Color(0x56803a), cB = new THREE.Color(0x8aac58), cDry = new THREE.Color(0xb0a460);
    let n = 0;
    for (let tries = 0; n < N && tries < N * 3; tries++) {
      const x = x0 + rng.next() * CHUNK, z = z0 + rng.next() * CHUNK;
      if (inHouse(x, z, 0.35) || this.cleared(x, z) || inside(x, z) < 0.4 || steepness(x, z) > 0.7) continue;
      const dd = dirtness(x, z); if (dd < 0.31 && rng.next() > (dd - 0.25) / 0.06) continue;
      if (ch.trees.some(t => Math.abs(x - t.x) < 0.6 && Math.abs(z - t.z) < 0.6)) continue;
      const dens = fbm(x * 0.2 + 3, z * 0.2); if (rng.next() > 0.35 + dens) continue;
      d.position.set(x, heightAt(x, z), z); d.rotation.set(rng.range(-0.15, 0.15), rng.next() * Math.PI, 0);
      const hgt = rng.range(0.2, 0.36) * (0.7 + dens * 0.9); d.scale.set(rng.range(0.8, 1.3), hgt, 1); d.updateMatrix(); mesh.setMatrixAt(n, d.matrix);
      c.copy(cA).lerp(cB, fbm(x * 0.12, z * 0.12 + 9) * 1.2 - 0.1 + rng.range(-0.15, 0.15)); if (rng.next() < 0.06) c.lerp(cDry, 0.6);
      mesh.setColorAt(n++, c);
    }
    mesh.count = n; mesh.receiveShadow = true; grp.add(mesh);
    const FN = 140, heads = new THREE.InstancedMesh(boxGeo, flowerMat, FN);
    const FC = [0xfaf4ea, 0xf2b8c6, 0xf6e2a0, 0xb8a8e8];
    let f = 0;
    for (let tries = 0; f < FN && tries < FN * 6; tries++) {
      const x = x0 + rng.next() * CHUNK, z = z0 + rng.next() * CHUNK;
      if (inHouse(x, z, 0.5) || this.cleared(x, z) || inside(x, z) < 0.8 || dirtness(x, z) < 0.33 || vnoise(x * 0.18 + 11, z * 0.18) < 0.6) continue;
      const col = FC[Math.floor(vnoise(x * 0.3, z * 0.3 + 4) * 7 + rng.next() * 1.6) % FC.length];
      const y = rng.range(0.3, 0.6), s = rng.range(0.08, 0.13);
      d.position.set(x, y + heightAt(x, z), z); d.rotation.set(0, rng.next() * 3, 0); d.scale.set(s, s * 0.8, s); d.updateMatrix(); heads.setMatrixAt(f, d.matrix);
      c.setHex(col).multiplyScalar(rng.range(0.9, 1.15)); heads.setColorAt(f++, c);
    }
    heads.count = f; heads.receiveShadow = true; grp.add(heads);
    this.scene.add(grp);
    grp.userData.full = full;
    return grp;
  }
}
