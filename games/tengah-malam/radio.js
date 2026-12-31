// The radio: three synthesized stations, or music files from the device.
import { play, setLevel } from '/games/golf/audio.js';
import { SECTIONS, STATIONS } from './songs.js';

let id = 'mati', song = 0, time = 0, bad = 0, urls = [], names = [], show = () => {};
const tape = new Audio(); tape.volume = 0.8;
tape.addEventListener('ended', () => { bad = 0; next(); });
tape.addEventListener('error', () => { if (id !== 'file') return; if (++bad < urls.length) next(); else { tune('mati'); show('File musik ini tidak bisa diputar.'); } });

export const hasFiles = () => urls.length > 0;

/** files: a FileList. The files stay on the device, and the browser forgets them when the page closes. */
export function setFiles(files) { urls.forEach((u) => URL.revokeObjectURL(u)); const a = [...files]; urls = a.map((f) => URL.createObjectURL(f)); names = a.map((f) => f.name.replace(/\.[^.]+$/, '')); song = 0; }

/** to: a station, 'file', 'spotify' (plays outside the game), or 'mati'. onSong: shows the text about the song that starts. */
export function tune(to, onSong = show) {
  id = to; show = onSong; bad = 0; tape.pause(); play(null);
  if (id === 'file') { song = 0; start(); } else if (STATIONS[id]) { song = Math.floor(Math.random() * STATIONS[id].songs.length); start(); } else show(id === 'spotify' ? '♪ Spotify' : '♪ Radio mati');
}
function next() { song++; start(); }
function start() {
  if (id === 'file') { song %= urls.length; tape.src = urls[song]; tape.play().catch(() => {}); show(`♪ ${names[song]}`); return; } // the error event handles bad files
  const S = STATIONS[id]; song %= S.songs.length; time = 0; setLevel(SECTIONS[0]); play(S.songs[song]); show(`♪ ${S.name}: ${S.songs[song].title}`);
}
export function muteTape(m) { tape.muted = m; }
export function pauseTape(p) { if (id === 'file') { if (p) tape.pause(); else tape.play().catch(() => {}); } }

/** Call for each frame while the player drives. */
export function update(dt) {
  if (!STATIONS[id]) return;
  time += dt; // 0.2: notes are planned a little before they sound
  const part = Math.floor((time + 0.2) / (8 * 240 / STATIONS[id].songs[song].bpm));
  if (part >= SECTIONS.length) next(); else setLevel(SECTIONS[part]);
}
