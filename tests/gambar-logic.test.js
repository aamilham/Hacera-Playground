import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGambarRoom, joinGambar, leaveGambar, setSettings, startGambar, chooseWord, tick,
  nextDeadline, applyStroke, guess, viewFor, backToLobby, MAX_PLAYERS, REVEAL_MS
} from '../worker/src/gambar-logic.js';

function lobby(n = 3) {
  const room = createGambarRoom('abc123');
  for (let i = 1; i <= n; i++) joinGambar(room, `u${i}`, `P${i}`);
  return room;
}

test('join: host, reconnect, max 6, no join mid-game', () => {
  const room = lobby(MAX_PLAYERS);
  assert.equal(room.hostId, 'u1');
  assert.equal(joinGambar(room, 'x', 'X').ok, false);
  assert.equal(joinGambar(room, 'u2', 'Baru').ok, true);
  startGambar(room, 'u1', 0);
  const r2 = lobby(2);
  startGambar(r2, 'u1', 0);
  assert.equal(joinGambar(r2, 'late', 'L').ok, false);
});

test('settings: only host, validated', () => {
  const room = lobby(2);
  assert.equal(setSettings(room, 'u2', { rounds: 2, drawSeconds: 60 }).ok, false);
  assert.equal(setSettings(room, 'u1', { rounds: 0, drawSeconds: 60 }).ok, false);
  assert.equal(setSettings(room, 'u1', { rounds: 2, drawSeconds: 61 }).ok, false);
  assert.equal(setSettings(room, 'u1', { rounds: 2, drawSeconds: 30 }).ok, true);
  assert.deepEqual(room.settings, { rounds: 2, drawSeconds: 30 });
});

test('full flow: choose, guess, reveal, rounds*players turns, game over', () => {
  const room = lobby(2);
  setSettings(room, 'u1', { rounds: 1, drawSeconds: 30 });
  assert.equal(startGambar(room, 'u1', 0).ok, true);
  assert.equal(room.turnsTotal, 2);
  assert.equal(room.status, 'choosing');

  // hanya penggambar yang melihat pilihan; penebak tidak
  assert.equal(viewFor(room, 'u1', 0).turn.choices.length, 3);
  assert.equal(viewFor(room, 'u2', 0).turn.choices, null);
  assert.equal(chooseWord(room, 'u2', 0, 1000).ok, false);

  assert.equal(chooseWord(room, 'u1', 0, 1000).ok, true);
  const word = room.turn.word;
  assert.equal(room.status, 'drawing');
  // kata rahasia tidak bocor ke penebak
  assert.equal(viewFor(room, 'u2', 1000).turn.word, null);
  assert.equal(JSON.stringify(viewFor(room, 'u2', 1000)).includes(`"${word}"`), false);
  assert.equal(viewFor(room, 'u1', 1000).turn.word, word);

  assert.equal(guess(room, 'u1', word, 2000).ok, false); // penggambar tidak boleh
  assert.equal(guess(room, 'u2', 'salah', 2000).correct, false);
  assert.equal(room.chat.length, 1);
  assert.equal(guess(room, 'u2', `  ${word.toUpperCase()} `, 2000).correct, true);
  assert.ok(room.players[1].score >= 100);
  assert.equal(room.players[0].score, 40);
  assert.equal(room.status, 'reveal'); // semua sudah menebak -> langsung reveal
  assert.equal(viewFor(room, 'u2', 2000).turn.word, word);

  tick(room, room.phaseEndsAt); // reveal habis -> giliran u2
  assert.equal(room.status, 'choosing');
  assert.equal(room.turn.drawerId, 'u2');
  tick(room, room.phaseEndsAt); // auto pilih kata
  assert.equal(room.status, 'drawing');
  tick(room, room.phaseEndsAt); // waktu habis
  assert.equal(room.status, 'reveal');
  tick(room, room.phaseEndsAt);
  assert.equal(room.status, 'over');
  assert.equal(backToLobby(room, 'u1').ok, true);
  assert.equal(room.players[1].score, 0);
});

test('hints reveal over time and alarm deadlines advance', () => {
  const room = lobby(2);
  setSettings(room, 'u1', { rounds: 1, drawSeconds: 60 });
  startGambar(room, 'u1', 0);
  chooseWord(room, 'u1', 0, 0);
  const hidden = () => viewFor(room, 'u2', 0).turn.mask.filter((c) => c === '_').length;
  const before = hidden();
  assert.equal(nextDeadline(room), 30000);
  tick(room, 30000);
  assert.equal(room.turn.hints, 1);
  assert.equal(hidden(), before - 1);
  assert.ok(nextDeadline(room) > 30000);
});

test('stroke: only drawer, sanitized, capped', () => {
  const room = lobby(2);
  startGambar(room, 'u1', 0);
  chooseWord(room, 'u1', 0, 0);
  assert.equal(applyStroke(room, 'u2', { id: 's1', points: [[0, 0]] }).ok, false);
  const r = applyStroke(room, 'u1', { id: 's1', color: 'javascript:x', size: 999, points: [[2, -1], [0.12345, 0.5]] });
  assert.equal(r.ok, true);
  assert.deepEqual(room.strokes[0].points, [[1, 0], [0.123, 0.5]]);
  assert.equal(room.strokes[0].color, '#000000');
  assert.equal(room.strokes[0].size, 40);
  applyStroke(room, 'u1', { id: 's1', points: [[0.5, 0.5]], done: true });
  assert.equal(room.strokes.length, 1);
  assert.equal(room.strokes[0].points.length, 3);
});

test('drawer leaving ends the turn; too few players ends the game', () => {
  const room = lobby(3);
  startGambar(room, 'u1', 0);
  chooseWord(room, 'u1', 0, 0);
  leaveGambar(room, 'u1', 5000);
  assert.equal(room.status, 'reveal');
  tick(room, room.phaseEndsAt); // lewati giliran drawer offline, lanjut u2
  assert.equal(room.turn.drawerId, 'u2');
  leaveGambar(room, 'u3', 6000);
  assert.equal(room.status, 'over');
  assert.equal(room.hostId, 'u2');
  assert.ok(REVEAL_MS > 0);
});
