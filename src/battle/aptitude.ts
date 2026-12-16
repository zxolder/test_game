// Individual aptitude (資質): shared by battle (members, wild units) and the wild spawner.

/**
 * Individual aptitude in four grades, fixed per beast by its seed (only health, attack and defence use it):
 * C 40% 0.92–0.97 · B 35% 0.97–1.03 · A 20% 1.03–1.08 · S 5% 1.08–1.12, even within a grade.
 * `boost` multiplies the A and S odds (taken from C): ×2 in a zone whose nest lord was beaten (calm days) or on a thick-fog day.
 */
export const GRADES = [{ g: 'C', lo: 0.92, hi: 0.97 }, { g: 'B', lo: 0.97, hi: 1.03 }, { g: 'A', lo: 1.03, hi: 1.08 }, { g: 'S', lo: 1.08, hi: 1.12 }] as const;
const h01 = (seed: number, k: number) => ((Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
export function aptitude(seed: number, boost = 1) {
  const a = 0.2 * boost, s = 0.05 * boost, w = [1 - 0.35 - a - s, 0.35, a, s];
  let r = h01(seed, 0), i = 0;
  while (i < 3 && r >= w[i]) { r -= w[i]; i++; }
  const G = GRADES[i]; return G.lo + (G.hi - G.lo) * h01(seed, 1);
}
/** Grade letter for an aptitude (old saves are cut by the same bounds, never re-rolled). */
export const gradeOf = (apt: number) => apt < 0.97 ? 'C' : apt < 1.03 ? 'B' : apt < 1.08 ? 'A' : 'S';
/** 異色 (shiny): at least A, S one time in four (12/16 異色優勢). */
export function shinyAptitude(seed: number) { const G = GRADES[h01(seed, 2) < 0.25 ? 3 : 2]; return G.lo + (G.hi - G.lo) * h01(seed, 1); }
/** a shiny below A is lifted to its shiny roll; anything else stays */
export const shinyFloor = (apt: number, seed: number, shiny: boolean) => shiny && apt < 1.03 ? shinyAptitude(seed) : apt;
/** Nest lords: A 70% / S 30%. */
export function lordAptitude(r = Math.random(), k = Math.random()) { const G = GRADES[r < 0.7 ? 2 : 3]; return G.lo + (G.hi - G.lo) * k; }
