// Mahjong Kampung rules. Pure JavaScript, no I/O. The room, the bots, the page, and the tests use it.
//
// A tile is a number:
//   0-8 characters 1-9, 9-17 dots 1-9, 18-26 bamboo 1-9, 27-30 winds (east, south, west, north), 31-33 dragons (red, green, white)
//   34-37 flowers, 38-41 seasons
// There are 4 of each tile below 34 and 1 of each flower tile: 144 tiles.
export const KINDS = 34;
export const TOTAL = 144;
export const isFlower = (t) => t >= KINDS;
export const suitOf = (t) => (t < 27 ? Math.floor(t / 9) : 3);

const HONORS = ['Angin Timur', 'Angin Selatan', 'Angin Barat', 'Angin Utara', 'Naga Merah', 'Naga Hijau', 'Naga Putih', 'Melati', 'Mawar', 'Kamboja', 'Anggrek', 'Musim Hujan', 'Musim Kemarau', 'Musim Durian', 'Musim Layangan'];
export const nameOf = (t) => (t < 27 ? `${(t % 9) + 1} ${['Wan', 'Koin', 'Bambu'][suitOf(t)]}` : HONORS[t - 27]);

/** All 144 tiles in random order. rand() gives a number from 0 to 1. */
export function newWall(rand) {
  const w = [];
  for (let t = 0; t < 42; t++) for (let i = 0; i < (isFlower(t) ? 1 : 4); i++) w.push(t);
  for (let i = w.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
  return w;
}

export function countOf(tiles) {
  const c = new Array(KINDS).fill(0);
  for (const t of tiles) c[t]++;
  return c;
}

const canRun = (c, t) => t < 27 && t % 9 < 7 && c[t + 1] > 0 && c[t + 2] > 0;

// Split the counts into sets only. Returns a list of sets or null.
function sets(c) {
  const t = c.findIndex((n) => n > 0);
  if (t < 0) return [];
  for (const g of [c[t] >= 3 && [t, t, t], canRun(c, t) && [t, t + 1, t + 2]]) {
    if (!g) continue;
    for (const x of g) c[x]--;
    const rest = sets(c);
    for (const x of g) c[x]++;
    if (rest) return [g, ...rest];
  }
  return null;
}

/**
 * The win check. hand: the tiles that are not in a set on the table, with the winning tile. melds: number of sets on the table, also kongs.
 * Returns the groups of the hand (4 sets and 1 pair, or 7 pairs), or null when the hand is not complete.
 */
export function winGroups(hand, melds = 0) {
  if (hand.length !== 14 - 3 * melds || hand.some(isFlower)) return null;
  const c = countOf(hand);
  for (let t = 0; t < KINDS; t++) {
    if (c[t] < 2) continue;
    c[t] -= 2;
    const g = sets(c);
    c[t] += 2;
    if (g) return [...g, [t, t]];
  }
  // Four of the same tile are 2 pairs.
  if (!melds && c.every((n) => n % 2 === 0)) return c.flatMap((n, t) => (n === 4 ? [[t, t], [t, t]] : n ? [[t, t]] : []));
  return null;
}
/** The order of the final standings: points, then wins, then who gave away the fewest winning tiles. */
export const byRank = (a, b) => b.points - a.points || b.wins - a.wins || a.fed - b.fed;
export const isWin = (hand, melds = 0) => winGroups(hand, melds) !== null;

/** The tiles that complete a hand of 13 tiles (or 10, 7, 4, 1). A tile that the hand already has 4 times cannot come. */
export function waits(hand, melds = 0) {
  const c = countOf(hand), out = [];
  for (let t = 0; t < KINDS; t++) if (c[t] < 4 && isWin([...hand, t], melds)) out.push(t);
  return out;
}

/** The pairs of own tiles that make a run with tile t. */
export function chows(hand, t) {
  if (t >= 27) return [];
  const has = (x) => x >= 0 && suitOf(x) === suitOf(t) && hand.includes(x);
  return [[t - 2, t - 1], [t - 1, t + 1], [t + 1, t + 2]].filter(([a, b]) => has(a) && has(b));
}

// ---------- Distance to a complete hand ----------
//
// The distance (shanten) is the number of useful tiles that are missing before the hand waits for 1 tile. 0: waits for 1 tile. -1: complete.
// Each suit is solved once and stored: for (pair or no pair) x (0-4 sets), the most half sets that fit. 3 bits each, 0 means impossible.

const memo = [new Uint32Array(5 ** 9), new Uint32Array(5 ** 7)]; // one table for the 3 suits, one for winds and dragons

function solve(c, runs) {
  const best = new Array(10).fill(0), n = c.length;
  const go = (i, s, p, j) => {
    while (i < n && !c[i]) i++;
    if (i === n || s + p === 4) { const k = j * 5 + s; if (p + 1 > best[k]) best[k] = p + 1; if (i === n) return; }
    const use = (list, ds, dp, dj) => { for (const x of list) c[x]--; go(i, s + ds, p + dp, j + dj); for (const x of list) c[x]++; };
    if (s + p < 4) {
      if (c[i] >= 3) use([i, i, i], 1, 0, 0);
      if (runs && i < n - 2 && c[i + 1] && c[i + 2]) use([i, i + 1, i + 2], 1, 0, 0);
    }
    if (c[i] >= 2) { if (!j) use([i, i], 0, 0, 1); if (s + p < 4) use([i, i], 0, 1, 0); }
    if (runs && s + p < 4) { if (i < n - 1 && c[i + 1]) use([i, i + 1], 0, 1, 0); if (i < n - 2 && c[i + 2]) use([i, i + 2], 0, 1, 0); }
    go(i + 1, s, p, j); // the rest of this tile stays alone
  };
  go(0, 0, 0, 0);
  return best.reduce((a, v, k) => a | (v << (3 * k)), 0);
}

function part(c, from, len) {
  let key = 0;
  for (let i = 0; i < len; i++) key = key * 5 + c[from + i];
  const table = memo[len === 9 ? 0 : 1];
  return table[key] || (table[key] = solve(c.slice(from, from + len), len === 9));
}

function join(a, b) {
  let out = 0;
  for (let k = 0; k < 10; k++) {
    const p = (a >> (3 * k)) & 7;
    if (!p) continue;
    for (let m = 0; m < 10; m++) {
      const q = (b >> (3 * m)) & 7, s = (k % 5) + (m % 5);
      if (!q || s > 4 || (k >= 5 && m >= 5)) continue;
      const at = 3 * ((k >= 5 || m >= 5 ? 5 : 0) + s), v = Math.min(5 - s, p + q - 1);
      if (v > ((out >> at) & 7)) out = (out & ~(7 << at)) | (v << at);
    }
  }
  return out;
}

const finish = (a, need) => {
  let best = 0;
  for (let k = 0; k < 10; k++) {
    const p = (a >> (3 * k)) & 7, s = Math.min(k % 5, need);
    if (p) best = Math.max(best, 2 * s + Math.min(p - 1, need - s) + (k >= 5 ? 1 : 0));
  }
  return 2 * need - best;
};

/** Distance to 4 sets and 1 pair. c: counts of the hand. melds: sets on the table. */
export const distSets = (c, melds) => finish(join(join(part(c, 0, 9), part(c, 9, 9)), join(part(c, 18, 9), part(c, 27, 7))), 4 - melds);
/** Distance to seven pairs. Not possible with a set on the table. */
export const distPairs = (c, melds) => (melds ? 99 : 6 - c.reduce((a, n) => a + (n >> 1), 0));
export const distance = (c, melds) => Math.min(distSets(c, melds), distPairs(c, melds));

/**
 * The tiles that bring a hand of 13 (10, 7, 4, 1) closer to a win. Returns { d: distance, n: number of these tiles in `left`, tiles, e: distance with `shift` }.
 * left[t]: how many of tile t can still come. shift: steps to add to the way of seven pairs. Above 0 avoids it, below 0 prefers it.
 */
export function outs(c, melds, left, shift = 0) {
  const s = distSets(c, melds), q = distPairs(c, melds), e = Math.min(s, q + shift), tiles = [];
  let n = 0;
  if (s === e) {
    // Only one suit changes, so the other three are joined once.
    const P = [part(c, 0, 9), part(c, 9, 9), part(c, 18, 9), part(c, 27, 7)];
    for (let g = 0; g < 4; g++) {
      const [x, y, z] = P.filter((_, i) => i !== g), rest = join(join(x, y), z), from = g * 9, len = g < 3 ? 9 : 7;
      for (let t = from; t < from + len; t++) {
        if (left[t] <= 0 || c[t] >= 4) continue;
        c[t]++;
        if (finish(join(rest, part(c, from, len)), 4 - melds) < s) { tiles.push(t); n += left[t]; }
        c[t]--;
      }
    }
  }
  if (q + shift === e) for (let t = 0; t < KINDS; t++) if (c[t] % 2 && left[t] > 0 && !tiles.includes(t)) { tiles.push(t); n += left[t]; }
  return { d: s === e ? s : q, e, n, tiles };
}
