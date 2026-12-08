// Background music, synthesised live with WebAudio (music & menu spec v1): no audio files.
// A small scheduler (every 25 ms, looking 0.1 s ahead) writes whole bars of notes. Each tune is 4 phrases; every
// loop one of them is swapped for a variation. Tunes change only on a bar line, with a crossfade.
import { ac, bus, noise2s } from './sfx';

export type TrackId = 'title' | 'day' | 'camp' | 'raid' | 'boss';
interface Track {
  bpm: number; root: number; scale: number[]; chords: number[][]; phrases: string[];
  /** lead degrees index the scale, or the bar's chord tones */
  by: 'scale' | 'chord';
  bar(p: Player, t: number, bar: number, chord: number[], beat: number): void;
}
type Want = { hi: boolean; perc: boolean; alarm: boolean };

// ---------------------------------------------------------------- voices
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function env(a: AudioContext, dest: AudioNode, t: number, atk: number, hold: number, rel: number, vol: number) {
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk);
  if (hold > 0) g.gain.setValueAtTime(vol, t + atk + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + atk + hold + rel); g.connect(dest); return g;
}
function osc(a: AudioContext, type: OscillatorType, f: number, t: number, end: number, to: AudioNode, det = 0) {
  const o = a.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(t); o.stop(end + 0.05); return o;
}
const V = {
  pluck(a: AudioContext, d: AudioNode, m: number, t: number, vol = 0.22, dec = 0.55) {
    const g = env(a, d, t, 0.005, 0, dec, vol); osc(a, 'triangle', mtof(m), t, t + dec, g);
    const g2 = env(a, d, t, 0.003, 0, dec * 0.35, vol * 0.25); osc(a, 'sine', mtof(m) * 2, t, t + dec, g2);
  },
  pad(a: AudioContext, d: AudioNode, ms: number[], t: number, dur: number, vol = 0.05, cut = 900, type: OscillatorType = 'sawtooth') {
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.4;
    const g = env(a, d, t, Math.min(0.6, dur * 0.3), dur * 0.5, dur * 0.45, vol); f.connect(g);
    for (const m of ms) { osc(a, type, mtof(m), t, t + dur * 1.3, f, -7); osc(a, type, mtof(m), t, t + dur * 1.3, f, 7); }
  },
  bass(a: AudioContext, d: AudioNode, m: number, t: number, dur: number, vol = 0.2, type: OscillatorType = 'triangle', cut = 600) {
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
    const g = env(a, d, t, 0.008, dur * 0.4, dur * 0.6, vol); f.connect(g); osc(a, type, mtof(m), t, t + dur, f);
  },
  brass(a: AudioContext, d: AudioNode, m: number, t: number, dur: number, vol = 0.09) {
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(2600, t + 0.06); f.frequency.exponentialRampToValueAtTime(1100, t + Math.max(0.12, dur));
    const g = env(a, d, t, 0.04, Math.max(0, dur - 0.1), 0.18, vol); f.connect(g);
    osc(a, 'sawtooth', mtof(m), t, t + dur + 0.2, f, -6); osc(a, 'sawtooth', mtof(m), t, t + dur + 0.2, f, 6); osc(a, 'square', mtof(m - 12), t, t + dur + 0.2, f);
  },
  noise(a: AudioContext, d: AudioNode, t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 1) {
    const b = noise2s(); if (!b) return;
    const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(env(a, d, t, 0.002, 0, dur, vol)); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  },
  kick(a: AudioContext, d: AudioNode, t: number, vol = 0.5) {
    const g = env(a, d, t, 0.002, 0.02, 0.28, vol), o = osc(a, 'sine', 150, t, t + 0.35, g);
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
  },
  snare(a: AudioContext, d: AudioNode, t: number, vol = 0.22) { V.noise(a, d, t, 0.16, vol, 'bandpass', 1900, 0.7); const g = env(a, d, t, 0.002, 0, 0.09, vol * 0.5); osc(a, 'triangle', 190, t, t + 0.1, g); },
  tom(a: AudioContext, d: AudioNode, t: number, f: number, vol = 0.3) { const g = env(a, d, t, 0.002, 0.02, 0.3, vol), o = osc(a, 'sine', f, t, t + 0.35, g); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.3); },
  shaker(a: AudioContext, d: AudioNode, t: number, vol = 0.05) { V.noise(a, d, t, 0.05, vol, 'highpass', 6500, 0.7); },
  beep(a: AudioContext, d: AudioNode, m: number, t: number, vol = 0.05) { const g = env(a, d, t, 0.004, 0.05, 0.05, vol); osc(a, 'square', mtof(m), t, t + 0.12, g); },
};

// ---------------------------------------------------------------- tunes
const PENTA = [0, 2, 4, 7, 9], MINOR = [0, 2, 3, 5, 7, 8, 10], PHRYG = [0, 1, 3, 5, 7, 8, 10];
const tri = (r: number, minor = false) => [r, r + (minor ? 3 : 4), r + 7];
const P = (...bars: string[]) => bars.join('');
/** lead line for one bar: 8 eighth-note steps; a digit/letter is a degree, '-' holds, '.' rests */
function line(p: Player, t: number, bar: number, chord: number[], play: (m: number, t: number, len: number) => void) {
  const tr = p.track, spb = 60 / p.bpm / 2, ph = p.phr[Math.floor(bar / p.phraseBars) % 4] ?? '', off = (bar % p.phraseBars) * 8;
  for (let i = 0; i < 8; i++) {
    const c = ph[off + i]; if (!c || c === '.' || c === '-') continue;
    let len = 1; while (ph[off + i + len] === '-' && i + len < 8) len++;
    const d = parseInt(c, 36);
    const m = tr.by === 'chord' ? chord[d % 3] + 12 * Math.floor(d / 3) : tr.root + 12 * Math.floor(d / tr.scale.length) + tr.scale[d % tr.scale.length];
    play(m, t + i * spb, len * spb);
  }
}
const C = 48, A = 45, F = 41, G = 43, E = 40, D = 38;
const TRACKS: Record<TrackId, Track> = {
  // 群島晨風: 88 BPM, C major pentatonic, 16 bars; plucked lead, soft pad, light shaker (+ a drum layer in field fights)
  day: {
    bpm: 88, root: 60, scale: PENTA, by: 'scale',
    chords: [tri(C), tri(A, true), tri(F), tri(G), tri(C), tri(A, true), tri(F), tri(G), tri(F), tri(G), tri(E + 12 - 12, true), tri(A, true), tri(F), tri(G), tri(C), tri(C)],
    phrases: [P('5.6.7-5.', '8-7-6-..', '5.6.7.8.', '7---....'), P('9-8-7-6.', '7.6.5-..', '6.5.3.4.', '5---....'), P('3.5.6.7.', '8---7.6.', '5-3-4.5.', '6---....'), P('7.8.9-8.', '7-6-5.6.', '7.6.5.3.', '5-------')],
    bar(p, t, bar, ch, b) {
      const a = p.a, L = p.layer('base');
      V.pad(a, L, ch.map(m => m + 12), t, b * 4, 0.035, 1000);
      V.bass(a, L, ch[0] - 12, t, b * 1.5, 0.12); V.bass(a, L, ch[0] - 12 + 7, t + b * 2, b * 1.5, 0.08);
      line(p, t, bar, ch, (m, tt) => V.pluck(a, L, m, tt, 0.2));
      for (let i = 0; i < 8; i++) V.shaker(a, L, t + i * b / 2, i % 2 ? 0.025 : 0.045);
      if (p.percOn()) { const D2 = p.layer('perc'); V.kick(a, D2, t, 0.4); V.kick(a, D2, t + b * 2.5, 0.3); V.tom(a, D2, t + b * 1.5, 160, 0.22); V.tom(a, D2, t + b * 3.5, 120, 0.25); V.snare(a, D2, t + b, 0.1); V.snare(a, D2, t + b * 3, 0.12); }
    },
  },
  // the title: the day tune slowed down, only pad and plucks
  title: {
    bpm: 64, root: 60, scale: PENTA, by: 'scale', chords: [], phrases: [],
    bar(p, t, bar, ch, b) { const L = p.layer('base'); V.pad(p.a, L, ch.map(m => m + 12), t, b * 4, 0.04, 800); line(p, t, bar, ch, (m, tt) => V.pluck(p.a, L, m, tt, 0.17, 0.9)); },
  },
  // 營火邊: 72 BPM, A minor; pad and a low plucked line (the crackle is ambience)
  camp: {
    bpm: 72, root: 45, scale: MINOR, by: 'chord',
    chords: [tri(A, true), tri(F), tri(C), tri(G), tri(A, true), tri(D + 12, true), tri(E + 12), tri(A, true)],
    phrases: [P('0.2.3.2.', '0.1.2.1.'), P('0-2-3-..', '1-2-0-..'), P('0.2.4.2.', '3.2.1.0.'), P('0---2-1.', '0---....')],
    bar(p, t, bar, ch, b) {
      const L = p.layer('base'); V.pad(p.a, L, ch.map(m => m + 12), t, b * 4, 0.04, 700, 'triangle');
      line(p, t, bar, ch.map(m => m - 12), (m, tt) => V.pluck(p.a, L, m, tt, 0.24, 0.9));
    },
  },
  // 霧來了: 120 BPM, D minor; between waves only the bass pulse and a clashing pad, in a wave drums and the tune too
  raid: {
    bpm: 120, root: 62, scale: MINOR, by: 'scale',
    chords: [tri(D, true), tri(D, true), tri(D + 8), tri(A), tri(D, true), tri(G, true), tri(D + 8), tri(A)],
    phrases: [P('7-7.6.7.', '9-8-7---'), P('5-4.3.4-', '2-1-4---'), P('7.9.b-a.', '9-7-8---'), P('9.8.7.6.', '5---4---')],
    bar(p, t, bar, ch, b) {
      const a = p.a, L = p.layer('base');
      for (let i = 0; i < 8; i++) V.bass(a, L, ch[0] - 12, t + i * b / 2, b * 0.4, i % 4 === 0 ? 0.2 : 0.13, 'sawtooth', 380);
      V.pad(a, L, [ch[0] + 12, ch[0] + 13, ch[2] + 12, ch[0] + 18], t, b * 4, 0.022, 600);
      if (p.want.hi) {
        const H = p.layer('hi');
        for (let i = 0; i < 4; i++) { V.kick(a, H, t + i * b, i % 2 ? 0.32 : 0.45); if (i % 2) V.snare(a, H, t + i * b, 0.16); }
        V.kick(a, H, t + b * 2.5, 0.25);
        if (bar % 8 === 7) [0, 1, 2, 3].forEach(i => V.tom(a, H, t + b * 2 + i * b / 2, 200 - i * 30, 0.25));
        line(p, t, bar, ch, (m, tt, len) => V.brass(a, H, m, tt, len * 0.9, 0.06));
      }
    },
  },
  // 島心之怒: 132 BPM (140 with the fire low), E Phrygian; raid band plus a brassy theme; a high warning figure at low fire
  boss: {
    bpm: 132, root: 52, scale: PHRYG, by: 'scale',
    chords: [tri(E, true), tri(F), tri(E, true), tri(D + 12, true), tri(E, true), tri(F), tri(G), tri(F)],
    phrases: [P('7---8-7.', '5-4-7---'), P('8-9-a-9.', '8-7-8---'), P('4-5.4.3.', '1---0---'), P('7.7.8.7.', 'b-a-9-8-')],
    bar(p, t, bar, ch, b) {
      const a = p.a, L = p.layer('base');
      for (let i = 0; i < 8; i++) V.bass(a, L, ch[0] - 12, t + i * b / 2, b * 0.4, i % 2 ? 0.13 : 0.2, 'sawtooth', 420);
      V.pad(a, L, ch.map(m => m + 12), t, b * 4, 0.03, 900);
      for (let i = 0; i < 4; i++) { V.kick(a, L, t + i * b, 0.45); if (i % 2) V.snare(a, L, t + i * b, 0.18); V.shaker(a, L, t + i * b + b / 2, 0.04); }
      if (bar % 4 === 3) [0, 1, 2, 3].forEach(i => V.tom(a, L, t + b * 3 + i * b / 4, 220 - i * 35, 0.25));
      line(p, t, bar, ch, (m, tt, len) => V.brass(a, L, m + 12, tt, len * 0.9, 0.07));
      if (p.want.alarm) for (let i = 0; i < 8; i++) if (i % 2 === 0) V.beep(a, p.layer('alarm'), (bar % 2 ? 89 : 88) + (i % 4 ? 0 : 1), t + i * b / 2, 0.035);
    },
  },
};
TRACKS.title.chords = TRACKS.day.chords; TRACKS.title.phrases = TRACKS.day.phrases;

/** one variation of a phrase: some notes step up or down the scale, sometimes a note is dropped or doubled */
function vary(s: string) {
  return s.split('').map((c, i) => {
    if (c === '.' || c === '-') return c === '.' && i % 2 === 0 && Math.random() < 0.12 && /[0-9a-c]/.test(s[i - 1] ?? '') ? s[i - 1] : c;
    const r = Math.random(), d = parseInt(c, 36);
    return r < 0.3 ? Math.max(0, Math.min(12, d + (Math.random() < 0.5 ? -1 : 1))).toString(36) : r < 0.36 ? '.' : c;
  }).join('');
}

// ---------------------------------------------------------------- players
class Player {
  out: GainNode; private layers: Record<string, GainNode> = {};
  next: number; bar = 0; bpm: number; phr: string[]; stopAt = Infinity;
  want: Want = { hi: false, perc: false, alarm: false };
  private percT = -9;
  readonly phraseBars: number;
  constructor(public a: AudioContext, public id: TrackId, public track: Track, start: number, fade: number, dest: AudioNode) {
    this.out = a.createGain(); this.out.gain.setValueAtTime(0.0001, start); this.out.gain.linearRampToValueAtTime(1, start + fade); this.out.connect(dest);
    this.next = start; this.bpm = track.bpm; this.phr = track.phrases.slice(); this.phraseBars = track.chords.length / 4;
  }
  layer(k: string) {
    let g = this.layers[k];
    if (!g) { g = this.layers[k] = this.a.createGain(); g.gain.value = k === 'base' ? 1 : 0; g.connect(this.out); }
    return g;
  }
  percOn() { return this.want.perc || this.a.currentTime - this.percT < 1.5; }
  /** set what the next bars play; the drum layer of field fights fades over 1 s right away, the rest waits for the bar */
  set(w: Partial<Want>, bpm?: number) {
    const t = this.a.currentTime;
    if (w.perc !== undefined && w.perc !== this.want.perc) { if (!w.perc) this.percT = t; this.layer('perc').gain.setTargetAtTime(w.perc ? 1 : 0, t, 0.35); }
    if (w.hi !== undefined && w.hi !== this.want.hi) this.layer('hi').gain.setTargetAtTime(w.hi ? 1 : 0, Math.max(t, this.next), w.hi ? 0.05 : 0.6);
    if (w.alarm !== undefined && w.alarm !== this.want.alarm) this.layer('alarm').gain.setTargetAtTime(w.alarm ? 1 : 0, Math.max(t, this.next), 0.1);
    Object.assign(this.want, w); if (bpm) this.bpm = bpm;
  }
  fadeOut(at: number, fade: number) { this.out.gain.cancelScheduledValues(at); this.out.gain.setValueAtTime(this.out.gain.value || 1, at); this.out.gain.linearRampToValueAtTime(0.0001, at + fade); this.stopAt = at + fade; }
  tick(horizon: number) {
    while (this.next < horizon && this.next < this.stopAt) {
      const tr = this.track, n = tr.chords.length, b = 60 / this.bpm;
      if (this.bar % n === 0 && this.bar > 0) { this.phr = tr.phrases.slice(); const i = Math.floor(Math.random() * 4); this.phr[i] = vary(tr.phrases[i]); }
      tr.bar(this, this.next, this.bar, tr.chords[this.bar % n], b);
      this.next += b * 4; this.bar++;
    }
  }
}

let cur: Player | null = null, timer = 0, out: GainNode | null = null;
const fading: Player[] = [];
function outNode(a: AudioContext) { if (!out) { out = a.createGain(); out.connect(bus.music); } return out; }
function run() {
  const a = ac(); if (!a) return;
  const h = a.currentTime + 0.1;
  cur?.tick(h);
  for (let i = fading.length - 1; i >= 0; i--) { const p = fading[i]; p.tick(h); if (a.currentTime > p.stopAt + 2) { p.out.disconnect(); fading.splice(i, 1); } }
}

export const music = {
  get track() { return cur?.id; },
  /** play a tune (no-op if it is already playing): the switch waits for the bar line, then crossfades */
  play(id: TrackId, fade = 2) {
    if (cur?.id === id) return;
    const a = ac(); if (!a) return;
    if (!timer) timer = window.setInterval(run, 25);
    const t = cur ? Math.max(cur.next, a.currentTime + 0.05) : a.currentTime + 0.1;
    if (cur) { cur.fadeOut(t, fade); fading.push(cur); }
    cur = new Player(a, id, TRACKS[id], t, cur ? fade : Math.min(fade, 1.5), outNode(a));
    run();
  },
  stop(fade = 2) { const a = ac(); if (!a || !cur) return; cur.fadeOut(a.currentTime, fade); fading.push(cur); cur = null; },
  set(w: Partial<Want>, bpm?: number) { cur?.set(w, bpm); },
  /** pause: the music drops to 40% */
  duck(on: boolean) { const a = ac(); if (a) bus.duck.gain.setTargetAtTime(on ? 0.4 : 1, a.currentTime, 0.15); },
  /** short cues over the music (which dips while they play) */
  sting(kind: 'held' | 'fireout' | 'rating', n = 3) {
    const a = ac(); if (!a) return; const t = a.currentTime + 0.05, o = outNode(a), d = bus.music;
    const dip = (len: number) => { o.gain.cancelScheduledValues(t); o.gain.setTargetAtTime(0.3, t, 0.08); o.gain.setTargetAtTime(1, t + len, 0.5); };
    if (kind === 'held') { dip(3); [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => V.pluck(a, d, m, t + i * 0.22, 0.24, 0.9)); V.pad(a, d, [60, 64, 67, 72], t + 1.5, 1.8, 0.06, 1400); V.brass(a, d, 72, t + 1.54, 1.2, 0.06); }
    if (kind === 'fireout') { dip(2.4); [69, 67, 64, 60, 57].forEach((m, i) => V.pluck(a, d, m, t + i * 0.3, 0.24, 1)); V.pad(a, d, [45, 48, 52], t + 0.6, 1.6, 0.07, 600); }
    if (kind === 'rating') { dip(3); const r = 53 + n * 2; [r, r + 4, r + 7].forEach((m, i) => V.brass(a, d, m, t + i * 0.25, 0.22, 0.08)); V.brass(a, d, r + 12, t + 0.8, 1.6, 0.09); V.brass(a, d, r + 7, t + 0.8, 1.6, 0.06); V.kick(a, d, t + 0.8, 0.3); }
  },
};
