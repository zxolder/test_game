import type { BiomeId } from './zones';
/** Nest-lord titles (planning line, user pick 2026-12-03): shown instead of the evolved name. */
export const LORD_TITLE: Partial<Record<BiomeId, string>> = { moss: '苔丘之主', wind: '疾鈴之主', lake: '鏡沼之主', shroom: '螢傘之主', thunder: '裂雷之主', rim: '崖鉗之主' };
export const lordTitle = (b: BiomeId) => LORD_TITLE[b] ?? '巢主';
