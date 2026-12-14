import {
  MAX_PLAYERS,
  applyAction,
  chooseBotAction,
  createGameState,
  skipTurn
} from '../../games/ular-tangga/engine.js';

export { MAX_PLAYERS };

export function createUlarTanggaRoom(code) {
  return {
    code: String(code || '').toUpperCase(),
    game: 'ular-tangga',
    status: 'lobby', // 'lobby' | 'playing'
    hostId: null,
    players: [],
    gameState: null,
    updatedAt: Date.now()
  };
}

export function joinUlarTangga(room, playerId, playerName) {
  const cleanName = String(playerName || '').trim().slice(0, 18) || 'Pemain';
  const existing = room.players.find((p) => p.id === playerId);

  if (existing) {
    existing.name = cleanName;
    existing.connected = true;
    room.updatedAt = Date.now();
    return { ok: true, room };
  }

  if (room.status !== 'lobby') {
    return { ok: false, error: 'Pertandingan sudah dimulai. Tunggu ronde berikutnya.' };
  }

  if (room.players.length >= MAX_PLAYERS) {
    return { ok: false, error: `Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).` };
  }

  room.players.push({ id: playerId, name: cleanName, isBot: false, connected: true });

  if (!room.hostId) {
    room.hostId = playerId;
  }
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function disconnectUlarTangga(room, playerId) {
  const target = room.players.find((p) => p.id === playerId);
  if (!target) return room;

  if (room.status === 'lobby') {
    room.players = room.players.filter((p) => p.id !== playerId);
    if (room.hostId === playerId) {
      const nextHuman = room.players.find((p) => !p.isBot);
      room.hostId = nextHuman ? nextHuman.id : null;
    }
  } else {
    target.connected = false;
  }
  room.updatedAt = Date.now();
  return room;
}

export function leaveUlarTangga(room, playerId) {
  if (room.status === 'lobby') {
    return disconnectUlarTangga(room, playerId);
  }
  const target = room.players.find((p) => p.id === playerId);
  if (target) target.connected = false;
  room.updatedAt = Date.now();
  return room;
}

export function addUlarTanggaBot(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat menambah Bot.' };
  }
  if (room.status !== 'lobby') {
    return { ok: false, error: 'Bot hanya bisa diatur di lobby.' };
  }
  if (room.players.length >= MAX_PLAYERS) {
    return { ok: false, error: `Slot pemain sudah penuh (maksimal ${MAX_PLAYERS}).` };
  }

  const n = room.players.filter((p) => p.isBot).length + 1;
  room.players.push({
    id: `bot-${Date.now().toString(36)}-${room.players.length}`,
    name: `Bot AI ${n}`,
    isBot: true,
    connected: true
  });
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function removeUlarTanggaBot(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat mengurangi Bot.' };
  }
  if (room.status !== 'lobby') {
    return { ok: false, error: 'Bot hanya bisa diatur di lobby.' };
  }
  const idx = [...room.players].reverse().findIndex((p) => p.isBot);
  if (idx === -1) {
    return { ok: false, error: 'Tidak ada Bot di room ini.' };
  }
  room.players.splice(room.players.length - 1 - idx, 1);
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function startUlarTanggaGame(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat memulai pertandingan.' };
  }
  if (room.players.length < 2) {
    return { ok: false, error: 'Butuh minimal 2 pemain (atau tambah Bot AI).' };
  }

  room.status = 'playing';
  room.gameState = createGameState({ players: room.players.length });
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function backUlarTanggaToLobby(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat kembali ke lobby.' };
  }
  room.status = 'lobby';
  room.gameState = null;
  room.players = room.players.filter((p) => p.isBot || p.connected);
  if (!room.players.some((p) => p.id === room.hostId)) {
    const nextHuman = room.players.find((p) => !p.isBot);
    room.hostId = nextHuman ? nextHuman.id : null;
  }
  room.updatedAt = Date.now();
  return { ok: true, room };
}

// Lewati giliran pemain manusia yang terputus agar permainan tidak macet.
export function advancePastDisconnected(room) {
  if (room.status !== 'playing' || !room.gameState) return room;
  for (let i = 0; i < room.gameState.playerCount; i++) {
    const s = room.gameState;
    const current = room.players[s.currentTurn];
    if (s.status !== 'playing' || !current || current.isBot || current.connected !== false) break;
    room.gameState = skipTurn(s);
  }
  room.updatedAt = Date.now();
  return room;
}

export function applyUlarTanggaAction(room, playerId, action, rng = Math.random) {
  if (room.status !== 'playing' || !room.gameState) {
    return { ok: false, error: 'Pertandingan belum dimulai.' };
  }
  const playerIndex = room.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) {
    return { ok: false, error: 'Kamu bukan peserta di room ini.' };
  }

  const res = applyAction(room.gameState, playerIndex, action, rng);
  if (!res.ok) {
    return { ok: false, error: res.error || 'Aksi tidak valid.' };
  }

  room.gameState = res.state;
  advancePastDisconnected(room);
  return { ok: true, room, actorIndex: playerIndex, events: res.events };
}

export function applyNextUlarTanggaBotAction(room, rng = Math.random) {
  if (room.status !== 'playing' || !room.gameState || room.gameState.status !== 'playing') {
    return null;
  }
  const turnIdx = room.gameState.currentTurn;
  const current = room.players[turnIdx];
  if (!current || !current.isBot) return null;

  const res = applyAction(room.gameState, turnIdx, chooseBotAction(room.gameState, turnIdx), rng);
  if (!res.ok) return null;

  room.gameState = res.state;
  advancePastDisconnected(room);
  return { room, actorIndex: turnIdx, events: res.events };
}
