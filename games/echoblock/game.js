import { getOrCreatePlayerId, getSavedNickname, getWorkerBaseUrl, setSavedNickname } from '/shared/config.js';
import { checkServerHealth, createOnlineRoom, RoomSocketClient } from '/shared/network.js';
import {
  DEFAULT_SETTINGS, PRESETS, applyPreset, generateRound, newPlayerRound, requestCardPlay,
  requestQuestionPlay, sanitizeSettings, scoreRound, submitGuess
} from './engine.js';
import { pitchRange, renderRoll } from './roll.js';
import { playPattern, playTone, stopAllAudio, unlockAudio } from './synth.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LETTERS = 'ABCDEF';
const SESSION_KEY = 'echoblock_session';

const yn = [[true, 'Aktif'], [false, 'Mati']];
const SCHEMA = [
  { group: 'Aturan Pertanyaan' },
  { key: 'maxQuestionPlays', label: 'Maks. putar pertanyaan', opts: [[1, '1x (tanpa ulang)'], [2, '2x'], [3, '3x'], [0, 'Tanpa batas']] },
  { key: 'questionReplayCost', label: 'Biaya putar ulang', opts: [[0, 'Gratis'], [100, '-100'], [200, '-200'], [300, '-300']] },
  { key: 'autoPlay', label: 'Putar otomatis di awal', opts: yn },
  { key: 'showLabels', label: 'Label nada di grid', opts: yn },
  { key: 'metronome', label: 'Klik metronom', opts: yn },
  { key: 'countdown', label: 'Hitung mundur 3-2-1', opts: yn },
  { group: 'Kartu Jawaban' },
  { key: 'choices', label: 'Jumlah kartu', opts: [[2, '2'], [3, '3'], [4, '4'], [6, '6']] },
  { key: 'cardPlays', label: 'Dengar per kartu', opts: [[0, '0 (buta)'], [1, '1x'], [2, '2x'], [-1, 'Tanpa batas']] },
  { key: 'cardCost', label: 'Biaya dengar kartu', opts: [[0, 'Gratis'], [100, '-100'], [250, '-250'], [350, '-350']] },
  { key: 'onWrong', label: 'Jika salah', opts: [['end', 'Ronde selesai'], ['retry300', 'Coba lagi (-300)'], ['retryFree', 'Coba lagi (gratis)']] },
  { key: 'missPenalty', label: 'Penalti ronde gagal', opts: [[0, '0'], [150, '-150'], [250, '-250']] },
  { group: 'Musik & Ritme' },
  { key: 'rounds', label: 'Jumlah ronde', opts: [[3, '3'], [6, '6'], [10, '10'], [15, '15']] },
  { key: 'basePot', label: 'Pot dasar', opts: [[500, '500'], [1000, '1.000'], [1500, '1.500'], [2000, '2.000']] },
  { key: 'timeSig', label: 'Birama', opts: [['3/4', '3/4 Waltz'], ['4/4', '4/4 Standar'], ['5/4', '5/4 Ganjil'], ['6/8', '6/8 Majemuk'], ['random', 'Acak']] },
  { key: 'bars', label: 'Panjang (bar)', opts: [[1, '1'], [2, '2'], [3, '3'], ['random', 'Acak 1–3']] },
  { key: 'bpm', label: 'Tempo', opts: [[75, '75 BPM'], [100, '100 BPM'], [130, '130 BPM'], [155, '155 BPM'], ['random', 'Acak 80–145']] },
  { key: 'density', label: 'Kepadatan not', opts: [['sparse', 'Jarang (mudah)'], ['balanced', 'Seimbang'], ['dense', 'Padat (sulit)']] },
  { key: 'percussion', label: 'Perkusi latar', opts: [['none', 'Tanpa'], ['kick-snare', 'Kick & Snare'], ['full', 'Kick, Snare & Hi-Hat'], ['syncopated', 'Sinkopasi']] },
  { key: 'timbre', label: 'Timbre synth', opts: [['warm', 'Warm Keys'], ['pluck', 'Pluck Bell'], ['chip', '8-Bit Chiptune'], ['random', 'Acak']] },
  { key: 'vibrato', label: 'Vibrato', opts: yn },
  { key: 'chords', label: 'Akor', opts: yn },
  { key: 'pauses', label: 'Jeda', opts: yn },
  { group: 'Multiplayer', online: true },
  { key: 'roundTimer', label: 'Timer ronde', online: true, opts: [[15, '15 dtk'], [25, '25 dtk'], [40, '40 dtk'], [0, 'Tanpa batas']] },
  { key: 'speedBonus', label: 'Bonus kecepatan', online: true, opts: yn }
];

const playerId = getOrCreatePlayerId();
const workerUrl = getWorkerBaseUrl();

let mode = 'solo';
let settings = { ...DEFAULT_SETTINGS };
let solo = null; // state solo
let room = null; // tampilan room online terakhir
let client = null;
let clockOffset = 0; // waktu server - waktu lokal
let built = null; // { key, handles, range }
let listening = false;
let firstPlayed = false;
let bestStreak = 0;

const serverNow = () => Date.now() + clockOffset;
const myName = () => $('nameInput').value.trim() || 'Pemain';

// ---------- Tampilan ----------

function show(view) {
  for (const id of ['homeView', 'lobbyView', 'configView', 'gameView', 'overView']) $(id).classList.add('hidden');
  const map = { home: ['homeView'], solo: ['configView'], lobby: ['lobbyView', 'configView'], game: ['gameView'], over: ['overView'] };
  for (const id of map[view]) $(id).classList.remove('hidden');
  $('modeBadge').textContent = mode === 'online' ? `Online • ${room?.code || ''}` : 'Solo';
}

function setError(id, msg) {
  const box = $(id);
  box.textContent = msg || '';
  box.classList.toggle('hidden', !msg);
}

function renderConfig(editable) {
  const grid = $('configGrid');
  grid.textContent = '';
  for (const item of SCHEMA) {
    if (item.online && mode !== 'online') continue;
    if (item.group) {
      const h = document.createElement('h3');
      h.className = 'cfg-group';
      h.textContent = item.group;
      grid.appendChild(h);
      continue;
    }
    const wrap = document.createElement('label');
    wrap.className = 'cfg-item';
    wrap.innerHTML = `<span>${esc(item.label)}</span>`;
    const sel = document.createElement('select');
    sel.disabled = !editable;
    item.opts.forEach(([value, label], i) => {
      const o = new Option(label, String(i));
      o.selected = settings[item.key] === value;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      settings[item.key] = item.opts[Number(sel.value)][0];
      settings = sanitizeSettings(settings);
      pushSettings();
    });
    wrap.appendChild(sel);
    grid.appendChild(wrap);
  }
  const presets = $('presetBtns');
  presets.textContent = '';
  if (editable) {
    for (const [name, label] of [['strict', 'Strict Party'], ['standard', 'Standar'], ['forgiving', 'Santai']]) {
      if (!PRESETS[name]) continue;
      const b = document.createElement('button');
      b.className = 'btn btn-soft btn-sm';
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => {
        settings = { ...applyPreset(name), roundTimer: mode === 'online' ? applyPreset(name).roundTimer : settings.roundTimer };
        pushSettings();
        renderConfig(true);
      });
      presets.appendChild(b);
    }
  }
}

function pushSettings() {
  if (mode === 'online') client?.send('set_settings', { settings });
}

// ---------- Ronde ----------

// Sumber state ronde, seragam untuk solo dan online.
function cur() {
  if (mode === 'solo') {
    return solo && {
      round: solo.round, pr: solo.pr, revealed: solo.phase === 'reveal', roundNo: solo.roundNo,
      score: solo.score, streak: solo.streak
    };
  }
  if (!room?.round) return null;
  const me = room.players.find((p) => p.id === playerId);
  return {
    round: room.round, pr: room.me || newPlayerRound(), revealed: room.phase === 'reveal', roundNo: room.roundNo,
    score: me?.score || 0, streak: me?.streak || 0
  };
}

function beginRound(round, roundNo, startAtMs) {
  stopAllAudio();
  built = null;
  firstPlayed = false;
  listening = true;
  if (settings.autoPlay) {
    firstPlayed = true;
    startPlayback(round, round.target, { startAtMs, countdown: settings.countdown, question: true });
  } else {
    listening = mode === 'online' ? true : false;
  }
  if (mode === 'online') {
    const wait = Math.max(0, room.guessStartAt - serverNow());
    setTimeout(() => { if (room?.roundNo === roundNo) { listening = false; renderGame(); } }, wait);
  }
  renderGame();
}

function startPlayback(round, events, { startAtMs, countdown = false, question = false, cardIndex = -1 } = {}) {
  unlockAudio();
  playPattern(round, events, {
    startAtMs,
    countdown,
    metronome: settings.metronome,
    percussion: settings.percussion,
    onCountdown: (n) => question && listening && setStatus(n > 0 ? String(n) : '🎧 Dengarkan...', n > 0),
    onPlayhead: (beat) => {
      if (cardIndex >= 0) built?.handles[cardIndex]?.setPlayhead(beat);
    },
    onEnd: () => {
      if (question && mode === 'solo') { listening = false; renderGame(); }
    }
  });
}

function setStatus(text, big = false) {
  const box = $('statusBox');
  box.textContent = text;
  box.classList.toggle('count', big);
}

function buildCards(c) {
  const key = `${mode}-${c.roundNo}`;
  if (built?.key === key) return;
  const range = pitchRange(c.round.options);
  const host = $('cards');
  host.textContent = '';
  const handles = [];
  const els = c.round.options.map((events, i) => {
    const card = document.createElement('div');
    card.className = 'pcard';
    card.innerHTML = `
      <div class="pcard-head"><span>Kartu ${LETTERS[i]}</span><span class="muted-text card-tag"></span></div>
      <div class="roll"></div>
      <div class="pcard-actions">
        <button class="btn btn-sky btn-sm play-btn" type="button"></button>
        <button class="btn btn-mint btn-sm pick-btn" type="button">✅ Pilih</button>
      </div>`;
    handles.push(renderRoll(card.querySelector('.roll'), events, c.round, { range, labels: settings.showLabels }));
    card.querySelector('.play-btn').addEventListener('click', () => cardPlay(i));
    card.querySelector('.pick-btn').addEventListener('click', () => guess(i));
    host.appendChild(card);
    return card;
  });
  built = { key, handles, els, range };
}

function renderGame() {
  const c = cur();
  if (!c) return;
  buildCards(c);
  const { round, pr } = c;
  const total = mode === 'solo' ? settings.rounds : room.settings.rounds;
  const s = mode === 'solo' ? settings : room.settings;
  $('hudRound').textContent = `Ronde ${c.roundNo}/${total}`;
  $('hudScore').textContent = `Skor ${c.score}`;
  $('hudStreak').textContent = `Streak ${c.streak}`;
  $('hudPot').textContent = `Pot ${Math.max(0, s.basePot - pr.spent)}`;
  $('hudLocked').innerHTML = mode === 'online'
    ? room.players.filter((p) => p.connected).map((p) => `${p.locked ? '✓ Terkunci' : '🎧 Mendengarkan...'} ${esc(p.name)}`).join(' · ')
    : '';

  const canGuess = !listening && !pr.done && !c.revealed;
  const wrong = pr.wrong || [];
  built.els.forEach((el, i) => {
    const out = wrong.includes(i);
    el.classList.toggle('out', out);
    el.classList.toggle('mine', c.revealed && pr.answer === i);
    el.classList.toggle('correct', c.revealed && round.correctIndex === i);
    el.classList.toggle('wrongpick', c.revealed && pr.answer === i && round.correctIndex !== i);
    const used = pr.cardPlays?.[i] || 0;
    const play = el.querySelector('.play-btn');
    const left = s.cardPlays === -1 ? '∞' : Math.max(0, s.cardPlays - used);
    play.classList.toggle('hidden', s.cardPlays === 0);
    play.textContent = `🔊 Dengar${s.cardCost ? ` (-${s.cardCost})` : ''} · ${left}x`;
    play.disabled = listening || pr.done || c.revealed || out || left === 0;
    el.querySelector('.pick-btn').disabled = !canGuess || out;
    el.querySelector('.card-tag').textContent = c.revealed && round.correctIndex === i ? '✓ Benar' : out ? 'Dicoret' : '';
  });

  const left = s.maxQuestionPlays === 0 ? '∞' : Math.max(0, s.maxQuestionPlays - pr.questionPlays);
  const freeFirst = !firstPlayed;
  $('replayBtn').textContent = freeFirst ? '▶ Putar Pertanyaan (gratis)' : `🔁 Putar Ulang${s.questionReplayCost ? ` (-${s.questionReplayCost})` : ''}`;
  $('replayBtn').disabled = c.revealed || pr.done || (!freeFirst && (left === 0 || listening));
  $('replayInfo').textContent = freeFirst ? '' : `Sisa putar ulang: ${left}`;

  if (c.revealed) {
    setStatus(`Jawaban benar: Kartu ${LETTERS[round.correctIndex]}`);
  } else if (pr.done) {
    setStatus(mode === 'online' ? '✓ Terkunci. Menunggu pemain lain...' : '✓ Terkunci');
  } else if (!listening) {
    setStatus('Pilih kartu yang cocok dengan yang kamu dengar!');
  }
  renderResult(c);
  $('nextBtn').classList.toggle('hidden', !(mode === 'solo' && c.revealed));
  $('nextBtn').textContent = c.roundNo >= settings.rounds ? 'Lihat Hasil →' : 'Ronde Berikutnya →';
  $('timerBar').classList.toggle('hidden', !(mode === 'online' && room.deadline && !c.revealed));
}

function renderResult(c) {
  const box = $('roundResult');
  box.classList.toggle('hidden', !c.revealed);
  if (!c.revealed) return;
  if (mode === 'solo') {
    const r = solo.result;
    box.innerHTML = r.correct
      ? `<strong class="delta-pos">+${r.delta}</strong> Pot ${r.pot}${r.streakBonus ? ` + streak ${r.streakBonus}` : ''}${r.zeroPlay ? ' • 🎯 0-Play Solve!' : ''}`
      : `<strong class="delta-neg">${r.delta}</strong> Belum tepat kali ini.`;
    return;
  }
  const rows = [...room.players].sort((a, b) => b.score - a.score).map((p) => {
    const r = room.results[p.id];
    const delta = r ? (r.delta >= 0 ? `<span class="delta-pos">+${r.delta}</span>` : `<span class="delta-neg">${r.delta}</span>`) : '';
    const mark = !r ? '—' : r.correct ? '✓' : r.guessed ? '✗' : '⏱';
    const detail = r?.correct ? ` <small class="muted-text">(pot ${r.pot}${r.speed ? ` +cepat ${r.speed}` : ''}${r.streakBonus ? ` +streak ${r.streakBonus}` : ''})</small>` : '';
    return `<div class="lb-row${p.id === playerId ? ' me' : ''}"><span>${mark} ${esc(p.name)}${detail}</span><span>${delta} <strong>${p.score}</strong></span></div>`;
  });
  box.innerHTML = `<strong>Papan Peringkat Ronde</strong>${rows.join('')}`;
}

// ---------- Aksi ----------

function questionReplay() {
  const c = cur();
  if (!firstPlayed) {
    firstPlayed = true;
    startPlayback(c.round, c.round.target, { countdown: false, question: true });
    return renderGame();
  }
  if (mode === 'online') return client.send('play_question');
  if (requestQuestionPlay(settings, c.pr).ok) {
    startPlayback(c.round, c.round.target, { question: true });
    renderGame();
  }
}

function cardPlay(i) {
  const c = cur();
  if (mode === 'online') return client.send('play_card', { index: i });
  if (requestCardPlay(settings, c.pr, i, c.round.options.length).ok) {
    startPlayback(c.round, c.round.options[i], { cardIndex: i });
    renderGame();
  }
}

function guess(i) {
  stopAllAudio();
  if (mode === 'online') return client.send('guess', { index: i });
  const c = cur();
  const res = submitGuess(settings, c.round, c.pr, i);
  if (!res.ok) return;
  if (c.pr.done) soloReveal();
  renderGame();
}

function soloReveal() {
  const r = scoreRound(settings, solo.pr, solo.streak);
  solo.score += r.delta;
  solo.streak = r.streak;
  bestStreak = Math.max(bestStreak, r.streak);
  if (r.zeroPlay) solo.zero += 1;
  if (solo.pr.correct) solo.correct += 1;
  solo.result = { ...r, correct: solo.pr.correct };
  solo.phase = 'reveal';
}

function startSolo() {
  mode = 'solo';
  bestStreak = 0;
  solo = { roundNo: 0, score: 0, streak: 0, zero: 0, correct: 0, phase: 'guess' };
  nextSoloRound();
}

function nextSoloRound() {
  if (solo.roundNo >= settings.rounds) return showOver();
  solo.roundNo += 1;
  solo.round = generateRound(settings);
  solo.pr = newPlayerRound();
  solo.phase = 'guess';
  solo.result = null;
  show('game');
  beginRound(solo.round, solo.roundNo, null);
}

function showOver() {
  stopAllAudio();
  show('over');
  const podium = $('podium');
  const stats = $('overStats');
  if (mode === 'solo') {
    podium.innerHTML = `<div class="pod p1"><div class="medal">🏆</div><strong>${esc(myName())}</strong><div>${solo.score} poin</div></div>`;
    stats.innerHTML = `<div>Akurasi: <strong>${Math.round((solo.correct / settings.rounds) * 100)}%</strong> (${solo.correct}/${settings.rounds})</div>
      <div>0-Play Solves: <strong>${solo.zero}</strong></div><div>Streak terbaik: <strong>${bestStreak}</strong></div>`;
    $('againNote').classList.add('hidden');
    $('againBtn').classList.remove('hidden');
    return;
  }
  const ranked = [...room.players].sort((a, b) => b.score - a.score);
  const medals = ['🥇', '🥈', '🥉'];
  podium.innerHTML = ranked.slice(0, 3).map((p, i) => `<div class="pod p${i + 1}"><div class="medal">${medals[i]}</div><strong>${esc(p.name)}</strong><div>${p.score} poin</div></div>`).join('');
  const bestZero = [...room.players].sort((a, b) => b.zeroPlays - a.zeroPlays)[0];
  const fastest = room.players.filter((p) => p.avgGuessMs != null).sort((a, b) => a.avgGuessMs - b.avgGuessMs)[0];
  stats.innerHTML = `<div>Skor tertinggi: <strong>${esc(ranked[0].name)}</strong> (${ranked[0].score})</div>
    <div>Sight-read 0-play terbanyak: <strong>${esc(bestZero.name)}</strong> (${bestZero.zeroPlays})</div>
    <div>Tebakan tercepat: <strong>${fastest ? `${esc(fastest.name)} (${(fastest.avgGuessMs / 1000).toFixed(1)} dtk)` : '—'}</strong></div>`;
  const host = room.hostId === playerId;
  $('againBtn').classList.toggle('hidden', !host);
  $('againNote').classList.toggle('hidden', host);
}

// ---------- Online ----------

function connect(code, name) {
  mode = 'online';
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, name }));
  client?.close();
  client = new RoomSocketClient({ workerBaseUrl: workerUrl, roomCode: code, playerId, playerName: name, onEvent: onNet });
  client.connect();
}

function onNet(msg) {
  if (msg.type === 'room_state') return handleRoom(msg.room);
  if (msg.type === 'play_ok') {
    const c = cur();
    if (!c) return;
    if (msg.kind === 'question') startPlayback(c.round, c.round.target, { question: true });
    else startPlayback(c.round, c.round.options[msg.index], { cardIndex: msg.index });
    return;
  }
  if (msg.type === 'error') {
    if (!room) { mode = 'solo'; sessionStorage.removeItem(SESSION_KEY); show('home'); return setError('homeError', msg.message); }
    setError('lobbyError', msg.message);
    if (room.status === 'playing') setStatus(`⚠️ ${msg.message}`);
    return;
  }
  if (msg.type === 'connection' && msg.status === 'disconnected' && room) setStatus('⚠️ Terputus, mencoba menyambung ulang...');
}

function handleRoom(v) {
  const prevRound = room?.roundNo;
  const prevStatus = room?.status;
  room = v;
  clockOffset = v.now - Date.now();
  mode = 'online';
  setError('lobbyError', '');
  if (v.status === 'lobby') {
    stopAllAudio();
    settings = { ...v.settings };
    show('lobby');
    $('lobbyRoomCode').textContent = v.code;
    $('lobbyPlayers').innerHTML = v.players.map((p) => `<div class="lobby-player"><span>${esc(p.name)}</span><span>${p.id === v.hostId ? '👑' : ''}${p.connected ? '🟢' : '⚪'}</span></div>`).join('');
    const host = v.hostId === playerId;
    $('startOnlineBtn').classList.toggle('hidden', !host);
    $('waitHostNote').classList.toggle('hidden', host);
    renderConfig(host);
    return;
  }
  settings = { ...v.settings };
  if (v.status === 'over') return showOver();
  show('game');
  if (v.roundNo !== prevRound || prevStatus !== 'playing') {
    const missed = serverNow() - v.startAt > 500; // refresh di tengah ronde: jangan putar otomatis lagi
    if (missed) {
      built = null;
      firstPlayed = true;
      listening = serverNow() < v.guessStartAt;
      renderGame();
    } else {
      beginRound(v.round, v.roundNo, v.startAt - clockOffset);
    }
    return;
  }
  if (v.phase === 'reveal') stopAllAudio();
  renderGame();
}

setInterval(() => {
  if (mode !== 'online' || !room || room.phase !== 'guess' || !room.deadline) return;
  const total = room.settings.roundTimer * 1000;
  const left = Math.max(0, room.deadline - serverNow());
  $('timerFill').style.width = `${Math.min(100, (left / total) * 100)}%`;
}, 250);

function leaveRoom() {
  client?.send('leave');
  client?.close();
  client = null;
  room = null;
  mode = 'solo';
  sessionStorage.removeItem(SESSION_KEY);
  stopAllAudio();
  show('home');
}

// ---------- Event ----------

$('nameInput').value = getSavedNickname();
checkServerHealth(workerUrl)
  .then(() => { $('serverHealthPill').textContent = 'Server online'; $('serverHealthPill').className = 'pill pill-green'; })
  .catch(() => { $('serverHealthPill').textContent = 'Server offline (solo tetap bisa)'; $('serverHealthPill').className = 'pill pill-amber'; });

$('soloBtn').addEventListener('click', () => {
  unlockAudio();
  setSavedNickname(myName());
  mode = 'solo';
  show('solo');
  $('configTitle').textContent = 'Pengaturan Solo';
  $('startSoloBtn').classList.remove('hidden');
  renderConfig(true);
});
$('startSoloBtn').addEventListener('click', () => { unlockAudio(); startSolo(); });

$('createRoomBtn').addEventListener('click', async () => {
  unlockAudio();
  setError('homeError', '');
  setSavedNickname(myName());
  try {
    const { roomCode } = await createOnlineRoom(workerUrl, 'echoblock');
    $('startSoloBtn').classList.add('hidden');
    $('configTitle').textContent = 'Aturan Game (Host)';
    connect(roomCode, myName());
  } catch (e) {
    setError('homeError', e.message || 'Gagal membuat room.');
  }
});
$('joinRoomBtn').addEventListener('click', () => {
  unlockAudio();
  const code = $('roomCodeInput').value.trim().toUpperCase();
  if (code.length < 4) return setError('homeError', 'Masukkan kode room.');
  setError('homeError', '');
  setSavedNickname(myName());
  $('startSoloBtn').classList.add('hidden');
  $('configTitle').textContent = 'Aturan Game';
  connect(code, myName());
});

$('startOnlineBtn').addEventListener('click', () => { unlockAudio(); client.send('start_game'); });
$('leaveBtn').addEventListener('click', leaveRoom);
$('copyLinkBtn').addEventListener('click', () => {
  navigator.clipboard?.writeText(`${location.origin}${location.pathname}?room=${room.code}`);
  playTone(660);
});
$('replayBtn').addEventListener('click', questionReplay);
$('stopAudioBtn').addEventListener('click', stopAllAudio);
$('nextBtn').addEventListener('click', nextSoloRound);
$('againBtn').addEventListener('click', () => {
  if (mode === 'online') return client.send('back_to_lobby');
  show('solo');
  $('startSoloBtn').classList.remove('hidden');
  renderConfig(true);
});

// Rejoin otomatis setelah refresh, atau lewat tautan ?room=KODE
const urlRoom = new URLSearchParams(location.search).get('room');
const saved = (() => { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { return null; } })();
if (saved?.code && (!urlRoom || urlRoom.toUpperCase() === saved.code)) {
  $('nameInput').value = saved.name || $('nameInput').value;
  $('startSoloBtn').classList.add('hidden');
  connect(saved.code, saved.name || myName());
} else if (urlRoom) {
  $('roomCodeInput').value = urlRoom.toUpperCase();
}
