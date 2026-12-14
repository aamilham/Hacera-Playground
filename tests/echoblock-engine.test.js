import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS, applyPreset, generateRound, newPlayerRound, publicRound,
  requestCardPlay, requestQuestionPlay, sanitizeSettings, scoreRound, submitGuess
} from '../games/echoblock/engine.js';

test('sanitizeSettings keeps valid values and drops invalid ones', () => {
  const s = sanitizeSettings({ choices: 6, basePot: 9999, vibrato: false, timeSig: '6/8', onWrong: 'hack' });
  assert.equal(s.choices, 6);
  assert.equal(s.basePot, DEFAULT_SETTINGS.basePot);
  assert.equal(s.vibrato, false);
  assert.equal(s.timeSig, '6/8');
  assert.equal(s.onWrong, DEFAULT_SETTINGS.onWrong);
  assert.equal(applyPreset('strict').cardPlays, 0);
});

test('generateRound makes unique options with exactly one correct, across many seeds', () => {
  for (const choices of [2, 3, 4, 6]) {
    for (let i = 0; i < 60; i++) {
      const s = sanitizeSettings({ choices, timeSig: 'random', bars: 'random', bpm: 'random', density: ['sparse', 'balanced', 'dense'][i % 3] });
      const r = generateRound(s);
      assert.equal(r.options.length, choices);
      assert.equal(new Set(r.options.map((o) => JSON.stringify(o))).size, choices);
      assert.equal(JSON.stringify(r.options[r.correctIndex]), JSON.stringify(r.target));
      for (const o of r.options) {
        assert.ok(o.length > 0);
        for (const e of o) assert.ok(e.startBeat >= 0 && e.startBeat + e.durationBeats <= r.totalBeats + 1e-9);
      }
    }
  }
});

test('publicRound hides the answer until reveal', () => {
  const r = generateRound(DEFAULT_SETTINGS);
  assert.equal('correctIndex' in publicRound(r), false);
  assert.equal(publicRound(r, true).correctIndex, r.correctIndex);
  assert.equal(JSON.stringify(publicRound(r)).includes('isCorrect'), false);
});

test('play limits and costs', () => {
  const s = sanitizeSettings({ maxQuestionPlays: 2, questionReplayCost: 200, cardPlays: 1, cardCost: 250 });
  const pr = newPlayerRound();
  assert.equal(requestQuestionPlay(s, pr).ok, true);
  assert.equal(requestQuestionPlay(s, pr).ok, false);
  assert.equal(requestCardPlay(s, pr, 1, 4).ok, true);
  assert.equal(requestCardPlay(s, pr, 1, 4).ok, false);
  assert.equal(requestCardPlay(s, pr, 9, 4).ok, false);
  assert.equal(pr.spent, 450);
});

test('scoring: 0-play correct gets full pot + streak, wrong ends round, retry eliminates card', () => {
  const round = { options: [[], [], []], correctIndex: 1 };
  const s = sanitizeSettings({ basePot: 1000, onWrong: 'end', missPenalty: 150 });
  const a = newPlayerRound();
  assert.equal(submitGuess(s, round, a, 1).correct, true);
  const sa = scoreRound(s, a, 2);
  assert.deepEqual([sa.pot, sa.streakBonus, sa.delta, sa.zeroPlay, sa.streak], [1000, 100, 1100, true, 3]);

  const b = newPlayerRound();
  assert.equal(submitGuess(s, round, b, 0).correct, false);
  assert.equal(b.done, true);
  assert.equal(scoreRound(s, b, 4).delta, -150);
  assert.equal(scoreRound(s, b, 4).streak, 0);

  const r = sanitizeSettings({ onWrong: 'retry300' });
  const c = newPlayerRound();
  assert.equal(submitGuess(r, round, c, 2).retry, true);
  assert.equal(submitGuess(r, round, c, 2).ok, false); // sudah dicoret
  submitGuess(r, round, c, 1);
  assert.equal(scoreRound(r, c, 0).pot, 700);
});

test('speed bonus only online with a timer', () => {
  const round = { options: [[], []], correctIndex: 0 };
  const s = sanitizeSettings({ roundTimer: 25, speedBonus: true });
  const pr = newPlayerRound();
  submitGuess(s, round, pr, 0, 0.5);
  assert.equal(scoreRound(s, pr, 0, true).speed, 125);
  assert.equal(scoreRound(s, pr, 0, false).speed, 0);
});
