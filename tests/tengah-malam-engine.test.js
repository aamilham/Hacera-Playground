import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTIONS, STATIONS } from '../games/tengah-malam/songs.js';
import { EDGE, KMH, LANES, newGame, spotifyPlaylist, step, tiltSteer } from '../games/tengah-malam/engine.js';

const DT = 1 / 60;
const live = (g) => g.cars.filter((c) => c.s > -1e5);

test('traffic: no vehicle overlaps another one, and one lane is always open', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const g = newGame({ seed });
    g.me.x = EDGE.left + 1; // on the shoulder, out of the way
    let changes = 0, seen = 0;
    for (let i = 0; i < 60 * 180; i++) {
      g.me.v = (seed % 2 ? 90 : 160) * KMH; g.me.x = EDGE.left + 1; g.me.vx = 0;
      step(g, {}, DT);
      const cars = live(g); seen += cars.length;
      for (const a of cars) {
        if (a.move > 0 && a.move < DT) changes++;
        for (const b of cars) if (a.id < b.id) assert.ok(Math.abs(a.s - b.s) >= (a.l + b.l) / 2 || Math.abs(a.x - b.x) >= (a.w + b.w) / 2, `seed ${seed}, second ${i / 60}: ${a.id} and ${b.id}`);
        const used = LANES.filter((x) => cars.some((b) => Math.abs(b.x - x) < 1.8 && Math.abs(b.s - a.s) < b.l / 2 + 3));
        assert.ok(used.length < 3, `seed ${seed}, second ${i / 60}: road closed`);
      }
    }
    assert.ok(changes > 0, `seed ${seed}: vehicles change lanes`);
    assert.ok(seen / (60 * 180) > 17, `seed ${seed}: busy road, ${seen / (60 * 180)}`);
  }
});

test('every start gives valid vehicles, also when some of them find no place', () => {
  let waiting = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const g = newGame({ seed }); waiting += g.cars.length - live(g).length;
    for (let i = 0; i < 120; i++) step(g, {}, DT);
    for (const c of g.cars) assert.ok(Number.isFinite(c.s) && (c.s < -1e5 || c.type), `seed ${seed}, vehicle ${c.id}`);
  }
  assert.ok(waiting > 0, 'the case happens');
});

test('player: reaches a high speed, brakes, and stays between the barriers', () => {
  const g = newGame(); g.cars = [];
  for (let i = 0; i < 60 * 40; i++) step(g, { gas: 1 }, DT);
  assert.ok(g.me.v > 195 * KMH && g.me.v <= 220 * KMH, `${g.me.v / KMH}`);
  for (const steer of [-1, 1]) for (let i = 0; i < 300; i++) { step(g, { gas: 1, steer }, DT); assert.ok(g.me.x > EDGE.left && g.me.x < EDGE.right); }
  for (let i = 0; i < 60 * 12; i++) step(g, { brake: 1 }, DT);
  assert.equal(g.me.v, 0);
});

test('motorcycle: fast, and it fits between two lanes of cars where the car does not', () => {
  const g = newGame({ mode: 'motor' }); g.cars = [];
  for (let i = 0; i < 60 * 40; i++) step(g, { gas: 1 }, DT);
  assert.ok(g.me.v > 180 * KMH && g.me.v <= 200 * KMH, `${g.me.v / KMH}`);
  const bumps = (mode) => {
    const h = newGame({ mode }), [a, b] = h.cars.filter((c) => c.s > -1e5); h.cars = [a, b]; let n = 0;
    [a, b].forEach((c, lane) => Object.assign(c, { s: 60, x: LANES[lane], lane, from: lane, move: 1, blink: 0, wait: 99, v: 18, want: 18, w: 1.85, l: 4.7 }));
    for (let i = 0; i < 480; i++) { h.me.x = -1.8; h.me.vx = 0; h.me.v = 30; step(h, {}, DT); n += h.events.length; }
    assert.ok(mode === 'mobil' || h.me.s > a.s + 5); return n;
  };
  assert.equal(bumps('motor'), 0); assert.ok(bumps('mobil') > 0);
});

test('cruise control holds the speed, and a brake ends it', () => {
  const g = newGame(); g.cars = []; g.me.cruise = 120 * KMH;
  for (let i = 0; i < 60 * 30; i++) step(g, {}, DT);
  assert.ok(Math.abs(g.me.v / KMH - 120) < 2, `${g.me.v / KMH}`);
  step(g, { brake: 1 }, DT);
  assert.equal(g.me.cruise, 0);
});

test('gears: up with the speed, and no hunting at a steady speed', () => {
  const g = newGame(); g.cars = []; g.me.v = 0;
  for (let i = 0; i < 60 * 40; i++) step(g, { gas: 1 }, DT);
  assert.equal(g.me.gear, 6);
  g.me.v = g.me.cruise = 102 * KMH; for (let i = 0; i < 600; i++) step(g, {}, DT); // 102 km/h is the limit of gear 3
  let shifts = 0; for (let i = 0; i < 3600; i++) { const was = g.me.gear; step(g, {}, DT); shifts += was !== g.me.gear; }
  assert.ok(shifts <= 1, `${shifts}`);
  for (let i = 0; i < 60 * 12; i++) step(g, { brake: 1 }, DT);
  assert.equal(g.me.gear, 1);
});

test('radio: every song uses instruments of the player and full bars', () => {
  const source = readFileSync(new URL('../games/golf/audio.js', import.meta.url), 'utf8'), known = new Set([...source.slice(source.indexOf('const I = {'), source.indexOf('Music description')).matchAll(/^  (\w+): \(t/gm)].map((m) => m[1]));
  assert.ok(known.size > 10);
  for (const s of Object.values(STATIONS)) for (const song of s.songs) for (const L of song.layers) {
    assert.ok(known.has(L.v), `${song.title}: ${L.v}`); assert.ok((L.at || 0) <= Math.max(...SECTIONS));
    for (const p of [L.p].flat()) assert.match(p, /^[0-9a-e.-]{16}$/, `${song.title}, ${L.v}: "${p}"`);
  }
});

test('a crash slows the player down and the drive goes on', () => {
  const g = newGame(), c = g.cars[0]; g.cars = [c];
  Object.assign(c, { s: 60, x: 0, lane: 1, from: 1, move: 1, blink: 0, v: 18, want: 18 }); g.me.v = 50;
  let hit = 0;
  for (let i = 0; i < 600; i++) { step(g, {}, DT); hit += g.events.filter((e) => e.k === 'bump').length; if (hit) break; }
  assert.equal(hit, 1);
  assert.ok(g.me.v < 20 && g.me.v > 5 && g.me.s < c.s);
});

test('weather: sometimes rain, and the settings work', () => {
  const share = (weather) => { const g = newGame({ weather }); g.cars = []; let n = 0; for (let i = 0; i < 3600; i++) { step(g, {}, 0.5); n += g.rain > 0.5; } return n / 3600; };
  assert.equal(share('tidak'), 0);
  assert.equal(share('selalu'), 1);
  const k = share('kadang');
  assert.ok(k > 0.2 && k < 0.6, `${k}`);
});

test('tilt: the phone works as a steering wheel in both landscape directions', () => {
  // Upright landscape, screen angle 90: gamma is -90. Laid back 45 degrees: gamma is -45.
  for (const g of [-89, -45]) assert.ok(Math.abs(tiltSteer(0, g, 90)) < 0.01);
  assert.ok(tiltSteer(20, -60, 90) > 0.3 && tiltSteer(-20, -60, 90) < -0.3);
  assert.ok(tiltSteer(-20, 60, 270) > 0.3 && tiltSteer(20, 60, 270) < -0.3);
  assert.ok(tiltSteer(60, 40, 0) > 0.3); // portrait, right edge down
});

test('spotify: only playlist links are accepted', () => {
  const id = '37i9dQZF1DWWQRwui0ExPn', url = `https://open.spotify.com/playlist/${id}`;
  for (const t of [url, `${url}?si=abc`, ` https://open.spotify.com/intl-id/playlist/${id} `, `spotify:playlist:${id}`]) assert.equal(spotifyPlaylist(t), url);
  for (const t of ['', 'halo', `https://evil.com/playlist/${id}`, `javascript:alert(1)//${url}`, `https://open.spotify.com/track/${id}`]) assert.equal(spotifyPlaylist(t), null);
});
