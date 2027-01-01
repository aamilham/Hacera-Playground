import test from 'node:test';
import assert from 'node:assert/strict';
import { BOTS, styleOf } from '../games/golf/bots.js';
import { botReact } from '../games/golf/emotes.js';
import { CARDS, revealTimes } from '../games/golf/engine.js';
import { TIME, actGolf, createGolfRoom, joinGolf, leaveGolf, nextDeadline, reactGolf, registerCourse, tick, viewFor } from '../games/golf/room.js';
import { COURSES } from '../games/golf/worlds/all-courses.js';

COURSES.forEach(registerCourse);
const T0 = 1_000_000;

// A room with people (a, b, ...) and a clock that jumps to the next deadline.
function setup(ids = ['a', 'b'], settings = { quick: true, worlds: ['kuil'] }) {
  const x = { room: createGolfRoom('gf1234', 5), now: T0, outs: [] };
  x.act = (id, type, o = {}) => { const r = actGolf(x.room, id, { type, ...o }, x.now); if (r.out?.replay) x.outs.push(r.out); return r; };
  x.next = () => { const at = nextDeadline(x.room); assert.ok(at > 0, `no deadline in ${x.room.phase}`); x.now = Math.max(x.now, at); const o = tick(x.room, x.now); if (o?.replay) x.outs.push(o); return o; };
  x.until = (phase) => { for (let i = 0; i < 80 && x.room.phase !== phase; i++) x.next(); assert.equal(x.room.phase, phase); };
  x.load = (...who) => who.forEach((id) => x.act(id, 'loaded', { match: x.room.match, world: Math.floor(x.room.holeNo / 3) }));
  x.shoot = (id, shot = { a: 1.57, p: 0.5, d: 0 }) => x.act(id, 'shoot', { round: x.room.st.round, hole: x.room.holeNo, shot });
  x.see = (id) => viewFor(x.room, id, x.now);
  ids.forEach((id) => assert.ok(joinGolf(x.room, id, `P-${id}`, x.now).ok));
  assert.ok(x.act('a', 'set_settings', { settings }).ok);
  return x;
}
const started = (...args) => { const x = setup(...args); assert.ok(x.act('a', 'start_game').ok); return x; };
const aiming = (...args) => { const x = started(...args); x.load(...x.room.players.map((p) => p.id)); x.until('aim'); return x; };

test('lobby: limits, host rights, bots, colors, and settings', () => {
  const x = setup(['a']);
  assert.equal(x.act('a', 'start_game').ok, false, 'one player is not enough');
  assert.equal(x.act('z', 'add_bot').ok, false);
  joinGolf(x.room, 'b', '   ', x.now);
  assert.equal(x.room.players[1].name, 'Pemain');
  for (const t of ['add_bot', 'remove_bot', 'set_settings', 'start_game', 'back_to_lobby']) assert.equal(x.act('b', t).ok, false, t);
  for (let i = 0; i < 4; i++) assert.ok(x.act('a', 'add_bot').ok);
  assert.equal(x.act('a', 'add_bot').ok, false, 'six players at most');
  assert.equal(joinGolf(x.room, 'c', 'C', x.now).ok, false);
  assert.equal(new Set(x.room.players.map((p) => p.color)).size, 6);
  assert.equal(new Set(x.room.players.map((p) => p.name)).size, 6);
  const bot = x.room.players[2].color; assert.ok(x.act('b', 'color', { color: bot }).ok); assert.equal(x.room.players[1].color, bot);
  assert.equal(x.act('b', 'color', { color: x.room.players[0].color }).ok, false);
  assert.equal(x.act('b', 'color', { color: 17 }).ok, false);
  x.act('a', 'set_settings', { settings: { worlds: ['kuil', 'nope', 'kuil', 'gunung'], quick: false } });
  assert.deepEqual(x.room.settings, { worlds: ['kuil', 'gunung'], quick: false });
  assert.ok(x.act('a', 'remove_bot').ok); assert.equal(x.room.players.length, 5);
  assert.equal(x.act('a', 'hack').ok, false);
});

test('loading: starts when all are ready, or after 45 s with a bot for the late player', () => {
  const x = started(['a', 'b', 'c']);
  assert.equal(x.room.phase, 'loading');
  assert.equal(nextDeadline(x.room), T0 + 45000);
  x.load('a', 'b');
  assert.equal(x.room.phase, 'loading');
  assert.deepEqual(x.see('a').players.map((p) => p.loaded), [true, true, false]);
  x.load('c');
  assert.equal(x.room.phase, 'intro');

  const y = started(['a', 'b', 'c']);
  y.load('a', 'b'); y.now = T0 + 44999; assert.equal(tick(y.room, y.now), null);
  y.next(); assert.equal(y.room.phase, 'intro');
  y.until('aim');
  assert.equal(y.shoot('c').ok, false, 'a client that is not ready cannot shoot');
  y.shoot('a'); y.shoot('b');
  assert.equal(y.room.phase, 'reveal', 'the late player does not block the round');
  y.next();
  assert.ok(y.outs.at(-1).replay.events.some((e) => e.k === 'shot' && e.b === 2), 'a bot shoots for the late player');
  y.until('aim'); y.load('c');
  assert.ok(y.shoot('c').ok);
  assert.equal(y.room.phase, 'aim', 'now the round waits for this player');
});

test('nobody has the world: the room waits longer and does not start', () => {
  const x = started();
  x.next();
  assert.equal(x.room.phase, 'loading');
  assert.ok(nextDeadline(x.room) > x.now);
  x.act('a', 'loaded', { match: 99, world: 0 }); assert.equal(x.room.players[0].loaded, -1, 'message of another match');
});

test('choices are secret until launch', () => {
  const x = aiming(['a', 'b', 'c']);
  x.room.players[0].cards = ['bom', 'es']; x.room.players[1].cards = ['es'];
  assert.ok(x.shoot('a', { a: 0.777, p: 0.654, d: 1.3, card: { id: 'bom', x: 1.234, z: 2.345 } }).ok);
  assert.equal(x.see('b').shots, null);
  const raw = JSON.stringify(x.see('b'));
  for (const s of ['0.777', '0.654', '1.234', '"shot":{', 'bom', '"salt"', '"seed"']) assert.ok(!raw.includes(s), s);
  for (const id of ['"a"', '"c"']) assert.ok(!raw.includes(`"id":${id}`), 'player ids stay secret');
  assert.equal(x.see('b').players[0].locked, true);
  assert.equal(x.see('b').players[0].cards, 2);
  assert.equal(x.see('a').me.shot.p, 0.654, 'the owner sees the shot after a reconnect');
  assert.equal(x.see('nobody').me, null);
});

test('aim: ends early when all are locked, or at the deadline. Late and wrong shots are refused', () => {
  const x = aiming();
  const { round } = x.room.st;
  assert.equal(x.act('a', 'shoot', { round: round + 1, hole: 0, shot: { a: 1, p: 1 } }).ok, true); // too late: ignored
  assert.equal(x.room.players[0].shot, null);
  for (const shot of [null, 'x', { a: 'q', p: 2 }, {}]) assert.equal(x.act('a', 'shoot', { round, hole: 0, shot }).ok, false);
  x.shoot('a'); x.act('a', 'unlock'); assert.equal(x.room.players[0].shot, null);
  x.shoot('a'); x.shoot('b');
  assert.equal(x.room.phase, 'reveal');
  assert.equal(x.shoot('a').ok, false, 'not in the aim phase');

  const y = aiming(), before = { ...y.room.st.balls[1] };
  y.shoot('a', { a: 1.57, p: 0.05, d: 0 }); y.next();
  assert.equal(y.room.phase, 'reveal'); y.next(); assert.equal(y.room.phase, 'roll');
  assert.ok(y.now >= y.room.ends - 60000 && y.now - T0 >= TIME.aim);
  assert.ok(Math.hypot(y.room.st.balls[1].x - before.x, y.room.st.balls[1].z - before.z) < 0.001, 'no shot: the ball stays');
});

test('bots: random names without doubles, and each one has a style', () => {
  const seen = new Set();
  for (let salt = 0; salt < 60; salt++) {
    const room = createGolfRoom('b', salt); joinGolf(room, 'a', BOTS[salt % 7].name, T0); // a person can have the name of a bot
    for (let i = 0; i < 5; i++) assert.ok(actGolf(room, 'a', { type: 'add_bot' }, T0 + i).ok);
    const names = room.players.filter((p) => p.bot).map((p) => p.name); assert.equal(new Set(names).size, 5); names.forEach((n) => seen.add(n));
  }
  assert.equal(seen.size, BOTS.length, 'every bot plays sometimes');
  for (const b of BOTS) assert.ok(b.tag && b.like.every((c) => CARDS[c]) && styleOf(b.name).fall !== undefined);
  assert.equal(styleOf(false).aim, styleOf('Rani').aim);
  assert.ok(BOTS.every((b) => b.name === 'Messi' || styleOf(b.name).aim > styleOf('Messi').aim), 'Messi is the most accurate');
});

test('reveal: all choices show, the time fits the cards, and nobody can change a shot', () => {
  const x = aiming(['a', 'b', 'c']);
  x.room.players[0].cards = ['tembok']; x.room.players[1].cards = ['berat'];
  x.shoot('a', { a: 1.5, p: 0.3, d: 1.2, card: { id: 'tembok', x: 0.4, z: 5 } }); x.shoot('b', { a: 1.4, p: 0.8, card: { id: 'berat' } });
  assert.equal(x.see('a').shots, null); x.next();
  assert.equal(x.room.phase, 'reveal');
  assert.equal(x.room.ends - x.now, revealTimes(2).total * 1000);
  const { shots } = x.see('c');
  assert.deepEqual([shots[0].d, shots[1].p, shots[0].card.id, shots[2]], [1.2, 0.8, 'tembok', null]);
  assert.ok(!JSON.stringify(x.see('c')).includes('"id":"a"'), 'player ids stay secret');
  x.act('a', 'unlock'); assert.ok(x.room.players[0].shot, 'the shot is final');
  leaveGolf(x.room, 'b', x.now); assert.equal(x.room.phase, 'reveal');
  const out = x.next();
  assert.equal(out.type, 'launch'); assert.equal(x.see('a').shots, null);
  assert.ok(Math.abs(x.room.ends - x.now - out.replay.dur * 1000 - TIME.settle) < 1, 'no time for slow motion in the roll');
  assert.deepEqual(out.replay.events.filter((e) => e.k === 'card').map((e) => e.id), ['tembok', 'berat']);
});

test('nobody shoots: there is nothing to reveal', () => {
  const x = aiming(); assert.equal(x.next().type, 'launch'); assert.equal(x.room.phase, 'roll');
});

test('used cards leave the hand, and only owned cards work', () => {
  const x = aiming();
  x.room.players[0].cards = ['hantu', 'hantu', 'berat'];
  x.shoot('a', { a: 1.5, p: 0.3, card: { id: 'hantu' } }); x.shoot('b', { a: 1.5, p: 0.3, card: { id: 'zzz' } }); x.next();
  assert.deepEqual(x.room.players[0].cards, ['hantu', 'berat']);
  assert.equal(x.outs.at(-1).replay.events.filter((e) => e.k === 'card').length, 1);
});

test('Copet: the thief gets a coin, and the victim never goes below zero', () => {
  for (const [had, left] of [[2, 1], [0, 0]]) {
    const x = aiming(), [a, b] = x.room.players, st = x.room.st; a.cards = ['copet']; a.coins = 0; b.coins = had;
    Object.assign(st.balls[0], { x: 0, z: 0 }); Object.assign(st.balls[1], { x: 0, z: 1.2 });
    x.shoot('a', { a: Math.PI / 2, p: 0.5, d: 0, card: { id: 'copet' } }); x.shoot('b', { a: Math.PI / 2, p: 0.04, d: 3 }); x.until('roll');
    const got = x.outs.at(-1).replay.events.filter((e) => e.k === 'coin'), own = got.filter((e) => e.b === 0).length;
    assert.equal(a.coins, 1 + own); assert.equal(b.coins, left + got.length - own);
  }
});

test('Copet: two thieves who hit each other get the same result in every seat', () => {
  for (const [ca, cb, want] of [[0, 0, [1, 1]], [1, 0, [1, 1]], [0, 1, [1, 1]], [2, 2, [2, 2]]]) {
    const x = aiming(), [a, b] = x.room.players, st = x.room.st; a.cards = ['copet']; b.cards = ['copet']; a.coins = ca; b.coins = cb;
    Object.assign(st.balls[0], { x: 0, z: 0 }); Object.assign(st.balls[1], { x: 0, z: 0.8 });
    x.shoot('a', { a: Math.PI / 2, p: 0.1, d: 0, card: { id: 'copet' } }); x.shoot('b', { a: -Math.PI / 2, p: 0.1, d: 0, card: { id: 'copet' } }); x.until('roll');
    assert.deepEqual([a.coins, b.coins], want, `${ca} ${cb}`);
  }
});

test('spawn area: the place is secret until the reveal, always inside the area, and only for round 1', () => {
  const x = aiming(), start = structuredClone(x.room.st.balls);
  x.room.players[0].cards = ['tukar']; x.shoot('a', { a: 1.5, p: 0.3, at: { x: 1.2, z: 0.5 }, card: { id: 'tukar', to: 1 } });
  assert.equal(x.room.players[0].shot.card, undefined, 'no swap while the places are secret');
  const seen = JSON.stringify(x.see('b')); assert.ok(!seen.includes('"at"')); assert.deepEqual(x.see('b').st.balls, start); assert.deepEqual(x.see('a').me.shot.at, x.room.players[0].shot.at);
  x.shoot('b', { a: 1.5, p: 0.3, at: { x: 900, z: -900 } }); assert.equal(x.room.phase, 'reveal');
  const [a, b] = x.see('b').st.balls; assert.ok(Math.hypot(a.x - 1.2, a.z - 0.5) < 0.1); assert.ok(Math.abs(b.x) <= 2.1 && Math.abs(b.z) <= 1.5); assert.deepEqual(a.homes, [[a.x, a.y, a.z]]);
  assert.ok(x.see('b').shots[0].at); for (let i = 0; i < 80 && x.room.st.round < 2; i++) x.next(); x.until('aim');
  const before = structuredClone(x.room.st.balls); x.shoot('a', { a: 1.5, p: 0.3, at: { x: 0, z: 0 } }); assert.equal(x.room.players[0].shot.at, undefined); assert.deepEqual(x.room.st.balls, before);
  for (const at of [null, 5, {}, { x: '1', z: 0 }, { x: NaN, z: 0 }]) { const y = aiming(); assert.ok(y.shoot('a', { a: 1, p: 0.3, at }).ok); assert.equal(y.room.players[0].shot.at, undefined); }
});

test('shop: new cards cost 1, then 2, then 3, and the next shop starts at 1 again', () => {
  const x = aiming(); assert.equal(x.act('a', 'reroll').ok, false, 'not outside the shop'); x.until('shop');
  const p = x.room.players[0]; p.cards = []; p.coins = 5; const first = [...p.offers], other = [...x.room.players[1].offers];
  assert.ok(x.act('a', 'reroll').ok); assert.equal(p.coins, 4); assert.ok(p.offers.every((c) => !first.includes(c))); assert.equal(new Set(p.offers).size, 3); assert.deepEqual(x.room.players[1].offers, other);
  assert.equal(x.see('a').me.reroll, 2); assert.ok(x.act('a', 'reroll').ok); assert.equal(p.coins, 2); assert.equal(x.act('a', 'reroll').ok, false, '3 coins now');
  p.coins = 9; p.cards = ['es', 'es', 'es']; assert.equal(x.act('a', 'reroll').ok, false, 'the hand is full');
  x.act('a', 'ready', { phase: 'shop' }); x.act('b', 'ready', { phase: 'shop' }); x.until('shop'); assert.equal(x.see('a').me.reroll, 1);
});

test('shop: buy with coins, hand limit, and price check', () => {
  const x = aiming();
  x.until('shop');
  const p = x.room.players[0], offers = [...p.offers];
  assert.equal(offers.length, 3); assert.equal(new Set(offers).size, 3);
  assert.equal(viewFor(x.room, 'b', x.now).me.offers.length, 3);
  p.coins = 0; p.cards = [];
  assert.equal(x.act('a', 'buy', { index: 0 }).ok, false);
  p.coins = 9; assert.ok(x.act('a', 'buy', { index: 0 }).ok); assert.deepEqual(p.cards, [offers[0]]); assert.ok(p.coins < 9);
  assert.equal(x.act('a', 'buy', { index: 0 }).ok, false, 'sold');
  assert.equal(x.act('a', 'buy', { index: 7 }).ok, false);
  p.cards = ['es', 'es', 'es']; assert.equal(x.act('a', 'buy', { index: 1 }).ok, false);
  assert.ok(nextDeadline(x.room) - x.now <= TIME.shop);
  x.act('a', 'ready', { phase: 'result' }); assert.ok(!x.room.players[0].ready, 'a late message for the old phase');
  x.act('a', 'ready', { phase: 'shop' }); assert.equal(x.room.phase, 'shop'); x.act('b', 'ready', { phase: 'shop' }); assert.equal(x.room.phase, 'intro');
  assert.equal(x.room.holeNo, 1); assert.equal(p.offers, null);
});

test('disconnect: a bot plays, the host moves, and a reconnect returns the same seat', () => {
  const x = aiming(['a', 'b', 'c']);
  x.shoot('b'); x.shoot('c');
  assert.equal(x.room.phase, 'aim');
  leaveGolf(x.room, 'a', x.now);
  assert.equal(x.room.phase, 'reveal', 'the round does not wait for the missing player');
  assert.equal(x.room.hostId, 'b');
  assert.equal(x.see('b').players[0].on, false);
  assert.ok(x.see('b').shots[0], 'a bot chooses for the missing player');
  assert.equal(leaveGolf(x.room, 'a', x.now), null, 'a second close changes nothing');
  const score = (x.room.players[0].score = 7);
  assert.ok(joinGolf(x.room, 'a', 'Ani', x.now).ok);
  assert.equal(x.see('a').you, 0); assert.equal(x.see('a').players[0].score, score);
  assert.equal(x.room.hostId, 'b', 'the new host stays');
  x.until('aim'); assert.equal(x.shoot('a').ok, false, 'the client must load the world first');
  x.load('a'); assert.ok(x.shoot('a').ok);
  assert.equal(joinGolf(x.room, 'z', 'Z', x.now).ok, false, 'no new players during a match');
});

test('a short disconnect keeps a locked shot', () => {
  const x = aiming(['a', 'b']);
  x.shoot('a', { a: 1.57, p: 0.12, d: 0 }); leaveGolf(x.room, 'a', x.now);
  joinGolf(x.room, 'a', 'Ani', x.now + 800); x.load('a');
  assert.equal(x.see('a').me.shot.p, 0.12);
  x.shoot('b'); x.next();
  assert.equal(x.outs.at(-1).replay.events.find((e) => e.k === 'shot' && e.b === 0).p, 0.12);
});

test('reactions: only the fixed list, a target for throws, a speed limit, and no change of the game', () => {
  const room = createGolfRoom('EMOT', 1); joinGolf(room, 'a', 'Ani', 0); joinGolf(room, 'b', 'Budi', 0);
  const view = JSON.stringify(viewFor(room, 'b', 0));
  for (const bad of [{}, { id: 's9' }, { id: 'elength' }, { id: '<b>' }, { id: 7 }, { id: 't0' }, { id: 't0', to: 0 }, { id: 't0', to: 5 }, { id: 't0', to: 'x' }]) assert.equal(reactGolf(room, 'a', bad, 1), null, JSON.stringify(bad));
  assert.equal(reactGolf(room, 'stranger', { id: 'e0' }, 1), null);
  assert.deepEqual(reactGolf(room, 'a', { id: 't1', to: 1 }, 10), { type: 'react', by: 0, id: 't1', n: 10, to: 1 });
  for (const t of [20, 30, 40]) assert.ok(reactGolf(room, 'a', { id: 'e0' }, t));
  assert.equal(reactGolf(room, 'a', { id: 'e0' }, 50), null);
  assert.ok(reactGolf(room, 'b', { id: 'e0' }, 50) && reactGolf(room, 'a', { id: 'e0' }, 6020));
  assert.equal(JSON.stringify(viewFor(room, 'b', 0)), view);
  for (const b of BOTS) for (const why of ['sink', 'fall', 'knock', 'hit', 'thrown', 'wait']) assert.ok(botReact(b.name, why, () => 0.3, why === 'sink' ? undefined : 2)?.text, `${b.name} ${why}`);
});

test('malformed messages never throw and never change the room', () => {
  const x = aiming(), bad = { toString: 1, valueOf: 1 }, before = JSON.stringify(x.room);
  for (const v of [bad, null, [], '1', NaN, {}, true]) {
    x.act('a', v); x.act('a', 'color', { color: v }); x.act('a', 'buy', { index: v }); x.act('a', 'ready', { phase: v }); x.act('a', 'loaded', { match: v, world: v }); x.act('a', 'set_settings', { settings: v });
    x.act('a', 'shoot', { round: v, hole: v, shot: v }); x.shoot('a', { a: v, p: v, d: v, card: v });
    assert.equal(actGolf(x.room, 'a', v, x.now).ok, false);
  }
  assert.equal(JSON.stringify(x.room), before);
});

test('a paused room (no end time) does not move, even when a client reports that it is ready', () => {
  const x = started(['a', 'b']);
  x.room.left = 42000; x.room.ends = 0; // solo-worker.js does this when the page is hidden
  x.load('a', 'b'); assert.equal(x.room.phase, 'loading');
  x.room.ends = x.now + x.room.left; x.room.left = 0; tick(x.room, x.now);
  assert.equal(x.room.phase, 'intro'); assert.equal(x.room.ends, x.now + TIME.intro);
});

test('empty room sleeps without alarms and wakes up on a join', () => {
  const x = aiming();
  x.now += 5000; leaveGolf(x.room, 'a', x.now); leaveGolf(x.room, 'b', x.now);
  assert.equal(nextDeadline(x.room), 0);
  assert.equal(tick(x.room, x.now + 1e7), null);
  x.now += 1e7; joinGolf(x.room, 'b', 'B', x.now);
  assert.ok(nextDeadline(x.room) > x.now); assert.equal(x.room.phase, 'aim'); assert.equal(x.room.hostId, 'b');
  const l = setup(); leaveGolf(l.room, 'a', l.now); assert.equal(l.room.players.length, 1); leaveGolf(l.room, 'b', l.now); assert.equal(l.room.players.length, 0);
});

test('full match with 2 worlds: 6 holes, a second loading phase, events, and a small room row', () => {
  const x = started(['a', 'b'], { quick: false, worlds: ['gunung', 'kuil'] });
  x.act('a', 'add_bot');
  let phases = '', big = 0, path = 0;
  for (let i = 0; i < 400 && x.room.status === 'playing'; i++) {
    if (x.room.phase === 'loading') { phases += 'L'; x.load('a', 'b'); continue; }
    if (x.room.phase === 'event') phases += 'E';
    if (x.room.phase === 'aim' && x.room.st.round < 4) { x.shoot('a', { a: 1.4 + (i % 5) * 0.1, p: 0.6 }); if (x.room.phase === 'aim') x.shoot('b', { a: 1.2, p: 0.9 }); if (x.room.phase !== 'aim') continue; }
    x.next();
    big = Math.max(big, JSON.stringify(x.room).length); assert.ok(!JSON.stringify(x.room).includes('"paths"'), 'no ball paths in the room row');
  }
  for (const o of x.outs) path = Math.max(path, JSON.stringify(o.replay).length);
  assert.equal(x.room.status, 'over');
  assert.equal(phases, 'LELE');
  assert.equal(x.room.holeNo, 5); assert.equal(nextDeadline(x.room), 0);
  assert.ok(x.now - T0 < 15 * 60000, `${(x.now - T0) / 60000} minutes`);
  assert.ok(big < 8000 && path < 12000, `${big} ${path}`);
  for (const p of x.room.players) assert.equal(p.holes.reduce((a, b) => a + b, 0), p.score);
  assert.equal(x.act('b', 'start_game').ok, false);
  assert.ok(x.act('a', 'start_game').ok); assert.equal(x.room.match, 2); assert.equal(x.room.players[0].score, 0);
});
