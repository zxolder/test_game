import * as THREE from 'three';
import { Rng } from '../core/rng';
import { Stage } from '../core/stage';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { SPECIES } from '../creatures/species';
import type { Battle } from '../battle/battle';
import { addCollider, dropColliders } from '../world/collision';
import { RES_INFO, type Res, type Explore } from '../world/explore';
import type { Terrain } from '../world/terrain';
import type { Wildlife } from '../world/wildlife';
import { CAMP } from '../world/zones';
import { BUILDINGS, STYLES, buildInto } from './buildings';

// Step 4, the camp and the five-day loop. Days are for exploring and gathering, building happens on
// fixed plots around the campfire, and every night wild creatures raid the camp. After night five the
// run is scored.

type Cost = Partial<Record<Res, number>>;
const COSTS: Record<string, Cost[]> = {
  campfire: [{}, { wood: 6, stone: 4 }, { wood: 12, stone: 10, crystal: 2 }],
  den: [{ wood: 8 }, { wood: 15, stone: 6 }, { wood: 20, stone: 12, crystal: 2 }],
  storage: [{ wood: 6 }, { wood: 12, stone: 4 }, { wood: 20, stone: 10 }],
  forge: [{ stone: 8 }, { wood: 8, stone: 12 }, { stone: 15, crystal: 4 }],
  tower: [{ wood: 10 }, { wood: 16, stone: 6 }, { wood: 10, stone: 16, crystal: 3 }],
  farm: [{ wood: 4, berry: 3 }, { wood: 10, berry: 5 }, { wood: 15, stone: 6, berry: 8 }],
  wall: [{ wood: 8 }, { wood: 18 }, { stone: 24, crystal: 2 }],
};
const EFFECT: Record<string, string[]> = {
  campfire: ['睡覺回復隊伍 50% 體力', '睡覺回復 75%', '睡覺回復全部體力'],
  den: ['隊伍上限 5 隻', '隊伍上限 6 隻', '隊伍上限 7 隻'],
  storage: ['每次採集 +1', '每次採集 +1', '每次採集 +2'],
  forge: ['締約成功率 +8%', '締約成功率 +16%', '締約成功率 +24%'],
  tower: ['小地圖視野變大', '視野再變大', '視野最大，夜襲提早預警'],
  farm: ['每天早上收成 2 漿果', '每天 4 漿果', '每天 7 漿果'],
  wall: ['夜襲少 1 隻', '夜襲少 2 隻', '夜襲少 3 隻'],
};
// plots around the campfire; buildings face the fire
const PLOTS: Record<string, [number, number]> = {
  campfire: [CAMP.x, CAMP.z], den: [CAMP.x - 6, CAMP.z - 3], storage: [CAMP.x + 6, CAMP.z - 3],
  forge: [CAMP.x - 5.5, CAMP.z + 5], farm: [CAMP.x + 5.5, CAMP.z + 5], tower: [CAMP.x, CAMP.z + 8.5], wall: [CAMP.x - 8.5, CAMP.z + 1],
};
const FOOT: Record<string, number> = { campfire: 0, den: 1.6, storage: 1.6, forge: 1.5, tower: 1.1, farm: 0, wall: 1.4 };
const DAYS = 5, DAY_SEC = 240, NIGHT_SEC = 120;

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
  private style = STYLES[0];
  private nightStarted = false;
  private clock = document.createElement('div');
  private prompt = document.createElement('div');
  private fade = document.createElement('div');
  private near: Plot | null = null;
  private stats = { raidsBeaten: 0, stolen: 0 };

  constructor(private stage: Stage, terrain: Terrain, private explore: Explore, private battle: Battle, private wild: Wildlife, private player: { p: THREE.Vector3 }) {
    const saved = store.get('bf.camp', { lv: { campfire: 1 } as Record<string, number>, day: 1, hour: 7, stats: this.stats });
    this.lv = saved.lv; this.day = saved.day; this.hour = saved.hour; this.stats = saved.stats ?? this.stats;
    for (const b of BUILDINGS) {
      const [x, z] = PLOTS[b.id];
      terrain.clearings.push({ x, z, r: b.id === 'campfire' ? 2.6 : 3 });
      this.plots.push({ id: b.id, x, z, rot: b.id === 'campfire' ? 0 : Math.atan2(CAMP.x - x, CAMP.z - z), lights: [] });
    }
    this.plots.forEach(p => this.build(p));
    this.clock.className = 'clock'; this.prompt.className = 'prompt'; this.fade.className = 'fade';
    document.body.append(this.clock, this.prompt, this.fade);
    addEventListener('keydown', e => {
      if (e.code === 'KeyB') this.upgrade();
      if (e.code === 'KeyR') this.sleep();
    });
    this.apply();
  }

  private save() { store.set('bf.camp', { lv: this.lv, day: this.day, hour: this.hour, stats: this.stats }); }

  // ------------------------------------------------------------------ buildings
  private build(p: Plot) {
    if (p.g) { p.lights.forEach(o => o.l.removeFromParent()); p.lights = []; disposeGroup(p.g); }
    dropColliders(`camp-${p.id}`);
    const lv = this.lv[p.id] ?? 0, vb = new VoxelBuilder(new Rng(9)), b = BUILDINGS.find(x => x.id === p.id)!;
    let lights: { x: number; y: number; z: number; color: number; power: number }[] = [];
    if (lv > 0) lights = buildInto(vb, b, lv, this.style, 7).lights;
    else {
      // empty plot: four stakes, a rope and a glowing marker
      for (const [x, z] of [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.1], [1.4, 1.1]]) { vb.add(x, 0.3, z, 0.12, 0x8a5a34, { sy: 0.6 }); vb.add(x, 0.62, z, 0.14, 0xd8c080); }
      for (const [x0, z0, x1, z1] of [[-1.4, -1.1, 1.4, -1.1], [-1.4, 1.1, 1.4, 1.1], [-1.4, -1.1, -1.4, 1.1], [1.4, -1.1, 1.4, 1.1]])
        vb.add((x0 + x1) / 2, 0.5, (z0 + z1) / 2, 0.04, 0xe8d8a0, { sx: Math.abs(x1 - x0) + 0.04, sz: Math.abs(z1 - z0) + 0.04 });
      vb.add(0, 0.05, 0, 0.25, 0xffd27a, { glow: 1.3, sx: 0.5, sz: 0.5, sy: 0.05 });
    }
    p.g = vb.build(this.stage.scene, { cutout: true });
    p.g.position.set(p.x, 0, p.z); p.g.rotation.y = p.rot;
    for (const L of lights.slice(0, 2)) {
      const l = new THREE.PointLight(L.color, L.power, 6, 1.4); l.position.set(L.x, L.y, L.z); p.g.add(l);
      p.lights.push({ l, p: L.power });
    }
    const f = FOOT[p.id];
    if (lv > 0 && f) addCollider(`camp-${p.id}`, p.x - f, p.x + f, p.z - f, p.z + f);
  }

  /** Building levels feed into exploring and fighting. */
  private apply() {
    const L = (id: string) => this.lv[id] ?? 0;
    this.explore.revealR = 7 + L('tower') * 2;
    this.explore.gatherBonus = [0, 1, 1, 2][L('storage')];
    this.battle.maxParty = 4 + L('den');
    this.battle.contractBonus = L('forge') * 0.08;
  }

  private costText(c: Cost) {
    return (Object.keys(c) as Res[]).map(r => `<span class="${this.explore.inv[r] >= c[r]! ? '' : 'short'}">${RES_INFO[r].name} ${c[r]}</span>`).join(' ') || '免費';
  }

  private upgrade() {
    const p = this.near; if (!p || this.over) return;
    const lv = this.lv[p.id] ?? 0; if (lv >= 3) return;
    const cost = COSTS[p.id][lv];
    for (const r of Object.keys(cost) as Res[]) if (this.explore.inv[r] < cost[r]!) return this.toast(`${RES_INFO[r].name} 不夠`, '#ff8a7a');
    for (const r of Object.keys(cost) as Res[]) this.explore.spend(r, cost[r]!);
    this.lv[p.id] = lv + 1;
    this.build(p); this.apply(); this.save();
    const b = BUILDINGS.find(x => x.id === p.id)!;
    this.toast(`${lv ? '升級' : '蓋好了'}：${b.name} Lv${lv + 1}（${EFFECT[p.id][lv]}）`, '#ffe7a0');
  }

  // ------------------------------------------------------------------ day and night
  private get isNight() { return this.hour >= 20 || this.hour < 6; }
  private raiders() { return this.wild.list.filter(w => w.raid); }

  private startNight() {
    this.nightStarted = true;
    const wallLv = this.lv.wall ?? 0, n = Math.max(1, this.day + 1 - wallLv);
    const rng = new Rng(this.day * 977 + 3), a0 = rng.range(0, 6.28);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i - n / 2) * 0.35, r = 24 + rng.range(0, 4);
      const lo = this.day <= 2 ? 1 : this.day <= 4 ? 1 : 2, lv = Math.min(4, lo + (rng.next() < 0.4 ? 1 : 0) + (this.day === DAYS && i === 0 ? 1 : 0));
      const w = this.wild.spawn(rng.pick(SPECIES), lv, CAMP.x + Math.cos(a) * r, CAMP.z + Math.sin(a) * r);
      w.tx = CAMP.x + Math.cos(a) * 1.5; w.tz = CAMP.z + Math.sin(a) * 1.5;
    }
    const dir = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'][Math.round(((a0 % 6.283) / 6.283) * 8) % 8];
    this.banner(`第 ${this.day} 天 · 夜晚`, `${n} 隻野生契獸從${(this.lv.tower ?? 0) >= 3 ? dir + '方' : '黑暗中'}靠近營地，回營地守住營火`);
  }

  private sleep() {
    if (this.over) return;
    const atFire = Math.hypot(this.player.p.x - CAMP.x, this.player.p.z - CAMP.z) < 3;
    if (!atFire) return;
    if (this.hour < 18 && this.hour >= 6) return this.toast('天黑一點再休息（18:00 以後）', '#ffd27a');
    if (this.raiders().length) return this.toast('還有夜襲者在附近，先擊退牠們', '#ff8a7a');
    this.fade.classList.add('on');
    setTimeout(() => { this.morning(); this.fade.classList.remove('on'); }, 900);
  }

  private morning() {
    for (const w of this.raiders()) { this.wild.release(w); w.c.dispose(); }
    if (this.nightStarted) this.stats.raidsBeaten++;
    this.nightStarted = false;
    if (this.day >= DAYS) { this.day++; this.hour = 7; this.save(); this.summary(); return; }
    this.day++; this.hour = 6.5;
    const berries = [0, 2, 4, 7][this.lv.farm ?? 0];
    if (berries) this.explore.give('berry', berries);
    const heal = [0.5, 0.75, 1][(this.lv.campfire ?? 1) - 1];
    this.battle.healAll(heal);
    this.banner(`第 ${this.day} 天`, [berries ? `漿果田收成 +${berries}` : '', `隊伍回復 ${Math.round(heal * 100)}%`, this.day === DAYS ? '最後一天了' : `還有 ${DAYS - this.day + 1} 天`].filter(Boolean).join(' · '));
    this.save();
  }

  private summary() {
    this.over = true;
    const total = Object.values(this.lv).reduce((a, b) => a + b, 0);
    const party = this.battle.party, best = Math.max(...party.map(m => m.lv));
    const score = total * 100 + party.length * 150 + party.reduce((a, m) => a + m.lv * 50, 0) + this.stats.raidsBeaten * 120 - this.stats.stolen * 40;
    const el = document.createElement('div'); el.className = 'summary';
    el.innerHTML = `<h2>五天過去了</h2>
      <div class="sgrid"><div><b>${party.length}</b>隻契獸</div><div><b>Lv${best}</b>最高等級</div><div><b>${total}</b>建築等級合計</div><div><b>${this.stats.raidsBeaten}</b>次守夜</div></div>
      <p>${party.map(m => `${m.c.name} Lv${m.lv}`).join('、')}</p>
      <div class="score">評分 ${score}</div>
      <div class="btns"><button data-a="again">再玩一輪</button><button data-a="free">繼續自由探索</button></div>`;
    document.body.appendChild(el);
    el.querySelector('[data-a=again]')!.addEventListener('click', () => {
      try { Object.keys(localStorage).filter(k => k.startsWith('bf.')).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
      location.reload();
    });
    el.querySelector('[data-a=free]')!.addEventListener('click', () => { el.remove(); this.over = false; this.freeMode = true; });
  }
  private freeMode = false;

  // ------------------------------------------------------------------ per frame
  update(dt: number, time: number, camera: THREE.Camera) {
    if (!this.over && !this.battle.active) {
      const was = this.hour;
      this.hour += dt * (this.isNight ? 10 / NIGHT_SEC : 14 / DAY_SEC);
      if (this.hour >= 24) this.hour -= 24;
      if (!this.nightStarted && was < 20 && this.hour >= 20 && (this.day <= DAYS || this.freeMode)) this.startNight();
      if (this.isNight === false && was < 6 && this.hour >= 6) this.morning();
      if (Math.floor(was * 4) !== Math.floor(this.hour * 4)) this.save();
    }
    // light: dusk 17–20, night 19.5–21 in, 5–6.5 out
    const h = this.hour;
    const night = h >= 19.5 ? Math.min(1, (h - 19.5) / 1.5) : h < 5 ? 1 : h < 6.5 ? 1 - (h - 5) / 1.5 : 0;
    const dusk = h >= 17 && h < 21 ? Math.sin(((h - 17) / 4) * Math.PI) : h >= 5 && h < 7 ? Math.sin(((h - 5) / 2) * Math.PI) * 0.6 : 0;
    this.stage.setDaylight(night, dusk);
    for (const p of this.plots) for (const o of p.lights) o.l.intensity = o.p * (0.35 + night * 1.4) * (0.9 + Math.sin(time * 13 + p.x) * 0.1);

    // raiders reaching the fire steal supplies
    for (const w of this.raiders()) {
      if (w.battle) continue;
      if (Math.hypot(w.c.root.position.x - CAMP.x, w.c.root.position.z - CAMP.z) < 2.2) {
        const lost: string[] = [];
        for (const r of ['wood', 'berry'] as Res[]) { const n = Math.ceil(this.explore.inv[r] * 0.25); if (n) { this.explore.spend(r, n); lost.push(`${RES_INFO[r].name} -${n}`); } }
        this.wild.release(w); w.c.dispose(); this.stats.stolen++;
        this.toast(`夜襲者偷走了物資 ${lost.join(' ')}`, '#ff8a7a');
      }
    }

    // nearest plot / campfire prompt
    const pp = this.player.p;
    let best: Plot | null = null, bd = 3.2;
    for (const p of this.plots) { const d = Math.hypot(p.x - pp.x, p.z - pp.z); if (d < bd) { bd = d; best = p; } }
    this.near = best;
    if (best && !this.battle.active && !this.over) {
      const lv = this.lv[best.id] ?? 0, b = BUILDINGS.find(x => x.id === best!.id)!;
      const lines = [`<b>${b.name}${lv ? ` Lv${lv}` : '（空地）'}</b>`];
      if (lv < 3) lines.push(`<kbd>B</kbd> ${lv ? '升級' : '建造'}：${this.costText(COSTS[best.id][lv])}<br><small>${EFFECT[best.id][lv]}</small>`);
      else lines.push('<small>已經是最高等級</small>');
      if (best.id === 'campfire') lines.push(`<kbd>R</kbd> 睡覺到隔天早上${this.hour >= 6 && this.hour < 18 ? '（18:00 以後）' : ''}`);
      const v = new THREE.Vector3(best.x, 2.4, best.z).project(camera);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = lines.join('<br>');
    } else this.prompt.style.display = 'none';

    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 10) * 10;
    const left = this.raiders().length;
    const goal = this.over ? '' : this.isNight ? (left ? `夜襲 ${left} 隻 · 守住營火` : '可以回營火按 R 睡覺') : h >= 17 ? '快天黑了，回營地準備' : '白天：探索、採集、蓋建築';
    this.clock.innerHTML = `<b>第 ${Math.min(this.day, DAYS)} / ${DAYS} 天</b> ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${this.isNight ? '☾' : '☀'}<span>${goal}</span>`;
  }

  private banner(title: string, sub: string) {
    const b = document.createElement('div'); b.className = 'banner big show'; b.innerHTML = `<b>${title}</b><span>${sub}</span>`;
    document.body.appendChild(b); setTimeout(() => b.remove(), 3200);
  }
  private toast(text: string, color: string) {
    const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
    t.style.color = color; document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
  }
}
