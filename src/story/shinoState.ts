// 菇林憶歌: saved progress (kept apart from shino.ts so the beast card can read it without pulling in the world).
// st: 0 not met · 1 met (tell 歐拉) · 2 memory spores · 3 follow to the hut (arr: arrived) · 4 notes read, cook the soup
//     5 to the stone circle (fail: day of a lost fight) · 6 won, 蕈音 joined · 7 歐拉 talked, 憶歸 goal · 8 憶歸 done
export interface ShinoSave { st: number; sp: number[]; gd: number[]; arr?: boolean; fail?: number; hair?: boolean; last?: boolean }
const KEY = 'bf.shino';
export function loadShino(): ShinoSave {
  try { return { st: 0, sp: [], gd: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { st: 0, sp: [], gd: [] }; }
}
export function saveShino(s: ShinoSave) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
/** 憶歸 materials (numbers AO-2), all used up by the ritual */
export const SHINO_MATS: [id: string, n: number, name: string][] = [['rot_core', 1, '腐傘之核'], ['core_mushkin', 1, '菌傘仔之核'], ['ing_glowcap', 3, '螢光菇'], ['crystal', 8, '晶石']];
/** 憶歸 (special evolution) requirements for the beast card: [label, progress text, 0–1]. `have` counts a material (crystal = 晶石). */
export function shinoReqs(lv: number, hearts: number, have: (id: string) => number): [string, string, number][] {
  const s = loadShino();
  return [[`Lv12`, `現在 ${lv}`, Math.min(1, lv / 12)], ['羈絆 3 顆心', `${hearts}/3`, Math.min(1, hearts / 3)],
    ['薇拉的髮繩', s.hair ? '有' : '沒有', s.hair ? 1 : 0], ['舊屋書房的最後一頁（舊屋 Lv2）', s.last ? '讀過了' : '還沒讀', s.last ? 1 : 0],
    ...SHINO_MATS.map(([id, n, name]) => [name, `${Math.min(n, have(id))}/${n}`, Math.min(1, have(id) / n)] as [string, string, number]),
    ['黃昏 17:00 前，在舊屋的「薇拉的菌盆」旁按 F', '儀式', 0]];
}
