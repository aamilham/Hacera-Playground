// Start screen, controls, and the main loop.
import { KMH, newGame, spotifyPlaylist, step, tiltSteer } from './engine.js';
import { Scene } from './scene.js';
import * as music from '/games/golf/audio.js';
import * as radio from './radio.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k, d) => { try { return localStorage.getItem(`tengah-malam:${k}`) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(`tengah-malam:${k}`, v); } catch { /* private mode */ } } };
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

let game, scene, state = 'home', last = 0, tilt = null;
const keys = new Set(), press = { gas: 0, brake: 0, left: 0, right: 0 };

try { scene = new Scene($('view'), { touch, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches }); } catch (e) { console.error(e); $('error').textContent = 'Browser ini tidak bisa menampilkan 3D (WebGL 2).'; $('error').hidden = false; $('startBtn').disabled = true; }

// ---------- Start screen ----------

scene?.ready.then(() => { $('startBtn').disabled = false; $('startBtn').textContent = 'Mulai nyetir'; }, (e) => { console.error(e); $('startBtn').textContent = 'Gagal memuat'; $('error').textContent = 'Model kendaraan gagal dimuat. Cek koneksi, lalu muat ulang halaman.'; $('error').hidden = false; });

for (const name of ['vehicle', 'weather', 'steering']) {
  const old = document.querySelector(`input[name=${name}][value="${store.get(name, '')}"]`); if (old) old.checked = true;
}
const choice = (name) => document.querySelector(`input[name=${name}]:checked`).value;

// Music files do not survive a reload, so that choice falls back to the first station.
const MUSIC = ['lofi', 'synthwave', 'ambient', 'spotify', 'file', 'mati'], stored = store.get('music', store.get('playlist', '') ? 'spotify' : 'lofi');
$('music').value = MUSIC.includes(stored) && stored !== 'file' ? stored : 'lofi';
const syncMusic = () => { $('spotifyRow').hidden = $('music').value !== 'spotify'; $('fileRow').hidden = $('music').value !== 'file'; };
$('music').addEventListener('change', syncMusic); syncMusic();
$('files').addEventListener('change', (e) => { if (!e.target.files.length) return; radio.setFiles(e.target.files); $('fileNote').textContent = `${e.target.files.length} lagu siap diputar.`; });

function syncPlaylist() {
  const text = $('playlist').value.trim(), url = spotifyPlaylist(text);
  $('openPlaylist').hidden = !url; if (url) $('openPlaylist').href = url;
  $('playlistNote').textContent = text && !url ? 'Itu bukan link playlist Spotify.' : 'Playlist terbuka di Spotify. Tekan play di sana, lalu kembali ke sini.';
  $('playlistNote').classList.toggle('bad', Boolean(text && !url));
  if (url || !text) store.set('playlist', url || '');
}
$('playlist').value = store.get('playlist', ''); $('playlist').addEventListener('input', syncPlaylist); syncPlaylist();

async function askTilt() {
  const E = window.DeviceOrientationEvent;
  if (!E || !isSecureContext) return false;
  try { if (E.requestPermission && (await E.requestPermission()) !== 'granted') return false; } catch { return false; }
  window.addEventListener('deviceorientation', (e) => { if (e.gamma !== null) tilt = tiltSteer(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0); });
  return new Promise((ok) => { setTimeout(() => ok(tilt !== null), 600); });
}

$('startBtn').addEventListener('click', async () => {
  music.unlock(); sound.unlock(); // before any wait: browsers allow sound only directly after a tap
  const chosen = $('music').value; store.set('music', chosen); tuneTo(chosen === 'file' && !radio.hasFiles() ? 'lofi' : chosen); syncSound();
  store.set('vehicle', choice('vehicle')); store.set('weather', choice('weather')); store.set('steering', choice('steering'));
  let steering = choice('steering');
  if (touch) {
    // iOS shows its permission question only directly after a tap, so ask before anything else.
    if (steering === 'gyro' && !(await askTilt())) { steering = 'sentuh'; toast('Gyro tidak tersedia. Belok dengan menyentuh kiri atau kanan layar.'); }
    try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch { /* iPhone does not allow this */ }
  }
  document.body.classList.toggle('steer-touch', touch && steering === 'sentuh');
  game = newGame({ seed: (Math.random() * 1e9) | 0, mode: choice('vehicle'), weather: choice('weather') });
  if (touch) game.me.cruise = 110 * KMH;
  go('drive');
  if (!touch) toast('W/S gas dan rem · A/D belok · C cruise control · R ganti radio · Esc jeda');
});

function go(next) {
  state = next;
  $('home').hidden = next !== 'home'; $('pause').hidden = next !== 'pause'; $('hud').hidden = next === 'home';
  keys.clear(); for (const k in press) press[k] = 0;
  const quiet = next !== 'drive'; music.pause(quiet); sound.pause(quiet); radio.pauseTape(quiet); if (next === 'home') radio.tune('mati');
  if (next === 'pause') $('resumeBtn').focus();
}
$('pauseBtn').addEventListener('click', () => go('pause')); $('resumeBtn').addEventListener('click', () => go('drive')); $('quitBtn').addEventListener('click', () => { game = demo(); go('home'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'drive') go('pause'); });

// ---------- Sound ----------

let station = 'mati';
function tuneTo(id) { station = id; radio.tune(id, (text) => { $('radio').textContent = text; }); }
function nextStation() { const list = ['lofi', 'synthwave', 'ambient', ...(radio.hasFiles() ? ['file'] : []), 'mati']; tuneTo(list[(list.indexOf(station) + 1) % list.length]); }
$('radio').addEventListener('click', (e) => { nextStation(); e.currentTarget.blur(); });
function syncSound() { const m = music.muted(); $('mute').checked = m; sound.volume($('volume').value / 100, m); radio.muteTape(m); }
$('volume').value = store.get('volume', '60');
$('volume').addEventListener('input', () => { store.set('volume', $('volume').value); syncSound(); });
$('mute').addEventListener('change', () => { music.mute($('mute').checked); syncSound(); });

let toastTimer;
function toast(text) { $('toast').textContent = text; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 6000); }

// ---------- Controls ----------

addEventListener('keydown', (e) => {
  if (state === 'home') return;
  if (e.code === 'Escape' && !e.repeat) { go(state === 'drive' ? 'pause' : 'drive'); return; }
  if (state !== 'drive') return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyC' && !e.repeat) { const m = game.me; m.cruise = m.cruise ? 0 : m.v; toast(m.cruise ? `Cruise control ${Math.round(m.v / KMH)} km/jam` : 'Cruise control mati'); }
  if (e.code === 'KeyR' && !e.repeat) nextStation();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
for (const el of document.querySelectorAll('[data-press]')) {
  const set = (v) => (e) => { e.preventDefault(); press[el.dataset.press] = v; el.classList.toggle('on', !!v); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); set(1)(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, set(0));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
const down = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);

function input() {
  const steer = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + press.right - press.left;
  const gas = Math.max(down('KeyW', 'ArrowUp'), press.gas), brake = Math.max(down('KeyS', 'ArrowDown', 'Space'), press.brake), m = game.me;
  // On a phone the car keeps its speed without the gas button: the speed you reach becomes the new cruise speed.
  if (touch) { if (brake) m.keep = true; else if (gas || m.keep) { m.cruise = Math.max(m.v, 60 * KMH); m.keep = false; } }
  return { steer: steer || (document.body.classList.contains('steer-touch') ? 0 : tilt || 0), gas, brake };
}

// ---------- Loop ----------

// Behind the start screen the chosen vehicle drives by itself.
const demo = () => { const g = newGame({ seed: 7, mode: choice('vehicle'), weather: 'kadang' }); g.me.x = -6.6; g.me.cruise = 80 * KMH; return g; };
game = demo(); for (const el of document.querySelectorAll('input[name=vehicle]')) el.addEventListener('change', () => { game = demo(); });

function hud() {
  const m = game.me, now = new Date(), clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  game.clock = clock;
  $('dist').textContent = `${(m.s / 1000).toFixed(1).replace('.', ',')} km`; $('clock').textContent = clock; $('cruise').hidden = !m.cruise || touch;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000 || 0, 0.1); last = now;
  if (state === 'pause') return;
  const cmd = state === 'drive' ? input() : { steer: (-6.6 - game.me.x) * 0.5 }, n = Math.max(1, Math.ceil(dt * 60)), events = [];
  for (let i = 0; i < n; i++) { step(game, cmd, dt / n); events.push(...game.events); }
  game.events = events;
  hud(); scene.render(game, dt);
  if (state === 'drive') { radio.update(dt); sound.update(game, dt, scene.uDrops.value.z); }
}
if (scene) { addEventListener('resize', () => scene.resize()); requestAnimationFrame(frame); }

// For checks in the browser console and automated tests
window.__game = { get state() { return game; }, scene };
