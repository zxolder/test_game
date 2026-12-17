import { noteDrop } from '../battle/result';
import * as THREE from 'three';
import { lmShards } from './landmarks';
import { dexShinyList } from '../dex';
import type { Battle } from '../battle/battle';
import { gradeOf } from '../battle/aptitude';
import { SPECIES } from '../creatures/species';
import type { Wildlife } from './wildlife';
import type { Player } from './player';
import { CAMP } from './zones';
import { HERO, perk } from './heroPerks';
import { CLS, UNLOCK, isCls, classCell } from './heroClass';
import { isFlood } from './weather';
import { inShallow } from './wade';
import { sfx } from '../core/sfx';
import { dockBadge } from '../core/dock';
import skillUrl from './art/crest/skill-icons.png';
import smallUrl from './art/crest/crest-small.png';
import emblemUrl from './art/crest/emblem.png';
import halfUrl from './art/crest/emblem_half.png';
import mergeUrl from './art/crest/emblem_merge.png';
import starUrl from './art/crest/star.png';
import dustUrl from './art/crest/dust.png';

import notableUrl from './art/crest/notable.png';
import keyUrl from './art/crest/keystone.png';
import BOARD from './art/crest/board-layout.json';

/**
 * 主角紋章盤 (planning spec 「主角成長與天賦規格」, 定案：紋章盤; art: art-direction/crest, board v4).
 * The hero has no level. Emblem points come from new species contracted, ruins lit, nest lords beaten or
 * contracted, commissions done (+1 each) and chapter bosses (+2), all counted from the save, so old saves
 * get theirs at once. K opens the board (art line's board-layout.json: 107 cells joined only by its edges;
 * small/mixed 1 point, notable 2, big 3, keystone 5). A cell can be taken when an edge joins it to a taken
 * one; all of it is refunded free within 4 m of the campfire. Drag to pan, wheel to zoom.
 * Also here: Q dodge, commands 1–3 and their cooldown bar, the A/S star and 靈診 grades.
 */

type Arm = 'war' | 'cmd' | 'bond';
type Kind = 'start' | 'big' | 'small' | 'mix' | 'notable' | 'key';
interface Cell { id: string; x: number; y: number; t: Kind; k: string; a?: Arm; b?: Arm; cost: number; name?: string; desc?: string; nb: Cell[] }

const SKILL: Record<string, { i: number; name: string; desc: string }> = {
  slash: { i: 0, name: '焰劍斬', desc: '2 公尺內按 Z 改成揮劍，主角攻擊 ×1.2' },
  drain: { i: 1, name: '吸焰', desc: '揮劍命中回復 5% 生命' },
  roll: { i: 2, name: '疾閃', desc: '閃躲冷卻 −1 秒、無敵 0.6 秒，殘影變成火紅色' },
  counter: { i: 3, name: '反擊', desc: '閃躲無敵時被攻擊，自動反擊 ×1.5' },
  whirl: { i: 4, name: '焰劍旋斬', desc: '每第 3 次揮劍變成周圍 2.5 公尺範圍 ×1.5' },
  rally: { i: 5, name: '號令', desc: '按 1：全隊攻速 +30%，8 秒（冷卻 20 秒）' },
  banner: { i: 6, name: '鼓舞', desc: '全隊攻擊 +10%（常駐）' },
  guard: { i: 7, name: '守護', desc: '按 2：生命最低的契獸得到護盾＝主角生命 30%（冷卻 30 秒）' },
  command: { i: 8, name: '統御', desc: '指令冷卻 −25%' },
  energy: { i: 9, name: '滿盈', desc: '全隊技能能量開場 +25' },
  bond: { i: 11, name: '結緣', desc: '締約成功率 +15%' },
  light: { i: 12, name: '契約之光', desc: '按 3：讓血量最低的敵人暈眩 3 秒（巢主、首領 1 秒），期間締約門檻從 40% 放寬到 50%（冷卻 40 秒）' },
  eye: { i: 13, name: '慧眼', desc: '30 公尺內 A/S 資質的野生契獸頭上出現星號；有巢主的巢穴在地圖上不受迷霧遮蔽' },
  home: { i: 14, name: '興家', desc: '每隻工作中的契獸（留守工作、派駐），產出固定多 1 個' },
};
const SMALL: Record<string, { i: number; name: string }> = { hp: { i: 0, name: '生命 +8%' }, atk: { i: 1, name: '攻擊 +8%' }, dr: { i: 2, name: '受傷減免 +4%' }, mix: { i: 3, name: '混合格' } };
/** notable and keystone cells by name → perk key */
const NAMED: Record<string, string> = {
  烈心: 'n_heart', 不屈: 'n_unbowed', 殘火: 'n_ember', 鐵骨: 'n_iron', 迎擊: 'n_parry', 燃步: 'n_step',
  齊心: 'n_unity', 戰鼓: 'n_drum', 盾陣: 'n_wall', 掩護: 'n_cover', 號角聲: 'n_horn', 調和: 'n_calm',
  親和: 'n_kin', 休憩: 'n_rest', 採集手: 'n_gather', 靈診: 'n_sense', 餵養: 'n_feed', 夜燈: 'n_lamp', 惜物: 'chant',
  焚身之刃: 'k_blade', 疾風身法: 'k_gust', 統帥: 'k_marshal', 不動壁壘: 'k_bulwark', 家園守望: 'k_home', 萬獸之友: 'k_friend',
};
/** mixed cells by their text → perk key */
const MIXED: [string, string][] = [
  ['生命 +4%、全隊攻擊 +2%', 'x_hpteam'], ['締約成功率 +4%、全隊生命 +2%', 'x_bindteam'], ['攻擊 +4%、締約成功率 +4%', 'x_atkbind'],
  ['擊倒敵人時，全隊能量', 'x_kopower'], ['揮劍命中時契獸能量', 'mx_mana'], ['號令期間主角攻擊', 'x_rallyatk'],
  ['新締約的契獸滿血', 'x_fullhp'], ['締約成功時全隊回', 'mx_teamheal'], ['守護的護盾也給主角', 'x_selfshield'],
  ['40% 以下的敵人', 'x_execute'], ['擊倒野生契獸時締約', 'x_kobind'], ['投石命中的敵人 3 秒內', 'x_mark'],
];
const ARM_NAME: Record<Arm, string> = { war: '主戰', cmd: '指揮', bond: '締約' };
const TYPE: Record<Kind, string> = { start: '', small: '小格', mix: '混合格', notable: '中格', big: '大格', key: '傳說格' };
const COL: Record<Arm, [string, string, string]> = { war: ['#d8442a', '#ff8a5a', '#5a1a10'], cmd: ['#e8b048', '#ffe07a', '#5a3e10'], bond: ['#4fae4a', '#a8f08a', '#173a16'] };
const ARMI: Record<Arm, number> = { war: 0, cmd: 1, bond: 2 };
const RAD: Record<Kind, number> = { start: 28, small: 16, mix: 16, notable: 21, big: 28, key: 34 };
/** species that never count as a new contract: partners (story), the old starters and the hatched egg */
const PARTNERS = SPECIES.filter(s => s.partner).map(s => s.id);
/** species that give no shard: the partners, plus the three old starters only on a save that began with them */
const noCount = () => { const party = read<{ sp: string }[]>('bf.party', []); return new Set(party.some(m => PARTNERS.includes(m.sp)) ? PARTNERS : ['emberfox', 'mossshell', 'dawnwing', ...PARTNERS]); };
/** commands 1–3 come from the class (heroClass.ts); the board's 號令/守護/契約之光 cells unlock them for every class */
const CMDS = () => CLS().cmds;
/** 弓手/法師: a 「揮劍」 cell means the hero's attack hitting */
const swingTxt = (t: string) => isCls('blade') ? t : t.replace(/揮劍/g, '攻擊');
const unlocked = (k: number) => perk(UNLOCK[k]);
/** a big cell's name/description for the current class */
function skillOf(k: string): { name: string; desc: string } {
  const u = (UNLOCK as readonly string[]).indexOf(k), cl = CLS();
  if (u >= 0 && cl.id !== 'blade') { const c = cl.cmds[u]; return { name: c.name, desc: `按 ${u + 1}：${c.desc}（冷卻 ${c.cd} 秒）` }; }
  const cc = classCell(k); if (cc) return { name: cc.name, desc: `${cc.desc}<br><small>${cl.name}專屬格</small>` };
  return SKILL[k];
}

function layout() {
  const cells = new Map<string, Cell>();
  for (const n of (BOARD as { nodes: (Omit<Cell, 'id' | 'nb'> & { id: number })[] }).nodes) {
    const c: Cell = { ...n, id: String(n.id), nb: [] };
    if (c.t === 'notable' || c.t === 'key') c.k = NAMED[c.name!] ?? `${c.t}_${c.id}`;
    if (c.name === '不屈') c.desc = '每場戰鬥第一隻生命歸零的契獸，以 20% 生命留在場上繼續打（夜裡每晚一次）';
    if (c.name === '殘火') c.desc = '投石命中留下燃燒 3 秒，每秒＝投石的 20%（再命中只刷新時間）';
    if (c.t === 'mix') c.k = MIXED.find(([t]) => c.desc!.includes(t))?.[1] ?? `mix_${c.id}`;
    cells.set(c.id, c);
  }
  for (const [a, b] of (BOARD as { edges: number[][] }).edges) { const p = cells.get(String(a))!, q = cells.get(String(b))!; p.nb.push(q); q.nb.push(p); }
  return cells;
}
const cost = (c: Cell) => c.cost;

const img = (u: string) => Object.assign(new Image(), { src: u });
const CLSICONS = img(CLS().icons), ICONS = img(skillUrl), SMALLS = img(smallUrl), EMB = img(emblemUrl), NOTABLE = img(notableUrl), KEYS = img(keyUrl);

interface Seen { sp: string[]; ruins: string[]; lords: number; q: number; boss: number; /** 地標碎片 (AN) */ lm?: number; /** 異色 species contracted (one 碎片 each) */ shiny?: number }
interface Save { taken: string[]; seen?: Seen }
const KEY = 'bf.emblem';
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } };

export class Emblem {
  readonly cells = layout();
  private s: Save = read<Save>(KEY, { taken: ['0'] });
  /** board view: pan (px) and zoom */
  private vx = 40; private vy = 10; private Z = 0.72; private drag: [number, number] | null = null; private moved = 0;
  private win = document.createElement('div');
  private cv = document.createElement('canvas');
  private bar = document.createElement('div');
  private stars: HTMLImageElement[] = [];
  private hover: Cell | null = null;
  private flash: { c: Cell; t: number } | null = null;
  private parts: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = [];
  private cd: Record<string, number> = { rally: 0, guard: 0, light: 0, roll: 0 };
  private ready: Record<string, boolean> = {};
  private checkT = 0;
  private toastEl: HTMLDivElement | null = null; private toastN = 0; private toastT = 0;
  private cleared = 0;

  constructor(private battle: Battle, private wild: Wildlife, private player: Player, private busy: () => boolean) {
    this.win.className = 'crest'; this.bar.className = 'cmdbar';
    this.cv.width = 900; this.cv.height = 720;
    document.body.appendChild(this.bar);
    battle.heroTag = () => this.free() > 0 ? `<img class="crestdot" src="${emblemUrl}" title="有 ${this.free()} 點紋章沒用（按 K）">` : '';
    // 迎擊: being hit resets the dodge (once every 10 s)
    battle.onHeroHit = () => { if (perk('n_parry') && this.parryT <= 0 && this.cd.roll > 0) { this.cd.roll = 0; this.parryT = 10; } };
    // the sword's flame arc is drawn in the hero's action sheet now (no separate slash effect)
    // first run on an old save: everything already achieved counts (a 「補發」 toast)
    if (!this.s.seen) { const now = this.tally(), n = this.earned(now); this.s.seen = now; this.save(); if (n) setTimeout(() => this.toast(n, '補發：已完成的締約、遺跡、巢主與委託'), 1500); try { localStorage.setItem('bf.emblem.v', '2'); } catch { /* ignore */ } }
    // shards (v2): an old save counted 1 point each for species, lords and commissions; recount, refund the board if over
    else if (localStorage.getItem('bf.emblem.v') !== '2') { try { localStorage.setItem('bf.emblem.v', '2'); } catch { /* ignore */ } if (this.free() < 0) { this.s.taken = ['0']; this.save(); setTimeout(() => this.battle.toastOut('紋章點重新計算（新物種、巢主、委託改給紋章碎片，2 片合成 1 點），紋章盤已全部退點，請按 K 重新點', '#ffd27a'), 2500); } }
    // the board changed shape (v4): an old board's cells are gone, so every point goes back
    if (this.s.taken.some(id => !this.cells.has(id))) { this.s.taken = ['0']; this.save(); setTimeout(() => this.battle.toastOut('紋章盤改版了，紋章點已全部退回（按 K 重新點）', '#ffe7a0'), 2500); }
    this.cleared = this.s.seen.boss;
    this.apply(true);
    this.renderBar();
    addEventListener('keydown', e => {
      if (e.code === 'KeyK' && !e.repeat) { if (this.win.isConnected) this.close(); else if (!this.busy()) this.open(); return; }
      if (this.win.isConnected) {
        if (e.code === 'Escape') this.close();
        else if (e.code === 'KeyF' && this.hover) { this.take(this.hover); this.info(); }
        else if (e.code === 'KeyR') this.reset();
        return;
      }
      if (e.code === 'KeyQ' && !e.repeat) this.roll();
      if (/^Digit[1-3]$/.test(e.code) && (this.battle.active || this.battle.posting) && !document.querySelector('.menu')) this.cmd(+e.code.slice(5) - 1);
    });
    // drag to pan, wheel to zoom 0.4–1.1, click (without dragging) to take
    const mpos = (e: MouseEvent): [number, number] => { const r = this.cv.getBoundingClientRect(); return [(e.clientX - r.left) * this.cv.width / r.width, (e.clientY - r.top) * this.cv.height / r.height]; };
    this.cv.addEventListener('pointerdown', e => { this.drag = mpos(e); this.moved = 0; this.cv.setPointerCapture(e.pointerId); });
    this.cv.addEventListener('pointermove', e => {
      if (this.drag) { const [mx, my] = mpos(e); this.vx += mx - this.drag[0]; this.vy += my - this.drag[1]; this.moved += Math.abs(mx - this.drag[0]) + Math.abs(my - this.drag[1]); this.drag = [mx, my]; this.vx = Math.max(-1000, Math.min(1000, this.vx)); this.vy = Math.max(-1000, Math.min(1000, this.vy)); }
      else { const c = this.cellAt(e); if (c && c !== this.hover) { this.hover = c; this.info(); } }
    });
    this.cv.addEventListener('pointerup', e => { this.drag = null; if (this.moved > 6) return; const c = this.cellAt(e); if (c) this.take(c); });
    this.cv.addEventListener('wheel', e => { e.preventDefault(); const z0 = this.Z; this.Z = Math.max(0.4, Math.min(1.1, this.Z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); this.vx *= this.Z / z0; this.vy *= this.Z / z0; }, { passive: false });
    this.win.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null; if (!b) return;
      if (b.dataset.act === 'close') this.close(); else if (b.dataset.act === 'reset') this.reset(); else if (b.dataset.act === 'take' && this.hover) { this.take(this.hover); this.info(); }
    });
  }

  // ------------------------------------------------------------------ points
  private tally(): Seen {
    const ch = read<{ species?: string[]; lords?: number; beat?: Record<string, string>; q?: Record<string, { s: string }> }>('bf.ch1q', {});
    return {
      sp: (ch.species ?? []).filter(id => !noCount().has(id)),
      ruins: read<string[]>('bf.ruins', []),
      // one point per nest, the first time its lord is beaten or contracted (a lord that comes back gives none)
      lords: ch.beat ? Object.keys(ch.beat).length : Math.min(ch.lords ?? 0, 6),
      q: Object.values(ch.q ?? {}).filter(o => o?.s === 'done').length,
      boss: localStorage.getItem('bf.ch1') === '1' ? 1 : 0,
      lm: lmShards(),
      shiny: dexShinyList().length,
    };
  }
  /** 紋章碎片: one per new species, nest lord (once per nest) and commission; two make one point (spec: hero growth v2) */
  private shards(t = this.s.seen!) { return t.sp.length + t.lords + t.q + (t.lm ?? 0) + (t.shiny ?? 0); }
  private earned(t = this.s.seen!) { return Math.floor(this.shards(t) / 2) + t.ruins.length + t.boss * 2; }
  private spent() { return this.s.taken.reduce((a, id) => a + cost(this.cells.get(id)!), 0); }
  free() { return this.earned() - this.spent(); }
  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* ignore */ } }

  /** New points since the last look: one toast, summed, naming what gave them. */
  private check() {
    const now = this.tally(), was = this.s.seen!, why: string[] = [];
    const nsp = now.sp.filter(id => !was.sp.includes(id));
    if (nsp.length) why.push(`新物種：${nsp.map(id => SPECIES.find(s => s.id === id)?.name ?? id).join('、')}`);
    const nru = now.ruins.filter(n => !was.ruins.includes(n));
    if (nru.length) why.push(`點亮遺跡：${nru.join('、')}`);
    if (now.lords > was.lords) why.push('巢主');
    if (now.q > was.q) why.push('完成委託');
    if ((now.lm ?? 0) > (was.lm ?? 0)) why.push('啟用地標');
    // 12/17 使用者：第二次異色也跳「第一次」— it is once per species, so name the species
    if ((now.shiny ?? 0) > (was.shiny ?? 0)) why.push(`異色${dexShinyList().slice(was.shiny ?? 0).map(id => SPECIES.find(s => s.id === id)?.name ?? id).join('、')}（這個物種第一次）`);
    if (now.boss > was.boss) why.push('章節首領 +2');
    const n = this.earned(now) - this.earned(was);
    this.s.seen = now; this.save();
    // an old save that counted every lord: more spent than earned now, so the board is refunded for free
    if (this.free() < 0) { this.s.taken = ['0']; this.save(); this.apply(); setTimeout(() => this.battle.toastOut('紋章點重新計算（新物種、巢主、委託改給紋章碎片，2 片合成 1 點），紋章盤已全部退點，請按 K 重新點', '#ffd27a'), 3000); }
    const ds = this.shards(now) - this.shards(was), merged = Math.floor(this.shards(now) / 2) - Math.floor(this.shards(was) / 2);
    if (ds > 0) this.shardToast(ds, this.shards(now) % 2, merged, n - merged, why.join('・'));
    else if (n > 0) this.toast(n, why.join('・'));
    // each lit ruin: the island heart gives the hero more health (6% of the chapter's base, until the chapter boss)
    if (now.ruins.length !== was.ruins.length && !now.boss) { this.apply(); if (now.ruins.length > was.ruins.length) setTimeout(() => this.battle.toastOut(`島心的力量回到你身上：生命上限 +${Math.round(this.chBase() * 0.06) * (now.ruins.length - was.ruins.length)}`, '#ffe7a0'), 2200); }
    if (now.boss !== this.cleared) { this.cleared = now.boss; this.apply(); if (now.boss) setTimeout(() => this.battle.toastOut('主角變強了：基礎生命 +50、攻擊 +5', '#ffe7a0'), 4200); }
    else if (n) this.battle.renderParty();
  }

  /** Board → hero numbers and perks (heroPerks.ts), and the hero's max health. */
  private apply(first = false) {
    let hp = 0, atk = 0, dr = 0; const perks = new Set<string>();
    for (const id of this.s.taken) {
      const c = this.cells.get(id); if (!c) continue;
      if (c.t === 'small') { if (c.k === 'hp') hp += 0.08; else if (c.k === 'atk') atk += 0.08; else dr += 0.04; }
      else if (c.t !== 'start') { const cc = c.t === 'big' ? classCell(c.k) : undefined; perks.add(cc ? cc.k : c.k); if (cc?.k === 'a_scout') perks.add('eye'); }
    }
    HERO.perks = perks;
    const P = (k: string) => perks.has(k);
    if (P('n_heart')) atk += 0.12;
    if (P('n_iron')) { hp += 0.12; dr += 0.04; }
    if (P('x_hpteam')) hp += 0.04;
    if (P('x_atkbind')) atk += 0.04;
    if (P('k_home')) hp -= 0.15;
    HERO.hurt = P('k_blade') ? 1.2 : 1;
    HERO.bind = (P('a_friend') ? 0.15 : 0) + (P('n_kin') ? 0.08 : 0) + (P('x_bindteam') ? 0.04 : 0) + (P('x_atkbind') ? 0.04 : 0);
    HERO.teamHp = (P('n_unity') ? 0.1 : 0) + (P('x_bindteam') ? 0.02 : 0);
    HERO.teamAtk = (P('banner') ? 0.1 : 0) + (P('x_hpteam') ? 0.02 : 0);
    HERO.teamRate = P('n_drum') ? 0.1 : 0;
    HERO.teamHurt = (P('n_calm') ? 0.92 : 1) * (isCls('mage') ? 0.95 : 1); // 潮識: the whole team +5% defence
    HERO.cdMul = Math.max(0.5, 1 - (P('command') ? 0.25 : 0) - (P('k_marshal') ? 0.5 : 0));
    HERO.cmdPlus = P('n_horn') ? 2 : 0;
    const base = this.chBase() + (this.cleared ? 0 : Math.round(this.chBase() * 0.06) * (this.s.seen?.ruins.length ?? 0)), baseAtk = 10 + 5 * this.cleared;
    HERO.atk = (baseAtk / 10) * (1 + atk) * (P('k_blade') ? 1.4 : 1) * (P('k_marshal') ? 0.7 : 1);
    HERO.dr = Math.min(0.35, 0.15 + dr);
    const h = this.battle.hero, max = Math.round(base * (1 + hp) * CLS().hp); // 弓手 70%, 法師 85%
    if (first) { const saved = read<number>('bf.herohp', -1); h.max = max; h.hp = saved >= 0 ? Math.min(max, saved) : max; }
    else { const k = h.max > 0 ? h.hp / h.max : 1; h.max = max; if (h.hp > 0) h.hp = Math.max(1, Math.round(max * k)); }
    this.battle.renderParty();
  }
  /** the chapter's base health (100 / 150 / 200 / 250); lit ruins add 6% of it each until the chapter boss falls */
  private chBase() { return 100 + 50 * this.cleared; }
  private shardToast(got: number, half: number, merged: number, other: number, why: string) {
    noteDrop('shard', got, halfUrl);
    this.toastEl?.remove(); const el = this.toastEl = document.createElement('div'); el.className = 'crestToast shardToast'; document.body.appendChild(el);
    this.toastT = performance.now(); this.toastN = 0;
    const pic = merged > 0 ? `<div class="crestmerge" style="background-image:url(${mergeUrl})"></div>` : `<img class="embhalf" src="${halfUrl}" alt="">`;
    const pts = merged + Math.max(0, other);
    el.innerHTML = `${pic}<div><b>紋章碎片 +${got}（${merged > 0 ? 2 : half}/2）</b>${pts > 0 ? `<br><b class="pt">紋章點 +${pts}，按 <kbd>K</kbd> 分配</b>` : ''}<br><span>${why}</span></div>`;
    el.classList.add('show');
    setTimeout(() => { if (this.toastEl === el) { el.remove(); this.toastEl = null; } }, 4200);
    if (merged > 0) sfx('levelup');
    // the first shard: what shards are
    let seen = false; try { seen = localStorage.getItem('bf.tip.shard') === '1'; localStorage.setItem('bf.tip.shard', '1'); } catch { seen = true; }
    if (!seen) setTimeout(() => {
      const c = document.createElement('div'); c.className = 'tipcard';
      c.innerHTML = `<b>紋章碎片</b><div>締約新物種、打倒巢主（每個巢穴一次）、完成委託各給 1 片碎片。</div><div>2 片碎片會合成 1 紋章點，用來點紋章盤（K）。點亮遺跡和打倒章節首領直接給紋章點。</div><button class="wbtn">知道了</button>`;
      c.querySelector('button')!.addEventListener('click', () => c.remove()); document.body.appendChild(c); setTimeout(() => c.remove(), 20000);
    }, 4400);
  }
  private take(c: Cell) {
    if (this.s.taken.includes(c.id) || !c.nb.some(n => this.s.taken.includes(n.id))) return;
    if (this.free() < cost(c)) { sfx('interrupt'); return; }
    this.s.taken.push(c.id); this.save(); this.apply(); sfx('bindOk');
    this.flash = { c, t: performance.now() };
    const col = COL[c.a ?? 'cmd'];
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; this.parts.push({ x: c.x, y: c.y, vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 1.6, l: 1, c: i % 2 ? col[1] : '#fff6c8' }); }
    this.head(); this.info(); this.renderBar();
  }
  private nearFire() { const p = this.player.p; return Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 4; }
  private reset() {
    if (!this.nearFire() || this.s.taken.length <= 1) return;
    this.s.taken = ['0']; this.save(); this.apply(); sfx('charge'); this.head(); this.info(); this.renderBar();
  }

  // ------------------------------------------------------------------ board window
  private open() {
    this.check();
    this.win.innerHTML = `<div class="whead"><b>紋章盤</b><button data-act="close" class="btn">關閉（K）</button></div>
      <div class="pg2 cpg"><div class="panel2 cboard"><div class="cstat"><span class="pts"><img src="${emblemUrl}">紋章點 <b class="big ptn"></b></span><span class="stat"></span>
        <span class="lgd"><i style="background:#d8442a"></i>主戰 <i style="background:#e8b048"></i>指揮 <i style="background:#4fae4a"></i>締約 <i style="background:linear-gradient(90deg,#e8b048 50%,#4fae4a 50%)"></i>混合</span></div>
        <div class="bwrap cvwrap"></div><div class="cmini">小格 1 點・中格 2・大格 3・傳說格 5・和已點的格子相連才能點</div></div>
      <div class="cside"><div class="panel2 detail info"></div><div class="panel2 src2 src"></div><div class="panel2 hintbox"></div></div></div>`;
    this.win.querySelector('.bwrap')!.appendChild(this.cv);
    document.body.appendChild(this.win);
    this.head(); this.info();
    const loop = (t: number) => { if (!this.win.isConnected) return; const w = this.cv.clientWidth, h = this.cv.clientHeight; if (w > 50 && h > 50 && (this.cv.width !== w || this.cv.height !== h)) { this.cv.width = w; this.cv.height = h; } this.draw(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  private close() { this.win.remove(); this.hover = null; }
  private head() {
    if (!this.win.isConnected) return;
    const q = (s: string) => this.win.querySelector(s) as HTMLElement;
    q('.ptn').textContent = `${this.free()}`;
    q('.stat').innerHTML = `<span>生命 <b>${this.battle.hero.max}</b></span><span>攻擊 <b>${Math.round(HERO.atk * 10)}</b></span><span>受傷減免 <b>${Math.round(HERO.dr * 100)}%</b></span>`;
    const near = this.nearFire(), d = Math.round(Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z));
    q('.hintbox').innerHTML = `<span class="k">R</span> 重點：營火旁免費，全部退回<br><small>${near ? (this.s.taken.length > 1 ? '現在在營火旁，可以重點' : '還沒點任何格子') : `現在離營火 ${d} m，要回營地才能重點`}</small>`;
    const t = this.s.seen!;
    const sh = this.shards(t) % 2;
    q('.src').innerHTML = `<h4>紋章來源 <small>共 ${this.earned()} 點</small></h4><div class="shardrow"><img src="${halfUrl}" alt="">碎片 <b>${sh} / 2</b><div class="cap"><i style="width:${sh * 50}%;background:#ffd23a"></i></div></div>
      <div class="stat"><span>遺跡</span><b>${t.ruins.length} 點</b><span>碎片合成</span><b>${Math.floor(this.shards(t) / 2)} 點（新物種 ${t.sp.length}・巢主 ${t.lords}・委託 ${t.q}${t.lm ? `・地標 ${t.lm}` : ''}）</b><span>章節首領</span><b>${t.boss * 2}</b></div>`;
  }
  private info() {
    if (!this.win.isConnected) return;
    const el = this.win.querySelector('.info') as HTMLElement, c = this.hover;
    if (!c) { el.innerHTML = '<p>把滑鼠移到格子上看說明。亮金框的格子可以點。</p>'; return; }
    let n: string, d: string, icon: string;
    if (c.t === 'start') { n = '起點'; d = '紋章盤的中心，一開始就點亮。'; icon = `<img src="${emblemUrl}">`; }
    else if (c.t === 'big') { n = skillOf(c.k).name; d = skillOf(c.k).desc; icon = this.iconHtml(c); }
    else if (c.t === 'notable' || c.t === 'key') { n = c.name!; d = swingTxt(c.desc!) + (c.t === 'key' ? '<br><small>傳說格：很強但有代價</small>' : ''); icon = this.iconHtml(c); }
    else if (c.t === 'mix') { n = '混合格'; d = swingTxt(c.desc!); icon = this.iconHtml(c); }
    else { n = SMALL[c.k].name; d = '小格：以基礎值百分比加成。' + (c.k === 'dr' ? '受傷減免最多 35%（內建 15%）。' : ''); icon = this.iconHtml(c); }
    const tk = this.s.taken.includes(c.id), av = !tk && c.nb.some(o => this.s.taken.includes(o.id));
    const st = tk ? '已點' : av ? (this.free() >= cost(c) ? '可點（點一下學習）' : '紋章點不夠') : '鎖住：要先點相連的格子';
    const arm = c.t === 'mix' ? `${ARM_NAME[c.a!]}／${ARM_NAME[c.b!]}・混合格` : c.a ? `${ARM_NAME[c.a]}・${TYPE[c.t]}` : '';
    const ok = av && this.free() >= cost(c), col = tk ? '#9ff0a0' : ok ? '#ffe7a0' : '#a89878';
    el.innerHTML = `<div class="big ttl">${icon}<div><div class="nm">${n}</div>${arm ? `<span class="chip">${arm}</span>` : ''}<span class="chip">${cost(c)} 點</span></div></div><p>${d}</p>
      <div class="stat"><span>狀態</span><b style="color:${col}">${st.replace('（點一下學習）', '')}</b></div>${ok ? '<div class="btns"><span class="wb main" data-act="take"><span class="k">F</span> 點這格</span></div>' : ''}`;
  }
  /** icon sheet, index and drawn size for a cell */
  private iconOf(c: Cell): [HTMLImageElement, string, number, number, number] {
    if (c.t === 'big') { const u = (UNLOCK as readonly string[]).indexOf(c.k); if (u >= 0 && !isCls('blade')) return [CLSICONS, CLS().icons, CLS().cmds[u].icon, 24, 48]; const cc = classCell(c.k); if (cc) return [CLSICONS, CLS().icons, cc.icon, 24, 48]; return [ICONS, skillUrl, SKILL[c.k].i, 24, 48]; }
    if (c.t === 'key') return [KEYS, keyUrl, ARMI[c.a!], 32, 64];
    if (c.t === 'notable') return [NOTABLE, notableUrl, ARMI[c.a!], 16, 32];
    return [SMALLS, smallUrl, SMALL[c.t === 'mix' ? 'mix' : c.k].i, 16, 24];
  }
  private iconHtml(c: Cell) {
    const [, url, i, n, s0] = this.iconOf(c), s = Math.max(32, s0), cols = c.t === 'big' ? 15 : c.t === 'small' || c.t === 'mix' ? 4 : 3;
    void n; return `<i class="cicon" style="width:${s}px;height:${s}px;background:url(${url}) -${i * s}px 0/${cols * s}px ${s}px"></i>`;
  }
  private pos(c: { x: number; y: number }): [number, number] { return [Math.round(this.cv.width / 2 + c.x * this.Z + this.vx), Math.round(this.cv.height / 2 + c.y * this.Z + this.vy)]; }
  private cellAt(e: MouseEvent) {
    const r = this.cv.getBoundingClientRect(), mx = (e.clientX - r.left) * this.cv.width / r.width, my = (e.clientY - r.top) * this.cv.height / r.height;
    let best: Cell | null = null, bd = 1e9;
    this.cells.forEach(c => { const [x, y] = this.pos(c), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = c; } });
    return best && bd < RAD[(best as Cell).t] + 4 ? best : null;
  }
  private draw(t: number) {
    const bx = this.cv.getContext('2d')!, W = this.cv.width, H = this.cv.height, taken = (c: Cell) => this.s.taken.includes(c.id), can = (c: Cell) => !taken(c) && c.nb.some(taken);
    const hex = (x: number, y: number, r: number, k = 6) => { bx.beginPath(); for (let i = 0; i < k; i++) { const a = (k === 6 ? Math.PI / 6 : Math.PI / 8) + i * 2 * Math.PI / k; bx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } bx.closePath(); };
    bx.clearRect(0, 0, W, H); bx.imageSmoothingEnabled = false;
    this.cells.forEach(c => c.nb.forEach(n => {
      if (+n.id < +c.id) return; const [x0, y0] = this.pos(c), [x1, y1] = this.pos(n), on = taken(c) && taken(n);
      bx.strokeStyle = on ? COL[(c.t === 'start' ? n.a : c.a) ?? 'cmd'][1] : taken(c) || taken(n) ? '#8a6a3e' : '#4a3a2a'; bx.lineWidth = on ? 3 : 2; bx.beginPath(); bx.moveTo(x0, y0); bx.lineTo(x1, y1); bx.stroke();
    }));
    const br = 0.5 + 0.5 * Math.sin(t / 300);
    this.cells.forEach(c => {
      const [x, y] = this.pos(c); if (x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
      const R = RAD[c.t], tk = taken(c), av = can(c), col = COL[c.a ?? 'cmd'], sides = c.t === 'key' ? 8 : 6;
      if (c.t === 'start') { hex(x, y, R); bx.fillStyle = '#1a120c'; bx.fill(); bx.drawImage(EMB, x - 24, y - 24, 48, 48); return; }
      hex(x, y, R + 3, sides); bx.fillStyle = '#140e0a'; bx.fill();
      if (c.t === 'big' || c.t === 'key') { hex(x, y, R + 3, sides); bx.strokeStyle = tk ? col[1] : av ? '#e2b45a' : '#3a2e22'; bx.lineWidth = 2; bx.stroke(); }
      hex(x, y, R, sides);
      if (c.t === 'mix') {
        const g = bx.createLinearGradient(x - R, y, x + R, y);
        g.addColorStop(0.5, tk || av ? COL[c.a!][tk ? 0 : 2] : '#3a3026'); g.addColorStop(0.5, tk || av ? COL[c.b!][tk ? 0 : 2] : '#3a3026'); bx.fillStyle = g;
      } else bx.fillStyle = tk ? col[0] : av ? col[2] : '#3a3026';
      bx.fill();
      if (av) { bx.strokeStyle = `rgba(255,215,110,${0.45 + 0.55 * br})`; bx.lineWidth = 2.5; bx.stroke(); } else { bx.strokeStyle = tk ? col[1] : '#4a3e30'; bx.lineWidth = 1.5; bx.stroke(); }
      if (c.t === 'key' && !tk) { bx.save(); bx.globalAlpha = 0.25 + 0.2 * br; hex(x, y, R + 8, 8); bx.strokeStyle = col[1]; bx.lineWidth = 2; bx.stroke(); bx.restore(); }
      const [im, , i, n, s] = this.iconOf(c);
      bx.save(); if (!tk && !av) bx.filter = 'grayscale(1) brightness(.62)'; else if (!tk) bx.filter = 'brightness(.85)';
      bx.drawImage(im, i * n, 0, n, n, Math.round(x - s / 2), Math.round(y - s / 2), s, s); bx.restore();
      if (this.hover === c) { hex(x, y, R + 5, sides); bx.strokeStyle = '#fff'; bx.lineWidth = 1.5; bx.stroke(); }
      if (this.flash?.c === c && t - this.flash.t < 250) { hex(x, y, R, sides); bx.fillStyle = `rgba(255,255,255,${1 - (t - this.flash.t) / 250})`; bx.fill(); }
    });
    this.parts = this.parts.filter(p => (p.l -= 0.02) > 0);
    for (const p of this.parts) { p.x += p.vx / this.Z; p.y += p.vy / this.Z; const [x, y] = this.pos(p); bx.globalAlpha = p.l; bx.fillStyle = p.c; bx.fillRect(x, y, 3, 3); }
    bx.globalAlpha = 1;
    // overview in the corner, with the visible window
    const mm = 110, ms = mm / 2600, ox = W - mm / 2 - 8, oy = 8 + mm / 2;
    bx.fillStyle = '#000a'; bx.fillRect(W - mm - 8, 8, mm, mm);
    this.cells.forEach(c => { const b = c.t === 'key' || c.t === 'big' ? 3 : 2; bx.fillStyle = taken(c) ? COL[c.a ?? 'cmd'][1] : can(c) ? '#e2b45a' : '#5a4a3a'; bx.fillRect(ox + c.x * ms - 1, oy + c.y * ms - 1, b, b); });
    bx.strokeStyle = '#ffe7a0'; bx.lineWidth = 1; bx.strokeRect(ox + (-this.vx - W / 2) / this.Z * ms, oy + (-this.vy - H / 2) / this.Z * ms, W / this.Z * ms, H / this.Z * ms);
  }

  // ------------------------------------------------------------------ roll and commands
  private roll() {
    const h = this.battle.hero;
    if (this.busy() || h.down > 0 || h.hp <= 0 || this.cd.roll > 0) return;
    const fast = perk('roll'), cl = CLS().id, from = this.player.p.clone();
    // 後躍: 4 m backward, the next arrow ×1.5 / 水遁: 4 m forward in a blink, a slowing puddle left behind
    if (!this.player.roll(cl === 'mage' ? 0.1 : 0.18, cl === 'blade' ? 3 : 4, cl === 'archer')) return;
    if (cl === 'archer') HERO.nextShot = 1.5;
    if (cl === 'mage') HERO.puddles.push({ x: from.x, z: from.z, t: 4 });
    h.roll = fast ? 0.6 : 0.4; h.rollAge = 0; this.cd.roll = this.rollCd();
    if (perk('n_step')) HERO.stepT = 2; // 燃步
    if (perk('k_gust')) HERO.gust = true; // 疾風身法
    this.fxAt(dustUrl, 32, 4, 0.08, 1, false, true, this.player.p.clone()); // dust where the dash starts
  }
  /** 潮識: standing in water, commands cool down 20% faster */
  private waterCd() { return isCls('mage') && (inShallow(this.player.p.x, this.player.p.z) || (perk('m_flood') && isFlood())) ? 0.8 : 1; }
  private rollCd() { return (perk('roll') ? 2 : 3) + (perk('k_gust') ? 1 : 0); }
  private parryT = 0;
  private cmd(i: number) {
    const c = CMDS()[i]; if (!unlocked(i) || (this.cd[c.id] ?? 0) > 0) return;
    if (!this.battle.command(c.id)) return;
    this.battle.heroAct?.('cast');
    this.cd[c.id] = c.cd * HERO.cdMul * this.waterCd();
  }
  private renderBar() {
    const bl = isCls('blade'), url = bl ? skillUrl : CLS().icons, W = bl ? 720 : 720;
    const slots = [{ id: 'roll', key: 'Q', on: true, i: bl ? 2 : 1, nm: CLS().q.name }, ...CMDS().map((c, k) => ({ id: c.id, key: `${k + 1}`, on: unlocked(k), i: bl ? SKILL[c.id].i : c.icon, nm: c.name }))];
    this.bar.innerHTML = slots.map(s => `<div class="slot${s.on ? '' : ' off'}" data-id="${s.id}" data-code="${s.key === 'Q' ? 'KeyQ' : 'Digit' + s.key}" title="${s.nm}（點一下＝按 ${s.key}）">${s.on ? `<i class="ic" style="background:url(${url}) -${s.i * 48}px 0/${W}px 48px"></i>` : ''}<b>${s.key}</b><s></s><em></em></div>`).join('');
    for (const s of slots) this.ready[s.id] = true;
  }
  private tickBar() {
    for (const el of this.bar.querySelectorAll<HTMLElement>('.slot')) {
      const id = el.dataset.id!, left = this.cd[id], full = id === 'roll' ? this.rollCd() : CMDS().find(c => c.id === id)!.cd * HERO.cdMul * this.waterCd();
      const sh = el.querySelector('s') as HTMLElement, em = el.querySelector('em') as HTMLElement;
      if (left > 0) { sh.style.background = `conic-gradient(transparent ${(1 - left / full) * 360}deg, rgba(10,8,6,.68) 0)`; em.textContent = `${Math.ceil(left)}`; this.ready[id] = false; }
      else if (!this.ready[id]) { this.ready[id] = true; sh.style.background = ''; em.textContent = ''; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    }
  }

  // ------------------------------------------------------------------ feedback
  private toast(n: number, why: string) {
    // several at once add up into one 「紋章 +N」
    if (this.toastEl && performance.now() - this.toastT < 3500) { this.toastN += n; }
    else { this.toastEl?.remove(); this.toastN = n; this.toastEl = document.createElement('div'); this.toastEl.className = 'crestToast'; document.body.appendChild(this.toastEl); }
    this.toastT = performance.now();
    this.toastEl.innerHTML = `<img src="${emblemUrl}"><div><b>紋章 +${this.toastN}</b><br><span>${why}</span><br><small>按 <kbd>K</kbd> 打開紋章盤</small></div>`;
    this.toastEl.classList.remove('show'); void this.toastEl.offsetWidth; this.toastEl.classList.add('show');
    const el = this.toastEl; setTimeout(() => { if (this.toastEl === el && performance.now() - this.toastT >= 3900) { el.remove(); this.toastEl = null; } }, 4000);
    sfx('levelup');
  }
  /** A flipbook drawn over the hero (sword light, roll dust), placeholder until real frames. */
  private fxAt(url: string, px: number, n: number, step: number, scale: number, spin: boolean, ground = false, at?: THREE.Vector3) {
    const cam = this.battle.cam; if (!cam) return;
    const el = document.createElement('div'), sz = px * 2 * scale; el.className = 'herofx';
    Object.assign(el.style, { width: `${sz}px`, height: `${sz}px`, backgroundImage: `url(${url})`, backgroundSize: `${n * sz}px ${sz}px` });
    document.body.appendChild(el);
    let f = 0; const tick = () => {
      if (f >= n) { el.remove(); return; }
      const v = (at ?? this.player.p).clone(); v.y += ground ? 0.1 : 0.8; v.project(cam);
      el.style.left = `${(v.x * 0.5 + 0.5) * innerWidth - sz / 2}px`; el.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight - sz / 2}px`;
      el.style.backgroundPosition = `-${f * sz}px 0`; el.style.transform = spin ? `rotate(${f * 90}deg)` : `scaleX(${this.player.face >= 0 ? 1 : -1})`;
      f++; setTimeout(tick, step * 1000);
    };
    tick();
  }

  update(dt: number, camera: THREE.Camera) {
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    HERO.dewT = Math.max(0, HERO.dewT - dt);
    for (const p of HERO.puddles) p.t -= dt; HERO.puddles = HERO.puddles.filter(p => p.t > 0);
    HERO.stepT = Math.max(0, HERO.stepT - dt); this.parryT = Math.max(0, this.parryT - dt);
    this.tickBar();
    this.bar.style.display = this.battle.active || this.cd.roll > 0 || unlocked(0) || unlocked(1) || unlocked(2) ? '' : 'none';
    this.checkT -= dt;
    if (this.checkT <= 0) { this.checkT = 1; this.check(); dockBadge('KeyK', Math.max(0, this.free())); try { localStorage.setItem('bf.herohp', JSON.stringify(Math.round(this.battle.hero.hp))); } catch { /* ignore */ } if (this.win.isConnected) this.head(); }
    // 慧眼: a star over A/S wild beasts within 30 m
    const show = perk('eye') ? this.wild.list.filter(w => !w.battle && !w.lord && w.apt && (gradeOf(w.apt) === 'A' || gradeOf(w.apt) === 'S') && w.c.root.position.distanceTo(this.player.p) < 30) : [];
    while (this.stars.length < show.length) { const s = Object.assign(document.createElement('img'), { src: starUrl, className: 'aseye' }); document.body.appendChild(s); this.stars.push(s); }
    this.stars.forEach((s, i) => {
      const w = show[i]; if (!w) { s.style.display = 'none'; return; }
      const v = w.c.root.position.clone(); v.y += w.c.height + 0.7; v.project(camera);
      s.style.display = v.z < 1 ? '' : 'none'; s.style.left = `${(v.x * 0.5 + 0.5) * innerWidth - 12}px`; s.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight - 12}px`;
    });
  }
}
