// World list for the client. It holds only light data: names, colors, and file sizes.
// The game lists only finished worlds. Add a world here after its folder is ready.
export const WORLDS = [
  {
    id: 'kuil', name: 'Kuil Melayang', look: 'Candi di atas awan saat senja', tip: 'Portal melempar bola ke sisi lain. Lihat arah panah cahaya sebelum masuk.',
    colors: ['#ff9a56', '#5b2a6e'], files: { 'batu_c.webp': 88282, 'batu_n.webp': 146058, 'lantai_c.webp': 19446, 'lantai_n.webp': 10058, 'lantai_r.webp': 10180, 'ukir_c.webp': 194682, 'ukir_n.webp': 228946 }, js: 35520
  },
  {
    id: 'gunung', name: 'Gunung Api', look: 'Kolom basal di atas danau lava', tip: 'Meriam melontarkan bola jauh ke depan. Titian retak runtuh setelah dilewati dua kali.',
    colors: ['#ff5a1c', '#1a1020'], files: { 'tebing_c.webp': 19828, 'tebing_n.webp': 107940, 'ubin_c.webp': 61270, 'ubin_n.webp': 111510 }, js: 31262
  },
  {
    id: 'pasar', name: 'Pasar Malam', look: 'Lampu neon dan lentera di bawah hujan', tip: 'Masuk ke kabin bawah bianglala untuk naik ke panggung. Gerobak yang lewat mendorong bola.',
    colors: ['#ff3ea5', '#141a3c'], files: { 'kayu_c.webp': 13730, 'kayu_n.webp': 15278, 'ubin_c.webp': 113898, 'ubin_n.webp': 44154 }, js: 80435
  },
  {
    id: 'laut', name: 'Laut Dalam', look: 'Karang berwarna dan kapal karam di dasar laut', tip: 'Arus mendorong bola searah panah. Gelembung besar mengangkat bola ke tempat tinggi.',
    colors: ['#ff7a6b', '#0a3a5c'], files: { 'karang_c.webp': 102136, 'karang_n.webp': 127728, 'kayu_c.webp': 32290, 'lantai_c.webp': 115010, 'lantai_n.webp': 225368 }, js: 83267
  },
  {
    id: 'kutub', name: 'Kutub Beku', look: 'Gua es dan salju di bawah aurora', tip: 'Es sangat licin, jadi pukul pelan. Es segi enam retak lalu pecah setelah dilewati.',
    colors: ['#58e6c8', '#1d2a63'], files: { 'papan_c.webp': 32290, 'papan_n.webp': 17598, 'salju_n.webp': 57614, 'tebing_n.webp': 122644 }, js: 68254
  },
  {
    id: 'jamur', name: 'Hutan Jamur', look: 'Jamur raksasa bercahaya dan kunang-kunang', tip: 'Jamur merah muda memantulkan bola. Daun teratai miring mengikuti berat bola, jadi jangan berhenti di tepinya.',
    colors: ['#ff4fb8', '#0b3b46'], files: {  }, js: 83062
  },
  {
    id: 'sawit', name: 'Ladang Sawit', look: 'Kebun sawit berlumpur di sore keemasan', tip: 'Truk mendorong bola ke parit. Lihat bayangan biru truk, lalu atur waktu pukulan.',
    colors: ['#ff8a24', '#3a1a10'], files: { 'kayu_c.webp': 32290, 'kayu_n.webp': 17598, 'kulit_n.webp': 78060, 'tanah_c.webp': 104018, 'tanah_n.webp': 251280 }, js: 101007
  },
  {
    id: 'stasiun', name: 'Stasiun Antariksa', look: 'Stasiun putih di atas planet biru', tip: 'Pukul kuat dari landasan ungu agar bola melayang. Saklar mematikan gravitasi di celah.',
    colors: ['#ff7a1c', '#0a1430'], files: {  }, js: 78971
  },
  {
    id: 'pabrik', name: 'Pabrik Robot', look: 'Aula mesin emas penuh roda gigi', tip: 'Ban berjalan membawa bola searah panah. Hijau menuju lubang, oranye menjauhkan bola.',
    colors: ['#f0a83c', '#1c2740'], files: { 'alur_n.webp': 25500 }, js: 72583
  },
  {
    id: 'permen', name: 'Kota Permen', look: 'Kota kue di atas sungai cokelat', tip: 'Agar-agar hijau melempar bola ke tingkat atas. Hindari karamel, bola hampir berhenti di sana.',
    colors: ['#ff86ad', '#5b2c18'], files: {  }, js: 74722
  },
  {
    id: 'makam', name: 'Makam Pasir', look: 'Makam emas gelap dengan sorotan matahari', tip: 'Tunggu pintu kamar putar sejajar jalur, lalu pukul. Pasir menahan laju bola.',
    colors: ['#ffb648', '#24140c'], files: { 'batu_c.webp': 128632, 'batu_n.webp': 197422, 'pasir_n.webp': 55886 }, js: 79186
  }
];
export const worldById = (id) => WORLDS.find((w) => w.id === id);
export const worldBytes = (w) => Object.values(w.files).reduce((a, b) => a + b, w.js);
