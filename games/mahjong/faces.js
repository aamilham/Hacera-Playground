// Draws all 42 tile faces on one canvas (the atlas). The 3D tiles and the tiles in the page use the same picture.
import { isFlower, suitOf } from './engine.js';

export const COLS = 7, ROWS = 6, W = 192, H = 256; // cells of the atlas, and pixels of one face
const RED = '#c8202b', GREEN = '#0f7a3d', BLUE = '#1c3f94', INK = '#1d2333';
const KANJI = '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Songti SC", "Noto Serif CJK SC", "Noto Serif SC", "SimSun", serif';
export const cornerOf = (t) => (t < 27 ? String((t % 9) + 1) : 'TSBUMHP12341234'[t - 27]);
const CORNER = (t) => (isFlower(t) ? '#a0337d' : t >= 27 ? (t === 31 ? RED : t === 32 ? GREEN : INK) : [RED, BLUE, GREEN][suitOf(t)]);

const circle = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
const around = (g, x, y, n, f) => { for (let i = 0; i < n; i++) { g.save(); g.translate(x, y); g.rotate((i / n) * Math.PI * 2); f(i); g.restore(); } };
const petal = (g, len, wide, fill, line) => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-wide, -len * 0.4, -wide * 0.8, -len, 0, -len); g.bezierCurveTo(wide * 0.8, -len, wide, -len * 0.4, 0, 0); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = 3; g.stroke(); } };

// ---------- Dots ----------

function pip(g, x, y, r, c) {
  circle(g, x, y, r, c); circle(g, x, y, r * 0.72, '#fbf6ea'); circle(g, x, y, r * 0.52, c); circle(g, x, y, r * 0.17, '#fbf6ea');
}
// Places of the dots: x and y from -1 to 1, and a color
const DOTS = [
  null, [[0, -0.55, GREEN], [0, 0.55, BLUE]], [[-0.62, -0.66, BLUE], [0, 0, RED], [0.62, 0.66, GREEN]], [[-0.5, -0.55, BLUE], [0.5, -0.55, GREEN], [-0.5, 0.55, GREEN], [0.5, 0.55, BLUE]],
  [[-0.6, -0.64, BLUE], [0.6, -0.64, GREEN], [0, 0, RED], [-0.6, 0.64, GREEN], [0.6, 0.64, BLUE]], [[-0.46, -0.78, GREEN], [0.46, -0.78, GREEN], [-0.46, 0.08, RED], [0.46, 0.08, RED], [-0.46, 0.78, RED], [0.46, 0.78, RED]],
  [[-0.66, -0.78, GREEN], [0, -0.55, GREEN], [0.66, -0.32, GREEN], [-0.44, 0.22, RED], [0.44, 0.22, RED], [-0.44, 0.81, RED], [0.44, 0.81, RED]],
  [-0.78, -0.26, 0.26, 0.78].flatMap((y) => [[-0.46, y, BLUE], [0.46, y, BLUE]]), [[-0.7, GREEN], [0, RED], [0.7, BLUE]].flatMap(([y, c]) => [-0.66, 0, 0.66].map((x) => [x, y, c]))
];
const RADIUS = [0, 0.209, 0.187, 0.209, 0.178, 0.149, 0.13, 0.12, 0.152]; // no dot touches another one

function dots(g, n, x, y, w, h) {
  if (n === 0) {
    const r = Math.min(w, h) * 0.47;
    circle(g, x, y, r, GREEN); circle(g, x, y, r * 0.86, '#fbf6ea'); circle(g, x, y, r * 0.76, BLUE);
    around(g, x, y, 8, () => petal(g, r * 0.7, r * 0.17, '#fbf6ea')); circle(g, x, y, r * 0.3, RED); circle(g, x, y, r * 0.13, '#fbf6ea');
    return;
  }
  const r = Math.min(w, h * 0.9) * RADIUS[n];
  for (const [px, py, c] of DOTS[n]) pip(g, x + px * w * 0.5 * (n === 8 ? 1.02 : 1), y + py * (h / 2 - r * 0.62), r, c);
}

// ---------- Bamboo ----------

function stick(g, x, y, len, c, wide = 21, turn = 0) {
  g.save(); g.translate(x, y); g.rotate(turn);
  g.fillStyle = c; g.beginPath();
  for (const k of [-1, 1]) g.roundRect(-wide / 2, k < 0 ? -len / 2 : 1.5, wide, len / 2 - 1.5, wide * 0.42);
  g.fill();
  g.fillRect(-wide * 0.3, -4, wide * 0.6, 8);
  g.fillStyle = 'rgba(255, 255, 255, 0.6)'; g.fillRect(-wide * 0.12, -len / 2 + 8, wide * 0.2, len / 2 - 16); g.fillRect(-wide * 0.12, 8, wide * 0.2, len / 2 - 16);
  g.restore();
}
const row = (n, y, c, mid) => Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * 0.66, y, mid && i === (n - 1) / 2 ? RED : c]);
const STICKS = [null, [...row(1, -0.5, GREEN), ...row(1, 0.5, BLUE)], [[0, -0.5, BLUE], ...row(2, 0.5, GREEN)], [...row(2, -0.5, GREEN), ...row(2, 0.5, BLUE)], [[-0.66, -0.5, GREEN], [0.66, -0.5, BLUE], [0, 0, RED], [-0.66, 0.5, BLUE], [0.66, 0.5, GREEN]],
  [...row(3, -0.5, GREEN), ...row(3, 0.5, BLUE)], [[0, -0.68, RED], ...row(3, 0, GREEN), ...row(3, 0.68, BLUE)], null, [...row(3, -0.68, GREEN, true), ...row(3, 0, BLUE, true), ...row(3, 0.68, GREEN, true)]];

function rooster(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s); g.lineCap = g.lineJoin = 'round';
  for (const [a, len, c] of [[-1.25, 62, BLUE], [-0.95, 68, GREEN], [-0.65, 66, GREEN], [-0.35, 54, RED]]) { g.save(); g.translate(-22, 12); g.rotate(a); petal(g, len, 15, c); g.restore(); } // tail
  g.strokeStyle = '#d98a10'; g.lineWidth = 7; g.beginPath(); g.moveTo(-4, 40); g.lineTo(-6, 66); g.moveTo(-20, 68); g.lineTo(6, 68); g.moveTo(14, 38); g.lineTo(16, 66); g.moveTo(4, 68); g.lineTo(30, 68); g.stroke();
  g.fillStyle = RED; g.beginPath(); g.ellipse(4, 16, 36, 28, -0.25, 0, 7); g.fill(); // body
  g.fillStyle = '#e8a21a'; g.beginPath(); g.moveTo(8, 6); g.quadraticCurveTo(16, -30, 22, -42); g.lineTo(44, -32); g.quadraticCurveTo(42, 0, 34, 24); g.fill(); // neck
  circle(g, 32, -42, 15, '#e8a21a'); g.fillStyle = RED; g.beginPath(); g.moveTo(18, -52); g.lineTo(20, -72); g.lineTo(29, -60); g.lineTo(35, -76); g.lineTo(41, -60); g.lineTo(50, -68); g.lineTo(46, -48); g.fill(); // comb
  g.fillStyle = '#c96a00'; g.beginPath(); g.moveTo(45, -46); g.lineTo(64, -38); g.lineTo(45, -33); g.fill(); g.fillStyle = RED; g.beginPath(); g.ellipse(42, -24, 5, 10, 0, 0, 7); g.fill();
  circle(g, 36, -44, 4, INK); g.save(); g.translate(8, 2); g.rotate(2); petal(g, 40, 18, GREEN); g.restore();
  g.restore();
}

function bamboo(g, n, x, y, w, h) {
  if (n === 0) return rooster(g, x + 2, y + 2, Math.min(w / 142, h / 160));
  if (n === 7) { // 8: two rows that lean to each other
    const len = h * 0.43, d = w * 0.36;
    for (const [k, c] of [[-1, GREEN], [1, BLUE]]) { const cy = y + (k * h) / 4; stick(g, x - d, cy, len, c, 19); stick(g, x + d, cy, len, c, 19); stick(g, x - d * 0.36, cy, len, c, 19, -0.42 * k); stick(g, x + d * 0.36, cy, len, c, 19, 0.42 * k); }
    return;
  }
  const three = n === 6 || n === 8, len = three ? h * 0.3 : h * 0.44, wide = n < 5 ? 27 : 24;
  for (const [px, py, c] of STICKS[n]) stick(g, x + px * w * 0.5, y + py * h * 0.5, len, c, wide);
}

// ---------- Characters, winds, and dragons ----------

function glyph(g, text, x, y, size, c) {
  g.font = `900 ${size}px ${KANJI}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = g.strokeStyle = c; g.lineWidth = size * 0.045; g.lineJoin = 'round';
  const m = g.measureText(text), dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.fillText(text, x, y + dy); g.strokeText(text, x, y + dy); // the line makes thin fonts bolder
}

// ---------- Flowers and seasons ----------

const FLOWER = [
  (g, x, y, r) => { around(g, x, y, 6, () => petal(g, r * 0.95, r * 0.34, '#ffffff', '#5f8f6a')); circle(g, x, y, r * 0.2, '#f0b41c'); }, // jasmine
  (g, x, y, r) => { for (const [k, n, c] of [[0.95, 6, '#d61f3c'], [0.7, 5, '#ee4058'], [0.44, 4, '#ff7a86']]) around(g, x, y, n, () => { g.rotate(k * 2); petal(g, r * k, r * 0.46 * k + 5, c, '#a30f28'); }); circle(g, x, y, r * 0.13, '#a30f28'); }, // rose
  (g, x, y, r) => { around(g, x, y, 5, () => { petal(g, r, r * 0.42, '#ffd6e4', '#d8568a'); petal(g, r * 0.6, r * 0.24, '#ffc531'); }); }, // frangipani
  (g, x, y, r) => { around(g, x, y, 5, (i) => petal(g, r * (i % 2 ? 0.86 : 0.98), r * (i ? 0.36 : 0.3), i % 2 ? '#a64fd8' : '#c784ee', '#6b22a0')); circle(g, x, y + r * 0.08, r * 0.24, '#ffd23f'); circle(g, x, y + r * 0.16, r * 0.11, '#c8202b'); }, // orchid
  (g, x, y, r) => { // rain: a cloud and drops
    for (const [dx, dy, k] of [[-0.45, -0.2, 0.36], [0.02, -0.42, 0.46], [0.48, -0.18, 0.36], [0, -0.12, 0.4]]) circle(g, x + dx * r, y + dy * r, k * r, '#4b83c9');
    g.strokeStyle = '#2561b0'; g.lineWidth = 9; g.lineCap = 'round'; for (const [dx, dy] of [[-0.5, 0.42], [0, 0.42], [0.5, 0.42], [-0.26, 0.78], [0.26, 0.78]]) { g.beginPath(); g.moveTo(x + dx * r, y + dy * r); g.lineTo(x + (dx - 0.09) * r, y + (dy + 0.2) * r); g.stroke(); }
  },
  (g, x, y, r) => { around(g, x, y, 10, () => { g.fillStyle = '#f07c1d'; g.beginPath(); g.moveTo(-r * 0.15, -r * 0.6); g.lineTo(0, -r); g.lineTo(r * 0.15, -r * 0.6); g.fill(); }); circle(g, x, y, r * 0.56, '#ffb800'); g.strokeStyle = '#a34d00'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(x, y + r * 0.04, r * 0.27, 0.35, 2.8); g.stroke(); circle(g, x - r * 0.2, y - r * 0.12, 6, '#a34d00'); circle(g, x + r * 0.2, y - r * 0.12, 6, '#a34d00'); }, // dry season: the sun
  (g, x, y, r) => { // durian season
    around(g, x, y + r * 0.1, 18, () => { g.fillStyle = '#4f7d12'; g.beginPath(); g.moveTo(-r * 0.16, -r * 0.6); g.lineTo(0, -r * 0.88); g.lineTo(r * 0.16, -r * 0.6); g.fill(); }); circle(g, x, y + r * 0.1, r * 0.66, '#7fae22');
    g.fillStyle = '#4f7d12'; for (const [dx, dy] of [[-0.3, -0.2], [0.05, -0.28], [0.35, -0.12], [-0.42, 0.14], [-0.1, 0.05], [0.22, 0.14], [-0.26, 0.42], [0.08, 0.4], [0.4, 0.36]]) { g.beginPath(); g.moveTo(x + dx * r - 9, y + dy * r + 9); g.lineTo(x + dx * r, y + dy * r - 9); g.lineTo(x + dx * r + 9, y + dy * r + 9); g.fill(); }
    g.fillStyle = '#7a4a1e'; g.fillRect(x - 7, y - r * 0.98, 14, r * 0.34);
  },
  (g, x, y, r) => { // kite season
    const p = (list, c) => { g.beginPath(); list.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + a * r, y + b * r)); g.closePath(); g.fillStyle = c; g.fill(); };
    p([[0, -1], [-0.72, -0.28], [0, -0.28]], '#e8322f'); p([[0, -1], [0.72, -0.28], [0, -0.28]], '#ffc21a'); p([[-0.72, -0.28], [0, 0.5], [0, -0.28]], '#2f7be0'); p([[0.72, -0.28], [0, 0.5], [0, -0.28]], '#22a35a');
    g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y + r * 0.5); g.bezierCurveTo(x - r * 0.4, y + r * 0.66, x + r * 0.4, y + r * 0.76, x - r * 0.05, y + r); g.stroke();
  }
];

function face(g, t, corner) {
  const special = isFlower(t);
  if (special) { // a pink frame, so nobody mixes it up with a normal tile
    const b = g.createLinearGradient(0, 0, 0, H); b.addColorStop(0, '#fff3f8'); b.addColorStop(1, t < 38 ? '#ffd9e8' : '#d9ecff'); g.fillStyle = b; g.beginPath(); g.roundRect(9, 9, W - 18, H - 18, 24); g.fill();
    g.strokeStyle = t < 38 ? '#e0669b' : '#5b9bd8'; g.lineWidth = 6; g.stroke();
  }
  // The number in the corner has its own strip at the top, so it never covers the picture.
  const top = corner ? 66 : 16, x = W / 2, y = (top + H - 14) / 2, w = W - 30, h = H - 14 - top, n = t % 9, s = suitOf(t);
  if (corner) { g.font = '700 74px Fredoka, "Nunito", system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = CORNER(t); g.fillText(cornerOf(t), 19, 69); }
  if (special) FLOWER[t - 34](g, x, y, Math.min(w, h) * 0.47);
  else if (s === 0) { glyph(g, '一二三四五六七八九'[n], x + (corner ? 24 : 0), corner ? 62 : y - h * 0.26, corner ? 92 : 98, INK); glyph(g, '萬', x, corner ? 176 : y + h * 0.24, corner ? 126 : 114, RED); }
  else if (s === 1) dots(g, n, x, y, w, h);
  else if (s === 2) bamboo(g, n, x, y, w, h);
  else if (t < 31) glyph(g, '東南西北'[t - 27], x, y, corner ? 150 : 168, INK);
  else if (t < 33) glyph(g, t === 31 ? '中' : '發', x, y, corner ? 156 : 170, t === 31 ? RED : GREEN);
  else { g.strokeStyle = BLUE; g.lineWidth = 11; g.strokeRect(34, top + 14, W - 68, h - 26); g.lineWidth = 4; g.strokeRect(52, top + 32, W - 104, h - 62); }
}

/** Draw the atlas. corner: also a small number or letter in the corner of each tile. */
export function drawAtlas(canvas, corner = true) {
  canvas.width = COLS * W; canvas.height = ROWS * H;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (let t = 0; t < 42; t++) {
    g.save(); g.translate((t % COLS) * W, Math.floor(t / COLS) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    face(g, t, corner);
    g.restore();
  }
  return canvas;
}

/** A tile for the page (not 3D). The picture comes from the CSS variable --atlas. */
export const tileHtml = (t, cls = '') => (t === null || t === undefined ? `<i class="tile back ${cls}"></i>` : `<i class="tile ${cls}" style="--x:${((t % COLS) / (COLS - 1)) * 100}%;--y:${(Math.floor(t / COLS) / (ROWS - 1)) * 100}%"></i>`);
