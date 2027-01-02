// rooms.js: the glass rooms of The Lair in Horizon (2 Jan 2027), with css/rooms.css. Loaded by looks.js (The Lair) and
// set-looks.js (Settings). Classic never runs it and Home keeps its own look.
//   the menu   one glass pill at the top on a computer, a bar at the bottom on a phone, the same six places everywhere
//   back       the picture a page stands in: a film's own, a cover's colours, or one of the owner's photographs
//   glass      how frosted the glass is, 0 to 100, kept on this device (lair.glass)
const R = document.documentElement;
export const on = R.hasAttribute('data-glass') && R.hasAttribute('data-velvet') && !R.dataset.framed;
const $ = (id) => document.getElementById(id);
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } }; const put = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* full or private */ } };
export const small = matchMedia('(max-width: 759.98px)'); const calm = matchMedia('(prefers-reduced-motion: reduce)');
let D = {};

// ---------- how frosted ----------
export const glass = () => { const n = Number(get('lair.glass') ?? 50); return n >= 0 && n <= 100 ? n : 50; };
export function setGlass(n, keep = true) { R.style.setProperty('--rg-f', (n / 100).toFixed(2)); if (keep) put('lair.glass', n === 50 ? null : String(Math.round(n))); }
if (on && glass() !== 50) setGlass(glass(), false);

// ---------- the menu ----------
const PLACES = [['home', 'Home', '<path d="M3.5 11 12 4l8.5 7M6 9.5V20h4.5v-5.5h3V20H18V9.5"/>'], ['videos', 'Watchables', '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M8 5v14M16 5v14M3.5 12h17M3.5 8.5H8M3.5 15.5H8M16 8.5h4.5M16 15.5h4.5"/>', 'need-movies'],
  ['music', 'Audibles', '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', 'need-music'], ['quran', 'Quran', '<path d="M12 5.5C10 4 7 3.7 3.5 4v9.5c3.5-.3 6.5 0 8.5 1.5 2-1.5 5-1.8 8.5-1.5V4c-3.5-.3-6.5 0-8.5 1.5zM12 5.5V15M7 20.5l10-4M17 20.5l-10-4"/>'], ['books', 'Books', '<path d="M12 6.5C10 5 7 4.6 3.5 5v13c3.5-.4 6.5 0 8.5 1.5 2-1.5 5-1.9 8.5-1.5V5c-3.5-.4-6.5 0-8.5 1.5zM12 6.5v13"/>', 'need-books'],
  ['photos', 'Gallery', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m4 16 5-5 6 6 2-2 3 3"/>', 'need-photos'], ['vault', 'Vault', '<path d="M3.5 7.5a2 2 0 0 1 2-2H9l2 2.5h7.5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'], ['control', 'Control room', '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>', 'need-control']];
let nav = null; let clock = null;
function menu() {
  nav = make(`<nav class="rm-nav rm-g" aria-label="The Lair">${PLACES.map(([v, name, d, need]) => `<a href="/lair#${v}" data-go="${v}"${need ? ` class="${need}"` : ''} title="${name}">${v === 'home' ? '<i class="rm-mk" aria-hidden="true"></i>' : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`}<span>${name}</span></a>`).join('')}</nav>`);
  clock = make('<div class="rm-clock" aria-hidden="true"></div>'); document.body.append(nav, clock);
  const tick = () => { const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); if (clock.textContent !== t) clock.textContent = t; };
  tick(); setInterval(() => { if (!document.hidden) tick(); }, 10_000); document.addEventListener('visibilitychange', tick);
}
function mark() { const v = document.body.dataset.view; for (const a of nav.children) { if (a.dataset.go === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); } }

// ---------- the picture a page stands in ----------
let box = null; const want = {}; let shownKey = '';
function layer(el, kind, at) {
  const old = [...box.querySelectorAll(':scope > :is(img, canvas)')]; el.style.setProperty('--at', at || '50% 30%'); box.prepend(...old, el); box.dataset.kind = kind; void el.offsetWidth; el.classList.add('in');
  for (const o of old) { o.classList.remove('in'); setTimeout(() => o.remove(), calm.matches ? 0 : 650); }
}
// A cover's colours with nothing of the picture left: drawn a few pixels large and stretched in steps, so no filter is needed
export function soft(img) {
  const step = (src, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); return c; };
  let c = step(img, 64, 64); c = step(c, 16, 16); c = step(c, 7, 5); c = step(c, 14, 10); c = step(c, 40, 28); c = step(c, 120, 84); return step(c, 480, 330);
}
function paint() {
  const w = want[document.body.dataset.view || document.body.dataset.roomPage] || null; box.classList.toggle('on', !!w); R.classList.toggle('rm-pic', !!w); R.classList.toggle('rm-film', w?.kind === 'film'); if (!w) return;
  if (w.key === shownKey) { box.dataset.kind = w.kind; return; } shownKey = w.key;
  if (!w.url) { const c = document.createElement('canvas'); c.width = 48; c.height = 32; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 48, 32); g.addColorStop(0, `hsl(${w.hue} 34% 34%)`); g.addColorStop(0.55, `hsl(${(w.hue + 26) % 360} 36% 20%)`); g.addColorStop(1, `hsl(${(w.hue + 52) % 360} 30% 28%)`); x.fillStyle = g; x.fillRect(0, 0, 48, 32); return layer(c, 'blur', '50% 50%'); } // no cover: its own colour
  const img = new Image(); img.alt = ''; img.decoding = 'async'; if (w.small) { const s = new Image(); s.decoding = 'async'; s.onload = () => { if (shownKey === w.key && !img.complete) layer(s, w.kind, w.at); }; s.src = w.small; }
  img.onload = () => { if (shownKey !== w.key) return; if (w.kind !== 'blur') return layer(img, w.kind, w.at); try { layer(soft(img), 'blur', '50% 50%'); } catch { /* a picture that would not draw */ } };
  img.onerror = () => { if (shownKey === w.key) shownKey = ''; }; img.src = w.url;
}
// back('music', { url, kind: 'film' | 'blur' | 'room', at }) ; null takes the page's picture away
export function back(view, w) { if (!on) return; want[view] = w && (w.url || w.hue !== undefined) ? { ...w, key: `${w.kind}|${w.url || w.hue}` } : null; if (document.body.dataset.view === view) paint(); }

// a page opened from another one (an album, a show, a folder) shows its way back beside its name
export function sub(view, on_, name) { if (!on) return; const h = $(`view-${view}`)?.querySelector('.lk-head'); if (!h) return; h.classList.toggle('rm-sub', !!on_); const t = h.querySelector('.page-title'); if (name && t && t.textContent !== name) t.textContent = name; }

// ---------- the start ----------
if (on) {
  box = make('<div class="rm-back" aria-hidden="true"><i class="rm-veil"></i><i class="rm-deep"></i></div>'); document.body.append(box); menu();
  if (document.body.dataset.view !== undefined || $('view-home')) {
    new MutationObserver(() => { mark(); paint(); }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] }); mark();
    nav.addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); if (a.dataset.go === document.body.dataset.view) { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); return; } D.openView?.(a.dataset.go, { bar: true }); });
  } else if (!/\/backup/.test(location.pathname)) document.body.classList.add('rm-set');
}
// every page's buttons stand in one glass pill at the top right: its magnifier, its •••, and the way to Settings
export function init(deps) {
  D = deps; if (!on) return;
  // the pages without a look of their own stand in the same frame: this line, this pill, the menu (css/rooms.css, @O)
  for (const v of ['quran', 'comms', 'mail', 'study', 'clip', 'filmcam', 'webcam', 'live', 'games', 'pc', 'arriving', 'radar', 'search']) {
    const sec = document.getElementById(`view-${v}`); const h = sec?.querySelector('.page-head'); if (!h) continue;
    sec.classList.add('lk'); if (v !== 'quran') sec.classList.add('rm-o'); h.classList.add('lk-head'); if (!h.querySelector('.head-actions')) h.append(make('<div class="head-actions"></div>'));
  }
  for (const h of document.querySelectorAll('.lk > .lk-head')) {
    const acts = h.querySelector('.head-actions'); const more = acts.querySelector('.lk-more, #ml-more'); if (more) acts.append(more); acts.classList.add('rm-acts');
    if (!acts.querySelector('.lk-find') && h.parentNode.id !== 'view-search') { const b = make('<button class="round lk-find rm-find" aria-label="Search" title="Search"><svg class="ic"><use href="#i-search"/></svg></button>'); b.addEventListener('click', () => D.openSearch()); acts.prepend(b); }
    const s = make('<a class="round owner-only rm-gear" href="/admin" aria-label="Settings" title="Settings"><svg class="ic" viewBox="0 0 24 24"><path d="M10.3 3.5h3.4l.5 2.3 1.5.9 2.3-.8 1.7 3-1.8 1.5v1.8l1.8 1.5-1.7 3-2.3-.8-1.5.9-.5 2.3h-3.4l-.5-2.3-1.5-.9-2.3.8-1.7-3 1.8-1.5v-1.8L4.3 8.9l1.7-3 2.3.8 1.5-.9z"/><circle cx="12" cy="11.3" r="2.7"/></svg></a>'); const put = (n) => { if (more) more.before(n); else acts.append(n); };
    const sun = make('<button type="button" class="round lamp-b rm-lamp" data-lamp aria-label="Switch between day and night" title="Day or night"><svg class="ic" viewBox="0 0 24 24"><path class="lp-m" d="M20 13.2A8.2 8.2 0 1 1 10.8 4a6.5 6.5 0 0 0 9.2 9.2z"/><g class="lp-s"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/></g></svg></button>'); sun.setAttribute('aria-pressed', String(R.dataset.light === 'night')); // this device's light, for all of The Lair
    const dl = make('<button type="button" class="round need-save rm-dl" aria-label="Download" title="Download a song or video"><svg class="ic"><use href="#i-down"/></svg></button>'); dl.addEventListener('click', () => D.download()); put(dl); put(sun); put(s);
    const p = acts.querySelector('.lk-panel');
    if (p) { const r = make('<a class="lk-row owner-only rm-set-row" href="/admin"><span>Settings</span></a>'); r.prepend(s.querySelector('svg').cloneNode(true)); p.append(r); }
  }
  mark(); paint(); setTimeout(wallGet, 1200);
}

// ---------- Books: the shelf ----------
// Every book stands with its spine out, in the colours of its own cover; the one being read stands face out. A tap on a
// spine turns that book round, a tap on the cover opens it.
export const table = matchMedia('(min-width: 1000px) and (min-height: 560px)'); // room for an open book on the page
const SP = 'lair.books.spines'; let spines = null; const inkBusy = new Set();
// two colours from a cover: the one it has most of (near greys count less), and one that reads on it
async function inks(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob()); const c = document.createElement('canvas'); c.width = c.height = 20; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, 20, 20); bmp.close?.();
  const d = x.getImageData(0, 0, 20, 20).data; const bins = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = `${d[i] >> 5},${d[i + 1] >> 5},${d[i + 2] >> 5}`; const b = bins.get(k) || [0, 0, 0, 0]; b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; bins.set(k, b); }
  const l = [...bins.values()].map(([r, g, b, n]) => { const p = [r / n, g / n, b / n]; const hi = Math.max(...p); const lo = Math.min(...p); return { p, hi, n: n * (0.35 + (hi ? (hi - lo) / hi : 0)) * (hi < 30 ? 0.5 : 1) }; }).sort((a, b) => b.n - a.n);
  const lum = (p) => (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]); const a = l[0].p; const ink = l.slice(1, 9).find((o) => Math.abs(lum(o.p) - lum(a)) > 128)?.p || (lum(a) > 140 ? [28, 24, 22] : [250, 246, 238]);
  return [a.map(Math.round).join(' '), ink.map(Math.round).join(' ')];
}
const num = (s) => { let h = 7; for (const c of s) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h; };
let shelfNow = null;
export function shelf(box, list, o) {
  if (!list.length) { back('books', null); return; }
  spines ||= (() => { try { return JSON.parse(get(SP) || '{}') || {}; } catch { return {}; } })();
  const was = shelfNow?.face && list.find((b) => b.name === shelfNow.face); const face = was || o.cur || list[0];
  const rest = list.filter((b) => b !== face); const keep = shelfNow && shelfNow.order.length === list.length && list.every((b) => shelfNow.order.includes(b.name)) && shelfNow.sort === o.sort;
  const order = keep ? shelfNow.order.map((n) => list.find((b) => b.name === n)) : [...rest.slice(0, 3), face, ...rest.slice(3)];
  const sig = JSON.stringify([face.name, order.map((b) => [b.name, o.title(b), o.cover(b).replace(/([?&]t)=[^&]*/, '')]), o.mark(face).pct, o.sort]); shelfNow = { box, list, o, face: face.name, order: order.map((b) => b.name), sort: o.sort, sig };
  if (box._sig === sig && box.firstChild) return; box._sig = sig;
  const m = o.mark(face); const t = o.title(face); const pct = Math.round((m.pct || 0) * 100); const e = o.esc; const going = o.epub(face) && m.pct > 0 && m.pct < 0.99;
  const where = [o.by(face), !o.epub(face) ? 'PDF' : m.pct >= 0.99 ? 'Finished' : pct ? [m.wh, `${Math.max(1, pct)}%`].filter(Boolean).join(', ') : 'Not started yet'].filter(Boolean).join('. ');
  const go = going ? 'Read on' : o.epub(face) ? 'Read' : 'Open'; const bk = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.6 3.5 5v13c3.5-.4 6.5 0 8.5 1.5 2-1.5 5-1.9 8.5-1.5V5c-3.5-.4-6.5 0-8.5 1.5zM12 6.5v13"/></svg>';
  const front = (cls) => `<button type="button" class="rb-face ${cls}" data-open aria-label="${go} ${e(t)}" style="--bk-h:${o.hue(face)}">${o.draw(face)}</button>`;
  const spine = (b) => { const n = num(b.name); const name = o.title(b); const w = 54 + n % 7 * 5 + Math.min(26, Math.floor((b.size || 0) / 4e5) * 3); const h = 78 + (n >> 4) % 23; const s = spines[b.name]; const fs = Math.max(11, Math.min(21, w * 0.34, 560 * (h / 100) / Math.max(12, name.length)));
    return `<button type="button" class="rb-sp" data-stand data-name="${e(b.name)}" aria-label="${e(name)}" title="${e(name)}" style="--w:${w};--h:${h};--f:${fs.toFixed(1)};--sb:${s ? s[0] : ''};--si:${s ? s[1] : ''};--bk-h:${o.hue(b)}"${s ? '' : ' data-plain'}><span>${e(name)}</span></button>`; };
  box.innerHTML = `<div class="rb" data-name="${e(face.name)}"><div class="rb-top"><div class="rb-words"><h2 class="rm-big">${e(t)}</h2><p>${e(where)}</p></div><button type="button" class="rm-cta" data-open>${bk}${go}</button></div>${front('rb-alone')}
    <div class="rb-row">${order.map((b) => (b === face ? front('rb-in') : spine(b))).join('')}</div><div class="rb-board rm-g" aria-hidden="true"></div>
    <div class="rb-foot"><button type="button" data-all>${list.length} ${list.length === 1 ? 'book' : 'books'}</button><button type="button" data-sort="${{ recent: 'title', title: 'author', author: 'recent' }[o.sort]}" aria-label="Change the order">${{ recent: 'Last read first', title: 'By title', author: 'By writer' }[o.sort]}</button></div></div>`;
  back('books', { url: o.cover(face), kind: 'blur', hue: o.hue(face) });
  const row = box.querySelector('.rb-row'); const inn = row.querySelector('.rb-in'); if (inn && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, inn.offsetLeft - row.clientWidth * 0.3);
  for (const img of box.querySelectorAll('.rb-face img')) img.loading = 'eager';
  tint(list.filter((b) => !spines[b.name] && o.cover(b) && !inkBusy.has(b.name)), o, box);
}
async function tint(l, o, box) { // read once per cover, three at a time, then kept on this device
  const one = async () => { for (let b = l.shift(); b; b = l.shift()) { inkBusy.add(b.name); try { const k = await inks(o.cover(b)); spines[b.name] = k; for (const s of box.querySelectorAll('.rb-sp')) if (s.dataset.name === b.name) { s.style.setProperty('--sb', k[0]); s.style.setProperty('--si', k[1]); s.removeAttribute('data-plain'); } } catch { /* stays in its own plain colour */ } inkBusy.delete(b.name); } };
  if (!l.length) return; await Promise.all([one(), one(), one()]); put(SP, JSON.stringify(spines));
}
export function standOut(el) { // another book turns round; everything glides to its new place
  const { box, list, o } = shelfNow; const at = new Map([...box.querySelectorAll('.rb-sp')].map((s) => [s.dataset.name, s.getBoundingClientRect().left])); const row = box.querySelector('.rb-row'); const x = row.scrollLeft;
  shelfNow.face = el.dataset.name; shelf(box, list, o); const r2 = box.querySelector('.rb-row'); r2.scrollLeft = x;
  if (calm.matches || !r2.animate) return; for (const s of box.querySelectorAll('.rb-sp')) { const a = at.get(s.dataset.name); const d = a === undefined ? 0 : a - s.getBoundingClientRect().left; if (Math.abs(d) > 1) s.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  for (const f of box.querySelectorAll('.rb-face')) f.animate([{ opacity: 0, transform: 'perspective(1200px) rotateY(-50deg)' }, { opacity: 1, transform: 'perspective(1200px) rotateY(0)' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

// ---------- the owner's photograph behind the Vault and Settings ----------
// Which one is noted in lair.room ({ u } the photo's own address on the PC, { none: 1 } for no picture). The picture itself is
// kept on this device so it is there at once and with the PC off; Lock takes it away with the other kept pictures.
const ROOM = 'lair-room-v1'; let roomUrl = ''; let roomBusy = null;
const roomNote = () => { try { return JSON.parse(get('lair.room') || 'null') || {}; } catch { return {}; } };
const lying = (l) => l.filter((p) => p.kind !== 'video' && p.preview && (p.r || 0) > 1.25 && p.r < 2.2 && !/screenshot|whatsapp/i.test(p.path || p.name || ''));
async function photosOf() {
  const of = async (view, n) => { try { return lying((await D.api(`/api/photos/list?view=${view}&limit=${n}`)).items || []); } catch { return []; } };
  const a = await of('favs', 120); const b = a.length < 8 ? await of('all', 300) : []; const seen = new Set(); return [...a, ...b].filter((p) => !seen.has(p.path) && seen.add(p.path));
}
// The wallpaper of the PC itself (2 Jan 2027): The Lair and the Vault stand in it unless something else is chosen. Owner only.
// lair.wall = which picture is kept here. The first time it arrives it takes the place of what was chosen before.
const wallOn = () => get('lair.wall') && (get('lair.place') || 'pc') === 'pc'; let wallUrl = '';
async function wallGet() {
  if (document.body.classList.contains('person') || !D) return; let w; try { w = await D.api('/api/wallpaper'); } catch { return; } if (!w?.id || w.id === get('lair.wall')) return;
  try { const r = await fetch(D.picUrl(w.pic)); if (!r.ok) return; await (await caches.open(ROOM)).put('/_wall', new Response(await r.blob(), { headers: { 'Content-Type': 'image/webp' } })); } catch { return; }
  if (!get('lair.wall.set')) { put('lair.wall.set', '1'); put('lair.place', null); put('lair.room', null); roomUrl = ''; await caches.open(ROOM).then((c) => c.delete('/_room')).catch(() => {}); }
  put('lair.wall', w.id); wallUrl = ''; dispatchEvent(new Event('lair-place'));
}
async function wallPic() { if (!wallOn()) return ''; if (!wallUrl) { const r = await (await caches.open(ROOM)).match('/_wall'); if (r) wallUrl = URL.createObjectURL(await r.blob()); } return wallUrl; }
addEventListener('lair-place', () => { const v = document.body.dataset.roomPage || (want.vault && 'vault'); if (v && D) room(v); });
async function roomGet() {
  const n = roomNote(); if (n.none || !(n.u || n.own)) { const w = await wallPic().catch(() => ''); if (w || n.none) return w; } if (roomUrl) return roomUrl;
  const c = await caches.open(ROOM).catch(() => null); const r = c && await c.match('/_room').catch(() => null); if (r) return (roomUrl = URL.createObjectURL(await r.blob()));
  let u = n.u; if (!u) { // nothing chosen yet, or the kept picture is gone
    const l = await photosOf(); if (!l.length) return ''; u = l[Math.min(l.length - 1, 3)].preview; put('lair.room', JSON.stringify({ u })); }
  const a = await fetch(D.picUrl(u)); if (!a.ok) { if (a.status === 404) put('lair.room', null); return ''; }
  const b = await a.blob(); c?.put('/_room', new Response(b, { headers: { 'Content-Type': b.type } })).catch(() => {}); return (roomUrl = URL.createObjectURL(b));
}
export async function room(view) { // the page named stands in the photograph
  if (!on) return; try { roomBusy ||= roomGet(); const u = await roomBusy; roomBusy = null; const kind = u && u === wallUrl ? 'wall' : 'room'; const at = kind === 'wall' && innerHeight > innerWidth ? '36% 50%' : '50% 50%'; back(view, u ? { url: u, kind, at } : null); if (view === 'settings') { want['settings'] = u ? { url: u, kind, at, key: `room|${u}` } : null; paint(); } } catch { roomBusy = null; }
}
// The Quran stands in the wallpaper too: clear behind its opening, only its colours behind the pages
export async function quran(kind) {
  if (!on) return; let u = ''; try { u = await roomGet(); } catch { /* its own colour then */ } back('quran', u ? (kind === 'wall' ? { url: u, kind: u === wallUrl ? 'wall' : 'room', at: innerHeight > innerWidth ? '36% 50%' : '50% 78%' } : { url: u, kind: 'blur' }) : { hue: 34, kind: 'blur' });
}
async function roomSet(u) { roomUrl = ''; await caches.open(ROOM).then((c) => c.delete('/_room')).catch(() => {}); put('lair.room', JSON.stringify(u ? { u } : { none: 1 })); await room(document.body.dataset.roomPage || 'vault'); }
// A picture from this device: made no larger than a screen needs and kept here only, never sent anywhere
async function roomOwn(file) {
  const b = await createImageBitmap(file); const k = Math.min(1, 2560 / Math.max(b.width, b.height)); const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
  const jpg = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88)); if (!jpg) throw new Error('no picture'); const s = await caches.open(ROOM); await s.put('/_room', new Response(jpg, { headers: { 'Content-Type': 'image/jpeg' } })); roomUrl = ''; put('lair.room', JSON.stringify({ own: 1 })); await room(document.body.dataset.roomPage || 'vault');
}
// Vault › ••• › Background picture (2 Jan 2027): the wallpaper of The Lair, a picture from this device, or any photo in the
// Gallery. A choice shows behind the sheet at once. The same picture stands behind Settings.
export function chooser() {
  const body = D.openSheet('Background picture', '<div class="rc"><div class="rc-g rc-top"><button type="button" class="rc-b" data-none><canvas></canvas><span>The Lair’s wallpaper</span></button><label class="rc-b rc-own"><i aria-hidden="true">+</i><span>From this device</span><input type="file" accept="image/*"></label></div><div class="segmented rc-seg"><button type="button" class="seg active" data-v="favs">Favourites</button><button type="button" class="seg" data-v="all">All photos</button></div><div class="rc-g rc-list"></div><p class="rc-say" role="status"></p><button type="button" class="btn rc-more" hidden>Show more</button></div>');
  const q = (s) => body.querySelector(s); const list = q('.rc-list'); const say = q('.rc-say'); let view = 'favs'; let next = ''; let turn = 0;
  import('./places.js?v=3').then((m) => m.small(q('[data-none] canvas'), m.now(), R.dataset.light !== 'day')).catch(() => {});
  const marks = () => { const n = roomNote(); for (const b of body.querySelectorAll('button.rc-b')) b.setAttribute('aria-pressed', String(b.hasAttribute('data-none') ? !!n.none || (!n.u && !n.own && !!wallOn()) : b.dataset.u === n.u)); q('.rc-own').classList.toggle('on', !!n.own); };
  const load = async () => {
    const mine = ++turn; say.textContent = 'Loading…'; q('.rc-more').hidden = true; let j; try { j = await D.api(`/api/photos/list?view=${view}&limit=60${next ? `&before=${encodeURIComponent(next)}` : ''}`); } catch { if (mine === turn) say.textContent = 'Your photos show here when the PC is on.'; return; }
    if (mine !== turn || !list.isConnected) return; next = j.next || ''; const l = (j.items || []).filter((p) => p.kind !== 'video' && p.preview);
    for (const p of l) { const b = make('<button type="button" class="rc-b"><img alt="" loading="lazy" decoding="async"></button>'); b.dataset.u = p.preview; b.setAttribute('aria-label', `Photo ${p.name || ''}`); b.firstChild.src = D.picUrl(p.thumb || p.preview); list.append(b); }
    say.textContent = list.childElementCount ? '' : view === 'favs' ? 'No favourites yet. Look under All photos.' : 'No photos here.'; q('.rc-more').hidden = !next; marks();
  };
  q('.rc-more').addEventListener('click', load);
  q('.rc-seg').addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (!v || v === view) return; view = v; next = ''; list.replaceChildren(); for (const b of q('.rc-seg').children) b.classList.toggle('active', b.dataset.v === v); load(); });
  body.querySelector('.rc').addEventListener('click', async (e) => { const b = e.target.closest('button.rc-b'); if (!b) return; for (const x of body.querySelectorAll('[aria-pressed="true"]')) x.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-pressed', 'true'); await roomSet(b.dataset.u || ''); marks(); });
  q('input').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await roomOwn(f); marks(); say.textContent = ''; } catch { D.toast('That picture could not be opened. Try a JPG or PNG.'); } });
  marks(); load();
}

// ---------- the Vault's front page ----------
// How much there is in big letters, what it is made of on one line, the four places as glass folders, and the files used
// last on one strip with Add beside them. The owner's own files stand under it, as they did.
const SEG = { Photos: '#ffcf86', Movies: '#ff8c4a', Music: '#ff5c72', Files: '#fff', Backups: '#b9a7ff', People: '#7fd0c4' }; let vt = null;
export function vault(o) { // { front, usage, places, names, icons, home, open, add, canAdd, person }
  if (!on) return; const sec = $('view-vault'); sub('vault', !o.front); sec.classList.toggle('rv-front', o.front); room('vault');
  if (!vt) { vt = make('<div class="rv"><div class="rv-top"><h2 class="rm-big"></h2><p></p></div><div class="rv-line" aria-hidden="true"></div><div class="rv-places"></div><div class="rv-strip rm-g"><button type="button" class="rm-cta rv-add">Add</button></div></div>'); sec.querySelector('.lk-head').after(vt); vt.querySelector('.rv-strip').prepend($('lk-last')); vt.querySelector('.rv-add').addEventListener('click', () => $('drive-add').click()); }
  vt.hidden = !o.front || (!o.usage && !o.places?.length); if (vt.hidden) return; vt.querySelector('.rv-add').hidden = !o.canAdd; const u = o.usage; const q = (s) => vt.querySelector(s);
  if (u?.quota) { q('h2').textContent = D.fmtBytes(u.used).replace(/\.\d+(?= [GT]B)/, (m) => (/TB/.test(D.fmtBytes(u.used)) ? m : '')); q('p').textContent = `${D.fmtBytes(Math.max(0, u.quota - u.used))} of ${D.fmtBytes(u.quota)} still free${u.counting ? ', counting' : ''}`;
    const parts = !o.person && u.parts ? Object.entries(u.parts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]) : [['Files', u.used]]; const html = parts.map(([n, b]) => `<i style="flex-basis:${((b / u.quota) * 100).toFixed(2)}%;background:${SEG[n] || '#cfcfd6'}" title="${n}: ${D.fmtBytes(b)}"></i>`).join(''); const l = q('.rv-line'); if (l._h !== html) { l._h = html; l.innerHTML = html; } }
  const order = ['Photos', 'Movies', 'Music']; const list = (o.places || []).filter((p) => p.path !== o.home).sort((a, b) => (order.indexOf(a.path) + 9) % 9 - (order.indexOf(b.path) + 9) % 9); const home = (o.places || []).find((p) => p.path === o.home); const mine = { path: o.home, mine: true, used: home?.used ?? u?.parts?.Files }; const main = list.filter((p) => order.includes(p.path)); const all = [...main, mine, ...list.filter((p) => !main.includes(p))]; const sig = JSON.stringify(all.map((p) => [p.path, p.used])); const box = q('.rv-places');
  if (box._s !== sig) { box._s = sig; const old = new Map([...box.children].map((e) => [e.dataset.p, e]));
    box.replaceChildren(...all.map((p) => { const e = old.get(p.path) || make('<button type="button" class="rv-f"><span class="rv-pics"></span><span class="rv-c rm-g"><b></b><small></small></span></button>'); e.dataset.p = p.path; e.querySelector('b').textContent = p.mine ? (o.person ? 'My folder' : 'Files') : o.names[p.path] || p.name; e.querySelector('small').textContent = p.shared ? 'Shared with you' : p.used != null ? D.fmtBytes(p.used) : p.mine ? '' : 'Look only'; if (!old.has(p.path)) e.addEventListener('click', () => { if (p.mine) $('drive-list').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' }); else o.open(p.path); }); return e; })); }
  const bare = [...box.children].filter((e) => !e.querySelector('img')); if (bare.length && (box._for !== sig || Date.now() - box._at > 20_000)) { box._at = Date.now(); box._for = sig; const put = (f) => { for (const e of bare) { const p = e.querySelector('.rv-pics'); const l = f[e.dataset.p]?.pics || []; if (!l.length || p.childElementCount) continue; for (const s of l.slice(0, 3)) { const i = new Image(); i.alt = ''; i.decoding = 'async'; i.onload = () => i.classList.add('ld'); i.onerror = () => i.remove(); i.src = D.picUrl(s); p.append(i); } } }; const was = o.peekLast?.(''); if (was) put(was); o.peeks('').then(put).catch(() => {}); }
}

// Phone backup, a page of its own: the same menu, clock and wallpaper around it (2 Jan 2027)
export function alone() { if (!on) return; document.body.classList.add('rm-one'); document.body.dataset.roomPage = 'settings'; room('settings'); setTimeout(wallGet, 600); }

// ---------- Settings: one sheet of glass, the list at its left, Look first ----------
export function settings(deps) { // called by set-looks.js: { api, picUrl, toast }
  if (!on) return; D = { ...D, ...deps }; document.body.dataset.roomPage = 'settings'; room('settings'); setTimeout(wallGet, 600);
  const pane = $('pane-device'); if (!pane) return; const l = window.lightLook;
  const top = make(`<div class="rs"><div class="rs-two" role="radiogroup" aria-label="Day or night">${[['day', 'Day'], ['night', 'Night']].map(([k, n]) => `<button type="button" role="radio" data-l="${k}" class="rs-l rs-${k}"><span class="rs-mini"><i></i><b></b><em></em><em></em><em></em></span><span>${n}</span></button>`).join('')}</div>
    <div class="rs-r"><span>Picture <small>One of your own photos, behind the Vault and Settings. All of them: Vault, under •••</small></span><span class="rs-pics"><button type="button" data-none aria-label="The Lair’s wallpaper" title="The Lair’s wallpaper"><canvas></canvas></button></span></div>
    <label class="rs-r"><span>Glass <small>From clear to frosted</small></span><input type="range" class="rs-g" min="0" max="100" aria-label="How frosted the glass is"></label>
    <label class="rs-r"><span>Day and night by themselves <small>Follows the sun in Dubai</small></span><input type="checkbox" class="switch rs-sun"></label>
    <label class="rs-r"><span>Calm movement <small>Less motion on this device</small></span><input type="checkbox" class="switch rs-calm"></label></div>`);
  pane.prepend(top); const q = (s) => top.querySelector(s); const say = () => { for (const b of top.querySelectorAll('.rs-l')) b.setAttribute('aria-checked', String(b.dataset.l === R.dataset.light)); }; say(); new MutationObserver(say).observe(R, { attributes: true, attributeFilter: ['data-light'] });
  q('.rs-two').addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (b) l?.pick(b.dataset.l); });
  const g = q('.rs-g'); g.value = glass(); const fill = () => g.style.setProperty('--p', `${g.value}%`); fill(); g.addEventListener('input', () => { setGlass(Number(g.value)); fill(); });
  const sun = q('.rs-sun'); sun.checked = !!l?.sun(); sun.addEventListener('change', () => l?.follow(sun.checked)); const still = q('.rs-calm'); still.checked = get('lair.calm') === '1'; still.addEventListener('change', () => { put('lair.calm', still.checked ? '1' : null); R.toggleAttribute('data-calm', still.checked); D.toast?.('Saved. Other open pages follow when they are opened again.'); });
  const box = q('.rs-pics'); const mark2 = () => { const n = roomNote(); for (const b of box.children) b.setAttribute('aria-pressed', String(b.hasAttribute('data-none') ? !!n.none || (!n.u && !n.own && !!wallOn()) : b.dataset.u === n.u)); };
  box.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; await roomSet(b.dataset.u || ''); mark2(); });
  let got = false; const load = async () => { if (got || !pane.classList.contains('on')) return; got = true; const list = await photosOf(); const n = roomNote(); const first = list.find((p) => p.preview === n.u); const show = [...(first ? [first] : []), ...list.filter((p) => p !== first)].slice(0, 12); for (const p of show) { const b = make('<button type="button"><img alt="" loading="lazy" decoding="async"></button>'); b.dataset.u = p.preview; b.setAttribute('aria-label', `Photo ${p.name || ''}`); b.firstChild.src = D.picUrl(p.thumb || p.preview); box.append(b); } if (!show.length) box.closest('.rs-r').querySelector('small').textContent = 'Your photos show here when the PC is on'; mark2(); };
  document.addEventListener('set-pane', load); load();
  const drawn = () => import('./places.js?v=3').then((m) => { const c = make('<canvas></canvas>'); q('[data-none]').replaceChildren(c); m.small(c, m.now(), R.dataset.light !== 'day'); mark2(); }).catch(() => {}); drawn(); addEventListener('lair-place', drawn);
}
