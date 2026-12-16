// The Lair's helper for bad signal. One small job, nothing else:
// keep The Lair's own page, styles and scripts on this device (the same files anyone can load),
// so the app still opens when there is no connection. The newest copy from the internet always wins.
// It never touches sign-in or the always-on helper; from the PC it only keeps small pictures (third job, below).
// Songs saved on the phone are kept and played by js/music.js ("lair-music-v1"), not by this file.
// Books opened on this device are kept by js/books.js ("lair-books-v1"), not by this file.
// Second job: play videos that were saved on this device (lair.js keeps them in "lair-videos-v1" in
// 8 MB pieces). The video player asks /_video/<id>/play for bits of the file; this answers from the pieces.
// Third job (16 Dec 2026, his ask: the Gallery took a long time to show pictures): the small pictures of the Gallery, the
// Vault and Watchables are kept on this device once seen ("lair-pics-v1"), so they show at once next time. Their links
// change every day (the signed pass t=), so they are kept under the link without it. Lock or signing out deletes them.

const SHELL = 'lair-os-v78';
const VIDEOS = 'lair-videos-v1';
const VIDEO_PATH = /^\/_video\/([a-f0-9]{32})\/play$/;
const SHELL_PATHS = /^\/(lair(\.html)?|manifest\.json|(css|js|icons)\/[^?]+)$/;
const PICS = 'lair-pics-v1';
const PICS_MAX = 6000; // about 60 MB of small pictures; the oldest go first
const PIC_HOSTS = /^(vault\.ibadhasan\.com|home\.ibadhasan\.com:8443)$/;
const WAIT_MS = 3500; // on a weak signal, fall back to the saved copy after this long

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('lair-os-') && n !== SHELL).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// Lock or signing out: the kept small pictures go (asked here, so this worker stops using them at once)
self.addEventListener('message', (event) => { if (event.data && event.data.forget === 'pics') event.waitUntil(caches.delete(PICS)); });

// lair.js sends the list of its own files once the page is up
self.addEventListener('message', (event) => {
  const keep = event.data && event.data.keep;
  if (!Array.isArray(keep)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    for (const item of new Set(keep)) {
      try {
        const url = new URL(item, self.location.origin);
        if (url.origin !== self.location.origin || !SHELL_PATHS.test(url.pathname)) continue;
        if (await cache.match(url.href)) continue;
        const res = await fetch(url.href, { cache: 'no-cache' });
        if (res.ok) { await cache.put(url.href, res); await keepOne(cache, url.href); }
      } catch { /* try again on the next visit */ }
    }
  })());
});

// Keep one copy per file: an older ?v= of the same file goes when a newer one is kept (Dec 2026: every version stayed
// until SHELL was raised, so the saved copies only grew).
async function keepOne(cache, href) {
  const want = new URL(href);
  for (const r of await cache.keys()) { const k = new URL(r.url); if (k.pathname === want.pathname && k.search !== want.search) await cache.delete(r); }
}
async function shell(request) {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(request, { ignoreVary: true });
  const fresh = fetch(request).then((res) => {
    if (res.ok) cache.put(request, res.clone()).then(() => keepOne(cache, request.url)).catch(() => {});
    return res;
  });
  if (!saved) return fresh;
  fresh.catch(() => {}); // the saved copy answers if this fails
  const late = new Promise((resolve) => setTimeout(() => resolve(null), WAIT_MS));
  try { return (await Promise.race([fresh, late])) || saved; } catch { return saved; }
}

// A saved video, read from its pieces. Players ask for a byte range (Safari always does), so answer 206.
async function savedVideo(request, id) {
  const cache = await caches.open(VIDEOS);
  const metaRes = await cache.match(`/_video/${id}/meta`);
  const m = metaRes && (await metaRes.json().catch(() => null));
  if (!m || !m.done) return new Response('Not saved on this device', { status: 404 });
  const size = m.size;
  const head = { 'Content-Type': m.type || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  let start = 0; let end = size - 1; let partial = false;
  const range = request.headers.get('range');
  if (range) {
    const r = /^bytes=(\d*)-(\d*)/.exec(range);
    if (r && r[1] === '' && r[2] !== '') { start = Math.max(0, size - Number(r[2])); }
    else if (r) { start = Number(r[1] || 0); if (r[2] !== '') end = Math.min(Number(r[2]), size - 1); }
    if (!r || start >= size || start > end) return new Response(null, { status: 416, headers: { ...head, 'Content-Range': `bytes */${size}` } });
    partial = true;
  }
  // hand the bytes over one piece at a time, so a whole film never sits in memory
  let pos = start;
  const body = new ReadableStream({
    async pull(ctrl) {
      if (pos > end) { ctrl.close(); return; }
      const n = Math.floor(pos / m.chunk);
      const piece = await cache.match(`/_video/${id}/${n}`);
      if (!piece) { ctrl.error(new Error('A piece of this video is missing.')); return; }
      const buf = await piece.arrayBuffer();
      const from = pos - n * m.chunk; const to = Math.min(buf.byteLength, end - n * m.chunk + 1);
      ctrl.enqueue(new Uint8Array(buf, from, to - from));
      pos = n * m.chunk + to;
    },
  });
  const headers = { ...head, 'Content-Length': String(end - start + 1) };
  if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status: partial ? 206 : 200, headers });
}

// A small picture from the PC: the kept copy, else from the PC (then kept). Kept under the internet address without the
// pass, so one from the home Wi-Fi door and one through the internet are the same picture.
let picPuts = 0;
async function smallPic(request, url) {
  const key = `https://vault.ibadhasan.com/api/drive/preview?p=${encodeURIComponent(url.searchParams.get('p') || '')}&v=${url.searchParams.get('v') || ''}&size=${url.searchParams.get('size')}`;
  const cache = await caches.open(PICS);
  const saved = await cache.match(key);
  if (saved) return saved;
  let res;
  try { res = await fetch(request.url, { mode: 'cors', credentials: 'omit' }); } catch { return fetch(request); }
  if (res.ok && res.type === 'cors') {
    cache.put(key, res.clone()).then(async () => {
      if (++picPuts % 200) return;
      const keys = await cache.keys();
      for (const k of keys.slice(0, Math.max(0, keys.length - PICS_MAX))) await cache.delete(k);
    }).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (PIC_HOSTS.test(url.host) && url.pathname === '/api/drive/preview' && /^(thumb|wide)$/.test(url.searchParams.get('size') || '') && url.searchParams.get('p')) {
    event.respondWith(smallPic(request, url)); return;
  }
  if (url.origin !== self.location.origin) return;
  const v = VIDEO_PATH.exec(url.pathname);
  if (v) { event.respondWith(savedVideo(request, v[1])); return; }
  if (SHELL_PATHS.test(url.pathname)) event.respondWith(shell(request));
});
