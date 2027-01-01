// Bot players. Pure JavaScript. A bot tries shots in the engine and picks a robust one.
import { CARDS, MAX_ROUNDS, R, SHOT_SPEED, SURF, navCost, navPath, simulate, spawnSpots } from './engine.js';

const S = SURF.stone;
const reachOf = (p) => { const v = p * SHOT_SPEED; return v / S.k - (S.a / (S.k * S.k)) * Math.log(1 + (S.k * v) / S.a); };
// Launch power for a rolling distance on stone.
function powerFor(d) {
  let lo = 0.05, hi = 1;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (reachOf(m) < d) lo = m; else hi = m; }
  return hi;
}

const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(Math.PI * 2 * r());

// Every bot has the same rules, cards, and physics. A style changes only what the bot likes and how much it misses.
//   aim, power: size of the random errors     think: rounds of small changes to the best shots
//   coin, fall: worth of a coin, and cost of a fall     sure: 1 prefers a shot that works with small errors, 0 ignores that
//   bold: worth of full power     hit: worth of pushing rivals back     wait: likes to launch after the others     quick: never waits
//   late: errors get smaller by this factor from round 4     mood: the errors change from shot to shot
//   attack: chance to use a card against the leader     like: cards that it uses and buys first
const NORMAL = { aim: 0.028, power: 0.045, think: 1, coin: 1.5, fall: 5, sure: 1, bold: 0, hit: 0, wait: 0, quick: false, late: 1, mood: 0, attack: 0.55, like: [] };
export const BOTS = [
  { name: 'Messi', tag: 'GOAT', aim: 0.008, power: 0.014, think: 3, like: ['magnet', 'hantu'] },
  { name: 'Ronaldo', tag: 'Meriam', aim: 0.024, power: 0.05, bold: 7, sure: 0.5, like: ['lompat', 'berat'] },
  { name: 'Neymar', tag: 'Jago Trik', coin: 6, fall: 0, sure: 0.3, like: ['tukar', 'pusing'] },
  { name: 'Mbappe', tag: 'Kilat', aim: 0.032, bold: 3, quick: true, like: ['kentut', 'lompat'] },
  { name: 'Haaland', tag: 'Seruduk', aim: 0.022, hit: 1.5, like: ['berat', 'rantai'] },
  { name: 'Zidane', tag: 'Tenang', aim: 0.018, power: 0.03, wait: 0.5, late: 0.4, like: ['cermin', 'magnet'] },
  { name: 'Maradona', tag: 'Tak Terduga', mood: 1, attack: 0.9, like: ['copet', 'pusing', 'bom'] }
];
/** Style of a bot by its name. A bot that plays for a person has the normal style. */
export const styleOf = (name) => ({ ...NORMAL, ...BOTS.find((b) => b.name === name) });

/** Pick a shot for ball i. `cards` is the bot's hand. */
export function botShot(hole, st, i, cards, rand, style = NORMAL) {
  const me = st.balls[i];
  if (me.done) return null;
  let base = st, card = null;
  const costs = st.balls.map((b) => (b.done ? Infinity : navCost(hole, st, b)));

  // Swap with a rival who is much closer to the hole, then aim from there.
  if (cards.includes('tukar')) {
    const to = costs.reduce((m, c, j) => (j !== i && c < costs[m] ? j : m), i);
    if (to !== i && costs[i] - costs[to] > 6) {
      card = { id: 'tukar', to };
      base = { ...st, balls: st.balls.map((b, j) => (j === i ? { ...b, x: st.balls[to].x, y: st.balls[to].y, z: st.balls[to].z } : b)) };
    }
  }

  const ball = base.balls[i], start = navCost(hole, base, ball);
  const tryShot = (shot) => {
    const shots = base.balls.map((_, j) => (j === i ? shot : null));
    const r = simulate(hole, base, shots, { only: i, limit: 9 });
    const g = r.gains[i], e = r.st.balls[i];
    const extra = g.coins * style.coin + shot.p * style.bold + (shot.d >= 1 ? style.wait : 0);
    if (g.sunk) return -12 + g.at * 0.1 - extra;
    const c = navCost(hole, r.st, e);
    return (g.out ? Math.max(c, start) + style.fall : c) - extra;
  };
  // A shot at a rival. This simulation has all balls.
  const tryHit = (shot) => {
    const r = simulate(hole, base, base.balls.map((_, j) => (j === i ? shot : null)), { limit: 6, fast: true }), g = r.gains[i], c = navCost(hole, r.st, r.st.balls[i]);
    let push = g.knocks * 7;
    r.st.balls.forEach((b, j) => { if (j !== i && !b.done && costs[j] < Infinity) push += Math.max(0, Math.min(8, navCost(hole, r.st, b) - costs[j])); });
    return (g.sunk ? -12 : g.out ? Math.max(c, start) + style.fall : c) - push * style.hit;
  };

  const pool = [];
  const add = (a, p, d = 0, self) => {
    const shot = { a, p: Math.min(1, Math.max(0.06, p)), d };
    if (self) shot.card = { id: self };
    pool.push({ shot, v: tryShot(shot) });
  };
  const path = navPath(hole, base, ball.x, ball.z, ball.y - R);
  let walked = 0, next = 0;
  const marks = [2.2, 4.5, 7, 10, 13.5];
  for (let k = 1; k < path.length && next < marks.length; k++) {
    walked += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
    if (walked < marks[next] && k < path.length - 1) continue;
    next++;
    const q = path[k], a = Math.atan2(q.z - ball.z, q.x - ball.x), d = Math.hypot(q.x - ball.x, q.z - ball.z);
    add(a, powerFor(d));
    add(a, powerFor(d * 1.25 + 0.6));
  }
  for (let k = 0; k < 10; k++) add(rand() * Math.PI * 2, 0.35 + rand() * 0.6);
  const top = () => pool.sort((p, q) => p.v - q.v)[0];
  let best = top();
  for (const s of [0.09, 0.05, ...Array(style.think - 1).fill(0.03)]) for (let k = 0; k < 4; k++) { best = top(); add(best.shot.a + gauss(rand) * s, best.shot.p * (1 + gauss(rand) * s * 1.6)); }
  if (!style.quick && (style.wait || hole.movers || hole.fields || hole.carries)) for (const d of [0.8, 1.6, 2.4]) { best = top(); add(best.shot.a, best.shot.p, d); }
  if (!card && rand() < 0.6) {
    best = top();
    for (const id of ['lompat', 'magnet', 'kentut']) if (cards.includes(id)) add(best.shot.a, best.shot.p, best.shot.d, id);
  }

  // Prefer a shot that still works with a small error.
  top();
  let pick = pool[0], pv = Infinity;
  for (const c of pool.slice(0, 3 + style.think)) {
    let v = c.v;
    for (const [ea, ep] of [[-0.035, 0], [0.035, 0], [0, 0.07], [0, -0.07]]) v += style.sure * tryShot({ ...c.shot, a: c.shot.a + ea, p: c.shot.p * (1 + ep) });
    if (v < pv) { pv = v; pick = c; }
  }
  if (style.hit) {
    let bv = tryHit(pick.shot);
    base.balls.forEach((b, j) => {
      const dx = b.x - ball.x, dz = b.z - ball.z, d = Math.hypot(dx, dz);
      if (j === i || b.done || d > 13) return;
      for (const p of [Math.min(1, powerFor(d) + 0.3), 1]) { const s = { a: Math.atan2(dz, dx), p, d: 0 }, v = tryHit(s); if (v < bv) { bv = v; pick = { shot: s }; } }
    });
  }
  const shot = { ...pick.shot };
  if (shot.card) card = shot.card;

  // Attack cards: aim at the leading rival.
  if (!card && rand() < style.attack) {
    const lead = costs.reduce((m, c, j) => (j !== i && c < (m < 0 ? Infinity : costs[m]) ? j : m), -1);
    const other = cards.filter((c) => ['bom', 'tembok', 'es', 'berat', 'hantu', 'pusing', 'rantai', 'cermin', 'copet'].includes(c)), id = other.find((c) => style.like.includes(c)) || other[0];
    if (id && CARDS[id].aim === 'self') card = { id };
    else if (id && CARDS[id].aim === 'rival') { if (lead >= 0 && costs[lead] < Infinity) card = { id, to: lead }; }
    else if (id && lead >= 0 && costs[lead] < Infinity) {
      const b = st.balls[lead], p = navPath(hole, st, b.x, b.z, b.y - R), q = p[Math.min(p.length - 1, id === 'bom' ? 1 : 5)];
      const back = id === 'bom' ? 0.8 : 0; // push the rival away from the hole
      if (q && Math.hypot(q.x - me.x, q.z - me.z) > (id === 'bom' ? 3.2 : 1.5)) card = { id, x: q.x + (q.x - b.x) * back, z: q.z + (q.z - b.z) * back };
    }
  }
  if (card) shot.card = card; else delete shot.card;
  const miss = (st.round === MAX_ROUNDS ? 0.7 : 1) * (st.round >= 4 ? style.late : 1) * (style.mood ? 0.2 + rand() * 2.6 : 1);
  shot.a += gauss(rand) * style.aim * miss;
  shot.p = Math.min(1, Math.max(0.06, shot.p * (1 + gauss(rand) * style.power * miss)));
  return shot;
}

/** Where a bot puts its ball before the first shot: the place with the best simple shot from a few random places. */
export function botSpot(hole, st, i, rand, style = NORMAL) {
  const spots = spawnSpots(hole);
  let best = null, bv = Infinity;
  for (let n = 0; n < 2 + style.think; n++) {
    const { x, y, z } = spots[Math.floor(rand() * spots.length)], at = { x, y: y + R, z }, me = { ...st, balls: st.balls.map((b, j) => (j === i ? { ...b, ...at } : b)) };
    const path = navPath(hole, me, x, z, y);
    for (const d of [5, 10]) {
      const q = path[Math.min(path.length - 1, d * 2)], r = q && simulate(hole, me, st.balls.map((_, j) => (j === i ? { a: Math.atan2(q.z - z, q.x - x), p: powerFor(Math.hypot(q.x - x, q.z - z) * 1.1), d: 0 } : null)), { only: i, limit: 7 });
      if (!r) continue;
      const g = r.gains[i], v = (g.sunk ? -12 : navCost(hole, r.st, r.st.balls[i]) + (g.out ? style.fall : 0)) - g.coins * style.coin;
      if (v < bv) { bv = v; best = at; }
    }
  }
  return best || (({ x, y, z }) => ({ x, y: y + R, z }))(spots[0]);
}

/** Does a bot pay for new cards? Only when it likes none of the offers and still has coins for a card after that. */
export const botReroll = (offers, cards, coins, cost, style = NORMAL) => cards.length < 3 && cost <= 2 && coins >= cost + 4 && !offers.some((id) => style.like.includes(id));

/** Cards that a bot buys, as indexes into its offers: first the cards that it likes, then the most expensive ones. */
export function botShop(offers, cards, coins, style = NORMAL) {
  const out = [];
  let room = 3 - cards.length;
  offers.map((id, k) => [CARDS[id].cost, k, style.like.includes(id) ? 9 : 0]).sort((a, b) => b[0] + b[2] - a[0] - a[2]).forEach(([cost, k]) => {
    if (room > 0 && cost <= coins) { coins -= cost; room--; out.push(k); }
  });
  return out;
}
