import * as THREE from 'three';
import type { Battle } from '../battle/battle';
import { gradeOf } from '../battle/aptitude';
import { SPECIES } from '../creatures/species';
import type { Wildlife } from './wildlife';
import type { Player } from './player';
import { CAMP } from './zones';
import { HERO, perk } from './heroPerks';
import { sfx } from '../core/sfx';
import skillUrl from './art/crest/skill-icons.png';
import smallUrl from './art/crest/crest-small.png';
import emblemUrl from './art/crest/emblem.png';
import starUrl from './art/crest/star.png';
import slashUrl from './art/crest/slash.png';
import dustUrl from './art/crest/dust.png';

/**
 * 主角紋章盤 (planning spec 「主角成長與天賦規格」, 定案：紋章盤; art: art-direction/crest).
 * The hero has no level. Emblem points come from new species contracted, ruins lit, nest lords beaten or
 * contracted, commissions done (+1 each) and chapter bosses (+2), all counted from the save, so old saves
 * get theirs at once. K opens a pointy-top hex board: centre crest, 主戰 left, 指揮 upper right, 締約 lower
 * right, 13 cells per arm (big skill cells at 2/5/8/11/13, 3 points) and 2 two-colour mixed cells between
 * each pair of arms, 46 cells. A cell can be taken when it touches a taken one; all of it is refunded free
 * within 4 m of the campfire. Also here: Q dodge roll, commands 1–3 and their cooldown bar, the A/S star.
 */

type Arm = 'war' | 'cmd' | 'bond';
interface Cell { id: string; q: number; r: number; t: 'start' | 'big' | 'small' | 'mix'; k: string; a?: Arm; b?: Arm; nb: Cell[] }

const SKILL: Record<string, { i: number; name: string; desc: string }> = {
  slash: { i: 0, name: '焰劍斬', desc: '戰鬥中 2 公尺內按 Z 改成揮劍，主角攻擊 ×1.2' },
  drain: { i: 1, name: '吸焰', desc: '揮劍命中回復 3% 生命' },
  roll: { i: 2, name: '疾閃', desc: '閃躲冷卻 −1 秒、無敵 0.6 秒，殘影變成火紅色' },
  counter: { i: 3, name: '反擊', desc: '閃躲無敵時被攻擊，自動反擊 ×1.5' },
  whirl: { i: 4, name: '焰劍旋斬', desc: '每第 3 次揮劍變成周圍 2.5 公尺範圍 ×1.5' },
  rally: { i: 5, name: '號令', desc: '按 1：全隊攻速 +30%，8 秒（冷卻 20 秒）' },
  banner: { i: 6, name: '鼓舞', desc: '全隊攻擊 +5%（常駐）' },
  guard: { i: 7, name: '守護', desc: '按 2：生命最低的契獸得到護盾＝主角生命 30%（冷卻 30 秒）' },
  command: { i: 8, name: '統御', desc: '指令冷卻 −20%；夜裡防守點不用主角在場也維持 100%' },
  energy: { i: 9, name: '滿盈', desc: '全隊技能能量開場 +25' },
  chant: { i: 10, name: '速詠', desc: '締約詠唱 1 秒 → 0.6 秒' },
  bond: { i: 11, name: '結緣', desc: '締約成功率 +15%' },
  light: { i: 12, name: '契約之光', desc: '按 3：定住血量最低的敵人 3 秒，期間締約門檻從 40% 放寬到 50%（冷卻 40 秒）' },
  eye: { i: 13, name: '慧眼', desc: '30 公尺內 A/S 資質的野生契獸頭上出現星號' },
  home: { i: 14, name: '興家', desc: '留守工作和派駐產出 +20%' },
};
const SMALL: Record<string, { i: number; name: string }> = { hp: { i: 0, name: '生命 +8%' }, atk: { i: 1, name: '攻擊 +8%' }, dr: { i: 2, name: '受傷減免 +4%' }, mix: { i: 3, name: '混合格' } };
/** mixed cells: the first of each pair is an effect, the second half of each side's stat */
const MIX: Record<string, [string, string][]> = {
  'war|cmd': [['mx_mana', '投石或揮劍命中時，全隊契獸能量 +5'], ['mx_ad', '攻擊 +4%、受傷減免 +2%']],
  'cmd|bond': [['mx_teamheal', '締約成功時，全隊契獸回復 5% 生命'], ['mx_hd', '生命 +4%、受傷減免 +2%']],
  'bond|war': [['mx_bindheal', '締約成功時，主角回復 10% 生命'], ['mx_ha', '生命 +4%、攻擊 +4%']],
};
const ARM_NAME: Record<Arm, string> = { war: '主戰', cmd: '指揮', bond: '締約' };
const COL: Record<Arm, [string, string, string]> = { war: ['#d8442a', '#ff8a5a', '#5a1a10'], cmd: ['#e8b048', '#ffe07a', '#5a3e10'], bond: ['#4fae4a', '#a8f08a', '#173a16'] };
/** species that never count as a new contract: partners (story), the old starters and the hatched egg */
const NO_COUNT = new Set(['emberfox', 'mossshell', 'dawnwing', ...SPECIES.filter(s => s.partner).map(s => s.id)]);
const CMDS: { id: 'rally' | 'guard' | 'light'; cd: number }[] = [{ id: 'rally', cd: 20 }, { id: 'guard', cd: 30 }, { id: 'light', cd: 40 }];

// ------------------------------------------------------------------ board layout (same as the art page)
const D = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const ARMS: { k: Arm; d: number; big: string[] }[] = [
  { k: 'war', d: 3, big: ['slash', 'drain', 'roll', 'counter', 'whirl'] },
  { k: 'cmd', d: 1, big: ['rally', 'banner', 'guard', 'command', 'energy'] },
  { k: 'bond', d: 5, big: ['chant', 'bond', 'light', 'eye', 'home'] },
];
function layout() {
  const cells = new Map<string, Cell>(), key = (q: number, r: number) => `${q},${r}`;
  const add = (q: number, r: number, o: Omit<Cell, 'q' | 'r' | 'nb' | 'id'>) => { if (cells.has(key(q, r))) return null; const c: Cell = { id: key(q, r), q, r, ...o, nb: [] }; cells.set(c.id, c); return c; };
  add(0, 0, { t: 'start', k: 'start' });
  const SMS = ['hp', 'atk', 'dr'];
  ARMS.forEach((A, ai) => {
    let q = 0, r = 0, bi = 0, si = ai; const L = (A.d + 5) % 6, R = (A.d + 1) % 6;
    const steps = [A.d, L, R, L, R, L, R, L, R, L, R, L, R], bigAt = [1, 4, 7, 10, 12];
    steps.forEach((d, i) => { q += D[d][0]; r += D[d][1]; if (bigAt.includes(i)) add(q, r, { t: 'big', k: A.big[bi++], a: A.k }); else add(q, r, { t: 'small', k: SMS[(si++) % 3], a: A.k }); });
  });
  ([[0, 1], [1, 2], [2, 0]] as const).forEach(([a, b]) => {
    const da = D[ARMS[a].d], db = D[ARMS[b].d], m = [da[0] + db[0], da[1] + db[1]], pair = MIX[`${ARMS[a].k}|${ARMS[b].k}`];
    [2, 3].forEach((k, j) => { const o = { t: 'mix' as const, k: pair[j][0], a: ARMS[a].k, b: ARMS[b].k }; if (!add(m[0] * k, m[1] * k, o)) add(m[0] * k + da[0], m[1] * k + da[1], o); });
  });
  cells.forEach(c => D.forEach(([dq, dr]) => { const n = cells.get(key(c.q + dq, c.r + dr)); if (n) c.nb.push(n); }));
  return cells;
}
const cost = (c: Cell) => c.t === 'big' ? 3 : c.t === 'start' ? 0 : 1;
const mixText = (c: Cell) => MIX[`${c.a}|${c.b}`].find(p => p[0] === c.k)![1];

const img = (u: string) => Object.assign(new Image(), { src: u });
const ICONS = img(skillUrl), SMALLS = img(smallUrl), EMB = img(emblemUrl);

interface Seen { sp: string[]; ruins: string[]; lords: number; q: number; boss: number }
interface Save { taken: string[]; seen?: Seen }
const KEY = 'bf.emblem';
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } };

export class Emblem {
  readonly cells = layout();
  private s: Save = read<Save>(KEY, { taken: ['0,0'] });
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
    this.cv.width = 820; this.cv.height = 760;
    document.body.appendChild(this.bar);
    battle.heroTag = () => this.free() > 0 ? `<img class="crestdot" src="${emblemUrl}" title="有 ${this.free()} 點紋章沒用（按 K）">` : '';
    battle.onSwing = whirl => this.fxAt(slashUrl, 64, 4, 0.07, whirl ? 1.5 : 1, whirl);
    // first run on an old save: everything already achieved counts (a 「補發」 toast)
    if (!this.s.seen) { const now = this.tally(), n = this.earned(now); this.s.seen = now; this.save(); if (n) setTimeout(() => this.toast(n, '補發：已完成的締約、遺跡、巢主與委託'), 1500); }
    this.cleared = this.s.seen.boss;
    this.apply(true);
    this.renderBar();
    addEventListener('keydown', e => {
      if (e.code === 'KeyK' && !e.repeat) { if (this.win.isConnected) this.close(); else if (!this.busy()) this.open(); return; }
      if (this.win.isConnected) { if (e.code === 'Escape') this.close(); return; }
      if (e.code === 'KeyQ' && !e.repeat) this.roll();
      if (/^Digit[1-3]$/.test(e.code) && (this.battle.active || this.battle.posting) && !document.querySelector('.menu')) this.cmd(+e.code.slice(5) - 1);
    });
    this.cv.addEventListener('mousemove', e => { this.hover = this.cellAt(e); this.info(); });
    this.cv.addEventListener('click', e => { const c = this.cellAt(e); if (c) this.take(c); });
    this.win.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      if (b.dataset.act === 'close') this.close(); else if (b.dataset.act === 'reset') this.reset();
    });
  }

  // ------------------------------------------------------------------ points
  private tally(): Seen {
    const ch = read<{ species?: string[]; lords?: number; q?: Record<string, { s: string }> }>('bf.ch1q', {});
    return {
      sp: (ch.species ?? []).filter(id => !NO_COUNT.has(id)),
      ruins: read<string[]>('bf.ruins', []),
      lords: ch.lords ?? 0,
      q: Object.values(ch.q ?? {}).filter(o => o?.s === 'done').length,
      boss: localStorage.getItem('bf.ch1') === '1' ? 1 : 0,
    };
  }
  private earned(t = this.s.seen!) { return t.sp.length + t.ruins.length + t.lords + t.q + t.boss * 2; }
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
    if (now.boss > was.boss) why.push('章節首領 +2');
    const n = this.earned(now) - this.earned(was);
    this.s.seen = now; this.save();
    if (n > 0) this.toast(n, why.join('・'));
    if (now.boss !== this.cleared) { this.cleared = now.boss; this.apply(); if (now.boss) setTimeout(() => this.battle.toastOut('主角變強了：基礎生命 +50、攻擊 +5', '#ffe7a0'), 4200); }
    else if (n) this.battle.renderParty();
  }

  /** Board → hero numbers and perks (heroPerks.ts), and the hero's max health. */
  private apply(first = false) {
    let hp = 0, atk = 0, dr = 0; const perks = new Set<string>();
    for (const id of this.s.taken) {
      const c = this.cells.get(id); if (!c) continue;
      if (c.t === 'small') { if (c.k === 'hp') hp += 0.08; else if (c.k === 'atk') atk += 0.08; else dr += 0.04; }
      else if (c.t === 'big' || c.t === 'mix') perks.add(c.k);
      if (c.k === 'mx_ad') { atk += 0.04; dr += 0.02; } else if (c.k === 'mx_hd') { hp += 0.04; dr += 0.02; } else if (c.k === 'mx_ha') { hp += 0.04; atk += 0.04; }
    }
    HERO.perks = perks;
    const base = 100 + 50 * this.cleared, baseAtk = 10 + 5 * this.cleared;
    HERO.atk = (baseAtk / 10) * (1 + atk);
    HERO.dr = Math.min(0.35, 0.15 + dr);
    const h = this.battle.hero, max = Math.round(base * (1 + hp));
    if (first) { const saved = read<number>('bf.herohp', -1); h.max = max; h.hp = saved >= 0 ? Math.min(max, saved) : max; }
    else { const k = h.max > 0 ? h.hp / h.max : 1; h.max = max; if (h.hp > 0) h.hp = Math.max(1, Math.round(max * k)); }
    this.battle.renderParty();
  }
  private take(c: Cell) {
    if (this.s.taken.includes(c.id) || !c.nb.some(n => this.s.taken.includes(n.id))) return;
    if (this.free() < cost(c)) { sfx('interrupt'); return; }
    this.s.taken.push(c.id); this.save(); this.apply(); sfx('bindOk');
    this.flash = { c, t: performance.now() };
    const [x, y] = this.pos(c), col = COL[c.a ?? 'cmd'];
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; this.parts.push({ x, y, vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 1.6, l: 1, c: i % 2 ? col[1] : '#fff6c8' }); }
    this.head(); this.info(); this.renderBar();
  }
  private nearFire() { const p = this.player.p; return Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 4; }
  private reset() {
    if (!this.nearFire() || this.s.taken.length <= 1) return;
    this.s.taken = ['0,0']; this.save(); this.apply(); sfx('charge'); this.head(); this.info(); this.renderBar();
  }

  // ------------------------------------------------------------------ board window
  private open() {
    this.check();
    this.win.innerHTML = `<div class="whead"><b>紋章盤</b><div class="pts"><img src="${emblemUrl}">紋章點 <span class="ptn"></span></div><span class="stat"></span>
      <button data-act="reset" class="btn"></button><button data-act="close" class="btn">關閉（K）</button></div>
      <div class="wbody"><div class="bwrap"></div><div class="side"><div class="info"></div>
      <div class="lg"><div><span style="background:#d8442a"></span>主戰（左）</div><div><span style="background:#e8b048"></span>指揮（右上）</div><div><span style="background:#4fae4a"></span>締約（右下）</div>
      <div><span style="background:linear-gradient(90deg,#e8b048 50%,#4fae4a 50%)"></span>混合格（三區之間）</div>
      <small>和已點的格子相連才能點。在營火 4 公尺內可以免費重點。</small></div><div class="src"></div></div></div>`;
    this.win.querySelector('.bwrap')!.appendChild(this.cv);
    document.body.appendChild(this.win);
    this.head(); this.info();
    const loop = (t: number) => { if (!this.win.isConnected) return; this.draw(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  private close() { this.win.remove(); this.hover = null; }
  private head() {
    if (!this.win.isConnected) return;
    const q = (s: string) => this.win.querySelector(s) as HTMLElement;
    q('.ptn').textContent = `${this.free()}`;
    q('.stat').innerHTML = `生命 <b>${this.battle.hero.max}</b>・攻擊 <b>${Math.round(HERO.atk * 10)}</b>・受傷減免 <b>${Math.round(HERO.dr * 100)}%</b>`;
    const b = q('[data-act=reset]') as HTMLButtonElement, near = this.nearFire();
    b.disabled = !near || this.s.taken.length <= 1; b.textContent = near ? '重點（全部退回）' : '重點（需在營火旁）';
    const t = this.s.seen!;
    q('.src').innerHTML = `<b>紋章來源</b>（共 ${this.earned()} 點）<br>新物種 ${t.sp.length}・遺跡 ${t.ruins.length}・巢主 ${t.lords}・委託 ${t.q}・章節首領 ${t.boss * 2}`;
  }
  private info() {
    if (!this.win.isConnected) return;
    const el = this.win.querySelector('.info') as HTMLElement, c = this.hover;
    if (!c) { el.innerHTML = '<small>把滑鼠移到格子上看說明。亮金框的格子可以點。</small>'; return; }
    let n: string, d: string, icon: string;
    if (c.t === 'start') { n = '起點'; d = '紋章盤的中心，一開始就點亮。'; icon = `<img src="${emblemUrl}">`; }
    else if (c.t === 'big') { n = SKILL[c.k].name; d = SKILL[c.k].desc; icon = this.iconHtml(c); }
    else if (c.t === 'mix') { n = '混合格'; d = mixText(c); icon = this.iconHtml(c); }
    else { n = SMALL[c.k].name; d = '小格：以基礎值百分比加成。' + (c.k === 'dr' ? '受傷減免最多 35%（內建 15%）。' : ''); icon = this.iconHtml(c); }
    const tk = this.s.taken.includes(c.id), av = !tk && c.nb.some(o => this.s.taken.includes(o.id));
    const st = tk ? '已點' : av ? (this.free() >= cost(c) ? '可點（點一下學習）' : '紋章點不夠') : '鎖住：要先點相連的格子';
    const arm = c.t === 'mix' ? `${ARM_NAME[c.a!]}／${ARM_NAME[c.b!]}・混合格` : c.a ? `${ARM_NAME[c.a]}・${c.t === 'big' ? '大格' : '小格'}` : '';
    el.innerHTML = `<div class="ttl">${icon}<div><b>${n}</b><br><small>${arm}</small></div></div><div>${d}</div><small>花費 ${cost(c)} 點・${st}</small>`;
  }
  private iconHtml(c: Cell) {
    const big = c.t === 'big', i = big ? SKILL[c.k].i : SMALL[c.t === 'mix' ? 'mix' : c.k].i, s = big ? 48 : 32;
    return `<i class="cicon" style="width:${s}px;height:${s}px;background:url(${big ? skillUrl : smallUrl}) -${i * s}px 0/${(big ? 15 : 4) * s}px ${s}px"></i>`;
  }
  private pos(c: Cell): [number, number] { const BS = 27; return [410 + BS * Math.sqrt(3) * (c.q + c.r / 2), 380 + BS * 1.5 * c.r]; }
  private cellAt(e: MouseEvent) {
    const r = this.cv.getBoundingClientRect(), mx = (e.clientX - r.left) * 820 / r.width, my = (e.clientY - r.top) * 760 / r.height;
    let best: Cell | null = null, bd = 1e9;
    this.cells.forEach(c => { const [x, y] = this.pos(c), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = c; } });
    return bd < 27 * 1.05 ? best : null;
  }
  private draw(t: number) {
    const bx = this.cv.getContext('2d')!, BS = 27, taken = (c: Cell) => this.s.taken.includes(c.id), can = (c: Cell) => !taken(c) && c.nb.some(taken);
    const hex = (x: number, y: number, r: number) => { bx.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; bx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } bx.closePath(); };
    bx.clearRect(0, 0, 820, 760); bx.imageSmoothingEnabled = false;
    this.cells.forEach(c => c.nb.forEach(n => {
      if (n.id < c.id) return; const [x0, y0] = this.pos(c), [x1, y1] = this.pos(n), on = taken(c) && taken(n);
      bx.strokeStyle = on ? COL[c.a ?? n.a ?? 'cmd'][1] : '#4a3a2a'; bx.lineWidth = on ? 3 : 2; bx.beginPath(); bx.moveTo(x0, y0); bx.lineTo(x1, y1); bx.stroke();
    }));
    const br = 0.5 + 0.5 * Math.sin(t / 300);
    this.cells.forEach(c => {
      const [x, y] = this.pos(c), tk = taken(c), av = can(c), big = c.t === 'big' || c.t === 'start', R = big ? BS * 1.05 : BS * 0.68, col = COL[c.a ?? 'cmd'];
      if (c.t === 'start') { hex(x, y, R + 2); bx.fillStyle = '#1a120c'; bx.fill(); bx.drawImage(EMB, x - 24, y - 24, 48, 48); return; }
      hex(x, y, R + 3); bx.fillStyle = '#140e0a'; bx.fill();
      if (big) { hex(x, y, R + 3); bx.strokeStyle = tk ? col[1] : av ? '#e2b45a' : '#3a2e22'; bx.lineWidth = 2; bx.stroke(); }
      hex(x, y, R);
      if (c.t === 'mix') {
        const g = bx.createLinearGradient(x - R, y, x + R, y), ca = tk || av ? COL[c.a!][tk ? 0 : 2] : '#2a241e', cb = tk || av ? COL[c.b!][tk ? 0 : 2] : '#2a241e';
        g.addColorStop(0.5, ca); g.addColorStop(0.5, cb); bx.fillStyle = g;
      } else bx.fillStyle = tk ? col[0] : av ? col[2] : '#3a3026';
      bx.fill();
      if (av) { bx.strokeStyle = `rgba(255,215,110,${0.45 + 0.55 * br})`; bx.lineWidth = 2.5; bx.stroke(); } else { bx.strokeStyle = tk ? col[1] : '#4a3e30'; bx.lineWidth = 1.5; bx.stroke(); }
      const s = big ? 48 : 32, n = big ? 24 : 16, i = big ? SKILL[c.k].i : SMALL[c.t === 'mix' ? 'mix' : c.k].i;
      bx.save(); if (!tk && !av) bx.filter = 'grayscale(1) brightness(.62)'; else if (!tk) bx.filter = 'brightness(.8)';
      bx.drawImage(big ? ICONS : SMALLS, i * n, 0, n, n, Math.round(x - s / 2), Math.round(y - s / 2), s, s); bx.restore();
      if (this.hover === c) { hex(x, y, R + 5); bx.strokeStyle = '#fff'; bx.lineWidth = 1.5; bx.stroke(); }
      if (this.flash?.c === c && t - this.flash.t < 250) { hex(x, y, R); bx.fillStyle = `rgba(255,255,255,${1 - (t - this.flash.t) / 250})`; bx.fill(); }
    });
    this.parts = this.parts.filter(p => (p.l -= 0.02) > 0);
    for (const p of this.parts) { p.x += p.vx; p.y += p.vy; bx.globalAlpha = p.l; bx.fillStyle = p.c; bx.fillRect(p.x | 0, p.y | 0, 3, 3); }
    bx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ roll and commands
  private roll() {
    const h = this.battle.hero;
    if (this.busy() || h.down > 0 || h.hp <= 0 || this.cd.roll > 0) return;
    const fast = perk('roll');
    if (!this.player.roll(0.18)) return;
    h.roll = fast ? 0.6 : 0.4; this.cd.roll = fast ? 2 : 3;
    this.fxAt(dustUrl, 32, 4, 0.08, 1, false, true, this.player.p.clone()); // dust where the dash starts
  }
  private cmd(i: number) {
    const c = CMDS[i]; if (!perk(c.id) || this.cd[c.id] > 0) return;
    if (!this.battle.command(c.id)) return;
    this.cd[c.id] = c.cd * (perk('command') ? 0.8 : 1);
  }
  private renderBar() {
    const slots = [{ id: 'roll', key: 'Q', on: true, i: 2 }, ...CMDS.map((c, k) => ({ id: c.id, key: `${k + 1}`, on: perk(c.id), i: SKILL[c.id].i }))];
    this.bar.innerHTML = slots.map(s => `<div class="slot${s.on ? '' : ' off'}" data-id="${s.id}">${s.on ? `<i class="ic" style="background:url(${skillUrl}) -${s.i * 48}px 0/720px 48px"></i>` : ''}<b>${s.key}</b><s></s><em></em></div>`).join('');
    for (const s of slots) this.ready[s.id] = true;
  }
  private tickBar() {
    for (const el of this.bar.querySelectorAll<HTMLElement>('.slot')) {
      const id = el.dataset.id!, left = this.cd[id], full = id === 'roll' ? (perk('roll') ? 2 : 3) : CMDS.find(c => c.id === id)!.cd * (perk('command') ? 0.8 : 1);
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
    this.toastEl.innerHTML = `<img src="${emblemUrl}"><div><b>紋章 +${this.toastN}</b><br><span>${why}</span><br><small>按 K 打開紋章盤</small></div>`;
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
    this.tickBar();
    this.bar.style.display = this.battle.active || this.cd.roll > 0 || perk('rally') || perk('guard') || perk('light') ? '' : 'none';
    this.checkT -= dt;
    if (this.checkT <= 0) { this.checkT = 1; this.check(); try { localStorage.setItem('bf.herohp', JSON.stringify(Math.round(this.battle.hero.hp))); } catch { /* ignore */ } if (this.win.isConnected) this.head(); }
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
