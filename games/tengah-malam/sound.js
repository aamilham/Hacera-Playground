// Sound of the vehicle and the road, synthesized with Web Audio: engine, wind, tires, rain, wipers, traffic, hits.
import { KMH, inTunnel } from './engine.js';

let ctx, master, echo, N, brown, level = 0.8, silent = false;
const L = {}, engines = {}, before = new Map(); let lastSeam = 0, lastWipe = 0, rpm = 900;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rand = (k) => (Math.random() * 2 - 1) * k;
// at: firing moments in one engine cycle. rpm: engine speed of the recording. ring: tone of one firing in Hz. max: engine speed at a gear change.
const ENGINE = { mobil: { at: [0, 0.25, 0.5, 0.75], rpm: 3000, ring: 170, max: 3600, idle: 850 }, motor: { at: [0, 0.375], rpm: 6000, ring: 420, max: 6500, idle: 1300 } };

function buffer(seconds, channels, fill) {
  const b = ctx.createBuffer(channels, Math.round(ctx.sampleRate * seconds), ctx.sampleRate); for (let c = 0; c < channels; c++) fill(b.getChannelData(c), ctx.sampleRate); return b;
}
/** A loop of many slightly different engine cycles. The playback rate sets the engine speed. */
function engineLoop({ at, rpm: r, ring }) {
  const cycles = 36, len = 120 / r;
  return buffer(cycles * len, 1, (d, sr) => {
    for (let c = 0; c < cycles; c++) for (const a of at) {
      const from = Math.round((c + a + rand(0.006)) * len * sr), g = 1 + rand(0.14), n = Math.round(len * sr);
      for (let i = 0; i < n; i++) { const t = i / sr, e = Math.exp(-t * ring * 1.1) * Math.min(1, i / 12); d[(((from + i) % d.length) + d.length) % d.length] += g * e * (Math.sin(6.283 * ring * t) + 0.5 * Math.sin(6.283 * ring * 2.3 * t) + rand(0.25)); }
    }
    const top = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0); for (let i = 0; i < d.length; i++) d[i] /= top;
  });
}
/** A sound that never stops: source, filter, and gain. */
function loop(buf, type, f, q = 0.7) {
  const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
  s.connect(b); b.connect(g); g.connect(master); s.start(0, Math.random() * buf.duration); return { s, b, g };
}
function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = 0; master.connect(comp);
  // Echo in the tunnel
  const late = ctx.createDelay(0.5), again = ctx.createGain(), dull = ctx.createBiquadFilter(); echo = ctx.createGain(); echo.gain.value = 0; late.delayTime.value = 0.085; again.gain.value = 0.6; dull.frequency.value = 1500; master.connect(echo); echo.connect(late); late.connect(dull); dull.connect(again); again.connect(late); dull.connect(comp);
  // Two channels with different noise, so the wind is around the player.
  N = buffer(5, 2, (d) => { for (let i = 0; i < d.length; i++) d[i] = rand(1); });
  brown = buffer(7, 2, (d) => { let v = 0, m = 0; for (let i = 0; i < d.length; i++) { v = v * 0.985 + rand(0.12); d[i] = v; m = Math.max(m, Math.abs(v)); } const k = 2000, end = d.length - k; for (let i = 0; i < k; i++) d[end + i] = d[end + i] * (1 - i / k) + d[0] * (i / k); for (let i = 0; i < d.length; i++) d[i] /= m; });
  const drops = buffer(4, 2, (d, sr) => { for (let n = 0; n < 1100; n++) { const from = Math.floor(Math.random() * d.length), f = 900 + Math.random() * 2600, g = Math.random() ** 3; for (let i = 0; i < 260; i++) d[(from + i) % d.length] += g * Math.sin(6.283 * f * i / sr) * Math.exp(-i / 45); } });
  for (const k in ENGINE) { engines[k] = loop(engineLoop(ENGINE[k]), 'lowpass', 400, 0.9); }
  L.wind = loop(brown, 'bandpass', 400, 0.5); L.tires = loop(brown, 'lowpass', 180); L.spray = loop(N, 'bandpass', 3200, 0.4); L.roof = loop(drops, 'lowpass', 3000); L.rain = loop(N, 'highpass', 2600); L.scrape = loop(N, 'bandpass', 1500, 1.2);
}

/** Call from a touch or click handler. Browsers allow sound only after that. */
export function unlock() { try { if (!ctx) build(); before.clear(); pause(false); } catch { ctx = null; /* no Web Audio */ } }
export function pause(p) { if (ctx) (p ? ctx.suspend() : ctx.resume()).catch(() => {}); }
export function volume(v, muted) { level = v; silent = muted; if (ctx) master.gain.setTargetAtTime(silent ? 0 : level * level * 1.5, ctx.currentTime, 0.05); }

const set = (param, v, k = 0.06) => param.setTargetAtTime(v, ctx.currentTime, k);
/** A short noise: a passing vehicle, a wiper, a joint in the road, a hit. */
function puff(buf, { type = 'lowpass', f, to = f, a = 0.01, d, g, pan = 0, late = 0 }) {
  const t = ctx.currentTime + late, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = buf; b.type = type; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + a + d);
  v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(0.0001, t + a + d); p.pan.value = pan; s.connect(b); b.connect(v); v.connect(p); p.connect(master); s.start(t, Math.random() * (buf.duration - 2)); s.stop(t + a + d + 0.05);
}

/** Call for each frame. wipe: phase of the wipers from 0 to 1. */
export function update(g, dt, wipe) {
  if (!ctx || ctx.state !== 'running') return;
  const m = g.me, bike = g.mode === 'motor', E = ENGINE[g.mode], v = m.v, fast = v / 40, t = ctx.currentTime;
  const under = inTunnel(m.s), rain = under ? 0 : g.rain, wet = under ? 0 : g.wet; set(echo.gain, under ? 0.55 : 0, 0.15);
  // Engine
  const want = Math.max(E.idle, (E.max * v) / KMH / (m.gear * g.spec.gear)); rpm += (want - rpm) * (1 - Math.exp(-9 * dt));
  for (const k in engines) if (k !== g.mode) set(engines[k].g.gain, 0);
  const e = engines[g.mode], r = rpm / E.max, gas = m.gas;
  e.s.playbackRate.setTargetAtTime(rpm / E.rpm, t, 0.02);
  set(e.b.frequency, bike ? 500 + r * 900 + gas * 1500 : 170 + r * 260 + gas * 420, 0.1); set(e.g.gain, bike ? 0.1 + r * 0.08 + gas * 0.17 : 0.16 + r * 0.08 + gas * 0.24, 0.1);
  // Wind and tires. On the motorcycle the wind is much louder, and it comes in gusts.
  const gust = 1 + (bike ? 0.28 : 0.1) * (Math.sin(t * 1.7) + Math.sin(t * 4.3 + 1) * 0.6);
  set(L.wind.g.gain, Math.min(1.6, fast * fast * (bike ? 1.25 : 0.26)) * gust, 0.12); set(L.wind.b.frequency, (bike ? 320 : 260) + fast * (bike ? 420 : 200), 0.12);
  set(L.tires.g.gain, Math.min(1, fast) * (bike ? 0.2 : 0.4)); set(L.tires.b.frequency, 110 + fast * 90);
  set(L.spray.g.gain, wet * Math.min(1.2, fast) * (bike ? 0.05 : 0.035)); set(L.roof.g.gain, rain * (bike ? 0.12 : 0.42)); set(L.rain.g.gain, rain * (bike ? 0.05 : 0.018));
  set(L.scrape.g.gain, m.scrape && v > 1 ? 0.12 + Math.min(0.2, fast * 0.15) : 0, 0.03);
  if (!bike && wipe !== lastWipe && (wipe < lastWipe || (wipe >= 0.5 && lastWipe < 0.5))) puff(N, { type: 'bandpass', f: 500, to: 900, a: 0.25, d: 0.4, g: 0.035 }); lastWipe = wipe;
  // Joints in the road, at the same places as in the picture: first the front wheels, then the rear wheels.
  const seam = Math.floor((m.s + 25) / 50);
  if (seam !== lastSeam && v > 3) for (const late of [0, (bike ? 1.4 : 2.7) / v]) puff(brown, { f: 160, to: 60, d: 0.09, g: 0.5, late });
  lastSeam = seam;
  for (const c of g.cars) {
    const gone = m.v - c.v, ahead = c.s - m.s - gone * 0.2 > 0, was = before.get(c.id); before.set(c.id, ahead);
    if (was === undefined || was === ahead || Math.abs(c.s - m.s) > 25 || Math.abs(gone) < 2) continue;
    const near = 1 / (1 + Math.max(0, Math.abs(c.x - m.x) - 2) * 0.35), big = c.l > 6 ? 1.6 : 1;
    puff(brown, { type: 'bandpass', f: 700 / big, to: 260 / big, a: 0.18, d: 0.5 * big, g: clamp(Math.abs(gone) / 25, 0.1, 1) * near * big * (bike ? 0.9 : 0.5), pan: clamp((c.x - m.x) / 4, -0.8, 0.8) });
  }
  for (const h of g.events) { const k = clamp(h.v / 12, 0.15, 1); puff(brown, { f: 420, to: 50, a: 0.004, d: 0.22 + k * 0.2, g: 1.6 * k, pan: h.side * 0.5 }); puff(N, { type: 'bandpass', f: 1800, to: 500, a: 0.002, d: 0.12, g: 0.3 * k, pan: h.side * 0.5 }); }
}
