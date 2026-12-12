import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  chooseBotMove,
  createGameState,
  isValidMove
} from '../games/mancala/engine.js';

test('initial board has 4 seeds in all 12 pits and 0 in both stores', () => {
  const state = createGameState();
  assert.deepEqual(state.board, [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0]);
  assert.equal(state.currentTurn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
});

test('validates turn ownership, pit bounds, and non-empty pits', () => {
  const state = createGameState();
  assert.equal(isValidMove(state, 0, 0), true);
  assert.equal(isValidMove(state, 0, 5), true);
  assert.equal(isValidMove(state, 0, 6), false); // store
  assert.equal(isValidMove(state, 0, 7), false); // opponent pit
  assert.equal(isValidMove(state, 1, 7), false); // not P1 turn

  state.board[2] = 0;
  assert.equal(isValidMove(state, 0, 2), false);
});

test('landing in own store grants an extra turn', () => {
  const state = createGameState();
  // Pit 2 has 4 seeds -> lands in 3, 4, 5, 6 (own store)
  const res = applyMove(state, 0, 2);
  assert.equal(res.ok, true);
  assert.equal(res.extraTurn, true);
  assert.equal(res.state.currentTurn, 0);
  assert.deepEqual(res.sowPath, [3, 4, 5, 6]);
  assert.equal(res.state.board[2], 0);
  assert.equal(res.state.board[6], 1);
});

test('sowing skips opponent store when wrapping around', () => {
  const state = createGameState();
  state.board = [0, 1, 0, 0, 0, 9, 0, 1, 1, 1, 1, 1, 1, 0];
  // P0 sows 9 seeds from pit 5 -> 6,7,8,9,10,11,12, (skip 13), 0, 1
  const res = applyMove(state, 0, 5);
  assert.equal(res.ok, true);
  assert.equal(res.state.board[13], 0);
  assert.equal(res.sowPath.includes(13), false);
  assert.deepEqual(res.sowPath, [6, 7, 8, 9, 10, 11, 12, 0, 1]);
  assert.equal(res.state.board[0], 1);
  assert.equal(res.state.board[1], 2);
  assert.equal(res.state.currentTurn, 1);
});

test('landing in own empty pit captures opposite pit seeds into store', () => {
  const state = createGameState();
  // P0 pit 0 has 2 seeds, pit 2 is empty, opposite pit 10 (12 - 2) has 5 seeds
  state.board = [2, 1, 0, 1, 1, 1, 0, 1, 1, 1, 5, 1, 1, 0];
  const res = applyMove(state, 0, 0);
  assert.equal(res.ok, true);
  assert.equal(res.captured, 6); // 1 landing seed + 5 opposite seeds
  assert.equal(res.state.board[2], 0);
  assert.equal(res.state.board[10], 0);
  assert.equal(res.state.board[6], 6);
  assert.equal(res.state.currentTurn, 1);
});

test('landing in own empty pit with empty opposite pit does not capture', () => {
  const state = createGameState();
  state.board = [2, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0];
  const res = applyMove(state, 0, 0);
  assert.equal(res.ok, true);
  assert.equal(res.captured, 0);
  assert.equal(res.state.board[2], 1);
  assert.equal(res.state.board[6], 0);
});

test('emptying one side sweeps remaining seeds and ends game with winner', () => {
  const state = createGameState();
  // P0 only has 1 seed left at pit 5
  state.board = [0, 0, 0, 0, 0, 1, 20, 2, 3, 1, 0, 2, 1, 10];
  const res = applyMove(state, 0, 5);
  assert.equal(res.ok, true);
  assert.equal(res.swept, true);
  assert.equal(res.state.status, 'finished');
  assert.equal(res.state.board[6], 21);
  assert.equal(res.state.board[13], 19); // 10 + (2+3+1+0+2+1 = 9)
  assert.equal(res.state.winner, 0);
  assert.deepEqual(res.state.board.slice(0, 6), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(res.state.board.slice(7, 13), [0, 0, 0, 0, 0, 0]);
});

test('game detects draw when final stores are tied 24-24', () => {
  const state = createGameState();
  state.board = [0, 0, 0, 0, 0, 1, 23, 2, 2, 0, 0, 0, 0, 20];
  const res = applyMove(state, 0, 5);
  assert.equal(res.state.status, 'finished');
  assert.equal(res.state.board[6], 24);
  assert.equal(res.state.board[13], 24);
  assert.equal(res.state.winner, 'draw');
});

test('bot chooses valid move and takes immediate winning capture', () => {
  const state = createGameState();
  state.currentTurn = 1;
  // Bot (P1) has 1 seed at pit 7 -> lands in empty pit 8, capturing 10 seeds from pit 4 (12-8)
  state.board = [1, 1, 1, 1, 10, 1, 10, 1, 0, 0, 0, 0, 2, 15];
  const move = chooseBotMove(state, 1);
  assert.equal(isValidMove(state, 1, move), true);
  assert.equal(move, 7);
});

test('supports configurable initialSeeds (3 or 5)', () => {
  const s3 = createGameState({ initialSeeds: 3 });
  assert.deepEqual(s3.board, [3, 3, 3, 3, 3, 3, 0, 3, 3, 3, 3, 3, 3, 0]);
  const s5 = createGameState({ initialSeeds: 5 });
  assert.deepEqual(s5.board, [5, 5, 5, 5, 5, 5, 0, 5, 5, 5, 5, 5, 5, 0]);
});

test('estafet (congklak) mode continues sowing from non-empty landing pits', () => {
  const state = createGameState({ ruleMode: 'estafet' });
  // Pit 0 has 1 -> drops in pit 1 (becomes 3) -> scoops pit 1 -> drops in 2, 3, 4, stops at 4
  state.board = [1, 2, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0];
  const res = applyMove(state, 0, 0);
  assert.equal(res.ok, true);
  assert.deepEqual(res.sowPath, [1, 2, 3, 4]);
  assert.deepEqual(res.sowSteps, [
    { type: 'pickup', pit: 0 },
    { type: 'drop', pit: 1 },
    { type: 'pickup', pit: 1 },
    { type: 'drop', pit: 2 },
    { type: 'drop', pit: 3 },
    { type: 'drop', pit: 4 }
  ]);
  assert.equal(res.state.board[1], 0);
  assert.equal(res.state.board[2], 1);
  assert.equal(res.captured, 2);
  assert.equal(res.state.board[6], 2);
});

test('goldenPit awards +2 bonus seeds to store and relocates when landed on', () => {
  const state = createGameState({ goldenPit: true, rng: () => 0 });
  state.board = [1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0];
  state.goldenPitIndex = 1;
  const res = applyMove(state, 0, 0);
  assert.equal(res.ok, true);
  assert.equal(res.goldenBonus, 2);
  assert.equal(res.state.board[6], 2);
  assert.notEqual(res.state.goldenPitIndex, 1);
});

test('lightningPit grants extra turn anywhere on board and relocates', () => {
  const state = createGameState({ lightningPit: true, rng: () => 0 });
  state.board = [0, 0, 0, 0, 0, 2, 0, 1, 1, 1, 1, 1, 1, 0];
  state.lightningPitIndex = 7; // opponent side
  const res = applyMove(state, 0, 5); // lands in 6 then 7
  assert.equal(res.ok, true);
  assert.equal(res.lightningTriggered, true);
  assert.equal(res.extraTurn, true);
  assert.equal(res.state.currentTurn, 0);
  assert.notEqual(res.state.lightningPitIndex, 7);
});
