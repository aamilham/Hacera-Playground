import { DurableObject } from 'cloudflare:workers';
import {
  createInitialRoom,
  joinRoomPlayer,
  disconnectRoomPlayer,
  leaveRoomPlayer,
  addBotToRoom,
  removeBotFromRoom,
  startRoomGame,
  backRoomToLobby,
  applyRoomPlayerMove,
  applyNextRoomBotMove
} from './room-logic.js';
import {
  createGambarRoom,
  joinGambar,
  leaveGambar,
  setSettings,
  startGambar,
  backToLobby as gambarBackToLobby,
  chooseWord,
  applyStroke,
  clearStrokes,
  guess,
  tick as gambarTick,
  nextDeadline,
  viewFor
} from './gambar-logic.js';
import {
  createMancalaRoom,
  joinMancala,
  disconnectMancala,
  leaveMancala,
  addMancalaBot,
  removeMancalaBot,
  setMancalaSettings,
  startMancalaGame,
  backMancalaToLobby,
  applyMancalaMove,
  applyNextMancalaBotMove
} from './mancala-logic.js';
import {
  createUlarTanggaRoom,
  joinUlarTangga,
  disconnectUlarTangga,
  leaveUlarTangga,
  addUlarTanggaBot,
  removeUlarTanggaBot,
  startUlarTanggaGame,
  backUlarTanggaToLobby,
  applyUlarTanggaAction,
  applyNextUlarTanggaBotAction,
  advancePastDisconnected
} from './ular-tangga-logic.js';

import {
  createEchoblockRoom,
  joinEchoblock,
  leaveEchoblock,
  setEchoblockSettings,
  startEchoblock,
  backEchoblockToLobby,
  playQuestion as echoPlayQuestion,
  playCard as echoPlayCard,
  guessEchoblock,
  tick as echoTick,
  nextDeadline as echoNextDeadline,
  viewFor as echoViewFor
} from './echoblock-logic.js';
import {
  createGolfRoom,
  joinGolf,
  leaveGolf,
  actGolf,
  reactGolf,
  registerCourse,
  tick as golfTick,
  nextDeadline as golfNextDeadline,
  viewFor as golfViewFor
} from '../../games/golf/room.js';
import { COURSES } from '../../games/golf/worlds/all-courses.js';
import {
  createMahjongRoom,
  joinMahjong,
  leaveMahjong,
  actMahjong,
  reactMahjong,
  tick as mahjongTick,
  nextDeadline as mahjongNextDeadline,
  viewFor as mahjongViewFor
} from '../../games/mahjong/room.js';

COURSES.forEach(registerCourse);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(length = 6) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...extra
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json' })
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (url.pathname === '/api/health') {
      return jsonResponse({ ok: true, service: 'hacera-playground-rooms' });
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const roomCode = generateRoomCode(6);
      const id = env.GAME_ROOMS.idFromName(roomCode);
      const stub = env.GAME_ROOMS.get(id);
      const rawGame = url.searchParams.get('game');
      const game = rawGame === 'gambar' || rawGame === 'mancala' || rawGame === 'ular-tangga' || rawGame === 'echoblock' || rawGame === 'golf' || rawGame === 'mahjong' ? rawGame : '';
      await stub.fetch(`https://room.internal/init?code=${roomCode}&game=${game}`, { method: 'POST' });
      console.log(JSON.stringify({ event: 'room_created', roomCode }));
      return jsonResponse({ roomCode }, 201);
    }

    const wsMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,10})\/ws$/);
    if (wsMatch) {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return jsonResponse({ error: 'Expected Upgrade: websocket' }, 426);
      }
      const roomCode = wsMatch[1].toUpperCase();
      const id = env.GAME_ROOMS.idFromName(roomCode);
      const stub = env.GAME_ROOMS.get(id);
      return stub.fetch(request);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }
};

export class GameRoomDurableObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Balasan otomatis untuk mengukur jeda koneksi. Room yang tidur tidak dibangunkan.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          code TEXT NOT NULL,
          payload TEXT NOT NULL
        )
      `);
    });
  }

  loadRoom(fallbackCode = 'ROOM', game = '') {
    if (this.room) return this.room;
    const rows = this.ctx.storage.sql
      .exec('SELECT code, payload FROM room_state WHERE id = 1')
      .toArray();
    if (rows.length > 0) {
      this.room = JSON.parse(rows[0].payload);
      return this.room;
    }
    const fresh =
      game === 'gambar'
        ? createGambarRoom(fallbackCode)
        : game === 'mancala'
          ? createMancalaRoom(fallbackCode)
          : game === 'ular-tangga'
            ? createUlarTanggaRoom(fallbackCode)
            : game === 'echoblock'
              ? createEchoblockRoom(fallbackCode)
              : game === 'golf'
                ? createGolfRoom(fallbackCode)
                : game === 'mahjong'
                  ? createMahjongRoom(fallbackCode)
                  : createInitialRoom(fallbackCode);
    this.saveRoom(fresh);
    return fresh;
  }

  saveRoom(room) {
    this.room = room;
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (id, code, payload) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET code = excluded.code, payload = excluded.payload`,
      room.code,
      JSON.stringify(room)
    );
  }

  broadcast(message) {
    const raw = JSON.stringify(message);
    for (const client of this.ctx.getWebSockets()) {
      try {
        client.send(raw);
      } catch {
        // Ignore broken sockets; webSocketClose handles cleanup
      }
    }
  }

  sendTo(ws, message) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Ignore broken socket
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/init' && request.method === 'POST') {
      const code = (url.searchParams.get('code') || 'ROOM').toUpperCase();
      const room = this.loadRoom(code, url.searchParams.get('game') || '');
      if (room.code !== code) {
        room.code = code;
        this.saveRoom(room);
      }
      return jsonResponse({ ok: true, code: room.code });
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,10})\/ws$/);
    const roomCode = match ? match[1].toUpperCase() : 'ROOM';
    const playerId = (url.searchParams.get('playerId') || '').trim();
    const playerName = (url.searchParams.get('name') || 'Pemain').trim();

    if (!playerId) {
      return jsonResponse({ error: 'playerId wajib diisi.' }, 400);
    }

    const room = this.loadRoom(roomCode);
    const isGambar = room.game === 'gambar';
    const isMancala = room.game === 'mancala';
    const joined = isGambar
      ? joinGambar(room, playerId, playerName)
      : isMancala
        ? joinMancala(room, playerId, playerName)
        : room.game === 'ular-tangga'
          ? joinUlarTangga(room, playerId, playerName)
          : room.game === 'echoblock'
            ? joinEchoblock(room, playerId, playerName)
            : room.game === 'golf'
              ? joinGolf(room, playerId, playerName, Date.now())
              : room.game === 'mahjong'
                ? joinMahjong(room, playerId, playerName, Date.now())
                : joinRoomPlayer(room, playerId, playerName);
    if (!joined.ok) {
      return jsonResponse({ error: joined.error }, 409);
    }

    this.saveRoom(room);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // Attach playerId metadata via WebSocket Hibernation API
    this.ctx.acceptWebSocket(server, [playerId]);
    server.serializeAttachment({ playerId });
    console.log(JSON.stringify({ event: 'player_joined', roomCode: room.code, playerId, playerName, totalPlayers: room.players.length }));

    if (room.game === 'echoblock') {
      this.commitEchoblock(room);
    } else if (room.game === 'golf') {
      this.commitGolf(room);
    } else if (room.game === 'mahjong') {
      this.commitMahjong(room);
    } else if (isGambar) {
      this.commitGambar(room);
      this.sendTo(server, { type: 'strokes', strokes: room.strokes }); // setelah room_state agar tidak terhapus klien
    } else {
      this.broadcast({ type: 'room_state', room });
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, rawMessage) {
    let data;
    try {
      const text = typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage);
      data = JSON.parse(text);
    } catch {
      this.sendTo(ws, { type: 'error', message: 'Format pesan tidak valid.' });
      return;
    }

    const attachment = ws.deserializeAttachment() || {};
    const playerId = attachment.playerId;
    if (!playerId) {
      this.sendTo(ws, { type: 'error', message: 'Sesi pemain tidak dikenali.' });
      return;
    }

    const room = this.loadRoom();
    if (room.game === 'gambar') return this.gambarMessage(ws, room, playerId, data);
    if (room.game === 'mancala') return this.mancalaMessage(ws, room, playerId, data);
    if (room.game === 'ular-tangga') return this.ularTanggaMessage(ws, room, playerId, data);
    if (room.game === 'echoblock') return this.echoblockMessage(ws, room, playerId, data);
    if (room.game === 'golf') return this.golfMessage(ws, room, playerId, data);
    if (room.game === 'mahjong') return this.mahjongMessage(ws, room, playerId, data);

    switch (data.type) {
      case 'add_bot': {
        const res = addBotToRoom(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'remove_bot': {
        const res = removeBotFromRoom(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'start_game': {
        const res = startRoomGame(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        console.log(JSON.stringify({ event: 'game_started', roomCode: room.code, players: room.players.length }));
        this.broadcast({ type: 'room_state', room });
        await this.processBotTurns(room);
        break;
      }

      case 'restart_game': {
        const res = startRoomGame(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        await this.processBotTurns(room);
        break;
      }

      case 'back_to_lobby': {
        const res = backRoomToLobby(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'make_move': {
        const row = Number(data.row);
        const col = Number(data.col);
        const res = applyRoomPlayerMove(room, playerId, row, col);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        console.log(JSON.stringify({
          event: 'move_applied',
          roomCode: room.code,
          actorIndex: res.actorIndex,
          waves: res.waves.length,
          status: room.gameState.status,
          winner: room.gameState.winner
        }));
        this.broadcast({
          type: 'move_applied',
          room,
          actorIndex: res.actorIndex,
          waves: res.waves
        });
        await this.processBotTurns(room);
        break;
      }

      case 'leave': {
        leaveRoomPlayer(room, playerId);
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      default:
        this.sendTo(ws, { type: 'error', message: 'Aksi tidak dikenal.' });
    }
  }

  async processBotTurns(room) {
    let safety = 0;
    while (safety < 12) {
      safety += 1;
      const botRes = applyNextRoomBotMove(room);
      if (!botRes) break;

      await new Promise((r) => setTimeout(r, 450));
      this.saveRoom(room);
      this.broadcast({
        type: 'move_applied',
        room,
        actorIndex: botRes.actorIndex,
        waves: botRes.waves
      });
    }
  }

  // ---- Mancala ----
  async mancalaMessage(ws, room, playerId, data) {
    switch (data.type) {
      case 'add_bot': {
        const res = addMancalaBot(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'remove_bot': {
        const res = removeMancalaBot(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'set_settings': {
        const res = setMancalaSettings(room, playerId, data.settings);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'start_game':
      case 'restart_game': {
        const res = startMancalaGame(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        await this.processMancalaBotTurns(room);
        break;
      }

      case 'back_to_lobby': {
        const res = backMancalaToLobby(room, playerId);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      case 'make_move': {
        const res = applyMancalaMove(room, playerId, Number(data.pitIndex));
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({
          type: 'move_applied',
          room,
          actorIndex: res.actorIndex,
          sowPath: res.sowPath,
          sowSteps: res.sowSteps,
          extraTurn: res.extraTurn,
          captured: res.captured,
          goldenBonus: res.goldenBonus,
          lightningTriggered: res.lightningTriggered,
          lastIndex: res.lastIndex,
          swept: res.swept
        });
        await this.processMancalaBotTurns(room);
        break;
      }

      case 'leave': {
        leaveMancala(room, playerId);
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        break;
      }

      default:
        this.sendTo(ws, { type: 'error', message: 'Aksi tidak dikenal.' });
    }
  }

  async processMancalaBotTurns(room) {
    let safety = 0;
    while (safety < 20) {
      safety += 1;
      const botRes = applyNextMancalaBotMove(room);
      if (!botRes) break;

      await new Promise((r) => setTimeout(r, 550));
      this.saveRoom(room);
      this.broadcast({
        type: 'move_applied',
        room,
        actorIndex: botRes.actorIndex,
        sowPath: botRes.sowPath,
        sowSteps: botRes.sowSteps,
        extraTurn: botRes.extraTurn,
        captured: botRes.captured,
        goldenBonus: botRes.goldenBonus,
        lightningTriggered: botRes.lightningTriggered,
        lastIndex: botRes.lastIndex,
        swept: botRes.swept
      });
    }
  }

  // ---- Ular Tangga ----
  async ularTanggaMessage(ws, room, playerId, data) {
    const lobbyOp = (res) => {
      if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
      this.saveRoom(room);
      this.broadcast({ type: 'room_state', room });
    };

    switch (data.type) {
      case 'add_bot':
        return lobbyOp(addUlarTanggaBot(room, playerId));
      case 'remove_bot':
        return lobbyOp(removeUlarTanggaBot(room, playerId));
      case 'back_to_lobby':
        return lobbyOp(backUlarTanggaToLobby(room, playerId));

      case 'start_game':
      case 'restart_game': {
        const res = startUlarTanggaGame(room, playerId);
        lobbyOp(res);
        if (res.ok) await this.processUlarTanggaBotTurns(room);
        break;
      }

      case 'roll':
      case 'use_card': {
        const action = data.type === 'roll'
          ? { type: 'roll' }
          : { type: 'card', card: data.card, value: Number(data.value) };
        const res = applyUlarTanggaAction(room, playerId, action);
        if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
        this.saveRoom(room);
        this.broadcast({ type: 'move_applied', room, actorIndex: res.actorIndex, events: res.events });
        await this.processUlarTanggaBotTurns(room);
        break;
      }

      case 'leave': {
        leaveUlarTangga(room, playerId);
        advancePastDisconnected(room);
        this.saveRoom(room);
        this.broadcast({ type: 'room_state', room });
        await this.processUlarTanggaBotTurns(room);
        break;
      }

      default:
        this.sendTo(ws, { type: 'error', message: 'Aksi tidak dikenal.' });
    }
  }

  async processUlarTanggaBotTurns(room) {
    let safety = 0;
    while (safety < 60) {
      safety += 1;
      if (!room.gameState || room.status !== 'playing' || !room.players[room.gameState.currentTurn]?.isBot) break;
      await new Promise((r) => setTimeout(r, 700));
      const botRes = applyNextUlarTanggaBotAction(room);
      if (!botRes) break;
      this.saveRoom(room);
      this.broadcast({ type: 'move_applied', room, actorIndex: botRes.actorIndex, events: botRes.events });
    }
  }

  // ---- EchoBlock ----
  broadcastEchoblock(room) {
    const now = Date.now();
    for (const client of this.ctx.getWebSockets()) {
      const pid = client.deserializeAttachment()?.playerId;
      this.sendTo(client, { type: 'room_state', room: echoViewFor(room, pid, now) });
    }
  }

  commitEchoblock(room) {
    this.saveRoom(room);
    this.broadcastEchoblock(room);
    const at = echoNextDeadline(room);
    return at ? this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1)) : this.ctx.storage.deleteAlarm();
  }

  async echoblockMessage(ws, room, playerId, data) {
    const now = Date.now();
    const done = (res) => (res.ok ? this.commitEchoblock(room) : this.sendTo(ws, { type: 'error', message: res.error || 'Aksi ditolak.' }));
    // Pemutaran suara diizinkan server dulu agar batas putar tidak bisa dilewati klien.
    const play = (res, kind, index) => {
      if (!res.ok) return this.sendTo(ws, { type: 'error', message: res.error });
      this.sendTo(ws, { type: 'play_ok', kind, index });
      return this.commitEchoblock(room);
    };

    switch (data.type) {
      case 'set_settings': return done(setEchoblockSettings(room, playerId, data.settings));
      case 'start_game':
      case 'restart_game': return done(startEchoblock(room, playerId, now));
      case 'back_to_lobby': return done(backEchoblockToLobby(room, playerId));
      case 'play_question': return play(echoPlayQuestion(room, playerId, now), 'question');
      case 'play_card': return play(echoPlayCard(room, playerId, data.index, now), 'card', Number(data.index));
      case 'guess': return done(guessEchoblock(room, playerId, data.index, now));
      case 'leave': leaveEchoblock(room, playerId, now); return this.commitEchoblock(room);
      default:
        this.sendTo(ws, { type: 'error', message: 'Aksi tidak dikenal.' });
    }
  }

  // ---- Golf Rusuh ----
  // out: hasil simulasi satu ronde ({ type, replay }) atau kosong. Replay hanya dikirim, tidak disimpan.
  commitGolf(room, out) {
    this.saveRoom(room);
    const now = Date.now();
    for (const client of this.ctx.getWebSockets()) {
      const view = golfViewFor(room, client.deserializeAttachment()?.playerId, now);
      this.sendTo(client, out?.replay ? { ...out, room: view } : { type: 'room_state', room: view });
    }
    const at = golfNextDeadline(room);
    return at ? this.ctx.storage.setAlarm(Math.max(at, now + 1)) : this.ctx.storage.deleteAlarm();
  }

  // Pemain yang masih punya socket lain (tab lain, atau sudah tersambung lagi) tidak keluar.
  golfLeave(ws, room, playerId) {
    if (this.ctx.getWebSockets(playerId).some((s) => s !== ws)) return;
    return this.commitGolf(room, leaveGolf(room, playerId, Date.now()));
  }

  golfMessage(ws, room, playerId, data) {
    if (data?.type === 'leave') return this.golfLeave(ws, room, playerId);
    if (data?.type === 'react') { // hanya diteruskan, tidak disimpan
      const r = reactGolf(room, playerId, data, Date.now());
      return r && this.broadcast(r);
    }
    const res = actGolf(room, playerId, data, Date.now());
    return res.ok ? this.commitGolf(room, res.out) : this.sendTo(ws, { type: 'error', message: res.error });
  }

  // ---- Mahjong Kampung ----
  // only: hanya pemain ini yang dikirimi, supaya pemain lain tidak tahu siapa yang sedang ditanya.
  commitMahjong(room, only) {
    this.saveRoom(room);
    const now = Date.now();
    for (const client of only ? this.ctx.getWebSockets(only) : this.ctx.getWebSockets()) {
      this.sendTo(client, { type: 'room_state', room: mahjongViewFor(room, client.deserializeAttachment()?.playerId, now) });
    }
    const at = mahjongNextDeadline(room);
    return at ? this.ctx.storage.setAlarm(Math.max(at, now + 1)) : this.ctx.storage.deleteAlarm();
  }

  // Pemain yang masih punya socket lain (tab lain, atau sudah tersambung lagi) tidak keluar.
  mahjongLeave(ws, room, playerId, gone) {
    if (this.ctx.getWebSockets(playerId).some((s) => s !== ws)) return;
    leaveMahjong(room, playerId, Date.now(), gone);
    return this.commitMahjong(room);
  }

  mahjongMessage(ws, room, playerId, data) {
    if (data?.type === 'leave') return this.mahjongLeave(ws, room, playerId, true);
    if (data?.type === 'react') { // hanya diteruskan, tidak disimpan
      const r = reactMahjong(room, playerId, data, Date.now());
      return r && this.broadcast(r);
    }
    const res = actMahjong(room, playerId, data, Date.now());
    return res.ok ? this.commitMahjong(room, res.only && playerId) : this.sendTo(ws, { type: 'error', message: res.error });
  }

  // ---- Tebak Gambar Kilat ----
  broadcastGambar(room) {
    const now = Date.now();
    for (const client of this.ctx.getWebSockets()) {
      const pid = client.deserializeAttachment()?.playerId;
      this.sendTo(client, { type: 'room_state', room: viewFor(room, pid, now) });
    }
  }

  scheduleAlarm(room) {
    const at = nextDeadline(room);
    if (at) return this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1));
    return this.ctx.storage.deleteAlarm();
  }

  commitGambar(room) {
    this.saveRoom(room);
    this.broadcastGambar(room);
    return this.scheduleAlarm(room);
  }

  async gambarMessage(ws, room, playerId, data) {
    const now = Date.now();
    const done = (res) => (res.ok ? this.commitGambar(room) : this.sendTo(ws, { type: 'error', message: res.error || 'Aksi ditolak.' }));

    switch (data.type) {
      case 'set_settings': return done(setSettings(room, playerId, data));
      case 'start_game': return done(startGambar(room, playerId, now));
      case 'back_to_lobby': return done(gambarBackToLobby(room, playerId));
      case 'choose_word': return done(chooseWord(room, playerId, data.index, now));
      case 'guess': return done(guess(room, playerId, data.text, now));
      case 'leave': leaveGambar(room, playerId, now); return this.commitGambar(room);
      case 'clear': {
        if (!clearStrokes(room, playerId).ok) return;
        this.saveRoom(room);
        return this.broadcast({ type: 'clear' });
      }
      case 'stroke': {
        const res = applyStroke(room, playerId, data);
        if (!res.ok) return;
        if (res.done) this.saveRoom(room); // simpan hanya di akhir coretan, bukan tiap potongan
        const raw = JSON.stringify({ type: 'stroke', part: res.part });
        for (const client of this.ctx.getWebSockets()) {
          if (client !== ws) client.send(raw);
        }
        return;
      }
      default:
        this.sendTo(ws, { type: 'error', message: 'Aksi tidak dikenal.' });
    }
  }

  async alarm() {
    const room = this.loadRoom();
    if (room.game === 'echoblock') {
      echoTick(room, Date.now());
      return this.commitEchoblock(room);
    }
    if (room.game === 'golf') {
      // Tanpa socket (misalnya setelah deploy), room tidur dan tidak memasang alarm lagi.
      if (!this.ctx.getWebSockets().length) for (const p of [...room.players]) if (!p.bot) leaveGolf(room, p.id, Date.now());
      return this.commitGolf(room, golfTick(room, Date.now()));
    }
    if (room.game === 'mahjong') {
      // Tanpa socket (misalnya setelah deploy), room tidur dan tidak memasang alarm lagi.
      if (!this.ctx.getWebSockets().length) for (const p of [...room.players, ...room.waiting]) if (!p.bot) leaveMahjong(room, p.id, Date.now());
      mahjongTick(room, Date.now());
      return this.commitMahjong(room);
    }
    if (room.game !== 'gambar') return;
    if (gambarTick(room, Date.now())) {
      this.saveRoom(room);
      this.broadcastGambar(room);
    }
    await this.scheduleAlarm(room);
  }

  async webSocketClose(ws) {
    const attachment = ws.deserializeAttachment() || {};
    if (!attachment.playerId) return;

    const room = this.loadRoom();
    if (room.game === 'gambar') {
      // Abaikan socket lama jika pemain sudah reconnect lewat socket baru.
      if (this.ctx.getWebSockets(attachment.playerId).some((s) => s !== ws)) return;
      leaveGambar(room, attachment.playerId, Date.now());
      return this.commitGambar(room);
    }
    if (room.game === 'echoblock') {
      if (this.ctx.getWebSockets(attachment.playerId).some((s) => s !== ws)) return;
      leaveEchoblock(room, attachment.playerId, Date.now());
      return this.commitEchoblock(room);
    }
    if (room.game === 'golf') return this.golfLeave(ws, room, attachment.playerId);
    if (room.game === 'mahjong') return this.mahjongLeave(ws, room, attachment.playerId, false);
    if (room.game === 'mancala') {
      disconnectMancala(room, attachment.playerId);
      this.saveRoom(room);
      console.log(JSON.stringify({ event: 'player_disconnected', roomCode: room.code, playerId: attachment.playerId }));
      this.broadcast({ type: 'room_state', room });
      return;
    }
    if (room.game === 'ular-tangga') {
      disconnectUlarTangga(room, attachment.playerId);
      advancePastDisconnected(room);
      this.saveRoom(room);
      console.log(JSON.stringify({ event: 'player_disconnected', roomCode: room.code, playerId: attachment.playerId }));
      this.broadcast({ type: 'room_state', room });
      await this.processUlarTanggaBotTurns(room);
      return;
    }
    disconnectRoomPlayer(room, attachment.playerId);
    this.saveRoom(room);
    console.log(JSON.stringify({ event: 'player_disconnected', roomCode: room.code, playerId: attachment.playerId }));
    this.broadcast({ type: 'room_state', room });
  }
}
