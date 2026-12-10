import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialRoom,
  joinRoomPlayer,
  disconnectRoomPlayer,
  addBotToRoom,
  removeBotFromRoom,
  startRoomGame,
  backRoomToLobby,
  applyRoomPlayerMove,
  applyNextRoomBotMove
} from '../worker/src/room-logic.js';

test('room join assigns first human as host and supports reconnect', () => {
  const room = createInitialRoom('ABC123');
  assert.equal(joinRoomPlayer(room, 'u1', 'Aam').ok, true);
  assert.equal(room.hostId, 'u1');

  assert.equal(joinRoomPlayer(room, 'u2', 'Budi').ok, true);
  assert.equal(room.players.length, 2);

  // Reconnect u2 with updated name
  assert.equal(joinRoomPlayer(room, 'u2', 'Budi2').ok, true);
  assert.equal(room.players.length, 2);
  assert.equal(room.players[1].name, 'Budi2');
});

test('only host can add/remove bots and start game', () => {
  const room = createInitialRoom('K7P4M2');
  joinRoomPlayer(room, 'u1', 'Host');

  assert.equal(startRoomGame(room, 'u1').ok, false); // Need >= 2 players
  assert.equal(addBotToRoom(room, 'u2').ok, false); // Non-host rejected
  assert.equal(addBotToRoom(room, 'u1').ok, true);
  assert.equal(room.players.length, 2);

  assert.equal(startRoomGame(room, 'u1').ok, true);
  assert.equal(room.status, 'playing');

  // Cannot join new player mid-game
  assert.equal(joinRoomPlayer(room, 'u3', 'Telat').ok, false);

  // Placement phase: host picks a square, bot picks one, then normal play
  assert.equal(applyRoomPlayerMove(room, 'u1', 0, 0).ok, true);
  assert.equal(applyNextRoomBotMove(room).actorIndex, 1);
  assert.equal(room.gameState.status, 'playing');

  // Move by wrong player is rejected; move by P1 succeeds and bot responds
  assert.equal(applyRoomPlayerMove(room, 'u2', 0, 0).ok, false);
  const moveRes = applyRoomPlayerMove(room, 'u1', 0, 0);
  assert.equal(moveRes.ok, true);
  assert.equal(room.gameState.board[0][0].dots, 2);

  const botRes = applyNextRoomBotMove(room);
  assert.ok(botRes);
  assert.equal(botRes.actorIndex, 1);

  // Return to lobby & remove bot
  assert.equal(backRoomToLobby(room, 'u1').ok, true);
  assert.equal(room.status, 'lobby');
  assert.equal(removeBotFromRoom(room, 'u1').ok, true);
  assert.equal(room.players.length, 1);
});

test('disconnecting host in lobby transfers host to next human', () => {
  const room = createInitialRoom('ROOM99');
  joinRoomPlayer(room, 'u1', 'Host');
  joinRoomPlayer(room, 'u2', 'Teman');
  disconnectRoomPlayer(room, 'u1');
  assert.equal(room.hostId, 'u2');
  assert.equal(room.players.length, 1);
});
