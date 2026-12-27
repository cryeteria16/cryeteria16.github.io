// The Lair talks to two places:
//   EDGE: the always-on helper (sign-in, settings, visitors, PC status). Works when the PC is off.
//   TUNNEL_URL: the home PC itself (Vault files, videos, music). Only when the PC is on.
import { passkeySupported, registerPasskey, loginWithPasskey } from './passkey.js?v=1';
import { carryOn } from './carry.js?v=1';

const EDGE = "https://api.ibadhasan.com";
const TUNNEL_URL = "https://vault.ibadhasan.com";
// Pictures (thumbnails and previews) come from the PC too: through the internet like everything else, or at home straight
// over Wi-Fi by the PC's home door (lair-server lan.js), 16 Dec 2026:
// through the internet each picture went via Cloudflare in London and back (~300-550 ms), over Wi-Fi ~10 ms.
const HOME_LANE = 'https://home.ibadhasan.com:8443';
let picBase = TUNNEL_URL; let laneAt = 0;
const picUrl = (u) => (u ? picBase + u : '');
// At home? The door answers pictures with 403 when no picture is named (a PC that does not hand out pictures there says 404).
async function picLane() {
  if (Date.now() - laneAt < 120000) return;
  laneAt = Date.now();
  try { const r = await fetch(`${HOME_LANE}/api/drive/preview?size=thumb`, { signal: AbortSignal.timeout(1500), cache: 'no-store' }); picBase = r.status === 403 ? HOME_LANE : TUNNEL_URL; }
  catch { picBase = TUNNEL_URL; }
}
// In a window or beside another page (js/windows.js, 22 Dec 2026): this copy of The Lair sits in a frame of the real one.
// 'win' (a Classic window: one page, no bars of its own), 'pane' (one side of two), '' (The Lair itself).
const FRAMED = document.documentElement.dataset.framed || '';
const SHELL = FRAMED ? window.parent.__lairWM : null;
// A window that is minimised, or The Lair behind two pages, counts as hidden, so it stops asking for news like a page in the background
let covered = false;
{ const real = (k) => Object.getOwnPropertyDescriptor(Document.prototype, k)?.get;
  const vs = real('visibilityState'); const hd = real('hidden');
  if (vs && hd) try { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (covered ? 'hidden' : vs.call(document)) }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => covered || hd.call(document) }); } catch { /* it just keeps asking */ } }
const setShown = (on) => { if (covered === !on) return; covered = !on; document.dispatchEvent(new Event('visibilitychange')); };
const CHUNK = 8 * 1024 * 1024; // uploads go in 8 MB pieces (Cloudflare limits each request to 100 MB)

// ================= helpers =================
const $ = (id) => document.getElementById(id);
// Escape text from elsewhere (file names, visitor logs, notes) before it goes into HTML
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
const fmtBytes = (b) => {
  if (b == null) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let n = b;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
};
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const tz = 'Asia/Dubai';
const dayKey = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz });
// a file's date with its time, in Dubai time (Dec 2026): "12 Dec, 14:05"; other years get the year too
const whenLabel = (ms) => {
  const d = new Date(ms), sameYear = d.toLocaleDateString('en-CA', { timeZone: tz }).slice(0, 4) === new Date().toLocaleDateString('en-CA', { timeZone: tz }).slice(0, 4);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: tz })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz })}`;
};
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };

// The glass look has its own set of ticks (js/glass.js, window.lairHaptic); without it, a short buzz where the phone can.
const haptic = (kind) => { if (window.lairHaptic) window.lairHaptic(kind); else { try { navigator.vibrate?.(8); } catch { /* no buzz here */ } } };
document.addEventListener('click', (e) => { if (!window.lairHaptic && navigator.vibrate && e.target.closest('button, .tab')) navigator.vibrate(8); });

function showToast(msg, type = 'info') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  const d = document.createElement('span'); d.className = 'dot';
  const s = document.createElement('span'); s.textContent = msg;
  t.append(d, s);
  if (type === 'success' || type === 'error') window.lairHaptic?.(type === 'error' ? 'warn' : 'ok');
  $('toast-container').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 3200);
}

// ---- overlays: confirm, text prompt, bottom sheet ----
const openOverlay = (el) => { el.classList.add('active'); el.setAttribute('aria-hidden', 'false'); };
const closeOverlay = (el) => { el.classList.remove('active'); el.setAttribute('aria-hidden', 'true'); };
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  for (const id of ['prompt-modal', 'confirm-modal', 'sheet']) if ($(id).classList.contains('active')) { (id === 'sheet' ? closeSheet : () => $(`btn-${id === 'confirm-modal' ? 'confirm' : 'prompt'}-cancel`).click())(); return; }
});

// Keyboard only (21 Dec 2026). A window over the page (sheet, question, Now Playing, the photo viewer) takes the
// keyboard when it opens, Tab goes round inside it instead of walking the page behind, and closing it hands the keyboard
// back to the button that opened it. Watched by class, so windows opened by other files (music.js) are covered too.
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, video[controls], [tabindex]:not([tabindex="-1"])';
const canFocus = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((e) => e.getClientRects().length && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden');
const topModal = () => [...document.querySelectorAll('.overlay.active')].pop() || null;
const modalBack = new WeakMap(); const modalOn = new WeakSet();
const modalSeen = new MutationObserver((list) => {
  for (const m of list) {
    const el = m.target; const on = el.classList.contains('active'); if (on === modalOn.has(el)) continue;
    if (on) {
      modalOn.add(el); modalBack.set(el, document.activeElement);
      setTimeout(() => { if (!el.classList.contains('active') || el.contains(document.activeElement)) return; const box = el.querySelector('.dialog, .sheet') || el; if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1'); box.focus({ preventScroll: true }); }, 90);
    } else {
      modalOn.delete(el); const b = modalBack.get(el); modalBack.delete(el); const top = topModal();
      if (b && b.isConnected && b !== document.body && (el.contains(document.activeElement) || document.activeElement === document.body) && (!top || top.contains(b))) b.focus({ preventScroll: true });
    }
  }
});
document.querySelectorAll('.overlay').forEach((el) => modalSeen.observe(el, { attributes: true, attributeFilter: ['class'] }));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
  const m = topModal(); if (!m) return;
  const list = canFocus(m); if (!list.length) return;
  const i = list.indexOf(document.activeElement);
  if (i < 0) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); }
  else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
  else if (e.shiftKey && i === 0) { e.preventDefault(); list[list.length - 1].focus(); }
});
// Esc also closes the What's new note and ends Select in the Gallery (neither listened for it)
document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || e.defaultPrevented || topModal()) return; const x = document.querySelector('.nw .nw-x'); if (x) { x.click(); return; } if (!$('select-bar').hidden) setSelecting(false); if (!$('drive-bar').hidden) drivePick(false); }, true); // capture: asked before a window closes on the same press, so one Esc never does both

function showConfirm(title, msg, okText = 'Confirm') {
  return new Promise((resolve) => {
    const modal = $('confirm-modal');
    $('confirm-title').textContent = title; $('confirm-msg').textContent = msg; $('btn-confirm-ok').textContent = okText;
    openOverlay(modal);
    const done = (v) => { $('btn-confirm-ok').onclick = null; $('btn-confirm-cancel').onclick = null; closeOverlay(modal); resolve(v); };
    $('btn-confirm-ok').onclick = () => done(true);
    $('btn-confirm-cancel').onclick = () => done(false);
  });
}
function askText(title, value = '', okText = 'OK', placeholder = '') {
  return new Promise((resolve) => {
    const modal = $('prompt-modal'); const input = $('prompt-input');
    $('prompt-title').textContent = title; $('btn-prompt-ok').textContent = okText;
    input.value = value; input.placeholder = placeholder;
    openOverlay(modal);
    setTimeout(() => { input.focus(); input.select(); }, 60);
    const done = (v) => { $('prompt-form').onsubmit = null; $('btn-prompt-cancel').onclick = null; closeOverlay(modal); resolve(v); };
    $('prompt-form').onsubmit = (e) => { e.preventDefault(); done(input.value.trim() || null); };
    $('btn-prompt-cancel').onclick = () => done(null);
  });
}
// onSheetClose: things to do however a sheet goes away (Close, a tap outside, Escape, pulled down, or another sheet
// taking its place). A closed sheet is emptied once it has faded, so nothing in it keeps moving (Dec 2026: the weather
// sheet's icon went on playing after it closed).
// The + whose menu or sheet is open: Horizon turns it into a cross (css/velvet.css)
let plusAt = null; let plusT = -1e9;
document.addEventListener('click', (e) => { const b = e.target.closest?.('.round'); if (b?.querySelector('use[href="#i-plus"]')) { b.classList.add('has-plus'); plusAt = b; plusT = performance.now(); } }, true);
let sheetHooks = [];
const onSheetClose = (fn) => sheetHooks.push(fn);
const runSheetHooks = () => { const h = sheetHooks; sheetHooks = []; for (const fn of h) { try { fn(); } catch {} } };
function openSheet(title, html) {
  runSheetHooks();
  $('sheet-title').textContent = title;
  $('sheet-body').innerHTML = html;
  openOverlay($('sheet'));
  if (plusAt && performance.now() - plusT < 700) plusAt.classList.add('plus-open');
  return $('sheet-body');
}
function closeSheet() {
  runSheetHooks(); closeOverlay($('sheet')); plusAt?.classList.remove('plus-open'); plusT = -1e9;
  setTimeout(() => { $('sheet-cancel').textContent = 'Close'; if (!$('sheet').classList.contains('active')) $('sheet-body').innerHTML = ''; }, 300);
}
$('sheet-cancel').addEventListener('click', closeSheet);
$('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
// Buttons in a sheet: [{ label, icon, danger, run }]. After a right-click they come as a small menu at the pointer (js/mouse.js)
let mouse = null;
function actionSheet(title, actions, anchor) {
  if (anchor && popMenu(anchor, title, actions)) return;
  if (mouse?.menu(actions)) return;
  const body = openSheet(title, `<div class="sheet-group">${actions.map((a, i) => `<button class="sheet-btn ${a.danger ? 'danger' : ''}" data-i="${i}">${icon(a.icon)}${esc(a.label)}</button>`).join('')}</div>`);
  body.querySelectorAll('.sheet-btn').forEach(b => b.addEventListener('click', () => { closeSheet(); actions[b.dataset.i].run(); }));
}

// Options that pop up at their button (Horizon): a film's Quality, Subtitles and Speed open as a small menu on the button
// itself instead of a sheet across the screen. Same list of actions as a sheet; a label's words after the first " · "
// become its small second line. True when the menu was shown (else the caller falls back to the sheet). It lives inside
// the player when the button does, so it also shows in full screen.
let popOff = null; let popClosed = 0;
const popClose = () => popOff?.();
function popMenu(anchor, title, actions) {
  if (!anchor?.isConnected || !anchor.getClientRects().length || !document.documentElement.hasAttribute('data-glass')) return false;
  const swap = !!popOff; const byKey = anchor.matches(':focus-visible'); popClose(); // one menu straight after another: no second entrance
  const host = anchor.closest('.pl') || document.body; const inPl = host !== document.body;
  const el = document.createElement('div'); el.className = `popm${inPl ? ' popm-in' : ''}${swap || performance.now() - popClosed < 350 ? ' now' : ''}`; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="popm-t">${esc(title)}</div>` + actions.map((a, i) => {
    const [main, ...rest] = String(a.label).split(' · '); const on = a.icon === 'check' || a.on;
    return `<button class="popm-i${on ? ' on' : ''}${a.danger ? ' danger' : ''}" role="menuitem" data-i="${i}"><span class="popm-k">${a.icon && a.icon !== 'film' ? icon(a.icon) : ''}</span><span class="popm-w"><b>${esc(main)}</b>${rest.length ? `<small>${esc(rest.join(' · '))}</small>` : ''}</span></button>`;
  }).join('');
  host.appendChild(el);
  // above the button when there is room (a player's buttons sit at the bottom), else under it; never off the edge
  const a = anchor.getBoundingClientRect(); const h = inPl ? host.getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const line = inPl && host.querySelector('.pl-line')?.getBoundingClientRect(); const roof = line?.width ? Math.min(a.top, line.top - 6) : a.top; // clear of the film's line
  const w = el.offsetWidth; const tall = el.offsetHeight; const above = roof - h.top - 20; const below = h.bottom - a.bottom - 20;
  const up = above >= Math.min(tall, 200) || above >= below;
  const left = Math.max(h.left + 12, Math.min(h.right - w - 12, a.right - w + Math.max(0, (w - a.width) / 2 > 60 ? 12 : 0)));
  el.style.left = `${Math.round(left - h.left)}px`; el.style.maxHeight = `${Math.max(120, Math.floor(up ? above : below))}px`;
  if (up) el.style.bottom = `${Math.round(h.bottom - roof + 8)}px`; else el.style.top = `${Math.round(a.bottom - h.top + 8)}px`;
  el.style.transformOrigin = `${Math.round(a.left + a.width / 2 - left)}px ${up ? '100%' : '0'}`; el.dataset.side = up ? 'up' : 'down';
  anchor.setAttribute('aria-expanded', 'true'); if (inPl) pl?.hold?.(true);
  const items = () => [...el.querySelectorAll('.popm-i')];
  const close = () => {
    if (popOff !== close) return; popOff = null; popClosed = performance.now();
    document.removeEventListener('click', onClick, true); window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', close); window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('fullscreenchange', close); window.removeEventListener('lair-view', close);
    anchor.removeAttribute('aria-expanded'); if (inPl) pl?.hold?.(false);
    if (el.contains(document.activeElement)) anchor.focus?.({ preventScroll: true });
    el.classList.remove('in'); setTimeout(() => el.remove(), 160);
  };
  // a press anywhere else closes it and does nothing more (it must not also pause the film); another of the player's
  // buttons still does its own thing
  const onClick = (e) => {
    if (el.contains(e.target)) return;
    const other = e.target.closest?.('.pl [data-a], #video-q, #video-cc'); close();
    if (!other || other === anchor) { e.stopPropagation(); e.preventDefault(); }
  };
  const onKey = (e) => {
    if (e.key === 'Tab') return close();
    if (e.key === 'Enter' || (e.key === ' ' && el.contains(e.target))) { e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation(); // the film's own keys rest while the menu is open
    const list = items(); const at = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); list[(at + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(at - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); } else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === ' ') e.preventDefault();
  };
  const onScroll = (e) => { if (!el.contains(e.target)) close(); };
  el.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('.popm-i'); if (!b) return; close(); actions[b.dataset.i].run(); });
  el.addEventListener('dblclick', (e) => e.stopPropagation());
  popOff = close;
  document.addEventListener('click', onClick, true); window.addEventListener('keydown', onKey, true); window.addEventListener('resize', close); window.addEventListener('scroll', onScroll, true);
  document.addEventListener('fullscreenchange', close); window.addEventListener('lair-view', close);
  void el.offsetWidth; el.classList.add('in');
  if (byKey) (el.querySelector('.popm-i.on') || items()[0])?.focus({ preventScroll: true }); // opened from the keyboard: start on the chosen line
  return true;
}
// where a film's option menu opens: the cinema player's own button while it is up, else the one beside the title
const popAt = (cls, id) => (document.body.classList.contains('theatre') && $('video-card').querySelector(cls)) || $(id);

// ================= talking to the helper and the PC =================
let memToken = null;
const session = {
  get() { try { return localStorage.getItem('lair.session') || memToken; } catch { return memToken; } },
  set(t) { memToken = t; try { localStorage.setItem('lair.session', t); } catch {} },
  clear() { memToken = null; try { localStorage.removeItem('lair.session'); } catch {} },
};
async function fetchWithAuth(url, options = {}) {
  return fetch(url, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${session.get() || ''}` } });
}
// Plain words for a failure (21 Dec 2026: error messages in plain words). noNet: the device itself has no
// connection, so nothing is blamed on the PC. plainStatus: what to say when the other side refused without words of its own.
let lineDown = false; // the device says it is connected, but nothing comes through (setLine, below)
const noNet = () => navigator.onLine === false || lineDown;
const plainStatus = (st, pc) => (st === 429 ? 'Too many tries. Wait a few minutes, then try again.' : st === 413 ? 'That is too big to send.' : st === 403 ? 'That is not allowed with this sign-in.' : st === 404 ? (pc ? 'Your PC could not find that. It may have been moved or removed.' : 'That could not be found.') : pc ? 'Your PC answered, but could not do that just now. Try again in a minute.' : 'That did not work just now. Try again in a minute.');
// With no connection at all, a call to the PC fails just as it does when the PC sleeps, and every page then said "Your PC
// is asleep". Rather than change forty sentences, the words on the page are put right in one place, only while the device
// says it is offline (checked with pretend offline; a phone that thinks it is online on a dead Wi-Fi still says asleep).
const netWords = (s) => String(s).replace(/\b(?:Your|The) PC is asleep right now\./g, 'No internet connection on this device.').replace(/\b(?:Your|The) PC is asleep/g, 'No internet connection').replace(/\b(?:your|the) PC is asleep/g, 'there is no internet connection').replace(/\bPC asleep\b/g, 'No internet').replace(/when it(?:'s|’s| is) on\b/g, 'when you are back online').replace(/once it is on again/g, 'once you are back online').replace(/ ?Turn it on and try again\./g, '');
let netTimer = 0;
const netSweep = () => { netTimer = 0; if (!noNet()) return; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue; if (t.length > 8 && /PC (?:is )?asleep|when it(?:'s|’s| is) on\b|once it is on again/.test(t) && !n.parentElement?.closest('script,style,textarea')) n.nodeValue = netWords(t); } };
const netWatch = new MutationObserver(() => { if (!netTimer) netTimer = setTimeout(netSweep, 60); });
const netSet = () => { netWatch.disconnect(); if (noNet()) { netWatch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); netSweep(); } };
addEventListener('offline', netSet); addEventListener('online', netSet); netSet();
// For the people the owner lets in it is not "your PC" (23 Dec 2026): the page's words say "the PC" to them, put right as they
// appear. Never in what people wrote themselves (chat, books, file names, text boxes).
const notYours = (s) => s.replace(/\bYour (home )?PC\b/g, 'The $1PC').replace(/\byour (home )?PC\b/g, 'the $1PC');
function pcWords(root) {
  const fix = (n) => { if (n.nodeValue.length > 6 && /\byour (?:home )?PC\b/i.test(n.nodeValue) && !n.parentElement?.closest('.cm-chat, .rd, .letter-card, .item-name, .chat-line, textarea, script, style')) n.nodeValue = notYours(n.nodeValue); };
  if (root.nodeType === 3) return fix(root);
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) fix(n);
}
let pcWatch = null;
function pcWordsOn(on) {
  if (!on) { pcWatch?.disconnect(); pcWatch = null; return; }
  if (pcWatch) return;
  pcWatch = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) pcWords(n); });
  pcWatch.observe(document.body, { childList: true, subtree: true }); pcWords(document.body);
}
// A slow or patchy line (23 Dec 2026, found while checking). No request had a time limit, so on a Wi-Fi that is connected
// but dead every page said Loading… for good; one dropped request was enough for "Your PC is asleep"; and an answer cut off
// half-way was taken for an empty one, which could then be saved over a full list. Now: every request has a limit, a read
// that is dropped is asked once more (twice when the helper says the PC is on), a cut-off answer is a failure, and before
// the PC is blamed the helper is asked whether the line itself works (lineCheck).
const SLOW_OK = /^\/api\/(grab\/find|network|docs\/list)/; // these may think for a while
const reading = new Set(); // reads under way: once the line is known to be dead they stop waiting
async function once(url, options, ms) {
  const c = new AbortController(); let t = setTimeout(() => c.abort(), ms); const read = !options.method || options.method === 'GET';
  if (read) reading.add(c);
  try {
    const res = await fetchWithAuth(url, { ...options, signal: c.signal });
    clearTimeout(t); t = setTimeout(() => c.abort(), 90_000); // it answered: a long list may take its time on a slow line
    const text = await res.text(); let data = {};
    if (text) try { data = JSON.parse(text); } catch { if (res.ok) throw new TypeError('cut off'); }
    return { res, data };
  } finally { clearTimeout(t); reading.delete(c); }
}
let lineAsk = null;
function setLine(down) {
  if (lineDown === down) return; lineDown = down; netSet();
  if (down) { for (const c of reading) c.abort(); lineWait(); } else lineBack();
}
// Does the line work, and is the PC on? One question at a time, for everyone who wonders. true / false = the PC, null = no line
function lineCheck() {
  lineAsk ||= once(`${EDGE}/pc/status`, {}, 7000).then(({ res, data }) => { setLine(false); return res.ok ? !!data.online : true; }, () => { setLine(true); return null; }).finally(() => { lineAsk = null; });
  return lineAsk;
}
let lineT = 0;
function lineWait() { clearTimeout(lineT); lineT = setTimeout(() => { if (!lineDown) return; if (document.hidden || !session.get()) return lineWait(); lineCheck().then(() => { if (lineDown) lineWait(); }); }, 8000); }
// Unlucky several times in a row although the line and the PC are fine: the page asks again by itself, a few seconds later
let healT = 0; let healN = 0; let healAt = 0;
function healSoon() {
  if (healT) return; if (Date.now() - healAt > 60_000) healN = 0; if (healN >= 3) return;
  healT = setTimeout(() => { healT = 0; if (lineDown || pcOnline === false || document.hidden) return; healN++; healAt = Date.now(); lineBack(true); }, 4000);
}
// The line is back: what could not load is asked for again by itself
function lineBack(page = false) {
  if (!booted) return;
  if (!page) { pollStatus(); setTimeout(outFlush, 1500); }
  if (document.querySelector('.view.active .load-failed')) openView(current, { plain: true });
  else document.querySelector('.view.active :is(#btn-retry-vault, #ph-retry, #btn-retry-videos, [data-act="retry"])')?.click();
}
addEventListener('online', () => { lineDown = true; netSet(); setTimeout(lineCheck, 600); });
// What a page shows when it could not be read, instead of saying there is nothing
const failHtml = (e) => `<div class="load-failed"><p class="soft pad">${esc(e?.offline || e instanceof TypeError ? 'No internet connection, so this could not be read.' : e?.message || 'This could not be read.')}</p><button type="button" class="pill-btn" data-reopen>Try again</button></div>`;
document.addEventListener('click', (e) => { if (e.target.closest?.('[data-reopen]')) openView(current, { plain: true }); });
async function call(base, path, options, offlineMsg) {
  const pc = base === TUNNEL_URL; const read = !options.method || options.method === 'GET';
  const words = typeof options.body === 'string' || !options.body; // a file on its way up may take as long as it needs
  const ms = read ? (SLOW_OK.test(path) ? 50_000 : pc ? 25_000 : 15_000) : words && !pc ? 40_000 : 30 * 60_000;
  let got = null;
  for (let n = 0; !got; n++) {
    try { got = await once(base + path, options, ms); }
    catch (err) {
      if (navigator.onLine !== false && read && err?.name !== 'AbortError') {
        if (n === 0 && !lineDown && !(pc && pcOnline === false)) { await sleep(500); continue; }
        if (n === 1 && pc && !lineDown && (await lineCheck())) { await sleep(1200); continue; } // the PC is on: only this request was lost
      } else if (navigator.onLine !== false && (pc || lineAsk)) { if ((await lineCheck()) !== null && read && n === 0) continue; } // it hung, but the line works: once more
      if (!pc && read && navigator.onLine !== false) setLine(true);
      if (read && navigator.onLine !== false && pcOnline !== false) healSoon();
      throw Object.assign(new Error(noNet() ? 'No internet connection on this device.' : offlineMsg), { offline: true, noNet: noNet() });
    }
  }
  const { res, data } = got;
  if (lineDown) setLine(false);
  if (res.status === 401 && booted) signedOut('Please sign in again.');
  if (!res.ok) throw Object.assign(new Error(data.error || plainStatus(res.status, base === TUNNEL_URL)), { status: res.status, data });
  return data;
}
const api = (path, options = {}) => call(TUNNEL_URL, path, options, 'Your PC is asleep right now.');
const postJSON = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const edge = (path, options = {}) => call(EDGE, path, options, 'No internet connection.');
const edgeJSON = (method, path, body) => edge(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// ================= changes made with no connection (19 Dec 2026) =================
// Calendar, Wishlist and Clipboard are lists in the helper. With no connection a change is made on this device and noted
// here, item by item (what was added or changed, what was removed); when the connection is back the newest list is read,
// the noted changes are laid over it and it is sent. So a change another device made meanwhile to a different item is
// kept; for the same item, the one sent last wins. The note survives Lock, or the change would be lost.
const OUT_KEY = 'lair.outbox'; const OUT_COPY = { calendar: 'lair.cal', wishlist: 'lair.wish', clipboard: 'lair.clip', docdates: 'lair.docdates', board: 'lair.mood' };
const outAll = () => { const o = store.get(OUT_KEY); return o && typeof o === 'object' ? o : {}; };
const outHas = () => Object.keys(outAll()).length > 0;
function outNote(doc, before, after) {
  const all = outAll(); const p = all[doc] || { put: {}, del: [] };
  const was = new Map(before.map((x) => [x.id, JSON.stringify(x)])); const now = new Set(after.map((x) => x.id));
  for (const x of after) if (x.id && was.get(x.id) !== JSON.stringify(x)) { p.put[x.id] = x; p.del = p.del.filter((id) => id !== x.id); }
  for (const x of before) if (x.id && !now.has(x.id)) { delete p.put[x.id]; if (!p.del.includes(x.id)) p.del.push(x.id); }
  all[doc] = p; store.set(OUT_KEY, all);
}
function outApply(doc, list, front = doc === 'clipboard') {
  const p = outAll()[doc]; const items = Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : [];
  if (!p) return items;
  const out = items.filter((x) => !p.del.includes(x.id)).map((x) => p.put[x.id] || x);
  const fresh = Object.values(p.put).filter((x) => !items.some((y) => y.id === x.id));
  return front ? [...fresh.sort((a, b) => (b.at || 0) - (a.at || 0)), ...out] : [...out, ...fresh];
}
const outDone = (doc) => { const all = outAll(); delete all[doc]; if (Object.keys(all).length) store.set(OUT_KEY, all); else store.del(OUT_KEY); };
let outTold = 0;
// One change to one of those lists: read the newest, change it, send it; with no connection, change the device's copy and note it
async function docChange(doc, local, change, max) {
  let list; let off = false;
  try { list = outApply(doc, (await edge(`/data/${doc}`)).value?.items); } catch (e) { if (!e.offline) throw e; off = true; list = local; }
  const next = change(list).slice(0, max);
  if (!off) { try { await edgeJSON('PUT', `/data/${doc}`, { value: { items: next } }); outDone(doc); return next; } catch (e) { if (!e.offline) throw e; } }
  outNote(doc, list, next);
  if (Date.now() - outTold > 60000) { outTold = Date.now(); showToast('No connection: kept on this device. It goes up by itself when you are back online.'); }
  return next;
}
// back online: send what waited
let outBusy = false;
async function outFlush() {
  if (outBusy || !outHas() || !session.get() || isPerson()) return;
  outBusy = true; let sent = 0;
  try {
    for (const doc of Object.keys(outAll())) {
      if (!OUT_COPY[doc]) { outDone(doc); continue; }
      const list = outApply(doc, (await edge(`/data/${doc}`)).value?.items).slice(0, doc === 'board' ? 900 : doc === 'calendar' ? 500 : doc === 'wishlist' ? 300 : doc === 'docdates' ? 200 : 40);
      await edgeJSON('PUT', `/data/${doc}`, { value: { items: list } });
      outDone(doc); store.set(OUT_COPY[doc], list); sent++;
    }
    if (sent) { showToast('Back online: your changes are saved everywhere.', 'success'); document.dispatchEvent(new CustomEvent('lair-outbox')); }
  } catch { /* still no connection, or signed out: next time */ }
  outBusy = false;
}
window.addEventListener('online', () => setTimeout(outFlush, 1500));

// ================= clock (once a minute, not every second) =================
function tickClock() {
  const now = new Date();
  const t = (zone) => now.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false });
  $('clock-dxb').textContent = t(tz);
  $('clock-pkt').textContent = t('Asia/Karachi');
  $('today-date').textContent = now.toLocaleDateString('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' });
  setTimeout(tickClock, 60000 - (Date.now() % 60000) + 50);
}
tickClock();

// ================= who is signed in: the owner, or someone the owner let in =================
// A person sees their own folder in the Vault, Phone backup (into that folder), and the areas the
// owner gave them, to look at only. The PC and the helper check all of this too; this only hides
// what they could not use anyway. Remembered on the device so the page doesn't flash the owner's parts.
const WHO_KEY = 'lair.who';
let who = store.get(WHO_KEY) || { role: 'owner' };
const isPerson = () => who.role === 'person';
// Single folders the owner shared with them (Settings › People) open the Gallery too when they are in Photos or Backups
const sharedGallery = () => (who.folders || []).some((f) => /^(Photos|Backups)(\/|$)/.test(f.path));
const may = (area) => !isPerson() || (who.areas || []).includes(area) || (area === 'photos' && sharedGallery());
const VIEW_AREA = { photos: 'photos', videos: 'movies', documents: 'documents', music: 'music', comms: 'chat' };
const DESK_VIEWS = ['calendar', 'board', 'wishlist']; // the owner's own desk things (js/desk.js), owner only
const BOOK_VIEWS = ['books', 'reader']; // the owner's ebooks (js/books.js), owner only
const viewAllowed = (v) => (v === 'radar' || v === 'hand' || v === 'study' || v === 'mood' || v === 'mail' || v === 'live' || v === 'webcam' || v === 'filmcam' || v === 'games' || v === 'drives' || v === 'control' || v === 'pc' || v === 'pad' || DESK_VIEWS.includes(v) || BOOK_VIEWS.includes(v) ? !isPerson() : !VIEW_AREA[v] || may(VIEW_AREA[v]));
function applyWho() {
  document.body.classList.toggle('person', isPerson()); pcWordsOn(isPerson());
  for (const a of ['photos', 'files', 'movies', 'documents', 'music', 'chat']) document.body.classList.toggle(`no-${a}`, !may(a));
  // Gallery (Dec 2026): photos and videos in one place. Someone with only videos lands on Videos.
  document.body.classList.toggle('no-gallery', !may('photos') && !may('movies'));
  // Watchables has its own dock button since 19 Dec 2026; the Gallery is photos only
  $('topbar-title').textContent = isPerson() ? `The Lair · ${who.name || who.username}` : 'The Lair';
  if (isPerson()) { // words for someone who isn't the owner
    $('tile-vault-big').textContent = 'My folder'; $('tile-vault-label').textContent = 'Vault';
    const sub = (id) => document.querySelector(`#${id} .app-sub, #${id} .tile-label`) || {}; // never stop start-up over a missing word
    sub('tile-music').textContent = 'Listen and save songs';
    ($('docs-sub') || {}).textContent = 'Search and open documents';
    sub('tile-backup').textContent = 'Send photos, videos and files to your folder';
  }
  setTimeout(() => { try { fitApps(); } catch { /* Home not ready */ } }, 0); // what may show on Home changed
}
applyWho();
// Legacy access (Dec 2026): someone whose sign-in opened because the owner has been away sees the owner's letter on their Home
function showLetter() {
  let card = $('legacy-letter');
  if (!isPerson() || !who.letter) { card?.remove(); return; }
  if (!card) { card = document.createElement('section'); card.id = 'legacy-letter'; card.className = 'card letter-card'; document.querySelector('#view-home .hero')?.after(card); }
  card.innerHTML = '<h3>A letter for you</h3><p></p>';
  card.querySelector('p').textContent = who.letter;
}
showLetter();
// Try-outs (Settings > Labs): the names that are on for whoever is signed in, as the helper last said. Kept on the
// device so the homepage can show the owner a try-out that is on for the owner only.
const LABS_KEY = 'lair.labs';
let labs = store.get(LABS_KEY);
const labOn = (name) => (Array.isArray(labs) ? labs : isPerson() ? [] : ['freefilms', 'hdr']).includes(name);
// Ask the helper who this session belongs to. Returns false when the session is no longer good.
async function checkWho() {
  const r = await fetchWithAuth(`${EDGE}/auth/check`);
  if (r.status === 401) return false;
  if (!r.ok) return true;
  const d = await r.json().catch(() => ({}));
  if (!d.role) return true; // the answer was cut off: whoever it was, it still is
  if (Array.isArray(d.labs)) { labs = d.labs.map(String); store.set(LABS_KEY, labs); }
  const next = d.role === 'person' && d.person ? { role: 'person', username: d.person.username, name: d.person.name, areas: d.person.areas || [], folders: d.person.folders || [], extras: d.person.extras || [], ...(d.person.letter ? { letter: String(d.person.letter) } : {}) } : { role: 'owner' };
  const changed = JSON.stringify(next) !== JSON.stringify(who);
  const wasHome = vaultHome(); who = next; store.set(WHO_KEY, who); applyWho(); showLetter();
  if (vaultHome() !== wasHome) { // the page took them for somebody else until now: the Vault starts again in their own folder
    driveKept.clear(); drivePlaces = null; driveShown = null; store.del('lair.drivePath'); drivePath = '';
    if (current === 'vault') loadDrive();
  }
  if (changed && booted) location.reload(); // what they may see changed: start again with the right parts
  return true;
}

// ================= navigation =================
const VIEWS = ['home', 'photos', 'vault', 'videos', 'radar', 'documents', 'music', 'search', 'drives', 'hand', 'study', 'mood', 'mail', 'live', 'webcam', 'filmcam', 'games', 'control', 'pc', 'pad', 'comms', ...DESK_VIEWS, ...BOOK_VIEWS];
const onOpen = {}; // view -> run once when first shown
let current = 'home';
// ---- pages in windows, and two pages side by side (js/windows.js, 22 Dec 2026) ----
// Windows: Classic on a computer, unless switched off in Settings (this device). Only the small pages (SMALL) open in a
// window, over whatever is on screen; the big ones (Gallery, Watchables, Vault, Music and so on) always fill the page
// (27 Dec 2026). If the file cannot be loaded the page simply opens as before.
const WINDOWS_JS = './windows.js?v=8';
const SMALL = new Set(['search', 'comms', 'calendar', 'wishlist', 'radar', 'settings', 'backup']);
let wm = null; let wmReady = null;
const bigMouse = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1000px) and (min-height: 560px)');
const winMode = () => !FRAMED && document.documentElement.dataset.look !== 'horizon' && bigMouse.matches && localStorage.getItem('lair.winmode') !== '0';
const inWin = (v) => winMode() && SMALL.has(v);
const handOver = (v, cmd) => FRAMED === 'win' && !!SHELL?.page(window, v, cmd); // a big page asked for inside a small window opens in The Lair itself
const paintMode = () => document.body.classList.toggle('lw-on', winMode());
paintMode(); bigMouse.addEventListener('change', paintMode);
function loadWm() {
  wmReady ||= import(WINDOWS_JS).then((m) => {
    m.init({ $, icon, store, actionSheet, openSheet, closeSheet, showConfirm, allowed: (v) => (v === 'settings' ? !isPerson() : v === 'backup' || (VIEWS.includes(v) && viewAllowed(v))),
      small: (v) => SMALL.has(v), here: () => current, toPage: (v, cmd) => { if (cmd) runCmd(cmd); else openView(v); }, openPlain: (v, cmd) => { openView(v, { plain: true }); if (cmd) runCmd(cmd); }, vis: setShown, hush: hushMe, setMusic: (d) => { mcState = d; if (current === 'home') showResume(); },
      ownMusic: async () => { if (!musicReady) initMusic(); return musicReady.catch(() => null); }, putAwayMusic: () => (music ? music.putAway() : false), leaveVoice: () => { if (commsMod?.inVoice()) commsMod.leaveVoice(); } });
    wm = m; return m;
  });
  wmReady.catch(() => { wmReady = null; });
  return wmReady;
}
const inWindow = (v, cmd, opt) => loadWm().then((m) => m.open(v, cmd, opt)).catch(() => openView(v, { plain: true }));
// What a window can be asked to do once it is up; the same things Search and Home ask of The Lair itself
const CMDS = {
  mail: (id) => openMailAt(id), view: (v) => openView(v), search: (q) => openSearch(q), folder: (p) => openFolder(p), month: (m) => photosFrom(m), favs: () => openFavs(), desk: (v, d) => openDesk(v, d), drive: () => openView('drives#start'),
  music: () => { if (!musicReady) initMusic(); return musicReady.then((m) => m.resume(true)); },
  show: (s) => { openView('videos'); whenVideos(() => openShow(s)); }, play: (p) => { openView('videos'); whenVideos(() => { const v = videos.find((x) => x.path === p); if (v) playVideo(v); }); },
};
const runCmd = ([name, ...a]) => { try { return CMDS[name]?.(...a); } catch { /* the page is open at least */ } };
function whenVideos(fn, t0 = Date.now()) { if (videos) fn(); else if (Date.now() - t0 < 15000) setTimeout(() => whenVideos(fn, t0), 150); }
// what is open here, so it can go on somewhere else
const whereNow = () => (current === 'videos' && playing && !$('video-card').hidden ? ['play', playing.path] : current === 'videos' && videoShow ? ['show', videoShow] : null);
function hushMe() { document.querySelectorAll('video').forEach((v) => { if (!v.paused && !v.muted && !v.closest('.vr-screen, .vr-yt')) v.pause(); }); if (music && mcState?.playing && !mcState.away) music.resume(); }
if (FRAMED) window.__lair = {
  cmd: runCmd, back: () => goBack(), vis: setShown, hush: hushMe, where: whereNow, music: () => music, musicOn: () => !!(music && mcState?.playing), leaveVoice: () => { if (commsMod?.inVoice()) commsMod.leaveVoice(); },
  busy: () => (uploading ? 'Files are still being sent from here. Closing stops them.' : vdl.active || vdl.queue.length ? 'A video is still downloading here. Closing stops it; it can carry on later from where it was.' : commsMod?.inVoice() ? 'You are sitting in the Lounge here. Closing leaves it.' : ''),
};
document.addEventListener('play', (e) => { const v = e.target; if (v.tagName !== 'VIDEO' || v.muted || v.closest('.vr-screen, .vr-yt')) return; if (FRAMED) SHELL?.playing(window); else wm?.playing(); }, true);
document.body.dataset.view = 'home'; // css/lair.css widens Home for the widget columns
// ---------- how a page arrives in Horizon (24 Dec 2026): Gallery, Vault, Books and Chat, as Music and Watchables do ----------
// shape(kind) is the page's outline while its list is on the way (Classic shows the word instead). arriveIn() lets the
// first things on a page come in one after another: once for each opening of the page, folder, section or chat, never
// on a repaint of the same thing. Only opacity and a small rise; nothing when the device asks for less motion.
const SHAPES = { rows: '<i><b></b><u></u></i>'.repeat(8), grid: '<i></i>'.repeat(20), books: '<i></i>'.repeat(8), chat: '<i></i>'.repeat(6) };
const shape = (kind, word = 'Loading…', cls = 'empty') => `<div class="gsk gsk-${kind}" aria-hidden="true">${SHAPES[kind]}</div>${word ? `<p class="${cls} gsk-word">${word}</p>` : ''}`;
let viewGen = 0; const arrivedAs = new WeakMap();
function arriveIn(box, key, sel, max = 18, fromEnd = false) {
  if (!box) return;
  key = `${viewGen}|${key}`; const was = arrivedAs.get(box); const now = performance.now();
  const since = was?.key === key ? now - was.at : 0;                       // a repaint while it is still arriving carries on from the same moment
  if (was?.key === key && since > 900) return;
  let els = [...box.querySelectorAll(sel)]; if (!els.length) return;       // nothing yet: the next fill still counts as the first
  if (was?.key !== key) arrivedAs.set(box, { key, at: now });
  if (!document.documentElement.hasAttribute('data-glass') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  els = fromEnd ? els.slice(-max) : els.slice(0, max);
  els.forEach((el, i) => { el.classList.add('g-in'); el.style.setProperty('--i', i); if (since) el.style.setProperty('--g-t0', `${-Math.round(since)}ms`); });
}
function openView(target, opt = {}) {
  if (FRAMED === 'win' && target === 'home') { SHELL?.close(window); return; } // Back from a window's page: the window goes
  if (FRAMED === 'win' && !SMALL.has(target) && handOver(target, opt.cmd)) return;
  if (!FRAMED && !opt.plain) {
    const v = target === 'drives#start' ? 'drives' : target; const cmd = opt.cmd || (target === 'drives#start' ? ['drive'] : undefined);
    if (wm?.split()) { wm.inPane(v, cmd); return; }
    if (inWin(v) && VIEWS.includes(v) && viewAllowed(v)) { history.replaceState(null, '', current === 'home' ? location.pathname : `#${current}`); inWindow(v, cmd, opt); return; }
    if (opt.bar && v === 'home' && current === 'home' && winMode()) { wm?.desk(); return; }
    if (opt.bar && v === current && wm?.up()) { wm.down(); return; } // its button brings the page out from under the windows, as it was
    if (v !== 'home' || opt.bar) wm?.down();
  }
  if (target === 'drives#start') { openView('drives'); driveCommand('start'); return; } // Search › Start a drive
  if (!VIEWS.includes(target) || !viewAllowed(target)) target = 'home';
  if (current === 'reader' && target !== 'reader') booksMod?.leave(); // keep the place in the book
  if (current === 'study' && target !== 'study') studyReady?.then((m) => m.leave()).catch(() => {}); // a paper under way stops keeping the screen on
  if (current === 'mail' && target !== 'mail') mailReady?.then((m) => m.leave()).catch(() => {}); // what is being written is kept
  if (current === 'pad' && target !== 'pad') padReady?.then((m) => m.leave()).catch(() => {}); // the line to the PC closes
  if (current === 'mood' && target !== 'mood') moodReady?.then((m) => m.leave()).catch(() => {}); // what is still unsent goes up now
  if (current === 'games' && target !== 'games') gamesReady?.then((m) => m.leave()).catch(() => {}); // a game being played closes, its save kept first
  if (current === 'filmcam' && target !== 'filmcam') filmcamReady?.then((m) => m.leave()).catch(() => {}); // the camera goes off
  if (current === 'comms' && target !== 'comms') { commsMod?.hidden(); commsAsked = 0; } // stops asking for new messages (the voice room carries on)
  if (target === 'videos' && current !== 'videos') { videosFrom = current; shelfIntro = true; } // Watchables' Back goes where the owner came from
  const from = current; if (from !== target) { placeY[from] = { y: scrollY, at: Date.now() }; viewGen++; }
  const grown = grow.before(from, target);
  current = target;
  document.body.dataset.view = target;
  if (FRAMED) SHELL?.viewed(window, target);
  if (target !== 'vault' && drivePicking) drivePick(false);
  if (target === 'vault' && from !== target && driveAt) driveStale();
  if (target !== 'home' && cw) $('cw-video').pause(); // the Home tile's video stops when Home is left
  if (target !== 'home') window.dispatchEvent(new Event('lair-view')); // ends Edit Home
  document.querySelectorAll('.tab[data-target]').forEach(t => { const on = t.dataset.target === target || (t.dataset.also || '').split(' ').includes(target); t.classList.toggle('active', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${target}`));
  if (onOpen[target]) { const fn = onOpen[target]; delete onOpen[target]; fn(); }
  if (target === 'home') { pollStatus(); paintBooksTile(); paintStudyTile(); paintDrivesTile(); showResume(); widgetsMod?.shown(); }
  if (target === 'videos' && from !== target && videos && !playing && (videosOffline || (videosAt && Date.now() - videosAt > 10 * 60_000))) loadVideos(true);
  if (target === 'radar') loadRadar();
  if (target === 'documents' && docsReady) { renderDates(); loadDocs(); if (datesErr) loadDates(); }
  if (target === 'music' && music) music.shown();
  if (DESK_VIEWS.includes(target)) loadDesk().then((m) => { if (current === target) m.show(target); }).catch(() => showToast('Could not open that. Check your connection.', 'error'));
  if (target === 'control') loadControl().then((m) => { if (current === 'control') m.show(); }).catch(() => showToast('Could not open the Control room. Check your connection.', 'error'));
  if (target === 'pad') loadPad().then((m) => { if (current === 'pad') m.show(); }).catch(() => showToast('Could not open the trackpad. Check your connection.', 'error'));
  if (target === 'home' || target === 'videos') askListen();
  if (target === 'pc') loadPc().then((m) => { if (current === 'pc') m.show(); }).catch(() => showToast('Could not open My Computer. Check your connection.', 'error'));
  if (target === 'comms') loadComms().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Communication. Check your connection.', 'error'));
  if (target === 'hand') loadHand().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Handwriting. Check your connection.', 'error'));
  if (target === 'study') loadStudy().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Study. Check your connection.', 'error'));
  if (target === 'live') loadLive().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Go live. Check your connection.', 'error'));
  if (target === 'webcam') loadWebcam().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Webcam. Check your connection.', 'error'));
  if (target === 'filmcam') loadFilmcam().then((m) => { if (current === target) m.show(from !== target); }).catch(() => showToast('Could not open the Film camera. Check your connection.', 'error'));
  if (target === 'mail') { const id = mailWant; mailWant = ''; loadMail().then((m) => { if (current === target) m.show(id); }).catch(() => showToast('Could not open Mail. Check your connection.', 'error')); }
  if (target === 'mood') loadMood().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open the Moodboard. Check your connection.', 'error'));
  if (target === 'games') loadGames().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Games. Check your connection.', 'error'));
  if (target === 'drives') loadDrives().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Drives. Check your connection.', 'error'));
  if (BOOK_VIEWS.includes(target)) loadBooks().then((m) => { if (current === target) m.show(target); }).catch(() => showToast('Could not open Books. Check your connection.', 'error'));
  if (target === 'search') { const q = searchWant; searchWant = undefined; loadSearch().then((m) => { if (current === 'search') m.show(q); }).catch(() => showToast('Could not open Search. Check your connection.', 'error')); }
  history.replaceState(null, '', target === 'home' ? location.pathname : `#${target}`);
  window.scrollTo(0, 0);
  if (from !== target) placeBack(target);
  grow.after(grown, target);
}
// Pages grow out of what was tapped on Home, and shrink back into it (22 Dec 2026; Horizon only). Home steps
// back and fades, a plain card and the page on it grow together from the icon to the whole screen, then the card fades and
// the room is there again. Transforms and opacity only, on the pieces that are there anyway; a second tap ends it at once.
const grow = (() => {
  const seeds = new Map(); let tap = null; let end = null; // page -> what opened it
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const can = () => document.documentElement.hasAttribute('data-glass') && !still.matches && !document.hidden && !!document.body.animate && !/\b(ms-on|theatre|h-editing|standby-on|wall-on)\b/.test(document.body.className);
  document.getElementById('view-home').addEventListener('click', (e) => {
    const b = e.target.closest('button, a, [role="button"]'); if (!b) return;
    const icon = b.classList.contains('app') ? b.querySelector('.tile-icon, .cal-leaf') : null; tap = { el: icon || b.closest('.tile, .card, .widget') || b, at: Date.now() };
  }, true);
  const seat = (el) => { if (!el?.isConnected) return null; const r = el.getBoundingClientRect(); return r.width > 8 && r.height > 8 && r.bottom > 40 && r.top < innerHeight - 20 ? r : null; };
  // the old page stays where it is for a moment, as a picture of itself on top of (or under) the new one
  function ghost(v, under) {
    const shape = getComputedStyle(v).display; const r = v.getBoundingClientRect(); v.classList.add('leaving'); const cut = `inset(${Math.max(0, -r.top)}px 0 ${Math.max(0, r.bottom - innerHeight)}px 0)`;
    Object.assign(v.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', display: shape, zIndex: under ? '-1' : '6', pointerEvents: 'none', clipPath: cut }); v.inert = true;
    return () => { for (const k of ['position', 'left', 'top', 'width', 'height', 'margin', 'display', 'zIndex', 'pointerEvents', 'clipPath']) v.style[k] = ''; v.inert = false; v.classList.remove('leaving'); };
  }
  const card = () => { const c = document.createElement('div'); c.className = 'grow-card'; c.setAttribute('aria-hidden', 'true'); document.body.append(c); return c; };
  // the whole screen, seen as small as the thing it came from
  const small = (r) => { const s = Math.max(0.06, r.width / innerWidth); return `translate3d(${(r.left + r.width / 2 - innerWidth / 2).toFixed(1)}px, ${(r.top + r.height / 2 - innerHeight / 2).toFixed(1)}px, 0) scale(${s.toFixed(4)})`; };
  const from = (el) => { const r = el.getBoundingClientRect(); return `${(innerWidth / 2 - r.left).toFixed(1)}px ${(innerHeight / 2 - r.top).toFixed(1)}px`; };
  return {
    from(el) { tap = { el: el.querySelector('.tile-icon') || el, at: Date.now() }; }, // chosen from a menu at this app
    before(was, to) { // asked just before the page changes
      end?.(); if (was === to || !can()) return null;
      if (was === 'home' && to !== 'reader' && tap && Date.now() - tap.at < 900) { const r = seat(tap.el); if (!r) return null; seeds.set(to, tap.el); tap = null; return { out: true, r, undo: ghost($('view-home'), true) }; }
      if (to === 'home' && seeds.has(was)) { const el = seeds.get(was); seeds.delete(was); return { el, was, undo: was === 'videos' ? null : ghost($(`view-${was}`), false) }; } // Watchables colours the whole page, so only its card shrinks
      return null;
    },
    after(g, to) {
      if (!g) return; const view = $(`view-${to}`); const home = $('view-home'); const anims = []; let done = false; let c = null;
      const stop = () => { if (done) return; done = true; end = null; for (const a of anims) a.cancel(); c?.remove(); g.undo?.(); for (const v of [view, home, g.was && $(`view-${g.was}`)]) if (v) v.style.transformOrigin = ''; view.classList.remove('growing', 'gl-enter'); };
      const r = g.out ? g.r : seat(g.el); if (!r) { g.undo?.(); return; }
      end = stop; view.classList.add('growing'); c = card(); const at = small(r);
      if (g.out) {
        const o = { duration: 440, easing: 'cubic-bezier(.22, .9, .26, 1)', fill: 'both' }; home.style.transformOrigin = from(home);
        anims.push(home.animate([{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.55 }, { transform: 'scale(.93)', opacity: 0 }], o));
        anims.push(c.animate([{ transform: at, opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 0 }], o));
        view.style.transformOrigin = from(view); anims.push(view.animate([{ transform: at, opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: 'none', opacity: 1 }], o));
      } else {
        const o = { duration: 360, easing: 'cubic-bezier(.3, .8, .3, 1)', fill: 'both' }; c.style.zIndex = '5'; const old = g.undo && $(`view-${g.was}`);
        anims.push(c.animate([{ transform: 'none', opacity: g.undo ? 0 : 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0.9, offset: 0.7 }, { transform: at, opacity: 0 }], o));
        if (old) { old.style.transformOrigin = from(old); anims.push(old.animate([{ transform: 'none', opacity: 1 }, { opacity: 0.6, offset: 0.5 }, { transform: at, opacity: 0 }], o)); }
        home.style.transformOrigin = from(home); anims.push(home.animate([{ transform: 'scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], o));
      }
      anims[0].finished.then(stop, () => {}); setTimeout(stop, 900); // whatever happens, nothing stays half way
    },
  };
})();
// Each page keeps its place: leaving a page notes how far down it was, and coming back within half an hour returns there
// (until The Lair is closed). Tapping the page's own button again still goes to the top. Nothing is stored or fetched for it.
const placeY = {};
function placeBack(v) {
  const p = placeY[v]; delete placeY[v];
  if (!p || !(p.y > 60) || Date.now() - p.at > 30 * 60e3 || ['reader', 'search', 'board'].includes(v)) return;
  const t0 = Date.now(); let stop = false; const end = () => { stop = true; };
  for (const ev of ['touchstart', 'wheel', 'keydown', 'pointerdown']) addEventListener(ev, end, { once: true, passive: true });
  (function go() {
    if (stop || current !== v) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max >= p.y - 4) { scrollTo(0, p.y); return; }
    if (Date.now() - t0 < 1500) setTimeout(go, 80);
  })();
}
document.querySelectorAll('.tab[data-target]').forEach(t => t.addEventListener('click', () => { if (t.dataset.target === 'vault' && current === 'vault' && driveShown && !wm?.up() && !wm?.split() && drivePath !== vaultHome()) loadDrive(vaultHome()); openView(t.dataset.target, { bar: true }); })); // pressed again inside a folder: the Vault's front page
// Settings and Phone backup are pages of their own; in Classic on a computer they open in a window too
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href="/admin"], a[href="/backup"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !winMode()) return;
  e.preventDefault(); inWindow(a.getAttribute('href') === '/admin' ? 'settings' : 'backup', undefined, { bar: a.id === 'tab-settings' });
});
for (const b of document.querySelectorAll('[data-split]')) b.addEventListener('click', () => loadWm().then((m) => m.choose(current, whereNow())).catch(() => showToast('Could not open that. Check your connection.', 'error')));
// The phone dock in Horizon (20 Dec 2026): the four pages and one More button;
// Settings, the light, the look and the way back to the homepage sit behind it (their own buttons are only hidden).
$('tab-more')?.addEventListener('click', () => actionSheet('More', [
  { label: 'Search everything', icon: 'search', run: () => openView('search') },
  ...(isPerson() ? [] : [{ label: 'Settings', icon: 'settings', run: () => { location.href = '/admin'; } }]),
  { label: document.documentElement.dataset.light === 'night' ? 'Switch to day' : 'Switch to night', icon: 'moon', run: () => document.querySelector('.tabbar [data-lamp]')?.click() },
  ...(hasPlaces() ? [{ label: 'Choose the place behind', icon: 'image', run: openPlaces }] : []),
  { label: 'Switch to the Classic look', icon: 'pc', run: () => document.querySelector('.tabbar [data-look-switch]')?.click() },
  { label: 'Back to the homepage', icon: 'globe', run: () => { (FRAMED ? window.parent : window).location.href = '/'; } },
]));
document.querySelectorAll('[data-go]').forEach(el => el.addEventListener('click', () => openView(el.dataset.go)));
// Fewer apps on Home (27 Dec 2026): Camera and Create hold three pages each. A tap on the app, or on the page's title, lets
// the owner choose, in a small menu at the button. 'was' are the apps they took the place of: their place on Home and
// how often they were opened carry over.
const GROUPS = {
  camera: { title: 'Camera', was: ['filmcam', 'live', 'webcam'], of: [['filmcam', 'Film camera', 'aperture'], ['webcam', 'Webcam', 'pc'], ['live', 'Go live', 'mic']] },
  create: { title: 'Create', was: ['board', 'mood', 'hand'], of: [['board', 'Whiteboard', 'edit'], ['mood', 'Moodboard', 'mood'], ['hand', 'Handwriting', 'doc']] },
};
function pickGroup(name, el, app) {
  const g = GROUPS[name];
  actionSheet(g.title, g.of.map(([view, label, ic]) => ({ label, icon: ic, on: !app && view === current, run: () => { if (app) grow.from(el); openView(view); } })), el);
}
document.querySelectorAll('[data-group]').forEach(el => el.addEventListener('click', () => pickGroup(el.dataset.group, el, el.classList.contains('app'))));

// ================= sign in (owner only, through the helper) =================
$('signin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('signin-btn'); const err = $('signin-error');
  const username = $('signin-user').value.trim(); const password = $('signin-pass').value;
  if (!username || !password) return;
  btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
  try {
    const res = await fetch(`${EDGE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Sign-in failed.');
    session.set(data.token);
    $('signin-pass').value = '';
    await checkWho().catch(() => {});
    signedIn();
    if (!isPerson()) offerFaceId();
  } catch (e2) {
    err.textContent = e2 instanceof TypeError ? 'No internet connection.' : e2.message;
  } finally { btn.disabled = false; btn.textContent = 'Sign in'; }
});

let booted = false;
function signedIn() {
  const opening = document.body.classList.contains('auth-pending');
  document.body.classList.remove('signed-out', 'auth-pending');
  if (opening) { document.body.classList.add('lair-in'); setTimeout(() => document.body.classList.remove('lair-in'), 800); } // fades in (lair.css)
  if (!booted) { booted = true; boot(); homeSince = performance.now(); }
}
// Cards that arrive on Home after it is on screen (Important dates, PC asleep, Arriving on your PC, On this day) open
// smoothly, so what is under them glides down instead of jumping (15 Dec 2026: a smooth opening).
let homeSince = 0;
function revealCard(el) {
  if (!homeSince || performance.now() - homeSince < 60 || current !== 'home' || document.visibilityState !== 'visible') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cs = getComputedStyle(el); const h = el.offsetHeight; if (cs.display === 'none' || !h) return;
  const shut = { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px', opacity: 0 };
  const open = { height: `${h}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginTop: cs.marginTop, marginBottom: cs.marginBottom, borderTopWidth: cs.borderTopWidth, borderBottomWidth: cs.borderBottomWidth, opacity: 1 };
  el.style.overflow = 'hidden';
  const a = el.animate([shut, open], { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  a.onfinish = a.oncancel = () => { el.style.overflow = ''; };
}
const revealWatch = new MutationObserver((list) => { for (const m of list) if (m.oldValue !== null && !m.target.hidden) revealCard(m.target); });
for (const id of ['home-dates', 'connect-pc-card', 'pc-offline-note', 'home-xfer', 'home-memories']) { const el = document.getElementById(id); if (el) revealWatch.observe(el, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true }); }
// On Lock or being signed out: the copies of private things kept for speed leave this device; they are all kept safe in
// the helper or on the PC (Dec 2026). What exists only on this device stays: the whiteboard,
// where videos were stopped and unfinished uploads.
// ---- phones (22 Dec 2026) ----
// Open where you left off: the page and how far down it was are noted when The Lair goes to the background (an iPhone often
// closes a Home Screen app there). Opened again within three hours on a touch screen, it lands on that page and place
// instead of Home. A pull-down refresh uses the same note. Removed on Lock.
const TOUCHY = matchMedia('(hover: none)').matches || new URLSearchParams(location.search).has('touch');
const WHERE_KEY = 'lair.where';
const whoTag = () => who.username || who.name || who.role || '';
function whereSave() { if (!booted || !TOUCHY || FRAMED || wm?.split() || document.body.classList.contains('signed-out')) return; store.set(WHERE_KEY, { v: current, y: Math.round(scrollY), at: Date.now(), who: whoTag() }); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') whereSave(); });
addEventListener('pagehide', whereSave);
function whereBack(opened) {
  const w = store.get(WHERE_KEY); if (!TOUCHY || FRAMED || !w || w.who !== whoTag() || Date.now() - w.at > 3 * 3600e3) return;
  const v = w.v === 'reader' ? 'books' : w.v === 'search' ? 'home' : w.v;
  if (!VIEWS.includes(v) || !viewAllowed(v) || (opened && opened !== v)) return;
  if (!opened && v !== 'home') openView(v);
  if (!(w.y > 40) || v !== w.v) return;
  // the page fills in as its list arrives: go down once it is long enough, unless the owner has touched it meanwhile
  const t0 = Date.now(); let stop = false; const end = () => { stop = true; };
  for (const ev of ['touchstart', 'wheel', 'keydown', 'pointerdown']) addEventListener(ev, end, { once: true, passive: true });
  (function go() {
    if (stop || current !== v) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max >= w.y - 4) { scrollTo(0, w.y); return; }
    if (Date.now() - t0 < 5000) setTimeout(go, 120); else if (max > 40) scrollTo(0, max);
  })();
}
// Pull down to refresh: at the top of a page, pull down and let go; the page loads again (with the newest version of
// The Lair) and comes back to the same page. Touch screens only. Not over an open window, a player, StandBy, the reader,
// the Whiteboard, the Moodboard or a map, where a downward drag means something else.
if (TOUCHY) {
  let y0 = 0; let x0 = 0; let on = false; let sure = false; let pull = 0; let el = null; let going = false;
  const NEED = 64;
  const busy = (t) => topModal() || going || ['board', 'reader'].includes(current) || /\b(theatre|standby-on|wall-on|tv-on|he-on|home-edit)\b/.test(document.body.className)
    || !t || !t.closest || t.closest('canvas, .leaflet-container, input[type="range"], textarea, .player-bar, .ms-full, .sb, .nw, .vpk, .vr-screen, .vr-yt, .cm-msgs, .mb-stage, .gm-play, video') || document.fullscreenElement;
  const inner = (t) => { for (let n = t; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true; return false; };
  const paint = () => {
    if (!el) { el = document.createElement('div'); el.className = 'ptr'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = `${icon('down')}<span></span>`; document.body.appendChild(el); }
    el.style.transform = `translate(-50%, ${Math.round(pull) - 56}px)`; el.style.opacity = String(Math.min(1, pull / 40));
    el.classList.toggle('ready', pull >= NEED); el.classList.toggle('going', going);
    el.lastChild.textContent = going ? 'Refreshing' : pull >= NEED ? 'Let go to refresh' : 'Pull to refresh';
  };
  const away = () => { on = false; sure = false; pull = 0; if (el) { el.classList.add('back'); paint(); setTimeout(() => el && el.classList.remove('back'), 220); } };
  addEventListener('touchstart', (e) => { on = e.touches.length === 1 && scrollY <= 0 && !busy(e.target) && !inner(e.target); sure = false; if (on) { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; } }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!on) return;
    if (e.touches.length !== 1 || scrollY > 0 || e.defaultPrevented) { away(); return; } // defaultPrevented: something on the page is being carried
    const dy = e.touches[0].clientY - y0; const dx = e.touches[0].clientX - x0;
    if (!sure) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { away(); return; } if (dy < -6) { away(); return; } if (dy < 12) return; sure = true; }
    const was = pull >= NEED; pull = Math.max(0, Math.min(120, (dy - 12) * 0.5)); if ((pull >= NEED) !== was) haptic('edge'); paint();
  }, { passive: true });
  const up = () => {
    if (!on) return;
    if (sure && pull >= NEED) { on = false; going = true; pull = NEED; paint(); whereSave(); setTimeout(() => location.reload(), 260); }
    else away();
  };
  addEventListener('touchend', up, { passive: true }); addEventListener('touchcancel', () => { if (on) away(); }, { passive: true });
}

// Press and hold (also a right-click / Android's own long press): run, and swallow the tap that would follow
function holdFor(el, run) {
  let t = 0; let x = 0; let y = 0;
  const off = () => { clearTimeout(t); t = 0; };
  const go = () => { t = 0; el._held = Date.now(); haptic('hold'); run(); };
  el.addEventListener('touchstart', (e) => { off(); if (e.touches.length !== 1) return; x = e.touches[0].clientX; y = e.touches[0].clientY; t = setTimeout(go, 520); }, { passive: true });
  el.addEventListener('touchmove', (e) => { if (t && (Math.abs(e.touches[0].clientX - x) > 10 || Math.abs(e.touches[0].clientY - y) > 10)) off(); }, { passive: true });
  el.addEventListener('touchend', off, { passive: true }); el.addEventListener('touchcancel', off, { passive: true });
  el.addEventListener('click', (e) => { if (Date.now() - (el._held || 0) < 900) { e.stopPropagation(); e.preventDefault(); } }, true);
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (Date.now() - (el._held || 0) > 900) go(); });
}
// Back, in one place (22 Dec 2026: swipe from the left edge to go back). The same steps a person would take:
// close what is open on top, else the page's own Back button, else Home. False when there is nothing to go back to.
function goBack() {
  const b = document.body;
  if (b.classList.contains('signed-out')) return false;
  if (b.classList.contains('filming') && !topModal()) { filmcamReady?.then((m) => m.back()).catch(() => {}); return true; }
  if (topModal() || /\b(theatre|standby-on|wall-on|tv-on|h-editing|ms-on)\b/.test(b.className) || document.querySelector('.nw .nw-x, .vpk') || !$('select-bar').hidden || !$('drive-bar').hidden) {
    (document.activeElement || b).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true;
  }
  const view = document.querySelector('.view.active');
  const back = view && [...view.querySelectorAll('button[id$="-back"], button[aria-label="Back"], button[aria-label^="Back to"]')].find((x) => !x.hidden && !x.disabled && x.getClientRects().length);
  if (back) { back.click(); return true; }
  if (current !== 'home') { openView('home'); return true; }
  return false;
}
if (TOUCHY) {
  // the phone's own Back (Android's button or edge swipe, Safari's swipe) does the same: one spare step is kept in the
  // browser's history, and each time it is used up goBack runs and the step is put back
  const arm = () => { if (FRAMED) return; try { history.replaceState({ lair: 1 }, ''); history.pushState({ lair: 1 }, '', location.href); sessionStorage.setItem('lair.trap', String(history.length)); } catch {} };
  try { const n = Number(sessionStorage.getItem('lair.trap')); if (!n || history.length < n || performance.getEntriesByType('navigation')[0]?.type === 'navigate') arm(); } catch {} // come to afresh (from the homepage, say): that step is not there yet
  // (an address changed from outside, by a tapped notification or a Shortcut, also arrives here, without our mark: not Back)
  if (!FRAMED) addEventListener('popstate', (e) => { const h = location.hash.slice(1); if (booted && !e.state && (VIEWS.includes(h) || mailHash(h) || h.startsWith('drive-'))) return; if (booted && (wm?.split() ? wm.back() : goBack())) arm(); else { try { sessionStorage.removeItem('lair.trap'); } catch {} history.back(); } });
  // our own swipe, for a Home Screen app on an iPhone, which has no Back of its own: start at the left edge, drag right
  let x0 = null; let y0 = 0; let dx = 0; let chip = null;
  const busy = (t) => $('photo-lightbox').classList.contains('active') || ['board', 'reader'].includes(current) || document.body.classList.contains('standby-on') || !t.closest || t.closest('canvas, .leaflet-container, input[type="range"], .sb, .mb-stage, .gm-play, .fc-cam');
  const paint = () => {
    if (!chip) { chip = document.createElement('div'); chip.className = 'edge-back'; chip.setAttribute('aria-hidden', 'true'); chip.innerHTML = icon('back'); document.body.appendChild(chip); }
    chip.style.transform = `translate(${Math.round(Math.min(64, dx * 0.6)) - 44}px, -50%)`; chip.style.opacity = String(Math.max(0, Math.min(1, dx / 50))); chip.classList.toggle('ready', dx > 70);
  };
  const away = () => { x0 = null; dx = 0; if (chip) { chip.classList.add('back'); paint(); setTimeout(() => chip && chip.classList.remove('back'), 200); } };
  addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 && e.touches[0].clientX < 22 && !busy(e.target) ? e.touches[0].clientX : null; if (x0 !== null) { y0 = e.touches[0].clientY; dx = 0; } }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    const mx = e.touches[0].clientX - x0; const my = e.touches[0].clientY - y0;
    if (e.touches.length !== 1 || (Math.abs(my) > 16 && Math.abs(my) > Math.abs(mx))) { away(); return; }
    dx = Math.max(0, mx); if (dx > 8) paint();
  }, { passive: true });
  addEventListener('touchend', () => { if (x0 === null) return; const did = dx > 70; away(); if (did) { haptic('edge'); goBack(); } }, { passive: true });
  addEventListener('touchcancel', () => { if (x0 !== null) away(); }, { passive: true });

  // press and hold a dock / taskbar button for that page's shortcuts
  const toCat = (k) => { const first = !!onOpen.videos; if (videoShow) videoShow = ''; videoCat = k; shelfIntro = true; openView('videos'); if (!first) renderVideos(); };
  const toSeg = (k) => { openView('photos'); document.querySelector(`#photos-seg .seg[data-seg="${k}"]`)?.click(); };
  const SHORT = {
    home: () => [{ label: 'Search everything', icon: 'search', run: () => openSearch() }, { label: 'StandBy clock', icon: 'moon', run: openStandby }, { label: 'Lock The Lair', icon: 'lock', run: () => $('btn-signout').click() }],
    photos: () => [{ label: 'Library', icon: 'photos', run: () => toSeg('all') }, ...(isPerson() ? [] : [{ label: 'Favourites', icon: 'heart', run: () => toSeg('favs') }]), { label: 'Folders', icon: 'folder', run: () => toSeg('folders') }, ...(isPerson() ? [] : [{ label: 'Homepage photos', icon: 'star', run: () => toSeg('site') }])],
    videos: () => [{ label: 'Downloads', icon: 'down', run: () => toCat('mine') }, { label: 'Youtubed', icon: 'link', run: () => toCat('links') }, { label: 'Explore', icon: 'globe', run: () => toCat('explore') }],
    vault: () => [...(isPerson() ? [] : [{ label: 'Shared links', icon: 'link', run: () => { openView('vault'); sharesSheet(); } }, { label: 'Recently deleted', icon: 'undo', run: () => { openView('vault'); vaultMore((m) => m.bin()); } }]), { label: 'Search everything', icon: 'search', run: () => openSearch() }],
  };
  document.querySelectorAll('.tab[data-target]').forEach((t) => { const mk = SHORT[t.dataset.target]; if (mk) holdFor(t, () => actionSheet(t.textContent.trim(), mk())); });
}

// Half-typed words are kept on the device (a chat message, a Clipboard line, a new Wishlist thing) for a day, so leaving
// the page or the app closing does not lose them. Emptied when sent; removed on Lock.
const DRAFT = 'lair.draft';
function draftGet(k) { const d = (store.get(DRAFT) || {})[`${whoTag()}|${k}`]; return d && Date.now() - d.at < 24 * 3600e3 ? d.t : ''; }
function draftSet(k, t) { const all = store.get(DRAFT) || {}; const key = `${whoTag()}|${k}`; if (t && String(t).trim()) all[key] = { t: String(t).slice(0, 20000), at: Date.now() }; else delete all[key]; for (const x of Object.keys(all)) if (Date.now() - all[x].at > 24 * 3600e3) delete all[x]; if (Object.keys(all).length) store.set(DRAFT, all); else store.del(DRAFT); }
window.lairDraft = { get: draftGet, set: draftSet };
function forgetDevice() {
  try { navigator.serviceWorker?.controller?.postMessage({ forget: 'pics' }); caches.delete('lair-pics-v1'); } catch {} // the kept small pictures (sw.js)
  for (const k of ['lair.clip', 'lair.shelf', 'lair.cal', 'lair.wish', 'lair.books', 'lair.search.recent', 'lair.drives', 'lair.cars', 'lair.comms', 'lair.docdates', 'lair.music.pass', 'lair.hand', 'lair.mail', 'lair.mail.draft', 'lair.mail.pics', 'lair.mood', 'lair.games', 'lair.games.shelf', 'lair.study', 'lair.study.dates', 'lair.study.run', 'lair.study.used', LABS_KEY, WHERE_KEY, DRAFT]) store.del(k);
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith('lair.music.last') || k.startsWith('lair.videoList') || k.startsWith('lair.gal.first'))) localStorage.removeItem(k); } } catch {}
}
function signedOut(message = '') {
  session.clear(); store.del(WHO_KEY); forgetDevice();
  if (FRAMED) { SHELL?.signedOut(); return; }
  if (booted) { location.reload(); return; }
  $('signin-error').textContent = message;
  document.body.classList.add('signed-out'); document.body.classList.remove('auth-pending');
  showSignin();
}

// ---- Who is signing in? (19 Dec 2026
// ) ----
// A device that has been signed in before remembers the names of everyone with a sign-in (asked from the helper while
// signed in, at most every 12 hours; kept through Lock on purpose). The sign-in screen then shows them as profiles: tap
// one, type the password. A device nobody has signed in on shows the plain form, so the internet is never told who has
// an account. "Someone else" is always there.
const PROFILES_KEY = 'lair.profiles';
function profiles() { try { const l = JSON.parse(localStorage.getItem(PROFILES_KEY) || '[]'); return Array.isArray(l) ? l.filter((p) => p && typeof p.u === 'string' && p.u) : []; } catch { return []; } }
// Since later that day: the list is the helper's public
// one, /public/profiles: everyone the owner has not switched off in Settings › People › Sign-in screen. Any device gets it; the
// copy kept here only makes it show at once, and with no connection.
async function keepProfiles() {
  try {
    const r = await fetch(`${EDGE}/public/profiles`); if (!r.ok) return false;
    const list = ((await r.json()).profiles || []).slice(0, 40).map((p) => ({ u: String(p.username || ''), n: String(p.name || p.username || '').slice(0, 40), o: p.owner ? 1 : 0 })).filter((p) => p.u);
    const was = localStorage.getItem(PROFILES_KEY) || '[]'; const next = JSON.stringify(list);
    localStorage.setItem(PROFILES_KEY, next);
    return was !== next;
  } catch { return false; } // offline: the last list stays
}
const pfHue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const pfAv = (p) => `<span class="pf-av" style="--h:${pfHue(p.u)}" aria-hidden="true">${esc((p.n || p.u).trim().charAt(0).toUpperCase())}</span>`;
function pfMode(mode) { // 'pick' the profiles, 'one' a chosen profile, 'plain' the old form
  const form = $('signin-form'); form.dataset.pf = mode;
  $('profile-box').hidden = mode !== 'pick'; $('pf-picked').hidden = mode === 'pick' || !profiles().length;
  $('signin-user-field').hidden = mode === 'one';
  if (mode === 'pick') { $('faceid-box').hidden = true; $('password-box').hidden = true; }
  if (mode === 'plain') { $('pf-av').outerHTML = '<span class="pf-av" id="pf-av" hidden></span>'; $('pf-name').textContent = ''; $('pf-back').textContent = 'Back to profiles'; }
}
async function showSignin(again) {
  const list = profiles();
  if (!again) keepProfiles().then((changed) => { if (changed && document.body.classList.contains('signed-out') && ($('signin-form').dataset.pf === 'pick' || (!list.length && !$('signin-user').value && !$('signin-pass').value))) showSignin(true); });
  if (!list.length) { pfMode('plain'); return showFaceIdIfSetUp(); }
  $('pf-list').innerHTML = list.map((p, i) => `<button type="button" class="pf" role="listitem" data-pf="${i}">${pfAv(p)}<span class="pf-n">${esc(p.n || p.u)}</span></button>`).join('');
  pfMode('pick');
}
$('pf-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-pf]'); const p = b && profiles()[Number(b.dataset.pf)]; if (!p) return;
  $('signin-error').textContent = ''; $('signin-user').value = p.u; $('signin-pass').value = '';
  pfMode('one');
  const av = document.createElement('span'); av.innerHTML = pfAv(p); av.firstChild.id = 'pf-av'; $('pf-av').replaceWith(av.firstChild);
  $('pf-name').textContent = p.n || p.u; $('pf-back').textContent = 'Switch profile';
  if (p.o) await showFaceIdIfSetUp(); else { $('faceid-box').hidden = true; $('password-box').hidden = false; }
  if (!$('password-box').hidden) $('signin-pass').focus({ preventScroll: true });
});
$('pf-other').addEventListener('click', () => { $('signin-error').textContent = ''; $('signin-user').value = ''; pfMode('plain'); $('faceid-box').hidden = true; $('password-box').hidden = false; $('signin-user').focus(); });
$('pf-back').addEventListener('click', () => { $('signin-error').textContent = ''; $('signin-pass').value = ''; showSignin(true); });

// ---- Face ID ----
// This device remembers that it has Face ID set up for The Lair, so the sign-in screen can lead with it
const FACEID_KEY = 'lair.faceid';
async function showFaceIdIfSetUp() {
  const on = store.get(FACEID_KEY) && await passkeySupported();
  $('faceid-box').hidden = !on;
  $('password-box').hidden = !!on;
  if (!on && !$('signin-user-field').hidden) $('signin-user').focus({ preventScroll: true });
}
$('btn-show-password').addEventListener('click', () => { $('faceid-box').hidden = true; $('password-box').hidden = false; ($('signin-user-field').hidden ? $('signin-pass') : $('signin-user')).focus(); });
$('btn-faceid').addEventListener('click', async () => {
  const btn = $('btn-faceid'); const err = $('signin-error');
  btn.disabled = true; err.textContent = '';
  try {
    const data = await loginWithPasskey();
    session.set(data.token);
    await checkWho().catch(() => {});
    signedIn();
  } catch (e) {
    if (!e.cancelled) err.textContent = e.message;
    if (e.status === 401 && /isn't set up/.test(e.message)) { store.del(FACEID_KEY); showFaceIdIfSetUp(); }
  } finally { btn.disabled = false; }
});
// After a password sign-in on a phone or computer that can do it, offer Face ID once
async function offerFaceId() {
  if (store.get(FACEID_KEY) || store.get('lair.faceidAsked') || !(await passkeySupported())) return;
  store.set('lair.faceidAsked', true);
  const body = openSheet('Use Face ID next time?', `<p class="sheet-note">Sign in with a glance instead of typing your password. Your face never leaves this device.</p>
    <button class="btn btn-primary btn-block" id="faceid-yes">Set up Face ID</button>`);
  $('sheet-cancel').textContent = 'Not now';
  body.querySelector('#faceid-yes').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await registerPasskey(session.get()); store.set(FACEID_KEY, true); closeSheet(); showToast('Face ID is ready. Use it next time you sign in.', 'success'); }
    catch (err) { b.disabled = false; if (!err.cancelled) showToast(err.message, 'error'); }
  });
}
$('btn-signout').addEventListener('click', async () => {
  if (!(await showConfirm('Lock The Lair?', 'You will need your password to come back in on this device.', 'Lock'))) return;
  try { await fetchWithAuth(`${EDGE}/auth/logout`, { method: 'POST' }); } catch {}
  session.clear(); store.del(WHO_KEY); forgetDevice(); try { sessionStorage.removeItem('lair.wins'); sessionStorage.removeItem('lair.split'); } catch {}
  if (FRAMED) SHELL?.signedOut(); else location.reload();
});

function boot() {
  pollStatus();
  if (may('movies')) { bindContinue(); showContinue(); }
  showResume();
  applyHomeOrder(); fitApps(); if (FRAMED !== 'win') { loadHomeEdit(); loadWidgets(); }
  if (!FRAMED) import('./side.js?v=1').then((m) => { sideMod = m; m.init({ icon, group: (n, el) => pickGroup(n, el, true), groupOf: (v) => Object.keys(GROUPS).find((g) => GROUPS[g].was.includes(v)), wall: openWall, closed: peekShut }); }).catch(() => {}); // an iPad held wide: columns
  if (!FRAMED) setTimeout(checkNews, 1600); // what's new, once Home has settled
  onOpen.vault = initDrive;
  onOpen.videos = initVideos;
  onOpen.photos = initPhotos;
  onOpen.documents = initDocuments;
  onOpen.music = initMusic;
  $('tile-clip').addEventListener('click', clipSheet);
  if (!isPerson()) { const kept = store.get('lair.docdates'); if (Array.isArray(kept)) { dateItems = kept; renderHomeDates(); } loadDates(); } // the last list first: no jump
  paintDrivesTile();
  if (!isPerson()) setTimeout(() => loadDesk().catch(() => {}), 1200); // fills in the Calendar button on Home
  bindLightbox();
  if (may('photos') && FRAMED !== 'win') loadMemories();
  const params = new URLSearchParams(location.search);
  const want = location.hash.replace('#', '').replace(/^theater$/, 'videos'); // old links to Theater
  if (params.get('share') === 'true') { history.replaceState({}, '', location.pathname); openView('vault'); }
  else if (driveFromHash()) { /* started or stopped a drive */ }
  else if (albumFromHash()) { /* an album, from the iPhone's widget */ }
  else if (want === 'wall' && !FRAMED) { history.replaceState(null, '', location.pathname); openWall(); }
  else if (want === 'standby') { history.replaceState(null, '', location.pathname); openStandby(); }
  else if (mailHash(want) && !FRAMED) fromNoteSoon(want);
  else if (VIEWS.includes(want)) { if (FRAMED || restoreShell() !== 'split') { openView(want); whereBack(want); } }
  else if (FRAMED !== 'win' && !want) { if (!FRAMED && wallKept()) openWall(); else if (FRAMED || restoreShell() !== 'split') whereBack(); }
  else if (FRAMED === 'win') openView('home');
  if (FRAMED) SHELL?.ready(window);
}
// After a reload: the two pages, or the windows, that were open
function restoreShell() {
  let s = null; let w = null; try { s = sessionStorage.getItem('lair.split'); w = sessionStorage.getItem('lair.wins'); } catch { return ''; }
  if (s && innerWidth >= 740) { loadWm().then((m) => m.restoreSplit()).catch(() => {}); return 'split'; }
  if (w && w !== '[]' && winMode()) { loadWm().then((m) => { if (!m.count()) m.restore(); }).catch(() => {}); return 'windows'; }
  return '';
}

// ================= PC status (only while Home is on screen) =================
let statusTimer = null;
let pcOnline = null; // null = not known yet
let lastStatus = null;
const pcHist = []; // CPU and RAM each time Home asked (every 30 s on Home), for the PC widget's little graph
async function pollStatus() {
  clearTimeout(statusTimer);
  if (!booted || document.visibilityState !== 'visible') return;
  checkComms(); checkMail(); if (current === 'home') askListen();
  try {
    const r = await edge('/pc/status');
    lastStatus = r;
    const st = r.status;
    pcOnline = r.online; if (r.online) sendFilm();
    $('pc-dot').className = `dot ${r.online ? 'on' : 'off'}`;
    $('connect-pc-card').hidden = r.paired;
    $('pc-offline-note').hidden = r.online || !r.paired;
    if (!r.paired) {
      $('pc-pill-text').textContent = 'PC not connected';
      $('tile-pc-big').textContent = '--'; $('tile-pc-label').textContent = 'Not connected'; $('tile-pc-fill').style.width = '0%';
    } else if (!st) {
      $('pc-pill-text').textContent = isPerson() ? (r.online ? 'PC online' : 'PC asleep') : 'Waiting for PC';
    } else {
      $('pc-pill-text').textContent = r.online ? 'PC online' : 'PC asleep';
      $('pc-offline-text').textContent = `Last seen ${ago(st.lastSeen)}. Files and movies come back when it's on. Everything else works.`;
      if (r.online) { $('tile-pc-big').textContent = `${st.cpu ?? '--'}%`; $('tile-pc-label').textContent = `CPU · RAM ${st.ram ?? '--'}%`; }
      else { $('tile-pc-big').textContent = 'Asleep'; $('tile-pc-label').textContent = `Seen ${ago(st.lastSeen)}`; }
      $('tile-pc-fill').style.width = r.online && Number.isFinite(Number(st.cpu)) ? `${Math.min(100, Math.max(0, Number(st.cpu)))}%` : '0%';
      if (r.online && Number.isFinite(Number(st.cpu))) { pcHist.push({ at: Date.now(), cpu: Number(st.cpu), ram: Number(st.ram) || 0 }); if (pcHist.length > 60) pcHist.shift(); }
      window.dispatchEvent(new Event('lair-pc'));
      renderUsage(st.usage);
    }
    if (r.online && !isPerson()) pollTransfers(); else $('home-xfer').hidden = true;
    if (r.online) { picLane(); if (!FRAMED) warmVideos(); if (!lastSync) { lastSync = Date.now(); syncPosSoon(1500); } }
  } catch (e) {
    if (e.offline) { $('pc-pill-text').textContent = 'No internet'; if (current !== 'home') statusTimer = setTimeout(pollStatus, 12000); } // it said so on every page until Home was opened
  }
  // only while Home is on screen (Dec 2026: it went on every 2 minutes on every page); opening Home asks again
  if (current === 'home') statusTimer = setTimeout(pollStatus, 30000);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && current === 'home') pollStatus(); });

// Arriving on the PC (13 Dec 2026: live progress of copies to the home PC), js/transfers.js. A card on Home only
// while something is coming in: asked with Home's own 30 s check, then every 5 s while a copy moves, only on Home and on screen.
const TRANSFERS_JS = './transfers.js?v=6';
// Jobs the owner crossed off Home's card, by kind, until that kind of job is over (this device only)
const txGone = () => { try { return JSON.parse(localStorage.getItem('lair.txGone') || '{}') || {}; } catch { return {}; } };
const txGoneSave = (g) => { try { localStorage.setItem('lair.txGone', JSON.stringify(g)); } catch { /* private mode */ } };
let txMod = null; let txTimer = null;
// the small cross on a row of Home's card: the card itself opens the Control room, so the click stops here
function txCross(e) {
  const x = e.target.closest('[data-tx-x]'); if (!x) return;
  if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault(); e.stopPropagation();
  const row = x.closest('.tx'); row.hidden = true;
  if (x.dataset.kind !== undefined) { const g = txGone(); g[x.dataset.kind] = 1; txGoneSave(g); pollTransfers(); }
  else postJSON('/api/transfers/hide', { name: row.dataset.name }).then(pollTransfers, (err) => { showToast(err.message, 'error'); pollTransfers(); });
}
$('home-xfer-list').addEventListener('click', txCross); $('home-xfer-list').addEventListener('keydown', txCross);
async function pollTransfers() {
  clearTimeout(txTimer);
  if (current !== 'home' || document.visibilityState !== 'visible') return;
  try {
    txMod ||= await import(TRANSFERS_JS);
    const d = await api('/api/transfers');
    const gone = txGone(); const was = Object.keys(gone).length;
    for (const k of Object.keys(gone)) if (!d.jobs.some((j) => j.kind === k)) delete gone[k];
    if (Object.keys(gone).length !== was) txGoneSave(gone);
    d.jobs = d.jobs.filter((j) => !gone[j.kind]);
    const on = txMod.busy(d);
    $('home-xfer').hidden = !on;
    if (on) { $('home-xfer-title').textContent = txMod.title(d); $('home-xfer-list').innerHTML = txMod.render(d, esc, false); txTimer = setTimeout(pollTransfers, 5000); }
  } catch { $('home-xfer').hidden = true; }
}

// The Vault tile is a ring (Dec 2026): one coloured part per folder (Files, Photos, Videos, Music, Backups, People)
const RING_NAMES = { Movies: 'Videos', Backups: 'Phone backups' };
let lastUsage = null;
function paintRing(u, pct) {
  const g = $('vault-ring'); if (!g) return;
  const C = 2 * Math.PI * 18;
  const parts = !isPerson() && u.parts ? Object.entries(u.parts).filter(([, n]) => n > 0) : [['', u.used]];
  let off = 0; let html = '';
  for (const [name, n] of parts) {
    const len = Math.min(C - off, (n / u.quota) * C); if (len < 0.25) continue;
    html += `<circle class="ring-seg ${name ? `rs-${name.toLowerCase()}` : ''}" cx="22" cy="22" r="18" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
    off += len;
  }
  g.innerHTML = html;
  $('vault-ring-pct').textContent = `${pct < 1 && pct > 0 ? '<1' : Math.round(pct)}%`;
  $('tile-vault').classList.toggle('ring-warn', pct > 90);
  $('tile-vault').title = parts.filter(([name]) => name).map(([name, n]) => `${RING_NAMES[name] || name}: ${fmtBytes(n)}`).join('\n');
}
function renderUsage(u) {
  if (!u) return;
  lastUsage = u;
  const pct = Math.min(100, (u.used / u.quota) * 100);
  const color = pct > 90 ? 'var(--err)' : pct > 75 ? 'var(--warn)' : 'var(--accent)';
  $('drive-usage-fill').style.width = `${pct.toFixed(1)}%`; $('drive-usage-fill').style.background = color;
  paintRing(u, pct);
  window.dispatchEvent(new Event('lair-usage'));
  if (!isPerson()) {
    $('tile-vault-big').textContent = 'Vault';
    $('tile-vault-label').textContent = `Your files · ${fmtBytes(u.used)}`;
  }
  $('drive-usage-text').textContent = `${fmtBytes(u.used)} of ${fmtBytes(u.quota)}${u.counting ? ' (counting…)' : ''}`;
}

// Remote PC (Dec 2026): Chrome Remote Desktop is set up on the PC. The Lair only opens it (new tab;
// on Android the Chrome Remote Desktop app takes the link if installed). Its own Google sign-in and PIN guard it.
const REMOTE_URL = 'https://remotedesktop.google.com/access';
function openRemote() {
  if (pcOnline === false) showToast('Your PC looks asleep. Remote Desktop needs it on.');
  window.open(REMOTE_URL, '_blank', 'noopener');
}
// The PC pill and tile open the Control room (Dec 2026; it replaced the Home PC sheet). Not connected yet: Home shows Connect PC.
const openControl = () => { if (isPerson()) return; if (lastStatus && !lastStatus.paired) return openView('home'); openView('control'); };
$('pc-pill').addEventListener('click', openControl);
$('tile-pc').addEventListener('click', openControl);

// Connect PC: the helper gives a one-time code, the PC swaps it for its own key
$('btn-connect-pc').addEventListener('click', async () => {
  const btn = $('btn-connect-pc'); btn.disabled = true; btn.textContent = 'Connecting…';
  try {
    const { code } = await edgeJSON('POST', '/pc/pair-code', {});
    await postJSON('/api/edge/link', { code });
    showToast('PC connected', 'success');
    setTimeout(pollStatus, 4000);
  } catch (e) {
    showToast(e.offline ? 'Your PC needs to be on to connect it.' : e.message, 'error');
  } finally { btn.disabled = false; btn.textContent = 'Connect'; }
});

// ================= Radar =================
async function loadRadar() {
  let visits;
  try { visits = (await edge('/radar')).visits || []; }
  catch (e) { $('radar-today').textContent = e.offline ? 'No internet' : 'Not loaded'; $('radar-feed').innerHTML = failHtml(e); return; }
  const today = dayKey(Date.now());
  const todays = visits.filter(v => dayKey(v.at) === today);
  $('radar-today').textContent = todays.length === 1 ? '1 visitor today' : `${todays.length} visitors today`;

  const feed = $('radar-feed');
  if (!visits.length) { feed.innerHTML = '<p class="soft pad">No visitors yet.</p>'; return; }
  let lastDay = ''; let html = '';
  const yesterday = dayKey(Date.now() - 86400000);
  for (const v of visits.slice(0, 60)) {
    const d = dayKey(v.at);
    if (d !== lastDay) {
      lastDay = d;
      const label = d === today ? 'Today' : d === yesterday ? 'Yesterday' : new Date(v.at).toLocaleDateString('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' });
      html += `<div class="r-day">${esc(label)}</div>`;
    }
    const when = new Date(v.at).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
    html += `<div class="r-row"><span class="r-flag">${icon('globe')}</span><span class="r-text"><span class="r-place">${esc(v.city || 'Unknown place')}${v.country ? `, ${esc(v.country)}` : ''}</span><span class="tile-label soft">${esc(v.device || v.type || 'Visit')}</span></span><span class="r-when">${esc(when)}</span></div>`;
  }
  feed.innerHTML = html;
}

// ================= VAULT (drive on the PC) =================
let drivePath = store.get('lair.drivePath') || '';
let driveItems = [];
let driveSort = store.get('lair.driveSort') || 'name';
let driveLayout = store.get('lair.driveLayout') || 'list';
let driveQuery = '';
let driveShown = null; let driveAt = 0; // the folder on the screen, and when the PC was last asked about it
let driveReadOnly = false; // a person looking in one of the owner's areas
let driveCan = 'edit'; // what a person may do here: look, add (new things only) or edit (Settings › People)
const CAN_WORD = { look: 'Look only', add: 'Can add', edit: 'Can change' };
const myFolder = () => (isPerson() ? `People/${who.username}` : '');
// The Vault opens on the owner's own files (a person: on their own folder). The PC's other folders are the row of places above them.
const vaultHome = () => myFolder() || 'Files';
const PLACE_NAMES = { Movies: 'Videos', Backups: 'Phone backups' };
const PLACE_ICONS = { Photos: 'photos', Movies: 'film', Music: 'music', Backups: 'phone', People: 'face', Files: 'folder' };
// where a path is, in the words of the page: [{ name, path }], nothing for the Vault's own front page
function driveTrail(path) {
  const home = vaultHome(); const parts = path ? path.split('/') : [];
  if (path === home) return [];
  const own = path.startsWith(`${home}/`); const skip = own ? home.split('/').length : 0;
  return parts.slice(skip).map((name, i) => ({ name: !own && !i ? PLACE_NAMES[name] || name : name, path: parts.slice(0, skip + i + 1).join('/') }));
}
// the short form of a folder (lair-server vault.js) made into the items the page works with; an older PC sends them whole
function driveUnpack(d) {
  if (d.v !== 2) return d.items;
  return d.items.map((i) => {
    const path = `${d.path}/${i.n}`; if (i.d) return { name: i.n, path, type: 'folder', modified: i.m, count: i.c, look: i.look };
    const q = `p=${encodeURIComponent(path)}&v=${i.m}&t=${i.t ? `f1.${d.exp}.${i.t}` : ''}`;
    const it = { name: i.n, path, type: 'file', modified: i.m, size: i.s, kind: i.k, url: `/api/drive/file?${q}`, download: `/api/drive/file?${q}&dl=1` };
    if (i.p) { it.thumb = `/api/drive/preview?${q}&size=thumb`; it.preview = `/api/drive/preview?${q}&size=preview`; }
    return it;
  });
}
const KIND_ICON = { image: 'image', video: 'film', audio: 'music', pdf: 'doc', text: 'doc', other: 'box' };

// Words inside documents (25 Dec 2026): the PC reads PDFs, Word, PowerPoint, Excel and text files. A moment after the
// typing stops it is asked for the typed words under the open folder, and what it finds is listed below the names
// that match. An older PC has no such answer and nothing more shows.
let driveWords = null; let wordsTimer = 0; let wordsSeq = 0;
function wordsLook() {
  clearTimeout(wordsTimer);
  const q = driveQuery; const at = drivePath;
  if (driveWords && driveWords.q !== q) driveWords = null;
  if (q.length < 3) return;
  wordsTimer = setTimeout(async () => {
    const me = ++wordsSeq; const front = at === vaultHome(); const got = { q, items: [], names: [], pending: 0 };
    const show = () => { if (me !== wordsSeq || q !== driveQuery || at !== drivePath) return; driveWords = got; renderDrive(); };
    // names in the other folders: from the front page anywhere in the Vault, else in the folders inside this one
    api(`/api/search?q=${encodeURIComponent(q)}&limit=${front ? 40 : 80}`).then((d) => { got.names = (d.items || []).filter((i) => i.path && i.path.split('/').slice(0, -1).join('/') !== at && i.path.includes('/') && (front || i.path.startsWith(`${at}/`))).slice(0, 25); if (got.names.length) show(); }, () => {});
    let d; try { d = await api(`/api/words?q=${encodeURIComponent(q)}${at && !front ? `&in=${encodeURIComponent(at)}` : ''}&limit=30`); } catch { return; }
    got.items = d.items || []; got.pending = d.pending || 0; show();
  }, 380);
}
const markWords = (text, q) => {
  const words = q.split(/\s+/).filter((w) => w.length >= 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return esc(text);
  return String(text || '').split(new RegExp(`(${words.join('|')})`, 'ig')).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
};
function wordsBlock(list) {
  let box = $('drive-words');
  const now = driveWords && driveWords.q === driveQuery ? driveWords : null;
  const found = now?.items || []; const names = now?.names || [];
  if (!found.length && !names.length) { box?.remove(); return 0; }
  if (!box) { box = document.createElement('div'); box.id = 'drive-words'; box.className = 'drive list dw'; list.after(box); }
  box.innerHTML = '';
  const add = (it, meta, more = '') => {
    const el = document.createElement('div'); el.className = 'item dw-row';
    el.innerHTML = `<button class="item-main" title="${esc(it.name)}">${it.type === 'folder' ? folderArt(it) : it.thumb ? `<span class="thumb"><img src="${esc(picUrl(it.thumb))}" alt="" loading="lazy" decoding="async"></span>` : `<span class="thumb k-${esc(it.kind || 'other')}">${icon(KIND_ICON[it.kind] || 'doc')}</span>`}<span class="item-text"><span class="item-name">${esc(it.name)}</span><span class="item-meta">${esc(meta)}</span>${more}</span></button><button class="item-more" aria-label="Show ${esc(it.name)} in its folder" title="Show in its folder">${icon('folder')}</button>`;
    el.querySelector('.item-main').addEventListener('click', () => (it.page && /\.pdf$/i.test(it.name) ? window.open(`${TUNNEL_URL}${it.url}#page=${it.page}`, '_blank', 'noopener') : it.preview || it.kind === 'video' ? (it.kind === 'video' && it.path.startsWith('Movies/') ? playVideo(it) : openLightbox(it, names.includes(it) ? names : [it])) : openItem(it)));
    el.querySelector('.item-more').addEventListener('click', () => loadDrive(it.path.split('/').slice(0, -1).join('/')));
    box.appendChild(el);
  };
  const where = (it) => driveTrail(it.path.split('/').slice(0, -1).join('/')).map((c) => c.name).join(' › ') || (isPerson() ? 'My folder' : 'Vault');
  if (names.length) { box.insertAdjacentHTML('beforeend', '<p class="dw-h">In other folders</p>'); for (const it of names) add(it, where(it)); }
  if (found.length) { box.insertAdjacentHTML('beforeend', '<p class="dw-h">Inside documents</p>'); for (const it of found) add(it, [where(it), it.page ? `page ${it.page}${it.pages ? ` of ${it.pages}` : ''}` : ''].filter(Boolean).join(' · '), `<span class="item-snip">${markWords(it.snippet, driveWords.q)}</span>`); }
  if (now.pending) box.insertAdjacentHTML('beforeend', `<p class="dw-note">The PC is still reading ${now.pending} ${now.pending === 1 ? 'document' : 'documents'}, so more may turn up.</p>`);
  return found.length + names.length;
}

function initDrive() {
  $('drive-sort').value = driveSort;
  $('drive-sort').addEventListener('change', (e) => { driveSort = e.target.value; store.set('lair.driveSort', driveSort); renderDrive(); });
  $('drive-search').addEventListener('input', (e) => { driveQuery = e.target.value.trim().toLowerCase(); wordsLook(); renderDrive(); });
  $('drive-view-toggle').addEventListener('click', () => { driveLayout = driveLayout === 'list' ? 'grid' : 'list'; store.set('lair.driveLayout', driveLayout); renderDrive(); });
  $('drive-back').addEventListener('click', () => (drivePath === vaultHome() ? openView('home') : loadDrive(driveUp()))); // the front page goes Home, a folder one up
  $('drive-crumbs').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) loadDrive(b.dataset.p); });
  $('drive-select').addEventListener('click', () => drivePick(!drivePicking));
  $('drive-places').addEventListener('click', (e) => { const b = e.target.closest('[data-p], [data-do]'); if (!b) return; if (b.dataset.p) return loadDrive(b.dataset.p); if (b.dataset.do === 'links') sharesSheet(); else vaultMore((m) => m.bin()); });
  $('dsel-all').addEventListener('click', () => { const all = sortedItems(); const every = all.length && all.every((i) => drivePicked.has(i.path)); drivePicked.clear(); if (!every) all.forEach((i) => drivePicked.add(i.path)); drivePaintPick(); });
  $('dsel-move').addEventListener('click', () => { const l = drivePickItems(); if (l.length) vaultMore((m) => m.move(l)); });
  $('dsel-del').addEventListener('click', () => { const l = drivePickItems(); if (l.length) vaultMore((m) => m.remove(l)); });
  $('dsel-end').addEventListener('click', () => drivePick(false));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && current === 'vault') driveStale(); }); // links to pictures run out after a day or two
  $('drive-add').addEventListener('click', () => {
    const trail = driveTrail(drivePath); const here = { type: 'folder', path: drivePath, name: trail.length ? trail[trail.length - 1].name : isPerson() ? 'My folder' : 'Files' };
    actionSheet(`Add to ${trail.length ? here.name : 'the Vault'}`, [
      { label: 'Upload files', icon: 'upload', run: () => $('drive-file-input').click() },
      ...(canPickFolder ? [{ label: 'Upload a whole folder', icon: 'folder', run: () => $('drive-folder-input').click() }] : []),
      { label: 'Take a photo or video', icon: 'camera', run: () => $('drive-camera-input').click() },
      { label: 'New folder', icon: 'newfolder', run: newFolder },
      { label: 'Back up a phone', icon: 'cloudup', run: () => { if (winMode()) inWindow('backup'); else location.href = '/backup'; } }, // was an app on Home until 27 Dec 2026
      ...(isPerson() ? [] : [{ label: 'Drop-box link: let someone send files here', icon: 'cloudup', run: () => makeShare(here, 'drop') }]),
    ]);
  });
  $('drive-file-input').addEventListener('change', (e) => { queueUploads([...e.target.files], drivePath); e.target.value = ''; });
  $('drive-folder-input').addEventListener('change', (e) => { const list = [...e.target.files].map((f) => ({ file: f, rel: f.webkitRelativePath || f.name })); e.target.value = ''; queueFolder(list, drivePath); });
  $('drive-camera-input').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const stamp = new Date().toLocaleString('sv-SE', { timeZone: tz }).replace(/:/g, '.');
    const ext = (f.name.match(/\.[^.]+$/) || ['.jpg'])[0];
    const dir = (driveReadOnly ? '' : drivePath) || (isPerson() ? myFolder() : 'Photos');
    queueUploads([new File([f], `Camera ${stamp}${ext}`, { type: f.type, lastModified: f.lastModified })], dir);
  });

  // Drag and drop on a computer: files from the computer itself (from another page of The Lair: js/mouse.js)
  const ourDrag = (e) => [...e.dataTransfer.types].some((t) => t.startsWith('application/x-lair'));
  const zone = $('view-vault');
  ['dragenter', 'dragover'].forEach(t => zone.addEventListener(t, (e) => { if (drivePath && !driveReadOnly && e.dataTransfer?.types.includes('Files') && !ourDrag(e)) { e.preventDefault(); zone.classList.add('dragging'); } }));
  ['dragleave', 'drop'].forEach(t => zone.addEventListener(t, (e) => { if (t === 'dragleave' && zone.contains(e.relatedTarget)) return; zone.classList.remove('dragging'); }));
  zone.addEventListener('drop', async (e) => {
    if (!drivePath || driveReadOnly || ourDrag(e)) return; e.preventDefault();
    const dir = drivePath;
    const entries = [...(e.dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean); // read now: the list is emptied when this handler returns
    if (!entries.some((en) => en.isDirectory)) return queueUploads([...e.dataTransfer.files], dir);
    const list = []; for (const en of entries) await readEntry(en, '', list);
    queueFolder(list, dir);
  });

  loadDrive();
  resumePendingUploads();
}

async function newFolder() {
  const name = await askText('New folder', '', 'Create', 'Folder name'); if (!name) return;
  try { await postJSON('/api/drive/mkdir', { path: drivePath, name }); loadDrive(); } catch (e) { showToast(e.message, 'error'); }
}

let driveAsk = 0; // only the newest folder asked for is shown, however late an earlier one answers
const driveKept = new Map(); // folders seen this visit: shown at once when opened again, while the PC is asked what changed
let drivePlaces = null; let drivePlacesAt = 0;
const driveSig = (l) => l.map((i) => `${i.name}|${i.modified}|${i.size ?? i.count ?? ''}|${i.look?.c || ''}${i.look?.i || ''}`).join('\n');
async function placesList(fresh) {
  if (!drivePlaces || fresh || Date.now() - drivePlacesAt > 5 * 60_000) { const d = await api('/api/drive/list?path='); drivePlaces = d.items; drivePlacesAt = Date.now(); renderUsage(d.usage); }
  return drivePlaces.map((i) => (i.path === vaultHome() ? { ...i, name: isPerson() ? 'My folder' : 'Files' } : { ...i, name: PLACE_NAMES[i.path] || i.name }));
}
const driveUp = () => (drivePlaces?.some((i) => i.path === drivePath) || !drivePath.includes('/') ? vaultHome() : drivePath.split('/').slice(0, -1).join('/'));
const driveStale = () => { if (driveAt && Date.now() - driveAt > 5 * 60_000 && !drivePicking) loadDrive(); };
let driveSoonT = 0; const driveSoon = () => { clearTimeout(driveSoonT); driveSoonT = setTimeout(() => { if (current === 'vault') loadDrive(); else driveAt = driveAt && 1; }, 600); }; // after an upload: once for a whole batch
function driveTake(rec) {
  driveItems = rec.items; driveCan = rec.can; driveReadOnly = driveCan === 'look'; driveShown = drivePath;
}
async function loadDrive(path = drivePath) {
  path ||= vaultHome();
  const list = $('drive-list'); const me = ++driveAsk; let slow = 0;
  if (path !== driveShown) { // another folder: its name is there with the tap, and its things from last time if it was open before
    if (drivePicking) drivePick(false);
    driveQuery = ''; $('drive-search').value = ''; driveWords = null; wordsSeq++; clearTimeout(wordsTimer);
    drivePath = path; driveDrawn = 0;
    const kept = driveKept.get(path);
    if (kept) { driveTake(kept); renderDrive(); if (current === 'vault') window.scrollTo(0, 0); }
    else {
      driveShown = null; driveItems = []; driveReadOnly = isPerson(); driveHead(); $('drive-count').textContent = ''; $('drive-words')?.remove(); list.classList.add('going');
      slow = setTimeout(() => { if (me !== driveAsk) return; list.className = `drive ${driveLayout === 'grid' ? 'grid' : 'list'}`; list.innerHTML = shape(driveLayout === 'grid' ? 'grid' : 'rows'); }, list.children.length ? 260 : 0);
    }
  }
  try {
    const data = await api(`/api/drive/list?v=2&path=${encodeURIComponent(path)}`);
    if (me !== driveAsk) return;
    const first = driveShown !== path; const was = first ? '' : driveSig(driveItems) + driveCan;
    drivePath = path; store.set('lair.drivePath', path === vaultHome() ? '' : path); driveAt = Date.now();
    const rec = { items: driveUnpack(data), can: !isPerson() ? 'edit' : data.can || (data.readOnly === false ? 'edit' : 'look') };
    driveKept.delete(path); driveKept.set(path, rec); if (driveKept.size > 40) driveKept.delete(driveKept.keys().next().value);
    driveTake(rec); renderUsage(data.usage);
    if (first || !list.querySelector('.item') || was !== driveSig(rec.items) + rec.can) renderDrive(); // nothing new: nothing moves
    if (path === vaultHome()) placesList().then(() => { if (me === driveAsk) drivePaintPlaces(); }, () => {});
    else if (!drivePlaces && isPerson()) placesList().then(() => {}, () => {});
  } catch (e) {
    if (me !== driveAsk) return;
    if ((e.status === 404 || e.status === 403) && path !== vaultHome()) { driveKept.delete(path); showToast('That folder is not there any more.'); return loadDrive(vaultHome()); }
    if (!e.offline && driveShown === path && driveItems.length) { showToast(e.message, 'error'); return; } // the list stays
    driveItems = []; driveShown = null; driveKept.clear(); if (drivePicking) drivePick(false);
    list.className = 'drive list'; $('drive-words')?.remove(); $('drive-count').textContent = ''; $('drive-select').hidden = true;
    $('drive-add').disabled = !!e.offline;
    if (e.offline) { $('drive-usage-text').textContent = 'PC asleep'; $('drive-places').hidden = true; }
    list.innerHTML = e.offline
      ? `<div class="offline"><span class="tile-icon violet">${icon('moon')}</span><strong>Your PC is asleep</strong><p>Your files live on it, so they come back when it's on. Settings still work.</p><button class="btn" id="btn-retry-vault">Try again</button></div>`
      : `<div class="offline"><p>${esc(e.message)}</p><button class="btn" id="btn-retry-vault">Try again</button></div>`;
    $('btn-retry-vault').addEventListener('click', () => loadDrive(path));
  } finally { clearTimeout(slow); if (me === driveAsk) list.classList.remove('going'); }
}

const driveOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
let driveSorted = { of: null, by: '', list: [] }; // sorted once per list, not on every letter typed
function sortedItems() {
  if (driveSorted.of !== driveItems || driveSorted.by !== driveSort) {
    const cmp = { name: (a, b) => driveOrder.compare(a.name, b.name), new: (a, b) => b.modified - a.modified, size: (a, b) => (b.size || 0) - (a.size || 0) || driveOrder.compare(a.name, b.name) }[driveSort] || (() => 0);
    driveSorted = { of: driveItems, by: driveSort, list: [...driveItems].sort((a, b) => (a.type === b.type ? cmp(a, b) : a.type === 'folder' ? -1 : 1)) };
  }
  return driveQuery ? driveSorted.list.filter((i) => i.name.toLowerCase().includes(driveQuery)) : driveSorted.list;
}

// The top of the page: name, the way back (each folder in it can be tapped), and on the front page the storage and the places
function driveHead() {
  const trail = driveTrail(drivePath); const front = !trail.length;
  $('view-vault').classList.toggle('front', front);
  $('drive-title').textContent = front ? 'Vault' : trail[trail.length - 1].name;
  $('drive-crumbs').hidden = front;
  $('drive-crumbs').innerHTML = front ? '' : [{ name: 'Vault', path: vaultHome() }, ...trail.slice(0, -1)].map((c) => `<button type="button" data-p="${esc(c.path)}">${esc(c.name)}</button>`).join('<i aria-hidden="true">›</i>') + (isPerson() && driveCan !== 'edit' ? `<span class="lookonly">${icon('eye')}${CAN_WORD[driveCan]}</span>` : '');
  $('drive-back').classList.toggle('to-home', front); $('drive-back').setAttribute('aria-label', front ? 'Back to Home' : 'Back'); $('drive-usage').hidden = !front;
  $('drive-add').disabled = false; $('drive-add').hidden = driveReadOnly;
  $('drive-search').placeholder = front ? 'Search all your files' : 'Search this folder';
  drivePaintPlaces();
}
function drivePaintPlaces() {
  const box = $('drive-places'); const front = drivePath === vaultHome();
  if (!front || !drivePlaces || driveQuery) { box.hidden = true; return; }
  const tile = (attr, ic, name, sub) => `<button type="button" class="dp-b" ${attr}><span class="dp-ic">${icon(ic)}</span><span class="dp-t"><b>${esc(name)}</b><span>${esc(sub)}</span></span></button>`;
  const html = drivePlaces.filter((i) => i.path !== vaultHome()).map((i) => tile(`data-p="${esc(i.path)}"`, PLACE_ICONS[i.path] || 'folder', PLACE_NAMES[i.path] || i.name, i.shared ? `Shared with you · ${CAN_WORD[i.can].toLowerCase()}` : i.used != null ? fmtBytes(i.used) : 'Look only')).join('')
    + (isPerson() ? '' : tile('data-do="links"', 'link', 'Shared links', 'Links you sent') + tile('data-do="bin"', 'undo', 'Recently deleted', 'Kept 30 days'));
  box.hidden = !html; if (box._html !== html) { box._html = html; box.innerHTML = html; }
}

let driveDrawn = 0; let driveEnd = null; // how many rows are on the page; the rest follow as the end comes near
const extOf = (n) => { const m = /\.([a-z0-9]{1,4})$/i.exec(n); return m ? m[1].toUpperCase() : ''; };
function driveRow(item) {
  const el = document.createElement('div'); el.className = 'item'; el._it = item;
  const folder = item.type === 'folder'; const ext = folder || item.thumb ? '' : extOf(item.name);
  const thumb = item.thumb
    ? `<span class="thumb${item.kind === 'video' ? ' k-video' : ''}">${item.kind === 'video' ? icon('film') : ''}<img src="${esc(picUrl(item.thumb))}" alt="" loading="lazy" decoding="async"></span>`
    : folder ? folderArt(item) : `<span class="thumb k-${esc(item.kind || 'other')}${ext ? ' has-ext' : ''}">${icon(KIND_ICON[item.kind] || 'box')}${ext ? `<b class="ext">${esc(ext)}</b>` : ''}</span>`;
  const meta = folder ? (item.used != null ? fmtBytes(item.used) : item.count != null ? (item.count === 0 ? 'Empty' : `${item.count.toLocaleString()} item${item.count === 1 ? '' : 's'}`) : 'Folder') : [fmtBytes(item.size), item.modified ? whenLabel(item.modified) : ''].filter(Boolean).join(' · ');
  el.innerHTML = `<button class="item-main" title="${esc(item.name)}">${thumb}<span class="item-text"><span class="item-name">${esc(item.name)}</span><span class="item-meta">${esc(meta)}</span></span></button><button class="item-more" aria-label="More for ${esc(item.name)}">${icon('more')}</button><span class="item-tick" aria-hidden="true">${icon('check')}</span>`;
  el.querySelector('.item-main').addEventListener('click', (e) => { if (drivePicking) driveToggle(item, el, e.shiftKey); else openItem(item); });
  el.querySelector('.item-more').addEventListener('click', () => showActions(item));
  el.querySelector('img')?.addEventListener('error', (e) => { e.target.parentElement.className = `thumb k-${item.kind || 'image'}`; e.target.replaceWith(Object.assign(document.createElement('span'), { innerHTML: icon('image') }).firstChild); });
  if (TOUCHY) holdFor(el.querySelector('.item-main'), () => { if (drivePicking) driveToggle(item, el); else showActions(item); });
  if (drivePicking) driveMark(el);
  return el;
}
function driveFill(items, upTo) {
  const list = $('drive-list'); const frag = document.createDocumentFragment();
  for (const it of items.slice(driveDrawn, upTo)) frag.appendChild(driveRow(it));
  driveDrawn = Math.min(items.length, upTo); list.appendChild(frag);
}
function renderDrive() {
  driveHead();
  const grid = driveLayout === 'grid'; const list = $('drive-list'); const items = sortedItems(); const inside = wordsBlock(list);
  $('drive-view-toggle').innerHTML = icon(grid ? 'list' : 'grid');
  $('drive-view-toggle').setAttribute('aria-label', grid ? 'Show as list' : 'Show as grid');
  const front = drivePath === vaultHome(); const n = items.length;
  $('drive-count').textContent = driveQuery ? `${n.toLocaleString()} found here` : front ? (isPerson() ? 'My folder' : 'My files') : `${n.toLocaleString()} item${n === 1 ? '' : 's'}`;
  $('drive-select').hidden = driveCan !== 'edit' || !driveItems.length;
  driveEnd?.disconnect(); driveEnd = null;
  const keep = Math.max(60, driveQuery ? 0 : driveDrawn); driveDrawn = 0; // a repaint keeps as much on the page as there was
  list.className = `drive ${grid ? 'grid' : 'list'}${drivePicking ? ' picking' : ''}`; list.innerHTML = '';
  if (!n) { list.innerHTML = inside ? '' : `<div class="empty">${driveQuery ? 'Nothing matches that search.' : driveReadOnly ? 'This folder is empty.' : `<strong>${front ? 'Your files go here' : 'This folder is empty'}</strong><span>${matchMedia('(pointer: fine)').matches ? 'Drop files on this page, or press the button.' : 'Send anything from this phone.'}</span><button type="button" class="btn" id="drive-empty-add">${icon('upload')}Upload files</button>`}</div>`; list.querySelector('#drive-empty-add')?.addEventListener('click', () => $('drive-file-input').click()); return; }
  driveFill(items, keep);
  arriveIn(list, `drive|${drivePath}|${driveLayout}`, '.item', 18);
  if (driveDrawn < n) {
    const end = document.createElement('div'); end.className = 'drive-end'; list.appendChild(end);
    driveEnd = new IntersectionObserver((es) => { if (!es.some((x) => x.isIntersecting) || !end.isConnected) return; end.remove(); driveFill(items, driveDrawn + 120); if (driveDrawn < items.length) { list.appendChild(end); driveEnd.unobserve(end); driveEnd.observe(end); } }, { rootMargin: '1400px 0px' });
    driveEnd.observe(end);
  }
}

// ---- several at once: Select, then Move or Delete ----
let drivePicking = false; const drivePicked = new Set(); let driveLastPick = '';
const drivePickItems = () => driveItems.filter((i) => drivePicked.has(i.path));
function driveMark(el) { const on = drivePicked.has(el._it.path); el.classList.toggle('picked', on); el.querySelector('.item-main').setAttribute('aria-pressed', String(on)); }
function drivePaintPick() {
  document.querySelectorAll('#drive-list .item').forEach(driveMark); const n = drivePicked.size;
  $('dsel-count').textContent = n ? `${n.toLocaleString()} selected` : 'Tap what you want'; $('dsel-move').disabled = $('dsel-del').disabled = !n;
}
function drivePick(on, item) {
  drivePicking = on; drivePicked.clear(); driveLastPick = ''; if (item) { drivePicked.add(item.path); driveLastPick = item.path; }
  $('drive-list').classList.toggle('picking', on); $('drive-bar').hidden = !on; document.body.classList.toggle('selecting-photos', on); $('drive-select').textContent = on ? 'Done' : 'Select';
  if (on) drivePaintPick(); else document.querySelectorAll('#drive-list .item').forEach((el) => { el.classList.remove('picked'); el.querySelector('.item-main')?.removeAttribute('aria-pressed'); });
}
function driveToggle(item, el, range) {
  if (range && driveLastPick) { const l = sortedItems(); const a = l.findIndex((i) => i.path === driveLastPick); const b = l.indexOf(item); if (a >= 0 && b >= 0) l.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((i) => drivePicked.add(i.path)); }
  else if (drivePicked.has(item.path)) drivePicked.delete(item.path); else drivePicked.add(item.path);
  driveLastPick = item.path; haptic('pick'); drivePaintPick();
}
// Moving, Recently deleted, deleting several (js/vaultmore.js)
function vaultMore(run) {
  import('./vaultmore.js?v=1').then((m) => {
    m.init({ $, esc, icon, api, postJSON, openSheet, closeSheet, askText, showConfirm, showToast, fmtBytes, folderArt, unpack: driveUnpack, places: placesList, home: vaultHome, isPerson,
      title: (p) => { const t = driveTrail(p); return t.length || !p ? t : [{ name: isPerson() ? 'My folder' : 'Files', path: p }]; },
      changed: () => { driveKept.clear(); drivePlacesAt = 0; if (drivePicking) drivePick(false); loadDrive(); } });
    run(m);
  }).catch(() => showToast('Could not open that. Check your connection.', 'error'));
}

// A folder can have its own colour and a small picture (26 Dec 2026, js/folderlook.js chooses them, the PC keeps them)
const FOLDER_COLOURS = ['red', 'orange', 'green', 'teal', 'blue', 'violet', 'pink', 'grey'];
const FOLDER_ICONS = ['heart', 'star', 'camera', 'image', 'film', 'play', 'music', 'mic', 'book', 'doc', 'cap', 'bulb', 'cal', 'car', 'home', 'globe', 'phone', 'pc', 'pad', 'gift', 'mood', 'chat', 'moon', 'lock', 'save', 'edit'];
function folderArt(item) {
  const c = FOLDER_COLOURS.includes(item.look?.c) ? ` fl-${item.look.c}` : ''; const i = FOLDER_ICONS.includes(item.look?.i) ? item.look.i : '';
  return `<span class="thumb folder${c}${i ? ' fl-has' : ''}">${icon('folder')}${i ? icon(i, 'fl-ic') : ''}</span>`;
}
function lookOf(item) {
  import('./folderlook.js?v=1').then((m) => m.choose(item, { openSheet, closeSheet, esc, icon, art: folderArt, postJSON, showToast, after: () => { driveKept.delete(drivePath); loadDrive(); }, COLOURS: FOLDER_COLOURS, ICONS: FOLDER_ICONS })).catch(() => showToast('Could not open that. Check your connection.', 'error'));
}

function openItem(item) {
  if (item.type === 'folder') { peekShut(); return loadDrive(item.path); }
  if (sideMod?.active() && current === 'vault' && !FRAMED) return peekFile(item);
  openFile(item);
}
function openFile(item) {
  // films in Movies keep the full player (subtitles, carry on watching); other videos play in the viewer like photos
  if (item.kind === 'video' && item.path.startsWith('Movies/')) return playVideo(item);
  if (item.preview || item.kind === 'video') return openLightbox(item);
  if (item.kind === 'audio') return window.open(TUNNEL_URL + item.url, '_blank', 'noopener');
  if (item.kind === 'pdf' || item.kind === 'text' || item.kind === 'image') return window.open(TUNNEL_URL + item.url, '_blank', 'noopener');
  downloadItem(item);
}
// The Vault's third column on an iPad (js/side.js): the file that was tapped stands beside the list; a tap on it opens it in full
let fpEl = null;
function peekShut() { if (!fpEl) return; fpEl.querySelector('video, audio')?.pause(); fpEl.remove(); fpEl = null; document.body.classList.remove('fp-on'); document.querySelector('#drive-list .item.peeked')?.classList.remove('peeked'); }
async function peekFile(item) {
  if (fpEl?._path === item.path) return openFile(item); // a second tap opens it
  peekShut(); const el = fpEl = document.createElement('aside'); el.className = 'fp card'; el._path = item.path; el.setAttribute('aria-label', 'The file you tapped');
  const film = item.kind === 'video' && item.path.startsWith('Movies/'); const src = esc(TUNNEL_URL + (item.url || '')); const pic = item.preview || item.thumb;
  const show = item.kind === 'video' && !film ? `<video controls playsinline preload="metadata" src="${src}"${pic ? ` poster="${esc(TUNNEL_URL + pic)}"` : ''}></video>`
    : item.kind === 'audio' ? `<div class="fp-none">${icon('music')}</div><audio controls preload="none" src="${src}"></audio>`
    : pic ? `<button type="button" class="fp-pic" aria-label="Open in full"><img src="${esc(TUNNEL_URL + pic)}" alt=""></button>`
    : `<button type="button" class="fp-pic fp-none" aria-label="Open">${icon(item.kind === 'video' ? 'film' : 'doc')}</button>`;
  el.innerHTML = `<div class="fp-h"><b>${esc(item.name)}</b><button type="button" class="round" data-fp="shut" aria-label="Close this column">${icon('x')}</button></div><div class="fp-v">${show}</div>
    <p class="fp-s">${[fmtBytes(item.size), new Date(item.modified).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })].join(' · ')}</p>
    <div class="fp-b"><button type="button" class="btn btn-primary" data-fp="open">${film ? 'Play' : 'Open'}</button><button type="button" class="btn" data-fp="down">Download</button><button type="button" class="btn" data-fp="more">More</button></div>`;
  document.body.appendChild(el); document.body.classList.add('fp-on');
  [...document.querySelectorAll('#drive-list .item')].find((x) => x._it?.path === item.path)?.classList.add('peeked');
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-fp], .fp-pic'); if (!b) return; const w = b.dataset.fp || 'open'; if (w === 'shut') peekShut(); else if (w === 'open') { el.querySelector('video, audio')?.pause(); openFile(item); } else if (w === 'down') downloadItem(item); else showActions(item); });
  if (item.kind === 'text' && item.size < 400e3) { try { const r = await fetch(TUNNEL_URL + item.url); const t = r.ok ? await r.text() : ''; if (t && fpEl === el) { const p = document.createElement('pre'); p.className = 'fp-t'; p.textContent = t.slice(0, 20000); el.querySelector('.fp-v').replaceChildren(p); } } catch { /* the button opens it */ } }
}
function downloadItem(item) {
  const a = document.createElement('a'); a.href = TUNNEL_URL + item.download; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
const inPhotosRoot = (item) => item.path.startsWith('Photos/') && item.kind === 'image';

function showActions(item) {
  const acts = [{ label: 'Open', icon: item.type === 'folder' ? 'folder' : 'image', run: () => openItem(item) }];
  if (item.type === 'file') acts.push({ label: 'Download original', icon: 'upload', run: () => downloadItem(item) });
  if (!isPerson()) {
    acts.push({ label: item.type === 'folder' ? 'Share link (download)' : 'Share link', icon: 'link', run: () => makeShare(item, item.type === 'folder' ? 'folder' : 'file') });
    if (item.type === 'folder') acts.push({ label: 'Drop-box link (others send files here)', icon: 'cloudup', run: () => makeShare(item, 'drop') });
  }
  if (driveCan === 'edit') {
    acts.push({ label: 'Move to…', icon: 'folder', run: () => vaultMore((m) => m.move([item])) });
    if (!drivePicking) acts.push({ label: 'Select', icon: 'check', run: () => drivePick(true, item) });
    acts.push({ label: 'Rename', icon: 'doc', run: () => renameItem(item) });
    if (item.type === 'folder' && !isPerson()) acts.push({ label: 'Colour and picture', icon: 'mood', run: () => lookOf(item) });
    acts.push({ label: 'Delete', icon: 'x', danger: true, run: () => deleteItem(item) });
  }
  actionSheet(item.name, acts);
}
async function renameItem(item) {
  const name = await askText('Rename', item.name, 'Rename'); if (!name || name === item.name) return;
  try { await postJSON('/api/drive/rename', { path: item.path, name }); showToast('Renamed', 'success'); loadDrive(); }
  catch (e) { showToast(e.message, 'error'); }
}
async function deleteItem(item, after = () => loadDrive()) {
  const what = item.type === 'folder' ? 'this folder and everything in it' : 'this file';
  if (!(await showConfirm(`Delete ${item.name}?`, `This moves ${what} to Recently deleted. ${isPerson() ? 'It is gone for good after 30 days.' : 'You can put it back from the Vault for 30 days.'}`, 'Delete'))) return false;
  try { await postJSON('/api/drive/delete', { path: item.path }); showToast('Deleted', 'success'); driveKept.clear(); after(); return true; }
  catch (e) { showToast(e.message, 'error'); return false; }
}

// ---- share links and drop-box links (owner only; the PC keeps them, ibadhasan.com/share opens them) ----
const shareUrl = (id) => `${location.origin}/share#${id}`;
const SHARE_WHAT = {
  file: 'Anyone with the link can download this file.',
  folder: 'Anyone with the link can see what is in this folder and download it.',
  drop: "Anyone with the link can send files into this folder. They can't see what is in it. Files count toward your Lair storage.",
  pics: 'Anyone with the link can look through these photos and videos as a gallery and download them.', // 20 Dec 2026
};
const runsOut = (s) => (s.expires ? `until ${new Date(s.expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'with no end date');
function makeShare(item, kind) {
  const body = openSheet(kind === 'drop' ? `Drop box: ${item.name}` : `Share ${item.name}`, `<p class="sheet-note">${SHARE_WHAT[kind]}</p>
    ${kind === 'pics' ? '<label class="field"><span>Name shown on the page (optional)</span><input type="text" id="sh-name" maxlength="80" autocomplete="off" placeholder="Photos"></label>' : ''}
    <label class="field"><span>Link works for</span><select id="sh-days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="0">Until I remove it</option></select></label>
    <label class="field"><span>Password (optional)</span><input type="text" id="sh-pass" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="No password"></label>
    <button class="btn btn-primary btn-block" id="sh-make">${icon('link')}Make the link</button>`);
  body.querySelector('#sh-make').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    const password = body.querySelector('#sh-pass').value.trim();
    try {
      const { share } = await postJSON('/api/shares', { kind, path: item.path, paths: item.paths, name: kind === 'pics' ? (body.querySelector('#sh-name')?.value || '').trim() : undefined, days: Number(body.querySelector('#sh-days').value), password });
      showShare(share, password);
    } catch (err) { b.disabled = false; showToast(err.message, 'error'); }
  });
}
function showShare(s, password) {
  const url = shareUrl(s.id);
  const body = openSheet(s.kind === 'drop' ? 'Drop-box link ready' : 'Link ready', `<p class="sheet-note">${SHARE_WHAT[s.kind]} It works ${runsOut(s)}${password ? ', with the password' : ''}, and only while your PC is on.</p>
    <label class="field"><span>Link</span><input type="text" id="sh-url" readonly value="${esc(url)}"></label>
    ${password ? `<p class="sheet-note">Send the password separately: <b>${esc(password)}</b></p>` : ''}
    <div class="sh-btns">${navigator.share ? `<button class="btn btn-primary" id="sh-send">${icon('upload')}Send</button>` : ''}<button class="btn${navigator.share ? '' : ' btn-primary'}" id="sh-copy">${icon('link')}Copy link</button></div>`);
  body.querySelector('#sh-url').addEventListener('focus', (e) => e.target.select());
  body.querySelector('#sh-copy').addEventListener('click', () => copyText(url));
  body.querySelector('#sh-send')?.addEventListener('click', () => navigator.share({ title: s.name, url }).catch(() => {}));
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); showToast('Link copied', 'success'); }
  catch { const i = $('sh-url'); if (i) { i.focus(); i.select(); } showToast('Select the link and copy it', 'error'); }
}
async function sharesSheet() {
  const body = openSheet('Shared links', '<p class="sheet-note">Loading…</p>');
  let list;
  try { list = (await api('/api/shares')).shares; } catch (e) { body.innerHTML = `<p class="sheet-note">${esc(e.message)}</p>`; return; }
  if (!list.length) { body.innerHTML = '<p class="sheet-note">No links yet. In the Vault, tap ⋯ next to a file or folder and choose Share link or Drop-box link.</p>'; return; }
  body.innerHTML = `<p class="sheet-note">Removing a link stops it at once. The files stay on your PC.</p><div class="sheet-group">${list.map((s, i) => `<div class="sh-row">
      <span class="sh-ic">${icon(s.kind === 'drop' ? 'cloudup' : 'link')}</span>
      <span class="sh-text"><b>${esc(s.name)}</b><span class="soft">${s.kind === 'drop' ? `Drop box · ${s.uploads} received` : `${s.kind === 'pics' ? `${s.count || ''} photos` : s.kind === 'folder' ? 'Folder' : 'File'} · ${s.downloads} download${s.downloads === 1 ? '' : 's'}`} · ${runsOut(s)}${s.hasPassword ? ' · password' : ''}</span></span>
      <button class="btn" data-copy="${i}" aria-label="Copy link for ${esc(s.name)}">${icon('link')}</button>
      <button class="btn danger-text" data-del="${i}" aria-label="Remove link for ${esc(s.name)}">${icon('x')}</button>
    </div>`).join('')}</div>`;
  body.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(shareUrl(list[b.dataset.copy].id))));
  body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const s = list[b.dataset.del];
    if (!(await showConfirm(`Remove the link for ${s.name}?`, 'It stops working at once. The files stay on your PC.', 'Remove'))) return sharesSheet();
    try { await api(`/api/shares/${encodeURIComponent(s.id)}`, { method: 'DELETE' }); showToast('Link removed', 'success'); } catch (e) { showToast(e.message, 'error'); }
    sharesSheet();
  }));
}

// ---- photo viewer: shows a phone-sized preview; the original only on request ----
let lbList = []; let lbIndex = 0; let lbSource = 'vault';
function bindLightbox() {
  $('lb-close').addEventListener('click', closeLightbox);
  $('lb-prev').addEventListener('click', () => lbSlide(-1));
  $('lb-next').addEventListener('click', () => lbSlide(1));
  document.addEventListener('keydown', (e) => {
    if (!$('photo-lightbox').classList.contains('active')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.target.closest?.('video')) return; // arrows on a playing video seek it
    if (e.key === 'ArrowLeft') lbSlide(-1); if (e.key === 'ArrowRight') lbSlide(1);
  });
  // Swipe (13 Dec 2026): the photo follows the finger, the one before and after
  // wait beside it (already loaded) and slide in; a short flick is enough; pulling down drags it away to close.
  // Only transforms on three pictures, so it is light. A zoomed-in page is left alone so it can be moved about.
  const stage = document.querySelector('.lb-stage');
  lbGhost = [0, 1].map(() => { const g = document.createElement('img'); g.className = 'lb-ghost'; g.alt = ''; g.hidden = true; g.draggable = false; stage.appendChild(g); return g; });
  let x0 = 0; let y0 = 0; let t0 = 0; let dx = 0; let dy = 0; let mode = ''; let lbOnBar = false;
  // zoom by touch (16 Dec 2026): two fingers pinch, one finger moves a zoomed photo, a double tap zooms in or out
  let p0 = null; let tap = { t: 0, x: 0, y: 0 }; let touchedAt = 0;
  const two = (e) => { const [a, b] = e.touches; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), m: lbAt((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2) }; };
  const pinchFrom = (e) => { const s = two(e); p0 = { d: s.d, z: lbZ, px: (s.m[0] - lbX) / lbZ, py: (s.m[1] - lbY) / lbZ }; mode = 'pinch'; };
  const panFrom = (t) => { x0 = t.clientX; y0 = t.clientY; p0 = { x: lbX, y: lbY }; mode = 'pan'; };
  stage.addEventListener('touchstart', (e) => {
    touchedAt = Date.now();
    const t = e.changedTouches[0];
    if (e.target.closest('.lb-nav')) { lbOnBar = true; return; }
    const v = e.target.closest('video'); lbOnBar = !!v && t.clientY > v.getBoundingClientRect().bottom - 80; // a video's own controls: no swipe
    if (lbOnBar) return;
    const photo = lbImgOn() && !lbBusy;
    if (photo && e.touches.length === 2) { if (mode === 'h' || mode === 'v') lbPlace(0, 0, true); pinchFrom(e); return; }
    if (photo && e.touches.length === 1 && lbZ > 1.001) { panFrom(t); t0 = e.timeStamp; dx = dy = 0; return; }
    mode = e.touches.length > 1 || lbBusy || (window.visualViewport && window.visualViewport.scale > 1.02) ? 'x' : '';
    x0 = t.clientX; y0 = t.clientY; t0 = e.timeStamp; dx = dy = 0;
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (lbOnBar) return;
    if (mode === 'pinch') {
      if (e.touches.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const s = two(e); const z = Math.max(0.85, Math.min(LB_MAX * 1.15, p0.z * s.d / p0.d)); // a little give past the ends
      lbZ = z; lbX = s.m[0] - p0.px * z; lbY = s.m[1] - p0.py * z; lbZoomPaint(false, true); return;
    }
    if (mode === 'pan') {
      if (e.cancelable) e.preventDefault();
      const t = e.changedTouches[0]; dx = t.clientX - x0; dy = t.clientY - y0;
      lbX = p0.x + dx; lbY = p0.y + dy; lbZoomPaint(false); return;
    }
    if (mode === 'x') return;
    if (e.touches.length > 1) { mode = 'x'; lbPlace(0, 0, true); return; }
    const t = e.changedTouches[0]; dx = t.clientX - x0; dy = t.clientY - y0;
    if (!mode) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; mode = Math.abs(dx) > Math.abs(dy) ? 'h' : dy > 0 ? 'v' : 'x'; if (mode === 'x') return; }
    if (e.cancelable) e.preventDefault();
    if (mode === 'h') lbPlace(lbList.length > 1 ? dx : dx * 0.3, 0, false); else lbPlace(0, Math.max(0, dy), false);
  }, { passive: false });
  const end = (e) => {
    if (lbOnBar) return;
    if (mode === 'pinch') {
      if (e.touches.length === 1) { panFrom(e.touches[0]); dx = dy = 0; } else mode = '';
      lbZoomTo(lbZ < 1.08 ? 1 : lbZ, undefined, undefined, true); return; // settle back inside the ends
    }
    // a double tap: zoom in where it was tapped, or back out
    const t = e.changedTouches[0];
    if (e.type === 'touchend' && !e.touches.length && lbImgOn() && Math.abs(dx) < 10 && Math.abs(dy) < 10 && e.timeStamp - t0 < 300) {
      if (Date.now() - tap.t < 320 && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 40) {
        tap.t = 0; mode = '';
        if (lbZ > 1.001) lbZoomTo(1, undefined, undefined, true); else { const [sx, sy] = lbAt(t.clientX, t.clientY); lbZoomTo(2.5, sx, sy, true); }
        return;
      }
      tap = { t: Date.now(), x: t.clientX, y: t.clientY };
    }
    if (mode === 'pan') { mode = ''; return; }
    if (mode !== 'h' && mode !== 'v') return;
    const quick = e.timeStamp - t0 < 280; const was = mode; mode = '';
    if (e.type === 'touchcancel') return lbPlace(0, 0, true);
    if (was === 'v') return dy > 110 || (quick && dy > 45) ? closeLightbox() : lbPlace(0, 0, true);
    if (lbList.length > 1 && (Math.abs(dx) > stage.clientWidth * 0.22 || (quick && Math.abs(dx) > 28))) lbSlide(dx < 0 ? 1 : -1); else lbPlace(0, 0, true);
  };
  stage.addEventListener('touchend', end, { passive: true }); stage.addEventListener('touchcancel', end, { passive: true });
  // zoom with a mouse: double click, the wheel (or a trackpad pinch), drag to move a zoomed photo
  const img = $('lightbox-img'); img.draggable = false;
  stage.addEventListener('dblclick', (e) => {
    if (!lbImgOn() || Date.now() - touchedAt < 800 || e.target.closest('.lb-nav')) return;
    if (lbZ > 1.001) lbZoomTo(1, undefined, undefined, true); else { const [sx, sy] = lbAt(e.clientX, e.clientY); lbZoomTo(2.5, sx, sy, true); }
  });
  stage.addEventListener('wheel', (e) => {
    if (!lbImgOn() || e.target.closest('.lb-nav')) return;
    e.preventDefault();
    const d = Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 40 : e.deltaY));
    const [sx, sy] = lbAt(e.clientX, e.clientY); lbZoomTo(lbZ * Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0022)), sx, sy, false);
  }, { passive: false });
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || lbZ <= 1.001 || !lbImgOn() || e.target.closest('.lb-nav')) return;
    e.preventDefault(); drag = { x: e.clientX, y: e.clientY, ox: lbX, oy: lbY }; stage.setPointerCapture(e.pointerId); stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', (e) => { if (!drag) return; lbX = drag.ox + e.clientX - drag.x; lbY = drag.oy + e.clientY - drag.y; lbZoomPaint(false); });
  const drop = () => { drag = null; stage.classList.remove('dragging'); };
  stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
  // the bar under the photo: − slider +
  const r = $('lb-zr'); let want = null;
  r.addEventListener('input', () => {
    const first = want === null; want = Number(r.value);
    if (first) requestAnimationFrame(() => { const v = want; want = null; lbZoomTo(LB_MAX ** (v / 100), 0, 0, false); });
  });
  $('lb-zin').addEventListener('click', () => lbZoomTo(lbZ * 1.6, 0, 0, true));
  $('lb-zout').addEventListener('click', () => lbZoomTo(lbZ / 1.6 < 1.15 ? 1 : lbZ / 1.6, 0, 0, true));
  document.addEventListener('keydown', (e) => {
    if (!$('photo-lightbox').classList.contains('active') || !lbImgOn() || e.target.closest?.('input, textarea')) return;
    if (e.key === '+' || e.key === '=') lbZoomTo(lbZ * 1.6, 0, 0, true);
    else if (e.key === '-' || e.key === '_') lbZoomTo(lbZ / 1.6 < 1.15 ? 1 : lbZ / 1.6, 0, 0, true);
    else if (e.key === '0') lbZoomTo(1, 0, 0, true);
  });
  window.addEventListener('resize', () => { if (lbZ > 1.001) lbZoomPaint(false); });
}
// Zoom in an open photo (16 Dec 2026), up to 6×: a pinch, a
// double tap or double click, the mouse wheel, + / − / 0, or the bar under the photo (− slider +). Zoomed in, one finger
// or the mouse moves the photo about, and swipes do nothing until it is back at 100%; another photo starts at 100%.
// The viewer shows a 1600px preview, so past 1.6× the original file is fetched behind it (JPEG, PNG, WebP, GIF, AVIF;
// HEIC only on Safari, which can show it; up to 30 MB) and swapped in once it is ready, so it stays sharp.
const LB_MAX = 6; let lbZ = 1; let lbX = 0; let lbY = 0; let lbHD = '';
const lbImgOn = () => !$('lightbox-img').hidden;
const lbAt = (cx, cy) => { const b = document.querySelector('.lb-stage').getBoundingClientRect(); return [cx - b.left - b.width / 2, cy - b.top - b.height / 2]; };
function lbZoomPaint(glide, loose = false) {
  const img = $('lightbox-img'); const st = document.querySelector('.lb-stage');
  // the photo's edges never come further in than the screen's edges (a pinch may stretch past for a moment)
  if (!loose) {
    const mx = Math.max(0, (img.offsetWidth * lbZ - st.clientWidth) / 2); const my = Math.max(0, (img.offsetHeight * lbZ - st.clientHeight) / 2);
    lbX = Math.max(-mx, Math.min(mx, lbX)); lbY = Math.max(-my, Math.min(my, lbY));
  }
  const on = Math.abs(lbZ - 1) > 0.001;
  img.style.transition = glide ? 'transform .24s cubic-bezier(.2, .8, .2, 1)' : 'none';
  img.style.transform = on ? `translate3d(${lbX.toFixed(1)}px, ${lbY.toFixed(1)}px, 0) scale(${lbZ.toFixed(4)})` : '';
  $('photo-lightbox').classList.toggle('zoomed', lbZ > 1.001);
  const v = Math.round(Math.max(0, Math.log(Math.max(1, lbZ)) / Math.log(LB_MAX)) * 100); const r = $('lb-zr');
  if (document.activeElement !== r || glide) r.value = String(v);
  r.style.setProperty('--p', `calc(9px + (100% - 18px) * ${Number(r.value) / 100})`);
  $('lb-zpct').textContent = `${Math.round(Math.max(1, lbZ) * 100)}%`;
  $('lb-zout').disabled = lbZ <= 1.001; $('lb-zin').disabled = lbZ >= LB_MAX - 0.01;
  if (lbZ > 1.6) lbSharp();
}
// zoom to z, keeping the point (sx, sy) (from the middle of the photo area) where it is on the screen
function lbZoomTo(z, sx = 0, sy = 0, glide = false) {
  z = Math.max(1, Math.min(LB_MAX, z));
  lbX = sx - (sx - lbX) * z / lbZ; lbY = sy - (sy - lbY) * z / lbZ; lbZ = z;
  if (z <= 1.001) { lbZ = 1; lbX = lbY = 0; }
  lbZoomPaint(glide);
}
function lbZoomReset() { lbZ = 1; lbX = lbY = 0; lbZoomPaint(false); }
function lbSharp() {
  const item = lbList[lbIndex]; if (!item || item.kind === 'video' || !item.url || lbHD === item.path) return;
  lbHD = item.path;
  const ext = String(item.name || '').split('.').pop().toLowerCase();
  const safari = /AppleWebKit/.test(navigator.userAgent) && !/chrome|chromium|edg|android/i.test(navigator.userAgent); // every browser on an iPhone, and The Lair on its Home Screen, which does not call itself Safari
  if (!(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(ext) || (safari && ['heic', 'heif'].includes(ext)))) return;
  if (Number(item.size) > 30 * 2 ** 20) return;
  const pic = new Image(); pic.decoding = 'async'; let done = false;
  const swap = () => { if (done) return; done = true; if (lbList[lbIndex] === item && lbImgOn()) $('lightbox-img').src = pic.src; };
  pic.onload = () => { if (pic.decode) pic.decode().then(swap, swap); setTimeout(swap, 1500); }; // decoded first, so it swaps without a flicker
  pic.src = TUNNEL_URL + item.url;
}
let lbGhost = []; let lbBusy = false; const LB_GAP = 28;
const lbCur = () => ($('lightbox-video').hidden ? $('lightbox-img') : $('lightbox-video'));
// Where the three pictures sit: dx sideways (the neighbours a screen away on each side), dy pulled down (it shrinks and the dark fades)
function lbPlace(dx, dy, glide) {
  const w = document.querySelector('.lb-stage').clientWidth + LB_GAP; const tr = glide ? 'transform .26s cubic-bezier(.2, .8, .2, 1)' : 'none';
  const c = lbCur(); c.style.transition = tr; c.style.transform = dx || dy ? `translate3d(${dx}px, ${dy}px, 0) scale(${dy > 0 ? Math.max(0.78, 1 - dy / 1100) : 1})` : '';
  lbGhost.forEach((g, i) => { g.style.transition = tr; g.style.transform = `translate3d(${dx + (i ? w : -w)}px, 0, 0)`; });
  const box = $('photo-lightbox'); box.style.transition = glide ? 'background-color .26s' : 'none';
  box.style.backgroundColor = dy > 0 ? `rgba(20, 17, 15, ${Math.max(0.3, 0.96 - dy / 420).toFixed(2)})` : '';
}
const lbPic = (it) => (it && it.preview ? picUrl(it.preview) : '');
function lbNeighbours() { // the pictures on each side, loaded ahead so a swipe never shows an empty screen
  lbGhost.forEach((g, i) => {
    const src = lbList.length > 1 ? lbPic(lbList[(lbIndex + (i ? 1 : -1) + lbList.length) % lbList.length]) : '';
    g.hidden = !src; if (src) { if (g.getAttribute('src') !== src) g.src = src; } else g.removeAttribute('src');
  });
  lbPlace(0, 0, false);
}
function lbSlide(d) {
  if (lbBusy || lbList.length < 2) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return stepLightbox(d);
  lbBusy = true;
  const stage = document.querySelector('.lb-stage'); const g = lbGhost[d > 0 ? 1 : 0];
  lbPlace(-d * (stage.clientWidth + LB_GAP), 0, true);
  setTimeout(() => {
    // the neighbour is in the middle now: a still copy of it stays there while the real picture changes underneath
    let cover = null;
    if (!g.hidden) { cover = g.cloneNode(); cover.style.transition = 'none'; cover.style.transform = ''; stage.appendChild(cover); }
    stepLightbox(d); lbBusy = false;
    const img = $('lightbox-img'); const off = () => cover && cover.remove();
    if (!cover) return;
    if (img.hidden || !img.decode) setTimeout(off, 160); else img.decode().then(off, off);
  }, 250);
}

// Save to device (13 Dec 2026): the original file, not the preview. On a phone it goes through the phone's
// own share sheet (iPhone: "Save Image" / "Save Video" puts it in Photos); on a computer it downloads.
let saveReady = null; // files already fetched, waiting for a second tap (iPhone only shares straight after a tap)
async function saveToDevice(items, btn) {
  items = items.filter((i) => i && i.url); if (!items.length || btn.dataset.busy) return;
  const label = btn.querySelector('span'); const say = (t) => { if (label) label.textContent = t; };
  const link = (it) => { const a = document.createElement('a'); a.href = `${TUNNEL_URL}${it.url}&dl=1`; a.download = it.name || ''; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); };
  const total = items.reduce((n, i) => n + (Number(i.size) || 0), 0);
  const sheet = matchMedia('(pointer: coarse)').matches && typeof navigator.canShare === 'function';
  if (!sheet || (items.length === 1 && total > 300 * 2 ** 20)) { // computers, and one very big video: a plain download
    if (items.length > 20) return showToast('Pick up to 20 at a time.', 'error');
    for (const it of items) { link(it); await new Promise((r) => setTimeout(r, 400)); }
    return showToast(items.length === 1 ? 'Saving to your downloads' : `Saving ${items.length} to your downloads`, 'success');
  }
  if (items.length > 30 || total > 300 * 2 ** 20) return showToast('Pick up to 30 at a time, 300 MB together.', 'error');
  const key = items.map((i) => i.path).join('|');
  if (!saveReady || saveReady.key !== key) {
    btn.dataset.busy = '1'; btn.disabled = true; const files = [];
    try {
      for (const [n, it] of items.entries()) {
        say(items.length > 1 ? `${n + 1} of ${items.length}` : 'Getting…');
        const r = await fetch(TUNNEL_URL + it.url); if (!r.ok) throw new Error('The PC could not send that file.');
        const blob = await r.blob(); files.push(new File([blob], it.name, { type: blob.type || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg') }));
      }
      saveReady = { key, files };
    } catch (e) { showToast(e instanceof TypeError ? (noNet() ? 'No internet connection on this device.' : 'Your PC did not answer. It may be asleep.') : e.message, 'error'); return; } finally { delete btn.dataset.busy; btn.disabled = false; say('Save'); }
  }
  if (!navigator.canShare({ files: saveReady.files })) { saveReady = null; items.slice(0, 1).forEach(link); return; }
  try { await navigator.share({ files: saveReady.files }); saveReady = null; say('Save'); }
  catch (e) {
    if (e.name === 'AbortError') return; // the owner closed the sheet: the files stay ready
    say('Tap to save'); showToast(items.length === 1 ? 'Ready. Tap Save once more.' : `${items.length} ready. Tap Save once more.`);
  }
}
// list: the photos and videos to swipe through (defaults to the open Vault folder); source 'photos' is the Gallery
// Horizon polish (19 Dec 2026): the photo grows out of the picture that was tapped, and on a computer the
// controls fade away while the mouse rests. Classic opens it plainly, as before.
let lbFrom = null; let lbFromAt = 0; let lbQuietT = 0;
document.addEventListener('pointerdown', (e) => { lbFrom = e.target instanceof Element ? e.target.closest('img, .thumb, .ph-tile, .photo') : null; lbFromAt = Date.now(); }, true);
function lbGrow() {
  const box = $('photo-lightbox'); const stage = box.querySelector('.lb-stage');
  if (!document.documentElement.hasAttribute('data-velvet') || matchMedia('(prefers-reduced-motion: reduce)').matches || !stage.animate) return;
  const ease = 'cubic-bezier(.2, .8, .2, 1)'; const s = stage.getBoundingClientRect();
  const r = lbFrom && lbFrom.isConnected && Date.now() - lbFromAt < 1500 ? lbFrom.getBoundingClientRect() : null;
  const from = r && r.width > 8 && s.width > 8 ? `translate(${Math.round(r.left + r.width / 2 - (s.left + s.width / 2))}px, ${Math.round(r.top + r.height / 2 - (s.top + s.height / 2))}px) scale(${Math.max(.08, Math.min(.6, r.width / s.width)).toFixed(3)})` : 'scale(.92)';
  stage.animate([{ transform: from, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: ease });
  box.animate([{ backgroundColor: 'rgba(0, 0, 0, 0)' }, { backgroundColor: '#000' }], { duration: 260, easing: 'ease-out' });
}
function lbWake() {
  const box = $('photo-lightbox'); box.classList.remove('quiet'); clearTimeout(lbQuietT);
  if (document.documentElement.hasAttribute('data-velvet') && matchMedia('(hover: hover) and (pointer: fine)').matches && box.classList.contains('active')) lbQuietT = setTimeout(() => { if (!box.querySelector(':focus-visible') && !box.classList.contains('vid')) box.classList.add('quiet'); }, 2800);
}
$('photo-lightbox').addEventListener('mousemove', lbWake); $('photo-lightbox').addEventListener('keydown', lbWake);
function openLightbox(item, list, source = 'vault') {
  lbSource = source;
  lbList = (list || sortedItems()).filter(i => i.preview || i.kind === 'video'); // videos play right in the viewer (Dec 2026)
  lbIndex = Math.max(0, lbList.findIndex(i => i.path === item.path)); lbFirst = lbIndex;
  showLightboxItem();
  openOverlay($('photo-lightbox'));
  lbGrow(); lbWake();
}
// Closing the viewer after swiping on: the grid behind goes to the photo the owner finished on, if it is not on screen.
let lbFirst = 0;
function lbLand() {
  const it = lbList[lbIndex]; if (!it || lbIndex === lbFirst || lbSource !== 'photos' || current !== 'photos') return;
  const el = [...document.querySelectorAll('#view-photos .ph')].find((b) => b.dataset.path === it.path); if (!el) return;
  const r = el.getBoundingClientRect(); if (r.top >= 70 && r.bottom <= innerHeight - 90) return;
  scrollTo(0, Math.max(0, scrollY + r.top - (innerHeight - r.height) / 2));
}
function closeLightbox() { lbLand(); favLeave(); clearTimeout(lbQuietT); $('photo-lightbox').classList.remove('quiet'); closeOverlay($('photo-lightbox')); lbZoomReset(); lbGhost.forEach((g) => { g.hidden = true; g.removeAttribute('src'); }); lbPlace(0, 0, false); $('lightbox-img').removeAttribute('src'); stopLbVideo(); }
let lbBg = false;
function stopLbVideo() {
  const v = $('lightbox-video'); if (!v.getAttribute('src')) return;
  v.pause(); v.removeAttribute('src'); v.removeAttribute('poster'); v.load(); v.hidden = true;
}
function stepLightbox(d) { if (!lbList.length) return; lbIndex = (lbIndex + d + lbList.length) % lbList.length; showLightboxItem(); }
// As bright as on the iPhone (a try-out, Settings › Labs, 27 Dec 2026): the light that lies in an iPhone's photo is only in the
// original, so on a screen that can show it the original takes the preview's place once the photo has been looked at a moment.
let lbGlowT = 0;
const glowOk = () => labOn('hdr') && matchMedia('(dynamic-range: high)').matches && !!window.CSS?.supports?.('dynamic-range-limit', 'no-limit');
function lbGlow(item) { clearTimeout(lbGlowT); if (glowOk() && /\.(heic|heif|jpe?g|avif)$/i.test(item.name || '') && Number(item.size) <= 12 * 2 ** 20) lbGlowT = setTimeout(() => { if (lbList[lbIndex] === item && $('photo-lightbox').classList.contains('active')) lbSharp(); }, 650); }
function showLightboxItem() {
  clearTimeout(lbGlowT);
  const item = lbList[lbIndex]; if (!item) return closeLightbox();
  const vid = $('lightbox-video'); const img = $('lightbox-img');
  stopLbVideo();
  lbHD = ''; $('lb-zoom').hidden = item.kind === 'video'; $('photo-lightbox').classList.toggle('vid', item.kind === 'video');
  if (item.kind === 'video') { // plays here, with the device's own controls; the poster shows until it starts
    img.hidden = true; img.removeAttribute('src');
    vid.hidden = false; if (item.preview) vid.poster = TUNNEL_URL + item.preview;
    if (!lbBg) { lbBg = true; carryOn(vid, { live: () => !vid.hidden, lost: lineLost, failed: (gone) => showToast(gone ? LINE_GONE : 'This video could not play here. Use Download to keep the original.', 'error') }); bgKeep(vid, () => !vid.hidden && vid.getAttribute('src'), () => ({ title: String(lbList[lbIndex]?.name || 'Video').replace(/\.[a-z0-9]{2,4}$/i, ''), artist: 'Gallery', pics: [[vid.poster, '1600x1200']] })); }
    vid.src = TUNNEL_URL + item.url; vid.play().catch(() => {});
  } else {
    img.hidden = false; img.src = picUrl(item.preview); lbGlow(item);
  }
  lbZoomReset();
  img.alt = item.name;
  $('lightbox-name').textContent = [lbSource === 'photos' && item.taken ? takenWhen(item.taken) : item.modified ? whenLabel(item.modified) : '', item.name, fmtBytes(item.size)].filter(Boolean).join(' · ');
  $('lb-prev').style.visibility = $('lb-next').style.visibility = lbList.length > 1 ? 'visible' : 'hidden';
  $('lb-original').querySelector('span').textContent = item.kind === 'video' ? 'Download' : 'Original';
  $('lb-original').onclick = () => window.open(TUNNEL_URL + item.url, '_blank', 'noopener');
  $('lb-save').querySelector('span').textContent = saveReady && saveReady.key === item.path ? 'Tap to save' : 'Save';
  $('lb-save').onclick = () => saveToDevice([item], $('lb-save'));
  lbFavPaint(item);
  $('lb-fav').onclick = () => { const b = $('lb-fav'); b.classList.add('beat'); setTimeout(() => b.classList.remove('beat'), 700); if (!item.fav) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } setFavs([item], !item.fav); };
  lbNeighbours();
  // others: Delete only on a Vault folder they may change (a photo opened from Search may be the owner's; Dec 2026)
  $('lb-delete').hidden = lbSource === 'pc' || (isPerson() && (lbSource !== 'vault' || driveCan !== 'edit')); // nothing on the PC is deleted from My Computer
  $('lb-delete').onclick = async () => {
    if (!(await deleteItem(item, lbSource === 'photos' ? () => photosRemoved([item.path]) : undefined))) return;
    lbList.splice(lbIndex, 1);
    if (!lbList.length) return closeLightbox();
    lbIndex = Math.min(lbIndex, lbList.length - 1); showLightboxItem();
  };
  const ex = $('lb-exhibit');
  ex.hidden = isPerson() || !inPhotosRoot(item);
  if (ex.hidden) return;
  const paint = (on) => { ex.classList.toggle('on', on); ex.querySelector('span').textContent = on ? 'On homepage' : 'Homepage'; ex.dataset.on = on ? '1' : ''; };
  paint(false);
  exhibitionIds().then(ids => { if (lbList[lbIndex] === item) paint(ids.has(item.name)); });
  ex.onclick = async () => {
    ex.disabled = true;
    try {
      if (ex.dataset.on) { await edge(`/exhibition/${encodeURIComponent(item.name)}`, { method: 'DELETE' }); paint(false); showToast('Removed from the homepage'); }
      else { await postJSON('/api/exhibition/add', { path: item.path }); paint(true); showToast('On the homepage now', 'success'); }
      exhibitionCache = null;
    } catch (e) { showToast(e.message, 'error'); }
    ex.disabled = false;
  };
}
let exhibitionCache = null;
function exhibitionIds() {
  if (!exhibitionCache) exhibitionCache = edge('/exhibition').then(r => new Set(r.items.map(i => i.id))).catch(() => new Set());
  return exhibitionCache;
}

// ---- uploads: 8 MB pieces, resume after a dropped connection or a reload ----
const uploads = []; let uploading = false;
// Drop a folder (13 Dec 2026): a whole folder goes up with its folders kept, one bar for all of it with the speed
// and the time left, files already there are skipped (so a stopped upload carries on by choosing the folder again), names
// Windows cannot keep are swapped (safeName), and at home it goes straight to the PC (the fast lane, as Phone backup does).
const canPickFolder = 'webkitdirectory' in document.createElement('input');
let upBase = TUNNEL_URL; // where upload pieces go: the internet address, or the home fast lane once it answered
const laneOk = (u) => typeof u === 'string' && (/^https:\/\/[a-z0-9-]+\.ibadhasan\.com(:\d{2,5})?$/.test(u)
  || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(u))); // local testing
async function tryLane(url) {
  if (!laneOk(url) || upBase === url) return;
  try { const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2500), cache: 'no-store' }); if (r.ok && (await r.json()).ok) upBase = url; } catch { /* not at home */ }
}
function readEntry(entry, base, out) { // a dragged folder, read all the way down
  return new Promise((resolve) => {
    if (entry.isFile) return entry.file((f) => { out.push({ file: f, rel: base + entry.name }); resolve(); }, () => resolve());
    if (!entry.isDirectory) return resolve();
    const reader = entry.createReader();
    const more = () => reader.readEntries(async (list) => { if (!list.length) return resolve(); for (const en of list) await readEntry(en, `${base}${entry.name}/`, out); more(); }, () => resolve());
    more();
  });
}
async function queueFolder(list, dir) {
  // hidden files (.DS_Store, ._name) stay behind; every part of the path gets a name Windows can keep
  const items = list.filter((x) => !x.rel.split('/').some((p) => p.startsWith('.'))).map((x) => ({ file: x.file, rel: x.rel.split('/').filter(Boolean).map(safeName).join('/') }));
  if (!items.length) return showToast('That folder is empty.');
  showToast(`Checking ${items.length.toLocaleString()} file${items.length === 1 ? '' : 's'}…`);
  const have = [];
  try {
    for (let i = 0; i < items.length; i += 2000) {
      const r = await postJSON('/api/drive/drop', { dir, files: items.slice(i, i + 2000).map((x) => ({ rel: x.rel, size: x.file.size })) });
      have.push(...r.have); if (i === 0) await tryLane(r.fastLane);
    }
  } catch (e) { return showToast(e.offline ? 'Your PC is asleep.' : e.message, 'error'); }
  const todo = items.filter((x, i) => !have[i]);
  const skipped = items.length - todo.length;
  if (!todo.length) { showToast(`All ${items.length.toLocaleString()} are already there.`, 'success'); return loadDrive(drivePath); }
  if (skipped) showToast(`${skipped.toLocaleString()} already there, sending the other ${todo.length.toLocaleString()}.`);
  if (!uploading) for (let i = uploads.length - 1; i >= 0; i--) if (uploads[i].state === 'done' || uploads[i].state === 'error') uploads.splice(i, 1);
  for (const x of todo) { const cut = x.rel.lastIndexOf('/'); uploads.push({ file: x.file, dir: cut < 0 ? dir : `${dir}/${x.rel.slice(0, cut)}`, sent: 0, state: 'waiting', folder: true }); }
  renderQueue(); runUploads();
}
const upRate = []; // { t, sent } over the last 15 seconds, for the speed and the time left
function upPace(sent, size, busy) {
  const now = Date.now();
  if (!busy) { upRate.length = 0; return ''; }
  upRate.push({ t: now, sent }); while (upRate.length > 2 && now - upRate[0].t > 15000) upRate.shift();
  const a = upRate[0]; const dt = (now - a.t) / 1000; if (dt < 3 || sent <= a.sent) return '';
  const bps = (sent - a.sent) / dt; const m = Math.max(1, Math.ceil((size - sent) / bps / 60));
  return ` · ${fmtBytes(bps)}/s · ${m >= 60 ? `about ${Math.floor(m / 60)} h ${m % 60} min left` : `about ${m} min left`}`;
}
const BACKUP = '__backup__'; // the special "Back up" destination: the PC files these into Photos/iPhone/YYYY-MM
const fileKey = (f, dir) => `lair.up.${dir}|${f.name}|${f.size}|${f.lastModified}`;
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

// Windows cannot keep * ? : " < > | / \ in a file name, so the PC refused such files (Dec 2026: some songs).
// They are swapped for look-alikes Windows allows (as yt-dlp does); the rest of the name stays as it was.
const WIN_SWAP = { '*': '＊', '?': '？', ':': '：', '"': '＂', '<': '＜', '>': '＞', '|': '｜', '/': '⧸', '\\': '⧹' };
function safeName(name) {
  let n = String(name || '').replace(/[*?:"<>|/\\]/g, (c) => WIN_SWAP[c]).replace(/[\x00-\x1f]/g, '').trim();
  n = n.replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(n)) n = `_${n}`;
  if (n.length > 180) { const ext = (/\.[^.]{1,10}$/.exec(n) || [''])[0]; n = n.slice(0, 180 - ext.length) + ext; }
  return n || 'File';
}

function queueUploads(files, dir) {
  if (!files.length) return;
  if (!uploading) for (let i = uploads.length - 1; i >= 0; i--) if (uploads[i].state === 'done' || uploads[i].state === 'error') uploads.splice(i, 1); // a new batch
  for (const f of files) uploads.push({ file: f, dir, sent: 0, state: 'waiting' });
  renderQueue(); runUploads();
}
// One line for the whole batch (Dec 2026): "Uploading 10 of 177", the file going now, one bar for all of it.
// Files that failed are listed under it, so none is missed.
function renderQueue() {
  const box = $('upload-queue');
  const busy = uploads.some(u => u.state !== 'done' && u.state !== 'error');
  const recent = uploads.some(u => u.state === 'done' && Date.now() - u.doneAt < 4000);
  const failed = uploads.filter(u => u.state === 'error');
  box.hidden = !uploads.length || (!busy && !recent && !failed.length);
  if (box.hidden) return;
  const total = uploads.length, done = uploads.filter(u => u.state === 'done').length, dup = uploads.filter(u => u.state === 'done' && u.duplicate).length;
  let size = 0, sent = 0;
  for (const u of uploads) { if (u.state === 'error') continue; size += u.file.size; sent += u.state === 'done' ? u.file.size : Math.min(u.sent, u.file.size); }
  const pct = size ? Math.floor((sent / size) * 100) : failed.length ? 0 : 100; // nothing sent and all failed: an empty bar, not a full one
  const now = uploads.find(u => u.state === 'sending' || u.state === 'retry');
  const title = busy ? `Uploading ${Math.min(total, done + failed.length + 1).toLocaleString()} of ${total.toLocaleString()}`
    : failed.length ? `${done.toLocaleString()} of ${total.toLocaleString()} uploaded` : total === 1 ? 'Uploaded' : `All ${total.toLocaleString()} uploaded`;
  const sub = busy ? (now ? `${now.state === 'retry' ? 'Reconnecting… ' : ''}${now.file.name}` : 'Waiting…')
    : failed.length ? `${failed.length} could not be uploaded` : dup ? `${dup.toLocaleString()} ${dup === 1 ? 'was' : 'were'} already there` : '';
  const errs = failed.slice(0, 3).map(u => `<li><b>${esc(u.file.name)}</b> ${esc(u.error || 'Upload failed')}</li>`).join('')
    + (failed.length > 3 ? `<li>and ${failed.length - 3} more</li>` : '');
  const again = !busy && failed.some(u => !u.fatal); // the files are still in hand: one press sends them again
  box.innerHTML = `<div class="up-row ${busy ? 'sending' : failed.length ? 'error' : 'done'}">
    <div class="up-text"><span class="up-name">${title}</span><span>${busy ? `${pct}%${upPace(sent, size, busy)}` : ''}${!busy && failed.length ? '<button class="up-close" type="button" aria-label="Close">×</button>' : ''}</span></div>
    ${sub ? `<div class="up-cur">${esc(sub)}</div>` : ''}
    <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>
    ${errs ? `<ul class="up-errs">${errs}</ul>` : ''}${again ? '<button class="pill-btn up-again" type="button">Try again</button>' : ''}</div>`;
  box.querySelector('.up-again')?.addEventListener('click', () => { for (const u of uploads) if (u.state === 'error' && !u.fatal) { u.state = 'waiting'; u.sent = 0; u.error = ''; } renderQueue(); runUploads(); });
  box.querySelector('.up-close')?.addEventListener('click', () => { for (let i = uploads.length - 1; i >= 0; i--) if (uploads[i].state === 'error' || uploads[i].state === 'done') uploads.splice(i, 1); renderQueue(); });
}
// Uploads cut off half-way (23 Dec 2026, found while checking). The PC restarting itself for an update answered "not now" for
// a minute or two, and every file left in the queue failed at once; now the queue waits (about twenty minutes at most) and
// carries on by itself. When it does give up, the files not sent keep their place and "Try again" sends them, instead of
// each having to be chosen again. A piece that hangs on a dead line is given up after ten minutes, and the screen stays on
// while files are going, so a phone does not doze off in the middle.
let upLock = null;
const upAwake = async (on) => {
  try { if (on && !upLock && document.visibilityState === 'visible') { upLock = await navigator.wakeLock?.request('screen'); upLock?.addEventListener('release', () => { upLock = null; }); } else if (!on && upLock) { const l = upLock; upLock = null; await l.release(); } } catch { /* not on this browser */ }
};
document.addEventListener('visibilitychange', () => { if (uploading) upAwake(true); });
addEventListener('beforeunload', (e) => { if (uploading) { e.preventDefault(); e.returnValue = ''; } });
async function runUploads() {
  if (uploading) return; uploading = true; upAwake(true);
  let next;
  while ((next = uploads.find(u => u.state === 'waiting'))) {
    await uploadOne(next);
    if (next.state === 'error' && !next.fatal) for (const u of uploads) if (u.state === 'waiting') { u.state = 'error'; u.error = next.error; u.fatal = false; } // the line or the PC is gone: the rest wait for "Try again"
    renderQueue();
    if (next.state === 'done') { driveKept.delete(next.dir); if (next.dir === drivePath) driveSoon(); }
    if (next.state === 'done' && next.dir === 'Movies' && videos) loadVideos();
  }
  uploading = false; upAwake(false);
  if (uploads.some(u => u.folder && u.state === 'done') && current === 'vault') { driveKept.clear(); loadDrive(drivePath); } // a folder went up: show it
  backupFinished();
  setTimeout(renderQueue, 4200);
}
async function uploadOne(u) {
  const key = fileKey(u.file, u.dir);
  const saved = store.get(key);
  const id = saved?.id || newId();
  const name = safeName(u.file.name);
  store.set(key, { id, dir: u.dir, name, size: u.file.size, at: Date.now() });
  u.state = 'sending'; u.error = ''; u.fatal = false; renderQueue();
  try {
    let tries = 0; let said = 0; let ask = !!saved; // ask the PC how much of this file it has before sending (again)
    while (true) {
      try {
        if (ask) { const st = await api(`/api/drive/upload-status?id=${id}`); ask = false; u.sent = st.received || 0; if (st.done) break; } // it all arrived; only the answer was lost
        const end = Math.min(u.sent + CHUNK, u.file.size);
        const qs = `id=${id}&dir=${encodeURIComponent(u.dir)}&name=${encodeURIComponent(name)}&size=${u.file.size}&offset=${u.sent}${u.dir === BACKUP ? `&backup=1&taken=${u.file.lastModified || ''}` : ''}`;
        const res = await fetchWithAuth(`${upBase}/api/drive/upload?${qs}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: u.file.slice(u.sent, end), signal: AbortSignal.timeout(600_000) });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && typeof data.received === 'number') { u.sent = data.received; continue; }
        // the PC itself saying "not now" (busy, or a file Windows is holding): tried a few more times, then left for "Try again"
        if (res.status >= 500 || res.status === 408 || res.status === 429) { if (++said > 4) throw Object.assign(new Error(data.error || plainStatus(res.status, true)), { said: true }); throw new TypeError('not now'); }
        if (!res.ok) throw Object.assign(new Error(data.error || plainStatus(res.status, true)), { fatal: true });
        if (!data.done && !Number.isFinite(data.received)) throw new TypeError('cut off'); // the answer came in half: ask again
        u.sent = data.done ? u.file.size : data.received; tries = 0; u.state = 'sending'; renderQueue();
        if (data.done) { u.duplicate = !!data.duplicate; u.path = data.path || ''; break; }
      } catch (e) {
        if (e.fatal || e.said || ++tries > 40) throw e;
        if (upBase !== TUNNEL_URL) { upBase = TUNNEL_URL; tries = 0; } // the fast lane dropped (left home): carry on over the internet
        u.state = 'retry'; renderQueue();
        const pause = Math.min(30000, 1500 * 2 ** Math.min(tries, 5));
        if (navigator.onLine === false) await new Promise((r) => { const go = () => { removeEventListener('online', go); clearTimeout(t); r(); }; const t = setTimeout(go, 120_000); addEventListener('online', go); });
        else await new Promise(r => setTimeout(r, pause));
        ask = true;
      }
    }
    u.state = 'done'; u.doneAt = Date.now(); store.del(key);
  } catch (e) {
    u.state = 'error'; u.fatal = !!e.fatal;
    u.error = e.fatal || e.said ? (e.message || 'Not sent.') : noNet() ? 'No internet connection.' : 'Your PC stopped answering.';
    if (e.fatal) store.del(key);
  }
}
function resumePendingUploads() {
  const pending = [];
  try {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith('lair.up.'))) { // said for four days, then forgotten
      const n = store.get(k); if (!n || (n.at && Date.now() - n.at > 4 * 864e5)) { store.del(k); continue; }
      if (!n.at) store.set(k, { ...n, at: Date.now() });
      if (!k.startsWith('lair.up.Photos/Film camera')) pending.push(n);
    }
  } catch {}
  if (pending.length) showToast(`${pending.length} upload${pending.length > 1 ? 's were' : ' was'} interrupted. Choose the same file${pending.length > 1 ? 's' : ''} again to carry on where ${pending.length > 1 ? 'they' : 'it'} stopped.`);
}

// A picture that does not come over the home Wi-Fi (the owner left home) is asked for through the internet instead, and the rest
// follow. Otherwise a thumbnail or poster that does not load is taken away, so the icon under it shows (Dec 2026)
document.addEventListener('error', (e) => {
  const im = e.target; if (im?.tagName !== 'IMG') return;
  if (im.src.startsWith(`${HOME_LANE}/`)) { e.stopPropagation(); picBase = TUNNEL_URL; laneAt = Date.now(); im.src = TUNNEL_URL + im.src.slice(HOME_LANE.length); return; }
  if (im.closest('.thumb, .ph')) im.remove();
}, true);

// ================= PHOTOS =================
// Library (newest first, by the date each photo was taken), On this day, Homepage and Back up from this phone.
// Favourites came back on 23 Dec 2026, filled from the ones the owner's iCloud export names; the owner's alone. Albums stay out
// (Dec 2026); the PC still keeps them, unused. All of it lives on the PC; only small previews come down.
let phSeg = 'all';           // which tab of the switch: all | favs | folders | site
const phLib = () => phSeg === 'all' || phSeg === 'favs'; // the two that are one long timeline
let phItems = [];            // what's shown, in order
let phNext = null; let phLoading = false; let phTotal = 0;
let phCounts = null;         // { photos, videos } from the PC (older PCs send only the total)
const ph = { kind: '', dir: '', hidden: false, zoom: 'all', cards: false }; // filter button, open folder, Hidden (js/gallery.js)
const GALLERY_JS = './gallery.js?v=8'; let gal = null; let galReady = null;
const phQuery = () => { const q = new URLSearchParams({ view: ph.hidden ? 'hidden' : phSeg === 'favs' ? 'favs' : 'all' }); if (ph.dir) q.set('dir', ph.dir); if (ph.kind) q.set('kind', ph.kind); return q; };
let phFrom = '';             // "2023-07" after Jump to: the Library starts at that month
let selecting = false; const selected = new Set();
const dayName = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthName = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
const takenWhen = (t) => { const hm = /T(\d{2}:\d{2})/.exec(t || ''); return `${takenLabel(t)}${hm ? `, ${hm[1]}` : ''}`; }; // the clock time it was taken, as the camera wrote it
const takenLabel = (t) => { if (!t) return ''; const [y, m, d] = t.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };

function initPhotos() {
  document.querySelectorAll('#photos-seg .seg').forEach(b => b.addEventListener('click', () => (b.dataset.seg === 'videos' ? openView('videos') : setSeg(b.dataset.seg))));
  $('photos-select').addEventListener('click', () => setSelecting(!selecting));
  $('photos-backup').addEventListener('click', () => $('backup-input').click());
  $('photos-jump').addEventListener('click', jumpSheet);
  $('backup-input').addEventListener('change', (e) => { startBackup([...e.target.files]); e.target.value = ''; });
  $('sel-delete').addEventListener('click', deleteSelected);
  $('sel-save').addEventListener('click', () => saveToDevice(selItems(), $('sel-save')));
  $('sel-site').addEventListener('click', addSelectedToSite);
  $('sel-fav').addEventListener('click', () => { const items = selItems(); if (items.length) setFavs(items, !items.every((i) => i.fav)).then((ok) => { if (ok) setSelecting(false); }); });
  $('sel-share').addEventListener('click', () => { const items = selItems().slice(0, 500); if (items.length) makeShare({ name: `${items.length} photo${items.length === 1 ? '' : 's'}`, paths: items.map(i => i.path) }, 'pics'); });
  $('site-add').addEventListener('click', () => $('site-input').click());
  $('site-input').addEventListener('change', (e) => { uploadToSite([...e.target.files]); e.target.value = ''; });
  // Load more as you scroll near the bottom
  phMore = new IntersectionObserver((es) => { if (es.at(-1).isIntersecting && phNext && !phLoading && !ph.cards && current === 'photos' && phSeg !== 'site') loadPhotos(true); }, { rootMargin: '600px' });
  phMore.observe($('photos-more'));
  galReady = import(GALLERY_JS).then((m) => {
    m.init({ $, api, edge, esc, icon, haptic, PC: TUNNEL_URL, pic: picUrl, openSheet, showToast, isPerson, ph, cancelSelect: () => { if (selecting) setSelecting(false); }, query: phQuery, from: () => phFrom, setFrom: (v) => { phFrom = v; },
      reload: () => loadPhotos(false), clear: () => { phToken++; phItems = []; phNext = null; $('photos-grid').innerHTML = ''; $('photos-sub').textContent = ''; paintPhotoFoot(); } });
    gal = m; if (phLib() && phItems.length) m.scrub(true);
  }).catch(() => {});
  // the section the owner was last in on this device (Library, Folders, Homepage) opens again
  const was = store.get('lair.gal.seg'); const wb = was && document.querySelector(`#photos-seg .seg[data-seg="${was}"]`);
  setSeg(wb && (!isPerson() || !['site', 'favs'].includes(was)) ? was : 'all');
}

// one arrow at the top: out of an open folder first (its own Back, js/gallery.js), else Home
$('photos-back').addEventListener('click', () => { const up = phSeg === 'folders' && $('photos-folders').querySelector('#pf-back'); if (up) up.click(); else openView('home'); });

function setSeg(seg) {
  phSeg = seg; phFrom = ''; ph.dir = ''; ph.hidden = false; store.set('lair.gal.seg', seg);
  gal?.reset();
  $('photos-jump').hidden = !phLib(); $('photos-grid').classList.toggle('favs', seg === 'favs');
  $('photos-folders').hidden = seg !== 'folders'; $('photos-filters').hidden = !phLib();
  if (seg !== 'all') gal?.scrub(false);
  document.querySelectorAll('#photos-seg .seg').forEach(b => { const on = b.dataset.seg === seg; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  $('photos-title').textContent = 'Gallery';
  setSelecting(false);
  $('site-photos').hidden = seg !== 'site';
  if (seg === 'site') { $('photos-grid').hidden = true; $('photos-select').hidden = true; loadSitePhotos(); return; }
  if (seg === 'folders') { $('photos-grid').hidden = true; $('photos-select').hidden = true; $('photos-sub').textContent = ''; galReady?.then(() => { if (phSeg === 'folders' && gal) gal.openFolder(''); }); return; }
  $('photos-grid').hidden = false; $('photos-select').hidden = false;
  loadPhotos(false);
}


// The end of the list may still be in view once more photos are in (small pictures on a big screen), and then nothing says so:
// it is looked at again after every load, and after a pause when one failed (26 Dec 2026)
let phMore = null; let phFails = 0; let phAgain = 0;
function moreAgain(failed) {
  clearTimeout(phAgain); phFails = failed ? phFails + 1 : 0; if (!phNext) return;
  phAgain = setTimeout(() => { const end = $('photos-more'); phMore?.unobserve(end); phMore?.observe(end); }, failed ? Math.min(60_000, 4000 * 2 ** (phFails - 1)) : 0);
}
let phToken = 0; // only the newest load paints (Search can start one while the first is still on its way)
// The Library's first 120 as last shown are kept on the device (16 Dec 2026), so it
// opens at once; the PC's answer replaces them. Forgotten on Lock (forgetDevice).
const galFirstKey = () => `lair.gal.first:${whoKey()}${phSeg === 'favs' ? ':favs' : ''}`; // Favourites too since 23 Dec 2026
async function loadPhotos(more) {
  const grid = $('photos-grid');
  const q = phQuery(); const plain = !more && ['view=all', 'view=favs'].includes(q.toString()) && !phFrom && phLib();
  q.set('limit', '120'); if (more && phNext) q.set('before', phNext); else if (phFrom) q.set('from', phFrom);
  let kept = null;
  if (!more) {
    picLane();
    phItems = []; phNext = null;
    if (plain) { try { kept = JSON.parse(localStorage.getItem(galFirstKey()) || 'null'); } catch {} }
    if (kept && Array.isArray(kept.items) && kept.items.length && Date.now() - kept.at < 7 * 864e5) {
      grid.innerHTML = ''; phTotal = kept.total || 0; phCounts = kept.counts || null;
      appendPhotos(kept.items); phItems = kept.items.slice(); arriveIn(grid, phKey(), '.ph-month, .ph', 28);
      $('photos-sub').textContent = phTotal ? countText() : '';
    } else { kept = null; grid.innerHTML = shape('grid', 'Loading…', 'ph-empty'); }
  }
  const me = more ? phToken : ++phToken; let failed = false;
  phLoading = true;
  try {
    const data = await api(`/api/photos/list?${q}`);
    if (me !== phToken) return;
    if (!Array.isArray(data.items)) data.items = [];
    phNext = data.next || null; phTotal = Number(data.total) || 0;
    phCounts = Number.isFinite(data.photos) && Number.isFinite(data.videos) ? { photos: data.photos, videos: data.videos } : null;
    if (plain) { try { localStorage.setItem(galFirstKey(), JSON.stringify({ at: Date.now(), items: data.items, total: phTotal, counts: phCounts })); } catch {} }
    // the same photos as shown from the device, links less than 20 hours old: keep the grid, take the fresh list
    if (kept && Date.now() - kept.at < 20 * 36e5 && kept.items.length === data.items.length && kept.items.every((x, i) => x.path === data.items[i].path && !x.fav === !data.items[i].fav && x.dur === data.items[i].dur)) {
      phItems = data.items.slice();
      if (phSeg !== 'site') $('photos-sub').textContent = phTotal ? countText() + (data.scanning ? ' · still reading dates…' : '') : '';
      paintPhotoFoot(); gal?.scrub(true);
      return;
    }
    if (!more) { grid.innerHTML = ''; phItems = []; }
    if (!more && phFrom) { // jumped back in time: a way up to the newest again
      const up = document.createElement('button'); up.className = 'btn ph-newest'; up.innerHTML = `${icon('up')}Back to the newest`;
      up.addEventListener('click', () => { phFrom = ''; loadPhotos(false); window.scrollTo(0, 0); });
      grid.appendChild(up);
    }
    appendPhotos(data.items);
    if (!more) arriveIn(grid, phKey(), '.ph-month, .ph', 28);
    phItems.push(...data.items);
    if (phSeg !== 'site') $('photos-sub').textContent = phTotal ? countText() + (data.scanning ? ' · still reading dates…' : '') : '';
    if (!phItems.length) grid.innerHTML = ph.kind || ph.dir || ph.hidden ? '<p class="ph-empty">Nothing here.</p>' : phFrom && phSeg === 'favs' ? '<p class="ph-empty">Nothing older than this.</p>' : emptyPhotos();
    paintPhotoFoot();
    if (!more) gal?.scrub(true);
  } catch (e) {
    if (me !== phToken) return; failed = true;
    if (!more && !kept) grid.innerHTML = e.offline
      ? `<div class="ph-empty"><span class="tile-icon violet">${icon('moon')}</span><strong>Your PC is asleep</strong>Your photos live on it, so they come back when it's on.<br><button class="btn" id="ph-retry">Try again</button></div>`
      : `<p class="ph-empty">${esc(e.message)}</p>`;
    $('ph-retry')?.addEventListener('click', () => loadPhotos(false));
    if (!more && phSeg !== 'site') $('photos-sub').textContent = '';
  } finally { phLoading = false; if (me === phToken) moreAgain(failed); }
}
// "1,234 Photos, 56 Videos", as the iPhone's Photos app writes it under the Library (Dec 2026)
const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
function countText(cap = false) {
  if (!phCounts) return plural(phTotal, cap ? 'Item' : 'item');
  const p = plural(phCounts.photos, cap ? 'Photo' : 'photo'), v = plural(phCounts.videos, cap ? 'Video' : 'video');
  return phCounts.videos ? (phCounts.photos ? `${p}${cap ? ', ' : ' · '}${v}` : v) : p;
}
function paintPhotoFoot() { // under the last month, once everything is there
  const foot = $('photos-foot');
  foot.hidden = !!phNext || !phItems.length || !phLib();
  if (!foot.hidden) foot.textContent = countText(true);
}
function emptyPhotos() {
  if (phSeg === 'favs') return `<div class="ph-empty"><span class="tile-icon rose">${icon('heart')}</span><strong>No favourites yet</strong>Open a photo and tap the heart, or press and hold it.</div>`;
  if (isPerson()) return `<div class="ph-empty"><span class="tile-icon teal">${icon('photos')}</span><strong>No photos yet</strong></div>`;
  return `<div class="ph-empty"><span class="tile-icon teal">${icon('photos')}</span><strong>No photos yet</strong>Back up photos from this phone, or put them in Photos on your PC.<br><button class="btn btn-primary" onclick="document.getElementById('backup-input').click()">Back up from this phone</button></div>`;
}
const phKey = () => `ph|${phSeg}|${phQuery()}|${phFrom || ''}`; // what the Gallery is showing: a change of it arrives afresh
$('photos-grid').addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('ld'); }, true); // Horizon: a picture fades in when it has come
function appendPhotos(items) {
  const grid = $('photos-grid');
  let monthGrid = grid.lastElementChild?.classList.contains('ph-grid') ? grid.lastElementChild : null;
  let curMonth = monthGrid?.dataset.month || '';
  const days = ph.zoom === 'days';
  const frag = document.createDocumentFragment();
  for (const it of items) {
    const ym = (it.taken || '').slice(0, days ? 10 : 7); // Days: a heading per day, as on an iPhone
    if (ym !== curMonth || !monthGrid) {
      curMonth = ym;
      const h = document.createElement('h2'); h.className = 'ph-month'; h.textContent = !ym ? 'Undated' : days && ym.length === 10 ? dayName(ym) : monthName(ym.slice(0, 7));
      if (days && ym.length === 10) { const w = document.createElement('small'); w.textContent = new Date(`${ym}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }); h.appendChild(w); }
      monthGrid = document.createElement('div'); monthGrid.className = 'ph-grid'; monthGrid.dataset.month = ym;
      frag.append(h, monthGrid);
    }
    monthGrid.appendChild(photoTile(it));
    if (!monthGrid.isConnected && !frag.contains(monthGrid)) frag.appendChild(monthGrid);
  }
  grid.appendChild(frag);
}
// What a photo's menu offers: press and hold on a phone, right-click on a computer (js/mouse.js)
function photoActs(it, b, right) {
  if (right && selecting) { // several ticked: the menu is for all of them
    if (!selected.has(it.path)) toggleSelect(it.path, b);
    const n = selected.size; const all = n === 1 ? '' : ` ${n}`;
    return [{ label: `Save${all} to this device`, run: () => $('sel-save').click() }, ...(isPerson() ? [] : [{ label: `Share${all} as a link`, run: () => $('sel-share').click() }, { label: selItems().every((i) => i.fav) ? `Take${all} off Favourites` : `Add${all} to Favourites`, run: () => $('sel-fav').click() }, { label: `Show${all} on homepage`, run: () => $('sel-site').click() }]),
      { label: 'Stop selecting', run: () => setSelecting(false) }, ...(isPerson() ? [] : [{ label: `Delete${all}`, danger: true, run: deleteSelected }])];
  }
  const pick = () => { setSelecting(true); toggleSelect(it.path, b); };
  return [
    ...(right ? [{ label: 'Open', run: () => b.click() }] : []),
    ...(isPerson() ? [] : [{ label: it.fav ? 'Take off Favourites' : 'Add to Favourites', icon: 'heart', run: () => setFavs([it], !it.fav) }]),
    { label: 'Save to this device', icon: 'down', run: () => { pick(); $('sel-save').click(); } },
    ...(isPerson() ? [] : [{ label: 'Share as a link', icon: 'link', run: () => makeShare({ name: '1 photo', paths: [it.path] }, 'pics') }]),
    ...(isPerson() || it.kind === 'video' ? [] : [{ label: 'Show on homepage', icon: 'star', run: () => { pick(); addSelectedToSite(); } }]),
    ...(right && !isPerson() ? [{ label: 'Show in the Vault', run: () => openFolder(it.path.split('/').slice(0, -1).join('/')) }] : []),
    { label: 'Select', icon: 'check', run: pick },
    ...(right && !isPerson() ? [{ label: 'Delete', danger: true, run: () => deleteItem(it, () => photosRemoved([it.path])) }] : []),
  ];
}
// a video's length as on an iPhone: 0:24, 12:05, 1:02:33 (the PC reads it, `dur` in seconds; an older PC sends none)
const lenText = (s) => { s = Math.max(1, Math.round(s)); const h = Math.floor(s / 3600); const m = Math.floor(s / 60) % 60; const p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
const lenWords = (s) => { s = Math.max(1, Math.round(s)); const n = [[Math.floor(s / 3600), 'hour'], [Math.floor(s / 60) % 60, 'minute'], [s % 60, 'second']]; return n.filter(([v]) => v).map(([v, w]) => plural(v, w)).join(' '); };
// A photo's own colours, shown in its tile until the picture has come: four colours the PC read from its corners,
// sent as twelve hex letters (top left, top right, bottom left, bottom right).
const picTint = (c) => (/^[0-9a-f]{12}$/.test(c || '') ? `linear-gradient(45deg, #${c.slice(6, 9)}, transparent 62%), linear-gradient(225deg, #${c.slice(3, 6)}, transparent 62%), linear-gradient(135deg, #${c.slice(0, 3)}, #${c.slice(9, 12)})` : '');
function photoTile(it) {
  const b = document.createElement('button');
  b.className = `ph${selected.has(it.path) ? ' sel' : ''}${it.fav ? ' fav' : ''}`; b.dataset.path = it.path; b._it = it;
  if (it.c) b.style.backgroundImage = picTint(it.c);
  b.setAttribute('aria-label', `${it.kind === 'video' ? 'Video' : 'Photo'}, ${takenLabel(it.taken)}${it.dur ? `, ${lenWords(it.dur)}` : ''}${it.fav ? ', favourite' : ''}`);
  b.innerHTML = (it.kind === 'video' || !it.thumb ? `<span class="ph-vid">${icon(it.kind === 'video' ? 'film' : 'image')}</span>` : '')
    + (it.thumb ? `<img src="${esc(picUrl(it.thumb))}" alt="" loading="lazy" decoding="async">` : '')
    + (it.kind === 'video' && it.dur ? `<span class="ph-len" aria-hidden="true">${lenText(it.dur)}</span>` : it.kind === 'video' ? `<span class="ph-badge"><svg class="ic" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg></span>` : '')
    + `<span class="ph-heart" aria-hidden="true">${icon('heart')}</span>`
    + `<span class="ph-check" aria-hidden="true">${icon('check')}</span>`;
  // Phones (22 Dec 2026): press and hold a photo for a small menu, without opening it first
  if (TOUCHY) holdFor(b, () => {
    if (!selecting) actionSheet(`${it.kind === 'video' ? 'Video' : 'Photo'} · ${takenLabel(it.taken)}`, photoActs(it, b));
  });
  b.addEventListener('click', () => {
    if (selecting) { toggleSelect(it.path, b); return; }
    openLightbox(it, phItems, 'photos'); // videos too: they play in the viewer, not in Videos (Dec 2026)
  });
  return b;
}
// Favourites (23 Dec 2026): the heart in the open photo, press and hold / right-click, and Select. Kept on the PC
// (/api/photos/favourite, the owner's alone), so every device agrees. In Favourites itself a photo the owner takes off leaves the page; with
// the viewer open it waits until that closes, so a slip of the finger can be put right.
let favsLeft = new Set();
function favLeave() { const gone = [...favsLeft]; favsLeft = new Set(); if (gone.length && phSeg === 'favs') photosRemoved(gone); }
function paintFav(paths, on) {
  const set = new Set(paths);
  for (const list of [phItems, lbList]) for (const i of list) if (set.has(i.path)) i.fav = on;
  for (const p of set) { const t = document.querySelector(`#photos-grid .ph[data-path="${CSS.escape(p)}"]`); if (t) { t.classList.toggle('fav', on); if (t._it) t._it.fav = on; t.setAttribute('aria-label', t.getAttribute('aria-label').replace(/, favourite$/, '') + (on ? ', favourite' : '')); } if (on) favsLeft.delete(p); else if (phSeg === 'favs') favsLeft.add(p); }
  if (lbList[lbIndex] && set.has(lbList[lbIndex].path)) lbFavPaint(lbList[lbIndex]);
}
function lbFavPaint(item) {
  const b = $('lb-fav'); b.hidden = isPerson() || typeof item.fav !== 'boolean'; // only what the Gallery listed says whether it is one
  b.classList.toggle('on', !!item.fav); b.setAttribute('aria-pressed', String(!!item.fav)); b.setAttribute('aria-label', item.fav ? 'Take off Favourites' : 'Add to Favourites');
}
async function setFavs(items, on) { // shown at once; put back if the PC did not take it
  const paths = items.filter((i) => !i.fav === on).map((i) => i.path); if (!paths.length) return true;
  try { localStorage.removeItem(`lair.gal.first:${whoKey()}:favs`); } catch {} // the list as last shown is no longer right
  const quiet = $('photo-lightbox').classList.contains('active');
  paintFav(paths, on);
  try { for (let n = 0; n < paths.length; n += 1000) await postJSON('/api/photos/favourite', { paths: paths.slice(n, n + 1000), on }); }
  catch (e) { paintFav(paths, !on); showToast(e.offline ? 'Your PC is asleep, so Favourites cannot change now.' : e.message, 'error'); return false; }
  if (!quiet) { showToast(paths.length === 1 ? (on ? 'Added to Favourites' : 'Taken off Favourites') : `${paths.length.toLocaleString()} ${on ? 'added to' : 'taken off'} Favourites`, on ? 'success' : ''); if (!$('photo-lightbox').classList.contains('active')) favLeave(); }
  return true;
}
function refreshTile(it) {
  const old = document.querySelector(`.ph[data-path="${CSS.escape(it.path)}"]`);
  if (old) old.replaceWith(photoTile(it));
}
function photosRemoved(paths) {
  const gone = new Set(paths);
  phItems = phItems.filter(i => !gone.has(i.path));
  paths.forEach(p => document.querySelector(`.ph[data-path="${CSS.escape(p)}"]`)?.remove());
  document.querySelectorAll('.ph-grid').forEach(g => { if (!g.children.length) { g.previousElementSibling?.remove(); g.remove(); } });
  if (phCounts) for (const p of paths) { const k = /\.(mp4|m4v|mov|webm|mkv|avi)$/i.test(p) ? 'videos' : 'photos'; phCounts[k] = Math.max(0, phCounts[k] - 1); }
  phTotal = Math.max(0, phTotal - paths.length);
  $('photos-sub').textContent = phTotal ? countText() : '';
  paintPhotoFoot();
  if (!phItems.length) $('photos-grid').innerHTML = emptyPhotos();
}

// ---- Jump to: pick a month and the Library starts there (a big library is a long scroll) ----
async function jumpSheet() {
  const body = openSheet('Jump to', '<div id="jump-box"><p class="pk-more soft">Loading…</p></div>');
  const box = body.querySelector('#jump-box');
  let months;
  try { months = (await api(`/api/photos/months?${phQuery()}`)).months || []; }
  catch (e) { box.innerHTML = `<p class="pk-more soft">${esc(e.offline ? 'Your PC is asleep. Photos come back when it is on.' : e.message)}</p>`; return; }
  if (!months.length) { box.innerHTML = '<p class="pk-more soft">No photos yet.</p>'; return; }
  const years = new Map();
  for (const m of months) { const y = m.ym.slice(0, 4) || 'Undated'; if (!years.has(y)) years.set(y, []); years.get(y).push(m); }
  const short = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  box.innerHTML = [...years.entries()].map(([y, list]) => `<p class="q-head">${esc(y)}<span class="soft">${list.reduce((n, m) => n + m.n, 0).toLocaleString()}</span></p>
    <div class="jump-months">${list.map(m => `<button class="btn" data-ym="${esc(m.ym)}">${/^\d{4}-\d{2}$/.test(m.ym) ? esc(short(m.ym)) : 'Undated'}<small>${m.n.toLocaleString()}</small></button>`).join('')}</div>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ym]'); if (!b) return;
    closeSheet(); phFrom = /^\d{4}-\d{2}$/.test(b.dataset.ym) ? b.dataset.ym : '0000-00';
    if (phFrom === months[0].ym) phFrom = ''; // the newest month is simply the top
    loadPhotos(false); window.scrollTo(0, 0);
  });
}

// ---- selecting several ----
function setSelecting(on) {
  selecting = on; selected.clear();
  document.querySelectorAll('.ph.sel').forEach(el => el.classList.remove('sel'));
  $('photos-grid').classList.toggle('selecting', on);
  document.body.classList.toggle('selecting-photos', on);
  $('select-bar').hidden = !on;
  $('photos-select').textContent = on ? 'Cancel' : 'Select';
  $('photos-select').classList.toggle('on', on);
  paintSelectBar();
}
function toggleSelect(p, el) { selected.has(p) ? selected.delete(p) : selected.add(p); el.classList.toggle('sel', selected.has(p)); paintSelectBar(); }
function paintSelectBar() {
  const n = selected.size;
  $('select-count').textContent = n ? `${n} selected` : 'Tap photos to select';
  ['sel-save', 'sel-share', 'sel-fav', 'sel-site', 'sel-delete'].forEach(id => { $(id).disabled = !n; });
  const all = n > 0 && selItems().every((i) => i.fav); $('sel-fav').classList.toggle('on', all); $('sel-fav').title = all ? 'Take off Favourites' : 'Add to Favourites'; $('sel-fav').setAttribute('aria-label', $('sel-fav').title);
}
const selItems = () => phItems.filter(i => selected.has(i.path));
async function deleteSelected() {
  const items = selItems(); if (!items.length) return;
  if (!(await showConfirm(`Delete ${items.length} ${items.length === 1 ? 'item' : 'items'}?`, 'They move to the recycle bin on your PC and are emptied after 30 days.', 'Delete'))) return;
  const done = [];
  let why = '';
  for (const it of items) { try { await postJSON('/api/drive/delete', { path: it.path }); done.push(it.path); } catch (e) { why = e.message; } }
  photosRemoved(done); setSelecting(false);
  showToast(done.length === items.length ? 'Moved to the recycle bin' : `${done.length} of ${items.length} deleted. ${why}`, done.length === items.length ? 'success' : 'error');
}

// ---- Homepage: the photos shown on ibadhasan.com ----
// They live in the always-on helper, so this works with the PC off. Photos added from this phone
// are shrunk here first (long side 1400 px), so only a light copy goes up and the original stays put.
// The order they hang in is arranged by hand: drag a photo with a mouse, or press and hold it and then drag on a touch
// screen. The others make room; letting go saves the order in the helper, which hands the homepage that order.
function siteSort(grid) {
  if (grid._sort) return; grid._sort = true;
  let drag = null; let timer = 0; let hx = 0; let hy = 0; let raf = 0;
  const tiles = () => [...grid.querySelectorAll('.ph')];
  const spot = (t) => (t.offsetParent === grid ? [t.offsetLeft, t.offsetTop] : [t.offsetLeft - grid.offsetLeft, t.offsetTop - grid.offsetTop]); // where it sits in the grid, whatever is moving
  const scroller = () => { for (let n = grid.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 4) return n; } return document.scrollingElement; };
  const place = () => { const g = grid.getBoundingClientRect(); const [l, t] = spot(drag.el); drag.el.style.transform = `translate(${drag.x - drag.dx - g.left - l}px, ${drag.y - drag.dy - g.top - t}px) scale(1.06)`; };
  const start = (el, x, y) => {
    const r = el.getBoundingClientRect();
    drag = { el, x, y, dx: x - r.left, dy: y - r.top, was: tiles().map((t) => t.dataset.id).join('|'), box: scroller() };
    el.classList.add('ph-carry'); grid.classList.add('ph-sorting'); haptic('hold'); place();
    const step = () => { // near the top or bottom of the screen the page moves along
      if (!drag) return;
      const edge = Math.min(110, innerHeight * 0.16); const v = drag.y < edge ? -(edge - drag.y) : drag.y > innerHeight - edge ? drag.y - (innerHeight - edge) : 0;
      if (v) { const before = drag.box.scrollTop; drag.box.scrollTop += Math.round(v * 0.16); if (drag.box.scrollTop !== before) move(drag.x, drag.y); }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  const move = (x, y) => {
    drag.x = x; drag.y = y;
    const g = grid.getBoundingClientRect(); const px = x - g.left; const py = y - g.top; const list = tiles();
    const over = list.find((t) => { if (t === drag.el) return false; const [l, tp] = spot(t); return px >= l && px < l + t.offsetWidth && py >= tp && py < tp + t.offsetHeight; });
    if (over) {
      const rest = list.filter((t) => t !== drag.el); const at = new Map(rest.map((t) => [t, spot(t)]));
      grid.insertBefore(drag.el, list.indexOf(drag.el) < list.indexOf(over) ? over.nextSibling : over);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const t of rest) { const [l0, t0] = at.get(t); const [l1, t1] = spot(t); if (l0 !== l1 || t0 !== t1) t.animate([{ transform: `translate(${l0 - l1}px, ${t0 - t1}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
      haptic('pick');
    }
    place();
  };
  const end = (keep) => {
    if (!drag) return; cancelAnimationFrame(raf);
    const d = drag; drag = null;
    d.el.classList.remove('ph-carry'); grid.classList.remove('ph-sorting'); d.el.style.transform = '';
    const ids = tiles().map((t) => t.dataset.id);
    if (ids.join('|') === d.was) return;
    if (!keep) { loadSitePhotos(); return; }
    edgeJSON('PUT', '/exhibition/order', { ids }).then(() => showToast('The homepage shows them in this order now', 'success')).catch((e) => { showToast(e.message, 'error'); loadSitePhotos(); });
  };
  const tileAt = (e) => (tiles().length > 1 ? e.target.closest('.ph') : null);
  const eat = () => { const stop = (c) => { c.stopPropagation(); c.preventDefault(); }; grid.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => grid.removeEventListener('click', stop, { capture: true }), 300); }; // the click a drag ends in
  grid.addEventListener('touchstart', (e) => {
    clearTimeout(timer); timer = 0; const t = e.touches.length === 1 ? tileAt(e) : null; if (!t) return;
    hx = e.touches[0].clientX; hy = e.touches[0].clientY;
    timer = setTimeout(() => { timer = 0; start(t, hx, hy); }, 380);
  }, { passive: true });
  grid.addEventListener('touchmove', (e) => {
    if (drag) { if (e.cancelable) e.preventDefault(); move(e.touches[0].clientX, e.touches[0].clientY); return; }
    if (timer && (Math.abs(e.touches[0].clientX - hx) > 8 || Math.abs(e.touches[0].clientY - hy) > 8)) { clearTimeout(timer); timer = 0; }
  }, { passive: false });
  grid.addEventListener('touchend', (e) => { clearTimeout(timer); timer = 0; if (drag) { if (e.cancelable) e.preventDefault(); eat(); end(true); } });
  grid.addEventListener('touchcancel', () => { clearTimeout(timer); timer = 0; end(false); });
  grid.addEventListener('contextmenu', (e) => { if (drag || (e.pointerType === 'touch' && tileAt(e))) e.preventDefault(); });
  grid.addEventListener('dragstart', (e) => e.preventDefault());
  grid.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return; const t = tileAt(e); if (!t) return;
    const x1 = e.clientX; const y1 = e.clientY; let moved = false;
    const mv = (m) => { if (!moved && Math.hypot(m.clientX - x1, m.clientY - y1) > 6) { moved = true; start(t, x1, y1); } if (moved) { m.preventDefault(); move(m.clientX, m.clientY); } };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) { eat(); end(true); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
const sitePhotoUrl = (it) => `${EDGE}/public/photo/${encodeURIComponent(it.id)}?v=${it.added}`;
async function loadSitePhotos() {
  const grid = $('site-grid');
  grid.innerHTML = shape('grid', 'Loading…', 'ph-empty');
  let items;
  try { items = (await edge('/exhibition')).items || []; }
  catch (e) { grid.innerHTML = `<p class="ph-empty">${esc(e.message)}</p>`; return; }
  exhibitionCache = Promise.resolve(new Set(items.map(i => i.id)));
  $('photos-sub').textContent = items.length ? `${items.length} on ibadhasan.com · tap one to take it off${items.length > 1 ? (matchMedia('(pointer: coarse)').matches ? ' · press and hold, then drag, to arrange' : ' · drag to arrange') : ''}` : '';
  if (!items.length) { grid.innerHTML = `<div class="ph-empty"><span class="tile-icon amber">${icon('star')}</span><strong>Nothing on the homepage yet</strong>Add photos from this phone, or pick some in Library with Select and the star.</div>`; return; }
  grid.innerHTML = '';
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'ph'; b.dataset.id = it.id; b.setAttribute('aria-label', `Homepage photo, ${it.date || ''}`);
    b.innerHTML = `<img src="${esc(sitePhotoUrl(it))}" alt="" loading="lazy" decoding="async">`;
    b.addEventListener('click', () => actionSheet(it.date || 'Homepage photo', [
      { label: 'Take off the homepage', icon: 'x', danger: true, run: async () => {
        try { await edge(`/exhibition/${encodeURIComponent(it.id)}`, { method: 'DELETE' }); exhibitionCache = null; showToast('Removed from the homepage'); loadSitePhotos(); }
        catch (e) { showToast(e.message, 'error'); }
      } },
    ]));
    grid.appendChild(b);
  }
  siteSort(grid);
}
async function shrinkForSite(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!img) throw new Error(`${file.name} isn't a photo this browser can read.`);
  for (const side of [1400, 1100, 800]) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84)); // Safari can't make webp
    if (blob && blob.size < 1_800_000) { img.close?.(); return blob; }
  }
  img.close?.();
  throw new Error(`${file.name} is too big for the homepage.`);
}
async function uploadToSite(files) {
  files = files.filter(f => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
  if (!files.length) return;
  const btn = $('site-add'); btn.disabled = true;
  let done = 0; const failed = [];
  for (const f of files) {
    btn.lastChild.textContent = `Adding ${done + failed.length + 1} of ${files.length}…`;
    try {
      const blob = await shrinkForSite(f);
      const date = new Date(f.lastModified || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: tz });
      const id = `phone-${Date.now().toString(36)}-${f.name}`.slice(0, 200);
      await edge(`/exhibition?name=${encodeURIComponent(id)}&date=${encodeURIComponent(date)}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
      done++;
    } catch (e) { failed.push(e.message); }
  }
  btn.disabled = false; btn.lastChild.textContent = 'Add from this phone';
  exhibitionCache = null;
  if (failed.length) showToast(done ? `${done} added, ${failed.length} didn't go: ${failed[0]}` : failed[0], 'error');
  else showToast(done === 1 ? 'On the homepage now' : `${done} photos on the homepage now`, 'success');
  if (phSeg === 'site') loadSitePhotos();
}
async function addSelectedToSite() {
  const items = selItems().filter(i => i.kind === 'image'); if (!items.length) return showToast('Only photos can go on the homepage.', 'error');
  let done = 0; let err = null;
  for (const it of items) { try { await postJSON('/api/exhibition/add', { path: it.path }); done++; } catch (e) { err = e; } }
  exhibitionCache = null; setSelecting(false);
  if (err && !done) return showToast(err.offline ? 'Your PC needs to be on for this. Or use Homepage › Add from this phone.' : err.message, 'error');
  showToast(err ? `${done} of ${items.length} on the homepage` : `${done === 1 ? 'It\'s' : `${done} photos are`} on the homepage now`, err ? 'error' : 'success');
}


// ---- On this day ----
async function loadMemories() {
  let data;
  try { data = await api('/api/photos/memories'); } catch { $('home-memories').hidden = true; return; }
  data.items = Array.isArray(data.items) ? data.items : []; data.years = Array.isArray(data.years) ? data.years : [];
  const has = data.items.length > 0;
  const yrNow = Number(new Date().toLocaleDateString('en-CA', { timeZone: tz }).slice(0, 4));
  const sub = data.years.map(y => { const n = yrNow - Number(y); return n === 1 ? '1 year ago' : `${n} years ago`; }).slice(0, 3).join(' · ');
  for (const pre of ['home']) { // the Gallery's own strip was taken out (13 Dec 2026: it was in the way)
    const card = $(`${pre}-memories`);
    card.hidden = !has;
    if (!has) continue;
    $(`${pre}-memories-sub`).textContent = sub;
    const strip = $(`${pre}-memories-strip`); strip.innerHTML = '';
    data.items.slice(0, 12).forEach(it => {
      const b = document.createElement('button'); b.className = 'mem'; b.setAttribute('aria-label', `Photo from ${takenLabel(it.taken)}`);
      b.innerHTML = `<img src="${esc(picUrl(it.thumb))}" alt="" loading="lazy"><span>${esc(it.taken.slice(0, 4))}</span>`;
      b.addEventListener('click', () => openLightbox(it, data.items, 'photos'));
      strip.appendChild(b);
    });
  }
}

// ---- Back up from this phone (only when you tap it) ----
let backupRun = null;
async function startBackup(files) {
  if (!files.length) return;
  let have = [];
  try { have = (await postJSON('/api/photos/backup/check', { files: files.map(f => ({ name: f.name, size: f.size })) })).have; }
  catch (e) { return showToast(e.offline ? 'Your PC needs to be on to back up.' : e.message, 'error'); }
  const fresh = files.filter((f, i) => !have[i]);
  const skipped = files.length - fresh.length;
  if (!fresh.length) return showToast(files.length === 1 ? 'That one is already backed up.' : `All ${files.length} are already backed up.`, 'success');
  backupRun = { skipped, items: fresh.length };
  showToast(`Backing up ${fresh.length} ${fresh.length === 1 ? 'item' : 'items'}${skipped ? ` (${skipped} already there)` : ''}`);
  queueUploads(fresh, BACKUP);
}
function backupFinished() {
  if (!backupRun) return;
  const mine = uploads.filter(u => u.dir === BACKUP);
  if (mine.some(u => u.state === 'waiting' || u.state === 'sending' || u.state === 'retry')) return;
  const ok = mine.filter(u => u.state === 'done' && !u.duplicate).length;
  const dup = mine.filter(u => u.duplicate).length + backupRun.skipped;
  const failed = mine.filter(u => u.state === 'error').length;
  showToast(`Backed up ${ok}${dup ? ` · ${dup} already there` : ''}${failed ? ` · ${failed} failed` : ''}`, failed ? 'error' : 'success');
  for (let i = uploads.length - 1; i >= 0; i--) if (uploads[i].dir === BACKUP && uploads[i].state !== 'error') uploads.splice(i, 1);
  backupRun = null;
  if (current === 'photos' && phSeg === 'all') loadPhotos(false);
}

// ================= CLIPBOARD =================
// Text and links the owner passes between the owner's devices: put it in on the phone, pick it up on the PC.
// Kept in the always-on helper (owner only), so it works with the PC off. Newest first, the last 40.
let clips = [];
document.addEventListener('lair-outbox', () => { clips = store.get('lair.clip') || clips; }); // offline changes went up: the merged list
// a copy stays on this device so the sheet fills at once (Dec 2026: it said Loading… for a moment on the owner's work laptop)
async function loadClips() { const d = await edge('/data/clipboard'); clips = outApply('clipboard', d.value?.items).filter(c => c && typeof c.text === 'string'); store.set('lair.clip', clips); }
// one change to the Clipboard (with no connection it is kept here and sent later: docChange)
async function changeClips(change) {
  clips = await docChange('clipboard', clips, (list) => {
    const next = change(list.filter(c => c && typeof c.text === 'string')).slice(0, 40);
    while (next.length > 1 && new Blob([JSON.stringify(next)]).size > 90_000) next.pop(); // the helper takes up to 100 KB
    return next;
  }, 40);
  store.set('lair.clip', clips);
}
const linkify = (text) => esc(text).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
function clipSheet() {
  const body = openSheet('Clipboard', `<p class="soft clip-note">Put text or a link here on one device, and it is here on your others.</p>
    <textarea id="clip-text" rows="3" maxlength="20000" placeholder="Type or paste here" aria-label="Text to keep"></textarea>
    <div class="clip-actions">${navigator.clipboard?.readText ? `<button class="btn" id="clip-paste">${icon('doc')}Paste</button>` : ''}<button class="btn btn-primary" id="clip-add">${icon('plus')}Add</button></div>
    <div class="clip-list" id="clip-list"><p class="pk-more soft">Loading…</p></div>`);
  const box = body.querySelector('#clip-list'); const input = body.querySelector('#clip-text'); const add = body.querySelector('#clip-add');
  const paint = () => {
    box.innerHTML = clips.length ? clips.map((c, i) => `<div class="clip">
        <div class="clip-text">${linkify(c.text.length > 600 ? `${c.text.slice(0, 600)}…` : c.text)}</div>
        <div class="clip-foot"><span class="soft">${esc(ago(c.at || 0))}${c.text.length > 600 ? ` · ${c.text.length.toLocaleString()} characters` : ''}</span>
          <button class="btn" data-copy="${i}">Copy</button><button class="btn danger-text" data-drop="${i}" aria-label="Remove">${icon('x')}</button></div>
      </div>`).join('') + (clips.length > 1 ? '<button class="link-btn" data-clear="1">Remove everything</button>' : '')
      : '<p class="pk-more soft">Nothing here yet.</p>';
  };
  const fail = (e) => showToast(e.message, 'error');
  input.value = draftGet('clip'); input.addEventListener('input', () => draftSet('clip', input.value));
  const kept = store.get('lair.clip', null);
  if (Array.isArray(kept)) { clips = kept.filter(c => c && typeof c.text === 'string'); paint(); }
  loadClips().then(paint).catch((e) => { if (!Array.isArray(kept)) box.innerHTML = `<p class="pk-more soft">${esc(e.message)}</p>`; else showToast(e.message, 'error'); });
  body.querySelector('#clip-paste')?.addEventListener('click', async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { input.value = t; draftSet('clip', t); } else showToast('Nothing to paste.'); }
    catch { showToast('This browser did not allow it. Press and hold in the box, then Paste.'); input.focus(); }
  });
  add.addEventListener('click', async () => {
    const text = input.value.trim().slice(0, 20000); if (!text) return input.focus();
    add.disabled = true;
    try {
      const mine = { id: newId().slice(0, 12), text, at: Date.now() };
      await changeClips((list) => [mine, ...list.filter(c => c.text !== text)]); // on the newest list, so another device's note is not lost
      input.value = ''; draftSet('clip', ''); paint(); if (!outAll().clipboard) showToast('Kept. Open Clipboard on your other device.', 'success');
    } catch (e) { fail(e); }
    add.disabled = false;
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy],[data-drop],[data-clear]'); if (!b) return;
    if (b.dataset.copy !== undefined) { const c = clips[Number(b.dataset.copy)]; if (c) { try { await navigator.clipboard.writeText(c.text); showToast('Copied', 'success'); } catch { showToast('Press and hold the text to copy it.'); } } return; }
    if (b.dataset.clear && !(await showConfirm('Remove everything from the Clipboard?', 'It goes from all your devices.', 'Remove'))) return;
    try {
      const gone = b.dataset.clear ? null : clips[Number(b.dataset.drop)];
      await changeClips((list) => (gone ? list.filter(c => c.id !== gone.id) : []));
      paint();
    } catch (err) { fail(err); }
  });
}

// ================= THE LAIR AS AN APP, AND PASTING =================
// The browser says when The Lair can be installed as an app of its own: a window without the browser's bars and an
// icon on the taskbar. It is offered in Search and in Settings › This device; nothing is shown by itself.
let installAsk = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installAsk = e; });
window.addEventListener('appinstalled', () => { installAsk = null; showToast('The Lair is installed as an app on this device.', 'success'); });
window.lairInstall = Object.assign(async () => {
  const e = installAsk; if (!e) return false;
  installAsk = null; e.prompt(); const c = await e.userChoice.catch(() => null); return c?.outcome === 'accepted';
}, { ready: () => !!installAsk });

// Ctrl+V with a picture (a screenshot just taken) or with files copied on the computer: into the open Vault folder;
// into the open chat (pictures, asked first); with the Clipboard open, into Vault › Files › Clipboard with a line
// there that says so (the Clipboard itself keeps words only).
const pasteName = (f) => {
  if (!/^image\.\w+$/i.test(f.name)) return f;
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return new File([f], `Screenshot ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${f.name.split('.').pop().toLowerCase()}`, { type: f.type, lastModified: Date.now() });
};
document.addEventListener('paste', async (e) => {
  if (current === 'mood') return; // the Moodboard takes what is pasted on it (js/mood.js)
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length || document.body.classList.contains('signed-out') || document.body.classList.contains('auth-pending')) return;
  const field = e.target?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]');
  if (field && e.clipboardData.getData('text/plain')) return; // words were copied too (a table, a document): they go into the box as usual
  const pics = files.filter((f) => f.type.startsWith('image/')).map(pasteName);
  const sheetOpen = $('sheet')?.classList.contains('active');
  if (sheetOpen && $('clip-text')) {
    if (!pics.length || isPerson()) return;
    e.preventDefault();
    try { await postJSON('/api/drive/mkdir', { path: 'Files', name: 'Clipboard' }); }
    catch (err) { if (err.status !== 409) return showToast(err.offline ? 'The PC is not answering, so the picture could not be kept. Words still work.' : err.message, 'error'); }
    queueUploads(pics, 'Files/Clipboard');
    try {
      const lines = pics.map((f) => ({ id: newId().slice(0, 12), text: `Picture in the Vault: Files › Clipboard › ${safeName(f.name)}`, at: Date.now() }));
      await changeClips((list) => [...lines, ...list]);
      if ($('sheet')?.classList.contains('active') && $('clip-text')) clipSheet();
    } catch (err) { showToast(err.message, 'error'); }
    return;
  }
  if (sheetOpen || document.querySelector('.overlay.active')) return; // something is open over the page: leave it be
  if (current === 'comms') {
    const c = pics.length && commsMod?.dropAt($('cm-chat')); if (!c) return;
    e.preventDefault();
    if (await showConfirm(pics.length > 1 ? `Send these ${pics.length} pictures to ${c.name}?` : `Send this picture to ${c.name}?`, 'Pasted on this device.', 'Send')) commsMod.sendPictures(pics, c.room);
    return;
  }
  if (current === 'vault') {
    e.preventDefault();
    if (!drivePath) return showToast('Open a folder first, then paste.');
    if (driveReadOnly) return showToast('This folder is look-only, so nothing can be pasted here.');
    const list = files.map(pasteName); queueUploads(list, drivePath);
    showToast(list.length > 1 ? `Pasting ${list.length} files here` : `Pasting ${list[0].name}`);
    return;
  }
  if (pics.length && !field) showToast('Open a Vault folder or a chat, then paste the picture there.');
});

// ================= SAVE FROM LINK (Watchables) =================
// 20 Dec 2026: everyone with Watchables may use it (a person sees their own links), and a choice of what to
// keep: the video (1080p or 720p, MP4) or only its sound (MP3 or M4A, which lands in Music › From links).
const GRAB_KINDS = [['mp4', 'Video', 'MP4, up to 1080p'], ['mp4-720', 'Video 720p', 'MP4, smaller'], ['mp3', 'MP3', 'sound only'], ['m4a', 'M4A', 'sound only, as the site has it']];
// The owner pastes a link to a video page; the owner's PC fetches it into Movies › Downloads (lair-server grab.js) and it shows in Videos.
// The list is asked for every 2 s while this panel is open and something is moving, every 15 s while it is closed, never when nothing is.
let grabTimer = 0, grabOpen = false, grabJobs = [], grabSong = false;   // grabSong: the panel was opened from Music, sound only
const grabMoving = () => grabJobs.some(j => j.status === 'queued' || j.status === 'running');
function grabSchedule() {
  clearTimeout(grabTimer);
  if (!grabMoving() || document.visibilityState === 'hidden') return;
  grabTimer = setTimeout(grabPoll, grabOpen ? 2000 : 15000);
}
async function grabPoll() {
  let d;
  try { d = await api('/api/grab'); } catch (e) { if (grabOpen) grabPaint(null, e.message); grabSchedule(); return; }
  const was = new Map(grabJobs.map(j => [j.id, j.status]));
  grabJobs = d.jobs || [];
  const fresh = grabJobs.filter(j => j.status === 'done' && was.has(j.id) && was.get(j.id) !== 'done');
  if (fresh.length) { showToast(fresh.length === 1 ? `Saved: ${fresh[0].name}` : `${fresh.length} saved`, 'success'); if (fresh.some(j => !j.sound)) loadVideos(); if (fresh.some(j => j.sound)) music?.reload?.(); }
  if (grabOpen) grabPaint(d);
  grabSchedule();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && grabMoving()) grabPoll(); });
function grabPaint(d, err) {
  const box = $('grab-list'); if (!box) return;
  if (d) {
    const note = $('grab-ready');
    note.hidden = d.ready && d.ffmpeg;
    note.innerHTML = !d.ready ? '<strong>yt-dlp is not on your PC yet.</strong> On the PC, run <code>winget install yt-dlp.yt-dlp</code>, then try again.'
      : 'FFmpeg is not on your PC, so most videos come in at up to 720p. On the PC, run <code>winget install Gyan.FFmpeg</code> for 1080p.';
    $('grab-go').disabled = !d.ready;
    if (grabSong && d.ready && !d.ffmpeg) { note.hidden = false; note.innerHTML = '<strong>FFmpeg is not on your PC, and keeping only the sound needs it.</strong> On the PC, run <code>winget install Gyan.FFmpeg</code>, then try again.'; $('grab-go').disabled = true; }
    const kinds = $('grab-kinds'); if (kinds) { kinds.hidden = !d.kinds; kinds.querySelectorAll('[data-as]').forEach(b => { const off = /^m/.test(b.dataset.as) && b.dataset.as !== 'mp4' && b.dataset.as !== 'mp4-720' && !d.ffmpeg; b.disabled = off; if (off && b.classList.contains('on')) { b.classList.remove('on'); kinds.querySelector('[data-as="mp4"]')?.classList.add('on'); } }); }
  }
  if (err && !grabJobs.length) { box.innerHTML = `<p class="pk-more soft">${esc(err)}</p>`; return; }
  // a playlist's items show as one row: its name, how many are saved, one bar for all of it (20 Dec 2026)
  const lists = new Map(); grabJobs.forEach(j => { if (j.lid) { if (!lists.has(j.lid)) lists.set(j.lid, []); lists.get(j.lid).push(j); } });
  const listRow = (set) => {
    const j = set[0], of = j.of || set.length, done = set.filter(x => x.status === 'done').length, bad = set.filter(x => x.status === 'error').length;
    const now = set.find(x => x.status === 'running'), moving = set.some(x => x.status === 'queued' || x.status === 'running');
    const where = `${j.sound ? 'Music' : 'Watchables'} › ${j.sound ? 'From links' : 'Youtubed'}${j.sound ? ` › ${j.list}` : ''}`;
    const label = moving ? `${done} of ${of} saved${bad ? `, ${bad} could not be` : ''}${now ? ` · now: ${now.title || now.name || 'the next one'}` : ''}` : `${done} of ${of} saved in ${where}${bad ? ` · ${bad} could not be saved` : ''}`;
    const tag = [j.as && j.as !== 'mp4' ? (GRAB_KINDS.find(k => k[0] === j.as) || [])[1] : '', j.by ? `by ${j.by}` : ''].filter(Boolean).join(' · ');
    return `<div class="up-row grab-row ${moving ? '' : done ? 'done' : 'failed'}">
      <div class="up-text"><span class="up-name">${esc(j.list || 'Playlist')}</span><span>${esc(label)}${tag ? ` · ${esc(tag)}` : ''}</span></div>
      ${moving ? `<div class="bar"><div class="bar-fill" style="width:${Math.max(2, (done + bad + (now ? (now.pct || 0) / 100 : 0)) / of * 100)}%"></div></div>` : ''}
      <button class="btn${moving ? ' danger-text' : ''}" data-grab-list="${esc(j.lid)}" data-moving="${moving ? 1 : ''}" aria-label="${moving ? 'Cancel the rest' : 'Take off the list'}">${moving ? 'Cancel' : icon('x')}</button>
    </div>`;
  };
  const shown = new Set();
  const jobs = grabSong ? grabJobs.filter(j => j.sound || j.as === 'mp3' || j.as === 'm4a') : grabJobs;   // from Music: songs only
  box.innerHTML = jobs.length ? jobs.map(j => {
    if (j.lid) { if (shown.has(j.lid)) return ''; shown.add(j.lid); return listRow(lists.get(j.lid)); }
    if (j.all && (j.status === 'queued' || j.status === 'running')) j = { ...j, title: 'Reading the playlist…' };
    const label = j.status === 'queued' ? 'Waiting…'
      : j.status === 'running' ? j.all ? 'Looking at what is in it' : `${Math.round(j.pct || 0)}%${j.size ? ` of ${esc(j.size)}` : ''}${j.eta && j.eta !== 'Unknown' ? ` · ${esc(j.eta)} left` : ''}`
      : j.status === 'done' ? `${j.sound ? 'Saved in Music › From links' : 'Saved in Watchables › Youtubed'} · ${esc(ago(j.done || 0))}` : esc(j.error || 'Could not save it.');
    const tag = [j.as && j.as !== 'mp4' ? (GRAB_KINDS.find(k => k[0] === j.as) || [])[1] : '', j.by ? `by ${j.by}` : ''].filter(Boolean).join(' · ');
    return `<div class="up-row grab-row ${j.status === 'done' ? 'done' : j.status === 'error' ? 'failed' : ''}">
      <div class="up-text"><span class="up-name">${esc(j.name || j.title || j.url)}</span><span>${label}${tag ? ` · ${esc(tag)}` : ''}</span></div>
      ${j.status === 'running' || j.status === 'queued' ? `<div class="bar"><div class="bar-fill" style="width:${Math.max(2, j.pct || 0)}%"></div></div>` : ''}
      <button class="btn${j.status === 'done' ? '' : ' danger-text'}" data-grab="${esc(j.id)}" aria-label="${j.status === 'running' || j.status === 'queued' ? 'Cancel' : 'Take off the list'}">${j.status === 'running' || j.status === 'queued' ? 'Cancel' : icon('x')}</button>
    </div>`;
  }).join('') : `<p class="pk-more soft">${grabSong ? 'No songs saved from links yet.' : 'Nothing Youtubed yet.'}</p>`;
}
// From Music (24 Dec 2026): the same panel with sound only (MP3 or M4A), its own remembered choice, and only songs in its list.
function grabSheet(opts) {
  grabSong = !!(opts && opts.song);
  const KINDS = grabSong ? GRAB_KINDS.filter(k => k[0] === 'mp3' || k[0] === 'm4a') : GRAB_KINDS;
  const asKey = grabSong ? 'lair.grab.sound' : 'lair.grab.as'; const asFirst = grabSong ? 'mp3' : 'mp4';
  const body = openSheet(grabSong ? 'Get a song' : 'Youtubed', `<p class="soft clip-note">${grabSong ? `Search YouTube for a song, or paste a link to it. ${isPerson() ? 'The' : 'Your'} PC keeps only the sound, gives it its name, artist and cover when it can find them, and it shows in Songs. Only while the PC is on.` : `Search YouTube, or paste a link to a video page, and pick what to keep. A video shows in Watchables › Youtubed, sound goes into Music. Saved on ${isPerson() ? 'the' : 'your'} PC, only while it is on.`}</p>
    <p class="soft clip-note grab-ready" id="grab-ready" hidden></p>
    <textarea id="grab-url" rows="2" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${grabSong ? 'A song or artist, or a link (several links: one on each line)' : 'Search YouTube, or paste a link (several links: one on each line)'}" aria-label="Search YouTube, or a link to the video, or several links, one on each line"></textarea>
    <div class="grab-kinds" id="grab-kinds" role="group" aria-label="Keep as" hidden>${KINDS.map(([k, n, t]) => `<button type="button" class="pill-btn${k === (KINDS.some(x => x[0] === localStorage.getItem(asKey)) ? localStorage.getItem(asKey) : asFirst) ? ' on' : ''}" data-as="${k}" title="${t}">${n}</button>`).join('')}</div>
    <label class="grab-all"><input type="checkbox" id="grab-all"> <span>The whole playlist or album behind the link (up to 200)</span></label>
    <div class="clip-actions">${navigator.clipboard?.readText ? `<button class="btn" id="grab-paste">${icon('doc')}Paste</button>` : ''}<button class="btn btn-primary" id="grab-go">${icon('cloudup')}<span id="grab-go-t">Save</span></button></div>
    <div class="cm-v-hits grab-hits" id="grab-hits" aria-live="polite" hidden></div>
    <div class="clip-list" id="grab-list"><p class="pk-more soft">Loading…</p></div>`);
  grabOpen = true;
  const input = body.querySelector('#grab-url'), go = body.querySelector('#grab-go');
  onSheetClose(() => { grabOpen = false; grabSchedule(); });             // also on Escape (Dec 2026: Escape left the fast check running)
  grabPoll();
  body.querySelector('#grab-kinds').addEventListener('click', (e) => { const b = e.target.closest('[data-as]'); if (!b || b.disabled) return; body.querySelectorAll('#grab-kinds .on').forEach(x => x.classList.remove('on')); b.classList.add('on'); try { localStorage.setItem(asKey, b.dataset.as); } catch {} });
  body.querySelector('#grab-paste')?.addEventListener('click', async () => {
    try { const t = (await navigator.clipboard.readText() || '').trim(); if (t) input.value = input.value.trim() ? `${input.value.trim()}\n${t}` : t; else showToast('Nothing to paste.'); } // a second paste adds a line
    catch { showToast('This browser did not allow it. Press and hold in the box, then Paste.'); input.focus(); }
  });
  // Search (20 Dec 2026): words that are not a link are
  // looked up on YouTube by the PC (/api/grab/find, the same search the Lounge uses); Save on a result keeps it as chosen above.
  const hits = body.querySelector('#grab-hits'); const goT = body.querySelector('#grab-go-t'); let found = []; let askN = 0;
  const isLinks = (t) => /(^|\s)(https?:\/\/|www\.)\S|(^|\s)[\w-]+(\.[\w-]+)+\/\S*/i.test(t);
  const clock = (s) => { const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  const label = () => { const t = input.value.trim(); goT.textContent = t && !isLinks(t) ? 'Search' : 'Save'; };
  input.addEventListener('input', label);
  const find = async (q) => {
    const n = ++askN; hits.hidden = false; hits.innerHTML = '<p class="soft cm-v-hn">Searching YouTube…</p>'; go.disabled = true;
    try {
      const d = await api(`/api/grab/find?q=${encodeURIComponent(q.slice(0, 100))}`); if (n !== askN || !hits.isConnected) return;
      found = (d.items || []).filter(h => /^[\w-]{11}$/.test(String(h.id || '')));
      hits.innerHTML = found.length ? `<div class="cm-v-hh"><span class="soft">From YouTube</span><button type="button" class="cm-v-qx" data-hit-shut aria-label="Close the results" title="Close the results">${icon('x')}</button></div>` + found.map(h => `<div class="cm-v-hit"><span class="cm-v-hp"><img src="https://i.ytimg.com/vi/${esc(h.id)}/mqdefault.jpg" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">${h.secs ? `<span class="cm-v-hd">${clock(Number(h.secs) || 0)}</span>` : ''}</span><span class="cm-v-ht"><b>${esc(h.title || 'A video')}</b><span class="soft">${esc(h.by || '')}</span></span><span class="cm-v-hb"><button type="button" class="btn btn-primary" data-hit="${esc(h.id)}">Save</button></span></div>`).join('') : '<p class="soft cm-v-hn">Nothing found for that.</p>';
    } catch (e) { if (n === askN && hits.isConnected) hits.innerHTML = `<p class="soft cm-v-hn">${esc(e.offline ? `${isPerson() ? 'The' : 'Your'} PC is asleep, so it cannot search.` : e.message)}</p>`; }
    finally { if (go.isConnected) go.disabled = false; }
  };
  hits.addEventListener('click', async (e) => {
    if (e.target.closest('[data-hit-shut]')) { askN++; hits.hidden = true; hits.innerHTML = ''; return; }
    const b = e.target.closest('[data-hit]'); if (!b || b.disabled) return;
    const as = body.querySelector('#grab-kinds:not([hidden]) .on')?.dataset.as || asFirst;
    b.disabled = true; b.textContent = 'Saving…';
    try { const d = await postJSON('/api/grab', { url: `https://www.youtube.com/watch?v=${b.dataset.hit}`, as }); b.innerHTML = `${icon('check')}${d.already ? 'Already there' : (GRAB_KINDS.find(k => k[0] === as) || [])[1] || 'Saved'}`; b.classList.remove('btn-primary'); grabPoll(); }
    catch (err) { b.disabled = false; b.textContent = 'Save'; showToast(err.message, 'error'); }
  });
  const send = async () => {
    { const t = input.value.trim(); if (t && !isLinks(t)) return find(t.replace(/\s+/g, ' ')); }
    // several links at once (20 Dec 2026): one on each line, or with spaces between; they wait in line on the PC
    const urls = [...new Set(input.value.split(/\s+/).map(s => s.trim()).filter(Boolean))]; if (!urls.length) return input.focus();
    const as = body.querySelector('#grab-kinds:not([hidden]) .on')?.dataset.as || asFirst;
    const all = !!body.querySelector('#grab-all')?.checked;
    if (all && urls.length > 1) { showToast('One playlist link at a time.'); return; }
    go.disabled = true; const left = []; let ok = 0; let dup = 0; let why = '';
    for (const url of urls) {
      try { const r = await postJSON('/api/grab', all ? { url, as, all: true } : { url, as }); if (r.already) dup++; else ok++; }
      catch (e) { left.push(url); why = e.message; }
    }
    input.value = left.join('\n');
    if (all && ok) { showToast(`${isPerson() ? 'The' : 'Your'} PC is reading the playlist. Every item is then saved one after another.`, 'success'); body.querySelector('#grab-all').checked = false; }
    else if (ok || dup) showToast(urls.length === 1 ? (dup ? 'That link is already being saved.' : `${isPerson() ? 'The' : 'Your'} PC is saving it. You can close this.`) : `${ok} link${ok === 1 ? '' : 's'} waiting to be saved${dup ? `, ${dup} already there` : ''}${left.length ? `, ${left.length} not taken` : ''}.`, 'success');
    if (left.length && !(ok || dup)) showToast(why, 'error'); else if (left.length) showToast(`Not taken: ${why}`, 'error');
    await grabPoll();
    go.disabled = false;
  };
  go.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !input.value.includes('\n'))) { e.preventDefault(); send(); } });
  body.querySelector('#grab-list').addEventListener('click', async (e) => {
    const lb = e.target.closest('[data-grab-list]');
    if (lb) {
      if (lb.dataset.moving && !(await showConfirm('Stop saving this playlist?', 'What is already saved stays. The rest is not fetched.', 'Stop'))) return;
      try { await postJSON('/api/grab/cancel', { lid: lb.dataset.grabList }); await grabPoll(); } catch (err) { showToast(err.message, 'error'); }
      return;
    }
    const b = e.target.closest('[data-grab]'); if (!b) return;
    const j = grabJobs.find(x => x.id === b.dataset.grab);
    if (j && j.status === 'running' && !(await showConfirm('Stop saving this?', 'What was fetched so far is thrown away.', 'Stop'))) return;
    try { await postJSON('/api/grab/cancel', { id: b.dataset.grab }); await grabPoll(); } catch (err) { showToast(err.message, 'error'); }
  });
}

// ================= DOCUMENTS =================
// Scans become PDFs on your PC, search reads the text inside them, and the important dates live in the helper (so they show even when the PC is off).
const DOC_PRESETS = ['Emirates ID', 'Passport', 'Residence visa', 'Driving licence', 'Car registration', 'Car insurance', 'Health insurance', 'Tenancy (Ejari)'];
const ymdMs = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const daysUntil = (ymd) => Math.round((ymdMs(ymd) - ymdMs(dayKey(Date.now()))) / 86400000);
const longDate = (ymd) => new Date(ymdMs(ymd)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function dueText(n) {
  const plural = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`;
  if (n < 0) return `${plural(-n, 'day')} ago`;
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n <= 60) return `in ${n} days`;
  const months = Math.round(n / 30.4);
  if (months < 24) return `in ${plural(months, 'month')}`;
  return `in ${Math.round(n / 365.25 * 10) / 10} years`;
}
const dueTone = (n) => (n <= 30 ? 'bad' : n <= 90 ? 'warn' : 'ok');

let dateItems = null; // null until loaded from the helper
let datesErr = null;
const cleanDates = (l) => (Array.isArray(l) ? l.filter(x => x && x.date && x.label) : []);
document.addEventListener('lair-outbox', () => { dateItems = cleanDates(store.get('lair.docdates')); renderHomeDates(); renderDates(); });
async function loadDates() {
  try { dateItems = cleanDates(outApply('docdates', (await edge('/data/docdates')).value?.items)); datesErr = null; store.set('lair.docdates', dateItems); }
  catch (e) { datesErr = e; } // what is known stays; nothing known stays "not known", never "none"
  renderHomeDates(); renderDates();
}
// The newest list is read first and only this change is made to it (23 Dec 2026): the whole list used to be sent, so after a
// failed read one new date replaced all of them
async function changeDates(change) { dateItems = cleanDates(await docChange('docdates', dateItems || [], (l) => change(cleanDates(l)), 200)); datesErr = null; store.set('lair.docdates', dateItems); renderHomeDates(); renderDates(); }
const sortedDates = () => [...(dateItems || [])].sort((a, b) => a.date.localeCompare(b.date));
const dateRow = (it, tag = 'button') => { const n = daysUntil(it.date); return `<${tag} class="r-row date-row" data-id="${esc(it.id)}"><span class="r-flag amber">${icon('doc')}</span><span class="r-text"><span class="r-place">${esc(it.label)}</span><span class="r-when">${n < 0 ? 'Expired ' : 'Expires '}${esc(longDate(it.date))}</span></span><span class="due ${dueTone(n)}">${esc(dueText(n))}</span></${tag}>`; };
function renderHomeDates() {
  const soon = sortedDates().filter(x => daysUntil(x.date) <= 30); // 15 Dec 2026 (tidy Home): only when one is close
  $('home-dates').hidden = !soon.length;
  if (!soon.length) return;
  $('home-dates-list').innerHTML = soon.slice(0, 4).map(x => dateRow(x)).join('') + (soon.length > 4 ? `<p class="soft more-note">and ${soon.length - 4} more</p>` : '');
  $('home-dates-list').querySelectorAll('.date-row').forEach(b => b.addEventListener('click', () => openView('documents')));
}
function renderDates() {
  const box = $('dates-list'); if (!box) return;
  const items = sortedDates();
  if (dateItems === null) { box.innerHTML = datesErr ? failHtml(datesErr) : '<p class="soft pad">Loading…</p>'; return; }
  if (!items.length) { box.innerHTML = '<p class="soft pad">Add your Emirates ID, passport, visa and car dates. They show on Home when they get close.</p>'; return; }
  box.innerHTML = items.map(x => dateRow(x)).join('');
  box.querySelectorAll('.date-row').forEach(b => b.addEventListener('click', () => dateSheet(dateItems.find(x => x.id === b.dataset.id))));
}
function dateSheet(existing, preset = {}) {
  const it = existing || {};
  const body = openSheet(existing ? 'Edit date' : 'Add a date', `
    <label class="field"><span>What</span><input id="dt-label" type="text" maxlength="60" placeholder="Emirates ID" value="${esc(it.label || preset.label || '')}"></label>
    <div class="chips" id="dt-presets">${DOC_PRESETS.map(p => `<button type="button" class="chip" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div>
    <label class="field"><span>Expires on</span><input id="dt-date" type="date" value="${esc(it.date || preset.date || '')}"></label>
    <button class="btn btn-primary btn-block" id="dt-save">Save</button>
    ${existing ? '<button class="btn btn-block danger-text" id="dt-del">Remove</button>' : ''}`);
  body.querySelectorAll('#dt-presets .chip').forEach(c => c.addEventListener('click', () => { $('dt-label').value = c.dataset.p; }));
  $('dt-save').addEventListener('click', async () => {
    const label = $('dt-label').value.trim(); const date = $('dt-date').value;
    if (!label) return showToast('Add a name, like Passport.', 'error');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || +date.slice(0, 4) < 2000 || +date.slice(0, 4) > 2100) return showToast('Pick the expiry date.', 'error');
    const made = { id: existing?.id || newId(), label, date, ...(preset.doc ? { doc: preset.doc } : {}) };
    try { await changeDates((l) => (existing && l.some(x => x.id === existing.id) ? l.map(x => x.id === existing.id ? { ...x, label, date } : x) : [...l, { ...it, ...made }])); closeSheet(); showToast('Saved', 'success'); }
    catch (e) { showToast(e.message, 'error'); }
  });
  $('dt-del')?.addEventListener('click', async () => {
    if (!(await showConfirm(`Remove ${existing.label}?`, 'This only removes the reminder. Your document stays where it is.', 'Remove'))) return;
    try { await changeDates((l) => l.filter(x => x.id !== existing.id)); closeSheet(); } catch (e) { showToast(e.message, 'error'); }
  });
}

let docs = []; let docsQuery = ''; let docsSeq = 0; let docsPollTimer = null; let docsReady = false;
function initDocuments() {
  $('docs-scan').addEventListener('click', () => scanSheet());
  $('dates-add').addEventListener('click', () => dateSheet(null));
  let t = null;
  $('docs-search').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { docsQuery = e.target.value.trim(); loadDocs(); }, 350); });
  $('docs-search-form').addEventListener('submit', (e) => { e.preventDefault(); $('docs-search').blur(); clearTimeout(t); docsQuery = $('docs-search').value.trim(); loadDocs(); });
  $('scan-camera').addEventListener('change', (e) => addScanPages([...e.target.files], e.target));
  $('scan-library').addEventListener('change', (e) => addScanPages([...e.target.files], e.target));
  docsReady = true;
  renderDates(); loadDocs();
}
async function loadDocs() {
  const seq = ++docsSeq; const q = docsQuery;
  clearTimeout(docsPollTimer);
  $('docs-dates-block').hidden = !!q;
  $('docs-list-title').textContent = q ? 'Results' : 'Documents';
  let d;
  try { d = await api(q ? `/api/docs/search?q=${encodeURIComponent(q)}` : '/api/docs/list'); }
  catch (e) { if (seq === docsSeq) { $('docs-status').textContent = ''; $('docs-list').innerHTML = `<p class="empty${e.offline && pcOnline !== false ? ' load-failed' : ''}">${e.offline ? `Your PC is asleep. Documents come back when it is on.${isPerson() ? '' : ' Your important dates still work.'}` : esc(e.message)}</p>`; } return; }
  if (seq !== docsSeq) return;
  docs = d.items || [];
  if (!q) $('docs-sub').textContent = docs.length ? `${d.total ?? docs.length} ${docs.length === 1 ? 'document' : 'documents'} · scan and search` : 'Scan, search and keep track of dates';
  $('docs-status').textContent = d.pending ? `Reading ${d.pending}…` : '';
  renderDocs(q);
  // while text is being read; not while the page is hidden (it carries on when it is seen again)
  if (d.pending) docsPollTimer = setTimeout(function again() { if (current !== 'documents') return; if (document.hidden) { document.addEventListener('visibilitychange', again, { once: true }); return; } loadDocs(); }, 4000);
}
const DOC_ICON = { pdf: 'doc', image: 'image', text: 'doc' };
function renderDocs(q) {
  const list = $('docs-list');
  if (!docs.length) { list.innerHTML = `<p class="empty">${q ? 'Nothing found. Scans take a moment before they can be searched.' : isPerson() ? "No documents yet." : 'No documents yet. Tap the camera to scan one, or put files in Vault › Documents.'}</p>`; return; }
  list.innerHTML = ''; list.classList.remove('shelf');
  const frag = document.createDocumentFragment();
  docs.forEach(item => {
    const el = document.createElement('div'); el.className = 'item';
    const thumb = item.thumb ? `<span class="thumb"><img src="${esc(picUrl(item.thumb))}" alt="" loading="lazy" decoding="async"></span>` : `<span class="thumb k-${esc(item.docKind === 'image' ? 'image' : item.docKind === 'pdf' ? 'pdf' : 'text')}">${icon(DOC_ICON[item.docKind] || 'doc')}</span>`;
    const meta = [item.folder, item.pages > 1 ? `${item.pages} pages` : '', item.modified ? whenLabel(item.modified) : ''].filter(Boolean).join(' · ');
    el.innerHTML = `<button class="item-main" title="${esc(item.name)}">${thumb}<span class="item-text"><span class="item-name">${esc(item.name)}</span><span class="item-meta">${esc(meta)}</span>${item.snippet ? `<span class="item-snip">${esc(item.snippet)}</span>` : ''}${item.expiryGuess ? `<span class="item-exp">Expires ${esc(longDate(item.expiryGuess))}</span>` : ''}</span></button><button class="item-more" aria-label="More for ${esc(item.name)}">${icon('more')}</button>`;
    el.querySelector('.item-main').addEventListener('click', () => window.open(TUNNEL_URL + item.url, '_blank', 'noopener'));
    el.querySelector('.item-more').addEventListener('click', () => docActions(item));
    el.querySelector('img')?.addEventListener('error', (e) => e.target.parentElement.classList.add('k-image'));
    frag.appendChild(el);
  });
  list.appendChild(frag);
}
function docActions(item) {
  const acts = [
    { label: 'Open', icon: 'doc', run: () => window.open(TUNNEL_URL + item.url, '_blank', 'noopener') },
    { label: 'Download', icon: 'upload', run: () => downloadItem(item) },
  ];
  if (isPerson()) return actionSheet(item.name, acts);
  if (item.expiryGuess && !(dateItems || []).some(x => x.doc === item.path)) acts.push({ label: `Add expiry to Important dates (${longDate(item.expiryGuess)})`, icon: 'star', run: () => dateSheet(null, { label: item.name.replace(/\.[^.]+$/, ''), date: item.expiryGuess, doc: item.path }) });
  acts.push({ label: 'Rename', icon: 'doc', run: () => renameDoc(item) }, { label: 'Delete', icon: 'x', danger: true, run: () => deleteItem(item, loadDocs) });
  actionSheet(item.name, acts);
}
async function renameDoc(item) {
  const name = await askText('Rename', item.name, 'Rename'); if (!name || name === item.name) return;
  try { await postJSON('/api/drive/rename', { path: item.path, name }); showToast('Renamed', 'success'); loadDocs(); }
  catch (e) { showToast(e.message, 'error'); }
}

// ---- scanner: take or choose pictures of pages, then save them as one PDF ----
let scanPages = []; let scanName = ''; let scanBusy = false;
async function fileToPage(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) throw new Error('That picture could not be read.');
  const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c.toDataURL('image/jpeg', 0.85);
}
function rotateData(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = img.height; c.height = img.width; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(img, 0, 0); resolve(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = () => reject(new Error('Could not turn that page.')); img.src = url;
  });
}
async function addScanPages(files, input) {
  if (input) input.value = '';
  if (!files.length) return;
  for (const f of files) {
    if (scanPages.length >= 40) { showToast('That is the most pages for one scan.', 'error'); break; }
    try { scanPages.push({ url: await fileToPage(f) }); } catch (e) { showToast(e.message, 'error'); }
  }
  scanSheet();
}
function scanSheet() {
  const n = scanPages.length;
  const body = openSheet('Scan a document', `
    <p class="sheet-note">${n ? 'Add the next page, or save when you are done.' : 'Take a photo of each page. Lay the paper flat with good light.'}</p>
    ${n ? `<div class="scan-pages">${scanPages.map((p, i) => `<div class="scan-page"><img src="${p.url}" alt="Page ${i + 1}"><span class="scan-n">${i + 1}</span><span class="scan-tools"><button data-rot="${i}" aria-label="Turn page ${i + 1}">↻</button><button data-del="${i}" aria-label="Remove page ${i + 1}">${icon('x')}</button></span></div>`).join('')}</div>` : ''}
    <div class="scan-add"><button class="btn" id="scan-take">${icon('camera')} ${n ? 'Add page' : 'Take photo'}</button><button class="btn" id="scan-pick">${icon('image')} From photos</button></div>
    ${n ? `<label class="field"><span>Name (optional)</span><input id="scan-name" type="text" maxlength="100" placeholder="Passport, Lease, Receipt…" value="${esc(scanName)}"></label>
    <button class="btn btn-primary btn-block" id="scan-save">Save as PDF · ${n} ${n === 1 ? 'page' : 'pages'}</button>
    <button class="btn btn-block danger-text" id="scan-clear">Start over</button>` : ''}`);
  $('scan-take').addEventListener('click', () => $('scan-camera').click());
  $('scan-pick').addEventListener('click', () => $('scan-library').click());
  body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { scanPages.splice(+b.dataset.del, 1); scanSheet(); }));
  body.querySelectorAll('[data-rot]').forEach(b => b.addEventListener('click', async () => { const p = scanPages[+b.dataset.rot]; try { p.url = await rotateData(p.url); scanSheet(); } catch (e) { showToast(e.message, 'error'); } }));
  $('scan-name')?.addEventListener('input', (e) => { scanName = e.target.value; });
  $('scan-clear')?.addEventListener('click', () => { scanPages = []; scanName = ''; scanSheet(); });
  $('scan-save')?.addEventListener('click', saveScan);
}
async function saveScan() {
  if (scanBusy || !scanPages.length) return;
  scanBusy = true; const btn = $('scan-save'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const r = await postJSON('/api/docs/scan', { name: scanName.trim(), pages: scanPages.map(p => p.url) });
    scanPages = []; scanName = ''; closeSheet();
    showToast(`Saved ${r.item.name}`, 'success');
    docsQuery = ''; $('docs-search').value = ''; loadDocs();
  } catch (e) {
    showToast(e.offline ? 'Your PC needs to be on to save a scan. Your pages are kept.' : e.message, 'error');
    btn.disabled = false; btn.textContent = `Save as PDF · ${scanPages.length} ${scanPages.length === 1 ? 'page' : 'pages'}`;
  } finally { scanBusy = false; }
}

// ================= VIDEOS =================
// Every video in the Movies folder on the PC (and folders inside it). They play in the device's own
// player, nothing extra to download: on iPhone it opens full screen, elsewhere it plays here with the
// browser's own controls. Where you stopped is remembered on this device.
// "Save on this device" keeps a video on the phone (Cache Storage "lair-videos-v1", in 8 MB pieces so a
// broken download carries on where it stopped). sw.js plays saved ones from there, with the PC off or no
// signal. Each person only sees what they saved themselves.
// where each video was stopped, per person on this device (Dec 2026: someone else's Home showed the owner's last video)
const posKey = () => (isPerson() ? `lair.videoPos:${whoKey()}` : 'lair.videoPos');
const NATIVE_OK = /\.(mp4|m4v|mov|webm)$/i; // what every phone and computer can play
// MKV / AVI: the PC makes an MP4 copy by itself (lair-server playable.js); v.play is that copy, v.playSize its size
const playSrc = (v) => v.play || v.url;
// Quality (19 Dec 2026): Auto, Original, 720p or 480p, kept per device. The PC makes the lighter copy the first
// time a film is asked for in that quality (lair-server lite.js, a few minutes) and /api/videos then lists it as v.lite.
// Auto: 720p on mobile data, the original otherwise. iPhone cannot tell a page which it is on, so Auto is the original there.
const Q_KEY = 'lair.video.q'; const Q_NAMES = { auto: 'Auto', orig: 'Original', 720: '720p', 480: '480p' };
const qWanted = () => { const q = String(store.get(Q_KEY) || 'auto'); return Q_NAMES[q] ? q : 'auto'; };
const onMobileData = () => { const c = navigator.connection; return !!c && (!!c.saveData || c.type === 'cellular'); };
const qNow = () => { const w = qWanted(); return w === 'auto' ? (onMobileData() ? '720' : 'orig') : w; };
const liteUrl = (v, q) => `/api/videos/lite?${v.url.split('?')[1]}&q=${q}`;
const srcFor = (v) => { const q = qNow(); return q !== 'orig' && v.url && v.lite?.[q] ? { src: liteUrl(v, q), q } : { src: playSrc(v), q: 'orig' }; };
let liteTimer = 0; const liteTold = new Set();
// ask the PC for the lighter copy of this video; while it is the one playing, look again until it is there, then switch
async function liteAsk(v, q, watch) {
  clearTimeout(watch ? liteTimer : 0);
  if (!v.url || videosOffline || q === 'orig') return;
  let d; try { const r = await fetch(`${TUNNEL_URL}${liteUrl(v, q)}&info=1&make=1`); if (!r.ok) return; d = await r.json(); } catch { if (watch) showToast(noNet() ? 'No internet connection, so the quality stays as it is.' : 'Your PC is not answering, so it cannot make that quality right now.', 'error'); return; } // an older PC, or asleep
  if (!watch) return;
  if (!playing || playing.path !== v.path || qNow() !== q) return;
  if (d.state === 'ready') { v.lite = { ...(v.lite || {}), [q]: d.size }; if (playing.q !== q) { switchSrc(v); showToast(`Now playing in ${Q_NAMES[q]}.`, 'success'); } return; }
  if (d.state === 'same') { v.liteSame = { ...(v.liteSame || {}), [q]: 1 }; if (!liteTold.has(v.path)) { liteTold.add(v.path); if (qWanted() !== 'auto') showToast('This video is already about that light, so it plays as it is.'); } return; }
  if (d.state === 'making' || d.state === 'waiting') {
    if (!liteTold.has(v.path)) { liteTold.add(v.path); showToast(`Playing the original for now. Your PC is making the ${Q_NAMES[q]} copy and it switches by itself when ready.`); }
    liteTimer = setTimeout(() => liteAsk(v, q, true), 20000);
  }
}
// the same video from another file (a new quality), at the same moment
function switchSrc(v) {
  const el = $('video-el'); if (!playing || playing.path !== v.path || kept.get(v.path)?.done) return;
  const s = srcFor(v); if (s.q === playing.q) return;
  const t = el.currentTime; const was = !el.paused;
  playing.q = s.q; el.dataset.resume = t > 5 ? t : ''; el.src = TUNNEL_URL + s.src; if (was) el.play().catch(() => {});
  qPaint();
}
const qPaint = () => { const label = qWanted() === 'auto' ? `Auto${playing?.q && playing.q !== 'orig' ? ` · ${Q_NAMES[playing.q]}` : ''}` : Q_NAMES[qWanted()]; $('video-q').querySelector('span').textContent = label; pl?.quality?.(label); };
function qualitySheet() {
  const v = playing && videos?.find((x) => x.path === playing.path); const w = qWanted();
  const here = v && kept.get(v.path)?.done;
  const note = (q) => (!v || here ? '' : v.lite?.[q] ? ` · ready, ${fmtBytes(v.lite[q])}` : v.liteSame?.[q] ? ' · this one is already that light' : ' · your PC makes it first');
  const pick = (q) => () => {
    store.set(Q_KEY, q); liteTold.delete(v?.path); qPaint();
    if (!v || here) return;
    const s = srcFor(v); if (s.q !== playing.q) switchSrc(v); else if (qNow() !== 'orig' && s.q === 'orig') liteAsk(v, qNow(), true);
  };
  actionSheet(here ? 'Quality (this one is downloaded, so it plays from the device)' : 'Quality', [
    { label: `Auto · ${/iPhone|iPad|iPod/.test(navigator.userAgent) ? 'the original (an iPhone cannot tell a page it is on mobile data)' : 'lighter on mobile data'}`, icon: w === 'auto' ? 'check' : 'film', run: pick('auto') },
    { label: `Original${v?.size ? ` · ${fmtBytes(playSize(v))}` : ''}`, icon: w === 'orig' ? 'check' : 'film', run: pick('orig') },
    { label: `720p · about 0.6 GB an hour${note('720')}`, icon: w === '720' ? 'check' : 'film', run: pick('720') },
    { label: `480p · about 0.3 GB an hour${note('480')}`, icon: w === '480' ? 'check' : 'film', run: pick('480') },
  ], popAt('.pl-q', 'video-q'));
}
const playSize = (v) => (v.play ? v.playSize || v.size : v.size);
// Downloads in a lighter size (19 Dec 2026): Original, 720p or 480p, kept per device (lair.dl.q). The PC's
// lighter copy (lair-server lite.js, the same one the player uses) is what comes down; if it is not made yet the
// download waits for it. A download already begun keeps the size it started in.
const DLQ_KEY = 'lair.dl.q'; const DLQ_NAMES = { orig: 'Original', 720: '720p', 480: '480p' };
const dlQ = () => { let q = ''; try { q = localStorage.getItem(DLQ_KEY) || ''; } catch {} return q === '720' || q === '480' ? q : 'orig'; };
const dlGuess = (v) => { const q = dlQ(); return q === 'orig' ? playSize(v) : v.lite?.[q] || (v.liteSame?.[q] ? playSize(v) : Math.round(playSize(v) * (q === '720' ? 0.6 : 0.35))); };
async function liteWait(v, q) {
  const gone = () => Object.assign(new Error('Stopped'), { stopped: true });
  for (let n = 0; n < 180; n++) { // up to 45 minutes
    let d; try { const r = await fetch(`${TUNNEL_URL}${liteUrl(v, q)}&info=1&make=1`); if (!r.ok) return 0; d = await r.json(); } catch { if (n) { await sleep(5000); continue; } return 0; } // an older PC: the original then
    if (d.state === 'ready' && d.size > 0) { v.lite = { ...(v.lite || {}), [q]: d.size }; return d.size; }
    if (d.state !== 'making' && d.state !== 'waiting') { if (d.state === 'same') v.liteSame = { ...(v.liteSame || {}), [q]: 1 }; return 0; } // already that light, or it cannot be made
    if (!n) showToast(`Your PC is making the ${DLQ_NAMES[q]} copy first (a few minutes). The download starts by itself; keep The Lair open.`);
    if (vdl.active?.path === v.path) { vdl.active.prep = q; showSaving(v.path); }
    for (let i = 0; i < 15; i++) { if (vdl.stop) throw gone(); await sleep(1000); }
  }
  throw new Error('Your PC has not finished the lighter copy yet. Tap Download again later.');
}
function dlSizeSheet() {
  const w = dlQ(); const pick = (q) => () => { try { if (q === 'orig') localStorage.removeItem(DLQ_KEY); else localStorage.setItem(DLQ_KEY, q); } catch {} renderVideos(); };
  actionSheet('Download size on this device', [
    { label: 'Original · the full file', icon: w === 'orig' ? 'check' : 'film', run: pick('orig') },
    { label: '720p · about 0.6 GB an hour', icon: w === '720' ? 'check' : 'film', run: pick('720') },
    { label: '480p · about 0.3 GB an hour', icon: w === '480' ? 'check' : 'film', run: pick('480') },
  ]);
}
const playsHere = (v) => NATIVE_OK.test(v.name || v.path || '') || !!v.play;
let videos = null; let videoQuery = ''; let playing = null; let lastSave = 0; let videosOffline = false;

// ---- videos saved on this device ----
const VCACHE = 'lair-videos-v1';
const VCHUNK = 8 * 1024 * 1024;
const canKeep = typeof caches !== 'undefined' && !!(window.crypto && crypto.subtle);
const MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo' };
const whoKey = () => (isPerson() ? `p:${who.username}` : 'owner');
let kept = new Map(); // path -> what this person saved on this device
const vdl = { queue: [], active: null, stop: false, lock: null };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function keepId(path, size) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${whoKey()}|${path}|${size}`));
  return [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
// Which downloads are here: a short list of their ids on the device (16 Dec 2026: Watchables and Downloads
// lagged). Walking the whole store meant every 8 MB piece of every download, thousands once a few films are kept;
// that is now done only once, when the list is missing. One read is shared by everyone asking at the same time.
const keptIdsKey = () => `lair.kept:${whoKey()}`;
const keptIdsSave = () => { try { localStorage.setItem(keptIdsKey(), JSON.stringify([...kept.values()].map(m => m.id))); } catch {} };
let keptRead = null;
function readKept() { return (keptRead ||= readKeptNow().finally(() => { keptRead = null; })); }
async function readKeptNow() {
  const next = new Map(); if (!canKeep) { kept = next; return; }
  try {
    const cache = await caches.open(VCACHE);
    let ids = null; try { ids = JSON.parse(localStorage.getItem(keptIdsKey()) || 'null'); } catch {}
    const metas = Array.isArray(ids)
      ? ids.map(id => `/_video/${id}/meta`)
      : (await cache.keys()).map(r => r.url).filter(u => new URL(u).pathname.endsWith('/meta'));
    const got = await Promise.all(metas.map(u => cache.match(u).then(r => (r ? r.json() : null)).catch(() => null)));
    for (const m of got) if (m && m.by === whoKey()) next.set(m.path, m);
    kept = next; if (!Array.isArray(ids) || ids.length !== next.size) keptIdsSave();
  } catch { kept = next; }
}
// The address a saved video plays from: sw.js answers it from the device. Without sw.js (rare), the pieces are joined here.
async function keptSrc(m) {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) return `/_video/${m.id}/play`;
  const cache = await caches.open(VCACHE); const parts = [];
  for (let n = 0; n < m.chunks; n++) parts.push(await (await cache.match(`/_video/${m.id}/${n}`)).blob());
  return URL.createObjectURL(new Blob(parts, { type: m.type }));
}
function saveOnDevice(v, quiet = false) {
  if (!canKeep) return showToast("This browser can't keep videos.", 'error');
  if (vdl.queue.some(q => q.path === v.path) || vdl.active?.path === v.path) return;
  try { navigator.storage?.persist?.().catch(() => {}); } catch {}
  vdl.queue.push(v); if (!quiet) showToast(`Downloading ${niceOf(v).full}. Keep The Lair open until it's done.`);
  renderVideos(); runSaves();
}
// Smart downloads (14 Dec 2026; on unless switched off in Settings, per device): a downloaded episode that
// has been watched to the end is taken off the device and the next one is downloaded in its place. Only with the PC
// answering (with no signal nothing is removed), and only for shows.
function smartDownload(path, next) {
  if (localStorage.getItem('lair.dl.smart') === '0' || videosOffline || !canKeep) return;
  if (!kept.get(path)?.done || !next || !next.url || !showOf(next) || showOf(next) === SHELF_LINKS) return;
  if (!['on', 'go', 'wait'].includes(dlState(next))) saveOnDevice(next, true);
  removeFromDevice(path, true).then(() => { renderVideos(); showKeptSpace(); });
}
// ---- Downloads (14 Dec 2026) ----
// A button on every film and episode says where it stands: an arrow (not here), a ring with the percent, a tick (here).
const dlState = (v) => { const k = kept.get(v.path); return vdl.active?.path === v.path ? 'go' : vdl.queue.some(q => q.path === v.path) ? 'wait' : k?.done ? 'on' : k ? 'part' : ''; };
const dlPct = () => (vdl.active ? Math.floor((vdl.active.done / vdl.active.total) * 100) : 0);
const DL_TIP = { '': 'Download to this device', part: 'Finish downloading', wait: 'Waiting to download', go: 'Downloading', on: 'Downloaded on this device' };
function dlInner(st, big) {
  const pct = dlPct();
  if (big) return `${icon(st === 'on' ? 'check' : 'down')}<span class="vdl-n">${st === 'on' ? 'Downloaded' : st === 'go' ? (vdl.active?.prep ? 'Getting ready on your PC' : `Downloading ${pct}%`) : st === 'wait' ? 'Waiting' : st === 'part' ? 'Finish download' : 'Download'}</span>`;
  return st === 'go' ? `<span class="vdl-n">${pct}</span>` : icon(st === 'on' ? 'check' : 'down');
}
function dlButton(v, big = false) {
  const st = dlState(v); if (!canKeep || (!v.url && !st)) return '';
  return `<button class="${big ? 'btn vdl-btn' : 'vdl'} vdl-${st || 'no'}" data-dl="${esc(v.path)}" style="--p:${st === 'go' ? dlPct() : 0}" aria-label="${DL_TIP[st]}: ${esc(niceOf(v).full)}" title="${DL_TIP[st]}">${dlInner(st, big)}</button>`;
}
function dlTap(v) {
  const st = dlState(v); const title = niceOf(v).full;
  if (!st || st === 'part') return saveOnDevice(v);
  if (st === 'on') return actionSheet(title, [{ label: 'Play', icon: 'play', run: () => playVideo(v) }, { label: 'Remove the download', icon: 'x', run: () => removeFromDevice(v.path) }]);
  actionSheet(title, [{ label: 'Stop downloading', icon: 'x', run: () => removeFromDevice(v.path) }]);
}
function dlWire(el, v) { el.querySelector('[data-dl]')?.addEventListener('click', (e) => { e.stopPropagation(); dlTap(v); }); }
// several at once (a season): only what fits on the device
async function saveMany(list, what) {
  const todo = list.filter(v => v.url && !['on', 'go', 'wait'].includes(dlState(v)));
  if (!todo.length) return;
  const need = todo.reduce((a, v) => a + dlGuess(v), 0);
  try { const e = await navigator.storage.estimate(); if (e.quota && need > e.quota - e.usage) return showToast(`${what} needs ${fmtBytes(need)}, and this device has room for about ${fmtBytes(Math.max(0, e.quota - e.usage))}.`, 'error'); } catch {}
  todo.forEach(v => saveOnDevice(v, true));
  showToast(`Downloading ${todo.length} ${todo.length === 1 ? 'video' : 'videos'} (${dlQ() === 'orig' ? '' : 'about '}${fmtBytes(need)}). Keep The Lair open until it's done.`);
}
async function removeMany(paths) { for (const p of paths) await removeFromDevice(p, true); renderVideos(); showKeptSpace(); showToast('Removed from this device. Still on your PC.', 'success'); }
async function runSaves() {
  if (vdl.active) return;
  try { vdl.lock = await navigator.wakeLock?.request('screen'); } catch {} // keeps the screen on while saving
  while (vdl.queue.length) {
    const v = vdl.queue.shift(); vdl.active = { path: v.path, done: 0, total: 1 }; vdl.stop = false;
    try { await saveOne(v); showToast(`${videoTitle(v.name)} is on this device`, 'success'); }
    catch (e) {
      if (!e.stopped) showToast(e.name === 'QuotaExceededError' ? 'Not enough space on this device. Remove something saved first.' : e.offline ? (noNet() ? 'No internet connection. Tap Download again when it is back: it carries on where it stopped.' : 'Your PC stopped answering. Tap Download again to carry on where it stopped.') : (e.message || 'The download stopped. Tap Download again.'), 'error');
    }
    vdl.active = null; renderVideos(); showKeptSpace();
  }
  try { await vdl.lock?.release(); } catch {} vdl.lock = null;
}
async function saveOne(v) {
  const id = await keepId(v.path, v.size); const cache = await caches.open(VCACHE);
  const prev = kept.get(v.path);
  let q = prev ? prev.q || 'orig' : dlQ(); let size = playSize(v); let src = playSrc(v);
  if (q !== 'orig') { const l = v.url ? await liteWait(v, q) : 0; if (l) { size = l; src = liteUrl(v, q); } else q = 'orig'; }
  if (vdl.active) vdl.active.prep = '';
  if (vdl.stop) throw Object.assign(new Error('Stopped'), { stopped: true }); // taken back while the PC was still getting it ready
  if (prev && prev.size !== size) await Promise.all(Array.from({ length: prev.chunks || 0 }, (_, n) => cache.delete(`/_video/${id}/${n}`).catch(() => {}))); // the pieces of another size are no use
  const chunks = Math.max(1, Math.ceil(size / VCHUNK));
  const ext = (v.name.split('.').pop() || '').toLowerCase();
  const m = { id, path: v.path, name: v.name, folder: v.folder || '', size, chunk: VCHUNK, chunks, type: v.play || q !== 'orig' ? 'video/mp4' : MIME[ext] || 'video/mp4', copy: !!v.play || q !== 'orig', q, by: whoKey(), savedAt: Date.now(), done: false, thumb: v.thumb || '' };
  if (v.subs?.length) { // its subtitles come along (as text, they are tiny)
    m.subs = [];
    for (const s of v.subs.slice(0, 4)) { try { m.subs.push({ label: s.label, lang: s.lang, vtt: await subText(s) }); } catch {} }
  }
  // no subtitle file: the PC's automatic ones come along when it has them (and are asked for, if this device uses Auto)
  if (!m.subs?.length) { const a = await autoText(v, autoWanted()); if (a) m.subs = [a]; }
  const resumed = !!prev && prev.size === size; // a part download: some pieces are here already
  await cache.put(`/_video/${id}/meta`, new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json' } }));
  kept.set(v.path, m); keptIdsSave();
  const have = new Set();
  if (resumed) await Promise.all(Array.from({ length: chunks }, (_, n) => cache.match(`/_video/${id}/${n}`).then(r => { if (r) have.add(`/_video/${id}/${n}`); }, () => {})));
  vdl.active.total = chunks;
  // Three pieces at a time (14 Dec 2026: faster downloads; Settings can switch it back to one)
  let next = 0; let got = 0; let halt = null;
  const stopped = () => Object.assign(new Error('Stopped'), { stopped: true });
  const lane = async () => {
    while (next < chunks && !halt) {
      if (vdl.stop) throw stopped();
      const n = next++; const key = `/_video/${id}/${n}`;
      if (!have.has(key)) {
        const from = n * VCHUNK, to = Math.min(size, from + VCHUNK) - 1;
        for (let tries = 0; ; tries++) {
          try {
            let r;
            try { r = await fetch(TUNNEL_URL + src, { headers: { Range: `bytes=${from}-${to}` } }); }
            catch { throw Object.assign(new Error('offline'), { offline: true }); }
            if (r.status !== 206) { r.body?.cancel?.(); throw new Error(r.status === 403 ? 'The link ran out. Open Watchables again and tap Download.' : 'Your PC could not send this video just now. Try again in a minute.'); }
            const b = await r.blob();
            if (b.size !== to - from + 1) throw Object.assign(new Error('offline'), { offline: true });
            if (halt || vdl.stop) throw stopped(); // stopped while this piece was on its way: leave nothing behind
            await cache.put(key, new Response(b));
            break;
          } catch (e) {
            if (!e.offline || tries >= 5 || halt || vdl.stop) throw e;
            await sleep(2000 * (tries + 1));
          }
        }
      }
      got++; if (vdl.active?.path === v.path) { vdl.active.done = got; showSaving(v.path); }
    }
  };
  const lanes = localStorage.getItem('lair.dl.fast') === '0' ? 1 : 3;
  await Promise.all(Array.from({ length: Math.min(lanes, chunks) }, () => lane().catch((e) => { halt ||= e; })));
  if (halt) throw halt;
  if (!m.subs?.length) { const a = await autoText(v, false); if (a) m.subs = [a]; } // written while it downloaded
  m.done = true;
  await cache.put(`/_video/${id}/meta`, new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json' } }));
}
async function removeFromDevice(path, quiet = false) {
  const waiting = vdl.queue.some(q => q.path === path);
  vdl.queue = vdl.queue.filter(q => q.path !== path);
  if (vdl.active?.path === path) vdl.stop = true;
  const m = kept.get(path); if (!m) { if (waiting && !quiet) renderVideos(); return; }
  const cache = await caches.open(VCACHE);
  await Promise.all([`/_video/${m.id}/meta`, ...Array.from({ length: m.chunks || 0 }, (_, n) => `/_video/${m.id}/${n}`)].map(k => cache.delete(k).catch(() => {})));
  kept.delete(path); keptIdsSave(); if (quiet) return;
  if (videosOffline) loadVideos(); else renderVideos(); showKeptSpace();
  showToast('Removed from this device. It is still on your PC.', 'success');
}
// the row of a video being saved shows how far it has got, without redrawing the list
function showSaving(path) {
  if (!vdl.active) return;
  for (const el of document.querySelectorAll('#video-list [data-path]')) {
    if (el.dataset.path !== path) continue;
    const meta = el.querySelector('.item-meta, .vc-meta');
    if (meta) meta.textContent = vdl.active.prep ? `Your PC is making the ${DLQ_NAMES[vdl.active.prep]} copy…` : `Downloading… ${dlPct()}%`;
  }
  for (const b of document.querySelectorAll('#video-list [data-dl]')) {
    if (b.dataset.dl !== path) continue;
    b.style.setProperty('--p', dlPct());
    const n = b.querySelector('.vdl-n'); if (n) n.textContent = b.classList.contains('vdl-btn') ? (vdl.active.prep ? 'Getting ready on your PC' : `Downloading ${dlPct()}%`) : String(dlPct());
  }
  for (const f of document.querySelectorAll('#video-list .dl-bar')) if (f.dataset.path === path) f.firstElementChild.style.width = `${dlPct()}%`;
}
async function showKeptSpace() {
  const box = $('videos-space'); const done = [...kept.values()].filter(m => m.done);
  const used = done.reduce((a, m) => a + m.size, 0);
  let left = '';
  try { const e = await navigator.storage.estimate(); if (e.quota) left = ` Room for about ${fmtBytes(Math.max(0, e.quota - e.usage))} more.`; } catch {}
  const top = $('dl-space'); if (top) top.textContent = done.length ? `${done.length} video${done.length === 1 ? '' : 's'}, ${fmtBytes(used)} on this device.${left}` : `Nothing on this device yet.${left}`;
  if (!canKeep || !done.length || top) { box.textContent = ''; return; }
  box.textContent = `Downloaded on this device: ${done.length} video${done.length === 1 ? '' : 's'}, ${fmtBytes(used)}.${left}`;
}
// "Inception.2010.1080p.WEB-DL.x264.mp4" -> "Inception (2010)"
function videoTitle(name) {
  const base = String(name || '').replace(/\.[^.]+$/, '');
  const y = base.match(/^(.+?)[ ._\-([]+((?:19|20)\d{2})(?=[ ._\-)\]]|$)/);
  const t = (y ? y[1] : base.replace(/[ ._-]+(\d{3,4}p|web|webrip|bluray|brrip|hdrip|x26[45]|h26[45]|hevc|\[).*$/i, '')).replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim() || base;
  return y ? `${t} (${y[2]})` : t;
}
// An episode's file name: "Some.Show.S02E16.The.Name.1080p.WEB-DL.x265.mkv" -> season 2, episode 16, "The Name"
function epOf(v) {
  const base = String(v.name || '').replace(/\.[^.]+$/, '');
  const m = base.match(/(?:^|[ ._-])S(\d{1,2})[ ._-]?E(\d{1,3})(?:[ ._-]+(.*))?$/i);
  const fs = String(v.folder || '').match(/season[ ._-]*(\d{1,2})/i);
  if (!m) return { s: fs ? Number(fs[1]) : 0, e: 0, name: listTitle(v, v.title || videoTitle(v.name)) };
  const name = ` ${m[3] || ''}`.replace(/[ ._-]+(\d{3,4}p|web|webrip|web-dl|bluray|brrip|hdrip|hdtv|dvdrip|x26[45]|h\.?26[45]|hevc|repack|proper|\[).*$/i, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  return { s: Number(m[1]), e: Number(m[2]), name: name || `Episode ${Number(m[2])}` };
}
// Posters and descriptions the PC looked up (lair-server watch.js): shows by folder name, films by path. Kept on the device
// with the list, forgotten on Lock. An episode's name comes from there when the file name has none.
let vmeta = { shows: {}, films: {} }; let vmetaN = 0;
const vmetaKey = () => `lair.videoList.meta:${whoKey()}`;
const epInfo = (show, ep) => vmeta.shows[show]?.eps?.[`${ep.s || 1}x${ep.e}`] || null;
const epName = (show, ep) => (/^Episode \d+$/.test(ep.name) && epInfo(show, ep)?.name) || ep.name;
const art = (url, w) => (url ? TUNNEL_URL + url + (w ? `&w=${w}` : '') : '');
async function loadMeta() {
  if (!may('movies')) return;
  try {
    const d = await api('/api/videos/meta'); const text = JSON.stringify([d.shows, d.films]);
    if (text.length < 900000) store.set(vmetaKey(), { shows: d.shows, films: d.films });
    if (text !== JSON.stringify([vmeta.shows, vmeta.films])) { vmeta = { shows: d.shows || {}, films: d.films || {} }; vmetaN++; if (current === 'videos') renderVideos(); showContinue(); }
    if (d.busy) setTimeout(loadMeta, 20000); // the PC is still looking some up
  } catch { /* an older PC, or asleep: the names from the files do */ }
}
// What a card says: an episode goes by its show, with "S2 E16 · The Name" under it
function niceOf(v) {
  const show = showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : ''; const ep = show ? epOf(v) : null;
  if (ep && ep.e) { const st = vmeta.shows[show]?.title || show; const en = epName(show, ep); return { title: st, sub: `${ep.s ? `S${ep.s} ` : ''}E${ep.e} · ${en}`, full: `${st}: ${ep.s ? `S${ep.s} ` : ''}E${ep.e} ${en}` }; }
  const fm = vmeta.films[v.path];
  const t = fm ? fm.title : listTitle(v, v.title || videoTitle(v.name)); return { title: t, sub: show || (fm && fm.year ? String(fm.year) : ''), full: t };
}
// Smooth Watchables (19 Dec 2026): one repaint used to read these notes from the
// device's storage once per card (a second of work on a phone with a big library). While a repaint runs (pass) they are
// read once; outside it, always fresh.
let pass = null;
const positions = () => (pass ? (pass.pos ||= store.get(posKey()) || {}) : store.get(posKey()) || {});
// Up next (13 Dec 2026): an episode watched to the end puts the one after it in Continue watching, per show
const nextKey = () => `${posKey()}.next`;
const upNext = () => (pass ? (pass.next ||= store.get(nextKey()) || {}) : store.get(nextKey()) || {});
// Carried between the owner's devices, and each person's own (13 Dec 2026): the PC keeps the notes per sign-in (lair-server
// watch.js). This device sends what it has and takes what is newer; a finished video leaves a "gone" note.
const goneKey = () => `${posKey()}.gone`;
// Watched ticks (19 Dec 2026): a video watched to the end is ticked by itself; ••• can tick or untick by hand.
// { path: { on: 1|0, at } }, per person, carried between devices with the places (the newer note wins).
const seenKey = () => `${posKey()}.seen`;
let seenMemo = null; let seenMemoKey = '';
const seenAll = () => { const k = seenKey(); if (seenMemoKey !== k) { seenMemoKey = k; seenMemo = store.get(k) || {}; } return seenMemo; };
const isSeen = (path) => !!seenAll()[path]?.on;
const saveSeen = (s) => { seenMemo = Object.fromEntries(Object.entries(s).sort((a, b) => b[1].at - a[1].at).slice(0, 4000)); seenMemoKey = seenKey(); store.set(seenMemoKey, seenMemo); };
function markSeen(paths, on) { const s = { ...seenAll() }; const at = Date.now(); for (const p of paths) s[p] = { on: on ? 1 : 0, at }; saveSeen(s); }
// by hand, from a menu: ticking also takes the video out of Continue watching
function setWatched(list, on) {
  markSeen(list.map(v => v.path), on);
  if (on) for (const v of list) if (positions()[v.path]) savePos(v.path, 0, 0);
  syncPosSoon(600); renderVideos(); showContinue();
  showToast(list.length === 1 ? (on ? 'Marked as watched.' : 'Marked as not watched.') : `${list.length} ${on ? 'marked as watched.' : 'marked as not watched.'}`, 'success');
}
let posOff = false; let posBusy = false; let posTimer = 0; let posAgain = false;
async function syncPos() {
  clearTimeout(posTimer);
  if (posOff || !may('movies')) return;
  if (posBusy) { posAgain = true; return; }
  posBusy = true;
  try {
    const L = positions(); const G = store.get(goneKey()) || {}; const N = upNext();
    const mine = {}; for (const [p, v] of Object.entries(L)) mine[p] = v; for (const [p, at] of Object.entries(G)) if (!L[p] || L[p].at < at) mine[p] = { gone: 1, at };
    // only the ticks changed since the last time this device sent them (the whole list would be sent every half minute)
    const upKey = `${seenKey()}.up`; const upAt = Number(store.get(upKey)) || 0; const tick = {}; let tickMax = upAt;
    for (const [p, v] of Object.entries(seenAll())) if (v.at > upAt) { tick[p] = v; if (v.at > tickMax) tickMax = v.at; }
    const srv = await postJSON('/api/videos/pos', { pos: mine, next: N, seen: tick });
    if (srv.seen && tickMax > upAt) store.set(upKey, tickMax);
    const L2 = positions(); const G2 = store.get(goneKey()) || {}; const N2 = upNext(); let changed = false; // read again: the owner may have watched on meanwhile
    for (const [p, v] of Object.entries(srv.pos || {})) {
      if (v.at <= Math.max(L2[p]?.at || 0, G2[p] || 0)) continue; changed = true;
      if (v.gone) { delete L2[p]; G2[p] = v.at; } else { L2[p] = { t: v.t, d: v.d, at: v.at, title: v.title }; delete G2[p]; }
    }
    for (const [show, v] of Object.entries(srv.next || {})) if (v.at > (N2[show]?.at || 0)) { N2[show] = v; changed = true; }
    const S2 = { ...seenAll() }; let seenNew = false; // an older PC sends none: this device's own ticks do
    for (const [p, v] of Object.entries(srv.seen || {})) if (v.at > (S2[p]?.at || 0)) { S2[p] = { on: v.on ? 1 : 0, at: v.at }; seenNew = true; }
    if (seenNew) { saveSeen(S2); changed = true; }
    if (changed) {
      store.set(posKey(), Object.fromEntries(Object.entries(L2).sort((a, b) => b[1].at - a[1].at).slice(0, 300)));
      store.set(goneKey(), Object.fromEntries(Object.entries(G2).sort((a, b) => b[1] - a[1]).slice(0, 300))); store.set(nextKey(), N2);
      if (current === 'videos' && !playing) renderVideos();
      showContinue();
    }
  } catch (e) { if (e.status === 404) posOff = true; } // an older PC: this device's own notes do
  posBusy = false;
  if (posAgain) { posAgain = false; syncPosSoon(); }
}
const syncPosSoon = (ms = 2500) => { clearTimeout(posTimer); posTimer = setTimeout(syncPos, ms); };
function savePos(path, t, d, title) {
  const all = positions(); const gone = store.get(goneKey()) || {};
  const done = !d || !isFinite(d) || t < 20 || t > d - 90;
  if (d && isFinite(d) && t > d - 90 && !isSeen(path)) markSeen([path], true); // as good as finished: ticked
  if (done) { if (all[path] || (d && isFinite(d) && t > d - 90)) gone[path] = Date.now(); } else delete gone[path];
  store.set(goneKey(), gone);
  const v = (videos || []).find(x => x.path === path); const show = v && showOf(v) !== SHELF_LINKS ? showOf(v) : '';
  if (show) {
    const up = upNext(); const n = d && isFinite(d) && t > d - 90 ? nextEpisode(path) : null;
    if (n) up[show] = { path: n.path, at: Date.now() }; else if (d && isFinite(d) && t >= 20 && up[show]?.path) up[show] = { path: '', at: Date.now() };
    store.set(nextKey(), up);
  }
  if (!d || !isFinite(d) || t < 20 || t > d - 90) delete all[path]; // not started, or as good as finished
  else all[path] = { t: Math.floor(t), d: Math.floor(d), at: Date.now(), title };
  store.set(posKey(), Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 300)));
}
let lastSync = 0;
function savePlaying() {
  const el = $('video-el'); if (playing && el.duration) savePos(playing.path, el.currentTime, el.duration, playing.title); lastSave = Date.now();
  if (el.paused || el.ended || Date.now() - lastSync > 30000) { lastSync = Date.now(); syncPosSoon(el.paused || el.ended ? 800 : 2500); } // while it plays: every half minute
}
const fmtLeft = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`; };
const lastWatched = () => { const e = Object.entries(positions()).sort((a, b) => b[1].at - a[1].at)[0]; return e ? { path: e[0], ...e[1] } : null; };

// Home tile: Continue watching, played right in the tile with play/pause (Dec 2026), or just open Videos.
// On iPhone the video opens in the iPhone's own full-screen player, as in Videos.
let cw = null; // { path, title } while the tile has a video
const PLAY_SVG = '<svg class="ic fill" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>';
function showContinue() {
  const el = $('cw-video');
  const last = cw ? { path: cw.path, title: cw.title, t: el.currentTime || 0, d: el.duration || 0, ...(Number.isFinite(el.duration) ? {} : positions()[cw.path]) } : lastWatched();
  $('upnext-kicker').textContent = cw ? (el.paused ? 'Paused' : 'Now watching') : 'Watchables';
  $('upnext-title').textContent = last ? (last.title || videoTitle(last.path.split('/').pop())) : 'Shows, films and clips';
  $('upnext-sub').textContent = last && last.d ? fmtLeft(last.d - last.t) : isPerson() ? 'Films and clips to watch' : 'Films and clips from your PC';
  $('cw-line').hidden = !(last && last.d);
  if (last && last.d) $('cw-fill').style.width = `${Math.min(100, (last.t / last.d) * 100)}%`;
  const on = !!cw && !el.paused;
  if (!window.lairPlay?.($('upnext-play'), on)) $('upnext-play').innerHTML = on ? icon('pause') : PLAY_SVG;
  $('upnext-play').setAttribute('aria-label', on ? 'Pause' : last ? 'Play here' : 'Open Videos');
  $('cw-full').hidden = $('cw-close').hidden = !cw;
  $('tile-videos').classList.toggle('cw-on', !!cw);
  cwStill(last);
  showCarry();
}
// The picture where the film was stopped (27 Dec 2026): the PC takes it out of the film itself (lair-server frames.js).
// Not there (an older PC, asleep, a film that is gone): the picture that was always shown.
const frameUrl = (v, t) => (v?.url && !videosOffline && t > 5 ? `${TUNNEL_URL}/api/videos/frame?${v.url.split('?')[1]}&at=${Math.floor(t / 5) * 5}` : '');
let cwKey = '';
function cwStill(last) {
  const box = $('cw-frame'); const key = !cw && last && last.d ? `${last.path}|${Math.floor(last.t / 5)}|${videos ? 1 : 0}` : '';
  if (key === cwKey) return; cwKey = key;
  const drop = () => { box.querySelector('.cw-still')?.remove(); box.classList.remove('has-still'); };
  const v = key && (videos || store.get(vlistKey())?.items || []).find(x => x.path === last.path); const url = v ? frameUrl(v, last.t) : '';
  if (!url) return drop();
  const img = new Image(); img.className = 'cw-still'; img.alt = '';
  img.onload = () => { if (cwKey !== key) return; drop(); box.appendChild(img); box.classList.add('has-still'); };
  img.onerror = () => { if (cwKey === key) drop(); };
  img.src = url;
}
async function cwStart() {
  const el = $('cw-video');
  if (cw) { if (el.paused) el.play().catch(() => {}); else el.pause(); return; }
  const last = lastWatched();
  if (!last) return openView('videos');
  carryPick = '';
  $('upnext-play').disabled = true;
  try {
    if (!videos) await loadVideos();
    const v = (videos || []).find(x => x.path === last.path);
    if (!v) return showToast(videosOffline ? 'That video needs your PC, and it is asleep.' : 'That video is no longer there.');
    const k = kept.get(v.path);
    let src = '';
    if (k?.done && navigator.serviceWorker?.controller) src = `/_video/${k.id}/play`;
    else if (k?.done) src = await keptSrc(k);
    else if (v.url) src = TUNNEL_URL + playSrc(v);
    else return showToast('That video needs your PC, and it is asleep.', 'error');
    if (playing) closeVideo(); // one video at a time
    cw = { path: v.path, title: last.title || videoTitle(v.name || v.path.split('/').pop()) };
    el.dataset.resume = last.t || '';
    el.src = src;
    el.play().catch(() => {});
    showContinue();
  } finally { $('upnext-play').disabled = false; }
}
function cwStop() {
  const el = $('cw-video');
  if (cw && el.duration) savePos(cw.path, el.currentTime, el.duration, cw.title);
  el.pause(); cw = null;
  if (el.src.startsWith('blob:')) URL.revokeObjectURL(el.src);
  el.removeAttribute('src'); el.load();
  showContinue();
}
// The line to the PC went in the middle of a video, or came back too late (js/carry.js, 23 Dec 2026)
const lineLost = () => showToast(noNet() ? 'No internet connection. The video carries on by itself when it is back.' : 'Lost your PC for a moment. The video carries on by itself.');
const LINE_GONE = 'Your PC did not come back. Press Play to try again.';
// Background play for one video element (20 Dec 2026): live says whether it is the one in use, meta what the lock screen shows
const bgOn = () => { try { return localStorage.getItem('lair.video.bg') !== '0'; } catch { return true; } };
// the picture for the lock screen: the film's or show's own wide picture when the PC found one, then a frame of the video
function bgPics(v) { const s = showOf(v); const m = (s && s !== SHELF_LINKS ? vmeta.shows[s] : vmeta.films[v.path]) || {}; return [[art(m.back, 1280), '1280x720'], [wideOf(v), '640x360'], [art(m.poster, 400), '400x600']]; }
function bgKeep(el, live, meta) {
  const bg = { hid: 0, was: false, paused: 0 };
  const again = () => { if (!live() || el.ended || document.pictureInPictureElement || !bgOn()) return; el.play().catch(() => {}); };
  el.addEventListener('play', () => {
    const ms = navigator.mediaSession; if (!ms || !live()) return;
    const on = (name, fn) => { try { ms.setActionHandler(name, fn); } catch { /* not this browser */ } };
    try { if (typeof MediaMetadata !== 'undefined') { const m = meta() || {}; ms.metadata = new MediaMetadata({ title: m.title || 'Video', artist: m.artist || 'The Lair', album: m.album || 'The Lair', artwork: (m.pics || [m.pic]).filter(p => p && p[0]).map(([src, sizes]) => ({ src, sizes })) }); } } catch { /* no lock-screen card */ }
    place();
    on('play', () => el.play().catch(() => {})); on('pause', () => { bg.was = false; el.pause(); });
    on('seekbackward', () => { el.currentTime = Math.max(0, el.currentTime - 10); }); on('seekforward', () => { el.currentTime = Math.min(el.duration || 1e9, el.currentTime + 10); });
    on('seekto', (e) => { if (Number.isFinite(e.seekTime)) el.currentTime = e.seekTime; }); on('previoustrack', null);
    const nx = (meta() || {}).next; on('nexttrack', nx ? () => { const go = (meta() || {}).next; if (go) go(); } : null);
  });
  // the line on the lock screen that shows how far the film is, and can be dragged (as a video app's own player has)
  const place = () => { const ms = navigator.mediaSession; if (!ms || !ms.setPositionState || !live() || !Number.isFinite(el.duration) || !el.duration) return; try { ms.setPositionState({ duration: el.duration, playbackRate: el.playbackRate || 1, position: Math.min(el.currentTime, el.duration) }); } catch { /* not this browser */ } };
  for (const n of ['loadedmetadata', 'seeked', 'ratechange', 'pause', 'playing']) el.addEventListener(n, place);
  el.addEventListener('pause', () => { bg.paused = Date.now(); if (bg.was && document.hidden && Date.now() - bg.hid < 1500) { bg.was = false; again(); } });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { bg.was = false; return; }
    bg.hid = Date.now(); bg.was = !!live() && !el.paused;
    if (live() && el.paused && Date.now() - bg.paused < 250) again(); // some browsers pause just before saying the page is hidden
  });
}
function bindContinue() {
  const el = $('cw-video'); let saved = 0;
  bgKeep(el, () => cw, () => { const v = (videos || []).find(x => x.path === cw.path); return { title: cw.title, artist: 'Watchables', pics: v ? bgPics(v) : [] }; });
  el.addEventListener('loadedmetadata', () => { const t = Number(el.dataset.resume); el.dataset.resume = ''; if (t && t < el.duration - 30) el.currentTime = t; });
  el.addEventListener('timeupdate', () => { if (!cw) return; if (Date.now() - saved > 5000) { saved = Date.now(); savePos(cw.path, el.currentTime, el.duration, cw.title); } if (el.duration) $('cw-fill').style.width = `${(el.currentTime / el.duration) * 100}%`; });
  el.addEventListener('play', showContinue);
  el.addEventListener('pause', () => { if (cw && el.duration) savePos(cw.path, el.currentTime, el.duration, cw.title); showContinue(); });
  el.addEventListener('ended', () => { if (cw) { if (!isSeen(cw.path)) markSeen([cw.path], true); savePos(cw.path, 0, 0); } cwStop(); });
  carryOn(el, { live: () => cw, lost: lineLost, failed: (gone) => { if (gone) return showToast(LINE_GONE, 'error'); if (cw) { showToast('That video could not play here. Opening Videos.'); const p = cw.path; cwStop(); openView('videos'); const v = (videos || []).find(x => x.path === p); if (v) playVideo(v, false); } } });
  $('upnext-play').addEventListener('click', cwStart);
  $('cw-frame').addEventListener('click', () => { if (!cw && $('cw-frame').classList.contains('has-still')) cwStart(); });
  $('upnext-open').addEventListener('click', () => { if (cw) return cwFull(); openView('videos'); });
  $('cw-full').addEventListener('click', cwFull);
  $('cw-close').addEventListener('click', cwStop);
}
function cwFull() { const el = $('cw-video'); if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); else el.webkitEnterFullscreen?.(); }

// ================= Resume music on Home (Dec 2026) =================
// The last song, where it stopped (music.js keeps lair.music.last:<who> on the device). The owner always;
// someone else only when the owner switched it on for them in Settings › People (extra "music-resume").
const musicKey = () => `lair.music.last:${whoKey()}`;
const resumeAllowed = () => may('music') && (!isPerson() || (who.extras || []).includes('music-resume'));
let mcState = null; // what music.js last said: playing or not, the song, how far
function showResume() {
  const card = $('tile-resume');
  card.hidden = !resumeAllowed(); if (card.hidden) { showCarry(); return; }
  const last = store.get(musicKey());
  const t = mcState || last;
  const on = !!mcState?.playing;
  card.classList.toggle('playing', on);
  $('mc-kicker').textContent = mcState ? (on ? 'Now playing' : 'Paused') : last ? 'Resume music' : 'Music';
  $('mc-title').textContent = t ? t.title : 'Play something';
  $('mc-sub').textContent = t ? t.artist : 'Your songs and playlists';
  const cur = mcState ? mcState.cur : last?.t || 0; const dur = mcState ? mcState.dur : last?.dur || 0;
  $('mc-line').hidden = !(t && dur);
  $('mc-fill').style.width = dur ? `${Math.min(100, (cur / dur) * 100)}%` : '0%';
  const art = $('mc-art'); const src = t?.cover || '';
  if (art.dataset.src !== src) {
    art.dataset.src = src;
    art.innerHTML = icon('music');
    if (src) { const img = new Image(); img.alt = ''; img.className = 'm-art'; img.onload = () => art.prepend(img); img.src = src; }
  }
  if (!window.lairPlay?.($('mc-play'), on)) $('mc-play').innerHTML = on ? icon('pause') : PLAY_SVG;
  $('mc-play').setAttribute('aria-label', on ? 'Pause' : 'Resume music');
  $('mc-next').hidden = !mcState;
  wallMod?.poke('music');
  showCarry();
}
// One "Carry on" card instead of two (15 Dec 2026: tidy Home): Watchables or Resume music, whichever was used last.
// A video playing in the card always wins; the small switch on the card shows the other one (until something plays).
let carryPick = '';
function showCarry() {
  const v = $('tile-videos'); const m = $('tile-resume'); if (!v || !m) return;
  const vOk = may('movies'); const mOk = !m.hidden; const both = vOk && mOk;
  let pick = vOk ? 'videos' : 'music';
  if (both) {
    if (cw) pick = 'videos';
    else if (carryPick) pick = carryPick;
    else if (mcState?.playing) pick = 'music';
    else pick = (store.get(musicKey())?.at || 0) > (lastWatched()?.at || 0) ? 'music' : 'videos';
  }
  v.classList.toggle('carry-off', both && pick !== 'videos');
  m.classList.toggle('carry-off', both && pick !== 'music');
  $('cw-swap').hidden = !both || !!cw; $('mc-swap').hidden = !both;
}
$('cw-swap').addEventListener('click', () => { carryPick = 'music'; showCarry(); });
$('mc-swap').addEventListener('click', () => { carryPick = 'videos'; showCarry(); });
async function musicNow() {
  const m = wm?.musicModule(); if (m) return m; // it plays in a window
  if (!musicReady) initMusic();
  try { return await musicReady; } catch { return null; }
}
$('mc-play').addEventListener('click', async () => {
  if (!mcState && !store.get(musicKey())) return openView('music');
  if (cw) $('cw-video').pause();
  carryPick = '';
  $('mc-play').disabled = true;
  try { const m = await musicNow(); if (m && !(await m.resume())) openView('music'); }
  finally { $('mc-play').disabled = false; }
});
$('mc-open').addEventListener('click', () => openView('music'));
$('mc-next').addEventListener('click', () => (wm?.musicModule() || music)?.nextSong());
window.addEventListener('lair-music', (e) => {
  const was = !!mcState?.playing && !mcState.away; if (e.detail?.playing && !was) { if (FRAMED) SHELL?.playing(window); else wm?.playing(); }
  if (FRAMED) SHELL?.music(window, e.detail ? { ...e.detail, away: true } : null); else if (wm?.musicModule() && !e.detail?.playing) return; // a window's song shows on Home
  mcState = e.detail; if (current === 'home') showResume(); });

// ================= Home: the order of its cards and apps, set in Edit Home (js/home-edit.js, Dec 2026) =================
const HOME_EDIT_JS = './home-edit.js?v=3';
const HOME_BOXES = { blocks: '#view-home .home-main', tiles: '#view-home .tiles', apps: '#view-home .apps' };
const homeKey = () => `lair.home:${whoKey()}`;
function homeOrder() { // what is on screen now, as { blocks, tiles, apps }
  const out = {};
  for (const [k, sel] of Object.entries(HOME_BOXES)) out[k] = [...(document.querySelector(sel)?.children || [])].map(c => c.dataset.hk).filter(Boolean);
  return out;
}
const homeDefault = homeOrder(); // the page's own order, for Reset
function applyHomeOrder(order = store.get(homeKey())) {
  if (!order) return;
  for (const [k, sel] of Object.entries(HOME_BOXES)) {
    const box = document.querySelector(sel); const list = order[k];
    if (!box || !Array.isArray(list)) continue;
    const kids = [...box.children].filter(c => c.dataset.hk);
    for (const [g, { was }] of k === 'apps' ? Object.entries(GROUPS) : []) if (!list.includes(g)) { const i = list.findIndex((x) => was.includes(x)); if (i >= 0) list.splice(i, 0, g); } // the group takes the first one's place
    const rank = (c) => { const i = list.indexOf(c.dataset.hk); return i < 0 ? 1000 + kids.indexOf(c) : i; }; // new ones go last
    const end = box.querySelector(':scope > .home-end, :scope > .apps-more');
    kids.sort((a, b) => rank(a) - rank(b)).forEach(c => box.insertBefore(c, end));
  }
}
// Only the 8 apps the owner opens most on this device show on Home (15 Dec 2026: tidy Home); All apps shows the rest
// in place. Which 8: taps on Home's apps, counted per device and person (lair.apps.use:<who>), older taps counting less
// (half after 30 days); ties keep the Edit Home order. Worked out when Home loads and when Edit Home ends, never while
// the owner looks at it, so nothing jumps. Edit Home shows them all.
const APPS_SHOWN = 8;
const appsUseKey = () => `lair.apps.use:${whoKey()}`;
function appsUse() {
  const use = store.get(appsUseKey()) || {};
  for (const [g, { was }] of Object.entries(GROUPS)) { const l = use[g] ? [] : was.map((k) => use[k]).filter(Boolean); if (l.length) use[g] = { n: l.reduce((a, u) => a + u.n, 0), at: Math.max(...l.map((u) => u.at || 0)) }; }
  return use;
}
function fitApps() {
  const box = document.querySelector('#view-home .apps'); const more = $('apps-more'); if (!box || !more) return;
  const kids = [...box.children].filter(c => c.dataset.hk);
  kids.forEach(c => c.classList.remove('drawer'));
  const shown = kids.filter(c => !c.hidden && getComputedStyle(c).display !== 'none');
  const extra = shown.length - APPS_SHOWN;
  if (extra < 2) { more.hidden = true; showAllApps(false); return; } // one more app is not worth a button
  const use = appsUse(); const now = Date.now();
  const score = (c) => { const u = use[c.dataset.hk]; return u ? u.n * 0.5 ** ((now - u.at) / 2592e6) : 0; };
  const top = new Set(shown.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, APPS_SHOWN).map(x => x.c));
  shown.forEach(c => c.classList.toggle('drawer', !top.has(c)));
  more.hidden = false; more.dataset.n = extra; showAllApps(box.classList.contains('all'));
}
function showAllApps(on) {
  const box = document.querySelector('#view-home .apps'); const more = $('apps-more'); if (!box || !more) return;
  box.classList.toggle('all', on); more.classList.toggle('open', on); more.setAttribute('aria-expanded', String(on));
  $('apps-more-text').textContent = on ? 'Fewer apps' : `All apps · ${more.dataset.n || ''} more`;
}
$('apps-more').addEventListener('click', () => showAllApps(!$('apps-more').classList.contains('open')));
document.querySelector('#view-home .apps')?.addEventListener('click', (e) => {
  const a = e.target.closest('.apps > [data-hk]'); if (!a || document.body.classList.contains('h-editing')) return;
  const use = appsUse(); const u = use[a.dataset.hk] || { n: 0, at: 0 };
  const now = Date.now(); use[a.dataset.hk] = { n: u.n * 0.5 ** ((now - (u.at || now)) / 2592e6) + 1, at: now };
  store.set(appsUseKey(), use);
});
window.addEventListener('lair-view', () => showAllApps(false)); // leaving Home folds it back
window.addEventListener('lair-edit', (e) => { if (!e.detail?.on) setTimeout(fitApps, 0); });
function loadHomeEdit() {
  import(HOME_EDIT_JS).then(m => m.init({ $, store, showToast, homeKey, homeOrder, homeDefault, applyHomeOrder })).catch(() => {});
}

// ================= StandBy: a bedside clock (js/standby.js, 16 Dec 2026) =================
// The big clock on Home opens it (also Search › StandBy and /lair#standby). Loaded only when opened.
const STANDBY_JS = './standby.js?v=1';
function openStandby() {
  import(STANDBY_JS).then((m) => m.open({ store, api, edge, PC: TUNNEL_URL, may, isPerson, loadDesk, sitePhotoUrl, widgets: () => widgetsMod }))
    .catch(() => showToast('Could not open StandBy. Check your connection.', 'error'));
}
// ================= The wall panel (js/wall.js, 27 Dec 2026): an iPad on a stand shows large tiles =================
let sideMod = null; let wallMod = null;
const wallKept = () => { try { return localStorage.getItem('lair.wall.on') === '1'; } catch { return false; } };
function openWall() {
  if (current !== 'home') openView('home'); // the PC's figures are looked at while Home is the page
  if (may('movies') && !videos) warmVideos();
  import('./wall.js?v=1').then((m) => { wallMod = m; m.open({ $, icon, play: PLAY_SVG, store, api, postJSON, PC: TUNNEL_URL, may, isPerson, who: whoKey(), haptic, showToast, actionSheet, openView, widgets: () => widgetsMod,
    music: () => mcState || store.get(musicKey()), canNext: () => !!mcState, playMusic: () => $('mc-play').click(), nextSong: () => $('mc-next').click(),
    carry: () => { const l = lastWatched(); if (!l || !l.d) return null; const v = (videos || store.get(vlistKey())?.items || []).find((x) => x.path === l.path); return { title: l.title || videoTitle(l.path.split('/').pop()), left: fmtLeft(l.d - l.t), pct: Math.round(Math.min(100, (l.t / l.d) * 100)), pic: v ? frameUrl(v, l.t) : '' }; },
    playCarry: () => { const l = lastWatched(); openView('videos'); whenVideos(() => { const v = l && videos.find((x) => x.path === l.path); if (v) playVideo(v); }); } }); }).catch(() => showToast('Could not open the wall panel. Check your connection.', 'error'));
}
// ================= What's new (js/news.js, 16 Dec 2026) =================
// A small popup a moment after The Lair opens, with what that person hasn't seen yet on this device. Search › What's new
// lists it all. The news itself is written in js/news.js.
// In Watchables the Horizon dock slides out of the way while scrolling down and comes back on the way up or near the top
// (19 Dec 2026: it sat on top of the tiles). Only a class; the slide is CSS, and Classic's taskbar never moves.
{
  let lastY = 0; let tick = 0; const small = matchMedia('(max-width: 700px)'); // phones: every long page (22 Dec 2026)
  const look = () => { tick = 0; const y = window.scrollY; const on = (current === 'videos' && !videoShow) || (small.matches && !selecting && !document.body.classList.contains('m-picking') && !['reader', 'board'].includes(current) && !document.body.classList.contains('h-editing')); if (!on || y < 160 || y < lastY - 6) document.body.classList.remove('dock-away'); else if (y > lastY + 6 && y < lastY + 200) document.body.classList.add('dock-away'); lastY = y; }; // a jump (a page going back to its place) is not a scroll down
  window.addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(look); }, { passive: true });
}
const NEWS_JS = './news.js?v=96';
// New in Watchables, in the same popup (19 Dec 2026
// ). The device keeps a short code for every show episode and film it has
// been told about, per person (lair.news.vids:<who>, kept through Lock: codes only, no names); what the PC lists beyond
// those is new. The first time nothing is new. Videos saved from links are left out. Needs the PC on; it waits at most
// 3.5 s for the list so the popup is not held up.
const landKey = () => `lair.news.vids:${whoKey()}`;
const landCode = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
let landNow = null;
async function landed() {
  if (!may('movies') || pcOnline === false) return '';
  let items = videos;
  if (!items) { try { items = (await Promise.race([api('/api/videos'), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 3500))])).items || []; if (!videos) vlistKeep(items); } catch { return ''; } }
  const top = (v) => (v.folder || '').split('/')[0];
  const all = items.filter((v) => top(v) !== SHELF_LINKS); const codes = all.map((v) => landCode(v.path));
  const had = store.get(landKey()); landNow = codes;
  if (!Array.isArray(had)) { store.set(landKey(), codes); return ''; } // the first time: nothing counts as new
  const old = new Set(had); const fresh = all.filter((v, i) => !old.has(codes[i]));
  if (!fresh.length) { if (had.length !== codes.length) store.set(landKey(), codes); return ''; }
  const size = new Map(); for (const v of all) if (top(v)) size.set(top(v), (size.get(top(v)) || 0) + 1);
  const shows = new Map(); const films = [];
  for (const v of fresh) { const s = top(v); if (s && size.get(s) > 1) shows.set(s, (shows.get(s) || 0) + 1); else films.push(niceOf(v).title || videoTitle(v.name)); }
  const parts = [...shows].map(([s, n]) => `${vmeta?.shows?.[s]?.title || s} (${n === 1 ? 'a new episode' : `${n} new episodes`})`).concat(films);
  return parts.slice(0, 4).join(', ') + (parts.length > 4 ? ` and ${parts.length - 4} more` : '') + '.';
}
function landedSeen() { if (landNow) store.set(landKey(), landNow); }
const newsBusy = () => document.body.classList.contains('standby-on') || document.body.classList.contains('wall-on') || document.body.classList.contains('theatre') || current === 'reader' || document.visibilityState !== 'visible' || document.body.classList.contains('signed-out');
const newsDeps = () => ({ name: () => who.name || '', store, may, isPerson, who: whoKey, openSheet, closeSheet, openView, openStandby, landed, landedSeen, busy: newsBusy });
function checkNews() {
  if (document.body.classList.contains('standby-on') || current === 'reader' || document.visibilityState !== 'visible') return;
  import(NEWS_JS).then((m) => m.check(newsDeps())).catch(() => {});
}
// The place behind Horizon (js/places.js, 22 Dec 2026): grid, dunes, night sea or stars, on this device
const PLACES_JS = './places.js?v=1'; const hasPlaces = () => document.documentElement.hasAttribute('data-glass');
function openPlaces() { import(PLACES_JS).then((m) => { m.picker(openSheet('Choose the place', '<div id="pl-box"></div><p class="sheet-note">On this device only. It rests by itself on a phone, like the grid.</p>').querySelector('#pl-box')); }).catch(() => showToast('Could not open that. Check your connection.', 'error')); }
// The Windows XP colour (js/xp.js, 22 Dec 2026): blue, olive green or silver, Classic only
function openXp() { if (window.xpLook) openSheet('Window colours', `${window.xpLook.html()}<p class="sheet-note">On this device only; the homepage follows. At night everything stays black.</p>`); }
function openNews() { import(NEWS_JS).then((m) => m.list(newsDeps())).catch(() => showToast('Could not open that. Check your connection.', 'error')); }
$('clock-dxb').addEventListener('click', openStandby);
$('clock-dxb').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStandby(); } });

// ================= Widgets either side of Home on wide screens, and the weather (js/widgets.js) =================
const WIDGETS_JS = './widgets.js?v=6';
let widgetsMod = null;
function loadWidgets() {
  const go = () => import(WIDGETS_JS).then((m) => {
    widgetsMod = m;
    m.init({ $, store, api, edge, fmtBytes, ago, dayKey, TUNNEL_URL, openView, showToast, actionSheet, openSheet,
      isPerson, may, who: whoKey(), openRemote, current: () => current, status: () => lastStatus, usage: () => lastUsage, pcHist: () => pcHist, loadDesk, RING_NAMES,
      openPhoto: (items, i) => openLightbox(items[i], items, 'photos') });
  }).catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 400);
}

function initVideos() {
  const el = $('video-el');
  el.addEventListener('loadedmetadata', () => { const t = Number(el.dataset.resume); el.dataset.resume = ''; if (t && t < el.duration - 30) el.currentTime = t; });
  el.addEventListener('timeupdate', () => { if (Date.now() - lastSave > 5000) savePlaying(); });
  el.addEventListener('pause', savePlaying);
  el.addEventListener('ended', () => {
    const next = playing ? nextEpisode(playing.path) : null;
    if (playing && !isSeen(playing.path)) markSeen([playing.path], true);
    if (playing) savePos(playing.path, 0, 0);
    if (playing) smartDownload(playing.path, next);
    syncPosSoon(800);
    if (next && pl?.on && pl.ended()) { showContinue(); return; } // the cinema player counts down to it
    if (next) { showToast(`Next: ${niceOf(next).full}`); playVideo(next); } // the next one of the show starts by itself
    else renderVideos();
    showContinue();
  });
  // subtitles switched off (or back on) in the player stay that way for the next video
  el.textTracks.addEventListener?.('change', () => { if (!el.querySelector('track')) return; store.set(SUBS_KEY, [...el.textTracks].some(t => t.mode === 'showing') ? 'on' : 'off'); });
  carryOn(el, { live: () => playing, lost: () => { lineLost(); pl?.line?.(true); }, back: () => pl?.line?.(false), failed: (gone) => {
    pl?.line?.(false);
    if (gone) return showToast(LINE_GONE, 'error');
    showToast(NATIVE_OK.test(playing.path) || playing.copy ? (kept.get(playing.path)?.done ? "Couldn't play the copy on this device. Remove it and save it again." : "Couldn't play this video. Is your PC on?") : "This phone or computer can't play this kind of file. Use Download instead, or save it as MP4.", 'error');
  } });
  $('video-close').addEventListener('click', closeVideo);
  $('video-lounge').addEventListener('click', sitInLounge);
  vchatInit();
  // Picture in picture (19 Dec 2026): the video floats over other apps and windows. Computers and Android get a
  // button; iPhone has its own in its full-screen player. Android also pops it out by itself when the owner leaves the app.
  const pipOk = !!document.pictureInPictureEnabled && !/iPhone|iPod/.test(navigator.userAgent);
  $('video-pip').hidden = !pipOk;
  $('video-pip').addEventListener('click', () => togglePip());
  $('video-q').addEventListener('click', qualitySheet);
  $('video-cc').addEventListener('click', subsSheet);
  $('video-ear').addEventListener('click', earSheet);
  if (pipOk) {
    try { el.autoPictureInPicture = true; } catch { /* not this browser */ }
    try { navigator.mediaSession?.setActionHandler?.('enterpictureinpicture', () => { if (playing && !el.paused) el.requestPictureInPicture().catch(() => {}); }); } catch { /* not this browser */ }
  }
  // Background play (20 Dec 2026): a video keeps sounding with the phone locked or another app in front. Browsers
  // pause a video themselves the moment the page is hidden; that pause (and only that one, within a moment of hiding) is
  // answered with play again. The lock screen gets the name, picture, play / pause and 10 s skips. Where a phone refuses
  // (iPhone), its lock-screen play button carries on. Off: Settings › Watchables on this device (lair.video.bg = '0').
  // The same for Home's Carry on card and a Gallery video since 20 Dec 2026 (bgKeep, above); the Watch together page has its own copy.
  bgKeep(el, () => playing, () => { // (playing holds only the path and name: the picture comes from the list's own entry)
    const v = (videos || []).find(x => x.path === playing.path); const n = v ? niceOf(v) : { title: playing.title, sub: '' }; const nx = nextEpisode(playing.path);
    return { title: n.title, artist: n.sub && n.sub !== n.title ? n.sub : 'Watchables', album: 'Watchables', pics: v ? bgPics(v) : [], next: nx ? () => playVideo(nx) : null };
  });
  // a picture that does not come (PC asleep, an old file) leaves the film icon showing instead of a broken image
  $('video-list').addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
  $('videos-search').addEventListener('input', (e) => { videoQuery = e.target.value.trim().toLowerCase(); renderVideos(); });
  // Back: out of a show first, then to the page the owner came from (the Gallery, Home or Search)
  $('videos-back').addEventListener('click', () => { if (videoShow) return leaveShow(); openView(videosFrom && videosFrom !== 'videos' ? videosFrom : 'home'); });
  $('videos-cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; if (b.dataset.cat === '?') return surprise(); if (b.dataset.cat === videoCat) return; videoCat = b.dataset.cat; shelfIntro = true; vSwap(() => renderVideos()); });
  // Esc clears the search box, or steps back out of a show ("/" is the Lair's own Search everywhere)
  document.addEventListener('keydown', (e) => {
    if (current !== 'videos' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.overlay.active')) return;
    const box = $('videos-search'); const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (e.key === 'Escape' && e.target === box && box.value) { box.value = ''; videoQuery = ''; renderVideos(); }
    else if (e.key === 'Escape' && !typing && videoShow && !playing) leaveShow();
  });
  $('video-list').addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('ld'); }, true); // pictures fade in as they arrive
  $('videos-add').addEventListener('click', () => $('videos-input').click());
  $('videos-link').addEventListener('click', grabSheet);
  $('videos-tv').addEventListener('click', () => {
    if (isPerson()) return openTv();
    actionSheet('TV', [
      { label: 'TV mode on this screen', icon: 'tv', run: openTv },
      { label: 'Connect a TV (type its code)', icon: 'plus', run: connectTv },
      { label: 'Connected TVs', icon: 'list', run: tvList },
    ]);
  });
  $('videos-input').addEventListener('change', (e) => { queueUploads([...e.target.files], 'Movies'); e.target.value = ''; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') savePlaying(); });
  loadVideos();
}
// The list from last time is shown at once and the PC's fresh one replaces it only if something changed (13 Dec 2026,
//). Home asks for it ahead of time (warmVideos). Forgotten on Lock.
const vlistKey = () => `lair.videoList:${whoKey()}`;
function vlistKeep(items) { const text = JSON.stringify(items); if (text.length < 700000) store.set(vlistKey(), { at: Date.now(), items }); else store.del(vlistKey()); return text; }
let videosWarm = false;
function warmVideos() {
  if (videosWarm || videos || !may('movies')) return; videosWarm = true;
  const go = () => { if (!videos) api('/api/videos').then((d) => { if (!videos) { vlistKeep(d.items || []); cwKey = ''; showContinue(); } }).catch(() => { videosWarm = false; }); };
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
}
const SKELETON = `<div class="vsk" aria-hidden="true"><p class="empty">Loading…</p><div class="vsk-hero"></div>${'<div class="vsk-row"><i></i><i></i><i></i><i></i><i></i><i></i></div>'.repeat(2)}</div>`;
let videosAt = 0; let videosText = ''; // when the PC last gave the list, and what it said
async function loadVideos(quiet) { // quiet === true: only looking again, the page stays as it is unless something changed
  const list = $('video-list'); quiet = quiet === true && !!videos; const wasOff = videosOffline;
  let shown = ''; let read = false;
  if (!videos) {
    const had = store.get(vlistKey());
    const hm = store.get(vmetaKey()); if (hm && hm.shows && hm.films) { vmeta = hm; vmetaN++; }
    if (had && Array.isArray(had.items) && Date.now() - had.at < 36 * 3600e3) { await readKept(); read = true; videos = had.items; videosOffline = false; shown = JSON.stringify(had.items); renderVideos(); }
    else list.innerHTML = SKELETON;
  }
  const asked = api('/api/videos'); asked.catch(() => {}); // asked while the downloads are read
  if (!read) await readKept();
  loadMeta(); syncPos();
  try {
    const fresh = (await asked).items || []; videosOffline = false;
    const text = vlistKeep(fresh); const same = text === videosText; videosAt = Date.now(); videosText = text;
    if (quiet && same && !wasOff) return;
    if (shown && text === shown) { $('videos-add').disabled = false; $('videos-link').disabled = false; return; } // nothing changed: leave the page as it is
    videos = fresh;
  }
  catch (e) {
    if (quiet && (playing || !e.offline)) return;
    $('videos-add').disabled = !!e.offline; $('videos-link').disabled = !!e.offline;
    const mine = [...kept.values()].filter(m => m.done);
    if (e.offline && mine.length) { // PC asleep or no signal: what is saved here still plays
      videosOffline = true;
      videos = mine.map(m => ({ name: m.name, path: m.path, size: m.size, folder: m.folder, modified: m.savedAt, subs: m.subs, thumb: m.thumb }));
      renderVideos(); showKeptSpace(); return;
    }
    videos = null;
    list.innerHTML = e.offline
      ? `<div class="offline"><span class="tile-icon violet">${icon('moon')}</span><strong>Your PC is asleep</strong><p>Videos live on it, so they come back when it's on. Videos you save on this device play any time.</p><button class="btn" id="btn-retry-videos">Try again</button></div>`
      : `<p class="empty">${esc(e.message)}</p>`;
    $('btn-retry-videos')?.addEventListener('click', loadVideos);
    return;
  }
  $('videos-add').disabled = false; $('videos-link').disabled = false;
  renderVideos(); showKeptSpace();
}
// A folder inside Movies is a show: its videos are the episodes, in name order ("S01E02" before "S01E10").
// ...unless the folder holds one video that is not an episode: that is a film in its own folder
const EP_NAME = /s\d{1,2}[ ._-]?e\d{1,3}|\b\d{1,2}x\d{2}\b/i;
let soloFor = null; let solo = new Set();
const showOf = (v) => {
  if (soloFor !== videos) {
    soloFor = videos; const n = new Map();
    for (const x of videos || []) { const top = (x.folder || '').split('/')[0]; if (top && top !== 'Downloads') n.set(top, n.has(top) ? null : x); }
    solo = new Set([...n].filter(([, x]) => x && !EP_NAME.test(x.name)).map(([top]) => top));
  }
  const parts = (v.folder || '').split('/'); const top = parts[0];
  if (top === 'Downloads' && parts[1]) return parts[1] + LIST_MARK;   // a playlist saved from a link: one tile, like a show
  return solo.has(top) ? '' : top;
};
// A playlist saved from a link (20 Dec 2026) sits in Movies › Downloads › <its name>. It is treated like a show
// (one tile, its videos in order, the next one plays by itself) but stays under From links. Its key is the folder's name
// with an unseen mark at the end, so it can never be mistaken for a real show's folder and still reads as its name.
const LIST_MARK = '\u200b';
const isList = (s) => typeof s === 'string' && s.endsWith(LIST_MARK);
const listTitle = (v, t) => (String(v.folder || '').startsWith('Downloads/') ? String(t).replace(/^\d{2,3} (?=\S)/, '') : t); // without the "07 " that keeps the order
// A film series (20 Dec 2026): films the PC found to belong together (a trilogy, a saga; `saga` in what it
// looked up) are one tile under Films when two or more are here, and open like a show with the films in the order they
// came out. Everywhere else they stay films. The key is the series' name with its own unseen mark.
const SAGA_MARK = '\u200c';
const isSaga = (s) => typeof s === 'string' && s.endsWith(SAGA_MARK);
const plainShow = (s) => (isSaga(s) ? s.slice(0, -1) : s);
let sagaFor = null; let sagaN = -1; let sagaBy = new Map(); let sagaAll = new Map();
const sagas = () => {
  if (sagaFor !== videos || sagaN !== vmetaN) {
    sagaFor = videos; sagaN = vmetaN; sagaBy = new Map(); sagaAll = new Map(); const seenTitle = new Set();
    for (const v of videos || []) {
      const m = vmeta.films[v.path]; if (!m || !m.saga || showOf(v)) continue;
      const t = String(m.title || '').toLowerCase() + '|' + (m.year || ''); if (seenTitle.has(t)) continue; seenTitle.add(t); // a film kept twice counts once
      const k = m.saga + SAGA_MARK; const l = sagaAll.get(k); if (l) l.push(v); else sagaAll.set(k, [v]);
    }
    const when = (v) => { const m = vmeta.films[v.path]; return m.out || String(m.year || 9999); };
    for (const [k, l] of sagaAll) { if (l.length < 2) { sagaAll.delete(k); continue; } l.sort((a, b) => when(a).localeCompare(when(b)) || byName(a, b)); for (const v of l) sagaBy.set(v.path, k); }
  }
  return sagaAll;
};
const sagaOf = (v) => (sagas(), sagaBy.get(v.path) || '');
let epFor = null; let epMap = null; // each show's episodes in order, worked out once per list of videos
const byName = (a, b) => `${a.folder}/${a.name}`.localeCompare(`${b.folder}/${b.name}`, undefined, { numeric: true, sensitivity: 'base' });
const episodes = (show) => {
  if (isSaga(show)) return (sagas().get(show) || []).slice();
  if (epFor !== videos) { epFor = videos; epMap = new Map(); for (const v of videos || []) { const s = showOf(v); if (!s) continue; const l = epMap.get(s); if (l) l.push(v); else epMap.set(s, [v]); } for (const l of epMap.values()) l.sort(byName); }
  return (epMap.get(show) || []).slice();
};
function nextEpisode(path) {
  const v = (videos || []).find(x => x.path === path); if (!v || !(showOf(v) || sagaOf(v))) return null;
  const eps = episodes(showOf(v) || sagaOf(v)); const i = eps.findIndex(x => x.path === path);
  return i >= 0 && i < eps.length - 1 ? eps[i + 1] : null;
}
let videoShow = ''; // the show that is open, '' for the top list
let videosFrom = ''; // the page Watchables was opened from
let shelfIntro = true; // the tiles come in one after another when the owner arrives, not on every repaint
// a row's tiles come in when the row is first seen; its page marks need the row to be laid out
const shelfSeen = 'IntersectionObserver' in window ? new IntersectionObserver((list) => list.forEach((e) => { if (!e.isIntersecting) return; shelfSeen.unobserve(e.target); e.target.classList.add('in'); e.target._mark?.(); }), { rootMargin: '0px 0px -4% 0px' }) : null;
let videoCat = ''; // Watchables' buttons: '' (everything, in rows) | shows | films | links | mine | explore
// Explore and the watchlist (19 Dec 2026): js/explore.js, loaded the first time it is opened. What is out there
// (the PC asks the film list), and one watchlist everyone adds to so the owner knows what to get.
const EXPLORE_JS = './explore.js?v=4'; let exMod = null; let exN = 0; let exAsked = false; let exWanted = '';
const exNorm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
function exHave(title, kind) { // is it in the Lair already? by name
  const t = exNorm(title); if (!t || !videos) return false;
  if (kind === 'tv') return videos.some((v) => { const s = showOf(v); return s && s !== SHELF_LINKS && (exNorm(s) === t || exNorm(vmeta.shows[s]?.title) === t); });
  return videos.some((v) => !showOf(v) && exNorm(videoTitle(v.name).replace(/\s*\(\d{4}\)\s*$/, '')) === t) || Object.values(vmeta.films || {}).some((f) => exNorm(f?.title) === t);
}
// what of the library answers to these words, for Explore's one search: shows first, then films
function exLib(q) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean); if (!w.length || !videos) return [];
  const fits = (...t) => { const s = t.filter(Boolean).join(' ').toLowerCase(); return w.every((x) => s.includes(x)); };
  const out = []; const shows = new Set(); const pic = (m, v) => (m?.poster ? art(m.poster, 400) : v?.thumb ? wideOf(v) : '');
  for (const v of videos) {
    const s = showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : '';
    if (s) { if (shows.has(s)) continue; shows.add(s); const m = vmeta.shows[s]; if (fits(s, m?.title)) out.push({ title: m?.title || plainShow(s), sub: `${episodes(s).length} ${isList(s) ? 'videos' : 'episodes'}`, pic: pic(m, episodes(s).find((e) => e.thumb)), what: trWhat({ show: s }), about: m?.summary || '', show: 1, run: () => { videoCat = ''; openShow(s); } }); continue; }
    const m = vmeta.films[v.path]; const n = niceOf(v); if (fits(n.title, videoTitle(v.name), v.name)) out.push({ title: n.title, sub: [m?.year, m?.min ? fmtLeft(m.min * 60).replace(/ left$/, '') : ''].filter(Boolean).join(' · ') || 'Film', pic: pic(m, v), what: trWhat({ v }), about: m?.summary || '', run: () => playVideo(v) });
  }
  return out.sort((a, b) => (b.show || 0) - (a.show || 0)).slice(0, 18);
}
function exCount(n) { if (n === exN) return; exN = n; const b = document.querySelector('#videos-cats [data-cat="explore"]'); if (b) b.innerHTML = `Explore${n ? `<b class="dl-n">${n}</b>` : ''}`; }
async function openExplore(el) {
  try { exMod ||= await import(EXPLORE_JS); } catch { showToast('Explore could not load. Check the connection.', 'error'); return; }
  await trLoad(); if (videoCat !== 'explore') return;
  exMod.render(el, { api, post: postJSON, esc, toast: showToast, sheet: openSheet, closeSheet, have: exHave, owner: !isPerson(), free: labOn('freefilms'), count: exCount, swap: vSwap, reload: () => loadVideos(), trailer: trMod, lib: exLib,
    find: (title) => { videoCat = ''; videoQuery = title.toLowerCase(); $('videos-search').value = title; renderVideos(); } });
  if (exWanted) { exMod.search(exWanted); exWanted = ''; }
}
// how many wait on the watchlist, for the owner's button: asked once per visit
async function exPeek() { if (exAsked || isPerson() || videosOffline) return; exAsked = true; try { const d = await api('/api/explore/list'); exCount((d.items || []).filter((x) => !x.got).length); } catch { /* an older PC */ } }
const videoSeason = {}; // show -> the season picked on its page

function videoRow(v, { progress = false } = {}) {
  const pos = positions(); const p = pos[v.path];
  const title = v.title || videoTitle(v.name);
  const k = kept.get(v.path); const here = !!k?.done; const saving = vdl.active?.path === v.path || vdl.queue.some(q => q.path === v.path);
  const sub = v.folder && v.folder !== videoShow ? (videoShow && v.folder.startsWith(`${videoShow}/`) ? v.folder.slice(videoShow.length + 1) : v.folder) : '';
  const meta = saving ? `Downloading… ${vdl.active?.path === v.path ? dlPct() : 0}%`
    : [p ? fmtLeft(p.d - p.t) : '', fmtBytes(v.size), sub, v.subs?.length ? 'subtitles' : '', playsHere(v) || kept.get(v.path)?.copy ? '' : v.ipc === 'making' ? `getting ready for iPhone ${v.ipcPct || 0}%` : v.ipc === 'waiting' ? 'getting ready for iPhone' : 'may not play on iPhone', k && !k.done ? 'part downloaded' : ''].filter(Boolean).join(' · ');
  const row = document.createElement('div'); row.className = `item${playing && playing.path === v.path ? ' now' : ''}`; row.dataset.path = v.path;
  row.innerHTML = `<button class="item-main" title="${esc(v.name)}"><span class="thumb k-video v-poster">${icon('film')}${v.thumb ? `<img src="${esc(picUrl(v.thumb))}" alt="" loading="lazy" decoding="async">` : ''}${p && p.d ? `<i class="v-prog" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></i>` : ''}</span><span class="item-text"><span class="item-name">${esc(title)}</span><span class="item-meta">${here ? `<span class="m-saved" title="Downloaded on this device">${icon('check')}</span>Downloaded · ` : ''}${esc(meta)}</span>${progress && p ? `<span class="v-bar"><span style="width:${Math.min(100, Math.round((p.t / p.d) * 100))}%"></span></span>` : ''}</span></button>
    <button class="item-more" aria-label="More for ${esc(title)}">${icon('more')}</button>`;
  row.querySelector('.item-main').addEventListener('click', () => playVideo(v));
  row.querySelector('.item-more').addEventListener('click', () => videoActions(v));
  return row;
}
function videoActions(v) {
  const p = positions()[v.path]; const title = niceOf(v).full;
  const k = kept.get(v.path); const here = !!k?.done; const saving = vdl.active?.path === v.path || vdl.queue.some(q => q.path === v.path);
  const acts = [{ label: p ? 'Carry on watching' : 'Play', icon: 'play', run: () => playVideo(v) }];
  if (p) acts.push({ label: 'Play from the start', icon: 'prev', run: () => { savePos(v.path, 0, 0); playVideo(v); } });
  if (canKeep && saving) acts.push({ label: 'Stop downloading', icon: 'x', run: () => removeFromDevice(v.path) });
  else if (canKeep && here) acts.push({ label: 'Remove the download', icon: 'x', run: () => removeFromDevice(v.path) });
  else if (canKeep && v.url) acts.push({ label: k ? 'Finish downloading' : 'Download to this device', icon: 'down', run: () => saveOnDevice(v) });
  if (!isPerson() && v.url && !videosOffline) acts.push(tg?.path === v.path ? { label: 'Watching together: the link', icon: 'link', run: () => tgSheet(v, tg.id) } : { label: 'Watch together', icon: 'link', run: () => tgStart(v) });
  acts.push(isSeen(v.path) ? { label: 'Mark as not watched', icon: 'undo', run: () => setWatched([v], false) } : { label: 'Mark as watched', icon: 'check', run: () => setWatched([v], true) });
  { const w = trMod?.on() ? trWhat({ v }) : null; if (w) acts.push({ label: 'Trailer', icon: 'film', run: async () => { const t = await trMod.find(w); if (t) trMod.show({ title: w.title, pic: '' }, t.yt); else showToast('There is no trailer of this one.'); } }); }
  if (v.url) acts.push({ label: 'Get the original file', icon: 'save', run: () => downloadItem(v) });
  if (!isPerson() && v.url) acts.push({ label: 'Delete from your PC', icon: 'x', danger: true, run: () => deleteItem(v, loadVideos) });
  actionSheet(title, acts);
}
// ---- Watch together (14 Dec 2026
// ) ----
// ••• on a film or episode makes a link for that one video (the PC keeps the room a day, lair-server together.js).
// Whoever opens ibadhasan.com/watch#<id> plays it without a sign-in, in step with the owner (js/together.js on both sides).
const TG_JS = './together.js?v=2';
let tg = null; // { id, path, room, here }
const tgUrl = (id) => `${location.origin}/watch#${id}`;
async function tgStart(v) {
  let id;
  try {
    const known = (store.get('lair.tg') || {})[v.path]; // a link made earlier today for this video is used again
    if (known && Date.now() - known.at < 23 * 3600e3 && (await fetch(`${TUNNEL_URL}/api/together/${known.id}`, { cache: 'no-store' }).catch(() => null))?.ok) id = known.id;
    if (!id) { id = (await postJSON('/api/together', { path: v.path, t: positions()[v.path]?.t || 0 })).id; store.set('lair.tg', { [v.path]: { id, at: Date.now() } }); }
  } catch (e) { return showToast(e.offline ? 'Your PC needs to be on for this.' : e.message, 'error'); }
  tgSheet(v, id);
}
function tgSheet(v, id) {
  const url = tgUrl(id); const on = tg?.id === id;
  const body = openSheet('Watch together', `<p class="sheet-note">Send this link. Whoever opens it watches <b>${esc(niceOf(v).full)}</b> with you, with no sign-in: when either of you plays, pauses or moves the film, it does the same for the other. The link opens this one video only, works for a day, and only while your PC is on.</p>
    <label class="field"><span>Link</span><input type="text" id="tg-url" readonly value="${esc(url)}"></label>
    <div class="sh-btns">${navigator.share ? `<button class="btn" id="tg-send">${icon('upload')}Send</button>` : ''}<button class="btn" id="tg-copy">${icon('link')}Copy link</button></div>
    <button class="btn btn-primary btn-block tg-go" id="tg-go">${icon('playf')}${on ? 'Back to the film' : 'Start watching'}</button>
    ${on ? `<button class="btn btn-block tg-end" id="tg-end">${icon('x')}End watching together</button>` : ''}`);
  body.querySelector('#tg-url').addEventListener('focus', (e) => e.target.select());
  body.querySelector('#tg-copy').addEventListener('click', () => copyText(url));
  body.querySelector('#tg-send')?.addEventListener('click', () => navigator.share({ title: 'Watch together', url }).catch(() => {}));
  body.querySelector('#tg-go').addEventListener('click', () => { closeSheet(); if (!on) tgJoin(v, id); });
  body.querySelector('#tg-end')?.addEventListener('click', () => { closeSheet(); tgEnd(); });
}
async function tgJoin(v, id, lounge = false) {
  tgLeave();
  let mod; try { mod = await import(TG_JS); } catch { return showToast('Could not start watching together. Check the connection.', 'error'); }
  tg = { id, path: v.path, here: [], room: null, lounge }; // before playVideo, which would otherwise leave the room
  if (!lounge || playing?.path !== v.path) playVideo(v, false); // a Lounge room made for the film already playing leaves it running
  tg.room = mod.join({ base: TUNNEL_URL, id, video: $('video-el'), name: isPerson() ? who.name || who.username : 'Ibad', onEvent: (e) => {
    if (!tg || tg.id !== id) return;
    if (e.here) { tg.here = e.here; tgPill(); }
    if (e.joined) showToast(`${e.joined} joined`);
    if (e.left) showToast(`${e.left} left`);
    if (e.by) tgPill(`${e.by} ${e.playing ? 'pressed play' : 'paused'}`);
    if (e.blocked) { tgPill('Tap play to join in'); $('video-el').addEventListener('play', () => tg?.room?.sync(), { once: true }); } // the browser wanted a tap: go to where the others are, not back to where this one stood
    if (e.lost) tgPill('Connection lost…');
    if (e.back) tgPill();
    if (e.end) { tg.room = null; tgLeave(); showToast(e.why || 'Watching together has ended.'); }
  } });
  tgPill(); loungeTell();
}
let tgFlash = 0;
function tgPill(text) {
  let el = $('tg-pill');
  if (!tg) { el?.remove(); return; }
  if (tg.lounge && tg.here.length < 2 && !text) { el?.remove(); return; } // alone in a Lounge room: nothing to say
  if (!el) {
    el = document.createElement('div'); el.id = 'tg-pill'; el.className = 'tg-pill';
    el.innerHTML = `<i class="tg-dot"></i><span class="tg-text"></span><button class="tg-btn" data-tg="link" aria-label="The link" title="The link">${icon('link')}</button><button class="tg-btn" data-tg="end" aria-label="End watching together" title="End watching together">${icon('x')}</button>`;
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-tg]'); if (!b || !tg) return; const v = videos?.find(x => x.path === tg.path); if (b.dataset.tg === 'end') tgEnd(); else if (v) tgSheet(v, tg.id); });
    document.body.appendChild(el);
  }
  const n = tg.here.length;
  el.querySelectorAll('.tg-btn').forEach((b) => { b.hidden = !!tg.lounge; }); // a Lounge room has no link, and closes by itself
  el.querySelector('.tg-text').textContent = text || (n > 1 ? `Together · ${n} watching` : 'Together · waiting for them');
  clearTimeout(tgFlash); if (text) tgFlash = setTimeout(() => tgPill(), 3500);
}
// stop following the line on this device; the link itself keeps working until it is ended
function tgLeave() { if (!tg) return; try { tg.room?.leave(); } catch {} tg = null; clearTimeout(tgFlash); $('tg-pill')?.remove(); loungeTell(); }
// ---- The Lounge while watching (16 Dec 2026
// ) ----
// The player has Sit in the Lounge (the voice room of js/comms.js; the microphone stays off until the owner taps it). Whoever
// sits in the Lounge and plays a video gets a room for it on the PC by itself (lair-server together.js, { lounge: true }:
// one per video, gone three minutes after the last one left), and the Lounge is told what is on (comms.js setWatch).
// The others see "<name> is watching <title>" with Join, which lands here in loungeJoin. For anyone with both
// Communication and the Videos area; a link the owner made by hand (above) is told to the Lounge the same way.
const inLounge = () => !!commsMod?.inVoice();
function loungeBtn() { const show = may('chat') && !inLounge(); $('video-lounge').hidden = !show; pl?.lounge(show); $('video-msg').hidden = !inLounge(); $('vchat-open').hidden = !inLounge(); if (!inLounge()) vchatClose(); }
// Chat over the film (20 Dec 2026): in the Lounge, a line typed in the player shows for a few seconds over the
// picture on everyone's device (straight between the devices, comms.js sayLine; kept nowhere). No film open: a small note.
function vchatShow(name, text, mine) {
  if ($('video-card').hidden) { if (!mine) showToast(`${name}: ${text}`); return; }
  const box = $('vchat-list'); const el = document.createElement('div'); el.className = `vchat-b${mine ? ' mine' : ''}`;
  el.innerHTML = `<b>${esc(name)}</b>${esc(text)}`; box.appendChild(el);
  while (box.childElementCount > 4) box.firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, 7000);
}
function vchatClose() { const f = $('vchat-in'); if (!f.hidden) { f.hidden = true; f.querySelector('input').blur(); } }
function vchatOpen() { if (!inLounge()) return; const f = $('vchat-in'); f.hidden = false; f.querySelector('input').focus(); }
function vchatInit() {
  const f = $('vchat-in'); const input = f.querySelector('input');
  $('video-msg').addEventListener('click', vchatOpen); $('vchat-open').addEventListener('click', vchatOpen);
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); vchatClose(); } }); // the player's own keys (space, F, arrows) stay out of the typing
  input.addEventListener('keyup', (e) => e.stopPropagation()); input.addEventListener('keypress', (e) => e.stopPropagation());
  input.addEventListener('blur', () => { if (!input.value) setTimeout(() => { if (document.activeElement !== input) f.hidden = true; }, 150); });
  f.addEventListener('submit', (e) => {
    e.preventDefault(); const t = input.value.trim(); if (!t) return vchatClose();
    const n = commsMod?.sayLine(t) || 0; input.value = '';
    if (n) vchatShow('You', t, true); else showToast('Nobody else in the Lounge got that: they are not there, or need to reload The Lair.');
    vchatClose();
  });
}
async function sitInLounge() {
  if (!may('chat') || inLounge()) return;
  let m; try { m = await loadComms(); } catch { return showToast('Could not reach the Lounge. Check your connection.', 'error'); }
  await m.joinVoice({ muted: true });
  if (m.inVoice()) showToast(store.get('lair.lounge.ptt') === 1 ? 'You are in the Lounge. Hold Talk to speak.' : 'You are in the Lounge. Your microphone is off until you tap it.');
}
function loungeVoice(on) { // the owner sat down in the Lounge, or left it
  loungeBtn();
  if (!on) return;
  const v = playing && videos?.find((x) => x.path === playing.path);
  if (v && $('video-card').hidden === false) loungeShare(v);
  loungeTell();
}
async function loungeShare(v) {
  if (!inLounge() || !may('movies') || !v.url || videosOffline || tg) return;
  const el = $('video-el'); let r;
  try { r = await postJSON('/api/together', { path: v.path, lounge: true, playing: !el.paused && !el.ended, t: el.currentTime || Number(el.dataset.resume) || 0 }); } catch { return; } // quietly: the film goes on by itself
  if (!r?.id || r.lounge !== true || !inLounge() || playing?.path !== v.path || tg) return;
  tgJoin(v, r.id, true);
}
function loungeTell() { commsMod?.setWatch(tg && playing ? { id: tg.id, path: tg.path, title: playing.title } : null); }
async function loungeJoin(w) {
  if (!w?.id || !may('movies')) return;
  if (tg?.id === w.id) { if (current !== 'videos') openView('videos'); return; }
  if (!videos) { try { await loadVideos(); } catch { /* said below */ } }
  const v = videos?.find((x) => x.path === w.path);
  if (!v || !v.url || videosOffline) return showToast(videosOffline ? 'That needs the PC, and it is asleep.' : 'That video could not be found.', 'error');
  tgJoin(v, w.id, true);
}
async function tgEnd() {
  if (!tg) return; const id = tg.id; tgLeave(); store.del('lair.tg');
  try { await api(`/api/together/${id}`, { method: 'DELETE' }); showToast('Watching together ended. The link no longer works.', 'success'); } catch (e) { showToast(e.message, 'error'); }
}
let shelfRows = new Map(); let shelfY = 0; // where the page was when a show was opened: Back returns there
// A change of page inside Watchables (a kind, a show, back): Horizon cross-fades the old into the new, where the browser
// can (opacity only, 0.22 s, off when the device asks for less motion). Classic changes at once, as XP did.
function vSwap(change) {
  const calm = !document.documentElement.hasAttribute('data-glass') || !document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm) return change();
  document.documentElement.classList.add('v-swap');
  const off = () => document.documentElement.classList.remove('v-swap'); let done = false; const once = () => { if (!done) { done = true; change(); } };
  try { const t = document.startViewTransition(once); t.finished.then(off, off); t.ready.catch(() => {}); setTimeout(off, 900); }
  catch { off(); once(); }
}
// What is chosen changes at once (a quick second tap must see it); only the drawing waits for the fade.
function openShow(show) { shelfY = window.scrollY; videoShow = show; shelfIntro = true; vSwap(() => { renderVideos(); window.scrollTo({ top: 0 }); }); }
function leaveShow() { videoShow = ''; vSwap(() => { renderVideos(); window.scrollTo({ top: shelfY }); }); }
function renderVideos() { const own = !pass; if (own) pass = {}; try { return renderVideosNow(); } finally { if (own) pass = null; } }
function renderVideosNow() {
  const list = $('video-list'); if (!videos) return;
  if (!list._peek) { list._peek = true; peekWire(list); }
  $('videos-asleep').hidden = !videosOffline;
  // the same page again (a timer, a save that changed nothing here)? leave it: no flicker, pictures stay
  const shelfSig = JSON.stringify([vmetaN, videos.length, videos[0]?.path, videos.map(v => (v.ipc || '') + (v.ipcPct || '') + (v.modified || '')).join(), videosOffline, playing?.path || '', positions(), upNext(), seenAll(), [...kept.values()].map(k => k.path + (k.done ? 1 : 0)).join(), vdl.active?.path || '', vdl.queue.length]); // everything the rows page shows
  const sig = JSON.stringify([shelfSig, videoCat, videoShow, videoQuery, videoSeason]);
  if (!shelfIntro && list._sig === sig && list._first && list._first === list.firstElementChild) return;
  const rowsNow = [...list.querySelectorAll('.vs-row')]; if (rowsNow.length) shelfRows = new Map(rowsNow.map(r => [r.dataset.t, r.querySelector('.vs-track').scrollLeft]));
  const rowAt = shelfRows; // kept across a show's page too, so Back finds every row where the owner left it
  queueMicrotask(() => {
    list._sig = sig; list._first = list.firstElementChild;
    for (const r of list.querySelectorAll('.vs-row')) { const x = rowAt.get(r.dataset.t); if (x) { const t = r.querySelector('.vs-track'); t.style.scrollBehavior = 'auto'; t.scrollLeft = x; t.style.scrollBehavior = ''; r.classList.add('in'); r._mark?.(); } }
  });
  const head = (text) => { const h = document.createElement('h2'); h.className = 'section-title tight v-head'; h.textContent = text; return h; };
  const exOn = videoCat === 'explore' && !videoQuery && !videoShow && !videosOffline;
  $('videos-search').closest('.search').classList.toggle('ex-away', exOn); // Explore has the one search, and it looks through the library too
  // The rows page is the heavy one (hundreds of cards). Leaving it for a show, a kind or a search sets it aside whole;
  // coming back puts it in again as it was (pictures loaded, rows where the owner left them) unless something on it changed.
  const mainNow = !videoCat && !videoShow && !videoQuery && videos.length > 0;
  clearTimeout(list._more);
  if (list._onShelf) { list._onShelf = false; const f = document.createDocumentFragment(); f.append(...list.childNodes); list._stash = f; }
  if (mainNow && list._stash && list._stashSig === shelfSig) {
    list.innerHTML = ''; list.classList.remove('fresh', 'ex'); list.classList.add('shelf'); list.appendChild(list._stash); list._stash = null; list._onShelf = true; shelfIntro = false;
    paintCats(); return;
  }
  if (mainNow) { list._stash = null; list._stashSig = shelfSig; }
  if (!exOn || !list.querySelector('.ex-head')) list.innerHTML = '';
  list.classList.remove('shelf'); list.classList.toggle('ex', exOn);
  const frag = document.createDocumentFragment();
  paintCats();
  function paintCats() {
  const cats = $('videos-cats'); cats.hidden = !!videoQuery || !!videoShow || !videos.length;
  if (!cats.hidden) {
    const has = { shows: videos.some(v => showOf(v) && showOf(v) !== SHELF_LINKS && !isList(showOf(v))), films: videos.some(v => !showOf(v)), links: videos.some(v => showOf(v) === SHELF_LINKS || isList(showOf(v))), mine: !videosOffline && canKeep, explore: !videosOffline && may('movies') };
    if (videoCat && !has[videoCat]) videoCat = '';
    cats.innerHTML = [['', 'All'], ['shows', 'Shows'], ['films', 'Films'], ['links', 'Youtubed'], ['mine', 'Downloads'], ['explore', 'Explore']].filter(([k]) => !k || has[k]).map(([k, label]) => `<button class="pill-btn${k === videoCat ? ' on' : ''}${k === 'mine' ? ' dl-cat' : ''}" data-cat="${k}">${k === 'mine' ? icon('down') : ''}${label}${k === 'mine' && [...kept.values()].some(m => m.done) ? `<b class="dl-n">${[...kept.values()].filter(m => m.done).length}</b>` : ''}${k === 'explore' && exN ? `<b class="dl-n">${exN}</b>` : ''}</button>`).join('') + `<button class="pill-btn vs-lucky" data-cat="?">${icon('shuffle')}Surprise me</button>`;
    const on = cats.querySelector('.on'); if (on && cats.scrollWidth > cats.clientWidth) cats.scrollLeft = Math.max(0, on.offsetLeft - cats.offsetLeft - 24); // phones: the chosen kind in sight
  }
  }

  if (exOn) { list.classList.remove('fresh'); shelfIntro = false; openExplore(list); return; }
  exPeek();

  if (videoQuery) { // a search looks through everything, shows included
    const hits = videos.filter(v => `${videoTitle(v.name)} ${v.name} ${v.folder}`.toLowerCase().includes(videoQuery));
    if (!hits.length) {
      list.innerHTML = `<p class="empty">Nothing called \u201c${esc(videoQuery)}\u201d here. Try fewer letters${videosOffline ? '.</p>' : ', or look for it elsewhere.</p><p class="ex-more"><button class="btn" id="v-elsewhere">Look in Explore</button></p>'}`;
      $('v-elsewhere')?.addEventListener('click', () => { const q = $('videos-search').value.trim(); $('videos-search').value = ''; videoQuery = ''; exWanted = q; videoCat = 'explore'; renderVideos(); });
      return;
    }
    // shows whose name matches come first, each once; then the films and episodes
    const names = [...new Set(videos.map(showOf).filter(n => n && n !== SHELF_LINKS && n.toLowerCase().includes(videoQuery)))];
    const grid = document.createElement('div'); grid.className = 'vs-grid'; grid.setAttribute('role', 'list');
    names.slice(0, 12).forEach(n => grid.appendChild(showCard({ show: n, n: episodes(n).length })));
    hits.filter(v => !names.includes(showOf(v))).slice(0, 120).forEach(v => grid.appendChild(shelfCard(v)));
    list.classList.add('shelf'); list.classList.remove('fresh'); frag.appendChild(grid); // no arriving while the owner types
    list.appendChild(frag); shelfIntro = false; return;
  }
  if (videoShow && !episodes(videoShow).length) videoShow = '';
  list.classList.toggle('fresh', shelfIntro);
  if (videoShow) { frag.appendChild(showPage(videoShow)); list.appendChild(frag); shelfIntro = false; return; } // a show's own page
  if (!videos.length) {
    list.innerHTML = `<p class="empty">${isPerson() ? 'No videos yet.' : 'No videos yet. Tap + to add some, or put them in the Movies folder on your PC.'}</p>`;
    return;
  }
  list.classList.add('shelf');
  renderShelf(frag, list);
  list.appendChild(frag);
  if (mainNow) list._onShelf = true;
  shelfIntro = false;
}

// ---- a show's page (13 Dec 2026, "name the section watchables") ----
// The big picture with where the owner is in it and Play / Resume, a button per season, then that season's episodes:
// picture, "16. The Name", how much is left, the line of progress. Names come from the file names (epOf).
function showPage(show) {
  const eps = episodes(show); const pos = positions();
  const seasons = [...new Set(eps.map(v => epOf(v).s))].sort((x, y) => x - y);
  const going = eps.filter(v => pos[v.path]).sort((x, y) => pos[y.path].at - pos[x.path].at)[0];
  const seen = seenAll(); const nSeen = eps.filter(v => seen[v.path]?.on).length;
  const up = going || eps.find(v => !seen[v.path]?.on) || eps[0]; const ui = epOf(up); const p = pos[up.path];
  let season = videoSeason[show] ?? ui.s; if (!seasons.includes(season)) season = seasons[0];
  const tag = (e) => `${e.s ? `S${e.s} ` : ''}${e.e ? `E${e.e}` : ''}`.trim();
  const saga = isSaga(show); const fmOf = (v) => (saga ? vmeta.films[v.path] : null) || null;
  const sm = vmeta.shows[show]; const name = sm?.title || plainShow(show);
  const pic = (sm && art(sm.back)) || (fmOf(up)?.back && art(fmOf(up).back)) || (up.preview ? picUrl(up.preview) : wideOf(up) || wideOf(eps.find(v => v.thumb)));
  const facts = sm ? [sm.year ? (sm.endYear && sm.endYear !== sm.year ? `${sm.year}–${sm.endYear}` : String(sm.year)) : '', (sm.genres || []).slice(0, 3).join(', '), sm.rating ? `★ ${sm.rating}` : ''].filter(Boolean).join('  ·  ') : '';
  const el = document.createElement('div'); el.className = `vshow${sm?.poster ? ' has-poster' : ''}`;
  el.innerHTML = `<div class="vs-hero"><div class="vs-hero-head">${icon('film')}${esc(plainShow(show))}</div><div class="vs-hero-body"><span class="vs-hero-pic">${icon('film')}${pic ? `<img class="vs-hero-img" src="${esc(pic)}" alt="" decoding="async" fetchpriority="high">` : ''}</span><div class="vs-hero-text">
    <button class="vshow-back">${icon('back')}Watchables</button>${sm?.poster ? `<img class="vshow-poster" src="${esc(art(sm.poster, 400))}" alt="" decoding="async">` : ''}<h2 class="vs-hero-title">${esc(name)}</h2>
    ${facts ? `<span class="vs-facts">${esc(facts)}</span>` : ''}
    <span class="vs-hero-meta">${esc([seasons.length > 1 ? `${seasons.length} seasons` : '', `${eps.length} ${saga ? 'films' : isList(show) ? (eps.length === 1 ? 'video' : 'videos') : eps.length === 1 ? 'episode' : 'episodes'}`, nSeen ? (nSeen === eps.length ? 'all watched' : `${nSeen} watched`) : '', p ? `${saga ? (fmOf(up)?.title || ui.name) : tag(ui)} · ${fmtLeft(p.d - p.t)}` : ''].filter(Boolean).join(' · '))}</span>
    ${sm?.summary ? `<span class="vs-about">${esc(sm.summary)}</span>` : ''}
    ${p && p.d ? `<span class="bar vs-hero-prog"><span class="bar-fill" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></span></span>` : ''}
    <span class="vs-hero-btns"><button class="btn btn-primary vs-play">${icon('playf')}${p ? 'Resume' : 'Play'}${tag(ui) ? ` ${esc(tag(ui))}` : ''}</button><span class="vs-season-dl"></span><button class="round vs-more vshow-more" aria-label="More for ${esc(name)}">${icon('more')}</button></span></div></div></div>
    ${seasons.length > 1 ? `<div class="ph-filters vshow-seasons">${seasons.map(n => `<button class="pill-btn${n === season ? ' on' : ''}" data-season="${n}">${n ? `Season ${n}` : 'Extras'}</button>`).join('')}</div>` : ''}
    <div class="ve-list"></div>`;
  el.querySelector('.vshow-back').addEventListener('click', leaveShow);
  el.querySelector('.vs-play').addEventListener('click', () => playVideo(up));
  el.querySelectorAll('[data-season]').forEach(b => b.addEventListener('click', () => { videoSeason[show] = Number(b.dataset.season); renderVideos(); }));
  const box = el.querySelector('.ve-list');
  const inSeason = eps.filter(v => epOf(v).s === season);
  el.querySelector('.vshow-more').addEventListener('click', () => {
    const sName = seasons.length > 1 ? (season ? `season ${season}` : 'the extras') : saga ? 'every film' : 'every episode';
    const acts = [];
    if (inSeason.some(v => !seen[v.path]?.on)) acts.push({ label: `Mark ${sName} as watched`, icon: 'check', run: () => setWatched(inSeason, true) });
    if (inSeason.some(v => seen[v.path]?.on)) acts.push({ label: `Mark ${sName} as not watched`, icon: 'undo', run: () => setWatched(inSeason.filter(v => seen[v.path]?.on), false) });
    if (seasons.length > 1 && nSeen < eps.length) acts.push({ label: 'Mark the whole show as watched', icon: 'check', run: () => setWatched(eps, true) });
    actionSheet(name, acts);
  });
  if (canKeep && !videosOffline) { // the whole season at once
    const st = inSeason.map(dlState); const on = st.filter(x => x === 'on').length; const busy = st.filter(x => x === 'go' || x === 'wait').length;
    const what = seasons.length > 1 && season ? `season ${season}` : 'all';
    const b = document.createElement('button'); b.className = `btn vdl-btn vdl-${on === inSeason.length ? 'on' : busy ? 'go' : 'no'}`;
    b.innerHTML = `${icon(on === inSeason.length ? 'check' : 'down')}<span>${on === inSeason.length ? (what === 'all' ? 'All downloaded' : 'Season downloaded') : busy ? `Downloading · ${on} of ${inSeason.length}` : `Download ${what}${on ? ` · ${on} of ${inSeason.length}` : ''}`}</span>`;
    b.addEventListener('click', () => {
      if (on === inSeason.length) return actionSheet(name, [{ label: `Remove ${inSeason.length === 1 ? 'the download' : `these ${inSeason.length} downloads`}`, icon: 'x', run: () => removeMany(inSeason.map(v => v.path)) }]);
      if (busy) return actionSheet(name, [{ label: 'Stop downloading', icon: 'x', run: () => removeMany(inSeason.filter(v => ['go', 'wait'].includes(dlState(v))).map(v => v.path)) }]);
      saveMany(inSeason, what === 'all' ? name : `Season ${season}`);
    });
    el.querySelector('.vs-season-dl').replaceWith(b);
  }
  inSeason.forEach((v, i) => {
    const e = epOf(v); const q = pos[v.path]; const k = kept.get(v.path);
    const saving = vdl.active?.path === v.path || vdl.queue.some(x => x.path === v.path);
    const sn = !q && !!seen[v.path]?.on;
    const meta = [q ? fmtLeft(q.d - q.t) : sn ? 'watched' : '', saving ? (vdl.active?.path === v.path ? 'downloading…' : 'waiting to download') : k?.done ? 'downloaded' : k ? 'part downloaded' : '', v.subs?.length ? 'subtitles' : '',
      playsHere(v) || k?.copy ? '' : v.ipc === 'making' ? `converting to MP4 ${v.ipcPct || 0}%` : v.ipc === 'waiting' ? 'waiting to be converted to MP4' : 'may not play on iPhone'].filter(Boolean).join(' · ');
    const row = document.createElement('div'); row.className = `ve${playing && playing.path === v.path ? ' now' : ''}${up === v ? ' up' : ''}${sn ? ' seen' : ''}`; row.dataset.path = v.path;
    row.innerHTML = `<button class="ve-main" title="${esc(v.name)}"><span class="ve-art">${icon('film')}${v.thumb ? `<img src="${esc(wideOf(v))}" alt="" loading="lazy" decoding="async">` : ''}<span class="ve-play">${icon('playf')}</span>${sn ? `<span class="ve-seen" title="Watched">${icon('check')}</span>` : ''}${q && q.d ? `<span class="bar vc-bar"><span class="bar-fill" style="width:${Math.min(100, (q.t / q.d) * 100).toFixed(1)}%"></span></span>` : ''}</span>
      <span class="ve-text"><span class="ve-name">${e.e || i + 1}. ${esc(fmOf(v)?.title || epName(show, e))}</span><span class="ve-meta">${esc([fmOf(v)?.year || '', (fmOf(v) || epInfo(show, e))?.min ? `${(fmOf(v) || epInfo(show, e)).min} min` : '', meta].filter(Boolean).join(' · '))}</span>${(fmOf(v) || epInfo(show, e))?.summary ? `<span class="ve-about">${esc((fmOf(v) || epInfo(show, e)).summary)}</span>` : ''}</span></button>${dlButton(v)}<button class="item-more" aria-label="More for ${esc(e.name)}">${icon('more')}</button>`;
    dlWire(row, v);
    row.querySelector('.ve-main').addEventListener('click', () => playVideo(v));
    row.querySelector('.item-more').addEventListener('click', () => videoActions(v));
    box.appendChild(row);
  });
  return el;
}

// ---- the shelf (Dec 2026) ----
// One big picture at the top (what the owner was last watching, else the newest), then rows that scroll sideways:
// Continue watching, Recently added, Shows (folders), Films (single videos), Saved from links (Movies › Downloads)
// and On this device. Pictures are 16:9 cards the PC makes (size=wide); an older PC sends its square ones.
const SHELF_LINKS = 'Downloads'; // where Save from link puts videos (lair-server grab.js)
const wideOf = (v) => (v?.thumb ? picUrl(v.thumb.replace('size=thumb', 'size=wide')) : '');
// The finger that held a tile is still down when its menu opens: lifting it must not press the button that came to lie under it
function letGo() {
  let until = 0; const up = () => { until = performance.now() + 350; };
  const eat = (e) => { if (until && performance.now() < until) { e.stopPropagation(); e.preventDefault(); } };
  document.addEventListener('touchend', up, { capture: true, once: true }); document.addEventListener('click', eat, true);
  setTimeout(() => { document.removeEventListener('click', eat, true); document.removeEventListener('touchend', up, true); }, 4000);
}
function shelfCard(v, { progress = true, note = '', still = false } = {}) {
  const p = progress ? positions()[v.path] : null; const nice = niceOf(v); const title = nice.title;
  const here = !!kept.get(v.path)?.done; const sn = !p && isSeen(v.path);
  const saving = vdl.active?.path === v.path || vdl.queue.some(q => q.path === v.path);
  const meta = saving ? (vdl.active?.path === v.path ? `Downloading… ${dlPct()}%` : 'Waiting to download') : [nice.sub !== title ? nice.sub : '', p ? fmtLeft(p.d - p.t) : note].filter(Boolean).join(' · ');
  const el = document.createElement('div'); el.className = `vc${playing && playing.path === v.path ? ' now' : ''}${sn ? ' seen' : ''}`; el.dataset.path = v.path; el.setAttribute('role', 'listitem');
  el.innerHTML = `<button class="vc-main" title="${esc(v.name)}"><span class="vc-art">${icon('film')}${vmeta.films[v.path]?.back ? `<img src="${esc(art(vmeta.films[v.path].back, 400))}" alt="" loading="lazy" decoding="async">` : v.thumb ? `<img src="${esc(wideOf(v))}" alt="" loading="lazy" decoding="async">` : ''}${here ? `<span class="vc-here" title="Downloaded on this device">${icon('check')}<b>Downloaded</b></span>` : saving ? `<span class="vc-here vc-going">${icon('down')}<b>Downloading</b></span>` : ''}${sn ? `<span class="vc-seen" title="Watched">${icon('check')}<b>Watched</b></span>` : ''}</span>${p && p.d ? `<span class="bar vc-bar"><span class="bar-fill" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></span></span>` : ''}
    <span class="vc-title">${esc(title)}</span><span class="vc-meta">${esc(meta)}</span></button><button class="vc-more" aria-label="More for ${esc(title)}">${icon('more')}</button>`;
  const at = still && p ? frameUrl(v, p.t) : ''; const pic = at && el.querySelector('.vc-art > img');
  if (pic) { const was = pic.src; pic.onerror = () => { pic.onerror = null; pic.src = was; }; pic.src = at; }
  el.querySelector('.vc-main').addEventListener('click', () => playVideo(v));
  el.querySelector('.vc-more').addEventListener('click', () => videoActions(v));
  // phones in Horizon show no ••• on a tile (20 Dec 2026, less clutter): press and hold the tile for the same menu
  let hold = 0; const off = () => { clearTimeout(hold); hold = 0; };
  el.addEventListener('touchstart', () => { off(); hold = setTimeout(() => { hold = 0; el._held = Date.now(); haptic('hold'); letGo(); videoActions(v); trSheet(v); }, 520); }, { passive: true });
  for (const n of ['touchmove', 'touchend', 'touchcancel']) el.addEventListener(n, off, { passive: true });
  el.addEventListener('click', (e) => { if (Date.now() - (el._held || 0) < 900) { e.stopPropagation(); e.preventDefault(); } }, true);
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (Date.now() - (el._held || 0) > 900) videoActions(v); });
  return el;
}
function showCard(g, { poster = false } = {}) {
  const eps = episodes(g.show); const cover = eps.find(v => v.thumb); const pos = positions(); const sm = vmeta.shows[g.show];
  // In a row or wall of posters every tile is upright, also a show the PC found no poster for: its wide picture cut to
  // that shape, with the name on it (19 Dec 2026: one wide tile beside a tall poster looked broken).
  const bare = poster && !sm?.poster; const fm = isSaga(g.show) ? vmeta.films[eps[0]?.path] : null;
  const img = poster && sm?.poster ? art(sm.poster, 400) : (sm || fm)?.back ? art((sm || fm).back, 400) : cover ? wideOf(cover) : '';
  const started = eps.filter(v => pos[v.path]).length; const have = eps.filter(v => kept.get(v.path)?.done).length; const sn = eps.filter(v => isSeen(v.path)).length;
  const el = document.createElement('div'); el.className = `vc vc-show${poster ? ' vc-poster' : ''}${bare ? ' vc-bare' : ''}`; el.setAttribute('role', 'listitem'); el.dataset.show = g.show;
  el.innerHTML = `<button class="vc-main" title="${esc(sm?.title || plainShow(g.show))}"><span class="vc-art">${icon('folder')}${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : ''}<span class="vc-count">${g.n}</span></span>
    <span class="vc-title">${esc(sm?.title || plainShow(g.show))}</span><span class="vc-meta">${g.n} ${isSaga(g.show) ? 'films' : isList(g.show) ? (g.n === 1 ? 'video' : 'videos') : g.n === 1 ? 'episode' : 'episodes'}${sn ? (sn === g.n ? ' · all watched' : ` · ${sn} watched`) : started ? ' · watching' : ''}${have ? ` · ${have === g.n ? 'all' : have} downloaded` : ''}</span>${have ? `<span class="vc-here vc-have" title="${have} of ${g.n} downloaded on this device">${icon('check')}<b>${have === g.n ? 'Downloaded' : `${have} of ${g.n}`}</b></span>` : ''}</button>`;
  el.querySelector('.vc-main').addEventListener('click', () => openShow(g.show));
  return el;
}
function shelfRow(title, cards) {
  const sec = document.createElement('section'); sec.className = 'vs-row'; sec.dataset.t = title;
  sec.innerHTML = `<div class="vs-head"><h2 class="section-title tight">${esc(title)}</h2><span class="vs-dots" aria-hidden="true"></span><span class="vs-arrows"><button class="round" data-dir="-1" aria-label="Scroll back">${icon('chev', 'vs-flip')}</button><button class="round" data-dir="1" aria-label="Scroll on">${icon('chev')}</button></span></div><div class="vs-track" role="list" aria-label="${esc(title)}"></div>`;
  const track = sec.querySelector('.vs-track');
  cards.forEach((c, i) => { c.style.setProperty('--i', Math.min(i, 9)); track.appendChild(c); });
  // the little dashes beside the name say how many screens the row has and which one the owner is on
  const dots = sec.querySelector('.vs-dots');
  const mark = () => {
    const w = Math.max(1, track.clientWidth); const pages = Math.min(8, Math.max(1, Math.ceil(track.scrollWidth / w - 0.08)));
    if (dots.childElementCount !== (pages > 1 ? pages : 0)) dots.innerHTML = pages > 1 ? '<i></i>'.repeat(pages) : '';
    const end = track.scrollLeft + w > track.scrollWidth - 8; const at = end ? pages - 1 : Math.min(pages - 1, Math.round(track.scrollLeft / w));
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at));
    sec.classList.toggle('at-start', track.scrollLeft < 8); sec.classList.toggle('at-end', end);
  };
  let tick = 0; track.addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; mark(); }); }, { passive: true });
  sec._mark = mark; sec.classList.add('at-start');
  if (shelfSeen) shelfSeen.observe(sec); else { sec.classList.add('in'); setTimeout(mark, 0); }
  sec.querySelectorAll('[data-dir]').forEach(b => b.addEventListener('click', () => track.scrollBy({ left: Number(b.dataset.dir) * track.clientWidth * 0.85, behavior: 'smooth' })));
  return sec;
}
// Hover preview (19 Dec 2026): on a computer in Horizon, resting the pointer on a tile for a moment grows it
// into a small card: the picture, Play, Episodes or Download, •••, the facts and what it is about. One card at a time,
// made when needed and removed after; it closes when the pointer leaves it, on scrolling, on Esc and on any repaint.
// Opacity and transform only. Phones, tablets and Classic never see it.
// Trailers (27 Dec 2026): js/trailer.js, loaded when Watchables opens. What to look for: a film or show the PC knows by name
// (a home video or something from YouTube has none).
const TRAILER_JS = './trailer.js?v=1'; let trMod = null; let trReady = null;
function trLoad() { return trReady ||= import(TRAILER_JS).then((m) => { m.setup({ api, esc, icon, haptic, hush: () => { if (mcState?.playing) (wm?.musicModule() || music)?.resume(); } }); trMod = m; return m; }, () => { trReady = null; return null; }); }
function trWhat({ show = '', v = null }) {
  if (videosOffline) return null;
  const s = show || (v && showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : '');
  if (s && !isSaga(s)) return isList(s) || !vmeta.shows[s] ? null : { kind: 'tv', title: vmeta.shows[s].title || s, year: vmeta.shows[s].year || 0 };
  const f = vmeta.films[(v || episodes(s)[0])?.path]; return f && f.title ? { kind: 'movie', title: f.title, year: f.year || 0 } : null;
}
function trInfo(card) {
  const show = card.dataset.show || ''; const v = show ? null : (videos || []).find(x => x.path === card.dataset.path); if (!show && !v) return null;
  const what = trWhat({ show, v }); if (!what) return null; const m = show ? vmeta.shows[show] || vmeta.films[episodes(show)[0]?.path] : vmeta.shows[showOf(v)] || vmeta.films[v.path];
  return { what, title: what.title, pic: (m?.back ? art(m.back, 400) : '') || card.querySelector('img')?.currentSrc || '', facts: [m?.year, (m?.genres || []).slice(0, 3).join(', '), m?.rating ? `★ ${m.rating}` : ''].filter(Boolean).join('  ·  '), about: m?.summary || '',
    run: () => (show ? openShow(show) : playVideo(v)), buttons: [{ label: show ? 'Episodes' : positions()[v.path] ? 'Resume' : 'Play', run: () => (show ? openShow(show) : playVideo(v)) }], none: () => {} };
}
// the menu of a film held on a phone starts with its trailer; its place is kept free from the start, so no button moves
function trSheet(v) {
  const what = trWhat({ v }); if (!what || !trMod?.on() || !$('sheet').classList.contains('active')) return;
  const m = vmeta.shows[showOf(v)] || vmeta.films[v.path]; const pic = m?.back ? art(m.back, 400) : wideOf(v); if (!pic) return;
  const box = document.createElement('div'); box.className = 'tr-slot'; box.innerHTML = `<img src="${esc(pic)}" alt="">`; $('sheet-body').prepend(box);
  let stop = null; let shut = false; onSheetClose(() => { shut = true; stop?.(); });
  trMod.find(what).then((t) => { if (t && !shut && box.isConnected) stop = trMod.play(box, t.yt); });
}
let peekEl = null; let peekT = 0; let peekFor = null; let peekStop = null;
const peekOk = () => document.documentElement.hasAttribute('data-glass') && matchMedia('(hover: hover) and (min-width: 900px)').matches;
function peekMove(e) { if (peekEl && !peekEl.contains(e.target)) peekClose(); }
function peekKey(e) { if (e.key === 'Escape') peekClose(); }
function peekClose(now) {
  clearTimeout(peekT); peekFor = null; const el = peekEl; if (!el) return; peekEl = null; peekStop?.(); peekStop = null;
  document.removeEventListener('mousemove', peekMove); document.removeEventListener('keydown', peekKey); window.removeEventListener('scroll', peekScroll, true);
  el.classList.remove('in'); setTimeout(() => el.remove(), now ? 0 : 200);
}
function peekScroll() { peekClose(); }
function peekOpen(card) {
  if (!card.isConnected || !videos || !peekOk() || peekFor !== card) return;
  const show = card.dataset.show || ''; let v = show ? null : videos.find(x => x.path === card.dataset.path);
  const pos = positions();
  if (show) { const eps = episodes(show); v = eps.filter(e => pos[e.path]).sort((a, b) => (pos[b.path].at || 0) - (pos[a.path].at || 0))[0] || eps.find(e => !isSeen(e.path)) || eps[0]; }
  if (!v) return;
  const inShow = show || (showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : '');
  const sm = inShow ? vmeta.shows[inShow] : null; const fm = vmeta.films[v.path]; const info = sm || fm; const nice = niceOf(v); const p = pos[v.path];
  const title = show ? (sm?.title || show) : nice.title;
  const sub = show ? (p ? `${nice.sub} · ${fmtLeft(p.d - p.t)}` : `${episodes(show).length} episodes`) : [nice.sub !== title && !(fm && nice.sub === String(fm.year)) ? nice.sub : '', p ? fmtLeft(p.d - p.t) : ''].filter(Boolean).join(' · ');
  const facts = info ? [info.year ? String(info.year) : '', (info.genres || []).slice(0, 3).join(', '), fm && fm.min ? fmtLeft(fm.min * 60).replace(/ left$/, '') : '', info.rating ? `★ ${info.rating}` : ''].filter(Boolean).join('  ·  ') : '';
  const pic = (info && info.back ? art(info.back, 400) : '') || card.querySelector('img')?.currentSrc || '';
  const el = document.createElement('div'); el.className = 'vpk'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', title);
  el.innerHTML = `<button class="vpk-art" aria-label="Play ${esc(title)}">${pic ? `<img src="${esc(pic)}" alt="">` : icon('film')}${p && p.d ? `<span class="bar vpk-bar"><span class="bar-fill" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></span></span>` : ''}</button>
    <div class="vpk-body"><div class="vpk-btns"><button class="round vpk-play" aria-label="${p ? 'Resume' : 'Play'}" title="${p ? 'Resume' : 'Play'}">${icon('playf')}</button>${inShow ? `<button class="round vpk-eps" aria-label="Episodes" title="Episodes">${icon('list')}</button>` : ''}${show || videosOffline ? '' : dlButton(v)}${show ? '' : `<button class="round vpk-more" aria-label="More" title="More">${icon('more')}</button>`}</div>
    <b class="vpk-title">${esc(title)}</b>${sub ? `<span class="vpk-sub">${esc(sub)}</span>` : ''}${facts ? `<span class="vpk-facts">${esc(facts)}</span>` : ''}${info && info.summary ? `<span class="vpk-about">${esc(info.summary)}</span>` : ''}</div>`;
  const r = card.getBoundingClientRect(); const W = Math.round(Math.max(320, Math.min(440, r.width * 1.5)));
  const left = Math.max(12, Math.min(window.innerWidth - W - 12, r.left + r.width / 2 - W / 2));
  el.style.width = `${W}px`; el.style.left = `${Math.round(left)}px`; el.style.top = '0px';
  el.style.transformOrigin = `${Math.round(r.left + r.width / 2 - left)}px ${Math.round(W * 9 / 32)}px`;
  document.body.appendChild(el);
  const H = el.offsetHeight; const top = Math.max(12, Math.min(window.innerHeight - H - 92, r.top + r.height / 2 - W * 9 / 32 - 8));
  el.style.top = `${Math.round(top)}px`;
  const go = (fn) => (e) => { e.stopPropagation(); peekClose(true); fn(); };
  el.querySelector('.vpk-art').addEventListener('click', go(() => playVideo(v)));
  el.querySelector('.vpk-play').addEventListener('click', go(() => playVideo(v)));
  el.querySelector('.vpk-eps')?.addEventListener('click', go(() => openShow(inShow)));
  el.querySelector('.vpk-more')?.addEventListener('click', go(() => videoActions(v)));
  el.querySelector('[data-dl]')?.addEventListener('click', go(() => dlTap(v)));
  const what = trMod?.on() ? trWhat({ show, v }) : null;
  if (what) trMod.find(what).then((t) => { if (t && peekEl === el) peekStop = trMod.play(el.querySelector('.vpk-art'), t.yt); });
  peekEl = el; void el.offsetWidth; el.classList.add('in');
  document.addEventListener('mousemove', peekMove); document.addEventListener('keydown', peekKey); window.addEventListener('scroll', peekScroll, { capture: true, passive: true });
}
function peekWire(list) {
  trLoad().then((m) => {
    if (!m) return;
    m.attach(list, '.vc[data-path], .vc[data-show]', trInfo, { hover: () => !document.documentElement.hasAttribute('data-glass'), hold: false }); // Classic, only where there is a trailer
    m.attach(list, '.vc[data-show]', trInfo, { hover: () => false });
  });
  list.addEventListener('mouseover', (e) => {
    if (!peekOk()) return; const c = e.target.closest('.vc'); if (!c || c.classList.contains('vc-all') || c === peekFor) return;
    clearTimeout(peekT); peekFor = c; peekT = setTimeout(() => peekOpen(c), 480);
  });
  list.addEventListener('mouseout', (e) => { const c = e.target.closest('.vc'); if (c && c === peekFor && !peekEl && !c.contains(e.relatedTarget)) { clearTimeout(peekT); peekFor = null; } });
  list.addEventListener('click', () => { if (!peekEl) { clearTimeout(peekT); peekFor = null; } }, true);
}
function shelfHero(v, kicker) {
  const p = positions()[v.path]; const nice = niceOf(v); const title = nice.title;
  const show = showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : '';
  const el = document.createElement('div'); el.className = 'vs-hero';
  const sm = show ? vmeta.shows[show] : null; const fm = vmeta.films[v.path]; const info = sm || fm;
  const pic = (info && art(info.back)) || (v.preview ? picUrl(v.preview) : wideOf(v));
  const facts = info ? [info.year ? (sm && sm.endYear && sm.endYear !== sm.year ? `${sm.year}–${sm.endYear}` : String(info.year)) : '', (info.genres || []).slice(0, 3).join(', '), fm && fm.min ? fmtLeft(fm.min * 60).replace(/ left$/, '') : '', info.rating ? `★ ${info.rating}` : ''].filter(Boolean).join('  ·  ') : '';
  // Classic: a little window (title bar, the picture in a frame, the words beside it). Glass: one big picture with the words over it.
  el.innerHTML = `<div class="vs-hero-head">${icon('film')}${esc(kicker)}</div><div class="vs-hero-body"><span class="vs-hero-pic">${icon('film')}${pic ? `<img class="vs-hero-img" src="${esc(pic)}" alt="" decoding="async" fetchpriority="high">` : ''}</span><div class="vs-hero-text">
    <span class="vs-kicker">${esc(kicker)}</span><h2 class="vs-hero-title">${esc(title)}</h2>
    ${facts ? `<span class="vs-facts">${esc(facts)}</span>` : ''}
    <span class="vs-hero-meta">${esc([nice.sub !== title && !(fm && nice.sub === String(fm.year)) ? nice.sub : '', p ? fmtLeft(p.d - p.t) : ''].filter(Boolean).join(' · '))}</span>
    ${info && info.summary ? `<span class="vs-about">${esc(info.summary)}</span>` : ''}
    ${p && p.d ? `<span class="bar vs-hero-prog"><span class="bar-fill" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></span></span>` : ''}
    <span class="vs-hero-btns"><button class="btn btn-primary vs-play">${icon('playf')}${p ? 'Resume' : 'Play'}</button>${show ? `<button class="btn vs-eps">${icon('list')}Episodes</button>` : ''}${videosOffline ? '' : dlButton(v, true)}<button class="round vs-more" aria-label="More for ${esc(title)}">${icon('more')}</button></span></div></div>`;
  const at = p && p.d ? frameUrl(v, p.t) : ''; const big = at && el.querySelector('.vs-hero-img'); // where it was stopped, over the film's own picture once it is there
  if (big) { const img = new Image(); img.onload = () => { if (big.isConnected) big.src = at; }; img.src = at; }
  el.querySelector('.vs-play').addEventListener('click', () => playVideo(v));
  el.querySelector('.vs-eps')?.addEventListener('click', () => openShow(show));
  dlWire(el, v);
  el.querySelector('.vs-more').addEventListener('click', () => videoActions(v));
  return el;
}
// Downloads: what is on this device, what is on its way, how much room is left
function renderDownloads(frag) {
  const of = (m) => videos.find(v => v.path === m.path) || { name: m.name, path: m.path, size: m.size, folder: m.folder, subs: m.subs };
  const all = [...kept.values()];
  const going = [vdl.active && videos.find(v => v.path === vdl.active.path), ...vdl.queue].filter(Boolean);
  const part = all.filter(m => !m.done && !going.some(v => v.path === m.path)).map(of);
  const done = all.filter(m => m.done).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)).map(of);
  const box = document.createElement('div'); box.className = 'dl-page';
  box.innerHTML = `<div class="dl-head"><span class="dl-head-ic">${icon('down')}</span><div class="dl-head-text"><strong>Downloads</strong><span id="dl-space"></span><span class="soft">Downloaded videos play with no signal and with your PC off.</span></div><button class="btn dl-q" title="How big new downloads are on this device">Size: ${DLQ_NAMES[dlQ()]}</button>${done.length > 1 ? '<button class="btn dl-clear">Remove all</button>' : ''}</div>`;
  box.querySelector('.dl-q').addEventListener('click', dlSizeSheet);
  box.querySelector('.dl-clear')?.addEventListener('click', () => actionSheet('Downloads', [{ label: `Remove all ${done.length} downloads from this device`, icon: 'x', danger: true, run: () => removeMany(done.map(v => v.path)) }]));
  const group = (title, list, kind) => {
    if (!list.length) return;
    const h = document.createElement('h2'); h.className = 'section-title tight dl-title'; h.textContent = title; box.appendChild(h);
    const rows = document.createElement('div'); rows.className = 've-list dl-list';
    for (const v of list) {
      const k = kept.get(v.path); const nice = niceOf(v); const now = vdl.active?.path === v.path;
      const meta = [nice.sub !== nice.title ? nice.sub : '', fmtBytes(k?.size || playSize(v)), kind === 'go' ? (now ? 'downloading' : 'waiting') : kind === 'part' ? 'not finished' : k?.savedAt ? `downloaded ${ago(k.savedAt)}` : ''].filter(Boolean).join(' · ');
      const row = document.createElement('div'); row.className = 've'; row.dataset.path = v.path;
      row.innerHTML = `<button class="ve-main" title="${esc(v.name)}"><span class="ve-art">${icon('film')}${v.thumb ? `<img src="${esc(wideOf(v))}" alt="" loading="lazy" decoding="async">` : ''}<span class="ve-play">${icon('playf')}</span></span>
        <span class="ve-text"><span class="ve-name">${esc(nice.title)}</span><span class="ve-meta">${esc(meta)}</span>${now ? `<span class="bar dl-bar" data-path="${esc(v.path)}"><span class="bar-fill" style="width:${dlPct()}%"></span></span>` : ''}</span></button>${dlButton(v)}<button class="item-more" aria-label="More for ${esc(nice.full)}">${icon('more')}</button>`;
      row.querySelector('.ve-main').addEventListener('click', () => (kind === 'on' ? playVideo(v) : dlTap(v)));
      row.querySelector('.item-more').addEventListener('click', () => videoActions(v));
      dlWire(row, v); rows.appendChild(row);
    }
    box.appendChild(rows);
  };
  group('Downloading now', going, 'go'); group('Not finished', part, 'part');
  // On this device: cards like the rest of Watchables (16 Dec 2026: the rows did not look like proper tiles).
  // A film is its own card; a show is one card with how many of its episodes are here, and opens the show's page.
  if (done.length) {
    const h = document.createElement('h2'); h.className = 'section-title tight dl-title'; h.textContent = 'On this device'; box.appendChild(h);
    const groups = new Map(); // in the order they were downloaded, newest first
    for (const v of done) { const sh = showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : ''; const k = sh ? `s:${sh}` : `f:${v.path}`; if (!groups.has(k)) groups.set(k, sh ? { show: sh } : { v }); }
    const posters = [...groups.values()].every(g => g.show && vmeta.shows[g.show]?.poster);
    const grid = document.createElement('div'); grid.className = `vs-grid dl-grid${posters ? ' vs-posters' : ''}`; grid.setAttribute('role', 'list');
    [...groups.values()].forEach((g, i) => { const c = g.show ? showCard({ show: g.show, n: episodes(g.show).length }, { poster: posters }) : shelfCard(g.v, { progress: false }); c.style.setProperty('--i', Math.min(i, 14)); grid.appendChild(c); });
    box.appendChild(grid);
  }
  if (!all.length && !going.length) { const p = document.createElement('p'); p.className = 'empty dl-empty'; p.innerHTML = `Nothing downloaded on this device yet.<br>Tap the ${icon('down')} arrow beside an episode, or Download on a film, and it is kept here.`; box.appendChild(p); }
  frag.appendChild(box); showKeptSpace();
}
function renderShelf(frag, list) {
  if (videoCat === 'mine') return renderDownloads(frag);
  const pos = positions();
  const up = upNext(); const upAt = new Map();
  for (const [show, u] of Object.entries(up)) { const v = videos.find(x => x.path === u.path); if (v && !pos[v.path] && !videos.some(x => showOf(x) === show && pos[x.path])) upAt.set(v.path, u.at); }
  const when = (v) => pos[v.path]?.at || upAt.get(v.path) || 0;
  const going = videos.filter(v => pos[v.path] || upAt.has(v.path)).sort((a, b) => when(b) - when(a)).slice(0, 12);
  const newest = [...videos].sort((a, b) => (b.modified || 0) - (a.modified || 0));
  const shows = new Map();
  for (const v of videos) {
    const s = showOf(v); if (!s || s === SHELF_LINKS) continue;
    const g = shows.get(s) || { show: s, n: 0, modified: 0 }; g.n++; g.modified = Math.max(g.modified, v.modified || 0); shows.set(s, g);
  }
  const showList = [...shows.values()].filter(g => !isList(g.show)).sort((a, b) => b.modified - a.modified);
  const films = newest.filter(v => !showOf(v));
  // From links: loose videos and playlists (one tile each), newest first
  const links = [...newest.filter(v => showOf(v) === SHELF_LINKS), ...[...shows.values()].filter(g => isList(g.show))].sort((a, b) => (b.modified || 0) - (a.modified || 0));
  const linkCard = (x) => (x.show ? showCard(x) : shelfCard(x));
  // a film series is one tile, where its newest film would have been
  const sagaTiles = (l) => { const out = []; const done = new Set(); for (const v of l) { const s = sagaOf(v); if (!s) { out.push(v); continue; } if (done.has(s)) continue; done.add(s); const all = episodes(s); out.push({ show: s, n: all.length, modified: Math.max(...all.map(x => x.modified || 0)) }); } return out; };
  // Recently added: the newest single videos and shows (a show once, by its newest episode)
  const recent = []; const seenShow = new Set();
  for (const v of newest) {
    if (recent.length >= 14) break;
    const s = showOf(v);
    if (s && s !== SHELF_LINKS) { if (!seenShow.has(s)) { seenShow.add(s); recent.push(showCard(shows.get(s))); } } // wide here: the backdrop if the PC found one
    else recent.push(shelfCard(v, { progress: false }));
  }
  if (videoCat) { // one kind only, as a wall of cards
    const wall = videoCat === 'shows' && showList.some(g => vmeta.shows[g.show]?.poster);
    const src = videoCat === 'shows' ? showList : videoCat === 'films' ? sagaTiles(films) : videoCat === 'links' ? links : [];
    const make = (x) => (videoCat === 'shows' ? showCard(x, { poster: wall }) : linkCard(x));
    const grid = document.createElement('div'); grid.className = `vs-grid${wall ? ' vs-posters' : ''}`; grid.setAttribute('role', 'list');
    // the first screens at once; the rest in small helpings, so a tap answers at once however long the wall is
    const FIRST = 36; src.slice(0, FIRST).forEach((x, i) => { const c = make(x); c.style.setProperty('--i', Math.min(i, 14)); grid.appendChild(c); });
    let at = FIRST; const more = () => { if (!grid.isConnected || at >= src.length) return; const own = !pass; if (own) pass = {}; try { src.slice(at, at + 48).forEach((x) => { const c = make(x); c.classList.add('late'); grid.appendChild(c); }); } finally { if (own) pass = null; } at += 48; list._more = setTimeout(more, 60); };
    if (src.length > FIRST) list._more = setTimeout(more, 120);
    frag.appendChild(grid); return;
  }
  const hero = going[0] || newest[0];
  if (hero) frag.appendChild(shelfHero(hero, !going[0] ? 'Newest' : upAt.has(hero.path) ? 'Up next' : 'Continue watching'));
  if (going.length) frag.appendChild(shelfRow('Continue watching', going.map(v => shelfCard(v, { still: true, note: upAt.has(v.path) ? 'Up next' : '' }))));
  // Not the same films twice on one screen (19 Dec 2026): Films leaves out what Recently added just showed, when at
  // least four are left; with a small library Recently added steps aside instead, since Shows and Films already hold it all.
  const inRecent = new Set(recent.map(c => c.dataset.path).filter(Boolean));
  const restFilms = films.filter(v => !inRecent.has(v.path)); const split = restFilms.length >= 4;
  const showRecent = recent.length > 1 && !videosOffline && (split || !films.length);
  if (showRecent) frag.appendChild(shelfRow('Recently added', recent));
  // a long row stops at 24 with a card that opens the whole wall (a row of 150 was slow to build and to scroll)
  const ROW = 24;
  const allCard = (cat, label, poster) => { const el = document.createElement('div'); el.className = `vc vc-all${poster ? ' vc-poster' : ''}`; el.setAttribute('role', 'listitem'); el.innerHTML = `<button class="vc-main"><span class="vc-art"><b>${esc(label)}</b></span><span class="vc-title">See all</span><span class="vc-meta">&nbsp;</span></button>`; el.querySelector('button').addEventListener('click', () => { videoCat = cat; shelfIntro = true; vSwap(() => { renderVideos(); window.scrollTo({ top: 0 }); }); }); return el; };
  if (showList.length) { const posters = showList.length >= 6 && showList.some(g => vmeta.shows[g.show]?.poster); // a few shows sit tighter as wide tiles (19 Dec 2026)
    const cards = showList.slice(0, ROW).map(g => showCard(g, { poster: posters })); if (showList.length > ROW) cards.push(allCard('shows', `All ${showList.length} shows`, posters)); const row = shelfRow('Shows', cards); if (posters) row.classList.add('vs-posters'); frag.appendChild(row); }
  if (films.length) { const rowFilms = showRecent && split ? restFilms : films; const cards = sagaTiles(rowFilms).slice(0, ROW).map(linkCard); if (films.length > ROW) cards.push(allCard('films', `All ${films.length} films`)); frag.appendChild(shelfRow('Films', cards)); }
  // Rows by rating and genre (19 Dec 2026), from what the PC looked up: shows and films together
  const known = [...showList.map(g => ({ g, m: vmeta.shows[g.show] })), ...films.map(v => ({ v, m: vmeta.films[v.path] }))].filter(x => x.m).filter(function (x) { const k = String(x.m.title || '').toLowerCase() + '|' + (x.m.year || ''); if (x.m.title && this.has(k)) return false; this.add(k); return true; }, new Set()); // a film kept twice shows once here
  const cardOf = (x) => (x.g ? showCard(x.g) : shelfCard(x.v));
  // Less on the page (20 Dec 2026): after Shows and Films a title is
  // suggested once only. Top rated (12), one Because you watched, at most three genres, each of at least four titles the
  // rows above did not show; the Downloaded row left this page (the Downloads button and the label on a tile say it).
  const best = known.filter(x => Number(x.m.rating) >= 7.5).sort((a, b) => Number(b.m.rating) - Number(a.m.rating)).slice(0, 12);
  if (best.length >= 4) frag.appendChild(shelfRow('Top rated', best.map(cardOf)));
  // Because you watched … (19 Dec 2026): for the two titles the owner watched or was in most recently, the others in
  // the owner's library that share their genres (most shared first, then rating), leaving out what the owner has already watched.
  const keyOf = (x) => (x.g ? 's:' + x.g.show : 'f:' + x.v.path); const lastAt = new Map(); const seenNow = seenAll();
  const note = (path, at) => { const v = videos.find(y => y.path === path); if (!v || !at) return; const s = showOf(v); const k = s && s !== SHELF_LINKS ? 's:' + s : 'f:' + path; if ((lastAt.get(k) || 0) < at) lastAt.set(k, at); };
  for (const [path, n] of Object.entries(seenNow)) if (n && n.on) note(path, n.at);
  for (const [path, n] of Object.entries(pos)) note(path, n.at);
  const doneOf = (x) => (x.g ? episodes(x.g.show).every(e => seenNow[e.path]?.on) : !!seenNow[x.v.path]?.on);
  const usedBy = new Set(best.length >= 4 ? best.map(keyOf) : []); let because = false;
  known.filter(x => lastAt.has(keyOf(x)) && (x.m.genres || []).length).sort((a, b) => lastAt.get(keyOf(b)) - lastAt.get(keyOf(a))).slice(0, 2).forEach((src) => {
    const gs = new Set(src.m.genres.slice(0, 4));
    const like = known.filter(x => x !== src && !usedBy.has(keyOf(x)) && !doneOf(x)).map(x => ({ x, n: (x.m.genres || []).filter(n => gs.has(n)).length })).filter(o => o.n > 0)
      .sort((a, b) => b.n - a.n || Number(b.x.m.rating || 0) - Number(a.x.m.rating || 0)).slice(0, 18).map(o => o.x);
    if (because || like.length < 4) return;
    because = true; like.forEach(x => usedBy.add(keyOf(x)));
    frag.appendChild(shelfRow('Because you watched ' + (src.m.title || (src.g ? src.g.show : niceOf(src.v).title)), like.map(cardOf)));
  });
  const byGenre = new Map();
  for (const x of known) if (!usedBy.has(keyOf(x))) for (const n of (x.m.genres || []).slice(0, 3)) { if (typeof n !== 'string' || !n) continue; const l = byGenre.get(n) || []; l.push(x); byGenre.set(n, l); }
  let genreRows = 0;
  [...byGenre].sort((a, b) => b[1].length - a[1].length).forEach(([n, l]) => { const fresh = l.filter(x => !usedBy.has(keyOf(x))).slice(0, 24); if (genreRows >= 3 || fresh.length < 4) return; genreRows++; fresh.forEach(x => usedBy.add(keyOf(x))); frag.appendChild(shelfRow(n, fresh.map(cardOf))); });
  if (links.length) { const cards = links.slice(0, ROW).map(linkCard); if (links.length > ROW) cards.push(allCard('links', `All ${links.length} Youtubed`)); frag.appendChild(shelfRow('Youtubed', cards)); }
}

// Surprise me (19 Dec 2026): something the owner has not watched, with what it is about; Play, or Another one
function surprise(not = '') {
  const seen = seenAll(); const pos = positions(); const pool = [];
  const names = new Set();
  for (const v of videos || []) { const s = showOf(v); if (isList(s)) continue; if (s && s !== SHELF_LINKS) names.add(s); else if (!s && !seen[v.path]?.on && !pos[v.path]) pool.push({ id: v.path, v }); }
  for (const s of names) { const eps = episodes(s); if (eps.some(v => !seen[v.path]?.on) && !eps.some(v => pos[v.path])) pool.push({ id: `s:${s}`, show: s, v: eps.find(v => !seen[v.path]?.on) }); }
  if (!pool.length) return showToast(videosOffline || !videos ? (noNet() ? 'No internet connection, so there is nothing to pick from right now.' : `${isPerson() ? 'The' : 'Your'} PC is asleep, so there is nothing to pick from right now.`) : 'Nothing new to suggest: you have started or watched everything here.');
  const rest = pool.length > 1 ? pool.filter(x => x.id !== not) : pool; const x = rest[Math.floor(Math.random() * rest.length)];
  const m = x.show ? vmeta.shows[x.show] : vmeta.films[x.v.path]; const title = x.show ? (m?.title || x.show) : niceOf(x.v).title;
  const facts = m ? [m.year || '', (m.genres || []).slice(0, 3).join(', '), m.rating ? `★ ${m.rating}` : ''].filter(Boolean).join('  ·  ') : '';
  const pic = (m && art(m.back, 640)) || wideOf(x.v);
  const body = openSheet('How about this?', `<div class="lucky">${pic ? `<img class="lucky-pic" src="${esc(pic)}" alt="" decoding="async">` : ''}<strong class="lucky-title">${esc(title)}</strong>${facts ? `<span class="soft lucky-facts">${esc(facts)}</span>` : ''}${m?.summary ? `<p class="lucky-about">${esc(m.summary)}</p>` : ''}</div>
    <div class="sheet-group"><button class="sheet-btn" data-a="play">${icon('playf')}${x.show ? `Play ${esc(niceOf(x.v).sub.split(' · ')[0] || 'the first episode')}` : 'Play'}</button>${x.show ? `<button class="sheet-btn" data-a="eps">${icon('list')}Episodes</button>` : ''}${pool.length > 1 ? `<button class="sheet-btn" data-a="more">${icon('shuffle')}Another one</button>` : ''}</div>`);
  body.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => { closeSheet(); if (b.dataset.a === 'play') playVideo(x.v); else if (b.dataset.a === 'eps') openShow(x.show); else surprise(x.id); }));
}

// ---- subtitles: a .srt or .vtt file beside the video on the PC ----
// They are fetched as text, turned into the kind browsers read (WebVTT), and handed to the player.
const SUBS_KEY = 'lair.videoSubs'; // 'off' once the owner switches them off, so they stay off
let subUrls = [];
function toVtt(buf) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
  text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (/^WEBVTT/.test(text)) return text;
  return `WEBVTT\n\n${text.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/\{\\[^}]*\}/g, '')}`;
}
async function subText(s) {
  if (s.vtt) return s.vtt;
  const r = await fetch(TUNNEL_URL + s.url); if (!r.ok) throw new Error('no subtitles');
  const buf = await r.arrayBuffer(); if (buf.byteLength > 3_000_000) throw new Error('too big');
  return toVtt(buf);
}
function clearSubs() {
  const el = $('video-el'); el.querySelectorAll('track').forEach(t => t.remove());
  subUrls.forEach(u => URL.revokeObjectURL(u)); subUrls = [];
}
// Automatic subtitles (19 Dec 2026): for a video with no subtitle file the PC can listen to it and write the
// words down (lair-server autosubs.js, about 3 minutes an episode). Picking Auto in the Subtitles menu asks for them and
// is remembered on the device (AUTO_KEY), so later videos without subtitles get them too; Off switches both off.
const AUTO_KEY = 'lair.videoSubs.auto'; let autoTimer = 0; let autoNow = null; const autoTold = new Set();
const autoWanted = () => store.get(AUTO_KEY) === '1' && store.get(SUBS_KEY) !== 'off';
// the PC's automatic subtitles for a video as text, if it has them ({ label, lang, vtt, auto }); make: ask it to write them
async function autoText(v, make) {
  if (!v.url || videosOffline) return null;
  try {
    const q = v.url.split('?')[1];
    const r = await fetch(`${TUNNEL_URL}/api/videos/autosub?${q}&info=1${make ? '&make=1' : ''}`); if (!r.ok) return null;
    const d = await r.json(); if (d.state !== 'ready') return null;
    const t = await fetch(`${TUNNEL_URL}/api/videos/autosub?${q}`); if (!t.ok) return null;
    return { label: 'Auto', lang: d.lang || 'en', vtt: await t.text(), auto: 1 };
  } catch { return null; }
}
async function autoSubs(v, make) {
  clearTimeout(autoTimer);
  if (!v.url || videosOffline) return;
  let d; try { const r = await fetch(`${TUNNEL_URL}/api/videos/autosub?${v.url.split('?')[1]}&info=1${make ? '&make=1' : ''}`); if (!r.ok) return; d = await r.json(); } catch { if (make) showToast(noNet() ? 'No internet connection, so subtitles cannot be written right now.' : 'Your PC is not answering, so it cannot write subtitles right now.', 'error'); return; } // an older PC, or asleep
  if (!playing || playing.path !== v.path) return;
  autoNow = { path: v.path, ...d };
  const el = $('video-el');
  if (d.state === 'ready' && !el.querySelector('track[data-auto]')) {
    try {
      const r = await fetch(`${TUNNEL_URL}/api/videos/autosub?${v.url.split('?')[1]}`); if (!r.ok) throw new Error('no');
      const text = await r.text(); if (!playing || playing.path !== v.path) return;
      const url = URL.createObjectURL(new Blob([text], { type: 'text/vtt' })); subUrls.push(url);
      const t = document.createElement('track'); t.kind = 'subtitles'; t.label = 'Auto'; t.srclang = d.lang || 'en'; t.dataset.auto = '1'; t.src = url; el.appendChild(t);
      const show = autoWanted() && ![...el.textTracks].some((x) => x.mode === 'showing');
      t.track.mode = show ? 'showing' : 'hidden';
      if (show && autoTold.has(v.path)) showToast('Automatic subtitles are on.', 'success');
    } catch { /* left out */ }
  } else if (d.state === 'making' || d.state === 'waiting') {
    if (make && !autoTold.has(v.path)) { autoTold.add(v.path); showToast('Your PC is writing the subtitles. They switch on by themselves in a few minutes.'); }
    autoTimer = setTimeout(() => autoSubs(v, false), 15000);
  } else if (d.state === 'failed' && make) showToast('Your PC could not make subtitles for this one.', 'error');
  if (d.en === 'ready' || d.en === 'making' || d.en === 'waiting') enSubs(v, false);
  pl?.subs?.();
}
// English for a film in another language (19 Dec 2026): the PC translates while it listens (autosubs.js, &en=1;
// only when it has the second language file, else `en` never comes and the menu has no such line). Asked for one film
// at a time from the menu; once made it is in every device's menu for that film.
const EN_KEY = 'lair.videoSubs.en'; let enTimer = 0;
async function enSubs(v, make) {
  clearTimeout(enTimer);
  if (!v.url || videosOffline) return;
  const q = `${v.url.split('?')[1]}&en=1`;
  let d; try { const r = await fetch(`${TUNNEL_URL}/api/videos/autosub?${q}&info=1${make ? '&make=1' : ''}`); if (!r.ok) return; d = await r.json(); } catch { if (make) showToast(noNet() ? 'No internet connection, so the English subtitles cannot be made right now.' : 'Your PC is not answering, so it cannot make English subtitles right now.', 'error'); return; }
  if (!playing || playing.path !== v.path) return;
  if (autoNow?.path === v.path) autoNow = { ...autoNow, en: d.state, enPct: d.pct || 0 };
  const el = $('video-el');
  if (d.state === 'ready' && !el.querySelector('track[data-en]')) {
    try {
      const r = await fetch(`${TUNNEL_URL}/api/videos/autosub?${q}`); if (!r.ok) throw new Error('no');
      const text = await r.text(); if (!playing || playing.path !== v.path) return;
      const url = URL.createObjectURL(new Blob([text], { type: 'text/vtt' })); subUrls.push(url);
      const t = document.createElement('track'); t.kind = 'subtitles'; t.label = 'English (translated)'; t.srclang = 'en'; t.dataset.en = '1'; t.src = url; el.appendChild(t);
      const want = store.get(EN_KEY) === '1' && store.get(SUBS_KEY) !== 'off';
      if (want) [...el.querySelectorAll('track')].forEach((x) => { x.track.mode = x === t ? 'showing' : 'hidden'; }); else t.track.mode = 'hidden';
      if (want && autoTold.has(`en:${v.path}`)) showToast('English subtitles are on.', 'success');
    } catch { /* left out */ }
  } else if (d.state === 'making' || d.state === 'waiting') {
    if (make && !autoTold.has(`en:${v.path}`)) { autoTold.add(`en:${v.path}`); showToast('Your PC is translating this one into English. The subtitles switch on by themselves in a few minutes.'); }
    enTimer = setTimeout(() => enSubs(v, false), 15000);
  } else if (d.state === 'same' && make) showToast('This one is already in English: use Auto.');
  else if (d.state === 'failed' && make) showToast('Your PC could not translate this one.', 'error');
  pl?.subs?.();
}
// Subtitles early or late (19 Dec 2026): Earlier / Later in the
// Subtitles menu move every subtitle of this film by half a second a tap; kept per film on the device (SHIFT_KEY, the
// last 200). The lines of each track are moved in place; a track that arrives later (Auto, English) is moved when it has
// loaded (`shiftWatch`). `done` on a track is how far it has been moved already.
const SHIFT_KEY = 'lair.videoSubs.shift';
const shiftAll = () => { try { return JSON.parse(store.get(SHIFT_KEY) || '{}') || {}; } catch { return {}; } };
const shiftOf = (p) => Number(shiftAll()[p]) || 0;
function shiftTrack(t, want) {
  const cues = t.track?.cues; if (!cues) return;
  const d = want - (Number(t.dataset.done) || 0); if (!d) return;
  for (const c of [...cues]) { if (d > 0) { c.endTime += d; c.startTime += d; } else { c.startTime = Math.max(0, c.startTime + d); c.endTime = Math.max(0.1, c.endTime + d); } }
  t.dataset.done = String(want);
}
function shiftApply() { if (!playing) return; const want = shiftOf(playing.path); $('video-el').querySelectorAll('track').forEach((t) => shiftTrack(t, want)); }
function shiftBy(d) {
  if (!playing) return;
  const all = shiftAll(); const now = Math.round(((Number(all[playing.path]) || 0) + d) * 10) / 10;
  if (now) all[playing.path] = now; else delete all[playing.path];
  const keys = Object.keys(all); if (keys.length > 200) keys.slice(0, keys.length - 200).forEach((k) => delete all[k]);
  store.set(SHIFT_KEY, JSON.stringify(all)); shiftApply();
}
const shiftWords = (s) => (!s ? 'as written' : `${Math.abs(s).toFixed(1)} s ${s > 0 ? 'later' : 'earlier'}`);
let shiftSeen = false;
function shiftWatch() {
  if (shiftSeen) return; shiftSeen = true;
  const el = $('video-el');
  const hook = (t) => { if (t.tagName !== 'TRACK') return; const go = () => { if (playing) shiftTrack(t, shiftOf(playing.path)); }; t.addEventListener('load', go); if (t.readyState === 2) go(); };
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(hook))).observe(el, { childList: true });
  el.querySelectorAll('track').forEach(hook);
}
function subsSheet() {
  shiftWatch();
  const el = $('video-el'); const v = playing && videos?.find((x) => x.path === playing.path);
  const tracks = [...el.querySelectorAll('track')]; const showing = tracks.find((t) => t.track.mode === 'showing');
  const pick = (t) => () => { tracks.forEach((x) => { x.track.mode = x === t ? 'showing' : 'hidden'; }); store.set(SUBS_KEY, t ? 'on' : 'off'); if (!t) store.del(AUTO_KEY); if (t?.dataset.auto) store.set(AUTO_KEY, '1'); if (t?.dataset.en) store.set(EN_KEY, '1'); else store.del(EN_KEY); pl?.subs?.(); };
  const acts = [{ label: 'Off', icon: !showing ? 'check' : 'film', run: pick(null) }];
  for (const t of tracks) acts.push({ label: t.dataset.auto ? 'Auto · written by your PC, may have mistakes' : t.dataset.en ? 'English · translated by your PC, may have mistakes' : t.label || 'Subtitles', icon: t === showing ? 'check' : 'film', run: pick(t) });
  const a = autoNow?.path === playing?.path ? autoNow : null;
  if (v?.url && !videosOffline && a && a.state !== 'off' && !tracks.some((t) => t.dataset.auto)) {
    const busy = a.state === 'making' || a.state === 'waiting';
    acts.push({ label: busy ? `Auto · being written${a.pct ? `, ${a.pct}%` : ''}` : 'Auto · your PC writes them, a few minutes', icon: autoWanted() ? 'check' : 'film', run: () => { store.set(SUBS_KEY, 'on'); store.set(AUTO_KEY, '1'); autoSubs(v, true); } });
  }
  if (v?.url && !videosOffline && a?.en && a.en !== 'off' && a.en !== 'same' && !tracks.some((t) => t.dataset.en)) {
    const busy = a.en === 'making' || a.en === 'waiting';
    acts.push({ label: busy ? `English · being translated${a.enPct ? `, ${a.enPct}%` : ''}` : 'English · for a film in another language, a few minutes', icon: 'film', run: () => { store.set(SUBS_KEY, 'on'); store.set(EN_KEY, '1'); enSubs(v, true); } });
  }
  if (showing && playing) {
    const s = shiftOf(playing.path); const again = (d) => () => { shiftBy(d); setTimeout(subsSheet, performance.now() - popClosed < 100 ? 0 : 260); };
    acts.push({ label: `Subtitles come too late · show them earlier`, icon: 'back', run: again(-0.5) });
    acts.push({ label: `Subtitles come too early · show them later`, icon: 'next', run: again(0.5) });
    if (s) acts.push({ label: `Timing: ${shiftWords(s)} · put it back`, icon: 'refresh', run: again(-s) });
  }
  actionSheet(showing && playing && shiftOf(playing.path) ? `Subtitles · ${shiftWords(shiftOf(playing.path))}` : 'Subtitles', acts, popAt('.pl-ccb', 'video-cc'));
}
async function loadSubs(v) {
  clearSubs();
  const list = v.subs?.length ? v.subs : kept.get(v.path)?.subs;
  if (!list?.length) return;
  const el = $('video-el'); const want = store.get(SUBS_KEY) !== 'off';
  for (const [i, s] of list.entries()) {
    try {
      const vtt = await subText(s);
      if (!playing || playing.path !== v.path) return; // another video was opened meanwhile
      const url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })); subUrls.push(url);
      const t = document.createElement('track'); t.kind = 'subtitles'; t.label = s.label || 'Subtitles'; t.srclang = s.lang || 'en'; t.src = url;
      if (s.auto) t.dataset.auto = '1'; // kept with a download: the PC's are not added a second time
      if (i === 0 && want) t.default = true;
      el.appendChild(t);
    } catch { /* a subtitle file that cannot be read is just left out */ }
  }
}
// Called straight from a tap, so the phone lets it start playing (and go full screen on iPhone)
// The cinema player (js/player.js): Horizon only, and not on iPhone, which always uses its own full-screen player
const PLAYER_JS = './player.js?v=12';
let plMod = null; let pl = null;
const cinemaFits = () => document.documentElement.hasAttribute('data-glass') && !/iPhone|iPod/.test(navigator.userAgent);
async function cinemaOpen(v) {
  if (!cinemaFits()) return;
  document.body.classList.add('theatre'); // at once, so the page does not jump under the film
  try { plMod ||= await import(PLAYER_JS); } catch { document.body.classList.remove('theatre'); return; }
  if (!playing || playing.path !== v.path) { if (!playing) document.body.classList.remove('theatre'); return; }
  pl ||= plMod.attach({ card: $('video-card'), video: $('video-el'), onClose: closeVideo, onNext: (n) => playVideo(n.v), onLounge: sitInLounge, onQuality: qualitySheet, onSubs: subsSheet, onEar: earSheet, esc,
    onSpeed: (rates, now, set) => popMenu($('video-card').querySelector('.pl-speed:not(.pl-q)'), 'Speed', rates.map((r) => ({ label: r === 1 ? 'Normal' : `${r}×`, icon: r === now ? 'check' : 'film', run: () => set(r) }))) });
  const nice = niceOf(v); const n = nextEpisode(v.path);
  pl.open({ title: nice.title, sub: nice.sub !== nice.title ? nice.sub : '', next: n ? { v: n, label: `${niceOf(n).title} · ${niceOf(n).sub}` } : null });
  loungeBtn(); loadStrip(v); qPaint(); paintEar();
}
// Preview pictures on the player's line (19 Dec 2026): the PC makes one sheet of small pictures per film the
// first time it is played (lair-server strips.js, about half a minute), so the page asks again a few times, then stops.
async function loadStrip(v) {
  pl?.strip(null);
  const q = v.url && !videosOffline ? v.url.split('?')[1] : ''; if (!q) return;
  for (const wait of [0, 25000, 60000, 120000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (!pl || !playing || playing.path !== v.path) return;
    let d; try { const r = await fetch(`${TUNNEL_URL}/api/videos/strip?${q}&info=1`); if (!r.ok) return; d = await r.json(); } catch { return; } // an older PC, or asleep
    if (d.ready) {
      const url = `${TUNNEL_URL}/api/videos/strip?${q}`; const img = new Image();
      img.onload = () => { if (pl && playing && playing.path === v.path) pl.strip({ ...d, url }); };
      img.src = url; return;
    }
    if (!d.making) return;
  }
}
function togglePip() {
  const el = $('video-el');
  if (document.pictureInPictureElement) return document.exitPictureInPicture().catch(() => {});
  if (!el.getAttribute('src')) return;
  el.requestPictureInPicture?.().catch(() => showToast('Start the video first, then try again.'));
}
function playVideo(v, autoplay = true) {
  if (current !== 'videos') openView('videos');
  const el = $('video-el');
  if (playing && playing.path !== v.path) savePlaying();
  if (tg && tg.path !== v.path) tgLeave(); // another video: the link was for one
  playing = { path: v.path, title: v.name && v.folder !== undefined ? niceOf(v).full : v.title || videoTitle(v.name || v.path.split('/').pop()), copy: !!v.play || !!kept.get(v.path)?.copy };
  if (v.preview) el.poster = TUNNEL_URL + v.preview; else el.removeAttribute('poster');
  $('video-title').textContent = playing.title;
  $('video-card').hidden = false;
  el.dataset.resume = positions()[v.path]?.t || '';
  const k = kept.get(v.path);
  if (k?.done && navigator.serviceWorker?.controller) el.src = `/_video/${k.id}/play`; // straight away, so the tap still counts
  else if (k?.done) { keptSrc(k).then((src) => { el.src = src; if (autoplay) el.play().catch(() => {}); }); autoplay = false; }
  else if (v.url) {
    const s = srcFor(v); el.src = TUNNEL_URL + s.src; playing.q = s.q;
    const want = qNow();
    if (want !== 'orig') { if (s.q === 'orig') liteAsk(v, want, true); const n = nextEpisode(v.path); if (n && !n.lite?.[want]) liteAsk(n, want, false); } // the next episode is made ready ahead
  }
  else { showToast('That video needs your PC, and it is asleep.', 'error'); return; }
  if (autoplay) el.play().catch(() => {});
  autoNow = null; shiftWatch(); loadSubs(v).then(() => { if (playing?.path === v.path) autoSubs(v, autoWanted() && !$('video-el').querySelector('track')); });
  cinemaOpen(v);
  qPaint();
  loungeBtn(); loungeShare(v);
  $('video-ear').hidden = !v.url; if (listenMod?.filming() && listenMod.filmPath() !== v.path) { if (v.url) listenMod.filmStart(v.path, el, false); else listenMod.filmStop(); } // the phone comes along to the next one
  renderVideos();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function closeVideo() {
  popClose();
  const el = $('video-el');
  clearTimeout(liteTimer); clearTimeout(autoTimer); clearTimeout(enTimer); tgLeave(); el.pause(); savePlaying(); listenMod?.filmStop(); pl?.close(); document.body.classList.remove('theatre');
  playing = null; clearSubs(); if (el.src.startsWith('blob:')) URL.revokeObjectURL(el.src); el.removeAttribute('src'); el.load();
  $('video-card').hidden = true;
  renderVideos(); showContinue();
}

// ================= TV mode (its own file, js/tv.js): Videos laid out for a TV, driven with the arrow keys =================
const TV_JS = './tv.js?v=4';
async function openTv() {
  if (!videos) { try { await loadVideos(); } catch {} }
  if (playing) closeVideo();
  try {
    const m = await import(TV_JS);
    m.open({ carryOn, esc, fmtBytes, showToast, videoTitle, wideOf, showOf, episodes, positions, savePos, LINKS: SHELF_LINKS, videos: () => videos,
      srcOf: async (v) => { const k = kept.get(v.path); if (k?.done && navigator.serviceWorker?.controller) return `/_video/${k.id}/play`; if (k?.done) return keptSrc(k); return v.url ? TUNNEL_URL + playSrc(v) : null; },
      subsOf: async (v) => { const out = []; for (const s of (v.subs?.length ? v.subs : kept.get(v.path)?.subs) || []) { try { out.push({ vtt: await subText(s), label: s.label || 'Subtitles', lang: s.lang || 'en' }); } catch {} } return out; },
      subsOn: () => store.get(SUBS_KEY) !== 'off',
      onClose: () => { if (current === 'videos') renderVideos(); showContinue(); } });
  } catch { showToast('Could not open TV mode. Check your connection.', 'error'); }
}

// A real TV (13 Dec 2026): ibadhasan.com/tv (tv.html) is a Videos-only page for an old TV's browser. It shows
// a code; typed here, the PC gives that TV a key that only opens the list of videos (lair-server tv.js). Owner only.
async function connectTv() {
  const code = await askText('Code on the TV', '', 'Connect', 'Open ibadhasan.com/tv on the TV');
  if (!code) return;
  const name = await askText('A name for this TV', 'Living room TV', 'Save');
  try { await postJSON('/api/tv/approve', { code, name: name || 'TV' }); showToast('Connected. The TV carries on by itself.', 'success'); }
  catch (e) { showToast(e.offline ? 'Your PC is asleep.' : e.message, 'error'); }
}
async function tvList() {
  let d; try { d = await api('/api/tv'); } catch (e) { return showToast(e.offline ? 'Your PC is asleep.' : e.message, 'error'); }
  const draw = () => {
    const body = openSheet('Connected TVs', `<p class="sheet-note">A connected TV can watch your videos at ibadhasan.com/tv and nothing else. Remove one to stop it at once.</p>${d.tvs.length ? `<div class="sheet-group">${d.tvs.map(t => `<div class="sheet-row"><span class="grow"><b>${esc(t.name)}</b><br><span class="soft">${t.last ? `last watched ${ago(t.last)}` : 'not used yet'}</span></span><button class="pill-btn" data-tv="${esc(t.id)}">Remove</button></div>`).join('')}</div>` : '<p class="empty">No TV is connected.</p>'}`);
    body.querySelectorAll('[data-tv]').forEach(b => b.addEventListener('click', async () => {
      try { d = await postJSON('/api/tv/forget', { id: b.dataset.tv }); draw(); } catch (e) { showToast(e.message, 'error'); }
    }));
  };
  draw();
}

// ================= Music (its own file, js/music.js, loaded the first time it is opened) =================
const MUSIC_JS = './music.js?v=31';
let music = null; let musicReady = null;
function initMusic() {
  if (musicReady) return musicReady; // already started from Home's Resume music
  delete onOpen.music;
  musicReady = import(MUSIC_JS).then(async (m) => {
    music = m;
    await m.init({ carryOn, $, esc, icon, fmtBytes, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, showToast, showConfirm, askText, openSheet, closeSheet, actionSheet, openView, queueUploads, lookOnly: isPerson(), who: whoKey(), haptic, getSong: () => grabSheet({ song: true }) });
    return m;
  });
  musicReady.catch(() => { onOpen.music = initMusic; musicReady = null; showToast('Could not open Music. Check your connection.', 'error'); });
}

// ================= Calendar, Whiteboard, Wishlist (their own file, js/desk.js) =================
const DESK_JS = './desk.js?v=12';
let deskReady = null;
// one picture or file straight to a folder on the PC, without the upload list
async function sendFile(file, dir) {
  const u = { file, dir, sent: 0, state: 'waiting' };
  await uploadOne(u);
  if (u.state !== 'done') { store.del(fileKey(file, dir)); throw Object.assign(new Error(u.error || 'Could not save.'), { offline: /asleep/.test(u.error || '') }); }
  if (dir === drivePath) loadDrive();
  return u.path || ''; // where the PC put it (its name can differ from the file's)
}
function loadDesk() {
  deskReady ||= import(DESK_JS).then((m) => {
    m.init({ failHtml, $, esc, icon, ago, store, newId, dayKey, EDGE, edge, edgeJSON, docChange, outApply, fetchWithAuth, postJSON, sendFile, showToast, showConfirm, openSheet, closeSheet, actionSheet, openView, dates: () => dateItems });
    return m;
  });
  deskReady.catch(() => { deskReady = null; });
  return deskReady;
}

// ================= Books (their own file, js/books.js, loaded the first time Books is opened) =================
const BOOKS_JS = './books.js?v=12';
let booksReady = null; let booksMod = null;
function loadBooks() {
  booksReady ||= import(BOOKS_JS).then((m) => {
    m.init({ $, esc, icon, store, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, edge, edgeJSON, sendFile, showToast, showConfirm, openSheet, closeSheet, actionSheet, openView, shape, arriveIn });
    booksMod = m; return m;
  });
  booksReady.catch(() => { booksReady = null; });
  return booksReady;
}
// ================= Drives (their own file, js/drives.js, loaded the first time Drives is opened) =================
// ================= Control room (its own file, js/control.js, loaded the first time it is opened) =================
const CONTROL_JS = './control.js?v=15';
let controlReady = null;
function loadControl() {
  controlReady ||= import(CONTROL_JS).then((m) => {
    m.init({ $, esc, ago, fmtBytes, api, postJSON, showToast, showConfirm, askText, openSheet, openRemote, status: () => lastStatus, current: () => current });
    return m;
  });
  controlReady.catch(() => { controlReady = null; });
  return controlReady;
}

// ================= Trackpad (js/pad.js, 27 Dec 2026): this phone or iPad as the PC's trackpad and keyboard =================
const PAD_JS = './pad.js?v=2';
let padReady = null;
function loadPad() {
  padReady ||= import(PAD_JS).then((m) => { m.init({ store, postJSON, showToast, actionSheet, openSheet, haptic, HOME_LANE, TUNNEL_URL, current: () => current }); return m; });
  padReady.catch(() => { padReady = null; });
  return padReady;
}
// ================= A film's sound on the phone (js/listen.js, 27 Dec 2026) =================
const LISTEN_JS = './listen.js?v=1';
let listenReady = null; let listenMod = null; let listenAt = 0;
function loadListen() {
  listenReady ||= import(LISTEN_JS).then((m) => { m.init({ store, api, postJSON, showToast, haptic, icon, lane: async () => { await picLane(); return picBase; }, nameOf: (p) => { const v = (videos || []).find((x) => x.path === p); return v ? niceOf(v).full : ''; }, onFilm: paintEar, onEar: () => askListen(true) }); listenMod = m; return m; });
  listenReady.catch(() => { listenReady = null; });
  return listenReady;
}
function paintEar() { const on = !!listenMod?.filming(); $('video-ear').classList.toggle('on', on); pl?.ear(on); }
function earSheet() {
  if (!playing) return; const p = playing.path; const st = listenMod?.filmState();
  if (!st) { loadListen().then((m) => { if (playing?.path === p) return m.filmStart(p, $('video-el')); }).catch(() => showToast('Could not start that. Check your connection.', 'error')); return; }
  actionSheet(st.ears ? 'Your phone has the sound' : 'Waiting for your phone', [
    { label: st.muted ? 'Sound here too' : 'No sound here', icon: 'mic', run: () => listenMod.filmHere(st.muted) },
    { label: 'Stop sending the sound', icon: 'x', run: () => listenMod.filmStop() },
  ], popAt('.pl-ear', 'video-ear'));
}
// Is one of his films playing on another screen? Asked when Home or Watchables opens or the phone is picked up, at most every 5 s
async function askListen(now) {
  if (FRAMED || !may('movies') || pcOnline === false || listenMod?.filming() || listenMod?.listening() || (!now && Date.now() - listenAt < 5000)) return;
  listenAt = Date.now(); let r = null; try { r = await api('/api/listen'); } catch { /* asleep, or an older PC */ }
  document.querySelectorAll('.listen-card').forEach((c) => { c.hidden = !r?.id || !!playing; c._room = r; if (r?.id) { const v = (videos || []).find((x) => x.path === r.path); c.querySelector('span span').textContent = v ? niceOf(v).full : r.name; } });
}
document.addEventListener('click', (e) => { const c = e.target.closest('.listen-card'); if (!c?._room?.id) return; document.querySelectorAll('.listen-card').forEach((x) => { x.hidden = true; }); loadListen().then((m) => m.earOpen(c._room)).catch(() => showToast('Could not open that. Check your connection.', 'error')); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && booted && (current === 'home' || current === 'videos')) askListen(); });

// ================= My Computer, Grab from PC (its own file, js/pcfiles.js, loaded the first time it is opened) =================
const PC_JS = './pcfiles.js?v=2';
let pcReady = null;
function loadPc() {
  pcReady ||= import(PC_JS).then((m) => {
    m.init({ $, esc, icon, fmtBytes, when: whenLabel, PC: TUNNEL_URL, api, postJSON, showToast, actionSheet, openLightbox, openFolder, current: () => current });
    return m;
  });
  pcReady.catch(() => { pcReady = null; });
  return pcReady;
}

// ================= right-click menus, and dragging between pages (js/mouse.js, 22 Dec 2026) =================
const MOUSE_JS = './mouse.js?v=1';
const lbActs = () => {
  const names = { 'lb-fav': $('lb-fav').classList.contains('on') ? 'Take off Favourites' : 'Add to Favourites', 'lb-save': 'Save to this device', 'lb-original': $('lightbox-video').hidden ? 'Open the original' : 'Download the original', 'lb-exhibit': $('lb-exhibit').dataset.on ? 'Take off the homepage' : 'Show on homepage', 'lb-delete': 'Delete' };
  const acts = [...document.querySelectorAll('.lb-actions .lb-act')].filter((b) => !b.hidden).map((b) => ({ label: names[b.id] || b.textContent.trim(), danger: b.id === 'lb-delete', run: () => b.click() }));
  if (!$('lb-zoom').hidden) acts.splice(2, 0, { label: 'Zoom in', run: () => $('lb-zin').click() }, { label: 'Zoom out', run: () => $('lb-zout').click() });
  acts.push({ label: 'Close', run: closeLightbox }); return acts;
};
const vaultActs = () => [
  ...(drivePath && !driveReadOnly ? [{ label: 'New folder', run: newFolder }, { label: 'Upload files', run: () => $('drive-file-input').click() }, ...(canPickFolder ? [{ label: 'Upload a whole folder', run: () => $('drive-folder-input').click() }] : []), { sep: true }] : []),
  ...(drivePath ? [['name', 'Sort by name'], ['new', 'Newest first'], ['size', 'Largest first']].map(([k, label]) => ({ label, on: driveSort === k, run: () => { $('drive-sort').value = k; $('drive-sort').dispatchEvent(new Event('change')); } })).concat({ sep: true }) : []),
  { label: driveLayout === 'grid' ? 'Show as a list' : 'Show as pictures', run: () => $('drive-view-toggle').click() }, ...(driveCan === 'edit' && driveItems.length ? [{ label: 'Select', run: () => drivePick(true) }] : []), ...(isPerson() ? [] : [{ label: 'Recently deleted', run: () => vaultMore((m) => m.bin()) }]), { label: 'Refresh', run: () => { driveKept.clear(); loadDrive(); } },
];
if (!TOUCHY && matchMedia('(any-hover: hover) and (any-pointer: fine)').matches) setTimeout(() => import(MOUSE_JS).then((m) => {
  m.init({ $, esc, icon, api, postJSON, showToast, showConfirm, PC: TUNNEL_URL, isPerson, topModal, openFolder, current: () => current, photoActs: (it, b) => photoActs(it, b, true), lightboxActs: lbActs, vaultActs,
    ticked: (p) => (selecting && selected.has(p) ? selItems() : null), drivePath: () => (driveReadOnly ? '' : drivePath), loadDrive: () => loadDrive(), comms: () => commsMod, front: () => { if (FRAMED) SHELL?.front?.(window); },
    pcActs: () => [{ label: 'Up', off: $('pc-up').disabled, run: () => $('pc-up').click() }, { label: 'Refresh', run: () => $('pc-refresh').click() }], pcJobs: () => pcReady?.then((m2) => m2.pollJobs()) });
  mouse = m;
}).catch(() => {}), FRAMED ? 200 : 900);

// Communication (15 Dec 2026): chat and the voice room, js/comms.js, loaded the first time it is opened
const COMMS_JS = './comms.js?v=21';
let commsReady = null; let commsMod = null;
function loadComms() {
  commsReady ||= import(COMMS_JS).then((m) => {
    m.init({ shape, arriveIn, failHtml, $, esc, icon, store, newId, edge, edgeJSON, authFetch: fetchWithAuth, EDGE, showToast, actionSheet, openView, onUnread: paintCommsTile, onVoice: loungeVoice, onLine: (m) => vchatShow(m.name, m.text), watchJoin: loungeJoin, canWatch: () => may('movies'), pc: api, saveLink: (url, as) => postJSON('/api/grab', { url, as }) });
    commsMod = m; return m;
  });
  commsReady.catch(() => { commsReady = null; });
  return commsReady;
}
// Home's Communication button: a count of unread messages and who sits in the voice room.
// One small question to the helper when Home opens and with Home's own 30 s check, never elsewhere.
let commsAsked = 0; let commsN = 0;
function paintCommsTile(n, inRoom) {
  const b = $('cm-badge'); const sub = $('cm-sub'); if (!b || !sub) return;
  if (n == null) n = commsN; else commsN = n; // null = the count is not known here, keep the last one
  b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n || '');
  sub.textContent = inRoom?.length ? `${inRoom.slice(0, 2).join(', ')}${inRoom.length > 2 ? ` +${inRoom.length - 2}` : ''} in the Lounge` : n ? `${n} new ${n === 1 ? 'message' : 'messages'}` : 'Chat and the Lounge';
  sub.classList.toggle('live', !!(n || inRoom?.length));
  $('tile-comms').classList.toggle('live', !!inRoom?.length);
}
async function checkComms() {
  if (!may('chat') || current !== 'home' || Date.now() - commsAsked < 25_000) return;
  commsAsked = Date.now();
  try { const r = await edge('/chat/unread'); paintCommsTile(r.n, r.voice); } catch { /* next time */ }
}
// Handwriting (20 Dec 2026): type in the owner's own hand, owner only; js/hand.js, loaded the first time it is opened
const HAND_JS = './hand.js?v=3';
let handReady = null;
function loadHand() {
  handReady ||= import(HAND_JS).then((m) => { m.init({ $, esc, icon, store, showToast, showConfirm }); return m; });
  handReady.catch(() => { handReady = null; });
  return handReady;
}
// Moodboard (24 Dec 2026): a free board of notes, links and pictures, owner only; js/mood.js, loaded the first time it is opened
// Go live (js/golive.js): a live broadcast from this device and other phones, owner only
const LIVE_JS = './golive.js?v=3';
let liveReady = null;
function loadLive() {
  liveReady ||= import(LIVE_JS).then((m) => { m.init({ $, esc, icon, api, postJSON, showToast, showConfirm, haptic, PC: TUNNEL_URL, current: () => current }); return m; });
  liveReady.catch(() => { liveReady = null; });
  return liveReady;
}
// Webcam (js/webcam.js, 25 Dec 2026): this phone's camera as a source in OBS on a computer, owner only
const WEBCAM_JS = './webcam.js?v=5';
let webcamReady = null;
function loadWebcam() {
  webcamReady ||= import(WEBCAM_JS).then((m) => { m.init({ $, esc, edge, edgeJSON, newId, showToast, showConfirm, haptic, current: () => current }); return m; });
  webcamReady.catch(() => { webcamReady = null; });
  return webcamReady;
}
// Film camera (js/filmcam.js, 26 Dec 2026): pictures that look like the owner's own roll of film, owner only
const FILMCAM_JS = './filmcam.js?v=4';
let filmcamReady = null;
function loadFilmcam() {
  filmcamReady ||= import(FILMCAM_JS).then((m) => { m.init({ esc, icon, api, postJSON, sendFile, picUrl, openLightbox, showToast, showConfirm, haptic, current: () => current }); return m; });
  filmcamReady.catch(() => { filmcamReady = null; });
  return filmcamReady;
}
// photos taken while the PC was off are still on this device: they go up once it answers
function sendFilm() { if (FRAMED || isPerson()) return; try { if (localStorage.getItem('lair.film.left')) loadFilmcam().then((m) => m.send()).catch(() => {}); } catch { /* private mode */ } }
// Mail (js/mail.js, 27 Dec 2026): the owner's e-mail at ibadhasan.com, owner only
const MAIL_JS = './mail.js?v=2';
let mailReady = null; let mailWant = ''; let mailAsked = 0;
function loadMail() {
  mailReady ||= import(MAIL_JS).then((m) => { m.init({ esc, icon, store, newId, edge, edgeJSON, fetchWithAuth, EDGE, PC: TUNNEL_URL, showToast, showConfirm, askText, actionSheet, openSheet, onSheetClose, openFolder, shape, arriveIn, failHtml, haptic, onUnread: paintMailTile, current: () => current }); return m; });
  mailReady.catch(() => { mailReady = null; });
  return mailReady;
}
// one e-mail, from a notification: #mail=<id>
function openMailAt(id) { if (isPerson()) return; if (current === 'mail') loadMail().then((m) => m.show(id)).catch(() => {}); else { mailWant = id; openView('mail'); } }
const mailHash = (h) => (/^mail=([\w-]{8,40})$/.exec(h) || [])[1] || '';
function paintMailTile(n) { const b = $('ml-badge'); b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n || ''); const s = $('ml-sub'); s.textContent = n ? `${n} not read` : 'Your e-mail at ibadhasan.com'; s.classList.toggle('live', !!n); }
// the count on Home: one small question when Home opens and with its own check, at most once a minute
async function checkMail() { if (isPerson() || current !== 'home' || Date.now() - mailAsked < 55_000) return; mailAsked = Date.now(); try { paintMailTile((await edge('/mail/unread')).n); } catch { /* next time */ } }
const MOOD_JS = './mood.js?v=3';
let moodReady = null;
function loadMood() {
  moodReady ||= import(MOOD_JS).then((m) => { m.init({ failHtml, esc, icon, store, newId, edge, edgeJSON, fetchWithAuth, EDGE, showToast, showConfirm, askText, actionSheet, docChange, outApply, haptic, current: () => current }); return m; });
  moodReady.catch(() => { moodReady = null; });
  return moodReady;
}
// Games (25 Dec 2026): a shelf of the owner's own game files (Game Boy to Mega Drive, and DOS) and a player, owner only; js/games.js, loaded the first time it is opened
const GAMES_JS = './games.js?v=4';
let gamesReady = null;
function loadGames() {
  gamesReady ||= import(GAMES_JS).then((m) => { m.init({ esc, icon, ago, store, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, sendFile, showToast, showConfirm, actionSheet, onSheetClose, current: () => current }); return m; });
  gamesReady.catch(() => { gamesReady = null; });
  return gamesReady;
}
// Study (24 Dec 2026): a path through each course, assignments, labs and exams, owner only; js/study.js, loaded the first time it is opened
const STUDY_JS = './study.js?v=5';
let studyReady = null;
function loadStudy() {
  studyReady ||= import(STUDY_JS).then((m) => { m.init({ failHtml, $, esc, icon, fmtBytes, store, newId, dayKey, api, edge, edgeJSON, fetchWithAuth, PC: TUNNEL_URL, showToast, showConfirm, openSheet, closeSheet, openView, openFolder, current: () => current }); return m; });
  studyReady.catch(() => { studyReady = null; });
  return studyReady;
}
// Home's Study button names what is due within a week, from the dates kept on this device
function paintStudyTile() {
  const sub = $('st-sub'); if (!sub || isPerson()) return;
  const t = dayKey(Date.now()); const next = (store.get('lair.study.dates') || []).filter((d) => d.date >= t).sort((a, b) => a.date.localeCompare(b.date))[0];
  const n = next ? Math.round((Date.parse(`${next.date}T00:00:00+04:00`) - Date.parse(`${t}T00:00:00+04:00`)) / 86400000) : 99;
  sub.textContent = n <= 7 ? `${next.title} · ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}` : 'Courses, assignments and exams';
  sub.classList.toggle('live', n <= 7);
}
const DRIVES_JS = './drives.js?v=7';
let drivesReady = null; let drivesMod = null;
function loadDrives() {
  drivesReady ||= import(DRIVES_JS).then((m) => {
    m.init({ failHtml, $, esc, icon, ago, store, newId, edge, edgeJSON, showToast, showConfirm, openSheet, closeSheet, actionSheet, onSheetClose, openView, current: () => current });
    drivesMod = m; return m;
  });
  drivesReady.catch(() => { drivesReady = null; });
  return drivesReady;
}
// Home's Drives button: km this month from the last list on this device (the page itself loads only when opened)
function paintDrivesTile() {
  if (drivesMod) { drivesMod.paintHome(); return; }
  const sub = $('dr-sub'); if (!sub || isPerson()) return;
  if (store.get('lair.drive.live')) { sub.textContent = 'A drive is not finished'; sub.classList.add('live'); return; }
  const list = store.get('lair.drives') || []; if (!list.length) return;
  const now = new Date(); const ym = now.toLocaleDateString('en-CA', { timeZone: tz }).slice(0, 7);
  const km = list.filter((d) => dayKey(d.started).startsWith(ym)).reduce((n, d) => n + d.km, 0);
  sub.textContent = `${km >= 100 ? Math.round(km) : km.toFixed(1)} km this month`; sub.classList.toggle('live', km > 0);
}
// #drive-start:<car> and #drive-stop, e.g. from the owner's iPhone Shortcut when the car's Bluetooth joins or leaves
function driveCommand(what, car = '') {
  if (isPerson()) return;
  loadDrives().then((m) => m.command(what, car)).catch(() => showToast('Could not open Drives. Check your connection.', 'error'));
}
function driveFromHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  const m = /^drive-(start|stop)(?::(.*))?$/.exec(h); if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (m[1] === 'start') openView('drives');
  driveCommand(m[1], m[2] || '');
  return true;
}
// A cover on the iPhone's Home Screen was tapped (the widget in js/phone.js): /lair#album-<one of its songs>
function albumFromHash() {
  const m = /^#album-([\w-]{4,64})$/.exec(location.hash); if (!m || FRAMED || !viewAllowed('music')) return false;
  history.replaceState(null, '', location.pathname + location.search); openView('music'); if (!musicReady) initMusic();
  musicReady.then((x) => x.openAlbum(m[1])).catch(() => showToast('Could not open that. Check your connection.', 'error')); return true;
}
window.addEventListener('hashchange', () => { if (booted && !driveFromHash() && !albumFromHash()) fromNote(location.hash.slice(1)); });
// A notification was tapped while The Lair is already open: go to its page (sw.js says which; an iPhone changes the address)
const fromNoteSoon = (v) => { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => fromNote(v), 0); };
function fromNote(v) { const mid = mailHash(v); if (mid && booted && !FRAMED && !isPerson()) { if (location.hash) history.replaceState(null, '', location.pathname + location.search); wm?.down(); openMailAt(mid); return; } if (!booted || FRAMED || !VIEWS.includes(v) || !viewAllowed(v)) return; if (location.hash) history.replaceState(null, '', location.pathname + location.search); if (v !== current || winMode()) openView(v); }
if (!FRAMED) navigator.serviceWorker?.addEventListener('message', (e) => { if (typeof e.data?.open === 'string') fromNote(e.data.open); });
// this device has notifications on: keep its address current (js/notify.js)
if (!FRAMED) setTimeout(() => { try { if (localStorage.getItem('lair.push') && session.get() && !isPerson()) import('./notify.js?v=1').then((m) => m.refresh(edge)).catch(() => {}); } catch { /* private mode */ } }, 9000);

// ================= Search everything (its own file, js/search.js, loaded the first time Search is opened) =================
const SEARCH_JS = './search.js?v=34';
// Search in a window of its own (Classic on a computer): films, photos, songs and the full-screen things it finds open in
// The Lair behind it, not inside the small window, which goes down to the taskbar with its results still in it
if (!FRAMED) {
  const show = (fn) => (...a) => { wm?.down(); return fn(...a); };
  window.__lairDo = { playSongs, playVideo: show(playVideo), openItem: show(openItem), openLightbox: show(openLightbox), openRemote: show(openRemote), openStandby: show(openStandby), openWall: show(openWall), openNews: show(openNews), openPlaces: show(openPlaces), clipSheet: show(clipSheet),
    openBook: show((it) => loadBooks().then((b) => b.openFile(it))), main$: $ };
}
function fromWindow() { if (FRAMED !== 'win') return {}; const all = { ...window.parent.__lairDo }; if (!hasPlaces()) delete all.openPlaces; return all; }
let searchReady = null; let searchWant;
function loadSearch() {
  searchReady ||= import(SEARCH_JS).then((m) => {
    m.init({ $, esc, icon, fmtBytes, ago, dayKey, store, api, edge, PC: TUNNEL_URL, showToast, openView, isPerson, may, clipSheet, openRemote, openStandby, openWall, openNews, openFavs, openPlaces: hasPlaces() ? openPlaces : null, openXp, openFolder, photosFrom, openLightbox, playVideo, openItem, videoTitle, openDesk, playSongs,
      openBook: (it) => loadBooks().then((b) => b.openFile(it)), ...fromWindow() });
    return m;
  });
  searchReady.catch(() => { searchReady = null; });
  return searchReady;
}
function openSearch(q) { if (FRAMED === 'win' && current !== 'search') { SHELL?.search(); return; } if (winMode() || wm?.split()) { openView('search', q === undefined ? {} : { cmd: ['search', q] }); return; } searchWant = q; openView('search'); }
// Ctrl+K (or Cmd+K) anywhere, or / when not typing, opens Search
document.addEventListener('keydown', (e) => {
  if (!booted || document.querySelector('.overlay.active')) return;
  const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
  if (((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey)) {
    e.preventDefault();
    if (current === 'search') { $('sx-q').focus(); $('sx-q').select(); } else openSearch();
  }
});
// What Search opens
function openFolder(path) {
  if (handOver('vault', ['folder', path])) return;
  if (wm?.split()) { openView('vault', { cmd: ['folder', path] }); return; }
  drivePath = path;
  if (onOpen.vault) openView('vault'); // the first time, the Vault opens at drivePath by itself
  else { openView('vault'); loadDrive(path); }
}
document.querySelectorAll('#videos-seg .seg[data-seg]').forEach(b => b.addEventListener('click', () => {
  openView('photos'); if (phSeg !== b.dataset.seg) setSeg(b.dataset.seg);
}));
function openFavs() {
  if (handOver('photos', ['favs'])) return;
  if (wm?.split()) { openView('photos', { cmd: ['favs'] }); return; }
  openView('photos'); setSeg('favs'); window.scrollTo(0, 0);
}
function photosFrom(ym) {
  if (handOver('photos', ['month', ym])) return;
  if (wm?.split()) { openView('photos', { cmd: ['month', ym] }); return; }
  openView('photos');
  if (phSeg !== 'all') setSeg('all');
  phFrom = ym; loadPhotos(false); window.scrollTo(0, 0);
}
async function playSongs(ids, startId) {
  if (onOpen.music) { delete onOpen.music; initMusic(); }
  try { const m = await musicReady; await m.playFound(ids, startId); }
  catch { showToast('Could not play that. Check your connection.', 'error'); }
}
async function openDesk(view, day) {
  if (inWin(view) || wm?.split()) { openView(view, { cmd: ['desk', view, day] }); return; }
  try { const m = await loadDesk(); m.wantDay(view, day); openView(view); }
  catch { showToast('Could not open that. Check your connection.', 'error'); }
}

// Home shows the book the owner read last
function paintBooksTile() {
  const marks = store.get('lair.books') || {};
  const last = Object.values(marks).filter((m) => m && m.title && m.pct > 0 && m.pct < 0.995).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  $('books-sub').textContent = last ? `Carry on: ${last.title} · ${Math.max(1, Math.round(last.pct * 100))}%` : 'Your ebooks, with a reader';
}
paintBooksTile(); paintStudyTile();
// Study's own files, kept for no signal on the owner's devices only (nobody else can open it)
const STUDY_KEEP = [new URL(STUDY_JS, import.meta.url).href, '/css/study.css?v=4', '/js/vendor/katex/katex.min.js?v=1', '/js/vendor/katex/katex.min.css?v=1', ...['Main-Regular', 'Main-Bold', 'Main-Italic', 'Math-Italic', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'AMS-Regular'].map((f) => `/js/vendor/katex/fonts/KaTeX_${f}.woff2`)];

// Keeps The Lair's own page, styles and scripts on this device, so it still opens with no signal
// (for songs saved on the phone). Nothing private is kept by it: only the files anyone can load.
if ('serviceWorker' in navigator && !FRAMED) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
    const mine = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin + '/'));
    if (reg.active) reg.active.postMessage({ keep: [location.pathname, ...(window.__lookFiles || []), new URL(MUSIC_JS, import.meta.url).href, new URL(DESK_JS, import.meta.url).href, new URL(MOUSE_JS, import.meta.url).href, new URL(BOOKS_JS, import.meta.url).href, new URL(SEARCH_JS, import.meta.url).href, new URL(GALLERY_JS, import.meta.url).href, new URL(WIDGETS_JS, import.meta.url).href, new URL('./side.js?v=1', import.meta.url).href, new URL('./wall.js?v=1', import.meta.url).href, new URL(DRIVES_JS, import.meta.url).href, new URL(COMMS_JS, import.meta.url).href, new URL(CONTROL_JS, import.meta.url).href, new URL(PC_JS, import.meta.url).href, new URL(STANDBY_JS, import.meta.url).href, new URL(NEWS_JS, import.meta.url).href, new URL(WINDOWS_JS, import.meta.url).href, new URL(PLACES_JS, import.meta.url).href, new URL('./music-shelf.js?v=3', import.meta.url).href, '/css/shelf.css?v=2', ...(isPerson() ? [] : [...STUDY_KEEP, new URL(MOOD_JS, import.meta.url).href, '/css/mood.css?v=3', new URL(MAIL_JS, import.meta.url).href, '/css/mail.css?v=2', new URL(GAMES_JS, import.meta.url).href, '/css/games.css?v=3']), '/fonts/ibad-hand.woff2?v=2', ...mine] });
  }).catch(() => {});
}

// ================= start (last, so everything above is ready) =================
// Inside the Android app the page talks to the phone through js/app.js (music with the screen off, files saved into
// the phone's Downloads). A browser never loads it.
if (/\bTheLairApp\//.test(navigator.userAgent)) import('./app.js?v=1').catch(() => {});
// A remembered session goes straight in; the helper confirms it in the background.
if (session.get()) {
  signedIn(); if (!FRAMED) setTimeout(outFlush, 4000);
  if (!FRAMED) checkWho().then((ok) => { if (!ok) signedOut(); }).catch(() => {});
} else signedOut();
