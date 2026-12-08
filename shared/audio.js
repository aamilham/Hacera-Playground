// Shared Web Audio API sound effects & mute state for Hacera Playground

const MUTE_KEY = 'hacera_sound_muted';
let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (isMuted()) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration = 0.08, type = 'sine', gainVal = 0.08, delay = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function isMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setMuted(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore storage restriction
  }
}

export function toggleMute() {
  const next = !isMuted();
  setMuted(next);
  if (!next) playClick();
  return next;
}

export function bindMuteButton(button) {
  if (!button) return;
  const syncLabel = () => {
    const muted = isMuted();
    button.textContent = muted ? '🔇 Suara Mati' : '🔊 Suara Aktif';
    button.setAttribute('aria-pressed', muted ? 'true' : 'false');
  };
  syncLabel();
  button.addEventListener('click', () => {
    toggleMute();
    syncLabel();
  });
}

export function playClick() {
  tone(520, 0.06, 'triangle', 0.07);
}

export function playPlace() {
  tone(440, 0.07, 'sine', 0.08);
  tone(620, 0.08, 'sine', 0.06, 0.04);
}

export function playExplode() {
  tone(320, 0.1, 'triangle', 0.09);
  tone(480, 0.11, 'sine', 0.07, 0.04);
}

export function playCapture() {
  tone(523.25, 0.08, 'triangle', 0.08);
  tone(659.25, 0.1, 'triangle', 0.08, 0.05);
}

export function playJoin() {
  tone(587.33, 0.08, 'sine', 0.07);
  tone(783.99, 0.12, 'sine', 0.07, 0.06);
}

export function playWin() {
  tone(523.25, 0.12, 'triangle', 0.09, 0);
  tone(659.25, 0.12, 'triangle', 0.09, 0.1);
  tone(783.99, 0.14, 'triangle', 0.09, 0.2);
  tone(1046.5, 0.28, 'triangle', 0.1, 0.32);
}
