import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_SIZE,
  createGameState,
  getStartingCorners,
  isValidMove,
  applyMove,
  chooseBotMove,
  formatCoord
} from '../games/perang-titik/engine.js';

test('2 players start at adjacent clockwise corners A1 and A7', () => {
  const corners = getStartingCorners(2);
  assert.deepEqual(corners, [[0, 0], [0, 6]]);
  assert.equal(formatCoord(0, 0), 'A1');
  assert.equal(formatCoord(0, 6), 'A7');

  const state = createGameState([{ name: 'A' }, { name: 'B' }]);
  assert.equal(state.board[0][0].owner, 0);
  assert.equal(state.board[0][0].dots, 1);
  assert.equal(state.board[0][6].owner, 1);
  assert.equal(state.board[0][6].dots, 1);
});

test('3 and 4 players start clockwise A1, A7, G7, G1', () => {
  const c4 = getStartingCorners(4);
  assert.deepEqual(c4.map(([r, c]) => formatCoord(r, c)), ['A1', 'A7', 'G7', 'G1']);

  const c3 = getStartingCorners(3);
  assert.deepEqual(c3.map(([r, c]) => formatCoord(r, c)), ['A1', 'A7', 'G7']);
});

test('players can only click their own occupied square on their turn', () => {
  const state = createGameState([{ name: 'P1' }, { name: 'P2' }]);
  assert.equal(isValidMove(state, 0, 0, 0), true);
  assert.equal(isValidMove(state, 0, 6, 6), false);
  assert.equal(isValidMove(state, 0, 3, 3), false);
  assert.equal(isValidMove(state, 1, 6, 6), false); // Not P2's turn
});

test('4-dot threshold explodes orthogonally inside 7x7 bounds', () => {
  let state = createGameState([{ name: 'P1' }, { name: 'P2' }]);
  // Bring A1 (0,0) from 1 -> 3 dots manually via turns
  state = applyMove(state, 0, 0, 0).state; // A1 = 2
  state = applyMove(state, 1, 0, 6).state; // A7 = 2
  state = applyMove(state, 0, 0, 0).state; // A1 = 3
  state = applyMove(state, 1, 0, 6).state; // A7 = 3

  // 4th dot on A1 explodes to (0,1) and (1,0)
  const res = applyMove(state, 0, 0, 0);
  assert.equal(res.ok, true);
  assert.equal(res.waves.length, 1);
  assert.equal(res.state.board[0][0].dots, 0);
  assert.equal(res.state.board[0][0].owner, null);
  assert.deepEqual(res.state.board[0][1], { owner: 0, dots: 1 });
  assert.deepEqual(res.state.board[1][0], { owner: 0, dots: 1 });
});

test('explosion captures opponent dots (+1) and triggers chain reaction + victory', () => {
  const state = createGameState([{ name: 'P1' }, { name: 'P2' }]);
  // Clear board for controlled scenario
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      state.board[r][c] = { owner: null, dots: 0 };
    }
  }
  // P1 has 3 dots at (3,3), P2 has 3 dots at (3,4) and 1 dot at (3,5) -> Wait:
  // If P1 explodes (3,3), (3,4) gets taken over and becomes 4 dots (owner P1),
  // then (3,4) explodes in wave 2 and captures P2's last cell at (3,5)!
  state.board[3][3] = { owner: 0, dots: 3 };
  state.board[3][4] = { owner: 1, dots: 3 };
  state.board[3][5] = { owner: 1, dots: 1 };

  const res = applyMove(state, 0, 3, 3);
  assert.equal(res.ok, true);
  assert.equal(res.waves.length, 2);
  assert.deepEqual(res.state.board[3][4], { owner: null, dots: 0 });
  assert.deepEqual(res.state.board[3][5], { owner: 0, dots: 2 });
  assert.deepEqual(res.state.board[2][4], { owner: 0, dots: 1 });
  assert.equal(res.state.players[1].eliminated, true);
  assert.equal(res.state.status, 'finished');
  assert.equal(res.state.winner, 0);
});

test('eliminated player is skipped in clockwise rotation', () => {
  const state = createGameState([{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }]);
  // Remove P2 from board so P2 is eliminated after P1 moves
  state.board[0][6] = { owner: null, dots: 0 };
  const res = applyMove(state, 0, 0, 0);
  assert.equal(res.ok, true);
  assert.equal(res.state.players[1].eliminated, true);
  assert.equal(res.state.currentTurn, 2); // Skipped P2 -> P3's turn
});

test('bot chooses valid move and prefers capturing explosion', () => {
  const state = createGameState([{ name: 'P1' }, { name: 'Bot', isBot: true }]);
  state.currentTurn = 1;
  state.board[5][5] = { owner: 1, dots: 3 };
  state.board[5][6] = { owner: 0, dots: 2 };
  const move = chooseBotMove(state, 1, () => 0);
  assert.deepEqual(move, { row: 5, col: 5 });
});

test('placement phase: each player picks an empty square, then play starts', () => {
  let s = createGameState([{ name: 'A' }, { name: 'B' }], { placement: true });
  assert.equal(s.status, 'placing');
  assert.equal(isValidMove(s, 1, 3, 3), false); // not B's turn
  s = applyMove(s, 0, 3, 3).state;
  assert.equal(applyMove(s, 1, 3, 3).ok, false); // occupied
  const bot = chooseBotMove(s, 1, () => 0);
  s = applyMove(s, 1, bot.row, bot.col).state;
  assert.equal(s.status, 'playing');
  assert.equal(s.currentTurn, 0);
  assert.equal(s.players[1].eliminated, false);
});
