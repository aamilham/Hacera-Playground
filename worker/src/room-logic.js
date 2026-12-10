import {
  createGameState,
  applyMove,
  chooseBotMove
} from '../../games/perang-titik/engine.js';

export const MAX_PLAYERS = 4;

export function createInitialRoom(code) {
  return {
    code: String(code || '').toUpperCase(),
    status: 'lobby', // 'lobby' | 'playing'
    hostId: null,
    players: [],
    gameState: null,
    updatedAt: Date.now()
  };
}

export function joinRoomPlayer(room, playerId, playerName) {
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
    return { ok: false, error: 'Room sudah penuh (maksimal 4 pemain).' };
  }

  const player = {
    id: playerId,
    name: cleanName,
    isBot: false,
    connected: true
  };
  room.players.push(player);

  if (!room.hostId) {
    room.hostId = playerId;
  }
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function disconnectRoomPlayer(room, playerId) {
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

export function leaveRoomPlayer(room, playerId) {
  if (room.status === 'lobby') {
    return disconnectRoomPlayer(room, playerId);
  }
  const target = room.players.find((p) => p.id === playerId);
  if (target) target.connected = false;
  room.updatedAt = Date.now();
  return room;
}

export function addBotToRoom(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat menambah Bot.' };
  }
  if (room.status !== 'lobby') {
    return { ok: false, error: 'Bot hanya bisa diatur di lobby.' };
  }
  if (room.players.length >= MAX_PLAYERS) {
    return { ok: false, error: 'Slot pemain sudah penuh (maksimal 4).' };
  }

  const botNum = room.players.filter((p) => p.isBot).length + 1;
  room.players.push({
    id: `bot-${Date.now().toString(36)}-${botNum}`,
    name: `Bot AI ${botNum}`,
    isBot: true,
    connected: true
  });
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function removeBotFromRoom(room, requesterId) {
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
  const actualIdx = room.players.length - 1 - idx;
  room.players.splice(actualIdx, 1);
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function startRoomGame(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat memulai pertandingan.' };
  }
  if (room.players.length < 2) {
    return { ok: false, error: 'Butuh minimal 2 pemain (atau tambah 1 Bot AI).' };
  }

  room.status = 'playing';
  room.gameState = createGameState(
    room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot
    })),
    { placement: true }
  );
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function backRoomToLobby(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat kembali ke lobby.' };
  }
  room.status = 'lobby';
  room.gameState = null;
  // Prune disconnected humans when returning to lobby
  room.players = room.players.filter((p) => p.isBot || p.connected);
  if (!room.players.some((p) => p.id === room.hostId)) {
    const nextHuman = room.players.find((p) => !p.isBot);
    room.hostId = nextHuman ? nextHuman.id : null;
  }
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function applyRoomPlayerMove(room, playerId, row, col) {
  if (room.status !== 'playing' || !room.gameState) {
    return { ok: false, error: 'Pertandingan belum dimulai.' };
  }
  const playerIndex = room.gameState.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) {
    return { ok: false, error: 'Kamu bukan peserta di room ini.' };
  }

  const res = applyMove(room.gameState, playerIndex, row, col);
  if (!res.ok) return res;

  room.gameState = res.state;
  room.updatedAt = Date.now();
  return { ok: true, room, actorIndex: playerIndex, waves: res.waves };
}

export function applyNextRoomBotMove(room) {
  if (room.status !== 'playing' || !room.gameState || room.gameState.status === 'finished') {
    return null;
  }
  const turnIdx = room.gameState.currentTurn;
  const current = room.gameState.players[turnIdx];
  if (!current || !current.isBot) return null;

  const move = chooseBotMove(room.gameState, turnIdx);
  if (!move) return null;

  const res = applyMove(room.gameState, turnIdx, move.row, move.col);
  if (!res.ok) return null;

  room.gameState = res.state;
  room.updatedAt = Date.now();
  return { room, actorIndex: turnIdx, waves: res.waves };
}
