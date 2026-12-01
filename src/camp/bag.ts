import type { Battle } from '../battle/battle';
import { Explore, RES_INFO, Res } from '../world/explore';

// The backpack (I): materials you carry and the dishes you cooked. Dishes are kept until you use them,
// so you can cook in the evening and eat before a fight the next day.

export type Dish = 'soup' | 'skewer' | 'tea';
export const DISH: Record<Dish, { name: string; icon: string; color: string; effect: string }> = {
  soup: { name: '漿果燉湯', icon: '🍲', color: '#ff8a9a', effect: '全隊回復 50% 體力' },
  skewer: { name: '烤肉串', icon: '🍢', color: '#ffb060', effect: '今天戰鬥攻擊 +20%' },
  tea: { name: '晶光茶', icon: '🍵', color: '#a8c8ff', effect: '今天締約成功率 +10%' },
};
const ORDER: Dish[] = ['soup', 'skewer', 'tea'];

export class Bag {
  items: Record<Dish, number> = { soup: 0, skewer: 0, tea: 0 };
  private el = document.createElement('div');
  private btn = document.createElement('button');

  constructor(private explore: Explore, private battle: Battle, private toast: (t: string, c: string) => void) {
    try { Object.assign(this.items, JSON.parse(localStorage.getItem('bf.bag') ?? '{}')); } catch { /* ignore */ }
    this.el.className = 'bag';
    this.btn.className = 'bag-btn'; this.btn.innerHTML = '🎒 背包 <kbd>I</kbd>';
    this.btn.onclick = () => this.toggle();
    document.body.appendChild(this.btn);
    addEventListener('keydown', e => {
      if (e.code === 'KeyI') this.toggle();
      else if (this.open && e.code === 'Escape') this.toggle();
      else if (this.open && /^Digit[1-3]$/.test(e.code)) { e.stopImmediatePropagation(); this.use(ORDER[+e.code.slice(5) - 1]); }
    }, true);
  }

  get open() { return this.el.isConnected; }
  toggle() { if (this.open) this.el.remove(); else { this.render(); document.body.appendChild(this.el); } }

  add(d: Dish, n = 1) { this.items[d] += n; this.save(); if (this.open) this.render(); this.pop(); }
  private save() { try { localStorage.setItem('bf.bag', JSON.stringify(this.items)); } catch { /* ignore */ } }
  private pop() { this.btn.classList.remove('pop'); void this.btn.offsetWidth; this.btn.classList.add('pop'); }

  use(d: Dish) {
    if (!this.items[d]) return this.toast(`背包裡沒有${DISH[d].name}`, '#ff8a7a');
    if (this.battle.active && d !== 'soup') return this.toast('戰鬥中只能喝燉湯', '#ff8a7a');
    if (d === 'skewer' && this.battle.atkBuff > 1) return this.toast('今天已經吃過烤肉串了', '#ff8a7a');
    if (d === 'tea' && this.battle.tempContract > 0) return this.toast('今天已經喝過晶光茶了', '#ff8a7a');
    this.items[d]--; this.save();
    if (d === 'soup') this.battle.healAll(0.5);
    if (d === 'skewer') { this.battle.atkBuff = 1.2; this.battle.renderParty(); }
    if (d === 'tea') this.battle.tempContract = 0.1;
    this.toast(`${DISH[d].icon} 用了${DISH[d].name}：${DISH[d].effect}`, DISH[d].color);
    if (this.open) this.render();
  }

  render() {
    const inv = this.explore.inv, b = this.battle;
    const buffs = [b.atkBuff > 1 ? '攻擊 +20%（烤肉串）' : '', b.tempContract > 0 ? '締約 +10%（晶光茶）' : ''].filter(Boolean);
    this.el.innerHTML = `<h3>背包</h3>
      <div class="sec">素材</div><div class="grid">${(Object.keys(RES_INFO) as Res[]).map(r =>
        `<div class="cell"><i style="background:${RES_INFO[r].color}"></i>${RES_INFO[r].name}<b>${inv[r]}</b></div>`).join('')}</div>
      <div class="sec">料理（按數字使用）</div>${ORDER.map((d, i) =>
        `<div class="opt ${this.items[d] ? '' : 'off'}"><kbd>${i + 1}</kbd><span class="ic">${DISH[d].icon}</span>${DISH[d].name} <b>× ${this.items[d]}</b><small>${DISH[d].effect}</small></div>`).join('')}
      <div class="sec">今天的效果</div><p>${buffs.length ? buffs.join('、') : '沒有'}</p>
      <p><kbd>I</kbd> 關閉</p>`;
  }
}
