// All sounds are made with Web Audio: tiles, kentongan, points, crickets, and calm music. No sound files.
import { isMuted, setMuted } from '/shared/audio.js';

let ctx, master, sfxBus, nightBus, wet, noiseBuf, playing = false, music = true, timer = 0, next = 0, beat = 0, cricketAt = 0;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const VOLUME = 0.85;

function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.release.value = 0.2; comp.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = isMuted() ? 0 : VOLUME; master.connect(comp);
  sfxBus = ctx.createGain(); sfxBus.connect(master); nightBus = ctx.createGain(); nightBus.gain.value = 0; nightBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const len = Math.round(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < len; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.4; }
  const rev = ctx.createConvolver(), back = ctx.createGain(); rev.buffer = ir; back.gain.value = 0.4; wet = ctx.createGain(); wet.connect(rev); rev.connect(back); back.connect(master);
}

/** Call from a touch or click handler. Browsers allow sound only after that. */
export function unlock() { try { if (!ctx) build(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); } catch { /* no Web Audio */ } }
export const muted = isMuted;
export function mute(m) { setMuted(m); if (ctx) master.gain.setTargetAtTime(m ? 0 : VOLUME, ctx.currentTime, 0.03); }
export function pause(p) { if (ctx) (p ? ctx.suspend() : ctx.resume()).catch(() => {}); }

// ---------- Building blocks ----------

function env(v, t, a, peak, d) { v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(peak, t + a); v.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function out(v, bus, send, pan) {
  let n = v; if (pan && ctx.createStereoPanner) { n = ctx.createStereoPanner(); n.pan.value = pan; v.connect(n); }
  n.connect(bus); if (send) { const s = ctx.createGain(); s.gain.value = send; n.connect(s); s.connect(wet); }
}
function tone(t, { type = 'sine', f = 440, to, a = 0.003, d = 0.2, g = 0.2, bus = sfxBus, send = 0.1, pan = 0 }) {
  const v = ctx.createGain(), o = ctx.createOscillator(), end = t + a + d + 0.05; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
  o.connect(v); o.start(t); o.stop(end); env(v, t, a, g, d); out(v, bus, send, pan);
}
function noise(t, { f = 1200, to, q = 0.8, type = 'bandpass', a = 0.002, d = 0.1, g = 0.2, bus = sfxBus, send = 0.08, pan = 0 }) {
  const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + a + d);
  s.connect(b); b.connect(v); env(v, t, a, g, d); out(v, bus, send, pan); s.start(t, Math.random() * 0.8); s.stop(t + a + d + 0.05);
}
// Two hard tiles that hit each other
const clack = (t, g = 0.3, pan = 0, f = 2300) => { const k = 0.92 + Math.random() * 0.16; tone(t, { type: 'triangle', f: f * k, d: 0.035, g: g * 0.7, pan }); tone(t, { f: f * 1.63 * k, d: 0.022, g: g * 0.4, pan }); noise(t, { f: 3600, q: 1.1, d: 0.025, g: g * 0.6, pan }); };
// A hollow piece of wood
const tok = (t, f = 330, g = 0.6) => { tone(t, { f, to: f * 0.9, d: 0.17, g, send: 0.5 }); tone(t, { type: 'triangle', f: f * 2.7, d: 0.05, g: g * 0.35, send: 0.3 }); noise(t, { f: f * 4, q: 2, d: 0.03, g: g * 0.4 }); };
const pluck = (t, n, g = 0.1, pan = 0, bus = sfxBus) => { tone(t, { type: 'triangle', f: hz(n), d: 0.9, g, bus, send: 0.35, pan }); tone(t, { f: hz(n) * 2.01, d: 0.4, g: g * 0.4, bus, send: 0.2, pan }); };

// ---------- Effects ----------

const SFX = {
  tap: (t) => tone(t, { type: 'triangle', f: 640, to: 780, d: 0.05, g: 0.12 }),
  lift: (t) => clack(t, 0.1, 0, 2900),
  drop: (t) => clack(t, 0.08, 0, 2100),
  draw: (t, v, p) => clack(t, 0.09, p, 2600),
  discard: (t, v, p) => { clack(t, 0.42, p); tone(t, { f: 175, to: 85, d: 0.11, g: 0.55, pan: p }); noise(t, { f: 520, to: 200, d: 0.09, g: 0.3, pan: p }); },
  shuffle: (t) => { for (let i = 0; i < 26; i++) clack(t + i * 0.032 + Math.random() * 0.03, 0.06 + Math.random() * 0.12, Math.random() * 1.4 - 0.7, 1900 + Math.random() * 1100); noise(t, { f: 2400, q: 0.5, a: 0.1, d: 0.8, g: 0.09 }); },
  build: (t) => { for (let i = 0; i < 16; i++) clack(t + 0.2 + i * 0.036, 0.12, (i % 8) / 5 - 0.7, 2100 + i * 18); },
  deal: (t) => { for (let i = 0; i < 16; i++) clack(t + 0.1 + i * 0.048, 0.13, [0, 0.6, 0, -0.6][i % 4], 2400); },
  flower: (t) => { [76, 79, 83, 88].forEach((n, i) => pluck(t + i * 0.055, n, 0.12)); noise(t, { f: 5200, to: 8800, q: 0.7, a: 0.08, d: 0.4, g: 0.05 }); },
  chow: (t, v, p) => { clack(t + 0.3, 0.36, p); [67, 71, 74].forEach((n, i) => pluck(t + i * 0.06, n, 0.14)); },
  pong: (t, v, p) => { tok(t, 300, 0.4); tok(t + 0.12, 300, 0.45); clack(t + 0.32, 0.42, p); },
  kong: (t, v, p) => { tok(t, 260, 0.45); tok(t + 0.1, 300, 0.45); tok(t + 0.2, 350, 0.55); clack(t + 0.32, 0.45, p); tone(t + 0.3, { f: 120, to: 50, d: 0.35, g: 0.5 }); },
  ready: (t) => { [79, 84].forEach((n, i) => pluck(t + i * 0.09, n, 0.16)); },
  ask: (t) => { [81, 81].forEach((n, i) => pluck(t + i * 0.13, n, 0.15)); },
  turn: (t) => pluck(t, 76, 0.12),
  tick: (t) => tok(t, 760, 0.16),
  flip: (t, v) => { clack(t, 0.24, v / 10 - 0.7, 1900 + v * 60); pluck(t, 62 + [0, 2, 4, 7, 9][v % 5] + 12 * Math.floor(v / 5), 0.06); },
  kentongan: (t) => { for (const [k, f] of [[0, 330], [0.16, 330], [0.32, 330], [0.6, 392], [0.76, 330], [1.05, 392], [1.18, 392], [1.31, 392], [1.44, 440]]) tok(t + k, f, 0.62); },
  empty: (t) => { tok(t, 262, 0.35); tok(t + 0.28, 220, 0.35); tok(t + 0.6, 175, 0.35); },
  joker: (t) => { tok(t, 294, 0.4); [74, 79, 83, 86, 91].forEach((n, i) => pluck(t + 0.12 + i * 0.07, n, 0.13, i / 5 - 0.4)); noise(t + 0.35, { f: 6200, to: 9800, q: 0.6, a: 0.12, d: 0.6, g: 0.045, send: 0.4 }); },
  row: (t, v) => { const n = 67 + 12 * Math.floor(v / 5) + [0, 2, 4, 7, 9][v % 5]; clack(t, 0.16, 0, 2300 + v * 90); pluck(t, Math.min(n, 96), 0.15); }, // each row of points is higher than the one before
  count: (t, v) => tone(t, { type: 'triangle', f: hz(79 + (v % 6)), d: 0.05, g: 0.07 }),
  big: (t) => { tone(t, { f: 98, to: 62, d: 1.6, g: 0.5, send: 0.6 }); tone(t, { type: 'triangle', f: 196, to: 188, a: 0.01, d: 2, g: 0.12, send: 0.7 }); [[0, [60, 64, 67]], [0.16, [60, 64, 67]], [0.32, [65, 69, 72]], [0.56, [67, 71, 74, 79]]].forEach(([k, chord]) => { tok(t + k, 330, 0.4); chord.forEach((n) => pluck(t + k, n + 12, 0.11)); }); [84, 88, 91, 96, 100].forEach((n, i) => pluck(t + 0.8 + i * 0.07, n, 0.09, i / 4 - 0.5)); }, // a gong and a fanfare
  point: (t) => { [84, 88, 91, 96].forEach((n, i) => pluck(t + i * 0.06, n, 0.13)); },
  lose: (t) => { [67, 64, 60].forEach((n, i) => pluck(t + i * 0.15, n, 0.1)); },
  say: (t) => tone(t, { f: 520, to: 880, d: 0.07, g: 0.12 }),
  splat: (t) => { noise(t, { f: 900, to: 180, q: 0.7, d: 0.16, g: 0.32 }); tone(t, { f: 190, to: 60, d: 0.12, g: 0.24 }); },
  soft: (t) => [83, 88].forEach((n, i) => pluck(t + i * 0.07, n, 0.12))
};
const last = {};
/** v: number of the tile or strength. pan: -1 to 1. */
export function sfx(name, v = 0, pan = 0) {
  if (!ctx || ctx.state !== 'running' || isMuted() || !SFX[name]) return;
  const t = ctx.currentTime; if (t - (last[name] ?? -1) < 0.03) return;
  last[name] = t; SFX[name](t, v, pan);
}

// ---------- The night: crickets, and slow music with five notes ----------

export function setMusic(on) { music = on; level(); }
/** Start the music and the crickets. It works only after unlock(), and it can be called many times. */
export function night() { playing = true; if (timer || !ctx) return; level(); next = cricketAt = ctx.currentTime + 0.3; timer = setInterval(schedule, 200); }
function level() { if (ctx) nightBus.gain.setTargetAtTime(playing && music ? 1 : 0, ctx.currentTime, 0.5); }

const SCALE = [0, 2, 3, 7, 9]; // calm pentatonic scale
const TUNES = ['0.4.3.2.', '2...4.3.', '0.2.1...', '4.5.4.2.', '3...2.0.', '5.4.2.4.', '1.2.4...', '2.1.0...'], BASS = [0, 0, 3, 3, 2, 2, 4, 0];
function schedule() {
  if (!ctx || ctx.state !== 'running' || !playing || !music || isMuted()) return;
  const now = ctx.currentTime, step = 60 / 66 / 2; if (next < now - 0.5) next = now + 0.1; if (cricketAt < now - 0.5) cricketAt = now;
  while (next < now + 0.5) {
    const i = beat % 8, bar = Math.floor(beat / 8), rest = bar % 12 > 8, c = TUNES[(bar * 3 + (bar >> 3)) % TUNES.length][i], t = next + Math.random() * 0.02;
    if (!rest && c !== '.') { const d = Number(c); pluck(t, 57 + SCALE[d % 5] + 12 * Math.floor(d / 5), 0.055 + Math.random() * 0.02, -0.25, nightBus); }
    if (i === 0 && !rest) { const b = SCALE[BASS[(bar >> 1) % 8]]; tone(t, { f: hz(33 + b), a: 0.04, d: 2.6, g: 0.1, bus: nightBus, send: 0.1 }); for (const n of [0, 7, 14]) tone(t, { type: 'triangle', f: hz(45 + b + n), a: 0.9, d: 2.4, g: 0.014, bus: nightBus, send: 0.4, pan: 0.2 }); }
    if (i === 4 && bar % 2) tone(t, { f: 210, to: 150, d: 0.14, g: 0.05, bus: nightBus, send: 0.3, pan: 0.3 }); // a soft hand drum
    next += step; beat++;
  }
  while (cricketAt < now + 0.5) {
    const pan = Math.random() * 1.6 - 0.8, f = 4100 + Math.random() * 500, n = 3 + Math.floor(Math.random() * 3), g = 0.006 + Math.random() * 0.008;
    for (let k = 0; k < n; k++) tone(cricketAt + k * 0.055, { f, a: 0.012, d: 0.03, g, bus: nightBus, send: 0.2, pan });
    if (Math.random() < 0.02) for (let k = 0; k < 2; k++) tone(cricketAt + 0.3 + k * 0.5, { f: 330, to: 300, a: 0.08, d: 0.3, g: 0.02, bus: nightBus, send: 0.8, pan: 0.7 }); // an owl far away
    cricketAt += 0.28 + Math.random() * 0.5;
  }
}
