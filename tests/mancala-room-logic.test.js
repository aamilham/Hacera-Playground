import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMancalaBot,
  applyMancalaMove,
  applyNextMancalaBotMove,
  backMancalaToLobby,
  createMancalaRoom,
  disconnectMancala,
  joinMancala,
  removeMancalaBot,
  setMancalaSettings,
  startMancalaGame
} from '../worker/src/mancala-logic.js';

test('mancala room join assigns host, caps at 2 players, and supports reconnect', () => {
  const room = createMancalaRoom('MNC123');
  assert.equal(joinMancala(room, 'u1', 'Irfan').ok, true);
  assert.equal(room.hostId, 'u1');

  assert.equal(joinMancala(room, 'u2', 'Aam').ok, true);
  assert.equal(room.players.length, 2);

  // 3rd player rejected
  assert.equal(joinMancala(room, 'u3', 'Extra').ok, false);

  // Reconnect updates name
  assert.equal(joinMancala(room, 'u2', 'Aam2').ok, true);
  assert.equal(room.players[1].name, 'Aam2');
});

test('mancala room host controls bot, start, moves, and back to lobby', () => {
  const room = createMancalaRoom('MNC777');
  joinMancala(room, 'u1', 'Host');

  assert.equal(startMancalaGame(room, 'u1').ok, false);
  assert.equal(addMancalaBot(room, 'u2').ok, false);
  assert.equal(addMancalaBot(room, 'u1').ok, true);
  assert.equal(room.players.length, 2);

  assert.equal(startMancalaGame(room, 'u1').ok, true);
  assert.equal(room.status, 'playing');

  // Pit 2 grants extra turn to P0 (u1), so P0 moves again on pit 0
  const m1 = applyMancalaMove(room, 'u1', 2);
  assert.equal(m1.ok, true);
  assert.equal(m1.extraTurn, true);
  assert.equal(room.gameState.currentTurn, 0);

  const m2 = applyMancalaMove(room, 'u1', 0);
  assert.equal(m2.ok, true);
  assert.equal(room.gameState.currentTurn, 1);

  // Bot responds
  const botRes = applyNextMancalaBotMove(room);
  assert.ok(botRes);
  assert.equal(botRes.actorIndex, 1);

  // Back to lobby & remove bot
  assert.equal(backMancalaToLobby(room, 'u1').ok, true);
  assert.equal(room.status, 'lobby');
  assert.equal(removeMancalaBot(room, 'u1').ok, true);
  assert.equal(room.players.length, 1);
});

test('disconnecting host in mancala lobby transfers host to remaining human', () => {
  const room = createMancalaRoom('MNC999');
  joinMancala(room, 'u1', 'Host');
  joinMancala(room, 'u2', 'Guest');
  disconnectMancala(room, 'u1');
  assert.equal(room.hostId, 'u2');
  assert.equal(room.players.length, 1);
});

test('host can configure room settings and start game with variants/powerups', () => {
  const room = createMancalaRoom('MNC555');
  joinMancala(room, 'u1', 'Host');
  joinMancala(room, 'u2', 'Guest');

  assert.equal(
    setMancalaSettings(room, 'u2', { initialSeeds: 5 }).ok,
    false
  );
  assert.equal(
    setMancalaSettings(room, 'u1', {
      initialSeeds: 5,
      ruleMode: 'estafet',
      goldenPit: true,
      lightningPit: true
    }).ok,
    true
  );

  assert.equal(startMancalaGame(room, 'u1').ok, true);
  assert.equal(room.gameState.board[0], 5);
  assert.equal(room.gameState.settings.ruleMode, 'estafet');
  assert.notEqual(room.gameState.goldenPitIndex, null);
  assert.notEqual(room.gameState.lightningPitIndex, null);
});
