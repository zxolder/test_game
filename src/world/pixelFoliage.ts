import * as THREE from 'three';
import { U } from '../core/stage';
import { cutoutPatch } from '../core/voxel';

/**
 * Art direction: tree crowns and bushes are pixel-art billboards (same pixel density as the
 * characters) on voxel trunks, plus soft light shafts under some crowns and drifting dust motes.
 */
const PX = 0.05; // metres per pixel
const BARK = ['#3a2c26', '#54402f', '#6e563e', '#8a7050'].map(h => new THREE.Color(h));
// same hue family as the grass (0x56803a → 0x8aac58), lower contrast so crowns sit in the haze
const LEAF = ['#3a5534', '#4d6c3d', '#628447', '#7b9a52', '#9ab466'].map(h => new THREE.Color(h));
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x: number, y: number) => BAY[(y & 3) * 4 + (x & 3)] / 16 - 0.47;
function rngOf(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const h3 = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** A crown made of overlapping leaf clumps, each shaded as a small sphere lit from the upper left. */
function crownCanvas(seed: number, W: number, H: number, n: number, rmin: number, rmax: number, trunkH = 0) {
  const rnd = rngOf(seed), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, im = g.createImageData(W, H), D = im.data;
  const tn = new Int8Array(W * H).fill(-1), own = new Int16Array(W * H).fill(-1);
  const Hc = H - trunkH * 0.55, cy = Hc * 0.48, rx = W * 0.36, ry = Hc * 0.32;
  if (trunkH) {
    // trunk lit from the left, flaring roots, two limbs reaching into the crown
    const top = H - trunkH;
    for (let y = top; y < H; y++) {
      const f = (y - top) / (H - top), w = 9 + f * 4 + (f > .8 ? (f - .8) * 40 : 0), cx = W / 2 + Math.sin(y * .06 + seed) * 2;
      const l = Math.round(cx - w / 2), r = Math.round(cx + w / 2);
      for (let x = l; x <= r; x++) { if (x < 0 || x >= W) continue; const u = (x - l) / Math.max(1, r - l); let t = u < .22 ? 3 : u < .5 ? 2 : u < .8 ? 1 : 0; if (h3(x, y >> 2, seed) > .8 && t > 0) t--; if (x === l || x === r) t = 0; tn[y * W + x] = 10 + t; }
    }
    for (const sgn of [-1, 1]) for (let i = 0; i < 26; i++) { const x = Math.round(W / 2 + sgn * i * .9), y = Math.round(top + 6 - i * .7); for (let j = 0; j < 4; j++) if (x + j >= 0 && x + j < W && y >= 0) tn[y * W + x + j] = 10 + (j === 0 ? 3 : j === 3 ? 0 : 1); }
  }
  const cl = Array.from({ length: n }, () => { const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()); return { x: W / 2 + Math.cos(a) * rr * rx, y: cy + Math.sin(a) * rr * ry, r: rmin + rnd() * (rmax - rmin), p1: rnd() * 6, p2: rnd() * 6 }; });
  cl.sort((a, b) => a.y - b.y);
  cl.forEach((k, i) => {
    const R = k.r * 1.2;
    for (let y = Math.floor(k.y - R); y <= k.y + R; y++) for (let x = Math.floor(k.x - R); x <= k.x + R; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const dx = x + .5 - k.x, dy = y + .5 - k.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const rr = k.r * (.9 + .1 * Math.sin(a * 5 + k.p1) + .07 * Math.sin(a * 9 + k.p2)); if (d > rr) continue;
      const nx = dx / rr, ny = dy / rr, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      let s = (-nx * .5 - ny * .6 + nz * .6) * .5 + .5; s = s * .75 + (1 - (k.y - (cy - ry)) / (2 * ry)) * .32 + bayer(x, y) * .05;
      tn[y * W + x] = s < .32 ? 0 : s < .47 ? 1 : s < .63 ? 2 : s < .8 ? 3 : 4; own[y * W + x] = i;
    }
  });
  const t2 = tn.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = y * W + x, i = own[k]; if (i < 0) continue;
    for (const q of [k - W, k - 1, k + 1]) if (own[q] >= 0 && own[q] < i) t2[q] = Math.max(0, tn[q] - 1);
    if (tn[k + W] < 0 || tn[k + W] >= 10) t2[k] = 0;
    if (tn[k] >= 3 && h3(x, y, seed) < .02) t2[k] = 4;
  }
  for (let i = 0; i < W * H; i++) { const t = t2[i]; if (t < 0) continue; const col = t >= 10 ? BARK[t - 10] : LEAF[t]; D[i * 4] = col.r * 255; D[i * 4 + 1] = col.g * 255; D[i * 4 + 2] = col.b * 255; D[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}

function billboardMat(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    cutoutPatch(sh);
  };
  m.customProgramCacheKey = () => 'pix-billboard';
  return m;
}
function billboardGeo(W: number, H: number) {
  const g = new THREE.PlaneGeometry(W * PX, H * PX); g.translate(0, H * PX * 0.5, 0);
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}
type Kind = { geo: THREE.BufferGeometry; mat: THREE.Material };
let crowns: Kind[] | null = null, bushes: Kind[] | null = null;
function kinds() {
  if (!crowns) {
    crowns = [11, 29, 47, 63].map(s => ({ geo: billboardGeo(124, 150), mat: billboardMat(crownCanvas(s, 124, 150, 44, 9, 17, 76)) }));
    bushes = [5, 17].map(s => ({ geo: billboardGeo(44, 30), mat: billboardMat(crownCanvas(s, 44, 30, 12, 5, 8)) }));
  }
  return { crowns: crowns!, bushes: bushes! };
}
const tmpV = new THREE.Vector3();
function face(m: THREE.Mesh) {
  m.onBeforeRender = (_r, _s, cam) => {
    if (!(cam as THREE.PerspectiveCamera).isPerspectiveCamera) return;
    const mt = m.material as THREE.MeshLambertMaterial; if (mt.emissiveMap) mt.emissiveIntensity = 0.35 * U.uDay.value; // no glow at night
    m.getWorldPosition(tmpV);
    m.rotation.y = Math.atan2(cam.position.x - tmpV.x, cam.position.z - tmpV.z);
    m.updateMatrixWorld();
    m.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, m.matrixWorld);
    m.normalMatrix.getNormalMatrix(m.modelViewMatrix);
  };
}

/* light shafts: a tall additive ribbon slanting down from the crown, only by day */
const shaftMat = new THREE.ShaderMaterial({
  uniforms: { uDay: U.uDay, uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float uDay; uniform float uTime; varying vec2 vUv; varying vec3 vW;
    void main(){ float edge = smoothstep(0., .35, vUv.x) * smoothstep(1., .65, vUv.x);
      float len = smoothstep(0., .25, vUv.y) * smoothstep(1., .55, vUv.y);
      float flick = .75 + .25 * sin(uTime * .5 + vW.x * .3 + vW.z * .2);
      gl_FragColor = vec4(vec3(1., .94, .78) * edge * len * flick * .16 * uDay, 1.); }`,
});
const shaftGeo = (() => { const g = new THREE.PlaneGeometry(1.4, 7, 1, 1); g.translate(0, -3.5, 0); g.rotateZ(0.35); return g; })();

export interface Crown { x: number; y: number; z: number; k: number; seed: number; bush?: boolean; shaft?: boolean }
export function buildFoliage(list: Crown[]): THREE.Group {
  const { crowns, bushes } = kinds(), grp = new THREE.Group();
  for (const c of list) {
    const set = c.bush ? bushes : crowns, kd = set[c.seed % set.length];
    const m = new THREE.Mesh(kd.geo, kd.mat); m.position.set(c.x, c.y, c.z); m.scale.set(c.seed & 4 ? -c.k : c.k, c.k, c.k);
    m.castShadow = true; m.receiveShadow = false; face(m); grp.add(m);
    if (c.shaft) { const s = new THREE.Mesh(shaftGeo, shaftMat); s.position.set(c.x + 0.6, c.y + 4.4 * c.k, c.z); face(s); s.renderOrder = 2; grp.add(s); }
  }
  return grp;
}

/** Dust motes drifting around the player: pixel squares, brighter by day, firefly-dim at night. */
export function dustMotes(scene: THREE.Scene) {
  const N = 260, pos = new Float32Array(N * 3), r = rngOf(7);
  for (let i = 0; i < N * 3; i++) pos[i] = r();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uPlayer: U.uPlayer, uDay: U.uDay }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime; uniform vec3 uPlayer; varying float vA;
      void main(){ vec3 box = vec3(26., 7., 26.); vec3 p = position * box;
        p += vec3(sin(uTime*.3 + position.y*20.)*.8, uTime*.12, cos(uTime*.25 + position.x*20.)*.8);
        vec3 w = uPlayer - vec3(box.x*.5, 0., box.z*.5) + mod(p - uPlayer + vec3(box.x*.5, 0., box.z*.5), box);
        w.y = uPlayer.y + mod(p.y, box.y);
        vec4 mv = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(80. / -mv.z, 1., 3.);
        vA = (.5 + .5 * sin(uTime * 1.7 + position.z * 40.)) * smoothstep(40., 8., -mv.z); }`,
    fragmentShader: `uniform float uDay; varying float vA;
      void main(){ vec3 c = mix(vec3(.75, 1., .55), vec3(1., .93, .72), uDay); gl_FragColor = vec4(c * vA * mix(.4, .3, uDay), 1.); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  return pts;
}
