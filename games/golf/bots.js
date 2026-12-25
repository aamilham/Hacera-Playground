// Bot players. Pure JavaScript. A bot tries shots in the engine and picks a robust one.
import { CARDS, MAX_ROUNDS, R, SHOT_SPEED, SURF, navCost, navPath, simulate } from './engine.js';

const S = SURF.stone;
const reachOf = (p) => { const v = p * SHOT_SPEED; return v / S.k - (S.a / (S.k * S.k)) * Math.log(1 + (S.k * v) / S.a); };
// Launch power for a rolling distance on stone.
function powerFor(d) {
  let lo = 0.05, hi = 1;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (reachOf(m) < d) lo = m; else hi = m; }
  return hi;
}

const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(Math.PI * 2 * r());

export const SKILL = { aim: 0.028, power: 0.045 };

/** Pick a shot for ball i. `cards` is the bot's hand. */
export function botShot(hole, st, i, cards, rand, skill = SKILL) {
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
    if (g.sunk) return -12 + g.at * 0.1 - g.coins;
    const c = navCost(hole, r.st, e);
    return (g.out ? Math.max(c, start) + 5 : c) - g.coins * 1.5;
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
  for (const s of [0.09, 0.05]) for (let k = 0; k < 4; k++) { best = top(); add(best.shot.a + gauss(rand) * s, best.shot.p * (1 + gauss(rand) * s * 1.6)); }
  if (hole.movers || hole.fields || hole.carries) for (const d of [0.8, 1.6, 2.4]) { best = top(); add(best.shot.a, best.shot.p, d); }
  if (!card && rand() < 0.6) {
    best = top();
    for (const id of ['lompat', 'magnet']) if (cards.includes(id)) add(best.shot.a, best.shot.p, best.shot.d, id);
  }

  // Prefer a shot that still works with a small error.
  top();
  let pick = pool[0], pv = Infinity;
  for (const c of pool.slice(0, 4)) {
    let v = c.v;
    for (const [ea, ep] of [[-0.035, 0], [0.035, 0], [0, 0.07], [0, -0.07]]) v += tryShot({ ...c.shot, a: c.shot.a + ea, p: c.shot.p * (1 + ep) });
    if (v < pv) { pv = v; pick = c; }
  }
  const shot = { ...pick.shot };
  if (shot.card) card = shot.card;

  // Attack cards: aim at the leading rival.
  if (!card && rand() < 0.55) {
    const lead = costs.reduce((m, c, j) => (j !== i && c < (m < 0 ? Infinity : costs[m]) ? j : m), -1);
    const id = cards.find((c) => ['bom', 'tembok', 'es', 'berat', 'hantu'].includes(c));
    if (id && CARDS[id].aim === 'self') card = { id };
    else if (id && lead >= 0 && costs[lead] < Infinity) {
      const b = st.balls[lead], p = navPath(hole, st, b.x, b.z, b.y - R), q = p[Math.min(p.length - 1, id === 'bom' ? 1 : 5)];
      const back = id === 'bom' ? 0.8 : 0; // push the rival away from the hole
      if (q && Math.hypot(q.x - me.x, q.z - me.z) > (id === 'bom' ? 3.2 : 1.5)) card = { id, x: q.x + (q.x - b.x) * back, z: q.z + (q.z - b.z) * back };
    }
  }
  if (card) shot.card = card; else delete shot.card;
  const last = st.round === MAX_ROUNDS ? 0.7 : 1;
  shot.a += gauss(rand) * skill.aim * last;
  shot.p = Math.min(1, Math.max(0.06, shot.p * (1 + gauss(rand) * skill.power * last)));
  return shot;
}

/** Cards that a bot buys, as indexes into its offers. */
export function botShop(offers, cards, coins) {
  const out = [];
  let room = 3 - cards.length;
  offers.map((id, k) => [CARDS[id].cost, k]).sort((a, b) => b[0] - a[0]).forEach(([cost, k]) => {
    if (room > 0 && cost <= coins) { coins -= cost; room--; out.push(k); }
  });
  return out;
}
