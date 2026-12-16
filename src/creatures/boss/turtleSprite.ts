// 森冠巨龜 (chapter 1 boss) — the art line's big pixel sprite (turtleShape.ts), baked by tools/bakeBoss.mjs into
// 8 directions × 4 walk frames of 360×360. Two looks: corrupt (boss night) and purified (after it falls).
// Plugs into Creature in place of a PixelBeast (Creature.useSprite): same billboard rules, white hit flash.
import * as THREE from 'three';
import cUrl from '../art/turtleC.png';
import cGlowUrl from '../art/turtleCGlow.png';
import pUrl from '../art/turtleP.png';
import pGlowUrl from '../art/turtlePGlow.png';

const DIRS = 8, FR = 4, SIZE = 360, OY = SIZE - 60, PX = 0.03;
const loader = new THREE.TextureLoader();
const tex = (u: string) => { const t = loader.load(u); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / FR, 1 / DIRS); return t; };
let cache: Record<string, THREE.Texture> | null = null;
const T = () => cache ??= { c: tex(cUrl), cg: tex(cGlowUrl), p: tex(pUrl), pg: tex(pGlowUrl) };

export class TurtleSprite {
  readonly mesh: THREE.Mesh;
  flashU = { value: 0 };
  private mat: THREE.MeshLambertMaterial;
  private map: THREE.Texture; private emi: THREE.Texture;
  private dir = 0; private frame = 0; private ft = 0; private p2 = false; private t = 0;
  /** world height of the sprite (shell + crown) for bars and floating text */
  static readonly HEIGHT = 8.2;
  constructor(root: THREE.Object3D, corrupt = true) {
    const t = T();
    this.map = (corrupt ? t.c : t.p).clone(); this.emi = (corrupt ? t.cg : t.pg).clone();
    const geo = new THREE.PlaneGeometry(SIZE * PX, SIZE * PX); geo.translate(0, (OY - SIZE / 2) * PX, 0);
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const mat = new THREE.MeshLambertMaterial({ map: this.map, emissiveMap: this.emi, emissive: 0xffffff, emissiveIntensity: 1.6, alphaTest: .5, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz *= max(0.2, 1.0 - 0.55 / length(mvPosition.xyz));\n gl_Position = projectionMatrix * mvPosition;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
      sh.uniforms.uFlash = this.flashU; sh.fragmentShader = 'uniform float uFlash;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.9), uFlash);');
    };
    this.mat = mat; this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    const v = new THREE.Vector3();
    this.mesh.onBeforeRender = (_r, _s, cam) => {
      if (!(cam as THREE.PerspectiveCamera).isPerspectiveCamera) return;
      root.getWorldPosition(v);
      const dx = cam.position.x - v.x, dz = cam.position.z - v.z, l = Math.hypot(dx, dz) || 1, cx = dx / l, cz = dz / l;
      const ry = root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
      const a = Math.atan2(cx * fx + cz * fz, cx * -fz + cz * fx);
      this.dir = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
      this.mesh.rotation.y = Math.atan2(dx, dz) - ry;
      for (const t of [this.map, this.emi]) t.offset.set(this.frame / FR, 1 - (this.dir + 1) / DIRS);
      this.mesh.updateMatrixWorld();
      this.mesh.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, this.mesh.matrixWorld);
      this.mesh.normalMatrix.getNormalMatrix(this.mesh.modelViewMatrix);
    };
    root.add(this.mesh);
  }
  update(time: number, moving: boolean, dt: number) {
    this.t = time;
    // a heavy walk: 4 frames at 4 fps; standing still holds the first
    if (moving) { this.ft += dt * 4; this.frame = Math.floor(this.ft) % FR; } else { this.ft = 0; this.frame = 0; }
    // second phase: the violet crystals burn brighter and flicker
    this.mat.emissiveIntensity = this.p2 ? 2.8 + Math.sin(time * 9) * 0.5 + (Math.sin(time * 23) > 0.92 ? 0.8 : 0) : 1.6;
  }
  phase2() { this.p2 = true; }
  /** the end: violet crystal shards burst off the shell, then the purified look takes over */
  purify(scene: THREE.Object3D) {
    this.p2 = false;
    const at = new THREE.Vector3(); this.mesh.getWorldPosition(at); at.y += 4;
    burst(scene, at);
    setTimeout(() => {
      const t = T(); this.map.dispose(); this.emi.dispose();
      this.map = t.p.clone(); this.emi = t.pg.clone(); this.mat.map = this.map; this.mat.emissiveMap = this.emi; this.mat.needsUpdate = true;
    }, 700);
  }
  /** Creature calls these on any pixel sprite */
  play() { return false; }
  stand() { /* no action sheet */ }
  unfog() { /* never fogged */ }
}

/** violet crystal shards flying off and fading (≈1.6 s) */
function burst(scene: THREE.Object3D, at: THREE.Vector3) {
  const N = 90, pos = new Float32Array(N * 3), vel: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, up = 0.3 + Math.random() * 0.9, sp = 3 + Math.random() * 6;
    vel.push(new THREE.Vector3(Math.cos(a) * sp, up * sp, Math.sin(a) * sp));
    pos[i * 3] = at.x + (Math.random() - .5) * 5; pos[i * 3 + 1] = at.y + (Math.random() - .5) * 3; pos[i * 3 + 2] = at.z + (Math.random() - .5) * 5;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: new THREE.Color('#c48cff').multiplyScalar(2.2), size: 0.28, transparent: true, depthWrite: false, toneMapped: false });
  const p = new THREE.Points(g, m); scene.add(p);
  let last = performance.now(); const t0 = last;
  const step = () => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000), k = (now - t0) / 1600; last = now;
    for (let i = 0; i < N; i++) { const v = vel[i]; v.y -= 6 * dt; v.multiplyScalar(1 - dt * 0.8); pos[i * 3] += v.x * dt; pos[i * 3 + 1] += v.y * dt; pos[i * 3 + 2] += v.z * dt; }
    g.attributes.position.needsUpdate = true; m.opacity = Math.max(0, 1 - k);
    if (k < 1) requestAnimationFrame(step); else { scene.remove(p); g.dispose(); m.dispose(); }
  };
  requestAnimationFrame(step);
}
