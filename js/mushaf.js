// mushaf.js: how the pages of the mushaf move (js/quran.js). All 610 places stand in one long row, or one column; the
// browser itself scrolls it, so a page follows the finger even while this page is busy. Only the pages around the one
// being looked at are really there. They are drawn aside, in the size of the screen, before they come into view.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- drawing, away from the page itself ----------
const CODE = 'onmessage = async (e) => { const { n, blob, c, w, h } = e.data; try { const b = await createImageBitmap(blob, c[0], c[1], c[2], c[3], { resizeWidth: w, resizeHeight: h, resizeQuality: "high" }); postMessage({ n, b }, [b]); } catch { postMessage({ n }); } };';
let hand = null; let nr = 0; const asks = new Map();
const byUs = (x) => createImageBitmap(x.blob, ...x.c, { resizeWidth: x.w, resizeHeight: x.h, resizeQuality: 'high' });
function drawn(x) {
  if (hand === null) {
    try { hand = new Worker(URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' }))); } catch { hand = false; }
    if (hand) {
      hand.onmessage = (e) => { const a = asks.get(e.data.n); asks.delete(e.data.n); if (a) { if (e.data.b) a.ok(e.data.b); else byUs(a.x).then(a.ok, a.no); } };
      hand.onerror = () => { hand = false; for (const a of asks.values()) byUs(a.x).then(a.ok, a.no); asks.clear(); };
    }
  }
  if (!hand) return byUs(x); return new Promise((ok, no) => { const n = ++nr; asks.set(n, { ok, no, x }); hand.postMessage({ n, ...x }); });
}
function put(cv, b) { cv.width = b.width; cv.height = b.height; const r = cv.getContext('bitmaprenderer'); if (r) r.transferFromImageBitmap(b); else { cv.getContext('2d').drawImage(b, 0, 0); b.close?.(); } }

// ---------- the row ----------
// o: host, n (places), down (a column), win (the window scrolls it), html(i), dress(slot), blob(page), top() (what covers
// the upper edge of the window), here(), stop(i) (somebody came to rest at a place, by hand)
export function pager(o) {
  const { host, n, down, win } = o; const slots = []; const f = document.createDocumentFragment();
  for (let i = 0; i < n; i++) { const d = document.createElement('div'); d.className = 'qr-slot'; slots.push(d); f.append(d); } host.replaceChildren(f);
  let cur = -1; let step = 0; let raf = 0; let rest = 0; let own = false; let finger = false; let fast = false; let dwell = 0; let over = false; let ink = 0; let lanes = 0;
  const el = win ? window : host; const clamp = (i) => Math.max(0, Math.min(n - 1, i));
  const measure = () => { const a = slots[0].getBoundingClientRect(); const b = slots[1].getBoundingClientRect(); step = Math.abs(down ? b.top - a.top : b.left - a.left); };
  const top = () => (win ? o.top() : 0); const tall = () => (win ? innerHeight - top() : host.clientHeight);
  const pos = () => (!down ? Math.abs(host.scrollLeft) : win ? top() - host.getBoundingClientRect().top : host.scrollTop);
  const index = () => clamp(down ? Math.floor((pos() + Math.min(tall() * 0.45, step * 0.9)) / step) : Math.round(pos() / step));
  const to = (p, smooth) => { const behavior = smooth && !calm.matches ? 'smooth' : 'instant'; if (!down) host.scrollTo({ left: -p, behavior }); else if (win) scrollTo({ top: Math.max(0, scrollY + p - pos()), behavior }); else host.scrollTo({ top: p, behavior }); };

  const near = (i) => (fast ? [i] : [i, i + 1, i - 1, i + 2, i - 2]).filter((k) => k >= 0 && k < n); const up = new Set();
  const clear = (k) => { const s = slots[k]; for (const c of s.querySelectorAll('canvas')) { c.width = 0; c.height = 0; } s.replaceChildren(); up.delete(k); };
  function mount(i) {
    for (const k of [...up]) if (Math.abs(k - i) > 3) clear(k);
    for (const k of near(i)) if (!up.has(k)) { slots[k].innerHTML = o.html(k); up.add(k); o.dress(slots[k]); }
    clearTimeout(dwell); if (fast) dwell = setTimeout(pump, 60); else pump();
  }
  const undone = () => { for (const k of near(cur)) if (up.has(k)) for (const q of slots[k].children) if (q.dataset.ink !== String(ink) && q.dataset.ink !== 'busy') return q; return null; };
  async function draw(q) {
    const now = ink; q.dataset.ink = 'busy'; const c = q.dataset.c.split(',').map(Number); const cv = q.querySelector('canvas');
    try {
      const blob = await o.blob(Number(q.dataset.p)); if (over || !q.isConnected) return; const w = Math.min(c[2], Math.round((q.clientWidth || 400) * Math.min(3, devicePixelRatio || 1)));
      const b = await drawn({ blob, c, w, h: Math.round(w * c[3] / c[2]) }); if (over || !q.isConnected) { b.close?.(); return; } put(cv, b); q.classList.add('in'); q.classList.remove('lost');
    } catch { q.classList.add('lost'); }
    q.dataset.ink = String(now);
  }
  function pump() { // at most three at a time, always the nearest one first
    while (lanes < 3 && !over) { const q = undone(); if (!q) break; lanes++; draw(q).finally(() => { lanes--; if (!over) pump(); }); }
    if (!fast && !lanes && !over) for (const k of [cur + 3, cur + 4]) if (k < n) o.ahead(k);
  }

  function look() { raf = 0; if (over || !o.here()) return; if (!step) measure(); if (!step) return; const i = index(); if (i !== cur) { cur = i; mount(i); } clearTimeout(rest); rest = setTimeout(settle, 120); }
  function settle() { if (over || !o.here()) return; if (finger) { rest = setTimeout(settle, 120); return; } const a = aim; if (fast) { aim = -1; own = false; return; } if (a >= 0 && a !== cur && tries < 3) { tries++; me.go(a, true); o.stop(a); return; } aim = -1; tries = 0; if (own) { own = false; return; } o.stop(cur); }
  const onScroll = () => { if (!down) { const p = pos(); way = Math.sign(p - last) || way; last = p; } if (!raf) raf = requestAnimationFrame(look); };
  // Every swipe counts as one page. The next one may begin while the page before is still gliding in: that one lands first;
  // and when the row came to rest somewhere else than where the swipes were going, it goes on to there.
  let aim = -1; let from = 0; let x0 = 0; let y0 = 0; let t0 = 0; let way = 0; let last = 0; let many = false; let tries = 0;
  const press = (e) => {
    finger = true; own = false; tries = 0; many = e.touches.length > 1; if (many) aim = -1; if (down || !step || many) return; const at_ = pos() / step; const left = aim - at_;
    if (aim >= 0) { from = aim; if (Math.abs(left) > 0.01 && Math.abs(left) < 1 && Math.sign(left) === way && performance.now() - e.timeStamp < 30) to(aim * step); } else from = Math.round(at_);
    clearTimeout(rest); x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = e.timeStamp;
  };
  const lost = (e) => { finger = e.touches.length > 0; }; // the browser took the finger over for its own scrolling
  const lift = (e) => {
    finger = e.touches.length > 0; if (finger) return; if (down) { clearTimeout(rest); rest = setTimeout(settle, 160); return; }
    const c = e.changedTouches[0]; const dx = (c?.clientX ?? x0) - x0; const dy = (c?.clientY ?? y0) - y0; const real = !many && Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) && !(visualViewport?.scale > 1.05);
    if (real && (Math.abs(dx) / Math.max(1, e.timeStamp - t0) > 0.25 || Math.abs(dx) > host.clientWidth / 2)) aim = clamp(from + Math.sign(dx)); else if (real) aim = -1; clearTimeout(rest); rest = setTimeout(settle, 160);
  };
  const wheel = () => { own = false; };
  el.addEventListener('scroll', onScroll, { passive: true }); host.addEventListener('touchstart', press, { passive: true }); host.addEventListener('touchend', lift, { passive: true }); host.addEventListener('touchcancel', lost, { passive: true }); host.addEventListener('wheel', wheel, { passive: true }); host.addEventListener('pointerdown', wheel, { passive: true });

  const me = {
    host, get cur() { return cur; },
    go(i, smooth) { // to a place; a long way is not scrolled through
      i = clamp(i); if (i !== aim) aim = -1; measure(); if (!step) return; const far = Math.abs(i - index()) > 1; const at = i * step; if (i === cur && (down ? index() === i : Math.abs(pos() - at) < 1)) { mount(i); return; }
      own = true; to(at, smooth && !far); if (!smooth || far || calm.matches) { cur = i; mount(i); } clearTimeout(rest); rest = setTimeout(settle, 700);
    },
    by(d) { own = true; if (win) scrollBy({ top: d, behavior: calm.matches ? 'auto' : 'smooth' }); else host.scrollBy({ top: d, behavior: calm.matches ? 'auto' : 'smooth' }); clearTimeout(rest); rest = setTimeout(settle, 700); },
    edges() { if (win) return [top(), innerHeight - 140]; const r = host.getBoundingClientRect(); return [r.top, r.bottom]; },
    scrub(i) { fast = true; aim = -1; i = clamp(i); own = true; if (i === cur) return; if (!step) measure(); to(i * step); cur = i; mount(i); },
    scrubbed() { fast = false; if (cur >= 0) mount(cur); },
    redraw() { ink++; pump(); },
    end() { over = true; cancelAnimationFrame(raf); clearTimeout(rest); clearTimeout(dwell); el.removeEventListener('scroll', onScroll); for (const k of [...up]) clear(k); },
  };
  return me;
}
