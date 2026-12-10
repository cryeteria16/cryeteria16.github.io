// The Hub at ibadhasan.com/hub (Dec 2026, his ask): his work web app, brought onto the site in the Horizon look.
// This page is public code, so it holds nothing about the Hub itself: only the sign-in and an empty frame.
// The Hub has its own username and password, apart from The Lair's (until he sets them in Settings, the Lair's
// owner sign-in opens it). After sign-in the helper says which screens exist and serves them.
import './horizon-fx.js?v=2'; // the grid behind the page (no bubble here)

const EDGE = 'https://api.ibadhasan.com';
const KEY = 'hub.session';
const $ = (id) => document.getElementById(id);
const recall = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
const keep = (v) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) {} };
let token = recall();

async function edge(path, options = {}) {
  const res = await fetch(EDGE + path, { ...options, headers: { ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `Error ${res.status}`); err.status = res.status; throw err; }
  return data;
}

function show(signedIn) {
  document.body.classList.remove('pending');
  $('gate').hidden = signedIn; $('app').hidden = !signedIn; $('signout').hidden = !signedIn;
  if (!signedIn) $('user').focus();
}
// The Hub he uses today: the same link the homepage's Hub shortcut opens
$('old').href = 'https://script.google.com/macros/s/AKfycbzDN2HIu0VYA1UJBJ_1YKBCj8MSAF0sUC-WGwuRYzAQ6vlJIWVU3-307tbiemi9KIMRiQ/exec';

$('signin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const go = $('go'); go.disabled = true; go.textContent = 'Signing in…'; $('error').textContent = '';
  try {
    const out = await edge('/hub/login', { method: 'POST', body: JSON.stringify({ username: $('user').value, password: $('pass').value }) });
    token = out.token; keep(token); $('pass').value = '';
    show(true);
  } catch (err) { $('error').textContent = err.status ? err.message : 'Could not reach the sign-in. Check the connection and try again.'; }
  go.disabled = false; go.textContent = 'Sign in';
});
$('signout').addEventListener('click', async () => {
  try { await edge('/hub/logout', { method: 'POST', body: '{}' }); } catch (e) {}
  token = null; keep(null); show(false);
});
$('lamp').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-light') === 'day' ? 'night' : 'day';
  document.documentElement.setAttribute('data-light', next);
  try { localStorage.setItem('os.light', next); } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = next === 'day' ? '#f3f1ea' : '#000000';
});

(async () => {
  if (!token) return show(false);
  try { await edge('/hub/check'); show(true); }
  catch (err) { if (err.status === 401) { token = null; keep(null); show(false); } else show(true); } // no signal: stay signed in, the screens will say so
})();
