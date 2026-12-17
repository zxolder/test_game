/**
 * The hero's numbers, set by the emblem board (emblem.ts) and read by the fights (battle.ts, defense.ts) and camp.
 * Kept in its own import-free module so neither side has to import the other.
 *
 * Planning spec 「主角成長與天賦規格」 定案：紋章盤 (numbers line): no level, a built-in 15% damage cut,
 * small nodes +8% health / +8% attack / +4% cut (cut capped at 35%), base health/attack 100/10 rising by
 * 50/5 after each chapter boss. Hero attack 10 = the old stone (half a beast's attack of the target's
 * level), so `atk` is a multiplier on that: a stone does stoneAtk(lv) × atk, a sword swing ×1.2 of hero
 * attack does stoneAtk(lv) × 2.4 × atk.
 */
export const HERO = {
  /** perk keys: big-cell skill ids, plus the notable / keystone / mixed-cell keys of emblem.ts */
  perks: new Set<string>(),
  /** attack multiplier (1 = hero attack 10) */
  atk: 1,
  /** damage cut 0–0.35 */
  dr: 0.15,
  /** damage taken multiplier on top of the cut (焚身之刃 +20%) */
  hurt: 1,
  /** bonus contract chance */
  bind: 0,
  /** the whole party: health, attack and attack-speed bonuses, damage taken multiplier */
  teamHp: 0, teamAtk: 0, teamRate: 0, teamHurt: 1,
  /** command cooldown multiplier (all cuts together at most -50%), extra command seconds */
  cdMul: 1, cmdPlus: 0,
  /** seconds left of 燃步 (+20% attack after a dodge) and 疾風身法 (next swing crits x2) */
  stepT: 0, gust: false,
  /** 後躍: the next arrow's multiplier; 水遁 puddles (slow foes that step in, 1.5 m, seconds left) */
  /** 甘露 cooldown (數值 AS: once per 3 s) */
  dewT: 0,
  nextShot: 1, puddles: [] as { x: number; z: number; t: number }[],
  /** 藤蔓陷阱 (弓手): at most 2, last 120 s; 漩渦 (法師): centre and seconds left */
  traps: [] as { x: number; z: number; t: number }[], vortex: null as null | { x: number; z: number; t: number; r: number },
};
export const perk = (id: string) => HERO.perks.has(id);
