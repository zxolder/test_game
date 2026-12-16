import { fbm, vnoise } from '../core/rng';

// Chapter 1 (始源島) eco-zones. The direction from the camp picks the zone, the distance picks the level:
// north = -z (up on the minimap), bearings clockwise. Zone borders wobble 8–12 m so they never read as
// straight lines (same cut as the art thread's terrain concept).

export const CAMP = { x: 6, z: 6 };
export const RINGS = [40, 80, 118];

export type BiomeId = 'camp' | 'wind' | 'moss' | 'lake' | 'shroom' | 'thunder' | 'rim';
export const BIOMES: Record<BiomeId, { name: string; map: string }> = {
  camp: { name: '營地草坡', map: '#5c8a32' },
  wind: { name: '風鈴丘陵', map: '#8f9a3e' },
  moss: { name: '苔語林', map: '#3d6128' },
  lake: { name: '鏡湖溪谷', map: '#4f7f3a' },
  shroom: { name: '螢菇林', map: '#1f3330' },
  thunder: { name: '雷石荒原', map: '#8a7250' },
  rim: { name: '碎空之緣', map: '#6c7280' },
};

export function biomeAt(x: number, z: number): BiomeId {
  const dx = x - CAMP.x, dz = z - CAMP.z, r = Math.hypot(dx, dz);
  const j = (vnoise(dx / 18 + 7, dz / 18 + 3) - 0.5) * 20;
  if (r + j * 0.6 >= 118) return 'rim';
  if (r + j * 0.4 < 40) return 'camp';
  const b = ((Math.atan2(dx, -dz) * 180 / Math.PI + j * 1.6) % 360 + 720) % 360;
  if (b >= 340 || b < 70) return 'wind';
  if (b < 150) return 'thunder';
  if (b < 220) return 'lake';
  if (b >= 270 && r + j > 88) return 'shroom';
  return 'moss';
}

/** Zone at a jittered spot: sampling this per blade or vertex gives a dithered 2–4 m blend at borders. */
export function biomeNear(x: number, z: number, h: number): BiomeId {
  return biomeAt(x + (h - 0.5) * 6, z + (((h * 7.13) % 1) - 0.5) * 6);
}

/** How much of the ground around here is lake valley (0–1), smooth across the border. */
// remembered on a 0.5 m lattice (nine zone lookups each; the terrain asks for it tens of thousands of times per chunk)
const lakeMemo = new Map<number, number>();
export function lakeness(x: number, z: number) {
  const qx = Math.round(x * 2), qz = Math.round(z * 2), key = (qx + 2048) * 4096 + qz + 2048, m = lakeMemo.get(key);
  if (m !== undefined) return m;
  if (lakeMemo.size > 400000) lakeMemo.clear();
  const v = lakeRaw(qx / 2, qz / 2); lakeMemo.set(key, v); return v;
}
function lakeRaw(x: number, z: number) {
  let n = 0;
  for (const [a, b] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, -5], [5, -5], [-5, 5]]) if (biomeAt(x + a, z + b) === 'lake') n++;
  return n / 9;
}

/**
 * Water in the lake valley: ponds plus a winding stream. Returns 0 on dry ground, rising to 1 a couple of
 * metres in from the bank; anything above 0 is under water. `shore` (0–1) marks the band of sand and reeds.
 */
export function waterAt(x: number, z: number): { wet: number; shore: number; lake: number } {
  const dx = x - CAMP.x, dz = z - CAMP.z, r = Math.hypot(dx, dz);
  const none = { wet: 0, shore: 0, lake: 0 };
  if (r < 28 || r > 132) return none;
  const b = ((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
  if (b < 120 || b > 250) return none;
  const L = lakeness(x, z);
  if (L < 0.5 || r < 46 || r > 112) return { wet: 0, shore: 0, lake: L };
  const pond = fbm(x * 0.03 + 11, z * 0.03 - 5) - 0.55;
  const stream = 0.035 - Math.abs(fbm(x * 0.011 + 3, z * 0.011 + 8) - 0.5);
  const v = Math.max(pond, stream) * Math.min(1, (L - 0.5) * 4) - (1 - L) * 0.05;
  return { wet: Math.max(0, Math.min(1, v / 0.04)), shore: Math.max(0, Math.min(1, 1 + v / 0.05)), lake: L };
}

export interface Zone { tier: number; name: string; lv: [number, number]; biome: BiomeId }

export function zoneAt(x: number, z: number): Zone {
  const d = Math.hypot(x - CAMP.x, z - CAMP.z), biome = biomeAt(x, z), name = BIOMES[biome].name;
  const tier = biome === 'rim' ? 3 : d < RINGS[0] ? 0 : d < RINGS[1] ? 1 : 2;
  const lv: [number, number] = ([[1, 2], [2, 3], [3, 4], [5, 6]] as [number, number][])[tier];
  return { tier, name, lv, biome };
}
