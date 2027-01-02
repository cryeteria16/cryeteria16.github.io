// Where the PC is right now (2 Jan 2027): straight over the home Wi-Fi, or through the internet as always. The one place
// that decides it. lair.js asks here for lists, for a film and for the pieces of a film being kept on the device; without
// this file, or with anything wrong in it, lair.js goes through the internet exactly as before.
//
// The PC answers GET <home>/api/direct with { ok, whole }. Only whole === true (the owner's House mode is on, and this
// question really came in at home; lair-server direct.js) makes the home road the one in use. No answer, an older PC or
// House mode off: the internet. Asked once The Lair first wants something from the PC, then every 2 minutes while the page
// is on screen, when it comes back on screen and when the connection comes back. The question carries no sign-in.
//
//   base(write)   the address to use now. For a change (write) the home one only while the PC has answered there within
//                 15 seconds: a change that gets lost on the way is never sent a second time by itself
//   url(rest)     base() + rest
//   get(rest, init)   a piece of a file, whole: at home first; if that fails, once more through the internet
//   probe()       ask now -> 'home' | 'off' (the PC answers, House mode is off) | 'away' | 'never' (switched off on this device)
//   failed()      nothing came at home: the internet at once, and home is left alone for 2 minutes
//   answered()    something did come at home
//   isHome(), onChange(fn)
// Off for one device: localStorage 'lair.direct' = '0' (Settings › This device). Both addresses are fixed here; the sign-in
// goes to these two and to no address that came in an answer.
const TUNNEL = 'https://vault.ibadhasan.com';
const HOME = 'https://home.ibadhasan.com:8443';
const ASK_MS = 1500; const EVERY = 120_000; const REST = 120_000; const FRESH = 15_000;
const OLD = 150_000; // a page that was away for longer does not trust what it knew: it asks first
const QUIET = 8_000; // a film or a piece of one that stands still this long has lost the road

let home = false; let heard = 0; let restUntil = 0; let begun = false; let asking = null; let was = false;
const told = new Set();
const off = () => { try { return localStorage.getItem('lair.direct') === '0'; } catch { return false; } };
const seen = () => document.visibilityState === 'visible';
export const isHome = () => home && !off() && Date.now() >= restUntil && Date.now() - heard < OLD;
function say() { const now = isHome(); if (now === was) return; was = now; for (const fn of told) { try { fn(now); } catch { /* its own trouble */ } } }
export const onChange = (fn) => { told.add(fn); return () => told.delete(fn); };

export function probe() {
  if (off()) { home = false; say(); return Promise.resolve('never'); }
  if (Date.now() < restUntil) return Promise.resolve('away');
  return asking ||= (async () => {
    let got = 'away';
    try {
      const r = await fetch(`${HOME}/api/direct`, { signal: AbortSignal.timeout(ASK_MS), cache: 'no-store', credentials: 'omit' });
      const d = r.ok ? await r.json() : null; if (d?.ok === true) got = d.whole === true ? 'home' : 'off';
    } catch { /* not at home */ }
    if (Date.now() < restUntil) got = 'away'; // it went wrong while this was asked
    home = got === 'home'; if (home) heard = Date.now();
    say(); return got;
  })().finally(() => { asking = null; });
}
function begin() {
  if (begun || off()) return; begun = true; probe();
  setInterval(() => { if (seen()) probe(); }, EVERY);
  document.addEventListener('visibilitychange', () => { if (seen()) probe(); });
  addEventListener('online', () => probe());
}
export function base(write = false) { begin(); return isHome() && (!write || Date.now() - heard < FRESH) ? HOME : TUNNEL; }
export const url = (rest) => base() + rest;
export function answered() { if (home) heard = Date.now(); }
export function failed() {
  home = false; restUntil = Date.now() + REST; say();
  clearTimeout(failed.t); failed.t = setTimeout(() => { if (seen()) probe(); }, REST + 50);
}

// A piece of a file with everything in it, so a road that dies half-way is noticed here and not by whoever asked
export async function get(rest, init = {}) {
  if (base() === HOME) {
    const c = new AbortController(); let t = 0; const wait = () => { clearTimeout(t); t = setTimeout(() => c.abort(), QUIET); };
    try {
      wait(); const r = await fetch(HOME + rest, { ...init, signal: c.signal }); const parts = [];
      for (const rd = r.body.getReader(); ;) { wait(); const { done, value } = await rd.read(); if (done) break; parts.push(value); }
      answered(); return new Response(new Blob(parts), { status: r.status, headers: r.headers });
    } catch { failed(); } finally { clearTimeout(t); }
  }
  return fetch(TUNNEL + rest, init);
}

// ---------- a film that plays from home while the phone leaves the house ----------
// When a film asked for at home gives an error, or stands still for 8 seconds, the same film goes on through the internet
// from the same second. Heard here before anyone else on the page: to them it looks like a change of quality.
const films = new WeakMap();
const film = (el) => { let f = films.get(el); if (!f) films.set(el, f = { going: false, pausedAt: 0, t: 0, at: 0, moving: false }); return f; };
const atHome = (el) => el instanceof HTMLMediaElement && (el.getAttribute('src') || '').startsWith(`${HOME}/`);
function carry(el) {
  const f = film(el); clearTimeout(f.t); f.t = 0; if (el.error && el.error.code !== 2) probe(); else failed(); // (a file this device cannot play says nothing about the road)
  const to = TUNNEL + el.getAttribute('src').slice(HOME.length); const at = el.currentTime > 0 ? el.currentTime : f.last || Number(el.dataset.resume) || 0;
  const play = f.going || !el.paused || Date.now() - f.pausedAt < 400; // (a browser pauses a film it gives up, just before it says so)
  const rate = el.playbackRate; const showing = [...el.textTracks].map((x) => x.mode);
  const ready = () => {
    el.removeEventListener('loadedmetadata', ready); if (el.getAttribute('src') !== to) return; // another film was opened meanwhile
    if (at > 0.5 && at < (el.duration || Infinity) - 1 && Math.abs(el.currentTime - at) > 1) el.currentTime = at;
    el.playbackRate = rate; showing.forEach((m, i) => { if (el.textTracks[i] && el.textTracks[i].mode !== m) el.textTracks[i].mode = m; });
    if (!play) still(el);
  };
  f.moving = true; el.dataset.line = 'lost'; // as js/carry.js does: people watching along are not told of this pause
  if (at > 0.5) el.dataset.resume = at;
  el.addEventListener('loadedmetadata', ready);
  el.src = to; el.playbackRate = rate; if (play) el.play().catch(() => {});
}
function still(el) { const f = film(el); if (f.moving) { f.moving = false; delete el.dataset.line; } }
function stuck(el) {
  const f = film(el); f.t = 0;
  if (atHome(el) && !el.paused && !el.ended && el.readyState < 3) carry(el);
}
const on = (name, fn) => document.addEventListener(name, (e) => { if (e.target instanceof HTMLMediaElement) { try { fn(e.target, e); } catch { /* the film goes on as it would have */ } } }, true);
on('error', (el, e) => { if (atHome(el)) { e.stopImmediatePropagation(); carry(el); } });
for (const name of ['waiting', 'stalled']) on(name, (el) => { const f = film(el); if (!f.t && atHome(el)) { f.at = el.currentTime; f.t = setTimeout(() => stuck(el), QUIET); } });
for (const name of ['progress', 'seeking']) on(name, (el) => { const f = film(el); if (f.t) { clearTimeout(f.t); f.t = setTimeout(() => stuck(el), QUIET); } }); // bytes still come, or another place was asked for: slow, not gone
on('timeupdate', (el) => { const f = film(el); if (el.currentTime > 0 && !el.error) f.last = el.currentTime; if (f.t && el.readyState > 2 && !el.seeking && el.currentTime !== f.at) { clearTimeout(f.t); f.t = 0; } });
on('play', (el) => { film(el).going = true; });
on('pause', (el) => { const f = film(el); f.going = false; f.pausedAt = Date.now(); });
on('playing', (el) => { const f = film(el); clearTimeout(f.t); f.t = 0; still(el); });
on('emptied', (el) => { const f = film(el); clearTimeout(f.t); f.t = 0; f.last = 0; if (!el.getAttribute('src')) still(el); });
