// Ambience (music & menu spec v1): wind, birds, waves by the shore, the campfire's crackle, insects at night,
// a low hum in fog, rain. Only distance changes the volume (no panning). Everything is noise and oscillators.
import { ac, bus, noise2s } from './sfx';

export interface AmbState { night: boolean; coast: number; fire: number; fog: boolean; wet: boolean; storm: boolean }
interface Loop { g: GainNode }
let on = false;
let wind: Loop & { f: BiquadFilterNode }, waves: Loop, rain: Loop, rumble: Loop, insects: Loop & { am: GainNode }, hum: Loop;
let birdT = 3, crackT = 0, windT = 0, windK = 0.7, bugT = 0, time = 0;

function loop(a: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
  const s = a.createBufferSource(); s.buffer = noise2s(); s.loop = true;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(bus.amb); s.start(0, Math.random() * 1.5);
  return { g, f };
}
function start(a: AudioContext) {
  on = true;
  wind = loop(a, 'lowpass', 420); waves = loop(a, 'lowpass', 520); rain = loop(a, 'highpass', 2600); rumble = loop(a, 'lowpass', 160);
  // insects: a high tone chopped ~28 times a second, gated in short bursts
  const o = a.createOscillator(); o.frequency.value = 4300; const am = a.createGain(); am.gain.value = 0.5;
  const lfo = a.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 28; const lg = a.createGain(); lg.gain.value = 0.5;
  lfo.connect(lg).connect(am.gain); const g = a.createGain(); g.gain.value = 0;
  o.connect(am).connect(g).connect(bus.amb); o.start(); lfo.start(); insects = { g, am };
  // fog: two low tones beating against each other
  const hg = a.createGain(); hg.gain.value = 0; const hf = a.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 220; hf.connect(hg).connect(bus.amb);
  for (const f of [55, 58.3, 110.5]) { const h = a.createOscillator(); h.type = f > 100 ? 'triangle' : 'sawtooth'; h.frequency.value = f; h.connect(hf); h.start(); }
  hum = { g: hg };
}
const to = (p: AudioParam, v: number, a: AudioContext, tau = 0.4) => p.setTargetAtTime(v, a.currentTime, tau);

function chirp(a: AudioContext) {
  const t = a.currentTime + 0.02, k = Math.floor(Math.random() * 3), base = 2600 + Math.random() * 1400;
  const notes: [number, number, number, number][] = // [start, len, from, to]
    k === 0 ? [[0, 0.09, base, base * 1.35], [0.13, 0.09, base, base * 1.35]]
    : k === 1 ? [[0, 0.22, base * 1.3, base * 0.8], [0.3, 0.06, base, base * 1.1], [0.38, 0.06, base, base * 1.1], [0.46, 0.06, base, base * 1.1]]
    : [[0, 0.35, base * 0.8, base * 1.2], [0.4, 0.15, base * 1.2, base * 0.9]];
  for (const [s, l, f0, f1] of notes) {
    const o = a.createOscillator(), g = a.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t + s); o.frequency.exponentialRampToValueAtTime(f1, t + s + l);
    g.gain.setValueAtTime(0.0001, t + s); g.gain.exponentialRampToValueAtTime(0.05, t + s + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + s + l);
    o.connect(g).connect(bus.amb); o.start(t + s); o.stop(t + s + l + 0.05);
  }
}
function crackle(a: AudioContext, vol: number) {
  const b = noise2s(); if (!b) return;
  const t = a.currentTime + 0.01, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), d = 0.015 + Math.random() * 0.05;
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1400 + Math.random() * 3000; f.Q.value = 1.2;
  g.gain.setValueAtTime(vol * (0.3 + Math.random() * 0.7), t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(g).connect(bus.amb); s.start(t, Math.random() * 1.8); s.stop(t + d + 0.02);
}

export function ambient(dt: number, st: AmbState) {
  const a = ac(); if (!a || a.state !== 'running') return;
  if (!on) start(a);
  time += dt;
  // wind wanders between gusts; stronger in a storm, softer at night
  windT -= dt; if (windT < 0) { windT = 2 + Math.random() * 3; windK = 0.45 + Math.random() * 0.55; }
  to(wind.g.gain, 0.16 * windK * (st.storm ? 1.6 : st.night ? 0.6 : 1), a, 1.2); to(wind.f.frequency, 300 + windK * 380, a, 1.2);
  // waves swell every ~7 s; louder the closer the shore
  to(waves.g.gain, 0.3 * st.coast * (0.45 + 0.55 * Math.max(0, Math.sin(time * Math.PI * 2 / 7))), a, 0.3);
  to(rain.g.gain, st.wet ? (st.storm ? 0.2 : 0.13) : 0, a, 1);
  // the fire: low rumble plus pops, within 15 m
  to(rumble.g.gain, 0.12 * st.fire, a, 0.5);
  crackT -= dt; if (crackT < 0) { crackT = 0.1 + Math.random() * 0.3; if (st.fire > 0.02) crackle(a, 0.2 * st.fire); }
  // day birds (not in rain), every 4–9 s
  birdT -= dt; if (birdT < 0) { birdT = 4 + Math.random() * 5; if (!st.night && !st.wet) chirp(a); }
  // night insects in short trills
  bugT -= dt; if (bugT < 0) {
    bugT = 0.6 + Math.random() * 1.6; const t = a.currentTime;
    if (st.night && !st.wet) { to(insects.g.gain, 0.012, a, 0.05); insects.g.gain.setTargetAtTime(0, t + 0.3 + Math.random() * 0.7, 0.08); }
    else to(insects.g.gain, 0, a, 0.2);
  }
  to(hum.g.gain, st.night && st.fog ? 0.09 : 0, a, 1.5);
}
