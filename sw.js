// The Lair's helper for bad signal. One small job, nothing else:
// keep The Lair's own page, styles and scripts on this device (the same files anyone can load),
// so the app still opens when there is no connection. The newest copy from the internet always wins.
// It never touches sign-in, private files, or anything going to the always-on helper or the PC.
// Songs saved on the phone are kept and played by js/music.js ("lair-music-v1"), not by this file.

const SHELL = 'lair-os-v17';
const SHELL_PATHS = /^\/(lair(\.html)?|manifest\.json|(css|js|icons)\/[^?]+)$/;
const WAIT_MS = 3500; // on a weak signal, fall back to the saved copy after this long

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('lair-os-') && n !== SHELL).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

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
        if (res.ok) await cache.put(url.href, res);
      } catch { /* try again on the next visit */ }
    }
  })());
});

async function shell(request) {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(request, { ignoreVary: true });
  const fresh = fetch(request).then((res) => {
    if (res.ok) cache.put(request, res.clone()).catch(() => {});
    return res;
  });
  if (!saved) return fresh;
  fresh.catch(() => {}); // the saved copy answers if this fails
  const late = new Promise((resolve) => setTimeout(() => resolve(null), WAIT_MS));
  try { return (await Promise.race([fresh, late])) || saved; } catch { return saved; }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && SHELL_PATHS.test(url.pathname)) event.respondWith(shell(request));
});
