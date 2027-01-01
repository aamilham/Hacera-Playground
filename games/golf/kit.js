// Course authoring helpers. Pure data, no DOM and no Three.js.
//
// Axes: x and z are the ground plane, y is up. One ball has radius 0.25.
// Angles: 0 points to +x, PI/2 points to +z.
//
// A hole is a plain object:
//   name, par, spawn [x, z, angle], cup [x, z, y?]
//   floors   from rect / lane / disc / poly / curve. Rails appear on every outer edge.
//   doors    [x, z, radius]: removes automatic rails inside the circle
//   walls    from wall(). posts from post(). Both can have brk (breakable) and boost (bouncy)
//   movers   { x, z, y, motion, floors, walls, posts }: kinematic bodies, local coordinates
//   portals  { a: [x, z], b: [x, z], out: angle, r, two }
//   fields   { shape, y0, y1, push, pull, swirl, belt, grav, pulse, rev }
//   carries  { at: [x, z], r, path: [[x, y, z]], time, out: [vx, vy, vz], every, open, phase }
//   pads     { x, z, r, up, keep }
//   switches { x, z, r, flag, mode: 'toggle' | 'on' }
//   strikes  { t, x, z, r, power, rd }: scheduled explosions. rd 0: in the event, 1: in the round after the event round, none: every round
//   liquid   { y, kind, rise: { to, dur, when } }: a ball below the level is in a hazard
//   bumps    { x, z, r, h }: smooth hills (h > 0) and bowls (h < 0)
//   coins    [[x, z, y?, worth?]]: 10 or more, and one big coin worth 3 ([x, z, null, 3])
//   event    { round, flag, dur, name, warn, text }
//   look     [yaw, pitch] of the first aim view, when the way to the hole hides the main attraction
//   long     extra seconds before a roll ends, for a long slope (3 to 5)
// Every element can have when: 'flag' or when: '!flag'.

export function poly(pts, y = 0, o = {}) {
  return { poly: pts, y, ox: 0, oz: 0, sx: 0, sz: 0, surf: 'stone', ...o };
}

export function rect(x0, z0, x1, z1, y = 0, o = {}) {
  return poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, o);
}

// A straight lane from a to b. a and b are [x, z, y]. Different heights make a ramp.
export function lane(a, b, w, o = {}) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const nx = (-dz / len) * (w / 2), nz = (dx / len) * (w / 2);
  const ya = a[2] || 0, k = ((b[2] || 0) - ya) / (len * len);
  return poly([[a[0] - nx, a[1] - nz], [b[0] - nx, b[1] - nz], [b[0] + nx, b[1] + nz], [a[0] + nx, a[1] + nz]],
    ya, { ox: a[0], oz: a[1], sx: dx * k, sz: dz * k, ...o });
}

export function disc(x, z, r, y = 0, o = {}) {
  const n = o.n || Math.max(16, Math.round(r * 9));
  return poly(Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + (o.turn || 0);
    return [x + Math.cos(a) * r, z + Math.sin(a) * r];
  }), y, { round: [x, z, r], ...o });
}

// A bend: center, middle radius, width, start angle, end angle, start height, end height.
export function curve(cx, cz, r, w, a0, a1, y0 = 0, y1 = y0, o = {}) {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 0.2));
  const p = (a, q) => [cx + Math.cos(a) * q, cz + Math.sin(a) * q];
  return Array.from({ length: n }, (_, i) => {
    const s = a0 + ((a1 - a0) * i) / n, e = a0 + ((a1 - a0) * (i + 1)) / n;
    const pts = [p(s, r - w / 2), p(s, r + w / 2), p(e, r + w / 2), p(e, r - w / 2)];
    const A = p(s, r), B = p(e, r), dx = B[0] - A[0], dz = B[1] - A[1];
    const ya = y0 + ((y1 - y0) * i) / n, k = (y1 - y0) / n / (dx * dx + dz * dz);
    return poly(a1 > a0 ? pts : pts.reverse(), ya, { ox: A[0], oz: A[1], sx: dx * k, sz: dz * k, ...o });
  });
}

export const wall = (a, b, o = {}) => ({ a, b, h: 0.7, r: 0.15, ...o });
export const post = (x, z, r, o = {}) => ({ a: [x, z], b: [x, z], h: 0.9, r, ...o });
// Closed ring of walls through the given points.
export const ring = (pts, o = {}) => pts.map((p, i) => wall(p, pts[(i + 1) % pts.length], o));
