import { noteDrop } from '../battle/result';
import { dockPop } from '../core/dock';
import { addBond, type Battle } from '../battle/battle';
import { Explore, RES_INFO, Res } from '../world/explore';
import { iconURL } from './icons';
import { itemDef } from '../items';

// The backpack (I): materials you carry and the dishes you cooked. Dishes are kept until you use them,
// so you can cook in the evening and eat before a fight the next day.

export type Dish = 'soup' | 'skewer' | 'tea';
export const DISH: Record<Dish, { name: string; icon: string; color: string; effect: string; desc: string }> = {
  soup: { name: '漿果燉湯', icon: '', color: '#ff8a9a', effect: '全隊回復 50% 體力', desc: '用三顆漿果慢慢燉出的甜湯。戰鬥中也能喝。' },
  skewer: { name: '烤肉串', icon: '', color: '#ffb060', effect: '今天戰鬥攻擊 +20%', desc: '炭火烤得滋滋作響。吃了一整天都有力氣，效果到隔天早上。' },
  tea: { name: '晶光茶', icon: '', color: '#a8c8ff', effect: '今天締約成功率 +10%', desc: '泡進碎晶石的茶，喝了心神清明，契獸比較願意聽你說話。' },
};
const RES_DESC: Record<Res, string> = {
  wood: '蓋建築、做火把（2）和柵欄（2）。', stone: '升級建築、在鍛造爐打護符。',
  berry: '做料理的主材料，締約時也要用 1 顆當供品。', crystal: '打護符、泡晶光茶、做歸巢羽（1）。離營地越遠掉得越多。',
};
type Slot = { kind: 'res'; id: Res } | { kind: 'dish'; id: Dish } | { kind: 'loot'; id: string };
const FIXED: Slot[] = [
  { kind: 'res', id: 'wood' }, { kind: 'res', id: 'stone' }, { kind: 'res', id: 'berry' }, { kind: 'res', id: 'crystal' },
  { kind: 'dish', id: 'soup' }, { kind: 'dish', id: 'skewer' }, { kind: 'dish', id: 'tea' },
];
const ORDER: Dish[] = ['soup', 'skewer', 'tea'];
/** bag tabs: 全部 and one per kind of thing */
type Cat = 'all' | 'res' | 'food' | 'ing' | 'mat' | 'gem' | 'key';
const CATS: [Cat, string][] = [['all', '全部'], ['res', '資源'], ['food', '料理'], ['ing', '食材'], ['mat', '素材'], ['gem', '結晶與核'], ['key', '道具']];
const KEY_ITEMS = new Set(['homefeather', 'isleheart']);
const catOf = (sl: Slot): Cat => sl.kind === 'res' ? 'res' : sl.kind === 'dish' || sl.id.startsWith('dish_') ? 'food' : sl.id.startsWith('ing_') ? 'ing'
  : sl.id.startsWith('cr_') || sl.id.startsWith('core_') || sl.id === 'purecrystal' || sl.id === 'fogshard' ? 'gem' : KEY_ITEMS.has(sl.id) ? 'key' : 'mat';

export class Bag {
  items: Record<Dish, number> = { soup: 0, skewer: 0, tea: 0 };
  /** Materials dropped by beasts (fur, crystals, cores…). */
  loot: Record<string, number> = {};
  /** How many of one thing the bag holds; set by the camp from the storehouse level. */
  cap: () => number = () => 20;
  private cat: Cat = 'all';
  /** what the open tab shows, grouped by kind (全部: kinds in tab order) */
  private get slots(): Slot[] {
    const all: Slot[] = [...FIXED, ...Object.keys(this.loot).filter(k => this.loot[k] > 0).sort((a, b) => itemDef(a).name.localeCompare(itemDef(b).name, 'zh-Hant')).map(id => ({ kind: 'loot' as const, id }))];
    const order = CATS.map(c => c[0]);
    return (this.cat === 'all' ? all.sort((a, b) => order.indexOf(catOf(a)) - order.indexOf(catOf(b))) : all.filter(sl => catOf(sl) === this.cat));
  }
  private allSlots(): Slot[] { const c = this.cat; this.cat = 'all'; const a = this.slots; this.cat = c; return a; }
  private el = document.createElement('div');
  private btn = document.createElement('button');
  private sel = 0;

  constructor(private explore: Explore, private battle: Battle, private toast: (t: string, c: string) => void) {
    try { Object.assign(this.items, JSON.parse(localStorage.getItem('bf.bag') ?? '{}')); this.loot = JSON.parse(localStorage.getItem('bf.loot') ?? '{}'); } catch { /* ignore */ }
    this.el.className = 'bag';
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement, slot = t.closest('[data-slot]') as HTMLElement | null;
      if (slot) { this.sel = +slot.dataset.slot!; this.render(); }
      const tab = t.closest('[data-cat]') as HTMLElement | null; if (tab) { this.cat = tab.dataset.cat as Cat; this.sel = 0; this.render(); }
      if (t.closest('[data-use]')) { const sl = this.slots[this.sel]; if (sl?.kind === 'dish') this.use(sl.id); }
      if (t.closest('[data-close]')) this.toggle();
    });
    this.btn.className = 'bag-btn'; this.btn.innerHTML = `<img src="${iconURL('berry', 2)}" alt="">背包 <kbd>I</kbd>`;
    this.btn.onclick = () => this.toggle();
    // the bottom dock (src/core/dock.ts) is the bag button now; this one stays detached
    addEventListener('keydown', e => {
      if (e.code === 'KeyI') this.toggle();
      else if (this.open && e.code === 'Escape') this.toggle();
      else if (this.open && /^Digit[1-3]$/.test(e.code)) { e.stopImmediatePropagation(); this.use(ORDER[+e.code.slice(5) - 1]); }
      else if (this.open && /^Arrow(Left|Right|Up|Down)$/.test(e.code)) {
        e.preventDefault(); e.stopImmediatePropagation();
        const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.code as 'ArrowLeft'] ?? 0;
        this.sel = Math.max(0, Math.min(this.slots.length - 1, this.sel + d)); this.render();
      } else if (this.open && e.code === 'Enter') { e.stopImmediatePropagation(); const sl = this.slots[this.sel]; if (sl?.kind === 'dish') this.use(sl.id); }
    }, true);
  }

  get open() { return this.el.isConnected; }
  toggle() { if (this.open) this.el.remove(); else { this.render(); document.body.appendChild(this.el); } }

  take(d: Dish) { if (this.items[d] > 0) { this.items[d]--; this.save(); if (this.open) this.render(); } }
  add(d: Dish, n = 1) { this.items[d] = Math.min(this.cap(), this.items[d] + n); this.save(); if (this.open) this.render(); this.pop(); }
  /** Add dropped materials; returns how many actually fit. */
  addLoot(id: string, n: number) {
    const have = this.loot[id] ?? 0, got = Math.max(0, Math.min(n, this.cap() - have));
    this.loot[id] = have + got; this.save(); if (this.open) this.render(); if (got) this.pop(); noteDrop(id, got);
    return got;
  }
  spendLoot(id: string, n: number) { this.loot[id] = Math.max(0, (this.loot[id] ?? 0) - n); this.save(); if (this.open) this.render(); }
  /** Use up one of something in the bag; false if there is none. */
  takeLoot(id: string) { if (!(this.loot[id] ?? 0)) return false; this.loot[id]--; this.save(); if (this.open) this.render(); return true; }
  private save() { try { localStorage.setItem('bf.bag', JSON.stringify(this.items)); localStorage.setItem('bf.loot', JSON.stringify(this.loot)); } catch { /* ignore */ } }
  private pop() { dockPop('KeyI'); }

  use(d: Dish) {
    if (!this.items[d]) return this.toast(`背包裡沒有${DISH[d].name}`, '#ff8a7a');
    if (this.battle.active && d !== 'soup') return this.toast('戰鬥中只能喝燉湯', '#ff8a7a');
    if (d === 'skewer' && this.battle.atkBuff > 1) return this.toast('今天已經吃過烤肉串了', '#ff8a7a');
    if (d === 'tea' && this.battle.tempContract > 0) return this.toast('今天已經喝過晶光茶了', '#ff8a7a');
    this.items[d]--; this.save();
    // sharing a meal: +2 bond for everyone out with you
    for (const m of this.battle.party) if (!m.stay) addBond(m, 2);
    this.battle.save();
    if (d === 'soup') this.battle.healAll(0.5);
    if (d === 'skewer') { this.battle.atkBuff = 1.2; this.battle.renderParty(); }
    if (d === 'tea') this.battle.tempContract = 0.1;
    this.toast(`用了${DISH[d].name}：${DISH[d].effect}`, DISH[d].color);
    if (this.open) this.render();
  }

  render() {
    const inv = this.explore.inv, b = this.battle, slots = this.slots, cap = this.cap();
    const count = (sl: Slot) => sl.kind === 'res' ? inv[sl.id] : sl.kind === 'dish' ? this.items[sl.id] : this.loot[sl.id] ?? 0;
    const icon = (sl: Slot, sc = 4) => sl.kind === 'loot' ? iconURL(itemDef(sl.id).icon, sc, itemDef(sl.id).tint) : iconURL(sl.id, sc);
    this.sel = Math.max(0, Math.min(this.sel, slots.length - 1));
    const all = this.allSlots(), tabs = `<nav class="btabs">${CATS.map(([c, nm]) => { const k = c === 'all' ? all.filter(x => count(x) > 0).length : all.filter(x => catOf(x) === c && count(x) > 0).length; return `<button data-cat="${c}" class="${this.cat === c ? 'on' : ''}">${nm}${k ? ` <small>${k}</small>` : ''}</button>`; }).join('')}</nav>`;
    const cells = Array.from({ length: Math.max(15, Math.ceil(slots.length / 5) * 5) }, (_, i) => {
      const sl = slots[i];
      if (!sl) return '<div class="slot empty"></div>';
      const n = count(sl);
      return `<div class="slot ${i === this.sel ? 'on' : ''} ${n ? '' : 'zero'} ${n >= cap ? 'full' : ''}" data-slot="${i}"><img src="${icon(sl)}" alt=""><b>${n}</b></div>`;
    }).join('');
    const sl = slots[this.sel];
    if (!sl) { this.el.innerHTML = `<header><h3>背包</h3><span>這一類還沒有東西</span><button class="x" data-close>✕</button></header>${tabs}<div class="body"><div class="slots">${cells}</div><div class="detail"><p class="none">這一類目前是空的</p></div></div>`; return; }
    const n = count(sl);
    const name = sl.kind === 'res' ? RES_INFO[sl.id].name : sl.kind === 'dish' ? DISH[sl.id].name : itemDef(sl.id).name;
    const detail = sl.kind === 'res' ? `<span class="tag">資源</span><p>${RES_DESC[sl.id]}</p>`
      : sl.kind === 'loot' ? `<span class="tag drop">${CATS.find(c => c[0] === catOf(sl))![1]}</span><p>${itemDef(sl.id).desc}</p>`
      : `<span class="tag dish">料理</span><p>${DISH[sl.id].desc}</p><div class="eff">${DISH[sl.id].effect}</div>
         <button class="use" data-use ${n ? '' : 'disabled'}>使用 <kbd>E</kbd></button>`;
    const buffs = [b.atkBuff > 1 ? '<span class="chip" style="--c:#ffb060">攻擊 +20%</span>' : '', b.tempContract > 0 ? '<span class="chip" style="--c:#a8c8ff">締約 +10%</span>' : ''].filter(Boolean).join('');
    this.el.innerHTML = `<header><h3>背包</h3><span>${slots.filter(s => count(s) > 0).length} 種道具 · 每種最多 ${cap} 個（倉庫升級可加）</span><button class="x" data-close>✕</button></header>${tabs}
      <div class="body"><div class="slots">${cells}</div>
        <div class="detail"><div class="big"><img src="${icon(sl, 6)}" alt=""><b>× ${n}</b></div><h4>${name}</h4>${detail}</div></div>
      <footer><span>今天生效：</span>${buffs || '<span class="none">沒有</span>'}<span class="keys"><kbd>←→↑↓</kbd> 選擇 · <kbd>E</kbd> 使用 · <kbd>I</kbd> 關閉</span></footer>`;
  }
}
