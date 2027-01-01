// Kutub Beku: fast ice, slow snow, and ice plates that break. Event: an avalanche closes one route and opens another.
import { curve, disc, lane, poly, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, SEA = { y: -1.7, kind: 'air-es' };
const ES = { surf: 'ice', railE: 0.92 }, SALJU = { surf: 'snow' }, TIPIS = { surf: 'ice', rail: false };

const danau = {
  name: 'Danau Licin', par: 3, liquid: SEA,
  spawn: [0, 0, UP], cup: [-7.2, 20.8],
  floors: [
    rect(-3, -2, 3, 4, 0, SALJU),
    lane([0.6, 4, 0], [0.6, 7, 0], 3, SALJU),
    // Snow island on the lake: a brake before the exit
    disc(-1.9, 13, 1.25, 0.012, SALJU),
    rect(-4.4, 7, 4.6, 14.6, 0, ES),
    lane([-3.1, 14.5, 0], [-5.6, 18.4, 0.35], 2.6, SALJU),
    disc(-7, 20.4, 3.5, 0.35, { n: 30, ...SALJU }),
    // Risky: ice bridge without rails
    lane([-2.9, 2.2, 0], [-7.2, 7.4, 0], 1.45, TIPIS),
    disc(-7.7, 8.2, 1.35, 0, { rail: false, ...SALJU }),
    lane([-7.8, 9.2, 0], [-7.5, 17.4, 0.35], 1.4, TIPIS)
  ],
  doors: [[-3.02, 2.35, 0.95], [-7.5, 16.95, 0.85]],
  movers: [{ kind: 'pinguin', x: -2.9, z: 9.6, motion: { type: 'slide', to: [5.9, 0, 0], period: 7, hold: 0.2 }, posts: [post(0, 0, 0.45, { kind: 'pinguin', h: 0.9, e: 0.95 })] }],
  posts: [post(3.2, 12.9, 0.5, { kind: 'bongkah', h: 1 }), post(-8.9, 22.2, 0.3, { kind: 'lentera', h: 1.4 })],
  bumps: [{ x: -7.2, z: 20.8, r: 2.1, h: -0.16 }],
  coins: [[-4.3, 3.9], [-5.8, 5.7], [-7.75, 11.6], [-7.6, 14.6], [3.5, 8.2], [-9, 8, null, 3], [-0.5, 3.5], [-0.5, 6.5], [-3, 9.5], [-4, 12], [-4, 14.5], [-6, 17.5], [-8.5, 9], [-8, 7.5], [-7.5, 8.5]]
};

// Hexagon plates. They touch, so a ball rolls over the seams.
const HR = 1.32, HW = HR * Math.sqrt(3);
const plate = (i, x, z) => poly(Array.from({ length: 6 }, (_, j) => [x + Math.cos(j * Math.PI / 3 + Math.PI / 6) * HR, z + Math.sin(j * Math.PI / 3 + Math.PI / 6) * HR]), 0,
  { id: `es${i}`, crumble: 0.9, uses: 2, rail: false, surf: 'ice', kind: 'lempeng', at: [x, z] });
const HZ = 4.9;
const plates = [[-0.5, 0], [0.5, 0], [-1, 1], [0, 1], [1, 1], [-0.5, 2], [0.5, 2], [0, 3], [-0.5, 4], [0.5, 4]].map(([c, r], i) => plate(i, c * HW, HZ + r * HR * 1.5));
const gua = {
  name: 'Gua Kristal', par: 3, liquid: SEA,
  spawn: [0, 0, UP], cup: [-0.4, 26.2],
  floors: [
    rect(-3, -2, 3, 4.3, 0, SALJU),
    ...plates,
    // Safe: the snow path along the cave wall
    curve(1.6, 9.2, 5.6, 2.5, -1.22, 1.22, 0, 0, SALJU),
    rect(-4, 13.9, 4, 18, 0, SALJU),
    // Ice slope: a slow ball slides back to the snow
    lane([0.9, 18, 0], [0.9, 22, 0.55], 2.7, ES),
    disc(0, 25.4, 4, 0.55, { n: 32, ...SALJU }),
    // Risky: thin ice along the crystals
    lane([-3.9, 16, 0], [-6.6, 18.4, 0], 1.4, TIPIS), disc(-7, 19.1, 1.2, 0, { rail: false, ...SALJU }),
    lane([-6.8, 19.8, 0], [-3.2, 24, 0.55], 1.35, TIPIS)
  ],
  doors: [[0, 4.3, 2.2], [0, 13.9, 2.2], [-4.02, 16.1, 0.95], [-3.5, 23.6, 0.95]],
  posts: [post(-1.7, 16.2, 0.45, { kind: 'kristal', h: 1.2 }), post(2.4, 24, 0.4, { kind: 'kristal', h: 1.1 }), post(-2.3, 3.4, 0.3, { kind: 'lentera', h: 1.4 })],
  bumps: [{ x: -0.4, z: 26.2, r: 2.1, h: -0.16 }],
  coins: [[0, 6.9], [-1.1, 8.9], [0, 10.8], [-5.3, 17.2], [-5.2, 21.7], [-6.5, 17.5, null, 3], [0.5, 3.5], [0, 15], [0, 17], [0, 19], [0, 21], [-0.5, 23], [-8, 18.5], [-8, 19.5], [-7, 18.5]]
};

const F = 'longsor';
const longsor = {
  name: 'Longsor', par: 4, liquid: SEA,
  spawn: [0, 0, UP], cup: [-0.8, 25.6],
  floors: [
    rect(-3, -2, 3, 4, 0, SALJU),
    lane([0, 4, 0], [0, 6.6, 0], 3, SALJU),
    // After the avalanche: heavy snow on the lake
    disc(-3.2, 8.6, 1.35, 0.03, { when: F, kind: 'timbunan', surf: 'snow' }),
    disc(1.4, 11.4, 1.5, 0.03, { when: F, kind: 'timbunan', surf: 'snow' }),
    rect(-5, 6.6, 5, 13.6, 0, ES),
    // Snow valley. The avalanche closes its lower end.
    lane([3.2, 13.5, 0], [3.2, 20.5, 0.3], 2.8, SALJU),
    // The avalanche breaks this ice channel open.
    lane([-1.7, 13.5, 0], [-1.7, 20.5, 0.3], 2.7, { when: F, kind: 'celah', ...ES }),
    rect(-5, 20.2, 5, 27.6, 0.3, SALJU),
    // Risky: thin ice on the right side
    lane([-2.9, 1.3, 0], [-7.2, 4.4, 0], 1.4, TIPIS), disc(-7.7, 5.1, 1.25, 0, { rail: false, ...SALJU }),
    rect(-8.4, 6.2, -7, 8.8, 0, { ...TIPIS, id: 'k0', crumble: 0.9, uses: 2, kind: 'lempeng', at: [-7.7, 7.5] }),
    rect(-8.4, 8.8, -7, 11.4, 0, { ...TIPIS, id: 'k1', crumble: 0.9, uses: 2, kind: 'lempeng', at: [-7.7, 10.1] }),
    disc(-7.7, 12.4, 1.3, 0, { rail: false, ...SALJU }),
    lane([-7.5, 13.3, 0], [-4.4, 21, 0.3], 1.4, TIPIS)
  ],
  doors: [[-3.02, 1.45, 0.95], [-1.7, 13.6, 1.3], [-1.7, 20.2, 1.32], [-4.98, 20.6, 1.1]],
  movers: [
    // Front of the avalanche. It rolls down the snow valley and stops at the lower end.
    { kind: 'muka-longsor', x: 3.2, z: 46, y: 0.35, motion: { type: 'once', when: F, to: [0, -0.35, -31.6], dur: 2.6, wait: 0.7 }, walls: [wall([-0.95, 0], [0.95, 0], { kind: 'muka-longsor', h: 1.2, r: 0.5, e: 0.4 })] }
  ],
  walls: [wall([-2.9, 13.72], [-0.5, 13.72], { when: `!${F}`, kind: 'bendung', h: 0.9, r: 0.18 }), wall([-2.9, 20.08], [-0.5, 20.08], { when: `!${F}`, kind: 'bendung', h: 0.9, r: 0.18 })],
  posts: [
    post(2.2, 9, 0.5, { kind: 'bongkah', h: 1 }), post(-3.6, 11.6, 0.5, { kind: 'bongkah', h: 1.1 }),
    post(2.4, 23.4, 0.5, { when: F, kind: 'bola-salju', h: 1 }), post(-3.6, 22.6, 0.45, { when: F, kind: 'bola-salju', h: 0.9 }),
    post(4.2, 26.8, 0.3, { kind: 'lentera', h: 1.4 }), post(-4.2, 26.8, 0.3, { kind: 'lentera', h: 1.4 })
  ],
  bumps: [{ x: -0.8, z: 25.6, r: 2.1, h: -0.16 }],
  strikes: [
    { t: 1.6, x: 2.4, z: 23.4, r: 2.2, power: 6, rd: 0 }, { t: 1.9, x: -3.6, z: 22.6, r: 2, power: 6, rd: 0 }, { t: 2.4, x: -3.2, z: 8.6, r: 2.2, power: 6, rd: 0 }, { t: 2.8, x: 1.4, z: 11.4, r: 2.2, power: 6, rd: 0 },
    { t: 1.6, x: 0.4, z: 9.4, r: 2, power: 6, rd: 1 }, { t: 2.2, x: 1.8, z: 24.6, r: 2, power: 5, rd: 1 }
  ],
  coins: [[-5.1, 2.9], [-7.7, 7.5], [-7.7, 10.1], [-6, 17.1], [4.2, 7.6], [-7.5, 4, null, 3], [1, 3.5], [1, 7], [2.5, 10.5], [2.5, 14], [2.5, 17.5], [1.5, 21], [-8.5, 4.5], [-8.5, 5.5], [-7.5, 5.5]],
  event: { round: 3, flag: F, dur: 3.8, name: 'Longsor!', warn: 'Salju di puncak mulai retak. Ronde depan lembah kiri tertutup.', text: 'Salju menutup lembah kiri. Celah es baru terbuka di tengah!' }
};

export default { id: 'kutub', holes: [danau, gua, longsor] };
