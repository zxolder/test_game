import { FOG_HUE } from '../creatures/pixelBeast';
import { heightAt } from '../world/height';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { Creature } from '../creatures/creature';
import { ELEMENT_INFO, SPECIES, type Element } from '../creatures/species';
import { BASE, Battle, Member, grantXp, memberStats, mult, spById, statsOf, xpFor, aptitude, stoneAtk, defCut } from '../battle/battle';
import { sfx } from '../core/sfx';
import type { Explore, Res } from '../world/explore';
import { elMod, weather } from '../world/weather';
import type { Terrain } from '../world/terrain';
import { addCollider } from '../world/collision';
import { CAMP } from '../world/zones';

// Night defence, a small tower defence around the camp. Raiders climb up along three fixed routes.
// At dusk you post creatures: melee and tanks on the choke point of a route (they block it), ranged on
// the rock platform beside it (high ground: +30% range, melee raiders can't reach them). Fences hold a
// route until they are smashed. You can throw stones yourself (Space).

interface Route { id: string; name: string; dir: [number, number]; side: number }
const ROUTES: Route[] = [
  { id: 'nw', name: '西北路', dir: [-0.5, -0.87], side: 1 },
  { id: 'e', name: '東路', dir: [1, 0.1], side: -1 },
  { id: 'sw', name: '西南路', dir: [-0.45, 0.89], side: -1 },
];
const START_R = 34, CHOKE_R = 11, HIGH_R = 12.5, FENCE_R = 14.5, FIRE_R = 2.2, HIGH_Y = 1.25;

interface Slot { id: string; route: Route; kind: 'choke' | 'high'; x: number; z: number; y: number; member?: Member; mark: THREE.Mesh }
interface Fence { route: Route; x: number; z: number; hp: number; g?: THREE.Group }
interface Foe { c: Creature; route: Route; d: number; hp: number; max: number; atk: number; def: number; rate: number; range: number; cd: number; bar: HTMLDivElement; hit: number; alive: boolean; boss?: boolean }
interface Shot { m: THREE.Mesh; a: THREE.Vector3; b: () => THREE.Vector3; t: number; hit: () => void }

const pt = (r: Route, d: number, off = 0) => {
  const [dx, dz] = r.dir, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
  return { x: CAMP.x + ux * d - uz * off, z: CAMP.z + uz * d + ux * off };
};
const markGeo = new THREE.RingGeometry(0.7, 0.95, 32).rotateX(-Math.PI / 2);
const ballGeo = new THREE.SphereGeometry(0.1, 8, 6);

export class Defense {
  slots: Slot[] = [];
  fences: Fence[] = [];
  foes: Foe[] = [];
  /** tonight's plan, announced at dusk */
  plan: { routes: Route[]; n: number; lv: number; boss: boolean; /** main elements of the wave (told at dusk unless foggy) */ els: Element[] }[] = [];
  wave = -1;
  active = false;
  private waveT = 0;
  private queue: { route: Route; lv: number; t: number; boss?: boolean; els?: Element[] }[] = [];
  /** Set by the camp: drops from a knocked-out raider go into the bag. */
  onDrops?: (sp: import('../creatures/species').Species[], boss: boolean) => void;
  /** Called when the chapter boss falls. */
  onBoss?: () => void;
  private shots: Shot[] = [];
  private layer = document.createElement('div');
  private prompt = document.createElement('div');
  private sling = 0;
  private near: Slot | Fence | null = null;
  playerHome = true;
  private fenceHp = 150;
  /** Set by the camp: a knocked-out raider leaves a 霧晶 half the time. */
  fogShard?: () => void;
  private fleeing: { f: Foe; t: number }[] = [];
  /** raiders that reached the fire, running back out with the loot: beat them within 8 s to get it back */
  private thieves: { f: Foe; loot: Partial<Record<Res, number>>; t: number }[] = [];

  constructor(private scene: THREE.Scene, terrain: Terrain, private battle: Battle, private explore: Explore, private player: { p: THREE.Vector3 },
    private ui: { toast(t: string, c: string): void; banner(t: string, s: string): void; breakIn(name: string): Partial<Record<Res, number>>; recover(loot: Partial<Record<Res, number>>): void; lootTag(loot: Partial<Record<Res, number>>): string }) {
    this.layer.className = 'labels'; this.prompt.className = 'prompt';
    document.body.append(this.layer, this.prompt);
    const vb = new VoxelBuilder(new Rng(21));
    for (const r of ROUTES) {
      const c = pt(r, CHOKE_R), h = pt(r, HIGH_R, 2.9 * r.side), f = pt(r, FENCE_R);
      terrain.clearings.push({ x: c.x, z: c.z, r: 1.8 }, { x: h.x, z: h.z, r: 2 }, { x: f.x, z: f.z, r: 1.6 });
      // a dirt path down the route, a rock platform beside it, a lamp post at the choke point
      for (let d = 4; d < START_R - 2; d += 1.1) {
        const q = pt(r, d); vb.add(q.x, 0.03 + heightAt(q.x, q.z), q.z, 1.3, d % 2.2 < 1.1 ? 0x8a7350 : 0x7d6847, { sy: 0.08, jitter: 0.3 });
        if (d > 15 && Math.round(d / 1.1) % 3 === 0) terrain.clearings.push({ x: q.x, z: q.z, r: 2.4 });
      }
      for (let i = 0; i < 9; i++) {
        const ox = (i % 3 - 1) * 0.72, oz = (Math.floor(i / 3) - 1) * 0.72;
        vb.add(h.x + ox, HIGH_Y / 2, h.z + oz, 0.74, i % 2 ? 0x8d8a84 : 0x7b7872, { sy: HIGH_Y, jitter: 0.15 });
        vb.add(h.x + ox, HIGH_Y + 0.04, h.z + oz, 0.72, 0x6f9a4a, { sy: 0.1 });
      }
      vb.add(h.x - 1.2 * r.side, 0.3, h.z, 0.5, 0x7b7872, { sy: 0.6 });
      addCollider(`td-high-${r.id}`, h.x - 1.05, h.x + 1.05, h.z - 1.05, h.z + 1.05);
      const lp = pt(r, CHOKE_R + 1.2, 1.4 * -r.side);
      vb.add(lp.x, 1.0, lp.z, 0.14, 0x5a3a22, { sy: 2 });
      vb.add(lp.x, 2.1, lp.z, 0.3, 0xffc070, { glow: 2.4 });
      const l = new THREE.PointLight(0xffb060, 5, 9, 1.5); l.position.set(lp.x, 2.3, lp.z); scene.add(l);
      for (const [kind, q, y] of [['choke', c, 0], ['high', h, HIGH_Y]] as const) {
        const mark = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(kind === 'high' ? 0x8ac8ff : 0xffb45a).multiplyScalar(1.6), transparent: true, opacity: 0.8, depthWrite: false }));
        mark.position.set(q.x, y + 0.08, q.z); scene.add(mark);
        this.slots.push({ id: `${r.id}-${kind}`, route: r, kind, x: q.x, z: q.z, y, mark });
      }
      this.fences.push({ route: r, x: f.x, z: f.z, hp: 0 });
    }
    vb.build(scene, { cast: false });
    // remembered posts from last night
    const saved = (() => { try { return JSON.parse(localStorage.getItem('bf.posts') ?? '{}') as Record<string, number>; } catch { return {}; } })();
    for (const s of this.slots) { const i = saved[s.id]; if (i != null && battle.party[i]) this.assign(s, battle.party[i], true); }
    addEventListener('keydown', e => {
      if (e.code === 'KeyG') this.cycle();
      if (e.code === 'KeyB') this.buildFence();
      if (e.code === 'KeyZ') this.throwStone();
    });
  }

  // ------------------------------------------------------------------ dusk: posts and fences
  private savePosts() {
    const o: Record<string, number> = {};
    for (const s of this.slots) if (s.member) o[s.id] = this.battle.party.indexOf(s.member);
    try { localStorage.setItem('bf.posts', JSON.stringify(o)); } catch { /* ignore */ }
  }
  private assign(s: Slot, m: Member | undefined, quiet = false) {
    if (s.member) s.member.post = undefined;
    if (m) { for (const o of this.slots) if (o.member === m) { o.member = undefined; } m.post = { x: s.x, y: s.y, z: s.z }; }
    s.member = m;
    if (!quiet) this.savePosts();
  }
  private cycle() {
    const s = this.near; if (!s || !('kind' in s) || this.battle.active) return;
    // next creature that is not already guarding another post (wraps to "empty")
    const party = this.battle.party, i = s.member ? party.indexOf(s.member) : -1;
    const next = party.slice(i + 1).find(m => !this.slots.some(o => o !== s && o.member === m));
    this.assign(s, next);
    if (next) {
      const ranged = BASE[next.sp].range > 2;
      const fit = s.kind === 'high' ? (ranged ? '遠程站制高點，射程 +30%' : '近戰站在高台上打不到下面的敵人') : (ranged ? '遠程守路口會被近身圍攻' : '近戰擋住路口');
      this.ui.toast(`${next.c.name} 派駐到${s.route.name}${s.kind === 'high' ? '制高點' : '路口'}：${fit}`, ranged === (s.kind === 'high') ? '#bfe6ff' : '#ffd27a');
    } else this.ui.toast(`${s.route.name}${s.kind === 'high' ? '制高點' : '路口'}空出來了`, '#c8c8c8');
  }
  /** Set by the camp: spend one 紋石 if there is one. */
  useFineStone?: () => boolean;
  private buildFence() {
    const f = this.near; if (!f || 'kind' in f || f.hp > 0) return;
    if (this.explore.inv.wood < 4) return this.ui.toast('柵欄要 4 木材', '#ff8a7a');
    this.explore.spend('wood', 4);
    const strong = this.useFineStone?.() ?? false;
    f.hp = this.fenceHp * (strong ? 2 : 1); (f as { strong?: boolean }).strong = strong; this.buildFenceMesh(f);
    this.ui.toast(`${f.route.name}立起柵欄（木材 -4${strong ? '、紋石 -1，耐久 ×2' : ''}）`, '#ffe7a0');
  }
  private buildFenceMesh(f: Fence) {
    const vb = new VoxelBuilder(new Rng(3)), [dx, dz] = f.route.dir, l = Math.hypot(dx, dz), px = -dz / l, pz = dx / l;
    for (let i = -3; i <= 3; i++) {
      vb.add(px * i * 0.45, 0.5, pz * i * 0.45, 0.16, 0x7a4e2c, { sy: 1 + (i % 2) * 0.2 });
      vb.add(px * i * 0.45, 1.08 + (i % 2) * 0.1, pz * i * 0.45, 0.1, 0xb08860, { sy: 0.16 });
    }
    for (const y of [0.4, 0.8]) for (let i = -3; i < 3; i++) vb.add(px * (i + 0.5) * 0.45, y, pz * (i + 0.5) * 0.45, 0.1, 0x8a5a34, { sx: 0.12 + Math.abs(px) * 0.4, sz: 0.12 + Math.abs(pz) * 0.4 });
    f.g = vb.build(this.scene); f.g.position.set(f.x, 0, f.z);
  }

  // ------------------------------------------------------------------ night
  /** Pick tonight's routes so the player can prepare. */
  planNight(day: number, wallLv: number, bossNight = false) {
    // more waves as the days pass; from the second wave on, two routes can come at once
    const rng = new Rng(day * 131 + 7), waves = Math.min(5, 3 + Math.floor(day / 2));
    this.plan = []; this.fenceHp = wallLv >= 3 ? 225 : 150;
    for (let i = 0; i < waves; i++) {
      const two = i > 0 && (day >= 2 || i === waves - 1) && rng.next() < 0.6;
      const a = rng.pick(ROUTES), b = rng.pick(ROUTES.filter(r => r !== a));
      const n = Math.max(1, 2 + Math.floor(day / 2) + (i === waves - 1 ? 1 : 0) - (wallLv >= 2 ? 1 : 0));
      const pool = [...new Set(SPECIES.filter(s => (s.rarity ?? 0) < 2).map(s => s.element))], e1 = rng.pick(pool), e2 = rng.next() < 0.5 ? rng.pick(pool.filter(e => e !== e1)) : undefined;
      this.plan.push({ routes: two ? [a, b] : [a], n, lv: Math.min(6, day + 1) + (i >= 2 ? 1 : 0), boss: i === waves - 1, els: e2 ? [e1, e2] : [e1] });
    }
    if (bossNight) { const last = this.plan[this.plan.length - 1]; last.routes = [...ROUTES]; last.n += 2; (last as { chief?: boolean }).chief = true; }
    // dusk forecast: routes and each wave's main elements (thick fog hides the elements)
    const fog = weather.now === 'fog', chip = (e: Element) => `<b class="elc" style="--c:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</b>`;
    const waveTxt = this.plan.map((w, i) => `${i + 1}.${w.routes.map(r => r.name).join('+')}${fog ? '' : ' ' + w.els.map(chip).join('')}`).join(' ');
    return `${bossNight ? '首領夜！森冠巨龜會出現，' : ''}${waves} 波：${waveTxt}${fog ? '（濃霧：看不清是什麼屬性）' : ''}`;
  }
  /** Which way tonight's sub-boss comes (the watchtower beast spots it). */
  bossRoute() { const w = this.plan.find(o => o.boss); return w ? w.routes.map(r => r.name).join('和') : ''; }
  /** A thunder beast on the wall mends one broken or damaged fence each night. */
  repairOne() {
    const f = this.fences.find(o => (o as { broke?: boolean }).broke) ?? this.fences.find(o => o.hp > 0 && o.hp < this.fenceHp);
    if (!f) return '';
    (f as { broke?: boolean }).broke = false; f.hp = this.fenceHp; if (f.g) disposeGroup(f.g); this.buildFenceMesh(f);
    return f.route.name;
  }
  /** A released beast leaves its night post. */
  forget(m: Member) { for (const sl of this.slots) if (sl.member === m) sl.member = undefined; this.savePosts(); }
  start() { this.active = true; this.wave = -1; this.waveT = 2; }
  get left() { return this.foes.filter(f => f.alive).length + this.queue.length; }
  get done() { return this.active && this.wave >= this.plan.length - 1 && this.left === 0; }

  /** Dawn: clear whatever is left, broken fences stay broken. */
  morning() {
    for (const f of this.foes) this.removeFoe(f);
    this.foes = []; this.thieves = []; this.queue = []; this.active = false; this.wave = -1;
  }

  private spawn(route: Route, lv: number, boss = false, els?: Element[]) {
    const all = SPECIES.filter(s => (s.rarity ?? 0) < 2), fit = all.filter(s => els?.includes(s.element)), pool = fit.length ? fit : all, sp = boss ? SPECIES.find(s => s.id === 'mossshell')! : pool[Math.floor(Math.random() * pool.length)];
    const c = new Creature(sp, { level: lv, seed: boss ? 4242 : Math.floor(Math.random() * 1e6), fog: boss ? 0 : FOG_HUE[1] });
    if (boss) { c.root.scale.multiplyScalar(1.7); (c as { name: string }).name = '首領 森冠巨龜'; }
    const q = pt(route, START_R); c.root.position.set(q.x, 0, q.z); this.scene.add(c.root);
    const s0 = statsOf(sp, lv, aptitude(c.seed)), s = boss ? { ...s0, max: s0.max * 4, atk: s0.atk * 1.4, def: s0.def * 1.3 } : s0, bar = document.createElement('div');
    bar.className = 'ubar foe' + (boss ? ' boss' : ''); bar.innerHTML = `<b>${c.name} <small>Lv${lv}</small></b><div class="hp"><i></i></div>`;
    this.layer.appendChild(bar);
    this.foes.push({ c, route, d: START_R, hp: s.max, max: s.max, atk: s.atk, def: s.def, rate: s.rate, range: s.range, cd: 1, bar, hit: 0, alive: true, boss });
  }
  private removeFoe(f: Foe) { if ((f as { gone?: boolean }).gone) return; (f as { gone?: boolean }).gone = true; f.alive = false; f.bar.remove(); f.c.dispose(); }

  private defenders() { return this.slots.filter(s => s.member && s.member.hp > 0) as (Slot & { member: Member })[]; }

  private hurtFoe(f: Foe, raw: number, el: string, from: string, by?: Member) {
    const m = mult(el as never, f.c.species.element), dmg = Math.max(1, Math.round(raw * elMod(el as never) * m * defCut(f.c.level, f.def)));
    f.hp -= dmg; f.hit = 1; f.c.flash(); f.d = Math.min(START_R, f.d + 0.3); sfx('hit');
    this.float(f.c.root.position, f.c.height, `${dmg}${m > 1 ? '!' : ''}`, m > 1 ? '#ffd23a' : '#fff');
    if (f.hp <= 0) {
      const th = this.thieves.find(o => o.f === f);
      if (th) { this.thieves.splice(this.thieves.indexOf(th), 1); this.ui.recover(th.loot); }
      // the fog blows away and the little beast underneath runs off; 5% stay and can be contracted directly
      f.alive = false; f.bar.remove(); f.c.unfog();
      if (f.boss) setTimeout(() => this.removeFoe(f), 900);
      else if (Math.random() < 0.05) { this.battle.leaveTame(f.c); this.ui.toast(`霧散了，${f.c.name} 沒有逃走（走近按 C 締約）`, '#ffe7a0'); }
      else this.fleeing.push({ f, t: 1.6 });
      if (f.boss) { this.explore.give('crystal', 12); this.onBoss?.(); }
      // night kills give XP to the posted beast that landed the blow, and drop loot like any fight
      if (by) { const ups = grantXp(by, xpFor(by.lv, f.c.level, f.c.species.rarity ?? 0)); if (ups.length) { this.battle.save(); this.battle.renderParty(); ups.forEach(t => this.ui.toast(t, '#9ff0a0')); } }
      this.onDrops?.([f.c.species], !!f.boss);
      if (!f.boss && Math.random() < 0.5) this.fogShard?.();
      this.float(f.c.root.position, f.c.height + 0.4, `${from} 擊退`, '#9ff0a0');
    }
  }

  private fire(from: THREE.Vector3, fy: number, target: Foe | Slot, col: string, hit: () => void) {
    const m = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(3) }));
    const a = new THREE.Vector3(from.x, from.y + fy, from.z); m.position.copy(a); this.scene.add(m);
    const b = () => 'c' in target ? target.c.root.position.clone().setY(target.c.root.position.y + target.c.height * 0.6) : new THREE.Vector3(target.x, target.y + 0.6, target.z);
    this.shots.push({ m, a, b, t: 0, hit });
  }

  private throwStone() {
    if (!this.active || this.battle.active || this.sling > 0 || this.battle.hero.down > 0) return;
    const p = this.player.p; let best: Foe | null = null, bd = 6;
    for (const f of this.foes) if (f.alive) { const d = f.c.root.position.distanceTo(p); if (d < bd) { bd = d; best = f; } }
    if (!best) return this.ui.toast('太遠了（投石射程 6 公尺）', '#ffd27a');
    this.sling = 1.2; const t = best; sfx('throw');
    this.fire(p, 1.3, t, '#e8e0c8', () => { if (t.alive) this.hurtFoe(t, stoneAtk(t.c.level) * (0.9 + Math.random() * 0.2), 'none', '主角'); });
  }

  update(dt: number, time: number, cam: THREE.Camera, prep: boolean) {
    this.battle.posting = prep || this.active;
    this.sling -= dt;
    for (const s of this.slots) {
      s.mark.visible = this.battle.posting;
      (s.mark.material as THREE.MeshBasicMaterial).opacity = s.member ? 0.35 : 0.6 + Math.sin(time * 4) * 0.25;
    }
    // prompt for the nearest post or fence while preparing
    const p = this.player.p; this.near = null; let bd = 2.4;
    if (this.battle.posting && !this.battle.active) {
      for (const s of this.slots) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; this.near = s; } }
      for (const f of this.fences) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < bd) { bd = d; this.near = f; } }
    }
    const n = this.near;
    if (n) {
      const isSlot = 'kind' in n;
      const lines = isSlot
        ? [`<b>${n.route.name} · ${n.kind === 'high' ? '制高點' : '路口'}</b>`, `<small>${n.kind === 'high' ? '適合遠程：射程 +30%，近戰敵人打不到' : '適合近戰和坦：擋住敵人前進'}</small>`, `<kbd>G</kbd> 派駐：${n.member ? `${n.member.c.name}（換下一隻）` : '空'}`]
        : [`<b>${n.route.name} · 柵欄</b>`, n.hp > 0 ? `<small>耐久 ${Math.ceil(n.hp)} / ${this.fenceHp * ((n as { strong?: boolean }).strong ? 2 : 1)}</small>` : `<kbd>B</kbd> 立起柵欄：木材 4<br><small>擋住這條路，直到被打壞</small>`];
      const v = new THREE.Vector3(n.x, ('y' in n ? n.y : 0) + 2.2, n.z).project(cam);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = lines.join('<br>');
    } else this.prompt.style.display = 'none';

    if (this.active) this.tick(dt);
    // shots and bars
    for (const s of [...this.shots]) {
      s.t += dt * 3.2; const b = s.b();
      s.m.position.lerpVectors(s.a, b, Math.min(1, s.t)); s.m.position.y += Math.sin(Math.min(1, s.t) * Math.PI) * 0.6;
      if (s.t >= 1) { s.hit(); s.m.removeFromParent(); (s.m.material as THREE.Material).dispose(); this.shots.splice(this.shots.indexOf(s), 1); }
    }
    for (const f of this.foes) if (f.alive) {
      f.hit = Math.max(0, f.hit - dt * 4);
      const v = f.c.root.position.clone(); v.y += f.c.height + 0.35; v.project(cam);
      const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      f.bar.style.display = vis ? '' : 'none';
      f.bar.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth - 42}px, ${(-v.y * 0.5 + 0.5) * innerHeight - 30}px)`;
      (f.bar.querySelector('.hp i') as HTMLElement).style.width = `${(f.hp / f.max) * 100}%`;
      f.c.update(dt, time, f.cd > 0.5 ? 0 : 1);
    }
    this.foes = this.foes.filter(f => f.alive);
    for (const o of [...this.fleeing]) {
      o.t -= dt; o.f.d += dt * 4; const q = pt(o.f.route, o.f.d), g = o.f.c.root;
      g.position.x = q.x; g.position.z = q.z; g.rotation.y = Math.atan2(o.f.route.dir[0], o.f.route.dir[1]);
      if (o.t < 0.5) g.scale.multiplyScalar(0.9);
      o.f.c.update(dt, time, 1.4);
      if (o.t <= 0) { this.fleeing.splice(this.fleeing.indexOf(o), 1); this.removeFoe(o.f); }
    }
  }

  private tick(dt: number) {
    // waves
    if (this.queue.length) {
      this.queue[0].t -= dt;
      if (this.queue[0].t <= 0) { const q = this.queue.shift()!; this.spawn(q.route, q.lv, q.boss, q.els); }
    } else if (!this.foes.some(f => f.alive) && this.wave < this.plan.length - 1) {
      this.waveT -= dt;
      if (this.waveT <= 0) {
        const w = this.plan[++this.wave];
        const chief = (w as { chief?: boolean }).chief;
        for (let i = 0; i < w.n; i++) this.queue.push({ route: w.routes[i % w.routes.length], lv: w.boss && i === 0 ? Math.min(7, w.lv + 2) : w.lv, t: i ? 1.4 : 0, els: w.els });
        if (chief) this.queue.push({ route: w.routes[0], lv: 8, t: 3, boss: true });
        this.ui.banner(`第 ${this.wave + 1} / ${this.plan.length} 波${chief ? ' · 首領 森冠巨龜' : w.boss ? ' · 頭目' : ''}`, chief ? '千年古龜從霧裡爬上來了，它的根壁會擋住整條路！' : `${w.n} 隻從${w.routes.map(r => r.name).join('和')}爬上來了`);
        this.waveT = 10;
      }
    }
    const eff = this.playerHome && this.battle.hero.down <= 0 ? 1 : 0.7; // nobody giving orders (away, or knocked down: the fire burns low)
    const defs = this.defenders();
    // defenders shoot or strike
    for (const s of defs) {
      const m = s.member, st = memberStats(m), ranged = BASE[m.sp].range > 2;
      const reach = (ranged ? st.range * (s.kind === 'high' ? 1.3 : 1) : 1.7) + 0.3;
      const pos = m.c.root.position;
      (m as Member & { cd?: number }).cd = ((m as Member & { cd?: number }).cd ?? 0.5) - dt;
      if ((m as Member & { cd?: number }).cd! > 0) continue;
      let best: Foe | null = null, bd = reach;
      for (const f of this.foes) if (f.alive) { const d = Math.hypot(f.c.root.position.x - pos.x, f.c.root.position.z - pos.z); if (d < bd) { bd = d; best = f; } }
      if (!best) continue;
      (m as Member & { cd?: number }).cd = 1 / st.rate;
      const t = best, el = spById(m.sp).element, raw = st.atk * (0.9 + Math.random() * 0.2) * eff;
      m.c.root.rotation.y = Math.atan2(t.c.root.position.x - pos.x, t.c.root.position.z - pos.z);
      if (ranged) this.fire(pos, 0.6, t, ELEMENT_INFO[el].color, () => { if (t.alive) this.hurtFoe(t, raw, el, m.c.name, m); });
      else this.hurtFoe(t, raw, el, m.c.name, m);
    }
    // raiders walk the route, stop at fences and blockers
    for (const f of this.foes) {
      if (!f.alive) continue;
      f.cd -= dt;
      const th = this.thieves.find(o => o.f === f);
      if (th) {
        // back down the route at 1.5x, carrying the loot; gone after 8 s
        th.t -= dt; f.d += dt * 1.25 * 1.5;
        const q = pt(f.route, f.d); f.c.root.position.x = q.x; f.c.root.position.z = q.z;
        f.c.root.rotation.y = Math.atan2(f.route.dir[0], f.route.dir[1]);
        if (th.t <= 0 || f.d > START_R) { this.thieves.splice(this.thieves.indexOf(th), 1); this.removeFoe(f); this.ui.toast(`${f.c.name} 帶著物資逃走了`, '#ff8a7a'); }
        continue;
      }
      // you get hit when you come within 2 m of a raider
      const pp = this.player.p, fp = f.c.root.position, hero = this.battle.hero;
      if (hero.hp > 0 && hero.down <= 0 && !this.battle.active && Math.hypot(fp.x - pp.x, fp.z - pp.z) < 2) {
        if (f.cd <= 0) { f.cd = 1 / f.rate; this.battle.hurtHero(f.atk * (0.9 + Math.random() * 0.2), fp); }
        f.c.root.rotation.y = Math.atan2(pp.x - fp.x, pp.z - fp.z);
        continue;
      }
      const fence = this.fences.find(o => o.route === f.route && o.hp > 0 && f.d > FENCE_R - 0.2 && f.d < FENCE_R + 1.1);
      const pos = f.c.root.position;
      const blocker = defs.find(s => s.kind === 'choke' && s.route === f.route && Math.hypot(s.x - pos.x, s.z - pos.z) < 1.3);
      const shooter = f.range > 2 ? defs.find(s => Math.hypot(s.x - pos.x, s.z - pos.z) < f.range + 0.5) : undefined;
      const target = shooter ?? blocker;
      if (fence && !target) {
        if (f.cd <= 0) { f.cd = 1 / f.rate; fence.hp -= f.atk; this.float(new THREE.Vector3(fence.x, 0, fence.z), 1, `${Math.round(f.atk)}`, '#ffb070');
          if (fence.hp <= 0) { fence.hp = 0; (fence as { broke?: boolean }).broke = true; if (fence.g) disposeGroup(fence.g); fence.g = undefined; this.ui.toast(`${f.route.name}的柵欄被打壞了`, '#ff8a7a'); } }
        continue;
      }
      if (target) {
        if (f.cd <= 0) {
          f.cd = 1 / f.rate;
          const m = target.member, def = memberStats(m), dmg = Math.max(1, Math.round(f.atk * elMod(f.c.species.element) * (0.9 + Math.random() * 0.2) * mult(f.c.species.element, spById(m.sp).element) * defCut(m.lv, def.def)));
          const apply = () => { m.hp = Math.max(0, m.hp - dmg); this.float(m.c.root.position, m.c.height, `-${dmg}`, '#ff8a7a'); this.battle.renderParty(); };
          if (f.range > 2) this.fire(pos, 0.5, target, ELEMENT_INFO[f.c.species.element].color, apply); else apply();
        }
        f.c.root.rotation.y = Math.atan2(target.x - pos.x, target.z - pos.z);
        continue;
      }
      f.d -= dt * 1.25;
      const q = pt(f.route, f.d); pos.x = q.x; pos.z = q.z;
      f.c.root.rotation.y = Math.atan2(-f.route.dir[0], -f.route.dir[1]);
      f.cd = Math.max(f.cd, 0.6);
      if (f.d <= FIRE_R) {
        const loot = this.ui.breakIn(f.c.name);
        this.thieves.push({ f, loot, t: 8 });
        f.bar.insertAdjacentHTML('afterbegin', `<div class="loot">${this.ui.lootTag(loot)}</div>`); f.bar.classList.add('thief');
      }
    }
  }

  private float(at: THREE.Vector3, h: number, text: string, color: string) {
    const cam = this.battle.cam; if (!cam) return;
    const v = at.clone(); v.y += h + 0.2; v.project(cam);
    const t = Object.assign(document.createElement('div'), { className: 'dmg', textContent: text });
    t.style.color = color; t.style.left = `${(v.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 30}px`; t.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
    this.layer.appendChild(t); setTimeout(() => t.remove(), 900);
  }
}
