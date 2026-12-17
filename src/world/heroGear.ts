import * as THREE from 'three';
import { HERO } from './heroPerks';
import { heightAt } from './height';
import { perk } from './heroPerks';
/** What the 弓手 and 法師 leave on the ground: 藤蔓陷阱, 水遁 puddles, the 漩渦 (placeholder looks until the art line draws them). */
const disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), ring = new THREE.RingGeometry(0.75, 1, 28).rotateX(-Math.PI / 2);
const mat = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
const TRAP = mat(0x5fc050, 0.75), TRAPIN = mat(0x2f6a24, 0.6), PUD = mat(0x58b8f0, 0.5), VOR = mat(0x7fd0ff, 0.55);
let scene: THREE.Scene | undefined;
const pool: THREE.Object3D[] = [];
let vort: THREE.Group | undefined;
export function gearInit(s: THREE.Scene) { scene = s; }
function piece(i: number, kind: 'trap' | 'pud') {
  let g = pool[i];
  if (!g || g.userData.kind !== kind) {
    if (g) g.removeFromParent();
    g = new THREE.Group(); g.userData.kind = kind;
    if (kind === 'trap') { const a = new THREE.Mesh(ring, TRAP), b = new THREE.Mesh(disc, TRAPIN); a.scale.setScalar(0.9); b.scale.setScalar(0.6); g.add(a, b); }
    else { const a = new THREE.Mesh(disc, PUD); a.scale.setScalar(1.5); g.add(a); }
    scene!.add(g); pool[i] = g;
  }
  return g;
}
export function gearUpdate(dt: number, t: number) {
  if (!scene) return;
  if (HERO.vortex) { HERO.vortex.t -= dt; if (HERO.vortex.t <= 0) HERO.vortex = null; }
  for (const p of HERO.traps) p.t -= dt; HERO.traps = HERO.traps.filter(p => p.t > 0);
  const items: ['trap' | 'pud', { x: number; z: number }][] = [...HERO.traps.map(p => ['trap', p] as ['trap', typeof p]), ...HERO.puddles.map(p => ['pud', p] as ['pud', typeof p])];
  items.forEach(([k, p], i) => { const g = piece(i, k); g.visible = true; g.position.set(p.x, heightAt(p.x, p.z) + 0.05, p.z); if (k === 'trap') g.rotation.y = t * 0.6; });
  for (let i = items.length; i < pool.length; i++) pool[i].visible = false;
  if (HERO.vortex) {
    if (!vort) { vort = new THREE.Group(); for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(ring, VOR); m.scale.setScalar(5 - k * 1.5); vort.add(m); } scene.add(vort); }
    vort.visible = true; const v = HERO.vortex; vort.position.set(v.x, heightAt(v.x, v.z) + 0.07, v.z); vort.rotation.y = -t * 3;
    vort.children.forEach((m, k) => m.scale.setScalar((HERO.vortex!.r - k * 1.5) * (0.85 + 0.15 * Math.sin(t * 4 + k))));
  } else if (vort) vort.visible = false;
}
/** 法師 水遁 puddle or 漩渦 at (x, z): slow factor for a foe there (1 = none) */
/** 藤蔓陷阱 numbers with the 弓手's cells: 雙陷阱 (3), 久纏 (+1 s, lasts the phase) */
export const trapMax = () => perk('a_traps') ? 3 : 2;
export const trapLife = () => perk('a_hold') ? 900 : 120;
export const trapStun = () => perk('a_hold') ? 3 : 2;
export function placeTrap(x: number, z: number) { HERO.traps.push({ x, z, t: trapLife() }); while (HERO.traps.length > trapMax()) HERO.traps.shift(); }
/** 漩渦 (深渦: 7 m, 4 s) */
export function placeVortex(x: number, z: number) { const deep = perk('m_deep'); HERO.vortex = { x, z, t: deep ? 4 : 3, r: deep ? 7 : 5 }; }
/** 水彈 slow factor (寒流 25%) */
export const boltSlow = () => perk('m_chill') ? 0.75 : 0.9;
export const puddleAt = (x: number, z: number) => HERO.puddles.some(p => Math.hypot(p.x - x, p.z - z) < 1.5);
/** 藤蔓陷阱: a foe within 1 m springs it (removed); returns true if it did */
export function springTrap(x: number, z: number) {
  const i = HERO.traps.findIndex(p => Math.hypot(p.x - x, p.z - z) < 1); if (i < 0) return false;
  HERO.traps.splice(i, 1); return true;
}
/** 漩渦: pull toward the centre (not the big ones) and slow; returns true if inside */
export function inVortex(pos: THREE.Vector3, big: boolean, dt: number) {
  const v = HERO.vortex; if (!v) return false;
  const dx = v.x - pos.x, dz = v.z - pos.z, d = Math.hypot(dx, dz); if (d > v.r) return false;
  if (!big && d > 0.6) { const s = Math.min(d - 0.5, dt * 2.2); pos.x += dx / d * s; pos.z += dz / d * s; }
  return true;
}
