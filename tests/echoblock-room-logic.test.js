import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAD_MS, createEchoblockRoom, guessEchoblock, joinEchoblock, leaveEchoblock,
  playCard, playQuestion, setEchoblockSettings, startEchoblock, tick, viewFor, backEchoblockToLobby
} from '../worker/src/echoblock-logic.js';
import { roundDurations } from '../games/echoblock/engine.js';

function setup(settings = {}) {
  const room = createEchoblockRoom('EB1234');
  joinEchoblock(room, 'h', 'Host');
  joinEchoblock(room, 'g', 'Guest');
  setEchoblockSettings(room, 'h', { rounds: 3, roundTimer: 15, cardPlays: 1, cardCost: 100, ...settings });
  const t0 = 1_000_000;
  assert.equal(startEchoblock(room, 'h', t0).ok, true);
  return { room, t0 };
}

test('only host configures/starts; need 2 players; room caps and reconnect', () => {
  const room = createEchoblockRoom('EB0001');
  joinEchoblock(room, 'h', 'Host');
  assert.equal(startEchoblock(room, 'h', 0).ok, false);
  joinEchoblock(room, 'g', 'Guest');
  assert.equal(setEchoblockSettings(room, 'g', {}).ok, false);
  assert.equal(startEchoblock(room, 'g', 0).ok, false);
  assert.equal(startEchoblock(room, 'h', 0).ok, true);
  assert.equal(joinEchoblock(room, 'x', 'Late').ok, false);
  assert.equal(joinEchoblock(room, 'g', 'Guest2').ok, true);
});

test('view never leaks the answer before reveal, and hides rivals picks', () => {
  const { room } = setup();
  const view = viewFor(room, 'h', 0);
  assert.equal('correctIndex' in view.round, false);
  assert.equal(JSON.stringify(view).includes('correctIndex'), false);
  assert.equal(view.round.options.length, room.settings.choices);
  assert.equal(JSON.stringify(viewFor(room, 'g', 0)).includes('"answer"'), true); // milik sendiri (null)
});

test('guesses are rejected until the target finished playing', () => {
  const { room, t0 } = setup();
  assert.equal(guessEchoblock(room, 'h', 0, t0 + 100).ok, false);
  assert.equal(playQuestion(room, 'h', t0 + 100).ok, false);
});

test('all lock in -> reveal with scores; timer expiry reveals too; then next round and podium', () => {
  const { room, t0 } = setup({ roundTimer: 15 });
  const d = roundDurations(room.round, room.settings);
  const open = t0 + LEAD_MS + d.countdownMs + d.sequenceMs + 500;
  const right = room.round.correctIndex;
  const wrong = (right + 1) % room.round.options.length;

  assert.equal(playCard(room, 'g', wrong, open).ok, true);
  assert.equal(playCard(room, 'g', wrong, open).ok, false); // batas 1x
  assert.equal(guessEchoblock(room, 'h', right, open).ok, true);
  assert.equal(room.phase, 'guess'); // g belum
  assert.equal(guessEchoblock(room, 'g', wrong, open + 1000).ok, true);
  assert.equal(room.phase, 'reveal');
  assert.equal(viewFor(room, 'g', open).round.correctIndex, right);
  const host = room.players.find((p) => p.id === 'h');
  assert.ok(host.score >= room.settings.basePot);
  assert.equal(host.zeroPlays, 1);
  assert.equal(room.players.find((p) => p.id === 'g').score, 0);

  // reveal -> ronde 2, nobody answers -> timer habis -> reveal
  assert.equal(tick(room, room.revealEndsAt), true);
  assert.equal(room.roundNo, 2);
  assert.equal(room.phase, 'guess');
  assert.equal(tick(room, room.deadline - 1), false);
  assert.equal(tick(room, room.deadline), true);
  assert.equal(room.phase, 'reveal');

  tick(room, room.revealEndsAt); // ronde 3
  tick(room, room.deadline);
  tick(room, room.revealEndsAt); // selesai
  assert.equal(room.status, 'over');
  assert.equal(backEchoblockToLobby(room, 'g').ok, false);
  assert.equal(backEchoblockToLobby(room, 'h').ok, true);
  assert.equal(room.status, 'lobby');
});

test('disconnected players do not block the round', () => {
  const { room, t0 } = setup();
  const d = roundDurations(room.round, room.settings);
  const open = t0 + LEAD_MS + d.countdownMs + d.sequenceMs + 500;
  guessEchoblock(room, 'h', room.round.correctIndex, open);
  leaveEchoblock(room, 'g', open + 10);
  assert.equal(room.phase, 'reveal');
});
