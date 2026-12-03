// Map icons (art line, map-icons.png: one row of 16×16 cells). Big map draws them ×2, the minimap ×1, nearest.
import sheetUrl from './art/map-icons.png';

export const ICON = { camp: 0, ruin_off: 1, ruin_on: 2, heart: 3, nest_on: 4, nest_calm: 5, rich_wood: 6, rich_stone: 7, rich_berry: 8, rich_crystal: 9,
  rich_used: 10, post: 11, lighthouse: 12, tent: 13, stall: 14, egg: 15, hub_story: 16, hub_quest: 17 } as const;
export type IconId = keyof typeof ICON;

/** Legend categories, bottom layer first (draw order: wild dots, rich, nests, NPC homes, ruins, target ring, you). */
export const CATS = [
  { id: 'rich', name: '豐饒點', icon: 'rich_berry' as IconId },
  { id: 'post', name: '派駐中', icon: 'post' as IconId },
  { id: 'nest', name: '巢穴', icon: 'nest_on' as IconId },
  { id: 'npc', name: '居民', icon: 'lighthouse' as IconId },
  { id: 'ruin', name: '遺跡', icon: 'ruin_off' as IconId },
  { id: 'camp', name: '營地', icon: 'camp' as IconId },
] as const;
export type Cat = typeof CATS[number]['id'];
export const LAYER: Record<Cat, number> = { rich: 1, post: 1, nest: 2, npc: 3, ruin: 4, camp: 5 };

/** One thing on the maps. `always`: drawn even in unexplored fog (half see-through), only the ruins. */
export interface MapMark { x: number; z: number; icon: IconId; cat: Cat; name?: string; badge?: 'hub_story' | 'hub_quest'; always?: boolean }

const sheet = new Image(); sheet.src = sheetUrl;
/** Draw an icon centred on (x, y) at k× (16 px cells). */
export function drawIcon(c: CanvasRenderingContext2D, id: IconId, x: number, y: number, k: number, alpha = 1) {
  if (!sheet.complete || !sheet.naturalWidth) return;
  const s = 16 * k, was = c.globalAlpha; c.globalAlpha = was * alpha; c.imageSmoothingEnabled = false;
  c.drawImage(sheet, ICON[id] * 16, 0, 16, 16, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
  c.globalAlpha = was;
}
/** An icon as a little canvas (for the legend). */
export function iconCanvas(id: IconId, k = 2) {
  const cv = Object.assign(document.createElement('canvas'), { width: 16 * k, height: 16 * k });
  const draw = () => { const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height); drawIcon(c, id, cv.width / 2, cv.height / 2, k); };
  if (sheet.complete) draw(); else sheet.addEventListener('load', draw, { once: true });
  return cv;
}
