import { puddleMat } from './rainFx';
import * as THREE from 'three';
import type { Element } from '../creatures/species';
import { Rng } from '../core/rng';
import { heightAt } from './height';
import { biomeAt, waterAt, CAMP } from './zones';

// 天氣 (planning spec "巢主與天氣"): rolled each dawn, fixed for the whole day. Day 1 and the boss night's day
// are always clear. Effects: element damage, extra species, puddles, lightning, thick fog.

export type Weather = 'sun' | 'rain' | 'storm' | 'fog';
export const WEATHER: Record<Weather, { name: string; icon: string; line: string }> = {
  sun: { name: '晴', icon: '☀', line: '晴天：火屬性 +10%' },
  rain: { name: '雨', icon: '🌧', line: '下雨：水 +10%、火 −10%，草原和森林積了水窪（泡泡蛙出沒），火把燒得快' },
  storm: { name: '雷雨', icon: '⛈', line: '雷雨：雷 +15%、水 +10%、火 −10%、移動 −10%，雷角犀變多（風鈴丘陵也有）' },
  fog: { name: '濃霧', icon: '🌫', line: '濃霧：視野減半，全島 A、S 資質機率 ×2，螢火蛾白天也會出現' },
};
/** Today's weather (one shared value: the camp rolls it, everyone reads it). */
export const weather = { now: 'sun' as Weather };
export const isWet = () => weather.now === 'rain' || weather.now === 'storm';
/** 滿潮 (法師): rain, storm or fog (數值 AS) */
export const isFlood = () => isWet() || weather.now === 'fog';

/** sun 40 / rain 25 / storm 15 / fog 20 */
export function rollWeather(r = Math.random()): Weather { return r < 0.4 ? 'sun' : r < 0.65 ? 'rain' : r < 0.8 ? 'storm' : 'fog'; }

/** Damage multiplier for an attacker's element under today's weather. */
export function elMod(el: Element) {
  const w = weather.now;
  if (w === 'sun') return el === 'fire' ? 1.1 : 1;
  if (w === 'rain' || w === 'storm') return el === 'water' ? 1.1 : el === 'fire' ? 0.9 : el === 'thunder' && w === 'storm' ? 1.15 : 1;
  return 1;
}
/** Movement in fights (storm −10%). */
export const moveMod = () => weather.now === 'storm' ? 0.9 : 1;

/** Rain puddles in the grassland and the forest (art line 12/17: sky-tinted water with ripples, rainFx.ts puddleMat); frogs sit beside them. */
export class Puddles {
  list: { x: number; z: number; frog: boolean }[] = [];
  private g = new THREE.Group();
  private mat = puddleMat;
  private geo = new THREE.CircleGeometry(1, 28);
  constructor(scene: THREE.Scene) { scene.add(this.g); }
  set(day: number) {
    this.g.clear(); this.list = [];
    if (!isWet()) return;
    const rng = new Rng(day * 977 + 13), n = rng.int(6, 10);
    for (let k = 0; k < 400 && this.list.length < n; k++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(42, 110), x = CAMP.x + Math.sin(a) * r, z = CAMP.z - Math.cos(a) * r;
      const b = biomeAt(x, z); if (b !== 'wind' && b !== 'moss') continue;
      if (waterAt(x, z).wet > 0.05 || this.list.some(o => Math.hypot(o.x - x, o.z - z) < 14)) continue;
      const m = new THREE.Mesh(this.geo, this.mat); m.rotation.x = -Math.PI / 2; m.rotation.z = rng.range(0, Math.PI * 2);
      const s = rng.range(1.2, 2.2); m.scale.set(s, s * rng.range(0.6, 1), 1);
      m.position.set(x, heightAt(x, z) + 0.04, z); m.renderOrder = 1; this.g.add(m);
      this.list.push({ x, z, frog: false });
    }
  }
}

/** Lightning (storm only): a white flash and a thunderclap every 12–35 s. */
export class Lightning {
  private el = document.createElement('div');
  private t = 8;
  constructor(private sound: () => void) { this.el.className = 'flash'; document.body.appendChild(this.el); }
  update(dt: number) {
    if (weather.now !== 'storm') return;
    if ((this.t -= dt) > 0) return;
    this.t = 12 + Math.random() * 23;
    this.el.classList.remove('on'); void this.el.offsetWidth; this.el.classList.add('on');
    setTimeout(() => this.sound(), 300 + Math.random() * 700);
  }
}
