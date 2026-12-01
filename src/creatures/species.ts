// Species are hand-designed parameter sets; individuals are seeded variations of them.
// Silhouette first (body proportions, ears, horns, tail, back), element second (colours, glow, particles).

export type Element = 'fire' | 'plant' | 'thunder' | 'dark' | 'light';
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
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export const ELEMENT_INFO: Record<Element, { name: string; color: string }> = {
  fire: { name: '火', color: '#ff7a3a' },
  plant: { name: '植物', color: '#6cc04a' },
  thunder: { name: '雷', color: '#ffd23a' },
  dark: { name: '暗', color: '#a98aff' },
  light: { name: '光', color: '#ffe7a0' },
};

const QUAD = { plan: 'quad' as Plan, arms: { len: 0, thick: 0 }, wings: { span: 0, height: 0 }, cap: { size: 0 }, hover: 0 };

export const SPECIES: Species[] = [
  {
    id: 'emberfox', name: '焰尾狐', evoName: '熾焰天狐', element: 'fire', gait: 'trot',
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
    id: 'mossshell', name: '苔甲龜', evoName: '森冠巨龜', element: 'plant', gait: 'plod',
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
    id: 'voltrhino', name: '雷角犀', evoName: '霆王犀', element: 'thunder', gait: 'stomp',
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
    id: 'mushkin', name: '菌傘仔', evoName: '菌林隱者', element: 'dark', gait: 'hop',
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
    id: 'dawnwing', name: '曦羽雛', evoName: '曦光天凰', element: 'light', gait: 'fly',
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
];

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
