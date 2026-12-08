// Night-raid markers on the minimap (art thread). Same palette as the screen-edge CSS (.raidwarn / .raidarrow):
// ink #1a0806, warning gold #ffcc33 / #ffe58a, raider red #ff3a2a / #ff8a6a, elite rim #ffd25a.
// Both are drawn in map space with the map already rotated; drawRaidWarn takes the map yaw to keep its 「！」 upright,
// the raider dots are round so they need none.

const INK = '#1a0806';

/** 「！」 where raiders are about to come out: gold disc, pixel exclamation, a ring that keeps expanding outward. */
export function drawRaidWarn(c: CanvasRenderingContext2D, x: number, z: number, t: number, yaw = 0) {
  const ph = (t / 700) % 1, k = 1 + Math.sin(t / 120) * 0.08;
  c.save(); c.translate(x, z); c.rotate(-yaw);
  c.globalAlpha = (1 - ph) * 0.9; c.strokeStyle = '#ffcc33'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 8 + ph * 9, 0, 7); c.stroke(); c.globalAlpha = 1;
  c.scale(k, k);
  c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill();
  c.fillStyle = '#ffcc33'; c.beginPath(); c.arc(0, 0, 6.5, 0, 7); c.fill();
  c.fillStyle = '#ffe58a'; c.beginPath(); c.arc(-1.5, -2, 3, 0, 7); c.fill(); // top-left shine
  c.fillStyle = INK; c.fillRect(-1.25, -4.5, 2.5, 6); c.fillRect(-1.25, 2.5, 2.5, 2.25); // pixel 「！」
  c.restore();
}

/** One raider. `big` = elite / boss (bigger, gold rim). `out` = off the map: pinned to the rim, drawn as a small
 *  dart pointing outward so it reads as "over there" rather than "here". */
export function drawRaidFoe(c: CanvasRenderingContext2D, x: number, z: number, big: boolean, out: boolean, t: number) {
  c.save(); c.translate(x, z);
  if (out) {
    const s = big ? 1.35 : 1;
    c.rotate(Math.atan2(z, x)); c.scale(s, s);
    c.fillStyle = INK; c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -5.5); c.lineTo(-1.5, 0); c.lineTo(-4, 5.5); c.closePath(); c.fill();
    c.fillStyle = big ? '#ffd25a' : '#ff8a6a'; c.beginPath(); c.moveTo(4.4, 0); c.lineTo(-2.6, -3.8); c.lineTo(-0.6, 0); c.lineTo(-2.6, 3.8); c.closePath(); c.fill();
    c.restore(); return;
  }
  if (big) {
    const p = 0.6 + Math.sin(t / 160) * 0.4;
    c.globalAlpha = p * 0.6; c.fillStyle = '#ff3a2a'; c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill(); c.globalAlpha = 1;
    c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 5.5, 0, 7); c.fill();
    c.fillStyle = '#ffd25a'; c.beginPath(); c.arc(0, 0, 4.5, 0, 7); c.fill();
    c.fillStyle = '#ff3a2a'; c.beginPath(); c.arc(0, 0, 3.2, 0, 7); c.fill();
    c.fillStyle = '#ffb0a0'; c.fillRect(-1.6, -2, 1.4, 1.4);
  } else {
    c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 3.6, 0, 7); c.fill();
    c.fillStyle = '#ff3a2a'; c.beginPath(); c.arc(0, 0, 2.5, 0, 7); c.fill();
    c.fillStyle = '#ffb0a0'; c.fillRect(-1.2, -1.4, 1, 1);
  }
  c.restore();
}
