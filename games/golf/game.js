// Golf Rusuh client: screens, controls, and the match flow. The room logic runs in a Worker (online or local).
import { RoomSocketClient, createOnlineRoom } from '/shared/network.js';
import { getOrCreatePlayerId, getSavedNickname, getWorkerBaseUrl, setSavedNickname } from '/shared/config.js';
import { AIM_TIME, CARDS, FIRST_BONUS, KNOCK_BONUS, MAX_ROUNDS, POINTS, R, REVEAL, cardPlan, navPath, revealTimes, rng, spawnSpot } from './engine.js';
import { BOTS } from './bots.js';
import { EMOJI, SAY, THROW, botReact, reactText } from './emotes.js';
import { WORLDS, worldBytes, worldById } from './worlds/index.js';
import { downloadWorld } from './render/load.js';
import { View } from './render/view.js';
import { icon } from './icons.js';
import * as sound from './audio.js';
import { tutorial } from './tutorial.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(`golf_${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`golf_${k}`, v); } catch { /* private mode */ } } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (id, on = true) => { $(id).hidden = !on; };
const ball = (c) => `<i class="ball c${c}"></i>`;
const num = (v, d = 1) => v.toFixed(d).replace('.', ',');
const buzz = (p) => { try { if (!sound.muted()) navigator.vibrate?.(p); } catch { /* not supported */ } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let view = null, client = null, solo = false;
let room = null; // what the screen shows
let next = null; // newer state that waits for the replay to end
let offset = 0, built = '', building = '', aim = null, placing = null, drag = null, sent = false, replays = [], replaying = false, key = '', lostAt = 0, created = false;
const me = () => room?.players[room.you], active = () => room?.status === 'playing' && built === room.worlds[Math.floor(room.holeNo / 3)];
const myBall = () => room?.st?.balls[room.you];
// Before the first shot of a hole, every player puts the ball down in the spawn area. The places stay secret until the reveal.
let spot = null, putting = false; // spot: the own place. putting: the player moves the ball now, and aims after that
const secret = () => room?.st?.round === 1 && ['intro', 'aim'].includes(room.phase) && room.me?.reroll !== undefined; // an old server has no spawn area
// The state for the picture: the balls of the others are not there while their places are secret.
const picture = (st) => { const c = structuredClone(st); if (secret()) c.balls.forEach((b, i) => { if (i !== room.you) b.done ||= 1; }); return c; };
const isLocked = () => room?.phase === 'aim' && (sent || Boolean(room.me?.shot)); // the own shot is only in room.me. sent: the answer of the room is on its way
const left = () => (room.ends ? room.ends - (Date.now() + offset) : 0);

// ---------- Messages from the room ----------

// Connection status: three bars, a color, and the delay to the server and back
let pinged = 0; // time of the ping that waits for its answer
function net(ms) {
  const k = ms === undefined ? 'bad' : ms < 120 ? 'good' : ms < 300 ? 'fair' : 'bad', text = ms === undefined ? 'Terputus' : `${Math.min(9999, Math.round(ms))} ms`;
  for (const e of document.querySelectorAll('.net')) { e.hidden = solo || !client; e.className = `net ${k}`; e.innerHTML = `<i></i><i></i><i></i><b>${text}</b>`; e.ariaLabel = `Koneksi ${{ good: 'lancar', fair: 'agak lambat', bad: ms === undefined ? 'terputus' : 'lambat' }[k]}, ${text}`; }
}
function ping() {
  if (!client || solo || document.hidden) return;
  if (pinged) return net(client.ws?.readyState === 1 ? performance.now() - pinged : undefined); // no answer yet: the delay grows
  if (client.send('ping')) pinged = performance.now();
}
setInterval(ping, 2500);

function onEvent(m) {
  // A server without the automatic answer refuses the ping. That is an answer too.
  if (m.type === 'pong' || (!solo && m.type === 'error' && m.message === 'Aksi tidak dikenal.')) { if (pinged) net(performance.now() - pinged); pinged = 0; return; }
  if (m.type === 'react') {
    if (!room) return;
    if (m.by !== room.you) reaction(m.by, reactText(m.id), m.to, m.n); else if (m.to !== undefined) setTimeout(() => botSays(m.to, 'thrown', m.by, m.n), 700); // the own text is already on the screen
    return;
  }
  if (m.type === 'connection') {
    pinged = 0;
    if (m.status === 'connected') { lostAt = 0; sent = false; ping(); } else if (room) net();
    if (m.status !== 'disconnected' || !client || solo || document.hidden) return;
    lostAt ||= Date.now();
    // RoomSocketClient stops after 5 tries. Continue for 30 s in total.
    if (client.reconnectAttempts >= 5) { if (Date.now() - lostAt > 30000) { leave(); return fail('Sambungan terputus. Gabung lagi dengan kode yang sama.'); } client.reconnectAttempts = 4; }
    toast('Sambungan terputus. Menyambung lagi…', 4000);
    return;
  }
  if (m.type === 'error') { if (room && sent && left() > 1000) { sent = false; drawHud(); } if (room) return void (m.message.startsWith('Koneksi') || toast(m.message)); leave(); return fail(solo ? m.message : 'Room tidak bisa dibuka. Periksa kode dan koneksimu. Permainan yang sudah berjalan tidak bisa dimasuki pemain baru.'); }
  if (!m.room) return;
  for (const p of m.room.players) { p.color = Number(p.color); p.score = Number(p.score); p.holes = p.holes?.map(Number); } // these values go into HTML
  if (m.room.game !== 'golf') { leave(); return fail(created ? 'Server online ini belum punya Golf Rusuh, jadi room tidak bisa dipakai. Main lawan bot tetap bisa tanpa server.' : 'Room Golf Rusuh dengan kode itu tidak ada. Periksa kodenya. Kalau kodenya benar, server online ini belum punya Golf Rusuh.'); }
  offset = m.room.now - Date.now();
  if (m.replay && active()) return startReplay(m);
  if (replaying && m.room.phase === 'roll') { next = m.room; return; }
  if (replaying && m.room.phase === room.phase) { next = m.room; return; }
  apply(m.room);
}

function apply(r) {
  const old = room; room = r; next = null;
  show('reactBtn', r.status !== 'lobby'); if (r.status === 'lobby') { tray(false); hush(); }
  if (r.status === 'lobby') { replaying = false; return lobby(); }
  if (r.status === 'over') { replaying = false; return over(old); }
  const w = Math.floor(r.holeNo / 3), id = r.worlds[w];
  show('home', false); show('lobby', false); show('over', false);
  if (built !== id) return loadWorld(id, w);
  if (!me()?.loaded) client.send('loaded', { match: r.match, world: w });
  view.start(); sound.play(view.world.spec.music || null);
  loadPlayers();
  if (r.phase === 'loading' || !r.st) return show('load');
  show('load', false); show('hud');
  const k = `${r.match}|${r.holeNo}|${r.phase}|${r.st.round}`, fresh = k !== key;
  if (fresh) { if (replaying || old?.phase === 'result') view.cut(); replaying = false; key = k; }
  if (view.holeKey !== `${r.match}|${r.holeNo}`) {
    view.holeKey = `${r.match}|${r.holeNo}`; replays = []; aim = null;
    view.enterHole(r.holeNo % 3); view.setPlayers(r.players.map((p, i) => ({ color: p.color, me: i === r.you }))); makeTags();
  }
  if (r.phase === 'aim' && fresh) { spot = r.me?.shot?.at || null; putting = secret() && !myBall()?.done && !r.me?.shot; }
  if (r.phase === 'aim' && secret() && spot) putBall(spot);
  // The reveal starts from the picture of the aim phase. In round 1, all balls appear at the places that the players chose.
  if (fresh) { if (r.phase !== 'reveal' || old?.phase !== 'aim' || own || r.st.round === 1) view.setState(picture(r.st)); enterPhase(); } else if (r.phase === 'shop') shop();
  drawHud();
}

function hole() { return view.hole.C.hole; }

// The own ball in the copy of the room that this page has. A new message of the room brings the standard place back, so apply() calls this again.
function putBall({ x, z }) { const b = myBall(); if (b) Object.assign(b, { x, z, y: view.hole.C.top(x, z) + R }); }
function moveBall(x, z) {
  const p = spawnSpot(hole(), x, z); if (spot && p.x === spot.x && p.z === spot.z) return;
  spot = p; putBall(p); const { x: bx, y, z: bz } = myBall(); Object.assign(view.st.balls[room.you], { x: bx, y, z: bz });
}
function setPutting(on) {
  putting = on; placing = null; drag = null; mapOn = false; setAim(aim ? { ...aim, p: 0 } : null);
  view.showArea(secret()); view.setMode('aim', on ? { put: true } : {});
  hint(on ? 'Geser bolamu ke tempat yang kamu mau' : store.get('aimed') === '1' ? '' : 'Tarik dari bola ke arah sebaliknya, lalu lepas'); drawHud();
}

function enterPhase() {
  const r = room, ev = hole().event;
  drag = null; $('hud').classList.remove('aiming');
  show('result', r.phase === 'result'); show('shop', r.phase === 'shop'); show('skipBtn', r.phase === 'intro');
  $('skipBtn').disabled = false; $('skipBtn').textContent = 'Lewati'; view.liftTo = r.phase === 'result' || r.phase === 'shop' ? 0.2 : 0; view.hold = null; view.showAim(null); view.showCard(null); view.showArea(false); if (!view.rev) view.chain = []; own = ''; mapOn = false;
  sound.slow(false); sound.setLevel(['reveal', 'roll', 'event'].includes(r.phase) ? 1 : 0); hint(''); count(0); show('aims', false);
  if (r.phase === 'intro') { view.setMode('fly', {}); banner(hole().name, `${worldById(r.worlds[Math.floor(r.holeNo / 3)]).name} · Lubang ${r.holeNo + 1} dari ${r.holeCount}`, '', 3800); }
  if (r.phase === 'aim') {
    aim = null; placing = null; sent = false; view.setMode('aim', {});
    $('delay').value = 0;
    if (ev && r.st.round === ev.round - 1) { banner('Awas!', ev.warn, 'bad', 3600); sound.sfx('warn'); buzz([60, 60, 60]); } else if (r.st.round === MAX_ROUNDS) banner('Ronde terakhir', 'Kesempatan terakhir untuk masuk', 'bad', 1700);
    if (myBall()?.done) hint('Bolamu sudah masuk. Tonton yang lain.');
    else if (putting) { setPutting(true); if (store.get('spawn') !== '1') { store.set('spawn', '1'); banner('Pilih tempat mulai', 'Lawan baru lihat saat semua dibuka', '', 3200); } }
    else if (store.get('aimed') !== '1') hint('Tarik dari bola ke arah sebaliknya, lalu lepas');
    else if (store.get('ghost') !== '1' && view.hole.view.movers.some((m) => m.ghost && m.node.visible)) { store.set('ghost', '1'); hint('Bayangan biru: gerakan berikutnya setelah bolamu ditembak'); }
  }
  if (r.phase === 'result') result();
  if (r.phase === 'shop') { view.setMode('show', cupCam(9, 0.12)); shop(); }
  if (r.phase === 'reveal') reveal();
  if (r.phase === 'roll' || r.phase === 'event') view.setMode('over'); // joined in the middle of a round
}

// Every player sees the same: each card and its owner, then all aims and a countdown.
const CARD_SOUND = { tukar: 'portal', tembok: 'strike', es: 'crack', bom: 'land', hantu: 'portal', berat: 'strike', magnet: 'carry', lompat: 'bounce', pusing: 'dizzy', rantai: 'chain', cermin: 'first', copet: 'coin', kentut: 'gas' };
function reveal() {
  const r = room, plan = cardPlan(hole(), r.st, r.shots), T = revealTimes(plan.length), name = (i) => (i === r.you ? 'Kamu' : r.players[i].name);
  aim = null; placing = null;
  view.reveal({
    plan, shots: r.shots, card: T.card, time: () => T.total - left() / 1000,
    onCard(c) {
      clearTimeout(bannerTimer); sound.sfx('card');
      $('banner').innerHTML = `<div class="play"><span>${ball(r.players[c.b].color)}${esc(name(c.b))} pakai</span><b class="k-${c.id}">${icon(c.id)}${CARDS[c.id].name}</b>${c.to === undefined ? '' : `<span>${c.id === 'pusing' ? 'ke' : 'dengan'} ${ball(r.players[c.to].color)}${esc(name(c.to))}</span>`}${c.back ? '<em>Cermin! Berbalik!</em>' : c.fail ? '<em>Cermin! Gagal!</em>' : ''}</div>`;
    },
    onEffect(c) { sound.sfx(c.fail ? 'crack' : CARD_SOUND[c.id], 9); buzz(c.b === r.you ? 30 : 12); },
    onAims() {
      $('banner').innerHTML = '';
      $('aims').innerHTML = r.players.map((p, i) => { const s = r.shots[i]; return r.st.balls[i].done ? '' : `<li class="${i === r.you ? 'me' : ''}${s ? '' : ' none'}">${ball(p.color)}<b>${esc(name(i))}</b>${s ? `<em>${Math.round(s.p * 100)}%</em><i style="--p:${s.p.toFixed(2)}"></i><small>${s.d ? `+${num(s.d)} d` : ''}</small>` : '<small>Tidak menembak</small>'}</li>`; }).join('');
      show('aims');
    }
  });
}
let counted = 0;
function count(n) {
  if (n === counted) return;
  counted = n; $('count').innerHTML = n ? `<b>${n}</b>` : '';
  if (n) { sound.sfx('count', n); buzz(15); }
}

const cupCam = (dist, spin) => { const c = view.hole.C.cup; return { x: c.x, y: c.y + 0.5, z: c.z, yaw: Math.PI / 2, pitch: 0.4, dist, spin }; };

function startReplay(m) {
  const prev = room; wallet = prev.players.map((p) => p.coins);
  room = { ...m.room, players: m.room.players.map((p, i) => ({ ...p, score: prev.players[i]?.score ?? 0, holes: prev.players[i]?.holes ?? [] })) }; // new scores show after the replay
  next = m.room; replaying = true; aim = null; placing = null; sent = false;
  key = `${room.match}|${room.holeNo}|${room.phase}|${room.st.round}`;
  if (own) view.setState(structuredClone(prev.st)); // a card that was not locked does not count
  enterPhase(); replays[room.st.round] = m.replay;
  const st = view.st;
  if (m.type === 'event') {
    const e = hole().event; view.st = { ...st, round: room.st.round, eventRound: room.st.round, flags: { ...st.flags, [e.flag]: m.room.st.flags[e.flag] } };
    banner(e.name, e.text, 'bad', 3000); sound.sfx('warn'); buzz([90, 50, 90, 50, 160]);
  } else { banner('Luncurkan!', '', 'good', 700); sound.sfx('go'); }
  view.hold = null;
  view.play(m.replay, { cam: m.type === 'event' ? view.world.spec.eventCam : null, revealed: Boolean(view.rev), focus: room.st.balls[room.you] && m.replay.paths[room.you] ? room.you : undefined, onDone: () => { replaying = false; if (next) { const n = next; next = null; view.setState(structuredClone(n.st)); room = n; drawHud(); if (n.phase !== 'roll' && n.phase !== 'event') { key = ''; apply(n); } } } });
  drawHud();
}

// Effects of simulation events: sound, vibration, and score labels
function onView(k, e) {
  if (k === 'frame') return frame(e);
  if (k === 'lost') return toast('Grafik terhenti. Memulihkan…', 6000);
  if (k === 'restored') { built = ''; key = ''; replaying = false; if (room?.status === 'playing') apply(next || room); return; }
  if (!room) return;
  const b = view.balls[e?.b], pan = b ? (view.screen(b.x, b.y, b.z).x / view.w) * 1.6 - 0.8 : 0, mine = e?.b === room.you || e?.c === room.you || e?.on === room.you, cine = view.mode === 'cine';
  const v = k === 'shot' ? e.p : e.v ?? 0;
  if (k === 'break' && e.id === 'tembok') sound.sfx('break'); else sound.sfx(k, v, pan);
  if (k === 'sink') { if (!cine) { pop(b, `+${POINTS[room.st.round - 1]}`, 'gold'); if (e.first) { pop(b, `Pertama +${FIRST_BONUS}`, 'gold', 260); sound.sfx('first'); } } if (mine) { buzz([40, 40, 120]); if (!cine) banner(room.st.round === 1 ? 'Sekali Pukul!' : 'Masuk!', '', 'good', 1300); } }
  if (k === 'knock' && !cine) { pop(b, `Jatuhkan! +${KNOCK_BONUS}`, 'gold'); if (e.on === room.you) banner('Dijatuhkan!', `oleh ${room.players[e.b].name}`, 'bad', 1300); }
  if (!cine && k === 'sink') botSays(e.b, 'sink');
  if (!cine && k === 'knock') { fell = -1; botSays(e.b, 'knock'); botSays(e.on, 'hit', e.b); }
  if (!cine && (k === 'fall' || k === 'splash')) { fell = e.b; setTimeout(() => { if (fell === e.b) botSays(e.b, 'fall'); }); } // a knock comes right after the fall
  if (k === 'coin' && !cine) pop(b, `+${e.v || 1} koin`, 'gold');
  if (k === 'card' && !cine) pop(b, CARDS[e.id].name, '');
  if (k === 'coin') wallet[e.b] += e.v || 1;
  if (k === 'steal') { sound.sfx('coin'); if (!cine) { pop(b, 'Copet! +1 koin', 'gold'); if (wallet[e.on]-- > 0 && e.on === room.you) pop(view.balls[e.on], '-1 koin', 'red'); } }
  if (k === 'snap' && !cine) { sound.sfx('chain'); pop(b?.on ? b : view.balls[e.c], 'Rantai putus!', ''); }
  if (k === 'shot' && e.hop && !cine) pop(b, 'Lompat!', '');
  if (k === 'break' && e.id === 'tembok' && !cine) pop({ x: e.x, y: view.hole.C.top(e.x, e.z), z: e.z }, 'Tembok hancur!', 'red');
  if ((k === 'fall' || k === 'splash') && mine && !cine) banner(k === 'fall' ? 'Jatuh!' : 'Tercebur!', 'Kembali ke tempat terakhir', 'bad', 1200);
  if (k === 'boom' || k === 'strike') buzz(70); else if (mine && k === 'clack') buzz(18); else if (mine && k === 'wall' && v > 5) buzz(10); else if (mine && k === 'shot') buzz(25);
}

// ---------- Quick reactions ----------

let fell = -1, wallet = [], says = []; // { i, el, until }: text that follows a ball, or the place of its player on the screen
const quiet = () => store.get('react') === '0';
// Screen place of a player: the ball, or the name in a list when the ball is not there
function placeOf(i) {
  const b = view?.balls[i], p = room?.status === 'playing' && b?.on && b.node.visible && !['cine', 'fly', 'show'].includes(view.mode) && view.screen(b.x, b.y, b.z);
  if (p?.on && p.x > 0 && p.x < view.w && p.y > 60 && p.y < view.h) return { x: p.x, y: p.y };
  const q = document.querySelector(`${room?.status === 'over' ? '#over' : '#rank'} [data-i="${i}"]`)?.getBoundingClientRect();
  return q ? { x: q.x + q.width / 2, y: q.bottom - 4, low: true } : { x: innerWidth / 2, y: innerHeight * 0.4 };
}
const hush = () => { says = []; $('says').innerHTML = ''; };
function moveSays() {
  const now = performance.now();
  says = says.filter((s) => {
    if (now > s.until) { s.el.remove(); return false; }
    const p = placeOf(s.i), half = s.el.firstChild.offsetWidth / 2 + 8, x = Math.max(half, Math.min(innerWidth - half, p.x));
    s.el.classList.toggle('low', !!p.low); s.el.style.setProperty('--dx', `${Math.max(16 - half, Math.min(half - 16, p.x - x))}px`);
    s.el.style.transform = `translate(${x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    return true;
  });
  if (says.length) requestAnimationFrame(moveSays); // an own loop, because the 3D view can be stopped
}
function stick(i, text, cls, ms) {
  says = says.filter((s) => { if (s.i === i && s.el.className.startsWith(cls)) { s.el.remove(); return false; } return true; }); // one text for each player
  const el = document.createElement('div'); el.className = `${cls}${cls === 'say' && [...text].length < 5 ? ' emo' : ''}`; el.innerHTML = `<b>${esc(text)}</b>`;
  $('says').append(el); if (says.push({ i, el, until: performance.now() + ms }) === 1) moveSays();
}
// by: player. to: target of a throw. n: number from the room, so that bots answer in the same way for all players.
function reaction(by, text, to, n) {
  if (!text || !room?.players[by] || (quiet() && by !== room.you)) return;
  if (to === undefined) { stick(by, text, 'say', 2600); sound.sfx('say'); return; }
  const a = placeOf(by), c = placeOf(to), land = () => {
    if (!room || room.status === 'lobby') return;
    const soft = text === '🌹', b = view?.balls[to];
    stick(to, text, 'stuck', soft ? 2400 : 1700); sound.sfx(soft ? 'coin' : 'splat'); if (!soft && b?.on) b.squash(1);
    if (to === room.you) buzz(soft ? 15 : 45);
    if (n !== undefined) botSays(to, 'thrown', by, n);
  };
  if (reduced) return land();
  const el = document.createElement('div'); el.className = 'fly'; el.textContent = text; $('says').append(el);
  const up = Math.min(170, 60 + Math.hypot(c.x - a.x, c.y - a.y) * 0.35);
  el.animate(Array.from({ length: 13 }, (_, k) => { const u = k / 12; return { transform: `translate(${a.x + (c.x - a.x) * u}px, ${a.y + (c.y - a.y) * u - Math.sin(u * Math.PI) * up}px) translate(-50%, -50%) rotate(${u * 540}deg) scale(${1 + Math.sin(u * Math.PI) * 0.5})` }; }), { duration: 620, easing: 'linear' }).onfinish = () => { el.remove(); land(); };
}
function botSays(i, why, foe, n = 0) {
  const p = room.players[i], r = p?.bot && botReact(p.name, why, rng(room.match * 7919 + room.holeNo * 991 + (room.st?.round || 0) * 97 + i * 31 + why.length * 13 + n), foe);
  if (r) setTimeout(() => { if (room?.players[i] === p || room?.players[i]?.name === p.name) reaction(i, r.text, r.to); }, 350 + i * 120);
}

function tray(open, item) {
  show('tray', open); $('reactBtn').setAttribute('aria-expanded', open);
  if (!open) return;
  const row = (cls, letter, list) => `<div class="${cls}">${list.map((t, i) => `<button type="button" data-id="${letter}${i}">${t}</button>`).join('')}</div>`;
  $('tray').innerHTML = item ? `<p>Lempar ${reactText(item)} ke siapa?</p><div class="to">${room.players.map((p, i) => (i === room.you ? '' : `<button type="button" data-id="${item}" data-to="${i}">${ball(p.color)}${esc(p.name)}</button>`)).join('')}</div>`
    : `${row('em', 'e', EMOJI)}${row('tx', 's', SAY)}<div class="em"><p>Lempar</p>${THROW.map((t, i) => `<button type="button" data-id="t${i}">${t}</button>`).join('')}</div>`;
}
$('reactBtn').onclick = () => { sound.sfx('tap'); tray($('tray').hidden); };
let sentAt = [];
$('tray').onclick = (e) => {
  const b = e.target.closest('button'); if (!b || !room) return;
  const { id, to } = b.dataset, rivals = room.players.map((_, i) => i).filter((i) => i !== room.you), aimed = to !== undefined ? Number(to) : rivals.length === 1 ? rivals[0] : undefined;
  if (id[0] === 't' && aimed === undefined) { sound.sfx('tap'); return tray(true, id); }
  tray(false); sentAt = sentAt.filter((t) => Date.now() - t < 6300);
  if (sentAt.length >= 4) return toast('Pelan-pelan, bos!', 1300); // the same limit as in the room
  sentAt.push(Date.now()); const throwing = id[0] === 't', data = { id, ...(throwing ? { to: aimed } : {}) };
  if (client?.send('react', data)) reaction(room.you, reactText(id), data.to);
};

// ---------- Every frame: timer, labels, slow motion ----------

let lastTick = 0, wasSlow = false;
function frame() {
  if (room?.status !== 'playing' || !room.st) return;
  const ms = left(), s = Math.max(0, Math.ceil(ms / 1000)), timed = room.phase === 'aim';
  $('timer').classList.toggle('on', timed);
  if (timed) {
    $('timerText').textContent = s; $('timerArc').style.strokeDashoffset = 100 - Math.max(0, Math.min(100, ms / (AIM_TIME * 10))); $('timer').classList.toggle('low', s <= 5);
    if (s !== lastTick && s <= 5 && s > 0) sound.sfx('tick');
    if (s !== lastTick && s === 8 && room.players.some((p, i) => !p.bot && p.on && !p.locked && !room.st.balls[i].done)) { const bots = room.players.map((p, i) => i).filter((i) => room.players[i].bot); if (bots.length) botSays(bots[(room.st.round + room.holeNo) % bots.length], 'wait'); }
    lastTick = s;
    // A shot that is drawn but not locked still counts when the time ends.
    if (ms < 320 && placing?.x !== undefined && aim?.p) takeCard();
    if (ms < 260 && aim && !sent && !(drag?.aim && drag.on === false) && !isLocked()) lock();
  }
  if (room.phase === 'reveal') count(ms > 0 && ms <= REVEAL.count * 1000 ? Math.ceil(ms / 1000) : 0);
  if (room.phase === 'shop') $('shopDone').textContent = room.players[room.you]?.ready ? `Menunggu… ${s}` : `Siap · ${s}`;
  if (view.slowmo !== wasSlow) { wasSlow = view.slowmo; sound.slow(wasSlow); }
  for (const t of tags) {
    const b = view.balls[t.i], p = b && view.screen(b.x, b.y + 0.62, b.z), on = b?.on && b.node.visible && p.on && view.mode !== 'fly';
    t.el.style.opacity = !on || view.rev?.aims ? 0 : t.i === room.you ? (drag?.aim ? 0 : 1) : drag?.aim ? 0.25 : 0.85;
    if (on) t.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
  }
  // Pointer to the hole. It stays at the edge of the screen when the hole is out of view.
  const c = view.hole.C.cup, mine = view.balls[room.you], q = view.screen(c.x, c.y + 1.7, c.z), sx = q.on ? 1 : -1, x = (q.x - view.w / 2) * sx, y = (q.y - view.h * 0.45) * sx, k = Math.min(1, (view.w / 2 - 46) / Math.abs(x), (view.h * (y > 0 ? 0.24 : 0.28)) / Math.abs(y));
  $('cup').style.opacity = room.phase === 'aim' && mine && !myBall()?.done ? 1 : 0;
  if (mine) { $('cup').textContent = `⚑ ${Math.round(Math.hypot(c.x - mine.x, c.z - mine.z))} m`; $('cup').style.transform = `translate(${(view.w / 2 + x * (q.on ? k : k || 1)).toFixed(1)}px, ${(view.h * 0.45 + y * k).toFixed(1)}px) translate(-50%, -100%)`; }
  const g = $('hand-guide'), guide = room.phase === 'aim' && !putting && !aim && !drag && !myBall()?.done && store.get('aimed') !== '1';
  if (guide && !g) $('labels').insertAdjacentHTML('beforeend', '<div id="hand-guide"><svg viewBox="0 0 24 24" fill="#fff" stroke="#2a1020" stroke-width="1.2" stroke-linejoin="round"><path d="M9 11V4a1.6 1.6 0 013.2 0v5.5l5.6 1.3c1 .3 1.6 1.1 1.5 2.1l-.8 5.4c-.3 1.7-1.5 2.7-3.2 2.7h-3.6c-1.2 0-2.1-.5-2.8-1.4L5 14.9c-.9-1.3.7-2.9 2-2z"/></svg></div>');
  if (g) { if (!guide) g.remove(); else { const b = view.balls[room.you], p = view.screen(b.x, b.y, b.z); g.style.transform = `translate(${p.x}px, ${p.y}px)`; } }
}

let tags = [];
function makeTags() {
  $('labels').querySelectorAll('.tag').forEach((t) => t.remove());
  tags = room.players.map((p, i) => { const el = document.createElement('div'); el.className = `tag${i === room.you ? ' me' : ''}`; el.textContent = i === room.you ? 'Kamu' : p.name; $('labels').append(el); return { i, el }; });
}
function pop(b, text, cls, wait = 0) {
  if (!b) return;
  const p = view.screen(b.x, b.y + 0.4, b.z), el = document.createElement('div');
  p.y += ($('labels').querySelectorAll('.pop').length % 5) * 34; // many labels at once must not overlap
  el.className = `pop ${cls}`; el.style.transform = `translate(${Math.max(95, Math.min(view.w - 95, p.x))}px, ${Math.max(150, p.y)}px)`; el.innerHTML = `<i style="animation-delay:${wait}ms">${esc(text)}</i>`;
  $('labels').append(el); setTimeout(() => el.remove(), 1600 + wait);
}
let bannerTimer = 0;
function banner(title, text = '', cls = '', ms = 2000) {
  clearTimeout(bannerTimer); $('banner').innerHTML = `<div class="${cls}"><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div>`;
  bannerTimer = setTimeout(() => { $('banner').firstElementChild?.classList.add('out'); bannerTimer = setTimeout(() => { $('banner').innerHTML = ''; }, 300); }, ms);
}
const hint = (t) => { if (t) $('hint').textContent = t; $('hint').classList.toggle('on', !!t); };
let toastTimer = 0;
function toast(t, ms = 2600) { $('toast').textContent = t; show('toast'); clearTimeout(toastTimer); toastTimer = setTimeout(() => show('toast', false), ms); }

// ---------- HUD ----------

function drawHud() {
  const r = room, top = Math.max(...r.players.map((p) => p.score)), aimPhase = r.phase === 'aim', mine = me();
  $('holeName').textContent = hole().name; $('roundInfo').textContent = `Lubang ${r.holeNo + 1}/${r.holeCount} · Ronde ${r.st.round}/${MAX_ROUNDS}`;
  $('rank').innerHTML = r.players.map((p, i) => `<li class="${i === r.you ? 'me ' : ''}${aimPhase && (p.locked || p.bot) && !r.st.balls[i].done ? 'lock ' : ''}${p.on ? '' : 'off '}${top > 0 && p.score === top ? 'top' : ''}" title="${esc(p.name)}" data-i="${i}">${ball(p.color)}${p.score}</li>`).join('');
  const can = aimPhase && !myBall()?.done && mine?.loaded, locked = isLocked(), put = placing?.x !== undefined, turn = put && placing.id === 'tembok';
  $('dock').classList.toggle('off', !can); $('delayRow').classList.toggle('off', !aim); $('delayRow').classList.toggle('dim', locked); $('delay').disabled = locked; show('delayRow', !placing); show('turnRow', turn);
  const swap = Boolean(placing) && !put; show('rivals', swap);
  if (swap) $('rivals').innerHTML = r.players.map((p, i) => (i === r.you || r.st.balls[i].done ? '' : `<button type="button" data-i="${i}" aria-label="${esc(p.name)}">${ball(p.color)}<span>${esc(p.name)}</span></button>`)).join('');
  show('moveBtn', can && secret() && !putting && !placing && !locked); show('mapBtn', can && !placing && !putting); $('mapBtn').setAttribute('aria-pressed', mapOn);
  $('hand').innerHTML = (r.me?.cards || []).map((id, i) => `<button type="button" class="card k-${id}${aim?.slot === i || placing?.slot === i ? ' on' : ''}" data-slot="${i}" ${locked || putting ? 'disabled' : ''} aria-label="Kartu ${CARDS[id].name}: ${CARDS[id].text}">${icon(id)}${CARDS[id].name}</button>`).join('');
  $('fireBtn').className = locked ? 'locked' : putting || put || (aim?.p && !placing) ? 'ready' : ''; $('fireBtn').disabled = locked; show('editBtn', locked);
  if (locked) { const slow = r.players.filter((p, i) => i !== r.you && !p.bot && p.on && p.loaded && !p.locked && !r.st.balls[i].done).map((p) => p.name); $('fireBtn').innerHTML = `✓ Terkunci${slow.length ? `<small>Menunggu ${slow.length > 2 ? `${slow.length} pemain` : esc(slow.join(' & '))}…</small>` : ''}`; } else $('fireBtn').textContent = putting ? 'Bidik dari sini' : put ? `Taruh ${CARDS[placing.id].name}` : placing ? 'Pilih lawan' : aim?.p ? 'Kunci Tembakan' : 'Tarik bola untuk bidik';
  $('cancelBtn').hidden = (!aim && !placing) || locked; $('delayOut').textContent = `${num(aim?.d || 0)} d`; $('delay').value = aim?.d || 0;
}

function setAim(a) { aim = a; view.hold = a ? a.d : null; view.showAim(a?.p ? a : null); drawHud(); }

function lock() {
  if (!aim?.p || room.phase !== 'aim') return;
  if (!client.send('shoot', { round: room.st.round, hole: room.holeNo, shot: { a: aim.a, p: aim.p, d: aim.d, card: aim.card, ...(secret() ? { at: { x: myBall().x, z: myBall().z } } : {}) } })) return;
  sent = true; drawHud();
  sound.sfx('lock'); buzz(20); store.set('aimed', '1'); hint('');
}

$('editBtn').onclick = () => { sound.sfx('tap'); if (client.send('unlock')) sent = false; };
$('moveBtn').onclick = () => { sound.sfx('tap'); setPutting(true); };
$('fireBtn').onclick = () => { if (putting) { sound.sfx('tap'); setPutting(false); } else if (placing?.x !== undefined) takeCard(); else if (placing) hint('Sentuh bola lawan'); else if (aim?.p) lock(); else hint('Tarik dari bola ke arah sebaliknya, lalu lepas'); };
$('cancelBtn').onclick = () => { sound.sfx('tap'); if (placing) return dropCard(); dropCard(); setAim(null); };
$('delay').oninput = (e) => { if (!aim) return; setAim({ ...aim, d: Number(e.target.value) }); };
// ---------- Cards while aiming ----------

$('hand').onclick = (e) => {
  const c = e.target.closest('.card'); if (!c || isLocked()) return;
  const slot = Number(c.dataset.slot), id = room.me.cards[slot], kind = CARDS[id].aim, old = aim?.slot === slot ? aim.card : null, open = placing?.slot === slot;
  sound.sfx('tap');
  if (id === 'tukar' && secret()) return hint('Tukar baru bisa dipakai mulai ronde 2'); // the places of the others are secret
  if (open || (old && kind !== 'spot')) return dropCard();
  if (!old) dropCard();
  if (kind === 'self') { hint(`${CARDS[id].name}: ${CARDS[id].text}`); return setAim({ a: 0, p: 0, d: 0, ...aim, slot, card: { id } }); }
  // A card with a place opens the view of the whole hole. A second tap on it moves the card again.
  placing = { slot, id, ...(kind === 'spot' ? old || firstSpot(id) : {}) }; $('turn').value = 0;
  hint(kind === 'rival' ? { tukar: 'Tukar tempat dengan siapa?', pusing: 'Siapa yang mau dibikin pusing?', rantai: 'Mau dirantai dengan siapa?' }[id] : id === 'tembok' ? 'Geser, ketuk, atau putar temboknya' : 'Geser atau ketuk tempatnya');
  $('banner').innerHTML = '';
  showCard(); const at = view.balls.filter((b) => b.on).map(({ x, y, z }) => ({ x, y, z }));
  view.openMap(kind === 'rival' ? at : [{ x: placing.x, y: view.hole.C.top(placing.x, placing.z), z: placing.z }, at[view.balls.filter((b) => b.on).indexOf(view.balls[room.you])]]); drawHud();
};

// Start on the way to the hole, close to the rival who is nearest to it.
function firstSpot(id) {
  const ways = room.st.balls.map((b, i) => (b.done ? null : { i, way: navPath(hole(), room.st, b.x, b.z, b.y - R) })).filter(Boolean).sort((p, q) => p.way.length - q.way.length);
  const { way } = ways.find((w) => w.i !== room.you) || ways[0], q = way[Math.min(id === 'bom' ? 1 : 5, way.length - 1)] || view.hole.C.cup;
  return { x: q.x, z: q.z };
}

// The picture shows the own card at once: the wall, the ice, the bomb, or the swapped balls. Only this player sees it.
let own = ''; // id of the card that the picture shows
function showCard() {
  const c = placing ? (placing.x === undefined ? null : placing) : aim?.card, [e] = cardPlan(hole(), room.st, room.players.map((_, i) => (i === room.you && c ? { card: c } : null)));
  const st = picture(room.st), swap = e?.id === 'tukar';
  if (swap) { const p = st.balls[e.b], q = st.balls[e.to]; for (const k of ['x', 'y', 'z']) [p[k], q[k]] = [q[k], p[k]]; }
  if (e?.extra) st.extras.push({ ...e.extra, mine: true });
  if (swap !== (own === 'tukar')) view.setState(st); else view.setExtras(st.extras);
  own = e?.id || ''; view.chain = own === 'rantai' && !secret() ? [[e.b, e.to]] : []; view.showCard(e, Boolean(placing));
  return e;
}

function toAim(keep = true) { if (mapOn) view.openMap(); else view.setMode('aim', { keep }); }

function dropCard() {
  const swap = aim?.card?.id === 'tukar';
  placing = null; hint('');
  if (aim) aim = { ...aim, card: null, slot: null, p: swap ? 0 : aim.p }; // the aim of the other place is not useful here
  showCard(); toAim(!swap); setAim(aim?.p ? aim : null);
}

function takeCard(to) {
  const { slot, id, x, z, a } = placing, card = to !== undefined ? { id, to } : a === undefined ? { id, x, z } : { id, x, z, a };
  const swap = id === 'tukar';
  placing = null; sound.sfx('card'); buzz(12);
  aim = { a: 0, d: 0, ...aim, p: swap ? 0 : aim?.p || 0, slot, card };
  showCard(); toAim(!swap); setAim(aim);
  hint(aim.p ? '' : swap ? 'Kamu sudah di tempat baru. Sekarang bidik.' : 'Kartu siap. Sekarang bidik bolamu.');
}

function moveCard(x, z) {
  if (view.hole.C.top(x, z) < -900) return; // not on the course: the card stays at its last place
  placing.x = x; placing.z = z; showCard();
}

$('turn').oninput = (e) => {
  if (placing?.x === undefined) return;
  placing.from ??= placing.a ?? showCard().extra.a;
  placing.a = placing.from + (Number(e.target.value) * Math.PI) / 180; showCard();
};

$('rivals').onclick = (e) => { const b = e.target.closest('button'); if (b) takeCard(Number(b.dataset.i)); };

function pickRival(x, y) {
  let best = 70, to;
  view.balls.forEach((b, i) => { if (i === room.you || !b.on) return; const p = view.screen(b.x, b.y, b.z), d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; to = i; } });
  if (to === undefined) hint('Sentuh salah satu bola lawan'); else takeCard(to);
}

let mapOn = false;
$('mapBtn').onclick = () => { mapOn = !mapOn; $('banner').innerHTML = ''; sound.sfx('tap'); if (!placing) toAim(); drawHud(); };

// ---------- Touch controls: drag from the ball to aim, drag elsewhere to turn the camera ----------

const fingers = new Map();
function down(e) {
  if (!room?.st || !view) return;
  tray(false);
  sound.unlock(); fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size >= 2) { if (drag?.aim) setAim(drag.old); drag = { pinch: spread() }; $('hud').classList.remove('aiming'); return; }
  try { $('view').setPointerCapture(e.pointerId); } catch { /* pointer is gone */ }
  const mine = room.phase === 'aim' && !myBall()?.done && me().loaded, can = mine && !isLocked(), b = mine && view.balls[room.you], p = b && view.screen(b.x, b.y, b.z);
  if (can && placing) {
    // Drag the card to move it. Drag the map to move the map. A tap puts the card there, or picks a rival.
    const at = placing.x !== undefined && view.pick(e.clientX, e.clientY), s = at && view.screen(placing.x, view.hole.C.top(placing.x, placing.z), placing.z);
    drag = s && Math.hypot(s.x - e.clientX, s.y - e.clientY) < 62 ? { put: true, dx: placing.x - at.x, dz: placing.z - at.z } : { tap: true, x: e.clientX, y: e.clientY };
    return;
  }
  if (can && putting) { // drag the ball, or touch the area
    const at = view.pick(e.clientX, e.clientY), hit = at && spawnSpot(hole(), at.x, at.z), onBall = Math.hypot(p.x - e.clientX, p.y - e.clientY) < 48;
    if (at && (onBall || Math.hypot(hit.x - at.x, hit.z - at.z) < 0.4)) { drag = { spawn: true, dx: onBall ? b.x - at.x : 0, dz: onBall ? b.z - at.z : 0 }; if (!onBall) moveBall(at.x, at.z); sound.sfx('tap'); return; }
    drag = { x: e.clientX, y: e.clientY }; return;
  }
  const near = p && Math.hypot(p.x - e.clientX, p.y - e.clientY) < Math.max(62, view.h * 0.085);
  if (near && !can) toast('Tembakanmu sudah terkunci. Ketuk Ubah dulu.', 1800);
  if (near && can) { drag = { aim: true, x: e.clientX, y: e.clientY, old: aim }; hint(''); $('hud').classList.add('aiming'); } else drag = { x: e.clientX, y: e.clientY };
}
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
function move(e) {
  if (!drag || !fingers.has(e.pointerId)) return;
  const [lx, ly] = fingers.get(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (drag.pinch) { if (fingers.size === 2) { const s = spread(); view.zoom(drag.pinch / s); drag.pinch = s; } return; }
  if (drag.spawn) { const at = view.pick(e.clientX, e.clientY); if (at) moveBall(at.x + drag.dx, at.z + drag.dz); return; }
  if (drag.put) { const at = placing && view.pick(e.clientX, e.clientY); if (at) moveCard(at.x + drag.dx, at.z + drag.dz); return; }
  if (drag.tap && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 12) return;
  if (!drag.aim) { drag.tap = false; return view.mode === 'map' ? view.pan(e.clientX - lx, e.clientY - ly) : view.orbit(e.clientX - lx, e.clientY - ly); }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, len = Math.hypot(dx, dy), max = Math.min(190, view.h * 0.23);
  if (len < 16) { if (drag.on) { drag.on = false; hint('Lepas untuk batal'); view.showAim(null); } return; }
  // Pull back like a slingshot. Correct the angle for the slope of the camera.
  const yaw = view.cam.yaw, k = 1 / Math.max(0.42, Math.sin(view.cam.pitch)), f = dy * k, s = -dx, a = Math.atan2(Math.sin(yaw) * f + Math.cos(yaw) * s, Math.cos(yaw) * f - Math.sin(yaw) * s), p = Math.max(0.05, Math.min(1, (len - 10) / (max - 10))) ** 1.25;
  if (!drag.on) hint(''); drag.on = true;
  const n = Math.floor(p * 14); if (n !== drag.n) { drag.n = n; sound.sfx('draw', p); }
  aim = { d: 0, ...drag.old, a, p }; view.hold = aim.d; view.showAim(aim);
}
function release(e) {
  if (!fingers.delete(e.pointerId) || !drag) return;
  const d = drag; if (fingers.size) return;
  drag = null; $('hud').classList.remove('aiming');
  if (d.tap) {
    if (e.type === 'pointercancel' || !placing) return;
    if (placing.x === undefined) return pickRival(e.clientX, e.clientY);
    const at = view.pick(e.clientX, e.clientY); if (at) { moveCard(at.x, at.z); sound.sfx('tap'); }
    return;
  }
  if (!d.aim) return;
  if (!d.on || e.type === 'pointercancel') { hint(''); return setAim(d.on === false ? (d.old?.card ? { ...d.old, p: 0 } : null) : d.old); } // a cancelled shot keeps its card
  setAim(aim); hint(store.get('aimed') === '1' ? '' : 'Atur jeda atau pakai kartu, lalu kunci'); buzz(12);
}
const canvas = $('view');
canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); view?.zoom(e.deltaY > 0 ? 1.08 : 0.93); }, { passive: false });
for (const t of ['touchmove', 'gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, (e) => { if (e.target === canvas || t[0] === 'g') e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });
for (const id of ['skipBtn', 'resultSkip']) $(id).onclick = () => { client.send('ready', { phase: room.phase }); $(id).disabled = true; $(id).textContent = 'Menunggu…'; sound.sfx('tap'); };

// ---------- Result, shop, and final screens ----------

function result() {
  const r = room, h = r.holeNo, order = r.players.map((p, i) => i).sort((a, b) => r.players[b].score - r.players[a].score);
  $('resultTitle').textContent = r.players[r.you]?.holes[h] ? `${hole().name}: kamu +${r.players[r.you].holes[h]}` : `${hole().name} selesai`;
  $('resultList').innerHTML = order.map((i, n) => { const p = r.players[i]; return `<li class="${i === r.you ? 'me' : ''}" style="--i:${n}"><span>${n + 1}</span>${ball(p.color)}<span>${esc(p.name)}</span><em>${p.holes[h] ? `+${p.holes[h]}` : '–'}</em><b>${p.score}</b></li>`; }).join('');
  $('resultSkip').disabled = false; $('resultSkip').textContent = 'Lewati';
  $('bestTag').textContent = ''; const replay = r.best && replays[r.best.round];
  if (replay && !reduced) {
    $('bestTag').textContent = `Tembakan terbaik: ${r.players[r.best.i].name}`;
    view.st = { ...view.st, taken: [], broken: view.st.broken };
    view.play(replay, { focus: r.best.i, cine: true, onDone: () => { if (room.phase === 'result') { view.setState(structuredClone(room.st)); view.setMode('show', cupCam(8, 0.14)); } } });
  } else view.setMode('show', cupCam(8, 0.14));
}

function shop() {
  const m = room.me, full = m.cards.length >= 3;
  $('shopCoins').textContent = `${me().coins} koin`;
  $('offers').innerHTML = (m.offers || []).map((id, i) => (id ? `<button type="button" class="offer k-${id}" data-i="${i}" ${full || CARDS[id].cost > me().coins ? 'disabled' : ''}>${icon(id)}<strong>${CARDS[id].name}</strong><span>${CARDS[id].text}</span><em>${CARDS[id].cost} koin</em></button>` : '<div class="offer sold"></div>')).join('');
  $('shopNote').textContent = full ? 'Kartumu penuh (3). Pakai dulu di lubang berikutnya.' : `Kartumu: ${m.cards.map((c) => CARDS[c].name).join(', ') || 'kosong'}`;
  $('shopDone').disabled = me().ready;
  show('rerollBtn', m.reroll !== undefined); $('rerollBtn').innerHTML = `🎲 Ganti semua kartu<b>${m.reroll} koin</b>`; $('rerollBtn').disabled = full || me().ready || m.reroll > me().coins;
}
$('offers').onclick = (e) => { const b = e.target.closest('.offer'); if (b && !b.disabled) { client.send('buy', { index: Number(b.dataset.i) }); sound.sfx('buy'); } };
$('rerollBtn').onclick = () => { client.send('reroll'); sound.sfx('card'); };
$('shopDone').onclick = () => { client.send('ready', { phase: room.phase }); sound.sfx('tap'); };

function over(old) {
  const r = room, order = [...r.players].sort((a, b) => b.score - a.score);
  show('hud', false); show('result', false); show('shop', false); show('load', false); show('home', false); show('lobby', false); show('over'); tags.forEach((t) => { t.el.style.opacity = 0; });
  if (view?.hole) { view.cut(); view.liftTo = 0.22; view.setMode('show', { ...cupCam(15, 0.1), pitch: 0.3 }); }
  $('podium').innerHTML = [order[1], order[0], order[2]].map((p, i) => (p ? `<div class="stand" data-i="${r.players.indexOf(p)}" style="animation-delay:${[0.35, 0.7, 0.1][i]}s">${ball(p.color)}<p>${esc(p.name)}</p><div style="height:${[92, 128, 66][i]}px">${[2, 1, 3][i]}<small>${p.score} poin</small></div></div>` : '<div></div>')).join('');
  $('card').innerHTML = `<tr><th>Pemain</th>${order[0].holes.map((_, i) => `<th>${i + 1}</th>`).join('')}<th>Jatuhkan</th><th>Total</th></tr>${order.map((p) => `<tr data-i="${r.players.indexOf(p)}"><td>${ball(p.color)}${esc(p.name)}</td>${order[0].holes.map((_, i) => `<td>${p.holes[i] || '–'}</td>`).join('')}<td>${p.stats.knocks}</td><td><b>${p.score}</b></td></tr>`).join('')}`;
  $('againBtn').disabled = r.host !== r.you; $('againBtn').textContent = r.host === r.you ? 'Main Lagi' : 'Menunggu host…';
  if (old?.status !== 'over') { sound.sfx('win'); sound.setLevel(0); buzz([40, 60, 40, 60, 200]); }
}
$('againBtn').onclick = () => client.send('back_to_lobby');

// ---------- Home and lobby ----------

function fail(t) { $('homeError').textContent = t; show('homeError', !!t); show('home'); show('lobby', false); show('load', false); busy(false); }
const busy = (b) => { for (const e of [$('soloBtn'), $('createBtn'), $('joinForm').querySelector('button')]) e.disabled = b; };

// Style of a bot, below its name
const tag = (p) => { const b = p.bot && BOTS.find((q) => q.name === p.name); return b ? `<small class="${b.tag === 'GOAT' ? 'goat' : ''}">${b.tag}</small>` : ''; };

function lobby() {
  const r = room, host = r.host === r.you, s = r.settings, max = s.quick ? 1 : 2;
  busy(false); key = ''; if (view) view.holeKey = ''; view?.stop(); sound.play(null);
  for (const id of ['home', 'hud', 'load', 'over', 'result', 'shop']) show(id, false);
  show('lobby'); $('lobbyTitle').textContent = solo ? 'Lawan Bot' : 'Room Online';
  show('shareBtn', !solo); $('shareBtn').innerHTML = `${esc(r.code)}<small>Ketuk untuk bagikan</small>`;
  $('seats').innerHTML = [0, 1, 2, 3, 4, 5].map((i) => { const p = r.players[i]; return p ? `<div class="seat${i === r.you ? ' me' : ''}">${ball(p.color)}<span>${esc(p.name)}${tag(p)}</span>${i === r.host && !solo ? '♛' : ''}</div>` : '<div class="seat empty">Kosong</div>'; }).join('');
  show('addBot', host); show('removeBot', host); $('addBot').disabled = r.players.length >= 6; $('removeBot').disabled = !r.players.some((p) => p.bot);
  $('colors').innerHTML = [0, 1, 2, 3, 4, 5].map((c) => { const o = r.players.find((p) => p.color === c); return `<button type="button" data-c="${c}" aria-label="Warna ${c + 1}" aria-pressed="${me()?.color === c}" ${o && !o.bot && o !== me() ? 'disabled' : ''}>${ball(c)}</button>`; }).join('');
  for (const [id, q] of [['modeFull', false], ['modeQuick', true]]) { $(id).setAttribute('aria-pressed', s.quick === q); $(id).disabled = !host; }
  $('worldsHead').textContent = host ? (s.worlds.length ? `Pilih dunia (${s.worlds.length}/${max})` : 'Pilih dunia, atau biarkan acak') : 'Dunia pilihan host';
  if (!$('worlds').children.length) $('worlds').innerHTML = `<button type="button" class="world random" data-w=""><svg viewBox="0 0 24 24"><path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/></svg><b>Acak</b></button>${WORLDS.map((w) => `<button type="button" class="world" data-w="${w.id}" style="--a:${w.colors[0]};--b:${w.colors[1]}"><img src="/games/golf/thumbs/${w.id}.webp" alt="" loading="lazy" decoding="async"/><b>${w.name}</b></button>`).join('')}`;
  for (const el of $('worlds').children) { const n = s.worlds.indexOf(el.dataset.w); el.setAttribute('aria-pressed', el.dataset.w ? n >= 0 : !s.worlds.length); el.disabled = !host; el.querySelector('i')?.remove(); if (n >= 0 && max > 1) el.insertAdjacentHTML('beforeend', `<i>${n + 1}</i>`); }
  $('startBtn').disabled = !host || r.players.length < 2; $('startBtn').textContent = host ? 'Mulai' : 'Menunggu host…';
  $('lobbyNote').textContent = host && r.players.length < 2 ? 'Tambah bot atau ajak minimal satu teman.' : solo ? '' : `${r.players.length} dari 6 pemain`;
}
const settings = (s) => { sound.sfx('tap'); client.send('set_settings', { settings: { ...room.settings, ...s } }); };
$('worlds').onclick = (e) => { const b = e.target.closest('.world'); if (!b || b.disabled) return; const w = b.dataset.w, list = room.settings.worlds; settings({ worlds: w ? (list.includes(w) ? list.filter((x) => x !== w) : [...list, w]) : [] }); };
$('modeFull').onclick = () => settings({ quick: false }); $('modeQuick').onclick = () => settings({ quick: true });
$('addBot').onclick = () => { sound.sfx('tap'); client.send('add_bot'); }; $('removeBot').onclick = () => { sound.sfx('tap'); client.send('remove_bot'); };
$('colors').onclick = (e) => { const b = e.target.closest('button'); if (b) { sound.sfx('tap'); client.send('color', { color: Number(b.dataset.c) }); } };
$('startBtn').onclick = () => { sound.sfx('go'); client.send('start_game'); };
$('shareBtn').onclick = async () => {
  const url = `${location.origin}/games/golf/?room=${room.code}`;
  try { if (navigator.share) await navigator.share({ title: 'Golf Rusuh', text: `Ayo main Golf Rusuh. Kode room: ${room.code}`, url }); else { await navigator.clipboard.writeText(url); toast('Tautan room disalin'); } } catch { toast(`Kode room: ${room.code}`); }
};

const playerName = () => { const n = $('nameInput').value.trim().slice(0, 14) || 'Pemain'; setSavedNickname(n); return n; };

// The solo room runs in a Web Worker and has the same interface as RoomSocketClient.
class SoloClient {
  constructor({ playerName: name, onEvent: f }) { this.name = name; this.f = f; }
  connect() { this.w = new Worker(new URL('./solo-worker.js', import.meta.url), { type: 'module' }); this.w.onmessage = (e) => this.f(e.data); this.w.onerror = () => this.f({ type: 'error', message: 'Mode solo gagal dimulai. Muat ulang halaman ini.' }); this.send('init', { name: this.name }); }
  send(type, data = {}) { this.w?.postMessage({ type, ...data }); return true; }
  close() { this.w?.terminate(); this.w = null; }
}

function begin(online, code) {
  client?.close(); // only one client can be open
  solo = !online; room = null; next = null; key = ''; lostAt = 0; show('homeError', false);
  const o = { workerBaseUrl: getWorkerBaseUrl(), roomCode: code, playerId: getOrCreatePlayerId(), playerName: playerName(), onEvent: (m) => { if (client === c) onEvent(m); } }, c = online ? new RoomSocketClient(o) : new SoloClient(o);
  client = c; for (const e of document.querySelectorAll('.net')) e.hidden = true; c.connect();
  if (online) { setTimeout(() => { if (client === c && !room) { leave(); fail('Room tidak bisa dibuka. Periksa kodenya, atau coba lagi sebentar lagi. Permainan yang sudah berjalan tidak bisa dimasuki pemain baru.'); } }, 9000); }
}
const first = (f) => () => { sound.unlock(); sound.sfx('tap'); if (store.get('tutorial') === '1') return f(); tutorial(() => { store.set('tutorial', '1'); f(); }, sound); };
$('soloBtn').onclick = first(() => { busy(true); begin(false); });
$('createBtn').onclick = first(async () => {
  busy(true);
  try { const { roomCode } = await createOnlineRoom(getWorkerBaseUrl(), 'golf'); created = true; begin(true, roomCode); } catch { fail('Server room tidak bisa dihubungi. Main lawan bot tetap bisa.'); }
});
$('joinForm').onsubmit = (e) => { e.preventDefault(); const c = $('codeInput').value.trim().toUpperCase(); if (!/^[A-Z0-9]{4,10}$/.test(c)) return fail('Kode room berisi 4 sampai 10 huruf atau angka.'); first(() => { busy(true); created = false; begin(true, c); })(); };

function leave() {
  if (client && !solo) client.send('leave');
  client?.close(); client = null; room = null; next = null; key = ''; building = ''; replaying = false; aim = null; drag = null;
  view?.stop(); view?.cut(); if (view) view.holeKey = ''; sound.play(null); sound.slow(false);
  for (const id of ['lobby', 'hud', 'load', 'result', 'shop', 'over']) show(id, false);
  $('labels').querySelectorAll('.tag, .pop, #hand-guide').forEach((e) => e.remove()); $('cup').style.opacity = 0; tags = []; hush(); show('reactBtn', false); tray(false); $('banner').innerHTML = ''; $('settings').close(); show('home'); busy(false);
  history.replaceState(null, '', location.pathname);
}
for (const id of ['lobbyBack', 'loadLeave', 'overLeave', 'leaveBtn']) $(id).onclick = leave;

// ---------- World loading ----------

function loadPlayers() { $('loadPlayers').innerHTML = room.players.filter((p) => !p.bot).map((p) => `<li class="${p.loaded ? '' : 'wait'}">${ball(p.color)}${esc(p.name)} </li>`).join(''); show('loadPlayers', !solo); }

let builds = Promise.resolve(); // one build at a time

async function loadWorld(id, n) {
  if (building === id) return loadPlayers();
  building = id;
  // The player can leave, or start another match, while this world loads.
  const w = worldById(id), c = client, ok = () => client === c && building === id && room?.status === 'playing' && room.worlds[Math.floor(room.holeNo / 3)] === id;
  show('load'); show('hud', false); show('result', false); show('shop', false); show('retryBtn', false);
  document.documentElement.style.setProperty('--hot', w.colors[0]); document.documentElement.style.setProperty('--deep', w.colors[1]);
  $('loadArt').style.backgroundImage = `url(/games/golf/worlds/${id}/art.webp)`;
  $('loadStep').textContent = `Dunia ${n + 1} dari ${room.worlds.length}`; $('loadName').textContent = w.name; $('loadLook').textContent = w.look; $('loadTip').textContent = w.tip; loadPlayers();
  const bar = (v, t) => { $('loadBar').style.transform = `scaleX(${v.toFixed(3)})`; $('loadText').textContent = t; }, mb = worldBytes(w) / 1048576;
  bar(0, 'Mengunduh dunia…');
  try {
    const d = await downloadWorld(id, (p) => { if (building === id) bar(p * 0.6, `Mengunduh ${num(p * mb)} dari ${num(mb)} MB`); });
    const job = builds.then(async () => {
    if (!ok() || built === id) return;
    view ||= window.golfView = new View(canvas, { reduced, onEvent: onView, onQuality: (q, a) => { if (a) $('quality').title = q; } });
    const q = store.get('quality') || 'auto'; view.auto = q === 'auto'; if (q !== 'auto') view.setQuality(q);
    built = ''; key = ''; view.holeKey = '';
    const files = await d.open();
    await view.buildWorld(id, d.course, d.visual, files, async (p) => { bar(0.6 + p * 0.4, p < 0.7 ? 'Membangun lapangan…' : 'Menyiapkan cahaya…'); await new Promise((f) => setTimeout(f)); });
    built = id;
    });
    builds = job.catch(() => {});
    await job;
    if (client !== c || building !== id) return;
    building = '';
    if (room?.status === 'playing') apply(room);
    // Download the next world while this one is played. It stays compressed until it is needed.
    const after = room.worlds[n + 1]; if (after) setTimeout(() => { if (client === c && room?.status === 'playing') downloadWorld(after).catch(() => {}); }, 6000);
  } catch (e) {
    console.warn('World failed to load', id, e); if (!ok()) return;
    building = ''; bar(0, 'Unduhan gagal. Periksa koneksi internetmu.'); show('retryBtn');
    $('retryBtn').onclick = () => { if (room) apply(room); };
  }
}

// ---------- Settings and page life ----------

const soundLabel = () => { $('soundBtn').innerHTML = `<span>Suara dan musik</span><b>${sound.muted() ? 'Mati' : 'Nyala'}</b>`; };
const reactLabel = () => { $('reactMute').innerHTML = `<span>Reaksi pemain lain</span><b>${quiet() ? 'Sembunyi' : 'Tampil'}</b>`; };
$('reactMute').onclick = () => { store.set('react', quiet() ? '1' : '0'); reactLabel(); sound.sfx('tap'); };
const openSettings = () => { soundLabel(); reactLabel(); $('quality').value = store.get('quality') || 'auto'; show('leaveBtn', !!client); $('settings').showModal(); };
$('menuBtn').onclick = openSettings; $('homeSettings').onclick = openSettings; $('closeSettings').onclick = () => $('settings').close();
$('soundBtn').onclick = () => { sound.unlock(); sound.mute(!sound.muted()); soundLabel(); sound.sfx('tap'); };
$('quality').onchange = (e) => { const q = e.target.value; store.set('quality', q); if (view) { view.auto = q === 'auto'; if (q === 'auto') view.probe(); else view.setQuality(q); } };
$('helpBtn').onclick = $('homeHelp').onclick = () => { $('settings').close(); tutorial(() => store.set('tutorial', '1'), sound); };

document.addEventListener('visibilitychange', () => {
  pinged = 0; ping();
  sound.pause(document.hidden);
  if (!client) return;
  if (solo) return void client.send(document.hidden ? 'pause' : 'resume');
  if (!document.hidden && client.ws?.readyState !== 1 && client.ws?.readyState !== 0) { clearTimeout(client.reconnectTimer); client.reconnectAttempts = 0; client.connect(); }
  if (!document.hidden) lockScreen();
});
const lockScreen = () => navigator.wakeLock?.request('screen').catch(() => {});
addEventListener('pointerdown', () => { sound.unlock(); if (room?.status === 'playing') lockScreen(); }, { capture: true });
addEventListener('resize', () => view?.resize()); window.visualViewport?.addEventListener('resize', () => view?.resize());

$('nameInput').value = getSavedNickname();
const invite = new URLSearchParams(location.search).get('room');
if (invite) { $('codeInput').value = invite.toUpperCase().slice(0, 8); $('soloBtn').classList.add('alt'); $('nameInput').focus({ preventScroll: true }); }

// Read-only state for browser tests.
window.golfDebug = () => room && { status: room.status, phase: room.phase, key, holeNo: room.holeNo, scores: room.players.map((p) => p.score), done: !!myBall()?.done, ball: view?.balls[room.you] && view.screen(view.balls[room.you].x, view.balls[room.you].y, view.balls[room.you].z), mem: view && { ...view.renderer.info.memory }, quality: view?.level };
