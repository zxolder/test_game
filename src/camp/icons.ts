// 12×12 pixel icons for the backpack, drawn from little string maps (one letter = one colour).

const PAL: Record<string, string> = {
  k: '#1c1014', w: '#ffffff', // outline, highlight
  b: '#7a4e2c', B: '#a8743e', l: '#c89a5a',            // wood
  s: '#6e6a66', S: '#9a968e', t: '#c4c0b6',            // stone
  r: '#a01830', R: '#e0384a', p: '#ff8a9a', g: '#4e8a2a', G: '#7cc04a', // berry
  c: '#5a3aa8', C: '#9a7aff', v: '#d8c8ff',            // crystal
  o: '#8a5a30', O: '#c08850', y: '#ffd27a', Y: '#fff0b0', // bowl / soup
  m: '#8a3a1a', M: '#c8643a', n: '#ffb070',            // meat
  e: '#3a6a5a', E: '#6aa88a', a: '#b8e0c8', h: '#e8e0d0', // tea
};
const MAPS: Record<string, string[]> = {
  wood: [
    '............', '............', '...kkkkkkk..', '..kBBBBBBlk.', '.kbbbbbbblBk', '.klllbbbbbBk',
    '.kBBBlkbbbBk', '.kbbbbbbblk.', '..kkkkkkkk..', '............', '............', '............'],
  stone: [
    '............', '....kkkk....', '..kkSSttk...', '.kSSSSSStk..', '.ksSSSSSSSk.', 'ksssSSSSSStk',
    'ksssssSSSSSk', 'kssssssSSSk.', '.kkssssssk..', '...kkkkkk...', '............', '............'],
  berry: [
    '......g.....', '.....gG.....', '....kGgk....', '..kkRRkRkk..', '.kRpRRkRpRk.', '.kRRRrkRRRk.',
    '.krRRrkrRRk.', '..krrk.krrk.', '...kk...kk..', '............', '............', '............'],
  crystal: [
    '.....kk.....', '....kvCk....', '...kvCCck...', '...kvCCck...', '..kvCCCcck..', '..kvCCCcck..',
    '..kvCCCcck..', '...kCCcck...', '...kCcck....', '....kcck....', '.....kk.....', '............'],
  soup: [
    '...w..w.....', '....w..w....', '...w..w.....', '.kkkkkkkkkk.', 'kYyyyRyyyyYk', 'kOyyRyyGyyOk',
    '.kOOOOOOOOk.', '.koOOOOOOok.', '..kooooook..', '...kkkkkk...', '............', '............'],
  skewer: [
    '..........kl', '.........klk', '.......kkMk.', '......kMnMk.', '.....kMMMk..', '....kMnmk...',
    '...kmMMk....', '..kMmmk.....', '.klkkk......', 'klk.........', 'kk..........', '............'],
  tea: [
    '............', '....w..w....', '.....w..w...', '..kkkkkkkk..', '.kaEEEEEEakk', '.khEEEEEEhkh',
    '.khhEEEEhhkh', '.khhhhhhhhkk', '..khhhhhhk..', '...kkkkkk...', '.kkkkkkkkkk.', '............'],
};
const cache = new Map<string, string>();
/** Data URL of a pixel icon, scaled up with hard edges. */
export function iconURL(id: string, scale = 4): string {
  const key = id + scale; const hit = cache.get(key); if (hit) return hit;
  const map = MAPS[id] ?? MAPS.stone, c = document.createElement('canvas'); c.width = c.height = 12 * scale;
  const g = c.getContext('2d')!;
  map.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x * scale, y * scale, scale, scale); } }));
  const url = c.toDataURL(); cache.set(key, url); return url;
}
