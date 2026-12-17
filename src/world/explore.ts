import { noteDrop } from '../battle/result';
import { drawFlankMark } from '../camp/fenceArt';
import { drawRaidWarn, drawRaidFoe } from '../camp/raidArt';
import { sunk, sunkEast, sunkWest, SINK_R } from './sink';
import { heightAt } from './height';
import * as THREE from 'three';
import { Rng, seedOf } from '../core/rng';
import { VoxelBuilder, boxGeo, disposeGroup } from '../core/voxel';
import { CATS, LAYER, drawIcon, iconCanvas, type IconId, type MapMark } from './mapIcons';
import { ELEMENT_INFO } from '../creatures/species';
import { iconURL } from '../camp/icons';
import { HOUSE } from './house';
import { CHUNK, Terrain, dirtness, forestness } from './terrain';
import type { Wildlife } from './wildlife';
import { BIOMES, CAMP, RINGS, biomeAt, waterAt, zoneAt } from './zones';
import { inside } from './island';
import { shrineBonus } from './landmarks';
import { lordTitle } from './lordTitle';
import { perk } from './heroPerks';
import { gradeOf } from '../battle/aptitude';
import { toast } from '../core/toast';

// Step 2, exploration: resource nodes to gather, a minimap with fog of war, name plates on
// nearby wild creatures, and a banner when you cross into a new region.

export type Res = 'wood' | 'stone' | 'berry' | 'crystal';
/** Nest marker: three claw slashes on a dark disc. */
function claw(c: CanvasRenderingContext2D, x: number, z: number, k: number, color: string) {
  c.save(); c.translate(x, z); c.scale(k, k);
  c.fillStyle = '#1a120cdd'; c.beginPath(); c.arc(0, 0, 7, 0, 7); c.fill();
  c.strokeStyle = color; c.lineWidth = 1.8; c.lineCap = 'round';
  for (const o of [-3, 0, 3]) { c.beginPath(); c.moveTo(o - 2, -4); c.quadraticCurveTo(o + 1, 0, o + 1.5, 4.5); c.stroke(); }
  c.restore();
}
export const RES_INFO: Record<Res, { name: string; color: string }> = {
  wood: { name: '木材', color: '#c08a52' },
  stone: { name: '石材', color: '#b8b6ae' },
  berry: { name: '漿果', color: '#e8445a' },
  crystal: { name: '晶石', color: '#9d7cff' },
};

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

/** 豐饒點 marker (art spec rich-node-spec, 2026-12-03): a 0.45 m crown of five thin shards (0.04 m voxels: gold base,
 * resource-colour body, pale tip) floating 0.9 m over the node with a glowing core, 4 rising motes and 6 unlit sprouts at 1 m.
 * It stays when the spot is taken: gold and still while a beacon works it, grey once hand-gathered today. */
const RV = 0.04, rbox = boxGeo;
interface RichMark { g: THREE.Group; crown: THREE.Group; motes: THREE.Group; ring: THREE.Group; shard: THREE.MeshLambertMaterial[]; core: THREE.MeshBasicMaterial; col: THREE.Color; state: string }
function richMark(hex: string): RichMark {
  const col = new THREE.Color(hex), g = new THREE.Group(), crown = new THREE.Group(), motes = new THREE.Group(), ring = new THREE.Group();
  const lam = (c: THREE.Color) => new THREE.MeshLambertMaterial({ color: c, emissive: c.clone().multiplyScalar(0.35), transparent: true });
  const base = lam(new THREE.Color(0xd8a840)), body = lam(col.clone()), tip = lam(col.clone().lerp(new THREE.Color(0xffffff), 0.55));
  const vox = (p: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, s = RV) => { const b = new THREE.Mesh(rbox, m); b.scale.setScalar(s); b.position.set(x, y, z); p.add(b); };
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2, sh = new THREE.Group(); sh.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16); sh.rotation.set(-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3);
    vox(sh, base, 0, 0, 0); vox(sh, body, 0, RV, 0); vox(sh, body, 0, RV * 2, 0); if (i % 2 === 0) vox(sh, body, 0, RV * 3, 0); vox(sh, tip, 0, RV * (i % 2 ? 3 : 4), 0);
    crown.add(sh);
  }
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; vox(crown, base, Math.cos(a + 0.6) * 0.12, -RV, Math.sin(a + 0.6) * 0.12); }
  const core = new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.3), transparent: true });
  vox(crown, core, 0, RV, 0, RV * 2);
  const mote = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.9), transparent: true });
  for (let i = 0; i < 4; i++) vox(motes, mote, 0, 0, 0);
  const sprout = new THREE.MeshLambertMaterial({ color: col.clone().lerp(new THREE.Color(0x5c8a32), 0.5) });
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = new THREE.Mesh(rbox, sprout); b.scale.set(0.05, 0.1, 0.05); b.position.set(Math.cos(a), 0.05, Math.sin(a)); ring.add(b); }
  g.add(crown, motes, ring);
  return { g, crown, motes, ring, shard: [base, body, tip], core, col, state: '' };
}

interface Node { id: string; type: Res; x: number; z: number; g: THREE.Group; amount: number; pop: number; rich?: boolean }

// 豐饒點: about ten fixed rich spots across the island (2–3 per ring, crystal ones only in the outer ring),
// plus one beside every lit ruin. Only these take a dispatch beacon. Hand-gathering one gives double and it
// grows back the next day. Ordinary nodes can only be gathered by hand.
// Placed by eco-zone (planning spec): wood in 苔語林 / 螢菇林, stone in 雷石荒原 / 碎空之緣, berries on the camp
// slope and in 鏡湖溪谷, crystal only at the rim. `b` is the compass bearing in degrees (north = -z, clockwise).
const RICH_BASE: { type: Res; r: number; a: number }[] = ([
  { type: 'berry', r: 26, b: 120 }, { type: 'berry', r: 28, b: 20 }, { type: 'wood', r: 46, b: 262 },
  { type: 'wood', r: 64, b: 248 }, { type: 'stone', r: 64, b: 108 }, { type: 'berry', r: 64, b: 186 },
  { type: 'wood', r: 100, b: 305 }, { type: 'stone', r: 126, b: 12 }, { type: 'crystal', r: 128, b: 80 }, { type: 'crystal', r: 128, b: 228 },
] as { type: Res; r: number; b: number }[]).map(o => ({ type: o.type, r: o.r, a: (o.b - 90) * Math.PI / 180 }));
/** the fixed rich spots (landmark placement keeps clear of them) */
export const richBase = () => RICH_BASE.map(b => ({ x: CAMP.x + Math.cos(b.a) * b.r, z: CAMP.z + Math.sin(b.a) * b.r }));
interface RichSpec { id: string; type: Res; x: number; z: number; amount: number }

function buildNode(type: Res, rng: Rng): THREE.Group {
  const vb = new VoxelBuilder(rng), g = new THREE.Group();
  if (type === 'wood') {
    for (let i = 0; i < 3; i++) {
      const y = 0.09 + (i === 2 ? 0.16 : 0), z = i === 2 ? 0 : (i - 0.5) * 0.2;
      for (let x = -0.4; x <= 0.4; x += 0.16) vb.add(x, y, z, 0.16, rng.pick([0x7a5432, 0x6a4628, 0x8a6038]));
      vb.add(0.48, y, z, 0.12, 0xc9a06a);
    }
  } else if (type === 'stone') {
    for (let i = 0; i < 6; i++) { const s = rng.range(0.14, 0.26); vb.add(rng.range(-0.25, 0.25), s / 2 + (i > 3 ? 0.15 : 0), rng.range(-0.25, 0.25), s, rng.pick([0xa09e96, 0x8a8880, 0xb4b2a8])); }
  } else if (type === 'berry') {
    for (let x = -0.3; x <= 0.3; x += 0.12) for (let y = 0.06; y <= 0.42; y += 0.12) for (let z = -0.3; z <= 0.3; z += 0.12) {
      const d = Math.hypot(x, (y - 0.2) * 1.4, z); if (d > 0.34 || d < 0.18) continue;
      vb.add(x, y, z, 0.12, rng.pick([0x3f7a2a, 0x4a8a30, 0x356a24]));
    }
    for (let i = 0; i < 7; i++) { const a = rng.range(0, 6.28), y = rng.range(0.15, 0.4); vb.add(Math.cos(a) * 0.32, y, Math.sin(a) * 0.32, 0.08, 0xe8344a, { glow: 1.1 }); }
  } else {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7, lean = 0.12 * i, h = rng.range(0.3, 0.6);
      for (let y = 0.05; y < h; y += 0.08) vb.add(Math.cos(a) * (0.06 + y * lean), y, Math.sin(a) * (0.06 + y * lean), 0.1 * (1 - y / h * 0.5), y > h * 0.6 ? 0xd8c8ff : 0x9d7cff, { glow: 1.6 });
    }
  }
  vb.build(g);
  // a small glowing gem bobbing above every node so it reads through tall grass
  const gem = new THREE.Mesh(boxGeo, gemMat(type));
  gem.scale.setScalar(0.11); gem.rotation.set(0.6, 0, 0.6); gem.position.y = 0.95; gem.name = 'gem';
  g.add(gem); g.scale.setScalar(1.45);
  return g;
}
/** The gem material is shared, so take the gem off before freeing the node. */
function dropNode(nd: { g: THREE.Group }) { nd.g.getObjectByName('gem')?.removeFromParent(); disposeGroup(nd.g); }
const gemMats = new Map<Res, THREE.Material>();
function gemMat(t: Res) {
  if (!gemMats.has(t)) gemMats.set(t, new THREE.MeshBasicMaterial({ color: new THREE.Color(RES_INFO[t].color).multiplyScalar(2.2) }));
  return gemMats.get(t)!;
}

/** 島心衰退: the sunk halves of the outer ring, darkened with a jagged red crack along the edge. */
function drawSunk(c: CanvasRenderingContext2D, cx: number, cz: number, pxPerM: number) {
  const halves: [number, number][] = [];
  if (sunkEast()) halves.push([-Math.PI / 2, Math.PI / 2]);
  if (sunkWest()) halves.push([Math.PI / 2, Math.PI * 1.5]);
  for (const [a0, a1] of halves) {
    const r0 = SINK_R * pxPerM, r1 = 140 * pxPerM;
    c.fillStyle = 'rgba(70,68,66,0.6)'; c.beginPath(); c.arc(cx, cz, r1, a0, a1); c.arc(cx, cz, r0, a1, a0, true); c.closePath(); c.fill();
    // jagged crack along the edge: dark 2 px with a 1 px violet seam (art spec)
    const crack = () => { c.beginPath(); for (let k = 0; k <= 40; k++) { const a = a0 + (a1 - a0) * k / 40, r = r0 + ((k * 7919) % 5 - 2) * pxPerM * 1.2; const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (k) c.lineTo(x, z); else c.moveTo(x, z); } c.stroke(); };
    c.strokeStyle = '#1a1612'; c.lineWidth = 2.5; crack(); c.strokeStyle = '#6a4aa0'; c.lineWidth = 1; crack();
    c.strokeStyle = '#1a1612'; c.lineWidth = 1.5;
    // a few cracks running outward
    for (let k = 1; k < 6; k++) { const a = a0 + (a1 - a0) * k / 6; c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cz + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a + 0.03) * (r0 + 8 * pxPerM), cz + Math.sin(a + 0.03) * (r0 + 8 * pxPerM)); c.lineTo(cx + Math.cos(a - 0.02) * (r0 + 16 * pxPerM), cz + Math.sin(a - 0.02) * (r0 + 16 * pxPerM)); c.stroke(); }
  }
}

export class Explore {
  private nodes = new Map<string, Node>();
  private chunksDone = new Set<string>();
  private taken = new Set<string>(store.get<string[]>('bf.taken', []));
  readonly inv: Record<Res, number> = { wood: 0, stone: 0, berry: 0, crystal: 0, ...store.get('bf.inv', {}) };
  private near: Node | null = null;
  /** Day each rich spot was last hand-gathered (it grows back the day after). */
  private richDay: Record<string, number> = store.get('bf.rich', {});
  private richPos = new Map<string, { x: number; z: number }>();
  /** Set by the world: today's day number, the ruins, and whether a beacon sits on a rich spot. */
  day: () => number = () => 1;
  ruinSpots: () => { x: number; z: number; lit: boolean }[] = () => [];
  busy: (id: string) => boolean = () => false;
  /** Set by camp buildings: watchtower widens the revealed circle, storage adds to every gather. */
  revealR = 7;
  gatherBonus = 0;
  // fog of war: 1 px = 2 m, centred on the camp
  private mapC = document.createElement('canvas');
  private mapX = this.mapC.getContext('2d')!;
  private revealed = new Set<number>(store.get<number[]>('bf.fog', []));
  private fogDirty = 0;
  private mini: HTMLCanvasElement;
  private ui: HTMLDivElement;
  private prompt: HTMLDivElement;
  private banner: HTMLDivElement;
  private plates = document.createElement('div');
  private plateEls = new Map<object, HTMLDivElement>();
  private zoneName = '';
  private revealT = 0;

  constructor(private scene: THREE.Scene, private terrain: Terrain, private wild: Wildlife) {
    this.mapC.width = this.mapC.height = 512;
    this.mapX.fillStyle = '#0d1116'; this.mapX.fillRect(0, 0, 512, 512);
    for (const k of this.revealed) this.paintCell(k % 512, Math.floor(k / 512));
    const box = document.createElement('div'); box.className = 'explore';
    box.innerHTML = '<canvas class="mini" width="180" height="180"></canvas><div class="zone"></div><div class="inv"></div>';
    document.body.appendChild(box);
    this.mini = box.querySelector('canvas')!;
    this.ui = box;
    this.prompt = Object.assign(document.createElement('div'), { className: 'prompt' });
    this.banner = Object.assign(document.createElement('div'), { className: 'banner' });
    this.plates.className = 'labels';
    document.body.append(this.prompt, this.banner, this.plates);
    addEventListener('keydown', e => {
      if (e.code === 'KeyF') this.gather();
      if (e.code === 'KeyM') this.toggleBig();
      if (e.code === 'Escape' && this.big.isConnected) this.toggleBig();
    });
    this.big.className = 'bigmap';
    this.big.innerHTML = '<header><h3>始源島</h3><small>只畫出走過的地方 · 滑鼠移到圖示上看名稱 · <kbd>M</kbd> 或 <kbd>Esc</kbd> 關閉</small></header><div class="mapbody"><canvas width="640" height="640"></canvas><div class="legend"></div></div><div class="maptip" style="display:none"></div>';
    this.big.querySelector('canvas')!.addEventListener('pointermove', e => this.hoverBig(e));
    this.renderInv();
  }

  // ------------------------------------------------------------------ resources
  private spawnChunk(cx: number, cz: number) {
    const rng = new Rng(seedOf(cx, cz, 41)), n = rng.int(2, 5);
    for (let i = 0; i < n; i++) {
      const id = `${cx},${cz},${i}`;
      const x = cx * CHUNK + rng.range(1.5, CHUNK - 1.5), z = cz * CHUNK + rng.range(1.5, CHUNK - 1.5);
      const zone = zoneAt(x, z), roll = rng.next(), b = zone.biome;
      // each zone leans to its own material: woods give wood, the dry and rocky east and rim give stone
      const [pw, pb] = b === 'moss' || b === 'shroom' ? [0.6, 0.8] : b === 'thunder' || b === 'rim' ? [0.1, 0.2] : b === 'lake' ? [0.35, 0.75] : [0.45, 0.7]; // fewer berry bushes (balance, chapter 1 run on v119)
      const type: Res = roll < (b === 'rim' ? 0.3 : zone.tier >= 1 ? 0.03 + zone.tier * 0.03 : 0) ? 'crystal'
        : rng.next() < pw ? 'wood' : rng.next() < (pb - pw) / (1 - pw) ? 'berry' : 'stone';
      if (this.taken.has(id) || !this.terrain.isOpen(x, z) || Math.hypot(x - CAMP.x, z - CAMP.z) < 8) continue;
      const g = buildNode(type, rng);
      g.position.set(x, heightAt(x, z), z); g.rotation.y = rng.range(0, 6.28);
      this.scene.add(g);
      this.nodes.set(id, { id, type, x, z, g, amount: type === 'crystal' ? 1 : rng.int(2, 4), pop: 0 });
    }
  }

  private richSpecs(): RichSpec[] {
    const out: RichSpec[] = RICH_BASE.map((b, i) => {
      let r = b.r; const ax = Math.cos(b.a), az = Math.sin(b.a);
      while (r > 20 && inside(CAMP.x + ax * r, CAMP.z + az * r) < 10) r -= 4;
      const x = CAMP.x + ax * r, z = CAMP.z + az * r;
      return { id: `rich${i}`, type: b.type, x, z, amount: (b.type === 'crystal' ? 1 : 3) + (shrineBonus(this.day()) && biomeAt(x, z) === 'moss' ? 1 : 0) }; // 古樹祠 (AN)
    });
    this.ruinSpots().forEach((s, i) => { if (s.lit) out.push({ id: `richR${i}`, type: i % 2 ? 'stone' : 'crystal', x: s.x + 4, z: s.z + 1, amount: i % 2 ? 2 : 1 }); });
    return out;
  }
  private richReady(id: string) { return (this.richDay[id] ?? -1) < this.day() && !this.busy(id); }
  /** Rich spots appear when their ground is loaded, nudged off trees, and come back the day after a hand gather. */
  private spawnRich(inRange: (cx: number, cz: number) => boolean) {
    for (const r of this.richSpecs()) {
      if (this.nodes.has(r.id) || !inRange(Math.floor(r.x / CHUNK), Math.floor(r.z / CHUNK)) || !this.richReady(r.id)) continue;
      if (!this.terrain.loadedChunks().some(c => c.key === this.terrain.keyOf(r.x, r.z))) continue;
      let pos = this.richPos.get(r.id);
      if (!pos) {
        const rng = new Rng(seedOf(Math.round(r.x), Math.round(r.z), 77)); pos = { x: r.x, z: r.z };
        for (let t = 0; t < 16 && !this.terrain.isOpen(pos.x, pos.z); t++) pos = { x: r.x + rng.range(-4, 4), z: r.z + rng.range(-4, 4) };
        this.richPos.set(r.id, pos);
      }
      const g = buildNode(r.type, new Rng(7)); g.scale.setScalar(2.2);
      g.position.set(pos.x, heightAt(pos.x, pos.z), pos.z); this.scene.add(g);
      this.nodes.set(r.id, { id: r.id, type: r.type, x: pos.x, z: pos.z, g, amount: r.amount, pop: 0, rich: true });
    }
  }

  private marks = new Map<string, RichMark>();
  /** Rich-spot crowns: built within 45 m, motes and sprouts only within 25 m, the crown fades out by 40 m. */
  private tickMarks(time: number, p: THREE.Vector3) {
    for (const r of this.richSpecs()) {
      const q = this.richPos.get(r.id) ?? r, d = Math.hypot(q.x - p.x, q.z - p.z);
      let mk = this.marks.get(r.id);
      if (d > 48) { if (mk) { disposeGroup(mk.g); this.marks.delete(r.id); } continue; }
      if (!mk) { mk = richMark(RES_INFO[r.type].color); this.marks.set(r.id, mk); this.scene.add(mk.g); }
      const y = heightAt(q.x, q.z); mk.g.position.set(q.x, y, q.z);
      const state = this.busy(r.id) ? 'post' : (this.richDay[r.id] ?? -1) >= this.day() || sunk(r.x, r.z) ? 'empty' : 'ready';
      if (state !== mk.state) {
        mk.state = state;
        const [base, body, tip] = mk.shard, gold = new THREE.Color(0xe8b048), grey = new THREE.Color(0x8a8680);
        const tint = state === 'post' ? gold : state === 'empty' ? grey : null;
        body.color.copy(tint ?? mk.col); tip.color.copy(tint ? tint.clone().lerp(new THREE.Color(0xffffff), 0.4) : mk.col.clone().lerp(new THREE.Color(0xffffff), 0.55));
        base.color.set(state === 'empty' ? 0x6a6660 : 0xd8a840);
        for (const m of mk.shard) m.emissive.copy(m.color).multiplyScalar(state === 'empty' ? 0 : 0.35);
        mk.core.color.copy(state === 'empty' ? grey.clone().multiplyScalar(0.8) : (tint ?? mk.col).clone().lerp(new THREE.Color(0xffffff), 0.3));
      }
      // a ready spot carries a node 2.2x its size; the crown floats 0.9 m over it
      const fade = Math.max(0, Math.min(1, (40 - d) / 6));
      mk.crown.visible = fade > 0; for (const m of [...mk.shard, mk.core]) m.opacity = fade;
      mk.crown.position.y = 1.6 + (state === 'ready' ? Math.sin(time * 2 + q.x) * 0.05 : 0);
      if (state === 'ready') mk.crown.rotation.y = time * 1.1;
      const near = d < 25;
      mk.motes.visible = near && state !== 'empty'; mk.ring.visible = near && state === 'ready';
      if (mk.motes.visible) mk.motes.children.forEach((m, i) => { const t = (time * 0.3 + i / 4) % 1, a = i * 1.57 + time * 0.5; m.position.set(Math.cos(a) * 0.35, 1.1 + t * 1.2, Math.sin(a) * 0.35); m.scale.setScalar(RV * (1 - t * 0.7)); });
    }
  }

  /** The rich spot you stand at, for posting a beacon there. It disappears until the beacon is packed up. */
  takeNear(): { type: Res; amount: number; x: number; z: number; node: string } | null {
    const nd = this.nearNode; if (!nd) return null;
    nd.pop = 0.001;
    return { type: nd.type, amount: nd.amount, x: nd.x, z: nd.z, node: nd.id };
  }
  /** Only rich spots take a beacon. */
  get nearNode() { return this.near && !this.near.pop && this.near.rich ? this.near : null; }
  get nearAny() { return this.near && !this.near.pop ? this.near : null; }

  private gather() {
    const nd = this.near; if (!nd || nd.pop) return;
    if (sunk(nd.x, nd.z)) { this.toast('這裡已經沉下去了，什麼都採不到', '#ff8a7a'); return; }
    nd.pop = 0.001;
    const got = (nd.rich ? nd.amount * 2 : nd.amount) + this.gatherBonus + (perk('n_gather') ? 1 : 0) + (perk('a_gather') && Math.random() < 0.25 ? 1 : 0); // 採集手 / 林間採集
    if (nd.rich) { this.richDay[nd.id] = this.day(); store.set('bf.rich', this.richDay); } this.inv[nd.type] = Math.min(Math.max(this.cap(), this.inv[nd.type]), this.inv[nd.type] + got);
    if (!nd.rich) this.taken.add(nd.id);
    store.set('bf.taken', [...this.taken]); store.set('bf.inv', this.inv);
    this.renderInv(nd.type);
    this.toast(`+${got} ${RES_INFO[nd.type].name}`, RES_INFO[nd.type].color);
  }

  /** Most of one resource you can carry (the storehouse sets it). */
  cap: () => number = () => 999;
  give(r: Res, n: number) { noteDrop(r, Math.min(n, Math.max(0, Math.max(this.cap(), this.inv[r]) - this.inv[r]))); this.inv[r] = Math.min(Math.max(this.cap(), this.inv[r]), this.inv[r] + n); store.set('bf.inv', this.inv); this.renderInv(r); }
  spend(r: Res, n: number) { this.inv[r] -= n; store.set('bf.inv', this.inv); this.renderInv(); }

  private renderInv(flash?: Res) {
    const el = this.ui.querySelector('.inv')!;
    el.innerHTML = (Object.keys(RES_INFO) as Res[]).map(r =>
      `<span class="${r === flash ? 'pop' : ''}" title="${RES_INFO[r].name}"><img src="${iconURL(r, 2)}" alt="">${RES_INFO[r].name} <b>${this.inv[r]}</b></span>`).join('');
  }

  private toast(text: string, color: string) {
    toast(text, color, 1400);
  }

  // ------------------------------------------------------------------ fog of war + minimap
  private paintCell(cx: number, cy: number) {
    const x = (cx - 256) * 2 + CAMP.x, z = (cy - 256) * 2 + CAMP.z;
    const f = forestness(x, z), d = dirtness(x, z), b = biomeAt(x, z), w = waterAt(x, z);
    let col = (b === 'camp' || b === 'moss') && f > 0.62 ? '#2c4a22' : b === 'camp' && f > 0.5 ? '#3d6128' : BIOMES[b].map;
    if (d < 0.3 && (b === 'camp' || b === 'wind')) col = '#8a6a44';
    if (w.shore > 0.3) col = '#b8a878';
    if (w.wet > 0.3) col = '#4f9fc4';
    if (x > HOUSE.x0 - 1 && x < HOUSE.x1 + 1 && z > HOUSE.z0 - 1 && z < HOUSE.z1 + 1) col = '#c8b48a';
    this.mapX.fillStyle = col; this.mapX.fillRect(cx, cy, 1, 1);
  }

  /** Clear the map fog for good in a circle of r metres (the watchtower's view). */
  revealAt(x: number, z: number, r: number) { this.reveal(x, z, Math.round(r / 2)); store.set('bf.fog', [...this.revealed]); this.fogDirty = 0; }
  private reveal(px: number, pz: number, R0?: number) {
    const R = R0 ?? this.revealR, ccx = Math.round((px - CAMP.x) / 2) + 256, ccy = Math.round((pz - CAMP.z) / 2) + 256;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy > R * R) continue;
      const cx = ccx + dx, cy = ccy + dy; if (cx < 0 || cy < 0 || cx > 511 || cy > 511) continue;
      const k = cy * 512 + cx; if (this.revealed.has(k)) continue;
      this.revealed.add(k); this.paintCell(cx, cy); this.fogDirty++;
    }
    if (this.fogDirty > 200) { this.fogDirty = 0; store.set('bf.fog', [...this.revealed]); }
  }

  private seen(x: number, z: number) {
    const cx = Math.round((x - CAMP.x) / 2) + 256, cy = Math.round((z - CAMP.z) / 2) + 256;
    return this.revealed.has(cy * 512 + cx);
  }

  // ------------------------------------------------------------------ big map (M)
  private big = document.createElement('div');
  private lastP = new THREE.Vector3(); private lastYaw = 0;
  private toggleBig() {
    if (this.big.isConnected) { this.big.remove(); return; }
    document.body.append(this.big); this.drawBig();
  }
  /** Everything for the maps, bottom layer first: rich spots (here), then what the world supplies (nests, NPC homes, ruins). */
  private allMarks(): MapMark[] {
    const rich: MapMark[] = this.richSpecs().map(r => {
      const q = this.richPos.get(r.id) ?? r, busy = this.busy(r.id), used = (this.richDay[r.id] ?? -1) >= this.day();
      return { x: q.x, z: q.z, cat: busy ? 'post' : 'rich', icon: busy ? 'post' : used ? 'rich_used' : `rich_${r.type}` as IconId, name: `豐饒點・${RES_INFO[r.type].name}${busy ? '（派駐中）' : used ? '（今天採過了）' : ''}` };
    });
    const camp: MapMark = { x: CAMP.x, z: CAMP.z, cat: 'camp', icon: 'camp', name: '營地' };
    return [...rich, ...this.markers(), camp].sort((a, b) => LAYER[a.cat] - LAYER[b.cat]);
  }
  /** Shown on the maps: explored, or a ruin (always), and its category not hidden in the legend. */
  private visible(m: MapMark) { return !this.hidden.has(m.cat) && (m.always || this.seen(m.x, m.z)); }
  /** set by the world: the goal to ring instead of the next ruin (歐拉's lighthouse before you meet), null for none */
  goal: () => MapMark | null | undefined = () => undefined;
  /** The current goal, ringed in pulsing gold: the world's pick, else the easiest ruin still dark (markers list them easy → hard). */
  private target(_p: THREE.Vector3) {
    const g = this.goal(); if (g !== undefined) return g;
    return this.markers().find(m => m.icon === 'ruin_off' && !sunk(m.x, m.z)) ?? null;
  }
  private goldRing(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
    const k = (Math.sin(performance.now() / 260) + 1) / 2;
    c.strokeStyle = `rgba(255,210,90,${0.55 + k * 0.45})`; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + k * 3, 0, 7); c.stroke();
  }
  private hidden = new Set<string>(store.get<string[]>('bf.maphide', []));
  private bigMarks: { x: number; y: number; m: MapMark }[] = [];

  /** Whole island, north up, 2.5 m per screen px around the camp; fog where you have not been. */
  private drawBig() {
    const cv = this.big.querySelector('canvas')!, c = cv.getContext('2d')!, W = 640, M = 92, S = W / (M * 2); // map px shown each side of the camp
    const at = (x: number, z: number): [number, number] => [W / 2 + (x - CAMP.x) / 2 * S, W / 2 + (z - CAMP.z) / 2 * S];
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false;
    c.fillStyle = '#0d1116'; c.fillRect(0, 0, W, W);
    c.drawImage(this.mapC, 256 - M, 256 - M, M * 2, M * 2, 0, 0, W, W);
    drawSunk(c, W / 2, W / 2, S / 2);
    c.setLineDash([5, 5]); c.lineWidth = 1;
    RINGS.forEach((r, i) => { const [x, z] = at(CAMP.x, CAMP.z); c.strokeStyle = ['#e8d48a44', '#ff9a4a44', '#ff4a4a44'][i]; c.beginPath(); c.arc(x, z, r / 2 * S, 0, 7); c.stroke(); });
    c.setLineDash([]);
    // zone names only (small, muted), once you have seen a bit of the zone; other names show on hover
    const names = new Map<string, { x: number; z: number; n: number }>();
    for (let gz = -170; gz <= 170; gz += 10) for (let gx = -170; gx <= 170; gx += 10) {
      const x = CAMP.x + gx, z = CAMP.z + gz; if (inside(x, z) < 4 || !this.seen(x, z)) continue;
      const b = BIOMES[biomeAt(x, z)].name, o = names.get(b) ?? { x: 0, z: 0, n: 0 }; o.x += x; o.z += z; o.n++; names.set(b, o);
    }
    c.font = '12px "Noto Sans TC", sans-serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = '#0009'; c.fillStyle = '#d8ccb4aa';
    for (const [b, o] of names) {
      let mx = o.x / o.n - CAMP.x, mz = o.z / o.n - CAMP.z;
      if (b === BIOMES.rim.name) { const d = Math.hypot(mx, mz) || 1; mx *= 140 / d; mz *= 140 / d; } // a ring: label it out on the rim
      const [x, z] = at(CAMP.x + mx, CAMP.z + mz), dy = b === BIOMES.camp.name ? 26 : 0;
      c.strokeText(b, x, z + dy); c.fillText(b, x, z + dy);
    }
    // icons ×2, layered
    this.bigMarks = [];
    for (const m of this.allMarks()) {
      if (!this.visible(m)) continue;
      const [x, z] = at(m.x, m.z), fog = m.always && !this.seen(m.x, m.z);
      drawIcon(c, m.icon, x, z, 2, fog ? 0.45 : 1);
      if (m.badge) drawIcon(c, m.badge, x + 14, z - 14, 1.5);
      this.bigMarks.push({ x, y: z, m });
    }
    const t = this.target(this.lastP);
    if (t && !this.hidden.has('ruin')) { const [x, z] = at(t.x, t.z); this.goldRing(c, x, z, 20); }
    // you: the arrow points where the camera looks
    const [px, pz] = at(this.lastP.x, this.lastP.z);
    c.save(); c.translate(px, pz); c.rotate(-this.lastYaw);
    c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -10); c.lineTo(7, 7); c.lineTo(0, 3); c.lineTo(-7, 7); c.closePath(); c.stroke(); c.fill(); c.restore();
    drawCompass(c, 46, 54); // north is up on the big map
    this.paintLegend();
  }
  /** Right-hand legend: icon, name, count; click a row to hide or show that kind. */
  private paintLegend() {
    const lg = this.big.querySelector('.legend') as HTMLElement, marks = this.allMarks().filter(m => m.always || this.seen(m.x, m.z));
    const key = CATS.map(k => `${k.id}${marks.filter(m => m.cat === k.id).length}${this.hidden.has(k.id)}`).join();
    if (lg.dataset.key === key) return; lg.dataset.key = key; lg.innerHTML = '';
    for (const k of CATS) {
      const row = document.createElement('button'); row.className = 'lrow' + (this.hidden.has(k.id) ? ' off' : '');
      row.append(iconCanvas(k.icon, 2), Object.assign(document.createElement('span'), { textContent: k.name }), Object.assign(document.createElement('b'), { textContent: `${marks.filter(m => m.cat === k.id).length}` }));
      row.onclick = () => { if (this.hidden.has(k.id)) this.hidden.delete(k.id); else this.hidden.add(k.id); store.set('bf.maphide', [...this.hidden]); this.drawBig(); };
      lg.appendChild(row);
    }
  }
  /** Hover a big-map icon: its name. */
  private hoverBig(e: PointerEvent) {
    const cv = this.big.querySelector('canvas')!, r = cv.getBoundingClientRect(), k = 640 / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
    let best: MapMark | null = null, bd = 16;
    for (const o of this.bigMarks) { const d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = o.m; } }
    const tip = this.big.querySelector('.maptip') as HTMLElement;
    tip.style.display = best?.name ? '' : 'none';
    if (best?.name) { tip.textContent = best.name; tip.style.left = `${e.clientX - this.big.getBoundingClientRect().left + 12}px`; tip.style.top = `${e.clientY - this.big.getBoundingClientRect().top - 8}px`; }
  }

  /** Map markers supplied by the world (ruins, nests, NPC homes). */
  markers: () => MapMark[] = () => [];
  /** Night defence: where tonight's raiders come from (world x/z directions), drawn as red arrows on the minimap rim. */
  threats: [number, number][] = [];
  /** the flank wave's direction once its horn has blown */
  flank: [number, number] | null = null;
  /** night raid: where the next raiders are about to appear (world x/z), drawn as「！」 */
  warns: [number, number][] = [];
  /** night raid: every raider on the field (world x/z), red dots */
  foeDots: { x: number; z: number; big?: boolean }[] = [];
  /** ordinary wild beasts inside the watchtower's circle at night (small grey dots, only inside the map; replaced every frame) */
  wildDots: { x: number; z: number }[] = [];
  private drawMini(p: THREE.Vector3, yaw: number) {
    const c = this.mini.getContext('2d')!, W = 180, S = 2; // 2 screen px per map px → 90 m across
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, W);
    c.save(); c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 2, 0, 7); c.clip();
    c.fillStyle = '#0d1116'; c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2); c.rotate(yaw); c.imageSmoothingEnabled = false;
    const mx = (p.x - CAMP.x) / 2 + 256, mz = (p.z - CAMP.z) / 2 + 256;
    c.drawImage(this.mapC, -mx * S, -mz * S, 512 * S, 512 * S);
    const at = (x: number, z: number): [number, number] => [(x - p.x) / 2 * S, (z - p.z) / 2 * S];
    { const [cx, cz] = at(CAMP.x, CAMP.z); drawSunk(c, cx, cz, S / 2); }
    // danger rings
    c.lineWidth = 1.5; c.setLineDash([4, 4]);
    RINGS.forEach((r, i) => { const [x, z] = at(CAMP.x, CAMP.z); c.strokeStyle = ['#e8d48a55', '#ff9a4a55', '#ff4a4a55'][i]; c.lineWidth = 1; c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); });
    c.setLineDash([]);
    // Clean-map rule (style guide v2 §7): ordinary resource nodes are not drawn (you see them in the world);
    // wild beasts only show within 22 m, as small cream dots, fading out toward that edge. A shiny gets a gold dot.
    for (const w of this.wild.list) {
      const q = w.c.root.position, dd = Math.hypot(q.x - p.x, q.z - p.z); if (dd > 22) continue;
      const [x, z] = at(q.x, q.z); c.globalAlpha = Math.min(1, (22 - dd) / 6);
      c.fillStyle = '#1a120c'; c.fillRect(x - 3.5, z - 3.5, 7, 7);
      c.fillStyle = w.c.shiny ? '#ffd23a' : '#fff6e4'; c.fillRect(x - 2.5, z - 2.5, 5, 5);
      c.globalAlpha = 1;
    }
    // icons ×1, upright while the map turns
    const R = W / 2 - 10, up = (x: number, z: number, f: () => void) => { c.save(); c.translate(x, z); c.rotate(-yaw); f(); c.restore(); };
    for (const m of this.allMarks()) {
      if (!this.visible(m)) continue;
      const [x, z] = at(m.x, m.z); if (Math.hypot(x, z) > R + 4) continue;
      const fog = m.always && !this.seen(m.x, m.z) && m.cat !== 'nest';
      up(x, z, () => { drawIcon(c, m.icon, 0, 0, 1, fog ? 0.45 : 1); if (m.badge) drawIcon(c, m.badge, 7, -7, 0.75); });
    }
    // the goal ruin: gold ring, pinned to the rim with an arrow when it is off the map
    const t = this.target(p);
    if (t && !this.hidden.has('ruin')) {
      let [x, z] = at(t.x, t.z); const d = Math.hypot(x, z), out = d > R;
      if (out) { x *= R / d; z *= R / d; }
      this.goldRing(c, x, z, 10);
      up(x, z, () => drawIcon(c, t.icon, 0, 0, 1, out || !this.seen(t.x, t.z) ? 0.8 : 1));
      if (out) { c.save(); c.translate(x, z); c.rotate(Math.atan2(z, x)); c.fillStyle = '#ffd25a'; c.beginPath(); c.moveTo(13, 0); c.lineTo(8, -4); c.lineTo(8, 4); c.closePath(); c.fill(); c.restore(); }
    }
    // tonight's raid directions (night defence): red arrows on the rim, pulsing
    if (this.threats.length) {
      const a = 0.65 + Math.sin(performance.now() / 180) * 0.35;
      for (const [dx, dz] of this.threats) {
        const l = Math.hypot(dx, dz), x = dx / l * (R + 2), z = dz / l * (R + 2);
        c.save(); c.translate(x, z); c.rotate(Math.atan2(z, x)); c.globalAlpha = a;
        c.fillStyle = '#1a0806'; c.beginPath(); c.moveTo(9, 0); c.lineTo(-5, -8); c.lineTo(-2, 0); c.lineTo(-5, 8); c.closePath(); c.fill();
        c.fillStyle = '#ff4a3a'; c.beginPath(); c.moveTo(7, 0); c.lineTo(-3.5, -6); c.lineTo(-1, 0); c.lineTo(-3.5, 6); c.closePath(); c.fill();
        c.restore();
      }
      c.globalAlpha = 1;
    }
    // night raid: 「！」 where raiders are about to come out, then a red dot for each one (pinned to the rim when off the map)
    for (const [wx, wz] of this.warns) {
      let [x, z] = at(wx, wz); const d = Math.hypot(x, z); if (d > R - 8) { x *= (R - 8) / d; z *= (R - 8) / d; }
      drawRaidWarn(c, x, z, performance.now(), yaw);
    }
    for (const f of this.wildDots) {
      const [x, z] = at(f.x, f.z); if (Math.hypot(x, z) > R - 3) continue;
      c.fillStyle = '#14100c'; c.beginPath(); c.arc(x, z, 2.6, 0, 7); c.fill(); c.fillStyle = '#c8bca8'; c.beginPath(); c.arc(x, z, 1.7, 0, 7); c.fill();
    }
    for (const f of this.foeDots) {
      let [x, z] = at(f.x, f.z); const d = Math.hypot(x, z), out = d > R - 3; if (out) { x *= (R - 3) / d; z *= (R - 3) / d; }
      drawRaidFoe(c, x, z, !!f.big, out, performance.now());
    }
    // 側襲: the horn badge on the rim where it comes from
    if (this.flank) drawFlankMark(c, this.flank[0], this.flank[1], R, performance.now());
    c.restore();
    // player, always centred and pointing up (the map turns with the camera)
    c.fillStyle = '#ffffff'; c.strokeStyle = '#000'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(W / 2, W / 2 - 7); c.lineTo(W / 2 + 5, W / 2 + 5); c.lineTo(W / 2, W / 2 + 2); c.lineTo(W / 2 - 5, W / 2 + 5); c.closePath(); c.stroke(); c.fill();
    c.strokeStyle = '#f4ead855'; c.lineWidth = 2; c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 2, 0, 7); c.stroke();
    // north (12/14): the map turns with the camera, so a gold 「北」 badge rides the rim where north is
    drawNorth(c, W / 2 + Math.sin(yaw) * (W / 2 - 18), W / 2 - Math.cos(yaw) * (W / 2 - 18), 11, yaw);
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, time: number, p: THREE.Vector3, yaw: number, camera: THREE.Camera) {
    // spawn / drop resource nodes with the loaded terrain
    const pcx = Math.floor(p.x / CHUNK), pcz = Math.floor(p.z / CHUNK);
    const inRange = (cx: number, cz: number) => Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= 2;
    for (const { cx, cz, key } of this.terrain.loadedChunks()) if (!this.chunksDone.has(key) && inRange(cx, cz)) { this.chunksDone.add(key); this.spawnChunk(cx, cz); }
    for (const key of [...this.chunksDone]) { const [cx, cz] = key.split(',').map(Number); if (!inRange(cx, cz)) this.chunksDone.delete(key); }
    this.spawnRich(inRange);
    this.tickMarks(time, p);
    let best: Node | null = null, bd = 1.5;
    for (const nd of [...this.nodes.values()]) {
      if (!inRange(Math.floor(nd.x / CHUNK), Math.floor(nd.z / CHUNK))) { dropNode(nd); this.nodes.delete(nd.id); continue; }
      if (nd.pop) {
        nd.pop += dt * 3; const k = nd.pop;
        nd.g.scale.setScalar((nd.rich ? 2.2 : 1.45) * Math.max(0.01, k < 0.3 ? 1 + k : 1.3 - (k - 0.3) * 2)); nd.g.position.y = k * 0.6;
        if (k > 0.95) { dropNode(nd); this.nodes.delete(nd.id); }
        continue;
      }
      // sunk with the outer ring: gone (no prompt)
      nd.g.visible = !sunk(nd.x, nd.z); if (!nd.g.visible) continue;
      const gem = nd.g.getObjectByName('gem')!; gem.position.y = 0.95 + Math.sin(time * 2.5 + nd.x) * 0.06; gem.rotation.y = time * 1.5;
      const d = Math.hypot(nd.x - p.x, nd.z - p.z); if (d < (nd.rich ? 2.4 : bd)) { bd = d; best = nd; }
    }
    this.near = best;
    const v = new THREE.Vector3();
    if (best) {
      v.set(best.x, 0.9, best.z).project(camera);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = best.rich
        ? `<b>${RES_INFO[best.type].name}豐饒點</b><br><kbd>F</kbd> 手採 ×${best.amount * 2}（明天才長回來） · <kbd>V</kbd> 派駐契獸`
        : `<kbd>F</kbd> 採集 ${RES_INFO[best.type].name} ×${best.amount}`;
    } else this.prompt.style.display = 'none';

    // name plates on wild creatures within 7 m
    const alive = new Set<object>();
    for (const w of this.wild.list) {
      const q = w.c.root.position, d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 7 || w.battle) continue;
      alive.add(w);
      let el = this.plateEls.get(w);
      if (!el) {
        el = document.createElement('div'); el.className = 'label plate';
        const info = ELEMENT_INFO[w.c.species.element];
        el.innerHTML = w.lord ? `<b>👑 ${lordTitle(w.lord)}${w.c.shiny ? ' ✦' : ''}</b><span><i style="background:${info.color}"></i>巢主・${w.c.species.name} · Lv${w.c.level} · 資質 ${perk('n_sense') && w.apt ? gradeOf(w.apt) : '?'}</span>`
          : `<b>${w.c.name}${w.c.shiny ? ' ✦' : ''}</b><span><i style="background:${info.color}"></i>${info.name} · Lv${w.c.level} · 資質 ${perk('n_sense') && w.apt ? gradeOf(w.apt) : '?'}</span>`;
        this.plates.appendChild(el); this.plateEls.set(w, el);
      }
      v.copy(q); v.y += w.c.height + 0.3; v.project(camera);
      el.style.opacity = String(Math.min(1, (7 - d) / 1.5));
      el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    }
    for (const [w, el] of this.plateEls) if (!alive.has(w)) { el.remove(); this.plateEls.delete(w); }

    // region banner
    const zone = zoneAt(p.x, p.z);
    if (zone.name !== this.zoneName) {
      const first = !this.zoneName; this.zoneName = zone.name;
      this.ui.querySelector('.zone')!.innerHTML = `${zone.name}<span>野生契獸 Lv${zone.lv[0]}${zone.lv[1] > zone.lv[0] ? '–' + zone.lv[1] : ''}</span>`;
      if (!first) {
        this.banner.innerHTML = `<b>${zone.name}</b><span>${['安全區域', '小心周圍', '危險區域', '非常危險'][zone.tier]} · 野生契獸 Lv${zone.lv[0]}–${zone.lv[1]}</span>`;
        this.banner.classList.remove('show'); void this.banner.offsetWidth; this.banner.classList.add('show');
      }
    }

    this.revealT -= dt;
    if (this.revealT < 0) { this.revealT = 0.2; this.reveal(p.x, p.z); }
    this.drawMini(p, yaw);
    this.lastP.copy(p); this.lastYaw = yaw;
    if (this.big.isConnected && Math.floor(time * 4) !== Math.floor((time - dt) * 4)) this.drawBig();
  }
}

/** Gold 「北」 badge with a little point toward north (minimap rim). rot = how far the map is turned. */
function drawNorth(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.fillStyle = '#1a120c'; c.beginPath(); c.moveTo(0, -r - 6); c.lineTo(5, -r + 1); c.lineTo(-5, -r + 1); c.closePath(); c.fill();
  c.fillStyle = '#ff5a3a'; c.beginPath(); c.moveTo(0, -r - 4.5); c.lineTo(3.2, -r + 0.5); c.lineTo(-3.2, -r + 0.5); c.closePath(); c.fill();
  c.rotate(-rot);
  c.fillStyle = '#1a120c'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  c.strokeStyle = '#e8b048'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r - 1, 0, 7); c.stroke();
  c.fillStyle = '#ffe7a0'; c.font = `700 ${Math.round(r * 1.5)}px "Noto Sans TC", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('北', 0, 1); c.restore();
}
/** Compass rose for the big map (north up): red north point, cream others, 北/東/南/西 around it. */
function drawCompass(c: CanvasRenderingContext2D, x: number, y: number) {
  c.save(); c.translate(x, y);
  c.fillStyle = '#0d1116cc'; c.beginPath(); c.arc(0, 0, 30, 0, 7); c.fill();
  c.strokeStyle = '#8a6a3e'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 21, 0, 7); c.stroke();
  for (let i = 0; i < 4; i++) {
    c.save(); c.rotate(i * Math.PI / 2);
    for (const [side, col] of [[1, i ? '#f4ead8' : '#ff5a3a'], [-1, i ? '#b8a27e' : '#b8381e']] as const) {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, i ? -17 : -22); c.lineTo(4.5 * side, -4.5); c.closePath(); c.fill();
    }
    c.restore();
  }
  c.fillStyle = '#e8b048'; c.beginPath(); c.arc(0, 0, 2.5, 0, 7); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = '#0d1116';
  for (const [t, dx, dy, big] of [['北', 0, -36, 1], ['東', 29, 0, 0], ['南', 0, 29, 0], ['西', -29, 0, 0]] as const) {
    c.font = `700 ${big ? 15 : 10}px "Noto Sans TC", sans-serif`; c.fillStyle = big ? '#ffe7a0' : '#c9bfae';
    c.strokeText(t, dx, dy); c.fillText(t, dx, dy);
  }
  c.restore();
}
