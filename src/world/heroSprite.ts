// @ts-nocheck
/**
 * Art direction: the protagonist (火花劍士) from an AI-drawn turnaround the user supplied (5 views, facing left).
 * The sheet was keyed off its green background, box-downscaled to true pixels (~64 px tall, the beasts' density),
 * palette-quantised to 40 colours and anchored on the head/feet; right-facing rows are mirrored copies.
 * Frames 0-1 idle, 2-5 walk: the side views use the user's drawn 1x6 walk sheet; other views are procedural for now
 * (breath; body bob, feet lift in turn). Flame pixels go to the glow (emissive) atlas.
 * Rebuild the PNGs with the art thread's pipeline when a new sheet arrives; this module only loads them.
 */
import baseUrl from './heroAtlas.png';
import glowUrl from './heroGlow.png';

export const HW = 112, HH = 80, HOX = 56, HOY = 78, HDIRS = 8, HFR = 6;
const TIPS = [[[84, 74], [84, 75], [86, 73], [81, 73], [86, 74], [84, 74]], [[86, 50], [86, 51], [86, 50], [86, 49], [86, 50], [86, 49]], [[22, 48], [22, 49], [22, 48], [22, 47], [22, 48], [22, 47]], [[25, 50], [25, 51], [25, 50], [25, 49], [25, 50], [25, 49]], [[27, 74], [27, 75], [25, 73], [30, 73], [25, 74], [27, 74]], [[32, 53], [32, 54], [32, 53], [32, 52], [32, 53], [32, 52]], [[87, 50], [87, 51], [87, 50], [87, 49], [87, 50], [87, 49]], [[31, 67], [31, 68], [31, 67], [31, 66], [31, 67], [31, 66]]];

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
