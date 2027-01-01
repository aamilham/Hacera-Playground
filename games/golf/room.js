// Golf Rusuh room logic. Pure JavaScript, no I/O. Every function gets `now` (ms), so tests can control time.
// The Cloudflare Worker runs it for online play. solo-worker.js runs it for solo play.
import { AIM_TIME, CARDS, MAX_ROUNDS, cardPlan, cleanShot, newHole, playTime, placeBalls, revealTimes, rng, simulate, spawnSpot, startEvent } from './engine.js';
import { BOTS, botReroll, botShop, botShot, botSpot, styleOf } from './bots.js';
import { reactText } from './emotes.js';
import { WORLDS } from './worlds/index.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_CARDS = 3;
export const HOLE_COINS = 2; // every player gets this after a hole, so the shop is always useful
export const TIME = { load: 45000, intro: 6500, aim: AIM_TIME * 1000, grace: 700, settle: 1100, event: 1400, result: 3600, bestMax: 8000, shop: 18000 };

const courses = new Map();
export const registerCourse = (c) => courses.set(c.id, c);
export const hasCourse = (id) => courses.has(id);

// salt: random number that never leaves the room. Without it, a client could calculate the cards of the others.
export function createGolfRoom(code, salt = Math.floor(Math.random() * 2 ** 32)) {
  return {
    code: String(code || '').toUpperCase(), game: 'golf',
    status: 'lobby', // lobby | playing | over
    phase: null, // loading | intro | event | aim | reveal | roll | result | shop (when status is playing)
    hostId: null, players: [], settings: { worlds: [], quick: false },
    match: 0, salt, seed: 1, worlds: [], holeNo: 0, st: null, best: null, ends: 0, left: 0, solo: false
  };
}

// ---------- Helpers ----------

const human = (p) => !p.bot;
const here = (p) => human(p) && p.connected;
const worldIndex = (room) => Math.floor(room.holeNo / 3);
// A player who is connected and has the world. A bot plays for all others.
const active = (room, p) => here(p) && p.loaded >= worldIndex(room);
export const holeOf = (room) => courses.get(room.worlds[worldIndex(room)])?.holes[room.holeNo % 3];
const holeCount = (room) => room.worlds.length * 3;
const random = (room, a, b = 0, c = 0) => rng((room.seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b) ^ Math.imul(c + 1, 0xc2b2ae35)) >>> 0);
const pickCard = (r) => { const ids = Object.keys(CARDS); return ids[Math.floor(r() * ids.length)]; };
const fail = (error) => ({ ok: false, error });
const num = (v) => (typeof v === 'number' ? v : NaN); // client data can be of any type

function newPlayer(room, id, name, bot) {
  const used = new Set(room.players.map((p) => p.color));
  const color = [0, 1, 2, 3, 4, 5].find((c) => !used.has(c));
  return { id, name, bot, color, connected: true, loaded: -1, score: 0, coins: 0, cards: [], shot: null, ready: false, holes: [], offers: null, stats: { knocks: 0, aces: 0, coins: 0 } };
}

function reassignHost(room) {
  if (!room.players.some((p) => p.id === room.hostId && here(p))) room.hostId = (room.players.find(here) || room.players.find(human))?.id || null;
}

// ---------- Join and leave ----------

export function joinGolf(room, id, rawName, now) {
  const name = String(rawName || '').trim().slice(0, 14) || 'Pemain';
  const old = room.players.find((p) => p.id === id && human(p));
  if (old) {
    old.name = name; old.connected = true;
    // The page may be new, so the client must report again that the world is ready.
    if (room.status === 'playing') { old.loaded = -1; old.ready = false; }
  } else {
    if (room.status !== 'lobby') return fail('Permainan sudah berjalan. Tunggu permainan berikutnya.');
    if (room.players.length >= MAX_PLAYERS) return fail(`Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).`);
    room.players.push(newPlayer(room, id, name, false));
  }
  reassignHost(room);
  if (room.left && room.status === 'playing') { room.ends = now + Math.max(room.left, 1500); room.left = 0; } // the room was asleep
  return { ok: true };
}

export function leaveGolf(room, id, now) {
  const p = room.players.find((q) => q.id === id && human(q));
  if (!p || !p.connected) return null;
  if (room.status === 'lobby') room.players = room.players.filter((q) => q !== p);
  else p.connected = false; // a locked shot still counts
  reassignHost(room);
  if (!room.players.some(here)) {
    if (room.status === 'lobby') room.players = [];
    if (room.status === 'playing') { room.left = Math.max(1, room.ends - now); room.ends = 0; } // sleep: no alarms without people
    return null;
  }
  return tick(room, now);
}

// ---------- Actions from a client ----------

export function actGolf(room, id, data, now) {
  const p = room.players.find((q) => q.id === id && human(q));
  if (!p) return fail('Kamu bukan peserta room ini.');
  const host = room.hostId === id, lobby = room.status === 'lobby', done = () => ({ ok: true, out: tick(room, now) });
  switch (data?.type) {
    case 'add_bot': {
      if (!host || !lobby) return fail('Hanya host yang dapat menambah bot di lobby.');
      if (room.players.length >= MAX_PLAYERS) return fail('Room sudah penuh.');
      const free = BOTS.filter((b) => !room.players.some((q) => q.bot && q.name === b.name)), pick = rng((room.salt ^ Math.floor(now) ^ Math.imul(room.players.length + 1, 0x9e3779b1)) >>> 0)();
      room.players.push(newPlayer(room, `bot-${room.players.length}-${now}`, free[Math.floor(pick * free.length)].name, true));
      return done();
    }
    case 'remove_bot': {
      if (!host || !lobby) return fail('Hanya host yang dapat menghapus bot di lobby.');
      const i = room.players.findLastIndex((q) => q.bot);
      if (i >= 0) room.players.splice(i, 1);
      return done();
    }
    case 'color': {
      const c = num(data.color);
      if (!lobby || !Number.isInteger(c) || c < 0 || c > 5) return fail('Warna tidak bisa dipilih.');
      const q = room.players.find((o) => o.color === c);
      if (q && human(q) && q !== p) return fail('Warna itu sudah dipakai.');
      if (q) q.color = p.color; // swap with a bot
      p.color = c;
      return done();
    }
    case 'set_settings': {
      if (!host || !lobby) return fail('Hanya host yang dapat mengatur permainan di lobby.');
      const s = data.settings || {}, quick = Boolean(s.quick);
      const worlds = [...new Set(Array.isArray(s.worlds) ? s.worlds : [])].filter((w) => WORLDS.some((x) => x.id === w)).slice(-(quick ? 1 : 2));
      room.settings = { quick, worlds };
      return done();
    }
    case 'start_game':
      if (!host) return fail('Hanya host yang dapat memulai permainan.');
      if (room.status === 'playing') return fail('Permainan sudah berjalan.');
      if (room.players.filter((q) => q.bot || q.connected).length < MIN_PLAYERS) return fail(`Butuh minimal ${MIN_PLAYERS} pemain. Tambah bot kalau perlu.`);
      if (room.status === 'over') toLobby(room);
      start(room, now);
      return done();
    case 'back_to_lobby':
      if (!host) return fail('Hanya host yang dapat kembali ke lobby.');
      toLobby(room);
      return done();
    case 'loaded':
      if (room.status !== 'playing' || num(data.match) !== room.match) return { ok: true };
      if (Number.isInteger(data.world) && data.world >= 0 && data.world < room.worlds.length) p.loaded = Math.max(p.loaded, data.world);
      return done();
    case 'shoot': {
      if (room.phase !== 'aim' || !active(room, p)) return fail('Belum bisa menembak sekarang.');
      if (num(data.round) !== room.st.round || num(data.hole) !== room.holeNo) return { ok: true }; // too late
      if (room.st.balls[room.players.indexOf(p)].done) return fail('Bolamu sudah masuk.');
      const shot = cleanShot(data.shot, p);
      if (!shot) return fail('Tembakan tidak valid.');
      // In round 1 the places are still secret, so nobody can swap.
      if (room.st.round === 1) { if (shot.at) shot.at = spawnSpot(holeOf(room), shot.at.x, shot.at.z); if (shot.card?.id === 'tukar') delete shot.card; } else delete shot.at;
      p.shot = shot;
      return done();
    }
    case 'unlock':
      if (room.phase === 'aim') p.shot = null;
      return done();
    case 'ready': // skip the intro or the result, or leave the shop. A message for an old phase must not skip the next one.
      if (['intro', 'result', 'shop'].includes(room.phase) && data.phase === room.phase && active(room, p)) p.ready = true;
      return done();
    case 'buy': {
      const i = num(data.index);
      if (room.phase !== 'shop' || !p.offers || !Number.isInteger(i) || !p.offers[i]) return fail('Kartu tidak tersedia.');
      const cost = CARDS[p.offers[i]].cost;
      if (p.cards.length >= MAX_CARDS) return fail(`Kartumu sudah penuh (maksimal ${MAX_CARDS}).`);
      if (p.coins < cost) return fail('Koinmu kurang.');
      p.coins -= cost; p.cards.push(p.offers[i]); p.offers[i] = null;
      return done();
    }
    case 'reroll': {
      if (room.phase !== 'shop' || !p.offers) return fail('Toko sedang tutup.');
      if (p.cards.length >= MAX_CARDS) return fail(`Kartumu sudah penuh (maksimal ${MAX_CARDS}).`);
      if (p.coins < rerollCost(p)) return fail('Koinmu kurang.');
      reroll(room, room.players.indexOf(p));
      return done();
    }
    default: return fail('Aksi tidak dikenal.');
  }
}

/** A quick reaction. It is only forwarded and never changes the game. Returns null when it is not valid or comes too fast. */
export function reactGolf(room, id, data, now) {
  const by = room.players.findIndex((q) => q.id === id && human(q)), p = room.players[by], text = reactText(data?.id), to = num(data?.to), aimed = text && data.id[0] === 't';
  if (!p || !text || (aimed && (!room.players[to] || to === by))) return null;
  p.mood = (p.mood || []).filter((t) => now - t < 6000);
  if (p.mood.length >= 4) return null;
  p.mood.push(now);
  return { type: 'react', by, id: data.id, n: Math.floor(now), ...(aimed ? { to } : {}) };
}

function toLobby(room) {
  room.status = 'lobby'; room.phase = null; room.st = null; room.best = null; room.ends = 0; room.left = 0;
  room.players = room.players.filter((p) => p.bot || p.connected);
  reassignHost(room);
}

function start(room, now) {
  room.match += 1; room.status = 'playing'; room.left = 0;
  room.seed = (room.salt ^ Math.floor(now) ^ Math.imul(room.match, 7919) ^ [...room.code].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 7)) >>> 0;
  const r = random(room, 99), count = Math.min(room.settings.quick ? 1 : 2, WORLDS.length), worlds = room.settings.worlds.slice(0, count);
  const rest = WORLDS.map((w) => w.id).filter((w) => !worlds.includes(w));
  while (worlds.length < count) worlds.push(...rest.splice(Math.floor(r() * rest.length), 1));
  room.worlds = worlds; room.holeNo = 0;
  room.players.forEach((p, i) => {
    const q = random(room, 50, i);
    Object.assign(p, { score: 0, coins: 0, holes: [], loaded: p.bot ? 99 : -1, shot: null, ready: false, offers: null, cards: [pickCard(q), pickCard(q)], stats: { knocks: 0, aces: 0, coins: 0 } });
  });
  loading(room, now);
}

// ---------- Phases ----------

function phase(room, name, ends) {
  room.phase = name; room.ends = ends;
  for (const p of room.players) p.ready = false;
}

function loading(room, now) {
  room.st = null;
  phase(room, 'loading', now + TIME.load);
}

function intro(room, now) {
  room.st = newHole(holeOf(room), room.players.length); room.best = null;
  for (const p of room.players) p.holes[room.holeNo] = 0;
  phase(room, 'intro', now + TIME.intro);
}

// Start a round. The event round starts with a cinematic: a simulation without shots.
function round(room, now) {
  const e = startEvent(holeOf(room), room.st);
  if (!e) return aim(room, now);
  const res = simulate(holeOf(room), room.st, room.st.balls.map(() => null), { minT: e.dur });
  room.st = res.st; apply(room, res);
  phase(room, 'event', now + res.replay.dur * 1000 + TIME.event);
  return { type: 'event', replay: res.replay };
}

function aim(room, now) {
  for (const p of room.players) p.shot = null;
  phase(room, 'aim', now + TIME.aim);
}

function apply(room, res) {
  res.gains.forEach((g, i) => {
    const p = room.players[i];
    p.score += g.points; p.holes[room.holeNo] += g.points; p.coins += g.coins;
    p.stats.knocks += g.knocks; p.stats.coins += g.coins;
    if (g.sunk && room.st.round === 1) p.stats.aces += 1;
  });
  // Copet: the thief always gets the coin. The victim loses one only when it has one. The seat order does not matter.
  const had = room.players.map((p) => p.coins);
  res.gains.forEach((g, i) => { for (const v of g.steals || []) { room.players[i].coins += 1; room.players[i].stats.coins += 1; if (had[v]-- > 0) room.players[v].coins -= 1; } });
}

// All choices are final now, so everybody can see them. Returns false when nobody shoots.
function reveal(room, now) {
  const hole = holeOf(room), st = room.st;
  room.players.forEach((p, i) => {
    if (st.balls[i].done) p.shot = null;
    else if (!p.shot && !active(room, p)) {
      // Round 1: a bot knows only the standard places of the others, not the places that they chose.
      const r = random(room, room.holeNo, st.round, i), style = styleOf(p.bot && p.name), at = st.round === 1 && botSpot(hole, st, i, r, style);
      const mine = at ? { ...st, balls: st.balls.map((b, j) => (j === i ? { ...b, ...at } : b)) } : st;
      p.shot = cleanShot({ ...botShot(hole, mine, i, p.cards, r, style), ...(at ? { at } : {}) }, p);
      if (at && p.shot.card?.id === 'tukar') delete p.shot.card;
    }
  });
  const shots = room.players.map((p) => p.shot);
  if (!shots.some(Boolean)) return false;
  if (st.round === 1) room.st = placeBalls(hole, st, shots.map((s) => s?.at)); // now everybody sees the places
  phase(room, 'reveal', now + revealTimes(cardPlan(hole, room.st, shots).length).total * 1000);
  return true;
}

function launch(room, now) {
  const hole = holeOf(room), st = room.st, shots = room.players.map((p) => p.shot);
  shots.forEach((s, i) => { if (s?.card) { const c = room.players[i].cards; c.splice(c.indexOf(s.card.id), 1); } });
  const res = simulate(hole, st, shots);
  room.st = res.st; apply(room, res);
  // Remember the best shot. The clients keep the paths of this hole, so the room stores only the round and the player.
  res.gains.forEach((g, i) => {
    if (!shots[i]) return;
    const a = st.balls[i], b = res.st.balls[i], v = (g.sunk ? 7 - st.round * 0.5 : 0) + g.knocks * 4 + g.coins + Math.min(4, Math.hypot(b.x - a.x, b.z - a.z) / 5) - (g.out ? 6 : 0);
    if (!room.best || v > room.best.v) room.best = { round: st.round, i, v: Math.round(v * 10) / 10, ms: Math.round(playTime(res.replay) * 1000) };
  });
  for (const p of room.players) p.shot = null;
  phase(room, 'roll', now + res.replay.dur * 1000 + TIME.settle);
  return { type: 'launch', replay: res.replay };
}

// Three different cards, and none of the cards that were there before
function offer(r, old = []) {
  const out = [];
  while (out.length < 3) { const c = pickCard(r); if (!out.includes(c) && !old.includes(c)) out.push(c); }
  return out;
}
/** New cards in the shop cost 1 coin, then 2, then 3. The next shop starts at 1 again. */
const rerollCost = (p) => 1 + (p.rerolls || 0);
function reroll(room, i) {
  const p = room.players[i];
  p.coins -= rerollCost(p); p.rerolls = (p.rerolls || 0) + 1;
  p.offers = offer(random(room, 200 + room.holeNo + p.rerolls * 1000, i), p.offers);
}

function shop(room, now) {
  room.players.forEach((p, i) => {
    const r = random(room, 200 + room.holeNo, i);
    p.offers = offer(r); p.rerolls = 0;
    const buy = () => { for (const k of botShop(p.offers, p.cards, p.coins, styleOf(p.name))) { p.coins -= CARDS[p.offers[k]].cost; p.cards.push(p.offers[k]); p.offers[k] = null; } };
    if (p.bot) { while (botReroll(p.offers, p.cards, p.coins, rerollCost(p), styleOf(p.name))) reroll(room, i); buy(); }
  });
  phase(room, 'shop', now + TIME.shop);
}

/** Move the room to the next phase when its time comes. Returns null, true, or a message with a replay. */
export function tick(room, now) {
  let changed = null;
  for (let n = 0; n < 4; n++) {
    if (room.status !== 'playing' || !room.ends) break; // no end time: the room sleeps
    const late = room.ends > 0 && now >= room.ends, people = room.players.filter((p) => active(room, p)), all = (f) => people.length > 0 && people.every(f);
    let out = null, moved = true;
    if (room.phase === 'loading') {
      if (room.players.filter(here).every((p) => p.loaded >= worldIndex(room))) intro(room, now);
      else if (late && !room.solo && people.length) intro(room, now);
      else { if (late) room.ends = now + 15000; moved = false; } // nobody is ready: wait longer
    } else if (room.phase === 'intro' && (late || all((p) => p.ready))) out = round(room, now);
    else if (room.phase === 'event' && late) aim(room, now);
    else if (room.phase === 'aim' && (now >= room.ends + TIME.grace || (all((p) => p.shot || room.st.balls[room.players.indexOf(p)].done)))) { if (!reveal(room, now)) out = launch(room, now); }
    else if (room.phase === 'reveal' && late) out = launch(room, now);
    else if (room.phase === 'roll' && late) {
      if (room.st.round >= MAX_ROUNDS || room.st.balls.every((b) => b.done)) {
        for (const p of room.players) p.coins += HOLE_COINS;
        phase(room, 'result', now + TIME.result + Math.min(TIME.bestMax, room.best?.ms || 0));
      } else { room.st.round += 1; out = round(room, now); }
    } else if (room.phase === 'result' && (late || all((p) => p.ready))) {
      if (room.holeNo + 1 >= holeCount(room)) { room.status = 'over'; room.phase = null; room.ends = 0; } else shop(room, now);
    } else if (room.phase === 'shop' && (late || all((p) => p.ready))) {
      const w = worldIndex(room);
      for (const p of room.players) p.offers = null;
      room.holeNo += 1;
      if (worldIndex(room) !== w) loading(room, now); else intro(room, now);
    } else moved = false;
    if (!moved) break;
    changed = out || changed || true;
    if (out) return out; // the clients must see this replay before the next phase
  }
  return changed;
}

export function nextDeadline(room) {
  if (room.status !== 'playing' || !room.ends) return 0;
  return room.ends + (room.phase === 'aim' ? TIME.grace : 0);
}

/** What one player may see. Other players' ids and hands stay secret. Shots stay secret until the reveal. */
export function viewFor(room, id, now) {
  const you = room.players.findIndex((p) => p.id === id), me = room.players[you];
  return {
    code: room.code, game: 'golf', status: room.status, phase: room.phase, now, ends: room.ends, match: room.match, settings: room.settings,
    worlds: room.worlds, holeNo: room.holeNo, holeCount: holeCount(room), st: room.st, best: room.phase === 'result' ? room.best : null, shots: room.phase === 'reveal' ? room.players.map((p) => p.shot) : null,
    you, host: room.players.findIndex((p) => p.id === room.hostId),
    players: room.players.map((p) => ({ name: p.name, color: p.color, bot: p.bot, on: p.bot || p.connected, loaded: p.loaded >= worldIndex(room), locked: Boolean(p.shot), ready: p.ready, score: p.score, coins: p.coins, cards: p.cards.length, holes: p.holes, stats: p.stats })),
    me: me ? { cards: me.cards, shot: me.shot, offers: me.offers, reroll: rerollCost(me) } : null
  };
}
