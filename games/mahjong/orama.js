// The competitive mode: "Peraturan Poin 108" of PB ORAMA, championship version 2026. Pure JavaScript, no I/O.
// Sources: https://majiang.id/aturan/olahraga-orama/ (rules and 35 rows) and https://tilerank.id/aturan/orama-108-tanpa-minimum (second source).
import { KINDS, countOf, distPairs, distSets, isFlower, suitOf, waits } from './engine.js';

export const GAMES = 8; // games in a match: 4 with the table wind east, then 4 with south
export const MIN = { pemula: 0, lanjutan: 5 }; // points that a winning hand needs
export const TIMES = { self: 8, other: 6 }; // the points of the hand x 8 (own draw) or x 6 (discard)

// Number of the row in the official table: name, points with a joker, points without a joker, and an explanation for the page.
export const ROWS = {
  1: ['4 Deret Urut', 2, 2, '4 urutan. Pasangannya bukan naga, angin meja, atau angin kursimu'],
  2: ['4 Trio', 3, 3, '4 kembaran. Kong juga dihitung'],
  3: ['Setengah Seragam', 3, 3, 'Satu jenis angka, ditambah angin atau naga'],
  4: ['Urutan Lengkap', 3, 3, '1 sampai 9 dari satu jenis, jadi 3 urutan'],
  5: ['Campuran Terminal', 3, 3, 'Cuma angka 1 dan 9, ditambah angin atau naga'],
  6: ['Tiga Surat Kecil', 3, 3, '2 kembaran naga dan 1 pasang naga'],
  7: ['Tujuh Pasangan', 10, 20, '7 pasang. 4 ubin sama dihitung 2 pasang'],
  8: ['Seragam Lengkap', 15, 25, 'Semua ubin satu jenis angka'],
  9: ['Tiga Surat Besar', 20, 30, 'Kembaran dari ketiga naga'],
  10: ['Semua Angin/Surat', 20, 30, 'Cuma angin dan naga'],
  11: ['Semua Terminal', 20, 30, 'Cuma angka 1 dan 9'],
  12: ['Empat Angin Kecil', 25, 35, '3 kembaran angin dan 1 pasang angin'],
  13: ['Empat Angin Besar', 30, 40, 'Kembaran dari keempat angin'],
  14: ['13 Pusaka', 30, 40, '1 dan 9 semua jenis, semua angin, semua naga, dan 1 kembarannya'],
  15: ['9 Pintu', 30, 40, '1112345678999 satu jenis, ditambah 1 ubin jenis itu'],
  16: ['Semua Kuartet', 40, 50, '4 Kong'],
  17: ['Menang Sendiri', 1, 1, 'Ubin terakhir ditarik sendiri'],
  18: ['Tangan Tertutup', 1, 1, 'Nggak pernah ambil buangan, kecuali ubin terakhir'],
  19: ['Menang dari Dinding Seluruhnya', 3, 3, 'Semua ubin ditarik sendiri'],
  20: ['Trio Surat Merah', 2, 2, 'Kembaran Naga Merah'],
  21: ['Trio Surat Lainnya', 1, 1, 'Kembaran Naga Hijau atau Naga Putih'],
  22: ['Trio Angin Meja', 1, 1, 'Kembaran angin meja'],
  23: ['Trio Angin Duduk', 1, 1, 'Kembaran angin kursimu'],
  24: ['Pasangan 2 atau 8', 1, 1, 'Pasangannya angka 2 atau 8'],
  25: ['Setiap Joker', 1, 1, 'Tiap joker di tangan'],
  26: ['Tanpa Joker', 2, 2, 'Nggak ada joker di tangan'],
  27: ['Pasangan Joker', 10, 10, '2 joker jadi pasangan'],
  28: ['Trio Joker', 20, 20, '3 joker jadi kembaran'],
  29: ['4 Joker', 10, 10, 'Pegang 4 joker: boleh langsung menang di giliranmu'],
  30: ['Bunga Merah', 1, 1, 'Tiap bunga dengan angka merah'],
  31: ['Bunga Kursi', 1, 1, 'Nomor bunga sama dengan nomor kursimu'],
  32: ['4 Bunga Hitam', 3, 3, 'Semua bunga dengan angka hitam'],
  33: ['4 Bunga Merah', 7, 7, 'Semua bunga dengan angka merah'],
  34: ['8 Bunga Lengkap', 10, 10, 'Semua bunga: boleh langsung menang di giliranmu'],
  35: ['Tanpa Bunga, Surat, Angin', 2, 2, 'Nggak dapat bunga, dan nggak ada angin atau naga']
};

export const isRed = (t) => t >= 38; // the seasons have red numbers, the flowers have black numbers
const isWind = (t) => t >= 27 && t < 31, isDragon = (t) => t >= 31 && t < 34, isEnd = (t) => t < 27 && (t % 9 === 0 || t % 9 === 8);
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

/** The joker tiles for an open marker tile: the next tile of the same kind. A red flower makes the black flowers jokers, and a black flower the red ones. */
export function jokersOf(mark) {
  if (isFlower(mark)) return isRed(mark) ? [34, 35, 36, 37] : [38, 39, 40, 41];
  if (mark < 27) return [suitOf(mark) * 9 + ((mark % 9) + 1) % 9];
  return [isWind(mark) ? 27 + ((mark - 26) % 4) : 31 + ((mark - 30) % 3)];
}

/** What the rules need to know about the player of this view: see oramaScore. */
export const contextOf = (view) => ({ jokers: view.joker?.tiles || [], flowers: view.players[view.you].flowers, seat: (view.you - view.first + 4) % 4, table: view.wind });

const split = (hand, jokers) => [countOf(hand.filter((t) => !jokers.includes(t))), hand.filter((t) => jokers.includes(t))];
const orphans = (c) => (c.some((n, t) => n && !ORPHANS.includes(t)) ? 99 : 13 - ORPHANS.filter((t) => c[t]).length - (ORPHANS.some((t) => c[t] > 1) ? 1 : 0));

/** Distance to a complete hand (see engine.js). Each joker is the best missing tile. c: the tiles that are not jokers. j: number of jokers. */
export const oramaDistance = (c, melds, j) => Math.min(distSets(c, melds), distPairs(c, melds), melds ? 99 : orphans(c)) - j;

// All ways to split the tiles in sets and a pair. Jokers fill the gaps. A group: { k: run | set | pair, t: its lowest tile, n: the real tiles }. t is null when all tiles are jokers.
// Each group takes all real tiles that fit. A joker in the place of a tile that the hand has never gives more points.
// Groups with the same lowest real tile come in one order only: pair, trio, run. So no split comes 2 times. last: [this tile, place in the order]
function splits(c, j, sets, found, groups = [], pair = false, last = [-1, 0]) {
  const t = c.findIndex((n) => n > 0);
  if (t < 0) return found.push([...groups, ...Array(sets).fill({ k: 'set', t: null, n: [] }), ...(pair ? [] : [{ k: 'pair', t: null, n: [] }])]);
  const use = (k, low, all) => {
    const place = k === 'pair' ? 0 : k === 'set' ? 1 : 2 + t - low; if (last[0] === t && place < last[1]) return;
    const n = []; for (const x of all) if (c[x]) { c[x]--; n.push(x); }
    if (all.length - n.length <= j) splits(c, j - all.length + n.length, k === 'pair' ? sets : sets - 1, found, [...groups, { k, t: low, n }], pair || k === 'pair', [t, place]);
    for (const x of n) c[x]++;
  };
  if (!pair) use('pair', t, [t, t]);
  if (!sets) return;
  use('set', t, [t, t, t]);
  if (t < 27) for (let low = Math.max(t - 2, suitOf(t) * 9); low <= t && low % 9 < 7; low++) use('run', low, [low, low + 1, low + 2]);
}

// 9 gates: 1112345678999 and 1 more tile. A pair or a trio of jokers can only stand for one kind of tile.
function nineGates(groups) {
  const c = Array(9).fill(0), free = groups.find((g) => g.t === null);
  for (const g of groups) if (g.t !== null) for (const x of g.k === 'run' ? [0, 1, 2] : g.k === 'set' ? [0, 0, 0] : [0, 0]) c[g.t % 9 + x]++;
  const less = [3, 1, 1, 1, 1, 1, 1, 1, 3].map((n, i) => n - c[i]).filter((n) => n > 0);
  return !less.length || (less.length === 1 && less[0] <= (!free ? 0 : free.k === 'set' ? 3 : 2));
}

/** The rows for the open flowers: [number of the row, how many times] */
export function flowerRows(flowers, seat) {
  const red = flowers.filter(isRed).length, black = flowers.length - red;
  if (red + black === 8) return [[34, 1]];
  return [red === 4 ? [33, 1] : [30, red], [32, black === 4 ? 1 : 0], [31, red === 4 || black === 4 ? 0 : flowers.filter((t) => (t - 34) % 4 === seat).length]];
}

// The rows that come from the tiles. kind: sets | pairs | orphans | none (4 jokers or 8 flowers without a complete hand)
function rowsOf(kind, groups, { flowers, seat, table, self }, closed, j) {
  const rows = [], add = (no, n = 1) => n && rows.push({ no, n, points: ROWS[no][j ? 1 : 2] * n }), has = (no) => rows.some((r) => r.no === no);
  const tiles = groups.flatMap((g) => (g.t === null ? [] : g.k === 'run' ? [g.t, g.t + 1, g.t + 2] : [g.t])), honors = tiles.some((t) => t >= 27), numbers = tiles.filter((t) => t < 27);
  const one = new Set(numbers.map(suitOf)).size === 1, ends = numbers.every(isEnd);
  const sets = groups.filter((g) => g.k !== 'pair'), pair = groups.find((g) => g.k === 'pair')?.t ?? null, trios = sets.filter((g) => g.k === 'set'), trio = (t) => trios.filter((g) => g.t === t).length;
  if (kind === 'orphans') add(14);
  if (kind === 'pairs') add(7);
  // A pair or a trio of jokers has no face. It can only complete the big rows of dragons and winds.
  const pairJ = groups.some((g) => g.t === null && g.k === 'pair'), trioJ = trios.some((g) => g.t === null);
  if (kind === 'sets') {
    const winds = trios.filter((g) => g.t !== null && isWind(g.t)).length, dragons = trios.filter((g) => g.t !== null && isDragon(g.t)).length;
    if (sets.every((g) => g.four)) add(16);
    const size = (n, all, is) => (n + trioJ >= all ? 2 : n + trioJ === all - 1 && (pairJ || is(pair)) ? 1 : 0), w = size(winds, 4, isWind), d = size(dragons, 3, isDragon); // 2: big, 1: small
    if (w) add(w === 2 ? 13 : 12);
    if (d) add(d === 2 ? 9 : 6);
    if (one && !honors && !groups.some((g) => g.open) && nineGates(groups)) add(15);
    for (const s of [0, 9, 18]) if ([0, 3, 6].every((d) => sets.some((g) => g.k === 'run' && g.t === s + d))) add(4);
    if (sets.every((g) => g.k === 'run') && (pair === null || !(isDragon(pair) || pair === 27 + table || pair === 27 + seat))) add(1);
  }
  if (kind === 'sets' || kind === 'pairs') {
    if (one) { if (honors) add(3); else if (!has(15)) add(8); }
    if (honors && !numbers.length) add(10);
    if (numbers.length && ends) add(honors ? 5 : 11);
  }
  if (kind === 'sets') {
    if (trios.length === 4 && ![10, 13, 16].some(has)) add(2);
    if (!has(9) && !has(10)) { add(20, trio(31)); add(21, trio(32) + trio(33)); }
    if (![10, 12, 13].some(has)) { add(22, trio(27 + table)); add(23, trio(27 + seat)); }
    if (pair !== null && pair < 27 && (pair % 9 === 1 || pair % 9 === 7)) add(24);
  }
  if (self && closed) add(19); else { if (self) add(17); if (closed) add(18); }
  if (j === 4) add(29);
  if (pairJ) add(27);
  if (trioJ) add(28);
  if (j && j < 4 && !pairJ && !trioJ && kind !== 'none') add(25, j);
  if (!j && (kind === 'sets' || kind === 'orphans')) add(26);
  for (const [no, n] of flowerRows(flowers, seat)) add(no, n);
  if (!flowers.length && !honors && kind !== 'none' && kind !== 'orphans') add(35);
  return rows.sort((a, b) => a.no - b.no);
}

/**
 * The points of a winning hand, or null when the hand does not win. It takes the way with the most points.
 * hand: the tiles that are not in a set on the table, with the winning tile. melds: the sets on the table, as in room.js.
 * jokers: the joker tiles. flowers: the open flowers. seat, table: 0 east, 1 south, 2 west, 3 north. self: the winning tile comes from the wall.
 * Returns { points, rows: [{ no, n, points }], groups: the tiles of the hand in groups }. no: see ROWS. n: how many times.
 */
export function oramaScore(hand, melds, context) {
  const { jokers, flowers, self } = context, [c, wild] = split(hand, jokers), j = wild.length, closed = melds.every((m) => m.closed), full = hand.length === 14 - 3 * melds.length;
  let best = null;
  const rate = (kind, groups, list = groups) => {
    const rows = rowsOf(kind, groups, context, closed, j), points = rows.reduce((a, r) => a + r.points, 0);
    if (best && best.points >= points) return;
    const pool = [...wild]; best = { points, rows, groups: list.map((g) => [...g.n, ...pool.splice(0, (g.k === 'pair' ? 2 : g.k === 'rest' ? 99 : 3) - g.n.length)]) };
  };
  const rest = [{ k: 'rest', t: null, n: hand.filter((t) => !jokers.includes(t)).sort((a, b) => a - b) }];
  if (full) {
    if (distSets(c, melds.length) - j < 0) {
      const found = [], open = melds.map((m) => ({ k: m.k === 'chow' ? 'run' : 'set', t: Math.min(...m.t), n: m.t, open: true, four: m.k === 'kong' }));
      splits(c, j, 4 - melds.length, found);
      for (const own of found) rate('sets', [...open, ...own], own);
    }
    if (!melds.length && distPairs(c, 0) - j < 0) {
      const pairs = c.flatMap((n, t) => [...Array(n >> 1).fill({ k: 'pair', t, n: [t, t] }), ...(n % 2 ? [{ k: 'pair', t, n: [t] }] : [])]);
      while (pairs.length < 7) pairs.push({ k: 'pair', t: null, n: [] });
      rate('pairs', pairs);
    }
    if (!melds.length && orphans(c) - j < 0) rate('orphans', [], rest);
  }
  if (!best && self && (j === 4 || flowers.length === 8)) rate('none', [], rest);
  return best;
}

/**
 * The tiles that make this hand of 13 (10, 7, 4, 1) win: [{ t, hu: points from a discard, self: points from the wall }]. 0 means that it does not win in this way.
 * A joker from the wall always wins too. It is not in the list.
 */
export function oramaWaits(hand, melds, context, min = 0) {
  const { jokers, flowers } = context, [c, wild] = split(hand, jokers), out = [], j = wild.length, any = j === 4 || flowers.length === 8;
  if (!any && oramaDistance(c, melds.length, j) > 0) return out;
  const own = melds.every((m) => m.closed) ? 2 : 1, enough = (n) => (n >= min ? n : 0); // row 19 has 2 points more than row 18, and row 17 has 1
  for (let t = 0; t < KINDS; t++) {
    if (c[t] >= 4 || jokers.includes(t)) continue;
    c[t]++; const full = oramaDistance(c, melds.length, j) < 0; c[t]--;
    if (!full && !any) continue;
    const r = oramaScore([...hand, t], melds, { ...context, self: !full }), hu = full ? enough(r.points) : 0, self = enough(r.points + (full ? own : 0));
    if (self) out.push({ t, hu, self });
  }
  return out;
}

/** The tiles that the own hand of this view waits for, with their points, in both modes: see oramaWaits. tile: this tile of the hand is thrown first. */
export function waitsFor(view, tile = null) {
  const { hand, passed } = view.me, { melds } = view.players[view.you], rest = hand.filter((_, i) => i !== hand.indexOf(tile));
  if (rest.length % 3 !== 1 || view.joker?.tiles.includes(tile)) return []; // a tile must go first, but not a joker
  if (view.mode !== 'orama') return waits(rest, melds.length).map((t) => ({ t, hu: 1, self: 1 }));
  return oramaWaits(rest, melds, contextOf(view), MIN[view.level]).map((w) => (tile === null && passed.includes(w.t) ? { ...w, hu: 0 } : w)); // a discard ends the ban for a win that was let go
}
