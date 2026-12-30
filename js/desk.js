// The PC's screen inside the Trackpad (30 Dec 2026), loaded by pad.js. Owner only; the PC side is lair-server desk.js.
// Upright: the picture on top, the trackpad below it. Sideways: the picture fills the phone, with a joystick for the pointer
// on one side and click, right click and a scroll stick on the other.
//   on the picture: a tap clicks right there, held: a right click · one finger moves the pointer · two fingers zoom and shift
// The pointer is drawn here and told to the PC as a place, so it answers at once, also far from home. The picture follows it.
let P; let box; let pic; let g; let dot; let note; let side; let ws = null; let dec = null; let on = false; let far = false; let lane = '';
let list = []; let mon = 0; let W = 1920; let H = 1080; let at = null; let mine = 0; let told = ''; let frame = 0; let again = 0; let tries = 0; let jpg = false; let shown = 0; let firstAt = 0; let took = false;
const view = { x: 0, y: 0, loose: false }; let kind = 'arrow'; let heard = null;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wanted = () => P.store.get('lair.desk') !== '0';
export const seeing = () => on;
const wide = () => $('view-pad').classList.contains('wide');
const typing = () => $('view-pad').classList.contains('typing');
const zoomKey = () => (wide() ? 'lair.desk.zw' : 'lair.desk.zu');
let zoom = { zw: 1, zu: 2.2 };
const getZ = () => (wide() ? zoom.zw : zoom.zu); const setZ = (z) => { zoom[wide() ? 'zw' : 'zu'] = clamp(z, 1, 7); };

export function init(deps) {
  P = deps; jpg = typeof VideoDecoder !== 'function'; for (const k of ['zw', 'zu']) { const v = Number(P.store.get(`lair.desk.${k}`)); if (v >= 1 && v <= 7) zoom[k] = v; }
  box = document.createElement('div'); box.className = 'pad-screen'; box.id = 'pad-screen'; box.hidden = true; box.setAttribute('role', 'img'); box.setAttribute('aria-label', 'Your PC’s screen');
  box.innerHTML = '<canvas id="pad-pic"></canvas><svg id="pad-ptr" viewBox="0 0 24 24" aria-hidden="true"><path class="p-arrow" d="M4 2l15 12.2-6.6.7 3.7 6.9-2.7 1.4-3.6-7L5 20.6z"/><path class="p-text" d="M8 3h3l1 1 1-1h3M12 4v16M8 21h3l1-1 1 1h3"/></svg><p id="pad-note" role="status"></p>';
  $('pad-area').before(box); pic = $('pad-pic'); g = pic.getContext('2d', { alpha: false }); dot = $('pad-ptr'); note = $('pad-note');
  side = document.createElement('div'); side.className = 'pad-side'; side.id = 'pad-side';
  side.innerHTML = '<div class="pad-stick" id="pad-stick" role="application" aria-label="Joystick: moves the pointer"><i></i></div><div class="pad-fire"><div class="pad-roll" id="pad-roll" role="application" aria-label="Scroll stick"><i></i></div><div class="pad-keys2"><button data-k2="esc">Esc</button><button data-k2="enter">Enter</button></div><div class="pad-hit"><button id="pad-fr" aria-label="Right click">Right<br>click</button><button id="pad-fl" aria-label="Click">Click</button></div></div>';
  $('view-pad').append(side); hands();
  const b = document.createElement('button'); b.className = 'round'; b.id = 'pad-mon'; b.hidden = true; b.innerHTML = '<svg class="ic"><use href="#i-pc"/></svg><span></span>'; b.addEventListener('click', other); $('pad-more').before(b);
  const kb = document.createElement('button'); kb.className = 'round'; kb.id = 'pad-kb2'; kb.setAttribute('aria-label', 'Keyboard'); kb.innerHTML = '<svg class="ic"><use href="#i-keys"/></svg>'; kb.addEventListener('pointerdown', (e) => e.preventDefault()); kb.addEventListener('click', P.keyboard); $('pad-more').before(kb);
  note.addEventListener('click', () => { if (took) { took = false; open(lane, far); } });
  new ResizeObserver(() => lay(true)).observe(box);
}

// ---------- the line ----------
export async function open(base, isFar) {
  lane = base; far = isFar; if (!wanted() || ws || took) return; clearTimeout(again); on = true; document.body.classList.add('desk-on'); $('view-pad').classList.add('seeing'); box.hidden = false; turn(); if (!shown) say('Getting the picture…');
  let w; try { const t = await P.ticket(); if (!on || ws) return; w = new WebSocket(`${base.replace(/^http/, 'ws')}/api/desk?t=${encodeURIComponent(t)}&mon=${mon || Number(P.store.get('lair.desk.mon')) || 0}&far=${far ? 1 : 0}${jpg ? '&jpg=1' : ''}`); } catch { later(); return; }
  ws = w; w.binaryType = 'arraybuffer'; firstAt = 0; shown = 0;
  w.onmessage = (e) => { if (ws === w) (typeof e.data === 'string' ? words(e.data) : piece(e.data)); };
  w.onclose = (e) => { if (ws !== w) return; ws = null; clearInterval(w.beat); endDec(); if (!on) return; if (e.code === 4001) { took = true; say('Another device is showing the screen now. Tap to show it here.'); return; } later(); };
  w.beat = setInterval(() => { if (w.readyState === 1) w.send('{"ping":1}'); }, 15_000);
}
function later() { clearTimeout(again); if (!on || !P.live()) return; if (tries > 1) say('The picture dropped, trying again…'); again = setTimeout(() => open(lane, far), Math.min(8000, 700 * 2 ** tries++)); }
export function shut() { clearTimeout(again); stopStick(); const w = ws; ws = null; if (w) { clearInterval(w.beat); w.onclose = null; w.close(); } endDec(); told = ''; }
export function close() { shut(); on = false; took = false; tries = 0; shown = 0; at = null; box.hidden = true; $('pad-mon').hidden = true; document.body.classList.remove('desk-on'); $('view-pad').classList.remove('seeing', 'wide'); }
const say = (t) => { note.textContent = t || ''; note.hidden = !t; };
function words(s) {
  let d; try { d = JSON.parse(s); } catch { return; }
  if (d.screens) { list = d.screens; if (mon !== d.mon) at = null; mon = d.mon; const b = $('pad-mon'); b.hidden = list.length < 2; b.querySelector('span').textContent = nameOf(mon, true); b.setAttribute('aria-label', `Showing the ${nameOf(mon)}. Show the next one`); if (heard && !at) pointer(heard); }
  if (d.cfg) begin(d);
  if (d.off === true) { say('Windows gives no picture right now. It may be locked, or asking something only a real mouse can answer.'); } else if (d.off === false) say('');
}
function nameOf(id, short) { const i = list.findIndex((x) => x.id === id); if (list.length === 2) return `${i ? 'Right' : 'Left'} ${short ? 'screen' : 'monitor'}`; return short ? `Screen ${i + 1}` : `monitor ${i + 1}`; }
function other() { const i = list.findIndex((x) => x.id === mon); const n = list[(i + 1) % list.length]; if (!n || !ws) return; P.haptic('pick'); P.store.set('lair.desk.mon', String(n.id)); ws.send(JSON.stringify({ mon: n.id })); }

// ---------- the picture ----------
function endDec() { const d = dec; dec = null; try { if (d && d.state !== 'closed') d.close(); } catch { /* closed */ } }
function begin(d) {
  endDec(); let fresh = true; firstAt = 0; const from = shown;
  const x = new VideoDecoder({
    output: (f) => { const n = Math.round(f.timestamp / 1000); if (dec === x) paint(f, f.displayWidth, f.displayHeight); f.close(); if (dec === x) ack(n); },
    error: () => { if (dec === x) plain(); },
  });
  x.wants = () => { const w = fresh; fresh = false; return w; }; x.from = from; dec = x;
  try { x.configure({ codec: d.cfg, description: Uint8Array.from(atob(d.desc), (c) => c.charCodeAt(0)), optimizeForLatency: true }); } catch { plain(); }
}
function plain() { if (jpg) return; jpg = true; endDec(); const w = ws; ws = null; if (w) { clearInterval(w.beat); w.onclose = null; w.close(); } open(lane, far); } // this browser cannot read it that way: whole pictures instead
const ack = (n) => { if (ws?.readyState === 1) ws.send(`{"ack":${n}}`); };
function piece(buf) {
  const v = new DataView(buf); const whole = v.getUint8(0) === 1; const n = v.getUint32(1); const data = new Uint8Array(buf, 5);
  if (jpg) { createImageBitmap(new Blob([data], { type: 'image/jpeg' })).then((b) => { paint(b, b.width, b.height); b.close(); ack(n); }, () => ack(n)); return; }
  if (!dec || dec.state !== 'configured') return; firstAt ||= Date.now(); if (dec.from === shown && Date.now() - firstAt > 4000) { plain(); return; } // pieces come, nothing appears
  if (!whole && dec.wants()) return; if (whole) dec.wants();
  try { dec.decode(new EncodedVideoChunk({ type: whole ? 'key' : 'delta', timestamp: n * 1000, data })); } catch { plain(); }
}
function paint(img, w, h) {
  if (pic.width !== w || pic.height !== h) { pic.width = w; pic.height = h; } g.drawImage(img, 0, 0, w, h);
  if (!shown++) { say(''); tries = 0; } if (w && h && Math.abs(W / H - w / h) > .01) { W = 1920; H = Math.round(1920 * h / w); lay(true); } else if (shown === 1) lay(true);
}

// ---------- where one looks: the pointer stays well inside the picture ----------
function scaleNow() { const bw = box.clientWidth; const bh = box.clientHeight; const s = Math.min(bw / W, bh / H) * getZ(); return typing() ? Math.max(s, .4) : s; }
function lay(jump) {
  if (!on || !box.clientWidth) return; const bw = box.clientWidth; const bh = box.clientHeight; const s = scaleNow(); const vw = bw / s; const vh = bh / s;
  if (at && !view.loose) { const mx = vw * .3; const my = vh * .3; const x = at[0] / 1e5 * W; const y = at[1] / 1e5 * H; view.x = clamp(view.x, x - vw + mx, x - mx); view.y = clamp(view.y, y - vh + my, y - my); } else if (!at && jump && !view.loose) { view.x = (W - vw) / 2; view.y = (H - vh) / 2; }
  const over = wide() && !typing() ? 1 : 0; const ox = over * 140 / s; const oy = over * 50 / s; // sideways there is room under the thumbs
  view.x = vw >= W ? (W - vw) / 2 : clamp(view.x, -ox, W - vw + ox); view.y = vh >= H ? (H - vh) / 2 : clamp(view.y, 0, H - vh + oy);
  pic.style.width = `${W}px`; pic.style.height = `${H}px`; pic.style.transform = `translate(${-view.x * s}px, ${-view.y * s}px) scale(${s})`;
  dot.style.display = at && kind !== 'none' ? '' : 'none'; if (at) dot.style.transform = `translate(${(at[0] / 1e5 * W - view.x) * s}px, ${(at[1] / 1e5 * H - view.y) * s}px)`;
}
// a place on the glass, as a place on the monitor; null beside the picture
function spot(cx, cy) { const r = box.getBoundingClientRect(); const s = scaleNow(); const x = ((cx - r.left) / s + view.x) / W; const y = ((cy - r.top) / s + view.y) / H; return x < 0 || y < 0 || x > 1 || y > 1 ? null : [x * 1e5, y * 1e5]; }

// ---------- the pointer ----------
export function pointer(p) { const [m, x, y, k] = heard = p; // the PC says where it is: believed when nothing was moved here just now
  if (m !== mon) { if (Date.now() - mine > 700) { at = null; lay(); } return; } if (k !== kind) { kind = k; dot.classList.toggle('text', k === 'text'); $('pad-kb2').classList.toggle('want', k === 'text'); $('pad-kb').classList.toggle('want', k === 'text'); }
  if (Date.now() - mine > 500) { at = [x, y]; view.loose = false; } lay();
}
function go(x, y) { at = [clamp(x, 0, 1e5), clamp(y, 0, 1e5)]; mine = Date.now(); frame ||= requestAnimationFrame(flush); }
export function flush() {
  cancelAnimationFrame(frame); frame = 0; lay(); if (!at || !mon) return; if (P.busy()) { frame = requestAnimationFrame(flush); return; }
  const t = `${mon},${Math.round(at[0])},${Math.round(at[1])}`; if (t === told) return; told = t; P.send({ at: t.split(',').map(Number) });
}
export function move(dx, dy) { if (!shown) return false; const a = at || [5e4, 5e4]; view.loose = false; go(a[0] + dx / W * 1e5, a[1] + dy / H * 1e5); return true; }
const press = (b, d) => { if (!at) go(5e4, 5e4); told = ''; flush(); P.send(d === undefined ? { b } : { b, d }); }; // always at the place seen here

// ---------- fingers on the picture, the joystick, the buttons ----------
let sticks = []; const stopStick = () => { sticks.forEach((s) => s.stop()); };
function stick(el, zone, onPush) {
  const knob = el.querySelector('i'); let id = null; let raf = 0; let x = 0; let y = 0; let t0 = 0; const R = zone;
  const run = (t) => { const dt = Math.min(.05, (t - t0) / 1000); t0 = t; const d = Math.min(1, Math.hypot(x, y)); if (d > .1) onPush(x / d, y / d, (d - .1) / .9, dt); raf = requestAnimationFrame(run); };
  const set = (e) => { const r = el.getBoundingClientRect(); x = (e.clientX - r.left - r.width / 2) / R; y = (e.clientY - r.top - r.height / 2) / R; const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; } knob.style.transform = el.id === 'pad-roll' ? `translateY(${y * R}px)` : `translate(${x * R}px, ${y * R}px)`; };
  const stop = () => { if (id === null) return; id = null; cancelAnimationFrame(raf); x = y = 0; knob.style.transform = ''; el.classList.remove('on'); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; try { el.setPointerCapture(id); } catch { /* gone */ } el.classList.add('on'); P.haptic('tap'); P.awake(); set(e); t0 = performance.now(); raf = requestAnimationFrame(run); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, (e) => { if (e.pointerId === id) stop(); });
  el.addEventListener('contextmenu', (e) => e.preventDefault()); return { stop };
}
function hands() {
  sticks = [stick($('pad-stick'), 42, (x, y, d, dt) => { const v = P.speed() * (50 + 1500 * d ** 2.2) / Math.sqrt(getZ()); move(x * v * dt, y * v * dt); }),
    stick($('pad-roll'), 34, (() => { let sum = 0; return (x, y, d, dt) => { sum -= Math.sign(y) * Math.abs(y) * d ** 1.4 * 3600 * dt; const n = Math.trunc(sum); if (Math.abs(n) >= 12) { sum -= n; P.send({ w: [n, 0] }); } }; })())];
  for (const [id, b] of [['pad-fl', 'l'], ['pad-fr', 'r']]) {
    const el = $(id); let down = false; const off = () => { if (!down) return; down = false; el.classList.remove('on'); press(b, 0); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } down = true; el.classList.add('on'); P.haptic('tap'); press(b, 1); P.awake(); });
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(b); } });
  }
  side.addEventListener('click', (e) => { const b = e.target.closest('[data-k2]'); if (b) { P.haptic('tap'); P.send({ k: b.dataset.k2 }); } });
  const pts = new Map(); let most = 0; let went = 0; let t0 = 0; let hold = 0; let was = null; let lastTap = 0; let pinch = null; let mouse = '';
  const two = () => { const [a, b] = [...pts.values()]; const r = box.getBoundingClientRect(); return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }; };
  box.addEventListener('pointerdown', (e) => {
    if (e.target === note && took) return; e.preventDefault(); if (!typing()) document.activeElement?.blur?.(); P.awake(); if (!shown) return; try { box.setPointerCapture(e.pointerId); } catch { /* gone */ }
    if (e.pointerType === 'mouse') { const p = spot(e.clientX, e.clientY); if (!p) return; go(...p); mouse = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l'; press(mouse, 1); return; }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); clearTimeout(hold);
    if (pts.size === 1) { most = 1; went = 0; t0 = e.timeStamp; const { clientX: x, clientY: y } = e; hold = setTimeout(() => { hold = 0; const p = most === 1 && went < 10 && spot(x, y); if (p) { most = 9; go(...p); press('r'); P.haptic('ok'); } }, 480); }
    else if (pts.size === 2) { most = Math.max(most, 2); pinch = { ...two(), z: getZ() }; }
  });
  box.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { const p = shown && spot(e.clientX, e.clientY); if (p) go(...p); return; }
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x; const dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; went += Math.hypot(dx, dy);
    if (pts.size === 2 && pinch) {
      const n = two(); const s0 = scaleNow(); const px = pinch.x / s0 + view.x; const py = pinch.y / s0 + view.y; setZ(pinch.z * n.d / pinch.d); const s = scaleNow();
      view.loose = true; view.x = px - n.x / s; view.y = py - n.y / s; pinch.x = n.x; pinch.y = n.y; lay();
    } else if (most === 1 && went > 8) { clearTimeout(hold); const v = Math.hypot(dx, dy); const k = P.speed() * (1.1 + Math.min(1.6, v * .12)); move(dx * k, dy * k); }
  });
  const up = (e) => {
    if (e.pointerType === 'mouse') { if (mouse) { press(mouse, 0); mouse = ''; } return; }
    if (!pts.delete(e.pointerId)) return; if (pts.size) { pinch = null; return; } clearTimeout(hold); if (most === 2) P.store.set(zoomKey(), String(getZ())); pinch = null;
    if (e.type !== 'pointerup' || most !== 1 || went > 8 || e.timeStamp - t0 > 470) return;
    let p = spot(e.clientX, e.clientY); if (!p) return; if (was && e.timeStamp - lastTap < 330 && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 34) p = was.p; // the second tap lands where the first did
    was = { x: e.clientX, y: e.clientY, p }; lastTap = e.timeStamp; view.loose = true; go(...p); press('l'); P.haptic('tap');
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('contextmenu', (e) => e.preventDefault());
  box.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey) { setZ(getZ() * (e.deltaY < 0 ? 1.1 : .9)); lay(); return; } P.send({ w: [Math.round(-e.deltaY * 1.2), Math.round(e.deltaX * 1.2)] }); }, { passive: false });
}
// upright or sideways: by the shape of the page itself, not of what the phone's keyboard leaves of it
export function turn() { if (!on) return; const v = $('view-pad').classList; v.toggle('wide', innerWidth > innerHeight * 1.05 || (v.contains('wide') && typing() && innerWidth > 500)); v.toggle('lefty', P.store.get('lair.desk.hand') === 'r'); lay(true); }
export function menu() {
  if (!P.can()) return []; const l = [{ label: wanted() ? 'Hide the PC’s screen, only the trackpad' : 'Show the PC’s screen', icon: 'pc', run: () => { P.store.set('lair.desk', wanted() ? '0' : '1'); if (wanted()) P.again(); else close(); } }];
  if (on) l.push({ label: getZ() > 1.02 ? 'Show the whole screen' : 'Come closer', icon: 'search', run: () => { setZ(getZ() > 1.02 ? 1 : 2.2); P.store.set(zoomKey(), String(getZ())); view.loose = false; lay(true); } });
  if (on && wide()) l.push({ label: P.store.get('lair.desk.hand') === 'r' ? 'Joystick on the left' : 'Joystick on the right', icon: 'repeat', run: () => { P.store.set('lair.desk.hand', P.store.get('lair.desk.hand') === 'r' ? 'l' : 'r'); turn(); } });
  return l;
}
