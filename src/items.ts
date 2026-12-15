// Loot dropped by beasts. Every knock-out drops 1–2 basic materials by body type; 30% drop an element
// crystal; rarer species (少見 and up) have a 5% chance of their species core; the chapter boss drops
// an island-heart shard. A successful contract drops nothing.

import { ELEMENT_INFO, SPECIES, type Element, type Species } from './creatures/species';
import { INGREDIENT, dishDef, TIER_NAME, offerTier } from './cooking';

export interface ItemDef { name: string; icon: string; tint?: string; desc: string }

const MAT: Record<string, string> = {
  emberfox: 'fur', windweasel: 'fur', shadecat: 'fur', mossdeer: 'fur', hearthbadger: 'fur', cloudlamb: 'fur',
  sproutwing: 'scale',
  mossshell: 'scale', voltrhino: 'scale', bubblefrog: 'scale',
  dawnwing: 'feather', glowmoth: 'feather', seraph: 'feather',
  mushkin: 'spore',
  fluffbun: 'fur', staticmouse: 'fur', rippleduck: 'feather', tideshell: 'scale',
  shardcrab: 'shard', stonehound: 'shard',
};
const BASE: Record<string, ItemDef> = {
  rot_core: { name: '腐傘之核', icon: 'core', desc: '腐傘之王留下的核心，霧散了，裡面還留著半首歌。蕈音「憶歸」的素材。不能賣、不能換。' },
  fur: { name: '獸毛', icon: 'fur', desc: '獸類契獸掉的柔軟毛皮。之後用來做護具和寢具。' },
  scale: { name: '甲片', icon: 'scale', desc: '硬殼、鱗片類掉的甲片。之後用來強化柵欄和護甲。' },
  feather: { name: '羽毛', icon: 'feather', desc: '飛行類掉的羽毛。之後用來做箭矢和歸巢羽。' },
  spore: { name: '孢子', icon: 'spore', desc: '菌類掉的發光孢子。之後用來做藥和照明。' },
  shard: { name: '晶屑', icon: 'shard', desc: '岩石類身上剝落的晶屑。之後用來打磨護符。' },
  fine_wood: { name: '香木', icon: 'wood', desc: '派駐契獸在木材豐饒點偶爾找到的香木。首領夜大餐的材料。' },
  fine_stone: { name: '紋石', icon: 'stone', desc: '派駐契獸在石材豐饒點找到的紋石。立柵欄時自動用掉 1 個，柵欄耐久 ×2。' },
  honeyberry: { name: '蜜漿果', icon: 'berry', desc: '派駐契獸在漿果豐饒點找到的上等漿果。締約時算漿果級供品，也是幾道料理的材料。' },
  purecrystal: { name: '純晶', icon: 'crystal', tint: '#e8f4ff', desc: '派駐契獸在晶石豐饒點找到的純淨晶石。打第 2 枚護符時需要 1 個。' },
  homefeather: { name: '歸巢羽', icon: 'feather', desc: '荒夜裡按 H 用掉 1 支，立刻回到營火旁（沒有的話改用 1 晶石）。鈴姐用晶石換得到。' },
  fogshard: { name: '霧晶', icon: 'crystal', tint: '#b8a8e8', desc: '霧蝕獸被擊倒、霧散開時凝成的晶體。夜裡擊倒霧蝕獸有一半機會掉落。' },
  voltshard: { name: '雷晶碎片', icon: 'shard', tint: '#ffe14a', desc: '雷石荒原的雷紋石柱上剝下的碎片（雷雨天 2 個）。5 個雷晶碎片或碎空晶屑可以跟鈴姐換 1 顆晶石。' },
  rimdust: { name: '碎空晶屑', icon: 'shard', tint: '#a8e0ff', desc: '碎空之緣晶刺叢上的晶屑。燈塔修燈要 3 個；5 個可以跟鈴姐換 1 顆晶石。' },
  isleheart: { name: '島心碎片', icon: 'heart', desc: '首領守護的島心碎片。湊齊能修復島嶼的核心。' },
};

export function itemDef(id: string): ItemDef {
  if (BASE[id]) return BASE[id];
  if (id.startsWith('ing_')) { const g = INGREDIENT[id.slice(4)]; if (g) return { name: g.name, icon: g.icon, desc: `${g.desc}食材：在營火做料理。` }; }
  if (id.startsWith('dish_')) { const d = dishDef(id); if (d) return { name: d.name, icon: d.icon, desc: `料理（締約供品：${TIER_NAME[offerTier(d)]}級）。締約時按 C 選它餵契獸。` }; }
  if (id.startsWith('cr_')) {
    const el = id.slice(3) as Element, info = ELEMENT_INFO[el];
    return { name: `${info?.name ?? ''}之結晶`, icon: 'crystal', tint: info?.color, desc: `${info?.name ?? ''}屬性的結晶。之後用來進化和屬性強化。` };
  }
  if (id.startsWith('core_')) return { name: `${coreName(id.slice(5))}之核`, icon: 'core', desc: '只有少見以上的契獸才會留下的核心。之後是進化的關鍵素材。' };
  return { name: id, icon: 'stone', desc: '' };
}
const coreName = (id: string) => SPECIES.find(s => s.id === id)?.name ?? id;

/** The basic material a species leaves (also given when you set one free). */
export const baseMat = (sp: Species) => MAT[sp.id] ?? 'fur';

/** What one knocked-out beast drops. */
export function rollDrops(sp: Species, boss = false, lord = false): [string, number][] {
  const out: [string, number][] = [[MAT[sp.id] ?? 'fur', 1 + (Math.random() < 0.5 ? 1 : 0)]];
  // its own ingredient (cooking): 35%, a nest lord always 2
  if (INGREDIENT[sp.id] && (lord || Math.random() < 0.35)) out.push([`ing_${sp.id}`, lord ? 2 : 1]);
  if (Math.random() < 0.3) out.push([`cr_${sp.element}`, 1]);
  if ((sp.rarity ?? 0) >= 1 && Math.random() < 0.05) out.push([`core_${sp.id}`, 1]);
  if (boss) out.push(['isleheart', 1], [`core_${sp.id}`, 1]);
  return out;
}
