import { bindMuteButton, playCapture, playClick, playExplode, playJoin, playPlace, playWin } from '/shared/audio.js';
import { getOrCreatePlayerId, getSavedNickname, getWorkerBaseUrl, setSavedNickname } from '/shared/config.js';
import { checkServerHealth, createOnlineRoom, RoomSocketClient } from '/shared/network.js';
import {
  BOARD_SIZE,
  CARD_INFO,
  LADDERS,
  MAX_PLAYERS,
  SNAKES,
  STARS,
  applyAction,
  canUseCard,
  chooseBotAction,
  createGameState
} from './engine.js';

const PLAYER_COLORS = ['#FF7A70', '#5AA9FF', '#46C97D', '#F5B52E'];
const TOKEN_OFFSETS = [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]];
const SNAKE_COLORS = ['#E5484D', '#8B5CF6', '#F97316', '#0EA5E9', '#EC4899', '#14B8A6', '#84CC16', '#D946EF'];

const STEP_MS = 230; // satu langkah pion
const SLIDE_MS = 850; // meluncur di ular / tangga
const BOT_THINK_MS = 1000;
const DIE_ROLL_MS = 750;

const $ = (id) => document.getElementById(id);
const els = Object.fromEntries(
  [
    'modeBadge', 'modeBotBtn', 'modeLocalBtn', 'modeOnlineBtn', 'countSwitch', 'playersStrip', 'turnStatus', 'board',
    'boardArt', 'tokens', 'floatNote', 'die', 'rollBtn', 'cardsBox', 'cardsOwner', 'cardsHand', 'diceChooser',
    'diceChooserBtns', 'eventFeed', 'resultBar', 'resultText', 'playAgainBtn', 'restartBtn', 'rulesBtn', 'rulesModal',
    'closeRulesBtn', 'soundToggle', 'gameSection', 'onlinePanel', 'onlineJoinView', 'onlineLobbyView', 'serverHealthPill',
    'onlineNameInput', 'roomCodeInput', 'joinRoomBtn', 'createRoomBtn', 'onlineJoinError', 'lobbyRoomCode',
    'copyRoomLinkBtn', 'leaveRoomBtn', 'lobbyPlayersList', 'hostControlsBox', 'addOnlineBotBtn', 'removeOnlineBotBtn',
    'onlineLobbyError', 'startOnlineBtn', 'waitingHostNote', 'onlineMatchBar', 'backToLobbyBtn', 'leaveMatchRoomBtn'
  ].map((id) => [id, $(id)])
);

let mode = 'bot'; // 'bot' | 'local' | 'online'
let offlineCount = 2;
let state = createGameState({ players: offlineCount });
let view = null; // posisi visual selama animasi
let isAnimating = false;
let choosingDice = false;
let runToken = 0;
let tokenEls = [];
let cellEls = [];

const playerId = getOrCreatePlayerId();
const workerUrl = getWorkerBaseUrl();
let socketClient = null;
let room = null;
let onlineAnimQueue = Promise.resolve();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------- Geometri papan ----------
function squareXY(n) {
  const row = Math.floor((n - 1) / 10);
  const inRow = (n - 1) % 10;
  const col = row % 2 === 0 ? inRow : 9 - inRow;
  return { x: col * 10 + 5, y: (9 - row) * 10 + 5 };
}

function tokenXY(player, square) {
  const [dx, dy] = TOKEN_OFFSETS[player];
  if (square === 0) return { x: 7 + player * 8, y: 106 };
  const { x, y } = squareXY(square);
  return { x: x + dx, y: y + dy };
}

function buildBoard() {
  cellEls = [];
  els.board.innerHTML = '';
  for (let r = 9; r >= 0; r--) {
    for (let c = 0; c < 10; c++) {
      const n = r % 2 === 0 ? r * 10 + c + 1 : r * 10 + (9 - c) + 1;
      const cell = document.createElement('div');
      cell.className = 'cell';
      if ((r + c) % 2 === 1) cell.classList.add('alt');
      if (STARS.includes(n)) cell.classList.add('star');
      if (n === BOARD_SIZE) cell.classList.add('goal');
      cell.textContent = String(n);
      cellEls[n] = cell;
      els.board.appendChild(cell);
    }
  }
  buildArt();
}

function buildArt() {
  const parts = [];
  for (const [a, b] of Object.entries(LADDERS)) {
    const A = squareXY(Number(a));
    const B = squareXY(b);
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    const ux = (B.x - A.x) / len;
    const uy = (B.y - A.y) / len;
    const px = -uy * 1.4;
    const py = ux * 1.4;
    parts.push(`<g stroke="#A9713A" stroke-linecap="round" fill="none" opacity="0.95">`);
    parts.push(`<line x1="${A.x + px}" y1="${A.y + py}" x2="${B.x + px}" y2="${B.y + py}" stroke-width="1"/>`);
    parts.push(`<line x1="${A.x - px}" y1="${A.y - py}" x2="${B.x - px}" y2="${B.y - py}" stroke-width="1"/>`);
    for (let d = 3; d < len - 1.5; d += 3.6) {
      const cx = A.x + ux * d;
      const cy = A.y + uy * d;
      parts.push(`<line x1="${cx + px}" y1="${cy + py}" x2="${cx - px}" y2="${cy - py}" stroke-width="0.8"/>`);
    }
    parts.push('</g>');
  }
  Object.entries(SNAKES).forEach(([a, b], i) => {
    const H = squareXY(Number(a));
    const T = squareXY(b);
    const len = Math.hypot(T.x - H.x, T.y - H.y);
    const ux = (T.x - H.x) / len;
    const uy = (T.y - H.y) / len;
    const color = SNAKE_COLORS[i % SNAKE_COLORS.length];
    const waves = Math.max(2, Math.round(len / 14));
    const pts = [];
    for (let k = 0; k <= 28; k++) {
      const t = k / 28;
      const off = Math.sin(t * Math.PI * waves) * 2.4 * (1 - t * 0.5);
      pts.push(`${(H.x + (T.x - H.x) * t - uy * off).toFixed(2)},${(H.y + (T.y - H.y) * t + ux * off).toFixed(2)}`);
    }
    parts.push(
      `<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>`,
      `<circle cx="${H.x}" cy="${H.y}" r="2.1" fill="${color}"/>`,
      `<circle cx="${H.x - 0.7}" cy="${H.y - 0.5}" r="0.45" fill="#fff"/><circle cx="${H.x + 0.7}" cy="${H.y - 0.5}" r="0.45" fill="#fff"/>`
    );
  });
  els.boardArt.innerHTML = parts.join('');
}

// ---------- Render ----------
function snapshotView(s) {
  view = {
    positions: s.positions.slice(),
    shields: s.shields.slice(),
    traps: s.traps.map((t) => ({ ...t }))
  };
}

function ensureTokens() {
  if (tokenEls.length === state.playerCount) return;
  els.tokens.innerHTML = '';
  tokenEls = [];
  for (let p = 0; p < state.playerCount; p++) {
    const el = document.createElement('div');
    el.className = 'token';
    el.style.setProperty('--pc', PLAYER_COLORS[p]);
    el.textContent = String(p + 1);
    els.tokens.appendChild(el);
    tokenEls.push(el);
  }
}

function renderTokens() {
  ensureTokens();
  tokenEls.forEach((el, p) => {
    const { x, y } = tokenXY(p, view.positions[p]);
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    el.classList.toggle('shielded', view.shields[p]);
    el.classList.toggle('turn', state.status === 'playing' && state.currentTurn === p);
  });
  cellEls.forEach((cell) => cell?.classList.remove('trap'));
  view.traps.forEach((t) => cellEls[t.square]?.classList.add('trap'));
}

function getMyOnlineIndex() {
  if (mode !== 'online' || !room) return -1;
  return room.players.findIndex((p) => p.id === playerId);
}

function getPlayerLabel(i) {
  if (mode === 'online' && room?.players[i]) {
    const p = room.players[i];
    return p.id === playerId ? `${p.name} (Kamu)` : p.name;
  }
  if (mode === 'bot') return i === 0 ? 'Pemain 1' : `Bot ${i}`;
  return `Pemain ${i + 1}`;
}

function viewerIndex() {
  if (mode === 'online') return getMyOnlineIndex();
  return mode === 'bot' ? 0 : state.currentTurn;
}

function canAct() {
  return !isAnimating && state.status === 'playing' && state.currentTurn === viewerIndex();
}

function renderPlayers() {
  els.playersStrip.innerHTML = state.positions
    .map((pos, p) => {
      const cards = state.cards[p].length;
      const meta = `${pos === 0 ? 'Start' : `Petak ${pos}`} · 🃏${cards}${state.shields[p] ? ' · 🛡️' : ''}`;
      const active = state.status === 'playing' && state.currentTurn === p ? ' active' : '';
      return `<div class="player-chip${active}" style="--pc:${PLAYER_COLORS[p]}">
        <span class="chip-dot"></span>
        <span class="chip-info"><span class="chip-name">${escapeHtml(getPlayerLabel(p))}</span><span class="chip-meta">${meta}</span></span>
      </div>`;
    })
    .join('');
}

function renderCards() {
  const viewer = viewerIndex();
  const hand = viewer >= 0 ? state.cards[viewer] || [] : [];
  els.cardsOwner.textContent = viewer >= 0 ? `Kartu ${getPlayerLabel(viewer)}` : 'Kartu';
  els.cardsHand.innerHTML = '';
  if (hand.length === 0) {
    els.cardsHand.innerHTML = '<div class="card-empty">Belum ada kartu — mendaratlah di petak ⭐</div>';
  }
  const acting = canAct();
  hand.forEach((card) => {
    const info = CARD_INFO[card];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-btn';
    btn.dataset.card = card;
    btn.title = info.desc;
    btn.disabled = !(acting && canUseCard(state, viewer, card));
    btn.innerHTML = `<span class="card-icon">${info.icon}</span><span class="card-text"><strong>${info.name}</strong><span>${info.desc}</span></span>`;
    els.cardsHand.appendChild(btn);
  });
  els.diceChooser.classList.toggle('hidden', !(choosingDice && acting));
}

function renderControls() {
  els.rollBtn.disabled = !canAct();
}

function showFinishedOrTurn() {
  if (state.status === 'finished') {
    els.turnStatus.textContent = 'Permainan Selesai';
    els.resultBar.classList.remove('hidden');
    els.playAgainBtn.classList.toggle('hidden', mode === 'online' && room?.hostId !== playerId);
    els.resultText.textContent = `🏆 ${getPlayerLabel(state.winner)} menang!`;
    return;
  }
  els.resultBar.classList.add('hidden');
  const name = getPlayerLabel(state.currentTurn);
  if (mode === 'bot' && state.currentTurn !== 0) els.turnStatus.textContent = `🤖 ${name} sedang berpikir...`;
  else if (mode === 'online' && state.currentTurn !== getMyOnlineIndex()) els.turnStatus.textContent = `Menunggu ${name}...`;
  else els.turnStatus.textContent = `Giliran ${name}`;
}

function syncViewVisibility() {
  const inOnlineLobby = mode === 'online' && (!room || room.status !== 'playing');
  els.onlinePanel.classList.toggle('hidden', !inOnlineLobby);
  els.gameSection.classList.toggle('hidden', inOnlineLobby);
  els.restartBtn.classList.toggle('hidden', mode === 'online' && room?.status !== 'playing');
  els.countSwitch.classList.toggle('hidden', mode === 'online');
  const isOnlineMatch = mode === 'online' && room?.status === 'playing';
  els.onlineMatchBar.classList.toggle('hidden', !isOnlineMatch);
  els.backToLobbyBtn.classList.toggle('hidden', !isOnlineMatch || room?.hostId !== playerId);
}

function syncHud() {
  syncViewVisibility();
  if (mode === 'online' && room) {
    els.modeBadge.textContent = `Online • ${room.code}`;
    els.modeBadge.className = 'pill pill-green';
  } else {
    els.modeBadge.textContent = mode === 'bot' ? 'Lawan Bot' : 'Pemain Lokal';
    els.modeBadge.className = 'pill pill-sky';
  }
  els.modeBotBtn.classList.toggle('active', mode === 'bot');
  els.modeLocalBtn.classList.toggle('active', mode === 'local');
  els.modeOnlineBtn.classList.toggle('active', mode === 'online');
  els.countSwitch.querySelectorAll('[data-count]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.count) === offlineCount);
  });
  renderPlayers();
  showFinishedOrTurn();
  renderCards();
  renderControls();
}

function renderAll() {
  snapshotView(state);
  renderTokens();
  syncHud();
}

// ---------- Animasi ----------
function setFeed(text) {
  els.eventFeed.textContent = text;
}

async function note(text, ms = 900) {
  els.floatNote.textContent = text;
  els.floatNote.classList.remove('hidden');
  // restart animasi masuk
  els.floatNote.style.animation = 'none';
  void els.floatNote.offsetWidth;
  els.floatNote.style.animation = '';
  await wait(ms);
  els.floatNote.classList.add('hidden');
}

async function rollDie(value) {
  els.die.classList.add('rolling');
  const end = Date.now() + DIE_ROLL_MS;
  playClick();
  while (Date.now() < end) {
    els.die.textContent = String(1 + Math.floor(Math.random() * 6));
    await wait(80);
  }
  els.die.classList.remove('rolling');
  els.die.textContent = String(value);
}

async function hop(p, square) {
  view.positions[p] = square;
  const el = tokenEls[p];
  el.classList.remove('hop');
  void el.offsetWidth;
  el.classList.add('hop');
  renderTokens();
  playPlace();
  await wait(STEP_MS);
}

async function slide(p, square) {
  const el = tokenEls[p];
  el.classList.add('slide');
  view.positions[p] = square;
  renderTokens();
  await wait(SLIDE_MS);
  el.classList.remove('slide');
}

async function playEvent(ev) {
  const who = typeof ev.player === 'number' ? getPlayerLabel(ev.player) : '';
  switch (ev.type) {
    case 'card_use': {
      const info = CARD_INFO[ev.card];
      setFeed(`${who} memakai ${info.icon} ${info.name}`);
      await note(`${info.icon} ${info.name}`, 700);
      break;
    }
    case 'roll':
      await rollDie(ev.value);
      setFeed(`${who} ${ev.viaCard ? 'memilih' : 'melempar'} angka ${ev.value}`);
      await wait(250);
      break;
    case 'move':
      for (const sq of ev.path) await hop(ev.player, sq);
      break;
    case 'ladder':
      setFeed(`${who} naik tangga! 🪜`);
      await wait(250);
      playCapture();
      await slide(ev.player, ev.to);
      break;
    case 'snake':
      setFeed(`${who} digigit ular! 🐍`);
      await wait(250);
      playExplode();
      await slide(ev.player, ev.to);
      break;
    case 'trap_hit':
      setFeed(`${who} terkena jebakan! 🕳️`);
      view.traps = view.traps.filter((t) => t.square !== ev.from);
      await wait(250);
      playExplode();
      await slide(ev.player, ev.to);
      break;
    case 'shield_block':
      view.shields[ev.player] = false;
      view.traps = view.traps.filter((t) => t.square !== ev.square);
      renderTokens();
      setFeed(`${who} selamat berkat perisai! 🛡️`);
      playCapture();
      await note('🛡️ Terlindungi!', 900);
      break;
    case 'card_gain':
      setFeed(`${who} mendapat kartu ${CARD_INFO[ev.card].name}!`);
      playCapture();
      await note(`⭐ +${CARD_INFO[ev.card].icon} ${CARD_INFO[ev.card].name}`, 1000);
      break;
    case 'card_full':
      setFeed(`${who} mendarat di ⭐ tapi kartunya sudah penuh.`);
      await wait(500);
      break;
    case 'shield_on':
      view.shields[ev.player] = true;
      renderTokens();
      await wait(500);
      break;
    case 'swap':
      setFeed(`${who} bertukar posisi dengan ${getPlayerLabel(ev.with)}! 🔄`);
      tokenEls[ev.player].classList.add('slide');
      tokenEls[ev.with].classList.add('slide');
      view.positions[ev.with] = ev.from;
      view.positions[ev.player] = ev.to;
      renderTokens();
      await wait(SLIDE_MS);
      tokenEls[ev.player].classList.remove('slide');
      tokenEls[ev.with].classList.remove('slide');
      break;
    case 'trap_set':
      view.traps.push({ square: ev.square, owner: ev.player });
      renderTokens();
      setFeed(`${who} memasang jebakan di petak ${ev.square}! 🕳️`);
      playPlace();
      await wait(600);
      break;
    case 'extra_turn':
      setFeed(`${who} dapat 6 — giliran tambahan! 🎉`);
      await note('🎉 Giliran tambahan!', 900);
      break;
    case 'win':
      playWin();
      await wait(400);
      break;
  }
}

async function animateEvents(events, nextState, token) {
  isAnimating = true;
  snapshotView(state);
  syncHud();
  for (const ev of events) {
    if (token !== runToken) return;
    await playEvent(ev);
  }
  if (token !== runToken) return;
  state = nextState;
  isAnimating = false;
  choosingDice = false;
  snapshotView(state);
  renderTokens();
  syncHud();
}

// ---------- Aksi (offline) ----------
async function doOfflineAction(action) {
  if (isAnimating) return;
  const res = applyAction(state, state.currentTurn, action);
  if (!res.ok) {
    setFeed(res.error);
    return;
  }
  const token = runToken;
  await animateEvents(res.events, res.state, token);
  if (token !== runToken) return;
  scheduleBotIfNeeded(token);
}

async function scheduleBotIfNeeded(token) {
  if (mode !== 'bot' || state.status !== 'playing' || state.currentTurn === 0) return;
  await wait(BOT_THINK_MS);
  if (token !== runToken || mode !== 'bot' || state.status !== 'playing' || state.currentTurn === 0) return;
  doOfflineAction(chooseBotAction(state, state.currentTurn));
}

function perform(action) {
  if (!canAct()) return;
  choosingDice = false;
  if (mode !== 'online') {
    doOfflineAction(action);
    return;
  }
  if (!socketClient) return;
  isAnimating = true;
  syncHud();
  const sent =
    action.type === 'roll'
      ? socketClient.send('roll')
      : socketClient.send('use_card', { card: action.card, value: action.value });
  if (!sent) {
    isAnimating = false;
    setFeed('Koneksi terputus, mencoba menyambung ulang...');
    syncHud();
  }
}

function resetOfflineGame(nextMode) {
  disconnectOnlineSocket();
  runToken += 1;
  mode = nextMode;
  isAnimating = false;
  choosingDice = false;
  state = createGameState({ players: offlineCount });
  els.die.textContent = '🎲';
  setFeed('Lempar dadu untuk memulai! Mendarat di ⭐ untuk mendapat kartu power-up.');
  renderAll();
}

// ---------- Online ----------
async function refreshServerHealth() {
  els.serverHealthPill.textContent = 'Mengecek...';
  els.serverHealthPill.className = 'pill pill-muted';
  try {
    await checkServerHealth(workerUrl);
    els.serverHealthPill.textContent = '● Server Online';
    els.serverHealthPill.className = 'pill pill-green';
  } catch {
    els.serverHealthPill.textContent = 'Server Tidak Terjangkau';
    els.serverHealthPill.className = 'pill pill-amber';
  }
}

function showJoinError(msg) {
  els.onlineJoinError.textContent = msg;
  els.onlineJoinError.classList.toggle('hidden', !msg);
}

function showLobbyError(msg) {
  els.onlineLobbyError.textContent = msg;
  els.onlineLobbyError.classList.toggle('hidden', !msg);
}

function getValidatedNickname() {
  const name = els.onlineNameInput.value.trim();
  if (!name) {
    showJoinError('Masukkan nama kamu dulu sebelum masuk room.');
    els.onlineNameInput.focus();
    return null;
  }
  setSavedNickname(name);
  return name;
}

function updateRoomQueryParam(code) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Abaikan pembatasan history
  }
}

function disconnectOnlineSocket() {
  if (socketClient) {
    socketClient.close();
    socketClient = null;
  }
  room = null;
  updateRoomQueryParam('');
}

function connectToRoom(roomCode, playerName) {
  disconnectOnlineSocket();
  runToken += 1;
  mode = 'online';
  isAnimating = false;
  socketClient = new RoomSocketClient({
    workerBaseUrl: workerUrl,
    roomCode,
    playerId,
    playerName,
    onEvent: handleOnlineEvent
  });
  socketClient.connect();
}

function leaveOnlineRoom() {
  playClick();
  socketClient?.send('leave');
  disconnectOnlineSocket();
  els.onlineLobbyView.classList.add('hidden');
  els.onlineJoinView.classList.remove('hidden');
  syncHud();
}

function renderOnlineLobby() {
  if (!room) return;
  showLobbyError('');
  els.onlineJoinView.classList.add('hidden');
  els.onlineLobbyView.classList.remove('hidden');
  els.lobbyRoomCode.textContent = room.code;
  const isHost = room.hostId === playerId;

  els.lobbyPlayersList.innerHTML = '';
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = room.players[i];
    const color = PLAYER_COLORS[i];
    const card = document.createElement('div');
    if (p) {
      const tags = [];
      if (p.id === room.hostId) tags.push('Host');
      if (p.id === playerId) tags.push('Kamu');
      if (p.isBot) tags.push('Bot AI');
      card.className = 'lobby-player-card';
      card.style.borderColor = color;
      card.innerHTML = `<div class="player-swatch"><span class="swatch-dot" style="background:${color}"></span><span>${escapeHtml(p.name)}</span></div>
        <div class="muted-text">${tags.join(' • ') || (p.connected ? 'Terhubung' : 'Terputus')}</div>`;
    } else {
      card.className = 'lobby-player-card empty';
      card.innerHTML = `<div class="player-swatch"><span class="swatch-dot" style="background:${color}"></span><span>Pemain ${i + 1} (Kosong)</span></div>
        <div class="muted-text">Menunggu pemain...</div>`;
    }
    els.lobbyPlayersList.appendChild(card);
  }

  els.hostControlsBox.classList.toggle('hidden', !isHost);
  els.startOnlineBtn.classList.toggle('hidden', !isHost);
  els.waitingHostNote.classList.toggle('hidden', isHost);
  els.startOnlineBtn.disabled = room.players.length < 2;
  els.addOnlineBotBtn.disabled = room.players.length >= MAX_PLAYERS;
  els.removeOnlineBotBtn.disabled = !room.players.some((p) => p.isBot);
}

function handleOnlineEvent(msg) {
  if (mode !== 'online') return;

  if (msg.type === 'room_state') {
    const prevCount = room?.players?.length || 0;
    room = msg.room;
    updateRoomQueryParam(room.code);
    if (room.players.length > prevCount) playJoin();

    if (room.status === 'lobby') {
      isAnimating = false;
      syncHud();
      renderOnlineLobby();
    } else if (room.gameState) {
      state = room.gameState;
      isAnimating = false;
      choosingDice = false;
      els.die.textContent = '🎲';
      setFeed(state.currentTurn === getMyOnlineIndex() ? 'Giliranmu! Lempar dadu atau pakai kartu.' : `Menunggu ${getPlayerLabel(state.currentTurn)}...`);
      renderAll();
    }
  } else if (msg.type === 'move_applied') {
    room = msg.room;
    const nextState = msg.room.gameState;
    const token = runToken;
    onlineAnimQueue = onlineAnimQueue.then(async () => {
      if (token !== runToken || mode !== 'online') return;
      await animateEvents(msg.events, nextState, token);
    });
  } else if (msg.type === 'error') {
    isAnimating = false;
    if (room && room.status === 'playing') {
      setFeed(msg.message);
      syncHud();
    } else if (els.onlineLobbyView.classList.contains('hidden')) {
      showJoinError(msg.message);
    } else {
      showLobbyError(msg.message);
    }
  }
}

function switchToOnlineTab() {
  if (mode === 'online') return;
  runToken += 1;
  mode = 'online';
  isAnimating = false;
  els.onlineLobbyView.classList.add('hidden');
  els.onlineJoinView.classList.remove('hidden');
  showJoinError('');
  syncHud();
  refreshServerHealth();
}

// ---------- Event listeners ----------
els.rollBtn.addEventListener('click', () => perform({ type: 'roll' }));

els.cardsHand.addEventListener('click', (event) => {
  const btn = event.target.closest('button.card-btn');
  if (!btn || btn.disabled) return;
  playClick();
  if (btn.dataset.card === 'dadu') {
    choosingDice = !choosingDice;
    renderCards();
    return;
  }
  perform({ type: 'card', card: btn.dataset.card });
});

for (let v = 1; v <= 6; v++) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'seg-btn';
  b.textContent = String(v);
  b.addEventListener('click', () => perform({ type: 'card', card: 'dadu', value: v }));
  els.diceChooserBtns.appendChild(b);
}

els.countSwitch.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-count]');
  if (!btn) return;
  playClick();
  offlineCount = Number(btn.dataset.count);
  resetOfflineGame(mode);
});

els.modeBotBtn.addEventListener('click', () => {
  if (mode === 'bot') return;
  playClick();
  resetOfflineGame('bot');
});
els.modeLocalBtn.addEventListener('click', () => {
  if (mode === 'local') return;
  playClick();
  resetOfflineGame('local');
});
els.modeOnlineBtn.addEventListener('click', () => {
  playClick();
  switchToOnlineTab();
});

const handleRestart = () => {
  playClick();
  if (mode === 'online') socketClient?.send('restart_game');
  else resetOfflineGame(mode);
};
els.restartBtn.addEventListener('click', handleRestart);
els.playAgainBtn.addEventListener('click', handleRestart);

els.createRoomBtn.addEventListener('click', async () => {
  playClick();
  showJoinError('');
  const name = getValidatedNickname();
  if (!name) return;
  els.createRoomBtn.disabled = true;
  try {
    const data = await createOnlineRoom(workerUrl, 'ular-tangga');
    connectToRoom(data.roomCode, name);
  } catch (err) {
    showJoinError(err.message || 'Gagal membuat room. Pastikan Worker aktif.');
  } finally {
    els.createRoomBtn.disabled = false;
  }
});

els.joinRoomBtn.addEventListener('click', () => {
  playClick();
  showJoinError('');
  const name = getValidatedNickname();
  if (!name) return;
  const code = els.roomCodeInput.value.trim().toUpperCase();
  if (!code || code.length < 4) {
    showJoinError('Masukkan kode room yang valid.');
    return;
  }
  connectToRoom(code, name);
});

els.copyRoomLinkBtn.addEventListener('click', async () => {
  if (!room) return;
  playClick();
  const shareUrl = new URL(window.location.href);
  shareUrl.searchParams.set('room', room.code);
  try {
    await navigator.clipboard.writeText(shareUrl.toString());
    els.copyRoomLinkBtn.textContent = '✅ Tersalin!';
    setTimeout(() => { els.copyRoomLinkBtn.textContent = '📋 Salin Link'; }, 1500);
  } catch {
    showLobbyError(`Kode room: ${room.code}`);
  }
});

els.leaveRoomBtn.addEventListener('click', leaveOnlineRoom);
els.leaveMatchRoomBtn.addEventListener('click', leaveOnlineRoom);
els.backToLobbyBtn.addEventListener('click', () => { playClick(); socketClient?.send('back_to_lobby'); });
els.addOnlineBotBtn.addEventListener('click', () => { playClick(); socketClient?.send('add_bot'); });
els.removeOnlineBotBtn.addEventListener('click', () => { playClick(); socketClient?.send('remove_bot'); });
els.startOnlineBtn.addEventListener('click', () => { playClick(); socketClient?.send('start_game'); });

const closeRules = () => {
  els.rulesModal.classList.remove('open');
  els.rulesModal.setAttribute('aria-hidden', 'true');
};
els.rulesBtn.addEventListener('click', () => {
  playClick();
  els.rulesModal.classList.add('open');
  els.rulesModal.setAttribute('aria-hidden', 'false');
});
els.closeRulesBtn.addEventListener('click', closeRules);
els.rulesModal.addEventListener('click', (event) => {
  if (event.target === els.rulesModal) closeRules();
});

bindMuteButton(els.soundToggle);
els.onlineNameInput.value = getSavedNickname();
buildBoard();

const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom && urlRoom.trim().length >= 4) {
  els.roomCodeInput.value = urlRoom.trim().toUpperCase();
  switchToOnlineTab();
} else {
  resetOfflineGame('bot');
}
