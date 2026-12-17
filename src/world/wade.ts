import { waterAt } from './zones';
/** 主角 v2 淺水: everyone moves 20% slower in the lake shallows; water beasts hit 10% harder there (ripples: waterFx, art line) */
export const inShallow = (x: number, z: number) => waterAt(x, z).wet > 0.3;
export const WADE_SLOW = 0.8;
