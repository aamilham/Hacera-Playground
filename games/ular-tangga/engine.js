// Ular Tangga Ceria — engine murni (tanpa DOM/jaringan), dipakai klien dan Worker.
// Semua fungsi mengembalikan state baru; acak diberikan lewat parameter `rng`.

export const BOARD_SIZE = 100;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const MAX_CARDS = 2;
export const TRAP_PUSHBACK = 8;
export const LADDER_CARD_STEPS = 3;

export const LADDERS = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92 };
export const SNAKES = { 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };
export const STARS = [9, 16, 22, 30, 37, 47, 57, 61, 71, 79, 85, 94];

export const CARD_TYPES = ['dadu', 'perisai', 'tangga', 'tukar', 'jebakan'];
export const CARD_INFO = {
  dadu: { icon: '🎯', name: 'Dadu Pilihan', desc: 'Pilih hasil dadu 1–6 (menggantikan lemparan).' },
  perisai: { icon: '🛡️', name: 'Perisai', desc: 'Kebal dari 1 gigitan ular atau jebakan.' },
  tangga: { icon: '🪜', name: 'Tangga Darurat', desc: 'Langsung maju 3 petak.' },
  tukar: { icon: '🔄', name: 'Tukar Posisi', desc: 'Tukar tempat dengan lawan terdepan (harus di depanmu).' },
  jebakan: { icon: '🐍', name: 'Ular Jebakan', desc: `Pasang jebakan di petakmu. Lawan yang mendarat di sini mundur ${TRAP_PUSHBACK} petak.` }
};

const randInt = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));

export function createGameState({ players = 2 } = {}) {
  const n = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.floor(Number(players)) || MIN_PLAYERS));
  return {
    playerCount: n,
    positions: new Array(n).fill(0),
    cards: Array.from({ length: n }, () => []),
    shields: new Array(n).fill(false),
    traps: [], // { square, owner }
    currentTurn: 0,
    cardUsed: false, // maksimal 1 kartu per giliran
    status: 'playing',
    winner: null,
    moveCount: 0
  };
}

function isTrapSquareValid(state, square) {
  return (
    square > 0 &&
    square < BOARD_SIZE &&
    !SNAKES[square] &&
    !LADDERS[square] &&
    !STARS.includes(square) &&
    !state.traps.some((t) => t.square === square)
  );
}

function leaderAhead(state, p) {
  let best = -1;
  state.positions.forEach((pos, i) => {
    if (i !== p && pos > state.positions[p] && (best === -1 || pos > state.positions[best])) best = i;
  });
  return best;
}

export function canUseCard(state, p, card) {
  if (!state || state.status !== 'playing' || state.currentTurn !== p || state.cardUsed) return false;
  if (!state.cards[p]?.includes(card)) return false;
  const pos = state.positions[p];
  switch (card) {
    case 'dadu': return true;
    case 'perisai': return !state.shields[p];
    case 'tangga': return pos + LADDER_CARD_STEPS <= BOARD_SIZE;
    case 'tukar': return leaderAhead(state, p) !== -1;
    case 'jebakan': return isTrapSquareValid(state, pos) && !state.traps.some((t) => t.owner === p && t.square === pos);
    default: return false;
  }
}

// Gerakkan pemain `steps` petak (memantul di petak 100), lalu selesaikan efek pendaratan.
function moveBy(s, p, steps, rng, events) {
  const from = s.positions[p];
  const path = [];
  for (let i = 1; i <= steps; i++) {
    const sq = from + i;
    path.push(sq > BOARD_SIZE ? 2 * BOARD_SIZE - sq : sq);
  }
  const to = path[path.length - 1];
  s.positions[p] = to;
  events.push({ type: 'move', player: p, from, to, path });

  if (to === BOARD_SIZE) {
    s.status = 'finished';
    s.winner = p;
    events.push({ type: 'win', player: p });
    return;
  }
  resolveLanding(s, p, to, rng, events);
}

function resolveLanding(s, p, sq, rng, events) {
  const trapIdx = s.traps.findIndex((t) => t.square === sq && t.owner !== p);
  if (trapIdx !== -1) {
    const [trap] = s.traps.splice(trapIdx, 1);
    if (s.shields[p]) {
      s.shields[p] = false;
      events.push({ type: 'shield_block', player: p, square: sq, source: 'trap' });
    } else {
      const to = Math.max(1, sq - TRAP_PUSHBACK);
      s.positions[p] = to;
      events.push({ type: 'trap_hit', player: p, from: sq, to, owner: trap.owner });
    }
    return;
  }

  if (SNAKES[sq]) {
    if (s.shields[p]) {
      s.shields[p] = false;
      events.push({ type: 'shield_block', player: p, square: sq, source: 'snake' });
    } else {
      s.positions[p] = SNAKES[sq];
      events.push({ type: 'snake', player: p, from: sq, to: SNAKES[sq] });
    }
    return;
  }

  if (LADDERS[sq]) {
    s.positions[p] = LADDERS[sq];
    events.push({ type: 'ladder', player: p, from: sq, to: LADDERS[sq] });
    return;
  }

  if (STARS.includes(sq)) {
    if (s.cards[p].length >= MAX_CARDS) {
      events.push({ type: 'card_full', player: p });
    } else {
      const card = CARD_TYPES[randInt(rng, CARD_TYPES.length)];
      s.cards[p].push(card);
      events.push({ type: 'card_gain', player: p, card });
    }
  }
}

function endTurn(s) {
  s.currentTurn = (s.currentTurn + 1) % s.playerCount;
  s.cardUsed = false;
}

export function skipTurn(state) {
  if (state.status !== 'playing') return state;
  const s = structuredClone(state);
  endTurn(s);
  return s;
}

export function applyRoll(state, p, rng = Math.random) {
  if (!state || state.status !== 'playing') return { ok: false, error: 'Permainan belum berjalan.' };
  if (state.currentTurn !== p) return { ok: false, error: 'Bukan giliranmu.' };

  const s = structuredClone(state);
  const events = [];
  const value = 1 + randInt(rng, 6);
  events.push({ type: 'roll', player: p, value });
  moveBy(s, p, value, rng, events);
  s.moveCount += 1;

  if (s.status === 'playing') {
    if (value === 6) {
      s.cardUsed = false;
      events.push({ type: 'extra_turn', player: p });
    } else {
      endTurn(s);
    }
  }
  return { ok: true, state: s, events };
}

export function applyCard(state, p, card, value, rng = Math.random) {
  if (!state || state.status !== 'playing') return { ok: false, error: 'Permainan belum berjalan.' };
  if (state.currentTurn !== p) return { ok: false, error: 'Bukan giliranmu.' };
  if (state.cardUsed) return { ok: false, error: 'Maksimal 1 kartu per giliran.' };
  if (!canUseCard(state, p, card)) return { ok: false, error: 'Kartu tidak bisa dipakai sekarang.' };
  if (card === 'dadu' && !(Number.isInteger(value) && value >= 1 && value <= 6)) {
    return { ok: false, error: 'Pilih angka dadu 1–6.' };
  }

  const s = structuredClone(state);
  const events = [{ type: 'card_use', player: p, card }];
  s.cards[p].splice(s.cards[p].indexOf(card), 1);
  s.cardUsed = true;

  switch (card) {
    case 'dadu':
      events.push({ type: 'roll', player: p, value, viaCard: true });
      moveBy(s, p, value, rng, events);
      s.moveCount += 1;
      if (s.status === 'playing') endTurn(s); // pilihan sendiri: tidak dapat giliran tambahan dari angka 6
      break;
    case 'perisai':
      s.shields[p] = true;
      events.push({ type: 'shield_on', player: p });
      break;
    case 'tangga':
      moveBy(s, p, LADDER_CARD_STEPS, rng, events);
      break;
    case 'tukar': {
      const target = leaderAhead(state, p);
      const from = s.positions[p];
      const to = s.positions[target];
      s.positions[p] = to;
      s.positions[target] = from;
      events.push({ type: 'swap', player: p, with: target, from, to });
      break;
    }
    case 'jebakan': {
      const square = s.positions[p];
      s.traps = s.traps.filter((t) => t.owner !== p); // maksimal 1 jebakan aktif per pemain
      s.traps.push({ square, owner: p });
      events.push({ type: 'trap_set', player: p, square });
      break;
    }
  }
  return { ok: true, state: s, events };
}

// action: { type: 'roll' } | { type: 'card', card, value? }
export function applyAction(state, p, action, rng = Math.random) {
  if (action?.type === 'roll') return applyRoll(state, p, rng);
  if (action?.type === 'card') return applyCard(state, p, action.card, action.value, rng);
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

// ---------- Bot ----------
function score(s, p) {
  if (s.winner === p) return 1000;
  return s.positions[p] + 4 * s.cards[p].length + (s.shields[p] ? 5 : 0);
}

export function chooseBotAction(state, p) {
  const roll = { type: 'roll' };
  if (!state || state.status !== 'playing' || state.currentTurn !== p || state.cardUsed) return roll;

  const pos = state.positions[p];
  const now = score(state, p);
  const gainOf = (action) => {
    const res = applyAction(state, p, action, () => 0);
    return res.ok ? score(res.state, p) - now : -Infinity;
  };

  // Kartu yang hasilnya langsung terukur: pakai bila untungnya jelas.
  let best = null;
  let bestGain = 0;
  if (canUseCard(state, p, 'dadu')) {
    for (let v = 1; v <= 6; v++) {
      const gain = gainOf({ type: 'card', card: 'dadu', value: v });
      if (gain >= 10 && gain > bestGain) { best = { type: 'card', card: 'dadu', value: v }; bestGain = gain; }
    }
  }
  if (canUseCard(state, p, 'tangga')) {
    const gain = gainOf({ type: 'card', card: 'tangga' });
    if (gain >= 8 && gain > bestGain) { best = { type: 'card', card: 'tangga' }; bestGain = gain; }
  }
  if (canUseCard(state, p, 'tukar')) {
    const gain = gainOf({ type: 'card', card: 'tukar' });
    if (gain >= 12 && gain > bestGain) { best = { type: 'card', card: 'tukar' }; bestGain = gain; }
  }
  if (best) return best;

  // Kartu defensif/jebakan: pakai berdasarkan situasi.
  if (canUseCard(state, p, 'perisai')) {
    const snakeAhead = Object.keys(SNAKES).some((h) => Number(h) > pos && Number(h) <= pos + 6);
    if (snakeAhead) return { type: 'card', card: 'perisai' };
  }
  if (canUseCard(state, p, 'jebakan')) {
    const chaser = state.positions.some((o, i) => i !== p && pos - o >= 1 && pos - o <= 11);
    if (chaser) return { type: 'card', card: 'jebakan' };
  }
  return roll;
}
