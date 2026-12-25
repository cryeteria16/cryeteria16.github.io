// IbadOS Horizon: the modern look of the homepage (Dec 2026). Classic (index.html, js/desktop.js) stays the default.
// Minimal: no icons. A drawn grid with a horizon, the apps as large words in a script font, and a bubble that bends the grid and wraps around buttons (js/horizon-fx.js).
// The same content as Classic: the profile and the Photos folder come from the always-on helper, Film is in img/film/,
// Videos only talk to YouTube once play is pressed. No trackers, no blur; the one font (Imperial Script) is kept on this site.
// The room behind the page: the grid gliding forward (js/glass.js); with a mouse also the bubble (js/horizon-fx.js). On phones and tablets, the
// grid gliding forward with a tick under the finger, like The Lair's glass look (js/glass.js and its room styles).
// Since Dec 2026 computers get the gliding room too, with the bubble on top of it.
{
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'css/glass.css?v=19'; document.head.append(css);
  const room = import('./glass.js?v=19');
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) room.then(() => import('./horizon-fx.js?v=6'));
}

const query = new URLSearchParams(location.search);
// (When trying the page on this computer, ?edge= can point it at a stand-in helper. Ignored on the real site.)
const EDGE = (['localhost', '127.0.0.1'].includes(location.hostname) && query.get('edge')) || 'https://api.ibadhasan.com';
const YOUTUBE = 'https://www.youtube.com/@cryeteria';
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 640px), (max-height: 480px)');

const recall = (store, key) => { try { return store.getItem(key); } catch (e) { return null; } };
const keep = (store, key, value) => { try { store.setItem(key, value); } catch (e) {} };
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Count a visit once per browser session, the same way Classic does (so switching looks does not count twice)
if (!recall(sessionStorage, 'visited')) {
  keep(sessionStorage, 'visited', '1');
  fetch(`${EDGE}/public/visit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'Portfolio View' }), keepalive: true }).catch(() => {});
}

/* ---------- day and night (shared with Classic and The Lair) ---------- */
function setLight(mode) {
  root.setAttribute('data-light', mode);
  $('light').setAttribute('aria-pressed', String(mode === 'night'));
  document.querySelector('meta[name="theme-color"]').content = mode === 'night' ? '#000000' : '#f3f1ea';
}
setLight(root.getAttribute('data-light') === 'night' ? 'night' : 'day');
$('light').addEventListener('click', () => {
  const next = root.getAttribute('data-light') === 'night' ? 'day' : 'night';
  setLight(next);
  keep(localStorage, 'os.light', next);
});
addEventListener('storage', (e) => { if (e.key === 'os.light' && (e.newValue === 'night' || e.newValue === 'day')) setLight(e.newValue); });

/* ---------- what is on this computer ---------- */
const FILM = Array.from({ length: 10 }, (_, i) => {
  const n = String(i + 1).padStart(2, '0');
  return { name: `kleve-${n}.jpg`, src: `img/film/kleve-${n}.webp`, thumb: `img/film/kleve-${n}-s.webp`, note: 'Praktica L2 · Kleve' };
});
const VIDEOS = [
  { id: 'GqiW6sXDQOM', title: 'existence? existence.', length: '1:23' },
  { id: 'ayHmK4uqiDU', title: 'You’re golden.', length: '2:33' },
];
let photos = [];      // the Photos folder: whatever is picked in The Lair > Photos > Homepage
let bookCount = Number(recall(localStorage, 'os.books')) || 0; // how many books the owner shows (Books hides at 0)
let profile = {};     // set in The Lair's Settings; anything left blank is simply not shown

/* ---------- the apps ---------- */
const tiles = (list, emptyNote) => (list.length
  ? `<div class="bento">${list.map((p, i) => `<button class="tile${i === 0 && list.length > 4 ? ' big' : ''}" type="button" data-view="${i}" aria-label="Open photo ${i + 1}"><img loading="lazy" decoding="async" src="${esc(i === 0 && list.length > 4 ? p.src : p.thumb)}" alt=""></button>`).join('')}</div>`
  : `<p class="none">${emptyNote}</p>`);
const openFrom = (list) => (el) => el.addEventListener('click', (e) => {
  const t = e.target.closest('[data-view]');
  if (t) openViewer(list(), Number(t.dataset.view));
});

// Only ever link to a normal web address, whatever was typed in Settings
function webLink(v) {
  let s = text(v);
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : '';
  } catch (e) { return ''; }
}
const emailOf = (p) => (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(text(p.email)) ? text(p.email) : '');

const APPS = {
  welcome: { title: 'Welcome', w: 560, h: 470,
    body: () => `<div class="copy reveal"><h3 class="display">Hi, I’m Ibad.</h3>${text(profile.bio) ? `<p class="lead">${esc(text(profile.bio))}</p>` : ''}<p>This is my corner of the internet.</p><p>Open an app. Look through some film photos. Switch the lights when it gets late.</p><p>Make yourself at home.</p></div>` },
  film: { title: 'Film', w: 860, h: 620,
    body: () => `<div class="reveal"><p class="eyebrow">Praktica L2 · 35 mm</p><h3 class="display">Kleve, roll no. 1</h3>${tiles(FILM, '')}</div>`,
    mount: openFrom(() => FILM) },
  photos: { title: 'Photos', w: 860, h: 620,
    body: () => `<div class="reveal"><p class="eyebrow">${photos.length} photo${photos.length === 1 ? '' : 's'}${hallOn() ? ' · <a href="/walk">Walk through the hall</a>' : ''}</p><h3 class="display">Photos</h3>${tiles(photos, 'Nothing here yet.')}</div>`,
    mount: openFrom(() => photos) },
  videos: { title: 'Videos', w: 720, h: 620,
    body: () => `<div class="reveal"><div class="screen"></div><div class="list">${VIDEOS.map((v, i) => `<button class="item${i ? '' : ' on'}" type="button" data-video="${i}"><span>${esc(v.title)}</span><small>${v.length}</small></button>`).join('')}</div><a class="more" href="${YOUTUBE}" target="_blank" rel="noopener">@cryeteria on YouTube</a></div>`,
    mount(el) {
      const screen = el.querySelector('.screen');
      // Only a still picture until play is pressed, so nothing heavy loads by itself
      const poster = (v) => { screen.innerHTML = `<button class="poster" type="button" aria-label="Play ${esc(v.title)}"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt=""><i></i></button>`; screen.dataset.id = v.id; screen.dataset.title = v.title; };
      poster(VIDEOS[0]);
      el.addEventListener('click', (e) => {
        const row = e.target.closest('[data-video]');
        if (row) { el.querySelectorAll('.item').forEach((r) => r.classList.toggle('on', r === row)); poster(VIDEOS[Number(row.dataset.video)]); }
        if (e.target.closest('.poster')) screen.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${screen.dataset.id}?autoplay=1&rel=0" title="${esc(screen.dataset.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
      });
    } },
  // the owner's bookshelf (16 Dec 2026): the books the owner ticks in The Lair › Books (js/bookshelf.js, loaded when opened)
  books: { title: 'Books', w: 860, h: 660,
    body: () => '<div class="reveal"><p class="eyebrow">On my shelf</p><h3 class="display">Books</h3><div class="bs-host"></div></div>',
    mount: (el) => import('./bookshelf.js?v=1').then((m) => m.mount(el.querySelector('.bs-host'), EDGE)).catch(() => {}) },
  lair: { title: 'The Lair', w: 420, h: 400,
    body: () => '<div class="locked reveal"><p class="eyebrow">Private</p><h3 class="display">The Lair</h3><p>This part is locked. It is only for Ibad.</p><a class="pill" href="/lair">Sign in</a></div>' },
  hub: { title: 'Horizon Hub', link: '/hub' }, // the same shortcut as in Classic: the Hub inside the site
  pdf: { title: 'PDF Tool', link: '/pdf' },
  hello: { title: 'Say Hello', w: 520, h: 640,
    body() {
      const rows = [];
      const email = emailOf(profile);
      for (const [key, name] of [['ig', 'Instagram'], ['x', 'X'], ['git', 'GitHub']]) {
        const url = webLink(profile.socials?.[key]);
        if (url) rows.push(`<a class="item" href="${esc(url)}" target="_blank" rel="me noopener noreferrer"><span>${name}</span><small>open</small></a>`);
      }
      if (email || text(profile.vcardPhone)) rows.push('<button class="item" type="button" data-vcard><span>Save to contacts</span><small>contact card</small></button>');
      // Send opens the visitor's own email app with the message filled in. Nothing is sent from this page.
      const form = email ? `<form class="write" data-hello novalidate>
        <label>Your name<input name="name" type="text" maxlength="80" autocomplete="name"></label>
        <label>Message<textarea name="msg" rows="5" maxlength="4000"></textarea></label>
        <div class="write-foot"><small data-hello-note>Send opens your email app with it filled in.</small><button class="pill" type="submit">Send</button></div>
      </form>` : '';
      if (!form && !rows.length) return '<p class="none">Nothing here just now. Please try again in a moment.</p>';
      return `<div class="reveal"><h3 class="display">Let’s talk.</h3>${form}${rows.length ? `<div class="list links">${rows.join('')}</div>` : ''}</div>`;
    },
    mount: (el) => {
      el.addEventListener('click', (e) => { if (e.target.closest('[data-vcard]')) saveContact(); });
      el.addEventListener('submit', (e) => {
        const f = e.target.closest('[data-hello]'); if (!f) return;
        e.preventDefault();
        const email = emailOf(profile), msg = f.elements.msg.value.trim(), name = f.elements.name.value.trim().replace(/\s+/g, ' ');
        const note = f.querySelector('[data-hello-note]');
        if (!msg) { note.textContent = 'Write a message first.'; f.elements.msg.focus(); return; }
        if (!email) return;
        location.href = `mailto:${email}?subject=${encodeURIComponent(name ? 'Hello from ' + name : 'Hello')}&body=${encodeURIComponent(msg + (name ? '\n\n' + name : ''))}`;
        note.textContent = 'Your email app should open now. If it does not, write to ' + email;
      });
    } },
};
// Things the owner switched off in Settings › Website (kept from the last visit so they do not flash)
let hide = []; try { hide = JSON.parse(recall(localStorage, 'os.hide') || '[]'); } catch (e) {}
// The hall (a try-out switched in Settings > Labs): a link in Photos while it is on for everyone, or on for the owner
// alone on a device signed in to The Lair
let labs = []; try { labs = JSON.parse(recall(localStorage, 'os.labs') || '[]') || []; } catch (e) {}
const hallOn = () => { let own = []; try { own = JSON.parse(recall(localStorage, 'lair.labs') || '[]'); } catch (e) {} return labs.includes('walk') || (Array.isArray(own) && own.includes('walk')); };
if (!Array.isArray(hide)) hide = [];
// Photos shows only when there are some; whether there were is remembered, so the list is right from the first paint
// (otherwise the words were drawn, then drawn again with Photos added, and the entrance played twice)
let hadPhotos = recall(localStorage, 'os.photos') === '1';
const onHome = () => ['welcome', 'film', ...(photos.length || hadPhotos ? ['photos'] : []), 'videos', ...(bookCount ? ['books'] : []), 'lair', 'hub', 'pdf', 'hello'].filter((id) => !hide.includes(id));

function saveContact() {
  const oneLine = (v) => v.replace(/[\r\n]+/g, ' ');
  const name = text(profile.vcardName) || 'Ibad Hasan';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${oneLine(name)}`];
  if (text(profile.vcardPhone)) lines.push(`TEL;TYPE=CELL:${oneLine(text(profile.vcardPhone))}`);
  if (emailOf(profile)) lines.push(`EMAIL:${emailOf(profile)}`);
  lines.push('URL:https://ibadhasan.com', 'END:VCARD');
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/vcard' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[^a-zA-Z0-9]/g, '_')}.vcf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- home: the apps as words ---------- */
const home = $('home');
const apps = $('apps');
let drawnAs = '';
// The words write themselves (20 Dec 2026): each word takes about 55 ms a letter, and the next one starts
// when this one is two thirds done. The CSS (.home.arrive .app span) plays it.
let penAt = 250;
function pen(word) {
  const d = Math.max(380, Math.min(1100, String(word).length * 55));
  const s = `--t:${penAt}ms;--d:${d}ms`;
  penAt += Math.round(d * .66);
  return s;
}
function drawHome() {
  const as = onHome().map((id) => id + ':' + APPS[id].title).join('|');
  if (as === drawnAs) return; // nothing changed: leave the words (and their entrance) alone
  if (drawnAs) home.classList.remove('arrive'); // a later change just appears, it does not replay the entrance
  drawnAs = as; penAt = 250;
  apps.innerHTML = '<p class="mark">IbadOS Horizon</p>' + onHome().map((id, i) => {
    const a = APPS[id];
    const inner = `<small>${String(i + 1).padStart(2, '0')}</small><span>${esc(a.title)}</span>`;
    return a.link
      ? `<a class="app" data-id="${id}" style="${pen(a.title)}" href="${esc(a.link)}" target="_blank" rel="noopener">${inner}</a>`
      : `<button class="app" type="button" data-id="${id}" style="${pen(a.title)}">${inner}</button>`;
  }).join('');
}
drawHome();
if (!calm) {
  // wait for the owner's handwriting (at most 1.2 s), or the words would be written in another font and then change
  home.classList.add('wait');
  const go = () => {
    if (!home.classList.contains('wait')) return;
    home.classList.remove('wait'); home.classList.add('arrive');
    setTimeout(() => home.classList.remove('arrive'), penAt + 1400);
  };
  try { document.fonts.load('40px "Ibad Hand"').then(go, go); } catch (e) { go(); }
  setTimeout(go, 1200);
}
apps.addEventListener('click', (e) => {
  const b = e.target.closest('.app');
  if (b && !APPS[b.dataset.id].link) openApp(b.dataset.id, b);
});

const tick = () => {
  const d = new Date();
  $('now').textContent = `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
tick();
setInterval(tick, 15000);

/* ---------- the window (one at a time) ---------- */
const win = $('win');
let openId = '';       // which app is open
let from = null;       // the app button it grew out of
let pos = { x: 0, y: 0 };
function place() {
  win.style.transform = small.matches ? '' : `translate3d(${pos.x}px, ${pos.y}px, 0)`;
}
function fit(a) {
  const w = Math.min(a.w, innerWidth - 48); const h = Math.min(a.h, innerHeight - 170);
  win.style.width = `${w}px`; win.style.height = `${Math.max(260, h)}px`;
  pos = { x: Math.round((innerWidth - w) / 2), y: Math.max(20, Math.round((innerHeight - Math.max(260, h)) / 2 - 34)) };
}
function originFrom(el) {
  const w = win.getBoundingClientRect();
  if (!el || !el.isConnected) return '50% 60%';
  const r = el.getBoundingClientRect();
  return `${r.left + Math.min(r.width / 2, 120) - w.left}px ${r.top + r.height / 2 - w.top}px`;
}
function openApp(id, el) {
  const a = APPS[id]; if (!a || a.link) return;
  win.getAnimations().forEach((x) => x.cancel());
  openId = id; from = el || apps.querySelector(`[data-id="${id}"]`);
  $('win-title').textContent = a.title;
  const old = $('win-body'); const fresh = old.cloneNode(false); old.replaceWith(fresh); // a clean body: no listeners left from the last app
  fresh.innerHTML = a.body(); a.mount?.(fresh);
  win.hidden = false;
  fit(a); place();
  home.classList.add('away'); home.inert = true;
  $('hint').hidden = true;
  if (!calm) {
    const t = win.style.transform || 'translate3d(0,0,0)';
    win.style.transformOrigin = originFrom(from);
    win.animate([{ transform: `${t} scale(.3)`, opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: `${t} scale(1)`, opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22, 1.08, .32, 1)' });
  }
  win.focus({ preventScroll: true });
}
function closeApp(byKey = false) { // byKey: closed with the keyboard, so the word it came from gets the focus back (and its ring)
  if (!openId) return;
  const back = from; openId = ''; from = null;
  home.classList.remove('away'); home.inert = false;
  const done = () => { win.hidden = true; $('win-body').innerHTML = ''; if (byKey && back?.isConnected) back.focus({ preventScroll: true }); else if (document.activeElement && win.contains(document.activeElement)) document.activeElement.blur(); };
  if (calm) { done(); return; }
  const t = win.style.transform || 'translate3d(0,0,0)';
  win.style.transformOrigin = originFrom(back);
  win.animate([{ transform: `${t} scale(1)`, opacity: 1 }, { transform: `${t} scale(.4)`, opacity: 0 }], { duration: 190, easing: 'cubic-bezier(.4, 0, 1, 1)' }).onfinish = done;
}
$('win-close').addEventListener('click', (e) => closeApp(e.detail === 0));
$('go-home').addEventListener('click', () => { closeViewer(); closeApp(); });

// Move it: the bar under the window, or its top edge (computers). On a phone, pull the top down to close.
function drag(e) {
  if (e.button > 0 || e.target.closest('button, a, input, textarea')) return;
  const grip = e.currentTarget; const start = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; let pull = 0;
  grip.setPointerCapture(e.pointerId);
  win.classList.add('dragging');
  const move = (m) => {
    if (small.matches) { pull = Math.max(0, m.clientY - start.y); win.style.transform = `translate3d(0, ${pull}px, 0)`; return; }
    const r = win.getBoundingClientRect();
    pos.x = Math.min(innerWidth - 80, Math.max(80 - r.width, start.px + m.clientX - start.x));
    pos.y = Math.min(innerHeight - 150, Math.max(8, start.py + m.clientY - start.y));
    place();
  };
  const up = () => {
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
    win.classList.remove('dragging');
    if (!small.matches) return;
    if (pull > 110) { closeApp(); win.style.transform = ''; } else win.style.transform = '';
  };
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
}
$('handle').addEventListener('pointerdown', drag);
$('win-head').addEventListener('pointerdown', drag);

/* ---------- a photo, full screen ---------- */
const viewer = $('viewer');
let show = { list: [], at: 0 };
function paintViewer() {
  const item = show.list[show.at];
  $('viewer-img').src = item.src;
  $('viewer-note').textContent = `${show.at + 1} / ${show.list.length}${item.note ? ' · ' + item.note : ''}`;
  $('viewer-prev').hidden = $('viewer-next').hidden = show.list.length < 2;
  if (show.list.length > 1) new Image().src = show.list[(show.at + 1) % show.list.length].src; // have the next one ready
}
function openViewer(list, at) { show = { list, at }; viewer.hidden = false; paintViewer(); viewer.focus({ preventScroll: true }); }
function closeViewer() { if (viewer.hidden) return; viewer.hidden = true; $('viewer-img').removeAttribute('src'); if (openId) win.focus({ preventScroll: true }); }
const step = (by) => { show.at = (show.at + by + show.list.length) % show.list.length; paintViewer(); };
$('viewer-close').addEventListener('click', closeViewer);
$('viewer-prev').addEventListener('click', () => step(-1));
$('viewer-next').addEventListener('click', () => step(1));
viewer.addEventListener('click', (e) => { if (e.target === viewer) closeViewer(); });
let x0 = null; // swipe left or right to change the photo
viewer.addEventListener('pointerdown', (e) => { x0 = e.target.closest('button') ? null : e.clientX; });
viewer.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 40 && show.list.length > 1) step(e.clientX < x0 ? 1 : -1); x0 = null; });
viewer.addEventListener('pointercancel', () => { x0 = null; });

addEventListener('keydown', (e) => {
  if (!viewer.hidden) {
    if (e.key === 'Escape') closeViewer();
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
    return;
  }
  if (e.key === 'Escape' && openId) closeApp(true);
});

/* ---------- the floating bar, the first-visit note, the way back to Classic ---------- */
addEventListener('resize', () => {
  if (openId) { if (!small.matches) fit(APPS[openId]); else { win.style.width = ''; win.style.height = ''; } place(); }
});
if (!recall(localStorage, 'os.horizon.seen')) $('hint').hidden = false;
$('hint-ok').addEventListener('click', () => { $('hint').hidden = true; keep(localStorage, 'os.horizon.seen', '1'); });
$('to-classic').addEventListener('click', () => {
  keep(localStorage, 'os.look', 'classic'); // their own pick: it wins over the default from Settings
  $('switching').hidden = false;
  setTimeout(() => { location.href = '/?look=classic'; }, calm ? 0 : 650);
});
addEventListener('pageshow', (e) => { if (e.persisted) $('switching').hidden = true; });

/* ---------- profile and the Photos folder, from the helper ---------- */
async function load() {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 10000);
  try {
    // the answer js/icon.js already asked for on this page, if any; else ask now
    const shared = window.siteData; window.siteData = null;
    let data = shared ? await shared.catch(() => null) : null;
    if (!data) {
      const res = await fetch(`${EDGE}/public/site`, { signal: stop.signal });
      if (!res.ok) throw new Error(`site ${res.status}`);
      data = await res.json();
    }
    profile = data.profile || {};
    hide = Array.isArray(profile.hide) ? profile.hide.map(text) : [];
    keep(localStorage, 'os.hide', JSON.stringify(hide));
    labs = Array.isArray(profile.labs) ? profile.labs.map(text) : []; keep(localStorage, 'os.labs', JSON.stringify(labs));
    const site = profile.look === 'horizon' ? 'horizon' : 'classic';
    keep(localStorage, 'os.look.default', site);
    // Sent here only because Horizon was the default last time, and it no longer is: back to Classic
    const auto = recall(sessionStorage, 'os.look.auto'); try { sessionStorage.removeItem('os.look.auto'); } catch (e) {}
    if (auto && site === 'classic' && recall(localStorage, 'os.look') !== 'horizon') { location.replace('/' + location.search); return; }
    if (openId && hide.includes(openId)) closeApp();
    photos = (Array.isArray(data.exhibition) ? data.exhibition : [])
      .filter((x) => x && typeof x.url === 'string' && x.url.startsWith('/'))
      .map((x, i) => ({ name: text(x.id) || `photo-${i + 1}.jpg`, src: EDGE + x.url, thumb: EDGE + x.url, note: text(x.date) }));
    hadPhotos = photos.length > 0; keep(localStorage, 'os.photos', hadPhotos ? '1' : '0');
    bookCount = Number.isFinite(profile.books) ? profile.books : 0; keep(localStorage, 'os.books', String(bookCount));
    if (openId === 'books' && !bookCount) closeApp();
  } catch (e) { /* the helper did not answer: Film, Videos and the rest still work */ } finally {
    clearTimeout(timer);
  }
  drawHome();
  if (openId) from = apps.querySelector(`[data-id="${openId}"]`);
  if (['welcome', 'photos', 'hello'].includes(openId)) { const el = $('win-body'); const keepTop = el.scrollTop; el.innerHTML = APPS[openId].body(); el.scrollTop = keepTop; }
}
const want = (query.get('open') || '').split(',').find((id) => APPS[id] && !APPS[id].link && !hide.includes(id));
if (want) openApp(want);
load();

// the site keeps itself on this device for visits with no connection (js/offline.js), once the page has settled
addEventListener('load', () => setTimeout(() => import('./offline.js?v=1').catch(() => {}), 2500));
if (document.readyState === 'complete') setTimeout(() => import('./offline.js?v=1').catch(() => {}), 2500);
