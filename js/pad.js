// Trackpad (27 Dec 2026): the phone or iPad as the PC's trackpad and keyboard. Owner only, loaded by lair.js when opened.
// The PC side is lair-server hands.js. One open line to the PC: over the home Wi-Fi when the PC's home door answers,
// else through the internet. Nothing is sent while nothing is touched, apart from a small sign of life every 15 seconds.
//   one finger: move · tap: click · tap, then hold and move: drag · two fingers: scroll · tap with two: right click
//   three fingers up: every open window · down: the desktop
// Typing: what is in the box is compared with what the PC was sent, and only the difference goes, so autocorrect,
// swipe typing, dictation and any language come out right.
// The PC's screen, and the joystick when the phone lies sideways: js/desk.js, loaded when the PC says it can show it (30 Dec 2026).
import * as desk from './desk.js?v=1';
let C; let bound = false; let can = false; let ws = null; let on = false; let tries = 0; let again = 0; let beat = 0; let lane = ''; let laneBad = 0; let lock = null; let idle = 0;
const $ = (id) => document.getElementById(id);
const SPEEDS = { 0.7: 'Slow', 1: 'Normal', 1.5: 'Fast', 2.1: 'Very fast' };
const speed = () => Number(C.store.get('lair.pad.speed')) || 1;
const flip = () => C.store.get('lair.pad.flip') === '1';

export function init(deps) {
  C = deps; if (bound) return; bound = true;
  if (!document.querySelector('link[data-pad]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/pad.css?v=3'; l.dataset.pad = '1'; document.head.appendChild(l); }
  glass($('pad-area')); typing(); buttons();
  desk.init({ store: C.store, haptic: C.haptic, speed, send, awake, keyboard: () => $('pad-kb').click(), can: () => can, live: () => !!ws, busy: () => (ws?.bufferedAmount || 0) > 1500, again: look, ticket: async () => (await C.postJSON('/api/pad/ticket', {})).t });
  window.addEventListener('resize', () => { if (C.current() === 'pad') desk.turn(); });
  $('pad-more').addEventListener('click', menu);
  document.addEventListener('visibilitychange', () => { if (C.current() !== 'pad') return; if (document.visibilityState === 'visible') open(); else shut(); });
  window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
}
export function show() { on = true; tries = 0; fit(); open(); awake(); }
export function leave() { on = false; shut(); desk.close(); $('pad-text').blur(); lock?.release().catch(() => {}); lock = null; clearTimeout(idle); }
// the page ends where the phone's keyboard begins
function fit() { if (C.current() !== 'pad') return; const v = window.visualViewport; const s = $('view-pad').style; s.setProperty('--pad-h', `${Math.round(v ? v.height : innerHeight)}px`); s.setProperty('--pad-y', `${Math.round(v ? v.offsetTop : 0)}px`); desk.turn(); }
// the screen stays on while it is used, and for three minutes after
async function awake() {
  clearTimeout(idle); idle = setTimeout(() => { lock?.release().catch(() => {}); lock = null; }, desk.seeing() ? 900_000 : 180_000);
  if (lock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
}

// ---------- the line ----------
const say = (t, bad) => { const s = $('pad-say'); s.textContent = t; s.classList.toggle('bad', !!bad); };
function reach(base, t, ms) {
  return new Promise((resolve) => {
    let w; try { w = new WebSocket(`${base.replace(/^http/, 'ws')}/api/pad?t=${encodeURIComponent(t)}`); } catch { resolve(null); return; }
    const no = () => { clearTimeout(timer); w.onopen = w.onclose = w.onerror = null; try { w.close(); } catch { /* never opened */ } resolve(null); };
    const timer = setTimeout(no, ms); w.onclose = w.onerror = no;
    w.onopen = () => { clearTimeout(timer); w.onclose = w.onerror = null; resolve(w); };
  });
}
let opening = false;
async function open() {
  if (opening || ws || !on) return; opening = true; clearTimeout(again); if (!tries) say('Reaching your PC…');
  let w = null;
  try {
    const ticket = async () => { const r = await C.postJSON('/api/pad/ticket', {}); can = !!r.desk; return r.t; };
    if (Date.now() - laneBad > 120_000) { w = await reach(C.HOME_LANE, await ticket(), 1500); lane = 'home'; if (!w) laneBad = Date.now(); }
    if (!w && on) { w = await reach(C.TUNNEL_URL, await ticket(), 9000); lane = 'far'; }
    if (!w) throw new Error('No line to your PC');
  } catch (e) { opening = false; if (on) { say(e.offline ? 'Your PC is asleep' : e.status === 404 ? 'Your PC is still getting this update. Try again in a few minutes.' : e.message || 'No line to your PC', true); later(); } return; }
  opening = false;
  if (!on || document.visibilityState !== 'visible') { w.close(); return; }
  ws = w; tries = 0; $('view-pad').classList.add('live'); say(lane === 'home' ? 'Connected over your Wi-Fi' : 'Connected through the internet, a little slower');
  w.onmessage = (e) => { let d; try { d = JSON.parse(e.data); } catch { return; } if (d.p) { if (desk.seeing()) desk.pointer(d.p); return; } if (d.locked === true) say('Windows is locked. Its sign-in screen only takes a real keyboard', true); else if (d.locked === false) say('Connected'); };
  w.onclose = () => { if (ws !== w) return; ws = null; clearInterval(beat); $('view-pad').classList.remove('live'); desk.shut(); if (on && document.visibilityState === 'visible') { say('The line dropped, trying again…', true); later(); } };
  clearInterval(beat); beat = setInterval(() => send({ ping: 1 }), 15_000); look();
}
function look() { if (ws && can && desk.wanted()) desk.open(lane === 'home' ? C.HOME_LANE : C.TUNNEL_URL, lane !== 'home'); }
function later() { clearTimeout(again); again = setTimeout(open, Math.min(8000, 600 * 2 ** tries++)); }
function shut() { clearTimeout(again); clearInterval(beat); const w = ws; ws = null; if (w) { w.onclose = null; w.close(); } $('view-pad').classList.remove('live'); desk.shut(); }
const send = (o) => { if (ws?.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };

// ---------- the glass ----------
// Moves are added up and go once a frame, and wait while the line is still busy with the last ones.
const sum = { x: 0, y: 0, sx: 0, sy: 0 }; let frame = 0;
function flush() {
  frame = 0; if (!ws) { sum.x = sum.y = sum.sx = sum.sy = 0; return; }
  if (ws.bufferedAmount > 1500) { frame = requestAnimationFrame(flush); return; }
  const x = Math.trunc(sum.x); const y = Math.trunc(sum.y); const a = Math.trunc(sum.sx); const b = Math.trunc(sum.sy);
  if (x || y) { sum.x -= x; sum.y -= y; if (!desk.seeing() || !desk.move(x, y)) send({ m: [x, y] }); else desk.flush(); } if (a || b) { sum.sx -= a; sum.sy -= b; send({ w: [b, a] }); }
}
const soon = () => { frame ||= requestAnimationFrame(flush); };
function glass(el) {
  const pts = new Map(); let start = 0; let most = 0; let far = 0; let lastTap = 0; let tapX = 0; let tapY = 0; let drag = false; let spin = 0; let vx = 0; let vy = 0; let lastT = 0; let swipe = null;
  const stopSpin = () => { cancelAnimationFrame(spin); spin = 0; };
  const roll = () => { vx *= .95; vy *= .95; if (Math.abs(vx) + Math.abs(vy) < .4) { spin = 0; return; } scroll(vx, vy); spin = requestAnimationFrame(roll); };
  const scroll = (dx, dy) => { const k = flip() ? -3 : 3; sum.sy += dy * k; sum.sx -= dx * k; soon(); }; // like a page under the fingers
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (document.activeElement !== $('pad-text')) document.activeElement?.blur?.();
    try { el.setPointerCapture(e.pointerId); } catch { /* already gone */ } stopSpin(); awake();
    if (!pts.size) { start = e.timeStamp; most = 0; far = 0; swipe = { x: 0, y: 0 }; if (e.timeStamp - lastTap < 280 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 40) drag = 'maybe'; }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp }); most = Math.max(most, pts.size); el.classList.add('on');
  });
  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x; const dy = e.clientY - p.y; const dt = Math.max(4, e.timeStamp - p.t); p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
    far += Math.hypot(dx, dy); if (far < 5 && e.timeStamp - start < 250) return; // a resting finger trembles
    if (most === 1) {
      if (drag === 'maybe') { drag = true; send({ b: 'l', d: 1 }); C.haptic('pick'); }
      const v = Math.hypot(dx, dy) / dt; const k = speed() * (.9 + Math.min(2.6, v * 1.5)); sum.x += dx * k; sum.y += dy * k; soon(); // a quick stroke goes further
    } else if (most === 2) { scroll(dx / pts.size, dy / pts.size); vx = vx * .6 + (dx / dt) * 16 * .4; vy = vy * .6 + (dy / dt) * 16 * .4; lastT = e.timeStamp; } else { swipe.x += dx / 3; swipe.y += dy / 3; }
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId) || pts.size) return; el.classList.remove('on');
    const short = e.type === 'pointerup' && e.timeStamp - start < 260 && far < 12;
    if (drag === true) { flush(); send({ b: 'l', d: 0 }); } else if (short && most <= 2) { send({ b: most === 2 ? 'r' : 'l' }); C.haptic('tap'); if (most === 1) { lastTap = drag ? 0 : e.timeStamp; tapX = e.clientX; tapY = e.clientY; } }
    else if (most === 2 && e.timeStamp - lastT < 60 && Math.abs(vx) + Math.abs(vy) > 2) { spin = requestAnimationFrame(roll); }
    else if (most >= 3 && Math.abs(swipe.y) > 40 && Math.abs(swipe.y) > Math.abs(swipe.x)) { send(swipe.y < 0 ? { k: 'tab', with: ['win'] } : { k: 'd', with: ['win'] }); C.haptic('ok'); }
    if (most !== 2) vx = vy = 0; drag = false;
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', () => { vx = vy = 0; });
}
function buttons() {
  for (const [id, b] of [['pad-l', 'l'], ['pad-r', 'r']]) { // held like a real button, so the other hand can drag
    const el = $(id); let down = false; const off = () => { if (!down) return; down = false; el.classList.remove('on'); flush(); desk.seeing() && desk.flush(); send({ b, d: 0 }); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } down = true; el.classList.add('on'); C.haptic('tap'); send({ b, d: 1 }); awake(); });
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); send({ b }); } });
  }
}

// ---------- the keyboard ----------
const NONE = '\u200b'; let was = ''; const held = new Set(); // NONE keeps one unseen letter in the box, so Backspace is noticed when it is empty
const NAMED = { Enter: 'enter', Tab: 'tab', Escape: 'esc', Delete: 'del', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'home', End: 'end', PageUp: 'pgup', PageDown: 'pgdn', F2: 'f2', F4: 'f4', F5: 'f5', F11: 'f11' };
const wipe = () => { was = ''; $('pad-text').value = NONE; };
const paintHeld = () => document.querySelectorAll('#pad-keys [data-hold]').forEach((b) => { b.classList.toggle('on', held.has(b.dataset.hold)); b.setAttribute('aria-pressed', held.has(b.dataset.hold)); });
function press(k, extra = []) { const w = [...new Set([...held, ...extra])]; send(w.length ? { k, with: w } : { k }); if (held.size) { held.clear(); paintHeld(); } }
function typing() {
  const t = $('pad-text'); wipe();
  $('pad-kb').addEventListener('click', () => { if (document.activeElement === t) { t.blur(); return; } t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); });
  t.addEventListener('focus', () => { $('view-pad').classList.add('typing'); $('pad-kb').setAttribute('aria-expanded', 'true'); setTimeout(fit, 50); });
  t.addEventListener('blur', () => { $('view-pad').classList.remove('typing'); $('pad-kb').setAttribute('aria-expanded', 'false'); wipe(); setTimeout(fit, 50); });
  t.addEventListener('input', () => {
    awake(); const raw = t.value; const now = raw.replaceAll(NONE, '');
    if (!raw.includes(NONE) && !was && !now) { press('back'); wipe(); return; }
    if (held.size && now.length === was.length + 1 && now.startsWith(was) && /[a-z0-9]/i.test(now.at(-1))) { press(now.at(-1).toLowerCase()); wipe(); return; } // Ctrl was tapped first
    const a = [...was]; const b = [...now]; let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    for (let n = a.length - i; n > 0; n--) send({ k: 'back' });
    const add = b.slice(i).join(''); if (add) send({ t: add }); was = now;
    if (/\n/.test(add) || now.length > 400) wipe(); else if (!raw.startsWith(NONE)) { t.value = NONE + now; t.setSelectionRange(t.value.length, t.value.length); }
  });
  // a real keyboard on an iPad: named keys and Ctrl or Cmd with a letter go as keys
  t.addEventListener('keydown', (e) => {
    if (e.isComposing) return; const mods = []; if (e.ctrlKey || e.metaKey) mods.push('ctrl'); if (e.altKey && NAMED[e.key]) mods.push('alt'); if (e.shiftKey && (NAMED[e.key] || mods.length)) mods.push('shift');
    const k = NAMED[e.key] || (mods.includes('ctrl') && /^[a-z0-9]$/i.test(e.key) ? e.key.toLowerCase() : ''); if (!k) return;
    e.preventDefault(); press(k, mods); wipe();
  });
  $('pad-keys').addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // the phone's keyboard stays up
  $('pad-keys').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; C.haptic('tap'); awake();
    if (b.dataset.hold) { const h = b.dataset.hold; if (held.has(h)) { held.delete(h); if (h === 'win') send({ k: 'win' }); } else held.add(h); paintHeld(); return; } // Win twice: the Start menu
    if (b.dataset.k) { press(b.dataset.k); wipe(); }
  });
}

// ---------- more ----------
function menu() {
  C.actionSheet('Trackpad', [
    ...desk.menu(),
    { label: 'Send what I copied · a link opens, words can be pasted', icon: 'clip', run: throwIt },
    ...Object.entries(SPEEDS).map(([v, n]) => ({ label: `Pointer speed: ${n.toLowerCase()}`, icon: Number(v) === speed() ? 'check' : 'mouse', run: () => C.store.set('lair.pad.speed', v) })),
    { label: flip() ? 'Scroll like a phone' : 'Scroll the other way round', icon: 'repeat', run: () => C.store.set('lair.pad.flip', flip() ? '0' : '1') },
    { label: 'How it works', icon: 'eye', run: help },
  ], $('pad-more'));
}
async function throwIt() {
  let text = ''; try { text = await navigator.clipboard.readText(); } catch { C.showToast('This browser did not let The Lair read what you copied.', 'error'); return; }
  try { C.showToast((await C.postJSON('/api/throw', { text })).say, 'success'); } catch (e) { C.showToast(e.message, 'error'); }
}
function help() {
  C.openSheet('Trackpad', `<div class="pad-help"><p><b>One finger</b>Move the pointer. A quick stroke goes further.</p><p><b>Tap</b>Click. Tap twice for a double click.</p><p><b>Tap, then hold and move</b>Drag. Or hold Left with one hand and move with the other.</p><p><b>Two fingers</b>Scroll. A tap with two is a right click.</p><p><b>The PC’s screen</b>Tap it to click right there, hold for a right click. Two fingers zoom. Lay the phone on its side for a joystick and buttons; hold Click and push the joystick to drag.</p><p><b>Three fingers</b>Up: every open window. Down: the desktop.</p><p><b>Ctrl, Alt, Shift, Win</b>Tap one, then a letter: Ctrl then C copies. Tap Win twice for the Start menu.</p><p class="soft">Two places Windows keeps for itself: its sign-in screen, and programs opened as administrator. Remote PC works there.</p></div>`);
}
