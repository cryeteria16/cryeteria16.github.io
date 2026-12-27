// Pages of The Lair in windows, and two pages side by side (22 Dec 2026).
// Loaded by js/lair.js only when one of them is used.
//   Windows: Classic look on a computer. The small pages (SMALL in js/lair.js: Search, Chat, Calendar, Settings and so on) open
//   in an XP window over the page on screen, which can be moved, resized, overlapped, minimised, maximised and pushed to an
//   edge to fill half the screen. The big pages (Gallery, Watchables, Vault and so on) fill The Lair itself (27 Dec 2026).
//   Side by side: iPads and computers, both looks. Two pages with a bar between them to drag.
// Each window or side is The Lair itself in a frame, so a page works exactly as it does on its own. js/light.js marks the
// framed copy <html data-framed="win|pane">; js/lair.js gives it window.__lair (what this file may ask of it) and it talks
// back through parent.__lairWM (below). Same address and same sign-in; nothing here can be opened by another website.
let D = null;
const PAGES = {
  home: ['Home', 'home'], photos: ['Gallery', 'photos', 1040, 720], videos: ['Watchables', 'film', 1120, 740], vault: ['Vault', 'folder', 900, 640],
  music: ['Music', 'music', 760, 680], comms: ['Chat', 'chat', 760, 640], books: ['Books', 'book', 860, 700], documents: ['Documents', 'doc', 780, 660],
  calendar: ['Calendar', 'cal', 760, 700], wishlist: ['Wishlist', 'gift', 620, 620], board: ['Whiteboard', 'edit', 980, 700], hand: ['Handwriting', 'edit', 980, 680], study: ['Study', 'cap', 1000, 740], mood: ['Moodboard', 'mood', 1100, 760], games: ['Games', 'pad', 1000, 760],
  live: ['Go live', 'camera', 960, 720], webcam: ['Webcam', 'camera', 860, 760], filmcam: ['Film camera', 'aperture', 900, 760],
  drives: ['Drives', 'car', 1000, 700], control: ['Control room', 'pc', 960, 720], pc: ['My Computer', 'drive', 960, 660], radar: ['Visitors', 'radar', 760, 640],
  search: ['Search', 'search', 720, 660], settings: ['Settings', 'settings', 940, 720, '/admin'], backup: ['Phone backup', 'cloudup', 720, 680, '/backup'],
};
const nameOf = (v) => (PAGES[v === 'reader' ? 'books' : v] || PAGES.home)[0];
const iconOf = (v) => (PAGES[v === 'reader' ? 'books' : v] || PAGES.home)[1];
export const has = (v) => !!PAGES[v];
const keep = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} }, del(k) { try { sessionStorage.removeItem(k); } catch {} } };

// ---------- a frame ----------
const frames = new Set(); // { el, win, view, kind, ready, cmds }
const byWin = (w) => [...frames].find((f) => f.el.contentWindow === w) || null;
const ask = (f) => { try { return f.el.contentWindow.__lair || null; } catch { return null; } };
function makeFrame(view, kind, cmds = []) {
  const el = document.createElement('iframe'); const f = { el, view, kind, ready: false, cmds: [...cmds], hid: false };
  el.dataset.kind = kind; el.title = nameOf(view);
  el.allow = 'autoplay; fullscreen; picture-in-picture; clipboard-read; clipboard-write; microphone; display-capture; screen-wake-lock; web-share; geolocation; publickey-credentials-get';
  el.setAttribute('allowfullscreen', '');
  const q = new URLSearchParams(location.search); q.delete('share'); q.delete('open'); q.set('f', '1');
  const own = PAGES[view]?.[4]; el.src = own ? `${own}?${q}` : `${location.pathname}?${q}${view === 'home' ? '' : `#${view}`}`;
  el.addEventListener('load', () => { // Settings and Phone backup have no script of ours to say so: watch the presses from here
    try {
      const w = el.contentWindow; for (const ev of ['pointerdown', 'focusin']) w.addEventListener(ev, () => touched(f), true);
      if (/^\/(admin|backup)(\.html)?$/.test(w.location.pathname)) { f.view = /admin/.test(w.location.pathname) ? 'settings' : 'backup'; f.ready = true; changed(f); }
    } catch { /* a page of another site: nothing to do */ }
  });
  frames.add(f); return f;
}
const send = (f, cmd) => { if (!cmd) return; const a = f.ready && ask(f); if (a) a.cmd(cmd); else f.cmds.push(cmd); };
function dropFrame(f) { frames.delete(f); if (music === f) { music = null; D.setMusic(null); } f.el.remove(); }

// ---------- one sound at a time, and the music never stops because a window closed ----------
let music = null; // the frame whose Music has a song
function hushOthers(f) { for (const x of frames) if (x !== f) try { ask(x)?.hush(); } catch {} if (f) D.hush(); }
async function musicHome(f) { // the song goes on in The Lair itself
  const a = ask(f); if (music !== f || !a?.musicOn()) return;
  a.hush(); await new Promise((r) => setTimeout(r, 60)); // the pause notes where it was
  music = null; const m = await D.ownMusic(); await m?.resume(true);
}
function musicTo(f) { // a song playing in The Lair itself goes on inside the new window
  const was = D.putAwayMusic(); if (was) send(f, ['music']);
}
const busyWords = (f) => { try { return ask(f)?.busy() || ''; } catch { return ''; } };
async function mayClose(f) { const w = busyWords(f); return !w || D.showConfirm(`Close ${nameOf(f.view)}?`, w, 'Close'); }

// ---------- what a framed page tells us ----------
window.__lairWM = {
  ready(w) { const f = byWin(w); if (!f) return; f.ready = true; const a = ask(f); if (f.hid) a.vis(false); for (const c of f.cmds.splice(0)) a.cmd(c); changed(f); },
  viewed(w, view) { const f = byWin(w); if (!f) return; f.view = view; f.el.title = nameOf(view); changed(f); },
  page(w, view, cmd) { const f = byWin(w); if (!f || f.kind !== 'win' || D.small(view)) return false; D.toPage(view, cmd); return true; }, // a big page asked for in a window
  close(w) { const f = byWin(w); const x = f && wins.find((y) => y.f === f); if (x) closeWin(x); },
  playing(w) { const f = byWin(w); if (f) hushOthers(f); },
  music(w, detail) { const f = byWin(w); if (!f) return; if (detail) { music = f; D.setMusic(detail); } else if (music === f) { music = null; D.setMusic(null); } },
  takeVoice(w) { for (const f of frames) if (f.el.contentWindow !== w) try { ask(f)?.leaveVoice(); } catch {} D.leaveVoice(); },
  search() { open('search'); },
  front(w) { const f = byWin(w); const x = f && wins.find((y) => y.f === f); if (x) focus(x); }, // something was dropped in it
  signedOut() { keep.del('lair.wins'); keep.del('lair.split'); location.reload(); },
};
function changed(f) { if (f.kind === 'win') { const x = wins.find((y) => y.f === f); if (x) label(x); tasks(); saveWins(); } else { sides(); saveSplit(); } }
function touched(f) { if (f.kind === 'win') { const x = wins.find((y) => y.f === f); if (x && x !== front) focus(x, false); } else if (S) S.last = f; }

// ==================================================== windows ====================================================
const wins = []; let front = null; let layer = null; let ghost = null; let z = 1; let n = 0;
const SPOT = 'lair.win.spots'; // where each page's window was last left, on this device
const bar = () => document.querySelector('.tabbar');
function area() { return { w: layer.clientWidth, h: layer.clientHeight }; }
function makeLayer() {
  if (layer) return;
  layer = document.createElement('div'); layer.className = 'lw-layer app-only';
  ghost = document.createElement('div'); ghost.className = 'lw-ghost'; ghost.hidden = true; layer.append(ghost);
  document.body.append(layer);
  const t = document.createElement('div'); t.className = 'lw-tasks app-only'; t.setAttribute('role', 'group'); t.setAttribute('aria-label', 'Open windows'); bar().querySelector('.tabs').after(t);
  addEventListener('resize', () => wins.forEach(fit));
  // dragging something (js/mouse.js) and resting on a taskbar button brings that window up, as Windows does
  let over = null; let overT = 0; const off = () => { clearTimeout(overT); over = null; };
  bar().addEventListener('dragover', (e) => {
    const b = e.target.closest?.('.tab'); if (b === over) return; off(); over = b; if (!b) return;
    const x = b._x || wins.find((y) => b.id === (y.f.view === 'settings' ? 'tab-settings' : `tab-${y.f.view}`)); if (x) overT = setTimeout(() => { if (wins.includes(x)) focus(x, false); }, 450);
  });
  bar().addEventListener('dragleave', (e) => { if (!bar().contains(e.relatedTarget)) off(); }); bar().addEventListener('drop', off);
}
function place(x) {
  const r = x.half ? halfRect(x.half) : x.r; const s = x.el.style;
  x.el.classList.toggle('max', x.max); x.el.hidden = x.min;
  if (x.max) { s.left = s.top = '0px'; s.width = s.height = '100%'; } else { s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = `${r.w}px`; s.height = `${r.h}px`; }
  const b = x.el.querySelector('[data-w="max"]'); b.textContent = x.max ? '❐' : '□'; b.setAttribute('aria-label', x.max ? 'Restore' : 'Maximize'); b.title = x.max ? 'Restore' : 'Maximize';
  if (x.f.hid !== x.min) { x.f.hid = x.min; try { ask(x.f)?.vis(!x.min); } catch {} } // a minimised window stops asking for news
}
const halfRect = (side) => { const a = area(); const w = Math.floor(a.w / 2); return { x: side === 'l' ? 0 : w, y: 0, w: side === 'l' ? w : a.w - w, h: a.h }; };
function fit(x) { // keep a window reachable when the screen changes
  const a = area(); const r = x.r; r.w = Math.max(320, Math.min(r.w, a.w)); r.h = Math.max(220, Math.min(r.h, a.h));
  r.x = Math.max(100 - r.w, Math.min(r.x, a.w - 100)); r.y = Math.max(0, Math.min(r.y, a.h - 34)); place(x);
}
function label(x) { x.el.querySelector('.lw-name').textContent = nameOf(x.f.view); x.el.querySelector('.lw-ic').innerHTML = D.icon(iconOf(x.f.view)); x.el.setAttribute('aria-label', nameOf(x.f.view)); }
export function open(view, cmd, opt = {}) {
  makeLayer();
  let x = [...wins].filter((y) => y.f.view === view).sort((a, b) => b.z - a.z)[0];
  if (x) { if (opt.bar && x === front && !x.min) { minimise(x); return x; } if (cmd) send(x.f, cmd); focus(x); return x; }
  x = build(view, cmd ? [cmd] : [], opt.at); focus(x);
  if (view === 'music') musicTo(x.f);
  return x;
}
function build(view, cmds, at) {
  const a = area(); const [, , pw = 860, ph = 640] = PAGES[view] || []; const f = makeFrame(view, 'win', cmds);
  const was = at?.r || (D.store.get(SPOT) || {})[view]; const k = n++ % 6;
  const w = Math.min(pw, a.w - 40); const h = Math.min(ph, a.h - 24);
  const x = { f, z: 0, min: !!at?.min, max: !!(at ? at.max : was?.max), half: at?.half || '', r: was ? { x: was.x, y: was.y, w: was.w, h: was.h } : { x: Math.max(8, Math.round((a.w - w) / 2) - 70 + k * 28), y: Math.min(Math.max(6, a.h - h - 6), 10 + k * 26), w, h } };
  if (was && !at) { x.r.x = Math.max(0, Math.min(x.r.x, a.w - Math.min(x.r.w, a.w))); x.r.y = Math.max(0, Math.min(x.r.y, a.h - Math.min(x.r.h, a.h))); } // opened again: all of it on screen
  const el = x.el = document.createElement('section'); el.className = 'lw'; el.setAttribute('role', 'dialog');
  el.innerHTML = `<header class="lw-bar"><span class="lw-ic" aria-hidden="true"></span><b class="lw-name"></b><button type="button" class="tb tb-blue" data-w="min" aria-label="Minimize" title="Minimize">_</button><button type="button" class="tb tb-blue" data-w="max"></button><button type="button" class="tb" data-w="x" aria-label="Close" title="Close">×</button></header>
    <div class="lw-body"><p class="lw-wait">Opening…</p></div>${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<i class="lw-h lw-${d}" data-h="${d}"></i>`).join('')}`;
  el.querySelector('.lw-body').append(f.el);
  el.addEventListener('pointerdown', () => focus(x, false), true);
  el.addEventListener('focusin', () => { if (x !== front) focus(x, false); });
  el.querySelector('[data-w="min"]').addEventListener('click', () => minimise(x));
  el.querySelector('[data-w="max"]').addEventListener('click', () => { x.max = !x.max; x.half = ''; place(x); saveWins(); });
  el.querySelector('[data-w="x"]').addEventListener('click', () => closeWin(x));
  layer.append(el); wins.push(x); label(x); drag(x); fit(x); return x;
}
function focus(x, inside = true) {
  front = x; for (const y of wins) y.el.classList.toggle('front', y === x);
  if (x) { x.z = ++z; x.el.style.zIndex = x.z; if (x.min) { x.min = false; place(x); } if (inside) x.f.el.focus({ preventScroll: true }); }
  tasks(); saveWins();
}
const focusTop = () => focus(wins.filter((y) => !y.min).sort((a, b) => b.z - a.z)[0] || null);
function minimise(x) { x.min = true; place(x); focusTop(); }
async function closeWin(x) {
  if (x.closing) return; x.closing = true;
  if (!(await mayClose(x.f))) { x.closing = false; return; }
  await musicHome(x.f).catch(() => {});
  dropFrame(x.f); x.el.remove(); wins.splice(wins.indexOf(x), 1); focusTop();
  if (!wins.length || !front) document.getElementById('tab-home')?.focus({ preventScroll: true });
}
// The taskbar: Gallery, Watchables, Vault and Settings light up as their window's own button; other pages get one of their own
function tasks() {
  if (!layer) return;
  const mine = new Map(); const rest = [];
  for (const x of wins) { const t = x.f.view === 'settings' ? 'tab-settings' : ''; if (t && !mine.has(t)) mine.set(t, x); else rest.push(x); }
  document.querySelectorAll('.tabbar .tab').forEach((t) => { const x = mine.get(t.id); t.classList.toggle('open', !!x); t.classList.toggle('active', x ? x === front : !front && !!t.dataset.target && (t.dataset.target === D.here() || (t.dataset.also || '').split(' ').includes(D.here()))); });
  const box = document.querySelector('.lw-tasks'); const had = new Map([...box.children].map((b) => [b._x, b]));
  for (const [x, b] of had) if (!rest.includes(x)) b.remove();
  for (const x of rest) {
    let b = had.get(x);
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'tab lw-task'; b._x = x; b.addEventListener('click', () => (x === front && !x.min ? minimise(x) : focus(x))); box.append(b); }
    const name = nameOf(x.f.view); if (b.dataset.n !== name) { b.dataset.n = name; b.title = name; b.innerHTML = `${D.icon(iconOf(x.f.view))}<span></span>`; b.lastChild.textContent = name; }
    b.classList.toggle('active', x === front);
  }
}
// Home in the taskbar is Show Desktop: every window down, and once more brings them back
let downed = [];
export function desk() {
  const up = wins.filter((x) => !x.min);
  if (up.length) { downed = up; for (const x of up) { x.min = true; place(x); } focus(null); }
  else { for (const x of downed.filter((y) => wins.includes(y)).sort((a, b) => a.z - b.z)) { x.min = false; place(x); focus(x); } downed = []; }
}
export function down() { const were = wins.filter((x) => !x.min); if (were.length) downed = were; for (const x of wins) if (!x.min) { x.min = true; place(x); } focus(null); }
export const up = () => wins.some((x) => !x.min);
export const count = () => wins.length;
let saveT = 0;
function saveWins() {
  clearTimeout(saveT); saveT = setTimeout(() => {
    keep.set('lair.wins', [...wins].sort((a, b) => a.z - b.z).slice(-6).map((x) => ({ v: x.f.view === 'reader' ? 'books' : x.f.view, r: x.r, min: x.min, max: x.max, half: x.half })));
    const spots = D.store.get(SPOT) || {}; for (const x of wins) if (PAGES[x.f.view]) spots[x.f.view] = { ...x.r, max: x.max }; D.store.set(SPOT, spots);
  }, 250);
}
// after a reload, the windows that were open come back where they were
export function restore() {
  const list = keep.get('lair.wins'); if (!Array.isArray(list) || !list.length) return;
  makeLayer(); for (const w of list) if (has(w.v) && D.small(w.v) && D.allowed(w.v)) { const x = build(w.v, [], w); if (x.min) place(x); else { x.z = ++z; x.el.style.zIndex = x.z; } }
  focusTop();
}
function drag(x) {
  const head = x.el.querySelector('.lw-bar'); let from = null; let to = '';
  const start = (e, what) => { from = { px: e.clientX, py: e.clientY, r: { ...(x.half ? halfRect(x.half) : x.r) }, what, moved: false }; layer.classList.add('busy'); e.target.setPointerCapture(e.pointerId); };
  const over = (side) => { to = side; ghost.hidden = !side; if (side) { const r = side === 'max' ? { x: 0, y: 0, w: area().w, h: area().h } : halfRect(side); Object.assign(ghost.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, zIndex: x.z }); } };
  const move = (e) => {
    if (!from) return; const dx = e.clientX - from.px; const dy = e.clientY - from.py; const a = area();
    if (!from.moved) { if (Math.abs(dx) + Math.abs(dy) < 4) return; from.moved = true;
      if (from.what === 'move' && (x.max || x.half)) { const full = x.max ? a.w : from.r.w; const left = x.max ? 0 : from.r.x; const at = (from.px - left) / full; x.max = false; x.half = ''; from.r = { ...x.r, x: Math.round(from.px - x.r.w * at), y: 0 }; } // pulled off an edge: its own size again, under the pointer
      else if (x.half) x.half = ''; }
    if (from.what === 'move') { x.r = { ...from.r, x: Math.max(100 - from.r.w, Math.min(a.w - 100, from.r.x + dx)), y: Math.max(0, Math.min(a.h - 34, from.r.y + dy)) };
      const top = layer.getBoundingClientRect().top; over(e.clientX <= 6 ? 'l' : e.clientX >= innerWidth - 7 ? 'r' : e.clientY <= top + 2 ? 'max' : ''); }
    else { const r = { ...from.r }; const d = from.what;
      if (d.includes('e')) r.w = Math.max(320, Math.min(a.w - r.x, r.w + dx)); if (d.includes('s')) r.h = Math.max(220, Math.min(a.h - r.y, r.h + dy));
      if (d.includes('w')) { const w = Math.max(320, Math.min(r.x + r.w, r.w - dx)); r.x += r.w - w; r.w = w; } if (d.includes('n')) { const h = Math.max(220, Math.min(r.y + r.h, r.h - dy)); r.y += r.h - h; r.h = h; }
      x.r = r; }
    place(x);
  };
  const end = () => { if (!from) return; if (from.moved && to) { x.r = { ...from.r, y: Math.max(0, from.r.y) }; if (to === 'max') x.max = true; else x.half = to; place(x); } from = null; over(''); layer.classList.remove('busy'); saveWins(); };
  head.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('.tb')) return; start(e, 'move'); });
  head.addEventListener('dblclick', (e) => { if (!e.target.closest('.tb')) { x.max = !x.max; x.half = ''; place(x); saveWins(); } });
  x.el.querySelectorAll('.lw-h').forEach((h) => h.addEventListener('pointerdown', (e) => { if (!e.button && !x.max) start(e, h.dataset.h); }));
  x.el.addEventListener('pointermove', move); x.el.addEventListener('pointerup', end); x.el.addEventListener('pointercancel', end);
}

// ================================================= side by side =================================================
let S = null; // { el, a, b, bar, r, last }
export const split = () => !!S;
const other = (f) => (f === S.a ? S.b : S.a);
function enter(a, b, r = 0.5, cmdA = null) {
  if (S) return;
  const el = document.createElement('div'); el.className = 'sp app-only';
  const side = (v, cmds) => { const f = makeFrame(v, 'pane', cmds); const p = document.createElement('div'); p.className = 'sp-side'; p.append(f.el); f.box = p; return f; };
  const fa = side(a, cmdA ? [cmdA] : []); const fb = side(b, []);
  const grip = document.createElement('div'); grip.className = 'sp-bar'; grip.tabIndex = 0; grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical'); grip.setAttribute('aria-label', 'Between the two pages: drag to resize, press for choices'); grip.innerHTML = '<i></i>';
  el.append(fa.box, grip, fb.box); document.body.append(el);
  S = { el, a: fa, b: fb, bar: grip, r, last: fa, swapped: false };
  const song = D.putAwayMusic(); D.hush(); document.body.classList.add('sp-on'); D.vis(false); D.openPlain('home'); size(r); gripWire(); sides(); saveSplit();
  if (song) send(b === 'music' ? fb : fa, ['music']); // the song goes on, on that side
}
const left = () => (S.swapped ? S.b : S.a); const right = () => (S.swapped ? S.a : S.b);
function size(r) { S.r = Math.max(0.2, Math.min(0.8, r)); left().box.style.flexGrow = String(S.r); right().box.style.flexGrow = String(1 - S.r); S.bar.setAttribute('aria-valuenow', String(Math.round(S.r * 100))); }
function sides() { if (!S) return; for (const f of [S.a, S.b]) f.box.setAttribute('aria-label', nameOf(f.view)); }
function swap() { S.swapped = !S.swapped; S.a.box.style.order = S.swapped ? 3 : 1; S.bar.style.order = 2; S.b.box.style.order = S.swapped ? 1 : 3; size(1 - S.r); saveSplit(); } // by order only: a frame that is moved in the page loads again
function saveSplit() { if (S) keep.set('lair.split', { a: left().view, b: right().view, r: S.r }); else keep.del('lair.split'); }
function choices() {
  D.actionSheet('Side by side', [
    { label: `Keep only ${nameOf(left().view)}`, icon: 'back', run: () => leave(left()) },
    { label: `Keep only ${nameOf(right().view)}`, icon: 'chev', run: () => leave(right()) },
    { label: 'Swap sides', icon: 'refresh', run: swap },
    { label: 'Same width', icon: 'pause', run: () => { size(0.5); saveSplit(); } },
  ]);
}
async function leave(stay) {
  if (!S) return; const go = other(stay);
  for (const f of [go, stay]) if (!(await mayClose(f))) return;
  const v = stay.view; const cmd = ask(stay)?.where?.() || null;
  for (const f of [stay, go]) await musicHome(f).catch(() => {});
  dropFrame(S.a); dropFrame(S.b); S.el.remove(); S = null; saveSplit();
  document.body.classList.remove('sp-on'); D.vis(true);
  if (PAGES[v]?.[4]) location.href = PAGES[v][4]; else D.openPlain(v === 'reader' ? 'books' : v, cmd);
}
export const inPane = (view, cmd) => { const f = S.last; const a = f.ready && ask(f); if (a) { if (cmd) a.cmd(cmd); else a.cmd(['view', view]); } };
export function back() { const a = ask(S.last); if (!a?.back()) leave(other(S.last)); return true; }
function gripWire() {
  const g = S.bar; let from = null;
  g.addEventListener('pointerdown', (e) => { if (e.button) return; from = { x: e.clientX, moved: false }; g.setPointerCapture(e.pointerId); S.el.classList.add('busy'); });
  g.addEventListener('pointermove', (e) => { if (!from) return; if (!from.moved && Math.abs(e.clientX - from.x) < 5) return; from.moved = true; from.r = e.clientX / innerWidth; size(from.r); });
  const end = (e) => { if (!from) return; const f = from; from = null; S.el.classList.remove('busy'); if (e.type === 'pointercancel') return; if (!f.moved) return choices();
    if (f.r < 0.12) return leave(right()); if (f.r > 0.88) return leave(left()); // pushed off the screen
    for (const s of [1 / 3, 0.5, 2 / 3]) if (Math.abs(S.r - s) < 0.025) size(s); saveSplit(); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); size(S.r + (e.key === 'ArrowLeft' ? -0.05 : 0.05)); saveSplit(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choices(); } });
}
export function restoreSplit() { const s = keep.get('lair.split'); if (!s || !has(s.a) || !has(s.b) || !D.allowed(s.a) || !D.allowed(s.b) || innerWidth < 740) { keep.del('lair.split'); return false; } enter(s.a, s.b, Number(s.r) || 0.5); return true; }

// ---------- the button: which two pages ----------
const PAIR = 'lair.pair';
export function choose(now, cmd) {
  const list = Object.keys(PAGES).filter((v) => D.allowed(v));
  let first = now && now !== 'home' ? now : ''; if (first === 'reader') first = 'books'; const given = !!first;
  const last = D.store.get(PAIR); const again = Array.isArray(last) && last.length === 2 && last.every((v) => list.includes(v)) && (!given || last[0] === first) ? last : null;
  const body = D.openSheet('Two pages side by side', '<p class="sheet-note" id="sp-ask"></p><div class="sp-list" id="sp-list"></div>');
  const go = (a, b) => { D.closeSheet(); D.store.set(PAIR, [a, b]); enter(a, b, 0.5, given ? cmd : null); };
  const draw = () => {
    body.querySelector('#sp-ask').textContent = first ? `${nameOf(first)} goes on the left. What goes on the right?` : 'What goes on the left?';
    const box = body.querySelector('#sp-list');
    box.innerHTML = `${again ? `<button type="button" class="btn sp-again" data-again>${D.icon('undo')}Same as last time: ${nameOf(again[0])} and ${nameOf(again[1])}</button>` : ''}${list.filter((v) => v !== first).map((v) => `<button type="button" class="sp-pick" data-v="${v}">${D.icon(iconOf(v))}<span>${nameOf(v)}</span></button>`).join('')}`;
    box.querySelector('[data-again]')?.addEventListener('click', () => go(...again));
    box.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { if (!first) { first = b.dataset.v; draw(); box.querySelector('button')?.focus({ preventScroll: true }); } else go(first, b.dataset.v); }));
  };
  draw();
}
export function init(deps) { D = deps; }
export const musicModule = () => { try { return music ? ask(music)?.music() : null; } catch { return null; } };
export const playing = () => hushOthers(null);
