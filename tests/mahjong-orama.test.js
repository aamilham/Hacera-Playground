import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countOf, isFlower, newWall } from '../games/mahjong/engine.js';
import { ROWS, jokersOf, oramaDistance, oramaScore, oramaWaits } from '../games/mahjong/orama.js';

// "123m 55p 7z 4f J": m characters, p dots, s bamboo, z winds 1-4 and dragons 5-7 (red, green, white). J: a joker. The joker tile is 9 bamboo here.
const JOKER = 26;
const T = (text) => text.split(' ').filter(Boolean).flatMap((g) => (/^J+$/.test(g) ? Array(g.length).fill(JOKER) : [...g.slice(0, -1)].map((n) => 'mpsz'.indexOf(g.at(-1)) * 9 - 1 + Number(n))));
const meld = (text, closed = false) => { const t = T(text); return { k: t.length === 4 ? 'kong' : t[0] === t[1] ? 'pong' : 'chow', t, ...(closed ? { closed } : {}) }; };
const RED = [38, 39, 40, 41], BLACK = [34, 35, 36, 37];
const score = (hand, { melds = [], open = true, ...context } = {}) => oramaScore(T(hand), melds.map((m) => (typeof m === 'string' ? meld(m) : m)), { jokers: [JOKER], flowers: [], seat: 2, table: 0, self: false, ...context });
const rows = (r) => Object.fromEntries(r.rows.map((x) => [x.no, x.points]));

// The 20 examples of https://majiang.id/berita/olahraga/contoh-hitungan-poin-108-orama/ : rows and points. An open set stands for "not a closed hand".
test('the points are the same as in the 20 published examples', () => {
  const list = [
    [4, '456m 789m 234p 55p', { melds: ['777p'] }, { 26: 2, 35: 2 }],
    [6, '456m 789m 234p 55p', { melds: ['678s'] }, { 1: 2, 26: 2, 35: 2 }],
    [8, '456m 789m 234p 88p', { melds: ['678s'], self: true }, { 1: 2, 17: 1, 24: 1, 26: 2, 35: 2 }],
    [5, '456m 789m 234p 88p', { melds: ['555z'] }, { 20: 2, 24: 1, 26: 2 }],
    [8, '456m 789m 234p 88p', { melds: ['555z'], self: true, seat: 0, flowers: [38] }, { 17: 1, 20: 2, 24: 1, 26: 2, 30: 1, 31: 1 }],
    [4, '456m 789m 234p 55p', { melds: ['111z'], seat: 0 }, { 22: 1, 23: 1, 26: 2 }],
    [4, '456m 78m J 234p 88p', { melds: ['555z'] }, { 20: 2, 24: 1, 25: 1 }],
    [8, '444m 777m 222p 55p', { melds: ['555z'], self: true }, { 2: 3, 17: 1, 20: 2, 26: 2 }],
    [7, '234m 456m 777m 99m', { melds: ['555z'] }, { 3: 3, 20: 2, 26: 2 }],
    [9, '123m 456m 789m 55p', { melds: ['234s'] }, { 1: 2, 4: 3, 26: 2, 35: 2 }],
    [8, '111m 999m 111p 99p', { melds: ['333z'], seat: 1 }, { 2: 3, 5: 3, 26: 2 }],
    [8, '666z 234m 678p 77z', { melds: ['555z'] }, { 6: 3, 20: 2, 21: 1, 26: 2 }],
    [30, '234m 456m 678m 22m', { melds: ['555m'] }, { 8: 25, 24: 1, 26: 2, 35: 2 }],
    [19, '234m 456m 67m J 22m', { melds: ['555m'] }, { 8: 15, 24: 1, 25: 1, 35: 2 }],
    [33, '666z 777z 234m 99p', { melds: ['555z'], self: true }, { 9: 30, 17: 1, 26: 2 }],
    [14, '234m 456m 678p JJ', { melds: ['345s'] }, { 1: 2, 27: 10, 35: 2 }],
    [5, '456m 789m 234p 55p', { melds: [meld('5555z', true)], flowers: [35] }, { 18: 1, 20: 2, 26: 2 }], // example 18, here as a closed hand
    [10, '234m 456m 678p 345s 22p', { self: true }, { 1: 2, 19: 3, 24: 1, 26: 2, 35: 2 }]
  ];
  for (const [points, hand, o, want] of list) {
    const r = score(hand, o);
    assert.deepEqual(rows(r), want, hand); assert.equal(r.points, points, hand);
  }
  // Examples 13 and 19 count own draw (1) and closed hand (1). By the table, such a hand has row 19 (3) instead of rows 17 and 18.
  assert.deepEqual(rows(score('1133m 2255p 77s 1155z', { self: true })), { 7: 20, 19: 3 });
  assert.deepEqual(rows(score('19m 19p 19s 12345677z', { jokers: [4], self: true })), { 14: 40, 19: 3, 26: 2 });
});

test('big hands and the rows that do not count together', () => {
  assert.deepEqual(rows(score('55p', { melds: ['111z', '222z', '333z', '444z'] })), { 3: 3, 13: 40, 26: 2 }); // no row 2, 22, 23
  assert.deepEqual(rows(score('123m 44z', { melds: ['111z', '222z', '333z'] })), { 3: 3, 12: 35, 26: 2 });
  assert.deepEqual(rows(score('55z', { melds: ['111z', '222z', '666z', '777z'] })), { 6: 3, 10: 30, 26: 2 }); // no row 2, 21, 22
  assert.deepEqual(rows(score('99m', { melds: ['111m', '111p', '999p', '111s'] })), { 2: 3, 11: 30, 26: 2, 35: 2 });
  assert.deepEqual(rows(score('33p', { melds: ['2222m', '5555p', '4444z', '6666z'].map((m) => meld(m)) })), { 16: 50, 21: 1, 26: 2 });
  assert.deepEqual(rows(score('11112345678999p')), { 4: 3, 15: 40, 18: 1, 26: 2, 35: 2 });
  assert.deepEqual(rows(score('1122334455667p J')), { 8: 15, 7: 10, 18: 1, 25: 1, 35: 2 }); // 7 pairs of one suit are worth more than 4 runs of one suit
  assert.deepEqual(rows(score('2222m 8888p 11z 44z 77z')), { 7: 20, 18: 1 }); // no row 24, 26
});

test('jokers: a pair, a trio, 4 jokers, and the choice of the best way', () => {
  assert.deepEqual(rows(score('234m 456m 678p 55p JJJ')), { 18: 1, 28: 20, 35: 2 });
  assert.deepEqual(rows(score('234m 456m 55p JJJ', { melds: ['111z'] })), { 22: 1, 28: 20 });
  // 4 jokers without a complete hand win only in the own turn. With a complete hand they still count 10.
  assert.equal(score('147m 258p 36s 12z JJJJ'), null);
  assert.deepEqual(rows(score('147m 258p 36s 12z JJJJ', { self: true })), { 19: 3, 29: 10 });
  assert.equal(score('234m 456m 678p J JJJ JJ'.replace(' JJJ JJ', 'JJJ') + ' 5p').rows.some((r) => r.no === 29), true);
  // The groups have the real tiles, and every tile only once.
  const hand = T('234m 46m 678p 55p JJ 1z').slice(0, 12), full = [...hand, ...T('77s')], r = oramaScore(full, [], { jokers: [JOKER], flowers: [], seat: 0, table: 0, self: false });
  assert.deepEqual(r.groups.flat().sort((a, b) => a - b), [...full].sort((a, b) => a - b));
});

test('jokers: a pair or a trio of jokers completes the big rows of dragons and winds, and still counts itself', () => {
  assert.deepEqual(rows(score('222z 333z 444z 234m JJ', { seat: 0 })), { 3: 3, 12: 25, 18: 1, 27: 10 });
  assert.deepEqual(rows(score('66z 777z 234m 678p JJJ')), { 6: 3, 18: 1, 21: 1, 28: 20 });
  assert.deepEqual(rows(score('666z 777z 234m 99p JJJ')), { 9: 20, 18: 1, 28: 20 });
  assert.deepEqual(rows(score('111z 222z 333z 55z JJJ')), { 10: 20, 13: 30, 18: 1, 28: 20 });
  assert.deepEqual(rows(score('1133m 2255p 77s 11z JJ')), { 7: 10, 18: 1, 27: 10 }); // the table does not exclude row 27 for 7 pairs
  assert.deepEqual(rows(score('1133m 2255p 77s 1z 2z JJ')), { 7: 10, 18: 1, 25: 2 });
});

test('jokers: 13 orphans, 9 gates, and flower tiles as jokers', () => {
  assert.deepEqual(rows(score('19m 19p 1s 1234567z JJ')), { 14: 30, 18: 1, 25: 2 });
  assert.equal(score('19m 19p 1s 1234567z JJ', { melds: ['555p'] }), null);
  assert.deepEqual(rows(score('111234678999m JJ')), { 15: 30, 18: 1, 27: 10, 35: 2 }); // the pair of jokers is 5 5
  assert.deepEqual(rows(score('111456789999m JJ')), { 4: 3, 15: 30, 18: 1, 25: 2, 35: 2 }); // the jokers are 2 and 3, so they are not a pair
  const r = oramaScore([...T('234m 456m 678p 55p'), 34, 36, 37], [], { jokers: BLACK, flowers: [38], seat: 0, table: 0, self: true });
  assert.deepEqual(rows(r), { 19: 3, 28: 20, 30: 1, 31: 1 }); assert.deepEqual(r.groups.at(-1), [34, 36, 37]);
});

test('flowers count for the winner', () => {
  const f = (flowers, seat = 0) => { const { 18: closed, 26: none, ...rest } = rows(score('123m 456m 789p 234s 55z', { flowers, seat })); return rest; };
  assert.deepEqual(f([38, 39]), { 30: 2, 31: 1 });
  assert.deepEqual(f([34, 38]), { 30: 1, 31: 2 });
  assert.deepEqual(f(BLACK), { 32: 3 });
  assert.deepEqual(f([...RED, 35], 1), { 33: 7 }); // row 31 does not count with row 32 or 33, also not for a flower of the other color
  assert.deepEqual(f([...BLACK, 38]), { 30: 1, 32: 3 });
  assert.deepEqual(f([...RED, ...BLACK]), { 34: 10 });
  assert.deepEqual(rows(score('147m 258p 36s 123456z', { flowers: [...RED, ...BLACK], self: true })), { 19: 3, 34: 10 }); // 8 flowers win without a complete hand
});

test('the marker shows the joker', () => {
  assert.deepEqual([0, 8, 17, 19, 27, 30, 31, 33].map((m) => jokersOf(m)[0]), [1, 0, 9, 20, 28, 27, 32, 31]);
  assert.deepEqual([jokersOf(39), jokersOf(35)], [BLACK, RED]);
});

test('the fast win check, the points, and the list of missing tiles always agree', () => {
  let a = 7; const rand = () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return a / 0x7fffffff; };
  let wins = 0;
  for (let i = 0; i < 1500; i++) {
    const jokers = jokersOf(Math.floor(rand() * 34)), few = newWall(rand).filter((t) => !isFlower(t) && (i % 3 ? t < 9 || t > 26 : t < 27)), n = i % 5;
    const wild = Array(n).fill(jokers[0]), rest = few.filter((t) => t !== jokers[0]).slice(0, 13 - n), context = { jokers, flowers: [], seat: 1, table: 0 };
    const list = oramaWaits([...wild, ...rest], [], context), c = countOf(rest);
    for (let t = 0; t < 34; t++) {
      if (t === jokers[0] || c[t] >= 4) continue;
      const r = oramaScore([...wild, ...rest, t], [], { ...context, self: false }), d = oramaDistance(countOf([...rest, t]), 0, n);
      assert.equal(d < 0, r !== null, `${wild} ${rest} ${t}`); assert.equal(list.some((x) => x.t === t && x.hu === r?.points), r !== null);
      if (r) { wins++; assert.equal(r.points, r.rows.reduce((p, x) => p + x.points, 0)); assert.equal(r.groups.flat().length, 14); for (const x of r.rows) assert.ok(ROWS[x.no]); }
    }
  }
  assert.ok(wins > 300);
});
