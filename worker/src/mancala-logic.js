import {
  applyMove,
  chooseBotMove,
  createGameState,
  normalizeSettings
} from '../../games/mancala/engine.js';

export const MAX_PLAYERS = 2;

export function createMancalaRoom(code) {
  return {
    code: String(code || '').toUpperCase(),
    game: 'mancala',
    status: 'lobby', // 'lobby' | 'playing'
    hostId: null,
    players: [],
    settings: normalizeSettings(),
    gameState: null,
    updatedAt: Date.now()
  };
}

export function joinMancala(room, playerId, playerName) {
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
    return { ok: false, error: 'Room sudah penuh (maksimal 2 pemain).' };
  }

  room.players.push({
    id: playerId,
    name: cleanName,
    isBot: false,
    connected: true
  });

  if (!room.hostId) {
    room.hostId = playerId;
  }
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function disconnectMancala(room, playerId) {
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

export function leaveMancala(room, playerId) {
  if (room.status === 'lobby') {
    return disconnectMancala(room, playerId);
  }
  const target = room.players.find((p) => p.id === playerId);
  if (target) target.connected = false;
  room.updatedAt = Date.now();
  return room;
}

export function addMancalaBot(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat menambah Bot.' };
  }
  if (room.status !== 'lobby') {
    return { ok: false, error: 'Bot hanya bisa diatur di lobby.' };
  }
  if (room.players.length >= MAX_PLAYERS) {
    return { ok: false, error: 'Slot pemain sudah penuh (maksimal 2).' };
  }

  room.players.push({
    id: `bot-${Date.now().toString(36)}`,
    name: 'Bot AI',
    isBot: true,
    connected: true
  });
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function removeMancalaBot(room, requesterId) {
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

export function setMancalaSettings(room, requesterId, rawSettings) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat mengubah pengaturan.' };
  }
  if (room.status !== 'lobby') {
    return { ok: false, error: 'Pengaturan hanya bisa diubah di lobby.' };
  }
  room.settings = normalizeSettings(rawSettings);
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function startMancalaGame(room, requesterId) {
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Hanya host yang dapat memulai pertandingan.' };
  }
  if (room.players.length < 2) {
    return { ok: false, error: 'Butuh 2 pemain (atau tambah 1 Bot AI).' };
  }

  room.status = 'playing';
  room.gameState = createGameState(room.settings);
  room.updatedAt = Date.now();
  return { ok: true, room };
}

export function backMancalaToLobby(room, requesterId) {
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

export function applyMancalaMove(room, playerId, pitIndex) {
  if (room.status !== 'playing' || !room.gameState) {
    return { ok: false, error: 'Pertandingan belum dimulai.' };
  }
  const playerIndex = room.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) {
    return { ok: false, error: 'Kamu bukan peserta di room ini.' };
  }

  const res = applyMove(room.gameState, playerIndex, pitIndex);
  if (!res.ok) {
    return { ok: false, error: 'Langkah tidak valid.' };
  }

  room.gameState = res.state;
  room.updatedAt = Date.now();
  return {
    ok: true,
    room,
    actorIndex: playerIndex,
    sowPath: res.sowPath,
    sowSteps: res.sowSteps,
    extraTurn: res.extraTurn,
    captured: res.captured,
    goldenBonus: res.goldenBonus,
    lightningTriggered: res.lightningTriggered,
    lastIndex: res.lastIndex,
    swept: res.swept
  };
}

export function applyNextMancalaBotMove(room) {
  if (room.status !== 'playing' || !room.gameState || room.gameState.status === 'finished') {
    return null;
  }
  const turnIdx = room.gameState.currentTurn;
  const current = room.players[turnIdx];
  if (!current || !current.isBot) return null;

  const pitIndex = chooseBotMove(room.gameState, turnIdx);
  if (pitIndex === null) return null;

  const res = applyMove(room.gameState, turnIdx, pitIndex);
  if (!res.ok) return null;

  room.gameState = res.state;
  room.updatedAt = Date.now();
  return {
    room,
    actorIndex: turnIdx,
    sowPath: res.sowPath,
    sowSteps: res.sowSteps,
    extraTurn: res.extraTurn,
    captured: res.captured,
    goldenBonus: res.goldenBonus,
    lightningTriggered: res.lightningTriggered,
    lastIndex: res.lastIndex,
    swept: res.swept
  };
}
