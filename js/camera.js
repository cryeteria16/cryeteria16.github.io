// One camera into the walk (Jan 2027). On the Horizon homepage a press on Photos moves the viewer forward: the grid
// rushes past, the horizon's line of light travels down the screen and comes to rest exactly where the wall of the walk
// meets its floor, and the room's own colours fade in around it. The walk (walk.html) is a second page, so this is a
// relay through one identical picture: the homepage ends on the walk's empty room, the walk starts from that same
// picture (the note left in sessionStorage 'walk.cam' tells it where the line is) and carries the move on in js/walk.js.
// Loaded by js/horizon.js only when the pointer or a finger is on the word Photos. Only stretching, sliding and fading,
// which the graphics chip does by itself. If anything here is missing or fails, Photos is the plain link it always was.
//
// KEEP IN STEP with the walk: seam() repeats the sums of measure() and draw() in js/walk.js (and BACK is its BACK), and
// ROOM repeats the colours of css/walk.css (--wall, --wall2, --floor, --floor2, the vignette, the line under
// :root[data-cam]). If one side changes, change the other, or the two pictures no longer match.
export const BACK = 900;   // how far behind its usual place the walk's viewer starts (js/walk.js closes it)
const ROOM = {
  night: { wall: '#040405', wall2: '#19191d', floor: '#0e0e11', floor2: '#000', veil: 0.9, rgb: '64,176,240', core: '#e8f6ff', halo: 0.55 },
  day: { wall: '#f1f0ec', wall2: '#e6e4de', floor: '#d9d6cf', floor2: '#c9c6be', veil: 0.55, rgb: '27,86,166', core: 'rgb(27,86,166)', halo: 0.3 },
};
const TOP = 2147483001;    // above the bubble's outline (js/horizon-fx.js), so the room covers everything at the end
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

// where the wall meets the floor in the walk, in pixels from the top, with the viewer `back` behind the usual place
export function seam(vw, vh, room, back = 0) {
  if (room === 'hall') return vh * 0.45;   // the hall's floor runs to its own horizon
  const P = clamp(vh * 1.15, 720, 1500); const D = P / Math.min((0.56 * vh) / 640, (0.8 * vw) / 560);
  return Number(Math.min(vh, vh * 0.45 + (366 * P) / (D + back)).toFixed(0));
}

// ---------------- getting the walk ready while the pointer is still on the word ----------------
// The walk's page, its style and its script, and the first three photographs from the last visit: so the second page is
// there the moment the move ends. Only this site's own /css/, /js/ and /img/ files are fetched, and only photographs
// the helper serves (`edge`); nothing for someone who asked their device to save data. Every failure is ignored.
let warmed = false;
export function warm(href, edge) {
  if (warmed) return; warmed = true;
  try {
    if (navigator.connection && navigator.connection.saveData) return;
    const page = new URL(href, location.href); if (page.origin !== location.origin) return;
    fetch(page.href, { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : '')).then((text) => {
      const seen = new Set();
      for (const m of text.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
        let u; try { u = new URL(m[1], page); } catch (e) { continue; }
        if (u.origin !== location.origin || !/^\/(css|js|img)\//.test(u.pathname) || seen.has(u.href) || seen.size >= 8) continue;
        seen.add(u.href); fetch(u.href, { credentials: 'same-origin' }).catch(() => {});
      }
    }).catch(() => {});
    if (typeof edge !== 'string' || !/^https?:\/\//.test(edge)) return;
    const list = JSON.parse(recall('walk.list') || '[]');
    (Array.isArray(list) ? list : []).filter((x) => x && typeof x.src === 'string' && x.src.startsWith(`${edge}/`)).slice(0, 3)
      .forEach((x) => { new Image().src = x.src; });
  } catch (e) { /* no warming: the walk just loads as it always did */ }
}

// ---------------- the move ----------------
let going = false;         // one press, one move
let undoers = [];          // what puts the homepage back as it was
let timers = [];
function undo() {
  for (const t of timers) clearTimeout(t); timers = [];
  for (const f of undoers.splice(0).reverse()) { try { f(); } catch (e) { /* the rest is still put back */ } }
  try { sessionStorage.removeItem('walk.cam'); } catch (e) { /* private window */ }
  going = false;
}
// Back from the walk: the browser may show this page exactly as it was left, so it is put back first
addEventListener('pageshow', (e) => { if (e.persisted) undo(); });

export function leave({ href, phone }) {
  if (going) return; going = true;
  const T = phone ? 420 : 620;
  // first of all the page change itself, so whatever fails below, the walk still opens on time (a moment after the
  // move's last picture has been drawn)
  timers.push(setTimeout(() => { location.href = href; }, T + 30));
  // still here six seconds later (no connection): the homepage comes back
  timers.push(setTimeout(undo, T + 6000));
  try { move(T, !!phone); } catch (e) { undo(); going = true; location.href = href; }
}

function move(T, phone) {
  const vw = innerWidth, vh = innerHeight;
  const room = recall('walk.room') === 'hall' ? 'hall' : 'round';
  const c = ROOM[recall('os.light') === 'day' ? 'day' : 'night'];   // the light the walk will open in (its own rule)
  // the homepage's horizon and the point its lines run to (js/glass.js: build)
  const geo = window.__room && window.__room.geo ? window.__room.geo() : null;
  const hy = geo ? geo.hy : Math.round(vh * (phone ? 0.17 : 0.24));
  const vx = geo ? geo.vx : vw * (!phone && matchMedia('(hover: hover) and (pointer: fine)').matches ? 0.6 : 0.5);
  const y = seam(vw, vh, room, BACK);
  const at = room === 'hall' ? '45%' : `${y}px`;   // written the way the walk writes it, so both pages draw it alike
  try { sessionStorage.setItem('walk.cam', JSON.stringify({ t: Date.now(), y, h: vh })); } catch (e) { /* private window: the walk opens its usual way */ }

  const ease = 'cubic-bezier(.5, 0, .2, 1)';
  const play = (el, frames, more) => {
    const a = el.animate(frames, { duration: T, easing: ease, fill: 'forwards', ...more });
    undoers.push(() => a.cancel()); return a;
  };

  // the bubble steps aside (computers only)
  for (const cv of document.querySelectorAll('body > canvas')) {
    const was = cv.style.visibility; cv.style.visibility = 'hidden'; undoers.push(() => { cv.style.visibility = was; });
  }

  // the line of light: it sits where the walk will draw it and starts the move up at the homepage's horizon
  const line = document.createElement('div'); line.setAttribute('aria-hidden', 'true');
  line.style.cssText = `position:fixed;left:0;width:100%;top:calc(${at} - 1px);height:2px;pointer-events:none;z-index:${TOP + 1};`
    + `background:linear-gradient(90deg,rgba(${c.rgb},0),rgba(${c.rgb},.95) 30%,${c.core} 50%,rgba(${c.rgb},.95) 70%,rgba(${c.rgb},0));`
    + `box-shadow:0 0 14px 2px rgba(${c.rgb},${c.halo})`;
  // the walk's empty room: its wall, its floor and the dark falling away at the sides
  const roomEl = document.createElement('div'); roomEl.setAttribute('aria-hidden', 'true');
  const [low, lowest] = room === 'hall' ? [c.floor2, c.floor] : [c.floor, c.floor2];
  roomEl.style.cssText = `position:fixed;inset:0;z-index:${TOP};opacity:0;background:linear-gradient(to bottom,${c.wall} 0,${c.wall2} ${at},${low} ${at},${lowest} 100%)`;
  const veil = document.createElement('div');
  veil.style.cssText = `position:absolute;inset:0;opacity:${c.veil};background:radial-gradient(ellipse 78% 95% at 50% 45%,transparent 48%,${c.wall} 100%)`;
  roomEl.append(veil); document.body.append(roomEl, line);
  undoers.push(() => { roomEl.remove(); line.remove(); });

  const drop = y - hy;
  const slide = play(line, [
    { transform: `translate3d(0, ${-drop}px, 0)`, opacity: 0 },
    { opacity: 1, offset: 0.2 },
    { transform: 'translate3d(0, 0, 0)', opacity: 1 },
  ]);
  play(roomEl, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }]);

  // the grid rushes outward past the viewer while its horizon travels down with the line
  const world = document.querySelector('.gl-world');
  if (world) {
    const was = world.style.transformOrigin; world.style.transformOrigin = `${vx + 24}px ${hy + 24}px`;
    undoers.push(() => { world.style.transformOrigin = was; });
    play(world, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { transform: `translate3d(0, ${drop}px, 0) scale(${phone ? 1.8 : 2.4})`, opacity: 0 }]);
  }
  // the words are passed, the bar and an open window fade away
  const home = document.getElementById('home');
  if (home) {
    home.inert = true; undoers.push(() => { home.inert = false; });
    play(home, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.05)', offset: 0.45 }, { opacity: 0, transform: 'scale(1.05)' }]);
  }
  for (const id of ['dock', 'hint', 'win']) {
    const el = document.getElementById(id);
    if (el && !el.hidden) play(el, [{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }]);
  }
  // while the second page is on its way the line breathes a little, so a slow connection does not look stuck
  slide.finished.then(() => {
    if (!going) return;
    const a = line.animate([{ opacity: 1 }, { opacity: 0.85 }, { opacity: 1 }], { duration: 1600, delay: 200, iterations: Infinity, easing: 'ease-in-out' });
    undoers.push(() => a.cancel());
  }, () => {});
}
