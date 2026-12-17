import * as THREE from 'three';
import { hash2 } from '../core/rng';
import { blocked, supportAt } from './collision';
import { WADE_FLOOR } from './waterFx';
import { heightAt } from './height';
import { inShallow, WADE_SLOW } from './wade';
import { zoneAt } from './zones';
import { isCls } from './heroClass';
import { perk } from './heroPerks';
import { heroAtlas, HW, HH, HOX, HOY, HDIRS, HFR } from './heroSprite';
const HPX = .023; // same pixel density as the beasts (art direction)
import actUrl from './heroAction.png';
import actGlowUrl from './heroActionGlow.png';
/**
 * Hero action sheet (art line, 2026-12-08): 6×6 cells of 112×88, feet at y=84, side view facing left (mirrored when
 * facing right on screen). While one plays it replaces the 8-way walk sheet whatever the camera angle.
 */
import { HACT, type HeroAct } from './heroActs';
export type { HeroAct } from './heroActs';
const AW = 112, AH = 88, AOY = 84, ACOLS = 6, AROWS = 6;
function makeHeroSheet() {
  const a = heroAtlas();
  const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / HFR, 1 / HDIRS); return t; };
  const map = tex(a.base), emi = tex(a.glow);
  a.onReady(() => { map.needsUpdate = true; emi.needsUpdate = true; });
  return { map, emi, tips: a.tips as number[][][] };
}

// ================= pixel-art character: 火花劍士 (drawn in code) =================
const SW = 32, SH = 40, NF = 6, PX = .046;
function drawFrame(f: number) {
  const P: (string | null)[][] = Array.from({ length: SH }, () => Array(SW).fill(null)), G: (string | null)[][] = Array.from({ length: SH }, () => Array(SW).fill(null));
  let oy = 0;
  const set = (x: number, y: number, c: string, glow?: boolean) => { x = Math.round(x); y = Math.round(y + oy); if (x >= 0 && x < SW && y >= 0 && y < SH) { P[y][x] = c; if (glow) G[y][x] = c; else G[y][x] = null; } };
  const rect = (x: number, y: number, w: number, h: number, c: string) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  const ell = (cx: number, cy: number, rx: number, ry: number, c: string) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1) set(x, y, c); };
  const C = { hD: '#6e1216', h: '#b8261f', hL: '#e04a2e', hH: '#ff8a52', sk: '#ffdcc4', skS: '#eaa98c', eye: '#c0161e', eyeL: '#ff7a50', lash: '#3a0a0c',
    aD: '#4a1416', a: '#7a1e1e', aL: '#b03a2c', gold: '#e8b048', cape: '#3e0c12', capeL: '#5c141a', boot: '#3a2420', bootL: '#5e3a2a', horn: '#2a1818' };
  const walk = f >= 2, ph = walk ? f - 2 : 0;
  const bob = walk ? (ph % 2 ? -1 : 0) : (f === 1 ? 1 : 0);
  const step = walk ? [2, 0, -2, 0][ph] : 0;
  // legs (far then near)
  const leg = (x: number, dark: boolean, lift: number) => {
    rect(x, 31 - lift, 3, 3, dark ? C.skS : C.sk);
    rect(x, 34 - lift, 3, 4, dark ? C.boot : C.bootL); rect(x, 37 - lift, 4, 1, C.boot); set(x + 1, 34 - lift, C.gold);
  };
  leg(13 - step, true, walk && ph === 1 ? 1 : 0);
  leg(16 + step, false, walk && ph === 3 ? 1 : 0);
  oy = bob;
  // cape behind
  for (let y = 19; y < 33; y++) { const x0 = 10 - Math.floor((y - 19) / 3) - (walk ? 1 : 0); rect(x0, y, 14 - x0 - 1, 1, y < 22 ? C.capeL : C.cape); }
  for (let x = 5; x < 12; x += 2) set(x, 33, C.cape);
  // skirt & torso
  ell(16, 29.5, 6.5, 3, C.a); rect(10, 29, 13, 1, C.aL); for (let x = 10; x < 23; x += 3) set(x, 32, C.aD);
  rect(12, 20, 7, 9, C.a); rect(16, 21, 2, 6, C.aL); rect(12, 20, 1, 9, C.aD);
  rect(12, 27, 8, 1, C.gold); set(15, 22, C.gold); set(15, 23, '#ff5030', true);
  ell(18.5, 21.5, 2.5, 2, C.aL); set(18, 20, C.hH);
  // near arm + hand
  rect(18, 22, 2, 3, C.sk); rect(19, 25, 3, 2, C.aD);
  // ---- head ----
  ell(14, 11, 9.2, 8.6, C.hD);               // hair shadow mass
  rect(6, 12, 6, 10, C.hD); rect(7, 21, 3, 2, C.hD); set(6, 22, C.hD);
  ell(15, 10, 8.5, 8, C.h);                  // main hair
  rect(7, 12, 4, 8, C.h); set(8, 20, C.h);
  rect(11, 4, 7, 1, C.hH); rect(10, 5, 3, 1, C.hL); set(17, 5, C.hL);
  rect(10, 1, 2, 3, C.horn); set(11, 0, C.horn); rect(19, 1, 2, 3, C.horn); set(20, 0, C.horn);
  set(14, 1, C.h); set(15, 0, C.h); set(14, 2, C.h);
  ell(18, 15, 5.2, 5, C.sk);                 // face
  rect(13, 13, 1, 6, C.skS);
  // bangs (spiky)
  for (const bx of [12, 15, 18, 21]) { rect(bx, 8, 3, 3, C.h); set(bx + 1, 11, C.h); set(bx, 8, C.hL); }
  rect(12, 7, 11, 1, C.h); rect(22, 9, 2, 7, C.h); set(23, 16, C.h); rect(12, 10, 2, 9, C.h); set(12, 19, C.hD);
  // eyes
  rect(19, 13, 3, 1, C.lash); rect(19, 14, 2, 3, C.eye); set(19, 14, '#ffffff'); set(20, 16, C.eyeL); set(21, 14, C.lash);
  rect(15, 13, 2, 1, C.lash); rect(15, 14, 2, 3, C.eye); set(15, 14, '#ffffff'); set(16, 16, C.eyeL);
  set(21, 18, '#ff9a90'); set(16, 18, '#ffb0a0'); set(19, 18, '#a03a34');
  // sword (glowing) from the hand to upper right
  const fl = ['#fff0a0', '#ffc040', '#ff7020', '#e03010'];
  for (let k = 0; k < 11; k++) {
    const x = 22 + k * .85, y = 24 - k;
    set(x, y, k < 2 ? '#c8c0b8' : fl[0], k >= 2); set(x + 1, y, k < 2 ? '#a09890' : fl[1], k >= 2);
    if (k >= 2) { set(x, y + 1, fl[2], true); if (hash2(k + f * 3.1, f) > .4) set(x + 2, y - 1 + Math.round(hash2(k, f + 2)), fl[3], true); if (hash2(k * 1.7, f) > .55) set(x - 1, y - 1, fl[2], true); }
  }
  set(20, 23, C.gold); set(21, 24, C.gold); set(22, 26, C.gold); set(23, 26, C.gold); set(20, 27, C.gold);
  // outline
  const O = '#1c0a0e', out: [number, number][] = [];
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) if (!P[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => P[y + dy]?.[x + dx])) out.push([x, y]);
  for (const [x, y] of out) P[y][x] = O;
  return { P, G };
}
function makeSheet() {
  const base = document.createElement('canvas'), glow = document.createElement('canvas');
  base.width = glow.width = SW * NF; base.height = glow.height = SH;
  const bx = base.getContext('2d')!, gx = glow.getContext('2d')!;
  gx.fillStyle = '#000'; gx.fillRect(0, 0, glow.width, SH);
  for (let f = 0; f < NF; f++) {
    const { P, G } = drawFrame(f);
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      if (P[y][x]) { bx.fillStyle = P[y][x]!; bx.fillRect(f * SW + x, y, 1, 1); }
      if (G[y][x]) { gx.fillStyle = G[y][x]!; gx.fillRect(f * SW + x, y, 1, 1); }
    }
  }
  const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / NF, 1); return t; };
  return { map: tex(base), emi: tex(glow), canvas: base };
}

export interface Input { keys: Record<string, boolean> }

export class Player {
  readonly p = new THREE.Vector3(3, 0, 6);
  stamina = 1;
  grounded = true;
  private jumpHeld = false;
  winded = false;
  /** 主角 v2: 淺水 does not slow you (法師 passive) */
  waterWalk = false;
  private rollDist = 3;
  vy = 0; face = 1; walkT = 0; moving = false; running = false;
  readonly sprite: THREE.Mesh;
  private sheet = makeHeroSheet();
  private hx = 1; private hz = 0;
  private shadow: THREE.Mesh;
  readonly swordLight = new THREE.PointLight(0xff6a2a, 2.5, 4, 1.5);
  readonly tip = new THREE.Vector3();
  /** dodge (Q, emblem.ts): a short dash shown with afterimages (no dodge frames). spin = sprite lean for worldView */
  rollT = 0; private rollLen = 0.18; spin = 0;
  private ghosts: { m: THREE.Mesh; t: number; a: number }[] = [];
  private ghostAt = 0;
  private flash: THREE.Mesh;
  private lines: THREE.LineSegments;
  private lineT = 0;
  private actMesh: THREE.Mesh; private actMap: THREE.Texture; private actEmi: THREE.Texture;
  private act?: { k: HeroAct; t: number };
  /** set each frame by the world: the contract chant is going on (cast loops on its 3rd–4th frames) */
  channel = false;
  /** Play a hero action (swing / whirl / throw / hurt / down / cast). */
  play(k: HeroAct) {
    if (this.act?.k === 'down' && k !== 'down') return;
    if (k === 'down' && this.act?.k === 'down') return;
    if (k === 'hurt' && this.act && this.act.k !== 'hurt' && this.act.k !== 'cast') return; // a hurt never cuts off a swing
    this.act = { k, t: 0 };
  }
  /** back on your feet after 倒下 */
  standUp() { if (this.act?.k === 'down') this.act = undefined; }

  /** Dash 3 m along the way you are heading, fast then slowing. */
  /** dist m along the facing (back: the other way: 後躍) */
  roll(len = 0.18, dist = 3, back = false) {
    if (this.rollT > 0) return false;
    this.rollT = this.rollLen = len; this.ghostAt = 0; this.rollDist = dist;
    if (back) { this.hx = -this.hx; this.hz = -this.hz; }
    for (const g of this.ghosts) g.t = 0;
    // speed lines behind, fading over 0.3 s
    const pos = this.lines.geometry.attributes.position as THREE.BufferAttribute, sx = -this.hz, sz = this.hx;
    for (let i = 0; i < 4; i++) {
      const o = (i - 1.5) * 0.22, y = 0.35 + i * 0.28, x = this.p.x + sx * o, z = this.p.z + sz * o;
      pos.setXYZ(i * 2, x - this.hx * 0.2, this.p.y + y, z - this.hz * 0.2); pos.setXYZ(i * 2 + 1, x - this.hx * (1.1 + (i % 2) * 0.4), this.p.y + y, z - this.hz * (1.1 + (i % 2) * 0.4));
    }
    pos.needsUpdate = true; this.lineT = 0.3;
    return true;
  }

  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshLambertMaterial({ map: this.sheet.map, emissiveMap: this.sheet.emi, emissive: 0xffffff, emissiveIntensity: 1.7, alphaTest: .5, side: THREE.DoubleSide });
    // Light the flat sprite like the ground around it: its normals point straight up (same as the
    // terrain), and the back face is not flipped dark when the camera swings behind it.
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    };
    const geo = new THREE.PlaneGeometry(HW * HPX, HH * HPX); geo.translate(0, (HOY - HH / 2) * HPX, 0);
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    this.sprite = new THREE.Mesh(geo, mat); this.sprite.castShadow = true; this.sprite.receiveShadow = true; scene.add(this.sprite);
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, .6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    scene.add(this.shadow, this.swordLight);
    // flat-colour silhouettes of the current frame: afterimages and the white flash while dashing
    const sil = (col: string, op: number) => {
      const m = new THREE.MeshBasicMaterial({ map: this.sheet.map, color: col, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide });
      m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= step(0.5, texture2D(map, vMapUv).a);'); };
      const mesh = new THREE.Mesh(geo, m); mesh.visible = false; mesh.renderOrder = 3; scene.add(mesh); return mesh;
    };
    for (let i = 0; i < 4; i++) this.ghosts.push({ m: sil(i % 2 ? '#aadcff' : '#ffffff', 0), t: 0, a: 0.58 - i * 0.12 });
    this.flash = sil('#ffffff', 0.4);
    Object.assign(this.flash.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); // sits on the sprite without striping
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)),
      new THREE.LineBasicMaterial({ color: new THREE.Color(2, 2, 2), transparent: true, opacity: 0, depthWrite: false }));
    this.lines.frustumCulled = false; scene.add(this.lines);
    const lt = (url: string) => { const t = new THREE.TextureLoader().load(url); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; };
    this.actMap = lt(actUrl); this.actEmi = lt(actGlowUrl);
    const amat = mat.clone(); amat.map = this.actMap; amat.emissiveMap = this.actEmi; amat.onBeforeCompile = mat.onBeforeCompile;
    const ageo = new THREE.PlaneGeometry(AW * HPX, AH * HPX); ageo.translate(0, (AOY - AH / 2) * HPX, 0);
    const an = ageo.attributes.normal; for (let i = 0; i < an.count; i++) an.setXYZ(i, 0, 1, 0);
    this.actMesh = new THREE.Mesh(ageo, amat); this.actMesh.castShadow = true; this.actMesh.visible = false; scene.add(this.actMesh);
  }

  update(dt: number, time: number, keys: Record<string, boolean>, camYaw: number) {
    let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let iz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const len = Math.hypot(ix, iz); this.moving = len > 0;
    // running uses stamina: about 8 s of sprint, refills in about 5 s; once empty you must catch your breath
    const wantRun = !!(keys.ShiftLeft || keys.ShiftRight) && len > 0;
    if (this.stamina <= 0) this.winded = true;
    if (this.winded && this.stamina > 0.35) this.winded = false;
    this.running = wantRun && !this.winded;
    this.stamina = Math.max(0, Math.min(1, this.stamina + (this.running ? -dt / 8 : dt / 5)));
    const p = this.p;
    if (this.rollT > 0) {
      // dodging: 3 m in a straight line, no steering, fast then slow (ease-out)
      const k0 = 1 - this.rollT / this.rollLen; this.rollT = Math.max(0, this.rollT - dt);
      const ease = (k: number) => 1 - (1 - k) * (1 - k), v = this.rollDist * (ease(1 - this.rollT / this.rollLen) - ease(k0));
      const can = (x: number, z: number) => !blocked(x, z, p.y) && heightAt(x, z) <= p.y + 0.6;
      if (can(p.x + this.hx * v, p.z)) p.x += this.hx * v;
      if (can(p.x, p.z + this.hz * v)) p.z += this.hz * v;
    } else if (len) {
      ix /= len; iz /= len;
      // 淺水 −20% (法師 「潮識」 ignores it: waterWalk)
      const sp = (this.running ? 5.6 : 3.2) * dt * (!this.waterWalk && inShallow(p.x, p.z) ? WADE_SLOW : 1) * (isCls('archer') && ['moss', 'shroom'].includes(zoneAt(p.x, p.z).biome) ? 1.15 : 1); // 森之子
      const cy = Math.cos(camYaw), sy = Math.sin(camYaw);
      const mx = (ix * cy + iz * sy) * sp, mz = (-ix * sy + iz * cy) * sp;
      // stuck inside something (e.g. a building went up on top of you): let the player walk out
      const stuck = blocked(p.x, p.z, p.y);
      // ledges taller than a step need a jump
      const can = (x: number, z: number) => (stuck || !blocked(x, z, p.y)) && heightAt(x, z) <= p.y + 0.6;
      if (can(p.x + mx, p.z)) p.x += mx;
      if (can(p.x, p.z + mz)) p.z += mz;
      if (Math.abs(ix) > .1) this.face = ix > 0 ? 1 : -1;
      const ml = Math.hypot(mx, mz) || 1; this.hx = mx / ml; this.hz = mz / ml;
      this.walkT += sp * 2.6;
    }
    // 淺水 (12/17): supportAt answers 0 where there is nothing to stand on, which kept the hero walking on the lake
    // surface; with no real surface underfoot follow the ground, so the lake bed is under the water and the legs are in it
    const sup = supportAt(p.x, p.z, p.y), bed = Math.max(heightAt(p.x, p.z), WADE_FLOOR), g = sup > 0.001 ? Math.max(sup, bed) : bed;
    const jump = !!keys.Space;
    if (jump && !this.jumpHeld && this.grounded) { this.vy = 7.6; this.grounded = false; }
    this.jumpHeld = jump;
    if (this.vy > 0 || p.y > g + 0.06) {
      this.vy -= 22 * dt; p.y += this.vy * dt;
      if (p.y <= g) { p.y = g; this.vy = 0; this.grounded = true; } else this.grounded = false;
    } else { p.y += (g - p.y) * Math.min(1, dt * 18); this.vy = 0; this.grounded = true; }

    const fr = this.moving ? 2 + (Math.floor(this.walkT) % 4) : Math.floor(time * 1.7) % 2;
    // pick the drawn direction from the heading relative to the camera
    const cx = Math.sin(camYaw), cz = Math.cos(camYaw);
    const a = Math.atan2(cx * this.hx + cz * this.hz, cx * -this.hz + cz * this.hx), dir = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    for (const t of [this.sheet.map, this.sheet.emi]) t.offset.set(fr / HFR, 1 - (dir + 1) / HDIRS);
    this.sprite.position.copy(p); this.sprite.rotation.y = camYaw; this.sprite.scale.set(1, 1, 1); this.spin = 0;
    // action sheet: side view, mirrored when heading right on screen
    if (this.act) {
      const A = HACT[this.act.k]; this.act.t += dt;
      if (this.act.t >= A.dur) { if (A.hold) this.act.t = A.dur * 0.999; else if (this.act.k === 'cast' && this.channel) this.act.t = A.dur * 2 / ACOLS; else this.act = undefined; }
      // the contract chant loops between the 3rd and 4th frames
      if (this.act?.k === 'cast' && this.channel && this.act.t >= A.dur * 4 / ACOLS) this.act.t = A.dur * 2 / ACOLS;
    } else if (this.channel) this.act = { k: 'cast', t: 0 };
    this.sprite.visible = !this.act; this.actMesh.visible = !!this.act;
    if (this.act) {
      const A = HACT[this.act.k], col = Math.min(ACOLS - 1, Math.floor(this.act.t / A.dur * ACOLS));
      const sr = this.hx * Math.cos(camYaw) - this.hz * Math.sin(camYaw), right = Math.abs(sr) > 0.2 ? sr > 0 : this.face >= 0;
      for (const t of [this.actMap, this.actEmi]) { t.repeat.set((right ? -1 : 1) / ACOLS, 1 / AROWS); t.offset.set((col + (right ? 1 : 0)) / ACOLS, 1 - (A.row + 1) / AROWS); }
      this.actMesh.position.copy(p); this.actMesh.rotation.set(0, camYaw, 0);
    }
    // dodge: lean 8° into the dash with a 40% white layer; drop an afterimage every quarter of the way
    const dashing = this.rollT > 0;
    if (dashing) this.spin = -0.14 * (this.face >= 0 ? 1 : -1);
    this.flash.visible = dashing; if (dashing) { this.flash.position.copy(p); this.flash.rotation.set(0, camYaw, this.spin); }
    const fire = perk('roll'); // 疾閃: red afterimages
    if (dashing) {
      const k = 1 - this.rollT / this.rollLen;
      while (this.ghostAt < 4 && k >= this.ghostAt / 4) {
        const g = this.ghosts[this.ghostAt++]; g.t = 0.3 + this.rollT; g.m.position.copy(p); g.m.rotation.set(0, camYaw, this.spin);
        (g.m.material as THREE.MeshBasicMaterial).color.set(fire ? (this.ghostAt % 2 ? '#ff6a2a' : '#ffb040') : (this.ghostAt % 2 ? '#ffffff' : '#aadcff'));
      }
    }
    for (const g of this.ghosts) {
      g.t -= dt; g.m.visible = g.t > 0;
      if (g.t > 0) (g.m.material as THREE.MeshBasicMaterial).opacity = g.a * Math.min(1, g.t / 0.3);
    }
    this.lineT = Math.max(0, this.lineT - dt); (this.lines.material as THREE.LineBasicMaterial).opacity = this.lineT / 0.3;
    this.shadow.position.set(p.x, p.y + .03, p.z);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const tp = this.sheet.tips[dir][fr], tx = (tp[0] - HOX) * HPX, ty = (HOY - tp[1]) * HPX;
    this.tip.set(p.x + rx * tx, p.y + ty, p.z + rz * tx);
    this.swordLight.position.copy(this.tip);
    this.swordLight.intensity = 2.2 + Math.sin(time * 23) * .4 + Math.sin(time * 37) * .3;
  }
}
