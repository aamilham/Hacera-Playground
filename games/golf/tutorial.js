// First-play tutorial: three short animated scenes, 21 s in total. The player can skip it at any time.
import { CARDS, KNOCK_BONUS, POINTS } from './engine.js';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const T = 7000;
const BALL = (x, y, c, extra = '') => `<g transform="translate(${x} ${y})"><g>${extra}<ellipse cx="3" cy="17" rx="17" ry="6" fill="#0005"/><circle r="17" fill="${c}"/><circle cx="-5" cy="-6" r="5" fill="#fff9"/></g></g>`;
const FIELD = '<path d="M40 250L95 40h130l55 210z" fill="#e9c69d"/><path d="M40 250l3-12h234l3 12v14H40z" fill="#9c6b57"/><path d="M52 238L102 50h116l50 188z" fill="none" stroke="#ffcf5e" stroke-width="3"/>';
const HAND = '<path d="M0 0c-3-1-5 1-5 4v21l-6-5c-4-3-9 2-6 6l12 17c3 4 6 6 11 6h12c7 0 11-4 12-10l3-18c1-4-1-7-5-8L10 9V4c0-3-3-5-5-5z" transform="translate(-2 -2)" fill="#fff" stroke="#2a1020" stroke-width="2"/>';
const anim = (attr, values, times, dur = 3.5) => `<animate attributeName="${attr}" values="${values}" keyTimes="${times}" dur="${dur}s" repeatCount="indefinite"/>`;
const move = (values, times, dur = 3.5) => `<animateTransform attributeName="transform" type="translate" values="${values}" keyTimes="${times}" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keySplines="${times.split(';').slice(1).map(() => '.4 0 .3 1').join(';')}"/>`;
const HOLE = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="15" ry="7" fill="#2a1020"/><path d="M${x} ${y}v-46l24 9-24 9" fill="#ff3b4a" stroke="#fff" stroke-width="2"/>`;

const SCENES = [
  ['Tarik, bidik, lepas', 'Tarik jari dari bolamu ke arah sebaliknya. Makin jauh tarikannya, makin kuat pukulannya. Garis merah-putih berarti tanpa dinding: bola bisa jatuh.',
    `${FIELD}${HOLE(160, 84)}<path d="M160 172v-52m-9 12l9-14 9 14" fill="none" stroke="#7dffb0" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${anim('opacity', '0;0;1;1;0;0', '0;.1;.35;.58;.6;1')}</path>${BALL(160, 192, '#ff3b4a', move('0 0;0 0;0 -106;0 -106', '0;.6;.85;1'))}<g>${move('160 196;160 196;160 254;160 254;160 254', '0;.1;.4;.6;1')}${HAND}</g>`],
  ['Semua pilihan rahasia', 'Di awal lubang, taruh bolamu di area hijau. Atur jeda dan pakai satu kartu tiap ronde. Setelah semua terkunci, semua pilihan dibuka, lalu bola meluncur bersamaan.',
    `${FIELD}${['es', 'bom', 'magnet'].map((id, i) => `<g transform="translate(${88 + i * 50} 262)"><g>${i === 1 ? move('0 0;0 0;0 -24;0 -24;0 0', '0;.15;.35;.9;1') : ''}<rect width="44" height="54" rx="10" fill="${['#8fdcff', '#ff8d63', '#ff7b8d'][i]}" stroke="#fff" stroke-width="2"/><text x="22" y="32" text-anchor="middle" font-family="Fredoka" font-weight="700" font-size="11" fill="#2a1020">${CARDS[id].name}</text></g></g>`).join('')}${BALL(118, 190, '#ff3b4a')}${BALL(200, 176, '#2f7bff')}${BALL(160, 120, '#17b26a')}${[[118, 158], [200, 144], [160, 88]].map(([x, y], i) => `<g transform="translate(${x} ${y})" opacity="0">${anim('opacity', '0;1;1;0', `0;${0.1 + i * 0.12};.92;1`)}<rect x="-15" y="-13" width="30" height="24" rx="8" fill="#1b1026"/><path d="M-5-1v-4a5 5 0 0110 0v4M-7-1H7v8H-7z" fill="#ffd166"/></g>`).join('')}`],
  ['Rusuh itu strategi', `Masuk lebih cepat dapat sampai ${POINTS[0]} poin. Jatuhkan lawan ke jurang dapat +${KNOCK_BONUS}. Koin dipakai di toko kartu, koin besar bernilai 3.`,
    `${FIELD}${HOLE(130, 92)}<g fill="#ffcf2e" stroke="#c98a00" stroke-width="2"><circle cx="190" cy="104" r="8"/><circle cx="206" cy="128" r="8"/></g>${BALL(110, 206, '#ff3b4a', move('0 0;0 0;82 -42;94 -48;94 -48', '0;.15;.42;.6;1'))}${BALL(214, 156, '#2f7bff', move('0 0;0 0;0 0;78 26;104 130;104 130', '0;.15;.4;.6;.8;1'))}<text x="226" y="120" text-anchor="middle" font-family="Fredoka" font-weight="700" font-size="30" fill="#ffd166" stroke="#2a1020" stroke-width="5" paint-order="stroke" opacity="0">+${KNOCK_BONUS}${anim('opacity', '0;0;1;1;0', '0;.55;.62;.92;1')}</text>`]
];

export function tutorial(done, sound) {
  let i = 0, timer;
  const end = () => { clearTimeout(timer); $('tutorial').hidden = true; $('tutStage').innerHTML = ''; done(); };
  const draw = () => {
    clearTimeout(timer);
    if (i >= SCENES.length) return end();
    const [title, text, svg] = SCENES[i];
    $('tutTitle').textContent = title; $('tutText').textContent = text; $('tutStage').innerHTML = `<svg viewBox="20 20 280 300" aria-hidden="true">${svg}</svg>`;
    if (still) { const s = $('tutStage').firstElementChild; s.setCurrentTime(1.9); s.pauseAnimations(); }
    $('tutDots').innerHTML = SCENES.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}" style="--t:${T}ms"></i>`).join('');
    $('tutNext').textContent = i === SCENES.length - 1 ? 'Ayo Main' : 'Lanjut';
    timer = setTimeout(() => { i++; draw(); }, T);
  };
  $('tutNext').onclick = () => { sound.sfx('tap'); i++; draw(); };
  $('tutSkip').onclick = () => { sound.sfx('tap'); end(); };
  $('tutorial').hidden = false; draw();
}
