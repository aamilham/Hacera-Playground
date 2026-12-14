// Renderer piano-roll SVG: tinggi = nada, lebar = durasi, celah = jeda, garis ombak = vibrato, tumpukan = akor.
import { TIME_SIGS, degreeName } from './engine.js';

const W = 320;
const H = 120;
const PAD = 6;
const NS = 'http://www.w3.org/2000/svg';
const COLORS = { pitch: '#5AA9FF', chord: '#FF7A70', vibrato: '#D99C18', grid: '#DFC8AB', bar: '#B8997A', label: '#fff', head: '#3D312A' };

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent?.appendChild(node);
  return node;
}

// Rentang nada dipakai sama oleh semua kartu agar tinggi blok tidak membocorkan jawaban.
export function pitchRange(eventLists) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const list of eventLists) for (const e of list) for (const p of e.pitches) { lo = Math.min(lo, p); hi = Math.max(hi, p); }
  return { lo: Math.max(0, lo - 1), hi: hi + 1 };
}

export function renderRoll(container, events, round, { range, labels = false } = {}) {
  container.textContent = '';
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'roll-svg', role: 'img', 'aria-label': 'Pola nada' }, container);
  const x = (beat) => PAD + (beat / round.totalBeats) * (W - 2 * PAD);
  const rows = range.hi - range.lo + 1;
  const rowH = (H - 2 * PAD) / rows;
  const y = (deg) => PAD + (range.hi - deg) * rowH;
  const sig = TIME_SIGS[round.timeSig];

  for (let b = 0; b <= round.totalBeats; b += 1) {
    const bar = b % sig.beats === 0;
    el('line', { x1: x(b), x2: x(b), y1: PAD, y2: H - PAD, stroke: bar ? COLORS.bar : COLORS.grid, 'stroke-width': bar ? 1.5 : 0.5, 'stroke-dasharray': bar ? '' : '2 3' }, svg);
  }

  for (const e of events) {
    const bx = x(e.startBeat) + 1;
    const bw = Math.max(3, x(e.startBeat + e.durationBeats) - x(e.startBeat) - 2);
    e.pitches.forEach((deg, i) => {
      const by = y(deg) + 1;
      const bh = Math.max(4, rowH - 2);
      el('rect', { x: bx, y: by, width: bw, height: bh, rx: 3, fill: i === 0 ? COLORS.pitch : COLORS.chord, stroke: e.vibrato ? COLORS.vibrato : 'none', 'stroke-width': 1.5 }, svg);
      if (labels && bw > 14) {
        const t = el('text', { x: bx + bw / 2, y: by + bh / 2 + 3, 'text-anchor': 'middle', 'font-size': 8, fill: COLORS.label, 'font-weight': 700 }, svg);
        t.textContent = degreeName(round.scale, deg);
      }
    });
    if (e.vibrato) {
      const my = y(e.pitches[0]) - 2;
      let d = `M ${bx} ${my}`;
      const steps = Math.max(2, Math.floor(bw / 4));
      for (let i = 1; i <= steps; i++) d += ` L ${bx + (bw * i) / steps} ${my + (i % 2 ? -3 : 0)}`;
      el('path', { d, fill: 'none', stroke: COLORS.vibrato, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, svg);
    }
  }

  const head = el('line', { x1: PAD, x2: PAD, y1: 0, y2: H, stroke: COLORS.head, 'stroke-width': 2, visibility: 'hidden' }, svg);
  return {
    setPlayhead(beat) {
      if (beat == null) return head.setAttribute('visibility', 'hidden');
      head.setAttribute('x1', x(beat));
      head.setAttribute('x2', x(beat));
      head.setAttribute('visibility', 'visible');
    }
  };
}
