/**
 * Pure game engine for Perang Titik (7x7 chain-reaction strategy game).
 * Shared by the browser client, Node unit tests, and Cloudflare Durable Object.
 */

export const BOARD_SIZE = 7;
export const EXPLOSION_THRESHOLD = 4;
export const MAX_WAVES = 250;

export const ROW_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
export const COL_LABELS = ['1', '2', '3', '4', '5', '6', '7'];

export const PLAYER_PALETTE = [
  { name: 'Merah Stroberi', color: '#FF6B6B', soft: '#FFE3E3', border: '#E04F5F', dark: '#B83242' },
  { name: 'Biru Langit', color: '#4D96FF', soft: '#DFEEFF', border: '#2D76DF', dark: '#1D56B3' },
  { name: 'Hijau Mint', color: '#38C172', soft: '#DCFCE7', border: '#249D57', dark: '#187740' },
  { name: 'Kuning Madu', color: '#FFB703', soft: '#FFF3C4', border: '#D99200', dark: '#A66C00' }
];

const DIRECTIONS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

/**
 * Returns clockwise corner coordinates [row, col] for 2..4 players:
 * A1 -> A7 -> G7 -> G1.
 */
export function getStartingCorners(playerCount) {
  const clockwise = [
    [0, 0],
    [0, BOARD_SIZE - 1],
    [BOARD_SIZE - 1, BOARD_SIZE - 1],
    [BOARD_SIZE - 1, 0]
  ];
  return clockwise.slice(0, playerCount);
}

export function formatCoord(row, col) {
  return `${ROW_LABELS[row]}${COL_LABELS[col]}`;
}

export function cloneBoard(board) {
  return board.map((row) => row.map((cell) => ({ owner: cell.owner, dots: cell.dots })));
}

export function computePlayerStats(board, players) {
  const dots = new Array(players.length).fill(0);
  const cells = new Array(players.length).fill(0);

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      if (cell.owner !== null && cell.dots > 0) {
        dots[cell.owner] += cell.dots;
        cells[cell.owner] += 1;
      }
    }
  }

  return players.map((p, idx) => ({
    ...p,
    dots: dots[idx],
    cells: cells[idx],
    eliminated: dots[idx] === 0
  }));
}

/**
 * Creates a fresh Perang Titik match state for 2 to 4 players.
 * Each item in playerConfigs: { id?, name?, isBot? }
 */
export function createGameState(playerConfigs, { placement = false } = {}) {
  if (!Array.isArray(playerConfigs) || playerConfigs.length < 2 || playerConfigs.length > 4) {
    throw new Error('Perang Titik membutuhkan 2 sampai 4 pemain.');
  }

  const board = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => ({ owner: null, dots: 0 }))
  );

  const corners = getStartingCorners(playerConfigs.length);
  const players = playerConfigs.map((cfg, index) => {
    const palette = PLAYER_PALETTE[index];
    const [r, c] = corners[index];
    if (!placement) board[r][c] = { owner: index, dots: 1 };
    return {
      index,
      id: cfg.id ?? `p${index + 1}`,
      name: (cfg.name && String(cfg.name).trim()) || `Pemain ${index + 1}`,
      isBot: Boolean(cfg.isBot),
      color: palette.color,
      soft: palette.soft,
      border: palette.border,
      dark: palette.dark,
      dots: placement ? 0 : 1,
      cells: placement ? 0 : 1,
      eliminated: false
    };
  });

  return {
    board,
    players,
    currentTurn: 0,
    turnNumber: 1,
    status: placement ? 'placing' : 'playing',
    winner: null,
    lastMove: null
  };
}

export function isValidMove(state, playerIndex, row, col) {
  if (!state || (state.status !== 'playing' && state.status !== 'placing')) return false;
  if (state.currentTurn !== playerIndex) return false;
  const player = state.players[playerIndex];
  if (!player || player.eliminated) return false;
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return false;
  if (state.status === 'placing') return state.board[row][col].owner === null;
  return state.board[row][col].owner === playerIndex;
}

function getAlivePlayerIndices(players) {
  const alive = [];
  for (let i = 0; i < players.length; i++) {
    if (!players[i].eliminated) alive.push(i);
  }
  return alive;
}

function findNextTurnIndex(players, currentIndex) {
  for (let offset = 1; offset <= players.length; offset++) {
    const candidate = (currentIndex + offset) % players.length;
    if (!players[candidate].eliminated) {
      return candidate;
    }
  }
  return currentIndex;
}

/**
 * Applies a player's move and resolves all chain-reaction waves.
 * Returns { ok, error?, state, waves } without mutating the input state.
 */
export function applyMove(state, playerIndex, row, col) {
  if (!isValidMove(state, playerIndex, row, col)) {
    return { ok: false, error: 'Langkah tidak valid. Pilih kotak milikmu saat giliranmu.' };
  }

  if (state.status === 'placing') {
    // Starting phase: each player picks one empty square, in turn order.
    const board = cloneBoard(state.board);
    board[row][col] = { owner: playerIndex, dots: 1 };
    const done = playerIndex === state.players.length - 1;
    // Players yet to place have 0 dots but must not count as eliminated.
    const players = computePlayerStats(board, state.players).map((p) => ({ ...p, eliminated: false }));
    return {
      ok: true,
      waves: [],
      state: {
        ...state,
        board,
        players,
        currentTurn: done ? 0 : playerIndex + 1,
        status: done ? 'playing' : 'placing',
        lastMove: { playerIndex, row, col, coord: formatCoord(row, col), wavesCount: 0 }
      }
    };
  }

  const board = cloneBoard(state.board);
  board[row][col].dots += 1;

  const waves = [];
  let players = computePlayerStats(board, state.players);
  let waveCount = 0;

  while (waveCount < MAX_WAVES) {
    const exploding = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[r][c].dots >= EXPLOSION_THRESHOLD) {
          exploding.push({ row: r, col: c, owner: board[r][c].owner });
        }
      }
    }

    if (exploding.length === 0) break;

    waveCount += 1;
    const transfers = [];
    const capturedCells = [];

    for (const source of exploding) {
      const { row: sr, col: sc, owner } = source;
      board[sr][sc].dots -= EXPLOSION_THRESHOLD;
      if (board[sr][sc].dots <= 0) {
        board[sr][sc].dots = 0;
        board[sr][sc].owner = null;
      }

      for (const [dr, dc] of DIRECTIONS) {
        const nr = sr + dr;
        const nc = sc + dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;

        const target = board[nr][nc];
        const previousOwner = target.owner;
        const wasOpponent = previousOwner !== null && previousOwner !== owner;

        target.owner = owner;
        target.dots += 1;

        transfers.push({
          fromRow: sr,
          fromCol: sc,
          toRow: nr,
          toCol: nc,
          owner,
          captured: wasOpponent
        });

        if (wasOpponent) {
          capturedCells.push({ row: nr, col: nc, fromOwner: previousOwner, toOwner: owner });
        }
      }
    }

    players = computePlayerStats(board, players);
    waves.push({
      wave: waveCount,
      exploded: exploding.map((e) => ({ row: e.row, col: e.col, owner: e.owner })),
      transfers,
      capturedCells,
      board: cloneBoard(board),
      players: players.map((p) => ({ ...p }))
    });

    const aliveAfterWave = getAlivePlayerIndices(players);
    if (aliveAfterWave.length <= 1) {
      break;
    }
  }

  players = computePlayerStats(board, players);
  const alive = getAlivePlayerIndices(players);

  const isFinished = alive.length <= 1;
  const winner = isFinished && alive.length === 1 ? alive[0] : null;
  const nextTurn = isFinished ? playerIndex : findNextTurnIndex(players, playerIndex);

  const nextState = {
    board,
    players,
    currentTurn: nextTurn,
    turnNumber: state.turnNumber + (isFinished ? 0 : 1),
    status: isFinished ? 'finished' : 'playing',
    winner,
    lastMove: {
      playerIndex,
      row,
      col,
      coord: formatCoord(row, col),
      wavesCount: waves.length
    }
  };

  return { ok: true, state: nextState, waves };
}

/**
 * Selects a tactical move [row, col] for a Bot AI player.
 */
export function chooseBotMove(state, botIndex, rng = Math.random) {
  if (!state || (state.status !== 'playing' && state.status !== 'placing') || state.currentTurn !== botIndex) {
    return null;
  }

  if (state.status === 'placing') {
    // Pick the empty square farthest from already placed dots (random tie-break).
    let best = null;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (state.board[r][c].owner !== null) continue;
        let near = BOARD_SIZE * 2;
        for (let rr = 0; rr < BOARD_SIZE; rr++) {
          for (let cc = 0; cc < BOARD_SIZE; cc++) {
            if (state.board[rr][cc].owner !== null) near = Math.min(near, Math.abs(rr - r) + Math.abs(cc - c));
          }
        }
        const score = near + rng();
        if (!best || score > best.score) best = { row: r, col: c, score };
      }
    }
    return best && { row: best.row, col: best.col };
  }

  const candidates = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = state.board[r][c];
      if (cell.owner !== botIndex) continue;

      let score = cell.dots * 6;
      let adjacentEnemies = 0;
      let adjacentEnemyDots = 0;
      let adjacentReadyEnemy = false;

      for (const [dr, dc] of DIRECTIONS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
        const neighbor = state.board[nr][nc];
        if (neighbor.owner !== null && neighbor.owner !== botIndex) {
          adjacentEnemies += 1;
          adjacentEnemyDots += neighbor.dots;
          if (neighbor.dots >= EXPLOSION_THRESHOLD - 1) {
            adjacentReadyEnemy = true;
          }
        }
      }

      // Strongly prioritize exploding into enemy cells (captures all their dots!)
      if (cell.dots === EXPLOSION_THRESHOLD - 1) {
        score += 35 + adjacentEnemyDots * 22 + adjacentEnemies * 10;
      } else if (adjacentReadyEnemy && cell.dots >= 2) {
        score += 18 + adjacentEnemyDots * 5;
      } else {
        score += adjacentEnemies * 4 + adjacentEnemyDots * 2;
      }

      // Slight preference toward center/interior over edges when building up
      const centerDist = Math.abs(r - 3) + Math.abs(c - 3);
      score += (6 - centerDist) * 0.5;
      score += rng() * 2;

      candidates.push({ row: r, col: c, score });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { row: candidates[0].row, col: candidates[0].col };
}
