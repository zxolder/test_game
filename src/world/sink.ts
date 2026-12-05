import { CAMP } from './zones';

// 島心衰退 (chapter 1 spec, days 6–7): past the suggested five days the outer ring sinks, east half on day 6,
// west half on day 7. Sunk ground: resource and rich spots greyed out, nests and wild beasts gone, cracks on the map.
export const SINK_R = 80;
export const sink = { day: 0 };
export const sunkEast = () => sink.day >= 6;
export const sunkWest = () => sink.day >= 7;
export function sunk(x: number, z: number) {
  if (sink.day < 6 || Math.hypot(x - CAMP.x, z - CAMP.z) < SINK_R) return false;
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
      if (on > .5 && length(sd) > ${SINK_R}.0 + jag) discard;
    }`);
}
