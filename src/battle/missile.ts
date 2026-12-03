// Ranged attacks: one voxel missile per element (shape + colour + trail), and a small hit burst.
// Colours stay near their real hue (no ×3 additive blow-out, which turned every shot into a white cube).
import * as THREE from 'three';
import type { Element } from '../creatures/species';

export type MissileEl = Element | 'none';
const COL: Record<MissileEl, [number, number]> = { // [main, accent]
  fire: [0xff6a2a, 0xffd25a], water: [0x3aa0ff, 0xbfe8ff], plant: [0x5cc040, 0xb8f07a], thunder: [0xffd23a, 0xfffbe0],
  dark: [0x7a4ad8, 0x241040], light: [0xfff0b0, 0xffffff], wind: [0x8ff0c0, 0xe8fff4], rock: [0xa07848, 0xd0a46a], none: [0x9a9488, 0xd8d0c0],
};
const box = new THREE.BoxGeometry(1, 1, 1);
const glow = (c: number, k = 1.35, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), transparent: true, opacity: o, depthWrite: false });
const solid = (c: number) => new THREE.MeshLambertMaterial({ color: c });
function cube(g: THREE.Object3D, m: THREE.Material, s: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const b = new THREE.Mesh(box, m); b.scale.set(s * sx, s * sy, s * sz); b.position.set(x, y, z); g.add(b); return b;
}

/** Build the missile body for an element. `spin` is how the body turns in flight. */
function body(el: MissileEl): { g: THREE.Group; spin: THREE.Vector3; mats: THREE.Material[] } {
  const g = new THREE.Group(), [a, b] = COL[el], mats: THREE.Material[] = [];
  const M = (m: THREE.Material) => (mats.push(m), m);
  const s = 0.07;
  let spin = new THREE.Vector3(0, 8, 0);
  switch (el) {
    case 'fire': { // fireball: hot core, orange shell, flame tail
      const sh = M(glow(a)), co = M(glow(b, 1.5));
      cube(g, sh, s * 3); cube(g, co, s * 1.8); cube(g, sh, s * 1.6, 0, 0, -s * 2.4); cube(g, sh, s * 1, 0, s * 0.6, -s * 3.6);
      spin = new THREE.Vector3(0, 0, 0); break;
    }
    case 'water': { // drop: round belly, pointed top, light glint
      const w = M(glow(a, 1.1, 0.85)), hi = M(glow(b, 1.2));
      cube(g, w, s * 2.6); cube(g, w, s * 1.6, 0, s * 1.9, 0); cube(g, w, s * 0.8, 0, s * 3, 0); cube(g, hi, s * 0.7, -s * 0.7, s * 0.6, s * 1.1);
      spin = new THREE.Vector3(0, 0, 0); break;
    }
    case 'plant': { // spinning leaf with a vein
      const l = M(glow(a, 1.1)), v = M(glow(b, 1.2));
      for (let i = -2; i <= 2; i++) cube(g, l, s, 0, 0, i * s, 3 - Math.abs(i) * 1.1, 0.4, 1);
      cube(g, v, s * 0.5, 0, s * 0.25, 0, 0.6, 0.6, 9);
      spin = new THREE.Vector3(0, 14, 3); break;
    }
    case 'thunder': { // zig-zag spark
      const y = M(glow(a, 1.5)), w = M(glow(b, 1.6));
      cube(g, y, s, -s, s * 1.5, 0, 1, 2, 1); cube(g, y, s, 0, 0, 0, 3, 1, 1); cube(g, y, s, s, -s * 1.5, 0, 1, 2, 1); cube(g, w, s * 0.8);
      spin = new THREE.Vector3(0, 0, 0); break;
    }
    case 'dark': { // void orb: dark core inside a violet shell, two orbiting motes
      const sh = M(glow(a, 1.2, 0.75)), co = M(new THREE.MeshBasicMaterial({ color: b }));
      cube(g, sh, s * 3.2); cube(g, co, s * 2); cube(g, sh, s * 0.9, s * 2.6, 0, 0); cube(g, sh, s * 0.9, -s * 2.6, 0, 0);
      spin = new THREE.Vector3(0, 9, 0); break;
    }
    case 'light': { // four-point star
      const y = M(glow(a, 1.4)), w = M(glow(b, 1.6));
      cube(g, y, s, 0, 0, 0, 5, 1, 1); cube(g, y, s, 0, 0, 0, 1, 5, 1); cube(g, w, s * 1.6);
      spin = new THREE.Vector3(0, 0, 6); break;
    }
    case 'wind': { // flat crescent blade
      const c = M(glow(a, 1.1, 0.85)), e = M(glow(b, 1.2, 0.9));
      for (let i = 0; i < 7; i++) { const t = (i / 6 - 0.5) * 2.2; cube(g, i % 3 === 1 ? e : c, s, Math.sin(t) * s * 3.2, 0, Math.cos(t) * s * 3.2 - s * 2, 1, 0.4, 1); }
      spin = new THREE.Vector3(0, 16, 0); break;
    }
    case 'rock': { // tumbling lump of stone (lit, not glowing)
      const r = M(solid(a)), h = M(solid(b));
      cube(g, r, s * 3); cube(g, h, s * 1.6, s, s, s); cube(g, r, s * 1.6, -s * 1.2, -s * 0.8, s * 0.6);
      spin = new THREE.Vector3(9, 5, 0); break;
    }
    default: { // the hero's pebble
      const r = M(solid(a)), h = M(solid(b));
      cube(g, r, s * 2.2); cube(g, h, s * 1.1, s * 0.6, s * 0.7, 0);
      spin = new THREE.Vector3(10, 6, 0);
    }
  }
  return { g, spin, mats };
}

interface Puff { m: THREE.Mesh; v: THREE.Vector3; life: number; t: number; s: number }
export interface Missile { obj: THREE.Group; el: MissileEl; spin: THREE.Vector3; mats: THREE.Material[]; acc: number; last: THREE.Vector3 }

/** Missiles, their trails and hit bursts for one scene. Call update() every frame. */
export class MissileFx {
  private puffs: Puff[] = [];
  private pmat = new Map<string, THREE.MeshBasicMaterial>();
  constructor(private scene: THREE.Scene) {}

  make(el: MissileEl, at: THREE.Vector3): Missile {
    const { g, spin, mats } = body(el); g.position.copy(at); this.scene.add(g);
    return { obj: g, el, spin, mats, acc: 0, last: at.clone() };
  }
  /** Move a missile to p this frame (it faces its flight and leaves a trail). */
  fly(m: Missile, p: THREE.Vector3, dt: number) {
    const d = p.clone().sub(m.last);
    if (d.lengthSq() > 1e-6) m.obj.lookAt(p.clone().add(d));
    m.obj.position.copy(p);
    m.obj.rotateX(m.spin.x * dt); m.obj.rotateY(m.spin.y * dt); m.obj.rotateZ(m.spin.z * dt);
    m.acc += dt;
    const every = m.el === 'none' || m.el === 'rock' ? 0.05 : 0.025;
    while (m.acc > every) { m.acc -= every; this.trail(m.el, p); }
    m.last.copy(p);
  }
  done(m: Missile, burst = true) {
    if (burst) this.burst(m.el, m.obj.position);
    m.obj.removeFromParent(); for (const x of m.mats) x.dispose();
  }

  private mat(c: number, o: number) {
    const k = `${c}:${o}`; let m = this.pmat.get(k);
    if (!m) { m = glow(c, 1.25, o); this.pmat.set(k, m); }
    return m;
  }
  private puff(c: number, o: number, p: THREE.Vector3, v: THREE.Vector3, s: number, life: number) {
    const m = new THREE.Mesh(box, this.mat(c, o)); m.position.copy(p); m.scale.setScalar(s); this.scene.add(m);
    this.puffs.push({ m, v, life, t: 0, s });
  }
  private trail(el: MissileEl, p: THREE.Vector3) {
    const [a, b] = COL[el], r = () => (Math.random() - 0.5) * 0.12;
    const q = new THREE.Vector3(p.x + r(), p.y + r(), p.z + r());
    switch (el) {
      case 'fire': this.puff(Math.random() < 0.5 ? a : b, 0.9, q, new THREE.Vector3(r(), 0.9, r()), 0.09, 0.35); break;
      case 'water': this.puff(b, 0.7, q, new THREE.Vector3(r(), -1.4, r()), 0.05, 0.3); break;
      case 'plant': if (Math.random() < 0.5) this.puff(a, 0.85, q, new THREE.Vector3(r() * 4, -0.4, r() * 4), 0.06, 0.45); break;
      case 'thunder': this.puff(Math.random() < 0.6 ? a : b, 1, q.add(new THREE.Vector3(r() * 2, r() * 2, r() * 2)), new THREE.Vector3(), 0.05, 0.12); break;
      case 'dark': this.puff(a, 0.45, q, new THREE.Vector3(r(), 0.2, r()), 0.12, 0.5); break;
      case 'light': this.puff(b, 0.9, q, new THREE.Vector3(r() * 3, r() * 3, r() * 3), 0.04, 0.3); break;
      case 'wind': this.puff(b, 0.5, q, new THREE.Vector3(r() * 6, 0.2, r() * 6), 0.05, 0.3); break;
      case 'rock': case 'none': this.puff(0xb8a890, 0.45, q, new THREE.Vector3(r(), 0.3, r()), 0.07, 0.35); break;
    }
  }
  burst(el: MissileEl, p: THREE.Vector3) {
    const [a, b] = COL[el], n = el === 'none' ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, v = new THREE.Vector3(Math.cos(t) * 2.2, 1 + Math.random() * 1.5, Math.sin(t) * 2.2);
      this.puff(i % 2 ? a : b, 0.95, p, v, el === 'none' || el === 'rock' ? 0.08 : 0.07, 0.35);
    }
  }
  update(dt: number) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const f = this.puffs[i]; f.t += dt;
      if (f.t >= f.life) { f.m.removeFromParent(); this.puffs.splice(i, 1); continue; }
      f.m.position.addScaledVector(f.v, dt); f.m.scale.setScalar(f.s * (1 - f.t / f.life));
    }
  }
}
