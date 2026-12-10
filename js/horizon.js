// IbadOS Horizon: the modern look of the homepage (his ask, Dec 2026). Classic (index.html, js/desktop.js) stays the default.
// Minimal: no icons. A drawn grid with a horizon, the apps as large italic words, and a lens that bends the grid under the mouse.
// The same content as Classic: the profile and the Photos folder come from the always-on helper, Film is in img/film/,
// Videos only talk to YouTube once play is pressed. No trackers, no blur; the one font (Italianno) is kept on this site.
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
  document.querySelector('meta[name="theme-color"]').content = mode === 'night' ? '#000000' : '#f3f1ea';
}
setLight(root.getAttribute('data-light') === 'night' ? 'night' : 'day');
$('light').addEventListener('click', () => {
  const next = root.getAttribute('data-light') === 'night' ? 'day' : 'night';
  setLight(next);
  keep(localStorage, 'os.light', next);
  draw();
});
addEventListener('storage', (e) => { if (e.key === 'os.light' && (e.newValue === 'night' || e.newValue === 'day')) { setLight(e.newValue); draw(); } });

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
    body: () => `<div class="reveal"><p class="eyebrow">${photos.length} photo${photos.length === 1 ? '' : 's'}</p><h3 class="display">Photos</h3>${tiles(photos, 'Nothing here yet.')}</div>`,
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
  lair: { title: 'The Lair', w: 420, h: 400,
    body: () => '<div class="locked reveal"><p class="eyebrow">Private</p><h3 class="display">The Lair</h3><p>This part is locked. It is only for Ibad.</p><a class="pill" href="/lair">Sign in</a></div>' },
  hub: { title: 'Hub', link: 'https://script.google.com/macros/s/AKfycbzDN2HIu0VYA1UJBJ_1YKBCj8MSAF0sUC-WGwuRYzAQ6vlJIWVU3-307tbiemi9KIMRiQ/exec' }, // the same shortcut as in Classic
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

/* ---------- home: the apps as words ---------- */
const home = $('home');
const apps = $('apps');
function drawHome() {
  apps.innerHTML = '<p class="mark">IbadOS Horizon</p>' + onHome().map((id, i) => {
    const a = APPS[id];
    const inner = `<small>${String(i + 1).padStart(2, '0')}</small><span>${esc(a.title)}</span>`;
    return a.link
      ? `<a class="app" data-id="${id}" style="--i:${i + 1}" href="${esc(a.link)}" target="_blank" rel="noopener">${inner}</a>`
      : `<button class="app" type="button" data-id="${id}" style="--i:${i + 1}">${inner}</button>`;
  }).join('');
}
drawHome();
if (!calm) { home.classList.add('arrive'); setTimeout(() => home.classList.remove('arrive'), 1700); }
apps.addEventListener('click', (e) => {
  const b = e.target.closest('.app');
  if (b && !APPS[b.dataset.id].link) openApp(b.dataset.id, b);
});

/* ---------- the room: a grid with a horizon, and with a mouse a lens that bends it ----------
   Drawn once and then left alone; it is only drawn again while the lens is moving. Phones never run the lens. */
const cv = $('grid');
const g = cv.getContext('2d');
let W = 0, H = 0, hy = 0, lines = [];
const lens = { x: -400, y: -400, r: 0, k: 0, tw: 0, tx: -400, ty: -400, hot: false, on: false };
let looping = false;
function build() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const phone = small.matches;
  hy = Math.round(H * (phone ? 0.17 : 0.24));        // the floor's horizon
  const top = hy - Math.round(H * 0.035);             // the ceiling stops a little above it
  const vx = W * (phone ? 0.5 : 0.6);                 // where the lines run to
  const step = 14; lines = [];
  const add = (p) => { if (p.length < 4) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } lines.push({ p, x0, x1, y0, y1 }); };
  const row = (y) => { const p = []; for (let x = -20; x <= W + 20; x += step) p.push(x, y); add(p); };
  for (let gap = 5, y = hy + 2; y < H + 40; gap *= 1.28, y += gap) row(y);       // across: closer together toward the horizon
  for (let gap = 5, y = top - 2; y > -40; gap *= 1.28, y -= gap) row(y);
  const spread = Math.max(W, 700) / 7;
  for (let n = -44; n <= 44; n++) {                                               // toward the vanishing point
    const bx = vx + (n + 0.5) * spread; const a = []; const b = [];
    for (let y = hy + 2; y <= H + 20; y += step) { const x = vx + (bx - vx) * (y - hy) / (H - hy); a.push(x, y); if (x < -60 || x > W + 60) break; }
    for (let y = top - 2; y >= -20; y -= step) { const x = vx + (bx - vx) * (top - y) / (H - hy); b.push(x, y); if (x < -60 || x > W + 60) break; }
    add(a); add(b);
  }
}
let bx = 0, by = 0;
function bend(x, y) { // inside the lens: push outward (a bulge) and, over something clickable, twist
  const dx = x - lens.x, dy = y - lens.y, R2 = lens.r * lens.r, d2 = dx * dx + dy * dy;
  if (d2 >= R2) { bx = x; by = y; return; }
  const q = 1 - d2 / R2, s = 1 + lens.k * q, a = lens.tw * q * q, c = Math.cos(a), sn = Math.sin(a);
  bx = lens.x + (dx * c - dy * sn) * s; by = lens.y + (dx * sn + dy * c) * s;
}
function path(ox, warp) {
  g.beginPath();
  for (const l of lines) {
    if (warp && (l.x1 < lens.x - lens.r * 1.6 || l.x0 > lens.x + lens.r * 1.6 || l.y1 < lens.y - lens.r * 1.6 || l.y0 > lens.y + lens.r * 1.6)) continue;
    const p = l.p;
    for (let i = 0; i < p.length; i += 2) {
      let x = p[i], y = p[i + 1];
      if (warp) { bend(x, y); x = bx; y = by; }
      if (i) g.lineTo(x + ox, y); else g.moveTo(x + ox, y);
    }
  }
  g.stroke();
}
function draw() {
  const night = root.getAttribute('data-light') !== 'day';
  const rgb = night ? '64,176,240' : '27,86,166';
  g.clearRect(0, 0, W, H);
  const t = hy / H; const fade = g.createLinearGradient(0, 0, 0, H);     // brightest at the horizon
  fade.addColorStop(0, `rgba(${rgb},${night ? 0.5 : 0.3})`);
  fade.addColorStop(Math.max(0, t - 0.05), `rgba(${rgb},${night ? 0.95 : 0.62})`);
  fade.addColorStop(Math.min(1, t + 0.03), `rgba(${rgb},${night ? 0.95 : 0.62})`);
  fade.addColorStop(1, `rgba(${rgb},${night ? 0.36 : 0.24})`);
  g.lineWidth = 1; g.strokeStyle = fade; path(0, false);
  // the grid steps back behind the words on the left, so they stay easy to read
  const reach = small.matches ? W : Math.min(W * 0.62, 760); const veil = g.createLinearGradient(0, 0, reach, 0);
  const bg = night ? '0,0,0' : '243,241,234';
  veil.addColorStop(0, `rgba(${bg},.86)`); veil.addColorStop(0.55, `rgba(${bg},${small.matches ? 0.7 : 0.62})`); veil.addColorStop(1, `rgba(${bg},${small.matches ? 0.45 : 0})`);
  g.fillStyle = veil; g.fillRect(0, hy + 14, reach, H);
  if (lens.r < 1) return;
  g.save();
  g.beginPath(); g.arc(lens.x, lens.y, lens.r, 0, Math.PI * 2); g.clip();
  g.fillStyle = night ? '#02050b' : '#fbfaf6'; g.fill();
  const split = 2 + lens.k * 9;                                           // the colours pull apart as it bends harder
  if (night) g.globalCompositeOperation = 'lighter';
  g.lineWidth = 1.2;
  g.strokeStyle = night ? 'rgba(255,72,48,.85)' : 'rgba(224,64,31,.6)'; path(-split, true);
  g.strokeStyle = night ? 'rgba(40,255,214,.7)' : 'rgba(14,150,140,.55)'; path(split, true);
  g.strokeStyle = night ? 'rgba(130,205,255,.95)' : 'rgba(27,86,166,.95)'; path(0, true);
  g.restore();
  const ring = g.createLinearGradient(lens.x - lens.r, lens.y - lens.r, lens.x + lens.r, lens.y + lens.r);
  ring.addColorStop(0, night ? 'rgba(255,90,60,.9)' : 'rgba(224,64,31,.8)'); ring.addColorStop(1, night ? 'rgba(92,196,255,.9)' : 'rgba(27,86,166,.8)');
  g.beginPath(); g.arc(lens.x, lens.y, lens.r, 0, Math.PI * 2); g.lineWidth = 1.2; g.strokeStyle = ring; g.stroke();
}
function frame() {
  const tr = lens.on ? (lens.hot ? 124 : 62) : 0, tk = lens.hot ? 0.45 : 0.18, tt = lens.hot ? 0.6 : 0;
  lens.x += (lens.tx - lens.x) * 0.17; lens.y += (lens.ty - lens.y) * 0.17;
  lens.r += (tr - lens.r) * 0.13; lens.k += (tk - lens.k) * 0.1; lens.tw += (tt - lens.tw) * 0.08;
  draw();
  const still = Math.abs(lens.tx - lens.x) < 0.3 && Math.abs(lens.ty - lens.y) < 0.3 && Math.abs(tr - lens.r) < 0.4 && Math.abs(tk - lens.k) < 0.004 && Math.abs(tt - lens.tw) < 0.004;
  if (still) looping = false; else requestAnimationFrame(frame);
}
const wake = () => { if (!looping) { looping = true; requestAnimationFrame(frame); } };
build(); draw();
if (!calm) {
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches) return;
    lens.tx = e.clientX; lens.ty = e.clientY;
    if (!lens.on) { lens.on = true; lens.x = lens.tx; lens.y = lens.ty; }
    lens.hot = !!e.target.closest?.('a, button, .handle');     // it grows and twists over anything clickable
    wake();
  }, { passive: true });
  root.addEventListener('pointerleave', () => { lens.on = false; lens.hot = false; wake(); });
}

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
addEventListener('resize', () => {
  build(); draw();
  if (openId) { if (!small.matches) fit(APPS[openId]); else { win.style.width = ''; win.style.height = ''; } place(); }
});
if (!recall(localStorage, 'os.horizon.seen')) $('hint').hidden = false;
$('hint-ok').addEventListener('click', () => { $('hint').hidden = true; keep(localStorage, 'os.horizon.seen', '1'); });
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
