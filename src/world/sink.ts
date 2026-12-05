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
 * Sunk ground look, for any shader that has the world position in `wp`: ashen and dark, glowing purple
 * cracks, and a bright rim along the 80 m edge. Needs `uniform vec2 uSink;` (U.uSink).
 */
export const SINK_GLSL = (wp: string) => /* glsl */ `
  {
    vec2 sd = ${wp}.xz - vec2(${CAMP.x.toFixed(1)}, ${CAMP.z.toFixed(1)});
    float on = ${wp}.x >= ${CAMP.x.toFixed(1)} ? uSink.x : uSink.y;
    float r = length(sd), k = on * smoothstep(${SINK_R - 1}.0, ${SINK_R + 1}.0, r);
    if (k > 0.) {
      vec2 cp = ${wp}.xz * .35; vec2 ci = floor(cp), cf = fract(cp);
      float f1 = 9., f2 = 9.; // cell edges (second-nearest minus nearest) make thin cracks
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
        vec2 o = vec2(float(i), float(j)), h = fract(sin(vec2(dot(ci + o, vec2(127.1, 311.7)), dot(ci + o, vec2(269.5, 183.3)))) * 43758.5);
        float d = length(o + h - cf); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      float crack = 1. - smoothstep(.03, .09, f2 - f1);
      float ash = dot(diffuseColor.rgb, vec3(.3, .5, .2));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(ash) * vec3(.32, .28, .4), k * .85);
      diffuseColor.rgb += vec3(.55, .25, 1.) * crack * k * .7;
      diffuseColor.rgb += vec3(.7, .4, 1.) * on * (1. - smoothstep(0., 1.2, abs(r - ${SINK_R}.0))) * .8;
    }
  }`;
