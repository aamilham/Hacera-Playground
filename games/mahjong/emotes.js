// Quick reactions. The list is fixed, so nobody can type. The room only checks and forwards them.
// Bots react in each client. All clients use the same random numbers, so every player sees the same reactions.
import { EMOJI, SAY } from '../golf/emotes.js';

export { EMOJI, SAY };
export const THROW = ['🩴', '🍅', '💩', '🌹', '🐔', '🥚'];

// id: list letter and index, for example 's2'
export const reactText = (id) => (typeof id === 'string' && /^[est]\d$/.test(id) ? { e: EMOJI, s: SAY, t: THROW }[id[0]][id[1]] : undefined);

// why: win, gift (the own discard gave the win away), lose, take (pong, kong, or chow), robbed (somebody took the own discard), flower, thrown, wait (a player is slow), draw (no winner)
const LINES = {
  Messi: { win: ['😌 Alhamdulillah', 'Pelan-pelan aja'], gift: ['Yah, salah baca 😶'], lose: ['Mainnya bagus'], take: ['Permisi ya'], robbed: ['Silakan'], flower: ['🌼'], thrown: ['😌'], wait: ['⌛'], draw: ['Seri, ngopi dulu ☕'] },
  Ronaldo: { win: ['SIUUU! 🔥', 'Narik sendiri dong 💪'], gift: ['Nggak mungkin! 😤'], lose: ['Wasitnya siapa?!'], take: ['Terpaksa nih'], robbed: ['Heh, itu punyaku!'], flower: ['Bunga buat juara 🌹'], thrown: ['😤'], wait: ['Aku sudah siap dari tadi'], draw: ['Aku tetap nomor satu'] },
  Neymar: { win: ['💃 Goyang dulu!', 'Lihat gayanya!'], gift: ['Aduh tanganku! 😭'], lose: ['WASIT! 😭'], take: ['Olé! 😜'], robbed: ['Pelanggaran! 🟥'], flower: ['Cocok di rambutku 💐'], thrown: ['Aduh! WASIT! 😭'], wait: ['Aku joget dulu 💃'], draw: ['VAR dulu dong!'] },
  Mbappe: { win: ['Kelamaan! 💨', '🏎️💨'], gift: ['Kecepetan buang 🫠'], lose: ['Kalah start doang'], take: ['Sikat! 💨', 'Gas!'], robbed: ['Cepet juga kamu'], flower: ['Bonus tarikan! 💨'], thrown: ['Nggak kena! 💨'], wait: ['Cepetan woy! ⏱️'], draw: ['Tembok habis, kelamaan sih'] },
  Haaland: { win: ['🧘', 'Lapar, menang, tidur'], gift: ['GRRR! 😡'], lose: ['Kerupukku mana? 😡'], take: ['SERUDUK! 🐂', 'Punyaku! 💥'], robbed: ['Awas kamu 😡'], flower: ['Bisa dimakan? 🌼'], thrown: ['🐂'], wait: ['Lapar...'], draw: ['Makan dulu yuk'] },
  Zidane: { win: ['Sabar itu indah 😏', 'Elegan, kan?'], gift: ['Hmm. 😑'], lose: ['Belum waktunya'], take: ['Sekali-sekali'], robbed: ['Sabar...'], flower: ['Cantik 🌸'], thrown: ['🙂'], wait: ['☕'], draw: ['Yang penting tenang'] },
  Maradona: { win: ['Tangan Tuhan! ✋', '🤪'], gift: ['Wkwkwk sengaja 🤪'], lose: ['Curang! Itu gayaku!'], take: ['Hehehe 😈'], robbed: ['Copet! 😈'], flower: ['Buat ayam 🐔'], thrown: ['Enak nih 😋'], wait: ['Zzz... 😴'], draw: ['Temboknya kabur 🤪'] }
};
const CHANCE = { win: 1, gift: 0.9, lose: 0.35, take: 0.4, robbed: 0.3, flower: 0.25, thrown: 0.65, wait: 0.5, draw: 0.5 };
const pick = (list, r) => list[Math.floor(r() * list.length)];

/** What a bot does: { text } or { text, to } for a throw, or null. foe: the player who caused it. */
export function botReact(name, why, rand, foe) {
  if (!LINES[name] || rand() > CHANCE[why]) return null;
  if (foe !== undefined && rand() < ({ thrown: 0.6, lose: 0.5, robbed: 0.35 }[why] || 0)) return { text: pick(THROW.slice(0, 3).concat('🥚'), rand), to: foe };
  return { text: pick(LINES[name][why], rand) };
}
