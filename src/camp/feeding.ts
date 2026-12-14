// 契獸每日吃漿果 (planning spec v1, 12/14): every contracted beast eats one berry at 06:00 from day 2.
// Short of berries: the party out with you first, then the beasts on defence posts, then everyone else (overview
// order); 「優先餵食」 beasts go before all of them. Unfed: 飢餓 −15% attack and max health, −30% from the second
// day in a row (the floor; nobody dies). A beast can have a dish for breakfast instead: +5% to everything that day,
// +10% when it is its favourite.
import { dishDef, dishId, favOf } from '../cooking';

export interface Eater { sp: string; nick?: string; stay?: boolean; hungry?: number; feast?: number; feedFirst?: boolean; meal?: string; c: { name: string } }

/** stat multipliers: hunger on attack and max health, a dish breakfast on everything */
export const hungerMul = (m: { hungry?: number }) => !m.hungry ? 1 : m.hungry >= 2 ? 0.7 : 0.85;
export const feastMul = (m: { feast?: number }) => 1 + (m.feast ?? 0);

/** what it costs tomorrow: beasts whose dish breakfast is in stock skip the berry */
export function berriesNeeded(party: Eater[], dishes: (id: string) => number) {
  const want = new Map<string, number>(); let n = 0;
  for (const m of party) {
    if (m.meal) { const k = dishId(m.meal), used = want.get(k) ?? 0; if (dishes(k) > used) { want.set(k, used + 1); continue; } }
    n++;
  }
  return n;
}

export interface FeedResult { berries: number; honey: number; dishes: string[]; hungry: Eater[]; left: number }

/**
 * Feed everyone. `onPost` says which beasts stand on a defence post; `berry` / `honey` / `dish` read and spend the
 * stores (the resource stock first, then the bag's 蜜漿果).
 */
export function feedAll(party: Eater[], onPost: (m: Eater) => boolean, st: {
  berry(): number; spendBerry(): void; honey(): number; spendHoney(): void; dish(id: string): number; spendDish(id: string): void;
}): FeedResult {
  const rank = (m: Eater) => (m.feedFirst ? 0 : 3) + (!m.stay ? 0 : onPost(m) ? 1 : 2);
  const order = party.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map(o => o.m);
  const out: FeedResult = { berries: 0, honey: 0, dishes: [], hungry: [], left: 0 };
  for (const m of order) {
    m.feast = undefined;
    if (m.meal && st.dish(dishId(m.meal)) > 0) {
      st.spendDish(dishId(m.meal)); m.hungry = undefined;
      m.feast = favOf(m.sp)?.id === m.meal ? 0.1 : 0.05;
      out.dishes.push(`${m.nick ?? m.c.name} 吃了${dishDef(m.meal)?.name ?? '料理'}`);
      continue;
    }
    if (st.berry() > 0) { st.spendBerry(); out.berries++; m.hungry = undefined; continue; }
    if (st.honey() > 0) { st.spendHoney(); out.honey++; m.hungry = undefined; continue; }
    m.hungry = Math.min(2, (m.hungry ?? 0) + 1); out.hungry.push(m);
  }
  out.left = st.berry() + st.honey();
  return out;
}

// a pixel-ish empty bowl: rim, dark inside, body, foot
const BOWL = '<path d="M1 6h14v1H1z" fill="#f3e3c0"/><path d="M2 7h12l-1 3-2 2H5L3 10z" fill="#c9884a"/><path d="M3 7h10v1H3z" fill="#3a2414"/><path d="M6 12h4v2H6z" fill="#8a5a30"/><path d="M2 7h1v2H2z" fill="#e0a868"/>';
/** the empty bowl: party panel, data card, post nameplate */
export function bowlHTML(m: { hungry?: number; feast?: number }, px = 14) {
  if (m.hungry) return `<svg class="bowl" viewBox="0 0 16 16" width="${px}" height="${px}" aria-label="飢餓"><title>飢餓：今天沒吃到漿果，攻擊、最大生命 −${m.hungry >= 2 ? 30 : 15}%${m.hungry >= 2 ? '（連續 2 天以上）' : ''}。明早吃到就恢復</title>${BOWL}</svg>`;
  if (m.feast) return `<span class="feast" title="吃了料理早餐：全能力 +${Math.round(m.feast * 100)}%（今天）">🍲</span>`;
  return '';
}
