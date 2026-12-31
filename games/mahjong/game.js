// Mahjong Kampung client: screens, controls, help, and the match flow. The room logic runs in a Worker (online or local).
import { RoomSocketClient, createOnlineRoom } from '/shared/network.js';
import { getOrCreatePlayerId, getSavedNickname, getWorkerBaseUrl, setSavedNickname } from '/shared/config.js';
import { nameOf, waits } from './engine.js';
import { BOTS, advise, unseen } from './bots.js';
import { EMOJI, SAY, THROW, botReact, reactText } from './emotes.js';
import { tileHtml } from './faces.js';
import { View } from './view.js';
import * as sound from './audio.js';
import { tutorial } from './tutorial.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(`mahjong_${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`mahjong_${k}`, v); } catch { /* private mode */ } } };
const tab = { get: () => { try { return sessionStorage.getItem('mahjong_room'); } catch { return null; } }, set: (v) => { try { if (v) sessionStorage.setItem('mahjong_room', v); else sessionStorage.removeItem('mahjong_room'); } catch { /* private mode */ } } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (id, on = true) => { $(id).hidden = !on; };
const buzz = (p) => { try { if (!sound.muted() && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p); } catch { /* not supported */ } };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const on = (k) => (store.get(k) ?? (k === 'still' ? (calm.matches ? '1' : '0') : '1')) === '1'; // settings: all help is on at the start
const TURN = 12, CLAIM = 5;

let view = null, client = null, solo = false, room = null, offset = 0, lostAt = 0, created = false;
let sent = 0; // step of the room in which the own choice is already made
let choice = '', resultAt = 0, sheet = '', early = -1; // early: seat whose egg is still on its way, so its score does not count it yet
const me = () => room?.players[room.you], playing = () => room?.status === 'playing';
const left = () => (room?.ends ? room.ends - (Date.now() + offset) : 0);
const myTurn = () => playing() && room.phase === 'turn' && room.turn === room.you && sent !== room.step;
const canThrow = () => myTurn() && view.M.hands[0].length % 3 === 2 && !view.expected;
const who = (i) => (i === room.you ? 'Kamu' : room.players[i].name);
const eggs = (n, most = 6) => (n ? (n <= most ? '🥚'.repeat(n) : `🥚 × ${n}`) : '<em>belum ada telur</em>');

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
  show('home', false); show('reactBtn', r.you >= 0 && r.status !== 'lobby');
  if (old?.step !== r.step) { choice = ''; if (old?.phase === 'result') closeResult(); }
  view.sync(r);
  if (r.status === 'lobby') { tray(false); hush(); if (solo) return void client.send('start_game'); return lobby(); }
  show('lobby', false);
  if (r.status === 'over') return over(old);
  show('over', false); show('hud');
  if (r.phase === 'result' && !resultAt) {
    const live = old && old.phase !== 'result'; resultAt = performance.now() + (!live ? 0 : r.result.s === null ? 1300 : 5600); // first the show, then the sheet
    if (live && r.result.s !== null) early = r.result.s;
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
  if (k === 'draw') return sound.sfx('draw', 0, PAN[e.rel]);
  if (k === 'discard') { setTimeout(() => sound.sfx('discard', 0, PAN[e.rel]), 190); if (e.rel === 0) buzz(18); return; }
  if (k === 'flower') { sound.sfx('flower'); stick(s, nameOf(e.t), 'say pink', 1100); botSays(s, 'flower', undefined, e.n); return; }
  if (['chow', 'pong', 'kong'].includes(k)) {
    sound.sfx(k, 0, PAN[e.rel]); if (k === 'kong') view.hut.chicken.wake(1.8); banner(`${k.toUpperCase()}!`, who(s), k, 950); buzz(30); botSays(s, 'take', undefined, e.n); if (e.from !== undefined) botSays(e.from, 'robbed', s, e.n);
    return;
  }
  if (k === 'empty') { sound.sfx('empty'); banner('Seri!', 'Temboknya habis. Nggak ada telur.', '', 1500); bots((i) => botSays(i, 'draw', undefined, e.n)); return; }
  if (k === 'win') {
    sound.sfx('kentongan'); buzz([60, 40, 60, 40, 160]); hush();
    banner(s === room.you ? 'KAMU MENANG!' : `${room.players[s].name} menang!`, how(room.result), 'win', 5200);
    if (e.how === 'discard') botSays(e.from, 'gift', undefined, e.n);
    bots((i) => i !== e.from && botSays(i, i === s ? 'win' : 'lose', i === s ? undefined : s, e.n)); return;
  }
  if (k === 'run') return sound.sfx('run');
  if (k === 'egg') return layEgg(e);
}

const how = (r) => {
  if (r.how === 'draw') return { kong: 'Dari ubin ganti Kong', flower: 'Dari ubin ganti bunga' }[r.by] || 'Narik sendiri dari tembok';
  const from = who(r.from).replace('Kamu', 'kamu'); return r.how === 'kong' ? `Merebut Kong ${from}` : `Pakai buangan ${from}`;
};

function layEgg(e) {
  sound.sfx('egg');
  const a = view.project(e.at), q = plate(e.s)?.getBoundingClientRect(), land = () => { early = -1; sound.sfx('point'); draw(); plate(e.s)?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 380 }); };
  if (!q || on('still')) return land();
  const el = document.createElement('div'); el.className = 'fly egg'; el.textContent = '🥚'; $('says').append(el);
  const x = q.x + q.width / 2, y = q.y + q.height / 2;
  el.animate([{ transform: `translate(${a.x}px, ${a.y}px) translate(-50%, -50%) scale(0.3)` }, { transform: `translate(${a.x}px, ${a.y - 26}px) translate(-50%, -50%) scale(1.7)`, offset: 0.35 }, { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(0.9)` }], { duration: 900, easing: 'ease-in-out' }).onfinish = () => { el.remove(); land(); };
}

// ---------- Quick reactions ----------

let says = []; // { i, el, until }: text at the name of a player
const plate = (i) => (i === room?.you ? $('mePlate') : document.querySelector(`#${room?.status === 'over' ? 'podium' : 'rivals'} [data-i="${i}"]`));
function placeOf(i) { const q = (room?.status === 'over' ? document.querySelector(`#podium [data-i="${i}"]`) : plate(i))?.getBoundingClientRect(); return q?.width ? { x: q.x + q.width / 2, y: i === room.you ? q.y : q.bottom, low: i !== room.you } : { x: innerWidth / 2, y: innerHeight * 0.4 }; }
const hush = () => { says = []; $('says').innerHTML = ''; };
function moveSays() {
  const now = performance.now();
  says = says.filter((s) => {
    if (now > s.until || !room) { s.el.remove(); return false; }
    const p = placeOf(s.i), half = s.el.firstChild.offsetWidth / 2 + 8, x = Math.max(half, Math.min(innerWidth - half, p.x));
    s.el.classList.toggle('low', !!p.low); s.el.style.setProperty('--dx', `${Math.max(16 - half, Math.min(half - 16, p.x - x))}px`); s.el.style.transform = `translate(${x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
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
    plate(to)?.animate?.([{ transform: 'none' }, { transform: 'translateX(-5px) rotate(-3deg)' }, { transform: 'translateX(5px) rotate(3deg)' }, { transform: 'none' }], { duration: 260 });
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

let bannerTimer = 0, toastTimer = 0;
function banner(title, text = '', cls = '', ms = 1500) {
  clearTimeout(bannerTimer); $('banner').innerHTML = `<div class="${cls}"><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div>`;
  bannerTimer = setTimeout(() => { $('banner').firstElementChild?.classList.add('out'); bannerTimer = setTimeout(() => { $('banner').innerHTML = ''; }, 250); }, ms);
}
function toast(t, ms = 2600) { $('toast').textContent = t; show('toast'); clearTimeout(toastTimer); toastTimer = setTimeout(() => show('toast', false), ms); }

// ---------- HUD ----------

const points = (i) => room.players[i].points - (i === early ? 1 : 0);
const TAGS = new Map(BOTS.map((b) => [b.name, b.tag]));
function state(p, i) { return p.bot ? TAGS.get(p.name) : !p.on ? '📵 bot gantiin' : p.auto ? '💤 bot gantiin' : i === room.host && !solo ? '♛' : ''; }

function draw() {
  if (!playing()) return;
  const r = room, base = r.you >= 0 ? r.you : r.next ?? 0;
  document.body.classList.toggle('watch', r.you < 0);
  $('rivals').innerHTML = [3, 2, 1].map((d) => { const i = (base + d) % 4, p = r.players[i], note = state(p, i); return `<li data-i="${i}" class="${active(i) ? 'on' : ''}${p.on ? '' : ' off'}"><b>${esc(p.name)}</b><span>🥚 ${points(i)}${note ? ` <small>${note}</small>` : ''}</span><i></i></li>`; }).join('');
  $('roundInfo').innerHTML = `Ronde ${r.round} <em>·</em> Sisa <b>${r.wall.n}</b> ubin`;
  const p = me(); $('meName').innerHTML = p ? `<b>${esc(p.name)}</b> 🥚 ${points(r.you)}` : 'Nonton dulu'; $('mePlate').className = active(r.you) ? 'on' : '';
  show('skipBtn', r.phase === 'deal' && p && !p.ready);
  acts(); help(); slots();
  if (r.phase === 'result') { if (resultAt === Infinity) result(); }
}
const active = (i) => (['turn', 'claim'].includes(room.phase) && room.turn === i) || (room.phase === 'claim' && i === room.you && Boolean(room.me?.can));

// The buttons for a discard, a kong, or a win. They show only what is possible.
function acts() {
  const r = room, can = r.me?.can, ask = r.phase === 'claim', done = sent === r.step ? choice : r.me?.answer, ready = ask || (!view.queue.length && !(view.dealing > view.clock));
  const list = [];
  if (can && ready && !done && (!can.t || ask)) {
    if (can.win) list.push(['win', 'Menang!', '']);
    if (ask ? can.kong : can.kong.length) for (const t of ask ? [can.t] : can.kong) list.push(['kong', 'Kong', ask ? '' : tileHtml(t), t]);
    if (can.pong) list.push(['pong', 'Pong', '']);
    for (const pair of can.chow || []) list.push(['chow', 'Chow', pair.map((t) => tileHtml(t)).join(''), pair.join()]);
    if (ask) list.push(['pass', 'Lewat', '']);
  }
  const wait = ask && done, html = list.map(([k, text, extra, v]) => `<button type="button" class="act ${k}" data-k="${k}" data-v="${v ?? ''}">${text}${extra ? `<span>${extra}</span>` : ''}</button>`).join('');
  show('acts', list.length > 0 || Boolean(wait)); $('acts').classList.toggle('done', Boolean(wait));
  $('actInfo').innerHTML = wait ? '' : ask && can ? `${can.pong || can.chow?.length || can.win ? `${esc(who(can.from))} ${r.players[can.from].melds.some((m) => m.added && m.t[0] === can.t) ? 'bikin Kong' : 'buang'} ${tileHtml(can.t)} <b>${nameOf(can.t)}</b>` : ''}` : '';
  const text = wait ? `<div class="chosen">✓ ${{ pass: 'Lewat', win: 'Menang!', pong: 'Pong!', kong: 'Kong!', chow: 'Chow!' }[done]}</div>` : html;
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
function help() {
  const r = room, box = $('hint'), hand = r.me?.hand; let html = '', cls = '';
  view.tip = null;
  if (r.you < 0) html = '<span>👀 Kamu dapat kursi<br>di ronde berikutnya</span>';
  else if (r.me.auto) { html = '<span>💤 Bot lagi gantiin kamu.<br><b>Sentuh layar</b> untuk main lagi</span>'; cls = 'warn'; }
  else if (r.phase === 'turn' || r.phase === 'claim') {
    const melds = me().melds.length, full = hand.length % 3 === 2, held = view.picked && full ? view.picked.face : null, rest = full ? (held === null ? null : without(hand, held)) : hand;
    const key = `${r.match} ${r.round} ${hand} ${r.wall.n} ${r.players.map((p) => p.discards.length + p.melds.length * 50)}`;
    if (key !== tipKey) { tipKey = key; tipped = null; }
    const ready = rest && on('wait') ? waits(rest, melds) : [];
    if (ready.length) {
      const leftOf = unseen(r); // after a discard of the lifted tile, the own hand still counts as seen
      html = `<b class="one">Tinggal 1 ubin!</b><span class="wins">${ready.slice(0, 9).map((t) => `<span>${tileHtml(t)}<small>${leftOf[t]}</small></span>`).join('')}</span>`; cls = 'ready';
    } else if (myTurn() && full && !view.queue.length) {
      if (on('tip') && !r.me.can?.win) {
        tipped ||= advise(r); view.tip = view.M.hands[0].findLast((s) => s.face === tipped.tile) || null;
        html = `<span>💡 Buang</span>${tileHtml(tipped.tile)}<span>${store.get('threw') === '1' ? `<b>${nameOf(tipped.tile)}</b><br>${tipped.why}` : '<b>Ketuk 2 kali</b>,<br>atau geser ke atas'}</span>`;
      } else if (r.me.can?.win) html = '🎉 Ubinmu lengkap!';
      else if (store.get('threw') !== '1') html = '<span>Ketuk ubin 2 kali, atau geser<br>ke atas, untuk membuang</span>';
    }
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
  list.forEach((s, i) => { const b = box.children[i], q = view.slot(i, n, Boolean(view.M.drawn)); b.style.cssText = `left:${q.x.toFixed(1)}px;top:${q.y.toFixed(1)}px;width:${q.w.toFixed(1)}px;height:${q.h.toFixed(1)}px`; b.dataset.t = s.face; b.ariaLabel = s.face < 0 ? 'Ubin' : `${nameOf(s.face)}${s === view.picked ? ', terangkat' : ''}`; });
}
function pick(s) { view.picked = s; view.placeHand(0.14); sound.sfx(s ? 'lift' : 'drop'); help(); slots(); }
function throwIt(s) {
  if (!canThrow() || !view.M.hands[0].includes(s)) return false;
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
  if (!on('sort') && Math.abs(dy) < view.rows.th * 0.7) { // move the tile to another place in the hand
    const n = list.length, k = list.findIndex((_, i) => { const q = view.slot(i, n, Boolean(view.M.drawn)); return e.clientX >= q.x - 2 && e.clientX < q.x + q.w + 2 && e.clientY >= q.y - 4 && e.clientY < q.y + q.h + 4; }), from = list.indexOf(drag.s);
    if (k >= 0 && k !== from) { list.splice(from, 1); list.splice(k, 0, drag.s); if (drag.s === view.M.drawn || list.at(-1) !== view.M.drawn) view.M.drawn = null; const a = view.slot(from, n, false), b = view.slot(k, n, false); drag.x += b.x - a.x; drag.y += b.y - a.y; }
  }
  view.hold = { s: drag.s, dx: e.clientX - drag.x, dy: Math.min(on('sort') ? 14 : 60, e.clientY - drag.y) }; view.placeHand(0.12);
});
const drop = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const { s, on: moved, y } = drag; drag = null; view.hold = null; if (!view.M.hands[0].includes(s)) return;
  if (moved) { if (e.type === 'pointerup' && y - e.clientY > view.rows.th * 0.75) { if (throwIt(s)) return; if (playing() && room.turn !== room.you) toast('Belum giliranmu', 1200); } view.placeHand(0.16); return slots(); }
  if (e.type === 'pointerup') tap(s);
};
$('hand').addEventListener('pointerup', drop); $('hand').addEventListener('pointercancel', drop);
$('hand').addEventListener('click', (e) => { if (e.detail === 0) { const s = tileAt(e); if (s) tap(s); } }); // keyboard and screen readers
function tap(s) { if (s === view.picked) { if (!throwIt(s)) pick(null); } else pick(s); }

function skipDeal() { if (room?.phase !== 'deal') return false; client.send('next', { step: room.step }); view.skip(); show('skipBtn', false); return true; }
$('skipBtn').onclick = () => { sound.sfx('tap'); skipDeal(); };
$('view').addEventListener('pointerdown', () => { tray(false); if (!playing()) return; if (room.phase === 'result' && resultAt !== Infinity && resultAt - performance.now() < 4700) { resultAt = 1; return; } if (!skipDeal() && view.picked) pick(null); });

// ---------- Every frame: time and labels ----------

let lastTick = 0;
function frame() {
  if (!playing()) return;
  const r = room, ms = left(), bar = r.phase === 'claim' ? CLAIM : TURN, k = r.ends ? Math.max(0, Math.min(1, ms / 1000 / bar)) : 1, mine = r.me?.can && r.phase === 'claim' ? sent !== r.step : myTurn(), p = r.players[r.turn], person = r.phase === 'turn' && !p.bot && p.on && !p.auto && r.ends > 0;
  const chip = person && r.turn !== r.you && document.querySelector(`#rivals [data-i="${r.turn}"]`); if (chip) chip.style.setProperty('--k', k.toFixed(3));
  const sec = Math.ceil(ms / 1000), timed = mine && r.ends > 0 && r.you >= 0 && !r.me.auto;
  $('acts').style.setProperty('--k', r.phase === 'claim' && r.ends ? k.toFixed(3) : 0);
  $('mine').style.setProperty('--k', timed && r.phase === 'turn' ? k.toFixed(3) : 0); $('mine').classList.toggle('low', timed && sec <= 4);
  const note = r.you < 0 || r.me.auto ? '' : myTurn() && canThrow() ? `Giliranmu${timed ? ` <b>${Math.min(bar, Math.max(0, sec))}</b>` : ''}` : r.phase === 'claim' && r.me.can && sent !== r.step ? `Ambil?${r.ends ? ` <b>${Math.min(bar, Math.max(0, sec))}</b>` : ''}` : '';
  if ($('turnNote').dataset.k !== note) { $('turnNote').innerHTML = note; $('turnNote').dataset.k = note; }
  if (sec !== lastTick) { if (timed && sec <= 4 && sec > 0) sound.sfx('tick'); if (person && sec === 4 && r.turn !== r.you) { const bots = r.players.map((_, i) => i).filter((i) => r.players[i].bot); if (bots.length) botSays(bots[r.step % bots.length], 'wait', undefined, r.step); } lastTick = sec; }
  // The two ends of the wall
  const ends = r.phase !== 'result' && view.ends(); for (const [i, id] of ['endFront', 'endBack'].entries()) { const e = $(id), q = ends && ends[i], half = 28; e.style.opacity = q ? 1 : 0; if (q) e.style.transform = `translate(${Math.max(half, Math.min(innerWidth - half, q.x)).toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -100%)`; }
  // The mark of the discard tip
  const tip = view.tip && canThrow() ? view.M.hands[0].indexOf(view.tip) : -1; show('tipMark', tip >= 0); if (tip >= 0) { const q = view.slot(tip, view.M.hands[0].length, Boolean(view.M.drawn)); $('tipMark').style.transform = `translate(${(q.x + q.w - 13).toFixed(1)}px, ${(q.y - 9 - (view.tip === view.picked ? q.h * 0.2 : 0)).toFixed(1)}px)`; }
  if (r.phase === 'result') { if (performance.now() >= resultAt && resultAt !== Infinity) { resultAt = Infinity; result(); } if (resultAt === Infinity) nextLabel(); }
}

// ---------- End of a round ----------

function closeResult() { resultAt = 0; sheet = ''; early = -1; show('result', false); $('hud').classList.remove('ended'); if (view) view.endShow(); $('banner').innerHTML = ''; }
function result() {
  const r = room, x = r.result; if (!x) return;
  early = -1; show('result'); $('hud').classList.add('ended');
  const key = `${r.match} ${r.round}`; if (sheet !== key) {
    sheet = key; $('banner').innerHTML = '';
    $('resultTitle').textContent = x.s === null ? 'Seri! Temboknya habis' : x.s === r.you ? 'Kamu menang! 🎉' : `${r.players[x.s].name} menang!`;
    $('resultHow').innerHTML = x.s === null ? 'Nggak ada yang dapat telur. Ayamnya lanjut tidur.' : `${esc(how(x))} · ${tileHtml(x.t)} <b>${nameOf(x.t)}</b>`;
    if (x.s === r.you) sound.sfx('point'); else if (x.s !== null) sound.sfx('lose');
  }
  const order = [...r.players.keys()].sort((a, b) => (b === x.s) - (a === x.s) || (a - r.you + 4) % 4 - (b - r.you + 4) % 4);
  $('resultHands').innerHTML = order.map((i) => {
    const p = r.players[i], win = i === x.s, sets = p.melds.map((m) => m.t.map((t) => tileHtml(t))), hand = win && x.groups ? x.groups : [[...x.hands[i]].sort((a, b) => a - b)]; let star = win;
    const flat = hand.map((g) => g.map((t) => { const hot = star && t === x.t && (g === hand.findLast((q) => q.includes(x.t))); if (hot) star = false; return tileHtml(t, hot ? 'hot' : ''); })), parts = [...sets.map((s) => ['open', s]), ...flat.map((s) => ['', s])], n = parts.reduce((a, q) => a + q[1].length, 0) + parts.length * 0.35;
    return `<div class="line${win ? ' win' : ''}${i === r.you ? ' me' : ''}" data-i="${i}"><div class="who"><b>${esc(who(i))}</b><span>${eggs(p.points)}${win ? '<u>+1</u>' : ''}</span>${p.flowers.length ? `<i class="fl">${p.flowers.map((t) => tileHtml(t)).join('')}</i>` : ''}</div><div class="tiles" style="--n:${n.toFixed(2)}">${parts.map(([c, s]) => `<span class="${c}">${s.join('')}</span>`).join('')}</div></div>`;
  }).join('');
  show('endBtn', r.host === r.you); nextLabel();
}
function nextLabel() {
  const r = room, p = me(), s = Math.min(15, Math.max(0, Math.ceil(left() / 1000))), wait = r.players.filter((q) => !q.bot && q.on && !q.ready).length;
  $('nextBtn').disabled = !p || p.ready; const text = !p ? `Ronde baru ${s}` : p.ready ? `Menunggu ${wait} orang… ${s}` : `Lanjut · ${s}`; if ($('nextBtn').textContent !== text) $('nextBtn').textContent = text;
}
$('nextBtn').onclick = () => { client.send('next', { step: room.step }); $('nextBtn').disabled = true; sound.sfx('tap'); };
const endMatch = () => { if (client?.send('end_match')) sound.sfx('tap'); $('settings').close(); };
$('endBtn').onclick = $('endBtn2').onclick = endMatch;

function over(old) {
  const r = room, order = r.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.points - a.p.points), top = order[0].p.points, host = r.host === r.you;
  closeResult(); show('hud', false); tray(false); show('over'); view.go('home', 1.4);
  $('overNote').textContent = `${r.round} ronde. ${top ? (order.filter((o) => o.p.points === top).length > 1 ? 'Juara bersama!' : `${who(order[0].i)} paling banyak telurnya!`) : 'Belum ada yang bertelur.'}`;
  $('podium').innerHTML = order.map(({ p, i }) => { const n = order.filter((o) => o.p.points > p.points).length + 1; return `<li data-i="${i}" class="${i === r.you ? 'me' : ''}"><i>${['🥇', '🥈', '🥉', '4'][n - 1]}</i><b>${esc(p.name)}</b><span>${eggs(p.points, 8)}</span><strong>${p.points}</strong></li>`; }).join('');
  $('overBtn').disabled = !host; $('overBtn').textContent = solo ? 'Main Lagi' : host ? 'Kembali ke Lobby' : 'Menunggu host…';
  if (old?.status !== 'over') { sound.sfx('kentongan'); view.hut.chicken.wake(4); }
}
$('overBtn').onclick = () => { sound.sfx('tap'); client.send('back_to_lobby'); };

// ---------- Home and lobby ----------

function fail(t) { $('homeError').textContent = t; show('homeError', !!t); show('home'); show('lobby', false); busy(false); }
const busy = (b) => { for (const e of [$('soloBtn'), $('createBtn'), $('joinForm').querySelector('button')]) e.disabled = b; };

function lobby() {
  const r = room, host = r.host === r.you; busy(false); view.go('home');
  for (const id of ['hud', 'over', 'result']) show(id, false); show('lobby');
  $('shareBtn').innerHTML = `${esc(r.code)}<small>Ketuk untuk bagikan</small>`;
  $('seats').innerHTML = [0, 1, 2, 3].map((i) => { const p = r.players[i]; return p ? `<div class="seat${i === r.you ? ' me' : ''}"><i>${i === r.host ? '♛' : '🙂'}</i><b>${esc(p.name)}</b><small>${i === r.host ? 'Host' : 'Siap'}</small></div>` : '<div class="seat empty"><i>🤖</i><b>Bot</b><small>Kursi kosong</small></div>'; }).join('');
  $('lobbyNote').textContent = r.players.length < 4 ? 'Kursi kosong diisi bot. Teman bisa menyusul di ronde berikutnya.' : 'Meja penuh. Gas!';
  $('startBtn').disabled = !host; $('startBtn').textContent = host ? 'Mulai' : 'Menunggu host…';
}
$('startBtn').onclick = () => { sound.sfx('tap'); client.send('start_game'); };
$('shareBtn').onclick = async () => {
  const url = `${location.origin}/games/mahjong/?room=${room.code}`;
  try { if (navigator.share) await navigator.share({ title: 'Mahjong Kampung', text: `Ayo main Mahjong Kampung. Kode room: ${room.code}`, url }); else { await navigator.clipboard.writeText(url); toast('Tautan room disalin'); } } catch { toast(`Kode room: ${room.code}`); }
};
const playerName = () => { const n = $('nameInput').value.trim().slice(0, 14) || 'Pemain'; setSavedNickname(n); return n; };

// The solo room runs in a Web Worker and has the same interface as RoomSocketClient.
class SoloClient {
  constructor({ playerName: name, onEvent: f }) { this.name = name; this.f = f; }
  connect() { this.w = new Worker(new URL('./solo-worker.js', import.meta.url), { type: 'module' }); this.w.onmessage = (e) => this.f(e.data); this.w.onerror = () => this.f({ type: 'error', message: 'Mode solo gagal dimulai. Muat ulang halaman ini.' }); this.send('init', { name: this.name }); }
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
const first = (f) => () => { sound.unlock(); sound.sfx('tap'); sound.night(); if (!on('tutorial')) return f(); tutorial(() => { store.set('tutorial', '0'); f(); }, sound, on('still')); };
$('soloBtn').onclick = first(() => begin(false));
$('createBtn').onclick = first(async () => {
  busy(true);
  try { const { roomCode } = await createOnlineRoom(getWorkerBaseUrl(), 'mahjong'); created = true; begin(true, roomCode); } catch { fail('Server room tidak bisa dihubungi. Main lawan bot tetap bisa.'); }
});
$('joinForm').onsubmit = (e) => { e.preventDefault(); const c = $('codeInput').value.trim().toUpperCase(); if (!/^[A-Z0-9]{4,10}$/.test(c)) return fail('Kode room berisi 4 sampai 10 huruf atau angka.'); first(() => { created = false; begin(true, c); })(); };

function leave() {
  if (client && !solo) client.send('leave');
  client?.close(); client = null; room = null; sent = 0; drag = null; tab.set('');
  closeResult(); view.clear(); view.go('home');
  for (const id of ['lobby', 'hud', 'over']) show(id, false);
  hush(); show('reactBtn', false); tray(false); $('settings').close(); show('home'); busy(false); history.replaceState(null, '', location.pathname);
}
for (const id of ['lobbyBack', 'overLeave', 'leaveBtn']) $(id).onclick = leave;

// ---------- Settings and page life ----------

const EFFECT = {
  sound: () => sound.mute(!sound.muted()), music: () => sound.setMusic(on('music')), still: () => { view.still = on('still'); document.body.classList.toggle('still', on('still')); },
  corner: () => view.corner(on('corner')), sort: () => { view.sort = on('sort'); view.arrange(); view.placeHand(0.2); }, tip: draw, wait: draw, react: () => { if (!on('react')) hush(); }, tutorial: () => {}
};
const value = (k) => (k === 'sound' ? !sound.muted() : on(k));
const labels = () => { for (const b of document.querySelectorAll('[data-set]')) { const v = value(b.dataset.set); b.setAttribute('aria-checked', v); b.querySelector('b').textContent = v ? 'Nyala' : 'Mati'; } };
for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => { const k = b.dataset.set; sound.unlock(); if (k !== 'sound') store.set(k, on(k) ? '0' : '1'); EFFECT[k](); labels(); sound.sfx('tap'); };
const openSettings = () => { labels(); $('quality').value = store.get('quality') || 'auto'; show('leaveBtn', !!client); show('endBtn2', playing() && room.host === room.you); $('settings').showModal(); };
$('menuBtn').onclick = $('homeSettings').onclick = openSettings; $('closeSettings').onclick = () => $('settings').close();
$('quality').onchange = (e) => { const q = e.target.value; store.set('quality', q); if (q === 'auto') view.probe(); else view.setQuality(q); };
$('helpBtn').onclick = $('homeHelp').onclick = () => { $('settings').close(); sound.unlock(); tutorial(() => store.set('tutorial', '0'), sound, on('still')); };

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

$('nameInput').value = getSavedNickname();
await Promise.race([document.fonts?.load('700 74px Fredoka').catch(() => {}), new Promise((f) => setTimeout(f, 1500))]); // the numbers on the tiles use this font
try {
  view = new View($('view'), { onEvent: onView, onFrame: frame });
  EFFECT.still(); view.sort = on('sort'); if (!on('corner')) view.corner(false); sound.setMusic(on('music'));
  const q = store.get('quality') || 'auto'; if (q === 'auto') view.probe(); else view.setQuality(q);
  const invite = new URLSearchParams(location.search).get('room'), back = tab.get();
  if (invite) { $('codeInput').value = invite.toUpperCase().slice(0, 10); $('soloBtn').classList.add('alt'); }
  if (back && (!invite || invite.toUpperCase() === back)) begin(true, back); // the page was reloaded in the middle of a match
} catch (e) { console.error(e); busy(true); fail('HP atau browser ini belum bisa menampilkan gambar 3D (WebGL).'); busy(true); }

// Read-only state for browser tests.
window.mahjongDebug = () => ({ room, view, calls: view?.renderer.info.render.calls, shadows: view?.shadows, busy: Boolean(view?.queue.length || view?.dealing > view?.clock) });
