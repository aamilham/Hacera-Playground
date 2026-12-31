// First-play tutorial: 4 short animated scenes. The player can skip it at any time.
import { tileHtml } from './faces.js';

const $ = (id) => document.getElementById(id);
const T = 7500;
const at = (html, x, y, cls = '', d = 0) => `<div class="t ${cls}" style="left:${x}%;top:${y}%;--d:${d}s">${html}</div>`;
const line = (list, x, y, step = 9.4, cls = '', d = 0, gap = 0.09) => list.map((t, i) => at(tileHtml(t), x + i * step, y, cls, d + i * gap)).join('');
const label = (text, x, y, d = 0, cls = '') => `<div class="t lab ${cls}" style="left:${x}%;top:${y}%;--d:${d}s">${text}</div>`;

const SCENES = [
  ['Susun 4 set dan 1 pasang', 'Set itu 3 ubin kembar, atau 3 angka urut dari jenis yang sama. Ada juga jalan lain: 7 pasang.', () =>
    line([2, 3, 4], 8, 14, 10.5, 'in', 0.2) + label('Urut', 18.5, 33, 0.6) + line([14, 14, 14], 60, 14, 10.5, 'in', 0.9) + label('Kembar', 70.5, 33, 1.3)
    + line([22, 23, 24], 8, 50, 10.5, 'in', 1.6) + label('Urut', 18.5, 69, 2) + line([31, 31, 31], 60, 50, 10.5, 'in', 2.3) + label('Kembar', 70.5, 69, 2.7) + line([18, 18], 40, 78, 10.5, 'in glow', 3) + label('Pasang', 45.2, 97, 3.4, 'gold')],
  ['Ambil 1, buang 1', 'Setiap giliran kamu dapat 1 ubin, lalu buang 1. Dapat bunga? Otomatis dipajang di samping, dan kamu dapat ubin ganti.', () =>
    line([0, 1, 2, 10, 11, 12, 27], 12, 62, 11, 'in', 0, 0.03) + at(tileHtml(null), 90, 8, 'wall') + at(tileHtml(null), 82, 8, 'wall') + at(tileHtml(null), 74, 8, 'wall') + label('Tembok', 83, 27)
    + at(tileHtml(35), 89, 62, 'bloom') + label('🌸 Bunga ke samping', 47, 36, 2.1, 'pink') + at(tileHtml(13), 89, 62, 'refill') + at(tileHtml(27), 78, 62, 'toss') + label('Ketuk 2 kali, atau geser ke atas', 50, 92, 4.4)],
  ['Rebut ubin buangan', '<b>Pong</b>: 3 kembar, dari siapa saja. <b>Kong</b>: 4 kembar, dapat ubin ganti. <b>Chow</b>: urutan, cuma dari pemain di kirimu.', () =>
    at(tileHtml(16), 50, 8, 'offer') + line([16, 16], 20, 60, 11, 'in', 0.1) + line([20, 22, 5, 6, 31], 45, 60, 11, 'in', 0.2) + '<div class="t btn pong">PONG!</div>' + at(tileHtml(16), 9, 60, 'join') + label('Tombol muncul kalau bisa', 50, 92, 1.2)],
  ['Lengkap? Langsung menang!', 'Susunan lengkap apa pun menang. Pemenang ronde dapat 1 telur 🥚, yang lain tidak kehilangan apa-apa.', () =>
    line([2, 3, 4, 14, 14, 14, 22, 23, 24], 4, 24, 10.6, 'flip', 0.2, 0.1) + line([31, 31, 31, 18], 20, 50, 10.6, 'flip', 1.1, 0.1) + at(tileHtml(18), 64, 50, 'last') + '<div class="t win">MENANG!</div><div class="t hen">🐔</div><div class="t egg">🥚</div>']
];

/** done: called at the end. still: no movement. */
export function tutorial(done, sound, still) {
  let i = 0, timer;
  const end = () => { clearTimeout(timer); $('tutorial').hidden = true; $('tutStage').innerHTML = ''; done(); };
  const draw = () => {
    clearTimeout(timer);
    if (i >= SCENES.length) return end();
    const [title, text, scene] = SCENES[i];
    $('tutTitle').textContent = title; $('tutText').innerHTML = text; $('tutStage').innerHTML = `<div class="stage s${i}">${scene()}</div>`; $('tutorial').classList.toggle('still', still);
    $('tutDots').innerHTML = SCENES.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}" style="--t:${T}ms"></i>`).join('');
    $('tutNext').textContent = i === SCENES.length - 1 ? 'Ayo Main' : 'Lanjut';
    timer = setTimeout(() => { i++; draw(); }, T);
  };
  $('tutNext').onclick = () => { sound.sfx('tap'); i++; draw(); };
  $('tutSkip').onclick = () => { sound.sfx('tap'); end(); };
  $('tutorial').hidden = false; draw();
}
