// Quick reactions. The list is fixed, so nobody can type. The room only checks and forwards them.
// Bots react in each client. All clients use the same random numbers, so every player sees the same reactions.
export const EMOJI = ['😂', '😭', '😡', '🔥', '😎', '🙏'];
export const SAY = ['Makasih dorongannya', 'Hoki doang!', 'Buruan woy!', 'Yah, jatuh...', 'Nggak sengaja', 'GG'];
export const THROW = ['🩴', '🍅', '💩', '🌹'];

// id: list letter and index, for example 's2'
export const reactText = (id) => (typeof id === 'string' && /^[est]\d$/.test(id) ? { e: EMOJI, s: SAY, t: THROW }[id[0]][id[1]] : undefined);

// why: sink (the ball is in the hole), fall, knock (pushed a rival off), hit (a rival pushed it off), thrown (somebody threw something), wait (a player is slow)
const LINES = {
  Messi: { sink: ['😌', 'Santai aja'], fall: ['😶'], knock: ['Maaf ya'], hit: ['Hmm...'], thrown: ['😌'], wait: ['⌛'] },
  Ronaldo: { sink: ['SIUUU! 🔥', 'SIUUU!'], fall: ['Nggak mungkin! 😤'], knock: ['Minggir!', '💪'], hit: ['Berani ya? 😤'], thrown: ['😤'], wait: ['Aku sudah siap dari tadi'] },
  Neymar: { sink: ['💃', 'Lihat gayanya!'], fall: ['Aduh kakiku! 😭', 'WASIT! 😭'], knock: ['Olé! 😜'], hit: ['Pelanggaran! 😭', 'WASIT! 🟥'], thrown: ['Aduh! WASIT! 😭'], wait: ['Aku joget dulu 💃'] },
  Mbappe: { sink: ['Kelamaan! 💨', '🏎️💨'], fall: ['Kecepetan 🫠'], knock: ['Minggir, lagi buru-buru'], hit: ['Heh! 😠'], thrown: ['Nggak kena! 💨'], wait: ['Cepetan woy! ⏱️'] },
  Haaland: { sink: ['🧘', 'Gampang'], fall: ['GRRR! 😡'], knock: ['SERUDUK! 🐂', 'Bruk! 💥'], hit: ['Awas kamu 😡'], thrown: ['🐂'], wait: ['Lapar...'] },
  Zidane: { sink: ['Tenang saja 😏'], fall: ['Hmm. 😑'], knock: ['Elegan, kan?'], hit: ['🙂', 'Sabar...'], thrown: ['🙂'], wait: ['☕'] },
  Maradona: { sink: ['Tangan Tuhan! ✋', '🤪'], fall: ['Wkwkwk 🤪'], knock: ['Hehehe 😈'], hit: ['Curang! Itu gayaku!'], thrown: ['Enak nih 😋'], wait: ['Zzz... 😴'] }
};
const CHANCE = { sink: 0.65, fall: 0.45, knock: 0.7, hit: 0.65, thrown: 0.6, wait: 0.4 };
const pick = (list, r) => list[Math.floor(r() * list.length)];

/** What a bot does: { text } or { text, to } for a throw, or null. foe: the player who caused it. */
export function botReact(name, why, rand, foe) {
  if (!LINES[name] || rand() > CHANCE[why]) return null;
  if (foe !== undefined && rand() < (why === 'thrown' ? 0.6 : why === 'hit' ? 0.4 : 0)) return { text: pick(THROW.slice(0, 3), rand), to: foe };
  return { text: pick(LINES[name][why], rand) };
}
