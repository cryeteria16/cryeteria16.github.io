// Trailers (27 Dec 2026): rest the mouse on a film, or press and hold it on a phone, and its trailer plays.
// The PC says which YouTube video it is (lair-server explore.js, /api/explore/trailer); YouTube's own player shows it, with no
// sound until the speaker is pressed. Nothing comes from YouTube before that moment, and nothing plays by itself.
// Used by Watchables (inside its hover card, js/lair.js) and Explore (js/explore.js). Off per device: Settings, This device.
let C = null; // { api, esc, icon, haptic }
export const setup = (ctx) => { C = ctx; };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const on = () => { try { return localStorage.getItem('lair.trailers') !== '0' && !navigator.connection?.saveData; } catch { return true; } };
export const mouse = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

// what: { key: 'movie-123' } or { kind: 'movie' | 'tv', title, year }
const known = new Map();
export function find(what) {
  const q = what.key ? `key=${encodeURIComponent(what.key)}` : `kind=${what.kind}&title=${encodeURIComponent(what.title)}${what.year ? `&year=${what.year}` : ''}`;
  if (!known.has(q)) {
    if (known.size > 300) known.delete(known.keys().next().value);
    known.set(q, C.api(`/api/explore/trailer?${q}`).then((d) => (/^[\w-]{11}$/.test(d?.yt || '') ? d : null), () => { known.delete(q); return null; })); // an older PC, or asleep: no trailer
  }
  return known.get(q);
}

const HOST = 'https://www.youtube-nocookie.com';
const SOUND = '<svg class="ic" viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z"/><path class="tr-w" d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/><path class="tr-m" d="M16 9.500l5 5M21 9.500l-5 5"/></svg>';
// Plays the trailer over what box shows; the picture under it stays until the film really moves. Returns stop().
export function play(box, yt, { controls = false, ended = () => {} } = {}) {
  const wrap = document.createElement('span'); wrap.className = `tr${controls ? ' tr-own' : ''}`;
  const f = document.createElement('iframe');
  f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'Trailer'; f.tabIndex = controls ? 0 : -1;
  f.src = `${HOST}/embed/${yt}?autoplay=1&mute=1&playsinline=1&rel=0&iv_load_policy=3&disablekb=${controls ? 0 : 1}&controls=${controls ? 1 : 0}&fs=${controls ? 1 : 0}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  const say = (func, args = []) => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), HOST); } catch { /* gone */ } };
  let quiet = true; let off = false; let knock = 0; let shown = 0;
  const b = document.createElement('span'); b.className = 'tr-snd'; b.setAttribute('role', 'button'); b.tabIndex = 0; b.innerHTML = SOUND;
  const label = () => { const t = quiet ? 'Sound on' : 'Sound off'; b.title = t; b.setAttribute('aria-label', t); b.classList.toggle('on', !quiet); };
  const flip = (e) => { e.stopPropagation(); e.preventDefault(); quiet = !quiet; say(quiet ? 'mute' : 'unMute'); if (!quiet) { say('setVolume', [80]); C.hush?.(); } label(); };
  b.addEventListener('click', flip); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') flip(e); });
  const stop = () => { if (off) return; off = true; clearInterval(knock); clearTimeout(shown); window.removeEventListener('message', hear); wrap.classList.remove('in'); f.remove(); setTimeout(() => wrap.remove(), 200); };
  const hear = (e) => {
    if (e.origin !== HOST || e.source !== f.contentWindow) return;
    let d; try { d = JSON.parse(e.data); } catch { return; }
    clearInterval(knock);
    const s = d.event === 'onStateChange' ? d.info : d.event === 'infoDelivery' ? d.info?.playerState : undefined;
    if (s === 1 && !shown) shown = setTimeout(() => wrap.classList.add('in'), controls ? 0 : 900); // by then YouTube's own button in the middle has faded
    if (s === 0 && !controls) { stop(); ended(); }
    if (d.event === 'onError') { stop(); ended(true); } // taken down, or not allowed outside YouTube
  };
  window.addEventListener('message', hear);
  f.addEventListener('load', () => { // the player only talks once it has been spoken to
    const hi = () => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), HOST); } catch { /* gone */ } };
    hi(); let n = 0; knock = setInterval(() => { if (++n > 20 || off) return clearInterval(knock); hi(); }, 250);
  });
  if (controls) setTimeout(() => wrap.classList.add('in'), 1200); // a phone saving its battery waits for a tap on YouTube's own button
  label(); wrap.append(f); if (!controls) wrap.append(b); box.append(wrap);
  return stop;
}

// ---- the small card that grows out of a tile (Explore in both looks, Watchables in Classic)
let card = null; let T = 0; let over = null;
function leave(e) { if (card && !card.el.contains(e.target) && !card.from.contains(e.target)) close(); }
const esc = (e) => { if (e.key === 'Escape') close(); };
const gone = (e) => { if (!card || (e.target !== document && card.el.contains(e.target))) return; close(); };
export function close(now) {
  clearTimeout(T); over = null; const c = card; if (!c) return; card = null; c.stop?.();
  document.removeEventListener('mousemove', leave); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', gone, true);
  c.el.classList.remove('in'); setTimeout(() => c.el.remove(), now ? 0 : 200);
}
function open(from, x) {
  close(true);
  const el = document.createElement('div'); el.className = 'vpk tr-card'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', x.title);
  el.innerHTML = `<div class="tr-bar">${C.esc(x.title)}</div><button class="vpk-art" aria-label="${C.esc(x.title)}">${x.pic ? `<img src="${C.esc(x.pic)}" alt="">` : C.icon('film')}</button>
    <div class="vpk-body">${x.buttons?.length ? `<div class="vpk-btns">${x.buttons.map((b, i) => `<button class="btn" data-b="${i}">${C.esc(b.label)}</button>`).join('')}</div>` : ''}<b class="vpk-title">${C.esc(x.title)}</b>${x.facts ? `<span class="vpk-facts">${C.esc(x.facts)}</span>` : ''}${x.about ? `<span class="vpk-about">${C.esc(x.about)}</span>` : ''}</div>`;
  const r = from.getBoundingClientRect(); const W = Math.round(Math.max(320, Math.min(420, r.width * 1.5)));
  const left = Math.max(12, Math.min(innerWidth - W - 12, r.left + r.width / 2 - W / 2));
  el.style.cssText = `width:${W}px;left:${Math.round(left)}px;top:0;transform-origin:${Math.round(r.left + r.width / 2 - left)}px 40%`;
  el.querySelector('.vpk-art img')?.addEventListener('error', (e) => { e.target.outerHTML = C.icon('film'); }, { once: true }); // no picture: the drawn one
  document.body.append(el);
  const top = Math.max(12, Math.min(innerHeight - el.offsetHeight - 80, r.top + r.height / 2 - el.offsetHeight / 2)); el.style.top = `${Math.round(top)}px`;
  el.querySelector('.vpk-art').addEventListener('click', () => { close(true); x.run(); });
  el.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { close(true); x.buttons[b.dataset.b].run(); }));
  card = { el, from, stop: null }; void el.offsetWidth; el.classList.add('in');
  document.addEventListener('mousemove', leave); document.addEventListener('keydown', esc); window.addEventListener('scroll', gone, { capture: true, passive: true });
  return card;
}

// ---- press and hold on a phone: the trailer in the middle of the screen, over a dark page. A tap beside it closes it.
let big = null;
export function closeBig() { const b = big; if (!b) return; big = null; b.stop?.(); b.el.classList.remove('in'); document.removeEventListener('keydown', bigKey); b.back?.focus?.({ preventScroll: true }); setTimeout(() => b.el.remove(), 220); }
const bigKey = (e) => { if (e.key === 'Escape') closeBig(); };
export function show(x, yt) {
  closeBig(); close(true);
  const el = document.createElement('div'); el.className = 'tr-big'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `Trailer: ${x.title}`);
  el.innerHTML = `<div class="tr-big-in"><div class="tr-big-t"><b>${C.esc(x.title)}</b><button class="round" aria-label="Close">${C.icon('x')}</button></div><div class="tr-big-v">${x.pic ? `<img src="${C.esc(x.pic)}" alt="">` : ''}</div></div>`;
  el.querySelector('.tr-big-v img')?.addEventListener('error', (e) => e.target.remove(), { once: true });
  document.body.append(el); const back = document.activeElement; const born = Date.now();
  el.addEventListener('click', (e) => { if (Date.now() - born < 500) return; if (!e.target.closest('.tr-big-v') || e.target.closest('button')) closeBig(); }); // the finger that held is still coming up
  big = { el, back, stop: play(el.querySelector('.tr-big-v'), yt, { controls: true }) };
  document.addEventListener('keydown', bigKey); void el.offsetWidth; el.classList.add('in'); el.querySelector('button').focus({ preventScroll: true });
}

// Hooks a list up. sel: its tiles; info(tile) -> { what, title, facts, about, pic, run, buttons } or null.
// always: the card opens even without a trailer (Explore, where it also tells what a title is about).
export function attach(root, sel, info, { always = false, hover = () => true, hold = true } = {}) {
  root.addEventListener('mouseover', (e) => {
    if (!mouse() || !on() || !hover()) return;
    const c = e.target.closest(sel); if (!c || c === over || (card && card.from === c)) return;
    clearTimeout(T); over = c; const x = info(c); if (!x) return;
    T = setTimeout(async () => {
      const asked = find(x.what); let t = null;
      if (!always) { t = await asked; if (!t || over !== c || !c.isConnected) return; }
      if (over !== c || !c.isConnected) return;
      const mine = open(c, x); t = t || await asked;
      if (t && card === mine && on()) mine.stop = play(mine.el.querySelector('.vpk-art'), t.yt);
    }, 480);
  });
  root.addEventListener('mouseout', (e) => { const c = e.target.closest(sel); if (c && c === over && !card && !c.contains(e.relatedTarget)) { clearTimeout(T); over = null; } });
  root.addEventListener('click', () => { if (!card) { clearTimeout(T); over = null; } }, true);
  if (!hold) return;
  let H = 0; let at = 0; const drop = () => { clearTimeout(H); H = 0; };
  root.addEventListener('touchstart', (e) => {
    drop(); const c = e.target.closest(sel); if (!c || e.touches.length > 1 || !on()) return; const x = info(c); if (!x) return;
    const asked = new Promise((r) => { setTimeout(() => r(H ? find(x.what) : null), 180); }); // not for every finger that only scrolls
    H = setTimeout(async () => { H = 0; at = Date.now(); C.haptic?.('hold'); const t = await asked; if (t && c.isConnected) show(x, t.yt); else if (c.isConnected) x.none?.(); }, 480);
  }, { passive: true });
  for (const n of ['touchmove', 'touchend', 'touchcancel']) root.addEventListener(n, drop, { passive: true });
  root.addEventListener('click', (e) => { if (Date.now() - at < 900) { e.stopPropagation(); e.preventDefault(); } }, true);
  root.addEventListener('contextmenu', (e) => { if (!mouse() && e.target.closest(sel)) e.preventDefault(); });
}
void calm;
