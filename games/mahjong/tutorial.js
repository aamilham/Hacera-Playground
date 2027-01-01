// The page explains the game: short animated scenes before the first match, and the list of all points.
import { tileHtml } from './faces.js';
import { ROWS } from './orama.js';

const $ = (id) => document.getElementById(id);
const T = 7500;
const at = (html, x, y, cls = '', d = 0) => `<div class="t ${cls}" style="left:${x}%;top:${y}%;--d:${d}s">${html}</div>`;
const line = (list, x, y, step = 9.4, cls = '', d = 0, gap = 0.09) => list.map((t, i) => at(tileHtml(t), x + i * step, y, cls, d + i * gap)).join('');
const label = (text, x, y, d = 0, cls = '') => at(text, x, y, `lab ${cls}`, d);
// One line with points: tiles, a name, and the number. All lines have the same columns.
const row = (tiles, name, n, y, d, cls = '') => at(`<span>${tiles}</span><b>${name}</b><strong>${n}</strong>`, 50, y, `bar ${cls}`, d);

const BASE = [
  ['Susun 4 set dan 1 pasang', 'Set itu 3 ubin kembar, atau 3 angka urut dari jenis yang sama. Ada juga jalan lain: 7 pasang.', () =>
    line([2, 3, 4], 8, 14, 10.5, 'in', 0.2) + label('Urut', 18.5, 33, 0.6) + line([14, 14, 14], 60, 14, 10.5, 'in', 0.9) + label('Kembar', 70.5, 33, 1.3)
    + line([22, 23, 24], 8, 50, 10.5, 'in', 1.6) + label('Urut', 18.5, 69, 2) + line([31, 31, 31], 60, 50, 10.5, 'in', 2.3) + label('Kembar', 70.5, 69, 2.7) + line([18, 18], 40, 78, 10.5, 'in glow', 3) + label('Pasang', 45.2, 97, 3.4, 'gold')],
  ['Ambil 1, buang 1', 'Di giliranmu, ketuk tembok buat ambil 1 ubin, lalu buang 1. Dapat bunga? Otomatis dipajang di samping, dan kamu dapat ubin ganti.', () =>
    line([0, 1, 2, 10, 11, 12, 27], 12, 62, 11, 'in', 0, 0.03) + at(tileHtml(null), 90, 8, 'wall') + at(tileHtml(null), 82, 8, 'wall') + at(tileHtml(null), 74, 8, 'wall') + label('Tembok', 83, 27)
    + at(tileHtml(35), 89, 62, 'bloom') + label('🌸 Bunga ke samping', 47, 36, 2.1, 'pink') + at(tileHtml(13), 89, 62, 'refill') + at(tileHtml(27), 78, 62, 'toss') + label('Ketuk 2 kali, atau geser ke atas', 50, 92, 4.4)],
  ['Rebut ubin buangan', '<b>Pong</b>: 3 kembar, dari siapa saja. <b>Kong</b>: 4 kembar, dapat ubin ganti. <b>Chow</b> atau <b>Chi</b>: urutan, cuma dari pemain di kirimu.', () =>
    at(tileHtml(16), 50, 8, 'offer') + line([16, 16], 20, 60, 11, 'in', 0.1) + line([20, 22, 5, 6, 31], 45, 60, 11, 'in', 0.2) + '<div class="t btn pong">PONG!</div>' + at(tileHtml(16), 9, 60, 'join') + label('Tombol muncul kalau bisa', 50, 92, 1.2)],
  ['Lengkap? Langsung menang!', 'Di mode Santai, susunan lengkap apa pun menang. Pemenang ronde dapat <b>1 poin</b>. Yang lain nggak kehilangan apa-apa.', () =>
    line([2, 3, 4, 14, 14, 14, 22, 23, 24], 7, 26, 10.6, 'flip', 0.2, 0.1) + line([31, 31, 31, 18], 23, 51, 10.6, 'flip', 1.1, 0.1) + at(tileHtml(18), 67, 51, 'last') + '<div class="t win">MENANG!</div>' + at('+1 <small>poin</small>', 50, 78, 'plus', 3.2)]
];
const ORAMA = [
  ['Joker bisa jadi apa saja', 'Di awal, 1 ubin petunjuk dibuka. Ubin <b>berikutnya</b> dari jenis itu jadi joker. Simpan baik-baik: joker nggak boleh dibuang, dan nggak bisa dipakai buat Pong, Kong, atau Chi.', () =>
    at(tileHtml(2), 28, 4, 'flip big', 0.2) + label('Petunjuk', 28, 31, 0.5) + at('➜', 50, 10, 'in arrow', 0.9) + at(tileHtml(3, 'joker'), 72, 4, 'flip big', 1.2) + label('Joker', 72, 31, 1.5, 'gold')
    + at(tileHtml(13), 33, 53, 'in big', 2.4) + at(tileHtml(3, 'joker'), 50, 53, 'last big') + at(tileHtml(15), 67, 53, 'in big', 2.6) + label('Di sini joker jadi 6 Koin', 50, 82, 4, 'gold')],
  ['Poin susunan dijumlah', 'Makin susah susunannya, makin banyak poinnya. Di level Lanjutan, kamu butuh <b>minimal 5 poin</b> buat menang.', () =>
    row(tileHtml(31).repeat(3), 'Trio Surat Merah', 2, 6, 0.4) + row(tileHtml(16).repeat(2), 'Pasangan 8', 1, 26, 1.4) + row('', 'Tanpa Joker', 2, 46, 2.4) + row('', 'Jumlah', 5, 70, 3.6, 'gold')],
  ['Poin tangan jadi skor', 'Satu match 8 ronde. Nggak ada yang kehilangan poin. Kong juga dapat bonus, walaupun nggak menang: <b>+6</b> tertutup, <b>+3</b> terbuka.', () =>
    at('5 <small>poin</small>', 50, 0, 'in coin', 0.2) + row('', 'Zi-Mo <small>narik sendiri</small>', '× 8 = 40', 32, 1) + row('', 'Hu <small>dari buangan</small>', '× 6 = 30', 52, 2) + row('', '2 pemain lain <small>waktu Hu</small>', '× 1 = 5', 72, 3)]
];

/** done: called at the end. still: no movement. want: { base, orama }, which scenes to show. Returns a function that closes the scenes. */
export function tutorial(done, sound, still, want) {
  const scenes = [...(want.base ? BASE : []), ...(want.orama ? ORAMA : [])]; let i = 0, timer;
  const end = () => { clearTimeout(timer); $('tutorial').hidden = true; $('tutStage').innerHTML = ''; done(); };
  const draw = () => {
    clearTimeout(timer);
    if (i >= scenes.length) return end();
    const [title, text, scene] = scenes[i];
    $('tutTitle').textContent = title; $('tutText').innerHTML = text; $('tutStage').innerHTML = `<div class="stage">${scene()}</div>`; $('tutorial').classList.toggle('still', still);
    $('tutDots').innerHTML = scenes.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}" style="--t:${T}ms"></i>`).join('');
    $('tutNext').textContent = i === scenes.length - 1 ? 'Ayo Main' : 'Lanjut';
    timer = setTimeout(() => { i++; draw(); }, T);
  };
  $('tutNext').onclick = () => { sound.sfx('tap'); i++; draw(); };
  $('tutSkip').onclick = () => { sound.sfx('tap'); end(); };
  $('tutorial').hidden = false; draw(); $('tutNext').focus();
  return end;
}

// ---------- The list of all points ----------

// Examples as text: numbers, then the kind. m, p, s: wan, koin, bambu. z: winds and dragons. f: flowers 1-4 with black and 5-8 with red numbers. j: jokers.
const FROM = { m: 0, p: 9, s: 18, z: 27, f: 34 };
const SHOW = {
  1: '123m 456p 789p 234s 55s', 2: '444m 888p 222s 111z 99s', 3: '123m 456m 999m 222z 55z', 4: '123p 456p 789p', 5: '111m 999p 111s 333z 66z', 6: '555z 666z 77z', 7: '22m 66m 33p 88p 44s 11z 55z', 8: '123s 345s 777s 678s 99s',
  9: '555z 666z 777z', 10: '111z 333z 555z 666z 22z', 11: '111m 999m 111p 999s 99p', 12: '111z 222z 333z 44z', 13: '111z 222z 333z 444z', 14: '19m 19p 19s 1234z 567z 7z', 15: '111m 2345678m 999m', 16: '3333m 7777p 2222s 1111z',
  20: '555z', 21: '666z 777z', 24: '22p 88s', 25: '1j', 27: '11j', 28: '111j', 29: '1111j', 30: '5f 6f 7f 8f', 32: '1234f', 33: '5678f', 34: '1234f 5678f'
};
const example = (text) => text.split(' ').map((g) => `<span>${[...g.slice(0, -1)].map((n) => (g.at(-1) === 'j' ? tileHtml(3, 'joker') : tileHtml(FROM[g.at(-1)] + Number(n) - 1))).join('')}</span>`).join('');
const GROUPS = [['Susunan besar', 1, 16, 'Susunan'], ['Cara menang', 17, 19, 'Menang'], ['Kembaran khusus', 20, 24, 'Kembar'], ['Joker', 25, 29, 'Joker'], ['Bunga', 30, 35, 'Bunga']];

export function showPoints() {
  $('rowsNav').innerHTML ||= GROUPS.map(([, , , short], k) => `<button type="button" data-k="${k}">${short}</button>`).join('');
  $('rowsList').innerHTML ||= '<p class="sum-up"><span>Zi-Mo <b>× 8</b></span><span>Hu <b>× 6</b></span><span>2 pemain lain waktu Hu <b>× 1</b></span><span>Kong <b>+6</b> tertutup, <b>+3</b> terbuka</span></p>'
    + GROUPS.map(([name, from, to]) => `<section><h3>${name}</h3><ul>${Array.from({ length: to - from + 1 }, (_, i) => from + i).map((no) => {
      const [title, a, b, text] = ROWS[no], two = a !== b;
      return `<li><div><b>${title}</b><p>${text}</p></div><strong>${a}${two ? '<small>ada joker</small>' : ''}</strong>${two ? `<strong class="pure">${b}<small>tanpa joker</small></strong>` : ''}${SHOW[no] ? `<div class="ex" aria-hidden="true">${example(SHOW[no])}</div>` : ''}</li>`;
    }).join('')}</ul></section>`).join('');
  $('rowsNav').onclick = (e) => { const b = e.target.closest('button'); if (b) $('rowsList').scrollTop = $('rowsList').querySelectorAll('section')[b.dataset.k].offsetTop; };
  $('rows').showModal(); $('rowsList').scrollTop = 0;
}
