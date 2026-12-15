import { iconURL } from './camp/icons';

// Cooking and contract offerings (spec 烹飪與締約供品 v1, 12/11).
// Every wild species drops its own ingredient (35% on a knock-out, nest lords 2 for sure, contracts drop
// nothing). Dishes are cooked at the campfire: campfire dishes open with the campfire level, recipe dishes
// stay hidden until the recipe is found. At a contract you feed the beast one offering; its tier, the
// beast's favourite and whether it eats berries at all decide the chance.

/** ingredient per species (bag loot id `ing_<species>`) */
export const INGREDIENT: Record<string, { icon: string; name: string; desc: string; color: string }> = {
  emberfox: { icon: 'ing_chili', name: '焰椒', desc: '焰尾狐尾巴上長的辣果。', color: '#ff6a3a' },
  mossshell: { icon: 'ing_sprout', name: '苔芽', desc: '苔甲龜殼上冒的嫩芽。', color: '#8ad06a' },
  voltrhino: { icon: 'ing_milk', name: '雷乳', desc: '雷角犀帶電的奶，喝了舌頭會麻。', color: '#ffe46a' },
  mushkin: { icon: 'ing_shroom', name: '暗菇', desc: '菌傘仔傘頂掉下的小菇。', color: '#9a7ad0' },
  bubblefrog: { icon: 'ing_algae', name: '泡泡藻', desc: '泡泡蛙泡泡裡的藻。', color: '#6ad0d8' },
  windweasel: { icon: 'ing_nectar', name: '風鈴花蜜', desc: '風鈴鼬窩裡存的花蜜。', color: '#ffd28a' },
  shardcrab: { icon: 'ing_salt', name: '岩鹽', desc: '碎岩蟹殼縫結的鹽。', color: '#e8e0d0' },
  glowmoth: { icon: 'ing_glow', name: '螢光粉蜜', desc: '螢火蛾翅膀上的甜粉。', color: '#d8ff8a' },
  shadecat: { icon: 'ing_dewgrass', name: '夜露草', desc: '只在荒夜才長的草，影尾貓的最愛。', color: '#6a7ad0' },
  mossdeer: { icon: 'ing_mossfruit', name: '古苔果', desc: '苔語鹿角上結的果。', color: '#5aa86a' },
  stonehound: { icon: 'ing_crystalbone', name: '晶骨', desc: '石像犬啃剩的晶石骨。', color: '#b8d8ff' },
  fluffbun: { icon: 'ing_nectar', name: '絨草籽', desc: '絨蒲兔耳朵絨毛裡藏的草籽。', color: '#e8f0c8' },
  rippleduck: { icon: 'ing_algae', name: '漣漪水芹', desc: '漣漪鴨最愛啄的水芹。', color: '#7ad0b0' },
  staticmouse: { icon: 'ing_milk', name: '電火麥', desc: '靜電絨鼠囤在窩裡、會劈啪響的麥粒。', color: '#ffe08a' },
  tideshell: { icon: 'ing_salt', name: '潮殼鹽', desc: '潮殼蝸殼裡的水乾掉後留下的藍鹽。', color: '#a8d8f0' },
  glowcap: { icon: 'ing_shroom', name: '螢光菇', desc: '螢菇林發光菇叢上採的菇，夜裡會微微發亮。', color: '#9affd0' },
  flour: { icon: 'ing_grain', name: '麵粉', desc: '修好的風車每天早上磨好的麵粉。要煮過才能吃。', color: '#f0e8d0' },
  seraph: { icon: 'ing_grain', name: '天光羽穀', desc: '焰翼天使羽毛間的穀粒。', color: '#fff0b0' },
};
export const ingId = (sp: string) => `ing_${sp}`;

/** tier 0 = berries, 1 = campfire dishes, 2 = recipe dishes (3 for the top recipe dishes, same as 2 for contracts) */
export interface DishDef { id: string; icon: string; name: string; tier: 1 | 2 | 3; fire: number; recipe?: string; recipeFrom?: string; mats: Record<string, number>; fav: string[] }
const I = ingId;
export const DISHES: DishDef[] = [
  { id: 'honeyroast', icon: 'dish_honeyberry', name: '蜜烤漿果', tier: 1, fire: 1, mats: { berry: 2, [I('windweasel')]: 1 }, fav: ['windweasel', 'dawnwing', 'fluffbun'] },
  { id: 'mosssalad', icon: 'dish_salad', name: '苔芽沙拉', tier: 1, fire: 1, mats: { [I('mossshell')]: 2, berry: 1 }, fav: ['mossshell'] },
  { id: 'saltshroom', icon: 'dish_saltshroom', name: '岩鹽烤菇', tier: 1, fire: 1, mats: { [I('mushkin')]: 1, [I('shardcrab')]: 1 }, fav: ['mushkin', 'shardcrab'] },
  { id: 'chilistew', icon: 'dish_chilistew', name: '焰椒燉鍋', tier: 2, fire: 2, mats: { [I('emberfox')]: 2, [I('mossshell')]: 1, berry: 1 }, fav: ['emberfox'] },
  { id: 'algasoup', icon: 'dish_algaesoup', name: '泡泡藻湯', tier: 2, fire: 2, mats: { [I('bubblefrog')]: 2, [I('shardcrab')]: 1 }, fav: ['bubblefrog', 'rippleduck', 'tideshell'] },
  { id: 'voltpudding', icon: 'dish_pudding', name: '雷乳布丁', tier: 2, fire: 2, mats: { [I('voltrhino')]: 1, berry: 2 }, fav: ['voltrhino', 'staticmouse'] },
  { id: 'glowsoup', icon: 'dish_bonebroth', name: '螢菇濃湯', tier: 1, fire: 1, mats: { [I('glowcap')]: 1, berry: 1 }, fav: [] },
  { id: 'berrybread', icon: 'dish_riceball', name: '漿果麵包', tier: 1, fire: 1, mats: { [I('flour')]: 1, berry: 2 }, fav: [] },
  { id: 'glownoodle', icon: 'dish_porridge', name: '螢菇燉麵', tier: 2, fire: 2, recipe: 'glownoodle', recipeFrom: '螢菇林石圈', mats: { [I('flour')]: 1, [I('glowcap')]: 1, [I('mushkin')]: 1 }, fav: [] },
  { id: 'glowcandy', icon: 'dish_glowcandy', name: '螢光蜜糖', tier: 2, fire: 1, recipe: 'glowcandy', recipeFrom: '鈴姐以物易物', mats: { [I('glowmoth')]: 1, berry: 2 }, fav: ['glowmoth'] },
  { id: 'mosstart', icon: 'dish_mosstart', name: '古苔果塔', tier: 2, fire: 1, recipe: 'mosstart', recipeFrom: '點亮苔語古門', mats: { [I('mossdeer')]: 1, honeyberry: 1, berry: 2 }, fav: ['mossdeer'] },
  { id: 'nightrice', icon: 'dish_riceball', name: '夜露飯糰', tier: 3, fire: 3, recipe: 'nightrice', recipeFrom: '在荒夜過一夜', mats: { [I('shadecat')]: 1, berry: 2, fine_wood: 1 }, fav: ['shadecat'] },
  { id: 'bonebroth', icon: 'dish_bonebroth', name: '晶骨高湯', tier: 3, fire: 3, recipe: 'bonebroth', recipeFrom: '點亮沉眠晶塔', mats: { [I('stonehound')]: 1, [I('shardcrab')]: 1, [I('emberfox')]: 1 }, fav: ['stonehound'] },
  { id: 'skyporridge', icon: 'dish_porridge', name: '天光羽穀粥', tier: 3, fire: 3, recipe: 'skyporridge', recipeFrom: '點亮碎空之眼', mats: { [I('seraph')]: 1, honeyberry: 1, [I('mossdeer')]: 1 }, fav: ['seraph'] },
];
export const dishId = (d: string) => `dish_${d}`;
export const dishDef = (id: string) => DISHES.find(d => d.id === id || dishId(d.id) === id);
/** species that take raw berries; everyone else eats them at half the chance */
export const BERRY_OK = ['mossshell', 'bubblefrog', 'windweasel', 'mushkin', 'fluffbun', 'rippleduck', 'staticmouse'];
export const favOf = (sp: string) => DISHES.find(d => d.fav.includes(sp));

const read = (k: string): string[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]'); } catch { return []; } };
const write = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
/** recipes found (the ruin ones follow the lit ruins) */
export function knowsRecipe(r: string) {
  const ruin: Record<string, string> = { mosstart: '苔語古門', bonebroth: '沉眠晶塔', skyporridge: '碎空之眼' };
  return read('bf.recipes').includes(r) || (!!ruin[r] && read('bf.ruins').includes(ruin[r]));
}
export function learnRecipe(r: string) { const s = read('bf.recipes'); if (s.includes(r)) return false; s.push(r); write('bf.recipes', s); return true; }
/** a species' favourite shows in the bestiary once one was contracted with it */
export const likeKnown = (sp: string) => read('bf.likes').includes(sp);
export function revealLike(sp: string) { const s = read('bf.likes'); if (!s.includes(sp)) { s.push(sp); write('bf.likes', s); } }
/** the 喜好 field (data card, bestiary, offering menu): art line markup span.like */
export function likeHTML(sp: string) {
  const f = favOf(sp);
  if (!likeKnown(sp) || (!f && !BERRY_OK.includes(sp))) return '<span class="like unk"><small>喜好</small><b>???</b></span>';
  return f ? `<span class="like"><small>喜好</small><img src="${iconURL(f.icon, 4)}" alt=""><b>${f.name}</b><img class="h" src="${iconURL('fav', 2)}" alt=""></span>`
    : `<span class="like"><small>喜好</small><img src="${iconURL('berry', 4)}" alt=""><b>漿果</b><img class="h" src="${iconURL('fav', 2)}" alt=""></span>`;
}
export function likeText(sp: string) { if (!likeKnown(sp)) return '???'; const f = favOf(sp); return f ? f.name : BERRY_OK.includes(sp) ? '漿果' : '???'; }

/** an offering in the contract list */
export interface Offer { id: string; icon: string; name: string; tier: 0 | 1 | 2; n: number; berry: boolean; spend: () => void }
/** each dish's own contract base (numbers AJ, 12/15; berries stay at TIER_BASE[0] 35%) */
export const DISH_RATE: Record<string, number> = { honeyroast: 0.5, mosssalad: 0.5, saltshroom: 0.55, chilistew: 0.6, algasoup: 0.6, voltpudding: 0.65, glowcandy: 0.65, mosstart: 0.7, nightrice: 0.75, bonebroth: 0.75, skyporridge: 0.8 };
export const TIER_BASE = [0.35, 0.45, 0.55], TIER_CAP = [4, 8, 14], TIER_NAME = ['漿果', '營火料理', '食譜料理'];
export const offerTier = (d: DishDef): 1 | 2 => (d.recipe ? 2 : 1);
