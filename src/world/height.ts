import { fbm, vnoise } from '../core/rng';
import { inside } from './island';
import { waterAt } from './zones';

// Rolling ground for the island: soft terraced hills (walkable) and small plateaus with a sharp
// one-jump edge. The camp, the ruins and anything registered with addFlat() stay level.

let on = false;
export const STEP = 0.5;
const flats: { x: number; z: number; r: number }[] = [];
export function enableHills() { on = true; }
export function addFlat(x: number, z: number, r: number) { flats.push({ x, z, r }); }
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function heightAt(x: number, z: number): number {
  if (!on) return 0;
  let k = sm(2, 20, inside(x, z));
  for (const f of flats) k = Math.min(k, sm(f.r, f.r + 12, Math.hypot(x - f.x, z - f.z)));
  if (k <= 0) return 0;  // (the camp and ruins are never in the water)
  // hills, stepped into half-block terraces (walkable); risers are drawn as voxel earth blocks
  let h = Math.max(0, fbm(x * 0.016 + 31, z * 0.016 - 17) - 0.4) * 20;
  const f = h / STEP, i = Math.floor(f), fr = f - i;
  h = (i + sm(0.9, 1, fr)) * STEP;
  // plateaus: a ledge about one jump high
  const m = vnoise(x * 0.035 + 7, z * 0.035 + 3);
  h += sm(0.74, 0.742, m) * 1.2;
  // lake valley: a low, mostly flat valley; hills flatten toward the banks and the bed sinks under the water
  const w = waterAt(x, z);
  return h * k * (1 - w.shore) * (1 - w.lake * 0.85) - w.wet * 0.7;
}
/** How steep the ground is here (0 flat, about 1 on a terrace riser or ledge). */
export function steepness(x: number, z: number) {
  return (Math.abs(heightAt(x + 0.35, z) - heightAt(x - 0.35, z)) + Math.abs(heightAt(x, z + 0.35) - heightAt(x, z - 0.35))) / 0.7;
}
