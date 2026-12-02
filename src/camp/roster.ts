import { ELEMENT_INFO, RARITY } from '../creatures/species';
import { memberStats, spById, type Battle, type Member } from '../battle/battle';
import type { Beacons } from './beacons';

// 契獸總覽板 (Tab): every contracted beast in three columns — out with you, staying at camp, posted at a
// beacon. Drag a card between 出營 and 留守 to swap (only inside the camp; out in the wild you can only
// look). A posted beast can be recalled from here.

type Col = 'out' | 'stay' | 'away';
const COLS: [Col, string][] = [['out', '出營'], ['stay', '留守'], ['away', '派駐']];

export class Roster {
  private el = document.createElement('div');
  private drag: Member | null = null;

  constructor(private battle: Battle, private beacons: Beacons,
    private camp: { inCamp: boolean; outMax(): number; toast(t: string, c: string): void }) {
    this.el.className = 'roster';
    addEventListener('keydown', e => {
      if (e.code === 'Tab') { e.preventDefault(); this.toggle(); }
      else if (e.code === 'Escape' && this.open) this.toggle();
    });
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-close]')) return this.toggle();
      const r = t.closest('[data-recall]') as HTMLElement | null;
      if (r) { const m = this.battle.party.find(o => o.seed === +r.dataset.recall!); if (m) { this.beacons.recall(m); this.render(); } }
      const sw = t.closest('[data-swap]') as HTMLElement | null;
      if (sw) { const m = this.battle.party.find(o => o.seed === +sw.dataset.swap!); if (m) this.move(m, m.stay ? 'out' : 'stay'); }
    });
    this.el.addEventListener('dragstart', e => {
      const c = (e.target as HTMLElement).closest('[data-seed]') as HTMLElement | null;
      this.drag = c ? this.battle.party.find(o => o.seed === +c.dataset.seed!) ?? null : null;
    });
    this.el.addEventListener('dragover', e => { if ((e.target as HTMLElement).closest('[data-col]')) e.preventDefault(); });
    this.el.addEventListener('drop', e => {
      const col = ((e.target as HTMLElement).closest('[data-col]') as HTMLElement | null)?.dataset.col as Col | undefined;
      if (this.drag && col) this.move(this.drag, col);
      this.drag = null;
    });
  }

  get open() { return this.el.isConnected; }
  toggle() { if (this.open) this.el.remove(); else { this.render(); document.body.appendChild(this.el); } }

  private where(m: Member): Col { return m.away ? 'away' : m.stay ? 'stay' : 'out'; }

  private move(m: Member, to: Col) {
    const from = this.where(m);
    if (from === to) return;
    if (to === 'away' || from === 'away') return this.camp.toast('派駐要在野外的採集點設定；要叫回來請按「召回」', '#ffd27a');
    if (!this.camp.inCamp) return this.camp.toast('在營地裡才能調整出營名單，野外只能查看', '#ffd27a');
    const out = this.battle.party.filter(o => !o.stay).length;
    if (to === 'out' && out >= this.camp.outMax()) return this.camp.toast(`出營最多 ${this.camp.outMax()} 隻（派駐中的也算）`, '#ff8a7a');
    if (to === 'stay' && out <= 1) return this.camp.toast('至少要帶 1 隻出營', '#ff8a7a');
    m.stay = to === 'stay'; this.battle.save(); this.battle.renderParty(); this.render();
  }

  private status(m: Member) {
    if (m.away) return this.beacons.info(m);
    if (m.hp <= 0) return '倒下了，回營火睡一覺';
    return m.stay ? '在契獸小屋休息' : '跟在你身邊';
  }

  render() {
    const party = this.battle.party, out = party.filter(o => !o.stay).length, lock = !this.camp.inCamp;
    const card = (m: Member) => {
      const sp = spById(m.sp), el = ELEMENT_INFO[sp.element], r = RARITY[sp.rarity ?? 0], s = memberStats(m);
      const col = this.where(m);
      return `<div class="card" draggable="${!lock && col !== 'away'}" data-seed="${m.seed}">
        <i class="dot" style="background:${el.color}"></i>
        <div class="main"><b>${m.c.name}</b> <small>Lv${m.lv}</small> <span class="el" style="--c:${el.color}">${el.name}</span><span class="el" style="--c:${r.color}">${r.name}</span>
          <div class="hp"><i style="width:${Math.max(0, m.hp / s.max) * 100}%"></i></div><div class="st">${this.status(m)}</div></div>
        ${col === 'away' ? `<button data-recall="${m.seed}" title="收穫減半，牠自己走回營地">召回</button>` : lock ? '' : `<button data-swap="${m.seed}">${col === 'out' ? '留守' : '出營'}</button>`}
      </div>`;
    };
    this.el.innerHTML = `<header><h3>契獸總覽</h3><span>出營 ${out} / ${this.camp.outMax()} 隻${lock ? ' · 野外只能查看' : ' · 拖曳或按按鈕換人'}</span><button class="x" data-close>✕</button></header>
      <div class="cols">${COLS.map(([c, name]) => {
        const list = party.filter(m => this.where(m) === c);
        return `<div class="col" data-col="${c}"><h4>${name} <small>${list.length}</small></h4>${list.map(card).join('') || '<p class="empty">（空）</p>'}</div>`;
      }).join('')}</div><footer><kbd>Tab</kbd> 開關</footer>`;
  }
}
