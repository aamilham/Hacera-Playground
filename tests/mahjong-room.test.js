import test from 'node:test';
import assert from 'node:assert/strict';
import { BOTS as GOLF_BOTS } from '../games/golf/bots.js';
import { BOTS, advise, botClaim, botTurn, styleOf, unseen } from '../games/mahjong/bots.js';
import { THROW, botReact, reactText } from '../games/mahjong/emotes.js';
import { isFlower } from '../games/mahjong/engine.js';
import { waitsFor } from '../games/mahjong/orama.js';
import { TIME, actMahjong, census, createMahjongRoom, joinMahjong, leaveMahjong, nextDeadline, reactMahjong, tick, viewFor } from '../games/mahjong/room.js';

const T0 = 1_000_000;
// '123m 55p 789s 11z': m characters, p dots, s bamboo, z winds and dragons 1-7, f flowers 1-8
const T = (text) => (text ? text.split(' ').flatMap((g) => [...g.slice(0, -1)].map((n) => (g.at(-1) === 'f' ? 33 : 'mpsz'.indexOf(g.at(-1)) * 9 - 1) + Number(n))) : []);
const ALL = Array.from({ length: 42 }, (_, t) => (isFlower(t) ? 1 : 4));

// A room with people (a, b, ...) and a clock that jumps to the next deadline.
function setup(ids = ['a', 'b', 'c', 'd'], seed = 5) {
  const x = { room: createMahjongRoom('mj1234', seed), now: T0 };
  x.act = (id, type, o = {}) => actMahjong(x.room, id, { type, step: x.room.step, ...o }, x.now);
  x.next = () => { const at = nextDeadline(x.room); assert.ok(at > 0, `no deadline in ${x.room.phase}`); x.now = Math.max(x.now, at); return tick(x.room, x.now); };
  x.until = (phase) => { for (let i = 0; i < 900 && x.room.phase !== phase; i++) x.next(); assert.equal(x.room.phase, phase); };
  x.see = (id) => viewFor(x.room, id, x.now);
  x.join = (id) => joinMahjong(x.room, id, `P-${id}`, x.now);
  x.p = (i) => x.room.players[i];
  ids.forEach((id) => assert.ok(x.join(id).ok));
  return x;
}
const started = (...args) => { const x = setup(...args); assert.ok(x.act('a', 'start_game').ok); return x; };
// Give known tiles to everybody. Seat `turn` is in its turn and has drawn the last tile of its hand.
function table(hands, { turn = 0, wall = '147s 258p 369m', ids, melds = [], drawn = true } = {}) {
  const x = started(ids);
  x.until('turn');
  const r = x.room;
  r.players.forEach((p, i) => Object.assign(p, { hand: T(hands[i] || '147m 258p 369s 1234z'), melds: melds[i] || [], flowers: [], discards: [] }));
  Object.assign(r, { wall: T(wall), back: 0, turn, drawn: drawn ? r.players[turn].hand.at(-1) : null, drawnBy: 'wall', last: null, ends: x.now + TIME.turn });
  return x;
}
const kinds = (r) => r.log.map((e) => e.k);
const pong = (t, from = 1) => ({ k: 'pong', t: [t, t, t], from, got: t });

test('lobby: at most 4 people, bots fill the empty seats, and only the host starts', () => {
  const x = setup(['a', 'b']);
  assert.equal(x.act('b', 'start_game').ok, false); assert.equal(x.act('z', 'start_game').ok, false);
  x.join('c'); x.join('d'); assert.equal(x.join('e').ok, false);
  leaveMahjong(x.room, 'c', x.now); leaveMahjong(x.room, 'd', x.now); assert.equal(x.room.players.length, 2);
  assert.ok(x.act('a', 'start_game').ok); assert.equal(x.act('a', 'start_game').ok, false);
  const bots = x.room.players.filter((p) => p.bot).map((p) => p.name);
  assert.equal(bots.length, 2); assert.equal(new Set(bots).size, 2); assert.deepEqual(census(x.room), ALL);
  assert.deepEqual(BOTS.map((b) => b.name), GOLF_BOTS.map((b) => b.name), 'the same players as in Golf Rusuh');
  const seen = new Set();
  for (let s = 0; s < 60; s++) { const y = started(['a'], s); const n = y.room.players.slice(1).map((p) => p.name); assert.equal(new Set(n).size, 3); n.forEach((q) => seen.add(q)); }
  assert.equal(seen.size, 7); assert.ok(BOTS.every((b) => b.tag && styleOf(b.name).take));
});

test('deal: 13 tiles each, 14 for the first player, and all flowers replaced in turn order', () => {
  let doubles = 0;
  for (let seed = 0; seed < 300; seed++) {
    const { room: r } = started(['a', 'b', 'c', 'd'], seed);
    assert.equal(r.phase, 'deal'); assert.deepEqual(census(r), ALL);
    r.players.forEach((p, i) => { assert.equal(p.hand.length, i === r.first ? 14 : 13); assert.ok(!p.hand.some(isFlower)); });
    const taken = r.players.reduce((n, p) => n + p.flowers.length, 0);
    assert.equal(r.back, taken, 'replacements come from the back'); assert.equal(r.wall.length, 144 - 53 - taken);
    assert.ok(r.players[r.first].hand.includes(r.drawn));
    const f = r.log.filter((e) => e.k === 'flower').map((e) => (e.s - r.first + 4) % 4); assert.deepEqual(f, [...f].sort(), 'from the first player');
    if (r.log.some((e, i) => e.k === 'flower' && r.log[i - 1].k === 'draw')) doubles++;
    assert.equal(r.ends, T0 + TIME.deal + taken * TIME.flower);
  }
  assert.ok(doubles > 5, 'sometimes a replacement is a flower again');
});

test('deal: a tap of all people skips it', () => {
  const x = started(['a', 'b']);
  x.act('a', 'next'); assert.equal(x.room.phase, 'deal'); x.act('b', 'next'); assert.equal(x.room.phase, 'turn'); assert.equal(x.room.turn, x.room.first);
});

test('the start moves one seat to the right every round, also after a win', () => {
  const x = started(['a'], 11), first = x.room.first; const seen = new Set();
  for (let k = 0; k < 9; k++) { assert.equal(x.room.round, k + 1); assert.equal(x.room.first, (first + k) % 4); x.until('result'); x.act('a', 'next'); assert.equal(x.room.phase, 'deal'); }
  for (let s = 0; s < 40; s++) seen.add(started(['a'], s).room.first);
  assert.equal(seen.size, 4, 'random in round 1');
});

test('turn: draw and discard, then the player on the right', () => {
  const x = table(['19m 19p 19s 1234567z 5m']);
  assert.equal(x.act('b', 'discard', { tile: 0 }).ok, false, 'not the turn of b');
  assert.equal(x.act('a', 'discard', { tile: 7 }).ok, false, 'a does not have it');
  assert.ok(x.act('a', 'discard', { tile: 4 }).ok);
  assert.deepEqual(x.p(0).discards, [4]); assert.equal(x.room.phase, 'claim');
  assert.equal(x.act('a', 'discard', { tile: 0 }).ok, false, 'only one discard');
  x.next(); assert.equal(x.room.phase, 'turn'); assert.equal(x.room.turn, 1); assert.equal(x.p(1).hand.length, 14); assert.equal(x.room.drawn, T('1s')[0]);
});

test('flower: replaced from the back, two in a row, and after a kong', () => {
  const x = table(['19m 19p 19s 1234567z 5m'], { wall: '1f 555z 7s 2f' });
  x.act('a', 'discard', { tile: 4 }); x.next();
  assert.deepEqual(x.p(1).flowers, T('12f')); assert.equal(x.room.drawn, T('7s')[0]); assert.equal(x.p(1).hand.length, 14);
  assert.deepEqual(kinds(x.room).slice(-5), ['draw', 'flower', 'draw', 'flower', 'draw']); assert.equal(x.room.back, 2);
  assert.equal(x.room.ends, x.now + TIME.turn + 2 * TIME.flower, 'extra time for the picture');
  assert.equal(x.act('b', 'discard', { tile: 34 }).ok, false, 'nobody can discard a flower');

  const y = table(['1111m 258p 369s 123z 9m'], { wall: '123s 5p 8f' });
  assert.ok(y.act('a', 'kong', { tile: 0 }).ok); assert.deepEqual(y.p(0).flowers, T('8f')); assert.equal(y.room.drawn, T('5p')[0]); assert.equal(y.p(0).hand.length, 11);
});

test('empty wall: a draw without a point, also when the last tile is a flower', () => {
  for (const wall of ['', '3f']) {
    const x = table(['19m 19p 19s 1234567z 5m'], { wall });
    x.act('a', 'discard', { tile: 4 }); assert.equal(x.room.phase, 'claim', 'the last discard can still be taken'); x.next();
    assert.equal(x.room.phase, 'result'); assert.equal(x.room.result.s, null); assert.deepEqual(x.room.players.map((p) => p.points), [0, 0, 0, 0]);
    assert.equal(x.p(1).flowers.length, wall ? 1 : 0); assert.ok(!x.p(1).hand.some(isFlower));
  }
  const k = table(['1111m 258p 369s 123z 9m'], { wall: '' }); assert.deepEqual(k.see('a').me.can.kong, [], 'a kong needs a new tile from the wall'); assert.equal(k.act('a', 'kong', { tile: 0 }).ok, false);
});

test('chow: only from the player before you, and only runs', () => {
  const x = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z', '46m 2p 258s 1112223z', '3467m 58p 258s 1234z']);
  x.act('a', 'discard', { tile: 4 });
  assert.deepEqual(x.see('b').me.can.chow, [T('46m')]); assert.equal(x.see('c').me.can, null, 'not from two seats away');
  assert.equal(x.see('d').me.can, null);
  assert.equal(x.act('b', 'chow', { tiles: T('34m') }).ok, false); assert.equal(x.act('b', 'chow', {}).ok, false); assert.equal(x.act('b', 'pong').ok, false);
  assert.ok(x.act('b', 'chow', { tiles: T('46m') }).ok);
  assert.equal(x.room.phase, 'claim', 'at least 0.9 s'); x.next();
  assert.deepEqual(x.p(1).melds[0], { k: 'chow', t: T('456m'), from: 0, got: 4 }); assert.deepEqual(x.p(0).discards, []);
  assert.equal(x.room.turn, 1); assert.equal(x.p(1).hand.length, 11); assert.equal(x.room.drawn, null, 'no draw after a chow');
  assert.deepEqual(x.see('b').me.can, { win: false, kong: [] }); assert.ok(x.act('b', 'discard', { tile: T('2p')[0] }).ok);
});

test('pong: from any player, and it beats a chow', () => {
  const x = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z', '55m 2p 258s 1112223z']);
  x.act('a', 'discard', { tile: 4 });
  x.act('b', 'chow', { tiles: T('46m') }); x.now += 2000; tick(x.room, x.now); assert.equal(x.room.phase, 'claim', 'c can still take it');
  x.act('c', 'pong'); assert.equal(x.room.turn, 2); assert.deepEqual(x.p(2).melds, [{ k: 'pong', t: T('555m'), from: 0, got: 4 }]); assert.deepEqual(x.p(1).melds, []);
  assert.equal(x.room.turn, 2, 'b loses the turn');
});

test('kong: from a discard, concealed, and added to the own pong', () => {
  const x = table(['19p 19s 1234567z 159m', '', '555m 258s 1112223z'], { wall: '1p 2p 9p' });
  x.act('a', 'discard', { tile: 4 }); assert.deepEqual(x.see('c').me.can, { win: false, pong: true, kong: true, chow: [], t: 4, from: 0 });
  x.act('c', 'kong'); x.next(); assert.equal(x.p(2).melds[0].t.length, 4); assert.equal(x.room.drawn, T('9p')[0], 'from the back'); assert.equal(x.room.back, 1); assert.equal(x.p(2).hand.length, 11);

  const y = table(['1111m 258p 369s 123z 9m'], { wall: '1p 2p 9p' }), step = y.room.step;
  assert.deepEqual(y.see('a').me.can.kong, [0]); assert.ok(y.act('a', 'kong', { tile: 0 }).ok); assert.ok(y.room.step > step);
  assert.equal(y.room.phase, 'turn', 'nobody can take a concealed kong'); assert.equal(y.room.turn, 0); assert.equal(y.room.drawn, T('9p')[0]);

  const z = table(['258p 369s 123z 9m 1m'], { wall: '1p 2p 9p', melds: [[pong(0)]] });
  assert.ok(z.act('a', 'kong', { tile: 0 }).ok); assert.equal(z.room.phase, 'claim', 'also 0.9 s, so nobody knows if somebody could win'); assert.equal(z.act('b', 'pong').ok, false);
  z.next(); assert.equal(z.room.turn, 0); assert.equal(z.room.drawn, T('9p')[0]); assert.equal(z.p(0).melds[0].t.length, 4);
  assert.equal(y.act('a', 'kong', { tile: 5 }).ok, false);
});

test('win: with the own draw, and the winner gets 1 point', () => {
  const x = table(['123m 456m 789m 123p 55p']);
  const { step } = x.room; assert.equal(x.see('a').me.can.win, true); assert.ok(x.act('a', 'win').ok);
  assert.deepEqual(x.room.players.map((p) => p.points), [1, 0, 0, 0]);
  const { result } = x.see('b'); assert.equal(result.s, 0); assert.equal(result.how, 'draw'); assert.equal(result.by, 'wall'); assert.equal(result.groups.length, 5); assert.equal(result.hands.length, 4);
  assert.equal(x.act('a', 'win', { step }).ok, true, 'a late tap is ignored'); assert.equal(x.p(0).points, 1);
  assert.equal(table(['123m 456m 789m 123p 56p']).act('a', 'win').ok, false);
});

test('win: with a replacement tile after a kong or a flower', () => {
  const x = table(['1111m 456m 789m 123p 5p'], { wall: '1s 1s 5p' });
  x.act('a', 'kong', { tile: 0 }); assert.ok(x.act('a', 'win').ok); assert.equal(x.room.result.by, 'kong');
  const y = table(['19m 19p 19s 1234567z 5m', '123m 456m 789m 123p 5p'], { wall: '1f 1s 5p' });
  y.act('a', 'discard', { tile: 4 }); y.next(); assert.ok(y.act('b', 'win').ok); assert.equal(y.room.result.by, 'flower');
});

test('win: with a discard, before pong and chow, and seven pairs too', () => {
  const x = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z', '55m 2p 258s 1112223z', '11m 33m 5m 77p 99s 11z 66z']);
  x.act('a', 'discard', { tile: 4 }); x.act('c', 'pong'); x.act('b', 'chow', { tiles: T('46m') }); x.now += 1500; tick(x.room, x.now); assert.equal(x.room.phase, 'claim');
  x.act('d', 'win'); assert.equal(x.room.phase, 'result'); assert.deepEqual({ ...x.room.result, groups: 0 }, { s: 3, how: 'discard', from: 0, t: 4, by: undefined, groups: 0, gain: [0, 0, 0, 1] });
  assert.equal(x.p(3).hand.length, 14); assert.deepEqual(x.p(0).discards, []); assert.deepEqual(x.room.players.map((p) => p.points), [0, 0, 0, 1]);
});

test('two players can win: only the first in turn order wins', () => {
  const wait5m = '46m 123p 456p 789p 11z', make = () => { const x = table(['19p 19s 1234567z 159m', '', wait5m, wait5m]); x.act('a', 'discard', { tile: 4 }); return x; };
  const x = make(); x.act('d', 'win'); x.now += 1500; tick(x.room, x.now); assert.equal(x.room.phase, 'claim', 'c comes first and can still answer');
  x.act('c', 'win'); assert.equal(x.room.result.s, 2); assert.deepEqual(x.room.players.map((p) => p.points), [0, 0, 1, 0]);
  const y = make(); y.act('d', 'win'); y.act('c', 'pass'); y.next(); assert.equal(y.room.result.s, 3);
  const z = make(); z.act('c', 'win'); z.next(); assert.equal(z.room.result.s, 2, 'no need to wait for d');
});

test('an added kong can be taken to win', () => {
  const x = table(['258p 369s 123z 9m 1m', '', '23m 123p 456p 789p 11z'], { melds: [[pong(0)]] });
  x.act('a', 'kong', { tile: 0 }); assert.deepEqual(x.see('c').me.can, { win: true, pong: false, kong: false, chow: [], t: 0, from: 0 });
  assert.ok(x.act('c', 'win').ok); x.next(); assert.equal(x.room.result.how, 'kong'); assert.equal(x.room.result.s, 2);
  assert.deepEqual([x.p(0).melds[0].k, x.p(0).melds[0].t.length, x.p(2).hand.length], ['pong', 3, 14]);
  const y = table(['1111m 258p 369s 12z 9m', '', '23m 123p 456p 789p 11z']);
  y.act('a', 'kong', { tile: 0 }); assert.equal(y.room.turn, 0, 'a concealed kong is safe');
});

test('time: 12 s to discard, 5 s to answer, and a bot after 2 timeouts in a row', () => {
  const x = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z'], { wall: '7p 8p 7p 8p 7p 8p 7p 8p 7p 8p' });
  assert.equal(x.see('a').ends, x.now + 12000);
  x.now += 11999; assert.equal(tick(x.room, x.now), false); x.next(); assert.deepEqual(x.p(0).discards, [8], 'the drawn tile'); assert.equal(x.p(0).auto, false);
  const y = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z'], { wall: '7p 8p 7p 8p 7p 8p 7p 8p' });
  y.act('a', 'discard', { tile: 4 }); assert.equal(y.see('b').ends, y.now + 5000);
  y.next(); assert.equal(y.room.phase, 'turn'); assert.equal(y.room.turn, 1); assert.deepEqual(y.p(1).melds, [], 'no answer is a pass'); assert.equal(y.p(1).slow, 1);
  y.next(); assert.equal(y.p(1).auto, true); assert.equal(y.p(1).discards.length, 1);
  y.next(); y.act('c', 'discard', { tile: y.room.drawn }); y.next(); y.act('d', 'discard', { tile: y.room.drawn }); y.next(); y.act('a', 'discard', { tile: y.room.drawn }); y.next();
  assert.equal(y.room.turn, 1); assert.ok(y.room.ends - y.now < 3000, 'the bot is fast'); assert.equal(y.see('b').me.auto, true, 'the page can tell the person'); assert.equal(y.see('b').ends, y.room.ends);
  assert.ok(y.act('b', 'here').ok); assert.equal(y.p(1).auto, false); assert.equal(y.room.ends, y.now + TIME.turn, 'the person is back and has the full time');
  y.act('b', 'discard', { tile: y.room.drawn }); assert.equal(y.p(1).slow, 0);
});

test('time: every discard waits 0.9 s, and an answer is secret', () => {
  const x = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z', '55m 2p 258s 1112223z']);
  x.act('a', 'discard', { tile: 4 }); assert.equal(nextDeadline(x.room), x.now + 5000 + TIME.grace);
  const before = JSON.stringify([x.see('a'), x.see('d')]);
  assert.ok(!('claim' in x.see('a'))); assert.equal(x.see('a').ends, 0, 'the time limit would tell that somebody is asked'); assert.equal(x.see('a').me.can, null);
  assert.deepEqual(x.act('b', 'pass'), { ok: true, only: true }, 'only b gets a new view'); assert.equal(JSON.stringify([x.see('a'), x.see('d')]), before);
  assert.equal(x.see('b').me.answer, 'pass'); assert.equal(x.act('b', 'chow', { tiles: T('46m') }).ok, false, 'one answer is final');
  x.act('c', 'pass'); assert.equal(x.room.phase, 'claim'); assert.equal(nextDeadline(x.room), x.now + TIME.hold);
  const y = table(['19m 19p 19s 1234567z 5m']); y.act('a', 'discard', { tile: 4 }); assert.equal(nextDeadline(y.room), y.now + TIME.hold, 'the same when nobody is asked');
  assert.deepEqual(Object.keys(y.see('a')).sort(), Object.keys(x.see('a')).sort());
  // A missed answer makes a person inactive. Others see it only after the next discard of this person.
  const z = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z']); z.p(1).slow = 1; z.act('a', 'discard', { tile: 4 }); z.next(); assert.equal(z.p(1).auto, true); assert.equal(z.see('a').players[1].auto, false); assert.equal(z.see('b').players[1].auto, true);
  z.next(); assert.equal(z.see('a').players[1].auto, true);
});

test('table rules: only the host sets them, never during a match, and bad data changes nothing', () => {
  const x = setup(['a', 'b']), before = x.see('b').rules; assert.deepEqual(before, { turn: null, claim: null, rounds: 0, tip: true, wait: true, react: true });
  const set = (key, value, id = 'a') => x.act(id, 'set_rule', { key, value }).ok;
  assert.equal(set('turn', 20, 'b'), false);
  for (const [k, v] of [['turn', 7], ['turn', '20'], ['turn', -1], ['turn', undefined], [['turn'], 20], ['tip', 0], ['constructor', true], ['__proto__', null], [undefined, 5]]) assert.equal(set(k, v), false, String(k));
  assert.deepEqual(x.see('b').rules, before);
  for (const [k, v] of [['turn', 20], ['claim', 8], ['rounds', 4], ['tip', false], ['react', false]]) assert.equal(set(k, v), true);
  assert.deepEqual(x.see('b').limit, [20000, 8000]); assert.equal(x.see('b').games, 4); assert.equal(x.see('b').rules.tip, false);
  x.act('a', 'set_mode', { mode: 'orama' }); assert.deepEqual([x.see('b').games, ...x.see('b').limit], [8, 20000, 8000], 'always 8 games in the competitive mode'); x.act('a', 'set_mode', { mode: 'santai' });
  x.act('a', 'start_game'); assert.equal(set('turn', 5), false); assert.equal(reactMahjong(x.room, 'a', { id: 'e0' }, x.now), null, 'no reactions');
  x.until('turn'); x.act('a', 'end_match'); x.act('a', 'back_to_lobby'); assert.equal(x.see('a').rules.turn, 20, 'the same rules for the next match');
  delete x.room.rules; assert.deepEqual(x.see('a').rules, before, 'a room from before this feature');
});

test('table rules: no time limit, also after a reload, and a relaxed match with a fixed length', () => {
  const free = (hands) => { const x = table(hands); x.room.rules = { turn: 0, claim: 0 }; x.room.ends = 0; return x; }, hand = '19p 19s 1234567z 159m';
  const x = free([hand, '46m 2p 258s 1112223z']); x.now += 9e6; assert.equal(tick(x.room, x.now), false); assert.equal(nextDeadline(x.room), 0);
  for (let i = 0; i < 2; i++) { leaveMahjong(x.room, 'a', x.now); assert.ok(nextDeadline(x.room) > 0, 'a bot plays for a person who is away'); x.join('a'); assert.equal(nextDeadline(x.room), 0, 'no limit again'); }
  x.act('a', 'discard', { tile: 4 }); x.now += 9e6; assert.equal(tick(x.room, x.now), false, 'b can think as long as needed'); assert.ok(x.act('b', 'pass').ok); assert.equal(x.room.turn, 1); assert.equal(nextDeadline(x.room), 0);
  const y = setup(['a']); y.act('a', 'set_rule', { key: 'rounds', value: 4 }); y.act('a', 'start_game'); y.p(0).auto = true;
  for (let i = 0; i < 4000 && y.room.status === 'playing'; i++) y.next(); assert.deepEqual([y.room.status, y.room.round], ['over', 4]);
});

test('solo: no time limit for the person', () => {
  const x = started(['a']); x.room.solo = true; x.until('turn');
  for (let i = 0; i < 50 && !(x.room.phase === 'turn' && x.room.turn === 0); i++) { if (nextDeadline(x.room)) x.next(); else x.act('a', 'pass'); }
  assert.equal(x.room.turn, 0); assert.equal(nextDeadline(x.room), 0); x.now += 9e6; assert.equal(tick(x.room, x.now), false); assert.ok(x.act('a', 'discard', { tile: x.room.drawn }).ok);
  const y = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z']); y.room.solo = true; y.act('a', 'discard', { tile: 4 }); assert.equal(nextDeadline(y.room), 0); assert.equal(y.see('b').ends, 0);
  y.act('b', 'pass'); assert.equal(nextDeadline(y.room), y.now + TIME.hold);
});

test('leave: a bot plays at once, and the person gets the seat and the points back', () => {
  const x = table(['19p 19s 1234567z 159m']); x.p(0).points = 3;
  leaveMahjong(x.room, 'a', x.now); assert.equal(x.room.hostId, 'b', 'a new host'); assert.ok(x.room.ends - x.now < 1000); x.next(); assert.equal(x.p(0).discards.length, 1);
  assert.equal(x.see('b').players[0].on, false); assert.deepEqual([x.see('b').players[0].points, x.see('b').players[0].bot], [3, false]);
  assert.ok(x.join('a').ok); assert.equal(x.see('a').you, 0); assert.equal(x.see('a').players[0].points, 3); assert.equal(x.room.players.length, 4);
  // A person who can take a discard leaves.
  const y = table(['19p 19s 1234567z 159m', '46m 123p 456p 789p 11z']); y.act('a', 'discard', { tile: 4 }); leaveMahjong(y.room, 'b', y.now); y.next(); assert.equal(y.room.result.s, 1, 'the bot takes the win');
  assert.ok(!y.see('b').players.some((p) => 'id' in p));
});

test('leave: the clock sleeps without people, and the match ends when all people leave', () => {
  const x = started(['a']); x.until('turn'); const left = x.room.ends - x.now;
  leaveMahjong(x.room, 'a', x.now); assert.equal(nextDeadline(x.room), 0); assert.equal(x.room.status, 'playing'); assert.equal(tick(x.room, x.now + 99999), false);
  x.now += 60000; assert.ok(x.join('a').ok); assert.ok(x.room.turn === 0 || x.room.ends - x.now === left); assert.equal(x.room.status, 'playing');
  leaveMahjong(x.room, 'a', x.now); x.now += TIME.away + 1; x.join('a'); assert.equal(x.room.status, 'lobby', 'too long ago');
  const y = started(['a', 'b']); leaveMahjong(y.room, 'a', y.now, true); assert.equal(y.room.status, 'playing'); leaveMahjong(y.room, 'b', y.now, true); assert.equal(y.room.status, 'lobby'); assert.equal(y.room.players.length, 0);
  leaveMahjong(y.room, 'b', y.now); assert.ok(y.join('b').ok); assert.equal(y.room.hostId, 'b'); assert.ok(y.act('b', 'start_game').ok);
});

test('join late: the seat of a bot at the start of the next round, with 0 points', () => {
  const x = started(['a', 'b']); x.until('turn'); x.p(2).points = 4;
  assert.ok(x.join('c').ok); const v = x.see('c'); assert.equal(v.you, -1); assert.equal(v.me, null); assert.equal(v.next, 2); assert.deepEqual(x.see('a').waiting, ['P-c']); assert.equal(x.act('c', 'next').ok, false);
  assert.ok(x.join('d').ok); assert.equal(x.join('e').ok, false, 'every seat has a person'); assert.ok(x.join('c').ok, 'the same person again'); leaveMahjong(x.room, 'd', x.now); assert.equal(x.room.waiting.length, 1);
  for (let i = 0; i < 900 && x.room.round === 1; i++) x.next();
  assert.equal(x.see('c').you, 2); assert.deepEqual([x.p(2).name, x.p(2).points, x.p(2).bot], ['P-c', 0, false]); assert.equal(x.p(3).bot, true); assert.deepEqual(census(x.room), ALL);
  const y = started(); assert.equal(y.join('e').ok, false, 'four people have a seat'); leaveMahjong(y.room, 'd', y.now); assert.equal(y.join('e').ok, false, 'the seat waits for d');
});

test('match: the next round starts after "Lanjut" or 15 s, and only the host ends the match', () => {
  const x = table(['123m 456m 789m 123p 55p']); x.act('a', 'win');
  for (const id of ['a', 'b', 'c']) x.act(id, 'next'); assert.equal(x.room.phase, 'result'); assert.equal(x.see('a').players[0].ready, true); assert.equal(x.act('d', 'next', { step: 1 }).ok, true); assert.equal(x.room.phase, 'result', 'a tap for an older phase');
  x.act('d', 'next'); assert.equal(x.room.phase, 'deal'); assert.equal(x.room.round, 2);
  const y = table(['123m 456m 789m 123p 55p']); y.act('a', 'win'); const at = y.now; y.next(); assert.equal(y.now - at, TIME.show + 15000); assert.equal(y.room.round, 2);
  assert.equal(y.act('b', 'end_match').ok, false); assert.equal(y.act('a', 'back_to_lobby').ok, false); assert.ok(y.act('a', 'end_match').ok); assert.equal(y.room.status, 'over'); assert.equal(y.see('b').players[0].points, 1);
  assert.equal(y.act('b', 'back_to_lobby').ok, false); assert.ok(y.act('a', 'back_to_lobby').ok); assert.equal(y.room.status, 'lobby'); assert.deepEqual(y.room.players.map((p) => p.points), [0, 0, 0, 0]);
  const z = started(['a', 'b']); z.act('a', 'end_match'); z.next(); assert.equal(z.room.status, 'lobby'); assert.equal(z.room.players.length, 2, 'the bots are gone');
});

test('bad messages change nothing', () => {
  const x = table(['19p 19s 1234567z 159m', '46m 2p 258s 1112223z']), before = JSON.stringify(x.room);
  const bad = [undefined, null, 5, 'x', [], {}, { type: 'hack' }, { type: '__proto__' }, { type: 'discard' }, { type: 'constructor', step: x.room.step }];
  for (const d of bad) assert.doesNotThrow(() => actMahjong(x.room, 'a', d, x.now));
  for (const tile of [undefined, null, '4', 4.5, -1, 99, NaN, {}, [4]]) for (const type of ['discard', 'kong', 'chow', 'pong', 'win', 'pass']) assert.equal(x.act('a', type, { tile, tiles: tile }).ok, false, `${type} ${tile}`);
  assert.deepEqual(x.act('a', 'discard', { tile: 4, step: x.room.step - 1 }), { ok: true, only: true }, 'too late'); assert.deepEqual(x.act('a', 'discard', { tile: 4, step: String(x.room.step) }), { ok: true, only: true });
  assert.equal(JSON.stringify(x.room), before);
  x.act('a', 'discard', { tile: 4 });
  for (const tiles of [null, 5, 'x', {}, [], [3], [3, 5, 6], [5, 3], ['3', '5'], [3, 4]]) assert.equal(x.act('b', 'chow', { tiles }).ok, false);
  assert.equal(x.act('stranger', 'win').ok, false); joinMahjong(x.room, 'a', { toString: 1 }.x, x.now); assert.equal(x.p(0).name, 'Pemain');
});

test('reactions: fixed list, a target for a throw, and at most 4 in 6 s', () => {
  const x = started(['a', 'b']);
  assert.equal(reactMahjong(x.room, 'a', { id: 'e0' }, x.now).by, 0); assert.equal(THROW.length, 6); assert.equal(reactText('t4'), '🐔'); assert.equal(reactText('t5'), '🥚');
  for (const d of [null, {}, { id: 'x1' }, { id: 'e9' }, { id: ['e0'] }, { id: '<b>' }, { id: 't0' }, { id: 't0', to: 0 }, { id: 't0', to: 9 }, { id: 't0', to: '1' }]) assert.equal(reactMahjong(x.room, 'a', d, x.now), null);
  assert.equal(reactMahjong(x.room, 'a', { id: 't5', to: 1 }, x.now).to, 1); reactMahjong(x.room, 'a', { id: 's0' }, x.now); assert.ok(reactMahjong(x.room, 'a', { id: 's1' }, x.now));
  assert.equal(reactMahjong(x.room, 'a', { id: 's1' }, x.now + 5999), null, 'too fast'); assert.ok(reactMahjong(x.room, 'b', { id: 's1' }, x.now)); assert.ok(reactMahjong(x.room, 'a', { id: 's1' }, x.now + 6000));
  assert.equal(reactMahjong(x.room, 'zz', { id: 'e0' }, x.now), null);
  for (const b of BOTS) for (const why of ['win', 'gift', 'lose', 'take', 'robbed', 'flower', 'thrown', 'wait', 'draw']) assert.ok(botReact(b.name, why, () => 0).text);
});

test('help: the tip is a tile of the hand with a reason, and unseen tiles count only what the player sees', () => {
  const x = table(['123m 55p 123456s 34p 9m']), tip = advise(x.see('a')); assert.deepEqual(tip, { tile: 8, why: 'habis ini tinggal 1 ubin!' });
  assert.equal(advise(table(['19m 45m 456p 456s 77s 3z 2z']).see('a')).tile >= 27, true, 'a lonely wind first');
  assert.deepEqual([waitsFor(x.see('a'), 8), waitsFor(x.see('a'))], [T('25p').map((t) => ({ t, hu: 1, self: 1 })), []], 'the missing tiles after this discard'); assert.deepEqual(waitsFor(compete(['123m 55p 123456s 34p 7z']).see('a'), J), [], 'a joker cannot go');
  const left = unseen(x.see('a')); assert.equal(left[T('5p')[0]], 2); assert.equal(left[T('9m')[0]], 3); assert.equal(left[T('7z')[0]], 4);
  x.p(1).melds = [{ k: 'kong', closed: true, t: T('7777z') }]; assert.equal(unseen(x.see('a'))[T('7z')[0]], 4, 'a concealed kong of another player is not visible'); assert.equal(unseen(x.see('b'))[T('7z')[0]], 0);
});

test('styles: Zidane keeps his hand closed, Haaland takes every pong and kong, Mbappe takes chows, and all of them take a win', () => {
  const view = (hand, t, o, melds = []) => ({ you: 0, round: 1, wall: { n: 60 }, log: [], me: { hand: T(hand), can: { win: false, pong: false, kong: false, chow: [], t: T(t)[0], ...o } }, players: [0, 1, 2, 3].map((i) => ({ melds: i ? [] : melds, discards: [] })) });
  const says = (n, ...a) => botClaim(view(...a), styleOf(n), () => 0.99).type;
  const pongs = ['55m 1289p 147s 1234z', '5m', { pong: true }], runs = ['46m 1289p 147s 1234z', '5m', { chow: [T('46m')] }];
  assert.equal(says('Haaland', ...pongs), 'pong'); assert.equal(says('Haaland', '55m 5m 1289p 147s 123z', '5m', { pong: true, kong: true }), 'kong'); assert.equal(says('Zidane', ...pongs), 'pass'); assert.equal(says('Mbappe', ...runs), 'chow'); assert.equal(says('Zidane', ...runs), 'pass'); assert.equal(says('Ronaldo', ...runs), 'pass');
  for (const b of BOTS) { assert.equal(says(b.name, '46m 123p 456p 789p 11z', '5m', { win: true, chow: [T('46m')] }), 'win'); assert.equal(botTurn({ ...view('123m 55p', '1z', {}), me: { hand: T('123m 55p'), can: { win: true, kong: [] } } }, styleOf(b.name)).type, 'win'); }
  assert.deepEqual(BOTS.map((b) => styleOf(b.name).think[0]).indexOf(500), 3, 'Mbappe is the fastest'); assert.ok(BOTS.every((b) => styleOf(b.name).think[1] >= styleOf('Mbappe').think[1]));
});

// ---------- Competitive mode ----------

// The same table in the competitive mode, in game 1. Seat 0 is east, and the joker is the white dragon (7z).
function compete(hands, { level = 'pemula', jokers = '7z', ...o } = {}) {
  const x = table(hands, o), r = x.room;
  Object.assign(r, { mode: 'orama', level, first: 0, mark: T('6z')[0], jokers: T(jokers), ends: x.now + (level === 'pemula' ? 8000 : 5000) });
  for (const p of r.players) p.extra = 2;
  return x;
}
const points = (x) => x.room.players.map((p) => p.points), J = T('7z')[0];

test('competitive: only the host sets the mode, never during a match, and bad data changes nothing', () => {
  const x = setup(['a', 'b']), mode = () => [x.room.mode, x.room.level];
  assert.equal(x.act('b', 'set_mode', { mode: 'orama' }).ok, false);
  for (const d of [{}, { mode: null }, { mode: ['orama'] }, { mode: 'constructor' }, { mode: 'orama', level: null }, { mode: 'orama', level: 'toString' }, { mode: 'orama', level: ['lanjutan'] }, { mode: 'orama', level: 5 }]) assert.equal(x.act('a', 'set_mode', d).ok, false);
  assert.deepEqual(mode(), ['santai', 'pemula']); assert.equal(x.see('b').games, 0);
  assert.ok(x.act('a', 'set_mode', { mode: 'orama' }).ok); assert.deepEqual(mode(), ['orama', 'pemula']); assert.deepEqual(x.see('b').limit, [8000, 5000]);
  assert.ok(x.act('a', 'set_mode', { mode: 'orama', level: 'lanjutan' }).ok); assert.deepEqual([x.see('b').level, x.see('b').games, ...x.see('b').limit], ['lanjutan', 8, 5000, 3000]);
  x.act('a', 'start_game'); assert.equal(x.act('a', 'set_mode', { mode: 'santai' }).ok, false); x.act('a', 'end_match'); x.act('a', 'back_to_lobby'); assert.deepEqual(mode(), ['orama', 'lanjutan'], 'the same mode for the next match');
});

test('competitive: the marker opens after the deal, nobody can take it, and flower jokers stay in the hand', () => {
  let flowers = 0;
  for (let seed = 0; seed < 200; seed++) {
    const x = setup(['a', 'b', 'c', 'd'], seed); x.act('a', 'set_mode', { mode: 'orama' }); x.act('a', 'start_game'); const r = x.room, taken = r.players.reduce((n, p) => n + p.flowers.length, 0);
    assert.deepEqual(census(r), ALL); assert.equal(r.wall.length, 144 - 53 - 1 - taken); assert.equal(r.ends, T0 + TIME.deal + TIME.joker + taken * TIME.flower);
    assert.deepEqual(x.see('b').joker, { mark: r.mark, tiles: r.jokers }); assert.deepEqual(kinds(r).slice(0, 2), ['deal', 'joker']);
    for (const p of r.players) { assert.ok(!p.flowers.some((t) => r.jokers.includes(t))); assert.ok(!p.hand.some((t) => isFlower(t) && !r.jokers.includes(t))); if (p.hand.some(isFlower)) flowers++; }
  }
  assert.ok(flowers > 5);
  const x = compete(['19m 19p 19s 123456z 5m 2p'], { wall: '5f 1f 3p 2p', jokers: '1234f' }); x.act('a', 'discard', { tile: 4 }); x.next();
  assert.deepEqual([x.p(1).flowers, x.room.drawn, x.room.wall], [T('5f'), T('2p')[0], T('1f 3p')], 'a normal flower is replaced'); x.act('b', 'discard', { tile: T('2p')[0] }); x.next();
  assert.deepEqual([x.p(2).flowers, x.room.drawn], [[], 34], 'a joker is not'); assert.equal(x.act('c', 'discard', { tile: 34 }).ok, false); assert.ok(!JSON.stringify(x.see('a').log).includes('34'));
});

test('competitive: the points of an own draw, of a discard, of an added kong, and of kongs', () => {
  const kong = (text, closed) => ({ k: 'kong', t: T(text), ...(closed ? { closed } : { from: 0, got: 0 }) });
  const x = compete(['123m 456m 789p 234s 55p'], { melds: [[], [kong('3333z', true)], [kong('4444z')]] }); x.act('a', 'win'); // rows 1, 19, 26, 35
  assert.equal(x.room.result.score.points, 9); assert.equal(x.room.result.score.times, 8); assert.deepEqual(x.room.result.kongs, [0, 6, 3, 0]); assert.deepEqual(points(x), [72, 6, 3, 0]); assert.deepEqual(x.room.result.gain, points(x));
  const y = compete(['19p 19s 123456z 159m 2p', '', '46m 456m 789p 234s 55p']); y.act('a', 'discard', { tile: 4 }); y.act('c', 'win'); y.next(); // rows 1, 18, 26, 35
  assert.deepEqual(points(y), [0, 7, 42, 7], 'the player who threw it gets nothing, and nobody loses points'); assert.deepEqual(y.room.players.map((p) => p.fed), [1, 0, 0, 0]);
  const z = compete(['258p 369s 123z 9m 1m', '', '23m 123p 456p 789p 11z'], { melds: [[pong(0)]] }); z.act('a', 'kong', { tile: 0 }); z.act('c', 'win'); z.next();
  assert.equal(z.room.result.how, 'kong'); assert.deepEqual(z.room.result.kongs, [0, 0, 0, 0], 'a kong that somebody takes does not count'); assert.equal(z.room.result.gain[0], 0); assert.equal(z.room.result.gain[2], 6 * z.room.result.gain[1]);
  const e = compete(['258p 369s 1234z 9m'], { wall: '', melds: [[kong('1111m', true)], [kong('4444z')]] }); e.act('a', 'discard', { tile: 8 }); e.next(); assert.equal(e.room.result.s, null); assert.deepEqual(points(e), [6, 3, 0, 0], 'kongs count without a winner');
});

test('competitive: a joker is never thrown, never goes in an open set, and a hand of only jokers wins', () => {
  const x = compete(['19p 19s 12345z 159m 77z', '46m 77z', '55m 77z', '258p 147s 1112223z'], { melds: [[], [pong(9), pong(10), pong(11)], [pong(12), pong(13), pong(14)]] });
  assert.equal(x.act('a', 'discard', { tile: J }).ok, false); assert.equal(x.act('a', 'kong', { tile: J }).ok, false); x.act('a', 'discard', { tile: 4 });
  for (const id of ['b', 'c']) assert.deepEqual(x.see(id).me.can, { win: true, pong: false, kong: false, chow: [], t: 4, from: 0 }, 'a set would leave only jokers');
  // 3 equal tiles and a joker: after the kong, only the joker and the new tile are left.
  const y = compete(['19p 19s 12345z 159m 6p', '555m 7z'], { level: 'lanjutan', wall: '1p 7z', melds: [[], [pong(9), pong(10), pong(11)]] }); y.act('a', 'discard', { tile: 4 }); y.act('b', 'kong'); y.next();
  assert.deepEqual(y.p(1).hand, [J, J]); assert.equal(y.see('b').me.can.win, true); y.next(); assert.equal(y.room.result.s, 1, 'the time ends: the hand still wins'); assert.equal(y.room.result.score.rows.some((r) => r.no === 27), true);
  // The time ends and the drawn tile is a joker: another tile goes. The others do not notice that this person missed an answer before.
  const z = compete(['19p 19s 1234z 1589m 7z'], { wall: '1p 2p 3p' }); z.p(0).slow = 1; const seen = JSON.stringify(z.see('b').players[0].auto); z.next();
  assert.ok(z.p(0).hand.includes(J)); assert.ok(z.p(0).discards[0] !== J && z.p(0).discards.length === 1); assert.equal(z.p(0).auto, true); assert.equal(JSON.stringify(z.see('b').players[0].auto), seen);
});

test('competitive: a complete hand with too few points does not win in "lanjutan", and only the own player knows it', () => {
  const hand = '123m 456m 55p 34s 7z', x = compete([hand], { level: 'lanjutan', melds: [[pong(28)]] }), { can } = x.see('a').me; // rows 17, 25
  assert.deepEqual(can, { win: false, low: 2, kong: [] }); assert.equal(x.act('a', 'win').ok, false); assert.ok(!JSON.stringify(['b', 'c', 'd'].map(x.see)).includes('"low"'));
  assert.equal(compete([hand], { melds: [[pong(28)]] }).see('a').me.can.win, true, 'no minimum in "pemula"');
  const y = compete(['19p 19s 123456z 159m 2p', '', '46m 123p 55p 34s 7z'], { level: 'lanjutan', melds: [[], [], [pong(28)]] }); y.act('a', 'discard', { tile: 4 }); assert.equal(y.see('c').me.can, null, 'also not from a discard');
});

test('competitive: a player who lets a win go cannot win with the same tile before the own next discard', () => {
  const x = compete(['19p 19s 123456z 159m 2p', '19p 19s 12345z 159m 2s', '46m 456m 789p 234s 55p', '19p 19s 12345z 159m 2s'], { wall: '1z 1z 1z 1z 1z 1z' }), hu = (t) => waitsFor(x.see('c')).find((w) => w.t === t).hu;
  assert.equal(hu(4), 7); x.act('a', 'discard', { tile: 4 }); const before = JSON.stringify(['a', 'b', 'd'].map(x.see)); assert.equal(x.act('c', 'pass').only, true);
  assert.equal(JSON.stringify(['a', 'b', 'd'].map(x.see)), before); x.next(); assert.deepEqual(x.see('c').me.passed, [4]); assert.equal(hu(4), 0); assert.ok(waitsFor(x.see('c'))[0].self > 0, 'the own draw still wins');
  assert.ok(!('passed' in x.see('a').players[2])); assert.deepEqual(x.see('a').me.passed, []);
  x.act('b', 'discard', { tile: 4 }); assert.deepEqual([x.see('c').me.can.win, x.see('c').me.can.chow.length], [false, 1], 'the same tile again, only for a run'); x.next(); x.act('c', 'discard', { tile: 27 }); assert.deepEqual(x.see('c').me.passed, []); x.next();
  x.act('d', 'discard', { tile: 4 }); assert.equal(x.see('c').me.can.win, true);
  const y = compete(['19p 19s 123456z 159m 2p', '', '46m 456m 789p 234s 55p']); y.act('a', 'discard', { tile: 4 }); y.next(); assert.deepEqual(y.see('c').me.passed, [4], 'no answer lets the win go too');
});

test('competitive: 15 s more, 2 times in a game, only in the own turn', () => {
  const x = compete(['19p 19s 123456z 159m 2p']), at = x.room.ends; assert.equal(x.see('a').me.extra, 2);
  x.act('b', 'more_time'); for (const step of [undefined, null, '1', x.room.step - 1]) x.act('a', 'more_time', { step }); assert.equal(x.room.ends, at);
  x.act('a', 'more_time'); assert.equal(x.see('b').ends, at + TIME.more); assert.equal(x.see('a').me.extra, 1); assert.ok(!('extra' in x.see('b').players[0]));
  leaveMahjong(x.room, 'a', x.now); x.join('a'); assert.equal(x.room.ends, x.now + 8000); assert.equal(x.see('a').me.extra, 1, 'a reload gives none back');
  { const { ends } = x.room; x.now += 5000; x.join('a'); assert.equal(x.room.ends, ends, 'a second reload in the same turn gives no new time'); x.now -= 5000; }
  x.act('a', 'more_time'); x.act('a', 'more_time'); assert.equal(x.room.ends, x.now + 8000 + TIME.more); x.act('a', 'discard', { tile: 4 }); x.act('b', 'more_time'); assert.equal(x.p(1).extra, 2, 'not for an answer');
  const y = table(['19p 19s 1234567z 159m']); y.act('a', 'more_time'); assert.equal(y.room.ends, y.now + TIME.turn, 'not in the relaxed mode');
  const z = compete(['19p 19s 123456z 159m 2p']); z.room.solo = true; z.room.ends = 0; z.act('a', 'more_time'); assert.deepEqual([z.room.ends, z.p(0).extra], [0, 2], 'solo has no limit');
});

test('competitive: 8 games with the winds, a late person, the final standings, and the lobby', () => {
  const x = setup(['a']); x.act('a', 'set_mode', { mode: 'orama', level: 'lanjutan' }); x.act('a', 'start_game'); x.p(0).auto = true; const { first } = x.room;
  for (let g = 1; g <= 8; g++) {
    x.until('result'); const v = x.see('a'); assert.deepEqual([v.round, v.wind, v.first], [g, g > 4 ? 1 : 0, (first + g - 1) % 4]); assert.deepEqual(census(x.room), ALL);
    if (g === 3) assert.ok(x.join('b').ok); if (g === 4) assert.deepEqual([x.see('b').you, x.p(x.see('b').you).extra], [x.see('b').you, 2]); if (g === 8) x.join('c');
    x.p(0).slow = 0; x.next();
  }
  assert.equal(x.room.status, 'over'); const v = x.see('b'); assert.equal(v.result, null); assert.ok(v.players.some((p) => p.points > 0)); assert.equal(x.act('a', 'win').ok, false);
  x.next(); assert.equal(x.room.status, 'lobby'); assert.deepEqual(x.room.players.map((p) => [p.name, p.points]), [['P-a', 0], ['P-b', 0], ['P-c', 0]]); assert.deepEqual([x.room.mode, x.see('a').joker], ['orama', null]);
  x.act('a', 'start_game'); x.act('a', 'end_match'); assert.equal(x.room.status, 'over'); assert.ok(x.act('a', 'start_game').ok); assert.equal(x.room.round, 1);
});

test('competitive: the bots and the tip follow the points', () => {
  const cheap = compete(['123m 456m 55p 34s 7z'], { level: 'lanjutan', melds: [[pong(28)]] }).see('a'); // complete, but only 2 points
  for (const b of BOTS) { const d = botTurn(cheap, styleOf(b.name)); assert.equal(d.type, 'discard'); assert.notEqual(d.tile, J); }
  for (const b of BOTS) assert.equal(botTurn(compete(['123m 456m 789p 234s 55p'], { level: 'lanjutan' }).see('a'), styleOf(b.name)).type, 'win');
  assert.deepEqual(advise(compete(['1135689m 158p 269s 7z']).see('a')).why, 'kejar satu jenis angka'); assert.equal(advise(compete(['1122m 3355p 88s 4z 9s 77z']).see('a')).tile === J, false);
  const v = compete(['19p 19s 123456z 159m 2p', '55m 1289p 147s 1234z', '', '46m 1289p 147s 1234z']); v.act('a', 'discard', { tile: 4 }); assert.equal(botClaim(v.see('b'), styleOf('Zidane')).type, 'pass');
});
