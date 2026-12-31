// Pure driving rules: player, traffic, weather, tilt steering, and playlist links. No DOM, no Three.js.
// s: meters along the road. x: meters to the right of the middle lane. Speeds are in m/s.
// Traffic keeps left (Indonesia), so the left lane is slow and the oncoming road is on the right.

export const LANES = [-3.6, 0, 3.6];
export const EDGE = { left: -8.3, right: 6.6 }; // inner faces of the barriers
export const KMH = 1 / 3.6;
// gear: km/h for each of the six gears
export const VEHICLES = {
  mobil: { top: 220 * KMH, pull: 6.5, brake: 11, side: 5.2, grip: 4.5, w: 1.8, l: 5, gear: 34 }, // l reaches the bonnet that the driver sees
  motor: { top: 200 * KMH, pull: 8.5, brake: 10, side: 6.5, grip: 6, w: 0.8, l: 2.7, gear: 31 }
};
export const TYPES = {
  mpv: { w: 1.85, l: 4.7 },
  sedan: { w: 1.8, l: 4.6 },
  hatch: { w: 1.75, l: 3.95 },
  angkot: { w: 1.65, l: 3.9 },
  truk: { w: 2.5, l: 6.8 },
  bus: { w: 2.5, l: 11.5 }
};
const COUNT = 26, AHEAD = 620, BEHIND = 110;
const SIDE_GAP = 14; // free meters behind a pair of vehicles that already fill the other two lanes
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function rng(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- Road shape: sums of sines, so the shader can bend the road exactly the same way ----------

export const CURVE = [{ a: 60, w: 0.0035 }, { a: 5, w: 0.009 }]; // sideways
export const HILL = [{ a: 9, w: 0.0045 }, { a: 1.2, w: 0.0125 }]; // up and down
export const curvature = (s) => -CURVE.reduce((k, c) => k + c.a * c.w * c.w * Math.sin(c.w * s), 0);

// The scenery repeats after LOOP meters, so the shaders keep enough precision. TUNNEL: start and end in the loop.
export const LOOP = 8000, TUNNEL = [3010, 3630];
export const wrap = (s) => ((s % LOOP) + LOOP) % LOOP;
export const inTunnel = (s) => wrap(s) > TUNNEL[0] && wrap(s) < TUNNEL[1];

// ---------- Game ----------

export function newGame({ seed = 1, mode = 'mobil', weather = 'kadang' } = {}) {
  const g = {
    rand: rng(seed), t: 0, mode, spec: VEHICLES[mode], events: [],
    me: { s: 0, x: LANES[1], v: 80 * KMH, vx: 0, steer: 0, cruise: 0, gas: 0, gear: 3, scrape: false },
    cars: [], weather, rain: weather === 'selalu' ? 1 : 0, wet: weather === 'selalu' ? 1 : 0, raining: weather === 'selalu', nextWeather: 70
  };
  for (let i = 0; i < COUNT; i++) {
    const c = { id: i, s: -1e6, x: 0 };
    for (let k = 0; k < 40 && c.s < -1e5; k++) place(g, c, 45 + g.rand() * (AHEAD - 60));
    g.cars.push(c);
  }
  return g;
}

/** Puts a vehicle at a distance from the player when the place is free. A vehicle that finds no place waits far behind. */
function place(g, c, at) {
  const r = g.rand, lane = Math.floor(r() * 3), roll = r();
  const type = lane < 2 && roll < 0.17 ? 'truk' : lane < 2 && roll < 0.24 ? 'bus' : lane < 2 && roll < 0.33 ? 'angkot' : roll < 0.58 ? 'mpv' : roll < 0.8 ? 'sedan' : 'hatch', T = TYPES[type];
  const want = (type === 'truk' || type === 'angkot' ? 58 + r() * 12 : type === 'bus' ? 75 + r() * 12 : 68 + lane * 13 + r() * 16) * KMH;
  const s = g.me.s + at, near = [0, 0, 0];
  for (const o of g.cars) if (o !== c) { const closing = Math.max(0, o.s > s ? want - o.v : o.v - want), gap = Math.abs(o.s - s) - (o.l + T.l) / 2 - closing * 4; for (const n of lanesOf(o)) if (gap < (n === lane ? 28 : SIDE_GAP)) near[n] = 1; }
  if (near[lane] || near[0] + near[1] + near[2] > 1) return false;
  Object.assign(c, { s, x: LANES[lane], lane, from: lane, move: 1, blink: 0, wait: 3 + r() * 6, v: want, want, a: 0, type, w: T.w, l: T.l, tint: r() });
  return true;
}

// While a vehicle changes lanes it fills both lanes.
const lanesOf = (c) => (c.s < -1e5 ? [] : c.move < 1 || c.blink ? [c.from, c.lane] : [c.lane]);
const fills = (c, lane) => c.s > -1e5 && (c.lane === lane || (c.from === lane && c.move < 1));

/** One step. input: { steer: -1 to 1, gas: 0 to 1, brake: 0 to 1 } */
export function step(g, input, dt) {
  g.t += dt; g.events.length = 0;
  stepWeather(g, dt);
  stepTraffic(g, dt);
  stepPlayer(g, input, dt);
  return g;
}

function stepPlayer(g, { steer = 0, gas = 0, brake = 0 }, dt) {
  const m = g.me, V = g.spec, grip = 1 - 0.25 * g.wet;
  if (brake > 0) m.cruise = 0;
  if (m.cruise && !gas) gas = clamp((m.cruise - m.v) * 0.6 + (m.v / V.top) ** 2, 0, 1);
  m.gas = gas;
  const drag = V.pull * (m.v / V.top) ** 2 + (gas || m.cruise ? 0 : 0.5);
  m.v = clamp(m.v + (gas * V.pull - drag - brake * V.brake * grip) * dt, 0, V.top);
  // It shifts down later than it shifts up, so a steady speed does not make it shift again and again.
  const kmh = m.v / KMH; if (kmh > m.gear * V.gear && m.gear < 6) m.gear++; else if (kmh < (m.gear - 1) * V.gear - 6 && m.gear > 1) m.gear--;
  m.steer += (clamp(steer, -1, 1) - m.steer) * (1 - Math.exp(-7 * dt));
  // Sideways speed: small when slow. A bend pushes the vehicle outward a little.
  const reach = V.side * Math.min(1, m.v / 14), push = -curvature(m.s) * m.v * m.v * 0.3;
  m.vx += (m.steer * reach + push - m.vx) * (1 - Math.exp(-V.grip * grip * dt));
  m.x += m.vx * dt; m.s += m.v * dt;
  const lo = EDGE.left + V.w / 2, hi = EDGE.right - V.w / 2, was = m.scrape;
  m.scrape = m.x < lo || m.x > hi;
  if (m.scrape) {
    if (!was) g.events.push({ k: 'scrape', v: Math.abs(m.vx), side: m.x < lo ? -1 : 1 });
    m.x = clamp(m.x, lo, hi); m.vx = 0; m.v -= m.v * 0.35 * dt;
  }
  for (const c of g.cars) {
    if (c.s < -1e5) continue; // waits for a place
    const ds = c.s - m.s, dx = c.x - m.x, os = (c.l + V.l) / 2 - Math.abs(ds), ox = (c.w + V.w) / 2 - Math.abs(dx);
    if (os <= 0 || ox <= 0) continue;
    const rel = m.v - c.v;
    if (ox < os && ox < 0.6) { // side touch
      const dir = dx > 0 ? -1 : 1;
      m.x = clamp(m.x + dir * ox, lo, hi); m.vx = dir * 1.2; m.v -= Math.min(m.v, 1.5);
      g.events.push({ k: 'bump', v: 3, side: -dir });
    } else if (ds > 0) { // the player hits a vehicle from behind
      m.s = c.s - (c.l + V.l) / 2 - 0.05; m.cruise = 0;
      if (rel > 0) { m.v = Math.max(0, c.v - Math.min(4, rel * 0.25)); c.v += Math.min(4, rel * 0.2); g.events.push({ k: 'bump', v: rel, side: 0 }); }
    } else { c.s = m.s - (c.l + V.l) / 2 - 0.05; c.v = Math.min(c.v, m.v); }
  }
}

// ---------- Traffic ----------

/** Nearest vehicle in front of position s in a lane, the player included. */
function leader(g, c, lane) {
  let best = null, gap = 1e9;
  for (const o of g.cars) if (o !== c && o.s > c.s && fills(o, lane)) { const d = o.s - c.s - (o.l + c.l) / 2; if (d < gap) { gap = d; best = o; } }
  const m = g.me;
  if (m.s > c.s && Math.abs(m.x - LANES[lane]) < (g.spec.w + c.w) / 2 + 0.2) { const d = m.s - c.s - (g.spec.l + c.l) / 2; if (d < gap) { gap = d; best = m; } }
  return { gap, v: best ? best.v : 0 };
}

// Intelligent driver model: acceleration for a gap and the speed of the vehicle in front.
function follow(v, want, gap, lead) {
  const safe = 3 + Math.max(0, v * 1.3 + (v * (v - lead)) / 5);
  return 1.6 * (1 - (v / want) ** 4 - (safe / Math.max(gap, 0.5)) ** 2);
}

function laneFree(g, c, lane) {
  for (const o of g.cars) if (o !== c && fills(o, lane)) {
    const d = o.s - c.s, gap = Math.abs(d) - (o.l + c.l) / 2;
    if (gap < 12 + Math.max(0, (d > 0 ? c.v - o.v : o.v - c.v) * 3)) return false;
  }
  // Do not close the last open lane.
  const pair = g.cars.filter((o) => o !== c && o.s > -1e5 && Math.abs(o.s - c.s) - (o.l + c.l) / 2 < SIDE_GAP);
  const used = new Set([lane, c.lane, ...pair.flatMap(lanesOf)]);
  if (used.size > 2) return false;
  const m = g.me, d = m.s - c.s;
  if (Math.abs(m.x - LANES[lane]) < 2.9 && d < 14 && d > -14 - Math.max(0, m.v - c.v) * 3.5) return false;
  return true;
}

function stepTraffic(g, dt) {
  for (const c of g.cars) {
    const d = c.s - g.me.s;
    if (d < -BEHIND || d > AHEAD + 60) {
      // Vehicles that the player passes come back in front. Slow players also get vehicles from behind.
      const ok = d > 0 || (g.me.v < 20 && g.rand() < 0.4) ? place(g, c, -BEHIND + 12) : place(g, c, AHEAD - 90 + g.rand() * 90);
      if (!ok) c.s = -1e6;
      continue;
    }
    const lead = leader(g, c, c.lane);
    let a = follow(c.v, c.want, lead.gap, lead.v);
    if (c.move < 1) { const o = leader(g, c, c.from); a = Math.min(a, follow(c.v, c.want, o.gap, o.v)); }
    // Always leave an opening: the last of three vehicles side by side waits behind the other two.
    const mine = lanesOf(c), next = [null, null, null];
    for (const o of g.cars) if (o !== c && o.s > c.s) { const gap = o.s - c.s - (o.l + c.l) / 2; for (const n of lanesOf(o)) if (!mine.includes(n) && (!next[n] || gap < next[n].gap)) next[n] = { gap, v: o.v, s: o.s, l: o.l }; }
    const pair = next.filter(Boolean);
    if (pair.length === 3 - mine.length) {
      const near = pair.reduce((p, q) => (p.gap < q.gap ? p : q)), far = pair.reduce((p, q) => (p.gap > q.gap ? p : q));
      // It looks 4 seconds ahead, because the other two can still be closing in on each other.
      // It drops back at most 4 m/s slower than them. Hard braking here would make a new slow obstacle.
      if (far.s - near.s - (far.l + near.l) / 2 < SIDE_GAP + 8 + Math.max(0, near.v - far.v) * 4 && near.gap < SIDE_GAP + Math.max(0, c.v - near.v) * 4) a = Math.min(a, (Math.max(11, near.gap < SIDE_GAP ? near.v - 4 : near.v) - c.v) * 1.5);
    }
    c.a = clamp(a, -7, 1.6);
    c.v = Math.max(0, c.v + c.a * dt); c.s += c.v * dt;
    // Lane change: 1.4 seconds of indicator, then a slow move.
    if (c.move < 1) { c.move = Math.min(1, c.move + dt / 2.6); const u = c.move * c.move * (3 - 2 * c.move); c.x = LANES[c.from] + (LANES[c.lane] - LANES[c.from]) * u; if (c.move === 1) { c.from = c.lane; c.blink = 0; c.wait = 6 + g.rand() * 8; } } else if ((c.wait -= dt) < 0) {
      c.wait = 1;
      if (lead.gap < 45 && lead.v < c.want - 1.5) {
        const o = [c.lane + 1, c.lane - 1].find((n) => n >= 0 && n < 3 && (c.type !== 'truk' || n < 2) && leader(g, c, n).gap > lead.gap + 15 && laneFree(g, c, n));
        if (o !== undefined) { c.from = c.lane; c.lane = o; c.move = -0.55; c.blink = Math.sign(o - c.from); }
      }
    }
    if (c.move < 0) c.x = LANES[c.from];
  }
}

// ---------- Weather ----------

function stepWeather(g, dt) {
  if (g.weather === 'kadang' && g.t > g.nextWeather) {
    g.raining = !g.raining;
    g.nextWeather = g.t + (g.raining ? 80 + g.rand() * 100 : 120 + g.rand() * 150);
  }
  const to = g.raining ? 1 : 0;
  g.rain += clamp(to - g.rain, -dt / 14, dt / 14);
  g.wet = clamp(g.wet + (g.rain > 0.15 ? g.rain / 18 : -1 / 70) * dt, 0, 1); // the road dries slowly
}

// ---------- Input helpers ----------

/**
 * Steering from the DeviceOrientation angles (degrees): the phone is the steering wheel.
 * It uses how far the screen's right edge points down, so the backward tilt of the phone does not matter.
 */
export function tiltSteer(beta, gamma, screenAngle, range = 28) {
  const R = Math.PI / 180, b = beta * R, c = gamma * R, a = screenAngle * R;
  const ux = -Math.cos(b) * Math.sin(c), uy = Math.sin(b); // "up" in the axes of the phone
  const deg = -Math.asin(clamp(ux * Math.cos(a) - uy * Math.sin(a), -1, 1)) / R;
  return clamp((Math.sign(deg) * Math.max(0, Math.abs(deg) - 2)) / range, -1, 1);
}

/** A clean playlist address, or null when the text is not a Spotify playlist. */
export function spotifyPlaylist(text) {
  const m = /^(?:https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/|spotify:playlist:)([A-Za-z0-9]{22})(?:[/?#].*)?$/.exec(String(text).trim());
  return m ? `https://open.spotify.com/playlist/${m[1]}` : null;
}
