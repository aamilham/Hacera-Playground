import { bindMuteButton, playCapture, playClick, playPlace, playWin } from '/shared/audio.js';
import { applyMove, chooseBotMove, createGameState, isValidMove } from './engine.js';

const SEED_COLORS = ['#FF7A70', '#5AA9FF', '#46C97D', '#FFC847', '#A78BFA', '#FB923C'];
const MAX_VISIBLE_SEEDS = 14;
const SOW_STEP_MS = 95;
const BOT_THINK_MS = 420;

const els = {
  modeBadge: document.getElementById('modeBadge'),
  modeBotBtn: document.getElementById('modeBotBtn'),
  modeLocalBtn: document.getElementById('modeLocalBtn'),
  p0Card: document.getElementById('p0Card'),
  p1Card: document.getElementById('p1Card'),
  p0Score: document.getElementById('p0Score'),
  p1Score: document.getElementById('p1Score'),
  p1Name: document.getElementById('p1Name'),
  storeP1Tag: document.getElementById('storeP1Tag'),
  topSideLabel: document.getElementById('topSideLabel'),
  turnStatus: document.getElementById('turnStatus'),
  eventFeed: document.getElementById('eventFeed'),
  resultBar: document.getElementById('resultBar'),
  resultText: document.getElementById('resultText'),
  playAgainBtn: document.getElementById('playAgainBtn'),
  restartBtn: document.getElementById('restartBtn'),
  rulesBtn: document.getElementById('rulesBtn'),
  rulesModal: document.getElementById('rulesModal'),
  closeRulesBtn: document.getElementById('closeRulesBtn'),
  board: document.getElementById('mancalaBoard'),
  soundToggle: document.getElementById('soundToggle')
};

const pitEls = new Map();
for (const el of els.board.querySelectorAll('[data-pit]')) {
  pitEls.set(Number(el.dataset.pit), el);
}

let mode = 'bot'; // 'bot' | 'local'
let state = createGameState();
let isAnimating = false;
let runToken = 0;

function p1Label() {
  return mode === 'bot' ? 'Bot AI' : 'Pemain 2';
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
      if (!cluster) {
        cluster = document.createElement('div');
        cluster.className = 'seeds-cluster';
        badge = document.createElement('span');
        badge.className = 'pit-count';
        el.append(cluster, badge);
      }
      renderSeeds(cluster, count, idx);
      badge.textContent = String(count);

      const canClick =
        !isAnimating &&
        state.status === 'playing' &&
        !(mode === 'bot' && state.currentTurn === 1) &&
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

function syncHud() {
  const p1 = p1Label();
  els.modeBadge.textContent = mode === 'bot' ? 'Lawan Bot' : '2 Pemain';
  els.p1Name.textContent = p1;
  els.storeP1Tag.textContent = mode === 'bot' ? 'Bot' : 'P2';
  els.topSideLabel.textContent = `◀ Arah tabur ${p1}`;

  els.modeBotBtn.classList.toggle('active', mode === 'bot');
  els.modeLocalBtn.classList.toggle('active', mode === 'local');

  els.p0Card.classList.toggle('active', state.status === 'playing' && state.currentTurn === 0);
  els.p1Card.classList.toggle('active', state.status === 'playing' && state.currentTurn === 1);

  if (state.status === 'finished') {
    els.turnStatus.textContent = 'Permainan Selesai';
    els.resultBar.classList.remove('hidden');
    if (state.winner === 'draw') {
      els.resultText.textContent = `🤝 Seri! Skor sama kuat ${state.board[6]} – ${state.board[13]}`;
    } else {
      const winnerName = state.winner === 0 ? 'Pemain 1' : p1;
      els.resultText.textContent = `🏆 ${winnerName} Menang! (${state.board[6]} – ${state.board[13]})`;
    }
  } else {
    els.resultBar.classList.add('hidden');
    const activeName = state.currentTurn === 0 ? 'Pemain 1' : p1;
    els.turnStatus.textContent =
      mode === 'bot' && state.currentTurn === 1 ? '🤖 Bot sedang berpikir...' : `Giliran ${activeName}`;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function executeTurn(player, pitIndex) {
  if (isAnimating || !isValidMove(state, player, pitIndex)) return;

  const token = runToken;
  const prevBoard = state.board.slice();
  const result = applyMove(state, player, pitIndex);
  if (!result.ok) return;

  isAnimating = true;
  const visualBoard = prevBoard.slice();
  visualBoard[pitIndex] = 0;
  renderBoard(visualBoard, { highlightPit: pitIndex });
  playClick();

  for (const stepIdx of result.sowPath) {
    await wait(SOW_STEP_MS);
    if (token !== runToken) return;
    visualBoard[stepIdx] += 1;
    renderBoard(visualBoard, { highlightPit: stepIdx });
    playPlace();
  }

  await wait(120);
  if (token !== runToken) return;

  state = result.state;
  isAnimating = false;

  const actor = player === 0 ? 'Pemain 1' : p1Label();
  const capturedPits =
    result.captured > 0 ? [result.lastIndex, 12 - result.lastIndex] : [];

  if (result.state.status === 'finished') {
    playWin();
    els.eventFeed.textContent = result.swept
      ? 'Satu sisi kosong! Sisa biji disapu ke lumbung masing-masing.'
      : 'Permainan selesai!';
  } else if (result.captured > 0) {
    playCapture();
    els.eventFeed.textContent = `🎯 ${actor} menangkap +${result.captured} biji!`;
  } else if (result.extraTurn) {
    playPlace();
    els.eventFeed.textContent = `✨ Biji terakhir masuk lumbung — ${actor} dapat giliran tambahan!`;
  } else {
    els.eventFeed.textContent = `${actor} menabur biji. Sekarang giliran ${state.currentTurn === 0 ? 'Pemain 1' : p1Label()}.`;
  }

  syncHud();
  renderBoard(state.board, { capturedPits });
  scheduleBotIfNeeded(token);
}

async function scheduleBotIfNeeded(token) {
  if (mode !== 'bot' || state.status !== 'playing' || state.currentTurn !== 1) return;
  await wait(BOT_THINK_MS);
  if (token !== runToken || mode !== 'bot' || state.status !== 'playing' || state.currentTurn !== 1) return;
  const move = chooseBotMove(state, 1);
  if (move !== null) {
    executeTurn(1, move);
  }
}

function resetGame(nextMode = mode) {
  runToken += 1;
  mode = nextMode;
  isAnimating = false;
  state = createGameState();
  els.eventFeed.textContent = 'Pilih salah satu lubangmu di baris bawah untuk menabur biji!';
  syncHud();
  renderBoard(state.board);
}

els.board.addEventListener('click', (event) => {
  const pitBtn = event.target.closest('button.pit[data-pit]');
  if (!pitBtn) return;
  const pitIndex = Number(pitBtn.dataset.pit);
  if (mode === 'bot' && state.currentTurn === 1) return;
  executeTurn(state.currentTurn, pitIndex);
});

els.modeBotBtn.addEventListener('click', () => {
  if (mode === 'bot') return;
  playClick();
  resetGame('bot');
});

els.modeLocalBtn.addEventListener('click', () => {
  if (mode === 'local') return;
  playClick();
  resetGame('local');
});

els.restartBtn.addEventListener('click', () => {
  playClick();
  resetGame(mode);
});

els.playAgainBtn.addEventListener('click', () => {
  playClick();
  resetGame(mode);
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
resetGame('bot');
