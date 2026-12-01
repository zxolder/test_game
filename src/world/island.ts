import { fbm } from '../core/rng';

// The first island of 碎空群島 floats on a sea of clouds: its rim wobbles between ~135 and ~165 m
// from the camp, and past it the ground falls away in a cliff.
export const ISLAND = { x: 6, z: 6, r: 150 };
export function islandR(x: number, z: number) {
  const a = Math.atan2(z - ISLAND.z, x - ISLAND.x);
  return ISLAND.r + (fbm(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5) - 0.5) * 60;
}
/** Distance inside the rim (negative = over the edge). */
export function inside(x: number, z: number) { return islandR(x, z) - Math.hypot(x - ISLAND.x, z - ISLAND.z); }
