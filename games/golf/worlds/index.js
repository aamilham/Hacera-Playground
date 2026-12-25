// World list for the client. It holds only light data: names, colors, and file sizes.
// The game lists only finished worlds. Add a world here after its folder is ready.
export const WORLDS = [
  {
    id: 'kuil', name: 'Kuil Melayang', look: 'Candi di atas awan saat senja', tip: 'Portal melempar bola ke sisi lain. Lihat arah panah cahaya sebelum masuk.',
    colors: ['#ff9a56', '#5b2a6e'], files: { 'lantai_c.webp': 19446, 'lantai_n.webp': 10058, 'lantai_r.webp': 10180, 'ukir_c.webp': 194682, 'ukir_n.webp': 228946, 'batu_c.webp': 88282, 'batu_n.webp': 146058 }, js: 33616
  }
];
export const worldById = (id) => WORLDS.find((w) => w.id === id);
export const worldBytes = (w) => Object.values(w.files).reduce((a, b) => a + b, w.js);
