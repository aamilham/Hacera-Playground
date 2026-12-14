import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addUlarTanggaBot,
  advancePastDisconnected,
  applyNextUlarTanggaBotAction,
  applyUlarTanggaAction,
  backUlarTanggaToLobby,
  createUlarTanggaRoom,
  disconnectUlarTangga,
  joinUlarTangga,
  removeUlarTanggaBot,
  startUlarTanggaGame
} from '../worker/src/ular-tangga-logic.js';

const rng3 = () => 0.4; // dadu = 3

test('ular tangga room join assigns host, caps at 4 players, and supports reconnect', () => {
  const room = createUlarTanggaRoom('UT1234');
  assert.equal(room.game, 'ular-tangga');
  for (const id of ['u1', 'u2', 'u3', 'u4']) assert.equal(joinUlarTangga(room, id, id).ok, true);
  assert.equal(room.hostId, 'u1');
  assert.equal(joinUlarTangga(room, 'u5', 'Extra').ok, false);

  assert.equal(joinUlarTangga(room, 'u2', 'Baru').ok, true);
  assert.equal(room.players[1].name, 'Baru');
  assert.equal(room.players.length, 4);
});

test('ular tangga host-only bot/start, and start needs 2 players', () => {
  const room = createUlarTanggaRoom('UT2222');
  joinUlarTangga(room, 'u1', 'Host');
  joinUlarTangga(room, 'u2', 'Guest');

  assert.equal(addUlarTanggaBot(room, 'u2').ok, false);
  assert.equal(startUlarTanggaGame(room, 'u2').ok, false);
  assert.equal(removeUlarTanggaBot(room, 'u1').ok, false); // tidak ada bot

  const solo = createUlarTanggaRoom('UT3333');
  joinUlarTangga(solo, 'u1', 'Host');
  assert.equal(startUlarTanggaGame(solo, 'u1').ok, false);
  assert.equal(addUlarTanggaBot(solo, 'u1').ok, true);
  assert.equal(startUlarTanggaGame(solo, 'u1').ok, true);
  assert.equal(solo.gameState.playerCount, 2);
});

test('ular tangga actions: rejects non-participant and wrong turn, bot acts only on its turn', () => {
  const room = createUlarTanggaRoom('UT4444');
  joinUlarTangga(room, 'u1', 'Host');
  addUlarTanggaBot(room, 'u1');
  startUlarTanggaGame(room, 'u1');

  assert.equal(applyUlarTanggaAction(room, 'zzz', { type: 'roll' }, rng3).ok, false);
  assert.equal(applyNextUlarTanggaBotAction(room, rng3), null); // giliran manusia

  const r = applyUlarTanggaAction(room, 'u1', { type: 'roll' }, rng3);
  assert.equal(r.ok, true);
  assert.equal(r.actorIndex, 0);
  assert.equal(room.gameState.positions[0], 3);
  assert.equal(room.gameState.currentTurn, 1);
  assert.equal(applyUlarTanggaAction(room, 'u1', { type: 'roll' }, rng3).ok, false); // bukan giliran

  const b = applyNextUlarTanggaBotAction(room, rng3);
  assert.equal(b.actorIndex, 1);
  assert.ok(b.events.length > 0);
  assert.equal(room.gameState.currentTurn, 0);
  assert.equal(applyUlarTanggaAction(room, 'u1', { type: 'bogus' }, rng3).ok, false);
});

test('ular tangga skips disconnected humans and back to lobby works', () => {
  const room = createUlarTanggaRoom('UT5555');
  for (const id of ['u1', 'u2', 'u3']) joinUlarTangga(room, id, id);
  startUlarTanggaGame(room, 'u1');

  disconnectUlarTangga(room, 'u2');
  assert.equal(room.players[1].connected, false);
  assert.equal(applyUlarTanggaAction(room, 'u1', { type: 'roll' }, rng3).ok, true);
  assert.equal(room.gameState.currentTurn, 2); // u2 dilewati

  // semua terputus: tidak loop tak hingga
  disconnectUlarTangga(room, 'u1');
  disconnectUlarTangga(room, 'u3');
  advancePastDisconnected(room);
  assert.equal(room.gameState.status, 'playing');

  assert.equal(backUlarTanggaToLobby(room, 'u2').ok, false);
  assert.equal(backUlarTanggaToLobby(room, 'u1').ok, true);
  assert.equal(room.status, 'lobby');
  assert.equal(room.gameState, null);
});
