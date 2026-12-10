// The Hub at ibadhasan.com/hub (Dec 2026, his ask): his work web app, shown inside the site in the Horizon look.
// This file is public, so it holds nothing about the Hub itself. After the Hub's own sign-in (separate from The Lair's;
// changed in Settings) the helper hands over the Hub's page, which is shown in a locked-down frame: it cannot see this
// site's storage or sign-ins. Its calls to its script (google.script.run) come out here as messages, and go through the
// helper (api.ibadhasan.com/hub/run) to the Hub's private entrance on Google (SiteBridge.gs in the work repo).
// The Hub on Google is not changed by any of this; its look here comes from css/hub-skin.css.
import './horizon-fx.js?v=2'; // the grid behind the page (no bubble here)

const EDGE = 'https://api.ibadhasan.com';
const KEY = 'hub.session';
const LS = 'hubls:';          // the Hub page's own saved settings, kept in this site's storage under this prefix
const GOOGLE = 'https://script.google.com/macros/s/AKfycbzDN2HIu0VYA1UJBJ_1YKBCj8MSAF0sUC-WGwuRYzAQ6vlJIWVU3-307tbiemi9KIMRiQ/exec';
const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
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
  $('gate').hidden = signedIn; $('app').hidden = !signedIn; $('signout').hidden = !signedIn;
  if (signedIn) openHub(); else { frame.hidden = true; frame.srcdoc = ''; $('user').focus(); }
}
function signedOut() { token = null; keep(KEY, null); show(false); $('error').textContent = 'Signed out. Sign in again to carry on.'; }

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
  token = null; keep(KEY, null); show(false);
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
function savedSettings() {
  const out = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS)) out[k.slice(LS.length)] = localStorage.getItem(k); } } catch (e) {}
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
  function store(init, keepIt) {
    var d = Object.create(null); Object.keys(init || {}).forEach(function (k) { d[k] = String(init[k]); });
    var api = {
      getItem: function (k) { k = String(k); return k in d ? d[k] : null; },
      setItem: function (k, v) { k = String(k); d[k] = String(v); if (keepIt) send({ t: 'ls', k: k, v: d[k] }); },
      removeItem: function (k) { k = String(k); delete d[k]; if (keepIt) send({ t: 'ls', k: k, v: null }); },
      clear: function () { Object.keys(d).forEach(api.removeItem); },
      key: function (i) { var ks = Object.keys(d); return i < ks.length ? ks[i] : null; }
    };
    Object.defineProperty(api, 'length', { get: function () { return Object.keys(d).length; } });
    return api;
  }
  try { Object.defineProperty(window, 'localStorage', { value: store(B.ls, true), configurable: true }); } catch (x) {}
  try { Object.defineProperty(window, 'sessionStorage', { value: store({}, false), configurable: true }); } catch (x) {}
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
  const boot = `<script>window.__site=${safeJson({ ls: savedSettings(), loc: where(), light: lightNow() })};</script><script>${SHIM}</script>`;
  const head = html.indexOf('<head>');
  const end = html.indexOf('</head>');
  if (head < 0 || end < head) throw new Error('The Hub page looked different from what was expected.');
  let out = html.slice(0, head + 6) + boot + html.slice(head + 6, end) + `<style id="site-horizon">${css}</style><script>${AFTER}</script>` + html.slice(end);
  out = out.replace('<base target="_top">', '<base target="_blank">'); // links open in a new tab instead of replacing the site
  return out;
}

let opening = false;
async function openHub(fresh = false) {
  if (opening) return; opening = true;
  const box = $('opening'); box.hidden = false; box.classList.add('busy'); frame.hidden = true;
  $('open-step').textContent = 'Opening'; $('open-note').textContent = 'Asking Google for the Hub…'; $('open-actions').hidden = true;
  try {
    const [page, css] = await Promise.all([edge('/hub/page' + (fresh ? '?fresh=1' : '')), loadSkin()]);
    frame.addEventListener('load', () => { box.hidden = true; frame.hidden = false; }, { once: true });
    frame.srcdoc = build(page.html, css);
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

/* ---------- the frame's messages: its calls to the Hub's script, and its saved settings ---------- */
function tell(m) { if (frame.contentWindow && !frame.hidden) frame.contentWindow.postMessage(m, '*'); }
addEventListener('message', async (e) => {
  if (!frame.contentWindow || e.source !== frame.contentWindow) return; // only our own frame
  const d = e.data || {};
  if (d.t === 'ls' && typeof d.k === 'string' && d.k.length < 200) { keep(LS + d.k, typeof d.v === 'string' ? d.v : null); return; }
  if (d.t === 'err') { console.warn('Hub page:', String(d.m).slice(0, 300)); return; }
  if (d.t !== 'run' || typeof d.fn !== 'string') return;
  const reply = (m) => { try { e.source.postMessage({ t: 'ret', id: d.id, ...m }, '*'); } catch (x) {} };
  try {
    const out = await edge('/hub/run', { method: 'POST', body: JSON.stringify({ fn: d.fn, args: Array.isArray(d.args) ? d.args : [] }) });
    reply(out.ok ? { ok: true, value: out.value } : { ok: false, error: out.error || 'The Hub could not do that.' });
  } catch (err) {
    reply({ ok: false, error: err.message });
    if (err.status === 401) signedOut();
  }
});

/* ---------- start ---------- */
(async () => {
  if (!token) return show(false);
  try { await edge('/hub/check'); show(true); }
  catch (err) { if (err.status === 401) { token = null; keep(KEY, null); show(false); } else show(true); }
})();
