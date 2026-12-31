import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, chows, countOf, distance, isFlower, isWin, nameOf, newWall, outs, waits, winGroups } from '../games/mahjong/engine.js';

// '123m 55p 789s 11z': m characters, p dots, s bamboo, z winds and dragons 1-7
export const T = (text) => text.split(' ').flatMap((g) => [...g.slice(0, -1)].map((n) => 'mpsz'.indexOf(g.at(-1)) * 9 + Number(n) - 1));
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

test('wall: 144 tiles, 4 of each and 1 of each flower', () => {
  const w = newWall(mulberry(1));
  assert.equal(w.length, 144);
  for (let t = 0; t < 42; t++) { assert.equal(w.filter((x) => x === t).length, isFlower(t) ? 1 : 4); assert.ok(nameOf(t).length > 2); }
  assert.equal(new Set(Array.from({ length: 42 }, (_, t) => nameOf(t))).size, 42);
  assert.notDeepEqual(w, newWall(mulberry(2)));
});

test('win check: 4 sets and 1 pair', () => {
  for (const h of ['123m 456m 789m 123p 55p', '111m 222m 333m 444p 55z', '111222333m 45677p', '123m 123m 123m 99s 777z', '11123456789999m', '111z 222z 333z 444z 55z']) assert.ok(isWin(T(h)), h);
  for (const h of ['123m 456m 789m 123p 56p', '129m 456m 789m 123p 55p', '891m 456m 789m 123p 55p', '123z 456m 789m 123p 55p', '567z 456m 789m 123p 55p', '111m 222m 333m 44p 55z', '19m 19p 19s 1234567z 1m']) assert.ok(!isWin(T(h)), h);
});

test('win check: the pair is hard to find', () => {
  assert.ok(isWin(T('11222333444m 555p'))); // 11 + 222 333 444, or 234 234 234 with 11
  assert.ok(isWin(T('22333444555m 678p'))); // the pair can be 2 or 5
  for (let n = 1; n < 10; n++) assert.ok(isWin(T(`1112345678999${n}m`)), `nine gates with ${n}`);
  assert.ok(isWin(T('11112222333345m')), '33 + 111 123 222 345');
  assert.ok(!isWin(T('11112222333346m')));
  assert.ok(!isWin(T('123m 456m 789m 1234p 5p')));
  assert.ok(isWin(T('123m 456m 789m 2345p 5p')));
});

test('win check: sets on the table and kongs', () => {
  assert.ok(isWin(T('123m 456m 789m 55p'), 1)); // a kong is 1 set, so 11 tiles stay
  assert.ok(isWin(T('123m 55p'), 3)); assert.ok(isWin(T('55p'), 4));
  assert.ok(!isWin(T('56p'), 4)); assert.ok(!isWin(T('1111m 456m 789m 5p'), 1), 'a kong that is not on the table is not a set of 4');
  assert.ok(isWin(T('1111m 23m 456m 55p'), 1), 'the fourth tile is part of a run');
  assert.ok(!isWin(T('123m 456m 789m 55p')), 'too few tiles'); assert.ok(!isWin(T('123m 456m 789m 123p 55p'), 1), 'too many tiles');
  assert.ok(!isWin([...T('123m 456m 789m 123p 5p'), 34]), 'a flower is never part of a hand');
});

test('win check: seven pairs', () => {
  assert.ok(isWin(T('11m 33m 55p 77p 99s 11z 66z')));
  assert.ok(isWin(T('1111m 55p 77p 99s 11z 66z')), 'four of a kind are 2 pairs');
  assert.ok(isWin(T('1111m 5555p 7777s 66z')));
  assert.ok(!isWin(T('111m 3m 55p 77p 99s 11z 66z')));
  assert.ok(!isWin(T('11m 33m 55p 77p 99s 1z'), 1), 'not with an open set'); assert.ok(!isWin(T('11m 33m 55p 77p'), 2));
  assert.equal(winGroups(T('1111m 55p 77p 99s 11z 66z')).length, 7);
  assert.equal(winGroups(T('11m 22m 33m 44p 55p 66p 77z')).length, 5, 'also 4 sets and 1 pair');
});

test('tiles that win', () => {
  assert.deepEqual(waits(T('123m 456m 789m 123p 5p')), T('5p'));
  assert.deepEqual(waits(T('123m 456m 789m 55p 34s')), T('25s'));
  assert.deepEqual(waits(T('1112345678999m')), T('123456789m'));
  assert.deepEqual(waits(T('11m 33m 55p 77p 99s 11z 6z')), T('6z'));
  assert.deepEqual(waits(T('111m 55p 77p 99s 11z 66z')), T('1m'), 'the fourth tile makes the second pair');
  assert.deepEqual(waits(T('123m 55p 34s'), 2), T('25s'));
  assert.deepEqual(waits(T('5555p'), 3), [], 'no fifth tile exists'); assert.deepEqual(waits(T('5p'), 4), T('5p'));
  assert.deepEqual(waits(T('123m 456m 789m 12p 1z')), []);
});

test('chow: only runs in one suit', () => {
  assert.deepEqual(chows(T('1245m'), 2), [[0, 1], [1, 3], [3, 4]]);
  assert.deepEqual(chows(T('89m 1p 23p'), 9), [T('23p')]);
  assert.deepEqual(chows(T('89m'), 9), []); assert.deepEqual(chows(T('1p 89m'), 8), []); assert.deepEqual(chows(T('23z'), 27), []);
});

test('the distance agrees with the win check, and useful tiles bring the hand closer', () => {
  const rand = mulberry(7);
  let complete = 0;
  for (let k = 0; k < 9000; k++) {
    // Few kinds of tiles, so complete hands are common.
    const pool = Array.from({ length: 56 }, (_, i) => (k % 2 ? i >> 2 : [0, 1, 2, 3, 4, 5, 6, 7, 8, 30, 31, 12, 13, 14][i >> 2])), melds = k % 5, hand = [];
    while (hand.length < 14 - 3 * melds) hand.push(...pool.splice(Math.floor(rand() * pool.length), 1));
    const c = countOf(hand); assert.equal(distance(c, melds) === -1, isWin(hand, melds), JSON.stringify(hand)); if (isWin(hand, melds)) complete++;
    hand.pop();
    const d = countOf(hand), left = d.map((n) => 4 - n), u = outs(d, melds, left), slow = [];
    for (let t = 0; t < KINDS; t++) if (left[t] > 0) { d[t]++; if (distance(d, melds) < u.d) slow.push(t); d[t]--; }
    assert.deepEqual([...u.tiles].sort((a, b) => a - b), slow); assert.equal(u.n, slow.reduce((a, t) => a + left[t], 0));
    if (waits(hand, melds).length) { assert.equal(u.d, 0); assert.deepEqual(waits(hand, melds), slow); }
  }
  assert.ok(complete > 60, `${complete} complete hands`);
});
