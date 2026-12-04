/**
 * The hero's numbers, set by the emblem board (emblem.ts) and read by the fights (battle.ts, defense.ts).
 * Kept in its own import-free module so neither side has to import the other.
 *
 * Planning spec 「主角成長與天賦規格」 定案：紋章盤 (numbers line): no level, a built-in 15% damage cut,
 * small nodes +8% health / +8% attack / +4% cut (cut capped at 35%), base health/attack 100/10 rising by
 * 50/5 after each chapter boss. Hero attack 10 = the old stone (half a beast's attack of the target's
 * level), so `atk` is a multiplier on that: a stone does stoneAtk(lv) × atk, a sword swing ×1.2 of hero
 * attack does stoneAtk(lv) × 2.4 × atk.
 */
export const HERO = {
  perks: new Set<string>(),
  /** attack multiplier (1 = hero attack 10) */
  atk: 1,
  /** damage cut 0–0.35 */
  dr: 0.15,
  /** bonus contract chance from mixed nodes */
  bind: 0,
};
export const perk = (id: string) => HERO.perks.has(id);
