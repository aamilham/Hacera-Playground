// Runtime configuration for Hacera Playground online multiplayer (Cloudflare Worker)

/**
 * After deploying `worker/` via `npx wrangler deploy`, you can hardcode your
 * permanent Worker URL here (e.g. 'https://hacera-playground-rooms.<subdomain>.workers.dev'),
 * or set it at runtime in the UI / via `?server=https://...` query parameter.
 */
export const DEFAULT_WORKER_URL = 'https://hacera-playground-rooms.aamilham13.workers.dev';

const WORKER_URL_KEY = 'hacera_worker_url';
const PLAYER_ID_KEY = 'hacera_player_id';
const NICKNAME_KEY = 'hacera_nickname';

export function normalizeWorkerUrl(rawUrl) {
  if (!rawUrl) return '';
  return String(rawUrl).trim().replace(/\/+$/, '');
}

export function getWorkerBaseUrl() {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = normalizeWorkerUrl(params.get('server'));
    if (fromQuery) {
      setWorkerBaseUrl(fromQuery);
      return fromQuery;
    }

    if (window.HACERA_WORKER_URL) {
      return normalizeWorkerUrl(window.HACERA_WORKER_URL);
    }

    try {
      const saved = normalizeWorkerUrl(localStorage.getItem(WORKER_URL_KEY));
      if (saved) return saved;
    } catch {
      // Ignore storage restriction
    }

    if (DEFAULT_WORKER_URL) {
      return normalizeWorkerUrl(DEFAULT_WORKER_URL);
    }

    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://127.0.0.1:8787';
    }
  }
  return normalizeWorkerUrl(DEFAULT_WORKER_URL);
}

export function setWorkerBaseUrl(url) {
  const clean = normalizeWorkerUrl(url);
  try {
    if (clean) {
      localStorage.setItem(WORKER_URL_KEY, clean);
    } else {
      localStorage.removeItem(WORKER_URL_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
  return clean;
}

export function getOrCreatePlayerId() {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `p-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return `p-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getSavedNickname() {
  try {
    return localStorage.getItem(NICKNAME_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedNickname(name) {
  try {
    localStorage.setItem(NICKNAME_KEY, String(name || '').trim());
  } catch {
    // Ignore storage restriction
  }
}
