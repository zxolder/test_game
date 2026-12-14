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
  // cooking (12/11): chilli, night grass, salt, pot, rice, favourite heart
  4: '#ff5a3a', 5: '#2a2448', 6: '#5a4a9a', 7: '#ffe0f0', 8: '#e8a0b8', 9: '#ff6a9a', A: '#3a2a1c', H: '#fffaf0',
};
const MAPS: Record<string, string[]> = {
  // dock (12/14): one icon per bottom-bar button
  ui_bag: [
    '....kkkk....', '...kB..Bk...', '.kkkkkkkkkk.', 'kBBBBBBBBBBk', 'kBlkkkkkklBk', 'kBkbbbbbbkBk', 'kBkbbk2kbkBk', 'kBBkkk3kkBBk', 'kBBBBBBBBBBk', 'kbBBBBBBBBbk', 'kbbbbbbbbbbk', '.kkkkkkkkkk.'],
  ui_map: [
    '.kkkkkkkkkk.', 'kqqqqfqqqqfk', 'kqGGqfqqqqfk', 'kqGgqfRqqqfk', 'kqqqRfqqqqfk', 'kqqRqfqqRqfk', 'kqqqRfqRqqfk', 'kqqqqRqqqqfk', 'kqqqqfqRqRfk', 'kqqqqfqqRqfk', 'kqqqqfqRqRfk', '.kkkkkkkkkk.'],
  ui_paw: [
    '..kk....kk..', '.kyOk..kyOk.', '.kOOk..kOOk.', '..kk....kk..', 'kk..kkkk..kk', 'kOkkyOOOkkOk', 'kOkyOOOOOkOk', '.kOOOOOOOOk.', '.kOOOOOOOOk.', '.kOOOOOOOok.', '..kooOOook..', '...kkkkkk...'],
  ui_crest: [
    '.kkkkkkkkkk.', 'kRRRR22RRRRk', 'kRpRk22kRRrk', 'kRRk2YY2kRrk', 'kRk2Y11Y2krk', 'kRk2Y11Y2krk', '.kRk2YY2krk.', '.kRRk22kRrk.', '..kRRRRRrk..', '...kRRRrk...', '....krrk....', '.....kk.....'],
  ui_dex: [
    '.kkkkkkkkkk.', 'kmMMMMkqqqqk', 'kmMMMMkqffqk', 'kmM22Mkqqqqk', 'kmM22Mkqfffk', 'kmMMMMkqqqqk', 'kmMMMMkqffqk', 'kmMMMMkqqqqk', 'kmMMMMkqfffk', 'kmmmmmkqqqqk', 'kkkkkkkkkkkk', '.kkkkkkkkkk.'],
  ui_quest: [
    '..kkkkkkkk..', '..k3kssk3k..', 'kkkkkkkkkkkk', 'kBqqqqqqqqBk', 'kBqffffqqqBk', 'kBqqqqqq2qBk', 'kBqfffqq2qBk', 'kBqqqqqq2qBk', 'kBqffffqqqBk', 'kBqqqqqq2qBk', 'kBBBBBBBBBBk', 'kkkkkkkkkkkk'],
  ui_log: [
    'kk........kk', 'kwk......kwk', '.ktk....ktk.', '..ktk..ktk..', '...ktkktk...', '....kttk....', '....kttk....', '...ktkktk...', '.kk3k..k3kk.', '.k3kk..kk3k.', 'kbk......kbk', 'kk........kk'],
  ui_help: [
    '...kkkkkk...', '..kDDDDDDk..', '.kDDwwwwDDk.', 'kDDwwDDwwDDk', 'kDDDDDDwwDDk', 'kDDDDDwwDDDk', 'kDDDDwwDDDDk', 'kDDDDwwDDDDk', 'kdDDDDDDDDdk', '.kdDDwwDDdk.', '..kddwwddk..', '...kkkkkk...'],
  ui_menu: [
    '............', '.kkkkkkkkkk.', 'kBllllllllBk', 'kbBBBBBBBBbk', '.kkkkkkkkkk.', 'kBllllllllBk', 'kbBBBBBBBBbk', '.kkkkkkkkkk.', 'kBllllllllBk', 'kbBBBBBBBBbk', '.kkkkkkkkkk.', '............'],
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
MAPS.b_wall = ['......kk....', '.k...kMMk...', 'kBk.kMMMMk..', 'kBkkMMMMMMk.', 'kBkkkkkkkkkk', 'kBk.kBBBBBk.', 'kBk.kStttSk.', 'kBk.kBkBkBk.', 'kBk.kBNNNBk.', 'kBk.kBNNNBk.', 'kbk.kBNNNBk.', 'kkkkkkkkkkk.']; // 圍牆工坊: a stake beside a little shed with a saw over the door // 圍牆工坊: a shed with a saw on the wall, a stake leaning by the door
MAPS.b_house = ['.....kk.....', '....kMMk..k.', '...kMMMMkkSk', '..kMMmmMMkSk', '.kMMMMMMMMk.', 'kkkkkkkkkkkk', '.kBBBBBBBBk.', '.kBNkBBkNBk.', '.kBkkBBkkBk.', '.kBBBkkBBBk.', '.kBBBkNkBBk.', '.kkkkkkkkkk.'];
MAPS.b_lock = ['............', '....kkkk....', '...kShhSk...', '...kS..Sk...', '..kkkkkkkk..', '..k222222k..', '..k23kk32k..', '..k23kk32k..', '..k223322k..', '..kkkkkkkk..', '............', '............'];
// Cooking (烹飪與締約供品規格 v1, 12/11): ing_* = beast ingredients (dropped on KO), dish_* = campfire / recipe dishes, fav = pink favourite heart.
// Source of truth: tools/food/maps.py (preview: tools/food/preview.py).
MAPS.ing_chili = [ // 焰椒
  '..........g.', '.........gG.', '........kgk.', '......kkRk..', '.....kR4Rk..', '....kR4RRk..', '...kR4RRrk..', '..kRRRRrk...', '..kRRRrk....', '.kRRrkk.....', 'k1Ykk.......', '.11.........'];
MAPS.ing_sprout = [ // 苔芽
  '............', '..kk....kk..', '.kGLk..kLGk.', '.kGGLkkLGgk.', '..kgGGkGgk..', '...kkGgkk...', '....kgGk....', '..kkkgGkkk..', '.kbxBbbBxbk.', '.kbbbxxbbbk.', '..kkkkkkkk..', '............'];
MAPS.ing_milk = [ // 雷乳
  '....kkkk....', '....kSSk....', '....kttk....', '...khhhwk...', '..khhhhhwk..', '..khhhh3hk..', '..khhh32hk..', '..khh3222k..', '..khhh23hk..', '..khh3hhqk..', '...kkkkkk...', '............'];
MAPS.ing_shroom = [ // 暗菇
  '............', '....kkkk....', '..kkCvCCkk..', '.kCvCCCCvCk.', 'kCCCCcCCCCck', 'kccvccccvcck', '.kkkkkkkkkk.', '....khqk....', '....khqk....', '...khhhqk...', '...kkkkkk...', '............'];
MAPS.ing_algae = [ // 泡泡藻
  '...kkkk.....', '..kiwiik....', '.kiwDDDik...', '.kiDxXDik...', '.kiDXxDik.k.', '.kiDxXDikkik', '..kiDDik.kk.', '...kkkk.kk..', '.......kwik.', '.......kiDk.', '........kk..', '............'];
MAPS.ing_nectar = [ // 風鈴花蜜
  '...v....v...', '..vuv..vuv..', '...v.kk.v...', '....kbbk....', '...kkkkkk...', '..kYyyyyyk..', '..kyYyyyok..', '..kyyyyyok..', '..kyyyyook..', '...kooook...', '....kkkk....', '............'];
MAPS.ing_salt = [ // 岩鹽
  '............', '.....kk.....', '....k77k....', '...k7w78k...', '..kk778kk...', '.k77k88k7k..', 'k7w78kkk78k.', 'k7778k.k788k', '.k788k.k88k.', '..kkk...kk..', '............', '............'];
MAPS.ing_glow = [ // 螢光粉蜜
  '..T.....L...', '.....T......', '...kkkkkk.T.', '..kTLLLLTk..', '.kTLwLLLLTk.', '.kTLLLLLLTk.', 'L.kTTLLTTk..', '...kTTTTk...', '..T.kkkk..L.', '......L.....', '..L.......T.', '............'];
MAPS.ing_dewgrass = [ // 夜露草
  '.......kk...', '......kiik..', '..k...kDik..', '.k6k...kk...', '.k6k.k..k...', '.k66kdk.k6k.', '..k6kdkk66k.', '..k6kddk6k..', '..kk6kdk6k..', '...k66d66k..', '...kk55kkk..', '............'];
MAPS.ing_mossfruit = [ // 古苔果
  '.....kk.....', '...kkbbkk...', '..kXxXXxXk..', '.kxXxGGXxXk.', '.kGGGLGGGgk.', 'kGLGGGGGGgGk', 'kGGGGGGGggGk', 'kgGGGGGGgggk', '.kgGGGgggggk', '..kgggggggk.', '...kkkkkkk..', '............'];
MAPS.ing_crystalbone = [ // 晶骨
  '........kk..', '..kk...kvCk.', '.khhk.kvCck.', '.khqkkCvck..', '..khhqkck...', '...khhqk....', '....khhqk...', '.....khhqkk.', '.....kqkhhhk', '......kkhqhk', '.........kk.', '............'];
MAPS.ing_grain = [ // 天光羽穀
  '.....kk.....', '....kYyk....', '...kYyk.kk..', '...kyyk.kzk.', '..kYyk.kzZk.', '..kyyk.kzZk.', '..kYyk.kzk..', '..kyyk..kk..', '...kok......', '...kok......', '...kok......', '....k.......'];
MAPS.dish_honeyberry = [ // 蜜烤漿果
  '............', '...kk.kk....', '..kRRkRpk...', '.kRpRkRRRk..', '.kRyyRyyRk..', '..kRRyRRk...', '.kkkkykkkkk.', 'khhhhyhhhhhk', '.kttttttttk.', '..kkkkkkkk..', '............', '............'];
MAPS.dish_salad = [ // 苔芽沙拉
  '............', '...kk..kk...', '..kLGk.kGLk.', '.kGLGkkLGgk.', '.kGgRGGGRgk.', 'kkGGGgGGGGkk', 'kOyGGGGGGyOk', '.kOOOOOOOOk.', '.koOOOOOOok.', '..kooooook..', '...kkkkkk...', '............'];
MAPS.dish_saltshroom = [ // 岩鹽烤菇
  '...w.....w..', '....kkk.....', '..kkCCCk.kk.', '.kC7CC7CkCCk', '.kcccccck7Ck', '..kkhhkkcck.', '...khqk.kk..', 'kkkkkkkkkkkk', 'kSStttttttSk', '.kSSSSSSSSk.', '..kkkkkkkk..', '............'];
MAPS.dish_chilistew = [ // 焰椒燉鍋
  '..w..w..w...', '...w..w..w..', '.kkkkkkkkkk.', 'kR4RRgR4RRRk', 'kRRGRRRRgRRk', 'kAAAAAAAAAAk', 'kAsAAAAAAsAk', '.kAAAAAAAAk.', '..kAAAAAAk..', '..k1kkkk1k..', '...1Y11Y1...', '....1..1....'];
MAPS.dish_algaesoup = [ // 泡泡藻湯
  '....w...w...', '...kik.kik..', '....k...k...', '.kkkkkkkkkk.', 'kiDDxDDDiDDk', 'kOiDDXxDDiOk', '.kOOOOOOOOk.', '.koOOOOOOok.', '..kooooook..', '...kkkkkk...', '............', '............'];
MAPS.dish_pudding = [ // 雷乳布丁
  '............', '.....3......', '....k32kk...', '...ko3ooOk..', '..kYYYyYYk..', '.kYYYyYYYYk.', '.kYYyYYYYqk.', '.kYYYYYYqqk.', 'kkkkkkkkkkkk', 'khhhhhhhhhhk', '.kkkkkkkkkk.', '............'];
MAPS.dish_glowcandy = [ // 螢光蜜糖
  '.T.......L..', '..kk....kk..', '.kvukkkkuvk.', '.kuvkLLkvuk.', '..kkTwLTkk..', '...kTLLTk...', '..kkTTTTkk..', '.kvukTTkuvk.', '.kuvkkkkvuk.', '..kk....kk..', 'L.......T...', '............'];
MAPS.dish_mosstart = [ // 古苔果塔
  '............', '.....kk.....', '....kbGk....', '..kkGLGGkk..', '.kXGGGGGgXk.', '.kxXGGGgXxk.', 'kkOkOkOkOkkk', 'kOlOlOlOlOOk', 'kooooooooook', '.kkkkkkkkkk.', '............', '............'];
MAPS.dish_riceball = [ // 夜露飯糰
  '.....kk.....', '....kHHk.kk.', '...kHwHHkiik', '...kHHHHkDik', '..kHHHHHHkk.', '..kHHHHHHHk.', '.kHHk555kHHk', '.kHk55655kHk', 'kHHk55565kHk', 'kkkk55555kkk', '...kkkkkkk..', '............'];
MAPS.dish_bonebroth = [ // 晶骨高湯
  '.kk.........', 'kvCk..w..w..', 'kCck...w..w.', '.kkhk.......', '.kkhqkkkkkk.', 'kYYkhqYYYYYk', 'kOYYkhkYYYOk', '.kOOOOOOOOk.', '.koOOOOOOok.', '..kooooook..', '...kkkkkk...', '............'];
MAPS.dish_porridge = [ // 天光羽穀粥
  '..Y......Y..', '.......kk...', '...Y..kzZk..', '......kzk...', '.kkkkkkzkkk.', 'kHHyHHHkyHHk', 'kOHHHyHHHHOk', '.kOOOOOOOOk.', '.koOOOOOOok.', '..kooooook..', '...kkkkkk...', 'Y..........Y'];
MAPS.fav = [ // 最愛料理已揭曉（供品卡、圖鑑喜好欄）
  '............', '..kkk..kkk..', '.k9wpkk999k.', 'k9wpp99999pk', 'k9p9999999pk', 'k999999999pk', '.k9999999pk.', '..k99999pk..', '...k999pk...', '....k9pk....', '.....kk.....', '............'];
// bestiary (新物種規格 v1, 12/14): the 4 condition stars beside a legend's silhouette (lit / not yet)
MAPS.star_on = ['.....kk.....', '....kYYk....', '....kYyk....', 'kkkkkYyykkkk', 'kYYYYYyyyy3k', '.kyYYyyyy3k.', '..kyyyyy3k..', '..kyy33yy3k.', '.kyy3kk3yy3k', '.ky3k..k3y3k', 'kk3k....k3kk', 'kkk......kkk'];
MAPS.star_off = ['.....kk.....', '....kNNk....', '....kNNk....', 'kkkkkNNNkkkk', 'kNNNNNNNNNNk', '.kNNNNNNNNk.', '..kNNNNNNk..', '..kNNNNNNNk.', '.kNNNkkNNNNk', '.kNNk..kNNNk', 'kkNk....kNkk', 'kkk......kkk'];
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
