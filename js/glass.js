// The Lair's glass look (css/glass.css), the parts that move. Loaded by js/light.js only when the glass look is on.
// 1. The room: the Horizon grid with a horizon, gently gliding forward like a floor under you. Everything is drawn
//    once; the rows across are moved by stretching them on the graphics chip, so nothing is redrawn while it moves. Scrolling
//    pushes you forward, opening another page glides you on a little, and with a mouse the room leans with it.
//    It runs as an animation the graphics chip plays by itself. On computers it keeps gliding while the page is on
//    screen; phones let it rest 45 seconds after the last touch (the owner's iPhone runs hot).
// 2. The dock: a white dot slides to the page that is open.
// 3. Pages rise into place; the top turns to glass once the page scrolls; a sheet can be pulled down to close.
// 4. A tick under the finger: Android vibrates; iPhone (iOS 18 or newer) gets the light tick its own switches make.
if (!document.body) await new Promise((r) => document.addEventListener('readystatechange', r, { once: true }));
import { openRoom } from './room-open.js?v=1';
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 640px), (max-height: 480px)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
// The Horizon homepage on a computer (Dec 2026: the lines move there too): the lines run to a point a little right of
// the middle, as its still grid did, full brightness, a soft shade behind the words, and no lean (the bubble is its mouse toy).
const homeDesk = document.body.dataset.fx === 'home' && mouse.matches;
const touch = matchMedia('(pointer: coarse)');

/* ---------------- 1. the room ---------------- */
// Drawn once, moved by the graphics chip. The rows across the floor sit at C·(R^(i+p) − 1) below the horizon, so moving
// forward by p is the same picture stretched by R^p from a point just above the horizon. Each frame only changes a
// stretch (no drawing at all), so it glides at the screen's full rate and costs next to nothing (Dec 2026: drawing the
// rows 30 times a second looked a little steppy). The brightness fade is a mask on a box that does not move, so a row
// keeps the right brightness wherever it is.
const world = document.createElement('div'); world.className = 'gl-world'; world.setAttribute('aria-hidden', 'true');
// The three drawings are made on canvases that stay off the page; the page shows still pictures of them (Dec 2026: a live
// canvas is handed to the screen again on every frame, about a quarter of the work per frame on the owner's work laptop; a picture is not).
const still = document.createElement('canvas'), glow = document.createElement('div'), fadeBox = document.createElement('div'), veil = document.createElement('div');
const pic = (cls) => { const i = new Image(); i.alt = ''; i.draggable = false; i.decoding = 'async'; i.className = cls; return i; };
const stillPic = pic('gl-still'), floorPic = pic('gl-rows'), ceilPic = pic('gl-rows');
const floorClip = document.createElement('div'), ceilClip = document.createElement('div');
const floorRows = document.createElement('canvas'), ceilRows = document.createElement('canvas');
glow.className = 'gl-glow'; fadeBox.className = 'gl-fade'; veil.className = 'gl-fade gl-veil'; floorClip.className = ceilClip.className = 'gl-clip';
floorClip.append(floorPic); ceilClip.append(ceilPic); fadeBox.append(floorClip, ceilClip);
world.append(fadeBox, veil, stillPic, glow);
const shade = document.createElement('div');                     // homepage: the lines step back behind the words on the left
if (homeDesk) { shade.style.cssText = 'position:absolute;left:24px;bottom:24px;pointer-events:none'; world.append(shade); }           // rows, then the veil that fades them, then the still lines on top
// one side of two pages (js/windows.js) is see-through: the room behind both is The Lair's own, so there is only one
const framed = root.dataset.framed;
if (!framed) document.body.prepend(world);
const sg = still.getContext('2d');

let W = 0, H = 0, dpr = 1, hy = 0, top = 0;
const R = 1.28, C = 17.9;                 // the rows: each gap 1.28 times the last, like the Horizon homepage
const SQ = Math.sqrt(R);
const night = () => root.getAttribute('data-light') !== 'day';
// Velvet (The Lair, Settings, Phone backup): the same room in a quiet grey with a breath of purple, fainter
const velvet = () => document.documentElement.hasAttribute('data-velvet');
const tone = () => velvet() ? (night() ? { rgb: '150,140,190', a: [0.34, 0.62, 0.24] } : { rgb: '70,62,110', a: [0.24, 0.5, 0.2] }) : night() ? { rgb: '64,176,240', a: [0.5, 0.95, 0.36] } : { rgb: '27,86,166', a: [0.3, 0.62, 0.24] };
const DIM = homeDesk ? 1 : 0.72;
let vx = 0;
function stops() { const t = hy / H; return [[0, 0], [Math.max(0, t - 0.05), 1], [Math.min(1, t + 0.03), 1], [1, 2]]; }
function paint() {
  const { rgb, a } = tone();
  // the lines that run to the horizon: they never move
  const f = sg.createLinearGradient(0, 0, 0, H);
  for (const [at, k] of stops()) f.addColorStop(at, `rgba(${rgb},${a[k] * DIM})`);
  sg.clearRect(0, 0, W, H);
  const spread = Math.max(W, 700) / 7;
  sg.beginPath();
  for (let n = -44; n <= 44; n++) {
    const ex = vx + (n + 0.5) * spread;
    const at = (y, from) => vx + (ex - vx) * Math.abs(y - from) / (H - hy);
    sg.moveTo(at(hy + 2, hy), hy + 2); sg.lineTo(at(H + 20, hy), H + 20);                 // the floor
    sg.moveTo(at(top - 2, top), top - 2); sg.lineTo(at(-20, top), -20);                   // the ceiling
  }
  sg.lineWidth = 1; sg.strokeStyle = f; sg.stroke();
  // The rows are drawn solid; a still veil in the room's own colour lies over them, thick where they should be faint, so
  // they end up exactly as bright as the lines above. (A mask did the same but cost a slower laptop about a third of
  // every frame, Dec 2026; the veil is a plain picture the graphics chip only lays on top.)
  let bg = getComputedStyle(root).backgroundColor;
  if (!bg || /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) bg = night() ? 'rgb(0, 0, 0)' : 'rgb(243, 241, 234)';
  const [r0, g0, b0] = (bg.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
  if (homeDesk) {
    const reach = Math.min(W * 0.62, 760);
    Object.assign(shade.style, { top: `${24 + hy + 14}px`, width: `${reach}px`, background: `linear-gradient(to right, rgba(${r0},${g0},${b0},.86), rgba(${r0},${g0},${b0},.62) 55%, rgba(${r0},${g0},${b0},0))` });
  }
  veil.style.background = `linear-gradient(to bottom, ${stops().map(([at, k]) => `rgba(${r0},${g0},${b0},${(1 - a[k] * DIM).toFixed(3)}) ${(at * 100).toFixed(2)}%`).join(', ')})`;
  for (const [cv, up] of [[floorRows, false], [ceilRows, true]]) {
    const g = cv.getContext('2d'), h = cv.height / dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, h); g.fillStyle = `rgb(${rgb})`;
    // drawn half a row along, so the stretch stays between 0.88 and 1.13 and the lines stay crisp
    for (let i = 0; ; i++) { const d = C * Math.pow(R, i + 0.5); if (d > h + 2) break; g.fillRect(0, (up ? h - d : d) - 0.5, W, 1); }
  }
  for (const [cv, im] of [[still, stillPic], [floorRows, floorPic], [ceilRows, ceilPic]]) show(cv, im);
}
// a drawing becomes the picture on the page once it is ready (the old one stays until then, so nothing blinks)
const urls = new Map();
function show(cv, im) {
  const n = (urls.get(im)?.n || 0) + 1; urls.set(im, { ...urls.get(im), n });
  cv.toBlob(async (b) => {
    if (!b || urls.get(im).n !== n) return;
    const u = URL.createObjectURL(b); const next = new Image(); next.src = u;
    try { await next.decode(); } catch {}
    if (urls.get(im).n !== n) { URL.revokeObjectURL(u); return; }
    const old = urls.get(im).url; im.src = u; urls.set(im, { n, url: u });
    if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
  });
}
function build() {
  W = innerWidth; H = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, W * H > 600000 ? 1.25 : 2);   // big screens: lighter pictures to move, the thin lines look the same
  hy = Math.round(H * (small.matches ? 0.17 : 0.24));
  vx = W * (homeDesk && !small.matches ? 0.6 : 0.5);
  top = hy - Math.round(H * 0.035);
  still.width = Math.round(W * dpr); still.height = Math.round(H * dpr); sg.setTransform(dpr, 0, 0, dpr, 0, 0);
  // floor: the clip starts at the horizon; the picture starts C above it (the point it stretches from)
  const fh = Math.ceil((H - hy + C) * 1.2 + 4);
  Object.assign(floorClip.style, { top: `${hy + 2}px`, height: `${H - hy - 2}px` });
  Object.assign(floorPic.style, { top: `${-C}px`, height: `${fh}px`, transformOrigin: '50% 0' });
  // ceiling: the same, upside down
  const ch = Math.ceil((top - 2 + C) * 1.2 + 4);
  Object.assign(ceilClip.style, { top: '0px', height: `${Math.max(0, top - 2)}px` });
  Object.assign(ceilPic.style, { top: `${top - 2 + C - ch}px`, height: `${ch}px`, transformOrigin: '50% 100%' });
  floorRows.width = ceilRows.width = Math.round(W * dpr);
  floorRows.height = Math.round(fh * dpr); ceilRows.height = Math.round(ch * dpr);
  glow.style.top = `${24 + (hy + top) / 2}px`;
  paint();
}
// The glide runs as an animation the graphics chip plays by itself, so it stays smooth even while The Lair is busy
// building a page (Dec 2026: opening Music or Photos made a frame-by-frame glide stutter). One loop = one row; the
// keyframes follow the stretch R^p closely enough that no one can tell. Pushes (scrolling, a new page) only change how
// fast it plays for a moment.
const DRIFT = 0.11;                                                     // rows a second when nobody touches anything
const ROW_MS = 1000 / DRIFT;
const REST = mouse.matches ? Infinity : 45000;                          // computers keep gliding while on screen; phones rest
const FRAMES = []; for (let k = 0; k <= 24; k++) FRAMES.push({ transform: `scale3d(1, ${(Math.pow(R, k / 24) / SQ).toFixed(5)}, 1)` });
let anims = [];
function start() {
  if (calm) { for (const c of [floorPic, ceilPic]) c.style.transform = `scale3d(1, ${(1 / SQ).toFixed(5)}, 1)`; return; }
  anims = [floorPic, ceilPic].map((c) => { const a = c.animate(FRAMES, { duration: ROW_MS, iterations: Infinity }); a.currentTime = ROW_MS * 2000; return a; }); // far from the start, so it can also play backwards
}
const setRate = (r) => { for (const a of anims) a.playbackRate = r; };

let extra = 0, gliding = false, lastG = 0;                              // rows still to cover faster than the drift
function glideFrame(now) {
  const dt = Math.max(0.001, Math.min(0.05, (now - lastG) / 1000)); lastG = now;
  const take = extra * (1 - Math.exp(-dt * 6)); extra -= take;
  setRate(1 + take / (DRIFT * dt));
  if (Math.abs(extra) > 0.003) requestAnimationFrame(glideFrame); else { extra = 0; gliding = false; setRate(1); }
}
const glide = (rowsAhead) => {
  if (calm || !anims.length) return;
  extra = Math.max(-3, Math.min(3, extra + rowsAhead)); wake();
  if (!gliding) { gliding = true; lastG = performance.now(); requestAnimationFrame(glideFrame); }
};

let lean = 0, leanY = 0, leanGoal = 0, leanGoalY = 0, leaning = false, lastL = 0;
function leanFrame(now) {
  const dt = Math.min(0.05, (now - lastL) / 1000); lastL = now;
  lean += (leanGoal - lean) * (1 - Math.exp(-dt * 5)); leanY += (leanGoalY - leanY) * (1 - Math.exp(-dt * 5));
  world.style.transform = `translate3d(${lean.toFixed(2)}px, ${leanY.toFixed(2)}px, 0)`;
  if (Math.abs(leanGoal - lean) > 0.05 || Math.abs(leanGoalY - leanY) > 0.05) requestAnimationFrame(leanFrame); else leaning = false;
}

let resting = false, restTimer = 0;
function wake() {
  if (calm) return;
  if (resting) { resting = false; for (const a of anims) a.play(); world.classList.remove('idle'); }
  const rest = place === 'stars' ? 45000 : REST; clearTimeout(restTimer); // on a computer the stars cost a little more than the grid, so they rest there too; their drift is too slow to miss
  if (rest !== Infinity) { restTimer = setTimeout(() => { resting = true; for (const a of anims) a.pause(); world.classList.add('idle'); }, rest); }
}

// Another place than the grid (js/places.js, 22 Dec 2026): loaded only when one is chosen on this device. It hands
// back its moving pictures, and everything below (pushes, resting, the lean) treats them exactly like the grid's rows.
const home = document.body.dataset.fx === 'home'; const own = [fadeBox, veil, stillPic, glow];
const wanted = () => { try { const k = localStorage.getItem('lair.place'); return !home && ['dunes', 'sea', 'stars'].includes(k) ? k : 'grid'; } catch { return 'grid'; } };
let place = wanted(); let scene = null; let placeN = 0;
async function usePlace(opening) {
  const n = ++placeN; place = wanted(); let next = null;
  if (place !== 'grid') {
    try { const m = await import('./places.js?v=1'); if (n !== placeN) return; next = m.make(place, world, { night: night(), calm }); if (!opening) for (const el of next.els) el.style.visibility = 'hidden'; await next.ready; } catch { next = null; }
    if (n !== placeN) { next?.end(); return; }
  }
  scene?.end(); for (const a of anims) a.cancel(); anims = []; scene = next;
  for (const el of own) el.style.display = next ? 'none' : '';
  if (next) { for (const el of next.els) el.style.visibility = ''; anims = next.anims; } else { build(); start(); }
  if (resting) for (const a of anims) a.pause(); else { setRate(1); wake(); }
  if (opening) openRoom({ els: next ? next.els : own, hy: next ? next.hy : hy, night: night() });
  else if (!calm) world.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
}
if (!framed && place === 'grid') { build(); start(); }
// for the homepage's bubble (js/horizon-fx.js): where the room is and how far the rows have moved, so the bent lines
// inside the bubble match the moving ones around it
if (homeDesk) window.__room = {
  world, C, R, SQ,
  geo: () => ({ W, H, hy, top, vx }),
  phase: () => { const a = anims[0]; if (!a) return 0; const t = a.currentTime || 0; return (((t % ROW_MS) + ROW_MS) % ROW_MS) / ROW_MS; },
};
if (!framed && place === 'grid') openRoom({ els: own, hy, night: night() });   // the room opens out of the horizon each time the page loads
setTimeout(() => glide(1.6), 250);                                        // and rushes forward a little as it does
let rs = 0; let rw = innerWidth; let rh = innerHeight;
addEventListener('resize', () => {
  if (framed) return;
  if (place === 'grid') { cancelAnimationFrame(rs); rs = requestAnimationFrame(build); return; }
  if (innerWidth === rw && Math.abs(innerHeight - rh) < 120) return; // a phone's address bar coming and going is not worth drawing again
  clearTimeout(rs); rs = setTimeout(() => { rw = innerWidth; rh = innerHeight; usePlace(); }, 250);
});
if (!framed && !home) { if (place !== 'grid') { for (const el of own) el.style.display = 'none'; usePlace(true); } addEventListener('lair-place', () => usePlace()); addEventListener('storage', (e) => { if (e.key === 'lair.place') usePlace(); }); }
if (!framed) new MutationObserver(() => (place === 'grid' ? paint() : usePlace())).observe(root, { attributes: true, attributeFilter: ['data-light'] });
if (calm) world.classList.add('idle');
else {
  for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(t, wake, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  let sy = scrollY;
  addEventListener('scroll', () => {
    const d = scrollY - sy; sy = scrollY;
    if (Math.abs(d) < 160) glide(d * 0.0025);                           // a jump (a page opening at its top) is not a push backwards
  }, { passive: true });
  if (!homeDesk) addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !mouse.matches) return;
    leanGoal = (0.5 - e.clientX / W) * 18; leanGoalY = (0.5 - e.clientY / H) * 10;
    if (!leaning) { leaning = true; lastL = performance.now(); requestAnimationFrame(leanFrame); }
  }, { passive: true });
  wake();
}

// Light on the glass (23 Dec 2026): with a mouse, the panel under it catches a soft light (css/glass.css paints it from
// --mx and --my). One panel at a time and only those two numbers change, at most once a frame. Never on touch screens.
if (mouse.matches && !calm) {
  let lit = null, mx = 0, my = 0, due = false;
  const dark = () => { if (lit) { lit.style.removeProperty('--mx'); lit.style.removeProperty('--my'); lit = null; } };
  const light = () => { due = false; if (!lit) return; const r = lit.getBoundingClientRect(); lit.style.setProperty('--mx', `${Math.round(mx - r.left)}px`); lit.style.setProperty('--my', `${Math.round(my - r.top)}px`); };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !root.hasAttribute('data-velvet')) return;
    const p = e.target instanceof Element ? e.target.closest('.card, .group, .pc-jobs') : null;
    if (p !== lit) { dark(); lit = p; }
    if (!lit) return;
    mx = e.clientX; my = e.clientY;
    if (!due) { due = true; requestAnimationFrame(light); }
  }, { passive: true });
  root.addEventListener('pointerleave', dark);
}

/* ---------------- 4. ticks ---------------- */
// Six kinds, so the hand can tell them apart (24 Dec 2026): tap (anything pressed), pick (a choice changed: a switch, a
// section, a page in the dock), hold (a long press took), edge (a pull passed the point where letting go does something),
// ok (it worked) and warn (it did not). Android buzzes each for a different length or rhythm. An iPhone can only tick
// (Safari's own switch tick, iOS 18 and newer), so there ok is two ticks and warn three. Other scripts reach it as
// window.lairHaptic(kind); without the glass look they keep their own short buzz.
const BUZZ = { tap: 7, pick: 11, hold: 18, edge: 12, ok: [9, 70, 14], warn: [14, 60, 14, 60, 20] };
const TIMES = { ok: 2, warn: 3 };
let tickAt = 0, sw = null, again = 0;
function flip() {
  // iPhone: Safari lets a page flip one of its own switches, and the phone ticks for it
  if (!sw) {
    sw = document.createElement('label'); sw.setAttribute('aria-hidden', 'true'); sw.style.display = 'none';
    const box = document.createElement('input'); box.type = 'checkbox'; box.setAttribute('switch', ''); box.tabIndex = -1;
    sw.append(box);
    for (const el of [sw, box]) for (const t of ['click', 'change', 'input']) el.addEventListener(t, (e) => e.stopPropagation());
    document.head.append(sw);
  }
  sw.click();
}
function tick(kind = 'tap') {
  if (document.hidden) return;
  const now = performance.now(); const since = now - tickAt; const many = TIMES[kind] || 1;
  if (many === 1 && since < 45) return;
  tickAt = now;
  if (navigator.vibrate) { try { navigator.vibrate(BUZZ[kind] || BUZZ.tap); } catch {} return; }
  if (!touch.matches) return;
  clearTimeout(again);
  let left = since < 220 ? many - 1 : many;                          // the tap that led to it already gave the first tick
  const next = () => { if (left-- > 0) { flip(); if (left > 0) again = setTimeout(next, 95); } };
  next();
}
window.lairHaptic = tick;
const TICKS = 'button, a[href], [role="button"], label, summary, select, input[type=checkbox], input[type=radio], .app, .tile';
const PICKS = 'input[type=checkbox], input[type=radio], select, .tab, .seg, .chip, .pill-btn, [role="switch"], [role="tab"], [role="radio"]';
document.addEventListener('click', (e) => {
  if (!e.isTrusted || (sw && sw.contains(e.target))) return;
  const el = e.target.closest && e.target.closest(TICKS);
  if (el && !el.disabled && el.getAttribute('aria-disabled') !== 'true') tick(el.matches(PICKS) ? 'pick' : 'tap');
}, true);

/* ---------------- 5. a press: the lean, and the light under the finger ---------------- */
// A tile or a card that is a button leans toward the spot that was pressed (css/glass.css turns it by --rx and --ry while it
// is held): two numbers written once per press. Big cards lean less, so their edges travel about as far as a tile's.
if (!calm) addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || !root.hasAttribute('data-velvet') || !(e.target instanceof Element)) return;
  const el = e.target.closest('.tile, button.card, a.card'); if (!el) return;
  const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
  const most = 7 * Math.min(1, 170 / Math.max(r.width, r.height));
  el.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width - 0.5) * most).toFixed(2)}deg`);
  el.style.setProperty('--rx', `${((0.5 - (e.clientY - r.top) / r.height) * most).toFixed(2)}deg`);
}, { passive: true, capture: true });
// On touch screens a soft light sits on the glass under the finger and fades when it lifts. One floating piece for the whole
// page, cut to the panel being touched; only its place and its opacity change. A mouse has the light on the rim instead.
if (!calm) {
  let box = null, dot = null, lit = false, at = null, fx = 0, fy = 0, due = false;
  const put = () => { due = false; if (lit) dot.style.transform = `translate3d(${Math.round(fx - at.left)}px, ${Math.round(fy - at.top)}px, 0)`; };
  const fade = (from, to, ms) => { for (const a of box.getAnimations()) a.cancel(); box.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); };
  const out = (ms) => { if (!lit) return; lit = false; fade(1, 0, ms); };
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.isPrimary || !root.hasAttribute('data-velvet') || !(e.target instanceof Element)) return;
    const p = e.target.closest('.card, .group, .pc-jobs, .sheet-group, .kv-group'); if (!p) return;
    if (!box) { box = document.createElement('div'); box.className = 'gl-touch'; box.setAttribute('aria-hidden', 'true'); dot = document.createElement('i'); box.append(dot); document.body.append(box); }
    at = p.getBoundingClientRect(); const st = box.style;
    st.left = `${at.left}px`; st.top = `${at.top}px`; st.width = `${at.width}px`; st.height = `${at.height}px`;
    st.borderRadius = getComputedStyle(p).borderRadius; st.zIndex = p.closest('.overlay') ? '70' : '34';
    fx = e.clientX; fy = e.clientY; lit = true; put(); fade(0, 1, 90);
  }, { passive: true, capture: true });
  addEventListener('pointermove', (e) => {
    if (!lit || e.pointerType === 'mouse') return;
    fx = e.clientX; fy = e.clientY; if (!due) { due = true; requestAnimationFrame(put); }
  }, { passive: true, capture: true });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (e.pointerType !== 'mouse') out(460); }, { passive: true, capture: true });
  addEventListener('scroll', () => out(160), { passive: true, capture: true });   // the panel moves away under it
  addEventListener('lair-view', () => { lit = false; if (box) fade(0, 0, 1); });   // another page opened: no light left behind on it
}

/* ---------------- 2. the dock's dot ---------------- */
const tabs = document.querySelector('.tabbar .tabs');
if (tabs) {
  const dot = document.createElement('span'); dot.className = 'gl-dot'; dot.setAttribute('aria-hidden', 'true');
  tabs.prepend(dot);
  let placed = false, wasX = null;
  const place = () => {
    const t = tabs.querySelector('.tab.active');
    if (!t || !t.offsetParent) { dot.style.opacity = '0'; return; }
    if (!placed) dot.style.transition = 'none';
    dot.style.transform = `translate(${t.offsetLeft}px, ${t.offsetTop}px)`; dot.style.opacity = '1';
    // it stretches along the way and comes back round, the further the longer
    if (placed && !calm && wasX !== null && wasX !== t.offsetLeft) {
      const far = Math.min(1, Math.abs(t.offsetLeft - wasX) / 160);
      dot.animate([{ scale: '1 1' }, { scale: `${(1 + 0.26 * far).toFixed(3)} ${(1 - 0.12 * far).toFixed(3)}`, offset: 0.32 }, { scale: '1 1' }], { duration: 440, easing: 'ease-out' });
    }
    wasX = t.offsetLeft;
    if (!placed) { void dot.offsetWidth; dot.style.transition = ''; placed = true; }
  };
  new MutationObserver(place).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class'] });
  new ResizeObserver(place).observe(tabs);
  place();
  root.classList.add('gl-ready');
}

/* ---------------- 3. pages, the top, sheets ---------------- */
let first = true;
function enter(v) {
  v.classList.remove('gl-enter'); void v.offsetWidth; v.classList.add('gl-enter');
  clearTimeout(v.glTimer); v.glTimer = setTimeout(() => v.classList.remove('gl-enter'), 1100);
  if (first && v.id === 'view-home') { first = false; root.classList.add('gl-first'); setTimeout(() => root.classList.remove('gl-first'), 2200); }
}
if (!calm) {
  const seen = new MutationObserver((list) => {
    for (const m of list) {
      const v = m.target;
      if (v.classList.contains('active') && !/\bactive\b/.test(m.oldValue || '')) { enter(v); glide(0.45); }
    }
  });
  document.querySelectorAll('.view').forEach((v) => seen.observe(v, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }));
  // signing in shows Home: let it rise too
  new MutationObserver((list) => {
    for (const m of list) if (/signed-out|auth-pending/.test(m.oldValue || '') && !document.body.classList.contains('signed-out') && !document.body.classList.contains('auth-pending')) {
      const v = document.querySelector('.view.active'); if (v) enter(v);
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
}
const menu = document.getElementById('sheet');
if (menu && !calm) new MutationObserver((list) => {
  for (const m of list) if (menu.classList.contains('active') && !/\bactive\b/.test(m.oldValue || '')) {
    menu.classList.add('gl-open'); clearTimeout(menu.glTimer); menu.glTimer = setTimeout(() => menu.classList.remove('gl-open'), 700);
  }
}).observe(menu, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
const scrolled = () => document.body.classList.toggle('gl-scrolled', scrollY > 6);
addEventListener('scroll', scrolled, { passive: true }); scrolled();

// pull a sheet down to close it (only from its top, so lists inside it still scroll)
const sheet = document.querySelector('#sheet .sheet'), cancel = document.getElementById('sheet-cancel');
if (sheet && cancel) {
  let y0 = null, dy = 0, t0 = 0, drag = false, past = false;
  sheet.addEventListener('touchstart', (e) => {
    y0 = sheet.scrollTop > 0 || e.touches.length > 1 ? null : e.touches[0].clientY; dy = 0; drag = false; past = false; t0 = performance.now();
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    const d = e.touches[0].clientY - y0;
    if (!drag) {
      if (d > 8 && sheet.scrollTop <= 0) { drag = true; sheet.style.transition = 'none'; y0 += 8; }
      else { if (d < -4) y0 = null; return; }
    }
    dy = Math.max(0, e.touches[0].clientY - y0);
    if ((dy > 110) !== past) { past = !past; tick('edge'); }
    sheet.style.transform = `translateY(${dy}px)`;
    e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (!drag) { y0 = null; return; }
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    sheet.style.transition = ''; sheet.style.transform = '';
    if (dy > 110 || (fast && dy > 40)) { if (!past) tick('edge'); cancel.click(); }
    y0 = null; drag = false;
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
}

/* ---------------- 6. the phone's movement: the shine on Home's tiles and cards ---------------- */
// A soft light sits on every Home tile and card and slides across it as the phone tilts (js/tilt.js reads the phone, about ten
// times a second). Only while Home is the open page, in the Velvet look, on a
// touch screen. The light is not drawn at all until the phone has actually been read.
if (touch.matches && !calm && root.hasAttribute('data-velvet') && document.getElementById('view-home')) {
  import('./tilt.js?v=1').then((t) => {
    if (!t.can) return;
    const home = document.getElementById('view-home'); let stop = null; let tiles = []; let runs = [];
    // Each light is slid by an animation of its own on the graphics chip, from where it is now to the new spot. Nothing
    // in the page's styles changes, so nothing is worked out again for the words and pictures inside a card.
    const GLIDE = 300; let from = [0, 0], to = [0, 0], t0 = 0;
    const paint = (x, y) => {
      root.classList.add('gl-tilt');
      const now = performance.now(); const k = Math.min(1, (now - t0) / GLIDE);
      from = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]; to = [x * 30, y * 24]; t0 = now;
      const frames = [{ transform: `translate3d(${from[0].toFixed(2)}%, ${from[1].toFixed(2)}%, 0)` }, { transform: `translate3d(${to[0].toFixed(2)}%, ${to[1].toFixed(2)}%, 0)` }];
      const old = runs; runs = [];
      for (const el of tiles) { if (el.offsetParent) try { runs.push(el.animate(frames, { pseudoElement: '::before', duration: GLIDE, easing: 'linear', fill: 'forwards' })); } catch { /* an older browser: the light stays in the middle */ } }
      for (const a of old) a.cancel();
    };
    const sync = () => {
      const on = home.classList.contains('active') && !document.body.classList.contains('signed-out') && t.wanted();
      if (on && !stop) { tiles = [...home.querySelectorAll('.tile, .card')]; stop = t.watch(paint); }
      else if (!on && stop) { stop(); stop = null; root.classList.remove('gl-tilt'); for (const a of runs) a.cancel(); runs = []; tiles = []; from = [0, 0]; to = [0, 0]; }
    };
    const look = new MutationObserver(sync); // Home opening or closing, signing in or out
    look.observe(home, { attributes: true, attributeFilter: ['class'] }); look.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    sync();
  }).catch(() => {});
}
