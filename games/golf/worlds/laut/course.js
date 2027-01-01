// Laut Dalam: currents push balls, big bubbles lift them. Event: a giant octopus puts its arms on the lanes.
import { curve, disc, lane, poly, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2;

// Big bubble: it rises from a vent, drifts to the landing point, and pops there.
const gelembung = (at, to, h, o = {}) => {
  const y0 = at[2] || 0, y1 = to[2] || 0, n = 16, dx = to[0] - at[0], dz = to[1] - at[1], l = Math.hypot(dx, dz), v = o.v ?? 2.2;
  const path = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, k = u ** 1.5, up = Math.sin(Math.min(1, u * 1.35) * UP); return [at[0] + dx * k, y0 + (y1 - y0) * k + h * up * (1 - Math.max(0, u - 0.72) / 0.28 * 0.9), at[1] + dz * k]; });
  return { kind: 'gelembung', at: [at[0], at[1]], r: 0.66, path, time: 2.7, out: [(dx / l) * v, -1, (dz / l) * v], ...o };
};
// Current along a line. The force points from a to b.
const arus = (a, b, w, k, o = {}) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  return { kind: 'arus', a, b, w, shape: lane(a, b, w).poly, y0: -1, y1: 4, push: [(dx / l) * k, 0, (dz / l) * k], ...o };
};

const dermaga = {
  name: 'Dermaga Karam', par: 3,
  spawn: [0, 0, UP], cup: [2.6, 20.6],
  floors: [
    rect(-3, -2, 3, 5, 0),
    // Safe: the current carries the ball along the left pier, then a ramp goes up.
    lane([-1.7, 4.7, 0], [-5.2, 10, 0], 2.6),
    disc(-5.7, 11.6, 2.3, 0),
    lane([-5, 12.9, 0], [-1.5, 16.9, 1.2], 2.6), lane([-1.5, 16.9, 1.2], [0.4, 19.07, 1.2], 2.6),
    poly([[-0.4, 16.6], [5.4, 16.6], [5.4, 23.4], [-2.2, 23.4], [-2.2, 18.4]], 1.2),
    // Risky: a plank without rails to the bubble
    lane([1.2, 4.8, 0], [2.2, 9.6, 0], 1.3, { rail: false }),
    disc(2.5, 10.8, 1.4, 0, { rail: false })
  ],
  doors: [[1.25, 5, 0.8]],
  posts: [post(-7, 12.7, 0.42, { kind: 'amfora', h: 1 }), post(4.5, 17.7, 0.42, { kind: 'anemon', h: 0.7, boost: 6.5 }), post(-1.3, 22.4, 0.4, { kind: 'amfora', h: 1 })],
  bumps: [{ x: 2.6, z: 20.6, r: 2.1, h: -0.16 }],
  fields: [arus([-2.3, 5.6], [-5, 9.7], 2.6, 3.7)],
  carries: [gelembung([2.6, 11, 0], [1.5, 17.8, 1.2], 2.6, { v: 2.8 })],
  coins: [[1.45, 6], [1.75, 7.4], [2.05, 8.8], [-4.4, 11.6], [-5.5, 9, null, 3], [1.5, 2], [1.5, 3.5], [2.5, 10], [2, 19], [2, 12], [1.5, 10.5], [3, 11]]
};

const pusaran = {
  name: 'Pusaran Karang', par: 3,
  spawn: [0, 0, UP], cup: [-0.8, 25],
  floors: [
    rect(-2.6, -2, 2.6, 3.6, 0),
    lane([0, 3.6, 0], [0, 6, 0], 2.7),
    // The whirlpool turns balls around the ring.
    curve(0, 11, 4.2, 2.7, 0, Math.PI * 2, 0),
    lane([0, 16.2, 0], [0, 20.4, 0.7], 2.6),
    disc(0, 24.2, 4.2, 0.7, { n: 32 }),
    // Risky: the beam to the bubble in the eye of the whirlpool
    lane([0, 7.9, 0], [0, 10, 0], 1.3, { rail: false }),
    disc(0, 11, 1.3, 0, { rail: false })
  ],
  doors: [[0, 8.2, 0.8]],
  posts: [post(2.6, 24.8, 0.42, { kind: 'anemon', h: 0.7, boost: 6.5 }), post(-3, 22.6, 0.42, { kind: 'anemon', h: 0.7, boost: 6.5 }), post(1.9, 26.9, 0.4, { kind: 'amfora', h: 1 })],
  bumps: [{ x: -0.8, z: 25, r: 2.1, h: -0.16 }],
  fields: [
    { kind: 'pusar', shape: { x: 0, z: 11, r: 5.6 }, y0: -1, y1: 4, swirl: 3.2 },
    arus([0, 16.4, 0.04], [0, 20.2, 0.67], 2.6, 4.4, { pulse: { period: 5, duty: 0.6 } })
  ],
  carries: [gelembung([0, 11.1, 0], [0.9, 21.6, 0.7], 3, { every: 5, open: 3 })],
  coins: [[0, 8.6], [0, 9.7], [4.2, 11.4], [-3, 25.4], [0.5, 16.5, 0, 3], [0, 3], [0, 5], [0, 7], [0.5, 23.5], [-0.5, 12], [-1, 10.5], [0, 11]]
};

const F = 'gurita';
// Octopus arm: a chain of round walls. pts are local. The first point is outside the course.
const lengan = (x, z, y, pts, r0, r1, motion, o = {}) => ({
  kind: 'lengan', x, z, y, pts, r0, r1, when: F, motion,
  walls: pts.slice(1).map((p, i) => { const r = r0 + (r1 - r0) * ((i + 1) / (pts.length - 1)); return wall(pts[i], p, { kind: 'lengan', h: 1.3, r, e: 0.8 }); }), ...o
});
const sarang = {
  name: 'Sarang Gurita', par: 4,
  spawn: [0, 0, UP], cup: [0, 24.4],
  floors: [
    rect(-3, -2, 3, 4, 0),
    rect(-5, 4, 5, 14.5, 0),
    // Straight bridge: an arm closes it at the event.
    lane([0, 14.4, 0], [0, 19.4, 0.7], 2.8),
    // Side pier: the current is against the ball until the octopus turns it.
    lane([4.6, 12.4, 0], [7.8, 14.4, 0], 2.8), disc(8.2, 15.1, 2, 0), lane([8.2, 16.1, 0], [5.6, 20.2, 0.7], 2.5), lane([5.6, 20.2, 0.7], [4, 22.72, 0.7], 2.5),
    rect(-4.6, 19.2, 4.6, 27.2, 0.7),
    // Risky ledge to the bubble
    lane([-2.9, 1.4, 0], [-6.6, 3.5, 0], 1.3, { rail: false }), disc(-6.9, 3.8, 0.9, 0, { rail: false }), lane([-6.9, 3.8, 0], [-7.3, 10, 0], 1.3, { rail: false }), disc(-7.4, 11, 1.35, 0, { rail: false })
  ],
  doors: [[-3.05, 1.5, 0.85]],
  movers: [
    lengan(-15, 16.9, -5, [[-7.5, 0.7], [-5, 0.3], [-3.4, 0], [-1.7, -0.15], [0, 0], [1.6, 0.2]], 0.62, 0.34, { type: 'once', when: F, to: [15, 5.2, 0], dur: 1.5, wait: 1 }),
    lengan(6.9, 7.6, -5, [[2.6, 0.2], [0, 0], [-1.8, 0.12], [-3.6, 0], [-5.2, -0.2], [-6.5, -0.1]], 0.62, 0.3, [{ type: 'once', when: F, to: [0, 5, 0], dur: 1.4, wait: 1.5 }, { type: 'swing', amp: 0.42, period: 7 }]),
    lengan(-6.9, 25.2, -5, [[-2.4, 0.2], [0, 0], [-0.4 + 1.8, 0.1], [2.8, 0], [4.1, -0.15]], 0.58, 0.3, [{ type: 'once', when: F, to: [0, 5.7, 0], dur: 1.4, wait: 1.9 }, { type: 'swing', amp: 0.34, period: 6, phase: 0.3 }])
  ],
  walls: [wall([-1.7, 9], [1.5, 9.6], { kind: 'kapal', h: 1 })],
  posts: [post(-2.8, 11.4, 0.42, { kind: 'anemon', h: 0.7, boost: 6.5 }), post(-2.6, 6.2, 0.4, { kind: 'amfora', h: 1 }), post(3.6, 26.2, 0.4, { kind: 'amfora', h: 1 })],
  bumps: [{ x: 0, z: 24.4, r: 2.1, h: -0.16 }],
  fields: [
    arus([0, 14.7, 0.04], [0, 19.1, 0.66], 2.8, 4.2, { when: `!${F}`, pulse: { period: 5, duty: 0.6 } }),
    arus([5.6, 20.2, 0.7], [8.2, 16.1, 0], 2.5, 3.1, { rev: F })
  ],
  carries: [gelembung([-7.5, 11.2, 0], [-2.3, 21, 0.7], 3, { every: 5, open: 3 })],
  coins: [[-4.8, 2.5], [-6.9, 4.2], [-7.1, 6.8], [-7.3, 9.2], [8.8, 15.3], [-6.5, 3, null, 3], [2, 2.5], [2, 6], [2, 9.5], [0, 13.5], [0, 17], [0, 20.5], [-8.5, 10.5], [-8.5, 11.5], [-7.5, 10.5]],
  event: { round: 3, flag: F, dur: 3.8, name: 'Gurita Raksasa!', warn: 'Dua mata menyala di kegelapan. Ronde depan lengan gurita menutup jembatan.', text: 'Lengan gurita menutup jembatan! Arus di dermaga samping berbalik.' }
};

export default { id: 'laut', holes: [dermaga, pusaran, sarang] };
