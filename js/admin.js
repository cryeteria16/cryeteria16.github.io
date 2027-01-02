// Settings for The Lair and the homepage. Everything is stored in the always-on helper.
import { passkeySupported, registerPasskey } from './passkey.js?v=1';
import * as wall from './people.js?v=7';
import * as SL from './set-looks.js?v=10'; // Horizon: Settings opens on tiles that show what each is set to

const EDGE = 'https://api.ibadhasan.com';
const $ = (id) => document.getElementById(id);
const token = (() => { try { return localStorage.getItem('lair.session'); } catch { return null; } })();
if (!token) location.replace('/lair');

const plain = (st, pc) => (st === 429 ? 'Too many tries. Wait a few minutes, then try again.' : st === 413 ? 'That is too big to send.' : st === 403 ? 'That is not allowed with this sign-in.' : pc ? 'Your PC answered, but could not do that just now. Try again in a minute.' : 'That did not work just now. Try again in a minute.');
async function edge(path, options = {}) {
  let res;
  try { res = await fetch(EDGE + path, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) } }); }
  catch { throw Object.assign(new Error('No internet connection. Nothing was changed.'), { offline: true }); } // was the browser's own words ("Failed to fetch", "Load failed")
  if (res.status === 401) { location.replace('/lair'); throw new Error('Signed out'); }
  // an answer cut off half-way is a failure, not an empty one: settings are saved on top of what was read (23 Dec 2026)
  const text = await res.text().catch(() => null); let data = {};
  try { if (text === null) throw 0; if (text) data = JSON.parse(text); } catch { if (res.ok) throw Object.assign(new Error('The connection was cut off. Try again.'), { offline: true }); }
  if (!res.ok) throw new Error(data.error || plain(res.status));
  return data;
}
// Small messages and questions in the page's own look (19 Dec 2026): they replace
// the browser's grey alert and confirm boxes, here and in js/phone.js (window.lairToast / window.lairAsk).
function toast(msg, kind = 'bad') {
  const box = $('a-toasts'); if (!box) return;
  const t = document.createElement('div'); t.className = 'a-toast ' + kind; t.textContent = String(msg); box.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, kind === 'ok' ? 1600 : 4200);
}
function ask(msg, yes = 'Yes') {
  return new Promise((done) => {
    const back = document.createElement('div'); back.className = 'a-ask'; back.setAttribute('role', 'dialog'); back.setAttribute('aria-modal', 'true');
    back.innerHTML = '<div class="a-ask-card"><div class="a-ask-bar">Settings</div><p></p><div class="a-ask-btns"><button type="button" class="btn btn-glass" data-no>Cancel</button><button type="button" class="btn" data-yes></button></div></div>';
    back.querySelector('p').textContent = String(msg); back.querySelector('[data-yes]').textContent = yes;
    const was = document.activeElement; // keyboard: the question keeps the Tab key between its two buttons, and hands it back after
    const end = (v) => { document.removeEventListener('keydown', key, true); back.classList.add('out'); setTimeout(() => back.remove(), 180); if (was && was.isConnected && was !== document.body) was.focus({ preventScroll: true }); done(v); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); end(false); } else if (e.key === 'Tab') { e.preventDefault(); back.querySelector(document.activeElement === back.querySelector('[data-yes]') ? '[data-no]' : '[data-yes]').focus(); } };
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-no]')) end(false); else if (e.target.closest('[data-yes]')) end(true); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back); back.querySelector('[data-yes]').focus();
  });
}
window.lairToast = toast; window.lairAsk = ask;

// Sections (19 Dec 2026): Settings is a set of pages with a list to pick from (down the side on a computer, a row of
// buttons on a phone) instead of one long scroll. /admin#people etc. open one; the last one is remembered for the visit.
// 27 Dec 2026 (fewer sections): five to pick from; a section with more than one page has a second, smaller row for them.
// The pages keep their old names (/admin#alerts), so every link still lands where it did.
const SECTIONS = [['Website', ['look', 'homepage', 'links']], ['This device', ['device', 'alerts']], ['People', ['people', 'signin']], ['Phones', ['iphone', 'app']], ['Labs', ['labs']]];
const PANES = SECTIONS.flatMap(([, ids]) => ids);
const lastIn = {}; // section -> the page last open in it, for this visit
function showPane(id, quiet) {
  if (!PANES.includes(id) || !$('pane-' + id)) id = 'look';
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + id));
  const sec = SECTIONS.find(([, ids]) => ids.includes(id)); lastIn[sec[0]] = id;
  const sub = $('set-sub'); sub.hidden = sec[1].length < 2;
  if (sub.dataset.sec !== sec[0]) { sub.dataset.sec = sec[0]; sub.innerHTML = sec[1].map((p) => '<button type="button" data-pane="' + p + '">' + $('pane-' + p).dataset.name + '</button>').join(''); }
  sub.querySelectorAll('button').forEach((b) => { const on = b.dataset.pane === id; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.querySelectorAll('#set-nav button').forEach((b) => { const on = b.dataset.sec === sec[0]; b.classList.toggle('on', on); if (on) { b.setAttribute('aria-current', 'page'); const row = b.parentElement; const mid = () => { row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2; }; mid(); requestAnimationFrame(mid); } else b.removeAttribute('aria-current'); });
  try { sessionStorage.setItem('admin.pane', id); } catch { /* private mode */ }
  if (id === 'iphone') { const d = $('iphone'); if (d && !d.open) d.open = true; }
  document.dispatchEvent(new CustomEvent('set-pane', { detail: id }));
  if (!quiet) { history.replaceState(null, '', location.pathname + location.search + '#' + id); window.scrollTo(0, 0); }
}
{
  const nav = $('set-nav');
  if (nav) {
    nav.innerHTML = SECTIONS.map(([name]) => '<button type="button" data-sec="' + name + '">' + name + '</button>').join('');
    nav.addEventListener('click', (e) => { const b = e.target.closest('[data-sec]'); if (b) showPane(lastIn[b.dataset.sec] || SECTIONS.find((s) => s[0] === b.dataset.sec)[1][0]); });
    $('set-sub').addEventListener('click', (e) => { const b = e.target.closest('[data-pane]'); if (b) showPane(b.dataset.pane); });
    // a page of The Lair opened from herewhile Settings is in a window: a big page opens in The Lair behind it
    document.addEventListener('click', (e) => { const a = e.target.closest('a[data-lair]'); if (!a || window.parent === window || !window.parent.__lairWM) return; e.preventDefault(); if (!window.parent.__lairWM.page(window, a.dataset.lair)) location.href = '/lair?f=1#' + a.dataset.lair; });
    document.documentElement.classList.add('set-js');
    const fromHash = () => location.hash.slice(1);
    let first = fromHash(); const tiles = SL.on && !PANES.includes(first); if (!PANES.includes(first)) { try { first = sessionStorage.getItem('admin.pane') || 'look'; } catch { first = 'look'; } }
    const plain = () => location.pathname + location.search;
    if (SL.on) SL.init({ panes: SECTIONS, show: (id) => showPane(id, true), api: (p) => pc(p), picUrl: (u) => (u ? 'https://vault.ibadhasan.com' + u : ''), toast: (t) => toast(t, 'ok'), front: () => { history.replaceState(null, '', plain()); SL.front(); window.scrollTo(0, 0); }, open: (id) => { SL.away(); history.pushState(null, '', plain() + '#' + id); showPane(id); } });
    showPane(first, true); if (tiles) SL.front();
    window.addEventListener('hashchange', () => { if (PANES.includes(fromHash())) { SL.away(); showPane(fromHash(), true); } else if (SL.on && !fromHash()) SL.front(); });
  }
}

const getValue = async (key) => (await edge(`/data/${key}`)).value || {};
async function merge(key, patch, button) {
  const label = button.textContent; button.disabled = true; button.textContent = 'Saving…';
  try {
    const current = await getValue(key);
    await edge(`/data/${key}`, { method: 'PUT', body: JSON.stringify({ value: { ...current, ...patch } }) });
    button.textContent = 'Saved'; toast('Saved', 'ok');
  } catch (e) { button.textContent = 'Not saved'; toast(e.message); }
  setTimeout(() => { button.textContent = label; button.disabled = false; }, 1600);
}

// Watchables on this device (14 Dec 2026): both on unless switched off here; js/lair.js reads them when it downloads
for (const [id, key] of [['dl-smart', 'lair.dl.smart'], ['dl-fast', 'lair.dl.fast'], ['video-bg', 'lair.video.bg'], ['tr-on', 'lair.trailers'], ['lair-winmode', 'lair.winmode'], ['lair-cols', 'lair.columns'], ['lair-glide', 'lair.glide'], ['lair-direct', 'lair.direct']]) {
  const box = $(id);
  try { box.checked = localStorage.getItem(key) !== '0'; } catch { box.checked = true; }
  box.addEventListener('change', () => { try { if (box.checked) localStorage.removeItem(key); else localStorage.setItem(key, '0'); } catch {} });
}
import('./side.js?v=1').then((m) => { $('cols-row').hidden = !m.tablet(); }).catch(() => {});
// At home, straight from the PC (2 Jan 2027, js/direct.js): the switch is this device's own; the line says what is so right now.
// The PC is only asked when this page of Settings is looked at.
import('./direct.js?v=1').then((m) => {
  const row = $('direct-row'); const SAY = { home: 'In use now', away: 'Not at home', off: 'House mode is off (Control room)', never: 'Off on this device' };
  const say = () => m.probe().then((s) => { $('direct-now').textContent = SAY[s] || SAY.away; });
  $('lair-direct').addEventListener('change', say); row.hidden = false;
  new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) say(); }).observe(row);
}).catch(() => {});
// Glide scrolling is a computer's switch (js/glass.js); The Lair as an app shows once the browser says it can be installed.
if (matchMedia('(hover: hover) and (pointer: fine)').matches) $('glide-row').hidden = false;
{
  let ask = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; $('install-row').hidden = false; });
  addEventListener('appinstalled', () => { ask = null; $('install-row').hidden = true; });
  $('install-btn').addEventListener('click', async () => { const e = ask; if (!e) return; ask = null; $('install-row').hidden = true; e.prompt(); const c = await e.userChoice.catch(() => null); if (c?.outcome !== 'accepted') { ask = e; $('install-row').hidden = false; } });
}
// Move with the phone (24 Dec 2026): Home's tiles and the Now Playing cover follow the phone's tilt (js/tilt.js). Shown on
// touch devices that can tell. Switching it on is the tap an iPhone needs for its own question.
import('./tilt.js?v=1').then((t) => {
  if (!t.can) return;
  const box = $('lair-tilt'); $('tilt-row').hidden = false; box.checked = t.wanted();
  box.addEventListener('change', async () => {
    if (!box.checked) return t.set(false);
    if (await t.ask()) return;
    box.checked = false; toast('This phone did not allow it. If it never asks again, close The Lair fully and open it once more.');
  });
}).catch(() => {});
// The Lair's glass look (Dec 2026): on by itself with Horizon, kept per device, read by js/light.js when The Lair opens
{
  const box = $('lair-glass');
  try { const pick = localStorage.getItem('lair.look'); const hz = (localStorage.getItem('os.look') || localStorage.getItem('os.look.default')) === 'horizon'; box.checked = hz && pick !== 'plain'; box.disabled = !hz; /* glass goes with Horizon only (13 Dec 2026) */ } catch {}
  box.addEventListener('change', () => { try { localStorage.setItem('lair.look', box.checked ? 'glass' : 'plain'); } catch {} });
}

// The Windows XP colour (js/xp.js, 22 Dec 2026): Classic only
if (window.xpLook?.classic) { $('xp-pick').innerHTML = window.xpLook.html(); $('xp-row').hidden = false; }
// Horizon's accent colour (js/light.js, 27 Dec 2026)
if (window.tintLook?.on) { $('tint-pick').innerHTML = window.tintLook.html(); $('tint-row').hidden = false; window.tintLook.ready(); }
// The place behind Horizon (js/places.js, 22 Dec 2026): only with the glass look, the only one that has a room
if (document.documentElement.hasAttribute('data-glass')) import('./places.js?v=3').then((m) => { m.picker($('place-pick')); $('place-row').hidden = false; }).catch(() => {});

// Saving the homepage or website parts only after they were read (Dec 2026: a failed read left blank boxes, and Save
// would then have hidden everything on the homepage and emptied the bio and links)
let profileLoaded = false;
const notLoaded = () => { if (profileLoaded) return false; toast('Settings did not load properly. Reload the page before saving, so nothing is lost.'); return true; };
(async () => {
  // Settings are only for the owner; someone else the owner let in is sent back
  const me = await edge('/auth/check');
  if (me.role === 'person') {
    document.querySelector('main').innerHTML = '<p class="note owner-note">Settings are only for the owner of The Lair.</p><a class="btn" href="/lair">Back to The Lair</a>';
    return;
  }
  loadPeople();
  const profile = await getValue('profile');
  wallChoice = typeof profile.wallpaper === 'string' ? profile.wallpaper : 'default';
  drawWalls();
  const look = profile.look === 'horizon' ? 'horizon' : 'classic';
  document.querySelectorAll('#look-pick input').forEach((r) => { r.checked = r.value === look; }); SL.tell('look', look);
  const hidden = Array.isArray(profile.hide) ? profile.hide : [];
  document.querySelectorAll('#show-list input').forEach((c) => { c.checked = !hidden.includes(c.value); });
  $('edit-bio').value = profile.bio || '';
  $('edit-email').value = profile.email || '';
  $('edit-vcard-phone').value = profile.vcardPhone || '';
  $('edit-social-ig').value = profile.socials?.ig || '';
  $('edit-social-x').value = profile.socials?.x || '';
  $('edit-social-git').value = profile.socials?.git || '';
  profileLoaded = true;
  loadHub(); drawIcon();
  loadSessions();
  loadPasskeys();
  loadKeys();
})().catch((e) => {
  const n = document.createElement('p'); n.className = 'note'; n.setAttribute('role', 'alert');
  n.textContent = e.offline ? 'Settings could not load: no internet connection. Reload the page when it is back, before changing anything.' : `Settings could not load. ${e.message} Reload the page before changing anything.`;
  document.querySelector('main')?.prepend(n);
});

// ---- Hub sign-in: the Hub's own username and password (until set, The Lair's open it) ----
async function loadHub() {
  try {
    const h = await edge('/hub/account');
    $('hub-username').value = h.username || '';
    $('hub-note').textContent = (h.own
      ? `Horizon Hub has its own sign-in: username "${h.username}". To change it, type a username and a new password.`
      : 'Horizon Hub opens with the same username and password as The Lair for now. Type a username and a new password to give it its own.')
      + (h.devices ? ` Signed in on ${h.devices} device${h.devices === 1 ? '' : 's'}.` : '');
    $('btn-reset-hub').hidden = !h.own;
  } catch { $('hub-note').textContent = 'Could not load the Horizon Hub sign-in.'; }
}
$('btn-save-hub').addEventListener('click', async (e) => {
  const btn = e.currentTarget; $('hub-error').textContent = '';
  const username = $('hub-username').value.trim(); const password = $('hub-password').value;
  if (password.length < 8) { $('hub-error').textContent = 'The password must be at least 8 characters.'; return; }
  btn.disabled = true; btn.textContent = 'Saving…';
  try { await edge('/hub/account', { method: 'PUT', body: JSON.stringify({ username, password }) }); $('hub-password').value = ''; btn.textContent = 'Saved'; await loadHub(); }
  catch (err) { $('hub-error').textContent = err.message; btn.textContent = 'Not saved'; }
  setTimeout(() => { btn.textContent = 'Save Horizon Hub sign-in'; btn.disabled = false; }, 1600);
});
$('btn-reset-hub').addEventListener('click', async () => {
  if (!await ask("Go back to The Lair's username and password for Horizon Hub? Every device is signed out of it.")) return;
  try { await edge('/hub/account', { method: 'DELETE' }); await loadHub(); } catch (err) { $('hub-error').textContent = err.message; }
});

async function loadSessions() {
  const box = $('session-list');
  try {
    const { sessions } = await edge('/auth/sessions'); SL.tell('sessions', sessions);
    box.innerHTML = '';
    sessions.forEach((s) => {
      const row = document.createElement('div'); row.className = 'row';
      const name = document.createElement('span'); name.textContent = `${s.device}${s.current ? ' (this device)' : ''}`;
      const when = document.createElement('small');
      when.textContent = new Date(s.lastSeen).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      row.append(name, when); box.appendChild(row);
    });
  } catch { box.innerHTML = '<div class="row"><span class="soft">Could not load.</span></div>'; }
}

// ---- desktop wallpaper: the built-in picture, a film photo, a homepage photo, a colour, or the owner's own ----
const FILMS = Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, '0'));
const COLOURS = [['#1f6f78', 'Teal'], ['#2a4b8d', 'Blue'], ['#5b4636', 'Brown'], ['#26232f', 'Night']];
let wallChoice = 'default'; let homePhotos = []; let ownWall = '';
async function drawWalls() {
  try { // homepage photos and the owner's own upload, as the homepage sees them
    const site = await (await fetch(`${EDGE}/public/site`, { cache: 'no-store' })).json();
    homePhotos = (site.exhibition || []).filter((x) => x && typeof x.url === 'string' && x.url.startsWith('/'));
    ownWall = site.profile?.wallpaperUrl ? EDGE + site.profile.wallpaperUrl : ownWall;
  } catch {}
  const opts = [
    { id: 'default', name: 'Kleve (standard)', thumb: '/img/wall-s.webp' },
    ...FILMS.map((n) => ({ id: `film-${n}`, name: `Film photo ${Number(n)}`, thumb: `/img/film/kleve-${n}-s.webp` })),
    ...homePhotos.map((p) => ({ id: `photo:${p.id}`, name: `Homepage photo ${p.id}`, thumb: EDGE + p.url })),
    ...COLOURS.map(([c, name]) => ({ id: `color:${c}`, name: `${name} colour`, colour: c })),
    ...(ownWall ? [{ id: 'custom', name: 'Your own photo', thumb: ownWall }] : []),
  ];
  const grid = $('wall-grid'); grid.innerHTML = '';
  for (const o of opts) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'wall-opt';
    b.dataset.id = o.id; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(o.id === wallChoice)); b.setAttribute('aria-label', o.name); b.title = o.name;
    if (o.colour) b.style.background = o.colour; else b.style.backgroundImage = `url("${o.thumb}")`;
    b.addEventListener('click', () => pickWall(o.id));
    grid.appendChild(b);
  }
  const up = document.createElement('button'); up.type = 'button'; up.className = 'wall-opt wall-add'; up.textContent = ownWall ? 'Change your photo' : 'Use your own photo';
  up.addEventListener('click', () => $('wall-input').click());
  grid.appendChild(up); tellWall();
}
async function pickWall(id) {
  const before = wallChoice; wallChoice = id; drawWallMarks();
  try { const current = await getValue('profile'); await edge('/data/profile', { method: 'PUT', body: JSON.stringify({ value: { ...current, wallpaper: id } }) }); }
  catch (e) { wallChoice = before; drawWallMarks(); toast(e.message); }
}
// the small picture on the Website tile
const tellWall = () => { const o = [...$('wall-grid').querySelectorAll('.wall-opt[role=radio]')].find((b) => b.dataset.id === wallChoice); if (o) SL.tell('wall', wallChoice.startsWith('color:') ? wallChoice.slice(6) : (o.style.backgroundImage.match(/url\("?(.+?)"?\)/) || [])[1] || ''); };
function drawWallMarks() {
  tellWall(); $('wall-grid').querySelectorAll('.wall-opt[role=radio]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === wallChoice)));
}
// A picture from this phone, shrunk here first (the helper keeps up to 1.9 MB)
function shrink(file, longSide, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, longSide / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that picture.'))), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that picture.')); };
    img.src = url;
  });
}
$('wall-input').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const up = $('wall-grid').querySelector('.wall-add'); if (up) { up.disabled = true; up.textContent = 'Uploading…'; }
  try {
    // a sharp copy for computers and a much lighter one for phones (saves mobile data)
    let blob = await shrink(file, 2560);
    if (blob.size > 1_850_000) blob = await shrink(file, 1920);
    const phone = await shrink(file, 1280, 0.78);
    const send = async (b, q) => {
      const res = await fetch(`${EDGE}/wallpaper${q}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: b });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
    };
    await send(blob, ''); await send(phone, '?size=small');
    ownWall = URL.createObjectURL(blob);
    wallChoice = 'custom'; await drawWalls(); await pickWall('custom');
  } catch (err) { toast(err.message); drawWalls(); }
});

$('btn-save-profile').addEventListener('click', (e) => !notLoaded() && merge('profile', {
  bio: $('edit-bio').value.trim(),
  email: $('edit-email').value.trim(), vcardPhone: $('edit-vcard-phone').value.trim(),
  socials: { ig: $('edit-social-ig').value.trim(), x: $('edit-social-x').value.trim(), git: $('edit-social-git').value.trim() },
}, e.currentTarget));

// ---- the site icon (browser tab, home screen): a square from the middle of a picture on this phone, made into a PNG here ----
async function drawIcon() {
  let url = '';
  try { const site = await (await fetch(`${EDGE}/public/site`, { cache: 'no-store' })).json(); url = site.profile?.iconUrl ? EDGE + site.profile.iconUrl : ''; } catch { return; }
  $('icon-preview').src = url || '/icons/apple-touch-icon.png?v=2';
  $('icon-name').textContent = url ? 'Your own icon' : 'Standard icon';
  $('icon-note').textContent = url ? 'From your picture' : 'Your mark';
  $('btn-icon-reset').hidden = !url;
  window.siteIcon?.(url);
  if (url) shrinkIcon(url);
}
// Speed check (15 Dec 2026): a 256px icon was about half of what a first visit downloads. Phones use 180px, so an
// older, bigger icon is made again at 180px once, the first time Settings sees it.
async function shrinkIcon(url) {
  try {
    if (sessionStorage.getItem('lair.icon.shrunk')) return;
    sessionStorage.setItem('lair.icon.shrunk', '1');
    const big = await (await fetch(url)).blob();
    if (big.size < 100_000) return;
    const png = await squarePng(big, 180);
    if (png.size >= big.size * 0.85) return;
    const res = await fetch(`${EDGE}/siteicon`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/png' }, body: png });
    if (res.ok) drawIcon();
  } catch {}
}
function squarePng(file, side = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const src = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas'); c.width = side; c.height = side;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, side, side);
      URL.revokeObjectURL(src);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that picture.'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('Could not read that picture.')); };
    img.src = src;
  });
}
$('btn-icon').addEventListener('click', () => $('icon-input').click());
$('icon-input').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const btn = $('btn-icon'); btn.disabled = true; btn.textContent = 'Uploading…';
  try {
    const png = await squarePng(file, 180); // the size phones use for a home-screen icon (256 was twice the download)
    const res = await fetch(`${EDGE}/siteicon`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/png' }, body: png });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
    await drawIcon();
  } catch (err) { toast(err.message); }
  btn.disabled = false; btn.textContent = 'Choose a picture for the icon';
});
$('btn-icon-reset').addEventListener('click', async () => {
  try { await edge('/siteicon', { method: 'DELETE' }); await drawIcon(); } catch (err) { toast(err.message); }
});

// Website: the look visitors get first, and what shows on the homepage. A switch saves by itself, a moment after the
// last change (19 Dec 2026); the old Save button is still there, hidden.
{
  let t = 0;
  const save = async () => {
    if (!profileLoaded) return toast('Settings did not load properly. Reload the page before changing these.');
    try {
      const current = await getValue('profile');
      await edge('/data/profile', { method: 'PUT', body: JSON.stringify({ value: { ...current, look: document.querySelector('#look-pick input:checked')?.value === 'horizon' ? 'horizon' : 'classic', hide: [...document.querySelectorAll('#show-list input')].filter((c) => !c.checked).map((c) => c.value) } }) });
      toast('Saved', 'ok');
    } catch (e) { toast('Not saved: ' + e.message); }
  };
  for (const id of ['look-pick', 'show-list']) $(id).addEventListener('change', () => { SL.tell('look', document.querySelector('#look-pick input:checked')?.value); clearTimeout(t); t = setTimeout(save, 600); });
}
$('btn-save-site').addEventListener('click', (e) => !notLoaded() && merge('profile', {
  look: document.querySelector('#look-pick input:checked')?.value === 'horizon' ? 'horizon' : 'classic',
  hide: [...document.querySelectorAll('#show-list input')].filter((c) => !c.checked).map((c) => c.value),
}, e.currentTarget));

$('btn-logout-others').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  if (!await ask('Sign out every other phone, tablet and computer?')) return;
  try { await edge('/auth/logout-others', { method: 'POST', body: '{}' }); loadSessions(); btn.textContent = 'Done'; } catch (err) { toast(err.message); }
});

// ---- People: others the owner lets into The Lair ----
let people = []; let editing = null; // the person whose page is open
const monthsWord = (n) => (n === 12 ? '1 year' : n === 24 ? '2 years' : `${n} ${n === 1 ? 'month' : 'months'}`);
function legacyShow() { const on = $('legacy-on').checked; $('legacy-months-row').hidden = !on; $('legacy-note-row').hidden = !on; $('legacy-hint').hidden = !on; }
$('legacy-on').addEventListener('change', legacyShow);
const legacyValue = () => ($('legacy-on').checked ? { months: Number($('legacy-months').value) || 6, note: $('legacy-note').value.trim() } : null);
// Who shows as a profile on the sign-in screen (19 Dec 2026).
// Everyone shows unless switched off here; a switch saves at once. Kept by the helper: the extra 'hide-signin' on a person,
// and for the owner PUT /people/me.
function drawSigninShow(me) {
  const box = $('signin-show'); if (!box) return; box.innerHTML = '';
  const row = (label, small, on, save) => {
    const l = document.createElement('label'); l.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('small'); b.textContent = small; meta.append(a, b);
    const c = document.createElement('input'); c.type = 'checkbox'; c.className = 'switch'; c.checked = on;
    c.addEventListener('change', async () => { c.disabled = true; try { await save(c.checked); toast('Saved', 'ok'); } catch (e) { c.checked = !c.checked; toast(e.message); } c.disabled = false; });
    l.append(meta, c); box.appendChild(l);
  };
  if (me) row(me.name + ' (you)', 'the owner', me.showSignin !== false, (on) => edge('/people/me', { method: 'PUT', body: JSON.stringify({ showSignin: on }) }));
  else box.innerHTML = '<div class="row"><span class="soft">This arrives in a few minutes. Reload the page then.</span></div>';
  for (const p of people) {
    if (p.legacy) continue;
    row(p.name, p.username, !(p.extras || []).includes('hide-signin'), async (on) => {
      const extras = (p.extras || []).filter((x) => x !== 'hide-signin'); if (!on) extras.push('hide-signin');
      await edge('/people/' + encodeURIComponent(p.id), { method: 'PATCH', body: JSON.stringify({ extras }) }); p.extras = extras;
    });
  }
}
// ---- Guest (1 Jan 2027): one code for visitors, look only. Kept by the helper (GET/PUT /guest); the PC is told to ask again. ----
const GUEST_NAMES = { movies: ['Watchables', 'films and shows'], photos: ['Gallery', 'photos and videos'], music: ['Audibles', 'your library, to listen'], books: ['Books', 'to read'], study: ['Study', 'the courses'] };
async function loadGuest(got) {
  const box = $('guest-box'); if (!box) return;
  let g = got; if (!g) { try { g = await edge('/guest'); } catch { box.innerHTML = '<div class="row"><span class="soft">This arrives in a few minutes. Reload the page then.</span></div>'; return; } }
  const put = async (body, said = 'Saved') => { try { const next = await edge('/guest', { method: 'PUT', body: JSON.stringify(body) }); toast(said, 'ok'); pc('/api/people/fresh', { method: 'POST', body: '{}' }).catch(() => { /* asleep: it asks again when it wakes */ }); loadGuest(next); } catch (e) { toast(e.message); loadGuest(); } };
  box.innerHTML = '';
  const sw = (label, small, on, save, off = false) => {
    const l = document.createElement('label'); l.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('small'); b.textContent = small; meta.append(a, b);
    const c = document.createElement('input'); c.type = 'checkbox'; c.className = 'switch'; c.checked = on; c.disabled = off;
    c.addEventListener('change', () => { c.disabled = true; save(c.checked); });
    l.append(meta, c); box.appendChild(l);
  };
  sw('Guest', !g.hasCode ? 'set a code first' : !g.on ? 'off: the code opens nothing' : g.devices ? `${g.devices} ${g.devices === 1 ? 'device is' : 'devices are'} in now` : 'on: nobody is in right now', g.on, (on) => put({ on }, on ? 'Guest is on' : 'Guest is off, and everyone is out'), !g.hasCode);
  const f = document.createElement('form'); f.className = 'row field'; f.autocomplete = 'off';
  const s = document.createElement('span'); s.textContent = g.hasCode ? 'New code (the one you set is not shown again)' : 'Code (6 characters or more)';
  const i = document.createElement('input'); i.type = 'text'; i.id = 'guest-code'; i.maxLength = 64; i.autocapitalize = 'none'; i.spellcheck = false; i.autocomplete = 'off';
  const b = document.createElement('button'); b.type = 'submit'; b.className = 'btn btn-glass'; b.textContent = g.hasCode ? 'Change the code' : 'Set the code';
  f.append(s, i, b); box.appendChild(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const code = i.value.trim();
    if (code.length < 6) return toast('The guest code needs 6 characters or more.');
    if (g.hasCode && g.devices && !(await ask(`Change the guest code? ${g.devices === 1 ? 'The guest who is' : 'The guests who are'} in now will be signed out.`, 'Change it'))) return;
    b.disabled = true; put(g.hasCode ? { code } : { code, on: true }, g.hasCode ? 'New code set' : 'Code set, and Guest is on');
  });
  for (const a of g.allowed || []) { const n = GUEST_NAMES[a] || [a, '']; sw(n[0], n[1], g.areas.includes(a), (on) => put({ areas: on ? [...g.areas, a] : g.areas.filter((x) => x !== a) })); }
  if (g.devices) {
    const r = document.createElement('div'); r.className = 'row'; const out = document.createElement('button'); out.type = 'button'; out.className = 'btn btn-glass'; out.textContent = 'Sign every guest out';
    out.addEventListener('click', async () => { out.disabled = true; try { const next = await edge('/guest/logout', { method: 'POST', body: '{}' }); toast('Every guest is out', 'ok'); pc('/api/people/fresh', { method: 'POST', body: '{}' }).catch(() => {}); loadGuest(next); } catch (e) { toast(e.message); out.disabled = false; } });
    r.appendChild(out); box.appendChild(r);
  }
}
async function loadPeople() {
  loadGuest();
  const box = $('people-list');
  let got; try { got = await edge('/people'); people = got.people || []; SL.tell('people', people.filter((p) => !p.legacy)); if (got.me) SL.tell('me', got.me); } catch { box.innerHTML = '<div class="row"><span class="soft">Could not load.</span></div>'; return; }
  drawSigninShow(got.me);
  box.innerHTML = '';
  if (!people.length) box.innerHTML = '<div class="row"><span class="soft">Only you for now.</span></div>';
  people.forEach((p) => {
    const row = document.createElement('div'); row.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = `${p.name} (${p.username})`;
    const what = document.createElement('small');
    const away = p.waiting ? 'has not come in yet' : p.devices ? `signed in on ${p.devices} ${p.devices === 1 ? 'device' : 'devices'}` : p.lastSeen ? `last in ${fmtDate(p.lastSeen)}` : 'not signed in yet';
    what.textContent = `${wall.summary(p)} · ${away}`;
    if (p.legacy) what.textContent = `Kept for later: ${p.legacyOpen ? 'OPEN NOW (you have been away long enough)' : `opens after ${monthsWord(p.legacy.months)} away`} · ${what.textContent}`;
    meta.append(name, what);
    const ed = document.createElement('button'); ed.className = 'edit'; ed.textContent = 'Open'; ed.setAttribute('aria-label', `What ${p.name} can open`);
    ed.addEventListener('click', () => openPerson(p));
    row.append(meta, ed); box.appendChild(row);
  });
}
// See as (23 Dec 2026): The Lair as this person gets it, in a tab of its own (js/lookas.js takes it from there)
function seeAs(p) {
  try { localStorage.setItem('lair.look', JSON.stringify({ id: p.id, who: p, at: Date.now() })); } catch { return toast('This browser would not allow that.'); }
  const url = `/lair?as=${encodeURIComponent(p.id)}`;
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; // installed on a phone: no tabs there
  const w = app ? null : window.open(url, '_blank');
  if (!w) (window.top || window).location.href = url;
}
// The tiles (js/people.js) save by themselves; what was saved is laid over the list here, or read back from it
wall.init({ $, edge, pc: (...a) => pc(...a), toast, ask, seeAs, changed: (id, v) => { const p = people.find((x) => x.id === id); if (p && v) Object.assign(p, v); return p; } });
// Hidden in Watchables (19 Dec 2026): shows and films one person never sees. Kept by
// the helper as a list of places in Movies (a show's folder, a film's file); the PC leaves them out for that person.
// Saved with the form's Save. Choosing needs the PC on (the titles come from it); taking one off the list does not.
let hideList = []; let hideAll = null;
const hideName = (path) => { const n = path.split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, ''); const m = n.match(/^(.+?)[\s._(\-\[]+((?:19|20)\d{2})(?=$|[\s._)\-\]])/); return m ? m[1].replace(/[._]+/g, ' ').trim() + ' (' + m[2] + ')' : n.replace(/[._]+/g, ' '); };
function renderHide() {
  const box = $('person-hide'); box.innerHTML = '';
  const row = (path, label, small) => {
    const l = document.createElement('label'); l.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('small'); b.textContent = small; meta.append(a, b);
    const c = document.createElement('input'); c.type = 'checkbox'; c.className = 'switch'; c.checked = hideList.includes(path);
    c.addEventListener('change', () => { hideList = hideList.filter((x) => x !== path); if (c.checked) hideList.push(path); b.textContent = c.checked ? 'Hidden from them' : small === 'Hidden from them' ? 'Shown again when you save' : small; });
    l.append(meta, c); box.appendChild(l);
  };
  if (hideAll) { // every show and film, hidden ones first
    const gone = hideList.filter((h) => !hideAll.some((t) => t.path === h)).map((h) => ({ path: h, name: hideName(h), kind: 'No longer on the PC' }));
    for (const t of [...gone, ...hideAll].sort((x, y) => hideList.includes(y.path) - hideList.includes(x.path) || x.name.localeCompare(y.name))) row(t.path, t.name, hideList.includes(t.path) ? 'Hidden from them' : t.kind);
    if (!box.children.length) box.innerHTML = '<div class="row"><span class="soft">No shows or films on the PC yet.</span></div>';
    return;
  }
  if (!hideList.length) { box.innerHTML = '<div class="row"><span class="soft">Nothing is hidden from them.</span></div>'; return; }
  for (const h of [...hideList].sort()) row(h, hideName(h), 'Hidden from them');
}
$('person-hide-pick').addEventListener('click', async () => {
  const btn = $('person-hide-pick'); btn.disabled = true; btn.textContent = 'Asking your PC…';
  try {
    const items = (await pc('/api/videos')).items || []; const seen = new Map();
    for (const v of items) {
      const top = (v.folder || '').split('/')[0];
      if (top === 'Downloads') continue; // saved from links: the owner's own
      if (top) { const t = seen.get('Movies/' + top) || { path: 'Movies/' + top, name: top, n: 0 }; t.n++; seen.set(t.path, t); } else seen.set(v.path, { path: v.path, name: hideName(v.path), n: 0 });
    }
    hideAll = [...seen.values()].map((t) => ({ path: t.path, name: t.name, kind: t.n > 1 ? t.n + ' episodes' : 'Film' }));
    renderHide(); btn.hidden = true;
  } catch (e) { toast(e.message); }
  btn.disabled = false; btn.textContent = 'Choose what to hide';
});
function openPerson(p, link = null) {
  editing = p; wall.wall(p, link);
  $('person-name').value = p.name;
  shareList = (p.folders || []).map((f) => ({ ...f }));
  hideList = [...(p.hide || [])]; hideAll = null; renderHide(); $('person-hide-pick').hidden = false;
  document.querySelectorAll('#person-extras input').forEach((c) => { c.checked = (p.extras || []).includes(c.value); });
  $('legacy-on').checked = !!p.legacy;
  const lm = String(p.legacy ? p.legacy.months : 6);
  if (![...$('legacy-months').options].some((o) => o.value === lm)) $('legacy-months').add(new Option(monthsWord(Number(lm)), lm));
  $('legacy-months').value = lm; $('legacy-note').value = p.legacy ? p.legacy.note || '' : '';
  legacyShow();
  renderShares(); $('folder-pick').hidden = true; $('person-add-folder').hidden = false;
  $('person-error').textContent = ''; $('pw-more').open = false;
  $('people-all').hidden = true; $('person-page').hidden = false; closeNew();
  window.scrollTo(0, 0); $('pw-name').focus({ preventScroll: true });
}
function closePerson() { if (!editing) return; editing = null; $('person-page').hidden = true; $('people-all').hidden = false; loadPeople(); window.scrollTo(0, 0); }
$('person-cancel').addEventListener('click', closePerson);
document.addEventListener('set-pane', () => { if (editing) closePerson(); }); // another page of Settings was opened
// Adding: a name, and the link comes back. Everything is off until it is switched on (31 Dec 2026)
let typedUser = false;
const userFrom = (n) => n.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/)[0].replace(/[^a-z0-9._-]/g, '').slice(0, 30);
function closeNew() { $('person-new').hidden = true; $('btn-add-person').hidden = false; }
$('btn-add-person').addEventListener('click', () => { $('person-new').reset(); typedUser = false; $('new-error').textContent = ''; $('person-new').hidden = false; $('btn-add-person').hidden = true; $('new-name').focus(); });
$('new-cancel').addEventListener('click', closeNew);
$('new-name').addEventListener('input', () => { if (typedUser) return; let u = userFrom($('new-name').value); if (u.length === 1 || u.length === 2) u = u.padEnd(3, '1'); $('new-username').value = people.some((p) => p.username === u) ? u + (people.length + 1) : u; });
$('new-username').addEventListener('input', () => { typedUser = true; });
$('person-new').addEventListener('submit', async (e) => {
  e.preventDefault(); const btn = $('new-save'); const err = $('new-error'); err.textContent = ''; btn.disabled = true;
  try {
    const r = await edge('/people', { method: 'POST', body: JSON.stringify({ name: $('new-name').value.trim(), username: $('new-username').value.trim(), invite: true, areas: [] }) });
    await loadPeople(); const p = people.find((x) => x.id === r.id); if (p) openPerson(p, r.invite); else closeNew();
  } catch (e2) { err.textContent = e2.message; }
  btn.disabled = false;
});
$('person-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const p = editing; if (!p) return;
  const btn = $('person-save'); const err = $('person-error'); err.textContent = '';
  const extras = [...document.querySelectorAll('#person-extras input:checked')].map((c) => c.value);
  if ((p.extras || []).includes('hide-signin')) extras.push('hide-signin'); // set in Sign-in screen, kept here
  btn.disabled = true;
  try {
    const body = { name: $('person-name').value.trim(), folders: shareList, extras, legacy: legacyValue(), hide: hideList };
    await edge(`/people/${encodeURIComponent(p.id)}`, { method: 'PATCH', body: JSON.stringify(body) });
    pc('/api/people/fresh', { method: 'POST', body: '{}' }).catch(() => { /* asleep: it asks again when it wakes */ });
    toast('Saved', 'ok'); await loadPeople(); const now = people.find((x) => x.id === p.id); if (now && editing === p) { const open = $('pw-more').open; editing = now; wall.wall(now); $('pw-more').open = open; }
  } catch (e2) { err.textContent = e2.message; }
  btn.disabled = false;
});
// Single folders (Dec 2026): picked from the owner's Vault on the
// PC, each at its own level. Saved with the person (the helper keeps them; the PC enforces them).
const SHARE_LEVELS = [['look', 'Look only'], ['add', 'Look and add'], ['edit', 'Full']];
const TOP_NAMES = { Movies: 'Videos', Backups: 'Phone backups' };
const showPath = (p) => p.split('/').map((x, i) => (i === 0 ? TOP_NAMES[x] || x : x)).join(' › ');
let shareList = [];
function renderShares() {
  const box = $('person-folders'); box.innerHTML = '';
  box.hidden = !shareList.length;
  shareList.sort((a, b) => a.path.localeCompare(b.path)).forEach((f) => {
    const row = document.createElement('div'); row.className = 'row share-row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = showPath(f.path);
    meta.append(name);
    const sel = document.createElement('select'); sel.setAttribute('aria-label', `What they can do in ${showPath(f.path)}`);
    for (const [v, label] of SHARE_LEVELS) sel.append(new Option(label, v, false, f.can === v));
    sel.addEventListener('change', () => { f.can = sel.value; });
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'edit'; rm.textContent = 'Remove';
    rm.addEventListener('click', () => { shareList = shareList.filter((x) => x !== f); renderShares(); });
    row.append(meta, sel, rm); box.appendChild(row);
  });
}
let pickPath = '';
async function loadPick(p) {
  pickPath = p;
  $('fp-where').textContent = p ? showPath(p) : 'Your Vault: pick a folder';
  $('fp-share').disabled = !p; $('fp-up').hidden = !p;
  const list = $('fp-list'); list.innerHTML = '<div class="row"><span class="soft ld-late">Loading…</span></div>';
  try {
    const d = await pc(`/api/drive/list?path=${encodeURIComponent(p)}`);
    const dirs = d.items.filter((i) => i.type === 'folder' && !(p === '' && i.name === 'People'));
    list.innerHTML = dirs.length ? '' : '<div class="row"><span class="soft">No folders inside. Share this one, or go up.</span></div>';
    dirs.sort((a, b) => (p ? a.name.localeCompare(b.name, undefined, { numeric: true }) : 0)).forEach((i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'row fp-row';
      b.innerHTML = '<svg class="ic" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
      const t = document.createElement('span'); t.textContent = p ? i.name : TOP_NAMES[i.name] || i.name; b.append(t);
      b.addEventListener('click', () => loadPick(i.path));
      list.appendChild(b);
    });
  } catch (e) {
    list.innerHTML = '';
    const r = document.createElement('div'); r.className = 'row';
    const t = document.createElement('span'); t.className = 'soft'; t.textContent = e.offline ? 'Your PC is asleep. Turn it on to pick folders.' : e.message;
    r.append(t); list.appendChild(r);
  }
}
$('person-add-folder').addEventListener('click', () => { $('folder-pick').hidden = false; $('person-add-folder').hidden = true; loadPick(''); });
$('fp-up').addEventListener('click', () => loadPick(pickPath.split('/').slice(0, -1).join('/')));
$('fp-cancel').addEventListener('click', () => { $('folder-pick').hidden = true; $('person-add-folder').hidden = false; });
$('fp-share').addEventListener('click', () => {
  if (!pickPath) return;
  if (!shareList.some((f) => f.path === pickPath)) shareList.push({ path: pickPath, can: 'look' });
  renderShares(); $('folder-pick').hidden = true; $('person-add-folder').hidden = false;
});

$('person-signout').addEventListener('click', async () => {
  if (!editing || !await ask(`Sign ${editing.name} out on every device? They can sign in again with their password.`)) return;
  try { await edge(`/people/${encodeURIComponent(editing.id)}/logout`, { method: 'POST', body: '{}' }); closePerson(); } catch (e) { toast(e.message); }
});
$('person-remove').addEventListener('click', async () => {
  if (!editing || !await ask(`Remove ${editing.name} from The Lair? They are signed out and can't come back in. Their folder stays on your PC (Vault › People) until you delete it.`)) return;
  try { await edge(`/people/${encodeURIComponent(editing.id)}`, { method: 'DELETE' }); closePerson(); } catch (e) { toast(e.message); }
});

// ---- Face ID devices ----
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
async function loadPasskeys() {
  const box = $('passkey-list');
  let passkeys;
  try { passkeys = (await edge('/auth/passkeys')).passkeys || []; } catch { box.innerHTML = '<div class="row"><span class="soft">Could not load.</span></div>'; return; }
  box.innerHTML = '';
  if (!passkeys.length) box.innerHTML = '<div class="row"><span class="soft">Not set up on any device yet.</span></div>';
  passkeys.forEach((p) => {
    const row = document.createElement('div'); row.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = p.device || 'Device';
    const when = document.createElement('small'); when.textContent = `Added ${fmtDate(p.created)}${p.lastUsed ? ` · last used ${fmtDate(p.lastUsed)}` : ''}`;
    meta.append(name, when);
    const rm = document.createElement('button'); rm.className = 'remove'; rm.textContent = 'Remove';
    rm.addEventListener('click', async () => {
      if (!await ask(`Remove Face ID for ${p.device}? That device will need the password next time.`)) return;
      try { await edge(`/auth/passkeys/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); loadPasskeys(); } catch (e) { toast(e.message); }
    });
    row.append(meta, rm); box.appendChild(row);
  });
  $('btn-add-passkey').hidden = !(await passkeySupported());
}
$('btn-add-passkey').addEventListener('click', async (e) => {
  const btn = e.currentTarget; btn.disabled = true; const label = btn.textContent; btn.textContent = 'Waiting for Face ID…';
  try {
    await registerPasskey(token);
    try { localStorage.setItem('lair.faceid', 'true'); } catch {}
    btn.textContent = 'Face ID is ready'; loadPasskeys();
  } catch (err) { btn.textContent = label; if (!err.cancelled) toast(err.message); }
  setTimeout(() => { btn.textContent = label; btn.disabled = false; }, 1800);
});

// ---- iPhone backup Shortcut keys (stored on the PC) ----
const PC = 'https://vault.ibadhasan.com';
async function pc(path, options = {}) {
  let res;
  try { res = await fetch(PC + path, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) } }); }
  catch { throw Object.assign(new Error(navigator.onLine === false ? 'No internet connection on this device.' : 'Your PC is asleep. Turn it on and try again.'), { offline: true }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || plain(res.status, true));
  return data;
}
async function loadKeys() {
  const box = $('key-list');
  let data;
  try { data = await pc('/api/photos/backup/keys'); data.keys = Array.isArray(data.keys) ? data.keys : []; } catch { $('old-keys').hidden = true; return; }
  $('old-keys').hidden = !data.keys.length; // only shown while an older key is still around
  box.innerHTML = '';
  data.keys.forEach((k) => {
    const row = document.createElement('div'); row.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = k.name;
    const when = document.createElement('small'); when.textContent = `Made ${fmtDate(k.created)}${k.lastUsed ? ` · last used ${fmtDate(k.lastUsed)}` : ' · not used yet'}`;
    meta.append(name, when);
    const rm = document.createElement('button'); rm.className = 'remove'; rm.textContent = 'Remove';
    rm.addEventListener('click', async () => {
      if (!await ask('Remove this key? A Shortcut still using it will stop working until you give it the key above.')) return;
      try { await pc(`/api/photos/backup/keys/${encodeURIComponent(k.id)}`, { method: 'DELETE' }); loadKeys(); } catch (e) { toast(e.message); }
    });
    row.append(meta, rm); box.appendChild(row);
  });
}
// ---- Labs: try-outs with a switch each (off, only the owner, everyone). The helper keeps them (doc 'labs') and tells
// each viewer only what is on for them. A new try-out needs a line here and its name in the helper's LABS. ----
{
  const LABS = [
    { id: 'walk', name: 'The hall', about: 'Your homepage photos as a gallery to walk through. In Horizon, Photos opens it for everyone already. This switch is for Classic. Only you: a link in My Pictures on devices signed in to The Lair. Everyone: visitors get that link too.', open: '/walk' },
    { id: 'freefilms', name: 'Free films', about: 'Old films from the Internet Archive in Watchables › Explore, saved to your PC with one tap. Everyone: people who have Watchables can browse and save them as well.' },
    { id: 'hdr', name: 'Bright photos', about: 'Suns and lights in a photo glow as they do in the iPhone’s own Photos. It needs iOS 26 or newer (or a bright HDR screen), and each photo you stop at is loaded in full, about 2 to 4 MB.' },
    { id: 'house', name: 'The house', about: 'Home in Horizon as a small house, cut open. Four rooms so far: Watchables, Music, the Control room and the Vault. Each shows what goes on there, and a tap takes you in. A button under it brings the cards back on this device.', open: '/lair' },
    { id: 'keep', solo: true, name: 'Keep', about: 'One line on Home that takes anything: a thing to do, a date in plain words, a link, a picture. It sorts itself, tells you when something is due, and works with the PC off. The Action Button, the share sheet and a widget for it are in Settings › iPhone.' },
  ];
  const STATES = [['off', 'Off'], ['me', 'Only you'], ['all', 'Everyone']];
  const box = $('labs-list'); let items = null; let busy = false;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const paint = () => {
    box.innerHTML = LABS.map((l) => `<div class="row lab-row"><span class="meta"><span>${esc(l.name)}${l.open && items[l.id] !== 'off' ? ` <a class="lab-open" href="${l.open}" target="_blank" rel="noopener">Open</a>` : ''}</span><small>${esc(l.about)}</small></span>
      <span class="lab-pick" role="radiogroup" aria-label="${esc(l.name)}">${STATES.filter(([v]) => v !== 'all' || !l.solo).map(([v, t]) => `<button type="button" role="radio" aria-checked="${items[l.id] === v}" data-lab="${l.id}" data-to="${v}">${t}</button>`).join('')}</span></div>`).join('');
  };
  const load = async () => {
    if (items || busy) return; busy = true;
    try { items = (await edge('/labs')).items || {}; paint(); }
    catch (e) { box.innerHTML = '<p class="note">Could not load. Check your connection and open this again.</p>'; }
    busy = false;
  };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lab]'); if (!b || !items || busy || items[b.dataset.lab] === b.dataset.to) return;
    const was = items[b.dataset.lab]; items[b.dataset.lab] = b.dataset.to; paint(); busy = true;
    try {
      await edge('/data/labs', { method: 'PUT', body: JSON.stringify({ value: { items } }) });
      try { // this device follows at once; the others the next time they open The Lair
        const mine = Object.keys(items).filter((n) => items[n] !== 'off'); localStorage.setItem('lair.labs', JSON.stringify(mine));
      } catch { /* private mode */ }
      toast(b.dataset.to === 'all' ? 'On for everyone. It can take a minute to show.' : b.dataset.to === 'me' ? 'On, only for you.' : 'Switched off.', 'ok');
    } catch (err) { items[b.dataset.lab] = was; paint(); toast(err.message); }
    busy = false;
  });
  document.addEventListener('set-pane', (e) => { if (e.detail === 'labs') load(); });
  if ($('pane-labs')?.classList.contains('on')) load();
}
// ---- Android app: where to get it, and inside the app its switches (js/app.js, loaded when the section opens) ----
{
  const box = $('app-box'); let drawn = false;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : fmtDate(ms); };
  const draw = async () => {
    if (drawn) return; drawn = true;
    try {
      const mod = await import('./app.js?v=2');
      await mod.drawPanel(box, { edge, pc, esc, ago, token: () => token || '',
        latest: async () => { const v = await edge('/app/version'); return { versionCode: v.versionCode, versionName: v.versionName, url: EDGE + v.url }; } });
    } catch (e) { drawn = false; box.innerHTML = '<p class="note">Could not load. Check your connection and open this again.</p>'; }
  };
  document.addEventListener('set-pane', (e) => { if (e.detail === 'app') draw(); });
  if ($('pane-app')?.classList.contains('on')) draw();
}
// ---- Notifications: this device, which kinds, every device (js/notify.js, loaded when opened) ----
{
  const box = $('alerts-box'); let drawn = false;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : fmtDate(ms); };
  const draw = async () => {
    if (drawn) return; drawn = true;
    try { await (await import('./notify.js?v=2')).drawPanel(box, { edge, esc, ago, toast }); }
    catch { drawn = false; box.innerHTML = '<p class="note">Could not load. Check your connection and open this again.</p>'; }
  };
  document.addEventListener('set-pane', (e) => { if (e.detail === 'alerts') draw(); });
  if ($('pane-alerts')?.classList.contains('on')) draw();
}
// ---- iPhone: the one key and its Shortcuts (js/phone.js, loaded when opened; /admin#iphone opens it) ----
{
  const det = $('iphone'); let drawn = false;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : fmtDate(ms); };
  const draw = async () => {
    if (drawn) return; drawn = true;
    try {
      const mod = await import('./phone.js?v=22');
      await mod.mount($('iphone-box'), { edge, pc, esc, ago }, { section: new URLSearchParams(location.search).get('open') || '' });
    } catch (e) { drawn = false; $('iphone-box').innerHTML = '<p class="note">Could not load. Check your connection and open this again.</p>'; }
  };
  det.addEventListener('toggle', () => { if (det.open) draw(); });
  const fromLink = () => { if (location.hash === '#iphone') { det.open = true; draw(); } };
  if (det.open) draw();
  window.addEventListener('hashchange', fromLink); fromLink();
}

