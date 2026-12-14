import * as THREE from 'three';

/**
 * Compatibility mode: some GPUs fail to build the voxel (MeshStandardMaterial) shader, which leaves every
 * building, fence and campfire invisible with only its shadow drawn, while the simpler Lambert sprites and
 * ground still work. When the renderer reports a shader error (or the player presses F9) every standard
 * material is swapped for a Lambert one with the same voxel patches, and the choice is remembered.
 */
let on = (() => { try { return localStorage.getItem('bf.safegfx') === '1'; } catch { return false; } })();
let note: HTMLElement | null = null;
const swapped = new WeakMap<THREE.Material, THREE.Material>();

function show(extra = '') {
  if (!note) { note = document.createElement('div'); note.style.cssText = 'position:fixed;left:8px;bottom:6px;z-index:50;font:11px/1.4 sans-serif;color:#f3e3c0;background:rgba(30,22,14,.72);padding:3px 8px;border-radius:4px;pointer-events:none;max-width:60vw'; document.body.appendChild(note); }
  note.textContent = on ? `相容畫面已開啟（F9 切換）${extra}` : '';
  note.style.display = on ? '' : 'none';
  // it sat on top of the battle log: show it for 10 s, then get out of the way
  if (on) { const n = note; setTimeout(() => { n.style.display = 'none'; }, 10000); }
}

function toLambert(m: THREE.MeshStandardMaterial) {
  let l = swapped.get(m);
  if (!l) {
    const n = new THREE.MeshLambertMaterial({ color: m.color, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, map: m.map, transparent: m.transparent, opacity: m.opacity, side: m.side, vertexColors: m.vertexColors, alphaTest: m.alphaTest, depthWrite: m.depthWrite });
    n.onBeforeCompile = m.onBeforeCompile;
    const key = m.customProgramCacheKey.bind(m); n.customProgramCacheKey = () => key() + '-lambert';
    n.userData = m.userData; n.name = m.name;
    swapped.set(m, n); l = n;
  }
  return l;
}

export function safeGfxScan(scene: THREE.Scene) {
  if (!on) return;
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !(mesh.material as THREE.MeshStandardMaterial)?.isMeshStandardMaterial) return;
    const old = mesh.material as THREE.MeshStandardMaterial, l = toLambert(old);
    mesh.material = l;
    const mats = mesh.parent?.userData.mats as THREE.Material[] | undefined; // setFade keeps its own list
    if (mats) { const i = mats.indexOf(old); if (i >= 0) mats[i] = l; }
  });
}

export function initSafeGfx(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  show();
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join(' ').trim();
    console.error('[safeGfx] shader failed:', log);
    (window as unknown as { __shaderErr?: string }).__shaderErr = log;
    if (!on) { on = true; try { localStorage.setItem('bf.safegfx', '1'); } catch { /* ignore */ } }
    show(log ? `：${log.slice(0, 80)}` : '');
    safeGfxScan(scene);
  };
  toggle = () => { on = !on; try { localStorage.setItem('bf.safegfx', on ? '1' : '0'); } catch { /* ignore */ } if (on) { show(); safeGfxScan(scene); } else location.reload(); };
  addEventListener('keydown', e => { if (e.key !== 'F9') return; e.preventDefault(); toggle(); });
}
let toggle = () => {};
/** 相容畫面 (same as F9; turning it off reloads the page) */
export const safeGfx = { get on() { return on; }, toggle: () => toggle() };
