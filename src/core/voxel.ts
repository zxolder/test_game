import * as THREE from 'three';
import { Rng } from './rng';
import { U } from './stage';
import { sinkPatch } from '../world/sink';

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

  build(parent: THREE.Object3D, { cast = true, cutout = false, tex = false, sinkable = true } = {}): THREE.Group {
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
      voxelShade(mat, cutout, tex, sinkable);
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
  // faded right out: hide it, so it stops casting a shadow edge across the floor below
  g.visible = o > 0.02;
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
export function applyCutout(mat: THREE.Material) { voxelShade(mat, true); }

/**
 * Voxel look: every box gets a soft dark rim and a lit top edge (a hand-painted bevel), and the lower
 * part of each box is shaded a little, so stacked blocks read as separate pieces with contact shadow.
 */
export function voxelShade(mat: THREE.Material, cutout: boolean, tex = false, sinkable = true) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vBox; varying vec3 vBoxN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBox = position; vBoxN = normal;`);
    sh.fragmentShader = 'varying vec3 vBox; varying vec3 vBoxN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 bq = abs(vBox) * 2.;                       // 0 at the face centre, 1 at the box edge
        vec3 an = abs(vBoxN);
        float edge = an.y > .5 ? max(bq.x, bq.z) : (an.x > .5 ? max(bq.y, bq.z) : max(bq.x, bq.y));
        float rim = smoothstep(.78, .98, edge);
        float topLip = an.y < .5 ? smoothstep(.8, .97, vBox.y * 2.) : 0.;
        diffuseColor.rgb *= 1. - rim * .2;
        diffuseColor.rgb *= 1. + topLip * .22 + (vBoxN.y > .5 ? .05 : 0.);
        diffuseColor.rgb *= mix(.8, 1., smoothstep(-.5, .15, vBox.y));
      }`);
    if (tex) texPatch(sh);
    if (cutout) cutoutPatch(sh);
    if (sinkable) sinkPatch(sh, U.uSink);
  };
  mat.customProgramCacheKey = () => (cutout ? 'vox-cut' : 'vox') + (tex ? '-tex' : '') + (sinkable ? '-sink' : '');
}

export function cutoutPatch(sh: THREE.WebGLProgramParametersWithUniforms) {
  {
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
  }
}

/**
 * Hand-painted pixel texture for buildings (32 texels per metre, about 4 per building voxel), picked from
 * the voxel's own colour: warm browns get wood grain, greys get stone blocks with mortar, cool blue/red
 * roofs get shingle rows, light plaster gets a soft speckle. Keeps buildings at the same pixel density
 * feel as the sprites standing next to them.
 */
function texPatch(sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.vertexShader = 'varying vec3 vTexW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 texW = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      texW = instanceMatrix * texW;
    #endif
    vTexW = (modelMatrix * texW).xyz;`);
  sh.fragmentShader = `varying vec3 vTexW;
    float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    {
      vec3 an = abs(vBoxN);
      vec2 uv = an.y > .5 ? vTexW.xz : (an.x > .5 ? vTexW.zy : vTexW.xy);
      vec2 px = floor((uv + .0005) * 32.);
      vec3 c = diffuseColor.rgb;
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / (mx + .001);
      float k = 1.;
      if (mx < .02) {}
      else if (c.r > c.b * 1.6 && sat > .35 && mx < .6) {          // wood: planks 4 texels tall, grain streaks, the odd knot
        float row = floor(px.y / 4.), along = an.y > .5 ? px.x : px.x;
        float plank = th(vec2(row, floor(along / 24.)));
        k = .9 + plank * .12;
        if (mod(px.y, 4.) == 0.) k *= .78;
        k *= .94 + th(vec2(floor(along / 3.), px.y)) * .1;
        if (th(px) > .985) k *= .75;
      } else if (sat < .16 && mx < .55) {                           // stone: staggered blocks 8x4 texels, dark mortar
        float row = floor(px.y / 4.), col = floor((px.x + mod(row, 2.) * 4.) / 8.);
        k = .88 + th(vec2(col, row)) * .2;
        if (mod(px.y, 4.) == 0. || mod(px.x + mod(row, 2.) * 4., 8.) == 0.) k *= .72;
        k *= .95 + th(px) * .08;
      } else if (sat > .2 && (c.b > c.r * 1.1 || c.r > c.g * 2.2)) { // roof: shingle rows, staggered tabs
        float row = floor(px.y / 3.), tab = floor((px.x + mod(row, 2.) * 2.) / 4.);
        k = .9 + th(vec2(tab, row)) * .14;
        if (mod(px.y, 3.) == 0.) k *= .8;
        if (an.y > .5) { k = .92 + th(vec2(floor(px.x / 4.), floor(px.y / 4.))) * .12; if (mod(px.y, 4.) == 0.) k *= .85; }
      } else {                                                      // plaster / everything else: soft speckle
        k = .96 + th(px) * .07;
        if (th(floor(px / 3.)) > .93) k *= .93;
      }
      diffuseColor.rgb *= k;
    }`);
}
