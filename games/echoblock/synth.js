// Synth Web Audio EchoBlock: melodi (3 timbre + vibrato LFO), drum prosedural, metronom, countdown.
// Tanpa file audio. Satu putaran aktif sekaligus: stopAllAudio() dipanggil sebelum suara baru.
import { TIME_SIGS, degreeToMidi } from './engine.js';

let ctx = null;
let active = null; // { nodes: [], timers: [], raf: 0 }

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export function unlockAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) ctx = new Ctx();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function stopAllAudio() {
  if (!active) return;
  cancelAnimationFrame(active.raf);
  active.timers.forEach(clearTimeout);
  for (const n of active.nodes) {
    try { n.stop(); } catch { /* sudah berhenti */ }
    try { n.disconnect(); } catch { /* sudah lepas */ }
  }
  active.onStop?.();
  active = null;
}

function noiseBuffer() {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function env(gain, t, peak, attack, decay, sustain, release, dur) {
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sustain), t + attack + decay);
  gain.gain.setValueAtTime(Math.max(0.0001, peak * sustain), t + Math.max(attack + decay, dur));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
}

const TIMBRES = {
  warm: { waves: [['triangle', 1, 0], ['sine', 2, 4]], peak: 0.16, a: 0.02, d: 0.15, s: 0.6, r: 0.2, lowpass: 2400 },
  pluck: { waves: [['sine', 1, 0], ['sine', 3, 7], ['sine', 5.04, -5]], peak: 0.2, a: 0.004, d: 0.5, s: 0.02, r: 0.15, lowpass: 5000, plucked: true },
  chip: { waves: [['square', 1, 0]], peak: 0.07, a: 0.005, d: 0.05, s: 0.7, r: 0.04, lowpass: 6000 }
};

function playNote(out, t, midis, durSec, timbre, vibrato, track) {
  const T = TIMBRES[timbre] || TIMBRES.warm;
  for (const midi of midis) {
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = T.lowpass;
    const dur = T.plucked ? Math.min(durSec, 0.9) : durSec;
    env(gain, t, T.peak / Math.sqrt(midis.length), T.a, T.d, T.s, T.r, dur);
    gain.connect(filter).connect(out);
    track(filter, gain);
    for (const [type, mult, detune] of T.waves) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = mtof(midi) * mult;
      osc.detune.value = detune;
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + dur + T.r + 0.05);
      track(osc);
      if (vibrato) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 6.2;
        depth.gain.value = 28; // cent
        lfo.connect(depth).connect(osc.detune);
        lfo.start(t);
        lfo.stop(t + dur + T.r + 0.05);
        track(lfo, depth);
      }
    }
  }
}

function drum(out, t, kind, track) {
  if (kind === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
    track(osc, g);
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = kind === 'snare' ? 1800 : 7500;
  const g = ctx.createGain();
  const dur = kind === 'snare' ? 0.16 : 0.05;
  g.gain.setValueAtTime(kind === 'snare' ? 0.28 : 0.1, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(hp).connect(g).connect(out);
  src.start(t);
  src.stop(t + dur + 0.02);
  track(src, hp, g);
}

function click(out, t, accent, track) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + 0.06);
  track(osc, g);
}

// Pola drum per grid not delapan: [langkah, drum].
function drumPattern(timeSig, style) {
  if (style === 'none') return [];
  const beats = TIME_SIGS[timeSig].beats;
  const steps = beats * 2;
  const out = [];
  if (style === 'syncopated') {
    for (let s = 0; s < steps; s++) {
      if ([0, 3, 6].includes(s % 8) || s % steps === 0) out.push([s, 'kick']);
      if (s % 4 === 2) out.push([s, 'snare']);
      if (s % 2 === 1) out.push([s, 'hat']);
    }
    return out;
  }
  for (let b = 0; b < beats; b++) {
    const s = b * 2;
    if (timeSig === '6/8') {
      if (b === 0) out.push([s, 'kick']);
      if (b === 1) out.push([s + 1, 'snare']);
    } else if (b % 2 === 0) out.push([s, 'kick']);
    else out.push([s, 'snare']);
    if (style === 'full') {
      out.push([s, 'hat']);
      out.push([s + 1, 'hat']);
    }
  }
  return out;
}

// Putar pola. opts: { countdown, metronome, percussion, onCountdown(n), onPlayhead(beat|null), onEnd(), startAtMs }
// startAtMs (jam lokal, Date.now) menyelaraskan pemutaran antarpemain.
export function playPattern(round, events, opts = {}) {
  const c = unlockAudio();
  stopAllAudio();
  if (!c) return;
  const beatSec = 60 / round.bpm;
  const sig = TIME_SIGS[round.timeSig];
  const lead = opts.startAtMs ? Math.max(0.05, (opts.startAtMs - Date.now()) / 1000) : 0.08;
  const t0 = c.currentTime + lead;
  const nodes = [];
  const track = (...n) => nodes.push(...n);
  const out = c.createGain();
  out.gain.value = 0.9;
  out.connect(c.destination);
  track(out);
  active = { nodes, timers: [], raf: 0 };

  let seqStart = t0;
  if (opts.countdown) {
    for (let i = 0; i < 3; i++) {
      click(out, t0 + i * beatSec, i === 0, track);
      active.timers.push(setTimeout(() => opts.onCountdown?.(3 - i), (lead + i * beatSec) * 1000));
    }
    seqStart = t0 + 3 * beatSec;
  }
  active.timers.push(setTimeout(() => opts.onCountdown?.(0), (seqStart - c.currentTime) * 1000));

  for (const e of events) {
    const midis = e.pitches.map((d) => degreeToMidi(round.scale, d));
    playNote(out, seqStart + e.startBeat * beatSec, midis, e.durationBeats * beatSec * 0.95, round.timbre, e.vibrato, track);
  }
  const bars = Math.round(round.totalBeats / sig.beats);
  const pattern = drumPattern(round.timeSig, opts.percussion || 'none');
  for (let bar = 0; bar < bars; bar++) {
    for (const [step, kind] of pattern) drum(out, seqStart + (bar * sig.beats + step * 0.5) * beatSec, kind, track);
  }
  if (opts.metronome) {
    for (let b = 0; b < round.totalBeats; b += sig.pulse) click(out, seqStart + b * beatSec, b % sig.beats === 0, track);
  }

  const total = round.totalBeats * beatSec;
  const me = active;
  const frame = () => {
    if (active !== me) return;
    const beat = (c.currentTime - seqStart) / beatSec;
    if (beat >= round.totalBeats) {
      opts.onPlayhead?.(null);
      active = null;
      opts.onEnd?.();
      return;
    }
    opts.onPlayhead?.(beat >= 0 ? beat : null);
    me.raf = requestAnimationFrame(frame);
  };
  me.raf = requestAnimationFrame(frame);
  me.onStop = () => opts.onPlayhead?.(null);
  return { durationMs: (seqStart - t0 + total) * 1000 };
}

export function playTone(freq = 880, dur = 0.12) {
  const c = unlockAudio();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.1, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + dur + 0.02);
}
