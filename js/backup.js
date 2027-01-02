// Phone backup: send photos, videos and files from this phone to the PC (D:\IbadPC\Backups),
// so they can be deleted from the phone. Only runs when you choose files here.
//
// How it stays reliable:
// - Files already on the PC are skipped before anything is sent.
// - Each file goes in pieces (size adapts to the connection). Every piece carries a SHA-256
//   fingerprint; the PC refuses a damaged piece and it is sent again.
// - When a file is complete the PC reads it back from its disk and checks every piece again.
//   Only then is it counted as backed up.
// - Dropped connection, PC restarting, phone switching networks: it waits and carries on from the
//   last piece the PC has. After a reload, choosing the same files again resumes them.
// - The screen is kept on while it runs (phones pause pages when the screen turns off).
// - Home Wi-Fi fast lane: when the PC offers one and it answers, files go straight to the PC over
//   the home network instead of out to the internet and back. Leave home and it carries on over
//   the internet from the last piece the PC has (lair-server/lan.js).

import * as RM from './rooms.js?v=9'; // the same frame as the rest of The Lair, in Horizon
RM.alone();

const DEFAULT_PC = 'https://vault.ibadhasan.com';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Local testing only: ?pc=http://localhost:3005 when the page itself is on localhost
const PC = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(params.get('pc') || '')) ? params.get('pc') : DEFAULT_PC;

const token = (() => { try { return localStorage.getItem('lair.session'); } catch { return null; } })();
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const fmtBytes = (b) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let n = Number(b) || 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
};
const fmtTime = (s) => {
  if (!isFinite(s) || s <= 0) return '';
  if (s < 60) return 'under a minute left';
  const m = Math.round(s / 60);
  return m < 60 ? `about ${m} min left` : `about ${Math.floor(m / 60)} h ${m % 60} min left`;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- talking to the PC ----------
class PCError extends Error {}
let BASE = PC;        // where requests go: the internet address, or the home fast lane
let laneUrl = null;   // the fast lane the PC offers (only used when it answers)
async function pc(path, options = {}) {
  let res;
  try { res = await fetch(BASE + path, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token || ''}` } }); }
  catch {
    if (BASE !== PC) { leaveLane(); return pc(path, options); } // left home: same request over the internet
    throw Object.assign(new PCError('Your PC is not answering.'), { offline: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new PCError(data.error || 'Your PC answered, but could not do that just now.'), { status: res.status, data });
  return data;
}
const pcJSON = (path, body) => pc(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// ---------- PC status and space ----------
function showSpace(i) {
  const pct = i.quota ? Math.min(100, (i.used / i.quota) * 100) : 0;
  $('space-row').hidden = false;
  $('space-fill').style.width = `${pct.toFixed(1)}%`;
  $('space-fill').style.background = pct > 90 ? 'var(--err)' : pct > 75 ? '#ffd27a' : '';
  $('space-text').textContent = `${fmtBytes(i.used)} of ${fmtBytes(i.quota)} used${i.counting ? ' (still counting)' : ''}${i.own != null ? ` · ${fmtBytes(i.own)} of it from phones` : ''}${i.diskFree != null ? ` · ${fmtBytes(i.diskFree)} free on the PC's disk` : ''}`;
}
function setPC(state, title, sub = '') {
  $('pc-dot').className = `dot ${state}`;
  $('pc-state').textContent = title;
  $('pc-sub').textContent = sub || '\u00a0';
}
async function loadInfo() {
  $('pc-help').hidden = true; $('signin-help').hidden = true;
  if (!token) { setPC('off', 'Not signed in'); $('signin-help').hidden = false; return false; }
  setPC('', 'Checking your PC…');
  try {
    const i = await pc('/api/backup/info');
    const last = i.last?.at ? `Last backup ${new Date(i.last.at).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ` : '';
    setPC('on', 'PC is on and ready', `${last}${Number(i.files || 0).toLocaleString()} files backed up`);
    showSpace(i);
    offerLane(i.fastLane);
    $('pick').hidden = running;
    return true;
  } catch (e) {
    if (e.status === 401 || e.status === 403) { setPC('off', 'Sign in again'); $('signin-help').hidden = false; return false; }
    setPC('off', e.offline ? 'PC is off or offline' : 'The PC had a problem', e.offline ? '' : e.message);
    $('pc-help-text').textContent = e.offline
      ? (navigator.onLine === false ? 'This phone has no internet connection. ' : '') + 'Backups go straight to your PC, so it needs to be on and connected. If it is on and this still shows, The Lair on it has stopped: open the Control room, or restart the PC.'
      : 'Wait a minute, then tap Try again. If it stays, restart the PC.';
    $('pc-help').hidden = false;
    return false;
  }
}
$('btn-retry').addEventListener('click', loadInfo);

// ---------- home Wi-Fi fast lane ----------
// The token is only ever sent to the PC's own addresses: its internet one, or home.ibadhasan.com
const laneOk = (u) => typeof u === 'string' && (/^https:\/\/[a-z0-9-]+\.ibadhasan\.com(:\d{2,5})?$/.test(u)
  || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(u))); // local testing
let probing = null;
function showLane() {
  const on = BASE !== PC;
  $('lane').hidden = !laneUrl;
  $('lane').classList.toggle('on', on);
  $('lane-text').textContent = on ? 'Home Wi-Fi fast lane: on. Files go straight to the PC.' : 'Over the internet. On your home Wi-Fi this switches to the fast lane by itself.';
}
function offerLane(url) {
  laneUrl = laneOk(url) ? url : null;
  if (!laneUrl) { if (BASE !== PC) BASE = PC; return showLane(); }
  if (BASE === laneUrl || probing) return showLane();
  probing = (async () => {
    try {
      const r = await fetch(`${laneUrl}/api/health`, { signal: AbortSignal.timeout(2500), cache: 'no-store' });
      if (r.ok && (await r.json()).ok) BASE = laneUrl;
    } catch { /* not at home, or the browser said no: stay on the internet */ }
    probing = null; showLane();
  })();
  return probing;
}
function leaveLane() { if (BASE !== PC) { BASE = PC; showLane(); } }
// While sending over the internet, look for the home network again now and then
setInterval(() => { if (running && laneUrl && BASE === PC) offerLane(laneUrl); }, 60000);
window.addEventListener('online', () => { if (laneUrl && BASE === PC) offerLane(laneUrl); });

// ---------- phone name ----------
const guessName = () => (/SM-|Samsung/i.test(navigator.userAgent) ? 'Samsung' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : 'Phone');
const cleanName = (v) => String(v || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/^[. ]+|[. ]+$/g, '').slice(0, 40);
let phone = cleanName(store.get('lair.backup.phone')) || guessName();
$('phone-name').value = phone;
// Someone the owner let in backs up into their own folder (lair.js remembers who is signed in)
const person = (() => { try { const w = JSON.parse(localStorage.getItem('lair.who')); return w && w.role === 'person'; } catch { return false; } })();
const showDest = () => { $('dest-path').textContent = person ? `My folder › Phone backups › ${phone}` : `Backups › ${phone}`; };
showDest();
$('phone-name').addEventListener('input', (e) => { phone = cleanName(e.target.value) || guessName(); store.set('lair.backup.phone', phone); showDest(); });

// ---------- choosing ----------
// On iPhone the picker gets every chosen video ready (and downloads it from iCloud) before the page
// sees anything. With a lot at once it can give up without a word, or the iPhone reloads the page
// to free memory. Either way the page would just sit there, so it notices and says so.
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('ios-tip').hidden = !IOS;
const PICK_FLAG = 'lair.backup.picking';
const pickWarn = (text) => { $('pick-warn').textContent = text || ''; $('pick-warn').hidden = !text; };
let picking = null; // { waitTimer, giveUpTimer } while a picker is open
function pickDone() {
  if (picking) { clearTimeout(picking.wait); clearTimeout(picking.giveUp); picking = null; }
  try { sessionStorage.removeItem(PICK_FLAG); } catch {}
}
function openPicker(id) {
  pickWarn('');
  pickDone();
  try { sessionStorage.setItem(PICK_FLAG, String(Date.now())); } catch {}
  picking = {};
  // The iPhone may not tell the page when its picker closes, so the note is there from the start
  if (IOS) pickWarn('Waiting for your choice… With many videos the iPhone takes a while to get them ready.');
  $(id).click();
}
// Back on the page with the picker closed but nothing chosen yet
function backFromPicker() {
  if (!picking || picking.wait) return;
  picking.wait = setTimeout(() => {
    if (!picking) return;
    pickWarn(IOS ? 'Getting your selection ready on the iPhone… Videos can take a while, especially ones kept in iCloud.' : 'Getting your selection ready…');
    picking.giveUp = setTimeout(() => {
      if (!picking) return;
      pickDone();
      pickWarn(IOS ? 'Nothing came through from the iPhone. Choose fewer at a time (about 10 videos) and try again.' : 'Nothing came through. Choose fewer at a time and try again.');
    }, 90000);
  }, 1500);
}
window.addEventListener('focus', backFromPicker);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') backFromPicker(); });
// The iPhone reloaded the page while the picker was open: the choice was lost
try {
  const at = Number(sessionStorage.getItem(PICK_FLAG));
  sessionStorage.removeItem(PICK_FLAG);
  if (at && Date.now() - at < 30 * 60000) pickWarn(`The ${IOS ? 'iPhone' : 'phone'} reloaded this page while getting your selection ready, so nothing was sent. Choose fewer at a time (about 10 videos) and try again.`);
} catch {}

$('btn-media').addEventListener('click', () => openPicker('in-media'));
$('btn-files').addEventListener('click', () => openPicker('in-files'));
$('btn-folder').addEventListener('click', () => openPicker('in-folder'));
if ('webkitdirectory' in $('in-folder')) $('btn-folder').hidden = false;
for (const id of ['in-media', 'in-files', 'in-folder']) {
  $(id).addEventListener('change', (e) => { pickDone(); pickWarn(''); const files = [...e.target.files]; e.target.value = ''; if (files.length) add(files); });
  $(id).addEventListener('cancel', () => { pickDone(); pickWarn(''); }); // closed without choosing
}

// ---------- the queue ----------
const jobs = [];          // { file, folder, key, state: checking|waiting|sending|retry|done|dup|skip|error, sent, error }
let running = false; let stopped = false;
let pieceSize = 4 * 1024 * 1024; // grows on a fast connection, shrinks on a slow one
const PIECE_MIN = 1024 * 1024; const PIECE_MAX = 16 * 1024 * 1024;
const WORKERS = 3;
let sentWindow = []; // [time, bytes] for the speed shown

const upKey = (f) => `lair.bk.${phone}|${f.name}|${f.size}|${f.lastModified}`;
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function sha256(buf) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

async function add(files) {
  if (running && stopped) return;
  const fresh = [];
  const queued = new Set(jobs.filter((j) => j.state !== 'error').map((j) => `${j.file.name}|${j.file.size}|${j.file.lastModified}`));
  for (const f of files) {
    const k = `${f.name}|${f.size}|${f.lastModified}`;
    if (queued.has(k)) continue; queued.add(k);
    const rel = f.webkitRelativePath || '';
    const folder = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : '';
    const j = { file: f, folder, state: 'checking', sent: 0 };
    jobs.push(j); fresh.push(j);
  }
  // the same files picked again after Stop, a full disk or signing in again: carry on with the ones still waiting
  // (Dec 2026: nothing happened until the page was reloaded, though the help text says it carries on)
  if (!fresh.length) {
    if (!running && jobs.some((j) => j.state === 'waiting')) { $('pick').hidden = true; $('run').hidden = false; $('safe').hidden = true; stopped = false; render(); start(); }
    return;
  }
  $('pick').hidden = true; $('run').hidden = false; $('safe').hidden = true;
  stopped = false;
  render();
  // Ask the PC which ones it already has, 1000 at a time
  for (let i = 0; i < fresh.length; i += 1000) {
    const part = fresh.slice(i, i + 1000);
    let have = null;
    for (let tries = 0; !have; tries++) {
      try { have = (await pcJSON('/api/backup/check', { files: part.map((j) => ({ name: j.file.name, size: j.file.size, modified: j.file.lastModified || 0 })) })).have; }
      catch (e) {
        if (e.status === 401 || e.status === 403) return signinLost();
        if (tries > 4) { have = part.map(() => false); break; } // send them: the PC skips true duplicates anyway
        await sleep(2000 * (tries + 1));
      }
    }
    part.forEach((j, n) => { j.state = have[n] ? 'skip' : 'waiting'; });
    render();
  }
  start();
}

function start() {
  if (running) return;
  running = true; stopped = false;
  keepAwake(true);
  $('btn-stop').hidden = false; $('btn-retry-failed').hidden = true;
  $('run-note').hidden = false;
  Promise.all(Array.from({ length: WORKERS }, worker)).then(finish);
}
async function worker() {
  let j;
  while (!stopped && (j = jobs.find((x) => x.state === 'waiting'))) {
    j.state = 'sending';
    await sendOne(j);
    render();
  }
}

async function sendOne(j) {
  const f = j.file;
  const key = upKey(f);
  const saved = store.get(key);
  const id = saved?.id || newId();
  store.set(key, { id, at: Date.now() });
  const qsBase = `id=${id}&name=${encodeURIComponent(f.name)}&size=${f.size}&modified=${f.lastModified || 0}&phone=${encodeURIComponent(phone)}&folder=${encodeURIComponent(j.folder)}`;
  let fails = 0; let damaged = 0;
  try {
    if (saved) { try { j.sent = (await pc(`/api/backup/status?id=${id}`)).received || 0; } catch { j.sent = 0; } } // the PC not answering this once is no reason to give the file up: the loop below waits for it
    while (true) {
      if (stopped) { j.state = 'waiting'; return; }
      if (!navigator.onLine) { j.state = 'retry'; render(); await waitOnline(); j.state = 'sending'; }
      const size = Math.max(0, Math.min(pieceSize, f.size - j.sent));
      const buf = await f.slice(j.sent, j.sent + size).arrayBuffer();
      if (buf.byteLength !== size) throw Object.assign(new Error('The phone could not read this file. It may have been moved or deleted.'), { fatal: true });
      const fp = await sha256(buf);
      const t0 = performance.now();
      let res; let data;
      try {
        const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 120000);
        res = await fetch(`${BASE}/api/backup/upload?${qsBase}&offset=${j.sent}`, {
          method: 'POST', body: buf, signal: ctl.signal,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream', 'X-Piece-Sha256': fp },
        }).finally(() => clearTimeout(timer));
        data = await res.json().catch(() => ({}));
      } catch {
        res = null; // network: no answer at all
        if (BASE !== PC) { leaveLane(); continue; } // left home: carry on over the internet straight away
      }
      if (res && res.ok && !data.done && !Number.isFinite(data.received)) res = null; // the answer came in half: the same as none
      if (res && res.ok) {
        if (!Number.isFinite(data.received)) data.received = f.size;
        const ms = performance.now() - t0;
        if (size >= pieceSize / 2) { // tune the piece size: aim for about 8 seconds a piece
          if (ms < 3000) pieceSize = Math.min(PIECE_MAX, pieceSize * 2);
          else if (ms > 20000) pieceSize = Math.max(PIECE_MIN, pieceSize / 2);
        }
        noteSent(data.received - j.sent);
        j.sent = data.received; fails = 0; j.state = 'sending';
        if (data.done) { j.state = data.duplicate ? 'dup' : 'done'; j.path = data.path; store.del(key); return; }
        render();
        continue;
      }
      if (res && (res.status === 401 || res.status === 403)) { j.state = 'waiting'; signinLost(); return; }
      if (res && res.status === 409 && typeof data.received === 'number') { j.sent = data.received; continue; }
      if (res && res.status === 422 && data.retry) {
        if (++damaged > 5) throw Object.assign(new Error('Kept arriving damaged. Try again later.'), { fatal: true });
        j.sent = data.received || 0; continue;
      }
      if (res && (res.status === 413 || res.status === 507)) { full(data.error); j.state = 'waiting'; return; }
      if (res && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw Object.assign(new Error(data.error || 'Your PC would not take this file.'), { fatal: true });
      }
      // No answer, a timeout or a hiccup on the PC: wait and carry on from what the PC has
      if (++fails > 40) throw new Error('The PC stopped answering. Try again when it is back.');
      pieceSize = Math.max(PIECE_MIN, pieceSize / 2);
      j.state = 'retry'; render();
      await sleep(Math.min(60000, 2000 * 2 ** Math.min(fails, 5)));
      if (stopped) { j.state = 'waiting'; return; }
      try { j.sent = (await pc(`/api/backup/status?id=${id}`)).received || 0; } catch {}
      j.state = 'sending';
    }
  } catch (e) {
    j.state = 'error'; j.error = e instanceof TypeError ? 'The connection dropped. It is tried again with the next backup.' : (e.message || 'Not sent. It is tried again with the next backup.');
    if (e.fatal) store.del(key);
  }
}

const waitOnline = () => new Promise((r) => { if (navigator.onLine) return r(); window.addEventListener('online', r, { once: true }); });
function noteSent(n) {
  const now = performance.now();
  sentWindow.push([now, n]);
  sentWindow = sentWindow.filter(([t]) => now - t < 20000);
}
function speed() {
  if (sentWindow.length < 2) return 0;
  const span = (performance.now() - sentWindow[0][0]) / 1000;
  return span > 1 ? sentWindow.reduce((s, [, n]) => s + n, 0) / span : 0;
}

function signinLost() {
  stopped = true;
  setPC('off', 'Sign in again');
  $('signin-help').hidden = false;
}
function full(msg) {
  stopped = true;
  setPC('off', 'No space left', msg || 'Backups are full.');
}

async function finish() {
  running = false;
  keepAwake(false);
  sentWindow = [];
  $('btn-stop').hidden = true;
  render(true);
  loadInfo().then(() => { $('pick').hidden = false; });
}

$('btn-stop').addEventListener('click', () => { stopped = true; $('btn-stop').hidden = true; $('run-detail').textContent = 'Stopping after the current pieces…'; });
$('btn-retry-failed').addEventListener('click', () => {
  for (const j of jobs) if (j.state === 'error') { j.state = 'waiting'; j.error = ''; }
  render(); start();
});

// ---------- keep the screen on while sending ----------
let lock = null; let wantLock = false;
async function keepAwake(on) {
  wantLock = on;
  try {
    if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantLock) keepAwake(true); });
window.addEventListener('beforeunload', (e) => { if (running && !stopped) { e.preventDefault(); e.returnValue = ''; } });

// ---------- showing progress (at most 3 times a second) ----------
let renderTimer = null; let lastRender = 0;
function render(force = false) {
  if (!force && performance.now() - lastRender < 330) { if (!renderTimer) renderTimer = setTimeout(() => { renderTimer = null; render(true); }, 340); return; }
  lastRender = performance.now();
  const c = { done: 0, dup: 0, skip: 0, error: 0, left: 0, checking: 0 };
  let total = 0; let sent = 0; let doneBytes = 0;
  for (const j of jobs) {
    if (j.state === 'done') { c.done++; doneBytes += j.file.size; }
    else if (j.state === 'dup') c.dup++;
    else if (j.state === 'skip') c.skip++;
    else if (j.state === 'error') c.error++;
    else if (j.state === 'checking') c.checking++;
    else c.left++;
    if (j.state !== 'skip' && j.state !== 'checking') { total += j.file.size; sent += j.state === 'dup' ? j.file.size : j.sent; }
  }
  const pct = total ? Math.floor((sent / total) * 100) : (c.checking ? 0 : 100);
  $('run-pct').textContent = `${pct}%`;
  $('run-bytes').textContent = total ? `${fmtBytes(sent)} of ${fmtBytes(total)}` : '';
  $('run-fill').style.width = `${pct}%`;
  $('n-done').textContent = c.done.toLocaleString();
  $('n-skip').textContent = (c.skip + c.dup).toLocaleString();
  $('n-left').textContent = (c.left + c.checking).toLocaleString();
  $('n-err').textContent = c.error.toLocaleString();

  const sp = speed();
  const retrying = jobs.some((j) => j.state === 'retry');
  let detail = '';
  if (c.checking) detail = `Checking which files are already on the PC… (${c.checking.toLocaleString()})`;
  else if (running && !stopped) detail = retrying ? (navigator.onLine ? 'PC not answering, trying again…' : 'No connection, waiting for it to come back…') : sp ? `${fmtBytes(sp)}/s · ${fmtTime((total - sent) / sp)}` : 'Sending…';
  else if (stopped && running) detail = 'Stopping after the current pieces…';
  $('run-detail').textContent = detail || '\u00a0';

  const finished = !running && !c.left && !c.checking;
  $('run-title').textContent = finished ? (c.error ? 'Finished, with problems' : 'Backup complete') : stopped ? 'Paused' : 'Backing up';
  $('run-note').hidden = finished || stopped;
  $('btn-retry-failed').hidden = running || !c.error;

  const safeCount = c.done + c.dup + c.skip;
  if (!running && safeCount) {
    $('safe').hidden = false;
    $('safe-text').className = `note safe${c.error || c.left ? ' warn' : ''}`;
    $('safe-text').textContent = c.error || c.left
      ? `${safeCount.toLocaleString()} of ${jobs.length.toLocaleString()} files are safely on the PC. Don't delete the others from the phone yet: open "Show files" to see which are not done.`
      : `Safe to delete: all ${safeCount.toLocaleString()} files are on the PC and were checked (${fmtBytes(doneBytes)} sent this time). You can delete them from the phone.`;
  } else $('safe').hidden = true;

  if ($('list-box').open) renderList();
}
$('list-box').addEventListener('toggle', () => { if ($('list-box').open) renderList(); });
const LABEL = { checking: 'Checking', waiting: 'Waiting', sending: null, retry: 'Waiting for the PC', done: 'Backed up ✓', dup: 'Already there ✓', skip: 'Already there ✓', error: null };
function renderList() {
  const order = { error: 0, sending: 1, retry: 1, waiting: 2, checking: 2, done: 3, dup: 4, skip: 4 };
  const list = [...jobs].sort((a, b) => order[a.state] - order[b.state]);
  const shown = list.slice(0, 300);
  $('file-list').innerHTML = shown.map((j) => {
    const st = j.state === 'sending' ? `${j.file.size ? Math.floor((j.sent / j.file.size) * 100) : 100}%` : j.state === 'error' ? esc(j.error) : LABEL[j.state];
    const cls = j.state === 'error' ? 'err' : ['done', 'dup', 'skip'].includes(j.state) ? 'ok' : '';
    return `<div class="row"><span class="name">${esc(j.folder ? `${j.folder}/${j.file.name}` : j.file.name)}</span><span class="st ${cls}">${st}</span></div>`;
  }).join('') + (list.length > shown.length ? `<div class="row more">and ${(list.length - shown.length).toLocaleString()} more</div>` : '');
}

// ---------- start ----------
// Old unfinished pieces older than 2 weeks are forgotten (the PC clears its side after a week)
try {
  const old = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('lair.bk.') && Date.now() - (store.get(k)?.at || 0) > 14 * 86400_000) old.push(k); }
  old.forEach((k) => store.del(k));
} catch {}
loadInfo();
