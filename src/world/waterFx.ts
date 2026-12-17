import * as THREE from 'three';
import { waterAt } from './zones';
import { heightAt } from './height';

/**
 * 淺水 (12/17, 三位主角 v2 五): wading looks wet. Anyone standing where the lake surface is above the ground
 * gets a foam waterline ring around the legs, ripple rings spreading on the surface (often while moving, now
 * and then while standing) and droplet splashes on each step. The lake surface itself (terrain waterMat, 80%
 * opaque, drawn after the cutout sprites) already tints the part of a sprite below it; the waterline ring
 * makes that cut read as "in the water".
 *
 * Use: `fx.wade(key, x, z, moving, size)` once a frame per character (key = any stable object), then `fx.update(dt, t)`.
 */
const SURF = -0.25; // the terrain's water plane (terrain.ts buildWater Y)
const MAX_RING = 64, MAX_DROP = 220;
/** how far down a wader goes: the hero stands at most 0.25 m under the surface, beasts 0.2 m (the lake bed is deeper) */
export const WADE_FLOOR = SURF - 0.25, BEAST_FLOOR = SURF - 0.2;

/** depth of water at (x, z): 0 on dry ground or the dry bank */
export function wadeDepth(x: number, z: number) {
  if (waterAt(x, z).wet <= 0) return 0;
  return Math.max(0, SURF - heightAt(x, z));
}

const ringVS = `attribute vec4 iR; varying vec2 vUv; varying vec4 vR;
void main(){ vUv = uv; vR = iR; vec3 p = position * iR.z; p.x += iR.x; p.z += iR.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`;
// iR = (x, z, radius, k); k: -1 = unused, 0..1 = ripple age, >=2 = a waterline ring (k-2 = wobble phase)
const ringFS = `uniform float t; varying vec2 vUv; varying vec4 vR;
void main(){
  if (vR.w < -.5) discard;
  vec2 q = floor((vUv * 2. - 1.) * 14.) / 14.;            // pixel-snapped like the puddles
  float r = length(q), a;
  if (vR.w >= 2.) {                                        // waterline: a bright broken foam band
    float an = atan(q.y, q.x), w = .78 + sin(an * 5. + t * 4. + vR.w) * .06;
    a = (1. - smoothstep(.0, .14, abs(r - w) * .6)) * (.6 + .45 * step(.0, sin(an * 7. - t * 3.)));
  } else {
    float k = vR.w;
    a = (1. - smoothstep(.0, .14, abs(r - .84))) * (1. - k) * (1. - k) * .9;
  }
  if (a < .04) discard;
  gl_FragColor = vec4(mix(vec3(.78, .93, 1.), vec3(1.), .5), a);
}`;
const dropVS = `attribute vec4 iD; uniform float px; varying float vA;
void main(){ vA = iD.w; vec4 mv = modelViewMatrix * vec4(iD.xyz, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = px * (6. / max(1., -mv.z)); }`;
const dropFS = `varying float vA; void main(){ if (vA <= 0.) discard; gl_FragColor = vec4(.86, .96, 1., vA); }`;

interface Ripple { x: number; z: number; r0: number; r1: number; age: number; life: number }
interface Drop { p: THREE.Vector3; v: THREE.Vector3; life: number }
interface Wader { x: number; z: number; size: number; depth: number; ripT: number; splT: number; seen: boolean; ph: number }

export class WaterFx {
  private rings: THREE.Mesh; private dt = 1 / 60; private aR: THREE.InstancedBufferAttribute;
  private dropsGeo = new THREE.BufferGeometry(); private aD: THREE.BufferAttribute;
  private ripples: Ripple[] = []; private drops: Drop[] = [];
  private waders = new Map<object, Wader>();
  private ringMat: THREE.ShaderMaterial; private dropMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    this.aR = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RING * 4).fill(-1), 4); this.aR.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iR', this.aR);
    g.instanceCount = MAX_RING;
    this.ringMat = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: ringVS, fragmentShader: ringFS, transparent: true, depthWrite: false });
    this.rings = new THREE.Mesh(g, this.ringMat); // instanced geometry on a plain Mesh: per-ring data lives in iR
    this.rings.position.y = SURF + 0.03; this.rings.frustumCulled = false; this.rings.renderOrder = 3; scene.add(this.rings);

    this.aD = new THREE.BufferAttribute(new Float32Array(MAX_DROP * 4), 4); this.aD.setUsage(THREE.DynamicDrawUsage);
    this.dropsGeo.setAttribute('iD', this.aD); this.dropsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DROP * 3), 3));
    this.dropMat = new THREE.ShaderMaterial({ uniforms: { px: { value: 3 * Math.min(2, window.devicePixelRatio || 1) } }, vertexShader: dropVS, fragmentShader: dropFS, transparent: true, depthWrite: false });
    const pts = new THREE.Points(this.dropsGeo, this.dropMat); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
  }

  /** a character at (x, z) this frame; size ≈ its body width in metres (hero 0.6, small beast 0.5, big 1.2) */
  wade(key: object, x: number, z: number, moving: boolean, size = 0.6) {
    const depth = wadeDepth(x, z);
    let w = this.waders.get(key);
    if (depth < 0.04) { if (w) this.waders.delete(key); return 0; }
    if (!w) { w = { x, z, size, depth, ripT: 0, splT: 0, seen: true, ph: Math.random() * 6 }; this.waders.set(key, w); this.burst(x, z, 7, 1.6); }
    w.x = x; w.z = z; w.size = size; w.depth = depth; w.seen = true;
    if ((w.ripT -= this.dt) <= 0) { w.ripT = moving ? 0.32 : 1.3; this.ripples.push({ x, z, r0: size * 0.45, r1: size * (moving ? 1.6 : 2.2), age: 0, life: moving ? 0.9 : 1.6 }); }
    if (moving && (w.splT -= this.dt) <= 0) { w.splT = 0.24; this.burst(x, z, 4, 1); }
    return depth;
  }

  private burst(x: number, z: number, n: number, k: number) {
    for (let i = 0; i < n && this.drops.length < MAX_DROP; i++) {
      const a = Math.random() * 6.283, s = (0.6 + Math.random() * 0.8) * k;
      this.drops.push({ p: new THREE.Vector3(x + Math.cos(a) * 0.2, SURF + 0.05, z + Math.sin(a) * 0.2), v: new THREE.Vector3(Math.cos(a) * s, 1.6 + Math.random() * 1.4 * k, Math.sin(a) * s), life: 0.6 });
    }
  }

  update(dt: number, t: number) {
    this.dt = dt;
    this.ringMat.uniforms.t.value = t;
    const R = this.aR.array as Float32Array; let n = 0;
    for (const [k, w] of this.waders) {
      if (!w.seen) { this.waders.delete(k); continue; } w.seen = false;
      if (n >= MAX_RING) break;
      R.set([w.x, w.z, w.size * 0.62, 2 + w.ph], n * 4); n++;
    }
    this.ripples = this.ripples.filter(r => (r.age += dt) < r.life);
    for (const r of this.ripples) { if (n >= MAX_RING) break; const k = r.age / r.life; R.set([r.x, r.z, r.r0 + (r.r1 - r.r0) * Math.sqrt(k), k], n * 4); n++; }
    for (let i = n; i < MAX_RING; i++) R[i * 4 + 3] = -1;
    this.aR.needsUpdate = true;

    const D = this.aD.array as Float32Array; let m = 0;
    this.drops = this.drops.filter(d => (d.life -= dt) > 0 && d.p.y > SURF - 0.05);
    for (const d of this.drops) { d.v.y -= 9 * dt; d.p.addScaledVector(d.v, dt); D.set([d.p.x, d.p.y, d.p.z, Math.min(1, d.life * 3)], m * 4); m++; }
    for (let i = m; i < MAX_DROP; i++) D[i * 4 + 3] = 0;
    this.aD.needsUpdate = true; this.dropsGeo.setDrawRange(0, Math.max(1, m));
  }
}
