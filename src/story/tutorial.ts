// New-player tutorial (planning spec, 12/10): steps written into the goal box under the clock, each finishing
// itself when done. Chosen on 「新遊戲」 (bf.tut.on); skipping leaves only the first-time tip cards.
// Every step shown is also kept under F1 → 提示.
import * as THREE from 'three';
import type { Camp } from '../camp/camp';
import { spById, type Battle } from '../battle/battle';
import type { Explore } from '../world/explore';
import type { Wildlife, Wild } from '../world/wildlife';
import { SPECIES } from '../creatures/species';
import { TIPS, tipOnce } from '../camp/tips';

interface Ctx { camp: Camp; battle: Battle; explore: Explore; wild: Wildlife; player: { p: THREE.Vector3 }; story: { seen(id: string): boolean }; slow(sec: number): void; ruins: { sites: { x: number; z: number; lit: boolean; beam: THREE.Object3D }[]; next: { x: number; z: number; beam: THREE.Object3D } | null }; open(x: number, z: number): boolean }
interface Step { id: string; day: number; text: () => string; done: (t: Tutorial) => boolean; enter?: (t: Tutorial) => void; card?: string[] }

const K = (k: string) => `<kbd>${k}</kbd>`;
const q = (sel: string) => !!document.querySelector(sel);

export class Tutorial {
  private s: { on: boolean; done: string[] } = (() => { try { return JSON.parse(localStorage.getItem('bf.tut') ?? 'null') ?? { on: false, done: [] }; } catch { return { on: false, done: [] }; } })();
  private cur: Step | null = null;
  private t = 0;
  /** tutorial beasts and per-step counters */
  foe: Wild | null = null;
  private got = { wood: 0, stone: 0 }; private last = { wood: 0, stone: 0 };
  private hint = ''; private charged = false; private cmdT = 0;
  private partyN = 0;
  private arrow: THREE.Mesh | null = null;
  private ruinArrow: THREE.Mesh | null = null;
  private wasActive = false;
  private steps: Step[];

  constructor(private c: Ctx) {
    const { camp, battle, explore } = c;
    this.steps = [
      { id: 'move', day: 1, text: () => `${K('W')}${K('A')}${K('S')}${K('D')} 移動，拖曳滑鼠或 ${K('E')} 轉視角。往金色光柱走，去找燈塔的歐拉`, done: () => c.story.seen('c1_ola_meet') },
      { id: 'fight', day: 1, enter: t => t.spawnFoe(), text: () => this.hint || `附近有一隻落單的小契獸。靠近牠按 ${K('Z')} 挑戰`, done: t => t.foeGone() },
      { id: 'gather', day: 1, enter: t => { t.got = { wood: 0, stone: 0 }; t.last = { wood: explore.inv.wood, stone: explore.inv.stone }; },
        text: () => `走到樹或石頭旁按 ${K('F')} 採集：木材 ${Math.min(3, this.got.wood)}/3、石材 ${Math.min(3, this.got.stone)}/3（紅色果叢可以採漿果，等一下締約要用）`, done: t => t.got.wood >= 3 && t.got.stone >= 3 },
      { id: 'tame', day: 1, enter: t => { t.spawnFoe(); camp.toast('又一隻小契獸出現了（頭上有金色箭頭），這次把牠收為夥伴', '#ffe7a0'); if (explore.inv.berry < 1) explore.give('berry', 1); t.partyN = battle.party.length; },
        text: () => battle.active ? ((battle.foeLow() ?? 1) < 0.4 ? `牠快撐不住了！按 ${K('C')} 締約（要 1 個漿果，畫面會顯示成功率）` : '先把牠打到血量 40% 以下') : `又出現一隻小契獸（頭上有金色箭頭），按 ${K('Z')} 挑戰，這次把牠收為夥伴（締約要餵牠 1 顆漿果，背包裡已經有了）`,
        done: t => battle.party.length > t.partyN || (t.foeGone() && !battle.active && t.respawn()) },
      { id: 'ruin', day: 1, text: () => `去點亮金色箭頭指的遺跡（白色光柱，小地圖金圈；靠近按 ${K('F')} 挑戰試煉）`, done: () => { try { return (JSON.parse(localStorage.getItem('bf.ruins') ?? '[]') as string[]).length > 0; } catch { return false; } } },
      { id: 'crest', day: 1, text: () => `拿到紋章點了！按 ${K('K')} 打開紋章盤，點一格`, done: () => q('.crest') },
      { id: 'storage', day: 1, text: () => `帶著木材和石材回營地蓋倉庫：按 ${K('B')} → 倉庫 → 建造，再點地面放`, done: () => (camp.lv.storage ?? 0) > 0 },
      { id: 'dusk', day: 1, text: () => camp.hour >= 16 ? '天快黑了，回營火邊' : '自由探索：採集、締約、蓋建築。天黑前（16:00 後）回營火', done: () => camp.inCamp && camp.hour >= 17.5,
        card: ['第 1 夜：夜襲', '小地圖邊緣的紅色箭頭＝今晚敵人來的方向', '第 1 夜由你帶著出營隊伍迎擊，靠近敵人就會開打', '主角倒下 10 秒後會在營火旁醒來'] },
      { id: 'roster', day: 2, text: () => `按 ${K('Tab')} 看隊伍：出營、留守，留守的契獸可以派去工作`, done: () => q('.roster') },
      { id: 'house', day: 2, text: () => `舊屋可以修了：按 ${K('B')} → 舊屋 → 修復`, done: () => (camp.lv.house ?? 0) > 0 || camp.day >= 3 },
      { id: 'posts', day: 2, text: () => `按 ${K('B')}，切到「防守點」或「柵欄」分頁，佈置今晚的防線`, done: () => !!camp.placement?.open || q('.placebar') },
      { id: 'beacon', day: 2, text: () => `在野外的豐饒點按 ${K('V')} 插信標，派留守契獸去採集`, done: () => { if (camp.day >= 3) return true; try { return JSON.parse(localStorage.getItem('bf.beacons') ?? '[]').length > 0; } catch { return false; } } },
      { id: 'board', day: 2, text: () => `營地的委託板開了：走過去按 ${K('F')}，${K('J')} 看接下的委託`, done: () => q('.qpanel') || camp.day >= 3 },
      { id: 'forge', day: 2, text: () => `蓋鍛造爐，在爐旁按 ${K('F')} 打護符（契獸越打越強）`, done: () => (camp.lv.forge ?? 0) > 0 || camp.day >= 3 },
    ];
    for (const st of this.steps) TIPS['tut_' + st.id] = { t: '教學', d: [st.text()] };
    battle.onFoeCharge = () => {
      if (!this.cur || this.cur.id !== 'fight' || this.charged) return;
      this.charged = true; c.slow(1.5); this.hint = `敵人頭上出現「！」在蓄力！按 ${K('Z')} 丟石頭打斷`;
    };
    camp.tutLine = () => this.line();
    battle.tutLock = () => this.locked;
    battle.tutKeep = () => this.s.on && this.cur?.id === 'tame';
    battle.tutCalm = () => this.calm;
    battle.tameCue = () => !this.s.on || this.cur?.id === 'tame' || this.s.done.includes('tame');
  }
  get on() { return this.s.on; }
  /** a new step: shown big in the middle of the screen first, then it settles into the goal box (which glows a while) */
  private pop() {
    if (!this.cur) return;
    const day = this.steps.filter(x => x.day === this.cur!.day), n = day.indexOf(this.cur) + 1;
    document.querySelector('.tutpop')?.remove();
    const el = Object.assign(document.createElement('div'), { className: 'tutpop' });
    el.innerHTML = `<small>教學 ${n} / ${day.length}</small><div>${this.cur.text()}</div><i>之後寫在左上角的目標框</i>`;
    document.body.appendChild(el); setTimeout(() => el.remove(), 5200);
    document.body.classList.add('tutnew'); clearTimeout(this.newT); this.newT = window.setTimeout(() => document.body.classList.remove('tutnew'), 9000);
  }
  private newT = 0;
  private save() { try { localStorage.setItem('bf.tut', JSON.stringify(this.s)); } catch { /* ignore */ } }
  private line() {
    if (!this.s.on || !this.cur) return '';
    const day = this.steps.filter(x => x.day === this.cur!.day), n = day.indexOf(this.cur) + 1;
    return `<b>教學 ${n} / ${day.length}</b><span>${this.cur.text()}</span>`;
  }
  /** a lone Lv1 beast a few metres ahead of the player */
  spawnFoe() {
    if (this.foe && this.c.wild.list.includes(this.foe)) return;
    const p = this.c.player.p, sp = SPECIES.find(x => x.id === 'mossshell') ?? SPECIES[0], at = this.spot();
    this.foe = this.c.wild.spawnAt(sp, 1, at.x, at.z, { tut: true });
    if (this.cur?.id === 'tame' && this.c.explore.inv.berry < 1) this.c.explore.give('berry', 1); // a knocked-out / lost tame beast comes back with a berry to try again
  }
  /** a free spot about 6 m from the hero (not in a tree, rock, water or sunk ground), else right beside them */
  private spot() {
    const p = this.c.player.p, a0 = Math.random() * Math.PI * 2;
    for (const r of [6, 4.5, 8, 3]) for (let i = 0; i < 12; i++) { const a = a0 + i / 12 * Math.PI * 2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (this.c.open(x, z)) return { x, z }; }
    return { x: p.x + 1.5, z: p.z };
  }
  /** set while the tutorial runs and has not reached the ruin step: ruin trials wait (null = allowed) */
  ruinGate(): string | null {
    if (!this.s.on || this.s.done.includes('ruin') || this.cur?.id === 'ruin') return null;
    const i = this.steps.findIndex(x => x.id === 'ruin'), cur = this.cur ? this.steps.indexOf(this.cur) : this.steps.findIndex(x => !this.s.done.includes(x.id));
    return cur >= 0 && cur < i ? '先照左上的教學目標做完，再來挑戰遺跡' : null;
  }
  /** which goal the maps ring: undefined = the next ruin (default), null = none (the tutorial wants something else first) */
  mapGoal(): null | undefined { return this.ruinGate() ? null : undefined; }
  private already(st: Step) {
    const { explore, battle } = this.c, read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
    switch (st.id) {
      case 'gather': return explore.inv.wood >= 3 && explore.inv.stone >= 3;
      case 'tame': return battle.party.some(m => !spById(m.sp).partner);
      case 'crest': return (read('bf.emblem')?.taken?.length ?? 0) > 1;
      case 'board': return Object.keys(read('bf.ch1q')?.q ?? {}).length > 0;
      case 'posts': return (read('bf.layout')?.fences?.length ?? 0) > 0;
      case 'beacon': return (read('bf.beacons')?.length ?? 0) > 0;
      default: return st.id !== 'move' && st.id !== 'fight' && st.id !== 'dusk' && st.done(this);
    }
  }
  /** before the 挑戰 step (歐拉 not met yet): Z starts no fight and wild beasts don't attack */
  get calm() { return this.s.on && !this.s.done.includes('fight') && this.cur?.id !== 'fight'; }
  /** fight/tame steps: Z only picks the tutorial beast (battle.tutLock) */
  get locked() { return !!this.cur && (this.cur.id === 'fight' || this.cur.id === 'tame') && !!this.foe && this.c.wild.list.includes(this.foe); }
  foeGone() { return !!this.foe && !this.c.wild.list.includes(this.foe); }
  respawn() { this.foe = null; this.spawnFoe(); return false; }

  update(dt: number) {
    if (!this.s.on) return;
    const { explore, camp, battle } = this.c;
    // gathering counter: only what the bag gains
    for (const r of ['wood', 'stone'] as const) { const d = explore.inv[r] - this.last[r]; if (d > 0) this.got[r] += d; this.last[r] = explore.inv[r]; }
    // fight hints in order: the beasts fight by themselves → commands 1–3 → (on the first wind-up) the stone
    if (this.cur?.id === 'fight' && battle.active) {
      this.cmdT += dt;
      if (!this.charged) this.hint = this.cmdT < 4 ? '開打了！契獸會自動攻擊，你也可以靠近敵人一起打'
        : this.cmdT < 9 ? `右下是技能欄：${K('Q')} 閃躲；指令 ${K('1')}–${K('3')} 在紋章盤點出來後就能按`
        : `敵人頭上出現「！」就是在蓄力，這時按 ${K('Z')} 丟石頭能打斷`;
    }
    // lost the tutorial fight: the hero wakes at camp, so the beast comes back next to them
    if (this.wasActive && !battle.active && battle.outcome === 'lose' && this.locked) { const f = this.foe!; this.c.wild.release(f); f.c.dispose(); this.foe = null; this.spawnFoe(); }
    this.wasActive = battle.active;
    // wandered off (> 40 m) while the fight / contract step waits: the beast comes back near the hero
    if (this.locked && !this.foe!.battle && !battle.active && this.foe!.c.root.position.distanceTo(this.c.player.p) > 40) {
      const at = this.spot(); this.foe!.c.root.position.set(at.x, this.foe!.c.root.position.y, at.z); this.foe!.tx = at.x; this.foe!.tz = at.z;
      camp.toast('教學的小契獸跑到你附近了（頭上有金色箭頭）', '#ffe7a0');
    }
    // the contract step needs a berry in hand: one spent elsewhere (cooking, a failed try) is given back
    if (this.cur?.id === 'tame' && explore.inv.berry < 1 && (battle.active || this.locked)) explore.give('berry', 1);
    // the tutorial beast: a bobbing gold arrow over it, and no other wild beast within 15 m while the step runs
    if (this.locked) {
      const f = this.foe!, fp = f.c.root.position;
      if (!this.arrow) { this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd23a').multiplyScalar(2), toneMapped: false })); this.arrow.rotation.x = Math.PI; }
      if (this.arrow.parent !== f.c.root) f.c.root.add(this.arrow);
      this.arrow.position.y = f.c.height + 1.9 + Math.sin(performance.now() / 250) * 0.12; this.arrow.visible = !f.battle;
      for (const w of [...this.c.wild.list]) if (w !== f && !w.battle && !w.lord && !w.kin && !w.raid && w.c.root.position.distanceTo(fp) < 15) { this.c.wild.release(w); w.c.dispose(); }
    } else if (this.arrow?.parent) this.arrow.removeFromParent();
    // ruin step: a big gold arrow over the next ruin (the easiest still dark; the minimap rings the same one)
    if (this.cur?.id === 'ruin') {
      const best = this.c.ruins.next;
      if (best?.beam.parent) {
        if (!this.ruinArrow) { this.ruinArrow = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.3, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd23a').multiplyScalar(2), toneMapped: false, fog: false })); this.ruinArrow.rotation.x = Math.PI; }
        if (this.ruinArrow.parent !== best.beam.parent) best.beam.parent.add(this.ruinArrow);
        this.ruinArrow.position.set(best.x, 4.6 + Math.sin(performance.now() / 250) * 0.2, best.z);
      }
    } else if (this.ruinArrow?.parent) this.ruinArrow.removeFromParent();
    this.t -= dt; if (this.t > 0) return; this.t = 0.3;
    // never move on mid-conversation (歐拉's first talk used to be cut by the next step's card)
    if (document.body.classList.contains('talking')) return;
    if (!this.cur) {
      const next = this.steps.find(x => !this.s.done.includes(x.id) && x.day <= camp.day);
      if (!next) return;
      // already done before its turn (a board opened earlier, a storehouse already built…): tick it off without starting it
      if (this.already(next)) { this.s.done.push(next.id); this.save(); return; }
      this.cur = next; this.hint = ''; this.cmdT = 0; next.enter?.(this);
      tipSeen('tut_' + next.id); this.pop();
    }
    // steps of a day long gone finish on their own
    if (this.cur.done(this) || camp.day > this.cur.day + 1) {
      const st = this.cur; this.s.done.push(st.id); this.save(); this.cur = null;
      if (st.card) showCard(st.card);
    }
  }
}

function tipSeen(k: string) { try { const a = JSON.parse(localStorage.getItem('bf.tips') ?? '[]') as string[]; if (!a.includes(k)) { a.push(k); localStorage.setItem('bf.tips', JSON.stringify(a)); } } catch { /* ignore */ } }
function showCard(lines: string[]) {
  TIPS.tut_night = { t: lines[0], d: lines.slice(1) }; tipOnce('tut_night');
}
