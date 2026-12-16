import { fbm } from '../core/rng';

// The first island of 碎空群島 floats on a sea of clouds: its rim wobbles between ~135 and ~165 m
// from the camp, and past it the ground falls away in a cliff.
export const ISLAND = { x: 6, z: 6, r: 150 };
// the rim only depends on the bearing: a 4096-step table (≈0.23 m apart at the rim) read with linear interpolation.
// inside() runs tens of thousands of times per terrain chunk, so this is much cheaper than three noise calls each time.
const RIM_N = 4096, RIM = new Float32Array(RIM_N + 1);
for (let i = 0; i <= RIM_N; i++) { const a = i / RIM_N * Math.PI * 2 - Math.PI; RIM[i] = ISLAND.r + (fbm(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5) - 0.5) * 60; }
export function islandR(x: number, z: number) {
  const f = (Math.atan2(z - ISLAND.z, x - ISLAND.x) + Math.PI) / (Math.PI * 2) * RIM_N, i = Math.min(RIM_N - 1, Math.floor(f)), t = f - i;
  return RIM[i] + (RIM[i + 1] - RIM[i]) * t;
}
/** Distance inside the rim (negative = over the edge). */
export function inside(x: number, z: number) { return islandR(x, z) - Math.hypot(x - ISLAND.x, z - ISLAND.z); }
