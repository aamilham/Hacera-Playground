export const PITS_PER_SIDE = 6;
export const INITIAL_SEEDS = 4;
export const TOTAL_PITS = 14;
export const SEED_OPTIONS = [3, 4, 5];
export const RULE_MODES = ['standard', 'estafet'];

export function getStoreIndex(player) {
  return player === 0 ? 6 : 13;
}

export function isOwnPit(player, pitIndex) {
  return player === 0
    ? pitIndex >= 0 && pitIndex <= 5
    : pitIndex >= 7 && pitIndex <= 12;
}

export function getPlayerPits(player) {
  return player === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
}

function sumSide(board, player) {
  const start = player === 0 ? 0 : 7;
  let total = 0;
  for (let i = start; i < start + PITS_PER_SIDE; i++) {
    total += board[i];
  }
  return total;
}

export function normalizeSettings(raw = {}) {
  const seeds = Number(raw.initialSeeds);
  return {
    initialSeeds: SEED_OPTIONS.includes(seeds) ? seeds : INITIAL_SEEDS,
    ruleMode: RULE_MODES.includes(raw.ruleMode) ? raw.ruleMode : 'standard',
    goldenPit: Boolean(raw.goldenPit),
    lightningPit: Boolean(raw.lightningPit)
  };
}

function pickSpecialPit(board, excludePits = [], rng = Math.random) {
  const candidates = [];
  for (let i = 0; i < TOTAL_PITS; i++) {
    if (i === 6 || i === 13) continue;
    if (excludePits.includes(i)) continue;
    if (board[i] > 0) candidates.push(i);
  }
  if (candidates.length === 0) return null;
  const pick = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[pick];
}

export function createGameState(options = {}) {
  const settings = normalizeSettings(options);
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const board = new Array(TOTAL_PITS).fill(settings.initialSeeds);
  board[6] = 0;
  board[13] = 0;

  const goldenPitIndex = settings.goldenPit ? pickSpecialPit(board, [], rng) : null;
  const lightningPitIndex = settings.lightningPit
    ? pickSpecialPit(board, goldenPitIndex !== null ? [goldenPitIndex] : [], rng)
    : null;

  return {
    board,
    settings,
    goldenPitIndex,
    lightningPitIndex,
    currentTurn: 0,
    status: 'playing',
    winner: null,
    moveCount: 0,
    lastMove: null
  };
}

export function isValidMove(state, player, pitIndex) {
  if (!state || state.status !== 'playing') return false;
  if (state.currentTurn !== player) return false;
  if (!Number.isInteger(pitIndex) || !isOwnPit(player, pitIndex)) return false;
  return state.board[pitIndex] > 0;
}

export function getLegalMoves(state, player = state.currentTurn) {
  if (!state || state.status !== 'playing' || state.currentTurn !== player) return [];
  return getPlayerPits(player).filter((idx) => state.board[idx] > 0);
}

export function applyMove(state, player, pitIndex) {
  if (!isValidMove(state, player, pitIndex)) {
    return {
      ok: false,
      state,
      sowPath: [],
      sowSteps: [],
      extraTurn: false,
      captured: 0,
      goldenBonus: 0,
      lightningTriggered: false,
      lastIndex: null,
      swept: false
    };
  }

  const settings = normalizeSettings(state.settings);
  const board = state.board.slice();
  const ownStore = getStoreIndex(player);
  const oppStore = getStoreIndex(1 - player);
  const sowPath = [];
  const sowSteps = [];

  let currentStart = pitIndex;
  let idx = pitIndex;
  let laps = 0;

  while (laps < 200) {
    laps += 1;
    let seeds = board[currentStart];
    board[currentStart] = 0;
    sowSteps.push({ type: 'pickup', pit: currentStart });

    idx = currentStart;
    while (seeds > 0) {
      idx = (idx + 1) % TOTAL_PITS;
      if (idx === oppStore) continue;
      board[idx] += 1;
      seeds -= 1;
      sowPath.push(idx);
      sowSteps.push({ type: 'drop', pit: idx });
    }

    // In Estafet (Congklak) mode, keep scooping if last seed lands in a non-empty regular pit
    const canContinueEstafet =
      settings.ruleMode === 'estafet' &&
      idx !== ownStore &&
      board[idx] > 1;

    if (!canContinueEstafet) break;
    currentStart = idx;
  }

  let captured = 0;
  if (isOwnPit(player, idx) && board[idx] === 1) {
    const opposite = 12 - idx;
    if (board[opposite] > 0) {
      captured = board[opposite] + 1;
      board[ownStore] += captured;
      board[idx] = 0;
      board[opposite] = 0;
    }
  }

  let goldenPitIndex = state.goldenPitIndex ?? null;
  let lightningPitIndex = state.lightningPitIndex ?? null;
  let goldenBonus = 0;
  let lightningTriggered = false;

  const deterministicRng = () => ((state.moveCount * 7 + idx + 3) % 13) / 13;

  if (settings.goldenPit && goldenPitIndex !== null && idx === goldenPitIndex) {
    goldenBonus = 2;
    board[ownStore] += goldenBonus;
    goldenPitIndex = pickSpecialPit(
      board,
      lightningPitIndex !== null ? [idx, lightningPitIndex] : [idx],
      deterministicRng
    );
  }

  if (settings.lightningPit && lightningPitIndex !== null && idx === lightningPitIndex) {
    lightningTriggered = true;
    lightningPitIndex = pickSpecialPit(
      board,
      goldenPitIndex !== null ? [idx, goldenPitIndex] : [idx],
      deterministicRng
    );
  }

  const extraTurn = idx === ownStore || lightningTriggered;
  const sum0 = sumSide(board, 0);
  const sum1 = sumSide(board, 1);

  let status = 'playing';
  let winner = null;
  let swept = false;

  if (sum0 === 0 || sum1 === 0) {
    board[6] += sum0;
    board[13] += sum1;
    for (let i = 0; i < PITS_PER_SIDE; i++) {
      board[i] = 0;
      board[i + 7] = 0;
    }
    goldenPitIndex = null;
    lightningPitIndex = null;
    status = 'finished';
    swept = true;
    if (board[6] > board[13]) winner = 0;
    else if (board[13] > board[6]) winner = 1;
    else winner = 'draw';
  }

  const nextTurn = status === 'finished' ? state.currentTurn : (extraTurn ? player : 1 - player);

  return {
    ok: true,
    sowPath,
    sowSteps,
    extraTurn,
    captured,
    goldenBonus,
    lightningTriggered,
    lastIndex: idx,
    swept,
    state: {
      board,
      settings,
      goldenPitIndex,
      lightningPitIndex,
      currentTurn: nextTurn,
      status,
      winner,
      moveCount: state.moveCount + 1,
      lastMove: {
        player,
        pitIndex,
        lastIndex: idx,
        extraTurn,
        captured,
        goldenBonus,
        lightningTriggered
      }
    }
  };
}

function evaluateState(state, botPlayer) {
  const botStore = state.board[getStoreIndex(botPlayer)];
  const oppStore = state.board[getStoreIndex(1 - botPlayer)];
  const storeDiff = botStore - oppStore;

  if (state.status === 'finished') {
    if (state.winner === 'draw') return 0;
    return state.winner === botPlayer ? 10000 + storeDiff : -10000 + storeDiff;
  }

  const sideDiff = sumSide(state.board, botPlayer) - sumSide(state.board, 1 - botPlayer);
  return storeDiff * 10 + sideDiff;
}

function minimax(state, depth, alpha, beta, botPlayer) {
  if (depth === 0 || state.status === 'finished') {
    return evaluateState(state, botPlayer);
  }

  const turn = state.currentTurn;
  const moves = getLegalMoves(state, turn);
  const maximizing = turn === botPlayer;

  if (maximizing) {
    let best = -Infinity;
    for (const pit of moves) {
      const next = applyMove(state, turn, pit).state;
      const score = minimax(next, depth - 1, alpha, beta, botPlayer);
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const pit of moves) {
    const next = applyMove(state, turn, pit).state;
    const score = minimax(next, depth - 1, alpha, beta, botPlayer);
    if (score < best) best = score;
    if (best < beta) beta = best;
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseBotMove(state, botPlayer = 1, depth = 4) {
  const moves = getLegalMoves(state, botPlayer);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (let i = moves.length - 1; i >= 0; i--) {
    const pit = moves[i];
    const next = applyMove(state, botPlayer, pit).state;
    const score = minimax(next, depth - 1, -Infinity, Infinity, botPlayer);
    if (score > bestScore) {
      bestScore = score;
      bestMove = pit;
    }
  }

  return bestMove;
}
