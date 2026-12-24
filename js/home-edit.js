// home-edit.js: move The Lair's Home cards and apps around, like the widgets (Dec 2026).
//
//  - Edit Home (bottom of Home), Edit widgets (beside them), or press and hold a tile or app: everything wiggles.
//  - Drag an app among the apps, a tile among the tiles, or a whole block (dates, tiles, apps, On this day,
//    links) by the strip that shows above it. Done (top), Escape or a tap on an empty spot ends it.
//  - The order is kept per device and person (localStorage lair.home:<who>); lair.js puts it back on load
//    (applyHomeOrder), so Home never jumps. Reset goes back to the standard order.
//  - Touch: hold an item for a moment, then drag (a quick swipe still scrolls the page). Mouse: just drag.

let H; // helpers from lair.js
let editing = false; let bar = null;
const HOLD_MS = 480;   // press and hold this long to start editing
const LIFT_MS = 170;   // in edit mode, a touch must rest this long before it picks an item up (else it scrolls)
const items = () => [...document.querySelectorAll('#view-home [data-hk]')];
const tick = (kind = 'hold') => { if (window.lairHaptic) return window.lairHaptic(kind); try { navigator.vibrate?.(10); } catch { /* not every phone */ } };

export function init(helpers) {
  H = helpers;
  const home = H.$('view-home');
  H.$('home-edit').addEventListener('click', () => (editing ? stop() : start()));
  // the widgets' own Edit button and this one start and end together
  window.addEventListener('lair-edit', (e) => { if (e.detail?.from === 'home') return; if (e.detail?.on) start(false); else stop(false); });
  // while editing, taps on cards and apps do not open them
  home.addEventListener('click', (e) => {
    if (!editing) return;
    if (e.target.closest('#home-edit, .wcol')) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.target.closest('[data-hk]')) stop(); // a tap on an empty spot ends it, as on an iPhone
  }, true);
  home.addEventListener('pointerdown', down);
  document.addEventListener('keydown', (e) => { if (editing && e.key === 'Escape') stop(); });
  // a touch that picked something up must not scroll the page (touch-action alone cannot be switched mid-touch)
  document.addEventListener('touchmove', (e) => { if (drag?.live) e.preventDefault(); }, { passive: false });
  window.addEventListener('lair-view', () => { if (editing) stop(); });
}

// ---------- start / stop ----------
function start(tell = true) {
  if (editing) return;
  editing = true; tick();
  document.body.classList.add('h-editing');
  items().forEach((el, i) => el.style.setProperty('--hi', i));
  bar = document.createElement('div'); bar.className = 'h-bar';
  bar.innerHTML = '<span>Drag to move</span><button type="button" class="h-reset">Reset</button><button type="button" class="h-done">Done</button>';
  bar.querySelector('.h-done').addEventListener('click', () => stop());
  bar.querySelector('.h-reset').addEventListener('click', reset);
  document.body.appendChild(bar);
  H.$('home-edit').textContent = 'Done';
  if (tell) window.dispatchEvent(new CustomEvent('lair-edit', { detail: { on: true, from: 'home' } }));
}
function stop(tell = true) {
  if (!editing) return;
  editing = false; cancelDrag();
  document.body.classList.remove('h-editing');
  bar?.remove(); bar = null;
  H.$('home-edit').textContent = 'Edit Home';
  save();
  if (tell) window.dispatchEvent(new CustomEvent('lair-edit', { detail: { on: false, from: 'home' } }));
}
function save() { H.store.set(H.homeKey(), H.homeOrder()); }
function reset() {
  H.store.del(H.homeKey());
  flip(() => H.applyHomeOrder(H.homeDefault));
  H.showToast('Home is back to the standard order');
}

// ---------- press, hold, drag ----------
let hold = null; let drag = null; let swallow = false;
function down(e) {
  if (e.button > 0) return;
  const el = e.target.closest('[data-hk]');
  if (!el || e.target.closest('.wcol')) return;
  if (!editing) { // press and hold a tile or an app: edit mode, and keep the finger on it to drag straight away
    if (!el.closest('.tiles, .apps') || el.matches('.tiles, .apps')) return;
    const x0 = e.clientX, y0 = e.clientY;
    const cancel = () => { clearTimeout(hold); hold = null; window.removeEventListener('pointermove', far); window.removeEventListener('pointerup', cancel); window.removeEventListener('pointercancel', cancel); };
    const far = (m) => { if (Math.hypot(m.clientX - x0, m.clientY - y0) > 9) cancel(); };
    hold = setTimeout(() => { cancel(); swallow = true; start(); arm(el, x0, y0, e.pointerType, true); }, HOLD_MS);
    window.addEventListener('pointermove', far); window.addEventListener('pointerup', cancel); window.addEventListener('pointercancel', cancel);
    return;
  }
  // a block is moved by its strip only (the empty space above it), an app or tile anywhere on it
  const block = el.matches('.home-main > [data-hk]');
  if (block && !onStrip(el, e.clientY)) return;
  if (e.pointerType === 'mouse') e.preventDefault();
  arm(el, e.clientX, e.clientY, e.pointerType, false);
}
const onStrip = (el, y) => y < el.getBoundingClientRect().top + 30;

// Ready to lift: a mouse lifts after a few pixels; a finger after resting LIFT_MS (moving earlier means scrolling)
function arm(el, x, y, type, now) {
  cancelDrag();
  drag = { el, box: el.parentElement, x, y, dx: 0, dy: 0, live: false, type, timer: null };
  const r = el.getBoundingClientRect(); drag.dx = x - r.left; drag.dy = y - r.top;
  if (now || type === 'mouse') { if (now) lift(); }
  else drag.timer = setTimeout(() => { if (drag && !drag.live) lift(); }, LIFT_MS);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
function lift() {
  const d = drag; if (!d) return;
  d.live = true; tick();
  const r = d.el.getBoundingClientRect();
  const ghost = d.el.cloneNode(true);
  ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  ghost.classList.add('h-ghost'); ghost.style.width = `${r.width}px`; ghost.style.height = `${r.height}px`;
  document.body.appendChild(ghost); d.ghost = ghost;
  d.el.classList.add('h-hole');
  place(d.x, d.y);
}
function move(e) {
  const d = drag; if (!d) return;
  if (!d.live) {
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (d.type === 'mouse') { if (far > 4) lift(); else return; }
    else { if (far > 9) cancelDrag(); return; } // the finger moved before it rested: that is a scroll
  }
  d.x = e.clientX; d.y = e.clientY;
  place(d.x, d.y);
  edgeScroll();
}
function up() {
  const d = drag; if (!d) return;
  const was = d.live;
  cancelDrag();
  if (was) { save(); swallow = true; setTimeout(() => { swallow = false; }, 0); }
}
function cancelDrag() {
  const d = drag; if (!d) return;
  clearTimeout(d.timer); cancelAnimationFrame(d.raf || 0);
  d.ghost?.remove(); d.el.classList.remove('h-hole');
  window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
  drag = null;
}
// the click that ends a press-and-hold must not open what was held
document.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);

// The ghost follows the pointer; the real item moves to where it would land, and the others slide aside
function place(x, y) {
  const d = drag; if (!d?.ghost) return;
  d.ghost.style.transform = `translate(${x - d.dx}px, ${y - d.dy}px) scale(1.04) rotate(1.2deg)`;
  const sibs = [...d.box.children].filter((c) => c.dataset.hk && c !== d.el && !c.hidden && c.offsetParent);
  if (!sibs.length) return;
  let best = null; let bestD = Infinity;
  for (const s of sibs) {
    const b = s.getBoundingClientRect();
    const cx = Math.max(b.left, Math.min(x, b.right)), cy = Math.max(b.top, Math.min(y, b.bottom));
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < bestD) { bestD = dist; best = { s, b }; }
  }
  if (!best || bestD > 160) return;
  const { s, b } = best;
  // a full-width block goes above or below; a tile or an app in a row goes left or right of the one it is over
  const tall = b.width > d.box.getBoundingClientRect().width * 0.7;
  const inRow = !tall && y >= b.top && y <= b.bottom;
  const before = inRow ? x < b.left + b.width / 2 : y < b.top + b.height / 2;
  const ref = before ? s : s.nextSibling;
  if (ref === d.el || d.el.nextSibling === ref) return;
  if (Date.now() - (d.moved || 0) < 160) return; // let the last slide settle, so two items do not keep swapping
  d.moved = Date.now();
  flip(() => d.box.insertBefore(d.el, ref));
  if (window.lairHaptic) tick('pick');   // each place it passes is felt
}
// near the top or bottom of the screen, the page scrolls along
function edgeScroll() {
  const d = drag; if (!d || d.raf) return;
  const stepFn = () => {
    d.raf = 0; if (drag !== d) return;
    const h = innerHeight, zone = 70;
    const v = d.y < zone ? -(zone - d.y) / 4 : d.y > h - zone ? (d.y - (h - zone)) / 4 : 0;
    if (!v) return;
    scrollBy(0, v); place(d.x, d.y);
    d.raf = requestAnimationFrame(stepFn);
  };
  d.raf = requestAnimationFrame(stepFn);
}
// FLIP: things that change place glide there instead of jumping
function flip(change) {
  const els = items().filter((el) => el.offsetParent && !el.classList.contains('h-hole'));
  const before = new Map(els.map((el) => [el, el.getBoundingClientRect()]));
  change();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of els) {
    const a = before.get(el); const b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (!dx && !dy) continue;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
}
