// Engine murni EchoBlock: pengaturan, pembuat pola nada + pengecoh, dan aturan skor.
// Dipakai bersama oleh client (solo), worker (room online), dan test. Tanpa I/O.

export const SCALES = {
  major: { name: 'Mayor', root: 60, intervals: [0, 2, 4, 5, 7, 9, 11], names: ['C', 'D', 'E', 'F', 'G', 'A', 'B'] },
  minor: { name: 'Minor', root: 57, intervals: [0, 2, 3, 5, 7, 8, 10], names: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] },
  pentatonic: { name: 'Pentatonik', root: 60, intervals: [0, 2, 4, 7, 9], names: ['C', 'D', 'E', 'G', 'A'] }
};
export const MAX_DEGREE = 9; // derajat 0..9 (sekitar 1,5 oktaf)

export const TIME_SIGS = {
  '3/4': { beats: 3, pulse: 1 },
  '4/4': { beats: 4, pulse: 1 },
  '5/4': { beats: 5, pulse: 1 },
  '6/8': { beats: 3, pulse: 1.5 } // 6 not delapan = 3 beat seperempat
};
export const STEP = 0.5; // grid terkecil = 1 not delapan (dalam beat)

export const DEFAULT_SETTINGS = {
  maxQuestionPlays: 2, // 1,2,3, 0 = tanpa batas
  questionReplayCost: 100,
  autoPlay: true,
  showLabels: false,
  metronome: false,
  countdown: true,
  choices: 4,
  cardPlays: 1, // 0 = buta, 1, 2, -1 = tanpa batas
  cardCost: 100,
  onWrong: 'end', // end | retry300 | retryFree
  missPenalty: 0,
  rounds: 6,
  basePot: 1000,
  timeSig: '4/4',
  bars: 2,
  bpm: 100,
  density: 'balanced',
  percussion: 'kick-snare',
  timbre: 'warm',
  vibrato: true,
  chords: true,
  pauses: true,
  roundTimer: 25, // detik, 0 = tanpa batas (online)
  speedBonus: true
};

export const PRESETS = {
  strict: { maxQuestionPlays: 1, questionReplayCost: 0, choices: 6, cardPlays: 0, cardCost: 0, onWrong: 'end', missPenalty: 250, density: 'dense', roundTimer: 15 },
  standard: { ...DEFAULT_SETTINGS },
  forgiving: { maxQuestionPlays: 0, questionReplayCost: 0, choices: 3, cardPlays: -1, cardCost: 0, onWrong: 'retryFree', missPenalty: 0, density: 'sparse', showLabels: true, roundTimer: 0 }
};

const OPTIONS = {
  maxQuestionPlays: [1, 2, 3, 0],
  questionReplayCost: [0, 100, 200, 300],
  choices: [2, 3, 4, 6],
  cardPlays: [0, 1, 2, -1],
  cardCost: [0, 100, 250, 350],
  onWrong: ['end', 'retry300', 'retryFree'],
  missPenalty: [0, 150, 250],
  rounds: [3, 6, 10, 15],
  basePot: [500, 1000, 1500, 2000],
  timeSig: ['3/4', '4/4', '5/4', '6/8', 'random'],
  bars: [1, 2, 3, 'random'],
  bpm: [75, 100, 130, 155, 'random'],
  density: ['sparse', 'balanced', 'dense'],
  percussion: ['none', 'kick-snare', 'full', 'syncopated'],
  timbre: ['warm', 'pluck', 'chip', 'random'],
  roundTimer: [15, 25, 40, 0]
};
const BOOLS = ['autoPlay', 'showLabels', 'metronome', 'countdown', 'vibrato', 'chords', 'pauses', 'speedBonus'];

// Bersihkan pengaturan dari input tak tepercaya: nilai di luar daftar diganti default.
export function sanitizeSettings(input = {}) {
  const out = { ...DEFAULT_SETTINGS };
  for (const [key, allowed] of Object.entries(OPTIONS)) {
    if (allowed.includes(input[key])) out[key] = input[key];
  }
  for (const key of BOOLS) {
    if (typeof input[key] === 'boolean') out[key] = input[key];
  }
  return out;
}

export function applyPreset(name) {
  return sanitizeSettings(PRESETS[name] || {});
}

// ---------- Musik ----------

export function degreeToMidi(scaleKey, degree) {
  const s = SCALES[scaleKey];
  const n = s.intervals.length;
  return s.root + 12 * Math.floor(degree / n) + s.intervals[((degree % n) + n) % n];
}

export function degreeName(scaleKey, degree) {
  const s = SCALES[scaleKey];
  return s.names[((degree % s.names.length) + s.names.length) % s.names.length];
}

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

const DURATIONS = {
  sparse: [4, 3, 2, 4, 2], // dalam grid not delapan
  balanced: [2, 2, 1, 3, 4, 2],
  dense: [1, 1, 2, 1, 2, 3]
};
const PAUSE_CHANCE = { sparse: 0.25, balanced: 0.18, dense: 0.12 };

export function resolveRoundParams(settings, rng = Math.random) {
  const timeSig = settings.timeSig === 'random' ? pick(Object.keys(TIME_SIGS), rng) : settings.timeSig;
  const bars = settings.bars === 'random' ? 1 + Math.floor(rng() * 3) : settings.bars;
  const bpm = settings.bpm === 'random' ? 80 + Math.floor(rng() * 14) * 5 : settings.bpm;
  const timbre = settings.timbre === 'random' ? pick(['warm', 'pluck', 'chip'], rng) : settings.timbre;
  const scale = pick(Object.keys(SCALES), rng);
  return { timeSig, bars, bpm, timbre, scale, totalBeats: bars * TIME_SIGS[timeSig].beats };
}

// Event: { startBeat, durationBeats, pitches: [derajat,...], vibrato: bool }. Jeda = celah antar event.
export function generateTarget(settings, params, rng = Math.random) {
  const slots = params.totalBeats / STEP;
  const durs = DURATIONS[settings.density];
  const events = [];
  let slot = 0;
  let degree = 2 + Math.floor(rng() * 4);
  while (slot < slots) {
    if (settings.pauses && events.length > 0 && rng() < PAUSE_CHANCE[settings.density]) {
      slot += pick([1, 2], rng);
      continue;
    }
    const len = Math.min(pick(durs, rng), slots - slot);
    degree = Math.max(0, Math.min(MAX_DEGREE - 2, degree + pick([-2, -1, -1, 0, 1, 1, 2], rng)));
    const pitches = [degree];
    if (settings.chords && rng() < 0.18) pitches.push(degree + 2);
    const duration = len * STEP;
    events.push({
      startBeat: slot * STEP,
      durationBeats: duration,
      pitches,
      vibrato: settings.vibrato && duration >= 1 && rng() < 0.3
    });
    slot += len;
  }
  return events;
}

const sig = (events) => JSON.stringify(events);
const clone = (events) => events.map((e) => ({ ...e, pitches: [...e.pitches] }));

function isValid(events, totalBeats) {
  const sorted = [...events].sort((a, b) => a.startBeat - b.startBeat);
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    if (e.durationBeats < STEP || e.startBeat < 0 || e.startBeat + e.durationBeats > totalBeats + 1e-9) return false;
    if (i > 0 && sorted[i - 1].startBeat + sorted[i - 1].durationBeats > e.startBeat + 1e-9) return false;
  }
  return true;
}

function mutatePitch(events, rng) {
  const out = clone(events);
  const count = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < count; i++) {
    const e = pick(out, rng);
    const shift = pick([-2, -1, 1, 2], rng);
    const moved = e.pitches[0] + shift;
    const top = e.pitches.length > 1 ? MAX_DEGREE - 2 : MAX_DEGREE;
    const next = moved < 0 || moved > top ? e.pitches[0] - shift : moved;
    const delta = next - e.pitches[0];
    e.pitches = e.pitches.map((p) => p + delta);
  }
  return out;
}

function mutateRhythm(events, totalBeats, rng) {
  const out = clone(events);
  const e = pick(out, rng);
  const kind = rng();
  if (kind < 0.4 && e.durationBeats >= 1) {
    e.durationBeats -= STEP; // perpendek -> muncul jeda
    if (e.durationBeats < 1) e.vibrato = false;
  } else if (kind < 0.7 && e.durationBeats >= 1) {
    const cut = STEP + Math.floor(rng() * (e.durationBeats / STEP - 1)) * STEP; // pecah jadi dua not
    const tail = { ...e, pitches: [...e.pitches], startBeat: e.startBeat + cut, durationBeats: e.durationBeats - cut, vibrato: false };
    e.durationBeats = cut;
    e.vibrato = false;
    out.push(tail);
  } else {
    e.startBeat += pick([-STEP, STEP], rng); // geser ke celah di sebelahnya
  }
  return isValid(out, totalBeats) ? out.sort((a, b) => a.startBeat - b.startBeat) : events;
}

function mutateArticulation(events, settings, rng) {
  const out = clone(events);
  const sustained = out.filter((e) => e.durationBeats >= 1);
  if (settings.vibrato && sustained.length && rng() < 0.6) {
    const e = pick(sustained, rng);
    e.vibrato = !e.vibrato;
    return out;
  }
  if (out.length < 2) return out;
  const i = Math.floor(rng() * (out.length - 1));
  [out[i].pitches, out[i + 1].pitches] = [out[i + 1].pitches, out[i].pitches];
  return out;
}

export function makeDistractors(target, settings, params, count, rng = Math.random) {
  const seen = new Set([sig(target)]);
  const result = [];
  let guard = 0;
  while (result.length < count && guard++ < 600) {
    const roll = rng();
    let cand = roll < 0.4 ? mutatePitch(target, rng)
      : roll < 0.7 ? mutateRhythm(target, params.totalBeats, rng)
        : mutateArticulation(target, settings, rng);
    if (guard > 100) cand = mutatePitch(mutateRhythm(cand, params.totalBeats, rng), rng); // gabungan bila sulit unik
    const key = sig(cand);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cand);
  }
  return result;
}

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Ronde lengkap. `correctIndex` hanya untuk server/solo: jangan kirim ke klien sebelum reveal.
export function generateRound(settings, rng = Math.random) {
  const params = resolveRoundParams(settings, rng);
  const target = generateTarget(settings, params, rng);
  const wrong = makeDistractors(target, settings, params, settings.choices - 1, rng);
  const options = shuffle([target, ...wrong], rng);
  return { ...params, target, options, correctIndex: options.findIndex((o) => o === target) };
}

// Hapus kunci jawaban sebelum dikirim ke klien.
export function publicRound(round, reveal = false) {
  const { correctIndex, ...rest } = round;
  return reveal ? { ...rest, correctIndex } : rest;
}

// Durasi (ms) hitung mundur + pola target, untuk sinkronisasi timer di server.
export function roundDurations(round, settings) {
  const beatMs = 60000 / round.bpm;
  return {
    countdownMs: settings.countdown ? Math.round(3 * beatMs) : 0,
    sequenceMs: Math.round(round.totalBeats * beatMs)
  };
}

// ---------- Status pemain per ronde & skor ----------

export const SPEED_BONUS_MAX = 250;
export const STREAK_STEP = 50;
export const STREAK_CAP = 250;

export function newPlayerRound() {
  return { questionPlays: 1, cardPlays: {}, wrong: [], answer: null, done: false, correct: false, spent: 0, remainingRatio: 0 };
}

// Putar ulang pertanyaan. Pemutaran pertama (otomatis di awal ronde) sudah dihitung gratis.
export function requestQuestionPlay(settings, pr) {
  if (pr.done) return { ok: false, error: 'Ronde sudah selesai.' };
  if (settings.maxQuestionPlays !== 0 && pr.questionPlays >= settings.maxQuestionPlays) {
    return { ok: false, error: 'Batas putar ulang pertanyaan habis.' };
  }
  pr.questionPlays += 1;
  pr.spent += settings.questionReplayCost;
  return { ok: true };
}

export function requestCardPlay(settings, pr, index, optionCount) {
  if (pr.done) return { ok: false, error: 'Ronde sudah selesai.' };
  if (!Number.isInteger(index) || index < 0 || index >= optionCount) return { ok: false, error: 'Kartu tidak valid.' };
  if (pr.wrong.includes(index)) return { ok: false, error: 'Kartu ini sudah dicoret.' };
  const used = pr.cardPlays[index] || 0;
  if (settings.cardPlays !== -1 && used >= settings.cardPlays) return { ok: false, error: 'Batas dengar kartu habis.' };
  pr.cardPlays[index] = used + 1;
  pr.spent += settings.cardCost;
  return { ok: true };
}

// Kunci jawaban. `remainingRatio` (0..1) = sisa waktu untuk bonus kecepatan.
export function submitGuess(settings, round, pr, index, remainingRatio = 0) {
  if (pr.done) return { ok: false, error: 'Kamu sudah mengunci jawaban.' };
  if (!Number.isInteger(index) || index < 0 || index >= round.options.length) return { ok: false, error: 'Pilihan tidak valid.' };
  if (pr.wrong.includes(index)) return { ok: false, error: 'Kartu ini sudah dicoret.' };
  pr.answer = index;
  if (index === round.correctIndex) {
    pr.done = true;
    pr.correct = true;
    pr.remainingRatio = remainingRatio;
    return { ok: true, correct: true };
  }
  if (settings.onWrong === 'end') {
    pr.done = true;
    return { ok: true, correct: false };
  }
  pr.wrong.push(index);
  if (settings.onWrong === 'retry300') pr.spent += 300;
  return { ok: true, correct: false, retry: true };
}

// Hitung perubahan skor ronde. Panggil saat reveal; `pr.done` bernilai false = tidak menjawab.
export function scoreRound(settings, pr, streakBefore, online = false) {
  if (!pr.correct) {
    return { delta: -settings.missPenalty, streak: 0, pot: 0, speed: 0, streakBonus: 0, zeroPlay: false };
  }
  const pot = Math.max(0, settings.basePot - pr.spent);
  const speed = online && settings.speedBonus && settings.roundTimer > 0
    ? Math.round(SPEED_BONUS_MAX * Math.max(0, Math.min(1, pr.remainingRatio)))
    : 0;
  const streak = streakBefore + 1;
  const streakBonus = Math.min(STREAK_CAP, (streak - 1) * STREAK_STEP);
  const zeroPlay = Object.keys(pr.cardPlays).length === 0;
  return { delta: pot + speed + streakBonus, streak, pot, speed, streakBonus, zeroPlay };
}
