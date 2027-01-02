// The Lair talks to two places:
//   EDGE: the always-on helper (sign-in, settings, visitors, PC status). Works when the PC is off.
//   TUNNEL_URL: the home PC itself (Vault files, videos, music). Only when the PC is on.
import { passkeySupported, registerPasskey, loginWithPasskey } from './passkey.js?v=1';
import { carryOn } from './carry.js?v=1';
import * as LK from './looks.js?v=16'; // how Horizon's pages are laid out (31 Dec 2026)

const EDGE = "https://api.ibadhasan.com";
const TUNNEL_URL = "https://vault.ibadhasan.com";
// Pictures (thumbnails and previews) come from the PC too: through the internet like everything else, or at home straight
// over Wi-Fi by the PC's home door (lair-server lan.js), 16 Dec 2026:
// through the internet each picture went via Cloudflare in London and back (~300-550 ms), over Wi-Fi ~10 ms.
const HOME_LANE = 'https://home.ibadhasan.com:8443';
// Links meant for other people: the pages this PC keeps open at home.ibadhasan.com, which leads nowhere outside the house
const SITE = location.hostname === 'home.ibadhasan.com' ? 'https://ibadhasan.com' : location.origin;
// At home, with House mode on, lists and films come straight from the PC (js/direct.js, 2 Jan 2027). Not there, switched off or
// broken: everything goes through the internet as before. pcUrl(x) is the address of a film to play now.
let direct = null; import('./direct.js?v=1').then((m) => { direct = m; }).catch(() => {});
const dr = (fn, ...a) => { try { return direct?.[fn](...a); } catch { return undefined; } };
const pcUrl = (rest) => (dr('base') || TUNNEL_URL) + rest;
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
  if (pl?.note?.(msg)) return; // the iPhone's player lies on its side: said there, the right way up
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
let popOff = null; let popClosed = 0; let pl = null; // pl: the cinema player, once it has been opened
const popClose = () => popOff?.();
function popMenu(anchor, title, actions, fill = null) { // fill(el): lines of its own that stay open when pressed (who can watch)
  if (!fill && pl?.phone && pl.on && $('video-card').contains(anchor)) return pl.menu(title, actions); // the iPhone's player opens them over the film
  if (!anchor?.isConnected || !anchor.getClientRects().length || !document.documentElement.hasAttribute('data-glass')) return false;
  const swap = !!popOff; const byKey = anchor.matches(':focus-visible'); popClose(); // one menu straight after another: no second entrance
  const host = anchor.closest('.pl') || document.body; const inPl = host !== document.body;
  const el = document.createElement('div'); el.className = `popm${inPl ? ' popm-in' : ''}${swap || performance.now() - popClosed < 350 ? ' now' : ''}`; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="popm-t">${esc(title)}</div>` + actions.map((a, i) => {
    const [main, ...rest] = String(a.label).split(' · '); const on = a.icon === 'check' || a.on;
    return `<button class="popm-i${on ? ' on' : ''}${a.danger ? ' danger' : ''}" role="menuitem" data-i="${i}"><span class="popm-k">${a.icon && a.icon !== 'film' ? icon(a.icon) : ''}</span><span class="popm-w"><b>${esc(main)}</b>${rest.length ? `<small>${esc(rest.join(' · '))}</small>` : ''}</span></button>`;
  }).join('');
  fill?.(el); host.appendChild(el);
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
  const items = () => [...el.querySelectorAll('.popm-i, .wc-send')];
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
    const other = e.target.closest?.('.pl [data-a], #video-q, #video-cc, #video-voice'); close();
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
  el.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('.popm-i[data-i]'); if (!b) return; close(); actions[b.dataset.i].run(); });
  el.addEventListener('dblclick', (e) => e.stopPropagation());
  popOff = close;
  document.addEventListener('click', onClick, true); window.addEventListener('keydown', onKey, true); window.addEventListener('resize', close); window.addEventListener('scroll', onScroll, true);
  document.addEventListener('fullscreenchange', close); window.addEventListener('lair-view', close);
  void el.offsetWidth; el.classList.add('in');
  if (byKey) (el.querySelector('.popm-i.on') || items()[0])?.focus({ preventScroll: true }); // opened from the keyboard: start on the chosen line
  return true;
}
// Who can watch this film, or open this folder: a tick for each person, on the thing itself (js/whocan.js)
let whoMod = null;
async function whoCan(what, anchor) {
  try {
    if (!whoMod) { whoMod = await import('./whocan.js?v=3'); whoMod.init({ esc, icon, edge, edgeJSON, haptic, toast: showToast, sheet: openSheet, pop: (at, title, fill) => popMenu(at, title, [], fill), fresh: () => postJSON('/api/people/fresh', {}).catch(() => { /* asleep: it asks again when it wakes */ }) }); }
    await whoMod.open(what, anchor);
  } catch { showToast('This could not be opened. Is there a connection?', 'error'); }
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
const HOUSE_PEOPLE = false;
async function fetchWithAuth(url, options = {}) {
  // which page somebody the owner let in is on, for the owner's house (js/house.js); only the page's name, only to the PC.
  // Not sent while the house waits to be worked on (HOUSE_PEOPLE)
  const room = HOUSE_PEOPLE && isPerson() && String(url).startsWith(TUNNEL_URL) ? { 'X-Lair-Room': current } : {};
  return fetch(url, { ...options, headers: { ...(options.headers || {}), ...room, Authorization: `Bearer ${session.get() || ''}` } });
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
const HOME_NOT = /^\/api\/(control|pccare|explore(?!\/list)|search|words|classics(?!\/jobs)|books\/find|music\/explore(?!\/list))/; // these wait for Windows, the disk or the internet, often longer than the home road is given
const reading = new Set(); // reads under way: once the line is known to be dead they stop waiting
async function once(url, options, ms) {
  const c = new AbortController(); let t = setTimeout(() => c.abort(), ms); const read = !options.method || options.method === 'GET';
  if (read && !String(url).startsWith(HOME_LANE)) reading.add(c); // (the home road does not need the line)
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
  // at home: a read is tried there once, and asked below as always if nothing comes, or if the PC itself cannot reach the sign-in
  // helper (503). Slow is not gone: then home is only asked again. Changes go through the internet, as before.
  const home = pc && read && navigator.onLine !== false && !SLOW_OK.test(path) && !HOME_NOT.test(path) ? dr('base') || base : base; let straight = home !== base;
  if (straight) try { got = await once(home + path, options, 4000); if (got.res.status === 503) { got = null; straight = false; } } catch (err) { straight = false; dr(err?.name === 'AbortError' ? 'probe' : 'failed'); }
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
  if (straight) dr('answered'); else if (lineDown) setLine(false); // the PC answering at home says nothing about the internet
  if (res.status === 401 && booted) signedOut('Please sign in again.');
  if (!res.ok) throw Object.assign(new Error(data.error || plainStatus(res.status, base === TUNNEL_URL)), { status: res.status, data });
  return data;
}
const api = (path, options = {}) => call(TUNNEL_URL, path, options, 'Your PC is asleep right now.');
const postJSON = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const edge = (path, options = {}) => call(EDGE, path, options, 'No internet connection.');
const edgeJSON = (method, path, body) => edge(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// ================= changes made with no connection (19 Dec 2026) =================
// The Clipboard is a list in the helper (as were Calendar, Wishlist and Important dates: a change of theirs still waiting goes up too). With no connection a change is made on this device and noted
// here, item by item (what was added or changed, what was removed); when the connection is back the newest list is read,
// the noted changes are laid over it and it is sent. So a change another device made meanwhile to a different item is
// kept; for the same item, the one sent last wins. The note survives Lock, or the change would be lost.
const OUT_KEY = 'lair.outbox'; const OUT_COPY = { calendar: 'lair.cal', wishlist: 'lair.wish', clipboard: 'lair.clip', docdates: 'lair.docdates', board: 'lair.mood' };
// what waits belongs to whoever made it: somebody else's changes never go up as the owner's, nor the other way round
const outAll = () => { const o = store.get(mineKey(OUT_KEY)); return o && typeof o === 'object' ? o : {}; };
const outHas = () => Object.keys(outAll()).length > 0;
function outNote(doc, before, after) {
  const all = outAll(); const p = all[doc] || { put: {}, del: [] };
  const was = new Map(before.map((x) => [x.id, JSON.stringify(x)])); const now = new Set(after.map((x) => x.id));
  for (const x of after) if (x.id && was.get(x.id) !== JSON.stringify(x)) { p.put[x.id] = x; p.del = p.del.filter((id) => id !== x.id); }
  for (const x of before) if (x.id && !now.has(x.id)) { delete p.put[x.id]; if (!p.del.includes(x.id)) p.del.push(x.id); }
  all[doc] = p; store.set(mineKey(OUT_KEY), all);
}
function outApply(doc, list, front = doc === 'clipboard') {
  const p = outAll()[doc]; const items = Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : [];
  if (!p) return items;
  const out = items.filter((x) => !p.del.includes(x.id)).map((x) => p.put[x.id] || x);
  const fresh = Object.values(p.put).filter((x) => !items.some((y) => y.id === x.id));
  return front ? [...fresh.sort((a, b) => (b.at || 0) - (a.at || 0)), ...out] : [...out, ...fresh];
}
const outDone = (doc) => { const all = outAll(); delete all[doc]; if (Object.keys(all).length) store.set(mineKey(OUT_KEY), all); else store.del(mineKey(OUT_KEY)); };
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
  if (outBusy || !outHas() || !session.get()) return;
  outBusy = true; let sent = 0;
  try {
    for (const doc of Object.keys(outAll())) {
      if (!OUT_COPY[doc]) { outDone(doc); continue; }
      const list = outApply(doc, (await edge(`/data/${doc}`)).value?.items).slice(0, doc === 'board' ? 900 : doc === 'calendar' ? 500 : doc === 'wishlist' ? 300 : doc === 'docdates' ? 200 : 100);
      await edgeJSON('PUT', `/data/${doc}`, { value: { items: list } });
      outDone(doc); store.set(mineKey(OUT_COPY[doc]), list); sent++;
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
// A guest (1 Jan 2027): came in with the owner's guest code. Looks only, has no folder of their own, changes nothing.
const isGuest = () => isPerson() && who.guest === true;
// Single folders the owner shared with them (Settings › People) open the Gallery too when they are in Photos or Backups
const sharedGallery = () => (who.folders || []).some((f) => /^(Photos|Backups)(\/|$)/.test(f.path));
// The same for a single film or show (Watchables) and a single album (the Gallery) since 31 Dec 2026
const sharedFilms = () => (who.folders || []).some((f) => /^Movies(\/|$)/.test(f.path));
const wholly = (area) => !isPerson() || (who.areas || []).includes(area); // the switch itself, not one shared thing
const may = (area) => wholly(area) || (area === 'photos' && (sharedGallery() || who.albums?.length > 0)) || (area === 'movies' && sharedFilms());
// Every part has a switch per person (Settings › People); the PC and the helper refuse what is off
const AREAS = ['photos', 'files', 'movies', 'documents', 'music', 'chat', 'books', 'games', 'study', 'save', 'clip', 'camera', 'backup', 'mail', 'pad', 'pc', 'control', 'radar', 'share',
  'pccare', 'network', 'power', 'screen', 'jobs', 'takeout', 'tv']; // the PC's parts, each its own switch (1 Jan 2027); all but the TV show inside the Control room
// Share links (1 Jan 2027): links to files for anybody. Someone with the switch shares files they can open, and folders only from their own folder.
const mayShare = () => wholly('share');
const VIEW_AREA = { photos: 'photos', videos: 'movies', music: 'music', comms: 'chat', books: 'books', reader: 'books', games: 'games', study: 'study', clip: 'clip', mail: 'mail', live: 'camera', webcam: 'camera', filmcam: 'camera', control: 'control', arriving: 'control', pc: 'pc', pad: 'pad', radar: 'radar' };
const BOOK_VIEWS = ['books', 'reader']; // the owner's ebooks (js/books.js)
const viewAllowed = (v) => (isGuest() && v === 'vault' ? false : !VIEW_AREA[v] || may(VIEW_AREA[v])); // the Vault of a person is their own folder, and a guest has none
function applyWho() {
  document.body.classList.toggle('person', isPerson()); document.body.classList.toggle('guest', isGuest()); pcWordsOn(isPerson());
  for (const a of AREAS) document.body.classList.toggle(`no-${a}`, !may(a));
  // Gallery (Dec 2026): photos and videos in one place. Someone with only videos lands on Videos.
  document.body.classList.toggle('no-gallery', !may('photos') && !may('movies'));
  // Watchables has its own dock button since 19 Dec 2026; the Gallery is photos only
  $('topbar-title').textContent = isPerson() ? `The Lair · ${who.name || who.username}` : 'The Lair';
  if (isPerson()) { // words for someone who isn't the owner
    $('tile-vault-big').textContent = 'My folder'; $('tile-vault-label').textContent = 'Vault';
    const sub = (id) => document.querySelector(`#${id} .app-sub, #${id} .tile-label`) || {}; // never stop start-up over a missing word
    sub('tile-music').textContent = 'Listen and save songs';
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
  if (Array.isArray(d.labs)) { labs = d.labs.map(String); store.set(LABS_KEY, labs); if (booted) { showHouse(); showKeep(); } }
  const next = d.role === 'person' && d.person ? { role: 'person', ...(d.person.guest === true ? { guest: true } : {}), username: d.person.username, name: d.person.name, areas: d.person.areas || [], folders: d.person.folders || [], extras: d.person.extras || [], albums: d.person.albums || [], ...(d.person.letter ? { letter: String(d.person.letter) } : {}) } : { role: 'owner' };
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
const VIEWS = ['home', 'photos', 'vault', 'videos', 'radar', 'music', 'search', 'clip', 'quran', 'study', 'mail', 'live', 'webcam', 'filmcam', 'games', 'control', 'arriving', 'pc', 'comms', ...BOOK_VIEWS];
const onOpen = {}; // view -> run once when first shown
let current = 'home';
// ---- pages in windows, and two pages side by side (js/windows.js, 22 Dec 2026) ----
// Windows: Classic on a computer, unless switched off in Settings (this device). Only the small pages (SMALL) open in a
// window, over whatever is on screen; the big ones (Gallery, Watchables, Vault, Music and so on) always fill the page
// (27 Dec 2026). If the file cannot be loaded the page simply opens as before.
const WINDOWS_JS = './windows.js?v=15';
const SMALL = new Set(['search', 'comms', 'clip', 'radar', 'settings', 'backup']);
let wm = null; let wmReady = null;
const bigMouse = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1000px) and (min-height: 560px)');
const winMode = () => !FRAMED && document.documentElement.dataset.look !== 'horizon' && bigMouse.matches && localStorage.getItem('lair.winmode') !== '0';
const inWin = (v) => winMode() && SMALL.has(v);
const handOver = (v, cmd) => FRAMED === 'win' && !!SHELL?.page(window, v, cmd); // a big page asked for inside a small window opens in The Lair itself
const paintMode = () => document.body.classList.toggle('lw-on', winMode());
paintMode(); bigMouse.addEventListener('change', paintMode);
function loadWm() {
  wmReady ||= import(WINDOWS_JS).then((m) => {
    m.init({ $, icon, store, actionSheet, openSheet, closeSheet, showConfirm, allowed: (v) => (v === 'settings' ? !isPerson() : v === 'backup' ? may('backup') : (VIEWS.includes(v) && viewAllowed(v))),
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
  mail: (id) => openMailAt(id), view: (v) => openView(v), search: (q) => openSearch(q), folder: (p) => openFolder(p), month: (m) => photosFrom(m), favs: () => openFavs(),
  music: () => { if (!musicReady) initMusic(); return musicReady.then((m) => m.resume(true)); },
  show: (s) => { openView('videos'); whenVideos(() => openShow(s)); }, play: (p) => { openView('videos'); whenVideos(() => { const v = videos.find((x) => x.path === p); if (v) playVideo(v); }); },
};
const runCmd = ([name, ...a]) => { try { return CMDS[name]?.(...a); } catch { /* the page is open at least */ } };
function whenVideos(fn, t0 = Date.now()) { if (videos) fn(); else if (Date.now() - t0 < 15000) setTimeout(() => whenVideos(fn, t0), 150); }
// what is open here, so it can go on somewhere else
const whereNow = () => (current === 'videos' && playing && !$('video-card').hidden ? ['play', playing.path] : current === 'videos' && videoShow ? ['show', videoShow] : null);
function hushMe() { document.querySelectorAll('video').forEach((v) => { if (!v.paused && !v.muted && !v.closest('.vr-screen, .vr-yt')) v.pause(); }); if (music && mcState?.playing && !mcState.away) music.resume(); quranMod?.quiet(); }
if (FRAMED) window.__lair = {
  cmd: runCmd, back: () => goBack(), vis: setShown, hush: hushMe, where: whereNow, music: () => music, musicOn: () => !!(music && mcState?.playing), leaveVoice: () => { if (commsMod?.inVoice()) commsMod.leaveVoice(); },
  busy: () => (uploading ? 'Files are still being sent from here. Closing stops them.' : vdl.active || vdl.queue.length ? 'A video is still downloading here. Closing stops it; it can carry on later from where it was.' : commsMod?.inVoice() ? 'You are sitting in the Lounge here. Closing leaves it.' : ''),
};
document.addEventListener('play', (e) => { const v = e.target; if (v.tagName !== 'VIDEO' || v.muted || v.closest('.vr-screen, .vr-yt')) return; if (FRAMED) SHELL?.playing(window); else wm?.playing(); }, true);
document.body.dataset.view = 'home'; // css/lair.css widens Home for the widget columns
// ---------- no flicker while something loads (2 Jan 2027, idea 933) ----------
// Every "Loading" sign carries ld-late: css/lair.css shows it only after about half a second. Once one has really been seen,
// what comes in its place fades in (Horizon); what was there sooner simply appears. New signs: give them ld-late, nothing else.
document.addEventListener('animationstart', (e) => {
  if (e.animationName !== 'ld-late' || !document.documentElement.hasAttribute('data-glass')) return;
  const sign = e.target; const box = sign.parentElement; if (!box) return;
  const mo = new MutationObserver(() => {
    if (sign.isConnected) return; mo.disconnect();
    if (!box.isConnected || box.querySelector('.g-in, .ld-late') || box.closest('.ex-arrive')) return; // it arrives in its own way, or waits on
    box.classList.add('ld-in'); setTimeout(() => box.classList.remove('ld-in'), 360);
  });
  mo.observe(box, { childList: true, subtree: true }); setTimeout(() => mo.disconnect(), 60000);
});
// ---------- how a page arrives in Horizon (24 Dec 2026): Gallery, Vault, Books and Chat, as Music and Watchables do ----------
// shape(kind) is the page's outline while its list is on the way (Classic shows the word instead). arriveIn() lets the
// first things on a page come in one after another: once for each opening of the page, folder, section or chat, never
// on a repaint of the same thing. Only opacity and a small rise; nothing when the device asks for less motion.
const SHAPES = { rows: '<i><b></b><u></u></i>'.repeat(8), grid: '<i></i>'.repeat(20), books: '<i></i>'.repeat(8), chat: '<i></i>'.repeat(6) };
const shape = (kind, word = 'Loading…', cls = 'empty') => `<div class="gsk gsk-${kind} ld-late" aria-hidden="true">${SHAPES[kind]}</div>${word ? `<p class="${cls} gsk-word ld-late">${word}</p>` : ''}`;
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
    const v = target; const cmd = opt.cmd;
    if (wm?.split()) { wm.inPane(v, cmd); return; }
    if (inWin(v) && VIEWS.includes(v) && viewAllowed(v)) { history.replaceState(null, '', current === 'home' ? location.pathname : `#${current}`); inWindow(v, cmd, opt); return; }
    if (opt.bar && v === 'home' && current === 'home' && winMode()) { wm?.desk(); return; }
    if (opt.bar && v === current && wm?.up()) { wm.down(); return; } // its button brings the page out from under the windows, as it was
    if (v !== 'home' || opt.bar) wm?.down();
  }
  if (!VIEWS.includes(target) || !viewAllowed(target)) target = 'home';
  if (current === 'reader' && target !== 'reader') booksMod?.leave(); // keep the place in the book
  if (current === 'study' && target !== 'study') studyReady?.then((m) => m.leave()).catch(() => {}); // a paper under way stops keeping the screen on
  if (current === 'quran' && target !== 'quran') quranReady?.then((m) => m.leave()).catch(() => {}); // the recitation goes on, as a song does
  if (current === 'mail' && target !== 'mail') mailReady?.then((m) => m.leave()).catch(() => {}); // what is being written is kept
  if (target !== 'vault') peekShut(); // the iPad's third column: its sound does not go on elsewhere
  if (current === 'pad' && target !== 'pad') padReady?.then((m) => m.leave()).catch(() => {}); // the line to the PC closes
  if (current === 'games' && target !== 'games') gamesReady?.then((m) => m.leave()).catch(() => {}); // a game being played closes, its save kept first
  if (current === 'filmcam' && target !== 'filmcam') filmcamReady?.then((m) => m.leave()).catch(() => {}); // the camera goes off
  if (current === 'comms' && target !== 'comms') { commsMod?.hidden(); commsAsked = 0; } // stops asking for new messages (the voice room carries on)
  if (target === 'videos' && current !== 'videos') { videosFrom = current; shelfIntro = true; } // Watchables' Back goes where the owner came from
  const from = current; if (from !== target) { placeY[from] = { y: scrollY, at: Date.now() }; viewGen++; }
  try { mapMod?.stop(); } catch { /* as before */ } const grown = grow.before(from, target);
  let slid = null; try { slid = grown ? null : mapMod?.before(from, target, { ghost: grow.ghost, view: (v) => $(`view-${v}`) }); } catch { /* as before */ } // not opened from Home: it moves sideways by the map (js/map.js)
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
  if (target === 'home') { pollStatus(); paintBooksTile(); paintStudyTile(); showResume(); widgetsMod?.shown(); showHouse(); showKeep(); }
  if (target === 'videos' && from !== target && videos && !playing && (videosOffline || (videosAt && Date.now() - videosAt > 10 * 60_000))) loadVideos(true);
  if (target === 'radar') loadRadar();
  if (target === 'music' && music) music.shown();
  if (target === 'control') loadControl().then((m) => { if (current === 'control') m.show(); }).catch(() => showToast('Could not open the Control room. Check your connection.', 'error'));
  if (target === 'arriving') loadArriving().then((m) => { if (current === 'arriving') m.show(); }).catch(() => showToast('Could not open Arriving. Check your connection.', 'error'));
  if (target === 'pad') loadPad().then((m) => { if (current === 'pad') m.show(); }).catch(() => showToast('Could not open the trackpad. Check your connection.', 'error'));
  if (target === 'home' || target === 'videos') askListen();
  if (target === 'pc') loadPc().then((m) => { if (current === 'pc') m.show(); }).catch(() => showToast('Could not open My Computer. Check your connection.', 'error'));
  if (target === 'comms') loadComms().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Communication. Check your connection.', 'error'));
  alongMod?.paint();
  if (target === 'clip') loadClip().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Send. Check your connection.', 'error'));
  if (target === 'study') loadStudy().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Study. Check your connection.', 'error'));
  if (target === 'quran') loadQuran().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open the Quran. Check your connection.', 'error'));
  if (target === 'live') loadLive().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Go live. Check your connection.', 'error'));
  if (target === 'webcam') loadWebcam().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Webcam. Check your connection.', 'error'));
  if (target === 'filmcam') loadFilmcam().then((m) => { if (current === target) m.show(from !== target); }).catch(() => showToast('Could not open the Film camera. Check your connection.', 'error'));
  if (target === 'mail') { const id = mailWant; mailWant = ''; loadMail().then((m) => { if (current === target) m.show(id); }).catch(() => showToast('Could not open Mail. Check your connection.', 'error')); }
  if (target === 'games') loadGames().then((m) => { if (current === target) m.show(); }).catch(() => showToast('Could not open Games. Check your connection.', 'error'));
  if (BOOK_VIEWS.includes(target)) loadBooks().then((m) => { if (current === target) m.show(target); }).catch(() => showToast('Could not open Books. Check your connection.', 'error'));
  if (target === 'search') { const q = searchWant; searchWant = undefined; loadSearch().then((m) => { if (current === 'search') m.show(q); }).catch(() => showToast('Could not open Search. Check your connection.', 'error')); }
  history.replaceState(null, '', target === 'home' ? location.pathname : `#${target}`);
  window.scrollTo(0, 0);
  if (from !== target) placeBack(target);
  grow.after(grown, target);
  try { mapMod?.after(slid, target, { view: (v) => $(`view-${v}`) }); } catch { /* as before */ }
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
    const icon = b.classList.contains('app') ? b.querySelector('.tile-icon') : null; tap = { el: icon || b.closest('.tile, .card, .widget') || b, at: Date.now() };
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
    ghost,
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
// A fixed map (js/map.js, 1 Jan 2027; Horizon only): the pages sit in one order, left to right, and a change that is not
// an opening from Home moves sideways by it. Without the file, or if it throws, pages arrive as before.
let mapMod = null;
if (document.documentElement.hasAttribute('data-glass')) import('./map.js?v=5').then((m) => { mapMod = m; }).catch(() => {});
// Each page keeps its place: leaving a page notes how far down it was, and coming back within half an hour returns there
// (until The Lair is closed). Tapping the page's own button again still goes to the top. Nothing is stored or fetched for it.
const placeY = {};
function placeBack(v) {
  const p = placeY[v]; delete placeY[v];
  if (!p || !(p.y > 60) || Date.now() - p.at > 30 * 60e3 || ['reader', 'search'].includes(v)) return;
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
  ...(hasPlaces() ? [{ label: 'Choose the place behind', icon: 'image', run: openPlaces }] : []),
  { label: 'Switch to the Classic look', icon: 'pc', run: () => document.querySelector('.tabbar [data-look-switch]')?.click() },
  { label: 'Back to the homepage', icon: 'globe', run: () => { (FRAMED ? window.parent : window).location.href = '/'; } },
]));
document.querySelectorAll('[data-go]').forEach(el => el.addEventListener('click', () => openView(el.dataset.go)));
// Fewer apps on Home (27 Dec 2026): Camera holds three pages. A tap on the app, or on the page's title, lets
// the owner choose, in a small menu at the button. 'was' are the apps they took the place of: their place on Home and
// how often they were opened carry over.
const GROUPS = {
  camera: { title: 'Camera', was: ['filmcam', 'live', 'webcam'], of: [['filmcam', 'Film camera', 'aperture'], ['webcam', 'Webcam', 'pc'], ['live', 'Go live', 'mic']] },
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
  const guest = username.toLowerCase() === 'guest'; // the guest comes in with the owner's code, not a password
  btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
  try {
    const res = await fetch(`${EDGE}/auth/${guest ? 'guest' : 'login'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(guest ? { code: password } : { username, password }) });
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
  if (ownStore.get('lair.along') && mayAlong()) loadAlong().catch(() => {});
  if (!booted) { booted = true; boot(); homeSince = performance.now(); if (current === 'home') { showHouse(); showKeep(); } }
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
for (const id of ['connect-pc-card', 'pc-offline-note', 'home-xfer', 'home-memories']) { const el = document.getElementById(id); if (el) revealWatch.observe(el, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true }); }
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
// a game or a map, where a downward drag means something else.
// An iPhone or iPad gives softly at the ends by itself. In Safari that also brings Safari's own pull to refresh, so ours stays away there.
const IOS_END = CSS.supports('-webkit-touch-callout', 'none'); if (IOS_END) document.documentElement.classList.add('ios-end');
if (TOUCHY && !(IOS_END && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches))) {
  let y0 = 0; let x0 = 0; let on = false; let sure = false; let pull = 0; let el = null; let going = false;
  const NEED = 64;
  const busy = (t) => topModal() || going || current === 'reader' || current === 'pad' || /\b(theatre|standby-on|wall-on|tv-on|he-on|home-edit)\b/.test(document.body.className)
    || !t || !t.closest || t.closest('canvas, .leaflet-container, .ip-line, .ip-cards, .ip-seasons, input[type="range"], textarea, .player-bar, .ms-full, .sb, .nw, .vpk, .vr-screen, .vr-yt, .cm-msgs, .mb-stage, .gm-play, .ls, .tr-big, video') || document.fullscreenElement;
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
    if (sure && pull >= NEED) { on = false; going = true; pull = NEED; paint(); whereSave(); navigator.serviceWorker?.controller?.postMessage({ fresh: true }); setTimeout(() => location.reload(), 260); }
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
  if (listenMod?.listening() && !topModal()) { listenMod.earClose(); return true; } // the film's sound on this device lies over the page
  if (topModal() || /\b(theatre|standby-on|wall-on|tv-on|h-editing|ms-on)\b/.test(b.className) || document.querySelector('.nw .nw-x, .vpk, .tr-big') || !$('select-bar').hidden || !$('drive-bar').hidden) {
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
  const arm = (back = false) => { if (FRAMED) return; try {
    // after a Back the address is the older step's: the page that is open is written there, or that older page would open by itself
    const at = back ? `${location.pathname}${location.search}${current === 'home' ? '' : `#${current}`}` : location.href;
    history.replaceState({ lair: 1 }, '', at); history.pushState({ lair: 1 }, '', at); sessionStorage.setItem('lair.trap', String(history.length)); } catch {} };
  try { const n = Number(sessionStorage.getItem('lair.trap')); if (!n || history.length < n || performance.getEntriesByType('navigation')[0]?.type === 'navigate') arm(); } catch {} // come to afresh (from the homepage, say): that step is not there yet
  // (an address changed from outside, by a tapped notification or a Shortcut, also arrives here, without our mark: not Back)
  let swipedAt = 0; let poppedAt = 0; // a browser with a swipe of its own sends both for one stroke: it counts once
  if (!FRAMED) addEventListener('popstate', (e) => { const h = location.hash.slice(1); if (booted && !e.state && (VIEWS.includes(h) || mailHash(h) || keepHash(h) || h.startsWith('drive-'))) return; if (booted && Date.now() - swipedAt < 700) { arm(true); return; } poppedAt = Date.now(); if (booted && (wm?.split() ? wm.back() : goBack())) arm(true); else { try { sessionStorage.removeItem('lair.trap'); } catch {} history.back(); } });
  // our own swipe, for a Home Screen app on an iPhone, which has no Back of its own: start at the left edge, drag right
  let x0 = null; let y0 = 0; let dx = 0; let chip = null;
  const busy = (t) => $('photo-lightbox').classList.contains('active') || current === 'reader' || current === 'pad' || document.body.classList.contains('standby-on') || !t.closest || t.closest('canvas, .leaflet-container, .ip-line, .ip-cards, .ip-seasons, input[type="range"], .sb, .mb-stage, .gm-play, .fc-cam');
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
  addEventListener('touchend', () => { if (x0 === null) return; const did = dx > 70; away(); if (did && Date.now() - poppedAt > 700) { haptic('edge'); swipedAt = Date.now(); goBack(); } }, { passive: true });
  addEventListener('touchcancel', () => { if (x0 !== null) away(); }, { passive: true });

  // press and hold a dock / taskbar button for that page's shortcuts
  const toCat = (k) => { const first = !!onOpen.videos; if (videoShow) videoShow = ''; videoCat = k; shelfIntro = true; openView('videos'); if (!first) renderVideos(); };
  const toSeg = (k) => { openView('photos'); document.querySelector(`#photos-seg .seg[data-seg="${k}"]`)?.click(); };
  const SHORT = {
    home: () => [{ label: 'Search everything', icon: 'search', run: () => openSearch() }, { label: 'StandBy clock', icon: 'moon', run: openStandby }, { label: 'Lock The Lair', icon: 'lock', run: () => $('btn-signout').click() }],
    photos: () => [{ label: 'Library', icon: 'photos', run: () => toSeg('all') }, ...(isPerson() ? [] : [{ label: 'Favourites', icon: 'heart', run: () => toSeg('favs') }]), { label: 'Folders', icon: 'folder', run: () => toSeg('folders') }, ...(isPerson() ? [] : [{ label: 'Homepage photos', icon: 'star', run: () => toSeg('site') }])],
    videos: () => [...((videos || []).some(isAnime) ? [{ label: 'Anime', icon: 'film', run: () => toCat('anime') }] : []), { label: 'Downloads', icon: 'down', run: () => toCat('mine') }, { label: 'Stash', icon: 'link', run: () => toCat('links') }, ...(isGuest() ? [] : [{ label: 'Explore', icon: 'globe', run: () => toCat('explore') }])],
    vault: () => [...(mayShare() ? [{ label: 'Shared links', icon: 'link', run: () => { openView('vault'); sharesSheet(); } }] : []), ...(isPerson() ? [] : [{ label: 'Recently deleted', icon: 'undo', run: () => { openView('vault'); vaultMore((m) => m.bin()); } }]), { label: 'Search everything', icon: 'search', run: () => openSearch() }],
  };
  document.querySelectorAll('.tab[data-target]').forEach((t) => { const mk = SHORT[t.dataset.target]; if (mk) holdFor(t, () => actionSheet(t.textContent.trim(), mk())); });
}

// Half-typed words are kept on the device (a chat message, a Clipboard line) for a day, so leaving
// the page or the app closing does not lose them. Emptied when sent; removed on Lock.
const DRAFT = 'lair.draft';
function draftGet(k) { const d = (store.get(DRAFT) || {})[`${whoTag()}|${k}`]; return d && Date.now() - d.at < 24 * 3600e3 ? d.t : ''; }
function draftSet(k, t) { const all = store.get(DRAFT) || {}; const key = `${whoTag()}|${k}`; if (t && String(t).trim()) all[key] = { t: String(t).slice(0, 20000), at: Date.now() }; else delete all[key]; for (const x of Object.keys(all)) if (Date.now() - all[x].at > 24 * 3600e3) delete all[x]; if (Object.keys(all).length) store.set(DRAFT, all); else store.del(DRAFT); }
window.lairDraft = { get: draftGet, set: draftSet };
function forgetDevice() {
  try { navigator.serviceWorker?.controller?.postMessage({ forget: 'pics' }); caches.delete('lair-pics-v1'); caches.delete('lair-room-v1'); store.del('lair.room'); store.del('lair.wall'); } catch {} // the kept small pictures (sw.js)
  for (const k of ['lair.clip', 'lair.along', 'lair.shelf', 'lair.cal', 'lair.wish', 'lair.books', 'lair.search.recent', 'lair.drives', 'lair.cars', 'lair.comms', 'lair.comms.msgs', 'lair.docdates', 'lair.music.pass', 'lair.hand', 'lair.mail', 'lair.mail.draft', 'lair.mail.pics', 'lair.mood', 'lair.games', 'lair.games.shelf', 'lair.study', 'lair.study.dates', 'lair.study.run', 'lair.study.used', 'lair.keep', 'lair.quran', LABS_KEY, WHERE_KEY, DRAFT]) store.del(k);
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith('lair.music.last') || k.startsWith('lair.videoList') || k.startsWith('lair.gal.first') || k.startsWith(LAST))) localStorage.removeItem(k); } } catch {}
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
    const list = ((await r.json()).profiles || []).slice(0, 40).map((p) => ({ u: String(p.username || ''), n: String(p.name || p.username || '').slice(0, 40), o: p.owner ? 1 : 0, ...(p.guest ? { g: 1 } : {}) })).filter((p) => p.u);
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
  for (const x of $('pf-list').children) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }
  $('signin-error').textContent = ''; $('signin-user').value = p.u; $('signin-pass').value = '';
  guestField(!!p.g);
  pfMode('one');
  const av = document.createElement('span'); av.innerHTML = pfAv(p); av.firstChild.id = 'pf-av'; $('pf-av').replaceWith(av.firstChild);
  $('pf-name').textContent = p.n || p.u; $('pf-back').textContent = 'Switch profile';
  if (p.o) await showFaceIdIfSetUp(); else { $('faceid-box').hidden = true; $('password-box').hidden = false; }
  if (!$('password-box').hidden) $('signin-pass').focus({ preventScroll: true });
});
// The guest types the owner's code where the others type a password
function guestField(on) { const i = $('signin-pass'); i.placeholder = on ? 'Guest code' : ''; i.autocomplete = on ? 'off' : 'current-password'; i.previousElementSibling.textContent = on ? 'Guest code' : 'Password'; }
$('pf-other').addEventListener('click', () => { guestField(false); $('signin-error').textContent = ''; $('signin-user').value = ''; pfMode('plain'); $('faceid-box').hidden = true; $('password-box').hidden = false; $('signin-user').focus(); });
$('pf-back').addEventListener('click', () => { guestField(false); $('signin-error').textContent = ''; $('signin-pass').value = ''; showSignin(true); });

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
  onOpen.music = initMusic;
  bindLightbox();
  if (may('photos') && FRAMED !== 'win') loadMemories();
  const params = new URLSearchParams(location.search);
  const want = location.hash.replace('#', '').replace(/^theater$/, 'videos'); // old links to Theater
  if (params.get('share') === 'true') { history.replaceState({}, '', location.pathname); openView('vault'); }
  else if (albumFromHash()) { /* an album, from the iPhone's widget */ }
  else if (want === 'wall' && !FRAMED) { history.replaceState(null, '', location.pathname); openWall(); }
  else if (want === 'standby') { history.replaceState(null, '', location.pathname); openStandby(); }
  else if ((mailHash(want) || keepHash(want)) && !FRAMED) fromNoteSoon(want);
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
// The small phone beside "PC online": lit while the iPhone is on the cable, faint while it is not (the PC looks every minute)
async function phoneSign() {
  const el = $('pc-phone');
  try {
    const a = await api('/api/iphone');
    if (typeof a.plugged !== 'boolean') { el.hidden = true; $('pc-pill').removeAttribute('title'); return; }
    el.hidden = false; el.classList.toggle('on', a.plugged);
    $('pc-pill').title = a.plugged ? 'iPhone plugged in' : 'iPhone not plugged in';
  } catch { el.hidden = true; }
}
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
    $('connect-pc-card').hidden = r.paired || isPerson();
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
    if (r.online && may('control')) pollTransfers(); else $('home-xfer').hidden = true;
    if (r.online && !isPerson()) phoneSign(); else $('pc-phone').hidden = true;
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
// the small cross on a row of Home's card: the card itself opens the Arriving page, so the click stops here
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
  if (LK.on && current === 'vault') drivePaintPlaces();
  if (LK.on) { if (pct <= 90) $('drive-usage-fill').style.background = 'var(--ink)'; $('drive-usage-text').textContent = `${fmtBytes(u.used)} used, ${fmtBytes(Math.max(0, u.quota - u.used))} left${u.counting ? ' (counting…)' : ''}`; return; }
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
const openControl = () => { if (!may('control')) return; if (lastStatus && !lastStatus.paired) return openView('home'); openView('control'); };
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
let driveLayout = store.get('lair.driveLayout') || (LK.on ? 'grid' : 'list');
let driveQuery = '';
let driveShown = null; let driveAt = 0; // the folder on the screen, and when the PC was last asked about it
let driveReadOnly = false; // a person looking in one of the owner's areas
let driveCan = 'edit'; // what a person may do here: look, add (new things only) or edit (Settings › People)
const CAN_WORD = { look: 'Look only', add: 'Can add', edit: 'Can change' };
const myFolder = () => (isPerson() ? `People/${who.username}` : '');
const inMine = (p) => isPerson() && (p === myFolder() || String(p).startsWith(`${myFolder()}/`));
// The Vault opens on the owner's own files (a person: on their own folder). The PC's other folders are the row of places above them.
const vaultHome = () => myFolder() || 'Files';
const PLACE_NAMES = { Movies: 'Videos', Music: 'Audibles', Backups: 'Phone backups' };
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
  $('dsel-along').addEventListener('click', () => { const l = drivePickItems(); if (l.length) { drivePick(false); takeAlong(l); } });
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
      ...(mayShare() && (!isPerson() || inMine(here.path)) ? [{ label: 'Ask for files: a link where others put theirs in here', icon: 'cloudup', run: () => makeShare(here, 'drop') }] : []),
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
// What a page showed last is kept on the device too (2 Jan 2027), so the Vault and the Gallery open at once after The Lair
// was closed; the PC's answer replaces it a moment later. The last 24 small lists, up to a week; forgotten on Lock.
const LAST = 'lair.last:';
const lastKeyOf = (k) => `${LAST}${whoKey()}|${k}`;
function lastGet(k) { try { const r = JSON.parse(localStorage.getItem(lastKeyOf(k)) || 'null'); return r && Date.now() - r.at < 7 * 864e5 ? r.v : null; } catch { return null; } }
function lastSet(k, v) {
  try {
    const t = JSON.stringify({ at: Date.now(), v }); const key = lastKeyOf(k);
    if (t.length > 90_000) return localStorage.removeItem(key); // a very big folder is asked for each time
    localStorage.setItem(key, t);
    const all = Object.keys(localStorage).filter((x) => x.startsWith(LAST)); if (all.length <= 24) return;
    const at = (x) => Number(/^\{"at":(\d+)/.exec(localStorage.getItem(x) || '')?.[1]) || 0;
    all.map((x) => [at(x), x]).sort((a, b) => a[0] - b[0]).slice(0, all.length - 24).forEach(([, x]) => localStorage.removeItem(x));
  } catch { /* full, or private mode */ }
}
function lastDrop(start = '') { try { for (const x of Object.keys(localStorage)) if (x.startsWith(start ? lastKeyOf(start) : LAST)) localStorage.removeItem(x); } catch { /* private mode */ } }
const driveForget = () => { driveKept.clear(); lastDrop('v:'); }; // something was moved or deleted: no folder is shown from memory
const passOver = (exp) => !!exp && parseInt(exp, 36) * 1000 < Date.now() + 60_000; // the links in a kept folder hold for a day or two
let driveAway = false; // the PC did not answer last time: the page says so, and does not go back and forth
function driveFromDevice(path) {
  if (pcOnline === false || driveAway) return null; const k = lastGet(`v:${path}`); if (!k?.data?.items) return null;
  if (k.usage && !lastUsage) renderUsage(k.usage);
  return { items: driveUnpack(k.data), can: k.can, old: passOver(k.data.exp) };
}
let drivePlaces = null; let drivePlacesAt = 0; let placesAsk = null;
const driveSig = (l) => l.map((i) => `${i.name}|${i.modified}|${i.size ?? i.count ?? ''}|${i.look?.c || ''}${i.look?.i || ''}`).join('\n');
async function placesList(fresh) {
  if (!drivePlaces || fresh || Date.now() - drivePlacesAt > 5 * 60_000) {
    placesAsk ||= api('/api/drive/list?path=').then((d) => { drivePlaces = d.items; drivePlacesAt = Date.now(); renderUsage(d.usage); lastSet('places', d.items); }).finally(() => { placesAsk = null; });
    await placesAsk;
  }
  return drivePlaces.map((i) => (i.path === vaultHome() ? { ...i, name: isPerson() ? 'My folder' : 'Files' } : { ...i, name: PLACE_NAMES[i.path] || i.name }));
}
const driveUp = () => (drivePlaces?.some((i) => i.path === drivePath) || !drivePath.includes('/') ? vaultHome() : drivePath.split('/').slice(0, -1).join('/'));
const driveStale = () => { if (driveAt && Date.now() - driveAt > 5 * 60_000 && !drivePicking) loadDrive(); };
let driveSoonT = 0; const driveSoon = () => { clearTimeout(driveSoonT); driveSoonT = setTimeout(() => { if (current === 'vault') loadDrive(); else driveAt = driveAt && 1; }, 600); }; // after an upload: once for a whole batch
let driveOld = false; // what is on the page came from the device and its links have run out
function driveTake(rec) {
  driveOld = !!rec.old; driveItems = rec.items; driveCan = rec.can; driveReadOnly = driveCan === 'look'; driveShown = drivePath;
}
async function loadDrive(path = drivePath) {
  path ||= vaultHome();
  const list = $('drive-list'); const me = ++driveAsk; let slow = 0;
  if (path !== driveShown) { // another folder: its name is there with the tap, and its things from last time if it was open before
    if (drivePicking) drivePick(false);
    driveQuery = ''; $('drive-search').value = ''; driveWords = null; wordsSeq++; clearTimeout(wordsTimer);
    drivePath = path; driveDrawn = 0;
    const kept = driveKept.get(path) || driveFromDevice(path); if (!drivePlaces) drivePlaces = lastGet('places');
    if (kept) { driveTake(kept); renderDrive(); if (current === 'vault') window.scrollTo(0, 0); }
    else {
      driveShown = null; driveItems = []; driveReadOnly = isPerson(); driveHead(); $('drive-count').textContent = ''; $('drive-words')?.remove(); list.classList.add('going');
      slow = setTimeout(() => { if (me !== driveAsk) return; list.className = `drive ${driveLayout === 'grid' ? 'grid' : 'list'}`; list.innerHTML = shape(driveLayout === 'grid' ? 'grid' : 'rows'); }, list.children.length ? 260 : 0);
    }
  }
  const places = path === vaultHome() ? placesList() : null; places?.catch(() => {}); // asked side by side, not one after the other
  try {
    const data = await api(`/api/drive/list?v=2&path=${encodeURIComponent(path)}`);
    driveAway = false; if (me !== driveAsk) return;
    const first = driveShown !== path; const was = first ? '' : driveSig(driveItems) + driveCan;
    drivePath = path; store.set('lair.drivePath', path === vaultHome() ? '' : path); driveAt = Date.now();
    const rec = { items: driveUnpack(data), can: !isPerson() ? 'edit' : data.can || (data.readOnly === false ? 'edit' : 'look') };
    const wasOld = driveOld;
    if (!/(^|\/)hidden(\/|$)/i.test(path)) lastSet(`v:${path}`, { data, can: rec.can, usage: data.usage });
    driveKept.delete(path); driveKept.set(path, rec); if (driveKept.size > 40) driveKept.delete(driveKept.keys().next().value);
    const same = !first && !wasOld && list.querySelector('.item') && was === driveSig(rec.items) + rec.can;
    if (same) { const by = new Map(driveItems.map((i) => [i.path, i])); rec.items = rec.items.map((i) => (by.has(i.path) ? Object.assign(by.get(i.path), i) : i)); } // nothing new: nothing moves, only the links are fresh ones
    driveTake(rec); renderUsage(data.usage); if (!same) renderDrive();
    if (places) places.then(() => { if (me === driveAsk) drivePaintPlaces(); }, () => {});
    else if (!drivePlaces && isPerson()) placesList().then(() => {}, () => {});
  } catch (e) {
    if (me !== driveAsk) return;
    if ((e.status === 404 || e.status === 403) && path !== vaultHome()) { driveKept.delete(path); lastDrop(`v:${path}`); showToast('That folder is not there any more.'); return loadDrive(vaultHome()); }
    if (!e.offline && driveShown === path && driveItems.length) { showToast(e.message, 'error'); return; } // the list stays
    driveAway = !!e.offline; driveItems = []; driveShown = null; driveKept.clear(); if (drivePicking) drivePick(false);
    LK.last(false); list.className = 'drive list'; $('drive-words')?.remove(); $('drive-count').textContent = ''; $('drive-select').hidden = true;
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
  if (LK.on) LK.RM.vault({ front: front && !driveQuery, usage: lastUsage, places: drivePlaces, names: PLACE_NAMES, home: vaultHome(), open: loadDrive, canAdd: !driveReadOnly, person: isPerson(), peeks: LK.peeks, peekLast: LK.peekLast });
  if (LK.on) { box.hidden = true; return lkPlaces(); }
  if (!front || !drivePlaces || driveQuery) { box.hidden = true; return; }
  const tile = (attr, ic, name, sub) => `<button type="button" class="dp-b" ${attr}><span class="dp-ic">${icon(ic)}</span><span class="dp-t"><b>${esc(name)}</b><span>${esc(sub)}</span></span></button>`;
  const html = drivePlaces.filter((i) => i.path !== vaultHome()).map((i) => tile(`data-p="${esc(i.path)}"`, PLACE_ICONS[i.path] || 'folder', PLACE_NAMES[i.path] || i.name, i.shared ? `Shared with you · ${CAN_WORD[i.can].toLowerCase()}` : i.used != null ? fmtBytes(i.used) : 'Look only')).join('')
    + (mayShare() ? tile('data-do="links"', 'link', 'Shared links', 'Links you sent') : '') + (isPerson() ? '' : tile('data-do="bin"', 'undo', 'Recently deleted', 'Kept 30 days'));
  box.hidden = !html; if (box._html !== html) { box._html = html; box.innerHTML = html; }
}

// Horizon: on the front page the places stand among the folders, as tiles that show what is in them
function lkPlaces() {
  const list = $('drive-list'); list.querySelectorAll('.lk-place').forEach((el) => el.remove()); const br = list.querySelector('.lk-br'); if (!br || !drivePlaces) return;
  if (!LK.RM.on) for (const p of drivePlaces) { if (p.path === vaultHome()) continue; const el = LK.place(p, PLACE_NAMES[p.path] || p.name, PLACE_ICONS[p.path] || 'folder'); el.addEventListener('click', () => loadDrive(p.path)); br.before(el); }
  LK.look(drivePath, list, true);
}
let driveDrawn = 0; let driveEnd = null; // how many rows are on the page; the rest follow as the end comes near
const extOf = (n) => { const m = /\.([a-z0-9]{1,4})$/i.exec(n); return m ? m[1].toUpperCase() : ''; };
function driveRow(item) {
  const el = document.createElement('div'); el.className = 'item'; el._it = item;
  const folder = item.type === 'folder'; const ext = folder || item.thumb ? '' : extOf(item.name); const tiles = LK.on && $('drive-list').classList.contains('grid'); const page = tiles ? LK.pageOf(item) : '';
  if (tiles && folder) el.classList.add('lk-f');
  const thumb = item.thumb
    ? `<span class="thumb${item.kind === 'video' ? ' k-video' : ''}">${item.kind === 'video' ? icon('film') : ''}<img src="${esc(picUrl(item.thumb))}" alt="" loading="lazy" decoding="async"></span>`
    : folder ? (tiles ? LK.folderPeek(folderArt(item)) : folderArt(item)) : `<span class="thumb k-${esc(item.kind || 'other')}${ext ? ' has-ext' : ''}">${icon(KIND_ICON[item.kind] || 'box')}${ext ? `<b class="ext">${esc(ext)}</b>` : ''}${page ? `<img class="lk-page" src="${esc(picUrl(page))}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
  const meta = folder ? (item.used != null ? fmtBytes(item.used) : item.count != null ? (item.count === 0 ? 'Empty' : `${item.count.toLocaleString()} item${item.count === 1 ? '' : 's'}`) : 'Folder') : [fmtBytes(item.size), item.modified ? whenLabel(item.modified) : ''].filter(Boolean).join(' · ');
  el.innerHTML = `<button class="item-main" title="${esc(item.name)}">${thumb}<span class="item-text"><span class="item-name">${esc(item.name)}</span><span class="item-meta">${esc(meta)}</span></span></button><button class="item-more" aria-label="More for ${esc(item.name)}">${icon('more')}</button><span class="item-tick" aria-hidden="true">${icon('check')}</span>`;
  el.querySelector('.item-main').addEventListener('click', (e) => { if (drivePicking) driveToggle(item, el, e.shiftKey); else openItem(item); });
  el.querySelector('.item-more').addEventListener('click', () => showActions(item));
  el.querySelector('img')?.addEventListener('error', (e) => { if (!e.target.parentElement) return; if (e.target.classList.contains('lk-page')) return e.target.remove(); e.target.parentElement.className = `thumb k-${item.kind || 'image'}`; e.target.replaceWith(Object.assign(document.createElement('span'), { innerHTML: icon('image') }).firstChild); });
  if (TOUCHY) holdFor(el.querySelector('.item-main'), () => { if (drivePicking) driveToggle(item, el); else showActions(item); });
  if (drivePicking) driveMark(el);
  return el;
}
function driveFill(items, upTo) {
  const list = $('drive-list'); const frag = document.createDocumentFragment();
  const tiled = LK.on && list.classList.contains('grid'); const driveOf = (...l) => l.some((x) => x.querySelector('.lk-f')); // files start on a line of their own after the folders
  const lkFront = LK.on && drivePath === vaultHome() && !driveQuery; const br = () => { const b = document.createElement('i'); b.className = 'lk-br'; return b; };
  for (const it of items.slice(driveDrawn, upTo)) { if ((lkFront || (tiled && driveOf(frag, list))) && it.type !== 'folder' && !list.querySelector('.lk-br') && !frag.querySelector('.lk-br')) frag.append(br()); frag.appendChild(driveRow(it)); }
  driveDrawn = Math.min(items.length, upTo); list.appendChild(frag);
  if (lkFront && driveDrawn >= items.length && !list.querySelector('.lk-br')) list.append(br());
  if (LK.on) { if (lkFront) lkPlaces(); else if (list.classList.contains('grid')) LK.look(drivePath, list); }
}
function renderDrive() {
  driveHead();
  if (LK.on) { $('view-vault').classList.toggle('lk-search', !!driveQuery); LK.last(drivePath === vaultHome() && !driveQuery); }
  const grid = driveLayout === 'grid' || (LK.on && drivePath === vaultHome() && !driveQuery); const list = $('drive-list'); const items = sortedItems(); const inside = wordsBlock(list);
  $('drive-view-toggle').innerHTML = icon(grid ? 'list' : 'grid');
  $('drive-view-toggle').setAttribute('aria-label', grid ? 'Show as list' : 'Show as grid');
  const front = drivePath === vaultHome(); const n = items.length;
  $('drive-count').textContent = driveQuery ? `${n.toLocaleString()} found here` : front ? (isPerson() ? 'My folder' : 'My files') : `${n.toLocaleString()} item${n === 1 ? '' : 's'}`;
  $('drive-select').hidden = driveCan !== 'edit' || !driveItems.length;
  driveEnd?.disconnect(); driveEnd = null;
  const keep = Math.max(60, driveQuery ? 0 : driveDrawn); driveDrawn = 0; // a repaint keeps as much on the page as there was
  list.className = `drive ${grid ? 'grid' : 'list'}${drivePicking ? ' picking' : ''}`; list.innerHTML = '';
  if (!n) { list.innerHTML = inside ? '' : `<div class="empty">${driveQuery ? 'Nothing matches that search.' : driveReadOnly ? 'This folder is empty.' : `<strong>${front ? 'Your files go here' : 'This folder is empty'}</strong><span>${matchMedia('(pointer: fine)').matches ? 'Drop files on this page, or press the button.' : 'Send anything from this phone.'}</span><button type="button" class="btn" id="drive-empty-add">${icon('upload')}Upload files</button>`}</div>`; list.querySelector('#drive-empty-add')?.addEventListener('click', () => $('drive-file-input').click()); return; }
  if (n || !LK.on) driveFill(items, keep); else if (front && !driveQuery) driveFill([], 0);
  arriveIn(list, `drive|${drivePath}|${driveLayout}`, '.item', 18);
  if (driveDrawn < n) {
    const end = document.createElement('div'); end.className = 'drive-end'; list.appendChild(end);
    driveEnd = new IntersectionObserver((es) => { if (!es.some((x) => x.isIntersecting) || !end.isConnected) return; end.remove(); driveFill(items, driveDrawn + 120); if (driveDrawn < items.length) { list.appendChild(end); driveEnd.unobserve(end); driveEnd.observe(end); } }, { rootMargin: '1400px 0px' });
    driveEnd.observe(end);
  }
}

// js/looks.js: the last files used, and what stands beside the page's name

// ---- several at once: Select, then Move or Delete ----
let drivePicking = false; const drivePicked = new Set(); let driveLastPick = '';
const drivePickItems = () => driveItems.filter((i) => drivePicked.has(i.path));
function driveMark(el) { const on = drivePicked.has(el._it.path); el.classList.toggle('picked', on); el.querySelector('.item-main').setAttribute('aria-pressed', String(on)); }
function drivePaintPick() {
  document.querySelectorAll('#drive-list .item').forEach(driveMark); const n = drivePicked.size;
  $('dsel-count').textContent = n ? `${n.toLocaleString()} selected` : 'Tap what you want'; $('dsel-move').disabled = $('dsel-del').disabled = $('dsel-along').disabled = !n; $('dsel-along').hidden = !mayAlong();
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
  import('./vaultmore.js?v=3').then((m) => {
    m.init({ $, esc, icon, api, postJSON, openSheet, closeSheet, askText, showConfirm, showToast, fmtBytes, folderArt, unpack: driveUnpack, places: placesList, home: vaultHome, isPerson,
      title: (p) => { const t = driveTrail(p); return t.length || !p ? t : [{ name: isPerson() ? 'My folder' : 'Files', path: p }]; },
      changed: () => { LK.forget(); peekShut(); driveForget(); drivePlacesAt = 0; if (drivePicking) drivePick(false); loadDrive(); } });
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
  if (LK.on && current === 'vault') LK.used(item);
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
  if (item.path.includes('/')) acts.push(...alongActs([item]));
  if (!isPerson()) {
    if (/^(Files|Photos|Movies|Backups)\//.test(item.path) && !/^(Photos\/(.*\/)?Hidden|Files\/Mail)(\/|$)/i.test(item.path) && (item.type === 'folder' || item.path.startsWith('Movies/'))) acts.push({ label: 'Who can open it', icon: 'face', run: () => whoCan({ name: item.name, paths: [item.path], what: 'open', place: 'vault' }) });
    if (item.type === 'folder') acts.push({ label: 'Ask for files: a link where others put theirs in here', icon: 'cloudup', run: () => makeShare(item, 'drop') });
  }
  if (isPerson() && mayShare() && item.type === 'folder' && inMine(item.path)) acts.push({ label: 'Ask for files: a link where others put theirs in here', icon: 'cloudup', run: () => makeShare(item, 'drop') });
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
  try { await postJSON('/api/drive/rename', { path: item.path, name }); showToast('Renamed', 'success'); peekShut(); loadDrive(); }
  catch (e) { showToast(e.message, 'error'); }
}
async function deleteItem(item, after = () => loadDrive()) {
  const what = item.type === 'folder' ? 'this folder and everything in it' : 'this file';
  if (!(await showConfirm(`Delete ${item.name}?`, `This moves ${what} to Recently deleted. ${isPerson() ? 'It is gone for good after 30 days.' : 'You can put it back from the Vault for 30 days.'}`, 'Delete'))) return false;
  try { await postJSON('/api/drive/delete', { path: item.path }); showToast('Deleted', 'success'); peekShut(); driveForget(); after(); return true; }
  catch (e) { showToast(e.message, 'error'); return false; }
}

// ---- share links and drop-box links (owner only; the PC keeps them, ibadhasan.com/share opens them) ----
const shareUrl = (id) => `${SITE}/share#${id}`;
const SHARE_WHAT = {
  file: 'Anyone with the link can download this file.',
  folder: 'Anyone with the link can see what is in this folder and download it.',
  drop: "Anyone with the link can send files into this folder. They can't see what is in it. Files count toward your Lair storage.",
  pics: 'Anyone with the link can look through these photos and videos as a gallery and download them.', // 20 Dec 2026
};
const runsOut = (s) => (s.expires ? `until ${new Date(s.expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'with no end date');
function makeShare(item, kind, done) { // done(url): the Send page notes it in its list
  const body = openSheet(kind === 'drop' ? `Drop box: ${item.name}` : `Share ${item.name}`, `<p class="sheet-note">${SHARE_WHAT[kind]}</p>
    ${kind === 'pics' ? '<label class="field"><span>Name shown on the page (optional)</span><input type="text" id="sh-name" maxlength="80" autocomplete="off" placeholder="Photos" value="${done ? esc(item.name) : ""}"></label>' : ''}
    <label class="field"><span>Link works for</span><select id="sh-days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="0">Until I remove it</option></select></label>
    <label class="field"><span>Password (optional)</span><input type="text" id="sh-pass" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="No password"></label>
    <button class="btn btn-primary btn-block" id="sh-make">${icon('link')}Make the link</button>`);
  body.querySelector('#sh-make').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    const password = body.querySelector('#sh-pass').value.trim();
    try {
      const { share } = await postJSON('/api/shares', { kind, path: item.path, paths: item.paths, name: kind === 'pics' ? (body.querySelector('#sh-name')?.value || '').trim() : undefined, days: Number(body.querySelector('#sh-days').value), password });
      showShare(share, password); done?.(shareUrl(share.id));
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
  const body = openSheet('Shared links', '<p class="sheet-note ld-late">Loading…</p>'); const wait = body.firstElementChild;
  let list;
  try { list = (await api('/api/shares')).shares; } catch (e) { if (wait.isConnected) body.innerHTML = `<p class="sheet-note">${esc(e.message)}</p>`; return; }
  if (!wait.isConnected) return; // another sheet is there by now
  if (!list.length) { body.innerHTML = '<p class="sheet-note">No links yet. Send › Anybody makes one.</p>'; return; }
  body.innerHTML = `<p class="sheet-note">Removing a link stops it at once. The files stay on your PC.</p><div class="sheet-group">${list.map((s, i) => `<div class="sh-row">
      <span class="sh-ic">${icon(s.kind === 'drop' ? 'cloudup' : 'link')}</span>
      <span class="sh-text"><b>${esc(s.name)}</b><span class="soft">${s.kind === 'drop' ? `Drop box · ${s.uploads} received` : `${s.kind === 'pics' ? `${s.count || ''} photos` : s.kind === 'folder' ? 'Folder' : 'File'} · ${s.downloads} download${s.downloads === 1 ? '' : 's'}`} · ${runsOut(s)}${s.hasPassword ? ' · password' : ''}${s.by && !isPerson() ? ` · made by ${esc(s.by)}` : ''}</span></span>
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
    showToast(items.length === 1 ? 'Saving to your downloads' : `Saving ${items.length} to your downloads`, 'success'); return true;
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
  if (!navigator.canShare({ files: saveReady.files })) { saveReady = null; items.slice(0, 1).forEach(link); return true; }
  try { await navigator.share({ files: saveReady.files }); saveReady = null; say('Save'); return true; }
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
const GALLERY_JS = './gallery.js?v=12'; let gal = null; let galReady = null;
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
  for (const [id, send] of [['sel-share', true], ['sel-along', false]]) $(id).addEventListener('click', () => { const items = selItems(); if (!items.length) return; setSelecting(false); takeAlong(items, send); });
  $('site-add').addEventListener('click', () => $('site-input').click());
  $('site-input').addEventListener('change', (e) => { uploadToSite([...e.target.files]); e.target.value = ''; });
  // Load more as you scroll near the bottom
  phMore = new IntersectionObserver((es) => { if (es.at(-1).isIntersecting && phNext && !phLoading && !ph.cards && current === 'photos' && phSeg !== 'site') loadPhotos(true); }, { rootMargin: '600px' });
  phMore.observe($('photos-more'));
  galReady = import(GALLERY_JS).then((m) => {
    m.init({ $, api, edge, esc, icon, haptic, PC: TUNNEL_URL, pic: picUrl, openSheet, showToast, isPerson, ph, whoCan, cancelSelect: () => { if (selecting) setSelecting(false); }, query: phQuery, from: () => phFrom, setFrom: (v) => { phFrom = v; },
      lastGet, lastSet, rows: LK.on, sharper: (tall) => LK.sharper($('photos-grid'), tall), onMonths: (l) => { LK.setMonths(l); galTop(); }, onLevel: () => galTop(),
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
  $('photos-title').textContent = 'Gallery'; if (LK.on && !phLib()) LK.photoTop([], {});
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
// Horizon: the newest month shown opens with one of its photographs (js/looks.js)
const galTop = () => { if (LK.on) LK.photoTop(phItems, { show: phLib() && !ph.hidden && !ph.cards, kind: ph.kind }); };
let phToken = 0; // only the newest load paints (Search can start one while the first is still on its way)
// The Library's first 120 as last shown are kept on the device (16 Dec 2026), so it
// opens at once; the PC's answer replaces them. Forgotten on Lock (forgetDevice).
const galFirstKey = () => `lair.gal.first:${whoKey()}${phSeg === 'favs' ? ':favs' : ''}`; // Favourites too since 23 Dec 2026
const galSeen = new Map(); // folders, Hidden, one kind: their first 120 as shown this visit, at once when opened again
async function loadPhotos(more) {
  const grid = $('photos-grid');
  const q = phQuery(); const plain = !more && ['view=all', 'view=favs'].includes(q.toString()) && !phFrom && phLib();
  q.set('limit', '120'); if (more && phNext) q.set('before', phNext); else if (phFrom) q.set('from', phFrom);
  let kept = null;
  if (!more) {
    picLane();
    phItems = []; phNext = null;
    if (plain) { try { kept = JSON.parse(localStorage.getItem(galFirstKey()) || 'null'); } catch {} } else if (!phFrom) kept = galSeen.get(q.toString()) || null;
    if (kept && Array.isArray(kept.items) && kept.items.length && Date.now() - kept.at < 7 * 864e5) {
      grid.innerHTML = ''; phTotal = kept.total || 0; phCounts = kept.counts || null;
      appendPhotos(kept.items); phItems = kept.items.slice(); galTop(); arriveIn(grid, phKey(), '.ph-month, .ph', 28);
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
    else if (!more && !phFrom) { const k = q.toString(); galSeen.delete(k); galSeen.set(k, { at: Date.now(), items: data.items, total: phTotal, counts: phCounts }); if (galSeen.size > 12) galSeen.delete(galSeen.keys().next().value); }
    // the same photos as shown from the device, links less than 20 hours old: keep the grid, take the fresh list
    if (kept && Date.now() - kept.at < 20 * 36e5 && kept.items.length === data.items.length && kept.items.every((x, i) => x.path === data.items[i].path && !x.fav === !data.items[i].fav && x.dur === data.items[i].dur && x.r === data.items[i].r)) {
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
    phItems.push(...data.items); if (!more) galTop();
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
    return [{ label: `Save${all} to this device`, run: () => $('sel-save').click() }, ...(mayAlong() ? [{ label: `Send${all}`, run: () => $('sel-share').click() }, { label: `Take${all} along`, run: () => $('sel-along').click() }] : []), ...(isPerson() ? [] : [{ label: selItems().every((i) => i.fav) ? `Take${all} off Favourites` : `Add${all} to Favourites`, run: () => $('sel-fav').click() }, { label: `Show${all} on homepage`, run: () => $('sel-site').click() }]),
      { label: 'Stop selecting', run: () => setSelecting(false) }, ...(isPerson() ? [] : [{ label: `Delete${all}`, danger: true, run: deleteSelected }])];
  }
  const pick = () => { setSelecting(true); toggleSelect(it.path, b); };
  return [
    ...(right ? [{ label: 'Open', run: () => b.click() }] : []),
    ...(isPerson() ? [] : [{ label: it.fav ? 'Take off Favourites' : 'Add to Favourites', icon: 'heart', run: () => setFavs([it], !it.fav) }]),
    { label: 'Save to this device', icon: 'down', run: () => { pick(); $('sel-save').click(); } },
    ...alongActs([it]),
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
  const whole = LK.on ? LK.rowPic(it) : ''; const tall = !!$('photos-grid').dataset.tall; if (LK.on) b.style.setProperty('--r', LK.shapeOf(it));
  b.setAttribute('aria-label', `${it.kind === 'video' ? 'Video' : 'Photo'}, ${takenLabel(it.taken)}${it.dur ? `, ${lenWords(it.dur)}` : ''}${it.fav ? ', favourite' : ''}`);
  b.innerHTML = (it.kind === 'video' || !it.thumb ? `<span class="ph-vid">${icon(it.kind === 'video' ? 'film' : 'image')}</span>` : '')
    + (it.thumb ? `<img src="${esc(picUrl(whole && tall ? whole : it.thumb))}"${whole && !tall ? ` data-row="${esc(picUrl(whole))}"` : ''} alt="" loading="lazy" decoding="async">` : '')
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
  paintFav(paths, on); galSeen.clear();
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
  galSeen.clear();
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
  const body = openSheet('Jump to', '<div id="jump-box"><p class="pk-more soft ld-late">Loading…</p></div>');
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
  ['sel-save', 'sel-share', 'sel-along', 'sel-fav', 'sel-site', 'sel-delete'].forEach(id => { $(id).disabled = !n; });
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
// Off since 31 Dec 2026 (Home has room); Edit Home shows it again, per device and person
const dayOnKey = () => `lair.day:${whoKey()}`;
const dayText = () => { $('home-day').textContent = store.get(dayOnKey()) === 1 ? 'Hide On this day' : 'Show On this day'; };
$('home-day').addEventListener('click', () => { if (store.get(dayOnKey()) === 1) store.del(dayOnKey()); else store.set(dayOnKey(), 1); dayText(); loadMemories(); });
async function loadMemories() {
  dayText();
  if (store.get(dayOnKey()) !== 1) { $('home-memories').hidden = true; return; }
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
// into the open chat (pictures, asked first); with Send open, onto the pile (a copy goes to Vault › Files › Clipboard).
const pasteName = (f) => {
  if (!/^image\.\w+$/i.test(f.name)) return f;
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return new File([f], `Screenshot ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${f.name.split('.').pop().toLowerCase()}`, { type: f.type, lastModified: Date.now() });
};
document.addEventListener('paste', async (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length || document.body.classList.contains('signed-out') || document.body.classList.contains('auth-pending')) return;
  const field = e.target?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]');
  if (field && e.clipboardData.getData('text/plain')) return; // words were copied too (a table, a document): they go into the box as usual
  const pics = files.filter((f) => f.type.startsWith('image/')).map(pasteName);
  const sheetOpen = $('sheet')?.classList.contains('active');
  if (sheetOpen || document.querySelector('.overlay.active')) return; // something is open over the page: leave it be
  if (current === 'clip') { e.preventDefault(); loadClip().then((m) => m.take(files.map(pasteName))).catch(() => {}); return; }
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
  if (pics.length && !field) showToast('Open Send, a Vault folder or a chat, then paste the picture there.');
});

// ================= Save a video / Get a song (its own file, js/save.js, 28 Dec 2026) =================
// A link from any site, looked at by the PC first (name, picture, sizes), then saved into Watchables or Music.
const GRAB_JS = './save.js?v=14';
let grabReady = null;
function grabLoad() {
  return grabReady ||= import(GRAB_JS).then((m) => {
    m.init({ $, esc, icon, api, postJSON, fmtBytes, ago, showToast, showConfirm, openSheet, closeSheet, onSheetClose, isPerson, haptic, loadVideos, openSongs: (list) => { openView('music'); if (list) musicNow().then((m) => m?.openList?.(list)); }, reloadMusic: () => music?.reload?.(), hush: () => hushMe(), playVideo: (v) => playVideo(v),
      haveId: (id) => (videos || []).find((v) => v.sv?.yt === id), onBusy: (on) => $('view-videos').classList.toggle('sv-busy', on),
      findVideo: async (path) => { const at = () => (videos || []).find((v) => v.path === path); if (!at()) await loadVideos(true).catch(() => {}); return at(); } });
    return m;
  });
}
function grabSheet(opts) {
  grabLoad().then((m) => m.open(opts && (opts.song || opts.link) ? opts : {})).catch(() => { grabReady = null; showToast('Could not open that. Check your connection.', 'error'); });
}
// The box on the Stash page (1 Jan 2027): search YouTube or paste a link right there, above what was saved. The sheet is
// for Music now, and for Watchables only while its list has not come yet.
let dock = null; let dockWant = null; let dockSoon = 0;
const dockOn = () => !!videos && !videosOffline && !videoQuery && !videoShow && may('save') && (videoCat === 'links' || !videos.length);
function dockPaint() {
  const el = $('saved-dock'); const on = dockOn(); el.hidden = !on; $('view-videos').classList.toggle('sv-docked', on);
  if (!on) { dock?.show(false); if (!dock && !dockSoon && current === 'videos' && videos && !videosOffline && may('save')) dockSoon = setTimeout(() => grabLoad().then((m) => { dock ||= m.dock(el); }).catch(() => { grabReady = null; }), 1500); return; } // ready before it is asked for
  if (dock) { dock.show(current === 'videos'); return; }
  grabLoad().then((m) => { dock ||= m.dock(el); dock.show(dockOn() && current === 'videos'); const w = dockWant; dockWant = null; if (w) { if (w.link) dock.use(w.link); else dock.focus(); } }).catch(() => { grabReady = null; el.innerHTML = '<p class="soft">The search box could not be opened. Check your connection, then come back to this page.</p>'; });
}
// One Download for every page (2 Jan 2027): the same sheet wherever it is opened; on the Stash page the box stands there already.
function saveVideo(opts) {
  const link = opts?.link || '';
  if (!videos || videosOffline || !dockOn() || current !== 'videos') return grabSheet({ link, song: current === 'music' });
  window.scrollTo({ top: 0 }); dockPaint();
  if (dock) { if (link) dock.use(link); else dock.focus(); } else dockWant = { link }; // at once, so a phone brings its keyboard
}
// a link copied anywhere and pasted while Watchables or Music is on screen: the panel opens with it
document.addEventListener('paste', (e) => {
  if (e.defaultPrevented || ['comms', 'mail', 'clip', 'pad', 'reader', 'study'].includes(current) || !may('save') || document.body.classList.contains('signed-out') || document.querySelector('.overlay.active')) return;
  if (e.clipboardData?.files?.length || e.target?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]')) return;
  const t = (e.clipboardData?.getData('text/plain') || '').trim(); if (!/^https?:\/\/\S+/i.test(t) || t.length > 4000) return;
  e.preventDefault(); saveVideo({ link: t });
});

// ================= VIDEOS =================
// Every video in the Movies folder on the PC (and folders inside it). They play in the device's own
// player, nothing extra to download: on an iPhone in Classic it opens full screen, elsewhere it plays here with the
// browser's own controls. Where you stopped is remembered on this device.
// "Save on this device" keeps a video on the phone (Cache Storage "lair-videos-v1", in 8 MB pieces so a
// broken download carries on where it stopped). sw.js plays saved ones from there, with the PC off or no
// signal. Each person only sees what they saved themselves.
// where each video was stopped, per person on this device (Dec 2026: someone else's Home showed the owner's last video)
const posKey = () => (isPerson() ? `lair.videoPos:${whoKey()}` : 'lair.videoPos');
const NATIVE_OK = /\.(mp4|m4v|mov|webm)$/i; // what every phone and computer can play
// MKV / AVI: the PC makes an MP4 copy by itself (lair-server playable.js); v.play is that copy, v.playSize its size
const playSrc = (v) => (v.url && voiceOf(v) ? `/api/videos/play?${v.url.split('?')[1]}&voice=${encodeURIComponent(voiceOf(v))}` : v.play || v.url);
// Language (1 Jan 2027, the owner's ask): a film starts in the language its file starts with; one with more than one gets a
// menu beside the subtitles. The PC sends the same file with the chosen voices first (lair-server voices.js), so a switch is a
// moment. The choice is kept per device, for a whole show or for the one film (the last 300).
const VOICE_KEY = 'lair.video.voice';
const voiceAll = () => { try { return JSON.parse(store.get(VOICE_KEY) || '{}') || {}; } catch { return {}; } };
const voiceFor = (v) => { const s = showOf(v); return s && s !== SHELF_LINKS && !isList(s) ? s : v.path; };
const voiceOf = (v) => String(voiceAll()[voiceFor(v)] || '');
const voiceNow = () => { const l = playing?.voices || []; const w = playing?.voice || ''; return l.find((x) => x.id === w) || l.find((x) => x.lang === w.split('.')[0]) || l[0]; };
const liteOf = (v, q) => { const w = voiceOf(v); return w ? v.liteIn?.[`${w} ${q}`] : v.lite?.[q]; }; // each language has its own lighter copy
const liteSet = (v, q, size) => { const w = voiceOf(v); if (w) v.liteIn = { ...(v.liteIn || {}), [`${w} ${q}`]: size }; else v.lite = { ...(v.lite || {}), [q]: size }; };
function voicePaint() { const on = (playing?.voices || []).length > 1; $('video-voice').hidden = !on; pl?.voices?.(on); }
async function voiceLoad(v) {
  voicePaint(); if (!v.url || videosOffline || kept.get(v.path)?.done) return; // a downloaded one holds the language it was downloaded in
  let d; try { const r = await fetch(`${TUNNEL_URL}/api/videos/voices?${v.url.split('?')[1]}`); if (!r.ok) return; d = await r.json(); } catch { return; } // an older PC, or asleep
  if (playing?.path !== v.path) return;
  playing.voices = d.voices || []; voicePaint();
}
function voiceActs() {
  const v = playing && videos?.find((x) => x.path === playing.path); if (!v || !playing.voices?.length) return []; const now = voiceNow();
  const pick = (x) => () => {
    if (x === now) return;
    const all = voiceAll(); const k = voiceFor(v); delete all[k]; all[k] = x.id; const keys = Object.keys(all); if (keys.length > 300) keys.slice(0, keys.length - 300).forEach((o) => delete all[o]);
    store.set(VOICE_KEY, JSON.stringify(all)); switchSrc(v);
    if (qNow() !== 'orig' && playing.q === 'orig') liteAsk(v, qNow(), true);
    if (listenMod?.filming()) listenMod.filmStart(v.path, $('video-el'), false); // the phone with the sound follows
  };
  return playing.voices.map((x) => ({ label: x.label, icon: x === now ? 'check' : 'film', run: pick(x) }));
}
function voiceSheet() { const acts = voiceActs(); if (acts.length) actionSheet('Language', acts, popAt('.pl-vob', 'video-voice')); }
// the iPhone's player shows both side by side and stays open while choosing
const talkSheet = () => pl.talk(() => [...((playing?.voices || []).length > 1 ? [{ title: 'Language', acts: voiceActs() }] : []), { title: 'Subtitles', acts: subsActs() }]);
// Quality (19 Dec 2026): Auto, Original, 720p or 480p, kept per device. The PC makes the lighter copy the first
// time a film is asked for in that quality (lair-server lite.js, a few minutes) and /api/videos then lists it as v.lite.
// Auto: 720p on mobile data, the original otherwise. iPhone cannot tell a page which it is on, so Auto is the original there.
const Q_KEY = 'lair.video.q'; const Q_NAMES = { auto: 'Auto', orig: 'Original', 720: '720p', 480: '480p' };
const qWanted = () => { const q = String(store.get(Q_KEY) || 'auto'); return Q_NAMES[q] ? q : 'auto'; };
const onMobileData = () => { const c = navigator.connection; return !!c && (!!c.saveData || c.type === 'cellular'); };
const qNow = () => { const w = qWanted(); return w === 'auto' ? (onMobileData() ? '720' : 'orig') : w; };
const liteUrl = (v, q) => `/api/videos/lite?${v.url.split('?')[1]}&q=${q}${voiceOf(v) ? `&voice=${encodeURIComponent(voiceOf(v))}` : ''}`;
const srcFor = (v) => { const q = qNow(); return q !== 'orig' && v.url && liteOf(v, q) ? { src: liteUrl(v, q), q } : { src: playSrc(v), q: 'orig' }; };
let liteTimer = 0; const liteTold = new Set();
// ask the PC for the lighter copy of this video; while it is the one playing, look again until it is there, then switch
async function liteAsk(v, q, watch) {
  clearTimeout(watch ? liteTimer : 0);
  if (!v.url || videosOffline || q === 'orig') return;
  let d; try { const r = await fetch(`${TUNNEL_URL}${liteUrl(v, q)}&info=1&make=1`); if (!r.ok) return; d = await r.json(); } catch { if (watch) showToast(noNet() ? 'No internet connection, so the quality stays as it is.' : 'Your PC is not answering, so it cannot make that quality right now.', 'error'); return; } // an older PC, or asleep
  if (!watch) return;
  if (!playing || playing.path !== v.path || qNow() !== q) return;
  if (d.state === 'ready') { liteSet(v, q, d.size); if (playing.q !== q) { switchSrc(v); showToast(`Now playing in ${Q_NAMES[q]}.`, 'success'); } return; }
  if (d.state === 'same') { v.liteSame = { ...(v.liteSame || {}), [q]: 1 }; if (!liteTold.has(v.path)) { liteTold.add(v.path); if (qWanted() !== 'auto') showToast('This video is already about that light, so it plays as it is.'); } return; }
  if (d.state === 'making' || d.state === 'waiting') {
    if (!liteTold.has(v.path)) { liteTold.add(v.path); showToast(`Playing the original for now. Your PC is making the ${Q_NAMES[q]} copy and it switches by itself when ready.`); }
    liteTimer = setTimeout(() => liteAsk(v, q, true), 20000);
  }
}
// the same video from another file (a new quality), at the same moment
function switchSrc(v) {
  const el = $('video-el'); if (!playing || playing.path !== v.path || kept.get(v.path)?.done) return;
  const s = srcFor(v); if (s.q === playing.q && voiceOf(v) === playing.voice) return;
  const t = el.currentTime; const was = !el.paused; const rate = el.playbackRate;
  stillUp(v, t); playing.q = s.q; playing.voice = voiceOf(v); el.dataset.resume = ''; if (t > 1) el.addEventListener('loadedmetadata', () => { el.currentTime = t; }, { once: true }); // also in the last half minute, where a film opened anew would start over
  el.src = pcUrl(s.src); el.playbackRate = rate; if (was) el.play().catch(() => {});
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
    if (d.state === 'ready' && d.size > 0) { liteSet(v, q, d.size); return d.size; }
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
  const voice = v.url ? voiceOf(v) : prev?.voice || ''; const same = !!prev && prev.size === size && (prev.voice || '') === voice;
  if (prev && !same) await Promise.all(Array.from({ length: prev.chunks || 0 }, (_, n) => cache.delete(`/_video/${id}/${n}`).catch(() => {}))); // the pieces of another size are no use
  const chunks = Math.max(1, Math.ceil(size / VCHUNK));
  const ext = (v.name.split('.').pop() || '').toLowerCase();
  const m = { id, path: v.path, name: v.name, folder: v.folder || '', size, chunk: VCHUNK, chunks, type: v.play || q !== 'orig' ? 'video/mp4' : MIME[ext] || 'video/mp4', copy: !!v.play || q !== 'orig', q, ...(voice ? { voice } : {}), by: whoKey(), savedAt: Date.now(), done: false, thumb: v.thumb || '', ...(v.sv ? { sv: v.sv } : {}) };
  if (v.subs?.length) { // its subtitles come along (as text, they are tiny)
    m.subs = [];
    for (const s of v.subs.slice(0, 4)) { try { m.subs.push({ label: s.label, lang: s.lang, vtt: await subText(s) }); } catch {} }
  }
  // no subtitle file: the PC's automatic ones come along when it has them (and are asked for, if this device uses Auto)
  if (!m.subs?.length) { const a = await autoText(v, autoWanted()); if (a) m.subs = [a]; }
  const resumed = same; // a part download: some pieces are here already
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
            const part = { headers: { Range: `bytes=${from}-${to}` } };
            try { r = await (dr('get', src, part) || fetch(TUNNEL_URL + src, part)); }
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
  const t = fm ? fm.title : listTitle(v, v.title || videoTitle(v.name)); return { title: t, sub: show || (fm && fm.year ? String(fm.year) : '') || v.sv?.by || '', full: t };
}
// Stash (31 Dec 2026): what the PC keeps about a video saved from a link (lair-server saved.js). v.sv is the short part,
// { by, day, secs }: the channel and the length stand on its tile. The rest comes when About this video is opened.
const svLen = (v) => { const s = v.sv?.secs || 0; if (!s) return ''; const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const svDay = (v) => (v.sv?.day ? new Date(`${v.sv.day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const show1 = (v) => showOf(v) !== SHELF_LINKS; // not a loose video saved from a link
const isSaved = (v) => showOf(v) === SHELF_LINKS || isList(showOf(v));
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
// On an iPhone it opens as in Watchables: our player in Horizon, the iPhone's own in Classic.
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
    if (IPHONE && cinemaFits()) { const from = current; playVideo(v); if (playing) backTo = from === 'videos' ? '' : from; return; } // the player itself; closing it comes back here
    const k = kept.get(v.path);
    let src = '';
    if (k?.done && navigator.serviceWorker?.controller) src = `/_video/${k.id}/play`;
    else if (k?.done) src = await keptSrc(k);
    else if (v.url) src = pcUrl(playSrc(v));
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
  $('mc-kicker').textContent = mcState ? (on ? 'Now playing' : 'Paused') : last ? 'Resume' : 'Audibles';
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

// ================= The house (28 Dec 2026, a try-out: Settings > Labs) =================
// Horizon's Home as a small house, each room a page (js/house.js, css/house.css, loaded only when it is on). This part
// tells it what goes on: the PC, music, films, what is arriving, unread mail and who is in which room (GET /api/house on
// the PC, owner only, asked every 15 seconds while the house is on screen). One button changes between house and cards.
const HOUSE_JS = './house.js?v=2';
const HOUSE_KEY = 'lair.house'; // '0' = this device shows the cards
let house = null; let houseBox = null; let houseWait = null; let houseFail = false; let houseTimer = 0; let houseSaid = {};
const houseMay = () => labOn('house') && !FRAMED && !houseFail && document.documentElement.dataset.look === 'horizon' && document.documentElement.hasAttribute('data-glass');
const houseWanted = () => { try { return localStorage.getItem(HOUSE_KEY) !== '0'; } catch { return true; } };
function houseNow() { // everything the page itself knows
  const st = lastStatus?.status; const last = lastWatched(); const v = last && (videos || store.get(vlistKey())?.items || []).find((x) => x.path === last.path);
  const t = mcState || store.get(musicKey()); const u = lastUsage;
  return { pc: pcOnline, cpu: Number(st?.cpu) || 0, hist: pcHist.map((p) => p.cpu), fill: u ? Math.min(1, u.used / u.quota) : null, fillText: u ? `${fmtBytes(u.used)} of ${fmtBytes(u.quota)}` : '',
    music: t && resumeAllowed() ? { title: t.title, cover: t.cover || '', playing: !!mcState?.playing } : {}, film: last ? { title: last.title || videoTitle(last.path.split('/').pop()), pic: frameUrl(v, last.t) || (v && wideOf(v)) || '' } : {}, ...houseSaid };
}
const houseTell = () => { if (house && current === 'home') house.set(houseNow()); };
async function houseAsk() {
  clearTimeout(houseTimer); if (!house || current !== 'home' || document.hidden || isPerson() || !houseWanted()) return;
  if (pcOnline !== false) { try { const d = await api('/api/house'); houseSaid = { people: d.people || [], filmOn: !!d.film, arriving: !!d.arriving, mail: houseSaid.mail }; } catch { houseSaid = { people: [], filmOn: false, arriving: false, mail: houseSaid.mail }; } houseTell(); }
  clearTimeout(houseTimer); houseTimer = setTimeout(houseAsk, 15_000);
}
async function showHouse() {
  const home = $('view-home'); const can = houseMay(); const on = can && houseWanted();
  if (can && !houseBox) {
    if (!document.querySelector('link[data-house]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/house.css?v=2'; l.dataset.house = ''; document.head.append(l); await new Promise((r) => { l.onload = l.onerror = r; }); }
    if (!houseBox) {
      houseBox = document.createElement('div'); houseBox.className = 'hs-box'; const row = document.createElement('div'); row.className = 'hs-row'; const b = document.createElement('button'); b.type = 'button'; b.className = 'hs-to'; b.id = 'house-to'; row.append(b);
      $('home-bar').after(houseBox, row);
      b.addEventListener('click', () => { try { localStorage.setItem(HOUSE_KEY, houseWanted() ? '0' : '1'); } catch { /* private mode */ } showHouse(); window.scrollTo(0, 0); });
    }
  }
  home.classList.toggle('house-can', can); home.classList.toggle('house-on', on);
  if ($('house-to')) $('house-to').textContent = on ? 'Show the cards' : 'Show the house';
  if (!on) { house?.show(false); clearTimeout(houseTimer); return; }
  try {
    houseWait ||= import(HOUSE_JS); const m = await houseWait;
    if (!house && houseMay() && houseWanted()) house = m.mount(houseBox, { owner: !isPerson(), may, open: (v) => openView(v), failed: houseOff });
    if (!house) return houseOff();
  } catch { return houseOff(); }
  if (current !== 'home') return;
  house.set(houseNow()); house.show(houseWanted()); houseAsk(); if (!videos && pcOnline) warmVideos();
}
function houseOff() { houseFail = true; houseWait = null; house?.end(); house = null; $('view-home').classList.remove('house-on', 'house-can'); } // no 3D here, or it could not be read: the cards
window.addEventListener('lair-view', () => { house?.show(false); clearTimeout(houseTimer); });
window.addEventListener('lair-pc', () => houseTell()); window.addEventListener('lair-usage', () => houseTell()); window.addEventListener('lair-music', () => houseTell());
document.addEventListener('visibilitychange', () => { if (!document.hidden) houseAsk(); });
new MutationObserver(() => { if (booted) showHouse(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-look', 'data-glass'] });

// ================= Home: the order of its cards and apps, set in Edit Home (js/home-edit.js, Dec 2026) =================
const HOME_EDIT_JS = './home-edit.js?v=4';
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
const STANDBY_JS = './standby.js?v=2';
function openStandby() {
  import(STANDBY_JS).then((m) => m.open({ store, api, edge, PC: TUNNEL_URL, may, isPerson, sitePhotoUrl, widgets: () => widgetsMod }))
    .catch(() => showToast('Could not open StandBy. Check your connection.', 'error'));
}
// ================= The wall panel (js/wall.js, 27 Dec 2026): an iPad on a stand shows large tiles =================
let sideMod = null; let wallMod = null;
const wallKept = () => { try { return localStorage.getItem('lair.wall.on') === '1'; } catch { return false; } };
function openWall() {
  if (current !== 'home') openView('home'); // the PC's figures are looked at while Home is the page
  if (may('movies') && !videos) warmVideos();
  import('./wall.js?v=5').then((m) => { wallMod = m; m.open({ $, icon, play: PLAY_SVG, store, api, postJSON, PC: TUNNEL_URL, may, isPerson, who: whoKey(), haptic, showToast, actionSheet, openView, widgets: () => widgetsMod,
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
const NEWS_JS = './news.js?v=124';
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
const newsDeps = () => ({ name: () => who.name || '', store, may, isPerson, isGuest, who: whoKey, openSheet, closeSheet, openView, openStandby, landed, landedSeen, busy: newsBusy });
function checkNews() {
  if (document.body.classList.contains('standby-on') || current === 'reader' || document.visibilityState !== 'visible') return;
  import(NEWS_JS).then((m) => m.check(newsDeps())).catch(() => {});
}
// The place behind Horizon (js/places.js, 22 Dec 2026): grid, dunes, night sea or stars, on this device
const PLACES_JS = './places.js?v=3'; const hasPlaces = () => document.documentElement.hasAttribute('data-glass');
function openPlaces() { import(PLACES_JS).then((m) => { m.picker(openSheet('Choose the place', '<div id="pl-box"></div><p class="sheet-note">On this device only. It rests by itself on a phone, like the grid.</p>').querySelector('#pl-box')); }).catch(() => showToast('Could not open that. Check your connection.', 'error')); }
// The Windows XP colour (js/xp.js, 22 Dec 2026): blue, olive green or silver, Classic only
function openXp() { if (window.xpLook) openSheet('Window colours', `${window.xpLook.html()}<p class="sheet-note">On this device only; the homepage follows. At night everything stays black.</p>`); }
function openNews() { import(NEWS_JS).then((m) => m.list(newsDeps())).catch(() => showToast('Could not open that. Check your connection.', 'error')); }
$('clock-dxb').addEventListener('click', openStandby);
$('clock-dxb').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStandby(); } });

// ================= Widgets either side of Home on wide screens, and the weather (js/widgets.js) =================
const WIDGETS_JS = './widgets.js?v=12';
let widgetsMod = null;
function loadWidgets() {
  const go = () => import(WIDGETS_JS).then((m) => {
    widgetsMod = m;
    m.init({ $, store, api, edge, fmtBytes, ago, dayKey, TUNNEL_URL, openView, showToast, actionSheet, openSheet,
      isPerson, may, who: whoKey(), openRemote, current: () => current, status: () => lastStatus, usage: () => lastUsage, pcHist: () => pcHist, RING_NAMES,
      openPhoto: (items, i) => openLightbox(items[i], items, 'photos') });
  }).catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 400);
}

function initVideos() {
  const el = $('video-el');
  if (cinemaFits()) setTimeout(() => import(IPHONE ? PHONE_JS : PLAYER_JS).then((m) => { plMod ||= m; }, () => {}), 1200); // here before the first tap on a film
  el.addEventListener('loadedmetadata', () => { const t = Number(el.dataset.resume); el.dataset.resume = ''; if (t && t < el.duration - 30) el.currentTime = t; });
  el.addEventListener('loadstart', () => { stillNew = true; });
  for (const ev of ['loadeddata', 'canplay', 'seeked', 'playing', 'timeupdate']) el.addEventListener(ev, stillCheck);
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
  // button; iPhone has its own (in Horizon under the three dots, js/player-phone.js). Android also pops it out by itself when the owner leaves the app.
  const pipOk = !!document.pictureInPictureEnabled && !/iPhone|iPod/.test(navigator.userAgent);
  $('video-pip').hidden = !pipOk;
  $('video-pip').addEventListener('click', () => togglePip());
  $('video-q').addEventListener('click', qualitySheet);
  $('video-cc').addEventListener('click', subsSheet);
  $('video-voice').addEventListener('click', voiceSheet);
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
  $('videos-link').addEventListener('click', () => saveVideo());
  window.addEventListener('lair-view', dockPaint); // it stops asking while another page is open
  $('videos-tv').addEventListener('click', () => {
    if (!wholly('tv')) return openTv(); // connecting a TV has a switch of its own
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
const SKELETON = `<div class="vsk ld-late" aria-hidden="true"><p class="empty ld-late">Loading…</p><div class="vsk-hero"></div>${'<div class="vsk-row"><i></i><i></i><i></i><i></i><i></i><i></i></div>'.repeat(2)}</div>`;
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
      videos = mine.map(m => ({ name: m.name, path: m.path, size: m.size, folder: m.folder, modified: m.savedAt, subs: m.subs, thumb: m.thumb, sv: m.sv }));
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
  if (epFor !== videos) { epFor = videos; epMap = new Map(); for (const v of videos || []) { const s = showOf(v); if (!s) continue; const l = epMap.get(s); if (l) l.push(v); else epMap.set(s, [v]); } for (const l of epMap.values()) { const ex = l.some(v => epOf(v).s) ? (v) => (epOf(v).s ? 0 : 1) : () => 0; l.sort((a, b) => ex(a) - ex(b) || byName(a, b)); } } // a show starts with season 1, its extras come last
  return (epMap.get(show) || []).slice();
};
function nextEpisode(path) {
  const v = (videos || []).find(x => x.path === path); if (!v || !(showOf(v) || sagaOf(v))) return null;
  const eps = episodes(showOf(v) || sagaOf(v)); const i = eps.findIndex(x => x.path === path);
  return i >= 0 && i < eps.length - 1 && !(epOf(v).s && !epOf(eps[i + 1]).s) ? eps[i + 1] : null; // after the last episode no extra starts by itself
}
// Anime (1 Jan 2027) has a part of its own beside Shows and Films: what the PC found to be an animation from Japan
const isAnime = (v) => { const s = showOf(v); return !!(s ? vmeta.shows[s] : vmeta.films[v.path])?.anime; };
let videoShow = ''; // the show that is open, '' for the top list
let videosFrom = ''; // the page Watchables was opened from
let shelfIntro = true; // the tiles come in one after another when the owner arrives, not on every repaint
// a row's tiles come in when the row is first seen; its page marks need the row to be laid out
const shelfSeen = 'IntersectionObserver' in window ? new IntersectionObserver((list) => list.forEach((e) => { if (!e.isIntersecting) return; shelfSeen.unobserve(e.target); e.target.classList.add('in'); e.target._mark?.(); }), { rootMargin: '0px 0px -4% 0px' }) : null;
let videoCat = ''; // Watchables' buttons: '' (everything, in rows) | shows | films | links | mine | explore
// Explore and the watchlist (19 Dec 2026): js/explore.js, loaded the first time it is opened. What is out there
// (the PC asks the film list), and one watchlist everyone adds to so the owner knows what to get.
const EXPLORE_JS = './explore.js?v=9'; let exMod = null; let exN = 0; let exAsked = false; let exWanted = '';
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
// the quiet picture behind Explore's lists: the colours of something that is here
function exRoom() { const v = videos?.[0]; const m = v && (vmeta.shows[showOf(v)] || vmeta.films[v.path]); return v ? { ...stageBack(m, v), url: m?.back ? art(m.back, 400) : wideOf(v), small: '', kind: 'blur' } : null; }
async function openExplore(el) {
  try { exMod ||= await import(EXPLORE_JS); } catch { showToast('Explore could not load. Check the connection.', 'error'); return; }
  await trLoad(); if (videoCat !== 'explore') return;
  exMod.render(el, { api, post: postJSON, esc, toast: showToast, sheet: openSheet, closeSheet, have: exHave, owner: !isPerson(), free: labOn('freefilms'), count: exCount, swap: vSwap, reload: () => loadVideos(), trailer: trMod, lib: exLib,
    icon, haptic, hush: () => hushMe(), grab: may('save') ? (link) => grabSheet({ link }) : null, room: (w) => { if (LK.on) LK.RM.back('videos', w || exRoom()); },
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
    : [p ? fmtLeft(p.d - p.t) : '', fmtBytes(v.size), sub, v.subs?.length ? 'subtitles' : '', playsHere(v) || kept.get(v.path)?.copy ? '' : v.ipc === 'making' ? `getting ready for iPhone ${v.ipcPct || 0}%` : v.ipc === 'waiting' ? (v.ipcNight ? 'ready for iPhone after tonight' : 'getting ready for iPhone') : 'may not play on iPhone', k && !k.done ? 'part downloaded' : ''].filter(Boolean).join(' · ');
  const row = document.createElement('div'); row.className = `item${playing && playing.path === v.path ? ' now' : ''}`; row.dataset.path = v.path;
  row.innerHTML = `<button class="item-main" title="${esc(v.name)}"><span class="thumb k-video v-poster">${icon('film')}${v.thumb ? `<img src="${esc(picUrl(v.thumb))}" alt="" loading="lazy" decoding="async">` : ''}${p && p.d ? `<i class="v-prog" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></i>` : ''}</span><span class="item-text"><span class="item-name">${esc(title)}</span><span class="item-meta">${here ? `<span class="m-saved" title="Downloaded on this device">${icon('check')}</span>Downloaded · ` : ''}${esc(meta)}</span>${progress && p ? `<span class="v-bar"><span style="width:${Math.min(100, Math.round((p.t / p.d) * 100))}%"></span></span>` : ''}</span></button>
    <button class="item-more" aria-label="More for ${esc(title)}">${icon('more')}</button>`;
  row.querySelector('.item-main').addEventListener('click', () => playVideo(v));
  row.querySelector('.item-more').addEventListener('click', () => videoActions(v));
  return row;
}
function videoActions(v, anchor) {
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
  if (v.sv && !videosOffline) acts.push({ label: 'About this video', icon: 'doc', run: () => svAbout(v) });
  if (isSaved(v) && v.url && !videosOffline && may('save')) acts.push({ label: 'Also as a sound', icon: 'music', run: () => svSound(v) });
  if (v.url && !videosOffline) acts.push(...alongActs([{ ...v, name: v.path.split('/').pop(), kind: 'video', type: 'file' }]));
  if (v.url) acts.push({ label: 'Get the original file', icon: 'save', run: () => downloadItem(v) });
  if (!isPerson()) acts.push({ label: 'Who can watch it', icon: 'face', run: () => { const f = vmeta.films?.[v.path]; whoCan({ name: f?.title || title, paths: [v.path], what: 'watch', place: 'videos' }, anchor); } });
  if ((!isPerson() || v.own) && v.url) acts.push({ label: v.own ? 'Delete' : 'Delete from your PC', icon: 'x', danger: true, run: () => deleteItem(v, loadVideos) });
  actionSheet(title, acts, anchor);
}
// ---- Stash: About this video, and also as a sound (31 Dec 2026) ----
async function svAbout(v) {
  let d; try { d = await api(`/api/videos/about?p=${encodeURIComponent(v.path)}`); } catch (e) { return showToast(e.offline ? 'Your PC needs to be on for this.' : e.message, 'error'); }
  const day = d.day ? new Date(`${d.day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const link = /^https?:\/\//.test(d.url || '') ? d.url : ''; const pic = wideOf(v); const at = (s) => svLen({ sv: { secs: s } }) || '0:00';
  const words = esc(d.about || '').replace(/https?:\/\/[^\s<>"']+/g, (u) => { const end = (u.match(/(?:&amp;|&quot;|&#39;|[).,!?;:])+$/) || [''])[0]; const a = u.slice(0, u.length - end.length); return `<a href="${a}" target="_blank" rel="noopener noreferrer">${a}</a>${end}`; });
  const body = openSheet('About this video', `<div class="sva">${pic ? `<img class="sva-pic" src="${esc(pic)}" alt="" decoding="async">` : ''}<div class="sva-t"><strong>${esc(d.title || niceOf(v).full)}</strong>${d.by ? `<span>${esc(d.by)}</span>` : ''}<span class="soft">${esc([day, d.secs ? at(d.secs) : ''].filter(Boolean).join(' · '))}</span></div></div>
    <div class="sheet-group"><button class="sheet-btn" data-a="play">${icon('playf')}${positions()[v.path] ? 'Carry on watching' : 'Play'}</button>${isSaved(v) && may('save') ? `<button class="sheet-btn" data-a="sound">${icon('music')}Also as a sound</button>` : ''}${link ? `<a class="sheet-btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon('link')}Open it on ${esc(d.site || 'its page')}</a>` : ''}</div>
    ${d.chapters?.length ? `<h3 class="sva-h">Chapters</h3><div class="sheet-group sva-ch">${d.chapters.map((c, i) => `<button class="sheet-btn" data-ch="${i}"><b>${at(c.t)}</b><span>${esc(c.name)}</span></button>`).join('')}</div>` : ''}
    ${words ? `<h3 class="sva-h">What it says</h3><p class="sva-words">${words}</p>` : ''}`);
  body.querySelector('[data-a="play"]').addEventListener('click', () => { closeSheet(); playVideo(v); });
  body.querySelector('[data-a="sound"]')?.addEventListener('click', () => { closeSheet(); svSound(v); });
  body.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => { closeSheet(); playVideo(v); $('video-el').dataset.resume = d.chapters[Number(b.dataset.ch)].t || ''; }));
}
const svSound = (v) => { grabLoad().then((m) => m.sound(v)).catch(() => { grabReady = null; showToast('Could not open that. Check your connection.', 'error'); }); };
// ---- Watch together (14 Dec 2026
// ) ----
// ••• on a film or episode makes a link for that one video (the PC keeps the room a day, lair-server together.js).
// Whoever opens ibadhasan.com/watch#<id> plays it without a sign-in, in step with the owner (js/together.js on both sides).
const TG_JS = './together.js?v=2';
let tg = null; // { id, path, room, here }
const tgUrl = (id) => `${SITE}/watch#${id}`;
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
  $('videos-asleep').hidden = !videosOffline; queueMicrotask(dockPaint); // after the kind is settled below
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
    const has = { shows: videos.some(v => showOf(v) && showOf(v) !== SHELF_LINKS && !isList(showOf(v)) && !isAnime(v)), films: videos.some(v => !showOf(v) && !isAnime(v)), anime: videos.some(isAnime), links: (!videosOffline && may('save')) || videos.some(v => showOf(v) === SHELF_LINKS || isList(showOf(v))), mine: !videosOffline && canKeep, explore: !videosOffline && may('movies') && !isGuest() }; // a guest watches what is here; finding more is not for them
    if (videoCat && !has[videoCat]) videoCat = '';
    cats.innerHTML = [['', 'All'], ['shows', 'Shows'], ['films', 'Films'], ['anime', 'Anime'], ['links', 'Stash'], ['mine', 'Downloads'], ['explore', 'Explore']].filter(([k]) => !k || has[k]).map(([k, label]) => `<button class="pill-btn${k === videoCat ? ' on' : ''}${k === 'mine' ? ' dl-cat' : ''}" data-cat="${k}">${k === 'mine' ? icon('down') : ''}${label}${k === 'mine' && [...kept.values()].some(m => m.done) ? `<b class="dl-n">${[...kept.values()].filter(m => m.done).length}</b>` : ''}${k === 'explore' && exN ? `<b class="dl-n">${exN}</b>` : ''}</button>`).join('') + `<button class="pill-btn vs-lucky" data-cat="?">${icon('shuffle')}Surprise me</button>`;
    const on = cats.querySelector('.on'); if (on && cats.scrollWidth > cats.clientWidth) cats.scrollLeft = Math.max(0, on.offsetLeft - cats.offsetLeft - 24); // phones: the chosen kind in sight
  }
  }

  $('videos-back').classList.toggle('to-home', !videoShow);
  if (LK.on) { LK.RM.sub('videos', !!videoShow, videoShow ? (isAnime(episodes(videoShow)[0] || {}) ? 'Anime' : 'Watchables') : 'Watchables'); if (!videoShow && (videoQuery || ['links', 'mine', 'explore'].includes(videoCat)) && !(exOn && exMod?.onTube())) LK.RM.back('videos', exRoom()); }
  if (!exOn) document.body.classList.remove('tu-on');
  if (exOn) { list.classList.remove('fresh'); shelfIntro = false; openExplore(list); return; }
  exPeek();

  if (videoQuery) { // a search looks through everything, shows included
    const hits = videos.filter(v => `${videoTitle(v.name)} ${v.name} ${v.folder} ${v.sv?.by || ''}`.toLowerCase().includes(videoQuery));
    if (!hits.length) {
      list.innerHTML = `<p class="empty">Nothing called \u201c${esc(videoQuery)}\u201d here. Try fewer letters${videosOffline || isGuest() ? '.</p>' : `, or look for it elsewhere.</p><p class="ex-more">${may('save') ? '<button class="btn" id="v-tube">Look on YouTube</button> ' : ''}<button class="btn" id="v-elsewhere">Look in Explore</button></p>`}`;
      $('v-tube')?.addEventListener('click', () => saveVideo({ link: $('videos-search').value.trim() })); // words work in the box as well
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
    list.innerHTML = `<p class="empty">${isPerson() ? 'No videos yet.' : 'No videos yet. Save one above, tap + to add some, or put them in the Movies folder on your PC.'}</p>`;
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
// what a show is on the PC: its folder in Movies (a playlist's under Downloads), or the films of a series one by one
function showPaths(show, eps) {
  if (isSaga(show)) return eps.map((v) => v.path);
  return [...new Set(eps.map((v) => v.path.split('/').slice(0, v.path.startsWith('Movies/Downloads/') ? 3 : 2).join('/')))];
}
function showPage(show) {
  const eps = episodes(show); const pos = positions();
  const seasons = [...new Set(eps.map(v => epOf(v).s))].sort((x, y) => (x || 999) - (y || 999));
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
    <span class="vs-hero-meta">${esc([seasons.filter(Boolean).length > 1 ? `${seasons.filter(Boolean).length} seasons` : '', `${eps.length} ${saga ? 'films' : isList(show) ? (eps.length === 1 ? 'video' : 'videos') : eps.length === 1 ? 'episode' : 'episodes'}`, nSeen ? (nSeen === eps.length ? 'all watched' : `${nSeen} watched`) : '', p ? `${saga ? (fmOf(up)?.title || ui.name) : tag(ui)} · ${fmtLeft(p.d - p.t)}` : ''].filter(Boolean).join(' · '))}</span>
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
  el.querySelector('.vshow-more').addEventListener('click', (e) => {
    const at = e.currentTarget;
    const sName = seasons.length > 1 ? (season ? `season ${season}` : 'the extras') : saga ? 'every film' : 'every episode';
    const acts = [];
    if (inSeason.some(v => !seen[v.path]?.on)) acts.push({ label: `Mark ${sName} as watched`, icon: 'check', run: () => setWatched(inSeason, true) });
    if (inSeason.some(v => seen[v.path]?.on)) acts.push({ label: `Mark ${sName} as not watched`, icon: 'undo', run: () => setWatched(inSeason.filter(v => seen[v.path]?.on), false) });
    if (seasons.length > 1 && nSeen < eps.length) acts.push({ label: 'Mark the whole show as watched', icon: 'check', run: () => setWatched(eps, true) });
    if (!isPerson()) acts.push({ label: 'Who can watch it', icon: 'face', run: () => whoCan({ name, paths: showPaths(show, eps), what: 'watch', place: 'videos' }, at) });
    actionSheet(name, acts, at);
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
      playsHere(v) || k?.copy ? '' : v.ipc === 'making' ? `converting to MP4 ${v.ipcPct || 0}%` : v.ipc === 'waiting' ? (v.ipcNight ? 'converted to MP4 tonight' : 'waiting to be converted to MP4') : 'may not play on iPhone'].filter(Boolean).join(' · ');
    const row = document.createElement('div'); row.className = `ve${playing && playing.path === v.path ? ' now' : ''}${up === v ? ' up' : ''}${sn ? ' seen' : ''}`; row.dataset.path = v.path;
    if (LK.on) { const mins = (fmOf(v) || epInfo(show, e))?.min || (q?.d ? Math.round(q.d / 60) : 0); const note = [saving || (k && !k.done) || k?.done ? meta.split(' · ').find(x => /download/.test(x)) : '', meta.split(' · ').find(x => /convert|may not/.test(x))].filter(Boolean).join('. ');
      row.innerHTML = `<button class="ve-main" title="${esc(v.name)}"><span class="ve-no">${e.e || i + 1}</span><span class="ve-text"><span class="ve-name">${esc(q && up === v ? `Carry on, ${fmtLeft(q.d - q.t)}` : fmOf(v)?.title || epName(show, e))}</span>${q?.d ? `<i class="ve-line" style="--p:${Math.min(100, (q.t / q.d) * 100).toFixed(1)}%"></i>` : ''}${note ? `<span class="ve-meta">${esc(note)}</span>` : ''}</span>${up === v ? `<span class="ve-go">${icon('playf')}</span>` : `<span class="ve-st">${sn ? 'Seen' : q ? esc(fmtLeft(q.d - q.t)) : mins ? `${mins} min` : ''}</span>`}</button><button class="item-more" aria-label="More for ${esc(e.name)}">${icon('more')}</button>`;
      if (TOUCHY) holdFor(row, () => videoActions(v)); else row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); videoActions(v); });
    } else row.innerHTML = `<button class="ve-main" title="${esc(v.name)}"><span class="ve-art">${icon('film')}${v.thumb ? `<img src="${esc(wideOf(v))}" alt="" loading="lazy" decoding="async">` : ''}<span class="ve-play">${icon('playf')}</span>${sn ? `<span class="ve-seen" title="Watched">${icon('check')}</span>` : ''}${q && q.d ? `<span class="bar vc-bar"><span class="bar-fill" style="width:${Math.min(100, (q.t / q.d) * 100).toFixed(1)}%"></span></span>` : ''}</span>
      <span class="ve-text"><span class="ve-name">${e.e || i + 1}. ${esc(fmOf(v)?.title || epName(show, e))}</span><span class="ve-meta">${esc([fmOf(v)?.year || '', (fmOf(v) || epInfo(show, e))?.min ? `${(fmOf(v) || epInfo(show, e)).min} min` : '', meta].filter(Boolean).join(' · '))}</span>${(fmOf(v) || epInfo(show, e))?.summary ? `<span class="ve-about">${esc((fmOf(v) || epInfo(show, e)).summary)}</span>` : ''}</span></button>${dlButton(v)}<button class="item-more" aria-label="More for ${esc(e.name)}">${icon('more')}</button>`;
    if (!LK.on) dlWire(row, v);
    row.querySelector('.ve-main').addEventListener('click', () => playVideo(v));
    row.querySelector('.item-more').addEventListener('click', () => videoActions(v));
    box.appendChild(row);
  });
  if (LK.on) showRoom(el, show, { up, ui, p, name, sm, inSeason, seen, eps, saga, fm: fmOf(up), seasons });
  return el;
}
// Horizon: the show's picture is the room, its name stands at the bottom left and its episodes on one sheet of glass
const sheetAt = {};
function showRoom(el, show, o) {
  const q = (s) => el.querySelector(s); const sheet = document.createElement('div'); sheet.className = 'vs-sheet rm-g'; const list = q('.ve-list'); list.before(sheet); const tabs = q('.vshow-seasons'); if (tabs) sheet.append(tabs); sheet.append(list);
  const n = o.eps.length; const subs = o.eps.filter(v => v.subs?.length).length; q('.vs-hero-meta').textContent = `${o.seasons.length > 1 ? `${o.seasons.filter(Boolean).length} seasons, ` : ''}${n} ${o.saga ? 'films' : n === 1 ? 'episode' : 'episodes'}${subs === n ? ', with subtitles' : ''}`;
  q('.vs-play').innerHTML = `${icon('playf')}<span>${esc(o.ui.e ? `${o.ui.s > 1 ? `Season ${o.ui.s}, e` : 'E'}pisode ${o.ui.e}` : o.p ? 'Carry on' : 'Play')}</span>`; q('.vs-play').classList.add('rm-cta'); const t = q('.vs-hero-title'); t.classList.add('rm-big'); t.classList.toggle('long', o.name.length > 17); t.classList.toggle('longer', o.name.length > 34);
  for (const b of el.querySelectorAll('.vdl-btn, .vs-more')) b.classList.add('rm-ghost');
  const what = trWhat({ show, v: o.up }); if (what) trLoad().then((m) => m?.on() && m.find(what)).then((x) => { if (!x || !el.isConnected) return; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn rm-ghost vst-tr'; b.textContent = 'Trailer'; b.addEventListener('click', () => trMod.show({ title: o.name, pic: o.sm?.back ? art(o.sm.back, 400) : '', facts: '', about: o.sm?.summary || '', run: () => playVideo(o.up), buttons: [{ label: 'Play', run: () => playVideo(o.up) }], none: () => {} }, x.yt)); q('.vs-play').after(b); }).catch(() => {});
  const past = o.inSeason.indexOf(o.up); if (past > 1 && o.inSeason.slice(0, past).every(v => o.seen[v.path]?.on)) { const b = document.createElement('button'); b.type = 'button'; b.className = 've-past'; b.textContent = `${past} seen before this`; list.classList.add('past'); [...list.children].slice(0, past).forEach(r => r.classList.add('ve-old')); b.addEventListener('click', () => { list.classList.remove('past'); b.remove(); }); list.prepend(b); }
  const key = `${show}|${videoSeason[show] ?? ''}`; requestAnimationFrame(() => { const r = list.querySelector('.ve.up'); list.scrollTop = key in sheetAt ? sheetAt[key] : r ? r.offsetTop - list.clientHeight / 2 + 40 : 0; list.addEventListener('scroll', () => { sheetAt[key] = list.scrollTop; }, { passive: true }); });
  LK.RM.back('videos', stageBack(o.sm || o.fm, o.up));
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
function shelfCard(v, { progress = true, note = '', still = false, own = false } = {}) {
  const p = progress ? positions()[v.path] : null; const nice = niceOf(v); const title = nice.title;
  const here = !!kept.get(v.path)?.done; const sn = !p && isSeen(v.path);
  const saving = vdl.active?.path === v.path || vdl.queue.some(q => q.path === v.path);
  const meta = saving ? (vdl.active?.path === v.path ? `Downloading… ${dlPct()}%` : 'Waiting to download') : v.sv && !show1(v) ? [p ? fmtLeft(p.d - p.t) : note || svLen(v), own ? svDay(v) : v.sv.by].filter(Boolean).join(' · ') : [nice.sub !== title && !(LK.on && still && /^\d{4}$/.test(nice.sub)) ? nice.sub : '', p ? fmtLeft(p.d - p.t) : note].filter(Boolean).join(' · '); // saved from a link: the length first, so a long channel name never pushes it off the tile
  const el = document.createElement('div'); el.className = `vc${playing && playing.path === v.path ? ' now' : ''}${sn ? ' seen' : ''}`; el.dataset.path = v.path; el.setAttribute('role', 'listitem');
  el.innerHTML = `<button class="vc-main" title="${esc(v.name)}"><span class="vc-art">${icon('film')}${vmeta.films[v.path]?.back ? `<img src="${esc(art(vmeta.films[v.path].back, 400))}" alt="" loading="lazy" decoding="async">` : v.thumb ? `<img src="${esc(wideOf(v))}" alt="" loading="lazy" decoding="async">` : ''}${here ? `<span class="vc-here" title="Downloaded on this device">${icon('check')}<b>Downloaded</b></span>` : saving ? `<span class="vc-here vc-going">${icon('down')}<b>Downloading</b></span>` : ''}${sn ? `<span class="vc-seen" title="Watched">${icon('check')}<b>Watched</b></span>` : ''}</span>${p && p.d ? `<span class="bar vc-bar"><span class="bar-fill" style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></span></span>` : ''}
    <span class="vc-title">${esc(title)}</span><span class="vc-meta">${esc(meta)}</span></button><button class="vc-more" aria-label="More for ${esc(title)}">${icon('more')}</button>`;
  const at = still && p && !(LK.on && vmeta.films[v.path]?.back) ? frameUrl(v, p.t) : ''; const pic = at && el.querySelector('.vc-art > img');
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
const TRAILER_JS = './trailer.js?v=2'; let trMod = null; let trReady = null;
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
  // An upright poster is covered whole, name and all (half of it used to stick out above); a wide tile grows from its own picture
  const up = card.classList.contains('vc-poster'); const r = ((!up && card.querySelector('.vc-art')) || card).getBoundingClientRect(); const W = Math.round(Math.max(320, Math.min(440, r.width * 1.5)));
  const left = Math.max(12, Math.min(window.innerWidth - W - 12, r.left + r.width / 2 - W / 2));
  el.style.width = `${W}px`; el.style.left = `${Math.round(left)}px`; el.style.top = '0px';
  if (up) el.style.minHeight = `${Math.round(r.height + 20)}px`;
  document.body.appendChild(el);
  const H = el.offsetHeight; const top = Math.max(12, Math.min(window.innerHeight - H - Math.max(12, Math.min(92, window.innerHeight - r.bottom - 10)), up ? r.top - 10 - Math.max(0, H - r.height - 20) / 2 : r.top + r.height / 2 - W * 9 / 32));
  el.style.transformOrigin = `${Math.round(r.left + r.width / 2 - left)}px ${Math.round(r.top + r.height / 2 - top)}px`; // it grows out of the tile itself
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
// ---------- Watchables in Horizon: the chosen film fills the room (2 Jan 2027) ----------
// A strip of posters along the bottom; a tap on one shows it, a second tap plays it (or opens the show). What was chosen
// and where the strip stood are kept per kind, so a repaint changes nothing.
const stageOn = {}; const stageX = {};
const stageBack = (info, v) => ({ url: (info?.back && art(info.back, 1920)) || (v?.preview ? picUrl(v.preview) : v ? wideOf(v) : ''), small: info?.back ? art(info.back, 400) : '', kind: 'film', at: '50% 24%' });
function stage(items, key) {
  const pos = positions(); const seen = seenAll();
  const idOf = (x) => (x.show ? 's:' + x.show : x.path);
  const read = (x) => { // what the page says about one of them
    const show = x.show || ''; const eps = show ? episodes(show) : null;
    const v = show ? eps.filter(e => pos[e.path]).sort((a, b) => (pos[b.path].at || 0) - (pos[a.path].at || 0))[0] || eps.find(e => !seen[e.path]?.on) || eps[0] : x;
    const own = show || (showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : ''); const info = (own && vmeta.shows[own]) || vmeta.films[v.path] || null; const p = pos[v.path]; const nice = niceOf(v); const e = own && !isSaga(own) ? epOf(v) : null;
    const long = vmeta.films[v.path]?.min ? fmtLeft(vmeta.films[v.path].min * 60).replace(/ left$/, '') : '';
    const title = show ? (isSaga(show) ? plainShow(show) : info?.title || plainShow(show)) : nice.title;
    const meta = [show && info?.year && info.endYear && info.endYear !== info.year ? `${info.year} to ${info.endYear}` : info?.year || '', show ? `${eps.length} ${isSaga(show) ? 'films' : eps.length === 1 ? 'episode' : 'episodes'}` : e?.e ? `${e.s > 1 ? `Season ${e.s}, e` : 'E'}pisode ${e.e}` : p ? '' : long || svLen(v), p ? fmtLeft(p.d - p.t) : ''].filter(Boolean).join('. ');
    return { show, v, own, info, p, title, meta, play: show && e?.e ? `${e.s > 1 ? `S${e.s} e` : 'E'}pisode ${e.e}` : p ? 'Carry on' : 'Play' };
  };
  const el = document.createElement('section'); el.className = 'vst'; if (!items.some(x => idOf(x) === stageOn[key])) stageOn[key] = idOf(items[0]);
  el.innerHTML = `<div class="vst-words"><div><h2 class="rm-big"></h2><p></p></div><div class="vst-btns"><button class="rm-cta vst-play" type="button">${icon('playf')}<span></span></button><button class="rm-ghost vst-eps" type="button">Episodes</button><button class="rm-ghost vst-tr" type="button">Trailer</button></div></div><div class="vst-strip" role="list">${items.map((x) => { const r = read(x); const up = r.info?.poster ? art(r.info.poster, 400) : ''; const wide = up ? '' : r.info?.back ? art(r.info.back, 400) : wideOf(r.v); const id = idOf(x);
    return `<button type="button" role="listitem" class="vst-p${id === stageOn[key] ? ' on' : ''}${up ? '' : ' bare'}" data-id="${esc(id)}" ${x.show ? `data-show="${esc(x.show)}"` : `data-path="${esc(x.path)}"`} aria-label="${esc(r.title)}" title="${esc(r.title)}">${up || wide ? `<img src="${esc(up || wide)}" alt="" loading="lazy" decoding="async">` : ''}${up ? '' : `<b>${esc(r.title)}</b>`}${r.p?.d ? `<i style="--p:${Math.min(100, (r.p.t / r.p.d) * 100).toFixed(1)}%"></i>` : ''}</button>`; }).join('')}</div>`;
  const strip = el.querySelector('.vst-strip'); const words = el.querySelector('.vst-words'); let r = null; let ask = 0;
  const say = (x) => {
    r = read(x); const h = words.querySelector('h2'); h.textContent = r.title; h.classList.toggle('long', r.title.length > 17); h.classList.toggle('longer', r.title.length > 34); words.querySelector('p').textContent = r.meta; words.querySelector('.vst-play span').textContent = r.play; words.querySelector('.vst-play').setAttribute('aria-label', `${r.play}: ${r.title}`); words.querySelector('.vst-eps').hidden = !r.own; words.querySelector('.vst-eps').textContent = isSaga(r.own) ? 'The films' : 'Episodes';
    LK.RM.back('videos', stageBack(r.info, r.v)); const tr = words.querySelector('.vst-tr'); tr.hidden = true; tr._yt = ''; const n = ++ask; const what = trWhat({ show: r.show, v: r.v });
    if (what) trLoad().then((m) => m?.on() && m.find(what)).then((t) => { if (t && n === ask) { tr._yt = t.yt; tr.hidden = false; } }).catch(() => {});
  };
  const pick = (b) => { const x = items.find(i => idOf(i) === b.dataset.id); if (!x) return; if (b.classList.contains('on')) { if (x.show) openShow(x.show); else playVideo(x); return; } strip.querySelector('.on')?.classList.remove('on'); b.classList.add('on'); stageOn[key] = b.dataset.id; words.classList.remove('say'); void words.offsetWidth; words.classList.add('say'); say(x); haptic?.('select'); setTimeout(() => { const at = b.offsetLeft - parseFloat(getComputedStyle(strip).paddingLeft); if (at < strip.scrollLeft || b.offsetLeft + b.offsetWidth > strip.scrollLeft + strip.clientWidth - 40) strip.scrollTo({ left: at, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, 30); };
  strip.addEventListener('click', (e) => { const b = e.target.closest('.vst-p'); if (b) pick(b); });
  strip.addEventListener('keydown', (e) => { const b = e.target.closest('.vst-p'); const to = b && { ArrowRight: b.nextElementSibling, ArrowLeft: b.previousElementSibling }[e.key]; if (to) { e.preventDefault(); to.focus({ preventScroll: true }); pick(to); } });
  strip.addEventListener('scroll', () => { stageX[key] = strip.scrollLeft; }, { passive: true }); requestAnimationFrame(() => { if (stageX[key]) strip.scrollLeft = stageX[key]; });
  const more = () => { if (!r.show) videoActions(r.v); }; if (TOUCHY) holdFor(words, more); el.addEventListener('contextmenu', (e) => { const b = e.target.closest('.vst-p'); if (TOUCHY) return; if (b) { if (!b.classList.contains('on')) pick(b); } else if (!e.target.closest('.vst-words')) return; e.preventDefault(); more(); });
  words.querySelector('.vst-play').addEventListener('click', () => playVideo(r.v)); words.querySelector('.vst-eps').addEventListener('click', () => openShow(r.own));
  words.querySelector('.vst-tr').addEventListener('click', (e) => { const yt = e.currentTarget._yt; if (yt) trMod.show({ title: r.title, pic: r.info?.back ? art(r.info.back, 400) : '', facts: r.meta, about: r.info?.summary || '', run: () => playVideo(r.v), buttons: [{ label: r.play, run: () => playVideo(r.v) }], none: () => {} }, yt); });
  say(items.find(x => idOf(x) === stageOn[key])); return el;
}
function shelfHero(v, kicker) {
  const p = positions()[v.path]; const nice = niceOf(v); const title = nice.title;
  const show = showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : '';
  const el = document.createElement('div'); el.className = `vs-hero${LK.on ? ' lk-one' : ''}`;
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
  if (LK.on) { // one line under the name, and one button; the rest is in the menu (press and hold, or right-click)
    const e = show && !isSaga(show) ? epOf(v) : null; const len = fm?.min ? fmtLeft(fm.min * 60).replace(/ left$/, '') : '';
    el.querySelector('.vs-hero-meta').textContent = [e?.e ? `${e.s ? `Season ${e.s}, e` : 'E'}pisode ${e.e}` : nice.sub && nice.sub !== title && nice.sub !== String(fm?.year || '') ? nice.sub : '', p ? fmtLeft(p.d - p.t) : kicker === 'Up next' ? 'Up next' : len].filter(Boolean).join(' · ');
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); if (!TOUCHY) videoActions(v); }); if (TOUCHY) holdFor(el.querySelector('.vs-hero-body'), () => videoActions(v));
  }
  const at = !LK.on && p && p.d ? frameUrl(v, p.t) : ''; const big = at && el.querySelector('.vs-hero-img'); // where it was stopped, over the film's own picture once it is there
  if (big) { const img = new Image(); img.onload = () => { if (big.isConnected) big.src = at; }; img.src = at; }
  el.querySelector('.vs-play').addEventListener('click', () => playVideo(v));
  el.querySelector('.vs-eps')?.addEventListener('click', () => openShow(show));
  dlWire(el, v);
  el.querySelector('.vs-more').addEventListener('click', (e) => videoActions(v, e.currentTarget));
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
// Stash by who made them (31 Dec 2026): a channel with two videos or more has a part of its own, the one with the newest
// video first; then the playlists, then the rest. Until a channel has two, Stash is one plain wall as before (false).
function svGroups(links, card, frag, list) {
  const by = new Map(); const lists = []; const rest = [];
  for (const x of links) { if (x.show) { lists.push(x); continue; } const k = (x.sv?.by || '').toLowerCase(); if (!k) { rest.push(x); continue; } const l = by.get(k); if (l) l.push(x); else by.set(k, [x]); }
  const parts = [...by.values()].filter((l) => l.length > 1).map((l) => [l[0].sv.by, l, true]); if (!parts.length) return false;
  for (const l of by.values()) if (l.length === 1) rest.push(l[0]);
  rest.sort((a, b) => (b.modified || 0) - (a.modified || 0));
  if (lists.length) parts.push(['Playlists', lists]); if (rest.length) parts.push(['Everything else', rest]);
  const box = document.createElement('div'); box.className = 'sv-by'; frag.appendChild(box);
  const all = parts.flatMap(([name, l, own], p) => l.map((x) => ({ x, p, name, own, n: l.length }))); const grids = []; let at = 0;
  const put = (n, late) => all.slice(at, at += n).forEach(({ x, p, name, own, n: many }, i) => {
    if (!grids[p]) { const s = document.createElement('section'); s.className = 'sv-ch'; s.innerHTML = `<h2 class="section-title tight">${esc(name)} <small>${many}</small></h2><div class="vs-grid" role="list" aria-label="${esc(name)}"></div>`; box.appendChild(s); grids[p] = s.lastChild; }
    const c = own ? shelfCard(x, { own }) : card(x); if (late) c.classList.add('late'); else c.style.setProperty('--i', Math.min(i, 14)); grids[p].appendChild(c);
  });
  put(36, false); // the first screens at once, the rest in small helpings, like the walls below
  const more = () => { if (!box.isConnected || at >= all.length) return; const own = !pass; if (own) pass = {}; try { put(48, true); } finally { if (own) pass = null; } list._more = setTimeout(more, 60); };
  if (all.length > 36) list._more = setTimeout(more, 120);
  return true;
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
  const everyShow = [...shows.values()].filter(g => !isList(g.show)).sort((a, b) => b.modified - a.modified); const everyFilm = newest.filter(v => !showOf(v));
  const drawn = (g) => !!vmeta.shows[g.show]?.anime;
  const showList = everyShow.filter(g => !drawn(g)); const films = everyFilm.filter(v => !isAnime(v));
  const animeShows = everyShow.filter(drawn); const animeFilms = everyFilm.filter(isAnime);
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
  if (LK.on && !list.parentNode.querySelector('.player-card:not([hidden])')) { // Horizon: the stage on top, the walls and rows under it
    const mix = [...animeShows, ...sagaTiles(animeFilms)].sort((a, b) => (b.modified || 0) - (a.modified || 0));
    const taken = new Set(going.map(v => showOf(v) || v.path)); const fresh = [...everyShow, ...sagaTiles(everyFilm)].sort((a, b) => (b.modified || 0) - (a.modified || 0)).filter(x => !taken.has(x.show || x.path));
    const show = videoCat === 'films' ? sagaTiles(films) : videoCat === 'shows' ? showList : videoCat === 'anime' ? mix : videoCat ? [] : [...going.filter(v => showOf(v) !== SHELF_LINKS), ...fresh].slice(0, 24);
    if (show.length) frag.appendChild(stage(show.slice(0, 40), videoCat || 'all'));
  }
  if (videoCat) { // one kind only, as a wall of cards
    if (videoCat === 'links' && svGroups(links, linkCard, frag, list)) return;
    if (videoCat === 'anime') { // its series first, then its films; a film series is one tile here as well
      const box = document.createElement('div'); box.className = 'sv-by'; frag.appendChild(box); let i = 0; const upright = animeShows.some(g => vmeta.shows[g.show]?.poster);
      const part = (name, l, make, posters) => { if (!l.length) return; const s = document.createElement('section'); s.className = 'sv-ch'; s.innerHTML = `<h2 class="section-title tight">${name} <small>${l.length}</small></h2><div class="vs-grid${posters ? ' vs-posters' : ''}" role="list" aria-label="${name}"></div>`; l.forEach((x) => { const c = make(x); c.style.setProperty('--i', Math.min(i++, 14)); s.lastChild.appendChild(c); }); box.appendChild(s); };
      part('Series', animeShows, (g) => showCard(g, { poster: upright }), upright); part('Films', sagaTiles(animeFilms), linkCard, false); return;
    }
    const wall = videoCat === 'shows' && showList.some(g => vmeta.shows[g.show]?.poster);
    const src = videoCat === 'shows' ? showList : videoCat === 'films' ? sagaTiles(films) : videoCat === 'links' ? links : [];
    const make = (x) => (videoCat === 'shows' ? showCard(x, { poster: wall }) : linkCard(x));
    const grid = document.createElement('div'); grid.className = `vs-grid${wall ? ' vs-posters' : ''}`; grid.setAttribute('role', 'list');
    // the first screens at once; the rest in small helpings, so a tap answers at once however long the wall is
    const FIRST = 36; src.slice(0, FIRST).forEach((x, i) => { const c = make(x); c.style.setProperty('--i', Math.min(i, 14)); grid.appendChild(c); });
    let at = FIRST; const more = () => { if (!grid.isConnected || at >= src.length) return; const own = !pass; if (own) pass = {}; try { src.slice(at, at + 48).forEach((x) => { const c = make(x); c.classList.add('late'); grid.appendChild(c); }); } finally { if (own) pass = null; } at += 48; list._more = setTimeout(more, 60); };
    if (src.length > FIRST) list._more = setTimeout(more, 120);
    if (videoCat === 'links' && !src.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'Nothing saved yet. Find a video above, or paste its link.'; frag.appendChild(p); return; }
    frag.appendChild(grid); return;
  }
  const hero = going[0] || newest[0];
  const staged = !!frag.querySelector('.vst');
  if (hero && !staged) frag.appendChild(shelfHero(hero, !going[0] ? 'Newest' : upAt.has(hero.path) ? 'Up next' : 'Continue watching'));
  const goOn = LK.on && going.length > 1 ? going.slice(1) : going; // Horizon: the first of them is the big picture itself
  if (going.length && !staged) frag.appendChild(shelfRow('Continue watching', goOn.map(v => shelfCard(v, { still: true, note: upAt.has(v.path) ? 'Up next' : '' }))));
  // Not the same films twice on one screen (19 Dec 2026): Films leaves out what Recently added just showed, when at
  // least four are left; with a small library Recently added steps aside instead, since Shows and Films already hold it all.
  const inRecent = new Set(recent.map(c => c.dataset.path).filter(Boolean));
  const restFilms = films.filter(v => !inRecent.has(v.path)); const split = restFilms.length >= 4;
  const showRecent = recent.length > 1 && !videosOffline && (split || !films.length);
  if (showRecent) frag.appendChild(shelfRow('Recently added', recent));
  const allCard = (cat, label, poster) => { const el = document.createElement('div'); el.className = `vc vc-all${poster ? ' vc-poster' : ''}`; el.setAttribute('role', 'listitem'); el.innerHTML = `<button class="vc-main"><span class="vc-art"><b>${esc(label)}</b></span><span class="vc-title">See all</span><span class="vc-meta">&nbsp;</span></button>`; el.querySelector('button').addEventListener('click', () => { videoCat = cat; shelfIntro = true; vSwap(() => { renderVideos(); window.scrollTo({ top: 0 }); }); }); return el; };
  // Stash stands near the top, and starts with a tile that saves another (1 Jan 2027; it used to be the very last row)
  const canSave = !videosOffline && may('save');
  if (links.length || canSave) {
    const cards = links.slice(0, 24).map(linkCard); if (links.length > 24) cards.push(allCard('links', `All ${links.length} in Stash`)); if (canSave) cards.unshift(saveCard()); frag.appendChild(shelfRow('Stash', cards)); }
  // a long row stops at 24 with a card that opens the whole wall (a row of 150 was slow to build and to scroll)
  const ROW = 24;
  if (showList.length) { const posters = showList.length >= 6 && showList.some(g => vmeta.shows[g.show]?.poster); // a few shows sit tighter as wide tiles (19 Dec 2026)
    const cards = showList.slice(0, ROW).map(g => showCard(g, { poster: posters })); if (showList.length > ROW) cards.push(allCard('shows', `All ${showList.length} shows`, posters)); const row = shelfRow('Shows', cards); if (posters) row.classList.add('vs-posters'); frag.appendChild(row); }
  if (films.length) { const rowFilms = showRecent && split ? restFilms : films; const cards = sagaTiles(rowFilms).slice(0, ROW).map(linkCard); if (films.length > ROW) cards.push(allCard('films', `All ${films.length} films`)); frag.appendChild(shelfRow('Films', cards)); }
  const anime = [...animeShows, ...sagaTiles(animeFilms)].sort((a, b) => (b.modified || 0) - (a.modified || 0));
  if (anime.length) { const cards = anime.slice(0, ROW).map(linkCard); if (anime.length > ROW) cards.push(allCard('anime', 'All anime')); frag.appendChild(shelfRow('Anime', cards)); }
  // Rows by rating and genre (19 Dec 2026), from what the PC looked up: shows and films together
  const known = [...everyShow.map(g => ({ g, m: vmeta.shows[g.show] })), ...everyFilm.map(v => ({ v, m: vmeta.films[v.path] }))].filter(x => x.m).filter(function (x) { const k = String(x.m.title || '').toLowerCase() + '|' + (x.m.year || ''); if (x.m.title && this.has(k)) return false; this.add(k); return true; }, new Set()); // a film kept twice shows once here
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
}
function saveCard() {
  const el = document.createElement('div'); el.className = 'vc vc-all vc-save'; el.setAttribute('role', 'listitem');
  el.innerHTML = `<button class="vc-main"><span class="vc-art">${icon('plus')}</span><span class="vc-title">Download</span><span class="vc-meta">Search or paste a link</span></button>`;
  el.querySelector('button').addEventListener('click', () => saveVideo()); return el;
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
function subsActs() {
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
    const s = shiftOf(playing.path); const again = (d) => () => { shiftBy(d); if (!pl?.phone) setTimeout(subsSheet, performance.now() - popClosed < 100 ? 0 : 260); };
    acts.push({ label: `Subtitles come too late · show them earlier`, icon: 'back', run: again(-0.5) });
    acts.push({ label: `Subtitles come too early · show them later`, icon: 'next', run: again(0.5) });
    if (s) acts.push({ label: `Timing: ${shiftWords(s)} · put it back`, icon: 'refresh', run: again(-s) });
  }
  return acts;
}
function subsSheet() {
  const acts = subsActs(); const on = [...$('video-el').querySelectorAll('track')].some((t) => t.track.mode === 'showing');
  actionSheet(on && playing && shiftOf(playing.path) ? `Subtitles · ${shiftWords(shiftOf(playing.path))}` : 'Subtitles', acts, popAt('.pl-ccb', 'video-cc'));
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
      const show = i === 0 && want; if (show) t.default = true;
      el.appendChild(t); t.track.mode = show ? 'showing' : 'hidden'; // said outright: Chrome turns on every track that is added after one that shows (1 Jan 2027)
    } catch { /* a subtitle file that cannot be read is just left out */ }
  }
}
// Called straight from a tap, so the phone lets it start playing
// The cinema player: Horizon only. js/player.js everywhere but on an iPhone, which has one of its own, made for its shape
// (js/player-phone.js, 1 Jan 2027). In Classic an iPhone opens its own full-screen player, as before.
const PLAYER_JS = './player.js?v=15'; const PHONE_JS = './player-phone.js?v=3'; const IPHONE = /iPhone|iPod/.test(navigator.userAgent);
let plMod = null; let backTo = ''; // the page the film was started from, when it was not Watchables
const cinemaFits = () => document.documentElement.hasAttribute('data-glass');
async function cinemaOpen(v) {
  if (!cinemaFits()) return;
  document.body.classList.add('theatre'); // at once, so the page does not jump under the film
  if (IPHONE) $('video-el').controls = false; // its own buttons would flash up first
  try { plMod ||= await import(IPHONE ? PHONE_JS : PLAYER_JS); } catch { document.body.classList.remove('theatre'); $('video-el').controls = true; return; }
  if (!playing || playing.path !== v.path) { if (!playing) document.body.classList.remove('theatre'); return; }
  const mine = await plMod.attach({ card: $('video-card'), video: $('video-el'), onClose: closeVideo, onNext: (n) => playVideo(n.v), onLounge: sitInLounge, onQuality: qualitySheet, onSubs: subsSheet, onVoice: voiceSheet, onTalk: talkSheet, onEpisode: playVideo, onEar: earSheet, haptic, esc,
    onSpeed: (rates, now, set) => popMenu($('video-card').querySelector(IPHONE ? '.ip' : '.pl-speed:not(.pl-q)'), 'Speed', rates.map((r) => ({ label: r === 1 ? 'Normal' : `${r}×`, icon: r === now ? 'check' : 'film', run: () => set(r) }))) });
  if (!playing || playing.path !== v.path) { if (!playing) document.body.classList.remove('theatre'); return; } // closed, or another one, meanwhile
  pl = mine;
  const nice = niceOf(v); const n = nextEpisode(v.path);
  pl.open({ title: nice.title, sub: nice.sub !== nice.title ? nice.sub : '', next: n ? { v: n, label: `${niceOf(n).title} · ${niceOf(n).sub}` } : null, more: pl.phone ? underFilm(v) : null });
  { const im = stillBox?.querySelector('img'); if (im) pl.ratio?.(im.naturalWidth / im.naturalHeight); }
  pl.canEar?.(!!v.url); loungeBtn(); loadStrip(v); qPaint(); voicePaint(); paintEar();
}
// What stands under the film on an iPhone: the show's episodes (a film series' films, a list's videos), or what the film is about
function underFilm(v) {
  const show = showOf(v) && showOf(v) !== SHELF_LINKS ? showOf(v) : sagaOf(v); const fm = vmeta.films[v.path];
  if (!show) return { about: fm?.summary || '' };
  const saga = isSaga(show); const eps = episodes(show);
  const items = () => {
    const pos = positions(); const seen = seenAll();
    return eps.map((x, i) => {
      const e = epOf(x); const m = (saga ? vmeta.films[x.path] : epInfo(show, e)) || null; const q = pos[x.path]; const now = playing?.path === x.path;
      return { v: x, path: x.path, s: saga ? 0 : e.s || 0, n: (!saga && e.e) || i + 1, title: (saga && m?.title) || epName(show, e), now, pic: wideOf(x), part: !now && q?.d ? Math.min(1, q.t / q.d) : 0,
        note: [saga && m?.year, q?.d ? fmtLeft(q.d - q.t) : m?.min ? `${m.min} min` : svLen(x), !q && seen[x.path]?.on ? 'watched' : ''].filter(Boolean).join(' · ') };
    });
  };
  return { name: saga ? plainShow(show) : vmeta.shows[show]?.title || plainShow(show), seasons: saga ? [0] : [...new Set(eps.map((x) => epOf(x).s || 0))].sort((a, b) => (a || 999) - (b || 999)), items, about: fm?.summary || vmeta.shows[show]?.summary || '' };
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
// ---- no black before a film (2 Jan 2027, idea 929), Horizon ----
// A picture stands over the video until the film really shows: the place where it was stopped (the PC's own picture of it), or
// the video's picture when it starts from the beginning. From one episode to the next, and for another quality or language,
// what was on the screen stays. Then it fades. It is only ever put up or taken away whole; the players know nothing about it.
let stillN = 0; let stillNew = false; let stillBox = null;
function stillUp(v, at = 0) {
  const el = $('video-el'); if (!cinemaFits()) return;
  const n = ++stillN; stillNew = false;
  if (!stillBox) { stillBox = document.createElement('div'); stillBox.className = `v-still${IPHONE ? ' v-ph' : ''}`; stillBox.setAttribute('aria-hidden', 'true'); el.after(stillBox); }
  const box = stillBox; const was = !!box.childElementCount; box.classList.remove('off');
  if (el.readyState >= 2 && el.videoWidth && el.getAttribute('src') && !(was && el.seeking)) {
    try { const c = document.createElement('canvas'); const k = Math.min(1, 1280 / el.videoWidth); c.width = Math.round(el.videoWidth * k); c.height = Math.round(el.videoHeight * k); c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); box.replaceChildren(c); return; } catch { /* no picture of it: the kept one below */ }
  }
  if (was) return;
  const put = (url, next) => {
    const img = new Image(); img.alt = ''; img.decoding = 'async';
    img.onload = () => { if (n !== stillN || box.classList.contains('off')) return; if (box.childElementCount) img.className = 'over'; box.appendChild(img); pl?.ratio?.(img.naturalWidth / img.naturalHeight); };
    img.onerror = () => { if (n === stillN) next?.(); }; img.src = url; return img;
  };
  const own = v.preview ? TUNNEL_URL + v.preview : ''; const there = frameUrl(v, at);
  if (!there) { if (own) put(own); return; }
  const first = put(there, own ? () => put(own) : null);
  if (own) setTimeout(() => { if (n === stillN && !first.complete && !box.childElementCount) put(own); }, 350); // the PC is still taking that picture out of the film
}
function stillClear() { stillN++; stillBox?.replaceChildren(); stillBox?.classList.remove('off'); }
function stillCheck() { // the film is there, at its own place
  const el = $('video-el'); const box = stillBox;
  if (!box || !stillNew || box.classList.contains('off') || el.readyState < 2 || el.seeking || el.dataset.resume) return;
  const n = stillN; stillNew = false; let done = false;
  const go = () => { if (done || n !== stillN) return; done = true; box.classList.add('off'); setTimeout(() => { if (n === stillN) stillClear(); }, 420); };
  el.requestVideoFrameCallback?.(go); setTimeout(go, el.requestVideoFrameCallback && !el.paused ? 500 : 90);
}
function playVideo(v, autoplay = true) {
  if (current !== 'videos') openView('videos');
  const el = $('video-el');
  if (playing && playing.path !== v.path) savePlaying();
  if (tg && tg.path !== v.path) tgLeave(); // another video: the link was for one
  playing = { path: v.path, title: v.name && v.folder !== undefined ? niceOf(v).full : v.title || videoTitle(v.name || v.path.split('/').pop()), copy: !!v.play || !!kept.get(v.path)?.copy, voice: voiceOf(v) };
  const at = positions()[v.path]; stillUp(v, at && !(at.d && at.t >= at.d - 30) ? at.t : 0);
  if (v.preview && !cinemaFits()) el.poster = TUNNEL_URL + v.preview; else el.removeAttribute('poster');
  el.playsInline = cinemaFits(); // an iPhone: on the page, under our own buttons
  $('video-title').textContent = playing.title;
  $('video-card').hidden = false;
  el.dataset.resume = positions()[v.path]?.t || '';
  const k = kept.get(v.path);
  if (k?.done && navigator.serviceWorker?.controller) el.src = `/_video/${k.id}/play`; // straight away, so the tap still counts
  else if (k?.done) { keptSrc(k).then((src) => { el.src = src; if (autoplay) el.play().catch(() => {}); }); autoplay = false; }
  else if (v.url) {
    const s = srcFor(v); el.src = pcUrl(s.src); playing.q = s.q;
    const want = qNow();
    if (want !== 'orig') { if (s.q === 'orig') liteAsk(v, want, true); const n = nextEpisode(v.path); if (n && !n.lite?.[want]) liteAsk(n, want, false); } // the next episode is made ready ahead
  }
  else { showToast('That video needs your PC, and it is asleep.', 'error'); return; }
  if (autoplay) el.play().catch(() => {});
  autoNow = null; shiftWatch(); loadSubs(v).then(() => { if (playing?.path === v.path) autoSubs(v, autoWanted() && !$('video-el').querySelector('track')); });
  cinemaOpen(v);
  qPaint(); voiceLoad(v);
  loungeBtn(); loungeShare(v);
  $('video-ear').hidden = !v.url; if (listenMod?.filming() && listenMod.filmPath() !== v.path) { if (v.url) listenMod.filmStart(v.path, el, false); else listenMod.filmStop(); } // the phone comes along to the next one
  renderVideos();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function closeVideo() {
  popClose();
  const el = $('video-el');
  clearTimeout(liteTimer); clearTimeout(autoTimer); clearTimeout(enTimer); tgLeave(); el.pause(); savePlaying(); listenMod?.filmStop(); pl?.close(); document.body.classList.remove('theatre');
  el.controls = true; playing = null; stillClear(); clearSubs(); if (el.src.startsWith('blob:')) URL.revokeObjectURL(el.src); el.removeAttribute('src'); el.load();
  $('video-card').hidden = true;
  if (backTo) { const to = backTo; backTo = ''; openView(to); }
  renderVideos(); showContinue();
}

// ================= TV mode (its own file, js/tv.js): Videos laid out for a TV, driven with the arrow keys =================
const TV_JS = './tv.js?v=7';
async function openTv() {
  if (!videos) { try { await loadVideos(); } catch {} }
  if (playing) closeVideo();
  try {
    const m = await import(TV_JS);
    m.open({ carryOn, esc, fmtBytes, showToast, videoTitle, wideOf, showOf, isAnime, episodes, positions, savePos, LINKS: SHELF_LINKS, videos: () => videos,
      srcOf: async (v) => { const k = kept.get(v.path); if (k?.done && navigator.serviceWorker?.controller) return `/_video/${k.id}/play`; if (k?.done) return keptSrc(k); return v.url ? pcUrl(playSrc(v)) : null; },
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
const MUSIC_JS = './music.js?v=47';
let music = null; let musicReady = null;
function initMusic() {
  if (musicReady) return musicReady; // already started from Home's Resume music
  delete onOpen.music;
  musicReady = import(MUSIC_JS).then(async (m) => {
    music = m;
    await m.init({ carryOn, $, esc, icon, fmtBytes, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, showToast, showConfirm, askText, openSheet, closeSheet, actionSheet, openView, queueUploads, lookOnly: isPerson(), who: whoKey(), haptic, getSong: () => grabSheet({ song: true }), alongSongs: !isPerson() && mayAlong() ? alongSongs : null });
    return m;
  });
  musicReady.catch(() => { onOpen.music = initMusic; musicReady = null; showToast('Could not open Audibles. Check your connection.', 'error'); });
}

// ================= Send (its own file, js/clip.js; the Clipboard page until 31 Dec 2026) =================
// One place to send from: the pile, where it can go, and what was sent last on every device.
// The list is the helper's doc 'clipboard', so words work with the PC off; pictures and files lie in Files/Clipboard on the PC.
const CLIP_JS = './clip.js?v=7'; const ALONG_JS = './along.js?v=1';
// Take along (js/along.js, 31 Dec 2026): a pile that goes from page to page, then to Send or into a Vault folder
let alongMod = null; let alongReady = null;
const mayAlong = () => may('clip');
function loadAlong() {
  alongReady ||= import(ALONG_JS).then((m) => { m.init({ esc, icon, newId, postJSON, picUrl, showToast, haptic, actionSheet, openView, store: ownStore, may: mayAlong,
    shows: () => (!FRAMED || current === 'vault') && !['clip', 'reader', 'pad', 'live', 'filmcam'].includes(current),
    here: () => { if (current !== 'vault' || driveReadOnly || driveCan !== 'edit' || !drivePath) return null; const t = driveTrail(drivePath); return { path: drivePath, name: t.length ? t[t.length - 1].name : isPerson() ? 'My folder' : 'Files' }; },
    changed: () => { peekShut(); driveForget(); loadDrive(); } }); alongMod = m; return m; });
  alongReady.catch(() => { alongReady = null; });
  return alongReady;
}
const slimThing = (i) => ({ path: i.path, name: i.name || i.path.split('/').pop(), kind: i.type === 'folder' ? 'folder' : i.kind, type: i.type, size: i.size, thumb: i.thumb });
function takeAlong(items, send) { // onto the pile; send: straight on to the Send page
  loadAlong().then((m) => { const n = m.add(items.map(slimThing)); if (send) openView('clip'); else showToast(n ? `${n === 1 ? 'Taken along' : `${n} taken along`}. It waits at the bottom of the page.` : 'That is on the pile already.'); }).catch(() => showToast('Could not do that. Check your connection.', 'error'));
}
async function alongSongs(songs, send) { // a song knows only its number here; the PC says where its file lies
  try { const at = await Promise.all(songs.map((t) => api(`/api/music/tracks/${t.id}/where`))); takeAlong(songs.map((t, i) => ({ path: at[i].path, name: at[i].path.split('/').pop(), kind: 'audio', type: 'file', size: t.size })), send); } catch (e) { showToast(e.offline ? 'Your PC is asleep.' : e.message, 'error'); }
}
const alongActs = (items) => (mayAlong() ? [{ label: 'Send', icon: 'send', run: () => takeAlong(items, true) }, { label: 'Take along', icon: 'stack', run: () => takeAlong(items) }] : []);
let clipReady = null;
function loadClip() {
  clipReady ||= Promise.all([import(CLIP_JS), loadAlong()]).then(([m, along]) => { m.init({ along, makeShare, saveToDevice, closeSheet, touch: TOUCHY, chat: loadComms, chatOk: () => may('chat'), share: mayShare(), $, esc, icon, ago, fmtBytes, store, newId, api, postJSON, edge, docChange, outApply, outAll, fetchWithAuth, PC: TUNNEL_URL, picUrl, sendFile, openLightbox, downloadItem, openFolder, showToast, showConfirm, openSheet, actionSheet, draftGet, draftSet, haptic, current: () => current, awake: () => !document.hidden && !covered, ...forWho() }); return m; });
  clipReady.catch(() => { clipReady = null; });
  return clipReady;
}

// ================= Keep (its own file, js/keep.js, 28 Dec 2026): one line on Home that takes anything =================
// A try-out (Settings > Labs), owner only. The helper keeps and sorts it, so it works with the PC off.
const KEEP_JS = './keep.js?v=2';
let keepReady = null; let keepMod = null;
const keepMay = () => labOn('keep') && !isPerson();
function loadKeep() {
  keepReady ||= import(KEEP_JS).then((m) => { m.init({ esc, icon, store, newId, edge, EDGE, fetchWithAuth, openSheet, closeSheet, onSheetClose, actionSheet, askText, showToast, haptic, current: () => current }, $('home-keep')); keepMod = m; return m; });
  keepReady.catch(() => { keepReady = null; });
  return keepReady;
}
function showKeep() { if (!keepMay()) { keepMod?.hide(); return; } if (current === 'home') loadKeep().then((m) => { if (keepMay()) m.shown(); }).catch(() => {}); }
const keepHash = (h) => /^keep(?:-([\w-]{8,40}))?$/.exec(h); // from a notification or the widget
function openKeep(id) { if (!keepMay()) { showToast('That is switched off in Settings \u203A Labs.'); return; } if (current !== 'home') openView('home'); loadKeep().then((m) => { m.shown(); m.open(id); }).catch(() => showToast('Could not open that. Check your connection.', 'error')); }

// one picture or file straight to a folder on the PC, without the upload list
async function sendFile(file, dir) {
  const u = { file, dir, sent: 0, state: 'waiting' };
  await uploadOne(u);
  if (u.state !== 'done') { store.del(fileKey(file, dir)); throw Object.assign(new Error(u.error || 'Could not save.'), { offline: /asleep/.test(u.error || '') }); }
  if (dir === drivePath) loadDrive();
  return u.path || ''; // where the PC put it (its name can differ from the file's)
}
// ================= Books (their own file, js/books.js, loaded the first time Books is opened) =================
const BOOKS_JS = './books.js?v=25';
// Books, Games, Study, Clipboard and the Film camera keep places and notes on the device as well: somebody else signed in here
// has their own, never the owner's
const mineKey = (k) => (isPerson() ? `${k}@${who.username}` : k);
const ownStore = { get: (k) => store.get(mineKey(k)), set: (k, v) => store.set(mineKey(k), v), del: (k) => store.del(mineKey(k)) };
const forWho = () => ({ store: ownStore, mineKey, person: isPerson(), mine: myFolder() });
let booksReady = null; let booksMod = null;
function loadBooks() {
  booksReady ||= import(BOOKS_JS).then((m) => {
    m.init({ $, esc, icon, store, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, edge, edgeJSON, sendFile, showToast, showConfirm, openSheet, closeSheet, actionSheet, openView, shape, arriveIn, ...forWho() });
    booksMod = m; return m;
  });
  booksReady.catch(() => { booksReady = null; });
  return booksReady;
}
// ================= Arriving: everything on its way to the PC (js/arriving.js, loaded the first time it is opened) =================
const ARRIVING_JS = './arriving.js?v=2';
let arrivingReady = null;
function loadArriving() {
  arrivingReady ||= import(ARRIVING_JS).then((m) => { m.init({ $, esc, icon, api, postJSON, showToast, showConfirm, askText, actionSheet, haptic, owner: !isPerson(), current: () => current }); return m; });
  arrivingReady.catch(() => { arrivingReady = null; });
  return arrivingReady;
}
// ================= Control room (its own file, js/control.js, loaded the first time it is opened) =================
const CONTROL_JS = './control.js?v=30';
let controlReady = null;
function loadControl() {
  controlReady ||= import(CONTROL_JS).then((m) => {
    m.init({ $, esc, ago, fmtBytes, api, postJSON, showToast, showConfirm, askText, openSheet, openRemote, person: isPerson(), may: wholly, status: () => lastStatus, current: () => current });
    return m;
  });
  controlReady.catch(() => { controlReady = null; });
  return controlReady;
}

// (2 Jan 2027: taken out of The Lair, the owner had no use for it. Nothing leads here; 'pad' back into VIEWS and its buttons bring it back.)
// ================= Trackpad (js/pad.js, 27 Dec 2026): this phone or iPad as the PC's trackpad and keyboard =================
const PAD_JS = './pad.js?v=3';
let padReady = null;
function loadPad() {
  padReady ||= import(PAD_JS).then((m) => { m.init({ store, postJSON, showToast, actionSheet, openSheet, haptic, HOME_LANE, TUNNEL_URL, current: () => current }); return m; });
  padReady.catch(() => { padReady = null; });
  return padReady;
}
// ================= A film's sound on the phone (js/listen.js, 27 Dec 2026) =================
const LISTEN_JS = './listen.js?v=3';
let listenReady = null; let listenMod = null; let listenAt = 0;
function loadListen() {
  listenReady ||= import(LISTEN_JS).then((m) => { m.init({ voiceOf: (p) => { const v = (videos || []).find((x) => x.path === p); return v ? voiceOf(v) : ''; }, store, api, postJSON, showToast, haptic, icon, lane: async () => { await picLane(); return picBase; }, nameOf: (p) => { const v = (videos || []).find((x) => x.path === p); return v ? niceOf(v).full : ''; }, onFilm: paintEar, onEar: () => askListen(true) }); listenMod = m; return m; });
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
const PC_JS = './pcfiles.js?v=3';
let pcReady = null;
function loadPc() {
  pcReady ||= import(PC_JS).then((m) => {
    m.init({ $, esc, icon, fmtBytes, when: whenLabel, PC: TUNNEL_URL, api, postJSON, showToast, actionSheet, openLightbox, openFolder, current: () => current, person: isPerson() });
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
const COMMS_JS = './comms.js?v=28';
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
// Go live (js/golive.js): a live broadcast from this device and other phones, owner only
const LIVE_JS = './golive.js?v=5';
let liveReady = null;
function loadLive() {
  liveReady ||= import(LIVE_JS).then((m) => { m.init({ $, esc, icon, api, postJSON, showToast, showConfirm, haptic, PC: TUNNEL_URL, current: () => current, ...forWho() }); return m; });
  liveReady.catch(() => { liveReady = null; });
  return liveReady;
}
// Webcam (js/webcam.js, 25 Dec 2026): this phone's camera as a source in OBS on a computer, owner only
const WEBCAM_JS = './webcam.js?v=6';
let webcamReady = null;
function loadWebcam() {
  webcamReady ||= import(WEBCAM_JS).then((m) => { m.init({ $, esc, edge, edgeJSON, newId, showToast, showConfirm, haptic, current: () => current }); return m; });
  webcamReady.catch(() => { webcamReady = null; });
  return webcamReady;
}
// Film camera (js/filmcam.js, 26 Dec 2026): pictures that look like the owner's own roll of film, owner only
const FILMCAM_JS = './filmcam.js?v=5';
let filmcamReady = null;
function loadFilmcam() {
  filmcamReady ||= import(FILMCAM_JS).then((m) => { m.init({ esc, icon, api, postJSON, sendFile, picUrl, openLightbox, showToast, showConfirm, haptic, current: () => current, ...forWho() }); return m; });
  filmcamReady.catch(() => { filmcamReady = null; });
  return filmcamReady;
}
// photos taken while the PC was off are still on this device: they go up once it answers
function sendFilm() { if (FRAMED || !may('camera')) return; try { if (localStorage.getItem(mineKey('lair.film.left'))) loadFilmcam().then((m) => m.send()).catch(() => {}); } catch { /* private mode */ } }
// Mail (js/mail.js, 27 Dec 2026): the owner's e-mail at ibadhasan.com, owner only
const MAIL_JS = './mail.js?v=6';
let mailReady = null; let mailWant = ''; let mailAsked = 0;
function loadMail() {
  mailReady ||= import(MAIL_JS).then((m) => { m.init({ esc, icon, store, newId, edge, edgeJSON, fetchWithAuth, EDGE, PC: TUNNEL_URL, showToast, showConfirm, askText, actionSheet, openSheet, onSheetClose, openFolder, shape, arriveIn, failHtml, haptic, person: isPerson(), onUnread: paintMailTile, current: () => current }); return m; });
  mailReady.catch(() => { mailReady = null; });
  return mailReady;
}
// one e-mail, from a notification: #mail=<id>
function openMailAt(id) { if (!may('mail')) return; if (current === 'mail') loadMail().then((m) => m.show(id)).catch(() => {}); else { mailWant = id; openView('mail'); } }
const mailHash = (h) => (/^mail=([\w-]{8,40})$/.exec(h) || [])[1] || '';
function paintMailTile(n) { const b = $('ml-badge'); b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n || ''); const s = $('ml-sub'); s.textContent = n ? `${n} not read` : 'Your e-mail at ibadhasan.com'; s.classList.toggle('live', !!n); }
// the count on Home: one small question when Home opens and with its own check, at most once a minute
async function checkMail() { if (!may('mail') || current !== 'home' || Date.now() - mailAsked < 55_000) return; mailAsked = Date.now(); try { const n = (await edge('/mail/unread')).n; paintMailTile(n); houseSaid.mail = n; houseTell(); } catch { /* next time */ } }
// Games (25 Dec 2026): a shelf of the owner's own game files (Game Boy to Mega Drive, and DOS) and a player, owner only; js/games.js, loaded the first time it is opened
const GAMES_JS = './games.js?v=5';
let gamesReady = null;
function loadGames() {
  gamesReady ||= import(GAMES_JS).then((m) => { m.init({ esc, icon, ago, store, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, sendFile, showToast, showConfirm, actionSheet, onSheetClose, current: () => current, ...forWho() }); return m; });
  gamesReady.catch(() => { gamesReady = null; });
  return gamesReady;
}
// The Quran (2 Jan 2027): the mushaf, its recitation and its translation, for everybody in The Lair; js/quran.js
const QURAN_JS = './quran.js?v=6';
let quranReady = null; let quranMod = null;
function loadQuran() {
  quranReady ||= import(QURAN_JS).then((m) => { m.init({ mineKey, near: (path, o) => dr('get', path, o) || fetch(TUNNEL_URL + path, o), esc, api, postJSON, fetchWithAuth, PC: TUNNEL_URL, showToast, openSheet, closeSheet, openView, hush: () => hushMe(), isGuest, here: () => current === 'quran', glass: () => !!LK.on, sub: (on) => LK.on && LK.RM.sub('quran', on), room: (k) => { if (LK.on) LK.RM.quran(k); } }); quranMod = m; return m; });
  quranReady.catch(() => { quranReady = null; });
  return quranReady;
}
// Somebody who reads it finds it there at once: its code and the page they are on are fetched when The Lair has been open
// for a moment; and for everybody its code from the touch on, not from the lifting of the finger
setTimeout(() => { if (store.get('lair.quran', null) && document.body.dataset.view !== 'quran') loadQuran().then((m) => m.ready()).catch(() => {}); }, 4000);
document.addEventListener('pointerdown', (e) => { if (!quranReady && e.target.closest?.('[data-go="quran"]')) loadQuran().catch(() => {}); }, { passive: true });
window.addEventListener('lair-music', (e) => { if (e.detail?.playing && !e.detail.away) quranMod?.quiet(); });
// Study (24 Dec 2026): a path through each course, assignments, labs and exams, owner only; js/study.js, loaded the first time it is opened
const STUDY_JS = './study.js?v=9';
let studyReady = null;
function loadStudy() {
  studyReady ||= import(STUDY_JS).then((m) => { m.init({ failHtml, $, esc, icon, fmtBytes, store, newId, dayKey, api, edge, edgeJSON, fetchWithAuth, PC: TUNNEL_URL, showToast, showConfirm, openSheet, closeSheet, openView, openFolder, current: () => current, ...forWho() }); return m; });
  studyReady.catch(() => { studyReady = null; });
  return studyReady;
}
// Home's Study button names what is due within a week, from the dates kept on this device
function paintStudyTile() {
  const sub = $('st-sub'); if (!sub || !may('study')) return;
  const t = dayKey(Date.now()); const next = (store.get('lair.study.dates') || []).filter((d) => d.date >= t).sort((a, b) => a.date.localeCompare(b.date))[0];
  const n = next ? Math.round((Date.parse(`${next.date}T00:00:00+04:00`) - Date.parse(`${t}T00:00:00+04:00`)) / 86400000) : 99;
  sub.textContent = n <= 7 ? `${next.title} · ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}` : 'Courses, assignments and exams';
  sub.classList.toggle('live', n <= 7);
}
// A cover on the iPhone's Home Screen was tapped (the widget in js/phone.js): /lair#album-<one of its songs>
function albumFromHash() {
  const m = /^#album-([\w-]{4,64})$/.exec(location.hash); if (!m || FRAMED || !viewAllowed('music')) return false;
  history.replaceState(null, '', location.pathname + location.search); wallMod?.close(); openView('music'); if (!musicReady) initMusic();
  musicReady.then((x) => x.openAlbum(m[1])).catch(() => showToast('Could not open that. Check your connection.', 'error')); return true;
}
window.addEventListener('hashchange', () => { if (booted && !albumFromHash()) fromNote(location.hash.slice(1)); });
// A notification was tapped while The Lair is already open: go to its page (sw.js says which; an iPhone changes the address)
const fromNoteSoon = (v) => { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => fromNote(v), 0); };
function fromNote(v) { const mid = mailHash(v); if (mid && booted && !FRAMED && !isPerson()) { if (location.hash) history.replaceState(null, '', location.pathname + location.search); wallMod?.close(); wm?.down(); openMailAt(mid); return; } const kp = keepHash(v); if (kp && booted && !FRAMED && !isPerson()) { if (location.hash) history.replaceState(null, '', location.pathname + location.search); wallMod?.close(); wm?.down(); openKeep(kp[1]); return; } if (!booted || FRAMED || !VIEWS.includes(v) || !viewAllowed(v)) return; if (location.hash) history.replaceState(null, '', location.pathname + location.search); wallMod?.close(); if (v !== current || winMode()) openView(v); }
if (!FRAMED) navigator.serviceWorker?.addEventListener('message', (e) => { if (typeof e.data?.open === 'string') fromNote(e.data.open); });
// this device has notifications on: keep its address current (js/notify.js)
if (!FRAMED) setTimeout(() => { try { if (localStorage.getItem('lair.push') && session.get() && !isPerson()) import('./notify.js?v=2').then((m) => m.refresh(edge)).catch(() => {}); } catch { /* private mode */ } }, 9000);

// ================= Search everything (its own file, js/search.js, loaded the first time Search is opened) =================
const SEARCH_JS = './search.js?v=47';
// Search in a window of its own (Classic on a computer): films, photos, songs and the full-screen things it finds open in
// The Lair behind it, not inside the small window, which goes down to the taskbar with its results still in it
if (!FRAMED) {
  const show = (fn) => (...a) => { wm?.down(); return fn(...a); };
  window.__lairDo = { playSongs, playVideo: show(playVideo), openItem: show(openItem), openLightbox: show(openLightbox), openRemote: show(openRemote), openStandby: show(openStandby), openWall: show(openWall), openNews: show(openNews), openPlaces: show(openPlaces), openKeep: show(openKeep),
    openBook: show((it) => loadBooks().then((b) => b.openFile(it))), main$: $ };
}
function fromWindow() { if (FRAMED !== 'win') return {}; const all = { ...window.parent.__lairDo }; if (!hasPlaces()) delete all.openPlaces; return all; }
let searchReady = null; let searchWant;
function loadSearch() {
  searchReady ||= import(SEARCH_JS).then((m) => {
    m.init({ $, esc, icon, fmtBytes, ago, dayKey, store, api, edge, PC: TUNNEL_URL, showToast, openView, isPerson, may, openRemote, openStandby, openWall, openNews, openFavs, openPlaces: hasPlaces() ? openPlaces : null, openKeep, keepOn: keepMay, openXp, openFolder, photosFrom, openLightbox, playVideo, openItem, videoTitle, playSongs,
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
// Home shows the book the owner read last
function paintBooksTile() {
  const marks = store.get('lair.books') || {};
  const last = Object.values(marks).filter((m) => m && m.title && m.pct > 0 && m.pct < 0.995).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  $('books-sub').textContent = last ? `Carry on: ${last.title} · ${Math.max(1, Math.round(last.pct * 100))}%` : 'Your ebooks, with a reader';
}
paintBooksTile(); paintStudyTile();
// Study's own files, kept for no signal on the owner's devices only (nobody else can open it)
const STUDY_KEEP = [new URL(STUDY_JS, import.meta.url).href, '/css/study.css?v=5', '/js/vendor/katex/katex.min.js?v=1', '/js/vendor/katex/katex.min.css?v=1', ...['Main-Regular', 'Main-Bold', 'Main-Italic', 'Math-Italic', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'AMS-Regular'].map((f) => `/js/vendor/katex/fonts/KaTeX_${f}.woff2`)];

// Keeps The Lair's own page, styles and scripts on this device, so it still opens with no signal
// (for songs saved on the phone). Nothing private is kept by it: only the files anyone can load.
if ('serviceWorker' in navigator && !FRAMED) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
    const mine = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin + '/'));
    if (reg.active) reg.active.postMessage({ keep: [location.pathname, ...(window.__lookFiles || []), new URL(MUSIC_JS, import.meta.url).href, new URL(MOUSE_JS, import.meta.url).href, new URL(CLIP_JS, import.meta.url).href, new URL(ALONG_JS, import.meta.url).href, '/css/clip.css?v=2', ...(keepMay() ? [new URL(KEEP_JS, import.meta.url).href, '/css/keep.css?v=2'] : []), new URL(BOOKS_JS, import.meta.url).href, new URL(SEARCH_JS, import.meta.url).href, new URL(QURAN_JS, import.meta.url).href, new URL('./mushaf.js?v=1', import.meta.url).href, '/css/quran.css?v=5', new URL(GALLERY_JS, import.meta.url).href, new URL(WIDGETS_JS, import.meta.url).href, new URL('./side.js?v=1', import.meta.url).href, new URL('./wall.js?v=5', import.meta.url).href, new URL(COMMS_JS, import.meta.url).href, new URL(CONTROL_JS, import.meta.url).href, new URL(PC_JS, import.meta.url).href, new URL(STANDBY_JS, import.meta.url).href, new URL(NEWS_JS, import.meta.url).href, new URL(WINDOWS_JS, import.meta.url).href, new URL(PLACES_JS, import.meta.url).href, new URL('./music-shelf.js?v=5', import.meta.url).href, '/css/shelf.css?v=4', ...(isPerson() ? [] : [...STUDY_KEEP, new URL(MAIL_JS, import.meta.url).href, '/css/mail.css?v=2', new URL(GAMES_JS, import.meta.url).href, '/css/games.css?v=3']), '/fonts/ibad-hand.woff2?v=2', ...mine] });
  }).catch(() => {});
}

// ================= start (last, so everything above is ready) =================
// Inside the Android app the page talks to the phone through js/app.js (music with the screen off, files saved into
// the phone's Downloads). A browser never loads it.
if (/\bTheLairApp\//.test(navigator.userAgent)) import('./app.js?v=2').catch(() => {});
// A link somebody was sent (js/invite.js): the token leaves the address bar at once
const inToken = !FRAMED && /^#in=(in_[\w-]{10,200})$/.exec(location.hash)?.[1];
// Horizon's page layouts (js/looks.js) first: a remembered session opens its page right below
if (LK.on) LK.init({ lastGet, lastSet, closeSong: () => (wm?.musicModule() || music)?.close(), download: () => saveVideo(), maySave: () => may('save'), places: openPlaces, group: (name, el) => pickGroup(name, el, true), openSheet, toast: showToast, menu: actionSheet, openView, view: () => current, api, postJSON, picUrl, fmtBytes, tint: picTint, store: ownStore, openSearch: () => openSearch(), openItem, showActions, openPhoto: (it) => openLightbox(it, phItems, 'photos'),
  vault: (v) => (v === 'links' ? sharesSheet() : v === 'bin' ? vaultMore((m) => m.bin()) : loadDrive(vaultHome())) });
// A remembered session goes straight in; the helper confirms it in the background.
if (inToken) {
  history.replaceState(null, '', location.pathname);
  import('./invite.js?v=1').then((m) => m.open(inToken, { EDGE, esc, session, forget: () => { store.del(WHO_KEY); forgetDevice(); }, fail: signedOut })).catch(() => signedOut('The link could not be opened. Check your connection and tap it again.'));
} else if (session.get()) {
  signedIn(); if (!FRAMED) setTimeout(outFlush, 4000);
  if (!FRAMED) checkWho().then((ok) => { if (!ok) signedOut(); }).catch(() => {});
} else signedOut();
