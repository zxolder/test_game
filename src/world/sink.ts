import { CAMP } from './zones';

// 島心衰退 (chapter 1 spec, days 6–7): past the suggested five days the outer ring sinks, east half on day 6,
// west half on day 7. Sunk ground: resource and rich spots greyed out, nests and wild beasts gone, cracks on the map.
export const SINK_R = 80;
export const sink = { day: 0 };
export const sunkEast = () => sink.day >= 6;
export const sunkWest = () => sink.day >= 7;
export function sunk(x: number, z: number) {
  if (sink.day < 6 || Math.hypot(x - CAMP.x, z - CAMP.z) < SINK_R) return false;
  return x >= CAMP.x ? sunkEast() : sunkWest();
}
