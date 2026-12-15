// Species are hand-designed parameter sets; individuals are seeded variations of them.
// Silhouette first (body proportions, ears, horns, tail, back), element second (colours, glow, particles).

export type Element = 'fire' | 'plant' | 'thunder' | 'water' | 'wind' | 'rock' | 'dark' | 'light';
export type EarType = 'pointy' | 'long' | 'round' | 'none';
export type HornType = 'none' | 'nose' | 'nosePair' | 'pair';
export type TailType = 'bushy' | 'thin' | 'stub' | 'plume';
/** Body plan: four legs, upright on two legs (a little humanoid), or flying with wings. */
export type Plan = 'quad' | 'biped' | 'flyer';
export type BackType = 'none' | 'shell' | 'spikes';
export type Pattern = 'socks' | 'stripes' | 'bolts' | 'spots' | 'none';

export interface Palette {
  base: number; belly: number; dark: number; accent: number; glow: number; eye: number;
  /** Shell / horn / armour colour. */
  hard: number;
  /** Moss / mane / secondary fur. */
  soft: number;
}

export interface Form {
  plan: Plan;
  arms: { len: number; thick: number };
  wings: { span: number; height: number };
  cap: { size: number };
  /** Upright forms: hover height above ground (flyers). */
  hover: number;
  body: { rx: number; ry: number; rz: number; square: number; hipY: number; frontBias: number };
  legs: { len: number; thick: number; splay: number; front: number; back: number; feet: 'paw' | 'hoof' | 'stump' };
  head: { rx: number; ry: number; rz: number; square: number; neckY: number; neckZ: number; snout: number; eye: number };
  ears: { type: EarType; size: number; tilt: number };
  horn: { type: HornType; size: number; glow: boolean };
  tail: { type: TailType; len: number; thick: number; count: number; flame: boolean };
  back: { type: BackType; count: number; size: number; tree: boolean; flowers: number; glow: boolean };
  mane: { flame: boolean; fur: boolean };
  pattern: Pattern;
  /** Glowing markings (evolved forms). */
  glowMarks: boolean;
  /** Humanoid beasts: skin, armour, cloth, long hair and a weapon. */
  human?: { skin: number; armor: number; armorD: number; cloth: number; hairLen: number; sword: number };
}

export interface Species {
  id: string;
  name: string;
  evoName: string;
  element: Element;
  blurb: string;
  palette: Palette;
  shiny: Palette;
  form: Form;
  /** Overrides applied from Lv3 (evolution). */
  evo: DeepPartial<Form>;
  /** How the creature moves: trot (quick, light) or plod (slow, heavy). */
  gait: 'trot' | 'plod' | 'stomp' | 'hop' | 'fly';
  /** 0 普通 · 1 少見 · 2 稀有 · 3 傳說 · 4 神話 */
  rarity?: number;
  /** Where it shows up (for the codex). */
  habitat?: string;
  /**
   * Partner beasts (序章三選一): never in the wild, can't be released, rarity fixed at 普通 and their stats use
   * the form multiplier instead (FORM_MULT). forms: young + three evolutions. evo: what stage 2 and 3 need
   * (stage 1 is the story awakening after the chapter 1 boss night).
   */
  partner?: { forms: [string, string, string, string]; evo: { lv: number; item: string; hearts: number }[] };
}

/** Partner beasts: stat multiplier by form (young, 1st, 2nd, final). Not combined with rarity. */
export const FORM_MULT = [1.35, 1.6, 1.75, 1.9]; // form 1 = 稀有
const PARTNER_EVO = [{ lv: 14, item: 'crystal', hearts: 3 }, { lv: 24, item: 'core', hearts: 5 }];

export const RARITY = [
  { name: '普通', color: '#c9c2b4', mult: 1, contract: 0, cost: 1 },
  { name: '少見', color: '#7cd38a', mult: 1.15, contract: -0.05, cost: 2 },
  { name: '稀有', color: '#6aa8ff', mult: 1.35, contract: -0.1, cost: 3 },
  { name: '傳說', color: '#c58aff', mult: 1.6, contract: -0.2, cost: 4 },
  { name: '神話', color: '#ffc04a', mult: 1.9, contract: -0.35, cost: 5 },
];

type DeepPartial<T> = { [K in keyof T]?: NonNullable<T[K]> extends object ? DeepPartial<NonNullable<T[K]>> : T[K] };

export const ELEMENT_INFO: Record<Element, { name: string; color: string }> = {
  fire: { name: '火', color: '#ff7a3a' },
  plant: { name: '植物', color: '#6cc04a' },
  thunder: { name: '雷', color: '#ffd23a' },
  dark: { name: '暗', color: '#a98aff' },
  light: { name: '光', color: '#ffe7a0' },
  water: { name: '水', color: '#4ab0ff' },
  wind: { name: '風', color: '#8ff0c0' },
  rock: { name: '岩', color: '#d0a46a' },
};

const QUAD = { plan: 'quad' as Plan, arms: { len: 0, thick: 0 }, wings: { span: 0, height: 0 }, cap: { size: 0 }, hover: 0 };

export const SPECIES: Species[] = [
  {
    id: 'emberfox', rarity: 0, habitat: '草原', name: '焰尾狐', evoName: '熾焰天狐', element: 'fire', gait: 'trot',
    blurb: '細長的腿、大耳朵、蓬鬆的火焰尾巴。進化後長出三條尾巴與火焰鬃毛。',
    palette: { base: 0xe8742a, belly: 0xfbe6c8, dark: 0x3a2420, accent: 0xffc060, glow: 0xffa030, eye: 0x2a1408, hard: 0x4a2a1a, soft: 0xfbe6c8 },
    shiny: { base: 0xe6e2ee, belly: 0xffffff, dark: 0x3a3c58, accent: 0x9cc8ff, glow: 0x5aa0ff, eye: 0x1a2048, hard: 0x3a3c58, soft: 0xffffff },
    form: {
      ...QUAD,
      body: { rx: 0.12, ry: 0.12, rz: 0.27, square: 2.4, hipY: 0.36, frontBias: 0.08 },
      legs: { len: 0.3, thick: 0.065, splay: 0, front: 0.17, back: -0.17, feet: 'paw' },
      head: { rx: 0.13, ry: 0.12, rz: 0.13, square: 2.6, neckY: 0.15, neckZ: 0.29, snout: 0.11, eye: 1 },
      ears: { type: 'pointy', size: 0.17, tilt: 0.15 },
      horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'bushy', len: 0.46, thick: 0.1, count: 1, flame: true },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true },
      pattern: 'socks', glowMarks: false,
    },
    evo: {
      body: { rz: 0.3, ry: 0.13 },
      legs: { len: 0.34 },
      ears: { size: 0.21 },
      tail: { count: 3, len: 0.52 },
      mane: { flame: true },
      glowMarks: true,
    },
  },
  {
    id: 'mossshell', rarity: 0, habitat: '森林', name: '苔甲龜', evoName: '森冠巨龜', element: 'plant', gait: 'plod',
    blurb: '又矮又寬、短腿、背著長青苔的殼。進化後殼上長出一棵小樹。',
    palette: { base: 0x86ad62, belly: 0xe0d6a4, dark: 0x3e5a2a, accent: 0xff8fb0, glow: 0xc8ff80, eye: 0x1a2010, hard: 0x6a5a3a, soft: 0x4f8a2c },
    shiny: { base: 0xc9a46a, belly: 0xf0e0b0, dark: 0x6a3a1a, accent: 0xffe060, glow: 0xffd070, eye: 0x2a1408, hard: 0x7a3a22, soft: 0xd8782a },
    form: {
      ...QUAD,
      body: { rx: 0.27, ry: 0.11, rz: 0.3, square: 3, hipY: 0.19, frontBias: 0 },
      legs: { len: 0.15, thick: 0.085, splay: 0.08, front: 0.18, back: -0.18, feet: 'stump' },
      head: { rx: 0.11, ry: 0.1, rz: 0.12, square: 2.2, neckY: 0.02, neckZ: 0.38, snout: 0.04, eye: 0.85 },
      ears: { type: 'none', size: 0, tilt: 0 },
      horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0.1, thick: 0.06, count: 1, flame: false },
      back: { type: 'shell', count: 0, size: 0.24, tree: false, flowers: 3, glow: false },
      mane: { flame: false, fur: false },
      pattern: 'spots', glowMarks: false,
    },
    evo: {
      body: { rx: 0.31, rz: 0.34 },
      back: { size: 0.28, tree: true, flowers: 6 },
      head: { rx: 0.12, ry: 0.11 },
      glowMarks: true,
    },
  },
  {
    id: 'voltrhino', rarity: 1, habitat: '乾燥地', name: '雷角犀', evoName: '霆王犀', element: 'thunder', gait: 'stomp',
    blurb: '前重後輕的厚實身體、鼻上大角、背上一排水晶。進化後雙角、晶刺變多。',
    palette: { base: 0x4a5a92, belly: 0x9aa6c8, dark: 0x262b3c, accent: 0xffd23a, glow: 0xffe25a, eye: 0x101018, hard: 0xece2c6, soft: 0x6c7696 },
    shiny: { base: 0x2c2c34, belly: 0x5a5a66, dark: 0x121216, accent: 0x50f0ff, glow: 0x80ffff, eye: 0x0a1a20, hard: 0xd8f6ff, soft: 0x44444e },
    form: {
      ...QUAD,
      body: { rx: 0.2, ry: 0.18, rz: 0.32, square: 3.2, hipY: 0.36, frontBias: 0.22 },
      legs: { len: 0.24, thick: 0.095, splay: 0.01, front: 0.2, back: -0.2, feet: 'hoof' },
      head: { rx: 0.14, ry: 0.13, rz: 0.17, square: 3.6, neckY: 0.04, neckZ: 0.4, snout: 0.06, eye: 0.8 },
      ears: { type: 'round', size: 0.07, tilt: 0 },
      horn: { type: 'nose', size: 0.2, glow: false },
      tail: { type: 'thin', len: 0.2, thick: 0.035, count: 1, flame: false },
      back: { type: 'spikes', count: 3, size: 0.13, tree: false, flowers: 0, glow: true },
      mane: { flame: false, fur: false },
      pattern: 'bolts', glowMarks: false,
    },
    evo: {
      body: { rx: 0.23, ry: 0.2, rz: 0.36 },
      horn: { type: 'nosePair', size: 0.26, glow: true },
      back: { count: 5, size: 0.16 },
      glowMarks: true,
    },
  },
  {
    id: 'mushkin', rarity: 1, habitat: '深林', name: '菌傘仔', evoName: '菌林隱者', element: 'dark', gait: 'hop',
    blurb: '頂著大菇傘的小矮人，蹦蹦跳跳地走路，傘上會飄出發光的孢子。進化後菇傘變大、斑點發光，肩上再長出小蘑菇。',
    palette: { base: 0x6a7a4a, belly: 0xffe2cc, dark: 0x3a2a20, accent: 0xb48cff, glow: 0xc4a0ff, eye: 0x3a2010, hard: 0xb4472e, soft: 0xf6ead2 },
    shiny: { base: 0x4a4a7a, belly: 0xffe8dc, dark: 0x22203a, accent: 0x7cf0d0, glow: 0x80ffe0, eye: 0x1a1a3a, hard: 0x3a5ab8, soft: 0xe0f0ff },
    form: {
      plan: 'biped', hover: 0,
      arms: { len: 0.1, thick: 0.045 },
      wings: { span: 0, height: 0 },
      cap: { size: 0.21 },
      body: { rx: 0.1, ry: 0.1, rz: 0.085, square: 2.2, hipY: 0, frontBias: 0 },
      legs: { len: 0.08, thick: 0.055, splay: 0, front: 0, back: 0, feet: 'stump' },
      head: { rx: 0.13, ry: 0.12, rz: 0.12, square: 3.4, neckY: 0.17, neckZ: 0.01, snout: 0, eye: 1.25 },
      ears: { type: 'none', size: 0, tilt: 0 },
      horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0, thick: 0, count: 0, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false },
      pattern: 'none', glowMarks: false,
    },
    evo: {
      cap: { size: 0.27 },
      body: { ry: 0.115 },
      back: { flowers: 3 },
      glowMarks: true,
    },
  },
  {
    id: 'dawnwing', rarity: 1, habitat: '草原', name: '曦羽雛', evoName: '曦光天凰', element: 'light', gait: 'fly',
    blurb: '白羽的小鳥人，張著翅膀浮在半空，頭上有羽冠。進化後翅膀變大、羽尖發光，尾羽變成三條長羽。',
    palette: { base: 0xf4efe8, belly: 0xffe4d2, dark: 0x5a1a1a, accent: 0xff8a3a, glow: 0xffd070, eye: 0xc0301e, hard: 0xf2b23c, soft: 0xd8362a },
    shiny: { base: 0x2c2a3a, belly: 0xf0dcd8, dark: 0x10101a, accent: 0x7aa8ff, glow: 0xa8d0ff, eye: 0x3060d0, hard: 0xc8d4ff, soft: 0x3a50a8 },
    form: {
      plan: 'flyer', hover: 0.24,
      arms: { len: 0, thick: 0 },
      wings: { span: 0.34, height: 0.22 },
      cap: { size: 0 },
      body: { rx: 0.085, ry: 0.1, rz: 0.08, square: 2.2, hipY: 0, frontBias: 0 },
      legs: { len: 0.08, thick: 0.04, splay: 0, front: 0, back: 0, feet: 'paw' },
      head: { rx: 0.125, ry: 0.115, rz: 0.115, square: 3.4, neckY: 0.165, neckZ: 0.01, snout: 0, eye: 1.3 },
      ears: { type: 'pointy', size: 0.11, tilt: 0.35 },
      horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'plume', len: 0.2, thick: 0.045, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false },
      pattern: 'none', glowMarks: false,
    },
    evo: {
      wings: { span: 0.44, height: 0.27 },
      tail: { count: 3, len: 0.3 },
      ears: { size: 0.14 },
      glowMarks: true,
    },
  },
  // ---------------------------------------------------------------- chapter 1 additions
  {
    id: 'bubblefrog', rarity: 0, habitat: '水邊、雨天', name: '泡泡蛙', evoName: '潮鳴蛙王', element: 'water', gait: 'hop',
    blurb: '扁扁的寬身體、一對大眼睛，跳一下就冒出泡泡。進化後背上長出會發光的水冠。',
    palette: { base: 0x3f9ad8, belly: 0xd8f2ff, dark: 0x1a3a5a, accent: 0x9ae6ff, glow: 0x80e0ff, eye: 0x0a1a2a, hard: 0x2a6a9a, soft: 0xbfeaff },
    shiny: { base: 0xe86a9a, belly: 0xffe2ee, dark: 0x5a1a34, accent: 0xffd0e4, glow: 0xff9ad0, eye: 0x2a0a18, hard: 0xa03a6a, soft: 0xffd0e4 },
    form: { ...QUAD,
      body: { rx: 0.17, ry: 0.11, rz: 0.17, square: 2.4, hipY: 0.15, frontBias: -0.04 },
      legs: { len: 0.12, thick: 0.07, splay: 0.07, front: 0.11, back: -0.12, feet: 'paw' },
      head: { rx: 0.15, ry: 0.1, rz: 0.12, square: 2.2, neckY: 0.06, neckZ: 0.2, snout: 0.02, eye: 1.4 },
      ears: { type: 'none', size: 0, tilt: 0 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0, thick: 0, count: 0, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false }, pattern: 'spots', glowMarks: false },
    evo: { body: { rx: 0.2, rz: 0.2, ry: 0.13 }, back: { type: 'spikes', count: 3, size: 0.1, glow: true }, glowMarks: true },
  },
  {
    id: 'windweasel', rarity: 0, habitat: '風鈴草原', name: '風鈴鼬', evoName: '嵐舞鼬', element: 'wind', gait: 'trot',
    blurb: '細長的身體貼著地面竄，尾巴像一陣風。進化後長出兩條尾巴，耳朵變尖。',
    palette: { base: 0xd8e8c8, belly: 0xffffff, dark: 0x4a6a5a, accent: 0x8ff0c0, glow: 0xa0ffd8, eye: 0x1a2a20, hard: 0x6a8a7a, soft: 0xffffff },
    shiny: { base: 0x6a5a8a, belly: 0xe8e0ff, dark: 0x2a203a, accent: 0xffd0ff, glow: 0xffb0ff, eye: 0x1a102a, hard: 0x4a3a6a, soft: 0xe8e0ff },
    form: { ...QUAD,
      body: { rx: 0.09, ry: 0.09, rz: 0.3, square: 2.4, hipY: 0.24, frontBias: 0.04 },
      legs: { len: 0.19, thick: 0.05, splay: 0, front: 0.2, back: -0.2, feet: 'paw' },
      head: { rx: 0.1, ry: 0.09, rz: 0.11, square: 2.6, neckY: 0.08, neckZ: 0.31, snout: 0.1, eye: 1 },
      ears: { type: 'round', size: 0.08, tilt: 0 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'bushy', len: 0.5, thick: 0.07, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true }, pattern: 'stripes', glowMarks: false },
    evo: { body: { rz: 0.34 }, ears: { type: 'pointy', size: 0.13 }, tail: { count: 2, len: 0.56 }, glowMarks: true },
  },
  {
    id: 'shardcrab', rarity: 0, habitat: '島緣岩地', name: '碎岩蟹', evoName: '磐甲蟹', element: 'rock', gait: 'plod',
    blurb: '又扁又寬、八字腿，背上頂著幾塊碎岩，前面一對大鉗。進化後岩塊變成晶簇。',
    palette: { base: 0xb07a4a, belly: 0xe8c8a0, dark: 0x4a2e1a, accent: 0xffb060, glow: 0xffc070, eye: 0x1a0a04, hard: 0x8a8278, soft: 0xc89a6a },
    shiny: { base: 0x4a6a7a, belly: 0xc8e0e8, dark: 0x1a2a34, accent: 0x9ae0ff, glow: 0x80e0ff, eye: 0x0a141a, hard: 0xd8e4ec, soft: 0x6a8a9a },
    form: { ...QUAD,
      body: { rx: 0.26, ry: 0.11, rz: 0.19, square: 3.5, hipY: 0.17, frontBias: 0 },
      legs: { len: 0.14, thick: 0.055, splay: 0.15, front: 0.12, back: -0.12, feet: 'stump' },
      head: { rx: 0.11, ry: 0.07, rz: 0.08, square: 3, neckY: 0, neckZ: 0.2, snout: 0, eye: 1.1 },
      ears: { type: 'none', size: 0, tilt: 0 }, horn: { type: 'pair', size: 0.15, glow: false },
      tail: { type: 'stub', len: 0, thick: 0, count: 0, flame: false },
      back: { type: 'spikes', count: 3, size: 0.13, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false }, pattern: 'none', glowMarks: false },
    evo: { body: { rx: 0.3, rz: 0.22 }, back: { count: 5, size: 0.17, glow: true }, horn: { size: 0.19 }, glowMarks: true },
  },
  {
    id: 'glowmoth', rarity: 1, habitat: '夜晚、發光菇圈', name: '螢火蛾', evoName: '月輝蛾', element: 'light', gait: 'fly',
    blurb: '毛茸茸的小蛾子，一對羽毛觸角，翅膀撒下發光的粉。進化後翅膀變大、翅紋發光。',
    palette: { base: 0xf6e6b0, belly: 0xffffff, dark: 0x6a5a3a, accent: 0xffe07a, glow: 0xfff0a0, eye: 0x2a1a0a, hard: 0xe8c87a, soft: 0xfff6d8 },
    shiny: { base: 0xb0d8f6, belly: 0xffffff, dark: 0x3a4a6a, accent: 0xa0e0ff, glow: 0xc0f0ff, eye: 0x0a1a2a, hard: 0x7ab0e8, soft: 0xe0f4ff },
    form: { plan: 'flyer', hover: 0.32, arms: { len: 0, thick: 0 }, wings: { span: 0.3, height: 0.26 }, cap: { size: 0 },
      body: { rx: 0.09, ry: 0.1, rz: 0.09, square: 2, hipY: 0, frontBias: 0 },
      legs: { len: 0.06, thick: 0.035, splay: 0, front: 0, back: 0, feet: 'paw' },
      head: { rx: 0.115, ry: 0.105, rz: 0.105, square: 2.6, neckY: 0.16, neckZ: 0.01, snout: 0, eye: 1.4 },
      ears: { type: 'long', size: 0.13, tilt: 0.45 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0, thick: 0, count: 0, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true }, pattern: 'none', glowMarks: false },
    evo: { wings: { span: 0.42, height: 0.32 }, ears: { size: 0.16 }, glowMarks: true },
  },
  {
    id: 'shadecat', rarity: 2, habitat: '只在荒夜出現', name: '影尾貓', evoName: '夜幕貓妖', element: 'dark', gait: 'trot',
    blurb: '黑得像影子的貓，只有一雙金眼睛和尾尖的紫火看得見。進化後尾巴分成兩條。',
    palette: { base: 0x2a2434, belly: 0x4a4058, dark: 0x120e18, accent: 0xb48cff, glow: 0xc4a0ff, eye: 0xffd040, hard: 0x3a3048, soft: 0x4a4058 },
    shiny: { base: 0xe8e4f0, belly: 0xffffff, dark: 0x8a849a, accent: 0xff7ab0, glow: 0xff9ad0, eye: 0x40c0ff, hard: 0xc8c4d0, soft: 0xffffff },
    form: { ...QUAD,
      body: { rx: 0.1, ry: 0.1, rz: 0.24, square: 2.6, hipY: 0.32, frontBias: 0.02 },
      legs: { len: 0.28, thick: 0.055, splay: 0, front: 0.15, back: -0.15, feet: 'paw' },
      head: { rx: 0.12, ry: 0.11, rz: 0.11, square: 2.8, neckY: 0.14, neckZ: 0.26, snout: 0.05, eye: 1.15 },
      ears: { type: 'pointy', size: 0.12, tilt: 0.05 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'thin', len: 0.44, thick: 0.04, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false }, pattern: 'none', glowMarks: false },
    evo: { tail: { count: 2, len: 0.5 }, ears: { size: 0.15 }, glowMarks: true },
  },
  {
    id: 'mossdeer', rarity: 2, habitat: '苔語古門點亮後', name: '苔語鹿', evoName: '森語聖鹿', element: 'plant', gait: 'trot',
    blurb: '長腿長脖子，鹿角上掛著青苔和小花。進化後鹿角變大、會發出淡淡的綠光。',
    palette: { base: 0xa8845a, belly: 0xf2e2c4, dark: 0x4a3420, accent: 0xff9ac0, glow: 0xc8ff80, eye: 0x1a1008, hard: 0x6a8a3a, soft: 0x5f9a3a },
    shiny: { base: 0xe8e0d0, belly: 0xffffff, dark: 0x8a7a6a, accent: 0xffd060, glow: 0xffe080, eye: 0x2a1a0a, hard: 0xd8a040, soft: 0xe8b84a },
    form: { ...QUAD,
      body: { rx: 0.12, ry: 0.13, rz: 0.26, square: 2.6, hipY: 0.42, frontBias: 0.04 },
      legs: { len: 0.4, thick: 0.05, splay: 0, front: 0.17, back: -0.17, feet: 'hoof' },
      head: { rx: 0.1, ry: 0.1, rz: 0.13, square: 2.6, neckY: 0.26, neckZ: 0.3, snout: 0.09, eye: 0.95 },
      ears: { type: 'long', size: 0.1, tilt: 0.6 }, horn: { type: 'pair', size: 0.2, glow: false },
      tail: { type: 'stub', len: 0.08, thick: 0.05, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true }, pattern: 'spots', glowMarks: false },
    evo: { horn: { size: 0.3, glow: true }, body: { ry: 0.145, rz: 0.29 }, glowMarks: true },
  },
  {
    id: 'stonehound', rarity: 2, habitat: '沉眠晶塔守護者', name: '石像犬', evoName: '遺跡守門犬', element: 'rock', gait: 'stomp',
    blurb: '遺跡裡的石雕活了過來，方頭方腦，身上刻著會發光的符紋。進化後長出一對石角。',
    palette: { base: 0x9a968c, belly: 0xb8b4a8, dark: 0x4a4840, accent: 0x7ad8ff, glow: 0x80e8ff, eye: 0x80e8ff, hard: 0x6e6a7a, soft: 0x8a867c },
    shiny: { base: 0x5a4a3a, belly: 0x7a6a58, dark: 0x2a2018, accent: 0xffb040, glow: 0xffc060, eye: 0xffc060, hard: 0x8a6a3a, soft: 0x6a5a48 },
    form: { ...QUAD,
      body: { rx: 0.17, ry: 0.15, rz: 0.26, square: 4.2, hipY: 0.3, frontBias: 0.1 },
      legs: { len: 0.22, thick: 0.09, splay: 0.01, front: 0.18, back: -0.18, feet: 'stump' },
      head: { rx: 0.14, ry: 0.13, rz: 0.14, square: 4.2, neckY: 0.12, neckZ: 0.32, snout: 0.08, eye: 0.9 },
      ears: { type: 'pointy', size: 0.1, tilt: 0 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0.1, thick: 0.06, count: 1, flame: false },
      back: { type: 'spikes', count: 2, size: 0.1, tree: false, flowers: 0, glow: true },
      mane: { flame: false, fur: false }, pattern: 'bolts', glowMarks: false },
    evo: { body: { rx: 0.2, ry: 0.17, rz: 0.3 }, horn: { type: 'pair', size: 0.18, glow: true }, back: { count: 3 }, glowMarks: true },
  },
  {
    id: 'seraph', rarity: 3, habitat: '碎空之眼點亮後，黎明的雲瀑', name: '焰翼天使', evoName: '熾天焰使', element: 'fire', gait: 'fly',
    blurb: '人形的傳說契獸。粉色長髮、金色胸甲，一邊翅膀燃著火、一邊是白羽，手握燃燒的大劍。進化後雙翼變大、劍身更長、羽尖發光。',
    palette: { base: 0xe07c8c, belly: 0xffe2cc, dark: 0x7a1418, accent: 0xffa040, glow: 0xffb040, eye: 0xa8202a, hard: 0xf0b848, soft: 0xfff6ec },
    shiny: { base: 0xe8e4f0, belly: 0xffe8dc, dark: 0x2a3a7a, accent: 0x6ab0ff, glow: 0x80d0ff, eye: 0x2050c0, hard: 0xc8d4ff, soft: 0xffffff },
    form: { plan: 'flyer', hover: 0.12, arms: { len: 0.13, thick: 0.045 }, wings: { span: 0.36, height: 0.26 }, cap: { size: 0 },
      body: { rx: 0.085, ry: 0.11, rz: 0.07, square: 2.4, hipY: 0, frontBias: 0 },
      legs: { len: 0.11, thick: 0.04, splay: 0, front: 0, back: 0, feet: 'paw' },
      head: { rx: 0.13, ry: 0.12, rz: 0.12, square: 3.2, neckY: 0.18, neckZ: 0.01, snout: 0, eye: 1.3 },
      ears: { type: 'none', size: 0, tilt: 0 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0, thick: 0, count: 0, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false }, pattern: 'none', glowMarks: false,
      human: { skin: 0xffe2cc, armor: 0xf0b848, armorD: 0xa8681e, cloth: 0xfff6ec, hairLen: 0.26, sword: 0.32 } },
    evo: { wings: { span: 0.48, height: 0.32 }, human: { hairLen: 0.32, sword: 0.42 }, glowMarks: true },
  },
  // ---------------------------------------------------------------- partners (序章三選一; placeholder voxel looks until the art line's sprites)
  // chapter 1 additions (spec 新物種、稀有度與相剋 v1): stand-in looks until the art line's sprites land
  {
    id: 'fluffbun', rarity: 0, habitat: '營地草坡、風鈴丘陵', name: '絨蒲兔', evoName: '嵐絨兔', element: 'wind', gait: 'hop',
    blurb: '圓滾滾的小兔子，耳尖和尾巴是蒲公英絨球，一跳就飄出種子毛。進化後絨球會發光，脖子長出一圈絨毛，身邊繞著一道風。',
    palette: { base: 0xd8ccb0, belly: 0xf4f2ec, dark: 0x5a4e3a, accent: 0xffffff, glow: 0xa8ffe0, eye: 0x1a140c, hard: 0x8ab87a, soft: 0xffffff },
    shiny: { base: 0xc4d4f0, belly: 0xffffff, dark: 0x3a4a6a, accent: 0xfff0ff, glow: 0xffc4ff, eye: 0x141a2a, hard: 0xc890d8, soft: 0xffffff },
    form: { ...QUAD,
      body: { rx: 0.15, ry: 0.14, rz: 0.16, square: 2.0, hipY: 0.16, frontBias: 0 },
      legs: { len: 0.09, thick: 0.05, splay: 0.02, front: 0.09, back: -0.1, feet: 'paw' },
      head: { rx: 0.12, ry: 0.11, rz: 0.11, square: 2.2, neckY: 0.1, neckZ: 0.15, snout: 0.03, eye: 1.3 },
      ears: { type: 'long', size: 0.17, tilt: 0.15 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'bushy', len: 0.1, thick: 0.08, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true }, pattern: 'none', glowMarks: false },
    evo: { body: { rx: 0.18, ry: 0.16, rz: 0.19 }, ears: { size: 0.21 }, tail: { count: 2 }, glowMarks: true },
  },
  {
    id: 'rippleduck', rarity: 0, habitat: '鏡湖溪谷', name: '漣漪鴨', evoName: '潮冠鴨', element: 'water', gait: 'plod',
    blurb: '胖胖的鴨子，背上有一圈圈水波花紋，走路左右搖擺。進化後頭上捲起一道浪花冠，尾巴變成水花。',
    palette: { base: 0x4aa0d8, belly: 0xe2f4ff, dark: 0x1a3a5a, accent: 0xffa838, glow: 0x86ecff, eye: 0x0a1a2a, hard: 0x2a68a8, soft: 0xbfeaff },
    shiny: { base: 0x6cc08a, belly: 0xeef4ee, dark: 0x1a4a2a, accent: 0xffd040, glow: 0xb0ffc8, eye: 0x0a1a10, hard: 0x3a8a5a, soft: 0xd0ffe0 },
    form: { ...QUAD,
      body: { rx: 0.16, ry: 0.14, rz: 0.2, square: 2.0, hipY: 0.14, frontBias: -0.02 },
      legs: { len: 0.08, thick: 0.045, splay: 0.05, front: 0.04, back: -0.04, feet: 'paw' },
      head: { rx: 0.1, ry: 0.1, rz: 0.1, square: 2.4, neckY: 0.18, neckZ: 0.17, snout: 0.08, eye: 1.1 },
      ears: { type: 'none', size: 0, tilt: 0 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'stub', len: 0.06, thick: 0.06, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: false }, pattern: 'stripes', glowMarks: false },
    evo: { body: { rx: 0.19, rz: 0.23 }, back: { type: 'spikes', count: 3, size: 0.08, glow: true }, glowMarks: true },
  },
  {
    id: 'staticmouse', rarity: 0, habitat: '雷石荒原、碎空之緣', name: '靜電絨鼠', evoName: '雷鬃鼠', element: 'thunder', gait: 'trot',
    blurb: '全身的毛都炸開的小鼠，細尾巴尖端一直冒電火花。進化後背上豎起一排發光的雷鬃，尾巴尖變成閃電。',
    palette: { base: 0xb8b0d8, belly: 0xeeedf2, dark: 0x3a305a, accent: 0xffe25a, glow: 0xffe86a, eye: 0x140c24, hard: 0x5a4a8a, soft: 0xf4f0ff },
    shiny: { base: 0xf0c890, belly: 0xf6f3ee, dark: 0x5a3a1a, accent: 0x9af0ff, glow: 0x9af0ff, eye: 0x1a0e04, hard: 0x8a5a2a, soft: 0xfff8ec },
    form: { ...QUAD,
      body: { rx: 0.11, ry: 0.11, rz: 0.15, square: 2.0, hipY: 0.14, frontBias: 0.02 },
      legs: { len: 0.08, thick: 0.035, splay: 0.02, front: 0.09, back: -0.09, feet: 'paw' },
      head: { rx: 0.1, ry: 0.09, rz: 0.1, square: 2.4, neckY: 0.06, neckZ: 0.16, snout: 0.07, eye: 1.2 },
      ears: { type: 'round', size: 0.1, tilt: 0 }, horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'thin', len: 0.3, thick: 0.025, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true }, pattern: 'bolts', glowMarks: false },
    evo: { body: { rx: 0.13, rz: 0.18 }, mane: { fur: true }, horn: { type: 'pair', size: 0.06, glow: true }, glowMarks: true },
  },
  {
    id: 'tideshell', rarity: 1, habitat: '鏡湖溪谷（雨天較多）', name: '潮殼蝸', evoName: '漩殼蝸王', element: 'water', gait: 'plod',
    blurb: '背著螺旋水晶殼的蝸牛，殼的中心有一小池水在轉。進化後螺紋發光，殼上長出晶刺，頭上戴著小小的水晶冠。',
    palette: { base: 0x7a9ab8, belly: 0xc8dcec, dark: 0x1a3050, accent: 0x9ae8ff, glow: 0x7ae0ff, eye: 0x0a1424, hard: 0x1e5a9a, soft: 0xc8dcec },
    shiny: { base: 0xb89ab8, belly: 0xeae2e8, dark: 0x4a1a3a, accent: 0xffc4ec, glow: 0xff9ad8, eye: 0x1a0a14, hard: 0x8a2a6a, soft: 0xf0dcec },
    form: { ...QUAD,
      body: { rx: 0.15, ry: 0.09, rz: 0.26, square: 2.6, hipY: 0.09, frontBias: 0.03 },
      legs: { len: 0.05, thick: 0.06, splay: 0.08, front: 0.12, back: -0.12, feet: 'stump' },
      head: { rx: 0.09, ry: 0.09, rz: 0.1, square: 2.4, neckY: 0.1, neckZ: 0.26, snout: 0, eye: 1.1 },
      ears: { type: 'none', size: 0, tilt: 0 }, horn: { type: 'pair', size: 0.1, glow: false },
      tail: { type: 'stub', len: 0, thick: 0, count: 0, flame: false },
      back: { type: 'shell', count: 1, size: 0.22, tree: false, flowers: 0, glow: true },
      mane: { flame: false, fur: false }, pattern: 'none', glowMarks: false },
    evo: { body: { rx: 0.18, rz: 0.3 }, back: { size: 0.27 }, glowMarks: true },
  },
  {
    id: 'hearthbadger', rarity: 0, habitat: '序章夥伴（野外不出現）', name: '爐芯獾', evoName: '爐甲獾', element: 'fire', gait: 'trot',
    partner: { forms: ['爐芯獾', '爐甲獾', '熔爐獾', '天爐獾王'], evo: PARTNER_EVO },
    blurb: '圓滾滾的小獾，胸口有一顆像提燈芯的火種，尾巴末端冒火星。頑固、護短，總走在隊伍最前面。越打越熱。',
    palette: { base: 0x8c6e5a, belly: 0xf2e4cc, dark: 0x2e2422, accent: 0xd8a040, glow: 0xffa030, eye: 0x2a1408, hard: 0xb4553a, soft: 0xf2e4cc },
    shiny: { base: 0x6a6a78, belly: 0xf0f0f6, dark: 0x22222c, accent: 0x6ab0ff, glow: 0x80c0ff, eye: 0x101020, hard: 0x5a6a9a, soft: 0xf0f0f6 },
    form: {
      ...QUAD,
      body: { rx: 0.17, ry: 0.14, rz: 0.24, square: 2.8, hipY: 0.24, frontBias: 0.06 },
      legs: { len: 0.18, thick: 0.075, splay: 0.03, front: 0.15, back: -0.15, feet: 'paw' },
      head: { rx: 0.14, ry: 0.12, rz: 0.13, square: 2.6, neckY: 0.1, neckZ: 0.26, snout: 0.08, eye: 1 },
      ears: { type: 'round', size: 0.08, tilt: 0 },
      horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'bushy', len: 0.2, thick: 0.08, count: 1, flame: true },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true },
      pattern: 'stripes', glowMarks: false,
    },
    evo: { body: { rx: 0.19, ry: 0.16, rz: 0.27 }, back: { type: 'shell', size: 0.2 }, tail: { len: 0.26 }, glowMarks: true },
  },
  {
    id: 'sproutwing', rarity: 0, habitat: '序章夥伴（野外不出現）', name: '苗翼蜥', evoName: '藤翼蜥', element: 'plant', gait: 'trot',
    partner: { forms: ['苗翼蜥', '藤翼蜥', '森翼龍', '浮森古龍'], evo: PARTNER_EVO },
    blurb: '小蜥蜴，背上一對豆莢做的翅膀，頭頂冒一片嫩芽。安靜、愛曬太陽，會把種子埋在營地。用藤蔓治療隊友、綁住敵人。',
    palette: { base: 0x74b648, belly: 0xf0ecb0, dark: 0x2e5a2a, accent: 0xc8ec7a, glow: 0xfff07a, eye: 0x10200a, hard: 0x9ad04e, soft: 0x3f9a3a },
    shiny: { base: 0xd8b04a, belly: 0xfff0c8, dark: 0x5a3a12, accent: 0xff8aa0, glow: 0xffe080, eye: 0x2a1408, hard: 0xb07a2a, soft: 0xffd27a },
    form: {
      ...QUAD,
      body: { rx: 0.12, ry: 0.09, rz: 0.26, square: 2.4, hipY: 0.17, frontBias: 0.04 },
      legs: { len: 0.13, thick: 0.055, splay: 0.08, front: 0.15, back: -0.15, feet: 'paw' },
      head: { rx: 0.11, ry: 0.09, rz: 0.13, square: 2.4, neckY: 0.08, neckZ: 0.28, snout: 0.09, eye: 1.1 },
      ears: { type: 'none', size: 0, tilt: 0 },
      horn: { type: 'none', size: 0, glow: false },
      tail: { type: 'thin', len: 0.38, thick: 0.05, count: 1, flame: false },
      back: { type: 'spikes', count: 3, size: 0.08, tree: false, flowers: 2, glow: false },
      mane: { flame: false, fur: false },
      pattern: 'spots', glowMarks: false,
    },
    evo: { body: { rz: 0.3, ry: 0.1 }, back: { count: 5, size: 0.11, flowers: 4 }, tail: { len: 0.44 }, glowMarks: true },
  },
  {
    id: 'cloudlamb', rarity: 0, habitat: '序章夥伴（野外不出現）', name: '雲絮羊', evoName: '雷絨羊', element: 'thunder', gait: 'trot',
    partner: { forms: ['雲絮羊', '雷絨羊', '霆角羊', '天穹雷羊'], evo: PARTNER_EVO },
    blurb: '小羊，身上的毛是一團雷雲，角是兩道小閃電。好動、怕寂寞，打雷時會興奮。速度快，常常打出暴擊，連鎖雷能打一群。',
    palette: { base: 0x8a94b8, belly: 0xc4cce2, dark: 0x343850, accent: 0xffe25a, glow: 0xffe25a, eye: 0x1a1a2a, hard: 0x5c6690, soft: 0xeef0f8 },
    shiny: { base: 0x4a4e6a, belly: 0x8a8ea8, dark: 0x16182a, accent: 0x7af0ff, glow: 0x9affff, eye: 0x0a1a20, hard: 0x7af0ff, soft: 0x30344c },
    form: {
      ...QUAD,
      body: { rx: 0.16, ry: 0.15, rz: 0.21, square: 1.8, hipY: 0.28, frontBias: 0 },
      legs: { len: 0.22, thick: 0.05, splay: 0, front: 0.13, back: -0.13, feet: 'hoof' },
      head: { rx: 0.1, ry: 0.1, rz: 0.11, square: 2.2, neckY: 0.14, neckZ: 0.24, snout: 0.06, eye: 1.1 },
      ears: { type: 'long', size: 0.09, tilt: 0.6 },
      horn: { type: 'pair', size: 0.08, glow: true },
      tail: { type: 'stub', len: 0.08, thick: 0.06, count: 1, flame: false },
      back: { type: 'none', count: 0, size: 0, tree: false, flowers: 0, glow: false },
      mane: { flame: false, fur: true },
      pattern: 'bolts', glowMarks: false,
    },
    evo: { body: { rx: 0.19, ry: 0.18, rz: 0.24 }, horn: { size: 0.12 }, glowMarks: true },
  },
];

// 菇林憶歌 (planning 「蘑菇少女任務線」, numbers AO): 蕈音, a special 菌傘仔 with a faded cloth strip on its cap.
// Plant, partner rules (3★ 稀有 young, 4★ 傳說 after 憶歸), can't be released, no ordinary evolution.
// Look (art line): 菌傘仔 body, a crooked blue cloth strip, pale green spots; the girl form is the user's hand-drawn sheet.
{
  const mk = SPECIES.find(s => s.id === 'mushkin')!;
  SPECIES.push({ ...mk, id: 'shino', rarity: 0, habitat: '故事：菇林憶歌', name: '蕈音', evoName: '菌林隱者', element: 'plant',
    partner: { forms: ['蕈音', '菌林隱者', '菌林隱者', '菌林隱者'], evo: [] },
    blurb: '傘帽上綁著一條褪色布條的小蘑菇，只會哼一段沒有歌詞的調子。牠是薇拉在螢菇林養大的孩子。',
    palette: { base: 0x6e5a3e, belly: 0xf2e4cc, dark: 0x3a2a20, accent: 0x7f97b0, glow: 0xb8ffb0, eye: 0x3a2010, hard: 0xa8683e, soft: 0xf4dcc0 },
    shiny: { ...mk.shiny! } });
}

/** Species that can turn up wild, raid the camp or be rolled for anything random (no partners). */
export const WILD_SPECIES = SPECIES.filter(s => !s.partner);

export const LEVELS = [
  { lv: 1, scale: 0.78, evolved: false, aura: false },
  { lv: 2, scale: 0.92, evolved: false, aura: false },
  { lv: 3, scale: 1.1, evolved: true, aura: false },
  { lv: 4, scale: 1.26, evolved: true, aura: true },
] as const;

export function resolveForm(sp: Species, evolved: boolean): Form {
  const f: Form = structuredClone(sp.form);
  if (!evolved) return f;
  const merge = (a: any, b: any) => { for (const k in b) { if (b[k] && typeof b[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; } };
  merge(f, sp.evo);
  return f;
}
