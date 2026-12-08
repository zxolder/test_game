// Art line (camp placement spec v1, 2026-12-08): the straight 6 m fence segment, its placement ghost,
// and the flank-raid marker for the minimap. Logic (budget, collision, saving) stays in defense.ts.
//
// A segment runs from a to b (world x/z, ~6 m). Five posts (both ends + every 1.5 m), two rails, pointed tops.
// End posts are thicker; where two segments meet (ends within 1 m) pass joinA/joinB and the end becomes a
// shared lashed post on a stone footing, so a ring of segments reads as one wall.
// States: 'ok'; 'damaged' (hp < 50%): the upper rail is cracked in the middle and one post leans;
// 'broken' (hp 0): a few stumps, the rails lying on the ground in pieces — the gap stays visible until mended.
// strong (紋石): stone footings under every post and a grey stone cap on the end posts.
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder } from '../core/voxel';

export type FenceState = 'ok' | 'damaged' | 'broken';
export interface FenceLook { state?: FenceState; strong?: boolean; joinA?: boolean; joinB?: boolean; y?: number; seed?: number }

const WOOD = 0x7a4e2c, WOOD_D = 0x5a3820, WOOD_L = 0xb08860, RAIL = 0x8a5a34, ROPE = 0xd8c08a, STONE = 0x8a8680, STONE_D = 0x5e5a56;

export function buildFenceSegment(parent: THREE.Object3D, a: { x: number; z: number }, b: { x: number; z: number }, o: FenceLook = {}) {
  const st = o.state ?? 'ok', rng = new Rng(o.seed ?? Math.round(a.x * 31 + a.z * 17 + b.x * 7 + b.z * 3)), y0 = o.y ?? 0;
  const vb = new VoxelBuilder(rng);
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
  const P = (t: number) => ({ x: a.x + ux * t, z: a.z + uz * t });
  const posts = [0, 1.5, 3, 4.5, L].map(t => Math.min(t, L));
  const leanAt = st === 'damaged' ? 2 : -1;
  posts.forEach((t, i) => {
    const end = i === 0 || i === posts.length - 1, join = (i === 0 && o.joinA) || (i === posts.length - 1 && o.joinB);
    const q = P(t), s = end ? 0.24 : 0.17;
    if (st === 'broken') { // stumps only, uneven
      const h = 0.25 + rng.next() * 0.35; vb.add(q.x, y0 + h / 2, q.z, s, WOOD_D, { sy: h });
      vb.add(q.x + (rng.next() - .5) * .1, y0 + h + 0.05, q.z, s * 0.6, WOOD_L, { sy: 0.1 }); // splintered top
      return;
    }
    const h = (end ? 1.35 : 1.15) + (i % 2) * 0.08, lean = i === leanAt ? 0.18 : 0;
    if (o.strong || join) vb.add(q.x, y0 + 0.08, q.z, s + 0.14, STONE_D, { sy: 0.16 });
    // post as 3 stacked boxes so a lean can shift the upper parts sideways
    for (let k = 0; k < 3; k++) { const yy = y0 + h * (k + 0.5) / 3, off = lean * (k / 2); vb.add(q.x - uz * off, yy, q.z + ux * off, s, k === 2 ? WOOD : WOOD_D, { sy: h / 3 }); }
    // pointed top
    vb.add(q.x - uz * lean, y0 + h + 0.07, q.z + ux * lean, s * 0.62, WOOD_L, { sy: 0.14 });
    vb.add(q.x - uz * lean, y0 + h + 0.17, q.z + ux * lean, s * 0.3, WOOD_L, { sy: 0.08 });
    if (end && o.strong) vb.add(q.x, y0 + h + 0.05, q.z, s + 0.04, STONE, { sy: 0.1 });
    if (join) for (const yy of [0.45, 0.85]) vb.add(q.x, y0 + yy, q.z, s + 0.05, ROPE, { sy: 0.07 }); // lashing where two segments share the post
  });
  // rails: small boxes every 0.11 m (voxels can't rotate, so a diagonal rail is built from short steps)
  const railY = [0.42, 0.86];
  for (let t = 0.1; t < L - 0.05; t += 0.11) {
    for (let r = 0; r < 2; r++) {
      const q = P(t);
      if (st === 'broken') { // pieces on the ground, some missing
        if (rng.next() < 0.75) continue;
        vb.add(q.x + (rng.next() - .5) * .5, y0 + 0.06, q.z + (rng.next() - .5) * .5, 0.12, RAIL, { sx: 0.5, sy: 0.08, sz: 0.12 }); continue;
      }
      let yy = railY[r];
      if (st === 'damaged' && r === 1 && Math.abs(t - L / 2) < 0.7) { if (Math.abs(t - L / 2) < 0.2) continue; yy -= 0.12 * (1 - Math.abs(t - L / 2) / 0.7); } // cracked, sagging upper rail
      vb.add(q.x, y0 + yy, q.z, 0.13, (Math.floor(t / 0.9) + r) % 3 ? RAIL : WOOD, { sy: 0.11, jitter: 0.02 });
    }
  }
  return vb.build(parent);
}

/** Placement ghost: the same segment, see-through green (can place) or red (cannot), always drawn on top. */
const GHOST = { ok: new THREE.MeshBasicMaterial({ color: 0x6aff7a, transparent: true, opacity: 0.45, depthWrite: false }),
  bad: new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.45, depthWrite: false }) };
export function tintGhost(g: THREE.Object3D, ok: boolean) {
  g.traverse(m => { const mesh = m as THREE.Mesh; if (mesh.isMesh) { mesh.material = ok ? GHOST.ok : GHOST.bad; mesh.castShadow = false; mesh.renderOrder = 10; } });
}
export function fenceGhost(parent: THREE.Object3D, a: { x: number; z: number }, b: { x: number; z: number }, ok: boolean, y = 0) {
  const g = buildFenceSegment(parent, a, b, { y }); tintGhost(g, ok);
  // a flat footprint strip under it, so the line reads even from above
  const L = Math.hypot(b.x - a.x, b.z - a.z), strip = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.4, 0.9), ok ? GHOST.ok : GHOST.bad);
  strip.rotation.set(-Math.PI / 2, 0, -Math.atan2(b.z - a.z, b.x - a.x)); strip.position.set((a.x + b.x) / 2, y + 0.03, (a.z + b.z) / 2); strip.renderOrder = 9; g.add(strip);
  return g;
}
/** Ghost for a defence post while it is being moved: a ring the size of its detection range plus a pad. */
export function postGhost(parent: THREE.Object3D, x: number, z: number, range: number, ok: boolean, y = 0) {
  const g = new THREE.Group(), m = ok ? GHOST.ok : GHOST.bad;
  const pad = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), m); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.04; g.add(pad);
  const ring = new THREE.Mesh(new THREE.RingGeometry(range - 0.12, range, 64), m); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  g.position.set(x, y, z); g.renderOrder = 9; parent.add(g); return g;
}
/** CSS colours for the reason line next to the ghost (太近營火、重疊…). */
export const GHOST_TEXT = { ok: '#9ff0a0', bad: '#ff8a7a' };

/** Minimap: the flank raid's horn, pinned to the rim in its direction (dx, dz in minimap space, already rotated).
 *  Call inside drawMini where the raid arrows are drawn; t = performance.now(). An orange disc with a horn,
 *  a ring that ripples outward every 0.8 s, and an arrow pointing out of the map. */
export function drawFlankMark(c: CanvasRenderingContext2D, dx: number, dz: number, R: number, t: number) {
  const l = Math.hypot(dx, dz) || 1, x = dx / l * (R - 9), z = dz / l * (R - 9), ph = (t / 800) % 1;
  c.save(); c.translate(x, z);
  c.globalAlpha = 1 - ph; c.strokeStyle = '#ffb040'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 7 + ph * 10, 0, 7); c.stroke(); c.globalAlpha = 1;
  c.save(); c.rotate(Math.atan2(z, x)); c.fillStyle = '#1a0806'; c.beginPath(); c.moveTo(14, 0); c.lineTo(7, -6); c.lineTo(7, 6); c.closePath(); c.fill();
  c.fillStyle = '#ffb040'; c.beginPath(); c.moveTo(12.5, 0); c.lineTo(8, -4); c.lineTo(8, 4); c.closePath(); c.fill(); c.restore();
  c.fillStyle = '#1a0806'; c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill(); c.fillStyle = '#ff8a2a'; c.beginPath(); c.arc(0, 0, 6.5, 0, 7); c.fill();
  // horn glyph: a curved cone, bell to the right
  c.fillStyle = '#fff0c0'; c.beginPath(); c.moveTo(-4.5, 1.5); c.quadraticCurveTo(-1, 2.5, 3.5, -3); c.lineTo(4.5, 2.5); c.quadraticCurveTo(0, 4.5, -4.5, 3); c.closePath(); c.fill();
  c.fillStyle = '#1a0806'; c.fillRect(-5, 1, 1.5, 2.5);
  c.restore();
}
