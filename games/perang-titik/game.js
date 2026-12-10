import {
  BOARD_SIZE,
  ROW_LABELS,
  COL_LABELS,
  PLAYER_PALETTE,
  createGameState,
  isValidMove,
  applyMove,
  chooseBotMove,
  formatCoord
} from './engine.js';
import {
  bindMuteButton,
  playClick,
  playPlace,
  playExplode,
  playCapture,
  playJoin,
  playWin
} from '../../shared/audio.js';
import {
  getWorkerBaseUrl,
  setWorkerBaseUrl,
  getOrCreatePlayerId,
  getSavedNickname,
  setSavedNickname
} from '../../shared/config.js';
import {
  checkServerHealth,
  createOnlineRoom,
  RoomSocketClient
} from '../../shared/network.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const el = {
  modeBadge: document.getElementById('modeBadge'),
  rulesBtn: document.getElementById('rulesBtn'),
  soundToggle: document.getElementById('soundToggle'),

  setupSection: document.getElementById('setupSection'),
  matchSection: document.getElementById('matchSection'),
  tabLocalBtn: document.getElementById('tabLocalBtn'),
  tabOnlineBtn: document.getElementById('tabOnlineBtn'),
  localSetupPane: document.getElementById('localSetupPane'),
  onlineSetupPane: document.getElementById('onlineSetupPane'),

  cornerHint: document.getElementById('cornerHint'),
  countBtns: Array.from(document.querySelectorAll('.count-btn')),
  localPlayersList: document.getElementById('localPlayersList'),
  startLocalBtn: document.getElementById('startLocalBtn'),

  onlineJoinView: document.getElementById('onlineJoinView'),
  onlineLobbyView: document.getElementById('onlineLobbyView'),
  serverHealthPill: document.getElementById('serverHealthPill'),
  onlineNameInput: document.getElementById('onlineNameInput'),
  roomCodeInput: document.getElementById('roomCodeInput'),
  joinRoomBtn: document.getElementById('joinRoomBtn'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  workerUrlInput: document.getElementById('workerUrlInput'),
  saveWorkerBtn: document.getElementById('saveWorkerBtn'),
  serverDetails: document.getElementById('serverDetails'),
  onlineJoinError: document.getElementById('onlineJoinError'),

  lobbyRoomCode: document.getElementById('lobbyRoomCode'),
  copyRoomLinkBtn: document.getElementById('copyRoomLinkBtn'),
  leaveRoomBtn: document.getElementById('leaveRoomBtn'),
  lobbyPlayersList: document.getElementById('lobbyPlayersList'),
  hostControlsBox: document.getElementById('hostControlsBox'),
  addOnlineBotBtn: document.getElementById('addOnlineBotBtn'),
  removeOnlineBotBtn: document.getElementById('removeOnlineBotBtn'),
  onlineLobbyError: document.getElementById('onlineLobbyError'),
  startOnlineBtn: document.getElementById('startOnlineBtn'),
  waitingHostNote: document.getElementById('waitingHostNote'),

  playersHud: document.getElementById('playersHud'),
  turnStatusText: document.getElementById('turnStatusText'),
  moveLogText: document.getElementById('moveLogText'),
  restartMatchBtn: document.getElementById('restartMatchBtn'),

  colLabels: document.getElementById('colLabels'),
  rowLabels: document.getElementById('rowLabels'),
  boardGrid: document.getElementById('boardGrid'),

  rulesModal: document.getElementById('rulesModal'),
  closeRulesBtn: document.getElementById('closeRulesBtn'),
  winnerModal: document.getElementById('winnerModal'),
  winnerTitle: document.getElementById('winnerTitle'),
  winnerSubtitle: document.getElementById('winnerSubtitle'),
  playAgainBtn: document.getElementById('playAgainBtn'),
  winnerSetupBtn: document.getElementById('winnerSetupBtn')
};

const app = {
  mode: 'local', // 'local' | 'online'
  localCount: 2,
  localConfigs: [
    { name: 'Pemain 1', isBot: false },
    { name: 'Bot Biru', isBot: true },
    { name: 'Pemain 3', isBot: false },
    { name: 'Pemain 4', isBot: false }
  ],
  gameState: null,
  isAnimating: false,
  botTimer: null,

  // Online state
  playerId: getOrCreatePlayerId(),
  workerUrl: getWorkerBaseUrl(),
  socketClient: null,
  room: null
};

// ---------- Board Coordinate Labels ----------
function initBoardShell() {
  el.colLabels.innerHTML = COL_LABELS.map((c) => `<span>${c}</span>`).join('');
  el.rowLabels.innerHTML = ROW_LABELS.map((r) => `<span>${r}</span>`).join('');
  el.boardGrid.innerHTML = '';

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cell-btn ${(r + c) % 2 === 0 ? 'checker-light' : 'checker-dark'}`;
      btn.dataset.row = String(r);
      btn.dataset.col = String(c);
      btn.setAttribute('aria-label', `Kotak ${formatCoord(r, c)}`);
      btn.addEventListener('click', () => onCellClicked(r, c));
      el.boardGrid.appendChild(btn);
    }
  }
}

function getCellButton(row, col) {
  return el.boardGrid.children[row * BOARD_SIZE + col];
}

// ---------- Setup Tabs & Local Config ----------
function switchTab(tab) {
  playClick();
  const isLocal = tab === 'local';
  el.tabLocalBtn.classList.toggle('active', isLocal);
  el.tabOnlineBtn.classList.toggle('active', !isLocal);
  el.localSetupPane.classList.toggle('hidden', !isLocal);
  el.onlineSetupPane.classList.toggle('hidden', isLocal);
  if (!isLocal) {
    refreshServerHealth();
  }
}

function renderLocalConfig() {
  el.cornerHint.textContent =
    app.localCount === 2
      ? '2 Pemain dimulai dari pojok berdekatan A1 & A7.'
      : `${app.localCount} Pemain dimulai searah jarum jam (${['A1', 'A7', 'G7', 'G1'].slice(0, app.localCount).join(' → ')}).`;

  el.countBtns.forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.count) === app.localCount);
  });

  el.localPlayersList.innerHTML = '';
  for (let i = 0; i < app.localCount; i++) {
    const cfg = app.localConfigs[i];
    const pal = PLAYER_PALETTE[i];

    const card = document.createElement('div');
    card.className = 'player-config-item';
    card.innerHTML = `
      <div class="player-config-top">
        <span class="player-swatch">
          <span class="swatch-dot" style="background:${pal.color}"></span>
          <span>${pal.name}</span>
        </span>
        <button class="bot-toggle ${cfg.isBot ? 'is-bot' : ''}" type="button">
          ${cfg.isBot ? '🤖 Bot AI' : '👤 Manusia'}
        </button>
      </div>
      <input class="input" type="text" maxlength="16" value="${escapeHtml(cfg.name)}" placeholder="Nama Pemain ${i + 1}" />
    `;

    const toggleBtn = card.querySelector('.bot-toggle');
    const nameInput = card.querySelector('input');

    toggleBtn.addEventListener('click', () => {
      playClick();
      cfg.isBot = !cfg.isBot;
      if (cfg.isBot && cfg.name.startsWith('Pemain')) {
        cfg.name = `Bot ${i + 1}`;
      } else if (!cfg.isBot && cfg.name.startsWith('Bot')) {
        cfg.name = `Pemain ${i + 1}`;
      }
      renderLocalConfig();
    });

    nameInput.addEventListener('input', (e) => {
      cfg.name = e.target.value;
    });

    el.localPlayersList.appendChild(card);
  }
}

// ---------- Match Rendering & Animation ----------
function showSetupView() {
  clearBotTimer();
  el.winnerModal.classList.add('hidden');
  el.matchSection.classList.add('hidden');
  el.setupSection.classList.remove('hidden');
}

function showMatchView() {
  el.setupSection.classList.add('hidden');
  el.matchSection.classList.remove('hidden');
}

function getLocalControllablePlayerIndex() {
  if (!app.gameState) return -1;
  if (app.mode === 'local') {
    const current = app.gameState.players[app.gameState.currentTurn];
    return current && !current.isBot ? current.index : -1;
  }
  const idx = app.gameState.players.findIndex((p) => p.id === app.playerId);
  return idx;
}

function renderBoardAndHud(state, highlights = {}) {
  const { explodingSet = new Set(), capturedSet = new Set() } = highlights;
  const myIndex = getLocalControllablePlayerIndex();

  // Mode badge
  if (app.mode === 'online' && app.room) {
    el.modeBadge.textContent = `Online • ${app.room.code}`;
    el.modeBadge.className = 'pill pill-green';
  } else {
    el.modeBadge.textContent = 'Lokal';
    el.modeBadge.className = 'pill pill-sky';
  }

  // Players HUD
  el.playersHud.innerHTML = '';
  state.players.forEach((player, idx) => {
    const isTurn = state.status !== 'finished' && state.currentTurn === idx;
    const isMe = app.mode === 'online' && player.id === app.playerId;

    const card = document.createElement('div');
    card.className = `player-hud-card ${isTurn ? 'active-turn' : ''} ${player.eliminated ? 'eliminated' : ''}`;
    card.style.borderColor = isTurn ? player.border : 'var(--border-soft)';
    card.style.background = isTurn ? player.soft : 'var(--bg-card)';

    const roleLabel = player.isBot ? '🤖 Bot AI' : isMe ? 'Kamu' : 'Pemain';
    const badgeHtml = player.eliminated
      ? '<span class="pill pill-muted">Kalah</span>'
      : isTurn
        ? '<span class="pill pill-amber">Giliran!</span>'
        : '';

    card.innerHTML = `
      <div class="hud-player-left">
        <span class="hud-avatar" style="background:${player.color}">${idx + 1}</span>
        <div style="min-width:0">
          <div class="hud-name">${escapeHtml(player.name)}</div>
          <div class="hud-sub">${roleLabel} • ${player.cells} kotak</div>
        </div>
      </div>
      <div class="hud-score">
        <div class="hud-dots-count" style="color:${player.dark}">${player.dots}</div>
        <div class="hud-sub">titik</div>
        ${badgeHtml}
      </div>
    `;
    el.playersHud.appendChild(card);
  });

  // Status text
  if (state.status === 'finished' && state.winner !== null) {
    const winPlayer = state.players[state.winner];
    el.turnStatusText.textContent = `🏆 ${winPlayer.name} Menang!`;
  } else {
    const cur = state.players[state.currentTurn];
    const waitingRemote = app.mode === 'online' && state.currentTurn !== myIndex;
    el.turnStatusText.textContent = waitingRemote
      ? `Menunggu ${cur.name}...`
      : state.status === 'placing'
        ? `${cur.name}, pilih titik awalmu`
        : `Giliran ${cur.name}`;
  }

  // Board cells
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = state.board[r][c];
      const btn = getCellButton(r, c);
      const key = `${r},${c}`;

      const canClick =
        !app.isAnimating &&
        state.status !== 'finished' &&
        isValidMove(state, myIndex, r, c);

      btn.className = `cell-btn ${(r + c) % 2 === 0 ? 'checker-light' : 'checker-dark'}`;
      if (canClick) btn.classList.add('clickable');
      if (state.lastMove && state.lastMove.row === r && state.lastMove.col === c) {
        btn.classList.add('last-move');
      }
      if (explodingSet.has(key)) btn.classList.add('exploding');
      if (capturedSet.has(key)) btn.classList.add('captured');

      const sig = cell.owner !== null && cell.dots > 0 ? `${cell.owner}:${cell.dots}` : '';
      if (sig) {
        const pal = state.players[cell.owner];
        btn.style.background = pal.soft;
        btn.style.borderColor = canClick ? pal.border : pal.color;
        updateCellDots(btn, cell, pal.color);
      } else {
        btn.style.background = '';
        btn.style.borderColor = '';
        btn.innerHTML = '';
      }
      btn.dataset.sig = sig;
    }
  }

  // In online mode, only host can trigger restart
  if (app.mode === 'online' && app.room) {
    const isHost = app.room.hostId === app.playerId;
    el.restartMatchBtn.classList.toggle('hidden', !isHost);
    el.playAgainBtn.classList.toggle('hidden', !isHost);
  } else {
    el.restartMatchBtn.classList.remove('hidden');
    el.playAgainBtn.classList.remove('hidden');
  }
}

function renderDotsHtml(count, color) {
  const visualCount = Math.min(count, 4);
  let dots = '';
  for (let i = 0; i < visualCount; i++) {
    dots += `<span class="dot-token" style="background:${color}"></span>`;
  }
  const extra = count > 4 ? `<span class="dot-extra-badge">+${count - 4}</span>` : '';
  return `<div class="dots-cluster count-${visualCount}">${dots}</div>${extra}`;
}

// Keep existing DOM when the same player's dot count changes, so old dots slide
// to their new slots and only the new dot "splits" out of the cluster.
function updateCellDots(btn, cell, color) {
  const sig = `${cell.owner}:${cell.dots}`;
  if (btn.dataset.sig === sig) return;
  const cluster = btn.firstElementChild;
  const prevOwner = btn.dataset.sig ? btn.dataset.sig.split(':')[0] : null;
  if (!cluster || prevOwner !== String(cell.owner)) {
    btn.innerHTML = renderDotsHtml(cell.dots, color);
    return;
  }
  const visual = Math.min(cell.dots, 4);
  cluster.className = `dots-cluster count-${visual}`;
  while (cluster.children.length < visual) {
    const t = document.createElement('span');
    t.className = 'dot-token';
    t.style.background = color;
    cluster.appendChild(t);
  }
  while (cluster.children.length > visual) cluster.lastElementChild.remove();
  const badge = btn.querySelector('.dot-extra-badge');
  if (cell.dots > 4) {
    if (badge) badge.textContent = `+${cell.dots - 4}`;
    else btn.insertAdjacentHTML('beforeend', `<span class="dot-extra-badge">+${cell.dots - 4}</span>`);
  } else if (badge) badge.remove();
}

// Fly one dot per direction from each exploding cell to its neighbour (off-board ones fade out).
async function flyDots(sources, color) {
  const grid = el.boardGrid;
  const gridRect = grid.getBoundingClientRect();
  const anims = [];
  for (const { row, col, owner } of sources) {
    const from = getCellButton(row, col).getBoundingClientRect();
    const size = from.width * 0.3;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = row + dr;
      const nc = col + dc;
      const inside = nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE;
      const dx = (from.width + 6) * dc;
      const dy = (from.height + 6) * dr;
      const dot = document.createElement('span');
      dot.className = 'flying-dot';
      dot.style.cssText = `background:${color(owner)};width:${size}px;height:${size}px;` +
        `left:${from.left - gridRect.left + (from.width - size) / 2}px;` +
        `top:${from.top - gridRect.top + (from.height - size) / 2}px`;
      grid.appendChild(dot);
      anims.push(
        dot.animate(
          [
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            { transform: `translate(${dx}px,${dy}px) scale(${inside ? 1 : 0.4})`, opacity: inside ? 1 : 0 }
          ],
          { duration: 300, easing: 'ease-in-out', fill: 'forwards' }
        ).finished
      );
    }
  }
  await Promise.all(anims);
  grid.querySelectorAll('.flying-dot').forEach((d) => d.remove());
}

async function animateMoveOutcome(previousState, finalState, waves, actorName) {
  app.isAnimating = true;
  const move = finalState.lastMove;

  if (waves.length === 0) {
    playPlace();
    el.moveLogText.textContent = previousState.status === 'placing'
      ? `${actorName} memilih titik awal di ${move.coord}.`
      : `${actorName} menambah titik di ${move.coord}.`;
    app.gameState = finalState;
    renderBoardAndHud(finalState);
    app.isAnimating = false;
    return;
  }

  // Show initial +1 dot before wave 1 explodes
  const preWave = {
    ...previousState,
    board: previousState.board.map((row) => row.map((cell) => ({ ...cell }))),
    lastMove: move
  };
  preWave.board[move.row][move.col].dots += 1;
  playPlace();
  el.moveLogText.textContent = `${actorName} meledakkan ${move.coord}! (${waves.length} gelombang)`;
  renderBoardAndHud(preWave);
  await sleep(220);

  let prevBoard = preWave.board;
  for (const wave of waves) {
    // Phase 1: source cells empty out while their dots fly to the neighbours.
    const launching = prevBoard.map((row) => row.map((cell) => ({ ...cell })));
    for (const e of wave.exploded) {
      const cell = launching[e.row][e.col];
      cell.dots -= 4;
      if (cell.dots <= 0) Object.assign(cell, { dots: 0, owner: null });
    }
    renderBoardAndHud({ ...finalState, board: launching, players: wave.players, status: 'playing', winner: null });
    await flyDots(wave.exploded, (o) => finalState.players[o].color);
    prevBoard = wave.board;

    const explodingSet = new Set(wave.exploded.map((e) => `${e.row},${e.col}`));
    const capturedSet = new Set(wave.capturedCells.map((c) => `${c.row},${c.col}`));

    if (capturedSet.size > 0) {
      playCapture();
    } else {
      playExplode();
    }

    const midState = {
      ...finalState,
      board: wave.board,
      players: wave.players,
      status: 'playing',
      winner: null
    };
    renderBoardAndHud(midState, { explodingSet, capturedSet });
    await sleep(200);
  }

  app.gameState = finalState;
  renderBoardAndHud(finalState);
  app.isAnimating = false;
}

function handlePostMoveState() {
  if (!app.gameState) return;
  if (app.gameState.status === 'finished' && app.gameState.winner !== null) {
    const winPlayer = app.gameState.players[app.gameState.winner];
    playWin();
    el.winnerTitle.textContent = `${winPlayer.name} Menang!`;
    el.winnerTitle.style.color = winPlayer.dark;
    el.winnerSubtitle.textContent =
      app.mode === 'online'
        ? 'Seluruh titik lawan di papan 7×7 berhasil dikuasai!'
        : `Berhasil menguasai papan dalam ${app.gameState.turnNumber} giliran.`;
    el.winnerModal.classList.remove('hidden');
    return;
  }

  if (app.mode === 'local') {
    const current = app.gameState.players[app.gameState.currentTurn];
    if (current && current.isBot) {
      scheduleLocalBotTurn();
    }
  }
}

// ---------- Local Match Flow ----------
function startLocalMatch() {
  playClick();
  clearBotTimer();
  app.mode = 'local';
  app.room = null;
  const configs = app.localConfigs.slice(0, app.localCount);
  app.gameState = createGameState(configs, { placement: true });
  el.moveLogText.textContent = 'Permainan dimulai! Tiap pemain memilih satu kotak kosong sebagai titik awal.';
  el.winnerModal.classList.add('hidden');
  showMatchView();
  renderBoardAndHud(app.gameState);
  handlePostMoveState();
}

function clearBotTimer() {
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
}

function scheduleLocalBotTurn() {
  clearBotTimer();
  app.botTimer = setTimeout(async () => {
    if (app.mode !== 'local' || !app.gameState || app.gameState.status === 'finished' || app.isAnimating) {
      return;
    }
    const botIdx = app.gameState.currentTurn;
    const bot = app.gameState.players[botIdx];
    if (!bot || !bot.isBot) return;

    const move = chooseBotMove(app.gameState, botIdx);
    if (!move) return;

    const prevState = app.gameState;
    const res = applyMove(prevState, botIdx, move.row, move.col);
    if (!res.ok) return;

    await animateMoveOutcome(prevState, res.state, res.waves, bot.name);
    handlePostMoveState();
  }, 480);
}

async function onCellClicked(row, col) {
  if (app.isAnimating || !app.gameState || app.gameState.status === 'finished') return;

  if (app.mode === 'local') {
    const playerIdx = app.gameState.currentTurn;
    const player = app.gameState.players[playerIdx];
    if (!player || player.isBot) return;
    if (!isValidMove(app.gameState, playerIdx, row, col)) return;

    const prevState = app.gameState;
    const res = applyMove(prevState, playerIdx, row, col);
    if (!res.ok) return;

    await animateMoveOutcome(prevState, res.state, res.waves, player.name);
    handlePostMoveState();
    return;
  }

  // Online mode: validate locally first, then send to Durable Object
  const myIndex = getLocalControllablePlayerIndex();
  if (!isValidMove(app.gameState, myIndex, row, col)) return;
  if (!app.socketClient) return;

  app.isAnimating = true; // Wait for server authoritative broadcast
  const sent = app.socketClient.send('make_move', { row, col });
  if (!sent) {
    app.isAnimating = false;
    el.moveLogText.textContent = 'Koneksi terputus, mencoba menyambung ulang...';
  }
}

// ---------- Online Room & Durable Object Integration ----------
async function refreshServerHealth() {
  const url = setWorkerBaseUrl(el.workerUrlInput.value || app.workerUrl);
  app.workerUrl = url;

  if (!url) {
    el.serverHealthPill.textContent = 'URL Worker belum diisi';
    el.serverHealthPill.className = 'pill pill-amber';
    el.serverDetails.open = true;
    return false;
  }

  el.serverHealthPill.textContent = 'Mengecek...';
  el.serverHealthPill.className = 'pill pill-muted';

  try {
    await checkServerHealth(url);
    el.serverHealthPill.textContent = '● Server Online';
    el.serverHealthPill.className = 'pill pill-green';
    return true;
  } catch {
    el.serverHealthPill.textContent = 'Server Tidak Terjangkau';
    el.serverHealthPill.className = 'pill pill-amber';
    return false;
  }
}

function getValidatedNickname() {
  const name = el.onlineNameInput.value.trim();
  if (!name) {
    showJoinError('Masukkan nama kamu dulu sebelum masuk room.');
    el.onlineNameInput.focus();
    return null;
  }
  setSavedNickname(name);
  return name;
}

function showJoinError(msg) {
  el.onlineJoinError.textContent = msg;
  el.onlineJoinError.classList.toggle('hidden', !msg);
}

function showLobbyError(msg) {
  el.onlineLobbyError.textContent = msg;
  el.onlineLobbyError.classList.toggle('hidden', !msg);
}

async function handleCreateRoom() {
  playClick();
  showJoinError('');
  const name = getValidatedNickname();
  if (!name) return;

  const url = setWorkerBaseUrl(el.workerUrlInput.value || app.workerUrl);
  app.workerUrl = url;
  if (!url) {
    showJoinError('Isi dulu Alamat Server Cloudflare Worker di bawah.');
    el.serverDetails.open = true;
    return;
  }

  el.createRoomBtn.disabled = true;
  try {
    const data = await createOnlineRoom(url);
    connectToRoom(data.roomCode, name);
  } catch (err) {
    showJoinError(err.message || 'Gagal membuat room. Pastikan Worker aktif.');
  } finally {
    el.createRoomBtn.disabled = false;
  }
}

function handleJoinRoom() {
  playClick();
  showJoinError('');
  const name = getValidatedNickname();
  if (!name) return;

  const code = el.roomCodeInput.value.trim().toUpperCase();
  if (!code || code.length < 4) {
    showJoinError('Masukkan kode room yang valid.');
    return;
  }

  const url = setWorkerBaseUrl(el.workerUrlInput.value || app.workerUrl);
  app.workerUrl = url;
  if (!url) {
    showJoinError('Isi dulu Alamat Server Cloudflare Worker di bawah.');
    el.serverDetails.open = true;
    return;
  }

  connectToRoom(code, name);
}

function connectToRoom(roomCode, playerName) {
  if (app.socketClient) {
    app.socketClient.close();
  }

  app.mode = 'online';
  app.socketClient = new RoomSocketClient({
    workerBaseUrl: app.workerUrl,
    roomCode,
    playerId: app.playerId,
    playerName,
    onEvent: handleOnlineEvent
  });
  app.socketClient.connect();
}

function leaveOnlineRoom() {
  playClick();
  if (app.socketClient) {
    app.socketClient.send('leave');
    app.socketClient.close();
    app.socketClient = null;
  }
  app.room = null;
  app.gameState = null;
  app.mode = 'local';
  el.onlineLobbyView.classList.add('hidden');
  el.onlineJoinView.classList.remove('hidden');
  showSetupView();
  updateRoomQueryParam('');
}

function updateRoomQueryParam(code) {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history restrictions
  }
}

let onlineAnimQueue = Promise.resolve();

function handleOnlineEvent(msg) {
  if (msg.type === 'room_state') {
    const prevCount = app.room?.players?.length || 0;
    app.room = msg.room;
    updateRoomQueryParam(app.room.code);

    if (app.room.players.length > prevCount) {
      playJoin();
    }

    if (app.room.status === 'lobby') {
      el.winnerModal.classList.add('hidden');
      showSetupView();
      switchTabSilent('online');
      renderOnlineLobby();
    } else if (app.room.gameState) {
      app.gameState = app.room.gameState;
      app.isAnimating = false;
      showMatchView();
      renderBoardAndHud(app.gameState);
      if (app.gameState.status === 'finished') {
        handlePostMoveState();
      }
    }
  } else if (msg.type === 'move_applied') {
    app.room = msg.room;
    const prevState = app.gameState;
    const nextState = msg.room.gameState;
    const actor = nextState.players[msg.actorIndex]?.name || 'Pemain';

    onlineAnimQueue = onlineAnimQueue.then(async () => {
      if (prevState) {
        await animateMoveOutcome(prevState, nextState, msg.waves || [], actor);
      } else {
        app.gameState = nextState;
        app.isAnimating = false;
        renderBoardAndHud(nextState);
      }
      handlePostMoveState();
    });
  } else if (msg.type === 'error') {
    app.isAnimating = false;
    if (el.onlineLobbyView.classList.contains('hidden')) {
      showJoinError(msg.message);
    } else {
      showLobbyError(msg.message);
    }
    if (app.gameState && !el.matchSection.classList.contains('hidden')) {
      el.moveLogText.textContent = msg.message;
      renderBoardAndHud(app.gameState);
    }
  }
}

function switchTabSilent(tab) {
  const isLocal = tab === 'local';
  el.tabLocalBtn.classList.toggle('active', isLocal);
  el.tabOnlineBtn.classList.toggle('active', !isLocal);
  el.localSetupPane.classList.toggle('hidden', !isLocal);
  el.onlineSetupPane.classList.toggle('hidden', isLocal);
}

function renderOnlineLobby() {
  if (!app.room) return;
  showLobbyError('');
  el.onlineJoinView.classList.add('hidden');
  el.onlineLobbyView.classList.remove('hidden');

  el.lobbyRoomCode.textContent = app.room.code;
  const isHost = app.room.hostId === app.playerId;

  el.lobbyPlayersList.innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const p = app.room.players[i];
    const pal = PLAYER_PALETTE[i];
    const card = document.createElement('div');

    if (p) {
      const isMe = p.id === app.playerId;
      const tags = [];
      if (p.id === app.room.hostId) tags.push('Host');
      if (isMe) tags.push('Kamu');
      if (p.isBot) tags.push('Bot AI');
      card.className = 'lobby-player-card';
      card.style.borderColor = pal.color;
      card.style.background = pal.soft;
      card.innerHTML = `
        <div class="player-swatch">
          <span class="swatch-dot" style="background:${pal.color}"></span>
          <span>${escapeHtml(p.name)}</span>
        </div>
        <div class="hud-sub">${tags.join(' • ') || (p.connected ? 'Terhubung' : 'Terputus')}</div>
      `;
    } else {
      card.className = 'lobby-player-card empty';
      card.innerHTML = `
        <div class="player-swatch">
          <span class="swatch-dot" style="background:${pal.color}"></span>
          <span>Slot ${i + 1} Kosong</span>
        </div>
        <div class="hud-sub">Menunggu pemain...</div>
      `;
    }

    el.lobbyPlayersList.appendChild(card);
  }

  el.hostControlsBox.classList.toggle('hidden', !isHost);
  el.startOnlineBtn.classList.toggle('hidden', !isHost);
  el.waitingHostNote.classList.toggle('hidden', isHost);

  const canStart = app.room.players.length >= 2;
  el.startOnlineBtn.disabled = !canStart;
  el.addOnlineBotBtn.disabled = app.room.players.length >= 4;
  el.removeOnlineBotBtn.disabled = !app.room.players.some((p) => p.isBot);
}

// ---------- Helpers & Event Bindings ----------
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bindEvents() {
  bindMuteButton(el.soundToggle);

  el.tabLocalBtn.addEventListener('click', () => switchTab('local'));
  el.tabOnlineBtn.addEventListener('click', () => switchTab('online'));

  el.countBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      app.localCount = Number(btn.dataset.count);
      renderLocalConfig();
    });
  });

  el.startLocalBtn.addEventListener('click', startLocalMatch);

  el.saveWorkerBtn.addEventListener('click', async () => {
    playClick();
    await refreshServerHealth();
  });
  el.createRoomBtn.addEventListener('click', handleCreateRoom);
  el.joinRoomBtn.addEventListener('click', handleJoinRoom);
  el.leaveRoomBtn.addEventListener('click', leaveOnlineRoom);

  el.copyRoomLinkBtn.addEventListener('click', async () => {
    if (!app.room) return;
    playClick();
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.set('room', app.room.code);
    if (app.workerUrl) shareUrl.searchParams.set('server', app.workerUrl);
    try {
      await navigator.clipboard.writeText(shareUrl.toString());
      el.copyRoomLinkBtn.textContent = '✅ Tersalin!';
      setTimeout(() => {
        el.copyRoomLinkBtn.textContent = '📋 Salin Link';
      }, 1500);
    } catch {
      el.moveLogText.textContent = `Kode room: ${app.room.code}`;
    }
  });

  el.addOnlineBotBtn.addEventListener('click', () => {
    playClick();
    app.socketClient?.send('add_bot');
  });
  el.removeOnlineBotBtn.addEventListener('click', () => {
    playClick();
    app.socketClient?.send('remove_bot');
  });
  el.startOnlineBtn.addEventListener('click', () => {
    playClick();
    app.socketClient?.send('start_game');
  });

  el.restartMatchBtn.addEventListener('click', () => {
    playClick();
    if (app.mode === 'online') {
      app.socketClient?.send('restart_game');
    } else {
      startLocalMatch();
    }
  });

  el.playAgainBtn.addEventListener('click', () => {
    playClick();
    el.winnerModal.classList.add('hidden');
    if (app.mode === 'online') {
      app.socketClient?.send('restart_game');
    } else {
      startLocalMatch();
    }
  });

  const openSetup = () => {
    playClick();
    if (app.mode === 'online' && app.room) {
      if (app.room.hostId === app.playerId) {
        app.socketClient?.send('back_to_lobby');
      } else {
        leaveOnlineRoom();
      }
    } else {
      showSetupView();
    }
  };

  el.winnerSetupBtn.addEventListener('click', openSetup);

  el.rulesBtn.addEventListener('click', () => {
    playClick();
    el.rulesModal.classList.remove('hidden');
  });
  el.closeRulesBtn.addEventListener('click', () => {
    playClick();
    el.rulesModal.classList.add('hidden');
  });
  el.rulesModal.addEventListener('click', (e) => {
    if (e.target === el.rulesModal) el.rulesModal.classList.add('hidden');
  });
}

function bootstrap() {
  initBoardShell();
  renderLocalConfig();
  bindEvents();

  el.onlineNameInput.value = getSavedNickname();
  el.workerUrlInput.value = app.workerUrl;

  const params = new URLSearchParams(window.location.search);
  const roomFromUrl = (params.get('room') || '').trim().toUpperCase();
  if (roomFromUrl) {
    el.roomCodeInput.value = roomFromUrl;
    switchTabSilent('online');
    refreshServerHealth();
  }
}

bootstrap();
