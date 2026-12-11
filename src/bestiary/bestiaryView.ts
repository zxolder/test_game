import { BERRY_OK, favOf, likeHTML } from '../cooking';
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { Stage, U } from '../core/stage';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { Creature } from '../creatures/creature';
import { ELEMENT_INFO, LEVELS, RARITY, SPECIES } from '../creatures/species';
import { Terrain } from '../world/terrain';

type Mode = 'single' | 'species' | 'levels' | 'variants';
const MODES: [Mode, string][] = [['single', '單隻'], ['species', '全物種並排'], ['levels', 'Lv1–4 成長'], ['variants', '同物種 6 隻']];

/** 圖鑑: look at generated creatures up close, compare silhouettes, levels and individual variation. */
export function startBestiary(stage: Stage, hud: HTMLElement) {
  const { scene, camera, renderer } = stage;
  hud.textContent = '拖曳旋轉 · 滾輪縮放 · 左側選物種、等級與比較方式';
  stage.setTiltStrength(0.55);
  const CENTER = new THREE.Vector3(6, 0, 6);
  const terrain = new Terrain(scene);
  terrain.clearings.push({ x: CENTER.x, z: CENTER.z, r: 4.2 });
  terrain.update(CENTER.x, CENTER.z);

  const state = { species: 0, level: 1, mode: 'single' as Mode, shiny: false, walk: false, seed: 1 };
  let shown: { c: Creature; label: HTMLDivElement }[] = [];
  let dais: THREE.Group | null = null;
  const labels = document.createElement('div');
  labels.className = 'labels';
  document.body.appendChild(labels);

  function buildDais(width: number) {
    if (dais) disposeGroup(dais);
    const vb = new VoxelBuilder(new Rng(5)), s = 0.25, depth = 2.4;
    for (let x = -width / 2; x <= width / 2 + 0.001; x += s) for (let z = -depth / 2; z <= depth / 2 + 0.001; z += s) {
      const edge = Math.abs(x) > width / 2 - s * 0.9 || Math.abs(z) > depth / 2 - s * 0.9;
      vb.add(CENTER.x + x, 0.08, CENTER.z + z, s, edge ? 0x7e7a70 : ((Math.round(x / s) + Math.round(z / s)) % 2 ? 0xa8a296 : 0x9c968a), { sy: 0.16, jitter: 0.1 });
    }
    dais = vb.build(scene);
  }

  function rebuild() {
    shown.forEach(s => { s.c.dispose(); s.label.remove(); });
    shown = [];
    const make = (si: number, lv: number, seed: number, shiny: boolean) => {
      const c = new Creature(SPECIES[si], { level: lv, stage: lv, seed, shiny, light: true });
      scene.add(c.root);
      const label = document.createElement('div');
      label.className = 'label';
      label.innerHTML = `<b>${c.name}</b><span>Lv${lv}${shiny ? ' · 閃光' : ''}</span>`;
      labels.appendChild(label);
      shown.push({ c, label });
    };
    const { species: si, level: lv, shiny, seed } = state;
    if (state.mode === 'single') make(si, lv, seed, shiny);
    if (state.mode === 'species') SPECIES.forEach((_, i) => make(i, lv, seed, shiny));
    if (state.mode === 'levels') LEVELS.forEach(L => make(si, L.lv, seed, shiny));
    if (state.mode === 'variants') for (let i = 0; i < 6; i++) make(si, lv, seed * 31 + i, i === 5 ? !shiny : shiny);
    const maxLv = state.mode === 'levels' ? 4 : lv;
    const gap = state.mode === 'single' ? 0 : 0.7 + LEVELS[maxLv - 1].scale * 0.75;
    const width = Math.max(2.4, (shown.length - 1) * gap + 1.8);
    shown.forEach((s, i) => {
      s.c.root.position.set(CENTER.x + (i - (shown.length - 1) / 2) * gap, 0.16, CENTER.z);
      s.c.root.rotation.y = s.c.species.form.plan === 'quad' ? 1.15 : 0.35;
    });
    buildDais(width);
    orbit.dist = state.mode === 'single' ? 2.6 + LEVELS[lv - 1].scale * 1.2 : 1.8 + width * 0.85;
    renderPanel();
  }

  // ---------------------------------------------------------------- UI
  const panel = document.createElement('div');
  panel.className = 'panel';
  document.body.appendChild(panel);
  function btn(label: string, on: boolean, fn: () => void, title = '') {
    const b = document.createElement('button');
    b.textContent = label; if (on) b.classList.add('on'); if (title) b.title = title;
    b.onclick = fn; return b;
  }
  function row(title: string, ...items: HTMLElement[]) {
    const r = document.createElement('div'); r.className = 'row';
    const h = document.createElement('div'); h.className = 'rowTitle'; h.textContent = title;
    const g = document.createElement('div'); g.className = 'btns'; items.forEach(i => g.appendChild(i));
    r.append(h, g); return r;
  }
  function renderPanel() {
    panel.innerHTML = '';
    const sp = SPECIES[state.species];
    panel.append(
      row('物種', ...SPECIES.map((s, i) => btn(s.name, i === state.species, () => { state.species = i; rebuild(); }))),
      row('等級', ...LEVELS.map(L => btn(`Lv${L.lv}`, L.lv === state.level, () => { state.level = L.lv; rebuild(); }, L.evolved ? '進化型態' : ''))),
      row('比較', ...MODES.map(([m, n]) => btn(n, m === state.mode, () => { state.mode = m; rebuild(); }))),
      row('個體',
        btn('換一隻', false, () => { state.seed = Math.floor(Math.random() * 1e6); rebuild(); }),
        btn('閃光版', state.shiny, () => { state.shiny = !state.shiny; rebuild(); }),
        btn(state.walk ? '走路中' : '待機中', state.walk, () => { state.walk = !state.walk; renderPanel(); })),
    );
    const info = document.createElement('div'); info.className = 'info';
    const el = ELEMENT_INFO[sp.element];
    info.innerHTML = `<div class="name">${sp.name} <span class="arrow">→</span> ${sp.evoName}</div>
      <div class="el" style="--el:${el.color}">${el.name}屬性</div> ${sp.partner ? `<div class="el" style="--el:${RARITY[1].color}">夥伴（隨進化 少見→傳說）</div>` : `<div class="el" style="--el:${RARITY[sp.rarity ?? 0].color}">${RARITY[sp.rarity ?? 0].name}</div>`}<p class="note">出沒：${sp.habitat ?? '—'}</p>${favOf(sp.id) || BERRY_OK.includes(sp.id) ? `<p>${likeHTML(sp.id)}</p>` : ''}<p>${sp.blurb}</p>
      <p class="note">圖鑑預覽四個外觀階段：幼體、成長、進化型、進化＋光環。遊戲裡幼體會隨等級長大到 Lv8、Lv6 起花紋發光；進化條件之後另外設計。每隻個體的體型、毛色、花紋、耳朵與尾巴長度都略有不同。</p>`;
    panel.appendChild(info);
  }

  // ---------------------------------------------------------------- camera
  const orbit = { yaw: -0.5, pitch: 0.36, dist: 3.2, auto: true };
  (window as any).__orbit = orbit;
  let drag: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; orbit.auto = false; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    orbit.yaw -= (e.clientX - drag.x) * 0.006; orbit.pitch = Math.max(0.02, Math.min(1.1, orbit.pitch + (e.clientY - drag.y) * 0.004));
    drag = { x: e.clientX, y: e.clientY };
  });
  addEventListener('wheel', e => { orbit.dist = Math.max(1.4, Math.min(14, orbit.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: true });

  rebuild();
  const clock = new THREE.Clock(), tmp = new THREE.Vector3(), target = CENTER.clone().setY(0.45);
  let time = 0;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta()); time += dt; U.uTime.value = time;
    U.uPlayer.value.set(0, -100, 0);
    if (orbit.auto) orbit.yaw += dt * 0.15;
    const cp = Math.cos(orbit.pitch);
    camera.position.set(target.x + Math.sin(orbit.yaw) * cp * orbit.dist, target.y + Math.sin(orbit.pitch) * orbit.dist, target.z + Math.cos(orbit.yaw) * cp * orbit.dist);
    camera.lookAt(target);
    // keep the creatures clear of the side panel on wide screens
    if (innerWidth > 760) camera.setViewOffset(innerWidth, innerHeight, -165, 0, innerWidth, innerHeight); else camera.clearViewOffset();
    stage.sunFollow(CENTER.x, CENTER.z);
    for (const s of shown) {
      s.c.update(dt, time, state.walk ? 1 : 0);
      tmp.copy(s.c.root.position); tmp.y += s.c.height + 0.25; tmp.project(camera);
      s.label.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * innerWidth}px, ${(-tmp.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      s.label.style.display = tmp.z < 1 && state.mode !== 'single' ? '' : 'none';
    }
    stage.focusOn(tmp.copy(target));
    stage.render();
    requestAnimationFrame(frame);
  }
  (window as any).__bestiary = { state, rebuild, orbit };
  frame();
}
