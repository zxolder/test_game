// @ts-nocheck
// local concept (not committed): 森冠巨龜 boss as a big pixel sprite in the same SDF pipeline as every beast
import * as THREE from 'three';
import { __px, renderGrid } from '../pixelBeast';
const { sdEll, sdRC, smin, noiseBump, vnoise, trot, setMat } = __px;

function spec(corrupt: boolean) {
  const CR = corrupt ? [[-4, -5, 2, 7], [3, -6.5, 1.6, 5.4], [-7, 3, 1.8, 6], [5, 5, 1.5, 5], [-1, 7.5, 1.6, 5.6], [7.5, -1.5, 1.3, 4.2], [-8.5, -3.5, 1.4, 4.6], [1.5, 2, 1.2, 3.6]] : [];
  const SC = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const x = i * 3.9, z = j * 3.6; const q = 1 - (x / 10.5) ** 2 - (z / 9.2) ** 2; if (q > .08) SC.push([x, 8 + 8.2 * Math.sqrt(q), z, Math.sqrt(q)]); }
  return { zs: 8, fierce: true, eyeGlow: true, keys: ['base', 'belly', 'hard', 'soft'],
    pose(f) { const T = trot(f, 1, .6); return { ...T, hb: T.br * .15 }; },
    map(x, y, z, P) {
      let best = 1e9, m = 0, d = 1e9;
      const U = (v, mm, k = 0) => { if (v < best) { best = v; m = mm; } d = k ? smin(d, v, k) : Math.min(d, v); };
      // shell dome + rim
      let sh = Math.max(sdEll(x, y - 8, z, 10.6, 8.4, 9.3), 5.2 - y); U(sh, 2);
      U(sdEll(x, y - 6.2, z, 11.6, 1.6, 10.2), 2, .6);
      for (const s of SC) { const v = sdEll(x - s[0], y - s[1], z - s[2], 2.1, .7 + s[3] * .5, 2.0); U(v, (y > 13.5 + vnoise(x * .5, z * .5, 2) * 2.5) ? 3 : 2, .3); }
      // legs: thick stone pillars with toe plates
      for (const [lx, lz] of [[6, 6.6], [6, -6.6], [-6, 6.8], [-6, -6.8]]) { U(sdRC(x, y, z, [lx, 6.5, lz], [lx + .4, 1.4, lz * 1.05], 2.5, 3.3), 0, .8); for (const c of [-1.3, 0, 1.3]) U(sdEll(x - lx - 3.1, y - .7, z - lz * 1.05 - c, .9, .7, .6), 2, .2); }
      // neck + heavy head + jaw + beak, brow horns
      const hy = 8.2 + P.hb;
      U(sdRC(x, y, z, [8.5, 7.5, 0], [12.5, hy, 0], 3.2, 2.8), 0, 1.2);
      U(sdEll(x - 15, y - hy - .8, z, 5, 3.8, 4.2), 0, 1.2);
      U(sdEll(x - 15.6, y - hy + 2.4, z, 4.4, 1.6, 3.4), 0, .6); // jaw
      U(sdRC(x, y, z, [18.6, hy + 1.6, 0], [20.6, hy - 1.8, 0], 2, .7), 1, .5); // beak
      for (const s of [-1, 1]) { U(sdRC(x, y, z, [14, hy + 2.6, s * 3.2], [18.4, hy + 1.6, s * 2.4], 1.1, .7), 2, .3); U(sdEll(x - 17.4, y - hy - .3, z - s * 3.35, 1.0, .7, .7), 4, 0); } // brow + eyes
      for (const s of [-1, 1]) { U(sdRC(x, y, z, [12.6, hy + 2.8, s * 3.2], [11.2, hy + 5.4, s * 4.2], 1.3, .35), 2, .4); }
      U(sdEll(x + 12, y - 5.6, z, 2.6, 1.6, 1.8), 0, 1);
      // the crown tree: trunk, roots gripping the shell, wide canopy
      U(sdRC(x, y, z, [-.5, 14, 0], [-1, 23.5, .3], 2.3, 1.3), 1, 1.2);
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + .3, c = Math.cos(a), sn = Math.sin(a); U(sdRC(x, y, z, [c * 1.5 - .5, 15.5, sn * 1.5], [c * 7.5, 12.4, sn * 6.6], 1.1, .5), 1, .6); }
      U(sdRC(x, y, z, [-1, 21, 0], [5, 23.5, 2], .8, .45), 1, .5); // branch holding the lantern
      for (const [lx, ly, lz, rx, ry, rz, o] of [[0, 25.5, 0, 11.5, 3.2, 10, 3], [5.5, 27.8, -2, 5.6, 2.6, 5, 7], [-5, 27.4, 3.5, 5.4, 2.5, 5, 9], [0, 30, 0, 5.4, 2.4, 5, 11], [-8.5, 23.6, -3.5, 4, 2.2, 4, 13], [8, 23.4, 4, 3.8, 2, 4, 15]])
        U(noiseBump(sdEll(x - lx, y - ly, z - lz, rx, ry, rz), x, y, z, .55, 1.5, o), 3, .8);
      U(sdRC(x, y, z, [-5.2, 23.6, -2], [-5.2, 22, -2], .12, .12), 1, 0); // lantern rope
      U(sdEll(x - 5.2, y - 21.2, z - 2, .9, 1.1, .9), 4, 0); // hanging lantern
      if (!corrupt) for (const [fx, fy, fz] of [[-5, 29, 4], [3, 30.5, -3], [6, 27, 4], [-7, 26, -5], [0, 31, 1]]) U(sdEll(x - fx, y - fy, z - fz, .9, .9, .9), 10, 0);
      // corruption: crystal spires through the shell and in the roots
      for (const [cx, cz, r, h] of CR) { const q = Math.max(0, 1 - (cx / 10.6) ** 2 - (cz / 9.3) ** 2); const by = 8 + 8.4 * Math.sqrt(q) - 1;
        U(sdRC(x, y, z, [cx, by, cz], [cx * 1.12, by + h, cz * 1.12], r, .12), 4, .2); U(sdRC(x, y, z, [cx + .8, by, cz - .6], [cx * 1.2 + .8, by + h * .55, cz * 1.2 - .6], r * .6, .1), 4, .1); }
      if (corrupt) U(sdRC(x, y, z, [12.5, hy + 2.6, 0], [11.6, hy + 5.8, 0], .9, .1), 4, .1);
      setMat(m); return d; },
    eyes() { return []; },
    nose() { return null; },
    eye: corrupt ? undefined : undefined };
}
const PAL = (corrupt: boolean) => ({ base: corrupt ? '#6e7a5c' : '#7c9058', belly: '#6a4a2e', hard: corrupt ? '#4e4458' : '#6a5a40', soft: corrupt ? '#5a7a48' : '#6aae44',
  glow: corrupt ? '#b070ff' : '#ffc860', accent: '#ffe8a8' });

export function sprite(corrupt: boolean, yaw = .65, f = 0, size = 360) { return renderGrid(spec(corrupt), PAL(corrupt), yaw, f, size, size - 60); }

/** a flat billboard in the world, same px size per pixel as beasts × 1.25 */
export function place(scene: THREE.Scene, at: THREE.Vector3, camYaw: number, corrupt: boolean, yaw = .65) {
  const { c, gc } = sprite(corrupt, yaw); const S = c.width, px = 0.03;
  const t = (cv) => { const x = new THREE.CanvasTexture(cv); x.magFilter = x.minFilter = THREE.NearestFilter; x.generateMipmaps = false; x.colorSpace = THREE.SRGBColorSpace; return x; };
  const geo = new THREE.PlaneGeometry(S * px, S * px); geo.translate(0, (S - 60 - S / 2) * px, 0); { const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t(c), emissiveMap: t(gc), emissive: 0xffffff, emissiveIntensity: 1.6, alphaTest: .5, side: THREE.DoubleSide }));
  m.position.copy(at); m.rotation.y = camYaw; scene.add(m); return { m, c, gc };
}
