import { forestness } from './terrain';

// Danger rings around the camp: the further out, the stronger the wild creatures and the rarer the finds.

export const CAMP = { x: 6, z: 6 };
export const RINGS = [45, 90, 140];
export interface Zone { tier: number; name: string; lv: [number, number] }

export function zoneAt(x: number, z: number): Zone {
  const d = Math.hypot(x - CAMP.x, z - CAMP.z), forest = forestness(x, z) > 0.55;
  const tier = RINGS.findIndex(r => d < r);
  if (tier === 0) return { tier: 0, name: '營地周邊', lv: [1, 1] };
  if (tier === 1) return { tier: 1, name: forest ? '苔語林' : '風鈴草原', lv: [1, 2] };
  if (tier === 2) return { tier: 2, name: forest ? '幽菌深林' : '雷鳴高原', lv: [2, 3] };
  return { tier: 3, name: '邊境荒野', lv: [3, 4] };
}
