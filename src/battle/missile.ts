// Ranged attacks: one voxel missile per element (shape + colour + trail), and a small hit burst.
// Colours stay near their real hue (no ×3 additive blow-out, which turned every shot into a white cube).
import * as THREE from 'three';
import type { Element } from '../creatures/species';

export type MissileEl = Element | 'none';
// [body, core (0 = none), edge] from the art spec missile-spec.md
const COL: Record<MissileEl, [number, number, number]> = {
  fire: [0xef7a3a, 0xfff0a0, 0xa8401c], water: [0x5aaee0, 0xe8f8ff, 0x2f6f9a], plant: [0x7fbf5a, 0xd8ffb0, 0x3f6e35],
  thunder: [0xf2d45a, 0xffffff, 0xa8862a], dark: [0x7a4ad0, 0xc8a8ff, 0x2a1840], light: [0xffe7a0, 0xffffff, 0xc8a040],
  wind: [0x9fd9d0, 0xf0fffc, 0x4f9a90], rock: [0xb39a78, 0, 0x6f5a40], none: [0x8f8b82, 0, 0x5a5650],
};
const V = 0.0625; // one voxel
const ORBIT = 0.085; // dark motes' orbit radius (kept inside the 0.30 m size rule)
const box = new THREE.BoxGeometry(1, 1, 1);
const glow = (c: number, k = 1.2, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), transparent: true, opacity: o, depthWrite: false });
const flat = (c: number) => new THREE.MeshBasicMaterial({ color: c });
const solid = (c: number) => new THREE.MeshLambertMaterial({ color: c });
type Layer = 'c' | 'b' | 'e';
/** cells: [x, y, z, layer] in voxels; +z points along the flight */
function vox(g: THREE.Object3D, cells: [number, number, number, Layer][], mats: Record<Layer, THREE.Material>) {
  for (const [x, y, z, l] of cells) { const b = new THREE.Mesh(box, mats[l]); b.scale.setScalar(V); b.position.set(x * V, y * V, z * V); g.add(b); }
}
const sphere = (r: number, coreR: number): [number, number, number, Layer][] => {
  const out: [number, number, number, Layer][] = [], n = Math.ceil(r);
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) {
    const d = Math.hypot(x, y, z); if (d > r) continue;
    out.push([x, y, z, d <= coreR ? 'c' : d > r - 1 ? 'e' : 'b']);
  }
  return out;
};
/** Three jagged segments for the thunder spark (re-rolled while flying). */
export function zig(): [number, number, number, Layer][] {
  const out: [number, number, number, Layer][] = []; let x = 0, y = 0;
  for (let s = 0; s < 3; s++) {
    const dx = s % 2 ? -1 : 1, dy = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 2; i++) { if (s === 2 && i === 1) break; out.push([x, y, s * 2 + i - 2, s === 1 && i === 0 ? 'c' : 'b']); x += i ? dx : 0; y += i ? 0 : dy * 0.5; }
  }
  return out;
}

/** Build the missile body for an element. */
function body(el: MissileEl): { g: THREE.Group; inner: THREE.Group; mats: THREE.Material[]; mm: Record<Layer, THREE.Material> } {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const [b, c, e] = COL[el];
  const lit = el === 'rock' || el === 'none';
  const mm: Record<Layer, THREE.Material> = { c: glow(c || b, 1.2), b: lit ? solid(b) : flat(b), e: lit ? solid(e) : flat(e) };
  const cells: [number, number, number, Layer][] = [];
  const P = (x: number, y: number, z: number, l: Layer) => cells.push([x, y, z, l]);
  switch (el) {
    case 'fire': // teardrop, tip trailing (-z)
      cells.push(...sphere(1.3, 0.6)); P(0, 0, -2, 'e'); P(0, 1, -2, 'e'); break;
    case 'water': // round front, pointed back
      cells.push(...sphere(1.3, 0.6)); P(0, 0, -2, 'e'); break;
    case 'plant': // two crossed leaves, 0.25 x 0.1
      for (let z = -2; z <= 1; z++) for (const k of [-0.5, 0.5]) { P(k, 0, z, z === -2 || z === 1 ? 'e' : 'b'); P(0, k, z, z === -2 || z === 1 ? 'e' : 'b'); }
      P(0, 0, 0, 'c'); break;
    case 'thunder': cells.push(...zig()); break;
    case 'dark': // 0.25 m round disc facing the camera (art spec)
      // 4x4 minus corners: 2x2 black core, 8 violet rim cells, the top-left rim cell is the glint
      for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const y of [-1.5, -0.5, 0.5, 1.5]) {
        if (Math.abs(x) > 1 && Math.abs(y) > 1) continue;
        P(x, y, 0, x === -0.5 && y === 1.5 ? 'c' : Math.abs(x) < 1 && Math.abs(y) < 1 ? 'e' : 'b');
      } break;
    case 'light': // four-point star, arms 0.15 m, 1 voxel wide
      P(0, 0, 0, 'c'); for (let i = 1; i <= 2; i++) for (const [x, y] of [[i, 0], [-i, 0], [0, i], [0, -i]]) P(x, y, 0, i === 2 ? 'e' : 'b'); break;
    case 'wind': // crescent, 0.3 m arc, 1 thick
      for (let i = 0; i < 5; i++) { const t = (i / 4 - 0.5) * 2.2; P(Math.sin(t) * 2.1, 0, Math.cos(t) * 2.1 - 1.6, i === 2 ? 'c' : i === 0 || i === 4 ? 'e' : 'b'); } break;
    case 'rock': // irregular 3x3x3
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 3 || (x + y * 2 + z * 3) % 4 === 0) P(x, y, z, (x + y + z) % 2 ? 'e' : 'b');
      break;
    default: // hero pebble 2x2x2
      for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) P(x - 0.5, y - 0.5, z - 0.5, x + y + z === 3 ? 'e' : 'b');
  }
  vox(inner, cells, mm);
  if (el === 'dark') for (const a of [0, Math.PI]) { const o = new THREE.Mesh(box, mm.b); o.scale.setScalar(V * 0.6); o.position.set(Math.cos(a) * ORBIT, Math.sin(a) * ORBIT, 0); o.userData.orbit = a; inner.add(o); }
  return { g, inner, mats: [mm.c, mm.b, mm.e], mm };
}

interface Puff { m: THREE.Mesh; v: THREE.Vector3; life: number; t: number; s: number; fall?: boolean; keep?: boolean }
const ringGeo = new THREE.RingGeometry(0.26, 0.3, 20);
export interface Missile { obj: THREE.Group; inner: THREE.Group; el: MissileEl; mats: THREE.Material[]; mm: Record<Layer, THREE.Material>; acc: number; age: number; flick: number; last: THREE.Vector3 }

/** Missiles, their trails and hit bursts for one scene. Call update() every frame. */
export class MissileFx {
  private puffs: Puff[] = [];
  private pmat = new Map<string, THREE.MeshBasicMaterial>();
  /** set by the battle so flat missiles can face the view */
  cam?: THREE.Camera;
  constructor(private scene: THREE.Scene) {}

  make(el: MissileEl, at: THREE.Vector3): Missile {
    const { g, inner, mats, mm } = body(el); g.position.copy(at); this.scene.add(g);
    return { obj: g, inner, el, mats, mm, acc: 0, age: 0, flick: 0, last: at.clone() };
  }
  /** Move a missile to p this frame: it faces its flight (only the wind blade and rocks spin) and leaves a trail. */
  fly(m: Missile, p: THREE.Vector3, dt: number) {
    const d = p.clone().sub(m.last);
    if (d.lengthSq() > 1e-6) m.obj.lookAt(p.clone().add(d));
    m.obj.position.copy(p); m.age += dt; m.flick += dt;
    // flat shapes (dark disc, light star) always face the camera so their rim and arms read
    if ((m.el === 'dark' || m.el === 'light') && this.cam) {
      m.inner.quaternion.copy(m.obj.quaternion).invert().multiply(this.cam.quaternion);
      if (m.el === 'light') m.inner.rotateZ(m.age * 2);
    }
    const I = m.inner;
    switch (m.el) {
      case 'plant': I.rotation.z += dt * Math.PI * 4; break;
      case 'wind': I.rotation.y += dt * Math.PI * 6; break;
      case 'rock': case 'none': I.rotation.x += dt * 9; I.rotation.y += dt * 5; break;
      case 'dark': for (const o of I.children) if (o.userData.orbit != null) { const a = o.userData.orbit + m.age * 6; o.position.set(Math.cos(a) * ORBIT, Math.sin(a) * ORBIT, 0); } break;
      case 'thunder': if (m.flick > 0.06) { m.flick = 0; I.clear(); vox(I, zig(), m.mm); } I.visible = Math.random() > 0.12; break;
      case 'fire': if (m.flick > 0.1) { m.flick = 0; const t = I.children[I.children.length - 1]; t.position.x = (Math.random() - 0.5) * 2 * V; } break;
    }
    if (m.el !== 'none') {
      m.acc += dt;
      while (m.acc > 0.03) { m.acc -= 0.03; this.trail(m, p); }
    }
    m.last.copy(p);
  }
  done(m: Missile, burst = true) {
    if (burst) this.burst(m.el, m.obj.position);
    m.obj.removeFromParent(); for (const x of m.mats) x.dispose();
  }

  private mat(c: number, o: number) {
    const k = `${c}:${o}`; let m = this.pmat.get(k);
    if (!m) { m = glow(c, 1, o); m.side = THREE.DoubleSide; this.pmat.set(k, m); }
    return m;
  }
  private puff(c: number, o: number, p: THREE.Vector3, v: THREE.Vector3, s: number, life: number, fall = false) {
    const m = new THREE.Mesh(box, this.mat(c, o)); m.position.copy(p); m.scale.setScalar(s); this.scene.add(m);
    this.puffs.push({ m, v, life, t: 0, s, fall });
  }
  private trail(m: Missile, p: THREE.Vector3) {
    const [b, c] = COL[m.el], r = () => (Math.random() - 0.5) * 0.06, q = new THREE.Vector3(p.x + r(), p.y + r(), p.z + r());
    if (m.el === 'wind') { // two thin arcs: puffs left at the blade's two tips
      for (const s of [-1, 1]) { const tip = new THREE.Vector3(s * 0.14, 0, -0.08).applyQuaternion(m.inner.getWorldQuaternion(new THREE.Quaternion())).add(p); this.puff(b, 0.8, tip, new THREE.Vector3(), V, 0.25); }
      return;
    }
    this.puff(b, 0.9, q, new THREE.Vector3(), V, 0.25);
    if (m.el === 'fire' && Math.random() < 0.25) this.puff(c, 0.9, q.clone(), new THREE.Vector3(r(), 0.8, r()), V * 0.8, 0.3); // rising embers (half)
  }
  burst(el: MissileEl, p: THREE.Vector3) {
    const [b, c, e] = COL[el], n = el === 'water' ? 8 : el === 'none' ? 6 : el === 'rock' ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, out = 0.4 / 0.3;
      const v = el === 'water' || el === 'rock' ? new THREE.Vector3(Math.cos(t) * out * 0.7, 1.2, Math.sin(t) * out * 0.7) : new THREE.Vector3(Math.cos(t) * out, (Math.random() - 0.3) * out, Math.sin(t) * out);
      this.puff(i % 3 === 0 && c ? c : i % 3 === 1 ? e : b, 0.95, p, v, V, el === 'rock' ? 0.5 : 0.3, el === 'water' || el === 'rock');
    }
    // one-frame flash ring, 0.6 m
    const ring = new THREE.Mesh(ringGeo, this.mat(b, 0.7)); ring.position.copy(p); ring.lookAt(p.clone().add(new THREE.Vector3(0, 1, 0))); this.scene.add(ring);
    this.puffs.push({ m: ring, v: new THREE.Vector3(), life: 0.05, t: 0, s: 1, keep: true });
  }
  update(dt: number) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const f = this.puffs[i]; f.t += dt;
      if (f.t >= f.life) { f.m.removeFromParent(); this.puffs.splice(i, 1); continue; }
      if (f.fall) f.v.y -= 9 * dt;
      f.m.position.addScaledVector(f.v, dt); if (f.fall && f.m.position.y < 0.03) { f.v.set(0, 0, 0); }
      if (!f.keep) f.m.scale.setScalar(f.s * (1 - f.t / f.life));
    }
  }
}
