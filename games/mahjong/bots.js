// Bot players. Pure JavaScript. A bot gets the same view as a person in its seat (see viewFor in room.js), never the room itself.
import { KINDS, countOf, isFlower, outs, suitOf, waits } from './engine.js';
import { MIN, ROWS, TIMES, contextOf, flowerRows, oramaDistance, oramaWaits } from './orama.js';

// Every bot follows the same rules. A style changes only what the bot likes and how carefully it looks.
//   see: counts the tiles on the table     fear: keeps back tiles that others may need     slip: chance to throw the second or third best tile
//   shift: below 0 prefers seven pairs (see outs in engine.js)     think: time for a decision in ms
//   kong: takes a kong even when it does not help     next: competitive mode, the chance to get one more useful tile. Above 0.25 waits for many points, below 0.25 wins fast
//   take(o): is this set worth it? o: { k, before, after } with d (steps to a win) and v (more is better: see botClaim)
const better = ({ before, after }) => after.v > before.v;
const NORMAL = { see: true, fear: 0, slip: 0, shift: 0.5, next: 0.25, think: [900, 1600], take: better };
export const BOTS = [
  { name: 'Messi', tag: 'GOAT', fear: 0.6, think: [900, 1500] },
  { name: 'Ronaldo', tag: 'Mandiri', see: false, slip: 0.1, think: [900, 1500], take: (o) => better(o) && (o.after.d === 0 || o.rand() < 0.2) },
  { name: 'Neymar', tag: 'Bergaya', see: false, suit: 6, turn: 7, slip: 0.14, think: [900, 1900] },
  { name: 'Mbappe', tag: 'Kilat', next: 0.1, see: false, slip: 0.11, think: [500, 700], take: (o) => better(o) || (o.k === 'chow' && o.after.d === o.before.d) },
  { name: 'Haaland', tag: 'Raja Pong', see: false, slip: 0.16, kong: true, think: [700, 1200], take: (o) => o.k !== 'chow' || better(o) },
  { name: 'Zidane', tag: 'Sabar', shift: -0.5, next: 0.6, fear: 0.5, think: [1500, 2300], take: (o) => o.after.d === 0 && better(o) && o.k !== 'chow' },
  { name: 'Maradona', tag: 'Ngaco', see: false, slip: 0.08, wild: 14, think: [500, 2300], take: (o) => better(o) && o.rand() < 0.85 }
];
/** Style of a bot by its name. A bot that plays for a person has the normal style. */
export const styleOf = (name) => ({ ...NORMAL, ...BOTS.find((b) => b.name === name) });

/** How many of each tile this player has not seen yet. */
export function unseen(view) {
  const left = new Array(KINDS).fill(4);
  const see = (list) => { for (const t of list) if (t !== null && !isFlower(t)) left[t]--; };
  see(view.me.hand); if (view.joker) see([view.joker.mark]);
  for (const p of view.players) { see(p.discards); for (const m of p.melds) see(m.t); }
  return left;
}

/** Rate every possible discard of a hand, the best one first: { t, d: steps to a win, n: useful tiles that are left, v: score } */
export function rate(hand, melds, left, { shift = 0, extra = null } = {}) {
  const c = countOf(hand), list = [];
  for (let t = 0; t < KINDS; t++) {
    if (!c[t]) continue;
    c[t]--;
    const u = outs(c, melds, left, shift);
    // On a tie, throw the tile with the fewest neighbors that can still come.
    let near = left[t] * 2;
    if (t < 27) for (const [k, w] of [[1, 1], [2, 0.5]]) for (const x of [t - k, t + k]) if (x >= 0 && suitOf(x) === suitOf(t)) near += (left[x] + c[x]) * w;
    c[t]++;
    list.push({ t, d: u.d, n: u.n, v: -100 * u.e + u.n - near * 0.05 + (extra ? extra(t) : 0) });
  }
  return list.sort((a, b) => b.v - a.v);
}

// How likely it is that another player wins with tile t. It uses only the table: discards, open sets, and unseen tiles.
function danger(view, t, left) {
  // A tile that somebody threw a moment ago did not make anybody win.
  if (view.log.some((e) => e.k === 'discard' && e.t === t && view.log.filter((x) => x.k === 'discard' && x.n > e.n).length < 3)) return 0;
  let shape = left[t] * 0.25;
  if (t < 27) for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) { const x = t + a, y = t + b; if (x >= 0 && suitOf(x) === suitOf(t) && suitOf(y) === suitOf(t)) shape += (left[x] * left[y]) / 12; }
  return view.players.reduce((sum, p, i) => (i === view.you ? sum : sum + Math.min(1, Math.max(0, (p.discards.length - 3) / 14 + p.melds.length * 0.17)) * shape), 0);
}

const blind = (hand) => { const left = new Array(KINDS).fill(4); for (const t of hand) left[t]--; return left; };
const without = (hand, tiles) => { const h = [...hand]; for (const t of tiles) h.splice(h.indexOf(t), 1); return h; };
// The sets that this player can take now: [name, own tiles]
const claims = ({ kong, pong, chow, t }) => [kong && ['kong', [t, t, t]], pong && ['pong', [t, t]], ...chow.map((tiles) => ['chow', tiles])].filter(Boolean);

// Rate the hand in the way of this style.
function look(view, style, rand) {
  const { hand } = view.me, mine = view.players[view.you], left = style.see ? unseen(view) : blind(hand), fears = new Map();
  const fear = (t) => { if (!fears.has(t)) fears.set(t, danger(view, t, left)); return fears.get(t); };
  const suit = (view.round + view.you + (mine.discards.length >= style.turn ? 1 : 0)) % 3; // Neymar loves one suit and changes his mind late
  const list = rate(hand, mine.melds.length, left, {
    shift: style.shift,
    extra: (t) => (style.fear ? -style.fear * fear(t) : 0) - (style.suit && suitOf(t) === suit ? style.suit : 0) + (style.wild ? rand() * style.wild : 0)
  });
  return { list, left };
}

// ---------- Competitive mode ----------
//
// The worth of a hand is the chance to win x the points that the win brings. The bot takes the way with the most worth.

const CALLS = 2.4; // the 3 discards of the others against 1 own draw: some useful tiles stay in the hands
const END = 0.1; // the chance that another player wins in this turn

// What stays the same for every hand of this moment
function tableOf(view, style) {
  const context = contextOf(view), left = style.see ? unseen(view) : blind(view.me.hand.filter((t) => !isFlower(t)));
  for (const t of context.jokers) left[t] = 0;
  return {
    style, context, left, min: MIN[view.level], unseen: view.wall.n + view.players.reduce((a, p, i) => a + (i === view.you ? 0 : p.hand), 0),
    bonus: flowerRows(context.flowers, context.seat).reduce((a, [no, n]) => a + n * ROWS[no][1], 0),
    honor: (t) => (t === 31 ? 2 : t > 31 ? 1 : (t === 27 + context.table) + (t === 27 + context.seat)) // points for 3 of a wind or a dragon
  };
}

// The worth of a hand that waits for a tile (13, 10, 7, 4, or 1 tiles): { v: worth, d: steps to a win, k: the way to win, 'pairs' or the number of the suit }
function worthOf(hand, melds, { context, left, min, unseen, bonus, honor, style }) {
  const own = hand.filter((t) => !context.jokers.includes(t)), c = countOf(own), j = hand.length - own.length, m = melds.length, ready = oramaDistance(c, m, j) <= 0;
  let best = { v: 0, d: 9 }, honors = 0, extra = j + bonus + (melds.every((x) => x.closed) ? 2 : 0);
  const keep = (d, v, k) => { if (v > best.v) best = { v, d, k }; };
  for (let t = 27; t < KINDS; t++) { const n = melds.some((x) => x.t[0] === t) ? 3 : c[t]; honors += n; extra += n > 2 ? honor(t) : n > 1 ? honor(t) / 2 : 0; }
  if (ready) { // it waits for 1 tile, so the points are certain
    let win = 0, points = 0;
    for (const w of oramaWaits(hand, melds, context, min)) { const calls = w.hu ? CALLS : 0; win += left[w.t] * (1 + calls); points += left[w.t] * (w.self * TIMES.self + w.hu * TIMES.other * calls); }
    if (win) { const now = (win + 4 - j) / unseen; keep(0, (now / (now + END)) * (points / win)); }
  }
  // One way to win. fits: the tiles that it can use. Points below the minimum have a small worth, because they are only a guess.
  const plan = (points, k, fits = () => true) => {
    const u = outs(c.map((n, t) => (fits(t) ? n : 0)), m, left.map((n, t) => (fits(t) ? n : 0)), k === 'pairs' ? -99 : 99), d = Math.max(ready ? 1 : 0, u.d - j), now = (u.n + 4 - j) / unseen, all = points + extra;
    keep(d, (now / (now + END)) * style.next ** d * all * 7 * (all < min ? 0.3 : 1), k); // 7: between a discard (6) and an own draw (8)
  };
  plan(honors + context.flowers.length ? 2 : 4);
  if (!m) plan((j ? 10 : 20) / 2, 'pairs'); // half, because no tile of the others helps before the last one
  const flush = style.suit ? 1.5 : 1; // Neymar loves one suit. With fewer than 6 tiles of a suit, this way is too far.
  for (const s of [0, 1, 2]) if (own.filter((t) => suitOf(t) === s).length + 3 * m + j > 5 && melds.every((x) => x.t[0] > 26 || suitOf(x.t[0]) === s)) {
    plan(3 * flush, s, (t) => t > 26 || suitOf(t) === s);
    if (melds.every((x) => x.t[0] < 27)) plan((j ? 15 : 25) * flush, s, (t) => suitOf(t) === s);
  }
  return best;
}

// Every tile that can be thrown, the best one first: { t, v, d, k }, see worthOf
function rank(hand, melds, table, rand) {
  const { context, left, style } = table;
  return [...new Set(hand)].filter((t) => !context.jokers.includes(t)).map((t) => {
    const w = worthOf(without(hand, [t]), melds, table);
    return { ...w, t, v: w.v * (style.wild ? 1 - rand() * 0.3 : 1) - left[t] * 0.01 }; // on a tie, the tile that comes least
  }).sort((a, b) => b.v - a.v);
}

function turnForPoints(view, style, rand) {
  const { can, hand } = view.me, { melds } = view.players[view.you], table = tableOf(view, style);
  if (can.win) return { type: 'win' };
  const list = rank(hand, melds, table, rand);
  for (const tile of can.kong) {
    const closed = hand.filter((x) => x === tile).length === 4, four = { k: 'kong', t: [tile, tile, tile, tile], closed };
    if (style.kong || worthOf(hand.filter((x) => x !== tile), closed ? [...melds, four] : melds.map((m) => (m.k === 'pong' && m.t[0] === tile ? four : m)), table).v + (closed ? 6 : 3) > list[0].v) return { type: 'kong', tile };
  }
  // A slip costs less in this mode, so the bots make 2 times as many.
  return { type: 'discard', tile: list[list.length > 2 && rand() < style.slip * 2 ? 1 + Math.floor(rand() * 2) : 0].t };
}

function claimForPoints(view, style, rand) {
  const { can, hand } = view.me, { melds } = view.players[view.you], { t } = can, table = tableOf(view, style);
  if (can.win) return { type: 'win' };
  const before = worthOf(hand, melds, table);
  let best = { type: 'pass' }, top = before.v / 2; // nobody gives away more than half of the worth
  for (const [k, tiles] of claims(can)) {
    const rest = without(hand, tiles), sets = [...melds, { k, t: [...tiles, t].sort((a, b) => a - b) }], after = k === 'kong' ? worthOf(rest, sets, table) : rank(rest, sets, table, rand)[0];
    if (k === 'kong') after.v += 3;
    if (after.v > top && style.take({ k, before, after, rand })) { top = after.v; best = { type: k, tiles }; }
  }
  return best;
}

/** What a bot does in its turn: { type: 'win' }, { type: 'kong', tile }, or { type: 'discard', tile } */
export function botTurn(view, style = NORMAL, rand = Math.random) {
  if (view.mode === 'orama') return turnForPoints(view, style, rand);
  const { can, hand } = view.me, melds = view.players[view.you].melds.length;
  if (can.win) return { type: 'win' };
  const { list, left } = look(view, style, rand);
  for (const tile of can.kong) {
    const own = hand.filter((x) => x === tile).length, c = countOf(without(hand, Array(own).fill(tile))), after = outs(c, melds + (own === 4 ? 1 : 0), left, style.shift);
    if (style.kong || after.d <= list[0].d) return { type: 'kong', tile };
  }
  const k = list.length > 2 && rand() < style.slip ? 1 + Math.floor(rand() * 2) : 0;
  return { type: 'discard', tile: list[k].t };
}

/** What a bot does with the discard of another player: { type: 'pass' | 'win' | 'pong' | 'kong' | 'chow', tiles } */
export function botClaim(view, style = NORMAL, rand = Math.random) {
  if (view.mode === 'orama') return claimForPoints(view, style, rand);
  const { can, hand } = view.me, melds = view.players[view.you].melds.length, { t } = can;
  if (can.win) return { type: 'win' };
  const left = style.see ? unseen(view) : blind(hand), before = outs(countOf(hand), melds, left, style.shift);
  let best = { type: 'pass' }, top = -Infinity;
  for (const [k, tiles] of claims(can)) {
    const rest = without(hand, tiles), after = k === 'kong' ? outs(countOf(rest), melds + 1, left) : rate(rest, melds + 1, left)[0];
    if (!style.take({ k, before: { d: before.d, v: -before.d }, after: { d: after.d, v: -after.d }, rand })) continue;
    const v = -100 * after.d + after.n + (k === 'kong' ? (style.kong ? 500 : 3) : 0);
    if (v > top) { top = v; best = { type: k, tiles }; }
  }
  return best;
}

/** The discard tip for a person: the best tile to throw, and why in a few words (Indonesian). It uses only the view of this person. */
export function advise(view) {
  const { hand } = view.me, { melds } = view.players[view.you], style = styleOf('Messi'), orama = view.mode === 'orama', table = orama && tableOf(view, style);
  const { list, left } = orama ? { list: rank(hand, melds, table), left: table.left } : look(view, style), { t: tile, d, k } = list[0], c = countOf(hand.filter((t) => !view.joker?.tiles.includes(t)));
  const has = (k) => tile < 27 && [tile - k, tile + k].some((x) => x >= 0 && suitOf(x) === suitOf(tile) && c[x]);
  const why = d === 0 && (orama || waits(without(hand, [tile]), melds.length).length) ? 'habis ini tinggal 1 ubin!'
    : k === 'pairs' ? 'kejar 7 pasang'
      : k >= 0 && suitOf(tile) !== k ? 'kejar satu jenis angka'
        : c[tile] > 1 ? 'kembarannya sudah cukup'
          : tile >= 27 ? (left[tile] ? 'sendirian, nggak bisa jadi urutan' : 'kembarannya sudah habis')
            : !has(1) && !has(2) ? 'sendirian, nggak ada temannya'
              : tile % 9 === 0 || tile % 9 === 8 ? 'di pinggir, susah disambung'
                : 'paling jauh dari jadi';
  return { tile, why };
}
