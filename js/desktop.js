// The homepage, "IbadOS": a boot screen, desktop icons, windows you can move, a taskbar, a start menu,
// and a hanging bulb that switches day and night.
// The profile and the Photos folder come from the always-on helper (api.ibadhasan.com), so they work
// with the home PC off. No trackers, no fonts to download. Videos only talk to YouTube once opened.
const query = new URLSearchParams(location.search);
// (When trying the page on this computer, ?edge= can point it at a stand-in helper. Ignored on the real site.)
const EDGE = (['localhost', '127.0.0.1'].includes(location.hostname) && query.get('edge')) || 'https://api.ibadhasan.com';
const YOUTUBE = 'https://www.youtube.com/@cryeteria';
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const desktop = $('desktop');
const layer = $('windows');
const tasks = $('tasks');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)');
const small = matchMedia('(max-width: 640px), (max-height: 480px)');

const recall = (store, key) => { try { return store.getItem(key); } catch (e) { return null; } };
const keep = (store, key, value) => { try { store.setItem(key, value); } catch (e) {} };
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Count a visit once per browser session (city and country come from Cloudflare; no IP is kept)
if (!recall(sessionStorage, 'visited')) {
  keep(sessionStorage, 'visited', '1');
  fetch(`${EDGE}/public/visit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'Portfolio View' }), keepalive: true }).catch(() => {});
}

/* ---------- little pictures ---------- */
const O = '#3b2a1c', C = '#f8eed8', A = '#e9a94f', G = '#cfc6b4';
const art = {
  doc: `<path d="M7 3h13l6 6v20H7z" fill="${C}"/><path d="M20 3v6h6z" fill="${A}"/><path d="M11 14h11M11 18h11M11 22h7"/>`,
  camera: `<rect x="3" y="10" width="26" height="17" rx="2" fill="#4a443d"/><path d="M11 10V5h10v5" fill="${G}"/><rect x="3" y="10" width="26" height="5" fill="${G}"/><circle cx="16" cy="20" r="6" fill="#26221e"/><circle cx="16" cy="20" r="2.4" fill="#7d9db0" stroke="none"/>`,
  picture: `<rect x="3" y="6" width="26" height="21" fill="${C}"/><rect x="6.5" y="9.5" width="19" height="14" fill="#a9c8d6" stroke-width="1"/><path d="M6.5 23.5l6.5-8 5 5 3-3 4.500 6z" fill="#6f8c52" stroke-width="1"/><circle cx="21" cy="13.500" r="2" fill="${A}" stroke="none"/>`,
  video: `<rect x="3" y="7" width="26" height="19" rx="2" fill="#2a2622"/><path d="M13 11.500v10l9-5z" fill="${A}"/>`,
  lair: `<rect x="3" y="5" width="26" height="18" rx="2" fill="${G}"/><rect x="6" y="8" width="20" height="12" fill="#2a2542" stroke-width="1"/><circle cx="16" cy="12.500" r="2" fill="${A}" stroke="none"/><rect x="15.300" y="13.500" width="1.400" height="4.500" fill="${A}" stroke="none"/><path d="M12 23h8v3h-8zM8 26h16v3H8z" fill="${G}"/>`,
  pdf: `<path d="M7 3h13l6 6v20H7z" fill="${C}"/><path d="M20 3v6h6z" fill="${G}"/><rect x="3" y="15" width="20" height="9" rx="1.500" fill="#c0392b"/><path d="M6.500 21.500v-4h1.300a1.200 1.200 0 0 1 0 2.400H6.500M11.500 17.500v4h1a2 2 0 0 0 0-4zM17 21.500v-4h2.500M17 19.600h2" stroke="#fff" stroke-width="1.100" fill="none"/>`,
  hub: `<rect x="3" y="5" width="26" height="22" rx="1.500" fill="${C}"/><path d="M3 10h26"/><rect x="3.800" y="5.800" width="24.400" height="3.400" fill="#5b3d8f" stroke="none"/><path d="M9 23v-5M14 23v-9M19 23v-6M24 23v-11" stroke-width="3" stroke="${A}"/><path d="M7 23.500h19" stroke-width="1.200"/>`,
  mail: `<rect x="3" y="8" width="26" height="17" fill="${C}"/><path d="M3 8l13 10 13-10" fill="none"/>`,
  horizon: `<rect x="4" y="4" width="24" height="24" rx="6" fill="#2a2542"/><path d="M9.500 19a6.500 6.500 0 0 1 13 0z" fill="${A}"/><path d="M7 19h18M11 23h10" stroke="${C}"/>`,
  book: `<path d="M6 5h15l4 3v20H10l-4-3z" fill="#7a3b2e"/><path d="M10 8h15M10 8v20M6 5l4 3"/><rect x="13" y="12" width="9" height="4" fill="${C}" stroke-width="1"/>`,
  bulb: `<path d="M16 4c-6 0-9 6-6 11 2 3 3 4 3 6h6c0-2 1-3 3-6 3-5 0-11-6-11z" fill="${A}"/><rect x="13" y="21.500" width="6" height="5" fill="#6b5a48"/>`,
};
const pic = (name) => `<svg viewBox="0 0 32 32" aria-hidden="true" stroke="${O}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" fill="none">${art[name]}</svg>`;

/* ---------- day and night ---------- */
const bulb = $('bulb');
$('lamp').innerHTML = $('start-icon').innerHTML = $('start-face').innerHTML = $('boot-icon').innerHTML = pic('bulb');
if (touch.matches) $('boot-go').textContent = 'Tap anywhere to start';
function setLight(mode) {
  root.setAttribute('data-light', mode);
  bulb.setAttribute('aria-pressed', String(mode === 'night'));
  document.querySelector('meta[name="theme-color"]').content = mode === 'night' ? '#000000' : window.xpLook ? window.xpLook.bar() : '#245bcb';
}
function flip() {
  const next = root.getAttribute('data-light') === 'night' ? 'day' : 'night';
  setLight(next);
  keep(localStorage, 'os.light', next);
  if (!calm) { bulb.classList.remove('tug'); void bulb.offsetWidth; bulb.classList.add('tug'); }
}
const light = query.get('light') || recall(localStorage, 'os.light');
if (light === 'night' || light === 'day') setLight(light);
bulb.addEventListener('click', flip);
$('lamp').addEventListener('click', flip);

// the same starry sky every visit
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
$('stars').innerHTML = Array.from({ length: 80 }, (_, i) => {
  const size = (1 + rnd() * 1.6).toFixed(1);
  return `<span${i % 9 === 0 && !calm ? ' class="tw"' : ''} style="left:${(rnd() * 100).toFixed(2)}%;top:${(rnd() * rnd() * 70).toFixed(2)}%;width:${size}px;height:${size}px;opacity:${(0.35 + rnd() * 0.6).toFixed(2)}"></span>`;
}).join('');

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
let bookCount = Number(recall(localStorage, 'os.books')) || 0; // how many books the owner shows (Books: the icon hides at 0)
let profile = {};     // set in The Lair's Settings; anything left blank is simply not shown

const folder = (list, emptyNote) => (list.length
  ? `<div class="grid">${list.map((p, i) => `<button class="thumb" type="button" data-view="${i}"><img loading="lazy" decoding="async" src="${esc(p.thumb)}" alt=""><span>${esc(p.name)}</span></button>`).join('')}</div>`
  : `<p class="empty">${emptyNote}</p>`);
const pad = (lines) => `<div class="pad">${esc(lines.join('\n\n'))}</div>`;
const openFrom = (list) => (el) => el.addEventListener('click', (e) => {
  const t = e.target.closest('[data-view]');
  if (t) openApp('view', { list: list(), at: Number(t.dataset.view) });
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
  welcome: { title: 'Welcome.txt', icon: 'doc', w: 430, h: 340, menu: true, status: () => ['Text document', 'Ln 1, Col 1'],
    body: () => pad(['Hi, I’m Ibad.', text(profile.bio), 'This is my corner of the internet, built like the computer on my desk.', 'Open a folder. Look through some film photos. Pull the light bulb when it gets late.', 'Make yourself at home.'].filter(Boolean)) },
  film: { title: 'Film', icon: 'camera', w: 620, h: 470, status: () => [`${FILM.length} photos`, 'Praktica L2'],
    body: () => `<div class="bar"><b>Kleve · roll no. 1</b><span>click a photo to open it</span></div>${folder(FILM, '')}`,
    mount: openFrom(() => FILM) },
  photos: { title: 'Photos', icon: 'picture', w: 560, h: 420, status: () => [`${photos.length} photo${photos.length === 1 ? '' : 's'}`, ''],
    body: () => `<div class="bar"><b>My Pictures</b><span>click a photo to open it</span>${hallOn() ? '<a href="/walk">walk through the hall</a>' : ''}</div>${folder(photos, 'Nothing here yet.')}`,
    mount: openFrom(() => photos) },
  view: { title: 'Photo', icon: 'picture', w: 660, h: 520, status: () => ['', ''],
    body: () => '<div class="view"><div class="pic"><img alt="Photograph by Ibad Hasan"></div><div class="nav"><button class="btn" type="button" data-step="-1">◀ back</button><button class="btn" type="button" data-step="1">next ▶</button></div></div>',
    mount(el, win) {
      const step = (by) => { win.arg.at = (win.arg.at + by + win.arg.list.length) % win.arg.list.length; APPS.view.show(win); };
      const frame = el.querySelector('.pic');
      let x0 = null;      // swipe left or right on a photo to change it
      frame.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
      frame.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 40) step(e.clientX < x0 ? 1 : -1); x0 = null; });
      frame.addEventListener('pointercancel', () => { x0 = null; });
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-step]'); if (b) step(Number(b.dataset.step)); });
      win.el.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
    },
    show(win) {
      const { list, at } = win.arg, item = list[at];
      win.el.querySelector('.pic img').src = item.src;
      win.el.querySelector('.nav').hidden = list.length < 2;
      setTitle(win, item.name);
      win.el.querySelector('.status').innerHTML = `<span>${at + 1} of ${list.length}</span><span>${esc(item.note || '')}</span>`;
      if (list.length > 1) new Image().src = list[(at + 1) % list.length].src;      // have the next one ready
    } },
  videos: { title: 'Videos', icon: 'video', w: 540, h: 470, status: () => [`${VIDEOS.length} films`, `<a href="${YOUTUBE}" target="_blank" rel="noopener">@cryeteria on YouTube</a>`],
    body: () => `<div class="screen"></div><div class="rows">${VIDEOS.map((v, i) => `<button class="row${i ? '' : ' on'}" type="button" data-video="${i}"><span>${esc(v.title)}</span><small>${v.length}</small></button>`).join('')}</div>`,
    mount(el) {
      const screen = el.querySelector('.screen');
      // Only a still picture until play is pressed, so nothing heavy loads by itself
      const poster = (v) => { screen.innerHTML = `<button class="poster" type="button" aria-label="Play ${esc(v.title)}"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt=""><i></i></button>`; screen.dataset.id = v.id; screen.dataset.title = v.title; };
      poster(VIDEOS[0]);
      el.addEventListener('click', (e) => {
        const row = e.target.closest('[data-video]');
        if (row) { el.querySelectorAll('.row').forEach((r) => r.classList.toggle('on', r === row)); poster(VIDEOS[Number(row.dataset.video)]); }
        if (e.target.closest('.poster')) screen.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${screen.dataset.id}?autoplay=1&rel=0" title="${esc(screen.dataset.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
      });
    } },
  // the owner's bookshelf (16 Dec 2026): the books the owner ticks in The Lair › Books (js/bookshelf.js, loaded when opened)
  books: { title: 'Books', icon: 'book', w: 640, h: 520, status: () => [`${bookCount} book${bookCount === 1 ? '' : 's'}`, 'on my shelf'],
    body: () => '<div class="bs-host"></div>',
    mount: (el) => import('./bookshelf.js?v=1').then((m) => m.mount(el.querySelector('.bs-host'), EDGE)).catch(() => {}) },
  lair: { title: 'The Lair', icon: 'lair', w: 350, h: 250, status: () => ['private', ''],
    body: () => `<div class="banner">${pic('lair')}<div><b>The Lair</b><small>private · sign in</small></div></div><div class="pane"><p>This part of the computer is locked. It is only for Ibad.</p><div class="keys"><a class="btn" href="/lair">Sign in</a></div></div>` },
  pdf: { title: 'PDF Tool', icon: 'pdf', link: '/pdf' }, // a shortcut: the PDF compiler page (the file pdf.html, shown as /pdf), opens in a new tab, no window
  hub: { title: 'Horizon Hub', icon: 'hub', link: '/hub' }, // a shortcut: the Hub inside the site (its own sign-in), opens in a new tab, no window
  hello: { title: 'Say Hello', icon: 'mail', w: 420, h: 440, status: () => ['', ''],
    body() {
      const rows = [];
      const email = emailOf(profile);
      for (const [key, name] of [['ig', 'Instagram'], ['x', 'X'], ['git', 'GitHub']]) {
        const url = webLink(profile.socials?.[key]);
        if (url) rows.push(`<a class="row" href="${esc(url)}" target="_blank" rel="me noopener noreferrer"><span>${name}</span><small>open</small></a>`);
      }
      if (email || text(profile.vcardPhone)) rows.push('<button class="row" type="button" data-vcard><span>Save to contacts</span><small>contact card</small></button>');
      // a message to the owner's email (Dec 2026): Send opens the visitor's own email app with the message filled in. Nothing is sent from this page.
      const form = email ? `<form class="hello" data-hello novalidate>
        <p>Write me a message. Send opens your email app with it filled in.</p>
        <label>Your name<input name="name" type="text" maxlength="80" autocomplete="name"></label>
        <label>Message<textarea name="msg" rows="5" maxlength="4000"></textarea></label>
        <div class="hello-foot"><small data-hello-note>${esc(email)}</small><button type="submit">Send</button></div>
      </form>` : '';
      if (!form && !rows.length) return '<p class="hello-none">Nothing here just now. Please try again in a moment.</p>';
      return form + (rows.length ? `<div class="rows${email ? '' : ' top'}">${rows.join('')}</div>` : '');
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
// System Properties: opened from the desktop's right-click menu (not an icon)
const bornAt = Date.now();
function wallName() {
  const mine = visitorWall(); if (mine) return `Kleve no. ${Number(mine.slice(5))} (your pick)`;
  let c = ''; try { c = JSON.parse(recall(localStorage, 'os.wall') || 'null')?.choice || ''; } catch (e) {}
  if (/^film-\d{2}$/.test(c)) return `Kleve no. ${Number(c.slice(5))}, on film`;
  if (c.startsWith('photo:')) return 'One of his photos';
  if (c.startsWith('color:')) return 'A plain colour';
  if (c === 'custom') return 'His own photo';
  return 'Kleve, on film';
}
APPS.about = { title: 'System Properties', icon: 'lair', w: 380, h: 470, status: () => ['', ''],
  body() {
    const mins = Math.max(1, Math.round((Date.now() - bornAt) / 60000));
    const dxb = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' });
    const rows = [['Registered to', 'Guest'], ['Made by', 'Ibad Hasan, in Dubai'], ['Wallpaper', wallName()], ['Camera', 'Praktica L2, 35 mm film'],
      ['Your screen', `${innerWidth} × ${innerHeight}`], ['Time in Dubai', dxb], ['Switched on', `${mins} min ago`]];
    return `<div class="about"><div class="about-top">${pic('bulb')}<div><b>IbadOS</b><small>Home Edition · version 12.2026</small></div></div>`
      + `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${window.xpLook ? `<h3 class="about-h">Window colours</h3>${window.xpLook.html()}<small class="about-n">Only on this device. At night everything stays black.</small>` : ''}<div class="keys"><button class="btn" type="button" data-ok>OK</button></div></div>`;
  },
  mount: (el) => el.addEventListener('click', (e) => { if (e.target.closest('[data-ok]')) closeWin('about'); }),
  show: () => refresh('about'),
};
// Horizon: the modern look of this same site (horizon.html). The choice is remembered on this device; Classic stays the default.
function toHorizon() {
  keep(localStorage, 'os.look', 'horizon');
  const veil = document.createElement('div');
  veil.className = 'to-horizon'; veil.setAttribute('role', 'status');
  veil.innerHTML = '<p>Switching to IbadOS <b>Horizon</b>…</p>';
  document.body.appendChild(veil);
  if (!calm) document.body.classList.add('crt-off');
  setTimeout(() => { location.href = '/horizon'; }, calm ? 0 : 900);
}
addEventListener('pageshow', (e) => { if (e.persisted) { document.body.classList.remove('crt-off'); document.querySelector('.to-horizon')?.remove(); } });
APPS.horizon = { title: 'Switch to modern website', icon: 'horizon', go: toHorizon };
// Things the owner switched off in Settings › Website (kept from the last visit so they do not flash)
let hide = []; try { hide = JSON.parse(recall(localStorage, 'os.hide') || '[]'); } catch (e) {}
// The hall (a try-out switched in Settings > Labs): a link in Photos while it is on for everyone, or on for the owner
// alone on a device signed in to The Lair
let labs = []; try { labs = JSON.parse(recall(localStorage, 'os.labs') || '[]') || []; } catch (e) {}
const hallOn = () => { let own = []; try { own = JSON.parse(recall(localStorage, 'lair.labs') || '[]'); } catch (e) {} return labs.includes('walk') || (Array.isArray(own) && own.includes('walk')); };
if (!Array.isArray(hide)) hide = [];
const onDesktop = () => ['welcome', 'film', ...(photos.length ? ['photos'] : []), 'videos', ...(bookCount ? ['books'] : []), 'lair', 'hub', 'pdf', 'hello', 'horizon'].filter((id) => !hide.includes(id));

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
  URL.revokeObjectURL(url);
}

/* ---------- windows ---------- */
const wins = {};
let top = 10, opened = 0;
function setTitle(win, title) {
  win.el.querySelector('.tbar b').textContent = title;
  win.task.querySelector('span').textContent = title;
  win.task.setAttribute('aria-label', title);               // phones hide the words, so the button still has a name
  win.el.setAttribute('aria-label', title);
}
function focus(id) {
  for (const k of Object.keys(wins)) { wins[k].el.classList.toggle('active', k === id); wins[k].task.classList.toggle('active', k === id); }
  if (id && wins[id]) { wins[id].el.hidden = false; wins[id].el.style.zIndex = ++top; }
}
function focusTop() {
  let best = null;
  for (const k of Object.keys(wins)) if (!wins[k].el.hidden && (!best || Number(wins[k].el.style.zIndex) > Number(wins[best].el.style.zIndex))) best = k;
  focus(best);
}
function closeWin(id) {
  const w = wins[id];
  if (!w) return;
  w.el.remove(); w.task.remove(); delete wins[id];
  focusTop();
}
function statusOf(app) { const [a, b] = app.status(); return `<span>${a}</span><span>${b}</span>`; }
// Fill a window again after the profile or photos arrive
function refresh(id) {
  const win = wins[id];
  if (!win) return;
  // anything typed in the window stays (Dec 2026: Refresh emptied a half-written Say Hello message)
  const body = win.el.querySelector('.wbody');
  const typed = [...body.querySelectorAll('input[name], textarea[name]')].map((f) => [f.name, f.value]);
  body.innerHTML = APPS[id].body();
  for (const [name, value] of typed) { const f = body.querySelector(`[name="${name}"]`); if (f) f.value = value; }
  win.el.querySelector('.status').innerHTML = statusOf(APPS[id]);
}
function openApp(id, arg) {
  const app = APPS[id];
  if (!app) return;
  closeStart();
  if (app.go) { app.go(); return; }
  if (app.link) { window.open(app.link, '_blank', 'noopener,noreferrer'); return; }
  let win = wins[id];
  if (!win) {
    const el = document.createElement('section');
    el.className = 'win'; el.setAttribute('role', 'dialog'); el.tabIndex = -1;
    const room = desktop.getBoundingClientRect(), n = opened++ % 6;
    const w = Math.min(app.w, room.width - 16), h = Math.min(app.h, room.height - 16);
    el.style.width = `${w}px`; el.style.height = `${h}px`;
    el.style.left = `${Math.max(8, Math.min(room.width - w - 8, 150 + n * 34))}px`;
    el.style.top = `${Math.max(8, Math.min(room.height - h - 8, 30 + n * 30))}px`;
    el.innerHTML = `<header class="tbar">${pic(app.icon)}<b></b><button class="tb min" type="button" aria-label="Minimize">_</button><button class="tb max" type="button" aria-label="Maximize">□</button><button class="tb x" type="button" aria-label="Close">×</button></header>`
      + (app.menu ? '<div class="menu" aria-hidden="true"><span>File</span><span>Edit</span><span>View</span><span>Help</span></div>' : '')
      + `<div class="wbody">${app.body()}</div><div class="status">${statusOf(app)}</div>`;
    const task = document.createElement('button');
    task.className = 'task'; task.type = 'button'; task.innerHTML = `${pic(app.icon)}<span></span>`; // named in setTitle
    win = wins[id] = { el, task, arg };
    setTitle(win, app.title);
    layer.appendChild(el); tasks.appendChild(task);
    if (app.mount) app.mount(el.querySelector('.wbody'), win);

    el.addEventListener('pointerdown', () => focus(id));
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWin(id); });
    el.querySelector('.x').addEventListener('click', () => closeWin(id));
    el.querySelector('.min').addEventListener('click', () => { el.hidden = true; focusTop(); });
    el.querySelector('.max').addEventListener('click', () => el.classList.toggle('maxed'));
    task.addEventListener('click', () => {
      if (el.hidden || !el.classList.contains('active')) focus(id); else { el.hidden = true; focusTop(); }
    });
    drag(el);
  }
  win.arg = arg || win.arg;
  if (app.show) app.show(win);
  focus(id);
  win.el.focus({ preventScroll: true });
}
// move a window by its title bar
function drag(el) {
  const bar = el.querySelector('.tbar');
  let from = null;
  bar.addEventListener('dblclick', (e) => { if (!e.target.closest('.tb')) el.classList.toggle('maxed'); });
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.tb') || el.classList.contains('maxed') || small.matches) return;
    from = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!from) return;
    const room = desktop.getBoundingClientRect();
    el.style.left = `${Math.max(60 - el.offsetWidth, Math.min(room.width - 60, e.clientX - from.x))}px`;
    el.style.top = `${Math.max(0, Math.min(room.height - 30, e.clientY - from.y))}px`;
  });
  const drop = () => { from = null; };
  bar.addEventListener('pointerup', drop);
  bar.addEventListener('pointercancel', drop);
}

/* ---------- desktop icons and the start menu ---------- */
const icons = $('icons');
const start = $('start'), menu = $('startmenu');
function drawIcons() {
  icons.replaceChildren(...onDesktop().map((id) => {
    const b = document.createElement('button');
    b.className = 'icon'; b.type = 'button'; b.dataset.id = id;
    b.innerHTML = `${pic(APPS[id].icon)}<span>${APPS[id].title}</span>`;
    iconDrag(b);
    b.addEventListener('click', (e) => {
      if (b.dataset.dragged) { delete b.dataset.dragged; return; } // it was moved, not opened
      icons.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
      if (touch.matches || e.detail === 0) openApp(id);        // a tap, or Enter on the keyboard, opens it
    });
    b.addEventListener('dblclick', () => openApp(id));
    return b;
  }));
  $('startlist').innerHTML = onDesktop().map((id) => `<button type="button" data-app="${id}">${pic(APPS[id].icon)}${APPS[id].title}</button>`).join('');
  placeIcons();
}

// Icons can be moved: drag them with the mouse, or press and hold then drag on a phone. They snap to a
// grid, and their spots are remembered on this device (one layout for phones, one for big screens).
const spotKey = () => `os.icons.${small.matches ? 's' : 'w'}`;
const cellSize = () => (small.matches ? { w: icons.clientWidth / 3, h: 96 } : { w: 86, h: 84 });
const loadSpots = () => { try { return JSON.parse(recall(localStorage, spotKey()) || 'null'); } catch (e) { return null; } };
const saveSpots = (s) => keep(localStorage, spotKey(), JSON.stringify(s));
function placeIcons() {
  const spots = loadSpots(); const btns = [...icons.children];
  icons.classList.toggle('free', !!spots);
  if (!spots) { btns.forEach((b) => { b.style.left = b.style.top = b.style.width = b.style.height = ''; }); return; }
  const { w, h } = cellSize();
  const cols = Math.max(1, Math.floor(icons.clientWidth / w)); const rows = Math.max(1, Math.floor(icons.clientHeight / h));
  const taken = new Set(); const later = [];
  const put = (b, c, r) => { taken.add(`${c},${r}`); spots[b.dataset.id] = [c, r]; Object.assign(b.style, { left: `${c * w}px`, top: `${r * h}px`, width: `${w}px`, height: `${h}px` }); };
  for (const b of btns) {
    const p = spots[b.dataset.id];
    const c = p ? Math.min(p[0], cols - 1) : -1; const r = p ? Math.min(p[1], rows - 1) : -1;
    if (p && !taken.has(`${c},${r}`)) put(b, c, r); else later.push(b);
  }
  for (const b of later) { // new icons, or ones pushed off a smaller screen: the first free spot
    let done = false;
    for (let i = 0; i < cols * rows && !done; i++) {
      const c = small.matches ? i % cols : Math.floor(i / rows); const r = small.matches ? Math.floor(i / cols) : i % rows;
      if (!taken.has(`${c},${r}`)) { put(b, c, r); done = true; }
    }
  }
}
function iconDrag(b) {
  let from = null; let dragging = false; let timer = null;
  const begin = () => {
    if (!loadSpots()) { // first move: keep every icon where the grid put it
      const { w, h } = cellSize(); const s = {};
      for (const x of icons.children) s[x.dataset.id] = [Math.round(x.offsetLeft / w), Math.round(x.offsetTop / h)];
      saveSpots(s); placeIcons();
    }
    dragging = true; b.classList.add('dragging');
  };
  // While pressed, follow the pointer over the whole page (a quick drag leaves the icon at once)
  const watch = (on) => ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => (on ? addEventListener : removeEventListener)(t, t === 'pointermove' ? move : end));
  b.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    from = { x: e.clientX, y: e.clientY, id: e.pointerId, mouse: e.pointerType === 'mouse' }; dragging = false;
    if (!from.mouse) timer = setTimeout(() => { if (from) begin(); }, 350);
    watch(true);
  });
  const move = (e) => {
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x; const dy = e.clientY - from.y;
    if (!dragging) {
      if (from.mouse && Math.hypot(dx, dy) > 6) begin();
      else if (!from.mouse && Math.hypot(dx, dy) > 10) { clearTimeout(timer); from = null; }
      return;
    }
    b.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const end = (e) => {
    if (from && e.pointerId !== from.id) return;
    clearTimeout(timer); watch(false);
    if (!from) return;
    if (dragging && e.type === 'pointerup') {
      const { w, h } = cellSize();
      const cols = Math.max(1, Math.floor(icons.clientWidth / w)); const rows = Math.max(1, Math.floor(icons.clientHeight / h));
      const c = Math.max(0, Math.min(cols - 1, Math.round((b.offsetLeft + e.clientX - from.x) / w)));
      const r = Math.max(0, Math.min(rows - 1, Math.round((b.offsetTop + e.clientY - from.y) / h)));
      const s = loadSpots() || {}; const mine = s[b.dataset.id];
      const other = Object.keys(s).find((k) => k !== b.dataset.id && s[k][0] === c && s[k][1] === r);
      if (other && mine) s[other] = mine; // swap with the icon already there
      s[b.dataset.id] = [c, r]; saveSpots(s);
      b.dataset.dragged = '1'; setTimeout(() => { delete b.dataset.dragged; }, 400);
    }
    b.style.transform = ''; b.classList.remove('dragging');
    from = null; dragging = false; placeIcons();
  };
  b.addEventListener('contextmenu', (e) => { if (!from || !from.mouse) e.preventDefault(); }); // no phone menu on a long press
}
small.addEventListener('change', placeIcons);
addEventListener('resize', () => { clearTimeout(placeIcons.t); placeIcons.t = setTimeout(placeIcons, 150); });
drawIcons();
desktop.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.icon')) icons.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
  if (!e.target.closest('.win')) focus(null);
});

function closeStart() { menu.hidden = true; start.setAttribute('aria-expanded', 'false'); }
start.addEventListener('click', () => { menu.hidden = !menu.hidden; start.setAttribute('aria-expanded', String(!menu.hidden)); });
menu.addEventListener('click', (e) => { const b = e.target.closest('[data-app]'); if (b) openApp(b.dataset.app); });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#startmenu') && !e.target.closest('#start')) closeStart(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeStart(); });
function lineUp() { try { localStorage.removeItem(spotKey()); } catch (e) {} placeIcons(); closeStart(); }
$('lineup').addEventListener('click', lineUp);
$('restart').addEventListener('click', () => { try { sessionStorage.removeItem('os.on'); } catch (e) {} location.href = location.pathname; });

/* ---------- right-click menus (Dec 2026): on the desktop, on an icon, on a window's title bar ----------
   A right-click with the mouse, the keyboard's Menu key (or Shift+F10), or a long press on an empty spot on a phone.
   Inside a window the browser's own menu stays (to copy text or open a link). */
const ctx = document.createElement('div');
ctx.className = 'ctx'; ctx.id = 'ctx'; ctx.setAttribute('role', 'menu'); ctx.hidden = true;
document.body.appendChild(ctx);
let ctxItems = [];
const SEP = { sep: true };
function closeCtx() { if (!ctx.hidden) { ctx.hidden = true; ctxItems = []; } }
function showCtx(items, x, y) {
  closeStart();
  ctxItems = items.filter(Boolean);
  ctx.innerHTML = ctxItems.map((it, i) => (it.sep ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}"${it.main ? ' class="main"' : ''}${it.off ? ' disabled' : ''}><span>${esc(it.label)}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button>`)).join('');
  ctx.hidden = false;
  ctx.style.left = `${Math.max(4, Math.min(innerWidth - ctx.offsetWidth - 4, x))}px`;
  ctx.style.top = `${Math.max(4, Math.min(innerHeight - ctx.offsetHeight - 4, y))}px`;
  ctx.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
}
ctx.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const it = ctxItems[b.dataset.i]; closeCtx(); it.run(); });
ctx.addEventListener('keydown', (e) => {
  const list = [...ctx.querySelectorAll('button:not([disabled])')]; const i = list.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeCtx(); }
});
ctx.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ctx')) closeCtx(); }, true);
addEventListener('resize', closeCtx);
addEventListener('blur', closeCtx);

// A small yellow note above the clock, like the old "balloon" tips
function balloon(msg) {
  let b = $('balloon');
  if (!b) { b = document.createElement('div'); b.id = 'balloon'; b.className = 'balloon'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
  b.textContent = msg; b.hidden = false;
  clearTimeout(balloon.t); balloon.t = setTimeout(() => { b.hidden = true; }, 2600);
}
const linkTo = (id) => (id === 'horizon' ? `${location.origin}/?look=horizon` : APPS[id].link ? new URL(APPS[id].link, location.href).href : `${location.origin}/?open=${id}`);
async function copyLink(url) {
  try { await navigator.clipboard.writeText(url); balloon('Link copied'); return; } catch (e) {}
  const t = document.createElement('textarea'); t.value = url; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;left:0;top:0';
  document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  t.remove();
  if (ok) balloon('Link copied'); else window.prompt('Copy this link:', url);
}
function refreshDesk() { // like the old Refresh: the icons blink, and the profile and photos are read again
  icons.style.visibility = 'hidden';
  setTimeout(() => { icons.style.visibility = ''; }, 160);
  load();
}
const deskMenu = () => [
  { label: 'Refresh', run: refreshDesk },
  { label: 'Line up icons', run: lineUp },
  SEP,
  { label: 'Next wallpaper', hint: 'only for you', run: nextWall },
  visitorWall() ? { label: "Ibad's wallpaper", run: () => setVisitorWall('') } : null,
  { label: root.getAttribute('data-light') === 'night' ? 'Switch to day' : 'Switch to night', run: flip },
  hide.includes('horizon') ? null : { label: 'Switch to modern website', run: toHorizon },
  SEP,
  { label: 'Window colours', hint: 'only for you', run: () => openApp('about') },
  { label: 'Properties', run: () => openApp('about') },
];
const iconMenu = (id) => [
  { label: 'Open', main: true, run: () => openApp(id) },
  { label: 'Copy link', run: () => copyLink(linkTo(id)) },
  SEP,
  { label: 'Line up icons', run: lineUp },
];
function winMenu(id) {
  const el = wins[id].el;
  return [
    { label: el.classList.contains('maxed') ? 'Restore' : 'Maximize', off: small.matches, run: () => el.classList.toggle('maxed') },
    { label: 'Minimize', run: () => { el.hidden = true; focusTop(); } },
    id !== 'view' ? { label: 'Copy link', run: () => copyLink(linkTo(id)) } : null,
    SEP,
    { label: 'Close', main: true, run: () => closeWin(id) },
  ];
}
let lastPointer = 'mouse';
document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
desktop.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.wbody')) return; // inside a window: the browser's own menu
  e.preventDefault();
  const keyboard = e.clientX === 0 && e.clientY === 0; // the Menu key: no pointer position
  if (!keyboard && lastPointer !== 'mouse') return; // phones use the long press below (and icons are dragged)
  const icon = e.target.closest('.icon'); const win = e.target.closest('.win');
  const r = (icon || win?.querySelector('.tbar') || desktop).getBoundingClientRect();
  const x = keyboard ? r.left + Math.min(r.width / 2, 60) : e.clientX; const y = keyboard ? r.top + Math.min(r.height / 2, 40) : e.clientY;
  if (icon) { icons.querySelectorAll('.sel').forEach((b) => b.classList.remove('sel')); icon.classList.add('sel'); showCtx(iconMenu(icon.dataset.id), x, y); }
  else if (win) { const id = Object.keys(wins).find((k) => wins[k].el === win); if (id) { focus(id); showCtx(winMenu(id), x, y); } }
  else showCtx(deskMenu(), x, y);
});
// a long press on an empty spot of the desktop, on a phone or tablet
let press = null;
desktop.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || e.target.closest('.icon, .win, button, a')) return;
  const p = { x: e.clientX, y: e.clientY, id: e.pointerId };
  p.t = setTimeout(() => { if (press !== p) return; press = null; navigator.vibrate?.(10); showCtx(deskMenu(), p.x, p.y); }, 550);
  press = p;
});
const letGo = (e) => {
  if (!press || e.pointerId !== press.id) return;
  if (e.type === 'pointermove' && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10) return;
  clearTimeout(press.t); press = null;
};
['pointermove', 'pointerup', 'pointercancel'].forEach((t) => desktop.addEventListener(t, letGo));

const clock = $('clock');
const tick = () => { const d = new Date(); clock.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
tick();
setInterval(tick, 15000);

/* ---------- the wallpaper picked in The Lair › Settings (remembered here so it shows straight away next time) ---------- */
const wall = document.querySelector('.wall');
function showWall(choice, ownUrl) {
  let image = ''; let colour = '';
  if (/^film-\d{2}$/.test(choice || '')) image = `img/film/kleve-${choice.slice(5)}.webp`;
  else if (/^color:#[0-9a-f]{6}$/i.test(choice || '')) colour = choice.slice(6);
  else if ((choice || '').startsWith('photo:')) { const p = photos.find((x) => x.name === choice.slice(6)); if (p) image = p.src; }
  else if (choice === 'custom' && ownUrl) image = ownUrl;
  wall.style.backgroundImage = image ? `url("${image.replace(/"/g, '%22')}")` : colour ? 'none' : '';
  wall.style.backgroundColor = colour;
  keep(localStorage, 'os.wall', JSON.stringify({ choice, ownUrl, image, colour }));
  paintMine();
}
function paintCached() { try { const w = JSON.parse(recall(localStorage, 'os.wall') || 'null'); wall.style.backgroundImage = w?.image ? `url("${w.image.replace(/"/g, '%22')}")` : w?.colour ? 'none' : ''; wall.style.backgroundColor = w?.colour || ''; } catch (e) {} }
paintCached();
// A visitor can try the other film photos as wallpaper (right-click › Next wallpaper). Only on their own device.
const MINE = 'os.wall.mine';
const WALLS = FILM.map((f, i) => `film-${String(i + 1).padStart(2, '0')}`);
const visitorWall = () => { const v = recall(localStorage, MINE) || ''; return WALLS.includes(v) ? v : ''; };
function paintMine() { const v = visitorWall(); if (v) { wall.style.backgroundImage = `url("img/film/kleve-${v.slice(5)}.webp")`; wall.style.backgroundColor = ''; } }
function setVisitorWall(v) {
  if (v) keep(localStorage, MINE, v); else try { localStorage.removeItem(MINE); } catch (e) {}
  if (v) paintMine(); else paintCached();
  if (wins.about) refresh('about');
}
const nextWall = () => setVisitorWall(WALLS[(WALLS.indexOf(visitorWall()) + 1) % WALLS.length]);
paintMine();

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
    // The default look from Settings: a visitor who never picked one follows it
    const site = profile.look === 'horizon' ? 'horizon' : 'classic';
    keep(localStorage, 'os.look.default', site);
    if (site === 'horizon' && !recall(localStorage, 'os.look') && !query.get('look')) { keep(sessionStorage, 'os.look.auto', '1'); location.replace('/horizon' + location.search); return; }
    photos = (Array.isArray(data.exhibition) ? data.exhibition : [])
      .filter((x) => x && typeof x.url === 'string' && x.url.startsWith('/'))
      .map((x, i) => ({ name: text(x.id) || `photo-${i + 1}.jpg`, src: EDGE + x.url, thumb: EDGE + x.url, note: text(x.date) }));
    bookCount = Number.isFinite(profile.books) ? profile.books : 0; keep(localStorage, 'os.books', String(bookCount));
    const own = (small.matches && profile.wallpaperSmallUrl) || profile.wallpaperUrl; // phones get the lighter copy
    showWall(text(profile.wallpaper), own ? EDGE + own : '');
  } catch (e) {
    // the helper did not answer: the last remembered profile and photos stay
  } finally {
    clearTimeout(timer);
  }
  drawIcons();
  ['welcome', 'photos', 'hello'].forEach(refresh);
  if (wins.books) wins.books.el.querySelector('.status').innerHTML = statusOf(APPS.books); // its shelf fills itself; only the count changes
}
load();

/* ---------- switching on ---------- */
const boot = $('boot');
function arrive() {
  boot.classList.add('off');
  setTimeout(() => { boot.hidden = true; }, 700);
  keep(sessionStorage, 'os.on', '1');
  const want = query.get('open');
  if (want) want.split(',').filter((id) => !hide.includes(id)).forEach((id) => openApp(id, id === 'view' ? { list: FILM, at: 0 } : null)); // otherwise just the desktop (Dec 2026)
}
function switchOn() {
  if (boot.classList.contains('going')) return;
  boot.classList.add('going');
  $('boot-go').hidden = true;
  $('boot-load').hidden = false;
  setTimeout(arrive, calm ? 200 : 1500);
}
if (recall(sessionStorage, 'os.on') || query.get('boot') === '0') arrive();
else {
  boot.addEventListener('click', switchOn);
  boot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') switchOn(); });
  boot.focus();
}

// the site keeps itself on this device for visits with no connection (js/offline.js), once the page has settled
addEventListener('load', () => setTimeout(() => import('./offline.js?v=1').catch(() => {}), 2500));
if (document.readyState === 'complete') setTimeout(() => import('./offline.js?v=1').catch(() => {}), 2500);
