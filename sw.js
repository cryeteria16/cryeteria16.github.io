// The Lair's helper for bad signal. One small job, nothing else:
// keep The Lair's own page, styles and scripts on this device (the same files anyone can load),
// so the app still opens when there is no connection. The newest copy from the internet always wins.
// It never touches sign-in or the always-on helper; from the PC it only keeps small pictures (third job, below).
// Songs saved on the phone are kept and played by js/music.js ("lair-music-v1"), not by this file.
// Books opened on this device are kept by js/books.js ("lair-books-v1"), not by this file.
// Second job: play videos that were saved on this device (lair.js keeps them in "lair-videos-v1" in
// 8 MB pieces). The video player asks /_video/<id>/play for bits of the file; this answers from the pieces.
// Third job (16 Dec 2026: the Gallery took a long time to show pictures): the small pictures of the Gallery, the
// Vault, Watchables and Music are kept on this device once seen ("lair-pics-v1"), so they show at once next time. Their links
// change every day (the signed pass t=), so they are kept under the link without it. Lock or signing out deletes them.

const SHELL = 'lair-os-v185';
const VIDEOS = 'lair-videos-v1';
const VIDEO_PATH = /^\/_video\/([a-f0-9]{32})\/play$/;
// Fourth job (19 Dec 2026): the public pages too. The
// homepage in both looks, the PDF Tool and the 404 page, with their pictures and fonts, are kept like The Lair's own files;
// what the homepage asks the helper (/public/...: the owner's profile, wallpaper, homepage photos, the bookshelf) is kept as last
// seen ("site-data-v1"); the PDF Tool's two libraries from cdnjs are kept for good ("site-libs-v1", their links carry
// the version). All of it is public already. A page must have been opened once with a connection.
const SHELL_PATHS = /^\/((lair|index|horizon|pdf|404)(\.html)?|manifest\.json|favicon\.ico|(css|js|icons|img|fonts)\/[^?]+)?$/;
const PAGES = /^\/((lair|index|horizon|pdf|404)(\.html)?)?$/; // kept without their ?query, so /?open=film finds the saved /
const DATA = 'site-data-v1'; const DATA_MAX = 300;
const DATA_HOST = 'api.ibadhasan.com';
const LIBS = 'site-libs-v1';
const LIB_URL = /^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/(pdf-lib|pdf\.js|heic2any|lamejs|mammoth|xlsx|tesseract\.js)\/[\w.@-]+\/[\w./-]+\.js$/;
// The Games player (js/games.js): its engine comes from jsDelivr at a fixed version and is kept with the libraries above.
const ENGINE_URL = /^https:\/\/cdn\.jsdelivr\.net\/(npm\/(nostalgist|emulators|@zip\.js\/zip\.js)@[\d.]+\/[\w.+\/-]*|gh\/arianrhodsandlot\/retroarch-emscripten-build@v[\d.]+\/retroarch\/(mgba|fceumm|snes9x|genesis_plus_gx)_libretro\.zip)$/;
const PICS = 'lair-pics-v1';
const PICS_MAX = 6000; // about 60 MB of small pictures; the oldest go first
const PIC_HOSTS = /^(vault\.ibadhasan\.com|home\.ibadhasan\.com:8443)$/;
const WAIT_MS = 3500; // on a weak signal, fall back to the saved copy after this long

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await carryOver().catch(() => {});
    await self.clients.claim();
  })());
});

// A new version of this file used to throw the saved copy away at once, and it only came back the next time the page was
// loaded: open The Lair in between with a weak signal and Safari showed "FetchEvent.respondWith received an error"
// (22 Dec 2026). Now the old copy moves over first and each file is replaced when its newer one arrives.
async function carryOver() {
  const old = (await caches.keys()).filter((n) => n.startsWith('lair-os-') && n !== SHELL).reverse(); // newest first
  if (!old.length) return;
  const cache = await caches.open(SHELL);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  for (const name of old) {
    const from = await caches.open(name);
    const todo = (await from.keys()).filter((r) => !have.has(new URL(r.url).pathname));
    todo.forEach((r) => have.add(new URL(r.url).pathname));
    await Promise.all(todo.map(async (r) => { const res = await from.match(r, { ignoreVary: true }); if (res) await cache.put(r.url, res); }));
    await caches.delete(name);
  }
}

// Fifth job (25 Dec 2026): notifications, when switched on in Settings > Notifications. The helper sends them, sealed for
// this device. An iPhone shows them by itself (the same message is written in the form it reads without this file); every
// other browser hands them here. A tap opens The Lair at the right page, in the window that is already open if there is one.
self.addEventListener('push', (event) => {
  let n = {}; try { n = event.data.json().notification || {}; } catch { /* not ours */ }
  event.waitUntil(self.registration.showNotification(n.title || 'The Lair', { body: n.body || '', icon: '/icons/icon-192.png?v=2', data: { url: n.navigate || '/lair' }, silent: !!n.silent, ...(n.tag ? { tag: n.tag, renotify: true } : {}) }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url; try { url = new URL(event.notification.data.url, self.location.origin); } catch { url = new URL('/lair', self.location.origin); }
  if (url.origin !== self.location.origin) url = new URL('/lair', self.location.origin);
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => /^\/lair(\.html)?$/.test(new URL(c.url).pathname));
    if (!open) { await self.clients.openWindow(url.href); return; }
    open.postMessage({ open: url.hash.slice(1) }); await open.focus().catch(() => {});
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
    // A script names the scripts it loads later ('./clip.js?v=1'): those are kept too, so a page that was never opened
    // on this device still opens with no signal (23 Dec 2026: Handwriting and the Control room did not).
    const todo = [...new Set(keep)]; const seen = new Set(todo);
    const follow = async (res, url) => {
      if (!/^\/js\/[\w-]+\.js$/.test(url.pathname)) return;
      const text = await res.text().catch(() => '');
      for (const m of text.matchAll(/['"`](\.\/[\w-]+\.js\?v=\d+)['"`]/g)) { const next = new URL(m[1], url).href; if (!seen.has(next) && seen.size < 200) { seen.add(next); todo.push(next); } }
    };
    for (let i = 0; i < todo.length; i++) {
      const item = todo[i];
      try {
        const url = new URL(item, self.location.origin);
        if (url.origin !== self.location.origin || !SHELL_PATHS.test(url.pathname)) continue;
        const key = keyOf(url);
        const kept = await cache.match(key);
        // pages have no ?v=, so a kept one is asked for again after half a day; everything else is kept until its ?v= changes
        const old = kept && PAGES.test(url.pathname) && Date.now() - (Date.parse(kept.headers.get('date') || '') || 0) > 432e5;
        if (kept && !old) { if (/^\/pdf/.test(url.pathname)) keepLibs(kept); else await follow(kept, url); continue; }
        const res = await fetch(url.href, { cache: 'no-cache' });
        if (res.ok && !res.redirected) { if (/^\/pdf/.test(url.pathname)) keepLibs(res.clone()); else await follow(res.clone(), url); await cache.put(key, res); await keepOne(cache, key); }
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
const keyOf = (url) => (PAGES.test(url.pathname) ? url.origin + url.pathname : url.href);
// the PDF Tool's libraries, named in its page: kept the first time the page is
async function keepLibs(res) {
  try {
    const text = await res.text(); const cache = await caches.open(LIBS);
    for (const u of new Set(text.match(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/[\w.@/-]+\.js/g) || [])) {
      if (!LIB_URL.test(u) || (await cache.match(u))) continue;
      const r = await fetch(u, { mode: 'cors', credentials: 'omit' }); if (r.ok) await cache.put(u, r);
    }
  } catch { /* next time */ }
}
async function lib(request) {
  const cache = await caches.open(LIBS);
  const saved = await cache.match(request.url);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request.url, res.clone()).catch(() => {});
  return res;
}
// What the homepage asks the helper: the newest when there is a connection, else what was last seen
let dataPuts = 0;
async function siteData(request) {
  const cache = await caches.open(DATA);
  const fresh = fetch(request).then((res) => {
    if (res.ok || res.type === 'opaque') cache.put(request.url, res.clone()).then(async () => {
      if (++dataPuts % 50) return;
      const keys = await cache.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - DATA_MAX))) await cache.delete(k);
    }).catch(() => {});
    return res;
  });
  const saved = await cache.match(request.url);
  if (!saved) return fresh;
  fresh.catch(() => {});
  const late = new Promise((resolve) => setTimeout(() => resolve(null), WAIT_MS));
  try { return (await Promise.race([fresh, late])) || saved; } catch { return saved; }
}
// 2 Jan 2027, a faster opening: every file used to be asked for on the internet first, also the ones already here, one
// after another as each names the next (about 2 s on a phone before anything showed). Now:
// - a file with ?v= in its address is what its number says, so the kept copy answers at once. Each is asked for once more,
//   a quarter of an hour after it was kept, in case it was fetched while a new version was still on its way out (SURE).
// - /lair itself: the kept page opens at once, the newest is fetched behind it with the files it names, and is there at the
//   next opening. A reload, a page not checked for a week, or no kept copy: the internet first, as before.
const SURE = 'lair-sure-v1'; const SURE_KEY = '/_sure.json';
let sure = null; let sureT = 0;
async function sureList() {
  if (!sure) { const r = await (await caches.open(SURE)).match(SURE_KEY); sure ||= new Set((r && (await r.json().catch(() => null))) || []); }
  return sure;
}
function sureSave() { clearTimeout(sureT); sureT = setTimeout(async () => { (await caches.open(SURE)).put(SURE_KEY, new Response(JSON.stringify([...sure].slice(-600)))).catch(() => {}); }, 1500); }
const ageOf = (res) => Date.now() - (Date.parse(res.headers.get('date') || '') || 0);
async function checkOnce(key, saved) {
  if (ageOf(saved) < 9e5) return;
  const list = await sureList(); if (list.has(key)) return;
  await new Promise((resolve) => setTimeout(resolve, 5000)); // the page first
  if (list.has(key)) return;
  const res = await fetch(key, { cache: 'no-cache' }); if (!res.ok || res.redirected) return;
  await (await caches.open(SHELL)).put(key, res); list.add(key); sureSave();
}
let lastOpen = 0; let wantFresh = 0;
self.addEventListener('message', (event) => { if (event.data && event.data.fresh) wantFresh = Date.now(); }); // the page is about to reload itself
let renewing = null;
const renewPage = (cache, key) => (renewing ||= (async () => {
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const res = await fetch(key, { cache: 'no-cache' }); if (!res.ok || res.redirected) return;
  const text = await res.clone().text();
  const old = await cache.match(key, { ignoreVary: true });
  if (!old || (await old.text()) !== text) {
    // its files first, so the new page never opens with half of them missing
    const todo = [...text.matchAll(/(?:src|href)="(\/(?:js|css)\/[\w./-]+\?v=\d+)"/g)].map((m) => new URL(m[1], key).href); const seen = new Set(todo);
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]; let r = await cache.match(u, { ignoreVary: true });
      if (!r) { r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) return; await cache.put(u, r.clone()); }
      if (/\.js\?/.test(u)) for (const m of (await r.text()).matchAll(/['"`](\.\/[\w-]+\.js\?v=\d+|\/css\/[\w-]+\.css\?v=\d+)['"`]/g)) { const next = new URL(m[1], u).href; if (!seen.has(next) && seen.size < 250) { seen.add(next); todo.push(next); } }
    }
  }
  await cache.put(key, res);
})().catch(() => {}).finally(() => { renewing = null; }));

async function shell(request, event) {
  const cache = await caches.open(SHELL); const url = new URL(request.url);
  const key = keyOf(url);
  const saved = (await cache.match(key, { ignoreVary: true })) || (await caches.match(key, { ignoreVary: true }));
  const again = request.cache === 'reload' || request.cache === 'no-cache' || request.cache === 'no-store';
  if (saved && !again && /^\/(js|css|icons|img|fonts)\//.test(url.pathname) && /^\?v=\d+$/.test(url.search)) {
    event.waitUntil(checkOnce(key, saved).catch(() => {})); return saved;
  }
  if (saved && /^\/lair(\.html)?$/.test(url.pathname) && request.mode === 'navigate') {
    const top = request.destination !== 'iframe'; const soon = top && Date.now() - lastOpen < 15_000; if (top) lastOpen = Date.now();
    if (!again && !soon && Date.now() - wantFresh > 15_000 && ageOf(saved) < 6048e5) { if (top) event.waitUntil(renewPage(cache, key)); return saved; }
  }
  const fresh = fetch(request).then((res) => {
    if (res.ok && !res.redirected) { if (/\/pdf(\.html)?$/.test(key)) keepLibs(res.clone()); cache.put(key, res.clone()).then(() => keepOne(cache, key)).catch(() => {}); }
    return res;
  });
  if (!saved) return fresh.catch((err) => noCopy(request, cache, key, err));
  fresh.catch(() => {}); // the saved copy answers if this fails
  const late = new Promise((resolve) => setTimeout(() => resolve(null), WAIT_MS));
  try { const res = await Promise.race([fresh, late]); return res && res.status < 500 ? res : saved; } catch { return saved; }
}

// The internet failed and there is no saved copy of exactly this file: one more try (a phone just woken often has no
// connection for a moment), then an older copy of the same file, then, for a page, a plain page of our own that tries
// again by itself. Never the browser's error.
async function noCopy(request, cache, key, err) {
  await new Promise((resolve) => setTimeout(resolve, 900));
  try {
    const res = await fetch(request.url, { credentials: 'same-origin' });
    if (res.ok && !res.redirected) cache.put(key, res.clone()).then(() => keepOne(cache, key)).catch(() => {});
    if (!res.redirected || request.mode !== 'navigate') return res;
  } catch { /* still nothing */ }
  const other = await cache.match(key, { ignoreSearch: true, ignoreVary: true });
  if (other) return other;
  if (request.mode !== 'navigate') throw err;
  return new Response(WAITING, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
const WAITING = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>No connection</title><style>
html{background:#000;color:#eee;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,sans-serif}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box}
h1{font-size:20px;font-weight:600;margin:0 0 6px}p{margin:0 0 22px;color:#a5a5a5;max-width:300px}
button{font:inherit;color:#fff;background:#2a2a2a;border:1px solid #555;border-radius:8px;padding:11px 24px;min-height:44px}
</style></head><body><h1>No connection right now</h1><p id="s">This page opens by itself as soon as the internet answers.</p><button id="b">Try again</button><script>
var waits=[2,4,8,15,30,60],n=0,timer=0,busy=false;
function next(){clearTimeout(timer);if(n<waits.length)timer=setTimeout(go,waits[n++]*1000);}
function go(){if(busy||document.hidden)return;busy=true;clearTimeout(timer);
fetch(location.href,{cache:'no-store'}).then(function(r){if(r.ok)location.reload();else throw 0;}).catch(function(){busy=false;document.getElementById('b').textContent='Try again';next();});}
document.getElementById('b').onclick=function(){n=0;this.textContent='Trying\u2026';go();};
addEventListener('online',function(){n=0;go();});document.addEventListener('visibilitychange',function(){if(!document.hidden){n=0;go();}});next();
</script></body></html>`;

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
// What to keep it under, or '' when it is not one to keep. 23 Dec 2026: also Watchables' posters and Music's covers; their
// links change every day too, so all of them came down again each day. A cover is named after the picture itself (k); a
// poster's link says when it was saved (v), so a better one found later is not hidden by the kept one.
function picKey(url) {
  const q = (k) => url.searchParams.get(k) || ''; const at = 'https://vault.ibadhasan.com';
  if (url.pathname === '/api/drive/preview' && /^(thumb|wide|row)$/.test(q('size')) && q('p')) return `${at}${url.pathname}?p=${encodeURIComponent(q('p'))}&v=${q('v')}&size=${q('size')}`;
  if (url.pathname === '/api/drive/page' && q('p')) return `${at}${url.pathname}?p=${encodeURIComponent(q('p'))}&v=${q('v')}`;
  if (url.pathname === '/api/videos/art' && q('p')) return `${at}${url.pathname}?p=${encodeURIComponent(q('p'))}&v=${q('v')}&w=${q('w')}`;
  if (url.pathname === '/api/music/cover' && q('k') && q('t')) return `${at}${url.pathname}?k=${encodeURIComponent(q('k'))}`;
  return '';
}
async function smallPic(request, key) {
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
  const pic = PIC_HOSTS.test(url.host) && picKey(url);
  if (pic) { event.respondWith(smallPic(request, pic)); return; }
  if (url.host === DATA_HOST && url.pathname.startsWith('/public/')) { event.respondWith(siteData(request)); return; }
  if (LIB_URL.test(url.href) || ENGINE_URL.test(url.href)) { event.respondWith(lib(request)); return; }
  if (url.origin !== self.location.origin) return;
  const v = VIDEO_PATH.exec(url.pathname);
  if (v) { event.respondWith(savedVideo(request, v[1])); return; }
  if (SHELL_PATHS.test(url.pathname)) event.respondWith(shell(request, event));
});
