// The Lair's glass look (css/glass.css), the parts that move. Loaded by js/light.js only when the glass look is on.
// 1. The room: the Horizon grid with a horizon, gently gliding forward like a floor under you. The lines that run to
//    the horizon are drawn once; only the short lines across move, so a frame is a handful of strokes. Scrolling
//    pushes you forward, opening another page glides you on a little, and with a mouse the room leans with it.
//    It stops by itself 20 seconds after the last touch and starts again with the next one (his iPhone runs hot).
// 2. The dock: a white dot slides to the page that is open.
// 3. Pages rise into place; the top turns to glass once the page scrolls; a sheet can be pulled down to close.
// 4. A tick under the finger: Android vibrates; iPhone (iOS 18 or newer) gets the light tick its own switches make.
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 640px), (max-height: 480px)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
const touch = matchMedia('(pointer: coarse)');

/* ---------------- 1. the room ---------------- */
const world = document.createElement('div'); world.className = 'gl-world'; world.setAttribute('aria-hidden', 'true');
const still = document.createElement('canvas'), rows = document.createElement('canvas'), glow = document.createElement('div');
glow.className = 'gl-glow';
world.append(still, glow, rows);
document.body.prepend(world);
const sg = still.getContext('2d'), rg = rows.getContext('2d');

let W = 0, H = 0, dpr = 1, hy = 0, top = 0, fade = null, rfade = null;
const R = 1.28, C = 17.9;                 // the rows: each gap 1.28 times the last, like the Horizon homepage
const night = () => root.getAttribute('data-light') !== 'day';
function gradient(c) {
  const n = night(), rgb = n ? '64,176,240' : '27,86,166', dim = 0.72, t = hy / H;
  const f = c.createLinearGradient(0, 0, 0, H);                     // brightest at the horizon
  f.addColorStop(0, `rgba(${rgb},${(n ? 0.5 : 0.3) * dim})`);
  f.addColorStop(Math.max(0, t - 0.05), `rgba(${rgb},${(n ? 0.95 : 0.62) * dim})`);
  f.addColorStop(Math.min(1, t + 0.03), `rgba(${rgb},${(n ? 0.95 : 0.62) * dim})`);
  f.addColorStop(1, `rgba(${rgb},${(n ? 0.36 : 0.24) * dim})`);
  return f;
}
function build() {
  W = innerWidth; H = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, W * H > 600000 ? 1.25 : 2);  // big screens: fewer pixels to repaint, thin lines look the same
  for (const c of [still, rows]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); }
  hy = Math.round(H * (small.matches ? 0.17 : 0.24));
  top = hy - Math.round(H * 0.035);
  glow.style.top = `${24 + (hy + top) / 2}px`;
  paintStill();
}
function paintStill() { // the lines that run to the horizon: they never move, so they are drawn once
  fade = gradient(sg); rfade = gradient(rg);
  sg.clearRect(0, 0, W, H);
  const vx = W * 0.5, spread = Math.max(W, 700) / 7;
  sg.beginPath();
  for (let n = -44; n <= 44; n++) {
    const ex = vx + (n + 0.5) * spread;
    const at = (y, from) => vx + (ex - vx) * Math.abs(y - from) / (H - hy);
    sg.moveTo(at(hy + 2, hy), hy + 2); sg.lineTo(at(H + 20, hy), H + 20);                 // the floor
    sg.moveTo(at(top - 2, top), top - 2); sg.lineTo(at(-20, top), -20);                   // the ceiling
  }
  sg.lineWidth = 1; sg.strokeStyle = fade; sg.stroke();
  paintRows();
}
let phase = 0, goal = 0;                  // how far along the floor we are (1 = one row)
function paintRows() {
  rg.clearRect(0, 0, W, H);
  rg.fillStyle = rfade;
  const p = ((phase % 1) + 1) % 1;
  for (let i = 0; ; i++) { const d = C * (Math.pow(R, i + p) - 1), y = hy + 2 + d; if (y > H + 1) break; rg.fillRect(0, y - 0.5, W, 1); }
  for (let i = 0; ; i++) { const d = C * (Math.pow(R, i + p) - 1), y = top - 2 - d; if (y < -1) break; rg.fillRect(0, y - 0.5, W, 1); }
}

const DRIFT = 0.11;                       // rows a second when nobody touches anything
const REST = 20000;                       // stop after this long without a touch
let last = performance.now(), lastInput = last, lastPaint = 0, running = false;
let lean = 0, leanY = 0, leanGoal = 0, leanGoalY = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const awake = now - lastInput < REST;
  if (awake) goal += DRIFT * dt;
  const gap = goal - phase;
  phase += gap * Math.min(1, dt * 7);                                   // follows smoothly, never jumps
  lean += (leanGoal - lean) * Math.min(1, dt * 5); leanY += (leanGoalY - leanY) * Math.min(1, dt * 5);
  const busy = Math.abs(gap) > 0.003 || Math.abs(leanGoal - lean) > 0.05;
  if (busy || now - lastPaint > 32) {                                   // about 30 frames a second when it only drifts
    paintRows(); lastPaint = now;
    if (mouse.matches) world.style.transform = `translate3d(${lean.toFixed(2)}px, ${leanY.toFixed(2)}px, 0)`;
  }
  if (awake || busy) requestAnimationFrame(frame);
  else { running = false; world.classList.add('idle'); }
}
function wake() {
  lastInput = performance.now();
  if (calm || running || document.hidden) return;
  running = true; world.classList.remove('idle');
  last = performance.now(); requestAnimationFrame(frame);
}
const glide = (rowsAhead) => { if (calm) return; goal += rowsAhead; wake(); };

build();
addEventListener('resize', () => { build(); });
new MutationObserver(paintStill).observe(root, { attributes: true, attributeFilter: ['data-light'] });
if (calm) world.classList.add('idle');
else {
  for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(t, wake, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  let sy = scrollY;
  addEventListener('scroll', () => { const d = scrollY - sy; sy = scrollY; glide(d * 0.0025); }, { passive: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !mouse.matches) return;
    leanGoal = (0.5 - e.clientX / W) * 18; leanGoalY = (0.5 - e.clientY / H) * 10;
    if (!running) wake();
  }, { passive: true });
  wake();
}

/* ---------------- 4. ticks ---------------- */
let tickAt = 0, sw = null;
function tick() {
  const now = performance.now(); if (now - tickAt < 45) return; tickAt = now;
  if (navigator.vibrate) { try { navigator.vibrate(8); } catch {} return; }
  if (!touch.matches) return;
  // iPhone: Safari lets a page flip one of its own switches, and the phone ticks for it (iOS 18 and newer)
  if (!sw) {
    sw = document.createElement('label'); sw.setAttribute('aria-hidden', 'true'); sw.style.display = 'none';
    const box = document.createElement('input'); box.type = 'checkbox'; box.setAttribute('switch', ''); box.tabIndex = -1;
    sw.append(box);
    for (const el of [sw, box]) for (const t of ['click', 'change', 'input']) el.addEventListener(t, (e) => e.stopPropagation());
    document.head.append(sw);
  }
  sw.click();
}
const TICKS = 'button, a[href], [role="button"], label, summary, select, input[type=checkbox], input[type=radio], .app, .tile';
document.addEventListener('click', (e) => {
  if (!e.isTrusted || (sw && sw.contains(e.target))) return;
  const el = e.target.closest && e.target.closest(TICKS);
  if (el && !el.disabled && el.getAttribute('aria-disabled') !== 'true') tick();
}, true);

/* ---------------- 2. the dock's dot ---------------- */
const tabs = document.querySelector('.tabbar .tabs');
if (tabs) {
  const dot = document.createElement('span'); dot.className = 'gl-dot'; dot.setAttribute('aria-hidden', 'true');
  tabs.prepend(dot);
  let placed = false;
  const place = () => {
    const t = tabs.querySelector('.tab.active');
    if (!t || !t.offsetParent) { dot.style.opacity = '0'; return; }
    if (!placed) dot.style.transition = 'none';
    dot.style.transform = `translate(${t.offsetLeft}px, ${t.offsetTop}px)`; dot.style.opacity = '1';
    if (!placed) { void dot.offsetWidth; dot.style.transition = ''; placed = true; }
  };
  new MutationObserver(place).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class'] });
  new ResizeObserver(place).observe(tabs);
  place();
  root.classList.add('gl-ready');
}

/* ---------------- 3. pages, the top, sheets ---------------- */
function enter(v) {
  v.classList.remove('gl-enter'); void v.offsetWidth; v.classList.add('gl-enter');
  clearTimeout(v.glTimer); v.glTimer = setTimeout(() => v.classList.remove('gl-enter'), 1100);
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
const scrolled = () => document.body.classList.toggle('gl-scrolled', scrollY > 6);
addEventListener('scroll', scrolled, { passive: true }); scrolled();

// pull a sheet down to close it (only from its top, so lists inside it still scroll)
const sheet = document.querySelector('#sheet .sheet'), cancel = document.getElementById('sheet-cancel');
if (sheet && cancel) {
  let y0 = null, dy = 0, t0 = 0, drag = false;
  sheet.addEventListener('touchstart', (e) => {
    y0 = sheet.scrollTop > 0 || e.touches.length > 1 ? null : e.touches[0].clientY; dy = 0; drag = false; t0 = performance.now();
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    const d = e.touches[0].clientY - y0;
    if (!drag) {
      if (d > 8 && sheet.scrollTop <= 0) { drag = true; sheet.style.transition = 'none'; y0 += 8; }
      else { if (d < -4) y0 = null; return; }
    }
    dy = Math.max(0, e.touches[0].clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
    e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (!drag) { y0 = null; return; }
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    sheet.style.transition = ''; sheet.style.transform = '';
    if (dy > 110 || (fast && dy > 40)) { tick(); cancel.click(); }
    y0 = null; drag = false;
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
}
