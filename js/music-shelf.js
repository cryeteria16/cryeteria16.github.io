// The record shelf in Music › Albums, Horizon only (22 Dec 2026
// ). Our own build of a shelf: the album in the middle faces you, its neighbours stand open like pages, the rest show
// their spines. Swipe, wheel, arrow keys, the slider or (phones, when switched on) tilting flips through them; a tap on the
// middle one slides the record out and plays the album. Turned sideways on a phone it fills the screen.
// Light on purpose: only the records on screen exist, only transforms change, a frame is worked out only while something
// moves (it stops by itself), covers are the small ones the PC already makes and are asked for only near the middle.
const calm = matchMedia('(prefers-reduced-motion: reduce)'); const coarse = matchMedia('(pointer: coarse)');
export const sideways = matchMedia('(orientation: landscape) and (max-height: 520px) and (pointer: coarse)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TILT = 'lair.shelf.tilt';
if (!document.querySelector('link[data-shelf]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/shelf.css?v=4'; l.dataset.shelf = ''; document.head.append(l); }

// `flow`: the same records as a cover flow, for Music › Listen (2 Jan 2027): big covers and their reflections, no spines, no
// record, no words of its own. `said(album, still)` hears which one is in the middle.
export function create({ icon, esc, play, open, playing, toast, flow = false, said }) {
  const el = document.createElement('section'); el.className = flow ? 'ms ms-flow' : 'ms'; el.setAttribute('aria-label', 'Record shelf');
  el.innerHTML = `<div class="ms-glow" aria-hidden="true"></div><div class="ms-stage" tabindex="0" role="group" aria-label="Your records. Left and right arrows flip through them, Enter plays."><div class="ms-cam"></div></div>
    <div class="ms-foot"><button type="button" class="ms-words" data-ms="open"><b></b><span></span></button>
    <div class="ms-btns"><button type="button" class="round" data-ms="tilt" aria-pressed="false" aria-label="Flip by tilting the phone" title="Flip by tilting the phone" hidden><svg class="ic" viewBox="0 0 24 24"><rect x="8" y="3" width="8" height="14" rx="2" transform="rotate(18 12 10)"/><path d="M4 17c2 3 5 4 8 4s6-1 8-4M4 21v-4h4"/></svg></button><button type="button" class="round" data-ms="any" aria-label="Pick one for me" title="Pick one for me">${icon('shuffle')}</button><button type="button" class="round" data-ms="full" aria-label="Fill the screen" title="Fill the screen">${icon('full')}</button><button type="button" class="play-btn" data-ms="play" aria-label="Play this album"></button></div></div>
    <input type="range" class="ms-range" min="0" step="1" value="0" aria-label="Go along the shelf"><button type="button" class="round ms-x" data-ms="close" aria-label="Close the shelf">${icon('x')}</button>`;
  const q = (s) => el.querySelector(s); const stage = q('.ms-stage'); const cam = q('.ms-cam'); const range = q('.ms-range');
  let list = []; let pos = 0; let vel = 0; let goal = null; let w = 200; let gap = 150; let step = 22; let extra = 60; let side = 6; let raf = 0; let last = 0; let shown = -1;
  let lean = 0; let leanTo = 0; let nod = 0; let nodTo = 0; let drag = null; let slot = null; let full = false; let onScreen = false; let flip = 0; let settledAt = -1;
  const live = new Map(); const pool = [];
  const disc = document.createElement('div'); disc.className = 'ms-disc'; disc.innerHTML = '<i></i>';

  // ---------- the records that exist ----------
  function record(i) {
    const r = pool.pop() || (() => { const d = document.createElement('div'); d.className = 'ms-rec'; d.innerHTML = '<div class="ms-cover"><span></span><img alt="" decoding="async" draggable="false"></div><div class="ms-spine"><span></span></div>'; const img = d.querySelector('img'); img.onload = () => d.classList.add('ok'); return { d, img, spine: d.querySelector('.ms-spine'), name: d.querySelector('.ms-cover span'), back: d.querySelector('.ms-spine span') }; })();
    const a = list[i]; r.i = i; r.url = ''; r.at = ''; r.flat = null; r.d.dataset.i = i; r.d.classList.remove('ok'); r.d.style.setProperty('--h', a.hue); r.name.textContent = a.title; r.back.textContent = `${a.title}  ·  ${a.artist}`; r.img.removeAttribute('src'); r.spine.style.backgroundImage = '';
    cam.append(r.d); live.set(i, r); return r;
  }
  function drop(i) { const r = live.get(i); live.delete(i); if (disc.parentNode === r.d) disc.remove(); r.d.remove(); if (pool.length < 40) pool.push(r); }
  function art(r) { const u = list[r.i].url; if (!u || r.url === u) return; r.url = u; r.img.src = u; r.spine.style.backgroundImage = `linear-gradient(rgba(0,0,0,.42), rgba(0,0,0,.42)), url("${u.replace(/"/g, '%22')}")`; }

  function size() {
    const W = stage.clientWidth; const H = stage.clientHeight; if (!W || !H) return;
    if (flow) { w = Math.round(Math.min(H * 0.73, W * 0.6, 420)); gap = w * 0.83; step = w * 0.3; extra = 0; side = Math.ceil((W / 2 - gap) / step) + 2; el.style.setProperty('--w', `${w}px`); stage.style.perspective = `${Math.round(w * 3.4)}px`; for (const r of live.values()) r.at = ''; draw(); return; }
    w = Math.round(full ? Math.min(H * 0.74, W * 0.62, 460) : Math.min(H * 0.8, W * 0.43, 250)); gap = w * 0.64; step = Math.max(17, w * 0.1, (W / 2 - gap) / 11); extra = w * 0.42; side = Math.min(17, Math.ceil((W / 2 - gap) / step) + 3);
    el.style.setProperty('--w', `${w}px`); el.style.setProperty('--t', `${Math.round(Math.min(step * 0.78, Math.max(14, w * 0.085)))}px`); stage.style.perspective = `${Math.round(w * 4.2)}px`; for (const r of live.values()) r.at = '';
    draw();
  }
  function draw() {
    const from = Math.max(0, Math.ceil(pos - side)); const to = Math.min(list.length - 1, Math.floor(pos + side));
    for (const i of [...live.keys()]) if (i < from || i > to) drop(i);
    const slow = Math.abs(vel) < 14;
    for (let i = from; i <= to; i++) {
      const r = live.get(i) || record(i); const d = i - pos; const a = Math.abs(d); const s = d < 0 ? -1 : 1; const k = Math.min(1, a); const e = k * k * (3 - 2 * k); const u = Math.max(0, a - 1);
      const x = s * (gap * e + step * u + extra * (1 - Math.exp(-u / 1.8))); const ry = -s * (flow ? e * 46 : e * 58 + 24 * (1 - Math.exp(-u / 2.2))); const z = flow ? w * 0.1 * (1 - e) - e * w * 0.06 : w * 0.22 * (1 - e) - Math.min(90, u * 7);
      const at = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg)`; if (at !== r.at) { r.at = at; r.d.style.transform = at; }
      if (r.right !== (d > 0)) { r.right = d > 0; r.d.classList.toggle('r', r.right); }
      if (slow || a < 2) art(r);
    }
    cam.style.transform = `rotateX(${nod.toFixed(2)}deg) rotateY(${lean.toFixed(2)}deg)`;
    const n = clamp(Math.round(pos), 0, list.length - 1); if (n !== shown) words(n);
  }
  function words(n) {
    shown = n; const a = list[n]; if (!a) return; if (flow) { said?.(a, false); return; } q('.ms-words b').textContent = a.title; q('.ms-words span').textContent = `${a.artist} · ${a.n} ${a.n === 1 ? 'song' : 'songs'}`; range.value = n; range.setAttribute('aria-valuetext', `${a.title}, ${a.artist}`); if (full && !drag?.quiet && coarse.matches) { try { navigator.vibrate?.(4); } catch {} } tune();
  }
  // the middle record slides out while its album plays; the glow behind takes the cover's own colours
  function tune() {
    const a = list[shown]; if (!a) return; if (flow) { if (goal === null && !drag && !flip) said?.(a, true); return; } const on = playing(a.key); const b = q('[data-ms="play"]'); if (b.dataset.on !== String(on)) { b.dataset.on = on; if (!window.lairPlay?.(b, on)) b.innerHTML = on ? icon('pause') : '<svg class="ic fill" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>'; b.setAttribute('aria-label', on ? 'Pause' : 'Play this album'); }
    const r = live.get(shown); const still = goal === null && !drag && !flip;
    if (on && still && r) { if (disc.parentNode !== r.d) { r.d.prepend(disc); disc.style.setProperty('--h', a.hue); disc.firstChild.style.backgroundImage = a.url ? `url("${a.url}")` : ''; } requestAnimationFrame(() => r.d.classList.add('out')); }
    for (const x of live.values()) if (x !== r || !on || !still) x.d.classList.remove('out');
    el.classList.toggle('playing', on);
    if (still && full && settledAt !== shown) { settledAt = shown; el.style.setProperty('--glow', a.url ? `url("${a.url}")` : `linear-gradient(hsl(${a.hue} 40% 40%), hsl(${a.hue} 40% 20%))`); }
  }

  // ---------- movement: one spring; it sleeps when nothing moves ----------
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    raf = 0; const dt = Math.min(0.034, (now - last) / 1000) || 0.016; last = now; let busy = false;
    if (flip && !drag) { vel = flip; pos += flip * dt; if (pos <= 0 || pos >= list.length - 1) { pos = clamp(pos, 0, list.length - 1); flip = 0; vel = 0; } goal = null; busy = true; }
    else if (goal !== null && !drag) {
      const far = Math.abs(goal - pos); const k = clamp(15 / Math.sqrt(far + 1), 4.6, 11); // a long way: unhurried; the last one: firm
      for (let n = 0; n < 2; n++) { vel += (k * k * (goal - pos) - 1.75 * k * vel) * dt / 2; pos += vel * dt / 2; }
      if (Math.abs(goal - pos) < 0.0015 && Math.abs(vel) < 0.02) { pos = goal; vel = 0; goal = null; } else busy = true;
    }
    const f = 1 - Math.exp(-dt * 9); lean += (leanTo - lean) * f; nod += (nodTo - nod) * f; if (Math.abs(leanTo - lean) > 0.04 || Math.abs(nodTo - nod) > 0.04) busy = true;
    draw(); if (busy) wake(); else tune();
  }
  function go(n, speed) { flip = 0; goal = clamp(Math.round(n), 0, list.length - 1); if (speed !== undefined) vel = speed; if (calm.matches) { pos = goal; vel = 0; goal = null; draw(); tune(); return; } for (const x of live.values()) x.d.classList.remove('out'); wake(); }

  stage.addEventListener('pointerdown', (e) => {
    if (e.button || (e.pointerType === 'touch' && e.clientX < 24)) return; // the left edge is the swipe back
    drag = { x: e.clientX, y: e.clientY, pos, t: performance.now(), px: e.clientX, v: 0, moved: false, hit: e.target.closest('.ms-rec') }; vel = 0; goal = null; flip = 0;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !drag) { const b = stage.getBoundingClientRect(); leanTo = ((e.clientX - b.left) / b.width - 0.5) * 9; nodTo = -((e.clientY - b.top) / b.height - 0.5) * 5; if (!calm.matches) wake(); return; }
    if (!drag) return; const dx = e.clientX - drag.x;
    if (!drag.moved) { if (Math.abs(dx) < 6) return; if (Math.abs(e.clientY - drag.y) > Math.abs(dx) * 1.4 && !full) { drag = null; go(pos); return; } drag.moved = true; drag.x = e.clientX; try { stage.setPointerCapture(e.pointerId); } catch {} for (const x of live.values()) x.d.classList.remove('out'); return; }
    const now = performance.now(); const per = w * 0.36; pos = drag.pos - dx / per; const end = list.length - 1; if (pos < 0) pos *= 0.35; else if (pos > end) pos = end + (pos - end) * 0.35;
    const gapT = Math.max(1, now - drag.t); drag.v = drag.v * 0.6 + (-(e.clientX - drag.px) / per / gapT * 1000) * 0.4; drag.t = now; drag.px = e.clientX; vel = drag.v; wake();
  });
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null;
    if (!d.moved) { if (e.type === 'pointercancel') { go(pos); return; } const i = d.hit ? Number(d.hit.dataset.i) : -1; if (i >= 0 && i !== Math.round(pos)) go(i); else { go(pos); if (i >= 0) play(list[i]); } return; }
    const v = performance.now() - d.t > 90 ? 0 : clamp(d.v, -60, 60); go(pos + v * 0.32, v);
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('pointerleave', () => { leanTo = nodTo = 0; if (!drag) wake(); });
  let wheelN = 0; stage.addEventListener('wheel', (e) => { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : full ? e.deltaY : 0; if (!d) return; e.preventDefault(); if (goal === null) wheelN = pos; wheelN = clamp(wheelN + d / 100, 0, list.length - 1); go(wheelN); if (goal !== null) wheelN = clamp(wheelN, goal - 0.5, goal + 0.5); }, { passive: false });
  stage.addEventListener('keydown', (e) => { const n = goal ?? Math.round(pos); const to = { ArrowLeft: n - 1, ArrowRight: n + 1, PageUp: n - 10, PageDown: n + 10, Home: 0, End: list.length - 1 }[e.key]; if (to !== undefined) { e.preventDefault(); go(to); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(list[shown]); } });
  range.addEventListener('input', () => go(Number(range.value)));
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-ms]')?.dataset.ms; if (!b) return; const a = list[shown];
    if (b === 'play') play(a); else if (b === 'open') { setFull(false); open(a); } else if (b === 'any') { let n = shown; while (n === shown && list.length > 1) n = Math.floor(Math.random() * list.length); go(n); } else if (b === 'full') setFull(true); else if (b === 'close') setFull(false); else if (b === 'tilt') tiltAsk(!tiltOn); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && full && !document.querySelector('.overlay.active')) { e.preventDefault(); e.stopImmediatePropagation(); setFull(false); } }, true);

  // ---------- tilting (phones). An iPhone asks for permission, and only from a tap ----------
  let tiltOn = false; let hears = false; let zero = null; const tb = q('[data-ms="tilt"]'); const want = () => { try { return localStorage.getItem(TILT) === '1'; } catch { return false; } };
  const canTilt = coarse.matches && 'DeviceOrientationEvent' in window && isSecureContext; tb.hidden = !canTilt || flow;
  function heard(e) {
    if (e.gamma === null || drag) return; const o = (screen.orientation?.angle ?? window.orientation ?? 0) % 360; // left-right, whichever way the phone is held
    const v = o === 90 ? e.beta : o === 270 || o === -90 ? -e.beta : o === 180 ? -e.gamma : e.gamma; if (zero === null || Math.abs(v - zero) > 60) { zero = v; return; }
    zero += (v - zero) * 0.0016; const x = v - zero; const t = clamp(x, -24, 24) * -0.5; const was = flip; // how the owner holds it slowly becomes straight ahead
    flip = Math.abs(x) > 12 ? Math.sign(x) * Math.min(6, (Math.abs(x) - 12) * 0.28 + 0.6) : 0; if ((flip > 0 && pos >= list.length - 1) || (flip < 0 && pos <= 0)) flip = 0;
    if (was && !flip) go(pos + clamp(was, -1, 1) * 0.3); if (Math.abs(t - leanTo) > 0.3 || flip) { leanTo = t; wake(); }
  }
  function ears() { const on = tiltOn && (onScreen || full) && !document.hidden && !calm.matches; if (on === hears) return; hears = on; zero = null; if (on) addEventListener('deviceorientation', heard); else { removeEventListener('deviceorientation', heard); flip = 0; leanTo = nodTo = 0; if (list.length) go(pos); } }
  const paintTilt = () => { tb.classList.toggle('on', tiltOn); tb.setAttribute('aria-pressed', String(tiltOn)); };
  async function tiltAsk(on, quiet) {
    if (!on) { tiltOn = false; try { localStorage.removeItem(TILT); } catch {} paintTilt(); ears(); return; }
    try { if (typeof DeviceOrientationEvent.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') throw new Error('no'); tiltOn = true; try { localStorage.setItem(TILT, '1'); } catch {} }
    catch { if (!quiet) toast('This phone did not allow it. Swiping still works.', 'error'); }
    paintTilt(); ears();
  }
  if (canTilt && want() && !flow) { if (typeof DeviceOrientationEvent.requestPermission !== 'function') tiltAsk(true, true); else stage.addEventListener('click', () => { if (!tiltOn && want()) tiltAsk(true, true); }, { once: true }); }
  document.addEventListener('visibilitychange', ears);
  new IntersectionObserver((l) => { onScreen = l[l.length - 1].isIntersecting; ears(); }).observe(stage);
  new ResizeObserver(size).observe(stage);

  // ---------- the whole screen ----------
  let byTurn = false; let turnedAway = false; let backTo = null; const shut = [];
  function setFull(on, turned = false) {
    if (on === full || (on && !list.length)) return; full = on; byTurn = on && turned; if (!on && sideways.matches) turnedAway = true;
    el.classList.toggle('ms-full', on); document.body.classList.toggle('ms-on', on); settledAt = -1;
    if (on) { backTo = document.activeElement; slot = el.parentNode; document.body.append(el); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); for (const c of document.body.children) if (c !== el && c.id !== 'toast-container' && !c.inert && !/^(SCRIPT|svg|STYLE)$/.test(c.tagName) && !c.classList.contains('overlay')) { c.inert = true; shut.push(c); } }
    else { for (const c of shut.splice(0)) c.inert = false; el.removeAttribute('role'); el.removeAttribute('aria-modal'); if (slot?.isConnected) slot.append(el); else el.remove(); }
    range.hidden = !on || list.length < 8; size(); draw(); tune(); ears(); (on ? stage : backTo?.isConnected ? backTo : stage).focus({ preventScroll: true });
  }
  function turned(may) { if (!sideways.matches) { turnedAway = false; if (full && byTurn) setFull(false); } else if (may && !full && !turnedAway) setFull(true, true); }

  return {
    el, turned, tune, place(s) { slot = s; if (!full) s.append(el); }, close: () => setFull(false), isFull: () => full,
    set(albums, mid) { // the list as Music has it now; the same record stays in the middle
      const key = list[shown]?.key; const same = albums.length === list.length && albums.every((a, i) => a.key === list[i].key);
      list = albums.map((a) => { let h = 0; for (const c of a.key) h = (h * 31 + c.charCodeAt(0)) % 360; return { ...a, hue: h }; }); range.max = Math.max(0, list.length - 1); range.hidden = !full || list.length < 8;
      if (same) { for (const r of live.values()) art(r); tune(); return; }
      for (const i of [...live.keys()]) drop(i); const at = list.findIndex((a) => a.key === (mid ?? key)); pos = Math.max(0, at >= 0 ? at : Math.min(list.length - 1, 3)); vel = 0; goal = null; shown = -1; if (list.length) { size(); draw(); tune(); }
    },
    middle: () => list[shown] || null, step(n) { go((goal ?? Math.round(pos)) + n); },
    to(key) { const i = list.findIndex((a) => a.key === key); if (i >= 0) go(i); },
  };
}
