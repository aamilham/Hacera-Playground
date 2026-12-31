import test from 'node:test';
import assert from 'node:assert/strict';
import { BOTS, botClaim, botTurn, styleOf } from '../games/mahjong/bots.js';
import { isFlower, isWin } from '../games/mahjong/engine.js';
import { MIN } from '../games/mahjong/orama.js';
import { TIME, actMahjong, census, createMahjongRoom, joinMahjong, nextDeadline, reactMahjong, setMode, tick, viewFor } from '../games/mahjong/room.js';

const ALL = JSON.stringify(Array.from({ length: 42 }, (_, t) => (isFlower(t) ? 1 : 4)));
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Every state of a round must be correct.
function check(r) {
  assert.equal(JSON.stringify(census(r)), ALL, '144 tiles');
  r.players.forEach((p, i) => {
    const joker = (t) => r.jokers.includes(t);
    assert.ok(!p.hand.some((t) => isFlower(t) && !joker(t)), 'no flower in a hand'); assert.ok(p.flowers.every(isFlower));
    assert.ok(![...p.discards, ...p.flowers, ...p.melds.flatMap((m) => m.t)].some(joker), 'a joker stays in the hand');
    const full = (r.phase === 'deal' && i === r.first) || (r.phase === 'turn' && i === r.turn) || (r.phase === 'result' && i === r.result.s);
    // After the wall ends in the middle of a kong, one tile is missing.
    if (r.phase && r.phase !== 'result') assert.equal(p.hand.length, 13 - 3 * p.melds.length + (full ? 1 : 0));
    for (const { k, t, from } of p.melds) assert.ok(k === 'chow' ? from === (i + 3) % 4 && t[0] < 27 && Math.floor(t[0] / 9) === Math.floor(t[2] / 9) && t[1] === t[0] + 1 && t[2] === t[0] + 2 : t.length === (k === 'kong' ? 4 : 3) && t.every((x) => x === t[0]));
  });
}

// The bots play through the same messages as people, so the room checks every action. Bots as people never use more than their own view.
test('2,000 rounds with 4 random bots: all end, nothing is illegal, and the strength is right', () => {
  const score = Object.fromEntries(BOTS.map((b) => [b.name, { rounds: 0, wins: 0 }])), ids = ['a', 'b', 'c', 'd'];
  let empty = 0, chicken = 0, steps = 0;
  for (let k = 0; k < 2000; k++) {
    const rand = mulberry(k + 1), pool = BOTS.map((b) => b.name), names = ids.map(() => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    const room = createMahjongRoom('sim', 7000 + k);
    ids.forEach((id, i) => joinMahjong(room, id, names[i], 0));
    let now = 0;
    const act = (i, d) => { const r = actMahjong(room, ids[i], { ...d, step: room.step }, now); assert.deepEqual({ ...r, only: 0 }, { ok: true, only: 0 }, `${names[i]} ${JSON.stringify(d)}`); };
    act(0, { type: 'start_game' }); check(room);
    for (let n = 0; room.phase !== 'result'; n++) {
      assert.ok(n < 400, 'the round ends');
      if (room.phase === 'turn') act(room.turn, asMessage(botTurn(viewFor(room, ids[room.turn], now), styleOf(names[room.turn]), rand)));
      else {
        const { step } = room;
        if (room.phase === 'claim') for (let i = 0; i < 4 && room.step === step; i++) { const v = viewFor(room, ids[i], now); if (v.me.can) act(i, asMessage(botClaim(v, styleOf(names[i]), rand))); }
        if (room.step === step) { now = Math.max(now, nextDeadline(room)); tick(room, now); }
      }
      check(room); steps++;
    }
    const { s, how } = room.result;
    names.forEach((n, i) => { score[n].rounds++; if (i === s) score[n].wins++; });
    if (s === null) { empty++; assert.equal(room.wall.length, 0); } else { assert.ok(isWin(room.players[s].hand, room.players[s].melds.length)); if (how !== 'draw') chicken++; }
    assert.equal(room.players.reduce((a, p) => a + p.points, 0), s === null ? 0 : 1);
  }
  const rate = Object.fromEntries(Object.entries(score).map(([n, { rounds, wins }]) => [n, Math.round((1000 * wins) / rounds) / 10]));
  console.log(`# wins in %: ${JSON.stringify(rate)}, without a winner: ${empty}, steps: ${steps}`);
  assert.ok(rate.Messi >= 32 && rate.Messi <= 38, `Messi ${rate.Messi}%`);
  for (const [n, v] of Object.entries(rate)) assert.ok(v >= 17 && v <= rate.Messi, `${n} ${v}%`);
  assert.ok(chicken > 500);
});
const asMessage = ({ tiles, ...d }) => (d.type === 'chow' ? { ...d, tiles } : d);

test('200 rounds in one match with the bots of the room: the count, the points, and the time are right', () => {
  const room = createMahjongRoom('sim', 99); let now = 0, wins = 0;
  joinMahjong(room, 'a', 'A', now); actMahjong(room, 'a', { type: 'start_game' }, now); room.players[0].auto = true;
  for (let round = 1; round <= 200; round++) {
    assert.equal(room.round, round);
    while (room.phase !== 'result') {
      const { phase, step } = room, at = nextDeadline(room), start = now;
      assert.ok(at > now || (phase === 'claim' && at === now), `time moves in ${phase}`); assert.equal(tick(room, at - 1), false, 'not before its time');
      now = at; assert.ok(tick(room, now)); assert.ok(room.step > step); check(room);
      if (phase === 'claim') assert.equal(now - start, TIME.hold, 'every discard waits the same time');
    }
    if (room.result.s !== null) wins++;
    now = nextDeadline(room); tick(room, now);
  }
  assert.equal(room.players.reduce((a, p) => a + p.points, 0), wins);
});

test('250 matches for each level of the competitive mode: the count, the points, and the strength are right', () => {
  for (const level of ['pemula', 'lanjutan']) {
    const all = Object.fromEntries(BOTS.map((b) => [b.name, { games: 0, points: 0 }])); let empty = 0;
    for (let k = 0; k < 250; k++) {
      const room = createMahjongRoom('sim', 1000 + k); let now = 0;
      setMode(room, 'orama', level); joinMahjong(room, 'a', 'A', now); actMahjong(room, 'a', { type: 'start_game' }, now);
      const free = BOTS.map((b) => b.name).filter((n) => !room.players.some((p) => p.name === n)); Object.assign(room.players[0], { bot: true, name: free[k % free.length] });
      while (room.status === 'playing') {
        const { step } = room, before = room.players.map((p) => p.points);
        now = nextDeadline(room); tick(room, now); assert.ok(room.step > step); check(room);
        if (room.phase !== 'result') continue;
        const { s, how, from, score, kongs, gain } = room.result;
        room.players.forEach((p, i) => { const n = s === null ? 0 : i === s ? score.points * (how === 'draw' ? 8 : 6) : how === 'draw' || i === from ? 0 : score.points; assert.equal(gain[i], n + kongs[i]); assert.equal(p.points, before[i] + gain[i]); });
        if (s === null) empty++; else assert.ok(score.points >= MIN[level]);
      }
      assert.equal(room.round, 8); for (const p of room.players) { all[p.name].games++; all[p.name].points += p.points; }
    }
    const mean = Object.fromEntries(Object.entries(all).map(([n, { games, points }]) => [n, Math.round(points / games)]));
    console.log(`# ${level}, points in a match: ${JSON.stringify(mean)}, without a winner: ${empty} of 2,000`);
    for (const [n, v] of Object.entries(mean)) assert.ok(n === 'Messi' || (v < mean.Messi && v >= mean.Messi / 2), `${n} ${v}`);
    assert.ok(empty < 2000 * (level === 'pemula' ? 0.1 : 0.25), `${empty} empty`);
  }
});

// Every message to a player must stay the same when all tiles that this player must not know are replaced by a marker.
test('secrets: no message has a tile of another hand, the wall, the seed, or who was asked', () => {
  const SECRET = 'SECRET', ids = ['a', 'b', 'c', 'd'];
  let messages = 0, kongs = 0, asked = 0, passed = 0;
  for (let k = 0; k < 90; k++) {
    const rand = mulberry(k + 500), room = createMahjongRoom('sec', 31337 + k); let now = 1000;
    setMode(room, ...[['santai'], ['orama', 'pemula'], ['orama', 'lanjutan']][k % 3]);
    ids.forEach((id) => joinMahjong(room, id, id.toUpperCase(), 0)); joinMahjong(room, 'late', 'Z', 0);
    const inspect = () => {
      for (const [i, id] of [...ids.entries(), [-1, 'stranger'], [-1, 'bot-1']]) {
        const real = JSON.stringify(viewFor(room, id, now)), copy = structuredClone(room), over = room.phase === 'result';
        copy.seed = SECRET; copy.wall = copy.wall.map(() => SECRET);
        if (copy.turn !== i) copy.drawn = SECRET;
        copy.players.forEach((p, s) => { if (s === i) return; if (p.id === copy.hostId) copy.hostId = SECRET + s; p.id = SECRET + s; p.slow = SECRET; p.mood = SECRET; p.passed = [SECRET]; p.extra = SECRET; if (over) return; p.hand = p.hand.map(() => SECRET); for (const m of p.melds) if (m.closed) m.t = m.t.map(() => SECRET); });
        for (const e of copy.log) if (e.own && e.s !== i) e.own = { t: SECRET, [SECRET]: 1 };
        if (copy.claim) { for (const s of [0, 1, 2, 3]) if (s !== i) { copy.claim.asks[s] = SECRET; copy.claim.answers[s] = SECRET; } copy.claim.min = SECRET; }
        if (i !== copy.turn && copy.drawnBy && !over) copy.drawnBy = SECRET;
        const masked = JSON.stringify(viewFor(copy, id, now));
        assert.ok(!masked.includes(SECRET), `${room.phase}: ${masked}`); assert.equal(masked, real, room.phase);
        if (real.includes('"low"')) assert.equal(copy.turn, i, 'only in the own turn'); if (room.players[i]?.passed.length) passed++;
        for (const word of ['"seed"', '"asks"', '"answers"', '"own"', '"id"', '"min"', '"slow"']) assert.ok(!real.includes(word), word);
        const v = JSON.parse(real); if (!over) assert.ok(v.players.every((p) => typeof p.hand === 'number')); if (i < 0) assert.equal(v.me, null);
        messages++; if (room.players.some((p, s) => s !== i && p.melds.some((m) => m.closed)) && !over) kongs++;
      }
    };
    const send = (i, d) => {
      const r = actMahjong(room, ids[i], { step: room.step, ...d }, now);
      assert.ok(Object.keys(r).every((q) => ['ok', 'only', 'error'].includes(q)) && !/\d/.test(JSON.stringify(r)), 'a reply has no tiles');
      inspect();
    };
    send(0, { type: 'start_game' });
    for (let n = 0; room.phase !== 'result' && n < 400; n++) {
      if (rand() < 0.1) { const r = reactMahjong(room, ids[n % 4], { id: 't0', to: (n + 1) % 4 }, now); if (r) assert.deepEqual(Object.keys(r), ['type', 'by', 'id', 'n', 'to']); }
      if (rand() < 0.05) send(n % 4, { type: 'discard', tile: Math.floor(rand() * 34) }); // also actions out of turn
      if (room.phase === 'turn') { const v = viewFor(room, ids[room.turn], now); send(room.turn, botTurn(v, { ...styleOf('Haaland'), wild: 3 }, rand)); }
      else {
        const { step } = room;
        if (room.phase === 'claim') for (let i = 0; i < 4 && room.step === step; i++) { const v = viewFor(room, ids[i], now); if (v.me.can) { asked++; send(i, rand() < 0.2 ? { type: 'pass' } : asMessage(botClaim(v, styleOf('Haaland'), rand))); } }
        if (room.step === step) { now = Math.max(now, nextDeadline(room)); tick(room, now); inspect(); }
      }
    }
  }
  console.log(`# ${messages} messages checked, ${kongs} with a concealed kong of another player, ${asked} answers, ${passed} after a win that was let go`);
  assert.ok(messages > 10000 && kongs > 20 && asked > 100 && passed > 20);
});
