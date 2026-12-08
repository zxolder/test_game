// Battle sounds, synthesised with WebAudio (no files): short envelopes over oscillators and filtered noise.
// The one AudioContext lives here; music.ts shares it. Three lines (music, ambience, effects), each with its own
// volume, meet in the master volume behind a compressor so stacked sounds never clip.
import { settings, onSettings } from './settings';

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
export const bus = {} as { master: GainNode; music: GainNode; amb: GainNode; sfx: GainNode; duck: GainNode };
const vol = (v: number) => Math.pow(v / 100, 1.6);
export function applyVolumes() {
  if (!ctx) return; const t = ctx.currentTime;
  bus.master.gain.setTargetAtTime(vol(settings.master), t, 0.05); bus.music.gain.setTargetAtTime(vol(settings.music), t, 0.05);
  bus.amb.gain.setTargetAtTime(vol(settings.amb), t, 0.05); bus.sfx.gain.setTargetAtTime(vol(settings.sfx), t, 0.05);
}
onSettings(applyVolumes);
/** the shared context (created on first use; browsers keep it silent until a key or click) */
export function ac() {
  if (!ctx) {
    try { ctx = new AudioContext(); } catch { return null; }
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
    bus.master = ctx.createGain(); bus.music = ctx.createGain(); bus.amb = ctx.createGain(); bus.sfx = ctx.createGain(); bus.duck = ctx.createGain();
    bus.music.connect(bus.duck).connect(bus.master); bus.amb.connect(bus.master); bus.sfx.connect(bus.master); bus.master.connect(comp).connect(ctx.destination);
    applyVolumes();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
export const noise2s = () => noiseBuf;
let last: Record<string, number> = {};
const VOL = 0.22;

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol = 1, delay = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(VOL * vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus.sfx); o.start(t); o.stop(t + dur + 0.02);
}
function noise(freq: number, dur: number, vol = 1, q = 1, delay = 0) {
  const a = ac(); if (!a || !noiseBuf) return;
  const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(VOL * vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus.sfx); s.start(t); s.stop(t + dur + 0.02);
}

export type Sfx = 'hit' | 'crit' | 'skill' | 'hurt' | 'bindOk' | 'bindFail' | 'levelup' | 'throw' | 'charge' | 'interrupt' | 'thunder' | 'horn';
export function sfx(kind: Sfx) {
  // don't stack the same sound within 40 ms (multi-hits, splash damage)
  const now = performance.now(); if (now - (last[kind] ?? 0) < 40) return; last[kind] = now;
  switch (kind) {
    case 'hit': noise(1400, 0.08, 0.8, 1.5); tone('square', 220, 90, 0.07, 0.35); break;
    case 'crit': noise(2200, 0.14, 1, 1); tone('square', 520, 120, 0.14, 0.5); tone('triangle', 1040, 600, 0.12, 0.4, 0.02); break;
    case 'skill': tone('sawtooth', 300, 900, 0.18, 0.35); tone('triangle', 600, 1500, 0.25, 0.35, 0.05); noise(3000, 0.25, 0.4, 0.7, 0.05); break;
    case 'hurt': tone('square', 180, 60, 0.18, 0.55); noise(600, 0.12, 0.6, 1); break;
    case 'bindOk': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.22, 0.5, i * 0.08)); break;
    case 'bindFail': tone('triangle', 392, 330, 0.18, 0.45); tone('triangle', 311, 220, 0.3, 0.45, 0.15); break;
    case 'levelup': [392, 523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.12, 0.25, i * 0.06)); break;
    case 'throw': noise(900, 0.1, 0.5, 0.8); break;
    case 'charge': tone('sine', 200, 700, 0.5, 0.35); break;
    case 'thunder': noise(120, 1.6, 1.4, 0.6); noise(400, 0.5, 0.8, 0.8); break;
    case 'horn': [0, 0.55].forEach(d => { tone('sawtooth', 147, 147, 0.5, 0.5, d); tone('sawtooth', 220, 220, 0.5, 0.35, d); }); tone('sawtooth', 147, 196, 0.9, 0.55, 1.1); tone('sawtooth', 220, 294, 0.9, 0.35, 1.1); break;
    case 'interrupt': tone('square', 900, 200, 0.15, 0.4); noise(1800, 0.12, 0.7, 1); break;
  }
}
