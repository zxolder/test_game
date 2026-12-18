import { ELEMENT_INFO, RARITY, type Element } from '../creatures/species';
import { bookFoot } from '../core/book';
const k = (t: string) => `<span class="k">${t}</span>`;
const DEF_FOOT = `<span>${k('點格子')} 指派</span><span>${k('Q')}${k('E')} 換頁</span><span>${k('Tab')} 關閉</span><span class="r">入夜後鎖定・天亮恢復</span>`;
import { bowlHTML } from './feeding';
import { DISHES, dishDef, dishId, favOf } from '../cooking';
import { openDex } from './dexView';
import { aptitude, gradeOf, hearts, memberStats, rarOf, roleTag, spById, type Battle, type Member } from '../battle/battle';
import { JOBS } from './jobs';
import type { Beacons } from './beacons';
import type { BeastCard } from './beastCard';
import type { PostCard } from './postCard';
import { subs, TEAM } from './subs';

// 契獸總覽板 (Tab): every contracted beast in three columns — out with you, staying at camp, posted at a
// beacon. Drag a card between 出營 and 留守 to swap (only inside the camp; out in the wild you can only
// look). A posted beast can be recalled from here.

type Col = 'out' | 'stay' | 'away';
const COLS: [Col, string][] = [['out', '出營'], ['stay', '留守'], ['away', '派駐']];

/** test-only controls show with ?dev in the address */
import { DEV } from '../core/playtest';
export class Roster {
  private el = document.createElement('div');
  private drag: Member | null = null;
  /** a beast waiting to trade places with one in the other column (both columns full) */
  private pick: Member | null = null;
  card?: BeastCard;
  /** 防守配置 tab: the posts and their card (set by the camp) */
  defs?: { posts(): { id: string; name: string; kind: 'melee' | 'high'; member?: Member; hero?: boolean }[]; card: PostCard; open(): boolean; foeEls(): Element[]; plan?(): string };
  private tab: 'team' | 'def' = 'team';
  openTab(t: 'team' | 'def') { this.tab = t; if (!this.open) this.toggle(); else this.render(); }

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
      const tb = t.closest('[data-rtab]') as HTMLElement | null; if (tb) { this.tab = tb.dataset.rtab as 'team' | 'def'; return this.render(); }
      const dc = t.closest('[data-dc]') as HTMLElement | null;
      if (dc && this.defs) { const [k, r] = dc.dataset.dc!.split(':'); if (k !== TEAM && !this.defs.open()) return this.camp.toast('防守點第 2 天開放', '#ffd27a'); this.defs.card.show(k, +r); return; }
      // 每日吃漿果: 「優先餵食」 and the breakfast (berry, or a dish from the bag; cycles through what is in stock)
      const fd = t.closest('[data-feed]') as HTMLElement | null;
      if (fd) { const m = this.battle.party.find(o => o.seed === +fd.dataset.feed!); if (m) { m.feedFirst = !m.feedFirst || undefined; this.battle.save(); this.render(); } return; }
      const ml = t.closest('[data-meal]') as HTMLElement | null;
      if (ml) {
        const m = this.battle.party.find(o => o.seed === +ml.dataset.meal!); if (!m) return;
        const opts = [undefined, ...DISHES.filter(d => (this.camp.bag.loot[dishId(d.id)] ?? 0) > 0 || d.id === m.meal).map(d => d.id)];
        if (opts.length < 2) { this.camp.toast('背包裡沒有料理', '#ffd27a'); return; }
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
    if (full) { this.pick = m; this.render(); return this.camp.toast(`${to === 'out' ? '出營' : '留守'}已滿：點另一邊的「互換」`, '#ffd27a'); }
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
  private subTag(m: Member) {
    const posts = this.defs?.posts() ?? [], st = posts.find(p => p.member === m), w = subs.where(m.seed);
    const t = st ? `${st.name}站點` : w ? `${w.key === TEAM ? '出營' : posts.find(p => p.id === w.key)?.name ?? ''}替補 ${w.i + 1}` : '';
    return t ? ` <span class="subtog on" title="防守配置">${t}</span>` : '';
  }
  private cellHTML(key: string, row: number, m: Member | undefined, hero = false) {
    const el = m ? ELEMENT_INFO[spById(m.sp).element] : undefined, low = !!m && row > 0 && m.hp <= memberStats(m).max * 0.5;
    return `<button class="dcell${m || hero ? '' : ' empty'}${low ? ' low' : ''}" data-dc="${key}:${row}">${hero ? '主角' : m ? `<b>${m.nick ?? m.c.name}</b> <small>Lv${m.lv}</small> <span class="el" style="--c:${el!.color}">${el!.name}</span>${low ? '<i>生命不足</i>' : subs.used.has(m.seed) ? '<i>已上場</i>' : ''}` : '＋ 指派'}</button>`;
  }
  private defHTML() {
    const party = this.battle.party, sub = (k: string, i: number) => party.find(m => m.seed === subs.get(k)[i]);
    const posts = this.defs?.posts() ?? [], locked = !this.defs?.open();
    const rows = posts.map(p => `<tr><td class="pk">${p.name}<small>${p.kind === 'high' ? '遠程高台' : '近戰點'}</small></td><td>${this.cellHTML(p.id, 0, p.member, p.hero)}</td><td>${this.cellHTML(p.id, 1, sub(p.id, 0))}</td><td>${this.cellHTML(p.id, 2, sub(p.id, 1))}</td></tr>`).join('');
    const teamRow = `<tr class="team"><td class="pk">出營隊伍<small>夜襲、營火旁白天戰鬥</small></td><td class="na">—</td><td>${this.cellHTML(TEAM, 1, sub(TEAM, 0))}</td><td>${this.cellHTML(TEAM, 2, sub(TEAM, 1))}</td></tr>`;
    const bare = locked ? 0 : posts.filter(p => !subs.get(p.id).length).length + (subs.get(TEAM).length ? 0 : 1);
    const foes = [...new Set(this.defs?.foeEls() ?? [])].map(e => `<b style="color:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</b>`).join('、');
    const placed = (m: Member) => posts.some(p => p.member === m) || !!subs.where(m.seed);
    const free = party.filter(m => m.stay && !m.away && !placed(m));
    return `<div class="defcfg"><div class="dhead"><small>${this.defs?.plan?.() ? `今晚 ${this.defs.plan()}` : foes ? `今晚預告：${foes} 屬性的敵人` : '站點倒下時先上替補 1，再上替補 2；每隻每晚只上一次'}</small>${bare ? `<b class="warn">⚠ ${bare} 個位置沒有替補</b>` : ''}</div>
      <table class="dtab"><colgroup><col style="width:150px"><col><col><col></colgroup><tr><th>位置</th><th>站點</th><th>替補 1</th><th>替補 2</th></tr>${teamRow}${locked ? '<tr><td colspan="4" class="lock">防守點第 2 天開放</td></tr>' : rows}</table>
      <div class="dfree"><b>沒有位置的留守契獸</b>${free.map(m => { const el = ELEMENT_INFO[spById(m.sp).element]; return `<span class="dcell">${m.nick ?? m.c.name} <span class="el" style="--c:${el.color}">${el.name}</span></span>`; }).join('') || '<small>全部都有位置了</small>'}<small>派駐中的不列入</small></div></div>`;
  }
  private status(m: Member) {
    if (m.away) return this.beacons.info(m);
    if (m.hp <= 0) return '倒下了，回營火睡一覺';
    if (m.stay && m.job) return `在${JOBS.find(j => j.id === m.job)?.name ?? ''}工作`;
    return m.stay ? '在契獸小屋休息' : '跟在你身邊';
  }

  render() {
    bookFoot('beast');
    const party = this.battle.party, out = party.filter(o => !o.stay).length, lock = !this.camp.inCamp;
    const card = (m: Member) => {
      const sp = spById(m.sp), el = ELEMENT_INFO[sp.element], r = RARITY[rarOf(m)], s = { ...memberStats(m), apt: m.apt ?? aptitude(m.seed) };
      const col = this.where(m), hh = hearts(m);
      return `<div class="card" draggable="${!lock && col !== 'away'}" data-seed="${m.seed}">
        <i class="dot" style="background:${el.color}"></i>
        <div class="main" title="點一下看資料卡"><div class="l1"><b>${m.nick ?? m.c.name}</b>${m.lordFx ? '<span class="lcrown" title="締約過的巢主">♛</span>' : ''}${m.shiny ? '<span class="shiny" title="異色個體">✦異色</span>' : ''} <small>Lv${m.lv}</small>${bowlHTML(m)}<button class="dexlink" data-dex="${m.sp}" title="看圖鑑">圖鑑</button></div>
          <div class="l2"><span class="el" style="--c:${el.color}">${el.name}</span><span class="el rar" style="--c:${r.color}" title="稀有度">${r.name}</span>${roleTag(m.sp)}<span class="grade g${gradeOf(s.apt)}" title="資質 ${gradeOf(s.apt)}：生命、攻擊、防禦 ×${s.apt.toFixed(3)}">${gradeOf(s.apt)}</span><span class="hearts" title="羈絆：每顆心全能力 +2%">${'♥'.repeat(hh)}${'♡'.repeat(5 - hh)}</span></div>
          <div class="hp"><i style="width:${Math.max(0, m.hp / s.max) * 100}%"></i></div><div class="st">${this.status(m)}${col === 'stay' ? this.subTag(m) : ''}${this.feedTags(m)}</div></div>
        <div class="btns">${col === 'away' ? `<button data-recall="${m.seed}" title="收穫全部帶回，牠自己走回營地">叫回</button>` : lock ? '' : `${col === 'stay' ? `<button data-work="${m.seed}">${m.job ? '停工' : '工作'}</button>` : ''}<button data-swap="${m.seed}"${this.pick === m ? ' class="picked"' : ''}>${this.pick === m ? '取消' : this.pick && !!this.pick.stay !== (col === 'stay') ? '互換' : col === 'out' ? '留守' : '出營'}</button>`}</div>
      </div>`;
    };
    const tabs = `<span class="rtabs"><button data-rtab="team"${this.tab === 'team' ? ' class="on"' : ''}>隊伍</button><button data-rtab="def"${this.tab === 'def' ? ' class="on"' : ''}>防守配置</button></span>`;
    if (this.tab === 'def') { this.el.innerHTML = `<header><h3>契獸總覽</h3>${tabs}<button class="x" data-close>✕</button></header>${this.defHTML()}`; bookFoot('beast', DEF_FOOT); return; }
    const ts = [0, 1].map(i => party.find(m => m.seed === subs.get(TEAM)[i])).filter(Boolean) as Member[];
    this.el.innerHTML = `<header><h3>契獸總覽</h3>${tabs}<span>出營 ${out} / ${this.camp.outMax()} 隻${lock ? ' · 野外只能查看' : ' · 拖曳或按按鈕換人'}</span><button class="x" data-close>✕</button></header>
      <div class="cols">${COLS.map(([c, name]) => {
        const list = party.filter(m => this.where(m) === c);
        const max = c === 'out' ? ` / ${this.camp.outMax()}` : c === 'stay' ? ` / ${this.camp.stayMax()}` : '';
        const extra = c === 'out' ? `<div class="tsubs">出營替補：${ts.length ? ts.map(m => m.nick ?? m.c.name).join('、') : '<span class="none">沒有</span>'} <button data-dc="${TEAM}:1">設定</button></div>` : '';
        return `<div class="col" data-col="${c}"><h4>${name} <small>${list.length}${max}</small></h4>${extra}<div class="clist">${list.map(card).join('') || '<p class="empty">（空）</p>'}</div></div>`;
      }).join('')}</div>
      <div class="jobs"><h4>留守工作 <small>把留守的契獸拖到建築上，或按「工作」</small></h4><div class="jgrid">${JOBS.map(j => {
        const built = (this.camp.lv[j.id] ?? 0) > 0, w = party.find(m => m.job === j.id);
        return `<div class="job ${built ? '' : 'off'} ${w ? 'busy' : ''}" data-job="${j.id}"><b>${j.name}</b>${j.els.map(e => `<span class="el" style="--c:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</span>`).join('')}
          <div class="st">${built ? j.effect : '還沒蓋'}</div><div class="who">${w ? `${w.c.name} <button data-unjob="${j.id}">✕</button>` : built ? '（空）' : ''}</div></div>`;
      }).join('')}</div></div>
      <footer><kbd>Tab</kbd> 開關 · ♥ 羈絆：出營、戰鬥勝利、守住夜晚、吃料理、首領夜都會增加${DEV ? '<button class="reset" data-reset title="測試用">測試：全部回到 Lv1</button>' : ''}</footer>`;
  }
}
