import * as THREE from 'three';
import { Rng } from '../core/rng';
import { Stage, U } from '../core/stage';
import { VoxelBuilder, disposeGroup } from '../core/voxel';
import { Terrain } from '../world/terrain';
import { BUILDINGS, STYLES, buildInto } from './buildings';

type Mode = 'single' | 'levels' | 'styles' | 'all';
const MODES: [Mode, string][] = [['single', '單棟'], ['levels', '三個等級'], ['styles', '三種風格'], ['all', '全部建築']];

/** 建築: look at the camp buildings, compare levels and material styles. */
export function startGallery(stage: Stage, hud: HTMLElement) {
  const { scene, camera, renderer } = stage;
  hud.textContent = '拖曳旋轉 · 滾輪縮放 · 左側選建築、等級、風格與比較方式';
  stage.setTiltStrength(0.5);
  const CENTER = new THREE.Vector3(6, 0, 6);
  const terrain = new Terrain(scene);
  terrain.clearings.push({ x: CENTER.x, z: CENTER.z, r: 9 });
  terrain.update(CENTER.x, CENTER.z);

  const state = { b: 0, lv: 2, style: 0, mode: 'single' as Mode };
  let groups: THREE.Group[] = [], lights: { l: THREE.PointLight; p: number; ph: number }[] = [];
  const labels = document.createElement('div'); labels.className = 'labels'; document.body.appendChild(labels);
  let tags: { el: HTMLDivElement; at: THREE.Vector3 }[] = [];

  function rebuild() {
    groups.forEach(disposeGroup); groups = [];
    lights.forEach(o => o.l.removeFromParent()); lights = [];
    tags.forEach(t => t.el.remove()); tags = [];
    const items: { bi: number; lv: number; si: number }[] = [];
    if (state.mode === 'single') items.push({ bi: state.b, lv: state.lv, si: state.style });
    if (state.mode === 'levels') for (let lv = 1; lv <= BUILDINGS[state.b].levels.length; lv++) items.push({ bi: state.b, lv, si: state.style });
    if (state.mode === 'styles') STYLES.forEach((_, si) => items.push({ bi: state.b, lv: state.lv, si }));
    if (state.mode === 'all') BUILDINGS.forEach((_, bi) => items.push({ bi, lv: state.lv, si: state.style }));
    const cols = state.mode === 'all' ? 4 : Math.min(3, items.length), gap = state.mode === 'levels' && items.length > 3 ? 9.5 : 5.2;
    let maxH = 0;
    items.forEach((it, i) => {
      const vb = new VoxelBuilder(new Rng(3)), b = BUILDINGS[it.bi];
      const built = buildInto(vb, b, it.lv, STYLES[it.si], 7 + it.bi);
      const g = vb.build(scene, { tex: true });
      const r = Math.floor(i / cols), c = i % cols, rowN = Math.min(cols, items.length - r * cols);
      g.position.set(CENTER.x + (c - (rowN - 1) / 2) * gap, 0, CENTER.z + (r - (Math.ceil(items.length / cols) - 1) / 2) * gap * 1.3);
      g.rotation.y = -0.35;
      groups.push(g); maxH = Math.max(maxH, built.height);
      for (const L of built.lights.slice(0, 3)) {
        if (lights.length >= 12) break;
        const l = new THREE.PointLight(L.color, L.power, 4, 1.6); l.position.set(L.x, L.y, L.z); g.add(l);
        lights.push({ l, p: L.power, ph: Math.random() * 10 });
      }
      if (state.mode !== 'single') {
        const el = document.createElement('div'); el.className = 'label';
        el.innerHTML = `<b>${state.mode === 'styles' ? STYLES[it.si].name : b.levels[it.lv - 1]}</b><span>${state.mode === 'all' ? b.name : `${b.name} Lv${it.lv}`}</span>`;
        labels.appendChild(el); tags.push({ el, at: g.position.clone().setY(built.height + 0.3) });
      }
    });
    const span = state.mode === 'all' ? gap * 4 : (items.length - 1) * gap + 4;
    orbit.dist = state.mode === 'single' ? 5 + maxH * 1.1 : 3 + span * 0.9;
    target.y = state.mode === 'single' ? Math.min(1.6, maxH * 0.35) : 1;
    renderPanel();
  }

  // ---------------------------------------------------------------- UI
  const panel = document.createElement('div'); panel.className = 'panel'; document.body.appendChild(panel);
  const btn = (label: string, on: boolean, fn: () => void) => { const b = document.createElement('button'); b.textContent = label; if (on) b.classList.add('on'); b.onclick = fn; return b; };
  const row = (title: string, ...items: HTMLElement[]) => {
    const r = document.createElement('div'); r.className = 'row';
    const h = document.createElement('div'); h.className = 'rowTitle'; h.textContent = title;
    const g = document.createElement('div'); g.className = 'btns'; items.forEach(i => g.appendChild(i));
    r.append(h, g); return r;
  };
  function renderPanel() {
    panel.innerHTML = '';
    const b = BUILDINGS[state.b];
    panel.append(
      row('建築', ...BUILDINGS.map((x, i) => btn(x.name, i === state.b, () => { state.b = i; if (state.mode === 'all') state.mode = 'single'; rebuild(); }))),
      row('等級', ...b.levels.map((_, i) => i + 1).map(lv => btn(`Lv${lv} ${b.levels[lv - 1]}`, lv === state.lv, () => { state.lv = lv; rebuild(); }))),
      row('風格', ...STYLES.map((s, i) => btn(s.name, i === state.style, () => { state.style = i; rebuild(); }))),
      row('比較', ...MODES.map(([m, n]) => btn(n, m === state.mode, () => { state.mode = m; rebuild(); }))),
    );
    const info = document.createElement('div'); info.className = 'info';
    info.innerHTML = `<div class="name">${b.name}</div><p>${b.desc}</p><p class="note">風格「${STYLES[state.style].name}」：${STYLES[state.style].blurb}</p><p class="note">每棟建築依等級從簡陋長成完整的樣子。</p>`;
    panel.appendChild(info);
  }

  // ---------------------------------------------------------------- camera
  const orbit = { yaw: -0.6, pitch: 0.42, dist: 8, auto: true };
  const target = CENTER.clone().setY(1);
  let drag: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; orbit.auto = false; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    orbit.yaw -= (e.clientX - drag.x) * 0.006; orbit.pitch = Math.max(0.05, Math.min(1.2, orbit.pitch + (e.clientY - drag.y) * 0.004));
    drag = { x: e.clientX, y: e.clientY };
  });
  addEventListener('wheel', e => { orbit.dist = Math.max(3, Math.min(40, orbit.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: true });

  rebuild();
  const clock = new THREE.Clock(), tmp = new THREE.Vector3();
  let time = 0;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta()); time += dt; U.uTime.value = time;
    U.uPlayer.value.set(0, -100, 0);
    if (orbit.auto) orbit.yaw += dt * 0.12;
    const cp = Math.cos(orbit.pitch);
    camera.position.set(target.x + Math.sin(orbit.yaw) * cp * orbit.dist, target.y + Math.sin(orbit.pitch) * orbit.dist, target.z + Math.cos(orbit.yaw) * cp * orbit.dist);
    camera.lookAt(target);
    if (innerWidth > 760) camera.setViewOffset(innerWidth, innerHeight, -165, 0, innerWidth, innerHeight); else camera.clearViewOffset();
    stage.sunFollow(CENTER.x, CENTER.z);
    for (const o of lights) o.l.intensity = o.p * (0.85 + Math.sin(time * 13 + o.ph) * 0.08 + Math.sin(time * 23 + o.ph) * 0.07);
    for (const t of tags) {
      tmp.copy(t.at).project(camera);
      t.el.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * innerWidth}px, ${(-tmp.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      t.el.style.display = tmp.z < 1 ? '' : 'none';
    }
    stage.focusOn(tmp.copy(target));
    stage.render();
    requestAnimationFrame(frame);
  }
  (window as any).__gallery = { state, rebuild, orbit };
  frame();
}
