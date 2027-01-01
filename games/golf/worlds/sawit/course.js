// Ladang Sawit: fruit trucks on mud roads and a hill of palms that works like a plinko board. Event: a truck without brakes opens a new way.
import { curve, disc, lane, poly, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, PARIT = { y: -0.95, kind: 'water' }, F = 'blong', OFF = `!${F}`;
const papan = { surf: 'wood', rail: false, kind: 'papan' }, licin = { surf: 'wet', kind: 'lereng' };
const lumpur = (x, z, r, o = {}) => disc(x, z, r, o.y || 0, { surf: 'sand', kind: 'lumpur', n: 20, ...o });
// Rectangle with cut corners
const pad = (x0, z0, x1, z1, y = 0, c = 0.8, o = {}) => poly([[x0 + c, z0], [x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c]], y, o);

// Truck body: two thick walls side by side. The front points to +x.
const BODY = { r: 0.45, h: 1.7, e: 0.7, kind: 'badan' };
const truk = (o) => ({ kind: 'truk', walls: [wall([-1.35, -0.3], [1.35, -0.3], BODY), wall([-1.35, 0.3], [1.35, 0.3], BODY)], ...o });
// Closed road: there on z0, back on z1, with a half circle at both ends.
const putaran = (x0, x1, z0, z1, n = 16) => {
  const r = (z1 - z0) / 2, m = z0 + r, arc = (x, a) => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos(a + (Math.PI * i) / n) * r, m + Math.sin(a + (Math.PI * i) / n) * r]);
  return [...arc(x1, -UP), ...arc(x0, UP)];
};

const Z0 = 7.8, Z1 = 13.2, LOOP = putaran(-13, 7.6, Z0, Z1), PERIOD = 11;
const kebun = {
  name: 'Jalan Kebun', par: 3, liquid: PARIT,
  spawn: [0, 0, UP], cup: [7, 19.9],
  floors: [
    pad(-3.4, -2.2, 3, 4.6),
    // Safe: the road. Trucks cross it two times.
    poly([[-3.4, 4.6], [-0.2, 4.6], [-0.2, 16.6], [-5.4, 16.6], [-5.4, 6.4]]),
    poly([[-5.4, 16.6], [0.4, 16.6], [0.4, 22.2], [-3.8, 22.2], [-5.4, 20.6]]),
    lane([0.4, 19.6, 0], [3, 19.6, 0.5], 3.6),
    pad(3, 16.2, 10.4, 23.2, 0.5, 1.3, { surf: 'grass' }),
    // Risky: planks in a straight line to the hole. Trucks cross them too.
    lane([1.5, 4.5, 0], [5.02, 14.3, 0], 1.3, papan), lane([5.02, 14.3, 0], [5.78, 16.4, 0.5], 1.3, papan),
    lumpur(-2.9, 10.5, 1.25), lumpur(-3.1, 19, 1.2)
  ],
  doors: [[1.5, 4.6, 0.72], [5.75, 16.2, 0.74], ...[Z0, Z1].flatMap((z) => [[-0.2, z, 1.1], [-5.4, z, 1.1]])],
  movers: [0, 1, 2].map((i) => truk({ x: 0, z: 0, cat: i, motion: { type: 'path', pts: LOOP, period: PERIOD, phase: i / 3, face: true } })),
  posts: [post(-4.75, 10.5, 0.38, { kind: 'drum' }), post(-0.85, 17.6, 0.38, { kind: 'drum' }), post(4.4, 22, 0.4, { kind: 'drum' })],
  bumps: [{ x: 7, z: 19.9, r: 2.1, h: -0.16 }],
  coins: [[2.4, 7], [3.65, 10.5], [4.95, 14.1], [-0.9, 10.5], [9.5, 22], [5, 12.5, null, 3], [-1, 3.5], [-1, 6.5], [-1, 12], [-1, 15], [0.5, 18.5], [3.5, 19.5], [-5, 6.5], [-5, 7.5], [-4, 6]]
};

// Hill: 6 rows of palms. The rows are staggered, so a ball changes its lane at each row.
const PIN = { h: 1.4, e: 0.62, boost: 1.8, kind: 'sawit' };
const TOP = 2.2, FOOT = 19.2, GT = 22; // slope from z TOP to FOOT, end of the gutters
const pins = [0, 1, 2, 3, 4, 5].flatMap((r) => (r % 2 ? [-3.6, -1.2, 1.2, 3.6] : [-4.8, -2.4, 0, 2.4, 4.8]).map((x) => post(x, TOP + 3 + r * 2.4, 0.32, PIN)));
const plinko = {
  name: 'Bukit Plinko', par: 3, liquid: PARIT, long: 4,
  spawn: [0, 0, UP], cup: [0, 28.6], look: [UP, 0.92],
  floors: [
    pad(-4.6, -2.8, 4.6, TOP, 6, 0.9),
    lane([0, TOP, 6], [0, FOOT, 0.45], 12, licin), lane([0, FOOT, 0.45], [0, GT, 0], 12, { surf: 'wet' }),
    // Green
    rect(-3.6, GT, 3.6, 27.4, 0), rect(-0.95, GT, 0.95, 27.4, 0, { surf: 'wet', kind: 'jalur' }),
    poly([[-6.8, 27.4], [5, 27.4], [5, 31], [4, 32], [-5.8, 32], [-6.8, 31]], 0, { surf: 'grass' }),
    // Skill: a long road with bends beside the hill
    lane([4.6, -0.3, 6], [7.2, -0.3, 5.7], 2.4, licin),
    curve(7.2, 2.3, 2.6, 2.4, -UP, 0, 5.7, 4.9, licin),
    lane([9.8, 2.3, 4.9], [9.8, 5, 4.2], 2.4, licin),
    curve(12.4, 5, 2.6, 2.4, Math.PI, (Math.PI * 2) / 3, 4.2, 3.7, licin),
    curve(9.8, 9.5, 2.6, 2.4, -Math.PI / 3, 0, 3.7, 3.2, licin),
    lane([12.4, 9.5, 3.2], [12.4, 13.5, 2.4], 2.4, licin),
    curve(9.8, 13.5, 2.6, 2.4, 0, Math.PI / 3, 2.4, 1.95, licin),
    curve(12.4, 18, 2.6, 2.4, (Math.PI * 4) / 3, Math.PI, 1.95, 1.5, licin),
    lane([9.8, 18, 1.5], [9.8, 26.6, 0.3], 2.4, licin),
    curve(7.2, 26.6, 2.6, 2.4, 0, UP, 0.3, 0.1, licin),
    lane([7.2, 29.2, 0.1], [4.9, 29.2, 0], 2.4),
    lumpur(2.4, 24.2, 1.05), lumpur(-2.4, 24.2, 1.05)
  ],
  doors: [[5, GT, 0.95]],
  walls: [-3.6, -1.2, 1.2, 4].map((x) => wall([x, 18.3], [x, GT], { kind: 'sekat', h: 0.6, r: 0.13 })),
  posts: pins,
  bumps: [{ x: 0, z: 28.6, r: 2.1, h: -0.16 }],
  // A waiting truck takes the ball, brakes hard, and throws the ball over its cab.
  carries: [{ kind: 'jemput', at: [-4.8, 21], r: 1.02, time: 1.9, linear: true, path: [[-4.8, 0.16, 21], [-4.8, 1.5, 22.2], [-4.8, 1.0, 23.4], [-4.8, 1.0, 24.9]], out: [1.5, 5.4, 4.6] }],
  coins: [[2.4, 20.6], [-2.4, 20.6], [5, 20.4], [9.8, 3.6], [12.4, 11.5], [4.5, 21.5, null, 3], [-3, 3.5], [-3, 7], [-3, 11], [-4, 15], [-5, 18], [-2.5, 28.5], [-6, 28], [-6, 29], [-5, 28]]
};

const TZ = 12.6; // line on which the truck crosses the field
const rem = {
  name: 'Rem Blong', par: 4, liquid: PARIT,
  spawn: [0, 0, UP], cup: [0.4, 25],
  floors: [
    pad(-3, -2.2, 3, 5),
    poly([[-4.6, 5], [4, 5], [6, 7], [6, 13.4], [-8.4, 13.4], [-8.4, 8.4]]),
    // Closed by palms until the truck comes
    lane([0, 13.4, 0], [0, 19.6, 0.5], 3.2),
    // Safe: the old road around the ditch
    lane([-5.3, 13.4, 0], [-7.6, 17.8, 0.2], 2.6), disc(-7.7, 18.5, 1.65, 0.2), lane([-7.7, 19, 0.2], [-6.9, 23.2, 0.5], 2.5),
    rect(-8.1, 22.8, -4.6, 25.8, 0.5),
    pad(-4.6, 19.6, 4.8, 28, 0.5, 1.2, { surf: 'grass' }),
    // Risky: planks on the other side
    lane([5, 13.3, 0], [3.9, 20.1, 0.5], 1.3, papan),
    lumpur(-1.2, 8.9, 1.3)
  ],
  doors: [[6, TZ, 1], [5, 13.4, 0.74], [3.95, 19.6, 0.76]],
  walls: [
    wall([6.12, 11.5], [6.12, 13.3], { brk: 'gerbang', kind: 'gerbang', h: 0.8, r: 0.12 }),
    wall([-6.7, 13.62], [-3.9, 13.62], { when: F, kind: 'muatan', h: 0.8, r: 0.3 })
  ],
  movers: [
    { ...truk({ x: 9, z: 44, y: 5, cat: 3 }), rem: true, a: -UP, motion: [
      { type: 'once', when: F, to: [0, 0, TZ - 44], wait: 0.2, dur: 2.3 }, { type: 'once', when: F, to: [0, -5, 0], wait: 0.2, dur: 2.05 },
      { type: 'once', when: F, to: [-14.3, 0, 0], wait: 2, dur: 1.5 }, { type: 'once', when: F, turn: -UP, wait: 1.85, dur: 0.75 }] },
    { kind: 'motor', x: -0.8, z: 9.2, motion: { type: 'path', period: 7, face: true, pts: Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * Math.PI * 2; return [Math.cos(a) * 4.4, Math.sin(a) * 1.5]; }) }, walls: [wall([-0.4, 0], [0.4, 0], { r: 0.4, h: 1, e: 0.8, kind: 'badan' })] }
  ],
  posts: [
    ...[1.26, 0.42, -0.42, -1.26].map((x, i) => post(x, 13.62, 0.32, { brk: `p${i}`, kind: 'pagar', h: 1.4 })),
    post(3.9, 10.2, 0.5, { kind: 'ban', boost: 7, h: 0.9 }), post(-6.6, 9.4, 0.5, { kind: 'ban', boost: 7, h: 0.9 }), post(-3.4, 26.6, 0.38, { kind: 'drum' }),
    post(2.3, 11.6, 0.42, { when: F, kind: 'tandan' }), post(-0.7, 16.6, 0.42, { when: F, kind: 'tandan' }), post(1.8, 21.8, 0.42, { when: F, kind: 'tandan' })
  ],
  bumps: [{ x: 0.4, z: 25, r: 2.2, h: -0.18 }],
  strikes: [{ t: 2.24, x: 6.1, z: TZ, r: 1.1, power: 5, rd: 0 }, { t: 2.68, x: 0.85, z: 13.5, r: 0.9, power: 5, rd: 0 }, { t: 2.84, x: -0.85, z: 13.5, r: 0.9, power: 5, rd: 0 }],
  coins: [[4.75, 14.9], [4.45, 16.7], [4.15, 18.5], [-8.6, 18.6], [0.9, 17.2], [5, 12, null, 3], [-1.5, 3.5], [-3.5, 7], [-6, 10.5], [-7, 16], [-7, 19.5], [-4.5, 24.5], [3.5, 20], [2, 20], [2.5, 21]],
  event: { round: 3, flag: F, dur: 4, name: 'Truk Rem Blong!', warn: 'Truk di atas bukit mulai mundur maju. Ronde depan remnya blong.', text: 'Truk menabrak pohon! Jalan tengah terbuka, jalan lama tertutup muatan.' }
};

export default { id: 'sawit', holes: [kebun, plinko, rem] };
