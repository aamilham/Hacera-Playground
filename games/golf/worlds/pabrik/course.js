// Pabrik Robot: conveyor belts, pistons, and magnet cranes. Event: an overload turns every machine around.
import { disc, lane, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, F = 'overload', AIR = { y: -1.4, kind: 'air' };
const pelat = {}, papan = { rail: false, kind: 'papan' };

// Conveyor belt from a to b. It moves balls along its length, or sideways with side: 1 or -1. Returns [floor, field].
const ban = (a, b, w, v, o = {}) => {
  const { side = 0, rev, ...rest } = o, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, d = side ? [-uz * side, ux * side] : [ux, uz];
  const f = lane(a, b, w, { surf: 'metal', kind: 'ban', dir: d, speed: v, rev, ...rest });
  return [f, { kind: 'ban', shape: f.poly, belt: [d[0] * v, d[1] * v], rev }];
};

// Piston. (x, z) is the center of its head when it is in, dir points out of the housing, out is the length of the stroke.
const RAM = 0.55;
const piston = (x, z, dir, out, motion = {}, o = {}) => ({
  kind: 'piston', x, z, dir, out, motion: { type: 'slide', to: [Math.cos(dir) * out, 0, Math.sin(dir) * out], period: 5, hold: 0.4, ...motion },
  walls: [wall([0, 0], [-Math.cos(dir) * (out + 0.5), -Math.sin(dir) * (out + 0.5)], { kind: 'piston', r: RAM, h: 1.15, e: 0.9 })], ...o
});
// Mouth of the housing in the rail: a short wall on the edge.
const mulut = (x, z, dir) => { const nx = Math.cos(dir), nz = Math.sin(dir), c = [x - nx * 0.12, z - nz * 0.12]; return wall([c[0] - nz * 0.78, c[1] + nx * 0.78], [c[0] + nz * 0.78, c[1] - nx * 0.78], { kind: 'mulut', r: 0.12, h: 1.2 }); };

// Magnet crane: up from the pad, along the rail, and down to the landing point.
const derek = (at, to, h, o = {}) => {
  const y0 = at[2] || 0, y1 = to[2] || 0, dx = to[0] - at[0], dz = to[1] - at[1], l = Math.hypot(dx, dz), v = o.v ?? 2, top = Math.max(y0, y1) + h, n = 10, path = [[at[0], y0, at[1]]];
  for (let i = 0; i <= n; i++) { const u = i / n, k = u * u * (3 - 2 * u); path.push([at[0] + dx * (0.03 + 0.94 * k), i === 0 ? y0 + h * 0.86 : i === n ? y1 + h * 0.8 : top, at[1] + dz * (0.03 + 0.94 * k)]); }
  path.push([to[0], y1 + 0.7, to[1]]);
  return { kind: 'derek', at: [at[0], at[1]], r: 0.75, path, time: 3.2, every: 5, open: 3.4, out: [(dx / l) * v, -1, (dz / l) * v], ...o };
};

const [banA, arusA] = ban([0, 4.4, 0], [0, 11.6, 0], 2.8, 4.2), [banB, arusB] = ban([-3.4, 14.4, 0], [-7.2, 14.4, 0.6], 2.8, 3.4), [banC, arusC] = ban([-4.9, 5.45, 0], [-6.25, 6.96, 0], 1.45, 2.6, { side: 1, rail: false });
const jalur = {
  name: 'Ban Berjalan', par: 3, liquid: AIR,
  spawn: [0, 0, UP], cup: [-9.9, 16.2],
  floors: [
    rect(-3, -2, 3, 4.4, 0, pelat),
    banA, rect(-3.4, 11.6, 4, 16.6, 0, pelat), banB,
    rect(-12.8, 9.6, -7.2, 19, 0.6, pelat),
    // Risky: a beam to the hole. Its short belt runs into the pit.
    lane([-2.8, 3.1, 0], [-4.9, 5.45, 0], 1.45, papan), banC, lane([-6.25, 6.96, 0], [-8.6, 9.6, 0.6], 1.45, papan)
  ],
  doors: [[-3, 3.35, 0.95], [-8.55, 9.55, 0.85]],
  posts: [post(1.6, 14, 0.42, { kind: 'silinder', h: 1.1 }), post(-11.9, 10.8, 0.4, { kind: 'lampu' }), post(-8.4, 18, 0.4, { kind: 'silinder', h: 1.1 })],
  bumps: [{ x: -9.9, z: 16.2, r: 2.1, h: -0.16 }],
  fields: [arusA, arusB, arusC],
  coins: [[-4.1, 4.55], [-5.55, 6.2], [-7.4, 8.25], [3.2, 15.8], [-9, 9, null, 3], [-1, 3], [-1, 6], [-1, 8.5], [-1, 11], [-4, 14.5], [-6.5, 15], [-9.5, 10], [-11, 10], [-10.5, 11]]
};

const mesinTekan = {
  name: 'Barisan Piston', par: 3, liquid: AIR,
  spawn: [0, 0, UP], cup: [-1, 24.8], look: [UP, 0.5],
  floors: [
    rect(-3, -2, 3, 4, 0, pelat),
    rect(-2.9, 4, 2.9, 14, 0, pelat),
    rect(-4.6, 14, 4.6, 17.4, 0, pelat),
    ban([2.8, 17.4, 0], [2.8, 21, 0.8], 2.6, 3.2)[0],
    rect(-4.9, 21, 4.9, 27.6, 0.8, pelat),
    lane([-2.7, 4.3, 0], [-4.7, 6.5, 0], 1.5, { kind: 'papan' }), disc(-5.6, 7.4, 1.55, 0, papan)
  ],
  doors: [[-2.95, 4.55, 0.95], [2.9, 7.6, 0.75], [-2.9, 10.1, 0.75], [2.9, 12.6, 0.75]],
  movers: [
    piston(3.57, 7.6, Math.PI, 3.4), piston(-3.57, 10.1, 0, 3.4, { phase: 0.5 }), piston(3.57, 12.6, Math.PI, 3.4, { phase: 0.1 })
  ],
  walls: [mulut(2.9, 7.6, Math.PI), mulut(-2.9, 10.1, 0), mulut(2.9, 12.6, Math.PI)],
  posts: [post(-1.4, 15.7, 0.42, { kind: 'silinder', h: 1.1 }), post(-4.1, 26.8, 0.4, { kind: 'lampu' }), post(4.1, 26.8, 0.4, { kind: 'lampu' })],
  bumps: [{ x: -1, z: 24.8, r: 2.6, h: -0.2 }],
  fields: [ban([2.8, 17.4, 0], [2.8, 21, 0.8], 2.6, 3.2)[1]],
  carries: [derek([-5.6, 7.4, 0], [-2.2, 22.6, 0.8], 3.6, { v: 2 })],
  coins: [[-3.6, 5.3], [-4.4, 6.2], [-6.4, 8], [-2.2, 12.8], [4, 14.7], [-2, 14, null, 3], [-1.5, 2], [-2.5, 3], [-7, 7], [-6, 6], [-6, 7]]
};

const [kiri1, aKiri1] = ban([3.05, 3.6, 0], [3.05, 11.4, 0], 2.6, 5.1, { rev: F }), [kanan1, aKanan1] = ban([-3.05, 11.4, 0], [-3.05, 3.6, 0], 2.6, 5.1, { rev: F });
const [kiri2, aKiri2] = ban([3.05, 15.2, 0], [3.05, 20.2, 0.7], 2.6, 3.6, { rev: F }), [kanan2, aKanan2] = ban([-3.05, 20.2, 0.7], [-3.05, 15.2, 0], 2.6, 3.6, { rev: F });
const terbalik = {
  name: 'Mesin Terbalik', par: 4, liquid: AIR,
  spawn: [0, 0, UP], cup: [-0.6, 24],
  floors: [
    rect(-4.6, -2, 4.6, 3.6, 0, pelat),
    // Before the overload the left belts run to the hole and the right belts run back. After it they change.
    kiri1, kanan1,
    rect(-5.2, 11.4, 5.2, 15.2, 0, pelat),
    kiri2, kanan2,
    rect(-4.8, 20.2, 4.8, 27, 0.7, pelat),
    // Risky: the crane between the belts
    lane([0, 3.5, 0], [0, 6.8, 0], 1.3, papan), disc(0, 7.8, 1.35, 0, papan)
  ],
  doors: [[0, 3.6, 0.66], [0, 15.2, 0.75]],
  movers: [piston(0, 15.87, -UP, 2.5, { period: 6, hold: 0.4 }, { rev: F })],
  walls: [mulut(0, 15.2, -UP)],
  posts: [post(-4.1, 26.3, 0.4, { kind: 'lampu' }), post(4.1, 26.3, 0.4, { kind: 'lampu' })],
  bumps: [{ x: -0.6, z: 24, r: 2.6, h: -0.22 }],
  fields: [aKiri1, aKanan1, aKiri2, aKanan2],
  carries: [derek([0, 7.8, 0], [3.7, 22, 0.7], 3.6, { when: `!${F}`, v: 1.8 })],
  strikes: [
    { t: 1.5, x: 4, z: 13.2, r: 2, power: 5, rd: 0 }, { t: 2.3, x: -4, z: 13.6, r: 2, power: 5, rd: 0 },
    { t: 1.6, x: 0, z: 13.2, r: 2, power: 5, rd: 1 }
  ],
  coins: [[0, 4.7], [0, 6], [0, 8.7], [4.5, 12.2], [-4.5, 14.5], [-4.5, 12, null, 3], [0, 2.5], [0, 7.5], [3, 23], [1.5, 23.5], [-1, 8.5], [-2.5, 8], [-2.5, 9]],
  event: { round: 3, flag: F, dur: 3.6, name: 'Mesin Kelebihan Beban!', warn: 'Jarum tekanan masuk ke merah. Ronde depan semua mesin berputar terbalik.', text: 'Semua ban berbalik arah! Sekarang jalur kanan menuju lubang.' }
};

export default { id: 'pabrik', holes: [jalur, mesinTekan, terbalik] };
