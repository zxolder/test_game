// 指定替補 (planning + numbers, 12/15; replaces v147's automatic bench and the 「當替補」 switch):
// each defence post has 替補 1 / 替補 2, the hero's party has its own 替補 1 / 2. A beast sits in one cell only
// (a post's station counts as a cell too). Only beasts staying at camp can be listed; one that goes out with you
// or to a beacon is taken off. Each sub goes in once a night; the lists stay for the next night.
// Saved as bf.subs: { key: [seed, seed] } — key is a post id (p0…, h45…) or 'team'.

export const TEAM = 'team';
type Lists = Record<string, number[]>;

class SubLists {
  private l: Lists = (() => { try { return JSON.parse(localStorage.getItem('bf.subs') ?? '{}') as Lists; } catch { return {}; } })();
  /** seeds that already went in tonight (cleared at dawn) */
  used = new Set<number>();
  get(key: string): number[] { return (this.l[key] ?? []).slice(0, 2); }
  /** the cell a seed sits in: list key and index (0 / 1) */
  where(seed: number): { key: string; i: number } | undefined {
    for (const [key, a] of Object.entries(this.l)) { const i = a.indexOf(seed); if (i >= 0) return { key, i }; }
  }
  /** put seed into cell i (it leaves any other cell); an empty cell 1 pulls cell 2 up */
  set(key: string, i: number, seed: number) {
    this.drop(seed);
    const a = this.get(key); if (i >= a.length) a.push(seed); else a[i] = seed;
    this.l[key] = a.slice(0, 2); this.save();
  }
  clear(key: string, i: number) { const a = this.get(key); a.splice(i, 1); this.l[key] = a; this.save(); }
  /** swap cell i with its neighbour (d = -1 / +1) */
  move(key: string, i: number, d: number) {
    const a = this.get(key), j = i + d; if (j < 0 || j >= a.length || i >= a.length) return false;
    [a[i], a[j]] = [a[j], a[i]]; this.l[key] = a; this.save(); return true;
  }
  /** take a seed off every list; returns the list it was on */
  drop(seed: number): string | undefined {
    let from: string | undefined;
    for (const [key, a] of Object.entries(this.l)) if (a.includes(seed)) { this.l[key] = a.filter(s => s !== seed); from = key; }
    if (from) this.save(); return from;
  }
  count(key: string) { return this.get(key).length; }
  keys() { return Object.keys(this.l); }
  private save() { try { localStorage.setItem('bf.subs', JSON.stringify(this.l)); } catch { /* ignore */ } }
}
export const subs = new SubLists();

/** can go in as a sub right now: staying at camp, not out on a beacon, not resting or walking, over half health */
export function subOk(m: { stay?: boolean; joined?: boolean; rest?: boolean; away?: unknown; walking?: boolean; post?: unknown; hp: number }, max = 0) {
  return !!m.stay && !m.joined && !m.rest && !m.away && !m.walking && !m.post && m.hp > max * 0.5;
}

/** numbers AM: defence posts, fences, beacons and the commission board open on day 2 */
export const POST_DAY = 2;
