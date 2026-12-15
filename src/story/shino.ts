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
import type { Landmarks } from '../world/landmarks';
import { NESTS, type Nests } from '../world/nests';
import { CAMP, biomeAt, waterAt, zoneAt } from '../world/zones';
import { inside } from '../world/island';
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
import { SHINO_MATS, loadShino, saveShino } from './shinoState';
import { buildMemorySpore, buildVeraHut, buildVeraPot, spawnShinoBloom } from '../world/shinoArt';
import { HOUSE_SPOTS } from '../world/house';
import { toast } from '../core/toast';

type P = { x: number; z: number };
const GUARDED = [1, 3]; // two of the five spores have a wild beast sitting on them

export class Shino {
  private s = loadShino();
  private beast: Creature | null = null; // 蕈音 in the world (until it joins)
  private tree: P; private circle: P; private hut: P; private desk: P; private stove: P; private spores: P[];
  private sporeMesh: THREE.Group[] = [];
  private hutG: THREE.Group | null = null; private hutYaw = 0; private lit = false;
  private pot: THREE.Group | null = null; private potAwake = false; private potAt = { x: HOUSE_SPOTS.desk.x - 1.5, z: HOUSE_SPOTS.desk.z - 0.5 };
  private fx: THREE.Group[] = []; private bloomFx: THREE.Group | null = null;
  /** declined the fight at the circle (low level): walk out of it before it asks again */ private leave = false;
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
    // the hut on the forest's outer edge, memory spores spread through the forest (螢菇林 lies 80–118 m out, so the
    // whole line sinks with the west half on day 7, like the nest itself)
    this.hut = spots(1, avoid, 10, 100, 118)[0] ?? spots(1, avoid, 8, 70, 125)[0] ?? { x: th.x + 14, z: th.z + 10 };
    this.spores = spots(5, [...avoid, this.hut], 14, 70, 118);
    if (this.spores.length < 5) this.spores.push(...spots(5 - this.spores.length, [...avoid, this.hut, ...this.spores], 8, 60, 125));
    for (const q of this.spores) terrain.clearings.push({ x: q.x, z: q.z, r: 2 });
    addFlat(this.hut.x, this.hut.z, 5); terrain.clearings.push({ x: this.hut.x, z: this.hut.z, r: 5.5 });
    const yaw = this.hutYaw = Math.atan2(CAMP.x - this.hut.x, CAMP.z - this.hut.z), w = (l: P) => ({ x: this.hut.x + l.x * Math.cos(yaw) + l.z * Math.sin(yaw), z: this.hut.z - l.x * Math.sin(yaw) + l.z * Math.cos(yaw) });
    this.buildHut(this.s.st >= 5);
    this.desk = w(this.hutG!.userData.desk); this.stove = w(this.hutG!.userData.stove);
    this.spores.forEach((q, i) => { const g = buildMemorySpore(i + 1); g.position.set(q.x, heightAt(q.x, q.z), q.z); g.visible = false; scene.add(g); this.sporeMesh.push(g); });
    // the shroom nest sleeps (no lord) until 腐傘之王 is beaten
    nests.sleep = b => b === 'shroom' && this.s.st < 6;
    // story hooks
    story.ext = (k, v) => { if (k === 'shino') this.step(v); };
    chapter.tale = { line: () => this.line(), done: () => this.s.st >= 8 };
    battle.onBloom = () => this.bloom();
    battle.onTempEnd = at => { this.captions(SHINO_FADE); const f = spawnShinoBloom(this.scene, at, 'fade'); f.userData.swap = () => { this.girl = false; this.beast?.root.position.set(at.x, 0, at.z); }; this.fx.push(f); };
    addEventListener('keydown', e => {
      if (e.code !== 'KeyF' || e.repeat || !this.act || this.story.dialog.open || this.battle.active || this.chapter.menuOpen) return;
      e.stopImmediatePropagation(); e.preventDefault(); const f = this.act; this.act = null; f();
    }, { capture: true });
    (window as unknown as { __shino: Shino }).__shino = this;
  }

  // ---------------------------------------------------------------- places
  /** 薇拉小屋 (art line): rebuilt with the stove lit once the soup is cooked */
  private buildHut(lit: boolean) {
    if (this.hutG) { this.hutG.removeFromParent(); this.hutG.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); }
    const g = this.hutG = buildVeraHut(lit); this.lit = lit;
    g.position.set(this.hut.x, heightAt(this.hut.x, this.hut.z), this.hut.z); g.rotation.y = this.hutYaw; this.scene.add(g);
  }
  /** 薇拉的菌盆 in the old house (after 腐傘之王): wakes when the ritual is done */
  private placePot(awake: boolean) {
    if (this.pot && this.potAwake === awake) return;
    this.pot?.removeFromParent(); this.pot = buildVeraPot(awake); this.potAwake = awake;
    this.pot.position.set(this.potAt.x, heightAt(this.potAt.x, this.potAt.z), this.potAt.z); this.scene.add(this.pot);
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
    else if (v === 'circle') { s.st = 5; this.buildHut(true); this.goal('黃昏 17:00 前，帶蕈音到螢菇林的石圈'); }
    else if (v === 'fight') this.askFight();
    else if (v === 'join') this.join();
    else if (v === 'evogoal') { s.st = 7; this.goal('蕈音的憶歸：Lv12、羈絆 3 心、薇拉的髮繩、舊屋書房的最後一頁、憶歸素材'); }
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
      : `${ck((m?.lv ?? 0) >= 12)}Lv12 ${ck(!!m && hearts(m) >= 3)}3 心 ${ck(!!s.hair)}髮繩 ${ck(!!s.last)}最後一頁 ${ck(this.mats())}素材`;
    const where = s.st === 1 || s.st === 6 ? (s.st === 1 ? '燈塔' : '營地') : s.st === 7 ? '舊屋（薇拉的菌盆）' : s.st >= 3 && s.st <= 4 ? '螢菇林外圈・薇拉的小屋' : '螢菇林';
    return { name: '故事：菇林憶歌', prog, where, reward, quote: s.st >= 7 ? '♪「……記得光，記得林，記得把名字還給你……」' : '♪……♪♪……' };
  }
  private member() { return this.battle.party.find(m => m.sp === 'shino'); }

  /** a memory spore: pale green creeping in from the edges, the memory, then 蕈音 hums along */
  private pick(i: number) {
    this.s.sp.push(i); this.save(); this.sporeMesh[i].visible = false; this.fx.push(spawnShinoBloom(this.scene, this.sporeMesh[i].position.clone(), 'spore'));
    const v = Object.assign(document.createElement('div'), { className: 'shmem' }); document.body.appendChild(v); setTimeout(() => v.remove(), 4200);
    const k = this.s.sp.length; setTimeout(() => this.story.play(`c1_shino_mem${k}`), 500);
  }

  // ---------------------------------------------------------------- 腐傘之王
  /** AO-2: under Lv5 a card first (no lock: 改天再來 sends 蕈音 back to the circle until you come in again) */
  private askFight() {
    const top = Math.max(0, ...this.battle.party.filter(m => !m.stay && m.hp > 0).map(m => m.lv));
    if (top >= 5) return this.fight();
    this.story.dialog.play([['系統', '腐傘之王 Lv5，建議隊伍 Lv6 以上。']], ['現在挑戰', '改天再來'], k => {
      if (k === 0) this.fight(); else { this.leave = true; this.s.fail = this.s.fail ?? 0; this.save(); this.camp.toast('蕈音回到石圈等你。準備好了再走進石圈', '#bff0c8'); }
    }, () => {});
  }
  private fight() {
    if (this.battle.active) return;
    const sp = spById('mushkin'), c = this.circle, d = Math.hypot(this.tree.x - c.x, this.tree.z - c.z) || 1, ux = (this.tree.x - c.x) / d, uz = (this.tree.z - c.z) / d;
    const kx = c.x + ux * 4.5, kz = c.z + uz * 4.5;
    const k = this.wild.spawnAt(sp, 5, kx, kz, { lord: 'shroom', rotKing: true, title: '腐傘之王', hpMul: 1.5, apt: lordAptitude(), anchor: { x: kx, z: kz, r: 2 } }, true);
    k.c.root.scale.multiplyScalar(1.4); (k.c as { height: number }).height *= 1.4; (k.c as { name: string }).name = '腐傘之王'; this.king = k;
    const at = (a: number) => ({ x: kx + Math.cos(a) * 2.2, z: kz + Math.sin(a) * 2.2 });
    for (const [id, a] of [['mushkin', 0.6], ['mushkin', 2.4], ['glowmoth', 4.2]] as [string, number][]) { const q = at(a); this.wild.spawnAt(spById(id), 2, q.x, q.z, { rotAdd: true, anchor: { ...q, r: 1.5 } }); }
    this.battle.challenge(k);
    if (!this.battle.active) { this.clearFoes(); this.camp.toast('隊伍沒辦法戰鬥。先回營地休息，再帶蕈音來石圈', '#ff8a7a'); return; }
    this.fighting = true;
    this.battle.show('⚠ 巢主出現：腐傘之王', '蕈音在石圈裡唱著歌');
  }
  private clearFoes() {
    for (const w of this.wild.list.filter(o => (o.rotKing || o.rotAdd) && !o.battle)) { this.wild.release(w); w.c.dispose(); }
    this.king = null;
  }
  /** at half health: a 2 s hold (the first two lines), the bloom light; at its swap 蕈音 becomes the mushroom girl for 30 s */
  private bloom() {
    this.battle.paused = true;
    const at = (this.beast?.root.position ?? this.player.p).clone(), f = spawnShinoBloom(this.scene, at, 'bloom');
    f.userData.swap = () => { if (!this.battle.active) return; this.girl = true; this.battle.summonTemp('shino', 1, 30, [2, 17], at); };
    this.fx.push(f);
    this.captions(SHINO_BLOOM, i => {
      if (i === 2) { this.battle.paused = false; if (this.battle.active) this.battle.show('蕈音・憶歸（短暫）', '菌林隱者暫時加入戰鬥'); }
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
    if (o === 'win') { this.s.hair = true; this.s.st = 6; this.s.fail = undefined; this.save(); this.king = null; this.camp.bag.addLoot('rot_core', 1); setTimeout(() => this.story.play('c1_shino_end'), 900); }
    else { this.clearFoes(); this.s.fail = this.camp.day; this.save(); this.camp.toast('蕈音回到了石圈。明天黃昏 17:00 前再來（沒有懲罰）', '#bff0c8'); }
  }
  private join() {
    const out = this.battle.party.filter(m => !m.stay), lv = out.length ? Math.round(out.reduce((a, m) => a + m.lv, 0) / out.length) : 1;
    this.beast?.dispose(); this.beast = null;
    this.battle.gift('shino', lv, 1, false, this.player.p);
  }
  private evolve() {
    const m = this.member(); if (!m) return;
    for (const [id, n] of SHINO_MATS) { if (id === 'crystal') this.explore.spend('crystal', n); else this.camp.bag.spendLoot(id, n); }
    m.form = 1; this.battle.rebuildLevels(); this.battle.renderParty(); this.battle.save(); m.c.flash(1.6);
    this.s.st = 8; this.save(); this.camp.toast('蕈音憶歸為「菌林隱者」！', '#bff0c8');
  }
  /** old house desk at Lv2: 薇拉's last page comes first once 蕈音 has joined */
  lastPage() { if (this.s.st >= 7 && !this.s.last && (this.camp.lv.house ?? 0) >= 2) { this.story.play('c1_shino_lastpage'); return true; } return false; }
  private have(id: string) { return id === 'crystal' ? this.explore.inv.crystal : this.camp.bag.loot[id] ?? 0; }
  private mats() { return SHINO_MATS.every(([id, n]) => this.have(id) >= n); }
  private canEvolve() { const m = this.member(); return !!m && this.s.st === 7 && m.lv >= 12 && hearts(m) >= 3 && !!this.s.hair && !!this.s.last && this.mats(); }

  /** maps: the hut, the circle and today's spores while they matter */
  mapMarks(): MapMark[] {
    const s = this.s, out: MapMark[] = [];
    if (s.st >= 3 && s.st <= 4) out.push({ x: this.hut.x, z: this.hut.z, cat: 'npc', icon: 'tent', badge: 'hub_story', name: '薇拉的小屋（菇林憶歌）', always: true });
    if (s.st === 5) out.push({ x: this.circle.x, z: this.circle.z, cat: 'npc', icon: 'hub_story', name: '石圈（菇林憶歌）', always: true });
    if (s.st === 2 && this.day()) this.spores.forEach((q, i) => { if (!s.sp.includes(i)) out.push({ x: q.x, z: q.z, cat: 'npc', icon: 'hub_story', name: '記憶孢子' }); });
    return out;
  }
  private day() { return this.camp.hour >= 6 && this.camp.hour < 18; }

  // ---------------------------------------------------------------- per frame
  update(dt: number, rdt: number, time: number, cam: THREE.Camera) {
    this.t += rdt; this.tickCaptions(rdt);
    // art effects run on real time (the bloom plays while the fight is held)
    this.fx = this.fx.filter(f => { const was = f.userData.t0 ?? 0, nt = was + rdt; f.userData.t0 = nt; if (f.userData.swap && f.userData.swapAt >= 0 && was < f.userData.swapAt && nt >= f.userData.swapAt) f.userData.swap(); return f.userData.tick(rdt) !== false; });
    this.hutG?.userData.tick?.(rdt, this.t); this.pot?.userData.tick?.(rdt, this.t);
    // the big mushroom: asleep → grey-violet once the song wakes 腐傘之王 → warm after it is beaten
    this.nests.shroomTree(this.s.st < 5 ? 'sleep' : this.s.st === 5 ? (this.fighting || this.s.fail != null ? 'rot' : 'sleep') : 'warm');
    if (this.s.st >= 6) this.placePot(this.s.st >= 8);
    const s = this.s, p = this.player.p, h = this.camp.hour, dist = (q: P) => Math.hypot(q.x - p.x, q.z - p.z);
    // 蕈音 in the world: by the tree roots (day 3+, 06–17) until met; waits there until 歐拉 has heard; then follows you
    const show = s.st === 0 ? h >= 6 && h < 17 : s.st >= 1 && s.st <= 5; // AO-2: from day 1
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
      if (on) m.userData.tick?.(rdt, this.t);
      if (on && GUARDED.includes(i) && !s.gd.includes(i)) {
        const g = this.guards.get(i);
        if (g && !this.wild.list.includes(g)) { this.guards.delete(i); s.gd.push(i); this.save(); }
        else if (!g && dist(this.spores[i]) < 35) { const q = this.spores[i]; this.guards.set(i, this.wild.spawnAt(spById(i === 1 ? 'mushkin' : 'mossshell'), zoneAt(q.x, q.z).lv[1], q.x + 1.2, q.z + 0.6, { anchor: { x: q.x + 1.2, z: q.z + 0.6, r: 1.4 } })); }
      }
    }
    // story triggers
    if (!this.story.dialog.open && !this.battle.active) {
      if (s.st === 3 && !s.arr && dist(this.hut) < 6) this.story.play('c1_shino_hut');
      else if (s.st === 5) {
        if (this.leave && dist(this.circle) > 8) this.leave = false;
        if (!this.leave && h >= 6 && h < 17 && dist(this.circle) < 4 && (s.fail == null || s.fail === 0 || this.camp.day > s.fail) && !this.fighting) this.story.play(s.fail != null ? 'c1_shino_retry' : 'c1_shino_circle');
      }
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
      else if (s.st === 7 && dist(this.potAt) < 1.2 && this.member()) {
        const ok = this.canEvolve() && h >= 6 && h < 17;
        label = `<b>薇拉的菌盆</b><br>${ok ? '<kbd>F</kbd> 把髮繩還給蕈音' : `<small>憶歸：Lv12、羈絆 3 心、髮繩、最後一頁、腐傘之核・菌傘仔之核・螢光菇 3・晶石 8，黃昏 17:00 前</small>`}`; at = this.potAt;
        act = ok ? () => this.story.play('shino_evolve') : null;
      }
    }
    this.act = act;
    if (at && label) {
      const v = new THREE.Vector3(at.x, heightOf(at) + (at === this.potAt ? 1.2 : 2.2), at.z).project(cam);
      this.prompt.style.display = v.z < 1 ? '' : 'none'; if (this.prompt.innerHTML !== label) this.prompt.innerHTML = label;
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    } else this.prompt.style.display = 'none';
  }
}
const heightOf = (q: P) => heightAt(q.x, q.z);
/** spots in 螢菇林 between r0 and r1 m from the camp, `gap` m apart and 10 m clear of `avoid` (dry ground, the zone all round) */
function spots(n: number, avoid: P[], gap: number, r0: number, r1: number): P[] {
  const out: P[] = [];
  for (let r = r0; r <= r1 && out.length < n; r += 3) for (let k = 0; k < 90 && out.length < n; k++) {
    const a = k / 90 * Math.PI * 2 + r * 0.61, x = CAMP.x + Math.cos(a) * r, z = CAMP.z + Math.sin(a) * r;
    if ([[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].some(([dx, dz]) => biomeAt(x + dx, z + dz) !== 'shroom') || inside(x, z) < 8 || waterAt(x, z).wet > 0.1) continue;
    if (avoid.some(o => Math.hypot(o.x - x, o.z - z) < 10) || out.some(o => Math.hypot(o.x - x, o.z - z) < gap)) continue;
    out.push({ x, z });
  }
  return out;
}
