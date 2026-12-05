import { inside } from './island';
import { sunk } from './sink';
// Simple box colliders and walkable surfaces (stairs, upper floors).

export interface Collider { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }
export interface Surface { x0: number; x1: number; z0: number; z1: number; solid: boolean; h: (x: number, z: number) => number | null }

/** Colliders grouped by owner (a chunk key, or 'camp') so chunks can drop theirs when unloaded. */
const groups = new Map<string, Collider[]>();
export const surfaces: Surface[] = [];
export const PLAYER_RADIUS = 0.28;

export function addCollider(owner: string, x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = 9) {
  let g = groups.get(owner);
  if (!g) groups.set(owner, (g = []));
  g.push({ x0, x1, z0, z1, y0, y1 });
}
export function dropColliders(owner: string) { groups.delete(owner); }

export function supportAt(x: number, z: number, y: number): number {
  let best = 0;
  for (const s of surfaces) if (x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1) {
    const h = s.h(x, z);
    if (h != null && h <= y + 0.45 && h > best) best = h;
  }
  return best;
}

export function blocked(x: number, z: number, y: number, r = PLAYER_RADIUS): boolean {
  if (inside(x, z) < 0.8) return true; // the island rim
  if (sunk(x, z)) return true; // 島心衰退: the sunk outer ring is closed (you can still walk out if caught inside)
  for (const g of groups.values()) for (const c of g)
    if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1 && y + 1.6 > c.y0 && y + 0.1 < c.y1) return true;
  for (const s of surfaces) if (s.solid && x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1) {
    const h = s.h(x, z);
    if (h != null && h > y + 0.45) return true;
  }
  return false;
}
