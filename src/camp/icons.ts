// 12×12 pixel icons for the backpack, drawn from little string maps (one letter = one colour).

const PAL: Record<string, string> = {
  k: '#1c1014', w: '#ffffff', // outline, highlight
  b: '#7a4e2c', B: '#a8743e', l: '#c89a5a',            // wood
  s: '#6e6a66', S: '#9a968e', t: '#c4c0b6',            // stone
  r: '#a01830', R: '#e0384a', p: '#ff8a9a', g: '#4e8a2a', G: '#7cc04a', // berry
  c: '#5a3aa8', C: '#9a7aff', v: '#d8c8ff',            // crystal
  o: '#8a5a30', O: '#c08850', y: '#ffd27a', Y: '#fff0b0', // bowl / soup
  m: '#8a3a1a', M: '#c8643a', n: '#ffb070',            // meat
  F: '#c89a6a', f: '#8a6040', q: '#f0dcc0', x: '#5a8a6a', X: '#9ad0a8', z: '#e8e0f0', Z: '#b8b0c8', u: '#c8b8ff', U: '#ffffff',
  e: '#3a6a5a', E: '#6aa88a', a: '#b8e0c8', h: '#e8e0d0', // tea
  L: '#b8f08a', d: '#2a5aa8', D: '#4a9af0', i: '#a8e0ff', T: '#6ff0e0', N: '#3a3230', // charms
  1: '#ff8a2a', 2: '#ffd25a', 3: '#c08a20', // building icons (flame, lock)
};
const MAPS: Record<string, string[]> = {
  // 舊屋 diary page (torn out, five of them hidden in the ruins): parchment, ink lines, a torn left edge, red wax seal
  diary: [
    '..kkkkkkkk..', '.kqqqqqqqFk.', 'kqffqffffqFk', '.kqqqqqqqqFk', 'kqfffqfffqFk', '.kqqqqqqqqFk',
    'kqffffqffqFk', '.kqqqqqqrrk.', 'kqfffqqrRRrk', '.kqqqqqrRrk.', '..kqqkFkrk..', '...kk.kk.k..'],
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
MAPS.fur = [
  '............', '..kkk..kkk..', '.kqFFkkFFqk.', '.kFFFFFFFFk.', 'kFFfFFFfFFFk', 'kFfFFfFFfFFk',
  'kFFFfFFFFfFk', '.kFfFFfFFFk.', '.kkFFFFFFkk.', '...kkkkkk...', '............', '............'];
MAPS.scale = [
  '............', '...kkkkkk...', '..kXXXXXXk..', '.kXxXXXxXXk.', '.kxxXXxxXXk.', '.kXxxXXxxXk.',
  '..kXxxXXxk..', '...kXxxXk...', '....kXXk....', '.....kk.....', '............', '............'];
MAPS.feather = [
  '..........kk', '.........kzk', '........kzZk', '.......kzZk.', '......kzZZk.', '.....kzZZk..',
  '....kzZZk...', '...kzZZk....', '..kzZkk.....', '.kZkk.......', 'kk..........', '............'];
MAPS.spore = [
  '............', '....u...u...', '..u..kk..u..', '....kuUk....', '...kuUUuk...', '.u.kuuUuk.u.',
  '....kuuk....', '..u..kk..u..', '....u...u...', '............', '............', '............'];
MAPS.shard = [
  '............', '............', '.....kk.....', '....kSttk...', '...kSSStk.k.', '..kSSSSk.ktk',
  '..ksSSk..kSk', '..kssk....k.', '...kk.......', '............', '............', '............'];
MAPS.core = [
  '............', '....kkkk....', '...kvCCck...', '..kvCvCCck..', '..kCCCCCck..', '..kCCCCcck..',
  '..kcCCccck..', '...kcccck...', '....kkkk....', '............', '............', '............'];
MAPS.heart = [
  '............', '..kkk..kkk..', '.kyYYkkyYyk.', '.kYYYYYyyyk.', '.kyYYYYYyyk.', '..kyyYYyyk..',
  '...kyyYyk...', '....kyyk....', '.....kk.....', '............', '............', '............'];
// Charms (12/5): six kinds from the forge, and one seal per nest lord. Kinds differ by silhouette and colour;
// seals share a gold-rimmed plaque with the lord's emblem inside, so a rare slot reads apart at a glance.
MAPS.charm_balance = [
  '.....kk.....', '....kyyk....', '.....kk.....', '.....kk.....', '....kYyk....', '...kYYyyk...',
  '..kYYyyyok..', '..kyyyyook..', '...kyyook...', '....kook....', '.....kk.....', '............'];
MAPS.charm_power = [
  '.....kk.....', '....kyyk....', '.....kk.....', '.k...kk...k.', '.kk.kRpk.kk.', '.kRkRRpRkRk.',
  '..kRRRRRRk..', '..kRRrRRrk..', '...krRRrk...', '....krrk....', '.....kk.....', '............'];
MAPS.charm_guard = [
  '.....kk.....', '....kyyk....', '.....kk.....', '..kkkkkkkk..', '..ktttSSsk..', '..ktSSSSsk..',
  '..kSStSSsk..', '..kSSSSssk..', '...kSSssk...', '....kssk....', '.....kk.....', '............'];
MAPS.charm_swift = [
  '.....kk.....', '....kyyk....', '.....kk.....', '.....kk.....', 'kk..kkkk..kk', 'kzkkkLGkkkzk',
  'kzZkLGGgkZzk', '.kzZkGgkZzk.', '..kzZkkZzk..', '...kkkkkk...', '............', '............'];
MAPS.charm_energy = [
  '.....kk.....', '....kyyk....', '.....kk.....', '.....kk.....', '....kiDk....', '...kiDDDk...',
  '..kiDDDDdk..', '..kiwDDDdk..', '..kDDDDddk..', '...kdDDdk...', '....kkkk....', '............'];
MAPS.charm_echo = [
  '.....kk.....', '....kyyk....', '.....kk.....', '....kkkk....', '...kRRyyk...', '..kRRRyyyk..',
  '..kRRRwyyk..', '..kGGwDDDk..', '..kGGGDDDk..', '...kGGDDk...', '....kkkk....', '............'];
MAPS.seal_moss = [
  '.....kk.....', '....kyyk....', '...kkkkkk...', '..kYYYYYYk..', '.kYeeGGeeok.', '.kYeGGGGeok.',
  '.kYeGgGgeok.', '.kyeebgeeok.', '.kyeebbeeok.', '.kyebbbbeok.', '..kooooook..', '...kkkkkk...'];
MAPS.seal_wind = [
  '.....kk.....', '....kyyk....', '...kkkkkk...', '..kYYYYYYk..', '.kYXXyyXXok.', '.kYXyYyoXok.',
  '.kYXyYyoXok.', '.kyyyyyoook.', '.kyXXkkXXok.', '.kyXwXXwXok.', '..kooooook..', '...kkkkkk...'];
MAPS.seal_lake = [
  '.....kk.....', '....kyyk....', '...kkkkkk...', '..kYYYYYYk..', '.kYDDiiDDok.', '.kYDiDDiDok.',
  '.kYiDwwDiok.', '.kyiDwwDiok.', '.kyDiDDiDok.', '.kyDDiiDDok.', '..kooooook..', '...kkkkkk...'];
MAPS.seal_shroom = [
  '.....kk.....', '....kyyk....', '...kkkkkk...', '..kYYYYYYk..', '.kYcTTTTcok.', '.kYTwTTwTok.',
  '.kYTTTTTTok.', '.kyccqqccok.', '.kyccqqccok.', '.kycqqqqcok.', '..kooooook..', '...kkkkkk...'];
MAPS.seal_thunder = [
  '.....kk.....', '....kyyk....', '...kkkkkk...', '..kYYYYYYk..', '.kYNNNYYNok.', '.kYNNYYNNok.',
  '.kYNYYYYNok.', '.kyNNNYYNok.', '.kyNNYYNNok.', '.kyNYNNNNok.', '..kooooook..', '...kkkkkk...'];
MAPS.seal_rim = [
  '.....kk.....', '....kyyk....', '...kkkkkk...', '..kYYYYYYk..', '.kYCvSSvCok.', '.kYCCSSCCok.',
  '.kYCCCCCCok.', '.kySCCCCSok.', '.kySScCSSok.', '.kySccSSSok.', '..kooooook..', '...kkkkkk...'];
// flank-raid horn (toast / dusk banner): a brass war horn with a red cord
MAPS.horn = [
  '............', '..........kk', '.........kyk', '........kYyk', '..kk...kYyok', '.kRk..kYyook',
  'kRRkkkYyyok.', '.kkYYyyyok..', '..kyyyook...', '...kooook...', '....kkkk....', '............'];
// camp buildings and the lock (camp UI spec, art mockup camp-ui.html)
MAPS.b_campfire = ['.....1......', '....1Y1.....', '...1YyY1..1.', '...1yYy1.1Y1', '..1MyYyM1y1.', '..1M1yy1M1..', '...M1111M...', '.kkbkkkkbkk.', 'kbBlbBBblBbk', 'kbbbkbbkbbbk', '.kkkkkkkkkk.', '............'];
MAPS.b_den = ['.....kk.....', '....kMMk....', '...kMMMMk...', '..kMMmmMMk..', '.kMMMMMMMMk.', 'kkkkkkkkkkkk', '.kBlBBBBlBk.', '.kBBBkkBBBk.', '.kBlkNNkBBk.', '.kBBkNNNkBk.', '.kBBkNNNkBk.', '.kkkkkkkkkk.'];
MAPS.b_storage = ['............', '.kkkkk......', '.kBBBlk.....', '.kBkkBk.....', '.kBBBlkkkkk.', '.kkkkkkBBBlk', 'kbBBBlkBkkBk', 'kBkkkBkBBBlk', 'kBBBBlkkkkkk', 'kBkkkBkbbbk.', 'kbBBBlkkkkk.', 'kkkkkkk.....'];
MAPS.b_forge = ['....1...1...', '...1Y1.1Y1..', '....y1..y...', '.kkkkkkkkkk.', 'kSSttttttSSk', '.kkSSSSSSkk.', '...kSSSSk...', '...kSsSSk...', '..kSSSSSSk..', '.kssssssssk.', '.kkkkkkkkkk.', '............'];
MAPS.b_tower = ['...kkkkkk...', '..kMMMMMMk..', '.kMMmmmmMMk.', '..kkkkkkkk..', '...kBkkBk...', '...kBNNBk...', '...kBBBBk...', '...kBlBBk...', '..kBkBBkBk..', '..kBBkkBBk..', '.kBk....kBk.', '.kk......kk.'];
MAPS.b_farm = ['............', '..kkk..kkk..', '.kGGGkkGGGk.', 'kGRGGGGGRGGk', 'kGGGRGGGGRGk', '.kGGGkkGRGk.', '..kkk..kkk..', '.kbbbbbbbbk.', 'kbBbBbBbBbBk', 'kBbBbBbBbBbk', '.kkkkkkkkkk.', '............'];
MAPS.b_wall = ['.k...k...k..', 'kBk.kBk.kBk.', 'kBk.kBk.kBk.', 'kBkkkBkkkBkk', 'klbbblbbblbk', 'kBkkkBkkkBkk', 'kBk.kBk.kBk.', 'kBk.kBk.kBk.', 'kBkkkBkkkBkk', 'klbbblbbblbk', 'kBk.kBk.kBk.', 'kkk.kkk.kkk.'];
MAPS.b_house = ['.....kk.....', '....kMMk..k.', '...kMMMMkkSk', '..kMMmmMMkSk', '.kMMMMMMMMk.', 'kkkkkkkkkkkk', '.kBBBBBBBBk.', '.kBNkBBkNBk.', '.kBkkBBkkBk.', '.kBBBkkBBBk.', '.kBBBkNkBBk.', '.kkkkkkkkkk.'];
MAPS.b_lock = ['............', '....kkkk....', '...kShhSk...', '...kS..Sk...', '..kkkkkkkk..', '..k222222k..', '..k23kk32k..', '..k23kk32k..', '..k223322k..', '..kkkkkkkk..', '............', '............'];
const cache = new Map<string, string>();
/** Data URL of a pixel icon, scaled up with hard edges. */
export function iconURL(id: string, scale = 4, tint?: string): string {
  const key = id + scale + (tint ?? ''); const hit = cache.get(key); if (hit) return hit;
  const map = MAPS[id] ?? MAPS.stone, c = document.createElement('canvas'); c.width = c.height = 12 * scale;
  const g = c.getContext('2d')!;
  // a tint recolours the crystal shades (element crystals share one drawing)
  const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  const pal = tint ? { ...PAL, c: shade(tint, 0.55), C: shade(tint, 1), v: shade(tint, 1.35) } : PAL;
  map.forEach((row, y) => [...row].forEach((ch, x) => { const col = (pal as Record<string, string>)[ch]; if (col) { g.fillStyle = col; g.fillRect(x * scale, y * scale, scale, scale); } }));
  const url = c.toDataURL(); cache.set(key, url); return url;
}
