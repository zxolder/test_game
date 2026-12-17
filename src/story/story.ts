import { ELEMENT_INFO } from '../creatures/species';
// Story: the dialogue box, the three chapter-1 NPCs (colour-block stand-ins until the art line's sprites land),
// and the director that plays scenes from ch1Script.ts when their trigger holds.
import * as THREE from 'three';
import { VoxelBuilder } from '../core/voxel';
import { Rng } from '../core/rng';
import { addFlat } from '../world/height';
import { buildLandmark } from '../world/landmarkArt';
import { lmHolder, lmOn } from '../world/landmarks';
import { addCollider } from '../world/collision';
import { NESTS } from '../world/nests';
import { CAMP } from '../world/zones';
import { sunk, SINK_R } from '../world/sink';
import type { Terrain } from '../world/terrain';
import type { Battle, Member } from '../battle/battle';
import type { Camp } from '../camp/camp';
import type { Explore } from '../world/explore';
import type { Ruins } from '../world/ruins';
import olaUrl from './art/npc_ola.png';
import olaGlow from './art/npc_ola_glow.png';
import kuriUrl from './art/npc_kuri.png';
import kuriGlow from './art/npc_kuri_glow.png';
import bellUrl from './art/npc_bell.png';
import bellGlow from './art/npc_bell_glow.png';
import porOla from './art/por_ola.png';
import porKuri from './art/por_kuri.png';
import porBell from './art/por_bell.png';
import markStory from './art/mark_story.png';
import markQuest from './art/mark_quest.png';
import type { MapMark } from '../world/mapIcons';
import type { Chapter, ChapterHost } from './chapter';
import { HINTS, QUESTS, SCENES, SPEAKERS, type Line, type NpcId, type Scene } from './ch1Script';

const KEY = 'bf.story';
const GOAL_BOSS = '首領夜：今晚森冠巨龜會來，天黑前回營火邊守住營地';
const POR: Record<NpcId, string> = { ola: porOla, kuri: porKuri, bell: porBell };
interface Save { seen: string[]; aff: Partial<Record<NpcId, number>>; flags: string[]; quests: Record<string, 'on' | 'done'>; goal: string }

// ---------------------------------------------------------------- dialogue box
/** Bottom wooden frame with a portrait; F / click for the next line, 1–2 for choices, hold Esc 1 s to skip. */
export class Dialog {
  open = false;
  private el = document.createElement('div');
  private lines: Line[] = []; private i = 0;
  private choices: string[] = []; private pick?: (i: number) => void; private done?: () => void;
  private escT = 0; private escRaf = 0;
  constructor() {
    this.el.className = 'dlg';
    // mouse: press and hold the 「長按 Esc 跳過」 label
    this.el.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('.skip')) this.holdEsc(); });
    for (const ev of ['pointerup', 'pointerleave'] as const) this.el.addEventListener(ev, () => this.releaseEsc());
    this.el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('.skip')) return; const b = (e.target as HTMLElement).closest('[data-c]') as HTMLElement | null; if (b) this.choose(+b.dataset.c!); else this.next(); });
    addEventListener('keydown', e => {
      if (!this.open) return;
      if (e.code === 'KeyF' || e.code === 'Space' || e.code === 'Enter') { if (!e.repeat) this.next(); }
      else if (/^Digit[1-9]$/.test(e.code)) this.choose(+e.code.slice(5) - 1);
      else if (e.code === 'Escape' && !e.repeat) this.holdEsc();
      e.stopImmediatePropagation(); e.preventDefault();
    }, { capture: true });
    addEventListener('keyup', e => { if (e.code === 'Escape') this.releaseEsc(); }, { capture: true });
  }
  /** Play lines (already filtered), then optional choices. */
  play(lines: Line[], choices: string[], onPick: (i: number) => void, onDone: () => void) {
    this.lines = lines; this.i = 0; this.choices = choices; this.pick = onPick; this.done = onDone;
    this.open = true; document.body.appendChild(this.el); document.body.classList.add('talking'); this.paint();
  }
  /** choices show under the last line */
  private get atChoice() { return this.i >= this.lines.length - 1 && this.choices.length > 0; }
  private next() {
    if (this.atChoice) return;
    this.i++;
    if (this.i >= this.lines.length && !this.choices.length) return this.finish();
    this.paint();
  }
  private choose(k: number) { if (!this.atChoice || k >= this.choices.length) return; const f = this.pick; this.finish(false); f?.(k); }
  private finish(callDone = true) { this.open = false; this.el.remove(); document.body.classList.remove('talking'); this.releaseEsc(); const d = this.done; this.done = undefined; if (callDone) d?.(); }
  /** Skip the whole scene (choices still have to be made: the first is taken). */
  private skip() { if (this.choices.length) { this.i = this.lines.length - 1; this.choose(0); } else this.finish(); }
  private holdEsc() {
    const t0 = performance.now(), bar = this.el.querySelector('.skip i') as HTMLElement | null;
    const tick = () => { const k = (performance.now() - t0) / 1000; if (bar) bar.style.width = `${Math.min(100, k * 100)}%`; if (k >= 1) { this.skip(); return; } this.escRaf = requestAnimationFrame(tick); };
    this.escT = t0; this.escRaf = requestAnimationFrame(tick);
  }
  private releaseEsc() { cancelAnimationFrame(this.escRaf); this.escT = 0; const bar = this.el.querySelector('.skip i') as HTMLElement | null; if (bar) bar.style.width = '0'; }
  private paint() {
    const ln = this.lines[Math.min(this.i, this.lines.length - 1)];
    const who = ln?.[0] ?? '旁白', sp = SPEAKERS[who] ?? SPEAKERS['旁白'], nar = who === '旁白';
    this.el.innerHTML = `<div class="frame${nar ? ' nar' : ''}${who === '薇拉' ? ' mem' : ''}">
      ${nar ? '' : sp.npc ? `<img class="por" src="${POR[sp.npc]}" alt="">` : `<div class="face" style="--c:${sp.color}"><span>${sp.mark}</span></div>`}
      <div class="body">${nar ? '' : `<b class="who">${who}</b>`}<p>${ln?.[1] ?? ''}</p>
        ${this.atChoice ? `<div class="opts">${this.choices.map((c, k) => `<button data-c="${k}"><kbd>${k + 1}</kbd> ${c}</button>`).join('')}</div>` : '<span class="more">點一下或按 F ▼</span>'}</div>
      <div class="skip">長按 <kbd>Esc</kbd> 或按住這裡 跳過<i></i></div></div>`;
  }
}

/** vertical fade for a light beam (bright at the foot, gone at the top) */
function beamFade() {
  const c = document.createElement('canvas'); c.width = 1; c.height = 64; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,1)');
  x.fillStyle = g; x.fillRect(0, 0, 1, 64); return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- NPC stand-ins
interface Npc { id: NpcId; name: string; g: THREE.Group; home?: THREE.Group; x: number; z: number; shown: boolean; mark: HTMLDivElement }

/** NPC billboard from the art line's sheet: 6 frames of 48×64 (0–1 idle breath), feet at y=61, x centre 24. */
const SHEETS: Record<NpcId, [string, string]> = { ola: [olaUrl, olaGlow], kuri: [kuriUrl, kuriGlow], bell: [bellUrl, bellGlow] };
const NPX = 0.023; // same pixel density as the hero and the beasts
const loader = new THREE.TextureLoader();
const sheetTex = (url: string) => { const t = loader.load(url); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / 6, 1); return t; };
function figure(id: NpcId): THREE.Group {
  const [u, gu] = SHEETS[id], map = sheetTex(u), emi = sheetTex(gu);
  const mat = new THREE.MeshLambertMaterial({ map, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 1.6, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')); };
  const geo = new THREE.PlaneGeometry(48 * NPX, 64 * NPX); geo.translate(0, 29 * NPX, 0); // feet (pixel row 61) on the ground
  const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const m = new THREE.Mesh(geo, mat); m.castShadow = true;
  const g = new THREE.Group(); g.add(m); g.userData.tex = [map, emi];
  return g;
}

/** 燈塔小屋: a stone round tower with a lamp on top and herbs drying at the door. */
/** v186: the art line's model (dark lamp + broken pane until 修好燈塔); landmarks.ts swaps it when lit */
function lighthouse(): THREE.Group { const g = new THREE.Group(), m = buildLandmark('light', lmOn('light')); m.userData.lmArt = true; g.add(m); lmHolder.set('light', g); return g; }
export function oldLighthouse(): THREE.Group {
  const rng = new Rng(71), vb = new VoxelBuilder(rng);
  for (let y = 0; y < 4.5; y += 0.5) for (let a = 0; a < 12; a++) { const t = a / 12 * Math.PI * 2; if (y < 2 && a === 3) continue; vb.add(Math.cos(t) * 1.5, y + 0.25, Math.sin(t) * 1.5, 0.82, rng.pick([0xb0ab9e, 0x9e998c, 0xc0bbae]), { sy: 0.5 }); }
  vb.add(0, 4.65, 0, 3.4, 0x6a4a3a, { sy: 0.3 }); vb.add(0, 5.2, 0, 0.9, 0xffd25a, { glow: 2.4 }); vb.add(0, 5.85, 0, 1.4, 0x6a4a3a, { sy: 0.3 });
  for (let i = 0; i < 4; i++) vb.add(1.9 + (i % 2) * 0.2, 1.4, -0.6 + i * 0.35, 0.18, 0x7aa84a, { sy: 0.5 });
  return vb.build(new THREE.Group());
}
/** 拾荒帳篷: a patchwork tent with a pile of wobbly junk. */
function tent(): THREE.Group {
  const rng = new Rng(72), vb = new VoxelBuilder(rng);
  for (let y = 0; y < 5; y++) { const w = 2.4 - y * 0.45; for (let x = -w / 2; x <= w / 2; x += 0.4) vb.add(x, y * 0.4 + 0.2, 0, 0.42, rng.pick([0xc0603a, 0x4a7ab0, 0xd8b05a, 0x7a9a4a]), { sz: 2.2, sy: 0.4 }); }
  for (let i = 0; i < 6; i++) vb.add(1.7 + rng.range(-0.3, 0.3), 0.15 + i * 0.28, 0.9 + rng.range(-0.2, 0.2), 0.3, rng.pick([0x8a7a6a, 0xa08a50, 0x6a8a9a]));
  return vb.build(new THREE.Group());
}
/** 行商攤: cloth roof on poles, crates and a string of wind chimes. */
function stall(): THREE.Group {
  const rng = new Rng(73), vb = new VoxelBuilder(rng);
  for (const [x, z] of [[-1.4, -0.9], [1.4, -0.9], [-1.4, 0.9], [1.4, 0.9]]) vb.add(x, 1.1, z, 0.14, 0x6a4a30, { sy: 2.2 });
  for (let x = -1.6; x <= 1.6; x += 0.4) vb.add(x, 2.25, 0, 0.42, Math.round(x / 0.4) % 2 ? 0xe8e0c8 : 0xc0506a, { sz: 2.2, sy: 0.12 });
  for (const [x, z] of [[-0.8, 0.2], [0.3, 0.4], [0.9, -0.3]]) vb.add(x, 0.3, z, 0.6, 0x9a7a50);
  for (let i = 0; i < 5; i++) vb.add(-1.2 + i * 0.6, 1.8, 1.0, 0.1, 0xe8d070, { glow: 1.5, sy: 0.3 });
  return vb.build(new THREE.Group());
}

// ---------------------------------------------------------------- director
export class Story {
  readonly dialog = new Dialog();
  private s: Save;
  private npcs: Npc[] = [];
  private prompt = document.createElement('div');
  private goalEl = document.createElement('div');
  /** set by the world: true while the tutorial still runs (its line already says what to do) */
  hideGoal?: () => boolean;
  private near: Npc | null = null;
  private checkT = 0; private goalT = 0; private queue: string[] = []; private event = '';
  private bellSpots: { x: number; z: number }[] = [];
  /** 歐拉's lighthouse, and the gold beam over it until you have met 歐拉 */
  olaAt = { x: 0, z: 0 }; private olaBeam!: THREE.Mesh;
  /** the same spots pulled in to 70 m, used once the outer ring there has sunk */
  private bellIn: { x: number; z: number }[] = [];

  constructor(private scene: THREE.Scene, terrain: Terrain, private battle: Battle, private camp: Camp, private explore: Explore, private ruins: Ruins, private player: { p: THREE.Vector3 }, fresh: boolean) {
    let saved: Partial<Save> = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* ignore */ }
    this.s = { seen: [], aff: {}, flags: [], quests: {}, goal: '', ...saved };
    if (this.s.goal.startsWith('點亮第 1 座遺跡')) this.s.goal = '點亮遺跡 {lit} / 5（找白色光柱）';
    this.s.goal = this.s.goal.replace('找紫色光柱', '找白色光柱'); // ready ruins shine white; violet only once today's one is lit
    this.prompt.className = 'prompt'; this.goalEl.className = 'goal';
    document.body.append(this.prompt, this.goalEl); this.paintGoal();

    // homes: the lighthouse 10 m beyond the first ruin, the tent on the camp's west edge, five market spots
    const r0 = ruins.sites[0], d = Math.hypot(r0.x - CAMP.x, r0.z - CAMP.z), ux = (r0.x - CAMP.x) / d, uz = (r0.z - CAMP.z) / d;
    const lx = r0.x + ux * 11, lz = r0.z + uz * 11;
    this.add('ola', '歐拉', lx - ux * 3.8, lz - uz * 3.8, lighthouse(), lx, lz, Math.atan2(-ux, -uz));
    // the 「金色光柱」 the first goal points at: a gold beam over the lighthouse until you have met 歐拉
    // (the ruins' own beams are white / violet, so it can't be mixed up with them)
    this.olaAt = { x: lx, z: lz };
    this.olaBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 80, 16, 1, true).translate(0, 40, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc23a).multiplyScalar(1.4), map: beamFade(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.olaBeam.position.set(lx, 5.8, lz); this.olaBeam.renderOrder = 3; this.olaBeam.visible = !this.seen('c1_ola_meet'); scene.add(this.olaBeam);
    addCollider('npc-lighthouse', lx - 1.6, lx + 1.6, lz - 1.6, lz + 1.6);
    const tx = CAMP.x - 15, tz = CAMP.z + 3;
    this.add('kuri', '小栗', tx + 1.6, tz + 2.2, tent(), tx, tz, Math.PI / 2);
    for (const b of ['wind', 'thunder', 'lake', 'moss', 'shroom'] as const) {
      // the outer ring (80–118 m) on the bearing of that zone's nest, clear of the nest itself
      const n = NESTS.find(o => o.biome === b)!, e = Math.hypot(n.x - CAMP.x, n.z - CAMP.z), r = b === 'shroom' ? 76 : 88;
      this.bellSpots.push({ x: CAMP.x + (n.x - CAMP.x) / e * r, z: CAMP.z + (n.z - CAMP.z) / e * r });
      this.bellIn.push({ x: CAMP.x + (n.x - CAMP.x) / e * 70, z: CAMP.z + (n.z - CAMP.z) / e * 70 });
    }
    for (const p of [{ x: lx, z: lz }, { x: tx, z: tz }, ...this.bellSpots, ...this.bellIn]) { addFlat(p.x, p.z, 4); terrain.clearings.push({ x: p.x, z: p.z, r: 4.5 }); }
    this.add('bell', '鈴姐', 0, 0, stall(), 0, 0, 0);

    camp.lock = id => id === 'farm' && !this.flag('farm') ? '漿果田要等小栗教你種（完成委託「小栗之一」）' : null;
    addEventListener('keydown', e => {
      if (this.dialog.open || e.code !== 'KeyF' || !this.near || this.battle.active || this.chapter?.menuOpen) return;
      e.stopImmediatePropagation(); this.talk(this.near);
    }, { capture: true });
    if (fresh) setTimeout(() => this.fire('newgame'), 1200);
  }

  private add(id: NpcId, name: string, x: number, z: number, home: THREE.Group, hx: number, hz: number, rot: number) {
    const g = figure(id); g.position.set(x, 0, z); g.rotation.y = rot; this.scene.add(g);
    home.position.set(hx, 0, hz); home.rotation.y = rot; this.scene.add(home);
    const mark = document.createElement('div'); mark.className = 'npcmark'; mark.innerHTML = '<img alt="">'; document.body.appendChild(mark);
    this.npcs.push({ id, name, g, home, x, z, shown: true, mark });
  }

  // ---- state helpers (also the trigger vocabulary)
  seen = (id: string) => this.s.seen.includes(id);
  flag = (f: string) => this.s.flags.includes(f);
  aff = (n: NpcId) => this.s.aff[n] ?? 0;
  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* ignore */ } }
  setFlag(f: string) { if (!this.flag(f)) this.s.flags.push(f); this.save(); }
  private addAff(n: NpcId, k: number) { this.s.aff[n] = Math.max(0, Math.min(5, this.aff(n) + k)); this.save(); }
  private paintGoal() {
    // all ruins lit: the ruin goal moves on to the boss night (so does the turtle intro if it comes later)
    if (this.ruins && this.ruins.count >= this.ruins.sites.length && (this.s.goal.includes('{lit}') || this.s.goal.startsWith('首領：始源守護者'))) {
      this.s.goal = GOAL_BOSS; this.save(); this.camp.toast(`新目標：${GOAL_BOSS}`, '#ffe7a0');
    }
    const goal = this.s.goal === GOAL_BOSS && this.camp.day < 4 ? '5 座遺跡都亮了：第 4 天起的夜晚，森冠巨龜會來' : this.s.goal;
    const html = `<small>目標</small> ${goal.replace('{lit}', `${this.ruins?.count ?? 0}`)}`;
    this.goalEl.style.display = this.s.goal && !this.hideGoal?.() ? '' : 'none'; if (this.goalEl.innerHTML !== html) this.goalEl.innerHTML = html;
  }

  /** an NPC's unseen talk scene whose trigger holds (`near_<npc>` counted as true: for marks seen from afar) */
  private openScene(id: NpcId) { return SCENES.find(o => o.npc === id && !this.seen(o.id) && o.trigger.includes(`near_${id}`) && this.test(o, true)); }
  private test(sc: Scene, nearAll = false) {
    const dist = (id: NpcId) => { if (nearAll) return true; const n = this.npcs.find(o => o.id === id)!; return n.shown && Math.hypot(n.x - this.player.p.x, n.z - this.player.p.z) < 7; };
    const ctx = { day: this.camp.day, hour: this.camp.hour, ruins: this.ruins.count, boss: this.camp.bossTonight, inCamp: this.camp.inCamp, event: this.event,
      edge: this.nearSunk(), near_ola: dist('ola'), near_kuri: dist('kuri'), near_bell: dist('bell'), seen: this.seen, flag: this.flag, aff: this.aff };
    try { return !!new Function(...Object.keys(ctx), `return (${sc.trigger});`)(...Object.values(ctx)); } catch { return false; }
  }
  /** 島心衰退: the hero walked up to the broken edge of a sunk half (within 14 m of the 80 m line) */
  private nearSunk() {
    const p = this.player.p, dx = p.x - CAMP.x, dz = p.z - CAMP.z, r = Math.hypot(dx, dz);
    return r > SINK_R - 14 && sunk(CAMP.x + dx / r * (SINK_R + 6), CAMP.z + dz / r * (SINK_R + 6));
  }
  /** A game event (newgame, chief, boss_down): play the first unseen scene that waits for it. */
  fire(ev: string) {
    this.event = ev;
    const sc = SCENES.find(o => !this.seen(o.id) && o.trigger.includes('event') && this.test(o));
    this.event = '';
    if (sc) this.queue.push(sc.id);
  }
  /** Play a scene by id (marks it seen). */
  play(id: string) {
    const sc = SCENES.find(o => o.id === id); if (!sc) return;
    if (!this.seen(id)) { this.s.seen.push(id); this.save(); }
    const lines = sc.lines.filter(l => !l[2] || this.test({ ...sc, trigger: l[2] }));
    const choices = sc.choices ?? [];
    this.dialog.play(lines, choices.map(c => c[0]), k => {
      const [, a, next] = choices[k]; if (a && sc.npc) this.addAff(sc.npc, a);
      this.play(next);
    }, () => this.effects(sc.then ?? []));
  }
  /** other modules' scene effects (菇林憶歌: `shino:<step>`) */
  ext?: (k: string, v: string) => void;
  /** Set by the world: commissions beyond 小栗之一, the board, the rating. */
  chapter?: Chapter;
  host(): ChapterHost {
    return { say: (n, t, then) => this.say(n, t, then), seen: id => this.seen(id), questDone: id => this.s.quests[id] === 'done', questOn: id => this.s.quests[id] === 'on', moveKuri: (x, z) => this.moveKuri(x, z), flag: f => this.flag(f), nearBell: () => this.near?.id === 'bell' };
  }
  private moveKuri(x: number, z: number) {
    const n = this.npcs.find(o => o.id === 'kuri')!; n.home!.position.set(x, 0, z); n.x = x + 1.6; n.z = z + 2.2; n.g.position.set(n.x, 0, n.z);
    this.setFlag('kuri_store');
  }
  say(npc: NpcId, text: string, then: () => void = () => {}) {
    const who = Object.keys(SPEAKERS).find(k => SPEAKERS[k].npc === npc)!;
    this.dialog.play([[who, text]], [], () => {}, then);
  }

  private effects(list: string[]) {
    for (const fx of list) {
      const [k, ...rest] = fx.split(':'), v = rest.join(':');
      if (k === 'goal') { this.s.goal = v; this.save(); this.paintGoal(); this.camp.toast(`新目標：${v}`, '#ffe7a0'); }
      else if (k === 'flag') this.setFlag(v);
      else if (k === 'kuri_join') this.setFlag('kuri');
      else if (k === 'unlock') { this.setFlag(v); this.camp.toast('可以蓋漿果田了：B → 漿果田', '#9ff0a0'); }
      else if (k === 'quest') { this.s.quests[v] = 'on'; this.save(); const q = QUESTS[v]; this.camp.toast(`委託：${q.name}`, '#ffd27a'); this.say(q.npc, q.take); }
      else if (k === 'later') { const [id, sec] = v.split(':'); setTimeout(() => this.queue.push(id), +sec * 1000); }
      else if (k === 'starter') this.chooseStarter();
      else if (k === 'rating') setTimeout(() => this.chapter?.rating(), 600);
      else this.ext?.(k, v);
    }
  }
  private chooseStarter() {
    const party = this.battle.party.slice(0, 3);
    if (party.length < 3) return;
    this.dialog.play([['旁白', '選一隻，和牠締結第一份契約吧。']], party.map(m => `${m.c.name}（${ELEMENT_INFO[m.c.species.element].name}）`), k => {
      const keep = party[k];
      for (const m of party) if (m !== keep) this.battle.release(m as Member);
      this.battle.save();
      this.camp.toast(`和${keep.c.name}締結了契約！另外兩隻目送你們離開，也許以後還會再見`, '#ffe7a0');
      this.effects(['goal:去找燈塔的歐拉（往金色光柱走，小地圖上有金圈）']);
    }, () => {});
  }

  private questReady(id: string) {
    const q = QUESTS[id]; if (this.s.quests[id] !== 'on' || !q.need) return false;
    return Object.entries(q.need).every(([r, n]) => this.explore.inv[r as 'berry'] >= n);
  }
  private talk(n: Npc) {
    const open = this.openScene(n.id);
    if (open) return this.play(open.id);
    const qid = Object.keys(QUESTS).find(id => QUESTS[id].npc === n.id && this.questReady(id));
    if (qid) {
      const q = QUESTS[qid];
      for (const [r, c] of Object.entries(q.need ?? {})) this.explore.spend(r as 'berry', c);
      this.s.quests[qid] = 'done'; this.addAff(n.id, 1); this.save();
      return this.say(n.id, q.done, () => this.effects(q.then ?? []));
    }
    if (this.chapter?.talk(n.id)) return;
    const hs = HINTS[n.id], h = hs[Math.floor(Math.random() * hs.length)].replace('{left}', `${this.ruins.sites.length - this.ruins.count}`);
    this.say(n.id, h);
  }

  private t = 0;
  /** NPC homes on the maps, with a ! / ? badge like the head marks. */
  mapMarks(): MapMark[] {
    const out: MapMark[] = [];
    for (const n of this.npcs) {
      if (!n.shown) continue;
      const h = n.home!.position, icon = n.id === 'ola' ? 'lighthouse' : n.id === 'kuri' ? 'tent' : 'stall';
      const story = !!this.openScene(n.id) || !!this.chapter?.offer(n.id);
      const ready = Object.keys(QUESTS).some(id => QUESTS[id].npc === n.id && this.questReady(id)) || !!this.chapter?.ready(n.id);
      out.push({ x: h.x, z: h.z, cat: 'npc', icon, name: `${{ ola: '燈塔小屋', kuri: '拾荒帳篷', bell: '行商攤' }[n.id]}・${n.name}`, badge: story ? 'hub_story' : ready ? 'hub_quest' : undefined });
    }
    return out;
  }
  update(dt: number, cam: THREE.Camera) {
    this.t += dt;
    if (this.olaBeam.visible) { this.olaBeam.visible = !this.seen('c1_ola_meet'); (this.olaBeam.material as THREE.MeshBasicMaterial).opacity = 0.8 + Math.sin(this.t * 2) * 0.2; }
    // who is where today
    for (const n of this.npcs) {
      const show = n.id === 'kuri' ? this.flag('kuri') : n.id === 'bell' ? this.camp.day >= 4 : true;
      if (n.id === 'bell' && show) { const k = this.camp.day % this.bellSpots.length, o = this.bellSpots[k], p = sunk(o.x, o.z) ? this.bellIn[k] : o; n.home!.position.set(p.x, 0, p.z); n.x = p.x + 0.6; n.z = p.z + 1.6; n.g.position.set(n.x, 0, n.z); }
      n.shown = show; n.g.visible = show; n.home!.visible = n.id === 'kuri' ? show : n.id === 'bell' ? show : true;
      if (show) {
        n.g.rotation.y = Math.atan2(cam.position.x - n.x, cam.position.z - n.z); // billboard: front only
        const [a, b] = n.g.userData.tex as THREE.Texture[]; a.offset.x = b.offset.x = (Math.floor(this.t / 0.15) % 2) / 6;
      }
    }
    // head marks: ! new story (gold), ? commission ready (green)
    for (const n of this.npcs) {
      const story = n.shown && (!!this.openScene(n.id) || !!this.chapter?.offer(n.id));
      const ready = n.shown && (Object.keys(QUESTS).some(id => QUESTS[id].npc === n.id && this.questReady(id)) || !!this.chapter?.ready(n.id));
      const v = new THREE.Vector3(n.x, 1.62, n.z).project(cam), on = (story || ready) && v.z < 1 && Math.hypot(n.x - this.player.p.x, n.z - this.player.p.z) < 40;
      n.mark.style.display = on ? '' : 'none';
      if (on) { const im = n.mark.firstChild as HTMLImageElement, src = story ? markStory : markQuest; if (im.getAttribute('src') !== src) im.src = src; n.mark.className = `npcmark ${story ? 'st' : 'qu'}`; n.mark.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`; }
    }
    // talk prompt
    this.near = null;
    for (const n of this.npcs) if (n.shown && Math.hypot(n.x - this.player.p.x, n.z - this.player.p.z) < 2.6) this.near = n;
    const nn = this.near;
    if (nn && !this.dialog.open && !this.battle.active) {
      const v = new THREE.Vector3(nn.x, 2.6, nn.z).project(cam);
      this.prompt.style.display = ''; this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = `<b>${nn.name}</b><br><kbd>F</kbd> 交談<br><small>好感 ${'♥'.repeat(this.aff(nn.id))}${'♡'.repeat(5 - this.aff(nn.id))}</small>`;
    } else this.prompt.style.display = 'none';
    // scenes: queued events first, then triggers (not mid-fight)
    this.goalT -= dt; if (this.goalT <= 0) { this.goalT = 0.2; this.paintGoal(); } // never blocked by fights or dialogue
    if (this.dialog.open) return;
    if (this.queue.length) { this.play(this.queue.shift()!); return; }
    this.checkT -= dt; if (this.checkT > 0 || this.battle.active) return; this.checkT = 0.4;
    const sc = SCENES.find(o => !this.seen(o.id) && !o.trigger.includes('event') && o.trigger !== 'false' && this.test(o));
    if (sc) this.play(sc.id);
  }
}
