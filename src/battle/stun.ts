/** 主角 v2 (12/17): every hold is a stun — no moving, attacking or casting, and a wind-up is cancelled.
 *  Lords, 頭目 and the chapter boss: 1 s at most, then 10 s before they can be stunned again (cancelling still works). */
export interface Stunnable { stun?: number; stunImm?: number; charge?: number; mana?: number }
/** returns the seconds applied (0 = shrugged off) */
export function applyStun(u: Stunnable, sec: number, big: boolean): number {
  if ((u.charge ?? 0) > 0) { u.charge = 0; u.mana = 0; }
  if (big) { if ((u.stunImm ?? 0) > 0) return 0; sec = Math.min(sec, 1); u.stunImm = 11; }
  u.stun = Math.max(u.stun ?? 0, sec); return sec;
}

import type { Object3D } from 'three';
import { StunStars } from './statusFx';
/** yellow stars over anything stunned (art line's StunStars); off = take them away */
export function stunFx(o: { stun?: number; stars?: StunStars }, root: Object3D, h: number, t: number, off = false) {
  if (!off && (o.stun ?? 0) > 0) {
    if (!o.stars) { o.stars = new StunStars(0.35 + Math.min(h, 3) * 0.12); root.add(o.stars.obj); o.stars.obj.position.y = h + 0.15; }
    o.stars.update(t);
  } else if (o.stars) { o.stars.dispose(); o.stars = undefined; }
}
