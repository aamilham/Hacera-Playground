// Solo play: the same room logic as online, in a Web Worker. Bot decisions never slow down the picture.
import * as Room from './room.js';

const ME = 'saya';
let room, timer;

function send() {
  const now = Date.now();
  postMessage({ type: 'room_state', room: Room.viewFor(room, ME, now) });
  clearTimeout(timer);
  const at = Room.nextDeadline(room);
  if (at) timer = setTimeout(() => { Room.tick(room, Date.now()); send(); }, Math.max(1, at - now));
}

onmessage = ({ data: d }) => {
  const now = Date.now();
  if (d.type === 'init') {
    room = Room.createMahjongRoom('SOLO'); room.solo = true; Room.setMode(room, d.mode, d.level);
    Room.joinMahjong(room, ME, d.name, now);
  } else if (d.type === 'pause') { clearTimeout(timer); return Room.sleep(room, now); }
  else if (d.type === 'resume') Room.wake(room, now);
  else if (d.type === 'react') { const r = Room.reactMahjong(room, ME, d, now); return r && postMessage(r); }
  else {
    const res = Room.actMahjong(room, ME, d, now);
    if (!res.ok) return postMessage({ type: 'error', message: res.error });
  }
  send();
};
