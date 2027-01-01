// Hutan Jamur: bouncy mushrooms and leaves that tilt. Event: a huge caterpillar closes the root bridge.
import { disc, lane, poly, post } from '../../kit.js';

const UP = Math.PI / 2, RAWA = { y: -1.6, kind: 'rawa' };

// Round island: a soft rectangle without straight sides.
const pulau = (x, z, rx, rz, y = 0, o = {}) => {
  const n = 36, e = 2 / (o.e || 2.5), q = (v) => Math.sign(v) * Math.abs(v) ** e;
  return poly(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + q(Math.cos(a)) * rx, z + q(Math.sin(a)) * rz]; }), y, { surf: 'grass', ...o });
};
// Bouncy mushroom. It pushes the ball away at a fixed speed.
const pantul = (x, z, r = 0.55, boost = 7) => post(x, z, r, { kind: 'pantul', h: 0.9, boost });
// Launch mushroom: it throws the ball from `at` toward `to`. d: distance of the flight.
const lontar = (at, to, d, up, o = {}) => {
  const dx = to[0] - at[0], dz = to[1] - at[1], l = Math.hypot(dx, dz), dy = o.dy || 0, t = (up + Math.sqrt(up * up - 40 * dy)) / 20, v = d / t;
  return { x: at[0], z: at[1], r: 0.7, up, v: [(dx / l) * v, (dz / l) * v], ...o };
};
const akar = (a, b, w = 1.3, o = {}) => lane(a, b, w, { rail: false, kind: 'akar', surf: 'wood', ...o });
const tudung = (x, z, r, y = 0, o = {}) => disc(x, z, r, y, { rail: false, kind: 'tudung', surf: 'wood', n: 28, ...o });
const daun = (x, z, r, y, o = {}) => disc(x, z, r, y, { rail: false, kind: 'daun', surf: 'wet', n: 32, tilt: { max: 0.1, k: 0.075 }, ...o });

const lompat = {
  name: 'Lompatan Pertama', par: 3, liquid: RAWA,
  spawn: [0, 0, UP], cup: [-0.4, 20.8],
  floors: [
    pulau(0, 1.5, 3.2, 3.8),
    lane([-1.2, 4.5, 0], [-4, 8.4, 0], 2.7),
    pulau(-5, 10.4, 3.1, 2.8),
    lane([-4.3, 12.4, 0], [-1.8, 16.8, 0.8], 2.7),
    pulau(0, 20, 4.4, 4.1, 0.8),
    // Risky: root to the launch mushroom, then a jump to the flat cap
    akar([2.4, 3, 0], [4.7, 4.9, 0]), tudung(5.3, 5.5, 1.35),
    tudung(3.9, 12.1, 1.7, 0.1), akar([3.6, 13.4, 0.1], [2.1, 17.4, 0.8], 1.4)
  ],
  doors: [[2.75, 3.3, 0.8], [2.3, 16.6, 1.1]],
  posts: [pantul(-6.9, 11.2), pantul(-4.6, 10.6, 0.5), pantul(2.4, 21.4, 0.5), pantul(-2.9, 21.8, 0.5)],
  bumps: [{ x: -0.4, z: 20.8, r: 2.1, h: -0.16 }],
  pads: [lontar([5.4, 5.6], [3.9, 12.1], 6.4, 8.5, { dy: 0.1 })],
  coins: [[3.4, 3.8], [4.4, 11.3], [3.1, 14.7], [-6.4, 9.2], [4, 5, null, 3], [-2, 3], [-3, 6], [-3, 8.5], [-3, 11], [-2.5, 14], [-1, 16.5], [2.5, 16.5], [1, 16.5], [1.5, 17.5]]
};

const goyah = {
  name: 'Daun Goyah', par: 3, liquid: RAWA,
  spawn: [0, 0, UP], cup: [0.4, 22.7],
  floors: [
    pulau(0, 1.2, 3.2, 3.5, 0.8),
    // Safe: over the right bank, past the snail
    lane([-1.6, 3.6, 0.8], [-4.6, 7, 0.4], 2.6),
    pulau(-5.8, 9.4, 2.8, 3.2, 0.4),
    lane([-5.8, 12, 0.4], [-5, 15.6, 0], 2.6),
    pulau(-4.6, 17.2, 2.9, 2.6),
    pulau(0, 21.35, 4.4, 4),
    // Risky: three leaves straight across the pond
    daun(1.1, 6.85, 2.05, 0.62), daun(1.8, 11.05, 2.05, 0.36), daun(1.2, 15.25, 2.05, 0.1)
  ],
  doors: [[0.75, 4.75, 1.1], [1.1, 17.4, 1.25]],
  movers: [{ kind: 'siput', x: -7.4, z: 9.6, y: 0.4, motion: { type: 'slide', to: [3.2, 0, 0], period: 8, hold: 0.2 }, posts: [post(0, 0, 0.62, { kind: 'siput', h: 1.1, e: 0.8 })] }],
  posts: [pantul(-6.6, 18.4, 0.55), pantul(-2.7, 23, 0.5), pantul(3.1, 22.2, 0.5)],
  links: [[[1, 4.4], [1.1, 5.6]], [[1.2, 8.4], [1.7, 9.6]], [[1.7, 12.6], [1.3, 13.8]], [[1.2, 16.8], [1, 18]]],
  bumps: [{ x: 0.4, z: 22.7, r: 2.1, h: -0.16 }],
  coins: [[1.7, 7.2], [2.3, 11.4], [0.8, 15.8], [-7.2, 17], [1, 8.5, null, 3], [-2.5, 3.5], [-5, 6.5], [-5, 9.5], [-5, 12.5], [-3, 16], [-1, 19], [-0.5, 6], [0, 4.5], [-2, 5.5]]
};

// The caterpillar crawls in pulses. Segment i starts i steps behind the head.
const F = 'ulat', RUAS = 9, JARAK = 1.12;
const jalan = [[-2.1, 0, 13.55], [-0.9, 0, 12.35], [0.9, 0, 11.75], [3, 0, 11.95], [5.4, 0, 12.6], [7.6, 0.15, 13.3], [10, 0.55, 13.9], [12.6, 0.8, 13.6], [15.4, 0.8, 12.6], [18.4, 0.8, 11.8], [23, 0.8, 11]];
const at = (d) => {
  for (let i = 0; ; i++) {
    const a = jalan[i], b = jalan[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (d <= l || i === jalan.length - 2) return a.map((v, k) => v + (b[k] - v) * (d / l));
    d -= l;
  }
};
const LANGKAH = 5, MAJU = 9.4;
const ulat = Array.from({ length: RUAS + 1 }, (_, i) => {
  const p = Array.from({ length: LANGKAH + 1 }, (_, j) => at(i * JARAK + (i ? 0.1 : 0) + MAJU * (1 - j / LANGKAH)));
  return {
    kind: 'ulat', seg: i, x: p[0][0], y: p[0][1], z: p[0][2],
    motion: p.slice(1).map((q, j) => ({ type: 'once', when: F, to: q.map((v, k) => v - p[j][k]), dur: 0.62, wait: 0.15 + j * 0.62 + (RUAS - i) * 0.03 })),
    posts: [post(0, 0, i ? 0.72 : 0.85, { kind: 'ulat', h: 1.4, e: 0.6 })]
  };
});
const raksasa = {
  name: 'Ulat Raksasa', par: 4, liquid: RAWA,
  spawn: [0, 0, UP], cup: [0, 25],
  floors: [
    pulau(0, 1.4, 3.2, 3.7),
    lane([0, 4.6, 0], [0, 7.2, 0], 2.8),
    pulau(0, 10.2, 5.4, 4.3),
    // Before the event: the root bridge
    lane([0, 14, 0], [0, 20.4, 0.6], 2.8),
    pulau(0, 24.2, 4.8, 4.5, 0.6),
    // After the event: two leaves and a mushroom
    lane([-4, 11.7, 0], [-6.2, 15.4, 0.3], 2.4, { when: F, kind: 'daunjalan', surf: 'wood' }),
    disc(-6.6, 16.6, 1.9, 0.3, { when: F, kind: 'tudung', surf: 'wood', n: 28 }),
    lane([-6, 17.8, 0.3], [-3.2, 22, 0.6], 2.4, { when: F, kind: 'daunjalan', surf: 'wood' }),
    // Risky: root around the glade to the launch mushroom
    akar([2.6, 2.6, 0], [6.4, 5.2, 0]), akar([6.1, 4.7, 0], [7.4, 8.6, 0]), tudung(7.5, 9.5, 1.35)
  ],
  doors: [[2.95, 2.85, 0.85], [-4.4, 12.4, 1.35], [-3.7, 21.3, 1.4]],
  movers: ulat,
  posts: [pantul(-2.6, 9.6, 0.55), pantul(2.7, 8.9, 0.55), pantul(3.2, 25, 0.5), pantul(-3, 26, 0.5)],
  bumps: [{ x: 0, z: 25, r: 2.1, h: -0.18 }],
  pads: [lontar([7.5, 9.7], [2.6, 20.9], 12.4, 12.5, { dy: 0.6 })],
  coins: [[4, 3.6], [5.6, 4.6], [6.8, 6.8], [-4, 7.8], [-3.9, 24.4], [-5, 12, 0, 3], [2, 2], [3, 2.5], [7.5, 8], [2, 22], [1, 23], [-4.5, 13, 0], [-4, 11.5], [-3.5, 12.5]],
  event: { round: 3, flag: F, dur: 3.9, name: 'Ulat Raksasa Lewat!', warn: 'Ulat raksasa mulai bangun. Ronde depan jembatan akar tertutup.', text: 'Badan ulat menutup jembatan! Dua daun turun jadi jalan baru.' }
};

export default { id: 'jamur', holes: [lompat, goyah, raksasa] };
