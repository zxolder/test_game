import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Shared uniforms every custom shader can read. */
export const U = { uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() } };
export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.55).normalize();

const SKY_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; uniform float uNight; uniform float uDusk; varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.02+vec2(1.7,9.2); a*=.5; } return s; }
  void main(){
    vec3 d = normalize(vDir); float y = d.y;
    vec3 zen = vec3(.06,.22,.72), hor = vec3(.55,.72,.90);
    vec3 col = mix(hor, zen, pow(clamp(y,0.,1.), .5));
    col = mix(col, vec3(.55,.66,.62), smoothstep(0., -.2, y));
    float sd = max(dot(d, uSun), 0.);
    col += vec3(1.,.75,.45) * pow(sd, 6.) * .35 + vec3(1.,.95,.8) * pow(sd, 900.) * 12.;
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
    col = mix(col, col * vec3(1.25, .72, .5) + vec3(.25, .08, .0) * (1. - abs(y)), uDusk);
    vec3 night = mix(vec3(.05, .07, .14), vec3(.01, .015, .05), pow(clamp(y, 0., 1.), .5));
    vec2 sp = floor(d.xz / (abs(y) + .2) * 160.);
    night += step(.9965, h(sp)) * vec3(.9, .9, 1.) * smoothstep(0., .2, y);
    col = mix(col, night, uNight);
    gl_FragColor = vec4(col, 1.);
  }`;

const TILT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uFocus; uniform float uStrength; varying vec2 vUv;
  void main(){
    float d = vUv.y - uFocus;
    float b = (d > 0. ? smoothstep(.18, .55, d) * 7. : smoothstep(.22, .5, -d) * 9.) * uStrength;
    vec4 acc = texture2D(tDiffuse, vUv); float w = 1.;
    if (b > .3) for (int i = 1; i < 24; i++) {
      float a = float(i) * 2.39996; float r = sqrt(float(i) / 24.);
      acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * b / uRes); w += 1.;
    }
    gl_FragColor = acc / w;
  }`;

const GRADE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, 1.18);
    c *= vec3(1.04, 1., .94);
    c *= mix(.62, 1., smoothstep(.95, .3, length((vUv - .5) * vec2(1.2, 1.))));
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
  /** 0 = full day, 1 = night; dusk tints sun and sky orange on the way. */
  setDaylight(night: number, dusk: number): void;
}

export function createStage(container: HTMLElement): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbcd3e2, 0.011);
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 900);

  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x55683a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b0, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: U.uTime, uSun: { value: SUN_DIR }, uNight: { value: 0 }, uDusk: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: SKY_FRAG,
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.5, 0.92));
  const tilt = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) }, uFocus: { value: 0.4 }, uStrength: { value: 1 } },
    vertexShader: QUAD_VERT, fragmentShader: TILT_FRAG,
  });
  composer.addPass(tilt);
  composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: QUAD_VERT, fragmentShader: GRADE_FRAG }));
  composer.addPass(new OutputPass());

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
    tilt.uniforms.uRes.value.set(innerWidth, innerHeight);
  });

  const tmp = new THREE.Vector3(), skyU = (sky.material as THREE.ShaderMaterial).uniforms;
  const DAY = { sun: new THREE.Color(0xffe0b0), sky: new THREE.Color(0xcfe2ff), gnd: new THREE.Color(0x55683a), fog: new THREE.Color(0xbcd3e2) };
  const DUSK = { sun: new THREE.Color(0xff8a4a), fog: new THREE.Color(0xc89a80) };
  const NIGHT = { sun: new THREE.Color(0x6a80c0), sky: new THREE.Color(0x3a4a80), gnd: new THREE.Color(0x1a2018), fog: new THREE.Color(0x141c2c) };
  return {
    setDaylight(night, dusk) {
      skyU.uNight.value = night; skyU.uDusk.value = dusk * (1 - night);
      sun.color.copy(DAY.sun).lerp(DUSK.sun, dusk).lerp(NIGHT.sun, night);
      sun.intensity = 3.4 * (1 - night * 0.85) * (1 - dusk * 0.3);
      hemi.color.copy(DAY.sky).lerp(NIGHT.sky, night); hemi.groundColor.copy(DAY.gnd).lerp(NIGHT.gnd, night);
      hemi.intensity = 1.1 * (1 - night * 0.6);
      (scene.fog as THREE.FogExp2).color.copy(DAY.fog).lerp(DUSK.fog, dusk).lerp(NIGHT.fog, night);
    },
    renderer, scene, camera, sun,
    focusOn(p) { tmp.copy(p).project(camera); tilt.uniforms.uFocus.value = tmp.y * 0.5 + 0.5; },
    sunFollow(x, z) { sun.target.position.set(x, 0, z); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 40); },
    render() { sky.position.copy(camera.position); composer.render(); },
    setTiltStrength(s) { tilt.uniforms.uStrength.value = s; },
  };
}
