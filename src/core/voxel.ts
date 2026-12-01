import * as THREE from 'three';
import { Rng } from './rng';
import { U } from './stage';

export const boxGeo = new THREE.BoxGeometry(1, 1, 1);

export interface VoxelOpts { sx?: number; sy?: number; sz?: number; glow?: number; jitter?: number }
interface Vox { x: number; y: number; z: number; sx: number; sy: number; sz: number; c: number; glow?: number; j: number }

/** Collects boxes and turns them into (at most) two instanced meshes: lit voxels and glowing voxels. */
export class VoxelBuilder {
  private lit: Vox[] = [];
  private glow: Vox[] = [];
  constructor(private rng: Rng = new Rng(1)) {}

  get count() { return this.lit.length + this.glow.length; }

  /** Added to every y, so a prop can be built in local terms and set on a hill. */
  yOff = 0;
  add(x: number, y: number, z: number, s: number, c: number, o: VoxelOpts = {}) {
    y += this.yOff;
    (o.glow ? this.glow : this.lit).push({ x, y, z, sx: o.sx ?? s, sy: o.sy ?? s, sz: o.sz ?? s, c, glow: o.glow, j: o.jitter ?? 0.12 });
  }

  build(parent: THREE.Object3D, { cast = true, cutout = false } = {}): THREE.Group {
    const grp = new THREE.Group();
    const mats: THREE.Material[] = [];
    const mk = (list: Vox[], mat: THREE.Material) => {
      const m = new THREE.InstancedMesh(boxGeo, mat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
      list.forEach((it, i) => {
        d.position.set(it.x, it.y, it.z); d.scale.set(it.sx, it.sy, it.sz); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
        c.setHex(it.c).multiplyScalar(1 + (this.rng.next() - 0.5) * it.j);
        if (it.glow) c.multiplyScalar(it.glow);
        m.setColorAt(i, c);
      });
      mats.push(mat); grp.add(m); return m;
    };
    if (this.lit.length) {
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 });
      if (cutout) applyCutout(mat);
      const m = mk(this.lit, mat);
      m.castShadow = cast; m.receiveShadow = true;
    }
    if (this.glow.length) mk(this.glow, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    grp.userData.mats = mats;
    parent.add(grp);
    return grp;
  }
}

/** Fade a built voxel group in/out (used for roofs and walls the player walks behind). */
export function setFade(g: THREE.Object3D, target: number, dt: number) {
  const o = (g.userData.op = (g.userData.op ?? 1) + (target - (g.userData.op ?? 1)) * Math.min(1, dt * 8));
  for (const m of g.userData.mats as THREE.Material[]) {
    const t = o < 0.985;
    if (m.userData.t !== t) m.needsUpdate = true;
    m.transparent = t; m.opacity = o; m.depthWrite = !t; m.colorWrite = o > 0.02; m.userData.t = t;
  }
}

export function disposeGroup(g: THREE.Object3D) {
  g.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.geometry && m.geometry !== boxGeo) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) (Array.isArray(mat) ? mat : [mat]).forEach(x => x.dispose());
  });
  g.removeFromParent();
}

/**
 * See-through for scenery: fragments sitting between the camera and the player are dithered away,
 * so trees and rocks never hide the character. Shadows are untouched (the depth pass is not patched).
 */
export function applyCutout(mat: THREE.Material) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uPlayer = U.uPlayer;
    sh.vertexShader = 'varying vec3 vCutW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 cutW = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        cutW = instanceMatrix * cutW;
      #endif
      vCutW = (modelMatrix * cutW).xyz;`);
    sh.fragmentShader = 'uniform vec3 uPlayer; varying vec3 vCutW;\n' + sh.fragmentShader.replace('void main() {', `void main() {
      vec3 cutP = uPlayer + vec3(0., .9, 0.);
      vec3 cutAB = cutP - cameraPosition;
      float cutT = dot(vCutW - cameraPosition, cutAB) / dot(cutAB, cutAB);
      if (cutT > 0. && cutT < .96) {
        float cutD = length(vCutW - (cameraPosition + cutAB * cutT));
        float cutR = 1.1 + cutT * 1.3;
        float cutK = smoothstep(cutR, cutR * .55, cutD);
        vec2 q = floor(gl_FragCoord.xy);
        float bayer = fract(q.x * .5 + q.y * .75 + fract(q.y * .5) * .5 + fract(q.x * .25) * .25);
        if (cutK > bayer) discard;
      }`);
  };
  mat.customProgramCacheKey = () => 'cutout';
}
