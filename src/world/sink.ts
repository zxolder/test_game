import { CAMP } from './zones';

// 島心衰退 (chapter 1 spec, days 6–7): past the suggested five days the outer ring sinks, east half on day 6,
// west half on day 7. Sunk ground: resource and rich spots greyed out, nests and wild beasts gone, cracks on the map.
export const SINK_R = 80;
/** clear: chapter 1 is won (bf.ch1) — the island heart is lit again, nothing stays sunk (12/17 使用者：打完首領後不該沉) */
export const sink = { day: 0, clear: (() => { try { return localStorage.getItem('bf.ch1') === '1'; } catch { return false; } })() };
// 企劃 12/17: one day later each — east on day 7, west on day 8
export const sunkEast = () => !sink.clear && sink.day >= 7;
export const sunkWest = () => !sink.clear && sink.day >= 8;
/** 碎空之眼 (ruins.ts a 5.8, r 132) keeps 18 m of ground round it, and a 7 m causeway out to it, so the 天光之羽
 *  offering and the cloud falls stay reachable after the east half sinks (12/17) */
export const EYE = { x: CAMP.x + Math.cos(5.8) * 132, z: CAMP.z + Math.sin(5.8) * 132, r: 18, w: 3.5 };
export function kept(x: number, z: number) {
  if (Math.hypot(x - EYE.x, z - EYE.z) < EYE.r) return true;
  const ux = EYE.x - CAMP.x, uz = EYE.z - CAMP.z, L = Math.hypot(ux, uz), t = ((x - CAMP.x) * ux + (z - CAMP.z) * uz) / (L * L);
  return t > 0 && t < 1 && Math.abs((x - CAMP.x) * uz - (z - CAMP.z) * ux) / L < EYE.w;
}
export function sunk(x: number, z: number) {
  if (sink.clear || sink.day < 7 || kept(x, z) || Math.hypot(x - CAMP.x, z - CAMP.z) < SINK_R) return false;
  return x >= CAMP.x ? sunkEast() : sunkWest();
}

/**
 * Sunk ground is simply gone: anything past the (jagged) 80 m edge of a sunk half is not drawn, so the sky
 * shows through and only a few floating chunks remain (sinkChunks.ts). Patches any material: world position
 * in a varying, `uSink` (U.uSink) says which halves are down.
 */
export function sinkPatch(sh: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }, uSink: unknown) {
  sh.uniforms.uSink = uSink;
  sh.vertexShader = 'varying vec3 vSinkW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 sw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        sw = instanceMatrix * sw;
      #endif
      vSinkW = (modelMatrix * sw).xyz; }`);
  sh.fragmentShader = 'uniform vec2 uSink; varying vec3 vSinkW;\n' + sh.fragmentShader.replace('void main() {', `void main() {
    {
      vec2 sd = vSinkW.xz - vec2(${CAMP.x.toFixed(1)}, ${CAMP.z.toFixed(1)});
      float on = vSinkW.x >= ${CAMP.x.toFixed(1)} ? uSink.x : uSink.y;
      vec2 cell = floor(vSinkW.xz / 2.5);
      float jag = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5) * 4.;
      vec2 eu = vec2(${(EYE.x - CAMP.x).toFixed(2)}, ${(EYE.z - CAMP.z).toFixed(2)});
      float et = dot(sd, eu) / dot(eu, eu);
      bool keep = length(sd - eu) < ${EYE.r.toFixed(1)} + jag * .5 || (et > 0. && et < 1. && abs(sd.x * eu.y - sd.y * eu.x) / length(eu) < ${EYE.w.toFixed(1)} + jag * .3);
      if (on > .5 && !keep && length(sd) > ${SINK_R}.0 + jag) discard;
    }`);
}
