// Makam Pasir: rotating rooms and deep sand in a dark tomb. Event: the whole tomb turns, old doors close and hidden ways open.
import { disc, lane, poly, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, PASIR = { y: -1.05, kind: 'pasir' }, F = 'putar', OFF = `!${F}`, rad = (d) => (d * Math.PI) / 180;
const tepi = { rail: false, kind: 'tepi' }; // ledge without rails

// Deep sand: a flat patch on top of the stone floor.
const sand = (x, z, rx, rz = rx, y = 0, o = {}) => poly(Array.from({ length: 24 }, (_, i) => [x + Math.cos(i * rad(15)) * rx, z + Math.sin(i * rad(15)) * rz]), y + 0.012, { surf: 'sand', rail: false, kind: 'pasir', patch: [x, z, rx, rz], ...o });

// Ring wall of a room from angle a0 to a1, as short straight walls.
const W = { kind: 'cincin', h: 0.62, r: 0.2 };
const arc = (r, a0, a1, cx = 0, cz = 0, o = {}) => {
  const n = Math.max(1, Math.round((Math.abs(a1 - a0) * r) / 0.95)), p = (i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; };
  return Array.from({ length: n }, (_, i) => wall(p(i), p(i + 1), { ...W, ...o }));
};
// Round room: ring wall with a door of about 2.3 units at each angle (degrees, ascending).
const ruang = (r, doors) => {
  const q = r - 0.2, half = Math.asin(1.36 / q);
  return doors.flatMap((d, i) => arc(q, rad(d) + half, rad(doors[(i + 1) % doors.length] + (i + 1 === doors.length ? 360 : 0)) - half));
};
// The floor of the room lies on a fixed stone disc, so there is never a gap.
const lantai = (r, y = 0.03) => disc(0, 0, r - 0.02, y, { kind: 'putar', n: 48, rail: false });

// Room with one bent corridor between two doors: south and east. The rest is solid stone with a flat top,
// so a ball that jumps on it can roll down again.
const siku = (r) => {
  const q = r - 0.2, inside = (R) => { let a = Math.PI, b; const at = (t) => [r + Math.cos(t) * R, -r + Math.sin(t) * R]; while (Math.hypot(...at(a)) > q) a -= 0.005; b = 1.5 * Math.PI - a; return [a, b, at]; };
  const [a0, a1, A] = inside(r + 1.4), [b0, b1, B] = inside(r - 1.4), ang = (p) => Math.atan2(p[1], p[0]);
  // Pieces between a corridor wall (from t0 to t1) and the ring (from g0 to g1)
  const solid = (at, t0, t1, g0, g1, n) => Array.from({ length: n }, (_, i) => {
    const [u, v] = [i / n, (i + 1) / n], ring = (k) => [Math.cos(g0 + (g1 - g0) * k) * q, Math.sin(g0 + (g1 - g0) * k) * q], pts = [at(t0 + (t1 - t0) * u), at(t0 + (t1 - t0) * v), ring(v), ring(u)];
    const area = pts.reduce((m, p, k) => { const o = pts[(k + 1) % 4]; return m + p[0] * o[1] - o[0] * p[1]; }, 0);
    return poly(area > 0 ? pts : pts.reverse(), 0.6, { rail: false, kind: 'atas' });
  });
  return {
    walls: [...arc(r + 1.4, a0, a1, r, -r), ...arc(r - 1.4, b0, b1, r, -r), ...arc(q, ang(A(a1)), ang(A(a0)) + 2 * Math.PI), ...arc(q, ang(B(b0)), ang(B(b1)))],
    floors: [lantai(r), ...solid(A, a0, a1, ang(A(a0)) + 2 * Math.PI, ang(A(a1)), 10), ...solid(B, b0, b1, ang(B(b0)), ang(B(b1)), 3)]
  };
};
const langkah = (period, o = {}) => ({ type: 'spin', period, steps: 4, hold: 0.58, ...o });

const pintu = {
  name: 'Pintu Berputar', par: 3, liquid: PASIR,
  spawn: [0, 0, UP], cup: [2.3, 20.9],
  floors: [
    rect(-3, -2, 3, 5, 0),
    rect(-1.2, 5, 1.2, 7.8, 0), disc(0, 10.1, 3.1, 0, { n: 40 }), rect(-1.2, 12.4, 1.2, 15.2, 0),
    rect(-4.6, 15.2, 4.6, 23.6, 0), sand(0.2, 18, 2.9, 1.75),
    // Risky ledge past the room. The east door of the room also leads to it.
    lane([2.9, 2.5, 0], [6.9, 5.5, 0], 1.3, tepi), lane([6.7, 5.1, 0], [6.7, 13, 0], 1.3, tepi), lane([6.8, 12.4, 0], [4.4, 17.6, 0], 1.35, tepi), lane([2.7, 10.1, 0], [6.3, 10.1, 0], 1.6, tepi)
  ],
  doors: [[3.05, 2.6, 0.8], [3.1, 10.1, 0.82], [4.6, 17.2, 0.95]],
  movers: [{ kind: 'ruang', x: 0, z: 10.1, r: 3.1, doors: [-90, 90], motion: langkah(10), floors: [lantai(3.1)], walls: ruang(3.1, [-90, 90]) }],
  posts: [post(-3.2, 17, 0.42, { kind: 'obelisk', h: 1.3 }), post(-3.8, 22.8, 0.36, { kind: 'api' }), post(3.9, 22.8, 0.36, { kind: 'api' })],
  bumps: [{ x: 2.3, z: 20.9, r: 1.9, h: -0.16 }, { x: -0.9, z: 18.1, r: 1.7, h: 0.26 }, { x: 1.5, z: 17.7, r: 1.3, h: 0.16 }],
  coins: [[4.8, 3.95], [6.7, 7.4], [5.7, 14.7], [-1.6, 11.2], [-0.9, 18.1], [6.5, 4.5, null, 3], [0.5, 3.5], [0.5, 6], [0.5, 8.5], [0.5, 11], [0.5, 13.5], [0.5, 16], [3.5, 2.5], [2, 2], [2, 3]]
};

const lorong = {
  name: 'Lorong Siku', par: 3, liquid: PASIR,
  spawn: [0, 0, UP], cup: [-1, 20.5],
  floors: [
    rect(-3, -2, 3, 3.9, 0),
    rect(-1.2, 3.9, 1.2, 6.2, 0), disc(0, 8.8, 3.4, 0, { n: 44 }),
    // North door: straight up to the hole
    lane([0, 11.9, 0], [0, 16.4, 0.6], 2.4),
    rect(-4.6, 16.4, 5.4, 23.9, 0.6), sand(2.8, 21.3, 1.8, 1.5, 0.6),
    // East door: the long way over the dunes
    rect(3, 7.6, 6.2, 10, 0), disc(8.1, 10, 3.4, 0, { n: 36 }), sand(8.4, 9.6, 2.2, 1.9), lane([6.8, 12.6, 0], [4.1, 17.4, 0.6], 2.5),
    // Risky west door: ledge to the hole
    lane([-3, 8.8, 0], [-6.7, 9.3, 0], 1.35, tepi), lane([-6.6, 8.7, 0], [-6.9, 14.6, 0.3], 1.3, tepi), lane([-6.9, 14.2, 0.3], [-4.3, 19.3, 0.6], 1.35, tepi)
  ],
  doors: [[-3.4, 8.85, 0.72], [-4.6, 18.7, 0.95]],
  movers: [{ kind: 'siku', x: 0, z: 8.8, r: 3.4, doors: [-90, 0], motion: langkah(11, { hold: 0.64 }), ...siku(3.4) }],
  posts: [post(10, 12, 0.4, { kind: 'guci', h: 1 }), post(-3.9, 23.1, 0.36, { kind: 'api' }), post(4.7, 23.1, 0.36, { kind: 'api' }), post(-3.6, 17.9, 0.42, { kind: 'obelisk', h: 1.3 })],
  bumps: [{ x: -1, z: 20.5, r: 2.2, h: -0.23 }, { x: 7.6, z: 9.2, r: 1.5, h: 0.22 }, { x: 9.3, z: 10.2, r: 1.3, h: 0.2 }, { x: 2.8, z: 21.3, r: 1.5, h: 0.22 }],
  coins: [[-5.2, 9.1], [-6.8, 12.8], [-5.8, 16.6], [7.6, 9.2], [2.4, 20.6], [-6.5, 9, null, 3], [-0.5, 3.5], [-0.5, 6], [-0.5, 8.5], [-0.5, 11], [-0.5, 13.5], [-0.5, 16], [-7.5, 14], [-6.5, 14], [-7, 15]]
};

const T = rad(125); // turn of the big chamber in the event
const makam = {
  name: 'Makam Berputar', par: 4, liquid: PASIR,
  spawn: [0, 0, UP], cup: [0.4, 21.6],
  floors: [
    rect(-3, -2, 3, 3.3, 0),
    rect(-1.25, 3.3, 1.25, 6, 0), disc(0, 9.7, 4.5, 0, { n: 52 }),
    lane([0, 13.98, 0], [0, 17.9, 0.5], 2.5),
    rect(-5, 17.8, 5, 24.8, 0.5), sand(-2.7, 20.6, 1.6, 1.4, 0.5), sand(3.4, 23.4, 1.3, 1.2, 0.5),
    // After the event: a wide passage on the right, and a door to the ledge on the left
    lane([3.3, 12, 0], [5.3, 13.5, 0], 2.6, { when: F, kind: 'rahasia' }), disc(5.5, 13.8, 1.6, 0, { when: F, kind: 'rahasia' }), lane([5.5, 14, 0], [3.4, 18.6, 0.5], 2.6, { when: F, kind: 'rahasia' }),
    lane([-3.4, 7.32, 0], [-6.5, 5.2, 0], 1.7, { when: F, ...tepi, kind: 'rahasia' }),
    // Risky ledge around the chamber
    lane([-2.9, 1.3, 0], [-6.7, 4.2, 0], 1.3, tepi), lane([-6.6, 3.7, 0], [-6.6, 13.2, 0], 1.3, tepi), lane([-6.7, 12.7, 0], [-4.7, 19.2, 0.5], 1.35, tepi)
  ],
  doors: [[-3.05, 1.4, 0.8], [0, 14.1, 1.3], [0, 17.8, 1.3], [3.69, 12.28, 1.28], [-3.69, 7.12, 1.2], [-5, 18.4, 0.95], [3.74, 17.8, 1.29]],
  movers: [
    { kind: 'balairung', x: 0, z: 9.7, r: 4.5, doors: [-90, 90, 145], motion: { type: 'once', when: F, turn: T, dur: 3, wait: 0.3 }, floors: [lantai(4.5)], walls: ruang(4.5, [-90, 90, 145]) },
    { kind: 'palang', x: 0, z: 9.7, r: 1.9, rev: F, motion: { type: 'spin', period: 9 }, floors: [disc(0, 0, 1.9, 0.06, { kind: 'putar', n: 36, rail: false })], walls: [wall([-1.2, 0], [1.2, 0], { ...W, kind: 'palang', r: 0.18 })] }
  ],
  walls: [wall([2.3, 17.7], [5, 17.7], { when: OFF, kind: 'pintu', h: 0.9, y: 0.5 })],
  posts: [post(-4.3, 24, 0.36, { kind: 'api' }), post(4.3, 24, 0.36, { kind: 'api' })],
  bumps: [{ x: 0.4, z: 21.6, r: 2.5, h: -0.31 }, { x: -2.8, z: 20.7, r: 1.4, h: 0.22 }, { x: 3.3, z: 23.3, r: 1.2, h: 0.2 }],
  coins: [[-4.8, 2.75], [-6.6, 8.6], [-5.8, 15.6], [2.7, 11.6], [-2.6, 20.5], [-6.5, 3.5, null, 3], [0.5, 4], [0.5, 7], [0.5, 10], [0.5, 13], [0.5, 16], [0.5, 19], [-7, 4.5], [-5.5, 4], [-7, 5.5]],
  event: { round: 3, flag: F, dur: 3.9, name: 'Makam Berputar!', warn: 'Batu mulai bergeser. Ronde depan seluruh makam berputar.', text: 'Pintu utara tertutup. Lorong rahasia terbuka di kanan dan kiri!' }
};

export default { id: 'makam', holes: [pintu, lorong, makam] };
