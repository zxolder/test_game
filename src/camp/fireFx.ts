import * as THREE from 'three';

/**
 * 營火燒柴 (12/17, v213 follow-up): the campfire's flame model grows with its light radius.
 * The building's own voxel flame stays as the small base; this adds flickering voxel flame tongues on top
 * whose height follows fk (0 at 8 m … 1 at 17 m), a pile of fresh logs that appears as wood is added,
 * rising embers (more when bigger) and a warm glow on the ground. Pixel-stepped at 12 fps like the sprites.
 *
 *   const b = new CampBlaze(); campfireGroup.add(b.obj);  … each frame: b.update(time, fk, dark)
 */
const T = 6, PER = 5, N = T * PER, LOGS = 6, EMB = 40;
const COL = [0xd8401a, 0xff6a1a, 0xff9a2a, 0xffc84a, 0xffe8a0].map(c => new THREE.Color(c).multiplyScalar(1.1));

export class CampBlaze {
  obj = new THREE.Group();
  private tongues: THREE.InstancedMesh; private logs: THREE.InstancedMesh;
  private emb: THREE.Points; private ep = new Float32Array(EMB * 3); private es = new Float32Array(EMB); private glow: THREE.Mesh;
  private d = new THREE.Object3D(); private seed = Array.from({ length: T }, () => Math.random());
  private step = -1;

  constructor() {
    this.tongues = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), N);
    this.tongues.frustumCulled = false;
    this.logs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x6a4024 }), LOGS);
    // fresh logs leaning into the fire, a teepee that fills in as wood is added
    for (let i = 0; i < LOGS; i++) {
      const a = i / LOGS * 6.283 + 0.3; this.d.position.set(Math.cos(a) * 0.26, 0.3, Math.sin(a) * 0.26);
      this.d.rotation.set(0, -a, 0); this.d.rotateZ(1.0); this.d.scale.set(0.62, 0.12, 0.12); this.d.updateMatrix();
      this.logs.setMatrixAt(i, this.d.matrix); this.logs.setColorAt(i, new THREE.Color(i % 2 ? 0x7a4a2a : 0x5a3620));
    }
    this.logs.count = 0;
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(this.ep, 3));
    this.emb = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffb04a, size: 0.07, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.emb.frustumCulled = false;
    for (let i = 0; i < EMB; i++) this.es[i] = Math.random();
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { a: { value: 0.3 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vP;void main(){vP=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float a;varying vec2 vP;void main(){float r=length(vP);r=floor(r*10.)/10.;gl_FragColor=vec4(vec3(1.,.5,.18)*pow(1.-r,2.)*a,1.);}',
    }));
    this.glow.position.y = 0.04;
    this.obj.add(this.glow, this.logs, this.tongues, this.emb);
  }

  /** fk: 0 at the base 8 m light … 1 at 17 m; dark: 0 day … 1 night (the glow only shows when it is dark) */
  update(t: number, fk: number, dark = 1) {
    // embers rise every frame; the flame shape changes in 12 fps steps
    const live = Math.round(EMB * (0.2 + fk * 0.8)), H = 0.9 + fk * 2.2;
    for (let i = 0; i < EMB; i++) {
      if (i >= live) { this.ep[i * 3 + 1] = -50; continue; }
      const k = (this.es[i] + t * (0.35 + (i % 5) * 0.06)) % 1, a = i * 2.4 + t * 0.6;
      this.ep.set([Math.cos(a) * (0.15 + k * 0.5) + Math.sin(t * 2 + i) * 0.1, 0.3 + k * H * 1.3, Math.sin(a) * (0.15 + k * 0.5)], i * 3);
    }
    this.emb.geometry.attributes.position.needsUpdate = true;
    (this.emb.material as THREE.PointsMaterial).opacity = 0.9;
    (this.glow.material as THREE.ShaderMaterial).uniforms.a.value = (0.15 + fk * 0.35) * (0.4 + dark * 0.6) * (0.9 + Math.sin(t * 11) * 0.1);
    this.glow.scale.setScalar(1.6 + fk * 2.6);
    this.logs.count = Math.min(LOGS, Math.round(fk * LOGS + (fk > 0.02 ? 1 : 0)));

    const st = Math.floor(t * 12); if (st === this.step) return; this.step = st;
    const s = 0.5 + fk * 1.25; // whole flame scale: base size … about 2.5× at full burn
    // separate tongues (the middle one tallest), each a stack of shrinking blocks: red-orange at the root, pale yellow at the tip
    for (let j = 0; j < T; j++) {
      const q = this.seed[j], mid = j === 0, a = j / (T - 1) * 6.283 + q, rr = mid ? 0 : 0.2 * s;
      const flick = 0.55 + 0.45 * (Math.sin(st * (1.3 + q) + q * 40) * 0.5 + 0.5), len = Math.max(1, Math.round((mid ? PER : PER - 1 - (j % 2)) * flick));
      const lean = Math.sin(st * 0.9 + j) * 0.03 * s;
      for (let i = 0; i < PER; i++) {
        const id = j * PER + i;
        if (i >= len) { this.d.scale.setScalar(0); this.d.updateMatrix(); this.tongues.setMatrixAt(id, this.d.matrix); continue; }
        const k = i / PER, w = (mid ? 0.2 : 0.14) * s * (1 - k * 0.6), y = (0.1 + i * (mid ? 0.17 : 0.13)) * s;
        this.d.position.set(Math.cos(a) * rr * (1 - k * 0.6) + lean * i, y, Math.sin(a) * rr * (1 - k * 0.6)); this.d.rotation.set(0, a, 0);
        this.d.scale.set(w, w * 1.1, w); this.d.updateMatrix();
        this.tongues.setMatrixAt(id, this.d.matrix);
        this.tongues.setColorAt(id, COL[Math.min(4, i + (len - i <= 1 ? 1 : 0) + (mid ? 0 : 0))]);
      }
    }
    this.tongues.instanceMatrix.needsUpdate = true; if (this.tongues.instanceColor) this.tongues.instanceColor.needsUpdate = true;
  }
  dispose() { this.obj.removeFromParent(); this.obj.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); }
}
