// The Hub at ibadhasan.com/hub (Dec 2026, his ask): his work web app, shown inside the site in the Horizon look.
// This file is public, so it holds nothing about the Hub itself. After the Hub's own sign-in (separate from The Lair's;
// changed in Settings) the helper hands over the Hub's page, which is shown in a locked-down frame: it cannot see this
// site's storage or sign-ins. Its calls to its script (google.script.run) come out here as messages, and go through the
// helper (api.ibadhasan.com/hub/run) to the Hub's private entrance on Google (SiteBridge.gs in the work repo).
// The Hub on Google is not changed by any of this; its look here comes from css/hub-skin.css.
// Speed: the last copy of the Hub's page is kept on the device (Cache Storage 'hub-v1') and opens at once; a newer one
// is fetched behind it for next time. The health light in the bar shows whether every call to Google worked.
import './horizon-fx.js?v=2'; // the grid behind the page (no bubble here)

const EDGE = 'https://api.ibadhasan.com';
const KEY = 'hub.session';
const LS = 'hubls:';          // the Hub page's own saved settings, kept in this site's storage under this prefix
const SS = 'hubss:';          // its for-this-visit notes (sessionStorage), same idea
const COPY = 'hub-v1';        // Cache Storage: the last Hub page, so it opens at once
const GOOGLE = 'https://script.google.com/macros/s/AKfycbzDN2HIu0VYA1UJBJ_1YKBCj8MSAF0sUC-WGwuRYzAQ6vlJIWVU3-307tbiemi9KIMRiQ/exec';
const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
const keepVisit = (k, v) => { try { if (v === null || v === undefined) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} };
let token = recall(KEY);
const frame = $('frame');
$('old').href = GOOGLE;

async function edge(path, options = {}) {
  let res;
  try {
    res = await fetch(EDGE + path, { ...options, headers: { ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) } });
  } catch (e) { const err = new Error('No connection. Check the internet and try again.'); err.status = 0; throw err; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `Error ${res.status}`); err.status = res.status; throw err; }
  return data;
}

/* ---------- signed in or not ---------- */
function show(signedIn) {
  document.body.classList.remove('pending');
  document.body.classList.toggle('in', signedIn);
  $('gate').hidden = signedIn; $('app').hidden = !signedIn; $('signout').hidden = !signedIn; $('health').hidden = !signedIn; $('modes').hidden = !signedIn;
  if (signedIn) { S = null; setMode('dash'); }
  if (signedIn) openHub(); else { frame.hidden = true; frame.srcdoc = ''; closeHealth(); $('user').focus(); }
}
function signedOut() { token = null; keep(KEY, null); show(false); $('error').textContent = 'Signed out. Sign in again to carry on.'; }
async function forget() { // on signing out: the page copy and the Hub's saved notes leave this device
  try { await caches.delete(COPY); } catch (e) {}
  for (const store of [localStorage, sessionStorage]) {
    try { for (let i = store.length - 1; i >= 0; i--) { const k = store.key(i); if (k && (k.startsWith(LS) || k.startsWith(SS))) store.removeItem(k); } } catch (e) {}
  }
}

$('signin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const go = $('go'); go.disabled = true; go.textContent = 'Signing in…'; $('error').textContent = '';
  try {
    const out = await edge('/hub/login', { method: 'POST', body: JSON.stringify({ username: $('user').value, password: $('pass').value }) });
    token = out.token; keep(KEY, token); $('pass').value = '';
    show(true);
  } catch (err) { $('error').textContent = err.message; }
  go.disabled = false; go.textContent = 'Sign in';
});
$('signout').addEventListener('click', async () => {
  try { await edge('/hub/logout', { method: 'POST', body: '{}' }); } catch (e) {}
  token = null; keep(KEY, null); await forget(); show(false);
});
const lightNow = () => (root.getAttribute('data-light') === 'day' ? 'day' : 'night');
// Day and night melt into each other (his ask: the switch was abrupt): the grid fades out, every colour on the page and
// inside the Hub slides to the new one, then the grid fades back in, redrawn.
const still = matchMedia('(prefers-reduced-motion: reduce)');
let switching = false;
$('lamp').addEventListener('click', () => {
  if (switching) return;
  const next = lightNow() === 'day' ? 'night' : 'day';
  const soft = !still.matches;
  const grid = document.querySelector('canvas');
  const flip = () => {
    root.classList.add('fading');
    root.setAttribute('data-light', next);
    keep('os.light', next);
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = next === 'day' ? '#f3f1ea' : '#000000';
    tell({ t: 'light', mode: next, soft });
    requestAnimationFrame(() => { if (grid) grid.style.opacity = ''; });
    setTimeout(() => { root.classList.remove('fading'); switching = false; }, 650);
  };
  switching = true;
  if (soft && grid) { grid.style.transition = 'opacity .2s ease'; grid.style.opacity = '0'; setTimeout(flip, 200); } else flip();
});

/* ---------- the Hub's page ---------- */
let skin = null;   // css/hub-skin.css with the script font inlined (the frame has no address of its own to load it from)
async function loadSkin() {
  if (skin) return skin;
  const [css, font] = await Promise.all([
    fetch('/css/hub-skin.css?v=2').then((r) => (r.ok ? r.text() : '')).catch(() => ''),
    fetch('/fonts/imperial-script.woff2').then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(''); f.readAsDataURL(b); }) : '')).catch(() => ''),
  ]);
  skin = (font ? `@font-face{font-family:"Imperial Script";font-style:normal;font-weight:400;font-display:swap;src:url(${font}) format("woff2")}\n` : '') + css;
  return skin;
}
function saved(store, prefix) {
  const out = {};
  try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(prefix)) out[k.slice(prefix.length)] = store.getItem(k); } } catch (e) {}
  return out;
}
function where() {
  const parameter = {}, parameters = {};
  new URLSearchParams(location.search).forEach((v, k) => { if (!(k in parameter)) parameter[k] = v; (parameters[k] = parameters[k] || []).push(v); });
  return { parameter, parameters, hash: location.hash.replace(/^#/, '') };
}
// Runs first inside the frame: stands in for Google's google.script (run, url, host) and for the page's storage.
const SHIM = `(function () {
  var B = window.__site, P = window.parent, seq = 0, wait = {};
  function send(m) { P.postMessage(m, '*'); }
  addEventListener('error', function (e) { send({ t: 'err', m: String(e.message || e) + ' @' + (e.lineno || '') }); });
  addEventListener('unhandledrejection', function (e) { var r = e.reason; send({ t: 'err', m: 'Unhandled: ' + String((r && r.message) || r) }); });
  addEventListener('message', function (e) {
    if (e.source !== P) return;
    var d = e.data || {};
    if (d.t === 'ret' && wait[d.id]) { var w = wait[d.id]; delete wait[d.id]; if (d.ok) w[0](d.value); else w[1](d.error); }
    else if (d.t === 'light') {
      var R = document.documentElement; B.light = d.mode;
      if (d.soft) { R.classList.add('site-fade'); clearTimeout(B.fadeT); B.fadeT = setTimeout(function () { R.classList.remove('site-fade'); }, 650); }
      R.setAttribute('data-theme', d.mode === 'day' ? 'light' : 'dark');
    }
  });
  function call(fn, args) {
    return new Promise(function (ok, no) {
      var id = ++seq, a;
      try { a = JSON.parse(JSON.stringify(args, function (k, v) { return v === undefined ? null : v; })); } catch (x) { no('Could not send that to the Hub.'); return; }
      wait[id] = [ok, no];
      send({ t: 'run', id: id, fn: fn, args: a });
    });
  }
  function runner(s, f, u) {
    return new Proxy({}, { get: function (_, k) {
      if (typeof k !== 'string' || k === 'then') return undefined;
      if (k === 'withSuccessHandler') return function (h) { return runner(h, f, u); };
      if (k === 'withFailureHandler') return function (h) { return runner(s, h, u); };
      if (k === 'withUserObject') return function (o) { return runner(s, f, o); };
      return function () {
        call(k, Array.prototype.slice.call(arguments)).then(function (v) { if (s) s(v, u); }, function (m) {
          var e = new Error(String(m || 'The Hub did not answer.')); e.name = 'ScriptError';
          if (f) f(e, u); else console.error(e);
        });
      };
    } });
  }
  window.google = { script: {
    run: runner(null, null, undefined),
    url: { getLocation: function (cb) { setTimeout(function () { cb(B.loc); }, 0); } },
    host: { close: function () {}, setHeight: function () {}, setWidth: function () {}, origin: '', editor: { focus: function () {} } }
  } };
  function store(init, kind) {
    var d = Object.create(null); Object.keys(init || {}).forEach(function (k) { d[k] = String(init[k]); });
    var api = {
      getItem: function (k) { k = String(k); return k in d ? d[k] : null; },
      setItem: function (k, v) { k = String(k); d[k] = String(v); send({ t: kind, k: k, v: d[k] }); },
      removeItem: function (k) { k = String(k); delete d[k]; send({ t: kind, k: k, v: null }); },
      clear: function () { Object.keys(d).forEach(api.removeItem); },
      key: function (i) { var ks = Object.keys(d); return i < ks.length ? ks[i] : null; }
    };
    Object.defineProperty(api, 'length', { get: function () { return Object.keys(d).length; } });
    return api;
  }
  try { Object.defineProperty(window, 'localStorage', { value: store(B.ls, 'ls'), configurable: true }); } catch (x) {}
  try { Object.defineProperty(window, 'sessionStorage', { value: store(B.ss, 'ss'), configurable: true }); } catch (x) {}
  // a frame like this one may not ask for a folder on the computer, so the page acts as it does on a phone (no folder picker)
  try { Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true }); } catch (x) {}
})();`;
// Runs at the end of the frame's <head>, after the Hub's own start-up: the site's day/night, the Horizon skin, no blur.
// The page's own switches (its theme, colour sets, glass) are kept to the site's look while it is shown here.
const AFTER = `(function () {
  var H = document.documentElement, B = window.__site;
  function set(k, v) { if (v === null) { if (H.hasAttribute(k)) H.removeAttribute(k); } else if (H.getAttribute(k) !== v) H.setAttribute(k, v); }
  function fix() { set('data-site', 'horizon'); set('data-palette', 'horizon'); set('data-glass', null); set('data-theme', B.light === 'day' ? 'light' : 'dark'); }
  fix();
  new MutationObserver(fix).observe(H, { attributes: true, attributeFilter: ['data-site', 'data-palette', 'data-glass', 'data-theme'] });
})();`;
// Also inside the frame: reads the Hub's own Workflow board, its next jobs and its menu for the dashboard (only class names
// and ids of the page are written here; every word comes from the page itself at run time), and does what a tile asks.
const COLLECT = `(function () {
  function t(el, sel) { var x = el && (sel ? el.querySelector(sel) : el); return x ? (x.textContent || '').replace(/\\s+/g, ' ').trim() : ''; }
  function note(r) { var n = r.querySelector('.wf-note'); if (!n) return ''; var c = n.cloneNode(true), w = c.querySelector('.who'); var who = w ? t(w) : ''; if (w) w.remove(); var rest = t(c); return who && rest ? who + ': ' + rest : who || rest; }
  function collect() {
    var root = document.getElementById('wf-root');
    var stages = root ? [].map.call(root.querySelectorAll('.wf-st'), function (b) { return { k: b.getAttribute('data-wfst') || '', n: t(b, '.n'), l: t(b, '.l'), late: t(b, '.late'), you: t(b, '.you'), hint: b.getAttribute('title') || '', on: b.classList.contains('on') }; }) : [];
    var nav = [].map.call(document.querySelectorAll('.nav-item[data-view]'), function (n) {
      var c = n.cloneNode(true); [].forEach.call(c.querySelectorAll('small, .ni, .nav-badge'), function (x) { x.remove(); });
      var badge = n.querySelector('.nav-badge');
      return { v: n.getAttribute('data-view'), under: n.getAttribute('data-under') || '', label: (c.textContent || '').trim(), hint: t(n, '.nav-hint'), badge: badge && !badge.hidden ? t(badge) : '', on: n.classList.contains('active'), shown: getComputedStyle(n).display !== 'none' };
    });
    var rows = root ? [].slice.call(root.querySelectorAll('.wf-row'), 0, 6).map(function (r) {
      return { k: r.getAttribute('data-k') || '', title: t(r, '.wf-t button'), sub: t(r, '.wf-t span'), days: t(r, '.wf-d b'), late: r.classList.contains('late'), note: note(r),
        acts: [].slice.call(r.querySelectorAll('.wf-acts button, .wf-acts a'), 0, 3).map(function (b, i) { return { i: i, label: t(b), main: b.classList.contains('btn-primary') }; }) };
    }) : [];
    var pc = root && root.querySelector('.wf-pc'), pom = root && root.querySelector('.wf-pom-bar'), head = root && root.querySelector('.wf-head b');
    return { stages: stages, nav: nav, rows: rows, total: root ? root.querySelectorAll('.wf-row').length : 0, rowsOf: t(head), pc: pc ? { text: t(pc, 'span'), off: /(^| )(off|away)( |$)/.test(pc.className) } : null, pom: t(pom, 'span'), loading: !!(root && root.querySelector('.loading-box')) };
  }
  var last = '', timer = 0;
  function push() { timer = 0; var s; try { s = JSON.stringify(collect()); } catch (e) { return; } if (s !== last) { last = s; parent.postMessage({ t: 'state', s: s }, '*'); } }
  function soon() { if (!timer) timer = setTimeout(push, 350); }
  function start() { new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] }); push(); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  function click(el) { if (el) el.click(); }
  function until(find, then, n) { var el = find(); if (el) then(el); else if ((n || 0) < 60) setTimeout(function () { until(find, then, (n || 0) + 1); }, 100); }
  function q(sel) { return document.querySelector(sel); }
  function wf(then) { var n = q('.nav-item[data-view="wf"]'); if (n && !n.classList.contains('active')) n.click(); until(function () { return q('#wf-root .wf-board'); }, then); }
  addEventListener('message', function (e) {
    if (e.source !== parent) return; var d = e.data || {}, k = CSS.escape(String(d.k || ''));
    if (d.t === 'go') click(q('.nav-item[data-view="' + CSS.escape(String(d.v)) + '"]'));
    else if (d.t === 'stage') wf(function () { click(q('#wf-root .wf-st[data-wfst="' + k + '"]')); });
    else if (d.t === 'row' || d.t === 'act') wf(function () { until(function () { return q('#wf-root .wf-row[data-k="' + k + '"]'); }, function (r) { click(d.t === 'row' ? r.querySelector('[data-wfopen]') : r.querySelectorAll('.wf-acts button, .wf-acts a')[d.i | 0]); }); });
    else if (d.t === 'pom') wf(function () { click(q('#wf-root [data-wfpom]')); });
    else if (d.t === 'refresh') wf(function () { click(document.getElementById('wf-refresh')); });
  });
})();`;
const safeJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

function build(html, css) {
  const boot = `<script>window.__site=${safeJson({ ls: saved(localStorage, LS), ss: saved(sessionStorage, SS), loc: where(), light: lightNow() })};</script><script>${SHIM}</script>`;
  const head = html.indexOf('<head>');
  const end = html.indexOf('</head>');
  if (head < 0 || end < head) throw new Error('The Hub page looked different from what was expected.');
  let out = html.slice(0, head + 6) + boot + html.slice(head + 6, end) + `<style id="site-horizon">${css}</style><script>${AFTER}</script><script>${COLLECT}</script>` + html.slice(end);
  out = out.replace('<base target="_top">', '<base target="_blank">'); // links open in a new tab instead of replacing the site
  return out;
}

async function copyGet() { try { const c = await caches.open(COPY); const r = await c.match('/hub-page'); return r ? await r.text() : null; } catch (e) { return null; } }
async function copyPut(html) { try { const c = await caches.open(COPY); await c.put('/hub-page', new Response(html, { headers: { 'Content-Type': 'text/html' } })); } catch (e) {} }

let opening = false;
function paint(html, css) {
  const box = $('opening');
  frame.addEventListener('load', () => { box.hidden = true; frame.hidden = false; loadedAt = Date.now(); }, { once: true });
  frame.srcdoc = build(html, css);
}
async function openHub(fresh = false) {
  if (opening) return; opening = true;
  const box = $('opening'); box.hidden = mode === 'dash'; $('dash').hidden = mode !== 'dash'; box.classList.add('busy'); frame.hidden = true;
  $('open-step').textContent = 'Opening'; $('open-note').textContent = 'Asking Google for the Hub…'; $('open-actions').hidden = true;
  resetHealth();
  try {
    const [copy, css] = await Promise.all([fresh ? null : copyGet(), loadSkin()]);
    if (copy) {
      paint(copy, css); // at once from this device; a newer page (after a Hub update) is fetched behind it for next time
      edge('/hub/page').then((p) => { if (p.html && p.html !== copy) copyPut(p.html); }).catch((err) => { if (err.status === 401) signedOut(); });
    } else {
      const page = await edge('/hub/page' + (fresh ? '?fresh=1' : ''));
      paint(page.html, css);
      copyPut(page.html);
    }
  } catch (err) {
    if (err.status === 401) { opening = false; signedOut(); return; }
    box.classList.remove('busy'); box.hidden = false; $('dash').hidden = true;
    $('open-step').textContent = 'Not opened';
    $('open-note').textContent = err.message;
    $('open-actions').hidden = false;
  }
  opening = false;
}
$('retry').addEventListener('click', () => openHub(true));

/* ---------- health light: every call to Google and every error in the page, for this visit ---------- */
const H = { calls: 0, done: 0, fails: [], errors: [], fns: {} };
function resetHealth() { H.calls = 0; H.done = 0; H.fails = []; H.errors = []; H.fns = {}; drawHealth(); }
const secs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function drawHealth() {
  const b = $('health'); if (!b) return;
  const bad = H.fails.length + H.errors.length, busy = H.calls - H.done;
  b.dataset.state = bad ? 'bad' : busy ? 'busy' : H.done ? 'ok' : 'idle';
  $('health-n').textContent = bad ? String(bad) : '';
  b.setAttribute('aria-label', bad ? `${bad} problem${bad > 1 ? 's' : ''} so far. Show details` : `All ${H.done} calls to Google worked. Show details`);
  if (!$('health-panel').hidden) fillHealth();
}
function fillHealth() {
  const p = $('health-panel');
  const list = Object.entries(H.fns).sort((a, b) => b[1].max - a[1].max);
  const busy = H.calls - H.done;
  const head = H.fails.length || H.errors.length
    ? `<p class="hp-sum bad">${H.fails.length ? `${H.fails.length} of ${H.calls} calls failed` : `All ${H.done} calls worked`}${H.errors.length ? `${H.fails.length ? ',' : ', but'} ${H.errors.length} error${H.errors.length > 1 ? 's' : ''} in the page` : ''}.</p>`
    : `<p class="hp-sum">${H.done ? `All ${H.done} calls to Google worked` : 'No calls yet'}${busy ? `, ${busy} still waiting` : ''}.</p>`;
  const fails = H.fails.map((f) => `<li class="bad"><b>${escHtml(f.fn)}</b><span>${escHtml(f.error)}</span></li>`).join('');
  const errs = H.errors.map((m) => `<li class="bad"><b>Page</b><span>${escHtml(m)}</span></li>`).join('');
  const rows = list.slice(0, 40).map(([fn, s]) => `<li><b>${escHtml(fn)}</b><span>${s.n}× · ${secs(s.total / s.n)}${s.n > 1 ? ` (slowest ${secs(s.max)})` : ''}${s.google ? ` · Google ${secs(s.google / s.n)}` : ''}${s.fail ? ` · ${s.fail} failed` : ''}</span></li>`).join('');
  p.innerHTML = `${head}${fails || errs ? `<ul class="hp-list">${fails}${errs}</ul>` : ''}${rows ? `<p class="hp-h">Each call, slowest first</p><ul class="hp-list">${rows}</ul>` : ''}<p class="hp-foot">Only this visit, only on this device. The Hub's timed jobs run on Google and are not affected by this page.</p>`;
}
function closeHealth() { const p = $('health-panel'); if (p) p.hidden = true; $('health')?.setAttribute('aria-expanded', 'false'); }
$('health').addEventListener('click', (e) => {
  e.stopPropagation();
  const p = $('health-panel'), open = p.hidden;
  p.hidden = !open; $('health').setAttribute('aria-expanded', String(open));
  if (open) fillHealth();
});
document.addEventListener('click', (e) => { if (!$('health-panel').hidden && !e.target.closest('#health-panel')) closeHealth(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHealth(); });

/* ---------- the frame's messages: its calls to the Hub's script, its saved notes, its errors ---------- */
function tell(m) { if (frame.contentWindow && !frame.hidden) frame.contentWindow.postMessage(m, '*'); }
addEventListener('message', async (e) => {
  if (!frame.contentWindow || e.source !== frame.contentWindow) return; // only our own frame
  const d = e.data || {};
  if ((d.t === 'ls' || d.t === 'ss') && typeof d.k === 'string' && d.k.length < 200) {
    if (d.t === 'ls') keep(LS + d.k, typeof d.v === 'string' ? d.v : null); else keepVisit(SS + d.k, typeof d.v === 'string' ? d.v : null);
    return;
  }
  if (d.t === 'state' && typeof d.s === 'string' && d.s.length < 200_000) { try { gotState(JSON.parse(d.s)); } catch (x) {} return; }
  if (d.t === 'err') { const m = String(d.m).slice(0, 300); console.warn('Hub page:', m); if (H.errors.length < 20) H.errors.push(m); drawHealth(); return; }
  if (d.t !== 'run' || typeof d.fn !== 'string') return;
  const reply = (m) => { try { e.source.postMessage({ t: 'ret', id: d.id, ...m }, '*'); } catch (x) {} };
  const s = (H.fns[d.fn] = H.fns[d.fn] || { n: 0, total: 0, max: 0, google: 0, fail: 0 });
  const t0 = performance.now(); H.calls++; drawHealth();
  let fail = null;
  try {
    const out = await edge('/hub/run', { method: 'POST', body: JSON.stringify({ fn: d.fn, args: Array.isArray(d.args) ? d.args : [] }) });
    if (typeof out.ms === 'number') s.google += out.ms;
    if (out.ok) reply({ ok: true, value: out.value }); else { fail = out.error || 'The Hub could not do that.'; reply({ ok: false, error: fail }); }
  } catch (err) {
    fail = err.message; reply({ ok: false, error: fail });
    if (err.status === 401) signedOut();
  }
  const ms = performance.now() - t0;
  s.n++; s.total += ms; s.max = Math.max(s.max, ms); H.done++;
  if (fail) { s.fail++; if (H.fails.length < 30) H.fails.push({ fn: d.fn, error: fail }); }
  drawHealth();
});

/* ---------- the dashboard: live tiles over the Hub; a tap opens that place in the Hub ---------- */
let mode = 'dash';
let S = null;            // the last reading of the Hub's page
let readAt = 0;          // when it last changed
let loadedAt = 0;        // when the frame finished loading
let lastView = '';
const seen = {};         // the numbers last shown, so a change can bump
const USE = 'hubdash.use';
const use = (() => { try { return JSON.parse(recall(USE) || '{}') || {}; } catch (e) { return {}; } })();
function used(v) { if (!v) return; use[v] = (use[v] || 0) + 1; keep(USE, JSON.stringify(use)); }
function setMode(m) {
  const was = mode; mode = m; $('app').dataset.mode = m;
  $('modes').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('dash').hidden = m !== 'dash';
  if (m === 'dash') {
    const failed = !$('open-actions').hidden; // the Hub did not open: its message shows instead
    $('opening').hidden = !failed; $('dash').hidden = failed;
    // back on the dashboard: the Hub's list goes back to what needs you, so "Next up" is that
    if (was === 'hub' && S && S.stages.some((x) => x.on && x.k)) tell({ t: 'stage', k: '' });
    drawDash();
  } else $('opening').hidden = !frame.hidden;
}
$('modes').addEventListener('click', (e) => { const b = e.target.closest('button[data-mode]'); if (b) setMode(b.dataset.mode); });
function toHub(msg) { setMode('hub'); if (msg) tell(msg); }
function gotState(s) {
  S = s; readAt = Date.now();
  const on = (s.nav || []).find((n) => n.on);
  if (on && on.v !== lastView) { if (mode === 'hub' && lastView) used(on.v); lastView = on.v; }
  if (mode === 'dash') drawDash();
}
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const hhmm = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function number(el, key, value) {
  el.textContent = value;
  if (seen[key] !== undefined && seen[key] !== value && !still.matches) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  seen[key] = value;
}
function drawDash() {
  $('d-hello').textContent = hello();
  const ready = S && S.stages && S.stages.length;
  $('d-live').textContent = !S ? 'Reading the Hub…' : (S.loading && !ready) ? 'Reading the jobs…' : `Live · ${hhmm(readAt)}`;
  $('dash').classList.toggle('waiting', !ready);
  // if the Hub opened on another screen, its board is read from Workflow (once, a few seconds after it loaded)
  if (S && !ready && !S.loading && loadedAt && Date.now() - loadedAt > 2500 && !drawDash.asked) { drawDash.asked = true; tell({ t: 'go', v: 'wf' }); }
  const pc = $('d-pc'); pc.hidden = !(S && S.pc && S.pc.text); if (!pc.hidden) { pc.textContent = S.pc.text; pc.classList.toggle('off', !!S.pc.off); }
  const al = $('d-alert'); al.hidden = !(S && S.pom); if (!al.hidden) al.textContent = S.pom;
  // the stage tiles: number, name, late and yours; the ones with late work breathe
  const box = $('d-stages');
  if (!ready) { if (!box.querySelector('.ghost')) box.innerHTML = Array.from({ length: 8 }, () => '<div class="tile ghost"></div>').join(''); }
  else {
    const keys = S.stages.map((x) => x.k).join('|');
    if (box.dataset.keys !== keys) {
      box.dataset.keys = keys;
      box.innerHTML = S.stages.map((x, i) => `<button type="button" class="tile${x.k ? '' : ' first'}" data-k="${escHtml(x.k)}" style="--i:${i}"><span class="n"></span><span class="l"></span><span class="chips"></span></button>`).join('');
    }
    S.stages.forEach((x) => {
      const b = box.querySelector(`.tile[data-k="${CSS.escape(x.k)}"]`); if (!b) return;
      number(b.querySelector('.n'), 'stage:' + x.k, x.n);
      b.querySelector('.l').textContent = x.l; b.title = x.hint || '';
      b.querySelector('.chips').innerHTML = (x.late ? `<span class="late">${escHtml(x.late)}</span>` : '') + (x.you ? `<span class="you">${escHtml(x.you)}</span>` : '');
      b.classList.toggle('hot', !!x.late); b.classList.toggle('zero', x.n === '0');
      b.setAttribute('aria-label', [x.n, x.l, x.late, x.you].filter(Boolean).join(', '));
    });
  }
  // the next jobs, with the Hub's own buttons
  $('d-rows-h').textContent = (S && S.rowsOf) || 'Next up';
  $('d-rows-n').textContent = S && S.total > (S.rows || []).length ? `${S.rows.length} of ${S.total}` : '';
  $('d-rows').innerHTML = !ready ? '<div class="row-card ghost"></div><div class="row-card ghost"></div>' : !S.rows.length ? '<p class="soft d-none">Nothing waiting here.</p>' : S.rows.map((r) => `
    <article class="row-card${r.late ? ' late' : ''}" data-k="${escHtml(r.k)}">
      <button type="button" class="rc-title" data-row="1">${escHtml(r.title)}</button>
      ${r.sub ? `<p class="rc-sub">${escHtml(r.sub)}</p>` : ''}
      ${r.note ? `<p class="rc-note">${escHtml(r.note)}</p>` : ''}
      <div class="rc-foot">${r.days ? `<span class="rc-days">${escHtml(r.days)} d</span>` : ''}${r.acts.map((a) => `<button type="button" class="btn${a.main ? ' primary' : ''}" data-act="${a.i}">${escHtml(a.label)}</button>`).join('')}</div>
    </article>`).join('');
  // shortcuts: the screens he opens most on this device first, then the Hub's own order
  const nav = S ? (S.nav || []).filter((n) => n.label && n.shown) : [];
  const order = nav.map((n, i) => ({ n, i })).sort((a, b) => (use[b.n.v] || 0) - (use[a.n.v] || 0) || a.i - b.i).map((x) => x.n);
  const word = (n, i) => `<button type="button" class="d-word" data-v="${escHtml(n.v)}"><small>${String(i + 1).padStart(2, '0')}</small><span>${escHtml(n.label)}</span>${n.badge ? `<b>${escHtml(n.badge)}</b>` : ''}${n.hint ? `<em>${escHtml(n.hint)}</em>` : ''}</button>`;
  $('d-nav').innerHTML = order.slice(0, 6).map(word).join('') || '<p class="soft d-none">The Hub\'s screens show here once it has opened.</p>';
  $('d-all').innerHTML = nav.map((n) => `<button type="button" class="d-pill" data-v="${escHtml(n.v)}">${escHtml(n.label)}${n.badge ? ` <b>${escHtml(n.badge)}</b>` : ''}</button>`).join('');
}
$('dash').addEventListener('click', (e) => {
  const t = e.target;
  const st = t.closest('.tile[data-k]'); if (st && !st.classList.contains('ghost')) { toHub({ t: 'stage', k: st.dataset.k }); return; }
  const card = t.closest('.row-card[data-k]');
  if (card && t.closest('[data-act]')) { toHub({ t: 'act', k: card.dataset.k, i: Number(t.closest('[data-act]').dataset.act) }); return; }
  if (card && t.closest('[data-row]')) { toHub({ t: 'row', k: card.dataset.k }); return; }
  const v = t.closest('[data-v]'); if (v) { used(v.dataset.v); toHub({ t: 'go', v: v.dataset.v }); return; }
  if (t.closest('#d-alert')) toHub({ t: 'pom' });
});
setInterval(() => { if (mode === 'dash' && !document.hidden && S) $('d-live').textContent = `Live · ${hhmm(readAt)}`; if (mode === 'dash' && !document.hidden && S && !(S.stages || []).length) drawDash(); }, 30000);

/* ---------- start: straight to the Hub (a signed-out device is told so by the first answer) ---------- */
if (!token) show(false); else show(true);
