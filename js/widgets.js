// widgets.js: widgets either side of The Lair's Home on wide screens, and the Dubai weather.
// Dec 2026, "weather is good too".
//
//  - 1360px and wider: a column each side of Home. 1100-1359px: one column on the right. Narrower (phones,
//    iPads): no widgets, Home stays as it is; the weather shows as a small "24°" beside "Dubai" instead.
//  - Edit widgets (under the right column): widgets wiggle; drag one to move it (also to the other side),
//    – takes it away, + Add widget brings one back, Done saves. Kept per device and person in localStorage lair.widgets:<who>.
//  - Nothing here asks anything on a timer: each widget refreshes when Home is opened again and its data is
//    old (weather 30 min, photos and visitors 10 min, clipboard 2 min). PC and Storage follow lair.js's own
//    status check (every 30 s while Home is on screen).
//  - Weather: Open-Meteo (free, no key, nothing about the owner is sent; only Dubai's position).
//  - Persons see only what they may: weather, and Latest photos when they have the Gallery.

let W; // helpers from lair.js
const TWO = matchMedia('(min-width: 1360px)');
const ONE = matchMedia('(min-width: 1100px)');
const KEY = () => `lair.widgets:${W.who}`; // per person on a shared device
const CATALOG = {
  weather: { name: 'Weather', note: 'Dubai, now and the next hours', ok: () => true },
  pc: { name: 'PC', note: 'CPU and memory, live', ok: () => !W.isPerson() },
  storage: { name: 'Storage', note: 'What fills the space, by folder', ok: () => !W.isPerson() },
  coming: { name: 'Coming up', note: 'Your next dates', ok: () => !W.isPerson() },
  photos: { name: 'Latest photos', note: 'The newest in your Gallery', ok: () => W.may('photos') },
  visitors: { name: 'Visitors', note: 'Who opened ibadhasan.com today', ok: () => !W.isPerson() },
  clipboard: { name: 'Clipboard', note: 'The last thing passed between devices', ok: () => !W.isPerson() },
};
const DEFAULT = { left: ['weather', 'photos', 'clipboard'], right: ['coming', 'pc', 'storage', 'visitors'] };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let layout = null; let mode = 'none'; let editing = false; let built = false;
const fresh = {}; // widget -> when its data was last fetched

function readLayout() {
  const v = W.store.get(KEY());
  const ok = (a) => (Array.isArray(a) ? a.filter((k, i) => CATALOG[k] && a.indexOf(k) === i) : null);
  const l = v && ok(v.left), r = v && ok(v.right);
  const base = l && r ? { left: l, right: r.filter((k) => !l.includes(k)) } : { left: [...DEFAULT.left], right: [...DEFAULT.right] };
  const out = { left: base.left.filter((k) => CATALOG[k].ok()), right: base.right.filter((k) => CATALOG[k].ok()) };
  if (!(l && r)) { // the standard set: never leave one side empty (other people see fewer widgets)
    if (!out.right.length && out.left.length > 1) out.right = out.left.splice(Math.ceil(out.left.length / 2));
    if (!out.left.length && out.right.length > 1) out.left = out.right.splice(0, Math.floor(out.right.length / 2));
  }
  return out;
}
const saveLayout = () => W.store.set(KEY(), layout);
const shownIds = () => [...layout.left, ...layout.right];

// ---------- the columns ----------
function place() {
  mode = TWO.matches ? 'two' : ONE.matches ? 'one' : 'none';
  document.body.classList.toggle('w-two', mode === 'two');
  document.body.classList.toggle('w-one', mode === 'one');
  const L = W.$('wcol-left'), R = W.$('wcol-right');
  L.hidden = mode !== 'two'; R.hidden = mode === 'none';
  if (mode === 'none') { if (editing) stopEdit(); paintChip(); return; }
  const cols = mode === 'two' ? [[L, layout.left], [R, layout.right]] : [[R, shownIds()]];
  if (mode === 'one') L.innerHTML = '';
  cols.forEach(([col, ids], c) => {
    col.innerHTML = '';
    ids.forEach((id, i) => col.appendChild(shell(id, c * 3 + i)));
    const tools = document.createElement('div'); tools.className = 'w-tools';
    tools.innerHTML = `<button type="button" class="w-add">+ Add widget</button>`;
    if (col === R) tools.innerHTML += `<button type="button" class="w-edit">${editing ? 'Done' : 'Edit widgets'}</button>${editing ? '<button type="button" class="w-reset">Reset</button>' : ''}`;
    col.appendChild(tools);
    tools.querySelector('.w-add').addEventListener('click', () => addMenu(col === L ? 'left' : 'right'));
    tools.querySelector('.w-edit')?.addEventListener('click', () => (editing ? stopEdit() : startEdit()));
    tools.querySelector('.w-reset')?.addEventListener('click', () => { W.store.del(KEY()); layout = readLayout(); place(); });
  });
  for (const id of shownIds()) paint(id);
  refresh();
  paintChip();
}
function shell(id, i) {
  const el = document.createElement('section');
  el.className = `card widget wg-${id}`; el.dataset.w = id; el.style.setProperty('--i', i);
  el.setAttribute('aria-label', CATALOG[id].name);
  el.innerHTML = `<div class="w-head"><span>${esc(CATALOG[id].name)}</span><button type="button" class="w-remove" aria-label="Take away ${esc(CATALOG[id].name)}">–</button></div><div class="w-body"></div>`;
  el.querySelector('.w-remove').addEventListener('click', () => { for (const side of ['left', 'right']) layout[side] = layout[side].filter((k) => k !== id); saveLayout(); el.remove(); paintChip(); });
  el.addEventListener('pointerdown', (e) => startDrag(e, el));
  return el;
}
const bodyOf = (id) => document.querySelector(`.widget[data-w="${id}"] .w-body`);
// a tile of the wall panel (js/wall.js) borrows a widget: drawn now and whenever it is drawn beside Home, until handed back
const lent = new Map();
export function lend(id, body) { lent.set(id, body); paint(id); refresh(); return () => { if (lent.get(id) === body) lent.delete(id); }; }
export function freshen() { refresh(); }

// ---------- edit mode, iPad style ----------
// Edit widgets and Edit Home (js/home-edit.js) start and end together (event 'lair-edit')
const tellHome = (on) => window.dispatchEvent(new CustomEvent('lair-edit', { detail: { on, from: 'widgets' } }));
function startEdit(tell = true) { if (editing) return; editing = true; document.body.classList.add('w-editing'); place(); if (tell) tellHome(true); }
function stopEdit(tell = true) { if (!editing) return; editing = false; document.body.classList.remove('w-editing'); fromDom(); place(); if (tell) tellHome(false); }
function addMenu(side) {
  const hidden = Object.keys(CATALOG).filter((k) => CATALOG[k].ok() && !shownIds().includes(k));
  if (!hidden.length) return W.showToast('Every widget is already on Home.');
  W.actionSheet('Add a widget', hidden.map((k) => ({ label: `${CATALOG[k].name} · ${CATALOG[k].note}`, icon: 'plus', run: () => { layout[mode === 'two' ? side : 'right'].push(k); saveLayout(); place(); } })));
}
function fromDom() { // the order on screen becomes the saved order
  if (mode === 'none') return;
  const ids = (col) => [...W.$(col).querySelectorAll('.widget')].map((w) => w.dataset.w);
  if (mode === 'two') layout = { left: ids('wcol-left'), right: ids('wcol-right') };
  else { const all = ids('wcol-right'); const half = Math.ceil(all.length / 2); layout = { left: all.slice(0, half), right: all.slice(half) }; }
  saveLayout();
}
function startDrag(e, el) {
  if (!editing || e.button > 0 || e.target.closest('button, a')) return;
  e.preventDefault();
  const r = el.getBoundingClientRect(); const dx = e.clientX - r.left; const dy = e.clientY - r.top;
  const ghost = el.cloneNode(true); ghost.classList.add('w-ghost'); ghost.style.width = `${r.width}px`; ghost.style.height = `${r.height}px`;
  document.body.appendChild(ghost);
  el.classList.add('w-hole');
  const cols = [W.$('wcol-left'), W.$('wcol-right')].filter((c) => !c.hidden);
  const move = (ev) => {
    ghost.style.transform = `translate(${ev.clientX - dx}px, ${ev.clientY - dy}px) rotate(1.5deg)`;
    const col = cols.find((c) => { const b = c.getBoundingClientRect(); return ev.clientX >= b.left - 60 && ev.clientX <= b.right + 60; });
    if (!col) return;
    const before = [...col.querySelectorAll('.widget:not(.w-hole)')].find((o) => { const b = o.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
    const target = before || col.querySelector('.w-tools');
    if (el.nextSibling !== target) col.insertBefore(el, target);
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    ghost.remove(); el.classList.remove('w-hole'); fromDom();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  move(e);
}

// ---------- refreshing ----------
const STALE = { weather: 30 * 60e3, photos: 10 * 60e3, visitors: 10 * 60e3, clipboard: 2 * 60e3, coming: 10 * 60e3 };
function refresh(force = false) {
  const want = new Set(mode === 'none' ? [] : shownIds());
  for (const id of lent.keys()) want.add(id);
  want.add('weather'); // the little "24°" beside Dubai uses it too
  for (const id of want) {
    if (!STALE[id] || (!force && Date.now() - (fresh[id] || 0) < STALE[id])) continue;
    fresh[id] = Date.now();
    LOAD[id]().then(() => paint(id)).catch(() => { fresh[id] = 0; });
  }
}
function paint(id) {
  if (id === 'weather') paintChip();
  for (const body of [bodyOf(id), lent.get(id)]) if (body) { try { PAINT[id](body); } catch { body.innerHTML = '<p class="w-soft">Could not show this.</p>'; } }
}

// ---------- weather (Open-Meteo, Dubai) ----------
const WX_URL = 'https://api.open-meteo.com/v1/forecast?latitude=25.2048&longitude=55.2708&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=2&timezone=Asia%2FDubai';
let wx = null;
const WX_TEXT = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Foggy', 48: 'Foggy', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Drizzle', 56: 'Drizzle', 57: 'Drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Rain', 67: 'Rain', 71: 'Snow', 73: 'Snow', 75: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm' };
function wxKind(code, day) {
  if (code <= 1) return day ? 'sun' : 'moon';
  if (code === 2) return day ? 'partly' : 'partlyn';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'storm';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  return 'cloud';
}
const CLOUD = '<path class="wx-cloud" d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11.1 3.5 3.5 0 0 0 7 18z"/>';
const SUN = (r = 4, cx = 12, cy = 12) => `<g class="wx-sun"><circle cx="${cx}" cy="${cy}" r="${r}"/><g class="wx-rays">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path transform="rotate(${a} ${cx} ${cy})" d="M${cx} ${cy - r - 2.2}v-2"/>`).join('')}</g></g>`;
const MOON = '<path class="wx-moon" d="M18 14.5A7 7 0 0 1 9.5 6a7 7 0 1 0 8.5 8.5z"/>';
const WX_SVG = {
  sun: SUN(4.2),
  moon: MOON,
  cloud: CLOUD,
  partly: `<g transform="translate(-3 -4) scale(.8)">${SUN(4)}</g>${CLOUD}`,
  partlyn: `<g transform="translate(-3 -5) scale(.75)">${MOON}</g>${CLOUD}`,
  rain: `<g transform="translate(0 -3)">${CLOUD}</g><g class="wx-drops"><path d="M9 19l-1 2.5"/><path d="M13 19l-1 2.5"/><path d="M17 19l-1 2.5"/></g>`,
  storm: `<g transform="translate(0 -3)">${CLOUD}</g><path class="wx-bolt" d="M12.5 14l-2 4h3l-2 4"/>`,
  fog: '<g class="wx-fog"><path d="M4 9h16"/><path d="M6 13h14"/><path d="M4 17h12"/></g>',
  snow: `<g transform="translate(0 -3)">${CLOUD}</g><g class="wx-drops"><path d="M9 20.5h.01"/><path d="M13 21h.01"/><path d="M17 20.5h.01"/></g>`,
};
const wxIcon = (code, day, cls = '') => `<svg class="wx-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${WX_SVG[wxKind(code, day)]}</svg>`;
async function loadWeather() {
  const r = await fetch(WX_URL);
  if (!r.ok) throw new Error('weather');
  const d = await r.json();
  if (!d.current) throw new Error('weather');
  wx = { at: Date.now(), d }; W.store.set('lair.weather', wx);
}
const deg = (n) => `${Math.round(n)}°`;
function weatherHtml(full = false) {
  if (!wx) return '<p class="w-soft">Getting the weather…</p>';
  const { current: c, hourly: h, daily: dd } = wx.d;
  const now = String(c.time).slice(0, 13);
  const start = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === now));
  const hours = h.time.slice(start + 1, start + (full ? 9 : 6)).map((t, i) => {
    const k = start + 1 + i;
    return `<span class="wx-h"><small>${t.slice(11, 13)}</small>${wxIcon(h.weather_code[k], h.is_day[k], 'wx-hr')}<b>${deg(h.temperature_2m[k])}</b></span>`;
  }).join('');
  const hm = (iso) => String(iso).slice(11, 16);
  return `<div class="wx-now">${wxIcon(c.weather_code, c.is_day, 'wx-big')}<div><div class="wx-temp">${deg(c.temperature_2m)}</div><div class="wx-text">${esc(WX_TEXT[c.weather_code] || 'Weather')} · feels ${deg(c.apparent_temperature)}</div></div></div>
    <div class="wx-meta">H ${deg(dd.temperature_2m_max[0])} · L ${deg(dd.temperature_2m_min[0])} · Humidity ${Math.round(c.relative_humidity_2m)}% · Wind ${Math.round(c.wind_speed_10m)} km/h</div>
    <div class="wx-hours">${hours}</div>
    <div class="wx-meta">Sunrise ${hm(dd.sunrise[0])} · Sunset ${hm(dd.sunset[0])}${full ? ` · Tomorrow ${deg(dd.temperature_2m_max[1])} / ${deg(dd.temperature_2m_min[1])}, ${esc((WX_TEXT[dd.weather_code[1]] || '').toLowerCase())}` : ''}</div>
    <p class="w-soft wx-src">Dubai · Open-Meteo · ${new Date(wx.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' })}</p>`;
}
function paintChip() { // "24°" beside Dubai, when the Weather widget is not on screen
  const chip = W.$('wx-chip'); if (!chip) return;
  const onScreen = mode !== 'none' && shownIds().includes('weather');
  chip.hidden = !wx || onScreen;
  if (!wx || onScreen) return;
  const c = wx.d.current;
  chip.innerHTML = `${wxIcon(c.weather_code, c.is_day, 'wx-sm')}${deg(c.temperature_2m)}`;
  chip.setAttribute('aria-label', `Dubai weather: ${deg(c.temperature_2m)}, ${WX_TEXT[c.weather_code] || ''}. Show more`);
}

// ---------- the other widgets ----------
const spark = (vals, max = 100) => {
  if (vals.length < 2) return '';
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * 100).toFixed(1)},${(28 - (Math.min(max, v) / max) * 26).toFixed(1)}`).join(' ');
  return `<svg class="w-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
};
let photos = null; let visits = null; let clips = null; let desk = null;
const LOAD = {
  weather: loadWeather,
  photos: async () => { photos = ((await W.api('/api/photos/list?limit=24')).items || []).filter((p) => p.thumb && p.kind !== 'video').slice(0, 6); },
  visitors: async () => { visits = (await W.edge('/radar')).visits || []; },
  clipboard: async () => { const d = await W.edge('/data/clipboard'); clips = Array.isArray(d.value?.items) ? d.value.items.filter((c) => c && typeof c.text === 'string') : []; },
  coming: async () => { desk = await W.loadDesk(); },
};
const PAINT = {
  weather: (b) => { b.innerHTML = weatherHtml(); },
  pc: (b) => {
    const r = W.status(); const st = r?.status; const h = W.pcHist();
    if (!r) { b.innerHTML = '<p class="w-soft">Checking…</p>'; return; }
    if (!r.paired) { b.innerHTML = '<p class="w-soft">Not connected.</p>'; return; }
    const remote = '<div class="w-row"><button type="button" class="pill-btn w-remote">Remote Desktop</button></div>';
    const bind = () => b.querySelector('.w-remote').addEventListener('click', () => W.openRemote());
    if (!r.online) { b.innerHTML = `<div class="w-big">Asleep</div><p class="w-soft">Seen ${esc(st ? W.ago(st.lastSeen) : 'a while ago')}</p>${remote}`; bind(); return; }
    const up = st?.uptime > 86400 ? `${Math.floor(st.uptime / 86400)} day${st.uptime < 172800 ? '' : 's'}` : st?.uptime > 3600 ? `${Math.floor(st.uptime / 3600)} hours` : `${Math.floor((st?.uptime || 0) / 60)} min`;
    b.innerHTML = `<div class="w-pair"><div><small>CPU</small><div class="w-big">${esc(st?.cpu ?? '--')}%</div>${spark(h.map((x) => x.cpu))}</div><div><small>Memory</small><div class="w-big">${esc(st?.ram ?? '--')}%</div>${spark(h.map((x) => x.ram))}</div></div><p class="w-soft">On for ${esc(up)}${h.length < 3 ? ' · the lines fill in while Home is open' : ''}</p>${remote}`;
    bind();
  },
  storage: (b) => {
    const u = W.usage();
    if (!u) { b.innerHTML = '<p class="w-soft">Waiting for your PC.</p>'; return; }
    const C = 2 * Math.PI * 40; let off = 0;
    const parts = u.parts ? Object.entries(u.parts).filter(([, n]) => n > 0).sort((a, z) => z[1] - a[1]) : [];
    const segs = parts.map(([name, n]) => { const len = Math.min(C - off, (n / u.quota) * C); const s = len > 0.4 ? `<circle class="ring-seg rs-${name.toLowerCase()}" cx="50" cy="50" r="40" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>` : ''; off += len; return s; }).join('');
    const pct = Math.min(100, (u.used / u.quota) * 100);
    b.innerHTML = `<div class="w-store"><span class="w-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="40"/>${segs || `<circle class="ring-seg" cx="50" cy="50" r="40" stroke-dasharray="${((pct / 100) * C).toFixed(2)} ${C.toFixed(2)}"/>`}</svg><b>${Math.round(pct)}%</b></span>
      <ul class="w-legend">${parts.map(([name, n]) => `<li><i class="rs-dot rs-${name.toLowerCase()}"></i>${esc(W.RING_NAMES[name] || name)}<span>${esc(W.fmtBytes(n))}</span></li>`).join('')}</ul></div>
      <p class="w-soft">${esc(W.fmtBytes(u.used))} of ${esc(W.fmtBytes(u.quota))} · ${esc(W.fmtBytes(Math.max(0, u.quota - u.used)))} free</p>`;
  },
  coming: (b) => {
    if (!desk) { b.innerHTML = '<p class="w-soft">Loading…</p>'; return; }
    const list = desk.comingUp(60, 5);
    b.innerHTML = list.length ? `<ul class="w-list">${list.map((o) => `<li><button type="button" data-day="${esc(o.day)}"><span class="w-when">${esc(o.when)}</span><span class="w-what">${esc(o.title)}</span></button></li>`).join('')}</ul>` : '<p class="w-soft">Nothing in the next two months.</p>';
    b.querySelectorAll('[data-day]').forEach((x) => x.addEventListener('click', () => W.openView('calendar')));
  },
  photos: (b) => {
    if (!photos) { b.innerHTML = '<p class="w-soft">Loading…</p>'; return; }
    if (!photos.length) { b.innerHTML = '<p class="w-soft">No photos yet.</p>'; return; }
    b.innerHTML = `<div class="w-photos">${photos.map((p, i) => `<button type="button" data-i="${i}" aria-label="${esc(p.name)}"><img src="${esc(W.TUNNEL_URL + p.thumb)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>`;
    b.querySelectorAll('[data-i]').forEach((x) => x.addEventListener('click', () => W.openPhoto(photos, Number(x.dataset.i))));
    b.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.remove()));
  },
  visitors: (b) => {
    if (!visits) { b.innerHTML = '<p class="w-soft">Loading…</p>'; return; }
    const today = W.dayKey(Date.now());
    const days = [...Array(7)].map((_, i) => W.dayKey(Date.now() - (6 - i) * 864e5));
    const count = days.map((d) => visits.filter((v) => W.dayKey(v.at) === d).length);
    const max = Math.max(1, ...count);
    const cities = [...new Set(visits.filter((v) => W.dayKey(v.at) === today).map((v) => v.city).filter(Boolean))];
    b.innerHTML = `<button type="button" class="w-tap"><div class="w-big">${count[6]}</div><p class="w-soft">${count[6] === 1 ? 'visitor' : 'visitors'} today${cities.length ? ` · ${esc(cities.slice(0, 3).join(', '))}` : ''}</p>
      <div class="w-bars">${count.map((n, i) => `<i style="--h:${Math.max(4, (n / max) * 100)}%" title="${esc(days[i])}: ${n}"></i>`).join('')}</div></button>`;
    b.querySelector('.w-tap').addEventListener('click', () => W.openView('radar'));
  },
  clipboard: (b) => {
    if (!clips) { b.innerHTML = '<p class="w-soft">Loading…</p>'; return; }
    const c = clips[0];
    if (!c) { b.innerHTML = '<p class="w-soft">Nothing yet. Add text on your phone, copy it here.</p>'; return; }
    b.innerHTML = `<p class="w-clip">${esc(c.text.slice(0, 220))}${c.text.length > 220 ? '…' : ''}</p><div class="w-row"><button type="button" class="pill-btn w-copy">Copy</button><button type="button" class="pill-btn w-more">All</button></div>`;
    b.querySelector('.w-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(c.text); W.showToast('Copied', 'success'); } catch { W.showToast('Could not copy.', 'error'); } });
    b.querySelector('.w-more').addEventListener('click', () => W.$('tile-clip').click());
  },
};

// ---------- start ----------
export function init(helpers) {
  W = helpers;
  wx = W.store.get('lair.weather');
  if (!wx?.d?.current) wx = null;
  layout = readLayout();
  W.$('wx-chip').addEventListener('click', () => { W.openSheet('Dubai weather', `<div class="wx-sheet">${weatherHtml(true)}</div>`); });
  window.addEventListener('lair-pc', () => paint('pc'));
  window.addEventListener('lair-usage', () => paint('storage'));
  window.addEventListener('lair-desk', () => paint('coming'));
  TWO.addEventListener('change', place); ONE.addEventListener('change', place);
  window.addEventListener('lair-edit', (e) => { if (e.detail?.from === 'widgets' || mode === 'none') return; if (e.detail?.on) startEdit(false); else stopEdit(false); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && W.current() === 'home') refresh(); });
  built = true;
  place();
}
// lair.js calls this each time Home is opened
export function shown() { if (built) refresh(); }
// StandBy (js/standby.js, 16 Dec 2026) shows the same weather: a fresh look only when the kept one is over 30 minutes old
export async function weatherNow() {
  if (!wx || Date.now() - wx.at > 30 * 60e3) { try { await loadWeather(); paintChip(); } catch { /* keep the old one */ } }
  return wx;
}
export { wxIcon, WX_TEXT };
