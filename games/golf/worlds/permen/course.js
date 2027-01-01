// Kota Permen: jelly pads throw balls up from tier to tier, and glazed slides bring them down. Event: a chocolate flood covers the low tier.
import { curve, disc, lane, poly, post, wall } from '../../kit.js';

const UP = Math.PI / 2, SUNGAI = { y: -1.6, kind: 'goo' };

// Cake: a rectangle with round corners
const kue = (x0, z0, x1, z1, y = 0, o = {}) => {
  const r = o.r || 1.1, c = [[x1 - r, z0 + r, -1], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, 1], [x0 + r, z0 + r, 2]];
  return poly(c.flatMap(([x, z, q]) => Array.from({ length: 6 }, (_, i) => { const a = (q + i / 5) * UP; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; })), y, { kind: 'kue', r, inti: [x0 + r, z0 + r, x1 - r, z1 - r], ...o });
};
// Round tier on top of another cake: a floor, and a round wall that closes the space below it. base: floor height below
const tingkat = (x, z, r, y, base, o = {}) => disc(x, z, r, y, { kind: 'tingkat', base, n: 34, ...o });
const badan = (x, z, r, y, base) => post(x, z, r - 0.1, { kind: 'badan', y: base, h: y - base - 0.06 });
// jalur: [center x, center z, radius, direction, start angle, end angle, start height, end height] of a bend, or [x, z, 0, angle] of a straight slide. The picture uses it.
const luncur = (jalur, o = {}) => ({ surf: 'ice', kind: 'luncur', railE: 0.6, jalur, ...o });
const papan = (a, b, w = 1.3, o = {}) => lane(a, b, w, { rail: false, kind: 'papan', surf: 'wood', jalur: [a[0], a[1], 0, Math.atan2(b[1] - a[1], b[0] - a[0])], ...o });
const makaron = (x, z, r, y = 0, o = {}) => disc(x, z, r, y, { rail: false, kind: 'makaron', surf: 'wood', n: 26, ...o });
const karamel = (x, z, r, y = 0, o = {}) => disc(x, z, r, y + 0.014, { surf: 'sticky', kind: 'karamel', ...o });
// Jelly pad: it throws the ball from `at` to `to`. Both are [x, z, height].
const agar = (at, to, up, o = {}) => {
  const dx = to[0] - at[0], dz = to[1] - at[1], t = (up + Math.sqrt(up * up - 40 * ((to[2] || 0) - (at[2] || 0)))) / 20;
  return { x: at[0], z: at[1], y: at[2] || 0, r: 0.75, up, v: [dx / t, dz / t], to, time: t, ...o };
};

// Curly straw: it sucks the ball in, turns it around in loops, and drops it on the slide.
const sedotan = (() => {
  const p = [[7.7, 0, 4.4], [7.7, 1, 4.4], [7.7, 2.4, 4.6], [7.55, 3.6, 5.1]], n = 40;
  for (let i = 0; i <= n; i++) { const u = i / n, a = u * Math.PI * 4; p.push([7.1 - u * 7.6 - Math.sin(a) * 0.95, 5.6 - Math.cos(a) * 0.95 - u * 0.5, 5.5 + u * 4.6]); }
  p.push([-1.35, 4.35, 10.9], [-1.75, 4.45, 11.9], [-1.85, 4.2, 12.8], [-1.8, 3.4, 13.2]);
  return { kind: 'sedotan', at: [7.7, 4.4], r: 0.62, path: p, time: 2.6, linear: true, out: [0.2, -1.5, -0.8] };
})();

const tart = {
  name: 'Kue Tingkat', par: 3, liquid: SUNGAI,
  spawn: [0, 0, UP], cup: [-0.4, 21.2],
  floors: [
    kue(-3.1, -2.2, 3.1, 4.3, 0),
    disc(0, 9.4, 4.3, 1.5, { n: 44, kind: 'kue', krim: 'mint', isi: 'coklat' }),
    tingkat(1.9, 10.2, 2.3, 3, 1.5, { krim: 'lemon' }),
    // Slide from the top tier to the last cake
    curve(3.75, 14.5, 4.3, 2.5, -UP, UP, 3, 0.9, luncur([3.75, 14.5, 4.3, 1, -UP, UP, 3, 0.9])),
    lane([3.8, 18.8, 0.9], [2, 18.8, 0.9], 2.5, luncur([3.75, 18.8, 0, Math.PI])),
    disc(-0.7, 20.2, 4.3, 0.9, { n: 44, kind: 'kue', krim: 'pink' }),
    karamel(0.75, 2.75, 0.85),
    // Risky: a wafer to a jelly that throws the ball onto the slide
    papan([2.9, 0.7, 0], [6.6, 3.7, 0]), makaron(7.5, 4.4, 1.35)
  ],
  doors: [[3.1, 0.85, 0.8]],
  posts: [badan(1.9, 10.2, 2.3, 3, 1.5), post(-3.5, 22.2, 0.38, { kind: 'lolipop', h: 1.4 }), post(2.2, 22.2, 0.42, { kind: 'gumdrop', h: 0.8 })],
  bumps: [{ x: -0.4, z: 21.2, r: 2.1, h: -0.16 }],
  pads: [
    agar([-1.35, 3.1], [-1, 6.9, 1.5], 9.6),
    agar([-2.5, 9.2, 1.5], [1.5, 10.1, 3], 10.4),
    agar([7.6, 4.6], [6.8, 11.7, 2.5], 12, { r: 0.65 })
  ],
  coins: [[4, 1.6], [5.2, 2.55], [6.4, 3.55], [7.25, 8, 3.4], [-3.4, 18.6], [6.5, 5, null, 3], [-2, 8], [4.5, 11], [7, 13], [7, 16], [4.5, 18.5], [2, 21], [2.5, 2.5], [1, 2], [1, 3]]
};

const Q = [1.7, 13.7], H = 4.1;
const menara = {
  name: 'Menara Perosotan', par: 4, liquid: SUNGAI, long: 3,
  spawn: [0, 0, UP], cup: [0.9, 23.5],
  floors: [
    kue(-3, -2.2, 3, 3.9, 0),
    karamel(0.55, 2.3, 0.8),
    // Up: jelly steps. One good shot goes all the way to the top.
    disc(-4.8, 6.7, 2.15, 1.2, { kind: 'kue', krim: 'mint' }), disc(-5.5, 12.8, 2.15, 2.4, { kind: 'kue', krim: 'lemon' }),
    disc(Q[0], Q[1], 2.3, H, { kind: 'kue', n: 34, krim: 'cream', isi: 'stroberi' }),
    // Down: the slide winds around the tower
    curve(Q[0], Q[1], 3.5, 2.4, 1.25, Math.PI * 2, H - 0.05, 1.3, luncur([...Q, 3.5, 1, 1.25, Math.PI * 2, H - 0.05, 1.3])),
    lane([Q[0] + 3.5, Q[1] - 0.05, 1.3], [Q[0] + 3.5, 18.9, 0.5], 2.4, luncur([Q[0] + 3.5, Q[1], 0, UP])), lane([Q[0] + 3.5, 18.85, 0.5], [Q[0] + 3.5, 21.7, 0.5], 2.4),
    disc(2.2, 22.6, 4.4, 0.5, { n: 46, kind: 'kue', krim: 'mint' }),
    // Risky: a wafer to the curly straw
    papan([2.8, -0.4, 0], [6.7, 3.3, 0]), makaron(7.5, 4.1, 1.35)
  ],
  doors: [[2.98, -0.2, 0.82], [Q[0] - 0.55, Q[1] + 2.3, 1.15]],
  movers: [{ kind: 'kincir', x: 3.3, z: 22.5, y: 0.5, motion: { type: 'spin', period: 6 }, walls: [wall([-1.2, 0], [1.2, 0], { kind: 'kincir', h: 0.6, r: 0.17, e: 0.8 })] }],
  posts: [post(-1.2, 21.6, 0.38, { kind: 'lolipop', h: 1.4 })],
  bumps: [{ x: 0.9, z: 23.5, r: 2.1, h: -0.16 }],
  pads: [
    agar([-1.25, 2.55], [-4.5, 6.4, 1.2], 9.6, { r: 0.75 }),
    agar([-5, 7.3, 1.2], [-5.6, 12.7, 2.4], 10.4, { r: 0.7 }),
    agar([-5.4, 13.4, 2.4], [1.6, 13.7, H], 12)
  ],
  carries: [sedotan],
  coins: [[3.8, 0.55], [5, 1.7], [6.2, 2.85], [7.3, 3.9], [-5.5, 12.1, 2.4], [6.5, 5, null, 3], [0, 16], [4.5, 12.5], [4.5, 15.5], [4.5, 17.5], [3.5, 19.5], [1.5, 21.5], [3.5, -0.5], [2, -1], [2.5, 0]]
};

const F = 'cokelat', APUNG = 0.72;
const wafer = (a, b, w = 2.6) => lane([...a, APUNG], [...b, APUNG], w, { when: F, kind: 'wafer', surf: 'wood', jalur: [...a, 0, Math.atan2(b[1] - a[1], b[0] - a[0])] });
const banjir = {
  name: 'Banjir Cokelat', par: 4, liquid: { ...SUNGAI, rise: { to: 0.42, dur: 3.2, when: F } },
  spawn: [-0.3, 0, UP], cup: [1.9, 26], look: [UP, 0.45],
  floors: [
    kue(-3.5, -2.2, 3.1, 5.2, 1.2),
    // Safe: the slide to the low tier. The flood covers its lower half and the low tier.
    lane([-1.3, 4.9, 1.2], [-2.8, 12.1, 0], 2.4, luncur([-1.3, 4.9, 0, 1.776], { surf: 'wet' })),
    kue(-5, 11.6, 4.6, 18.6, 0),
    kue(-4.6, 21.2, 4.6, 29, 1.8, { krim: 'mint', isi: 'coklat' }),
    // Floating wafers after the flood
    wafer([-1.95, 7.9], [-2.85, 12.2]), wafer([-2.95, 11.2], [-0.8, 16.4]), disc(-0.4, 17.4, 1.75, APUNG, { when: F, kind: 'wafer', surf: 'wood' }),
    // Risky: the trampoline keeps the speed of the ball
    papan([0.6, 5.1, 1.2], [0.6, 8.7, 1.4]), makaron(0.6, 9.8, 1.35, 1.4)
  ],
  doors: [[0.6, 5.2, 0.62], [-1.35, 5.2, 1.18]],
  movers: [{ kind: 'karet', when: `!${F}`, x: -2.6, z: 15.2, y: 0, motion: { type: 'slide', to: [5.4, 0, 0], period: 7, hold: 0.2 }, posts: [post(0, 0, 0.62, { kind: 'karet', h: 1.2, e: 0.9 })] }],
  posts: [post(2.4, 13.4, 0.7, { kind: 'beruang', h: 1.8 }), post(-3.4, 27.6, 0.38, { kind: 'lolipop', h: 1.4 }), post(3.4, 23.6, 0.42, { kind: 'gumdrop', h: 0.8 })],
  bumps: [{ x: 1.9, z: 26, r: 2.1, h: -0.16 }],
  pads: [
    agar([0.6, 17.3, 0], [0.4, 23, 1.8], 11.6, { r: 0.8, when: `!${F}` }),
    agar([-0.2, 18, APUNG], [0.2, 23.1, 1.8], 11, { r: 0.8, when: F }),
    { x: 0.6, z: 9.9, y: 1.4, r: 0.8, up: 15.4, keep: 1, to: [0.6, 23.2, 1.8], time: 1.51, lompat: true }
  ],
  links: [[[0.6, 9.8], [0.6, 23]]],
  coins: [[0.6, 6.2], [0.6, 7.6], [0.65, 12.7, 5.2], [0.7, 16.2, 6.2], [-4.2, 14.8], [-4, 28, null, 3], [-2, 2.5], [-2, 4], [-2, 5.5], [-2, 7], [-2, 8.5, 0.6], [-2, 10, 0.4], [1.5, 9], [0, 8.5], [1.5, 10]],
  event: { round: 3, flag: F, dur: 3.8, name: 'Banjir Cokelat!', warn: 'Air terjun cokelat mulai meluap. Ronde depan lantai bawah tenggelam.', text: 'Lantai bawah tenggelam! Wafer yang mengapung jadi jalan baru.' }
};

export default { id: 'permen', holes: [tart, menara, banjir] };
