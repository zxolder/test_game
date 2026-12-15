// 菇林憶歌 (planning 「蘑菇少女任務線」, numbers AO): 蕈音, a humming mushroom that waits by the big mushroom tree
// in 螢菇林. Six steps: meet it → tell 歐拉 → five memory spores (it follows you from here) → 薇拉's hut, her notes
// and a soup → sing at the stone circle, fight 腐傘之王 (蕈音 turns into the mushroom girl for 30 s) → it joins.
// Then the special evolution 「憶歸」 at the circle. Scene text lives in ch1Script.ts; this file places things,
// listens for F and drives the steps. Progress: shinoState.ts.
import * as THREE from 'three';
import { Creature } from '../creatures/creature';
import { VoxelBuilder } from '../core/voxel';
import { Rng } from '../core/rng';
import { addFlat, heightAt } from '../world/height';
import { findSpots, type Landmarks } from '../world/landmarks';
import { NESTS, type Nests } from '../world/nests';
import { CAMP, zoneAt } from '../world/zones';
import { lordAptitude } from '../battle/aptitude';
import { hearts, spById, type Battle } from '../battle/battle';
import type { Wild, Wildlife } from '../world/wildlife';
import type { Terrain } from '../world/terrain';
import type { Camp } from '../camp/camp';
import type { Explore } from '../world/explore';
import type { Story } from './story';
import type { Chapter } from './chapter';
import type { MapMark } from '../world/mapIcons';
import { SHINO_BLOOM, SHINO_FADE, SPEAKERS, type Line } from './ch1Script';
import { loadShino, saveShino } from './shinoState';
import { toast } from '../core/toast';

type P = { x: number; z: number };
const GUARDED = [1, 3]; // two of the five spores have a wild beast sitting on them

export class Shino {
  private s = loadShino();
  private beast: Creature | null = null; // 蕈音 in the world (until it joins)
  private tree: P; private circle: P; private hut: P; private desk: P; private stove: P; private spores: P[];
  private sporeMesh: THREE.Group[] = [];
  private guards = new Map<number, Wild>();
  private prompt = Object.assign(document.createElement('div'), { className: 'prompt' });
  private cap = Object.assign(document.createElement('div'), { className: 'shcap' });
  private act: (() => void) | null = null;
  private fighting = false; private king: Wild | null = null; private girl = false;
  private t = 0;

  constructor(private scene: THREE.Scene, terrain: Terrain, private battle: Battle, private camp: Camp, private explore: Explore,
    private story: Story, private chapter: Chapter, private wild: Wildlife, private nests: Nests, lm: Landmarks, private player: { p: THREE.Vector3 }) {
    document.body.append(this.prompt, this.cap); this.prompt.style.display = 'none';
    const th = nests.throne('shroom'); this.tree = { x: th.x + 1.4, z: th.z + 1.2 };
    const c = lm.marks.find(m => m.id === 'circle'); this.circle = c ? { x: c.x, z: c.z } : { x: th.x + 12, z: th.z };
    const n = NESTS.find(o => o.biome === 'shroom')!, e = Math.hypot(n.x - CAMP.x, n.z - CAMP.z);
    const bells = [76, 70].map(r => ({ x: CAMP.x + (n.x - CAMP.x) / e * r, z: CAMP.z + (n.z - CAMP.z) / e * r }));
    const avoid: P[] = [...NESTS, ...lm.marks, ...lm.glows, ...bells];
    const r = (x: number, z: number) => Math.hypot(x - CAMP.x, z - CAMP.z);
    // memory spores: inside the 80 m line (the outer ring sinks on day 7), the hut on the forest's outer edge
    this.spores = findSpots('shroom', 5, avoid, 2.9, (x, z) => r(x, z) < 78);
    if (this.spores.length < 5) this.spores.push(...findSpots('shroom', 5 - this.spores.length, [...avoid, ...this.spores], 4.1));
    this.hut = findSpots('shroom', 1, [...avoid, ...this.spores], 3.3, (x, z) => r(x, z) > 58 && r(x, z) < 78)[0] ?? findSpots('shroom', 1, [...avoid, ...this.spores], 5.2)[0] ?? { x: th.x + 14, z: th.z + 10 };
    for (const q of this.spores) terrain.clearings.push({ x: q.x, z: q.z, r: 2 });
    addFlat(this.hut.x, this.hut.z, 5); terrain.clearings.push({ x: this.hut.x, z: this.hut.z, r: 5.5 });
    const yaw = Math.atan2(CAMP.x - this.hut.x, CAMP.z - this.hut.z), w = (lx: number, lz: number) => ({ x: this.hut.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z: this.hut.z - lx * Math.sin(yaw) + lz * Math.cos(yaw) });
    this.desk = w(-1.1, -1); this.stove = w(1.2, -1.1);
    this.buildHut(yaw);
    this.spores.forEach(q => this.sporeMesh.push(this.sporeOrb(q)));
    // the shroom nest sleeps (no lord) until 腐傘之王 is beaten
    nests.sleep = b => b === 'shroom' && this.s.st < 6;
    // story hooks
    story.ext = (k, v) => { if (k === 'shino') this.step(v); };
    chapter.tale = { line: () => this.line(), done: () => this.s.st >= 8 };
    battle.onBloom = () => this.bloom();
    battle.onTempEnd = () => { this.girl = false; this.captions(SHINO_FADE); };
    addEventListener('keydown', e => {
      if (e.code !== 'KeyF' || e.repeat || !this.act || this.story.dialog.open || this.battle.active || this.chapter.menuOpen) return;
      e.stopImmediatePropagation(); e.preventDefault(); const f = this.act; this.act = null; f();
    }, { capture: true });
    (window as unknown as { __shino: Shino }).__shino = this;
  }

  // ---------------------------------------------------------------- places
  private buildHut(yaw: number) {
    const rng = new Rng(97), b = new VoxelBuilder(rng), f = new VoxelBuilder(new Rng(98));
    const wood = [0x6a5240, 0x5a4434, 0x7a6048], moss = 0x4e6a4a;
    for (let x = -2.25; x <= 2.25; x += 0.5) for (let z = -2.25; z <= 2.25; z += 0.5) b.add(x, 0.05, z, 0.5, rng.pick([0x5a4a3e, 0x4e4036]), { sy: 0.1 });
    // walls: back full, sides broken, front with a door gap
    for (let y = 0.25; y < 2.4; y += 0.5) for (let i = -2.25; i <= 2.25; i += 0.5) {
      const hb = y < 2 - Math.abs(i) * 0.25; // back wall slumps towards the corners
      if (hb) b.add(i, y, -2.25, 0.5, rng.pick(wood));
      if (y < (i < 0 ? 2.1 : 1.1)) b.add(-2.25, y, i, 0.5, rng.pick(wood));
      if (y < (i > 0.5 ? 0.8 : 1.8)) b.add(2.25, y, i, 0.5, rng.pick(wood));
      if (Math.abs(i) > 0.8 && y < 1.6) b.add(i, y, 2.25, 0.5, rng.pick(wood));
    }
    // half a roof (the left half fell in) and a heap of planks
    for (let x = -2.5; x <= 0.2; x += 0.5) for (let z = -2.5; z <= 2.5; z += 0.5) b.add(x, 2.45 - Math.abs(z) * 0.05 + (x + 2.5) * 0.08, z, 0.5, rng.pick([0x5a3a2a, 0x6a4430, moss]), { sy: 0.14 });
    for (let i = 0; i < 6; i++) b.add(rng.range(0.6, 1.8), 0.15 + i * 0.08, rng.range(0.2, 1.6), 0.5, rng.pick(wood), { sx: 1.4, sy: 0.08, sz: 0.3 });
    // desk with the note, stove
    b.add(-1.1, 0.4, -1.4, 0.5, 0x7a5a3a, { sx: 1.6, sy: 0.08, sz: 0.8 }); for (const dx of [-0.6, 0.6]) b.add(-1.1 + dx, 0.2, -1.4, 0.1, 0x5a4030, { sy: 0.4 });
    f.add(-1.1, 0.47, -1.35, 0.3, 0xe8f0d0, { sy: 0.06, glow: 0.6 });
    b.add(1.3, 0.4, -1.6, 0.8, 0x6a6460, { sy: 0.8 }); b.add(1.3, 0.85, -1.6, 0.5, 0x3a3634, { sy: 0.1 }); f.add(1.3, 0.3, -1.2, 0.25, 0xff8a3a, { glow: 0.8, sy: 0.15 });
    // glowing mushrooms on the walls
    for (let i = 0; i < 14; i++) { const side = i % 3, t = rng.range(-2, 2), y = rng.range(0.4, 1.9);
      const [x, z] = side === 0 ? [t, -2.0] : side === 1 ? [-2.0, t] : [2.0, t * 0.5]; f.add(x, y, z, rng.range(0.14, 0.22), i % 2 ? 0x6ff0e0 : 0xa8f0c0, { glow: 1.5, sy: 0.6 }); }
    const g = new THREE.Group(); g.position.set(this.hut.x, 0, this.hut.z); g.rotation.y = yaw; this.scene.add(g);
    b.build(g, { tex: true }); f.build(g);
    g.position.y = heightAt(this.hut.x, this.hut.z);
  }
  private sporeOrb(q: P) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 2.2, 1.2) }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.9, 0.5), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    g.add(core, halo); g.position.set(q.x, 0, q.z); g.visible = false; this.scene.add(g);
    return g;
  }

  // ---------------------------------------------------------------- steps
  private save() { saveShino(this.s); }
  private goal(t: string) { this.camp.toast(`新目標（菇林憶歌）：${t}`, '#bff0c8'); this.chapter.track('shino'); }
  private step(v: string) {
    const s = this.s;
    if (v === 'met') { s.st = 1; this.goal('把哼歌的蘑菇的事告訴歐拉'); }
    else if (v === 'spores') { s.st = 2; this.goal('在螢菇林撿回 5 個記憶孢子（白天才看得到）'); }
    else if (v === 'mem') { toast('蕈音跟著哼了起來 ♪', '#bff0c8', 1800); if (s.sp.length >= 5) setTimeout(() => this.story.play('c1_shino_mems'), 400); }
    else if (v === 'hut') { s.st = 3; this.goal('跟著蕈音找到薇拉的小屋'); }
    else if (v === 'desk') { s.arr = true; this.camp.toast('按 F 看看書桌上的筆記', '#bff0c8'); }
    else if (v === 'stove') { s.st = 4; this.goal('在小屋的灶煮螢菇濃湯（螢光菇 ×1、漿果 ×1）'); }
    else if (v === 'circle') { s.st = 5; this.goal('黃昏 17:00 前，帶蕈音到螢菇林的石圈'); }
    else if (v === 'fight') this.fight();
    else if (v === 'join') this.join();
    else if (v === 'evogoal') { s.st = 7; this.goal('蕈音的憶歸：Lv12、羈絆 3 心、薇拉的髮繩、舊屋書房的最後一頁'); }
    else if (v === 'lastpage') s.last = true;
    else if (v === 'evolved') this.evolve();
    this.save();
  }
  private line() {
    const s = this.s; if (!s.st || s.st >= 8) return null;
    const reward = s.st < 6 ? '蕈音加入隊伍、薇拉的髮繩、巢主戰利品' : '蕈音憶歸為「菌林隱者」（4 星），學會「隱士之歌」';
    const m = this.member(), ck = (b: boolean) => b ? '✓' : '・';
    const prog = s.st === 1 ? '把哼歌的蘑菇的事告訴歐拉' : s.st === 2 ? `記憶孢子 ${s.sp.length}/5（白天才看得到）`
      : s.st === 3 ? (s.arr ? '看看書桌上的筆記（F）' : '跟著蕈音找到薇拉的小屋') : s.st === 4 ? '在小屋的灶煮螢菇濃湯（螢光菇 ×1、漿果 ×1）'
      : s.st === 5 ? (s.fail ? '明天黃昏 17:00 前，再到石圈陪蕈音唱歌' : '黃昏 17:00 前，帶蕈音到螢菇林的石圈') : s.st === 6 ? '回營地'
      : `${ck((m?.lv ?? 0) >= 12)}Lv12 ${ck(!!m && hearts(m) >= 3)}3 心 ${ck(!!s.hair)}髮繩 ${ck(!!s.last)}最後一頁`;
    const where = s.st === 1 || s.st === 6 ? (s.st === 1 ? '燈塔' : '營地') : s.st === 7 ? '舊屋書房、螢菇林石圈' : s.st >= 3 && s.st <= 4 ? '螢菇林外圈・薇拉的小屋' : '螢菇林';
    return { name: '故事：菇林憶歌', prog, where, reward, quote: s.st >= 7 ? '♪「……記得光，記得林，記得把名字還給你……」' : '♪……♪♪……' };
  }
  private member() { return this.battle.party.find(m => m.sp === 'shino'); }

  /** a memory spore: pale green creeping in from the edges, the memory, then 蕈音 hums along */
  private pick(i: number) {
    this.s.sp.push(i); this.save(); this.sporeMesh[i].visible = false;
    const v = Object.assign(document.createElement('div'), { className: 'shmem' }); document.body.appendChild(v); setTimeout(() => v.remove(), 4200);
    const k = this.s.sp.length; setTimeout(() => this.story.play(`c1_shino_mem${k}`), 500);
  }

  // ---------------------------------------------------------------- 腐傘之王
  private fight() {
    if (this.battle.active) return;
    const sp = spById('mushkin'), c = this.circle, d = Math.hypot(this.tree.x - c.x, this.tree.z - c.z) || 1, ux = (this.tree.x - c.x) / d, uz = (this.tree.z - c.z) / d;
    const kx = c.x + ux * 4.5, kz = c.z + uz * 4.5;
    const k = this.wild.spawnAt(sp, 5, kx, kz, { lord: 'shroom', rotKing: true, title: '腐傘之王', hpMul: 1.5, apt: lordAptitude(), anchor: { x: kx, z: kz, r: 2 } }, true);
    k.c.root.scale.multiplyScalar(1.4); (k.c as { height: number }).height *= 1.4; this.king = k;
    const at = (a: number) => ({ x: kx + Math.cos(a) * 2.2, z: kz + Math.sin(a) * 2.2 });
    for (const [id, a] of [['mushkin', 0.6], ['mushkin', 2.4], ['glowmoth', 4.2]] as [string, number][]) { const q = at(a); this.wild.spawnAt(spById(id), 2, q.x, q.z, { rotAdd: true, anchor: { ...q, r: 1.5 } }); }
    this.battle.challenge(k);
    if (!this.battle.active) { this.clearFoes(); this.camp.toast('隊伍沒辦法戰鬥。先回營地休息，再帶蕈音來石圈', '#ff8a7a'); return; }
    this.fighting = true; this.s.fail = undefined;
    this.battle.show('⚠ 巢主出現：腐傘之王', '蕈音在石圈裡唱著歌');
  }
  private clearFoes() {
    for (const w of this.wild.list.filter(o => (o.rotKing || o.rotAdd) && !o.battle)) { this.wild.release(w); w.c.dispose(); }
    this.king = null;
  }
  /** at half health: a 2 s hold with the first lines, then 蕈音 becomes the mushroom girl for 30 s */
  private bloom() {
    this.battle.paused = true;
    this.captions(SHINO_BLOOM, (i) => {
      if (i === 2) this.battle.paused = false;
      if (i === 3 && this.battle.active) { this.girl = true; this.battle.summonTemp('shino', 1, 30, [2, 17]); this.battle.show('蕈音・憶歸（短暫）', '菌林隱者暫時加入戰鬥'); }
    }, [1000, 1000]);
  }
  /** fight captions (no key press): each line ~2.2 s; `hold` overrides the first few durations */
  private capQ: { l: Line[]; i: number; on?: (i: number) => void; hold: number[] } | null = null; private capT = 0;
  private captions(l: Line[], on?: (i: number) => void, hold: number[] = []) { this.capQ = { l, i: -1, on, hold }; this.capT = 0; }
  private tickCaptions(dt: number) {
    const q = this.capQ; if (!q) return;
    if ((this.capT -= dt) > 0) return;
    q.i++; if (q.i >= q.l.length) { this.capQ = null; this.cap.style.display = 'none'; this.battle.paused = false; return; }
    q.on?.(q.i); const [who, text] = q.l[q.i];
    this.cap.style.display = ''; this.cap.innerHTML = who === '旁白' ? `<p class="nar">${text}</p>` : `<b style="color:${SPEAKERS[who]?.color ?? '#fff'}">${who}</b><p>${text}</p>`;
    this.capT = (q.hold[q.i] ?? 2400) / 1000;
  }
  /** after any fight */
  ended(o: string) {
    if (!this.fighting) return;
    this.fighting = false; this.girl = false;
    if (o === 'win') { this.s.hair = true; this.s.st = 6; this.save(); this.king = null; setTimeout(() => this.story.play('c1_shino_end'), 900); }
    else { this.clearFoes(); this.s.fail = this.camp.day; this.save(); this.camp.toast('蕈音回到了石圈。明天黃昏 17:00 前再來（沒有懲罰）', '#bff0c8'); }
  }
  private join() {
    const out = this.battle.party.filter(m => !m.stay), lv = out.length ? Math.round(out.reduce((a, m) => a + m.lv, 0) / out.length) : 1;
    this.beast?.dispose(); this.beast = null;
    this.battle.gift('shino', lv, 1, false, this.player.p);
  }
  private evolve() {
    const m = this.member(); if (!m) return;
    m.form = 1; this.battle.rebuildLevels(); this.battle.renderParty(); this.battle.save(); m.c.flash(1.6);
    this.s.st = 8; this.save(); this.camp.toast('蕈音憶歸為「菌林隱者」！', '#bff0c8');
  }
  /** old house desk at Lv2: 薇拉's last page comes first once 蕈音 has joined */
  lastPage() { if (this.s.st >= 7 && !this.s.last && (this.camp.lv.house ?? 0) >= 2) { this.story.play('c1_shino_lastpage'); return true; } return false; }
  private canEvolve() { const m = this.member(); return !!m && this.s.st === 7 && m.lv >= 12 && hearts(m) >= 3 && !!this.s.hair && !!this.s.last && !m.stay; }

  /** maps: the hut, the circle and today's spores while they matter */
  mapMarks(): MapMark[] {
    const s = this.s, out: MapMark[] = [];
    if (s.st >= 3 && s.st <= 4) out.push({ x: this.hut.x, z: this.hut.z, cat: 'npc', icon: 'tent', badge: 'hub_story', name: '薇拉的小屋（菇林憶歌）', always: true });
    if (s.st === 5 || s.st === 7) out.push({ x: this.circle.x, z: this.circle.z, cat: 'npc', icon: 'hub_story', name: '石圈（菇林憶歌）', always: true });
    if (s.st === 2 && this.day()) this.spores.forEach((q, i) => { if (!s.sp.includes(i)) out.push({ x: q.x, z: q.z, cat: 'npc', icon: 'hub_story', name: '記憶孢子' }); });
    return out;
  }
  private day() { return this.camp.hour >= 6 && this.camp.hour < 18; }

  // ---------------------------------------------------------------- per frame
  update(dt: number, time: number, cam: THREE.Camera) {
    this.t += dt; this.tickCaptions(dt);
    const s = this.s, p = this.player.p, h = this.camp.hour, dist = (q: P) => Math.hypot(q.x - p.x, q.z - p.z);
    // 蕈音 in the world: by the tree roots (day 3+, 06–17) until met; waits there until 歐拉 has heard; then follows you
    const show = s.st === 0 ? this.camp.day >= 3 && h >= 6 && h < 17 : s.st >= 1 && s.st <= 5;
    if (show && !this.beast) { this.beast = new Creature(spById('shino'), { level: 1, seed: 4242 }); this.beast.root.position.set(this.tree.x, 0, this.tree.z); this.scene.add(this.beast.root); }
    if (!show && this.beast) { this.beast.dispose(); this.beast = null; }
    const b = this.beast;
    if (b) {
      b.root.visible = !this.girl;
      const at = s.st <= 1 ? this.tree : s.st === 5 && (s.fail || this.fighting) ? this.circle
        : this.camp.inCamp ? { x: CAMP.x + 1.6, z: CAMP.z + 1.4 }
        : s.st === 3 && !s.arr ? (() => { const d = dist(this.hut) || 1; return { x: p.x + (this.hut.x - p.x) / d * 2.4, z: p.z + (this.hut.z - p.z) / d * 2.4 }; })()
        : { x: p.x - Math.sin(this.t * 0.3) * 1.2, z: p.z + 1.4 };
      const q = b.root.position, dx = at.x - q.x, dz = at.z - q.z, d = Math.hypot(dx, dz);
      if (d > 30 && s.st >= 2 && !this.battle.active) q.set(at.x + 1, q.y, at.z + 1);
      let sp = 0; if (d > 0.6 && !(this.battle.active && !this.fighting)) { sp = Math.min(d, dt * (d > 4 ? 5.2 : 2.6)); q.x += dx / d * sp; q.z += dz / d * sp; b.root.rotation.y = Math.atan2(dx, dz); }
      else b.root.rotation.y = Math.atan2(cam.position.x - q.x, cam.position.z - q.z) * 0.3 + b.root.rotation.y * 0.7;
      b.update(dt, time, sp > 0 ? (d > 4 ? 1.6 : 1) : 0);
    }
    // memory spores: daytime only; two sit under a wild beast
    for (const [i, m] of this.sporeMesh.entries()) {
      const on = s.st === 2 && this.day() && !s.sp.includes(i); m.visible = on;
      if (on) { const q = this.spores[i]; m.position.y = heightOf(q) + 0.8 + Math.sin(this.t * 2 + i) * 0.12; (m.children[1] as THREE.Mesh).scale.setScalar(1 + Math.sin(this.t * 3 + i) * 0.15); }
      if (on && GUARDED.includes(i) && !s.gd.includes(i)) {
        const g = this.guards.get(i);
        if (g && !this.wild.list.includes(g)) { this.guards.delete(i); s.gd.push(i); this.save(); }
        else if (!g && dist(this.spores[i]) < 35) { const q = this.spores[i]; this.guards.set(i, this.wild.spawnAt(spById(i === 1 ? 'mushkin' : 'mossshell'), zoneAt(q.x, q.z).lv[1], q.x + 1.2, q.z + 0.6, { anchor: { x: q.x + 1.2, z: q.z + 0.6, r: 1.4 } })); }
      }
    }
    // story triggers
    if (!this.story.dialog.open && !this.battle.active) {
      if (s.st === 3 && !s.arr && dist(this.hut) < 6) this.story.play('c1_shino_hut');
      else if (s.st === 5 && h >= 6 && h < 17 && dist(this.circle) < 4 && (!s.fail || this.camp.day > s.fail) && !this.fighting) this.story.play(s.fail ? 'c1_shino_retry' : 'c1_shino_circle');
    }
    // what F does here
    let label = '', act: (() => void) | null = null, at: P | null = null;
    if (!this.battle.active && !this.story.dialog.open) {
      if (s.st === 0 && b && dist(b.root.position) < 2.6) { label = '<b>哼歌的蘑菇</b><br><kbd>F</kbd> 靠近看看'; act = () => this.story.play('c1_shino_meet'); at = b.root.position; }
      else if (s.st === 2 && this.day()) {
        const i = this.spores.findIndex((q, k) => !s.sp.includes(k) && dist(q) < 1.8);
        if (i >= 0) { const g = GUARDED.includes(i) && !s.gd.includes(i); label = g ? '<b>記憶孢子</b><br><small>先打倒守在旁邊的契獸</small>' : '<b>記憶孢子</b><br><kbd>F</kbd> 撿起來'; act = g ? null : () => this.pick(i); at = this.spores[i]; }
      }
      else if (s.st === 3 && s.arr && dist(this.desk) < 2) { label = '<b>被菌絲包住的筆記</b><br><kbd>F</kbd> 翻開'; act = () => this.story.play('c1_shino_note'); at = this.desk; }
      else if (s.st === 4 && dist(this.stove) < 2) {
        const ok = (this.camp.bag.loot.ing_glowcap ?? 0) >= 1 && this.explore.inv.berry >= 1;
        label = `<b>小屋的灶</b><br>${ok ? '<kbd>F</kbd> 煮螢菇濃湯' : '<small>要螢光菇 ×1、漿果 ×1（石圈或螢菇林的發光菇採得到螢光菇）</small>'}`; at = this.stove;
        act = ok ? () => { this.camp.bag.spendLoot('ing_glowcap', 1); this.explore.spend('berry', 1); this.story.play('c1_shino_soup'); } : null;
      }
      else if (s.st === 7 && dist(this.circle) < 4 && this.member()) {
        const ok = this.canEvolve() && h >= 6 && h < 17;
        label = `<b>石圈</b><br>${ok ? '<kbd>F</kbd> 把髮繩還給蕈音' : '<small>憶歸：Lv12、羈絆 3 心、髮繩、最後一頁，黃昏 17:00 前帶蕈音出營來</small>'}`; at = this.circle;
        act = ok ? () => this.story.play('shino_evolve') : null;
      }
    }
    this.act = act;
    if (at && label) {
      const v = new THREE.Vector3(at.x, heightOf(at) + 2.2, at.z).project(cam);
      this.prompt.style.display = v.z < 1 ? '' : 'none'; if (this.prompt.innerHTML !== label) this.prompt.innerHTML = label;
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    } else this.prompt.style.display = 'none';
  }
}
const heightOf = (q: P) => heightAt(q.x, q.z);
