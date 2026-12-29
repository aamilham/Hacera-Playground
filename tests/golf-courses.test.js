import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MAX_ROUNDS, R, SURF, compile, decodePath, fallEdges, isOn, navCost, navField, newHole, rng, simulate, startEvent } from '../games/golf/engine.js';
import { botShot } from '../games/golf/bots.js';
import { COURSES } from '../games/golf/worlds/all-courses.js';
import { WORLDS } from '../games/golf/worlds/index.js';

const DIR = new URL('../games/golf/', import.meta.url);
const size = (p) => fs.statSync(new URL(p, DIR)).size;

test('registry: every listed world has a course, correct file sizes, and a small download', () => {
  assert.deepEqual(WORLDS.map((w) => w.id), COURSES.map((c) => c.id));
  for (const w of WORLDS) {
    for (const f in w.files) assert.equal(w.files[f], size(`worlds/${w.id}/${f}`), `${w.id}/${f}: update the size in worlds/index.js`);
    assert.equal(w.js, size(`worlds/${w.id}/course.js`) + size(`worlds/${w.id}/visual.js`), `${w.id}: update js in worlds/index.js`);
    const real = fs.readdirSync(new URL(`worlds/${w.id}/`, DIR)).filter((f) => !f.endsWith('.js') && f !== 'art.webp');
    assert.deepEqual(real.sort(), Object.keys(w.files).sort(), `${w.id}: list every file`);
    const total = w.js + Object.values(w.files).reduce((a, b) => a + b, 0) + size(`worlds/${w.id}/art.webp`) + size(`thumbs/${w.id}.webp`);
    assert.ok(total < 8e6 && w.name && w.look && w.tip && w.colors.length === 2, w.id);
  }
  let all = 0;
  for (const f of fs.readdirSync(DIR, { recursive: true, withFileTypes: true })) if (f.isFile()) { const s = fs.statSync(`${f.parentPath}/${f.name}`).size; assert.ok(s < 25e6); all += s; }
  assert.ok(all < 60e6);
});

test('warning stripes: a ball that rolls over an edge without stripes never falls', () => {
  let marked = 0, fell = 0;
  for (const c of COURSES) for (const h of c.holes) {
    const C = compile(h), marks = new Map(fallEdges(C).map((q) => [q.e, q]));
    for (const e of C.edges) {
      if (!isOn(e.f, {}) || Math.hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]) < 0.7) continue;
      const s = newHole(h, 1), x = (e.a[0] + e.b[0]) / 2 - e.nx * (R + 0.12), z = (e.a[2] + e.b[2]) / 2 - e.nz * (R + 0.12);
      Object.assign(s.balls[0], { x, y: C.height(e.f, x, z) + R, z });
      const out = simulate(h, s, [{ a: Math.atan2(e.nz, e.nx), p: 0.22, d: 0 }], { limit: 1.2 }).replay.events.some((q) => q.k === 'fall' || q.k === 'splash');
      if (marks.has(e) && isOn(marks.get(e), {})) { marked++; fell += out; } else assert.ok(!out, `${c.id} ${h.name}: no stripes at ${x.toFixed(1)},${z.toFixed(1)}`);
    }
  }
  assert.ok(marked > 80 && fell > marked * 0.85, `${fell} of ${marked} edges with stripes are open`);
});

for (const c of COURSES) test(`${c.id}: data is valid, the hole is reachable, no place is a trap, and bots finish`, () => {
  assert.equal(c.holes.length, 3);
  c.holes.forEach((h, k) => {
    const C = compile(h), where = `${c.id} ${k + 1}`;
    assert.ok(h.name && h.par > 0 && Object.values(C.cup).every(Number.isFinite), where);
    assert.equal(Boolean(h.event), k === 2, `${where}: the event is on the last hole`);
    for (const f of C.floors) assert.ok(f.poly.flat().every(Number.isFinite) && (!f.surf || SURF[f.surf]), `${where}: floor ${f.i}`);
    assert.ok((h.coins || []).length >= 3, `${where}: coins`);
    for (const p of C.coins) assert.ok(C.floors.some((f) => Math.abs(C.height(f, p.x, p.z) - p.y) < 0.01) || h.coins.some((q) => q[2] !== undefined) || C.movers.length, `${where}: coin ${p.x},${p.z}`);

    // Before and after the event
    const st = newHole(h, 6), later = newHole(h, 6);
    if (h.event) { later.round = h.event.round; assert.ok(startEvent(h, later)); assert.ok(h.event.dur >= 2 && h.event.warn && h.event.text && h.event.name, where); }
    for (const s of h.event ? [st, later] : [st]) {
      for (const b of s.balls) assert.ok(navCost(h, s, b) < 200, `${where}: no route from the start`);
      const bad = navField(h, s).nodes.filter((n) => !n.mover && navCost(h, s, { x: n.x, y: n.y + R, z: n.z }) === Infinity);
      assert.equal(bad.length, 0, `${where}: trap near ${bad.slice(0, 3).map((n) => `${n.x},${n.z}`)}`);
    }

    // A small seeded match. Every ball must stay in the world and have a route after each round.
    const rand = rng(77 + k);
    let done = 0, total = 0;
    for (let m = 0; m < 2; m++) {
      let s = newHole(h, 3);
      for (; s.round <= MAX_ROUNDS && s.balls.some((b) => !b.done); s.round++) {
        const e = startEvent(h, s);
        if (e) s = simulate(h, s, s.balls.map(() => null), { minT: e.dur }).st;
        const r = simulate(h, s, s.balls.map((b, i) => (b.done ? null : botShot(h, s, i, [], rand))));
        for (const p of r.replay.paths) if (p) for (const q of decodePath(p)) assert.ok(q.every(Number.isFinite) && Math.abs(q[1]) < 80 && q[2] < 40);
        s = r.st;
        for (const b of s.balls) if (!b.done) assert.ok(navCost(h, s, b) < Infinity, `${where}: stuck at ${b.x},${b.z} in round ${s.round}`);
      }
      total += 3; done += s.balls.filter((b) => b.done).length;
    }
    assert.ok(done / total >= 0.5, `${where}: only ${done} of ${total} bots finished`);
  });
});
