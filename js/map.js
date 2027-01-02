// A fixed map (1 Jan 2027; Horizon only). The pages of The Lair sit side by side in one fixed order, left to right.
// Going to a page further right, it comes in from the right and the old one leaves to the left; going back, the other
// way round. So the same page is always found in the same direction. Opening something from Home (an icon, a tile)
// is depth, not sideways, and stays with `grow` in js/lair.js; this file is only asked when that did not happen.
//
// A short travel with a fade, not a full-width push: transforms and opacity only, on the two pages that are there
// anyway, at most a third of a second per change and nothing at rest. Nothing is stored, fetched or timed otherwise.
// js/lair.js loads this file by itself and carries on without it: if it is missing or anything here throws, pages
// arrive exactly as before.
//
// before(from, to, tools)  asked just before the page changes; null = no move this time
// after(s, to, tools)      asked when the new page is up, with what before() gave
// stop()                   ends a move at once (a second tap never waits)
// dir(from, to)            -1 (to is further left), 1 (further right), 0 (same place or not on the map)
//   tools: { ghost(view, under) -> undo, view(name) -> element }; ghost is grow's own (the old page as a picture of itself)

// The order. First the dock's four, then Home's apps in their first order, the PC's pages, Search, and last Phone
// backup and Settings (the dock's last button). It is fixed here and does not follow Edit Home.
export const ORDER = ['home', 'vault', 'photos', 'videos', 'music', 'quran', 'comms', 'mail', 'books', 'study', 'clip', 'live', 'webcam', 'filmcam', 'games', 'pc', 'control', 'arriving', 'radar', 'search', 'backup', 'settings'];
const SAME = { reader: 'books' }; // an open book sits where Books is: opening it is depth, not a step sideways
const place = (v) => ORDER.indexOf(SAME[v] || v);

const MS_IN = 320; const MS_OUT = 200; const HARD = 700; // the hard stop: whatever happens, nothing stays half way
const TALL = 3; // an old page longer than this many screens is not held as a picture (no big layer on a phone): it goes at once
const BUSY = /\b(signed-out|auth-pending|ms-on|theatre|h-editing|standby-on|wall-on|tv-on|filming)\b/;
const still = matchMedia('(prefers-reduced-motion: reduce)');
let end = null; // ends the move that is running

export function dir(from, to) {
  const a = place(from); const b = place(to);
  return a < 0 || b < 0 ? 0 : Math.sign(b - a);
}

export function stop() { try { end?.(); } catch { end = null; } }

function can() {
  const root = document.documentElement;
  return root.hasAttribute('data-glass') && !still.matches && !document.hidden && root.dataset.framed !== 'win' && !!document.body.animate && !BUSY.test(document.body.className);
}

export function before(from, to, tools) {
  let undo = null;
  try {
    stop();
    if (from === to || !can()) return null;
    const d = dir(from, to); if (!d) return null;
    const old = tools.view(from); const w = innerWidth; const h = innerHeight; // measured here, while the old page still stands: asked later it would cost a whole layout of the new one
    // Watchables colours the whole page and an open book is a screen of its own: those are never held
    if (old && from !== 'videos' && from !== 'reader' && old.offsetHeight <= h * TALL) undo = tools.ghost(old, false);
    const s = { d, x: Math.round(Math.max(48, Math.min(140, w * 0.16))) * d, old: undo ? old : null, undo, timer: 0 };
    if (undo) { // should the change never get as far as after(), the held page is let go all the same
      const drop = () => { if (end === drop) end = null; clearTimeout(s.timer); const u = s.undo; s.undo = null; try { u?.(); } catch { /* the page is gone */ } };
      s.timer = setTimeout(drop, HARD); end = drop;
    }
    return s;
  } catch { try { undo?.(); } catch { /* it was not held */ } return null; }
}

export function after(s, to, tools) {
  if (!s) return;
  let view = null; const anims = []; let done = false; let timer = 0; clearTimeout(s.timer);
  const finish = () => {
    if (done) return; done = true; end = null; clearTimeout(timer);
    for (const a of anims) { try { a.cancel(); } catch { /* already over */ } }
    const u = s.undo; s.undo = null; try { u?.(); } catch { /* the page is gone */ }
    view?.classList.remove('growing', 'gl-enter');
  };
  try {
    view = tools.view(to);
    if (!view || !can()) { view = null; finish(); return; }
    end = finish; const x = s.x;
    // the page moves as one: its pieces do not also rise one by one (that class arrives from js/glass.js a moment after this)
    view.classList.add('growing'); queueMicrotask(() => { if (!done) view.classList.remove('gl-enter'); });
    anims.push(view.animate([{ transform: `translate3d(${x}px, 0, 0)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: MS_IN, easing: 'cubic-bezier(.22, .9, .26, 1)', fill: 'both' }));
    if (s.old) anims.push(s.old.animate([{ transform: 'none', opacity: 1 }, { transform: `translate3d(${-x}px, 0, 0)`, opacity: 0 }], { duration: MS_OUT, easing: 'ease-in', fill: 'both' }));
    anims[0].finished.then(finish, () => {});
    timer = setTimeout(finish, HARD);
  } catch { finish(); }
}
