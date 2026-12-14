// Logika room EchoBlock (murni, tanpa I/O). Server yang memegang kunci jawaban dan skor.
// Semua fungsi menerima `now` (ms) agar mudah dites.
import {
  DEFAULT_SETTINGS,
  generateRound,
  newPlayerRound,
  publicRound,
  requestCardPlay,
  requestQuestionPlay,
  roundDurations,
  sanitizeSettings,
  scoreRound,
  submitGuess
} from '../../games/echoblock/engine.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const LEAD_MS = 1500; // jeda sebelum hitung mundur, agar semua klien sempat menerima ronde
export const REVEAL_MS = 8000;
const SLACK_MS = 400; // toleransi selisih jam klien-server

export function createEchoblockRoom(code) {
  return {
    code: String(code || '').toUpperCase(),
    game: 'echoblock',
    status: 'lobby', // lobby | playing | over
    phase: null, // guess | reveal (saat status playing)
    hostId: null,
    players: [],
    settings: { ...DEFAULT_SETTINGS },
    roundNo: 0,
    round: null,
    pr: {}, // playerId -> status ronde (privat)
    results: {}, // playerId -> hasil ronde (hanya tampil saat reveal)
    startAt: 0,
    guessStartAt: 0,
    deadline: 0,
    revealEndsAt: 0,
    updatedAt: Date.now()
  };
}

const isHost = (room, id) => room.hostId === id;
const connected = (room) => room.players.filter((p) => p.connected);

function reassignHost(room) {
  if (!room.players.some((p) => p.id === room.hostId && p.connected)) {
    room.hostId = room.players.find((p) => p.connected)?.id || room.players[0]?.id || null;
  }
}

export function joinEchoblock(room, playerId, playerName) {
  const name = String(playerName || '').trim().slice(0, 18) || 'Pemain';
  const existing = room.players.find((p) => p.id === playerId);
  if (existing) {
    existing.name = name;
    existing.connected = true;
    return { ok: true };
  }
  if (room.status !== 'lobby') return { ok: false, error: 'Permainan sudah berjalan. Tunggu game berikutnya.' };
  if (room.players.length >= MAX_PLAYERS) return { ok: false, error: `Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).` };
  room.players.push({ id: playerId, name, connected: true, score: 0, streak: 0, zeroPlays: 0, guessMs: 0, guesses: 0 });
  if (!room.hostId) room.hostId = playerId;
  return { ok: true };
}

export function leaveEchoblock(room, playerId, now) {
  const p = room.players.find((x) => x.id === playerId);
  if (!p) return;
  if (room.status === 'lobby') {
    room.players = room.players.filter((x) => x.id !== playerId);
  } else {
    p.connected = false;
  }
  reassignHost(room);
  if (room.status === 'playing') {
    if (connected(room).length === 0) finish(room);
    else tick(room, now);
  }
}

export function setEchoblockSettings(room, requesterId, settings) {
  if (!isHost(room, requesterId)) return { ok: false, error: 'Hanya host yang dapat mengatur permainan.' };
  if (room.status !== 'lobby') return { ok: false, error: 'Pengaturan hanya bisa diubah di lobby.' };
  room.settings = sanitizeSettings(settings);
  return { ok: true };
}

function startRound(room, now, rng) {
  room.roundNo += 1;
  room.round = generateRound(room.settings, rng);
  room.pr = {};
  room.results = {};
  for (const p of room.players) room.pr[p.id] = newPlayerRound();
  const { countdownMs, sequenceMs } = roundDurations(room.round, room.settings);
  room.phase = 'guess';
  room.startAt = now + LEAD_MS;
  room.guessStartAt = room.startAt + countdownMs + sequenceMs;
  room.deadline = room.settings.roundTimer > 0 ? room.guessStartAt + room.settings.roundTimer * 1000 : 0;
  room.revealEndsAt = 0;
}

export function startEchoblock(room, requesterId, now, rng = Math.random) {
  if (!isHost(room, requesterId)) return { ok: false, error: 'Hanya host yang dapat memulai permainan.' };
  if (room.status !== 'lobby') return { ok: false, error: 'Permainan sudah berjalan.' };
  if (connected(room).length < MIN_PLAYERS) return { ok: false, error: `Butuh minimal ${MIN_PLAYERS} pemain.` };
  for (const p of room.players) Object.assign(p, { score: 0, streak: 0, zeroPlays: 0, guessMs: 0, guesses: 0 });
  room.status = 'playing';
  room.roundNo = 0;
  startRound(room, now, rng);
  return { ok: true };
}

export function backEchoblockToLobby(room, requesterId) {
  if (!isHost(room, requesterId)) return { ok: false, error: 'Hanya host yang dapat kembali ke lobby.' };
  room.status = 'lobby';
  room.phase = null;
  room.round = null;
  room.pr = {};
  room.results = {};
  room.players = room.players.filter((p) => p.connected);
  for (const p of room.players) Object.assign(p, { score: 0, streak: 0, zeroPlays: 0, guessMs: 0, guesses: 0 });
  reassignHost(room);
  return { ok: true };
}

function finish(room) {
  room.status = 'over';
  room.phase = null;
}

function reveal(room, now) {
  for (const p of room.players) {
    const pr = room.pr[p.id];
    if (!pr) continue;
    const res = scoreRound(room.settings, pr, p.streak, true);
    p.score += res.delta;
    p.streak = res.streak;
    if (res.zeroPlay) p.zeroPlays += 1;
    room.results[p.id] = { ...res, answer: pr.answer, correct: pr.correct, guessed: pr.done };
  }
  room.phase = 'reveal';
  room.revealEndsAt = now + REVEAL_MS;
}

const allDone = (room) => connected(room).every((p) => room.pr[p.id]?.done);
const canAct = (room, now) => room.status === 'playing' && room.phase === 'guess' && now >= room.guessStartAt - SLACK_MS;

// Dengarkan ulang pertanyaan. Balasan ok berarti klien boleh memutar suara.
export function playQuestion(room, playerId, now) {
  if (!canAct(room, now)) return { ok: false, error: 'Belum bisa memutar ulang sekarang.' };
  const pr = room.pr[playerId];
  if (!pr) return { ok: false, error: 'Kamu bukan peserta ronde ini.' };
  return requestQuestionPlay(room.settings, pr);
}

export function playCard(room, playerId, index, now) {
  if (!canAct(room, now)) return { ok: false, error: 'Belum bisa mendengar kartu sekarang.' };
  const pr = room.pr[playerId];
  if (!pr) return { ok: false, error: 'Kamu bukan peserta ronde ini.' };
  return requestCardPlay(room.settings, pr, Number(index), room.round.options.length);
}

export function guessEchoblock(room, playerId, index, now) {
  if (!canAct(room, now)) return { ok: false, error: 'Belum bisa menjawab sekarang.' };
  const pr = room.pr[playerId];
  const player = room.players.find((p) => p.id === playerId);
  if (!pr || !player) return { ok: false, error: 'Kamu bukan peserta ronde ini.' };
  const total = room.settings.roundTimer * 1000;
  const ratio = total > 0 && room.deadline ? Math.max(0, (room.deadline - now) / total) : 0;
  const res = submitGuess(room.settings, room.round, pr, Number(index), ratio);
  if (!res.ok) return res;
  if (pr.done) {
    player.guesses += 1;
    player.guessMs += Math.max(0, now - room.guessStartAt);
    if (allDone(room)) reveal(room, now);
  }
  return res;
}

// Majukan fase sesuai waktu. Mengembalikan true bila state berubah.
export function tick(room, now, rng = Math.random) {
  if (room.status !== 'playing') return false;
  if (room.phase === 'guess') {
    if (allDone(room) || (room.deadline && now >= room.deadline)) {
      reveal(room, now);
      return true;
    }
    return false;
  }
  if (room.phase === 'reveal' && now >= room.revealEndsAt) {
    if (room.roundNo >= room.settings.rounds || connected(room).length === 0) finish(room);
    else startRound(room, now, rng);
    return true;
  }
  return false;
}

export function nextDeadline(room) {
  if (room.status !== 'playing') return 0;
  return room.phase === 'guess' ? room.deadline : room.revealEndsAt;
}

// Tampilan aman per pemain: kunci jawaban baru ada saat reveal, jawaban lawan disembunyikan.
export function viewFor(room, playerId, now) {
  const revealed = room.phase === 'reveal';
  const view = {
    code: room.code,
    game: room.game,
    status: room.status,
    phase: room.phase,
    hostId: room.hostId,
    settings: room.settings,
    roundNo: room.roundNo,
    now,
    startAt: room.startAt,
    guessStartAt: room.guessStartAt,
    deadline: room.deadline,
    revealEndsAt: room.revealEndsAt,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      score: p.score,
      streak: p.streak,
      zeroPlays: p.zeroPlays,
      avgGuessMs: p.guesses ? Math.round(p.guessMs / p.guesses) : null,
      locked: Boolean(room.pr[p.id]?.done)
    })),
    round: room.round && room.status === 'playing' ? publicRound(room.round, revealed) : null,
    me: room.pr[playerId] || null,
    results: revealed || room.status === 'over' ? room.results : {}
  };
  return view;
}
