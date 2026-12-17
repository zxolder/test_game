import * as THREE from 'three';
import { heightAt } from './height';

// 雨天 (art line 12/17, replaces the screen-streak placeholder): real 3D rain around the camera.
// - Rain: short slanted streaks in a 34 × 16 × 34 m box that follows the camera target; each drop knows the ground
//   height where it falls and turns into a splash there. Storm = more, faster, more slant.
// - Splashes: 4 tiny pixels popping out of a white dot, 0.28 s.
// - Puddle material: dark sky-tinted water, a bright rim, animated ripple rings (rain only), pixel-snapped.
// One draw call each for rain and splashes. 相容畫面 / lite: half the drops.

const BOX = 17, TOP = 12, LEN = 0.55;
export class RainFx {
  private n: number; private P: Float32Array; private D: Float32Array; // D: x, z, y, ground, speed
  private geo = new THREE.BufferGeometry(); private lines: THREE.Mesh;
  private sp: Float32Array; private sa: Float32Array; private sGeo = new THREE.BufferGeometry(); private splash: THREE.Points;
  private sT: Float32Array; private hit: Float32Array; private sNext = 0;
  private k = 0; // 0..1 fade
  private cx = 0; private cz = 0;
  constructor(scene: THREE.Scene, max = 2400) {
    // each drop is a thin quad (4 verts) widened in view space, so it never thins away at a low render scale
    this.n = max; this.P = new Float32Array(max * 12); this.D = new Float32Array(max * 5);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    const al = new Float32Array(max * 4), sd = new Float32Array(max * 4), ix = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) { al.set([0, 0, 1, 1], i * 4); sd.set([-1, 1, -1, 1], i * 4); ix.set([0, 1, 2, 1, 3, 2].map(v => v + i * 4), i * 6); }
    this.geo.setAttribute('a', new THREE.BufferAttribute(al, 1)); this.geo.setAttribute('sd', new THREE.BufferAttribute(sd, 1)); this.geo.setIndex(new THREE.BufferAttribute(ix, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 }, col: { value: new THREE.Color(0xd8e6f4) }, dir: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: `attribute float a,sd;uniform vec3 dir;varying float vA,vN;void main(){vA=a;vec4 v=modelViewMatrix*vec4(position,1.);
        vec3 d=(viewMatrix*vec4(dir,0.)).xyz;vec2 s=normalize(vec2(-d.y,d.x)+1e-5);v.xy+=s*sd*max(.008,-v.z*.0012);vN=smoothstep(2.,5.,-v.z);gl_Position=projectionMatrix*v;}`,
      fragmentShader: 'uniform float k;uniform vec3 col;varying float vA,vN;void main(){gl_FragColor=vec4(col,(.12+.5*vA)*k*vN);}', // drops right by the camera fade out
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.lines = new THREE.Mesh(this.geo, mat); this.lines.frustumCulled = false; this.lines.renderOrder = 3; scene.add(this.lines);
    const SN = 320; this.sp = new Float32Array(SN * 3 * 5); this.sa = new Float32Array(SN * 5); this.sT = new Float32Array(SN).fill(9); this.hit = new Float32Array(SN * 3);
    this.sGeo.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage));
    this.sGeo.setAttribute('a', new THREE.BufferAttribute(this.sa, 1).setUsage(THREE.DynamicDrawUsage));
    const smat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 } },
      vertexShader: 'attribute float a;varying float vA;void main(){vA=a;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(30./-m.z,1.,3.);gl_Position=projectionMatrix*m;}',
      fragmentShader: 'uniform float k;varying float vA;void main(){gl_FragColor=vec4(.86,.93,1.,vA*k*.85);}',
      transparent: true, depthWrite: false,
    });
    this.splash = new THREE.Points(this.sGeo, smat); this.splash.frustumCulled = false; this.splash.renderOrder = 3; scene.add(this.splash);
    for (let i = 0; i < max; i++) this.drop(i, true);
  }
  private drop(i: number, any: boolean) {
    const D = this.D, x = this.cx + (Math.random() * 2 - 1) * BOX, z = this.cz + (Math.random() * 2 - 1) * BOX;
    D[i * 5] = x; D[i * 5 + 1] = z; D[i * 5 + 3] = heightAt(x, z);
    D[i * 5 + 2] = D[i * 5 + 3] + (any ? Math.random() : 0.8 + Math.random() * 0.2) * TOP; D[i * 5 + 4] = 0.85 + Math.random() * 0.3;
  }
  private pop(x: number, y: number, z: number) {
    const i = this.sNext; this.sNext = (i + 1) % this.sT.length; this.sT[i] = 0;
    this.hit[i * 3] = x; this.hit[i * 3 + 1] = y + 0.03; this.hit[i * 3 + 2] = z;
  }
  /**
   * @param center where the player stands (the box follows it)
   * @param on rain is falling here (wet weather, not in a cave or a menu)
   * @param storm heavier and windier
   */
  update(dt: number, center: THREE.Vector3, on: boolean, storm: boolean, lite = false) {
    this.k += ((on ? 1 : 0) - this.k) * Math.min(1, dt * 1.2);
    const vis = this.k > 0.01; this.lines.visible = this.splash.visible = vis; if (!vis) return;
    (this.lines.material as THREE.ShaderMaterial).uniforms.k.value = this.k; (this.splash.material as THREE.ShaderMaterial).uniforms.k.value = this.k;
    // keep drops inside the box as the player moves (wrap, not respawn, so it never pops)
    const dx = center.x - this.cx, dz = center.z - this.cz; this.cx = center.x; this.cz = center.z;
    const use = Math.floor(this.n * (storm ? 1 : 0.6) * (lite ? 0.5 : 1)), V = storm ? 17 : 13, wx = storm ? 0.32 : 0.12, wz = storm ? 0.12 : 0.05;
    const P = this.P, D = this.D; (this.lines.material as THREE.ShaderMaterial).uniforms.dir.value.set(wx, 1, wz).normalize();
    let splashes = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 12;
      if (i >= use) { P[o + 1] = P[o + 4] = P[o + 7] = P[o + 10] = -999; continue; }
      let x = D[i * 5], z = D[i * 5 + 1];
      if (Math.abs(dx) + Math.abs(dz) > 0) {
        let moved = false;
        if (x - this.cx > BOX) { x -= 2 * BOX; moved = true; } else if (x - this.cx < -BOX) { x += 2 * BOX; moved = true; }
        if (z - this.cz > BOX) { z -= 2 * BOX; moved = true; } else if (z - this.cz < -BOX) { z += 2 * BOX; moved = true; }
        if (moved) { D[i * 5] = x; D[i * 5 + 1] = z; const g = heightAt(x, z); D[i * 5 + 2] += g - D[i * 5 + 3]; D[i * 5 + 3] = g; }
      }
      const s = V * D[i * 5 + 4] * dt;
      D[i * 5 + 2] -= s; D[i * 5] = x -= s * wx; D[i * 5 + 1] = z -= s * wz;
      const y = D[i * 5 + 2];
      if (y <= D[i * 5 + 3]) {
        // only splash near the player (cheap, and far splashes are too small to see)
        if (splashes < 14 && Math.abs(x - this.cx) < 9 && Math.abs(z - this.cz) < 9 && Math.random() < 0.5) { this.pop(x, D[i * 5 + 3], z); splashes++; }
        this.drop(i, false); continue;
      }
      const tx = x + LEN * wx, ty = y + LEN, tz = z + LEN * wz;
      P[o] = P[o + 3] = x; P[o + 1] = P[o + 4] = y; P[o + 2] = P[o + 5] = z; P[o + 6] = P[o + 9] = tx; P[o + 7] = P[o + 10] = ty; P[o + 8] = P[o + 11] = tz;
    }
    this.geo.attributes.position.needsUpdate = true;
    // splashes: a centre dot and 4 droplets hopping out
    for (let i = 0; i < this.sT.length; i++) {
      if (this.sT[i] > 1) continue;
      const T = (this.sT[i] += dt / 0.28), hx = this.hit[i * 3], hy = this.hit[i * 3 + 1], hz = this.hit[i * 3 + 2];
      for (let j = 0; j < 5; j++) {
        const o = (i * 5 + j) * 3, q = i * 5 + j, r = j ? 0.04 + T * 0.14 : 0, h = j ? Math.sin(Math.min(1, T) * Math.PI) * 0.1 : 0;
        this.sp[o] = hx + DIR[j][0] * r; this.sp[o + 1] = hy + h; this.sp[o + 2] = hz + DIR[j][1] * r;
        this.sa[q] = T > 1 ? 0 : (1 - T) * (j ? 0.9 : 1);
      }
    }
    this.sGeo.attributes.position.needsUpdate = true; this.sGeo.attributes.a.needsUpdate = true;
  }
}
const DIR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------------------------------------------------------------- puddles
/** Shared puddle material: call tickPuddles(t, raining) each frame. */
export const puddleMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: 0 }, rain: { value: 1 }, sky: { value: new THREE.Color(0x9fb4c8) }, deep: { value: new THREE.Color(0x30465a) } },
  vertexShader: 'varying vec2 vU;varying vec3 vW;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader: `uniform float t,rain;uniform vec3 sky,deep;varying vec2 vU;varying vec3 vW;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      vec2 q=floor(vW.xz*12.)/12.;                      // pixel-snapped (≈8 cm) like the rest of the world
      vec2 c=vU-.5;float r=length(c)*2.;
      float edge=.86+.1*sin(atan(c.y,c.x)*5.+h(floor(vW.xz))*6.)*.5;   // a wobbly outline
      if(r>edge)discard;
      vec3 V=normalize(cameraPosition-vec3(q.x,vW.y,q.y));
      float fres=pow(1.-max(V.y,0.),2.);                // grazing view: more sky
      vec3 col=mix(deep,sky,.25+.6*fres);
      col+=vec3(.12,.14,.16)*smoothstep(edge-.12,edge-.03,r);          // bright wet rim
      // ripples: a grid of cells, each with a ring expanding on its own clock
      float rip=0.;
      for(int i=0;i<2;i++){vec2 g=q*(.8+float(i)*.35)+float(i)*.37;vec2 id=floor(g);vec2 f=fract(g)-.5;
        float s=h(id+float(i)*7.);float ph=fract(t*(.7+s*.5)+s*9.);
        vec2 o=vec2(h(id+3.1),h(id+5.7))-.5;float d=length(f-o*.3);
        rip+=step(abs(d-.05-ph*.4),.045)*(1.-ph)*step(.25,s);}
      col+=vec3(.55,.62,.7)*rip*rain*.8;
      // a soft sky glint that drifts
      col+=vec3(.18)*smoothstep(.35,.0,length(c-vec2(-.18,.15)))*(.5+.5*fres);
      gl_FragColor=vec4(col,.86);
    }`,
  transparent: true, depthWrite: false,
});
export function tickPuddles(t: number, raining: boolean) { puddleMat.uniforms.t.value = t; puddleMat.uniforms.rain.value += ((raining ? 1 : 0) - puddleMat.uniforms.rain.value) * 0.02; }
