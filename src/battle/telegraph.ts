import * as THREE from 'three';
import { Telegraph } from './statusFx';
/** 主角 v2: red ground warnings (art line's Telegraph) — a skill winding up, a lord's slam — so a dodge has something to answer */
const firing: Telegraph[] = [];
/** keeps released warnings flashing until they are gone (call once a frame) */
export function tickWarns(dt: number) { for (let i = firing.length - 1; i >= 0; i--) if (!firing[i].update(dt)) firing.splice(i, 1); }
export class Warn {
  private t: Telegraph; g: THREE.Object3D;
  constructor(parent: THREE.Object3D, r: number, y = 0.06) { this.t = new Telegraph(r); this.g = this.t.obj; this.g.position.y = y; parent.add(this.g); }
  /** k: 0 just started .. 1 about to land */
  set(k: number) { this.g.visible = true; this.t.set(k); this.t.update(0); }
  hide() { this.g.visible = false; }
  /** it lands: white flash, then gone */
  release() { this.t.fire(); firing.push(this.t); }
  dispose() { this.t.dispose(); }
}
