// IbadOS Horizon: the modern look of the homepage (his ask, Dec 2026). Classic (index.html, js/desktop.js) stays the default.
// The same content as Classic: the profile and the Photos folder come from the always-on helper, Film is in img/film/,
// Videos only talk to YouTube once play is pressed. No trackers, no fonts to download, no live blur.
const query = new URLSearchParams(location.search);
// (When trying the page on this computer, ?edge= can point it at a stand-in helper. Ignored on the real site.)
const EDGE = (['localhost', '127.0.0.1'].includes(location.hostname) && query.get('edge')) || 'https://api.ibadhasan.com';
const YOUTUBE = 'https://www.youtube.com/@cryeteria';
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 640px), (max-height: 480px)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');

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
  document.querySelector('meta[name="theme-color"]').content = mode === 'night' ? '#0d0d16' : '#1b1b1f';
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
let profile = {};     // set in The Lair's Settings; anything left blank is simply not shown

/* ---------- the wallpaper: the one picked in Settings (or this visitor's own pick in Classic) ---------- */
const cssUrl = (u) => `url("${new URL(u, location.href).href.replace(/"/g, '%22')}")`;
const softOf = (image) => (/^img\/film\/kleve-\d{2}\.webp$/.test(image) ? image.replace('.webp', '-s.webp') : image);
function paintWall({ image = '', soft = '', colour = '' } = {}) {
  const s = root.style;
  if (colour) { s.setProperty('--wall', 'none'); s.setProperty('--wall-soft', 'none'); s.setProperty('--wall-colour', colour); return; }
  s.removeProperty('--wall-colour');
  s.setProperty('--wall', cssUrl(image || (small.matches ? 'img/wall-s.webp' : 'img/wall.webp')));
  s.setProperty('--wall-soft', cssUrl(soft || (image ? softOf(image) : 'img/wall-s.webp'))); // the copy that is blurred behind the glass
}
function wallFromCache() {
  const mine = recall(localStorage, 'os.wall.mine') || '';
  if (/^film-(0[1-9]|10)$/.test(mine)) { const image = `img/film/kleve-${mine.slice(5)}.webp`; paintWall({ image }); return; }
  try { const w = JSON.parse(recall(localStorage, 'os.wall') || 'null'); paintWall({ image: text(w?.image), colour: /^#[0-9a-f]{6}$/i.test(w?.colour || '') ? w.colour : '' }); } catch (e) { paintWall(); }
}
function showWall(choice, ownUrl, ownSmall) {
  let image = ''; let colour = '';
  if (/^film-\d{2}$/.test(choice || '')) image = `img/film/kleve-${choice.slice(5)}.webp`;
  else if (/^color:#[0-9a-f]{6}$/i.test(choice || '')) colour = choice.slice(6);
  else if ((choice || '').startsWith('photo:')) { const p = photos.find((x) => x.name === choice.slice(6)); if (p) image = p.src; }
  else if (choice === 'custom' && ownUrl) image = ownUrl;
  keep(localStorage, 'os.wall', JSON.stringify({ choice, ownUrl, image, colour })); // the same note Classic keeps
  if (recall(localStorage, 'os.wall.mine')) { wallFromCache(); return; }
  paintWall({ image, colour, soft: choice === 'custom' ? ownSmall : '' });
}
wallFromCache();

/* ---------- the apps ---------- */
const glyph = {
  welcome: '<path class="solid" d="M12 2.500l2.100 6.400 6.400 2.100-6.400 2.100L12 19.500l-2.100-6.400L3.500 11l6.400-2.100z"/><path class="solid" d="M19 16.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z"/>',
  film: '<path d="M3.500 8.500h17v11h-17zM8.500 8.500l1.500-3h4l1.500 3"/><circle cx="12" cy="14" r="3.300"/>',
  photos: '<rect x="3.500" y="5" width="17" height="14" rx="3"/><path d="M4 16.500l4.500-4.500 3.500 3.500 2.500-2.500 5.500 5"/><circle class="solid" cx="15.800" cy="9.200" r="1.500"/>',
  videos: '<path class="solid" d="M8.500 5.600v12.800a1 1 0 0 0 1.500.9l10.300-6.400a1 1 0 0 0 0-1.800L10 4.700a1 1 0 0 0-1.500.9z"/>',
  lair: '<rect x="5" y="10.500" width="14" height="10" rx="3"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/><path d="M12 14.500v2.200"/>',
  hub: '<path d="M6 19.500v-6M12 19.500v-13M18 19.500v-9" stroke-width="3.200"/>',
  pdf: '<path d="M7 3h7l4.500 4.500V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v4.500h4.500M9 13h6M9 16.500h4"/>',
  hello: '<rect x="3" y="5.500" width="18" height="13" rx="3"/><path d="M3.800 7.500l8.200 6 8.200-6"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph[name]}</svg>`;
const orb = (id) => `<span class="orb" style="--a:${APPS[id].tone[0]};--b:${APPS[id].tone[1]}${APPS[id].tone[2] ? `;--g:${APPS[id].tone[2]}` : ''}">${svg(id)}</span>`;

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
  welcome: { title: 'Welcome', tone: ['#ffffff', '#e6e6ec', '#f08a12'], w: 560, h: 470,
    body: () => `<div class="copy reveal"><p class="eyebrow">Welcome</p><h3 class="display">Hi, I’m Ibad.</h3>${text(profile.bio) ? `<p class="lead">${esc(text(profile.bio))}</p>` : ''}<p>This is my corner of the internet.</p><p>Open an app. Look through some film photos. Switch the lights when it gets late.</p><p>Make yourself at home.</p></div>` },
  film: { title: 'Film', tone: ['#565962', '#1d1e23'], w: 860, h: 620,
    body: () => `<div class="reveal"><p class="eyebrow">Praktica L2 · 35 mm</p><h3 class="display">Kleve, roll no. 1</h3>${tiles(FILM, '')}</div>`,
    mount: openFrom(() => FILM) },
  photos: { title: 'Photos', tone: ['#ffffff', '#e6e6ec', '#2f8fe6'], w: 860, h: 620,
    body: () => `<div class="reveal"><p class="eyebrow">${photos.length} photo${photos.length === 1 ? '' : 's'}</p><h3 class="display">Photos</h3>${tiles(photos, 'Nothing here yet.')}</div>`,
    mount: openFrom(() => photos) },
  videos: { title: 'Videos', tone: ['#2c2c31', '#0d0d0f', '#ff4d6d'], w: 720, h: 620,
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
  lair: { title: 'The Lair', tone: ['#9a88ff', '#4a35c9'], w: 420, h: 400,
    body: () => `<div class="locked reveal">${orb('lair')}<h3>The Lair</h3><p>This part is private. It is only for Ibad.</p><a class="pill" href="/lair">Sign in</a></div>` },
  hub: { title: 'Hub', tone: ['#4be08c', '#12a150'], link: 'https://script.google.com/macros/s/AKfycbzDN2HIu0VYA1UJBJ_1YKBCj8MSAF0sUC-WGwuRYzAQ6vlJIWVU3-307tbiemi9KIMRiQ/exec' }, // the same shortcut as in Classic
  pdf: { title: 'PDF Tool', tone: ['#ff7468', '#e0362c'], link: '/pdf' },
  hello: { title: 'Say Hello', tone: ['#58b9ff', '#1877f2'], w: 520, h: 640,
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
      return `<div class="reveal"><p class="eyebrow">Say hello</p><h3 class="display">Let’s talk.</h3>${form}${rows.length ? `<div class="list links">${rows.join('')}</div>` : ''}</div>`;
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
const onHome = () => ['welcome', 'film', ...(photos.length ? ['photos'] : []), 'videos', 'lair', 'hub', 'pdf', 'hello'];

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

/* ---------- home: the apps in a honeycomb (3 · 2 · 3, or 2 · 3 · 2) ---------- */
const home = $('home');
const apps = $('apps');
function rowsFor(n) {
  if (n === 8) return [3, 2, 3];
  if (n === 7) return [2, 3, 2];
  const out = []; let left = n; let three = true;
  while (left > 0) { const take = Math.min(left, three ? 3 : 2); out.push(take); left -= take; three = !three; }
  return out;
}
function drawHome() {
  const ids = onHome(); let at = 0;
  apps.innerHTML = rowsFor(ids.length).map((count) => `<div class="row">${ids.slice(at, at += count).map((id) => {
    const a = APPS[id]; const i = ids.indexOf(id);
    return a.link
      ? `<a class="app" data-id="${id}" style="--i:${i}" href="${esc(a.link)}" target="_blank" rel="noopener">${orb(id)}<span class="name">${esc(a.title)}</span></a>`
      : `<button class="app" type="button" data-id="${id}" style="--i:${i}">${orb(id)}<span class="name">${esc(a.title)}</span></button>`;
  }).join('')}</div>`).join('');
}
drawHome();
if (!calm) { home.classList.add('arrive'); setTimeout(() => home.classList.remove('arrive'), 1600); }
apps.addEventListener('click', (e) => {
  const b = e.target.closest('.app');
  if (b && !APPS[b.dataset.id].link) openApp(b.dataset.id, b);
});
// With a mouse, an app leans toward the pointer a little
apps.addEventListener('pointermove', (e) => {
  if (!fine.matches || calm) return;
  const b = e.target.closest('.app'); if (!b) return;
  const o = b.querySelector('.orb'); const r = o.getBoundingClientRect();
  const dx = (e.clientX - (r.left + r.width / 2)) / r.width; const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
  o.style.transform = `perspective(420px) rotateX(${(-dy * 10).toFixed(1)}deg) rotateY(${(dx * 10).toFixed(1)}deg) scale(1.07)`;
});
apps.addEventListener('pointerout', (e) => { const b = e.target.closest('.app'); if (b && !b.contains(e.relatedTarget)) b.querySelector('.orb').style.transform = ''; });

const tick = () => {
  const d = new Date();
  $('time').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  $('date').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};
tick();
setInterval(tick, 15000);

/* ---------- the window (one at a time) ---------- */
const win = $('win');
let openId = '';       // which app is open
let from = null;       // the app button it grew out of
let pos = { x: 0, y: 0 };
// Line the blurred wallpaper up behind a glass panel
const frostAt = (el, x, y) => { el.style.setProperty('--gx', x.toFixed(1)); el.style.setProperty('--gy', y.toFixed(1)); };
function place() {
  if (small.matches) { win.style.transform = ''; const r = win.getBoundingClientRect(); frostAt(win, r.left, r.top); return; }
  win.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
  frostAt(win, pos.x, pos.y);
}
function fit(a) {
  const w = Math.min(a.w, innerWidth - 48); const h = Math.min(a.h, innerHeight - 170);
  win.style.width = `${w}px`; win.style.height = `${Math.max(260, h)}px`;
  pos = { x: Math.round((innerWidth - w) / 2), y: Math.max(20, Math.round((innerHeight - Math.max(260, h)) / 2 - 34)) };
}
function originFrom(el) {
  const w = win.getBoundingClientRect();
  if (!el || !el.isConnected) return '50% 60%';
  const r = el.querySelector('.orb').getBoundingClientRect();
  return `${r.left + r.width / 2 - w.left}px ${r.top + r.height / 2 - w.top}px`;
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
    win.animate([{ transform: `${t} scale(.3)`, opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: `${t} scale(1)`, opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.2, 1.15, .3, 1)' });
  }
  win.focus({ preventScroll: true });
}
function closeApp() {
  if (!openId) return;
  const back = from; openId = ''; from = null;
  home.classList.remove('away'); home.inert = false;
  const done = () => { win.hidden = true; $('win-body').innerHTML = ''; if (back?.isConnected) back.focus({ preventScroll: true }); };
  if (calm) { done(); return; }
  const t = win.style.transform || 'translate3d(0,0,0)';
  win.style.transformOrigin = originFrom(back);
  win.animate([{ transform: `${t} scale(1)`, opacity: 1 }, { transform: `${t} scale(.4)`, opacity: 0 }], { duration: 220, easing: 'ease-in' }).onfinish = done;
}
$('win-close').addEventListener('click', closeApp);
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
  if (e.key === 'Escape' && openId) closeApp();
});

/* ---------- the floating bar, the first-visit note, the way back to Classic ---------- */
const dock = $('dock');
function frostFixed() {
  for (const el of [dock, $('hint')]) { if (el.hidden) continue; const r = el.getBoundingClientRect(); frostAt(el, r.left, r.top); }
}
addEventListener('resize', () => {
  frostFixed();
  if (openId) { if (!small.matches) fit(APPS[openId]); else { win.style.width = ''; win.style.height = ''; } place(); }
});
small.addEventListener?.('change', wallFromCache);
if (!recall(localStorage, 'os.horizon.seen')) $('hint').hidden = false;
$('hint-ok').addEventListener('click', () => { $('hint').hidden = true; keep(localStorage, 'os.horizon.seen', '1'); });
frostFixed();
$('to-classic').addEventListener('click', () => {
  try { localStorage.removeItem('os.look'); } catch (e) {}
  $('switching').hidden = false;
  setTimeout(() => { location.href = '/?look=classic'; }, calm ? 0 : 650);
});
addEventListener('pageshow', (e) => { if (e.persisted) $('switching').hidden = true; });

/* ---------- profile and the Photos folder, from the helper ---------- */
async function load() {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 10000);
  try {
    const res = await fetch(`${EDGE}/public/site`, { signal: stop.signal });
    if (!res.ok) throw new Error(`site ${res.status}`);
    const data = await res.json();
    profile = data.profile || {};
    photos = (Array.isArray(data.exhibition) ? data.exhibition : [])
      .filter((x) => x && typeof x.url === 'string' && x.url.startsWith('/'))
      .map((x, i) => ({ name: text(x.id) || `photo-${i + 1}.jpg`, src: EDGE + x.url, thumb: EDGE + x.url, note: text(x.date) }));
    const big = (small.matches && profile.wallpaperSmallUrl) || profile.wallpaperUrl; // phones get the lighter copy
    const light = profile.wallpaperSmallUrl || profile.wallpaperUrl;
    showWall(text(profile.wallpaper), big ? EDGE + big : '', light ? EDGE + light : '');
  } catch (e) { /* the helper did not answer: Film, Videos and the rest still work */ } finally {
    clearTimeout(timer);
  }
  drawHome();
  if (openId) from = apps.querySelector(`[data-id="${openId}"]`);
  if (['welcome', 'photos', 'hello'].includes(openId)) { const el = $('win-body'); const keepTop = el.scrollTop; el.innerHTML = APPS[openId].body(); el.scrollTop = keepTop; }
}
const want = (query.get('open') || '').split(',').find((id) => APPS[id] && !APPS[id].link);
if (want) openApp(want);
load();
