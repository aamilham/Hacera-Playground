// Pasar Malam: moving food carts and a Ferris wheel in a flooded market street. Event: the power fails.
import { curve, disc, lane, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, AIR = { y: -0.8, kind: 'air' }, F = 'padam', OFF = `!${F}`;
const wet = { surf: 'wet' }, papan = { surf: 'wood', rail: false, kind: 'papan' };

// Food cart: one thick wall, so a ball can never stay inside it.
const BODY = { r: 0.5, h: 1.5, e: 0.85, kind: 'gerobak' };
const gerobak = (x, z, menu, motion, o = {}) => ({ kind: 'gerobak', menu, x, z, motion, walls: [wall([-0.7, 0], [0.7, 0], BODY)], ...o });

// Ferris wheel: one turn in 8 s, 4 cabins. Every 2 s a cabin is at the bottom and takes a ball.
// yaw: direction in which a ball enters. side: 1 or -1, the side on which the cabin goes up. to: direction of the release.
const TURN = 8, CABINS = 4, OPEN = 0.8, Q = 2.6;
const bianglala = (x, z, yaw, side, to, o = {}) => {
  const a1 = 1.95, n = 12, ux = Math.sin(yaw) * side, uz = -Math.cos(yaw) * side;
  return {
    kind: 'bianglala', at: [x, z], r: 0.62, yaw, side, q: Q, turn: TURN, cabins: CABINS, every: TURN / CABINS, open: OPEN, linear: true, time: (TURN * a1) / (Math.PI * 2),
    path: Array.from({ length: n + 1 }, (_, i) => { const a = (a1 * i) / n; return [x + ux * Q * Math.sin(a), Q * (1 - Math.cos(a)), z + uz * Q * Math.sin(a)]; }), out: [Math.cos(to) * 4.2, 0.4, Math.sin(to) * 4.2], ...o
  };
};
// Feet of the wheel frame
const kaki = (x, z, yaw) => [-1, 1].flatMap((i) => [-1, 1].map((j) => post(x + Math.sin(yaw) * i * 1.6 + Math.cos(yaw) * j * 0.72, z - Math.cos(yaw) * i * 1.6 + Math.sin(yaw) * j * 0.72, 0.13, { kind: 'kaki', h: 1.2 })));

const gang = {
  name: 'Gang Gerobak', par: 3, liquid: AIR,
  spawn: [0, 0, UP], cup: [-11, 18],
  floors: [
    rect(-3, -2, 3, 5.6, 0, wet),
    rect(-3.6, 5.6, 3.6, 11.5, 0, wet),
    curve(-2.2, 11.5, 3.6, 3.4, 0, UP, 0, 0, wet),
    lane([-2.2, 15.1, 0], [-6.8, 15.1, 0.6], 3.4, wet),
    rect(-13.4, 12.1, -6.8, 20.8, 0.6, wet),
    // Risky: planks in a straight line from the start to the hole
    lane([-2.9, 4.7, 0], [-7.45, 12.15, 0.6], 1.25, papan)
  ],
  doors: [[-3, 4.85, 0.85], [-7.4, 12.1, 0.8]],
  movers: [gerobak(-2.3, 8.6, 'sate', { type: 'slide', to: [4.6, 0, 0], period: 6, hold: 0.3 })],
  posts: [post(-2.9, 10.8, 0.4, { kind: 'drum' }), post(-8.2, 19.4, 0.42, { kind: 'bakul' }), post(-12.6, 13, 0.4, { kind: 'drum' })],
  bumps: [{ x: -11, z: 18, r: 2.1, h: -0.16 }],
  coins: [[-3.75, 6.1], [-5.15, 8.4], [-6.6, 10.75], [2.9, 10.9], [-6.5, 9.5, null, 3], [0, 3.5], [0, 6], [0, 8.5], [0, 11], [-1.5, 14], [-7, 16.5], [-8, 12.5], [-9.5, 12.5], [-9, 13.5]]
};

const putar = {
  name: 'Naik Bianglala', par: 3, liquid: AIR,
  spawn: [0, 0, UP], cup: [-1, 20.4],
  floors: [
    rect(-3, -2, 3, 5, 0, wet),
    // Risky: the wheel lifts the ball to the upper deck
    rect(-2.2, 5, 2.2, 10.4, 0, { surf: 'wood', kind: 'panggung' }),
    rect(-4.6, 10.4, 4.6, 23.6, 1.3, { surf: 'wood', kind: 'panggung' }),
    // Safe: the street with two carts
    lane([2.9, 2.4, 0], [7, 4.6, 0], 2.6, wet),
    rect(5.6, 4.2, 10.4, 13, 0, wet),
    lane([8, 13, 0], [8, 18.4, 1.3], 3, wet),
    rect(6.3, 18.4, 9.7, 22.4, 1.3, wet),
    lane([6.4, 20.4, 1.3], [4.5, 20.4, 1.3], 2.6, wet)
  ],
  movers: [
    gerobak(6.9, 7.4, 'bakso', { type: 'slide', to: [2.2, 0, 0], period: 5, hold: 0.35 }),
    gerobak(9.1, 10.8, 'martabak', { type: 'slide', to: [-2.2, 0, 0], period: 5, hold: 0.35 })
  ],
  posts: [...kaki(0, 8.4, UP), post(2.6, 17, 0.42, { kind: 'bakul' }), post(-3.7, 17.4, 0.4, { kind: 'drum' })],
  bumps: [{ x: -1, z: 20.4, r: 2.1, h: -0.16 }],
  carries: [bianglala(0, 8.4, UP, 1, UP)],
  coins: [[0, 6.6], [0, 9.8], [-3.6, 11.8], [2.4, 13.6], [9.7, 12.3], [6, 3, null, 3], [0, 3], [0, 4.5], [2, 11.5], [0.5, 13], [-1, 14.5], [-1, 16], [-4, 13], [-4, 14], [-3, 13]]
};

const IN = Math.atan2(3.2, -6.5); // direction of the plank to the wheel
const gelap = {
  name: 'Mati Lampu', par: 4, liquid: AIR,
  spawn: [0, 0, UP], cup: [0, 24.2],
  floors: [
    rect(-3, -2, 3, 4, 0, wet),
    rect(-5.6, 4, 5.6, 12.6, 0, wet),
    lane([-3.7, 12.6, 0], [-3.7, 18.6, 0.6], 2.6, wet),
    lane([3.7, 12.6, 0], [3.7, 18.6, 0.6], 2.6, wet),
    // People put planks over the gap after the power fails
    lane([0, 12.6, 0], [0, 18.6, 0.6], 1.3, { ...papan, when: F }),
    rect(-5.6, 18.6, 5.6, 26.6, 0.6, wet),
    // Risky: the wheel next to the start, then a high plank road
    lane([-2.9, 1.2, 0], [-8.2, 3.8, 0], 1.25, papan), disc(-9.4, 4.4, 1.6, 0, papan),
    lane([-8.3, 7.4, 2.1], [-8.3, 15.8, 0.6], 1.5, papan), disc(-8.3, 16.9, 1.5, 0.6, { surf: 'wood', kind: 'papan' }),
    lane([-7.6, 17.7, 0.6], [-5.5, 20.4, 0.6], 1.4, papan)
  ],
  doors: [[-3, 1.25, 0.85], [0, 12.6, 0.62], [0, 18.6, 0.62], [-8.3, 15.5, 0.75], [-7.4, 18, 0.75], [-5.6, 20.3, 0.9]],
  movers: [
    gerobak(-3.8, 7, 'sate', { type: 'slide', to: [7.6, 0, 0], period: 7, hold: 0.2 }, { when: OFF }),
    gerobak(3.8, 10.2, 'bakso', { type: 'slide', to: [-7.6, 0, 0], period: 7, hold: 0.2 }, { when: OFF }),
    // The electric gate opens when the power fails.
    { kind: 'gerbang', x: -4.94, z: 13, motion: { type: 'once', when: F, turn: UP, dur: 1.6, wait: 1.4 }, walls: [wall([0.05, 0], [2.42, 0], { kind: 'gerbang', h: 1, r: 0.12 })] }
  ],
  walls: [
    wall([-0.7, 12.7], [0.7, 12.7], { when: OFF, kind: 'pagar', h: 0.8 }), wall([-0.7, 18.5], [0.7, 18.5], { when: OFF, kind: 'pagar', h: 0.8 }),
    // Carts stand still in the dark
    wall([3, 13.6], [4.4, 13.6], { ...BODY, when: F, kind: 'gerobak-sate' }), wall([-1.7, 7.4], [-0.5, 8.1], { ...BODY, when: F, kind: 'gerobak-bakso' }), wall([2, 10.4], [3, 9.4], { ...BODY, when: F, kind: 'gerobak-martabak' })
  ],
  posts: [...kaki(-9.4, 4.4, IN), post(-4.8, 25.8, 0.4, { kind: 'drum' }), post(4.8, 25.8, 0.4, { kind: 'bakul' }), post(0, 20.6, 0.4, { kind: 'bakul' })],
  bumps: [{ x: 0, z: 24.2, r: 2.6, h: -0.22 }],
  carries: [bianglala(-9.4, 4.4, IN, 1, UP, { when: OFF })],
  coins: [[-5.1, 2.35], [-8.3, 10.4], [-8.3, 13], [5, 12], [-3.7, 16.6], [-8, 3, null, 3], [2.5, 2.5], [3, 5.5], [3, 8.5], [3, 15], [3, 18], [0, 21.5], [-10.5, 4], [-10.5, 5], [-10, 3]],
  event: { round: 3, flag: F, dur: 3.8, name: 'Mati Lampu!', warn: 'Lampu mulai berkedip. Ronde depan listrik padam.', text: 'Gerobak berhenti dan gerbang kanan terbuka. Ikuti cahaya lampion.' }
};

export default { id: 'pasar', holes: [gang, putar, gelap] };
