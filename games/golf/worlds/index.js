// World list for the client. It holds only light data: names, colors, and file sizes.
// The game lists only finished worlds. Add a world here after its folder is ready.
export const WORLDS = [
  {
    id: 'kuil', name: 'Kuil Melayang', look: 'Candi di atas awan saat senja', tip: 'Portal melempar bola ke sisi lain. Lihat arah panah cahaya sebelum masuk.',
    colors: ['#ff9a56', '#5b2a6e'], files: { 'batu_c.webp': 88282, 'batu_n.webp': 146058, 'lantai_c.webp': 19446, 'lantai_n.webp': 10058, 'lantai_r.webp': 10180, 'ukir_c.webp': 194682, 'ukir_n.webp': 228946 }, js: 35181
  },
  {
    id: 'gunung', name: 'Gunung Api', look: 'Kolom basal di atas danau lava', tip: 'Meriam melontarkan bola jauh ke depan. Titian retak runtuh setelah dilewati dua kali.',
    colors: ['#ff5a1c', '#1a1020'], files: { 'tebing_c.webp': 19828, 'tebing_n.webp': 107940, 'ubin_c.webp': 61270, 'ubin_n.webp': 111510 }, js: 30959
  },
  {
    id: 'pasar', name: 'Pasar Malam', look: 'Lampu neon dan lentera di bawah hujan', tip: 'Masuk ke kabin bawah bianglala untuk naik ke panggung. Gerobak yang lewat mendorong bola.',
    colors: ['#ff3ea5', '#141a3c'], files: { 'kayu_c.webp': 13730, 'kayu_n.webp': 15278, 'ubin_c.webp': 113898, 'ubin_n.webp': 44154 }, js: 80079
  },
  {
    id: 'laut', name: 'Laut Dalam', look: 'Karang berwarna dan kapal karam di dasar laut', tip: 'Arus mendorong bola searah panah. Gelembung besar mengangkat bola ke tempat tinggi.',
    colors: ['#ff7a6b', '#0a3a5c'], files: { 'karang_c.webp': 102136, 'karang_n.webp': 127728, 'kayu_c.webp': 32290, 'lantai_c.webp': 115010, 'lantai_n.webp': 225368 }, js: 82881
  },
  {
    id: 'kutub', name: 'Kutub Beku', look: 'Gua es dan salju di bawah aurora', tip: 'Es sangat licin, jadi pukul pelan. Es segi enam retak lalu pecah setelah dilewati.',
    colors: ['#58e6c8', '#1d2a63'], files: { 'papan_c.webp': 32290, 'papan_n.webp': 17598, 'salju_n.webp': 57614, 'tebing_n.webp': 122644 }, js: 67886
  },
  {
    id: 'jamur', name: 'Hutan Jamur', look: 'Jamur raksasa bercahaya dan kunang-kunang', tip: 'Jamur merah muda memantulkan bola. Daun teratai miring mengikuti berat bola, jadi jangan berhenti di tepinya.',
    colors: ['#ff4fb8', '#0b3b46'], files: {  }, js: 82724
  }
];
export const worldById = (id) => WORLDS.find((w) => w.id === id);
export const worldBytes = (w) => Object.values(w.files).reduce((a, b) => a + b, w.js);
