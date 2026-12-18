import { logAdd } from '../core/battleLog';
import { lmOn } from '../world/landmarks';
import { subs, TEAM, POST_DAY } from './subs';
import { feedAll, needs } from './feeding';
import { sink, sunkEast, sunkWest } from '../world/sink';
import { Beacons } from './beacons';
import { Roster } from './roster';
import { BeastCard } from './beastCard';
import { baseMat, itemDef, rollDrops } from '../items';
import { DISHES, dishId, knowsRecipe, learnRecipe, offerTier, type Offer } from '../cooking';
import type { Species } from '../creatures/species';
import { iconURL } from './icons';
import { Bag, DISH, Dish } from './bag';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { Stage } from '../core/stage';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { SPECIES } from '../creatures/species';
import type { Battle } from '../battle/battle';
import { addCollider, dropColliders } from '../world/collision';
import { RES_INFO, type Res, type Explore } from '../world/explore';
import type { Terrain } from '../world/terrain';
import type { Wild, Wildlife } from '../world/wildlife';
import { CAMP, biomeAt, zoneAt } from '../world/zones';
import { Nests } from '../world/nests';
import { RainFx, tickPuddles } from '../world/rainFx';
import { WaterFx } from '../world/waterFx';
import { CampBlaze } from './fireFx';
import { Creature } from '../creatures/creature';
import { Lightning, Puddles, WEATHER, rollWeather, weather, isWet, type Weather } from '../world/weather';
import { sfx } from '../core/sfx';
import { BUILDINGS, STYLES, buildInto } from './buildings';
import { WildNight } from './wildnight';
import { JOBS } from './jobs';
import { addBond, grantXp, memberStats, rarOf, roleTag, spById, type Member } from '../battle/battle';
import { CHARM, CHARM_KINDS, charmList, rareName } from '../battle/charms';
import { charmImg, rareImg } from './charmIcons';
import { Defense } from './defense';
import { Placement } from './placement';
import { music } from '../core/music';
import { lordTitle } from '../world/lordTitle';
import { perk } from '../world/heroPerks';
import { BuildCard, BuildPanel, askNight, buildTip, diffLine, short, type BInfo, type UIHost } from './campUI';
import { settings, saveSettings } from '../core/settings';
import { ELEMENT_INFO, RARITY } from '../creatures/species';
import { LAYOUT, segDist } from './defense';
import { tipOnce, tipHold } from './tips';
import { inHouse, HOUSE_SPOTS, type House } from '../world/house';
const { bed: HOUSE_BED, desk: HOUSE_DESK, door: HOUSE_DOOR, stairs: HOUSE_STAIRS, inside: HOUSE_IN } = HOUSE_SPOTS;
import { heightAt } from '../world/height';
import { toast } from '../core/toast';

// Step 4, the camp and the five-day loop. Days are for exploring and gathering, building happens on
// fixed plots around the campfire, and every night wild creatures raid the camp. After night five the
// run is scored.

type Cost = Partial<Record<Res, number>>;
// beast den: how many come along / stay at camp, by den level (0 = not built yet)
const DEN_OUT = [3, 3, 3, 4, 4, 5, 5], DEN_STAY = [2, 4, 8, 12, 16, 20, 24];
/** Highest level per building, and the highest one chapter 1 lets you build. */
const MAX_LV: Record<string, number> = { den: 6, house: 4 };
const CH1_LV: Record<string, number> = { den: 2, house: 1 };
const COSTS: Record<string, Cost[]> = {
  campfire: [{}, { wood: 6, stone: 4 }, { wood: 12, stone: 10, crystal: 2 }],
  den: [{ wood: 6 }, { wood: 12, stone: 8 }, { wood: 20, stone: 14, crystal: 4 }, { wood: 28, stone: 20, crystal: 8 }, { wood: 36, stone: 28, crystal: 12 }, { wood: 45, stone: 36, crystal: 18 }],
  storage: [{ wood: 6 }, { wood: 12, stone: 4 }, { wood: 20, stone: 10 }],
  forge: [{ stone: 8 }, { wood: 8, stone: 12 }, { stone: 15, crystal: 4 }],
  tower: [{ wood: 10 }, { wood: 16, stone: 6 }, { wood: 10, stone: 16, crystal: 3 }],
  farm: [{ wood: 4, berry: 3 }, { wood: 10, berry: 5 }, { wood: 15, stone: 6, berry: 8 }],
  wall: [{ wood: 8 }, { wood: 18 }, { stone: 20, crystal: 2 }],
  // old house (spec 舊屋修復 v1; numbers line: wood 10, stone 15). Lv2+ need chapter 2-4 materials
  house: [{ wood: 10, stone: 15 }],
};
/** Building card rows (camp UI spec table D): label and value at a level, from the numbers the code really uses. */
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** campfire level, for the house card's sleep row (set by Camp) */
let fireLv = 1;
const sleepAt = (house: number) => { const b = [0.5, 0.75, 1][fireLv - 1] ?? 0.5; return b >= 1 ? '100%（營火已回滿）' : pct(Math.min(1, b + (house ? 0.15 : 0))); };
const charmsAt = (l: number) => { const n = CHARM_KINDS.filter(k => CHARM[k].forge <= l).map(k => CHARM[k].name); return !n.length ? '—' : n.length >= CHARM_KINDS.length ? `全部 ${n.length} 種` : n.join('・'); };
const ROWS: Record<string, (l: number) => [string, string][]> = {
  campfire: l => [['睡覺回復', l ? pct([0.5, 0.75, 1][l - 1]) : '—'], ['水屬性契獸工作', '回復 +25%']],
  den: l => [['出營', `${DEN_OUT[l]} 隻`], ['留守', `${DEN_STAY[l]} 隻`]],
  storage: l => [['背包上限', `每樣 ${[20, 40, 60, 99][l]}`], ['每次採集', l ? `+${[0, 1, 1, 2][l]}` : '—']],
  forge: l => [['締約成功率', l ? `+${l * 8}%` : '—'], ['可打護符', charmsAt(l)]],
  tower: l => [['塔周圍視野', l ? `${TOWER_R[l]} m` : '—'], ['遠程高台', `${l} 座`], ['夜襲預警', l >= 3 ? '提早 10 秒' : '提早 5 秒']],
  farm: l => [['每天收成', l ? `漿果 ${[0, 2, 4, 7][l]}` : '—'], ['蜜漿果', l >= 3 ? '每天 1 顆' : l >= 2 ? '每 2 天 1 顆' : '—']],
  house: l => [['修好的部分', ['破損，進不去', '1 樓寢室與書桌', '2 樓書房', '閣樓', '全修好'][l]], ['隊伍睡覺回復', sleepAt(l)], ['一晚被闖營 ≥3 次', l ? '隔天睡覺回復不扣' : '隔天睡覺回復 -25%'], ['前代契約師的日記', `${diaryPages()} / 5 頁`]],
  wall: l => [['可擺柵欄', `${l < 1 ? 6 : LAYOUT.baseSegs + (l >= 2 ? 2 : 0) + (l >= 3 ? 2 : 0)} 段`], ['雷屬性守牆', l ? '每天早上重蓋 1 段被毀的' : '—'], ['每段耐久', `${l >= 3 ? 225 : l >= 2 ? 188 : 150}`]],
};
/** diary pages found: one per lit ruin (old house spec) */
export const diaryPages = () => { try { return Math.min(5, (JSON.parse(localStorage.getItem('bf.ruins') ?? '[]') as string[]).length); } catch { return 0; } };
/** the watchtower's own view radius by level (spec 五之一); halved in fog */
const TOWER_R = [0, 30, 40, 50];
const FIRE_R0 = 8, FIRE_RMAX = 17;
const WHAT: Record<string, string> = {
  house: '上一代契約師住過的舊屋，每章修好一層。修好 1 樓就能進屋睡覺、在書桌讀遺跡找到的日記',
  campfire: '睡覺回復、料理，夜裡要守住它', den: '決定能帶幾隻出營、幾隻留守', storage: '背包每樣能裝多少、每次採集多拿多少',
  forge: '提高締約成功率，用素材打護符', tower: '看得到塔周圍，夜裡敵人會出現在小地圖', farm: '每天早上自動收成漿果（契獸每天都要吃漿果）', wall: '管營地全部柵欄：能擺幾段、每段多耐打',
};
/** how high each building's head mark floats */
const HEAD: Record<string, number> = { house: 3.2, campfire: 1.8, den: 3.2, storage: 2.5, forge: 2.6, tower: 5.2, farm: 1.5, wall: 3.3 };
// plots around the campfire; buildings face the fire
const PLOTS: Record<string, [number, number]> = {
  campfire: [CAMP.x, CAMP.z], den: [CAMP.x - 6, CAMP.z - 3], storage: [CAMP.x + 6, CAMP.z - 3],
  forge: [CAMP.x - 5.5, CAMP.z + 5], farm: [CAMP.x + 5.5, CAMP.z + 5], tower: [CAMP.x, CAMP.z + 8.5], wall: [CAMP.x - 8.5, CAMP.z + 1],
};
const MENUS = ['campfire', 'forge'];
/** buildings the player places (spec: small ones within 10 m of the fire, the tower 6–24 m); the fire and the old house stay put */
const MOVABLE = ['den', 'storage', 'forge', 'farm', 'wall', 'tower'];
const NEAR_R: Record<string, [number, number]> = { tower: [6, 24] };
const near = (id: string) => NEAR_R[id] ?? [3.8, 16];
/** the old starting beasts (not 「new」 for the day-1 goal) */
/** an old save's starters (new saves start with the partner beasts, which never count, so wild 苔甲龜 etc. count there) */
const FIRST = new Set(['emberfox', 'mossshell', 'dawnwing']);
/** not part of the save: the snapshot and its restore leave these alone */
const KEEP = ['bf.snap', 'bf.settings', 'bf.safegfx'];
/** Chapter 1 opens one system a day (planning spec 「第1章 委託與收尾」): the day each building can first be built. */
// numbers AM (12/15): everything one day earlier — posts, fences, beacons and the board on day 2 (POST_DAY)
const UNLOCK_DAY: Record<string, number> = { house: 1, den: 1, storage: 1, tower: 1, farm: 1, wall: 1, forge: 2 };
/** Morning report: what opens today, and who brings it up. */
const OPEN_TODAY: Record<number, string> = {
  2: '今天開放：防守點、柵欄、派駐信標、委託板、鍛造爐與護符（小栗：「我做了一塊板子，大家要幫忙的事都貼這裡！」）',
  4: '今天：鈴姐來到營地，可以找她交換素材（鈴姐：「爐子生火啦，要不要打個護符？」）',
  5: '今天開放：全部（歐拉：「今晚吃頓好的，大家都準備好了。」）',
};
/** Buildings a raider that breaks in can damage (not the fire, den or storage: no kicking beasts out or overflowing the bag). */
const DAMAGEABLE = ['forge', 'tower', 'farm', 'wall'];
type Loot = Partial<Record<Res, number>>;
const MENU_NAME: Record<string, string> = { campfire: '營火料理', forge: '鍛造爐：打護符', den: '契獸小屋：出營／留守' };
const FOOT: Record<string, number> = { campfire: 0, den: 1.6, storage: 1.6, forge: 1.5, tower: 1.1, farm: 0, wall: 1.4 };
// 06–18:00 daytime, 18:00 dusk prep (the clock waits while you are in camp), 18:00–19:30 sunset (slow),
// 19:30–04:30 night, 04:30–06:30 a slow dawn
/** day 1 is shorter (360 s for 06–18:00), the rest 450 s (balance: chapter 1 run on v120) */
const DAY1_SEC = 360;
const DAYS = 6, DAY_SEC = 450, SUNSET_SEC = 60, NIGHT_SEC = 200, DAWN_SEC = 40, PREP_H = 18, NIGHT_H = 19.5, CAMP_R = 14;

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

interface Plot { id: string; x: number; z: number; rot: number; g?: THREE.Group; lights: { l: THREE.PointLight; p: number }[] }

export class Camp {
  lv: Record<string, number>;
  day: number; hour: number;
  over = false;
  private plots: Plot[] = [];
  bag!: Bag;
  beacons!: Beacons;
  roster!: Roster;
  card!: BeastCard;
  private style = STYLES[0];
  private nightStarted = false;
  private clock = document.createElement('div');
  private prompt = document.createElement('div');
  private fade = document.createElement('div');
  private near: Plot | null = null;
  bldCard!: BuildCard;
  panel!: BuildPanel;
  private heads = Object.assign(document.createElement('div'), { className: 'bheads' });
  private headEls = new Map<string, { el: HTMLDivElement; html: string }>();
  private uiT = 0;
  private clockHtml = '';
  private tipCalm = 0;
  /** each plot's grass clearing (follows the building when it moves) */
  private clearing = new Map<string, { x: number; z: number; r: number }>();
  /** a building stands on the ground once built (no empty plots: you pick the spot when you build it) */
  private onGround(id: string) { return id === 'campfire' || id === 'house' || (this.lv[id] ?? 0) > 0; }
  /** set while the player picks where a new building goes */
  private placingNew = ''; private buildNow = false;
  /** the panel opens on this building once (today's newly opened one) */
  private panelFocus = '';
  private openFocus() { const id = ['house', 'den', 'storage', 'forge', 'tower', 'farm', 'wall'].find(k => UNLOCK_DAY[k] === this.day && !(this.lv[k] ?? 0)); this.panelFocus = id ?? ''; return this.panelFocus; }
  /** 「可以蓋○○了（B）」: once per building, in camp by day, when its cost is in the bag */
  private canTold = (() => { try { return new Set(JSON.parse(localStorage.getItem('bf.tip.can') ?? '[]') as string[]); } catch { return new Set<string>(); } })();
  private canBuildNudge() {
    if (!this.inCamp || this.isNight || this.battle.active || this.over || this.panel.open || this.placement?.open) return;
    for (const id of ['storage', 'house', 'den', 'farm', 'tower', 'wall', 'forge']) {
      if (this.canTold.has(id) || (this.lv[id] ?? 0)) continue;
      const i = this.binfo(id); if (i.state !== 'ok' || !this.upNow(i)) continue;
      this.canTold.add(id); try { localStorage.setItem('bf.tip.can', JSON.stringify([...this.canTold])); } catch { /* ignore */ }
      this.toast(`可以${id === 'house' ? '修' : '蓋'}${i.name}了：B`, '#ffe7a0'); return;
    }
  }
  /** rows that glow in the panel: day 1's storehouse goal */
  glowIds() { return this.day === 1 && !(this.lv.storage ?? 0) ? ['storage'] : []; }
  /** the old house (world/house.ts): its look and door follow the level */
  house?: House;
  attachHouse(h: House) { this.house = h; h.setLevel(this.lv.house ?? 0); this.syncNote(); }
  /** tutorial line shown at the top of the goal box (story/tutorial.ts) */
  tutLine?: () => string;
  /** set by the world: read the diary pages at the desk */
  onDiary?: () => void;
  private atBed = false; private atDesk = false;
  private get raidOn() { return this.defense.active && !this.defense.done || this.raiders().length > 0; }
  /** set by the world: show a narration line (Olla's note) */
  onNote?: (text: string) => void;
  private noteMesh?: THREE.Mesh;
  private readNote() {
    this.bldCard.close(); try { localStorage.setItem('bf.house.note', '1'); } catch { /* ignore */ }
    this.onNote?.('門板上釘著一張字條：「這屋子交給你了。第 2 天起找些木頭石頭來修吧。——歐拉」');
  }
  /** Lv0: a paper pinned on the boarded door */
  private syncNote() {
    if (!this.noteMesh) {
      this.noteMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.52), new THREE.MeshBasicMaterial({ color: 0xf0e4c4 }));
      this.noteMesh.position.set(HOUSE_DOOR.x + 0.35, 1.35, -3.88); this.noteMesh.rotation.z = 0.08; this.stage.scene.add(this.noteMesh);
    }
    this.noteMesh.visible = (this.lv.house ?? 0) < 1;
  }
  /** 2 s of building work (scaffolding and flying wood chips), then the new look */
  private houseWork(lv: number) {
    const vb = new VoxelBuilder(new Rng(lv)), [x0, x1, z0, z1] = [3.6, 12.4, -10.4, -3.6];
    for (const x of [x0, (x0 + x1) / 2, x1]) for (const z of [z0, z1]) vb.add(x, 2.6, z, 0.12, 0x9a7a50, { sy: 5.2 });
    for (const z of [z0, z1]) for (const y of [1.2, 2.6, 4]) vb.add((x0 + x1) / 2, y, z, 0.1, 0xb08a58, { sx: x1 - x0, sz: 0.5 });
    for (const x of [x0, x1]) for (const y of [1.2, 2.6, 4]) vb.add(x, y, (z0 + z1) / 2, 0.1, 0xb08a58, { sz: z1 - z0, sx: 0.5 });
    const g = vb.build(this.stage.scene, { cutout: true });
    const mat = new THREE.MeshLambertMaterial({ color: 0xd8b880 }), chips: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
    let t = 0, tap = 0, last = performance.now();
    const tick = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt; tap -= dt;
      if (tap <= 0) { tap = 0.28; sfx('hit'); }
      if (t < 1.8) for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), mat);
        m.position.set(x0 + Math.random() * (x1 - x0), 0.5 + Math.random() * 4, Math.random() < 0.5 ? z1 + 0.1 : z0 - 0.1); this.stage.scene.add(m);
        chips.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3) });
      }
      for (const c of chips) { c.v.y -= 9 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += 0.3; c.m.rotation.y += 0.2; }
      if (t < 2) { requestAnimationFrame(tick); return; }
      for (const c of chips) { c.m.removeFromParent(); c.m.geometry.dispose(); }
      disposeGroup(g); this.house?.setLevel(lv); this.syncNote(); sfx('levelup');
    };
    requestAnimationFrame(tick);
  }
  private enterHouse() {
    if ((this.lv.house ?? 0) < 1) return this.toast('舊屋還沒修好，進不去', '#ffd27a');
    if (this.raidOn) return this.toast('夜襲中不能進屋', '#ff8a7a');
    this.bldCard.close(); this.panel.close();
    this.player.p.x = HOUSE_IN.x; this.player.p.z = HOUSE_IN.z;
  }
  private ruinsLit = 0;
  private tipDone = (() => { try { return localStorage.getItem('bf.tip.build') === '1'; } catch { return true; } })();
  stats = { raidsBeaten: 0, stolen: 0 };
  private watch = false; // the player pressed N: let the sun go down
  night: WildNight;
  defense: Defense;
  placement?: Placement;
  private planDay = 0;
  private planText = '';
  private planShort = '';
  private cheered = false;
  /** break-ins tonight (≥3: the camp is turned over, the next morning is worse) */
  private breaks = 0;
  /** damaged buildings: no effect until repaired with B by day */
  damaged: string[] = [];
  private thieves: { w: Wild; loot: Loot; t: number; tag: HTMLDivElement }[] = [];
  nests: Nests;
  private puddles: Puddles; private rain: RainFx; private water!: WaterFx; private wadeP = new THREE.Vector3(); private blaze?: CampBlaze;
  private lightning = new Lightning(() => sfx('thunder'));
  private shade = 0;
  /** placeholder rain: falling streaks over the screen */
  private rainEl = document.body.appendChild(document.createElement('div'));

  constructor(private stage: Stage, terrain: Terrain, private explore: Explore, private battle: Battle, private wild: Wildlife, private player: { p: THREE.Vector3 }) {
    const saved = store.get('bf.camp', { lv: { campfire: 1 } as Record<string, number>, day: 1, hour: 7, stats: this.stats });
    this.lv = saved.lv; this.day = saved.day; this.hour = saved.hour; this.stats = saved.stats ?? this.stats;
    weather.now = (saved as { weather?: Weather }).weather ?? 'sun';
    this.damaged = (saved as { damaged?: string[] }).damaged ?? []; this.breaks = (saved as { breaks?: number }).breaks ?? 0; this.towerHits = (saved as { towerHits?: number }).towerHits ?? 0;
    for (const b of BUILDINGS) {
      // the watchtower can stand anywhere 6–24 m from the fire (spec 五之一); the others keep their plot for now
      const tw = (saved as { tower?: [number, number] }).tower, pos = (saved as { pos?: Record<string, [number, number]> }).pos ?? {};
      const [x, z] = pos[b.id] ?? (b.id === 'tower' && tw ? tw : PLOTS[b.id]);
      const clr = { x, z, r: b.id === 'campfire' ? 2.6 : (saved.lv[b.id] ?? 0) > 0 ? 3 : 0 }; terrain.clearings.push(clr); this.clearing.set(b.id, clr);
      this.plots.push({ id: b.id, x, z, rot: b.id === 'campfire' ? 0 : Math.atan2(CAMP.x - x, CAMP.z - z), lights: [] });
    }
    // the old house stands where it always did; its plot is the door (not a building site)
    this.plots.push({ id: 'house', x: HOUSE_DOOR.x, z: HOUSE_DOOR.z, rot: 0, lights: [] });
    this.plots.forEach(p => this.build(p));
    // things that hang under the clock (story goal, raid fire bar, placement bar) start where the clock ends
    // The CSS divides --clockb by --ui because those panels are zoomed. Browsers disagree on what CSS zoom does to
    // fixed positions (Safari, older Chrome), so the story goal measures where it really landed and fixes the scale.
    let zk = 1;
    const hang = () => {
      const r = this.clock.getBoundingClientRect(), root = document.documentElement.style, ui = (settings.ui ?? 125) / 100;
      const set = () => { root.setProperty('--clockb', `${Math.round(r.bottom * zk)}px`); root.setProperty('--clockw', `${Math.round(r.width * zk)}px`); };
      set();
      const g = document.querySelector<HTMLElement>('.goal');
      if (!g || g.style.display === 'none') return;
      const t = parseFloat(getComputedStyle(g).top), T = g.getBoundingClientRect().top;
      if (t > 20 && T > 0) { const k = ui / (T / t); if (Math.abs(k - zk) > 0.02) { zk = Math.max(0.5, Math.min(2, k)); set(); } }
    };
    new ResizeObserver(hang).observe(this.clock);
    addEventListener('resize', hang); setInterval(hang, 1000);
    this.clock.className = 'clock'; this.prompt.className = 'prompt'; this.fade.className = 'fade';
    document.body.append(this.clock, this.prompt, this.fade);
    addEventListener('keydown', e => {
      // B anywhere in camp: the 營地建設 panel (it closes itself on B / Esc); F at a building: its card
      if (e.code === 'KeyB' && !this.placement?.open && !this.panel.open && !e.repeat) {
        if (this.over || this.battle.active) return;
        if (Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) > 24) return this.toast('回營地才能開營地建設', '#ffd27a');
        this.bldCard.close(); this.menuEl.remove(); const f = this.panelFocus; this.panelFocus = ''; this.panel.toggle(f || undefined);
      }
      // 營火燒柴 (12/17): from dusk, H at the fire burns one wood (+3 m light, up to 17 m); F still opens the fire card (料理) — 12/17 使用者：料理不見了
      if (e.code === 'KeyH' && !e.repeat && this.near?.id === 'campfire' && (this.hour >= 16 || this.isNight) && !this.defense.nearPost && !this.menuEl.isConnected && !this.bldCard.open && !this.roster.open && !this.over && !this.battle.active && !this.quiet) { this.addWood(); return; }
      if (e.code === 'KeyF' && !e.repeat && this.near && !this.defense.nearPost && !this.defense.card.open && !this.menuEl.isConnected && !this.bldCard.open && !this.roster.open && !this.over && !this.battle.active && !this.quiet) {
        let seen = true; try { seen = localStorage.getItem('bf.house.note') === '1'; } catch { /* ignore */ }
        if (this.near.id === 'house' && (this.lv.house ?? 0) < 1 && !seen) this.readNote(); else this.bldCard.show(this.near.id);
      }
      else if (this.menuEl.isConnected && e.code === 'Escape' && this.forgeFor) { this.forgeFor = undefined; this.menuMsg = ''; this.renderMenu(); }
      else if (this.menuEl.isConnected && (e.code === 'Escape' || e.code === 'KeyF')) this.menuEl.remove();
      else if (this.menuEl.isConnected && e.code === 'Backspace' && this.forgeFor) { this.forgeFor = undefined; this.menuMsg = ''; this.renderMenu(); }
      else if (this.menuEl.isConnected && /^Digit[0-9]$/.test(e.code)) this.pick(e.code === 'Digit0' ? 9 : +e.code.slice(5) - 1);
      if (e.code === 'KeyF' && !e.repeat && this.atDesk && !this.battle.active) this.onDiary?.();
      if (e.code === 'KeyR') this.sleep();
      if (e.code === 'KeyN') this.beginWatch();
    });
    this.defense = new Defense(stage.scene, terrain, battle, explore, player, {
      toast: (t, c) => this.toast(t, c), banner: (t, s) => this.banner(t, s), breakIn: n => this.breakIn(n), recover: l => this.recover(l), lootTag: l => this.lootTag(l),
      buildings: () => this.plots.filter(o => o.id !== 'campfire' && o.id !== 'house' && (this.lv[o.id] ?? 0) > 0).map(o => ({ x: o.x, z: o.z })),
    });
    this.defense.wallLv = () => this.damaged.includes('wall') ? 0 : this.lv.wall ?? 0;
    this.defense.plots = () => this.plots.filter(o => o.id !== 'campfire' && o.id !== 'house' && this.onGround(o.id)).map(o => ({ x: o.x, z: o.z, name: BUILDINGS.find(b => b.id === o.id)?.name }));
    this.defense.towerLv = () => this.lv.tower ?? 0;
    this.defense.towerOk = () => !this.damaged.includes('tower');
    this.defense.wallBuilt = () => this.lv.wall ?? 0;
    { const back = this.defense.trimFences(); if (back) setTimeout(() => this.toast(`沒有圍牆工坊只能擺 6 段柵欄：多的收起來了，木材 +${back}`, '#ffd27a'), 4000); }
    this.defense.syncHigh();
    this.placement = new Placement(stage.scene, stage.camera, stage.renderer.domElement, this.defense, {
      toast: (t, c) => this.toast(t, c), inv: () => `木材 ${this.explore.inv.wood}、石材 ${this.explore.inv.stone}`,
      block: tab => this.placeWhy(tab), whereWhy: (id, x, z) => this.towerWhy(x, z, id), moveTo: (id, x, z) => this.moveTo(id, x, z), label: id => this.moveLabel(id),
      feet: () => this.plots.filter(o => o.id !== 'campfire' && o.id !== 'house' && this.onGround(o.id)).map(o => ({ x: o.x, z: o.z, r: 2.3 })),
    });
    const host: UIHost = {
      ids: ['campfire', 'house', 'den', 'storage', 'forge', 'tower', 'farm', 'wall'],
      info: id => this.binfo(id), inv: () => this.explore.inv,
      upgrade: id => this.doUpgrade(id), repair: id => this.doRepair(id), func: id => this.func(id), move: id => { this.placement?.openMove(id); if (this.placement?.open) tipOnce('move'); },
      near: () => this.near?.id ?? null, placeBlock: () => this.placeWhy(),
      openPlace: t => { this.placement?.openTab(t); if (this.placement?.open) tipOnce(t); }, glow: () => this.glowIds(), posts: () => this.postsInfo(),
      buildPlat: () => { const w = this.placeWhy(); if (w.trim()) return w; const r = this.defense.buildPlatform(); if (!r) this.toast('高台蓋好了', '#ffe7a0'); return r; },
      toast: (t, c) => this.toast(t, c),
    };
    this.bldCard = new BuildCard(host); this.panel = new BuildPanel(host, this.bldCard);
    document.body.appendChild(this.heads);
    this.defense.onBoss = () => this.clearChapter();
    this.defense.onFireOut = () => this.chiefFail();
    // knocked down during the night raid: the fire burns low (posts fight at 70%) and you wake beside it 10 s later
    battle.nightCommand = id => this.defense.command(id);
    battle.onHeroDown = () => { battle.hero.down = 10; this.toast('你倒下了！10 秒後在營火旁醒來', '#ff8a7a'); };
    this.bag = new Bag(explore, battle, (t, c) => this.toast(t, c));
    // the storehouse sets how much of one thing you can carry
    const cap = () => [20, 40, 60, 99][this.lv.storage ?? 0] ?? 99;
    this.bag.cap = cap; explore.cap = cap;
    const loot = (list: Species[], boss = false, lords: boolean[] = [], day = false) => {
      const got = new Map<string, number>(); let lost = 0;
      for (const [i, sp] of list.entries()) for (const [id, n] of rollDrops(sp, boss, !!lords[i])) { if (!day && id.startsWith('ing_')) continue; const k = this.bag.addLoot(id, n); lost += n - k; if (k) got.set(id, (got.get(id) ?? 0) + k); }
      if (lost) this.toast('背包滿了', '#ffb060');
      return [...got].map(([id, n]) => `${itemDef(id).name} +${n}`);
    };
    battle.onDrops = (list, lords) => loot(list, false, lords, true);
    // nest lords (巢主) and the weather
    this.nests = new Nests(stage.scene, wild, terrain); this.nests.day = () => this.day;
    this.puddles = new Puddles(stage.scene); this.puddles.set(this.day); this.rain = new RainFx(stage.scene); this.water = new WaterFx(stage.scene); Creature.wade = (k, x, z, m, s) => this.water.wade(k, x, z, m, s);
    wild.boost = b => weather.now === 'fog' || this.nests.calm(b) ? 2 : 1;
    battle.onCore = sp => { const id = `core_${sp}`, k = this.bag.addLoot(id, 1); if (k) logAdd({ title: '巢主的謝禮', got: [`${itemDef(id).name} +1`], xp: [] }); return k ? itemDef(id).name : ''; };
    battle.onLord = (w, how) => {
      this.nests.down(w, how);
      // AT: kept = no core (it joins, its seal built in); sent home = its core as usual
      if (how === 'contract') { this.toast(`${lordTitle(w.lord!)}成為你的夥伴了！`, '#ffe7a0'); logAdd({ title: `締約巢主：${lordTitle(w.lord!)}`, got: [], xp: [] }); return []; }
      if (how === 'release') {
        const core = `core_${w.c.species.id}`, k = this.bag.addLoot(core, 1);
        logAdd({ title: `${lordTitle(w.lord!)} 回巢`, got: k ? [`${itemDef(core).name} +1`] : [], xp: [] });
        return k ? [`留下了${itemDef(core).name}`] : [];
      }
      const sp = w.c.species, got: string[] = [];
      for (const [id, n] of [[`core_${sp.id}`, 1], [`cr_${sp.element}`, 2], [baseMat(sp), 3]] as [string, number][]) { const k = this.bag.addLoot(id, n); if (k) got.push(`${itemDef(id).name} +${k}`); }
      return [`${lordTitle(w.lord!)} 倒下了！掉落：${got.join('、') || '背包滿了'}`];
    };
    this.beacons = new Beacons(stage.scene, explore, battle, player, {
      toast: (t, c) => this.toast(t, c), isNight: () => this.hour >= PREP_H || this.hour < 6,
      denLv: () => this.lv.den ?? 0, addLoot: (id, n) => this.bag.addLoot(id, n), home: battle.home,
    });
    const spendLoot = (id: string, peek = false) => { if (!(this.bag.loot[id] ?? 0)) return false; if (!peek) this.bag.takeLoot(id); return true; };
    battle.useHoney = peek => spendLoot('honeyberry', peek);
    // contract offerings: berries, 蜜漿果, 烤肉串/晶光茶 (campfire tier), the beast dishes
    battle.offers = () => {
      const L = this.bag.loot, out: Offer[] = [];
      if (explore.inv.berry > 0) out.push({ id: 'berry', icon: 'berry', name: '漿果', tier: 0, n: explore.inv.berry, berry: true, spend: () => explore.spend('berry', 1) });
      if ((L.honeyberry ?? 0) > 0) out.push({ id: 'honeyberry', icon: 'berry', name: '蜜漿果', tier: 0, n: L.honeyberry, berry: true, spend: () => this.bag.takeLoot('honeyberry') });
      for (const d of ['skewer', 'tea'] as Dish[]) if (this.bag.items[d] > 0) out.push({ id: d, icon: d, name: DISH[d].name, tier: 1, n: this.bag.items[d], berry: false, spend: () => this.bag.take(d) });
      for (const d of DISHES) { const k = dishId(d.id); if ((L[k] ?? 0) > 0) out.push({ id: k, icon: d.icon, name: d.name, tier: offerTier(d), n: L[k], berry: false, spend: () => this.bag.takeLoot(k) }); }
      return out;
    };
    this.defense.useFineStone = () => spendLoot('fine_stone');
    this.spendLoot = spendLoot;
    this.roster = new Roster(battle, this.beacons, this);
    this.roster.defs = { posts: () => this.defense.postInfo(), card: this.defense.card, open: () => this.day >= POST_DAY, foeEls: () => this.defense.foeEls(), plan: () => this.planDay === this.day && this.hour >= 16 ? this.planText : '' };
    this.defense.card.onChange = () => { if (this.roster.open) this.roster.render(); };
    this.clock.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-subcfg]')) this.roster.openTab('def'); });
    battle.outMax = () => this.outMax(); battle.stayMax = () => this.stayMax();
    this.defense.openDay = this.beacons.openDay = () => this.day; sink.day = this.day;
    this.defense.extra = d => d >= 6 ? Math.min(3, d - 5) : 0;
    this.card = new BeastCard(battle); this.roster.card = this.card; this.card.bindMouse();
    this.card.move = (m, to) => this.roster.move(m, to);
    this.card.lootCount = id => this.bag.loot[id] ?? 0;
    this.card.changed = () => { if (this.roster.open) this.roster.render(); };
    // a new partner's card: the game waits, and it folds away by itself after 4 s (or any key; a click keeps it open)
    battle.onFresh = m => {
      this.card.show(m, true); battle.paused = true;
      const end = (shut: boolean) => { clearTimeout(t); removeEventListener('keydown', key, true); this.card.box.removeEventListener('pointerdown', grab); battle.paused = false; if (shut && this.card.isOpen) this.card.close(); };
      const key = (e: KeyboardEvent) => { e.stopImmediatePropagation(); e.preventDefault(); end(true); };
      const grab = () => end(false);
      const t = setTimeout(() => end(true), 4000);
      addEventListener('keydown', key, true); this.card.box.addEventListener('pointerdown', grab);
    }; battle.dayNow = () => this.day;
    battle.onRelease = m => {
      this.defense.forget(m);
      const id = baseMat(spById(m.sp)), n = this.bag.addLoot(id, 2);
      if (n) this.toast(`${m.c.name} 留下了 ${itemDef(id).name} +${n}`, '#c8e4ff');
    };
    this.defense.fogShard = () => { if (this.bag.addLoot('fogshard', 1)) this.toast('霧晶 +1', '#c8d8ff'); };
    this.defense.onDrops = (list, boss) => { const t = loot(list, boss); if (t.length) this.toast(t.join('、'), '#c8e4ff'); };
    this.night = new WildNight(stage.scene, wild, explore, battle, player, {
      toast: (t, c) => this.toast(t, c), banner: (t, s) => this.banner(t, s),
      fadeTo: fn => { this.fade.classList.add('on'); setTimeout(() => { fn(); this.fade.classList.remove('on'); }, 600); },
    });
    this.night.useFeather = () => spendLoot('homefeather');
    this.apply();
  }

  private save() { store.set('bf.camp', { lv: this.lv, day: this.day, hour: this.hour, stats: this.stats, damaged: this.damaged, breaks: this.breaks, weather: weather.now, tower: this.towerPlot ? [+this.towerPlot.x.toFixed(2), +this.towerPlot.z.toFixed(2)] : undefined, pos: Object.fromEntries(this.plots.filter(o => MOVABLE.includes(o.id)).map(o => [o.id, [+o.x.toFixed(2), +o.z.toFixed(2)]])), towerHits: this.towerHits }); }

  // ------------------------------------------------------------------ break-ins (a raider reached the fire)
  lootTag(loot: Loot) { return (Object.keys(loot) as Res[]).map(r => `<img src="${iconURL(r, 2)}" alt="">${loot[r]}`).join(' ') || '空手'; }
  private lootText(loot: Loot) { return (Object.keys(loot) as Res[]).map(r => `${RES_INFO[r].name} ${loot[r]}`).join('、'); }
  /** Steals 15% (at least 2) of wood, stone and berries and damages one building. Returns what was taken. */
  breakIn(name: string): Loot {
    const loot: Loot = {};
    for (const r of ['wood', 'stone', 'berry'] as Res[]) { const have = this.explore.inv[r], n = Math.min(have, Math.max(2, Math.ceil(have * 0.15))); if (n > 0) { this.explore.spend(r, n); loot[r] = n; } }
    this.stats.stolen++; this.breaks++; if (Object.keys(loot).length) this.onTheft?.(1);
    const pool = DAMAGEABLE.filter(id => (this.lv[id] ?? 0) > 0 && !this.damaged.includes(id));
    let hit = '';
    if (pool.length) {
      const id = pool[Math.floor(Math.random() * pool.length)]; this.damaged.push(id);
      const p = this.plots.find(o => o.id === id); if (p) this.build(p);
      this.apply(); hit = BUILDINGS.find(b => b.id === id)!.name;
    }
    this.toast(`${name} 闖進營地！偷走 ${this.lootText(loot) || '（沒東西可偷）'}${hit ? `，${hit}受損了` : ''}。8 秒內打倒牠能搶回來`, '#ff8a7a');
    this.save();
    return loot;
  }
  recover(loot: Loot) {
    if (Object.keys(loot).length) this.onTheft?.(-1);
    for (const r of Object.keys(loot) as Res[]) this.explore.give(r, loot[r]!);
    if (Object.keys(loot).length) this.toast(`搶回了 ${this.lootText(loot)}！`, '#9ff0a0');
  }
  private repairCost(id: string): Cost {
    const lv = this.lv[id] ?? 0, base = COSTS[id][lv - 1] ?? {}, c: Cost = {};
    for (const r of Object.keys(base) as Res[]) c[r] = Math.max(1, Math.ceil(base[r]! * 0.3));
    return c;
  }
  /** '' = repaired, otherwise why not */
  private doRepair(id: string): string {
    const p = this.plots.find(o => o.id === id); if (!p || !this.damaged.includes(id)) return '';
    if (this.isNight || this.hour >= PREP_H) return '白天才能修理';
    const cost = this.repairCost(id);
    for (const r of Object.keys(cost) as Res[]) if (this.explore.inv[r] < cost[r]!) return `${RES_INFO[r].name}不夠（差 ${cost[r]! - this.explore.inv[r]}）`;
    for (const r of Object.keys(cost) as Res[]) this.explore.spend(r, cost[r]!);
    this.damaged = this.damaged.filter(o => o !== id); if (id === 'tower') this.towerHits = 0;
    this.build(p); this.apply(); this.save();
    this.toast(`${BUILDINGS.find(b => b.id === id)!.name} 修好了`, '#9ff0a0');
    return '';
  }
  private tickThieves(dt: number) {
    const cam = this.battle.cam;
    for (const o of [...this.thieves]) {
      const done = () => { this.thieves.splice(this.thieves.indexOf(o), 1); o.tag.remove(); };
      // beaten (knocked out or contracted): it is gone from the wild list
      if (!this.wild.list.includes(o.w)) { done(); this.recover(o.loot); continue; }
      if (!o.w.battle) o.t -= dt;
      if (o.t <= 0) { done(); this.wild.release(o.w); o.w.c.dispose(); this.toast(`${o.w.c.name} 帶著物資逃走了`, '#ff8a7a'); continue; }
      if (cam) {
        const v = o.w.c.root.position.clone(); v.y += o.w.c.height + 0.5; v.project(cam);
        o.tag.style.display = v.z < 1 ? '' : 'none';
        o.tag.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      }
    }
  }


  // ------------------------------------------------------------------ buildings
  private build(p: Plot) {
    if (p.id === 'house') { this.house?.setLevel(this.lv.house ?? 0); return; }
    if (p.g) { p.lights.forEach(o => o.l.removeFromParent()); p.lights = []; disposeGroup(p.g); }
    dropColliders(`camp-${p.id}`);
    const lv = this.lv[p.id] ?? 0, vb = new VoxelBuilder(new Rng(9)), b = BUILDINGS.find(x => x.id === p.id)!;
    let lights: { x: number; y: number; z: number; color: number; power: number }[] = [];
    if (lv > 0) lights = buildInto(vb, b, lv, this.style, 7).lights;
    else if (MOVABLE.includes(p.id)) { /* not built yet: nothing on the ground */ }
    else {
      // empty plot: four stakes, a rope and a glowing marker
      for (const [x, z] of [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.1], [1.4, 1.1]]) { vb.add(x, 0.3, z, 0.12, 0x8a5a34, { sy: 0.6 }); vb.add(x, 0.62, z, 0.14, 0xd8c080); }
      for (const [x0, z0, x1, z1] of [[-1.4, -1.1, 1.4, -1.1], [-1.4, 1.1, 1.4, 1.1], [-1.4, -1.1, -1.4, 1.1], [1.4, -1.1, 1.4, 1.1]])
        vb.add((x0 + x1) / 2, 0.5, (z0 + z1) / 2, 0.04, 0xe8d8a0, { sx: Math.abs(x1 - x0) + 0.04, sz: Math.abs(z1 - z0) + 0.04 });
      vb.add(0, 0.05, 0, 0.25, 0xffd27a, { glow: 1.3, sx: 0.5, sz: 0.5, sy: 0.05 });
    }
    p.g = vb.build(this.stage.scene, { cutout: true, tex: true });
    p.g.position.set(p.x, p.id === 'tower' ? heightAt(p.x, p.z) - heightAt(CAMP.x, CAMP.z) : 0, p.z); p.g.rotation.y = p.rot;
    if (p.id === 'campfire') { this.blaze?.dispose(); this.blaze = undefined; if (lv > 0) { this.blaze = new CampBlaze(); this.blaze.obj.position.y = 0.05; p.g.add(this.blaze.obj); } }
    for (const L of lights.slice(0, 2)) {
      const l = new THREE.PointLight(L.color, L.power, 6, 1.4); l.position.set(L.x, L.y, L.z); p.g.add(l);
      p.lights.push({ l, p: L.power });
    }
    if (lv > 0 && this.damaged.includes(p.id)) {
      // damaged: dark smoke puffs rising from it (animated in update)
      const mat = new THREE.MeshBasicMaterial({ color: 0x3a3632, transparent: true, opacity: 0.55, depthWrite: false });
      for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat); s.userData.smoke = i / 5; p.g.add(s); }
    }
    const f = FOOT[p.id];
    if (lv > 0 && f) addCollider(`camp-${p.id}`, p.x - f, p.x + f, p.z - f, p.z + f);
  }

  /** Building levels feed into exploring and fighting. */
  private apply() {
    const L = (id: string) => this.damaged.includes(id) ? 0 : this.lv[id] ?? 0;
    this.explore.revealR = 7; // the hero clears 14 m around them; the tower clears its own circle
    const t = this.towerPlot, tl = L('tower'); if (t && tl) this.explore.revealAt(t.x, t.z, TOWER_R[tl]);
    this.explore.gatherBonus = [0, 1, 1, 2][L('storage')];
    this.battle.contractBonus = L('forge') * 0.08;
  }

  private costText(c: Cost) {
    return (Object.keys(c) as Res[]).map(r => `<span class="${this.explore.inv[r] >= c[r]! ? '' : 'short'}">${RES_INFO[r].name} ${c[r]}</span>`).join(' ') || '免費';
  }

  /** Everything the building card and the panel show about one building. */
  private binfo(id: string): BInfo {
    const b = BUILDINGS.find(x => x.id === id) ?? { name: '舊屋' }, lv = this.lv[id] ?? 0, max = MAX_LV[id] ?? 3, cap = CH1_LV[id] ?? 99;
    fireLv = this.lv.campfire ?? 1;
    const nextLv = lv < max ? lv + 1 : null, now = ROWS[id](lv), nx = nextLv ? ROWS[id](nextLv) : null;
    const rows = now.map(([k, v], n) => [k, v, nx ? nx[n][1] : null] as [string, string, string | null]);
    let state: BInfo['state'] = 'ok', lock: string | undefined;
    const story = lv === 0 ? this.lock(id) : null;
    if (lv > 0 && this.damaged.includes(id)) state = 'hurt';
    else if (lv >= max) state = 'max';
    else if (lv >= cap) { state = 'cap'; lock = `第 1 章最高 Lv${cap}（Lv${lv + 1} 要第 2 章的素材）`; }
    else if (lv === 0 && this.day < (UNLOCK_DAY[id] ?? 1)) { state = 'day'; lock = `第 ${UNLOCK_DAY[id]} 天開放`; }
    else if (story) { state = 'story'; lock = story; }
    else if (cap < max) lock = `第 1 章最高 Lv${cap}`;
    const i: BInfo = { id, name: b.name, lv, max, what: WHAT[id], rows, nextLv, state, lock };
    if (state === 'ok') i.cost = COSTS[id][lv];
    if (state === 'hurt') { i.repair = this.repairCost(id); if (this.isNight || this.hour >= PREP_H) i.repairNote = '白天才能修'; }
    const j = JOBS.find(o => o.id === id), w = this.worker(id);
    if (w && j) i.work = `${w.nick ?? w.c.name} 工作中：${j.effect}`;
    else if (j && lv > 0 && state !== 'hurt') i.workHint = `可派${j.els.map(e => ELEMENT_INFO[e].name).join('／')}屬性留守契獸：${j.effect}`;
    i.move = MOVABLE.includes(id) && lv > 0;
    if (id === 'tower') { if (lv > 0) i.fn = { label: '移動', key: 'F' }; }
    else if (id === 'house') i.fn = lv > 0 ? { label: '進屋', key: 'F' } : { label: '看字條', key: 'F' };
    if (id === 'campfire' && lv > 0 && (this.hour >= 16 || this.isNight)) i.extra = { label: `加柴（木 1）· 光 ${Math.round(this.fireR)}m`, key: 'H', run: () => this.addWood() };
    if (id === 'tower' || id === 'house') { /* set above */ }
    else if (lv > 0) i.fn = id === 'campfire' ? { label: '料理', key: 'F' } : id === 'forge' ? { label: '打護符', key: 'F' } : id === 'den' ? { label: '契獸總覽', key: 'F' } : undefined;
    return i;
  }
  /** can be upgraded right now, resources included (the gold arrow) */
  private upNow(i: BInfo) {
    if (i.state !== 'ok' || short(i.cost, this.explore.inv)) return false;
    const cap = this.explore.cap?.() ?? 99; return !Object.values(i.cost ?? {}).some(n => n! > cap);
  }
  /** '' = built or upgraded, otherwise why not */
  private doUpgrade(id: string): string {
    const p = this.plots.find(o => o.id === id), i = this.binfo(id); if (!p || this.over) return '　';
    if (i.state !== 'ok') return i.lock ?? (i.state === 'max' ? '已經最高等級' : '還不能升級');
    const cost = i.cost!, cap = this.explore.cap?.() ?? 99, lv = i.lv;
    for (const r of Object.keys(cost) as Res[]) if (cost[r]! > cap) return `${RES_INFO[r].name}要 ${cost[r]}，超過背包上限 ${cap}，先升級倉庫`;
    for (const r of Object.keys(cost) as Res[]) if (this.explore.inv[r] < cost[r]!) return `${RES_INFO[r].name}不夠（差 ${cost[r]! - this.explore.inv[r]}）`;
    if (lv === 0 && MOVABLE.includes(id) && !this.buildNow) {
      // pick the spot first: the building goes up where you click (Esc: nothing is spent)
      const why = this.newWhy(); if (why.trim()) return why;
      this.bldCard.close(); this.panel.close(); this.placingNew = id; this.placement?.openMove(id); tipOnce('place'); return '　';
    }
    for (const r of Object.keys(cost) as Res[]) this.explore.spend(r, cost[r]!);
    const oldMax = this.defense.fenceMax;
    this.lv[id] = lv + 1;
    if (id === 'house') this.houseWork(lv + 1); else this.build(p);
    this.apply(); this.save();
    if (id === 'wall') this.defense.rescaleFences(oldMax);
    if (id === 'tower') this.defense.syncHigh();
    sfx('levelup'); if (id !== 'house') setTimeout(() => tipOnce(lv ? 'upgrade' : 'build'), 1500);
    this.toast(`${lv ? '升級' : id === 'house' ? '修好了' : '蓋好了'}：${i.name} Lv${lv + 1}（${diffLine(i, false).replace(/^[^：]*：/, '')}）`, '#ffe7a0');
    if (id === 'tower' && this.defense.platBuildable) setTimeout(() => this.toast('可以多蓋 1 座遠程高台', '#bfe6ff'), 1200);
    return '';
  }
  /** a building's own function from its card */
  private func(id: string) {
    if (id === 'tower') { this.placement?.openMove('tower'); if (this.placement?.open) tipOnce('move'); return; }
    if (id === 'house') return (this.lv.house ?? 0) < 1 ? this.readNote() : this.enterHouse();
    if (id === 'den') { if (!this.roster.open) this.roster.toggle(); }
    else if (MENUS.includes(id)) this.openMenu(id);
  }
  /** why a new building can't be placed now ('' = it can; night is fine, a raid is not) */
  private newWhy() { return this.over ? '　' : this.defense.active && !this.defense.done ? '夜襲中不能蓋建築' : this.battle.active ? '戰鬥中不能蓋' : Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) > 30 ? '回營地才能蓋' : ''; }
  /** why posts and fences can't be placed now ('' = they can) */
  private placeWhy(tab = '') {
    if (tab === 'tower' && this.placingNew) return this.newWhy();
    if (tab === 'tower') return this.over ? '　' : this.defense.active || this.isNight ? '入夜後建築鎖住，天亮才能移動' : this.battle.active ? '戰鬥中不能移動' : Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) > 30 ? '回營地才能移動建築' : '';
    return this.over ? '　' : this.day < POST_DAY ? '第 1 夜由你帶出營隊伍迎擊；防守點和柵欄第 2 天開放' : this.defense.active || this.isNight ? '入夜後防守點和柵欄鎖住，天亮解鎖'
      : this.battle.active ? '戰鬥中不能擺放' : Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) > 24 ? '回營地才能擺放' : '';
  }
  private get towerPlot() { return this.plots.find(o => o.id === 'tower'); }
  /** hits the tower took from raiders passing by (3 = damaged) */
  private towerHits = 0;
  private towerCd = new WeakMap<object, number>();
  /** why the tower can't stand at x,z ('' = it can) */
  private towerWhy(x: number, z: number, id = 'tower') {
    const r = Math.hypot(x - CAMP.x, z - CAMP.z), [r0, r1] = near(id);
    if (r < r0) return `離營火太近（至少 ${r0} 公尺）`;
    if (r > r1) return `離營火太遠（最多 ${r1} 公尺）`;
    const hit = this.plots.find(o => o.id !== id && o.id !== 'house' && this.onGround(o.id) && Math.hypot(o.x - x, o.z - z) < 4.6);
    if (hit) return `壓到${BUILDINGS.find(b => b.id === hit.id)?.name ?? '其他建築'}`;
    if (inHouse(x, z, 2.4)) return '壓到房子';
    if (Math.hypot(x - CAMP.x - 4, z - CAMP.z) < 2.6) return '壓到委託板';
    if (this.defense.slots.some(o => Math.hypot(o.x - x, o.z - z) < 3)) return '壓到防守點';
    if (this.defense.fences.some(f => segDist(f, x, z) < 2)) return '壓到柵欄';
    return '';
  }
  private moveTo(id: string, x: number, z: number) {
    const p = this.plots.find(o => o.id === id); if (!p) return;
    p.x = x; p.z = z; p.rot = Math.atan2(CAMP.x - x, CAMP.z - z);
    const c = this.clearing.get(id); if (c) { c.x = x; c.z = z; c.r = 3; }
    if (!(this.lv[id] ?? 0)) { this.buildNow = true; const why = this.doUpgrade(id); this.buildNow = false; this.placingNew = ''; if (why.trim()) this.toast(why, '#ff8a7a'); return; }
    this.build(p); this.apply(); this.save();
    this.toast(`${this.binfo(id).name}移好了`, '#ffe7a0');
  }
  private moveLabel(id: string): [string, string] {
    const [r0, r1] = near(id);
    const i = this.binfo(id);
    if (!i.lv) return [`蓋${i.name}`, `點地面選位置，放下就蓋（花費 ${this.costText(i.cost ?? {})}）。離營火 ${r0}–${r1} m，不能壓到其他建築、防守點、柵欄`];
    return [`移動${i.name}`, id === 'tower' ? `離營火 ${r0}–${r1} m，不能壓到建築、防守點、柵欄。放越遠看越遠，但放在柵欄外會被路過的敵人打壞`
      : `離營火 ${r0}–${r1} m，不能壓到其他建築、防守點、柵欄。${(this.lv[id] ?? 0) ? '' : '還沒蓋也可以先選好位置。'}`];
  }
  /** raiders passing within 2 m of the tower hit it on the way; the third hit damages it */
  private towerRaid() {
    const p = this.towerPlot; if (!p || !this.defense.active || !(this.lv.tower ?? 0) || this.damaged.includes('tower')) return;
    const now = performance.now();
    for (const f of this.defense.foes) {
      if (!f.alive || Math.hypot(f.c.root.position.x - p.x, f.c.root.position.z - p.z) > 2 + FOOT.tower) continue;
      if ((this.towerCd.get(f) ?? 0) > now) continue;
      this.towerCd.set(f, now + 1500); this.towerHits++; sfx('hit');
      if (this.towerHits >= 3) {
        this.towerHits = 0; this.damaged.push('tower'); this.build(p); this.apply(); this.save();
        this.toast('瞭望塔被打壞了！', '#ff8a7a');
        return;
      }
      this.toast(`${f.c.name} 打了瞭望塔一下（${this.towerHits} / 3）`, '#ffb060'); this.save();
    }
  }
  /** at night, wild creatures inside the tower's circle show on the minimap (raiders already do) */
  private towerDots() {
    const p = this.towerPlot, lv = this.damaged.includes('tower') ? 0 : this.lv.tower ?? 0, out: { x: number; z: number }[] = [];
    this.explore.wildDots = out; // rebuilt every frame (it used to pile onto the raid dots and never clear)
    if (!p || !lv || !(this.isNight || this.hour >= NIGHT_H)) return;
    const R = TOWER_R[lv] / (weather.now === 'fog' ? 2 : 1);
    for (const w of this.wild.list) {
      if (w.raid) continue;
      const q = w.c.root.position; if (Math.hypot(q.x - p.x, q.z - p.z) < R) out.push({ x: q.x, z: q.z });
    }
  }
  private postsInfo() {
    const d = this.defense, who = (s: Defense['slots'][number]) => (s.hero ? '主角' : s.member ? (s.member.nick ?? s.member.c.name) : '空') + ` <small class="psub${subs.count(s.id) ? '' : ' none'}">替補 ${subs.count(s.id)}/2</small>`;
    const up = d.platUp(), allowed = d.platAllowed(), wl = this.damaged.includes('wall') ? 0 : this.lv.wall ?? 0;
    return {
      melee: d.slots.filter(s => s.kind === 'melee').map(s => ({ name: s.name, who: who(s) })),
      high: d.highs.map((s, k) => d.slots.includes(s) ? { name: s.name, who: who(s), state: 'up' as const }
        : k === up && k < allowed ? { name: `高台 ${k + 1}`, who: '', state: 'build' as const }
        : { name: `高台 ${k + 1}`, who: '', state: 'lock' as const, need: k < allowed ? '先蓋前一座' : `瞭望塔 Lv${k + 1}${k ? '後可蓋' : ''}` }),
      platCost: { ...Defense.PLAT_COST },
      fence: { used: d.fences.length, max: d.segBudget(), hp: d.fenceMax, wood: LAYOUT.segWood, wallLv: this.lv.wall ?? 0,
        next: (this.lv.wall ?? 0) < 1 ? '圍牆工坊 Lv1：可擺 10 段（現在 6 段），開放雷屬性契獸守牆（每天早上重蓋 1 段被毀的柵欄）' : wl < 2 ? '圍牆工坊 Lv2：再 +2 段、耐久 ×1.25' : wl < 3 ? '圍牆工坊 Lv3：再 +2 段、耐久 ×1.5' : '' },
    };
  }

  // ------------------------------------------------------------------ day and night
  get isNight() { return this.hour >= NIGHT_H || this.hour < 6; }
  private raiders() { return this.wild.list.filter(w => w.raid && !w.shadow); }
  private get foesLeft() { return this.defense.active ? this.defense.left + (this.defense.done ? 0 : 1) : 0; }
  get inCamp() { return Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) < CAMP_R; }
  /** Dusk prep: at 18:00 the clock waits for you while you are in camp. */
  // the clock no longer waits at dusk: night falls on its own at 19:30 (N skips straight to it)
  private get holding() { return false; }

  /** N: only by the campfire, from 18:00, after a confirm (unless 「不再詢問」 was ticked) */
  private beginWatch() {
    if (this.over || !this.inCamp || this.hour >= NIGHT_H || this.hour < 6 || this.watch || this.battle.active) return;
    if (this.near?.id !== 'campfire') return this.toast('走到營火旁按 N 才能提早入夜', '#ffd27a');
    if (this.hour < PREP_H - 0.01) return this.toast('18:00 以後才能入夜', '#ffd27a');
    const go = () => { if (this.watch || this.hour >= NIGHT_H) return; this.watch = true; this.hour = NIGHT_H - 0.01; this.toast('太陽下山了，準備守夜', '#ffd27a'); };
    if (settings.skipNightAsk) return go();
    askNight(never => { if (never) { settings.skipNightAsk = true; saveSettings(); } go(); });
  }

  /** The boss night is lost when the campfire goes out (numbers line spec E, the user chose "come back next night, no rewind"):
   *  the turtle withdraws, the night ends with one ordinary break-in, and the next morning comes with everything kept.
   *  Tonight is a boss night again, as many times as it takes; scenes and cards already seen don't replay. */
  private fireLost = false;
  private chiefFail() {
    if (this.over || this.fireLost) return;
    this.fireLost = true;
    music.stop(1); music.sting('fireout');
    this.breakIn('森冠巨龜'); // the same penalty as any break-in
    this.banner('營火被撲滅了', '森冠巨龜退回霧裡了，今晚還會再來', true);
    setTimeout(() => {
      this.fade.classList.add('on');
      setTimeout(() => {
        this.hour = 6; this.morning(); this.fireLost = false;
        this.fade.classList.remove('on');
      }, 700);
    }, 2500);
  }
  private startNight() {
    this.nightStarted = true; this.cheered = false; this.onNightStart?.();
    tipHold('raid', '夜襲開始'); // the first night: what is at stake (shown once)
    if (this.planDay !== this.day) this.makePlan();
    // no morning copy for today (old save, or first boot this day): take one now so a loss repeats this night
    try { localStorage.removeItem('bf.snap'); } catch { /* the old rewind copy is no longer used */ }
    this.defense.start();
    this.banner(`第 ${this.day} 夜`, '守住營火！');
  }
  /** set by the world: today's ruin (nearest unlit), how many more can be lit today, how many were lit today */
  ruinDaily?: () => { name: string; left: number; today: number } | null;
  private ruinLine() {
    const r = this.ruinDaily?.(); if (!r) return null;
    if (r.left > 0) return { t: r.left >= 2 ? `今日遺跡 ×2：${r.name}` : `今日遺跡：${r.name}`, done: false };
    return r.today > 0 ? { t: '今日遺跡', done: true } : null;
  }
  /** 營火光照 (12/17, 數值 AQ): 8 m, +3 m a wood up to 17 m, back down 1 m every 60 s */
  fireR = FIRE_R0;
  private addWood() {
    if (this.fireR >= FIRE_RMAX - 0.01) return this.toast('火已經燒得很旺了', '#c9bfae');
    if (this.explore.inv.wood < 1) return this.toast('沒有木材', '#ff8a7a');
    this.explore.spend('wood', 1); this.fireR = Math.min(FIRE_RMAX, this.fireR + 3); sfx('charge');
  }
  /** lit ground at night: the fire (its burning radius), the tower lamp, glowing objects (set by the world) */
  litAt = (x: number, z: number) => {
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < this.fireR) return true;
    const t = this.towerPlot; if (t && (this.lv.tower ?? 0) > 0 && !this.damaged.includes('tower') && Math.hypot(x - t.x, z - t.z) < 8) return true;
    return !!this.glowLit?.(x, z);
  };
  glowLit?: (x: number, z: number) => boolean;
  /** tonight is the boss night (the plan is made at 16:00) */
  get bossTonight() { return this.planDay === this.day && this.defense.bossPlanned; }
  /** a ruin was lit: the last one after 16:00 makes tonight the boss night after all (12/17) */
  replan() { if (this.planDay === this.day && !this.nightStarted && !this.isNight && !this.chapterClear && this.bossReady() && !this.defense.bossPlanned) this.makePlan(); }
  private makePlan() {
    this.planDay = this.day; this.planText = this.defense.planNight(this.day, this.damaged.includes('wall') ? 0 : this.lv.wall ?? 0, this.bossReady() && !this.chapterClear);
    const w = this.worker('tower'), r = this.defense.bossRoute();
    if (w && r) this.planText += `，${w.c.name}看到頭目會從${r}來`;
    this.planShort = this.defense.planShort;
  }
  /** Set by the chapter: the morning after (was there a night, was it held); returns extra report lines. */
  onMorning?: (night: boolean, held: boolean) => string[];
  /** Set by the chapter: night falls. */
  onNightStart?: () => void;
  /** Set by the chapter: supplies were stolen (+1) or won back (−1). */
  onTheft?: (k: number) => void;
  /** 自由模式 (chapter 1 won, keep playing): saved, so a reload keeps it (removed once chapter 2 is in) */
  get freeMode() { try { return localStorage.getItem('bf.free') === '1'; } catch { return false; } }
  set freeMode(v: boolean) { try { if (v) localStorage.setItem('bf.free', '1'); else localStorage.removeItem('bf.free'); } catch { /* ignore */ } }
  private holdT = 0;
  private spendLoot!: (id: string, peek?: boolean) => boolean;
  /** Set by the chapter: the commission board has the player's attention (no camp prompt). */
  quiet = false;
  /** Set by the chapter: rare-charm and campfire-star options at the forge. */
  forgeExtra?: () => { label: string; cost?: Cost; ok?: boolean; run: () => string | void }[];
  /** Set by the chapter: rare-charm options for one beast (equip, re-roll). */
  forgeRare?: (m: Member) => { label: string; cost?: Cost; ok?: boolean; run: () => string | void }[];
  /** The six normal charm kinds for one beast at the forge. */
  private forgeKinds(m: Member) {
    const w = charmList(m), c = w.length, lv = this.lv.forge ?? 0, name = m.nick ?? m.c.name, loot = this.bag.loot;
    const crys = Object.keys(loot).filter(k => k.startsWith('cr_') && loot[k] > 0), crN = crys.reduce((a, k) => a + loot[k], 0);
    return CHARM_KINDS.map(k => {
      const d = CHARM[k], same = w.filter(x => x === k).length, cost: Cost = { stone: Math.ceil((6 + c * 4) * (this.worker('forge') ? 0.75 : 1)), crystal: d.crystal + c * 2 };
      const pure = (c === 1 ? 1 : 0) + (d.loot?.purecrystal ?? 0), need = Object.entries(d.loot ?? {}).filter(([id]) => id !== 'purecrystal');
      const tag = c >= 3 ? '已滿 3 枚' : lv < d.forge ? `鍛造爐 Lv${d.forge}` : same >= 2 ? '已戴 2 枚' : '';
      const lack = [(loot.purecrystal ?? 0) < pure ? `純晶 ${pure}` : '', ...need.filter(([id, n]) => (loot[id] ?? 0) < n).map(([id, n]) => `${itemDef(id).name} ${n}`), (d.anyCr ?? 0) > crN ? `任意屬性結晶 ${d.anyCr}` : ''].filter(Boolean);
      const why = tag || (lack.length ? `缺${lack.join('、')}` : '');
      const extra = [...need.map(([id, n]) => `${itemDef(id).name} ${n}`), pure ? `純晶 ${pure}` : '', d.anyCr ? `任意屬性結晶 ${d.anyCr}` : ''].filter(Boolean).join('、');
      return { label: `${charmImg(k, 24)} <b>${d.name}護符</b>：${d.desc}${tag ? `<em class="tag">${tag}</em>` : ''}<small>${extra ? `另需 ${extra}` : ''}${!tag && lack.length ? `<span class="lack">${extra ? ' · ' : ''}缺${lack.join('、')}</span>` : ''}</small>`, cost, ok: !why, why: why ? `${d.name}護符：${why}` : undefined, cls: tag ? 'off' : 'lack',
        run: () => {
          for (let i = 0; i < pure; i++) this.bag.takeLoot('purecrystal');
          for (const [id, n] of need) for (let i = 0; i < n; i++) this.bag.takeLoot(id);
          for (let i = 0; i < (d.anyCr ?? 0); i++) { const id = Object.keys(loot).filter(x => x.startsWith('cr_') && loot[x] > 0).sort((a, b) => loot[b] - loot[a])[0]; if (id) this.bag.takeLoot(id); }
          m.charms = [...w, k]; m.charm = undefined; this.battle.save(); this.battle.renderParty();
          return `${name} 戴上了${d.name}護符（${c + 1} / 3）`;
        } };
    });
  }
  /** Set by the story: a reason a building can't be built yet (null = free). */
  lock: (id: string) => string | null = () => null;
  /** Set by the story: the chapter boss fell. */
  onClear?: () => void;
  /** Set by the world: true once every ruin on the island is lit. */
  bossReady: () => boolean = () => false;
  chapterClear = (() => { try { return localStorage.getItem('bf.ch1') === '1'; } catch { return false; } })();
  private clearChapter() {
    for (const m of this.battle.party) if (!m.stay || m.post) { addBond(m, 5); if (m.log) m.log.boss++; }
    this.battle.save();
    const wasSunk = sunkEast() || sunkWest();
    this.chapterClear = true; sink.clear = true; try { localStorage.setItem('bf.ch1', '1'); } catch { /* ignore */ }
    if (wasSunk) setTimeout(() => this.toast('島心亮起來了：沉下去的島緣浮回來了', '#ffe7a0'), 9000);
    this.banner('第 1 章 完', '森冠巨龜醒過來了，碎空之眼的光柱接上了天空。始源島恢復了平靜……（晶石 +12）', true);
    // the island heart lights: the prologue partner awakens into its 1st form (story evolution, no items)
    const woke = this.battle.awaken(); if (woke.length) setTimeout(() => woke.forEach((l, i) => setTimeout(() => this.toast(l, '#ffd27a'), i * 1500)), 2500);
    this.onClear?.();
  }

  private sleep() {
    if (this.over) return;
    if (this.near?.id !== 'campfire' && !this.atBed) return; // same range as the campfire prompt, or the old house bed
    if (!this.isNight) return this.toast('入夜後才能睡', '#ffd27a');
    if (this.raiders().length || this.foesLeft) return this.toast('還有夜襲者，先守住這一波', '#ff8a7a');
    if (this.battle.active) return;
    this.fade.classList.add('on');
    // sleep through to sunrise: the morning report comes right after the fade
    setTimeout(() => { if (this.hour >= NIGHT_H || this.hour < 5.97) this.hour = 5.97; this.fade.classList.remove('on'); }, 900);
  }

  private morning() {
    if (this.over) return;
    subs.used.clear();
    // 荒夜過夜: spent the night out in the wild -> the 夜露飯糰 recipe
    if (!this.inCamp && learnRecipe('nightrice')) setTimeout(() => this.toast('學會了「夜露飯糰」', '#ffe7a0'), 2500);
    for (const w of this.raiders()) { this.wild.release(w); w.c.dispose(); }
    // held only if nobody broke in; 3+ break-ins turn the camp over (worse sleep, half the overnight work)
    const held = this.nightStarted && !this.breaks;
    if (held) this.stats.raidsBeaten++;
    if (this.nightStarted && this.breaks) (this.stats as { brokenNights?: number }).brokenNights = ((this.stats as { brokenNights?: number }).brokenNights ?? 0) + 1;
    const nightWas = this.nightStarted;
    const messy = this.breaks >= 3, broke = this.breaks; this.breaks = 0;
    const chiefLost = this.nightStarted && this.defense.chiefNight && !this.defense.chiefDown;
    for (const o of this.thieves) { o.tag.remove(); if (this.wild.list.includes(o.w)) { this.wild.release(o.w); o.w.c.dispose(); } } this.thieves = [];
    this.nightStarted = false; this.watch = false;
    this.night.morning(); this.defense.morning();
    for (const m of this.battle.party) if (m.log && (!m.stay || m.posted || m.away)) m.log.out++;
    this.day++; sink.day = this.day;
    const extra = this.onMorning?.(nightWas, held) ?? [];
    // today's weather: day 1 and the boss night's day are always clear
    weather.now = this.day <= 1 || (this.bossReady() && !this.chapterClear) ? 'sun' : rollWeather();
    this.puddles.set(this.day);
    const berries = this.damaged.includes('farm') ? 0 : [0, 2, 4, 7][this.lv.farm ?? 0];
    if (berries) this.explore.give('berry', berries);
    // 漿果田 Lv2: a 蜜漿果 every other morning, Lv3 every morning
    const fl = this.damaged.includes('farm') ? 0 : this.lv.farm ?? 0, honey = fl >= 3 || (fl >= 2 && this.day % 2 === 0) ? this.bag.addLoot('honeyberry', 1) : 0;
    // what the beasts at home did overnight
    const made: string[] = [], wk = (id: string) => { const w = this.worker(id); return w && messy && Math.random() < 0.5 ? undefined : w; };
    const more = () => perk('home') ? 1 : 0; // 興家: every working beast makes one more
    if (wk('farm')) { const n = 1 + more(); this.explore.give('berry', n); made.push(`${wk('farm')!.c.name} 漿果 +${n}`); }
    if (wk('storage')) { const n = 1 + more(); this.explore.give('stone', n); made.push(`${wk('storage')!.c.name} 石材 +${n}`); }
    if (wk('wall')) { const r = this.defense.repairOne(); if (r) made.push(`${wk('wall')!.c.name} 把${r}重新立起來了`); } else this.defense.forgetLost();
    if (wk('campfire')) made.push(`${wk('campfire')!.c.name} 讓大家睡得更好（回復 +25%）`);
    const heal = Math.max(0, Math.min(1, [0.5, 0.75, 1][(this.lv.campfire ?? 1) - 1] + (wk('campfire') ? 0.25 : 0) + ((this.lv.house ?? 0) >= 1 ? 0.15 : 0)) - (messy && (this.lv.house ?? 0) < 1 ? 0.25 : 0));
    // 每日吃漿果 (12/14): everyone eats before the night's rest is counted (max health depends on it)
    const rar = (m: { sp: string }) => rarOf(m as Member), isP = (m: { sp: string }) => !!spById(m.sp).partner;
    const fed = feedAll(this.battle.party, m => this.defense.slots.some(o => o.member === m), rar, isP, this.day, {
      berry: () => this.explore.inv.berry, spendBerry: () => this.explore.spend('berry', 1),
      honey: () => this.bag.loot.honeyberry ?? 0, spendHoney: () => { this.bag.takeLoot('honeyberry'); },
      dish: id => this.bag.loot[id] ?? 0, spendDish: id => { this.bag.takeLoot(id); },
    });
    const nx = needs(this.battle.party, rar, isP, this.day + 1, id => this.bag.loot[id] ?? 0), tomorrow = nx.berry + nx.fine;
    const nm = (l: { nick?: string; c: { name: string } }[]) => l.map(m => m.nick ?? m.c.name).join('、');
    const fedLine = `契獸吃掉漿果 ${fed.berries}${fed.honey ? `、蜜漿果 ${fed.honey}` : ''}`
      + (fed.hungry.length ? `；不夠吃，${fed.hungry.length} 隻今天餓肚子（${nm(fed.hungry)}）` : '')
      + (fed.half.length ? `；${nm(fed.half)} 只吃到普通漿果，半飽` : '')
      + `。明天要吃 ${tomorrow} 份${nx.fine ? `（其中 ${nx.fine} 份要蜜漿果或料理）` : ''}、存量 漿果 ${fed.left}${fed.honeyLeft ? ` + 蜜漿果 ${fed.honeyLeft}` : ''}`;
    if (fed.half.length && !fed.hungry.length) setTimeout(() => this.toast(`${nm(fed.half)} 只吃到半飽`, '#ffd27a'), 3400);
    if (fed.hungry.length || fed.half.length) setTimeout(() => tipOnce('hunger'), 4200);
    extra.push(fedLine + (fed.dishes.length ? `；${fed.dishes.join('、')}` : ''));
    this.battle.healAll(heal, 0.5);
    this.battle.atkBuff = 1; this.battle.tempContract = 0;
    // bond: a day out together
    // 數值 AR (12/17): a quiet night held (no break-in, not the boss night) +1 to everyone on a post or out with you;
    // a dish breakfast +1 (its favourite +2); the first morning after the contract +1
    const quiet = held && !this.defense.bossPlanned;
    for (const m of this.battle.party) {
      if (!m.stay || m.posted) addBond(m, quiet ? 2 : 1);
      if (m.log && m.log.day === this.day - 1) addBond(m, 1);
      m.posted = false;
    }
    for (const o of fed.meals) addBond(o.m as Member, o.fav ? 2 : 1);
    // 家園守望: beasts left at camp get 30% of what the party out earned yesterday
    if (perk('k_home') && this.battle.dayXp > 0) { const xp = Math.round(this.battle.dayXp * 0.3); for (const m of this.battle.party) if (m.stay && !m.away) extra.push(...grantXp(m, xp)); if (xp) extra.push(`家園守望：留守契獸經驗 +${xp}`); }
    this.battle.dayXp = 0;
    this.battle.save();
    // 介面文字精簡 #4: title, one warning, one row of icons; the full report goes to the 紀錄 (O) page
    const fullLines = [chiefLost ? '森冠巨龜退回霧裡了，今晚還會再來（白天先補強隊伍和柵欄）' : '', nightWas ? (held ? '昨晚守住了營地' : `昨晚營地被闖 ${broke} 次，物資被搶走了一些`) : '', `${WEATHER[weather.now].icon} ${WEATHER[weather.now].line}`, messy ? ((this.lv.house ?? 0) >= 1 ? '營地被翻亂了（昨晚被闖 3 次以上：留守產出減半；有舊屋可睡，回復不扣）' : '營地被翻亂了（昨晚被闖 3 次以上：回復 -25%、留守產出減半）') : '', this.damaged.length ? `受損待修：${this.damaged.map(id => BUILDINGS.find(b => b.id === id)!.name).join('、')}（白天走到旁邊按 F 修理）` : '', `昨晚留守產出：${made.length ? made.join('、') : '沒有（Tab 總覽可以派留守契獸去工作）'}`, berries ? `漿果田收成 +${berries}${honey ? '、蜜漿果 +1' : ''}` : '', `隊伍回復 ${Math.round(heal * 100)}%`, OPEN_TODAY[this.day] ? OPEN_TODAY[this.day] + (this.openFocus() ? '（按 B 查看）' : '') : '', ...extra, this.chapterClear ? '' : this.day === DAYS ? '建議今天打完首領' : this.day > DAYS ? `已超過建議的 ${DAYS} 天` : `建議 ${DAYS} 天內打完，還有 ${DAYS - this.day + 1} 天`].filter(Boolean);
    logAdd({ title: `第 ${this.day} 天早上`, got: fullLines, xp: [], kind: 'event' });
    const warn = [chiefLost ? '森冠巨龜今晚還會再來' : nightWas && !held ? `被闖 ${broke} 次` : '', this.damaged.length ? `${this.damaged.map(id => BUILDINGS.find(b => b.id === id)!.name).join('、')}受損` : '', fed.hungry.length ? `${fed.hungry.length} 隻餓肚子` : ''].filter(Boolean).join(' · ');
    const stone = wk('storage') ? 1 + more() : 0, bGot = berries + (wk('farm') ? 1 + more() : 0);
    const row = [stone ? `石 +${stone}` : '', bGot ? `<i class="berryi"></i> +${bGot}` : '', honey ? `<i class="berryi honey"></i> +1` : '', `回復 ${Math.round(heal * 100)}%`].filter(Boolean).join('　');
    const rl = this.ruinLine(); // 企劃 12/17: today's ruin, same line as the goal box
    this.banner(`第 ${this.day} 天 ${WEATHER[weather.now].icon}`, `${warn ? `<em class="bwarn">${warn}</em><br>` : ''}${rl && !rl.done ? `<b class="bruin">${rl.t}</b><br>` : ''}${row}`);
    this.save();
  }

  // ------------------------------------------------------------------ building menus (F)
  private menuEl = document.createElement('div');
  private menuId = '';
  private menuMsg = '';
  private menuClick = false;
  private opts: { label: string; cost?: Cost; ok?: boolean; cls?: string; sect?: string; /** shown when a greyed row is picked */ why?: string; run: () => string | void }[] = [];
  /** forge: the beast whose charms are being chosen (second step of the menu) */
  private forgeFor?: Member;
  private forgeSel = -1; private forgeFlash = -1;
  /** Set by the chapter: the rare-charm card of one beast, and re-rolling one of its lines. */
  forgeCard?: (m: Member, sel: number, flash: number) => string;
  forgeReroll?: (m: Member, which: number) => string;
  private openMenu(id: string) {
    this.forgeFor = undefined;
    if (!this.menuClick) { this.menuClick = true; this.menuEl.addEventListener('click', e => {
      const t = e.target as HTMLElement, o = t.closest('.opt[data-i]') as HTMLElement | null; if (o) return this.pick(+o.dataset.i!);
      // 巢主之印 card: pick a random line, then re-roll it
      const rl = t.closest('[data-roll]') as HTMLElement | null; if (rl) { this.forgeSel = +rl.dataset.roll!; return this.renderMenu(); }
      if (t.closest('[data-reroll]') && this.forgeFor && this.forgeSel >= 0) { const msg = this.forgeReroll?.(this.forgeFor, this.forgeSel); if (msg) { this.menuMsg = msg; this.forgeFlash = this.forgeSel; this.renderMenu(); this.forgeFlash = -1; } }
    }); }
    this.menuId = id; this.menuMsg = ''; this.menuEl.className = 'menu bmenu'; this.renderMenu(); document.body.appendChild(this.menuEl);
  }
  outMax() { return DEN_OUT[this.lv.den ?? 0] ?? 5; }
  stayMax() { return DEN_STAY[this.lv.den ?? 0] ?? 24; }
  /** The beast working at a building, if its element fits the job. */
  worker(id: string) {
    const j = JOBS.find(o => o.id === id); if (!j || !(this.lv[id] ?? 0) || this.damaged.includes(id)) return undefined;
    return this.battle.party.find(m => m.job === id && m.stay && !m.away && j.els.includes(spById(m.sp).element));
  }
  private renderMenu() {
    const party = this.battle.party, id = this.menuId;
    if (id === 'campfire') this.opts = (['soup', 'skewer', 'tea'] as Dish[]).map(d => ({
      label: `<img class="ico" src="${iconURL(d, 2)}" alt="">${DISH[d].name}：${DISH[d].effect}（背包裡 ${this.bag.items[d]} 份）`,
      cost: d === 'soup' ? { berry: 3 } : d === 'skewer' ? { berry: 2, wood: 1 } : { berry: 2, crystal: 1 },
      run: () => { this.bag.add(d); return `做好了${DISH[d].name}，放進背包（按 I 查看、使用）`; },
    }));
    else if (id === 'forge') this.opts = this.forgeFor ? (() => {
      // 12/14: rare charms (巢主之印, 營火之心) first; under the three normal kinds they sat off-screen and looked lost
      const m = this.forgeFor!, rare: typeof this.opts = this.forgeRare?.(m) ?? [], kinds: typeof this.opts = this.forgeKinds(m);
      if (rare[0]) rare[0] = { ...rare[0], sect: '稀有護符（每隻 1 枚）' };
      if (kinds[0]) kinds[0] = { ...kinds[0], sect: '一般護符（每隻 3 枚）' };
      return [...rare, ...kinds];
    })() : party.filter(m => !m.away).map(m => {
      const w = charmList(m);
      const sp = spById(m.sp), el = ELEMENT_INFO[sp.element], r = RARITY[rarOf(m)], st = memberStats(m);
      return { label: `<b>${m.nick ?? m.c.name}</b> <small class="lv">Lv${m.lv}</small><span class="fchip" style="--c:${el.color}">${el.name}</span><span class="fchip f" style="--c:${r.color}">${r.name}</span>${roleTag(m.sp)}${m.shiny ? '<span class="fshiny">✦異色</span>' : ''}<span class="fst">生命 ${Math.round(st.max)} · 攻擊 ${Math.round(st.atk)} · 防禦 ${Math.round(st.def)}</span> <span class="cicons">${w.map(k => charmImg(k, 18)).join('')}${m.rare ? rareImg(m.rare, 18) : ''}</span>` +
        `<small>一般護符 ${w.length}/3${w.length ? `：${w.map(k => `${CHARM[k].name}（${CHARM[k].desc}）`).join('、')}` : '（還沒戴）'} · 稀有護符：${m.rare ? rareName(m.rare) : '空'}${m.stay ? ' · 留守' : ' · 出營'}</small>`,
        run: () => { this.forgeFor = m; this.forgeSel = -1; this.menuMsg = ''; } };
    });
    else if (id === 'den') {
      const out = party.filter(m => !m.stay).length;
      this.opts = party.map(m => ({
        label: `${m.c.name} Lv${m.lv}：${m.away ? '派駐中' : m.stay ? '留守營地（回復快、可派駐）' : '出營跟隨'}`, ok: m.away ? false : m.stay ? out < this.outMax() : out > 1 && party.filter(o => o.stay).length < this.stayMax(),
        run: () => { m.stay = !m.stay; if (!m.stay) { m.job = undefined; this.defense.forget(m); } this.battle.save(); return `${m.c.name} ${m.stay ? '留在營地' : '跟你出發'}`; },
      }));
    }
    if (id === 'forge' && !this.forgeFor) this.opts.push(...(this.forgeExtra?.() ?? []));
    if (id === 'forge' && this.forgeFor) { this.opts.push({ label: '← 返回契獸清單（Esc）', run: () => { this.forgeFor = undefined; this.menuMsg = ''; } }); }
    // dishes from beast ingredients (cooking spec v1): campfire ones show greyed until the level, recipe ones stay hidden until found
    if (id === 'campfire') {
      const fire = this.lv.campfire ?? 1, inv = this.explore.inv as Record<string, number>;
      const have = (k: string) => k in inv ? inv[k] : (this.bag.loot[k] ?? 0);
      let first = true;
      for (const d of DISHES) {
        if (d.recipe && !knowsRecipe(d.recipe)) continue;
        const mats = Object.entries(d.mats), enough = mats.every(([k, n]) => have(k) >= n), open = fire >= d.fire;
        const list = mats.map(([k, n]) => `<span class="${have(k) >= n ? '' : 'short'}">${k in inv ? ({ berry: '漿果', wood: '木材', stone: '石材', crystal: '晶石' } as Record<string, string>)[k] : itemDef(k).name} ${have(k)}/${n}</span>`).join('、');
        this.opts.push({ sect: first ? '契獸料理（締約供品）' : undefined, label: `<img class="ico" src="${iconURL(d.icon, 2)}" alt="">${d.name}${d.recipe ? '<small class="rcp">食譜</small>' : ''}（背包裡 ${this.bag.loot[dishId(d.id)] ?? 0} 份）<small>${open ? list : `營火 Lv${d.fire} 解鎖`}</small>`, ok: open && enough,
          run: () => { for (const [k, n] of mats) { if (k in inv) this.explore.spend(k as Res, n); else for (let i = 0; i < n; i++) this.bag.takeLoot(k); } this.bag.addLoot(dishId(d.id), 1); return `做好了${d.name}，締約時按 C 就能拿來餵`; } });
        first = false;
      }
    }
    // 島心大餐 (day 5 on): berries 4 + 蜜漿果 + 香木, eaten on the spot: heal, attack +20%, contract +10% until morning
    if (id === 'campfire' && this.day >= 5) {
      const has = (this.bag.loot.honeyberry ?? 0) > 0 && (this.bag.loot.fine_wood ?? 0) > 0;
      this.opts.push({ label: `島心大餐：全隊回復全滿、攻擊 +20%、締約 +10%（到隔天早上，不和烤肉串、晶光茶疊加）<small>漿果 4、蜜漿果 1、香木 1${has ? '' : '（蜜漿果和香木在豐饒點或鈴姐那裡換）'}</small>`, cost: { berry: 4 }, ok: has && this.battle.atkBuff <= 1 && this.battle.tempContract <= 0,
        run: () => { this.spendLoot('honeyberry'); this.spendLoot('fine_wood'); this.battle.healAll(1); this.battle.atkBuff = 1.2; this.battle.tempContract = 0.1; this.battle.renderParty(); return '大家圍著營火吃了一頓島心大餐！'; } });
    }
    const head = id === 'forge' ? (this.forgeFor ? `${this.forgeFor.nick ?? this.forgeFor.c.name}：一般護符最多 3 枚（同種最多 2 枚），稀有護符 1 枚` : '選一隻契獸打護符或換稀有護符') : id === 'campfire' ? '做好的料理會放進背包，想吃的時候再用' : id === 'den' ? `出營 ${party.filter(m => !m.stay).length} / ${this.outMax()} 隻 · 留守 ${party.filter(m => m.stay).length} / ${this.stayMax()} 隻（Tab 總覽可以安排工作）` : '';
    const inv = this.explore.inv, have = (['wood', 'stone', 'berry', 'crystal'] as Res[]).map(r => `${RES_INFO[r].name} ${inv[r]}`).join('　');
    const msg = this.menuMsg ? `<p class="done${this.menuMsg.startsWith('✗') ? ' bad' : ''}">${this.menuMsg}</p>` : '';
    this.menuEl.innerHTML = `<h3>${MENU_NAME[id]}</h3>${head ? `<p>${head}</p>` : ''}${msg}` + this.opts.map((o, i) =>
      `${o.sect ? `<h4 class="sect">${o.sect}</h4>` : ''}<div class="opt ${o.ok === false ? o.cls ?? 'off' : ''}" data-i="${i}"><kbd>${i < 10 ? (i + 1) % 10 : '·'}</kbd>${o.label}${o.cost ? `<small>${this.costText(o.cost)}</small>` : ''}</div>`).join('') +
      (id === 'forge' && this.forgeFor && this.forgeFor.rare ? this.forgeCard?.(this.forgeFor, this.forgeSel, this.forgeFlash) ?? '' : '') +
      `<p class="have">持有：${have}</p><p><kbd>F</kbd> 關閉</p>`;
  }
  private pick(i: number) {
    const o = this.opts[i]; if (!o) return;
    if (o.ok === false) { this.menuMsg = `✗ ${o.why ?? '現在還不能選這一項'}`; this.renderMenu(); return; }
    if (o.cost) {
      for (const r of Object.keys(o.cost) as Res[]) if (this.explore.inv[r] < o.cost[r]!) { this.menuMsg = `✗ ${RES_INFO[r].name} 不夠（需要 ${o.cost[r]}，只有 ${this.explore.inv[r]}）`; this.renderMenu(); return; }
      for (const r of Object.keys(o.cost) as Res[]) this.explore.spend(r, o.cost[r]!);
    }
    const msg = o.run(); if (msg) this.menuMsg = '✓ ' + msg;
    this.renderMenu();
    this.menuEl.classList.remove('mflash'); void this.menuEl.offsetWidth; this.menuEl.classList.add('mflash');
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, time: number, camera: THREE.Camera) {
    // 燈塔 (AN): the campfire lights reach further at night
    if (lmOn('light')) for (const l of this.plots.find(o => o.id === 'campfire')?.lights ?? []) l.l.distance = 9;
    this.card.updateMini(this.wild.list, camera, w => this.battle.unitHp(w));
    if (!this.over && !this.battle.active && !this.holding) {
      const was = this.hour, h0 = this.hour;
      const dawn = h0 >= 4.5 && h0 < 6.5;
      const rate = dawn ? 2 / DAWN_SEC : this.isNight ? 9 / NIGHT_SEC : h0 >= PREP_H ? 1.5 / SUNSET_SEC : 12 / (this.day <= 1 ? DAY1_SEC : DAY_SEC);
      this.hour += dt * rate;
      if (this.hour >= 24) this.hour -= 24;
      // the night waits at 04:30 until the last wave is beaten (at most 90 s, so a boss you can't beat still ends the night)
      // on the boss night the hold lasts up to 3 minutes and the remaining waves hurry, so the boss always shows up
      const chief = this.defense.chiefNight && !this.defense.chiefDown;
      if (this.defense.active && !this.defense.done && this.hour >= 4.5 && this.hour < 6 && this.holdT < (chief ? 180 : 90)) {
        this.hour = 4.5; this.holdT += dt; this.defense.rush = true;
        if (this.holdT <= dt) this.toast(chief ? '天快亮了，森冠巨龜還沒倒下：打倒牠才算守住首領夜' : '天快亮了，但夜襲還沒結束：打完最後一波才會天亮', '#ffd27a');
      }
      if (this.hour < 4.5 || this.hour >= 6) this.holdT = 0;
      if (!this.nightStarted && was < NIGHT_H && this.hour >= NIGHT_H) this.startNight();
      if (was < 6 && this.hour >= 6) this.morning();
      if (was < PREP_H && this.hour >= PREP_H) this.beacons.dusk();
      if (was < 16 && this.hour >= 16 && !this.inCamp) this.toast('噹——16:00，太陽快下山了，該回營地了', '#ffd27a');
      if (Math.floor(was * 4) !== Math.floor(this.hour * 4)) this.save();
    }
    const h = this.hour;
    const dark = this.stage.setTime(h);
    this.night.update(dt, time, dark, this.isNight || h >= 19);
    this.beacons.update(dt, camera);
    const far = Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z);
    this.stage.setGloom(dark * Math.min(1, Math.max(0, (far - 16) / 40)));
    // weather: overcast in rain, thick fog halves how far you see; the glowcap wood is always dim (darker in rain and fog)
    const pp0 = this.player.p, shroom = biomeAt(pp0.x, pp0.z) === 'shroom';
    const shadeT = (weather.now === 'rain' ? 0.25 : weather.now === 'storm' ? 0.38 : 0) + (shroom ? 0.3 + (isWet() || weather.now === 'fog' ? 0.2 : 0) : 0);
    this.shade += (shadeT - this.shade) * Math.min(1, dt * 1.5);
    this.nests.update(pp0, dt);
    this.stage.setWeather(Math.min(0.9, this.shade + (this.nests.inside ? 0.55 : 0)), weather.now === 'fog' && !this.nests.inside ? 2 : 1);
    this.lightning.update(dt);
    // 3D rain and splashes (art line 12/17); the old screen streaks stay off
    this.rain.update(dt, pp0, isWet() && !this.menuEl.isConnected && !this.nests.inside, weather.now === 'storm'); tickPuddles(time, isWet());
    const wm = Math.hypot(pp0.x - this.wadeP.x, pp0.z - this.wadeP.z) > dt * 0.5; this.wadeP.copy(pp0); this.water.wade(this.player, pp0.x, pp0.z, wm, 0.6); this.water.update(dt, time);
    // frogs sit beside the rain puddles
    for (const pd of this.puddles.list) if (!pd.frog && Math.hypot(pd.x - pp0.x, pd.z - pp0.z) < 40) {
      pd.frog = true; this.wild.spawnAt(SPECIES.find(s => s.id === 'bubblefrog')!, zoneAt(pd.x, pd.z).lv[0], pd.x + 2, pd.z + 1);
    }
    if (h >= 16 && !this.isNight && this.planDay !== this.day) this.makePlan();
    this.defense.playerHome = this.inCamp;
    this.placement?.update();
    this.defense.update(dt, time, camera, !this.over && (h >= PREP_H || this.isNight));
    this.towerRaid(); this.towerDots();
    if (this.defense.done && !this.cheered) { this.cheered = true; music.sting('held'); this.toast('守住了！回營火按 R 睡覺', '#9ff0a0'); }
    // the fire burns down: 1 m every 60 s back to 8 m (real seconds, not paused on long boss nights); day resets it
    if (this.hour >= 16 || this.isNight) this.fireR = Math.max(FIRE_R0, this.fireR - dt / 60); else this.fireR = FIRE_R0;
    const fk = (this.fireR - FIRE_R0) / (FIRE_RMAX - FIRE_R0); // 0 at 8 m … 1 at 17 m
    for (const p of this.plots) for (const o of p.lights) {
      o.l.intensity = o.p * (0.3 + dark * 1.6) * (0.9 + Math.sin(time * 13 + p.x) * 0.1) * (p.id === 'campfire' ? 0.75 + fk * 0.9 : 1);
      if (p.id === 'campfire') o.l.distance = (lmOn('light') ? 9 : 6) + fk * 9;
    }
    this.blaze?.update(time, this.damaged.includes('campfire') ? 0 : fk, dark);

    this.tickThieves(dt);
    for (const p of this.plots) p.g?.children.forEach(s => { if (s.userData.smoke === undefined) return; const k = (s.userData.smoke + time * 0.25) % 1; s.position.set(Math.sin(k * 9 + p.x) * 0.4, 1.6 + k * 3, Math.cos(k * 7) * 0.3); s.scale.setScalar(0.6 + k * 1.4); });
    // raiders reaching the fire steal supplies
    for (const w of this.raiders()) {
      if (w.battle) continue;
      if (Math.hypot(w.c.root.position.x - CAMP.x, w.c.root.position.z - CAMP.z) < 2.2) {
        if (this.thieves.some(o => o.w === w)) continue;
        const loot = this.breakIn(w.c.name), p = w.c.root.position, from = w.from ?? { x: p.x + 30, z: p.z };
        // run back out the way it came, 1.5x speed, loot on its head
        w.tx = from.x; w.tz = from.z; w.fast = 1.5;
        const tag = document.createElement('div'); tag.className = 'thief-tag'; tag.innerHTML = this.lootTag(loot); document.body.appendChild(tag);
        this.thieves.push({ w, loot, t: 8, tag });
      }
    }

    if (this.placingNew && !this.placement?.open) this.placingNew = ''; // Esc: the new building was not placed
    // nearest plot / campfire prompt
    const pp = this.player.p;
    let best: Plot | null = null, bd = 3.2;
    // old house: door shut while broken or during a raid (and out you go); inside, the bed, the desk and the sealed stairs
    const hl = this.lv.house ?? 0, raid = this.raidOn, indoor = inHouse(pp.x, pp.z, -0.3);
    this.house?.door(hl >= 1 && !raid);
    if (indoor && raid) { pp.x = HOUSE_DOOR.x; pp.z = HOUSE_DOOR.z + 0.8; this.toast('夜襲來了！你衝出屋外', '#ff8a7a'); }
    this.atBed = indoor && Math.hypot(pp.x - HOUSE_BED.x, pp.z - HOUSE_BED.z) < 1.7;
    this.atDesk = indoor && !this.atBed && Math.hypot(pp.x - HOUSE_DESK.x, pp.z - HOUSE_DESK.z) < 1.6;
    const atStairs = indoor && Math.hypot(pp.x - HOUSE_STAIRS.x, pp.z - HOUSE_STAIRS.z) < 1.6;
    for (const p of this.plots) { if ((indoor && p.id === 'house') || !this.onGround(p.id)) continue; const d = Math.hypot(p.x - pp.x, p.z - pp.z); if (d < bd) { bd = d; best = p; } }
    this.near = best;
    if (this.menuEl.isConnected && best?.id !== this.menuId) this.menuEl.remove();
    if (this.bldCard.open && ((!this.bldCard.remote && best?.id !== this.bldCard.id) || this.battle.active || this.over)) this.bldCard.close();
    if (this.panel.open && (this.battle.active || this.over)) this.panel.close();
    const hp = this.over || this.battle.active ? '' : this.atDesk ? `<b>書桌</b><br><kbd>F</kbd> 讀日記（${diaryPages()} / 5 頁）`
      : this.atBed ? `<b>床</b><br>${this.isNight ? (this.raiders().length || this.foesLeft ? '夜襲者還沒清完' : '<kbd>R</kbd> 睡覺到天亮') : '入夜後可以在這裡睡（<kbd>R</kbd>）'}`
      : atStairs ? '<b>樓梯</b><br>2 樓還沒修好（第 2 章）' : '';
    if (hp) {
      if (this.prompt.innerHTML !== hp) this.prompt.innerHTML = hp;
      const at = this.atDesk ? HOUSE_DESK : this.atBed ? HOUSE_BED : HOUSE_STAIRS, v = new THREE.Vector3(at.x, 1.6, at.z).project(camera);
      this.prompt.style.display = ''; this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    } else this.prompt.style.display = 'none';
    // marks above buildings: a gold arrow when it can be upgraded now, a red 「！」 when damaged; up close the
    // nameplate (name, level, F 查看) and, at the campfire, N / R
    const busy = this.battle.active || this.over, ui = this.bldCard.open || this.panel.open || this.menuEl.isConnected || this.bag.open;
    for (const p of this.plots) {
      let o = this.headEls.get(p.id);
      if (!this.onGround(p.id)) { if (o) o.el.style.display = 'none'; continue; }
      if (!o) { o = { el: Object.assign(document.createElement('div'), { className: 'bhead' }), html: '' }; this.heads.appendChild(o.el); this.headEls.set(p.id, o); }
      const i = this.binfo(p.id), isNear = best === p && !ui && !this.quiet;
      const mark = i.state === 'hurt' ? 'hurt' : this.upNow(i) ? 'up' : '';
      const fire = p.id === 'campfire' ? (this.isNight ? (this.raiders().length || this.foesLeft ? '夜襲者還沒清完' : '<kbd>R</kbd>睡覺到天亮') : this.hour >= PREP_H ? '<kbd>N</kbd>提早入夜' : '') : '';
      const html = busy || Math.hypot(p.x - pp.x, p.z - pp.z) > 45 ? '' : `${mark ? `<i class="bmark ${mark}"></i>` : ''}${isNear ? `<span class="hlabel near"><b>${i.name}</b> ${i.lv ? `Lv${i.lv}` : p.id === 'house' ? '破損' : '空地'}<small><kbd>F</kbd>${p.id === 'campfire' && (this.hour >= 16 || this.isNight) ? `查看・料理 <kbd>H</kbd> 加柴（木 1）${this.fireR > FIRE_R0 + 0.05 ? ` · 光 ${Math.round(this.fireR)}m` : ''}` : '查看'}${fire ? ` · ${fire}` : ''}</small></span>` : ''}`;
      if (html !== o.html) { o.html = html; o.el.innerHTML = html; }
      if (!html) { o.el.style.display = 'none'; continue; }
      const v = new THREE.Vector3(p.x, HEAD[p.id] ?? 3, p.z).project(camera);
      o.el.style.display = v.z < 1 ? '' : 'none';
      o.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    }
    this.uiT -= dt;
    if (this.uiT <= 0) { this.uiT = 0.25; this.bldCard.render(); this.panel.render(); this.canBuildNudge(); }
    // day 2, the first build day: one small card on F and B
    // wait for 4 quiet seconds (no story, banner or fade), so it never lands on the opening scene
    const calm = !this.tipDone && this.inCamp && !this.isNight && !busy && !ui && !document.body.classList.contains('talking') && !document.querySelector('.banner.show, .dlg, .fade.on');
    this.tipCalm = calm ? this.tipCalm + dt : 0;
    if (calm && this.tipCalm > 4) {
      this.tipDone = true; try { localStorage.setItem('bf.tip.build', '1'); } catch { /* ignore */ } buildTip();
    }

    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 10) * 10;
    const left = this.raiders().length + (this.defense.active ? this.defense.left : 0);
    const farM = Math.round(far);
    const goal = this.over ? '' : this.night.inWild ? '荒夜：<kbd>T</kbd> 點火把（木材 2）· <kbd>H</kbd> 歸巢羽回營（晶石 1）'
      : this.isNight ? (left ? `夜襲 ${left} 隻 · 守住營火` : '回營火按 <kbd>R</kbd> 睡覺')
      : this.holding ? `今晚 ${this.planShort} · 好了到營火旁按 <kbd>N</kbd>`
      : h >= 16 ? (this.inCamp ? `今晚 ${this.planShort} · 19:30 入夜` : `太陽快下山了，回營地（還有 ${farM} 公尺）`) : '白天：探索、採集、蓋建築';
    // day 1: three goals to steer the first day (no reward), ticked as they are done, gone on day 2
    let goals = '';
    const tut = this.over ? '' : this.tutLine?.() ?? '';
    // 每日重點 (企劃 12/17): today's ruin on top of the goal box, ticked green once lit (day 1 has it in its own goals)
    const rl = this.day > 1 && !this.over && !this.isNight ? this.ruinLine() : null;
    if (rl) goals = `<div class="goals"><span class="${rl.done ? 'ok rday' : 'rday'}">${rl.done ? '✓' : '◆'} ${rl.t}</span></div>`;
    if (this.day === 1 && !this.over) {
      if (this.uiT >= 0.24) this.ruinsLit = (() => { try { return (JSON.parse(localStorage.getItem('bf.ruins') ?? '[]') as string[]).length; } catch { return 0; } })();
      const g: [string, boolean][] = [['點亮第 1 座遺跡', this.ruinsLit > 0],
        ['締約 1 隻', this.battle.party.some(m => !spById(m.sp).partner && !(this.battle.party.some(o => spById(o.sp).partner) ? false : FIRST.has(m.sp)))], ['蓋倉庫', (this.lv.storage ?? 0) > 0]];
      goals = `<div class="goals"><b>第一天目標</b>${g.map(([t, ok]) => `<span class="${ok ? 'ok' : ''}">${ok ? '✓' : '□'} ${t}</span>`).join('')}</div>`;
    }
    // 每日吃漿果: from 16:00, tomorrow morning's bill under the clock (red when the stock won't cover it)
    let feedLn = '';
    if (h >= 16 && !this.isNight && !this.over) {
      const nx = needs(this.battle.party, m => rarOf(m as Member), m => !!spById(m.sp).partner, this.day + 1, id => this.bag.loot[id] ?? 0);
      const berry = this.explore.inv.berry, honey = this.bag.loot.honeyberry ?? 0, short = berry + honey < nx.berry + nx.fine;
      feedLn = `<span class="feedln${short ? ' bad' : honey < nx.fine ? ' warn' : ''}" title="明早要吃 ${nx.berry + nx.fine} 份（有 ${berry + honey}）。每隻 1 份，Lv5、Lv10 各 +1，少見以上 +1；稀有以上要吃蜜漿果或料理（只吃普通漿果算半飽 −15%）。沒吃到的當天攻擊、最大生命 −15%，連續兩天 −30%"><i class="berryi"></i> ${berry + honey} / ${nx.berry + nx.fine}${nx.fine ? ` <i class="berryi honey"></i> ${honey} / ${nx.fine}` : ''}</span>`;
      if (this.day === 1 && !document.querySelector('.dlg, .tipcard.once')) tipOnce('feed');
      else if (nx.fine && !document.querySelector('.dlg, .tipcard.once')) tipOnce('rare');
    }
    // 指定替補: at dusk, how many posts have no sub (click: the 防守配置 tab)
    let subLn = '';
    if (h >= 16 && !this.isNight && !this.over && this.inCamp && this.day >= POST_DAY) { const n = this.defense.bare(); if (n) subLn = `<span class="subln" data-subcfg title="${n} 個防守點沒有替補，點一下配置">⚠ 替補 ${n}</span>`; }
    if (h >= PREP_H && !this.isNight && !this.over && this.inCamp && this.day >= POST_DAY && !document.querySelector('.dlg, .tipcard.once')) tipOnce('subs');
    const clk = `<b>第 ${this.day}${this.day <= DAYS && !this.chapterClear ? ` / ${DAYS}` : ''} 天</b>${this.freeMode ? '<em class="ch2">第 2 章製作中</em>' : ''} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${this.isNight ? '☾' : this.holding ? '⏸' : ''} <span class="wx" title="${WEATHER[weather.now].line}">${WEATHER[weather.now].icon} ${WEATHER[weather.now].name}</span><span>${goal}</span>${feedLn}${subLn}${tut ? `<div class="goals tut">${tut}</div>` : goals}`;
    if (clk !== this.clockHtml) { this.clockHtml = clk; this.clock.innerHTML = clk; }
  }

  /** 12/14: banners queue up instead of stacking (the night title and 「第 1 / 5 波」 used to land on top of each other) */
  private bannerAt = 0;
  private banner(title: string, sub: string, long = false) {
    const now = performance.now(), dur = long ? 8200 : 3200, wait = Math.max(0, this.bannerAt - now);
    this.bannerAt = now + wait + dur;
    setTimeout(() => {
      const b = document.createElement('div'); b.className = 'banner big show' + (long ? ' long' : ''); b.innerHTML = `<b>${title}</b><span>${sub}</span>`;
      document.body.appendChild(b); setTimeout(() => b.remove(), dur);
    }, wait);
  }
  toast(text: string, color: string) {
    toast(text, color);
  }
}
