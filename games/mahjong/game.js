// Mahjong Kampung client: screens, controls, help, and the match flow. The room logic runs in a Worker (online or local).
import { RoomSocketClient, createOnlineRoom } from '/shared/network.js';
import { getOrCreatePlayerId, getSavedNickname, getWorkerBaseUrl, setSavedNickname } from '/shared/config.js';
import { byRank, nameOf } from './engine.js';
import { BOTS, advise, unseen } from './bots.js';
import { EMOJI, SAY, THROW, botReact, reactText } from './emotes.js';
import { tileHtml } from './faces.js';
import { MIN, ROWS, waitsFor } from './orama.js';
import { View } from './view.js';
import { LIMITS, RULES } from './room.js';
import * as sound from './audio.js';
import { showPoints, tutorial } from './tutorial.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(`mahjong_${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`mahjong_${k}`, v); } catch { /* private mode */ } } };
const tab = { get: () => { try { return sessionStorage.getItem('mahjong_room'); } catch { return null; } }, set: (v) => { try { if (v) sessionStorage.setItem('mahjong_room', v); else sessionStorage.removeItem('mahjong_room'); } catch { /* private mode */ } } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (id, on = true) => { $(id).hidden = !on; };
const buzz = (p) => { try { if (!sound.muted() && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p); } catch { /* not supported */ } };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const on = (k) => (store.get(k) ?? (k === 'still' ? (calm.matches ? '1' : '0') : '1')) === '1'; // settings: all help is on at the start

let view = null, client = null, solo = false, room = null, offset = 0, lostAt = 0, created = false;
let sent = 0; // step of the room in which the own choice is already made
let choice = '', resultAt = 0, sheet = '';
let held = null; // the points of this round for each seat that are still on their way. The plates do not count them yet.
let lesson = null; // closes the scenes that explain the game in the lobby
let again = false; // solo: the person wants the next match
const allowed = (k) => room?.rules?.[k] !== false; // the host can forbid the hints and the reactions
const wish = () => ({ mode: store.get('mode') === 'orama' ? 'orama' : 'santai', level: store.get('level') === 'lanjutan' ? 'lanjutan' : 'pemula' }); // the last choice on the home screen or as a host
const me = () => room?.players[room.you], playing = () => room?.status === 'playing';
const left = () => (room?.ends ? room.ends - (Date.now() + offset) : 0);
const myTurn = () => playing() && room.phase === 'turn' && room.turn === room.you && sent !== room.step;
const canThrow = () => myTurn() && view.M.hands[0].length % 3 === 2 && !view.expected;
const name = (text) => `<b class="fit" style="--n:${text.length}">${esc(text)}</b>`; // a long name gets smaller letters
const who = (i) => (i === room.you ? 'Kamu' : room.players[i].name);
const orama = () => room?.mode === 'orama';
const base = () => (room.you >= 0 ? room.you : room.next ?? 0); // the seat at the bottom of the screen
const WIND = ['Timur', 'Selatan', 'Barat', 'Utara'];
const isJoker = (t) => Boolean(room?.joker?.tiles.includes(t));
const tile = (t, cls = '') => tileHtml(t, `${isJoker(t) ? 'joker ' : ''}${cls}`);
// The words of ORAMA in the competitive mode
const word = (k, self = room.phase === 'turn') => ({ win: orama() ? (self ? 'Zi-Mo' : 'Hu') : 'Menang', chow: orama() ? 'Chi' : 'Chow', pong: 'Pong', kong: 'Kong', pass: 'Lewat' })[k];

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
  if (m.type === 'pong') { if (pinged) net(performance.now() - pinged); pinged = 0; return; }
  if (m.type === 'react') {
    if (!room) return;
    if (m.by !== room.you) reaction(m.by, reactText(m.id), m.to, m.n); else if (m.to !== undefined) setTimeout(() => room && botSays(m.to, 'thrown', m.by, m.n), 700); // the own text is already on the screen
    return;
  }
  if (m.type === 'connection') {
    pinged = 0;
    if (m.status === 'connected') { lostAt = 0; sent = 0; if (view) view.expected = null; ping(); } else if (room) net();
    if (m.status !== 'disconnected' || !client || solo || document.hidden) return;
    lostAt ||= Date.now();
    // RoomSocketClient stops after 5 tries. Continue for 30 s in total.
    if (client.reconnectAttempts >= 5) { if (Date.now() - lostAt > 30000) { leave(); return fail('Sambungan terputus. Gabung lagi pakai kode yang sama, kursimu masih ada.'); } client.reconnectAttempts = 4; }
    if (room) toast('Sambungan terputus. Menyambung lagi…', 4000);
    return;
  }
  if (m.type === 'error') {
    if (!room) { if (m.message.startsWith('Koneksi')) return; leave(); return fail(m.message); }
    if (m.message.startsWith('Koneksi')) return;
    toast(m.message); sent = 0; if (view.expected) { view.expected = null; if (playing()) view.rebuild(room); } return draw();
  }
  if (!m.room) return;
  if (m.room.game !== 'mahjong') { leave(); return fail(created ? 'Server online ini belum punya Mahjong Kampung. Main lawan bot tetap bisa tanpa server.' : 'Room Mahjong Kampung dengan kode itu tidak ada. Periksa kodenya.'); }
  offset = m.room.now - Date.now();
  apply(m.room);
}

function apply(r) {
  const old = room; room = r;
  if (!solo) tab.set(r.code);
  show('home', false); show('reactBtn', r.you >= 0 && r.status !== 'lobby' && allowed('react'));
  if (old?.step !== r.step) { choice = ''; if (old?.phase === 'result') closeResult(); }
  view.sync(r); if (r.status === 'playing' && $('rules').open) $('rules').close();
  if (r.status === 'lobby') {
    tray(false); hush();
    if (!solo) return lobby();
    if (!old || again) { again = false; client.send('start_game'); } // the final standings stay until the person taps
    return;
  }
  show('lobby', false); if (old?.status === 'lobby') lesson?.();
  if (r.status === 'over') return over(old);
  show('over', false); show('hud');
  if (r.phase === 'result' && !resultAt) {
    const live = old && old.phase !== 'result'; resultAt = performance.now() + (!live ? 0 : r.result.s !== null ? 5000 : r.result.gain.some(Boolean) ? 2700 : 1500); // first the show, then the sheet
    if (live) held = [...r.result.gain];
  }
  if (r.phase === 'turn' && old?.phase !== 'turn' && r.turn === r.you && r.me && !r.me.auto) { sound.sfx('turn'); buzz(12); }
  if (r.me?.can && r.phase === 'claim' && old?.step !== r.step) { sound.sfx('ask'); buzz([25, 40, 25]); }
  draw();
}

// ---------- What happens on the table ----------

const PAN = [0, 0.6, 0, -0.6];
function onView(k, e = {}) {
  if (!room) return;
  const s = e.s, bots = (f) => room.players.forEach((p, i) => p.bot && f(i));
  if (k === 'shown') return draw();
  if (['shuffle', 'build', 'deal'].includes(k)) return sound.sfx(k);
  if (k === 'flip') return sound.sfx('flip', e.i);
  if (k === 'landed') return call('');
  if (k === 'wait') { call('<b>Giliranmu!</b><span>Ketuk tembok buat ambil ubin</span>', 'turn'); return draw(); }
  if (k === 'draw') { sound.sfx('draw', 0, PAN[e.rel]); if (e.rel === 0) call(''); if (e.rel === 0 && room.you >= 0 && !room.me.auto && !on('take')) { call('<b>Giliranmu!</b>', 'turn'); callTimer = setTimeout(() => call(''), 900); } return; }
  if (k === 'discard') { if (e.rel) call(`${esc(who(s))} buang<b>${nameOf(e.t)}</b>`); else call(''); setTimeout(() => sound.sfx('discard', 0, PAN[e.rel]), 190); if (e.rel === 0) buzz(18); return; }
  if (k === 'flower') { sound.sfx('flower'); stick(s, nameOf(e.t), 'say pink', 1100); botSays(s, 'flower', undefined, e.n); return; }
  if (['chow', 'pong', 'kong'].includes(k)) {
    call(''); sound.sfx(k, 0, PAN[e.rel]); if (k === 'kong') view.hut.chicken.wake(1.8); banner(`${word(k).toUpperCase()}!`, e.from === undefined ? who(s) : s === room.you && k !== 'kong' ? 'Sekarang buang 1 ubin' : `${who(s)} ambil dari ${who(e.from).replace('Kamu', 'kamu')}`, k, 1300); buzz(30); botSays(s, 'take', undefined, e.n); if (e.from !== undefined) botSays(e.from, 'robbed', s, e.n);
    return;
  }
  if (k === 'joker') { sound.sfx('joker'); draw(); return banner('Joker!', e.tiles.length > 1 ? 'Semua bunga ini jadi joker' : `${nameOf(e.tiles[0])} jadi joker`, e.tiles.length > 1 ? 'joker many' : 'joker', 1050, e.tiles.map((t) => tile(t)).join('')); }
  if (k === 'empty') { sound.sfx('empty'); banner('Seri!', room.result?.gain.some(Boolean) ? 'Temboknya habis. Poin Kong tetap masuk.' : 'Temboknya habis. Nggak ada yang menang.', 'high', 1500); bots((i) => botSays(i, 'draw', undefined, e.n)); return; }
  if (k === 'win') {
    sound.sfx('kentongan'); buzz([60, 40, 60, 40, 160]); hush();
    banner(s === room.you ? 'KAMU MENANG!' : `${room.players[s].name} menang!`, how(room.result), 'win high', 5200); $('hud').classList.toggle('won', s === room.you);
    if (e.how === 'discard') botSays(e.from, 'gift', undefined, e.n);
    bots((i) => i !== e.from && botSays(i, i === s ? 'win' : 'lose', i === s ? undefined : s, e.n)); return;
  }
  if (k === 'points') return flyPoints(e);
}

const how = (r) => {
  const from = r.how !== 'draw' && who(r.from).replace('Kamu', 'kamu'), text = r.how === 'draw' ? { kong: 'Dari ubin ganti Kong', flower: 'Dari ubin ganti bunga' }[r.by] || 'Narik sendiri' : r.how === 'kong' ? `Merebut Kong ${from}` : `Pakai buangan ${from}`;
  return orama() ? `${word('win', r.how === 'draw')}! ${text}` : text;
};

// The points fly from the table to the plates of all players who get some.
function flyPoints(e) {
  if (!held) return;
  const a = view.project(e.at), rect = (i) => plate(i)?.getBoundingClientRect(), list = [...held.keys()].filter((i) => held[i]).sort((i, k) => (rect(i)?.x || 0) - (rect(k)?.x || 0)); if (Math.max(...held) >= 60) sound.sfx('big');
  list.forEach((i, k) => {
    const q = rect(i); if (!q?.width || on('still')) return land(i);
    const from = Math.max(70, Math.min(innerWidth - 70, a.x + (k - (list.length - 1) / 2) * 116)), x = q.x + q.width / 2, y = q.y + q.height / 2, up = `translate(${from}px, ${a.y - (room.result.s === null ? 0 : 46)}px) translate(-50%, -50%)`; // side by side, so two numbers never look like one
    const el = document.createElement('div'); el.className = `fly gain${room.result.s === null || i === room.result.s ? '' : ' small'}`; el.textContent = `+${held[i]}`; $('says').append(el);
    el.animate([{ transform: `translate(${a.x}px, ${a.y}px) translate(-50%, -50%) scale(0.2)`, opacity: 0 }, { transform: `${up} scale(1.35)`, opacity: 1, offset: 0.3, easing: 'ease-out' }, { transform: `${up} scale(1.2)`, opacity: 1, offset: 0.5, easing: 'cubic-bezier(0.6, 0, 0.8, 0.4)' }, { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(0.55)`, opacity: 1 }], { duration: 1050, delay: i === room.result.s ? 0 : 160, fill: 'backwards' }).onfinish = () => { el.remove(); land(i); };
  });
}
// The new points reach the plate: count up to the new number.
function land(i) {
  if (!held) return;
  const n = held[i], t0 = performance.now(), ms = on('still') ? 0 : Math.min(650, n * 60); let last = -1; sound.sfx('point');
  if (ms) plate(i)?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 380 });
  const step = () => {
    if (!held || !room) return;
    const u = ms ? Math.min(1, (performance.now() - t0) / ms) : 1, k = Math.floor(u * 9); held[i] = Math.round(n * (1 - u)); if (k !== last) sound.sfx('count', last = k);
    const el = plate(i)?.querySelector('strong'); if (el) el.textContent = points(i); if (u < 1) requestAnimationFrame(step);
  };
  step();
}

// ---------- Quick reactions ----------

let says = []; // { i, el, until }: text at the name of a player
const plate = (i) => (room?.status === 'over' ? document.querySelector(`#podium [data-i="${i}"]`) : room && i === base() ? $('mePlate') : document.querySelector(`#rivals [data-i="${i}"]`));
function placeOf(i) { const q = plate(i)?.getBoundingClientRect(), top = room.status === 'over' || i === base(); return q?.width ? { x: q.x + q.width / 2, y: top ? q.y : q.bottom, low: !top } : { x: innerWidth / 2, y: innerHeight * 0.4 }; }
const hush = () => { says = []; $('says').innerHTML = ''; };
function moveSays() {
  const now = performance.now(), title = innerWidth > innerHeight && room?.phase === 'result' && room.status === 'playing'; // the title of the win is below the plates there, so the texts cover the plates
  says = says.filter((s) => {
    if (now > s.until || !room) { s.el.remove(); return false; }
    const p = placeOf(s.i), half = s.el.firstChild.offsetWidth / 2 + 8, x = Math.max(half, Math.min(innerWidth - half, p.x));
    if (p.low && s.el.className.startsWith('say')) { [s.a, s.b] = [x - half, x + half]; s.row ??= [0, 1, 2].find((k) => !says.some((o) => o !== s && o.row === k && o.a < s.b && o.b > s.a)) || 0; } // texts side by side do not cover each other
    s.el.classList.toggle('low', !!p.low); s.el.style.setProperty('--dx', `${Math.max(16 - half, Math.min(half - 16, p.x - x))}px`); s.el.style.transform = `translate(${x.toFixed(1)}px, ${(p.y + (title && s.row !== undefined ? -48 : (s.row || 0) * 40)).toFixed(1)}px)`;
    return true;
  });
  if (says.length) requestAnimationFrame(moveSays);
}
function stick(i, text, cls, ms) {
  says = says.filter((s) => { if (s.i === i && s.el.className.startsWith(cls.split(' ')[0])) { s.el.remove(); return false; } return true; }); // one text for each player
  const el = document.createElement('div'); el.className = `${cls}${cls === 'say' && [...text].length < 5 ? ' emo' : ''}`; el.innerHTML = `<b>${esc(text)}</b>`;
  $('says').append(el); if (says.push({ i, el, until: performance.now() + ms }) === 1) moveSays();
}
// by: player. to: target of a throw. n: number from the room, so that bots answer in the same way for all players.
function reaction(by, text, to, n) {
  if (!text || !room?.players[by] || (!on('react') && by !== room.you)) return;
  if (to === undefined) { stick(by, text, 'say', 2600); sound.sfx('say'); return; }
  const a = placeOf(by), c = placeOf(to), land = () => {
    if (!room || room.status === 'lobby') return;
    const soft = text === '🌹'; stick(to, text, 'stuck', soft ? 2400 : 1700); sound.sfx(soft ? 'soft' : 'splat');
    if (!on('still')) plate(to)?.animate?.([{ transform: 'none' }, { transform: 'translateX(-5px) rotate(-3deg)' }, { transform: 'translateX(5px) rotate(3deg)' }, { transform: 'none' }], { duration: 260 });
    if (to === room.you) buzz(soft ? 15 : 45);
    if (text === '🐔') view.hut.chicken.wake(1.6);
    if (n !== undefined) botSays(to, 'thrown', by, n);
  };
  if (on('still')) return land();
  const el = document.createElement('div'); el.className = 'fly'; el.textContent = text; $('says').append(el);
  const up = Math.min(170, 60 + Math.hypot(c.x - a.x, c.y - a.y) * 0.35);
  el.animate(Array.from({ length: 13 }, (_, k) => { const u = k / 12; return { transform: `translate(${a.x + (c.x - a.x) * u}px, ${a.y + (c.y - a.y) * u - Math.sin(u * Math.PI) * up}px) translate(-50%, -50%) rotate(${u * 540}deg) scale(${1 + Math.sin(u * Math.PI) * 0.5})` }; }), { duration: 620, easing: 'linear' }).onfinish = () => { el.remove(); land(); };
}
const random = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function botSays(i, why, foe, n = 0) {
  const p = room.players[i], r = p?.bot && botReact(p.name, why, random(room.match * 7919 + room.round * 991 + i * 31 + why.length * 13 + n * 97), foe);
  if (r) setTimeout(() => { if (room?.players[i]?.name === p.name) reaction(i, r.text, r.to); }, 450 + i * 160);
}

function tray(open, item) {
  jokerCard(false);
  show('tray', open); $('reactBtn').setAttribute('aria-expanded', open); if (!open) return;
  const row = (cls, letter, list) => `<div class="${cls}">${list.map((t, i) => `<button type="button" data-id="${letter}${i}">${t}</button>`).join('')}</div>`;
  $('tray').innerHTML = item ? `<p>Lempar ${reactText(item)} ke siapa?</p><div class="to">${room.players.map((p, i) => (i === room.you ? '' : `<button type="button" data-id="${item}" data-to="${i}">${esc(p.name)}</button>`)).join('')}</div>`
    : `${row('em', 'e', EMOJI)}${row('tx', 's', SAY)}<p>Lempar ke pemain lain</p>${row('em', 't', THROW)}`;
}
$('reactBtn').onclick = () => { sound.sfx('tap'); tray($('tray').hidden); };
let sentAt = [];
$('tray').onclick = (e) => {
  const b = e.target.closest('button'); if (!b || !room) return;
  const { id, to } = b.dataset; if (id[0] === 't' && to === undefined) { sound.sfx('tap'); return tray(true, id); }
  tray(false); sentAt = sentAt.filter((t) => Date.now() - t < 6300); if (sentAt.length >= 4) return toast('Pelan-pelan, bos!', 1300); // the same limit as in the room
  sentAt.push(Date.now()); const data = { id, ...(to === undefined ? {} : { to: Number(to) }) }; if (client?.send('react', data)) reaction(room.you, reactText(id), data.to);
};

// ---------- Short texts ----------

// The text below the tile in the center of the table
let callTimer = 0;
function call(html, cls = '') {
  clearTimeout(callTimer); const el = $('call'); el.hidden = !html; if (!html) return;
  const q = view.stagePlace(); el.className = cls; el.innerHTML = html; el.style.top = `${q.y + (cls ? 0 : q.h / 2 + 8)}px`;
}
let bannerTimer = 0, toastTimer = 0;
function banner(title, text = '', cls = '', ms = 1500, tiles = '') {
  clearTimeout(bannerTimer); $('banner').innerHTML = `<div class="${cls}" style="--n:${title.length}"><b>${esc(title)}</b>${tiles && `<p>${tiles}</p>`}${text && `<span>${esc(text)}</span>`}</div>`;
  bannerTimer = setTimeout(() => { $('banner').firstElementChild?.classList.add('out'); bannerTimer = setTimeout(() => { $('banner').innerHTML = ''; }, 250); }, ms);
}
function toast(t, ms = 2600) { $('toast').textContent = t; show('toast'); clearTimeout(toastTimer); toastTimer = setTimeout(() => show('toast', false), ms); }

// ---------- HUD ----------

const points = (i) => room.players[i].points - (held?.[i] || 0);
const TAGS = new Map(BOTS.map((b) => [b.name, b.tag]));
// A picture and a text. The text is only visible when the plate has room for it.
function state(p, i) { const [icon, text] = p.bot ? ['', TAGS.get(p.name) || ''] : !p.on ? ['📵', 'bot gantiin'] : p.auto ? ['💤', 'bot gantiin'] : i === room.host && !solo ? ['♛', 'host'] : ['', '']; return `${icon && `<small>${icon}</small>`}${text && `<small>${text}</small>`}`; }
const seat = (i) => (i - room.first + 4) % 4; // 0 east (the first player of the round), 1 south, 2 west, 3 north
const wind = (i) => (orama() ? `<em class="wind${seat(i) ? '' : ' east'}" role="img" aria-label="Angin ${WIND[seat(i)]}">${WIND[seat(i)][0]}</em>` : '');
const score = (i) => `<span class="pts">${wind(i)}<strong>${points(i)}</strong><u>poin</u>${state(room.players[i], i)}</span>`;

// The latest tile that a player threw
const latest = (i) => { const e = room.log.findLast((x) => x.k === 'discard' && x.s === i); return e ? `<span class="latest" role="img" aria-label="terakhir buang ${nameOf(e.t)}">${tile(e.t)}</span>` : ''; };
function draw() {
  if (!playing()) return;
  const r = room, own = base(), low = innerWidth <= innerHeight;
  document.body.classList.toggle('watch', r.you < 0);
  $('rivals').innerHTML = [3, 2, 1].map((d) => { const i = (own + d) % 4, p = r.players[i]; return `<li data-i="${i}" class="${active(i) ? 'on' : ''}${p.on && !p.auto ? '' : ' off'}">${name(p.name)}${score(i)}${latest(i)}<i></i></li>`; }).join('');
  $('roundInfo').innerHTML = `<b>Ronde ${r.round}${r.games ? `/${r.games}` : ''}</b>${orama() ? `<span>Angin ${WIND[r.wind]}</span>` : ''}<span>Sisa ${r.wall.n}${orama() && low ? '' : ' ubin'}</span>`;
  $('meName').innerHTML = `${name(r.players[own].name)}${score(own)}`; $('mePlate').className = active(own) ? 'on' : '';
  const joker = r.joker && (r.phase !== 'deal' || view.M.mark) ? `<span>Joker</span>${r.joker.tiles.map((t) => tile(t)).join('')}` : ''; show('jokerBtn', Boolean(joker));
  if ($('jokerBtn').dataset.k !== joker) { $('jokerBtn').innerHTML = joker; $('jokerBtn').dataset.k = joker; $('jokerBtn').ariaLabel = joker && `Joker: ${r.joker.tiles.map(nameOf).join(', ')}`; }
  const more = myTurn() && r.ends > 0 && r.me.extra > 0 && !r.me.auto; show('moreBtn', more); document.body.classList.toggle('more', more);
  if (more) { $('moreBtn').innerHTML = `<b>+15</b><small>detik</small><i>${r.me.extra}</i>`; $('moreBtn').ariaLabel = `Tambah 15 detik, sisa ${r.me.extra} kali`; }
  show('skipBtn', r.phase === 'deal' && me()?.ready === false);
  acts(); help(); slots();
  if (r.phase === 'result' && resultAt === Infinity) result();
}
$('moreBtn').onclick = () => { client.send('more_time', { step: room.step }); sound.sfx('soft'); show('moreBtn', false); };
function jokerCard(open) {
  show('jokerCard', open); $('jokerBtn').setAttribute('aria-expanded', open); if (!open || !room?.joker) return;
  const { mark, tiles } = room.joker;
  $('jokerCard').innerHTML = `<div><span>${tileHtml(mark)}<small>Petunjuk</small></span><i>➜</i><span><span>${tiles.map((t) => tile(t)).join('')}</span><small>Joker</small></span></div><p><b>${tiles.length > 1 ? 'Semua bunga ini' : nameOf(tiles[0])}</b> bisa jadi ubin apa saja. Simpan, jangan dibuang! Joker nggak bisa dipakai buat Pong, Kong, atau Chi.</p>`;
}
$('jokerBtn').onclick = () => { sound.sfx('tap'); const open = $('jokerCard').hidden; tray(false); jokerCard(open); };
const active = (i) => (['turn', 'claim'].includes(room.phase) && room.turn === i) || (room.phase === 'claim' && i === room.you && Boolean(room.me?.can));

// The buttons for a discard, a kong, or a win. They show only what is possible.
function acts() {
  const r = room, can = r.me?.can, ask = r.phase === 'claim', done = sent === r.step ? choice : r.me?.answer, ready = ask || (!view.queue.length && !(view.dealing > view.clock));
  const list = [];
  if (can && ready && !done && (!can.t || ask)) {
    if (can.win) list.push(['win', []]);
    if (ask ? can.kong : can.kong.length) for (const t of ask ? [can.t] : can.kong) list.push(['kong', ask ? [] : [t]]);
    if (can.pong) list.push(['pong', []]);
    for (const pair of can.chow || []) list.push(['chow', pair]);
    if (ask) list.push(['pass', []]);
  }
  const wait = ask && done, html = list.map(([k, tiles]) => `<button type="button" class="act ${k}" data-k="${k}" data-v="${tiles.join()}" aria-label="${word(k)} ${tiles.map(nameOf).join(', ')}">${word(k)}${k === 'win' ? '!' : ''}${tiles.length ? `<span>${tiles.map((t) => tile(t)).join('')}</span>` : ''}</button>`).join('');
  show('acts', list.length > 0 || Boolean(wait)); $('acts').classList.toggle('done', Boolean(wait));
  $('actInfo').innerHTML = wait ? '' : ask && can ? `${can.pong || can.chow?.length || can.win ? `${esc(who(can.from))} ${r.players[can.from].melds.some((m) => m.added && m.t[0] === can.t) ? 'bikin Kong' : 'buang'} ${tile(can.t)} <b>${nameOf(can.t)}</b>` : ''}` : '';
  const text = wait ? `<div class="chosen">✓ ${word(done)}${done === 'pass' ? '' : '!'}</div>` : html;
  if ($('actRow').dataset.k !== text) { $('actRow').innerHTML = text; $('actRow').dataset.k = text; }
}
$('actRow').onclick = (e) => {
  const b = e.target.closest('.act'); if (!b || sent === room.step) return;
  const { k, v } = b.dataset, data = { step: room.step, ...(k === 'kong' && room.phase === 'turn' ? { tile: Number(v) } : k === 'chow' ? { tiles: v.split(',').map(Number) } : {}) };
  if (!client.send(k, data)) return toast('Belum tersambung. Tunggu sebentar.');
  sent = room.step; choice = k; sound.sfx('tap'); buzz(15); draw();
};

// ---------- Help for beginners ----------

let tipKey = '', tipped = null;
let waitKey = '', waiting = [];
function missing(r, tile) {
  const key = `${r.match} ${r.round} ${r.me.hand} ${tile} ${r.players[r.you].melds.length} ${r.players[r.you].flowers} ${r.me.passed}`;
  if (key !== waitKey) { waitKey = key; waiting = waitsFor(r, tile); }
  return waiting;
}
// Tiles with the same text stand together: their points, or in the relaxed mode how many of them nobody has seen.
function readyHint(r, list) {
  const leftOf = unseen(r), sets = new Map(); for (const w of list) { const k = !orama() ? '' : w.hu ? `<b>${w.hu}</b> poin` : `Zi-Mo <b>${w.self}</b>`; sets.set(k, [...(sets.get(k) || []), w.t]); }
  return `<b class="one">${list.every((w) => !w.hu && r.me.passed.includes(w.t)) ? 'Tadi dilewat, cuma bisa Zi-Mo' : 'Tinggal 1 ubin!'}</b><span class="wins" style="--n:${list.length}">${[...sets].map(([k, tiles]) => `<span><span>${tiles.map((t) => `${tile(t, leftOf[t] ? '' : 'out')}<i>${nameOf(t)}</i>`).join('')}</span><small>${k || `sisa <b>${tiles.reduce((n, t) => n + leftOf[t], 0)}</b>`}</small></span>`).join('')}</span>`;
}
function help() {
  const r = room, box = $('hint'), hand = r.me?.hand; let html = '', cls = '';
  view.tip = null;
  if (r.you < 0) html = '<span>👀 Kamu nonton dulu.<br>Ronde berikutnya kamu main</span>';
  else if (r.me.auto) { html = '<span>💤 Digantiin bot dulu.<br><b>Sentuh layar</b> buat main</span>'; cls = 'warn'; }
  else if (r.phase === 'turn' || r.phase === 'claim') {
    const full = hand.length % 3 === 2, held = view.picked && full ? view.picked.face : null, { win, low } = r.me.can || {};
    const key = `${r.match} ${r.round} ${hand} ${r.wall.n} ${r.players.map((p) => p.discards.length + p.melds.length * 50)}`;
    if (key !== tipKey) { tipKey = key; tipped = null; }
    const ready = on('wait') && allowed('wait') && (full ? held !== null && !isJoker(held) : true) ? missing(r, held) : [];
    // The step: there is always a text that says what to do now, or whom the table waits for.
    const how2 = 'Ketuk 2 kali, atau geser ke atas', step = (title, text = '') => `<span><b class="one">${title}</b>${text && `<br>${text}`}</span>`;
    if (ready.length) { html = readyHint(r, ready); cls = 'ready'; }
    else if (myTurn() && view.waiting) { html = step('Ambil 1 ubin', 'Ketuk tembok'); cls = 'do'; }
    else if (myTurn() && full && !view.queue.length) {
      cls = 'do';
      if (win) html = step('🎉 Ubinmu lengkap!', `Tekan ${word('win')}!`);
      else if (low !== undefined) { html = step(`Lengkap, baru ${low} poin`, `Minimal ${MIN[r.level]} buat menang. Buang 1 ubin`); cls = 'low'; }
      else if (on('tip') && allowed('tip')) {
        tipped ||= advise(r); view.tip = view.M.hands[0].findLast((s) => s.face === tipped.tile) || null;
        html = `${tile(tipped.tile)}${step('Buang 1 ubin', `Saran: ${nameOf(tipped.tile)}<em>, ${tipped.why}</em>`)}`;
      } else html = step('Buang 1 ubin', how2);
    } else if (r.phase === 'claim' && r.me.can && sent !== r.step) { html = step('Mau ambil ubin ini?'); cls = 'do'; }
    else if (r.phase === 'turn' && r.turn !== r.you) html = `<span>Giliran <b>${esc(r.players[r.turn].name)}</b></span>`;
  }
  if (box.dataset.k !== html) { box.innerHTML = html; box.dataset.k = html; if (cls === 'ready' && hintCls !== 'ready') { sound.sfx('ready'); view.hut.chicken.wake(1.6); } }
  if (cls !== 'ready' || html) hintCls = cls; box.className = cls;
}
let hintCls = '';
const without = (hand, t) => { const h = [...hand]; h.splice(h.indexOf(t), 1); return h; };

// ---------- The own hand: invisible buttons over the 3D tiles ----------

function slots() {
  const list = room.you < 0 || (view.M.show && view.M.show.rel === 0) ? [] : view.M.hands[0], n = list.length, box = $('hand');
  while (box.children.length > n) box.lastChild.remove();
  while (box.children.length < n) { const b = document.createElement('button'); b.type = 'button'; b.className = 'slot'; box.append(b); }
  list.forEach((s, i) => { const b = box.children[i], q = view.slot(i, n, Boolean(view.M.drawn)); b.style.cssText = `left:${q.x.toFixed(1)}px;top:${q.y.toFixed(1)}px;width:${q.w.toFixed(1)}px;height:${q.h.toFixed(1)}px`; b.dataset.t = s.face; b.ariaLabel = s.face < 0 ? 'Ubin' : `${nameOf(s.face)}${isJoker(s.face) ? ', joker' : ''}${s === view.picked ? ', terangkat' : ''}`; });
  cover = $('hint').getBoundingClientRect();
}
let cover = { width: 0 }; // the place of the hint, which must not lie half on a sign of the wall
function pick(s) { view.picked = s; view.placeHand(0.14); sound.sfx(s ? 'lift' : 'drop'); help(); slots(); }
function throwIt(s) {
  if (!canThrow() || !view.M.hands[0].includes(s)) return false;
  if (isJoker(s.face)) { toast('Joker jangan dibuang, simpan!', 1800); sound.sfx('drop'); return false; }
  if (!client.send('discard', { tile: s.face, step: room.step })) { toast('Belum tersambung. Tunggu sebentar.'); return false; }
  sent = room.step; choice = 'discard'; store.set('threw', '1'); view.hold = null; view.discardNow(s); draw(); return true;
}
let drag = null;
const tileAt = (e) => { const b = e.target.closest('.slot'); return b ? view.M.hands[0][[...$('hand').children].indexOf(b)] : null; };
$('hand').addEventListener('pointerdown', (e) => {
  const s = tileAt(e); if (!s || drag) return; tray(false);
  drag = { s, id: e.pointerId, x: e.clientX, y: e.clientY }; try { $('hand').setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
});
$('hand').addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.hypot(dx, dy) < 9) return;
  drag.on = true; const list = view.M.hands[0]; if (!list.includes(drag.s)) { drag = null; view.hold = null; return; }
  { // over the hand, the tile moves to another place. Above the hand, it is thrown.
    const n = list.length, k = list.findIndex((_, i) => { const q = view.slot(i, n, Boolean(view.M.drawn)); return e.clientX >= q.x - 2 && e.clientX < q.x + q.w + 2 && e.clientY >= q.y - 4 && e.clientY < q.y + q.h + 4; }), from = list.indexOf(drag.s);
    if (k >= 0 && k !== from) { list.splice(from, 1); list.splice(k, 0, drag.s); if (drag.s === view.M.drawn || list.at(-1) !== view.M.drawn) view.M.drawn = null; const a = view.slot(from, n, false), b = view.slot(k, n, false); drag.x += b.x - a.x; drag.y += b.y - a.y; }
  }
  view.hold = { s: drag.s, dx: e.clientX - drag.x, dy: Math.min(90, e.clientY - drag.y) }; view.placeHand(0.12);
});
const drop = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const { s, on: moved } = drag; drag = null; view.hold = null; if (!view.M.hands[0].includes(s)) return;
  if (moved) { if (e.type === 'pointerup' && e.clientY < view.rows.top - 4) { if (throwIt(s)) return; if (playing() && room.turn !== room.you) toast('Belum giliranmu', 1200); } view.placeHand(0.16); return slots(); }
  if (e.type === 'pointerup') tap(s);
};
$('hand').addEventListener('pointerup', drop); $('hand').addEventListener('pointercancel', drop);
$('hand').addEventListener('click', (e) => { if (e.detail === 0) { const s = tileAt(e); if (s) tap(s); } }); // keyboard and screen readers
const takeTile = () => { if (!view.take()) return false; buzz(12); call(''); return true; };
document.addEventListener('keydown', (e) => { if (e.key === ' ' && takeTile()) e.preventDefault(); });
$('sortBtn').onclick = () => { sound.sfx('tap'); view.sortHand(); view.placeHand(0.25); slots(); };
function tap(s) { if (s === view.picked) { if (!throwIt(s)) pick(null); } else pick(s); }

function skipDeal() { if (room?.phase !== 'deal') return false; client.send('next', { step: room.step }); view.skip(); show('skipBtn', false); return true; }
$('skipBtn').onclick = () => { sound.sfx('tap'); skipDeal(); };
$('view').addEventListener('pointerdown', () => { tray(false); if (!playing()) return; if (room.phase === 'result' && resultAt !== Infinity && resultAt - performance.now() < 4700) { resultAt = 1; return; } if (!skipDeal() && !takeTile() && view.picked) pick(null); });

// ---------- Every frame: time and labels ----------

let lastTick = 0, span = {}; // span: the full length of the time bar in this step
function frame() {
  if (!playing()) return;
  const r = room, ms = left(); if (span.step !== r.step) span = { step: r.step, ms: r.limit[r.phase === 'claim' ? 1 : 0] }; if (ms > span.ms + 3000) span.ms = ms; // more time makes the bar longer
  const bar = Math.ceil(span.ms / 1000), k = r.ends ? Math.max(0, Math.min(1, ms / span.ms)) : 1, mine = r.me?.can && r.phase === 'claim' ? sent !== r.step : myTurn(), p = r.players[r.turn], person = r.phase === 'turn' && !p.bot && p.on && !p.auto && r.ends > 0;
  const chip = person && r.turn !== r.you && document.querySelector(`#rivals [data-i="${r.turn}"]`); if (chip) chip.style.setProperty('--k', k.toFixed(3));
  const sec = Math.ceil(ms / 1000), timed = mine && r.ends > 0 && r.you >= 0 && !r.me.auto;
  $('acts').style.setProperty('--k', r.phase === 'claim' && r.ends ? k.toFixed(3) : 0);
  $('mine').style.setProperty('--k', timed && r.phase === 'turn' ? k.toFixed(3) : 0); $('mine').classList.toggle('low', timed && sec <= 4);
  const note = r.you < 0 || r.me.auto ? '' : myTurn() && (canThrow() || view.waiting) ? `Giliranmu${timed ? ` <b>${Math.min(bar, Math.max(0, sec))}</b>` : ''}` : r.phase === 'claim' && r.me.can && sent !== r.step ? `Ambil?${r.ends ? ` <b>${Math.min(bar, Math.max(0, sec))}</b>` : ''}` : '';
  if ($('turnNote').dataset.k !== note) { $('turnNote').innerHTML = note; $('turnNote').dataset.k = note; }
  if (sec !== lastTick) { if (timed && sec <= 4 && sec > 0) sound.sfx('tick'); if (person && sec === 4 && r.turn !== r.you) { const bots = r.players.map((_, i) => i).filter((i) => r.players[i].bot); if (bots.length) botSays(bots[r.step % bots.length], 'wait', undefined, r.step); } lastTick = sec; }
  if (view.waiting !== $('endFront').classList.contains('go')) $('endFront').textContent = $('endFront').classList.toggle('go') ? 'Ambil' : 'Depan'; show('sortBtn', !view.sorted && !view.queue.length && r.phase !== 'result' && r.you >= 0);
  $('call').classList.toggle('take', view.asked());
  // The two ends of the wall
  const ends = r.phase !== 'result' && view.ends(); for (const [i, id] of ['endFront', 'endBack'].entries()) { const e = $(id), q = ends && ends[i], half = 28; e.style.opacity = q && !(cover.width && q.y > cover.y - 6 && q.x > cover.x - half && q.x < cover.right + half) ? 1 : 0; if (q) e.style.transform = `translate(${Math.max(half, Math.min(innerWidth - half, q.x)).toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -100%)`; }
  // The mark of the discard tip
  const tip = view.tip && canThrow() ? view.M.hands[0].indexOf(view.tip) : -1; show('tipMark', tip >= 0); if (tip >= 0) { const q = view.slot(tip, view.M.hands[0].length, Boolean(view.M.drawn)); $('tipMark').style.transform = `translate(${(q.x + q.w - 13).toFixed(1)}px, ${(q.y - 9 - (view.tip === view.picked ? q.h * 0.2 : 0)).toFixed(1)}px)`; }
  if (r.phase === 'result') { if (performance.now() >= resultAt && resultAt !== Infinity) { resultAt = Infinity; result(); } if (resultAt === Infinity) nextLabel(); }
}

// ---------- End of a round ----------

function closeResult() { resultAt = 0; sheet = ''; held = null; clearTimeout(steps); show('result', false); $('hud').classList.remove('ended', 'won'); if (view) view.endShow(); $('banner').innerHTML = ''; }
// The four players: what they get in this round, and their points now.
const gains = (r, x) => `<ul class="gains step" data-s="point">${[...r.players.keys()].sort((a, b) => byRank(r.players[a], r.players[b])).map((i) => { const p = r.players[i]; return `<li class="${i === x.s ? 'win' : ''}${i === r.you ? ' me' : ''}">${name(who(i))}<strong>${x.gain[i] ? `+${x.gain[i]}` : '–'}</strong><span>Total ${p.points}</span>${x.kongs?.[i] ? `<small>Kong +${x.kongs[i]}</small>` : ''}</li>`; }).join('')}</ul>`;
// The tiles of one player: open sets, then the hand (the winner: in its groups, with the last tile marked), then the flowers.
function hand(r, x, i) {
  const p = r.players[i], win = i === x.s, own = win && x.groups ? x.groups : [[...x.hands[i]].sort((a, b) => a - b)], last = win ? own.findLast((g) => g.includes(x.t)) : null; let star = win;
  const parts = [...p.melds.map((m) => ['open', m.t.map((t) => tile(t))]), ...own.map((g) => ['', g.map((t) => { const hot = star && g === last && t === x.t; if (hot) star = false; return tile(t, hot ? 'hot' : ''); })]), ...(p.flowers.length ? [['fl', p.flowers.map((t) => tile(t))]] : [])];
  return `<div class="tiles" style="--n:${parts.reduce((a, q) => a + q[1].length, 0) + parts.length * 0.35}">${parts.map(([c, t]) => `<span class="${c}">${t.join('')}</span>`).join('')}</div>`;
}
function result() {
  const r = room, x = r.result; if (!x) return;
  const key = `${r.match} ${r.round}`; if (sheet === key) return nextLabel();
  sheet = key; held = null; draw(); show('result'); $('hud').classList.add('ended'); $('banner').innerHTML = '';
  $('resultTitle').textContent = x.s === null ? 'Seri!' : x.s === r.you ? 'Kamu menang! 🎉' : `${r.players[x.s].name} menang!`;
  $('resultHow').innerHTML = x.s === null ? 'Temboknya habis, nggak ada yang menang.' : `${esc(how(x))} · ${tile(x.t)} <b>${nameOf(x.t)}</b>`;
  const body = $('resultBody'), { score } = x, others = [...r.players.keys()].filter((i) => i !== x.s).sort((a, b) => (a - base() + 4) % 4 - (b - base() + 4) % 4), hands = others.map((i) => `<div class="line">${name(who(i))}${hand(r, x, i)}</div>`).join('');
  body.className = score ? 'scored' : '';
  body.innerHTML = `${x.s === null ? '' : `<div class="line win">${hand(r, x, x.s)}</div>`}${score ? `<div class="score"><ol>${score.rows.map(({ no, n, points }, i) => `<li class="step" data-s="row" data-v="${i}"><span>${ROWS[no][0]}${n > 1 ? ` <em>× ${n}</em>` : ''}</span><b>${points}</b></li>`).join('')}</ol>
    <div class="total"><span class="step" data-s="row" data-v="${score.rows.length}"><b>${score.points}</b> poin</span><span class="step" data-s="row" data-v="${score.rows.length + 2}"><b>× ${score.times}</b> ${word('win', x.how === 'draw')}</span><strong class="step" data-s="${score.points >= 10 ? 'big' : x.s === r.you ? 'point' : 'lose'}">${score.points * score.times}</strong></div></div>` : ''}${gains(r, x)}${score ? '' : hands}`;
  body.scrollTop = 0; $('endBtn').hidden = r.host !== r.you || orama(); $('resultRows').hidden = !orama(); nextLabel();
  if (!score && x.s !== null) sound.sfx(x.s === r.you ? 'point' : 'lose');
  // The rows of the score appear one after the other. A tap shows all at once.
  const list = score && !on('still') ? [...body.querySelectorAll('.step')] : []; for (const e of list) e.classList.add('wait');
  const next = () => {
    const e = list.shift(); if (!e) return;
    e.classList.remove('wait'); sound.sfx(e.dataset.s, Number(e.dataset.v || 0)); if (e.tagName === 'LI') e.parentNode.scrollTop = e.offsetTop + e.offsetHeight - e.parentNode.clientHeight; if (e.tagName === 'STRONG') buzz(40); if (!list.length) body.scrollTop = body.scrollHeight; // the points of all players
    steps = setTimeout(next, list[0]?.tagName === 'LI' ? 300 : 480);
  };
  steps = setTimeout(next, 450); body.onclick = () => { clearTimeout(steps); for (const e of list.splice(0)) e.classList.remove('wait'); };
}
let steps = 0; // timer of the score rows
function nextLabel() {
  const r = room, p = me(), s = Math.min(15, Math.max(0, Math.ceil(left() / 1000))), wait = r.players.filter((q) => !q.bot && q.on && !q.ready).length, last = r.games && r.round >= r.games;
  $('nextBtn').disabled = !p || p.ready; const text = !p ? `${last ? 'Klasemen' : 'Ronde baru'} ${s}` : p.ready ? `Menunggu ${wait} orang… ${s}` : `${last ? 'Lihat klasemen' : 'Lanjut'} · ${s}`; if ($('nextBtn').textContent !== text) $('nextBtn').textContent = text;
}
$('nextBtn').onclick = () => { client.send('next', { step: room.step }); $('nextBtn').disabled = true; sound.sfx('tap'); };
const endMatch = () => { if (client?.send('end_match')) sound.sfx('tap'); $('settings').close(); };
$('endBtn').onclick = $('endBtn2').onclick = endMatch;

function over(old) {
  const r = room, order = r.players.map((p, i) => ({ p, i })).sort((a, b) => byRank(a.p, b.p)), host = r.host === r.you, rank = (o) => order.filter((q) => byRank(q.p, o.p) < 0).length + 1, top = order.filter((o) => rank(o) === 1);
  closeResult(); show('hud', false); tray(false); show('over'); view.go('home', 1.4);
  const title = !order[0].p.points ? 'Belum ada juara' : top.length > 1 ? 'Juara bersama!' : top[0].i === r.you ? 'Kamu juara!' : `${top[0].p.name} juara!`;
  $('overTitle').textContent = title; $('overTitle').style.setProperty('--n', title.length); $('overNote').textContent = `Klasemen akhir · ${r.round} ronde`;
  $('podium').innerHTML = order.map((o, k) => `<li data-i="${o.i}" class="p${k + 1} r${rank(o)}${o.i === r.you ? ' me' : ''}"><div class="name">${name(who(o.i))}</div><div class="block"><i>${rank(o)}</i><strong>${o.p.points}</strong><span>poin</span>${orama() ? `<small>${o.p.wins}× menang</small>` : ''}</div></li>`).join('');
  $('overBtn').disabled = !host; $('overBtn').textContent = solo ? 'Main Lagi' : host ? 'Kembali ke Lobby' : 'Menunggu host…';
  if (old?.status === 'over') return;
  sound.sfx('kentongan'); view.hut.chicken.wake(4); if (order[0].p.points) setTimeout(() => room?.status === 'over' && sound.sfx('big'), on('still') ? 0 : 1150); // the winner stands on the podium
  $('confetti').innerHTML = on('still') ? '' : Array.from({ length: 36 }, (_, k) => `<i style="--x:${(k * 37) % 100}%;--d:${((k * 53) % 40) / 10}s;--t:${3.2 + (k % 5) * 0.4}s;--c:${['#ffd067', '#c4302b', '#fff3dc', '#2aa56c'][k % 4]}"></i>`).join('');
}
$('overBtn').onclick = () => { sound.sfx('tap'); again = solo && room.status === 'over'; client.send(room.status === 'over' ? 'back_to_lobby' : 'start_game'); };

// ---------- Home and lobby ----------

function fail(t) { $('homeError').textContent = t; show('homeError', !!t); show('home'); show('lobby', false); busy(false); }
// The two mode cards and the switch for the level. The home screen and the lobby use the same.
const LEVELS = [['pemula', 'Pemula', 'tanpa minimum'], ['lanjutan', 'Lanjutan', 'minimal 5 poin']];
for (const el of document.querySelectorAll('.modes')) {
  const card = (k, name, text, art) => `<button type="button" class="mode ${k}" data-mode="${k}"><span class="art" aria-hidden="true">${art}</span><b>${name}</b><small>${text}</small></button>`;
  el.innerHTML = `<div class="cards" role="group" aria-label="Mode">${card('santai', 'Santai', 'Susunan lengkap apa pun menang. 1 poin tiap ronde.', [19, 18, 20].map((t) => tileHtml(t)).join(''))}${card('orama', 'Kompetitif', 'Ada joker, hitung poin, 8 ronde.', `${tileHtml(32)}${tileHtml(31, 'joker')}${tileHtml(33)}`)}</div>
    <p class="easy">Main sepuasnya, berhenti kapan saja.</p><div class="level" role="group" aria-label="Level Kompetitif">${LEVELS.map(([k, name, text]) => `<button type="button" data-level="${k}">${name}<small>${text}</small></button>`).join('')}</div>`;
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; sound.unlock(); sound.sfx('tap');
    const now = el.id === 'homeMode' ? wish() : room, v = { mode: b.dataset.mode || now.mode, level: b.dataset.level || now.level };
    store.set('mode', v.mode); store.set('level', v.level); if (el.id === 'homeMode') modes(el, v); else client.send('set_mode', v);
  };
}
function modes(el, v, mine = true) {
  el.dataset.mode = v.mode;
  for (const b of el.querySelectorAll('button')) { b.setAttribute('aria-pressed', b.dataset.mode ? b.dataset.mode === v.mode : b.dataset.level === v.level); b.disabled = !mine; }
}
const busy = (b) => { for (const e of [$('soloBtn'), $('createBtn'), $('joinForm').querySelector('button')]) e.disabled = b; };

function lobby() {
  const r = room, host = r.host === r.you; busy(false); view.go('home');
  for (const id of ['hud', 'over', 'result']) show(id, false); show('lobby');
  if (created && host) { created = false; const w = wish(); if (w.mode !== r.mode || w.level !== r.level) client.send('set_mode', w); } // a new room gets the choice from the home screen
  modes($('lobbyMode'), r, host); rules(); if (r.mode === 'orama' && r.you >= 0 && on('joker') && !lesson) learn({ orama: true });
  $('shareBtn').innerHTML = `${esc(r.code)}<small>Ketuk untuk bagikan</small>`;
  $('seats').innerHTML = [0, 1, 2, 3].map((i) => { const p = r.players[i]; return p ? `<div class="seat${i === r.you ? ' me' : ''}"><i>${i === r.host ? '♛' : '🙂'}</i>${name(p.name)}<small>${i === r.host ? 'Host' : 'Siap'}</small></div>` : '<div class="seat empty"><i>🤖</i><b>Bot</b><small>Kursi kosong</small></div>'; }).join('');
  $('lobbyNote').textContent = !host ? 'Host yang pilih mode dan mulai.' : r.players.length < 4 ? 'Kursi kosong diisi bot. Teman bisa menyusul di ronde berikutnya.' : 'Meja penuh. Gas!';
  $('startBtn').disabled = !host; $('startBtn').textContent = host ? 'Mulai' : 'Menunggu host…';
}

// The table rules: the host sets them, all others can read them.
const seconds = (v) => (v ? `${v} detik` : 'Tanpa batas');
const RULE_TEXT = { turn: seconds, claim: seconds, rounds: (v) => (v ? `${v} ronde` : 'Sampai host akhiri') };
function rules() {
  const r = room, v = r.rules; show('rulesBtn', !!v); if (!v) return; // an old server has no table rules
  const host = r.host === r.you, standard = LIMITS[r.mode === 'orama' ? r.level : 'santai'];
  for (const e of document.querySelectorAll('#rules select')) {
    const k = e.dataset.rule; e.innerHTML = RULES[k].map((o) => `<option value="${o}">${o === null ? `Standar (${seconds(standard[k === 'turn' ? 0 : 1] / 1000)})` : RULE_TEXT[k](o)}</option>`).join('');
    e.value = String(v[k]); e.disabled = !host;
  }
  for (const b of document.querySelectorAll('#rules button[data-rule]')) { const yes = v[b.dataset.rule]; b.setAttribute('aria-checked', yes); b.querySelector('b').textContent = yes ? 'Boleh' : 'Nggak'; b.disabled = !host; }
  show('ruleRounds', r.mode !== 'orama'); show('rulesNote', !host);
  const off = [['tip', 'saran'], ['wait', 'kabar 1 ubin'], ['react', 'reaksi']].filter(([k]) => !v[k]).map(([, t]) => t);
  $('rulesSum').textContent = `${r.limit[0] ? `Giliran ${seconds(r.limit[0] / 1000)}` : 'Giliran tanpa batas'}${r.games ? ` · ${r.games} ronde` : ''}${off.length ? ` · tanpa ${off.join(', ')}` : ''}`;
}
const setRule = (key, value) => { sound.sfx('tap'); client.send('set_rule', { key, value }); };
for (const e of document.querySelectorAll('#rules select')) e.onchange = () => setRule(e.dataset.rule, JSON.parse(e.value));
for (const b of document.querySelectorAll('#rules button[data-rule]')) b.onclick = () => setRule(b.dataset.rule, !room.rules[b.dataset.rule]);
$('rulesBtn').onclick = () => { sound.sfx('tap'); $('rules').showModal(); }; $('closeRules').onclick = () => $('rules').close();
$('startBtn').onclick = () => { sound.sfx('tap'); client.send('start_game'); };
$('shareBtn').onclick = async () => {
  const url = `${location.origin}/games/mahjong/?room=${room.code}`;
  try { if (navigator.share) await navigator.share({ title: 'Mahjong Kampung', text: `Ayo main Mahjong Kampung. Kode room: ${room.code}`, url }); else { await navigator.clipboard.writeText(url); toast('Tautan room disalin'); } } catch { toast(`Kode room: ${room.code}`); }
};
const playerName = () => { const n = $('nameInput').value.trim().slice(0, 14) || 'Pemain'; setSavedNickname(n); return n; };

// The solo room runs in a Web Worker and has the same interface as RoomSocketClient.
class SoloClient {
  constructor({ playerName: name, onEvent: f }) { this.name = name; this.f = f; }
  connect() { this.w = new Worker(new URL('./solo-worker.js', import.meta.url), { type: 'module' }); this.w.onmessage = (e) => this.f(e.data); this.w.onerror = () => this.f({ type: 'error', message: 'Mode solo gagal dimulai. Muat ulang halaman ini.' }); this.send('init', { name: this.name, ...wish() }); }
  send(type, data = {}) { this.w?.postMessage({ type, ...data }); return Boolean(this.w); }
  close() { this.w?.terminate(); this.w = null; }
}

function begin(online, code) {
  client?.close(); // only one client can be open
  solo = !online; room = null; sent = 0; lostAt = 0; show('homeError', false); busy(true);
  const o = { workerBaseUrl: getWorkerBaseUrl(), roomCode: code, playerId: getOrCreatePlayerId(), playerName: playerName(), onEvent: (m) => { if (client === c) onEvent(m); } }, c = online ? new RoomSocketClient(o) : new SoloClient(o);
  client = c; for (const e of document.querySelectorAll('.net')) e.hidden = true; c.connect();
  if (online) setTimeout(() => { if (client === c && !room) { leave(); fail('Room tidak bisa dibuka. Mungkin kodenya salah, atau semua kursi sudah ada orangnya.'); } }, 9000);
}
// Show the scenes, and remember which ones the person knows. f: what comes after them.
function learn(want, f = () => {}) { const back = (b) => { $('home').inert = $('lobby').inert = b; }; back(true); lesson = tutorial(() => { lesson = null; back(false); if (want.base) store.set('tutorial', '0'); if (want.orama) store.set('joker', '0'); f(); }, sound, on('still'), want); }
const first = (f, join) => () => { sound.unlock(); sound.sfx('tap'); sound.night(); const want = { base: on('tutorial'), orama: !join && wish().mode === 'orama' && on('joker') }; if (want.base || want.orama) learn(want, f); else f(); };
$('soloBtn').onclick = first(() => begin(false));
$('createBtn').onclick = first(async () => {
  busy(true);
  try { const { roomCode } = await createOnlineRoom(getWorkerBaseUrl(), 'mahjong'); created = true; begin(true, roomCode); } catch { fail('Server room tidak bisa dihubungi. Main lawan bot tetap bisa.'); }
});
$('joinForm').onsubmit = (e) => { e.preventDefault(); const c = $('codeInput').value.trim().toUpperCase(); if (!/^[A-Z0-9]{4,10}$/.test(c)) return fail('Kode room berisi 4 sampai 10 huruf atau angka.'); first(() => { created = false; begin(true, c); }, true)(); };

function leave() {
  if (client && !solo) client.send('leave');
  client?.close(); client = null; room = null; sent = 0; drag = null; tab.set('');
  closeResult(); view.clear(); view.go('home');
  for (const id of ['lobby', 'hud', 'over']) show(id, false);
  hush(); show('reactBtn', false); tray(false); $('settings').close(); $('rules').close(); lesson?.(); document.body.classList.remove('more'); modes($('homeMode'), wish()); show('home'); busy(false); history.replaceState(null, '', location.pathname);
}
for (const id of ['lobbyBack', 'overLeave', 'leaveBtn']) $(id).onclick = leave;

// ---------- Settings and page life ----------

const EFFECT = {
  sound: () => sound.mute(!sound.muted()), music: () => sound.setMusic(on('music')), still: () => { view.still = on('still'); document.body.classList.toggle('still', on('still')); },
  corner: () => view.corner(on('corner')).catch(() => toast('Gambar ubin gagal dimuat.')), take: () => { view.manual = on('take'); }, tip: draw, wait: draw, react: () => { if (!on('react')) hush(); }, tutorial: () => store.set('joker', on('tutorial') ? '1' : '0')
};
const value = (k) => (k === 'sound' ? !sound.muted() : on(k));
const labels = () => { for (const b of document.querySelectorAll('[data-set]')) { const k = b.dataset.set, no = ['tip', 'wait', 'react'].includes(k) && !allowed(k), v = !no && value(k); b.disabled = no; b.setAttribute('aria-checked', v); b.querySelector('b').textContent = no ? 'Dilarang host' : v ? 'Nyala' : 'Mati'; } };
for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => { const k = b.dataset.set; sound.unlock(); if (k !== 'sound') store.set(k, on(k) ? '0' : '1'); EFFECT[k](); labels(); sound.sfx('tap'); };
const openSettings = () => { labels(); $('quality').value = store.get('quality') || 'auto'; show('leaveBtn', !!client); show('endBtn2', playing() && room.host === room.you); $('settings').showModal(); };
$('menuBtn').onclick = $('homeSettings').onclick = openSettings; $('closeSettings').onclick = () => $('settings').close();
$('quality').onchange = (e) => { const q = e.target.value; store.set('quality', q); if (q === 'auto') view.probe(); else view.setQuality(q); };
$('helpBtn').onclick = $('homeHelp').onclick = () => { $('settings').close(); sound.unlock(); sound.sfx('tap'); learn({ base: true, orama: (room || wish()).mode === 'orama' }); };
$('rowsBtn').onclick = $('homeRows').onclick = $('resultRows').onclick = () => { $('settings').close(); sound.unlock(); sound.sfx('tap'); showPoints(); };
$('closeRows').onclick = () => $('rows').close(); $('rows').onclick = (e) => { if (e.target === $('rows')) $('rows').close(); }; // a tap beside it closes it

document.addEventListener('visibilitychange', () => {
  pinged = 0; ping(); sound.pause(document.hidden);
  if (!client) return;
  if (solo) return void client.send(document.hidden ? 'pause' : 'resume');
  if (!document.hidden && client.ws?.readyState !== 1 && client.ws?.readyState !== 0) { clearTimeout(client.reconnectTimer); client.reconnectAttempts = 0; client.connect(); }
  if (!document.hidden) lockScreen();
});
const lockScreen = () => navigator.wakeLock?.request('screen').catch(() => {});
addEventListener('pointerdown', () => { sound.unlock(); if (client) sound.night(); if (playing()) { lockScreen(); if (room.me?.auto && room.phase !== 'result') client.send('here'); } }, { capture: true });
const resize = () => { view?.resize(); if (playing()) draw(); }; addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize);
for (const t of ['touchmove', 'gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, (e) => { if (t[0] === 'g' || !e.target.closest('.screen, .sheet, dialog')) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });

$('nameInput').value = getSavedNickname(); modes($('homeMode'), wish());
let problem = 'HP atau browser ini belum bisa menampilkan gambar 3D (WebGL).';
try {
  view = new View($('view'), { onEvent: onView, onFrame: frame });
  EFFECT.still(); view.manual = on('take'); sound.setMusic(on('music'));
  const q = store.get('quality') || 'auto'; if (q === 'auto') view.probe(); else view.setQuality(q);
  problem = 'Gambar ubin gagal dimuat. Periksa koneksimu, lalu muat ulang halaman ini.'; await view.corner(on('corner'));
  const invite = new URLSearchParams(location.search).get('room'), back = tab.get();
  if (invite) { $('codeInput').value = invite.toUpperCase().slice(0, 10); $('soloBtn').classList.add('alt'); }
  if (back && (!invite || invite.toUpperCase() === back)) begin(true, back); // the page was reloaded in the middle of a match
} catch (e) { console.error(e); busy(true); fail(problem); busy(true); }

// Read-only state for browser tests.
window.mahjongDebug = () => ({ room, view, calls: view?.renderer.info.render.calls, shadows: view?.shadows, busy: Boolean(view?.queue.length || view?.dealing > view?.clock) });
