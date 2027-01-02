// quran.js: the Quran in The Lair (2 Jan 2027). The 15-line mushaf as it is printed, read by Abdul Rahman Al-Majid.
//   home   where somebody stopped, written large from the print itself, and the surahs
//   read   the pages: an open book on a computer, one page on a phone; an ayah is tapped to hear it, or repeated to learn it
//   word   the same lines, larger, the meaning of every word below it
//   ayah   each ayah and its translation
// The pages, the places of the words and the recitation are on the PC (lair-server quran.js); nothing of them is in this repo.
// A page that was opened stays on the device, so it is there at once and with the PC off. The place is kept per person.
// "Save offline" puts all of it on the device, recitation too; what is marked without a connection is sent later.
import { pager } from './mushaf.js?v=1';
let D; const $ = (id) => document.getElementById(id);
const night = () => document.documentElement.dataset.light === 'night';
const KEEP = 'lair-quran-v1'; const NOTE = 'lair.quran'; const MOST = 70; // pages kept on the device
const small = matchMedia('(max-width: 759.98px)'); const calm = matchMedia('(prefers-reduced-motion: reduce)');
let I = null; let pass = ''; let W = 1940; let H = 2717; let F = [190, 105, 1560, 2547]; // the lists; a page and its frame, in points of the picture
let size = { a: 100, t: 100 }; // how large the Arabic and the translation are, in hundredths; kept on the device
let st = { page: 1, key: '1:1', mode: 'home', tr: 'word', at: 0 };
let how = 'slide'; let pg = null; let spot = ''; let flash = ''; // the pages slide sideways, or scroll down (kept on the device); the row they stand in; the ayah the slider shows when another page is looked at than the one being read
let R = { s: 0, from: 1, to: 1, times: 0, pause: false, page: 0, first: '' }; // repeat: times 0 = off, 99 = until stopped; page = a whole page, from its first ayah
const mem = { page: new Map(), times: new Map(), pic: new Map() };
const esc = (v) => D.esc(v); const sur = (key) => I.surahs[Number(String(key).split(':')[0]) - 1]; const num = (key) => Number(String(key).split(':')[1]);
const nameOf = (key) => `${sur(key).name}, ayah ${num(key)}`; const shown = (p) => p + 1; // the number printed on the page
const clampPage = (p) => Math.max(1, Math.min(610, p));
const svg = (d, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
const PLAY = svg('<path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.700 4.100a.8.8 0 0 0-1.2.7z"/>', 1); const STOP = svg('<rect x="6.2" y="4.5" width="4" height="15" rx="1.2"/><rect x="13.800" y="4.5" width="4" height="15" rx="1.2"/>', 1); const DOWN = svg('<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>'); const TICK = svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>'); const MARK = svg('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4.300L6 20V5a1 1 0 0 1 1-1z"/>'); const AA = svg('<path d="M2.500 18 7.500 6l5 12M4.200 14h6.600"/><path d="M21 12.500V18M21 15.200a2.800 2.800 0 1 1-5.600 0 2.800 2.800 0 0 1 5.600 0z"/>'); const MORE = svg('<circle cx="6" cy="12" r="1.700"/><circle cx="12" cy="12" r="1.700"/><circle cx="18" cy="12" r="1.700"/>', 1); const BACK = svg('<path d="m15 6-6 6 6 6"/>');

// ---------- what comes from the PC, and what is kept here ----------
const store = { get: () => { try { return JSON.parse(localStorage.getItem(NOTE) || 'null') || {}; } catch { return {}; } }, set: (v) => { try { localStorage.setItem(NOTE, JSON.stringify(v)); } catch { /* full or private */ } } };
const box = () => caches.open(KEEP).catch(() => null);
const urlOf = (path) => `/quran-kept/${I?.v || 1}${path}`;
async function kept(path, as) { // pages do not change: the kept one is used first
  const all = await saved(path); if (all) return all[as](); const c = await box(); const k = urlOf(path); const have = c && await c.match(k).catch(() => null); if (have) return have[as]();
  let r; try { r = await D.fetchWithAuth(`${D.PC}/api/quran${path}`); } catch (e) { const older = await saved(path, true); if (older) return older[as](); throw e; } if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || 'The PC did not answer.'), { status: r.status });
  const body = await r.blob(); if (c) c.put(k, new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })).then(() => trim(c)).catch(() => {});
  return as === 'json' ? JSON.parse(await body.text()) : body;
}
let trimAt = 0;
async function trim(c) { if (Date.now() - trimAt < 20_000) return; trimAt = Date.now(); const l = (await c.keys()).filter((k) => /\/pic\//.test(k.url)); for (const k of l.slice(0, Math.max(0, l.length - MOST))) await c.delete(k); }
// ---------- all of it on the device (3 Jan 2027) ----------
// Its own store, which stays when somebody signs out (it is the same for everybody). The recordings lie in it in pieces,
// so a save that was cut off goes on where it was. The version is in each address: after a correction on the PC only
// what changed is fetched again, and until then the older one still opens without a connection.
const ALL = 'lair-quran-all-v1'; const PIECE = 8 * 1024 * 1024; const NOTE2 = 'lair.quran.all';
const canSave = typeof caches !== 'undefined' && isSecureContext; const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);
const sv = { on: false, wait: '', got: 0, total: 0, full: false, stop: false, looked: null, again: 0, lock: null };
const wish = () => { try { return JSON.parse(localStorage.getItem(NOTE2) || 'null') || {}; } catch { return {}; } }; const wishSet = (v) => { try { if (v) localStorage.setItem(NOTE2, JSON.stringify(v)); else localStorage.removeItem(NOTE2); } catch { /* private */ } };
const allBox = () => (canSave ? caches.open(ALL).catch(() => null) : Promise.resolve(null));
const addr = (path) => { const t = /^\/times\/\d+/.exec(path)?.[0]; return t ? `/quran-all/t${I?.tv || 0}${t}` : `/quran-all/v${I?.v || 1}${path}`; };
const tail = (url) => url.replace(/^.*?\/quran-all\/[tv]\d+/, ''); const pieces_ = (s) => Math.ceil(I.snd[s - 1] / PIECE);
async function saved(path, older) {
  if (!wish().any) return null; const c = await allBox(); if (!c) return null; if (!older) return (await c.match(addr(path)).catch(() => null)) || null;
  const t = tail(addr(path)); const k = (await c.keys().catch(() => [])).find((r) => tail(r.url) === t); return k ? c.match(k) : null;
}
const wanted = () => { const l = []; for (let p = 1; p <= 610; p++) l.push(`/page/${p}`, `/pic/${p}`, `/pic/${p}?ink=light`); for (let s = 1; s <= 114; s++) l.push(`/times/${s}`); const each = I.pgs / l.length; const all = l.map((path) => ({ path, b: each })); I.snd.forEach((n, i) => { for (let k = 0; k * PIECE < n; k++) all.push({ path: `/sound/${i + 1}/${k}`, s: i + 1, from: k * PIECE, b: Math.min(PIECE, n - k * PIECE) }); }); return all; };
async function look() { // what is here, read from the store itself: a browser may have cleared it
  if (!canSave || !I?.snd || sv.on) return []; const c = await allBox(); if (!c) return []; const have = new Set((await c.keys().catch(() => [])).map((r) => r.url.replace(/^https?:\/\/[^/]+/, '')));
  const l = wanted(); const miss = l.filter((x) => !have.has(addr(x.path))); sv.total = l.reduce((n, x) => n + x.b, 0); sv.got = sv.total - miss.reduce((n, x) => n + x.b, 0); sv.full = !miss.length; if (have.size && !wish().any) wishSet({ ...wish(), any: 1 }); paintSave(); return miss;
}
async function saveAll() {
  while (sv.on && sv.stop) await new Promise((ok) => setTimeout(ok, 100)); if (sv.on || sv.soon || !canSave || !I?.snd) return; sv.soon = true; try { await saveRun(); } finally { sv.soon = false; }
}
async function saveRun() {
  const miss = await look(); wishSet({ any: 1, want: 1 }); if (!miss.length) { wishSet({ any: 1 }); return; }
  try { navigator.storage?.persist?.().catch(() => {}); const e = await navigator.storage.estimate(); const need = sv.total - sv.got; if (e.quota && need > e.quota - e.usage) { wishSet({ any: 1 }); D.showToast(`This needs ${gb(need)}, and the device has room for about ${gb(Math.max(0, e.quota - e.usage))}.`, 'error'); return; } } catch { /* not told: it is tried */ }
  sv.on = true; sv.stop = false; sv.wait = ''; paintSave(); try { sv.lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may go off */ }
  const c = await allBox(); let n = 0; let halt = null; let newPass = null;
  const bring = async (x) => {
    for (let t = 0; ; t++) {
      if (sv.stop || halt) return; let r; let b;
      try { r = x.s ? await D.near(`/api/quran/sound/${x.s}?t=${encodeURIComponent(pass)}`, { headers: { Range: `bytes=${x.from}-${x.from + x.b - 1}` } }) : await D.fetchWithAuth(`${D.PC}/api/quran${x.path}`); if (r.ok) b = await r.blob(); } catch { r = null; }
      if (b && (x.s ? r.status === 206 && b.size === x.b : b.size)) { if (sv.stop) return; await c.put(addr(x.path), new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })); sv.got += x.b; paintSave(); return; }
      if (r?.status === 403 && x.s && t < 2) { newPass ||= refresh().catch(() => {}).finally(() => { newPass = null; }); await newPass; continue; } // the link ran out
      if (t >= 3) throw new Error('lost'); await new Promise((ok) => setTimeout(ok, 1000 * (t + 1)));
    }
  };
  const lane = async () => { while (n < miss.length && !halt && !sv.stop) await bring(miss[n++]).catch((e) => { halt ||= e; }); };
  await Promise.all([1, 2, 3, 4].map(lane)); sv.on = false; try { await sv.lock?.release(); } catch { /* gone already */ } sv.lock = null; clearTimeout(sv.again);
  if (sv.stop) { await look(); return; }
  if (halt?.name === 'QuotaExceededError') { wishSet({ any: 1 }); await look(); D.showToast('There is not enough room on this device for all of it.', 'error'); return; }
  const left = await look(); if (left.length) { sv.wait = navigator.onLine === false ? 'net' : 'pc'; paintSave(); sv.again = setTimeout(goOn, 20_000); return; } // it goes on by itself
  wishSet({ any: 1 }); const now = new Set(wanted().map((x) => addr(x.path))); for (const k of await c.keys()) if (!now.has(k.url.replace(/^https?:\/\/[^/]+/, ''))) await c.delete(k); D.showToast('The whole Quran is on this device now. It works without internet.', 'success');
}
const goOn = () => { if (wish().want && !sv.on && document.visibilityState === 'visible') saveAll().catch(() => {}); };
function saveStop() { sv.stop = true; sv.wait = ''; clearTimeout(sv.again); wishSet({ any: 1 }); paintSave(); }
async function saveGone() { saveStop(); while (sv.on) await new Promise((ok) => setTimeout(ok, 100)); for (const [s, u] of urls) if (s !== S) { URL.revokeObjectURL(u); urls.delete(s); } await caches.delete(ALL).catch(() => {}); wishSet(null); await look(); wishSet(null); D.showToast('Taken off this device. It is still on the PC.'); }
const pct = () => (sv.total ? Math.min(99, Math.floor(sv.got / sv.total * 100)) : 0);
const saveWord = () => (sv.full ? 'Saved' : sv.on && !sv.stop ? `Saving ${pct()}%` : sv.wait ? `Waiting, ${pct()}%` : sv.got ? `Go on saving, ${pct()}%` : `Save offline, ${gb(sv.total)}`);
let saveT2 = 0; function paintSave() { if (!saveT2) saveT2 = setTimeout(() => { saveT2 = 0; for (const b of document.querySelectorAll('.qr-sv')) { b.hidden = !sv.total; b.classList.toggle('done', sv.full); const w = saveWord(); const t = b.lastElementChild; if (t.textContent !== w) { t.textContent = w; b.setAttribute('aria-label', sv.full ? 'The whole Quran is saved on this device' : w); b.title = sv.full ? 'Saved on this device' : ''; b.firstElementChild.innerHTML = sv.full ? TICK : DOWN; } } const s = document.querySelector('#sheet.active .qr-svs'); if (s) s.innerHTML = saveText(); }, 150); }
const saveText = () => `<p class="qr-note">${sv.full ? `Every page, both translations and all 114 recitations are on this device, ${gb(sv.total)}. They work without internet and with the PC off.` : `${gb(sv.got)} of ${gb(sv.total)} is on this device. ${sv.wait === 'net' ? 'There is no internet right now. It goes on by itself when it is back.' : sv.wait ? 'The PC is not answering right now. It goes on by itself when it does.' : sv.on && !sv.stop ? 'Keep The Lair open until it is done. If it is closed, it goes on the next time.' : 'It goes on where it stopped.'}`}</p><div class="qr-svb">${sv.full ? '' : sv.on && !sv.stop || sv.wait ? '<button type="button" class="qr-c" data-save="stop">Pause</button>' : '<button type="button" class="qr-c" data-save="go">Go on</button>'}<button type="button" class="qr-c" data-save="gone">Take off this device</button></div>`;
function saveTap() {
  if (!sv.got && !sv.on && !sv.wait) { D.showToast(`Saving the whole Quran, ${gb(sv.total)}. Keep The Lair open until it is done.`); saveAll().catch(() => {}); return; }
  const el = D.openSheet('On this device', `<div class="qr-sheet qr-svs">${saveText()}</div>`); if (el._qs) return; el._qs = true;
  el.addEventListener('click', (e) => { const k = e.target.closest('[data-save]')?.dataset.save; if (!k) return; if (k === 'stop') saveStop(); else if (k === 'go') saveAll().catch(() => {}); else { D.closeSheet(); saveGone().catch(() => {}); } });
}
// a saved recording, as one file again. The next surah's is made ready while this one ends, so it goes on with the screen off
const urls = new Map();
async function sound(s) {
  if (urls.has(s)) return urls.get(s); if (!I?.snd || !wish().any) return ''; const c = await allBox(); if (!c) return ''; const l = [];
  for (let k = 0; k < pieces_(s); k++) { const r = await saved(`/sound/${s}/${k}`); if (!r) return ''; l.push(await r.blob()); } const b = new Blob(l, { type: 'audio/mp4' }); if (b.size !== I.snd[s - 1]) return '';
  if (!urls.has(s)) urls.set(s, URL.createObjectURL(b)); for (const k of [...urls.keys()]) if (urls.size > 3 && k !== S && k !== s) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); } return urls.get(s);
}
const once = (map, k, make) => { if (!map.has(k)) { const p = make(); map.set(k, p); p.catch(() => map.delete(k)); } return map.get(k); };
const page = (p) => once(mem.page, p, () => kept(`/page/${p}`, 'json').then((d) => { d.lines.forEach((l) => l.w.sort((a, b) => b[1] - a[1])); return d; }));
const times = (s) => once(mem.times, s, () => kept(`/times/${s}${I.tv ? `?t=${I.tv}` : ''}`, 'json'));
function pic(p) {
  const k_ = `${p}${night() ? 'n' : ''}`; const had = mem.pic.get(k_); if (had) { mem.pic.delete(k_); mem.pic.set(k_, had); return had; }
  const got = once(mem.pic, k_, () => kept(`/pic/${p}${night() ? '?ink=light' : ''}`, 'blob').then((b) => URL.createObjectURL(b)));
  for (const k of [...mem.pic.keys()].slice(0, Math.max(0, mem.pic.size - 12))) { if (document.querySelector(`#view-quran img[data-pic="${parseInt(k, 10)}"]`)) continue; mem.pic.get(k).then((u) => URL.revokeObjectURL(u)).catch(() => {}); mem.pic.delete(k); }
  return got;
}
let book = { recent: [], marks: [], known: {} }; let others = []; const OUT = () => D.mineKey('lair.quran.out'); const waiting = () => { try { const l = JSON.parse(localStorage.getItem(OUT()) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const waits = (l) => { try { if (l.length) localStorage.setItem(OUT(), JSON.stringify(l.slice(-400))); else localStorage.removeItem(OUT()); } catch { /* full or private */ } };
// Every change goes through this line, one after the other. Without an answer it waits here and is sent when the PC is back.
let sending = null;
function send(what, body) { if (D.isGuest()) return; waits([...waiting(), { what, body: { ...body, at: Date.now() }, id: `${Date.now()}${Math.random()}` }]); flush(); }
function flush() {
  sending ||= (async () => {
    for (let x = waiting()[0]; x; x = waiting()[0]) {
      let r = null; try { r = await D.postJSON(`/api/quran/${x.what}`, x.body); } catch (e) { if (!e?.status || e.status >= 500 || e.status === 401) return false; D.showToast(e.message, 'error'); freshAt = 0; }
      waits(waiting().filter((y) => y.id !== x.id)); if (waiting().length) continue;
      if (r?.recent) book.recent = r.recent; if (r?.known) book.known = r.known; if (r?.marks) { book.marks = r.marks; others = r.others || others; } if (r) { keepBook(); if (r.marks) changed(); } else refresh().then(changed).catch(() => {});
    } return true;
  })().catch(() => false).finally(() => { sending = null; }); return sending;
}
let freshAt = 0; let edits = 0; let asking = null; let moved = false; // what this person keeps; everybody's bookmarks; whether the place was changed since The Lair opened
function take(d) { if (I && I.v !== d.v) { mem.page.clear(); mem.times.clear(); mem.pic.clear(); } else if (I && I.tv !== d.tv) mem.times.clear(); I = d; [W, H] = d.size; F = d.frame; }
function placeFrom(last) { if (!last?.page) return; st.page = clampPage(last.page); st.key = last.key || '1:1'; st.at = last.at || 0; if (last.tab === 'word' || last.tab === 'ayah') st.tr = last.tab; }
function refresh() { // the PC's answer; what is kept here is shown until then
  asking ||= (async () => {
    if (!D.isGuest() && waiting().length && !sending) await Promise.race([flush(), new Promise((ok) => setTimeout(ok, 6000))]); const was = edits; const d = await D.api('/api/quran'); const { pass: p, me, book: b, others: o, ...index } = d; take(index); pass = p; freshAt = Date.now(); box().then((c) => c?.put('/quran-kept/index', new Response(JSON.stringify(index)))).catch(() => {});
    if (!D.isGuest()) { if (b && was === edits && !waiting().length) book = { recent: b.recent || [], marks: b.marks || [], known: b.known || {} }; others = o || []; } const newer = !moved && !on && (me?.at || 0) > (st.at || 0); if (newer) placeFrom(me); keepBook(); look().then(goOn).catch(() => {}); return newer;
  })().finally(() => { asking = null; }); return asking;
}
const keepBook = () => { knownNow = null; store.set({ ...store.get(), book, others, pass }); };
async function load(again) {
  if (!I) {
    const c = await box(); const r = c && await c.match('/quran-kept/index').catch(() => null); const d = r && await r.json().catch(() => null); const mine = store.get();
    if (d?.wc && !I) { take(d); pass = mine.pass || ''; } if (mine.book) book = { recent: [], marks: [], known: {}, ...mine.book }; others = mine.others || []; if (!moved) placeFrom(mine); if (mine.tr === 'word' || mine.tr === 'ayah') st.tr = mine.tr; if (mine.rep) R = { ...R, pause: !!mine.rep.pause }; if (mine.size) size = { ...size, ...mine.size }; if (mine.how === 'scroll') how = 'scroll'; if (I) look().catch(() => {});
  }
  if (!I || again) await refresh(); else if (Date.now() - freshAt > 20_000) refresh().then((newer) => { if (D.here() && st.mode === 'home') { if (newer) draw(); else homeBits(); } else marks(); }).catch(() => { /* the PC is off: what is kept here stays */ });
}
let saveT = 0; let stayT = 0;
function save() {
  moved = true; st.at = Date.now(); const tab = st.mode === 'home' ? store.get().tab || 'read' : st.mode; const v = { page: st.page, key: st.key, tab, tr: st.tr, at: st.at, rep: { pause: R.pause }, size }; store.set({ ...store.get(), ...v });
  clearTimeout(saveT); saveT = setTimeout(() => { if (!D.isGuest()) D.postJSON('/api/quran/place', { page: v.page, key: v.key, tab }).catch(() => { /* kept here; sent with the next one */ }); }, 1500);
  clearTimeout(stayT); stayT = setTimeout(() => { book.recent = lately(book.recent, { page: v.page, key: v.key, at: Date.now() }); keepBook(); send('place', { page: v.page, key: v.key, tab, stay: true }); }, 6000); // stayed on it: one of the last pages read
}
// a reading goes on over many pages: it stays one entry and moves along (the same on the PC)
const lately = (list, e) => { const l = list.filter((r) => r.page !== e.page); const f = l[0]; if (f && Math.abs(f.page - e.page) <= 2 && e.at - f.at < 3600_000) l.shift(); return [e, ...l].slice(0, 12); };

// ---------- bookmarks, and what is known by heart ----------
let knownNow = null; const sets = () => { if (!knownNow) { knownNow = new Map(); for (const [s, t] of Object.entries(book.known || {})) { const o = new Set(); for (const p of String(t).split(',')) { const [x, y] = p.split('-').map(Number); for (let i = x; x && i <= (y || x); i++) o.add(i); } knownNow.set(Number(s), o); } } return knownNow; };
const knows = (key) => { const [s, n] = key.split(':').map(Number); return !!sets().get(s)?.has(n); };
const words_ = (s) => I.wc[s - 1].reduce((x, y) => x + y, 0); let allWords = 0;
const knownOf = (s) => [...(sets().get(s) || [])].reduce((x, n) => x + (I.wc[s - 1][n - 1] || 0), 0);
const share = (x) => { const p = x * 100; return p >= 99.95 ? '100%' : p === 0 ? '0%' : p < 0.1 ? '0.1%' : p < 10 ? `${p.toFixed(1)}%` : `${Math.min(99, Math.round(p))}%`; };
const whole = () => { allWords ||= I.surahs.reduce((x, s) => x + words_(s.n), 0); return [...sets().keys()].reduce((x, s) => x + knownOf(s), 0) / allWords; };
const ranges = (keys) => { const l = []; for (const k of keys) { const [s, n] = k.split(':').map(Number); const z = l[l.length - 1]; if (z && z.s === s && z.to === n - 1) z.to = n; else l.push({ s, from: n, to: n }); } return l; };
const keysOf = (d) => [...new Set(d.lines.flatMap((l) => l.w.map((w) => w[0])))];
function changed() { marks(); if (st.mode === 'home') homeBits(); known_(); paintPlay(); }
function setKnown(keys, yes) {
  edits++; const m = new Map([...sets()].map(([s, o]) => [s, new Set(o)])); for (const k of keys) { const [s, n] = k.split(':').map(Number); if (!m.has(s)) m.set(s, new Set()); if (yes) m.get(s).add(n); else m.get(s).delete(n); }
  book = { ...book, known: Object.fromEntries([...m].filter(([, o]) => o.size).map(([s, o]) => [s, ranges([...o].sort((x, y) => x - y).map((n) => `${s}:${n}`)).map((r) => (r.from === r.to ? r.from : `${r.from}-${r.to}`)).join(',')])) }; keepBook(); changed();
  send('known', { list: ranges(keys), on: yes });
}
function setMark(key, p, yes) {
  edits++; book = { ...book, marks: [...(yes ? [{ page: p, key, at: Date.now() }] : []), ...book.marks.filter((m) => m.key !== key)].slice(0, 60) }; keepBook(); changed(); D.showToast(yes ? `Bookmark: ${nameOf(key)}` : 'Bookmark taken away');
  send('mark', { key, page: p, on: yes });
}
const markHere = () => book.marks.find((m) => (st.mode === 'read' && two ? visible(m.page) : m.page === st.page));

// ---------- pieces of a page ----------
const frameBox = [F[0] - 22, F[1] - 22, F[2] + 44, F[3] + 44];
const cut = (p, x0, x1, y0, y1, more = '') => { const w = x1 - x0; const h = y1 - y0; return `<span class="qr-cut" style="aspect-ratio:${w}/${h};${more}"><img data-pic="${p}" alt="" draggable="false" style="width:${(W / w * 100).toFixed(3)}%;left:${(-x0 / w * 100).toFixed(3)}%;top:${(-y0 / h * 100).toFixed(3)}%"></span>`; };
const inkOf = (p) => kept(`/pic/${p}${night() ? '?ink=light' : ''}`, 'blob');
function fill(root) { for (const im of root.querySelectorAll('img[data-pic]:not([src])')) pic(Number(im.dataset.pic)).then((u) => { im.onload = () => im.classList.add('in'); im.src = u; }).catch(() => im.closest('.qr-page')?.classList.add('lost')); }
const runs = (d, key) => d.lines.flatMap((l) => { const w = l.w.filter((x) => x[0] === key); return w.length ? [{ l, x0: Math.max(F[0] + 32, Math.min(...w.map((x) => x[1]))), x1: Math.min(F[0] + F[2] - 34, Math.max(...w.map((x) => x[2]))), y0: l.y[0], y1: l.y[1], w }] : []; });
// a long piece is shown in two halves on a phone, parted between two words
function halves(r) {
  if (r.x1 - r.x0 < F[2] * 0.6 || r.w.length < 3) return [r]; const mid = (r.x0 + r.x1) / 2; let k = 1; for (let i = 1; i < r.w.length; i++) if (Math.abs(r.w[i][2] - mid) < Math.abs(r.w[k][2] - mid)) k = i;
  if (k === r.w.length - 1 && r.w[k][3] === 0) k--; if (k < 1) return [r]; const x = (r.w[k][2] + r.w[k - 1][1]) / 2; return [{ ...r, x0: x, w: r.w.slice(0, k) }, { ...r, x1: x, w: r.w.slice(k) }];
}

// ---------- the opening ----------
function ago(at) {
  if (!at) return ''; const d = new Date(at); const n = new Date(); const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const gone = Math.round((day(n) - day(d)) / 86400000);
  if (gone <= 0) return Date.now() - at < 20 * 60_000 ? 'You were just here.' : d.getHours() < 4 && n.getHours() >= 5 ? 'You stopped here last night.' : 'You stopped here today.'; if (gone === 1) return d.getHours() >= 18 ? 'You stopped here last night.' : 'You stopped here yesterday.';
  return `You stopped here on ${d.toLocaleDateString('en-GB', gone < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}.`;
}
const tabs = (now) => `<div class="qr-tabs rm-g" role="group" aria-label="How to read">${[['read', 'Mushaf'], ['tr', 'Translation']].map(([k, n]) => `<button type="button" data-tab="${k}" aria-pressed="${k === now}">${n}</button>`).join('')}</div>`;
const markB = () => `<button type="button" class="qr-x qr-mk rm-g" data-do="mark" aria-label="Bookmark this page" title="Bookmark" aria-pressed="${!!markHere()}">${MARK}</button>`;
const sizeB = () => `<button type="button" class="qr-x qr-aa rm-g" data-do="size" aria-label="Size of the text" title="Size">${AA}</button>`;
const trTabs = () => `<div class="qr-tabs rm-g" role="group" aria-label="Translation">${[['word', 'Word by word'], ['ayah', 'Ayah by ayah']].map(([k, n]) => `<button type="button" data-tab="${k}" aria-pressed="${k === st.mode}">${n}</button>`).join('')}</div>`;
let homeTab = 'read';
const rowOf = (s, now) => `<button type="button" class="qr-s" data-surah="${s.n}"${now ? ' aria-current="true"' : ''}><i>${s.n}</i><b>${esc(s.name)}</b><span>${esc(s.en)}, ${s.ayahs}<em> ayahs</em></span>${sets().get(s.n)?.size ? `<u title="Memorized">${share(knownOf(s.n) / words_(s.n))}</u>` : ''}</button>`;
const rowsOf = (q) => { const t = (v) => String(v).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').replace(/^(al|an|ar|as|at|az|ad|ash|adh)(?=.{3})/, ''); const k = t(q || ''); const l = k ? I.surahs.filter((s) => String(s.n) === k || t(s.name).includes(k) || t(s.en).includes(k)) : I.surahs; return l.map((s) => rowOf(s, s.n === sur(st.key).n)).join('') || '<p class="qr-none">No surah with that name.</p>'; };
const juzOf = () => I.juz.map((j) => `<button type="button" class="qr-s" data-at="${j.key}" data-page="${j.page}"><i>${j.n}</i><b>Juz ${j.n}</b><span>${esc(nameOf(j.key))}, page ${shown(j.page)}</span></button>`).join('');
const finder = () => `<div class="qr-finder"><input class="qr-find" type="search" placeholder="Find a surah" aria-label="Find a surah" autocomplete="off" enterkeyhint="search"><div class="qr-tabs qr-what" role="group" aria-label="List"><button type="button" data-list="s" aria-pressed="true">Surahs</button><button type="button" data-list="j" aria-pressed="false">Juz</button></div></div><div class="qr-rows">${rowsOf()}</div>`;
const when = (at) => { const d = new Date(at); const n = new Date(); const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const gone = Math.round((day(n) - day(d)) / 86400000); return gone <= 0 ? 'today' : gone === 1 ? 'yesterday' : d.toLocaleDateString('en-GB', gone < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }); };
const dot = (m, sub, c = '') => `<button type="button" class="qr-rp${c}" data-at="${m.key}" data-page="${m.page}" aria-label="Page ${shown(m.page)}, ${esc(nameOf(m.key))}, ${esc(sub)}"><i>${shown(m.page)}</i><b>${esc(sur(m.key).name)}</b><span>${esc(sub)}</span></button>`;
function bits() { // the last pages, everybody's bookmarks, and what is known by heart
  const now = st.at ? st.page : 0; const rec = book.recent.filter((r) => r.page !== now).slice(0, 8); const bm = [...book.marks.map((m) => ({ ...m, mine: 1 })), ...others].sort((x, y) => y.at - x.at).slice(0, 40); const p = whole(); const n = [...sets().values()].reduce((x, o) => x + o.size, 0);
  const row = (name, l) => (l ? `<section class="qr-row_"><h3>${name}</h3><div class="qr-rps">${l}</div></section>` : '');
  return `${row('Recent pages', rec.map((r) => dot(r, when(r.at))).join(''))}${row('Bookmarks', bm.map((m) => dot(m, m.mine ? when(m.at) : `${m.name}, ${when(m.at)}`, m.mine ? ' mine' : ' other')).join(''))}<section class="qr-row_ qr-heart"><h3>Memorized</h3>${n ? `<button type="button" class="qr-hb" data-do="heart"><b>${share(p)}</b><span>${n} ${n === 1 ? 'ayah' : 'ayahs'} of the Quran</span><em><i style="width:${(p * 100).toFixed(2)}%"></i></em></button>` : '<p>Hold your finger on an ayah, or right-click it, to mark it as memorized.</p>'}</section>`;
}
function homeBits() { const el = $('qr-body').querySelector('.qr-bits'); if (!el) return; const h = bits(); if (el._h !== h) { el._h = h; const at = [...el.querySelectorAll('.qr-rps')].map((x) => x.scrollLeft); el.innerHTML = h; el.querySelectorAll('.qr-rps').forEach((x, i) => { x.scrollLeft = at[i] || 0; }); } }
async function home() {
  const B = $('qr-body'); const s = sur(st.key); const first = !st.at; const list = small.matches || !D.glass();
  B.innerHTML = `<div class="qr-home"><button type="button" class="qr-say" data-do="open" aria-label="Open ${esc(nameOf(st.key))}"></button>
    <div class="qr-now"><div><h2>${esc(nameOf(st.key))}</h2><p>Page ${shown(st.page)}. ${first ? 'Start here.' : ago(st.at)}</p></div><div class="qr-acts"><button type="button" class="qr-go" data-do="open"><span>${first ? 'Start reading' : 'Continue reading'}</span></button><button type="button" class="qr-b rm-g" data-do="listen">${PLAY}<span>Listen</span></button>${list ? '' : '<button type="button" class="qr-b rm-g" data-do="all">All surahs</button>'}${canSave ? '<button type="button" class="qr-b qr-sv rm-g" data-do="save" hidden><i></i><span></span></button>' : ''}</div></div><div class="qr-bits"></div>
    ${list ? `<div class="qr-list rm-g">${finder()}</div>` : `<div class="qr-cards">${I.surahs.map((x) => rowOf(x, x === s)).join('')}</div>`}</div>`; homeBits(); paintSave();
  const row = B.querySelector('.qr-cards'); const c = row?.querySelector('[aria-current]'); if (c) { row.scrollLeft = Math.max(0, c.offsetLeft - c.offsetWidth - 20); }
  sayHome(); paintPlay();
}
async function sayHome() { // the ayah itself, cut from the print: two lines of it at the most
  const el = $('qr-body').querySelector('.qr-say'); if (!el) return; const key = st.key;
  let d = await page(st.page).catch(() => null); if (!d || !el.isConnected) return; let p = st.page; let r = runs(d, key); if (!r.length) { const t = await times(sur(key).n).catch(() => null); if (!t?.[num(key) - 1]) return; p = t[num(key) - 1][2]; d = await page(p).catch(() => null); r = d ? runs(d, key) : []; } if (!r.length || !el.isConnected) return;
  if (small.matches) r = r.flatMap(halves); r = r.slice(0, 2); const most = Math.max(...r.map((x) => x.x1 - x.x0), F[2] * (small.matches ? 0.42 : 0.62));
  el.innerHTML = r.map((x) => cut(p, x.x0 - 2, x.x1 + 2, x.y0 + (x.l.inv ? 17 : 6), x.y1 - (x.l.inv ? 16 : 6), `width:${((x.x1 - x.x0) / most * 100).toFixed(2)}%`).replace('qr-cut"', `qr-cut${x.l.inv ? ' inv' : ''}"`)).join(''); fill(el);
}

// ---------- the pages ----------
const leafHtml = (p, c) => `<div class="qr-page" data-p="${p}" data-c="${c.join()}" data-n="${shown(p)}"><div class="qr-green"></div><div class="qr-marks"></div><canvas role="img" aria-label="Page ${shown(p)} of the mushaf"></canvas><p class="qr-lost">This page could not be fetched. The PC may be off.</p></div>`;
const pageHtml = (p, c) => `<div class="qr-page" data-p="${p}" style="aspect-ratio:${c[2]}/${c[3]}" data-c="${c.join()}"><div class="qr-green"></div><div class="qr-marks"></div><img data-pic="${p}" alt="Page ${shown(p)} of the mushaf" draggable="false" style="width:${W / c[2] * 100}%;left:${-c[0] / c[2] * 100}%;top:${-c[1] / c[3] * 100}%"><p class="qr-lost">This page could not be fetched. The PC may be off.</p></div>`;
const full = [0, 0, W, H]; let two = false;
const leftLeaf = [34, 0, 1776, 2717]; const rightLeaf = [130, 0, 1776, 2717]; // side by side the inner margins are narrower
function fits() { // how large the pages may be, and whether two have room side by side
  const B = $('qr-body'); const put = (k, v) => B.style.setProperty(k, `${Math.floor(v)}px`); const wide_ = B.clientWidth;
  if (small.matches) { two = false; const w = wide_ + 20; const pw = Math.min(w, Math.max(w * 0.94, (innerHeight - 250) * frameBox[2] / frameBox[3])); put('--pw', pw); put('--ph', pw * frameBox[3] / frameBox[2]); return two; }
  const g = D.glass(); const tall = Math.max(440, innerHeight - (g ? 56 : 190) - 56); const room = wide_ - (g ? 342 : 312);
  if (how === 'scroll') { two = false; const pw = Math.min(room, 900); put('--bh', tall); put('--bw', pw); put('--pw', pw); put('--ph', pw * frameBox[3] / frameBox[2]); return two; }
  const both = room / 2 * H / rightLeaf[2]; two = Math.min(tall, both) >= 520; const bh = Math.floor(two ? Math.min(tall, both) : Math.min(tall, room * H / W)); const pw = bh * (two ? rightLeaf[2] : W) / H; put('--bh', bh); put('--bw', two ? Math.floor(pw) * 2 : pw); put('--pw', pw); put('--ph', bh); return two;
}
const rightOf = (p) => (two && p % 2 === 0 ? p - 1 : p); // odd on the right, even on the left, as the book lies open
const visible = (p) => (st.mode === 'read' && two ? rightOf(st.page) === rightOf(p) : st.page === p);
const lit = () => on || T !== null || R.times > 0; // nothing is marked until something is played
const box_ = (r, c, cls = '') => `<i${cls} style="left:${((r.x0 - c[0]) / c[2] * 100).toFixed(2)}%;width:${((r.x1 - r.x0) / c[2] * 100).toFixed(2)}%;top:${((r.y0 - c[1]) / c[3] * 100).toFixed(2)}%;height:${((r.y1 - r.y0) / c[3] * 100).toFixed(2)}%"></i>`;
function marks(root = $('qr-body')) { // the ayah being read, in gold below the ink; what is known by heart, in green; the bookmarks at the edge
  for (const el of root.querySelectorAll('.qr-page')) {
    const m = el.querySelector('.qr-marks'); const g = el.querySelector('.qr-green'); const p = Number(el.dataset.p); const c = el.dataset.c.split(',').map(Number);
    page(p).then((d) => {
      const key = st.key; const sig = lit() ? key : flash; if (m.dataset.k !== sig) { m.dataset.k = sig; const r = sig ? runs(d, sig) : []; m.innerHTML = r.map((x) => box_(x, c)).join(''); if (r.length && lit() && (small.matches || how === 'scroll') && st.mode === 'read' && follow && p === st.page) intoView(m); }
      const kn = keysOf(d).filter(knows); const bm = [...book.marks.filter((x) => x.page === p).map((x) => ({ ...x, mine: 1 })), ...others.filter((x) => x.page === p)]; const sg = JSON.stringify([kn, bm.map((x) => [x.key, x.name])]); if (g.dataset.k === sg) return; g.dataset.k = sg;
      const at = new Map(); g.innerHTML = kn.flatMap((k) => runs(d, k)).map((x) => box_(x, c)).join('') + bm.map((x) => { const r = runs(d, x.key)[0]; if (!r) return ''; const n = at.get(r.y0) || 0; at.set(r.y0, n + 1); return `<span class="qr-tag${x.mine ? ' mine' : ''}" title="${esc(x.mine ? 'Your bookmark' : `${x.name}’s bookmark`)}" style="top:${(((r.y0 + r.y1) / 2 - c[1]) / c[3] * 100).toFixed(2)}%;--n:${n}">${x.mine ? MARK : esc(x.name.slice(0, 1).toUpperCase())}</span>`; }).join('');
    }).catch(() => {});
  }
  const on_ = String(!!(I && markHere())); for (const b of document.querySelectorAll('.qr-mk')) b.setAttribute('aria-pressed', on_);
}
function intoView(m) { const a = m.firstElementChild?.getBoundingClientRect(); const z = m.lastElementChild?.getBoundingClientRect(); if (!a) return; if (pg && how === 'scroll') { const [t, b] = pg.edges(); if (z.bottom > b - 12 || a.top < t + 12) pg.by((a.top + z.bottom) / 2 - (t + b) / 2); return; } const low = innerHeight - 150; if (z.bottom > low || a.top < 60) scrollTo({ top: Math.max(0, scrollY + (a.top + z.bottom) / 2 - low / 2), behavior: calm.matches ? 'auto' : 'smooth' }); }
async function keyAt(el, e) {
  const p = Number(el.dataset.p); const c = el.dataset.c.split(',').map(Number); const b = el.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width * c[2] + c[0]; const y = (e.clientY - b.top) / b.height * c[3] + c[1];
  const d = await page(p); const l = d.lines.find((q) => y >= q.y[0] - 8 && y <= q.y[1] + 8); if (!l) return null; let best = null; let far = 90; for (const w of l.w) { const q = x < w[1] ? w[1] - x : x > w[2] ? x - w[2] : 0; if (q < far) { far = q; best = w[0]; } } return best;
}
function pickers() { const s = sur(st.key); const opt = (v) => Array.from({ length: s.ayahs }, (_, i) => `<option value="${i + 1}"${i + 1 === v ? ' selected' : ''}>Ayah ${i + 1}</option>`).join(''); const same = R.s === s.n && R.times && !R.page; const a = same ? R.from : num(st.key); const b = same ? R.to : Math.max(a, R.s === s.n ? R.to : a); return [opt(a), opt(same ? b : a)]; }
const MOREB = `<button type="button" class="qr-x qr-more" data-do="ayah" aria-label="Bookmark or mark this ayah as memorized" title="Bookmark, memorized">${MORE}</button>`;
const chips = () => { const two_ = st.mode === 'read' && two; const r = rightOf(st.page); const l = two_ ? [r, r + 1].filter((p) => p <= 610) : [st.page]; return l.map((p) => `<button type="button" class="qr-c" data-whole="${p}" title="Repeat the whole page" aria-pressed="${!!R.times && R.page === p}">${two_ ? `Page ${shown(p)}` : 'This whole page'}</button>`).join(''); };
function controls(where) {
  const often = [[0, 'Off'], [3, '3'], [5, '5'], [10, '10'], [99, 'Non-stop']]; const [a, b] = pickers();
  return `<div class="qr-ctl" data-where="${where}"><div class="qr-play"><button type="button" class="qr-pp" data-do="toggle" aria-label="Play">${PLAY}</button><div><b class="qr-w1"></b><span class="qr-w2"></span></div>${where === 'side' ? MOREB : ''}</div><div class="qr-bar"><i></i></div>
    <h3>Repeat</h3><div class="qr-row qr-whole">${chips()}</div><div class="qr-row"><select class="qr-sel" data-r="from" aria-label="From">${a}</select><span>to</span><select class="qr-sel" data-r="to" aria-label="To">${b}</select></div>
    <h3>How often</h3><div class="qr-row">${often.map(([v, n]) => `<button type="button" class="qr-c" data-times="${v}" aria-pressed="${R.times === v}">${n}</button>`).join('')}</div>
    <h3>Pause after each, to recite it back</h3><div class="qr-row"><button type="button" class="qr-c" data-pause="0" aria-pressed="${!R.pause}">Off</button><button type="button" class="qr-c" data-pause="1" aria-pressed="${R.pause}">As long as the ayah</button></div></div>`;
}
const pagesLine = () => { if (!two || st.mode !== 'read') return `Page ${shown(st.page)}`; const r = rightOf(st.page); return `${shown(r)} and ${shown(r + 1)}`; };
const foot = () => `<div class="qr-foot rm-g"><button type="button" data-do="next">Next page</button><button type="button" class="qr-where" data-do="goto">${pagesLine()}</button><button type="button" data-do="prev">Previous</button></div>`;
const pill = () => `<div class="qr-pill rm-g"><button type="button" class="qr-pp" data-do="toggle" aria-label="Play">${PLAY}</button><button type="button" class="qr-mid" data-do="ayah"><b class="qr-w1"></b><span class="qr-w2"></span></button>${MOREB}<button type="button" class="qr-rep" data-do="repeat">Repeat</button></div>`;
const placeOf = (p) => (two ? (rightOf(p) - 1) / 2 : p - 1); const pageAt = (i) => (two ? i * 2 + 1 : i + 1); const leaves = (i) => { const p = pageAt(i); return (two ? [p + 1, p] : [p]).filter((q) => q <= 610); };
const cropOf = (p) => (small.matches || how === 'scroll' ? frameBox : !two ? full : p % 2 ? rightLeaf : leftLeaf);
function read(there) { // there: somebody moved the pages by hand and they already stand right
  const B = $('qr-body');
  if (!pg || !B.contains(pg.host)) {
    pg?.end(); fits(); const scr = `<div class="qr-scr ${how}${two ? ' two' : ''}${small.matches ? '' : ' qr-book'}" tabindex="-1"></div>`;
    B.innerHTML = small.matches ? `<div class="qr-one">${rail()}${scr}</div>` : `<div class="qr-read"><div class="qr-col">${rail()}${scr}</div><aside class="qr-side"></aside></div>`; railTop();
    pg = pager({ host: B.querySelector('.qr-scr'), n: two ? 305 : 610, down: how === 'scroll', win: how === 'scroll' && small.matches, here: () => D.here() && st.mode === 'read', top: () => B.querySelector('.qr-rail')?.getBoundingClientRect().bottom || 0,
      html: (i) => leaves(i).map((p) => leafHtml(p, cropOf(p))).join(''), dress: (s) => marks(s), blob: inkOf, ahead: (i) => { for (const p of leaves(i)) inkOf(p).catch(() => {}); }, stop: (i) => { const p = pageAt(i); if (!visible(p)) turnTo(p, true, true); } });
    pg.go(placeOf(st.page)); side(true);
  } else if (!there) { // while it is being read out, the next page comes up by itself, with its ayah
    const p = st.page; if (how === 'scroll' && on && follow && Math.abs(placeOf(p) - pg.cur) <= 1) page(p).then(() => { const m = B.querySelector(`.qr-page[data-p="${p}"] .qr-marks`); if (m) intoView(m); }).catch(() => {}); else pg.go(placeOf(p), true);
  }
  side(); marks(); paintPlay();
}
function setHow(v) { if (v === how) return; how = v; store.set({ ...store.get(), how }); if (st.mode !== 'read') return; $('qr-body').innerHTML = ''; scrollTo(0, 0); draw(); D.showToast(v === 'scroll' ? 'The pages scroll down now.' : 'The pages slide sideways now.'); }
let turn = 0; let turnedByHand = false;
function side(all) {
  const el = $('qr-body').querySelector('.qr-side'); if (!el) return; const s = sur(st.key);
  if (all || el.dataset.s !== String(s.n)) { el.dataset.s = s.n; el.innerHTML = `<div class="qr-panel rm-g"><div class="qr-head"><button type="button" class="qr-x" id="qr-back" aria-label="Back to the surahs">${BACK}</button>${tabs('read')}${markB()}</div><button type="button" class="qr-name" data-do="all"><b>${esc(s.name)}</b><span>${esc(I.reader)}</span></button>${controls('side')}</div>${foot()}`; }
  el.querySelector('.qr-where').textContent = pagesLine(); paintPlay();
}
// ---------- the slider through the surah ----------
// From the right to the left, as the book is read. It goes by ayah, so it also moves within a short surah.
const LAMP = `<button type="button" class="qr-x qr-lamp" data-lamp aria-label="Switch between day and night" title="Day or night">${svg('<path class="lp-m" d="M20 13.2A8.2 8.2 0 1 1 10.8 4a6.5 6.5 0 0 0 9.2 9.2z"/><g class="lp-s"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/></g>')}</button>`;
const SIDE = svg('<rect x="7" y="4.5" width="10" height="15" rx="1.5"/><path d="M3.5 7.5v9M20.5 7.5v9"/>'); const DOWN_ = svg('<rect x="4.5" y="7" width="15" height="10" rx="1.5"/><path d="M7.5 3.5h9M7.5 20.5h9"/>');
const rail = () => `<div class="qr-rail"><div class="qr-scrub rm-g" role="slider" tabindex="0" aria-label="Move through the surah"><i></i><b></b></div>${st.mode === 'read' ? `<div class="qr-how rm-g" role="group" aria-label="How the pages move">${[['slide', SIDE, 'Slide from page to page'], ['scroll', DOWN_, 'Scroll down the pages']].map(([k, ic, n]) => `<button type="button" data-how="${k}" aria-label="${n}" title="${n}" aria-pressed="${k === how}">${ic}</button>`).join('')}</div>` : ''}${LAMP}<div class="qr-bub" hidden><b></b><span></span></div></div>`;
function railTop() { const q = $('qr-body').querySelector('.qr-rail'); if (!q) return; const tall = (x) => Math.round(document.querySelector(x)?.getBoundingClientRect().height || 0); const bar = D.glass() ? 0 : tall('.topbar'); const head = $('view-quran').firstElementChild; head.style.setProperty('--rh', `${bar}px`);
  q.style.setProperty('--rt', `${bar + (small.matches ? tall('#view-quran .page-head') : D.glass() && tall('.rm-nav') ? Math.round(document.querySelector('.rm-nav').getBoundingClientRect().bottom) : 0)}px`); }
let drag = null;
function paintRail() {
  const q = $('qr-body').querySelector('.qr-scrub'); if (!q || !I) return; const key = drag?.key || spot || st.key; const s = sur(key); const k = s.ayahs > 1 ? (num(key) - 1) / (s.ayahs - 1) : 0;
  const v = k.toFixed(4); if (q.dataset.k !== v) { q.dataset.k = v; q.style.setProperty('--k', v); } q.setAttribute('aria-valuemin', 1); q.setAttribute('aria-valuemax', s.ayahs); q.setAttribute('aria-valuenow', num(key)); q.setAttribute('aria-valuetext', nameOf(key));
}
function railTo(x) {
  const q = $('qr-body').querySelector('.qr-scrub'); if (!q || !drag) return; const r = q.getBoundingClientRect(); const s = drag.s; const k = Math.max(0, Math.min(1, (r.right - 16 - x) / (r.width - 32))); const n = 1 + Math.round(k * (s.ayahs - 1));
  const end = I.surahs[s.n]?.page || 610; drag.key = `${s.n}:${n}`; drag.page = drag.t?.[n - 1]?.[2] || Math.round(s.page + k * (Math.max(end, s.page) - s.page)); paintRail();
  const b = $('qr-body').querySelector('.qr-bub'); b.hidden = false; b.firstChild.textContent = `${s.name}, ayah ${n}`; b.lastChild.textContent = `Page ${shown(drag.page)}`; const w = b.parentNode.getBoundingClientRect(); const half = b.offsetWidth / 2; b.style.left = `${Math.max(half, Math.min(w.width - half, r.right - 16 - k * (r.width - 32) - w.left))}px`;
  if (st.mode === 'read' && pg) pg.scrub(placeOf(drag.page));
}
async function railOff(keep) {
  if (!drag) return; const d = drag; drag = null; for (const b of document.querySelectorAll('.qr-bub')) b.hidden = true; $('qr-body').querySelector('.qr-scrub')?.classList.remove('held'); if (!keep || !d.key) { pg?.scrubbed(); if (st.mode === 'read') pg?.go(placeOf(st.page)); paintRail(); return; }
  if (!d.t) { const t = await times(d.s.n).catch(() => null); d.page = t?.[num(d.key) - 1]?.[2] || d.page; }
  if (on) spot = d.key; else { st.key = d.key; T = null; spot = ''; if (R.times) setTimes(0, true); } // what is being read out goes on
  if (st.mode === 'read') pg?.scrubbed(); flash = d.key; await turnTo(d.page, true, false, d.key); gold(true); clearTimeout(flashT); flashT = setTimeout(() => { flash = ''; marks(); if (!lit()) $('qr-body').querySelectorAll('.qr-ar u.on, .qr-a.on, .qr-wd.on, .qr-en .on').forEach((x) => x.classList.remove('on')); }, 1500);
}
let flashT = 0;
function rails(B) {
  B.addEventListener('pointerdown', (e) => { const q = e.target.closest?.('.qr-scrub'); if (!q || e.button) return; e.preventDefault(); const s = sur(spot || st.key); drag = { s, id: e.pointerId, t: null }; const d = drag; times(s.n).then((t) => { d.t = t; }).catch(() => {}); q.classList.add('held'); try { q.setPointerCapture(e.pointerId); } catch { /* the finger is gone */ } railTo(e.clientX); });
  B.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) { drag.x = e.clientX; drag.raf ||= requestAnimationFrame(() => { if (drag) { drag.raf = 0; railTo(drag.x); } }); } });
  B.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) { railTo(e.clientX); railOff(true); } }); B.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) railOff(false); });
  B.addEventListener('keydown', (e) => { if (!e.target.classList?.contains('qr-scrub')) return; const key = spot || st.key; const s = sur(key); const n = { ArrowLeft: num(key) + 1, ArrowUp: num(key) + 1, ArrowRight: num(key) - 1, ArrowDown: num(key) - 1, Home: 1, End: s.ayahs }[e.key]; if (!n) return; e.preventDefault(); e.stopPropagation(); drag = { s, key: `${s.n}:${Math.max(1, Math.min(s.ayahs, n))}`, page: st.page, t: null }; railOff(true); });
}

// ---------- word by word ----------
let pen = null;
const wide = (t, px) => { pen ||= document.createElement('canvas').getContext('2d'); pen.font = `560 ${px}px Inter, Tahoma, sans-serif`; return pen.measureText(t).width; };
// The meanings stand below their own words. One that is wider than its word takes room from its neighbours, never their place.
function lay(row) {
  const all = row.clientWidth; if (!all) return; const els = [...row.children]; const px = parseFloat(getComputedStyle(row).fontSize) || 13; if (!els.length) return;
  const n = els.map((el) => { const c = Number(el.dataset.c) * all; const need = Math.max(...el.textContent.split(/\s+/).map((t) => wide(t, px))) + 9; return { el, c, w: Math.max(need, Number(el.dataset.w) * all - 3) }; }).sort((a, b) => a.c - b.c);
  for (const o of n) o.x = Math.max(0, Math.min(all - o.w, o.c - o.w / 2));
  for (let k = 0; k < 8; k++) { for (let i = 1; i < n.length; i++) { const over = n[i - 1].x + n[i - 1].w - n[i].x; if (over > 0.2) { n[i - 1].x -= over / 2; n[i].x += over / 2; } } for (const o of n) o.x = Math.max(0, Math.min(all - o.w, o.x)); }
  for (let i = 1; i < n.length; i++) { const over = n[i - 1].x + n[i - 1].w - n[i].x; if (over > 0.5 && !row.classList.contains('tight')) { row.classList.add('tight'); lay(row); return; } }
  for (const o of n) { o.el.style.left = `${o.x}px`; o.el.style.width = `${o.w}px`; } row.style.height = `${Math.ceil(Math.max(...n.map((o) => o.el.offsetHeight)))}px`;
}
const layAll = () => $('qr-body').querySelectorAll('.qr-en:not(.sum)').forEach((r) => { r.classList.remove('tight'); lay(r); });
function lineHtml(p, r, most) {
  const w = r.x1 - r.x0; const keys = [...new Set(r.w.map((x) => x[0]))]; const words = r.w.filter((x) => x[3] !== 0 && x[3] !== null && x[3] !== undefined);
  const gold = keys.map((k) => { const q = r.w.filter((x) => x[0] === k); const a = Math.min(...q.map((x) => x[1])); const b = Math.max(...q.map((x) => x[2])); return `<u data-key="${k}" style="left:${((Math.max(a, r.x0) - r.x0) / w * 100).toFixed(2)}%;width:${((Math.min(b, r.x1) - Math.max(a, r.x0)) / w * 100).toFixed(2)}%"></u>`; }).join('');
  const en = r.l.un ? `<div class="qr-en sum">${esc(words.map((x) => x[3]).join(' | '))}</div>` : `<div class="qr-en">${words.map((x) => `<span data-key="${x[0]}" data-c="${(((x[1] + x[2]) / 2 - r.x0) / w).toFixed(4)}" data-w="${((x[2] - x[1]) / w).toFixed(4)}">${esc(x[3])}</span>`).join('')}</div>`;
  return `<div class="qr-ln${r.l.inv ? ' inv' : ''}" data-l="${r.l.n}" style="width:${(w / most * 100).toFixed(2)}%"><div class="qr-ar" data-x="${r.x0},${r.x1}">${gold}${cut(p, r.x0, r.x1, r.y0 + (r.l.inv ? 17 : 8), r.y1 - (r.l.inv ? 16 : 6))}</div>${en}</div>`;
}
// On a phone the words flow: each with its meaning below it, as many beside each other as fit at the size somebody chose.
// The circle stays with the last word of its ayah.
const pieces = (w) => { const l = []; for (const x of w) { const z = l[l.length - 1]; if (x[3] === 0 && z && z.key === x[0]) { z.x0 = x[1]; z.end = 1; } else l.push({ key: x[0], x0: x[1], x1: x[2], en: x[3] || '', end: x[3] === 0 }); } for (const z of l) { z.x0 = Math.max(F[0] + 32, z.x0); z.x1 = Math.min(F[0] + F[2] - 34, z.x1); } return l; };
const wordCut = (p, z, y0, y1) => cut(p, z.x0, z.x1, y0, y1, `width:calc(var(--u) * ${Math.round(z.x1 - z.x0)})`);
const flowHtml = (p, l) => `<div class="qr-flow">${l.flatMap((r) => pieces(r.w).map((z) => `<span class="qr-wd${r.l.inv ? ' inv' : ''}" data-key="${z.key}">${wordCut(p, z, r.y0 + (r.l.inv ? 17 : 8), r.y1 - (r.l.inv ? 16 : 6))}<small>${esc(z.en)}</small></span>`)).join('')}</div>`;
const soon = (q) => Promise.race([q.catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]);
async function words() {
  const B = $('qr-body'); const p = st.page; const at = ++turn; if (!B.firstElementChild) B.innerHTML = '<div class="qr-wait" aria-busy="true"></div>';
  let d; try { d = await page(p); } catch (e) { if (at === turn) lost(e); return; } if (at !== turn || st.mode !== 'word') return; await soon(pic(p)); if (at !== turn || st.mode !== 'word') return;
  const L = F[0] + 26; const X = F[0] + F[2] - 26; const parts = [];
  for (const l of [...d.lines.map((q) => ({ ...q, k: 1 })), ...(d.rest || [])].sort((a, b) => a.n - b.n)) {
    if (!l.k) { parts.push({ rest: l }); continue; } const r = { l, x0: Math.max(F[0] + 32, Math.min(...l.w.map((w) => w[1])) - 6), x1: Math.min(F[0] + F[2] - 34, Math.max(...l.w.map((w) => w[2])) + 6), y0: l.y[0], y1: l.y[1], w: l.w };
    parts.push(...(small.matches ? (l.un ? halves(r) : [{ flow: [r] }]) : [r]));
    const y = parts.at(-2); if (parts.at(-1).flow && y?.flow) { y.flow.push(...parts.pop().flow); }
  }
  const most = X - L + 40;
  B.innerHTML = `${rail()}<div class="qr-bartop">${small.matches ? '' : tabs('tr') + pill()}<div class="qr-tools">${trTabs()}${sizeB()}${small.matches ? '' : markB()}</div></div><div class="qr-words" data-p="${p}">${parts.map((r) => (r.rest ? `<div class="qr-rest">${cut(p, p < 3 ? F[0] + 190 : F[0] + 34, p < 3 ? F[0] + F[2] - 190 : F[0] + F[2] - 36, p < 3 ? r.rest.y[1] - 520 : r.rest.y[0] + 8, r.rest.y[1] - 6)}</div>` : r.flow ? flowHtml(p, r.flow) : lineHtml(p, r, most))).join('')}</div>${foot()}`;
  railTop(); fill(B); layAll(); document.fonts?.ready.then(() => { if (at === turn) layAll(); }); known_(); gold(true); paintPlay(); ahead(p);
}
const ahead = (p) => { for (const q of [p + 1, p - 1, p + 2]) if (q >= 1 && q <= 610) { page(q).catch(() => {}); pic(q).catch(() => {}); } };

// ---------- ayah by ayah ----------
async function ayahs() {
  const B = $('qr-body'); const p = st.page; const at = ++turn; if (!B.firstElementChild) B.innerHTML = '<div class="qr-wait" aria-busy="true"></div>';
  let d; try { d = await page(p); } catch (e) { if (at === turn) lost(e); return; } if (at !== turn || st.mode !== 'ayah') return; await soon(pic(p)); if (at !== turn || st.mode !== 'ayah') return;
  const keys = [...new Set(d.lines.flatMap((l) => l.w.map((w) => w[0])))]; let was = 0;
  const item = (k) => { const s = sur(k); const head = s.n !== was ? `<h3>${esc(s.name)}</h3>` : ''; was = s.n; let ar = ''; if (small.matches) { ar = `<div class="qr-arab">${runs(d, k).map((r) => pieces(r.w).map((z) => wordCut(p, z, r.y0 + (r.l.inv ? 17 : 9), r.y1 - (r.l.inv ? 16 : 7)).replace('qr-cut"', `qr-cut${r.l.inv ? ' inv' : ''}"`)).join('')).join('')}</div>`; } return `${head}<button type="button" class="qr-a" data-key="${k}">${ar}<i>${num(k)}</i><span>${esc(d.tr[k] || '')}</span><s hidden title="Memorized">${TICK}</s><em>${PLAY}</em></button>`; };
  B.innerHTML = `${rail()}<div class="qr-bartop">${small.matches ? '' : `<button type="button" class="qr-x rm-g" id="qr-back" aria-label="Back to the surahs">${BACK}</button>${tabs('tr')}`}<div class="qr-tools">${trTabs()}${sizeB()}${small.matches ? '' : markB()}</div></div><div class="qr-both"><div class="qr-ayahs rm-g" data-p="${p}">${keys.map(item).join('')}</div>${small.matches ? '' : `<div class="qr-leaf">${pageHtml(p, full)}</div>`}</div><div class="qr-under">${small.matches ? '' : pill()}${foot()}</div>`;
  railTop(); fill(B); marks(); known_(); gold(true); paintPlay(); ahead(p);
}
function known_() { for (const el of $('qr-body').querySelectorAll('.qr-a')) el.querySelector('s').hidden = !knows(el.dataset.key); for (const el of $('qr-body').querySelectorAll('.qr-wd, .qr-en [data-key]')) el.classList.toggle('kn', knows(el.dataset.key)); }
// the ayah being read, in the two translations; it is brought into view while the recitation is followed
function gold(first) {
  const B = $('qr-body'); const key = lit() ? st.key : flash; let hit = null; for (const el of B.querySelectorAll('.qr-ar u, .qr-a, .qr-wd')) { el.classList.toggle('on', el.dataset.key === key); if (!hit && el.dataset.key === st.key) hit = el; } for (const el of B.querySelectorAll('.qr-en [data-key]')) el.classList.toggle('on', el.dataset.key === key);
  if (!hit || !(follow || first) || (first && turnedByHand)) return; const r = hit.getBoundingClientRect(); const list = B.querySelector('.qr-ayahs'); const how = calm.matches || first ? 'auto' : 'smooth';
  if (list && list.scrollHeight > list.clientHeight + 4 && getComputedStyle(list).overflowY !== 'visible') { const q = list.getBoundingClientRect(); if (r.top < q.top + 10 || r.bottom > q.bottom - 10) list.scrollTo({ top: list.scrollTop + r.top - q.top - q.height * 0.25, behavior: how }); return; }
  if (r.top < 120 || r.bottom > innerHeight - 200) scrollTo({ top: scrollY + r.top - innerHeight * 0.28, behavior: how });
}
function lost(e) { $('qr-body').innerHTML = `<div class="qr-off"><p>${esc(e?.status ? e.message : 'The PC is not answering, and this page is not on this device yet.')}</p><button type="button" class="btn" data-do="again">Try again</button></div>`; }

// ---------- going about ----------
function draw() {
  const m = st.mode; if (m !== 'read' && pg) { pg.end(); pg = null; } document.body.dataset.qr = m; const s = I ? sur(st.key) : null; const inn = m !== 'home'; $('qr-title').textContent = inn && small.matches ? s.name : 'Quran'; $('qr-page').textContent = inn && small.matches ? `Page ${shown(st.page)}` : ''; $('qr-up').hidden = !inn; const tl = $('qr-tools'); tl.hidden = !(inn && small.matches); if (!tl.hidden) tl.innerHTML = tabs(m === 'read' ? 'read' : 'tr') + markB(); D.sub?.(inn && small.matches);
  if (m === 'home') home(); else if (m === 'read') read(); else if (m === 'word') words(); else ayahs(); D.room?.(m === 'home' ? 'wall' : 'soft'); paintMini();
}
function open(mode, p, key) { if (p) st.page = clampPage(p); if (key) st.key = key; if (mode === 'tr') mode = st.tr; if (mode === 'word' || mode === 'ayah') st.tr = mode; const fresh = st.mode !== mode; st.mode = mode; turnedByHand = false; if (mode !== 'home') homeTab = mode === 'read' ? 'read' : 'tr'; if (fresh && (mode === 'home' || mode === 'read' || !$('qr-body').querySelector('.qr-words, .qr-ayahs, .qr-one, .qr-read'))) $('qr-body').innerHTML = ''; follow = true; if (mode !== 'home') save(); draw(); if ((fresh || p) && !(mode === 'read' && how === 'scroll' && small.matches)) scrollTo(0, 0); }
async function turnTo(p, byHand, there, key) { // another page; the place goes with it unless something is being read out
  p = clampPage(p); if (p === st.page && st.mode !== 'read' && !key) return; if (p === st.page && key && st.mode !== 'read') { turnedByHand = false; marks(); gold(true); save(); paintPlay(); return; } st.page = p; turnedByHand = !!byHand && !key; if (byHand) follow = on && visible(pageNow()); if (!key) spot = ''; if (on && byHand && !key && !follow) page(p).then((d) => { if (st.page === p && d.lines[0]) { spot = d.lines[0].w[0][0]; paintRail(); } }).catch(() => {});
  if (!on) { const d = await page(p).catch(() => null); if (d && st.page === p && d.lines[0]) { const had = d.lines.some((l) => l.w.some((w) => w[0] === st.key)); if (!had) { st.key = d.lines[0].w[0][0]; T = null; if (R.times) setTimes(0, true); } } } if (there && st.page !== p) return;
  save(); const s = sur(st.key); if (small.matches) { $('qr-title').textContent = s.name; $('qr-page').textContent = `Page ${shown(p)}`; }
  if (st.mode === 'read') read(there); else if (st.mode === 'word') { words(); if (byHand) scrollTo(0, 0); } else if (st.mode === 'ayah') { ayahs(); if (byHand) scrollTo(0, 0); }
}
const step = (by) => { if (st.mode === 'read' && two) { const r = rightOf(st.page) + by * 2; if (r >= 1 && r <= 610) turnTo(r, true); } else turnTo(st.page + by, true); };
function allSurahs() { const el = D.openSheet('Surahs', `<div class="qr-sheet">${finder()}</div>`); wire(el); setTimeout(() => el.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }), 60); }
function toPage() { const el = D.openSheet('Go to a page', '<form class="qr-to"><label>Page, 2 to 611<input inputmode="numeric" pattern="[0-9]*" autocomplete="off" required></label><button class="btn primary">Open</button></form>'); const f = el.querySelector('form'); const i = f.querySelector('input'); i.value = shown(st.page); setTimeout(() => i.select(), 80); f.addEventListener('submit', (e) => { e.preventDefault(); const n = parseInt(i.value, 10); if (!(n >= 2 && n <= 611)) { i.select(); return; } D.closeSheet(); turnTo(n - 1, true); }); }
async function go(key, p) { // a surah or a juz from a list
  const mode = st.mode === 'home' ? homeTab : st.mode; if (!on) T = null; else if (key !== st.key) hold(); if (!p) { p = I.surahs[Number(key.split(':')[0]) - 1].page; } if (R.times && R.s !== Number(key.split(':')[0])) R.times = 0; D.closeSheet(); T = null; open(mode, p, key);
}
const here_ = async () => { const p = st.page; const d = await page(p); const l = keysOf(d); return [l.includes(st.key) ? st.key : l[0], p]; }; // the ayah a bookmark of this page stands at
async function pageOf(key) { const here = await page(st.page).catch(() => null); if (here && keysOf(here).includes(key)) return st.page; const t = await times(Number(key.split(':')[0])); return t[num(key) - 1][2]; }
async function ofAyah(key) { // what can be done with one ayah: a long press, a right-click, or the three dots
  let p; let keys; try { p = await pageOf(key); keys = keysOf(await page(p)); } catch { D.showToast('The PC is not answering right now.', 'error'); return; } const s = sur(key); const all = Array.from({ length: s.ayahs }, (_, i) => `${s.n}:${i + 1}`);
  const html = () => { const bm = book.marks.some((m) => m.key === key); const who = others.filter((m) => m.key === key).map((m) => m.name); const c = (w, l, n) => `<button type="button" class="qr-c" data-k="${w}" aria-pressed="${l.every(knows)}">${n}</button>`; return `<div class="qr-row"><button type="button" class="qr-c" data-k="play">Play from here</button><button type="button" class="qr-c" data-k="mark" aria-pressed="${bm}">${bm ? 'Bookmarked' : 'Bookmark'}</button></div>${who.length ? `<p class="qr-note">${esc(who.join(', '))} ${who.length > 1 ? 'have' : 'has'} a bookmark here.</p>` : ''}<h3>Memorized</h3><div class="qr-row">${c('ayah', [key], 'This ayah')}${c('page', keys, `Page ${shown(p)}`)}${c('surah', all, 'This surah')}</div><p class="qr-note">${share(whole())} of the Quran, ${share(knownOf(s.n) / words_(s.n))} of ${esc(s.name)}.</p>`; };
  const el = D.openSheet(nameOf(key), `<div class="qr-ctl qr-of">${html()}</div>`); const box = el.querySelector('.qr-of'); box.addEventListener('click', (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; if (k === 'play') { D.closeSheet(); play(key); return; } if (k === 'mark') setMark(key, p, !book.marks.some((m) => m.key === key)); else { const l = k === 'ayah' ? [key] : k === 'page' ? keys : all; setKnown(l, !l.every(knows)); } box.innerHTML = html(); });
}
function heartSheet() { const l = [...sets()].filter(([, o]) => o.size).sort((x, y) => x[0] - y[0]); const el = D.openSheet(`Memorized: ${share(whole())}`, `<div class="qr-sheet"><div class="qr-rows">${l.map(([s]) => rowOf(I.surahs[s - 1])).join('')}</div></div>`); wire(el); }
function sized() { const B = $('qr-body'); B.style.setProperty('--qa', size.a / 100); B.style.setProperty('--qt', size.t / 100); }
function sizeSheet() {
  const arab = small.matches || st.mode === 'word'; const r = (k, n, lo, hi) => `<label class="qr-size"><span>${n}</span><output>${size[k]}%</output><input type="range" min="${lo}" max="${hi}" step="5" value="${size[k]}" data-size="${k}" aria-label="${n}"></label>`;
  const el = D.openSheet('Size', `<div class="qr-ctl qr-sizes">${arab ? r('a', 'Arabic', 60, 180) : ''}${r('t', 'Translation', 70, 180)}<button type="button" class="qr-c" data-size="0">Back to normal</button></div>`); const box = el.querySelector('.qr-sizes');
  let f_ = 0; let w_ = 0; const put = () => { f_ ||= requestAnimationFrame(() => { f_ = 0; sized(); if (st.mode === 'word') layAll(); }); clearTimeout(w_); w_ = setTimeout(() => store.set({ ...store.get(), size }), 300); box.querySelectorAll('input').forEach((i) => { i.value = size[i.dataset.size]; i.previousElementSibling.textContent = `${size[i.dataset.size]}%`; }); };
  box.addEventListener('input', (e) => { const k = e.target.dataset.size; if (k) { size[k] = Number(e.target.value); put(); } }); box.addEventListener('click', (e) => { if (e.target.dataset.size === '0') { size = { a: 100, t: 100 }; put(); } });
}
// a finger held on an ayah, or a right-click
let heldAt = 0;
async function keyUnder(e) { const t = e.target.closest?.('.qr-page, .qr-a, .qr-wd, .qr-en [data-key], .qr-ar'); if (!t) return null; if (t.classList.contains('qr-page')) return keyAt(t, e); if (t.dataset.key) return t.dataset.key; const r = t.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * 100; return [...t.querySelectorAll('u')].find((q) => x >= parseFloat(q.style.left) && x <= parseFloat(q.style.left) + parseFloat(q.style.width))?.dataset.key || null; }
function holds(B) {
  let t = 0; let x = 0; let y = 0; const off = () => { clearTimeout(t); t = 0; };
  B.addEventListener('touchstart', (e) => { off(); if (e.touches.length > 1) return; const p = e.touches[0]; x = p.clientX; y = p.clientY; const q = { target: e.target, clientX: x, clientY: y }; t = setTimeout(async () => { t = 0; const k = await keyUnder(q).catch(() => null); if (!k) return; heldAt = Date.now(); navigator.vibrate?.(12); ofAyah(k); }, 480); }, { passive: true });
  B.addEventListener('touchmove', (e) => { if (t && Math.hypot(e.touches[0].clientX - x, e.touches[0].clientY - y) > 9) off(); }, { passive: true }); B.addEventListener('touchend', () => { if (heldAt && Date.now() - heldAt < 5000) heldAt = Date.now(); off(); }, { passive: true }); B.addEventListener('touchcancel', off, { passive: true });
  B.addEventListener('contextmenu', (e) => { if (!e.target.closest('.qr-page, .qr-a, .qr-wd, .qr-en, .qr-ar')) return; e.preventDefault(); if (e.pointerType === 'touch' || Date.now() - heldAt < 1500) return; keyUnder(e).then((k) => { if (k) ofAyah(k); }).catch(() => {}); });
}
function onClick(e) {
  const b = e.target.closest('button, .qr-page, .qr-ar, .qr-en [data-key], .qr-wd'); if (!b || Date.now() - heldAt < 700) return; const d = b.dataset;
  if (d.how) { setHow(d.how); return; } if (d.tab) { const m = d.tab; if (m === 'tr' ? st.mode === 'word' || st.mode === 'ayah' : st.mode === m) return; open(m); return; }
  if (d.surah) { go(`${d.surah}:1`); return; } if (d.at) { go(d.at, Number(d.page)); return; }
  if (d.list) { const el = b.closest('.qr-list, .qr-sheet'); b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); el.querySelector('.qr-find').value = ''; el.querySelector('.qr-find').hidden = d.list === 'j'; el.querySelector('.qr-rows').innerHTML = d.list === 'j' ? juzOf() : rowsOf(); return; }
  if (d.times) { setTimes(Number(d.times)); return; } if (d.whole) { const p = Number(d.whole); if (R.times && R.page === p) setTimes(0); else wholePage(p); return; } if (d.pause) { R.pause = d.pause === '1'; save(); paintPlay(); return; }
  if (b.id === 'qr-back') { open('home'); return; }
  if (b.classList.contains('qr-a')) { if (d.key === st.key && T) toggle(); else play(d.key); return; }
  if (b.classList.contains('qr-page')) { keyAt(b, e).then((k) => { if (k) play(k); }).catch(() => {}); return; }
  if (b.classList.contains('qr-ar')) { const r = b.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * 100; const u = [...b.querySelectorAll('u')].find((q) => x >= parseFloat(q.style.left) && x <= parseFloat(q.style.left) + parseFloat(q.style.width)); if (u) play(u.dataset.key); return; } if (d.key) { play(d.key); return; }
  const act = { listen: () => { const k = st.key; open(homeTab); play(k); }, open: () => open(homeTab), all: allSurahs, goto: toPage, next: () => step(1), prev: () => step(-1), toggle, again: () => show(), ayah: () => ofAyah(st.key), heart: heartSheet, save: saveTap, size: sizeSheet, mark: () => { const m = markHere(); if (m) setMark(m.key, m.page, false); else here_().then(([k, p]) => setMark(k, p, true)); }, repeat: () => { const el = D.openSheet('Repeat', controls('sheet')); wire(el); paintPlay(); } }[d.do]; act?.();
}
function wire(el) { // a sheet of ours
  if (el._qr) return; el._qr = true; el.addEventListener('click', (e) => { if (e.target.closest('.qr-sheet, .qr-ctl')) onClick(e); }); el.addEventListener('input', onInput); el.addEventListener('change', onChange);
}
const onInput = (e) => { if (e.target.classList.contains('qr-find')) e.target.closest('.qr-list, .qr-sheet').querySelector('.qr-rows').innerHTML = rowsOf(e.target.value); };
const onChange = (e) => { const w = e.target.dataset?.r; if (!w) return; const c = e.target.closest('.qr-ctl'); let a = Number(c.querySelector('[data-r="from"]').value); let b = Number(c.querySelector('[data-r="to"]').value); if (a > b) { if (w === 'from') b = a; else a = b; } const s = sur(st.key).n; const was = R.times; R = { ...R, s, from: a, to: b, times: was || 3, page: 0 }; turns = 1; const k = num(st.key); if (on) { if (k < a || k > b) play(`${s}:${a}`, true); } else { T = null; st.key = `${s}:${a}`; times(s).then((t) => { if (!on && st.key === `${s}:${a}` && !visible(t[a - 1][2])) turnTo(t[a - 1][2]); }).catch(() => {}); marks(); gold(); } save(); paintPlay(); };
function setTimes(n, quiet) { const s = sur(st.key).n; if (n && !(R.times && (R.page || R.s === s))) { const c = document.querySelector('#sheet.active .qr-ctl, .qr-side .qr-ctl'); const v = (w) => Number(c?.querySelector(`[data-r="${w}"]`)?.value) || num(st.key); R = { ...R, s, from: v('from'), to: Math.max(v('from'), v('to')), page: 0 }; } if (!n) R.page = 0; R.times = n; turns = 1; if (!quiet) { marks(); gold(); } paintPlay(); }
async function wholePage(p) { // every page of this print begins and ends with a whole ayah
  let d; try { d = await page(p); } catch { D.showToast('This page could not be fetched. The PC may be off.', 'error'); return; }
  R = { ...R, page: p, first: d.lines.find((l) => l.w.length).w[0][0], times: R.times || 3 }; play(R.first);
}

// ---------- the recitation ----------
// One recording per surah. cur is the ayah being read, by its place in T. To give time to recite it back, the same ayah
// runs once more without sound: it is then exactly as long as the ayah, and a phone with its screen off does not stop it.
const au = new Audio(); au.preload = 'auto'; let on = false; let T = null; let S = 0; let cur = 0; let turns = 1; let yours = false; let dud = false; let gen = 0; let busy = false; let follow = true; let timer = 0; let retried = 0;
const wait = (ev, ms) => new Promise((ok, no) => { const t = setTimeout(() => { off(); no(new Error('slow')); }, ms); const yes = () => { off(); ok(); }; const bad = () => { off(); no(new Error('sound')); }; const off = () => { clearTimeout(t); au.removeEventListener(ev, yes); au.removeEventListener('error', bad); }; au.addEventListener(ev, yes); au.addEventListener('error', bad); });
const pageNow = () => { const k = st.key; const t = T?.[cur]; if (!t) return st.page; let p = t[2]; const f = spread.get(k); if (f !== undefined && (au.currentTime * 1000 - t[0]) / (t[1] - t[0]) > f) p++; return p; };
const spread = new Map(); // ayahs that go on over the page: how much of them is on the first one
async function over(k, p) { if (spread.has(k) || p >= 610) return; try { const [a, b] = await Promise.all([page(p), page(p + 1)]); const n = (d) => d.lines.reduce((s, l) => s + l.w.filter((w) => w[0] === k).reduce((q, w) => q + w[2] - w[1], 0), 0); const y = n(b); if (y) { const x = n(a); spread.set(k, x / (x + y)); } } catch { /* turned at the next ayah */ } }
// A speaker, and headphones even more, need a moment to wake up and swallow what is played in it. So a tap first plays a
// second of near silence; the voice waits until that has run for WAKE ms and then begins in the pause before the ayah.
const WAKE = 500; let warm = null; let still_ = ''; let warmAt = -1e9;
function wake() {
  if (performance.now() - warmAt < 700) return; if (!warm) { const n = 9600; const b = new DataView(new ArrayBuffer(44 + n * 2)); const s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, i % 97 ? 0 : 1, true); still_ = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })); warm = new Audio(still_); }
  warmAt = performance.now(); try { warm.currentTime = 0; } catch { /* not there yet */ } warm.play().catch(() => {});
}
const awake = () => new Promise((ok) => setTimeout(ok, Math.max(0, WAKE - (performance.now() - warmAt))));
async function seek(ms, my, still) { busy = true; au.muted = true; try { if (au.readyState < 1) await wait('loadedmetadata', 25_000); if (my !== gen) return; if (still) au.pause(); if (Math.abs(au.currentTime * 1000 - ms) > 25) { const w = wait('seeked', 25_000); au.currentTime = ms / 1000; await w; } if (still) await awake(); } finally { if (my === gen) { busy = false; au.muted = yours; if (!yours && au.currentTime * 1000 - ms > 120 && au.currentTime * 1000 - ms < 3000) au.currentTime = ms / 1000; } } } // it ran on unheard while it was looking for the place: once more from there
const startOf = (k) => (k === 0 && S !== 1 && S !== 9 && (R.page || !R.times) ? 0 : T[k][3] ?? Math.max(0, T[k][0] - 20)); // a little before the ayah, in the pause; a surah from its bismillah
async function play(key, keep) {
  wake(); const my = ++gen; const [s, a] = key.split(':').map(Number); mine = true; D.hush(); mine = false;
  if (R.times && !R.page) { if (R.s !== s) R = { ...R, s, from: a, to: a }; else if (a < R.from || a > R.to) { const n = R.to - R.from; R.from = a; R.to = Math.min(I.surahs[s - 1].ayahs, a + n); } }
  if (!keep) { turns = 1; follow = true; spot = ''; } yours = false; st.key = key; on = true; au.muted = true; busy = true;
  const net = () => `${D.PC}/api/quran/sound/${s}?t=${encodeURIComponent(pass)}`; // a saved one takes a moment to put together; until then the near silence plays, or an iPhone would not let it start later
  if (S !== s || !au.src || au.error || dud) { S = s; const u = urls.get(s) || (wish().any && I.snd ? '' : net()); dud = !u; au.src = u || still_; } au.play().catch(() => {}); told(); paintPlay(); marks(); gold();
  try { if (dud) { const u = (await sound(s).catch(() => '')) || net(); if (my !== gen) return; dud = false; au.src = u; au.play().catch(() => {}); } const t = await times(s); if (my !== gen) return; T = t; cur = a - 1; over(key, t[cur][2]); if (R.times && R.page && t[cur][2] !== R.page) { const p = t[cur][2]; const d = await page(p); if (my !== gen) return; R.page = p; R.first = d.lines.find((l) => l.w.length).w[0][0]; } await seek(startOf(cur), my, !keep); if (my !== gen) return; if (au.paused && on) await au.play(); retried = 0; } catch (e) { if (my !== gen) return; busy = false;
    if (e?.name === 'NotAllowedError') { hold(); return; } if (!retried) { retried = 1; S = 0; try { await load(true); if (my === gen) play(key, true); return; } catch { /* said below */ } } retried = 0; hold(); D.showToast('The recitation could not be fetched. The PC may be off.', 'error'); return; }
  clearInterval(timer); timer = setInterval(tick, 60); at(true);
}
function hold() { on = false; au.pause(); clearInterval(timer); timer = 0; told(); paintPlay(); }
function toggle() { if (on) { hold(); return; } if (T && S === sur(st.key).n && !au.error && !dud) { on = true; mine = true; D.hush(); mine = false; wake(); const my = ++gen; au.play().catch(() => {}); seek(Math.max(startOf(cur), au.currentTime * 1000 - 700), my, true).then(() => { if (my === gen && on && au.paused) return au.play(); }).catch(() => { if (my === gen) hold(); }); clearInterval(timer); timer = setInterval(tick, 60); told(); paintPlay(); } else play(st.key); }
function next() { // the ayah is over
  const my = ++gen; const last = T.length - 1; let to = cur + 1; if (R.times && R.page) {
    if (cur >= last || T[to][2] !== R.page) { // the page goes on with the next surah, or is over
      if (cur >= last && S < 114 && I.surahs[S].page === R.page) { yours = false; play(`${S + 1}:1`, true); return; } const [s, a] = R.first.split(':').map(Number);
      if (R.times !== 99 && turns >= R.times) { hold(); yours = false; turns = 1; st.key = R.first; if (s === S) { cur = a - 1; seek(startOf(cur), my).catch(() => {}); } else T = null; at(true); return; }
      turns++; if (s !== S) { yours = false; play(R.first, true); return; } to = a - 1;
    }
  } else if (R.times) { if (cur >= R.to - 1 || cur < R.from - 1) { if (R.times !== 99 && turns >= R.times) { hold(); yours = false; cur = R.from - 1; turns = 1; st.key = `${S}:${R.from}`; seek(startOf(cur), my).catch(() => {}); at(true); return; } turns++; to = R.from - 1; } } else if (cur >= last) { yours = false; if (S < 114) play(`${S + 1}:1`, true); else hold(); return; }
  const on_ = to === cur + 1 && !yours; yours = false; cur = to; st.key = `${S}:${cur + 1}`; over(st.key, T[cur][2]); if (on_) au.muted = false; else seek(startOf(cur), my).then(() => { if (my === gen && on && au.paused) au.play().catch(() => hold()); }).catch(() => hold()); at(true);
}
function tick(end) {
  if (!on || !T || busy) return; const t = au.currentTime * 1000; const [a, b] = T[cur]; const n = T[cur + 1]; const stop = n ? Math.min(b + 160, n[0] - 15) : b + 900; if (yours && stop - t < 600) wake(); if (end !== true && t < stop) { at(); return; }
  if (R.pause && !yours) { const my = ++gen; yours = true; seek(a, my).then(() => { if (my === gen && on && au.paused) au.play().catch(() => hold()); }).catch(() => hold()); told(); paintPlay(); return; } next();
}
au.addEventListener('timeupdate', () => tick()); au.addEventListener('ended', () => { if (on && !busy) tick(true); }); au.addEventListener('pause', () => { if (on && !busy && !au.ended && !au.seeking) setTimeout(() => { if (on && !busy && au.paused && !au.ended) hold(); }, 120); }); au.addEventListener('playing', () => { if (on) paintPlay(); });
let barAt = 0; let pageWas = 0;
function at(changed) { // where the recitation is, on the page
  const p = pageNow(); if (changed && T && cur >= T.length - 2 && S < 114) { times(S + 1).catch(() => {}); sound(S + 1).catch(() => {}); } if (changed) { told(); save(); marks(); gold(); paintPlay(); } if (st.mode !== 'home' && D.here() && follow && (changed || p !== pageWas) && !visible(p)) turnTo(p); else if (follow && p !== st.page && (!D.here() || st.mode === 'home' || visible(p))) { st.page = p; } pageWas = p;
  if (Date.now() - barAt > 110 && T?.[cur]) { barAt = Date.now(); const [a, b] = T[cur]; const k = Math.max(0, Math.min(1, (au.currentTime * 1000 - a) / (b - a))); document.querySelectorAll('.qr-bar i').forEach((i) => { i.style.transform = `scaleX(${k.toFixed(3)})`; }); }
}
function words2() { const s = sur(st.key); if (yours && on) return 'Your turn'; if (R.times && (R.page || R.s === s.n)) { const many = R.page ? `Page ${shown(R.page)}, ` : R.from === R.to ? '' : `Ayah ${R.from} to ${R.to}, `; return R.times === 99 ? `${many}${many ? 'time' : 'Time'} ${turns}` : `${many}${many ? 'time' : 'Time'} ${turns} of ${R.times}`; } const k = sets().size && !small.matches ? whole() : 0; return `Page ${shown(pageNow())}${k ? `, ${share(k)} memorized` : ''}`; }
function paintPlay() {
  if (!I) return; paintRail(); const s = sur(st.key); if (st.mode !== 'home') for (const el of document.querySelectorAll(`${small.matches ? '#qr-title, ' : ''}.qr-name b`)) if (el.textContent !== s.name) el.textContent = s.name; for (const el of document.querySelectorAll('.qr-pp')) { const k = on ? 'stop' : 'play'; if (el.dataset.k !== k) { el.dataset.k = k; el.innerHTML = on ? STOP : PLAY; el.setAttribute('aria-label', on ? 'Pause' : 'Play'); } } for (const el of document.querySelectorAll('.qr-a')) { const m = el.querySelector('em'); const k = on && el.dataset.key === st.key ? 'stop' : 'play'; if (m.dataset.k !== k) { m.dataset.k = k; m.innerHTML = k === 'stop' ? STOP : PLAY; } }
  for (const el of document.querySelectorAll('.qr-w1')) { const t = el.closest('.qr-ctl') || el.closest('.qr-side') ? `Ayah ${num(st.key)}` : nameOf(st.key); if (el.textContent !== t) el.textContent = t; } for (const el of document.querySelectorAll('.qr-w2')) { const t = words2(); if (el.textContent !== t) el.textContent = t; }
  for (const c of document.querySelectorAll('.qr-ctl')) { c.querySelectorAll('[data-times]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.times) === R.times))); c.querySelectorAll('[data-pause]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.pause === '1') === R.pause))); const wh = c.querySelector('.qr-whole'); if (!wh) continue; const ch = chips(); if (wh._h !== ch) { wh._h = ch; wh.innerHTML = ch; } const same = R.times && !R.page && R.s === s.n; const f = c.querySelector('[data-r="from"]'); const t = c.querySelector('[data-r="to"]'); if (f.options.length !== s.ayahs) { const [x, y] = pickers(); f.innerHTML = x; t.innerHTML = y; } else if (document.activeElement !== f && document.activeElement !== t) { f.value = String(same ? R.from : num(st.key)); t.value = String(same ? R.to : num(st.key)); } }
  for (const b of document.querySelectorAll('.qr-rep')) b.setAttribute('aria-pressed', String(R.times > 0)); paintMini();
}
// while it is read on another page of The Lair: one small line to stop it or come back
// on a phone the line with play and Repeat lies over the page, outside what moves
function dock() { let d = $('qr-dock'); const want = small.matches && I && ((D.here() && st.mode !== 'home') || on); document.body.classList.toggle('qr-line', !!want); if (!want) { d?.remove(); return; } d?.classList.toggle('away', !D.here()); if (d) return; const t = document.createElement('template'); t.innerHTML = pill(); d = t.content.firstElementChild; d.id = 'qr-dock'; d.classList.add('qr-dock'); d.classList.toggle('away', !D.here()); d.addEventListener('click', (e) => { if (!D.here() && !e.target.closest('.qr-pp')) { e.stopPropagation(); D.openView('quran'); return; } onClick(e); }); document.body.append(d); paintPlay(); }
function paintMini() { dock(); const away = on && !D.here() && !small.matches; let m = $('qr-mini'); if (!away) { m?.remove(); return; } if (m) return; m = document.createElement('div'); m.id = 'qr-mini'; m.className = 'qr-pill qr-mini rm-g'; m.innerHTML = `<button type="button" class="qr-pp" aria-label="Pause">${STOP}</button><button type="button" class="qr-mid"><b class="qr-w1"></b><span class="qr-w2"></span></button>`; document.body.append(m); m.firstChild.addEventListener('click', hold); m.lastChild.addEventListener('click', () => D.openView('quran')); paintPlay(); }
let setUp = false; let mine = false;
function told() { // the lock screen
  const m = navigator.mediaSession; if (!m || typeof MediaMetadata === 'undefined') return; if (!on) { if (setUp) m.playbackState = 'paused'; return; }
  m.metadata = new MediaMetadata({ title: nameOf(st.key), artist: I.reader, album: 'Quran' }); m.playbackState = 'playing'; setUp = true; const set = (k, f) => { try { m.setActionHandler(k, f); } catch { /* not this browser */ } };
  const by = (n) => () => { const k = cur + n; if (T && k >= 0 && k < T.length) play(`${S}:${k + 1}`); }; set('play', () => { if (!on) toggle(); }); set('pause', () => hold()); set('previoustrack', by(-1)); set('nexttrack', by(1)); set('seekbackward', null); set('seekforward', null); set('seekto', null); try { m.setPositionState?.(); } catch { /* as before */ }
}
export function quiet() { if (on && !mine) hold(); } // something else starts to sound
export const sounding = () => on;

// ---------- the start ----------
let dressed = null;
export function init(d) {
  D = d; document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/css/quran.css?v=5">'); const ln = document.head.lastElementChild; dressed = Promise.race([new Promise((ok) => { ln.onload = ok; ln.onerror = ok; }), new Promise((ok) => setTimeout(ok, 2500))]);
  $('qr-up').insertAdjacentHTML('afterend', '<div id="qr-tools" hidden></div>'); $('qr-tools').addEventListener('click', onClick); holds($('qr-body')); rails($('qr-body'));
  new MutationObserver(() => { if (!I || !D.here() || st.mode === 'home' && !$('qr-body').firstElementChild) return; $('qr-body').querySelectorAll('img[data-pic]').forEach((im) => im.removeAttribute('src')); fill($('qr-body')); pg?.redraw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-light'] });
  addEventListener('online', () => { setTimeout(() => { flush(); goOn(); }, 1500); }); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => { if (waiting().length) flush(); goOn(); }, 1200); });
  const B = $('qr-body'); B.addEventListener('click', onClick); B.addEventListener('input', onInput); B.addEventListener('change', onChange); $('qr-up').addEventListener('click', () => open('home'));
  B.addEventListener('wheel', (e) => { const r = e.target.closest('.qr-cards'); if (!r || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; const was = r.scrollLeft; r.scrollLeft += e.deltaY; if (r.scrollLeft !== was) e.preventDefault(); }, { passive: false });
  addEventListener('keydown', (e) => { if (!D.here() || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.querySelector('#sheet.active')) return; if (st.mode === 'home') return; if (e.key === 'ArrowLeft' || e.key === 'PageDown' && st.mode === 'read') { e.preventDefault(); step(1); } else if (e.key === 'ArrowRight' || e.key === 'PageUp' && st.mode === 'read') { e.preventDefault(); step(-1); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } else if (e.key === 'Escape') open('home'); });
  let wasSmall = small.matches; let wideWas = innerWidth; let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!D.here() || !I) return; const turnOver = wasSmall !== small.matches; wasSmall = small.matches; if (turnOver) { $('qr-body').innerHTML = ''; draw(); } else if (st.mode === 'read') { if (!small.matches || innerWidth !== wideWas) { $('qr-body').innerHTML = ''; draw(); } } else if (small.matches) railTop();
    wideWas = innerWidth; if (st.mode === 'read') return; if (st.mode === 'word') layAll(); else if (st.mode === 'home') sayHome(); }, 160); });
  document.addEventListener('play', (e) => { if (e.target.tagName === 'VIDEO' && !e.target.muted) quiet(); }, true);
}
// before it is opened: what the device already has is read, and the page somebody is on, so that it is there at once
export async function ready() { try { await load(); } catch { return; } page(st.page).catch(() => {}); pic(st.page).then(() => ahead(st.page)).catch(() => {}); }
export async function show() {
  const B = $('qr-body'); if (!I) B.innerHTML = '<div class="qr-wait" aria-busy="true"></div>'; try { await load(); await dressed; sized(); } catch (e) { document.body.dataset.qr = 'home'; B.innerHTML = `<div class="qr-off"><p>${esc(e?.message || 'The PC is not answering right now.')}</p><button type="button" class="btn" data-do="again">Try again</button></div>`; return; } if (!D.here()) return;
  if (!B.querySelector('.qr-home, .qr-read, .qr-one, .qr-words, .qr-ayahs')) { st.mode = 'home'; homeTab = store.get().tab && store.get().tab !== 'read' ? 'tr' : 'read'; } draw();
}
export function leave() { if (st.mode === 'home') $('qr-body').innerHTML = ''; setTimeout(paintMini, 0); }
