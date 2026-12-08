/** Hero action timings (shared, import-free): seconds from the start of an action to its hit / release frame. */
export type HeroAct = 'swing' | 'whirl' | 'throw' | 'hurt' | 'down' | 'cast';
export const HACT: Record<HeroAct, { row: number; dur: number; hit?: number; hold?: boolean }> = {
  swing: { row: 0, dur: 0.35, hit: 2 }, whirl: { row: 1, dur: 0.5, hit: 2 }, throw: { row: 2, dur: 0.35, hit: 3 },
  hurt: { row: 3, dur: 0.3 }, down: { row: 4, dur: 0.6, hold: true }, cast: { row: 5, dur: 0.5, hit: 4 },
};
export const heroHit = (k: HeroAct) => { const a = HACT[k]; return a.hit !== undefined ? a.dur * a.hit / 6 : 0; };
