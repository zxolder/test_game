// @ts-nocheck
/**
 * Art direction: the protagonist (火花劍士) from an AI-drawn turnaround the user supplied (5 views, facing left).
 * The sheet was keyed off its green background, box-downscaled to true pixels (~64 px tall, the beasts' density),
 * palette-quantised to 40 colours and anchored on the head/feet; right-facing rows are mirrored copies.
 * Frames 0-1 idle, 2-5 walk: the side, front, front-3/4 and back-3/4 views use the user's drawn 1x6 walk sheets
 * (right-facing rows mirrored); the back view is still procedural (breath; body bob, feet lift in turn). Flame pixels go to the glow (emissive) atlas.
 * Rebuild the PNGs with the art thread's pipeline when a new sheet arrives; this module only loads them.
 */
import baseUrl from './heroAtlas.png';
import glowUrl from './heroGlow.png';

export const HW = 112, HH = 80, HOX = 56, HOY = 78, HDIRS = 8, HFR = 6;
const TIPS = [[[84, 74], [84, 75], [86, 73], [81, 73], [86, 74], [84, 74]], [[82, 54], [81, 54], [84, 77], [84, 70], [86, 54], [87, 55]], [[34, 70], [34, 72], [33, 70], [32, 70], [31, 70], [33, 65]], [[29, 54], [30, 54], [27, 77], [27, 70], [25, 54], [24, 55]], [[27, 74], [27, 75], [25, 73], [30, 73], [25, 74], [27, 74]], [[33, 71], [33, 71], [34, 71], [33, 69], [33, 72], [32, 72]], [[87, 50], [87, 51], [87, 50], [87, 49], [87, 50], [87, 49]], [[78, 71], [78, 71], [77, 71], [78, 69], [78, 72], [79, 72]]];

export function heroAtlas() {
  const base = Object.assign(document.createElement('canvas'), { width: HW * HFR, height: HH * HDIRS });
  const glow = Object.assign(document.createElement('canvas'), { width: HW * HFR, height: HH * HDIRS });
  const listeners = [];
  let left = 2;
  for (const [url, c] of [[baseUrl, base], [glowUrl, glow]]) {
    const img = new Image();
    img.onload = () => { c.getContext('2d').drawImage(img, 0, 0); if (--left === 0) listeners.forEach(f => f()); };
    img.src = url;
  }
  return { base, glow, tips: TIPS, onReady: (f) => listeners.push(f) };
}
