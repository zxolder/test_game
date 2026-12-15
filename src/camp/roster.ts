import { ELEMENT_INFO, RARITY } from '../creatures/species';
import { bowlHTML } from './feeding';
import { DISHES, dishDef, dishId, favOf } from '../cooking';
import { openDex } from './dexView';
import { aptitude, gradeOf, hearts, memberStats, rarOf, roleTag, spById, type Battle, type Member } from '../battle/battle';
import { JOBS } from './jobs';
import type { Beacons } from './beacons';
import type { BeastCard } from './beastCard';

// 契獸總覽板 (Tab): every contracted beast in three columns — out with you, staying at camp, posted at a
// beacon. Drag a card between 出營 and 留守 to swap (only inside the camp; out in the wild you can only
// look). A posted beast can be recalled from here.

type Col = 'out' | 'stay' | 'away';
const COLS: [Col, string][] = [['out', '出營'], ['stay', '留守'], ['away', '派駐']];

/** test-only controls show with ?dev in the address */
const DEV = /[?&]dev\b/.test(location.search);
export class Roster {
  private el = document.createElement('div');
  private drag: Member | null = null;
  /** a beast waiting to trade places with one in the other column (both columns full) */
  private pick: Member | null = null;
  card?: BeastCard;

  constructor(private battle: Battle, private beacons: Beacons,
    private camp: { inCamp: boolean; outMax(): number; stayMax(): number; lv: Record<string, number>; toast(t: string, c: string): void; bag: { loot: Record<string, number> } }) {
    this.el.className = 'roster';
    addEventListener('keydown', e => {
      if (e.code === 'Tab') { e.preventDefault(); this.toggle(); }
      else if (e.code === 'Escape' && this.open && !this.card?.open) this.toggle();
    });
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-close]')) return this.toggle();
      if (t.closest('[data-reset]')) { this.battle.resetLevels(); return this.render(); }
      const r = t.closest('[data-recall]') as HTMLElement | null;
      if (r) { const m = this.battle.party.find(o => o.seed === +r.dataset.recall!); if (m) { this.beacons.recall(m); this.render(); } }
      const sw = t.closest('[data-swap]') as HTMLElement | null;
      if (sw) { const m = this.battle.party.find(o => o.seed === +sw.dataset.swap!); if (m) { if (this.pick && this.pick !== m && !!this.pick.stay !== !!m.stay) this.swap(this.pick, m); else if (this.pick === m) { this.pick = null; this.render(); } else this.move(m, m.stay ? 'out' : 'stay'); } }
      const wk = t.closest('[data-work]') as HTMLElement | null;
      if (wk) { const m = this.battle.party.find(o => o.seed === +wk.dataset.work!); if (m) { if (m.job) this.setJob(m, undefined); else { const j = JOBS.find(o => o.els.includes(spById(m.sp).element) && (this.camp.lv[o.id] ?? 0) > 0 && !this.battle.party.some(x => x.job === o.id)); if (j) this.setJob(m, j.id); else this.camp.toast('沒有適合牠屬性、而且空著的工位', '#ffd27a'); } } }
      const dx = t.closest('[data-dex]') as HTMLElement | null; if (dx) { openDex(dx.dataset.dex); return; }
      const sb = t.closest('[data-sub]') as HTMLElement | null;
      if (sb) { const m = this.battle.party.find(o => o.seed === +sb.dataset.sub!); if (m) { m.nosub = !m.nosub || undefined; this.battle.save(); this.render(); } return; }
      // 每日吃漿果: 「優先餵食」 and the breakfast (berry, or a dish from the bag; cycles through what is in stock)
      const fd = t.closest('[data-feed]') as HTMLElement | null;
      if (fd) { const m = this.battle.party.find(o => o.seed === +fd.dataset.feed!); if (m) { m.feedFirst = !m.feedFirst || undefined; this.battle.save(); this.render(); } return; }
      const ml = t.closest('[data-meal]') as HTMLElement | null;
      if (ml) {
        const m = this.battle.party.find(o => o.seed === +ml.dataset.meal!); if (!m) return;
        const opts = [undefined, ...DISHES.filter(d => (this.camp.bag.loot[dishId(d.id)] ?? 0) > 0 || d.id === m.meal).map(d => d.id)];
        if (opts.length < 2) { this.camp.toast('背包裡沒有料理（營火可以做）', '#ffd27a'); return; }
        m.meal = opts[(opts.indexOf(m.meal) + 1) % opts.length]; this.battle.save(); this.render(); return;
      }
      const un = t.closest('[data-unjob]') as HTMLElement | null;
      if (un) { const m = this.battle.party.find(o => o.job === un.dataset.unjob); if (m) this.setJob(m, undefined); }
      // click a card (not one of its buttons): open its data card
      const cd = t.closest('.card[data-seed]') as HTMLElement | null;
      if (cd && !t.closest('button')) { const m = this.battle.party.find(o => o.seed === +cd.dataset.seed!); if (m) this.card?.show(m); }
    });
    this.el.addEventListener('dragstart', e => {
      const c = (e.target as HTMLElement).closest('[data-seed]') as HTMLElement | null;
      this.drag = c ? this.battle.party.find(o => o.seed === +c.dataset.seed!) ?? null : null;
    });
    this.el.addEventListener('dragover', e => { if ((e.target as HTMLElement).closest('[data-col],[data-job]')) e.preventDefault(); });
    this.el.addEventListener('drop', e => {
      const col = ((e.target as HTMLElement).closest('[data-col]') as HTMLElement | null)?.dataset.col as Col | undefined;
      const job = ((e.target as HTMLElement).closest('[data-job]') as HTMLElement | null)?.dataset.job;
      const onto = ((e.target as HTMLElement).closest('.card[data-seed]') as HTMLElement | null)?.dataset.seed;
      const other = onto ? this.battle.party.find(o => o.seed === +onto) : undefined;
      if (this.drag && other && !other.away && !this.drag.away && !!other.stay !== !!this.drag.stay) this.swap(this.drag, other);
      else if (this.drag && job) this.setJob(this.drag, job);
      else if (this.drag && col) this.move(this.drag, col);
      this.drag = null;
    });
  }

  get open() { return this.el.isConnected; }
  toggle() { this.pick = null; if (this.open) this.el.remove(); else { this.render(); document.body.appendChild(this.el); } }

  private where(m: Member): Col { return m.away ? 'away' : m.stay ? 'stay' : 'out'; }

  move(m: Member, to: Col) {
    const from = this.where(m);
    if (from === to) return;
    if (to === 'away' || from === 'away') return this.camp.toast('派駐要在野外的豐饒點按 V，從留守契獸裡選；要叫回來請按「叫回」', '#ffd27a');
    if (!this.camp.inCamp) return this.camp.toast('在營地裡才能調整出營名單，野外只能查看', '#ffd27a');
    const out = this.battle.party.filter(o => !o.stay).length;
    const full = to === 'out' ? out >= this.camp.outMax() : this.battle.party.filter(o => o.stay).length >= this.camp.stayMax();
    if (full) { this.pick = m; this.render(); return this.camp.toast(`${to === 'out' ? '出營' : '留守'}已滿：在另一邊點「互換」選一隻跟牠交換（也可以直接把牠拖到那隻身上）`, '#ffd27a'); }
    if (to === 'stay' && out <= 1) return this.camp.toast('至少要帶 1 隻出營', '#ff8a7a');
    m.stay = to === 'stay'; if (!m.stay) m.job = undefined; this.pick = null; this.battle.save(); this.battle.renderParty(); this.render();
  }

  /** Trade places between a beast going out and one staying (used when both columns are full). */
  swap(a: Member, b: Member) {
    this.pick = null;
    if (!this.camp.inCamp) { this.render(); return this.camp.toast('在營地裡才能調整出營名單，野外只能查看', '#ffd27a'); }
    const st = !!a.stay; a.stay = !!b.stay; b.stay = st;
    for (const m of [a, b]) if (!m.stay) m.job = undefined;
    this.battle.save(); this.battle.renderParty(); this.render();
    this.camp.toast(`${a.nick ?? a.c.name} 和 ${b.nick ?? b.c.name} 交換了位置`, '#9fe6a0');
  }

  /** Put a beast staying at camp to work at a building (one per building, element must fit). */
  private setJob(m: Member, id: string | undefined) {
    if (!id) { m.job = undefined; this.battle.save(); return this.render(); }
    if (!this.camp.inCamp) return this.camp.toast('在營地裡才能安排工作', '#ffd27a');
    const j = JOBS.find(o => o.id === id)!;
    if (!(this.camp.lv[id] ?? 0)) return this.camp.toast(`還沒蓋${j.name}`, '#ff8a7a');
    if (!m.stay || m.away) return this.camp.toast('只有留守的契獸可以工作', '#ff8a7a');
    if (!j.els.includes(spById(m.sp).element)) return this.camp.toast(`${j.name}需要${j.els.map(e => ELEMENT_INFO[e].name).join('或')}屬性的契獸`, '#ff8a7a');
    for (const o of this.battle.party) if (o.job === id) o.job = undefined;
    m.job = id; this.battle.save(); this.render();
    this.camp.toast(`${m.c.name} 開始在${j.name}工作：${j.effect}`, '#9ff0a0');
  }

  private feedTags(m: Member) {
    const d = m.meal ? dishDef(m.meal) : undefined, n = d ? this.camp.bag.loot[dishId(d.id)] ?? 0 : 0, fav = d && favOf(m.sp)?.id === d.id;
    return ` <label class="subtog${m.feedFirst ? ' on' : ''}" data-feed="${m.seed}" title="漿果不夠時，打開的契獸最先吃">優先餵食 ${m.feedFirst ? '✓' : '✗'}</label>`
      + ` <label class="subtog meal${d ? ' on' : ''}" data-meal="${m.seed}" title="點一下換早餐：漿果，或背包裡的料理（全能力 +5%，喜歡的 +10%，只算當天）">早餐：${d ? `${d.name}（剩 ${n}${fav ? '・喜歡' : ''}）` : '漿果'}</label>`;
  }
  private status(m: Member) {
    if (m.away) return this.beacons.info(m);
    if (m.hp <= 0) return '倒下了，回營火睡一覺';
    if (m.stay && m.job) return `在${JOBS.find(j => j.id === m.job)?.name ?? ''}工作`;
    return m.stay ? '在契獸小屋休息' : '跟在你身邊';
  }

  render() {
    const party = this.battle.party, out = party.filter(o => !o.stay).length, lock = !this.camp.inCamp;
    const card = (m: Member) => {
      const sp = spById(m.sp), el = ELEMENT_INFO[sp.element], r = RARITY[rarOf(m)], s = { ...memberStats(m), apt: m.apt ?? aptitude(m.seed) };
      const col = this.where(m), hh = hearts(m);
      return `<div class="card" draggable="${!lock && col !== 'away'}" data-seed="${m.seed}">
        <i class="dot" style="background:${el.color}"></i>
        <div class="main" title="點一下看資料卡"><div class="l1"><b>${m.nick ?? m.c.name}</b>${m.shiny ? '<span class="shiny" title="閃光個體">✦閃光</span>' : ''} <small>Lv${m.lv}</small>${bowlHTML(m)}<button class="dexlink" data-dex="${m.sp}" title="看圖鑑">圖鑑</button></div>
          <div class="l2"><span class="el" style="--c:${el.color}">${el.name}</span><span class="el rar" style="--c:${r.color}" title="稀有度">${r.name}</span>${roleTag(m.sp)}<span class="grade g${gradeOf(s.apt)}" title="資質 ${gradeOf(s.apt)}：生命、攻擊、防禦 ×${s.apt.toFixed(3)}">${gradeOf(s.apt)}</span><span class="hearts" title="羈絆：每顆心全能力 +2%">${'♥'.repeat(hh)}${'♡'.repeat(5 - hh)}</span></div>
          <div class="hp"><i style="width:${Math.max(0, m.hp / s.max) * 100}%"></i></div><div class="st">${this.status(m)}${col === 'away' ? '' : ` <label class="subtog${m.nosub ? '' : ' on'}" data-sub="${m.seed}" title="留守時，營地戰鬥有契獸倒下會自動上場（生命要過半）">當替補 ${m.nosub ? '✗' : '✓'}</label>`}${this.feedTags(m)}</div></div>
        <div class="btns">${col === 'away' ? `<button data-recall="${m.seed}" title="收穫全部帶回，牠自己走回營地">叫回</button>` : lock ? '' : `${col === 'stay' ? `<button data-work="${m.seed}">${m.job ? '停工' : '工作'}</button>` : ''}<button data-swap="${m.seed}"${this.pick === m ? ' class="picked"' : ''}>${this.pick === m ? '取消' : this.pick && !!this.pick.stay !== (col === 'stay') ? '互換' : col === 'out' ? '留守' : '出營'}</button>`}</div>
      </div>`;
    };
    this.el.innerHTML = `<header><h3>契獸總覽</h3><span>出營 ${out} / ${this.camp.outMax()} 隻${lock ? ' · 野外只能查看' : ' · 拖曳或按按鈕換人'}</span><button class="x" data-close>✕</button></header>
      <div class="cols">${COLS.map(([c, name]) => {
        const list = party.filter(m => this.where(m) === c);
        const max = c === 'out' ? ` / ${this.camp.outMax()}` : c === 'stay' ? ` / ${this.camp.stayMax()}` : '';
        return `<div class="col" data-col="${c}"><h4>${name} <small>${list.length}${max}</small></h4><div class="clist">${list.map(card).join('') || '<p class="empty">（空）</p>'}</div></div>`;
      }).join('')}</div>
      <div class="jobs"><h4>留守工作 <small>把留守的契獸拖到建築上，或按「工作」</small></h4><div class="jgrid">${JOBS.map(j => {
        const built = (this.camp.lv[j.id] ?? 0) > 0, w = party.find(m => m.job === j.id);
        return `<div class="job ${built ? '' : 'off'} ${w ? 'busy' : ''}" data-job="${j.id}"><b>${j.name}</b>${j.els.map(e => `<span class="el" style="--c:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</span>`).join('')}
          <div class="st">${built ? j.effect : '還沒蓋'}</div><div class="who">${w ? `${w.c.name} <button data-unjob="${j.id}">✕</button>` : built ? '（空）' : ''}</div></div>`;
      }).join('')}</div></div>
      <footer><kbd>Tab</kbd> 開關 · ♥ 羈絆：一起出營、吃料理、首領夜並肩作戰會增加${DEV ? '<button class="reset" data-reset title="測試用">測試：全部回到 Lv1</button>' : ''}</footer>`;
  }
}
