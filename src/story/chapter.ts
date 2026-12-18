import { dockBadge } from '../core/dock';
// Chapter 1 commissions and wrap-up (planning spec 「第1章 委託與收尾規格」 2026-12-04, art 「第1章委託與收尾美術」).
// J opens the commission list (track up to 2 on the HUD); Kuri's second and third commissions and Ola's charm;
// the commission board from day 2 (one of five posted each morning, 2-day deadline, at most 2 up); campfire stars
// (a night held, +1 more for 「無人受傷」) that buy the 營火之心 at the forge; and the chapter rating that replaces
// the old 「五天過去了」 score screen.
import * as THREE from 'three';
import { iconURL } from '../camp/icons';
import porOla from './art/por_ola.png';
import porKuri from './art/por_kuri.png';
import { pressKey } from '../core/clickKeys';
import { music } from '../core/music';
import { VoxelBuilder } from '../core/voxel';
import { Rng } from '../core/rng';
import { heightAt } from '../world/height';
import { CAMP } from '../world/zones';
import { spById, gradeOf, type Battle, type Member } from '../battle/battle';
import { DISHES, dishId, knowsRecipe, learnRecipe } from '../cooking';
import { dexGotCount } from '../dex';
import { SPECIES } from '../creatures/species';
import { weather } from '../world/weather';
import { zoneAt } from '../world/zones';
import type { Wild } from '../world/wildlife';
import { CHARM_ROLLS, LORD_CHARM, ROLLS, rareDesc, rareName, reroll, rollTwo, saveRolls } from '../battle/charms';
import { TABLE } from '../world/wildlife';
import { rareImg } from '../camp/charmIcons';
import type { BiomeId } from '../world/zones';
import type { Camp } from '../camp/camp';
import type { Explore } from '../world/explore';
import type { Ruins } from '../world/ruins';
import type { MapMark } from '../world/mapIcons';
import type { LordEvent } from '../world/nests';
import { QUESTS, type NpcId } from './ch1Script';
import iconsUrl from './art/ch1-icons.png';
import shardUrl from './art/shard.png';
import featherUrl from './art/feather.png';
import featherGlowUrl from './art/feather_glow.png';
import shardGlowUrl from './art/shard_glow.png';
import eggUrl from './art/egg.png';
import eggGlowUrl from './art/egg_glow.png';

type BoardId = 'b_wood' | 'b_rare' | 'b_lord' | 'b_shard' | 'b_safe';
type QId = 'kuri2' | 'kuri3' | 'ola1' | BoardId;
interface QS { s: 'on' | 'ready' | 'done'; /** the day it was taken (board: the day it was posted) */ day: number; lord?: string }
interface Save {
  q: Partial<Record<QId, QS>>; track: string[]; posted: { id: BoardId; day: number }[]; stars: number; heartMade: boolean;
  charms: Record<string, number>; /** nest lords beaten (biome → species, for its core) and lord charms made */ beat?: Record<string, string>; /** AT: lords kept as partners (no core to refill) */ kept?: string[]; made?: string[]; egg: { at: 'none' | 'world' | 'carry' | 'fire' | 'hatched'; day: number }; shard?: { x: number; z: number };
  lords: number; species: string[]; theft: number; downs: number; rated?: boolean;
  /** Bell's trades today: day and count per trade */ trade?: { day: number; n: Record<string, number> };
  /** 天光之羽 (legendary chain): stage 1 feathers · 2 to Ola · 3 offer a recipe dish at 碎空之眼 · 4 天光羽 in hand; cd: the plume glows again on this day */
  sky?: { st: number; f: number[]; cd?: number; got?: boolean };
}
const KEY = 'bf.ch1q';
/** The board's five commissions. */
const BOARD: Record<BoardId, { name: string; desc: string; reward: string }> = {
  b_wood: { name: '採集：過冬木材', desc: '交 12 木材（到委託板按 F）', reward: '晶石 2、紋章碎片 ×1' },
  b_rare: { name: '締約：稀有個體', desc: '締約一隻 A 級以上資質的契獸', reward: '蜜漿果 2、紋章碎片 ×1' },
  b_lord: { name: '討伐：巢主', desc: '打倒或締約任一位巢主', reward: '晶石 2、該巢主的物種之核、紋章碎片 ×1' },
  b_shard: { name: '調查：壁畫碎片', desc: '到已點亮的遺跡附近找發光的碎片（F 撿起）', reward: '歐拉的壁畫故事、紋石 1、紋章碎片 ×1' },
  b_safe: { name: '防衛：無人受傷', desc: '接下當晚，沒有任何契獸倒下', reward: '營火之星 1、紋章碎片 ×1' },
};
/** 鈴姐交易 (barter, F at her stall; numbers AA: each line once a day, 歸巢羽 twice). `give` is res:n[,res:n]. */
const TRADES: { id: string; give: string; take: string; get: string; getName: string; max: number; note?: string }[] = [
  { id: 'feather', give: 'crystal:2', take: '晶石 2', get: 'homefeather', getName: '歸巢羽 1', max: 2 },
  { id: 'honey', give: 'berry:6', take: '漿果 6', get: 'honeyberry', getName: '蜜漿果 1', max: 1 },
  { id: 'fstone', give: 'stone:10,crystal:1', take: '石材 10＋晶石 1', get: 'fine_stone', getName: '紋石 1', max: 1 },
  { id: 'fwood', give: 'wood:10,crystal:1', take: '木材 10＋晶石 1', get: 'fine_wood', getName: '香木 1', max: 1 },
  { id: 'pure', give: 'crystal:10', take: '晶石 10', get: 'purecrystal', getName: '純晶 1', max: 1 },
  // numbers AN: 雷晶碎片 / 碎空晶屑 5 → 1 晶石 (no direct exchange anywhere else)
  { id: 'shard', give: 'loot:5', take: '雷晶碎片或碎空晶屑 5', get: 'crystal:1', getName: '晶石 1', max: 1 },
  { id: 'rglow', give: 'berry:10,crystal:3', take: '漿果 10＋晶石 3', get: 'recipe:glowcandy', getName: '食譜：螢光蜜糖', max: 1, note: '學會後在營火做' },
];
const tradeCost = (t: { give: string }) => t.give.startsWith('loot:') ? [] : t.give.split(',').map(x => { const [r, k] = x.split(':'); return [r as 'wood', +k] as const; });
const NPC_Q: Partial<Record<QId, NpcId>> = { kuri2: 'kuri', kuri3: 'kuri', ola1: 'ola' };
const BOARD_POS = { x: CAMP.x + 4, z: CAMP.z };
const EGG_POS = { x: CAMP.x + 108, z: CAMP.z + 10 };
const rimAt = (a: number, r: number) => ({ x: CAMP.x + Math.cos(a) * r, z: CAMP.z + Math.sin(a) * r });
/** 天光之羽: three charred feathers on the rim around 碎空之眼, and the cloud falls beside it */
// 12/17: inside 80 m (never sinks), one each in 風鈴丘陵 / 雷石荒原 / 苔語林 (bearing 25° / 110° / 245°, 66 m, open ground)
const FEATHERS = [{ x: 35.2, z: -56.5 }, { x: 68, z: 28.6 }, { x: -53.8, z: 33.9 }];
const FALLS = rimAt(5.92, 128);
const ICON_I: Record<string, number> = { star: 0, stone: 1, heart: 2, board: 3, shard: 4 };
const GRADE_COL: Record<string, string> = { S: '#ffcf4a', A: '#7ac8ff', B: '#d08a4a', C: '#e8dcc0' };
export const icon = (k: string, px = 16) => `<i class="c1i" style="width:${px}px;height:${px}px;background-image:url(${iconsUrl});background-size:${px * 5}px ${px}px;background-position:-${ICON_I[k] * px}px 0"></i>`;

const loader = new THREE.TextureLoader();
const tex = (u: string) => { const t = loader.load(u); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; };
/** A camera-facing pixel sprite with an additive glow layer on top. */
function glowSprite(url: string, glow: string, w: number, h: number) {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(w, h);
  g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex(url), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })));
  const gm = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex(glow), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  gm.position.z = 0.01; g.add(gm); g.userData.glow = gm.material;
  return g;
}
/** 天光之羽「焦黑的羽毛」(art line 12/17): a charred feather with smouldering edges and embers drifting up.
 *  userData.tick(t, dawn) animates the embers (more and brighter at dawn). */
export function featherSprite() {
  const g = glowSprite(featherUrl, featherGlowUrl, 36 * 0.042, 36 * 0.042), N = 14, P = new Float32Array(N * 3), C = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.06, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false; g.add(pts);
  // a warm halo behind it so it reads from afar (stronger at dawn)
  const hc = document.createElement('canvas'); hc.width = hc.height = 64; const hx = hc.getContext('2d')!, gr = hx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,170,80,1)'); gr.addColorStop(0.4, 'rgba(255,110,40,.45)'); gr.addColorStop(1, 'rgba(255,80,20,0)'); hx.fillStyle = gr; hx.fillRect(0, 0, 64, 64);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2 }));
  halo.position.z = -0.02; g.add(halo);
  // a faint ember-orange column so it can be spotted from ~30 m
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.25, 4, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.position.y = 1.6; g.add(beam);
  const seed = Array.from({ length: N }, () => [Math.random(), Math.random() * 2 - 1, Math.random() * 2 - 1, 0.5 + Math.random()]);
  g.userData.tick = (t: number, dawn: boolean) => {
    (halo.material as THREE.MeshBasicMaterial).opacity = (dawn ? 0.8 : 0.4) + Math.sin(t * 3) * 0.08; beam.material.opacity = (dawn ? 0.22 : 0.1) + Math.sin(t * 2) * 0.03;
    for (let i = 0; i < N; i++) {
      const [ph, sx, sz, sp] = seed[i], k = (t * 0.45 * sp + ph) % 1, on = dawn || i % 3 === 0;
      P[i * 3] = sx * 0.3 + Math.sin(t * 2 + i) * 0.05 * k; P[i * 3 + 1] = -0.1 + k * (dawn ? 1.3 : 0.8); P[i * 3 + 2] = sz * 0.1;
      const f = on ? (1 - k) * (dawn ? 1 : 0.6) : 0; C[i * 3] = f; C[i * 3 + 1] = f * (0.35 + 0.4 * (1 - k)); C[i * 3 + 2] = f * 0.12;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  };
  return g;
}

export interface ChapterHost {
  say(npc: NpcId, text: string, then?: () => void): void;
  seen(id: string): boolean;
  questDone(id: string): boolean;
  questOn(id: string): boolean;
  moveKuri(x: number, z: number): void;
  flag(f: string): boolean;
  nearBell(): boolean;
}

export class Chapter {
  private s: Save;
  private panel = document.createElement('div');
  private hud = document.createElement('div');
  private menu = document.createElement('div');
  private prompt = document.createElement('div');
  private board: THREE.Group;
  private papers: THREE.Mesh[] = [];
  private boardMark = document.createElement('div');
  private egg = glowSprite(eggUrl, eggGlowUrl, 16 * 0.03, 20 * 0.03);
  private shard = glowSprite(shardUrl, shardGlowUrl, 24 * 0.025, 24 * 0.025);
  private known = new Set<Member>();
  private near: 'board' | 'egg' | 'shard' | null = null;
  private paintT = 0;
  private t = 0;

  constructor(private scene: THREE.Scene, private battle: Battle, private camp: Camp, private explore: Explore, private ruins: Ruins, private player: { p: THREE.Vector3 }, private host: ChapterHost) {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>; } catch { return {}; } })();
    this.s = { q: {}, track: [], posted: [], stars: 0, heartMade: false, charms: { stone: 0, heart: 0 }, egg: { at: 'none', day: 0 }, lords: 0, species: [], theft: 0, downs: 0, ...saved };
    for (const m of battle.party) { this.known.add(m); if (!this.s.species.includes(m.sp)) this.s.species.push(m.sp); }
    this.save();
    // the board: two posts, a plank face looking west at the fire, a little slanted roof, a lantern
    const vb = new VoxelBuilder(new Rng(91));
    for (const z of [-1.1, 1.1]) vb.add(0, 1.1, z, 0.16, 0x6a4a2c, { sy: 2.2 });
    for (let y = 0.7; y < 2.0; y += 0.26) vb.add(0, y + 0.13, 0, 0.1, y % 0.52 < 0.26 ? 0x9a7048 : 0x8a6240, { sz: 2.4, sy: 0.25 });
    vb.add(-0.12, 2.22, 0, 0.5, 0x5a3a24, { sz: 2.7, sy: 0.1 }); vb.add(0.1, 2.32, 0, 0.4, 0x6a4a2c, { sz: 2.7, sy: 0.1 });
    vb.add(-0.25, 2.0, 1.25, 0.18, 0xffd060, { glow: 2.2 });
    this.board = vb.build(new THREE.Group());
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.5), new THREE.MeshLambertMaterial({ color: 0xf1e6cf }));
      p.position.set(-0.07, 1.62 - Math.floor(i / 3) * 0.55, -0.7 + (i % 3) * 0.7); p.rotation.x = (i * 0.37 % 0.2) - 0.1; this.board.add(p); this.papers.push(p);
    }
    this.board.position.set(BOARD_POS.x, heightAt(BOARD_POS.x, BOARD_POS.z), BOARD_POS.z);
    // no point lights here: every extra light makes the voxel (standard) material heavier, and past the GPU's
    // uniform limit it stops compiling and every building turns invisible (only its shadow left). Glow only.
    scene.add(this.board, this.egg, this.shard);
    this.boardMark.className = 'npcmark qu'; this.boardMark.innerHTML = '<b class="bq">？</b>'; document.body.appendChild(this.boardMark);
    this.panel.className = 'qpanel'; this.hud.className = 'qtrack'; this.menu.className = 'menu'; this.prompt.className = 'prompt';
    document.body.append(this.hud, this.prompt);
    addEventListener('keydown', e => {
      if (e.code === 'KeyJ' && !e.repeat) { if (this.panel.isConnected) this.panel.remove(); else { this.renderPanel(); document.body.appendChild(this.panel); } return; }
      if (this.panel.isConnected && /^Digit[1-9]$/.test(e.code)) { e.stopImmediatePropagation(); this.toggleTrack(+e.code.slice(5) - 1); return; }
      // 手冊第二批: ↑↓ pick, F track, M the map
      if (this.panel.isConnected && /^(ArrowUp|ArrowDown|KeyW|KeyS)$/.test(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); this.qsel += /Down|KeyS/.test(e.code) ? 1 : -1; this.renderPanel(); return; }
      if (this.panel.isConnected && e.code === 'KeyF' && !e.repeat) { e.stopImmediatePropagation(); const t = this.panel.querySelector('[data-trk]') as HTMLElement | null; if (t) this.toggleTrack(+t.dataset.trk!); return; }
      if (this.panel.isConnected && e.code === 'KeyM' && !e.repeat) { this.panel.remove(); return; }
      if (this.menu.isConnected) {
        if (e.code === 'KeyF' || e.code === 'Escape') { this.menu.remove(); e.stopImmediatePropagation(); }
        else if (/^Digit[1-9]$/.test(e.code)) { e.stopImmediatePropagation(); if (this.trading) this.tradePick(+e.code.slice(5) - 1); else this.boardPick(+e.code.slice(5) - 1); }
        return;
      }
      if (e.code === 'KeyF' && this.near && !this.battle.active) {
        e.stopImmediatePropagation();
        if (this.near === 'board') this.openBoard();
        else if (this.near === 'egg') { this.s.egg.at = 'carry'; this.save(); this.camp.toast('撿起了發光的蛋，帶回去給小栗', '#ffe7a0'); }
        else if (this.near === 'shard') { this.s.shard = undefined; this.setQ('b_shard', 'ready'); this.camp.toast('撿起了壁畫碎片，回委託板回報', '#d8c8ff'); }
      }
    }, { capture: true });
    this.panel.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      const tr = t.closest('[data-trk]') as HTMLElement | null; if (tr) return this.toggleTrack(+tr.dataset.trk!);
      if (t.closest('[data-map]')) { this.panel.remove(); return pressKey('KeyM'); }
      const r = t.closest('[data-k]') as HTMLElement | null; if (r) { this.qsel = +r.dataset.k!; this.renderPanel(); }
    });
    this.menu.addEventListener('click', e => { const r = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null; if (r) { if (this.trading) this.tradePick(+r.dataset.i!); else this.boardPick(+r.dataset.i!); } });
    // 12/14 fix, once: lords contracted before v175 left no core. Every beaten lord whose charm is not made yet and
    // whose core is not in the bag gets its core now.
    setTimeout(() => {
      try { if (localStorage.getItem('bf.corefix')) return; localStorage.setItem('bf.corefix', '1'); } catch { return; }
      const bag = this.camp.bag;
      for (const [b, sp] of Object.entries(this.s.beat ?? {})) if (!(this.s.kept ?? []).includes(b) && !(this.s.made ?? []).includes(`lord_${b}`) && !(bag.loot[`core_${sp}`] ?? 0)) bag.addLoot(`core_${sp}`, 1);
    }, 0);
    addEventListener('bf:lord', e => {
      this.s.lords++;
      const d = (e as CustomEvent<LordEvent>).detail, q = this.s.q.b_lord;
      (this.s.beat ??= {})[d.biome] = d.species;
      if (d.how === 'contract' && !(this.s.kept ??= []).includes(d.biome)) this.s.kept.push(d.biome);
      if (q?.s === 'on') { q.lord = d.species; this.setQ('b_lord', 'ready'); }
      this.save();
    });
    // camp hooks
    camp.onTheft = k => { this.s.theft = Math.max(0, this.s.theft + k); this.save(); };
    camp.onNightStart = () => { this.s.theft = 0; this.s.downs = 0; this.save(); };
    camp.defense.onBeastDown = () => { this.s.downs++; this.save(); };
    camp.onMorning = (night, held) => this.morning(night, held);
    camp.forgeExtra = () => this.forge();
    camp.forgeRare = m => this.forgeRare(m);
    camp.forgeCard = (m, sel, fl) => this.forgeCard(m, sel, fl);
    camp.forgeReroll = (m, w) => this.forgeReroll(m, w);
  }

  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* ignore */ } }
  private setQ(id: QId, st: QS['s']) {
    const q = this.s.q[id]; if (!q) return;
    q.s = st; this.save();
    if (st === 'ready') this.camp.toast(`委託可以回報：${this.name(id)}`, '#9ff0a0');
  }
  private name(id: string) { return id === 'shino' ? '故事：菇林憶歌' : (QUESTS[id]?.name ?? BOARD[id as BoardId]?.name ?? id); }
  private take(id: QId, day = this.camp.day) {
    this.s.q[id] = { s: 'on', day };
    if (this.s.track.length < 2) this.s.track.push(id);
    this.save(); this.camp.toast(`接下委託：${this.name(id)}`, '#ffd27a');
  }
  private finish(id: QId) {
    const q = this.s.q[id]; if (!q) return; q.s = 'done';
    this.s.track = this.s.track.filter(o => o !== id); this.save();
  }
  /** completed commissions, the NPC ones and the board (小栗之一 included) */
  get doneCount() { return Object.values(this.s.q).filter(q => q?.s === 'done').length + (this.host.questDone('kuri1') ? 1 : 0); }

  // ---------------------------------------------------------------- NPCs
  private offerable(id: QId) {
    if (this.s.q[id]) return false;
    const d = this.camp.day;
    if (id === 'kuri2') return this.host.questDone('kuri1') && d >= 3;
    if (id === 'kuri3') return this.s.q.kuri2?.s === 'done' && d >= 4;
    if (id === 'ola1') return d >= 4 && this.host.seen('c1_bell_meet');
    return false;
  }
  /** gold ! over the NPC: a commission to give */
  offer(n: NpcId) { return (n === 'bell' && this.skyOffer()) || (Object.keys(NPC_Q) as QId[]).some(id => NPC_Q[id] === n && this.offerable(id)); }
  /** green ? over the NPC: a commission to turn in */
  ready(n: NpcId) { return (n === 'ola' && this.s.sky?.st === 2) || (Object.keys(NPC_Q) as QId[]).some(id => NPC_Q[id] === n && this.readyNow(id)); }
  private readyNow(id: QId) {
    const q = this.s.q[id]; if (!q || q.s === 'done') return false;
    if (id === 'kuri2') return this.s.egg.at === 'carry';
    if (id === 'ola1') return this.battle.party.some(m => !m.stay && !m.away && spById(m.sp).element === 'rock');
    if (id === 'b_wood') return this.explore.inv.wood >= 12;
    return q.s === 'ready';
  }
  /** Talking to an NPC: give or take a commission. Returns true when it handled the talk. */
  talk(n: NpcId) {
    if (this.skyTalk(n)) return true;
    if (n === 'bell' && this.host.flag('trade')) { this.openTrade(); return true; }
    for (const id of Object.keys(NPC_Q) as QId[]) {
      if (NPC_Q[id] !== n) continue;
      if (this.readyNow(id)) { this.turnIn(id); return true; }
      if (this.offerable(id)) {
        this.take(id);
        if (id === 'kuri2') { this.s.egg = { at: 'world', day: 0 }; this.save(); }
        this.host.say(n, QUESTS[id].take); return true;
      }
    }
    return false;
  }
  private turnIn(id: QId) {
    const d = this.camp.day, bag = this.camp.bag;
    if (id === 'kuri2') { this.s.egg = { at: 'fire', day: d }; this.finish(id); this.host.say('kuri', QUESTS.kuri2.done); return; }
    if (id === 'kuri3') {
      this.finish(id); this.host.say('kuri', QUESTS.kuri3.done);
      this.host.moveKuri(CAMP.x + 9, CAMP.z - 5.5); // the tent moves beside the storehouse
      return;
    }
    if (id === 'ola1') { this.s.charms.stone++; this.finish(id); this.host.say('ola', QUESTS.ola1.done); this.camp.toast('得到稀有護符「石心」', '#ffe7a0'); return; }
    // the board
    if (id === 'b_wood') { this.explore.spend('wood', 12); this.explore.give('crystal', 2); }
    if (id === 'b_rare') bag.addLoot('honeyberry', 2);
    if (id === 'b_lord') { this.explore.give('crystal', 2); const sp = this.s.q.b_lord?.lord; if (sp) bag.addLoot(`core_${sp}`, 1); }
    if (id === 'b_shard') { bag.addLoot('fine_stone', 1); this.host.say('ola', '……這塊碎片上，契約師和巨龜背對背站著。那時候牠還會笑呢。'); }
    if (id === 'b_safe') this.s.stars++;
    this.finish(id); this.camp.toast(`委託完成：${this.name(id)}（${BOARD[id as BoardId].reward}）`, '#9ff0a0');
    if (this.menu.isConnected) this.renderBoard();
  }

  // ---------------------------------------------------------------- Bell's barter
  private trading = false;
  get menuOpen() { return this.menu.isConnected; }
  private openTrade() { this.trading = true; this.renderTrade(); document.body.appendChild(this.menu); }
  private renderTrade() {
    const d = this.camp.day; if (this.s.trade?.day !== d) this.s.trade = { day: d, n: {} };
    const inv = this.explore.inv;
    this.menu.innerHTML = `<h3>鈴姐的行商攤</h3><p>「這座島上沒有錢喔，拿東西來換～」每樣每天限換 1 次（歸巢羽 2 次）。</p>` + TRADES.map((t, i) => {
      if (t.get.startsWith('recipe:') && knowsRecipe(t.get.slice(7))) return '';
      const used = this.s.trade!.n[t.id] ?? 0, have = t.give.startsWith('loot:') ? !!this.shardPick() : tradeCost(t).every(([r, k]) => inv[r] >= k);
      return `<div class="opt ${used >= t.max || !have ? 'off' : ''}" data-i="${i}"><kbd>${i + 1}</kbd>${t.take} → ${t.getName}<small>今天還能換 ${t.max - used} 次${t.note ? ` · ${t.note}` : ''}</small></div>`;
    }).join('') + `<p class="have">持有：木材 ${inv.wood}　石材 ${inv.stone}　漿果 ${inv.berry}　晶石 ${inv.crystal}</p><p><kbd>F</kbd> 關閉</p>`;
  }
  /** the shard kind to trade: whichever has 5 (雷晶碎片 first) */
  private shardPick() { const l = this.camp.bag.loot; return (l.voltshard ?? 0) >= 5 ? 'voltshard' : (l.rimdust ?? 0) >= 5 ? 'rimdust' : undefined; }
  private tradePick(i: number) {
    const t = TRADES[i]; if (!t) return;
    const used = this.s.trade!.n[t.id] ?? 0; if (used >= t.max) return this.camp.toast('今天這個換完了，明天再來', '#ffd27a');
    if (t.give.startsWith('loot:')) { const p = this.shardPick(); if (!p) return this.camp.toast('同一種晶屑要有 5 個', '#ff8a7a'); this.camp.bag.spendLoot(p, 5); }
    const lack = tradeCost(t).filter(([r, k]) => this.explore.inv[r] < k);
    if (lack.length) return this.camp.toast(`${lack.map(([r]) => ({ wood: '木材', stone: '石材', berry: '漿果', crystal: '晶石' } as Record<string, string>)[r]).join('、')}不夠`, '#ff8a7a');
    for (const [r, k] of tradeCost(t)) this.explore.spend(r, k);
    if (t.get.startsWith('recipe:')) learnRecipe(t.get.slice(7));
    else if (t.get.includes(':')) { const [r, k] = t.get.split(':') as ['crystal', string]; this.explore.give(r, +k); } else this.camp.bag.addLoot(t.get, 1);
    this.s.trade!.n[t.id] = used + 1; this.save();
    this.camp.toast(`換到了 ${t.getName}`, '#ffe7a0'); this.renderTrade();
  }

  // ---------------------------------------------------------------- board
  private boardList() {
    const out: { id: BoardId; kind: 'take' | 'turn' | 'wait'; day: number }[] = [];
    for (const p of this.s.posted) out.push({ id: p.id, kind: 'take', day: p.day });
    for (const id of Object.keys(BOARD) as BoardId[]) { const q = this.s.q[id]; if (q && q.s !== 'done') out.push({ id, kind: this.readyNow(id) ? 'turn' : 'wait', day: q.day }); }
    return out;
  }
  private openBoard() { this.trading = false; this.renderBoard(); document.body.appendChild(this.menu); }
  private renderBoard() {
    const list = this.boardList(), d = this.camp.day;
    this.menu.innerHTML = `<h3>${icon('board', 20)} 委託板</h3><p>每天早上貼一張，貼出後 2 天內要交，同時最多 2 張。</p>` + (list.length ? list.map((o, i) =>
      `<div class="opt ${o.kind === 'wait' ? 'off' : ''}" data-i="${i}"><kbd>${i + 1}</kbd>${o.kind === 'take' ? '接下' : o.kind === 'turn' ? '回報' : '進行中'}：${BOARD[o.id].name}<small>${BOARD[o.id].desc} · 獎勵 ${BOARD[o.id].reward} · ${o.day + 2 - d <= 1 ? '明天早上撕掉' : `剩 ${o.day + 2 - d} 天`}</small></div>`).join('') : '<p>現在沒有委託，明天早上再來看看。</p>') + '<p><kbd>F</kbd> 關閉</p>';
  }
  private boardPick(i: number) {
    const o = this.boardList()[i]; if (!o) return;
    if (o.kind === 'take') { this.s.posted = this.s.posted.filter(p => p.id !== o.id); this.take(o.id, o.day); }
    else if (o.kind === 'turn') this.turnIn(o.id);
    this.renderBoard();
  }

  // ---------------------------------------------------------------- morning, forge
  private morning(night: boolean, held: boolean): string[] {
    const d = this.camp.day, lines: string[] = [], nightDay = d - 1;
    if (night && held) { this.s.stars++; lines.push('守住了營地：營火之星 +1'); }
    // commissions that judge the night
    const k3 = this.s.q.kuri3;
    if (night && k3?.s === 'on' && k3.day <= nightDay) {
      if (this.s.theft <= 0) this.setQ('kuri3', 'ready'); else lines.push('小栗之三：昨晚物資被偷走了，今晚再守一次');
    }
    const sf = this.s.q.b_safe;
    if (night && sf?.s === 'on' && sf.day <= nightDay + 0 && this.s.downs === 0) { this.setQ('b_safe', 'ready'); }
    this.s.theft = 0; this.s.downs = 0;
    if (this.s.q.kuri3?.s === 'done') { this.explore.give('wood', 2); lines.push('小栗管倉庫：木材 +2'); }
    // the egg by the fire hatches on the second morning (waits for a free den slot)
    if (this.s.egg.at === 'fire' && d >= this.s.egg.day + 2) {
      const stay = this.battle.party.filter(m => m.stay).length;
      if (stay < this.camp.stayMax()) {
        const lvs = this.battle.party.map(m => m.lv), avg = lvs.reduce((a, b) => a + b, 0) / Math.max(1, lvs.length);
        const m = this.battle.gift('dawnwing', Math.max(3, Math.round(avg) - 2), 1.03 + Math.random() * 0.049, true, new THREE.Vector3(CAMP.x - 1.2, 0, CAMP.z + 1));
        this.known.add(m); if (!this.s.species.includes('dawnwing')) this.s.species.push('dawnwing');
        this.s.egg.at = 'hatched'; lines.push(`營火邊的蛋孵出了曦羽雛（Lv${m.lv}、A 級資質，先在小屋留守）`);
      } else lines.push('營火邊的蛋在等小屋空出位置');
    }
    // the board: tear off what is two days old, then post one new commission
    if (d >= 2) {
      const old = (o: { day: number }) => d >= o.day + 2;
      const gone = new Set<BoardId>();
      for (const p of this.s.posted.filter(old)) { gone.add(p.id); lines.push(`委託板：「${BOARD[p.id].name}」過期撕掉了`); }
      this.s.posted = this.s.posted.filter(p => !old(p));
      for (const id of Object.keys(BOARD) as BoardId[]) { const q = this.s.q[id]; if (q && q.s !== 'done' && !this.readyNow(id) && old(q)) { gone.add(id); delete this.s.q[id]; this.s.track = this.s.track.filter(o => o !== id); lines.push(`委託「${BOARD[id].name}」過期了`); } }
      const up = this.s.posted.length + (Object.keys(BOARD) as BoardId[]).filter(id => this.s.q[id] && this.s.q[id]!.s !== 'done').length;
      const pool = (Object.keys(BOARD) as BoardId[]).filter(id => !this.s.q[id] && !gone.has(id) && !this.s.posted.some(p => p.id === id));
      if (up < 2 && pool.length) { const id = pool[Math.floor(Math.random() * pool.length)]; this.s.posted.push({ id, day: d }); lines.push(`委託板貼出新委託：${BOARD[id].name}`); }
      if (d === 3) lines.push('營火東側多了一塊委託板');
    }
    if (d === 8 && !this.camp.chapterClear) lines.push('歐拉：「等不了了，牠自己來了。」今晚是首領夜');
    this.save();
    return lines;
  }
  private forge() {
    const out: { label: string; ok?: boolean; cost?: { crystal: number }; cls?: string; sect?: string; run: () => string | void }[] = [];
    out.push({ label: `${icon('star')} 用 3 顆營火之星換「營火之心」（持有 ${this.s.stars} 顆${this.s.heartMade ? '，第 1 章已經換過' : ''}）`, ok: this.s.stars >= 3 && !this.s.heartMade,
      run: () => { this.s.stars -= 3; this.s.heartMade = true; this.s.charms.heart = (this.s.charms.heart ?? 0) + 1; this.save(); return '換到稀有護符「營火之心」：生命、攻擊 +10%，生命再 +15%'; } });
    // nest-lord charms: that lord's core 1 + crystal 3, one of each, with two random lines
    const bag = this.camp.bag, made = this.s.made ?? []; let first = true;
    for (const b of Object.keys(LORD_CHARM)) {
      const beat = this.s.beat?.[b], sp = beat ?? TABLE[b as BiomeId]?.[0]?.[0], core = `core_${sp}`, have = (bag.loot[core] ?? 0) > 0, id = `lord_${b}`, L = LORD_CHARM[b];
      if (!beat && !have) continue; // not met yet
      if (made.includes(id)) continue;
      const sectNow = first; first = false;
      out.push({ sect: sectNow ? '巢主之印' : undefined, label: `${rareImg(id, 24)} 打造「${L.name}」：${L.desc}，再隨機 2 條<small>${spById(sp).name}之核 1${have ? '' : `<span class="lack">（缺：打倒或締約${L.lord}會掉）</span>`}</small>`, cost: { crystal: 3 }, ok: have, cls: 'lack',
        run: () => {
          bag.takeLoot(core); (this.s.made ??= []).push(id); this.s.charms[id] = (this.s.charms[id] ?? 0) + 1; CHARM_ROLLS[id] = rollTwo(); saveRolls(); this.save();
          return `打好了「${L.name}」：${L.desc}・${CHARM_ROLLS[id].map(n => ROLLS[n]).join('・')}。點上方任一隻契獸，最上面的「稀有護符」就能戴上`;
        } });
    }
    return out;
  }
  /** The worn rare charm as a card: own line in gold, random lines in white (click one, then re-roll it with a pure crystal). */
  forgeCard(m: Member, sel: number, flash: number) {
    const r = m.rare!, rolls = CHARM_ROLLS[r], pure = this.camp.bag.loot.purecrystal ?? 0;
    const lines = r.startsWith('lord_') ? '' : '<li class="fixed">生命、攻擊各 +10%</li>';
    return `<div class="sealcard">${rareImg(r, 32)}<div><b>${rareName(r)}</b><ul><li class="own"><em>專屬</em>${rareDesc(r)}</li>${lines}${(rolls ?? []).map((n, i) => `<li class="roll${sel === i ? ' sel' : ''}${flash === i ? ' flash' : ''}" data-roll="${i}">${ROLLS[n]}</li>`).join('')}</ul>
      ${rolls ? `<button data-reroll ${sel < 0 || !pure ? 'disabled' : ''}>重抽選中的一條（純晶 1，持有 ${pure}）</button>` : ''}</div></div>`;
  }
  forgeReroll(m: Member, which: number) {
    const r = m.rare!, rolls = CHARM_ROLLS[r]; if (!rolls || !this.camp.bag.takeLoot('purecrystal')) return '';
    const old = ROLLS[rolls[which]]; reroll(r, which as 0 | 1); this.battle.renderParty();
    return `↻ ${old} → ${ROLLS[CHARM_ROLLS[r][which]]}`;
  }
  /** Rare charms for one beast at the forge: put one on (the old one goes back to the box), re-roll a lord charm's line. */
  forgeRare(m: Member) {
    const out: { label: string; ok?: boolean; run: () => string | void }[] = [], name = m.nick ?? m.c.name;
    const line = (id: string) => `${rareDesc(id)}${(CHARM_ROLLS[id] ?? []).map(n => `・${ROLLS[n]}`).join('')}`;
    for (const id of Object.keys(this.s.charms).filter(k => this.s.charms[k] > 0 && k !== m.rare))
      out.push({ label: `★ 換上稀有護符「${rareName(id)}」<small>${id.startsWith('lord_') ? '' : '生命、攻擊 +10%・'}${line(id)}${m.rare ? `（${rareName(m.rare)}收回）` : ''}</small>`, run: () => {
        if (m.rare) this.s.charms[m.rare] = (this.s.charms[m.rare] ?? 0) + 1; this.s.charms[id]--; m.rare = id; this.save(); this.battle.save(); this.battle.renderParty();
        return `${name} 戴上了${rareName(id)}`;
      } });
    if (m.rare) {
      const r = m.rare;
      out.push({ label: `卸下稀有護符「${rareName(r)}」`, run: () => { this.s.charms[r] = (this.s.charms[r] ?? 0) + 1; m.rare = undefined; this.save(); this.battle.save(); this.battle.renderParty(); return `${name} 卸下了${rareName(r)}`; } });
    }
    return out;
  }

  private dotT = 0;
  // ---------------------------------------------------------------- list, HUD
  /** 故事 quests (菇林憶歌): shown first in the J list */
  tale?: { line(): { name: string; prog: string; where: string; reward: string; quote: string } | null; done(): boolean };
  /** put a quest on the HUD (story quests do this when they start) */
  track(id: string) { if (!this.s.track.includes(id)) { this.s.track.unshift(id); if (this.s.track.length > 2) this.s.track.pop(); this.save(); this.paintHud(); } }
  private active() {
    const out: { id: string; name: string; prog: string; ready: boolean; left?: number }[] = [];
    const tl = this.tale?.line(); if (tl) out.push({ id: 'shino', name: tl.name, prog: tl.prog, ready: false });
    const sk = this.skyLine(); if (sk) out.push(sk);
    if (this.host.questOn('kuri1')) out.push({ id: 'kuri1', name: QUESTS.kuri1.name, prog: `漿果 ${Math.min(5, this.explore.inv.berry)}/5（交給小栗）`, ready: this.explore.inv.berry >= 5 });
    for (const id of Object.keys(this.s.q) as QId[]) {
      const q = this.s.q[id]!; if (q.s === 'done') continue;
      const ready = this.readyNow(id), board = id.startsWith('b_');
      const prog = id === 'kuri2' ? (this.s.egg.at === 'carry' ? '帶著蛋，回去找小栗' : '外圈東側斷崖邊的發光蛋（地圖上有標記）')
        : id === 'kuri3' ? '接下當晚，物資一點都不能被偷走（被偷 8 秒內追回也算）'
        : id === 'ola1' ? '帶一隻岩屬性契獸在隊伍裡去找歐拉'
        : id === 'b_wood' ? `木材 ${Math.min(12, this.explore.inv.wood)}/12` : BOARD[id as BoardId].desc;
      out.push({ id, name: this.name(id), prog: ready ? `${board ? '回委託板' : '回去找委託人'}回報` : prog, ready, left: board ? q.day + 2 - this.camp.day : undefined });
    }
    return out;
  }
  private toggleTrack(i: number) {
    const a = this.active()[i]; if (!a) return;
    if (this.s.track.includes(a.id)) this.s.track = this.s.track.filter(o => o !== a.id);
    else { this.s.track.push(a.id); if (this.s.track.length > 2) this.s.track.shift(); }
    this.save(); this.renderPanel(); this.paintHud();
  }
  /** 手冊第二批 (art): who asked, what it pays, where — for the right-hand detail */
  private qmeta(id: string) {
    const M: Record<string, { who: string; npc?: 'kuri' | 'ola'; where: string; reward: string }> = {
      kuri1: { who: '小栗', npc: 'kuri', where: '營地・小栗的帳篷', reward: '開放漿果田、紋章碎片 ×1' },
      kuri2: { who: '小栗', npc: 'kuri', where: '外圈東側斷崖（地圖上有標記）', reward: '一顆會孵化的蛋、紋章碎片 ×1' },
      kuri3: { who: '小栗', npc: 'kuri', where: '營地・倉庫', reward: '小栗管倉庫（每天木材 +2）、紋章碎片 ×1' },
      ola1: { who: '歐拉', npc: 'ola', where: '燈塔', reward: '稀有護符「石心」、紋章碎片 ×1' },
    };
    const b = BOARD[id as BoardId], tl = id === 'shino' ? this.tale?.line() : null;
    if (tl) return { who: '故事', where: tl.where, reward: tl.reward };
    return M[id] ?? (b ? { who: '委託板', where: '營地・委託板', reward: b.reward } : { who: '歐拉', npc: 'ola' as const, where: '碎空之緣', reward: '天光之羽' });
  }
  private qsel = 0;
  private renderPanel() {
    const list = this.active(), ready = list.filter(a => a.ready), on = list.filter(a => !a.ready), order = [...ready, ...on];
    this.qsel = Math.max(0, Math.min(this.qsel, order.length - 1));
    const por = (id: string) => { const m = this.qmeta(id); return m.npc === 'kuri' ? porKuri : m.npc === 'ola' ? porOla : iconURL('ui_quest', 3); };
    const row = (a: typeof list[number]) => { const i = list.indexOf(a), m = this.qmeta(a.id), k = order.indexOf(a);
      return `<div class="qr ${a.ready ? 'ready' : ''} ${this.s.track.includes(a.id) ? 'trk' : ''} ${k === this.qsel ? 'sel' : ''}" data-i="${i}" data-k="${k}"><img src="${por(a.id)}" alt=""><div><b>${a.name}</b><small>${m.who}${m.where ? `・${m.where.split('（')[0]}` : ''}</small></div><em>${a.prog}</em>${a.left != null ? `<span class="left">剩 ${Math.max(0, a.left)} 天</span>` : '<span></span>'}</div>`; };
    const done = [...(this.tale?.done() ? ['shino'] : []), ...(this.host.questDone('kuri1') ? ['kuri1'] : []), ...Object.keys(this.s.q).filter(id => this.s.q[id as QId]?.s === 'done')].map(id => this.name(id));
    const a = order[this.qsel], m = a && this.qmeta(a.id), quote = a ? (a.id === 'shino' ? this.tale?.line()?.quote ?? '' : QUESTS[a.id]?.take ?? BOARD[a.id as BoardId]?.desc ?? '') : '';
    const detail = a ? `<div class="panel2 detail"><div class="big"><img src="${por(a.id)}" alt=""><div><div class="nm">${a.name.split('：').pop()}</div><span class="chip">${a.name.includes('：') ? a.name.split('：')[0] : m!.who}</span>${a.ready ? '<span class="chip" style="background:#3a8a3a">可以回報</span>' : this.s.track.includes(a.id) ? '<span class="chip" style="background:#8a6a2a">追蹤中</span>' : ''}</div></div>
        ${quote ? `<p>「${quote}」</p>` : ''}<div class="stat"><span>目標</span><b>${a.prog}${a.ready ? ' ✓' : ''}</b><span>獎勵</span><b>${m!.reward}</b><span>在哪</span><b>${m!.where}</b></div>
        <div class="btns"><span class="wb main" data-trk="${list.indexOf(a)}"><span class="k">F</span> ${this.s.track.includes(a.id) ? '取消追蹤' : '追蹤'}</span><span class="wb" data-map><span class="k">M</span> 地圖上看</span></div></div>`
      : '<div class="panel2 detail"><p>沒有進行中的委託。找頭上有「！」的人，或看看營火東側的委託板。</p></div>';
    this.panel.innerHTML = `<h3>委託清單</h3><div class="pg2 qpg"><div class="qcol">
        ${ready.length ? `<div class="qsec"><h4>可以回報 <small>回去找委託人</small><span class="n">${ready.length}</span></h4>${ready.map(row).join('')}</div>` : ''}
        <div class="qsec"><h4>進行中 <small>最多追蹤 2 個，會顯示在畫面右上</small><span class="n">${on.length}</span></h4>${on.map(row).join('') || '<p class="qnone">沒有進行中的委託。找頭上有「！」的人，或看看營火東側的委託板。</p>'}</div>
        <div class="qsec done"><h4>已完成 <small>${done.length}</small></h4><div class="qdone">${done.map(n => `<span>✓ ${n}</span>`).join('') || '<span>還沒有</span>'}</div></div></div>
      <div class="qcol">${detail}<div class="panel2 qinv"><div><img src="${iconURL('star_on', 2)}" alt="">營火之星 <b>${this.s.stars}</b></div><div><img src="${iconURL('stone', 2)}" alt="">石心 <b>${this.s.charms.stone}</b></div><div><img src="${iconURL('berry', 2)}" alt="">營火之心 <b>${this.s.charms.heart}</b></div></div></div></div>`;
  }
  private paintHud() {
    const list = this.active(); this.s.track = this.s.track.filter(id => list.some(a => a.id === id));
    const html = this.s.track.map(id => list.find(a => a.id === id)!).map(a => `<div class="${a.ready ? 'ready' : ''}"><b>${a.name}</b><small>${a.prog}</small></div>`).join('');
    if (this.hud.innerHTML !== html) this.hud.innerHTML = html;
    this.hud.style.display = html ? '' : 'none';
  }

  /** egg on the map while it waits on the cliff */
  mapMarks(): MapMark[] {
    return this.s.egg.at === 'world' ? [{ x: EGG_POS.x, z: EGG_POS.z, cat: 'npc', icon: 'egg', name: '發光的蛋（小栗之二）', always: true }] : [];
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, cam: THREE.Camera) {
    this.t += dt;
    this.dotT -= dt; if (this.dotT <= 0) { this.dotT = 1; dockBadge('KeyJ', this.active().filter(q => q.ready).length); }
    const p = this.player.p, d = this.camp.day, night = this.camp.hour >= 18 || this.camp.hour < 6;
    // newly contracted beasts: species count, the 「稀有個體」 commission
    for (const m of this.battle.party) if (!this.known.has(m)) {
      this.known.add(m); if (!this.s.species.includes(m.sp)) this.s.species.push(m.sp);
      if (this.s.q.b_rare?.s === 'on' && 'AS'.includes(gradeOf(m.apt ?? 1))) this.setQ('b_rare', 'ready');
      this.save();
    }
    // board (day 3 on)
    const showBoard = d >= 2; this.board.visible = showBoard;
    const papers = this.s.posted.length + (Object.keys(BOARD) as BoardId[]).filter(id => this.s.q[id] && this.s.q[id]!.s !== 'done').length;
    this.papers.forEach((m, i) => { m.visible = i < papers; });
    const bv = new THREE.Vector3(BOARD_POS.x, 2.9, BOARD_POS.z).project(cam), newOnes = showBoard && (this.s.posted.length > 0 || this.boardList().some(o => o.kind === 'turn'));
    this.boardMark.style.display = newOnes && bv.z < 1 && Math.hypot(p.x - BOARD_POS.x, p.z - BOARD_POS.z) < 40 ? '' : 'none';
    this.boardMark.style.transform = `translate(${(bv.x * 0.5 + 0.5) * innerWidth}px, ${(-bv.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    // egg on the cliff / by the fire
    const eggAt = this.s.egg.at === 'world' ? EGG_POS : this.s.egg.at === 'fire' ? { x: CAMP.x - 1.2, z: CAMP.z + 1 } : null;
    this.egg.visible = !!eggAt;
    if (eggAt) { this.egg.position.set(eggAt.x, heightAt(eggAt.x, eggAt.z) + 0.3 + Math.sin(this.t * 2) * 0.03, eggAt.z); this.egg.lookAt(cam.position.x, this.egg.position.y, cam.position.z); (this.egg.userData.glow as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(this.t * 3.9) * 0.4; }
    // mural shard near a lit ruin
    if (this.s.q.b_shard?.s === 'on' && !this.s.shard) {
      const lit = this.ruins.sites.filter(r => r.lit);
      if (lit.length) { const r = lit[Math.floor(Math.random() * lit.length)], a = Math.random() * Math.PI * 2, k = 6 + Math.random() * 8; this.s.shard = { x: r.x + Math.cos(a) * k, z: r.z + Math.sin(a) * k }; this.save(); this.camp.toast(`壁畫碎片出現在${r.name}附近`, '#d8c8ff'); }
    }
    const sh = this.s.q.b_shard?.s === 'on' ? this.s.shard : undefined;
    this.shard.visible = !!sh;
    if (sh) {
      const y = heightAt(sh.x, sh.z) + 0.5 + Math.sin(this.t * Math.PI) * 0.1;
      this.shard.position.set(sh.x, y, sh.z); this.shard.lookAt(cam.position.x, y, cam.position.z); this.shard.scale.x = Math.cos(this.t * 1.6); // flip, a fake spin
      (this.shard.userData.glow as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(this.t * 3.9) * 0.45;
    }
    // what F does here
    this.near = null;
    const db = Math.hypot(p.x - BOARD_POS.x, p.z - BOARD_POS.z);
    if (showBoard && db < 3 && db < Math.hypot(p.x - CAMP.x, p.z - CAMP.z)) this.near = 'board'; // nearer the board than the fire
    else if (this.s.egg.at === 'world' && Math.hypot(p.x - EGG_POS.x, p.z - EGG_POS.z) < 2.2) this.near = 'egg';
    else if (sh && Math.hypot(p.x - sh.x, p.z - sh.z) < 2.2) this.near = 'shard';
    this.camp.quiet = this.near === 'board';
    if (this.menu.isConnected && (this.trading ? !this.host.nearBell() : this.near !== 'board')) this.menu.remove();
    if (this.near && !this.menu.isConnected && !this.battle.active) {
      const at = this.near === 'board' ? { x: BOARD_POS.x, y: 2.6, z: BOARD_POS.z } : this.near === 'egg' ? { ...EGG_POS, y: 1 } : { x: sh!.x, y: 1.4, z: sh!.z };
      const v = new THREE.Vector3(at.x, heightAt(at.x, at.z) + at.y, at.z).project(cam);
      this.prompt.style.display = ''; this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = this.near === 'board' ? `<b>委託板</b><br><kbd>F</kbd> 查看委託` : this.near === 'egg' ? '<b>發光的蛋</b><br><kbd>F</kbd> 撿起來' : '<b>壁畫碎片</b><br><kbd>F</kbd> 撿起來';
    } else this.prompt.style.display = 'none';
    this.skyUpdate(cam);
    if ((this.paintT -= dt) <= 0) { this.paintT = 0.25; this.paintHud(); if (this.panel.isConnected) this.renderPanel(); }
  }

  // ---------------------------------------------------------------- 天光之羽 → 焰翼天使 (spec 新物種、稀有度與相剋 v1)
  private feathers = FEATHERS.map(() => featherSprite());
  private pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  private skyPrompt = document.createElement('div');
  private skyNear: number | 'altar' | null = null;
  private seraph: Wild | null = null;
  private seraphFought = false;
  private skyInit = false;
  private litCount() { return this.ruins.sites.filter(r => r.lit).length; }
  private skyOffer() { return !this.s.sky && this.litCount() >= 3 && this.host.seen('c1_bell_meet'); } // 12/17: 3 ruins (was 5)
  private skyTalk(n: NpcId) {
    if (n === 'bell' && this.skyOffer()) {
      this.s.sky = { st: 1, f: [] }; if (this.s.track.length < 2) this.s.track.push('sky'); this.save();
      this.camp.toast('接下委託：天光之羽', '#ffd27a');
      this.host.say('bell', '這幾天一到黎明，島上就冒出火光……我在路邊撿到一片燒焦的羽毛，好燙。風鈴丘陵、雷石荒原、苔語林應該各有一片，你去找找？天剛亮的時候最好找。');
      return true;
    }
    if (n === 'ola' && this.s.sky?.st === 2) {
      this.s.sky.st = 3; this.save();
      this.host.say('ola', '……這是牠的羽毛。年輕時我在黎明的雲瀑上見過牠一次，像一團會飛的火。拿一道用心做的食譜料理，供在碎空之眼吧，牠會知道的。');
      return true;
    }
    return false;
  }
  private skyLine() {
    const k = this.s.sky; if (!k || k.got) return null;
    const d = this.camp.day, n = dexGotCount();
    const prog = k.st === 1 ? `焦黑羽毛 ${k.f.length}/3（風鈴丘陵、雷石荒原、苔語林）`
      : k.st === 2 ? '把羽毛帶給歐拉' : k.st === 3 ? '做一道食譜料理，供在碎空之眼的遺跡（靠近按 F）'
      : (k.cd ?? 0) > d ? `天光羽暗著，第 ${k.cd} 天才會重新發光` : n < 8 ? `圖鑑締約 ${n}/8 種（歐拉：「牠只理會夠格的契約師。」）`
      : '晴天的黎明 05:00–07:00，帶著天光羽到碎空之眼旁的雲瀑';
    return { id: 'sky', name: '天光之羽', prog, ready: k.st === 2 };
  }
  private recipeDish() { return DISHES.filter(x => x.recipe && x.id !== 'skyporridge').concat(DISHES.filter(x => x.id === 'skyporridge')).find(x => (this.camp.bag.loot[dishId(x.id)] ?? 0) > 0); }
  private skyKey(e: KeyboardEvent) {
    if (e.code !== 'KeyF' || this.skyNear == null || this.battle.active || e.repeat) return;
    const k = this.s.sky!; e.stopImmediatePropagation();
    if (typeof this.skyNear === 'number') {
      k.f.push(this.skyNear); this.camp.toast(`撿起焦黑的羽毛（${k.f.length}/3），還有點燙`, '#ffb070');
      if (k.f.length >= 3) { k.st = 2; this.camp.toast('委託可以回報：天光之羽', '#9ff0a0'); }
    } else {
      const x = this.recipeDish(); if (!x) { this.camp.toast('要供一道食譜料理', '#ffd27a'); return; }
      this.camp.bag.takeLoot(dishId(x.id)); k.st = 4;
      this.camp.toast(`供上了${x.name}。光柱裡落下一根發光的羽毛：得到「天光羽」`, '#ffe7a0');
    }
    this.save();
  }
  private skyUpdate(cam: THREE.Camera) {
    if (!this.skyInit) { this.skyInit = true; this.skyPrompt.className = 'prompt'; document.body.append(this.skyPrompt); this.scene.add(...this.feathers, this.pillar); this.pillar.visible = false; addEventListener('keydown', e => this.skyKey(e), { capture: true }); }
    const k = this.s.sky, p = this.player.p, h = this.camp.hour, dawn = h >= 5 && h < 8, d = this.camp.day;
    this.skyNear = null;
    // feathers on the rim: faint by day, bright at dawn
    this.feathers.forEach((g, i) => {
      const f = FEATHERS[i], on = k?.st === 1 && !k.f.includes(i); g.visible = on; if (!on) return;
      const y = heightAt(f.x, f.z) + 0.75 + Math.sin(this.t * 2 + i) * 0.08;
      g.position.set(f.x, y, f.z); g.lookAt(cam.position.x, y, cam.position.z);
      (g.userData.glow as THREE.MeshBasicMaterial).opacity = dawn ? 0.85 + Math.sin(this.t * 4) * 0.15 : 0.35 + Math.sin(this.t * 3 + i) * 0.15; // embers smoulder by day, blaze at dawn
      g.userData.tick(this.t, dawn);
      if (Math.hypot(p.x - f.x, p.z - f.z) < 2.2) this.skyNear = i;
    });
    const eye = this.ruins.sites.find(r => r.name === '碎空之眼');
    if (k?.st === 3 && eye && Math.hypot(p.x - eye.x, p.z - eye.z) < 5) this.skyNear = 'altar';
    // the cloud falls: a sunny dawn, the plume glowing, 10+ species contracted → it comes down in a pillar of light
    const fx = FALLS.x, fz = FALLS.z, nearFalls = Math.hypot(p.x - fx, p.z - fz) < 14;
    const has = this.battle.party.some(m => m.sp === 'seraph');
    if (k && k.st === 4 && !k.got && !has && !this.seraph && !this.battle.active && nearFalls && h >= 5 && h < 7 && weather.now === 'sun' && d >= (k.cd ?? 0) && dexGotCount() >= 8) {
      const sp = SPECIES.find(s => s.id === 'seraph')!, lv = zoneAt(fx, fz).lv[1] + 1;
      this.seraph = this.battle.wild.spawnAt(sp, lv, fx, fz, { guard: 'seraph', anchor: { x: fx, z: fz, r: 4 }, apt: 1.04 + Math.random() * 0.07 });
      this.seraphFought = false; this.pillar.visible = true; (this.pillar.material as THREE.MeshBasicMaterial).opacity = 0.8;
      this.camp.toast('天光羽發出光來，雲瀑上落下一道光柱……焰翼天使降下來了！', '#ffd890');
    }
    const w = this.seraph;
    if (w) {
      const pm = this.pillar.material as THREE.MeshBasicMaterial; pm.opacity = Math.max(0.15, pm.opacity - 0.004);
      this.pillar.position.set(fx, heightAt(fx, fz) + 20, fz);
      if (w.battle) this.seraphFought = true;
      const gone = !this.battle.wild.list.includes(w), left = !gone && !w.battle && (this.seraphFought || h >= 8);
      if (gone || left) {
        if (left) { this.battle.wild.release(w); w.c.dispose(); }
        this.seraph = null; this.pillar.visible = false;
        if (this.battle.party.some(m => m.sp === 'seraph')) { k!.got = true; this.s.track = this.s.track.filter(o => o !== 'sky'); this.camp.toast('焰翼天使和你締約了！', '#ffe7a0'); }
        else if (gone || this.seraphFought) { k!.cd = d + 2; this.camp.toast('焰翼天使飛回雲端，天光羽暗了下來', '#ffb070'); }
        this.save();
      }
    }
    if (this.skyNear != null && !this.battle.active) {
      const at = typeof this.skyNear === 'number' ? FEATHERS[this.skyNear] : eye!;
      const v = new THREE.Vector3(at.x, heightAt(at.x, at.z) + 1.4, at.z).project(cam);
      this.skyPrompt.style.display = ''; this.skyPrompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      const x = this.recipeDish();
      this.skyPrompt.innerHTML = typeof this.skyNear === 'number' ? '<b>焦黑的羽毛</b><br><kbd>F</kbd> 撿起來' : `<b>碎空之眼</b><br>${x ? `<kbd>F</kbd> 供上${x.name}` : '要一道食譜料理'}`;
    } else this.skyPrompt.style.display = 'none';
  }

  // ---------------------------------------------------------------- rating
  /** After the epilogue: five stars, a grade stamp, stardust saved for chapter 2, then free mode. */
  rating() {
    if (this.s.rated) return;
    const st = this.camp.stats as { brokenNights?: number }, clearDay = this.camp.day;
    const rows: [string, string, boolean][] = [
      ['準時', `第 ${clearDay} 天打完首領（第 6 天以內）`, clearDay <= 6],
      ['守夜', `闖營的夜晚 ${st.brokenNights ?? 0} 晚（不超過 1 晚）`, (st.brokenNights ?? 0) <= 1],
      ['委託', `完成 ${this.doneCount} 個（5 個以上）`, this.doneCount >= 5],
      ['契獸', `締約過 ${this.s.species.length} 種（6 種以上）`, this.s.species.length >= 6],
      ['巢主', `打倒或締約 ${this.s.lords} 位（3 位以上）`, this.s.lords >= 3],
    ];
    const n = rows.filter(r => r[2]).length, grade = n >= 5 ? 'S' : n === 4 ? 'A' : n === 3 ? 'B' : 'C', dust = n * 10 + (n === 5 ? 10 : 0);
    try { localStorage.setItem('bf.stardust', String(dust)); localStorage.setItem('bf.ch1rating', JSON.stringify({ stars: n, grade, dust })); } catch { /* ignore */ }
    this.s.rated = true; this.save(); music.sting('rating', n);
    const el = document.createElement('div'); el.className = 'rating';
    el.innerHTML = `<div class="rate"><div class="t">第 1 章 · 始源島</div><div class="sub">森冠巨龜醒過來了</div>
      <div class="stars">${rows.map((r, i) => `<span class="${r[2] ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.25}s">★</span>`).join('')}</div>
      <div class="grade" style="color:${GRADE_COL[grade]}">${grade}</div>
      <table>${rows.map(r => `<tr><td>${r[2] ? '★' : '☆'} ${r[0]}</td><td>${r[1]}</td></tr>`).join('')}
      <tr><td>星屑</td><td>${dust}（第 2 章可用）</td></tr></table>
      <div class="charms">${icon('star', 32)}${this.s.charms.stone || this.battle.party.some(m => m.rare === 'stone') ? icon('stone', 32) : ''}${this.s.heartMade ? icon('heart', 32) : ''}</div>
      <button>繼續（自由模式）</button></div>`;
    document.body.appendChild(el);
    el.querySelector('button')!.addEventListener('click', () => { el.remove(); this.camp.freeMode = true; this.camp.toast('自由模式：可以繼續探索', '#ffe7a0'); });
  }
}
