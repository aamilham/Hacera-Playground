import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LADDERS,
  SNAKES,
  STARS,
  applyAction,
  applyCard,
  applyRoll,
  canUseCard,
  chooseBotAction,
  createGameState,
  skipTurn
} from '../games/ular-tangga/engine.js';

// rng yang menghasilkan dadu `v` (1..6)
const dice = (v) => () => (v - 1) / 6 + 0.01;

function stateAt(positions, extra = {}) {
  const s = createGameState({ players: positions.length });
  s.positions = positions.slice();
  return Object.assign(s, extra);
}

test('board layout has no overlapping special squares', () => {
  const heads = Object.keys(SNAKES).map(Number);
  const foots = Object.keys(LADDERS).map(Number);
  const special = [...heads, ...foots, ...STARS];
  assert.equal(new Set(special).size, special.length);
  for (const end of [...Object.values(SNAKES), ...Object.values(LADDERS)]) {
    assert.ok(!special.includes(end), `end ${end} must be a plain square`);
  }
  for (const [a, b] of Object.entries(LADDERS)) assert.ok(b > Number(a));
  for (const [a, b] of Object.entries(SNAKES)) assert.ok(b < Number(a));
  assert.ok(![...special].includes(100) && ![...special].includes(0));
});

test('createGameState clamps player count to 2-4', () => {
  assert.equal(createGameState({ players: 1 }).playerCount, 2);
  assert.equal(createGameState({ players: 9 }).playerCount, 4);
  assert.equal(createGameState().playerCount, 2);
});

test('roll moves, passes the turn, and rejects out-of-turn rolls', () => {
  const s = createGameState({ players: 3 });
  assert.equal(applyRoll(s, 1, dice(3)).ok, false);
  const res = applyRoll(s, 0, dice(3));
  assert.equal(res.ok, true);
  assert.equal(res.state.positions[0], 3);
  assert.equal(res.state.currentTurn, 1);
  assert.equal(s.positions[0], 0); // state lama tidak berubah
  assert.deepEqual(res.events.map((e) => e.type), ['roll', 'move']);
});

test('ladder and snake apply on landing', () => {
  const up = applyRoll(stateAt([1, 1]), 0, dice(3)); // 1+3 = 4 -> tangga ke 25
  assert.equal(up.state.positions[0], 25);
  assert.ok(up.events.some((e) => e.type === 'ladder'));

  const down = applyRoll(stateAt([21, 1]), 0, dice(6)); // 27 -> ular ke 5, plus giliran tambahan
  assert.equal(down.state.positions[0], 5);
  assert.ok(down.events.some((e) => e.type === 'snake'));
});

test('rolling a 6 grants an extra turn', () => {
  const res = applyRoll(stateAt([1, 1]), 0, dice(6));
  assert.equal(res.state.currentTurn, 0);
  assert.ok(res.events.some((e) => e.type === 'extra_turn'));
});

test('overshooting 100 bounces back; exact 100 wins', () => {
  const bounce = applyRoll(stateAt([98, 1]), 0, dice(4)); // 99,100,99,98 -> 98? path: 99,100,99,98
  assert.equal(bounce.state.positions[0], 98);
  assert.equal(bounce.state.status, 'playing');

  const win = applyRoll(stateAt([96, 1]), 0, dice(4));
  assert.equal(win.state.status, 'finished');
  assert.equal(win.state.winner, 0);
  assert.equal(applyRoll(win.state, 1, dice(1)).ok, false);
});

test('star square grants a card, capped at 2', () => {
  const res = applyRoll(stateAt([4, 1]), 0, dice(5)); // 9 = bintang
  assert.equal(res.state.cards[0].length, 1);
  assert.ok(res.events.some((e) => e.type === 'card_gain'));

  const full = stateAt([4, 1]);
  full.cards[0] = ['dadu', 'tangga'];
  const res2 = applyRoll(full, 0, dice(5));
  assert.equal(res2.state.cards[0].length, 2);
  assert.ok(res2.events.some((e) => e.type === 'card_full'));
});

test('dadu card moves by the chosen value, consumes the card and ends the turn', () => {
  const s = stateAt([1, 1]);
  s.cards[0] = ['dadu'];
  assert.equal(applyCard(s, 0, 'dadu', 7).ok, false);
  const res = applyCard(s, 0, 'dadu', 6);
  assert.equal(res.state.positions[0], 7);
  assert.equal(res.state.cards[0].length, 0);
  assert.equal(res.state.currentTurn, 1); // 6 pilihan sendiri tidak memberi giliran tambahan
});

test('only one non-dice card per turn, and cards must be owned', () => {
  const s = stateAt([10, 20]);
  s.cards[0] = ['perisai', 'tangga'];
  assert.equal(applyCard(s, 0, 'jebakan').ok, false);
  const a = applyCard(s, 0, 'perisai');
  assert.equal(a.ok, true);
  assert.equal(a.state.shields[0], true);
  assert.equal(a.state.currentTurn, 0);
  assert.equal(applyCard(a.state, 0, 'tangga').ok, false); // sudah pakai 1 kartu

  const rolled = applyRoll(a.state, 0, dice(1));
  assert.equal(rolled.state.cardUsed, false);
});

test('perisai blocks one snake, then is gone', () => {
  const s = stateAt([21, 1]);
  s.shields[0] = true;
  const res = applyRoll(s, 0, dice(6)); // 27 = ular
  assert.equal(res.state.positions[0], 27);
  assert.equal(res.state.shields[0], false);
  assert.ok(res.events.some((e) => e.type === 'shield_block'));
});

test('tangga darurat moves 3 and resolves landing; unusable near the end', () => {
  const s = stateAt([1, 1]);
  s.cards[0] = ['tangga'];
  const res = applyCard(s, 0, 'tangga'); // 1+3 = 4 -> tangga ke 25
  assert.equal(res.state.positions[0], 25);

  const near = stateAt([99, 1]);
  near.cards[0] = ['tangga'];
  assert.equal(canUseCard(near, 0, 'tangga'), false);
});

test('tukar swaps with the leader only when someone is ahead', () => {
  const s = stateAt([10, 40, 25]);
  s.cards[0] = ['tukar'];
  const res = applyCard(s, 0, 'tukar');
  assert.deepEqual(res.state.positions, [40, 10, 25]);

  const leader = stateAt([60, 40]);
  leader.cards[0] = ['tukar'];
  assert.equal(canUseCard(leader, 0, 'tukar'), false);
});

test('jebakan sets a trap that pushes back the next other player, once', () => {
  const s = stateAt([10, 6]);
  s.cards[0] = ['jebakan'];
  const set = applyCard(s, 0, 'jebakan');
  assert.deepEqual(set.state.traps, [{ square: 10, owner: 0 }]);

  const afterRoll = applyRoll(set.state, 0, dice(2)); // pemilik lanjut jalan (12), jebakan tetap
  assert.equal(afterRoll.state.traps.length, 1);

  const hit = applyRoll(afterRoll.state, 1, dice(4)); // 6+4 = 10 -> mundur ke 2
  assert.equal(hit.state.positions[1], 2);
  assert.equal(hit.state.traps.length, 0);
  assert.ok(hit.events.some((e) => e.type === 'trap_hit'));
});

test('jebakan is invalid on special squares and the owner is immune', () => {
  const onStar = stateAt([9, 1]);
  onStar.cards[0] = ['jebakan'];
  assert.equal(canUseCard(onStar, 0, 'jebakan'), false);

  const s = stateAt([10, 1], { traps: [{ square: 12, owner: 0 }] });
  const res = applyRoll(s, 0, dice(2)); // pemilik mendarat di jebakannya sendiri
  assert.equal(res.state.positions[0], 12);
  assert.equal(res.state.traps.length, 1);
});

test('perisai also blocks a trap', () => {
  const s = stateAt([10, 6], { traps: [{ square: 10, owner: 0 }] });
  s.currentTurn = 1;
  s.shields[1] = true;
  const res = applyRoll(s, 1, dice(4));
  assert.equal(res.state.positions[1], 10);
  assert.equal(res.state.shields[1], false);
  assert.equal(res.state.traps.length, 0);
});

test('skipTurn advances to the next player', () => {
  const s = createGameState({ players: 3 });
  assert.equal(skipTurn(s).currentTurn, 1);
  assert.equal(skipTurn(skipTurn(skipTurn(s))).currentTurn, 0);
});

test('bot always returns an action the engine accepts, and a full bot game terminates', () => {
  const s = createGameState({ players: 4 });
  s.cards[0] = ['dadu', 'perisai'];
  assert.equal(applyAction(s, 0, chooseBotAction(s, 0)).ok, true);

  let state = createGameState({ players: 4 });
  for (let i = 0; i < 5000 && state.status === 'playing'; i++) {
    const p = state.currentTurn;
    const res = applyAction(state, p, chooseBotAction(state, p));
    assert.equal(res.ok, true, JSON.stringify(res));
    state = res.state;
  }
  assert.equal(state.status, 'finished');
  assert.ok(Number.isInteger(state.winner));
});

test('bot takes a winning dice card', () => {
  const s = stateAt([94, 50]);
  s.cards[0] = ['dadu'];
  assert.deepEqual(chooseBotAction(s, 0), { type: 'card', card: 'dadu', value: 6 });
});
