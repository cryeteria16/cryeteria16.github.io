// The Lair's line to its Android app.
//
// Inside the app the page can ask the phone for what a browser cannot do: photo backup in the background, drives
// recorded with the phone locked, files saved into the phone's Downloads, a song that plays on with the screen off,
// and the app's own update. In an ordinary browser every call here simply answers "not in the app".
//
// The line is a message channel the app hands to this page alone. A frame from another site inside The Lair cannot
// get it and cannot pretend to be the app: the app proves each channel with a one-time word it gives to this page
// directly. The phone key goes to the app once (setup) and never comes back out.
//
//   appHere()            -> Promise<boolean>   true inside the app, once the line is up
//   appSend(type, data)  -> Promise<data>      rejects with an Error carrying the app's own words
//   appOn(fn)            -> stop()             fn({ event, data }) whenever the app says something changed
//   appStatus()          -> Promise<status>    the same as appSend('status')
//   drawPanel(box, deps) -> Promise            the app's part of Settings
//   topUp                                      true when the app opened The Lair out of sight for its night top-up
//
// Message types: hello, status, setup, ask, backupNow, driveStart, driveStop, install, forget, sound, saveFile.

const IN_APP = /\bTheLairApp\//.test(navigator.userAgent);
const API = 'https://api.ibadhasan.com';
const VAULT = 'https://vault.ibadhasan.com';
const HOME = 'https://home.ibadhasan.com:8443';
const SLOW = new Set(['setup', 'ask', 'backupNow', 'driveStart']); // these may wait for the person to answer Android

export const topUp = IN_APP && location.hash === '#topup';

let cur = null;                 // the proven channel
let seq = 0;
const cands = [];               // channels not proven yet
const proofs = new Set();       // the app's one-time words, as given to this page directly
const waiting = new Map();      // id -> { resolve, reject, timer, text }
const listeners = new Set();
let upWaiters = [];

function parse(text) { try { const o = JSON.parse(text); return o && typeof o === 'object' ? o : null; } catch { return null; } }

function got(m) {
  if (m.id != null && waiting.has(m.id)) {
    const w = waiting.get(m.id); waiting.delete(m.id); clearTimeout(w.timer);
    if (m.ok) w.resolve(m.data); else w.reject(new Error(m.error || 'The app could not do that.'));
    return;
  }
  if (m.event) {
    if (m.event === 'blob' && m.data?.url) { saveFrom(m.data.url, ''); return; }
    for (const fn of [...listeners]) { try { fn(m); } catch { /* a listener's own trouble */ } }
  }
}

function settle() {
  for (const c of cands) {
    if (c === cur || !c.proof || !proofs.has(c.proof)) continue;
    proofs.delete(c.proof);
    cur = c;
    // what was asked on an older channel is asked again on this one
    for (const w of waiting.values()) { try { c.port.postMessage(w.text); } catch { /* answered by its timer */ } }
    const up = upWaiters; upWaiters = []; up.forEach((fn) => fn(true));
  }
  while (cands.length > 4) { const old = cands.shift(); if (old !== cur) { try { old.port.close(); } catch { /* gone already */ } } else cands.push(old); }
}

if (IN_APP) {
  window.__lairAppProof = (word) => { proofs.add(String(word)); if (proofs.size > 8) proofs.delete(proofs.values().next().value); settle(); };
  window.addEventListener('message', (e) => {
    if (e.data !== 'lair-app' || !e.ports || !e.ports[0]) return;
    const c = { port: e.ports[0], proof: null };
    cands.push(c);
    c.port.onmessage = (m) => {
      const d = parse(m.data); if (!d) return;
      if (c === cur) { got(d); return; }
      if (d.proof && !c.proof) { c.proof = String(d.proof); settle(); }
    };
  });
}

// The app listens for this exact word in the page's log and answers with a fresh channel. Nothing else goes this way.
function knock() { if (!cur) console.log('lair-app:port'); }

function up() {
  if (!IN_APP) return Promise.resolve(false);
  if (cur) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (done) return; done = true; timers.forEach(clearTimeout); resolve(v); };
    upWaiters.push(end);
    const timers = [0, 400, 1200, 2500].map((ms) => setTimeout(knock, ms));
    timers.push(setTimeout(() => end(false), 4500));
  });
}

export function appHere() { return up(); }

export async function appSend(type, data = {}) {
  if (!(await up())) throw new Error('This only works in The Lair app.');
  const id = ++seq;
  const text = JSON.stringify({ id, type, data });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('The app did not answer.')); }, SLOW.has(type) ? 180000 : 20000);
    waiting.set(id, { resolve, reject, timer, text });
    try { cur.port.postMessage(text); } catch { cur = null; knock(); }
  });
}

export function appOn(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function appStatus() { return appSend('status'); }

// ---- a song or film that plays on with the app out of sight ----
// The app keeps itself alive only while the page says it is sounding.
let said = null; let soundTimer = 0;
function sounding() {
  let on = false;
  document.querySelectorAll('audio, video').forEach((m) => { if (!m.paused && !m.ended && !m.muted && m.volume > 0 && m.readyState > 1) on = true; });
  return on;
}
function tellSound() {
  clearTimeout(soundTimer);
  soundTimer = setTimeout(() => {
    const on = sounding();
    const md = navigator.mediaSession?.metadata;
    const title = on && md ? [md.title, md.artist].filter(Boolean).join(' · ').slice(0, 120) : '';
    const key = `${on}|${title}`;
    if (key === said) return;
    said = key;
    appSend('sound', { on, title }).catch(() => { said = null; });
  }, 350);
}
if (IN_APP && !topUp) {
  for (const ev of ['play', 'playing', 'pause', 'ended', 'emptied', 'volumechange']) document.addEventListener(ev, tellSound, true);
  setInterval(() => { if (said && said.startsWith('true')) tellSound(); }, 8000);
}

// ---- files the page makes itself (a route, a drawing) go into the phone's Downloads ----
// A page-made file has an address only this page can read, so the page reads it and hands it to the app in pieces.
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const EXT = { 'application/gpx+xml': 'gpx', 'text/csv': 'csv', 'application/json': 'json', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'text/plain': 'txt', 'application/zip': 'zip', 'text/html': 'html', 'audio/mpeg': 'mp3', 'video/mp4': 'mp4', 'video/webm': 'webm' };
async function saveBlob(blob, name) {
  const type = (blob.type || '').split(';')[0];
  const file = name || `The Lair ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}${EXT[type] ? `.${EXT[type]}` : ''}`;
  const sid = `f${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  const STEP = 384 * 1024;
  if (!blob.size) { await appSend('saveFile', { sid, name: file, type, b64: '', last: true }); return; }
  for (let at = 0; at < blob.size; at += STEP) {
    const part = new Uint8Array(await blob.slice(at, at + STEP).arrayBuffer());
    await appSend('saveFile', { sid, name: file, type, b64: b64(part), last: at + STEP >= blob.size });
  }
}
function saveFrom(url, name) {
  // the address is read at once: pages often take it away right after the click
  const taken = fetch(url).then((r) => r.blob());
  taken.then((blob) => saveBlob(blob, name)).catch((e) => (window.lairToast || alert)(e?.message && /app/.test(e.message) ? e.message : 'That could not be saved.'));
}
const pageMade = (a) => a && typeof a.href === 'string' && /^(blob|data):/.test(a.href) && a.hasAttribute('download');
if (IN_APP && !topUp) {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function lairClick() {
    if (pageMade(this)) { saveFrom(this.href, this.getAttribute('download') || ''); return; }
    click.call(this);
  };
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[download]');
    if (!pageMade(a) || e.defaultPrevented) return;
    e.preventDefault();
    saveFrom(a.href, a.getAttribute('download') || '');
  }, true);
}

// ---- the app's part of Settings ----
// box: where to draw.
// deps: {
//   edge(path, options) -> JSON     the helper, signed in (as the rest of Settings uses it)
//   pc(path, options) -> JSON       the PC, signed in (optional: without it the "start from a day" row is left out)
//   esc(text), ago(ms)
//   cars: [{ name }]                optional, for starting a drive
//   token() -> string               the sign-in token, used only to fetch the app's file
//   latest() -> { versionCode, versionName, url }   where the newest app is; url on one of the site's own addresses
//   topup: true                     only when the page handles the night top-up; else that switch is left out
// }
export async function drawPanel(box, deps = {}) {
  const esc = deps.esc || ((s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const ago = deps.ago || ((ms) => new Date(ms).toLocaleString());
  const toast = (m) => (window.lairToast || alert)(m);
  const row = (title, small = '', right = '') => `<div class="row"><span class="meta"><span>${title}</span>${small ? `<small>${small}</small>` : ''}</span>${right}</div>`;
  const sw = (id, title, small, on, off = false) => `<label class="row"><span>${title}${small ? ` <small>${small}</small>` : ''}</span><input type="checkbox" class="switch" data-sw="${id}"${on ? ' checked' : ''}${off ? ' disabled' : ''}></label>`;

  box.innerHTML = '<p class="note">Checking…</p>';
  let latest = null;
  const findLatest = async () => { try { latest = deps.latest ? await deps.latest() : null; } catch { latest = null; } };

  // In a browser: where to get the app
  if (!(await appHere())) {
    await findLatest();
    const android = /Android/i.test(navigator.userAgent);
    if (!latest?.url) { box.innerHTML = '<p class="note">The Lair has an app for Android phones. It isn’t here to download right now.</p>'; return; }
    box.innerHTML = `<section class="group">${row('The Lair for Android', `Version ${esc(latest.versionName || latest.versionCode)}. Photo backup and drives in the background, real downloads, music with the screen off.`, '<button class="edit" type="button" data-act="get">Download</button>')}</section>
      <p class="note">${android ? 'Open the file when it has downloaded. The first time, Android asks you to allow installing from this browser.' : 'It is for Android phones: open The Lair on the phone and come back here, or download it and send it over.'}</p>`;
    box.onclick = async (e) => {
      const b = e.target.closest('[data-act="get"]'); if (!b) return;
      b.disabled = true; const was = b.textContent; b.textContent = 'Downloading…';
      try {
        const token = deps.token ? await deps.token() : '';
        const r = await fetch(latest.url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!r.ok) throw new Error('The app could not be fetched.');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([await r.blob()], { type: 'application/vnd.android.package-archive' }));
        a.download = 'The-Lair.apk'; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      } catch (err) { toast(err.message); }
      b.disabled = false; b.textContent = was;
    };
    return;
  }

  let st;
  try { st = await appStatus(); } catch (e) { box.innerHTML = `<p class="note">${esc(e.message)}</p>`; return; }
  await findLatest();
  let pcAuto = null; let pcNote = '';
  const askPc = async () => {
    if (!deps.pc || !st.setup || !st.backup?.on) { pcAuto = null; return; }
    try { pcAuto = await deps.pc(`/api/photos/backup/auto?device=${encodeURIComponent(st.device)}`); pcNote = ''; }
    catch (e) { pcAuto = null; pcNote = e.offline ? 'Your PC is off. Photos wait on the phone and go once it is on.' : ''; }
  };
  const fmtWhen = (t) => { const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}+04:00`); return isNaN(d) ? t : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };

  const paint = () => {
    const b = st.backup || {}; const d = st.drive || {}; const ins = st.install || {};
    const newer = latest?.url && Number(latest.versionCode) > Number(st.versionCode);
    const insNote = ins.state === 'fetching' ? 'Fetching the new version…' : ins.state === 'asking' ? 'Android is asking whether to install it.' : ins.state === 'failed' ? esc(ins.message || 'Not installed.') : newer ? `Version ${esc(latest.versionName || latest.versionCode)} is ready.` : 'This is the newest version.';
    const head = `<section class="group">${row('The Lair app', `Version ${esc(st.versionName)}. ${insNote}`, newer && ins.state !== 'fetching' ? '<button class="edit" type="button" data-act="install">Update</button>' : '')}</section>`;

    if (!st.setup) {
      box.innerHTML = `${head}<p class="note">Give this phone its key and it can back up new photos and record drives by itself, also with the app closed. The key can only send things to The Lair. It can’t open or delete anything.</p>
        <button class="btn" type="button" data-act="setup">Set this phone up</button>`;
      return;
    }

    const access = b.access === 'none' ? row('Photos are not allowed', 'Android has to let The Lair see the phone’s photos and videos.', '<button class="edit" type="button" data-act="ask-photos">Allow</button>')
      : b.access === 'some' ? row('Only the photos you picked', 'Android gave The Lair some photos, not all. Choose “Allow all” for a full backup.', '<button class="edit" type="button" data-act="ask-settings">Open</button>') : '';
    const run = b.running ? row('Backing up now', esc(b.doing || ''))
      : row(b.last ? `Last checked ${esc(ago(b.last))}` : 'Not run yet', `${b.today ? `${b.today} sent today` : b.lastOk ? `Last went through ${esc(ago(b.lastOk))}` : 'Nothing sent yet'}${b.sent ? ` · ${b.sent} in all` : ''}${b.waiting ? ` · ${b.waiting} waiting` : ''}${b.error ? `<br>${esc(b.error)}` : ''}`, '<button class="edit" type="button" data-act="backup">Back up now</button>');
    const today = new Date().toISOString().slice(0, 10);
    const from = pcAuto?.after ? `<label class="row field"><span>${pcAuto.started ? 'The PC has photos taken up to' : 'The first run sends photos taken after'} ${esc(fmtWhen(pcAuto.after))}. To start from another day, pick it:</span><span class="ab-from"><input type="date" data-day max="${today}" value="${esc(String(pcAuto.after).slice(0, 10))}"><button class="edit" type="button" data-act="from">Start from this day</button></span></label>` : pcNote ? row(esc(pcNote)) : '';
    const backup = `<section class="group">
        ${sw('backup', 'Back up new photos', 'To your PC, in Photos, under this phone’s name. About every six hours and a little after you take one.', b.on)}
        ${b.on ? `${sw('wifi', 'Only on Wi-Fi', 'Off: mobile data is used too.', b.wifiOnly)}${sw('all', 'Every folder', 'Off: only the camera’s own photos and videos. On: screenshots, downloads and chat pictures too.', b.all)}${access}${run}${from}` : ''}
      </section>`;

    const cars = (deps.cars || []).map((c) => c.name).filter(Boolean);
    const pick = cars.length > 1 ? `<select data-car>${cars.map((n) => `<option${n === d.car ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : '';
    const driving = d.recording ? row(`Recording${d.car ? `: ${esc(d.car)}` : ''}`, `${Number(d.km || 0).toFixed(1)} km${d.since ? ` · started ${esc(ago(d.since))}` : ''}`, '<button class="edit" type="button" data-act="drive-stop">Stop</button>')
      : !d.allowed ? row('Location is not allowed', 'Android has to let The Lair use the phone’s location.', '<button class="edit" type="button" data-act="ask-location">Allow</button>')
        : row('Start a drive', `It keeps recording with the phone locked, and ends by itself fifteen minutes after you park.${d.waiting ? ` ${d.waiting} points wait to be sent.` : ''}${d.error ? `<br>${esc(d.error)}` : ''}`, `${pick}<button class="edit" type="button" data-act="drive-start">Start</button>`);
    const drives = `<section class="group">
        ${sw('drives', 'Record drives', 'With the app in the background. Android shows a notice the whole time, with Stop on it.', d.on)}
        ${d.on ? driving : ''}
      </section>`;

    const night = deps.topup ? `<section class="group">${sw('topup', 'Top up at night', 'While the phone charges on Wi-Fi after midnight, The Lair is opened out of sight for a few minutes so it is fresh in the morning. New, and not tried on a phone yet.', st.topup?.on)}</section>` : '';
    const notices = st.notices === false && (b.on || d.on) ? `<section class="group">${row('Notices are off', 'A drive still records, but without its notice there is no Stop on the lock screen.', '<button class="edit" type="button" data-act="ask-notices">Allow</button>')}</section>` : '';
    const name = `<section class="group"><label class="row field"><span>This phone’s name <small>Its photos go to Photos › this name.</small></span><span class="ab-from"><input type="text" data-name maxlength="30" value="${esc(st.device)}"><button class="edit" type="button" data-act="name">Save</button></span></label></section>`;

    box.innerHTML = `${head}${backup}${drives}${night}${notices}${name}
      <div class="ph-two"><button class="btn btn-glass" type="button" data-act="setup">Give the key again</button><button class="btn btn-glass danger" type="button" data-act="forget">Forget this phone</button></div>`;
  };

  const set = async (data) => { st = await appSend('setup', data); };
  const act = {
    async setup() {
      const k = await deps.edge('/drives/key');
      if (!k?.on || !k.token) throw new Error('Make the phone key first, in Settings under Phone, then come back.');
      await set({ key: k.token, edge: API, pc: VAULT, home: HOME, device: st.device || 'Samsung' });
    },
    async install() { st = await appSend('install', { url: latest.url, token: deps.token ? await deps.token() : '' }); },
    async backup() { st = await appSend('backupNow'); },
    async 'drive-start'() { await appSend('driveStart', { car: box.querySelector('[data-car]')?.value || (deps.cars || [])[0]?.name || '' }); st = await appStatus(); },
    async 'drive-stop'() { st = await appSend('driveStop'); },
    async 'ask-photos'() { st = await appSend('ask', { what: 'photos' }); },
    async 'ask-location'() { st = await appSend('ask', { what: 'location' }); },
    async 'ask-notices'() { st = await appSend('ask', { what: 'notices' }); },
    async 'ask-settings'() { st = await appSend('ask', { what: 'settings' }); },
    async name() { await set({ device: box.querySelector('[data-name]')?.value || '' }); await askPc(); },
    async from() {
      const day = box.querySelector('[data-day]')?.value; if (!day) return;
      await deps.pc('/api/photos/backup/auto', { method: 'POST', body: JSON.stringify({ from: day, device: st.device }) });
      await askPc();
    },
    async forget() {
      if (!confirm('Forget this phone? Its key and switches are taken off the phone. Nothing on your PC is deleted.')) return;
      st = await appSend('forget');
    },
  };
  const sws = {
    backup: (on) => set({ backup: { on } }).then(askPc),
    wifi: (on) => set({ backup: { wifiOnly: on } }),
    all: (on) => set({ backup: { all: on } }),
    drives: (on) => set({ drives: { on } }),
    topup: (on) => set({ topup: { on } }),
  };
  let busy = false;
  const doing = async (fn) => {
    if (busy) return; busy = true;
    try { await fn(); } catch (e) { toast(e.message); }
    busy = false; paint();
  };
  box.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b && act[b.dataset.act]) doing(act[b.dataset.act]); };
  box.onchange = (e) => { const s = e.target.closest('[data-sw]'); if (s && sws[s.dataset.sw]) doing(() => sws[s.dataset.sw](s.checked)); };

  // the app says when something changed by itself (a run finished, a drive ended, an install moved on)
  const stop = appOn((m) => {
    if (!box.isConnected) { stop(); return; }
    if (!m.data?.app) return;
    st = m.data;
    const typing = box.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
    if (!busy && !typing) paint();
  });

  await askPc();
  paint();
}
