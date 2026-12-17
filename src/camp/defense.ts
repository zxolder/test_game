import { applyStun, stunFx } from '../battle/stun';
import { CLS, isCls, type CmdId } from '../world/heroClass';
import { puddleAt, springTrap, inVortex, placeTrap, placeVortex, trapStun, boltSlow } from '../world/heroGear';
import { isFlood } from '../world/weather';
import { HunterMark } from '../battle/statusFx';
import { Warn } from '../battle/telegraph';
import { tipOnce } from './tips';
import { TurtleSprite } from '../creatures/boss/turtleSprite';
import { logAdd, xpCut, type LogXp } from '../core/battleLog';
import { collectStart, collectTake, resultCard, type Row } from '../battle/result';
import { lmOn } from '../world/landmarks';
import { subs, subOk, TEAM, POST_DAY } from './subs';
import { PostCard } from './postCard';
import { bowlHTML } from './feeding';
import { FOG_HUE } from '../creatures/pixelBeast';
import { heightAt } from '../world/height';
import * as THREE from 'three';
import type { Missile, MissileEl } from '../battle/missile';
import { Rng } from '../core/rng';
import { VoxelBuilder, disposeGroup, type VoxelOpts } from '../core/voxel';
import { Creature } from '../creatures/creature';
import { ELEMENT_INFO, SPECIES, WILD_SPECIES, type Element } from '../creatures/species';
import { HERO, perk } from '../world/heroPerks';
import { charmMods } from '../battle/charms';
import { heroHit } from '../world/heroActs';
const WAR = ['slash', 'drain', 'roll', 'counter', 'whirl'];
import { hitEnergy, BASE, KIND, Battle, Member, grantXp, xpNeed, MAX_LV, memberStats, mult, spById, statsOf, xpFor, aptitude, stoneAtk, defCut, turnTo, lvGap } from '../battle/battle';
import { sfx } from '../core/sfx';
import type { Explore, Res } from '../world/explore';
import { elMod, weather } from '../world/weather';
import type { Terrain } from '../world/terrain';
import { addCollider, blocked, dropColliders } from '../world/collision';
import { buildFenceSegment } from './fenceArt';
import { iconURL } from './icons';
import { CAMP } from '../world/zones';
import { inHouse } from '../world/house';


// Night defence v2 (planning line spec 「夜襲防守 v2」, 2026-12-04). Raiders appear 40 m out, anywhere inside the
// fan (±30°, fog ±60°) of the direction announced at dusk, and walk straight at the nearest building, hitting
// whatever blocks them first (a fence or a beast). Six posts, beasts staying at camp only: four melee posts
// (N/E/S/W) that charge any raider within 10 m (the one closest to the fire first, up to 12 m from the post)
// and walk back healing, two high platforms (ranged: +30% range, melee raiders can't reach them). The hero's own
// party follows them around and fights anything within 8 m. Fences go in 8 gaps on the outer ring.

/** a compass direction: angle in degrees, 0 = north (-z), 90 = east (+x) */
interface Dir { name: string; deg: number; spread: number }
const COMPASS = ['北方', '東北方', '東方', '東南方', '南方', '西南方', '西方', '西北方'];
const HALF = ['北半邊', '東半邊', '南半邊', '西半邊'];
const vec = (deg: number): [number, number] => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)];
const angOf = (x: number, z: number) => ((Math.atan2(x - CAMP.x, -(z - CAMP.z)) * 180 / Math.PI) + 360) % 360;
const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const at = (deg: number, r: number) => { const [x, z] = vec(deg); return { x: CAMP.x + x * r, z: CAMP.z + z * r }; };
export { angOf, at, vec };
/** 森冠巨龜's body: about 7 m long, so beasts strike its shell edge, not its centre */
let eyesT: THREE.Texture | undefined;
/** two glowing eyes in the dark (夜間視野) */
function eyesTex() {
  if (eyesT) return eyesT;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32; const g = cv.getContext('2d')!;
  for (const x of [16, 48]) { const r = g.createRadialGradient(x, 16, 0.5, x, 16, 8); r.addColorStop(0, 'rgba(255,236,150,1)'); r.addColorStop(0.35, 'rgba(255,150,40,.95)'); r.addColorStop(0.7, 'rgba(230,60,20,.35)'); r.addColorStop(1, 'rgba(200,30,10,0)'); g.fillStyle = r; g.fillRect(x - 9, 7, 18, 18); }
  eyesT = new THREE.CanvasTexture(cv); eyesT.magFilter = THREE.NearestFilter; return eyesT;
}
let haloT: THREE.Texture | undefined;
/** soft radial glow behind a lit enemy (異色微光) */
function haloTex() {
  if (haloT) return haloT;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!, r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.45, 'rgba(255,220,240,0.45)'); r.addColorStop(1, 'rgba(255,200,230,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return haloT = new THREE.CanvasTexture(cv);
}
const bodyR = (f: { boss?: boolean }) => f.boss ? 2.8 : 0;
const START_R = 40, POST_R = 12, HIGH_R = 12.5, FENCE_R = 14.5, BREAK_R = 6, HIGH_Y = 1.25;
const DETECT = 9.5, /** 燈塔 (AN): +1 m */ det = () => DETECT + (lmOn('light') ? 1 : 0), CHASE = 12, TEAM_R = 8, WALK = 1.25, BEAST_RUN = 3.4;

interface Slot { /** the hero holds it (主戰 all five big cells) */ hero?: boolean; id: string; name: string; kind: 'melee' | 'high'; deg: number; x: number; z: number; y: number; member?: Member; mark: THREE.Mesh; zone?: THREE.Mesh; tgt?: Foe; /** retarget timer */ rt?: number }
/** a straight 6 m fence segment (camp layout spec v1): centre, rotation in degrees (15° steps) */
interface Fence { x: number; z: number; rot: number; hp: number; strong?: boolean; broke?: boolean; g?: THREE.Group }
/** camp layout rules (spec 營地自由擺放 v1, numbers line checked) */
export const LAYOUT = { melee: [8, 16], high: [6, 14], fence: [10, 18], meleeGap: 6, highGap: 10, seg: 6, join: 1, baseSegs: 10, segWood: 1, segStone: 1 } as const;
const dirName = (deg: number) => COMPASS[Math.round(deg / 45) % 8];
/** distance from a point to a fence segment */
export function segDist(f: { x: number; z: number; rot: number }, x: number, z: number) {
  const [ux, uz] = vec(f.rot), h = LAYOUT.seg / 2, t = Math.max(-h, Math.min(h, (x - f.x) * ux + (z - f.z) * uz));
  return Math.hypot(x - (f.x + ux * t), z - (f.z + uz * t));
}
export const segEnds = (f: { x: number; z: number; rot: number }) => { const [ux, uz] = vec(f.rot), h = LAYOUT.seg / 2; return [{ x: f.x - ux * h, z: f.z - uz * h }, { x: f.x + ux * h, z: f.z + uz * h }]; };
interface Foe { /** classes: 獵印 seconds, 水彈 slow, 束水 */ prey?: number; bound?: number; thorn?: number; wslow?: number; /** red ring while winding up (主角 v2) */ warn?: Warn; hmark?: HunterMark; stars?: import('../battle/statusFx').StunStars; /** 獵契者 (主角 v2): goes for the hero, round the posts */ hunter?: boolean; /** 森冠巨龜 second phase (AK) */ p2?: boolean; /** 異色微光: within 6 m of a shiny on a post (ranged +10%) */ lit?: boolean; halo?: THREE.Sprite; /** in some light at night (else only its eyes show) */ seen?: boolean; eyes?: THREE.Sprite; /** which way it steps round a wall */ side?: number; stuck?: number; c: Creature; goal?: { x: number; z: number }; hp: number; max: number; atk: number; def: number; rate: number; range: number; cd: number; bar: HTMLDivElement; hit: number; alive: boolean; boss?: boolean; elite?: boolean; /** energy and skill wind-up (same rules as day), skill statuses */ mana?: number; charge?: number; shield?: number; weak?: number; slow?: number; /** 契約之光 */ stun?: number; stunImm?: number; /** 殘火: seconds left, time to next tick */ burn?: number; burnT?: number }
interface Shot { m: Missile; a: THREE.Vector3; b: () => THREE.Vector3; t: number; hit: () => void }
type Ally = { m?: Member; pos: THREE.Vector3; high: boolean; h: number };
/** a beast's night state: energy, skill wind-up and the day's status effects (seconds) */
type NightM = Member & { nmana?: number; ncharge?: number; ntgt?: Foe; nteam?: boolean; nslow?: number; nweak?: number; nstun?: number };

const markGeo = new THREE.RingGeometry(0.7, 0.95, 32).rotateX(-Math.PI / 2);
const zoneGeo = new THREE.RingGeometry(DETECT - 0.12, DETECT, 96).rotateX(-Math.PI / 2);

export class Defense {
  slots: Slot[] = [];
  /** all three high platforms, up or not (the ones up are also in `slots`) */
  highs: Slot[] = [];
  /** extra platforms built (the 2nd and 3rd, wood 6 + stone 3 each) */
  plat = 0;
  private savedPosts: Record<string, number> = {};
  /** Set by the camp: the watchtower level (platforms allowed, Lv3 earlier raid warning). */
  towerLv?: () => number;
  fences: Fence[] = [];
  /** segments knocked down last night (the thunder wall job puts one back in the morning) */
  lost: Fence[] = [];
  foes: Foe[] = [];
  /** tonight's plan, announced at dusk */
  plan: { dirs: Dir[]; n: number; lv: number; boss: boolean; /** main elements of the wave (told at dusk unless foggy) */ els: Element[]; /** 側襲: from behind, not told at dusk */ flank?: boolean }[] = [];
  wave = -1;
  active = false;
  private waveT = 0;
  /** seconds since the current wave finished arriving: the next wave comes after 45 s even if raiders are still about */
  private waveAge = 0;
  /** dawn is near: waves come quickly so a boss night always reaches its boss */
  rush = false;
  /** tonight has the chapter boss / it has fallen */
  chiefDown = false;
  private bossSpr?: TurtleSprite;
  private bossGlow?: THREE.PointLight;
  /** 戰鬥結算 v1: the boss night's damage dealt / taken per beast */
  private nst = new Map<Member, { dmg: number; taken: number }>();
  private nstOf(m: Member) { let o = this.nst.get(m); if (!o) this.nst.set(m, o = { dmg: 0, taken: 0 }); return o; }
  /** the boss night: raiders that reach the fire hit it instead of stealing; at 0 the night is lost */
  fireMax = 100; fireHp = 100; private fireOut = false;
  private fireBar = Object.assign(document.createElement('div'), { className: 'firebar' });
  onFireOut?: () => void;
  private hitFire(n: number) {
    if (this.fireOut) return;
    if (perk('m_fireguard')) n *= 0.75; // 營火水幕
    this.fireHp = Math.max(0, this.fireHp - n); this.drawFire();
    this.float(new THREE.Vector3(CAMP.x, 0, CAMP.z), 1.2, `-${n}`, '#ffb45a');
    if (this.fireHp <= 30 && this.fireHp + n > 30) this.ui.toast('營火快熄了！把圍在火邊的敵人打掉', '#ff8a5a');
    if (this.fireHp <= 0) { this.fireOut = true; this.onFireOut?.(); }
  }
  private drawFire() {
    this.fireBar.innerHTML = `<b>營火</b><div class="hp"><i style="width:${this.fireHp / this.fireMax * 100}%"></i></div><small>${Math.ceil(this.fireHp)} / ${this.fireMax}</small>`;
  }
  /** set by the camp: lit ground at night (fire radius, tower lamp, glows) */
  seeAt?: (x: number, z: number) => boolean;
  /** tonight's plan has the chapter boss (planned at 16:00, before the night starts) */
  get bossPlanned() { return this.plan.some(w => (w as { chief?: boolean }).chief); }
  get chiefNight() { return this.active && this.plan.some(w => (w as { chief?: boolean }).chief); }
  /** the night being planned/fought (numbers Y: night 1 softer, nights 1–2 common species only) */
  private planDay = 1;
  private queue: { dir: Dir; lv: number; t: number; boss?: boolean; elite?: boolean; els?: Element[]; hunter?: boolean }[] = [];
  /** Set by the camp: drops from a knocked-out raider go into the bag. */
  onDrops?: (sp: import('../creatures/species').Species[], boss: boolean) => string[] | void;
  /** tonight's tally for the 紀錄 (O): knock-outs, drops, XP per beast */
  private tally = { ko: 0, got: new Map<string, number>(), xp: new Map<string, LogXp & { cuts: Set<string> }>() };
  /** Called when the chapter boss falls. */
  onBoss?: () => void;
  /** Called when the chapter boss's wave begins. */
  onChief?: () => void;
  private shots: Shot[] = [];
  private layer = document.createElement('div');
  private prompt = document.createElement('div');
  private sling = 0;
  private near: Slot | null = null;
  foeEls() { return [...new Set(this.plan.flatMap(w => w.els))]; }
  get nearPost() { return this.near; }
  private plates = new Map<string, HTMLDivElement>();
  /** 防守點卡 (指定替補) */
  card = new PostCard({
    posts: () => this.slots.map(s => ({ id: s.id, name: s.name, kind: s.kind, member: s.member, hero: s.hero })),
    setStation: (id, m) => { const s = this.slots.find(o => o.id === id); if (!s) return; s.hero = false; this.assign(s, m); },
    night: () => this.active, foeEls: () => this.foeEls(),
    party: () => this.battle.party, toast: (t, c) => this.ui.toast(t, c),
  });
  /** posts that have no sub listed (dusk line) */
  bare() { return this.slots.filter(s => !s.hero && !subs.count(s.id)).length; }
  postInfo() { return this.slots.map(s => ({ id: s.id, name: s.name, kind: s.kind, member: s.member, hero: s.hero, subs: subs.count(s.id) })); }
  /** the layout mode is open (placement.ts): prompts and G stay quiet */
  placing = false;
  playerHome = true;
  /** Set by the camp: a knocked-out raider leaves a 霧晶 half the time. */
  fogShard?: () => void;
  private fleeing: { f: Foe; t: number }[] = [];
  /** raiders that reached the fire, running back out with the loot: beat them within 8 s to get it back */
  private thieves: { f: Foe; loot: Partial<Record<Res, number>>; t: number }[] = [];
  /** the hero's party: who each one is fighting */
  private teamTgt = new Map<Member, Foe>();
  private time = 0;

  constructor(private scene: THREE.Scene, terrain: Terrain, private battle: Battle, private explore: Explore, private player: { p: THREE.Vector3 },
    private ui: { toast(t: string, c: string): void; banner(t: string, s: string): void; breakIn(name: string): Partial<Record<Res, number>>; recover(loot: Partial<Record<Res, number>>): void; lootTag(loot: Partial<Record<Res, number>>): string; buildings(): { x: number; z: number }[] }) {
    this.layer.className = 'labels'; this.prompt.className = 'prompt';
    document.body.append(this.layer, this.prompt);
    const mark = (kind: 'melee' | 'high', x: number, y: number, z: number) => {
      const m = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(kind === 'high' ? 0x8ac8ff : 0xffb45a).multiplyScalar(1.6), transparent: true, opacity: 0.8, depthWrite: false }));
      m.position.set(x, y + 0.08, z); this.scene.add(m); return m;
    };
    // four melee posts with a lamp post each, two high platforms: default places, or where the player moved them (bf.layout)
    const lay = (() => { try { return JSON.parse(localStorage.getItem('bf.layout') ?? 'null') as { posts?: Record<string, [number, number]>; fences?: Fence[]; plat?: number } | null; } catch { return null; } })();
    for (let i = 0; i < 4; i++) {
      // nudge a post sideways if it would land in (or right against) the house
      let deg = i * 90; while (inHouse(at(deg, POST_R).x, at(deg, POST_R).z, 2.2)) deg -= 5;
      const c = at(deg, POST_R);
      const zone = new THREE.Mesh(zoneGeo, new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.22, depthWrite: false }));
      scene.add(zone);
      this.slots.push({ id: `p${i}`, name: '', kind: 'melee', deg, x: c.x, z: c.z, y: 0, mark: mark('melee', c.x, 0, c.z), zone });
    }
    // high platforms: as many as the watchtower allows (Lv1/2/3 = 1/2/3); the ones not up yet wait in `highs`
    for (const deg0 of [45, 225, 135]) {
      let deg = deg0; while (inHouse(at(deg, HIGH_R).x, at(deg, HIGH_R).z, 2.2)) deg -= 5;
      const h = at(deg, HIGH_R); this.highs.push({ id: `h${deg0}`, name: '', kind: 'high', deg, x: h.x, z: h.z, y: HIGH_Y, mark: mark('high', h.x, HIGH_Y, h.z) });
    }
    for (const sl of [...this.slots, ...this.highs]) { const q = lay?.posts?.[sl.id]; if (q) { sl.x = q[0]; sl.z = q[1]; } terrain.clearings.push({ x: sl.x, z: sl.z, r: 1.8 }); }
    for (const sl of this.slots) this.placePost(sl, sl.x, sl.z);
    for (const sl of this.highs) { sl.mark.visible = false; sl.name = `${dirName(angOf(sl.x, sl.z))}遠程高台`; }
    // platforms built beyond the first (paid); an old save had two free ones, so it keeps the second as built
    const oldDay = (() => { try { return JSON.parse(localStorage.getItem('bf.camp') ?? '{}').day ?? 1; } catch { return 1; } })();
    this.plat = lay?.plat ?? (lay || oldDay >= 3 ? 1 : 0);
    // a fence knocked down is gone (cooking spec 7): old saves' broken stumps are cleared
    for (const f of lay?.fences ?? []) if (!f.broke) this.fences.push({ x: f.x, z: f.z, rot: f.rot, hp: f.hp, strong: f.strong });
    this.lost = (lay as { lost?: Fence[] } | null)?.lost ?? [];
    this.redrawFences();
    // remembered posts from last night (beasts staying at camp only)
    const saved = (() => { try { return JSON.parse(localStorage.getItem('bf.posts') ?? '{}') as Record<string, number>; } catch { return {}; } })();
    this.savedPosts = saved;
    for (const s of this.slots) { const m = battle.party[saved[s.id]]; if (saved[s.id] != null && m?.stay) this.assign(s, m, true); }
    addEventListener('keydown', e => {
      if (e.code === 'KeyG') this.cycle();
      if (e.code === 'KeyZ') this.throwStone();
      if (e.code === 'KeyF' && !e.repeat && this.near && !this.card.open && !this.placing && !document.querySelector('.bldcard, .bpanel, .menu, .dlg')) {
        if ((this.openDay?.() ?? 9) < POST_DAY) this.ui.toast('防守點第 2 天開放', '#ffd27a'); else this.card.show(this.near.id);
      }
    });
  }

  // ------------------------------------------------------------------ dusk: posts and fences
  private savePosts() {
    const o: Record<string, number> = {};
    for (const s of this.slots) if (s.member) o[s.id] = this.battle.party.indexOf(s.member);
    try { localStorage.setItem('bf.posts', JSON.stringify(o)); } catch { /* ignore */ }
  }
  private assign(s: Slot, m: Member | undefined, quiet = false) {
    if (s.member) { s.member.post = undefined; s.member.roam = false; }
    if (m) { for (const o of this.slots) if (o.member === m) { o.member = undefined; } m.post = { x: s.x, y: s.y, z: s.z }; if (!quiet && subs.drop(m.seed)) this.ui.toast(`${m.c.name} 改當${s.name}的站點，已從替補名單移除`, '#ffe7a0'); }
    s.member = m; s.tgt = undefined;
    if (!quiet) this.savePosts();
  }
  private cycle() {
    const s = this.near; if (!s || this.battle.active || this.placing) return;
    if ((this.openDay?.() ?? 9) < POST_DAY) return this.ui.toast('防守點第 2 天開放', '#ffd27a');
    // next beast staying at camp that is not already guarding another post (wraps to "empty")
    const party = this.battle.party, i = s.member ? party.indexOf(s.member) : -1;
    const ok = (m: Member) => m.stay && !m.away && !this.slots.some(o => o !== s && o.member === m);
    // 主戰 all five big cells: after the beasts, the hero can take a melee post (then empty again)
    if (s.hero) { s.hero = false; this.ui.toast(`${s.name}空出來了`, '#c8c8c8'); return; }
    // a 遠程高台 only takes ranged beasts (a melee one up there can't reach anything)
    const fits = (m: Member) => ok(m) && (s.kind !== 'high' || BASE[m.sp].range > 2);
    if (s.kind === 'high' && !party.some(fits) && !s.member) {
      const any = [...new Set(party.filter(m => BASE[m.sp].range > 2).map(m => m.c.name))];
      return this.ui.toast(`沒有留守的遠程契獸${any.length ? `：${any.join('、')}要設成留守` : ''}`, '#ffd27a');
    }
    const next = party.slice(i + 1).find(fits);
    if (!next && s.kind === 'melee' && WAR.every(perk)) {
      this.assign(s, undefined); for (const o of this.slots) o.hero = false; s.hero = true;
      return this.ui.toast(`主角守${s.name}：站在點上，2 公尺內有敵人就自動揮劍`, '#ffb070');
    }
    this.assign(s, next);
    if (next) {
      const ranged = BASE[next.sp].range > 2;
      const fit = s.kind === 'high' ? (ranged ? '遠程站高台，射程 +30%' : '近戰站在高台上打不到下面的敵人') : (ranged ? '遠程守近戰點會被近身圍攻' : '近戰：10 公尺內有敵人就衝過去打');
      this.ui.toast(`${next.c.name} 守${s.name}：${fit}`, ranged === (s.kind === 'high') ? '#bfe6ff' : '#ffd27a');
    } else if (!party.some(m => m.stay)) this.ui.toast('防守點只能放留守的契獸', '#ffd27a');
    else this.ui.toast(`${s.name}空出來了`, '#c8c8c8');
  }
  /** Set by the camp: the current day (posts and fences open on day 3). */
  openDay?: () => number;
  /** Set by the chapter: the boss's health multiplier (day 8: +15% per unlit ruin). */
  bossMul?: () => number;
  /** Set by the chapter: a beast went down at night (defence post or the hero's party). */
  onBeastDown?: (m: Member) => void;
  /** Set by the camp: extra raiders per wave (days 6–7, 島心衰退). */
  extra?: (day: number) => number;
  /** Set by the camp: spend one 紋石 if there is one. */
  useFineStone?: () => boolean;
  /** Set by the camp: the wall's level (fence budget +2 at Lv2 and Lv3) and every building plot (posts and fences keep off them). */
  wallLv?: () => number;
  plots?: () => { x: number; z: number; name?: string }[];
  /** fence segments allowed: 6 without the 圍牆工坊, 10 at Lv1, +2 at Lv2, +2 more at Lv3 */
  segBudget() { const w = this.wallBuilt?.() ?? this.wallLv?.() ?? 0; return w < 1 ? 6 : LAYOUT.baseSegs + (w >= 2 ? 2 : 0) + (w >= 3 ? 2 : 0); }
  /** Set by the camp: the wall workshop's level even while damaged (the segment budget doesn't drop on a break-in). */
  wallBuilt?: () => number;
  /** an old save with more segments than allowed (no 圍牆工坊: 6): the extra ones are put away and their wood comes back */
  trimFences() {
    let back = 0;
    while (this.fences.length > this.segBudget()) { const f = this.fences[this.fences.length - 1]; if (this.removeFence(f)) back += LAYOUT.segWood; }
    return back;
  }
  /** each fence's durability: 150, ×1.25 at 圍牆工坊 Lv2, ×1.5 at Lv3 */
  get fenceMax() { const w = this.wallLv?.() ?? 0; return w >= 3 ? 225 : w >= 2 ? 188 : 150; }
  /** the wall workshop changed level: fences keep their share of durability */
  rescaleFences(oldMax: number) {
    if (oldMax === this.fenceMax) return;
    for (const f of this.fences) if (!f.broke) f.hp = Math.round(f.hp * this.fenceMax / oldMax);
    this.redrawFences(); this.saveLayout();
  }
  /** platforms the watchtower allows (0–3) and how many stand now */
  platAllowed() { return Math.max(0, Math.min(3, this.towerLv?.() ?? 0)); }
  platUp() { return Math.min(this.platAllowed(), this.platAllowed() ? 1 + this.plat : 0); }
  /** the next platform can be built now (the tower allows more than stand) */
  get platBuildable() { return this.platUp() < this.platAllowed(); }
  static readonly PLAT_COST = { wood: 6, stone: 3 } as const;
  buildPlatform(): string {
    if (!this.platBuildable) return this.platAllowed() >= 3 ? '高台已經 3 座了' : `瞭望塔 Lv${this.platAllowed() + 1} 才能再蓋高台`;
    const c = Defense.PLAT_COST;
    if (this.explore.inv.wood < c.wood || this.explore.inv.stone < c.stone) return `要木材 ${c.wood}、石材 ${c.stone}`;
    this.explore.spend('wood', c.wood); this.explore.spend('stone', c.stone); this.plat++; this.syncHigh(); this.saveLayout();
    return '';
  }
  /** put up / take down platforms to match the watchtower: the ones beyond the count are put away (their beast steps off) */
  syncHigh() {
    const n = this.platUp();
    this.highs.forEach((sl, i) => {
      const up = this.slots.includes(sl);
      if (i < n && !up) {
        this.slots.push(sl); this.placePost(sl, sl.x, sl.z);
        const m = this.battle.party[this.savedPosts[sl.id]]; if (this.savedPosts[sl.id] != null && m?.stay && !this.slots.some(o => o.member === m)) this.assign(sl, m, true);
      } else if (i >= n && up) {
        if (sl.member) { sl.member.post = undefined; sl.member.roam = false; sl.member = undefined; }
        this.slots.splice(this.slots.indexOf(sl), 1); sl.mark.visible = false;
        const g = this.postG.get(sl.id); if (g) { disposeGroup(g.g); g.light?.removeFromParent(); this.postG.delete(sl.id); }
        dropColliders(`td-${sl.id}`);
      }
    });
  }
  saveLayout() {
    const posts: Record<string, [number, number]> = {}; for (const sl of [...this.slots.filter(o => o.kind === 'melee'), ...this.highs]) posts[sl.id] = [+sl.x.toFixed(2), +sl.z.toFixed(2)];
    const fences = this.fences.map(f => ({ x: +f.x.toFixed(2), z: +f.z.toFixed(2), rot: f.rot, hp: Math.round(f.hp), strong: f.strong, broke: f.broke }));
    try { localStorage.setItem('bf.layout', JSON.stringify({ posts, fences, plat: this.plat, lost: this.lost.map(f => ({ x: +f.x.toFixed(2), z: +f.z.toFixed(2), rot: f.rot, strong: f.strong })) })); } catch { /* ignore */ }
  }
  private postG = new Map<string, { g: THREE.Group; light?: THREE.PointLight }>();
  /** (re)build a post where it stands: a lamp for melee posts, a stone platform for high ones */
  placePost(sl: Slot, x: number, z: number) {
    sl.x = x; sl.z = z; sl.deg = angOf(x, z); sl.name = `${dirName(sl.deg)}${sl.kind === 'melee' ? '近戰點' : '遠程高台'}`;
    const old = this.postG.get(sl.id); if (old) { disposeGroup(old.g); old.light?.removeFromParent(); }
    const vb = new VoxelBuilder(new Rng(21)); let light: THREE.PointLight | undefined;
    if (sl.kind === 'melee') {
      const lp = at(sl.deg + 7, Math.hypot(x - CAMP.x, z - CAMP.z) + 1.2);
      vb.add(lp.x, 1.0, lp.z, 0.14, 0x5a3a22, { sy: 2 }); vb.add(lp.x, 2.1, lp.z, 0.3, 0xffc070, { glow: 2.4 });
      light = new THREE.PointLight(0xffb060, 5, 9, 1.5); light.position.set(lp.x, 2.3, lp.z); this.scene.add(light);
      sl.zone?.position.set(x, 0.06, z);
    } else {
      // 遠程高台 (art 12/14): a low archers' deck, not a tower — stone footing, plank top with a blue trim,
      // a stake rail on the outer edge, a blue banner with a white arrow, a blue lamp (melee posts have orange ones),
      // a barrel of blue-fletched arrows and steps on the camp side. a = outward from the camp, b = sideways.
      const d = Math.hypot(x - CAMP.x, z - CAMP.z) || 1, ux = (x - CAMP.x) / d, uz = (z - CAMP.z) / d;
      const box = (a: number, b: number, y: number, s: number, c: number, o?: VoxelOpts) => vb.add(x + ux * a - uz * b, y, z + uz * a + ux * b, s, c, o);
      const FY = 0.85; // footing top; planks from here to HIGH_Y
      for (let i = 0; i < 9; i++) {
        const ox = (i % 3 - 1) * 0.7, oz = (Math.floor(i / 3) - 1) * 0.7;
        vb.add(x + ox, FY / 2, z + oz, 0.72, [0x6e6b66, 0x7b7872, 0x625f5a][i % 3], { sy: FY, jitter: 0.18 });
      }
      for (let i = 0; i < 5; i++) vb.add(x - 0.88 + i * 0.44, (FY + HIGH_Y) / 2, z, 0.43, i % 2 ? 0x8a5c34 : 0x7a4e2c, { sy: HIGH_Y - FY, sz: 2.16, jitter: 0.1 });
      for (const sgn of [-1, 1]) { // blue painted trim round the deck edge
        vb.add(x + sgn * 1.1, HIGH_Y - 0.1, z, 0.06, 0x2f6cb8, { sy: 0.12, sz: 2.26 });
        vb.add(x, HIGH_Y - 0.1, z + sgn * 1.1, 0.06, 0x2f6cb8, { sx: 2.26, sy: 0.12 });
      }
      for (const b of [-0.85, -0.3, 0.3, 0.85]) { // stake rail on the outer edge (low: they shoot over it)
        box(0.95, b, HIGH_Y + 0.28, 0.13, 0x6a4428, { sy: 0.56 }); box(0.95, b, HIGH_Y + 0.6, 0.09, 0x9a7048, { sy: 0.1 });
      }
      for (let b = -0.85; b <= 0.86; b += 0.17) box(0.95, b, HIGH_Y + 0.48, 0.1, 0x7a5232, { sy: 0.07 });
      // banner pole at the outer-left corner, flag hanging sideways: blue cloth, white arrow pointing up
      box(0.85, -0.9, HIGH_Y + 1.15, 0.1, 0x5a3a22, { sy: 2.3 }); box(0.85, -0.9, HIGH_Y + 2.34, 0.14, 0xffd27a);
      const FLAG = ['bbbbb', 'bbwbb', 'bwwwb', 'bbwbb', 'bbwbb', 'bbwbb', 'bwbwb', 'bbbbb', 'b.b.b'];
      FLAG.forEach((row, r) => [...row].forEach((ch, k) => {
        if (ch !== '.') box(0.85, -0.78 + k * 0.13, HIGH_Y + 2.12 - r * 0.13, 0.13, ch === 'w' ? 0xf4f0e6 : (k + r) % 2 ? 0x3a7ccc : 0x346fbc, { jitter: 0.04 });
      }));
      // blue lamp at the outer-right corner
      box(0.85, 0.9, HIGH_Y + 0.55, 0.1, 0x5a3a22, { sy: 1.1 }); box(0.85, 0.9, HIGH_Y + 1.18, 0.22, 0x8ac8ff, { glow: 2.2 });
      light = new THREE.PointLight(0x8ac8ff, 3.5, 7, 1.5); light.position.set(x + ux * 0.85 - uz * 0.9, HIGH_Y + 1.3, z + uz * 0.85 + ux * 0.9); this.scene.add(light);
      // camp side: two wooden steps and a barrel of arrows
      box(-1.35, 0, 0.3, 0.5, 0x7a4e2c, { sy: 0.6, jitter: 0.1 }); box(-1.75, 0, 0.15, 0.45, 0x6a4428, { sy: 0.3, jitter: 0.1 });
      box(-1.3, 0.85, 0.28, 0.42, 0x7a5232, { sy: 0.56 }); box(-1.3, 0.85, 0.2, 0.44, 0x3a3230, { sy: 0.06 }); box(-1.3, 0.85, 0.44, 0.44, 0x3a3230, { sy: 0.06 });
      for (const [da, db, h] of [[-0.08, -0.08, 0.5], [0.08, 0, 0.42], [-0.04, 0.1, 0.46], [0.1, 0.12, 0.38]]) {
        box(-1.3 + da, 0.85 + db, 0.56 + h / 2, 0.035, 0xd8c4a0, { sy: h }); box(-1.3 + da, 0.85 + db, 0.56 + h - 0.04, 0.08, 0x8ac8ff, { sy: 0.1, sx: 0.04 });
      }
      dropColliders(`td-${sl.id}`); addCollider(`td-${sl.id}`, x - 1.05, x + 1.05, z - 1.05, z + 1.05);
    }
    this.postG.set(sl.id, { g: vb.build(this.scene, { cast: false }), light });
    sl.mark.position.set(x, sl.y + 0.08, z);
    if (sl.member) sl.member.post = { x, y: sl.y, z };
  }
  /** why a post can't stand at x,z ('' = it can) */
  postWhy(sl: Slot, x: number, z: number) {
    const r = Math.hypot(x - CAMP.x, z - CAMP.z), [lo, hi] = sl.kind === 'melee' ? LAYOUT.melee : LAYOUT.high;
    if (r < lo) return `太靠近營火（${lo}–${hi} 公尺）`;
    if (r > hi) return `離營火太遠（${lo}–${hi} 公尺）`;
    if (inHouse(x, z, 1.6)) return '壓到房子';
    { const b = (this.plots?.() ?? []).find(b => Math.hypot(b.x - x, b.z - z) < 2.8); if (b) return `壓到${b.name ?? '建築'}`; }
    if (this.fences.some(f => segDist(f, x, z) < 1.4)) return '跟柵欄重疊';
    for (const o of this.slots) {
      if (o === sl) continue; const d = Math.hypot(o.x - x, o.z - z);
      if (o.kind === sl.kind && d < (sl.kind === 'melee' ? LAYOUT.meleeGap : LAYOUT.highGap)) return `點距不夠（${sl.kind === 'melee' ? '近戰點' : '高台'}之間要 ${sl.kind === 'melee' ? LAYOUT.meleeGap : LAYOUT.highGap} 公尺）`;
      if (d < 2.6) return '跟其他防守點重疊';
    }
    return '';
  }
  movePost(sl: Slot, x: number, z: number) { this.placePost(sl, x, z); this.saveLayout(); }
  /** a segment whose end is within 1 m of another's end slides over to join it */
  snapFence(x: number, z: number, rot: number) {
    const ends = segEnds({ x, z, rot }); let best: { dx: number; dz: number } | null = null, bd: number = LAYOUT.join;
    for (const f of this.fences) for (const e of segEnds(f)) for (const m of ends) { const d = Math.hypot(e.x - m.x, e.z - m.z); if (d > 0.01 && d < bd) { bd = d; best = { dx: e.x - m.x, dz: e.z - m.z }; } }
    return best ? { x: x + best.dx, z: z + best.dz } : { x, z };
  }
  fenceWhy(x: number, z: number, rot: number) {
    const r = Math.hypot(x - CAMP.x, z - CAMP.z), [lo, hi] = LAYOUT.fence;
    if (r < lo) return `太靠近營火（中心 ${lo}–${hi} 公尺）`;
    if (r > hi) return `離營火太遠（中心 ${lo}–${hi} 公尺）`;
    if (this.fences.length >= this.segBudget()) return `段數用完了（${this.segBudget()} 段）`;
    if (this.explore.inv.wood < LAYOUT.segWood || this.explore.inv.stone < LAYOUT.segStone) return `材料不夠（每段 木材 ${LAYOUT.segWood}、石材 ${LAYOUT.segStone}）`;
    const seg = { x, z, rot }, pts = Array.from({ length: 13 }, (_, i) => { const [ux, uz] = vec(rot), t = (i / 12 - 0.5) * LAYOUT.seg; return { x: x + ux * t, z: z + uz * t }; });
    if (pts.some(q => inHouse(q.x, q.z, 0.6))) return '壓到房子';
    { const b = (this.plots?.() ?? []).find(b => pts.some(q => Math.hypot(b.x - q.x, b.z - q.z) < 2.2)); if (b) return `壓到${b.name ?? '建築'}`; }
    if (this.slots.some(o => segDist(seg, o.x, o.z) < 1.4)) return '跟防守點重疊';
    // overlapping another segment (touching at the ends is how they join)
    for (const f of this.fences) { if (Math.hypot(f.x - x, f.z - z) < 0.5) return '跟柵欄重疊'; if (pts.slice(2, -2).some(q => segDist(f, q.x, q.z) < 0.35)) return '跟柵欄重疊'; }
    return '';
  }
  addFence(x: number, z: number, rot: number) {
    this.explore.spend('wood', LAYOUT.segWood); this.explore.spend('stone', LAYOUT.segStone);
    const strong = this.useFineStone?.() ?? false;
    const f: Fence = { x, z, rot, hp: this.fenceMax * (strong ? 2 : 1), strong };
    this.fences.push(f); this.redrawFences(); this.saveLayout();
    return strong;
  }
  /** take a standing segment down by day: everything back (broken ones are already gone) */
  removeFence(f: Fence) {
    if (f.g) disposeGroup(f.g); this.fences.splice(this.fences.indexOf(f), 1);
    this.explore.give('wood', LAYOUT.segWood); this.explore.give('stone', LAYOUT.segStone);
    this.redrawFences();
    this.saveLayout(); return true;
  }
  /** a straight 6 m fence (art: fenceArt.ts): whole, damaged under half, broken stumps until mended; joined ends share a post */
  private buildFenceMesh(f: Fence) {
    if (f.g) disposeGroup(f.g);
    const [a, b] = segEnds(f), near = (q: { x: number; z: number }) => this.fences.some(o => o !== f && segEnds(o).some(e => Math.hypot(e.x - q.x, e.z - q.z) < LAYOUT.join));
    const max = this.fenceMax * (f.strong ? 2 : 1);
    f.g = buildFenceSegment(this.scene, a, b, { state: f.broke ? 'broken' : f.hp < max * 0.5 ? 'damaged' : 'ok', strong: f.strong, joinA: near(a), joinB: near(b), y: heightAt(f.x, f.z), seed: Math.round(f.x * 7 + f.z * 13) });
    (f as { look?: string }).look = f.broke ? 'broken' : f.hp < max * 0.5 ? 'damaged' : 'ok';
  }
  redrawFences() { for (const f of this.fences) this.buildFenceMesh(f); }
  /** the standing segment a raider walking from (x,z) to (nx,nz) runs into (radius ~0.6 m) */
  private fenceBlock(x: number, z: number, nx: number, nz: number, r: number) {
    for (const f of this.fences) { if (f.hp <= 0) continue; const dn = segDist(f, nx, nz); if (dn < r + 0.12 && dn < segDist(f, x, z)) return f; }
    return undefined;
  }

  // ------------------------------------------------------------------ night
  /** Pick tonight's directions so the player can prepare. */
  planShort = '';
  planNight(day: number, wallLv: number, bossNight = false) {
    this.planDay = day;
    // more waves as the days pass; from the second wave on, two directions can come at once
    const rng = new Rng(day * 131 + 7), waves = Math.min(5, 3 + (day >= 2 ? 1 : 0) + (day >= 5 ? 1 : 0)), /* nights 1–5: 3/4/4/4/5 */ fog = weather.now === 'fog';
    const pickDir = (not?: Dir): Dir => {
      if (fog) { const i = rng.pick([0, 1, 2, 3].filter(k => !not || HALF[k] !== not.name)); return { name: HALF[i], deg: i * 90, spread: 60 }; }
      const i = rng.pick([0, 1, 2, 3, 4, 5, 6, 7].filter(k => !not || angDiff(k * 45, not.deg) > 50)); return { name: COMPASS[i], deg: i * 45, spread: 30 };
    };
    this.plan = [];
    for (let i = 0; i < waves; i++) {
      const two = i > 0 && (day >= 2 || i === waves - 1) && rng.next() < 0.6;
      const a = pickDir(), b = pickDir(a), last = i === waves - 1;
      // numbers spec v2: from night 3 every wave +1, the last one +1 more (levels unchanged)
      const n = Math.max(1, 2 + Math.floor(day / 2) + (last ? 1 : 0)) + (day >= 3 ? 1 + (last ? 1 : 0) : 0) + (this.extra?.(day) ?? 0);
      const pool = [...new Set(WILD_SPECIES.filter(s => (s.rarity ?? 0) < (day <= 2 ? 1 : 2)).map(s => s.element))], e1 = rng.pick(pool), e2 = rng.next() < 0.5 ? rng.pick(pool.filter(e => e !== e1)) : undefined;
      this.plan.push({ dirs: two ? [a, b] : [a], n, lv: day === 1 ? (i >= 2 ? 2 : 1) : Math.min(7, day + 1) + (i >= 2 ? 1 : 0), boss: last, els: e2 ? [e1, e2] : [e1] });
    }
    // 側襲 (layout spec v1): from night 3 one wave (never the last) comes from the opposite side of the main attack ±30°,
    // half a normal wave (rounded up); the dusk forecast only says it may happen
    const main = (() => { const cnt = new Map<number, number>(); for (const w of this.plan) for (const d of w.dirs) cnt.set(d.deg, (cnt.get(d.deg) ?? 0) + 1); let best = this.plan[0].dirs[0]; for (const w of this.plan) for (const d of w.dirs) if ((cnt.get(d.deg) ?? 0) > (cnt.get(best.deg) ?? 0)) best = d; return best; })();
    if (day >= 3 && waves >= 2) {
      const k = rng.int(0, waves - 2), w = this.plan[k], deg = (main.deg + 180 + (rng.next() * 2 - 1) * 30 + 360) % 360;
      w.dirs = [{ name: fog ? HALF[Math.round(deg / 90) % 4] : dirName(deg), deg, spread: fog ? 60 : 15 }]; w.n = Math.ceil(w.n / 2); w.flank = true;
    }
    if (bossNight) { const last = this.plan[this.plan.length - 1]; last.dirs = [0, 1, 2, 3].map(k => ({ name: COMPASS[k * 2], deg: k * 90, spread: 40 })); last.n += 2; (last as { chief?: boolean }).chief = true; }
    // dusk forecast: directions and each wave's main elements (thick fog hides the elements and blurs the direction)
    const chip = (e: Element) => `<b class="elc" style="--c:${ELEMENT_INFO[e].color}">${ELEMENT_INFO[e].name}</b>`;
    const waveTxt = this.plan.map((w, i) => `${i + 1}.${(w as { chief?: boolean }).chief ? '四面' : w.flank ? '？' : w.dirs.map(d => d.name).join('+')}${fog || w.flank ? '' : ' ' + w.els.map(chip).join('')}`).join(' ');
    const flank = this.plan.some(w => w.flank);
    // 介面文字精簡: the clock line only says waves and main direction; the full forecast lives on the 防守配置 tab
    this.planShort = `${bossNight ? '首領夜・' : ''}${waves} 波・${fog ? '大概' : ''}${main.name}`;
    return `${bossNight ? '首領夜！森冠巨龜會出現，' : ''}主攻：${main.name}${flank ? '，可能有側襲' : ''}。${waves} 波：${waveTxt}${fog ? '（濃霧：只看得出大概哪半邊，也看不清屬性）' : ''}`;
  }
  /** Which way tonight's sub-boss comes (the watchtower beast spots it). */
  bossRoute() { const w = this.plan.find(o => o.boss); return w ? w.dirs.map(d => d.name).join('和') : ''; }
  /** A thunder beast on the wall puts back, free and on the same spot, one segment knocked down last night. */
  repairOne() {
    const lost = this.lost; this.lost = [];
    const f = lost.find(o => this.fences.length < this.segBudget() && !this.fences.some(g => Math.hypot(g.x - o.x, g.z - o.z) < 0.5));
    if (!f) { this.saveLayout(); return ''; }
    this.fences.push({ x: f.x, z: f.z, rot: f.rot, hp: this.fenceMax * (f.strong ? 2 : 1), strong: f.strong }); this.redrawFences(); this.saveLayout();
    return `${dirName(angOf(f.x, f.z))}的柵欄`;
  }
  /** morning: last night's lost segments are only remembered for the thunder job */
  forgetLost() { if (this.lost.length) { this.lost = []; this.saveLayout(); } }
  /** A released beast leaves its night post. */
  forget(m: Member) { for (const sl of this.slots) if (sl.member === m) sl.member = undefined; m.post = undefined; m.roam = false; this.savePosts(); }
  start() {
    subs.used.clear(); this.active = true; this.wave = -1; this.waveT = 2; this.waveAge = 0; this.rush = false; this.chiefDown = false; this.nst.clear();
    this.fireHp = this.fireMax; this.fireOut = false;
    // charms: an opening shield (roll) and a fresh 苔丘之印 budget for the night
    for (const m of this.battle.party) { const cm = charmMods(m); if (cm.shield) m.shield = Math.max(m.shield ?? 0, memberStats(m).max * cm.shield); (m as Member & { regenUsed?: number }).regenUsed = 0; const nm = m as NightM; nm.nmana = cm.manaStart; nm.ncharge = 0; nm.nslow = nm.nweak = nm.nstun = 0; }
    if (this.chiefNight) { this.drawFire(); document.body.appendChild(this.fireBar); collectStart('night'); } else this.fireBar.remove();
  }
  get left() { return this.foes.filter(f => f.alive).length + this.queue.length; }
  get done() { return this.active && this.wave >= this.plan.length - 1 && this.left === 0; }

  /** Dawn: clear whatever is left, broken fences stay broken. */
  morning() {
    const t = this.tally;
    // 戰鬥結算 v1: the boss night ends with the settlement card, held or lost
    if (this.chiefNight) {
      const got = collectTake('night'), frac = (m: Member) => m.lv >= MAX_LV ? 1 : m.xp / xpNeed(m.lv, m);
      const rows: Row[] = this.battle.party.filter(m => this.nst.has(m) || t.xp.has(String(m.seed))).map(m => {
        const x = t.xp.get(String(m.seed)), to = frac(m), up = !!x?.up;
        return { sp: m.sp, name: m.nick ?? m.c.name, xp: x?.xp ?? 0, from: up ? 0 : Math.max(0, to - (x?.xp ?? 0) / xpNeed(m.lv, m)), to, lv0: x?.lv ?? m.lv, lv1: m.lv, dmg: this.nst.get(m)?.dmg ?? 0 };
      });
      const lost = !this.chiefDown;
      setTimeout(() => resultCard({ title: lost ? '營火被撲滅' : '首領夜守住', sub: `第 ${this.planDay} 晚・首領夜`, bad: lost, loot: got, rows }), 1200);
    }
    if (t.ko || t.xp.size) logAdd({ title: `夜襲：擊退 ${t.ko} 隻`, got: [...t.got].map(([k, n]) => `${k} +${n}`), xp: [...t.xp.values()].map(({ cuts, ...x }) => ({ ...x, note: [...cuts].join('、') || undefined })), note: '夜裡擊退敵人時，經驗給出手的防守點契獸；主角帶著的隊伍則全隊都有' });
    this.tally = { ko: 0, got: new Map(), xp: new Map() };
    this.unbowed = false; this.rush = false; this.fireBar.remove();
    for (const f of this.foes) this.removeFoe(f);
    this.foes = []; this.thieves = []; this.queue = []; this.active = false; this.wave = -1;
    this.teamTgt.clear(); for (const m of this.battle.party) { m.roam = false; m.rest = false; m.joined = false; } for (const s of this.slots) s.tgt = undefined;
    this.runs.clear(); this.vacant = []; this.swapAt.clear(); this.spot.clear(); subs.used.clear();
  }

  private spawn(dir: Dir, lv: number, boss = false, els?: Element[], elite = false, hunter = false) {
    let hmark: HunterMark | undefined;
    this.cameOut.add(dir.deg);
    const all = WILD_SPECIES.filter(s => (s.rarity ?? 0) < (this.planDay <= 2 ? 1 : 2)), fit = all.filter(s => els?.includes(s.element)), pool = fit.length ? fit : all, sp = boss ? SPECIES.find(s => s.id === 'mossshell')! : pool[Math.floor(Math.random() * pool.length)];
    const c = new Creature(sp, { level: lv, seed: boss ? 4242 : Math.floor(Math.random() * 1e6), fog: boss ? 0 : FOG_HUE[1] });
    if (boss) {
      // the chapter boss: much bigger, a red glow under it so it stands out from the fogged raiders
      // 12/16 art final: its own 360-grid pixel sprite (corrupt look; purified when it falls), no scaling
      (c as { name: string }).name = '首領 森冠巨龜'; this.bossSpr = new TurtleSprite(c.root, true); c.useSprite(this.bossSpr, TurtleSprite.HEIGHT);
      const glow = new THREE.PointLight(0xb070ff, 5, 9, 1.6); glow.position.set(0, 3, 0); c.root.add(glow); this.bossGlow = glow;
      this.ui.toast('森冠巨龜出現了！', '#ff8a5a');
    } else if (elite) { c.root.scale.multiplyScalar(1.35); (c as { name: string }).name = `頭目 ${c.name}`; }
    else if (hunter) { tipOnce('hunter'); (c as { name: string }).name = `獵契者 ${c.name}`; hmark = new HunterMark(); c.root.add(hmark.obj); hmark.obj.position.y = c.height + 0.35; hmark.footY = -(c.height + 0.35); }
    const q = at(dir.deg + (boss ? 0 : (Math.random() * 2 - 1) * dir.spread), START_R); c.root.position.set(q.x, 0, q.z); this.scene.add(c.root);
    const s0 = statsOf(sp, lv, aptitude(c.seed)), s = boss ? { ...s0, max: s0.max * 5 * (this.bossMul?.() ?? 1), atk: s0.atk * 1.4, def: s0.def * 1.3 } : elite ? { ...s0, max: s0.max * 1.6 } : hunter ? { ...s0, max: s0.max * 0.8, atk: s0.atk * 1.2 } : s0, bar = document.createElement('div');
    bar.className = 'ubar foe' + (boss ? ' boss' : elite ? ' elite' : hunter ? ' hunter' : ''); const topLv = Math.max(0, ...this.battle.party.filter(m => !m.away).map(m => m.lv)); bar.innerHTML = `<b>${c.name} <small>Lv${lv}</small>${lv >= topLv + 3 ? '<em class="lvsup">等級壓制</em>' : ''}</b><div class="hp"><i></i></div>`;
    this.layer.appendChild(bar);
    // walk straight at the nearest building (the fire when nothing is built)
    const bs = this.ui.buildings(); let goal: { x: number; z: number } | undefined, bd = 1e9;
    for (const b of bs) { const d = Math.hypot(b.x - q.x, b.z - q.z); if (d < bd) { bd = d; goal = b; } }
    this.foes.push({ c, goal, hp: s.max, max: s.max, atk: s.atk, def: s.def, rate: s.rate, range: s.range, cd: 1, bar, hit: 0, alive: true, boss, elite, hunter, hmark, mana: 20 });
  }
  /** 數值 AK: the chapter boss at half health — attacks 20% faster, two Lv6 raiders from the main attack direction */
  private chiefRage(f: Foe) {
    f.p2 = true; f.rate *= 1.2; this.bossSpr?.phase2();
    const cnt = new Map<number, number>(); let best = this.plan[0]?.dirs[0];
    for (const w of this.plan) for (const d of w.dirs) { cnt.set(d.deg, (cnt.get(d.deg) ?? 0) + 1); if (!best || (cnt.get(d.deg) ?? 0) > (cnt.get(best.deg) ?? 0)) best = d; }
    if (best) for (let i = 0; i < 2; i++) this.queue.push({ dir: { ...best, spread: 15 }, lv: 6, t: i ? 1.4 : 0 });
    this.ui.banner('森冠巨龜發怒了！', '第 2 階段：攻擊變快，還從主攻方向叫來了兩隻同伴'); sfx('horn');
  }
  private removeFoe(f: Foe) { if ((f as { gone?: boolean }).gone) return; (f as { gone?: boolean }).gone = true; f.alive = false; f.bar.remove(); f.hmark?.dispose(); stunFx(f, f.c.root, 0, 0, true); f.c.dispose(); if (f.eyes) { f.eyes.removeFromParent(); f.eyes.material.dispose(); } }

  private defenders() { return this.slots.filter(s => s.member && s.member.hp > 0 && s.member.stay && !s.member.away) as (Slot & { member: Member })[]; }
  /** the hero's party at night: beasts out with you that are still standing */
  private team() { return this.battle.party.filter(m => (!m.stay || m.joined) && !m.away && !m.post && m.hp > 0 && !this.runs.has(m)); }

  // ---- bench: when a beast on a post or in the hero's party falls, a beast staying at camp runs in
  /** bench beasts on their way from the fire (no attacking): to a post, or to the hero */
  private runs = new Map<Member, { slot?: Slot; key: string }>();
  private vacant: { key: string; who: string; slot?: Slot }[] = [];
  private swapAt = new Map<string, number>();
  /** each beast of the hero's party holds a spot; a sub takes over its spot (one swap per spot per 20 s) */
  private spot = new Map<Member, string>();
  /** a listed beast that went out with you or to a beacon comes off the lists (gone from the party: silently) */
  private pruneSubs() {
    for (const key of subs.keys()) for (const seed of subs.get(key)) {
      const m = this.battle.party.find(o => o.seed === seed);
      if (!m) { subs.drop(seed); continue; }
      if (m.stay && !m.away) continue;
      subs.drop(seed); this.ui.toast(`${m.nick ?? m.c.name} ${m.away ? '去派駐了' : '加入出營隊伍了'}，已從替補名單移除`, '#ffe7a0');
    }
  }
  /** the next listed sub for a post (or 'team'): not used tonight, staying, free, over half health */
  private nextSub(key: string) {
    for (const seed of subs.get(key)) {
      const m = this.battle.party.find(o => o.seed === seed);
      if (m && !subs.used.has(seed) && subOk(m, memberStats(m).max) && !this.runs.has(m) && !this.slots.some(s => s.member === m)) return m;
    }
  }
  private restAt(m: Member) {
    m.rest = true; m.roam = true; m.joined = false; this.teamTgt.delete(m); // roam: the follow code leaves it where it lies
    const k = this.battle.party.filter(o => o.rest).length, a = k * 0.9;
    m.c.root.position.set(CAMP.x + Math.cos(a) * 2.4, 0, CAMP.z + Math.sin(a) * 2.4); m.c.lift = 0;
  }
  private subs(dt: number) {
    // just fell: on a post, or in the hero's party
    for (const s of this.slots) { const m = s.member; if (m && m.hp <= 0 && !m.rest) { s.member = undefined; m.post = undefined; this.restAt(m); this.vacant.push({ key: s.id, who: m.c.name, slot: s }); this.downMsg(m, s.id); } }
    this.battle.party.forEach((m, i) => {
      if (m.hp > 0 || m.rest || m.away || m.post || (m.stay && !m.joined)) return;
      const key = this.spot.get(m) ?? `team${i}`; this.restAt(m); this.vacant.push({ key, who: m.c.name }); this.downMsg(m, key);
    });
    // fill a spot from its own list (not the same spot twice within 20 s); list used up: the spot stays empty
    for (const v of [...this.vacant]) {
      if (this.time - (this.swapAt.get(v.key) ?? -99) < 20) continue;
      const m = this.nextSub(v.slot ? v.slot.id : TEAM);
      this.vacant.splice(this.vacant.indexOf(v), 1);
      if (!m) { this.ui.toast(`${v.who} 倒下了，${v.slot ? v.slot.name : '出營隊伍'}已經沒有替補`, '#ff8a7a'); continue; }
      this.swapAt.set(v.key, this.time); subs.used.add(m.seed);
      this.runs.set(m, { slot: v.slot, key: v.key }); m.roam = true; m.c.root.position.set(CAMP.x, 0, CAMP.z + 1);
      this.ui.toast(`${v.who} 倒下，${m.c.name} 上場`, '#ffe7a0');
    }
    // running in at 3.4 m/s (walk() runs at BEAST_RUN)
    for (const [m, r] of this.runs) {
      if (m.hp <= 0) { this.runs.delete(m); continue; }
      const tx = r.slot ? r.slot.x : this.player.p.x, tz = r.slot ? r.slot.z : this.player.p.z;
      if (this.walk(m, tx, tz, dt, r.slot ? 0.05 : 1.6) > (r.slot ? 0.3 : 1.8)) continue;
      this.runs.delete(m); m.roam = false;
      if (r.slot) this.assign(r.slot, m, true); else { m.joined = true; this.spot.set(m, r.key); }
      this.battle.renderParty();
    }
  }
  private downMsg(m: Member, key: string) { if (this.time - (this.swapAt.get(key) ?? -99) < 20) this.ui.toast(`${m.c.name} 倒下了，抬回營火休息`, '#ff8a7a'); }

  /** @param team a kill by the hero or the hero's party: XP goes to the whole party like a daytime fight */
  private hurtFoe(f: Foe, raw: number, el: string, from: string, by?: Member, team = false, skill = false) {
    const cm = by && charmMods(by), m = mult(el as never, f.c.species.element);
    // classes: 獵印 +20% from everyone; 契約共鳴 (焰劍士, a beast within 6 m of you +5%); 潮識 (法師, water beasts +10%)
    const ck = ((f.prey ?? 0) > 0 ? 1.2 : 1) * ((f.bound ?? 0) > 0 ? 1.2 : 1) * (by && perk('m_flood') && isFlood() ? 1.08 : 1) * ((f.thorn ?? 0) > 0 ? 1.15 : 1) * (by && isCls('blade') && by.c.root.position.distanceTo(this.player.p) < 6 ? 1.05 : 1) * (by && isCls('mage') && el === 'water' ? 1.1 : 1);
    let dmg = Math.max(1, Math.round(raw * ck * elMod(el as never) * m * (cm && m > 1 ? cm.el : 1) * (by ? lvGap(by.lv, f.c.level) : 1) * defCut(f.c.level, f.def)));
    // your stone or sword during a wind-up cancels the skill (same as day)
    if (from === '主角' && f.charge && f.charge > 0) { f.charge = 0; f.mana = 0; this.float(f.c.root.position, f.c.height + 0.5, '打斷！', '#9ff0ff'); }
    if (f.shield && f.shield > 0) { const a = Math.min(f.shield, dmg); f.shield -= a; dmg -= a; if (dmg <= 0) { this.float(f.c.root.position, f.c.height, '格擋', '#bfe6ff'); return; } }
    f.hp -= dmg; f.hit = 1; f.c.flash(); sfx('hit'); if (by && from !== '反彈') this.nstOf(by).dmg += dmg;
    if (f.boss && !f.p2 && f.hp > 0 && f.hp <= f.max * 0.5) this.chiefRage(f); f.mana = Math.min(100, (f.mana ?? 0) + hitEnergy(f as Foe & { hitWin?: number; hitE?: number }));
    if (by && cm && from !== '反彈' && !skill) {
      if (cm.drain && KIND[by.sp] !== 'drain' && by.hp > 0) by.hp = Math.min(memberStats(by).max, by.hp + dmg * cm.drain); // 螢傘之印
      if (cm.stun && f.hp > 0 && Math.random() < cm.stun) { if (applyStun(f, f.boss || f.elite ? 0.5 : 1, !!(f.boss || f.elite))) this.float(f.c.root.position, f.c.height + 0.3, '麻痺', '#ffe66a'); } // 裂雷之印
      if (f.hp <= 0 && cm.kill && by.hp > 0) by.hp = Math.min(memberStats(by).max, by.hp + memberStats(by).max * cm.kill);
    }
    // knocked back a little, away from the fire
    const p = f.c.root.position, dx = p.x - CAMP.x, dz = p.z - CAMP.z, dl = Math.hypot(dx, dz) || 1;
    if (!this.thieves.some(o => o.f === f)) { p.x += dx / dl * 0.3; p.z += dz / dl * 0.3; }
    this.float(f.c.root.position, f.c.height, `${dmg}${m > 1 ? '!' : ''}`, m > 1 ? '#ffd23a' : '#fff');
    if (f.hp <= 0) {
      const th = this.thieves.find(o => o.f === f);
      if (th) { this.thieves.splice(this.thieves.indexOf(th), 1); this.ui.recover(th.loot); }
      // the fog blows away and the little beast underneath runs off; 5% stay and can be contracted directly
      f.alive = false; f.bar.remove(); f.c.unfog(); if (by?.log) by.log.ko++;
      // the boss: violet shards burst off, the purified turtle stays a while (it lowers its head to 歐拉 in the script)
      if (f.boss) { this.bossSpr?.purify(this.scene);
        // purified: the violet light eases to a warm amber over ~1 s (art review v203)
        const gl = this.bossGlow; if (gl) { const c0 = gl.color.clone(), c1 = new THREE.Color(0xffc060), t0 = performance.now();
          const step = () => { const k = Math.min(1, (performance.now() - t0) / 1000); gl.color.copy(c0).lerp(c1, k); gl.intensity = 5 + (2 - 5) * k; if (k < 1) requestAnimationFrame(step); }; step(); } setTimeout(() => this.removeFoe(f), 9000); }
      else if (Math.random() < 0.05) { this.battle.leaveTame(f.c); this.ui.toast(`霧散了，${f.c.name} 沒有逃走：按 C 締約`, '#ffe7a0'); }
      else this.fleeing.push({ f, t: 1.6 });
      if (f.boss) { this.chiefDown = true; this.explore.give('crystal', 12); this.onBoss?.(); }
      // night kills: a post beast's blow → XP to that beast; the hero's party → everyone in it (daytime rule)
      const who = team ? this.team() : by ? [by] : [];
      const ups = who.flatMap(o => {
        const key = String(o.seed), lv0 = o.lv, xp = xpFor(o.lv, f.c.level, f.c.species.rarity ?? 0), r = grantXp(o, xp);
        const t = this.tally.xp.get(key) ?? { name: o.nick ?? o.c.name, lv: lv0, xp: 0, cuts: new Set<string>() };
        t.xp += xp; if (o.lv > lv0) t.up = o.lv; const cut = xpCut(lv0, f.c.level); if (cut) t.cuts.add(cut); this.tally.xp.set(key, t);
        return r;
      });
      this.tally.ko++;
      if (who.length) { this.battle.save(); this.battle.renderParty(); ups.forEach(t => this.ui.toast(t, '#9ff0a0')); }
      for (const g of this.onDrops?.([f.c.species], !!f.boss) ?? []) { const m = /^(.*) \+(\d+)$/.exec(g); if (m) this.tally.got.set(m[1], (this.tally.got.get(m[1]) ?? 0) + +m[2]); }
      if (!f.boss && Math.random() < 0.5) this.fogShard?.();
      this.float(f.c.root.position, f.c.height + 0.4, `${from} 擊退`, '#9ff0a0');
    }
  }

  private fire(from: THREE.Vector3, fy: number, to: () => THREE.Vector3, el: MissileEl, hit: () => void) {
    const a = new THREE.Vector3(from.x, from.y + fy, from.z), m = this.battle.mfx.make(el, a);
    this.shots.push({ m, a, b: to, t: 0, hit });
  }
  private foeAim = (t: Foe) => () => t.c.root.position.clone().setY(t.c.root.position.y + t.c.height * 0.6);

  private throwStone(auto = false) {
    if (!this.active || this.battle.active || this.sling > 0 || this.battle.hero.down > 0) return;
    const p = this.player.p; let best: Foe | null = null, bd = 6;
    for (const f of this.foes) if (f.alive && f.seen !== false) { const d = f.c.root.position.distanceTo(p) - bodyR(f); if (d < bd) { bd = d; best = f; } }
    if (!isCls('blade')) { if (!auto) this.shoot(); return; }
    if (!best) { if (!auto) this.ui.toast('太遠了', '#ffd27a'); return; }
    // 焰劍斬 at night too: within 2 m it is a sword swing (same rules as the day fight)
    if (perk('slash') && bd < 2 + Math.min(best.c.height, 3) * 0.25) return this.swing(best);
    if (auto) return;
    this.sling = 1.2; const t = best; sfx('throw'); this.battle.heroAct?.('throw');
    setTimeout(() => { if (t.alive && this.active) this.fire(p, 1.3, this.foeAim(t), 'none', () => { if (t.alive) { this.hurtFoe(t, stoneAtk(t.c.level) * HERO.atk * this.battle.heroMul(t.hp / t.max) * (0.9 + Math.random() * 0.2), 'none', '主角', undefined, true); if (perk('n_ember')) { t.burn = 3; t.burnT = 1; } } }); }, heroHit('throw') * 1000);
  }

  /** 弓手 連射 / 法師 水彈 at night: only foes you can see */
  private shoot() {
    const cl = CLS(), p = this.player.p; let t: Foe | null = null, bd = cl.z.range;
    for (const f of this.foes) if (f.alive && f.seen !== false) { const d = f.c.root.position.distanceTo(p) - bodyR(f); if (d < bd) { bd = d; t = f; } }
    if (!t) { this.ui.toast('太遠了', '#ffd27a'); return; }
    this.sling = cl.z.cd; sfx('throw'); this.battle.heroAct?.('throw');
    let mul = cl.z.mul * HERO.nextShot; HERO.nextShot = 1;
    this.arrows++; let to = [t];
    if (perk('a_multi') && this.arrows % 3 === 0) { mul *= 0.8; to = [t, ...this.foes.filter(f => f.alive && f.seen !== false && f !== t && f.c.root.position.distanceTo(p) < cl.z.range + 2).sort((a, b) => a.c.root.position.distanceTo(p) - b.c.root.position.distanceTo(p)).slice(0, 2)]; }
    setTimeout(() => { for (const tt of to) if (tt.alive && this.active) this.fire(p, 1.3, this.foeAim(tt), cl.el, () => {
      if (!tt.alive) return; const gust = HERO.gust; HERO.gust = false; const crit = gust || (perk('a_crit') && Math.random() < 0.25), raw = stoneAtk(tt.c.level) * mul * HERO.atk * (crit ? 1.6 : 1) * (gust ? 2 : 1);
      if (perk('n_heart')) this.battle.healHero(0.01);
      if (crit) this.float(tt.c.root.position, tt.c.height + 0.3, '暴擊', '#ffd23a');
      this.hurtFoe(tt, raw * this.battle.heroMul(tt.hp / tt.max) * (0.9 + Math.random() * 0.2), 'none', '主角', undefined, true);
      if (cl.id === 'mage') { tt.wslow = 2; if (perk('m_dew') && HERO.dewT <= 0 && (HERO.dewT = 3)) for (const m of [...this.defenders().map(s => s.member), ...this.team()]) if (m.c.root.position.distanceTo(tt.c.root.position) < 4) { const mx = memberStats(m).max; m.hp = Math.min(mx, m.hp + mx * 0.02); } }
      if (perk('a_pierce')) { const o = this.foes.filter(f => f.alive && f !== tt && f.c.root.position.distanceTo(tt.c.root.position) < 4).sort((a, b) => a.c.root.position.distanceTo(tt.c.root.position) - b.c.root.position.distanceTo(tt.c.root.position))[0]; if (o) this.hurtFoe(o, raw * 0.6, 'none', '主角', undefined, true); }
    }); }, heroHit('throw') * 1000);
  }
  private arrows = 0;
  private swings = 0;
  private unbowed = false;
  private swing(t: Foe) {
    this.sling = 0.9; this.swings++;
    const p = this.player.p, whirl = perk('whirl') && this.swings % 3 === 0;
    const hit = whirl ? this.foes.filter(f => f.alive && f.seen !== false && f.c.root.position.distanceTo(p) - bodyR(f) < 2.5 + Math.min(f.c.height, 3) * 0.25) : [t];
    sfx(whirl ? 'crit' : 'throw'); this.battle.onSwing?.(whirl); this.battle.heroAct?.(whirl ? 'whirl' : 'swing');
    setTimeout(() => this.swingHit(whirl, hit), heroHit(whirl ? 'whirl' : 'swing') * 1000);
  }
  private swingHit(whirl: boolean, hit: Foe[]) {
    const p = this.player.p; if (!this.active) return;
    if (whirl) this.float(p, 1.9, '旋斬！', '#ffb040');
    const gust = HERO.gust; HERO.gust = false; // 疾風身法
    for (const f of hit) this.hurtFoe(f, stoneAtk(f.c.level) * 2 * (whirl ? 1.5 : 1.2) * HERO.atk * (gust ? 2 : 1) * this.battle.heroMul(f.hp / f.max) * (0.9 + Math.random() * 0.2), 'none', '主角', undefined, true);
    if (hit.length) { if (perk('drain')) this.battle.healHero(0.05); if (perk('n_heart')) this.battle.healHero(0.01); }
  }
  /** Commands 1–3 at night: the hero's party and the post beasts; 契約之光 holds a raider. */
  command(id: CmdId) {
    if (!this.active || this.battle.hero.down > 0) return false;
    const mine = [...this.defenders().map(s => s.member), ...this.team()];
    if (id !== 'rally' && id !== 'guard' && id !== 'light') return this.classCmd(id, mine);
    if (id === 'rally') { if (!mine.length) return false; this.battle.rally = 8 + HERO.cmdPlus; for (const m of mine) this.float(m.c.root.position, m.c.height, '號令！', '#ffd23a'); sfx('charge'); return true; }
    if (id === 'guard') {
      const m = mine.sort((a, b) => a.hp / memberStats(a).max - b.hp / memberStats(b).max)[0]; if (!m) return false;
      const sh = this.battle.hero.max * (perk('n_wall') ? 0.4 : 0.3); m.shield = (m.shield ?? 0) + sh; if (perk('x_selfshield')) this.battle.hero.shield += sh / 2;
      this.float(m.c.root.position, m.c.height, `守護 +${Math.round(sh)}`, '#bfe6ff'); sfx('charge'); return true;
    }
    const p = this.player.p; let best: Foe | undefined, bd = 10;
    for (const f of this.foes) if (f.alive && f.seen !== false) { const d = f.c.root.position.distanceTo(p) - bodyR(f); if (d < bd) { bd = d; best = f; } }
    if (!best) return false;
    applyStun(best, 3 + HERO.cmdPlus, !!(best.boss || best.elite)); this.float(best.c.root.position, best.c.height, '契約之光', '#ffe7a0'); sfx('charge'); return true;
  }

  /** commands 1–3 of the 弓手 and 法師 at night (森語 has no wild beasts to soothe here) */
  private classCmd(id: CmdId, mine: Member[]) {
    const p = this.player.p, seen = this.foes.filter(f => f.alive && f.seen !== false), d = (f: Foe) => f.c.root.position.distanceTo(p) - bodyR(f);
    if (id === 'hmark') { const t = seen.filter(f => d(f) < 14).sort((a, b) => d(a) - d(b))[0]; if (!t) return false; t.prey = 8; this.float(t.c.root.position, t.c.height + 0.3, '獵印', '#ff7a5a'); sfx('charge'); return true; }
    if (id === 'trap') { placeTrap(p.x, p.z); this.float(p, 1.7, '藤蔓陷阱', '#8fe07a'); sfx('charge'); return true; }
    if (id === 'calm') { this.ui.toast('夜裡的霧蝕獸不是野生契獸，森語安撫不了', '#ffd27a'); return false; }
    if (id === 'bless') {
      const hs = mine.filter(m => m.hp > 0 && m.c.root.position.distanceTo(p) < 5); if (!hs.length) { this.ui.toast('5 公尺內沒有契獸', '#ffd27a'); return false; }
      for (const m of hs) { const mx = memberStats(m).max, a = Math.round(Math.min(mx - m.hp, mx * (perk('m_spring') ? 0.3 : 0.2))); m.hp += a; if (perk('m_bubble')) m.shield = (m.shield ?? 0) + this.battle.hero.max * 0.15; this.float(m.c.root.position, m.c.height, `+${a}`, '#7cff8a'); }
      this.battle.renderParty(); sfx('charge'); return true;
    }
    if (id === 'vortex') {
      const cand = seen.filter(f => d(f) < 14); if (!cand.length) return false;
      const c = cand.map(f => ({ f, n: cand.filter(o => o.c.root.position.distanceTo(f.c.root.position) < 5).length })).sort((a, b) => b.n - a.n)[0].f.c.root.position;
      placeVortex(c.x, c.z); this.float(c, 1.2, '漩渦', '#7fd0ff'); sfx('charge'); return true;
    }
    const t = seen.filter(f => d(f) < 10).sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; if (!t) return false;
    applyStun(t, 3, !!(t.boss || t.elite)); if (perk('m_bind')) t.bound = 6; this.float(t.c.root.position, t.c.height, '水鏡', '#9fdcff'); sfx('charge'); return true;
  }

  update(dt: number, time: number, cam: THREE.Camera, prep: boolean) {
    this.time = time;
    this.battle.posting = prep || this.active;
    this.pruneSubs();
    this.sling -= dt;
    // the hero holding a melee post swings by itself at anything within 2 m while standing on it
    if (this.active) { const hs = this.slots.find(s => s.hero); if (hs && Math.hypot(hs.x - this.player.p.x, hs.z - this.player.p.z) < 1.5) this.throwStone(true); }
    // the detection ring: only the post you are standing at (within 4 m), only while placing at dusk.
    // Four overlapping 11 m rings across the whole camp hid everything else.
    const pp = this.player.p; let ringSlot: Slot | null = null, rd = 4;
    if (prep && !this.active) for (const s of this.slots) if (s.zone) { const d = Math.hypot(s.x - pp.x, s.z - pp.z); if (d < rd) { rd = d; ringSlot = s; } }
    for (const s of this.slots) {
      s.mark.visible = this.battle.posting && (this.openDay?.() ?? 9) >= POST_DAY;
      (s.mark.material as THREE.MeshBasicMaterial).opacity = s.member ? 0.35 : 0.6 + Math.sin(time * 4) * 0.25;
      if (s.zone) s.zone.visible = (s === ringSlot || this.placing) && (s.mark.visible || this.placing);
      if (this.placing) s.mark.visible = true;
    }
    // red arrows on the minimap: all of tonight's directions at dusk, the current (or next) wave at night
    const w = this.active ? this.plan[Math.max(0, this.queue.length || this.foes.some(f => f.alive) ? this.wave : this.wave + 1)] : undefined;
    const started = !!w && this.plan.indexOf(w) <= this.wave;
    // dusk: tonight's directions as red arrows; at night 「！」 where the next raiders are about to come out, then each raider as a dot
    const dirs = !this.battle.posting || this.active ? [] : this.plan.filter(o => !o.flank).flatMap(o => o.dirs);
    this.explore.threats = [...new Set(dirs.map(d => d.deg))].map(vec);
    const warn = this.active ? this.warnDirs() : [];
    this.explore.warns = warn.map(d => { const q = at(d.deg, START_R); return [q.x, q.z] as [number, number]; });
    this.explore.foeDots = this.active ? this.foes.filter(f => f.alive && f.seen !== false).map(f => ({ x: f.c.root.position.x, z: f.c.root.position.z, big: f.boss || f.elite })) : [];
    this.edgeMarks(cam, warn);
    this.explore.flank = w?.flank && started ? vec(w.dirs[0].deg) : null;
    // prompt for the nearest post or fence while preparing
    const p = this.player.p; this.near = null; let bd = 2.4;
    if ((this.battle.posting || Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 24) && !this.battle.active && !this.placing && !this.card.open) {
      for (const s of this.slots) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; this.near = s; } }
    }
    const n = this.near;
    if (n) {
      // 介面文字精簡 #3: name, then one line of keys (the range ring and the AI explain themselves)
      const lines = [`<b>${n.name}</b>`, `<kbd>G</kbd> 派駐：${n.hero ? '主角' : n.member ? `${n.member.c.name}${bowlHTML(n.member)}` : '空'}　<kbd>F</kbd> 替補 ${subs.count(n.id)}/2`]
      const v = new THREE.Vector3(n.x, n.y + 2.2, n.z).project(cam);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = lines.join('<br>');
    } else this.prompt.style.display = 'none';

    if (this.active) this.tick(dt);
    // shots and bars
    for (const s of [...this.shots]) {
      s.t += dt * 3.2; const b = s.b();
      const p = new THREE.Vector3().lerpVectors(s.a, b, Math.min(1, s.t)); p.y += Math.sin(Math.min(1, s.t) * Math.PI) * 0.6; this.battle.mfx.fly(s.m, p, dt);
      if (s.t >= 1) { s.hit(); this.battle.mfx.done(s.m); this.shots.splice(this.shots.indexOf(s), 1); }
    }
    // 異色微光 (12/16): a shiny standing on a post lights the enemies within 6 m (ranged hits on them +10%), nights only
    const shy = this.active ? this.slots.filter(s => s.member?.shiny && s.member.hp > 0).map(s => s.member!.c.root.position) : [];
    for (const f of this.foes) {
      const lit = f.alive && shy.some(q => Math.hypot(q.x - f.c.root.position.x, q.z - f.c.root.position.z) < 6);
      if (lit && !f.halo) { f.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffb0e0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 })); const h = Math.min(f.c.height, 3); f.halo.scale.set(h * 1.5, h * 1.5, 1); f.halo.position.y = h * 0.5; f.halo.renderOrder = -1; f.c.root.add(f.halo); }
      if (f.halo) f.halo.visible = lit; f.lit = lit;
      // 夜間視野 (12/17): out of every light only two glowing eyes show — no body, bar or map dot; the boss carries its own light
      const q = f.c.root.position, seen = !f.alive || !this.active || !!f.boss || lit || Math.hypot(q.x - this.player.p.x, q.z - this.player.p.z) < (isCls('archer') ? (perk('a_scout') ? 12 : 9) : 6) || !!this.seeAt?.(q.x, q.z);
      f.seen = seen; f.c.root.visible = seen;
      if (!seen && !f.eyes) { setTimeout(() => tipOnce('dark'), 600); f.eyes = new THREE.Sprite(new THREE.SpriteMaterial({ map: eyesTex(), color: 0xffd0a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })); const h = Math.min(f.c.height, 3); f.eyes.scale.set(Math.max(1, h * 0.8), Math.max(0.5, h * 0.4), 1); f.eyes.renderOrder = 4; this.scene.add(f.eyes); }
      if (f.eyes) { f.eyes.visible = !seen && f.alive; if (f.eyes.visible) { f.eyes.position.set(q.x, q.y + Math.min(f.c.height, 3) * 0.62, q.z); (f.eyes.material as THREE.SpriteMaterial).opacity = 0.75 + Math.sin(time * 2.3 + q.x) * 0.25 * (Math.sin(time * 0.7 + q.z) > 0.92 ? 0 : 1); } }
    }
    for (const f of this.foes) if (f.alive) {
      f.hit = Math.max(0, f.hit - dt * 4);
      const v = f.c.root.position.clone(); v.y += f.c.height + 0.35; v.project(cam);
      if (f.boss && v.z < 1 && Math.abs(v.x) < 1.1) v.y = Math.min(v.y, 0.8); // 8 m body: keep the bar on screen up close
      const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      f.bar.style.display = vis && f.seen !== false ? '' : 'none';
      f.bar.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth - 42}px, ${(-v.y * 0.5 + 0.5) * innerHeight - 30}px)`;
      (f.bar.querySelector('.hp i') as HTMLElement).style.width = `${(f.hp / f.max) * 100}%`;
      f.c.update(dt, time, f.cd > 0.5 ? 0 : 1);
    }
    this.foes = this.foes.filter(f => f.alive);
    // night: each post's name with dots for the subs left (● ready, ○ used)
    if (this.active) for (const sl of this.slots) {
      let el = this.plates.get(sl.id); if (!el) { el = document.createElement('div'); el.className = 'npost subplate'; this.layer.appendChild(el); this.plates.set(sl.id, el); }
      const l = subs.get(sl.id), left = l.filter(x => !subs.used.has(x)).length;
      const v = new THREE.Vector3(sl.x, sl.y + 2.4, sl.z).project(cam), vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      el.style.display = vis ? '' : 'none';
      const who = sl.member ? (sl.member.nick ?? sl.member.c.name) : '';
      const html = `<div class="pn">${sl.name}${who ? `<small>${who}</small>` : ''}</div>${l.length ? `<div class="dots">${l.map(x => `<i class="${subs.used.has(x) ? '' : 'on'}"></i>`).join('')}</div>` : '<div class="dots none">沒有替補</div>'}`; if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
      el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    } else if (this.plates.size) { for (const el of this.plates.values()) el.remove(); this.plates.clear(); }
    for (const o of [...this.fleeing]) {
      o.t -= dt; const g = o.f.c.root, dx = g.position.x - CAMP.x, dz = g.position.z - CAMP.z, dl = Math.hypot(dx, dz) || 1;
      g.position.x += dx / dl * dt * 4; g.position.z += dz / dl * dt * 4; g.rotation.y = Math.atan2(dx, dz);
      if (o.t < 0.5) g.scale.multiplyScalar(0.9);
      o.f.c.update(dt, time, 1.4);
      if (o.t <= 0) { this.fleeing.splice(this.fleeing.indexOf(o), 1); this.removeFoe(o.f); }
    }
  }

  /** step a beast toward a point; returns the distance left */
  private walk(m: Member, x: number, z: number, dt: number, stop: number) {
    const g = m.c.root.position, dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz);
    m.c.lift = 0; g.y = 0;
    const nm = m as NightM; if ((nm.nstun ?? 0) > 0 || (nm.ncharge ?? 0) > 0) { m.c.update(dt, this.time, 0); return d; }
    if (d > stop) { const v = Math.min(d - stop, dt * BEAST_RUN * ((nm.nslow ?? 0) > 0 ? 0.7 : 1)); g.x += dx / d * v; g.z += dz / d * v; turnTo(m.c.root, Math.atan2(dx, dz), dt * 10); m.c.update(dt, this.time, 1.5); }
    else { turnTo(m.c.root, Math.atan2(dx, dz), dt * 10); m.c.update(dt, this.time, 0); }
    return d;
  }
  /** a beast swings or shoots at a raider when its cooldown allows */
  private strike(m: Member, t: Foe, dt: number, reach: number, mul: number, team: boolean, high = false) {
    const pos = m.c.root.position, st = memberStats(m), mm = m as NightM & { cd?: number };
    if ((mm.nstun ?? 0) > 0 || (mm.ncharge ?? 0) > 0) return; // stunned, or winding up a skill
    mm.cd = (mm.cd ?? 0.5) - dt * (this.battle.rally > 0 ? 1.3 : 1) * ((mm.nslow ?? 0) > 0 ? 0.7 : 1); // 號令 / 減速
    if (mm.cd > 0 || Math.hypot(t.c.root.position.x - pos.x, t.c.root.position.z - pos.z) > reach + bodyR(t)) return;
    mm.cd = 1 / st.rate;
    // energy full: the beast's own skill (same as day: +25 a normal hit, +8 when hit, 100 casts)
    const me = m as Member & { nmana?: number };
    // full: a 0.3 s wind-up with the skill name, then the skill (tick)
    if ((me.nmana ?? 0) >= 100) { const nm = m as NightM; nm.ncharge = 0.3; nm.ntgt = t; nm.nteam = team; this.float(m.c.root.position, m.c.height + 0.4, BASE[m.sp]?.skill ?? '技能', ELEMENT_INFO[spById(m.sp).element].color); sfx('charge'); return; }
    me.nmana = (me.nmana ?? 0) + 25 * charmMods(m).energy * (perk('m_surge') && spById(m.sp).element === 'water' ? 1.2 : 1); // 潮湧
    // 爐芯獾 越打越熱 at night too: +5% per hit up to +30%, back to 0 after 5 s without attacking
    const hm = m as Member & { heat?: number; heatT?: number }; let hk = 1;
    if (KIND[m.sp] === 'kiln') { if (this.time - (hm.heatT ?? -99) > 5) hm.heat = 0; hk = 1 + Math.min(0.3, (hm.heat ?? 0) * 0.05); hm.heat = (hm.heat ?? 0) + 1; hm.heatT = this.time; }
    // charms at night too (same rules as day): vs boss/頭目, low-health fury, crits
    const cm = charmMods(m), crit = Math.random() < cm.crit;
    const el = spById(m.sp).element, raw = st.atk * hk * (0.9 + Math.random() * 0.2) * mul * ((mm.nweak ?? 0) > 0 ? 0.65 : 1) * (t.boss || t.elite ? cm.boss : 1) * (m.hp < st.max * 0.3 ? cm.low : 1) * (crit ? 1.6 : 1) * (t.lit && BASE[m.sp].range > 2 ? 1.1 : 1), ranged = BASE[m.sp].range > 2;
    if (crit) this.float(t.c.root.position, t.c.height + 0.3, '暴擊', '#ff9a3a');
    if (!high) turnTo(m.c.root, Math.atan2(t.c.root.position.x - pos.x, t.c.root.position.z - pos.z), 1);
    if (ranged) this.fire(pos, 0.6, this.foeAim(t), el, () => { if (t.alive) this.hurtFoe(t, raw, el, m.c.name, m, team); });
    else { const dl = m.c.act('attack'); if (dl > 0) setTimeout(() => { if (t.alive && m.hp > 0) this.hurtFoe(t, raw, el, m.c.name, m, team); }, dl * 1000); else this.hurtFoe(t, raw, el, m.c.name, m, team); }
  }
  /** A raider's blow (or skill, mul) lands on a beast: charms, team cuts, shield, 不屈. */
  private hitMember(f: Foe, m: Member, mul: number, ranged: boolean) {
    const def = memberStats(m), dmg = Math.max(1, Math.round(charmMods(m).hurt * (ranged ? charmMods(m).ranged : 1) * f.atk * mul * (f.weak && f.weak > 0 ? 0.65 : 1) * elMod(f.c.species.element) * (0.9 + Math.random() * 0.2) * mult(f.c.species.element, spById(m.sp).element) * lvGap(f.c.level, m.lv) * defCut(m.lv, def.def)));
    {
      if (m.hp <= 0) return;
      const mm = m as Member & { nmana?: number }; mm.nmana = Math.min(100, (mm.nmana ?? 0) + 8 * charmMods(m).energy);
            const cm = charmMods(m);
            if (cm.dodge && Math.random() < cm.dodge) { this.float(m.c.root.position, m.c.height, '閃避', '#bfe6ff'); return; } // 疾鈴之印
            if (cm.reflect && !ranged && f.alive) this.hurtFoe(f, dmg * cm.reflect / Math.max(0.2, defCut(f.c.level, f.def)), 'none', '反彈', m); // 崖鉗之印
            let d = Math.max(1, Math.round(dmg * HERO.teamHurt * (perk('n_lamp') ? 0.92 : 1) * (perk('n_cover') && Math.hypot(m.c.root.position.x - this.player.p.x, m.c.root.position.z - this.player.p.z) < 5 ? 0.91 : 1))); // 調和/夜燈/掩護; 守護 shield soaks it first
            if (m.shield) { const a = Math.min(m.shield, d); m.shield -= a; d -= a; if (d <= 0) { this.float(m.c.root.position, m.c.height, '格擋', '#bfe6ff'); return; } }
            m.hp = Math.max(0, m.hp - d); m.c.act(m.hp > 0 ? 'hurt' : 'down'); this.nstOf(m).taken += d;
            if (m.hp <= 0 && perk('n_unbowed') && !this.unbowed) { this.unbowed = true; m.hp = memberStats(m).max * 0.2; m.c.stand(); this.float(m.c.root.position, m.c.height + 0.3, '不屈！', '#ffb070'); } // once a night this.float(m.c.root.position, m.c.height, `-${d}`, '#ff8a7a'); this.battle.renderParty();
            if (m.hp <= 0) this.onBeastDown?.(m); // the bench (subs) carries it to the fire and sends someone in
    }
  }
  /** Energy full: a 0.6 s wind-up with "！" over its head (a hit from you cancels it), then the skill. */
  private foeWind(f: Foe) {
    if ((f.mana ?? 0) < 100) return false;
    f.charge = 0.6; this.float(f.c.root.position, f.c.height + 0.4, `！${f.boss ? '古龜震地' : BASE[f.c.species.id]?.skill ?? '技能'}`, '#ff6a5a'); sfx('charge');
    return true;
  }
  /** On-duty beasts tonight (posts and the party following you). */
  private duty() { return this.defenders().map(s => s.member).concat(this.team()).filter((m, i, a) => m.hp > 0 && a.indexOf(m) === i); }
  private healM(m: Member, amt: number) {
    const max = memberStats(m).max, a = Math.round(Math.min(max - m.hp, amt)); if (a <= 0) return;
    m.hp += a; this.float(m.c.root.position, m.c.height, `+${a}`, '#7cff8a');
  }
  private within(foes: Foe[], at: THREE.Vector3, r: number) { return foes.filter(o => o.alive && Math.hypot(o.c.root.position.x - at.x, o.c.root.position.z - at.z) < r); }
  /** Your beast's skill at night: the same kinds and multipliers as battle.ts cast(). */
  private memberCast(m: Member, t: Foe, team: boolean) {
    const st = memberStats(m), cm = charmMods(m), el = spById(m.sp).element, col = ELEMENT_INFO[el].color, kind = KIND[m.sp] ?? 'burst';
    const name = m.c.name, at = (o: Foe) => o.c.root.position, foes = this.foes.filter(o => o.alive), mates = this.duty();
    const hit = (o: Foe, k: number) => this.hurtFoe(o, st.atk * k * cm.skill, el, name, m, team, true), heal = (a: Member, amt: number) => this.healM(a, amt * cm.skill);
    const hurt = () => mates.slice().sort((x, y) => x.hp / memberStats(x).max - y.hp / memberStats(y).max)[0] ?? m;
    sfx('skill');
    if (kind === 'burst') for (const o of this.within(foes, at(t), 2)) hit(o, 1.8);
    else if (kind === 'heal') heal(hurt(), st.atk * 3.5);
    else if (kind === 'chain' || kind === 'cloudchain') foes.sort((x, y) => at(x).distanceTo(at(t)) - at(y).distanceTo(at(t))).slice(0, 3).forEach(o => hit(o, kind === 'chain' ? 1.4 : 1.3));
    else if (kind === 'drain') { const hp0 = t.hp; hit(t, 2); heal(m, Math.max(0, hp0 - Math.max(0, t.hp)) * 0.3 / cm.skill); }
    else if (kind === 'teamheal') { for (const a of mates) if (a.c.root.position.distanceTo(m.c.root.position) < 6) heal(a, st.atk * 1.2); hit(t, 1); }
    else if (kind === 'slow') { hit(t, 1.5); t.slow = 3; this.float(at(t), t.c.height, '減速', col); }
    else if (kind === 'multi') for (let i = 0; i < 3; i++) setTimeout(() => { if (t.alive) hit(t, 0.7); }, i * 140);
    else if (kind === 'shell') { m.shield = Math.max(m.shield ?? 0, st.max * 0.25); this.float(m.c.root.position, m.c.height, '護盾', '#bfe6ff'); }
    else if (kind === 'dust') for (const o of this.within(foes, at(t), 2.4)) { o.weak = 7.5; hit(o, 1.5); }
    else if (kind === 'blink') { const v = foes.sort((x, y) => x.hp / x.max - y.hp / y.max)[0] ?? t; hit(v, 2.5); }
    else if (kind === 'song') { for (const a of mates) heal(a, memberStats(a).max * 0.15); this.float(m.c.root.position, m.c.height + 0.3, '全隊回復', '#7cff8a'); }
    else if (kind === 'flamewing') for (const o of this.within(foes, m.c.root.position, 2.8)) hit(o, 2);
    else if (kind === 'kiln') { const hm = m as Member & { heat?: number }, k = 1 + Math.min(0.3, (hm.heat ?? 0) * 0.05); for (const o of this.within(foes, at(t), 2)) hit(o, 2 * k); }
    else if (kind === 'vine') { heal(hurt(), st.atk * 3); hit(t, 1); if (t.alive && applyStun(t, 2, !!(t.boss || t.elite))) this.float(at(t), t.c.height, '暈眩', col); }
    else if (kind === 'roar') for (const o of this.within(foes, m.c.root.position, 2.6)) { if (applyStun(o, 1, !!(o.boss || o.elite))) this.float(at(o), o.c.height, '暈眩', col); }
    else hit(t, 1.8);
    this.battle.renderParty();
  }
  /** A raider's skill at night: its species' skill (the chapter boss: burst + shield + slow), aimed at your beasts. */
  private foeCast(f: Foe, allies: Ally[]) {
    const kind = f.boss ? 'boss' : KIND[f.c.species.id] ?? 'burst', pos = f.c.root.position, col = ELEMENT_INFO[f.c.species.element].color;
    const mates = allies.filter(a => a.m && a.m.hp > 0).map(a => a.m!), d = (m: Member) => m.c.root.position.distanceTo(pos);
    const t = mates.slice().sort((x, y) => d(x) - d(y))[0], foes = this.foes.filter(o => o.alive), atT = t?.c.root.position ?? pos;
    const hit = (m: Member, k: number) => this.hitMember(f, m, k, f.range > 2), around = (c: THREE.Vector3, r: number) => mates.filter(m => m.c.root.position.distanceTo(c) < r);
    const healF = (o: Foe, amt: number) => { const a = Math.round(Math.min(o.max - o.hp, amt)); if (a > 0) { o.hp += a; this.float(o.c.root.position, o.c.height, `+${a}`, '#7cff8a'); } };
    const hurtF = () => foes.slice().sort((x, y) => x.hp / x.max - y.hp / y.max)[0] ?? f;
    this.float(pos, f.c.height + 0.4, f.boss ? '古龜震地' : BASE[f.c.species.id]?.skill ?? '技能', '#ff6a5a'); sfx('skill');
    // nobody of yours in reach: the hero takes damaging skills if close, otherwise only support skills happen
    if (!t || d(t) > Math.max(6, f.range + 1)) {
      const hd = Math.hypot(this.player.p.x - pos.x, this.player.p.z - pos.z);
      if (hd < 3 && !['heal', 'teamheal', 'song', 'shell'].includes(kind)) this.battle.hurtHero(f.atk * 1.8, pos, () => this.hurtFoe(f, stoneAtk(f.c.level) * 3 * HERO.atk, 'none', '主角', undefined, true));
      else if (kind === 'heal' || kind === 'song' || kind === 'teamheal') healF(hurtF(), kind === 'song' ? hurtF().max * 0.15 : f.atk * (kind === 'heal' ? 3.5 : 1.2));
      else if (kind === 'shell') f.shield = Math.max(f.shield ?? 0, f.max * 0.25);
      return;
    }
    if (kind === 'burst' || kind === 'boss') { for (const m of around(atT, 2)) hit(m, 1.8); if (kind === 'boss') { f.shield = Math.min(f.max * 0.25, (f.shield ?? 0) + f.max * 0.08); this.ring(pos); for (const m of mates) (m as NightM).nslow = 2; } }
    else if (kind === 'heal') healF(hurtF(), f.atk * 3.5);
    else if (kind === 'chain' || kind === 'cloudchain') mates.sort((x, y) => x.c.root.position.distanceTo(atT) - y.c.root.position.distanceTo(atT)).slice(0, 3).forEach(m => hit(m, kind === 'chain' ? 1.4 : 1.3));
    else if (kind === 'drain') { const h0 = t.hp; hit(t, 2); healF(f, Math.max(0, h0 - t.hp) * 0.3); }
    else if (kind === 'teamheal') { for (const o of foes) if (o.c.root.position.distanceTo(pos) < 6) healF(o, f.atk * 1.2); hit(t, 1); }
    else if (kind === 'slow') { hit(t, 1.5); (t as NightM).nslow = 3; this.float(t.c.root.position, t.c.height, '減速', col); }
    else if (kind === 'dust') for (const m of around(atT, 2.4)) { (m as NightM).nweak = 7.5; hit(m, 1.5); this.float(m.c.root.position, m.c.height, '虛弱', col); } // night: ×1.5 long, as by day
    else if (kind === 'multi') for (let i = 0; i < 3; i++) setTimeout(() => { if (f.alive) hit(t, 0.7); }, i * 140);
    else if (kind === 'shell') { f.shield = Math.max(f.shield ?? 0, f.max * 0.25); this.float(pos, f.c.height, '護盾', '#bfe6ff'); }
    else if (kind === 'blink') { const v = mates.sort((x, y) => x.hp / memberStats(x).max - y.hp / memberStats(y).max)[0]; hit(v, 2.5); }
    else if (kind === 'song') for (const o of foes) healF(o, o.max * 0.15);
    else if (kind === 'flamewing') for (const m of around(pos, 2.8)) hit(m, 2);
    else if (kind === 'roar') { f.weak = 0; for (const m of around(pos, 2.6)) { (m as NightM).nstun = Math.max((m as NightM).nstun ?? 0, 1); this.float(m.c.root.position, m.c.height, '暈眩', col); } }
    else if (kind === 'kiln') for (const m of around(atT, 2)) hit(m, 2);
    else if (kind === 'vine') { healF(hurtF(), f.atk * 3); hit(t, 1); }
    else hit(t, 1.8);
    this.battle.renderParty();
  }
  private ring(at: THREE.Vector3) { this.float(at, 0.2, '◎', '#ffb45a'); }
  private reachOf(m: Member, high: boolean) { const st = memberStats(m); return BASE[m.sp].range > 2 ? st.range * (high ? 1.3 : 1) + 0.3 : 1.7; }

  private tick(dt: number) {
    for (const m of this.battle.party as NightM[]) {
      if (m.nslow) m.nslow -= dt; if (m.nweak) m.nweak -= dt; if (m.nstun) m.nstun -= dt;
      if ((m.ncharge ?? 0) > 0) {
        m.ncharge! -= dt; m.c.flash(0.5);
        if (m.ncharge! <= 0) { m.ncharge = 0; m.nmana = 0; const t = m.ntgt?.alive ? m.ntgt : this.foes.find(o => o.alive), team = !!m.nteam; m.ntgt = undefined;
          if (t && m.hp > 0) { const dl = m.c.act('skill'); if (dl > 0) setTimeout(() => { const tt = t.alive ? t : this.foes.find(o => o.alive); if (tt && m.hp > 0 && this.active) this.memberCast(m, tt, team); }, dl * 1000); else this.memberCast(m, t, team); } }
      }
    }
    // 苔丘之印 at night: 0.5% a second, at most 25% a night
    for (const m of this.battle.party) {
      const cm = charmMods(m), mr = m as Member & { regenUsed?: number }; if (!cm.regen || m.away || m.hp <= 0 || (mr.regenUsed ?? 0) >= 0.25) continue;
      const max = memberStats(m).max; if (m.hp >= max) continue;
      const a = Math.min(cm.regen * dt, 0.25 - (mr.regenUsed ?? 0)); mr.regenUsed = (mr.regenUsed ?? 0) + a; m.hp = Math.min(max, m.hp + max * a);
    }
    // waves
    if (this.queue.length) {
      this.queue[0].t -= dt;
      if (this.queue[0].t <= 0) { const q = this.queue.shift()!; this.spawn(q.dir, q.lv, q.boss, q.els, q.elite, q.hunter); }
      this.waveAge = 0;
    } else if (this.wave < this.plan.length - 1) {
      // next wave: 10 s after the field is clear, or anyway once this one has been around 45 s (8 s when dawn is near)
      const clear = !this.foes.some(f => f.alive);
      if (clear) this.waveT -= dt; this.waveAge += dt;
      if ((clear && this.waveT <= 0) || this.waveAge >= (this.rush ? 8 : 45)) {
        this.waveAge = 0; this.cameOut.clear();
        const w = this.plan[++this.wave];
        const chief = (w as { chief?: boolean }).chief;
        // 獵契者 (主角 v2, 數值核): from the 3rd night, the last 1 of each wave (2 in the last wave, boss night too)
        const hunters = this.planDay >= 3 ? (this.wave === this.plan.length - 1 ? 2 : 1) : 0;
        for (let i = 0; i < w.n; i++) this.queue.push({ dir: w.dirs[i % w.dirs.length], lv: w.boss && i === 0 ? Math.min(8, w.lv + (this.planDay === 1 ? 1 : 2)) : w.lv, t: i ? 1.4 : w.flank ? 10 : 0, els: w.els, elite: w.boss && i === 0 && !chief, hunter: i >= w.n - hunters && !(w.boss && i === 0) });
        if (w.flank) { sfx('horn'); this.ui.toast(`號角！側襲從${w.dirs[0].name}過來`, '#ffb45a'); [...document.querySelectorAll('.toast')].pop()?.insertAdjacentHTML('afterbegin', `<img src="${iconURL('horn', 2)}" alt="" style="vertical-align:middle;margin-right:6px;image-rendering:pixelated">`); }
        if (chief) { this.queue.push({ dir: w.dirs[0], lv: 8, t: 3, boss: true }); this.onChief?.(); }
        this.ui.banner(`第 ${this.wave + 1} / ${this.plan.length} 波${chief ? ' · 首領 森冠巨龜' : w.boss ? ' · 頭目' : ''}`, chief ? '千年古龜從霧裡爬上來了，四面八方都有敵人！' : w.flank ? `側襲！${w.n} 隻從${w.dirs[0].name}繞過來，快帶隊過去` : `${w.n} 隻從${w.dirs.map(d => d.name).join('和')}過來了`);
        this.waveT = 10;
      }
    }
    const eff = this.playerHome && this.battle.hero.down <= 0 ? 1 : 0.7; // nobody giving orders (away, or knocked down: the fire burns low)
    const alive = this.foes.filter(f => f.alive), fireD = (f: Foe) => Math.hypot(f.c.root.position.x - CAMP.x, f.c.root.position.z - CAMP.z);
    const dist2 = (f: Foe, x: number, z: number) => Math.hypot(f.c.root.position.x - x, f.c.root.position.z - z);
    this.subs(dt);
    const defs = this.defenders();
    // posts: high platforms shoot from where they stand; melee posts charge the raider closest to the fire within 10 m
    for (const s of defs) {
      const m = s.member;
      if (s.kind === 'high') {
        const reach = this.reachOf(m, true); let best: Foe | undefined, bd = reach;
        for (const f of alive) { const d = dist2(f, m.c.root.position.x, m.c.root.position.z) - bodyR(f); if (d < bd) { bd = d; best = f; } }
        if (best) { m.c.root.rotation.y = Math.atan2(best.c.root.position.x - m.c.root.position.x, best.c.root.position.z - m.c.root.position.z); this.strike(m, best, dt, reach, eff, false, true); }
        continue;
      }
      if (s.tgt && (!s.tgt.alive || dist2(s.tgt, s.x, s.z) > CHASE)) s.tgt = undefined;
      if (!s.tgt) { let bd = 1e9; for (const f of alive) if (dist2(f, s.x, s.z) <= det() && fireD(f) < bd) { bd = fireD(f); s.tgt = f; } }
      // every 0.5 s: switch to a raider in range that is 3 m+ closer to the fire (a thief being chased is kept)
      else if ((s.rt = (s.rt ?? 0) - dt) <= 0) {
        s.rt = 0.5;
        if (!this.thieves.some(o => o.f === s.tgt)) { let bd = fireD(s.tgt) - 3; for (const f of alive) if (dist2(f, s.x, s.z) <= det() && fireD(f) < bd) { bd = fireD(f); s.tgt = f; } }
      }
      if (s.tgt) {
        const reach = this.reachOf(m, false); m.roam = true;
        this.walk(m, s.tgt.c.root.position.x, s.tgt.c.root.position.z, dt, reach - 0.2 + bodyR(s.tgt));
        this.strike(m, s.tgt, dt, reach, eff, false);
      } else if (m.roam) {
        // back to the post, healing 2% a second on the way
        m.hp = Math.min(memberStats(m).max, m.hp + memberStats(m).max * 0.02 * dt);
        if (this.walk(m, s.x, s.z, dt, 0.05) <= 0.3) m.roam = false;
      }
    }
    // the hero's party: anything within 8 m of the hero gets attacked
    const pp = this.player.p, team = this.battle.hero.down > 0 ? [] : this.team();
    for (const m of this.battle.party) if (m.roam && !m.post && !m.rest && !this.runs.has(m) && !team.includes(m)) { m.roam = false; this.teamTgt.delete(m); }
    for (const m of team) {
      let t = this.teamTgt.get(m);
      if (t && (!t.alive || dist2(t, pp.x, pp.z) > TEAM_R + 2)) t = undefined;
      if (!t) { let bd = TEAM_R; for (const f of alive) { const d = dist2(f, pp.x, pp.z); if (d < bd) { bd = d; t = f; } } }
      if (t) {
        this.teamTgt.set(m, t); m.roam = true; const reach = this.reachOf(m, false);
        this.walk(m, t.c.root.position.x, t.c.root.position.z, dt, reach - 0.2 + bodyR(t));
        this.strike(m, t, dt, reach, 1, true);
      } else { this.teamTgt.delete(m); m.roam = false; }
    }
    // raiders: walk straight at their building, then the fire; hit the first beast, fence or hero in the way
    const allies: Ally[] = [
      ...defs.map(s => ({ m: s.member, pos: s.member.c.root.position, high: s.kind === 'high', h: s.member.c.height })),
      ...team.map(m => ({ m, pos: m.c.root.position, high: false, h: m.c.height })),
    ];
    for (const f of this.foes) {
      if (!f.alive) continue;
      // 殘火: a fifth of the hero's stone each second for 3 s
      if (f.burn && f.burn > 0) { f.burn -= dt; f.burnT = (f.burnT ?? 1) - dt; if (f.burnT <= 0) { f.burnT = 1; this.hurtFoe(f, stoneAtk(f.c.level) * HERO.atk * 0.2, 'none', '殘火', undefined, true); if (!f.alive) continue; } }
      if (f.weak) f.weak -= dt; if (f.slow) f.slow -= dt;
      if (f.stunImm) f.stunImm -= dt; if (f.prey) f.prey -= dt; if (f.wslow) f.wslow -= dt; if (f.bound) f.bound -= dt; if (f.thorn) f.thorn -= dt;
      { const fp = f.c.root.position, big = !!(f.boss || f.elite);
        if (springTrap(fp.x, fp.z)) { if (applyStun(f, trapStun(), big)) this.float(fp, f.c.height, '藤蔓纏住', '#8fe07a'); if (perk('a_thorn')) for (const o of this.foes) if (o.alive && o.c.root.position.distanceTo(fp) < 3) { o.thorn = 5; this.float(o.c.root.position, o.c.height, '荊棘', '#8fe07a'); } }
        if (inVortex(fp, big, dt) || puddleAt(fp.x, fp.z)) f.slow = Math.max(f.slow ?? 0, 0.2); }
      if (f.charge && f.charge > 0) (f.warn ??= new Warn(f.c.root, f.boss ? 4 : 1.4 + Math.min(f.c.height, 3) * 0.3)).set(1 - f.charge / 0.6); else f.warn?.hide();
      stunFx(f, f.c.root, f.c.height, this.time); f.hmark?.update(this.time);
      if (f.stun && f.stun > 0) { f.stun -= dt; continue; } // stunned (主角 v2: every hold is a stun)
      // skill wind-up: stand still, then cast (a hit from you during it cancels: hurtFoe)
      if (f.charge && f.charge > 0) { f.charge -= dt; f.c.flash(0.5); if (f.charge <= 0) { f.charge = 0; f.mana = 0; this.foeCast(f, allies); } continue; }
      f.cd -= dt;
      const pos = f.c.root.position, th = this.thieves.find(o => o.f === f);
      if (th) {
        // running back out at 1.5x with the loot; gone after 8 s
        th.t -= dt; const dx = pos.x - CAMP.x, dz = pos.z - CAMP.z, dl = Math.hypot(dx, dz) || 1;
        pos.x += dx / dl * dt * WALK * 1.5; pos.z += dz / dl * dt * WALK * 1.5; f.c.root.rotation.y = Math.atan2(dx, dz);
        if (th.t <= 0 || dl > START_R) { this.thieves.splice(this.thieves.indexOf(th), 1); this.removeFoe(f); this.ui.toast(`${f.c.name} 帶著物資逃走了`, '#ff8a7a'); }
        continue;
      }
      // you get hit when you come within 2 m of a raider
      const hero = this.battle.hero;
      // only when nothing of yours is closer to it
      const hd = Math.hypot(pos.x - pp.x, pos.z - pp.z);
      // 獵契者: straight for you, past the posts (falls back to the fire once you are down)
      const hunt = !!f.hunter && hero.hp > 0 && hero.down <= 0 && !this.battle.active;
      if (hero.hp > 0 && hero.down <= 0 && !this.battle.active && hd < 2 && (hunt || !allies.some(a => (!a.m || a.m.hp > 0) && Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) < hd))) {
        if (f.cd <= 0) { f.cd = 1 / f.rate; if (!this.foeWind(f)) { f.mana = (f.mana ?? 0) + 25; this.battle.hurtHero(f.atk * (f.weak && f.weak > 0 ? 0.65 : 1) * (0.9 + Math.random() * 0.2), pos, () => this.hurtFoe(f, stoneAtk(f.c.level) * 3 * HERO.atk, 'none', '主角', undefined, true)); } }
        f.c.root.rotation.y = Math.atan2(pp.x - pos.x, pp.z - pos.z);
        continue;
      }
      // a beast in the way (melee: within 1.3 m and not up on a platform; ranged: anything in range)
      let target: Ally | undefined, bd = f.range > 2 ? f.range + 0.5 : 1.3;
      for (const a of allies) { if (a.m && a.m.hp <= 0) continue; if (f.range <= 2 && a.high) continue; const d = Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z); if (d < bd) { bd = d; target = a; } }
      if (target?.m && !hunt) {
        if (f.cd <= 0) {
          f.cd = 1 / f.rate;
          const m = target.m;
          if (this.foeWind(f)) { f.cd = 0.6; } else {
            f.mana = (f.mana ?? 0) + 25;
            if (f.range > 2) this.fire(pos, 0.5, () => m.c.root.position.clone().setY(m.c.root.position.y + m.c.height * 0.6), f.c.species.element, () => this.hitMember(f, m, 1, true)); else this.hitMember(f, m, 1, false);
          }
        }
        f.c.root.rotation.y = Math.atan2(target.pos.x - pos.x, target.pos.z - pos.z);
        continue;
      }
      // boss night: at the fire, hit it (boss 8, 頭目 4, others 2 a blow)
      if (this.chiefNight && !hunt && !f.goal && fireD(f) <= BREAK_R) {
        if (f.cd <= 0) { f.cd = 1 / f.rate; if (!this.foeWind(f)) { f.mana = (f.mana ?? 0) + 25; this.hitFire(f.boss ? 8 : f.elite ? 4 : 2); } }
        f.c.root.rotation.y = Math.atan2(CAMP.x - pos.x, CAMP.z - pos.z);
        continue;
      }
      // walk: to the building first, then on to the fire
      if (f.goal && Math.hypot(f.goal.x - pos.x, f.goal.z - pos.z) < 1.8) f.goal = undefined;
      const gx = hunt ? pp.x : f.goal?.x ?? CAMP.x, gz = hunt ? pp.z : f.goal?.z ?? CAMP.z, dx = gx - pos.x, dz = gz - pos.z, dl = Math.hypot(dx, dz) || 1;
      const sw = (f.slow && f.slow > 0 ? 0.7 : 1) * ((f.wslow ?? 0) > 0 ? boltSlow() : 1) * (f.hunter ? 1.3 : 1), step = dt * WALK * sw; let nx = pos.x + dx / dl * step, nz = pos.z + dz / dl * step;
      // houses and buildings are solid (12/16 使用者：夜襲的敵人會穿過房子): turn aside along the wall, keeping one side so it does not dither
      const fr = f.boss ? 1.2 : 0.35;
      if (blocked(nx, nz, 0, fr)) {
        if (f.goal && Math.hypot(f.goal.x - pos.x, f.goal.z - pos.z) < 5) f.goal = undefined; // reached the building it was going for
        const a0 = Math.atan2(dz, dx); let ok = false;
        for (const sd of [f.side ?? (Math.random() < 0.5 ? 1 : -1), -(f.side ?? 1)]) for (const k of [1, 2, 3, 4, 5]) {
          if (ok) break; const a = a0 + sd * k * 0.5, tx = pos.x + Math.cos(a) * step, tz = pos.z + Math.sin(a) * step;
          if (!blocked(tx, tz, 0, fr)) { nx = tx; nz = tz; ok = true; f.side = sd; }
        }
        // boxed in for 2 s (or spawned inside something): walk on through rather than stand there all night
        if (!ok) { f.stuck = (f.stuck ?? 0) + dt; if (f.stuck < 2 && !blocked(pos.x, pos.z, 0, fr)) { nx = pos.x; nz = pos.z; } } else f.stuck = 0;
      } else if (f.side && Math.random() < dt * 0.2) f.side = undefined;
      // no way round: a standing fence on the straight line gets hit until it breaks (ranged raiders still shoot over it above)
      const fence = this.fenceBlock(pos.x, pos.z, nx, nz, f.boss ? 1.4 : 0.6);
      f.c.root.rotation.y = Math.atan2(dx, dz);
      if (fence) {
        if (f.cd <= 0) { f.cd = 1 / f.rate; f.mana = Math.min(99, (f.mana ?? 0) + 25); fence.hp -= f.atk; this.float(new THREE.Vector3(pos.x, 0, pos.z), 1, `${Math.round(f.atk)}`, '#ffb070');
          if (fence.hp < this.fenceMax * (fence.strong ? 2 : 1) * 0.5 && (fence as { look?: string }).look === 'ok') this.buildFenceMesh(fence);
          if (fence.hp <= 0) { // knocked down: the whole segment is gone (rebuild it by day)
            if (fence.g) disposeGroup(fence.g); this.fences.splice(this.fences.indexOf(fence), 1); this.lost.push(fence); this.redrawFences();
            this.ui.toast(`${dirName(angOf(fence.x, fence.z))}的柵欄被打垮了`, '#ff8a7a'); this.saveLayout(); } }
        continue;
      }
      pos.x = nx; pos.z = nz;
      f.cd = Math.max(f.cd, 0.6);
      if (!this.chiefNight && !hunt && fireD(f) <= BREAK_R) {
        const loot = this.ui.breakIn(f.c.name);
        this.thieves.push({ f, loot, t: 8 });
        f.bar.insertAdjacentHTML('afterbegin', `<div class="loot">${this.ui.lootTag(loot)}</div>`); f.bar.classList.add('thief');
      }
    }
  }

  /** directions about to send raiders: the next wave in its last 5 s of waiting (not a flank before its horn), and the
   *  current wave's directions until their first raider is out */
  private cameOut = new Set<number>();
  /** seconds of warning before the next wave comes out: 5, 10 with the watchtower at Lv3 */
  get warnLead() { return (this.towerLv?.() ?? 0) >= 3 && (this.towerOk?.() ?? true) ? 10 : 5; }
  /** Set by the camp: the watchtower is standing (not damaged): its early warning works. */
  towerOk?: () => boolean;
  private warnDirs(): Dir[] {
    const out: Dir[] = [];
    for (const q of this.queue) if (!this.cameOut.has(q.dir.deg) && !out.some(d => d.deg === q.dir.deg)) out.push(q.dir);
    if (!this.queue.length && this.wave < this.plan.length - 1) {
      const nw = this.plan[this.wave + 1], clear = !this.foes.some(f => f.alive);
      const lead = this.warnLead; // 瞭望塔 Lv3: 10 s ahead instead of 5
      if (!nw.flank && ((clear && this.waveT <= lead) || this.waveAge >= (this.rush ? 3 : 45 - lead))) for (const d of nw.dirs) if (!out.some(o => o.deg === d.deg)) out.push(d);
    }
    return out;
  }
  private edgeEls: HTMLDivElement[] = [];
  /** on screen: 「！」 toward where raiders will come out; a red arrow at the edge for each raider off screen */
  private edgeMarks(cam: THREE.Camera, warn: Dir[]) {
    const items: { x: number; z: number; cls: string }[] = this.active ? [
      ...warn.map(d => ({ ...at(d.deg, START_R - 4), cls: 'raidwarn' })),
      ...this.foes.filter(f => f.alive).map(f => ({ x: f.c.root.position.x, z: f.c.root.position.z, cls: f.boss || f.elite ? 'raidarrow big' : 'raidarrow' })),
    ] : [];
    const W = innerWidth, H = innerHeight, M = 44; let n = 0;
    for (const it of items) {
      const v = new THREE.Vector3(it.x, 1, it.z).project(cam);
      let x = v.x, y = v.y; const behind = v.z > 1; if (behind) { x = -x; y = -y; }
      const on = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;
      if (on && it.cls !== 'raidwarn') continue; // a raider in view already has its health bar
      let sx = (x * 0.5 + 0.5) * W, sy = (-y * 0.5 + 0.5) * H, ang = 0;
      if (!on) {
        const cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, k = Math.min((W / 2 - M) / Math.abs(dx || 1e-6), (H / 2 - M) / Math.abs(dy || 1e-6));
        sx = cx + dx * k; sy = cy + dy * k; ang = Math.atan2(dy, dx);
      }
      const el = this.edgeEls[n] ?? (this.edgeEls[n] = Object.assign(document.createElement('div'), { innerHTML: '<i></i>' }));
      if (!el.isConnected) document.body.appendChild(el);
      el.className = it.cls + (on ? ' on' : ''); el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
      (el.firstChild as HTMLElement).style.transform = `rotate(${ang}rad)`; n++;
    }
    for (let i = n; i < this.edgeEls.length; i++) this.edgeEls[i].remove();
  }
  private float(at: THREE.Vector3, h: number, text: string, color: string) {
    const cam = this.battle.cam; if (!cam) return;
    const v = at.clone(); v.y += h + 0.2; v.project(cam);
    const t = Object.assign(document.createElement('div'), { className: 'dmg', textContent: text });
    t.style.color = color; t.style.left = `${(v.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 30}px`; t.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
    this.layer.appendChild(t); setTimeout(() => t.remove(), 900);
  }
}
