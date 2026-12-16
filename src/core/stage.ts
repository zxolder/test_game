import { fxScene, fxSetup, fxLite, post, fxBusy } from '../battle/hitFx';
import { onSettings, renderRatio, settings } from './settings';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import * as THREE from 'three';
import { initSafeGfx, safeGfx } from './safeGfx';
import { onQuality } from './quality';
import { pointCap } from './lightBudget';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Shared uniforms every custom shader can read. */
export const U = { uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() }, uDay: { value: 1 }, /** 島心衰退: east / west half sunk (0/1) */ uSink: { value: new THREE.Vector2() } };
/** Direction toward the sun (or the moon at night); moves with the time of day. */
export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.55).normalize();

const SKY_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; uniform float uNight; uniform float uDusk; uniform vec3 uMoon; varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.02+vec2(1.7,9.2); a*=.5; } return s; }
  void main(){
    vec3 d = normalize(vDir); float y = d.y;
    vec3 zen = vec3(.06,.22,.72), hor = vec3(.55,.72,.90);
    vec3 col = mix(hor, zen, pow(clamp(y,0.,1.), .5));
    // below the island: a sea of clouds
    if (y < 0.) {
      vec2 cu = d.xz / (-y + .06) * .7 + vec2(uTime * .006, 0.);
      float cl = fbm(cu);
      vec3 sea = mix(vec3(.62,.70,.82), vec3(1.,.98,.95), smoothstep(.35, .75, cl));
      sea += vec3(1.,.7,.45) * pow(max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.), 3.) * .25 * smoothstep(-.06, .04, uSun.y);
      col = mix(col, sea, smoothstep(0., -.06, y));
    }
    float sd = max(dot(d, uSun), 0.);
    float up = smoothstep(-.06, .04, uSun.y);
    col += (vec3(1.,.75,.45) * pow(sd, 6.) * .35 + vec3(1.,.95,.8) * pow(sd, 900.) * 12.) * up;
    if (y > 0.) {
      vec2 uv = d.xz / (y + .12) * .9 + vec2(uTime * .010, uTime * .004);
      float c = fbm(uv);
      float cov = smoothstep(.40, .66, c);
      float c2 = fbm(uv + uSun.xz * .12);
      float lit = clamp(.55 + (c - c2) * 5., 0., 1.3);
      vec3 cc = mix(vec3(.50,.56,.72), vec3(1.05,1.0,.95), lit);
      cc += vec3(1.,.7,.45) * pow(sd, 3.) * .45;
      col = mix(col, cc, cov * smoothstep(0., .08, y) * .96);
    }
    // dusk glow near the horizon, then a starry night sky
    float side = mix(.3, 1., pow(max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.), 2.));
    col = mix(col, col * vec3(1.3, .62, .42) + vec3(.42, .12, .02) * (1. - abs(y)) * side, uDusk * mix(.55, 1., side));
    vec3 night = mix(vec3(.05, .07, .14), vec3(.01, .015, .05), pow(clamp(y, 0., 1.), .5));
    vec2 sp = floor(d.xz / (abs(y) + .2) * 160.);
    night += step(.9965, h(sp)) * vec3(.9, .9, 1.) * smoothstep(0., .2, y);
    night += vec3(.75, .8, 1.) * pow(max(dot(d, uMoon), 0.), 2000.) * 6. + vec3(.1,.13,.25) * pow(max(dot(d, uMoon), 0.), 12.);
    col = mix(col, night, uNight);
    gl_FragColor = vec4(col, 1.);
  }`;

const TILT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse, tHalf; uniform vec2 uRes; uniform float uFocus; uniform float uStrength; varying vec2 vUv;
  void main(){
    float d = vUv.y - uFocus;
    float b = (d > 0. ? smoothstep(.2, .58, d) * 6. : smoothstep(.22, .5, -d) * 9.) * uStrength;
    vec4 acc = texture2D(tDiffuse, vUv); 
    // the blur reads a half-size copy (bilinear = a free 2x2 blur), so 8 taps cover what 24 did
    if (b > .3) {
      vec4 bl = vec4(0.);
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 2.39996 + .7; float r = sqrt((float(i) + .5) / 8.);
        bl += texture2D(tHalf, vUv + vec2(cos(a), sin(a)) * r * b * 1.15 / uRes);
      }
      acc = mix(acc, bl / 8., smoothstep(.3, 1.2, b));
    }
    gl_FragColor = acc;
  }`;

const GRADE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse; uniform float uNight, uDusk; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = dot(c, vec3(.2126,.7152,.0722));
    c = mix(vec3(l), c, 1.18 - uNight * .35);
    // split toning: cool teal shadows / warm highlights by day, rose shadows and gold light at dusk,
    // and a moonlit blue at night with the blacks lifted so shapes never sink into pure black
    float sh = 1. - smoothstep(.0, .45, l), hl = smoothstep(.35, 1., l);
    vec3 shT = mix(mix(vec3(.94, 1., 1.06), vec3(1.06, .94, 1.04), uDusk), vec3(.82, .92, 1.25), uNight);
    vec3 hlT = mix(mix(vec3(1.05, 1.01, .93), vec3(1.12, .98, .82), uDusk), vec3(1.05, .98, .9), uNight);
    c *= mix(vec3(1.), shT, sh) * mix(vec3(1.), hlT, hl);
    c += vec3(.008, .014, .03) * uNight * (1. - l);
    c *= mix(.6 - uNight * .08, 1., (1.-smoothstep(.3,.95, length((vUv - .5) * vec2(1.2, 1.)))));
    gl_FragColor = vec4(c, 1.);
  }`;

const QUAD_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  /** Point the depth-of-field band at a world position (usually the character). */
  focusOn(p: THREE.Vector3): void;
  /** Keep the shadow camera centred on the action. */
  sunFollow(x: number, z: number): void;
  render(): void;
  setTiltStrength(s: number): void;
  /** Hour of the day (0–24): moves the sun, recolours light, sky and fog. Returns how dark it is (0 day, 1 night). */
  setTime(hour: number): number;
  /** Extra night haze, growing the further you are from the camp's light (0–1). */
  setGloom(k: number): void;
  /** Weather: shade dims the light (0–1, overcast / the glowcap wood), haze multiplies fog density (thick fog ≈ 2). */
  setWeather(shade: number, haze: number): void;
}

export function createStage(container: HTMLElement): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(renderRatio());
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbcd3e2, 0.011);
  initSafeGfx(renderer, scene);
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 900);

  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x55683a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b0, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: U.uTime, uSun: { value: SUN_DIR }, uNight: { value: 0 }, uDusk: { value: 0 }, uMoon: { value: new THREE.Vector3(0.5, 0.6, -0.6).normalize() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: SKY_FRAG,
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // battle effects (hitFx.ts): their own scene in a HalfFloat target, laid over the world before bloom
  fxSetup(camera, scene);
  const fxRT = new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType });
  const combine = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tFx: { value: fxRT.texture } }, vertexShader: QUAD_VERT,
    fragmentShader: `uniform sampler2D tDiffuse,tFx;varying vec2 vUv;void main(){vec4 b=texture2D(tDiffuse,vUv);vec4 f=texture2D(tFx,vUv);gl_FragColor=vec4(b.rgb*(1.-f.a)+f.rgb,b.a);}` });
  composer.addPass(combine);
  // bloom works at half size (it is a soft glow anyway)
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.45, 0.5, 0.92), bloomSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w: number, h: number) => bloomSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  composer.addPass(bloom);
  const hitPass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uChroma: { value: 0 }, uZoom: { value: 0 }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uFlash: { value: 0 }, uDesat: { value: 0 }, uRed: { value: 0 } }, vertexShader: QUAD_VERT,
    fragmentShader: `uniform sampler2D tDiffuse;uniform float uChroma,uZoom,uFlash,uDesat,uRed;uniform vec2 uC;varying vec2 vUv;
    void main(){vec2 d=vUv-uC;vec3 c=vec3(0.);for(int i=0;i<8;i++){float t=float(i)/7.;vec2 uv=vUv-d*uZoom*t;
    c+=vec3(texture2D(tDiffuse,uv+d*uChroma).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-d*uChroma).b);}c/=8.;
    c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),uDesat);c+=uFlash;float v=smoothstep(.35,.85,length(vUv-.5)*1.3);float vr=smoothstep(.55,1.05,length(vUv-.5)*1.4);c=mix(c,vec3(.7,.02,0.),uRed*vr*.8);gl_FragColor=vec4(c,1.);}` });
  composer.addPass(hitPass); hitPass.enabled = false;
  const halfRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const copyQ = new FullScreenQuad(new THREE.MeshBasicMaterial());
  const tilt = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, tHalf: { value: halfRT.texture }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) }, uFocus: { value: 0.4 }, uStrength: { value: 1 } },
    vertexShader: QUAD_VERT, fragmentShader: TILT_FRAG,
  });
  // tilt-shift: first a half-size copy of the frame for the blur taps (skipped when the blur is off)
  const tiltRender = tilt.render.bind(tilt);
  tilt.render = (r, wb, rb, dt, mask) => {
    if (tilt.uniforms.uStrength.value > 0.01) { (copyQ.material as THREE.MeshBasicMaterial).map = rb.texture; r.setRenderTarget(halfRT); copyQ.render(r); }
    tilt.uniforms.tHalf.value = halfRT.texture; tiltRender(r, wb, rb, dt, mask);
  };
  composer.addPass(tilt);
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uNight: { value: 0 }, uDusk: { value: 0 } }, vertexShader: QUAD_VERT, fragmentShader: GRADE_FRAG });
  composer.addPass(grade);
  const outPass = new OutputPass(); composer.addPass(outPass);
  // edge smoothing: takes the stair-steps off terrain edges and thin props without blurring the voxels
  const fxaa = new ShaderPass(FXAAShader);
  const setFxaa = () => fxaa.material.uniforms.resolution.value.set(1 / (innerWidth * renderer.getPixelRatio()), 1 / (innerHeight * renderer.getPixelRatio()));
  setFxaa(); composer.addPass(fxaa);
  const grabOut = () => { fxaa.enabled = settings.aa !== false; (fxaa.enabled ? fxaa : outPass).renderToScreen = true; };

  const fit = () => {
    const pr = renderRatio();
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
    fxRT.setSize(innerWidth * pr, innerHeight * pr); halfRT.setSize(Math.ceil(innerWidth * pr / 2), Math.ceil(innerHeight * pr / 2));
    tilt.uniforms.uRes.value.set(innerWidth, innerHeight); setFxaa(); grabOut();
  };
  addEventListener('resize', fit); onSettings(fit); fit();
  // 畫質: shadow map size, point lights, depth of field and bloom (grass density is the terrain's)
  let dof = true;
  onQuality(Q => {
    if (sun.shadow.mapSize.x !== Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.map?.dispose(); (sun.shadow as { map: THREE.WebGLRenderTarget | null }).map = null; }
    pointCap.v = Q.points; bloom.enabled = Q.bloom; dof = Q.dof; fit();
  });

  const cc = new THREE.Color();
  const tmp = new THREE.Vector3(), skyU = (sky.material as THREE.ShaderMaterial).uniforms;
  const moon = new THREE.DirectionalLight(0x6f86c8, 0); scene.add(moon, moon.target);
  const C = (h: number) => new THREE.Color(h);
  const SUN_LO = C(0xff5a1e), SUN_MID = C(0xffb070), SUN_HI = C(0xfff2dc);
  const SKY_DAY = C(0xcfe2ff), SKY_GOLD = C(0xffbf95), SKY_NIGHT = C(0x24305e);
  const GND_DAY = C(0x55683a), GND_GOLD = C(0x6a4a30), GND_NIGHT = C(0x0c100c);
  const FOG_DAY = C(0xc6d8d2), FOG_GOLD = C(0xe0a078), FOG_NIGHT = C(0x060912);
  const FOG_HAZE = C(0xd4d8d8);
  let gloom = 0, dark = 0, shade = 0, haze = 1;
  const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return {
    setTime(hour) {
      // the sun rises in the east at 06:00, crosses the southern sky and sets in the west at 19:00; dark by about 19:40
      const a = ((hour - 6) / 13) * Math.PI;
      const y = Math.sin(a) * 0.88;
      SUN_DIR.set(Math.cos(a), y, 0.42).normalize();
      const day = sm(-0.12, 0.1, SUN_DIR.y);           // 0 at night, 1 in daylight
      const gold = (1 - sm(0.04, 0.5, Math.abs(SUN_DIR.y))) * sm(-0.16, 0.0, SUN_DIR.y); // sunrise / sunset
      dark = 1 - day; U.uDay.value = day;
      const hi = sm(0.0, 0.5, SUN_DIR.y);
      sun.color.copy(SUN_LO).lerp(SUN_MID, sm(0, 0.2, SUN_DIR.y)).lerp(SUN_HI, hi);
      sun.intensity = 3.6 * sm(-0.04, 0.16, SUN_DIR.y) * (1 + gold * 0.25) * (1 - shade * 0.75);
      sun.castShadow = sun.intensity > 0.05;
      // the moon gives just enough light to make out shapes
      moon.intensity = 0.22 * dark;
      hemi.color.copy(SKY_DAY).lerp(SKY_GOLD, gold * 0.8).lerp(SKY_NIGHT, dark);
      hemi.groundColor.copy(GND_DAY).lerp(GND_GOLD, gold * 0.6).lerp(GND_NIGHT, dark);
      hemi.intensity = 1.1 * (0.25 + 0.75 * day) * (1 - dark * 0.8) * (1 - gold * 0.25) * (1 - shade * 0.45);
      skyU.uNight.value = dark; skyU.uDusk.value = gold;
      grade.uniforms.uNight.value = dark; grade.uniforms.uDusk.value = gold;
      const fog = scene.fog as THREE.FogExp2;
      fog.color.copy(FOG_DAY).lerp(FOG_GOLD, gold).lerp(FOG_NIGHT, dark);
      if (haze > 1) fog.color.lerp(FOG_HAZE, Math.min(1, (haze - 1)) * (1 - dark) * 0.8);
      fog.color.multiplyScalar(1 - shade * 0.35);
      fog.density = (0.015 + dark * 0.006 + gloom * 0.03) * haze;
      renderer.toneMappingExposure = 1.05 - dark * 0.1;
      return dark;
    },
    setGloom(k) { gloom = k; },
    setWeather(s, h) { shade = s; haze = h; },
    renderer, scene, camera, sun,
    focusOn(p) { tmp.copy(p).project(camera); tilt.uniforms.uFocus.value = tmp.y * 0.5 + 0.5; },
    sunFollow(x, z) {
      sun.target.position.set(x, 0, z); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR.y > 0.02 ? SUN_DIR : tmp.set(SUN_DIR.x, 0.02, SUN_DIR.z).normalize(), 40);
      moon.target.position.set(x, 0, z); moon.position.set(x + 20, 24, z - 24);
    },
    render() {
      sky.position.copy(camera.position);
      fxLite(safeGfx.on);
      // no live effects: skip the effect layer and its combine pass
      combine.enabled = fxBusy();
      if (combine.enabled) { renderer.getClearColor(cc); const ca = renderer.getClearAlpha(); renderer.setRenderTarget(fxRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(fxScene, camera); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); }
      combine.uniforms.tFx.value = fxRT.texture; const P = hitPass.uniforms; P.uChroma.value = post.chroma; P.uZoom.value = post.zoom; P.uFlash.value = post.flash; P.uDesat.value = post.desat; P.uRed.value = post.red; P.uC.value.set(post.cx, post.cy);
      hitPass.enabled = !safeGfx.on && post.chroma + post.zoom + post.flash + post.desat + post.red > 0.001;
      tilt.enabled = dof && tilt.uniforms.uStrength.value > 0.01;
      composer.render();
    },
    setTiltStrength(s) { tilt.uniforms.uStrength.value = s; },
  };
}
