import { bindMuteButton, playClick, playJoin, playWin } from '../../shared/audio.js';
import { getWorkerBaseUrl, getOrCreatePlayerId, getSavedNickname, setSavedNickname } from '../../shared/config.js';
import { createOnlineRoom, RoomSocketClient } from '../../shared/network.js';

const $ = (id) => document.getElementById(id);
const COLORS = ['#000000', '#E03131', '#F76707', '#FAB005', '#2F9E44', '#1C7ED6', '#7048E8', '#8B5E3C', '#FFFFFF'];
const SIZES = [4, 10, 22];
const SECONDS = [30, 45, 60, 90, 120];

const app = {
  playerId: getOrCreatePlayerId(),
  workerUrl: getWorkerBaseUrl(),
  client: null,
  room: null,
  offset: 0, // selisih jam server - jam lokal
  color: COLORS[0],
  size: SIZES[1],
  turnNo: -1,
  last: {}, // titik terakhir per id coretan, agar garis tersambung
  drawing: null
};

const ctx = $('canvas').getContext('2d');
const me = () => app.room?.players.find((p) => p.id === app.playerId);
const isHost = () => app.room?.hostId === app.playerId;
const isDrawer = () => app.room?.turn?.drawerId === app.playerId && app.room.status === 'drawing';
const show = (el, on) => el.classList.toggle('hidden', !on);
const send = (type, payload) => app.client?.send(type, payload);

function text(tag, str, cls) {
  const e = document.createElement(tag);
  e.textContent = str;
  if (cls) e.className = cls;
  return e;
}

// ---------- Canvas ----------
function clearCanvas() {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 800, 600);
  app.last = {};
}

function drawPoints(id, color, size, points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = size;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [x, y] of points) {
    const prev = app.last[id] || [x, y];
    ctx.beginPath();
    ctx.moveTo(prev[0] * 800, prev[1] * 600);
    ctx.lineTo(x * 800, y * 600);
    ctx.stroke();
    app.last[id] = [x, y];
  }
}

function pointFrom(e) {
  const r = $('canvas').getBoundingClientRect();
  return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
}

function flush(done) {
  const d = app.drawing;
  while (d && d.buffer.length) {
    const points = d.buffer.splice(0, 80);
    send('stroke', { id: d.id, color: d.color, size: d.size, points, done: done && !d.buffer.length });
  }
}

function bindCanvas() {
  const c = $('canvas');
  c.addEventListener('pointerdown', (e) => {
    if (!isDrawer()) return;
    c.setPointerCapture(e.pointerId);
    const p = pointFrom(e);
    app.drawing = { id: Math.random().toString(36).slice(2, 10), color: app.color, size: app.size, buffer: [p] };
    drawPoints(app.drawing.id, app.color, app.size, [p]);
    app.drawing.timer = setInterval(() => flush(false), 70);
  });
  c.addEventListener('pointermove', (e) => {
    const d = app.drawing;
    if (!d) return;
    const p = pointFrom(e);
    d.buffer.push(p);
    drawPoints(d.id, d.color, d.size, [p]);
  });
  const end = () => {
    const d = app.drawing;
    if (!d) return;
    clearInterval(d.timer);
    flush(true);
    app.drawing = null;
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

function buildTools() {
  COLORS.forEach((col) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = col;
    b.title = col === '#FFFFFF' ? 'Penghapus' : col;
    b.addEventListener('click', () => { app.color = col; markTools(); });
    b.dataset.v = col;
    $('colors').append(b);
  });
  SIZES.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'size-btn';
    const dot = document.createElement('i');
    dot.style.width = dot.style.height = `${Math.max(4, s * 0.7)}px`;
    b.append(dot);
    b.dataset.v = s;
    b.addEventListener('click', () => { app.size = s; markTools(); });
    $('sizes').append(b);
  });
  markTools();
}

function markTools() {
  $('colors').querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b.dataset.v === app.color));
  $('sizes').querySelectorAll('.size-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.v) === app.size));
}

// ---------- Render ----------
function render() {
  const room = app.room;
  if (!room) return;
  const lobby = room.status === 'lobby';
  show($('joinView'), false);
  show($('lobbyView'), lobby);
  show($('gameView'), !lobby);
  show($('overModal'), room.status === 'over');
  $('roomBadge').textContent = `Room ${room.code}`;
  show($('roomBadge'), true);
  if (lobby) renderLobby(room);
  else renderGame(room);
}

function renderLobby(room) {
  $('lobbyCode').textContent = room.code;
  $('lobbyPlayers').replaceChildren(...room.players.map((p) =>
    text('span', `${p.name}${p.id === room.hostId ? ' 👑' : ''}${p.id === app.playerId ? ' (kamu)' : ''}`, 'pill pill-sky')));

  $('roundsSelect').value = room.settings.rounds;
  $('secondsSelect').value = room.settings.drawSeconds;
  $('roundsSelect').disabled = $('secondsSelect').disabled = !isHost();
  $('settingsNote').textContent = isHost() ? '' : 'Hanya host yang bisa mengubah pengaturan.';

  const enough = room.players.length >= 2;
  show($('startBtn'), isHost());
  $('startBtn').disabled = !enough;
  $('startBtn').textContent = enough ? '🚀 Mulai Permainan' : 'Butuh minimal 2 pemain';
  show($('waitNote'), !isHost());
}

function renderGame(room) {
  const t = room.turn;
  const drawer = room.players.find((p) => p.id === t?.drawerId);
  $('roundInfo').textContent = `Ronde ${Math.min(room.round, room.settings.rounds)}/${room.settings.rounds}`;

  // kata / petunjuk
  $('wordDisplay').textContent = !t ? '' : t.word && room.status === 'drawing' ? t.word : t.mask.join(' ');

  // overlay
  const ov = $('overlay');
  ov.replaceChildren();
  if (room.status === 'choosing') {
    if (t.choices) {
      ov.append(text('div', 'Pilih kata untuk digambar:'));
      const row = text('div', '', 'btn-row');
      t.choices.forEach((w, i) => {
        const b = text('button', w, 'btn btn-primary');
        b.type = 'button';
        b.addEventListener('click', () => { playClick(); send('choose_word', { index: i }); });
        row.append(b);
      });
      ov.append(row);
    } else {
      ov.append(text('div', `✏️ ${drawer?.name || 'Penggambar'} sedang memilih kata...`));
    }
  } else if (room.status === 'reveal') {
    ov.append(text('div', t?.word ? `Katanya: ${t.word}` : 'Giliran dilewati'));
    ov.append(text('div', t?.guessed.length ? `${t.guessed.length} pemain berhasil menebak 🎉` : 'Tidak ada yang berhasil menebak 😅', 'muted'));
  }
  show(ov, ov.hasChildNodes());

  const canDraw = isDrawer();
  show($('tools'), canDraw);
  $('canvas').classList.toggle('can-draw', canDraw);

  // skor
  $('scoreList').replaceChildren(...[...room.players].sort((a, b) => b.score - a.score).map((p) => {
    const li = text('li', '');
    li.append(text('span', `${p.id === t?.drawerId ? '✏️ ' : t?.guessed.includes(p.id) ? '✅ ' : ''}${p.name}`), text('span', String(p.score)));
    li.className = [p.id === t?.drawerId ? 'drawer' : '', t?.guessed.includes(p.id) ? 'guessed' : '', p.connected ? '' : 'off'].join(' ');
    return li;
  }));

  // chat
  const chat = $('chatList');
  chat.replaceChildren(...room.chat.map((m) => {
    const li = text('li', ` ${m.text}`);
    li.prepend(text('b', `${m.name}:`));
    return li;
  }));
  chat.scrollTop = chat.scrollHeight;
  const canGuess = room.status === 'drawing' && t.drawerId !== app.playerId && !t.guessed.includes(app.playerId);
  $('guessInput').disabled = !canGuess;
  $('guessInput').placeholder = canGuess ? 'Ketik tebakanmu...' : room.status === 'drawing' ? 'Kamu tidak perlu menebak' : '';

  if (room.status === 'over') renderOver(room);
  renderTimer();
}

function renderOver(room) {
  const ranked = [...room.players].sort((a, b) => b.score - a.score);
  $('finalList').replaceChildren(...ranked.map((p, i) => {
    const li = text('li', '');
    li.append(text('span', `${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} ${p.name}`), text('span', String(p.score)));
    return li;
  }));
  show($('againBtn'), isHost());
  show($('againNote'), !isHost());
}

function renderTimer() {
  const room = app.room;
  if (!room || !['choosing', 'drawing', 'reveal'].includes(room.status)) return;
  $('timer').textContent = `⏱ ${Math.max(0, Math.ceil((room.phaseEndsAt - (Date.now() + app.offset)) / 1000))}`;
}

// ---------- Jaringan ----------
function onEvent(msg) {
  switch (msg.type) {
    case 'room_state': {
      const prev = app.room;
      app.room = msg.room;
      app.offset = msg.room.serverNow - Date.now();
      if (msg.room.turnNo !== app.turnNo || msg.room.status === 'lobby') {
        app.turnNo = msg.room.turnNo;
        clearCanvas();
      }
      if (prev && msg.room.players.length > prev.players.length) playJoin();
      if (msg.room.status === 'over' && prev?.status !== 'over') playWin();
      setUrlRoom(msg.room.code);
      render();
      break;
    }
    case 'strokes':
      clearCanvas();
      msg.strokes.forEach((s) => drawPoints(s.id, s.color, s.size, s.points));
      break;
    case 'stroke':
      drawPoints(msg.part.id, msg.part.color, msg.part.size, msg.part.points);
      break;
    case 'clear':
      clearCanvas();
      break;
    case 'error':
      showError(msg.message);
      break;
  }
}

function showError(msg) {
  const box = app.room ? $('lobbyError') : $('joinError');
  box.textContent = msg;
  show(box, !!msg);
  if (msg) setTimeout(() => show(box, false), 4000);
}

function setUrlRoom(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code); else url.searchParams.delete('room');
  history.replaceState({}, '', url);
}

function connect(code, name) {
  app.client?.close();
  app.client = new RoomSocketClient({ workerBaseUrl: app.workerUrl, roomCode: code, playerId: app.playerId, playerName: name, onEvent });
  app.client.connect();
}

function validName() {
  const name = $('nameInput').value.trim();
  if (!name) { showError('Masukkan nama kamu dulu.'); $('nameInput').focus(); return null; }
  setSavedNickname(name);
  return name;
}

function leave() {
  playClick();
  app.client?.send('leave');
  app.client?.close();
  app.client = app.room = null;
  app.turnNo = -1;
  setUrlRoom('');
  ['lobbyView', 'gameView', 'overModal', 'roomBadge'].forEach((id) => show($(id), false));
  show($('joinView'), true);
}

function bindEvents() {
  $('createBtn').addEventListener('click', async () => {
    playClick();
    const name = validName();
    if (!name) return;
    $('createBtn').disabled = true;
    try {
      const { roomCode } = await createOnlineRoom(app.workerUrl, 'gambar');
      connect(roomCode, name);
    } catch (err) {
      showError(err.message || 'Gagal membuat room.');
    } finally {
      $('createBtn').disabled = false;
    }
  });
  $('joinBtn').addEventListener('click', () => {
    playClick();
    const name = validName();
    const code = $('codeInput').value.trim().toUpperCase();
    if (!name) return;
    if (code.length < 4) return showError('Masukkan kode room yang valid.');
    connect(code, name);
  });
  $('leaveBtn').addEventListener('click', leave);
  $('copyBtn').addEventListener('click', async () => {
    playClick();
    const url = new URL(location.href);
    url.searchParams.set('room', app.room.code);
    try {
      await navigator.clipboard.writeText(url.toString());
      $('copyBtn').textContent = '✅ Tersalin!';
      setTimeout(() => { $('copyBtn').textContent = '📋 Salin Link'; }, 1500);
    } catch {
      showError(`Kode room: ${app.room.code}`);
    }
  });

  const sendSettings = () => send('set_settings', { rounds: Number($('roundsSelect').value), drawSeconds: Number($('secondsSelect').value) });
  $('roundsSelect').addEventListener('change', sendSettings);
  $('secondsSelect').addEventListener('change', sendSettings);
  $('startBtn').addEventListener('click', () => { playClick(); send('start_game'); });
  $('againBtn').addEventListener('click', () => { playClick(); send('back_to_lobby'); });
  $('clearBtn').addEventListener('click', () => { clearCanvas(); send('clear'); });

  $('guessForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('guessInput').value.trim();
    if (v && !$('guessInput').disabled) send('guess', { text: v });
    $('guessInput').value = '';
  });
}

function bootstrap() {
  for (let i = 1; i <= 10; i++) $('roundsSelect').append(new Option(`${i} ronde`, i));
  SECONDS.forEach((s) => $('secondsSelect').append(new Option(`${s} detik`, s)));
  bindMuteButton($('soundToggle'));
  buildTools();
  bindCanvas();
  bindEvents();
  clearCanvas();
  setInterval(renderTimer, 250);

  $('nameInput').value = getSavedNickname();
  $('codeInput').value = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
}

bootstrap();
