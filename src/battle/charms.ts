/**
 * Charms (planning spec 護符多樣化, 2026-12-05). Import-free so battle, camp, card and chapter can all read it.
 *
 * Normal charms (forge): up to 3 per beast, at most 2 of one kind. Rare slot (1): 石心 / 營火之心 (story) or a
 * nest-lord charm made from that lord's core: its own effect plus 2 random lines from ROLLS (re-roll one with
 * a pure crystal). Old saves: `charm: n` becomes n 平衡 charms.
 */
export type CharmKind = 'bal' | 'atk' | 'guard' | 'swift' | 'charge' | 'reso';
export const CHARM_KINDS: CharmKind[] = ['bal', 'atk', 'guard', 'swift', 'charge', 'reso'];
export const CHARM: Record<CharmKind, { name: string; desc: string; forge: number; color: string; mark: string; loot?: Record<string, number>; anyCr?: number; crystal: number }> = {
  bal: { name: '平衡', desc: '生命、攻擊各 +10%', forge: 1, color: '#e8b048', mark: '◆', crystal: 2 },
  atk: { name: '猛攻', desc: '攻擊 +18%', forge: 1, color: '#ff7a5a', mark: '▲', crystal: 2, loot: { fine_wood: 1 } },
  guard: { name: '堅守', desc: '生命 +15%、受到傷害 −6%', forge: 1, color: '#b8c4d0', mark: '■', crystal: 2, loot: { fine_stone: 1 } },
  swift: { name: '迅捷', desc: '攻速 +18%、移動 +10%', forge: 2, color: '#7cdc8a', mark: '➤', crystal: 2, loot: { honeyberry: 1 } },
  charge: { name: '蓄能', desc: '技能能量獲得 +40%、開場能量 +30', forge: 2, color: '#7ab8ff', mark: '●', crystal: 1, loot: { purecrystal: 1 } },
  reso: { name: '共鳴', desc: '技能傷害與治療 +40%', forge: 2, color: '#d8a8ff', mark: '✦', crystal: 1, anyCr: 2 },
};

/** nest-lord charms: biome → name, the lord's title, its own effect */
export const LORD_CHARM: Record<string, { name: string; lord: string; desc: string }> = {
  moss: { name: '苔丘之印', lord: '苔丘之主', desc: '每秒回復 0.5% 生命（每場最多 25%）' },
  wind: { name: '疾鈴之印', lord: '疾鈴之主', desc: '12% 機率閃避攻擊' },
  lake: { name: '鏡沼之印', lord: '鏡沼之主', desc: '受到遠程傷害 −25%' },
  shroom: { name: '螢傘之印', lord: '螢傘之主', desc: '普攻吸血 5%' },
  thunder: { name: '裂雷之印', lord: '裂雷之主', desc: '普攻 15% 機率麻痺目標 1 秒（首領、巢主 0.5 秒）' },
  rim: { name: '崖鉗之印', lord: '崖鉗之主', desc: '反彈 30% 受到的近戰傷害' },
};
/** rare charm ids: 'stone' | 'heart' | 'lord_<biome>' */
export type RareCharm = string;
export const RARE_FIXED: Record<string, { name: string; desc: string }> = {
  stone: { name: '石心', desc: '受到傷害 −10%' },
  heart: { name: '營火之心', desc: '生命 +15%' },
};
export const rareName = (id: string) => RARE_FIXED[id]?.name ?? LORD_CHARM[id.slice(5)]?.name ?? id;
export const rareDesc = (id: string) => RARE_FIXED[id]?.desc ?? LORD_CHARM[id.slice(5)]?.desc ?? '';

/** the random line pool of nest-lord charms (each about +10%) */
export const ROLLS = ['生命 +10%', '攻擊 +10%', '受到傷害 −9%', '攻速 +10%', '暴擊率 +16%', '技能效果 +30%', '能量獲得 +30%',
  '對首領、巢主傷害 +20%', '屬性相剋時傷害 +20%', '戰鬥開場護盾＝生命 12%', '生命低於 30% 時攻擊 +25%', '擊倒敵人時回復 8% 生命'];

/** rolled lines of each nest-lord charm made (shared: the charm moves between beasts with its lines) */
export const CHARM_ROLLS: Record<string, number[]> = (() => { try { return JSON.parse(localStorage.getItem('bf.charmrolls') ?? '{}'); } catch { return {}; } })();
export const saveRolls = () => { try { localStorage.setItem('bf.charmrolls', JSON.stringify(CHARM_ROLLS)); } catch { /* ignore */ } };
export function rollTwo(): number[] { const a = Math.floor(Math.random() * ROLLS.length); let b = a; while (b === a) b = Math.floor(Math.random() * ROLLS.length); return [a, b]; }
export function reroll(id: string, which: 0 | 1) {
  const r = CHARM_ROLLS[id]; if (!r) return;
  let n = r[which]; while (n === r[0] || n === r[1]) n = Math.floor(Math.random() * ROLLS.length);
  r[which] = n; saveRolls();
}

/** a beast's worn normal charms (old `charm: n` saves read as n 平衡) */
export const charmList = (m: { charms?: CharmKind[]; charm?: number }): CharmKind[] => m.charms ?? Array.from({ length: m.charm ?? 0 }, () => 'bal' as CharmKind);

export interface CharmMods {
  hp: number; atk: number; rate: number; move: number; hurt: number; ranged: number; energy: number; manaStart: number; skill: number;
  crit: number; dodge: number; drain: number; stun: number; reflect: number; regen: number; boss: number; el: number; shield: number; low: number; kill: number;
}
/** Everything a beast's charms add up to (multipliers are 1 = none, chances 0 = none). */
export function charmMods(m: { charms?: CharmKind[]; charm?: number; rare?: RareCharm; lordFx?: string }): CharmMods {
  const o: CharmMods = { hp: 1, atk: 1, rate: 1, move: 1, hurt: 1, ranged: 1, energy: 1, manaStart: 0, skill: 1, crit: 0, dodge: 0, drain: 0, stun: 0, reflect: 0, regen: 0, boss: 1, el: 1, shield: 0, low: 1, kill: 0 };
  let hp = 0, atk = 0;
  for (const k of charmList(m)) {
    if (k === 'bal') { hp += 0.1; atk += 0.1; }
    else if (k === 'atk') atk += 0.18;
    else if (k === 'guard') { hp += 0.15; o.hurt *= 0.94; }
    else if (k === 'swift') { o.rate += 0.18; o.move += 0.1; }
    else if (k === 'charge') { o.energy += 0.4; o.manaStart += 30; }
    else if (k === 'reso') o.skill += 0.4;
  }
  // 締約巢主 (數值 AT): a contracted lord carries its own 巢主之印 effect built in (no slot, no random lines)
  const lordFx = (b: string) => { if (b === 'moss') o.regen = Math.max(o.regen, 0.005); else if (b === 'wind') o.dodge = Math.max(o.dodge, 0.12); else if (b === 'lake') o.ranged = Math.min(o.ranged, 0.75);
    else if (b === 'shroom') o.drain = Math.max(o.drain, 0.05); else if (b === 'thunder') o.stun = Math.max(o.stun, 0.15); else if (b === 'rim') o.reflect = Math.max(o.reflect, 0.3); };
  if (m.lordFx) lordFx(m.lordFx);
  const r = m.rare;
  if (r === 'stone') { hp += 0.1; atk += 0.1; o.hurt *= 0.9; }
  else if (r === 'heart') { hp += 0.25; atk += 0.1; }
  else if (r?.startsWith('lord_')) {
    lordFx(r.slice(5));
    for (const n of CHARM_ROLLS[r] ?? []) {
      if (n === 0) hp += 0.1; else if (n === 1) atk += 0.1; else if (n === 2) o.hurt *= 0.91; else if (n === 3) o.rate += 0.1;
      else if (n === 4) o.crit += 0.16; else if (n === 5) o.skill += 0.3; else if (n === 6) o.energy += 0.3; else if (n === 7) o.boss = 1.2;
      else if (n === 8) o.el = 1.2; else if (n === 9) o.shield = 0.12; else if (n === 10) o.low = 1.25; else if (n === 11) o.kill = 0.08;
    }
  }
  o.hp += hp; o.atk += atk;
  return o;
}
