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
  $('gate').hidden = signedIn; $('app').hidden = !signedIn; $('signout').hidden = !signedIn; $('health').hidden = !signedIn;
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
$('lamp').addEventListener('click', () => {
  const next = lightNow() === 'day' ? 'night' : 'day';
  root.setAttribute('data-light', next);
  keep('os.light', next);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = next === 'day' ? '#f3f1ea' : '#000000';
  tell({ t: 'light', mode: next });
});

/* ---------- the Hub's page ---------- */
let skin = null;   // css/hub-skin.css with the script font inlined (the frame has no address of its own to load it from)
async function loadSkin() {
  if (skin) return skin;
  const [css, font] = await Promise.all([
    fetch('/css/hub-skin.css?v=1').then((r) => (r.ok ? r.text() : '')).catch(() => ''),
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
    else if (d.t === 'light') { B.light = d.mode; document.documentElement.setAttribute('data-theme', d.mode === 'day' ? 'light' : 'dark'); }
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
const safeJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

function build(html, css) {
  const boot = `<script>window.__site=${safeJson({ ls: saved(localStorage, LS), ss: saved(sessionStorage, SS), loc: where(), light: lightNow() })};</script><script>${SHIM}</script>`;
  const head = html.indexOf('<head>');
  const end = html.indexOf('</head>');
  if (head < 0 || end < head) throw new Error('The Hub page looked different from what was expected.');
  let out = html.slice(0, head + 6) + boot + html.slice(head + 6, end) + `<style id="site-horizon">${css}</style><script>${AFTER}</script>` + html.slice(end);
  out = out.replace('<base target="_top">', '<base target="_blank">'); // links open in a new tab instead of replacing the site
  return out;
}

async function copyGet() { try { const c = await caches.open(COPY); const r = await c.match('/hub-page'); return r ? await r.text() : null; } catch (e) { return null; } }
async function copyPut(html) { try { const c = await caches.open(COPY); await c.put('/hub-page', new Response(html, { headers: { 'Content-Type': 'text/html' } })); } catch (e) {} }

let opening = false;
function paint(html, css) {
  const box = $('opening');
  frame.addEventListener('load', () => { box.hidden = true; frame.hidden = false; }, { once: true });
  frame.srcdoc = build(html, css);
}
async function openHub(fresh = false) {
  if (opening) return; opening = true;
  const box = $('opening'); box.hidden = false; box.classList.add('busy'); frame.hidden = true;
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
    box.classList.remove('busy');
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

/* ---------- start: straight to the Hub (a signed-out device is told so by the first answer) ---------- */
if (!token) show(false); else show(true);
