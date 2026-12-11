// Shared WebSocket room client for Hacera Playground (Cloudflare Durable Objects)

export function toWebSocketUrl(httpBaseUrl) {
  const clean = String(httpBaseUrl || '').trim().replace(/\/+$/, '');
  if (clean.startsWith('https://')) return `wss://${clean.slice('https://'.length)}`;
  if (clean.startsWith('http://')) return `ws://${clean.slice('http://'.length)}`;
  return clean;
}

export async function checkServerHealth(workerBaseUrl) {
  const res = await fetch(`${workerBaseUrl}/api/health`);
  if (!res.ok) throw new Error(`Server error (${res.status})`);
  return res.json();
}

export async function createOnlineRoom(workerBaseUrl, game = '') {
  const res = await fetch(`${workerBaseUrl}/api/rooms${game ? `?game=${game}` : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `Gagal membuat room (${res.status})`);
  }
  return res.json();
}

export class RoomSocketClient {
  constructor({ workerBaseUrl, roomCode, playerId, playerName, onEvent }) {
    this.workerBaseUrl = workerBaseUrl;
    this.roomCode = String(roomCode || '').trim().toUpperCase();
    this.playerId = playerId;
    this.playerName = playerName;
    this.onEvent = onEvent || (() => {});
    this.ws = null;
    this.closedByUser = false;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
  }

  connect() {
    this.closedByUser = false;
    this.openSocket();
  }

  openSocket() {
    const wsBase = toWebSocketUrl(this.workerBaseUrl);
    const params = new URLSearchParams({
      playerId: this.playerId,
      name: this.playerName
    });
    const url = `${wsBase}/api/rooms/${encodeURIComponent(this.roomCode)}/ws?${params.toString()}`;

    this.onEvent({ type: 'connection', status: 'connecting' });
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.reconnectAttempts = 0;
      this.onEvent({ type: 'connection', status: 'connected' });
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(event.data);
        this.onEvent(msg);
      } catch {
        // Ignore malformed frame
      }
    });

    ws.addEventListener('close', () => {
      this.onEvent({ type: 'connection', status: 'disconnected' });
      if (!this.closedByUser && this.reconnectAttempts < 5) {
        const delay = Math.min(4000, 700 * Math.pow(1.5, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
      }
    });

    ws.addEventListener('error', () => {
      this.onEvent({
        type: 'error',
        message: 'Koneksi ke server room bermasalah. Pastikan URL Cloudflare Worker aktif.'
      });
    });
  }

  send(type, payload = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type, ...payload }));
    return true;
  }

  close() {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close(1000, 'Client left room');
      this.ws = null;
    }
  }
}
