// 圖鑑 records (spec 新物種、稀有度與相剋 v1): which species you have seen (fought, or within 14 m), contracted,
// and how many you knocked out / contracted. Saved as bf.dex; old saves start from the beasts already owned.
import { SPECIES } from './creatures/species';

interface Dex { seen: string[]; got: string[]; ko: Record<string, number>; tamed: Record<string, number>; /** species contracted shiny (異色) at least once */ shiny?: string[] }
const KEY = 'bf.dex';
let d: Dex | null = null;
function load(): Dex {
  if (d) return d;
  try { d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { d = null; }
  if (!d) {
    // first run on an old save: everything owned or ever contracted (chapter record) counts as contracted
    const own = new Set<string>();
    try { for (const m of JSON.parse(localStorage.getItem('bf.party') ?? '[]')) own.add(m.sp); } catch { /* ignore */ }
    try { for (const s of JSON.parse(localStorage.getItem('bf.ch1q') ?? '{}').species ?? []) own.add(s); } catch { /* ignore */ }
    d = { seen: [...own], got: [...own], ko: {}, tamed: {} };
    save();
  }
  return d;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ } }
/** 0 not seen · 1 seen · 2 contracted */
export function dexState(sp: string) { const x = load(); return x.got.includes(sp) ? 2 : x.seen.includes(sp) ? 1 : 0; }
export function dexSee(sp: string) { const x = load(); if (!x.seen.includes(sp)) { x.seen.push(sp); save(); } }
export function dexGot(sp: string) { const x = load(); dexSee(sp); if (!x.got.includes(sp)) x.got.push(sp); x.tamed[sp] = (x.tamed[sp] ?? 0) + 1; save(); }
export function dexKo(sp: string) { const x = load(); dexSee(sp); x.ko[sp] = (x.ko[sp] ?? 0) + 1; save(); }
/** 異色 contracted: lights the species' shiny cell; the first one of a species gives a 紋章碎片 (emblem.ts) */
export function dexShiny(sp: string) { const x = load(); x.shiny ??= []; if (!x.shiny.includes(sp)) { x.shiny.push(sp); save(); } }
export const dexShinyHas = (sp: string) => (load().shiny ?? []).includes(sp);
export const dexShinyList = () => [...(load().shiny ?? [])];
export const dexKoN = (sp: string) => load().ko[sp] ?? 0;
export const dexTamedN = (sp: string) => load().tamed[sp] ?? 0;
/** wild species contracted (partners don't count) */
export const dexGotCount = () => load().got.filter(id => SPECIES.some(s => s.id === id && !s.partner)).length;
