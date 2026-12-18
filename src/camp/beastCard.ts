import { CHARM, CHARM_ROLLS, LORD_CHARM, ROLLS, charmList, charmMods, rareDesc, rareName } from '../battle/charms';
import { bowlHTML } from './feeding';
import { shinoReqs } from '../story/shinoState';
import { charmImg, rareImg } from './charmIcons';
import * as THREE from 'three';
import { ELEMENT_INFO, RARITY, SPECIES, type Element } from '../creatures/species';
import { BERRY_OK, favOf, likeHTML } from '../cooking';
const hasLike = (sp: string) => !!favOf(sp) || BERRY_OK.includes(sp);
import { PIXEL_IDS, beastSheet, hurry } from '../creatures/pixelBeast';
import { BASE, GRADES, KIND, aptitude, gradeOf, hearts, heartCost, mult, isPartner, spById, statsOf, xpNeed, rarOf, MAX_LV, type Battle, type Member } from '../battle/battle';
import type { Wild } from '../world/wildlife';

// 契獸資料卡 (art mock-up v1, planning spec): the full card for your own beasts (click a card in the
// overview, or it pops up after a contract) and a small card that floats beside a wild beast under the mouse.

export const SKILL_TEXT: Record<string, string> = {
  burst: '對目標周圍 2 公尺的敵人造成攻擊 ×1.8', heal: '替最虛弱的隊友回復攻擊 ×3.5 的生命', chain: '閃電跳躍最多 3 個敵人，各造成攻擊 ×1.4',
  drain: '造成攻擊 ×2 傷害，回復造成傷害的 30%', teamheal: '全隊回復攻擊 ×1.2，並打目標一下', slow: '造成攻擊 ×1.5 並減速 3 秒',
  multi: '快速連斬 3 下，各攻擊 ×0.7', shell: '張開攻擊 ×0.25 生命的護盾，吸引周圍敵人', dust: '範圍內敵人虛弱 5 秒（攻擊 ×0.65），各造成攻擊 ×1.5',
  blink: '瞬移到最虛弱的敵人背後，造成攻擊 ×2.5', song: '全隊立刻回復 15% 生命，之後 5 秒持續回血', roar: '周圍敵人暈眩 1 秒，自己防禦提高 4 秒',
  flamewing: '周圍 2.8 公尺的敵人受攻擊 ×2，並解除全隊虛弱',
  kiln: '目標周圍 2 公尺的敵人受攻擊 ×2.0。被動：每次普攻攻擊 +5%（最多 +30%，戰鬥結束歸零）',
  vine: '替最虛弱的隊友回復攻擊 ×3.0 的生命，並對目標造成攻擊 ×1.0、暈眩 2 秒',
  cloudchain: '閃電跳躍最多 3 個敵人，各造成攻擊 ×1.3。被動：暴擊率 20%',
};
const ELS = Object.keys(ELEMENT_INFO) as Element[];
const role = (id: string) => BASE[id].range > 2 ? ['遠', '遠程'] : BASE[id].def >= 7 ? ['坦', '坦'] : ['近', '近戰'];
/** stage-1 evolution of wild beasts by rarity: [level, crystals, hearts, core] (numbers line P) */
const EVO_REQ: [number, number, number, number][] = [[10, 3, 2, 0], [12, 5, 3, 1], [15, 8, 3, 1], [18, 12, 4, 1], [22, 15, 5, 1]];
const stars = (r: number) => '★'.repeat(r + 1) + '☆'.repeat(Math.max(0, 4 - r));
const chip = (e: Element, text = ELEMENT_INFO[e].name) => `<span class="ico" style="--c:${ELEMENT_INFO[e].color}"><i>${ELEMENT_INFO[e].name[0]}</i>${text}</span>`;
/** Bar scale: the highest value of that stat among every species at this level (best aptitude), range 6 m. */
function maxAt(lv: number) {
  const all = SPECIES.filter(s => BASE[s.id]).map(s => statsOf(s, lv, 1.12));
  return { hp: Math.max(...all.map(s => s.max)), atk: Math.max(...all.map(s => s.atk)), def: Math.max(...all.map(s => s.def)), spd: 1.5, mv: 4, rng: 6 };
}
export function drawSprite(cv: HTMLCanvasElement, id: string, shiny: boolean, dir: number, evo = false, tries = 0) {
  const g = cv.getContext('2d')!; g.imageSmoothingEnabled = false; g.clearRect(0, 0, 64, 64);
  if (!PIXEL_IDS.includes(id) && id !== 'seraph') return false; // 焰翼天使 uses the hand-drawn sheet
  const sp = spById(id), a = beastSheet(id, shiny ? sp.shiny : sp.palette, 0, evo);
  if (!a.done) hurry(a);
  const c = a.base.width / 8; // hand-drawn sheets (焰翼天使) use bigger cells
  g.drawImage(a.base, 0, dir * c, c, c, 0, 0, 64, 64);
  // sheets are painted a cell at a time in idle moments: redraw until this cell is there
  if (!a.done && !a.drawn[dir * (a.drawn.length / 8)] && tries < 40 && cv.isConnected) setTimeout(() => drawSprite(cv, id, shiny, dir, evo, tries + 1), 120);
  return true;
}

export class BeastCard {
  private el = document.createElement('div');
  private mini = document.createElement('div');
  private cur = 0;
  private dir = 1;
  private tab: 'grow' | 'log' = 'grow';
  private fresh = false;
  private confirm = false;
  private renaming = false;
  /** Set by the camp. */
  move?: (m: Member, to: 'out' | 'stay') => void;
  lootCount?: (id: string) => number;
  /** something changed (release, rename): the overview redraws */
  changed?: () => void;

  constructor(private battle: Battle) {
    this.el.className = 'bcard-wrap';
    this.mini.className = 'bmini';
    addEventListener('keydown', e => {
      if (!this.open || this.renaming) return;
      if (e.code === 'Escape') { e.stopImmediatePropagation(); this.close(); }
      if (e.code === 'ArrowLeft') this.go(-1);
      if (e.code === 'ArrowRight') this.go(1);
    }, true);
    this.el.addEventListener('click', e => this.click(e.target as HTMLElement));
    let sx: number | null = null;
    this.el.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('.stage')) { sx = e.clientX; } });
    addEventListener('pointermove', e => {
      if (sx === null) return; const d = Math.round((e.clientX - sx) / 28);
      if (d) { this.dir = (this.dir + d + 8) % 8; sx = e.clientX; this.paintSprite(); }
    });
    addEventListener('pointerup', () => { sx = null; });
  }
  get open() { return this.el.isConnected; }
  private get list() { return this.battle.party; }
  private get m(): Member | undefined { return this.list[this.cur]; }

  show(m: Member, fresh = false) {
    this.cur = Math.max(0, this.list.indexOf(m)); this.fresh = fresh; this.confirm = false; this.renaming = false; this.dir = 1;
    this.render(); if (!this.open) document.body.appendChild(this.el);
  }
  close() { this.el.remove(); this.fresh = false; }
  get isOpen() { return this.el.isConnected; }
  get box() { return this.el; }
  private go(d: number) { if (!this.list.length) return; this.cur = (this.cur + d + this.list.length) % this.list.length; this.fresh = false; this.confirm = false; this.render(); }

  private click(t: HTMLElement) {
    const m = this.m; if (!m) return;
    if (t.closest('[data-x]') || t === this.el) return this.close();
    if (t.closest('[data-prev]')) return this.go(-1);
    if (t.closest('[data-next]')) return this.go(1);
    const tb = t.closest('[data-tab]') as HTMLElement | null; if (tb) { this.tab = tb.dataset.tab as 'grow' | 'log'; return this.render(); }
    if (t.closest('[data-deploy]')) { this.move?.(m, m.stay ? 'out' : 'stay'); return this.render(); }
    if (t.closest('[data-rel]')) { this.confirm = true; return this.render(); }
    if (t.closest('[data-cancel]')) { this.confirm = false; return this.render(); }
    if (t.closest('[data-relok]') && !isPartner(m)) {
      if (this.list.length <= 1) return;
      this.battle.release(m); this.changed?.(); this.confirm = false; this.cur = Math.min(this.cur, this.list.length - 1); return this.render();
    }
    if (t.closest('[data-rename]')) {
      this.renaming = true; this.render();
      const inp = this.el.querySelector('input.nick') as HTMLInputElement; inp.focus(); inp.select();
      const done = (ok: boolean) => { if (!this.renaming) return; this.renaming = false; if (ok) { const v = inp.value.trim().slice(0, 8); m.nick = v && v !== m.c.name ? v : undefined; this.battle.save(); this.battle.renderParty(); this.changed?.(); } this.render(); };
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      inp.addEventListener('blur', () => done(true));
    }
  }

  private paintSprite() {
    const m = this.m, cv = this.el.querySelector('.stage canvas') as HTMLCanvasElement | null; if (!m || !cv) return;
    if (!drawSprite(cv, m.sp, m.shiny, this.dir, m.c.name !== spById(m.sp).name)) cv.parentElement!.classList.add('nosprite');
  }

  private render() {
    const m = this.m; if (!m) return this.close();
    const sp = spById(m.sp), el = sp.element, r = rarOf(m), apt = m.apt ?? aptitude(m.seed), g = gradeOf(apt);
    const base = statsOf(sp, m.lv, apt, m.form ?? 0), cmod = charmMods(m), ck = cmod.hp - 1, ka = cmod.atk - 1, hk = hearts(m) * 0.02, food = this.battle.atkBuff - 1;
    const next = m.lv < MAX_LV ? statsOf(sp, m.lv + 1, apt, m.form ?? 0) : base, M = maxAt(m.lv);
    // stat bar segments: own value, then charm, bond and today's food, in that order
    const rows: [string, string, number[], number, string][] = [
      ['生命', 'hp', [base.max, base.max * ck, base.max * (1 + ck) * hk, 0], M.hp, `${Math.round(next.max - base.max)}`],
      ['攻擊', 'atk', [base.atk, base.atk * ka, base.atk * (1 + ka) * hk, base.atk * (1 + ka) * (1 + hk) * food], M.atk, `${Math.round(next.atk - base.atk)}`],
      ['防禦', 'def', [base.def, 0, base.def * hk, 0], M.def, `${Math.round(next.def - base.def)}`],
      ['攻速', 'spd', [base.rate, base.rate * (cmod.rate - 1), 0, 0], M.spd, ''],
      ['移速', 'mv', [base.move, base.move * (cmod.move - 1), 0, 0], M.mv, ''],
      ['射程', 'rng', [base.range > 2 ? base.range : 0.4, 0, 0, 0], M.rng, ''],
    ];
    const fmt = (k: string, v: number) => k === 'spd' ? `每秒 ${v.toFixed(1)} 次` : k === 'mv' ? `${v.toFixed(1)} m/s` : k === 'rng' ? (base.range > 2 ? `${base.range.toFixed(1)} m` : '近身') : `${Math.round(v)}`;
    const stats = rows.map(([n, k, seg, max, nx]) => {
      const tot = seg.reduce((a, b) => a + b, 0), p = (x: number) => Math.max(0, Math.min(100, x / max * 100));
      return `<span class="k">${n}</span><span class="v">${fmt(k, tot)}</span><div class="sbar">${['b', 'c', 'h', 'f'].map((c, i) => `<span class="${c}" style="width:${p(seg[i])}%"></span>`).join('')}</div><span class="nx">${nx && +nx > 0 ? `下一級 +${nx}` : ''}</span>`;
    }).join('');
    const beats = ELS.filter(e => mult(el, e) > 1), weak = ELS.filter(e => mult(e, el) > 1);
    const kind = KIND[m.sp] ?? 'burst';
    const worn = charmList(m);
    const charms = [0, 1, 2].map(i => { const k = worn[i], c = k && CHARM[k]; return c
      ? `<div class="slot full ci" title="${c.name}護符：${c.desc}">${charmImg(k, 40)}<small>${c.name}</small></div>`
      : `<div class="slot empty">${i === 0 ? '鍛造爐打造' : i === 1 ? '第 2 枚要純晶' : '最多 3 枚'}</div>`; }).join('')
      + (m.rare ? `<div class="slot full ci rare" title="${rareName(m.rare)}：${[m.rare.startsWith('lord_') ? '' : '生命、攻擊各 +10%', `專屬 ${rareDesc(m.rare)}`, ...(CHARM_ROLLS[m.rare] ?? []).map(n => ROLLS[n])].filter(Boolean).join('、')}">${rareImg(m.rare, 40)}<small>${rareName(m.rare)}</small></div>`
        : '<div class="slot empty rare">稀有護符</div>');
    const hh = hearts(m), core = this.lootCount?.(`core_${m.sp}`) ?? 0, cr = this.lootCount?.(`cr_${el}`) ?? 0;
    const pf = m.form ?? 0, pe = sp.partner?.evo[pf - 1];
    const reqs: [string, string, number][] = sp.id === 'shino' ? (pf === 0 ? shinoReqs(m.lv, hh, id => id === 'crystal' ? +(JSON.parse(localStorage.getItem('bf.inv') ?? '{}').crystal ?? 0) : this.lootCount?.(id) ?? 0) : []) : sp.partner ? (pf === 0 ? [['第 1 章首領夜後，島心點亮時覺醒', '劇情進化，不用材料', 0]]
      : pe ? [[`Lv${pe.lv}`, `現在 ${m.lv}`, Math.min(1, m.lv / pe.lv)], pe.item === 'core' ? ['物種之核', `${core}/1`, Math.min(1, core)] : [`${ELEMENT_INFO[el].name}之結晶`, `${cr}/5`, Math.min(1, cr / 5)], [`羈絆 ${pe.hearts} 顆心`, `${hh}/${pe.hearts}`, Math.min(1, hh / pe.hearts)]] : [])
      : ((q: [number, number, number, number]) => [[`Lv${q[0]}`, `現在 ${m.lv}`, Math.min(1, m.lv / q[0])], ...(q[3] ? [['物種之核', `${core}/1`, Math.min(1, core)]] : []), [`${ELEMENT_INFO[el].name}之結晶`, `${cr}/${q[1]}`, Math.min(1, cr / q[1])], [`羈絆 ${q[2]} 顆心`, `${hh}/${q[2]}`, Math.min(1, hh / q[2])]] as [string, string, number][])(EVO_REQ[sp.rarity ?? 0]);
    const lg = m.log;
    const logs: [string, string][] = [[lg?.day ? `第 ${lg.day} 天` : '最初', lg?.day ? `締約 · ${lg.place}` : '一起出發的夥伴'], [`${lg?.ko ?? 0}`, '擊倒數'], [`${lg?.out ?? 0}`, '一起出營天數'], [`${lg?.boss ?? 0}`, '參加首領夜']];
    const xpn = xpNeed(m.lv, m), name = m.nick ?? m.c.name;
    this.el.innerHTML = `<article class="bcard${this.fresh ? ' new' : ''}">
      <div class="nbanner">新夥伴！</div><button class="x" data-x title="關閉（Esc）">✕</button>
      <div class="bcols"><section class="bleft">
        <div class="stage" title="拖曳轉動"><canvas width="64" height="64"></canvas>${m.shiny ? '<span class="shiny">✦ 異色</span>' : ''}${m.lordFx ? '<span class="lcrown" title="締約過的巢主">♛ 巢主</span>' : ''}<span class="hint">拖曳轉動</span><b class="fallback" style="color:${ELEMENT_INFO[el].color}">${ELEMENT_INFO[el].name}</b></div>
        <div><div class="name">${this.renaming ? `<input class="nick" maxlength="8" value="${name}">` : `<b>${name}</b>${bowlHTML(m, 18)}${m.hungry ? `<small class="hungrytx">飢餓 −${m.hungry >= 2 ? 30 : 15}%</small>` : m.feast ? `<small class="feasttx">料理早餐 +${Math.round(m.feast * 100)}%</small>` : ''}<button class="edit" data-rename title="改名">✎</button>`}</div>
          <div class="sub">${m.nick ? `${m.c.name} · ` : ''}<span class="stars" title="${sp.partner ? `夥伴：能力和${RARITY[r].name}一樣，每次進化多一顆星` : RARITY[r].name}">${stars(r)}</span>${sp.partner ? '<small class="ptag">夥伴</small>' : ''}</div></div>
        <div class="sub">${chip(el, ELEMENT_INFO[el].name + '屬性')}<span class="ico role"><i>${role(m.sp)[0]}</i>${role(m.sp)[1]}</span></div>${hasLike(m.sp) ? `<div class="sub">${likeHTML(m.sp)}</div>` : ''}
        <div><div class="row2"><span class="lv">Lv ${m.lv}</span><span class="small">${m.lv >= MAX_LV ? '已滿級' : `到下一級還差 ${xpn - m.xp}`}</span></div><div class="xpbar"><div style="width:${m.lv >= MAX_LV ? 100 : m.xp / xpn * 100}%"></div></div></div>
        <div class="row2"><span class="tip"><span class="small">羈絆</span> <span class="hrt">${[0, 1, 2, 3, 4].map(i => `<span class="${i < hh ? 'f' : ''}">♥</span>`).join('')}</span>
            <span class="tt"><b style="color:#ff8aa0">每顆心：全能力 +2%</b><br>出營 +1、野戰勝利 +1（每天最多 2）、巢主／試煉勝利 +2、守住夜晚 +1、早餐料理 +1（喜歡的 +2）、首領夜 +5、締約後第一個早上 +1<br>（${(m.bond ?? 0) % heartCost(m.sp)}/${heartCost(m.sp)} 到下一顆）。</span></span>
          <span class="tip gradebox"><span class="small">資質</span><span class="g g${g}">${g}</span>${m.shiny ? '<span class="gshy" title="異色：資質至少 A">✦</span>' : ''}
            <span class="tt right">個體資質 <b style="color:#ffe7a0">×${apt.toFixed(3)}</b>（生命、攻擊、防禦）${m.shiny ? '<br>✦ 異色：資質至少 A，1/4 機會 S' : ''}<br>${GRADES.map(x => `${x.g} ${x.lo.toFixed(2)}–${x.hi.toFixed(2)}`).join(' · ')}</span></span></div>
      </section><section class="bright">
        <div><h3>能力 <small>滿格 = 同等級最強物種</small></h3><div class="stats">${stats}</div>
          <div class="key"><span style="--k:#e4d6b8">本身</span><span style="--k:#e8b048">護符</span><span style="--k:#ff8aa0">羈絆</span><span style="--k:#ff9a4a">料理</span><span style="color:#8ff08a">下一級 +X</span></div></div>
        <div><h3>技能 <small>能量滿 100 自動發動 · 普攻一次 +25</small></h3><div class="skills">
          <div class="sk"><b>${BASE[m.sp].skill}</b><span class="e">${ELEMENT_INFO[el].name} · ${SKILL_TEXT[kind] ?? ''}</span></div>
          <div class="sk lock"><span>🔒</span><b>第二技能</b><span class="e">一階進化解鎖</span></div></div></div>
        <div><h3>屬性相剋</h3><div class="matchup">${beats.length ? `<span class="up">剋</span>${beats.map(e => chip(e)).join('')}<span class="up">打牠們 ×1.5</span>` : ''}<span style="width:14px"></span>${weak.length ? `<span class="dn">被剋</span>${weak.map(e => chip(e)).join('')}<span class="dn">受到 ×1.5</span>` : ''}</div></div>
        <div><h3>護符 <small>護符加成以金色接在能力橫條後面</small></h3><div class="charms">${charms}</div>${m.lordFx && LORD_CHARM[m.lordFx] ? `<p class="lordfx">♛ 天生：${LORD_CHARM[m.lordFx].name}・${LORD_CHARM[m.lordFx].desc}（不佔護符格）</p>` : ''}</div>
      </section></div>
      <div class="btabs"><div class="tabbar"><button data-tab="grow" class="${this.tab === 'grow' ? 'on' : ''}">成長</button><button data-tab="log" class="${this.tab === 'log' ? 'on' : ''}">紀錄</button></div>
        ${this.tab === 'grow' ? `<div class="evo"><div><h3>${sp.partner ? (pf >= 3 ? '已是最終型' : (sp.id === 'shino' ? (pf >= 1 ? '已憶歸' : '特殊進化「憶歸」 <small>→ 菌林隱者（4 星）</small>') : `夥伴進化 第 ${pf + 1} 段 <small>→ ${sp.partner.forms[pf + 1]}${pf >= 1 ? '（第 2 章開放）' : ''}</small>`)) : `一階進化條件 <small>→ ${sp.evoName}（第 2 章開放）</small>`}</h3><ul class="reqs">${reqs.map(([n, s, p]) => `<li class="${p >= 1 ? 'ok' : ''}"><span class="m">${p >= 1 ? '✓' : ''}</span><span>${n}</span><span class="p"><div style="width:${p * 100}%"></div></span><span class="small">${s}</span></li>`).join('')}</ul></div>
          <div class="sil"><canvas width="64" height="64"></canvas><span>？？？</span></div></div>`
        : `<div class="blog">${logs.map(([v, n]) => `<div><b>${v}</b><small>${n}</small></div>`).join('')}</div>`}</div>
      <div class="foot">${m.away ? '<button disabled>派駐中</button>' : `<button data-deploy class="${m.stay ? '' : 'on'}" title="在營地裡才能換">${m.stay ? '留守中' : '出營中'}</button>`}
        <button data-rename>改名</button>${isPartner(m) ? '<button disabled title="序章選的夥伴不能放生">夥伴</button>' : '<button class="danger" data-rel>放生</button>'}
        ${this.confirm ? `<span class="confirm">真的要放生 <b>${name}</b> 嗎？牠不會回來（留下 2 個素材）。<button class="danger" data-relok>確定放生</button><button data-cancel>算了</button></span>` : ''}
        <span class="sp"></span><button data-prev>← 上一隻</button><span class="small">${this.cur + 1} / ${this.list.length}</span><button data-next>下一隻 →</button></div>
    </article>`;
    this.paintSprite();
    const sil = this.el.querySelector('.sil canvas') as HTMLCanvasElement | null;
    if (sil) drawSprite(sil, m.sp, false, 1, true);
  }

  // ------------------------------------------------------------------ wild mini card (hover)
  private mouse = { x: -1, y: -1 };
  private miniFor: Wild | null = null;
  bindMouse() { addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; }); }
  /** Each frame: the wild beast under the mouse gets a small card beside it (no pause). */
  updateMini(list: Wild[], cam: THREE.Camera, hpOf: (w: Wild) => number) {
    if (this.open || this.mouse.x < 0) { this.hideMini(); return; }
    const v = new THREE.Vector3(); let best: Wild | null = null, bd = 60, at = { x: 0, y: 0 };
    for (const w of list) {
      if (w.raid && !w.battle) continue;
      v.copy(w.c.root.position); v.y += w.c.height * 0.5; v.project(cam); if (v.z > 1) continue;
      const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight, d = Math.hypot(x - this.mouse.x, y - this.mouse.y);
      if (d < bd) { bd = d; best = w; at = { x, y }; }
    }
    if (!best) return this.hideMini();
    const w = best, sp = w.c.species, el = sp.element, hp = hpOf(w), r = sp.rarity ?? 0;
    if (this.miniFor !== w || this.mini.dataset.hp !== String(Math.round(hp * 100))) {
      this.miniFor = w; this.mini.dataset.hp = String(Math.round(hp * 100));
      const mine = this.battle.party.filter(m => !m.stay && !m.away);
      const up = mine.filter(m => mult(spById(m.sp).element, el) > 1), dn = mine.filter(m => mult(el, spById(m.sp).element) > 1);
      this.mini.innerHTML = `<div class="top"><b>${w.c.name}${w.c.shiny ? ' ✦' : ''}</b><span class="lv">Lv ${w.c.level}</span></div>
        <div class="sub"><span class="stars" title="稀有度：${RARITY[r].name}">${stars(r)} <small style="color:${RARITY[r].color}">${RARITY[r].name}</small></span>${chip(el)}<span class="ico role"><i>${role(sp.id)[0]}</i>${role(sp.id)[1]}</span></div>${hasLike(sp.id) ? `<div class="sub">${likeHTML(sp.id)}</div>` : ''}
        <div class="mhp"><div style="width:${hp * 100}%"></div></div>
        <div class="tips">${up.map(m => `<span class="up">▲ 你的${m.nick ?? m.c.name}剋牠（打牠 ×1.5）</span>`).join('')}${dn.map(m => `<span class="dn">▼ 牠剋你的${m.nick ?? m.c.name}（受到 ×1.5）</span>`).join('')}</div>
        ${w.tame ? '<span class="can">可締約（不用打）</span>' : w.battle && hp <= 0.4 ? '<span class="can">可締約</span>' : ''}
        <span class="q">資質 ? · 詳細能力：締約後揭曉</span>`;
      if (!this.mini.isConnected) document.body.appendChild(this.mini);
    }
    // beside the beast, flipping to the left near the screen edge
    const right = at.x + 30 + 232 < innerWidth;
    this.mini.style.left = `${right ? at.x + 30 : at.x - 30 - 232}px`; this.mini.style.top = `${Math.max(8, at.y - 60)}px`;
    this.mini.classList.toggle('left', !right);
  }
  hideMini() { if (this.mini.isConnected) this.mini.remove(); this.miniFor = null; }
}
