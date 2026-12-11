// Logika room Tebak Gambar Kilat (murni, tanpa I/O). Semua fungsi menerima `now` (ms) agar mudah dites.
import { WORDS } from './gambar-words.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_ROUNDS = 10;
export const DRAW_SECONDS_OPTIONS = [30, 45, 60, 90, 120];
export const CHOOSE_MS = 15000;
export const REVEAL_MS = 5000;
const MAX_POINTS = 6000; // batas titik per giliran, melindungi ukuran state

export function createGambarRoom(code) {
  return {
    code: String(code || '').toUpperCase(),
    game: 'gambar',
    status: 'lobby', // lobby | choosing | drawing | reveal | over
    hostId: null,
    players: [],
    settings: { rounds: 3, drawSeconds: 60 },
    order: [],
    turnNo: 0,
    turnsTotal: 0,
    usedWords: [],
    turn: null,
    strokes: [],
    chat: [],
    phaseEndsAt: 0,
    updatedAt: Date.now()
  };
}

const isHost = (room, id) => room.hostId === id;
const connectedPlayers = (room) => room.players.filter((p) => p.connected);
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function reassignHost(room) {
  if (!room.players.some((p) => p.id === room.hostId && p.connected)) {
    room.hostId = room.players.find((p) => p.connected)?.id || room.players[0]?.id || null;
  }
}

export function joinGambar(room, playerId, playerName) {
  const name = String(playerName || '').trim().slice(0, 18) || 'Pemain';
  const existing = room.players.find((p) => p.id === playerId);
  if (existing) {
    existing.name = name;
    existing.connected = true;
    return { ok: true };
  }
  if (room.status !== 'lobby') return { ok: false, error: 'Permainan sudah berjalan. Tunggu game berikutnya.' };
  if (room.players.length >= MAX_PLAYERS) return { ok: false, error: `Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).` };
  room.players.push({ id: playerId, name, connected: true, score: 0 });
  if (!room.hostId) room.hostId = playerId;
  return { ok: true };
}

// Keluar / terputus. Di lobby pemain dihapus; saat main hanya ditandai offline.
export function leaveGambar(room, playerId, now) {
  const p = room.players.find((x) => x.id === playerId);
  if (!p) return;
  if (room.status === 'lobby') {
    room.players = room.players.filter((x) => x.id !== playerId);
  } else {
    p.connected = false;
    const live = room.status === 'choosing' || room.status === 'drawing';
    if (live && room.turn?.drawerId === playerId) endTurn(room, now);
    else if (live && connectedPlayers(room).length < MIN_PLAYERS) finish(room);
    else if (room.status === 'drawing' && connectedPlayers(room).every((x) => x.id === room.turn.drawerId || room.turn.guessed.includes(x.id))) endTurn(room, now);
  }
  reassignHost(room);
}

export function setSettings(room, requesterId, { rounds, drawSeconds }) {
  if (!isHost(room, requesterId)) return { ok: false, error: 'Hanya host yang dapat mengatur permainan.' };
  if (room.status !== 'lobby') return { ok: false, error: 'Pengaturan hanya bisa diubah di lobby.' };
  const r = Number(rounds);
  const d = Number(drawSeconds);
  if (!Number.isInteger(r) || r < 1 || r > MAX_ROUNDS) return { ok: false, error: `Jumlah ronde 1–${MAX_ROUNDS}.` };
  if (!DRAW_SECONDS_OPTIONS.includes(d)) return { ok: false, error: 'Durasi tidak valid.' };
  room.settings = { rounds: r, drawSeconds: d };
  return { ok: true };
}

export function startGambar(room, requesterId, now, rng = Math.random) {
  if (!isHost(room, requesterId)) return { ok: false, error: 'Hanya host yang dapat memulai permainan.' };
  if (room.status !== 'lobby') return { ok: false, error: 'Permainan sudah berjalan.' };
  if (room.players.length < MIN_PLAYERS) return { ok: false, error: `Butuh minimal ${MIN_PLAYERS} pemain.` };
  room.players.forEach((p) => { p.score = 0; });
  room.order = room.players.map((p) => p.id);
  room.turnNo = 0;
  room.turnsTotal = room.settings.rounds * room.order.length;
  room.usedWords = [];
  startTurn(room, now, rng);
  return { ok: true };
}

export function backToLobby(room, requesterId) {
  if (!isHost(room, requesterId)) return { ok: false, error: 'Hanya host yang dapat kembali ke lobby.' };
  room.status = 'lobby';
  room.turn = null;
  room.strokes = [];
  room.chat = [];
  room.players = room.players.filter((p) => p.connected);
  room.players.forEach((p) => { p.score = 0; });
  reassignHost(room);
  return { ok: true };
}

function finish(room) {
  room.status = 'over';
  room.turn = null;
  room.strokes = [];
}

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function startTurn(room, now, rng = Math.random) {
  while (room.turnNo < room.turnsTotal) {
    const drawerId = room.order[room.turnNo % room.order.length];
    room.turnNo += 1;
    const drawer = room.players.find((p) => p.id === drawerId);
    if (!drawer?.connected) continue; // lewati yang sudah keluar
    if (connectedPlayers(room).length < MIN_PLAYERS) break;
    const fresh = WORDS.filter((w) => !room.usedWords.includes(w));
    const pool = fresh.length >= 3 ? fresh : WORDS;
    room.status = 'choosing';
    room.turn = { drawerId, choices: shuffle(pool, rng).slice(0, 3), word: null, guessed: [], hintOrder: [], hints: 0, hintTimes: [] };
    room.strokes = [];
    room.chat = [];
    room.phaseEndsAt = now + CHOOSE_MS;
    return;
  }
  finish(room);
}

function beginDrawing(room, index, now, rng = Math.random) {
  const t = room.turn;
  t.word = t.choices[index] ?? t.choices[0];
  room.usedWords.push(t.word);
  const letters = [...t.word].map((c, i) => (c === ' ' || c === '-' ? -1 : i)).filter((i) => i >= 0);
  t.hintOrder = shuffle(letters, rng);
  const ms = room.settings.drawSeconds * 1000;
  // Buka 1 huruf di 50% waktu, dan 1 lagi di 75% bila katanya panjang.
  t.hintTimes = [now + ms * 0.5, ...(letters.length >= 5 ? [now + ms * 0.75] : [])];
  t.startedAt = now;
  room.status = 'drawing';
  room.phaseEndsAt = now + ms;
}

function endTurn(room, now) {
  room.status = 'reveal';
  room.phaseEndsAt = now + REVEAL_MS;
}

export function chooseWord(room, playerId, index, now, rng) {
  if (room.status !== 'choosing' || room.turn.drawerId !== playerId) return { ok: false, error: 'Bukan giliranmu memilih kata.' };
  beginDrawing(room, Number(index) || 0, now, rng);
  return { ok: true };
}

// Majukan fase jika waktunya habis. Mengembalikan true bila state berubah.
export function tick(room, now, rng = Math.random) {
  let changed = false;
  for (let i = 0; i < 5; i++) {
    if (room.status === 'choosing' && now >= room.phaseEndsAt) {
      beginDrawing(room, 0, room.phaseEndsAt, rng);
    } else if (room.status === 'drawing') {
      const nextHint = room.turn.hintTimes[room.turn.hints];
      if (now >= room.phaseEndsAt) endTurn(room, room.phaseEndsAt);
      else if (nextHint !== undefined && now >= nextHint) room.turn.hints += 1;
      else break;
    } else if (room.status === 'reveal' && now >= room.phaseEndsAt) {
      startTurn(room, room.phaseEndsAt, rng);
    } else break;
    changed = true;
  }
  return changed;
}

// Waktu (ms) kejadian berikutnya, untuk alarm. null = tidak perlu alarm.
export function nextDeadline(room) {
  if (room.status === 'drawing') {
    const hint = room.turn.hintTimes[room.turn.hints];
    return hint === undefined ? room.phaseEndsAt : Math.min(hint, room.phaseEndsAt);
  }
  return ['choosing', 'reveal'].includes(room.status) ? room.phaseEndsAt : null;
}

export function applyStroke(room, playerId, part) {
  if (room.status !== 'drawing' || room.turn.drawerId !== playerId) return { ok: false };
  const id = String(part?.id || '').slice(0, 16);
  const color = /^#[0-9a-f]{6}$/i.test(part?.color) ? part.color : '#000000';
  const size = Math.min(40, Math.max(1, Number(part?.size) || 6));
  const points = (Array.isArray(part?.points) ? part.points : []).slice(0, 80)
    .map((p) => [Math.round(Math.min(1, Math.max(0, Number(p?.[0]) || 0)) * 1000) / 1000,
      Math.round(Math.min(1, Math.max(0, Number(p?.[1]) || 0)) * 1000) / 1000]);
  if (!id || !points.length) return { ok: false };
  if (room.strokes.reduce((n, s) => n + s.points.length, 0) + points.length > MAX_POINTS) return { ok: false };
  let stroke = room.strokes.findLast((s) => s.id === id);
  if (stroke) stroke.points.push(...points);
  else room.strokes.push({ id, color, size, points });
  return { ok: true, part: { id, color: stroke?.color ?? color, size: stroke?.size ?? size, points, done: !!part.done }, done: !!part.done };
}

export function clearStrokes(room, playerId) {
  if (room.status !== 'drawing' || room.turn.drawerId !== playerId) return { ok: false };
  room.strokes = [];
  return { ok: true };
}

export function guess(room, playerId, text, now) {
  const clean = String(text || '').trim().slice(0, 40);
  const player = room.players.find((p) => p.id === playerId);
  const t = room.turn;
  if (!clean || !player || room.status !== 'drawing') return { ok: false };
  if (t.drawerId === playerId || t.guessed.includes(playerId)) return { ok: false };

  if (norm(clean) !== norm(t.word)) {
    room.chat.push({ name: player.name, text: clean });
    room.chat = room.chat.slice(-40);
    return { ok: true, correct: false };
  }

  const left = Math.max(0, room.phaseEndsAt - now) / (room.settings.drawSeconds * 1000);
  player.score += 100 + Math.round(200 * left);
  const drawer = room.players.find((p) => p.id === t.drawerId);
  if (drawer) drawer.score += 40;
  t.guessed.push(playerId);

  const waiting = connectedPlayers(room).filter((p) => p.id !== t.drawerId && !t.guessed.includes(p.id));
  if (waiting.length === 0) endTurn(room, now);
  return { ok: true, correct: true };
}

// State untuk satu pemain: kata rahasia & coretan tidak ikut terkirim ke penebak.
export function viewFor(room, playerId, now) {
  const { strokes, order, usedWords, turn, ...rest } = room;
  const view = { ...rest, serverNow: now, round: room.turnsTotal ? Math.ceil(room.turnNo / order.length) : 0, turn: null };
  if (!turn) return view;

  const knows = turn.drawerId === playerId || turn.guessed.includes(playerId) || room.status === 'reveal';
  const shown = new Set(turn.hintOrder.slice(0, turn.hints));
  view.turn = {
    drawerId: turn.drawerId,
    guessed: turn.guessed,
    choices: room.status === 'choosing' && turn.drawerId === playerId ? turn.choices : null,
    word: knows ? turn.word : null,
    mask: turn.word ? [...turn.word].map((c, i) => (c === ' ' || c === '-' || shown.has(i) ? c : '_')) : []
  };
  return view;
}
