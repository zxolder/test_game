import * as THREE from 'three';
import { Creature } from '../creatures/creature';
import { ELEMENT_INFO, Element, RARITY, SPECIES, Species } from '../creatures/species';
import { blocked } from '../world/collision';
import type { Explore } from '../world/explore';
import type { Wild, Wildlife } from '../world/wildlife';
import { CAMP, zoneAt } from '../world/zones';

// Step 3, battles happen right where you meet the creature: a ring lights up on the ground,
// your contracted beasts fight on their own, and you decide when to contract (capture) or retreat.

// ------------------------------------------------------------------ rules
interface Base { hp: number; atk: number; def: number; rate: number; move: number; range: number; skill: string }
export const BASE: Record<string, Base> = {
  emberfox: { hp: 60, atk: 12, def: 3, rate: 1.25, move: 3.4, range: 1.0, skill: '焰尾爆' },
  mossshell: { hp: 100, atk: 8, def: 7, rate: 0.8, move: 1.8, range: 1.0, skill: '苔癒' },
  voltrhino: { hp: 85, atk: 14, def: 5, rate: 0.75, move: 2.2, range: 1.2, skill: '雷鳴衝' },
  mushkin: { hp: 65, atk: 11, def: 3, rate: 0.95, move: 2.4, range: 3.6, skill: '孢暗吸' },
  dawnwing: { hp: 55, atk: 10, def: 2, rate: 1.1, move: 3.0, range: 4.0, skill: '曦光羽' },
  bubblefrog: { hp: 62, atk: 10, def: 3, rate: 1.0, move: 2.6, range: 3.4, skill: '泡泡彈' },
  windweasel: { hp: 52, atk: 11, def: 2, rate: 1.45, move: 3.8, range: 1.0, skill: '疾風連斬' },
  shardcrab: { hp: 110, atk: 9, def: 9, rate: 0.7, move: 1.6, range: 1.0, skill: '硬殼' },
  glowmoth: { hp: 50, atk: 7, def: 2, rate: 1.0, move: 2.8, range: 3.8, skill: '螢光粉' },
  shadecat: { hp: 58, atk: 15, def: 3, rate: 1.35, move: 4.0, range: 1.0, skill: '影襲' },
  mossdeer: { hp: 80, atk: 9, def: 5, rate: 0.9, move: 3.2, range: 3.0, skill: '森之歌' },
  stonehound: { hp: 120, atk: 11, def: 10, rate: 0.75, move: 2.0, range: 1.0, skill: '守門咆哮' },
  seraph: { hp: 90, atk: 16, def: 6, rate: 1.0, move: 3.2, range: 1.3, skill: '焰翼斬' },
};
/** How each species' skill works. */
const KIND: Record<string, string> = {
  emberfox: 'burst', mossshell: 'heal', voltrhino: 'chain', mushkin: 'drain', dawnwing: 'teamheal',
  bubblefrog: 'slow', windweasel: 'multi', shardcrab: 'shell', glowmoth: 'dust', shadecat: 'blink', mossdeer: 'song', stonehound: 'roar', seraph: 'flamewing',
};
/** fire → plant → thunder → fire; light and dark hurt each other. */
const BEATS: Partial<Record<Element, Element[]>> = {
  fire: ['plant'], plant: ['thunder', 'water'], thunder: ['fire', 'water'], water: ['fire', 'rock'], wind: ['plant'], rock: ['thunder', 'wind'], light: ['dark'], dark: ['light'],
};
export const mult = (a: Element, d: Element) => BEATS[a]?.includes(d) ? 1.5 : BEATS[d]?.includes(a) && !(a === 'light' || a === 'dark') ? 0.7 : 1;
/** Individual aptitude 0.9–1.1, fixed per beast by its seed. */
export const aptitude = (seed: number) => 0.9 + 0.2 * ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1;
/** Ability = base × (1 + 0.12 × (Lv − 1)) × rarity × aptitude. */
export const statsOf = (sp: Species, lv: number, apt = 1) => {
  const b = BASE[sp.id], k = (1 + (lv - 1) * 0.12) * RARITY[sp.rarity ?? 0].mult * apt;
  return { max: Math.round(b.hp * k), atk: b.atk * k, def: b.def * k, rate: b.rate, move: b.move, range: b.range, skill: b.skill };
};
export const MAX_LV = 30;
/** XP to go from Lv L to L+1. */
export const xpNeed = (lv: number) => Math.round(30 * lv ** 1.6);
/** XP one beast of level `mine` gets for knocking out a foe: 15 × foe Lv × rarity × level-gap factor. */
export function xpFor(mine: number, foeLv: number, rarity = 0) {
  const d = foeLv - mine;
  if (d <= -3) return 1;
  const gap = d >= 0 ? 1 + Math.min(0.5, d * 0.1) : d === -1 ? 0.5 : 0.1;
  return Math.max(1, Math.round(15 * foeLv * RARITY[rarity].mult * gap));
}
/** Give XP to a member, levelling up as needed; returns the level-up lines. */
export function grantXp(m: { lv: number; xp: number; c: { name: string } }, xp: number) {
  const lines: string[] = [];
  m.xp += xp;
  while (m.lv < MAX_LV && m.xp >= xpNeed(m.lv)) { m.xp -= xpNeed(m.lv); m.lv++; lines.push(`${m.c.name} 升到 Lv${m.lv}`); }
  if (m.lv >= MAX_LV) m.xp = 0;
  return lines;
}
/** A member's stats including forged charms (+10% health and attack each). */
export const memberStats = (m: { sp: string; lv: number; seed: number; charm?: number; bond?: number }) => {
  const sp = spById(m.sp), s = statsOf(sp, m.lv, aptitude(m.seed)), k = 1 + (m.charm ?? 0) * 0.1, h = 1 + hearts(m) * 0.02;
  return { ...s, max: Math.round(s.max * k * h), atk: s.atk * k * h, def: s.def * h };
};
/** Bond: 0–5 hearts, 10 points each (15 for rare and up). Each heart is +2% to every stat. */
export const heartCost = (sp: string) => (spById(sp).rarity ?? 0) >= 2 ? 15 : 10;
export const hearts = (m: { sp: string; bond?: number }) => Math.min(5, Math.floor((m.bond ?? 0) / heartCost(m.sp)));
export function addBond(m: { sp: string; bond?: number }, n: number) { m.bond = Math.min(5 * heartCost(m.sp), (m.bond ?? 0) + n); }

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// ------------------------------------------------------------------ party
interface MemberData { sp: string; lv: number; xp: number; seed: number; shiny: boolean; hp: number; charm?: number; stay?: boolean; /** camp job: the building it works at */ job?: string; bond?: number }
export interface Member extends MemberData { c: Creature; speed: number; /** out at a gathering beacon */ away?: { x: number; z: number }; /** walking to or from a beacon (the beacon moves it) */ walking?: boolean; /** went out on a beacon today (bond) */ posted?: boolean; /** night defence post (camp tower defence) */ post?: { x: number; y: number; z: number } }
const START: MemberData[] = [
  { sp: 'emberfox', lv: 1, xp: 0, seed: 11, shiny: false, hp: -1 },
  { sp: 'mossshell', lv: 1, xp: 0, seed: 12, shiny: false, hp: -1 },
  { sp: 'dawnwing', lv: 1, xp: 0, seed: 13, shiny: false, hp: -1 },
];
const SLOTS: [number, number][] = [[-1.2, 1.1], [1.2, 1.1], [0, 2.1], [-2.1, 2.4], [2.1, 2.4]];
export const spById = (id: string) => SPECIES.find(s => s.id === id)!;

interface Unit {
  c: Creature; side: 0 | 1; el: Element; hp: number; max: number; atk: number; def: number; rate: number; move: number; range: number; skill: string;
  mana: number; cd: number; target?: Unit; alive: boolean; speed: number; lunge: number; hit: number; base: number;
  member?: Member; wild?: Wild; bar: HTMLDivElement; dead: number;
  /** status timers (seconds) and shield points */
  slow: number; stun: number; guard: number; weak: number; regen: number; shield: number; boss?: boolean;
}

interface Fx { obj: THREE.Object3D; life: number; max: number; tick: (k: number, o: THREE.Object3D) => void }
const glowMat = (hex: string, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
const ringGeo = new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2);
// the arena: a low glowing wall that fades upward, tall enough to read above the grass
const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0);
const fadeTex = (() => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 64; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,.55)'); g.addColorStop(0.97, '#fff'); g.addColorStop(1, 'rgba(255,255,255,.3)');
  x.fillStyle = g; x.fillRect(0, 0, 1, 64); return new THREE.CanvasTexture(c);
})();

export class Battle {
  party: Member[] = [];
  active = false;
  /** Set by the camp: beast den raises the party size, the forge makes contracts easier. */
  contractBonus = 0;
  /** Out in the dark wild the party does not recover on its own. */
  noRegen = false;
  /** Dusk and night: members with a post stand guard there instead of following. */
  posting = false;
  /** Camp cooking: today's attack boost and contract bonus. */
  atkBuff = 1;
  tempContract = 0;
  /** Where creatures left at camp (獸舍：留守) wait. */
  home = { x: CAMP.x - 6, z: CAMP.z - 0.5 };
  /** Hit feel: hit-stop time and camera shake strength, read by the world view. */
  freeze = 0;
  shake = 0;
  private units: Unit[] = [];
  private center = new THREE.Vector3();
  private R = 6;
  private arena: THREE.Mesh;
  private fx: Fx[] = [];
  private shots: { m: THREE.Mesh; from: Unit; to: Unit; t: number; dmg: number; skill: boolean }[] = [];
  private layer = document.createElement('div');
  private panel = document.createElement('div');
  private hint = document.createElement('div');
  private banner = document.createElement('div');
  private cool = 0;
  private lastDir = new THREE.Vector3(0, 0, 1);
  private endT = 0;
  private outcome: '' | 'win' | 'lose' | 'flee' = '';
  private log: string[] = [];

  constructor(private scene: THREE.Scene, private wild: Wildlife, private explore: Explore, private player: { p: THREE.Vector3 }) {
    this.layer.className = 'labels'; this.panel.className = 'party'; this.hint.className = 'bhint'; this.banner.className = 'banner big';
    document.body.append(this.layer, this.panel, this.hint, this.banner);
    const am = glowMat('#ffb45a', 1.4); am.map = fadeTex; am.side = THREE.DoubleSide;
    this.arena = new THREE.Mesh(wallGeo, am); this.arena.visible = false; this.arena.renderOrder = 2;
    scene.add(this.arena);
    for (const d of store.get<MemberData[]>('bf.party', START)) this.addMember(d, player.p);
    addEventListener('keydown', e => {
      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'KeyZ' && !this.active) this.challenge();
      if (e.code === 'KeyC' && this.active) this.contract();
      if (e.code === 'KeyX' && this.active) this.finish('flee');
    });
    this.renderParty();
  }

  private addMember(d: MemberData, at: THREE.Vector3, c?: Creature) {
    const sp = spById(d.sp);
    c ??= new Creature(sp, { level: d.lv, seed: d.seed, shiny: d.shiny });
    if (!c.root.parent) { c.root.position.set(at.x + Math.random() * 2 - 1, 0, at.z + 1.5); this.scene.add(c.root); }
    const m: Member = { ...d, c, speed: 0 };
    if (m.hp < 0) m.hp = memberStats(m).max;
    this.party.push(m);
    return m;
  }
  save() { store.set('bf.party', this.party.map(({ sp, lv, xp, seed, shiny, hp, charm, stay, job, bond }) => ({ sp, lv, xp, seed, shiny, hp, charm, stay, job, bond }))); }

  /** Let a beast go back to the wild. */
  release(m: Member) {
    const u = this.units.find(o => o.member === m);
    if (u) { u.alive = false; u.bar.remove(); this.units = this.units.filter(o => o !== u); }
    this.party = this.party.filter(o => o !== m);
    this.onRelease?.(m);
    m.c.dispose(); this.renderParty(); this.save();
  }
  onRelease?: (m: Member) => void;
  /** Set by the camp: is there a honey berry (peek) / use one. Honey berries make a contract 15% likelier. */
  useHoney?: (peek: boolean) => boolean;
  /** Rebuild any beast whose level changed (its size and markings follow the level). */
  rebuildLevels() {
    for (const m of this.party) if (m.c.level !== m.lv) {
      const pos = m.c.root.position.clone(), rot = m.c.root.rotation.y;
      m.c.dispose();
      m.c = new Creature(spById(m.sp), { level: m.lv, seed: m.seed, shiny: m.shiny });
      m.c.root.position.copy(pos); m.c.root.rotation.y = rot; this.scene.add(m.c.root);
      m.hp = memberStats(m).max;
    }
  }
  /** Test helper: every beast back to Lv1. */
  resetLevels() {
    if (this.active) return this.toast('戰鬥中不能重設', '#ff8a7a');
    for (const m of this.party) { m.lv = 1; m.xp = 0; }
    this.rebuildLevels(); this.renderParty(); this.save();
    this.toast('測試：所有契獸回到 Lv1', '#ffe7a0');
  }
  /** Set by the camp: how many may come along, and how many the den can house. */
  outMax = () => 3;
  stayMax = () => 0;
  private pendingU: Unit | null = null;
  private relEl = document.createElement('div');

  // ------------------------------------------------------------------ encounters
  private nearestWild(max: number) {
    const p = this.player.p; let best: Wild | null = null, bd = max;
    for (const w of this.wild.list) { const d = w.c.root.position.distanceTo(p); if (d < bd && !w.battle) { bd = d; best = w; } }
    return best;
  }

  challenge(w = this.nearestWild(6)) {
    if (!w || this.active) return;
    // only beasts actually with you can fight: if none is up, don't start a fight you lose on the spot
    const ready = (m: Member) => m.hp > 0 && !m.away && (!m.stay || (this.posting && !!m.post));
    if (!this.party.some(ready)) { if (this.cool < 0) { this.cool = 4; this.toast('身邊沒有能戰鬥的契獸（倒下或都留在營地），先回營地休息', '#ff8a7a'); } return; }
    const p = this.player.p, q = w.c.root.position;
    this.center.set((p.x + q.x) / 2, 0, (p.z + q.z) / 2);
    const foes = [w, ...this.wild.list.filter(o => o !== w && !o.battle && o.c.root.position.distanceTo(q) < 5)].slice(0, 3);
    this.units = [];
    this.party.forEach(m => { if (m.hp > 0 && !m.stay && !m.away && !(this.posting && m.post)) this.units.push(this.unit(m.c, 0, m.hp, { member: m })); });
    // everyone is on a night post: they leave it to help rather than let you fight alone
    if (!this.units.length) this.party.forEach(m => { if (m.hp > 0 && !m.away && m.post) this.units.push(this.unit(m.c, 0, m.hp, { member: m })); });
    for (const f of foes) { f.battle = true; this.units.push(this.unit(f.c, 1, -1, { wild: f })); }
    this.active = true; this.outcome = ''; this.log = [];
    this.arena.visible = true; this.arena.position.set(this.center.x, Creature.ground ? Creature.ground(this.center.x, this.center.z) : 0, this.center.z); this.arena.scale.set(this.R, 0.7, this.R);
    this.show(`遭遇 ${foes.map(f => f.c.name).join('、')}`, foes.length > 1 ? '群體戰' : zoneAt(q.x, q.z).name);
  }

  private unit(c: Creature, side: 0 | 1, hp: number, o: { member?: Member; wild?: Wild }): Unit {
    const s = o.member ? memberStats(o.member) : statsOf(c.species, c.level, aptitude(c.seed)), bar = document.createElement('div');
    if (side === 0) s.atk *= this.atkBuff;
    bar.className = `ubar ${side ? 'foe' : 'ally'}`;
    bar.innerHTML = `<b>${c.name} <small>Lv${c.level}</small></b><div class="hp"><i></i></div><div class="mp"><i></i></div>`;
    this.layer.appendChild(bar);
    return { c, side, el: c.species.element, hp: hp < 0 ? s.max : hp, ...s, mana: side ? 20 : 0, slow: 0, stun: 0, guard: 0, weak: 0, regen: 0, shield: 0, cd: 0.4 + Math.random() * 0.6, alive: true, speed: 0, lunge: 0, hit: 0, base: c.root.scale.x, bar, dead: 0, ...o };
  }

  // ------------------------------------------------------------------ player actions
  private contract() {
    const foes = this.units.filter(u => u.side === 1 && u.alive).sort((a, b) => a.hp / a.max - b.hp / b.max);
    const u = foes[0]; if (!u || !u.wild) return;
    const honey = this.useHoney?.(true) ?? false;
    if (!honey && this.explore.inv.berry < 1) return this.toast('締約需要 1 個漿果', '#ff8a7a');
    if (u.hp / u.max > 0.4) return this.toast(`${u.c.name} 還太有精神，先打到血量 40% 以下`, '#ffd27a');
    if (honey) this.useHoney?.(false); else this.explore.spend('berry', 1);
    const chance = Math.min(0.95, RARITY[u.c.species.rarity ?? 0].contract + this.contractBonus + this.tempContract + (honey ? 0.15 : 0) + 0.35 + (1 - u.hp / u.max) * 0.7 - (u.c.level - 1) * 0.12);
    this.beam(u);
    if (Math.random() < chance) {
      if (this.party.length >= this.outMax() + this.stayMax()) return this.askRelease(u);
      this.bind(u);
    } else {
      u.mana = Math.min(100, u.mana + 40); this.toast(`${u.c.name} 掙脫了契約（成功率 ${Math.round(chance * 100)}%）`, '#ff8a7a');
    }
  }

  /** The contract took, but the den is full: pick one to set free, or give this one up. The fight waits. */
  private askRelease(u: Unit) {
    this.pendingU = u; this.paused = true;
    const list = this.party.filter(m => !m.away);
    this.relEl.className = 'menu release';
    this.relEl.innerHTML = `<h3>契約成功，但小屋住滿了</h3><p>出營＋留守最多 ${this.outMax() + this.stayMax()} 隻。選一隻放生（留下 2 個牠的素材），或放棄 ${u.c.name}。</p>` +
      list.map((m, i) => `<div class="opt" data-rel="${i}"><kbd>${i + 1}</kbd>放生 ${m.c.name} Lv${m.lv}${m.stay ? '（留守）' : ''}</div>`).join('') +
      `<div class="opt" data-rel="-1"><kbd>0</kbd>放棄這次締約（${u.c.name} 會繼續戰鬥）</div>`;
    const done = (i: number) => {
      removeEventListener('keydown', key, true); this.relEl.remove(); this.paused = false;
      const pu = this.pendingU; this.pendingU = null; if (!pu || !pu.alive) return;
      if (i < 0 || !list[i]) { pu.mana = 100; this.toast(`放棄了和 ${pu.c.name} 的契約`, '#c9bfae'); return; }
      this.toast(`${list[i].c.name} 回到了野外`, '#c9bfae'); this.release(list[i]); this.bind(pu);
    };
    const key = (e: KeyboardEvent) => { if (/^Digit[0-9]$/.test(e.code)) { e.stopImmediatePropagation(); done(+e.code.slice(5) - 1); } };
    this.relEl.onclick = e => { const o = (e.target as HTMLElement).closest('[data-rel]') as HTMLElement | null; if (o) done(+o.dataset.rel!); };
    addEventListener('keydown', key, true); document.body.appendChild(this.relEl);
  }
  paused = false;

  private bind(u: Unit) {
    {
      u.alive = false; u.bar.remove();
      if (u.wild) this.wild.release(u.wild); u.wild = undefined; u.c.root.scale.setScalar(u.base); u.c.root.rotation.z = 0;
      // a full party sends the newcomer home to the den
      const stay = this.party.filter(o => !o.stay).length >= this.outMax();
      const m = this.addMember({ sp: u.c.species.id, lv: u.c.level, xp: 0, seed: Math.floor(Math.random() * 1e6), shiny: u.c.shiny, hp: Math.round(u.max * 0.5), stay }, u.c.root.position, u.c);
      if (!stay) this.units.push(this.unit(m.c, 0, m.hp, { member: m }));
      this.toast(`締約成功！${u.c.name} ${stay ? '先回契獸小屋留守（出營名額滿了）' : '加入隊伍'}`, '#ffe7a0');
      this.renderParty(); this.save();
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, time: number, playerMoving: boolean) {
    this.shake = Math.max(0, this.shake - dt * 2.5);
    if (this.paused) return;
    if (this.freeze > 0) { this.freeze -= dt; this.tickFx(dt); return; } // hit-stop
    this.cool -= dt;
    const p = this.player.p;
    if (!this.active) {
      this.follow(dt, time, playerMoving);
      // tougher regions: creatures come at you
      if (this.cool < 0) {
        const w = this.nearestWild(3.2);
        if (w && (w.raid || w.c.species.gait === 'stomp' || zoneAt(w.c.root.position.x, w.c.root.position.z).tier >= 2)) this.challenge(w);
      }
      const near = this.nearestWild(6);
      this.hint.style.display = near ? '' : 'none';
      if (near) this.hint.innerHTML = `<kbd>Z</kbd> 挑戰 ${near.c.name} Lv${near.c.level}`;
      // camp heals, the field slowly regenerates
      const atCamp = Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 12;
      let changed = false;
      for (const m of this.party) {
        const max = memberStats(m).max, before = m.hp;
        m.hp = Math.min(max, m.hp + dt * (atCamp && !this.posting ? max * 0.25 : this.posting ? 0 : m.hp > 0 && !this.noRegen ? max * 0.01 : 0));
        if (Math.round(m.hp) !== Math.round(before)) changed = true;
        m.c.root.rotation.z = m.hp > 0 ? 0 : 1.4;
      }
      if (changed) this.renderParty();
    } else this.fight(dt, time);
    this.tickFx(dt);
  }

  private follow(dt: number, time: number, moving: boolean) {
    const p = this.player.p, prev = this.lastPos ?? p.clone();
    const mv = new THREE.Vector3(p.x - prev.x, 0, p.z - prev.z);
    if (mv.lengthSq() > 1e-5) this.lastDir.lerp(mv.normalize(), Math.min(1, dt * 4)).normalize();
    this.lastPos = p.clone();
    const back = this.lastDir, side = new THREE.Vector3(back.z, 0, -back.x);
    let slot = 0;
    this.party.forEach(m => {
      const g = m.c.root.position, post = this.posting ? m.post : undefined;
      if (post) {
        // guarding: hop onto the post, face outward
        if (Math.hypot(post.x - g.x, post.z - g.z) > 0.3) g.set(post.x, post.y, post.z);
        m.c.lift = post.y; turnTo(m.c.root, Math.atan2(post.x - CAMP.x, post.z - CAMP.z), dt * 4);
        m.c.update(dt, time, 0); return;
      }
      m.c.lift = 0;
      if (m.walking) { m.c.update(dt, time, 2); return; }
      if (m.away) {
        // working a beacon: stay by it
        const bx = m.away.x + 0.9, bz = m.away.z + 0.4;
        if (Math.hypot(bx - g.x, bz - g.z) > 0.3) g.set(bx, 0, bz);
        m.c.update(dt, time, 0); return;
      }
      if (m.stay) {
        // staying at camp: wait by the beast den
        const i = this.party.filter(o => o.stay).indexOf(m), hx = this.home.x + (i % 3) * 1.3 - 1.3, hz = this.home.z + Math.floor(i / 3) * 1.3;
        if (Math.hypot(hx - g.x, hz - g.z) > 0.3) g.set(hx, 0, hz);
        m.c.update(dt, time, 0); return;
      }
      const [sx, sz] = SLOTS[slot++ % SLOTS.length];
      const tx = p.x + side.x * sx - back.x * sz, tz = p.z + side.z * sx - back.z * sz;
      const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz);
      let speed = 0;
      if (d > 14) { g.set(tx, 0, tz); }
      else if (d > 0.35 && m.hp > 0) {
        const v = Math.min(d, dt * Math.min(6.5, 1.2 + d * 1.6)); speed = v / dt / 2.2;
        const nx = g.x + dx / d * v, nz = g.z + dz / d * v;
        if (!blocked(nx, g.z, 0, 0.25)) g.x = nx; if (!blocked(g.x, nz, 0, 0.25)) g.z = nz;
        turnTo(m.c.root, Math.atan2(dx, dz), dt * 8);
      } else if (m.hp > 0 && !moving) turnTo(m.c.root, Math.atan2(back.x, back.z), dt * 2);
      m.speed += (speed - m.speed) * Math.min(1, dt * 6);
      m.c.update(dt, time, m.speed);
    });
  }
  private lastPos?: THREE.Vector3;

  private fight(dt: number, time: number) {
    const p = this.player.p;
    // keep the player inside the ring
    const off = new THREE.Vector3(p.x - this.center.x, 0, p.z - this.center.z);
    if (off.length() > this.R - 0.3) { off.setLength(this.R - 0.3); p.x = this.center.x + off.x; p.z = this.center.z + off.z; }
    this.arena.scale.set(this.R, 0.7 + Math.sin(time * 3) * 0.05, this.R);
    (this.arena.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(time * 4) * 0.15;
    this.hint.style.display = '';
    const foes = this.units.filter(u => u.side === 1 && u.alive);
    const low = foes.find(u => u.hp / u.max <= 0.4);
    this.hint.innerHTML = `<kbd>C</kbd> 締約${low ? `（${low.c.name} 可以締約了）` : '（把對手打到 40% 以下）'} · 漿果 ${this.explore.inv.berry} &nbsp; <kbd>X</kbd> 撤退`;

    for (const u of this.units) {
      const g = u.c.root;
      if (!u.alive && u.side === 1 && !u.wild) continue; // contracted: it fights for you now
      if (!u.alive) {
        u.dead += dt; g.rotation.z = Math.min(1.4, u.dead * 5);
        if (u.side === 1) g.scale.setScalar(u.base * Math.max(0.01, 1 - Math.max(0, u.dead - 0.8) * 2));
        u.c.update(dt, time, 0); continue;
      }
      if (this.outcome) { g.scale.setScalar(u.base); u.c.update(dt, time, 0); this.place(u); continue; }
      u.slow -= dt; u.stun -= dt; u.guard -= dt; u.weak -= dt;
      if (u.regen > 0) { u.regen -= dt; u.hp = Math.min(u.max, u.hp + u.max * 0.02 * dt); }
      if (!u.target?.alive) u.target = this.pick(u);
      const t = u.stun > 0 ? undefined : u.target;
      const sk = u.slow > 0 ? 0.7 : 1;
      let speed = 0;
      if (t) {
        const tp = t.c.root.position, gp = g.position, dx = tp.x - gp.x, dz = tp.z - gp.z, d = Math.hypot(dx, dz);
        turnTo(g, Math.atan2(dx, dz), dt * 8);
        const reach = u.range + 0.25 * (u.c.height + t.c.height);
        if (d > reach) {
          const v = Math.min(d - reach + 0.05, dt * u.move * sk); gp.x += dx / d * v; gp.z += dz / d * v; speed = u.move / 2.2;
        } else {
          u.cd -= dt * sk;
          if (u.cd <= 0) { u.cd = 1 / u.rate; this.attack(u, t); }
        }
        // don't stack on top of each other
        for (const o of this.units) if (o !== u && o.alive) {
          const ox = gp.x - o.c.root.position.x, oz = gp.z - o.c.root.position.z, od = Math.hypot(ox, oz);
          if (od < 0.7 && od > 1e-4) { gp.x += ox / od * (0.7 - od) * 0.5; gp.z += oz / od * (0.7 - od) * 0.5; }
        }
        const c = new THREE.Vector3(gp.x - this.center.x, 0, gp.z - this.center.z);
        if (c.length() > this.R - 0.5) { c.setLength(this.R - 0.5); gp.x = this.center.x + c.x; gp.z = this.center.z + c.z; }
      }
      u.speed += (speed - u.speed) * Math.min(1, dt * 8);
      u.lunge = Math.max(0, u.lunge - dt * 4); u.hit = Math.max(0, u.hit - dt * 5);
      g.scale.setScalar(u.base * (1 + u.hit * 0.12));
      u.c.update(dt, time, u.speed);
      this.place(u);
    }
    // projectiles
    for (const s of [...this.shots]) {
      s.t += dt * 7 / Math.max(1, s.m.position.distanceTo(s.to.c.root.position) + 0.5) * 1.5;
      const a = s.from.c.root.position, b = s.to.c.root.position, k = Math.min(1, s.t);
      s.m.position.set(a.x + (b.x - a.x) * k, 0.5 + s.to.c.height * 0.5 * k + Math.sin(k * Math.PI) * 0.6, a.z + (b.z - a.z) * k);
      s.m.rotation.y += dt * 10;
      if (k >= 1) { this.scene.remove(s.m); this.shots.splice(this.shots.indexOf(s), 1); if (s.to.alive) this.damage(s.from, s.to, s.dmg); }
    }
    // end of battle
    if (!this.outcome) {
      if (!this.units.some(u => u.side === 1 && u.alive)) this.finish('win');
      else if (!this.units.some(u => u.side === 0 && u.alive)) this.finish('lose');
    } else if ((this.endT -= dt) < 0) this.cleanup();
  }

  private place(u: Unit) {
    const v = u.c.root.position.clone(); v.y += u.c.height + 0.35; v.project(this.cam!);
    u.bar.style.display = v.z < 1 && u.alive ? '' : 'none';
    u.bar.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    (u.bar.querySelector('.hp i') as HTMLElement).style.width = `${Math.max(0, u.hp / u.max) * 100}%`;
    (u.bar.querySelector('.mp i') as HTMLElement).style.width = `${Math.min(100, u.mana)}%`;
  }
  cam?: THREE.Camera;
  /** Where the camera should look during a fight (the middle of the ring). */
  get focus() { return this.active ? this.center : null; }

  private pick(u: Unit) {
    const foes = this.units.filter(o => o.side !== u.side && o.alive);
    let best: Unit | undefined, bs = 1e9;
    for (const o of foes) {
      const d = o.c.root.position.distanceTo(u.c.root.position) - (mult(u.el, o.el) > 1 ? 2 : 0);
      if (d < bs) { bs = d; best = o; }
    }
    return best;
  }

  private attack(u: Unit, t: Unit) {
    const skill = u.mana >= 100;
    if (skill) { u.mana = 0; this.cast(u, t); return; }
    u.mana += 25;
    const dmg = u.atk * (u.weak > 0 ? 0.8 : 1) * (0.9 + Math.random() * 0.2);
    if (u.range > 2) {
      const m = new THREE.Mesh(sparkGeo, glowMat(ELEMENT_INFO[u.el].color, 3)); m.scale.setScalar(2.2);
      m.position.copy(u.c.root.position); this.scene.add(m);
      this.shots.push({ m, from: u, to: t, t: 0, dmg, skill: false });
    } else { u.lunge = 1; this.damage(u, t, dmg); }
  }

  private cast(u: Unit, t: Unit) {
    const col = ELEMENT_INFO[u.el].color, allies = this.units.filter(o => o.side === u.side && o.alive);
    const foes = this.units.filter(o => o.side !== u.side && o.alive), at = (o: Unit) => o.c.root.position;
    this.float(u, u.skill, col, true);
    const kind = u.boss ? 'boss' : KIND[u.c.species.id] ?? 'burst';
    if (kind === 'burst' || kind === 'boss') {
      this.ring(at(t), col, 2.2);
      for (const o of foes) if (at(o).distanceTo(at(t)) < 2) this.damage(u, o, u.atk * 1.8, true);
      if (kind === 'boss') { u.shield += u.max * 0.08; for (const o of foes) o.slow = 2; }
    } else if (kind === 'heal') {
      const a = allies.sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
      this.ring(at(a), col, 1.2); this.heal(a, u.atk * 2.8);
    } else if (kind === 'chain') {
      let prev = u, hitN = 0;
      for (const o of foes.sort((x, y) => at(x).distanceTo(at(t)) - at(y).distanceTo(at(t)))) {
        if (hitN++ >= 3) break;
        this.bolt(at(prev), at(o), col); this.damage(u, o, u.atk * 1.4, true); prev = o;
      }
    } else if (kind === 'drain') {
      this.ring(at(t), col, 1.4);
      const d = this.damage(u, t, u.atk * 2, true); this.heal(u, d * 0.3);
    } else if (kind === 'teamheal') {
      this.ring(at(u), col, 3);
      for (const a of allies) this.heal(a, u.atk * 1.2);
      this.damage(u, t, u.atk, true);
    } else if (kind === 'slow') {
      this.ring(at(t), col, 1.4); this.damage(u, t, u.atk * 1.5, true); t.slow = 3; this.float(t, '減速', col);
    } else if (kind === 'multi') {
      u.lunge = 1; for (let i = 0; i < 3; i++) setTimeout(() => { if (t.alive && this.active) this.damage(u, t, u.atk * 0.7, i === 2); }, i * 140);
    } else if (kind === 'shell') {
      this.ring(at(u), col, 1.6); u.shield = u.max * 0.25;
      for (const o of foes) if (at(o).distanceTo(at(u)) < 3) o.target = u;
      this.float(u, '護盾', '#bfe6ff');
    } else if (kind === 'dust') {
      this.ring(at(t), col, 2.4); const night = this.isNight?.() ? 1.5 : 1;
      for (const o of foes) if (at(o).distanceTo(at(t)) < 2.4) { o.weak = 4 * night; this.damage(u, o, u.atk * 0.8, true); }
    } else if (kind === 'blink') {
      const v = foes.sort((x, y) => x.hp / x.max - y.hp / y.max)[0], p = at(v), back = new THREE.Vector3(Math.sin(v.c.root.rotation.y), 0, Math.cos(v.c.root.rotation.y));
      this.sparks(at(u), col, 0.4); u.c.root.position.set(p.x - back.x * 0.8, p.y, p.z - back.z * 0.8); u.target = v;
      this.damage(u, v, u.atk * 3.5, true);
    } else if (kind === 'song') {
      this.ring(at(u), col, 3); for (const a of allies) a.regen = 5; this.float(u, '全隊回復', '#7cff8a');
    } else if (kind === 'flamewing') {
      // a sweeping flaming slash around her, and the team is fired up for a while
      this.ring(at(u), col, 2.8);
      for (const o of foes) if (at(o).distanceTo(at(u)) < 2.8) this.damage(u, o, u.atk * 2, true);
      for (const a of allies) a.weak = 0;
      this.float(u, '全隊鼓舞', col);
    } else if (kind === 'roar') {
      this.ring(at(u), col, 2.6); u.guard = 4;
      for (const o of foes) if (at(o).distanceTo(at(u)) < 2.6) { o.stun = 1; this.float(o, '暈眩', col); }
    }
  }
  /** Set by the camp: puts loot from knocked-out beasts into the bag, returns summary text. */
  onDrops?: (species: Species[]) => string[];
  /** Set by the world: night makes some skills stronger. */
  isNight?: () => boolean;

  private damage(u: Unit, t: Unit, raw: number, skill = false) {
    const crit = Math.random() < 0.12;
    const m = mult(u.el, t.el);
    let dmg = Math.max(1, Math.round(raw * (crit ? 1.6 : 1) * m - t.def * (t.guard > 0 ? 0.9 : 0.6)));
    if (t.shield > 0) { const a = Math.min(t.shield, dmg); t.shield -= a; dmg -= a; if (!dmg) { this.float(t, '格擋', '#bfe6ff'); return 0; } }
    t.hp -= dmg; t.hit = 1; t.mana = Math.min(100, t.mana + 8);
    t.c.flash(crit ? 1.4 : 1);
    // knockback, kept inside the ring
    const tp = t.c.root.position, up = u.c.root.position, dx = tp.x - up.x, dz = tp.z - up.z, d = Math.hypot(dx, dz) || 1;
    const kb = crit ? 0.5 : skill ? 0.45 : 0.22;
    tp.x += dx / d * kb; tp.z += dz / d * kb;
    const cx = tp.x - this.center.x, cz = tp.z - this.center.z, cr = Math.hypot(cx, cz);
    if (cr > this.R - 0.6) { tp.x = this.center.x + cx / cr * (this.R - 0.6); tp.z = this.center.z + cz / cr * (this.R - 0.6); }
    this.freeze = Math.max(this.freeze, crit || skill ? 0.11 : 0.045);
    this.shake = Math.max(this.shake, crit ? 0.32 : skill ? 0.24 : 0.07);
    this.sparks(t.c.root.position, crit ? '#ffffff' : ELEMENT_INFO[u.el].color, t.c.height * 0.6);
    if (crit) this.sparks(t.c.root.position, '#ffd23a', t.c.height * 0.6);
    this.float(t, `${crit ? '暴擊 ' : ''}${dmg}${m > 1 ? ' 效果絕佳' : m < 1 ? ' 效果不佳' : ''}`, crit ? '#ff9a3a' : m > 1 ? '#ffd23a' : m < 1 ? '#9aa4b0' : '#ffffff', crit);
    if (t.hp <= 0) { t.hp = 0; t.alive = false; if (t.member) t.member.hp = 0; else t.c.unfog(); this.log.push(t.c.name); this.shake = Math.max(this.shake, 0.25); }
    return dmg;
  }
  private heal(t: Unit, amt: number) {
    const a = Math.round(Math.min(t.max - t.hp, amt)); if (a <= 0) return;
    t.hp += a; this.float(t, `+${a}`, '#7cff8a');
  }

  private finish(outcome: 'win' | 'lose' | 'flee') {
    if (this.outcome) return;
    this.outcome = outcome; this.endT = outcome === 'flee' ? 0.3 : 2.2;
    const members = this.units.filter(u => u.side === 0 && u.member);
    for (const u of members) u.member!.hp = Math.max(0, Math.round(u.hp));
    if (outcome === 'win') {
      // knocked out (not contracted: a contracted foe has no wild record any more)
      const foes = this.units.filter(u => u.side === 1 && !u.alive && u.wild);
      const lines: string[] = [];
      let xpShown = 0;
      for (const u of members) if (u.alive) {
        const m = u.member!, xp = foes.reduce((s, f) => s + xpFor(m.lv, f.c.level, f.c.species.rarity ?? 0), 0);
        xpShown = Math.max(xpShown, xp);
        lines.push(...grantXp(m, xp));
      }
      const xp = xpShown;
      const dropLines = this.onDrops?.(foes.map(f => f.c.species)) ?? [];
      const berries = foes.length + Math.floor(Math.random() * 2), crystals = foes.filter(u => u.c.level >= 3 || Math.random() < 0.15).length;
      this.explore.give('berry', berries); if (crystals) this.explore.give('crystal', crystals);
      this.show('勝利', [`經驗最多 +${xp}`, `漿果 +${berries}`, crystals ? `晶石 +${crystals}` : '', ...dropLines, ...lines].filter(Boolean).join(' · '));
    } else if (outcome === 'lose') {
      this.show('全員倒下', '你被送回營地，契獸剩 30% 體力');
    } else this.toast('撤退了', '#c9bfae');
    this.save();
  }

  private cleanup() {
    const lose = this.outcome === 'lose';
    for (const u of this.units) {
      u.bar.remove();
      if (u.side === 1 && u.wild) {
        if (!u.alive) { this.wild.release(u.wild); u.c.dispose(); }
        else { u.wild.battle = false; u.c.root.scale.setScalar(u.base); u.c.root.rotation.z = 0; }
      }
    }
    // level-ups rebuild the creature (Lv3 changes its whole look)
    this.rebuildLevels();
    for (const m of this.party) m.c.root.rotation.z = 0;
    if (lose) {
      this.player.p.set(CAMP.x - 3, 0, CAMP.z);
      for (const m of this.party) { m.hp = Math.round(memberStats(m).max * 0.3); m.c.root.position.set(CAMP.x - 3 + Math.random() * 2, 0, CAMP.z + 1.5); }
    } else for (const m of this.party) if (m.hp <= 0) m.hp = 1;
    this.units = []; this.active = false; this.arena.visible = false; this.cool = 6;
    this.renderParty(); this.save();
  }

  /** Morning at camp: everyone gets back a share of their health (fainted ones too). */
  healAll(frac: number) {
    for (const m of this.party) { const max = memberStats(m).max; m.hp = Math.min(max, Math.max(m.hp, 0) + max * frac); }
    this.renderParty(); this.save();
  }

  // ------------------------------------------------------------------ UI
  renderParty() {
    this.panel.innerHTML = '<div class="ptitle">隊伍</div>' + this.party.map(m => {
      const s = memberStats(m), el = ELEMENT_INFO[spById(m.sp).element];
      return `<div class="pm ${m.hp <= 0 ? 'down' : ''}"><div><i style="background:${el.color}"></i>${m.c.name} <small>Lv${m.lv}</small></div>
        <div class="hp"><i style="width:${Math.max(0, m.hp / s.max) * 100}%"></i></div>
        <div class="xp"><i style="width:${m.lv >= MAX_LV ? 100 : (m.xp / xpNeed(m.lv)) * 100}%"></i></div></div>`;
    }).join('');
  }
  private show(title: string, sub: string) {
    this.banner.innerHTML = `<b>${title}</b><span>${sub}</span>`;
    this.banner.classList.remove('show'); void this.banner.offsetWidth; this.banner.classList.add('show');
  }
  private toast(text: string, color: string) {
    const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
    t.style.color = color; document.body.appendChild(t); setTimeout(() => t.remove(), 1600);
  }
  private float(u: Unit, text: string, color: string, big = false) {
    const v = u.c.root.position.clone(); v.y += u.c.height + 0.2; v.project(this.cam!);
    const t = Object.assign(document.createElement('div'), { className: `dmg${big ? ' big' : ''}`, textContent: text });
    t.style.color = color; t.style.left = `${(v.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 30}px`; t.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
    this.layer.appendChild(t); setTimeout(() => t.remove(), 900);
  }

  // ------------------------------------------------------------------ effects
  private sparks(at: THREE.Vector3, col: string, y: number) {
    const mat = glowMat(col, 2.5);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(sparkGeo, mat), v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).multiplyScalar(3);
      m.position.set(at.x, at.y + y, at.z); this.scene.add(m);
      this.fx.push({ obj: m, life: 0.45, max: 0.45, tick: (k, o) => { o.position.addScaledVector(v, 0.016); v.y -= 0.15; o.scale.setScalar(k); } });
    }
  }
  private ring(at: THREE.Vector3, col: string, r: number) {
    const m = new THREE.Mesh(ringGeo, glowMat(col, 2)); m.position.set(at.x, 0.45, at.z); this.scene.add(m);
    this.fx.push({ obj: m, life: 0.6, max: 0.6, tick: (k, o) => { o.scale.setScalar(r * (1.15 - k)); ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k; } });
  }
  private bolt(a: THREE.Vector3, b: THREE.Vector3, col: string) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) { const k = i / 8; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * k + (i % 8 ? (Math.random() - 0.5) * 0.4 : 0), 0.6 + Math.sin(k * Math.PI) * 0.5 + (Math.random() - 0.5) * 0.3, a.z + (b.z - a.z) * k)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(col).multiplyScalar(3), transparent: true }));
    this.scene.add(l);
    this.fx.push({ obj: l, life: 0.25, max: 0.25, tick: (k, o) => { ((o as THREE.Line).material as THREE.LineBasicMaterial).opacity = k; } });
  }
  private beam(u: Unit) {
    const p = this.player.p;
    this.bolt(new THREE.Vector3(p.x, 0.3, p.z), u.c.root.position, '#ffe7a0');
    this.ring(u.c.root.position, '#ffe7a0', 1.6);
  }
  private tickFx(dt: number) {
    for (const f of [...this.fx]) {
      f.life -= dt; f.tick(Math.max(0, f.life / f.max), f.obj);
      if (f.life <= 0) {
        this.scene.remove(f.obj); this.fx.splice(this.fx.indexOf(f), 1);
        const m = f.obj as THREE.Mesh; if (m.geometry !== sparkGeo && m.geometry !== ringGeo) m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    }
  }
}

function turnTo(g: THREE.Object3D, want: number, k: number) {
  let dr = want - g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
  g.rotation.y += dr * Math.min(1, k);
}
