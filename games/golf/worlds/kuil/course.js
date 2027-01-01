// Kuil Melayang: portals, wind, moving bridges. Event: the stone guardian moves the walls.
import { disc, lane, post, rect, wall } from '../../kit.js';

const UP = Math.PI / 2;

const gerbang = {
  name: 'Gerbang Senja', par: 3,
  spawn: [0, 0, UP], cup: [11.6, 20.4],
  floors: [
    rect(-3, -2, 3, 7, 0),
    lane([0, 7, 0], [0, 11, 0.8], 3.4),
    disc(0, 15, 4.7, 0.8, { n: 32 }),
    lane([3.9, 16.4, 0.8], [9, 18.4, 0.8], 3),
    rect(8.6, 15.4, 14.4, 23, 0.8),
    // Risky plank to the portal
    lane([-2.9, 3.4, 0], [-7.6, 6.2, 0], 1.3, { rail: false }),
    disc(-8.6, 6.8, 1.45, 0, { rail: false })
  ],
  doors: [[-3, 3.45, 0.85]],
  posts: [post(0, 15, 1.25, { kind: 'stupa', h: 1.6 }), post(9.9, 21.2, 0.35, { kind: 'lentera' }), post(-1.6, 3.8, 0.35, { kind: 'lentera' })],
  walls: [wall([10.2, 19], [11.8, 18.1], { kind: 'batu', h: 0.6 })],
  bumps: [{ x: 11.6, z: 20.4, r: 2.1, h: -0.16 }],
  portals: [{ a: [-8.7, 6.9], b: [13.3, 16.6], out: UP + 0.42, r: 0.7 }],
  coins: [[-4.5, 4.35], [-6, 5.25], [-7.4, 6.1], [0, 18.6], [2.5, 6.5, null, 3], [-1.5, 2], [-2.5, 3], [13, 17.5], [12, 19], [-10, 7], [-9.5, 6], [-9, 8]]
};

const jembatan = {
  name: 'Jembatan Angin', par: 3,
  spawn: [0, 0, UP], cup: [0.4, 26],
  floors: [
    rect(-2.6, -2, 2.6, 5, 0),
    rect(-4.4, 10, 4.4, 15.4, 0),
    lane([-2.9, 15.2, 0], [-5.6, 18.6, 0], 2.4),
    disc(-6.1, 19.4, 1.7, 0),
    lane([-5.7, 20.2, 0], [-2.6, 23.6, 0], 2.4),
    disc(0, 25, 4.2, 0, { n: 32 }),
    // Risky beam in the wind
    lane([1.6, 15.3, 0], [1.2, 21.2, 0], 1.15, { rail: false })
  ],
  doors: [[0, 5, 2.7], [0, 10, 4.2], [1.6, 15.4, 0.72], [1.2, 21, 0.75]],
  movers: [{ kind: 'jembatan', x: -1.3, z: 7.5, motion: { type: 'slide', to: [2.6, 0, 0], period: 6, hold: 0.35 }, floors: [rect(-1.35, -2.5, 1.35, 2.5, 0)], doors: [[0, -2.5, 1.5], [0, 2.5, 1.5]] }],
  posts: [post(-0.6, 12.8, 0.55, { kind: 'pilar', h: 1.4 }), post(2.9, 13.6, 0.35, { kind: 'lentera' })],
  bumps: [{ x: 0.4, z: 26, r: 2.3, h: -0.2 }],
  fields: [{ kind: 'angin', shape: [-4.6, 9.8, 4.6, 21.4], y0: -1, y1: 5, push: [1.9, 0, 0], pulse: { period: 6, duty: 0.6 } }],
  coins: [[1.5, 16.8], [1.4, 18.4], [1.3, 20], [-6.6, 19.6], [3.6, 11], [3.5, 10, null, 3], [-2, 3.5], [-4, 11], [-4, 14], [-5, 17], [-5, 20], [-1.5, 23.5], [0.5, 10], [-1, 10], [-0.5, 11]]
};

const S = { kind: 'penjaga', h: 1.1, r: 0.3 };
const shift = (dx) => ({ type: 'once', when: 'bangun', to: [dx, 0, 0], dur: 2.4 });
const penjaga = {
  name: 'Penjaga Batu', par: 4,
  spawn: [0, 0, UP], cup: [0, 25],
  floors: [
    rect(-3, -2, 3, 4, 0),
    rect(-5, 4, 5, 17, 0),
    lane([0, 17, 0], [0, 20.4, 0.7], 4),
    rect(-4, 20.4, 4, 27.4, 0.7),
    // Risky ledge around the hall
    lane([2.9, 1.2, 0], [7.4, 4.4, 0], 1.4, { rail: false }),
    lane([7.4, 3.8, 0], [7.4, 12.2, 0], 1.5, { rail: false }),
    disc(7.4, 13, 1.5, 0, { rail: false })
  ],
  doors: [[3, 1.3, 0.95]],
  movers: [
    { kind: 'tembok-penjaga', x: 1.95, z: 7.8, motion: shift(-3.9), walls: [wall([-2.4, 0], [2.4, 0], S)] },
    { kind: 'tembok-penjaga', x: -1.95, z: 12, motion: shift(3.9), walls: [wall([-2.4, 0], [2.4, 0], S)] },
    // The guardian's fist sweeps in front of the ramp after it wakes.
    { kind: 'tinju', x: -3.4, z: 15, when: 'bangun', motion: { type: 'slide', to: [6.8, 0, 0], period: 6, hold: 0.2 }, posts: [post(0, 0, 0.8, { kind: 'tinju', h: 1.4, e: 0.9 })] }
  ],
  walls: [wall([6.7, 8.6], [8.1, 8.6], { kind: 'retak', brk: 'batu', h: 1, r: 0.25 })],
  posts: [post(-2.7, 22.6, 0.45, { kind: 'pilar', h: 1.4 }), post(2.7, 22.6, 0.45, { kind: 'pilar', h: 1.4 })],
  bumps: [{ x: 0, z: 25, r: 2.2, h: -0.18 }],
  portals: [{ a: [7.4, 13.2], b: [2.9, 26.2], out: Math.PI + 0.45, r: 0.7 }],
  coins: [[5.3, 2.9], [7.4, 6.4], [7.4, 10.2], [7.4, 11.6], [-4.2, 9.9], [4.2, 9.9], [6, 4, null, 3], [-1, 3.5], [-1, 7], [1, 10.5], [0, 14], [0, 17.5], [0, 21], [2.5, 3], [1, 2.5], [1, 3.5]],
  event: { round: 3, flag: 'bangun', dur: 3.4, name: 'Penjaga Batu Bangun', warn: 'Mata patung mulai menyala. Ronde depan tembok bergeser!', text: 'Dwarapala menggeser semua tembok!' }
};

export default { id: 'kuil', holes: [gerbang, jembatan, penjaga] };
