// Stasiun Antariksa: long slow jumps in low gravity, and switches that turn gravity off. Event: a meteor shower.
import { curve, disc, lane, poly, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2, M = { surf: 'metal' }, OPEN = { surf: 'metal', rail: false };
const SOFT = { surf: 'metal', railE: 0.4 }; // soft rails stop a ball after a long jump
const oct = (x, z, r, y = 0) => disc(x, z, r, y, { n: 8, turn: Math.PI / 8, ...M });
// Low gravity volume. Its look comes from the same numbers. hoop: rings of light in the flight path.
const LOW = -0.3; // below the decks, gravity is normal again, so a lost ball falls fast
const apung = (x0, z0, x1, z1, y0, y1, o = {}) => ({ kind: 'apung', shape: [x0, z0, x1, z1], y0, y1, grav: 0.15, ...o });
// Launch pad: a slow throw from `at` to `to` in t seconds, through low gravity.
const lontar = (at, to, t, dy = 0, g = 3) => ({ kind: 'lontar', x: at[0], z: at[1], r: 0.66, up: dy / t + (g * t) / 2, v: [(to[0] - at[0]) / t, (to[1] - at[1]) / t], to });

const orbit = {
  name: 'Lompatan Orbit', par: 3, killY: -2.4,
  spawn: [0, 0, UP], cup: [7.3, 19.8],
  floors: [
    rect(-3, -2, 3, 4.4, 0.9, M),
    // Jump: the ramp ends at the gap
    lane([0, 4.4, 0.9], [0, 6.8, 1.5], 2.8, { kind: 'landas', ...M }),
    rect(-4, 15, 4, 21.6, 0, SOFT), oct(6.9, 19.4, 3.7),
    // Safe: the corridor around the gap. The cut corners turn a ball into the next part.
    poly([[-6.4, -0.8], [-3, -0.8], [-3, 2], [-8.6, 2], [-8.6, 1.4]], 0.9, M),
    lane([-7.2, 2, 0.9], [-7.2, 13.6, 0], 2.8, M),
    poly([[-8.6, 13.6], [-4, 13.6], [-4, 18], [-6.4, 18], [-8.6, 15.8]], 0, M)
  ],
  doors: [[0, 6.8, 1.35], [0, 15, 2.9]],
  posts: [post(-2.4, 20.2, 0.42, { kind: 'kutub', h: 0.8, boost: 6.5 }), post(8.4, 21.7, 0.42, { kind: 'kutub', h: 0.8, boost: 6.5 }), post(6.2, 17.3, 0.38, { kind: 'antena', h: 1 })],
  bumps: [{ x: 7.3, z: 19.8, r: 2.1, h: -0.16 }],
  fields: [apung(-4, 6.5, 4, 15.2, LOW, 5.4, { hoop: [[0, 2.1, 8.8], [0, 2.2, 11], [0, 1.8, 13.2]] })],
  links: [[[0, 6.4], [0, 16]]],
  coins: [[0, 8.8, 1.7], [0, 11, 1.8], [0, 13.2, 1.4], [-7.2, 8], [-3, 15.5, null, 3], [0.5, 3], [0.5, 4.5], [0.5, 6], [2, 17], [3.5, 18.5], [5, 19.5], [-2, 15], [-2.5, 16.5], [-1.5, 16]]
};

const N = 'nol', ON = `!${N}`;
const saklar = {
  name: 'Saklar Gravitasi', par: 3, killY: -2.4,
  spawn: [0, 0, UP], cup: [-0.6, 24.2],
  floors: [
    rect(-2.6, -2, 2.6, 1.8, 0, M),
    poly([[-2.6, 1.8], [2.6, 1.8], [3.8, 3], [3.8, 7.4], [2.4, 8.8], [-3.4, 8.8], [-4.4, 7.8], [-4.4, 3.6]], 0, M),
    poly([[-3.6, 18.9], [2.2, 18.9], [4, 20.7], [4, 25.6], [2.2, 27.4], [-3.6, 27.4], [-5.2, 25.8], [-5.2, 20.5]], 0.8, SOFT),
    // Gravity on: a bridge of light. Gravity off: the gate opens, and balls float from the ramp.
    lane([-2.6, 8.7, 0], [-2.6, 19.1, 0.8], 1.45, { kind: 'cahaya', when: ON, ...OPEN }),
    lane([0.2, 8.8, 0], [0.2, 11.5, 0.67], 2.5, { kind: 'landas', ...M }),
    // Safe: the tube on the right side
    curve(3.8, 8.9, 3.6, 3, -UP, 0, 0, 0, M),
    lane([7.4, 8.9, 0], [7.4, 19.5, 0.8], 3, M),
    curve(3.8, 19.5, 3.6, 3, 0, UP, 0.8, 0.8, M)
  ],
  doors: [[-2.6, 8.8, 0.73], [0.2, 11.5, 1.25], [-2.6, 18.9, 0.73], [0.3, 18.9, 1.7]],
  walls: [wall([-1, 9.05], [1.4, 9.05], { when: ON, kind: 'gerbang', h: 1.1 })],
  movers: [{ kind: 'palang', x: 7.4, z: 14.3, y: 0.4, motion: { type: 'spin', period: 5.5 }, walls: [wall([-0.7, 0], [0.7, 0], { kind: 'palang', h: 0.7, r: 0.12 })] }],
  posts: [post(2.2, 25.2, 0.42, { kind: 'kutub', h: 0.8, boost: 6.5 }), post(-3.4, 25.4, 0.42, { kind: 'kutub', h: 0.8, boost: 6.5 })],
  bumps: [{ x: -0.6, z: 24.2, r: 2.6, h: -0.22 }],
  fields: [apung(-1.6, 11.2, 3.6, 19.1, LOW, 5.4, { when: N, hoop: [[0.3, 1.8, 13.7], [0.3, 1.8, 16.3]] })],
  switches: [{ x: 2.3, z: 7.1, r: 0.72, flag: N, mode: 'toggle' }],
  links: [[[0.2, 11.1], [0.2, 19.9]]],
  coins: [[-2.6, 11.5], [-2.6, 15.1], [0.3, 13.7, 1.4], [0.3, 16.3, 1.4], [7.4, 11.3], [-3, 8, null, 3], [2.5, 2.5], [6, 6.5], [6.5, 10], [6.5, 15], [6.5, 18.5], [5, 22], [-3, 19.5], [-4, 20], [-3.5, 21]]
};

const F = 'meteor';
const kaca = (i) => lane([0, 9.6 + i * 2.5, i * 0.2], [0, 12.1 + i * 2.5, i * 0.2 + 0.2], 2.8, { id: `kaca${i}`, weak: true, kind: 'kaca', surf: 'metal' });
const hujan = {
  name: 'Hujan Meteor', par: 4, killY: -2.4,
  spawn: [0, 0, UP], cup: [-0.6, 24.4],
  floors: [
    rect(-3, -2, 3, 4, 0, M),
    rect(-5, 4, 5, 9.6, 0, M),
    // Before the meteors: the glass bridge
    kaca(0), kaca(1), kaca(2),
    rect(-5.2, 17.1, 2.2, 26.6, 0.6, SOFT), rect(2.2, 20.6, 6.2, 26.6, 0.6, SOFT),
    // Safe: the pod on the left side
    lane([-3.9, 8.8, 0], [-7.1, 12.1, 0.1], 2.8, M), disc(-7.8, 13.6, 2.3, 0.1, { n: 6, turn: 0, ...M }), lane([-7.2, 15.1, 0.1], [-4.2, 18.9, 0.6], 2.8, M),
    // Behind the cracked wall: a ramp to the floating zone
    lane([3.65, 9.6, 0], [3.65, 12, 0.6], 2.5, { kind: 'landas', ...M }),
    // Risky: beam to the launch pad
    lane([2.9, 1.2, 0], [6.8, 2.9, 0], 1.3, OPEN), disc(7.6, 3.3, 1.3, 0, { n: 6, turn: 0, ...OPEN })
  ],
  doors: [[3, 1.25, 0.85], [3.65, 12, 1.2], [4.2, 20.6, 1.75], [2.2, 18.9, 1.6]],
  walls: [
    wall([-1.1, 6.7], [1.1, 6.7], { kind: 'konsol', h: 0.8, r: 0.24 }),
    wall([2.4, 9.75], [4.9, 9.75], { brk: 'sekat', kind: 'sekat', h: 1 }),
    wall([2.2, 21], [2.2, 23.6], { brk: 'panel', kind: 'sekat', h: 0.8 }),
    // Emergency shutters close the broken bridge. The far one is stuck half open, so a ball on the glass can still leave.
    wall([-1.4, 9.45], [1.4, 9.45], { when: F, kind: 'tirai', h: 0.9 }), ...[-1, 1].map((s) => wall([s * 1.4, 17.25], [s * 0.5, 17.25], { when: F, kind: 'tirai', h: 0.9 }))
  ],
  posts: [post(-2.6, 6.6, 0.42, { kind: 'kutub', h: 0.8, boost: 6.5 }), post(-3.6, 25, 0.42, { kind: 'kutub', h: 0.8, boost: 6.5 })],
  bumps: [{ x: -0.6, z: 24.4, r: 2.6, h: -0.22 }],
  pads: [lontar([7.7, 3.4], [4.3, 21.8], 3, 0.6)],
  fields: [
    apung(5.3, 2.2, 9.2, 10, LOW, 5.4), apung(2.3, 10, 9.2, 20.9, LOW, 5.4),
    // Air rushes out of the damaged pod
    { kind: 'bocor', when: F, shape: [-9.9, 12.6, -5.8, 14.6], y0: -1, y1: 3, push: [-4, 0, 0], pulse: { period: 4, duty: 0.5 } }
  ],
  strikes: [
    { t: 0.9, x: 0, z: 10.9, r: 1.5, power: 6, rd: 0 }, { t: 1.25, x: 0, z: 13.4, r: 1.5, power: 6, rd: 0 }, { t: 1.6, x: 0, z: 15.8, r: 1.5, power: 6, rd: 0 }, { t: 2.3, x: 3.6, z: 9.3, r: 1.9, power: 7, rd: 0 },
    { t: 1.7, x: 2.4, z: 22.4, y: 0.6, r: 2, power: 6, rd: 1 }, { t: 2.2, x: -2.4, z: 7, r: 2.2, power: 6, rd: 1 },
    { t: 1.7, x: -3, z: 21, y: 0.6, r: 2.2, power: 6, rd: 2 }, { t: 2.3, x: 1.6, z: 6, r: 2.2, power: 6, rd: 2 }
  ],
  links: [[[7.7, 3.4], [4.3, 22]], [[3.65, 11.6], [3.9, 21.6]]],
  coins: [[4.2, 1.8], [5.6, 2.4], [6.4, 10.6, 3.2], [5.2, 16.8, 2.8], [-7.8, 13.4], [5.5, 21, null, 3], [2, 2], [2, 4], [2, 6], [0, 8.5], [-0.5, 19.5], [-0.5, 21.5], [3, 21], [1.5, 20.5], [1.5, 21.5]],
  event: { round: 3, flag: F, dur: 3.6, name: 'Hujan Meteor!', warn: 'Radar menangkap hujan meteor. Ronde depan jembatan kaca hancur.', text: 'Jembatan kaca pecah! Dinding retak jebol, jalur melayang terbuka.' }
};

export default { id: 'stasiun', holes: [orbit, saklar, hujan] };
