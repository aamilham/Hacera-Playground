// World download with real progress. One download for each world and session. The browser cache keeps the files.
import { worldById, worldBytes } from '../worlds/index.js';
import '../kit.js'; // worlds import these two. Loaded here, a failed world download cannot break them.
import './props.js';

const BASE = new URL('../worlds/', import.meta.url).href;
const cache = new Map(); // id -> job
const tries = {};

async function fetchFile(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const reader = res.body.getReader(), parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); onBytes(value.length);
  }
  return new Blob(parts, { type: 'image/webp' });
}

/** Download one world. Returns { course, visual, open() }. onProgress gets 0 to 1. A failed download can be tried again. */
export function downloadWorld(id, onProgress = () => {}) {
  const hit = cache.get(id);
  if (hit) { hit.listeners.add(onProgress); onProgress(hit.progress); return hit.promise; }
  const w = worldById(id), total = worldBytes(w) || 1, job = { listeners: new Set([onProgress]), progress: 0 };
  let got = 0;
  const add = (n) => { got += n; job.progress = Math.min(1, got / total); job.listeners.forEach((f) => f(job.progress)); };
  job.promise = (async () => {
    const names = Object.keys(w.files), blobs = new Map();
    // A retry needs a new module URL, because the browser remembers a failed import.
    const v = tries[id] ? `?r=${tries[id]}` : '';
    const mods = Promise.all([import(`${BASE}${id}/course.js${v}`), import(`${BASE}${id}/visual.js${v}`)]).then((m) => { add(w.js); return m; });
    await Promise.all([mods, ...Array.from({ length: 3 }, async () => { while (names.length) { const n = names.shift(); blobs.set(n, await fetchFile(`${BASE}${id}/${n}`, add)); } })]);
    const [course, visual] = await mods;
    job.progress = 1; job.listeners.forEach((f) => f(1)); job.listeners.clear();
    return {
      course: course.default, visual,
      // Decode outside the main thread. Bitmaps are created for each use and closed when the world ends.
      async open() {
        const files = new Map();
        for (const [n, b] of blobs) files.set(n, await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
        return files;
      }
    };
  })();
  job.promise.catch(() => { tries[id] = (tries[id] || 0) + 1; cache.delete(id); });
  cache.set(id, job);
  return job.promise;
}
