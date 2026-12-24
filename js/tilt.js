// The phone's own movement, read in one place for everything that leans or catches the light with it (24 Dec 2026):
// the shine on Home's tiles (js/glass.js) and the Now Playing cover (js/music.js). Phones and tablets only.
//
// watch(fn) hands fn two numbers from -1 to 1 (left-right, front-back) about ten times a second, and only when they
// change; the pages glide between them with a CSS transition, so the sensor never drives a frame. However the phone is
// held slowly becomes "straight ahead". Nothing is read while the page is hidden, when nobody watches, or 45 seconds
// after the last touch (a phone lying on a desk costs nothing).
//
// An iPhone lets a page read its movement only after a question of its own, and only from a tap. A page cannot keep
// that answer: Apple forgets it when the page is opened afresh. So the question comes at most once per opening, on the
// first tap, and never again once the answer was No (lair.tilt = 0) until it is switched on in Settings. Android has
// no question. One answer serves everything here, the record shelf included.

const KEY = 'lair.tilt';
const coarse = matchMedia('(pointer: coarse)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const can = coarse.matches && 'DeviceOrientationEvent' in window && isSecureContext;
export const needsAsk = can && typeof DeviceOrientationEvent.requestPermission === 'function';

// Wanted on this device? Off in Settings wins. Not chosen yet: on, except on an iPhone of someone other than the owner,
// who would get Apple's question without having asked for anything.
export function wanted() {
  if (!can || calm.matches) return false;
  const v = read(KEY); if (v === '0') return false; if (v === '1') return true;
  return !needsAsk || read('lair.shelf.tilt') === '1' || !document.body.classList.contains('person');
}
export function set(on) { write(KEY, on ? '1' : '0'); ears(); }

const subs = new Set();
let hears = false, got = false, asked = false, awake = true, restTimer = 0;
let zx = null, zy = 0, x = 0, y = 0, told = 0;

function heard(e) {
  if (e.gamma === null || e.beta === null) return;
  got = true;
  const o = (screen.orientation?.angle ?? window.orientation ?? 0) % 360; // whichever way up the phone is held
  let lr = e.gamma, fb = e.beta;
  if (o === 90) { lr = e.beta; fb = -e.gamma; } else if (o === 270 || o === -90) { lr = -e.beta; fb = e.gamma; } else if (o === 180) { lr = -e.gamma; fb = -e.beta; }
  if (zx === null || Math.abs(lr - zx) > 55 || Math.abs(fb - zy) > 55) { zx = lr; zy = fb; }
  zx += (lr - zx) * 0.003; zy += (fb - zy) * 0.003;
  const nx = clamp((lr - zx) / 20, -1, 1), ny = clamp((fb - zy) / 20, -1, 1);
  const now = performance.now();
  if (now - told < 90 || (Math.abs(nx - x) < 0.02 && Math.abs(ny - y) < 0.02)) return;
  told = now; x = nx; y = ny;
  for (const fn of subs) fn(x, y);
}
function ears() {
  const on = subs.size > 0 && awake && !document.hidden && wanted();
  if (on === hears) return;
  hears = on; zx = null;
  if (on) addEventListener('deviceorientation', heard); else removeEventListener('deviceorientation', heard);
}
function touched() {
  if (!subs.size) return;
  clearTimeout(restTimer); restTimer = setTimeout(() => { awake = false; ears(); }, 45000);
  if (!awake) { awake = true; ears(); }
}
addEventListener('pointerdown', touched, { passive: true, capture: true });
document.addEventListener('visibilitychange', ears);

// Apple's question, from a tap. True when the phone may be read.
export async function ask() {
  if (!can) return false;
  if (!needsAsk) { write(KEY, '1'); ears(); return true; }
  asked = true;
  let ok = false;
  try { ok = (await DeviceOrientationEvent.requestPermission()) === 'granted'; } catch { return false; } // not from a tap after all: nothing is concluded
  write(KEY, ok ? '1' : '0'); ears();
  return ok;
}
// The first tap after the page opened: asked only if the phone is not already being read, and once.
if (needsAsk) document.addEventListener('click', () => { if (!asked && !got && subs.size && wanted()) ask(); }, true);

export function watch(fn) {
  subs.add(fn); touched(); ears();
  return () => { subs.delete(fn); ears(); };
}
