// home-free.js: the owner's Home in Horizon (2 Jan 2027). Everything on it stands free: the time, the date, the song and
// every icon can be moved, resized, added and taken away. The time can stand behind the city of the PC's wallpaper.
//   layout  lair.hf:<who> = { wide: [...], tall: [...] }, each thing { k, x, y, s, front? }: its middle as a share of the
//           screen and its size. A computer and a phone have one each, kept on this device. Nothing kept = the standard one.
//   depth   the sky is found once per wallpaper (cut below) and the rest of the picture is laid over the time.
// Classic, the people the owner let in, and "The earlier Home" (lair.hf.off) keep the Home from before.
import * as RM from './rooms.js?v=8';
const $ = (id) => document.getElementById(id); const B = document.body; const root = document.documentElement;
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const ic = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n)); const buzz = (k) => window.lairHaptic?.(k);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const APPS = { photos: ['Gallery', 'photos'], music: ['Audibles', 'music'], quran: ['Quran', 'quran'], books: ['Books', 'book'], comms: ['Chat', 'chat', 'cm-badge'], mail: ['Mail', 'mail', 'ml-badge'], videos: ['Watchables', 'film'], vault: ['Vault', 'folder'], control: ['Control room', 'pc'],
  study: ['Study', 'cap'], clip: ['Send', 'send'], camera: ['Camera', 'camera'], games: ['Games', 'pad'], pc: ['My Computer', 'drive'], arriving: ['Arriving', 'cloudup'], radar: ['Visitors', 'radar'], search: ['Search', 'search'], settings: ['Settings', 'settings'], keep: ['Keep', 'plus'] };
const PARTS = { clock: 'Time', date: 'Date and weather', song: 'Song' };
const BASE = { clock: [268, 86], date: [18, 17], song: [84, 72], app: [76, 58] };      // how large at size 1: computer, phone
const SIZE = { clock: [.3, 2.4], date: [.7, 3], song: [.6, 1.8], app: [.6, 3] };
const STD = {
  wide: [{ k: 'clock', x: .723, y: null, s: 1 }, { k: 'date', x: .092, y: null, s: 1 }, ...['photos', 'music', 'books', 'comms', 'mail'].map((k, i) => ({ k, x: .077 + i * .0765, y: .892, s: 1 })), { k: 'song', x: .847, y: .88, s: 1 }],
  tall: [{ k: 'clock', x: .6, y: null, s: 1 }, { k: 'date', x: .27, y: .116, s: 1 }, ...['photos', 'music', 'books', 'mail'].map((k, i) => ({ k, x: .13 + i * .2467, y: .727, s: 1 })), { k: 'song', x: .5, y: .842, s: 1 }],
};
// The phone has the bar under its thumb all the time, so its icons are only what the bar has not (2 Jan 2027). y null for
// these: the song stands just over the bar, the icons just over the song, whatever the height of the screen.
const INBAR = ['videos', 'music', 'books', 'vault', 'control']; const REST = ['photos', 'comms', 'mail', 'study'];
STD.phone = [...STD.tall.slice(0, 2), ...REST.map((k, i) => ({ k, x: .13 + i * .2467, y: null, s: 1 })), { k: 'song', x: .5, y: null, s: 1 }];
const std = () => STD[tall ? (W < 760 ? 'phone' : 'tall') : 'wide'];
function noDoubles() { // once: an arrangement made before that day gets the same, every other thing stays where the owner put it
  const a = all(); if (!tall || W >= 760 || a.nodub) return; a.nodub = 1; const l = a.tall; if (l) {
    const free = REST.filter((k) => !l.some((o) => o.k === k)); a.tall = l.map((o) => (INBAR.includes(o.k) ? (free.length ? { ...o, k: free.shift() } : null) : o)).filter(Boolean)
      .map((o) => ((o.k === 'song' && Math.abs(o.y - .842) < .004) || (APPS[o.k] && Math.abs(o.y - .727) < .004) ? { ...o, y: null } : o)); }
  D.store.set(KEY, a);
}
let D; let stage, sky, front, bar, tools, guide; let list = []; let W = 0, H = 0, tall = false; let on = false, editing = false, picked = null; const undo = []; let horizon = 0;
const kind = (k) => (APPS[k] ? 'app' : k); const el = new Map();
const KEY = 'hf'; const all = () => D.store.get(KEY) || {};
const copy = (l) => l.map((o) => ({ ...o }));
const shape = () => (tall ? 'tall' : 'wide');

// ---------- what is on it ----------
const day = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const time = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function build(k) {
  let e; const t = kind(k);
  if (t === 'clock') e = make(`<button type="button" class="hf-i hf-clock" aria-label="The time. Opens StandBy, a bedside clock"><span></span></button>`);
  else if (t === 'date') e = make('<button type="button" class="hf-i hf-date" aria-label="Date and weather"><b></b><span></span></button>');
  else if (t === 'song') e = make(`<div class="hf-i hf-song rm-g" role="group" aria-label="Song"><button type="button" class="hf-art" aria-label="Open Audibles">${ic('music')}</button><button type="button" class="hf-words"><b></b><span></span></button><button type="button" class="hf-play"></button><button type="button" class="hf-x" aria-label="Close the player" title="Close"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button></div>`);
  else { const [name, icon] = APPS[k]; e = make(`<button type="button" class="hf-i hf-app"><span class="hf-disc rm-g">${ic(icon)}<i class="hf-n" hidden></i></span><span class="hf-name">${name}</span></button>`); }
  e.dataset.k = k; e.append(make('<i class="hf-grip" aria-hidden="true"></i>')); return e;
}
// The song stands on Home only while one is on or paused, and its cross puts it away (2 Jan 2027). While Home is being
// arranged it is always there, so it can be put in its place.
const playing = () => !$('mc-next').hidden;
function words() { // the time, the date, the song and the little numbers, from where The Lair already keeps them
  const now = time(); for (const s of [el.get('clock')?.querySelector('span'), sky.firstChild]) if (s && s.textContent !== now) s.textContent = now;
  const d = el.get('date'); if (d) { const t = $('wx-chip')?.hidden === false ? $('wx-chip').textContent.match(/-?\d+\s*°/)?.[0] : ''; d.children[0].textContent = day(); d.children[1].textContent = t ? `Dubai, ${t}` : 'Dubai'; }
  const s = el.get('song'); if (s) {
    const away = !playing() && !editing;
    if (s.hidden !== away) { s.hidden = away; if (!s._lay) { s._lay = 1; queueMicrotask(() => { s._lay = 0; lay(); }); } }
    const w = s.querySelector('.hf-words'); w.children[0].textContent = $('mc-title').textContent; w.children[1].textContent = $('mc-sub').textContent;
    const src = $('mc-art').querySelector('img')?.src || ''; const art = s.querySelector('.hf-art'); if (art.dataset.src !== src) { art.dataset.src = src; art.innerHTML = src ? '<img alt="">' : ic('music'); if (src) art.firstChild.src = src; }
    const plays = $('mc-play').getAttribute('aria-label') === 'Pause'; const p = s.querySelector('.hf-play'); if (p.dataset.on !== String(plays)) { p.dataset.on = plays; p.setAttribute('aria-label', plays ? 'Pause' : 'Play'); p.innerHTML = plays ? '<svg class="ic" viewBox="0 0 24 24"><path d="M8 5.5v13M16 5.5v13" stroke-width="3.4"/></svg>' : '<svg class="ic fill" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'; }
  }
  for (const [k, [, , b]] of Object.entries(APPS)) { const n = b && el.get(k)?.querySelector('.hf-n'); const f = b && $(b); if (!n || !f) continue; n.hidden = f.hidden || !f.textContent.trim(); n.textContent = f.textContent; }
}
function open(k, e) {
  if (k === 'clock') return $('clock-dxb').click();
  if (k === 'date') return $('wx-chip')?.hidden === false ? $('wx-chip').click() : undefined;
  if (k === 'song' && e.target.closest('.hf-x')) return D.closeSong();
  if (k === 'song') return e.target.closest('.hf-play') ? $('mc-play').click() : D.openView('music');
  if (k === 'camera') return document.querySelector('#view-home .app[data-group="camera"]') && D.group('camera', el.get(k));
  if (k === 'settings') { location.href = '/admin'; return; }
  if (k === 'keep') { B.classList.toggle('hf-keep'); if (B.classList.contains('hf-keep')) $('kp-add').click(); return; }
  D.openView(k);
}

// ---------- where everything stands ----------
const unit = () => (tall ? clamp(Math.min(W / 390, H / 800), .8, 1.7) : clamp(Math.min(W / 1440, H / 860), .5, 1.9));
// the picture covers the screen: where a height of it lies on the screen (the same numbers as .gl-wall in rooms.css)
const tallPic = () => Math.max(H + 48, (W + 48) * ratio); const wallY = (f) => { const h = tallPic(); return f * h - (h - H) * .5; }; let ratio = .75;
function size(o) { const e = el.get(o.k); const t = kind(o.k); const f = BASE[t][tall ? 1 : 0] * unit() * o.s; e.style.fontSize = `${f.toFixed(2)}px`; if (t === 'song') e.style.width = W < 760 ? `${((W - 28) * o.s).toFixed(1)}px` : ''; return f; } // on a phone the song is as wide as the bar
function put(o) {
  const e = el.get(o.k); size(o); let w = e.offsetWidth, h = e.offsetHeight; const most = W - 20;
  if (w > most) { o.s = Math.max(.1, o.s * most / w); size(o); w = e.offsetWidth; h = e.offsetHeight; }
  let y = o.y; if (y === null && (o.k === 'song' || APPS[o.k])) y = overBar(o, h); if (y === null) y = o.k === 'date' ? (W < 1140 ? 100 + h / 2 : 54) / H : horizon ? (wallY(horizon) - .09 * tallPic()) / H : .46;
  const px = clamp(o.x * W, w / 2 + 10, Math.max(w / 2 + 10, W - w / 2 - 10)); const py = clamp(y * H, h / 2 + 8, Math.max(h / 2 + 8, H - h / 2 - 8));
  e.style.left = `${px.toFixed(1)}px`; e.style.top = `${py.toFixed(1)}px`; o._ = { x: px, y: py, w, h };
  if (o.k === 'clock') { const back = !o.front && B.classList.contains('hf-cut'); e.classList.toggle('back', back); sky.hidden = !back; const s = sky.firstChild.style; s.left = e.style.left; s.top = e.style.top; s.fontSize = e.style.fontSize; }
}
let barUp = 102; // how far the bar's upper edge is from the bottom; kept, as the bar is away while Home is edited
function overBar(o, h) { // the middle of the song, or of an icon over it, as a share of the screen
  const n = document.querySelector('.rm-nav'); if (n?.offsetHeight) barUp = innerHeight - n.offsetTop; const song = el.get('song'); const s = o.k !== 'song' && song && !song.hidden && song;
  return (H - barUp - 14 - (s ? s.offsetHeight + 16 : 0) - h / 2) / H;
}
function lay() { // draws the list: new things come in, old ones go
  if (!on) return; const r = stage.getBoundingClientRect(); W = stage.offsetWidth || r.width; H = stage.offsetHeight || r.height; if (!W || !H) return;
  const t = W < 760 || H > W; if (t !== tall || !list.length) { tall = t; noDoubles(); list = copy(all()[shape()] || std()).filter((o) => APPS[o.k] || PARTS[o.k]); undo.length = 0; stage.classList.toggle('tall', tall); pick(null); }
  for (const [k, e] of el) if (!list.some((o) => o.k === k)) { e.remove(); el.delete(k); }
  for (const o of list) { if (!el.has(o.k)) { const e = build(o.k); el.set(o.k, e); } stage.append(el.get(o.k)); }
  B.classList.toggle('hf-song-on', el.has('song')); if (!el.has('clock')) sky.hidden = true; words(); for (const o of [...list].sort((a, b) => (b.k === 'song') - (a.k === 'song'))) put(o); if (picked) pick(picked);
}
function keep() { const a = all(); a[shape()] = list.map(({ k, x, y, s, front: f }) => ({ k, x: +x.toFixed(4), y: y === null ? null : +y.toFixed(4), s: +s.toFixed(3), ...(f ? { front: 1 } : {}) })); D.store.set(KEY, a); }
const mark = () => { undo.push(list.map(({ _, ...o }) => ({ ...o }))); if (undo.length > 40) undo.shift(); for (const o of list) if (o.y === null && o._ && (o.k === 'song' || APPS[o.k])) o.y = o._.y / H; say(); }; // from the first change on, nothing moves by itself any more
const say = () => { if (bar) bar.querySelector('[data-undo]').disabled = !undo.length; };
const of = (k) => list.find((o) => o.k === k);

// ---------- moving and resizing ----------
function pick(k) {
  picked = k && of(k) ? k : null; for (const [n, e] of el) e.classList.toggle('on', editing && n === picked); if (!tools) return;
  tools.hidden = !picked; if (!picked) return; const o = of(picked); tools.querySelector('b').textContent = APPS[picked]?.[0] || PARTS[picked];
  const f = tools.querySelector('[data-front]'); f.hidden = picked !== 'clock' || !B.classList.contains('hf-cut'); f.textContent = o.front ? 'Put behind the city' : 'Bring to the front';
}
function resize(o, s) { const t = SIZE[kind(o.k)]; if (o.y === null) o.y = o._.y / H; o.s = clamp(s, ...t); put(o); }
// it catches on the middle of the screen and on the other things' middles, so rows come out straight
function snap(o, x, y) {
  const near = (v, l) => { let b = null; for (const c of l) if (Math.abs(c - v) < 7 && (b === null || Math.abs(c - v) < Math.abs(b - v))) b = c; return b; };
  const rest = list.filter((p) => p !== o && p._); const sx = near(x, [W / 2, ...rest.map((p) => p._.x)]); const sy = near(y, [H / 2, ...rest.map((p) => p._.y)]);
  const g = `${sx ?? ''}|${sy ?? ''}`; if (g !== guide.dataset.at) { if (g !== '|') buzz('pick'); guide.dataset.at = g; }
  const [v, h] = guide.children; v.hidden = sx === null; h.hidden = sy === null; if (sx !== null) v.style.left = `${sx}px`; if (sy !== null) h.style.top = `${sy}px`; return [sx ?? x, sy ?? y];
}
const ptr = new Map(); let act = null; let hold = 0; let eat = 0;
function down(e) {
  if (e.button > 0) return; const i = e.target.closest('.hf-i'); ptr.set(e.pointerId, e); const r = stage.getBoundingClientRect(); const at = { x: e.clientX - r.left, y: e.clientY - r.top };
  if (!editing) { if (!i) return; clearTimeout(hold); hold = setTimeout(() => { hold = 0; if (!ptr.has(e.pointerId)) return; edit(true); eat = Date.now(); grab(i, at, false, e.pointerId); }, 480); act = { wait: at, id: e.pointerId }; return; }
  e.preventDefault();
  if (ptr.size === 2 && picked) { const o = of(picked); const [a, b] = [...ptr.values()]; if (!act?.moved && !act?.size) mark(); act = { o, pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, s0: o.s, moved: true }; return; } // two fingers: larger or smaller
  if (!i) { pick(null); return; } grab(i, at, !!e.target.closest('.hf-grip'), e.pointerId);
}
function grab(i, at, sz, id) { const o = of(i.dataset.k); pick(o.k); act = { o, id, size: sz, sx: at.x, sy: at.y, x0: o._.x, y0: o._.y, s0: o.s, d0: Math.max(12, Math.hypot(at.x - o._.x, at.y - o._.y)), moved: false }; try { stage.setPointerCapture(id); } catch { /* it ended already */ } i.classList.add('held'); }
function move(e) {
  if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, e); if (!act) return; const r = stage.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
  if (act.wait) { if (Math.hypot(x - act.wait.x, y - act.wait.y) > 9) { clearTimeout(hold); act = null; } return; }
  const { o } = act; if (act.pinch) { if (ptr.size < 2) return; const [a, b] = [...ptr.values()]; resize(o, act.s0 * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / act.pinch); return; }
  if (e.pointerId !== act.id) return; if (!act.moved) { if (Math.hypot(x - act.sx, y - act.sy) < 4) return; act.moved = true; mark(); }
  if (act.size) { resize(o, act.s0 * Math.hypot(x - act.x0, y - act.y0) / act.d0); return; }
  const [nx, ny] = snap(o, act.x0 + x - act.sx, act.y0 + y - act.sy); o.x = nx / W; o.y = ny / H; put(o);
}
function up(e) {
  ptr.delete(e.pointerId); clearTimeout(hold); if (!act) return; if (act.wait) { act = null; return; } if (act.pinch && ptr.size) return;
  const { o } = act; el.get(o.k)?.classList.remove('held'); if (act.moved) { o.x = o._.x / W; if (o.y !== null) o.y = o._.y / H; keep(); eat = Date.now(); } act = null; for (const g of guide.children) g.hidden = true; guide.dataset.at = '';
}
function back() { const l = undo.pop(); if (!l) return; list = l; lay(); keep(); pick(picked); say(); }
function drop(k) { mark(); list = list.filter((o) => o.k !== k); pick(null); lay(); keep(); }
function add(k) { // the first free spot, from the bottom left up
  mark(); const o = { k, x: .5, y: .5, s: 1 }; list.push(o); lay(); const { w, h } = o._; const free = (x, y) => list.every((p) => p === o || Math.abs(p._.x - x) > (p._.w + w) / 2 + 6 || Math.abs(p._.y - y) > (p._.h + h) / 2 + 4);
  const row = list.find((p) => p !== o && kind(p.k) === 'app'); const floor = tall ? H - 190 : H - h / 2 - 30; const tops = [...(row ? [row._.y] : []), ...Array.from({ length: 30 }, (_, i) => floor - i * 24)];
  find: for (const y of tops) { if (y < 120 + h / 2) continue; for (let x = w / 2 + 14; x < W - w / 2 - 10; x += 12) if (free(x, y)) { o.x = x / W; o.y = y / H; break find; } }
  put(o); keep(); pick(k); if (!calm.matches) el.get(k).animate([{ scale: '.6', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function edit(yes) {
  if (yes === editing || !on) return; editing = yes; B.classList.toggle('hf-edit', yes); B.classList.toggle('h-editing', yes); words(); buzz('hold');
  if (!yes) { pick(null); bar?.remove(); tools?.remove(); bar = tools = null; for (const e of el.values()) e.classList.remove('held'); act = null; ptr.clear(); return; }
  bar = make('<div class="hf-bar rm-g" role="toolbar" aria-label="Edit Home"><span>Drag to move, pull the corner to resize</span><button type="button" data-add>Add or remove</button><button type="button" data-undo>Undo</button><button type="button" data-std>Start over</button><button type="button" data-done>Done</button></div>');
  tools = make('<div class="hf-tools rm-g" role="toolbar" hidden><b></b><button type="button" data-less aria-label="Smaller">−</button><button type="button" data-more aria-label="Larger">+</button><button type="button" data-front></button><button type="button" data-gone>Remove</button></div>'); B.append(bar, tools); say();
  bar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('done' in b.dataset) edit(false); else if ('undo' in b.dataset) back(); else if ('add' in b.dataset) sheet(); else { mark(); list = copy(std()); const a = all(); delete a[shape()]; D.store.set(KEY, a); pick(null); lay(); D.toast('Home is back to how it started. Undo brings yours back.'); } });
  tools.addEventListener('click', (e) => { const b = e.target.closest('button'); const o = of(picked); if (!b || !o) return; if ('gone' in b.dataset) return drop(o.k); mark(); if ('front' in b.dataset) { o.front = o.front ? 0 : 1; put(o); pick(o.k); } else resize(o, o.s * ('more' in b.dataset ? 1.1 : 1 / 1.1)); keep(); });
}
function sheet() {
  const body = D.openSheet('On Home', `<div class="hf-list">${[...Object.entries(PARTS).map(([k, n]) => [k, n, { clock: 'moon', date: 'cal', song: 'music' }[k]]), ...Object.entries(APPS).filter(([k]) => k !== 'keep' || !$('kp-add').hidden).map(([k, [n, i]]) => [k, n, i])].map(([k, n, i]) => `<button type="button" data-k="${k}" aria-pressed="${!!of(k)}">${document.getElementById(`i-${i}`) ? ic(i) : ic('home')}<span>${n}</span></button>`).join('')}</div><p class="sheet-note">Tap one to put it on Home or take it off.</p>`);
  body.querySelector('.hf-list').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; if (of(b.dataset.k)) drop(b.dataset.k); else add(b.dataset.k); b.setAttribute('aria-pressed', String(!!of(b.dataset.k))); });
}
function keys(e) {
  if (!editing || B.dataset.view !== 'home' || e.target.closest('input, textarea') || document.querySelector('.overlay.open, .overlay.show')) return; if (e.key === 'Escape') { edit(false); return; } if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); back(); return; }
  const o = of(picked); if (!o) return; const n = e.shiftKey ? 20 : 2; const d = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
  if (d) { e.preventDefault(); if (!e.repeat) mark(); o.x = (o._.x + d[0]) / W; o.y = (o._.y + d[1]) / H; put(o); keep(); } else if (e.key === '+' || e.key === '=' || e.key === '-') { mark(); resize(o, o.s * (e.key === '-' ? 1 / 1.1 : 1.1)); keep(); } else if (e.key === 'Delete') drop(o.k);
}

// ---------- the city in front of the time ----------
// Finds the sky of a picture once: each row's usual brightness is its sky, a row where that falls away is the horizon.
// What is darker than the sky and hangs together with the horizon is the city; writing and birds in the sky are not.
export function cut(px, w, h) {
  const L = new Uint8Array(w * h); for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = px[j] * .5 + px[j + 1] * .4 + px[j + 2] * .1;
  const sky_ = new Float32Array(h); const t = []; for (let y = 0; y < h; y++) { t.length = 0; for (let x = 0; x < w; x += 4) t.push(L[y * w + x]); t.sort((a, b) => a - b); sky_[y] = t[t.length * .8 | 0]; }
  let hz = 0; const k = Math.round(h * .035); for (let y = Math.round(h * .3); y < h * .92 && !hz; y++) { let m = 0; for (let i = y - k; i < y; i++) m = Math.max(m, sky_[i]); if (m > 50 && sky_[y] < m * .66 && sky_[Math.min(h - 1, y + 4)] < m * .66) hz = y; } if (!hz) return null;
  for (let y = hz - k; y < hz; y++) sky_[y] = Math.max(sky_[y], sky_[hz - k]); // the haze just above it still counts as sky
  const A = new Uint8ClampedArray(w * h); for (let y = 0; y < hz; y++) for (let x = 0; x < w; x++) { const i = y * w + x; A[i] = clamp((sky_[y] * .86 - L[i]) / (sky_[y] * .12), 0, 1) * 255; }
  const S = new Uint8Array(w * hz); const q = new Int32Array(w * hz); let a = 0, b = 0; const walk = (v, ok) => { while (a < b) { const i = q[a++]; const x = i % w; for (const n of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < S.length && !S[n] && ok(n)) { S[n] = v; q[b++] = n; } } };
  for (let x = 0; x < w; x++) if (A[x] < 128) { S[x] = 1; q[b++] = x; } walk(1, (i) => A[i] < 20);                            // 1: open sky
  a = b = 0; for (let x = 0; x < w; x++) { const i = (hz - 1) * w + x; if (S[i] !== 1) { S[i] = 2; q[b++] = i; } } walk(2, () => true); // 2: everything that stands on the horizon, lit windows too
  let n = 0; for (let i = 0; i < S.length; i++) { if (S[i] !== 2) A[i] = 0; else { if (A[i] < 20 ) A[i] = 255; n++; } } A.fill(255, w * hz); const part = n / S.length; return part < .004 || part > .6 ? null : { A, hz: hz / h };
}
const ROOM = 'lair-room-v1'; let cutId = ''; let busy = false;
async function depth() {
  const id = localStorage.getItem('lair.wall') || ''; const world = document.querySelector('.gl-world'); const here = !!id && !!world?.classList.contains('has-wall'); B.classList.toggle('hf-pic', here);
  if (!here) { B.classList.remove('hf-cut'); front.replaceChildren(); cutId = ''; lay(); return; } if (cutId === id || busy) return; busy = true;
  try {
    const c = await caches.open(ROOM); const pic = await (await c.match('/_wall'))?.blob(); if (!pic) return; let r = await c.match('/_wallcut'); if (r?.headers.get('x-of') !== id) {
      const bmp = await createImageBitmap(pic); const w = Math.min(1600, bmp.width); const h = Math.round(w * bmp.height / bmp.width); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h); bmp.close(); const im = g.getImageData(0, 0, w, h); const m = cut(im.data, w, h);
      let b = new Blob([]); if (m) { for (let i = 0, j = 0; i < m.A.length; i++, j += 4) { im.data[j] = im.data[j + 1] = im.data[j + 2] = 0; im.data[j + 3] = m.A[i]; } g.putImageData(im, 0, 0); b = await new Promise((ok) => cv.toBlob(ok, 'image/png')); }
      await c.put('/_wallcut', new Response(b, { headers: { 'Content-Type': 'image/png', 'x-of': id, 'x-hz': String(m?.hz || 0), 'x-r': String(h / w) } })); r = await c.match('/_wallcut'); }
    horizon = Number(r.headers.get('x-hz')); ratio = Number(r.headers.get('x-r')) || .75; const b = await r.blob(); cutId = id; if (horizon && b.size) {
      const i = new Image(); i.alt = ''; i.src = URL.createObjectURL(pic); await i.decode(); const u = URL.createObjectURL(b); const t = new Image(); t.src = u; await t.decode(); front.style.setProperty('--cut', `url("${u}")`); front.replaceChildren(i); B.classList.add('hf-cut'); } else B.classList.remove('hf-cut');
    lay();
  } catch { /* the time stands in front then */ } finally { busy = false; }
}

// ---------- the start ----------
function wake() { // on for the owner only; the class is what css/rooms.css looks at
  const yes = !B.classList.contains('person') && !B.classList.contains('guest') && !B.classList.contains('signed-out') && !D.store.get('hf.off'); if (yes === on) return; if (!yes) edit(false); on = yes; B.classList.toggle('hf', yes); stage.hidden = !yes; if (yes) { list = []; lay(); depth(); } else { B.classList.remove('hf-cut', 'hf-pic', 'hf-song-on', 'hf-keep'); sky.hidden = true; }
}
export function init(deps) {
  D = deps; if (!RM.on) return; const home = $('view-home'); stage = make('<div class="hf-stage" hidden></div>'); guide = make('<div class="hf-guide" aria-hidden="true"><i hidden></i><i hidden></i></div>');
  const acts = make(`<div class="hf-acts rm-g"><button type="button" data-find aria-label="Search" title="Search (Ctrl K)">${ic('search')}</button><button type="button" class="need-save rm-dl" data-dl aria-label="Download" title="Download a song or video">${ic('down')}</button><button type="button" class="lamp-b" data-lamp aria-label="Switch between day and night" title="Day or night"><svg class="ic" viewBox="0 0 24 24"><path class="lp-m" d="M20 13.2A8.2 8.2 0 1 1 10.8 4a6.5 6.5 0 0 0 9.2 9.2z"/><g class="lp-s"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/></g></svg></button><a href="/admin" aria-label="Settings" title="Settings"><svg class="ic" viewBox="0 0 24 24"><path d="M10.3 3.5h3.4l.5 2.3 1.5.9 2.3-.8 1.7 3-1.8 1.5v1.8l1.8 1.5-1.7 3-2.3-.8-1.5.9-.5 2.3h-3.4l-.5-2.3-1.5-.9-2.3.8-1.7-3 1.8-1.5v-1.8L4.3 8.9l1.7-3 2.3.8 1.5-.9z"/><circle cx="12" cy="11.3" r="2.7"/></svg></a><button type="button" data-menu aria-label="More" title="More" aria-haspopup="menu"><svg class="ic" viewBox="0 0 24 24"><path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="2.8" stroke-linecap="round"/></svg></button></div>`);
  sky = make('<div class="hf-sky" aria-hidden="true" hidden><span></span></div>'); front = make('<div class="hf-front" aria-hidden="true"></div>'); document.querySelector('.gl-world')?.append(sky, front);
  stage.append(guide, acts); home.append(stage);
  acts.querySelector('[data-find]').addEventListener('click', () => D.openSearch());
  acts.querySelector('[data-dl]').addEventListener('click', () => D.download());
  acts.querySelector('[data-menu]').addEventListener('click', (e) => D.menu('Home', [{ label: 'Edit Home', icon: 'edit', run: () => edit(true) }, ...($('home-xfer') && !$('home-xfer').hidden ? [{ label: 'Arriving on your PC', icon: 'down', run: () => D.openView('arriving') }] : []), ...(RM.small.matches ? [{ label: 'Settings', icon: 'settings', run: () => { location.href = '/admin'; } }] : [{ label: 'Two pages side by side', icon: 'stack', run: () => $('btn-split').click() }]),
    { label: 'Choose the place behind', icon: 'image', run: D.places }, { label: 'The earlier Home', icon: 'home', run: () => { D.store.set('hf.off', 1); wake(); D.toast('The new Home is at the bottom of this page.'); } },
    { label: 'Switch to the Classic look', icon: 'pc', run: () => document.querySelector('.tabbar [data-look-switch]')?.click() }, { label: 'Back to the homepage', icon: 'globe', run: () => { location.href = '/'; } }, { label: 'Lock The Lair', icon: 'lock', run: () => $('btn-signout').click() }], e.currentTarget));
  const again = make('<button type="button" class="h-edit-btn hf-again">The new Home</button>'); again.addEventListener('click', () => { D.store.del('hf.off'); wake(); scrollTo(0, 0); }); home.querySelector('.home-end')?.append(again);
  stage.addEventListener('pointerdown', down); stage.addEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, up); stage.addEventListener('contextmenu', (e) => { if (editing || ptr.size) e.preventDefault(); });
  stage.addEventListener('click', (e) => { const i = e.target.closest('.hf-i'); if (!i) return; if (editing || Date.now() - eat < 400) { e.preventDefault(); e.stopPropagation(); return; } open(i.dataset.k, e); });
  document.addEventListener('touchmove', (e) => { if (editing && B.dataset.view === 'home' && e.target.closest('.hf-stage') && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('keydown', keys); addEventListener('lair-view', () => { if (B.dataset.view !== 'home') edit(false); });
  let n = 0; new ResizeObserver(() => { cancelAnimationFrame(n); n = requestAnimationFrame(() => { if (!act) lay(); }); }).observe(stage);
  const seen = new MutationObserver(() => on && words()); for (const id of ['mc-title', 'mc-sub', 'mc-art', 'mc-play', 'mc-next', 'wx-chip', 'cm-badge', 'ml-badge']) if ($(id)) seen.observe($(id), { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'aria-label'] });
  setInterval(() => { if (on && !document.hidden) words(); }, 5000); document.addEventListener('visibilitychange', () => on && words());
  new MutationObserver(wake).observe(B, { attributes: true, attributeFilter: ['class'] }); const world = document.querySelector('.gl-world'); if (world) new MutationObserver(() => on && depth()).observe(world, { attributes: true, attributeFilter: ['class'] }); addEventListener('lair-place', () => on && setTimeout(depth, 300));
  document.fonts?.ready.then(() => lay()); wake();
}
