// A walk through the photographs (walk.html, css/walk.css). The room is drawn with the browser's own 3D: every
// photograph is a flat piece placed in space, and one transform on the whole room is the viewer walking. Two rooms to
// compare: a round room walked along its wall, and a hall walked down its middle. A press steps up to a photograph.
// The photographs are the ones the homepage already shows (the helper's /public/site); only those near the viewer are
// fetched, and nothing is drawn while nothing moves.
const query = new URLSearchParams(location.search);
// (When trying the page on this computer, ?edge= can point it at a stand-in helper. Ignored on the real site.)
const EDGE = (['localhost', '127.0.0.1'].includes(location.hostname) && query.get('edge')) || 'https://api.ibadhasan.com';
const $ = (id) => document.getElementById(id);
// The name at the top goes home. Someone who walked in from the Horizon homepage goes back to that look, even if they
// were only trying it for one visit.
try { if (new URL(document.referrer).origin === location.origin && /^\/horizon(\.html)?$/.test(new URL(document.referrer).pathname)) $('home').href = '/horizon'; } catch (e) { /* opened directly */ }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window: not kept */ } };
const recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const stage = $('stage'); const world = $('world');
// sizes in the room's own units (one unit is one pixel when a thing is exactly as far away as the eye's distance P)
const H0 = 640, W0 = 640;          // the largest a photograph hangs: upright and lying ones get the same room
const SLOT = 800;                  // wall given to each one in the round room
const GAP = 760, SIDE = 540, TURN = 38 * Math.PI / 180; // the hall: steps between panels, how far to each side, how much they face the walker
let photos = [];                   // { src, note }
let frames = [];                   // { el, img, cap, x, z, a, w, h, asked, shown, op }
let room = (query.get('room') || recall('walk.room')) === 'hall' ? 'hall' : 'round';
let labels = recall('walk.labels') !== '0';
let loop = false;                  // the round room closes on itself when there are enough photographs
let TH = 0, R = 0;                 // the round room: angle between neighbours, and its radius
let WEAVE = 0, WYAW = 0;           // the hall on a narrow screen: the walker crosses over to each photograph in turn
let vw = 0, vh = 0, P = 1000, D = 1400; // the eye's distance, and how far the viewer stands from the wall
let p = 0, tp = 0;                 // where the viewer is (in photographs), and where they are going
let f = 0, tf = 0;                 // stepped up to a photograph: 0 no, 1 yes
let raf = 0, last = 0, settle = 0, heard = 0;
const LIFT = 46;                   // how far the photographs hang above the floor (their mirror picture starts twice that below)
// Arriving through the homepage's camera move (js/camera.js, and the note at the top of walk.html): the viewer starts
// BACK behind the usual place with the photographs not yet lit, and arrive() below closes both. Otherwise 0 and 1.
const BACK = 900;                  // the same number as BACK in js/camera.js, whose seam() repeats the sums of measure() and draw()
let back = 0, lit = 1, came = false;

// ---------------- the room ----------------
function measure() {
  vw = stage.clientWidth || innerWidth; vh = stage.clientHeight || innerHeight;
  P = clamp(vh * 1.15, 720, 1500); stage.style.perspective = `${P}px`;
  D = P / Math.min((0.56 * vh) / H0, (0.8 * vw) / 560);
  // a hall wider than the screen: stand nearer the side being looked at, so that photograph is in view
  const s = P / (D * 0.95); const room = Math.max(0, vw / 2 - 240 * Math.cos(TURN) * s - 16);
  WEAVE = Math.max(0, SIDE - room / s); WYAW = 0.2 * TURN * (WEAVE / SIDE);
}
function lay() {
  const n = photos.length;
  loop = room === 'round' && n >= 18;
  TH = (2 * Math.PI) / Math.max(n, 18); R = SLOT / TH;
  document.body.dataset.room = room;
  document.documentElement.style.setProperty('--drop', `${LIFT}px`);
  frames.forEach((fr, i) => {
    if (room === 'round') { const ph = i * TH; fr.x = R * Math.sin(ph); fr.z = -R * Math.cos(ph); fr.a = -ph; }
    else { const right = i % 2 === 1; fr.x = right ? SIDE : -SIDE; fr.z = -i * GAP; fr.a = right ? -TURN : TURN; }
    fr.el.style.transform = `translate3d(${fr.x.toFixed(1)}px, 0, ${fr.z.toFixed(1)}px) rotateY(${fr.a.toFixed(5)}rad)`;
  });
}
function size(fr, ratio) {
  let w = H0 * ratio, h = H0; if (w > W0) { w = W0; h = W0 / ratio; }
  fr.w = w; fr.h = h;
  Object.assign(fr.el.style, { width: `${w.toFixed(1)}px`, height: `${h.toFixed(1)}px`, left: `${(-w / 2).toFixed(1)}px`, top: `${(-h / 2).toFixed(1)}px` });
}
const wrap = (i) => { const n = photos.length; return ((i % n) + n) % n; };
// how far photograph i is from where the viewer stands, the short way round
const away = (i, at) => { let d = i - at; if (loop) { const n = photos.length; d = ((d % n) + n + n / 2) % n - n / 2; } return d; };
// how far back to stand so photograph i fills the screen
const near = (i) => { const fr = frames[wrap(i)]; return P / Math.min((0.8 * vh) / fr.h, (0.92 * vw) / fr.w); };

// where the viewer stands and which way they face: walking (at), and stepped up to a photograph
function walking(at) {
  if (room === 'round') { const ph = at * TH; const r = R - D; return { x: r * Math.sin(ph), z: -r * Math.cos(ph), yaw: -ph, far: D }; }
  const c = Math.cos(Math.PI * at); // -1 beside a photograph on the right, 1 beside one on the left
  return { x: -c * WEAVE, z: -at * GAP + D * 0.95, yaw: c * WYAW, far: D };
}
function before(i) {
  const fr = frames[wrap(i)]; const d = near(i);
  if (room === 'round') { const ph = i * TH; const r = R - d; return { x: r * Math.sin(ph), z: -r * Math.cos(ph), yaw: -ph, far: d }; }
  const ix = clamp(i, 0, frames.length - 1); const g = frames[ix];
  return { x: g.x + Math.sin(g.a) * d, z: g.z + Math.cos(g.a) * d, yaw: g.a, far: d };
}
function stepped(at) {
  const a = Math.floor(at); const t = smooth(at - a);
  if (!t) return before(a);
  const A = before(a), B = before(a + 1);
  return { x: mix(A.x, B.x, t), z: mix(A.z, B.z, t), yaw: mix(A.yaw, B.yaw, t), far: mix(A.far, B.far, t) };
}

function draw() {
  if (!frames.length) return;
  const A = walking(p); const k = smooth(clamp(f, 0, 1));
  const B = k ? stepped(p) : A;
  const cx = mix(A.x, B.x, k), cz = mix(A.z, B.z, k), yaw = mix(A.yaw, B.yaw, k), far = mix(A.far, B.far, k);
  world.style.transform = `translateZ(${P - back}px) rotateY(${(-yaw).toFixed(5)}rad) translate3d(${(-cx).toFixed(1)}px, 0, ${(-cz).toFixed(1)}px)`;
  // where the wall meets the floor on the screen (the hall's floor runs to the horizon)
  stage.style.setProperty('--fl', room === 'round' ? `${Math.min(vh, vh * 0.45 + ((H0 / 2 + LIFT) * P) / (far + back)).toFixed(0)}px` : '45%');
  const cur = Math.round(p); const ahead = room === 'round' ? 4.3 : 9; const behind = room === 'round' ? 4.3 : 0.62;
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i]; const d = away(i, p);
    const show = d > -behind && d < ahead;
    if (show !== fr.shown) { fr.shown = show; fr.el.hidden = !show; }
    if (!show) continue;
    if (!fr.asked && d > -behind + 0.4 && d < ahead - 0.3) ask(fr, i);
    // further away is fainter, like a room's far end; stepped up, the others step back
    let op = room === 'round' ? clamp(ahead - Math.abs(d), 0, 1) : clamp((ahead - d) / 2.5, 0, 1) * clamp((d + behind) / 0.4, 0, 1);
    if (k && away(i, cur) !== 0) op *= 1 - 0.8 * k;
    op = Math.round(op * lit * 50) / 50;
    if (op !== fr.op) { fr.op = op; fr.el.style.opacity = op; }
  }
  const n = photos.length; const at = wrap(cur);
  if (draw.at !== at) {
    draw.at = at;
    $('count').innerHTML = `${String(at + 1).padStart(2, '0')} <span>/ ${String(n).padStart(2, '0')}</span>`;
    if (!loop) { $('b-prev').disabled = at <= 0; $('b-next').disabled = at >= n - 1; }
  }
}
function ask(fr, i) {
  fr.asked = true; const ph = photos[i];
  fr.img.addEventListener('load', () => { if (fr.img.naturalWidth) { size(fr, fr.img.naturalWidth / fr.img.naturalHeight); fr.el.classList.add('on'); if (!raf) draw(); } }, { once: true });
  fr.img.src = ph.src;
}

// ---------------- walking ----------------
function tick(t) {
  const dt = last ? clamp(t - last, 1, 50) : 16; last = t;
  const e = calm ? 1 : 1 - Math.exp(-dt / 170);
  p += (tp - p) * e; if (Math.abs(tp - p) < 0.0015) p = tp;
  f += (tf - f) * (calm ? 1 : 1 - Math.exp(-dt / 150)); if (Math.abs(tf - f) < 0.002) f = tf;
  draw();
  if (p === tp && f === tf) { raf = 0; last = 0; if (loop) { const n = photos.length; const base = Math.floor(p / n) * n; p -= base; tp -= base; } return; }
  raf = requestAnimationFrame(tick);
}
const run = () => { if (!raf) raf = requestAnimationFrame(tick); };
const bound = (v) => (loop ? v : clamp(v, 0, Math.max(0, photos.length - 1)));
function go(to, quiet) { tp = bound(to); if (!quiet) $('hint').classList.add('gone'); run(); }
const rest = () => { clearTimeout(settle); settle = setTimeout(() => go(Math.round(tp), true), 150); };
const step = (by) => { clearTimeout(settle); go(Math.round(tp) + by); };
function upTo(i, on) { tf = on ? 1 : 0; if (on) tp = bound(p + away(i, p)); document.body.classList.toggle('stepped', !!on); run(); }

stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey) return;
  const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX; const px = e.deltaMode === 1 ? d * 40 : d;
  const gap = e.timeStamp - heard; heard = e.timeStamp;
  if (gap > 70 && (e.deltaMode === 1 || Math.abs(px) >= 80)) { step(Math.sign(px)); return; } // a wheel's notch: one photograph
  go(tp + px / 420); rest(); // a touchpad: as far as the fingers go, then to the nearest
}, { passive: false });

// a drag with a finger or the mouse; a press that did not move is a press on a photograph
let hold = null;
stage.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  hold = { id: e.pointerId, x: e.clientX, y: e.clientY, from: tp, moved: false, t: performance.now(), lx: e.clientX, ly: e.clientY, v: 0, target: e.target };
  clearTimeout(settle);
});
stage.addEventListener('pointermove', (e) => {
  if (!hold || e.pointerId !== hold.id) return;
  const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
  if (!hold.moved) { if (Math.hypot(dx, dy) < 8) return; hold.moved = true; hold.wide = Math.abs(dx) >= Math.abs(dy); stage.classList.add('dragging'); try { stage.setPointerCapture(e.pointerId); } catch (err) { /* gone already */ } }
  const now = performance.now(); const along = hold.wide ? -dx / (vw * 0.55) : -dy / (vh * 0.5);
  const moved = hold.wide ? -(e.clientX - hold.lx) / (vw * 0.55) : -(e.clientY - hold.ly) / (vh * 0.5);
  hold.v = mix(hold.v, moved / Math.max(1, now - hold.t), 0.5); hold.t = now; hold.lx = e.clientX; hold.ly = e.clientY;
  go(hold.from + along);
});
const drop = (e) => {
  if (!hold || e.pointerId !== hold.id) return;
  const h = hold; hold = null; stage.classList.remove('dragging');
  if (h.moved) { go(Math.round(tp + clamp(h.v * 220, -2.4, 2.4)), true); return; }
  if (e.type !== 'pointerup') return;
  const el = h.target.closest?.('.wk-f'); if (!el) { if (tf) upTo(0, false); return; }
  const i = Number(el.dataset.i); const here = Math.abs(away(i, p)) < 0.5;
  if (tf) { if (here) upTo(i, false); else go(p + away(i, p)); return; }
  if (here) upTo(i, true); else go(p + away(i, p));
};
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('list').hidden) { if (e.key === 'Escape') listShow(false); return; }
  const k = e.key;
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.target.closest('button'))) { e.preventDefault(); step(1); }
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); step(-1); }
  else if (k === 'Home' && !loop) { e.preventDefault(); go(0); }
  else if (k === 'End' && !loop) { e.preventDefault(); go(photos.length - 1); }
  else if (k === 'Enter' && !e.target.closest('button, a')) upTo(Math.round(p), !tf);
  else if (k === 'Escape' && tf) upTo(0, false);
});
$('b-prev').addEventListener('click', () => step(-1));
$('b-next').addEventListener('click', () => step(1));

// ---------------- the words around the room ----------------
function paintNav() {
  $('b-round').classList.toggle('on', room === 'round'); $('b-hall').classList.toggle('on', room === 'hall');
  $('b-labels').classList.toggle('on', labels); document.body.classList.toggle('no-labels', !labels);
  $('b-light').textContent = document.documentElement.dataset.light === 'day' ? 'Night' : 'Day';
}
function setRoom(r) {
  if (r === room) return;
  room = r; keep('walk.room', r);
  const at = wrap(Math.round(p)); p = tp = at; f = tf = 0; document.body.classList.remove('stepped');
  frames.forEach((fr) => { fr.shown = null; fr.op = null; }); draw.at = null;
  lay(); paintNav(); draw(); $('b-prev').disabled = $('b-next').disabled = false; draw.at = null; draw();
}
$('b-round').addEventListener('click', () => setRoom('round'));
$('b-hall').addEventListener('click', () => setRoom('hall'));
$('b-labels').addEventListener('click', () => { labels = !labels; keep('walk.labels', labels ? '1' : '0'); paintNav(); });
$('b-light').addEventListener('click', () => {
  const to = document.documentElement.dataset.light === 'day' ? 'night' : 'day';
  document.documentElement.dataset.light = to; keep('os.light', to);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', to === 'day' ? '#f1f0ec' : '#000000'); paintNav();
});
function listShow(on) {
  const list = $('list');
  if (on && !$('grid').childElementCount) {
    $('grid').innerHTML = photos.map((ph, i) => `<button type="button" data-i="${i}" aria-label="Photograph ${i + 1}${ph.note ? `, ${esc(ph.note)}` : ''}"><img loading="lazy" decoding="async" src="${esc(ph.src)}" alt=""><small>${String(i + 1).padStart(2, '0')}${ph.note ? ` · ${esc(ph.note)}` : ''}</small></button>`).join('');
  }
  list.hidden = !on; $('b-list').classList.toggle('on', on);
  if (on) $('b-close').focus();
}
$('b-list').addEventListener('click', () => listShow(true));
$('b-close').addEventListener('click', () => listShow(false));
$('grid').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  const i = Number(b.dataset.i); listShow(false); p = tp = i; f = 0; draw(); upTo(i, true);
});
addEventListener('resize', () => { measure(); draw(); });

// ---------------- the photographs ----------------
function hang(list) {
  photos = list; world.textContent = ''; frames = [];
  const msg = $('msg');
  if (!photos.length) { document.documentElement.removeAttribute('data-cam'); msg.textContent = 'No photographs are on show right now.'; msg.hidden = false; $('count').textContent = ''; return; }
  msg.hidden = true;
  photos.forEach((ph, i) => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'wk-f'; el.dataset.i = i; el.hidden = true; el.tabIndex = -1;
    el.setAttribute('aria-label', `Photograph ${i + 1}${ph.note ? `, ${ph.note}` : ''}`);
    const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false;
    const cap = document.createElement('p'); cap.className = 'wk-cap'; cap.innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b>${esc(ph.note || '')}`;
    el.append(img, cap); world.append(el);
    const fr = { el, img, cap, x: 0, z: 0, a: 0, w: W0, h: H0, asked: false, shown: null, op: null };
    size(fr, 0.75); frames.push(fr);
  });
  const start = Number(query.get('at')); p = tp = Number.isFinite(start) && start >= 1 ? clamp(Math.round(start) - 1, 0, photos.length - 1) : 0;
  measure(); lay(); paintNav(); arrive(); draw.at = null; draw();
}
// The rest of the homepage's move, once, when the photographs are hung: the viewer comes the last stretch forward (in
// the round room the floor line glides on from where the homepage left it), and the photographs light up on the way.
// Only the viewer's distance changes, inside draw(); walking, keys and presses work all the while.
function arrive() {
  const root = document.documentElement;
  if (came || !root.hasAttribute('data-cam')) return; came = true;
  // the words fade in by themselves (css/walk.css); the mark comes off when that and the line's fading are over
  const done = () => { back = 0; lit = 1; setTimeout(() => root.removeAttribute('data-cam'), Math.max(0, 1200 - performance.now())); };
  if (calm) { done(); return; }
  back = BACK; lit = 0; let t0 = 0;
  const frame = (t) => {
    try {
      if (!t0) t0 = t; const u = clamp((t - t0) / 900, 0, 1);
      // a soft start (the homepage's move ended at rest), then slowing to a stop
      back = BACK * Math.pow(1 - Math.pow(u, 1.4), 3); lit = clamp(u / 0.6, 0, 1);
      if (u >= 1) done();
      draw(); if (u < 1) requestAnimationFrame(frame);
    } catch (e) { done(); }
  };
  requestAnimationFrame(frame);
}
const tidy = (data) => (Array.isArray(data?.exhibition) ? data.exhibition : [])
  .filter((x) => x && typeof x.url === 'string' && x.url.startsWith('/'))
  .map((x) => ({ src: EDGE + x.url, note: typeof x.date === 'string' ? x.date.slice(0, 40) : '' }));
const same = (a, b) => a.length === b.length && a.every((x, i) => x.src === b[i].src);

paintNav(); measure();
// the list from the last visit shows at once; the helper's answer replaces it only if something changed
let had = []; try { had = JSON.parse(recall('walk.list') || '[]').filter((x) => x && typeof x.src === 'string' && x.src.startsWith(EDGE)); } catch (e) { had = []; }
if (had.length) hang(had);
fetch(`${EDGE}/public/site`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((data) => {
  const list = tidy(data);
  keep('walk.list', JSON.stringify(list));
  if (!same(list, photos) || !frames.length) hang(list);
}).catch(() => {
  if (!frames.length) { document.documentElement.removeAttribute('data-cam'); $('msg').textContent = 'The photographs could not be fetched. Check the connection and open the page again.'; $('msg').hidden = false; }
});
