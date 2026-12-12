export const PITS_PER_SIDE = 6;
export const INITIAL_SEEDS = 4;
export const TOTAL_PITS = 14;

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

export function createGameState({ initialSeeds = INITIAL_SEEDS } = {}) {
  const board = new Array(TOTAL_PITS).fill(initialSeeds);
  board[6] = 0;
  board[13] = 0;

  return {
    board,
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
    return { ok: false, state, sowPath: [], extraTurn: false, captured: 0, lastIndex: null, swept: false };
  }

  const board = state.board.slice();
  let seeds = board[pitIndex];
  board[pitIndex] = 0;

  const ownStore = getStoreIndex(player);
  const oppStore = getStoreIndex(1 - player);
  const sowPath = [];

  let idx = pitIndex;
  while (seeds > 0) {
    idx = (idx + 1) % TOTAL_PITS;
    if (idx === oppStore) continue;
    board[idx] += 1;
    seeds -= 1;
    sowPath.push(idx);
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

  const extraTurn = idx === ownStore;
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
    extraTurn,
    captured,
    lastIndex: idx,
    swept,
    state: {
      board,
      currentTurn: nextTurn,
      status,
      winner,
      moveCount: state.moveCount + 1,
      lastMove: { player, pitIndex, lastIndex: idx, extraTurn, captured }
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

  // Iterate from pit closest to store for better pruning on extra-turn moves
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
