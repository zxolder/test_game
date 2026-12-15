// 戰鬥打擊感 A＋C (art line combat-fx spec, 12/15; method from /mnt/project-files/combat-fx/combat-fx-demo.html).
// Effects draw into their own scene; stage.ts renders it to a HalfFloat target (premultiplied alpha, additive writes
// alpha 0) and lays it over the world before bloom. Particles are one instanced batch per blend mode, stretched along
// their velocity. Normal hits pick one of 7 shapes by how the beast attacks; only blades get a sword cut.
// Post (radial blur + colour split, knock-out slow-mo + grey, hero-hurt red edge) only on hero crits, hero hurt, KOs.
// 相容畫面 (F9): no post, half the particles.
import * as THREE from 'three';

export const fxScene = new THREE.Scene();
let cam: THREE.Camera = new THREE.PerspectiveCamera();
let lite = false;
let mainScene: THREE.Scene | null = null;
export function fxSetup(c: THREE.Camera, sc?: THREE.Scene) { cam = c; if (sc) mainScene = sc; }
export function fxLite(v: boolean) { lite = v; }
/** post-process state read by stage.ts each frame */
export const post = { chroma: 0, zoom: 0, flash: 0, desat: 0, red: 0, cx: 0.5, cy: 0.5 };

const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor } as const;
const NRM = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
const VS = 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
function fxMat(frag: string, uniforms: Record<string, THREE.IUniform> = {}, blend: object = ADD) {
  return new THREE.ShaderMaterial({ uniforms: { k: { value: 0 }, t: { value: 0 }, col: { value: new THREE.Color() }, ...uniforms }, vertexShader: VS,
    fragmentShader: 'uniform float k,t;uniform vec3 col;varying vec2 vUv;varying vec3 vP;' + frag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, ...blend });
}

interface P { p: THREE.Vector3; v: THREE.Vector3; c: THREE.Color; life: number; max: number; s0: number; s1: number; drag: number; g: number; st: number; sh: number; a: number }
interface Emit { p: THREE.Vector3; v?: THREE.Vector3; c: THREE.Color; life: number; s: number; s1?: number; drag?: number; g?: number; st?: number; sh?: number; a?: number }
class PSys {
  private s: P[] = []; private geo = new THREE.InstancedBufferGeometry();
  private aP: THREE.InstancedBufferAttribute; private aV: THREE.InstancedBufferAttribute; private aC: THREE.InstancedBufferAttribute; private aM: THREE.InstancedBufferAttribute;
  constructor(private max: number, add: boolean) {
    const base = new THREE.PlaneGeometry(1, 1), geo = this.geo;
    geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
    const A = (k: string, n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return a; };
    this.aP = A('iPos', 3); this.aV = A('iVel', 3); this.aC = A('iCol', 4); this.aM = A('iM', 4); geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      defines: add ? { ADDM: 1 } : {}, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, ...(add ? ADD : NRM),
      vertexShader: `attribute vec3 iPos,iVel;attribute vec4 iCol,iM;varying vec2 vUv;varying vec4 vC;varying float vS;
      void main(){vec4 c=modelViewMatrix*vec4(iPos,1.);vec2 vv=(modelViewMatrix*vec4(iVel,0.)).xy;float sp=length(vv);
      vec2 d=sp>1e-4?vv/sp:vec2(0.,1.);vec2 n=vec2(-d.y,d.x);float s=iM.x;float L=s*(1.+iM.y*sp);
      c.xy+=n*position.x*s+d*position.y*L;gl_Position=projectionMatrix*c;vUv=uv;vC=iCol;vS=iM.z;}`,
      fragmentShader: `varying vec2 vUv;varying vec4 vC;varying float vS;
      void main(){vec2 q=vUv*2.-1.;float r=length(q);float a;
      if(vS<.5)a=pow(max(0.,1.-r),2.);else if(vS<1.5)a=exp(-r*r*5.);
      else if(vS<2.5){float b=min(abs(q.x),abs(q.y));a=(b<.3&&max(abs(q.x),abs(q.y))<.9)?1.:0.;}
      else if(vS<3.5)a=(1.-smoothstep(.2,1.,r))*.85;else{a=(abs(q.x)<.8&&abs(q.y)<.8)?1.:0.;}
      a*=vC.a;a=min(a,1.);
      #ifdef ADDM
      gl_FragColor=vec4(vC.rgb*a,0.);
      #else
      gl_FragColor=vec4(vC.rgb*a,a);
      #endif
      }`,
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; fxScene.add(mesh);
  }
  emit(o: Emit) {
    if (this.s.length >= (lite ? this.max / 2 : this.max)) return;
    this.s.push({ p: o.p.clone(), v: o.v ? o.v.clone() : new THREE.Vector3(), c: o.c, life: o.life, max: o.life, s0: o.s, s1: o.s1 ?? 0, drag: o.drag ?? 2, g: o.g ?? 0, st: o.st ?? 0, sh: o.sh ?? 0, a: o.a ?? 1 });
  }
  update(dt: number) {
    let n = 0; const P = this.aP.array as Float32Array, V = this.aV.array as Float32Array, C = this.aC.array as Float32Array, M = this.aM.array as Float32Array;
    this.s = this.s.filter(q => (q.life -= dt) > 0);
    for (const q of this.s) {
      q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt);
      const k = q.life / q.max, i3 = n * 3, i4 = n * 4;
      P[i3] = q.p.x; P[i3 + 1] = q.p.y; P[i3 + 2] = q.p.z; V[i3] = q.v.x * 0.06; V[i3 + 1] = q.v.y * 0.06; V[i3 + 2] = q.v.z * 0.06;
      C[i4] = q.c.r; C[i4 + 1] = q.c.g; C[i4 + 2] = q.c.b; C[i4 + 3] = q.a * Math.min(1, k * 3);
      M[i4] = q.s1 + (q.s0 - q.s1) * k; M[i4 + 1] = q.st; M[i4 + 2] = q.sh; n++;
    }
    this.geo.instanceCount = n; for (const a of [this.aP, this.aV, this.aC, this.aM]) a.needsUpdate = true;
  }
  get count() { return this.s.length; }
}
const padd = new PSys(5000, true), pnrm = new PSys(1500, false);

type Upd = (k: number, o: THREE.Mesh & { setPts?: (p: THREE.Vector3[], w: number | ((x: number) => number)) => void }, f: { t: number }) => void;
interface Fx { obj: THREE.Mesh | null; t: number; dur: number; upd: Upd; main?: boolean }
const fx: Fx[] = [];
function addFx(obj: THREE.Mesh | null, dur: number, upd: Upd, main = false) { if (obj) (main && mainScene ? mainScene : fxScene).add(obj); fx.push({ obj, t: 0, dur, upd, main: main && !!mainScene }); }
const later: { t: number; fn: () => void }[] = [];
export function after(sec: number, fn: () => void) { later.push({ t: sec, fn }); }
const C = (h: string) => new THREE.Color(h);
const hot = (h: string, k: number) => C(h).multiplyScalar(k);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const rv = (s: number) => new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(s);
const bill = (o: THREE.Object3D) => o.quaternion.copy(cam.quaternion);
const camR = () => new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), camU = () => new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);

const starFrag = `uniform float seed;void main(){vec2 q=vUv*2.-1.;float r=length(q);float an=atan(q.y,q.x);
float rays=pow(abs(cos(an*3.+seed)),14.)*(1.-smoothstep(.05,1.,r))+pow(abs(cos(an*5.+seed*2.)),30.)*(1.-smoothstep(.0,.8,r))*.6;
float core=exp(-r*r*14.);float ring=(1.-smoothstep(0.,.07,abs(r-k*.95)))*(1.-k)*.8;
float a=(rays*1.3+core*1.6+ring)*pow(1.-k,1.5);gl_FragColor=vec4(mix(col,vec3(1.),core*.7)*a*1.15,0.);}`;
export function impactStar(p: THREE.Vector3, col: string, size: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(starFrag, { seed: { value: Math.random() * 6 } }));
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.copy(p);
  addFx(m, 0.24, (k, o) => { bill(o); o.scale.setScalar(size * (0.5 + 1.1 * Math.pow(k, 0.4))); (o.material as THREE.ShaderMaterial).uniforms.k.value = k; });
}
const slashFrag = `uniform float prog;void main(){float an=atan(vP.y,vP.x);if(an<0.)an+=6.2832;float f=an/4.4;float r=length(vP.xy);float w=(r-.55)/.45;
float body=smoothstep(prog-.55,prog,f)*step(f,prog);float thick=smoothstep(0.,1.,f)*.9+.1;
float prof=smoothstep(1.-thick,1.-thick*.5,w)*(1.-smoothstep(.9,1.02,w));float edge=smoothstep(.8,.97,w);
float a=body*prof*(1.-smoothstep(.55,1.,k));gl_FragColor=vec4(mix(col,vec3(1.),edge)*a*2.6,0.);}`;
export function slash(p: THREE.Vector3, col: string, size: number, rot: number) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.55, 1, 40, 1, 0, 4.4), fxMat(slashFrag, { prog: { value: 0 } }));
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.copy(p);
  addFx(m, 0.3, (k, o) => { bill(o); o.rotateZ(rot); o.scale.setScalar(size * (1 + k * 0.2)); const u = (o.material as THREE.ShaderMaterial).uniforms; u.k.value = k; u.prog.value = Math.min(1.05, k * 2.6); });
}
const shockFrag = `void main(){vec2 q=vUv*2.-1.;float r=length(q);float a=smoothstep(.12*(1.-k)+.02,0.,abs(r-k))*(1.-k);gl_FragColor=vec4(col*a*2.,0.);}`;
export function shock(p: THREE.Vector3, col: string, R: number, dur = 0.45) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), fxMat(shockFrag));
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.set(p.x, p.y + 0.05, p.z);
  addFx(m, dur, (k, o) => { o.scale.setScalar(R * (0.3 + 0.7 * Math.pow(k, 0.5))); (o.material as THREE.ShaderMaterial).uniforms.k.value = Math.pow(k, 0.6); });
}
export function sparks(p: THREE.Vector3, col: string, n: number, sp: number, o: { dir?: THREE.Vector3; s?: number; k?: number } = {}) {
  for (let i = 0; i < n; i++) {
    const v = rv(sp * rnd(0.4, 1)); if (o.dir) v.addScaledVector(o.dir, sp * 0.6); v.y += sp * 0.25;
    padd.emit({ p, v, c: hot(col, o.k ?? 3), life: rnd(0.25, 0.5), s: o.s ?? 0.07, s1: 0, drag: 3, g: 6, st: 2.4, sh: 1 });
  }
}
export function smoke(p: THREE.Vector3, col: string, n: number, sp: number, s = 0.6) {
  for (let i = 0; i < n; i++) pnrm.emit({ p: p.clone().add(rv(0.2)), v: rv(sp).setY(rnd(0.3, 1.2) * sp), c: C(col), life: rnd(0.6, 1.1), s: s * 0.5, s1: s * 1.6, drag: 3, g: -0.6, sh: 3, a: 0.55 });
}
const stripFrag = `uniform float A;void main(){float d=abs(vUv.y-.5)*2.;float core=exp(-d*d*28.);float glow=exp(-d*d*3.)*.7;gl_FragColor=vec4((vec3(1.)*core*1.5+col*glow*1.6)*A,0.);}`;
function strip(n: number, col: string) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx: number[] = [];
  for (let i = 0; i < n; i++) { uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, fxMat(stripFrag, { A: { value: 1 } })) as unknown as THREE.Mesh & { setPts: (p: THREE.Vector3[], w: number | ((x: number) => number)) => void };
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.frustumCulled = false;
  const t = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3();
  m.setPts = (pts, w) => {
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; t.subVectors(b, a); v.subVectors(cam.position, pts[i]);
      s.crossVectors(t, v).normalize().multiplyScalar(typeof w === 'function' ? w(i / (n - 1)) : w);
      pos.set([pts[i].x - s.x, pts[i].y - s.y, pts[i].z - s.z, pts[i].x + s.x, pts[i].y + s.y, pts[i].z + s.z], i * 6);
    }
    g.attributes.position.needsUpdate = true;
  };
  return m;
}
const A = (o: THREE.Mesh) => (o.material as THREE.ShaderMaterial).uniforms.A;

// ---- the 7 hit shapes
function claw(p: THREE.Vector3, col: string, n = 3, flip = 1, sz = 1) {
  const R = camR(), U = camU(), a = R.clone().multiplyScalar(-0.42 * flip * sz).addScaledVector(U, 0.42 * sz), perp = R.clone().multiplyScalar(flip).add(U).normalize();
  for (let i = 0; i < n; i++) {
    const s = strip(8, col), off = perp.clone().multiplyScalar((i - (n - 1) / 2) * 0.17 * sz);
    addFx(s, 0.3, (k, o) => {
      const g = Math.min(1, k * 4), pts: THREE.Vector3[] = []; for (let j = 0; j < 8; j++) pts.push(p.clone().add(off).addScaledVector(a, 1 - 2 * g * j / 7));
      o.setPts!(pts, x => 0.05 * sz * Math.sin(Math.PI * (0.15 + 0.85 * x))); A(o).value = 1 - Math.max(0, (k - 0.4) / 0.6);
    });
  }
}
const biteFrag = `void main(){float g=.5*(1.-min(1.,k*5.));vec2 q=vUv;float a=0.;
float top=q.y-(.5+g*.6);float bot=(.5-g*.6)-q.y;float fx=abs(fract(q.x*4.)-.5)*2.;
if(top>-.18&&top<0.)a=step(fx,1.+top/.18);if(top>=0.&&top<.12)a=1.;
if(bot>-.18&&bot<0.)a=max(a,step(fx,1.+bot/.18));if(bot>=0.&&bot<.12)a=1.;
a*=step(.08,q.x)*step(q.x,.92)*(1.-smoothstep(.45,1.,k));gl_FragColor=vec4(mix(col,vec3(1.),.4)*a*.85,0.);}`;
function bite(p: THREE.Vector3, col: string, sz: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1 * sz, 1.1 * sz), fxMat(biteFrag)); (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.copy(p);
  addFx(m, 0.32, (k, o) => { bill(o); (o.material as THREE.ShaderMaterial).uniforms.k.value = k; });
}
function pincer(p: THREE.Vector3, sz: number) {
  const R = camR(), U = camU();
  for (const sd of [-1, 1]) {
    const s = strip(10, '#ffd8a0');
    addFx(s, 0.3, (k, o) => {
      const c = Math.min(1, k * 5), pts: THREE.Vector3[] = [], ctr = p.clone().addScaledVector(R, sd * (0.75 - 0.42 * c) * sz);
      for (let j = 0; j < 10; j++) { const an = (j / 9 - 0.5) * 2.2; pts.push(ctr.clone().addScaledVector(R, -sd * Math.cos(an) * 0.38 * sz).addScaledVector(U, Math.sin(an) * 0.42 * sz)); }
      o.setPts!(pts, x => 0.07 * sz * Math.sin(Math.PI * (0.1 + 0.8 * x))); A(o).value = 1 - Math.max(0, (k - 0.4) / 0.6);
    });
  }
  for (let i = 0; i < 10; i++) pnrm.emit({ p, v: rv(3).setY(rnd(1, 3)), c: C('#8a7258'), life: 0.6, s: 0.07, s1: 0.05, drag: 0.5, g: 12, sh: 4, a: 1 });
}
function dustCone(p: THREE.Vector3, ground: number, dir: THREE.Vector3, n = 12) { for (let i = 0; i < n; i++) pnrm.emit({ p: p.clone().setY(ground + 0.15), v: dir.clone().multiplyScalar(rnd(2, 4)).add(rv(1)).setY(rnd(0.3, 1.2)), c: C('#cbb894'), life: rnd(0.5, 0.9), s: 0.2, s1: 0.5, drag: 3, g: -0.3, sh: 3, a: 0.6 }); }
function dustRing(p: THREE.Vector3, ground: number, n = 16) { for (let i = 0; i < n; i++) { const an = i / n * 6.28; pnrm.emit({ p: new THREE.Vector3(p.x, ground + 0.12, p.z), v: new THREE.Vector3(Math.cos(an) * 3, 0.3, Math.sin(an) * 3), c: C('#cbb894'), life: 0.6, s: 0.2, s1: 0.45, drag: 4, sh: 3, a: 0.6 }); } }
function splash(p: THREE.Vector3, kind: Shot, ground: number, sz: number) {
  if (kind === 'water') {
    for (let i = 0; i < 22 * sz; i++) padd.emit({ p, v: rv(2.5).setY(rnd(1.5, 3.5)), c: hot('#5ab0f0', 1.1), life: rnd(0.5, 0.8), s: 0.08, s1: 0.05, drag: 0.5, g: 9, st: 1.5, sh: 0 });
    shock(new THREE.Vector3(p.x, ground, p.z), '#8fd0ff', 1.4 * sz, 0.4); pnrm.emit({ p, c: C('#dff2ff'), life: 0.35, s: 0.4 * sz, s1: 0.9 * sz, sh: 3, a: 0.5 });
  } else if (kind === 'spore') {
    for (let i = 0; i < 9; i++) pnrm.emit({ p: p.clone().add(rv(0.25)), v: rv(0.9), c: C('#b090e0'), life: rnd(0.8, 1.2), s: 0.35 * sz, s1: 0.8 * sz, drag: 2, g: -0.2, sh: 3, a: 0.8 });
    for (let i = 0; i < 14; i++) padd.emit({ p: p.clone().add(rv(0.3)), v: rv(0.6), c: hot('#d8b8ff', 2.2), life: rnd(0.6, 1), s: 0.08, s1: 0.03, drag: 1, sh: 0 });
  } else if (kind === 'feather') {
    for (let i = 0; i < 12; i++) pnrm.emit({ p, v: rv(2.2).setY(rnd(1, 2.5)), c: C(i % 3 ? '#fff4d8' : '#ffd070'), life: rnd(0.9, 1.4), s: 0.07, s1: 0.07, drag: 4, g: 1.2, st: 3, sh: 0, a: 1 });
    impactStar(p, '#ffe7a0', 1.1 * sz);
  } else if (kind === 'glitter') {
    for (let i = 0; i < 20; i++) padd.emit({ p: p.clone().add(rv(0.35)), v: rv(0.8).setY(rnd(-0.4, 0.4)), c: hot(i % 2 ? '#fff6b0' : '#ffe7a0', 2.6), life: rnd(0.5, 1), s: rnd(0.05, 0.11), s1: 0, drag: 2, g: 0.4, sh: i % 3 ? 0 : 2 });
    impactStar(p, '#fff0a0', 0.9 * sz);
  } else if (kind === 'leaf') {
    for (let i = 0; i < 10; i++) pnrm.emit({ p, v: rv(2).setY(rnd(0.8, 2)), c: C(i % 2 ? '#7fdc5a' : '#4fae4a'), life: rnd(0.8, 1.2), s: 0.09, s1: 0.06, drag: 3, g: 1.5, st: 2, sh: 4, a: 1 });
    impactStar(p, '#a8f08a', 0.9 * sz);
  } else { // stone (the hero's sling) and anything else: a small star and dust
    impactStar(p, '#e8d8b8', 0.8 * sz);
    for (let i = 0; i < 6; i++) pnrm.emit({ p, v: rv(1.6).setY(rnd(0.5, 1.5)), c: C('#b8a888'), life: 0.6, s: 0.12, s1: 0.3, drag: 3, g: -0.2, sh: 3, a: 0.5 });
  }
}

export type Shape = 'claw' | 'bite' | 'ram' | 'pinch' | 'stomp' | 'slash' | 'shot';
export type Shot = 'water' | 'spore' | 'feather' | 'glitter' | 'leaf' | 'stone';
/** how each beast's normal attack lands (spec table 「普攻」); ranged ones fall back to 'shot' by their bolt */
const SHAPE: Record<string, Shape> = {
  emberfox: 'claw', shadecat: 'claw', hearthbadger: 'claw', sproutwing: 'claw',
  stonehound: 'bite', staticmouse: 'bite',
  voltrhino: 'ram', mossshell: 'ram', cloudlamb: 'ram', tideshell: 'ram',
  shardcrab: 'pinch', fluffbun: 'stomp', bubblefrog: 'stomp',
  seraph: 'slash', windweasel: 'slash',
};
const SHOT: Record<string, Shot> = { bubblefrog: 'water', rippleduck: 'water', tideshell: 'water', mushkin: 'spore', shino: 'spore', dawnwing: 'feather', glowmoth: 'glitter', mossdeer: 'leaf', sproutwing: 'leaf' };
const EL_SHOT: Record<string, Shot> = { water: 'water', dark: 'spore', light: 'glitter', plant: 'leaf', wind: 'feather' };
export const shapeOf = (sp: string, ranged: boolean): Shape => ranged ? 'shot' : SHAPE[sp] ?? 'claw';
export const shotOf = (sp: string, el: string): Shot => SHOT[sp] ?? EL_SHOT[el] ?? 'stone';

export interface HitOpts { crit?: boolean; skill?: boolean; adv?: boolean; foe?: boolean; fog?: boolean; sp?: string; el?: string; ground?: number }
/** one landed hit: the attacker's shape (normal hits), the impact star and sparks; returns nothing, purely visual */
export function hitFx(shape: Shape | 'none', p: THREE.Vector3, col: string, dir: THREE.Vector3, o: HitOpts = {}) {
  const sz = (o.foe ? 0.7 : 1) * (o.crit ? 1.25 : 1), ground = o.ground ?? 0;
  if (o.fog) col = '#8a9cff';
  const star = (o.crit ? 2.1 : o.skill ? 0.8 : 1.2) * (o.adv ? 1.25 : 1) * (o.foe ? 0.7 : 1);
  switch (shape) {
    case 'claw': {
      const cross = o.sp === 'shadecat' || o.fog;
      claw(p, cross ? (o.fog ? '#9aa8ff' : '#a874ff') : col, cross ? 2 : 3, 1, sz); if (cross) claw(p, o.fog ? '#9aa8ff' : '#a874ff', 2, -1, sz);
      if (o.fog) for (let i = 0; i < 8; i++) pnrm.emit({ p: p.clone().add(rv(0.3)), v: rv(0.6), c: C('#8a90c8'), life: 0.8, s: 0.2, s1: 0.5, drag: 2, g: -0.3, sh: 3, a: 0.5 });
      break;
    }
    case 'bite': bite(p, col, sz); if (o.sp === 'staticmouse') sparks(p, '#ffe25a', 8, 4, { s: 0.05 }); break;
    case 'ram': dustCone(p, ground, dir, 12); shock(new THREE.Vector3(p.x, ground, p.z), '#e8d8b8', 1.1 * sz, 0.35); break;
    case 'pinch': pincer(p, sz); break;
    case 'stomp': dustRing(p, ground, 16); break;
    case 'slash': slash(p, col, (o.crit ? 1.25 : 0.95) * sz, rnd(-0.6, 0.6)); break;
    case 'shot': splash(p, shotOf(o.sp ?? '', o.el ?? ''), ground, sz); break;
  }
  impactStar(p.clone().addScaledVector(dir, -0.15), col, shape === 'ram' ? star * 1.3 : star);
  sparks(p, col, Math.round((o.crit ? 26 : 14) * (o.foe ? 0.6 : 1)), o.crit ? 7 : 5, { dir, s: o.crit ? 0.09 : 0.07 });
  if (o.crit) sparks(p, '#ffe08a', 14, 8, { dir });
}
/** a knock-out: white burst, dust puff, ground ring */
export function koFx(p: THREE.Vector3, ground: number) {
  sparks(p, '#ffffff', 30, 7); smoke(p, '#e8e0d0', 10, 2.2, 0.7); shock(new THREE.Vector3(p.x, ground, p.z), '#ffffff', 2.2);
}
/** C: post kicks. Hero crit: radial blur + colour split centred on the target */
export function critPost(p: THREE.Vector3) {
  if (lite) return;
  const v = p.clone().project(cam); post.cx = v.x * 0.5 + 0.5; post.cy = v.y * 0.5 + 0.5;
  post.chroma = 0.006; post.zoom = 0.03; post.flash = 0.05;
}
export function koPost() { if (!lite) post.desat = 0.85; }
export function hurtPost() { if (!lite) post.red = 0.55; }

let hold = false;
export function fxUpdate(dt: number, gdt: number) {
  if (hold) { dt = gdt = 0.0001; }
  for (const l of [...later]) if ((l.t -= dt) <= 0) { later.splice(later.indexOf(l), 1); l.fn(); }
  for (const f of [...fx]) {
    f.t += dt; const k = Math.min(1, f.t / f.dur); f.upd(k, f.obj as THREE.Mesh, f);
    if (f.t >= f.dur) {
      fx.splice(fx.indexOf(f), 1); const o = f.obj; if (!o) continue;
      o.removeFromParent(); o.traverse(c => { const m = c as THREE.Mesh; m.geometry?.dispose(); const mt = m.material; if (mt) (Array.isArray(mt) ? mt : [mt]).forEach(x => x.dispose()); });
    }
  }
  padd.update(gdt); pnrm.update(gdt);
  for (const k of ['chroma', 'zoom', 'flash', 'red'] as const) post[k] = Math.max(0, post[k] - dt * (k === 'red' ? 1.8 : k === 'flash' ? 1 : k === 'zoom' ? 0.25 : 0.04));
  post.desat = Math.max(0, post.desat - dt * 1.2);
  if (lite) { post.chroma = post.zoom = post.flash = post.desat = post.red = 0; }
}
export const fxBusy = () => fx.length + padd.count + pnrm.count > 0;
(globalThis as unknown as { __fx: unknown }).__fx = { fxScene, post, n: () => [fx.length, padd.count, pnrm.count], star: impactStar, padd, pnrm, C, hold: (v: boolean) => { hold = v; }, step: (s: number) => { const h = hold; hold = false; for (let i = 0; i < s * 60; i++) fxUpdate(1 / 60, 1 / 60); hold = h; }, clear: () => { for (const f of fx) f.t = f.dur; later.length = 0; fxUpdate(0.001, 0.001); } };

// ================================================================== B: skills (前搖 → 主體 → 命中), batch 1
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const pillarFrag = `uniform float A;void main(){float v=vUv.y;float band=.6+.4*sin(v*18.-t*10.);float edge=pow(abs(sin(vUv.x*3.1416)),.5);
float a=pow(1.-v,1.6)*band*A*(.4+.6*edge);gl_FragColor=vec4(col*a*.75,0.);}`;
/** 前搖: a light pillar on the caster and motes pulled in; ends early when `on()` turns false (interrupted) */
export function windup(g: THREE.Vector3, h: number, col: string, dur: number, on: () => boolean, foe = false) {
  const s = foe ? 0.7 : 1;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * s, 0.7 * s, 3.2 * s, 28, 1, true).translate(0, 1.6 * s, 0), fxMat(pillarFrag, { A: { value: 0 } }));
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.copy(g);
  let end = -1;
  addFx(m, dur + 0.6, (_k, o, f) => {
    const U = (o.material as THREE.ShaderMaterial).uniforms; if (end < 0 && (!on() || f.t >= dur)) end = f.t;
    const a = end < 0 ? Math.min(1, f.t / 0.15) : Math.max(0, 1 - (f.t - end) / 0.25);
    U.A.value = a; U.t.value = f.t; o.scale.set(1 + (1 - a) * 0.4, 1, 1 + (1 - a) * 0.4);
    if (end < 0) for (let i = 0; i < 3; i++) {
      const an = rnd(0, 6.28), r = rnd(1, 1.6) * s, q = V(g.x + Math.cos(an) * r, g.y + rnd(0, h * 1.4), g.z + Math.sin(an) * r);
      padd.emit({ p: q, v: V(g.x - q.x, 0, g.z - q.z).multiplyScalar(4).setY(1.5), c: hot(col, 3), life: 0.25, s: 0.06, s1: 0.02, drag: 0, st: 2, sh: 1 });
    }
  });
}
/** 打斷: blue-white glass shards fly off */
export function shatter(p: THREE.Vector3) {
  for (let i = 0; i < 18; i++) padd.emit({ p, v: rv(rnd(2, 5)).setY(rnd(1, 4)), c: hot(i % 2 ? '#bfe6ff' : '#ffffff', 2.2), life: rnd(0.4, 0.7), s: 0.09, s1: 0.04, drag: 1, g: 9, st: 1, sh: 4 });
  impactStar(p, '#bfe6ff', 1.4);
}
function ball(a: THREE.Vector3, b: THREE.Vector3, col: string, dur: number, arc: number, size: number, trail: (p: THREE.Vector3) => void) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(starFrag, { seed: { value: 0 } })); (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col);
  addFx(m, dur, (k, o) => { bill(o); o.position.lerpVectors(a, b, k).y += Math.sin(k * Math.PI) * arc; o.scale.setScalar(size); (o.material as THREE.ShaderMaterial).uniforms.k.value = 0.15; o.rotateZ(k * 12); trail(o.position); });
}
function scorch(g: THREE.Vector3, R: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), fxMat(`void main(){vec2 q=vUv*2.-1.;float r=length(q);float an=atan(q.y,q.x);
    float c=(1.-smoothstep(0.,.06,abs(fract(an*7./6.2832+r*.4+sin(r*9.)*.05)-.5)*r*2.))*step(r,k*1.4)+(1.-smoothstep(.0,.6,r))*.5;float a=min(1.,c)*(1.-smoothstep(.6,1.,r))*(1.-smoothstep(.7,1.,t));
    gl_FragColor=vec4(vec3(.12,.08,.04)*a,a*.8);}`, {}, NRM));
  m.position.set(g.x, g.y + 0.04, g.z); m.scale.setScalar(R);
  addFx(m, 1.8, (k, o) => { const U = (o.material as THREE.ShaderMaterial).uniforms; U.k.value = Math.min(1, k * 8); U.t.value = k; });
}
function fireball(b: THREE.Vector3, size: number) {
  const sph = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), fxMat(`void main(){float n=sin(vP.x*9.+t*14.)*sin(vP.y*8.-t*17.)*sin(vP.z*10.+t*9.);
    float h=1.-k+n*.25;vec3 c=h>.85?vec3(1.,.7,.35)*.8:h>.6?vec3(1.,.4,.08)*.7:h>.35?vec3(.7,.16,.03)*.6:vec3(.3,.08,.02);
    float a=smoothstep(k-.15,k+.05,.5+.5*n+.25)*(1.-k)*.6;gl_FragColor=vec4(c*a,0.);}`));
  sph.position.copy(b);
  addFx(sph, 0.55, (k, o, f) => { o.scale.setScalar(size * (0.2 + 0.75 * Math.pow(k, 0.35))); const U = (o.material as THREE.ShaderMaterial).uniforms; U.k.value = k; U.t.value = f.t; });
}
function flameCol(g: THREE.Vector3, s: number) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 2.6, 20, 1, true).translate(0, 1.3, 0), fxMat(`void main(){float v=vUv.y;float n=sin(vUv.x*25.+v*6.-t*30.)*.5+.5;float n2=sin(vUv.x*13.-v*9.-t*22.)*.5+.5;
    float h=(1.-v)*(.55+.45*n*n2);vec3 c=h>.6?vec3(1.,.85,.5)*1.6:h>.35?vec3(1.,.45,.1)*1.3:vec3(.8,.15,.03);float a=smoothstep(0.,.25,h)*(1.-k*k)*smoothstep(0.,.08,v+.02);
    gl_FragColor=vec4(c*a*.9,0.);}`));
  m.position.copy(g);
  addFx(m, 0.55, (k, o, f) => { const U = (o.material as THREE.ShaderMaterial).uniforms; U.k.value = k; U.t.value = f.t; o.scale.set(s * (1 - k * 0.4), s * Math.min(1, f.t / 0.08) * (1 + k * 0.3), s * (1 - k * 0.4)); });
}
function jag(a: THREE.Vector3, b: THREE.Vector3, n: number, amp: number) {
  const pts: THREE.Vector3[] = []; for (let i = 0; i < n; i++) { const k = i / (n - 1), p = a.clone().lerp(b, k); if (i && i < n - 1) p.add(rv(amp * Math.sin(k * Math.PI) + amp * 0.3)); pts.push(p); } return pts;
}
function zap(a: THREE.Vector3, b: THREE.Vector3, col: string, w = 0.11, dur = 0.38) {
  const s = strip(14, col); let tt = 0;
  addFx(s, dur, (k, o, f) => { if (f.t >= tt) { tt = f.t + 0.04; o.setPts!(jag(a, b, 14, 0.28), () => w * (1 - k * 0.6)); } A(o).value = (1 - k) * (0.7 + 0.3 * Math.random()); });
}
function blossom(g: THREE.Vector3) {
  for (let i = 0; i < 8; i++) { const an = i / 8 * 6.28; pnrm.emit({ p: V(g.x, g.y + 0.15, g.z), v: V(Math.cos(an) * 1.6, 0.6, Math.sin(an) * 1.6), c: C(i % 2 ? '#ff9ab8' : '#ffd0e0'), life: 1, s: 0.24, s1: 0.14, drag: 3, g: -0.6, sh: 0, a: 1 }); }
}
/** a healed one: green glow rising, crosses among the motes */
export function healFx(g: THREE.Vector3, h: number) {
  for (let i = 0; i < 26; i++) { const an = rnd(0, 6.28), r = rnd(0.2, 0.7); padd.emit({ p: V(g.x + Math.cos(an) * r, g.y + rnd(0, h), g.z + Math.sin(an) * r), v: V(0, rnd(1.2, 2.4), 0), c: hot('#7cff8a', 2), life: rnd(0.6, 1), s: i % 3 ? 0.14 : 0.3, s1: 0.06, drag: 1, sh: i % 3 ? 1 : 2 }); }
}
function vines(g: THREE.Vector3, hold: number) {
  const vineMat = new THREE.MeshLambertMaterial({ color: 0x3f8a2a }), leafMat = new THREE.MeshLambertMaterial({ color: 0x6fc040, side: THREE.DoubleSide });
  for (let v = 0; v < 3; v++) {
    const ph = v * 2.09, pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) { const h = i / 10, an = ph + h * 4.2, r = 0.62 - h * 0.3; pts.push(V(Math.cos(an) * r, h * 1.15 - 0.15, Math.sin(an) * r)); }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.075, 6), m = new THREE.Mesh(geo, vineMat.clone());
    for (let l = 2; l < 10; l += 2) { const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), leafMat); lf.position.copy(pts[l]).multiplyScalar(1.15); lf.lookAt(0, pts[l].y, 0); lf.rotateZ(0.6); lf.scale.setScalar(0.01); lf.userData.at = l / 10; m.add(lf); }
    m.position.copy(g); const full = geo.index!.count, dur = hold + 0.6;
    addFx(m, dur, (_k, o, f) => {
      const grow = Math.min(1, f.t / 0.22), wither = Math.max(0, (f.t - hold) / 0.6);
      o.geometry.setDrawRange(0, Math.floor(full * grow / 6) * 6);
      o.children.forEach(c => c.scale.setScalar(grow >= c.userData.at ? 1 - wither : 0.01));
      (o.material as THREE.MeshLambertMaterial).color.setHex(0x3f8a2a).lerp(C('#7a5a30'), wither); o.position.y = g.y - wither * 0.5;
      if (wither > 0 && Math.random() < 0.4) pnrm.emit({ p: g.clone().add(rv(0.4)).setY(g.y + rnd(0.3, 1)), v: V(rnd(-0.5, 0.5), -0.3, rnd(-0.5, 0.5)), c: C('#8aa040'), life: 0.8, s: 0.09, s1: 0.07, drag: 2, g: 1, sh: 4, a: 1 });
    }, true);
  }
  for (let i = 0; i < 14; i++) pnrm.emit({ p: V(g.x, g.y + 0.1, g.z), v: rv(2).setY(rnd(1.5, 3)), c: C('#6a4a2a'), life: 0.6, s: 0.08, s1: 0.05, drag: 1, g: 10, sh: 4, a: 1 });
}
function shellDome(g: THREE.Vector3, R: number, col: string, hex: boolean, dur: number) {
  const geo = hex ? new THREE.CylinderGeometry(R, R, R * 1.3, 6, 1, true).translate(0, R * 0.65, 0) : new THREE.SphereGeometry(R, 24, 16, 0, Math.PI * 2, 0, Math.PI / 1.8);
  const m = new THREE.Mesh(geo, fxMat(hex ? `void main(){float e=smoothstep(.85,1.,abs(vUv.x*6.-floor(vUv.x*6.)-.5)*2.)+smoothstep(.9,1.,vUv.y)*.6;float a=(.18+e*.9)*(1.-k*k);gl_FragColor=vec4(col*a*1.4,0.);}`
    : `void main(){float w=.5+.5*sin(vP.y*9.-t*4.+vP.x*3.);float e=pow(1.-abs(normalize(vP).y),3.);float a=(.03+.07*w+e*.2)*(1.-k);gl_FragColor=vec4(col*a,0.);}`));
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.copy(g);
  addFx(m, dur, (k, o, f) => { const U = (o.material as THREE.ShaderMaterial).uniforms; U.k.value = k; U.t.value = f.t; o.scale.setScalar(Math.min(1, f.t / 0.15)); o.rotation.y = f.t * 0.4; });
}
function taunt(g: THREE.Vector3, h: number) { // red 「!」 over a foe that turns on the shell
  for (let i = 0; i < 4; i++) padd.emit({ p: V(g.x, g.y + h + 0.3 + i * 0.09, g.z), v: V(0, 0.4, 0), c: hot('#ff4a3a', 2.4), life: 0.7, s: i === 3 ? 0.07 : 0.05, s1: 0.05, drag: 2, sh: 4 });
}
function stars(g: THREE.Vector3, h: number, col: string) { // dizzy stars circling a stunned head
  const c = g.clone().setY(g.y + h + 0.25);
  addFx(null, 0.9, (_k, _o, f) => { for (let i = 0; i < 3; i++) { const an = f.t * 7 + i * 2.09; padd.emit({ p: V(c.x + Math.cos(an) * 0.35, c.y, c.z + Math.sin(an) * 0.35), c: hot(col, 2.4), life: 0.12, s: 0.08, s1: 0.05, sh: 2 }); } });
}
function ripples(a: THREE.Vector3, b: THREE.Vector3, col: string) { for (let i = 0; i < 4; i++) after(i * 0.07, () => shock(a.clone().lerp(b, (i + 1) / 4), col, 0.8, 0.4)); }

/** a flat flame ring around p, tilted by (rx, rz); grows to R */
function fireRing(p: THREE.Vector3, R: number, rx: number, rz: number, dur = 0.5, col = '#ff8a3a') {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 64), fxMat(`void main(){float an=atan(vP.y,vP.x);float n=.6+.4*sin(an*14.+t*30.);float w=(length(vP.xy)-.82)/.18;
    float a=smoothstep(0.,.4,w)*(1.-smoothstep(.6,1.,w))*n*(1.-k*k);gl_FragColor=vec4(mix(col,vec3(1.,.9,.6),smoothstep(.4,.6,w))*a*1.8,0.);}`));
  (m.material as THREE.ShaderMaterial).uniforms.col.value = C(col); m.position.copy(p); m.rotation.set(-Math.PI / 2 + rx, 0, rz);
  addFx(m, dur, (k, o, f) => { o.scale.setScalar(R * (0.25 + 0.75 * Math.pow(k, 0.4))); const U = (o.material as THREE.ShaderMaterial).uniforms; U.k.value = k; U.t.value = f.t; o.rotateZ(0.08); });
  for (let i = 0; i < 28; i++) { const an = i / 28 * 6.28; padd.emit({ p: p.clone(), v: V(Math.cos(an) * R * 2.2, rnd(0.2, 1), Math.sin(an) * R * 2.2), c: hot(i % 3 ? '#ff7a2a' : '#ffd070', 2.2), life: rnd(0.3, 0.45), s: 0.2, s1: 0.05, drag: 4, st: 1, sh: 1 }); }
}
/** 主角 焰劍旋斬: a 360° fire ring around the hero */
export function heroWhirl(p: THREE.Vector3) { fireRing(p.clone().setY(p.y + 0.6), 2.5, 0, 0, 0.45); shock(p, '#ffb040', 3, 0.4); }
function notes(g: THREE.Vector3, col: string, n: number) { // little glowing notes drifting up
  for (let i = 0; i < n; i++) { const an = rnd(0, 6.28), r = rnd(0.4, 1.2); padd.emit({ p: V(g.x + Math.cos(an) * r, g.y + rnd(0.3, 1), g.z + Math.sin(an) * r), v: V(Math.cos(an) * 0.4, rnd(0.8, 1.4), Math.sin(an) * 0.4), c: hot(col, 2), life: rnd(1, 1.5), s: 0.16, s1: 0.1, drag: 0.6, sh: 2 }); }
}
function mud(g: THREE.Vector3) { // a blue-grey mud puddle that slows
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), fxMat(`void main(){vec2 q=vUv*2.-1.;float r=length(q)+sin(atan(q.y,q.x)*5.)*.08;float a=(1.-smoothstep(.7,1.,r))*.7*(1.-smoothstep(.75,1.,k));gl_FragColor=vec4(vec3(.16,.22,.34)*a,a);}`, {}, NRM));
  m.position.set(g.x, g.y + 0.03, g.z); m.scale.setScalar(0.8);
  addFx(m, 2, (k, o) => { o.scale.setScalar(0.8 * Math.min(1, k * 12)); });
  for (let i = 0; i < 8; i++) pnrm.emit({ p: g.clone().setY(g.y + 0.1), v: rv(1.4).setY(rnd(1, 2.4)), c: C('#3a4a66'), life: 0.6, s: 0.09, s1: 0.06, drag: 1, g: 9, sh: 4, a: 1 });
}
export interface SkillCtx {
  sp: string; col: string; foe: boolean;
  /** caster feet / mid, target feet / mid */
  ug: THREE.Vector3; um: THREE.Vector3; tg: THREE.Vector3; tm: THREE.Vector3; th: number;
  /** everyone the skill hit (feet, height) and the ally it heals */
  hits: { g: THREE.Vector3; h: number }[]; ally?: { g: THREE.Vector3; h: number }; heat?: number; allies?: { g: THREE.Vector3; h: number }[];
}
/** the skill's own look (B, batch 1). Returns false when the beast has no shape yet (the caller falls back to rings) */
export function skillFx(x: SkillCtx): boolean {
  const s = x.foe ? 0.7 : 1, up = (g: THREE.Vector3, h: number) => g.clone().setY(g.y + h * 0.55);
  switch (x.sp) {
    case 'emberfox': { // 焰尾爆: a fire fountain shoots up under the target (upright column)
      const g = x.tg; shock(g, '#ff8a3a', 1.6 * s); flameCol(g, s);
      addFx(null, 0.5, (k) => { for (let i = 0; i < 5; i++) padd.emit({ p: V(g.x + rnd(-0.3, 0.3) * s, g.y + rnd(0, 0.6), g.z + rnd(-0.3, 0.3) * s), v: V(rnd(-0.5, 0.5), rnd(4, 7) * (1 - k * 0.6) * s, rnd(-0.5, 0.5)), c: hot(i % 3 ? '#ff7a2a' : '#ffd070', 2.2), life: rnd(0.3, 0.5), s: 0.32 * s, s1: 0.08, drag: 2, g: 2, st: 0.8, sh: 1 }); });
      smoke(V(g.x, g.y + 1.6 * s, g.z), '#40342c', 8, 1.5, 0.6); return true;
    }
    case 'hearthbadger': { // 爆炎: a lava ball arcs over, round blast + scorch; hotter = bigger
      const heat = 1 + Math.min(0.3, (x.heat ?? 0) * 0.05);
      ball(x.um, x.tm, '#ff7a2a', 0.3, 1.2, 0.9 * s, p => { for (let i = 0; i < 3; i++) padd.emit({ p: p.clone().add(rv(0.08)), v: rv(0.6), c: hot(i ? '#ff7a2a' : '#ffd070', 3), life: rnd(0.25, 0.45), s: 0.22 * s, s1: 0.03, drag: 2, g: -1.5 }); });
      after(0.3, () => { fireball(x.tm, s * heat); impactStar(x.tm, '#ffb050', 2.4 * s); shock(x.tg, '#ff8a3a', 2.6 * s * heat); sparks(x.tm, '#ffa040', 40, 9); smoke(x.tm, '#40342c', 14, 2.5, 0.8); scorch(x.tg, 1.3 * heat); if (!x.foe) post.flash = Math.max(post.flash, 0.04); });
      return true;
    }
    case 'sproutwing': { // 藤縛: a seed flies, the ground cracks, three solid vines hold the target, then wither; the weakest ally blooms
      ball(x.um, x.tm, '#9be060', 0.3, 0.6, 0.45 * s, p => padd.emit({ p, v: rv(0.3), c: hot('#9be060', 1.6), life: 0.25, s: 0.1, s1: 0.02, drag: 2 }));
      after(0.3, () => { scorch(x.tg, 1.3); vines(x.tg, 1.5); });
      if (x.ally) { blossom(x.ally.g); healFx(x.ally.g, x.ally.h); }
      return true;
    }
    case 'cloudlamb': { // 連鎖雷: a little rain cloud over its head, a bolt drops on the first, then jumps sideways
      const cl = x.ug.clone().setY(x.um.y + 1.4);
      for (let i = 0; i < 10; i++) pnrm.emit({ p: cl.clone().add(rv(0.35)), v: rv(0.2), c: C(i % 2 ? '#6a7080' : '#8a90a0'), life: 1, s: 0.3, s1: 0.45, drag: 3, sh: 3, a: 0.8 });
      x.hits.forEach((h, i) => after(0.12 + i * 0.09, () => {
        const top = h.g.clone().setY(h.g.y + 4), m = up(h.g, h.h);
        if (i === 0) zap(top, m, '#ffe25a', 0.14 * s); else zap(up(x.hits[i - 1].g, x.hits[i - 1].h), m, '#ffe25a', 0.1 * s);
        sparks(m, '#ffe25a', 10, 5); post.flash = Math.max(post.flash, x.foe ? 0 : 0.03);
      }));
      return true;
    }
    case 'voltrhino': { // 雷鳴衝: a thick sideways bolt from the charge, jumping through up to 3
      let prev = x.um; x.hits.forEach((h, i) => after(i * 0.09, () => { const m = up(h.g, h.h); zap(prev.clone().setY(m.y), m, '#ffe25a', 0.16 * s); prev = m; dustCone(h.g, h.g.y, h.g.clone().sub(x.ug).setY(0).normalize(), 6); }));
      return true;
    }
    case 'mossshell': { // 苔癒: petals drift to the ally, a flower opens at its feet, green cross rises
      if (!x.ally) return false; const a = x.ally;
      for (let i = 0; i < 10; i++) pnrm.emit({ p: x.um.clone().add(rv(0.3)), v: a.g.clone().sub(x.ug).multiplyScalar(1.6).setY(1.2), c: C(i % 2 ? '#ff9ab8' : '#ffd0e0'), life: 0.6, s: 0.1, s1: 0.08, drag: 1.5, g: 2, sh: 0, a: 1 });
      after(0.35, () => { blossom(a.g); healFx(a.g, a.h); });
      return true;
    }
    case 'staticmouse': { // 靜電: a crackling blue-white ball shell bursts round it; dizzy sparks on the ones it hits
      shellDome(x.ug, 2.2 * s, '#bfe6ff', false, 0.3); sparks(x.um, '#dff4ff', 30, 8);
      for (let i = 0; i < 6; i++) { const an = rnd(0, 6.28); zap(x.um, x.ug.clone().add(V(Math.cos(an) * 2.4 * s, 0.4, Math.sin(an) * 2.4 * s)), '#bfe6ff', 0.05, 0.2); }
      for (const h of x.hits) stars(h.g, h.h, '#ffe25a');
      return true;
    }
    case 'stonehound': { // 守門咆哮: three fan-shaped sound waves push forward; stars over the stunned
      const dir = x.tg.clone().sub(x.ug).setY(0).normalize(), yaw = Math.atan2(dir.x, dir.z);
      for (let i = 0; i < 3; i++) after(i * 0.1, () => {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32, 1, -0.7, 1.4).rotateX(-Math.PI / 2), fxMat(`void main(){gl_FragColor=vec4(col*(1.-k)*1.6,0.);}`));
        (m.material as THREE.ShaderMaterial).uniforms.col.value = C('#e8dcc8'); m.position.copy(x.ug).setY(x.um.y); m.rotation.y = yaw - Math.PI / 2;
        addFx(m, 0.45, (k, o) => { o.scale.setScalar((0.6 + k * 2.4) * s); (o.material as THREE.ShaderMaterial).uniforms.k.value = k; });
      });
      for (const h of x.hits) stars(h.g, h.h, '#ffe7a0');
      return true;
    }
    case 'bubblefrog': { // 泡泡彈: one big bubble wraps the target, pops after 0.6 s; a puddle under it
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.75 * s, 24, 16), fxMat(`void main(){vec3 n=normalize(vP);float f=pow(1.-abs(n.z),2.5);float a=(.12+f*.9)*(1.-k*k*k);gl_FragColor=vec4(mix(col,vec3(1.),f*.5)*a*1.2,0.);}`));
      (m.material as THREE.ShaderMaterial).uniforms.col.value = C('#8fd0ff'); m.position.copy(x.tm);
      addFx(m, 0.6, (k, o) => { bill(o); o.scale.setScalar(Math.min(1, k * 6) * (1 + Math.sin(k * 30) * 0.03)); });
      after(0.6, () => splash(x.tm, 'water', x.tg.y, s));
      shock(x.tg, '#5ab0f0', 1.2 * s, 1.2);
      return true;
    }
    case 'rippleduck': { // 漣漪彈: water rings run along the ground to the target, a water column there
      ripples(x.ug, x.tg, '#8fd0ff');
      after(0.3, () => { for (let i = 0; i < 24; i++) padd.emit({ p: x.tg.clone().setY(x.tg.y + 0.1), v: V(rnd(-0.6, 0.6), rnd(4, 6), rnd(-0.6, 0.6)), c: hot('#5ab0f0', 1.2), life: rnd(0.4, 0.7), s: 0.09, s1: 0.05, drag: 0.5, g: 12, st: 1.5 }); });
      return true;
    }
    case 'fluffbun': { // 絨球旋風: a soft round fluff whirl (puffs, not lines), fluff drifting away
      const g = x.tg;
      addFx(null, 1.1, (k, _o, f) => {
        for (let i = 0; i < 5; i++) { const h = rnd(0, 1), an = f.t * 9 + rnd(0, 6.28), r = (0.35 + h * 0.75) * s;
          pnrm.emit({ p: V(g.x + Math.cos(an) * r, g.y + h * 2 * s * Math.min(1, k * 5), g.z + Math.sin(an) * r), v: V(-Math.sin(an) * 3.5, 0.8, Math.cos(an) * 3.5), c: C(i % 2 ? '#fffaf0' : '#d8f4ec'), life: 0.35, s: 0.16 + h * 0.12, s1: 0.28 + h * 0.2, drag: 1, sh: 3, a: 0.9 * (1 - k) }); }
      });
      for (let i = 0; i < 24; i++) pnrm.emit({ p: g.clone().setY(g.y + rnd(0.2, 1.6)), v: rv(2.5).setY(rnd(0.2, 1)), c: C('#fffdf6'), life: rnd(1.2, 1.8), s: 0.06, s1: 0.05, drag: 2.5, g: 0.4, sh: 0, a: 1 });
      shock(g, '#e8fff8', 2.2 * s); return true;
    }
    case 'shardcrab': case 'tideshell': { // 硬殼 (amber hex rock plates) / 縮殼 (flowing water film); taunted foes get a red !
      const crab = x.sp === 'shardcrab'; shellDome(x.ug, 1.1 * s, crab ? '#ffb040' : '#7cc8f8', crab, 1.6);
      if (crab) for (let i = 0; i < 10; i++) pnrm.emit({ p: x.um.clone().add(rv(0.8)), v: x.um.clone().sub(x.um.clone().add(rv(0.8))).multiplyScalar(3), c: C('#9a8264'), life: 0.3, s: 0.12, s1: 0.06, drag: 0, sh: 4, a: 1 });
      for (const h of x.hits) taunt(h.g, h.h);
      return true;
    }
    case 'mushkin': { // 孢暗吸: a purple spore cloud over the target, motes flow back to the caster (the only skill that pulls back)
      splash(x.tm, 'spore', x.tg.y, s * 1.4);
      addFx(null, 0.8, () => { for (let i = 0; i < 3; i++) { const q = x.tm.clone().add(rv(0.3)); padd.emit({ p: q, v: x.um.clone().sub(q).multiplyScalar(2.4), c: hot('#c8a0ff', 2.6), life: 0.42, s: 0.07, s1: 0.03, drag: 0, st: 2, sh: 1 }); } });
      return true;
    }
    case 'glowmoth': { // 螢光粉: a twinkling dust cloud settles slowly; the foes carry glints (weak)
      const g = x.tg; addFx(null, 1.2, () => { for (let i = 0; i < 4; i++) padd.emit({ p: V(g.x + rnd(-1.6, 1.6) * s, g.y + rnd(1.4, 2.4), g.z + rnd(-1.6, 1.6) * s), v: V(0, -rnd(0.8, 1.4), 0), c: hot(i % 2 ? '#fff6b0' : '#ffe7a0', 2.6), life: rnd(0.8, 1.3), s: rnd(0.05, 0.1), s1: 0, drag: 0.5, sh: i % 3 ? 0 : 2 }); });
      for (const h of x.hits) after(0.5, () => splash(up(h.g, h.h), 'glitter', h.g.y, 0.6));
      return true;
    }
    case 'windweasel': { // 疾風連斬: three pale green wind blades land one after another
      for (let i = 0; i < 3; i++) after(i * 0.14, () => { slash(x.tm, '#b8ffd8', (i === 2 ? 1.25 : 0.95) * s, i * 1.1 - 1.1); for (let j = 0; j < 6; j++) padd.emit({ p: x.tm.clone().add(rv(0.4)), v: rv(4), c: hot('#c8ffe0', 1.8), life: 0.25, s: 0.06, s1: 0, drag: 2, st: 3, sh: 1 }); });
      return true;
    }
    case 'shadecat': { // 影襲: violet smoke where it stood (an after-image), crossed claws on the weakest
      smoke(x.um, '#3a2a55', 12, 1.2, 0.7); for (let i = 0; i < 10; i++) padd.emit({ p: x.um.clone().add(rv(0.3)), v: x.tm.clone().sub(x.um).multiplyScalar(3), c: hot('#a874ff', 2), life: 0.2, s: 0.12, s1: 0.03, drag: 0, st: 3, sh: 1 });
      after(0.05, () => { hitFx('claw', x.tm, '#a874ff', V(1, 0, 0), { sp: 'shadecat', crit: true }); });
      return true;
    }
    case 'dawnwing': { // 晨光: a golden beam to the target, warm feathers drift down over every ally
      zap(x.um, x.tm, '#ffe7a0', 0.12 * s, 0.3);
      for (const a of x.allies ?? []) { for (let i = 0; i < 5; i++) pnrm.emit({ p: V(a.g.x + rnd(-0.6, 0.6), a.g.y + rnd(1.6, 2.4), a.g.z + rnd(-0.6, 0.6)), v: V(rnd(-0.3, 0.3), -0.6, rnd(-0.3, 0.3)), c: C('#fff4d8'), life: 1.4, s: 0.14, s1: 0.1, drag: 1, g: 0.2, sh: 0, a: 1 }); healFx(a.g, a.h); }
      return true;
    }
    case 'mossdeer': { // 森之歌: notes rise round the deer, everyone glows green
      notes(x.ug, '#9be0a0', 14); shock(x.ug, '#7cff8a', 3 * s, 0.7);
      for (const a of x.allies ?? []) after(0.2, () => healFx(a.g, a.h));
      return true;
    }
    case 'seraph': { // 焰翼: two crossed flame rings sweep round her
      const c = x.ug.clone().setY(x.um.y); fireRing(c, 2.8, 0.35, 0, 0.55); after(0.08, () => fireRing(c, 2.8, -0.35, 0, 0.55, '#ffb040'));
      shock(x.ug, '#ff8a3a', 3.2, 0.5); if (!x.foe) post.flash = Math.max(post.flash, 0.04);
      return true;
    }
    case 'boss': { // 巢主/巨龜: the ground cracks, a heavy shockwave, a shell, and blue mud under everyone it slows
      scorch(x.ug, 2.2); shock(x.ug, '#c8a070', 4.5, 0.6); after(0.12, () => shock(x.ug, '#c8a070', 3, 0.5)); shellDome(x.ug, 1.5, '#9ad0ff', true, 1.2);
      dustRing(x.ug, x.ug.y, 22); for (const h of x.hits) mud(h.g);
      return true;
    }
  }
  return false;
}
