// Mahjong Kampung room logic. Pure JavaScript, no I/O. Every function gets `now` (ms), so tests can control time.
// The Cloudflare Worker runs it for online play. solo-worker.js runs it for solo play.
import { KINDS, chows, isFlower, isWin, newWall, winGroups } from './engine.js';
import { BOTS, botClaim, botTurn, styleOf } from './bots.js';
import { reactText } from './emotes.js';
import { GAMES, MIN, TIMES, jokersOf, oramaScore } from './orama.js';

export const SEATS = 4;
// deal: shuffle, wall, and deal. flower: one replaced flower. hold: every discard waits this long, so everybody can read it. take: time to see who took a tile. show: the win show. next: after it.
// joker: open the marker tile. more: extra time that a player can take 2 times in a game (competitive mode).
export const TIME = { deal: 3000, joker: 1300, more: 15000, flower: 700, take: 700, turn: 12000, claim: 5000, hold: 1300, grace: 400, show: 6500, next: 15000, over: 25000, away: 600000 };
// Seconds for a turn and for an answer. The competitive times are from the rules, only the answer of beginners is longer (3 s in the rules).
export const LIMITS = { santai: [TIME.turn, TIME.claim], pemula: [8000, 5000], lanjutan: [5000, 3000] };
// What the host can set in the lobby, and the possible values. The first one is the standard.
// turn, claim: seconds for a turn and for an answer. null: the standard time of the mode. 0: no limit. rounds: length of a relaxed match, 0: until the host ends it.
// tip, wait, react: may the players use the discard tip, the hint for the last missing tile, and the reactions? The page hides the two hints.
export const RULES = { turn: [null, 5, 8, 12, 20, 30, 60, 0], claim: [null, 3, 5, 8, 12, 20, 0], rounds: [0, 4, 8, 16], tip: [true, false], wait: [true, false], react: [true, false] };
const STANDARD = Object.fromEntries(Object.entries(RULES).map(([k, v]) => [k, v[0]]));
const LOG = 24; // number of public events that a view has

/** seed: only tests give one. A real room uses crypto for the wall, so nobody can calculate it from some tiles. */
export function createMahjongRoom(code, seed = null) {
  return {
    code: String(code || '').toUpperCase(), game: 'mahjong', solo: false, seed,
    mode: 'santai', level: 'pemula', // mode: santai (every complete hand wins, 1 point) | orama (competitive, see orama.js). level: pemula | lanjutan (at least 5 points)
    status: 'lobby', // lobby | playing | over
    phase: null, // deal | turn | claim | result (when status is playing)
    hostId: null, players: [], waiting: [], match: 0, round: 0, first: 0, turn: 0, step: 0,
    rules: {}, // only the changes of the host, see RULES
    wall: [], back: 0, mark: null, jokers: [], drawn: null, claim: null, last: null, result: null, log: [], events: 0, ends: 0, again: 0, slept: 0
  };
}

// ---------- Helpers ----------

const human = (p) => !p.bot;
const here = (p) => human(p) && p.on;
const active = (p) => here(p) && !p.auto; // a person who plays. A bot plays for all others.
const people = (room) => room.players.some(here) || room.waiting.length > 0;
const fail = (error) => ({ ok: false, error });
const num = (v) => (typeof v === 'number' ? v : NaN); // client data can be of any type
const right = (s, n = 1) => (s + n) % SEATS;
const orama = (room) => room.mode === 'orama';
const rulesOf = (room) => ({ ...STANDARD, ...room.rules });
const limits = (room) => { const { turn, claim } = rulesOf(room); return LIMITS[orama(room) ? room.level : 'santai'].map((ms, i) => { const sec = i ? claim : turn; return sec === null ? ms : sec * 1000; }); };
// The time when a person must be done. 0: no limit. i: 0 for a turn, 1 for an answer.
const endOf = (room, i, now, extra = 0) => { const ms = room.solo ? 0 : limits(room)[i]; return ms && now + ms + extra; };
const gamesOf = (room) => (orama(room) ? GAMES : rulesOf(room).rounds); // 0: no fixed length
const bloom = (room, t) => isFlower(t) && !room.jokers.includes(t); // a flower that is a joker stays in the hand
const cleanName = (raw) => String(raw || '').trim().slice(0, 14) || 'Pemain';

function rand(room) {
  if (room.seed === null) return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  room.seed = (room.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(room.seed ^ (room.seed >>> 15), 1 | room.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}

const newPlayer = (id, name, bot) => ({ id, name, bot, on: true, points: 0, wins: 0, fed: 0, passed: [], extra: 0, hand: [], melds: [], flowers: [], discards: [], ready: false, slow: 0, auto: false, seen: false, mood: [] });

/** Add a public event. Fields in `own` go only to the player s. */
function log(room, k, s, o = {}, own = null) {
  room.events += 1;
  room.log.push({ n: room.events, k, s, ...o, ...(own ? { own } : {}) });
  if (room.log.length > LOG) room.log.shift();
}

function take(list, ...tiles) {
  for (const t of tiles) list.splice(list.indexOf(t), 1);
}

function reassignHost(room) {
  if (!room.players.some((p) => p.id === room.hostId && here(p))) room.hostId = (room.players.find(here) || room.players.find(human))?.id || null;
}

// Nobody is here: the clock stops and there are no alarms.
export function sleep(room, now) { room.slept ||= now; }
export function wake(room, now) {
  if (!room.slept) return;
  const d = now - room.slept; room.slept = 0;
  if (room.ends) room.ends += d;
  if (room.claim) room.claim.min += d;
}

// ---------- Join and leave ----------

const botSeats = (room) => room.players.map((p, i) => i).filter((i) => room.players[i].bot);

export function joinMahjong(room, id, rawName, now) {
  const name = cleanName(rawName);
  if (room.slept && now - room.slept > TIME.away) toLobby(room);
  const old = room.players.find((p) => p.id === id && human(p)), queued = room.waiting.find((w) => w.id === id);
  if (old) {
    Object.assign(old, { name, on: true, auto: false, slow: 0, seen: false });
  } else if (queued) queued.name = name;
  else if (room.status === 'lobby') {
    if (room.players.length >= SEATS) return fail('Room sudah penuh (maksimal 4 orang).');
    room.players.push(newPlayer(id, name, false));
  } else {
    if (room.waiting.length >= botSeats(room).length) return fail('Semua kursi sudah ada orangnya.');
    room.waiting.push({ id, name });
  }
  reassignHost(room);
  wake(room, now);
  if (old) back(room, old, now);
  return { ok: true };
}

/** gone: the person tapped "Keluar". Otherwise only the connection was lost. */
export function leaveMahjong(room, id, now, gone = false) {
  room.waiting = room.waiting.filter((w) => w.id !== id);
  const p = room.players.find((q) => q.id === id && human(q));
  if (p) {
    p.on = false; p.gone = gone || (p.gone && !p.on);
    if (room.status === 'lobby') room.players = room.players.filter((q) => q !== p);
  }
  reassignHost(room);
  if (!people(room)) {
    if (room.status !== 'lobby' && room.players.every((q) => q.bot || q.gone)) toLobby(room); // all people left: the match ends
    else sleep(room, now);
    return;
  }
  if (p && room.status === 'playing') botHelps(room, room.players.indexOf(p), now);
  tick(room, now);
}

// A person comes back: give the full time when it is their turn, but only one time in a turn, so nobody can stall with a reload. Never less than before (they can have taken extra time).
function back(room, p, now) {
  p.gone = false;
  const s = room.players.indexOf(p);
  const ends = endOf(room, 0, now);
  if (room.phase === 'turn' && room.turn === s && (!ends || room.again !== room.step)) { room.again = room.step; room.ends = ends && Math.max(room.ends, ends); }
}

// A person is away: a bot plays the seat at once.
function botHelps(room, s, now) {
  if (room.phase === 'turn' && room.turn === s) room.ends = now + 700;
  if (room.phase === 'claim' && room.claim.asks[s] && !room.claim.answers[s]) botAnswers(room, s);
}

// ---------- Actions from a client ----------

export function actMahjong(room, id, data, now) {
  const s = room.players.findIndex((q) => q.id === id && human(q)), p = room.players[s];
  if (!p) return fail(room.waiting.some((w) => w.id === id) ? 'Tunggu ronde berikutnya ya.' : 'Kamu bukan peserta room ini.');
  const host = room.hostId === id, done = () => { tick(room, now); return { ok: true }; };
  const type = data?.type;
  // Every tap shows that the person is here.
  p.slow = 0;
  if (p.auto) { p.auto = p.seen = false; back(room, p, now); }

  switch (type) {
    case 'here': return done();
    case 'start_game':
      if (!host) return fail('Hanya host yang bisa mulai.');
      if (room.status === 'playing') return fail('Permainan sudah jalan.');
      if (room.status === 'over') toLobby(room);
      start(room, now);
      return done();
    case 'set_mode':
      if (!host) return fail('Hanya host yang bisa ganti mode.');
      if (room.status === 'playing') return fail('Akhiri match dulu.');
      if (!setMode(room, data.mode, data.level)) return fail('Mode tidak dikenal.');
      return done();
    case 'set_rule':
      if (!host) return fail('Hanya host yang bisa ganti aturan meja.');
      if (room.status === 'playing') return fail('Akhiri match dulu.');
      if (typeof data.key !== 'string' || !Object.hasOwn(RULES, data.key) || !RULES[data.key].includes(data.value)) return fail('Aturan tidak dikenal.');
      room.rules = { ...room.rules, [data.key]: data.value };
      return done();
    case 'more_time': // competitive mode, in the own turn
      if (room.phase !== 'turn' || room.turn !== s || !p.extra || !room.ends || num(data.step) !== room.step) return { ok: true, only: true };
      p.extra -= 1; room.ends = Math.max(room.ends, now) + TIME.more;
      return done();
    case 'end_match':
      if (!host) return fail('Hanya host yang bisa mengakhiri match.');
      if (room.status !== 'playing') return fail('Belum ada match.');
      endMatch(room, now);
      return done();
    case 'back_to_lobby':
      if (!host) return fail('Hanya host yang bisa kembali ke lobby.');
      if (room.status === 'playing') return fail('Akhiri match dulu.');
      toLobby(room);
      return done();
    case 'next': // skip the deal, or "Lanjut" after a round
      if (room.status === 'playing' && ['deal', 'result'].includes(room.phase) && num(data.step) === room.step) p.ready = true;
      return done();
    case 'discard': case 'win': case 'kong': case 'pong': case 'chow': case 'pass': break;
    default: return fail('Aksi tidak dikenal.');
  }

  if (room.status !== 'playing') return fail('Belum ada match.');
  if (num(data.step) !== room.step) return { ok: true, only: true }; // too late: the table already changed. Send the new view.

  if (room.phase === 'claim') {
    const o = room.claim.asks[s];
    if (!o || room.claim.answers[s]) return fail('Belum bisa sekarang.');
    const a = answer(o, data);
    if (!a) return fail('Pilihan itu tidak bisa.');
    room.claim.answers[s] = a;
    // Others must not notice an answer, so only this player gets a new view when nothing else changes.
    return tick(room, now) ? { ok: true } : { ok: true, only: true };
  }
  if (room.phase !== 'turn' || room.turn !== s) return fail('Belum giliranmu.');
  const can = turnOptions(room, s);
  if (type === 'win') {
    if (!can.win) return fail('Ubinmu belum lengkap.');
    finish(room, s, now);
  } else if (type === 'kong') {
    if (!can.kong.includes(data.tile)) return fail('Kong itu tidak bisa.');
    kong(room, s, data.tile, now);
  } else if (type === 'discard') {
    if (!p.hand.includes(data.tile)) return fail('Ubin itu tidak ada di tanganmu.');
    if (room.jokers.includes(data.tile)) return fail('Joker nggak boleh dibuang.');
    discard(room, s, data.tile, now);
  } else return fail('Pilihan itu tidak bisa.');
  return done();
}

// Check an answer to a discard against the options of this player.
function answer(o, d) {
  if (d.type === 'pass') return { k: 'pass' };
  if (d.type === 'win') return o.win ? { k: 'win' } : null;
  if (d.type === 'pong') return o.pong ? { k: 'pong' } : null;
  if (d.type === 'kong') return o.kong ? { k: 'kong' } : null;
  const run = d.type === 'chow' && Array.isArray(d.tiles) && o.chow.find(([a, b]) => a === d.tiles[0] && b === d.tiles[1] && d.tiles.length === 2);
  return run ? { k: 'chow', tiles: run } : null;
}

/** A quick reaction. It is only forwarded and never changes the game. Returns null when it is not valid or comes too fast. */
export function reactMahjong(room, id, data, now) {
  const by = room.players.findIndex((q) => q.id === id && human(q)), p = room.players[by], text = reactText(data?.id), to = num(data?.to), aimed = text && data.id[0] === 't';
  if (!p || !text || !rulesOf(room).react || (aimed && (!room.players[to] || to === by))) return null;
  p.mood = p.mood.filter((t) => now - t < 6000);
  if (p.mood.length >= 4) return null;
  p.mood.push(now);
  return { type: 'react', by, id: data.id, n: Math.floor(now), ...(aimed ? { to } : {}) };
}

// ---------- Match and rounds ----------

/** Returns false when the mode or the level does not exist. */
export function setMode(room, mode, level = 'pemula') {
  if (!['santai', 'orama'].includes(mode) || !Object.keys(MIN).includes(level)) return false;
  room.mode = mode; room.level = level;
  return true;
}

function endMatch(room, now) {
  room.status = 'over'; room.phase = null; room.claim = null; room.ends = now + TIME.over; room.step += 1;
}

function toLobby(room) {
  Object.assign(room, { status: 'lobby', phase: null, claim: null, last: null, result: null, wall: [], back: 0, mark: null, jokers: [], drawn: null, log: [], ends: 0, slept: 0 });
  room.players = [...room.players.filter(here), ...room.waiting.map((w) => newPlayer(w.id, w.name, false))].slice(0, SEATS).map((p) => newPlayer(p.id, p.name, false));
  room.waiting = []; room.step += 1;
  reassignHost(room);
}

function start(room, now) {
  const free = BOTS.map((b) => b.name);
  while (room.players.length < SEATS) room.players.push(newPlayer(`bot-${room.players.length}`, free.splice(Math.floor(rand(room) * free.length), 1)[0], true));
  room.match += 1; room.status = 'playing'; room.round = 0;
  room.first = Math.floor(rand(room) * SEATS) - 1; // deal() moves it one seat
  deal(room, now);
}

function deal(room, now) {
  // People who wait take the seats of bots.
  const seats = botSeats(room);
  room.waiting.splice(0, seats.length).forEach((w, i) => { room.players[seats[i]] = newPlayer(w.id, w.name, false); });
  reassignHost(room);

  room.round += 1; room.first = right(room.first);
  Object.assign(room, { wall: newWall(() => rand(room)), back: 0, mark: null, jokers: [], drawn: null, claim: null, last: null, result: null, log: [], turn: room.first });
  for (const p of room.players) Object.assign(p, { hand: [], melds: [], flowers: [], discards: [], passed: [], extra: orama(room) ? 2 : 0, ready: false });
  log(room, 'deal', room.first);
  for (let i = 0; i < SEATS; i++) { const p = room.players[right(room.first, i)]; p.hand = room.wall.splice(0, i ? 13 : 14); }
  room.drawn = room.players[room.first].hand[13];
  if (orama(room)) { // open one tile of the wall. Nobody can take it.
    room.mark = room.wall.splice(-20, 1)[0]; room.jokers = jokersOf(room.mark);
    log(room, 'joker', room.first, { t: room.mark, tiles: room.jokers });
  }
  // Then the flowers, one player after the other.
  let flowers = 0;
  for (let i = 0; i < SEATS; i++) {
    const s = right(room.first, i), { hand } = room.players[s];
    for (let f = hand.find((t) => bloom(room, t)); f !== undefined; f = hand.find((t) => bloom(room, t))) {
      take(hand, f); flower(room, s, f); flowers += 1;
      flowers += draw(room, s, true, f === room.drawn);
    }
  }
  phase(room, 'deal', now + TIME.deal + (orama(room) ? TIME.joker : 0) + flowers * TIME.flower);
}

function phase(room, name, ends) {
  room.phase = name; room.ends = ends; room.step += 1;
  for (const p of room.players) p.ready = false;
}

function flower(room, s, t) {
  room.players[s].flowers.push(t);
  log(room, 'flower', s, { t });
}

// Draw a tile from the front of the wall, or from the back for a replacement. Flowers are replaced at once.
// Returns the number of flowers, or -1 when the wall is empty.
function draw(room, s, fromBack = false, keep = true) {
  for (let n = 0; ; n++) {
    if (!room.wall.length) return -1;
    const t = fromBack ? room.wall.pop() : room.wall.shift();
    if (fromBack) room.back += 1;
    log(room, 'draw', s, { back: fromBack }, { t });
    if (!bloom(room, t)) { room.players[s].hand.push(t); if (keep) room.drawn = t; return n; }
    flower(room, s, t); fromBack = true;
  }
}

// ---------- Turns ----------

const think = (room, s) => { const [a, b] = styleOf(room.players[s].bot && room.players[s].name).think; return Math.round(a + rand(room) * (b - a)); };

function turn(room, s, now, extra = 0) {
  room.turn = s; room.claim = null;
  phase(room, 'turn', active(room.players[s]) ? endOf(room, 0, now, extra) : now + think(room, s) + extra);
}

/** Give a new tile to player s and start the turn. The round ends without a winner when the wall is empty. */
function drawTurn(room, s, now, fromBack = false) {
  const n = draw(room, s, fromBack);
  if (n < 0) return finish(room, null, now);
  room.drawnBy = n ? 'flower' : fromBack ? 'kong' : 'wall';
  turn(room, s, now, n * TIME.flower);
}

// What a player can do besides a discard. Only possible with a tile from the wall, not after a pong or chow.
function turnOptions(room, s) {
  const p = room.players[s];
  if (room.drawn === null) return { win: false, kong: [] };
  // A kong needs a new tile from the wall.
  const four = [...new Set(room.wall.length ? p.hand : [])].filter((t) => !room.jokers.includes(t)).filter((t) => p.hand.filter((x) => x === t).length === 4 || (p.hand.includes(t) && p.melds.some((m) => m.k === 'pong' && m.t[0] === t)));
  return { ...canWin(room, s, p.hand, true), kong: four.sort((a, b) => a - b) };
}

const contextFor = (room, s, self) => ({ jokers: room.jokers, flowers: room.players[s].flowers, seat: right(s, SEATS - room.first), table: room.round > GAMES / 2 ? 1 : 0, self });

// low: the hand is complete, but it has too few points for this level.
function canWin(room, s, hand, self) {
  const { melds } = room.players[s];
  if (!orama(room)) return { win: isWin(hand, melds.length) };
  const score = oramaScore(hand, melds, contextFor(room, s, self)), min = MIN[room.level];
  return score && score.points < min ? { win: false, low: score.points } : { win: Boolean(score) };
}

function discard(room, s, t, now) {
  const p = room.players[s];
  take(p.hand, t); p.discards.push(t); p.passed = [];
  room.drawn = null; room.last = { s, t };
  log(room, 'discard', s, { t });
  ask(room, s, t, false, now);
}

// A concealed kong, or a fourth tile for the own pong
function kong(room, s, t, now) {
  const p = room.players[s], open = p.melds.find((m) => m.k === 'pong' && m.t[0] === t);
  room.drawn = null; room.last = null;
  if (open) {
    take(p.hand, t); open.k = 'kong'; open.t.push(t); open.added = true;
    log(room, 'kong', s, { t, added: true });
    return ask(room, s, t, true, now); // another player can win with this tile
  }
  take(p.hand, t, t, t, t);
  p.melds.push({ k: 'kong', t: [t, t, t, t], closed: true });
  log(room, 'kong', s, { closed: true }, { t });
  drawTurn(room, s, now, true);
}

// ---------- Taking a discard ----------

// added: the tile comes from an added kong, so it can only be used to win.
function ask(room, from, t, added, now) {
  const asks = {};
  for (let i = 1; i < SEATS; i++) {
    const s = right(from, i), { hand, passed } = room.players[s], n = hand.filter((x) => x === t).length;
    const plain = hand.filter((x) => !room.jokers.includes(x)), free = plain.length > 2; // jokers stay in the hand, and one other tile must be left to discard
    const o = { win: !passed.includes(t) && canWin(room, s, [...hand, t], false).win, pong: !added && n >= 2 && free, kong: !added && n === 3 && room.wall.length > 0, chow: added || i !== 1 || !free ? [] : chows(plain, t) };
    if (o.win || o.pong || o.chow.length) asks[s] = o;
  }
  room.claim = { t, from, added, asks, answers: {}, min: now + TIME.hold };
  phase(room, 'claim', endOf(room, 1, now));
  for (const s of Object.keys(asks)) if (!active(room.players[s])) botAnswers(room, Number(s));
}

function botAnswers(room, s) {
  const p = room.players[s], o = room.claim.asks[s];
  room.claim.answers[s] = answer(o, botClaim(seatView(room, s, 0), styleOf(p.bot && p.name), () => rand(room))) || { k: 'pass' };
}

const RANK = { win: 3, pong: 2, kong: 2, chow: 1, pass: 0 };

/** The best answer when it is certain: { s, k }, { s: null } when all pass, or null while a player can still change the result. */
function settled(room) {
  const { from, asks, answers } = room.claim;
  let best = { s: null, r: 0, sure: true };
  for (let i = 1; i < SEATS; i++) {
    const s = right(from, i), o = asks[s], a = answers[s];
    if (!o) continue;
    const r = a ? RANK[a.k] : o.win ? 3 : o.pong ? 2 : 1;
    if (r > best.r) best = { s, r, sure: Boolean(a), ...a }; // on a tie, the first player in turn order stays
  }
  return best.sure ? best : null;
}

function resolve(room, now) {
  const { from, t, added, asks, answers } = room.claim, { s, k, tiles } = settled(room);
  // Competitive mode: a player who lets a win go cannot win with the same tile before the end of the own next turn.
  if (orama(room)) for (const [i, o] of Object.entries(asks)) if (o.win && answers[i] && answers[i].k !== 'win') room.players[i].passed.push(t);
  if (s === null) return drawTurn(room, added ? from : right(from), now, added);
  if (k === 'win') return finish(room, s, now, { how: added ? 'kong' : 'discard', from, t });
  const p = room.players[s];
  room.players[from].discards.pop(); room.last = null;
  const own = k === 'chow' ? tiles : k === 'pong' ? [t, t] : [t, t, t];
  take(p.hand, ...own);
  p.melds.push({ k, t: [...own, t].sort((a, b) => a - b), from, got: t });
  log(room, k, s, { t, from, tiles: [...own, t].sort((a, b) => a - b) });
  if (k === 'kong') drawTurn(room, s, now, true); else { room.drawn = null; turn(room, s, now, TIME.take); }
}

// ---------- End of a round ----------

/** s: the winner, or null when the wall is empty. */
function finish(room, s, now, { how = 'draw', from, t = room.drawn } = {}) {
  if (s !== null) {
    const p = room.players[s];
    if (how === 'discard') { room.players[from].discards.pop(); p.hand.push(t); }
    if (how === 'kong') { const m = room.players[from].melds.find((q) => q.added && q.t[0] === t); m.t.pop(); m.k = 'pong'; m.added = false; p.hand.push(t); }
    p.wins += 1; if (from !== undefined && orama(room)) room.players[from].fed += 1; // only the competitive mode uses it for the standings
    room.result = { s, how, from, t, by: how === 'draw' ? room.drawnBy : undefined, ...winPoints(room, s, how, from) };
  } else room.result = { s: null, gain: [0, 0, 0, 0] };
  // Competitive mode: every kong counts, also without a win.
  if (orama(room)) { room.result.kongs = room.players.map((p) => p.melds.reduce((n, m) => n + (m.k === 'kong' ? (m.closed ? 6 : 3) : 0), 0)); room.result.gain = room.result.gain.map((n, i) => n + room.result.kongs[i]); }
  room.players.forEach((p, i) => { p.points += room.result.gain[i]; });
  room.claim = null; room.last = null;
  log(room, 'end', s, { how: s === null ? 'empty' : how, from, t: s === null ? undefined : t });
  phase(room, 'result', now + (s === null ? 1500 : TIME.show) + TIME.next);
}

// The groups of the winning hand, and the points for all players. Nobody loses points.
function winPoints(room, s, how, from) {
  const { hand, melds } = room.players[s], self = how === 'draw';
  if (!orama(room)) return { groups: winGroups(hand, melds.length), gain: room.players.map((_, i) => (i === s ? 1 : 0)) };
  const { points, rows, groups } = oramaScore(hand, melds, contextFor(room, s, self)), times = self ? TIMES.self : TIMES.other;
  return { groups, score: { points, rows, times }, gain: room.players.map((_, i) => (i === s ? points * times : self || i === from ? 0 : points)) };
}

// ---------- Clock ----------

/** Move the room forward when its time comes. Returns true when something changed. */
export function tick(room, now) {
  let changed = false;
  for (let n = 0; n < 8; n++) {
    if (room.status === 'lobby' || room.slept) break;
    const late = room.ends > 0 && now >= room.ends, mine = room.players.filter(here), all = mine.length > 0 && mine.every((p) => p.ready);
    if (room.status === 'over') { if (!late) break; toLobby(room); return true; }
    if (room.phase === 'deal' && (late || all)) { room.drawnBy = 'wall'; turn(room, room.first, now); }
    else if (room.phase === 'turn' && room.ends && now >= room.ends + (active(room.players[room.turn]) ? TIME.grace : 0)) playFor(room, now);
    else if (room.phase === 'claim' && settled(room) && now >= room.claim.min) resolve(room, now);
    else if (room.phase === 'claim' && room.ends && now >= room.ends + TIME.grace) {
      for (const s of Object.keys(room.claim.asks)) if (!room.claim.answers[s]) { room.claim.answers[s] = { k: 'pass' }; timeout(room.players[s]); }
      continue;
    } else if (room.phase === 'result' && (late || all)) { if (gamesOf(room) && room.round >= gamesOf(room)) endMatch(room, now); else deal(room, now); }
    else break;
    changed = true;
  }
  return changed;
}

function timeout(p) { p.slow += 1; if (p.slow >= 2) p.auto = true; }

// The time of a turn is over: the bot plays, or the person loses the turn.
function playFor(room, now) {
  const s = room.turn, p = room.players[s];
  if (active(p) && room.drawn !== null && !room.jokers.includes(room.drawn)) { const t = room.drawn; timeout(p); return discard(room, s, t, now); }
  if (active(p)) timeout(p);
  else if (human(p)) p.seen = p.auto; // others see it only now. A missed discard would tell them who was asked.
  const d = botTurn(seatView(room, s, 0), styleOf(p.bot && p.name), () => rand(room)), can = turnOptions(room, s);
  if (d.type === 'win' && can.win) return finish(room, s, now);
  if (d.type === 'kong' && can.kong.includes(d.tile)) return kong(room, s, d.tile, now);
  return discard(room, s, p.hand.includes(d.tile) && !room.jokers.includes(d.tile) ? d.tile : p.hand.findLast((t) => !room.jokers.includes(t)), now);
}

export function nextDeadline(room) {
  if (room.status === 'lobby' || room.slept) return 0;
  if (room.phase === 'claim' && settled(room)) return room.claim.min;
  if (!room.ends) return 0;
  return room.ends + (room.phase === 'claim' || (room.phase === 'turn' && active(room.players[room.turn])) ? TIME.grace : 0);
}

// ---------- What a player may see ----------

/** Everything that one person may see, and nothing else. A client can send any id, so the id of a bot shows nothing. */
export function viewFor(room, id, now) {
  const wait = room.waiting.findIndex((w) => w.id === id);
  return { ...seatView(room, room.players.findIndex((p) => p.id === id && human(p)), now), next: wait < 0 ? null : botSeats(room)[wait] ?? null };
}

// The view from one seat, or from no seat (-1). The bots decide with the same view as a person in that seat.
function seatView(room, you, now) {
  const me = room.players[you], playing = room.status === 'playing', open = room.phase === 'result';
  const asked = room.phase === 'claim' ? room.claim.asks[you] : undefined;
  // A pending answer is secret, so its end time goes only to the players who are asked.
  const ends = room.phase === 'claim' && !asked ? 0 : room.ends;
  return {
    code: room.code, game: 'mahjong', solo: room.solo, status: room.status, phase: room.phase, now, ends, match: room.match, round: room.round, first: room.first,
    mode: room.mode, level: room.level, games: gamesOf(room), rules: rulesOf(room), wind: room.round > GAMES / 2 ? 1 : 0, joker: room.mark === null ? null : { mark: room.mark, tiles: room.jokers }, limit: limits(room), turn: room.turn, step: room.step,
    you, host: room.players.findIndex((p) => p.id === room.hostId), waiting: room.waiting.map((w) => w.name),
    wall: { n: room.wall.length, back: room.back }, last: room.last,
    players: room.players.map((p, i) => ({
      name: p.name, bot: p.bot, on: p.on, auto: i === you ? p.auto : p.seen, points: p.points, wins: p.wins, fed: p.fed, hand: p.hand.length, ready: p.ready, flowers: p.flowers, discards: p.discards,
      // The tiles of a concealed kong stay secret until the round ends.
      melds: p.melds.map((m) => (m.closed && i !== you && !open ? { k: 'kong', closed: true, t: [null, null, null, null] } : m))
    })),
    log: playing ? room.log.map(({ own, ...e }) => (own && e.s === you ? { ...e, ...own } : e)) : [],
    me: me ? {
      hand: me.hand, auto: me.auto, extra: me.extra, passed: me.passed, drawn: playing && room.turn === you && !open ? room.drawn : null,
      can: room.phase === 'turn' && room.turn === you ? turnOptions(room, you) : asked && !room.claim.answers[you] ? { ...asked, t: room.claim.t, from: room.claim.from } : null,
      answer: asked ? room.claim.answers[you]?.k || null : null
    } : null,
    result: open ? { ...room.result, hands: room.players.map((p) => p.hand) } : null
  };
}

/** For tests: the number of tiles in the room, by kind. */
export function census(room) {
  const c = new Array(KINDS + 8).fill(0);
  for (const t of [...room.wall, ...(room.mark === null ? [] : [room.mark]), ...room.players.flatMap((p) => [...p.hand, ...p.flowers, ...p.discards, ...p.melds.flatMap((m) => m.t)])]) c[t]++;
  return c;
}
