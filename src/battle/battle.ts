import { applyStun, stunFx } from './stun';
import { Warn, tickWarns } from './telegraph';
import { CLS, isCls, type CmdId } from '../world/heroClass';
import { puddleAt, springTrap, inVortex, placeTrap, placeVortex, trapStun, boltSlow } from '../world/heroGear';
import { isFlood } from '../world/weather';
import { inShallow, WADE_SLOW } from '../world/wade';
import { logAdd, logIcons, logNow, xpCut, type LogXp } from '../core/battleLog';
import { lmOn } from '../world/landmarks';
import { subs, subOk, TEAM } from '../camp/subs';
import { hungerMul, feastMul, bowlHTML } from '../camp/feeding';
import * as THREE from 'three';
import { Creature } from '../creatures/creature';
import { ELEMENT_INFO, Element, FORM_MULT, RARITY, SPECIES, Species } from '../creatures/species';
import { dexGot, dexKo, dexSee, dexShiny } from '../dex';
import { blocked } from '../world/collision';
import type { Explore } from '../world/explore';
import type { Wild, Wildlife } from '../world/wildlife';
import { CAMP, biomeAt, zoneAt } from '../world/zones';
import { sfx } from '../core/sfx';
import { elMod, moveMod } from '../world/weather';
import { HERO, perk } from '../world/heroPerks';
import { iconURL } from '../camp/icons';
import { toast as showToast } from '../core/toast';
import { BERRY_OK, DISH_RATE, TIER_BASE, TIER_CAP, TIER_NAME, dishId, favOf, likeHTML, likeKnown, revealLike, type Offer } from '../cooking';

// Step 3, battles happen right where you meet the creature: a ring lights up on the ground,
// your contracted beasts fight on their own, and you decide when to contract (capture) or retreat.

// ------------------------------------------------------------------ rules
interface Base { hp: number; atk: number; def: number; rate: number; move: number; range: number; skill: string }
export const BASE: Record<string, Base> = {
  emberfox: { hp: 60, atk: 12, def: 3, rate: 1.25, move: 3.4, range: 1.0, skill: '焰尾爆' },
  mossshell: { hp: 100, atk: 8, def: 7, rate: 0.8, move: 1.8, range: 1.0, skill: '苔癒' },
  voltrhino: { hp: 85, atk: 14, def: 5, rate: 0.75, move: 2.2, range: 1.2, skill: '雷鳴衝' },
  mushkin: { hp: 65, atk: 11, def: 3, rate: 0.95, move: 2.4, range: 3.6, skill: '孢暗吸' },
  dawnwing: { hp: 62, atk: 12, def: 2, rate: 1.1, move: 3.0, range: 4.0, skill: '曦光羽' },
  bubblefrog: { hp: 72, atk: 10, def: 3, rate: 1.0, move: 2.6, range: 3.4, skill: '泡泡彈' },
  windweasel: { hp: 52, atk: 11, def: 2, rate: 1.45, move: 3.8, range: 1.0, skill: '疾風連斬' },
  shardcrab: { hp: 110, atk: 9, def: 9, rate: 0.7, move: 1.6, range: 1.0, skill: '硬殼' },
  glowmoth: { hp: 70, atk: 11, def: 3, rate: 1.0, move: 2.8, range: 3.8, skill: '螢光粉' },
  shadecat: { hp: 58, atk: 12, def: 3, rate: 1.2, move: 4.0, range: 1.0, skill: '影襲' },
  mossdeer: { hp: 80, atk: 10, def: 5, rate: 0.9, move: 3.2, range: 3.0, skill: '森之歌' },
  stonehound: { hp: 105, atk: 10, def: 8, rate: 0.75, move: 2.0, range: 1.0, skill: '守門咆哮' },
  seraph: { hp: 90, atk: 16, def: 6, rate: 1.0, move: 3.2, range: 1.3, skill: '焰翼斬' },
  // chapter 1 additions (numbers line U)
  fluffbun: { hp: 54, atk: 11, def: 2, rate: 1.4, move: 3.8, range: 1.0, skill: '絨球旋風' },
  rippleduck: { hp: 66, atk: 10, def: 3, rate: 1.05, move: 2.6, range: 3.6, skill: '漣漪彈' },
  staticmouse: { hp: 56, atk: 8, def: 2, rate: 1.7, move: 3.6, range: 1.0, skill: '靜電' },
  tideshell: { hp: 105, atk: 8, def: 8, rate: 0.7, move: 1.6, range: 1.0, skill: '縮殼' },
  // partners (numbers line, 「初始契獸重新設計」)
  hearthbadger: { hp: 70, atk: 13, def: 4, rate: 1.2, move: 3.0, range: 1.0, skill: '爆炎' },
  sproutwing: { hp: 68, atk: 9, def: 4, rate: 1.0, move: 2.8, range: 3.5, skill: '藤縛' },
  cloudlamb: { hp: 58, atk: 10, def: 3, rate: 1.5, move: 4.0, range: 1.0, skill: '連鎖雷' },
  // 菇林憶歌 (numbers AO): 蕈音, a story partner
  shino: { hp: 66, atk: 11, def: 3, rate: 1.0, move: 2.6, range: 3.6, skill: '孢眠粉' },
};
/** How each species' skill works. */
export const KIND: Record<string, string> = {
  emberfox: 'burst', mossshell: 'heal', voltrhino: 'chain', mushkin: 'drain', dawnwing: 'teamheal',
  bubblefrog: 'slow', windweasel: 'multi', shardcrab: 'shell', glowmoth: 'dust', shadecat: 'blink', mossdeer: 'song', stonehound: 'roar', seraph: 'flamewing',
  fluffbun: 'burst', rippleduck: 'slow', staticmouse: 'roar', tideshell: 'shell',
  hearthbadger: 'kiln', sproutwing: 'vine', cloudlamb: 'cloudchain', shino: 'sporesleep',
};
/** each of the six beats two: fire > plant, rock · plant > thunder, water · thunder > fire, wind · water > fire, rock ·
 *  wind > plant, water · rock > thunder, wind; neutral pairs: fire–wind, plant–rock, thunder–water. Light and dark hurt each other (×1.5 both ways). */
const BEATS: Partial<Record<Element, Element[]>> = {
  fire: ['plant', 'rock'], plant: ['thunder', 'water'], thunder: ['fire', 'wind'], water: ['fire', 'rock'], wind: ['plant', 'water'], rock: ['thunder', 'wind'], light: ['dark'], dark: ['light'],
};
export const mult = (a: Element, d: Element) => BEATS[a]?.includes(d) ? 1.5 : BEATS[d]?.includes(a) && !(a === 'light' || a === 'dark') ? 0.7 : 1;
import { lordTitle } from '../world/lordTitle';
import { collectStart, collectTake, icoURL, resultCard, strip, tameStrip, xpBar, type Row } from './result';
/** a lord's shown title (腐傘之王 brings its own) */
const ttl = (w: Wild) => w.title ?? lordTitle(w.lord!);
/** by the camp fire: beasts get back 1% of max health a second (12/16: was 25%, a full heal in 4 s made sleeping pointless; the hero 2%) */
const CAMP_HEAL = 0.01;
/** the big 「C 締約！」 card shows once per save (the small tag over the head stays) */
const cueShown = (set = false) => { try { if (set) localStorage.setItem('bf.tamecue', '1'); return !!localStorage.getItem('bf.tamecue'); } catch { return true; } };
import { critPost, fxUpdate, heroWhirl, hitFx, hurtPost, koFx, koPost, shapeOf, windup, shatter, skillFx } from './hitFx';
/** 壓扁回彈: a hit squashes the beast flat, then it springs back a little past its size */
const squash = (g: THREE.Object3D, b: number, h: number) => { const k = Math.min(1, h), q = h <= 0 ? 0 : Math.min(1.5, h) * Math.cos((1 - k) * 9) * Math.exp(-(1 - k) * 2) * 0.22; g.scale.set(b * (1 + q), b * (1 - q), b * (1 + q)); };
import { MissileFx, type Missile } from './missile';
import type { BiomeId } from '../world/zones';
export { GRADES, aptitude, gradeOf, lordAptitude } from './aptitude';
import { aptitude, GRADES, gradeOf, shinyFloor } from './aptitude';
import { heroHit } from '../world/heroActs';
import { charmMods, LORD_CHARM, rareName, type CharmKind, type CharmMods, type RareCharm } from './charms';
export type { RareCharm } from './charms';
/** The old even 0.9–1.1 roll, kept only to read beasts saved before grades existed. */
/** Saved aptitudes outside today's C–S range (old rules) are pulled back into it. */
const clampApt = (a: number) => Math.min(GRADES[3].hi, Math.max(GRADES[0].lo, a));
const oldAptitude = (seed: number) => 0.9 + 0.2 * ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1;
/** Ability = base × (1 + 0.12 × (Lv − 1)) × rarity × aptitude. Partners use their form multiplier instead of rarity. */
export const statsOf = (sp: Species, lv: number, apt = 1, form = 0) => {
  const b = BASE[sp.id], k = (1 + (lv - 1) * 0.12) * (sp.partner ? FORM_MULT[Math.min(3, form)] : RARITY[sp.rarity ?? 0].mult) * apt;
  return { max: Math.round(b.hp * k), atk: b.atk * k, def: b.def * k, rate: b.rate, move: b.move, range: b.range, skill: b.skill };
};
/** A stone from the contractor: half the attack of an ordinary beast of that level. */
export const stoneAtk = (lv: number) => statsOf(SPECIES.find(s => s.id === 'emberfox')!, lv).atk * 0.5;
/** Proportional defence: damage × K / (K + def), K = 20 × (1 + 0.12 × (Lv − 1)) of the one being hit. */
export const defCut = (lv: number, def: number) => { const K = 20 * (1 + 0.12 * (lv - 1)); return K / (K + def); };
export const MAX_LV = 30;
/** XP to go from Lv L to L+1. */
/** XP for the next level, scaled by rarity (普通 1 … 神話 1.7; partners count as the rarity of their current form) */
const XP_RARE = [1, 1.1, 1.25, 1.45, 1.7];
/** shoots from range (遠程) — these are the beasts for the 遠程高台 */
export const isRanged = (sp: string) => (BASE[sp]?.range ?? 1) > 2;
/** a small ⚔近戰 / ➶遠程 tag (CSS .roletag) */
export const roleTag = (sp: string) => isRanged(sp) ? '<span class="roletag r" title="遠程：適合站遠程高台">➶遠程</span>' : '<span class="roletag m" title="近戰：適合守近戰點">⚔近戰</span>';
export const rarOf = (m: { sp: string; form?: number }) => { const sp = spById(m.sp); return sp.partner ? PARTNER_RAR[Math.min(3, m.form ?? 0)] : sp.rarity ?? 0; };
/** partner forms count as 稀有 → 傳說 → 傳說 → 神話 */
export const PARTNER_RAR = [2, 3, 3, 4];
export const xpNeed = (lv: number, m?: { sp: string; form?: number }) => Math.round(50 * lv ** 1.6 * XP_RARE[m ? rarOf(m) : 0]);
/** XP one beast of level `mine` gets for knocking out a foe: 15 × foe Lv × rarity × level-gap factor. */
export function xpFor(mine: number, foeLv: number, rarity = 0) {
  const d = foeLv - mine;
  if (d <= -3) return 1;
  const gap = d >= 0 ? 1 + Math.min(0.5, d * 0.1) : d === -1 ? 0.5 : 0.1;
  return Math.max(1, Math.round(15 * foeLv * RARITY[rarity].mult * gap));
}
/** Give XP to a member, levelling up as needed; returns the level-up lines. */
export function grantXp(m: { lv: number; xp: number; sp: string; form?: number; c: { name: string } }, xp: number) {
  const lines: string[] = [];
  m.xp += xp;
  while (m.lv < MAX_LV && m.xp >= xpNeed(m.lv, m)) { m.xp -= xpNeed(m.lv, m); m.lv++; lines.push(`${m.c.name} 升到 Lv${m.lv}`); }
  if (m.lv >= MAX_LV) m.xp = 0;
  return lines;
}
/** Energy a raider/foe gets from being hit: +8 a hit but at most 16 a second (numbers line, day and night). */
export function hitEnergy(o: { hitWin?: number; hitE?: number }, n = 8) {
  const now = performance.now() / 1000;
  if (o.hitWin === undefined || now - o.hitWin >= 1) { o.hitWin = now; o.hitE = 0; }
  const a = Math.max(0, Math.min(n, 16 - (o.hitE ?? 0))); o.hitE = (o.hitE ?? 0) + a; return a;
}
/** A member's stats including its charms (charms.ts) and bond. */
/** 等級壓制 (numbers AD): beast vs beast damage, day and night, skills too (not the hero's own attacks) */
export const lvGap = (atkLv: number, tgtLv: number) => Math.min(1.5, Math.max(0.5, 1 + 0.1 * (atkLv - tgtLv)));
export const memberStats = (m: { sp: string; lv: number; seed: number; charm?: number; charms?: CharmKind[]; bond?: number; apt?: number; rare?: RareCharm; form?: number; hungry?: number; half?: boolean; feast?: number }) => {
  const sp = spById(m.sp), s = statsOf(sp, m.lv, m.apt ?? aptitude(m.seed), m.form ?? 0), c = charmMods(m), h = 1 + hearts(m) * 0.02;
  // 紋章盤: whole-party health / attack / attack speed
  // 每日吃漿果: 飢餓 on attack and max health, a dish breakfast on everything (feeding.ts)
  const hg = hungerMul(m), fe = feastMul(m);
  return { ...s, max: Math.round(s.max * c.hp * h * (1 + HERO.teamHp) * hg * fe), atk: s.atk * c.atk * h * (1 + HERO.teamAtk) * hg * fe, def: s.def * h * fe, rate: s.rate * c.rate * (1 + HERO.teamRate) * fe, move: s.move * c.move };
};
/** @deprecated name lookup kept for old callers */
export const RARE_NAME = new Proxy({} as Record<string, string>, { get: (_, k: string) => rareName(k) });
/** Bond: 0–5 hearts, 10 points each (15 for rare and up). Each heart is +2% to every stat. */
export const heartCost = (sp: string) => (spById(sp).rarity ?? 0) >= 2 ? 15 : 10;
export const hearts = (m: { sp: string; bond?: number }) => Math.min(5, Math.floor((m.bond ?? 0) / heartCost(m.sp)));
/** a heart went up (set by the battle: a heart over its head and a toast) */
export const bondHook: { up?: (m: { sp: string; bond?: number }, h: number) => void } = {};
export function addBond(m: { sp: string; bond?: number }, n: number) {
  const h0 = hearts(m); m.bond = Math.min(5 * heartCost(m.sp), (m.bond ?? 0) + n * (perk('n_feed') ? 1.25 : 1));
  const h1 = hearts(m); if (h1 > h0) bondHook.up?.(m, h1);
} // 餵養 +25%

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// ------------------------------------------------------------------ party
export interface BeastLog { day: number; place: string; ko: number; out: number; boss: number }
interface MemberData { sp: string; lv: number; xp: number; seed: number; shiny: boolean; hp: number; /** aptitude multiplier (grade via gradeOf) */ apt?: number; charm?: number; /** worn normal charms (charms.ts); old saves only have `charm` */ charms?: CharmKind[]; stay?: boolean; /** camp job: the building it works at */ job?: string; bond?: number; /** player-given name */ nick?: string; /** data card record */ log?: BeastLog; /** rare charm (own slot): 石心 / 營火之心 / lord_<biome> */ rare?: RareCharm; /** a contracted nest lord: its biome (crown, title, built-in 巢主之印) */ lordFx?: string; /** partner beasts: form 0–3 */ form?: number; /** 「當替補」 off in the overview */ nosub?: boolean; /** 每日吃漿果: days unfed in a row (0/1/2), today's dish-breakfast bonus, 「優先餵食」, the dish chosen for breakfast */ hungry?: number; /** 稀有以上 fed only plain berries today (numbers AH) */ half?: boolean; feast?: number; feedFirst?: boolean; meal?: string }
export interface Member extends MemberData { c: Creature; speed: number; /** out at a gathering beacon */ away?: { x: number; z: number }; /** walking to or from a beacon (the beacon moves it) */ walking?: boolean; /** went out on a beacon today (bond) */ posted?: boolean; /** night defence post (camp tower defence) */ post?: { x: number; y: number; z: number }; /** 守護 shield at night */ shield?: number; /** night: the defence moves it (charging from a post, or fighting beside the hero) */ roam?: boolean; /** knocked out in a camp fight: resting by the fire, out for the night */ rest?: boolean; /** a bench beast that came in for a downed one of the hero's party tonight */ joined?: boolean }
// a new game starts with the three partners (序章三選一 keeps one); old saves keep the beasts they started with
const START: MemberData[] = [
  { sp: 'hearthbadger', lv: 1, xp: 0, seed: 11, shiny: false, hp: -1, form: 0 },
  { sp: 'sproutwing', lv: 1, xp: 0, seed: 12, shiny: false, hp: -1, form: 0 },
  { sp: 'cloudlamb', lv: 1, xp: 0, seed: 13, shiny: false, hp: -1, form: 0 },
];
/** Partners can't be released (the prologue pick sends the other two off by itself). */
export const isPartner = (m: { sp: string }) => !!spById(m.sp).partner;
/** AT: each nest gives one contract chance (kept or sent home), respawns included */
export const lordUsed = (b: string) => store.get<string[]>('bf.lordused', []).includes(b);
const useLord = (b: string) => { const l = store.get<string[]>('bf.lordused', []); if (!l.includes(b)) store.set('bf.lordused', [...l, b]); };
const LORD_LINE: Record<string, string> = {
  moss: '苔丘的土還記得我的腳印……你要帶我走，還是讓我回去守著它？',
  wind: '風停了。你跑得比我快——要我跟著你，還是放我回丘上？',
  lake: '鏡沼裡映著你的臉。帶我走，或是讓我回到水底。',
  shroom: '菇傘下的光，是我守了很久的東西……你決定吧。',
  thunder: '雷聲還在我角裡響。要我的力量，還是讓我回荒原？',
  rim: '崖邊的碎石會想念我的。不過，你贏了——選吧。',
};
const SLOTS: [number, number][] = [[-1.2, 1.1], [1.2, 1.1], [0, 2.1], [-2.1, 2.4], [2.1, 2.4]];
export const spById = (id: string) => SPECIES.find(s => s.id === id)!;

/** class passives in a day fight: 契約共鳴 (焰劍士, beasts within 6 m +5%), 潮識 (法師, water beasts +10%),
 *  獵印 (+20% on a marked foe), 森語安撫 (soothed wild beasts −30%) */
function classMod(u: Unit, t: Unit, hero: THREE.Vector3) {
  let k = 1;
  if (u.side === 0) {
    if (isCls('blade') && u.c.root.position.distanceTo(hero) < 6) k *= 1.05;
    if (isCls('mage') && u.el === 'water') k *= 1.1;
    if ((t.hmark ?? 0) > 0) k *= 1.2;
    if ((t.bound ?? 0) > 0) k *= 1.2;
    if ((t.thorn ?? 0) > 0) k *= 1.15;
    if (perk('m_flood') && isFlood()) k *= 1.08;
  } else if ((u.calm ?? 0) > 0) k *= 0.7;
  return k;
}
interface Unit {
  /** a bench beast running in from the fire (no attacking on the way) */
  runIn?: boolean;
  /** which spot in the line-up it holds (subs inherit it: one swap per spot per 20 s) */
  pkey?: string;
  c: Creature; side: 0 | 1; el: Element; hp: number; max: number; atk: number; def: number; rate: number; move: number; range: number; skill: string;
  mana: number; cd: number; target?: Unit; alive: boolean; speed: number; lunge: number; hit: number; base: number;
  /** 菇林憶歌: a temporary ally (seconds left), never below 1 hp, its timed songs; attack cut while weak (default 0.65) */
  temp?: number; undying?: boolean; wave?: boolean; songs?: number[]; songT?: number; weakMul?: number;
  member?: Member; wild?: Wild; bar: HTMLDivElement; dead: number; /** 可締約 gold ring */ cring?: THREE.Mesh; /** nest lord past half health (numbers AF) */ phase2?: boolean; /** failed contract tries this fight, and the attack before it got angry (numbers AI) */ fails?: number; atk0?: number; /** last unit that hit it (KO credit) */ by?: Unit;
  /** status timers (seconds) and shield points */
  /** 主角 v2: chasing the hero (s), the charge's red ring, a lord's slam (cooldown, the circle on the ground) */
  aggro?: number; warn?: Warn;
  /** classes (heroClass.ts): 獵印 / 森語安撫 / 水鏡 seconds left, 安撫's free failure spent, 水彈 slow */
  hmark?: number; calm?: number; calmUsed?: boolean; mirror?: number; wslow?: number; /** 束水 */ bound?: number; /** 荊棘: takes +15% from everyone */ thorn?: number; slamCd?: number; slams?: { w: Warn; t: number; x: number; z: number }[]; slamQ?: number; slamGap?: number; /** AT-2 lord big move */ ult?: { w: Warn; t: number }; ultCd?: number; /** AT-2 element shield */ lsh?: number; lshMax?: number; /** AT: the player chose to keep this lord */ keep?: boolean;
  slow: number; stun: number; stunImm?: number; guard: number; weak: number; regen: number; shield: number; boss?: boolean; fled?: boolean;
  /** charm effects (your beasts) and how much 苔丘之印 has healed this fight */ cm?: CharmMods; regenUsed?: number;
  /** 契約之光: held (stunned) and contractable up to 50% health */ light?: number; /** 殘火 burn, 投石標記 (x_mark) seconds */ burn?: number; mark?: number;
  /** skill wind-up left (foes 0.6 s, allies 0.3 s); a stone during a foe's wind-up cancels it */
  charge: number;
  /** the big 「按 C 締約」 cue has been shown for this one */
  tameCue?: boolean;
  /** 爐芯獾's passive: normal hits so far this fight (+5% attack each, up to +30%) */
  heat?: number;
  /** white trailing health (catches up 0.5 s after a hit) */
  lag: number; lagT: number;
}

interface Fx { obj: THREE.Object3D; life: number; max: number; tick: (k: number, o: THREE.Object3D) => void }
const glowMat = (hex: string, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
const ringGeo = new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2);
// the arena: a low glowing wall that fades upward, tall enough to read above the grass
const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0);
const fadeTex = (() => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 64; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,.55)'); g.addColorStop(0.97, '#fff'); g.addColorStop(1, 'rgba(255,255,255,.3)');
  x.fillStyle = g; x.fillRect(0, 0, 1, 64); return new THREE.CanvasTexture(c);
})();

export class Battle {
  party: Member[] = [];
  active = false;
  private downEl = Object.assign(document.createElement('div'), { className: 'downtimer' });
  /** Set by the camp: beast den raises the party size, the forge makes contracts easier. */
  contractBonus = 0;
  /** Out in the dark wild the party does not recover on its own. */
  noRegen = false;
  /** Dusk and night: members with a post stand guard there instead of following. */
  posting = false;
  /** Camp cooking: today's attack boost and contract bonus. */
  atkBuff = 1;
  tempContract = 0;
  /** Where creatures left at camp (獸舍：留守) wait. */
  home = { x: CAMP.x - 6, z: CAMP.z - 0.5 };
  /** Hit feel: hit-stop time and camera shake strength, read by the world view. */
  freeze = 0; slowT = 0;
  /** camera push toward the last hit (worldView adds it to the camera) */
  kick = new THREE.Vector3(); private tmpDir = new THREE.Vector3();
  shake = 0;
  private units: Unit[] = [];
  private center = new THREE.Vector3();
  private R = 6;
  private arena: THREE.Mesh;
  private fx: Fx[] = [];
  private shots: { m: Missile; from: Unit; to: Unit; t: number; dmg: number; skill: boolean }[] = [];
  private layer = document.createElement('div');
  private panel = document.createElement('div');
  private hint = document.createElement('div');
  private cTag = Object.assign(document.createElement('div'), { className: 'ctag', innerHTML: '<kbd>C</kbd> 締約' });
  private bagT = 0;
  /** the fight hint bar slides up when it would cover the bag button */
  private dodgeBag(dt: number) {
    if ((this.bagT -= dt) > 0) return; this.bagT = 0.25;
    const h = this.hint; h.style.bottom = '';
    if (h.style.display === 'none') return;
    let top = Infinity;
    for (let i = 0; i < 3; i++) { // the bag button and the resource bar; moving up can land on the next one
      const q = h.getBoundingClientRect();
      for (const b of document.querySelectorAll('.dock, .logdock, .explore .inv')) { const r = b.getBoundingClientRect(); if (r.width && q.left < r.right && q.right > r.left && q.bottom > r.top && q.top < r.bottom) top = Math.min(top, r.top); }
      if (top === Infinity) return;
      const z = parseFloat(getComputedStyle(h).zoom) || 1; h.style.bottom = `${(innerHeight - top + 6) / z}px`;
    }
  }
  private banner = document.createElement('div');
  private cool = 0;
  private lastDir = new THREE.Vector3(0, 0, 1);
  private endT = 0;
  /** 戰鬥結算: damage dealt / taken / healed per beast this fight */
  private st = new Map<Member, { dmg: number; taken: number; heal: number }>();
  private stOf(m: Member) { let o = this.st.get(m); if (!o) this.st.set(m, o = { dmg: 0, taken: 0, heal: 0 }); return o; }
  /** a contract made in this fight (the strip says 締約！ instead) */
  private tamedNow: { sp: string; name: string } | null = null;
  /** big fights get the settlement card; night-raid fights get nothing per fight (the morning report sums them) */
  private big: '' | 'lord' | 'trial' | 'rot' = ''; private raidFight = false; private bigFoe = ''; private foeSp = '';
  /** what the end of the fight shows, built in finish() and shown in cleanup() once the KO slow-mo is over */
  private pend: { card?: { title: string; rows: Row[] }; strip?: number; bars: { m: Member; from: number; to: number; up: boolean }[] } | null = null;
  outcome: '' | 'win' | 'lose' | 'flee' = '';
  private log: string[] = [];
  /** The contractor: same rules day and night. Z throws a stone (or swings, with 焰劍斬), foes within 2 m that have
   *  nobody closer hit you. inv: invincible after a hit (0.8 s); roll: invincible while rolling; calm: seconds since hurt. */
  hero = { hp: 100, max: 100, down: 0, inv: 0, roll: 0, calm: 99, shield: 0, /** since the dodge began; 完美閃躲 cooldown */ rollAge: 99, perfCd: 0 };
  /** 完美閃躲: the world slows for a second (worldView) */
  onPerfect?: () => void;
  /** Set by emblem.ts: the hero was hit (迎擊). */
  onHeroHit?: () => void;
  /** a foe starts winding up a skill (tutorial: slow-mo and the stone hint) */
  onFoeCharge?: () => void;
  onStart?: () => void;
  /** 晶刺叢 near the fight: light beasts regain 1% a second (landmarks, AN) */
  spikeNear?: (x: number, z: number) => boolean;
  /** after a fight is cleaned up: its outcome (遺跡試煉 chains its waves on this) */
  onEnd?: (outcome: string) => void;
  /** set by the tutorial: during its fight/tame steps only the tutorial beast can be challenged */
  tutLock?: () => boolean;
  /** set by the tutorial: false until its contract step (the 「C 締約」 cue waits for it) */
  tameCue?: () => boolean;
  /** set by the tutorial: true before its 挑戰 step (12/15: no fights yet, wild beasts don't come at you; night raids still do) */
  tutCalm?: () => boolean;
  /** first-time hints as they become useful: tame (foe under 40%), ko (own beast falls), cmd, slash */
  onHint?: (k: 'tame' | 'ko' | 'cmd' | 'slash') => void;
  /** the weakest wild foe's health fraction, or null outside a fight (tutorial: contract hint) */
  foeLow() { const f = this.units.filter(u => u.side === 1 && u.alive && u.wild); return this.active && f.length ? Math.min(...f.map(u => u.hp / u.max)) : null; }
  /** 號令: allies attack 30% faster while > 0 */
  rally = 0;
  /** emblem.ts: a badge beside the hero's name (unspent points), and the swing effect */
  heroTag?: () => string;
  onSwing?: (whirl: boolean) => void;
  private swings = 0;
  private sling = 0;
  readonly mfx: MissileFx;
  private stones: { m: Missile; to: Unit; t: number; a: THREE.Vector3; raw: number; bolt?: boolean; crit?: boolean; pierce?: boolean; /** 弓手/法師 Z: counts as the hero's hit (烈心, 揮劍命中能量) */ cls?: boolean }[] = [];
  private arrows = 0;
  /** contract being cast (1 s, broken if you are hit or walk away) */
  /** Set by the world: play a hero action-sheet animation (player.ts HeroAct). */
  heroAct?: (k: 'swing' | 'whirl' | 'throw' | 'hurt' | 'down' | 'cast') => void;
  get chanting() { return !!this.casting; }
  /** a nest lord is among the foes (music: the boss theme without the warning figure) */
  get lordFight() { return this.active && this.units.some(u => u.side === 1 && u.alive && !!u.wild?.lord); }
  private casting: { u: Unit; t: number; T: number; at: THREE.Vector3; line: THREE.Line } | null = null;

  constructor(private scene: THREE.Scene, readonly wild: Wildlife, private explore: Explore, private player: { p: THREE.Vector3 }) {
    // 羈絆升心 (數值 AR): a heart over its head and a toast
    bondHook.up = (m, h) => { const mm = m as Member; if (!mm.c) return; this.floatAt(mm.c.root.position, mm.c.height + 0.3, '♥', '#ff7a9a', true); this.toast(`${mm.nick ?? mm.c.name} 的羈絆 ♥${h}`, '#ff9ab0'); };
    this.layer.className = 'labels'; this.panel.className = 'party'; this.hint.className = 'bhint'; this.banner.className = 'banner big';
    document.body.append(this.layer, this.panel, this.hint, this.banner);
    const am = glowMat('#ffb45a', 1.4); am.map = fadeTex; am.side = THREE.DoubleSide;
    this.arena = new THREE.Mesh(wallGeo, am); this.arena.visible = false; this.arena.renderOrder = 2;
    scene.add(this.arena); this.mfx = new MissileFx(scene);
    // saves from before aptitude grades: keep the old multiplier, it is just shown with the new grade bounds
    for (const d of store.get<MemberData[]>('bf.party', START)) this.addMember({ ...d, apt: d.apt ?? (store.get('bf.party', null) ? oldAptitude(d.seed) : aptitude(d.seed)), log: d.log ?? { day: 0, place: '', ko: 0, out: 0, boss: 0 } }, player.p);
    addEventListener('keydown', e => {
      if (e.code === 'Space') e.preventDefault();
      // 12/16 使用者：Z 攻擊和挑戰同鍵會誤引怪 → Z 只攻擊，挑戰改 G（防守點旁的 G 仍是派駐）
      if (e.code === 'KeyZ') { if (this.active) this.throwStone(); else if (!e.repeat && !this.isNight?.() && this.nearestWild(6) && !this.postNear?.()) this.toast('按 G 挑戰', '#ffe7a0'); }
      if (e.code === 'KeyG' && !e.repeat && !this.active && !this.postNear?.()) { if (this.tutCalm?.()) { if (this.nearestWild(6)) this.toast('先去燈塔找歐拉', '#ffd27a'); } else if (this.tutLock?.() && !this.nearestWild(6)) this.toast('先找頭上有金色箭頭的那隻小契獸', '#ffd27a'); else this.challenge(); }
      if (e.code === 'KeyC') { if (this.active) this.contract(); else this.adoptNear(); }
      if (e.code === 'KeyX' && this.active) this.finish('flee');
    });
    this.renderParty();
  }

  /** Seeds double as ids: keep the wild beast's own seed (same look) unless a member already has it. */
  /** Set by the camp: today's day number (data card record). */
  dayNow = () => 1;
  /** Set by the camp: open the data card for a new partner ("新夥伴！"). */
  onFresh?: (m: Member) => void;
  /** contracted during the fight: their cards open once it is over */
  private fresh: Member[] = [];
  private newLog(p: THREE.Vector3, lord?: BiomeId): BeastLog { return { day: this.dayNow(), place: zoneAt(p.x, p.z).name + (lord ? ` · 收服${lordTitle(lord)}` : ''), ko: 0, out: 0, boss: 0 }; }
  /** HP fraction of a wild beast in the current fight (for the hover card); 1 outside fights. */
  unitHp(w: Wild) { const u = this.units.find(o => o.wild === w); return u ? Math.max(0, u.hp / u.max) : 1; }
  private freeSeed(seed: number) { return this.party.some(o => o.seed === seed) ? Math.floor(Math.random() * 1e6) : seed; }
  /** A beast that joins without a fight (the egg from 小栗之二). */
  gift(sp: string, lv: number, apt: number, stay: boolean, at: THREE.Vector3) {
    const seed = this.freeSeed(Math.floor(Math.random() * 1e6));
    const m = this.addMember({ sp, lv, xp: 0, seed, apt, shiny: false, hp: -1, stay, log: this.newLog(at) }, at);
    this.renderParty(); this.save(); this.onFresh?.(m); return m;
  }
  private addMember(d: MemberData, at: THREE.Vector3, c?: Creature) {
    const sp = spById(d.sp); if (d.apt != null) d.apt = clampApt(d.apt);
    c ??= new Creature(sp, { level: d.lv, seed: d.seed, shiny: d.shiny, form: d.form });
    if (d.shiny) { dexShiny(d.sp); if (d.apt != null) d.apt = shinyFloor(d.apt, d.seed, true); }
    if (!c.root.parent) { c.root.position.set(at.x + Math.random() * 2 - 1, 0, at.z + 1.5); this.scene.add(c.root); }
    const m: Member = { ...d, c, speed: 0 };
    if (m.hp < 0) m.hp = memberStats(m).max;
    this.party.push(m);
    return m;
  }
  save() { store.set('bf.party', this.party.map(({ sp, lv, xp, seed, shiny, hp, apt, charm, charms, stay, job, bond, nick, log, rare, lordFx, form, nosub, hungry, half, feast, feedFirst, meal }) => ({ sp, lv, xp, seed, shiny, hp, apt, charm, charms, stay, job, bond, nick, log, rare, lordFx, form, nosub, hungry, half, feast, feedFirst, meal }))); }

  /** Let a beast go back to the wild. */
  release(m: Member) {
    const u = this.units.find(o => o.member === m);
    if (u) { u.alive = false; u.bar.remove(); this.units = this.units.filter(o => o !== u); }
    this.party = this.party.filter(o => o !== m);
    this.onRelease?.(m);
    m.c.dispose(); this.renderParty(); this.save();
  }
  onRelease?: (m: Member) => void;
  /** Set by the camp: is there a honey berry (peek) / use one. Honey berries make a contract 15% likelier. */
  useHoney?: (peek: boolean) => boolean;
  /** Rebuild any beast whose level changed (its size and markings follow the level). */
  rebuildLevels() {
    // (a contracted nest lord also goes back to its young form: evolution comes later)
    for (const m of this.party) if (m.c.level !== m.lv || m.c.evolvedForm !== (isPartner(m) && (m.form ?? 0) >= 1) || (isPartner(m) && m.c.name !== spById(m.sp).partner!.forms[m.form ?? 0])) {
      const pos = m.c.root.position.clone(), rot = m.c.root.rotation.y;
      m.c.dispose();
      m.c = new Creature(spById(m.sp), { level: m.lv, seed: m.seed, shiny: m.shiny, form: m.form });
      m.c.root.position.copy(pos); m.c.root.rotation.y = rot; this.scene.add(m.c.root);
      m.hp = memberStats(m).max;
    }
  }
  /** Chapter 1 boss night won, the island heart lights: partners still young awaken into their 1st form (no items). */
  awaken() {
    const lines: string[] = [];
    for (const m of this.party) if (isPartner(m) && m.sp !== 'shino' && (m.form ?? 0) < 1) {
      const was = m.c.name; m.form = 1; this.rebuildLevels();
      // glow and particles only (no circle under its feet), in the partner's own colour
      const col = ({ hearthbadger: '#ffb03a', sproutwing: '#c8ff80', cloudlamb: '#ffe25a' } as Record<string, string>)[m.sp] ?? '#ffe7a0';
      for (let i = 0; i < 6; i++) setTimeout(() => { if (m.c.root.parent) { this.sparks(m.c.root.position, col, m.c.height * (0.3 + i * 0.15)); this.sparks(m.c.root.position, '#ffffff', m.c.height * 0.6); } m.c.flash(1.2 - i * 0.15); }, i * 220);
      lines.push(`${m.nick ?? was}跟著島心的光覺醒，進化成${m.c.name}！`);
    }
    if (lines.length) { this.renderParty(); this.save(); }
    return lines;
  }
  /** Test helper: every beast back to Lv1. */
  resetLevels() {
    if (this.active) return this.toast('戰鬥中不能重設', '#ff8a7a');
    for (const m of this.party) { m.lv = 1; m.xp = 0; }
    this.rebuildLevels(); this.renderParty(); this.save();
    this.toast('測試：所有契獸回到 Lv1', '#ffe7a0');
  }
  /** Set by the camp: how many may come along, and how many the den can house. */
  outMax = () => 3;
  stayMax = () => 0;
  private pendingU: Unit | null = null;
  private relEl = document.createElement('div');

  // ------------------------------------------------------------------ encounters
  private nearestWild(max: number) {
    const p = this.player.p; let best: Wild | null = null, bd = max;
    const lock = this.tutLock?.() ?? false;
    for (const w of this.wild.list) { const d = w.c.root.position.distanceTo(p); if (d < bd && !w.battle && !w.tame && (!lock || w.tut || w.raid)) { bd = d; best = w; } }
    return best;
  }

  /** set by the world: true between the waves of a ruin trial (no other fight may start then) */
  hold?: () => boolean;
  /** set by the world: no wild beast comes at you here (next to a ruin you have not lit yet) */
  safeAt?: (x: number, z: number) => boolean;
  /** set by the world: standing at a defence post (G assigns there, not challenges) */
  postNear?: () => boolean;
  /** set by the camp: lit ground at night (the fire's radius, the tower lamp, glows) */
  nightLit?: (x: number, z: number) => boolean;
  /** set by the world: true while the ruin trial's last fight (the guardian) is on */
  trialFinal?: () => boolean;
  /** 遺跡試煉: per-member rows summed over the waves, shown as one card after the guardian */
  private trialAcc = new Map<string, Row>();
  challenge(w = this.nearestWild(6)) {
    if (!w || this.active || this.hero.down > 0) return;
    if (!w.trial && this.hold?.()) return;
    // only beasts actually with you can fight: if none is up, don't start a fight you lose on the spot
    const ready = (m: Member) => m.hp > 0 && !m.away && (!m.stay || (this.posting && !!m.post));
    if (!this.party.some(ready)) { if (this.cool < 0) { this.cool = 4; this.toast('身邊沒有能戰鬥的契獸', '#ff8a7a'); } return; }
    const p = this.player.p, q = w.c.root.position;
    this.center.set((p.x + q.x) / 2, 0, (p.z + q.z) / 2);
    // the inner ring (near camp) sends at most 2 at once
    // a nest lord fights only with its kin (no passers-by)
    const nest = w.lord ?? w.kin, rot = (o: Wild) => !!(o.rotKing || o.rotAdd);
    const foes = rot(w) ? [...this.wild.list.filter(o => o.rotKing && !o.battle), ...this.wild.list.filter(o => o.rotAdd && !o.battle && o.c.root.position.distanceTo(q) < 16)]
      : nest ? [w, ...this.wild.list.filter(o => o !== w && !o.battle && (o.lord === nest || o.kin === nest) && o.c.root.position.distanceTo(q) < 8)].slice(0, 2)
      : w.trial ? this.wild.list.filter(o => o.trial && !o.battle && o.c.root.position.distanceTo(q) < 8).slice(0, 3)
      : w.tut || w.guard ? [w] : (() => {
        // 野怪成群 (numbers AC-2): its own pack comes along from up to 8 m, then passers-by within 5 m
        const head = w.lead ?? w, free = (o: Wild) => o !== w && !o.battle && !o.tame && !o.lord && !o.kin, d = (o: Wild) => o.c.root.position.distanceTo(q);
        const pack = this.wild.list.filter(o => free(o) && (o === head || o.lead === head) && d(o) < 8);
        const near = this.wild.list.filter(o => free(o) && !pack.includes(o) && d(o) < 5);
        return [w, ...pack, ...near].slice(0, zoneAt(q.x, q.z).tier === 0 ? 2 : 3);
      })();
    this.units = [];
    this.party.forEach(m => { if (m.hp > 0 && !m.stay && !m.away && !(this.posting && m.post)) this.units.push(this.unit(m.c, 0, m.hp, { member: m })); });
    // everyone is on a night post: they leave it to help rather than let you fight alone
    if (!this.units.length) this.party.forEach(m => { if (m.hp > 0 && !m.away && m.post) this.units.push(this.unit(m.c, 0, m.hp, { member: m })); });
    for (const f of foes) { f.battle = true; this.units.push(this.unit(f.c, 1, -1, { wild: f })); }
    this.active = true; this.outcome = ''; this.vacant = []; for (const u of this.units) if (u.side === 1) dexSee(u.c.species.id); this.log = []; this.koBind = 0; this.unbowed = false; this.st.clear(); this.tamedNow = null; collectStart('battle'); this.pend = null;
    { const fo = this.units.filter(u => u.side === 1); this.big = fo.some(u => u.wild?.rotKing) ? 'rot' : fo.some(u => u.wild?.trial) ? 'trial' : fo.some(u => u.wild?.lord) ? 'lord' : ''; this.raidFight = fo.some(u => u.wild?.raid || u.wild?.shadow) || !!this.isNight?.(); const lf = fo.find(u => u.wild?.lord); this.bigFoe = lf ? lordTitle(lf.wild!.lord!) : fo[0]?.c.name ?? ''; this.foeSp = (lf ?? fo[0])?.c.species.id ?? ''; }
    this.onStart?.();
    { const L = this.units.find(u => u.side === 1 && u.wild?.lord); if (L) this.lordWarn(L); }
    this.arena.visible = true; this.arena.position.set(this.center.x, Creature.ground ? Creature.ground(this.center.x, this.center.z) : 0, this.center.z); this.arena.scale.set(this.R, 0.7, this.R);
    this.show(`遭遇 ${foes.map(f => f.c.name).join('、')}`, foes.length > 1 ? '群體戰' : zoneAt(q.x, q.z).name);
  }

  /** 巢主第 2 階段 (numbers AF): at half health once: attack speed +30% and one more of its kin (the zone's lowest level) */
  // 手冊第二批 notices: the 巢主 warning strip at the start, then its own bar at the top with the 50 % line
  private lordEl: HTMLElement | null = null;
  private lordWarn(u: Unit) {
    this.lordEl?.remove(); const el = this.lordEl = document.createElement('div'); el.className = 'nlord';
    el.innerHTML = `<div class="strip"><span class="warn">⚠ 巢主</span><b>${ttl(u.wild!)}</b><small>${u.c.species.name} Lv${u.c.level}・${ELEMENT_INFO[u.el].name}</small><span class="warn">⚠</span></div>
      <div class="lbar"><div class="ln"><b>${ttl(u.wild!)}</b><small>Lv${u.c.level}</small><em>50% 時會狂怒</em></div><div class="hpb"><i></i><s style="left:50%"></s></div><div class="shb"><i></i></div></div>`;
    document.body.appendChild(el); sfx('horn');
    setTimeout(() => el.querySelector('.strip')?.classList.add('out'), 2200);
  }
  private lordHud() {
    const el = this.lordEl; if (!el) return;
    const u = this.units.find(o => o.side === 1 && o.wild?.lord);
    if (!this.active || !u || !u.alive) { el.remove(); this.lordEl = null; return; }
    (el.querySelector('.hpb i') as HTMLElement).style.width = `${Math.max(0, u.hp / u.max * 100)}%`;
    { const sb = el.querySelector('.shb') as HTMLElement, on = (u.lsh ?? 0) > 0; sb.classList.toggle('on', on); if (on) (sb.firstElementChild as HTMLElement).style.width = `${u.lsh! / u.lshMax! * 100}%`; }
    const em = el.querySelector('.ln em')!; if (u.phase2 && !em.classList.contains('rage')) { em.classList.add('rage'); em.textContent = '狂怒中'; }
  }
  /** 菇林憶歌: the lord's 50% moment (蕈音 transforms), and when the temporary ally fades */
  onBloom?: () => void;
  onTempEnd?: (at: THREE.Vector3) => void;
  /** 腐傘之王 at 70%: three fog 菌傘仔 Lv3 (AO) */
  private rotWave(t: Unit) {
    const p = t.c.root.position, sp = t.c.species;
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * 6.28 + 0.5, x = p.x + Math.cos(a) * 2.6, z = p.z + Math.sin(a) * 2.6;
      const w = this.wild.spawnAt(sp, 3, x, z, { rotAdd: true, battle: true }, true);
      this.units.push(this.unit(w.c, 1, -1, { wild: w }));
    }
    this.show('霧從傘下湧出來了', '三隻被霧纏住的菌傘仔加入戰鬥');
  }
  /** 隱士之歌: the whole team regains 2% a second for 6 s */
  private hermitSong(u: Unit) {
    const allies = this.units.filter(o => o.side === u.side && o.alive);
    this.ring(u.c.root.position, '#9ff0a0', 3.2); for (const a of allies) a.regen = Math.max(a.regen, 6);
    this.skillBan(u, '隱士之歌', '#7cd38a'); this.float(u, '全隊回復', '#7cff8a');
  }
  /** 菇林憶歌: a temporary ally beside the hero (lasts `sec`, or to the end of the fight; never drops below 1 hp).
   *  Level = your highest out of camp; stats of the given form; timed songs (seconds into its time). */
  summonTemp(spId: string, form: number, sec: number, songs: number[], at?: THREE.Vector3) {
    if (!this.active || this.outcome) return null;
    const lv = Math.max(1, ...this.party.filter(m => !m.stay).map(m => m.lv)), sp = spById(spId);
    const c = new Creature(sp, { level: lv, seed: 424242, form }), p = this.player.p;
    if (at) c.root.position.set(at.x, 0, at.z); else c.root.position.set(p.x + 0.9, 0, p.z + 0.6); this.scene.add(c.root);
    const u = this.unit(c, 0, -1, { form, apt: 1 });
    Object.assign(u, { temp: sec, undying: true, songs: [...songs], songT: 0, mana: 0 });
    this.units.push(u);
    return u;
  }
  private tickTemp(u: Unit, dt: number) {
    u.mana = 0; u.songT! += dt; u.temp! -= dt;
    if (u.songs!.length && u.songT! >= u.songs![0]) { u.songs!.shift(); this.hermitSong(u); }
    if (u.temp! <= 0) { this.dropTemp(u); return true; }
    return false;
  }
  private dropTemp(u: Unit) {
    const at = u.c.root.position.clone();
    u.alive = false; u.bar.remove(); this.units = this.units.filter(o => o !== u); u.c.dispose();
    this.onTempEnd?.(at);
  }
  private lordPhase2(t: Unit) {
    t.phase2 = true; t.rate *= 1.3;
    // 腐傘之王: no kin; the story takes over (蕈音's transform)
    if (t.wild?.rotKing) { this.show(`${ttl(t.wild)} 發怒了！`, '第 2 階段：攻擊變快'); this.float(t, '第 2 階段！', '#ff8a5a', true); this.shake = Math.max(this.shake, 0.35); this.onBloom?.(); return; }
    const lord = t.wild!.lord!, p = t.c.root.position;
    // 數值 AT: two of its kin now (area's lowest level)
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * 6.28, x = p.x + Math.cos(a) * 2.5, z = p.z + Math.sin(a) * 2.5;
      const w = this.wild.spawnAt(t.c.species, zoneAt(x, z).lv[0], x, z, { kin: lord, battle: true });
      const k = this.unit(w.c, 1, -1, { wild: w }); this.units.push(k); dexSee(w.c.species.id);
    }
    t.lsh = t.lshMax = Math.round(t.max * 0.2); t.ultCd = 10; // AT-2: element shield; first big move in 10 s
    this.show(`${lordTitle(lord)} 發怒了！`, `叫來兩隻同伴、張開${ELEMENT_INFO[t.el].name}屬性護盾；打破護盾才能締約`);
    this.float(t, '第 2 階段！', '#ff8a5a', true); this.shake = Math.max(this.shake, 0.35);
  }
  private unit(c: Creature, side: 0 | 1, hp: number, o: { member?: Member; wild?: Wild; form?: number; apt?: number }): Unit {
    const s = o.member ? memberStats(o.member) : statsOf(c.species, c.level, o.apt ?? o.wild?.apt ?? aptitude(c.seed), o.form ?? 0), bar = document.createElement('div');
    if (side === 0) s.atk *= this.atkBuff;
    // 避雷塔 (AN): thunder beasts +10% in 雷石荒原
    if (side === 0 && lmOn('rod') && c.species.element === 'thunder' && biomeAt(this.center.x, this.center.z) === 'thunder') { s.atk *= 1.1; s.max = Math.round(s.max * 1.1); }
    // nest lord: health ×(1.5 + 0.5 × your beasts in the fight) (numbers AF: ×3 with three), attack ×1.2
    // 數值 AT (12/18): ordinary lords ×(2 + 0.5 × beasts), attack ×1.4 (腐傘之王 keeps the old numbers)
    if (o.wild?.lord) { const rk = !!o.wild.rotKing; s.max = Math.round(s.max * ((rk ? 1.5 : 2) + 0.5 * Math.max(1, this.units.filter(u => u.side === 0).length))); s.atk *= rk ? 1.2 : 1.4; }
    if (o.wild?.hpMul) s.max = Math.round(s.max * o.wild.hpMul); // 遺跡試煉 guardian (numbers AL)
    if (o.wild?.guard === 'seraph') { s.max = Math.round(s.max * 2); s.atk *= 1.1; } // the legendary: boss-class (numbers line W)
    s.move *= moveMod();
    bar.className = `ubar ${side ? 'foe' : 'ally'}`;
    // 等級壓制 (numbers AD): a foe 3+ levels over your best beast out gets a red tag
    const topLv = Math.max(0, ...this.party.filter(m => !m.stay).map(m => m.lv)), sup = side === 1 && c.level >= topLv + 3 ? '<em class="lvsup" title="牠比你出戰的最高等級高 3 級以上：等級差每級傷害 ±10%（最多 ±50%）">等級壓制</em>' : '';
    bar.innerHTML = `<b>${o.wild?.lord ? `👑 ${ttl(o.wild)} <small>巢主・${c.species.name} Lv${c.level}</small>` : `${c.name} <small>Lv${c.level}</small>`}${sup}</b><div class="hp"><s></s><i></i></div><div class="mp"><i></i></div>`;
    this.layer.appendChild(bar);
    c.stand(); // back up from a held 倒下 frame
    const h0 = hp < 0 ? s.max : hp, cm = o.member ? charmMods(o.member) : undefined;
    return { c, side, el: c.species.element, hp: h0, charge: 0, lag: h0, lagT: 0, ...s, cm, mana: side ? 20 : Math.min(99, (perk('energy') ? 25 : 0) + (cm?.manaStart ?? 0)), slow: 0, stun: 0, guard: 0, weak: 0, regen: 0, shield: cm ? s.max * cm.shield : 0, cd: 0.4 + Math.random() * 0.6, alive: true, speed: 0, lunge: 0, hit: 0, base: c.root.scale.x, bar, dead: 0, ...o };
  }

  // ------------------------------------------------------------------ player actions
  /** what can be offered at a contract (set by the camp: berries, 蜜漿果, cooked dishes) */
  offers?: () => Offer[];
  private foods(): Offer[] {
    return this.offers?.() ?? (this.explore.inv.berry > 0 ? [{ id: 'berry', icon: 'berry', name: '漿果', tier: 0, n: this.explore.inv.berry, berry: true, spend: () => this.explore.spend('berry', 1) }] : []);
  }
  /** cooking spec 4: offering base (each dish its own, numbers AJ) + (1 − hp) × 0.5 − (Lv − 1) × 0.08 + rarity (over the offering's level cap: not allowed at all, numbers AE) + favourite 25% + bonuses;
   *  raw berries to a beast that does not eat them × 0.5; cap 95%. `known` false leaves the liking out (shown as 「＋?」). */
  private chance(u: Unit, f: Offer, known = true) {
    if (u.wild?.tut) return 1; // tutorial beast: the first contract always takes
    const sp = u.c.species, lv = u.c.level, fav = favOf(sp.id);
    // numbers AJ: every dish has its own base (berries 35%); the health term weighs 0.5
    const base = f.tier === 0 ? TIER_BASE[0] : DISH_RATE[f.id.replace(/^dish_/, '')] ?? TIER_BASE[f.tier];
    const lordK = !!u.wild?.lord && !u.wild.rotKing;
    let c = base + (1 - u.hp / u.max) * 0.5 - (lv - 1) * 0.08
      + RARITY[sp.rarity ?? 0].contract + this.contractBonus + this.tempContract + (perk('bond') ? 0.15 : 0) + HERO.bind + this.koBind - (lordK ? 0.45 : u.wild?.lord ? 0.15 : 0);
    if (known && fav && (f.id === dishId(fav.id))) c += 0.25;
    if (known && f.berry && !BERRY_OK.includes(sp.id)) c *= 0.5;
    c = Math.max(0.01, Math.min(0.95, c));
    // 越試越難 (numbers AI): −10% per failed try in this fight, never below 5%
    // nest lords (AT): −20% per try, never below 3%
    if (u.fails) c = lordK ? Math.max(0.03, c - u.fails * 0.2) : Math.max(0.05, c - u.fails * 0.1);
    // classes: 契約共鳴 +10% (焰劍士), 森語安撫 +15%
    c = Math.min(0.95, c + (isCls('blade') ? 0.1 : 0) + ((u.calm ?? 0) > 0 ? 0.15 : 0));
    return c;
  }
  /** rare beasts need at least a campfire dish, legendary ones a recipe dish */
  private gate(u: Unit, f: Offer) {
    // 締約等級硬門檻 (numbers AE): berries up to Lv4, campfire dishes Lv8, recipe dishes Lv14
    if (u.wild?.lord && !u.wild.rotKing && f.tier < 2) return '巢主只接受食譜料理';
    const lv = u.c.level; if (lv > TIER_CAP[f.tier]) { const t = TIER_CAP.findIndex(c => lv <= c); return t < 0 ? '等級太高，目前沒有供品締約得了' : `等級太高，需要${TIER_NAME[t]}`; }
    const r = u.c.species.rarity ?? 0, need = r >= 3 ? 2 : r >= 2 ? 1 : 0; return f.tier >= need ? '' : `${RARITY[r].name}契獸至少要${TIER_NAME[need]}`;
  }
  /** C: the fight stops and a list of what you can feed it opens; the pick is judged at once (fail = the fight goes on) */
  private contract() {
    if (this.paused || this.hero.down > 0 || this.outcome) return;
    const foes = this.units.filter(u => u.side === 1 && u.alive).sort((a, b) => a.hp / a.max - b.hp / b.max);
    // a nest lord ready for it goes first (AT)
    const u = foes.find(f => f.wild?.lord && !f.wild.rotKing && !this.lordWhy(f) && f.hp / f.max <= this.bindAt(f)) ?? foes[0]; if (!u || !u.wild) return;
    if (u.wild.lord && !u.wild.rotKing) { const why = this.lordWhy(u); if (why) return this.toast(why, '#ffd27a'); }
    if (u.wild.trial) return this.toast('試煉裡的霧蝕獸和守護者不能締約', '#ffd27a');
    if (u.hp / u.max > this.bindAt(u)) return this.toast(`${u.c.name} 還太有精神，先打到血量 ${Math.round(this.bindAt(u) * 100)}% 以下`, '#ffd27a');
    const list = this.foods();
    if (!list.length) return this.toast('締約要餵牠吃的：身上沒有漿果或料理', '#ff8a7a');
    const known = likeKnown(u.c.species.id) || !!u.wild?.tut;
    this.paused = true; sfx('charge');
    const el = document.createElement('div'); el.className = 'offer-wrap';
    const sp = u.c.species, fav = favOf(sp.id);
    const card = (f: Offer, i: number) => {
      const no = this.gate(u, f), base = this.chance(u, f, false), loved = known && !!fav && f.id === dishId(fav.id);
      // liking not known yet: a range (berries: half for a beast that won't eat them … full; dishes: as is … +25% if it is the favourite)
      const lo = known ? this.chance(u, f) : f.berry ? Math.max(0.01, base * 0.5) : base, hi = known ? lo : f.berry ? base : Math.min(0.95, base + 0.25);
      const r = Math.round((lo + hi) / 2 * 100), txt = known || Math.round(lo * 100) === Math.round(hi * 100) ? `${Math.round(lo * 100)}%` : `${Math.round(lo * 100)}–${Math.round(hi * 100)}%`;
      return `<button class="ocard${no ? ' off' : ''}${loved ? ' fav' : ''}" data-i="${i}"><img class="oi" src="${iconURL(f.icon, 4)}" alt=""><i class="ocount">×${f.n}</i><b class="on">${f.name}</b><span class="otier">${TIER_NAME[f.tier]}</span>` +
        `<span class="orate ${no ? '' : r >= 60 ? 'hi' : r >= 30 ? 'mid' : 'lo'}">${no ? '—' : txt}</span>${no ? `<span class="owhy">${no}</span>` : ''}${loved ? `<img class="oheart" src="${iconURL('fav', 2)}" alt="">` : ''}</button>`;
    };
    el.innerHTML = `<div class="offer"><div class="ohd"><b>選擇供品</b><span class="otgt">${u.c.name} Lv${u.c.level} · ${RARITY[sp.rarity ?? 0].name}</span>${likeHTML(sp.id)}${u.fails ? `<em class="ofail">已失敗 ${u.fails} 次：−${u.fails * (u.wild?.lord && !u.wild.rotKing ? 20 : 10)}%</em>` : ''}<em class="opause">遊戲暫停</em></div>` +
      `<div class="ocards">${list.map(card).join('')}</div><div class="oft"><span><kbd>←</kbd><kbd>→</kbd>選擇</span><span><kbd>Enter</kbd>送出</span><span><kbd>Esc</kbd>不送</span></div></div>`;
    let sel = Math.max(0, list.findIndex(f => !this.gate(u, f)));
    const paint = () => el.querySelectorAll('.ocard').forEach((c, i) => c.classList.toggle('sel', i === sel));
    const done = (i: number) => {
      removeEventListener('keydown', key, true); el.remove(); this.paused = false;
      const f = list[i]; if (f && !this.gate(u, f) && u.alive && !this.outcome) this.resolveContract(u, f);
    };
    const pick = (i: number) => { if (list[i] && !this.gate(u, list[i])) done(i); };
    const key = (e: KeyboardEvent) => {
      if (e.code === 'F1') return;
      e.stopImmediatePropagation(); e.preventDefault(); if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyC') return done(-1);
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { sel = (sel + list.length - 1) % list.length; return paint(); }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { sel = (sel + 1) % list.length; return paint(); }
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF') return pick(sel);
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (m) pick(+m[1] - 1);
    };
    el.onclick = e => { const o = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null; if (o) pick(+o.dataset.i!); else if (e.target === el) done(-1); };
    paint(); addEventListener('keydown', key, true); document.body.appendChild(el);
  }
  private stopCasting(why?: string) {
    if (!this.casting) return;
    this.casting.line.removeFromParent(); this.casting.line.geometry.dispose(); (this.casting.line.material as THREE.Material).dispose();
    this.casting = null;
    if (why) { this.toast(why, '#ff8a7a'); sfx('interrupt'); }
  }
  private tickCasting(dt: number) {
    const c = this.casting; if (!c) return;
    if (!c.u.alive) return this.stopCasting();
    if (this.player.p.distanceTo(c.at) > 0.4) return this.stopCasting('走動打斷了締約（漿果沒有用掉）');
    c.t -= dt;
    const a = this.player.p, b = c.u.c.root.position, k = Math.min(1, 1 - c.t / c.T);
    const pos = c.line.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, a.x, a.y + 0.9, a.z); pos.setXYZ(1, a.x + (b.x - a.x) * k, a.y + 0.9 + (b.y + c.u.c.height * 0.5 - a.y - 0.9) * k, a.z + (b.z - a.z) * k); pos.needsUpdate = true;
    (c.line.material as THREE.LineBasicMaterial).opacity = 0.6 + Math.sin(c.t * 40) * 0.4;
    if (c.t <= 0) this.stopCasting(); // (the cast is gone: C now opens the feed list, judged at once)
  }
  private resolveContract(u: Unit, f: Offer) {
    const chance = this.chance(u, f), ok = Math.random() < chance, kept = !ok && perk('chant') && Math.random() < 0.35; // 惜物: a failed offering is sometimes kept
    if (!kept) f.spend();
    const sp = u.c.species.id, fav = favOf(sp), loved = !!fav && f.id === dishId(fav.id);
    if (loved) this.float(u, '牠眼睛一亮！', '#ffe46a', true);
    else if (f.berry && !BERRY_OK.includes(sp)) this.float(u, '牠聞了聞漿果，扭過頭去', '#c9bfae', true);
    this.beam(u);
    if (ok) {
      sfx('bindOk'); dexGot(sp);
      if (loved) revealLike(sp); else if (f.berry && BERRY_OK.includes(sp) && !fav) revealLike(sp);
      if (perk('mx_bindheal')) this.healHero(0.1);
      if (perk('mx_teamheal')) for (const o of this.units) if (o.side === 0 && o.alive) o.hp = Math.min(o.max, o.hp + o.max * 0.05);
      if (u.wild?.lord && !u.wild.rotKing) return this.lordChoice(u);
      if (this.party.length >= this.outMax() + this.stayMax()) return this.askRelease(u);
      this.bind(u);
    } else {
      sfx('bindFail');
      // 森語安撫: the first failure while soothed does not make it harder or angrier
      if ((u.calm ?? 0) > 0 && !u.calmUsed) { u.calmUsed = true; this.float(u, '森語：牠沒有生氣', '#a8f08a', true); this.toast(`${u.c.name} 掙脫了契約${kept ? '・供品留著' : ''}`, '#ff8a7a'); return; }
      // 越試越難: it gets angry, attack +15% per failure (up to +45%), and the next try is 10% harder
      const st = u.wild?.lord && !u.wild.rotKing ? 20 : 15; // nest lords (AT): +20% a try, up to +60%
      u.fails = (u.fails ?? 0) + 1; u.atk0 ??= u.atk; u.atk = u.atk0 * (1 + st / 100 * Math.min(3, u.fails));
      this.float(u, u.fails <= 3 ? `生氣了！攻擊 +${st * Math.min(3, u.fails)}%` : '氣炸了！', '#ff7a5a', true);
      if (st === 20 && u.fails >= 2) this.toast('巢主不會再給你機會了：這場不能再締約', '#ff8a7a');
      u.mana = Math.min(100, u.mana + 40); this.toast(`${u.c.name} 掙脫了契約${kept ? '・供品留著' : ''}`, '#ff8a7a');
    }
  }

  // ------------------------------------------------------------------ the contractor fights too
  /** AT: why this nest lord can't be contracted right now ('' = it can) */
  private lordWhy(u: Unit) {
    if (lordUsed(u.wild!.lord!)) return '這個巢穴已經用過締約機會';
    if (!u.phase2) return '巢主要進入第 2 階段（生命 50% 以下）才能締約';
    if ((u.lsh ?? 0) > 0) return '先打破巢主的屬性護盾才能締約';
    if ((u.fails ?? 0) >= 2) return '這場已經試了 2 次，不能再締約';
    return '';
  }
  /** Set by the camp: give one species core (AT 放牠回巢) — returns the item name, '' if the bag is full */
  onCore?: (sp: string) => string;
  /** AT: the lord is won over — keep it (crown, S, its seal built in) or send it home (a core of your choice; its own core as usual) */
  private lordChoice(u: Unit) {
    this.paused = true; const w = u.wild!, b = w.lord!, L = LORD_CHARM[b], name = ttl(w);
    const el = document.createElement('div'); el.className = 'menu release lordpick';
    el.innerHTML = `<h3>${name} 低下了頭</h3><p class="lline">「${LORD_LINE[b] ?? '……你贏了。要帶我走，還是讓我回去？'}」</p>` +
      `<div class="opt" data-c="0"><kbd>1</kbd><b>締結契約</b>　得到 ${name}：皇冠徽記、資質固定 S、天生帶「${L?.name ?? '巢主之印'}」效果（${L?.desc ?? ''}，不佔護符格）。不掉巢主之核。</div>` +
      `<div class="opt" data-c="1"><kbd>2</kbd><b>放牠回巢</b>　挑一隻你的契獸，得到那個物種的物種之核 ×1；${u.c.species.name}之核照常掉。</div>` +
      `<p class="relhint">兩個選擇都會用掉這個巢穴唯一一次締約機會</p>`;
    const t0 = performance.now();
    const go = (i: number) => {
      if (performance.now() - t0 < 600) return;
      removeEventListener('keydown', key, true); el.remove(); this.paused = false;
      if (!u.alive || this.outcome) return;
      if (i === 0) { u.keep = true; if (this.party.length >= this.outMax() + this.stayMax()) return this.askRelease(u); return this.bind(u); }
      this.lordHome(u);
    };
    const key = (e: KeyboardEvent) => { if (e.code === 'Digit1' || e.code === 'Digit2') { e.stopImmediatePropagation(); e.preventDefault(); go(+e.code.slice(5) - 1); } };
    el.onclick = e => { const o = (e.target as HTMLElement).closest('[data-c]') as HTMLElement | null; if (o) go(+o.dataset.c!); };
    addEventListener('keydown', key, true); document.body.appendChild(el);
  }
  /** 放牠回巢: the lord walks back to its nest; pick whose core you want */
  private lordHome(u: Unit) {
    const w = u.wild!, b = w.lord!; useLord(b);
    u.alive = false; u.bar.remove(); this.wild.release(w); u.wild = undefined; u.c.root.removeFromParent();
    const lines = this.onLord?.(w, 'release') ?? [];
    const seen = new Set<string>(), list = this.party.filter(m => !isPartner(m) && m.sp !== 'shino' && !seen.has(m.sp) && !!seen.add(m.sp));
    if (!list.length) { this.toast(`${ttl(w)} 回到了巢穴${lines.length ? '・' + lines.join('、') : ''}`, '#ffe7a0'); return; }
    this.paused = true;
    const el = document.createElement('div'); el.className = 'menu release lordpick';
    el.innerHTML = `<h3>${ttl(w)} 回巢前留下了一份謝禮</h3><p>選一個物種，得到牠的物種之核 ×1（進化用）</p>` +
      list.map((m, i) => `<div class="opt" data-c="${i}"><kbd>${i + 1}</kbd>${spById(m.sp).name}<small>　${m.nick ?? m.c.name} Lv${m.lv}</small></div>`).join('');
    const t0 = performance.now();
    const go = (i: number) => {
      if (performance.now() - t0 < 600 || !list[i]) return;
      removeEventListener('keydown', key, true); el.remove(); this.paused = false;
      const got = this.onCore?.(list[i].sp) ?? '';
      this.toast(got ? `得到 ${got}` : '背包滿了，物種之核沒拿到', got ? '#ffe7a0' : '#ff8a7a');
    };
    const key = (e: KeyboardEvent) => { const m = /^Digit([1-9])$/.exec(e.code); if (m) { e.stopImmediatePropagation(); e.preventDefault(); go(+m[1] - 1); } };
    el.onclick = e => { const o = (e.target as HTMLElement).closest('[data-c]') as HTMLElement | null; if (o) go(+o.dataset.c!); };
    addEventListener('keydown', key, true); document.body.appendChild(el);
  }
  /** Contract threshold: 40% health, 50% while held by 契約之光. */
  bindAt(u: Unit) { if (u.wild?.rotKing) return 0; return ((u.light ?? 0) > 0 ? 0.5 : perk('k_friend') ? 0.55 : 0.4) + ((u.mark ?? 0) > 0 ? 0.05 : 0); }
  /** 主角擊倒野生契獸: +5% contract chance for the rest of the fight (x_kobind) */
  private koBind = 0;
  private unbowed = false;
  /** experience the party earned today (家園守望) */
  dayXp = 0;
  private throwStone() {
    if (this.sling > 0 || this.hero.down > 0 || this.outcome) return;
    const p = this.player.p; let t: Unit | undefined, bd = 6;
    for (const u of this.units) if (u.side === 1 && u.alive) { const d = u.c.root.position.distanceTo(p); if (d < bd) { bd = d; t = u; } }
    if (!isCls('blade')) return this.shoot();
    if (!t) return this.toast('太遠了', '#ffd27a');
    // 焰劍斬: within 2 m it is a sword swing instead (hero attack x1.2; 焰劍旋斬 makes every 3rd one a 2.5 m sweep x1.5)
    if (perk('slash') && bd < 2 + t.c.height * 0.25) return this.swing(t);
    this.sling = 1.2; sfx('throw'); this.heroAct?.('throw');
    // the stone leaves the hand on the throw's 4th frame
    const tt = t; setTimeout(() => {
      if (!this.active || this.outcome || !tt.alive) return;
      const a = new THREE.Vector3(p.x, p.y + 1.2, p.z), m = this.mfx.make('none', a);
      // hero attack x0.5 = half the attack of an ordinary beast of the target's level
      this.stones.push({ m, to: tt, t: 0, a, raw: stoneAtk(tt.c.level) * HERO.atk });
    }, heroHit('throw') * 1000);
    HERO.gust = HERO.gust && false; // a stone spends nothing
  }
  /** 弓手 連射 / 法師 水彈 (heroClass.ts): ranged Z, any distance up to the class range */
  private shoot() {
    const cl = CLS(), p = this.player.p; let t: Unit | undefined, bd = cl.z.range;
    for (const u of this.units) if (u.side === 1 && u.alive) { const d = u.c.root.position.distanceTo(p) - u.c.height * 0.25; if (d < bd) { bd = d; t = u; } }
    if (!t) return this.toast('太遠了', '#ffd27a');
    this.sling = cl.z.cd; sfx('throw'); this.heroAct?.('throw');
    let mul = cl.z.mul * HERO.nextShot; if (HERO.nextShot > 1) this.floatAt(p, 1.9, '蓄勢！', '#c8f08a'); HERO.nextShot = 1;
    // 三連矢: every 3rd arrow is a fan of 3 at the nearest foes, ×0.8 each
    this.arrows++; let to = [t];
    if (perk('a_multi') && this.arrows % 3 === 0) { mul *= 0.8; to = [t, ...this.units.filter(u => u.side === 1 && u.alive && u !== t && u.c.root.position.distanceTo(p) < cl.z.range + 2).sort((a, b) => a.c.root.position.distanceTo(p) - b.c.root.position.distanceTo(p)).slice(0, 2)]; this.floatAt(p, 1.9, '三連矢', '#c8f08a'); }
    setTimeout(() => {
      if (!this.active || this.outcome) return;
      for (const tt of to) {
        if (!tt.alive) continue;
        const a = new THREE.Vector3(p.x, p.y + 1.2, p.z), m = this.mfx.make(cl.el, a), crit = perk('a_crit') && Math.random() < 0.25;
        const gust = HERO.gust; HERO.gust = false; // 疾風身法: the shot after a dodge crits ×2
        this.stones.push({ m, to: tt, t: 0, a, raw: stoneAtk(tt.c.level) * mul * HERO.atk * (crit ? 1.6 : 1) * (gust ? 2 : 1), bolt: cl.id === 'mage', crit: crit || gust, pierce: perk('a_pierce'), cls: true });
      }
    }, heroHit('throw') * 1000);
  }
  /** commands 1–3 of the 弓手 and 法師 in a day fight */
  private classCmd(id: CmdId, al: Unit[], fo: Unit[]) {
    const p = this.player.p, near = (r: number) => fo.filter(u => u.c.root.position.distanceTo(p) < r);
    if (id === 'hmark') {
      const t = near(14).sort((a, b) => a.c.root.position.distanceTo(p) - b.c.root.position.distanceTo(p))[0]; if (!t) return false;
      t.hmark = 8; this.float(t, '獵印', '#ff7a5a', true); this.ring(t.c.root.position, '#ff7a5a', 1.4); sfx('charge'); return true;
    }
    if (id === 'trap') {
      placeTrap(p.x, p.z);
      this.floatAt(p, 1.7, '藤蔓陷阱', '#8fe07a'); sfx('charge'); return true;
    }
    if (id === 'calm') {
      const ws = near(12).filter(u => u.wild && !u.wild.rotKing); if (!ws.length) { this.toast('12 公尺內沒有野生契獸', '#ffd27a'); return false; }
      for (const u of ws) { u.calm = perk('a_friend') ? 12 : 8; u.calmUsed = false; this.float(u, '森語', '#a8f08a', true); }
      this.ring(p, '#a8f08a', 4); sfx('charge'); return true;
    }
    if (id === 'bless') {
      const hs = al.filter(u => u.c.root.position.distanceTo(p) < 5); if (!hs.length) { this.toast('5 公尺內沒有契獸', '#ffd27a'); return false; }
      for (const u of hs) { const a = Math.round(u.max * (perk('m_spring') ? 0.3 : 0.2)); u.hp = Math.min(u.max, u.hp + a); if (u.member) u.member.hp = u.hp; this.float(u, `+${a}`, '#7cff8a', true); if (perk('m_bubble')) u.shield += this.hero.max * 0.15; }
      this.ring(p, '#7fd0ff', 5); sfx('charge'); return true;
    }
    if (id === 'vortex') {
      const cand = near(14); if (!cand.length) return false;
      const c = cand.map(u => ({ u, n: cand.filter(o => o.c.root.position.distanceTo(u.c.root.position) < 5).length })).sort((a, b) => b.n - a.n)[0].u.c.root.position;
      placeVortex(c.x, c.z); this.floatAt(c, 1.2, '漩渦', '#7fd0ff'); sfx('charge'); return true;
    }
    // mirror: the weakest foe held 3 s (lords 1 s); a contract during it comes with a heart
    const t = fo.sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; if (!t) return false;
    applyStun(t, 3, this.bigU(t)); t.mirror = 3; if (perk('m_bind')) t.bound = 6; this.float(t, '水鏡之約', '#9fdcff', true); this.beam(t); sfx('charge'); return true;
  }
  private swing(t: Unit) {
    this.sling = 0.9; this.swings++;
    const p = this.player.p, whirl = perk('whirl') && this.swings % 3 === 0;
    const hit = whirl ? this.units.filter(u => u.side === 1 && u.alive && u.c.root.position.distanceTo(p) < 2.5 + u.c.height * 0.25) : [t];
    sfx(whirl ? 'crit' : 'throw'); this.onSwing?.(whirl); this.heroAct?.(whirl ? 'whirl' : 'swing');
    setTimeout(() => { if (this.active && !this.outcome) this.swingHit(t, whirl, hit); }, heroHit(whirl ? 'whirl' : 'swing') * 1000);
  }
  /** the swing's hit frame */
  private swingHit(t: Unit, whirl: boolean, hit: Unit[]) {
    const p = this.player.p; void t;
    if (whirl) heroWhirl(p);
    if (whirl) this.banAt(p, 1.9, '焰劍旋斬', '#ff8a3a');
    const gust = HERO.gust; HERO.gust = false; // 疾風身法: the swing after a dodge crits x2
    if (gust) this.floatAt(p, 2.1, '疾風！', '#ffd23a', true);
    for (const u of hit) this.heroDamage(u, stoneAtk(u.c.level) * 2 * (whirl ? 1.5 : 1.2) * HERO.atk * (gust ? 2 : 1), gust ? '#ffd23a' : '#ffb070', 'slash', gust);
    if (hit.length) { if (perk('drain')) this.healHero(0.05); if (perk('n_heart')) this.healHero(0.01); if (perk('mx_mana')) for (const u of this.units) if (u.side === 0 && u.alive) u.mana = Math.min(100, u.mana + 5); }
  }
  /** A hit from the hero (stone, swing, counter). */
  heroDamage(t: Unit, raw: number, color = '#e8e0c8', how: 'stone' | 'slash' = 'stone', crit = false) {
    if (!t.alive) return;
    const dmg = Math.max(1, Math.round(raw * ((t.hmark ?? 0) > 0 ? 1.2 : 1) * ((t.bound ?? 0) > 0 ? 1.2 : 1) * ((t.thorn ?? 0) > 0 ? 1.15 : 1) * this.heroMul(t.hp / t.max) * (0.9 + Math.random() * 0.2) * defCut(t.c.level, t.def)));
    const body = (t.lsh ?? 0) > 0 ? this.lordShield(t, dmg, CLS().el as Element) : dmg;
    t.hp -= body; t.hit = crit ? 1.4 : 1; t.lagT = 0.5; t.c.flash(); sfx(crit ? 'crit' : 'hit');
    { // 打擊感: the hero's sword cut / sling stone, a push toward the target, crits get the radial blur
      const tp = t.c.root.position, pp = this.player.p, d = Math.hypot(tp.x - pp.x, tp.z - pp.z) || 1; this.tmpDir.set((tp.x - pp.x) / d, 0, (tp.z - pp.z) / d);
      const hp = tp.clone(); hp.y += t.c.height * 0.55;
      hitFx(how === 'slash' ? 'slash' : 'shot', hp, how === 'slash' ? '#ff9a4a' : '#e8d8b8', this.tmpDir, { crit, sp: 'hero', el: 'rock', ground: tp.y });
      this.freeze = Math.max(this.freeze, crit ? 0.14 : 0.07); this.shake = Math.max(this.shake, crit ? 0.4 : 0.14); this.kick.addScaledVector(this.tmpDir, crit ? 0.28 : 0.1);
      if (crit) critPost(hp);
    }
    if (body) this.float(t, `${dmg}`, crit ? '#ffd23a' : color, crit);
    if (t.side === 1 && t.alive && t.hp > 0 && !(t.aggro! > 0) && Math.random() < 0.3) { t.aggro = 4; this.float(t, '！', '#ff5a4a', true); } // 主角 v2: 30% turn on you
    if (t.charge > 0) { t.charge = 0; t.mana = 50; this.float(t, '打斷！', '#7cf0ff', true); sfx('interrupt'); this.shake = Math.max(this.shake, 0.2); shatter(t.c.root.position.clone().setY(t.c.root.position.y + t.c.height * 0.6)); }
    if (t.hp <= 0) {
      this.ko(t);
      if (perk('x_kopower')) for (const u of this.units) if (u.side === 0 && u.alive) u.mana = Math.min(100, u.mana + 15);
      if (perk('x_kobind') && t.wild) { this.koBind += 0.05; this.floatAt(this.player.p, 1.9, '締約 +5%', '#a8f08a'); }
    }
  }
  /** The hero's situational attack bonuses: 燃步, 號令期間 (x_rallyatk), 低血敵人 (x_execute). */
  heroMul(hpFrac: number) { return (HERO.stepT > 0 ? 1.2 : 1) * (this.rally > 0 && perk('x_rallyatk') ? 1.15 : 1) * (hpFrac < 0.4 && perk('x_execute') ? 1.25 : 1); }
  healHero(frac: number) {
    const h = this.hero; if (h.down > 0 || h.hp <= 0) return;
    const b = h.hp; h.hp = Math.min(h.max, h.hp + h.max * frac);
    if (Math.round(h.hp) > Math.round(b)) { this.floatAt(this.player.p, 1.7, `+${Math.round(h.hp - b)}`, '#8aff9a'); this.renderParty(); }
  }
  /** Commands 1–3 (emblem big nodes). Returns false when there is nothing to use it on. */
  /** Set by the camp: the same commands during the night raid (defense.ts). */
  nightCommand?: (id: CmdId) => boolean;
  command(id: CmdId) {
    if (!this.active) return this.nightCommand?.(id) ?? false;
    if (this.outcome || this.hero.down > 0) return false;
    const al = this.units.filter(u => u.side === 0 && u.alive), fo = this.units.filter(u => u.side === 1 && u.alive);
    if (id !== 'rally' && id !== 'guard' && id !== 'light') return this.classCmd(id, al, fo);
    if (id === 'rally') { if (!al.length) return false; this.rally = 8 + HERO.cmdPlus; for (const u of al) this.float(u, '號令！', '#ffd23a'); this.ring(this.player.p, '#ffd23a', 2); sfx('charge'); return true; }
    if (id === 'guard') {
      const u = al.sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; if (!u) return false;
      const sh = this.hero.max * (perk('n_wall') ? 0.4 : 0.3);
      u.shield += sh; this.float(u, `守護 +${Math.round(sh)}`, '#bfe6ff', true); if (perk('x_selfshield')) this.hero.shield += sh / 2; this.ring(u.c.root.position, '#bfe6ff', 1.4); sfx('charge'); return true;
    }
    const u = fo.sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; if (!u) return false;
    const st = applyStun(u, 3 + HERO.cmdPlus, this.bigU(u)); u.light = 3 + HERO.cmdPlus; this.float(u, st ? '契約之光・暈眩' : '契約之光', '#ffe7a0', true); this.beam(u); sfx('charge'); return true;
  }
  /** 主角 v2: dodged within 0.3 s of the blow — slow-mo 1 s, the whole team +10 energy (once per 5 s) */
  private perfectDodge() {
    this.hero.perfCd = 5; this.floatAt(this.player.p, 2.2, '完美閃躲！', '#9ff0ff', true); sfx('charge');
    if (this.active) { for (const u of this.units) if (u.side === 0 && u.alive) u.mana = Math.min(100, u.mana + 10); }
    else for (const m of this.party) { const n = m as { nmana?: number }; n.nmana = Math.min(100, (n.nmana ?? 0) + 10); }
    this.onPerfect?.();
  }
  /** 主角 v2 (數值核): a nest lord marks the ground under you every 10 s; 1.2 s later it lands for 25% of your health.
   *  Dodge out (or through it); a stun while it winds up cancels it. Returns true while the lord is winding up. */
  private lordSlam(u: Unit, dt: number) {
    if (!u.wild?.lord || !u.alive) return false;
    const h = this.hero, p = this.player.p, lp = u.c.root.position;
    // AT-2 big move: a stun while it winds up cancels it and the lord reels 1.5 s (past its stun immunity)
    if (u.ult) {
      const s = u.ult; s.t -= dt;
      if (u.stun > 0) { s.w.dispose(); u.ult = undefined; u.stun = Math.max(u.stun, 1.5); u.charge = 0; this.float(u, '打斷！', '#7cf0ff', true); sfx('interrupt'); this.shake = Math.max(this.shake, 0.3); return false; }
      s.w.set(1 - s.t / 2); if (Math.floor(s.t * 8) % 2 === 0) u.c.flash();
      if (s.t > 0) return true;
      s.w.release(); u.ult = undefined; this.ultHit(u); return false;
    }
    if (u.slams?.length || u.slamQ) {
      if (u.stun > 0) { for (const s of u.slams ?? []) s.w.dispose(); u.slams = []; u.slamQ = 0; this.float(u, '打斷！', '#7cf0ff', true); return false; }
      if (u.slamQ) { u.slamGap = (u.slamGap ?? 0) - dt; if (u.slamGap <= 0) { u.slamQ--; u.slamGap = 0.6; this.markSlam(); u.slams = this.slamBuf; } }
      for (const s of [...(u.slams ?? [])]) {
        s.t -= dt; s.w.set(1 - s.t / 1.2); if (s.t > 0) continue;
        s.w.release(); u.slams!.splice(u.slams!.indexOf(s), 1); const at = new THREE.Vector3(s.x, lp.y, s.z);
        this.ring(at, '#ff5a3a', 2.4); this.shake = Math.max(this.shake, 0.3); sfx('hit');
        if (Math.hypot(p.x - s.x, p.z - s.z) < 2.4) this.hurtHero(h.max * 0.25, at);
      }
      turnTo(u.c.root, Math.atan2(p.x - lp.x, p.z - lp.z), dt * 8);
      return !!(u.slams?.length || u.slamQ);
    }
    if (u.phase2 && !u.wild.rotKing) {
      u.ultCd = (u.ultCd ?? 10) - dt;
      if (u.ultCd <= 0 && u.stun <= 0 && u.charge <= 0) {
        u.ultCd = 20; const w = new Warn(this.scene, 9); w.g.position.set(lp.x, lp.y + 0.06, lp.z);
        u.ult = { w, t: 2 }; this.float(u, '！！大招蓄力：暈眩打斷', '#ff3a2a', true); this.toast(`${ttl(u.wild)} 在蓄力大招！用暈眩打斷牠`, '#ff6a5a'); sfx('charge'); return true;
      }
    }
    u.slamCd = (u.slamCd ?? 6) - dt;
    if (u.slamCd > 0 || u.stun > 0 || u.charge > 0 || h.hp <= 0 || h.down > 0 || lp.distanceTo(p) > 16) return false;
    // AT-2: phase 2 throws three, 0.6 s apart, each on where you stand then
    u.slamCd = 10; this.slamBuf = []; this.markSlam(); u.slams = this.slamBuf; if (u.phase2) { u.slamQ = 2; u.slamGap = 0.6; }
    this.float(u, '！大招', '#ff6a5a', true); sfx('charge'); return true;
  }
  private slamBuf: { w: Warn; t: number; x: number; z: number }[] = [];
  private markSlam() { const p = this.player.p, w = new Warn(this.scene, 2.4); w.g.position.set(p.x, p.y + 0.06, p.z); this.slamBuf.push({ w, t: 1.2, x: p.x, z: p.z }); }
  /** AT-2: the big move lands — everyone on your side (and you) loses half their max health */
  private ultHit(u: Unit) {
    const lp = u.c.root.position.clone(); this.ring(lp, '#ff3a2a', 9); this.shake = Math.max(this.shake, 0.7); sfx('crit');
    for (const o of this.units) if (o.side === 0 && o.alive) {
      const d = Math.round(o.max * 0.5); o.hp -= d; o.hit = 1; o.by = u; if (o.member) o.member.hp = Math.max(0, o.hp); this.float(o, `${d}`, '#ff5a3a', true);
      if (o.hp <= 0 && !o.undying) this.ko(o); else if (o.undying) o.hp = Math.max(1, o.hp);
    }
    const h = this.hero;
    if (h.hp > 0 && h.down <= 0) { const r = h.roll; h.roll = 0; h.inv = 0; this.hurtHero(h.max * 0.5 / Math.max(0.01, (1 - HERO.dr) * HERO.hurt), lp); h.roll = r; }
    this.show(`${ttl(u.wild!)} 的大招打中了全隊`, '下次在紅圈收起前用暈眩打斷牠');
  }
  /** AT-2: a lord's element shield takes the hit instead (its weakness ×2, what it resists ×0.5); broken = 2 s stun */
  private lordShield(t: Unit, dmg: number, el: Element) {
    const m = mult(el, t.el), hit = Math.max(1, Math.round(dmg * (m > 1 ? 2 : m < 1 ? 0.5 : 1)));
    t.lsh = Math.max(0, (t.lsh ?? 0) - hit); this.float(t, `盾 −${hit}`, m > 1 ? '#7cf0ff' : '#9fc4dc', m > 1);
    if (t.lsh <= 0) {
      t.stun = Math.max(t.stun, 2); t.charge = 0; this.float(t, '護盾破碎！', '#7cf0ff', true); sfx('interrupt'); this.shake = Math.max(this.shake, 0.4);
      shatter(t.c.root.position.clone().setY(t.c.root.position.y + t.c.height * 0.6)); this.toast('護盾破了！巢主暈眩 2 秒，現在可以締約', '#9fdcff');
    }
    return 0;
  }
  /** lords and bosses: short stuns, then immune for a while */
  private bigU(u: Unit) { return !!(u.boss || u.wild?.lord); }
  private tickStones(dt: number) {
    for (const s of [...this.stones]) {
      s.t += dt * 6; const b = s.to.c.root.position, k = Math.min(1, s.t);
      this.mfx.fly(s.m, new THREE.Vector3(s.a.x + (b.x - s.a.x) * k, s.a.y + (b.y + s.to.c.height * 0.5 - s.a.y) * k + Math.sin(k * Math.PI) * 0.5, s.a.z + (b.z - s.a.z) * k), dt);
      if (k < 1) continue;
      this.mfx.done(s.m); this.stones.splice(this.stones.indexOf(s), 1);
      this.heroDamage(s.to, s.raw, s.crit ? '#ffd23a' : undefined, 'stone', s.crit);
      if (s.bolt) s.to.wslow = 2;
      if (s.cls) { if (perk('n_heart')) this.healHero(0.01); if (perk('mx_mana')) for (const u of this.units) if (u.side === 0 && u.alive) u.mana = Math.min(100, u.mana + 5); }
      // 甘露: beasts within 4 m of the hit +2%
      if (s.bolt && perk('m_dew') && HERO.dewT <= 0 && (HERO.dewT = 3)) for (const o of this.units) if (o.side === 0 && o.alive && o.c.root.position.distanceTo(s.to.c.root.position) < 4) { o.hp = Math.min(o.max, o.hp + o.max * 0.02); if (o.member) o.member.hp = o.hp; }
      // 穿透箭: the next foe within 4 m behind takes 60%
      if (s.pierce) { const o = this.units.filter(u => u.side === 1 && u.alive && u !== s.to && u.c.root.position.distanceTo(s.to.c.root.position) < 4).sort((a, b) => a.c.root.position.distanceTo(s.to.c.root.position) - b.c.root.position.distanceTo(s.to.c.root.position))[0]; if (o) this.heroDamage(o, s.raw * 0.6, '#c8f08a'); }
      if (perk('n_ember')) s.to.burn = 3;
      if (perk('x_mark')) s.to.mark = 3;
    }
  }
  /** A foe hits you (day fights, and the night raid via the camp). */
  hurtHero(raw: number, from: THREE.Vector3, counter?: () => void) {
    const h = this.hero;
    if (h.down > 0 || h.hp <= 0) return;
    // rolling: untouchable (反擊: hit back x1.5)
    if (h.roll > 0 && h.rollAge <= 0.3 && h.perfCd <= 0) this.perfectDodge();
    if (h.roll > 0) { this.floatAt(this.player.p, 1.7, perk('counter') && counter ? '反擊！' : '閃過', '#bfe6ff'); if (perk('counter') && counter) counter(); return; }
    if (h.inv > 0) return;
    this.heroAct?.('hurt');
    let dmg = Math.max(1, Math.round(raw * (1 - HERO.dr) * HERO.hurt));
    h.inv = 0.8; h.calm = 0; this.onHeroHit?.();
    // 不動壁壘: 40% goes to the healthiest beast with you
    if (perk('k_bulwark')) {
      const mine = this.active ? this.units.filter(u => u.side === 0 && u.alive).map(u => ({ hp: u.hp, f: (n: number) => { u.hp = Math.max(1, u.hp - n); if (u.member) u.member.hp = u.hp; this.float(u, `-${n}`, '#ff8a7a'); } }))
        : this.party.filter(m => m.hp > 0 && !m.away && (!m.stay || m.post)).map(m => ({ hp: m.hp, f: (n: number) => { m.hp = Math.max(1, m.hp - n); } }));
      const b = mine.sort((x, y) => y.hp - x.hp)[0]; if (b) { const n = Math.round(dmg * 0.4); b.f(n); dmg -= n; }
    }
    if (h.shield > 0) { const a = Math.min(h.shield, dmg); h.shield -= a; dmg -= a; if (dmg <= 0) { this.floatAt(this.player.p, 1.7, '格擋', '#bfe6ff'); return; } }
    this.hero.hp = Math.max(0, this.hero.hp - dmg); sfx('hurt'); hurtPost();
    this.shake = Math.max(this.shake, 0.18);
    this.floatAt(this.player.p, 1.7, `-${dmg}`, '#ff6a5a');
    const p = this.player.p, dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz) || 1;
    if (!blocked(p.x + dx / d * 0.3, p.z + dz / d * 0.3, p.y)) { p.x += dx / d * 0.3; p.z += dz / d * 0.3; }
    if (this.casting) this.stopCasting('被打中，締約中斷了（漿果沒有用掉）');
    if (this.hero.hp <= 0) {
      if (this.active) { this.heroDown = true; this.finish('lose'); }
      else this.onHeroDown?.();
    }
    this.renderParty();
  }
  private heroDown = false;
  /** Set by the camp: what happens when you fall outside a fight (the night raid). */
  onHeroDown?: () => void;

  /** 霧蝕獸 that stayed after its fog cleared: contract it directly, no fight. */
  private adoptNear() {
    const p = this.player.p;
    const w = this.wild.list.find(o => o.tame && o.c.root.position.distanceTo(p) < 3); if (!w) return;
    if (this.party.length >= this.outMax() + this.stayMax()) return this.toast('小屋住滿了', '#ff8a7a');
    this.wild.release(w);
    const stay = this.party.filter(o => !o.stay).length >= this.outMax();
    w.c.root.rotation.z = 0;
    this.addMember({ sp: w.c.species.id, lv: w.c.level, xp: 0, seed: this.freeSeed(w.c.seed), apt: w.apt ?? aptitude(w.c.seed), shiny: w.c.shiny, hp: Math.round(statsOf(w.c.species, w.c.level).max * 0.6), stay, log: this.newLog(w.c.root.position) }, w.c.root.position, w.c);
    this.onFresh?.(this.party[this.party.length - 1]);
    sfx('bindOk'); this.ring(w.c.root.position, '#ffe7a0', 1.6);
    this.toast(`${w.c.name} 願意跟著你！${stay ? '先回營地留守' : '加入隊伍'}`, '#ffe7a0');
    this.renderParty(); this.save();
  }
  /** Leave a cleared 霧蝕獸 in the world as a calm beast you can contract (the 5% that stay). */
  leaveTame(c: Creature) { this.wild.adopt(c); }

  /** The contract took, but the den is full: pick one to set free, or give this one up. The fight waits. */
  private askRelease(u: Unit) {
    this.pendingU = u; this.paused = true;
    const list = this.party.filter(m => !m.away && !isPartner(m));
    this.relEl.className = 'menu release';
    // enough to choose by: element, rarity, aptitude grade, shiny, bond, charms, job — the newcomer the same way on top
    const chip = (t: string, c: string, fill = false) => `<span class="rc${fill ? ' f' : ''}" style="--c:${c}">${t}</span>`;
    const tags = (sp: Species, rar: number, apt: number, shiny: boolean) => chip(ELEMENT_INFO[sp.element].name, ELEMENT_INFO[sp.element].color) + chip(RARITY[rar].name, RARITY[rar].color, true) + `<span class="grade g${gradeOf(apt)}">${gradeOf(apt)}</span>` + roleTag(sp.id) + (shiny ? '<span class="rshiny">✦異色</span>' : '');
    const usp = u.c.species, uapt = u.wild?.apt ?? aptitude(u.c.seed);
    this.relEl.innerHTML = `<h3>契約成功，但小屋住滿了</h3><div class="rnew">新夥伴：<b>${u.c.name}</b> Lv${u.c.level} ${tags(usp, usp.rarity ?? 0, uapt, !!u.c.shiny)}</div><p>出營＋留守最多 ${this.outMax() + this.stayMax()} 隻。選一隻放生（留下 2 個牠的素材），或放棄 ${u.c.name}。</p>` +
      list.map((m, i) => {
        const h = hearts(m), ch = m.charms?.length ?? m.charm ?? 0;
        return `<div class="opt rrow" data-rel="${i}"><kbd>${i + 1}</kbd><span class="rn">放生 <b>${m.nick ?? m.c.name}</b> Lv${m.lv}</span>${tags(spById(m.sp), rarOf(m), m.apt ?? aptitude(m.seed), !!m.shiny)}<span class="rx">${h ? `<i class="rh">${'♥'.repeat(h)}</i>` : ''}${ch ? `護符 ${ch}` : ''}${m.rare ? ' ✧稀有護符' : ''}${m.job ? ' 工作中' : ''}${m.stay ? ' 留守' : ' 出營'}</span></div>`;
      }).join('') +
      `<div class="opt" data-rel="-1"><kbd>0</kbd>放棄這次締約（${u.c.name} 會繼續戰鬥）</div>`;
    const done = (i: number) => {
      removeEventListener('keydown', key, true); this.relEl.remove(); this.paused = false;
      const pu = this.pendingU; this.pendingU = null; if (!pu || !pu.alive) return;
      if (i < 0 || !list[i]) { pu.mana = 100; this.toast(`放棄了和 ${pu.c.name} 的契約`, '#c9bfae'); return; }
      this.toast(`${list[i].c.name} 回到了野外`, '#c9bfae'); this.release(list[i]); this.bind(pu);
    };
    // two steps so a quick click can't let a beast go: pick a row (highlighted), then confirm it; nothing counts for 0.8 s after it opens
    const t0 = performance.now(); let sel: number | null = null;
    const hint = document.createElement('p'); hint.className = 'relhint'; this.relEl.append(hint);
    const choose = (i: number) => {
      if (performance.now() - t0 < 800) return;
      if (i >= 0 && !list[i]) return;
      if (sel === i) return done(i);
      sel = i;
      this.relEl.querySelectorAll('[data-rel]').forEach(o => o.classList.toggle('sel', +(o as HTMLElement).dataset.rel! === i));
      hint.innerHTML = i < 0 ? `再按一次 <kbd>0</kbd>（或再點一次）確認放棄締約` : `確定要放生 <b>${list[i].nick ?? list[i].c.name}</b> 嗎？再按一次 <kbd>${i + 1}</kbd>（或再點一次）確認，按別的號碼改選`;
    };
    hint.textContent = '先選一隻，再按一次確認';
    const key = (e: KeyboardEvent) => { if (/^Digit[0-9]$/.test(e.code)) { e.stopImmediatePropagation(); const n = +e.code.slice(5); choose(n === 0 ? -1 : n - 1); } };
    this.relEl.onclick = e => { const o = (e.target as HTMLElement).closest('[data-rel]') as HTMLElement | null; if (o) choose(+o.dataset.rel!); };
    addEventListener('keydown', key, true); document.body.appendChild(this.relEl);
  }
  paused = false;

  private bind(u: Unit) {
    {
      u.alive = false; u.bar.remove();
      const w = u.wild, keep = !!(w?.lord && !w.rotKing && u.keep), apt = keep ? 1.1 : w?.apt ?? aptitude(u.c.seed);
      if (keep) { useLord(w!.lord!); u.c.root.removeFromParent(); } // AT: joins in its normal look (a fresh body), crown on its portrait
      if (w) this.wild.release(w); u.wild = undefined; u.c.root.scale.setScalar(u.base); u.c.root.rotation.z = 0;
      // a full party sends the newcomer home to the den
      const stay = this.party.filter(o => !o.stay).length >= this.outMax();
      const m = this.addMember({ sp: u.c.species.id, lv: u.c.level, xp: 0, seed: this.freeSeed(u.c.seed), apt, shiny: u.c.shiny, hp: Math.round(u.max * (perk('x_fullhp') ? 1 : 0.5)), stay, log: this.newLog(u.c.root.position, w?.lord), ...(keep ? { nick: lordTitle(w!.lord!), lordFx: w!.lord! } : {}) }, u.c.root.position, keep ? undefined : u.c);
      if ((u.mirror ?? 0) > 0 && m) { m.bond = Math.max(m.bond ?? 0, heartCost(m.sp)); this.toast(`水鏡之約：${m.nick ?? u.c.name} 一入隊就有 1 顆羈絆心`, '#9fdcff'); }
      this.fresh.push(m);
      if (w?.lord) this.onLord?.(w, 'contract');
      if (!stay) this.units.push(this.unit(m.c, 0, m.hp, { member: m }));
      if (stay) this.toast(`${u.c.name} 先回營地留守`, '#ffe7a0'); this.tamedNow = { sp: u.c.species.id, name: u.c.name };
      this.renderParty(); this.save();
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, time: number, playerMoving: boolean) {
    this.shake = Math.max(0, this.shake - dt * 2.5); this.kick.multiplyScalar(Math.exp(-10 * dt));
    fxUpdate(dt, this.freeze > 0 ? dt * 0.03 : this.slowT > 0 ? dt * 0.3 : dt);
    if (this.slowT > 0 && !this.freeze) { this.slowT -= dt; dt *= 0.3; } // 擊倒慢動作
    this.mfx.update(dt); this.lordHud(); tickWarns(dt);
    if (this.paused) return;
    if (this.active && !this.outcome && this.onHint) {
      if ((this.foeLow() ?? 1) < 0.4) this.onHint('tame');
      if (perk('rally') || perk('guard') || perk('light')) this.onHint('cmd');
      if (perk('slash')) this.onHint('slash');
    }
    if (this.freeze > 0) { this.freeze -= dt; this.tickFx(dt); return; } // hit-stop
    // a skill winding up slows the whole fight a little
    if (this.active && this.units.some(u => u.alive && u.charge > 0)) dt *= 0.6;
    this.cool -= dt; this.sling -= dt; this.rally -= dt;
    { const h = this.hero; h.inv -= dt; h.roll -= dt; h.calm += dt; h.rollAge += dt; h.perfCd -= dt; }
    const p = this.player.p;
    if (this.hero.down > 0) {
      this.hero.down -= dt; p.set(CAMP.x + 1.6, 0, CAMP.z + 1.2); // on the camp ground (keeping the height you fell at left you stuck under a ledge until you jumped)
      if (this.hero.down <= 0) { this.hero.hp = Math.round(this.hero.max * 0.5); this.toast('你在營火旁醒來了', '#ffe7a0'); this.renderParty(); }
    }
    // knocked out: a big countdown in the middle of the screen (the hero lies by the fire until it ends, worldView)
    if (this.hero.down > 0) {
      if (!this.downEl.isConnected) document.body.appendChild(this.downEl);
      const html = `你倒下了<b>${Math.ceil(this.hero.down)}</b><small>秒後在營火旁醒來</small>`;
      if (this.downEl.innerHTML !== html) this.downEl.innerHTML = html;
    } else if (this.downEl.isConnected) this.downEl.remove();
    if (!this.active) {
      this.follow(dt, time, playerMoving);
      // tougher regions: creatures come at you
      if (this.cool < 0) {
        const w = this.nearestWild(3.2);
        if (w && (w.raid || !this.tutCalm?.()) && (w.raid || !this.safeAt?.(p.x, p.z)) && (w.raid || w.c.species.gait === 'stomp' || zoneAt(w.c.root.position.x, w.c.root.position.z).tier >= 2)) this.challenge(w);
      }
      const near = this.tutCalm?.() ? null : this.nearestWild(6), tame = this.wild.list.find(o => o.tame && o.c.root.position.distanceTo(p) < 3);
      this.hint.style.display = near || tame ? '' : 'none'; this.cTag.style.display = 'none';
      if (tame) this.hint.innerHTML = `<kbd>C</kbd> 締約 ${tame.c.name} Lv${tame.c.level}（霧散後留下來的，不用打）`;
      else if (near) this.hint.innerHTML = `<kbd>G</kbd> 挑戰 ${near.c.name} Lv${near.c.level}`;
      // camp heals, the field slowly regenerates
      const atCamp = Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 12;
      let changed = false;
      for (const m of this.party) {
        const max = memberStats(m).max, before = m.hp;
        m.hp = Math.min(max, m.hp + dt * (atCamp && !this.posting ? max * CAMP_HEAL : this.posting ? (m.hp > 0 && this.isNight?.() && this.nightLit?.(m.c.root.position.x, m.c.root.position.z) ? max * 0.005 : 0) : m.hp > 0 && !this.noRegen ? max * 0.01 : 0)); // 12/17: at night, in the fire's light 0.5%/s
        if (Math.round(m.hp) !== Math.round(before)) changed = true;
        m.c.root.rotation.z = m.hp > 0 || m.c.hasAct('down') ? 0 : 1.4;
      }
      const hb = this.hero.hp;
      // field: 2% a second once 5 s pass without being hit
      if (this.hero.down <= 0) this.hero.hp = Math.min(this.hero.max, this.hero.hp + dt * (atCamp && !this.posting ? this.hero.max * 0.02 : this.posting ? 0 : this.hero.calm >= 5 ? this.hero.max * 0.02 : 0));
      if (Math.round(hb) !== Math.round(this.hero.hp)) changed = true;
      if (changed) this.renderParty();
    } else this.fight(dt, time);
    this.tickFx(dt);
  }

  private follow(dt: number, time: number, moving: boolean) {
    const p = this.player.p, prev = this.lastPos ?? p.clone();
    const mv = new THREE.Vector3(p.x - prev.x, 0, p.z - prev.z);
    if (mv.lengthSq() > 1e-5) this.lastDir.lerp(mv.normalize(), Math.min(1, dt * 4)).normalize();
    this.lastPos = p.clone();
    const back = this.lastDir, side = new THREE.Vector3(back.z, 0, -back.x);
    let slot = 0;
    this.party.forEach(m => {
      const g = m.c.root.position, post = this.posting ? m.post : undefined;
      if (m.roam && this.posting) { if (!m.post) slot++; return; } // the night defence moves it
      if (post) {
        // guarding: hop onto the post, face outward
        if (Math.hypot(post.x - g.x, post.z - g.z) > 0.3) g.set(post.x, post.y, post.z);
        m.c.lift = post.y; turnTo(m.c.root, Math.atan2(post.x - CAMP.x, post.z - CAMP.z), dt * 4);
        m.c.update(dt, time, 0); return;
      }
      m.c.lift = 0;
      if (m.walking) { m.c.update(dt, time, 2); return; }
      if (m.away) {
        // working a beacon: stay by it
        const bx = m.away.x + 0.9, bz = m.away.z + 0.4;
        if (Math.hypot(bx - g.x, bz - g.z) > 0.3) g.set(bx, 0, bz);
        m.c.update(dt, time, 0); return;
      }
      if (m.stay && !m.joined) {
        // staying at camp: wait by the beast den
        const i = this.party.filter(o => o.stay).indexOf(m), hx = this.home.x + (i % 3) * 1.3 - 1.3, hz = this.home.z + Math.floor(i / 3) * 1.3;
        if (Math.hypot(hx - g.x, hz - g.z) > 0.3) g.set(hx, 0, hz);
        m.c.update(dt, time, 0); return;
      }
      const [sx, sz] = SLOTS[slot++ % SLOTS.length];
      const tx = p.x + side.x * sx - back.x * sz, tz = p.z + side.z * sx - back.z * sz;
      const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz);
      let speed = 0;
      if (d > 14) { g.set(tx, 0, tz); }
      else if (d > 0.35 && m.hp > 0) {
        const v = Math.min(d, dt * Math.min(6.5, 1.2 + d * 1.6)); speed = v / dt / 2.2;
        const nx = g.x + dx / d * v, nz = g.z + dz / d * v;
        if (!blocked(nx, g.z, 0, 0.25)) g.x = nx; if (!blocked(g.x, nz, 0, 0.25)) g.z = nz;
        turnTo(m.c.root, Math.atan2(dx, dz), dt * 8);
      } else if (m.hp > 0 && !moving) turnTo(m.c.root, Math.atan2(back.x, back.z), dt * 2);
      m.speed += (speed - m.speed) * Math.min(1, dt * 6);
      m.c.update(dt, time, m.speed);
    });
  }
  private lastPos?: THREE.Vector3;

  private fight(dt: number, time: number) {
    const p = this.player.p;
    // keep the player inside the ring
    const off = new THREE.Vector3(p.x - this.center.x, 0, p.z - this.center.z);
    if (off.length() > this.R - 0.3) { off.setLength(this.R - 0.3); p.x = this.center.x + off.x; p.z = this.center.z + off.z; }
    this.arena.scale.set(this.R, 0.7 + Math.sin(time * 3) * 0.05, this.R);
    (this.arena.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(time * 4) * 0.15;
    this.hint.style.display = '';
    const foes = this.units.filter(u => u.side === 1 && u.alive);
    // only beasts you could really contract get the cue (no trial foes, night raiders, fog beasts, 腐傘之王),
    // and not before the tutorial's contract step
    const cueOk = this.tameCue?.() ?? true;
    const low = foes.find(u => u.hp / u.max <= this.bindAt(u) && !!u.wild && !u.wild.trial && !u.wild.raid && !u.wild.shadow && !u.wild.rotKing && !u.c.fogged);
    this.hint.innerHTML = this.casting ? `締約施法中…（別走動、別被打中）`
      : `<kbd>Z</kbd> ${!isCls('blade') ? CLS().z.name : perk('slash') ? '投石／近身揮劍' : '投石'}${this.sling > 0 ? '…' : ''} &nbsp; <kbd>C</kbd> 締約${low ? `（${low.c.name} 可以締約了）` : '（把對手打到 40% 以下）'} · 漿果 ${this.explore.inv.berry} &nbsp; <kbd>X</kbd> 撤退`;
    // can be contracted now: a pulsing 「C 締約」 tag over its head, and the first time a big cue in the middle
    if (low && cueOk && !this.casting && this.cam) {
      const v = low.c.root.position.clone(); v.y += low.c.height + 0.95; v.project(this.cam);
      this.cTag.style.display = ''; this.cTag.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`; this.cTag.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
      if (!this.cTag.isConnected) this.layer.appendChild(this.cTag);
      if (!low.tameCue && !cueShown()) { low.tameCue = true; cueShown(true); const el = Object.assign(document.createElement('div'), { className: 'tamepop' }); el.innerHTML = `<b><kbd>C</kbd> 締約！</b><span>${low.c.name} 體力低於 40%，現在可以締約（要 1 個漿果）</span>`; document.body.appendChild(el); setTimeout(() => el.remove(), 2600); }
    } else this.cTag.style.display = 'none';
    this.dodgeBag(dt); this.fillBench();
    if (this.spikeNear?.(this.center.x, this.center.z)) for (const u of this.units) if (u.side === 0 && u.alive && u.el === 'light') u.hp = Math.min(u.max, u.hp + u.max * 0.01 * dt);
    this.tickCasting(dt); this.tickStones(dt);

    for (const u of [...this.units]) {
      const g = u.c.root;
      if (u.temp != null && u.alive && !this.outcome && this.tickTemp(u, dt)) continue;
      if (!u.alive && u.side === 1 && !u.wild) continue; // contracted: it fights for you now
      if (!u.alive) {
        u.dead += dt; g.rotation.z = u.c.hasAct('down') ? 0 : Math.min(1.4, u.dead * 5);
        if (u.side === 1 && u.fled) {
          // a cleared 霧蝕獸 runs off
          g.rotation.z = 0; const gp = g.position, ox = gp.x - this.center.x, oz = gp.z - this.center.z, ol = Math.hypot(ox, oz) || 1;
          turnTo(g, Math.atan2(ox, oz), dt * 8); gp.x += ox / ol * dt * 3.5; gp.z += oz / ol * dt * 3.5;
          g.scale.setScalar(u.base * Math.max(0.01, 1 - Math.max(0, u.dead - 1.2) * 1.5)); u.c.update(dt, time, 1.4); continue;
        }
        if (u.side === 1) g.scale.setScalar(u.base * Math.max(0.01, 1 - Math.max(0, u.dead - 0.8) * 2));
        u.c.update(dt, time, 0); continue;
      }
      if (this.outcome) { g.scale.setScalar(u.base); u.c.update(dt, time, 0); this.place(u); continue; }
      u.slow -= dt; u.stun -= dt; if (u.stunImm) u.stunImm -= dt; if (u.aggro) u.aggro -= dt; if (u.hmark) u.hmark -= dt; if (u.calm) u.calm -= dt; if (u.mirror) u.mirror -= dt; if (u.wslow) u.wslow -= dt; if (u.bound) u.bound -= dt; if (u.thorn) u.thorn -= dt; u.guard -= dt; u.weak -= dt; if (u.light) u.light -= dt; if (u.mark) u.mark -= dt;
      // 殘火: a stone leaves it burning (3 s, a fifth of the hero's stone a second)
      if (u.burn && u.burn > 0) { u.burn -= dt; u.hp -= stoneAtk(u.c.level) * HERO.atk * 0.2 * dt; if (u.hp <= 0) { this.ko(u); continue; } }
      if (u.regen > 0) { u.regen -= dt; u.hp = Math.min(u.max, u.hp + u.max * 0.02 * dt); }
      // 苔丘之印: 0.5% a second, at most 25% a fight
      if (u.cm?.regen && (u.regenUsed ?? 0) < 0.25 && u.hp < u.max) { const a = Math.min(u.cm.regen * dt, 0.25 - (u.regenUsed ?? 0)); u.regenUsed = (u.regenUsed ?? 0) + a; u.hp = Math.min(u.max, u.hp + u.max * a); }
      // winding up a skill: stand still and glow, then cast
      if (u.side === 1) { if (u.charge > 0) (u.warn ??= new Warn(u.c.root, 1.4 + Math.min(u.c.height, 3) * 0.3)).set(1 - u.charge / 0.6); else u.warn?.hide(); }
      if (u.alive) stunFx(u, u.c.root, u.c.height, time);
      if (u.side === 1 && this.lordSlam(u, dt)) { u.c.update(dt, time, 0); this.place(u); if (this.outcome) break; continue; }
      if (u.charge > 0) {
        u.charge -= dt; u.c.flash(0.5);
        if (u.charge <= 0) { u.charge = 0; u.mana = 0; const t = u.target?.alive ? u.target : this.pick(u); if (t) { const dl = u.c.act('skill'); if (dl > 0) setTimeout(() => { if (this.active && u.alive && !this.outcome) this.cast(u, t.alive ? t : this.pick(u) ?? t); }, dl * 1000); else this.cast(u, t); } }
        u.c.update(dt, time, 0); this.place(u); continue;
      }
      if (u.runIn) {
        // a bench beast on its way from the fire: 3.4 m/s, no attacking until it reaches the hero
        const gp = g.position, dx = p.x - gp.x, dz = p.z - gp.z, d = Math.hypot(dx, dz);
        if (d > 1.8) { const v = Math.min(d - 1.7, dt * 3.4); gp.x += dx / d * v; gp.z += dz / d * v; turnTo(g, Math.atan2(dx, dz), dt * 8); u.c.update(dt, time, 1.5); }
        else u.runIn = false;
        this.place(u); continue;
      }
      if (u.side === 1) {
        if (springTrap(g.position.x, g.position.z)) { if (applyStun(u, trapStun(), this.bigU(u))) this.float(u, '藤蔓纏住', '#8fe07a', true); if (perk('a_thorn')) for (const o of this.units) if (o.side === 1 && o.alive && o.c.root.position.distanceTo(g.position) < 3) { o.thorn = 5; this.float(o, '荊棘', '#8fe07a'); } }
        if (inVortex(g.position, this.bigU(u), dt)) u.slow = Math.max(u.slow, 0.2);
        if (puddleAt(g.position.x, g.position.z)) u.slow = Math.max(u.slow, 0.2);
      }
      const sk = (u.slow > 0 ? 0.7 : 1) * ((u.wslow ?? 0) > 0 ? boltSlow() : 1) * (inShallow(g.position.x, g.position.z) ? WADE_SLOW : 1);
      // foes go for the beasts, but hit you when you come within 2 m
      // foes go for the beasts; they hit you only when you are within 2 m and nothing of yours is closer
      const hd = g.position.distanceTo(p);
      const chase = u.side === 1 && (u.aggro ?? 0) > 0 && u.stun <= 0 && this.hero.hp > 0 && this.hero.down <= 0;
      if (chase && hd >= 2) { // 主角 v2: hit by you, it comes for you for 4 s
        const gp = g.position, dx = p.x - gp.x, dz = p.z - gp.z; turnTo(g, Math.atan2(dx, dz), dt * 8);
        const v = Math.min(hd - 1.6, dt * u.move * sk); gp.x += dx / hd * v; gp.z += dz / hd * v; u.c.update(dt, time, u.move / 2.2); this.place(u); continue;
      }
      if (u.side === 1 && u.stun <= 0 && this.hero.hp > 0 && hd < 2 && (chase || !this.units.some(o => o.side === 0 && o.alive && o.c.root.position.distanceTo(g.position) < hd))) {
        turnTo(g, Math.atan2(p.x - g.position.x, p.z - g.position.z), dt * 8);
        u.cd -= dt * sk;
        if (u.cd <= 0) { u.cd = 1 / u.rate; u.lunge = 1; this.hurtHero(u.atk * (0.9 + Math.random() * 0.2) * (u.weak > 0 ? u.weakMul ?? 0.65 : 1) * ((u.calm ?? 0) > 0 ? 0.7 : 1), g.position, () => this.heroDamage(u, stoneAtk(u.c.level) * 3 * HERO.atk, '#bfe6ff')); }
        u.speed += (0 - u.speed) * Math.min(1, dt * 8); u.lunge = Math.max(0, u.lunge - dt * 4); u.hit = Math.max(0, u.hit - dt * 3.2);
        squash(g, u.base, u.hit); u.c.update(dt, time, u.speed); this.place(u);
        if (this.outcome) break;
        continue;
      }
      if (!u.target?.alive) u.target = this.pick(u);
      const t = u.stun > 0 ? undefined : u.target;
      let speed = 0;
      if (t) {
        const tp = t.c.root.position, gp = g.position, dx = tp.x - gp.x, dz = tp.z - gp.z, d = Math.hypot(dx, dz);
        turnTo(g, Math.atan2(dx, dz), dt * 8);
        const reach = u.range + 0.25 * (u.c.height + t.c.height);
        if (d > reach) {
          const v = Math.min(d - reach + 0.05, dt * u.move * sk); gp.x += dx / d * v; gp.z += dz / d * v; speed = u.move / 2.2;
        } else {
          u.cd -= dt * sk * (u.side === 0 && this.rally > 0 ? 1.3 : 1);
          if (u.cd <= 0) { u.cd = 1 / u.rate; this.attack(u, t); }
        }
        // don't stack on top of each other
        for (const o of this.units) if (o !== u && o.alive) {
          const ox = gp.x - o.c.root.position.x, oz = gp.z - o.c.root.position.z, od = Math.hypot(ox, oz);
          if (od < 0.7 && od > 1e-4) { gp.x += ox / od * (0.7 - od) * 0.5; gp.z += oz / od * (0.7 - od) * 0.5; }
        }
        const c = new THREE.Vector3(gp.x - this.center.x, 0, gp.z - this.center.z);
        if (c.length() > this.R - 0.5) { c.setLength(this.R - 0.5); gp.x = this.center.x + c.x; gp.z = this.center.z + c.z; }
      }
      u.speed += (speed - u.speed) * Math.min(1, dt * 8);
      u.lunge = Math.max(0, u.lunge - dt * 4); u.hit = Math.max(0, u.hit - dt * 3.2);
      squash(g, u.base, u.hit);
      u.c.update(dt, time, u.speed);
      this.place(u);
    }
    // projectiles
    for (const s of [...this.shots]) {
      s.t += dt * 7 / Math.max(1, s.m.obj.position.distanceTo(s.to.c.root.position) + 0.5) * 1.5;
      const a = s.from.c.root.position, b = s.to.c.root.position, k = Math.min(1, s.t);
      this.mfx.fly(s.m, new THREE.Vector3(a.x + (b.x - a.x) * k, (a.y + s.from.c.height * 0.5) * (1 - k) + (b.y + s.to.c.height * 0.5) * k + Math.sin(k * Math.PI) * 0.6, a.z + (b.z - a.z) * k), dt);
      if (k >= 1) { this.mfx.done(s.m); this.shots.splice(this.shots.indexOf(s), 1); if (s.to.alive) this.damage(s.from, s.to, s.dmg); }
    }
    // end of battle
    if (!this.outcome) {
      if (!this.units.some(u => u.side === 1 && u.alive)) this.finish('win');
      else if (!this.units.some(u => u.side === 0 && u.alive && !u.undying)) this.finish('lose');
    } else if ((this.endT -= dt) < 0) this.cleanup();
  }

  private place(u: Unit) {
    const v = u.c.root.position.clone(); v.y += u.c.height + 0.35; v.project(this.cam!);
    u.bar.style.display = v.z < 1 && u.alive ? '' : 'none';
    u.bar.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    (u.bar.querySelector('.hp i') as HTMLElement).style.width = `${Math.max(0, u.hp / u.max) * 100}%`;
    // white trailing health: waits 0.5 s after a hit, then catches up
    u.lagT -= 1 / 60; if (u.lagT <= 0) u.lag = Math.max(u.hp, u.lag - u.max * 0.02); if (u.lag < u.hp) u.lag = u.hp;
    (u.bar.querySelector('.hp s') as HTMLElement).style.width = `${Math.max(0, u.lag / u.max) * 100}%`;
    (u.bar.querySelector('.mp i') as HTMLElement).style.width = `${Math.min(100, u.mana)}%`;
    u.bar.classList.toggle('full', u.mana >= 100 || u.charge > 0);
    // 可締約: a wild beast at ≤40% with a berry in the bag and room in the den gets a breathing gold ring
    const can = u.side === 1 && u.alive && !!u.wild && u.hp / u.max <= this.bindAt(u) && (this.explore.inv.berry >= 1 || (this.useHoney?.(true) ?? false)) && this.party.length < this.outMax() + this.stayMax();
    u.bar.classList.toggle('can', can); if (can) u.bar.dataset.can = gradeOf(u.wild!.apt ?? aptitude(u.c.seed));
    if (can && !u.cring) {
      u.cring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd25a').multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.scene.add(u.cring);
    }
    if (u.cring) {
      u.cring.visible = can;
      // art spec: flat ellipse ×1.4 the beast's width, opacity 0.35↔0.9 and size 1.0↔1.08 over 1.6 s
      if (can) { const p = u.c.root.position, w = (performance.now() / 1600 * Math.PI * 2), k = 0.5 - Math.cos(w) * 0.5, r = Math.max(0.5, u.c.height * 0.75) * 1.4 / 1.44; u.cring.position.set(p.x, p.y + 0.06, p.z); u.cring.scale.set(r * (1 + k * 0.08), 1, r * 0.8 * (1 + k * 0.08)); (u.cring.material as THREE.MeshBasicMaterial).opacity = 0.35 + k * 0.55; }
    }
  }
  cam?: THREE.Camera;
  /** Where the camera should look during a fight (the middle of the ring). */
  get focus() { return this.active ? this.center : null; }

  private pick(u: Unit) {
    const foes = this.units.filter(o => o.side !== u.side && o.alive && !o.runIn);
    let best: Unit | undefined, bs = 1e9;
    for (const o of foes) {
      const d = o.c.root.position.distanceTo(u.c.root.position) - (mult(u.el, o.el) > 1 ? 2 : 0);
      if (d < bs) { bs = d; best = o; }
    }
    return best;
  }

  private attack(u: Unit, t: Unit) {
    if (u.mana >= 100) {
      // wind-up: foes 0.6 s with a "!" (a stone cancels it), allies 0.3 s with the skill name
      u.charge = u.side ? 0.6 : 0.3; u.target = t; if (u.side) this.onFoeCharge?.();
      this.skillBan(u, u.side ? `！${u.skill}` : u.skill, ELEMENT_INFO[u.el].color);
      windup(u.c.root.position.clone(), u.c.height, u.c.fogged ? '#8a7aff' : ELEMENT_INFO[u.el].color, u.charge + 0.5, () => u.alive && (u.charge > 0 || u.mana === 0) && this.active, !!u.side); sfx('charge');
      return;
    }
    u.mana += 25 * (u.cm?.energy ?? 1) * (u.side === 0 && u.el === 'water' && perk('m_surge') ? 1.2 : 1); // 潮湧
    let dmg = u.atk * (u.weak > 0 ? u.weakMul ?? 0.65 : 1) * (0.9 + Math.random() * 0.2);
    if (KIND[u.c.species.id] === 'kiln' && !u.boss) { dmg *= 1 + Math.min(0.3, (u.heat ?? 0) * 0.05); u.heat = (u.heat ?? 0) + 1; } // 越打越熱
    if (u.range > 2) {
      const m = this.mfx.make(u.el, u.c.root.position.clone().setY(u.c.root.position.y + u.c.height * 0.5));
      this.shots.push({ m, from: u, to: t, t: 0, dmg, skill: false });
    } else {
      // drawn action art: swing now, the blow lands on its hit frame
      const dl = u.c.act('attack');
      if (dl > 0) setTimeout(() => { if (this.active && u.alive && t.alive && !this.outcome) this.damage(u, t, dmg); }, dl * 1000);
      else { u.lunge = 1; this.damage(u, t, dmg); }
    }
  }

  private healMul = 1;
  private cast(u: Unit, t: Unit) {
    this.healMul = u.cm?.skill ?? 1; // 共鳴: skill healing too
    try { this.castInner(u, t); } finally { this.healMul = 1; }
  }
  private castInner(u: Unit, t: Unit) {
    const col = ELEMENT_INFO[u.el].color, allies = this.units.filter(o => o.side === u.side && o.alive);
    const foes = this.units.filter(o => o.side !== u.side && o.alive), at = (o: Unit) => o.c.root.position;
    sfx('skill');
    const kind = u.boss ? 'boss' : u.c.species.id === 'shino' && ((u.member?.form ?? 0) >= 1 || u.temp != null) ? 'hermit' : KIND[u.c.species.id] ?? 'burst';
    {
      const weak = kind === 'blink' ? [...foes].sort((x, y) => x.hp / x.max - y.hp / y.max)[0] ?? t : t;
      const ug = at(u), tg = at(weak), near = (c: THREE.Vector3, r: number) => foes.filter(o => at(o).distanceTo(c) < r);
      const hitU = kind === 'chain' || kind === 'cloudchain' ? [...foes].sort((x, y) => at(x).distanceTo(tg) - at(y).distanceTo(tg)).slice(0, 3)
        : kind === 'roar' ? near(ug, 2.6) : kind === 'shell' ? near(ug, 3) : kind === 'dust' ? near(tg, 2.4) : kind === 'boss' ? foes : [weak];
      const al = kind === 'heal' || kind === 'vine' ? [...allies].sort((x, y) => x.hp / x.max - y.hp / y.max)[0] : undefined;
      const hm = (o: Unit) => ({ g: at(o).clone(), h: o.c.height });
      this.quiet = skillFx({ sp: u.boss ? 'boss' : kind === 'hermit' ? 'mossdeer' : kind === 'sporesleep' ? 'mushkin' : u.c.species.id, col, foe: !!u.side, ug: ug.clone(), um: ug.clone().setY(ug.y + u.c.height * 0.5), tg: tg.clone(), tm: tg.clone().setY(tg.y + weak.c.height * 0.55), th: weak.c.height,
        hits: hitU.map(hm), ally: al && hm(al), heat: u.heat, allies: allies.map(hm) });
    }
    try { this.castKind(u, t, kind, col, allies, foes, at); } finally { this.quiet = false; }
  }
  private quiet = false;
  private later(sec: number, fn: () => void) { if (!this.quiet) return fn(); setTimeout(() => { if (this.active && !this.outcome) fn(); }, sec * 1000); }
  private castKind(u: Unit, t: Unit, kind: string, col: string, allies: Unit[], foes: Unit[], at: (o: Unit) => THREE.Vector3) {
    if (kind === 'burst' || kind === 'boss') {
      this.ring(at(t), col, 2.2);
      for (const o of foes) if (at(o).distanceTo(at(t)) < 2) this.damage(u, o, u.atk * 1.8, true);
      if (kind === 'boss') { u.shield = Math.min(u.max * 0.25, u.shield + u.max * 0.08); for (const o of foes) o.slow = 2; } // shield capped at 25% (numbers line)
    } else if (kind === 'heal') {
      const a = allies.sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
      this.ring(at(a), col, 1.2); this.heal(a, u.atk * 3.5, u);
    } else if (kind === 'chain') {
      let prev = u, hitN = 0;
      for (const o of foes.sort((x, y) => at(x).distanceTo(at(t)) - at(y).distanceTo(at(t)))) {
        if (hitN++ >= 3) break;
        this.bolt(at(prev), at(o), col); this.damage(u, o, u.atk * 1.4, true); prev = o;
      }
    } else if (kind === 'sporesleep') {
      // 孢眠粉 (AO): ×1.5 on the target, half of that to other foes within 2 m; everyone hit: attack −15% for 4 s
      this.ring(at(t), col, 2); this.damage(u, t, u.atk * 1.5, true); t.weak = 4; t.weakMul = 0.85;
      for (const o of foes) if (o !== t && at(o).distanceTo(at(t)) < 2) { this.damage(u, o, u.atk * 0.75, true); o.weak = 4; o.weakMul = 0.85; }
      this.float(t, '攻擊 −15%', col);
    } else if (kind === 'hermit') {
      // 隱士之歌 (AO): whole team 2%/s for 6 s, and a ×1.2 spore shot at the target
      this.hermitSong(u); this.damage(u, t, u.atk * 1.2, true);
    } else if (kind === 'drain') {
      this.ring(at(t), col, 1.4);
      const d = this.damage(u, t, u.atk * 2, true); this.heal(u, d * 0.3);
    } else if (kind === 'teamheal') {
      this.ring(at(u), col, 3);
      for (const a of allies) this.heal(a, u.atk * 1.2, u);
      this.damage(u, t, u.atk, true);
    } else if (kind === 'slow') {
      this.ring(at(t), col, 1.4); this.damage(u, t, u.atk * 1.5, true); t.slow = 3; this.float(t, '減速', col);
    } else if (kind === 'multi') {
      u.lunge = 1; for (let i = 0; i < 3; i++) setTimeout(() => { if (t.alive && this.active) this.damage(u, t, u.atk * 0.7, i === 2); }, i * 140);
    } else if (kind === 'shell') {
      this.ring(at(u), col, 1.6); u.shield = u.max * 0.25;
      for (const o of foes) if (at(o).distanceTo(at(u)) < 3) o.target = u;
      this.float(u, '護盾', '#bfe6ff');
    } else if (kind === 'dust') {
      this.ring(at(t), col, 2.4); const night = this.isNight?.() ? 1.5 : 1;
      for (const o of foes) if (at(o).distanceTo(at(t)) < 2.4) { o.weak = 5 * night; o.weakMul = undefined; this.damage(u, o, u.atk * 1.5, true); }
    } else if (kind === 'blink') {
      const v = foes.sort((x, y) => x.hp / x.max - y.hp / y.max)[0], p = at(v), back = new THREE.Vector3(Math.sin(v.c.root.rotation.y), 0, Math.cos(v.c.root.rotation.y));
      this.sparks(at(u), col, 0.4); u.c.root.position.set(p.x - back.x * 0.8, p.y, p.z - back.z * 0.8); u.target = v;
      this.damage(u, v, u.atk * 2.5, true);
    } else if (kind === 'song') {
      this.ring(at(u), col, 3); for (const a of allies) { a.regen = 5; this.heal(a, a.max * 0.15, u); } this.float(u, '全隊回復', '#7cff8a');
    } else if (kind === 'flamewing') {
      // a sweeping flaming slash around her, and the team is fired up for a while
      this.ring(at(u), col, 2.8);
      for (const o of foes) if (at(o).distanceTo(at(u)) < 2.8) this.damage(u, o, u.atk * 2, true);
      for (const a of allies) a.weak = 0;
      this.float(u, '全隊鼓舞', col);
    } else if (kind === 'kiln') {
      // 爆炎: 2 m round the target ×2.0 (the heat bonus counts)
      this.ring(at(t), col, 2.2); const heat = 1 + Math.min(0.3, (u.heat ?? 0) * 0.05), c = at(t).clone();
      this.later(0.3, () => { for (const o of foes) if (o.alive && at(o).distanceTo(c) < 2) this.damage(u, o, u.atk * 2 * heat, true); });
    } else if (kind === 'vine') {
      // 藤縛: heal the most hurt ally (×3.0), hit the target ×1.0 and root it for 2 s
      const a = allies.sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
      this.ring(at(a), col, 1.2); this.heal(a, u.atk * 3, u);
      this.ring(at(t), col, 1.2);
      this.later(0.3, () => { if (!t.alive) return; this.damage(u, t, u.atk, true); if (t.alive && applyStun(t, 2, this.bigU(t))) this.float(t, '暈眩', col); });
    } else if (kind === 'cloudchain') {
      // 連鎖雷: up to 3 foes ×1.3 each
      let prev = u, hitN = 0;
      for (const o of foes.sort((x, y) => at(x).distanceTo(at(t)) - at(y).distanceTo(at(t)))) {
        if (hitN++ >= 3) break;
        this.bolt(at(prev), at(o), col); this.damage(u, o, u.atk * 1.3, true); prev = o;
      }
    } else if (kind === 'roar') {
      this.ring(at(u), col, 2.6); u.guard = 4;
      for (const o of foes) if (at(o).distanceTo(at(u)) < 2.6 && applyStun(o, 1, this.bigU(o))) this.float(o, '暈眩', col);
    }
  }
  /** Set by the camp: puts loot from knocked-out beasts into the bag, returns summary text. */
  onDrops?: (species: Species[], lords?: boolean[]) => string[];
  /** Set by the world: a nest lord was knocked out or contracted (returns drop lines). */
  onLord?: (w: Wild, how: 'ko' | 'contract' | 'release') => string[];
  /** Set by the world: night makes some skills stronger. */
  isNight?: () => boolean;

  private damage(u: Unit, t: Unit, raw: number, skill = false) {
    // 疾鈴之印: a dodge
    if (t.cm?.dodge && Math.random() < t.cm.dodge) { this.float(t, '閃避', '#bfe6ff'); return 0; }
    const uc = u.cm, crit = Math.random() < (KIND[u.c.species.id] === 'cloudchain' && !u.boss ? 0.2 : 0.12) + (uc?.crit ?? 0); // 雲絮羊: 20% crits
    const m = mult(u.el, t.el);
    if (u.el === 'water' && inShallow(u.c.root.position.x, u.c.root.position.z)) raw *= 1.1; // 淺水: water beasts +10%
    raw *= classMod(u, t, this.player.p);
    // charms on the attacker: skill power, vs bosses/lords, element edge, low-health fury
    if (uc) raw *= (skill ? uc.skill : 1) * (t.boss || t.wild?.lord || t.wild?.guard === 'seraph' ? uc.boss : 1) * (m > 1 ? uc.el : 1) * (u.hp < u.max * 0.3 ? uc.low : 1);
    let dmg = Math.max(1, Math.round(raw * elMod(u.el) * (crit ? 1.6 : 1) * m * lvGap(u.c.level, t.c.level) * defCut(t.c.level, t.def * (t.guard > 0 ? 1.5 : 1))));
    // charms on the target: damage cut (堅守/石心/roll), ranged cut (鏡沼之印)
    if (t.cm) dmg = Math.max(1, Math.round(dmg * t.cm.hurt * (u.range > 2 ? t.cm.ranged : 1)));
    if (t.side === 0) dmg = Math.max(1, Math.round(dmg * HERO.teamHurt * (perk('n_cover') && t.c.root.position.distanceTo(this.player.p) < 5 ? 0.91 : 1) * (perk('n_lamp') && this.isNight?.() ? 0.92 : 1))); // 調和 / 掩護 / 夜燈
    if ((t.lsh ?? 0) > 0) { this.lordShield(t, dmg, u.el); t.hit = 1; t.by = u; return 0; }
    if (t.shield > 0) { const a = Math.min(t.shield, dmg); t.shield -= a; dmg -= a; if (!dmg) { this.float(t, '格擋', '#bfe6ff'); return 0; } }
    t.hp -= dmg; t.hit = 1; t.lagT = 0.5; t.by = u;
    if (u.member) this.stOf(u.member).dmg += dmg; if (t.member) this.stOf(t.member).taken += dmg;
    if (t.undying) t.hp = Math.max(1, t.hp);
    if (t.wild?.rotKing && !t.wave && t.hp > 0 && t.hp <= t.max * 0.7) { t.wave = true; this.rotWave(t); }
    if (t.wild?.lord && !t.phase2 && t.hp > 0 && t.hp <= t.max * 0.5) this.lordPhase2(t); t.mana = Math.min(100, t.mana + (t.side === 1 ? hitEnergy(t as Unit & { hitWin?: number; hitE?: number }) : 8 * (t.cm?.energy ?? 1))); sfx(crit ? 'crit' : 'hit');
    // 靜電絨鼠 靜電: its normal hits sometimes numb the target
    if (!skill && u.c.species.id === 'staticmouse' && t.hp > dmg && Math.random() < 0.1) { if (applyStun(t, this.bigU(t) ? 0.3 : 0.6, this.bigU(t))) this.float(t, '麻痺', '#ffe66a'); }
    if (uc && !skill) {
      if (uc.drain && KIND[u.c.species.id] !== 'drain') this.heal(u, dmg * uc.drain); // 螢傘之印 (not on top of 孢暗吸)
      if (uc.stun && t.hp > 0 && Math.random() < uc.stun) { if (applyStun(t, this.bigU(t) ? 0.5 : 1, this.bigU(t))) this.float(t, '麻痺', '#ffe66a'); } // 裂雷之印
    }
    // 崖鉗之印: melee hits bounce back
    if (t.cm?.reflect && u.range <= 2 && u.alive) { const r = Math.max(1, Math.round(dmg * t.cm.reflect)); u.hp -= r; this.float(u, `反彈 ${r}`, '#d8c8a8'); if (u.hp <= 0) { u.by = t; this.ko(u); } }
    t.c.flash(crit ? 1.4 : 1); if (t.hp > 0) t.c.act('hurt');
    // knockback, kept inside the ring
    const tp = t.c.root.position, up = u.c.root.position, dx = tp.x - up.x, dz = tp.z - up.z, d = Math.hypot(dx, dz) || 1;
    const kb = crit ? 0.5 : skill ? 0.45 : 0.22;
    tp.x += dx / d * kb; tp.z += dz / d * kb;
    const cx = tp.x - this.center.x, cz = tp.z - this.center.z, cr = Math.hypot(cx, cz);
    if (cr > this.R - 0.6) { tp.x = this.center.x + cx / cr * (this.R - 0.6); tp.z = this.center.z + cz / cr * (this.R - 0.6); }
    this.freeze = Math.max(this.freeze, crit ? 0.14 : skill ? 0.1 : 0.07);
    this.shake = Math.max(this.shake, crit ? 0.32 : skill ? 0.24 : 0.1); this.kick.addScaledVector(this.tmpDir.set(dx / d, 0, dz / d), (crit ? 0.55 : skill ? 0.35 : 0.22) * 0.5);
    const hp = tp.clone(); hp.y += t.c.height * 0.55; const sp = u.c.species.id;
    hitFx(skill ? 'none' : shapeOf(sp, u.range > 2), hp, ELEMENT_INFO[u.el].color, this.tmpDir, { crit, skill, adv: m > 1, foe: u.side === 1, fog: !!u.c.fogged, sp, el: u.el, ground: tp.y });
    t.hit = crit ? 1.4 : !skill && shapeOf(sp, u.range > 2) === 'stomp' ? 1.5 : 1;
    this.float(t, `${crit ? '暴擊 ' : ''}${dmg}${m > 1 ? ' ▲' : ''}`, crit ? '#ffd23a' : m > 1 ? '#ffd23a' : m < 1 ? '#9aa4b0' : '#ffffff', crit, m < 1 ? 'resist' : m > 1 ? 'adv' : '');
    if (t.hp <= 0) this.ko(t);
    return dmg;
  }
  /** set by the tutorial: true while its 締約 step runs (the tutorial beast can't be knocked out then) */
  tutKeep?: () => boolean;
  private ko(t: Unit) {
    // 12/14: in the tutorial's contract step the beast stops at 10% instead of falling, so it can always be contracted
    if (t.wild?.tut && this.tutKeep?.()) { t.hp = Math.max(1, t.max * 0.1); if (!t.alive) { t.alive = true; t.c.stand(); } return; }
    // 不屈: the first of your beasts to fall each fight stays up at 20%
    if (t.side === 0 && t.member && perk('n_unbowed') && !this.unbowed) { this.unbowed = true; t.hp = t.max * 0.2; t.c.stand(); t.member.hp = t.hp; this.float(t, '不屈！', '#ffb070', true); return; }
    t.hp = 0; t.alive = false; t.charge = 0; t.c.act('down'); this.log.push(t.c.name); this.shake = Math.max(this.shake, 0.3);
    { const p = t.c.root.position.clone(); p.y += t.c.height * 0.5; koFx(p, t.c.root.position.y); this.slowT = 0.55; koPost(); }
    if (t.by?.cm?.kill && t.by.alive && t.side !== t.by.side) this.heal(t.by, t.by.max * t.by.cm.kill); // roll: heal on a KO
    if (t.member) { t.member.hp = 0; this.onHint?.('ko'); if (this.campFight()) this.benchOut(t); }
    else if (t.by?.member?.log) t.by.member.log.ko++;
    else if (t.c.fogged) { t.c.unfog(); t.fled = true; } // the fog blows away and the little beast runs
  }
  // ---- bench (camp fights only): a beast staying at camp comes in for one that falls
  private vacant: { key: string; who: string }[] = [];
  private swapAt = new Map<string, number>();
  private campFight() { return Math.hypot(this.center.x - CAMP.x, this.center.z - CAMP.z) < 16; }
  /** staying at camp, not on a post, not out on a beacon, over half health, 「當替補」 on — in overview order */
  /** 指定替補: only the party's own 替補 1 / 2 (each once until dawn), staying at camp and over half health */
  bench() { return subs.get(TEAM).map(seed => this.party.find(m => m.seed === seed)).filter((m): m is Member => !!m && !subs.used.has(m.seed) && subOk(m, memberStats(m).max) && !this.units.some(u => u.member === m)); }
  private benchOut(t: Unit) {
    t.c.root.position.set(CAMP.x + 1.6 + Math.random(), 0, CAMP.z + 1.2 + Math.random()); // carried back to the fire
    this.vacant.push({ key: t.pkey ?? String(t.member!.seed), who: t.member!.c.name });
    if (!this.bench().length) this.toast(`${t.member!.c.name} 倒下了，出營隊伍已經沒有替補`, '#ff8a7a');
  }
  private fillBench() {
    for (const v of [...this.vacant]) {
      const at = this.swapAt.get(v.key); if (at !== undefined && performance.now() / 1000 - at < 20) continue;
      const m = this.bench()[0]; if (!m) { this.vacant.splice(this.vacant.indexOf(v), 1); continue; }
      this.vacant.splice(this.vacant.indexOf(v), 1); this.swapAt.set(v.key, performance.now() / 1000); subs.used.add(m.seed);
      m.c.root.position.set(CAMP.x, 0, CAMP.z + 1);
      const u = this.unit(m.c, 0, m.hp, { member: m }); u.runIn = true; u.pkey = v.key; this.units.push(u);
      this.toast(`${v.who} 倒下，${m.c.name} 上場`, '#ffe7a0'); this.renderParty();
    }
  }
  private heal(t: Unit, amt: number, by: Unit = t) {
    const a = Math.round(Math.min(t.max - t.hp, amt * this.healMul)); if (a <= 0) return;
    if (by.member) this.stOf(by.member).heal += a;
    t.hp += a; this.float(t, `+${a}`, '#7cff8a');
  }

  /** field-win bond per beast per day (seed → day, count) */
  private winBond = new Map<number, { d: number; n: number }>();
  private finish(outcome: 'win' | 'lose' | 'flee') {
    if (this.outcome) return;
    this.stopCasting();
    for (const u of this.units) { for (const s of u.slams ?? []) s.w.dispose(); u.slams = []; u.slamQ = 0; u.ult?.w.dispose(); u.ult = undefined; u.warn?.hide(); u.aggro = 0; stunFx(u, u.c.root, 0, 0, true); }
    this.outcome = outcome; this.endT = outcome === 'flee' ? 0.3 : 2.2;
    const members = this.units.filter(u => u.side === 0 && u.member);
    for (const u of members) u.member!.hp = Math.max(0, Math.round(u.hp));
    if (outcome === 'win' && !this.raidFight) {
      // 數值 AR (12/17): field wins +1 each (2 a day per beast), nest lords / ruin trials / 腐傘之王 +2 each
      const d = this.dayNow();
      for (const u of members) { const m = u.member!;
        if (this.big) { addBond(m, 2); continue; }
        const w = this.winBond.get(m.seed); const n = w && w.d === d ? w.n : 0; if (n < 2) { addBond(m, 1); this.winBond.set(m.seed, { d, n: n + 1 }); } }
    }
    if (outcome === 'win') {
      // knocked out (not contracted: a contracted foe has no wild record any more)
      const foes = this.units.filter(u => u.side === 1 && !u.alive && u.wild);
      const lines: string[] = [];
      let xpShown = 0;
      const logXp: LogXp[] = [], rows: Row[] = [], bars: { m: Member; from: number; to: number; up: boolean }[] = [];
      const frac = (m: Member) => m.lv >= MAX_LV ? 1 : m.xp / xpNeed(m.lv, m);
      for (const u of members) {
        const m = u.member!, st = this.stOf(m);
        if (!u.alive) { logXp.push({ name: m.nick ?? m.c.name, lv: m.lv, xp: 0, note: '倒下了，沒有經驗', dmg: st.dmg, taken: st.taken, heal: st.heal, sp: m.sp }); rows.push({ sp: m.sp, name: m.nick ?? m.c.name, xp: 0, from: frac(m), to: frac(m), lv0: m.lv, lv1: m.lv, dmg: st.dmg }); continue; }
        const xp = Math.round(foes.reduce((s, f) => s + xpFor(m.lv, f.c.level, f.c.species.rarity ?? 0), 0) * (perk('k_friend') ? 0.7 : 1)); // 萬獸之友: knock-outs give 30% less
        const cuts = [...new Set(foes.map(f => xpCut(m.lv, f.c.level)).filter(Boolean))], lv0 = m.lv, f0 = frac(m);
        if (perk('k_friend')) cuts.push('萬獸之友 −30%');
        xpShown = Math.max(xpShown, xp);
        lines.push(...grantXp(m, xp));
        logXp.push({ name: m.nick ?? m.c.name, lv: lv0, xp, up: m.lv > lv0 ? m.lv : undefined, note: cuts.join('、') || undefined, dmg: st.dmg, taken: st.taken, heal: st.heal, sp: m.sp });
        rows.push({ sp: m.sp, name: m.nick ?? m.c.name, xp, from: f0, to: frac(m), lv0, lv1: m.lv, dmg: st.dmg });
        if (xp > 0) bars.push({ m, from: f0, to: frac(m), up: m.lv > lv0 });
      }
      const xp = xpShown;
      if (lines.length) setTimeout(() => sfx('levelup'), 500);
      for (const f of foes) dexKo(f.c.species.id);
      const dropFoes = foes.filter(f => f.wild?.guard !== 'seraph' && !f.wild?.trial); // the legendary and trial foes drop nothing // the legendary drops no ingredient
      const dropLines = this.onDrops?.(dropFoes.map(f => f.c.species), dropFoes.map(f => !!f.wild?.lord)) ?? [];
      this.dayXp += xpShown;
      if (perk('n_rest')) for (const m of this.party) { const mx = memberStats(m).max; if (m.hp > 0) m.hp = Math.min(mx, m.hp + mx * 0.1); } // 休憩
      for (const f of foes) if (f.wild?.lord) dropLines.push(...(this.onLord?.(f.wild, 'ko') ?? []));
      const trial = foes.some(f => f.wild?.trial), berries = !trial && Math.random() < 0.3 ? 1 : 0, crystals = trial ? 0 : foes.filter(u => Math.random() < (u.c.level >= 5 ? 0.15 : 0.08)).length;
      if (berries) this.explore.give('berry', berries); if (crystals) this.explore.give('crystal', crystals);
      const who = foes.map(f => `${f.c.name} Lv${f.c.level}`).join('、') || (this.tamedNow ? `締約 ${this.tamedNow.name}` : '（對手全被締約）');
      logAdd({ title: `勝利：${who}`, got: [berries ? `漿果 +${berries}` : '', crystals ? `晶石 +${crystals}` : '', ...dropLines].filter(Boolean), xp: logXp, res: this.tamedNow && !foes.length ? 'tame' : 'win', exp: xp, sp: this.tamedNow && !foes.length ? this.tamedNow.sp : this.foeSp, kind: this.big === 'lord' || this.big === 'rot' ? 'lord' : undefined });
      // 戰鬥結算 v1: big fights → the card (in cleanup); ordinary ones → the strip + XP bars; night raids → nothing
      if (this.big === 'trial') {
        // one card for the whole trial (12/16 使用者): add this wave up, show it all after the guardian
        for (const r of rows) { const o = this.trialAcc.get(r.name); this.trialAcc.set(r.name, o ? { ...r, xp: o.xp + r.xp, from: o.from, lv0: o.lv0, dmg: o.dmg + r.dmg } : r); }
        if (this.trialFinal?.() ?? true) { this.pend = { card: { title: '試煉完成', rows: [...this.trialAcc.values()] }, bars: [] }; this.trialAcc.clear(); } else this.pend = null;
      } else if (this.big) this.pend = { card: { title: this.big === 'lord' ? (this.tamedNow && !foes.some(f => f.wild?.lord) ? '巢主締約' : '巢主擊敗') : '腐傘之王擊敗', rows }, bars: [] };
      else if (!this.raidFight) this.pend = { strip: xp, bars };
      else this.show('勝利', '');
    } else if (outcome === 'lose') {
      this.trialAcc.clear();
      if (!this.raidFight) { const fo = this.units.filter(u => u.side === 1); logAdd({ title: `戰敗：${fo.map(f => `${f.c.name} Lv${f.c.level}`).join('、')}`, got: [], xp: members.map(u => { const st = this.stOf(u.member!); return { name: u.member!.nick ?? u.member!.c.name, lv: u.member!.lv, xp: 0, dmg: st.dmg, taken: st.taken, heal: st.heal, sp: u.member!.sp }; }), res: 'lose', exp: 0, sp: this.foeSp, kind: 'loss' }); }
      if (this.units.some(u => u.wild?.rotKing)) this.show('撤退了', '蕈音回到了石圈。明天黃昏前再來（沒有懲罰）');
      else this.wipe(this.heroDown);
    } else { this.trialAcc.clear(); this.toast('撤退了', '#c9bfae'); }
    this.save();
  }

  private cleanup() {
    const lose = this.outcome === 'lose', out = this.outcome, soft = this.units.some(u => u.wild?.rotKing);
    for (const u of [...this.units]) if (u.temp != null) this.dropTemp(u);
    for (const u of this.units) {
      u.bar.remove();
      if (u.side === 1 && u.wild) {
        if (!u.alive && u.fled && !u.wild.trial && Math.random() < 0.05) {
          // 5% of cleared 霧蝕獸 stay behind: contract them directly
          u.c.root.scale.setScalar(u.base); u.c.root.rotation.z = 0; u.wild.battle = false; u.wild.raid = false; u.wild.shadow = false; u.wild.tame = true; u.wild.state = 'idle';
          this.toast(`霧散了，${u.c.name} 沒有逃走：按 C 締約`, '#ffe7a0');
        } else if (!u.alive) { this.wild.release(u.wild); u.c.dispose(); }
        else { u.wild.battle = false; u.c.root.scale.setScalar(u.base); u.c.root.rotation.z = 0; }
      }
    }
    // level-ups rebuild the creature (Lv3 changes its whole look)
    this.rebuildLevels();
    for (const m of this.party) m.c.root.rotation.z = 0;
    for (const s of this.stones) this.mfx.done(s.m, false); this.stones = [];
    if (lose && soft) {
      // 菇林憶歌: losing to 腐傘之王 costs nothing (no trip home)
      if (this.hero.hp <= 0) this.hero.hp = Math.round(this.hero.max * 0.3); this.heroDown = false;
      for (const m of this.party) if (m.hp <= 0) m.hp = Math.round(memberStats(m).max * 0.3);
    } else if (lose) {
      if (this.hero.hp <= 0) this.hero.hp = Math.round(this.hero.max * 0.3); this.heroDown = false;
      this.player.p.set(CAMP.x - 3, 0, CAMP.z);
      for (const m of this.party) { m.hp = Math.round(memberStats(m).max * 0.3); m.c.root.position.set(CAMP.x - 3 + Math.random() * 2, 0, CAMP.z + 1.5); }
    } else for (const m of this.party) if (m.hp <= 0) m.hp = 1;
    for (const u of this.units) if (u.cring) { u.cring.removeFromParent(); u.cring.geometry.dispose(); (u.cring.material as THREE.Material).dispose(); u.cring = undefined; }
    this.units = []; this.active = false; this.arena.visible = false; this.cool = 10;
    const f = this.fresh.filter(m => this.party.includes(m)); this.fresh = [];
    if (f.length) setTimeout(() => this.onFresh?.(f[f.length - 1]), 300);
    this.renderParty(); this.save();
    const got = collectTake('battle'), pd = this.pend; this.pend = null;
    if (pd) logIcons(got.map(g => [g.img ?? icoURL(g.id), g.n]));
    if (pd?.card) resultCard({ title: pd.card.title, sub: `第 ${logNow().day} 天・${this.bigFoe}`, loot: got, rows: pd.card.rows });
    else if (pd) {
      if (this.tamedNow) tameStrip(this.tamedNow.sp, this.tamedNow.name, this.player.p);
      strip(pd.strip ?? 0, got, this.player.p);
      for (const b of pd.bars) xpBar(b.m.c.root.position, b.m.c.height, b.from, b.to, b.up, b.m.seed);
    }
    this.onEnd?.(lose ? 'lose' : out);
  }

  /** Morning at camp: everyone gets back a share of their health (fainted ones too). */
  /** morning heal: + frac of max, never below `floor` of max (numbers Z: 50% after any night) */
  healAll(frac: number, floor = 0) {
    for (const m of this.party) { const max = memberStats(m).max; m.hp = Math.max(max * floor, Math.min(max, Math.max(m.hp, 0) + max * frac)); if (m.hp > 0) m.c.stand(); }
    this.hero.hp = this.hero.max; this.hero.down = 0;
    this.renderParty(); this.save();
  }

  // ------------------------------------------------------------------ UI
  renderParty() {
    const h = this.hero;
    this.panel.innerHTML = '<div class="ptitle">隊伍</div>' + `<div class="pm hero ${h.hp <= 0 || h.down > 0 ? 'down' : ''}"><div>主角${this.heroTag?.() ?? ''} <small>${Math.ceil(h.hp)} / ${h.max}</small></div><div class="hp"><i style="width:${(h.hp / h.max) * 100}%"></i></div></div>` + this.party.filter(m => (!m.stay || m.joined || this.units.some(u => u.member === m && u.side === 0)) && !m.away).map(m => {
      const s = memberStats(m), el = ELEMENT_INFO[spById(m.sp).element];
      return `<div class="pm ${m.hp <= 0 ? 'down' : ''}" data-seed="${m.seed}"><div><i style="background:${el.color}"></i>${m.nick ?? m.c.name} <small>Lv${m.lv}</small>${bowlHTML(m)}</div>
        <div class="hp"><i style="width:${Math.max(0, m.hp / s.max) * 100}%"></i></div>
        <div class="xp"><i style="width:${m.lv >= MAX_LV ? 100 : (m.xp / xpNeed(m.lv, m)) * 100}%"></i></div></div>`;
    }).join('');
  }
  /** 全滅 (手冊第二批): red full-screen words and what it cost; a click or 3.5 s closes it */
  private wipe(hero: boolean) {
    document.querySelector('.nwipe')?.remove(); const el = document.createElement('div'); el.className = 'nwipe';
    el.innerHTML = `<div class="big">${hero ? '你倒下了' : '全隊倒下'}</div><div class="sub2">${hero ? '全隊撤退回營地' : '被送回營地'}</div>
      <div class="loss"><span>代價</span><img src="${iconURL('ui_paw', 2)}" alt="">出戰契獸只剩 <b>30%</b> 體力<span>・戰利品沒拿到</span></div><div class="tip">在營火邊休息，契獸會慢慢回血</div>`;
    document.body.appendChild(el); sfx('bindFail');
    const off = () => { el.classList.add('out'); setTimeout(() => el.remove(), 400); };
    el.addEventListener('click', off); setTimeout(off, 3500);
  }
  show(title: string, sub: string) {
    this.banner.innerHTML = `<b>${title}</b><span>${sub}</span>`;
    this.banner.classList.remove('show'); void this.banner.offsetWidth; this.banner.classList.add('show');
  }
  toastOut(text: string, color: string) { this.toast(text, color); }
  private toast(text: string, color: string) {
    showToast(text, color, 2000);
  }
  private float(u: Unit, text: string, color: string, big = false, cls = '') { this.floatAt(u.c.root.position, u.c.height, text, color, big, cls); }
  /** skill-name banner: an element-coloured slanted band sliding in over the caster (foes: smaller) */
  private skillBan(u: Unit, text: string, color: string) { this.banAt(u.c.root.position, u.c.height, text, color, !!u.side); }
  private banAt(at: THREE.Vector3, h: number, text: string, color: string, foe = false) {
    if (!this.cam) return;
    const v = at.clone(); v.y += h + 0.7; v.project(this.cam);
    const t = Object.assign(document.createElement('div'), { className: `skban${foe ? ' foe' : ''}`, textContent: text });
    t.style.setProperty('--c', color); t.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`; t.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
    this.layer.appendChild(t); setTimeout(() => t.remove(), 1150);
  }
  floatAt(at: THREE.Vector3, h: number, text: string, color: string, big = false, cls = '') {
    if (!this.cam) return;
    const v = at.clone(); v.y += h + 0.2; v.project(this.cam);
    const t = Object.assign(document.createElement('div'), { className: `dmg${big ? ' big' : ''}${cls ? ` ${cls}` : ''}`, textContent: text });
    t.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 60)}px`);
    t.style.color = color; t.style.left = `${(v.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 30}px`; t.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
    this.layer.appendChild(t); setTimeout(() => t.remove(), 900);
  }

  // ------------------------------------------------------------------ effects
  private sparks(at: THREE.Vector3, col: string, y: number) {
    const mat = glowMat(col, 2.5);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(sparkGeo, mat), v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).multiplyScalar(3);
      m.position.set(at.x, at.y + y, at.z); this.scene.add(m);
      this.fx.push({ obj: m, life: 0.45, max: 0.45, tick: (k, o) => { o.position.addScaledVector(v, 0.016); v.y -= 0.15; o.scale.setScalar(k); } });
    }
  }
  private ring(at: THREE.Vector3, col: string, r: number) {
    if (this.quiet) return;
    const m = new THREE.Mesh(ringGeo, glowMat(col, 2)); m.position.set(at.x, 0.45, at.z); this.scene.add(m);
    this.fx.push({ obj: m, life: 0.6, max: 0.6, tick: (k, o) => { o.scale.setScalar(r * (1.15 - k)); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k; } });
  }
  private bolt(a: THREE.Vector3, b: THREE.Vector3, col: string) {
    if (this.quiet) return;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) { const k = i / 8; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * k + (i % 8 ? (Math.random() - 0.5) * 0.4 : 0), 0.6 + Math.sin(k * Math.PI) * 0.5 + (Math.random() - 0.5) * 0.3, a.z + (b.z - a.z) * k)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(col).multiplyScalar(3), transparent: true }));
    this.scene.add(l);
    this.fx.push({ obj: l, life: 0.25, max: 0.25, tick: (k, o) => { ((o as THREE.Line).material as THREE.LineBasicMaterial).opacity = k; } });
  }
  private beam(u: Unit) {
    const p = this.player.p;
    this.bolt(new THREE.Vector3(p.x, 0.3, p.z), u.c.root.position, '#ffe7a0');
    this.ring(u.c.root.position, '#ffe7a0', 1.6);
  }
  private tickFx(dt: number) {
    for (const f of [...this.fx]) {
      f.life -= dt; f.tick(Math.max(0, f.life / f.max), f.obj);
      if (f.life <= 0) {
        this.scene.remove(f.obj); this.fx.splice(this.fx.indexOf(f), 1);
        const m = f.obj as THREE.Mesh; if (m.geometry !== sparkGeo && m.geometry !== ringGeo) m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    }
  }
}

export function turnTo(g: THREE.Object3D, want: number, k: number) {
  let dr = want - g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
  g.rotation.y += dr * Math.min(1, k);
}
