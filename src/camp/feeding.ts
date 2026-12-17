// 契獸每日吃漿果 (planning spec v1, 12/14; amounts numbers AG–AH 12/15): every contracted beast eats at 06:00 from day 2.
// Short of berries: the party out with you first, then the beasts on defence posts, then everyone else (overview
// order); 「優先餵食」 beasts go before all of them. Unfed: 飢餓 −15% attack and max health, −30% from the second
// day in a row (the floor; nobody dies). A beast can have a dish for breakfast instead: +5% to everything that day,
// +10% when it is its favourite.
import { dishDef, dishId, favOf } from '../cooking';

export interface Eater { sp: string; lv: number; nick?: string; stay?: boolean; hungry?: number; half?: boolean; feast?: number; feedFirst?: boolean; meal?: string; c: { name: string } }

/** stat multipliers: hunger on attack and max health (half-fed counts as −15% and never stacks), a dish breakfast on everything */
export const hungerMul = (m: { hungry?: number; half?: boolean }) => m.hungry ? (m.hungry >= 2 ? 0.7 : 0.85) : m.half ? 0.85 : 1;
export const feastMul = (m: { feast?: number }) => 1 + (m.feast ?? 0);

/** 每日食量 (numbers AG): 1, +1 from Lv5, +1 from Lv10, +1 for 少見 and up */
export const portions = (m: { lv: number }, rar: number) => 1 + (m.lv >= 5 ? 1 : 0) + (m.lv >= 10 ? 1 : 0) + (rar >= 1 ? 1 : 0);
/** 稀有以上 eat 蜜漿果 or dishes (numbers AH); partners get a pass on days 1–3 */
export const picky = (rar: number, partner: boolean, day: number) => rar >= 2 && !(partner && day <= 3);

export interface Need { berry: number; fine: number }
/** tomorrow's bill: plain berries, and the portions that should be 蜜漿果 / dishes (a chosen dish in stock covers one) */
export function needs(party: Eater[], rar: (m: Eater) => number, partner: (m: Eater) => boolean, day: number, dishes: (id: string) => number): Need {
  const used = new Map<string, number>(), out: Need = { berry: 0, fine: 0 };
  for (const m of party) {
    let n = portions(m, rar(m));
    if (m.meal) { const k = dishId(m.meal), u = used.get(k) ?? 0; if (dishes(k) > u) { used.set(k, u + 1); n--; } }
    if (picky(rar(m), partner(m), day)) out.fine += n; else out.berry += n;
  }
  return out;
}

export interface FeedResult { berries: number; honey: number; dishes: string[]; /** who had a dish for breakfast, and whether it was its favourite (羈絆 AR) */ meals: { m: Eater; fav: boolean }[]; hungry: Eater[]; half: Eater[]; left: number; honeyLeft: number }

/**
 * Feed everyone. `onPost` says which beasts stand on a defence post; `berry` / `honey` / `dish` read and spend the
 * stores (the resource stock first, then the bag's 蜜漿果). A beast that can't get its whole portion eats nothing
 * (the berries go to the next one) and goes hungry; a picky one fed partly on plain berries is half-fed.
 */
export function feedAll(party: Eater[], onPost: (m: Eater) => boolean, rar: (m: Eater) => number, partner: (m: Eater) => boolean, day: number, st: {
  berry(): number; spendBerry(): void; honey(): number; spendHoney(): void; dish(id: string): number; spendDish(id: string): void;
}): FeedResult {
  const rank = (m: Eater) => (m.feedFirst ? 0 : 3) + (!m.stay ? 0 : onPost(m) ? 1 : 2);
  const order = party.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map(o => o.m);
  const out: FeedResult = { berries: 0, honey: 0, dishes: [], meals: [], hungry: [], half: [], left: 0, honeyLeft: 0 };
  for (const m of order) {
    m.feast = undefined; m.half = undefined;
    const r = rar(m), need = portions(m, r), fine = picky(r, partner(m), day);
    const dish = m.meal && st.dish(dishId(m.meal)) > 0 ? 1 : 0, rest = need - dish;
    // what it would eat: picky ones take 蜜漿果 first and plain berries only to fill up; others plain first
    const hb = fine ? Math.min(st.honey(), rest) : Math.max(0, Math.min(st.honey(), rest - st.berry()));
    const pb = rest - hb;
    if (pb > st.berry()) { m.hungry = Math.min(2, (m.hungry ?? 0) + 1); out.hungry.push(m); continue; }
    if (dish) { st.spendDish(dishId(m.meal!)); m.feast = favOf(m.sp)?.id === m.meal ? 0.1 : 0.05; out.meals.push({ m, fav: favOf(m.sp)?.id === m.meal }); out.dishes.push(`${m.nick ?? m.c.name} 吃了${dishDef(m.meal!)?.name ?? '料理'}`); }
    for (let i = 0; i < hb; i++) st.spendHoney();
    for (let i = 0; i < pb; i++) st.spendBerry();
    out.honey += hb; out.berries += pb; m.hungry = undefined;
    if (fine && pb > 0) { m.half = true; out.half.push(m); }
  }
  out.left = st.berry(); out.honeyLeft = st.honey();
  return out;
}

// a pixel-ish empty bowl: rim, dark inside, body, foot
const BOWL = '<path d="M1 6h14v1H1z" fill="#f3e3c0"/><path d="M2 7h12l-1 3-2 2H5L3 10z" fill="#c9884a"/><path d="M3 7h10v1H3z" fill="#3a2414"/><path d="M6 12h4v2H6z" fill="#8a5a30"/><path d="M2 7h1v2H2z" fill="#e0a868"/>';
/** the empty bowl: party panel, data card, post nameplate */
export function bowlHTML(m: { hungry?: number; half?: boolean; feast?: number }, px = 14) {
  if (!m.hungry && m.half) return `<svg class="bowl half" viewBox="0 0 16 16" width="${px}" height="${px}" aria-label="半飽"><title>半飽：稀有以上的契獸只吃到普通漿果，今天攻擊、最大生命 −15%（不會累計）。給牠蜜漿果或料理就恢復</title>${BOWL}</svg>`;
  if (m.hungry) return `<svg class="bowl" viewBox="0 0 16 16" width="${px}" height="${px}" aria-label="飢餓"><title>飢餓：今天沒吃到漿果，攻擊、最大生命 −${m.hungry >= 2 ? 30 : 15}%${m.hungry >= 2 ? '（連續 2 天以上）' : ''}。明早吃到就恢復</title>${BOWL}</svg>`;
  if (m.feast) return `<span class="feast" title="吃了料理早餐：全能力 +${Math.round(m.feast * 100)}%（今天）">🍲</span>`;
  return '';
}
