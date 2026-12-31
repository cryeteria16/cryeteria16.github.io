// The Lair > Film camera (26 Dec 2026, owner only): take pictures that look like his own roll of film (js/filmlook.js has the film).
// A roll is 36 frames and a folder in the Gallery: Photos/Film camera/Roll 01. Every frame is kept on this device first (IndexedDB)
// and leaves it only once the PC has it, so shooting works with the PC off or no connection.
//   init({ esc, icon, ago, api, postJSON, sendFile, picUrl, openLightbox, openGallery, showToast, showConfirm, haptic, current })   show()   send()
import { FILMS, LONG, lab } from './filmlook.js?v=1';
let D = null; let root = null; let cam = null; let shots = []; let known = false; let sending = null; const urls = new Map();
let TOP = 'Photos/Film camera'; const ROLL = 36; let KEEP = 'lair.filmcam'; let LEFT = 'lair.film.left'; // somebody else's rolls: in their own folder, and apart on the device (init)
let set = { film: 'kleve', leaks: true, flash: false, date: false, timer: 0, face: 'environment', roll: 1, n: 0, sound: true };
try { set = { ...set, ...JSON.parse(localStorage.getItem(KEEP) || '{}') }; } catch { /* first time */ }
if (!FILMS[set.film]) set.film = 'kleve';
const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(set)); } catch { /* private mode */ } };
const two = (n) => String(n).padStart(2, '0'); const rollName = (n) => `Roll ${two(n)}`;
const touch = () => matchMedia('(pointer: coarse)').matches;

// ---------- frames waiting on this device ----------
let dbReady = null;
const db = () => (dbReady ||= new Promise((ok, no) => { const r = indexedDB.open(D?.person ? `lair-film-${D.mine}` : 'lair-film', 1); r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch((e) => { dbReady = null; throw e; }));
const act = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('shots', mode); const r = fn(t.objectStore('shots')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
// bytes, not a Blob: some iPhones lose Blobs kept this way
const hold = async (s) => act('readwrite', (o) => o.put({ id: s.id, name: s.name, roll: s.roll, at: s.at, bytes: s.bytes }));
const drop = (id) => act('readwrite', (o) => o.delete(id));
// the names only; the pictures are read one at a time, a full roll at once is too much for a phone
async function waiting() { try { const ids = await act('readonly', (o) => o.getAllKeys()); note(ids.length); return ids.sort(); } catch { return []; } }
const held = (id) => act('readonly', (o) => o.get(id));
const note = (n) => { try { if (n) localStorage.setItem(LEFT, String(n)); else localStorage.removeItem(LEFT); } catch { /* private mode */ } };

async function folder(roll) {
  const mk = (path, name) => D.postJSON('/api/drive/mkdir', { path, name }).catch((e) => { if (e.status !== 409 && !/already here/i.test(e.message || '')) throw e; });
  const cut = TOP.lastIndexOf('/'); await mk(TOP.slice(0, cut), TOP.slice(cut + 1)); await mk(TOP, rollName(roll));
}
const made = new Set(); let problem = ''; // what the PC said, when it answered but did not take a photo
/** Sends what is waiting to the PC, one at a time. Quiet: a sleeping PC just means later. */
export function send() {
  sending ||= (async () => {
    let went = 0;
    try {
      for (let list = await waiting(); list.length; list = await waiting()) {
        const s = await held(list[0]); if (!s) continue; // thrown away meanwhile
        if (!made.has(s.roll)) { await folder(s.roll); made.add(s.roll); }
        await D.sendFile(new File([s.bytes], s.name, { type: 'image/jpeg', lastModified: s.at }), `${TOP}/${rollName(s.roll)}`);
        await drop(s.id); went++; const mine = shots.find((x) => x.id === s.id); if (mine) mine.sent = true; mark();
      }
      problem = '';
    } catch (e) { made.clear(); problem = e.offline || !e.message ? '' : e.message; } finally { sending = null; mark(); }
    if (went) load();
  })();
  return sending;
}

// ---------- the photo file ----------
// A canvas gives a JPEG without a date; the Gallery sorts by the date inside the file, so it is written in.
function dated(jpeg, at) {
  const t = new Date(at); const text = `${t.getFullYear()}:${two(t.getMonth() + 1)}:${two(t.getDate())} ${two(t.getHours())}:${two(t.getMinutes())}:${two(t.getSeconds())}\0`;
  const x = new Uint8Array(4 + 6 + 90); const v = new DataView(x.buffer); const T = 10; const w = (i, s) => { for (let k = 0; k < s.length; k++) x[i + k] = s.charCodeAt(k); };
  v.setUint16(0, 0xffe1); v.setUint16(2, x.length - 2); w(4, 'Exif\0\0'); w(T, 'II'); v.setUint16(T + 2, 42, true); v.setUint32(T + 4, 8, true);
  const entry = (i, tag, type, n, val) => { v.setUint16(i, tag, true); v.setUint16(i + 2, type, true); v.setUint32(i + 4, n, true); v.setUint32(i + 8, val, true); };
  v.setUint16(T + 8, 1, true); entry(T + 10, 0x8769, 4, 1, 26); v.setUint16(T + 26, 2, true); entry(T + 28, 0x9003, 2, 20, 56); entry(T + 40, 0x9004, 2, 20, 56); w(T + 56, text);
  const out = new Uint8Array(jpeg.length + x.length); out.set(jpeg.subarray(0, 2)); out.set(x, 2); out.set(jpeg.subarray(2), 2 + x.length); return out;
}
const bytesOf = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a)), no) : no(new Error('The photo could not be made.'))), 'image/jpeg', .93));
async function dateIn(file) { // when a chosen photo was taken
  try { const s = new TextDecoder('latin1').decode(await file.slice(0, 262144).arrayBuffer()); const all = [...s.matchAll(/((?:19|20)\d\d):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/g)].map((m) => +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])).filter((x) => x > 0 && x <= Date.now() + 864e5); if (all.length) return Math.min(...all); } catch { /* no date inside */ }
  return file.lastModified || Date.now();
}
// The orange date a 1990s camera burned into the corner: seven little bars a figure, year first, as on the prints
const BARS = { a: 'M1.6 0H8.4', b: 'M10 1.6V7.4', c: 'M10 10.6V16.4', d: 'M1.6 18H8.4', e: 'M0 10.6V16.4', f: 'M0 1.6V7.4', g: 'M1.6 9H8.4' };
const LIT = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd'];
function dateMark(at, w, h) { // -> the strokes and where they go in a picture of w by h
  const t = new Date(at); let x = 6; let d = 'M0 -1V3.4'; const text = `${two(t.getFullYear() % 100)} ${String(t.getMonth() + 1).padStart(2)} ${String(t.getDate()).padStart(2)}`;
  for (const ch of text) { if (ch !== ' ') { for (const b of LIT[+ch]) d += BARS[b].replace(/^M([\d.]+)/, (_, n) => `M${+n + x}`).replace(/H([\d.]+)/, (_, n) => `H${+n + x}`); } x += ch === ' ' ? 12 : 15; }
  const s = Math.min(w, h); const u = s * .034 / 18; return { d, m: [u, 0, -.09 * u, u, w - s * .07 - (x - 5) * u, h - s * .065 - 18 * u] };
}
function burn(canvas, at) {
  const k = dateMark(at, canvas.width, canvas.height); const x = canvas.getContext('2d'); const p = new Path2D(k.d); x.save(); x.setTransform(...k.m); x.lineCap = 'round';
  x.shadowColor = '#ff3c00'; x.shadowBlur = 7 * k.m[0]; x.strokeStyle = '#ff5a10'; x.lineWidth = 2.7; x.stroke(p); x.shadowBlur = 0; x.strokeStyle = '#ff9a3c'; x.lineWidth = 1.5; x.stroke(p); x.restore();
}
let bench = null; // one hidden darkroom for the finished photos
async function print(source, opt) {
  bench ||= { canvas: document.createElement('canvas') }; bench.lab ||= lab(bench.canvas);
  if (!bench.lab?.draw(source, { w: source.width, h: source.height, ...opt })) { bench.lab?.end(); bench = null; throw new Error('This browser cannot develop photos.'); }
  return bytesOf(bench.canvas);
}
const flat = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { alpha: false }); x.imageSmoothingQuality = 'high'; paint(x); return c; };
const free = (c) => { c.width = c.height = 1; }; // phones are slow to give a canvas back

async function frame(source, at, extra) {
  const film = set.film; const leak = set.leaks && Math.random() < 3 / 25 ? (Math.random() < .7 ? 1 : 2) : 0; // three of the 25 frames on his roll caught light
  if (set.n >= ROLL) { set.roll++; set.n = 0; } set.n++; keep();
  const t = new Date(at); const stamp = `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}.${two(t.getMinutes())}.${two(t.getSeconds())}`;
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 5); const base = `Film ${stamp} ${tag.slice(-4)}`;
  const one = async (kind, name) => {
    const s = { id: `${tag}${kind ? '' : '-clean'}`, name: `${name}.jpg`, roll: set.roll, at, bytes: dated(await print(source, { film, ev: extra ? 0 : ev, leak: kind, side: Math.random() < .5 ? 1 : -1 }), at) };
    try { await hold(s); note(1); } catch { D.showToast('No room to keep this photo on the device. Save it from the picture at the bottom.', 'error'); }
    return s;
  };
  if (set.date) burn(source, at); // before the film sees it, as in the camera
  const s = await one(leak, base); const shot = { ...s, no: set.n, bytes: null, twin: leak ? { id: `${tag}-clean`, name: `${base} without the light.jpg` } : null, url: URL.createObjectURL(new Blob([s.bytes], { type: 'image/jpeg' })) }; shots.push(shot);
  if (leak) { await one(0, `${base} without the light`); if (shot.gone) await drop(shot.twin.id).catch(() => {}); } // so a surprise never costs the picture
  while (shots.length > 40) { const old = shots.shift(); URL.revokeObjectURL(old.url); }
  return shots.at(-1);
}

// ---------- the camera ----------
let ev = 0;
const why = (e) => (e?.name === 'NotAllowedError' ? 'The camera is not allowed for this page. Allow it in the browser’s settings for ibadhasan.com, then try again.' : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? 'No camera was found on this device.' : e?.name === 'NotReadableError' ? 'Another app is using the camera.' : e?.message || 'The camera did not start.');
let clickCtx = null;
function click() { // a shutter: two short ticks of noise
  if (!set.sound) return;
  try {
    const c = clickCtx ||= new (window.AudioContext || window.webkitAudioContext)(); c.resume?.();
    for (const [at, len, f, vol] of [[0, .018, 2600, .5], [.045, .03, 1500, .35]]) { const b = c.createBuffer(1, c.sampleRate * len, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; const s = c.createBufferSource(); s.buffer = b; const q = c.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = f; q.Q.value = .8; const g = c.createGain(); g.gain.value = vol; s.connect(q).connect(g).connect(c.destination); s.start(c.currentTime + at); }
  } catch { /* silent then */ }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sprite = (id) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${{ x: '<path d="M6 6l12 12M18 6L6 18"/>', flash: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>', timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.5h5"/>', date: '<path d="M5.5 7h5v10h-5M6.5 12h4M16.5 7v10"/>', leak: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', turn: '<rect x="4" y="8" width="16" height="10.7" rx="1"/><path d="M8 4.5h8M14 2.5l2 2-2 2"/>', flip: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7M20 4v4.7h-4.7M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 20v-4.7h4.7"/>', back: '<path d="M15 5l-7 7 7 7"/>' }[id]}</svg>`;

async function open() {
  if (cam) return;
  const el = document.createElement('div'); el.className = 'fc-cam'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Film camera'); el.tabIndex = -1;
  el.innerHTML = `<div class="fc-top"><button data-act="close" aria-label="Close the camera">${sprite('x')}</button><span class="fc-count" aria-live="polite"></span>
      <span class="fc-tools"><button data-act="flash" aria-label="Flash">${sprite('flash')}</button><button data-act="timer" aria-label="Timer">${sprite('timer')}<i></i></button><button data-act="date" aria-label="Date in the corner">${sprite('date')}</button><button data-act="leaks" aria-label="Light leaks">${sprite('leak')}</button><button data-act="turn" aria-label="Turn the frame">${sprite('turn')}</button></span></div>
    <div class="fc-view"><div class="fc-frame"><canvas></canvas><svg class="fc-date" aria-hidden="true" hidden><path/><path/></svg><div class="fc-black"></div><b class="fc-tick" hidden></b></div><p class="fc-say">Starting the camera…</p></div>
    <label class="fc-ev"><span>Darker</span><input type="range" min="-1.5" max="1.5" step="0.1" value="0" aria-label="Brightness"><span>Brighter</span></label>
    <div class="fc-films" role="radiogroup" aria-label="Film">${Object.entries(FILMS).map(([id, f]) => `<button role="radio" data-film="${id}" title="${D.esc(f.about)}">${D.esc(f.name)}</button>`).join('')}</div>
    <div class="fc-keys"><button class="fc-last" data-act="last" aria-label="The last photo" disabled></button><button class="fc-shoot" data-act="shoot" aria-label="Take a photo" disabled></button><button class="fc-flip" data-act="flip" aria-label="Other camera">${sprite('flip')}</button></div>
    <div class="fc-look" hidden><div class="fc-top"><button data-act="unlook" aria-label="Back to the camera">${sprite('back')}</button><span class="fc-count"></span></div><div class="fc-pic"><img alt="The last photo"></div>
      <div class="fc-acts"><button data-act="save">Save to this device</button><button data-act="bin">Throw away</button></div></div>`;
  const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.setAttribute('playsinline', '');
  const c = cam = { el, video, canvas: el.querySelector('canvas'), stream: null, lab: null, turned: false, off: [], busy: false, run: 0, back: document.activeElement };
  el.querySelector('.fc-view').prepend(video); // in the page, or an iPhone may not run it
  document.body.append(el); document.body.classList.add('filming'); el.focus({ preventScroll: true }); ev = 0;
  const on = (t, n, f) => { t.addEventListener(n, f); c.off.push(() => t.removeEventListener(n, f)); };
  on(el, 'click', onCam); on(el.querySelector('.fc-ev input'), 'input', (e) => { ev = Math.abs(+e.target.value) < .15 ? 0 : +e.target.value; });
  on(el.querySelector('.fc-ev input'), 'dblclick', (e) => { e.target.value = 0; ev = 0; });
  on(window, 'resize', fit); on(document, 'visibilitychange', () => { if (document.hidden) stopStream(); else if (!c.stream) start(); });
  on(document, 'keydown', (e) => { if (!el.contains(e.target) && e.target !== document.body) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (looking()) unlook(); else close(); } else if ((e.key === ' ' || e.key === 'Enter') && !looking() && !e.target.closest('button, input')) { e.preventDefault(); shoot(); } });
  c.lab = lab(c.canvas); paintCam(); if (!c.lab) { say('This browser cannot draw the film. Try Safari or Chrome.'); return; }
  await start();
}
const say = (t) => { const p = cam?.el.querySelector('.fc-say'); if (p) { p.textContent = t; p.hidden = !t; } };
const looking = () => cam && !cam.el.querySelector('.fc-look').hidden;
function stopStream() { if (!cam) return; cam.run++; cam.stream?.getTracks().forEach((t) => t.stop()); cam.stream = null; cam.video.srcObject = null; cam.el.querySelector('.fc-shoot').disabled = true; cam.lock?.release?.().catch(() => {}); }
async function start() {
  const c = cam; if (!c) return; stopStream(); const run = c.run;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera for web pages.');
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: set.face }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } } });
    if (cam !== c || c.run !== run) { s.getTracks().forEach((t) => t.stop()); return; }
    c.stream = s; c.track = s.getVideoTracks()[0]; c.video.srcObject = s; c.mine = (c.track.getSettings?.().facingMode || set.face) === 'user';
    c.track.addEventListener('ended', () => { if (cam === c && c.run === run) { stopStream(); say('The camera stopped. Close and open it again.'); } });
    await c.video.play(); say(''); c.el.querySelector('.fc-shoot').disabled = false; paintCam(); fit(); loop(run);
    navigator.wakeLock?.request('screen').then((l) => { if (cam === c && c.run === run) c.lock = l; else l.release(); }).catch(() => {});
  } catch (e) { if (cam === c && c.run === run) say(why(e)); }
}
// The part of the camera's picture inside the frame: 3 by 2, as 35 mm film is
function cut() {
  const { videoWidth: w, videoHeight: h } = cam.video; if (!w || !h) return null;
  let r = w >= h ? 3 / 2 : 2 / 3; if (cam.turned) r = 1 / r;
  const cw = Math.min(1, h * r / w); const ch = Math.min(1, w / r / h); return { r, crop: [(1 - cw) / 2, (1 - ch) / 2, cw, ch], w: Math.round(w * cw), h: Math.round(h * ch) };
}
function fit() {
  if (!cam) return; const k = cut(); if (!k) return; const box = cam.el.querySelector('.fc-view'); const f = cam.el.querySelector('.fc-frame');
  const w = Math.min(box.clientWidth, box.clientHeight * k.r); f.style.width = `${Math.floor(w)}px`; f.style.height = `${Math.floor(w / k.r)}px`; cam.ratio = k.r;
  const dpr = Math.min(devicePixelRatio || 1, 2, 1500 / Math.max(w, w / k.r)); cam.pw = Math.max(2, Math.round(w * dpr)); cam.ph = Math.max(2, Math.round(w / k.r * dpr)); paintDate();
}
function paintDate() {
  const s = cam?.el.querySelector('.fc-date'); if (!s) return; s.toggleAttribute('hidden', !set.date || !cam.ratio); if (!set.date || !cam.ratio) return;
  const w = 1000 * Math.max(1, cam.ratio); const h = w / cam.ratio; const k = dateMark(Date.now(), w, h); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.classList.toggle('mono', !!FILMS[set.film].mono);
  s.querySelectorAll('path').forEach((p) => { p.setAttribute('d', k.d); p.setAttribute('transform', `matrix(${k.m.join(' ')})`); });
}
function loop(run) {
  const c = cam; let last = 0;
  const tick = (now) => {
    if (cam !== c || c.run !== run) return;
    if (now - last > 30 && !looking()) { last = now; const k = cut(); if (k) { if (k.r !== c.ratio || !c.pw) fit(); c.lab.draw(c.video, { w: c.pw, h: c.ph, crop: k.crop, film: set.film, ev, rough: .45 }); c.el.classList.add('live'); } }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function paintCam() {
  if (!cam) return; const q = (s) => cam.el.querySelector(s); const caps = cam.track?.getCapabilities?.() || {}; cam.torch = !!caps.torch;
  q('.fc-frame').classList.toggle('mine', !!cam.mine); q('.fc-count').textContent = `${rollName(set.roll)}  ${set.n} of ${ROLL}`;
  const tog = (a, on, text) => { const b = q(`[data-act="${a}"]`); b.setAttribute('aria-pressed', String(!!on)); b.title = text; };
  q('[data-act="flash"]').hidden = !(cam.torch || cam.mine); tog('flash', set.flash, set.flash ? 'Flash on' : 'Flash off');
  tog('timer', set.timer, set.timer ? `Timer: ${set.timer} seconds` : 'Timer off'); q('[data-act="timer"] i').textContent = set.timer || '';
  tog('date', set.date, set.date ? 'The date goes in the corner' : 'No date in the corner'); paintDate(); tog('leaks', set.leaks, set.leaks ? 'Light leaks now and then' : 'No light leaks'); tog('turn', cam.turned, 'Turn the frame');
  cam.el.querySelectorAll('[data-film]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.film === set.film)));
  const s = shots.at(-1); const l = q('.fc-last'); l.disabled = !s; l.style.backgroundImage = s ? `url("${s.url}")` : '';
}
async function shoot() {
  const c = cam; if (!c || c.busy || !c.stream) return; c.busy = true; const run = c.run; const same = () => cam === c && c.run === run;
  let source = null; const tick = c.el.querySelector('.fc-tick'); const lit = set.flash && (c.torch || c.mine);
  try {
    c.counting = true; for (let t = set.timer; t > 0; t--) { tick.hidden = false; tick.textContent = t; await wait(1000); if (!same() || !c.counting) return; }
    c.counting = false; tick.hidden = true;
    if (lit) { if (c.mine) { c.el.classList.add('lit'); await wait(450); } else { await c.track.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {}); await wait(650); } if (!same()) return; }
    const k = cut(); const f = Math.min(1, LONG / Math.max(k.w, k.h)); const w = Math.round(k.w * f); const h = Math.round(k.h * f); const { videoWidth: vw, videoHeight: vh } = c.video;
    source = flat(w, h, (x) => x.drawImage(c.video, k.crop[0] * vw, k.crop[1] * vh, k.w, k.h, 0, 0, w, h));
    click(); D.haptic?.('tick'); c.el.classList.remove('shut'); void c.el.offsetWidth; c.el.classList.add('shut');
    if (lit) { c.el.classList.remove('lit'); if (!c.mine) c.track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}); }
    await frame(source, Date.now()); paintCam(); send();
  } catch (e) { D.showToast(e.message || 'That photo did not work.', 'error'); } finally { if (source) free(source); tick.hidden = true; c.el.classList.remove('lit'); c.counting = false; c.busy = false; }
}
function look() { const s = shots.at(-1); if (!s) return; const l = cam.el.querySelector('.fc-look'); l.hidden = false; l.querySelector('img').src = s.url; mark(); l.querySelector('[data-act="unlook"]').focus({ preventScroll: true }); }
function unlook() { cam.el.querySelector('.fc-look').hidden = true; paintCam(); }
function mark() { const s = shots.at(-1); const t = cam?.el.querySelector('.fc-look .fc-count'); if (t && s) t.textContent = s.sent ? 'In the Gallery' : 'On this device, waiting for your PC'; if (!cam && root) tellPage(); }
async function onCam(e) {
  const film = e.target.closest('[data-film]')?.dataset.film; if (film) { set.film = film; keep(); D.haptic?.('tick'); paintCam(); return; }
  const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
  if (a === 'close') close(); else if (a === 'last') look(); else if (a === 'unlook') unlook();
  else if (a === 'shoot') { if (cam.busy && cam.counting) { cam.counting = false; cam.el.querySelector('.fc-tick').hidden = true; } else shoot(); }
  else if (a === 'flip') { if (cam.busy) return; set.face = set.face === 'user' ? 'environment' : 'user'; keep(); start(); }
  else if (a === 'turn') { cam.turned = !cam.turned; fit(); paintCam(); }
  else if (a === 'flash' || a === 'leaks' || a === 'date') { set[a] = !set[a]; keep(); paintCam(); D.showToast(cam.el.querySelector(`[data-act="${a}"]`).title); }
  else if (a === 'timer') { set.timer = { 0: 3, 3: 10, 10: 0 }[set.timer] ?? 0; keep(); paintCam(); }
  else if (a === 'save') saveOut(shots.at(-1));
  else if (a === 'bin') {
    const s = shots.at(-1); if (!s || !await D.showConfirm('Throw this photo away?', s.sent ? 'It goes to the Recycle Bin in the Vault.' : 'It has not left this device, so it cannot be brought back.', 'Throw away')) return;
    const bin = (name) => D.postJSON('/api/drive/delete', { path: `${TOP}/${rollName(s.roll)}/${name}` });
    try {
      if (sending && (!s.sent || s.twin)) await sending;
      if (s.sent) await bin(s.name); else await drop(s.id);
      if (s.twin) { s.gone = true; const here = await held(s.twin.id); await drop(s.twin.id); if (s.sent && !here) await bin(s.twin.name).catch((e) => { if (e.status !== 404) throw e; }); } // the same photo without the light goes too
      shots.splice(shots.indexOf(s), 1); URL.revokeObjectURL(s.url); known = false; if (cam) { if (shots.length) look(); else unlook(); } } catch (err) { D.showToast(err.message, 'error'); }
  }
}
async function saveOut(s) {
  if (!s) return; const file = new File([await (await fetch(s.url)).blob()], s.name, { type: 'image/jpeg' });
  if (touch() && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') D.showToast('This device did not allow it.', 'error'); } return; }
  const a = document.createElement('a'); a.href = s.url; a.download = s.name; document.body.append(a); a.click(); a.remove();
}
/** The phone's Back: from the photo to the camera, from the camera to the page. */
export function back() { if (looking()) unlook(); else close(); }
export const leave = () => close();
function close() {
  const c = cam; if (!c) return; stopStream(); for (const f of c.off) f(); cam = null; c.lab?.end(); bench?.lab?.end(); bench = null; c.el.remove(); document.body.classList.remove('filming');
  c.back?.focus?.({ preventScroll: true }); if (D.current() === 'filmcam') { paint(); load(); }
}

// ---------- the page: the rolls as contact sheets ----------
export function init(deps) {
  D = deps; root = document.getElementById('filmcam-body');
  if (D.person) { TOP = `${D.mine}/Film camera`; KEEP = D.mineKey(KEEP); LEFT = D.mineKey(LEFT); try { set = { ...set, roll: 1, n: 0, ...JSON.parse(localStorage.getItem(KEEP) || '{}') }; } catch { /* first time */ } if (!FILMS[set.film]) set.film = 'kleve'; }
  if (!document.querySelector('link[data-filmcam-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/filmcam.css?v=3', import.meta.url).href; l.setAttribute('data-filmcam-css', ''); document.head.append(l); }
  root.addEventListener('click', onPage);
  root.addEventListener('change', (e) => { if (e.target.matches('input[type=file]')) { const f = [...e.target.files]; e.target.value = ''; developAll(f); } else if (e.target.matches('[data-date]')) { set.date = e.target.checked; keep(); } });
  addEventListener('online', () => send());
}
let rolls = [];
export function show(fresh) { paint(); load(); if (fresh && touch()) open(); }
function paint() {
  if (!root) return;
  root.innerHTML = `<div class="fc-page"><div class="fc-start"><button class="btn btn-primary" data-act="open">${D.icon('camera')}Open the camera</button><button class="btn" data-act="pick">${D.icon('image')}Develop photos you have</button><input type="file" accept="image/*" multiple hidden></div>
    <div class="fc-pickfilm" role="radiogroup" aria-label="Film">${Object.entries(FILMS).map(([id, f]) => `<button role="radio" data-film="${id}" aria-checked="${id === set.film}"><b>${D.esc(f.name)}</b><span>${D.esc(f.about)}</span></button>`).join('')}</div>
    <label class="fc-dated"><input type="checkbox" data-date${set.date ? ' checked' : ''}><span>The orange date in the corner, as cameras did in the 90s. A photo you already have gets the day it was taken.</span></label>
    <p class="fc-note" role="status"></p><div class="fc-rolls"></div></div>`;
  tellPage(); paintRolls();
}
async function tellPage() {
  const p = root?.querySelector('.fc-note'); if (!p || working) return; const n = (await waiting()).length; if (working) return;
  p.textContent = n ? `${n} ${n === 1 ? 'photo is' : 'photos are'} on this device, ${problem ? `and could not go to your PC: ${problem}` : 'waiting for your PC.'}` : '';
}
// the same list for somebody whose rolls are not in the Gallery: read folder by folder, the last six
async function ownRolls() {
  const list = async (p) => (await D.api(`/api/drive/list?path=${encodeURIComponent(p)}`).catch((e) => { if (e.status === 404) return { items: [] }; throw e; })).items;
  const dirs = (await list(TOP)).filter((x) => x.type === 'folder' && /^Roll \d+$/.test(x.name)).sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true })).slice(0, 6);
  return { items: (await Promise.all(dirs.map((x) => list(`${TOP}/${x.name}`)))).flat().filter((x) => x.type === 'file'), next: null };
}
async function load() {
  try {
    const d = D.person ? await ownRolls() : await D.api(`/api/photos/list?view=all&limit=300&dir=${encodeURIComponent(TOP)}`); const by = new Map();
    for (const it of d.items) { const m = /\/Roll (\d+)\//.exec(it.path); if (!m) continue; const n = +m[1]; if (!by.has(n)) by.set(n, []); by.get(n).push(it); }
    rolls = [...by].sort((a, b) => b[0] - a[0]).map(([n, items]) => ({ n, items: items.sort((a, b) => a.name.localeCompare(b.name)) })); known = true;
    const top = rolls[0]; if (top && d.next === null) { const c = top.items.filter((i) => !/without the light/.test(i.name)).length; if (top.n > set.roll) { set.roll = top.n; set.n = c; keep(); } else if (top.n === set.roll && c > set.n) { set.n = Math.min(ROLL, c); keep(); } } // another device went on with the roll
    if (cam) paintCam(); else paintRolls();
  } catch { if (!known && !cam) paintRolls(true); }
}
function paintRolls(asleep) {
  const box = root?.querySelector('.fc-rolls'); if (!box) return;
  if (!rolls.length) { box.innerHTML = `<p class="fc-empty">${asleep ? 'The rolls are on your PC, and it is not answering. The camera works anyway.' : 'No photos yet. Each roll holds 36 and becomes a folder in the Gallery.'}</p>`; return; }
  box.innerHTML = rolls.map((r) => { let no = 0; return `<section><h2>${rollName(r.n)}<small>${r.items.length} ${r.items.length === 1 ? 'photo' : 'photos'}</small></h2><div class="fc-sheet">${r.items.map((it, i) => { const twin = /without the light/.test(it.name); if (!twin) no++; return `<button data-roll="${r.n}" data-i="${i}" aria-label="Frame ${no}${twin ? ', without the light' : ''}"><span><img src="${D.esc(D.picUrl(it.thumb))}" alt="" loading="lazy"></span><i>${no}${twin ? 'A' : ''}</i></button>`; }).join('')}</div></section>`; }).join('');
}
let working = false;
async function onPage(e) {
  const film = e.target.closest('[data-film]'); if (film) { set.film = film.dataset.film; keep(); root.querySelectorAll('[data-film]').forEach((b) => b.setAttribute('aria-checked', String(b === film))); return; }
  const f = e.target.closest('[data-roll]'); if (f) { const r = rolls.find((x) => x.n === +f.dataset.roll); if (r) D.openLightbox(r.items[+f.dataset.i], r.items, 'photos'); return; }
  const a = e.target.closest('[data-act]')?.dataset.act; if (a === 'open') open(); else if (a === 'pick' && !working) root.querySelector('input[type=file]').click();
}
async function developAll(files) {
  if (!files.length || working) return; working = true; let done = 0; const tell = (t) => { const p = root.querySelector('.fc-note'); if (p) p.textContent = t; };
  for (const [i, f] of files.entries()) {
    tell(`Developing ${i + 1} of ${files.length}…`); const url = URL.createObjectURL(f); let c = null;
    try {
      const im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, LONG / Math.max(im.naturalWidth, im.naturalHeight)); const w = Math.round(im.naturalWidth * k); const h = Math.round(im.naturalHeight * k);
      c = flat(w, h, (x) => x.drawImage(im, 0, 0, w, h)); await frame(c, await dateIn(f), true); done++;
    } catch { D.showToast(`${f.name} could not be opened.`, 'error'); } finally { URL.revokeObjectURL(url); if (c) free(c); }
  }
  working = false; if (!cam) { bench?.lab?.end(); bench = null; } tell(''); if (done) { D.showToast(`${done} ${done === 1 ? 'photo' : 'photos'} developed. The originals are as they were.`, 'success'); send(); } tellPage();
}
