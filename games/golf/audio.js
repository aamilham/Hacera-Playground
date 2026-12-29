// Synthesized music and effects with Web Audio. Each world gives a short music description.
import { isMuted, setMuted } from '/shared/audio.js';

let ctx, master, musicBus, sfxBus, wet, filter, noiseBuf, song = null, timer = 0, step = 0, nextT = 0, level = 0;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = isMuted() ? 0 : 0.85; master.connect(comp); comp.connect(ctx.destination);
  filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 16000; filter.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.55; musicBus.connect(filter);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < len; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
  const rev = ctx.createConvolver(); rev.buffer = ir; const back = ctx.createGain(); back.gain.value = 0.5; wet = ctx.createGain(); wet.connect(rev); rev.connect(back); back.connect(filter);
}

/** Call from a touch or click handler. Browsers allow sound only after that. */
export function unlock() {
  try { if (!ctx) build(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); } catch { /* no Web Audio */ }
}
export function mute(m) { setMuted(m); if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.85, ctx.currentTime, 0.03); }
export const muted = isMuted;
export function pause(p) { if (ctx) (p ? ctx.suspend() : ctx.resume()).catch(() => {}); }

// ---------- Building blocks ----------

function env(g, t, a, peak, d, hold = 0) {
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
  if (hold) g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
}
function out(g, bus, send, pan) {
  let n = g;
  if (pan && ctx.createStereoPanner) { n = ctx.createStereoPanner(); n.pan.value = pan; g.connect(n); }
  n.connect(bus);
  if (send) { const s = ctx.createGain(); s.gain.value = send; n.connect(s); s.connect(wet); }
}
function osc(type, f, t, end, to) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(end); if (to) o.connect(to); return o; }
function tone(t, { type = 'sine', f = 440, to, a = 0.004, d = 0.2, g = 0.2, bus = sfxBus, send = 0.1, pan = 0, hold = 0 }) {
  const v = ctx.createGain(), o = osc(type, f, t, t + a + hold + d + 0.05, v);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + a + hold + d);
  env(v, t, a, g, d, hold); out(v, bus, send, pan);
}
function noise(t, { f = 1200, to, q = 0.8, type = 'bandpass', a = 0.003, d = 0.15, g = 0.2, bus = sfxBus, send = 0.08, pan = 0 }) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const b = ctx.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + a + d);
  const v = ctx.createGain(); s.connect(b); b.connect(v); env(v, t, a, g, d); out(v, bus, send, pan); s.start(t, Math.random() * 0.8); s.stop(t + a + d + 0.05);
}
function fm(t, { f, ratio = 2.76, depth = 3, d = 1.2, g = 0.2, bus = musicBus, send = 0.35, pan = 0, md = 0.4 }) {
  const v = ctx.createGain(), c = osc('sine', f, t, t + d + 0.05, v), m = ctx.createGain(), o = osc('sine', f * ratio, t, t + d + 0.05, m);
  m.gain.setValueAtTime(f * depth, t); m.gain.exponentialRampToValueAtTime(f * 0.02, t + d * md); m.connect(c.frequency); env(v, t, 0.003, g, d); out(v, bus, send, pan); void o;
}

// ---------- Instruments: (time, midi note, length in seconds, gain, pan) ----------

const I = {
  bell: (t, n, l, g, p) => fm(t, { f: hz(n), ratio: 2.76, depth: 2.2, d: 1.5, g, pan: p }), // gamelan metal
  chime: (t, n, l, g, p) => fm(t, { f: hz(n), ratio: 3.5, depth: 1.4, d: 2.2, g: g * 0.8, pan: p, send: 0.6 }),
  gong: (t, n, l, g, p) => { fm(t, { f: hz(n), ratio: 1.41, depth: 1.6, d: 4.5, g, pan: p, md: 0.8, send: 0.6 }); tone(t, { f: hz(n), d: 3.5, g: g * 0.7, bus: musicBus, send: 0.3 }); },
  mallet: (t, n, l, g, p) => { tone(t, { f: hz(n), d: 0.42, g, bus: musicBus, send: 0.25, pan: p }); tone(t, { f: hz(n) * 3.93, d: 0.09, g: g * 0.35, bus: musicBus, send: 0, pan: p }); },
  pluck: (t, n, l, g, p) => { const v = ctx.createGain(), b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = 3; b.frequency.setValueAtTime(hz(n) * 7, t); b.frequency.exponentialRampToValueAtTime(hz(n) * 1.2, t + 0.3); osc('sawtooth', hz(n), t, t + 0.6, b); osc('square', hz(n) * 1.003, t, t + 0.6, b); b.connect(v); env(v, t, 0.004, g * 0.55, 0.5); out(v, musicBus, 0.25, p); },
  pad: (t, n, l, g, p) => { const v = ctx.createGain(), b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.setValueAtTime(500, t); b.frequency.linearRampToValueAtTime(1300, t + l * 0.5); b.frequency.linearRampToValueAtTime(500, t + l); for (const k of [0.996, 1.004]) osc('sawtooth', hz(n) * k, t, t + l + 1.3, b); b.connect(v); env(v, t, Math.min(0.9, l * 0.3), g * 0.35, 1.2, l * 0.6); out(v, musicBus, 0.5, p); },
  glass: (t, n, l, g, p) => { const v = ctx.createGain(); osc('sine', hz(n), t, t + l + 1.5, v); osc('triangle', hz(n) * 2.002, t, t + l + 1.5, v); env(v, t, 0.35, g * 0.45, 1.4, l * 0.5); out(v, musicBus, 0.7, p); },
  bass: (t, n, l, g, p) => { const v = ctx.createGain(), b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.setValueAtTime(900, t); b.frequency.exponentialRampToValueAtTime(140, t + 0.35); osc('triangle', hz(n), t, t + l + 0.3, v); osc('sawtooth', hz(n), t, t + l + 0.3, b); b.connect(v); env(v, t, 0.008, g, 0.22, l * 0.7); out(v, musicBus, 0.04, p); },
  lead: (t, n, l, g, p) => { const v = ctx.createGain(), b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 2400; const o = osc('square', hz(n), t, t + l + 0.4, b), w = ctx.createGain(); w.gain.value = hz(n) * 0.008; osc('sine', 5.6, t, t + l + 0.4, w); w.connect(o.frequency); b.connect(v); env(v, t, 0.02, g * 0.45, 0.25, l * 0.8); out(v, musicBus, 0.3, p); },
  flute: (t, n, l, g, p) => { const v = ctx.createGain(), o = osc('sine', hz(n) * 0.985, t, t + l + 0.5, v), w = ctx.createGain(); o.frequency.linearRampToValueAtTime(hz(n), t + 0.08); w.gain.setValueAtTime(0, t); w.gain.linearRampToValueAtTime(hz(n) * 0.012, t + 0.4); osc('sine', 5.1, t, t + l + 0.5, w); w.connect(o.frequency); osc('triangle', hz(n) * 2, t, t + l + 0.5, (() => { const q = ctx.createGain(); q.gain.value = 0.12; q.connect(v); return q; })()); env(v, t, 0.06, g * 0.8, 0.35, l * 0.8); out(v, musicBus, 0.55, p); noise(t, { f: hz(n) * 2, q: 2, d: 0.12, g: g * 0.12, bus: musicBus }); },
  organ: (t, n, l, g, p) => { const v = ctx.createGain(); for (const [k, a] of [[1, 0.5], [2.004, 0.3], [3, 0.16], [0.998, 0.4]]) { const q = ctx.createGain(); q.gain.value = a; osc(k === 1 ? 'sawtooth' : 'square', hz(n) * k, t, t + l + 0.2, q); q.connect(v); } const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 1900; v.connect(b); const e = ctx.createGain(); b.connect(e); env(e, t, 0.02, g * 0.3, 0.1, l * 0.85); out(e, musicBus, 0.2, p); },
  kick: (t, n, l, g) => tone(t, { f: 145, to: 42, d: 0.28, g: g * 1.3, bus: musicBus, send: 0 }),
  snare: (t, n, l, g) => { noise(t, { f: 2100, q: 0.6, d: 0.16, g: g * 0.8, bus: musicBus }); tone(t, { type: 'triangle', f: 210, to: 130, d: 0.09, g: g * 0.5, bus: musicBus, send: 0 }); },
  hat: (t, n, l, g, p) => noise(t, { f: 8200, type: 'highpass', d: 0.045, g: g * 0.5, bus: musicBus, pan: p }),
  shaker: (t, n, l, g, p) => noise(t, { f: 5200, q: 1.4, a: 0.02, d: 0.06, g: g * 0.6, bus: musicBus, pan: p }),
  clap: (t, n, l, g) => { for (const k of [0, 0.012, 0.026]) noise(t + k, { f: 1500, q: 1.1, d: 0.09, g: g * 0.6, bus: musicBus, send: 0.2 }); },
  drum: (t, n, l, g, p) => tone(t, { f: hz(n), to: hz(n) * 0.55, d: 0.24, g, bus: musicBus, send: 0.15, pan: p }), // kendang, taiko, tom
  wood: (t, n, l, g, p) => tone(t, { type: 'triangle', f: hz(n), d: 0.05, g, bus: musicBus, send: 0.2, pan: p }),
  clank: (t, n, l, g, p) => fm(t, { f: hz(n), ratio: 1.73, depth: 4, d: 0.22, g, pan: p, send: 0.3 })
};

/**
 * Music description:
 * { bpm, root (MIDI), scale: [semitones], chords: [scale degree of each bar], layers: [{ v: instrument, p: pattern or [patterns by bar], o: octave, g: gain, pan, at: 1 }] }
 * Pattern: 16 characters for a bar. 0-9 and a-e: scale degree above the chord. '.': rest. '-': hold the note before.
 * at: 1 means that the layer plays only while balls roll.
 */
export function play(m) {
  if (song === m) return;
  song = m; step = 0; clearInterval(timer);
  if (!m || !ctx) return;
  nextT = ctx.currentTime + 0.15; timer = setInterval(schedule, 90);
}
export const setLevel = (n) => { level = n; };
/** Slow motion: the music sounds as if it is under water. */
export function slow(on) { if (ctx) filter.frequency.setTargetAtTime(on ? 650 : 16000, ctx.currentTime, on ? 0.08 : 0.3); }

function schedule() {
  if (!song || ctx.state !== 'running') return;
  if (nextT < ctx.currentTime - 0.5) nextT = ctx.currentTime + 0.05;
  const s16 = 60 / song.bpm / 4;
  while (nextT < ctx.currentTime + 0.28) {
    const bar = Math.floor(step / 16), i = step % 16, chord = song.chords[bar % song.chords.length], swing = i % 2 ? (song.swing || 0) * s16 : 0;
    for (const L of song.layers) {
      if (L.at && level < L.at) continue;
      const p = Array.isArray(L.p) ? L.p[bar % L.p.length] : L.p, c = p[i % p.length];
      if (c === '.' || c === '-' || c === undefined || c === ' ') continue;
      let len = 1; while (p[(i + len)] === '-') len++;
      const deg = parseInt(c, 16) + (L.fix ? 0 : chord), n = song.scale.length, note = song.root + (L.o || 0) * 12 + Math.floor(deg / n) * 12 + song.scale[((deg % n) + n) % n];
      I[L.v](nextT + swing + Math.random() * 0.006, note, len * s16, (L.g ?? 0.2) * (0.85 + Math.random() * 0.25), L.pan || 0);
    }
    nextT += s16; step++;
  }
}

// ---------- Effects ----------

const up = (t, base, list, gap, o = {}) => list.forEach((n, i) => fm(t + i * gap, { f: hz(base + n), ratio: 3.01, depth: 1.2, d: 0.55, g: 0.16, bus: sfxBus, send: 0.3, ...o }));
const last = {};
const SFX = {
  shot: (t, v) => { tone(t, { f: 210 + v * 90, to: 70, d: 0.12, g: 0.35 }); noise(t, { f: 900 + v * 2200, to: 300, d: 0.08 + v * 0.14, g: 0.12 + v * 0.2 }); },
  wall: (t, v, p) => { tone(t, { type: 'triangle', f: 240 + v * 18, to: 120, d: 0.07, g: Math.min(0.32, 0.05 + v * 0.03), pan: p }); noise(t, { f: 1700, d: 0.04, g: Math.min(0.16, v * 0.016), pan: p }); },
  bounce: (t, v, p) => tone(t, { f: 260, to: 720, d: 0.24, g: 0.26, pan: p, send: 0.25 }),
  land: (t, v, p) => tone(t, { f: 130, to: 60, d: 0.12, g: Math.min(0.35, 0.05 + v * 0.03), pan: p }),
  clack: (t, v, p) => { tone(t, { type: 'triangle', f: 1450 + Math.random() * 300, d: 0.05, g: Math.min(0.34, 0.08 + v * 0.03), pan: p }); tone(t, { f: 620, to: 380, d: 0.08, g: Math.min(0.28, v * 0.03), pan: p }); },
  coin: (t) => up(t, 88, [0, 5], 0.07, { d: 0.4, g: 0.14 }),
  sink: (t) => { tone(t, { f: 500, to: 130, d: 0.2, g: 0.25 }); up(t + 0.16, 72, [0, 4, 7, 12, 16, 19], 0.07, { d: 0.9 }); },
  first: (t) => up(t, 79, [0, 7, 12, 19], 0.1, { d: 1.2, g: 0.2 }),
  knock: (t) => { tone(t, { type: 'sawtooth', f: 180, to: 520, d: 0.18, g: 0.12 }); up(t + 0.1, 76, [0, 3, 8], 0.06, { g: 0.15 }); },
  splash: (t) => { noise(t, { f: 700, to: 240, d: 0.55, g: 0.4, send: 0.3 }); for (let i = 0; i < 4; i++) tone(t + 0.12 + i * 0.07, { f: 300 + Math.random() * 500, to: 900, d: 0.07, g: 0.07 }); },
  fall: (t) => tone(t, { f: 900, to: 110, d: 0.75, g: 0.17, send: 0.4 }),
  boom: (t) => { tone(t, { f: 120, to: 28, d: 0.7, g: 0.75, send: 0.3 }); noise(t, { f: 1800, to: 90, type: 'lowpass', d: 0.75, g: 0.6, send: 0.4 }); },
  strike: (t) => { tone(t, { f: 95, to: 26, d: 0.6, g: 0.6, send: 0.3 }); noise(t, { f: 2600, to: 160, type: 'lowpass', d: 0.55, g: 0.45, send: 0.3 }); },
  break: (t) => { for (let i = 0; i < 6; i++) noise(t + i * 0.035 * Math.random() * 2, { f: 500 + Math.random() * 2600, q: 3, d: 0.1, g: 0.25 }); tone(t, { f: 150, to: 50, d: 0.2, g: 0.3 }); },
  crack: (t) => { for (let i = 0; i < 3; i++) noise(t + i * 0.045, { f: 3200 - i * 600, q: 5, d: 0.05, g: 0.28 }); },
  portal: (t) => { tone(t, { f: 220, to: 1300, d: 0.35, g: 0.16, send: 0.6 }); tone(t + 0.12, { type: 'triangle', f: 1500, to: 400, d: 0.5, g: 0.1, send: 0.6 }); },
  carry: (t) => up(t, 60, [0, 7], 0.06, { ratio: 1.5, d: 0.3 }),
  release: (t, v) => (v > 7 ? SFX.boom(t) : tone(t, { f: 300, to: 620, d: 0.2, g: 0.2 })),
  pad: (t) => { tone(t, { f: 180, to: 880, d: 0.28, g: 0.28, send: 0.3 }); tone(t, { type: 'triangle', f: 360, to: 1500, d: 0.2, g: 0.1 }); },
  switch: (t) => { tone(t, { type: 'square', f: 440, d: 0.05, g: 0.1 }); tone(t + 0.07, { type: 'square', f: 880, d: 0.09, g: 0.1 }); },
  card: (t) => { noise(t, { f: 2600, to: 6000, d: 0.16, g: 0.12 }); up(t + 0.05, 74, [0, 5, 10], 0.04, { g: 0.12 }); },
  gas: (t) => { for (let i = 0; i < 9; i++) tone(t + i * 0.045, { type: 'sawtooth', f: 105 - i * 5 + Math.random() * 26, to: 62, d: 0.06, g: 0.2, send: 0.05 }); noise(t, { f: 420, to: 160, q: 1.2, d: 0.45, g: 0.2 }); },
  chain: (t) => { for (let i = 0; i < 4; i++) fm(t + i * 0.06, { f: 900 + Math.random() * 700, ratio: 1.73, depth: 3, d: 0.12, g: 0.12, bus: sfxBus, send: 0.15 }); },
  dizzy: (t) => { for (let i = 0; i < 5; i++) tone(t + i * 0.09, { f: 760 - i * 70, to: 980 - i * 90, d: 0.09, g: 0.13, send: 0.2 }); },
  say: (t) => tone(t, { f: 520, to: 880, d: 0.07, g: 0.12 }),
  splat: (t, v, p) => { noise(t, { f: 900, to: 180, q: 0.7, d: 0.16, g: 0.32, pan: p }); tone(t, { f: 190, to: 60, d: 0.12, g: 0.24, pan: p }); },
  tap: (t) => tone(t, { type: 'triangle', f: 620, to: 760, d: 0.05, g: 0.12 }),
  lock: (t) => up(t, 67, [0, 7], 0.05, { g: 0.16, d: 0.35 }),
  tick: (t) => tone(t, { type: 'square', f: 980, d: 0.03, g: 0.05 }),
  draw: (t, v) => tone(t, { type: 'triangle', f: 170 + v * 330, d: 0.03, g: 0.05 }),
  warn: (t) => { for (const k of [0, 0.32]) { tone(t + k, { type: 'sawtooth', f: 233, d: 0.24, g: 0.1, send: 0.4 }); tone(t + k, { type: 'sawtooth', f: 330, d: 0.24, g: 0.08, send: 0.4 }); } },
  count: (t, v) => { tone(t, { type: 'triangle', f: v > 1 ? 440 : 660, d: 0.2, g: 0.3, send: 0.2 }); tone(t, { f: 90, to: 50, d: 0.14, g: 0.3 }); },
  go: (t) => up(t, 64, [0, 7, 12], 0.05, { g: 0.16, d: 0.5 }),
  buy: (t) => up(t, 84, [0, 4, 7], 0.05, { g: 0.12, d: 0.35 }),
  win: (t) => up(t, 67, [0, 4, 7, 12, 7, 12, 16, 19], 0.13, { g: 0.2, d: 1.1 })
};
/** v: speed or strength. pan: -1 to 1. */
export function sfx(name, v = 0, pan = 0) {
  if (!ctx || ctx.state !== 'running' || isMuted() || !SFX[name]) return;
  const t = ctx.currentTime;
  if (t - (last[name] || -1) < 0.03) return; // many hits in one frame need only one sound
  last[name] = t; SFX[name](t, v, Math.max(-0.8, Math.min(0.8, pan)));
}
