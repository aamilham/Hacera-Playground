// Golf Rusuh engine. Pure JavaScript: the client, bots, tests, and Worker import it.
// The simulation has a fixed time step. Moving parts are a function of the hole clock.

export const R = 0.25; // ball radius
export const DT = 1 / 120;
export const G = 20;
export const SHOT_SPEED = 15;
export const SPEED_CAP = 24; // SPEED_CAP * DT < R, so a ball cannot pass through a wall
export const CALM_T = 9; // after this time, fields fade and friction grows
export const MAX_T = 14;
export const MAX_ROUNDS = 6;
export const MAX_DELAY = 3;
export const POINTS = [10, 8, 6, 5, 4, 3];
export const FIRST_BONUS = 2;
export const KNOCK_BONUS = 2;
export const CUP_R = 0.42;
export const CUP_SPEED = 9;
const RAIL_R = 0.12, RAIL_H = 0.36, THICK = 0.5, STEP = 0.16, KNOCK_MEMORY = 4;

// a: rolling deceleration, k: speed drag
export const SURF = {
  stone: { a: 2.3, k: 0.32 },
  grass: { a: 3, k: 0.42 },
  wood: { a: 2.2, k: 0.33 },
  wet: { a: 1.9, k: 0.28 },
  metal: { a: 1.8, k: 0.26 },
  snow: { a: 4.2, k: 0.6 },
  ice: { a: 0.75, k: 0.09 },
  sand: { a: 8, k: 1.3 },
  sticky: { a: 13, k: 2.6 },
  lava: { a: 2, k: 0.3, hazard: true }
};

// Cards resolve in this order. Inside one type, the seat order rotates every round.
export const CARD_ORDER = ['cermin', 'tukar', 'tembok', 'es', 'bom', 'pusing', 'rantai', 'hantu', 'berat', 'copet', 'kentut', 'magnet', 'lompat'];
export const CARDS = {
  es: { name: 'Es', cost: 2, aim: 'spot', text: 'Area licin selama 2 ronde' },
  bom: { name: 'Bom', cost: 3, aim: 'spot', text: 'Dorong bola dan hancurkan bagian rapuh' },
  tembok: { name: 'Tembok', cost: 2, aim: 'spot', text: 'Tutup jalur selama 2 ronde' },
  tukar: { name: 'Tukar', cost: 4, aim: 'rival', text: 'Tukar tempat dengan lawan' },
  hantu: { name: 'Hantu', cost: 2, aim: 'self', text: 'Tembus bola lain' },
  berat: { name: 'Berat', cost: 2, aim: 'self', text: 'Sulit didorong, kuat menabrak' },
  magnet: { name: 'Magnet', cost: 3, aim: 'self', text: 'Tertarik ke lubang' },
  lompat: { name: 'Lompat', cost: 3, aim: 'self', text: 'Lompati celah di depan' },
  pusing: { name: 'Pusing', cost: 3, aim: 'rival', text: 'Bidikan lawan meleset jauh' },
  rantai: { name: 'Rantai', cost: 2, aim: 'rival', text: 'Ikat lawan, kalian saling menyeret' },
  cermin: { name: 'Cermin', cost: 2, aim: 'self', text: 'Kartu yang menyerangmu berbalik' },
  copet: { name: 'Copet', cost: 2, aim: 'self', text: 'Curi 1 koin dari tiap bola yang kamu tabrak' },
  kentut: { name: 'Kentut', cost: 2, aim: 'self', text: 'Melaju kencang, yang di belakang terpental' }
};
export const ES_R = 1.9, WALL_LEN = 2.6, BOMB_R = 2.8, GAS_R = 2.6;

// ---------- Small helpers ----------

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (u) => u * u * (3 - 2 * u);
const has = (flags, f) => flags[f] !== undefined;
export const isOn = (el, flags) => !el.when || (el.when[0] === '!' ? !has(flags, el.when.slice(1)) : has(flags, el.when));

export function inPoly(p, x, z, eps = 0.012) {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[i + 1 === n ? 0 : i + 1];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    if ((ex * (z - a[1]) - ez * (x - a[0])) < -eps * Math.sqrt(ex * ex + ez * ez)) return false;
  }
  return true;
}

const inShape = (s, x, z) =>
  s.length === undefined
    ? (x - s.x) ** 2 + (z - s.z) ** 2 < s.r * s.r
    : typeof s[0] === 'number'
      ? x > s[0] && x < s[2] && z > s[1] && z < s[3]
      : inPoly(s, x, z);

function bumpAt(bumps, x, z, out) {
  out.h = out.sx = out.sz = 0;
  for (const b of bumps) {
    const dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz;
    if (d2 >= b.r * b.r) continue;
    const u = 1 - d2 / (b.r * b.r); // h * u^2: smooth at the rim
    out.h += b.h * u * u;
    const k = (-4 * b.h * u) / (b.r * b.r);
    out.sx += k * dx;
    out.sz += k * dz;
  }
  return out;
}

const planeAt = (f, x, z) => f.y + f.sx * (x - f.ox) + f.sz * (z - f.oz);

// ---------- Movers ----------

// Position and turn of a mover at hole time t.
export function pose(m, t, flags, out = {}) {
  let x = m.x, y = m.y, z = m.z, a = m.a;
  if (m.rev && has(flags, m.rev) && t > flags[m.rev]) t = 2 * flags[m.rev] - t;
  for (const k of m.motion) {
    if (k.type === 'once') {
      if (!has(flags, k.when)) continue;
      const s = smooth(clamp((t - flags[k.when] - (k.wait || 0)) / k.dur, 0, 1));
      if (k.to) { x += k.to[0] * s; y += k.to[1] * s; z += k.to[2] * s; }
      a += (k.turn || 0) * s;
      continue;
    }
    let u = t / k.period + (k.phase || 0);
    u -= Math.floor(u);
    if (k.type === 'slide') {
      // hold: part of each half cycle that the mover waits at an end
      const h = k.hold || 0, half = u < 0.5 ? u * 2 : 2 - u * 2;
      const s = smooth(clamp((half - h / 2) / (1 - h), 0, 1));
      x += k.to[0] * s; y += k.to[1] * s; z += k.to[2] * s;
    } else if (k.type === 'spin') {
      if (k.steps) {
        const q = u * k.steps, i = Math.floor(q);
        u = (i + smooth(clamp((q - i - (k.hold || 0.5)) / (1 - (k.hold || 0.5)), 0, 1))) / k.steps;
      }
      a += Math.PI * 2 * u * (k.dir || 1);
    } else if (k.type === 'swing') {
      a += k.amp * Math.sin(Math.PI * 2 * u);
    } else if (k.type === 'path') {
      const P = k.pts, L = k.len;
      let d = u * L[L.length - 1], i = 1;
      while (L[i] < d) i++;
      const p = P[i - 1], q = P[i % P.length], f = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
      x += p[0] + (q[0] - p[0]) * f;
      z += p[1] + (q[1] - p[1]) * f;
      if (k.face) a += Math.atan2(q[1] - p[1], q[0] - p[0]);
    }
  }
  out.x = x; out.y = y; out.z = z; out.a = a;
  return out;
}

// ---------- Compile: course data to fast lookup structures ----------

const compiled = new WeakMap();

function toSeg(w, y) {
  return {
    ax: w.a[0], az: w.a[1], bx: w.b[0], bz: w.b[1], r: w.r, ya: w.y ?? y(w.a[0], w.a[1]), yb: w.y ?? y(w.b[0], w.b[1]),
    lo: w.lo ?? -0.3, hi: w.h, e: w.e ?? 0.72, boost: w.boost || 0, when: w.when, brk: w.brk, kind: w.kind || 'wall'
  };
}

// Rails on outer edges, and hidden cliff walls where a floor drops to a lower floor.
// edges gets every outer edge, for the renderer.
function autoRails(floors, heightOf, doors, edges = []) {
  const segs = [];
  const probe = (f, x, z) => {
    let same = false, low = false, high = false;
    for (const g of floors) {
      if (g === f || !inPoly(g.poly, x, z) || (g.when && g.when !== f.when)) continue;
      const dy = heightOf(g, x, z) - heightOf(f, x, z);
      if (Math.abs(dy) < 0.2) same = true;
      else if (dy < 0 && dy > -1.4) low = true;
      else if (dy > 0 && dy < 0.7) high = true;
    }
    const door = doors.some((d) => (x - d[0]) ** 2 + (z - d[1]) ** 2 < d[2] * d[2]);
    return (same ? 0 : (f.rail === false || door || high ? 0 : 1) + (low ? 2 : 0) + 4);
  };
  for (const f of floors) {
    f.poly.forEach((a, i) => {
      const b = f.poly[(i + 1) % f.poly.length];
      const ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez);
      if (len < 1e-6) return;
      const ux = ex / len, uz = ez / len, nx = uz, nz = -ux; // outward for counterclockwise polygons
      const at = (d) => probe(f, a[0] + ux * d + nx * 0.06, a[1] + uz * d + nz * 0.06);
      const n = Math.max(2, Math.ceil(len / 0.1));
      let from = 0, code = at(1e-3);
      const emit = (to) => {
        if (code && to - from > 0.03) {
          const P = (d) => { const x = a[0] + ux * d, z = a[1] + uz * d; return [x, heightOf(f, x, z), z]; };
          edges.push({ a: P(from), b: P(to), nx, nz, f, open: !(code & 1) });
          for (const [bit, kind, r, lo, hi, off] of [[1, 'rail', RAIL_R, -0.2, RAIL_H, RAIL_R], [2, 'cliff', 0.05, -THICK, -0.05, -0.05]]) {
            if (!(code & bit)) continue;
            const p = (d) => [a[0] + ux * d + nx * off, a[1] + uz * d + nz * off];
            const A = p(from), B = p(to);
            segs.push({
              ax: A[0], az: A[1], bx: B[0], bz: B[1], r, lo, hi, e: f.railE ?? 0.72, boost: f.railBoost || 0, kind, when: f.when, brk: f.id,
              ya: heightOf(f, a[0] + ux * from, a[1] + uz * from), yb: heightOf(f, a[0] + ux * to, a[1] + uz * to), surf: f.surf
            });
          }
        }
        from = to;
      };
      for (let s = 1; s <= n; s++) {
        const d = Math.min((s / n) * len, len - 1e-3), c = at(d);
        if (c === code) continue;
        let lo = ((s - 1) / n) * len, hi = d;
        for (let q = 0; q < 10; q++) { const m = (lo + hi) / 2; if (at(m) === code) lo = m; else hi = m; }
        emit(hi);
        code = c;
      }
      emit(len);
    });
  }
  return segs;
}

export function compile(hole) {
  const hit = compiled.get(hole);
  if (hit) return hit;
  const bumps = hole.bumps || [], tmp = {};
  const height = (f, x, z) => planeAt(f, x, z) + (f.local ? 0 : bumpAt(bumps, x, z, tmp).h);
  const floors = (hole.floors || []).flat().map((f) => ({ ...f, S: SURF[f.surf] || SURF.stone }));
  // Highest floor at a point, for elements without an explicit height.
  const top = (x, z) => {
    let best = -Infinity;
    for (const f of floors) if (inPoly(f.poly, x, z, 0.05)) best = Math.max(best, height(f, x, z));
    return best === -Infinity ? 0 : best;
  };
  const doors = hole.doors || [];
  const edges = [];
  const segs = [...autoRails(floors, height, doors, edges), ...(hole.walls || []).flat().concat(hole.posts || []).map((w) => toSeg(w, top))];

  const movers = (hole.movers || []).map((m, i) => {
    const fl = (m.floors || []).flat().map((f) => ({ ...f, local: true, S: SURF[f.surf] || SURF.stone }));
    const ed = [];
    const sg = [...autoRails(fl, planeAt, m.doors || [], ed), ...(m.walls || []).flat().concat(m.posts || []).map((w) => toSeg(w, () => 0))];
    let reach = 0;
    for (const f of fl) for (const p of f.poly) reach = Math.max(reach, Math.hypot(p[0], p[1]));
    for (const s of sg) reach = Math.max(reach, Math.hypot(s.ax, s.az) + s.r, Math.hypot(s.bx, s.bz) + s.r);
    const motion = [].concat(m.motion || []).map((k) => {
      if (k.type !== 'path') return k;
      const len = [0];
      k.pts.forEach((p, j) => { const q = k.pts[(j + 1) % k.pts.length]; len.push(len[j] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
      return { ...k, len };
    });
    return { x: 0, y: 0, z: 0, a: 0, ...m, i, motion, floors: fl, segs: sg, edges: ed, reach: reach + R + 0.1 };
  });

  // Uniform grid over all static floors and segments.
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, yMin = 1e9;
  for (const f of floors) for (const p of f.poly) {
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
    yMin = Math.min(yMin, planeAt(f, p[0], p[1]));
  }
  x0 -= 2; z0 -= 2; x1 += 2; z1 += 2;
  const cs = 1.5, nx = Math.ceil((x1 - x0) / cs), nz = Math.ceil((z1 - z0) / cs);
  const cells = Array.from({ length: nx * nz }, () => ({ f: [], s: [] }));
  const put = (key, item, ax, az, bx, bz) => {
    for (let j = Math.max(0, Math.floor((az - z0) / cs)); j <= Math.min(nz - 1, Math.floor((bz - z0) / cs)); j++)
      for (let i = Math.max(0, Math.floor((ax - x0) / cs)); i <= Math.min(nx - 1, Math.floor((bx - x0) / cs)); i++) cells[j * nx + i][key].push(item);
  };
  floors.forEach((f, i) => {
    f.i = i;
    const xs = f.poly.map((p) => p[0]), zs = f.poly.map((p) => p[1]);
    f.cx = xs.reduce((a, b) => a + b) / xs.length; f.cz = zs.reduce((a, b) => a + b) / zs.length;
    put('f', f, Math.min(...xs) - 0.02, Math.min(...zs) - 0.02, Math.max(...xs) + 0.02, Math.max(...zs) + 0.02);
  });
  segs.forEach((s, i) => {
    s.i = i;
    const m = s.r + R + 0.05;
    put('s', s, Math.min(s.ax, s.bx) - m, Math.min(s.az, s.bz) - m, Math.max(s.ax, s.bx) + m, Math.max(s.az, s.bz) + m);
  });
  const none = { f: [], s: [] };
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / cs), j = Math.floor((z - z0) / cs);
    return i < 0 || j < 0 || i >= nx || j >= nz ? none : cells[j * nx + i];
  };

  const [cx, cz, cy] = hole.cup;
  const C = {
    hole, floors, segs, edges, movers, bumps, height, top, cell, bounds: [x0, z0, x1, z1], yMin,
    cup: { x: cx, z: cz, y: cy ?? top(cx, cz) },
    fields: (hole.fields || []).map((f) => ({ y0: -99, y1: 99, ...f })),
    carries: (hole.carries || []).map((c) => {
      const len = [0];
      for (let j = 1; j < c.path.length; j++) len.push(len[j - 1] + Math.hypot(...c.path[j].map((v, q) => v - c.path[j - 1][q])));
      return { r: 0.6, y: top(c.at[0], c.at[1]), ...c, len };
    }),
    portals: (hole.portals || []).flatMap((p) => {
      const A = { r: 0.6, ...p, ya: p.a[2] ?? top(p.a[0], p.a[1]), yb: p.b[2] ?? top(p.b[0], p.b[1]) };
      return p.two ? [A, { ...A, a: p.b, b: p.a, ya: A.yb, yb: A.ya, out: p.back ?? p.out, isBack: true }] : [A];
    }),
    pads: (hole.pads || []).map((p) => ({ y: top(p.x, p.z), ...p })),
    switches: (hole.switches || []).map((p) => ({ y: top(p.x, p.z), ...p })),
    strikes: hole.strikes || [],
    coins: (hole.coins || []).map((c) => ({ x: c[0], z: c[1], y: c[2] ?? top(c[0], c[1]), v: c[3] || 1 })), // v: worth
    killY: hole.killY ?? yMin - 6,
    nav: new Map()
  };
  compiled.set(hole, C);
  return C;
}

// Outer edges where a ball can fall: no wall, and no floor close below. The renderer marks them.
// when: a floor beside the edge comes or goes with a flag, so the edge is open only at that time.
export function fallEdges(C) {
  const out = [];
  for (const e of C.edges) {
    if (!e.open) continue;
    const x = (e.a[0] + e.b[0]) / 2 + e.nx * 0.2, z = (e.a[2] + e.b[2]) / 2 + e.nz * 0.2, y = (e.a[1] + e.b[1]) / 2;
    const next = C.floors.filter((f) => f !== e.f && !f.S.hazard && inPoly(f.poly, x, z) && Math.abs(C.height(f, x, z) - y) < 1.4);
    if (next.some((f) => !f.when || f.when === e.f.when)) continue;
    const w = next[0]?.when, when = w ? (w[0] === '!' ? w.slice(1) : `!${w}`) : e.f.when, len = Math.hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]);
    // A gate can close the edge at the same time.
    const shut = C.segs.some((s) => !['rail', 'cliff'].includes(s.kind) && !s.brk && (!s.when || s.when === when) && Math.hypot(s.bx - s.ax, s.bz - s.az) > len * 0.8 && segDist(s, x, z) < 0.1);
    if (!shut) out.push({ e, when });
  }
  return out;
}

export function liquidLevel(hole, t, flags) {
  const q = hole.liquid;
  if (!q) return -Infinity;
  if (!q.rise || !has(flags, q.rise.when)) return q.y;
  return q.y + (q.rise.to - q.y) * smooth(clamp((t - flags[q.rise.when]) / (q.rise.dur || 3), 0, 1));
}

// ---------- Hole state ----------

export function newHole(hole, players) {
  const C = compile(hole), [sx, sz, a = Math.PI / 2] = hole.spawn;
  const c = Math.cos(a), s = Math.sin(a);
  return {
    t: 0, round: 1, flags: {}, broken: {}, uses: {}, taken: [], extras: [], finished: 0,
    balls: Array.from({ length: players }, (_, i) => {
      const side = players === 2 ? i * 0.84 - 0.42 : ((i % 3) - 1) * 0.7, back = -Math.floor(i / 3) * 0.7;
      const x = sx + c * back - s * side, z = sz + s * back + c * side;
      const y = C.top(x, z) + R;
      return { x, y, z, done: 0, homes: [[x, y, z]] };
    })
  };
}

// ---------- Spawn area: before the first shot, every player puts the ball down in this area ----------

export const AREA = { side: 1.5, back: 1.2, front: 0.8, step: 0.1 };
const spawnCache = new WeakMap();
/** All places of the spawn area, on a fine grid: safe floor around the start, away from walls and edges. */
export function spawnSpots(hole) {
  let out = spawnCache.get(hole);
  if (out) return out;
  const C = compile(hole), [sx, sz, a = Math.PI / 2] = hole.spawn, c = Math.cos(a), s = Math.sin(a), y0 = C.top(sx, sz), n = (v) => Math.round(v / AREA.step);
  const floorAt = (x, z) => C.floors.some((f) => !f.S.hazard && !f.when && !f.weak && inPoly(f.poly, x, z) && Math.abs(C.height(f, x, z) - y0) < 0.5);
  const walls = C.segs.filter((w) => isOn(w, {})), things = [...C.portals.flatMap((p) => [p.a, p.b]), ...C.pads.map((p) => [p.x, p.z]), ...C.carries.map((q) => q.at), ...C.switches.map((p) => [p.x, p.z])];
  const ok = (x, z) => floorAt(x, z) && Math.abs(C.top(x, z) - y0) < 0.5 && walls.every((w) => segDist(w, x, z) > R + 0.07) && things.every((p) => Math.hypot(p[0] - x, p[1] - z) > 1)
    && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => { const ex = x + Math.cos(k * 0.7854) * 0.3, ez = z + Math.sin(k * 0.7854) * 0.3; return floorAt(ex, ez) || walls.some((w) => segDist(w, ex, ez) < 0.16); });
  const grid = new Map();
  for (let i = -n(AREA.back); i <= n(AREA.front); i++) for (let j = -n(AREA.side); j <= n(AREA.side); j++) {
    const u = i * AREA.step, v = j * AREA.step, x = sx + c * u - s * v, z = sz + s * u + c * v;
    if (ok(x, z)) grid.set(`${i},${j}`, { i, j, x, z, y: C.top(x, z) });
  }
  // Only the part around the start: a wall can cut the rest off.
  const seen = new Set(), next = [[...grid.values()].reduce((m, p) => (p.i * p.i + p.j * p.j < m.i * m.i + m.j * m.j ? p : m))];
  while (next.length) { const p = next.pop(), k = `${p.i},${p.j}`; if (seen.has(k)) continue; seen.add(k); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = grid.get(`${p.i + di},${p.j + dj}`); if (q) next.push(q); } }
  out = [...grid.values()].filter((p) => seen.has(`${p.i},${p.j}`));
  spawnCache.set(hole, out);
  return out;
}

const nearest = (spots, x, z) => spots.reduce((m, p) => ((p.x - x) ** 2 + (p.z - z) ** 2 < (m.x - x) ** 2 + (m.z - z) ** 2 ? p : m));
/** The place of the spawn area that is closest to a point. */
export const spawnSpot = (hole, x, z) => { const p = nearest(spawnSpots(hole), x, z); return { x: p.x, z: p.z }; };

/** Put all balls on the places that the players chose ({ x, z } or null for the standard place). Balls that are too close move a little apart. */
export function placeBalls(hole, st, at) {
  const spots = spawnSpots(hole), gap = R * 2 + 0.06, p = st.balls.map((b, i) => ({ x: at[i]?.x ?? b.x, z: at[i]?.z ?? b.z }));
  for (let n = 0; n < 30; n++) for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    let dx = p[j].x - p[i].x, dz = p[j].z - p[i].z, d = Math.sqrt(dx * dx + dz * dz);
    if (d >= gap) continue;
    if (d < 0.001) { dx = j % 2 ? 1 : 0; dz = j % 2 ? 0 : 1; d = 1; }
    const k = (gap + 0.01 - (d === 1 ? 0 : d)) / 2 / d; p[i].x -= dx * k; p[i].z -= dz * k; p[j].x += dx * k; p[j].z += dz * k;
  }
  const done = [], clear = (s) => done.every((o) => (o.x - s.x) ** 2 + (o.z - s.z) ** 2 >= (R * 2 + 0.01) ** 2);
  p.forEach((q, i) => {
    const b = st.balls[i], own = { x: b.x, z: b.z, y: b.y - R }; // a player without a choice stays exactly at the standard place when it is free
    if (!at[i] && q.x === b.x && q.z === b.z && clear(own)) return done.push(own);
    const free = spots.filter(clear); done.push(nearest(free.length ? free : spots, q.x, q.z));
  });
  return { ...st, balls: st.balls.map((b, i) => { const { x, z, y } = done[i]; return { ...b, x, y: y + R, z, homes: [[x, y + R, z]] }; }) };
}

// Set the event flag when its round starts. Returns the event, or null.
export function startEvent(hole, st) {
  const e = hole.event;
  if (!e || st.round !== (e.round || 3) || has(st.flags, e.flag)) return null;
  st.flags[e.flag] = st.t;
  st.eventRound = st.round;
  return e;
}

export const AIM_TIME = 20; // seconds, for the room and the timer ring
// The reveal shows each card, then all aims with a countdown. Seconds.
export const REVEAL = { card: 1.5, fast: 1, pan: 0.9, count: 3 };
export const revealTimes = (cards) => { const card = cards > 3 ? REVEAL.fast : REVEAL.card; return { card, cards: cards * card, total: cards * card + REVEAL.pan + REVEAL.count }; };

// A wall may not cover the hole. Move it just far enough to the side.
function beside(cup, x, z, a) {
  const c = Math.cos(a), s = Math.sin(a), along = clamp((cup.x - x) * c + (cup.z - z) * s, -WALL_LEN / 2, WALL_LEN / 2);
  const dx = x + c * along - cup.x, dz = z + s * along - cup.z, d = Math.hypot(dx, dz), need = CUP_R + 0.18 + R * 2;
  if (d >= need) return { x, z };
  return d > 0.01 ? { x: x + (dx / d) * (need - d), z: z + (dz / d) * (need - d) } : { x: x - s * need, z: z + c * need };
}

/** Cards of one round in the order in which they take effect. The simulation and the reveal use the same list. */
export function cardPlan(hole, st, shots) {
  const n = st.balls.length, [x0, z0, x1, z1] = compile(hole).bounds, played = [], plan = [];
  for (let k = 0; k < n; k++) { const i = (k + st.round) % n; if (shots[i]?.card && !st.balls[i].done) played.push([i, shots[i].card]); }
  played.sort((p, q) => CARD_ORDER.indexOf(p[1].id) - CARD_ORDER.indexOf(q[1].id));
  // Cermin: Pusing and Bom go back to their owner (back). Tukar and Rantai do nothing (fail).
  const mirror = new Set(played.filter((p) => p[1].id === 'cermin').map((p) => p[0])), at = st.balls.map(({ x, z }) => ({ x, z }));
  for (const [i, c] of played) {
    const e = { b: i, id: c.id }, until = st.round + 1;
    if (CARDS[c.id].aim === 'rival') {
      if (!st.balls[c.to] || c.to === i || st.balls[c.to].done) continue;
      e.to = c.to;
      if (mirror.has(c.to)) e[c.id === 'pusing' ? 'back' : 'fail'] = true;
      else if (c.id === 'tukar') [at[i], at[c.to]] = [at[c.to], at[i]];
    }
    if (c.id === 'pusing') {
      const r = rng(Math.round(st.t * 1000) + st.round * 7919 + i * 101 + c.to * 13);
      e.hit = e.back ? i : c.to; e.turn = (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.45); // 20 to 46 degrees
    }
    if (c.x !== undefined) { e.x = clamp(c.x, x0, x1); e.z = clamp(c.z, z0, z1); }
    if (c.id === 'tembok') {
      // Without an angle from the player, the wall stands across the way to the hole.
      const a = c.a ?? navDir(hole, st, e.x, e.z) + Math.PI / 2;
      Object.assign(e, beside(compile(hole).cup, e.x, e.z, a));
      e.extra = { type: 'tembok', x: e.x, z: e.z, a, until };
    }
    if (c.id === 'es') e.extra = { type: 'es', x: e.x, z: e.z, r: ES_R, until };
    if (c.id === 'bom' && [...mirror].some((m) => m !== i && Math.hypot(at[m].x - e.x, at[m].z - e.z) < BOMB_R)) Object.assign(e, at[i], { back: true });
    plan.push(e);
  }
  return plan;
}

// The event is a simulation without shots. It starts at the time of the event flag.
const inEvent = (hole, st) => Boolean(hole.event) && st.t === st.flags[hole.event.flag];

/** A scheduled explosion runs in one round: rd 0 is the event, 1 is the round after the event round. Without rd it runs every time. */
export const strikeOn = (hole, s, st) => isOn({ when: s.when || hole.event?.flag }, st.flags) && (s.rd === undefined || (s.rd === st.round - st.eventRound && (s.rd > 0 || inEvent(hole, st))));

export function cleanShot(raw, player) {
  if (!raw || typeof raw !== 'object') return null;
  const [a, p, d] = [raw.a, raw.p, raw.d ?? 0].map((v) => (typeof v === 'number' ? v : NaN));
  if (![a, p, d].every(Number.isFinite)) return null;
  const shot = { a: a % (Math.PI * 2), p: clamp(p, 0.04, 1), d: Math.round(clamp(d, 0, MAX_DELAY) * 10) / 10 };
  if (Number.isFinite(raw.at?.x) && Number.isFinite(raw.at?.z)) shot.at = { x: raw.at.x, z: raw.at.z };
  const c = raw.card;
  if (c && Object.hasOwn(CARDS, c.id) && player.cards.includes(c.id)) {
    const kind = CARDS[c.id].aim;
    if (kind === 'self') shot.card = { id: c.id };
    if (kind === 'spot' && Number.isFinite(c.x) && Number.isFinite(c.z)) shot.card = { id: c.id, x: c.x, z: c.z, ...(c.id === 'tembok' && Number.isFinite(c.a) ? { a: c.a % (Math.PI * 2) } : {}) };
    if (kind === 'rival' && Number.isInteger(c.to)) shot.card = { id: c.id, to: c.to };
  }
  return shot;
}

// ---------- Simulation ----------

const TICK = 1 / 60; // replay time unit
const EPS = 0.011; // replay path tolerance

function recorder() {
  // Each path is [t, x, y, z, dt, dx, dy, dz, ...]. Time is in ticks, distance in centimeters.
  const paths = [];
  const push = (r, s) => {
    const q = [s[0], Math.round(s[1] * 100), Math.round(s[2] * 100), Math.round(s[3] * 100)];
    if (r.last) r.out.push(q[0] - r.last[0], q[1] - r.last[1], q[2] - r.last[2], q[3] - r.last[3]);
    else r.out.push(...q);
    r.last = q; r.key = s; r.wait = [];
  };
  return {
    paths,
    add(i, tick, b, force) {
      const r = (paths[i] ||= { out: [], last: null, key: null, wait: [] });
      const s = [tick, b.x, b.y, b.z];
      if (!r.last) return push(r, s);
      const prev = r.wait[r.wait.length - 1];
      if (prev) {
        const k = r.key, dt = s[0] - k[0];
        for (const w of r.wait) {
          const f = dt ? (w[0] - k[0]) / dt : 1;
          if (Math.abs(k[1] + (s[1] - k[1]) * f - w[1]) + Math.abs(k[2] + (s[2] - k[2]) * f - w[2]) + Math.abs(k[3] + (s[3] - k[3]) * f - w[3]) > EPS) {
            push(r, prev);
            break;
          }
        }
      }
      if (force) push(r, s); else r.wait.push(s);
    },
    end() {
      return paths.map((r) => {
        if (r.wait.length) push(r, r.wait[r.wait.length - 1]);
        return r.out;
      });
    }
  };
}

export const mass = (b) => (b.heavy ? 5 : 1);

/**
 * Simulate one round.
 * st: hole state (not changed). shots: one entry per ball, or null.
 * opts.only: simulate one ball alone, without a replay (bots and aim preview).
 * opts.limit: stop at this time. opts.minT: run at least this long. opts.trace: called on each step.
 * Returns { st, replay, gains }.
 */
export function simulate(hole, st, shots, opts = {}) {
  const C = compile(hole), long = hole.long || 0, { only = -1, limit = MAX_T + long, minT = 0, trace } = opts;
  const rec = only < 0 && !opts.fast ? recorder() : null;
  const t0 = st.t, flags = { ...st.flags }, broken = { ...st.broken }, uses = { ...st.uses };
  const events = [], taken = new Set(st.taken), timers = {};
  const gains = st.balls.map(() => ({ points: 0, coins: 0, knocks: 0, sunk: false, out: false }));
  const extras = st.extras.map((e) => ({ ...e }));
  let t = 0, tick = 0, finished = st.finished;
  const ev = rec ? (k, o) => events.push({ t: Math.round(t * 100) / 100, k, ...o }) : () => {};
  const gone = (el) => (el.brk && broken[el.brk]) || (el.id && broken[el.id]);

  const balls = st.balls.map((b, i) => ({
    i, x: b.x, y: b.y, z: b.z, vx: 0, vy: 0, vz: 0, live: !b.done && (only < 0 || only === i), out: false, sunk: false,
    ground: null, mover: null, floor: null, cool: 0, launched: !shots[i], ax: b.x, az: b.z, still: 0, by: -1, byT: -9, carry: null
  }));

  const mv = C.movers.map((m) => ({ m, on: false, p: pose(m, t0, flags), q: {}, c: 1, s: 0 }));
  const tilts = new Map();
  for (const f of C.floors) if (f.tilt) tilts.set(f, { sx: 0, sz: 0, tx: 0, tz: 0 });

  const refresh = () => {
    for (const s of C.segs) s.off = !isOn(s, flags) || !!gone(s);
    for (const f of C.floors) f.off = !isOn(f, flags) || !!gone(f);
    for (const o of mv) o.on = isOn(o.m, flags) && !gone(o.m);
  };
  refresh();

  const breakId = (id, x, z) => {
    if (broken[id]) return;
    broken[id] = 1;
    refresh();
    ev('break', { id, x, z });
  };

  const crash = (e) => { e.until = 0; ev('break', { id: 'tembok', x: e.x, z: e.z }); };

  // safe: balls that the blast does not move
  function explode(x, z, r, power, owner, dist = r, safe = []) {
    for (const s of C.segs) {
      if (!s.brk || s.off || s.kind === 'rail') continue;
      if (segDist(s, x, z) < dist) breakId(s.brk, (s.ax + s.bx) / 2, (s.az + s.bz) / 2);
    }
    for (const f of C.floors) if (f.weak && f.id && !f.off && (inPoly(f.poly, x, z) || Math.hypot(f.cx - x, f.cz - z) < r * 0.8)) breakId(f.id, f.cx, f.cz);
    for (const e of extras) if (e.type === 'tembok' && e.until >= st.round && Math.hypot(e.x - x, e.z - z) < r) crash(e);
    for (const b of balls) {
      if (!b.live || safe.includes(b.i)) continue;
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      const k = (power * (1.25 - d / r)) / (b.heavy ? 2.5 : 1), n = d || 1;
      b.vx += ((d ? dx : 1) / n) * k; b.vz += (dz / n) * k; b.vy += k * 0.28; b.ground = null; b.y += 0.05;
      if (owner >= 0 && owner !== b.i) { b.by = owner; b.byT = t; }
    }
  }

  // ---- Cards, in the documented order ----
  const ropes = [], plan = cardPlan(hole, st, shots), mirrors = plan.filter((c) => c.id === 'cermin').map((c) => c.b);
  for (const c of plan) {
    const i = c.b, b = balls[i], { x, z } = c;
    if (c.fail) { ev('card', { b: i, id: c.id, to: c.to, fail: 1 }); continue; }
    if (c.id === 'tukar') {
      const o = balls[c.to];
      for (const k of ['x', 'y', 'z']) [b[k], o[k]] = [o[k], b[k]];
      ev('card', { b: i, id: c.id, to: c.to, x: b.x, z: b.z });
      continue;
    }
    ev('card', { b: i, id: c.id, ...(c.to === undefined ? {} : { to: c.to }), ...(c.back ? { back: 1 } : {}), ...(x === undefined ? {} : { x: +x.toFixed(2), z: +z.toFixed(2) }) });
    if (c.extra) extras.push({ ...c.extra });
    else if (c.id === 'bom') { b.bombs = 1; ev('boom', { x, z, r: BOMB_R }); explode(x, z, BOMB_R, 9, i, BOMB_R, c.back ? mirrors : []); }
    else if (c.id === 'hantu') b.ghost = true;
    else if (c.id === 'berat') b.heavy = true;
    else if (c.id === 'magnet') b.magnet = true;
    else if (c.id === 'lompat') b.hop = true;
    else if (c.id === 'kentut') b.gas = true;
    else if (c.id === 'copet') b.thief = [];
    else if (c.id === 'pusing') balls[c.hit].turn = (balls[c.hit].turn || 0) + c.turn;
    else if (c.id === 'rantai') { const o = balls[c.to]; ropes.push({ owner: i, a: b, b: o, len: Math.max(1, Math.hypot(b.x - o.x, b.z - o.z)) + 0.4 }); }
  }
  const slicks = extras.filter((e) => e.type === 'es');
  const blocks = extras.filter((e) => e.type === 'tembok').map((e) => {
    const c = Math.cos(e.a) * WALL_LEN / 2, s = Math.sin(e.a) * WALL_LEN / 2, y = C.top(e.x, e.z);
    return { e, ax: e.x - c, az: e.z - s, bx: e.x + c, bz: e.z + s, r: 0.18, ya: y, yb: y, lo: -0.3, hi: 0.9, kind: 'tembok', boost: 0 };
  }).map((s) => ({ ...s, card: s.e, e: 0.72 }));
  const strikes = C.strikes.filter((s) => strikeOn(hole, s, st)).map((s) => ({ ...s })), cinema = inEvent(hole, st) ? 1 : 0;

  for (const b of balls) { b.ax = b.x; b.az = b.z; }

  // ---- Contacts ----
  const bump = {}, near = { x: 0, z: 0, u: 0 };

  function segHit(b, s, vwx, vwz, isMover) {
    const ex = s.bx - s.ax, ez = s.bz - s.az, L = ex * ex + ez * ez;
    const u = L ? clamp(((b.x - s.ax) * ex + (b.z - s.az) * ez) / L, 0, 1) : 0;
    let dx = b.x - (s.ax + ex * u), dz = b.z - (s.az + ez * u);
    const rr = R + s.r, d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return false;
    const base = s.ya + (s.yb - s.ya) * u;
    if (b.y - R * 0.85 > base + s.hi || b.y + R < base + s.lo) return false;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { d = 1; const l = Math.sqrt(L) || 1; dx = L ? -ez / l : 1; dz = L ? ex / l : 0; } else { dx /= d; dz /= d; }
    const pen = d === 1 && d2 < 1e-12 ? rr : rr - d;
    const push = isMover ? Math.min(pen, 0.2) : pen;
    b.x += dx * push; b.z += dz * push;
    const vn = (b.vx - vwx) * dx + (b.vz - vwz) * dz;
    if (vn < 0) {
      const hit = -vn;
      if (s.brk && s.kind !== 'rail' && hit * (b.heavy ? 1.8 : 1) > 8) {
        breakId(s.brk, (s.ax + s.bx) / 2, (s.az + s.bz) / 2);
        b.vx *= 0.7; b.vz *= 0.7;
        return true;
      }
      let e = hit < 0.6 ? 0 : s.e;
      let out = hit * e;
      if (s.boost && hit > 0.3) out = Math.max(out, s.boost);
      b.vx += dx * (hit + out); b.vz += dz * (hit + out);
      if (hit > 1.1) ev(s.boost ? 'bounce' : 'wall', { b: b.i, v: Math.round(hit * 10) / 10, m: s.kind });
      return true;
    }
    return true;
  }

  const surfaceOf = (b) => {
    for (const e of slicks) if ((b.x - e.x) ** 2 + (b.z - e.z) ** 2 < e.r * e.r) return SURF.ice;
    return b.floor.S;
  };

  function lose(b, kind) {
    b.live = false; b.out = true; b.vx = b.vy = b.vz = 0;
    gains[b.i].out = true;
    ev(kind, { b: b.i, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2) });
    if (b.by >= 0 && t - b.byT < KNOCK_MEMORY) {
      gains[b.by].points += KNOCK_BONUS; gains[b.by].knocks++;
      ev('knock', { b: b.by, on: b.i });
    }
  }

  const calm = () => clamp(1 - (t - CALM_T - long), 0, 1);

  function stepBall(b) {
    // Carried by a cannon, a wheel, or a crane.
    if (b.carry) {
      const c = b.carry, u = clamp((t - b.carryT) / c.time, 0, 1), d = (c.linear ? u : smooth(u)) * c.len[c.len.length - 1];
      let i = 1;
      while (i < c.len.length - 1 && c.len[i] < d) i++;
      const p = c.path[i - 1], q = c.path[i] || p, f = c.len[i] ? (d - c.len[i - 1]) / (c.len[i] - c.len[i - 1] || 1) : 0;
      b.x = p[0] + (q[0] - p[0]) * f; b.y = p[1] + (q[1] - p[1]) * f + R; b.z = p[2] + (q[2] - p[2]) * f;
      b.still = t; b.ax = b.x; b.az = b.z;
      if (u >= 1) {
        [b.vx, b.vy, b.vz] = c.out; b.carry = null; b.cool = t + 0.6;
        ev('release', { b: b.i, i: C.carries.indexOf(c) });
        rec?.add(b.i, tick, b, true);
      }
      return;
    }

    let fx = 0, fy = 0, fz = 0, grav = 1, belt = null;
    const c = calm();
    for (const f of C.fields) {
      if (!isOn(f, flags) || b.y < f.y0 || b.y > f.y1 || !inShape(f.shape, b.x, b.z)) continue;
      let k = c * (b.heavy ? 0.5 : 1);
      if (f.rev && has(flags, f.rev)) k = -k;
      if (f.pulse) {
        let u = (t0 + t) / f.pulse.period + (f.pulse.phase || 0);
        u -= Math.floor(u);
        k *= u < f.pulse.duty ? Math.min(1, 6 * Math.min(u, f.pulse.duty - u) / f.pulse.duty) : 0;
      }
      if (f.push) { fx += f.push[0] * k; fy += f.push[1] * k; fz += f.push[2] * k; }
      if (f.pull || f.swirl) {
        const dx = f.shape.x - b.x, dz = f.shape.z - b.z, d = Math.hypot(dx, dz) || 1;
        fx += ((f.pull || 0) * dx - (f.swirl || 0) * dz) / d * k;
        fz += ((f.pull || 0) * dz + (f.swirl || 0) * dx) / d * k;
      }
      if (f.grav !== undefined) grav = f.grav;
      if (f.belt) belt = [f.belt[0] * k, f.belt[1] * k];
    }
    if (b.magnet && b.launched) {
      const dx = C.cup.x - b.x, dz = C.cup.z - b.z, d = Math.hypot(dx, dz);
      if (d < 9 && b.vx * b.vx + b.vz * b.vz > 0.04) { const k = 4.5 / (d || 1); fx += dx * k; fz += dz * k; }
    }

    if (b.ground) {
      const S = surfaceOf(b), g = b.ground;
      const k = (G * grav * 0.7) / (1 + g.sx * g.sx + g.sz * g.sz);
      fx -= k * g.sx; fz -= k * g.sz;
      if (fy > G * grav) { b.ground = null; b.vy += fy * DT; }
      if (belt) {
        const dx = belt[0] - b.vx, dz = belt[1] - b.vz, d = Math.hypot(dx, dz), m = Math.min(d, 14 * DT);
        if (d > 1e-6) { b.vx += (dx / d) * m; b.vz += (dz / d) * m; }
      } else {
        const slow = 1 + Math.max(0, t - CALM_T - long - 1) * 2;
        const f = Math.sqrt(fx * fx + fz * fz), sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        const fr = (S.a * Math.max(0.4, grav) + S.k * sp) * slow;
        if (sp <= fr * DT * 1.5 && f <= S.a * slow) { b.vx = b.vz = 0; } else {
          b.vx += fx * DT; b.vz += fz * DT;
          const s2 = Math.sqrt(b.vx * b.vx + b.vz * b.vz), m = Math.min(1, (fr * DT) / (s2 || 1));
          b.vx -= b.vx * m; b.vz -= b.vz * m;
        }
      }
      if (b.ground) b.vy = b.vx * g.sx + b.vz * g.sz;
    } else {
      b.vx += fx * DT; b.vz += fz * DT; b.vy += (fy - G * grav) * DT;
    }

    const sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
    if (sp > SPEED_CAP) { b.vx *= SPEED_CAP / sp; b.vz *= SPEED_CAP / sp; }
    b.vy = clamp(b.vy, -18, SPEED_CAP); // a faster fall could pass through a floor in one step
    b.x += b.vx * DT; b.z += b.vz * DT; b.y += b.vy * DT;

    // Ride on a moving floor.
    if (b.mover) {
      const o = b.mover, { p, q } = o, dx = b.x - p.x, dz = b.z - p.z, da = q.a - p.a;
      const cx = Math.cos(da), sx = Math.sin(da);
      const mx = q.x + dx * cx - dz * sx - b.x, mz = q.z + dx * sx + dz * cx - b.z;
      b.x += mx; b.z += mz; b.y += q.y - p.y; b.ax += mx; b.az += mz;
    }

    // Moving walls first, static walls last, so a mover cannot push a ball through a static wall.
    for (const o of mv) {
      if (!o.on || !o.m.segs.length) continue;
      const { q, p } = o, rx = b.x - q.x, rz = b.z - q.z;
      if (rx * rx + rz * rz > o.m.reach * o.m.reach) continue;
      const lx = rx * o.c + rz * o.s, lz = -rx * o.s + rz * o.c;
      const da = (q.a - p.a) / DT, vx = (q.x - p.x) / DT - da * rz, vz = (q.z - p.z) / DT + da * rx;
      const l = { x: lx, y: b.y - q.y, z: lz, vx: b.vx * o.c + b.vz * o.s, vz: -b.vx * o.s + b.vz * o.c, heavy: b.heavy, i: b.i };
      const wx = vx * o.c + vz * o.s, wz = -vx * o.s + vz * o.c;
      let hit = false;
      for (const s of o.m.segs) hit = segHit(l, s, wx, wz, true) || hit;
      if (hit) {
        b.x = q.x + l.x * o.c - l.z * o.s; b.z = q.z + l.x * o.s + l.z * o.c;
        b.vx = l.vx * o.c - l.vz * o.s; b.vz = l.vx * o.s + l.vz * o.c;
      }
    }
    for (const s of blocks) {
      if (s.card.until < st.round) continue;
      const v = Math.abs(b.vz * Math.cos(s.card.a) - b.vx * Math.sin(s.card.a)); // only the speed toward the wall counts
      if (segHit(b, s, 0, 0, false) && v * (b.heavy ? 1.8 : 1) > 10.5) crash(s.card);
    }
    for (const s of C.cell(b.x, b.z).s) if (!s.off) segHit(b, s, 0, 0, false);

    // Floor support: the highest floor below the ball.
    let best = null, bh = -Infinity, bsx = 0, bsz = 0, bm = null;
    const feet = b.y - R + STEP;
    for (const f of C.cell(b.x, b.z).f) {
      if (f.off || !inPoly(f.poly, b.x, b.z)) continue;
      let h = planeAt(f, b.x, b.z), sx = f.sx, sz = f.sz;
      if (C.bumps.length) { bumpAt(C.bumps, b.x, b.z, bump); h += bump.h; sx += bump.sx; sz += bump.sz; }
      if (f.tilt) { const q = tilts.get(f); h += q.sx * (b.x - f.cx) + q.sz * (b.z - f.cz); sx += q.sx; sz += q.sz; }
      if (h <= feet && h > bh) { best = f; bh = h; bsx = sx; bsz = sz; bm = null; }
    }
    for (const o of mv) {
      if (!o.on || !o.m.floors.length) continue;
      const { q } = o, rx = b.x - q.x, rz = b.z - q.z;
      if (rx * rx + rz * rz > o.m.reach * o.m.reach) continue;
      const lx = rx * o.c + rz * o.s, lz = -rx * o.s + rz * o.c;
      for (const f of o.m.floors) {
        if (!inPoly(f.poly, lx, lz)) continue;
        const h = q.y + planeAt(f, lx, lz);
        if (h <= feet && h > bh) { best = f; bh = h; bsx = f.sx * o.c - f.sz * o.s; bsz = f.sx * o.s + f.sz * o.c; bm = o; }
      }
    }
    const was = b.ground;
    b.ground = null; b.mover = null;
    if (best) {
      const gap = b.y - R - bh, mvy = bm ? (bm.q.y - bm.p.y) / DT : 0;
      const rel = b.vy - (b.vx * bsx + b.vz * bsz) - mvy;
      if (gap <= 0 || (was && gap < 0.05 && rel < 0.6)) {
        if (!was && rel < -2.4) {
          b.y = bh + R; b.vy -= rel * 1.38; // bounce
          ev('land', { b: b.i, v: Math.round(-rel * 10) / 10 });
          rec?.add(b.i, tick, b, true);
        } else if (rel < 0.6 || gap <= 0) {
          b.y = bh + R; b.ground = { sx: bsx, sz: bsz }; b.floor = best; b.mover = bm;
          if (best.S.hazard) return lose(b, 'splash');
          touch(best);
        }
      }
    }
    if (b.y - R * 0.5 < liquidLevel(hole, t0 + t, flags)) return lose(b, 'splash');
    if (b.y < C.killY) return lose(b, 'fall');

    if (b.cool > t) return;
    const lowBall = b.y - R;
    for (const p of C.portals) {
      if (!isOn(p, flags) || Math.abs(lowBall - p.ya) > 0.6) continue;
      if ((b.x - p.a[0]) ** 2 + (b.z - p.a[1]) ** 2 > p.r * p.r) continue;
      rec?.add(b.i, tick, b, true);
      const sp = clamp(Math.hypot(b.vx, b.vz), 3, 12);
      b.x = p.b[0]; b.z = p.b[1]; b.y = p.yb + R + 0.02;
      b.vx = Math.cos(p.out) * sp; b.vz = Math.sin(p.out) * sp; b.vy = 0; b.ground = null; b.cool = t + 0.5;
      rec?.add(b.i, tick, b, true);
      ev('portal', { b: b.i, i: C.portals.indexOf(p) });
      return;
    }
    for (const c of C.carries) {
      if (!isOn(c, flags) || Math.abs(lowBall - c.y) > 0.5 || (b.x - c.at[0]) ** 2 + (b.z - c.at[1]) ** 2 > c.r * c.r) continue;
      if (c.every) { let u = (t0 + t + (c.phase || 0)) % c.every; if (u > c.open) continue; }
      if (t > MAX_T + long - c.time - 2 || t - (c.lastT ?? -9) < 0.35 && c.lastSim === events) continue;
      c.lastT = t; c.lastSim = events;
      b.carry = c; b.carryT = t; b.vx = b.vy = b.vz = 0; b.ground = null; b.mover = null;
      rec?.add(b.i, tick, b, true);
      ev('carry', { b: b.i, i: C.carries.indexOf(c) });
      return;
    }
    if (!b.ground) return;
    for (const p of C.pads) {
      if (!isOn(p, flags) || (b.x - p.x) ** 2 + (b.z - p.z) ** 2 > p.r * p.r || Math.abs(lowBall - p.y) > 0.3) continue;
      if (Math.hypot(b.vx, b.vz) < 0.5) continue;
      b.vy = p.up; b.vx *= p.keep ?? 1; b.vz *= p.keep ?? 1;
      if (p.v) { b.vx = p.v[0]; b.vz = p.v[1]; }
      b.ground = null; b.y += 0.06; b.cool = t + 0.25;
      rec?.add(b.i, tick, b, true);
      ev('pad', { b: b.i, i: C.pads.indexOf(p) });
      return;
    }
    for (const p of C.switches) {
      const inside = (b.x - p.x) ** 2 + (b.z - p.z) ** 2 < p.r * p.r && Math.abs(lowBall - p.y) < 0.4 && isOn(p, flags);
      const key = `on${C.switches.indexOf(p)}`;
      if (inside && !b[key]) {
        if (has(flags, p.flag) && p.mode !== 'on') delete flags[p.flag]; else flags[p.flag] ??= t0 + t;
        refresh();
        ev('switch', { b: b.i, i: C.switches.indexOf(p), on: has(flags, p.flag) });
      }
      b[key] = inside;
    }
  }

  const onFloor = new Map();
  function touch(f) {
    if (!f.crumble || f.off || timers[f.id] !== undefined) return;
    const seen = onFloor.get(f);
    // A ball that already rests on the piece does not count as a new use.
    if (t === 0 || (seen !== undefined && t - seen < 0.25)) { onFloor.set(f, t); return; }
    onFloor.set(f, t);
    uses[f.id] = (uses[f.id] || 0) + 1;
    if (uses[f.id] >= (f.uses || 1)) timers[f.id] = t + f.crumble;
    ev('crack', { id: f.id, x: f.cx, z: f.cz, n: uses[f.id] });
  }

  function cupCheck(b) {
    const dx = b.x - C.cup.x, dz = b.z - C.cup.z, d2 = dx * dx + dz * dz, r = CUP_R * (b.magnet ? 1.5 : 1);
    if (d2 > r * r || Math.abs(b.y - R - C.cup.y) > 0.35) return;
    if (b.vx * b.vx + b.vz * b.vz > CUP_SPEED * CUP_SPEED) return;
    b.live = false; b.sunk = true;
    b.x = C.cup.x; b.z = C.cup.z;
    const g = gains[b.i];
    g.sunk = true; g.at = t;
    g.points += POINTS[st.round - 1] || 0;
    if (!finished) { g.points += FIRST_BONUS; g.first = true; }
    finished++;
    ev('sink', { b: b.i, first: !!g.first });
    if (rec) { rec.add(b.i, tick, b, true); }
  }

  // Kentut: the balls behind the player fly away.
  function blow(b, a) {
    ev('gas', { b: b.i, a: Math.round(a * 100) / 100 });
    for (const o of balls) {
      const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz) || 1;
      if (o === b || !o.live || o.carry || d > GAS_R || (dx * Math.cos(a) + dz * Math.sin(a)) / d > 0.35 || Math.abs(o.y - b.y) > 1) continue;
      const k = (7.5 * (1.3 - d / GAS_R)) / (o.heavy ? 2.5 : 1);
      o.vx += (dx / d) * k; o.vz += (dz / d) * k; o.vy += k * 0.22; o.ground = null; o.y += 0.05; o.by = b.i; o.byT = t;
      rec?.add(o.i, tick, o, true);
    }
  }

  // Rantai: a rope between two balls. It pulls only when it is tight. It breaks when one ball is gone or jumps far away.
  function pull(q) {
    const { a, b, len } = q, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (!a.live || !b.live || a.carry || b.carry || d > len + 4) { q.cut = true; ev('snap', { b: a.i, c: b.i }); return; }
    if (d <= len) return;
    const nx = dx / d, nz = dz / d, im = 1 / (mass(a) + mass(b)), apart = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz, j = Math.max(0, apart) + Math.min(2.5, (d - len) * 6) * DT * 20;
    a.vx += nx * j * mass(b) * im; a.vz += nz * j * mass(b) * im; b.vx -= nx * j * mass(a) * im; b.vz -= nz * j * mass(a) * im;
    if (b.vx * nx + b.vz * nz < -0.5) { b.by = q.owner; b.byT = t; } // the owner drags the rival
  }

  function collide() {
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (!a.live || a.ghost || a.carry) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (!b.live || b.ghost || b.carry) continue;
        let dx = b.x - a.x, dz = b.z - a.z;
        const dy = b.y - a.y, d2 = dx * dx + dz * dz;
        if (d2 + dy * dy >= 4 * R * R) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-5) { dx = Math.cos(i + j); dz = Math.sin(i + j); } else { dx /= d; dz /= d; }
        const ma = mass(a), mb = mass(b), im = 1 / (ma + mb);
        const pen = Math.min(0.12, Math.sqrt(4 * R * R - dy * dy) - d);
        a.x -= dx * pen * mb * im; a.z -= dz * pen * mb * im;
        b.x += dx * pen * ma * im; b.z += dz * pen * ma * im;
        const va = a.vx * dx + a.vz * dz, vb = b.vx * dx + b.vz * dz, rel = va - vb;
        if (rel <= 0) continue;
        const k = rel * (rel > 0.5 ? 1.93 : 1) * im;
        a.vx -= k * mb * dx; a.vz -= k * mb * dz;
        b.vx += k * ma * dx; b.vz += k * ma * dz;
        // The faster ball gets the credit when the other one falls.
        if (Math.abs(va) > Math.abs(vb)) { b.by = a.i; b.byT = t; } else { a.by = b.i; a.byT = t; }
        if (rel > 0.8) {
          ev('clack', { b: a.i, c: b.i, v: Math.round(rel * 10) / 10 });
          for (const [p, q] of [[a, b], [b, a]]) if (p.thief && !p.thief.includes(q.i)) { p.thief.push(q.i); (gains[p.i].steals ||= []).push(q.i); ev('steal', { b: p.i, on: q.i }); }
          rec?.add(a.i, tick, a, true); rec?.add(b.i, tick, b, true);
        }
      }
    }
  }

  // ---- Main loop ----
  if (rec) for (const b of balls) if (!st.balls[b.i].done) rec.add(b.i, 0, b, true);
  const steps = Math.round(limit / DT);
  for (let step = 0; step < steps; step++) {
    t = step * DT;
    tick = Math.round(t / TICK);
    const now = t0 + t + DT;
    for (const o of mv) {
      const p = o.p; o.p = o.q; o.q = p;
      if (step === 0) pose(o.m, t0, flags, o.p);
      pose(o.m, now, flags, o.q);
      o.c = Math.cos(o.q.a); o.s = Math.sin(o.q.a);
    }
    for (const s of strikes) {
      if (s.done || t < s.t) continue;
      s.done = true;
      ev('strike', { x: s.x, z: s.z, r: s.r });
      explode(s.x, s.z, s.r, s.power ?? 7, -1);
    }
    for (const id in timers) if (t >= timers[id]) {
      delete timers[id];
      const f = C.floors.find((q) => q.id === id);
      breakId(id, f.cx, f.cz);
    }
    let tilting = false;
    for (const [f, q] of tilts) {
      q.tx = q.tz = 0;
      for (const b of balls) if (b.live && (step ? b.ground && b.floor === f : inPoly(f.poly, b.x, b.z) && Math.abs(b.y - R - f.y) < 1.5)) { q.tx += b.x - f.cx; q.tz += b.z - f.cz; }
      const l = Math.hypot(q.tx, q.tz), k = l ? Math.min(f.tilt.max, l * f.tilt.k) / l : 0, w = step === 0 ? 1 : 3 * DT;
      const ex = -q.tx * k - q.sx, ez = -q.tz * k - q.sz;
      q.sx += ex * w; q.sz += ez * w;
      if (step && l && Math.abs(ex) + Math.abs(ez) > 0.01) tilting = true; // the floor still moves under a ball
    }
    for (const b of balls) {
      if (!b.live) continue;
      if (!b.launched && t >= shots[b.i].d) {
        b.launched = true;
        const s = shots[b.i];
        if (!b.carry) {
          const v = s.p * SHOT_SPEED * (b.gas ? 1.25 : 1), a = s.a + (b.turn || 0);
          b.vx += Math.cos(a) * v; b.vz += Math.sin(a) * v;
          if (b.gas) blow(b, a);
          if (b.hop) { b.vy = 6.6; b.ground = null; b.y += 0.06; }
          b.shot = true;
          ev('shot', { b: b.i, p: Math.round(s.p * 100) / 100, ...(b.hop ? { hop: 1 } : {}) });
          rec?.add(b.i, tick, b, true);
        }
      }
      const vx = b.vx, vz = b.vz;
      stepBall(b);
      if (b.live && !b.carry) cupCheck(b);
      if (rec && b.live && (b.vx - vx) ** 2 + (b.vz - vz) ** 2 > 0.6) rec.add(b.i, tick, b, true);
    }
    if (only < 0) { collide(); for (const q of ropes) if (!q.cut) pull(q); }
    // Coins
    for (let i = 0; i < C.coins.length; i++) {
      if (taken.has(i)) continue;
      const c = C.coins[i];
      for (const b of balls) if (b.live && (b.x - c.x) ** 2 + (b.z - c.z) ** 2 < 0.36 && Math.abs(b.y - R - c.y) < 0.8) {
        taken.add(i); gains[b.i].coins += c.v;
        ev('coin', { b: b.i, i, v: c.v });
        break;
      }
    }
    let busy = t < minT || tilting || Object.keys(timers).length > 0 || strikes.some((s) => !s.done);
    for (const b of balls) {
      if (!b.live) continue;
      const dx = b.x - b.ax, dz = b.z - b.az;
      if (dx * dx + dz * dz > 0.0012 || !b.ground) { b.ax = b.x; b.az = b.z; b.still = t; }
      if (!b.launched || b.carry || t - b.still < 0.4) busy = true;
      if (rec && step % 2 === 0) rec.add(b.i, tick, b, false);
    }
    trace?.(t, balls, mv);
    if (!busy) break;
  }

  // ---- New state ----
  const next = { ...st, t: t0 + t + DT, flags, broken, uses, taken: [...taken], finished };
  next.extras = extras.filter((e) => e.until > st.round - cinema); // the event does not use up a round
  const supported = (h) => {
    if (h[1] - R < liquidLevel(hole, next.t + 9, flags)) return false;
    return C.floors.some((f) => isOn(f, flags) && !(f.id && broken[f.id]) && !f.S.hazard && inPoly(f.poly, h[0], h[2], 0) && Math.abs(C.height(f, h[0], h[2]) + R - h[1]) < 0.4);
  };
  next.balls = st.balls.map((old, i) => {
    const b = balls[i];
    if (old.done || (only >= 0 && only !== i)) return old;
    const homes = old.homes;
    if (b.sunk) return { ...old, x: b.x, y: b.y, z: b.z, done: st.round, sunkT: Math.round(g2(gains[i].at) * 100) / 100 };
    if (b.live && (b.ground || b.carry)) {
      const p = [round3(b.x), round3(b.y), round3(b.z)];
      return { ...old, x: p[0], y: p[1], z: p[2], homes: b.mover ? homes : [...homes.slice(-3), p] };
    }
    // Lost ball: go back to the last resting place that still exists.
    let list = [...homes];
    while (list.length > 1 && !supported(list[list.length - 1])) list.pop();
    let h = list[list.length - 1];
    if (!supported(h)) h = safeSpot(C, next, h);
    return { ...old, x: h[0], y: h[1], z: h[2], homes: [h] };
  });
  if (only >= 0) return { st: next, gains, end: balls[only], t };

  const dur = t + DT;
  const sink = events.find((e) => e.k === 'sink');
  const slow = sink ? [Math.max(0, +(sink.t - 0.45).toFixed(2)), +(sink.t + 0.15).toFixed(2)] : null;
  return { st: next, gains, replay: rec ? { t0, dur: Math.round(dur * 100) / 100, round: st.round, paths: rec.end(), events, slow } : null };
}

const g2 = (v) => v || 0;
const round3 = (v) => Math.round(v * 1000) / 1000;

function segDist(s, x, z) {
  const ex = s.bx - s.ax, ez = s.bz - s.az, L = ex * ex + ez * ez;
  const u = L ? clamp(((x - s.ax) * ex + (z - s.az) * ez) / L, 0, 1) : 0;
  return Math.hypot(x - s.ax - ex * u, z - s.az - ez * u) - s.r;
}

// Nearest safe floor point when every earlier resting place is gone.
function safeSpot(C, st, h) {
  const N = navField(C.hole, st);
  let best = null, bd = 1e9;
  for (const q of N.nodes) {
    if (q.cost === Infinity || q.mover) continue;
    const d = Math.hypot(q.x - h[0], q.z - h[2]);
    if (d < bd) { bd = d; best = q; }
  }
  return best ? [best.x, best.y + R, best.z] : h;
}

// ---------- Replay reading (client) ----------

// The best-shot replay takes longer than the simulation, because it has slow motion near the hole. The roll has none.
export const SLOW_RATE = 0.35;
export const playTime = (r) => r.dur + (r.slow ? (r.slow[1] - r.slow[0]) * (1 / SLOW_RATE - 1) : 0);

export function decodePath(p) {
  const out = [];
  let q = null;
  for (let i = 0; i < p.length; i += 4) {
    q = q ? [q[0] + p[i], q[1] + p[i + 1], q[2] + p[i + 2], q[3] + p[i + 3]] : p.slice(0, 4);
    out.push([q[0] * TICK, q[1] / 100, q[2] / 100, q[3] / 100]);
  }
  return out;
}

// Velocity at both ends of each part of a decoded path. Rolling changes the speed smoothly. A hit is a corner.
function slopes(path) {
  const n = path.length - 1, dt = path.slice(1).map((b, i) => b[0] - path[i][0]), size = (v) => Math.hypot(...v);
  // The floor plane and the height are separate: a bounce on the floor does not change the speed over the ground.
  return [[1, 3], [2]].map((axes) => {
    const v = dt.map((d, i) => axes.map((k) => (d > 0 ? (path[i + 1][k] - path[i][k]) / d : 0)));
    const at = path.map((_, j) => {
      if (j === 0 || j === n || !(dt[j - 1] > 0) || !(dt[j] > 0)) return null;
      const a = v[j - 1], b = v[j], mean = (dt[j - 1] + dt[j]) / 2;
      if (size(a.map((q, k) => q - b[k])) > (axes.length === 2 ? 12 * mean + 0.3 : 30 * mean + 0.5)) return null;
      if (size(a) < 0.05 || size(b) < 0.05) return a.map(() => 0); // the ball stops or starts to roll here
      return a.map((q, k) => (q * dt[j] + b[k] * dt[j - 1]) / (dt[j - 1] + dt[j]));
    });
    const other = (q, m) => { const e = q.map((x, k) => 2 * x - m[k]); return e.reduce((s, x, k) => s + x * q[k], 0) < 0 ? q.map(() => 0) : e; };
    return v.map((q, i) => [at[i] || (at[i + 1] ? other(q, at[i + 1]) : q), at[i + 1] || (at[i] ? other(q, at[i]) : q)]);
  });
}

/** Position on part i of a decoded path at time t: [x, y, z, moving]. */
export function pathAt(path, i, t) {
  const a = path[i], b = path[i + 1];
  if (!b) return [a[1], a[2], a[3], false];
  const d = b[0] - a[0], f = d > 0 ? Math.min(1, (t - a[0]) / d) : 1, [flat, high] = (path.slopes ||= slopes(path));
  const g = (k, m0, m1) => { const f2 = f * f, f3 = f2 * f; return (2 * f3 - 3 * f2 + 1) * a[k] + (3 * f2 - 2 * f3) * b[k] + ((f3 - 2 * f2 + f) * m0 + (f3 - f2) * m1) * d; };
  return [g(1, flat[i][0][0], flat[i][1][0]), g(2, high[i][0][0], high[i][1][0]), g(3, flat[i][0][1], flat[i][1][1]), Math.abs(b[1] - a[1]) + Math.abs(b[3] - a[3]) > 0.002];
}

// ---------- Navigation field: distance to the hole from every floor point ----------

const CELL = 0.5;

export function navField(hole, st) {
  const C = compile(hole);
  const key = Object.keys(st.flags).sort().join() + '|' + Object.keys(st.broken).sort().join();
  let N = C.nav.get(key);
  if (N) return N;
  const flags = {};
  for (const f in st.flags) flags[f] = -1e6; // every "once" mover is at its end position
  const level = liquidLevel(hole, 1e6, flags);
  const segs = new Set(C.segs.filter((s) => isOn(s, flags) && !(s.brk && st.broken[s.brk])));
  // Walls of movers that only move once stand still between events, so they block the route.
  const solid = C.movers.filter((m) => m.segs.length && isOn(m, flags) && m.motion.every((k) => k.type === 'once')).flatMap((m) => {
    const p = pose(m, 0, flags), c = Math.cos(p.a), q = Math.sin(p.a), at = (x, z) => [p.x + x * c - z * q, p.z + x * q + z * c];
    return m.segs.map((s) => { const [ax, az] = at(s.ax, s.az), [bx, bz] = at(s.bx, s.bz); return { ...s, ax, az, bx, bz, ya: s.ya + p.y, yb: s.yb + p.y }; });
  });
  for (const s of solid) segs.add(s);
  const around = (x, z) => (solid.length ? C.cell(x, z).s.concat(solid) : C.cell(x, z).s);
  const grid = new Map(), nodes = [];
  const id = (i, j) => i * 4096 + j;
  const free = (x, z, y) => {
    for (const s of around(x, z)) {
      if (!segs.has(s)) continue;
      if (y + 0.3 < s.ya + s.lo || y + 0.1 > Math.max(s.ya, s.yb) + s.hi) continue;
      if (segDist(s, x, z) < R * 0.85) return false;
    }
    return true;
  };
  // risk: floors without rails cost more, so the field prefers the safe route when both are close.
  const add = (x, z, y, i, j, mover, risk) => {
    if (y < level + 0.02) return;
    const k = id(i, j), list = grid.get(k) || grid.set(k, []).get(k);
    if (list.some((q) => Math.abs(q.y - y) < 0.12)) return;
    const q = { x, z, y, i, j, cost: Infinity, next: null, mover, w: risk ? 1.8 : 1 };
    list.push(q); nodes.push(q);
  };
  for (const f of C.floors) {
    if (!isOn(f, flags) || (f.id && st.broken[f.id]) || f.S.hazard) continue;
    const xs = f.poly.map((p) => p[0]), zs = f.poly.map((p) => p[1]);
    for (let i = Math.ceil(Math.min(...xs) / CELL); i * CELL <= Math.max(...xs); i++)
      for (let j = Math.ceil(Math.min(...zs) / CELL); j * CELL <= Math.max(...zs); j++) {
        const x = i * CELL, z = j * CELL, y = C.height(f, x, z);
        if (inPoly(f.poly, x, z) && free(x, z, y)) add(x, z, y, i, j, false, f.rail === false);
      }
  }
  // Moving floors: the union of several poses.
  for (const m of C.movers) {
    if (!isOn(m, flags) || !m.floors.length) continue;
    const period = Math.max(4, ...m.motion.map((k) => k.period || 0));
    for (let s = 0; s < 16; s++) {
      const p = pose(m, (s / 16) * period, flags), c = Math.cos(p.a), q = Math.sin(p.a);
      for (let i = Math.ceil((p.x - m.reach) / CELL); i * CELL <= p.x + m.reach; i++)
        for (let j = Math.ceil((p.z - m.reach) / CELL); j * CELL <= p.z + m.reach; j++) {
          const x = i * CELL, z = j * CELL, rx = x - p.x, rz = z - p.z, lx = rx * c + rz * q, lz = -rx * q + rz * c;
          for (const f of m.floors) if (inPoly(f.poly, lx, lz)) add(x, z, p.y + planeAt(f, lx, lz), i, j, true, false);
        }
    }
  }
  const crosses = (a, b) => {
    for (const s of around((a.x + b.x) / 2, (a.z + b.z) / 2)) {
      if (!segs.has(s)) continue;
      const y = Math.max(a.y, b.y);
      if (y + 0.3 < s.ya + s.lo || y + 0.1 > Math.max(s.ya, s.yb) + s.hi) continue;
      const d1 = side(s, a), d2 = side(s, b);
      if (d1 * d2 >= 0) continue;
      const ex = b.x - a.x, ez = b.z - a.z;
      if ((ex * (s.az - a.z) - ez * (s.ax - a.x)) * (ex * (s.bz - a.z) - ez * (s.bx - a.x)) < 0) return true;
    }
    return false;
  };
  const nearNodes = (x, z, y, r) => {
    const out = [], n = Math.ceil(r / CELL), I = Math.round(x / CELL), J = Math.round(z / CELL);
    for (let i = I - n; i <= I + n; i++) for (let j = J - n; j <= J + n; j++)
      for (const q of grid.get(id(i, j)) || []) if (Math.hypot(q.x - x, q.z - z) <= r && Math.abs(q.y - y) < 0.7) out.push(q);
    return out;
  };
  // One-way links: entrance nodes to an exit point.
  const links = [];
  const link = (x, z, y, r, ex, ez, ey, cost) => links.push({ from: nearNodes(x, z, y, Math.max(r, 0.5)), to: nearNodes(ex, ez, ey, 1.1), cost });
  for (const p of C.portals) if (isOn(p, flags)) link(p.a[0], p.a[1], p.ya, p.r, p.b[0], p.b[1], p.yb, 0.5);
  for (const c of [...C.carries, ...C.pads]) {
    if (!isOn(c, flags)) continue;
    const L = landing(hole, st, c);
    if (L) link(c.at?.[0] ?? c.x, c.at?.[1] ?? c.z, c.y, c.r, L[0], L[2], L[1], 1.5);
  }
  for (const [a, b] of hole.links || []) link(a[0], a[1], C.top(a[0], a[1]), 0.8, b[0], b[1], C.top(b[0], b[1]), Math.hypot(a[0] - b[0], a[1] - b[1]) + 2);
  const into = new Map();
  for (const l of links) for (const q of l.to) (into.get(q) || into.set(q, []).get(q)).push(l);

  const heap = new Heap();
  for (const q of nearNodes(C.cup.x, C.cup.z, C.cup.y, 0.8)) { q.cost = Math.hypot(q.x - C.cup.x, q.z - C.cup.z); heap.push(q, q.cost); }
  while (heap.size) {
    const [q, cost] = heap.pop();
    if (cost > q.cost) continue;
    const relax = (p, w) => { if (cost + w < p.cost - 1e-9) { p.cost = cost + w; p.next = q; heap.push(p, p.cost); } };
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      for (const p of grid.get(id(q.i + di, q.j + dj)) || []) {
        const dy = q.y - p.y; // moving from p to q
        if (dy > 0.36 || dy < -3 || crosses(p, q)) continue;
        relax(p, CELL * (di && dj ? 1.414 : 1) * p.w + Math.max(0, dy) * 4);
      }
    }
    for (const l of into.get(q) || []) for (const p of l.from) relax(p, l.cost);
  }
  N = { nodes, grid, id, nearNodes };
  if (C.nav.size > 40) C.nav.clear();
  C.nav.set(key, N);
  return N;
}

const side = (s, p) => (s.bx - s.ax) * (p.z - s.az) - (s.bz - s.az) * (p.x - s.ax);

// Where a cannon, wheel, or pad drops a ball.
function landing(hole, st, c) {
  const C = compile(hole), p = c.path ? c.path[c.path.length - 1] : [c.x, c.y, c.z];
  let [x, y, z] = p, [vx, vy, vz] = c.path ? c.out : [c.v?.[0] || 0, c.up, c.v?.[1] || 0];
  if (!c.path && !c.v) return null;
  y += 0.1;
  for (let t = 0; t < 4; t += DT) {
    vy -= G * DT; x += vx * DT; y += vy * DT; z += vz * DT;
    if (vy < 0) for (const f of C.cell(x, z).f) {
      if (!isOn(f, st.flags) || !inPoly(f.poly, x, z)) continue;
      const h = C.height(f, x, z);
      if (y <= h && y > h - 0.5) return [x, h, z];
    }
  }
  return null;
}

export function navNode(hole, st, x, z, y) {
  const N = navField(hole, st);
  for (const r of [0.55, 1.1, 2.2]) {
    let best = null, bs = Infinity;
    for (const q of N.nearNodes(x, z, y, r)) {
      const s = q.cost + Math.hypot(q.x - x, q.z - z) * 1.5;
      if (s < bs) { bs = s; best = q; }
    }
    if (best) return best;
  }
  return null;
}

export const navCost = (hole, st, b) => navNode(hole, st, b.x, b.z, b.y - R)?.cost ?? Infinity;

// Route from a point to the hole, as a list of nodes.
export function navPath(hole, st, x, z, y) {
  const out = [];
  let q = navNode(hole, st, x, z, y);
  while (q && out.length < 600) { out.push(q); q = q.next; }
  return out;
}

export function navDir(hole, st, x, z) {
  const C = compile(hole), p = navPath(hole, st, x, z, C.top(x, z));
  const q = p[Math.min(4, p.length - 1)];
  return q && p.length > 1 ? Math.atan2(q.z - p[0].z, q.x - p[0].x) : Math.atan2(C.cup.z - z, C.cup.x - x);
}

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(v, k) {
    const a = this.a;
    let i = a.push([v, k]) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][1] <= a[i][1]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, r = a[0], l = a.pop();
    if (a.length) {
      a[0] = l;
      for (let i = 0; ;) {
        let m = i;
        const x = 2 * i + 1, y = x + 1;
        if (x < a.length && a[x][1] < a[m][1]) m = x;
        if (y < a.length && a[y][1] < a[m][1]) m = y;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return r;
  }
}

// ---------- Aim preview ----------

// First part of the shot only. It stops after the second bounce or after `reach` units.
export function previewShot(hole, st, i, shot, reach = 6.5) {
  const pts = [];
  let px = st.balls[i].x, pz = st.balls[i].z, len = 0, hits = 0, stop = false, pvx = null, pvz = null;
  const shots = st.balls.map((_, j) => (j === i ? { ...shot, card: shot.card && CARDS[shot.card.id].aim === 'self' ? shot.card : undefined } : null));
  simulate(hole, st, shots, {
    only: i, limit: shot.d + 1.6,
    trace(t, balls) {
      const b = balls[i];
      if (stop || !b.launched || !b.live) { if (!b.live && !stop) { stop = true; pts.push([b.x, b.y, b.z]); } return; }
      if (!pts.length) { px = b.x; pz = b.z; } // a moving floor can carry the ball before its shot
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d > 2) { stop = true; return; } // portal
      if (pvx !== null && (b.vx * pvx + b.vz * pvz) < 0.8 * Math.hypot(b.vx, b.vz) * Math.hypot(pvx, pvz)) hits++;
      pvx = b.vx; pvz = b.vz;
      len += d; px = b.x; pz = b.z;
      pts.push([b.x, b.y, b.z]);
      if (len > reach || hits > 1) stop = true;
    }
  });
  return pts;
}
