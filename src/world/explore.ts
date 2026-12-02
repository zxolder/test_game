import { heightAt } from './height';
import * as THREE from 'three';
import { Rng, seedOf } from '../core/rng';
import { VoxelBuilder, boxGeo, disposeGroup } from '../core/voxel';
import { ELEMENT_INFO } from '../creatures/species';
import { HOUSE } from './house';
import { CHUNK, Terrain, dirtness, forestness } from './terrain';
import type { Wildlife } from './wildlife';
import { CAMP, RINGS, zoneAt } from './zones';

// Step 2, exploration: resource nodes to gather, a minimap with fog of war, name plates on
// nearby wild creatures, and a banner when you cross into a new region.

export type Res = 'wood' | 'stone' | 'berry' | 'crystal';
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

interface Node { id: string; type: Res; x: number; z: number; g: THREE.Group; amount: number; pop: number }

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

export class Explore {
  private nodes = new Map<string, Node>();
  private chunksDone = new Set<string>();
  private taken = new Set<string>(store.get<string[]>('bf.taken', []));
  readonly inv: Record<Res, number> = { wood: 0, stone: 0, berry: 0, crystal: 0, ...store.get('bf.inv', {}) };
  private near: Node | null = null;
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
    addEventListener('keydown', e => { if (e.code === 'KeyF') this.gather(); });
    this.renderInv();
  }

  // ------------------------------------------------------------------ resources
  private spawnChunk(cx: number, cz: number) {
    const rng = new Rng(seedOf(cx, cz, 41)), n = rng.int(2, 5);
    for (let i = 0; i < n; i++) {
      const id = `${cx},${cz},${i}`;
      const x = cx * CHUNK + rng.range(1.5, CHUNK - 1.5), z = cz * CHUNK + rng.range(1.5, CHUNK - 1.5);
      const zone = zoneAt(x, z), f = forestness(x, z), roll = rng.next();
      const type: Res = zone.tier >= 1 && roll < 0.06 + zone.tier * 0.06 ? 'crystal'
        : roll < 0.15 + f * 0.6 ? 'wood' : roll < 0.75 ? 'berry' : 'stone';
      if (this.taken.has(id) || !this.terrain.isOpen(x, z) || Math.hypot(x - CAMP.x, z - CAMP.z) < 8) continue;
      const g = buildNode(type, rng);
      g.position.set(x, heightAt(x, z), z); g.rotation.y = rng.range(0, 6.28);
      this.scene.add(g);
      this.nodes.set(id, { id, type, x, z, g, amount: type === 'crystal' ? 1 : rng.int(2, 4), pop: 0 });
    }
  }

  /** The node you stand at, for posting a beacon there: removes it like gathering, without taking anything. */
  takeNear(): { type: Res; amount: number; x: number; z: number } | null {
    const nd = this.near; if (!nd || nd.pop) return null;
    nd.pop = 0.001; this.taken.add(nd.id); store.set('bf.taken', [...this.taken]);
    return { type: nd.type, amount: nd.amount, x: nd.x, z: nd.z };
  }
  get nearNode() { return this.near && !this.near.pop ? this.near : null; }

  private gather() {
    const nd = this.near; if (!nd || nd.pop) return;
    nd.pop = 0.001;
    const got = nd.amount + this.gatherBonus; this.inv[nd.type] = Math.min(Math.max(this.cap(), this.inv[nd.type]), this.inv[nd.type] + got);
    this.taken.add(nd.id);
    store.set('bf.taken', [...this.taken]); store.set('bf.inv', this.inv);
    this.renderInv(nd.type);
    this.toast(`+${got} ${RES_INFO[nd.type].name}`, RES_INFO[nd.type].color);
  }

  /** Most of one resource you can carry (the storehouse sets it). */
  cap: () => number = () => 999;
  give(r: Res, n: number) { this.inv[r] = Math.min(Math.max(this.cap(), this.inv[r]), this.inv[r] + n); store.set('bf.inv', this.inv); this.renderInv(r); }
  spend(r: Res, n: number) { this.inv[r] -= n; store.set('bf.inv', this.inv); this.renderInv(); }

  private renderInv(flash?: Res) {
    const el = this.ui.querySelector('.inv')!;
    el.innerHTML = (Object.keys(RES_INFO) as Res[]).map(r =>
      `<span class="${r === flash ? 'flash' : ''}"><i style="background:${RES_INFO[r].color}"></i>${RES_INFO[r].name} <b>${this.inv[r]}</b></span>`).join('');
  }

  private toast(text: string, color: string) {
    const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
    t.style.color = color; document.body.appendChild(t); setTimeout(() => t.remove(), 1200);
  }

  // ------------------------------------------------------------------ fog of war + minimap
  private paintCell(cx: number, cy: number) {
    const x = (cx - 256) * 2 + CAMP.x, z = (cy - 256) * 2 + CAMP.z;
    const f = forestness(x, z), d = dirtness(x, z);
    let col = f > 0.62 ? '#2c4a22' : f > 0.5 ? '#3d6128' : '#5c8a32';
    if (d < 0.3) col = '#8a6a44';
    if (x > HOUSE.x0 - 1 && x < HOUSE.x1 + 1 && z > HOUSE.z0 - 1 && z < HOUSE.z1 + 1) col = '#c8b48a';
    this.mapX.fillStyle = col; this.mapX.fillRect(cx, cy, 1, 1);
  }

  private reveal(px: number, pz: number) {
    const R = this.revealR, ccx = Math.round((px - CAMP.x) / 2) + 256, ccy = Math.round((pz - CAMP.z) / 2) + 256;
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

  /** Map markers supplied by the world (the ruins). */
  markers: () => { x: number; z: number; lit: boolean; color?: string }[] = () => [];
  private drawMini(p: THREE.Vector3, yaw: number) {
    const c = this.mini.getContext('2d')!, W = 180, S = 2; // 2 screen px per map px → 90 m across
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, W);
    c.save(); c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 2, 0, 7); c.clip();
    c.fillStyle = '#0d1116'; c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2); c.rotate(yaw); c.imageSmoothingEnabled = false;
    const mx = (p.x - CAMP.x) / 2 + 256, mz = (p.z - CAMP.z) / 2 + 256;
    c.drawImage(this.mapC, -mx * S, -mz * S, 512 * S, 512 * S);
    const at = (x: number, z: number): [number, number] => [(x - p.x) / 2 * S, (z - p.z) / 2 * S];
    // danger rings
    c.lineWidth = 1.5; c.setLineDash([4, 4]);
    RINGS.forEach((r, i) => { const [x, z] = at(CAMP.x, CAMP.z); c.strokeStyle = ['#e8d48a88', '#ff9a4a88', '#ff4a4a88'][i]; c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); });
    c.setLineDash([]);
    // camp
    { const [x, z] = at((HOUSE.x0 + HOUSE.x1) / 2, (HOUSE.z0 + HOUSE.z1) / 2); c.fillStyle = '#ffb45a'; c.beginPath(); c.moveTo(x, z - 7); c.lineTo(x + 6, z); c.lineTo(x - 6, z); c.fill(); c.fillRect(x - 4, z, 8, 5); }
    for (const nd of this.nodes.values()) if (!nd.pop && this.seen(nd.x, nd.z)) {
      const [x, z] = at(nd.x, nd.z); c.fillStyle = RES_INFO[nd.type].color; c.fillRect(x - 2, z - 2, 4, 4);
    }
    for (const w of this.wild.list) {
      const q = w.c.root.position; if (!this.seen(q.x, q.z)) continue;
      const [x, z] = at(q.x, q.z); c.fillStyle = ELEMENT_INFO[w.c.species.element].color;
      c.beginPath(); c.arc(x, z, 3.2, 0, 7); c.fill(); c.strokeStyle = '#000a'; c.lineWidth = 1; c.stroke();
    }
    // ruin beacons: shown even before you find them; pinned to the rim when far away
    for (const m of this.markers()) {
      let [x, z] = at(m.x, m.z); const d = Math.hypot(x, z), R = W / 2 - 9;
      if (d > R) { x *= R / d; z *= R / d; }
      c.save(); c.translate(x, z); c.rotate(-yaw + Math.PI / 4);
      c.fillStyle = m.color ?? (m.lit ? '#ffd27a' : '#b89cff'); c.strokeStyle = '#000c'; c.lineWidth = 1.5;
      c.fillRect(-4, -4, 8, 8); c.strokeRect(-4, -4, 8, 8); c.restore();
    }
    c.restore();
    // player, always centred and pointing up (the map turns with the camera)
    c.fillStyle = '#ffffff'; c.strokeStyle = '#000'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(W / 2, W / 2 - 7); c.lineTo(W / 2 + 5, W / 2 + 5); c.lineTo(W / 2, W / 2 + 2); c.lineTo(W / 2 - 5, W / 2 + 5); c.closePath(); c.stroke(); c.fill();
    c.strokeStyle = '#f4ead855'; c.lineWidth = 2; c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 2, 0, 7); c.stroke();
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, time: number, p: THREE.Vector3, yaw: number, camera: THREE.Camera) {
    // spawn / drop resource nodes with the loaded terrain
    const pcx = Math.floor(p.x / CHUNK), pcz = Math.floor(p.z / CHUNK);
    const inRange = (cx: number, cz: number) => Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= 2;
    for (const { cx, cz, key } of this.terrain.loadedChunks()) if (!this.chunksDone.has(key) && inRange(cx, cz)) { this.chunksDone.add(key); this.spawnChunk(cx, cz); }
    for (const key of [...this.chunksDone]) { const [cx, cz] = key.split(',').map(Number); if (!inRange(cx, cz)) this.chunksDone.delete(key); }
    let best: Node | null = null, bd = 1.5;
    for (const nd of [...this.nodes.values()]) {
      if (!inRange(Math.floor(nd.x / CHUNK), Math.floor(nd.z / CHUNK))) { dropNode(nd); this.nodes.delete(nd.id); continue; }
      if (nd.pop) {
        nd.pop += dt * 3; const k = nd.pop;
        nd.g.scale.setScalar(1.45 * Math.max(0.01, k < 0.3 ? 1 + k : 1.3 - (k - 0.3) * 2)); nd.g.position.y = k * 0.6;
        if (k > 0.95) { dropNode(nd); this.nodes.delete(nd.id); }
        continue;
      }
      const gem = nd.g.getObjectByName('gem')!; gem.position.y = 0.95 + Math.sin(time * 2.5 + nd.x) * 0.06; gem.rotation.y = time * 1.5;
      const d = Math.hypot(nd.x - p.x, nd.z - p.z); if (d < bd) { bd = d; best = nd; }
    }
    this.near = best;
    const v = new THREE.Vector3();
    if (best) {
      v.set(best.x, 0.9, best.z).project(camera);
      this.prompt.style.display = '';
      this.prompt.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      this.prompt.innerHTML = `<kbd>F</kbd> 採集 ${RES_INFO[best.type].name} ×${best.amount} · <kbd>V</kbd> 派駐契獸`;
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
        el.innerHTML = `<b>${w.c.name}${w.c.shiny ? ' ✦' : ''}</b><span><i style="background:${info.color}"></i>${info.name} · Lv${w.c.level}</span>`;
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
  }
}
