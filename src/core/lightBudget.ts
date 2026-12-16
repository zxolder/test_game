import * as THREE from 'three';
import { safeGfxScan } from './safeGfx';

/**
 * Keeps the number of point lights the renderer sees fixed and small.
 * Every point light adds uniforms to the voxel (standard) shader; with dozens of
 * buildings, fire/thunder beasts and torches the shader blew past some GPUs'
 * uniform limit and stopped compiling, leaving every voxel invisible (only
 * shadows drawn). We keep only the MAX nearest lit ones visible, and a
 * constant count also stops the shader recompiling whenever a light appears.
 */
export const MAX_POINT = 8;
/** how many the current quality level allows (quality.ts: 高 8, 中/低 4) */
export const pointCap = { v: 4 };
const all: THREE.PointLight[] = [];
let scanT = 0;
const wp = new THREE.Vector3();

function chainVisible(o: THREE.Object3D | null) {
  for (; o; o = o.parent) if (!o.visible && !(o as THREE.PointLight).isPointLight) return false;
  return true;
}

export function lightBudget(scene: THREE.Scene, focus: THREE.Vector3, dt: number) {
  scanT -= dt;
  if (scanT <= 0) {
    scanT = 0.3; all.length = 0;
    scene.traverse(o => { if ((o as THREE.PointLight).isPointLight) all.push(o as THREE.PointLight); });
    safeGfxScan(scene);
  }
  const ranked = all.filter(l => l.parent && chainVisible(l.parent)).map(l => {
    l.getWorldPosition(wp);
    const d = wp.distanceToSquared(focus);
    return { l, s: l.intensity > 0.01 ? d : 1e9 + d }; // lit ones first, then dark fillers keep the count steady
  }).sort((a, b) => a.s - b.s);
  for (const l of all) l.visible = false;
  for (let i = 0; i < Math.min(pointCap.v, MAX_POINT, ranked.length); i++) ranked[i].l.visible = true;
}
