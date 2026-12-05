import * as THREE from 'three';
import { U } from '../core/stage';
import { cutoutPatch } from '../core/voxel';
import { sinkPatch } from './sink';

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
function crownCanvas(seed: number, W: number, H: number, n: number, rmin: number, rmax: number, trunkH = 0, lift = 0) {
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
      let s = (-nx * .5 - ny * .6 + nz * .6) * .5 + .5; s = s * .75 + (1 - (k.y - (cy - ry)) / (2 * ry)) * .32 + bayer(x, y) * .05 + lift;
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

/**
 * Instanced billboards: every instance turns to face the camera around its own vertical axis in the
 * vertex shader, so a crown built from many leaf clumps placed in 3D keeps its depth when the view turns.
 */
function billboardMat(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uDay = U.uDay;
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    cutoutPatch(sh);
    sinkPatch(sh, U.uSink);
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 bbC = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
      float bbS = length(instanceMatrix[0].xyz), bbF = sign(instanceMatrix[0].x + 1e-4);
      vec3 bbTo = cameraPosition - bbC.xyz; bbTo.y = 0.; bbTo = normalize(bbTo + vec3(1e-4, 0., 0.));
      vec3 bbR = vec3(bbTo.z, 0., -bbTo.x);
      vec3 bbW = bbC.xyz + bbR * transformed.x * bbS * bbF + vec3(0., 1., 0.) * transformed.y * length(instanceMatrix[1].xyz);
      vec4 mvPosition = viewMatrix * vec4(bbW, 1.);
      gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = 'uniform float uDay;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uDay;');
  };
  m.customProgramCacheKey = () => 'pix-bb-inst';
  return m;
}
function billboardGeo(W: number, H: number, anchorY: number) {
  const g = new THREE.PlaneGeometry(W * PX, H * PX); g.translate(0, H * PX * (0.5 - anchorY), 0);
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}
type Kind = { geo: THREE.BufferGeometry; mat: THREE.Material };
/* clumps: 2 shapes x 3 shades (underside, middle, sunlit top); trunks: 2 shapes */
let clumps: Kind[][] | null = null, trunks: Kind[] = [];
function kinds() {
  if (!clumps) {
    clumps = [-0.13, 0, 0.12].map(lift => [3, 21].map(sd => ({ geo: billboardGeo(52, 44, 0.5), mat: billboardMat(crownCanvas(sd, 52, 44, 8, 7, 12, 0, lift)) })));
    trunks = [7, 19].map(sd => ({ geo: billboardGeo(60, 100, 0), mat: billboardMat(crownCanvas(sd, 60, 100, 0, 1, 1, 100)) }));
  }
  return { clumps: clumps!, trunks };
}
const tmpV = new THREE.Vector3();
function face(m: THREE.Mesh) {
  m.onBeforeRender = (_r, _s, cam) => {
    if (!(cam as THREE.PerspectiveCamera).isPerspectiveCamera) return;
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
  const { clumps, trunks } = kinds(), grp = new THREE.Group();
  const lists = new Map<Kind, THREE.Matrix4[]>(), put = (k: Kind, m: THREE.Matrix4) => { if (!lists.has(k)) lists.set(k, []); lists.get(k)!.push(m); };
  const M = (x: number, y: number, z: number, sx: number, sy: number) => new THREE.Matrix4().makeScale(sx, sy, 1).setPosition(x, y, z);
  for (const c of list) {
    const r = rngOf(c.seed * 7919 + Math.floor(c.x * 13) + Math.floor(c.z * 31)), k = c.k;
    const flip = (n: number) => (r() < 0.5 ? -n : n);
    if (!c.bush) put(trunks[c.seed % 2], M(c.x, c.y, c.z, flip(k), k));
    // clumps scattered through an ellipsoid crown; shade by height so the top catches the sun
    // crowns are stacked in tiers (a wide lower skirt, a fuller middle, a small top) so dense woods
    // close over into a canopy; bushes are a single low tier
    const tiers = c.bush ? [[0.45, 0.6, 0.3, 4]] : [[4.4, 2.9, 0.9, 12], [5.6, 2.5, 1.0, 14], [6.8, 1.6, 0.7, 8]];
    for (const [ty, trx, tryy, tn0] of tiers) {
      const tn = Math.round(tn0 * (c.bush ? 1 : k * k)); // wider crown = more clumps, clumps keep their size
      const cy = c.y + ty * k, rx = trx * k, ry = tryy * k;
      for (let i = 0; i < tn; i++) {
        const a = r() * Math.PI * 2, u = r() * 2 - 1, rr = Math.cbrt(r()) * 0.8 + 0.2;
        const ox = Math.cos(a) * Math.sqrt(1 - u * u) * rr * rx, oy = u * rr * ry, oz = Math.sin(a) * Math.sqrt(1 - u * u) * rr * rx;
        const yy = ty + oy / k, shade = yy > 6.2 ? 2 : yy < 4.6 ? 0 : 1, s = c.bush ? 0.45 * k : 0.85 + r() * 0.4;
        put(clumps[shade][Math.floor(r() * 2)], M(c.x + ox, cy + oy, c.z + oz, flip(s), s));
      }
    }
    if (c.shaft) { const sm = new THREE.Mesh(shaftGeo, shaftMat); sm.position.set(c.x + 0.6, c.y + 4.4 * k, c.z); face(sm); sm.renderOrder = 2; grp.add(sm); }
  }
  for (const [kd, ms] of lists) {
    const im = new THREE.InstancedMesh(kd.geo, kd.mat, ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = true; im.frustumCulled = false; grp.add(im);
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
