// The Hub at ibadhasan.com/hub (Dec 2026, his ask): his work web app, shown inside the site in the Horizon look.
// This file is public, so it holds nothing about the Hub itself. After the Hub's own sign-in (separate from The Lair's;
// changed in Settings) the helper hands over the Hub's page, which is shown in a locked-down frame: it cannot see this
// site's storage or sign-ins. Its calls to its script (google.script.run) come out here as messages, and go through the
// helper (api.ibadhasan.com/hub/run) to the Hub's private entrance on Google (SiteBridge.gs in the work repo).
// The Hub on Google is not changed by any of this; its look here comes from css/hub-skin.css.
// Speed: the last copy of the Hub's page is kept on the device (Cache Storage 'hub-v1') and opens at once; a newer one
// is fetched behind it for next time. The health light in the bar shows whether every call to Google worked.
import './horizon-fx.js?v=6'; // the grid behind the page (no bubble here)
import { initMail } from './hub-mail.js?v=4'; // the Inbox, laid out like Outlook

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
  $('gate').hidden = signedIn; $('app').hidden = !signedIn; $('signout').hidden = !signedIn; $('health').hidden = !signedIn; $('find').hidden = !signedIn;
  if (!signedIn) closeSearch(); $('modes').hidden = !signedIn;
  if (signedIn) { S = null; setMode(recall(MODE) === 'mail' ? 'mail' : 'dash'); } else mailView.hide();
  if (signedIn) openHub(); else { frame.hidden = true; frame.srcdoc = ''; closeHealth(); $('user').focus(); }
}
// signed out by the helper (a new Hub password, a reset): the device copies go too, as with the Sign out button (Dec 2026)
function signedOut() { token = null; keep(KEY, null); forget(); show(false); $('error').textContent = 'Signed out. Sign in again to carry on.'; }
async function forget() { // on signing out: the page copy and the Hub's saved notes leave this device
  try { await caches.delete(COPY); } catch (e) {}
  keep('hubsearch.recent', null); keep(MODE, null); keep('hubdash.hist', null); keep('hubdash.use', null); mailView.reset();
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
    fetch('/css/hub-skin.css?v=4').then((r) => (r.ok ? r.text() : '')).catch(() => ''),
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
  function typeIn(id, v) { var i = document.getElementById(id); if (i && i.value !== v) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } }
  function wf(then) { var n = q('.nav-item[data-view="wf"]'); if (n && !n.classList.contains('active')) n.click(); until(function () { return q('#wf-root .wf-board'); }, then); }
  addEventListener('message', function (e) {
    if (e.source !== parent) return; var d = e.data || {}, k = CSS.escape(String(d.k || ''));
    if (d.t === 'go') click(q('.nav-item[data-view="' + CSS.escape(String(d.v)) + '"]'));
    else if (d.t === 'stage') wf(function () { typeIn('wf-q', ''); click(q('#wf-root .wf-st[data-wfst="' + k + '"]')); });
    else if (d.t === 'find') wf(function () { // Quick search: that stage, its search box, then light the row
      var st = q('#wf-root .wf-st[data-wfst="' + CSS.escape(String(d.stage || '')) + '"]'); if (st && !st.classList.contains('on')) st.click();
      typeIn('wf-q', String(d.q || ''));
      setTimeout(function () { until(function () { return q('#wf-root .wf-row[data-k="' + k + '"]'); }, function (r) {
        r.scrollIntoView({ block: 'center' }); r.classList.add('site-hit'); setTimeout(function () { r.classList.remove('site-hit'); }, 2600);
      }); }, 260);
    });
    else if (d.t === 'hubfind') { var w = q('#vf-wrap'), b = document.getElementById('vf-q'); if (b) { if (w) w.classList.add('open'); b.focus(); typeIn('vf-q', String(d.q || '')); } }
    else if (d.t === 'row' || d.t === 'act') wf(function () { until(function () { return q('#wf-root .wf-row[data-k="' + k + '"]'); }, function (r) { click(d.t === 'row' ? r.querySelector('[data-wfopen]') : r.querySelectorAll('.wf-acts button, .wf-acts a')[d.i | 0]); }); });
    else if (d.t === 'pom') wf(function () { click(q('#wf-root [data-wfpom]')); });
    else if (d.t === 'refresh') wf(function () { click(document.getElementById('wf-refresh')); });
    // Dec 2026: a button on an e-mail in the Inbox continues on the Hub's own page: one of its functions, named by the add-on
    // (a dotted name on this page's window, e.g. an object's open function), called once it is there
    else if (d.t === 'call' && /^[A-Za-z_$][\\w$]*(\\.[A-Za-z_$][\\w$]*)*$/.test(String(d.path || ''))) {
      var find = function () { var f = window, p = String(d.path).split('.'), o = null; for (var i = 0; i < p.length; i++) { o = f; f = f ? f[p[i]] : null; } return typeof f === 'function' ? [o, f] : null; };
      until(find, function (x) { x[1].apply(x[0], Array.isArray(d.args) ? d.args : []); });
    }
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
  const box = $('opening'); box.hidden = mode !== 'hub'; $('dash').hidden = mode !== 'dash'; box.classList.add('busy'); frame.hidden = true;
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
    box.classList.remove('busy'); box.hidden = mode === 'mail'; $('dash').hidden = true; // the Inbox works without the Hub's page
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
  const out = await hubCall(d.fn, Array.isArray(d.args) ? d.args : []);
  try { e.source.postMessage({ t: 'ret', id: d.id, ...out }, '*'); } catch (x) {}
});
const watched = new Set(), heard = {};
async function hubCall(fn, args = []) {
  const s = (H.fns[fn] = H.fns[fn] || { n: 0, total: 0, max: 0, google: 0, fail: 0 });
  const t0 = performance.now(); H.calls++; drawHealth();
  let res;
  try {
    const out = await edge('/hub/run', { method: 'POST', body: JSON.stringify({ fn, args }) });
    if (typeof out.ms === 'number') s.google += out.ms;
    res = out.ok ? { ok: true, value: out.value } : { ok: false, error: out.error || 'The Hub could not do that.' };
    if (out.ok && watched.has(fn)) heard[fn] = { at: Date.now(), value: out.value }; // the dashboard's cards reuse what the Hub page already asked for
  } catch (err) {
    res = { ok: false, error: err.message };
    if (err.status === 401) signedOut();
  }
  const ms = performance.now() - t0;
  s.n++; s.total += ms; s.max = Math.max(s.max, ms); H.done++;
  if (!res.ok) { s.fail++; if (H.fails.length < 30) H.fails.push({ fn, error: res.error }); }
  drawHealth();
  return res;
}

/* ---------- the dashboard (his ask, Dec 2026; look after his reference pictures) ----------
   Read from the Hub's own page in the frame (COLLECT above) and from the copy of its Workflow data the page keeps (hubls:),
   plus live cards for the Hub's scripts. What those cards say comes from a small add-on the helper hands over after sign-in
   (/hub/addon, kept in the private lair-edge repo), because this public file must not hold anything about the Hub. A tap
   anywhere opens that place in the Hub. */
let mode = 'dash';
const MODE = 'hub.mode'; // Dashboard or Inbox: the one he used last opens first on this device
let S = null;            // the last reading of the Hub's page
let readAt = 0;          // when it last changed
let loadedAt = 0;        // when the frame finished loading
let lastView = '';
const seen = {};         // numbers last shown, so a change can bump
const USE = 'hubdash.use', HIST = 'hubdash.hist';
const use = (() => { try { return JSON.parse(recall(USE) || '{}') || {}; } catch (e) { return {}; } })();
function used(v) { if (!v) return; use[v] = (use[v] || 0) + 1; keep(USE, JSON.stringify(use)); }
const svgNS = 'http://www.w3.org/2000/svg';

// sliding switches: the pill glides under the chosen button
function seg(nav, value, attr) {
  let on = null;
  nav.querySelectorAll('button').forEach((b) => { const yes = b.dataset[attr] === value; b.setAttribute('aria-pressed', String(yes)); if (yes) on = b; });
  const pill = nav.querySelector('.seg-pill'); if (!pill || !on) return;
  pill.style.width = on.offsetWidth + 'px'; pill.style.transform = `translateX(${on.offsetLeft}px)`;
}
addEventListener('resize', () => { seg($('modes'), mode, 'mode'); seg($('d-chart-seg'), chartView, 'c'); clearTimeout(seg.t); seg.t = setTimeout(() => { if (mode === 'dash') drawChart(figures()); }, 200); });

function setMode(m) {
  const was = mode; mode = m; $('app').dataset.mode = m;
  seg($('modes'), m, 'mode');
  if (m !== 'hub') keep(MODE, m);
  if (m === 'mail') { $('dash').hidden = true; $('opening').hidden = true; mailView.show(); return; }
  mailView.hide();
  if (m === 'dash') {
    const failed = !$('open-actions').hidden; // the Hub did not open: its message shows instead
    $('opening').hidden = !failed; $('dash').hidden = failed;
    if (was === 'hub' && S && S.stages.some((x) => x.on && x.k)) tell({ t: 'stage', k: '' }); // the Hub's list back to "needs you"
    drawDash(); pulse();
  } else { $('dash').hidden = true; $('opening').hidden = !frame.hidden; }
}
$('modes').addEventListener('click', (e) => { const b = e.target.closest('button[data-mode]'); if (b) setMode(b.dataset.mode); });
function toHub(msg) { setMode('hub'); if (msg) tell(msg); }
function gotState(st) {
  S = st; readAt = Date.now();
  const on = (st.nav || []).find((n) => n.on);
  if (on && on.v !== lastView) { if (mode === 'hub' && lastView) used(on.v); lastView = on.v; }
  if (mode === 'dash') drawDash();
}
// the Hub page's own copy of its Workflow data (it keeps it to open fast; it comes to this site's storage under hubls:)
function wfCopy() { try { const c = JSON.parse(recall(LS + 'vwWfCopy1') || 'null'); return c && c.d && Array.isArray(c.d.jobs) ? c.d : null; } catch (e) { return null; } }
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const hhmm = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function number(el, key, value) {
  if (el.textContent !== String(value)) el.textContent = value;
  if (seen[key] !== undefined && seen[key] !== String(value) && !still.matches) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  seen[key] = String(value);
}
function figures() {
  const d = wfCopy(); const ready = S && S.stages && S.stages.length;
  const youTile = ready ? S.stages.find((x) => !x.k) : null;
  const jobs = d ? d.jobs : [];
  const open = d ? (Number(d.open) || jobs.length) : 0;
  const late = jobs.filter((j) => j.late).length;
  return { d, ready, you: youTile ? Number(youTile.n) || 0 : 0, open, late, onTime: open ? Math.round(100 * (1 - late / open)) : null };
}
// one point a day on this device, for the small trend lines
function history(fig) {
  let h = {}; try { h = JSON.parse(recall(HIST) || '{}') || {}; } catch (e) {}
  if (fig.ready && fig.d) {
    const day = new Date().toISOString().slice(0, 10);
    h[day] = { you: fig.you, late: fig.late, open: fig.open, on: fig.onTime };
    const days = Object.keys(h).sort(); while (days.length > 30) delete h[days.shift()];
    keep(HIST, JSON.stringify(h));
  }
  return Object.keys(h).sort().map((k) => h[k]);
}
function sparkPath(vals, w = 120, h = 40) {
  const v = vals.filter((x) => typeof x === 'number'); if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => [(i / (v.length - 1)) * w, h - 4 - ((x - lo) / span) * (h - 8)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return { line, area: line + ` L${w} ${h} L0 ${h} Z` };
}

function drawDial(pct) {
  const box = $('d-dial');
  if (!box.firstChild) {
    // a 270° dial, like a dimmer: ticks every 10%, the arc and a glowing knob
    const r = 80, c = 100, start = 135, sweep = 270;
    const pt = (deg, rr) => [c + rr * Math.cos((deg * Math.PI) / 180), c + rr * Math.sin((deg * Math.PI) / 180)];
    const [x1, y1] = pt(start, r), [x2, y2] = pt(start + sweep, r);
    const arcD = `M${x1} ${y1} A${r} ${r} 0 1 1 ${x2} ${y2}`;
    let ticks = '';
    for (let i = 0; i <= 10; i++) { const a = start + (sweep * i) / 10; const [a1, b1] = pt(a, r + 9), [a2, b2] = pt(a, r + 14), [tx, ty] = pt(a, r + 24); ticks += `<line class="tick" x1="${a1}" y1="${b1}" x2="${a2}" y2="${b2}"/>` + (i % 2 ? '' : `<text x="${tx}" y="${ty + 3}" text-anchor="middle">${i * 10}</text>`); }
    box.innerHTML = `<svg viewBox="0 0 200 200">${ticks}<path class="track" d="${arcD}"/><path class="arc" d="${arcD}" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/><g class="knob-g"><circle class="knob" cx="${x1}" cy="${y1}" r="6"/></g></svg><div class="dial-c"><b>–</b><small>on time</small></div>`;
    box.dataset.c = c; box.dataset.r = r;
  }
  const arc = box.querySelector('.arc'), knob = box.querySelector('.knob');
  const p = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  requestAnimationFrame(() => {
    arc.setAttribute('stroke-dashoffset', String(100 - p));
    knob.style.transformOrigin = '100px 100px'; knob.style.transform = `rotate(${(270 * p) / 100}deg)`;
  });
  number(box.querySelector('b'), 'dial', pct === null ? '–' : pct + '%');
}

function drawKpis(fig, hist) {
  const series = (k) => hist.map((x) => x[k]);
  const delta = (k) => { const v = series(k).filter((x) => typeof x === 'number'); return v.length > 1 ? v[v.length - 1] - v[v.length - 2] : null; };
  const base = [
    { k: 'you', label: 'Needs you', n: fig.ready ? fig.you : '–', d: delta('you') },
    { k: 'late', label: 'Late', n: fig.d ? fig.late : '–', d: delta('late') },
    { k: 'open', label: 'Open jobs', n: fig.d ? fig.open : '–', d: delta('open') },
    { k: 'on', label: 'On time', n: fig.onTime === null ? '–' : fig.onTime + '%', d: delta('on'), good: true },
  ];
  const list = [...(addonOut.kpis || []).map((x) => ({ ...x, k: 'x:' + x.label })), ...base].slice(0, 4);
  const box = $('d-kpis');
  if (box.dataset.keys !== list.map((x) => x.k).join('|')) {
    box.dataset.keys = list.map((x) => x.k).join('|');
    box.innerHTML = list.map((x, i) => `<article class="cx kpi-x span-3${x.good ? ' good' : ''}" style="--d:${2 + i}" data-k="${escHtml(x.k)}"><div class="k-h">${escHtml(x.label)}</div><span class="k-n"></span><span class="k-d"></span><svg class="spark" viewBox="0 0 120 40" preserveAspectRatio="none"></svg></article>`).join('');
  }
  list.forEach((x) => {
    const el = box.querySelector(`[data-k="${CSS.escape(x.k)}"]`); if (!el) return;
    number(el.querySelector('.k-n'), 'kpi:' + x.k, x.n);
    const dd = el.querySelector('.k-d');
    const d = typeof x.d === 'number' ? x.d : null;
    dd.textContent = x.sub || (d === null ? 'since yesterday: –' : d === 0 ? 'same as yesterday' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} since yesterday`);
    dd.className = 'k-d' + (d > 0 ? ' up' : d < 0 ? ' down' : '');
    const sp = sparkPath(x.spark || series(x.k));
    const svg = el.querySelector('.spark');
    const key = sp ? sp.line : '';
    if (svg.dataset.p !== key) { svg.dataset.p = key; svg.innerHTML = sp ? `<path class="a" d="${sp.area}"/><path class="l" d="${sp.line}"/>` : ''; }
  });
}

let chartView = 'stage';
$('d-chart-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (!b) return; chartView = b.dataset.c; seg($('d-chart-seg'), chartView, 'c'); $('d-chart').dataset.sig = ''; drawChart(figures()); });
function drawChart(fig) {
  let cols = [];
  if (chartView === 'stage') {
    $('d-chart-h').textContent = 'Jobs by stage';
    cols = (S && S.stages ? S.stages.filter((x) => x.k) : []).map((x) => ({ label: x.l, v: Number(x.n) || 0, late: parseInt(x.late, 10) || 0, k: x.k }));
  } else {
    $('d-chart-h').textContent = 'Days waiting';
    const buckets = [['0–2', 0, 2], ['3–6', 3, 6], ['1–2 wk', 7, 13], ['2–4 wk', 14, 29], ['1–2 mo', 30, 59], ['2 mo+', 60, 1e9]];
    const jobs = fig.d ? fig.d.jobs : [];
    cols = buckets.map(([label, lo, hi]) => { const inB = jobs.filter((j) => typeof j.days === 'number' && j.days >= lo && j.days <= hi); return { label, v: inB.length, late: inB.filter((j) => j.late).length }; });
  }
  const box = $('d-chart');
  const W = Math.max(260, Math.round(box.clientWidth || 400)), Hh = Math.max(170, Math.min(300, Math.round(box.clientHeight || 170)));
  const sig = chartView + W + 'x' + Hh + JSON.stringify(cols);
  if (box.dataset.sig === sig) return;
  const shape = chartView + W + 'x' + Hh + cols.length;       // the same chart with new numbers: the bars do not grow again
  box.classList.toggle('settled', box.dataset.shape === shape); box.dataset.shape = shape;
  box.dataset.sig = sig;
  if (!cols.length) { box.innerHTML = '<div class="cx-ghost" style="min-height:190px;border-radius:14px"></div>'; return; }
  const top = 16, bottom = 28, max = Math.max(1, ...cols.map((c) => c.v));
  const bw = W / cols.length, gap = Math.min(10, bw * 0.28);
  let g = '';
  for (let i = 1; i <= 3; i++) { const y = top + ((Hh - top - bottom) * i) / 3; g += `<line class="gl" x1="0" x2="${W}" y1="${y}" y2="${y}"/>`; }
  cols.forEach((c, i) => {
    const x = i * bw + gap / 2, w = bw - gap, full = Hh - top - bottom;
    const h = (c.v / max) * full, hl = (c.late / max) * full, y = Hh - bottom - h;
    const fit = Math.max(3, Math.floor(w / 6.2)); const short = c.label.length > fit ? c.label.slice(0, fit - 1) + '…' : c.label;
    g += `<g class="col" data-k="${escHtml(c.k || '')}" style="--i:${i}"><title>${escHtml(c.label)}: ${c.v}${c.late ? `, ${c.late} late` : ''}</title>` +
      `<rect class="bar-bg" x="${x}" y="${top}" width="${w}" height="${full}" rx="5"/>` +
      (h ? `<rect class="bar" x="${x}" y="${y}" width="${w}" height="${h}" rx="5" style="animation-delay:${i * 50}ms"/>` : '') +
      (hl ? `<rect class="bar late" x="${x}" y="${Hh - bottom - hl}" width="${w}" height="${hl}" rx="5" style="animation-delay:${i * 50 + 120}ms"/>` : '') +
      `<text class="v" x="${x + w / 2}" y="${Math.max(top + 10, y - 5)}" text-anchor="middle">${c.v}</text>` +
      `<text x="${x + w / 2}" y="${Hh - 10}" text-anchor="middle">${escHtml(short)}</text></g>`;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="${escHtml($('d-chart-h').textContent)}">${g}</svg>`;
}
$('d-chart').addEventListener('click', (e) => { const c = e.target.closest('g.col[data-k]'); if (c && c.dataset.k) toHub({ t: 'stage', k: c.dataset.k }); });

// live script cards: drawn from what the add-on says (generic fields only)
let addonOut = { cards: [], kpis: [] };
function drawMachines() {
  const box = $('d-machines'); const cards = addonOut.cards || [];
  if (!cards.length) { if (!addonOut.done) return; box.hidden = !S || !S.pc; if (!box.hidden) box.innerHTML = machineHtml({ id: 'pc', title: 'Hub jobs', state: S.pc.off ? 'bad' : 'ok', stateText: S.pc.off ? 'Off' : 'Running', now: S.pc.text }, 0); return; }
  box.hidden = false;
  const sig = JSON.stringify(cards);
  if (box.dataset.sig === sig) return;
  const before = box.dataset.sig ? JSON.parse(box.dataset.sig) : [];
  box.classList.toggle('settled', !!box.dataset.sig);   // only the first drawing slides in; later ones change in place
  box.dataset.sig = sig;
  box.innerHTML = cards.slice(0, 4).map((c, i) => machineHtml(c, i, before.find((b) => b.id === c.id))).join('');
}
function machineHtml(c, i, before) {
  const state = ['run', 'ok', 'idle', 'wait', 'bad'].includes(c.state) ? c.state : 'idle';
  const bump = before && String(before.n) !== String(c.n) && !still.matches ? ' bump' : '';
  return `<article class="cx machine ${state}" style="--d:${1 + i}" data-id="${escHtml(c.id || '')}" tabindex="0" role="button" aria-label="${escHtml([c.title, c.stateText, c.n, c.nLabel, c.now].filter((x) => x !== undefined && x !== '').join(', '))}">
    <div class="m-top"><b>${escHtml(c.title || '')}</b><i class="m-sw" aria-hidden="true"></i></div>
    ${c.sub ? `<p class="m-sub">${escHtml(c.sub)}</p>` : ''}
    <span class="m-state"><i></i>${escHtml(c.stateText || state)}</span>
    ${c.n !== undefined && c.n !== null ? `<div class="m-big"><span class="n${bump}">${escHtml(c.n)}</span><small>${escHtml(c.nLabel || '')}</small></div>` : ''}
    ${c.now ? `<p class="m-now">${escHtml(c.now)}</p>` : ''}
    ${(c.steps || []).length ? `<ol class="m-steps">${c.steps.map((st) => `<li class="${['done', 'on', 'bad'].includes(st.s) ? st.s : ''}"><span>${escHtml(st.label)}</span>${st.n !== undefined && st.n !== '' && st.n !== 0 ? `<em>${escHtml(st.n)}</em>` : ''}</li>`).join('')}</ol>` : ''}
    ${(c.log || []).length ? `<ul class="m-log">${c.log.slice(0, 3).map((l) => `<li class="${l.bad ? 'bad' : ''}"><time>${escHtml(l.t || '')}</time><span>${escHtml(l.text || '')}</span></li>`).join('')}</ul>` : ''}
  </article>`;
}
$('d-machines').addEventListener('click', (e) => { const m = e.target.closest('.machine[data-id]'); if (!m) return; const c = (addonOut.cards || []).find((x) => x.id === m.dataset.id); toHub(c && c.go ? c.go : { t: 'go', v: 'wf' }); });
$('d-machines').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.machine')) { e.preventDefault(); e.target.click(); } });

// the add-on: fetched once after sign-in; asked again every so often while the dashboard is in view
// A failed fetch is tried again after 30 s (Dec 2026: one network hiccup used to leave the Inbox "not available" until a reload).
let addon = null, addonTimer = 0, addonFailed = 0;
async function loadAddon() {
  if (addon) return addon;
  if (Date.now() - addonFailed < 30_000) return false;
  try {
    const res = await fetch(EDGE + '/hub/addon', { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) { signedOut(); return false; }
    if (!res.ok) throw new Error(String(res.status));
    const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
    addon = await import(url); URL.revokeObjectURL(url);
    (Array.isArray(addon.watch) ? addon.watch : []).forEach((fn) => watched.add(String(fn)));
  } catch (e) { addon = null; addonFailed = Date.now(); return false; }
  return addon;
}
const mailView = initMail({ run: (fn, args) => hubCall(fn, args), addon: loadAddon, esc: escHtml, toHub: (msg) => toHub(msg) });
async function pulse() {
  clearTimeout(addonTimer);
  if (mode !== 'dash' || document.hidden || !token) return;
  if (pulse.busy) return;                          // one at a time: a quick switch back and forth does not ask twice
  if (!pulse.first && !(loadedAt && Date.now() - loadedAt > 1500) && (pulse.waits = (pulse.waits || 0) + 1) <= 8) {
    loadAddon(); addonTimer = setTimeout(pulse, 600); return;   // the Hub page is still opening: it asks the same things itself
  }
  pulse.first = true; pulse.busy = true;
  try { await pulseNow(); } finally { pulse.busy = false; }
}
async function pulseNow() {
  const a = await loadAddon();
  if (!a || typeof a.live !== 'function') { addonOut = { cards: [], kpis: [], done: true }; drawMachines(); return; }
  try {
    const out = await a.live({ run: (fn, args) => hubCall(fn, args || []), seen: (fn) => heard[fn], state: S, wf: wfCopy() });
    if (out && typeof out === 'object') addonOut = { cards: Array.isArray(out.cards) ? out.cards : [], kpis: Array.isArray(out.kpis) ? out.kpis : [], done: true };
  } catch (e) { addonOut.done = true; }
  drawDash();
  const busy = (addonOut.cards || []).some((c) => c.busy || c.state === 'run');
  addonTimer = setTimeout(pulse, Math.max(8000, busy ? Number(a.busyEvery) || 10000 : Number(a.every) || 30000));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'dash') pulse(); });

function drawDash() {
  if (mode !== 'dash') return;
  const fig = figures();
  $('d-hello').textContent = hello();
  $('d-live').textContent = !S ? 'Reading the Hub…' : (S.loading && !fig.ready) ? 'Reading the jobs…' : `Live · ${hhmm(readAt)}`;
  $('dash').classList.toggle('waiting', !fig.ready);
  if (S && !fig.ready && !S.loading && loadedAt && Date.now() - loadedAt > 2500 && !drawDash.asked) { drawDash.asked = true; tell({ t: 'go', v: 'wf' }); }
  $('d-sub').textContent = fig.ready ? [fig.you ? `${fig.you} job${fig.you === 1 ? '' : 's'} waiting on you` : 'Nothing waiting on you', fig.d ? `${fig.open} open` : '', fig.late ? `${fig.late} late` : ''].filter(Boolean).join(' · ') : '';
  const pc = $('d-pc'); pc.hidden = !(S && S.pc && S.pc.text); if (!pc.hidden) { pc.lastChild.textContent = S.pc.text; pc.classList.toggle('off', !!S.pc.off); }
  const al = $('d-alert'); al.hidden = !(S && S.pom); if (!al.hidden) al.textContent = S.pom;
  seg($('d-chart-seg'), chartView, 'c');
  drawDial(fig.onTime);
  drawKpis(fig, history(fig));
  drawChart(fig);
  drawMachines();
  // stage tiles
  const box = $('d-stages');
  if (!fig.ready) { if (!box.querySelector('.ghost')) box.innerHTML = Array.from({ length: 8 }, () => '<div class="tile ghost"></div>').join(''); }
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
  const rowsSig = JSON.stringify(S ? S.rows : null) + fig.ready;
  if ($('d-rows').dataset.sig !== rowsSig) {
    $('d-rows').dataset.sig = rowsSig;
    $('d-rows').innerHTML = !fig.ready ? '<div class="row-card ghost"></div><div class="row-card ghost"></div>' : !S.rows.length ? '<p class="d-none">Nothing waiting here.</p>' : S.rows.map((r) => `
      <article class="row-card${r.late ? ' late' : ''}" data-k="${escHtml(r.k)}">
        <button type="button" class="rc-title" data-row="1">${escHtml(r.title)}</button>
        ${r.sub ? `<p class="rc-sub">${escHtml(r.sub)}</p>` : ''}
        ${r.note ? `<p class="rc-note">${escHtml(r.note)}</p>` : ''}
        <div class="rc-foot">${r.days ? `<span class="rc-days">${escHtml(r.days)} d</span>` : ''}${r.acts.map((a) => `<button type="button" class="btn${a.main ? ' primary' : ''}" data-act="${a.i}">${escHtml(a.label)}</button>`).join('')}</div>
      </article>`).join('');
  }
  // shortcuts: the screens he opens most on this device first, then the Hub's own order
  const nav = S ? (S.nav || []).filter((n) => n.label && n.shown) : [];
  const order = nav.map((n, i) => ({ n, i })).sort((a, b) => (use[b.n.v] || 0) - (use[a.n.v] || 0) || a.i - b.i).map((x) => x.n);
  const word = (n, i) => `<button type="button" class="d-word" data-v="${escHtml(n.v)}"><small>${String(i + 1).padStart(2, '0')}</small><span>${escHtml(n.label)}</span>${n.badge ? `<b>${escHtml(n.badge)}</b>` : ''}${n.hint ? `<em>${escHtml(n.hint)}</em>` : ''}</button>`;
  const navHtml = order.slice(0, 6).map(word).join('') || '<p class="d-none">The Hub\'s screens show here once it has opened.</p>';
  if ($('d-nav').innerHTML !== navHtml) $('d-nav').innerHTML = navHtml;
  const allHtml = nav.map((n) => `<button type="button" class="d-pill" data-v="${escHtml(n.v)}">${escHtml(n.label)}${n.badge ? ` <b>${escHtml(n.badge)}</b>` : ''}</button>`).join('');
  if ($('d-all').innerHTML !== allHtml) $('d-all').innerHTML = allHtml;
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

/* ---------- Quick search (his pick, Dec 2026) ----------
   The magnifier in the bar, the Search chip, Ctrl+K (Cmd+K) or / on the dashboard. Looks through the open jobs (the add-on's
   find(), from the Hub page's own copy of its jobs, so it answers at once, even before Google does), the Hub's screens and
   a few actions. A job opens its stage in the Hub with the row lit up; the last row hands the words to the Hub's own
   search (everything, also closed jobs). Matching: words in any order, the start of a word, numbers without their spaces
   or dashes, one wrong letter. Inside the Hub, Ctrl+K is the Hub's own search. */
const QR = 'hubsearch.recent';
let qsItems = [], qsSig = '', qsMore = '', qsHits = [], qsSel = 0, qsBack = null;
const norm = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tight = (s) => norm(s).replace(/ /g, '');
function oneOff(a, b) { // the same word with one letter wrong, missing or extra
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++e > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return e + (a.length - i) + (b.length - j) <= 1;
}
function prep(x) { // words kept ready for matching
  const t = norm(x.title), o = norm([x.words, x.sub, x.meta].join(' '));
  return { ...x, _t: ' ' + t, _o: ' ' + o, _w: [...new Set((t + ' ' + o).split(' ').filter((w) => w.length > 2))], _ids: (x.ids || []).map(tight).filter(Boolean) };
}
async function qsBuild() {
  const raw = recall(LS + 'vwWfCopy1') || '';
  const nav = S ? (S.nav || []).filter((n) => n.label && n.shown) : [];
  const sig = raw.length + ':' + raw.slice(-60) + ':' + nav.map((n) => n.v + n.badge).join();
  if (sig === qsSig && qsItems.length) return;
  qsSig = sig;
  const out = [];
  const a = await loadAddon();
  let found = null;
  try { found = a && typeof a.find === 'function' ? a.find({ wf: wfCopy(), state: S }) : null; } catch (e) { found = null; }
  if (found && Array.isArray(found.groups)) {
    found.groups.forEach((g) => (g.items || []).forEach((x) => out.push(prep({ ...x, kind: 'item', group: g.label || 'Results', suggestLabel: g.suggestLabel || '' }))));
    if (found.placeholder) $('qs-q').placeholder = found.placeholder;
  }
  qsMore = (found && found.more) || 'Everything the Hub knows';
  nav.forEach((n) => out.push(prep({ kind: 'screen', key: 'view:' + n.v, group: 'Screens', title: n.label, sub: n.hint, badge: n.badge, words: n.label + ' ' + n.hint + ' screen page', go: { t: 'go', v: n.v } })));
  [
    { key: 'do:light', title: 'Switch day / night', words: 'day night dark light theme lamp', run: () => $('lamp').click() },
    { key: 'do:refresh', title: 'Read the jobs again', words: 'refresh reload update read again', run: () => tell({ t: 'refresh' }) },
    { key: 'do:mail', title: 'Inbox', sub: 'E-mail, laid out like Outlook', words: 'inbox mail email e-mail outlook messages', run: () => setMode('mail') },
    { key: 'do:dash', title: 'Dashboard', sub: 'Back to the dashboard', words: 'dashboard home tiles', run: () => setMode('dash') },
    { key: 'do:out', title: 'Sign out of Horizon Hub', words: 'sign out log out lock', run: () => $('signout').click() },
  ].forEach((x) => out.push(prep({ ...x, kind: 'action', group: 'Do' })));
  qsItems = out;
}
function qsScore(x, toks, whole) {
  let s = 0;
  if (whole.length >= 3 && x._ids.length) {
    if (x._ids.some((id) => id === whole)) return 500;
    if (x._ids.some((id) => id.includes(whole))) s = 200;
  }
  if (s) return s + (x.late ? 3 : 0) + (x.you ? 2 : 0);
  for (const t of toks) {
    let best = 0;
    if (x._t.includes(' ' + t)) best = 30;
    else if (x._t.includes(t)) best = 18;
    else if (x._o.includes(' ' + t)) best = 14;
    else if (t.length >= 3 && x._ids.some((id) => id.includes(t))) best = 16;
    else if (x._o.includes(t)) best = 8;
    else if (t.length >= 4 && !/[0-9]/.test(t) && x._w.some((w) => oneOff(t, w) || (w.length > t.length && oneOff(t, w.slice(0, t.length))))) best = 5;
    if (!best) return 0;
    s += best;
  }
  return s + (x.late ? 3 : 0) + (x.you ? 2 : 0) + (x.kind === 'screen' ? 4 : 0);
}
function qsMark(text, toks) { // the typed words lit up in the title
  const low = String(text).toLowerCase(), marks = [];
  toks.forEach((t) => { if (t.length < 2) return; let i = low.indexOf(t); const w = low.search(new RegExp('(^|[^a-z0-9])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); if (w > -1) i = w + (/[a-z0-9]/.test(low[w]) ? 0 : 1); if (i > -1) marks.push([i, i + t.length]); });
  marks.sort((a, b) => a[0] - b[0]);
  let h = '', at = 0;
  marks.forEach(([a, b]) => { if (a < at) return; h += escHtml(text.slice(at, a)) + '<mark>' + escHtml(text.slice(a, b)) + '</mark>'; at = b; });
  return h + escHtml(text.slice(at));
}
function qsRecent() { try { return JSON.parse(recall(QR) || '[]') || []; } catch (e) { return []; } }
function qsDraw() {
  const text = $('qs-q').value, toks = norm(text).split(' ').filter(Boolean), whole = tight(text);
  const groups = [];
  if (!toks.length) {
    const by = new Map(qsItems.map((x) => [x.key, x]));
    const recent = qsRecent().map((k) => by.get(k)).filter(Boolean).slice(0, 5);
    if (recent.length) groups.push({ label: 'Recent', items: recent });
    const sug = qsItems.filter((x) => x.kind === 'item' && x.suggest > 0 && !recent.includes(x)).sort((a, b) => b.suggest - a.suggest);
    if (sug.length) groups.push({ label: sug[0].suggestLabel || 'Suggested', count: sug.length, items: sug.slice(0, 6) });
    const scr = qsItems.filter((x) => x.kind === 'screen' && !recent.includes(x)).sort((a, b) => (use[b.go.v] || 0) - (use[a.go.v] || 0)).slice(0, 4);
    if (scr.length) groups.push({ label: 'Screens', items: scr });
  } else {
    const hits = qsItems.map((x) => ({ x, s: qsScore(x, toks, whole) })).filter((h) => h.s > 0)
      .sort((a, b) => b.s - a.s || (b.x.suggest || 0) - (a.x.suggest || 0));
    const order = [];
    hits.forEach((h) => { let g = order.find((o) => o.label === h.x.group); if (!g) order.push((g = { label: h.x.group, items: [], count: 0 })); g.count++; g.items.push(h.x); });
    order.forEach((g) => { g.items = g.items.slice(0, g.label === 'Do' ? 3 : g.label === 'Screens' ? 5 : 12); groups.push(g); });
    if (text.trim().length >= 2) groups.push({ label: 'In the Hub', items: [{ kind: 'more', key: 'more', title: `Search everything for “${text.trim()}”`, sub: qsMore }] });
  }
  qsHits = groups.flatMap((g) => g.items); qsSel = 0;
  const jobsKnown = qsItems.some((x) => x.kind === 'item');
  let i = 0;
  const html = groups.map((g) => `<div class="qs-h" role="presentation">${escHtml(g.label)}${g.count > g.items.length ? `<small>${g.items.length} of ${g.count}</small>` : ''}</div>` + g.items.map((x) => {
    const n = i++;
    return `<button type="button" class="qs-r ${x.kind}${x.late ? ' late' : ''}" id="qs-o${n}" data-i="${n}" role="option" aria-selected="${n === 0}">` +
      `<span class="qs-t">${toks.length && x.kind !== 'more' ? qsMark(x.title, toks) : escHtml(x.title)}</span>` +
      (x.sub ? `<span class="qs-s">${escHtml(x.sub)}</span>` : '') +
      `<span class="qs-m">${x.late ? '<i class="late">late</i>' : ''}${x.you ? '<i class="you">you</i>' : ''}${x.meta ? `<i>${escHtml(x.meta)}</i>` : ''}${x.badge ? `<b>${escHtml(x.badge)}</b>` : ''}</span></button>`;
  }).join('')).join('');
  $('qs-list').innerHTML = html || `<p class="qs-none">${toks.length ? 'Nothing matches.' : jobsKnown ? 'Type a number or a few words.' : 'The jobs show here once the Hub has read them. Screens and the Hub’s own search work already.'}</p>`;
  qsMove(0);
}
function qsMove(to) {
  if (!qsHits.length) { $('qs-q').removeAttribute('aria-activedescendant'); return; }
  qsSel = (to + qsHits.length) % qsHits.length;
  $('qs-list').querySelectorAll('.qs-r').forEach((b, n) => { const on = n === qsSel; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); if (on) b.scrollIntoView({ block: 'nearest' }); });
  $('qs-q').setAttribute('aria-activedescendant', 'qs-o' + qsSel);
}
function qsPick(n) {
  const x = qsHits[n]; if (!x) return;
  const q = $('qs-q').value.trim();
  if (x.kind !== 'more' && x.kind !== 'action') keep(QR, JSON.stringify([x.key, ...qsRecent().filter((k) => k !== x.key)].slice(0, 8)));
  closeSearch(true);
  if (x.kind === 'action') x.run();
  else if (x.kind === 'more') toHub({ t: 'hubfind', q });
  else { if (x.kind === 'screen') used(x.go.v); toHub(x.go); }
}
async function openSearch() {
  if (!token || $('app').hidden) return;
  if (!$('qs').hidden) { $('qs-q').select(); return; }
  qsBack = document.activeElement;
  closeHealth();
  $('qs').hidden = false; document.body.classList.add('qs-on');
  const q = $('qs-q'); q.value = ''; q.focus();
  $('qs-list').innerHTML = '<p class="qs-none">Reading…</p>';
  await qsBuild(); if (!$('qs').hidden) qsDraw();
}
function closeSearch(picked) {
  if ($('qs').hidden) return;
  $('qs').hidden = true; document.body.classList.remove('qs-on');
  if (!picked && qsBack && qsBack.focus && document.contains(qsBack)) qsBack.focus();
  qsBack = null;
}
let qsT = 0;
$('qs-q').addEventListener('input', () => { clearTimeout(qsT); qsT = setTimeout(async () => { await qsBuild(); qsDraw(); }, 60); });
$('qs-q').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); qsMove(qsSel + (e.key === 'ArrowDown' ? 1 : -1)); }
  else if (e.key === 'Enter') { e.preventDefault(); qsPick(qsSel); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSearch(); }
});
$('qs-list').addEventListener('click', (e) => { const b = e.target.closest('.qs-r[data-i]'); if (b) qsPick(Number(b.dataset.i)); });
$('qs').addEventListener('click', (e) => { if (e.target === $('qs')) closeSearch(); });
$('qs-x').addEventListener('click', () => closeSearch());
$('find').addEventListener('click', openSearch);
$('d-find').addEventListener('click', openSearch);
addEventListener('keydown', (e) => {
  const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) { if (token && !$('app').hidden) { e.preventDefault(); openSearch(); } }
  else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && mode === 'dash' && $('qs').hidden) { if (token && !$('app').hidden) { e.preventDefault(); openSearch(); } }
  else if (e.key === 'Escape' && !$('qs').hidden) closeSearch();
  else if (e.key === 'Tab' && !$('qs').hidden) { e.preventDefault(); $('qs-q').focus(); } // keep the keyboard inside the search
});

/* ---------- start: straight to the Hub (a signed-out device is told so by the first answer) ---------- */
if (!token) show(false); else show(true);
