// Gunung Api: cannons and falling platforms above lava. Event: an eruption moves the way to the hole.
import { curve, disc, lane, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, LAVA = { y: -1.15, kind: 'lava' };

// Cannon: flight path as an arc from the muzzle to the landing point.
const cannon = (at, to, h, o = {}) => {
  const y0 = at[2] || 0, y1 = to[2] || 0, n = 14, dx = to[0] - at[0], dz = to[1] - at[1], l = Math.hypot(dx, dz), v = o.v ?? 3;
  const path = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [at[0] + dx * u, y0 + 0.5 + (y1 - y0 - 0.45) * u + 4 * h * u * (1 - u), at[1] + dz * u]; });
  return { kind: 'meriam', at: [at[0], at[1]], r: 0.62, path: [[at[0], y0, at[1]], ...path], time: 1.5, linear: true, out: [(dx / l) * v, -1.5, (dz / l) * v], ...o };
};

const kawah = {
  name: 'Bibir Kawah', par: 3, liquid: LAVA,
  spawn: [0, 0, UP], cup: [8.9, 17],
  floors: [
    rect(-3, -2, 3, 6, 0),
    curve(4.5, 10, 6, 3.2, Math.PI, UP, 0, 0.8),
    rect(-3.1, 5.9, 0.1, 10, 0),
    rect(4.4, 13.6, 11.4, 19.4, 0.8),
    // Risky ledge to the cannon
    lane([2.9, 2.6, 0], [7, 4.6, 0], 1.3, { rail: false }),
    disc(7.9, 5, 1.35, 0, { rail: false })
  ],
  doors: [[3.05, 2.67, 0.8]],
  posts: [post(-1.5, 7.9, 0.45, { kind: 'basal', h: 1.3 }), post(6.4, 15.2, 0.4, { kind: 'basal', h: 1.1 }), post(10.4, 14.6, 0.35, { kind: 'obor' })],
  bumps: [{ x: 8.9, z: 17, r: 2.1, h: -0.16 }],
  carries: [cannon([8.1, 5.1, 0], [8.5, 14.9, 0.8], 3.2, { v: 2.6 })],
  coins: [[4.3, 3.3], [5.7, 4], [7.1, 4.7], [-0.4, 13.4], [-2.5, 5.5, null, 3], [2, 2], [3, 2.5], [9, 4.5], [8, 4], [8, 5.5]]
};

const tile = (i, z) => rect(-1.05, z, 1.05, z + 1.95, 0, { id: `u${i}`, crumble: 0.8, uses: 2, rail: false, kind: 'ubin' });
const titian = {
  name: 'Titian Runtuh', par: 3, liquid: LAVA,
  spawn: [0, 0, UP], cup: [0.6, 25.4],
  floors: [
    rect(-2.8, -2, 2.8, 4, 0),
    // Risky: falling platforms straight across
    ...[0, 1, 2, 3].map((i) => tile(i, 4.05 + i * 2)),
    // Safe: the long way around
    lane([-1.7, 3.8, 0], [-5.4, 7.2, 0], 2.4), disc(-6, 8, 1.75, 0), lane([-5.6, 8.8, 0], [-1.9, 12.4, 0], 2.4),
    rect(-3.8, 12, 3.8, 17, 0),
    lane([-0.4, 17, 0], [-0.4, 20.6, 0.5], 3.6),
    disc(0, 24, 4.3, 0.5, { n: 32 }),
    lane([3.7, 13.2, 0], [6.6, 14.6, 0], 1.5, { rail: false }), disc(7.4, 14.9, 1.4, 0, { rail: false })
  ],
  doors: [[0, 4, 1.05], [0, 12, 1.1], [3.8, 13.25, 0.9]],
  movers: [{ kind: 'gelinding', x: -2.6, z: 14.6, y: 0, motion: { type: 'slide', to: [5.2, 0, 0], period: 7, hold: 0.25 }, posts: [post(0, 0, 0.5, { kind: 'gelinding', h: 1, e: 0.9 })] }],
  posts: [post(-2.6, 22.2, 0.4, { kind: 'basal', h: 1.2 }), post(2.9, 22.4, 0.35, { kind: 'obor' })],
  bumps: [{ x: 0.6, z: 25.4, r: 2.2, h: -0.2 }],
  carries: [cannon([7.6, 14.95, 0], [2.2, 23.6, 0.5], 2.6, { v: 2.2 })],
  coins: [[0, 5], [0, 7], [0, 9], [6, 14.4], [-6.6, 7.9], [-1.5, 19.5, null, 3], [-2.5, 3.5], [-5, 6], [-5, 8.5], [-2.5, 11], [-0.5, 13.5], [2, 13.5], [0.5, 4], [-1, 3.5], [0, 2.5]]
};

const F = 'letus';
const letusan = {
  name: 'Letusan', par: 4, liquid: LAVA,
  spawn: [0, 0, UP], cup: [0, 25.6],
  floors: [
    rect(-3, -2, 3, 4, 0),
    lane([0, 4, 0], [0, 7.6, 0], 2.8),
    rect(-5.4, 7.4, 5.4, 15, 0),
    // Before the eruption: the stone bridge in the middle
    lane([0, 15, 0], [0, 20.4, 0.6], 2.8, { when: `!${F}`, kind: 'jembatan' }),
    // After the eruption: two arms of cold lava
    lane([-3.9, 14.9, 0], [-3.4, 20.6, 0.6], 2.3, { when: F, kind: 'beku', surf: 'stone' }),
    lane([4.1, 14.9, 0], [3.6, 20.6, 0.6], 1.3, { when: F, kind: 'beku', surf: 'stone', rail: false }),
    rect(-5, 20.2, 5, 27.6, 0.6),
    // Risky cannon next to the start
    lane([-2.9, 1.4, 0], [-6.4, 3.4, 0], 1.25, { rail: false }), disc(-7.2, 3.8, 1.3, 0, { rail: false })
  ],
  doors: [[-3.05, 1.45, 0.8], [0, 15, 1.35], [-3.9, 15, 1.1], [4.1, 15, 0.62], [0, 20.2, 1.4], [-3.42, 20.2, 1.15], [3.62, 20.2, 0.62]],
  walls: [wall([-1.4, 15.15], [1.4, 15.15], { when: F, kind: 'puing', h: 0.8 })],
  posts: [
    post(0, 10.9, 0.65, { kind: 'basal', h: 1.5 }), post(-3.2, 9.4, 0.5, { kind: 'basal', h: 1.3 }),
    post(0.2, 12.6, 0.55, { when: F, kind: 'bom', h: 1 }), post(3.4, 9.2, 0.55, { when: F, kind: 'bom', h: 1 }), post(-1.6, 23, 0.5, { when: F, kind: 'bom', h: 1 }),
    post(-4.4, 26.9, 0.35, { kind: 'obor' }), post(4.4, 26.9, 0.35, { kind: 'obor' })
  ],
  bumps: [{ x: 0, z: 25.4, r: 2.4, h: -0.22 }],
  carries: [cannon([-7.4, 3.85, 0], [-3.6, 12.2, 0], 2.6, { v: 5 })],
  strikes: [
    { t: 0.9, x: 0.2, z: 12.6, r: 2.2, power: 6, rd: 0 }, { t: 1.6, x: 3.4, z: 9.2, r: 2.2, power: 6, rd: 0 }, { t: 2.2, x: -1.6, z: 23, r: 2, power: 5, rd: 0 },
    { t: 1.4, x: -3.6, z: 9.4, r: 2, power: 6, rd: 1 }, { t: 2.4, x: 3.2, z: 22.6, r: 2, power: 5, rd: 1 }, { t: 1.8, x: 0, z: 9, r: 2, power: 6, rd: 2 }
  ],
  coins: [[-4.4, 2.2], [-5.8, 3], [-6.9, 3.7], [4.2, 13.8], [-4.4, 8.4], [-8, 3, null, 3], [1, 3], [1, 6], [1, 8.5], [1, 11], [0.5, 20.5], [0.5, 23], [-5, 14.5], [-5, 13], [-4, 13.5]],
  event: { round: 3, flag: F, dur: 3.6, name: 'Letusan!', warn: 'Gunung mulai bergemuruh. Ronde depan jembatan tengah runtuh.', text: 'Jembatan runtuh! Lava beku membuka dua jalan baru.' }
};

export default { id: 'gunung', holes: [kawah, titian, letusan] };
