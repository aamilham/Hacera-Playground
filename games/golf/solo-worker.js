// Solo play: the same room logic as online, in a Web Worker. Bot decisions never slow down the picture.
import * as Room from './room.js';

const ME = 'saya';
let room, timer, tries = 0, queue = Promise.resolve();

// A retry needs a new URL, because a browser can remember a failed import.
async function courses() {
  for (const id of room.worlds) if (!Room.hasCourse(id)) Room.registerCourse((await import(`./worlds/${id}/course.js${tries ? `?r=${tries}` : ''}`)).default);
}

function send(out) {
  const now = Date.now(), view = Room.viewFor(room, ME, now);
  postMessage(out?.replay ? { ...out, room: view } : { type: 'room_state', room: view });
  clearTimeout(timer);
  const at = Room.nextDeadline(room);
  if (at) timer = setTimeout(() => { const o = Room.tick(room, Date.now()); if (o) send(o); else if (Room.nextDeadline(room)) send(); }, Math.max(1, at - Date.now()));
}

async function handle(d) {
  const now = Date.now();
  if (d.type === 'init') {
    room = Room.createGolfRoom('SOLO'); room.solo = true;
    Room.joinGolf(room, ME, d.name, now);
    for (let i = 0; i < 3; i++) Room.actGolf(room, ME, { type: 'add_bot' }, now + i);
    return send();
  }
  if (d.type === 'pause') { clearTimeout(timer); if (room.ends) { room.left = Math.max(1, room.ends - now); room.ends = 0; } return; }
  if (d.type === 'resume') { if (room.left) { room.ends = now + room.left; room.left = 0; } return send(Room.tick(room, now)); }
  if (d.type === 'react') { const r = Room.reactGolf(room, ME, d, now); return r && postMessage(r); }
  const res = Room.actGolf(room, ME, d, now);
  if (!res.ok) return postMessage({ type: 'error', message: res.error });
  if (d.type === 'start_game') try { await courses(); } catch (e) { tries++; Room.actGolf(room, ME, { type: 'back_to_lobby' }, now); send(); throw e; }
  send(res.out);
}
onmessage = ({ data }) => { queue = queue.then(() => handle(data)).catch((e) => postMessage({ type: 'error', message: `Gagal memuat: ${e.message}` })); };
