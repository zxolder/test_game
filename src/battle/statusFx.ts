import * as THREE from 'three';

/**
 * 三位主角 v2 (12/17) status art, all attached objects the caller adds, moves and ticks itself:
 *  - HunterMark  獵契者: a red pixel "!" diamond over the head, bobbing and pulsing, plus a faint red ring at the feet.
 *                Drawn on top of everything (depthTest off) so it reads at night and behind trees.
 *  - Telegraph   敵人蓄力 / 巢主範圍技: a red ground circle; the outline is there at once, the fill grows from the
 *                centre with the charge (set(k) 0→1), then flashes white on release (fire()).
 *  - StunStars   暈眩: three yellow pixel stars circling over the head, the ones behind dimmer and smaller.
 *
 *   const m = new HunterMark(); unit.root.add(m.obj); m.obj.position.y = unitHeight + 0.35; … m.update(t); … m.dispose();
 *   const tg = new Telegraph(R); scene.add(tg.obj); tg.obj.position.set(x, groundY + 0.04, z); tg.set(k); … tg.fire() → keep ticking until tg.update(dt) returns false
 *   const st = new StunStars(width); unit.root.add(st.obj); st.obj.position.y = unitHeight + 0.15; st.update(t); … st.dispose();
 */

/** a tiny pixel canvas → nearest-filtered texture */
function pixTex(rows: string[], pal: Record<string, string>) {
  const h = rows.length, w = rows[0].length, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const MARK = pixTex([
  '.....kk.....', '....kRRk....', '...kRwwRk...', '..kRRwwRRk..', '.kRRRwwRRRk.', 'kRRRRwwRRRRk',
  'kRRRRwwRRRRk', '.kRRRRRRRRk.', '..kRRwwRRk..', '...kRwwRk...', '....kRRk....', '.....kk.....'],
  { k: '#2a0810', R: '#e8283a', w: '#fff4f0' });
const STAR = pixTex(['...y...', '...y...', '..yYy..', 'yyYWYyy', '..yYy..', '...y...', '...y...'], { y: '#ffc83a', Y: '#ffe68a', W: '#ffffff' });

let GLOW: THREE.CanvasTexture | null = null;
function glowTex() {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (GLOW = new THREE.CanvasTexture(cv));
}

export class HunterMark {
  obj = new THREE.Group();
  private icon: THREE.Sprite; private halo: THREE.Sprite; private foot: THREE.Mesh; private hm: THREE.SpriteMaterial;
  /** footY: where the ground is relative to the parent (usually -(mark height)) so the ring sits on it */
  constructor(size = 0.5) {
    this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: MARK, depthTest: false, depthWrite: false, transparent: true }));
    this.icon.scale.setScalar(size); this.icon.renderOrder = 20;
    this.hm = new THREE.SpriteMaterial({ map: glowTex(), color: 0xff3040, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
    this.halo = new THREE.Sprite(this.hm); this.halo.scale.setScalar(size * 1.7); this.halo.renderOrder = 19;
    const fm = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, // seen through tall grass
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float t;varying vec2 vUv;void main(){vec2 q=floor((vUv*2.-1.)*12.)/12.;float r=length(q);float an=atan(q.y,q.x);
        float a=(1.-smoothstep(0.,.12,abs(r-.82)))*step(0.,sin(an*4.+t*3.))*.55;if(a<.05)discard;gl_FragColor=vec4(1.,.18,.22,a);}`,
    });
    this.foot = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), fm); this.foot.renderOrder = 3;
    this.obj.add(this.halo, this.icon, this.foot);
  }
  /** ground offset below the mark, in the parent's space */
  set footY(y: number) { this.foot.position.y = y; }
  update(t: number) {
    const b = Math.sin(t * 5) * 0.06, p = 0.75 + 0.25 * Math.sin(t * 9);
    this.icon.position.y = this.halo.position.y = b;
    this.hm.opacity = p * 0.6;
    (this.foot.material as THREE.ShaderMaterial).uniforms.t.value = t;
  }
  dispose() { this.obj.removeFromParent(); this.icon.material.dispose(); this.hm.dispose(); (this.foot.material as THREE.Material).dispose(); this.foot.geometry.dispose(); }
}

export class Telegraph {
  obj: THREE.Mesh; private m: THREE.ShaderMaterial; private ghost: THREE.Mesh; private fired = -1;
  constructor(radius: number, col = '#ff2a3a') {
    this.m = new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 }, f: { value: 0 }, t: { value: 0 }, o: { value: 1 }, col: { value: new THREE.Color(col) }, px: { value: Math.max(10, radius * 7) } },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float k,f,t,px,o;uniform vec3 col;varying vec2 vUv;
        void main(){vec2 q=floor((vUv*2.-1.)*px)/px;float r=length(q);if(r>1.)discard;
          float edge=1.-smoothstep(.0,2./px,1.-r);                        // the rim, always there
          float fill=step(r,k)*.32+(1.-smoothstep(0.,2./px,abs(r-k)))*.6;  // the growing disc and its bright front
          float tick=step(.5,fract(atan(q.y,q.x)*8./6.2832+t*.4))*step(.9,r)*.25;
          float a=max(edge*.95,fill)+tick;a*=.85+.15*sin(t*18.)*step(.8,k);
          vec3 c=mix(col,vec3(1.),f);a=mix(a,(1.-r*.5)*1.,f);a*=1.-max(0.,f-.6)*2.5;
          a*=o;if(a<.03)discard;gl_FragColor=vec4(c,a);}`,
    });
    this.obj = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), this.m); this.obj.renderOrder = 4;
    // a dim copy drawn without the depth test, so the circle still reads through tall grass and bushes
    const gm = this.m.clone(); gm.depthTest = false; gm.uniforms = { ...this.m.uniforms, o: { value: 0.4 } }; // shares k, f, t with the main pass
    this.ghost = new THREE.Mesh(this.obj.geometry, gm); this.ghost.renderOrder = 3; this.obj.add(this.ghost);
  }
  /** charge progress 0..1 */
  set(k: number) { this.m.uniforms.k.value = Math.max(0, Math.min(1, k)); }
  /** the attack lands: white flash, then fades (keep calling update until it returns false) */
  fire() { if (this.fired < 0) this.fired = 0; this.m.uniforms.k.value = 1; }
  /** returns false once a fired telegraph has faded out (it removes itself) */
  update(dt: number, t = performance.now() / 1000) {
    this.m.uniforms.t.value = t;
    if (this.fired >= 0) { this.fired += dt; this.m.uniforms.f.value = Math.min(1, this.fired / 0.25); if (this.fired > 0.25) { this.dispose(); return false; } }
    return true;
  }
  /** cancelled (interrupted / stunned): just remove it */
  dispose() { this.obj.removeFromParent(); this.m.dispose(); (this.ghost.material as THREE.Material).dispose(); this.obj.geometry.dispose(); }
}

export class StunStars {
  obj = new THREE.Group(); private stars: THREE.Sprite[] = [];
  constructor(private w = 0.5, n = 3) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: STAR, depthWrite: false, transparent: true })); s.renderOrder = 18;
      this.stars.push(s); this.obj.add(s);
    }
  }
  update(t: number) {
    this.stars.forEach((s, i) => {
      const a = t * 4.2 + i * 6.283 / this.stars.length, front = Math.sin(a); // + = towards the camera side (roughly)
      s.position.set(Math.cos(a) * this.w, Math.sin(t * 7 + i) * 0.03, front * this.w * 0.45);
      s.scale.setScalar(0.2 * (0.8 + 0.25 * front));
      s.material.opacity = 0.65 + 0.35 * front; s.material.rotation = Math.floor(t * 8 + i) % 2 ? 0.785 : 0; // pixel twinkle: flips 45°
    });
  }
  dispose() { this.obj.removeFromParent(); this.stars.forEach(s => s.material.dispose()); }
}
