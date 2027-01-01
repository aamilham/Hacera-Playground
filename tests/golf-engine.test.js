import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compile, AREA, placeBalls, spawnSpot, spawnSpots,
  CARDS, CARD_ORDER, cardPlan, pathAt, DT, MAX_T, POINTS, R, SHOT_SPEED, SPEED_CAP, cleanShot, decodePath, navCost, newHole, previewShot, rng, simulate, startEvent
} from '../games/golf/engine.js';
import { COURSES } from '../games/golf/worlds/all-courses.js';
import { disc, lane, post, rect, ring, wall } from '../games/golf/kit.js';

const UP = Math.PI / 2;
const make = (o = {}) => ({ name: 't', par: 3, spawn: [0, 0, UP], cup: [0, 38], floors: [rect(-5, -3, 5, 40)], ...o });
// State with balls at the given places
const at = (hole, ...places) => {
  const st = newHole(hole, places.length);
  places.forEach(([x, z, y = 0], i) => Object.assign(st.balls[i], { x, z, y: y + R, homes: [[x, y + R, z]] }));
  return st;
};
const shot = (a, p, o = {}) => ({ a, p, d: 0, ...o });
const kinds = (r) => r.replay.events.map((e) => e.k);
const run = (hole, places, shots, o) => simulate(hole, at(hole, ...places), shots, o);

test('same input gives the same path, and the replay ends at the final position', () => {
  const h = make({ posts: [post(0, 8, 0.6, { boost: 7 })], movers: [{ x: -2, z: 12, motion: { type: 'slide', to: [4, 0, 0], period: 4 }, walls: [wall([-1, 0], [1, 0])] }] });
  const places = [[0, 0], [1, 1], [-1, 2]], shots = [shot(1.5, 0.9), shot(1.7, 0.7, { d: 0.6 }), shot(1.2, 1)];
  const a = run(h, places, shots), b = run(h, places, shots);
  assert.deepEqual(a, b);
  a.replay.paths.forEach((p, i) => {
    const e = decodePath(p).at(-1);
    assert.ok(Math.hypot(e[1] - a.st.balls[i].x, e[3] - a.st.balls[i].z) < 0.02);
  });
  assert.ok(JSON.stringify(a.replay).length < 4000);
});

test('no tunneling at maximum speed: static, moving, and thin walls', () => {
  assert.ok(SPEED_CAP * DT < R);
  const box = make({ floors: [rect(-20, -20, 20, 20)], cup: [18, 18], walls: ring([[-3, -3], [3, -3], [3, 3], [-3, 3]], { r: 0.02, e: 1 }) });
  // A strong push field adds speed on top of the shot.
  const pushed = { ...box, fields: [{ shape: [-20, -20, 20, 20], push: [60, 0, 35] }] };
  for (const h of [box, pushed]) for (let i = 0; i < 90; i++) {
    let far = 0;
    run(h, [[0, 0]], [shot((i / 90) * Math.PI * 2, 1)], { fast: true, trace: (t, b) => { far = Math.max(far, Math.abs(b[0].x), Math.abs(b[0].z)); } });
    assert.ok(far < 3, `angle ${i}: ${far}`);
  }
  // A fast mover pushes the ball against a fixed wall. The ball must stay on its side.
  const press = make({ walls: [wall([-5, 6], [5, 6])], movers: [{ x: 0, z: -1, motion: { type: 'slide', to: [0, 0, 5.4], period: 1.2 }, walls: [wall([-4, 0], [4, 0])] }] });
  for (let i = 0; i < 12; i++) run(press, [[-2 + i * 0.3, 3]], [shot(i, 1)], { fast: true, trace: (t, b) => assert.ok(b[0].z < 6, `z ${b[0].z}`) });
});

test('balls always come to rest before the time limit', () => {
  const h = make({
    floors: [rect(-5, -3, 5, 40, 0, { surf: 'ice' })], walls: [wall([-3, 10], [3, 12], { boost: 9 })], posts: [post(1, 5, 0.5, { boost: 9 }), post(-2, 7, 0.5, { boost: 9 })],
    fields: [{ shape: { x: 0, z: 8, r: 6 }, swirl: 12, pull: 4 }, { shape: [-5, 14, 5, 18], belt: [0, -4] }], movers: [{ x: 0, z: 3, motion: { type: 'spin', period: 3 }, walls: [wall([-2, 0], [2, 0])] }]
  });
  const r = rng(4);
  for (let i = 0; i < 12; i++) {
    const res = run(h, [[0, 0], [2, 9], [-2, 15]], [shot(r() * 6, 1), shot(r() * 6, 1), shot(r() * 6, 1, { d: 3 })]);
    assert.ok(res.replay.dur <= MAX_T + 0.1);
  }
});

test('surfaces: ice rolls farther than stone, and sand stops the ball early', () => {
  const far = (surf) => run(make({ floors: [rect(-5, -3, 5, 200, 0, { surf })], cup: [4, 199] }), [[0, 0]], [shot(UP, 0.7)]).st.balls[0].z;
  const [ice, metal, stone, snow, sand, sticky] = ['ice', 'metal', 'stone', 'snow', 'sand', 'sticky'].map(far);
  assert.ok(ice > metal && metal > stone && stone > snow && snow > sand && sand > sticky && sticky > 0.5, [ice, metal, stone, snow, sand, sticky].join());
});

test('slopes: a weak shot rolls back, and a strong shot climbs to the upper floor', () => {
  const h = make({ floors: [rect(-3, -3, 3, 4), lane([0, 4, 0], [0, 10, 1.4], 6), rect(-3, 10, 3, 30, 1.4)], cup: [2, 28] });
  assert.ok(run(h, [[0, 2]], [shot(UP, 0.3)]).st.balls[0].z < 4.6);
  const up = run(h, [[0, 2]], [shot(UP, 0.9)]).st.balls[0];
  assert.ok(up.z > 10 && Math.abs(up.y - 1.4 - R) < 0.02);
});

test('movers: carry a ball, follow the clock, move once on a flag, and run backwards', () => {
  const lift = make({ floors: [rect(-3, -3, 3, 4), rect(-3, 10, 3, 40)], doors: [[0, 4, 2], [0, 10, 2]], movers: [{ x: 0, z: 5.6, motion: { type: 'slide', to: [0, 0, 2.8], period: 6 }, floors: [rect(-1.5, -1.5, 1.5, 1.5)] }] });
  const st = at(lift, [0, 5.6]);
  const res = simulate(lift, st, [null], { minT: 3 });
  assert.ok(Math.abs(res.st.balls[0].z - 8.4) < 0.1, `z ${res.st.balls[0].z}`);
  const gate = make({ movers: [{ x: 0, z: 5, motion: { type: 'once', when: 'go', to: [9, 0, 0], dur: 1 }, walls: [wall([-5, 0], [5, 0])] }] });
  assert.ok(run(gate, [[-3, 0]], [shot(UP, 0.8)]).st.balls[0].z < 5);
  const open = at(gate, [-3, 0]); open.flags.go = -5;
  assert.ok(simulate(gate, open, [shot(UP, 0.8)]).st.balls[0].z > 6);
  const belt = make({ floors: [rect(-5, -30, 5, 40)], fields: [{ shape: [-5, -30, 5, 40], belt: [0, 3], rev: 'back' }] });
  const back = at(belt, [0, 0]); back.flags.back = 0;
  assert.ok(run(belt, [[0, 0]], [null], { minT: 1 }).st.balls[0].z > 2);
  assert.ok(simulate(belt, back, [null], { minT: 1 }).st.balls[0].z < -2);
});

test('fields: push, pulse, low gravity, and lift', () => {
  const base = { floors: [rect(-9, -3, 9, 40)] }, x = (f) => run(make({ ...base, fields: [f] }), [[0, 0]], [shot(UP, 0.6)]).st.balls[0].x;
  const full = x({ shape: [-9, -3, 9, 40], push: [4, 0, 0] });
  assert.ok(full > 1);
  assert.ok(x({ shape: [-9, -3, 9, 40], push: [4, 0, 0], pulse: { period: 4, duty: 0.4 } }) < full);
  const air = (grav) => { let top = 0; run(make({ ...base, fields: [{ shape: [-9, -3, 9, 40], grav }] }), [[0, 0]], [shot(UP, 0.5, { card: { id: 'lompat' } })], { trace: (t, b) => { top = Math.max(top, b[0].y); } }); return top; };
  assert.ok(air(0.25) > air(1) * 2);
});

test('portal, cannon, pad, switch, and coins', () => {
  const h = make({
    floors: [rect(-5, -3, 5, 12), rect(-5, 20, 5, 40)],
    portals: [{ a: [0, 3], b: [0, 24], out: UP, r: 0.6 }], coins: [[0, 1.5]],
    carries: [{ at: [3, 4], r: 0.6, path: [[3, 0, 4], [3, 4, 12], [3, 0.4, 22]], time: 1, out: [0, 0, 2] }],
    pads: [{ x: -3, z: 4, r: 0.6, up: 7 }], switches: [{ x: -3, z: 1, r: 0.5, flag: 'on1', mode: 'on' }]
  });
  const r = run(h, [[0, 0], [3, 2], [-3, -1]], [shot(UP, 0.4), shot(UP, 0.4), shot(UP, 0.7)]), k = kinds(r);
  for (const e of ['portal', 'coin', 'carry', 'release', 'pad', 'switch']) assert.ok(k.includes(e), e);
  assert.ok(r.st.balls[0].z > 23 && r.st.balls[1].z > 21);
  assert.equal(r.gains[0].coins, 1);
  assert.ok(r.st.flags.on1 !== undefined);
  assert.ok(r.st.taken.includes(0));
});

test('breakable pieces stay broken: fast hit, bomb, scheduled strike, and used floor', () => {
  const h = make({
    floors: [rect(-5, -3, 5, 6), rect(-1, 6, 1, 8, 0, { id: 'ice', crumble: 0.3, uses: 2 }), rect(-5, 8, 5, 40), rect(6, -3, 9, 0, 0, { id: 'glass', weak: true })],
    walls: [wall([-4, 3], [-2, 3], { brk: 'w1' })], doors: [[0, 6, 1], [0, 8, 1]], strikes: [{ t: 0.2, x: 7.5, z: -1.5, r: 2, rd: 0 }], event: { round: 3, flag: 'ev', dur: 1 }
  });
  assert.ok(!run(h, [[-3, 0]], [shot(UP, 0.4)]).st.broken.w1);
  const hit = run(h, [[-3, 0]], [shot(UP, 1)]);
  assert.ok(hit.st.broken.w1 && kinds(hit).includes('break'));
  assert.ok(simulate(h, { ...hit.st, balls: at(h, [-3, 0]).balls }, [shot(UP, 0.5)]).st.balls[0].z > 3.5);
  assert.ok(run(h, [[0, 0]], [shot(UP, 0.05, { card: { id: 'bom', x: -3, z: 2.5 } })]).st.broken.w1);
  const once = run(h, [[0, 3]], [shot(UP, 0.8)]);
  assert.equal(once.st.uses.ice, 1); assert.ok(!once.st.broken.ice);
  assert.ok(simulate(h, { ...once.st, balls: at(h, [0, 3]).balls }, [shot(UP, 0.8)]).st.broken.ice);
  const st = at(h, [0, 0]); st.round = 3;
  assert.equal(startEvent(h, st).flag, 'ev');
  assert.equal(startEvent(h, st), null, 'the event starts only once');
  st.extras = [{ type: 'es', x: 2, z: 2, r: 1, until: 3 }];
  const ev = simulate(h, st, [null], { minT: 1 });
  assert.ok(ev.st.broken.glass);
  assert.equal(ev.st.extras.length, 1, 'the event does not use up a round of a card');
  assert.ok(!kinds(simulate(h, ev.st, [null])).includes('strike'), 'rd 0 runs only in the event');
});

test('tilting floor and bouncy posts move the ball', () => {
  const x = (tilt) => run(make({ floors: [disc(0, 0, 4, 0, { rail: false, ...tilt }), rect(-5, 6, 5, 40)] }), [[2.5, 0]], [null], { limit: 1.5 }).st.balls[0].x;
  assert.equal(x({}), 2.5);
  assert.ok(x({ tilt: { max: 0.35, k: 0.12 } }) > 2.8, 'the ball rolls to the heavy side');
  const soft = make({ posts: [post(0, 4, 0.5)] }), hard = make({ posts: [post(0, 4, 0.5, { boost: 9 })] });
  assert.ok(run(hard, [[0, 1.5]], [shot(UP, 0.3)]).st.balls[0].z < run(soft, [[0, 1.5]], [shot(UP, 0.3)]).st.balls[0].z - 0.8);
});

test('hazards: fall, liquid, and rising liquid return the ball to its last dry place', () => {
  const h = make({ floors: [rect(-2, -3, 2, 8, 0, { rail: false }), rect(-5, 8, 5, 40, 1.2)], liquid: { y: -1, kind: 'goo', rise: { to: 0.6, dur: 1, when: 'flood' } } });
  const r = run(h, [[1, 2]], [shot(0, 0.8)]);
  assert.ok(kinds(r).includes('splash') && r.gains[0].out);
  assert.deepEqual([r.st.balls[0].x, r.st.balls[0].z], [1, 2]);
  assert.ok(kinds(run(make({ floors: [rect(-2, -3, 2, 40, 0, { rail: false })] }), [[1, 2]], [shot(0, 0.8)])).includes('fall'));
  for (let y = 5; y < 40; y += 0.7) assert.ok(Math.abs(run(make(), [[0, 3, y]], [null], { minT: 5 }).st.balls[0].y - R) < 0.02, `a ball that drops ${y} units lands on the floor`);
  const st = at(h, [0, 9, 1.2]); st.balls[0].homes.push([0, R, 2]); Object.assign(st.balls[0], { y: R, z: 2 }); st.flags.flood = 0;
  const f = simulate(h, st, [null], { minT: 2 });
  assert.equal(f.st.balls[0].z, 9, 'the flooded place is not used again');
});

test('scoring: points by round, first bonus, knock bonus, and cup speed', () => {
  const h = make({ floors: [rect(-5, -3, 5, 40)], cup: [0, 6] });
  for (let round = 1; round <= 6; round++) {
    const st = at(h, [0, 3], [4, 20]); st.round = round;
    const r = simulate(h, st, [shot(UP, 0.45), null]);
    assert.equal(r.gains[0].points, POINTS[round - 1] + 2);
    assert.equal(r.st.balls[0].done, round);
  }
  const two = at(h, [0, 3], [0, 9]), r2 = simulate(h, two, [shot(UP, 0.45), shot(-UP, 0.45, { d: 2 })]);
  assert.deepEqual(r2.gains.map((g) => g.points), [12, 10]);
  assert.ok(!run(h, [[0, 3]], [shot(UP, 1)]).st.balls[0].done, 'a ball that is too fast passes over the cup');
  const edge = make({ floors: [rect(-2, -3, 2, 40, 0, { rail: false })] }), k = run(edge, [[-1.2, 0], [1.2, 0]], [shot(0, 0.9), null]);
  assert.ok(k.gains[1].out && k.gains[0].knocks === 1 && k.gains[0].points === 2);
});

test('cards: every card changes the round, in the documented order', () => {
  const h = make(), play = (id, extra = {}, places = [[0, 0], [0, 4]], s = shot(UP, 0.7)) => run(h, places, [{ ...s, card: { id, ...extra } }, null]);
  assert.deepEqual([...CARD_ORDER].sort(), Object.keys(CARDS).sort());
  const plain = run(h, [[0, 0], [0, 4]], [shot(UP, 0.7), null]);
  assert.ok(plain.st.balls[1].z > 6);
  const ghost = play('hantu'); assert.equal(ghost.st.balls[1].z, 4); assert.ok(ghost.st.balls[0].z > 5);
  const heavy = play('berat'); assert.ok(heavy.st.balls[0].z > plain.st.balls[0].z + 2);
  const swap = play('tukar', { to: 1 }, [[0, 0], [3, 12]], shot(UP, 0.04)); assert.ok(swap.st.balls[0].z > 11.9 && swap.st.balls[1].z < 0.1);
  const block = play('tembok', { x: 0, z: 2.4 }, [[0, 0], [3, 12]]); assert.ok(block.st.balls[0].z < 2.4); assert.equal(block.st.extras.length, 1);
  const smash = play('tembok', { x: 0, z: 2.4 }, [[0, 0], [3, 12]], shot(UP, 1)); assert.equal(smash.st.extras.length, 0, 'a very fast ball breaks the wall');
  const free = run(h, [[0, 0], [3, 12]], [shot(UP, 0.7), null]);
  assert.ok(play('es', { x: 0, z: 5 }, [[0, 0], [3, 12]]).st.balls[0].z > free.st.balls[0].z + 0.8);
  assert.ok(play('bom', { x: 0, z: 3 }, [[0, -2], [0, 4]], shot(UP, 0.04)).st.balls[1].z > 5.5);
  let top = 0; run(h, [[0, 0], [3, 12]], [shot(UP, 0.7, { card: { id: 'lompat' } }), null], { trace: (t, b) => { top = Math.max(top, b[0].y); } }); assert.ok(top > 1);
  const near = make({ cup: [2, 7] }); // the shot misses the hole without the magnet
  const x = (card) => run(near, [[0, 0]], [shot(UP, 0.55, card ? { card: { id: 'magnet' } } : {})]).st.balls[0];
  assert.ok(x(true).x > x(false).x + 0.5);
  const order = simulate(h, at(h, [0, 0], [3, 3], [-3, 3]), [shot(UP, 0.1, { card: { id: 'lompat' } }), shot(UP, 0.1, { card: { id: 'tukar', to: 0 } }), shot(UP, 0.1, { card: { id: 'es', x: 0, z: 5 } })]);
  assert.deepEqual(order.replay.events.filter((e) => e.k === 'card').map((e) => e.id), ['tukar', 'es', 'lompat']);
});

test('cards against a rival: Pusing, Rantai, Kentut, Copet, and Cermin that sends them back', () => {
  const h = make(), go = (places, shots) => run(h, places, shots), two = [[0, 0], [3, 0]], cards = (r) => r.replay.events.filter((e) => e.k === 'card');
  const c = (id, to, o = {}) => ({ card: { id, ...(to === undefined ? {} : { to }), ...o } });
  const dizzy = go(two, [shot(UP, 0.5, c('pusing', 1)), shot(UP, 0.5)]); assert.ok(Math.abs(dizzy.st.balls[1].x - 3) > 1.5 && Math.abs(dizzy.st.balls[0].x) < 0.1);
  const back = go(two, [shot(UP, 0.5, c('pusing', 1)), shot(UP, 0.5, c('cermin'))]); assert.ok(Math.abs(back.st.balls[0].x) > 1.5 && Math.abs(back.st.balls[1].x - 3) < 0.1);
  assert.deepEqual(cards(back).map((e) => [e.id, e.back]), [['cermin', undefined], ['pusing', 1]]);
  const bomb = go([[0, 0], [3, 5]], [shot(UP, 0.1, c('bom', undefined, { x: 3, z: 4 })), shot(UP, 0.1, c('cermin'))]); assert.ok(Math.hypot(bomb.st.balls[0].x, bomb.st.balls[0].z) > 2 && Math.abs(bomb.st.balls[1].x - 3) < 0.1);
  const close = go([[0, 0], [-1.5, 0]], [shot(UP, 0.04, c('bom', undefined, { x: -1.5, z: 0 })), shot(UP, 0.04, c('cermin'))]); assert.ok(Math.abs(close.st.balls[1].x + 1.5) < 0.1 && Math.hypot(close.st.balls[0].x, close.st.balls[0].z) > 1.5, 'the blast that comes back does not move the mirror');
  const cliff = make({ floors: [rect(-5, -3, 5, 40, 0, { rail: false })] }), drag = run(cliff, [[4, 5], [4, 7]], [shot(0, 1, c('rantai', 1)), shot(UP, 0.04, { d: 3 })]); assert.ok(drag.gains[1].out && drag.gains[0].knocks === 1, 'the owner of the rope gets the points');
  for (const id of ['tukar', 'rantai']) { const r = go([[0, 0], [3, 5]], [shot(UP, 0.04, c(id, 1)), shot(UP, 0.6, c('cermin'))]); assert.ok(r.st.balls[0].z < 1, `${id} does nothing`); assert.equal(cards(r)[1].fail, 1); }
  const free = go([[0, 0], [2, 0]], [shot(UP, 0.04), shot(UP, 0.8)]), rope = go([[0, 0], [2, 0]], [shot(UP, 0.04, c('rantai', 1)), shot(UP, 0.8)]);
  assert.ok(rope.st.balls[0].z > 4 && rope.st.balls[1].z < free.st.balls[1].z - 4, 'both balls feel the rope');
  const gas = go([[0, 0], [1, -0.8], [0, 1.6]], [shot(UP, 0.6, c('kentut')), null, null]), calm = go([[0, 0], [1, -0.8], [0, 1.6]], [shot(UP, 0.6), null, null]);
  assert.ok(gas.st.balls[1].x > 3 && Math.abs(calm.st.balls[1].x - 1) < 0.01 && gas.st.balls[2].z > calm.st.balls[2].z + 1);
  assert.deepEqual(go([[0, 0], [0, 4], [3, 8]], [shot(UP, 0.9, c('copet')), null, null]).gains[0].steals, [1]);
});

test('the card list of the reveal matches the simulation', () => {
  const h = make(), st = at(h, [0, 0], [3, 3], [-3, 3], [2, 9]);
  const shots = [shot(UP, 0.1, { card: { id: 'es', x: 0, z: 60 } }), shot(UP, 0.1, { card: { id: 'tukar', to: 0 } }), shot(UP, 0.1, { card: { id: 'tembok', x: 1, z: 6 } }), shot(UP, 0.1, { card: { id: 'tukar', to: 9 } })];
  const plan = cardPlan(h, st, shots), res = simulate(h, st, shots);
  assert.deepEqual(plan.map((c) => c.id), ['tukar', 'tembok', 'es'], 'a swap with nobody is not a card');
  assert.deepEqual(res.replay.events.filter((e) => e.k === 'card').map((e) => [e.b, e.id]), plan.map((c) => [c.b, c.id]));
  assert.deepEqual(res.st.extras, plan.filter((c) => c.extra).map((c) => c.extra));
  assert.ok(plan[2].z < 50 && plan[2].z > 38, 'a spot outside of the course moves to its edge');
});

test('the drawn movement is as smooth as the simulation, and a hit stays sharp', () => {
  const h = make({ floors: [rect(-5, -3, 5, 200)], cup: [4, 199], walls: [wall([-5, 14], [5, 14])] }), real = [];
  const { replay } = run(h, [[0, 0]], [shot(UP + 0.2, 0.9)], { trace: (t, b) => real.push([t, b[0].x, b[0].z]) });
  const path = decodePath(replay.paths[0]), speed = (list) => list.slice(1).map((q, i) => Math.hypot(q[1] - list[i][1], q[2] - list[i][2]) * 60);
  const drawn = real.filter((_, i) => i % 2 === 0).map(([t]) => { let i = 0; while (i < path.length - 1 && path[i + 1][0] <= t) i++; const p = pathAt(path, i, t); return [t, p[0], p[2]]; });
  const jumps = (v) => v.slice(1).map((q, i) => Math.abs(q - v[i])).filter((q) => q < 1), mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const truth = jumps(speed(real.filter((_, i) => i % 2 === 0)));
  assert.ok(mean(jumps(speed(drawn))) < mean(truth) * 2.5, `${mean(jumps(speed(drawn)))} ${mean(truth)}`);
  drawn.forEach((q, i) => assert.ok(Math.hypot(q[1] - real[i * 2][1], q[2] - real[i * 2][2]) < 0.05, `off at ${q[0]}`));
  assert.ok(drawn.every((q) => q[2] < 14), 'the ball never passes the wall');
});

test('a wall card: any place, any angle, never on the hole, and gone when it breaks', () => {
  const h = make({ cup: [0, 20] }), st = at(h, [0, 0], [3, 1]), wallAt = (o) => cardPlan(h, st, [shot(UP, 0.1, { card: { id: 'tembok', ...o } }), null])[0].extra;
  assert.equal(wallAt({ x: 1, z: 35, a: 0.7 }).a, 0.7);
  assert.ok(Math.abs(Math.sin(wallAt({ x: 0, z: 8 }).a)) < 0.2, 'without an angle it stands across the way');
  for (let k = 0; k < 40; k++) {
    const a = k * 0.4, e = wallAt({ x: Math.cos(k) * 1.2, z: 20 + Math.sin(k * 1.7) * 1.2, a }), c = Math.cos(a), q = Math.sin(a), u = Math.max(-1.3, Math.min(1.3, (0 - e.x) * c + (20 - e.z) * q));
    assert.ok(Math.hypot(e.x + c * u, e.z + q * u - 20) > 1, `wall ${k} covers the hole`);
  }
  assert.equal(cleanShot({ a: 1, p: 1, card: { id: 'tembok', x: 1, z: 1, a: 'x' } }, { cards: ['tembok'] }).card.a, undefined);
  // A bomb next to a wall breaks it, and the screen gets an event for it.
  const both = run(h, [[0, 0], [3, 1]], [shot(UP, 0.05, { card: { id: 'tembok', x: 0, z: 8 } }), shot(UP, 0.05, { card: { id: 'bom', x: 1, z: 8 } })]);
  assert.equal(both.st.extras.length, 0); assert.ok(both.replay.events.some((e) => e.k === 'break' && e.id === 'tembok'));
  // A fast ball that only touches the end of the wall does not break it.
  const touch = at(h, [-0.42, 0]); touch.extras = [{ type: 'tembok', x: 0, z: 3, a: UP, until: 5 }];
  assert.equal(simulate(h, touch, [shot(UP, 1)]).st.extras.length, 1);
});

test('aim preview: starts at the ball, also when a moving floor carries it before the shot', () => {
  const hole = make({ floors: [rect(-6, -3, 6, 3), rect(-6, 9, 6, 40)], movers: [{ x: -3, z: 6, motion: { type: 'slide', to: [6, 0, 0], period: 6 }, floors: [rect(-1.5, -3, 1.5, 3)] }] });
  const pts = previewShot(hole, at(hole, [-3, 6]), 0, shot(UP, 0.5, { d: 2.4 }));
  assert.ok(pts.length > 5 && pts[0][0] > 1, `${pts.length} points, start ${pts[0]}`);
});

test('launch delay is respected, and a player without a shot stays', () => {
  const r = run(make(), [[0, 0], [3, 0]], [shot(UP, 0.5, { d: 2 }), null]);
  const s = r.replay.events.find((e) => e.k === 'shot');
  assert.ok(Math.abs(s.t - 2) < 0.02);
  assert.deepEqual([r.st.balls[1].x, r.st.balls[1].z], [3, 0]);
});

test('start positions never overlap, and nobody moves without a shot', () => {
  for (let n = 1; n <= 6; n++) {
    const st = newHole(make(), n), r = simulate(make(), st, st.balls.map(() => null));
    r.st.balls.forEach((b, i) => assert.ok(Math.hypot(b.x - st.balls[i].x, b.z - st.balls[i].z) < 0.001, `${n} players`));
  }
});

test('cleanShot refuses bad input and limits the values', () => {
  const p = { cards: ['bom', 'tukar'] };
  for (const bad of [null, 3, 'x', {}, { a: 'q', p: 1 }, { a: 1, p: NaN }, { a: Infinity, p: 1 }]) assert.equal(cleanShot(bad, p), null);
  const s = cleanShot({ a: 100, p: 9, d: 99, x: 5, card: { id: 'bom', x: 1, z: 2, evil: 1 } }, p);
  assert.ok(Math.abs(s.a) < Math.PI * 2 && s.p === 1 && s.d === 3);
  assert.deepEqual(s.card, { id: 'bom', x: 1, z: 2 });
  assert.equal(cleanShot({ a: 1, p: 1, card: { id: 'es', x: 1, z: 1 } }, p).card, undefined, 'card is not in the hand');
  assert.equal(cleanShot({ a: 1, p: 1, card: { id: 'constructor' } }, p).card, undefined);
  assert.equal(cleanShot({ a: 1, p: 1, card: { id: 'bom', x: 'a', z: 1 } }, p).card, undefined);
  assert.equal(cleanShot({ a: 1, p: -5 }, p).p, 0.04);
  assert.ok(SHOT_SPEED < SPEED_CAP);
});

test('navigation: a closed wall removes the route, and a flag opens it', () => {
  const h = make({ walls: [wall([-5, 10], [5, 10], { when: '!open' })] }), st = at(h, [0, 0]);
  assert.equal(navCost(h, st, st.balls[0]), Infinity);
  st.flags.open = 0;
  assert.ok(navCost(h, st, st.balls[0]) < 60);
});

test('spawn area: big on every hole, balls never overlap, and a place outside moves to the closest one inside', () => {
  for (const c of COURSES) for (const h of c.holes) {
    const spots = spawnSpots(h); assert.ok(spots.length >= 0.99 * (AREA.side * 20 + 1) * Math.round((AREA.back + AREA.front) * 10 + 1), `${c.id} ${h.name}: the picture shows the whole area`); // a corner can be missing
    for (const p of compile(h).coins) assert.ok(spots.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 0.6), `${c.id} ${h.name}: no coin in the area`);
    const st = newHole(h, 6), far = spawnSpot(h, 50, -50); assert.ok(spots.some((p) => p.x === far.x && p.z === far.z));
    for (const at of [Array(6).fill(far), Array(6).fill({ x: spots[300].x, z: spots[300].z }), [far, null, far, null, null, far]]) {
      const s = placeBalls(h, st, at);
      s.balls.forEach((b, i) => { assert.ok(!at[i] || spots.some((p) => p.x === b.x && p.z === b.z)); assert.ok(navCost(h, s, b) < 200); assert.deepEqual(b.homes, [[b.x, b.y, b.z]]); for (const q of s.balls.slice(i + 1)) assert.ok(Math.hypot(b.x - q.x, b.z - q.z) >= R * 2); });
    }
    const C = compile(h); assert.ok(C.coins.length >= 10 && C.coins.filter((p) => p.v === 3).length === 1, `${c.id} ${h.name}: coins`);
  }
});
