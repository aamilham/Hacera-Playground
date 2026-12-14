import { bindMuteButton, playCapture, playClick, playJoin, playPlace, playWin } from '/shared/audio.js';
import {
  getOrCreatePlayerId,
  getSavedNickname,
  getWorkerBaseUrl,
  setSavedNickname
} from '/shared/config.js';
import { checkServerHealth, createOnlineRoom, RoomSocketClient } from '/shared/network.js';
import { applyMove, chooseBotMove, createGameState, isValidMove, normalizeSettings } from './engine.js';

const SEED_COLORS = ['#FF7A70', '#5AA9FF', '#46C97D', '#FFC847', '#A78BFA', '#FB923C'];
const MAX_VISIBLE_SEEDS = 14;
const PICKUP_MS = 400; // pause on the chosen pit before sowing
const FLY_MS = 320; // one seed flying pit -> pit
const SOW_GAP_MS = 110;
const CAPTURE_MS = 700;
const BOT_THINK_MS = 1000;

const els = {
  modeBadge: document.getElementById('modeBadge'),
  modeBotBtn: document.getElementById('modeBotBtn'),
  modeLocalBtn: document.getElementById('modeLocalBtn'),
  modeOnlineBtn: document.getElementById('modeOnlineBtn'),
  scoreboard: document.getElementById('scoreboard'),
  p0Card: document.getElementById('p0Card'),
  p1Card: document.getElementById('p1Card'),
  p0Name: document.getElementById('p0Name'),
  p1Name: document.getElementById('p1Name'),
  p0Score: document.getElementById('p0Score'),
  p1Score: document.getElementById('p1Score'),
  storeP0Tag: document.getElementById('storeP0Tag'),
  storeP1Tag: document.getElementById('storeP1Tag'),
  topSideLabel: document.getElementById('topSideLabel'),
  bottomSideLabel: document.getElementById('bottomSideLabel'),
  turnStatus: document.getElementById('turnStatus'),
  eventFeed: document.getElementById('eventFeed'),
  resultBar: document.getElementById('resultBar'),
  resultText: document.getElementById('resultText'),
  playAgainBtn: document.getElementById('playAgainBtn'),
  restartBtn: document.getElementById('restartBtn'),
  rulesBtn: document.getElementById('rulesBtn'),
  rulesModal: document.getElementById('rulesModal'),
  closeRulesBtn: document.getElementById('closeRulesBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  applySettingsBtn: document.getElementById('applySettingsBtn'),
  optGoldenPit: document.getElementById('optGoldenPit'),
  optLightningPit: document.getElementById('optLightningPit'),
  ruleBtns: Array.from(document.querySelectorAll('[data-rule]')),
  seedBtns: Array.from(document.querySelectorAll('[data-seeds]')),
  activeRulesPills: document.getElementById('activeRulesPills'),
  board: document.getElementById('mancalaBoard'),
  boardSection: document.getElementById('boardSection'),
  soundToggle: document.getElementById('soundToggle'),

  onlinePanel: document.getElementById('onlinePanel'),
  onlineJoinView: document.getElementById('onlineJoinView'),
  onlineLobbyView: document.getElementById('onlineLobbyView'),
  serverHealthPill: document.getElementById('serverHealthPill'),
  onlineNameInput: document.getElementById('onlineNameInput'),
  roomCodeInput: document.getElementById('roomCodeInput'),
  joinRoomBtn: document.getElementById('joinRoomBtn'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  onlineJoinError: document.getElementById('onlineJoinError'),
  lobbyRoomCode: document.getElementById('lobbyRoomCode'),
  copyRoomLinkBtn: document.getElementById('copyRoomLinkBtn'),
  leaveRoomBtn: document.getElementById('leaveRoomBtn'),
  lobbyPlayersList: document.getElementById('lobbyPlayersList'),
  lobbySettingsText: document.getElementById('lobbySettingsText'),
  lobbySettingsBtn: document.getElementById('lobbySettingsBtn'),
  hostControlsBox: document.getElementById('hostControlsBox'),
  addOnlineBotBtn: document.getElementById('addOnlineBotBtn'),
  removeOnlineBotBtn: document.getElementById('removeOnlineBotBtn'),
  onlineLobbyError: document.getElementById('onlineLobbyError'),
  startOnlineBtn: document.getElementById('startOnlineBtn'),
  waitingHostNote: document.getElementById('waitingHostNote'),
  onlineMatchBar: document.getElementById('onlineMatchBar'),
  backToLobbyBtn: document.getElementById('backToLobbyBtn'),
  leaveMatchRoomBtn: document.getElementById('leaveMatchRoomBtn')
};

const pitEls = new Map();
for (const el of els.board.querySelectorAll('[data-pit]')) {
  pitEls.set(Number(el.dataset.pit), el);
}

let mode = 'bot'; // 'bot' | 'local' | 'online'
let offlineSettings = normalizeSettings();
let draftSettings = normalizeSettings();
let state = createGameState(offlineSettings);
let isAnimating = false;
let runToken = 0;

const playerId = getOrCreatePlayerId();
const workerUrl = getWorkerBaseUrl();
let socketClient = null;
let room = null;
let onlineAnimQueue = Promise.resolve();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getMyOnlineIndex() {
  if (mode !== 'online' || !room) return -1;
  return room.players.findIndex((p) => p.id === playerId);
}

function getPlayerLabel(index) {
  if (mode === 'online' && room?.players[index]) {
    const p = room.players[index];
    return p.id === playerId ? `${p.name} (Kamu)` : p.name;
  }
  if (index === 0) return 'Pemain 1';
  return mode === 'bot' ? 'Bot AI' : 'Pemain 2';
}

function formatSettingsSummary(settings) {
  const s = normalizeSettings(settings);
  const parts = [
    s.ruleMode === 'estafet' ? '🌪️ Congklak (Estafet)' : '🪨 Klasik',
    `${s.initialSeeds} Biji`
  ];
  if (s.goldenPit) parts.push('✨ Lubang Emas');
  if (s.lightningPit) parts.push('⚡ Lubang Kilat');
  return parts;
}

function renderSeeds(container, count, seedOffset) {
  const shown = Math.min(count, MAX_VISIBLE_SEEDS);
  container.innerHTML = '';
  for (let i = 0; i < shown; i++) {
    const dot = document.createElement('span');
    dot.className = 'seed';
    dot.style.background = SEED_COLORS[(seedOffset + i) % SEED_COLORS.length];
    container.appendChild(dot);
  }
}

function renderBoard(boardValues, { highlightPit = null, capturedPits = [] } = {}) {
  const myOnlineIndex = getMyOnlineIndex();
  const goldenIdx = state.goldenPitIndex ?? null;
  const lightningIdx = state.lightningPitIndex ?? null;

  for (let idx = 0; idx < 14; idx++) {
    const el = pitEls.get(idx);
    if (!el) continue;

    const count = boardValues[idx];
    const isStore = idx === 6 || idx === 13;

    if (isStore) {
      renderSeeds(el.querySelector('.seeds-cluster'), count, idx);
      el.querySelector('.pit-count').textContent = String(count);
    } else {
      let cluster = el.querySelector('.seeds-cluster');
      let badge = el.querySelector('.pit-count');
      let special = el.querySelector('.special-badge');
      if (!cluster) {
        cluster = document.createElement('div');
        cluster.className = 'seeds-cluster';
        badge = document.createElement('span');
        badge.className = 'pit-count';
        special = document.createElement('span');
        special.className = 'special-badge hidden';
        el.append(special, cluster, badge);
      }
      renderSeeds(cluster, count, idx);
      badge.textContent = String(count);

      const isGolden = goldenIdx === idx;
      const isLightning = lightningIdx === idx;
      el.classList.toggle('is-golden', isGolden);
      el.classList.toggle('is-lightning', isLightning);
      if (isGolden) {
        special.textContent = '✨';
        special.classList.remove('hidden');
      } else if (isLightning) {
        special.textContent = '⚡';
        special.classList.remove('hidden');
      } else {
        special.classList.add('hidden');
      }

      const controllableTurn =
        mode === 'online'
          ? state.currentTurn === myOnlineIndex
          : !(mode === 'bot' && state.currentTurn === 1);

      const canClick =
        !isAnimating &&
        state.status === 'playing' &&
        controllableTurn &&
        isValidMove(state, state.currentTurn, idx);

      el.classList.toggle('playable', canClick);
      el.disabled = !canClick;
    }

    el.classList.toggle('sow-hit', highlightPit === idx);
    el.classList.toggle('captured-hit', capturedPits.includes(idx));
  }

  els.p0Score.textContent = String(boardValues[6]);
  els.p1Score.textContent = String(boardValues[13]);
}

function syncViewVisibility() {
  const inOnlineLobby = mode === 'online' && (!room || room.status !== 'playing');
  els.onlinePanel.classList.toggle('hidden', !inOnlineLobby);
  els.boardSection.classList.toggle('hidden', inOnlineLobby);
  els.scoreboard.classList.toggle('hidden', inOnlineLobby);
  els.restartBtn.classList.toggle('hidden', mode === 'online' && room?.status !== 'playing');
  els.settingsBtn.classList.toggle('hidden', mode === 'online' && room?.status === 'playing');

  const isOnlineMatch = mode === 'online' && room?.status === 'playing';
  els.onlineMatchBar.classList.toggle('hidden', !isOnlineMatch);
  els.backToLobbyBtn.classList.toggle('hidden', !isOnlineMatch || room?.hostId !== playerId);
}

function syncHud() {
  syncViewVisibility();

  const activeSettings =
    mode === 'online' && room?.settings ? room.settings : state.settings || offlineSettings;
  els.activeRulesPills.innerHTML = formatSettingsSummary(activeSettings)
    .map((label) => `<span class="pill pill-muted">${label}</span>`)
    .join('');

  const p0 = getPlayerLabel(0);
  const p1 = getPlayerLabel(1);

  if (mode === 'online' && room) {
    els.modeBadge.textContent = `Online • ${room.code}`;
    els.modeBadge.className = 'pill pill-green';
  } else {
    els.modeBadge.textContent = mode === 'bot' ? 'Lawan Bot' : '2 Pemain';
    els.modeBadge.className = 'pill pill-sky';
  }

  els.p0Name.textContent = p0;
  els.p1Name.textContent = p1;
  els.storeP0Tag.textContent = mode === 'online' && room?.players[0] ? room.players[0].name.slice(0, 5) : 'P1';
  els.storeP1Tag.textContent =
    mode === 'online' && room?.players[1] ? room.players[1].name.slice(0, 5) : mode === 'bot' ? 'Bot' : 'P2';
  els.topSideLabel.textContent = `◀ Arah tabur ${p1}`;
  els.bottomSideLabel.textContent = `Arah tabur ${p0} ▶`;

  els.modeBotBtn.classList.toggle('active', mode === 'bot');
  els.modeLocalBtn.classList.toggle('active', mode === 'local');
  els.modeOnlineBtn.classList.toggle('active', mode === 'online');

  els.p0Card.classList.toggle('active', state.status === 'playing' && state.currentTurn === 0);
  els.p1Card.classList.toggle('active', state.status === 'playing' && state.currentTurn === 1);

  if (state.status === 'finished') {
    els.turnStatus.textContent = 'Permainan Selesai';
    els.resultBar.classList.remove('hidden');
    const canRestart = mode !== 'online' || room?.hostId === playerId;
    els.playAgainBtn.classList.toggle('hidden', !canRestart);
    if (state.winner === 'draw') {
      els.resultText.textContent = `🤝 Seri! Skor sama kuat ${state.board[6]} – ${state.board[13]}`;
    } else {
      const winnerName = getPlayerLabel(state.winner);
      els.resultText.textContent = `🏆 ${winnerName} Menang! (${state.board[6]} – ${state.board[13]})`;
    }
  } else {
    els.resultBar.classList.add('hidden');
    const activeName = getPlayerLabel(state.currentTurn);
    if (mode === 'bot' && state.currentTurn === 1) {
      els.turnStatus.textContent = '🤖 Bot sedang berpikir...';
    } else if (mode === 'online' && state.currentTurn !== getMyOnlineIndex()) {
      els.turnStatus.textContent = `Menunggu ${activeName}...`;
    } else {
      els.turnStatus.textContent = `Giliran ${activeName}`;
    }
  }
}

function flySeed(fromPit, toPit) {
  const center = (pit) => {
    const r = pitEls.get(pit).getBoundingClientRect();
    return [r.left + r.width / 2 - 8, r.top + r.height / 2 - 8];
  };
  const [x0, y0] = center(fromPit);
  const [x1, y1] = center(toPit);
  const seed = document.createElement('span');
  seed.className = 'flying-seed';
  seed.style.background = SEED_COLORS[toPit % SEED_COLORS.length];
  document.body.appendChild(seed);
  const done = seed.animate(
    [
      { transform: `translate(${x0}px, ${y0}px) scale(1)` },
      { transform: `translate(${(x0 + x1) / 2}px, ${(y0 + y1) / 2 - 26}px) scale(1.8)`, offset: 0.5 },
      { transform: `translate(${x1}px, ${y1}px) scale(1)` }
    ],
    { duration: FLY_MS, easing: 'ease-in-out', fill: 'forwards' }
  ).finished;
  return done.finally(() => seed.remove());
}

async function animateMoveResult(prevBoard, nextState, meta, token) {
  isAnimating = true;
  const visualBoard = prevBoard.slice();
  const steps =
    Array.isArray(meta.sowSteps) && meta.sowSteps.length > 0
      ? meta.sowSteps
      : [
          ...(Number.isInteger(nextState.lastMove?.pitIndex)
            ? [{ type: 'pickup', pit: nextState.lastMove.pitIndex }]
            : []),
          ...(meta.sowPath || []).map((pit) => ({ type: 'drop', pit }))
        ];

  playClick();

  let hand = null; // pit the carried seed is flying from
  for (const step of steps) {
    if (token !== runToken) return;
    if (step.type === 'pickup') {
      renderBoard(visualBoard, { highlightPit: step.pit });
      await wait(PICKUP_MS);
      if (token !== runToken) return;
      visualBoard[step.pit] = 0;
      renderBoard(visualBoard, { highlightPit: step.pit });
      hand = step.pit;
    } else {
      await flySeed(hand ?? step.pit, step.pit);
      if (token !== runToken) return;
      visualBoard[step.pit] += 1;
      renderBoard(visualBoard, { highlightPit: step.pit });
      playPlace();
      hand = step.pit;
      await wait(SOW_GAP_MS);
    }
  }

  if (meta.captured > 0 && Number.isInteger(meta.lastIndex)) {
    renderBoard(visualBoard, { capturedPits: [meta.lastIndex, 12 - meta.lastIndex] });
    await wait(CAPTURE_MS);
  } else {
    await wait(250);
  }
  if (token !== runToken) return;

  state = nextState;
  isAnimating = false;

  const actor = getPlayerLabel(meta.actorIndex);
  const capturedPits =
    meta.captured > 0 && Number.isInteger(meta.lastIndex)
      ? [meta.lastIndex, 12 - meta.lastIndex]
      : [];

  const bonusNotes = [];
  if (meta.captured > 0) bonusNotes.push(`menangkap +${meta.captured} biji 🎯`);
  if (meta.goldenBonus > 0) bonusNotes.push(`Lubang Emas +${meta.goldenBonus} biji ✨`);
  if (meta.lightningTriggered) bonusNotes.push('Lubang Kilat ⚡ giliran tambahan!');
  else if (meta.extraTurn) bonusNotes.push('masuk lumbung — dapat giliran tambahan! ✨');

  if (nextState.status === 'finished') {
    playWin();
    els.eventFeed.textContent = meta.swept
      ? 'Satu sisi kosong! Sisa biji disapu ke lumbung masing-masing.'
      : 'Permainan selesai!';
  } else if (bonusNotes.length > 0) {
    if (meta.captured > 0 || meta.goldenBonus > 0) playCapture();
    else playPlace();
    els.eventFeed.textContent = `${actor}: ${bonusNotes.join(' • ')}`;
  } else {
    els.eventFeed.textContent = `${actor} menabur biji. Sekarang giliran ${getPlayerLabel(nextState.currentTurn)}.`;
  }

  syncHud();
  renderBoard(state.board, { capturedPits });
}

async function executeLocalTurn(player, pitIndex) {
  if (isAnimating || !isValidMove(state, player, pitIndex)) return;

  const token = runToken;
  const prevBoard = state.board.slice();
  const result = applyMove(state, player, pitIndex);
  if (!result.ok) return;

  await animateMoveResult(prevBoard, result.state, {
    actorIndex: player,
    sowPath: result.sowPath,
    sowSteps: result.sowSteps,
    captured: result.captured,
    goldenBonus: result.goldenBonus,
    lightningTriggered: result.lightningTriggered,
    lastIndex: result.lastIndex,
    extraTurn: result.extraTurn,
    swept: result.swept
  }, token);

  if (token !== runToken) return;
  scheduleBotIfNeeded(token);
}

async function scheduleBotIfNeeded(token) {
  if (mode !== 'bot' || state.status !== 'playing' || state.currentTurn !== 1) return;
  await wait(BOT_THINK_MS);
  if (token !== runToken || mode !== 'bot' || state.status !== 'playing' || state.currentTurn !== 1) return;
  const move = chooseBotMove(state, 1);
  if (move !== null) {
    executeLocalTurn(1, move);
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

function resetOfflineGame(nextMode) {
  disconnectOnlineSocket();
  runToken += 1;
  mode = nextMode;
  isAnimating = false;
  state = createGameState(offlineSettings);
  els.eventFeed.textContent = 'Pilih salah satu lubangmu di baris bawah untuk menabur biji!';
  syncHud();
  renderBoard(state.board);
}

// ---------- Settings Modal ----------
function renderSettingsModal() {
  els.ruleBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.rule === draftSettings.ruleMode);
  });
  els.seedBtns.forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.seeds) === draftSettings.initialSeeds);
  });
  els.optGoldenPit.checked = draftSettings.goldenPit;
  els.optLightningPit.checked = draftSettings.lightningPit;
}

function openSettingsModal() {
  const source = mode === 'online' && room?.settings ? room.settings : offlineSettings;
  draftSettings = normalizeSettings(source);
  els.applySettingsBtn.textContent =
    mode === 'online' ? 'Terapkan Pengaturan Room' : 'Terapkan & Mulai Pertandingan Baru';
  renderSettingsModal();
  els.settingsModal.classList.add('open');
  els.settingsModal.setAttribute('aria-hidden', 'false');
}

function closeSettingsModal() {
  els.settingsModal.classList.remove('open');
  els.settingsModal.setAttribute('aria-hidden', 'true');
}

// ---------- Online Room Logic ----------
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
    // Ignore history restrictions
  }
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
  if (socketClient) {
    socketClient.send('leave');
  }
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
  els.lobbySettingsText.textContent = formatSettingsSummary(room.settings).join(' • ');
  els.lobbySettingsBtn.classList.toggle('hidden', !isHost);

  els.lobbyPlayersList.innerHTML = '';
  for (let i = 0; i < 2; i++) {
    const p = room.players[i];
    const color = i === 0 ? '#FF7A70' : '#5AA9FF';
    const card = document.createElement('div');

    if (p) {
      const tags = [];
      if (p.id === room.hostId) tags.push('Host');
      if (p.id === playerId) tags.push('Kamu');
      if (p.isBot) tags.push('Bot AI');
      card.className = 'lobby-player-card';
      card.style.borderColor = color;
      card.innerHTML = `
        <div class="player-swatch">
          <span class="swatch-dot" style="background:${color}"></span>
          <span>${escapeHtml(p.name)}</span>
        </div>
        <div class="muted-text">${tags.join(' • ') || (p.connected ? 'Terhubung' : 'Terputus')}</div>
      `;
    } else {
      card.className = 'lobby-player-card empty';
      card.innerHTML = `
        <div class="player-swatch">
          <span class="swatch-dot" style="background:${color}"></span>
          <span>Pemain ${i + 1} (Kosong)</span>
        </div>
        <div class="muted-text">Menunggu pemain...</div>
      `;
    }
    els.lobbyPlayersList.appendChild(card);
  }

  els.hostControlsBox.classList.toggle('hidden', !isHost);
  els.startOnlineBtn.classList.toggle('hidden', !isHost);
  els.waitingHostNote.classList.toggle('hidden', isHost);

  els.startOnlineBtn.disabled = room.players.length < 2;
  els.addOnlineBotBtn.disabled = room.players.length >= 2;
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
      els.eventFeed.textContent =
        state.currentTurn === getMyOnlineIndex()
          ? 'Giliranmu! Pilih lubang di sisimu untuk menabur biji.'
          : `Menunggu ${getPlayerLabel(state.currentTurn)}...`;
      syncHud();
      renderBoard(state.board);
    }
  } else if (msg.type === 'move_applied') {
    room = msg.room;
    const nextState = msg.room.gameState;
    const token = runToken;

    onlineAnimQueue = onlineAnimQueue.then(async () => {
      if (token !== runToken || mode !== 'online') return;
      const prevBoard = state.board.slice();
      await animateMoveResult(prevBoard, nextState, msg, token);
    });
  } else if (msg.type === 'error') {
    isAnimating = false;
    if (room && room.status === 'playing') {
      els.eventFeed.textContent = msg.message;
      renderBoard(state.board);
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

// ---------- Event Listeners ----------
els.board.addEventListener('click', (event) => {
  const pitBtn = event.target.closest('button.pit[data-pit]');
  if (!pitBtn) return;
  const pitIndex = Number(pitBtn.dataset.pit);

  if (mode === 'online') {
    const myIdx = getMyOnlineIndex();
    if (isAnimating || !isValidMove(state, myIdx, pitIndex) || !socketClient) return;
    isAnimating = true;
    renderBoard(state.board);
    if (!socketClient.send('make_move', { pitIndex })) {
      isAnimating = false;
      els.eventFeed.textContent = 'Koneksi terputus, mencoba menyambung ulang...';
      renderBoard(state.board);
    }
    return;
  }

  if (mode === 'bot' && state.currentTurn === 1) return;
  executeLocalTurn(state.currentTurn, pitIndex);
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
  if (mode === 'online') {
    socketClient?.send('restart_game');
  } else {
    resetOfflineGame(mode);
  }
};

els.restartBtn.addEventListener('click', handleRestart);
els.playAgainBtn.addEventListener('click', handleRestart);

els.settingsBtn.addEventListener('click', () => {
  playClick();
  openSettingsModal();
});
els.lobbySettingsBtn.addEventListener('click', () => {
  playClick();
  openSettingsModal();
});
els.closeSettingsBtn.addEventListener('click', closeSettingsModal);
els.settingsModal.addEventListener('click', (event) => {
  if (event.target === els.settingsModal) closeSettingsModal();
});

els.ruleBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    playClick();
    draftSettings.ruleMode = btn.dataset.rule;
    renderSettingsModal();
  });
});

els.seedBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    playClick();
    draftSettings.initialSeeds = Number(btn.dataset.seeds);
    renderSettingsModal();
  });
});

els.optGoldenPit.addEventListener('change', () => {
  draftSettings.goldenPit = els.optGoldenPit.checked;
});
els.optLightningPit.addEventListener('change', () => {
  draftSettings.lightningPit = els.optLightningPit.checked;
});

els.applySettingsBtn.addEventListener('click', () => {
  playClick();
  const next = normalizeSettings(draftSettings);
  closeSettingsModal();
  if (mode === 'online') {
    socketClient?.send('set_settings', { settings: next });
  } else {
    offlineSettings = next;
    resetOfflineGame(mode);
  }
});

els.createRoomBtn.addEventListener('click', async () => {
  playClick();
  showJoinError('');
  const name = getValidatedNickname();
  if (!name) return;

  els.createRoomBtn.disabled = true;
  try {
    const data = await createOnlineRoom(workerUrl, 'mancala');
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
    setTimeout(() => {
      els.copyRoomLinkBtn.textContent = '📋 Salin Link';
    }, 1500);
  } catch {
    showLobbyError(`Kode room: ${room.code}`);
  }
});

els.leaveRoomBtn.addEventListener('click', leaveOnlineRoom);
els.leaveMatchRoomBtn.addEventListener('click', leaveOnlineRoom);
els.backToLobbyBtn.addEventListener('click', () => {
  playClick();
  socketClient?.send('back_to_lobby');
});
els.addOnlineBotBtn.addEventListener('click', () => {
  playClick();
  socketClient?.send('add_bot');
});
els.removeOnlineBotBtn.addEventListener('click', () => {
  playClick();
  socketClient?.send('remove_bot');
});
els.startOnlineBtn.addEventListener('click', () => {
  playClick();
  socketClient?.send('start_game');
});

els.rulesBtn.addEventListener('click', () => {
  playClick();
  els.rulesModal.classList.add('open');
  els.rulesModal.setAttribute('aria-hidden', 'false');
});

els.closeRulesBtn.addEventListener('click', () => {
  els.rulesModal.classList.remove('open');
  els.rulesModal.setAttribute('aria-hidden', 'true');
});

els.rulesModal.addEventListener('click', (event) => {
  if (event.target === els.rulesModal) {
    els.rulesModal.classList.remove('open');
    els.rulesModal.setAttribute('aria-hidden', 'true');
  }
});

bindMuteButton(els.soundToggle);
els.onlineNameInput.value = getSavedNickname();

const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom && urlRoom.trim().length >= 4) {
  els.roomCodeInput.value = urlRoom.trim().toUpperCase();
  switchToOnlineTab();
} else {
  resetOfflineGame('bot');
}
