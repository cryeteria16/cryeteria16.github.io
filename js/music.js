// Music in The Lair. The songs live on the home PC (lair-server/music.js); this is the library,
// playlists, the player, and "Save on this phone" for listening with the PC off or with no signal.
//
// Saved songs are kept by the browser on this device (Cache Storage, "lair-music-v1"), together
// with the last library list, so Music still opens and plays when the PC cannot be reached.
// Loaded by lair.js the first time Music is opened; lair.js hands over its helpers in init.

const CACHE = 'lair-music-v1';
const KEY = { lib: '/_music/library', track: (id) => `/_music/track/${id}`, cover: (k) => `/_music/cover/${k}` };
const PASS_FRESH_MS = 10 * 3600_000; // links to songs and covers are refreshed well before they run out
const PAGE = 300;                    // rows drawn at a time

import * as RM from './rooms.js?v=8'; // Horizon's glass rooms
let L; // helpers from lair.js: $, esc, icon, api, postJSON, fetchWithAuth, PC, showToast, showConfirm, askText, openSheet, closeSheet, actionSheet, openView, queueUploads, fmtBytes
const canSave = typeof caches !== 'undefined';

const S = {
  tracks: [], byId: new Map(), lists: [], pass: '', passAt: 0,
  pcOn: null, problem: '', scanning: null, loaded: false,
  saved: new Set(),
  seg: (() => { try { const s = localStorage.getItem('lair.music.seg'); if (!localStorage.getItem('lair.music.front')) { localStorage.setItem('lair.music.front', '1'); return 'front'; } return ['front', 'songs', 'albums', 'lists', 'saved'].includes(s) ? s : 'front'; } catch { return 'front'; } })(), detail: null, query: '', limit: PAGE, shown: [],
  source: [], queue: [], pos: -1, shuffle: false, repeat: false, ownLoop: false,
  pick: null, // songs ticked in Select mode (a Set), or null
  plays: {},  // song id -> { n: times played, last: when }
};
const dl = { queue: [], active: false, done: 0, failed: 0, total: 0, stop: false };

// ---------- small helpers ----------
const fmtDur = (s) => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return `${m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sorter = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }); // one made once: asking each time made sorting 700 songs the slowest part of drawing the page
const byText = (a, b) => sorter.compare(a, b);
const artistOf = (t) => t.artist || 'Unknown artist';
const albumKey = (t) => `${(t.aa || t.artist || '').toLowerCase()}|${(t.album || '').toLowerCase()}`;
// a cover kept on this phone is shown from the phone; otherwise it comes from the PC, when the PC is on
const kept = new Map(); // cover key -> local address
const coverUrl = (t) => (!t || !t.art ? '' : kept.get(t.art) || (S.pcOn !== false && S.pass ? `${L.PC}/api/music/cover?k=${t.art}&t=${encodeURIComponent(S.pass)}` : ''));
// The pass is remembered on the device, so covers the device already holds show at once, before the PC has answered.
// Only while it has a good hour left: a link the PC refuses counts toward its lock-out. Songs still wait for a new one.
const PASS_KEY = 'lair.music.pass';
const passGood = (p) => { try { return JSON.parse(atob(p.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 - Date.now() > 3600_000; } catch { return false; } };
async function keepCover(cache, key) {
  if (kept.has(key)) return;
  const r = await cache.match(KEY.cover(key));
  if (r) kept.set(key, URL.createObjectURL(await r.blob()));
}
const current = () => S.byId.get(S.queue[S.pos]) || null;
// Playlists kept on this phone: every song in them is saved, and songs added later are saved the next time Music opens
const KEEP = 'lair.music.keep';
const keptLists = () => { try { const a = JSON.parse(localStorage.getItem(KEEP) || '[]'); return new Set(Array.isArray(a) ? a : []); } catch { return new Set(); } };
const setKept = (set) => { try { localStorage.setItem(KEEP, JSON.stringify([...set])); } catch {} };
function keepUp() { // queue anything missing from kept playlists (only when the PC answered)
  if (!canSave || S.pcOn !== true) return;
  const keep = keptLists(); if (!keep.size) return;
  const live = new Set(S.lists.map((l) => l.id));
  const gone = [...keep].filter((id) => !live.has(id)); if (gone.length) { gone.forEach((id) => keep.delete(id)); setKept(keep); }
  keepListArt(keep).catch(() => {});
  const want = S.lists.filter((l) => keep.has(l.id)).flatMap((l) => l.tracks).filter((id) => S.byId.has(id) && !S.saved.has(id));
  if (want.length) saveTracks([...new Set(want)]);
}
const store = async () => caches.open(CACHE);
async function keepListArt(keep) { // a kept playlist's own picture is saved with its songs
  const want = S.lists.filter((l) => keep.has(l.id) && l.art && !kept.has(l.art)).map((l) => l.art); if (!want.length) return;
  const cache = await store();
  for (const k of want) {
    if (!(await cache.match(KEY.cover(k)))) { const c = await L.fetchWithAuth(`${L.PC}/api/music/cover?k=${k}`).catch(() => null); if (c && c.ok) await cache.put(KEY.cover(k), c); }
    await keepCover(cache, k).catch(() => {});
  }
}

// ---------- how often each song was played ----------
// A play counts once a good part of the song was heard. The owner's counts live on the PC, so every
// device shows the same; plays made with the PC off wait on this phone (PEND) and go up later.
// Someone who is not the owner keeps their own counts on their phone (MINE).
const PEND = 'lair.music.played'; const MINE = 'lair.music.myplays';
const readStore = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : fallback; } catch { return fallback; } };
const writeStore = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let pending = [];
function playsOf(id) {
  const p = S.plays[id]; let n = p ? p.n : 0; let last = p ? p.last : 0;
  for (const x of pending) if (x.id === id) { n++; if (x.at > last) last = x.at; }
  return { n, last };
}
function notePlay(id) {
  const at = Date.now();
  if (L.lookOnly) { const e = S.plays[id] || (S.plays[id] = { n: 0, last: 0 }); e.n++; e.last = at; writeStore(MINE, S.plays); }
  else { pending.push({ id, at }); if (pending.length > 3000) pending.shift(); writeStore(PEND, pending); sendPlays(); }
  if (S.detail && S.detail.type === 'auto' && !S.pick) render();
  paintNow();
}
let sending = false;
async function sendPlays() {
  if (sending || !pending.length || S.pcOn !== true || L.lookOnly) return;
  sending = true; const batch = pending.slice();
  try {
    const data = await L.api('/api/music/played', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plays: batch }) });
    if (data.plays) S.plays = data.plays;
    pending = pending.slice(batch.length); writeStore(PEND, pending);
    remember({ tracks: S.tracks, lists: S.lists });
  } catch { /* the PC went quiet: they stay here and go up next time */ }
  sending = false;
}
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };
const AUTO = { recent: 'Recently played', top: 'Most played' };
function autoList(key) {
  const all = S.tracks.map((t) => ({ t, p: playsOf(t.id) })).filter((x) => x.p.n > 0);
  all.sort(key === 'top' ? (a, b) => b.p.n - a.p.n || b.p.last - a.p.last : (a, b) => b.p.last - a.p.last);
  return all.slice(0, 100).map((x) => x.t);
}

// ---------- sorting: one choice for songs, one for albums, kept on this device ----------
const SORT_KEY = 'lair.music.sort';
const SORTS = { title: 'Song name (A to Z)', added: 'Recently added', artist: 'Artist', album: 'Album', year: 'Year (newest first)', top: 'Most played', heard: 'Recently played' };
const ALBUM_SORTS = { title: 'Album name (A to Z)', added: 'Recently added', artist: 'Artist', year: 'Year (newest first)' };
const sorts = readStore(SORT_KEY, {});
const songSort = () => (SORTS[sorts.songs] ? sorts.songs : 'title');
const albumSort = () => (ALBUM_SORTS[sorts.albums] ? sorts.albums : 'title');
const addedAt = (t) => t.added || t.v || 0; // an older saved list has no 'added', so the file's date stands in
const byTitle = (a, b) => byText(a.title, b.title) || byText(a.artist, b.artist);
const inAlbum = (a, b) => (a.disc - b.disc) || (a.no - b.no) || byTitle(a, b);
function sortSongs(items) {
  const k = songSort();
  if (k === 'added') return items.sort((a, b) => addedAt(b) - addedAt(a) || byTitle(a, b));
  if (k === 'artist') return items.sort((a, b) => byText(artistOf(a), artistOf(b)) || byText(a.album, b.album) || inAlbum(a, b));
  if (k === 'album') return items.sort((a, b) => (!a.album - !b.album) || byText(a.album, b.album) || inAlbum(a, b));
  if (k === 'year') return items.sort((a, b) => (b.year || 0) - (a.year || 0) || byText(a.album, b.album) || inAlbum(a, b));
  if (k === 'top' || k === 'heard') {
    const p = new Map(items.map((t) => [t.id, playsOf(t.id)]));
    return items.sort((a, b) => { const x = p.get(a.id); const y = p.get(b.id); return (k === 'top' ? y.n - x.n : 0) || y.last - x.last || byTitle(a, b); });
  }
  return items.sort(byTitle);
}
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const sortBtn = (albums) => `<button class="btn" data-act="${albums ? 'sort-albums' : 'sort'}">${L.icon('list')}Sort: ${albums ? ALBUM_SORTS[albumSort()] : SORTS[songSort()]}</button>`;
function sortMenu(albums) {
  const all = albums ? ALBUM_SORTS : SORTS; const now = albums ? albumSort() : songSort();
  L.actionSheet(albums ? 'Sort albums by' : 'Sort songs by', Object.keys(all).map((k) => ({ label: all[k], icon: k === now ? 'check' : albums ? 'list' : 'music', run: () => { sorts[albums ? 'albums' : 'songs'] = k; writeStore(SORT_KEY, sorts); S.limit = PAGE; render(); } })));
}

// ---------- loading the library ----------
function apply(data) {
  S.tracks = Array.isArray(data.tracks) ? data.tracks : [];
  S.byId = new Map(S.tracks.map((t) => [t.id, t]));
  S.lists = Array.isArray(data.lists) ? data.lists : [];
  if (L.lookOnly) S.plays = readStore(MINE, {});
  else if (data.plays && typeof data.plays === 'object') S.plays = data.plays;
  S.scanning = data.scanning || null;
  if (data.pass) { S.pass = data.pass; S.passAt = Date.now(); S.listsAt = Date.now(); try { localStorage.setItem(PASS_KEY, data.pass); } catch {} } // only the PC's own answer carries a pass
  S.loaded = true;
}
async function readSaved() {
  if (!canSave) return;
  try {
    const cache = await store();
    const paths = (await cache.keys()).map((r) => new URL(r.url).pathname);
    S.saved = new Set(paths.filter((p) => p.startsWith('/_music/track/')).map((p) => p.split('/').pop()));
    for (const p of paths) if (p.startsWith('/_music/cover/')) await keepCover(cache, p.split('/').pop()).catch(() => {});
  } catch { S.saved = new Set(); }
}
async function remember(data) {
  if (!canSave) return;
  try { await (await store()).put(KEY.lib, new Response(JSON.stringify({ tracks: data.tracks, lists: data.lists, plays: L.lookOnly ? undefined : S.plays }), { headers: { 'Content-Type': 'application/json' } })); } catch {}
}
async function recall() {
  if (!canSave) return null;
  try { const r = await (await store()).match(KEY.lib); return r ? await r.json() : null; } catch { return null; }
}

let loading = null; let pollTimer = null; let savedReady = Promise.resolve(); let savedKnown = true; let drewBlind = false;
function load(fresh = false) {
  if (loading) return loading;
  loading = (async () => {
    try {
      const data = await L.api(`/api/music/library${fresh ? '?fresh=1' : ''}`);
      await savedReady; // what is on this phone is known before anything is queued for saving
      apply(data); S.pcOn = true; S.problem = '';
      remember(data); keepUp(); sendPlays(); setTimeout(autoCovers, 4000);
      clearTimeout(pollTimer);
      if ((data.scanning || data.looking) && visible()) pollTimer = setTimeout(() => load(), data.scanning ? 3000 : 2000); // it answered with what it knew and is still looking
    } catch (e) {
      S.pcOn = false; S.problem = e.offline ? '' : e.message;
      if (!S.loaded) { const old = await recall(); if (old) apply(old); else S.loaded = true; }
    }
    loading = null;
    render(); paintNow();
  })();
  return loading;
}
// Before making links to songs or covers: make sure the pass in them is not about to run out
async function freshPass() {
  if (S.pass && Date.now() - S.passAt < PASS_FRESH_MS) return;
  await load();
}

// ---------- what is on screen ----------
const visible = () => L.$('view-music').classList.contains('active');

function listFor() {
  const d = S.detail;
  if (d && d.type === 'album') return S.tracks.filter((t) => albumKey(t) === d.key).sort((a, b) => (a.disc - b.disc) || (a.no - b.no) || byText(a.title, b.title));
  if (d && d.type === 'list') { const l = S.lists.find((x) => x.id === d.id); return l ? l.tracks.map((id) => S.byId.get(id)).filter(Boolean) : []; }
  if (d && d.type === 'auto') return autoList(d.key);
  let items = S.seg === 'saved' ? S.tracks.filter((t) => S.saved.has(t.id)) : [...S.tracks];
  const q = S.query;
  if (q) items = items.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  return sortSongs(items);
}

// ---------- the record shelf (js/music-shelf.js, 22 Dec 2026), Horizon only, loaded the first time Albums is opened ----------
const SHELF_JS = './music-shelf.js?v=5'; let shelf = null; let shelfReady = null;
const albumIds = (key) => S.tracks.filter((t) => albumKey(t) === key).sort((a, b) => (a.disc || 0) - (b.disc || 0) || (a.no || 0) - (b.no || 0) || byText(a.title, b.title)).map((t) => t.id);
const albumOn = () => { const t = current(); return t ? albumKey(t) : ''; };
async function showShelf(albums) {
  try {
    shelfReady ||= import(SHELF_JS); const m = await shelfReady;
    if (!shelf) {
      shelf = m.create({ icon: L.icon, esc: L.esc, toast: L.showToast,
        play: (a) => { if (albumOn() === a.key) toggle(); else { noteJump({ type: 'album', key: a.key }); const ids = albumIds(a.key); playList(ids, S.pcOn === false ? ids.find((id) => S.saved.has(id)) : ids[0]); } },
        open: (a) => { S.detail = { type: 'album', key: a.key, title: a.title, artist: a.artist }; S.limit = PAGE; render(); window.scrollTo(0, 0); },
        playing: (key) => !audio.paused && albumOn() === key });
      for (const ev of ['play', 'pause']) audio.addEventListener(ev, () => shelf.tune());
      m.sideways.addEventListener('change', turnShelf);
    }
  } catch { shelfReady = null; return; } // no connection the first time: the grid is there
  const slot = L.$('ms-slot'); if (!slot) return;
  shelf.place(slot); shelf.set(albums.map((a) => ({ key: a.key, title: a.title, artist: a.artist, n: a.n, url: coverUrl(a.cover) }))); turnShelf();
}
// ---------- Listen as a cover flow (Horizon, 2 Jan 2027): the albums played last stand around the one playing ----------
// Under it the song, the line and the three buttons (on a computer those are in the glass player at the bottom).
let flow = null; let flowKeys = []; let flowHue = 0; const flowUrl = (a) => coverUrl(a.cover);
function flowList() { // the order stays as it is until an album is new or gone: nothing jumps while it is looked at
  const all = albumsAll(); const by = new Map(all.map((a) => [a.key, a])); const on = albumOn();
  if (!flowKeys.length || flowKeys.some((k) => !by.has(k)) || (on && by.has(on) && !flowKeys.includes(on))) {
    const keys = [...new Set([...(on && by.has(on) ? [on] : []), ...jumpItems(all).filter((j) => j.kind === 'album').map((j) => j.x.key), ...[...all].sort((a, b) => b.added - a.added || byText(a.title, b.title)).map((a) => a.key)])].slice(0, 41);
    flowKeys = []; keys.forEach((k, i) => { if (i % 2) flowKeys.push(k); else flowKeys.unshift(k); }); // the first in the middle, then one to each side
  }
  return flowKeys.map((k) => by.get(k));
}
const flowTop = () => `<div class="mf"><div id="mf-slot"></div><button class="mf-words" data-act="flow-open"><b class="rm-big"></b><span></span></button>
  <div class="mf-line"><span data-cur>0:00</span><input type="range" class="m-seek" min="0" max="1000" value="0" aria-label="Position in the song"><span data-dur>0:00</span></div>
  <div class="mf-btns"><button data-act="flow-prev" aria-label="Previous song">${L.icon('back')}</button><button class="mf-play" data-act="flow-play" aria-label="Play"></button><button data-act="flow-next" aria-label="Next song">${L.icon('chev')}</button></div></div>`;
const flowOn = () => !!L && visible() && S.seg === 'front' && !S.detail && !!L.$('mf-slot');
async function showFlow() {
  const albums = flowList();
  try {
    shelfReady ||= import(SHELF_JS); const m = await shelfReady; if (!L.$('mf-slot')) return;
    if (!flow) {
      flow = m.create({ flow: true, icon: L.icon, esc: L.esc, toast: L.showToast, said: flowSaid, open: () => {}, playing: (key) => !audio.paused && albumOn() === key, play: flowPlay });
      if (albumOn()) flow.first = albumOn();
    }
  } catch { shelfReady = null; return; } // no connection the first time: the name and the buttons are there
  flow.place(L.$('mf-slot')); const was = flow.middle(); flow.set(albums.map((a) => ({ key: a.key, title: a.title, artist: a.artist, n: a.n, url: flowUrl(a) })), flow.first || (was ? was.key : flowKeys[Math.floor(flowKeys.length / 2)])); flow.first = ''; flowPaint();
}
function flowPlay(a) { if (!a) return; if (albumOn() === a.key) { toggle(); return; } noteJump({ type: 'album', key: a.key }); const ids = albumIds(a.key); playList(ids, S.pcOn === false ? ids.find((id) => S.saved.has(id)) : ids[0]); }
function flowSaid(a, still) { flowPaint(a); if (still) { flowHue = a.hue; pageColours(); } }
function flowPaint(a = flow?.middle()) { // the song's name while its album is in the middle, the album's own otherwise
  if (!flowOn()) return; const w = L.$('music-body').querySelector('.mf'); const t = current(); const mine = !!t && (!a || albumOn() === a.key); const [n, by] = mine ? [t.title, artistOf(t)] : a ? [a.title, a.artist] : ['', ''];
  const b = w.querySelector('.mf-words b'); if (b.textContent !== n) { b.textContent = n; w.querySelector('.mf-words span').textContent = by; w.querySelector('.mf-words').classList.toggle('long', n.length > 24); }
  w.classList.toggle('mine', mine); const on = mine && (!audio.paused || (wantPlay && audio.readyState < 3)); const p = w.querySelector('.mf-play'); if (p.dataset.on !== String(on)) { p.dataset.on = on; p.innerHTML = on ? L.icon('pause') : L.icon('playf', 'fill'); p.setAttribute('aria-label', on ? 'Pause' : 'Play'); }
  lines();
}
function flowAct(act) { const a = flow?.middle(); const mine = a && albumOn() === a.key; if (act === 'flow-play') flowPlay(a); else if (act === 'flow-open' && a) { S.detail = { type: 'album', key: a.key, title: a.title, artist: a.artist }; S.limit = PAGE; render(); window.scrollTo(0, 0); } else if (act === 'flow-next') { if (mine) next(); else flow?.step(1); } else if (act === 'flow-prev') { if (mine) prevSong(); else flow?.step(-1); } }
// the page stands in the colours of what it shows: an album, the middle of the flow, else what is playing
function pageColours() {
  if (!RM.on || !visible()) return; const d = S.detail; let a = null;
  if (d && d.type === 'album') a = S.tracks.find((t) => albumKey(t) === d.key); else if (d && d.type === 'list') { const l = S.lists.find((x) => x.id === d.id); if (l) { const u = listPics(l)[0]; if (u) { RM.back('music', { url: u, kind: 'blur' }); return; } } }
  else if (!d && S.seg === 'front' && flow?.middle()) { const m = flow.middle(); RM.back('music', { url: m.url, kind: 'blur', hue: m.hue }); return; }
  a ||= current() || S.byId.get(albumIds(flowKeys[Math.floor(flowKeys.length / 2)] || '')[0]); if (a) RM.back('music', { url: coverUrl(a), kind: 'blur', hue: flowHue || 262 });
}
// the lines that can be dragged: the one in the player and the one under the flow
let dragging = null;
function lines() {
  const t = current(); const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (t?.dur || 0);
  for (const s of document.querySelectorAll('.m-seek')) { const v = dragging === s ? s.value / 1000 : dur ? Math.min(1, (audio.currentTime || 0) / dur) : 0; if (dragging !== s) s.value = Math.round(v * 1000); s.style.setProperty('--p', `${(v * 100).toFixed(1)}%`); const c = s.parentNode.querySelector('[data-cur]'); const d = s.parentNode.querySelector('[data-dur]'); const x = fmtDur(v * dur); if (c.textContent !== x) c.textContent = x; const y = fmtDur(dur); if (d.textContent !== y) d.textContent = y; }
}
function lineBind() {
  document.addEventListener('input', (e) => { if (e.target.classList?.contains('m-seek')) { dragging = e.target; lines(); } });
  document.addEventListener('change', (e) => { const s = e.target; if (!s.classList?.contains('m-seek')) return; dragging = null; const dur = Number.isFinite(audio.duration) ? audio.duration : 0; if (dur) audio.currentTime = (dur * s.value) / 1000; lines(); });
  const bar = L.$('player-bar'); const p = document.createElement('button'); p.className = 'pb-btn pb-prev'; p.setAttribute('aria-label', 'Previous song'); p.innerHTML = L.icon('back'); p.addEventListener('click', prevSong); L.$('pb-play').before(p); L.$('pb-next').innerHTML = L.icon('chev');
  const l = document.createElement('div'); l.className = 'pb-seek'; l.innerHTML = '<span data-cur>0:00</span><input type="range" class="m-seek" min="0" max="1000" value="0" aria-label="Position in the song"><span data-dur>0:00</span>'; l.addEventListener('pointerdown', (e) => e.stopPropagation()); L.$('pb-next').after(l); bar.classList.add('rm-pb');
  for (const ev of ['play', 'pause', 'loadedmetadata']) audio.addEventListener(ev, () => flowPaint());
}
// a phone turned on its side on Albums: the shelf takes the whole screen, and goes back when it is upright again
function turnShelf() { shelf?.turned(visible() && S.seg === 'albums' && !S.detail && !S.pick && !document.querySelector('.overlay.active')); }
// A playlist's picture: the one the owner chose; without one, the covers of its first songs (four as a square of
// squares, fewer as one picture), else the list icon.
function listPics(l) {
  const own = l.art ? coverUrl(l) : '';
  if (own) return [own];
  const seen = new Set(); const pics = [];
  for (const id of l.tracks) { const t = S.byId.get(id); if (!t || !t.art || seen.has(t.art)) continue; const u = coverUrl(t); if (!u) continue; seen.add(t.art); pics.push(u); if (pics.length === 4) break; }
  return pics.length < 4 ? pics.slice(0, 1) : pics;
}
function listArt(l, cls, extra = '') {
  const own = l.art ? coverUrl(l) : '';
  if (own) return `<span class="${cls}"><img class="m-art" src="${L.esc(own)}" alt="" loading="lazy" decoding="async">${L.icon('list')}${extra}</span>`;
  return madeCover(l.name, madeArts(l), cls, extra);
}
// ---------- a made cover (24 Dec 2026): a playlist with no picture of its own ----------
// Its name in large type on two colours taken from its first songs' covers (it used to be four small squares). A cover's
// colour is read once on this device from a tiny copy of the picture and remembered (lair.music.hues, by the picture's
// own name); until it is known, and for a playlist whose songs have no covers, the page's own purple-grey stands in.
const HUES = 'lair.music.hues'; let hues = null; const hueBusy = new Set();
const hueOf = (k) => { hues ||= readStore(HUES, {}); const v = hues[k]; return Array.isArray(v) && v.length === 3 ? v : null; };
function madeArts(l) {
  const out = [];
  for (const id of l.tracks) { const t = S.byId.get(id); if (t && t.art && !out.includes(t.art)) { out.push(t.art); if (out.length === 2) break; } }
  return out;
}
// two colours for the page from one or two read ones: deep enough for white words, the second a step darker
function madeStyle(a, b) {
  if (!a) return '';
  const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const one = `hsl(${a[0]} ${lim(a[1], 22, 62)}% ${lim(a[2], 30, 46)}%)`;
  const two = b ? `hsl(${b[0]} ${lim(b[1], 20, 58)}% ${lim(b[2] - 8, 16, 30)}%)` : `hsl(${(a[0] + 24) % 360} ${lim(a[1], 20, 55)}% ${lim(a[2] - 22, 14, 24)}%)`;
  return `--c1:${one};--c2:${two}`;
}
function madeCover(name, arts, cls, extra = '', mark = '') {
  const a = arts[0] ? hueOf(arts[0]) : null; const b = arts[1] ? hueOf(arts[1]) : null;
  const need = arts.filter((k) => !hueOf(k));
  const st = madeStyle(a, b);
  return `<span class="${cls} m-made"${st ? ` style="${st}"` : ''}${need.length ? ` data-hue="${L.esc(arts.join(' '))}"` : ''}><span class="m-made-in">${mark}<b>${L.esc(name)}</b></span>${extra}</span>`;
}
// the main colour of a cover: the strongest of twelve colour families in a 24px copy, weighing vivid pixels more
async function hueRead(k) {
  const url = kept.get(k) || (S.pcOn !== false && S.pass ? `${L.PC}/api/music/cover?k=${k}&t=${encodeURIComponent(S.pass)}` : '');
  if (!url) return null;
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, 24, 24); bmp.close?.();
  const px = g.getImageData(0, 0, 24, 24).data;
  const fam = Array.from({ length: 12 }, () => [0, 0, 0, 0, 0]); let grey = 0; let light = 0;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255; const gr = px[i + 1] / 255; const bl = px[i + 2] / 255;
    const mx = Math.max(r, gr, bl); const mn = Math.min(r, gr, bl); const d = mx - mn; const l = (mx + mn) / 2;
    light += l;
    if (d < 0.08 || l < 0.08 || l > 0.94) { grey++; continue; }
    const sat = d / (1 - Math.abs(2 * l - 1));
    let h = mx === r ? ((gr - bl) / d) % 6 : mx === gr ? (bl - r) / d + 2 : (r - gr) / d + 4; h = (h * 60 + 360) % 360;
    const w = sat * sat * (1 - Math.abs(l - 0.5)); const b = fam[Math.floor(h / 30) % 12];
    b[0] += w; b[1] += Math.cos((h * Math.PI) / 180) * w; b[2] += Math.sin((h * Math.PI) / 180) * w; b[3] += sat * w; b[4] += l * w;
  }
  const top = fam.reduce((x, y) => (y[0] > x[0] ? y : x));
  if (!top[0] || grey > 24 * 24 * 0.97) return [262, 6, Math.round((light / (24 * 24)) * 60 + 14)]; // a black-and-white cover: grey, a breath of the page's purple
  return [Math.round((Math.atan2(top[2], top[1]) * 180) / Math.PI + 360) % 360, Math.round((top[3] / top[0]) * 100), Math.round((top[4] / top[0]) * 100)];
}
// after a draw: read the colours still unknown (a few at a time) and paint the made covers that were waiting for them
function hueFill() {
  const els = [...L.$('music-body').querySelectorAll('.m-made[data-hue]')]; if (!els.length) return;
  const want = [...new Set(els.flatMap((el) => el.dataset.hue.split(' ')))].filter((k) => k && !hueOf(k) && !hueBusy.has(k)).slice(0, 8);
  const paint = () => { for (const el of document.querySelectorAll('#music-body .m-made[data-hue]')) { const [x, y] = el.dataset.hue.split(' '); const st = madeStyle(x ? hueOf(x) : null, y ? hueOf(y) : null); if (st) el.style.cssText = st; if ((!x || hueOf(x)) && (!y || hueOf(y))) el.removeAttribute('data-hue'); } };
  if (!want.length) return paint();
  for (const k of want) hueBusy.add(k);
  Promise.all(want.map((k) => hueRead(k).then((v) => { if (v) hues[k] = v; }).catch(() => {}))).then(() => {
    for (const k of want) hueBusy.delete(k);
    const keys = Object.keys(hues); if (keys.length > 600) for (const k of keys.slice(0, keys.length - 600)) delete hues[k];
    writeStore(HUES, hues); paint();
    if (want.some((k) => hueOf(k))) hueFill();                           // the next few
  });
}
// The colours behind the top of an album or a playlist come from its own cover (Horizon): the same picture again,
// blurred into a soft cloud by the styles. Nothing is worked out here; a page without a cover stays grey.
const tintOf = (url) => (url ? ` style="--m-pic:url(&quot;${L.esc(url)}&quot;)"` : '');
// The top of an album or a playlist: its picture, its name, how much is in it. The owner taps a playlist's picture to change it.
function hero(d, list, items) {
  const mins = Math.round(items.reduce((n, t) => n + (t.dur || 0), 0) / 60);
  const long = mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : mins ? `${mins} min` : '';
  const pic = list ? listArt(list, 'album-cover') : d.type === 'album' ? art(items.find((t) => t.art) || items[0], 'album-cover') : autoArt(d.key, 'album-cover');
  const can = list && canEditLists();
  const tint = tintOf(list ? listPics(list)[0] : d.type === 'album' ? coverUrl(items.find((t) => t.art)) : '');
  return `<div class="m-hero"${tint}>${can ? `<button class="m-hero-pic" data-act="cover" aria-label="${list.art ? 'Change' : 'Choose'} the cover picture" title="${list.art ? 'Change' : 'Choose'} the cover picture">${pic}<span class="m-hero-edit">${L.icon('image')}</span></button>` : `<span class="m-hero-pic">${pic}</span>`}<div class="m-hero-text"><strong class="m-hero-name">${L.esc(list ? list.name : d.title)}</strong><span class="m-hero-meta">${L.esc([d.type === 'album' ? d.artist : '', plural(items.length, 'song'), long].filter(Boolean).join(' · '))}</span></div></div>`;
}
const autoArt = (k, cls, extra = '') => madeCover(AUTO[k], [], `${cls} m-autocover`, extra, L.icon(k === 'top' ? 'star' : 'repeat'));
// ---------- the pinned bar (24 Dec 2026): once an album's or a playlist's top has scrolled away ----------
// A slim bar floats under the top of the window: the small cover, the name (a tap goes back up), Shuffle and Play. One
// piece kept on the page itself (not inside the list: in Classic on a computer nothing can stick there), filled when an
// album or a playlist is drawn and shown only while its big cover is out of sight. In Horizon the big cover also folds
// away as it leaves, where the browser can tie that to the scrolling (the styles do it, nothing here).
let pinEl = null; let pinSig = ''; let pinIO = null; let pinNeed = false;
function pinPlace() {
  const tb = document.querySelector('.topbar'); const r = tb && tb.offsetParent !== null ? tb.getBoundingClientRect() : null;
  const b = L.$('music-body').getBoundingClientRect();
  pinEl.style.top = `${r && r.top <= 1 && r.bottom > 0 ? Math.round(r.bottom) : 0}px`;   // under the window's own bar while that is in sight
  pinEl.style.left = `${Math.round(b.left)}px`; pinEl.style.width = `${Math.round(b.width)}px`;
}
function pinShow(on) {
  if (!pinEl || pinEl.classList.contains('on') === on) return;
  if (on) pinPlace();
  pinEl.classList.toggle('on', on); pinEl.inert = !on;
}
function pinMake() {
  pinEl = document.createElement('div'); pinEl.className = 'm-pin'; pinEl.id = 'm-pin'; pinEl.inert = true; pinEl.hidden = true;
  document.body.appendChild(pinEl);
  pinEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tplay],[data-act]'); if (!b) return;
    if (b.dataset.tplay) tilePlay(b);
    else if (b.dataset.act === 'top') window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
    else if (b.dataset.act === 'shuffle-all') { mark(S.detail); playList(S.shown, null, true); }
  });
  new MutationObserver(() => { if (!visible()) pinShow(false); }).observe(L.$('view-music'), { attributes: true, attributeFilter: ['class'] });
  let rz = 0; window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (pinEl.classList.contains('on')) pinPlace(); }); });
}
function pinFill(d, list, items) {
  if (!pinEl || S.pick || !items.length) return;
  const name = list ? list.name : d.title; const id = fromOf(d).split(':');
  const pic = list ? listArt(list, 'thumb') : d.type === 'album' ? art(items.find((t) => t.art) || items[0]) : autoArt(d.key, 'thumb');
  const html = `<div class="m-pin-in"><button class="m-pin-main" data-act="top" aria-label="Back to the top of ${L.esc(name)}">${pic}<span class="m-pin-name">${L.esc(name)}</span></button><button class="m-pin-btn" data-act="shuffle-all" aria-label="Shuffle" title="Shuffle">${L.icon('shuffle')}</button><button class="m-tplay m-pin-play" data-tplay="${id[0]}" data-key="${L.esc(id.slice(1).join(':'))}" aria-label="Play ${L.esc(name)}" title="Play">${L.icon('playf', 'fill')}</button></div>`;
  if (html !== pinSig) { pinSig = html; pinEl.innerHTML = html; }
  pinEl.hidden = false; pinNeed = true;
}
function pinWatch() {
  pinIO?.disconnect(); pinIO = null;
  if (!pinEl) return;
  if (!pinNeed) { pinEl.hidden = true; pinShow(false); return; }                // this draw was not an album's or a playlist's page
  const hero = L.$('music-body').querySelector(':scope > .m-hero');
  if (!hero || !('IntersectionObserver' in window)) return pinShow(false);
  // nothing is measured here: a repaint further down the list leaves the bar as it is, and the watcher's first word
  // (a frame later, after the page has been put at its top for a newly opened album) settles the rest
  pinIO = new IntersectionObserver(([e]) => pinShow(e.boundingClientRect.height > 0 && !e.isIntersecting && e.boundingClientRect.bottom < 120), { rootMargin: '-60px 0px 0px 0px' });
  pinIO.observe(hero);
}
// The page's shape while the list is on its way (Horizon; Classic says Loading)
const skeleton = () => { const grid = S.seg === 'albums' || S.seg === 'lists'; return `<div class="m-sk ld-late${grid ? ' m-sk-grid' : ''}" aria-hidden="true">${(grid ? '<i></i>' : '<i><b></b><u></u></i>').repeat(grid ? 6 : 9)}</div><p class="ph-empty m-sk-word ld-late">Loading…</p>`; };
function art(t, cls = 'thumb', extra = '') {
  const url = coverUrl(t);
  return `<span class="${cls}">${url ? `<img class="m-art" src="${L.esc(url)}" alt="" loading="lazy" decoding="async">` : ''}${L.icon('music')}${extra}</span>`;
}
// ---------- play from the tile (24 Dec 2026): a small button on an album's or a playlist's picture ----------
// It starts the album or playlist without its page being opened; on the one that is playing it pauses and carries on.
// A tile is a button itself, so this is a span that acts as one. S.from says what the songs lined up came from.
const fromOf = (d) => (!d ? '' : d.type === 'album' ? `album:${d.key}` : d.type === 'list' ? `list:${d.id}` : d.type === 'auto' ? `auto:${d.key}` : '');
const tplay = (kind, key, name) => `<span class="m-tplay" role="button" data-tplay="${kind}" data-key="${L.esc(key)}" aria-label="Play ${L.esc(name)}" title="Play">${L.icon('playf', 'fill')}</span>`;
let fromNext = '';
const mark = (d) => { noteJump(d); fromNext = fromOf(d); };            // the songs about to be lined up come from this album or playlist
function tilePlay(el) {
  const kind = el.dataset.tplay; const key = el.dataset.key; const id = `${kind}:${key}`;
  if (S.from === id && current()) return toggle();
  const tile = el.closest('[data-album]');
  const d = kind === 'album' ? { type: 'album', key, title: tile ? tile.dataset.title : '', artist: tile ? tile.dataset.artist : '' } : kind === 'list' ? { type: 'list', id: key } : { type: 'auto', key };
  const ids = kind === 'album' ? albumIds(key) : kind === 'list' ? ((S.lists.find((x) => x.id === key) || {}).tracks || []).filter((x) => S.byId.has(x)) : autoList(key).map((t) => t.id);
  if (!ids.length) return L.showToast('Nothing in it yet');
  mark(d); L.haptic?.('pick');
  playList(ids, S.pcOn === false ? ids.find((x) => S.saved.has(x)) : ids[0]);
}
// the tile (or the pinned bar) of what is playing shows a pause mark
function markTiles() {
  const playing = !!current() && (!audio.paused || (wantPlay && audio.readyState < 3));
  for (const el of document.querySelectorAll('#music-body .m-tplay, #m-pin .m-tplay')) {
    const on = playing && S.from === `${el.dataset.tplay}:${el.dataset.key}`;
    if (el.classList.contains('on') === on) continue;
    el.classList.toggle('on', on); if (!window.lairPlay?.(el, on)) el.innerHTML = on ? L.icon('pause') : L.icon('playf', 'fill'); el.title = on ? 'Pause' : 'Play';
  }
}
// on Songs and Saved, show what the list is sorted by when the row does not already say it
function sortNote(t) {
  if (S.detail) return '';
  const k = songSort();
  if (k === 'added') return addedAt(t) ? `added ${dayOf(addedAt(t))}` : '';
  if (k === 'album') return t.album || '';
  if (k === 'year') return t.year ? String(t.year) : '';
  if (k === 'top' || k === 'heard') { const p = playsOf(t.id); return p.n ? (k === 'top' ? plural(p.n, 'play') : ago(p.last)) : 'not played yet'; }
  return '';
}
function row(t, i) {
  const playing = current() && current().id === t.id;
  const off = S.pcOn === false && !S.saved.has(t.id);
  const auto = S.detail && S.detail.type === 'auto' ? playsOf(t.id) : null; // these two lists show the count
  const meta = [artistOf(t), auto ? '' : t.dur ? fmtDur(t.dur) : '', auto ? plural(auto.n, 'play') : '', auto && S.detail.key === 'recent' ? ago(auto.last) : '', sortNote(t)].filter(Boolean).join(' · ');
  if (S.pick) {
    const on = S.pick.has(t.id);
    return `<div class="item m-pickrow${on ? ' picked' : ''}">
    <button class="item-main" data-play="${i}" role="checkbox" aria-checked="${on}"><span class="m-check">${L.icon('check')}</span>${art(t)}<span class="item-text"><span class="item-name">${L.esc(t.title)}</span><span class="item-meta">${L.esc(meta)}</span></span></button>
  </div>`;
  }
  return `<div class="item${playing ? ' playing' : ''}${off ? ' off' : ''}">
    <button class="item-main" data-play="${i}">${art(t)}<span class="item-text"><span class="item-name">${L.esc(t.title)}</span><span class="item-meta">${S.saved.has(t.id) ? `<span class="m-saved" title="Saved on this phone">${L.icon('check')}</span>` : ''}${L.esc(meta)}</span></span></button>
    <button class="item-more" data-more="${L.esc(t.id)}" aria-label="More for ${L.esc(t.title)}">${L.icon('more')}</button>
  </div>`;
}
const FIRST = 40; let quick = false; let later = null; let laterRun = 0;
function rows(items) {
  S.shown = items.map((t) => t.id);
  if (!items.length) return '';
  const part = items.slice(0, S.limit);
  // A list that has just been opened draws its first rows now and the rest a moment later (300 rows in one go held a
  // phone up for half a second); a repaint of a list already on screen draws all of it, so the page keeps its place.
  later = quick && part.length > FIRST ? part.slice(FIRST).map((t, i) => row(t, i + FIRST)) : null;
  return `<div class="drive list m-list${canSort() ? ' m-sortable' : ''}">${(later ? part.slice(0, FIRST) : part).map(row).join('')}</div>${items.length > part.length ? `<button class="btn btn-block m-more" data-act="more">Show ${Math.min(PAGE, items.length - part.length)} more</button>` : ''}`;
}
function actions(items, extra = '') {
  if (!items.length) return extra ? `<div class="m-actions">${extra}</div>` : '';
  const unsaved = items.filter((t) => !S.saved.has(t.id)).length;
  const listId = S.detail && S.detail.type === 'list' ? S.detail.id : '';
  const keepOn = listId && keptLists().has(listId);
  const save = !canSave ? '' : listId
    ? `<button class="btn${keepOn ? ' on' : ''}" data-act="keep" aria-pressed="${keepOn}"${S.pcOn === false && !keepOn ? ' disabled' : ''}>${L.icon(keepOn ? 'check' : 'save')}${keepOn ? (unsaved ? `Keeping on this phone (${unsaved} to go)` : 'Kept on this phone') : 'Keep on this phone'}</button>`
    : unsaved
    ? `<button class="btn" data-act="save-all"${S.pcOn === false ? ' disabled' : ''}>${L.icon('save')}Save on this phone</button>`
    : `<button class="btn" data-act="unsave-all">${L.icon('check')}Saved</button>`;
  return `<div class="m-actions"><button class="btn btn-primary" data-act="play-all">${L.icon('playf', 'fill')}Play</button><button class="btn" data-act="shuffle-all">${L.icon('shuffle')}Shuffle</button>${S.seg === 'saved' && !S.detail ? '' : save}${addSongsBtn()}<button class="btn" data-act="select">${L.icon('check')}Select</button>${extra}</div>`;
}
// "Add songs" in a playlist: the owner, with the PC on
const canEditLists = () => !L.lookOnly && S.pcOn !== false;
const addSongsBtn = () => (S.detail && S.detail.type === 'list' && canEditLists() ? `<button class="btn" data-act="add-songs">${L.icon('plus')}Add songs</button>` : '');
const empty = (iconName, tone, title, text, button = '') => `<div class="ph-empty"><span class="tile-icon ${tone}">${L.icon(iconName)}</span><strong>${title}</strong>${text}${button ? `<br>${button}` : ''}</div>`;

// ---------- the front page (24 Dec 2026): what was played last on top, then rows that scroll sideways ----------
// Jump back in is the albums and playlists last played from their own page on this device, then the albums whose songs
// were heard most recently (the owner's plays are the same on every device).
const jumpKey = () => `lair.music.lastOpened:${(L && L.who) || 'owner'}`;
function noteJump(d) {
  if (!d || (d.type !== 'album' && d.type !== 'list')) return;
  const me = { t: d.type, k: d.type === 'album' ? d.key : d.id };
  const old = readStore(jumpKey(), []);
  writeStore(jumpKey(), [{ ...me, at: Date.now() }, ...(Array.isArray(old) ? old : []).filter((x) => x && !(x.t === me.t && x.k === me.k))].slice(0, 12));
}
function albumsAll() {
  const groups = new Map();
  for (const t of S.tracks) { const k = albumKey(t); if (!groups.has(k)) groups.set(k, { key: k, title: t.album || 'Other songs', artist: t.aa || t.artist || 'Various', cover: t, n: 0, added: 0, year: 0 }); const g = groups.get(k); g.n++; g.added = Math.max(g.added, addedAt(t)); g.year = Math.max(g.year, t.year || 0); if (!g.cover.art && t.art) g.cover = t; }
  return [...groups.values()];
}
function jumpItems(albums) {
  const byKey = new Map(albums.map((a) => [a.key, a])); const out = []; const seen = new Set();
  const push = (kind, k, x) => { const id = `${kind}:${k}`; if (!seen.has(id)) { seen.add(id); out.push({ kind, x }); } };
  const noted = readStore(jumpKey(), []);
  for (const j of Array.isArray(noted) ? noted : []) {
    if (j && j.t === 'album' && byKey.has(j.k)) push('album', j.k, byKey.get(j.k));
    else if (j && j.t === 'list') { const l = S.lists.find((x) => x.id === j.k); if (l) push('list', l.id, l); }
  }
  const last = new Map();
  for (const t of S.tracks) { const p = playsOf(t.id); if (p.n) { const k = albumKey(t); if ((last.get(k) || 0) < p.last) last.set(k, p.last); } }
  for (const [k] of [...last].sort((a, b) => b[1] - a[1])) { if (out.length >= 11) break; push('album', k, byKey.get(k)); }
  return out.slice(0, 11);
}
const albumTile = (a, note) => `<button class="album" data-album="${L.esc(a.key)}" data-title="${L.esc(a.title)}" data-artist="${L.esc(a.artist)}">${art(a.cover, 'album-cover', tplay('album', a.key, a.title))}<span class="album-name">${L.esc(a.title)}</span><span class="album-count">${L.esc(note || a.artist)}</span></button>`;
const listTile = (l) => `<button class="album m-pl" data-list="${L.esc(l.id)}">${listArt(l, 'album-cover', tplay('list', l.id, l.name))}<span class="album-name">${L.esc(l.name)}</span><span class="album-count"><span>${plural(l.tracks.filter((id) => S.byId.has(id)).length, 'song')}</span></span></button>`;
// Horizon: the first songs of the top item stand beside its picture (css/looks.css)
const wide = document.documentElement.hasAttribute('data-glass') && document.documentElement.hasAttribute('data-velvet');
const heroSongs = () => (wide ? `<ol class="m-hero-songs">${frontIds.slice(0, 6).map((id, i) => { const t = S.byId.get(id); return t ? `<li><button data-act="front-song" data-i="${i}" data-id="${L.esc(id)}"${current()?.id === id ? ' class="playing"' : ''}><i>${i + 1}</i><b>${L.esc(t.title)}</b><span>${t.dur ? fmtDur(t.dur) : ''}</span></button></li>` : ''; }).join('')}</ol>` : '');
const frontLong = () => { const m = Math.round(frontIds.reduce((n, id) => n + (S.byId.get(id)?.dur || 0), 0) / 60); return !wide || !m ? '' : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const strip = (key, name, go, tiles) => (tiles.length ? `<section class="m-row" data-row="${key}"><div class="m-row-h">${go ? `<button class="m-row-name" data-act="go" data-go="${go}">${name}${L.icon('chev')}</button>` : `<span class="m-row-name">${name}</span>`}<span class="m-row-arrows"><button data-act="row" data-dir="-1" aria-label="Scroll ${name} back">${L.icon('back')}</button><button data-act="row" data-dir="1" aria-label="Scroll ${name} on">${L.icon('chev')}</button></span></div><div class="m-strip">${tiles.join('')}</div></section>` : '');
let frontIds = []; let frontOf = null; const stripAt = new Map(); // the top item's songs; where each row was scrolled to
function front() {
  if (RM.on && S.tracks.length) S.flow = true;
  const albums = albumsAll(); const jump = jumpItems(albums); const top = jump[0];
  const most = autoList('top').slice(0, 14);
  S.shown = most.map((t) => t.id);
  let head = '';
  if (top) {
    const isList = top.kind === 'list'; const x = top.x;
    frontIds = isList ? x.tracks.filter((id) => S.byId.has(id)) : albumIds(x.key);
    frontOf = isList ? { type: 'list', id: x.id } : { type: 'album', key: x.key, title: x.title, artist: x.artist };
    const open = isList ? `data-list="${L.esc(x.id)}"` : `data-album="${L.esc(x.key)}" data-title="${L.esc(x.title)}" data-artist="${L.esc(x.artist)}"`;
    const name = isList ? x.name : x.title;
    head = `<div class="m-hero m-fronthero"${tintOf(isList ? listPics(x)[0] : coverUrl(x.cover))}><button class="m-hero-pic" ${open} aria-label="Open ${L.esc(name)}">${isList ? listArt(x, 'album-cover') : art(x.cover, 'album-cover')}</button><div class="m-hero-text"><span class="m-hero-kicker">Last played</span><strong class="m-hero-name">${L.esc(name)}</strong><span class="m-hero-meta">${L.esc([isList ? 'Playlist' : x.artist, plural(frontIds.length, 'song'), frontLong()].filter(Boolean).join(' · '))}</span><div class="m-actions"><button class="btn btn-primary" data-act="front-play">${L.icon('playf', 'fill')}Play</button><button class="btn" data-act="front-shuffle">${L.icon('shuffle')}Shuffle</button></div></div>${heroSongs()}</div>`;
  } else { frontIds = []; frontOf = null; head = `<div class="m-actions"><button class="btn btn-primary" data-act="shuffle-library">${L.icon('shuffle')}Shuffle all songs</button></div>`; }
  const fresh = [...albums].sort((a, b) => b.added - a.added || byText(a.title, b.title)).slice(0, 14);
  const lists = [...S.lists].sort((a, b) => (b.updated || 0) - (a.updated || 0) || byText(a.name, b.name)).slice(0, 14);
  const playing = current() ? current().id : '';
  if (S.flow) head = flowTop();
  return `<div class="m-front">${head}${strip('jump', 'Jump back in', '', jump.slice(S.flow ? 0 : 1).map((j) => (j.kind === 'list' ? listTile(j.x) : albumTile(j.x))))}${strip('new', 'Recently added', 'albums', fresh.map((a) => albumTile(a)))}${strip('lists', 'Playlists', 'lists', lists.map(listTile))}${strip('top', 'Most played', 'top', most.map((t, i) => `<button class="album m-song${t.id === playing ? ' playing' : ''}${S.pcOn === false && !S.saved.has(t.id) ? ' off' : ''}" data-play="${i}">${art(t, 'album-cover')}<span class="album-name">${L.esc(t.title)}</span><span class="album-count">${L.esc(artistOf(t))}</span></button>`))}</div>`;
}
// a row keeps its sideways place through a repaint, and through a visit to an album and back
function stripsKeep() { for (const el of L.$('music-body').querySelectorAll('.m-row')) stripAt.set(el.dataset.row, el.querySelector('.m-strip').scrollLeft); }
function stripsBack() { for (const el of L.$('music-body').querySelectorAll('.m-row')) { const st = el.querySelector('.m-strip'); el.classList.toggle('m-fits', st.scrollWidth <= st.clientWidth + 2); const x = stripAt.get(el.dataset.row); if (x) st.scrollLeft = x; } }
// the chosen section's button is brought into sight when the row of them is wider than the screen
function segSeen() { const box = L.$('music-seg'); const on = box.querySelector('.seg.active'); if (!on || box.hidden || box.scrollWidth <= box.clientWidth + 1) return; const b = box.getBoundingClientRect(); const r = on.getBoundingClientRect(); if (r.left < b.left + 10) box.scrollLeft -= b.left + 14 - r.left; else if (r.right > b.right - 10) box.scrollLeft += r.right - b.right + 14; }

// ---------- a playlist's songs dragged into order (24 Dec 2026): press and hold a song, or drag it with a mouse ----------
// The other rows step aside while one is carried; the page scrolls when it is held near the top or the bottom. Letting
// go shows the new order at once and tells the PC, which is asked for its newest copy of the list first.
const canSort = () => { const d = S.detail; return !!d && d.type === 'list' && canEditLists() && !S.pick; };
let sorting = null;
// opt (Up next uses it): rows = which children can be carried, box = the list's own scrolling box instead of the page,
// done(from, to) = what to do with the new place instead of telling the PC about a playlist.
const sortTop = (s) => (s.box ? s.box.scrollTop : window.scrollY);
function sortStart(el, y, opt = {}) {
  const list = el.parentElement; const rows = [...list.children].filter((r) => r.matches(opt.rows || '.item'));
  const from = rows.indexOf(el); if (from < 0) return;
  const h = rows.length > 1 ? Math.abs(rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top) : el.getBoundingClientRect().height;
  sorting = { el, list, rows, from, to: from, h: h || 57, y0: y, y, raf: 0, box: opt.box || null, done: opt.done || null };
  sorting.sy = sortTop(sorting);
  list.classList.add('m-sorting'); el.classList.add('m-drag'); L.haptic?.('hold');
  const edge = () => { // carried near an edge: the page (or the box) moves under it
    const s = sorting; if (!s) return;
    const b = s.box ? s.box.getBoundingClientRect() : null; const hi = b ? b.top + 46 : 96; const lo = b ? b.bottom - 46 : innerHeight - 150;
    const push = s.y < hi ? -Math.ceil((hi - s.y) / 7) : s.y > lo ? Math.ceil((s.y - lo) / 7) : 0;
    if (push) { (s.box || window).scrollBy(0, push); sortMove(s.y); }
    s.raf = requestAnimationFrame(edge);
  };
  sorting.raf = requestAnimationFrame(edge);
}
function sortMove(y) {
  const s = sorting; if (!s) return; s.y = y;
  const dy = Math.max(-s.from * s.h - 12, Math.min((s.rows.length - 1 - s.from) * s.h + 12, y - s.y0 + (sortTop(s) - s.sy)));
  s.el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
  const to = Math.max(0, Math.min(s.rows.length - 1, s.from + Math.round(dy / s.h)));
  if (to === s.to) return;
  s.to = to; L.haptic?.('pick');
  for (let i = 0; i < s.rows.length; i++) { const r = s.rows[i]; if (r !== s.el) r.style.transform = i > s.from && i <= to ? `translate3d(0, ${-s.h}px, 0)` : i < s.from && i >= to ? `translate3d(0, ${s.h}px, 0)` : ''; }
}
function sortEnd(drop) {
  const s = sorting; if (!s) return; sorting = null; cancelAnimationFrame(s.raf);
  const tidy = () => { s.list.classList.remove('m-sorting'); s.el.classList.remove('m-drag', 'm-drop'); for (const r of s.rows) r.style.transform = ''; };
  const d = S.detail; const list = !s.done && d && d.type === 'list' ? S.lists.find((x) => x.id === d.id) : null;
  const id = S.shown[s.from];
  if (!drop || s.to === s.from || (!s.done && (!list || !id))) { s.el.classList.add('m-drop'); s.el.style.transform = ''; setTimeout(() => { tidy(); if (s.done) s.done(-1, -1); }, 200); return; }
  const rest = S.shown.filter((x) => x !== id); const before = rest[s.to] || null;
  s.el.classList.add('m-drop'); s.el.style.transform = `translate3d(0, ${(s.to - s.from) * s.h}px, 0)`; // settles into its new place
  setTimeout(() => { tidy(); if (s.done) s.done(s.from, s.to); else moveInList(list, id, before); }, 170);
}
async function moveInList(list, id, before) {
  const put = (tracks) => { const a = tracks.filter((x) => x !== id); const i = before ? a.indexOf(before) : -1; if (i < 0) a.push(id); else a.splice(i, 0, id); return a; };
  const was = [...list.tracks];
  list.tracks = put(was); render();
  try { const now = (await freshList(list.id)) || list; await listCall('PUT', `/api/music/lists/${list.id}`, { tracks: put(now === list ? was : [...now.tracks]) }); render(); }
  catch (e) { const l = S.lists.find((x) => x.id === list.id); if (l) l.tracks = was; render(); pcNeeded(e); }
}

// Explore and the Wanted list (19 Dec 2026): js/music-explore.js, loaded when first opened. Needs the PC on.
const MX_JS = './music-explore.js?v=3'; let mxMod = null;
const mxNorm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\s*[\[(][^\])]*[\])]/g, '').replace(/\s+-\s+(single|ep)$/i, '').replace(/[^a-z0-9]+/g, '');
const mxWho = (a, b) => { a = mxNorm(a); b = mxNorm(b); return !a || !b || a.includes(b) || b.includes(a); };
function mxHave(x) { // is it in the owner's music already? by name and artist
  const t = mxNorm(x.title); if (!t) return false;
  return x.kind === 'album' ? S.tracks.some((s) => mxNorm(s.album) === t && mxWho(s.aa || s.artist, x.artist)) : S.tracks.some((s) => mxNorm(s.title) === t && mxWho(s.artist, x.artist));
}
async function showExplore(body, sub) {
  sub.textContent = '';
  let el = body.querySelector('.ex-music');
  if (!el) { body.innerHTML = '<div class="ex ex-music"><p class="ph-empty ld-late">Loading…</p></div>'; el = body.firstChild; }
  try { mxMod ||= await import(MX_JS); } catch { el.innerHTML = '<p class="ph-empty">Explore could not load. Check the connection.</p>'; return; }
  if (S.seg !== 'explore' || !el.isConnected) return;
  mxMod.render(el, { api: L.api, post: L.postJSON, esc: L.esc, toast: L.showToast, sheet: L.openSheet, closeSheet: L.closeSheet, owner: !L.lookOnly, have: mxHave,
    find: (x) => { S.seg = 'songs'; S.query = String(x.kind === 'album' ? x.title : x.title).toLowerCase(); L.$('music-search').value = x.title; render(); } });
}
// Missing covers (19 Dec 2026): an album of the owner's with no picture gets one from the same free lists by itself, a few per
// visit, each album tried again after 30 days; only when album and artist match. Owner only, PC on.
let coversRan = false;
async function autoCovers() {
  if (coversRan || L.lookOnly || !S.pcOn) return; coversRan = true;
  let tried = {}; try { tried = JSON.parse(localStorage.getItem('lair.music.cv') || '{}'); } catch { /* starts again */ }
  const now = Date.now(); const seen = new Set(); const todo = [];
  for (const t of S.tracks) { const k = albumKey(t); if (t.art || !t.album || seen.has(k)) { seen.add(k); continue; } seen.add(k); if (S.tracks.some((o) => o.art && albumKey(o) === k)) continue; if (now - (tried[k] || 0) > 30 * 86400e3) todo.push(t); }
  if (!todo.length) return;
  try { mxMod ||= await import(MX_JS); } catch { return; }
  let got = 0;
  for (const t of todo.slice(0, 4)) {
    tried[albumKey(t)] = now;
    try {
      const url = await mxMod.findCover(L.api, t.aa || t.artist, t.album, mxNorm); if (!url) continue;
      const c = await L.api('/api/music/tracks/' + t.id + '/cover?album=1&from=' + encodeURIComponent(url), { method: 'POST' });
      for (const n of c.tracks || []) { const i = S.tracks.findIndex((o) => o.id === n.id); if (i >= 0) S.tracks[i] = { ...S.tracks[i], ...n }; }
      got++;
    } catch { break; } // an older PC, or it went to sleep: next visit
  }
  try { localStorage.setItem('lair.music.cv', JSON.stringify(tried)); } catch { /* full */ }
  if (got) { render(); paintNow(); }
}
// How the page arrives (Horizon): rows and tiles come in one after another when a section, an album or a playlist is
// first shown, never on a repaint of the same thing, and a repaint in the middle carries on from the same moment.
// Covers fade in as they load; one the browser already holds is there at once.
let freshKey = ''; let freshAt = 0;
function isFresh() { // has what the page shows changed (a section, an album, a playlist, the list arriving)?
  const d = S.detail; const key = `${S.loaded}|${d ? `${d.type}:${d.id || d.key}` : S.seg}`;
  if (key === freshKey) return false;
  freshKey = key; freshAt = performance.now(); return true;
}
function fillLater() { // the rest of a long list, once the first rows are on screen
  const list = L.$('music-body').querySelector('.m-list'); const rest = later; later = null;
  if (!rest || !list) return;
  const run = ++laterRun;
  const step = () => { // a helping at a time, a frame apart, so a tap in between is still answered
    if (run !== laterRun || !list.isConnected) return;
    list.insertAdjacentHTML('beforeend', rest.splice(0, 65).join(''));
    if (rest.length) requestAnimationFrame(() => setTimeout(step, 0)); else markPlaying();
  };
  requestAnimationFrame(() => setTimeout(step, 30));
}
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
function arrive() {
  const body = L.$('music-body');
  if (!document.documentElement.hasAttribute('data-glass')) return;
  const gone = performance.now() - freshAt;
  if (S.loaded && gone < 700 && !calm()) {
    body.style.setProperty('--m-t0', `${-Math.round(gone)}ms`);
    let i = 0;
    for (const el of body.querySelectorAll('.m-front > *, :not(.m-front) > .m-hero, :not(.m-hero-text) > .m-actions, .m-list > .item, .albums > *')) { if (i >= 16) break; el.classList.add('m-in'); el.style.setProperty('--i', i++); }
  }
  for (const img of body.querySelectorAll('img.m-art')) if (img.complete && img.naturalWidth) img.classList.add('ld');
}
function render() {
  if (!L || !visible()) return;
  quick = isFresh() && !S.pick && window.scrollY < 300; later = null; laterRun++;
  if (S.loaded && !savedKnown) drewBlind = true; // drawn before it was known which songs are on this phone
  if (sorting && !sorting.done) sortEnd(false);
  pinNeed = false; stripsKeep(); draw(); stripsBack(); segSeen(); arrive(); paintWait(); fillLater(); pinWatch(); markTiles(); hueFill();
  L.$('music-back').classList.toggle('to-home', !S.detail && !S.pick);
  if (RM.on) { RM.sub('music', !!S.detail); document.body.classList.toggle('mf-on', S.loaded && !!L.$('mf-slot')); pageColours(); if (L.$('mf-slot')) showFlow(); }
}
function draw() {
  const $ = L.$; const d = S.detail;
  const list = d && d.type === 'list' ? S.lists.find((x) => x.id === d.id) : null;
  if (d && d.type === 'list' && !list) { S.detail = null; return draw(); }
  $('music-title').textContent = d ? (d.type === 'album' ? 'Album' : 'Playlist') : 'Audibles'; // the name itself is beside the picture
  $('music-seg').hidden = !!d;
  $('music-menu').hidden = !list || !!L.lookOnly;
  $('music-add').hidden = !!d || !!L.lookOnly;
  $('music-add').disabled = S.pcOn === false;
  $('music-search-box').hidden = !!d || (S.seg !== 'songs' && S.seg !== 'saved') || !S.tracks.length;
  document.querySelectorAll('#music-seg .seg').forEach((b) => { const on = b.dataset.seg === S.seg; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  const body = $('music-body'); const sub = $('music-sub');

  $('music-add').hidden = $('music-add').hidden || S.seg === 'explore';
  $('music-link').hidden = !!d || S.seg === 'explore' || !L.getSong;
  $('music-link').disabled = S.pcOn === false;
  if (!d && S.seg === 'explore') return showExplore(body, sub);
  if (!S.loaded) { sub.textContent = ''; if (!body.querySelector('.m-sk')) body.innerHTML = skeleton(); return; }
  const asleep = S.pcOn === false;
  const note = asleep ? `<div class="card notice m-note"><span class="tile-icon violet">${L.icon('moon')}</span><div class="notice-text"><strong>Your PC is asleep</strong><span>${S.saved.size ? 'Songs saved on this phone still play.' : 'Songs come back when it is on.'}</span></div><button class="btn" data-act="retry">Try again</button></div>` : '';
  const reading = S.scanning ? ` · reading new songs (${S.scanning.done} of ${S.scanning.total})` : '';

  if (!S.tracks.length) {
    sub.textContent = '';
    body.innerHTML = asleep
      ? empty('moon', 'violet', 'Your PC is asleep', S.problem ? L.esc(S.problem) : 'Your music lives on it, so it comes back when it is on.', '<button class="btn" data-act="retry">Try again</button>')
      : S.scanning ? `<p class="ph-empty">Reading your songs (${S.scanning.done} of ${S.scanning.total})…</p>`
        : L.lookOnly ? empty('music', 'rose', 'No music yet', '') : empty('music', 'rose', 'No music yet', 'Add songs you own from this device, or copy them into the Music folder on your PC.', '<button class="btn btn-primary" data-act="add">Add songs</button>');
    return;
  }

  if (d) {
    const items = listFor();
    sub.textContent = '';
    if (d.type === 'auto' && !items.length) { body.innerHTML = note + empty('music', 'rose', 'Nothing here yet', 'Songs show up here once you have played them.'); return; }
    pinFill(d, list, items);
    body.innerHTML = note + hero(d, list, items) + (items.length ? actions(items) + rows(items) : empty('list', 'blue', 'Nothing here yet', d.type === 'list' && canEditLists() ? 'Pick songs from your library to put in it.' : 'Open Songs, tap ⋯ next to a song and choose Add to playlist.', d.type === 'list' && canEditLists() ? `<button class="btn btn-primary" data-act="add-songs">${L.icon('plus')}Add songs</button>` : ''));
    return;
  }
  if (S.seg === 'front') {
    sub.textContent = `${plural(S.tracks.length, 'song')}${reading}`;
    body.innerHTML = note + front();
    return;
  }
  if (S.seg === 'songs' || S.seg === 'saved') {
    const items = listFor();
    if (S.seg === 'saved') {
      const all = S.tracks.filter((t) => S.saved.has(t.id));
      sub.textContent = all.length ? `${plural(all.length, 'song')} · ${L.fmtBytes(all.reduce((n, t) => n + (t.size || 0), 0))} on this phone` : '';
      body.innerHTML = note + (all.length
        ? actions(items, sortBtn() + '<button class="btn danger-text" data-act="unsave-everything">Remove all</button>') + (rows(items) || '<p class="ph-empty">No saved song matches.</p>')
        : empty('phone', 'teal', 'Nothing saved yet', canSave ? 'Open a playlist or an album and choose Save on this phone. Saved songs play with the PC off, and with no signal.' : 'This browser cannot keep songs for offline.'));
    } else {
      sub.textContent = `${plural(S.tracks.length, 'song')}${reading}`;
      body.innerHTML = note + (items.length ? `<div class="m-actions"><button class="btn" data-act="select">${L.icon('check')}Select</button>${sortBtn()}</div>` : '') + (rows(items) || '<p class="ph-empty">No song matches.</p>');
    }
    return;
  }
  if (S.seg === 'albums') {
    const how = albumSort(); const byName = (a, b) => byText(a.title, b.title);
    const albums = albumsAll().sort(how === 'added' ? (a, b) => b.added - a.added || byName(a, b) : how === 'artist' ? (a, b) => byText(a.artist, b.artist) || byName(a, b) : how === 'year' ? (a, b) => b.year - a.year || byName(a, b) : byName);
    sub.textContent = plural(albums.length, 'album');
    S.shown = [];
    const shelved = document.documentElement.hasAttribute('data-glass') && albums.length > 1; // Horizon: the record shelf above the grid
    body.innerHTML = note + (shelved ? '<div id="ms-slot"></div>' : '') + `<div class="m-actions">${sortBtn(true)}</div><div class="albums">${albums.map((a) => `<button class="album" data-album="${L.esc(a.key)}" data-title="${L.esc(a.title)}" data-artist="${L.esc(a.artist)}">${art(a.cover, 'album-cover', tplay('album', a.key, a.title))}<span class="album-name">${L.esc(a.title)}</span><span class="album-count">${L.esc(a.artist)} · ${how === 'year' && a.year ? a.year : a.n}</span></button>`).join('')}</div>`;
    if (shelved) showShelf(albums);
    return;
  }
  // playlists
  shelf?.close();
  sub.textContent = S.lists.length ? plural(S.lists.length, 'playlist') : '';
  S.shown = [];
  const lists = [...S.lists].sort((a, b) => byText(a.name, b.name)); const keep = keptLists();
  const played = pending.length > 0 || S.tracks.some((t) => S.plays[t.id]);
  body.innerHTML = note + (L.lookOnly ? '' : `<div class="m-actions"><button class="btn btn-primary" data-act="new-list"${asleep ? ' disabled' : ''}>${L.icon('plus')}New playlist</button><button class="btn" data-act="import"${asleep ? ' disabled' : ''}>${L.icon('upload')}Import</button></div>`)
    + (played || lists.length ? `<div class="albums m-lists">${played ? ['recent', 'top'].map((k) => `<button class="album m-pl" data-auto="${k}">${autoArt(k, 'album-cover', tplay('auto', k, AUTO[k]))}<span class="album-name">${AUTO[k]}</span><span class="album-count">${k === 'top' ? 'The songs you play the most' : 'What you listened to last'}</span></button>`).join('') : ''}${lists.map((l) => {
      const have = l.tracks.filter((id) => S.byId.has(id)); const saved = have.filter((id) => S.saved.has(id)).length;
      const isKept = keep.has(l.id);
      return `<button class="album m-pl" data-list="${L.esc(l.id)}">${listArt(l, 'album-cover', tplay('list', l.id, l.name))}<span class="album-name">${L.esc(l.name)}</span><span class="album-count">${isKept ? `<span class="m-saved" title="Kept on this phone">${L.icon('check')}</span>` : ''}<span>${plural(have.length, 'song')}${isKept ? ' · kept on this phone' : saved ? ` · ${saved} on this phone` : ''}</span></span></button>`;
    }).join('')}</div>` : empty('list', 'blue', 'No playlists yet', 'Make one, then add songs to it from Songs.'));
}

// ---------- where the music was (Dec 2026: a Resume music button on Home) ----------
// Kept on this device per person (lair.music.last:<who>), so Home can show it before Music is loaded.
const lastKey = () => `lair.music.last:${(L && L.who) || 'owner'}`;
let lastWrite = 0; let lastTell = 0; let resumeAt = null; /* { id, t }: where that song goes on */
function nowState() {
  const t = current();
  return t ? { id: t.id, title: t.title, artist: artistOf(t), cover: coverUrl(t), playing: !audio.paused || (wantPlay && audio.readyState < 3), cur: audio.currentTime || 0, dur: (Number.isFinite(audio.duration) && audio.duration) || t.dur || 0 } : null;
}
function rememberPlace(force = false) {
  const t = current(); if (!t || !L) return;
  const now = Date.now();
  if (force || now - lastTell > 1000) { lastTell = now; window.dispatchEvent(new CustomEvent('lair-music', { detail: nowState() })); }
  if (!force && now - lastWrite < 5000) return;
  lastWrite = now;
  const all = S.repeat && S.queue.length <= 600; const from = all ? 0 : Math.max(0, S.pos - 200); // what goes round is kept whole
  writeStore(lastKey(), { queue: S.queue.slice(from, all ? undefined : S.pos + 300), pos: S.pos - from, id: t.id, t: Math.floor(audio.currentTime || 0), dur: Math.round((Number.isFinite(audio.duration) && audio.duration) || t.dur || 0), title: t.title, artist: artistOf(t), cover: coverUrl(t), shuffle: S.shuffle, repeat: S.repeat, own: S.ownLoop, from: S.from || '', at: now });
}

// ---------- the player ----------
const audio = new Audio();
audio.preload = 'auto';
let blobUrl = null;
let wantPlay = false;
const asleepWords = () => (navigator.onLine === false ? 'No internet connection. Only songs saved on this phone play right now.' : 'Your PC is asleep. Only songs saved on this phone play right now.');

// The song after this one comes in while this one plays (2 Jan 2027), so Next and the end of a song do not wait for the
// PC: on a phone each new song took a second or so. One song, in memory only; not with Data Saver on, not for very long ones.
const AHEAD_MAX = 40e6; let ahead = null; // { id, blob, stop }
function aheadDrop() { ahead?.stop?.abort(); ahead = null; }
async function aheadLook() {
  if (audio.paused || nap.song || S.pcOn === false || navigator.onLine === false || navigator.connection?.saveData) return;
  const id = S.queue[S.pos + 1] ?? (S.repeat ? S.queue[0] : ''); const t = S.byId.get(id);
  if (!t || t.id === current()?.id || ahead?.id === id || S.saved.has(id)) return;
  const b = audio.buffered; const whole = b.length && b.end(b.length - 1) >= audio.duration - 2; // this one first
  if (!whole && audio.currentTime < 20) return;
  aheadDrop(); const mine = ahead = { id, blob: null, stop: new AbortController() };
  try {
    await freshPass(); if (ahead !== mine) return;
    const path = `/api/music/file?id=${t.id}&v=${t.v}&t=${encodeURIComponent(S.pass)}`;
    const r = await fetch(L.PC + path, { signal: mine.stop.signal }); if (!r.ok) throw new Error(String(r.status));
    if (Number(r.headers.get('content-length')) > AHEAD_MAX) { mine.stop.abort(); return; } // stays noted, so it is not asked for again
    const blob = await r.blob(); if (ahead === mine && blob.size > 1000) mine.blob = blob;
  } catch { /* it is fetched when its turn comes, as always */ }
}
async function playAt(pos) {
  const t = S.byId.get(S.queue[pos]);
  if (!t) return;
  S.pos = pos; wantPlay = true; counted = false;
  paintNow(); markPlaying();
  let src = '';
  if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  if (S.saved.has(t.id)) {
    try { const r = await (await store()).match(KEY.track(t.id)); if (r) { blobUrl = URL.createObjectURL(await r.blob()); src = blobUrl; } } catch {}
  }
  if (!src && ahead?.id === t.id && ahead.blob) { blobUrl = URL.createObjectURL(ahead.blob); src = blobUrl; ahead = null; } else aheadDrop();
  if (!src) {
    await freshPass();
    if (S.pcOn === false) {
      // the PC went to sleep: carry on with the next song that is on this phone, if there is one
      let later = S.queue.findIndex((id, i) => i > pos && S.saved.has(id)); if (later < 0 && S.repeat) later = S.queue.findIndex((id) => S.saved.has(id));
      if (later >= 0) return playAt(later);
      wantPlay = false; audio.pause(); audio.removeAttribute('src'); audio.load(); paintNow();
      return L.showToast(asleepWords(), 'error');
    }
    src = `${L.PC}/api/music/file?id=${t.id}&v=${t.v}&t=${encodeURIComponent(S.pass)}`;
  }
  if (S.queue[S.pos] !== t.id) return; // another song was chosen while this one was being fetched
  audio.src = src;
  setSession(t);
  try { await audio.play(); } catch (e) { if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') { /* the error event explains */ } }
}
function playList(ids, startId, shuffle = false) {
  let have = ids.filter((id) => S.byId.has(id));
  if (S.pcOn === false) { // only what is on this phone can play
    if (startId && !S.saved.has(startId)) return L.showToast(asleepWords(), 'error');
    have = have.filter((id) => S.saved.has(id));
    if (!have.length) return L.showToast(asleepWords(), 'error');
  }
  if (!have.length) return;
  S.source = have; S.shuffle = shuffle; S.from = fromNext; fromNext = '';
  // a playlist goes round by itself (2 Jan 2027); an album or a found song after it does not, unless Repeat was pressed by hand
  if (/^(list|auto):/.test(S.from)) { S.repeat = true; S.ownLoop = true; } else if (S.ownLoop) { S.repeat = false; S.ownLoop = false; }
  if (shuffle) { S.queue = mix(have); if (startId) { S.queue = [startId, ...S.queue.filter((id) => id !== startId)]; } playAt(0); }
  else { S.queue = [...have]; playAt(Math.max(0, have.indexOf(startId))); }
}
function mix(ids) { const a = [...ids]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function next(auto = false) {
  if (S.pos + 1 < S.queue.length) return playAt(S.pos + 1);
  if (S.repeat || !auto) return playAt(0);
  wantPlay = false; paintNow();
}
// from a swipe on the small player: always the song before (the button's first press goes back to the start of this one)
function prevSong() { if (S.pos > 0) playAt(S.pos - 1); else { audio.currentTime = 0; if (audio.paused) audio.play().catch(() => {}); } }
function prev() { if (audio.currentTime > 3 || S.pos === 0) { audio.currentTime = 0; if (audio.paused) audio.play().catch(() => {}); } else playAt(S.pos - 1); }
function toggle() { if (!current()) return; if (!audio.getAttribute('src')) return playAt(S.pos); if (audio.paused) { wantPlay = true; audio.play().catch(() => {}); } else { wantPlay = false; audio.pause(); } }
function setShuffle(on) {
  S.shuffle = on; const cur = S.queue[S.pos];
  if (on) { S.queue = [cur, ...mix(S.source.filter((id) => id !== cur))]; S.pos = 0; }
  else { S.queue = [...S.source]; S.pos = Math.max(0, S.queue.indexOf(cur)); }
  paintNow();
}
function playNext(id) {
  if (!current()) return playList([id], id);
  S.queue = S.queue.filter((x, i) => x !== id || i === S.pos);
  S.pos = S.queue.indexOf(current().id);
  S.queue.splice(S.pos + 1, 0, id);
  if (!S.source.includes(id)) S.source.push(id);
  L.showToast('Plays next');
}
function playLater(ids) { // to the end of what is lined up
  ids = ids.filter((id) => S.byId.has(id));
  if (!ids.length) return;
  if (!current()) return playList(ids, ids[0]);
  const cur = current().id; const add = new Set(ids); add.delete(cur);
  S.queue = S.queue.filter((x, i) => !add.has(x) || i <= S.pos);
  for (const id of add) { if (!S.queue.includes(id, S.pos + 1)) S.queue.push(id); if (!S.source.includes(id)) S.source.push(id); }
  S.pos = S.queue.indexOf(cur);
  paintNow();
  L.showToast(ids.length === 1 ? 'Added to Up next' : `${plural(ids.length, 'song')} added to Up next`);
}

// ---------- Up next: what plays after this song, to reorder or clear ----------
// Since 24 Dec 2026 it is a panel inside Now Playing, pulled up from the bottom (or the Up next button): tap a song to
// jump to it, the cross takes it out, and a song is carried to a new place by its grip, by press and hold, or with a mouse.
let queuePaint = null; let upLate = false;
const upIsOpen = () => L.$('np-up').classList.contains('on');
function upPaint() {
  if (sorting && sorting.done) { upLate = true; return; }               // a song is being carried: after it lands
  const cur = current(); if (!cur) return upClose();
  const box = L.$('np-up-list'); const rest = S.queue.slice(S.pos + 1); const SHOW = 150;
  const left = rest.reduce((n, id) => n + ((S.byId.get(id) || {}).dur || 0), 0);
  const line = (t, i, now) => `<div class="q-row${now ? ' q-now' : ''}">
      <button class="q-main" data-q="jump" data-i="${i}"${now ? ' disabled' : ''}>${art(t)}<span class="item-text"><span class="item-name">${L.esc(t.title)}</span><span class="item-meta">${L.esc(artistOf(t))}</span></span></button>
      ${now ? '' : `<button class="q-btn" data-q="drop" data-i="${i}" aria-label="Take ${L.esc(t.title)} out">${L.icon('x')}</button><span class="q-grip" aria-hidden="true"><i></i></span>`}
    </div>`;
  const at = box.scrollTop;
  L.$('np-up-note').textContent = rest.length ? `${plural(rest.length, 'song')}${left ? ` · ${fmtDur(left)}` : ''}` : '';
  L.$('np-up-clear').hidden = !rest.length;
  box.innerHTML = `<p class="q-head">Playing now</p>${line(cur, S.pos, true)}
      <p class="q-head">${rest.length ? 'Next' : 'Nothing after this song'}</p>
      ${rest.slice(0, SHOW).map((id, k) => (S.byId.get(id) ? line(S.byId.get(id), S.pos + 1 + k, false) : '')).join('')}
      ${rest.length > SHOW ? `<p class="pk-more soft">and ${rest.length - SHOW} more</p>` : ''}
      ${rest.length ? '' : `<p class="pk-more soft">${S.repeat ? 'Repeat is on, so it starts again from the top.' : 'Tap ⋯ on a song and choose Play next or Add to Up next.'}</p>`}`;
  box.scrollTop = at;
}
function upOpen() {
  if (!current()) return;
  const p = L.$('np-up'); upPaint(); L.$('np-up-list').scrollTop = 0;
  p.style.transition = ''; p.style.transform = ''; p.classList.add('on'); p.inert = false; p.setAttribute('aria-hidden', 'false');
  queuePaint = upPaint;
}
function upClose() {
  const p = L.$('np-up'); if (sorting && sorting.done) sortEnd(false);
  p.style.transition = ''; p.style.transform = ''; p.classList.remove('on'); p.inert = true; p.setAttribute('aria-hidden', 'true');
  queuePaint = null;
}
// a carried song lands: its place among the songs after this one
function upMoved(from, to) {
  if (from >= 0 && to >= 0 && from !== to) {
    const a = S.pos + 1 + from; const b = S.pos + 1 + to;
    if (a < S.queue.length && b < S.queue.length) { const [x] = S.queue.splice(a, 1); S.queue.splice(b, 0, x); rememberPlace(true); }
  }
  upLate = false; upPaint(); paintNow();
}
function upBind() {
  const $ = L.$; const panel = $('np-up'); const box = $('np-up-list'); const np = panel.closest('.np');
  const opt = { rows: '.q-row:not(.q-now)', box, done: upMoved };
  $('np-up-close').addEventListener('click', upClose);
  $('np-up-clear').addEventListener('click', () => { S.queue = S.queue.slice(0, S.pos + 1); upPaint(); paintNow(); rememberPlace(true); });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const i = Number(b.dataset.i);
    if (!(i > S.pos && i < S.queue.length)) return;
    if (b.dataset.q === 'jump') { playAt(i); box.scrollTop = 0; return; }
    S.queue.splice(i, 1); L.haptic?.('pick'); upPaint(); paintNow(); rememberPlace(true);
  });
  // carrying a song: at once by the grip, after a press and hold anywhere else on the row, or with a mouse
  { let timer = 0; let hx = 0; let hy = 0;
    const rowAt = (e) => (e.target.closest('.q-btn') ? null : e.target.closest('.q-row:not(.q-now)'));
    box.addEventListener('touchstart', (e) => {
      clearTimeout(timer); timer = 0; const r = e.touches.length === 1 ? rowAt(e) : null; if (!r) return;
      hx = e.touches[0].clientX; hy = e.touches[0].clientY;
      if (e.target.closest('.q-grip')) { if (e.cancelable) e.preventDefault(); sortStart(r, hy, opt); return; }
      timer = setTimeout(() => { timer = 0; sortStart(r, hy, opt); }, 380);
    }, { passive: false });
    box.addEventListener('touchmove', (e) => {
      if (sorting && sorting.done) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); sortMove(e.touches[0].clientY); return; }
      if (timer && (Math.abs(e.touches[0].clientX - hx) > 8 || Math.abs(e.touches[0].clientY - hy) > 8)) { clearTimeout(timer); timer = 0; }
    }, { passive: false });
    box.addEventListener('touchend', (e) => { clearTimeout(timer); timer = 0; if (sorting && sorting.done) { if (e.cancelable) e.preventDefault(); sortEnd(true); } });
    box.addEventListener('touchcancel', () => { clearTimeout(timer); timer = 0; if (sorting && sorting.done) sortEnd(false); });
    box.addEventListener('contextmenu', (e) => { if ((sorting && sorting.done) || (e.pointerType === 'touch' && rowAt(e))) e.preventDefault(); });
    box.addEventListener('dragstart', (e) => { if (rowAt(e)) e.preventDefault(); });
    box.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return; const r = rowAt(e); if (!r) return;
      const y1 = e.clientY; let moved = false;
      const move = (m) => { if (!moved && Math.abs(m.clientY - y1) > 6) { moved = true; sortStart(r, y1, opt); } if (moved) { m.preventDefault(); sortMove(m.clientY); } };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        if (!moved) return;
        const eat = (c) => { c.stopPropagation(); c.preventDefault(); }; box.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => box.removeEventListener('click', eat, { capture: true }), 300); // the click a drag ends in
        sortEnd(true); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  // pulled up from the lower half of Now Playing, pulled down again by its top (or its list, at the list's top)
  { let y0 = null; let x0 = 0; let dy = 0; let drag = false; let t0 = 0; let h = 0; let open = false;
    np.addEventListener('touchstart', (e) => {
      y0 = null; drag = false; dy = 0; open = upIsOpen();
      if (e.touches.length !== 1 || !current() || (sorting && sorting.done) || e.target.closest('input, .q-grip')) return;
      const inPanel = !!e.target.closest('.np-up');
      if (open ? !inPanel || (box.contains(e.target) && box.scrollTop > 0) : inPanel || e.touches[0].clientY < np.getBoundingClientRect().top + np.offsetHeight * 0.45) return;
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = performance.now(); h = panel.offsetHeight;
    }, { passive: true });
    np.addEventListener('touchmove', (e) => {
      if (y0 === null || (sorting && sorting.done)) return;
      const d = e.touches[0].clientY - y0; const s = Math.abs(e.touches[0].clientX - x0);
      if (!drag) {
        if ((open ? d > 10 : d < -10) && Math.abs(d) > s) { drag = true; panel.classList.add('pull'); h = panel.offsetHeight; panel.style.transition = 'none'; y0 += open ? 10 : -10; if (!open) upPaint(); }
        else { if ((open ? d < -8 : d > 8) || s > 14) y0 = null; return; }
      }
      dy = e.touches[0].clientY - y0;
      panel.style.transform = `translate3d(0, ${Math.max(0, open ? dy : h + dy)}px, 0)`;
      if (e.cancelable) e.preventDefault(); e.stopPropagation();
    }, { passive: false });
    const end = () => {
      if (y0 === null || !drag) { y0 = null; return; }
      y0 = null; drag = false; panel.classList.remove('pull');
      const quick = performance.now() - t0 < 280;
      const go = open ? !(dy > 110 || (dy > 36 && quick)) : -dy > 90 || (-dy > 30 && quick);
      panel.style.transition = ''; panel.style.transform = '';         // the styles carry it the rest of the way
      if (go !== open) { L.haptic?.('pick'); if (go) upOpen(); else upClose(); }
    };
    np.addEventListener('touchend', end, { passive: true }); np.addEventListener('touchcancel', end, { passive: true });
  }
}

// ---------- sleep timer: stop the music after a while, or when this song ends ----------
const nap = { at: 0, song: false, timer: null };
function setSleep(minutes, song = false) {
  clearTimeout(nap.timer); nap.timer = null;
  nap.song = song; nap.at = minutes ? Date.now() + minutes * 60_000 : 0;
  if (nap.at) nap.timer = setTimeout(checkSleep, minutes * 60_000 + 500);
  paintSleep();
  L.showToast(song ? 'The music stops when this song ends' : minutes ? `The music stops in ${minutes} minutes` : 'Sleep timer off');
}
// a phone slows timers down while its screen is off, so this is also checked while the song plays
function checkSleep() { if (nap.at && Date.now() >= nap.at) sleepNow(); }
function sleepNow() {
  clearTimeout(nap.timer); nap.timer = null; nap.at = 0; nap.song = false;
  wantPlay = false; audio.pause(); paintNow();
  L.showToast('Sleep timer: the music has stopped');
}
function paintSleep() {
  const b = L.$('np-sleep'); if (!b) return;
  const on = !!(nap.at || nap.song);
  b.classList.toggle('on', on);
  L.$('np-sleep-text').textContent = nap.song ? 'Stops after this song' : nap.at ? `Stops in ${Math.max(1, Math.ceil((nap.at - Date.now()) / 60_000))} min` : 'Sleep timer';
}
function sleepMenu() {
  const a = [15, 30, 45, 60, 90].map((m) => ({ label: `In ${m} minutes`, icon: 'moon', run: () => setSleep(m) }));
  a.push({ label: 'When this song ends', icon: 'music', run: () => setSleep(0, true) });
  if (nap.at || nap.song) a.unshift({ label: 'Turn the timer off', icon: 'x', run: () => setSleep(0) });
  L.actionSheet('Sleep timer', a);
}

let counted = false; // has this song been counted as played yet?
function heard() {
  checkSleep();
  const t = current(); if (counted || !t || audio.paused) return;
  const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (t.dur || 60);
  if (audio.currentTime >= Math.min(30, dur / 2)) { counted = true; notePlay(t.id); }
}
audio.addEventListener('ended', () => { if (nap.song) return sleepNow(); next(true); });
audio.addEventListener('play', paintNow);
audio.addEventListener('pause', paintNow);
audio.addEventListener('timeupdate', paintTime);
audio.addEventListener('timeupdate', heard);
audio.addEventListener('timeupdate', aheadLook);
audio.addEventListener('loadedmetadata', () => { const r = resumeAt; resumeAt = null; if (r && r.id === current()?.id && r.t < audio.duration - 5) audio.currentTime = r.t; paintTime(); positionState(); });
audio.addEventListener('play', () => rememberPlace(true));
audio.addEventListener('pause', () => rememberPlace(true));
audio.addEventListener('timeupdate', () => rememberPlace());
audio.addEventListener('seeked', positionState);
// A lost line (the PC restarting, Wi-Fi to mobile data) carries on by itself, js/carry.js (23 Dec 2026); called once by init
const carry = () => L.carryOn(audio, { live: () => !!audio.getAttribute('src') && !!current(), back: paintNow, lost: () => { paintNow(); L.showToast(navigator.onLine === false ? 'No internet connection. The song carries on by itself when it is back.' : 'Lost your PC for a moment. The song carries on by itself.'); }, failed: (gone) => {
  wantPlay = false; paintNow();
  if (gone) { L.showToast('Your PC did not come back. Press Play to try again.', 'error'); if (S.pcOn) load(); return; }
  L.showToast(navigator.onLine === false ? 'No connection. Songs saved on this phone still play.' : 'That song could not be played. Is the PC on?', 'error');
  if (S.pcOn) load(); // the PC may have gone to sleep: find out, so the list shows it
} });

// lock screen and headphone buttons
function setSession(t) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  const url = coverUrl(t);
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: artistOf(t), album: t.album || '', artwork: url ? [{ src: url, sizes: '400x400', type: 'image/webp' }] : [] });
  bindSession(); // again for every song: iPhone only shows next/previous on the lock screen when they are set while playing
}
function positionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || !Number.isFinite(audio.duration)) return;
  try { navigator.mediaSession.setPositionState({ duration: audio.duration, playbackRate: audio.playbackRate || 1, position: Math.min(audio.currentTime, audio.duration) }); } catch {}
}
// Next and previous song, never "skip 10 seconds": the seek buttons are switched off on purpose.
function bindSession() {
  if (!('mediaSession' in navigator)) return;
  const on = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch {} };
  on('seekbackward', null);
  on('seekforward', null);
  on('play', () => { wantPlay = true; audio.play().catch(() => {}); });
  on('pause', () => { wantPlay = false; audio.pause(); });
  on('previoustrack', () => prev());
  on('nexttrack', () => next());
  on('seekto', (e) => { if (Number.isFinite(e.seekTime)) audio.currentTime = e.seekTime; });
}
bindSession();
audio.addEventListener('play', bindSession); // a video may have taken the lock-screen buttons since (background play, 20 Dec 2026)

function paintNow() {
  if (!L) return;
  const $ = L.$; const t = current();
  const bar = $('player-bar');
  bar.hidden = !t; document.body.classList.toggle('has-player', !!t);
  if (!t) { idle(true); closeNow(); return; }
  const playing = !audio.paused || (wantPlay && audio.readyState < 3);
  idle(playing);
  const url = coverUrl(t);
  const pic = url ? `<img class="m-art" src="${L.esc(url)}" alt="">` : '';
  if ($('pb-art').dataset.id !== t.id) { $('pb-art').dataset.id = t.id; $('pb-art').innerHTML = pic + L.icon('music'); $('np-art').innerHTML = pic + L.icon('music') + (t.mo && S.pcOn ? '<video class="np-mo" muted loop playsinline preload="none" src="' + L.esc(L.PC + '/api/music/motion?k=' + t.mo + '&t=' + encodeURIComponent(S.pass)) + '"></video>' : ''); $('np-art').closest('.np').style.setProperty('--np-pic', url ? `url("${url.replace(/["\\]/g, '')}")` : 'none'); }
  $('np-art').closest('.np').classList.toggle('playing', playing); // Horizon: the cover sinks a little when paused
  moPaint(playing);
  $('pb-title').textContent = $('np-title').textContent = t.title;
  $('pb-artist').textContent = $('np-artist').textContent = artistOf(t);
  const times = playsOf(t.id).n;
  $('np-album').textContent = [t.album, S.saved.has(t.id) ? 'on this phone' : '', times ? `played ${times === 1 ? 'once' : `${times} times`}` : ''].filter(Boolean).join(' · ');
  const after = S.queue.length - S.pos - 1;
  $('np-queue-text').textContent = after > 0 ? `Up next (${after})` : 'Up next';
  paintSleep(); if (queuePaint) queuePaint(); markTiles();
  for (const id of ['pb-play', 'np-play']) { if (!window.lairPlay?.($(id), playing)) $(id).innerHTML = playing ? L.icon('pause') : L.icon('playf', 'fill'); $(id).setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
  $('np-shuffle').classList.toggle('on', S.shuffle); $('np-shuffle').setAttribute('aria-pressed', String(S.shuffle));
  $('np-repeat').classList.toggle('on', S.repeat); $('np-repeat').setAttribute('aria-pressed', String(S.repeat));
  $('np-count').textContent = `${S.pos + 1} of ${S.queue.length}`;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  paintTime(); if (RM.on) { if (flowOn() && flow && t.id !== flow.song) { flow.song = t.id; if (!flowKeys.includes(albumOn())) showFlow().then(() => flow?.to(albumOn())); else flow.to(albumOn()); } flowPaint(); if (S.seg !== 'front' || S.detail) pageColours(); }
}
// A song that was asked for and is not sounding yet (fetching from the PC, or caught up with the line)
function paintWait() {
  if (!L) return;
  const wait = !!current() && wantPlay && audio.readyState < 3 && !audio.error;
  L.$('player-bar').classList.toggle('m-wait', wait);
  L.$('np-art').closest('.np')?.classList.toggle('m-wait', wait);
  document.querySelectorAll('#music-body .item.playing, #music-body .item.waiting').forEach((el) => el.classList.toggle('waiting', wait && el.classList.contains('playing')));
}
for (const ev of ['loadstart', 'waiting', 'stalled', 'canplay', 'playing', 'pause', 'seeked', 'error', 'emptied']) audio.addEventListener(ev, paintWait);
let seeking = false;
function paintTime() {
  if (!L) return;
  const $ = L.$; const t = current(); if (!t) return;
  const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (t.dur || 0);
  const cur = audio.currentTime || 0;
  $('pb-fill').style.width = `${dur ? Math.min(100, (cur / dur) * 100) : 0}%`;
  if (RM.on) lines();
  if (!$('now-playing').classList.contains('active')) return;
  if (nap.at) paintSleep();
  if (!seeking) $('np-seek').value = dur ? Math.round((cur / dur) * 1000) : 0;
  $('np-cur').textContent = fmtDur(seeking ? (dur * $('np-seek').value) / 1000 : cur);
  $('np-dur').textContent = fmtDur(dur);
}
function markPlaying() {
  const id = S.queue[S.pos];
  document.querySelectorAll('#music-body .item.playing').forEach((el) => el.classList.remove('playing'));
  const i = S.shown.indexOf(id);
  if (i >= 0) document.querySelector(`#music-body [data-play="${i}"]`)?.closest('.item')?.classList.add('playing');
  paintWait();
}
// A moving cover (19 Dec 2026): the owner's own short clip beside an album's songs (cover.mp4) plays over the picture,
// silent and looping, only while Now Playing is open and the song is playing; it is not loaded before that.
function moPaint(playing) {
  const v = L.$('np-art').querySelector('.np-mo'); if (!v) return;
  const open = L.$('now-playing').classList.contains('active') && !document.hidden;
  if (open && playing) { v.classList.add('on'); v.play().catch(() => v.classList.remove('on')); } else v.pause();
}
// Closing the small player (23 Dec 2026): the cross on it, a swipe
// down on a phone, or by itself once it has been paused for five minutes. The song and its place are kept for Home's
// Resume music. Not by itself on the Music page, in Now Playing, or while the page is hidden (the lock screen's play button
// still needs the song); coming back after that long finds it gone.
const IDLE = 5 * 60_000;
let pausedAt = 0; let idleTimer = 0;
function idle(playing) {
  if (playing) { pausedAt = 0; clearTimeout(idleTimer); idleTimer = 0; return; }
  if (!pausedAt) { pausedAt = Date.now(); clearTimeout(idleTimer); idleTimer = setTimeout(idleLook, IDLE + 500); }
}
function idleLook() {
  clearTimeout(idleTimer); idleTimer = 0;
  if (!pausedAt || !current() || document.hidden) return; // hidden: looked at again when the page is back
  const left = pausedAt + IDLE - Date.now();
  const inUse = document.body.dataset.view === 'music' || L.$('now-playing').classList.contains('active');
  if (left > 0 || inUse) { idleTimer = setTimeout(idleLook, left > 0 ? left + 500 : 60_000); return; }
  closePlayer();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) idleLook(); });
let closing = 0;
function closePlayer() {
  const t = current(); if (!t || closing) return;
  const bar = L.$('player-bar');
  wantPlay = false; audio.pause();
  const end = () => {
    closing = 0; bar.style.transition = bar.style.translate = bar.style.opacity = '';
    if (wantPlay) return; // something else was started meanwhile
    nap.at = 0; nap.song = false; clearTimeout(nap.timer); nap.timer = null;
    putAway(); markPlaying();
    if ('mediaSession' in navigator && navigator.mediaSession.metadata?.title === t.title) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; }
  };
  if (document.documentElement.dataset.look !== 'horizon' || matchMedia('(prefers-reduced-motion: reduce)').matches) return end();
  bar.style.transition = 'translate .2s ease-in, opacity .2s'; bar.style.translate = '0 70px'; bar.style.opacity = '0';
  closing = setTimeout(end, 210);
}
function openNow() { const el = L.$('now-playing'); el.classList.add('active'); el.setAttribute('aria-hidden', 'false'); paintTime(); moPaint(!audio.paused); lean(true); }
function closeNow() { const el = L.$('now-playing'); upClose(); el.classList.remove('active'); el.setAttribute('aria-hidden', 'true'); moPaint(false); lean(false); }
// The cover in the hand (24 Dec 2026, Horizon): in Now Playing it leans a little and a band of light crosses it as the
// phone tilts (js/tilt.js); with a mouse it follows the pointer. Only while that window is open.
const TILT_JS = './tilt.js?v=1'; let leanStop = null; let leanMod = null;
const leaning = () => document.documentElement.hasAttribute('data-velvet') && !calm();
function leanSet(x, y) { const a = L.$('np-art'); a.style.setProperty('--lx', x.toFixed(3)); a.style.setProperty('--ly', y.toFixed(3)); a.classList.add('lean'); }
async function lean(on) {
  if (!on) { if (leanStop) { leanStop(); leanStop = null; } const a = L.$('np-art'); a.classList.remove('lean'); a.style.removeProperty('--lx'); a.style.removeProperty('--ly'); return; }
  if (leanStop || !leaning()) return;
  try { leanMod ||= await import(TILT_JS); } catch { return; }
  if (leanStop || !L.$('now-playing').classList.contains('active') || !leanMod.wanted()) return;
  leanStop = leanMod.watch(leanSet);
}

// ---------- saving on this phone ----------
function saveTracks(ids) {
  if (!canSave) return L.showToast('This browser cannot keep songs for offline.', 'error');
  const add = ids.filter((id) => S.byId.has(id) && !S.saved.has(id) && !dl.queue.includes(id));
  if (!add.length) return;
  dl.queue.push(...add); dl.total += add.length; dl.stop = false;
  paintSaving(); runSaving();
}
async function runSaving() {
  if (dl.active) return;
  dl.active = true;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch {}
  let stopped = '';
  try {
    const cache = await store();
    while (dl.queue.length && !dl.stop) {
      const id = dl.queue[0]; const t = S.byId.get(id);
      try {
        const res = await L.fetchWithAuth(`${L.PC}/api/music/file?id=${id}`);
        if (!res.ok) throw Object.assign(new Error(`The PC answered ${res.status}`), { soft: res.status === 404 });
        await cache.put(KEY.track(id), res);
        if (t && t.art && !(await cache.match(KEY.cover(t.art)))) {
          const c = await L.fetchWithAuth(`${L.PC}/api/music/cover?k=${t.art}`).catch(() => null);
          if (c && c.ok) await cache.put(KEY.cover(t.art), c);
        }
        if (t && t.art) await keepCover(cache, t.art).catch(() => {});
        S.saved.add(id); dl.done++;
      } catch (e) {
        await cache.delete(KEY.track(id)).catch(() => {});
        if (e.name === 'QuotaExceededError') { stopped = 'This phone is out of space for more songs.'; break; }
        if (!e.soft) { stopped = 'Lost the PC while saving. Try again when it is on.'; break; }
        dl.failed++;
      }
      dl.queue.shift(); paintSaving();
    }
  } catch { stopped = 'Could not save songs on this phone.'; }
  const done = dl.done;
  dl.active = false; dl.queue = []; dl.done = 0; dl.failed = 0; dl.total = 0;
  paintSaving(); render(); paintNow();
  if (stopped) L.showToast(stopped, 'error');
  else if (done) L.showToast(`${plural(done, 'song')} saved on this phone`, 'success');
}
function paintSaving() {
  const box = L.$('music-status');
  box.hidden = !dl.active && !dl.queue.length;
  if (box.hidden) return;
  L.$('music-status-text').textContent = `Saving on this phone: ${Math.min(dl.done + 1, dl.total)} of ${dl.total}`;
  L.$('music-status-fill').style.width = `${dl.total ? (dl.done / dl.total) * 100 : 0}%`;
}
async function unsave(ids) {
  if (!canSave) return;
  const cache = await store();
  for (const id of ids) { await cache.delete(KEY.track(id)).catch(() => {}); S.saved.delete(id); }
  // covers no saved song uses any more
  const used = new Set(S.tracks.filter((t) => S.saved.has(t.id) && t.art).map((t) => t.art));
  { const keep = keptLists(); for (const l of S.lists) if (l.art && keep.has(l.id)) used.add(l.art); }
  for (const r of await cache.keys()) { const p = new URL(r.url).pathname; const k = p.split('/').pop(); if (p.startsWith('/_music/cover/') && !used.has(k)) { await cache.delete(r).catch(() => {}); if (kept.has(k)) { URL.revokeObjectURL(kept.get(k)); kept.delete(k); } } }
  render(); paintNow();
}

// ---------- playlists ----------
async function listCall(method, path, body) {
  const data = await L.api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  takeLists(data);
  return data;
}
function takeLists(data) { if (Array.isArray(data.lists)) { S.lists = data.lists; S.listsAt = Date.now(); remember({ tracks: S.tracks, lists: S.lists }); } }
// A playlist's cover picture (24 Dec 2026): any picture from this device, shrunk here, kept on the PC as a small square
// and shown on every device. Without one the playlist wears its first songs' covers.
let coverFor = '';
function chooseCover(list) {
  if (S.pcOn === false) return L.showToast('Your PC needs to be on to change playlists.', 'error');
  coverFor = list.id; L.$('music-cover').click();
}
async function sendCover(file) {
  const id = coverFor; coverFor = ''; if (!file || !id) return;
  try {
    const picture = await shrinkCover(file);
    takeLists(await L.api(`/api/music/lists/${id}/cover`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: picture }));
    render(); keepUp(); L.showToast('Cover changed', 'success');
  } catch (e) { L.showToast(e.offline ? 'Your PC needs to be on to change playlists.' : e.message, 'error'); }
}
async function dropCover(list) {
  try { await listCall('DELETE', `/api/music/lists/${list.id}/cover`); render(); L.showToast('Back to its songs\' covers'); } catch (e) { pcNeeded(e); }
}
function coverMenu(list) {
  if (!list.art) return chooseCover(list);
  L.actionSheet('Cover picture', [
    { label: 'Choose another picture', icon: 'image', run: () => chooseCover(list) },
    { label: 'Remove the picture', icon: 'x', run: () => dropCover(list) },
  ]);
}
// A playlist is changed from the PC's latest copy, read again when this device's is over a minute old (Dec 2026: a device
// that had Music open for a while sent its old list back and dropped songs another device had just added).
async function freshList(id) {
  if (!S.listsAt || Date.now() - S.listsAt > 60_000) await load();
  return S.lists.find((x) => x.id === id) || null;
}
const pcNeeded = (e) => L.showToast(e.offline ? 'Your PC needs to be on to change playlists.' : e.message, 'error');
async function newList(first = []) {
  const name = await L.askText('New playlist', '', 'Create', 'Playlist name'); if (!name) return false;
  try {
    const r = await listCall('POST', '/api/music/lists', { name, tracks: first });
    L.showToast(first.length ? `${first.length === 1 ? 'Added' : `${plural(first.length, 'song')} added`} to ${name}` : 'Playlist created', 'success');
    if (!first.length) { S.detail = { type: 'list', id: r.id }; S.limit = PAGE; }
    render(); return true;
  } catch (e) { pcNeeded(e); return false; }
}
// Adds songs to the end of a playlist, skipping ones already in it. Returns true when it worked.
async function addTracks(l, ids) {
  try { l = (await freshList(l.id)) || l; } catch {}
  const fresh = [...new Set(ids)].filter((id) => !l.tracks.includes(id));
  if (!fresh.length) { L.showToast(ids.length === 1 ? `Already in ${l.name}` : `All of them are already in ${l.name}`); return true; }
  if (l.tracks.length + fresh.length > 5000) { L.showToast('A playlist can hold up to 5,000 songs.', 'error'); return false; }
  try {
    await listCall('PUT', `/api/music/lists/${l.id}`, { tracks: [...l.tracks, ...fresh] });
    const skipped = ids.length - fresh.length;
    L.showToast(`${fresh.length === 1 && ids.length === 1 ? 'Added' : `${plural(fresh.length, 'song')} added`} to ${l.name}${skipped ? ` (${skipped} already there)` : ''}`, 'success');
    keepUp(); render(); return true;
  } catch (e) { pcNeeded(e); return false; }
}
function addToList(ids, after = () => {}) {
  ids = Array.isArray(ids) ? ids : [ids];
  const lists = [...S.lists].sort((a, b) => byText(a.name, b.name));
  const body = L.openSheet(ids.length === 1 ? 'Add to playlist' : `Add ${plural(ids.length, 'song')} to`, `<div class="sheet-group album-pick"><button class="sheet-btn" data-new="1">${L.icon('plus')}<span>New playlist…</span></button>${lists.map((l) => `<button class="sheet-btn" data-id="${L.esc(l.id)}">${L.icon('list')}<span>${L.esc(l.name)}</span><span class="soft" style="margin-left:auto">${l.tracks.length}</span></button>`).join('')}</div>`);
  body.querySelectorAll('.sheet-btn').forEach((b) => b.addEventListener('click', async () => {
    L.closeSheet();
    if (b.dataset.new) { if (await newList(ids)) after(); return; }
    const l = S.lists.find((x) => x.id === b.dataset.id); if (!l) return;
    if (await addTracks(l, ids)) after();
  }));
}
// "Add songs" inside a playlist: tick songs from the whole library, with a search
function pickSongs(list) {
  const chosen = new Set(); let q = '';
  const body = L.openSheet(`Add songs to ${list.name}`, `<input type="search" id="pk-q" placeholder="Search your songs" autocomplete="off" aria-label="Search your songs">
    <div class="sheet-group pk-list" id="pk-list"></div>
    <div class="pk-go"><button class="btn btn-primary btn-block" id="pk-add" disabled>Add songs</button></div>`);
  const box = body.querySelector('#pk-list'); const go = body.querySelector('#pk-add');
  const have = new Set(list.tracks);
  const all = S.tracks.filter((t) => !have.has(t.id)).sort((a, b) => byText(a.title, b.title) || byText(a.artist, b.artist));
  const paint = () => {
    const hits = q ? all.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q)) : all;
    const part = hits.slice(0, 200);
    box.innerHTML = part.length ? part.map((t) => `<label class="pk-row"><input type="checkbox" data-id="${L.esc(t.id)}"${chosen.has(t.id) ? ' checked' : ''}><span class="pk-text"><b>${L.esc(t.title)}</b><span class="soft">${L.esc([artistOf(t), t.album].filter(Boolean).join(' · '))}</span></span></label>`).join('')
      + (hits.length > part.length ? `<p class="pk-more soft">${hits.length - part.length} more: search to find them</p>` : '')
      : `<p class="pk-more soft">${all.length ? 'No song matches.' : 'Every song is already in this playlist.'}</p>`;
  };
  const count = () => { go.disabled = !chosen.size; go.textContent = chosen.size ? `Add ${plural(chosen.size, 'song')}` : 'Add songs'; };
  box.addEventListener('change', (e) => { const c = e.target.closest('input[data-id]'); if (!c) return; if (c.checked) chosen.add(c.dataset.id); else chosen.delete(c.dataset.id); count(); });
  body.querySelector('#pk-q').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); paint(); });
  go.addEventListener('click', async () => {
    go.disabled = true; go.textContent = 'Adding…';
    const l = S.lists.find((x) => x.id === list.id); if (!l) return L.closeSheet();
    if (await addTracks(l, [...chosen])) L.closeSheet(); else count();
  });
  paint(); count();
}

// ---------- Select: tick several songs, then act on all of them ----------
function startPick() { S.pick = new Set(); document.body.classList.add('m-picking'); render(); paintPick(); }
function endPick() { if (!S.pick) return; S.pick = null; document.body.classList.remove('m-picking'); paintPick(); render(); }
function paintPick() {
  const bar = L.$('m-pickbar'); if (!bar) return;
  bar.hidden = !S.pick; if (!S.pick) return;
  const n = S.pick.size; const inList = S.detail && S.detail.type === 'list';
  const everything = n > 0 && S.shown.every((id) => S.pick.has(id));
  bar.innerHTML = `<span class="m-pick-n">${n ? `${n} selected` : 'Tap songs to select them'}</span>
    <button class="btn" data-pick="all">${everything ? 'Clear' : 'Select all'}</button>
    ${canEditLists() ? `<button class="btn btn-primary" data-pick="add"${n ? '' : ' disabled'}>${L.icon('list')}Add to playlist</button>` : ''}
    ${canSave && S.pcOn !== false ? `<button class="btn" data-pick="save"${n ? '' : ' disabled'}>${L.icon('save')}Save</button>` : ''}
    ${inList && canEditLists() ? `<button class="btn danger-text" data-pick="remove"${n ? '' : ' disabled'}>${L.icon('x')}Remove</button>` : ''}
    <button class="btn" data-pick="done">Done</button>`;
}
function pickBar() {
  const bar = document.createElement('div'); bar.id = 'm-pickbar'; bar.className = 'm-pickbar'; bar.hidden = true;
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Selected songs');
  document.body.appendChild(bar);
  bar.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pick]'); if (!b || !S.pick) return;
    const what = b.dataset.pick; const ids = S.shown.filter((id) => S.pick.has(id));
    if (what === 'done') return endPick();
    if (what === 'all') { const everything = S.shown.length && S.shown.every((id) => S.pick.has(id)); S.pick = new Set(everything ? [] : S.shown); render(); return paintPick(); }
    if (!ids.length) return;
    if (what === 'add') addToList(ids, endPick);
    else if (what === 'save') { saveTracks(ids); endPick(); }
    else if (what === 'remove') {
      const l = await freshList(S.detail.id); if (!l) return endPick();
      if (!(await L.showConfirm(`Remove ${plural(ids.length, 'song')} from ${l.name}?`, 'They stay in your library and on this phone.', 'Remove'))) return;
      const gone = new Set(ids);
      try { await listCall('PUT', `/api/music/lists/${l.id}`, { tracks: l.tracks.filter((id) => !gone.has(id)) }); L.showToast(`${plural(ids.length, 'song')} removed`, 'success'); endPick(); } catch (err) { pcNeeded(err); }
    }
  });
}
async function changeList(list, change) { // change: the PC's latest songs in -> the new order out
  try {
    const now = (await freshList(list.id)) || list;
    await listCall('PUT', `/api/music/lists/${list.id}`, { tracks: change([...now.tracks]) }); render();
  } catch (e) { pcNeeded(e); }
}
// Import playlists from Spotify, YouTube Music and others: only songs already on the PC are added
async function importLists() {
  try {
    const m = await import('./music-import.js?v=1');
    m.open({
      L, tracks: S.tracks, lists: S.lists,
      create: (name, tracks) => listCall('POST', '/api/music/lists', { name, tracks }),
      done: () => render(),
    });
  } catch (e) { L.showToast(navigator.onLine === false ? 'No connection.' : 'Could not open Import. Try again.', 'error'); }
}
function listMenu(list) {
  L.actionSheet(list.name, [
    { label: list.art ? 'Change the cover picture' : 'Choose a cover picture', icon: 'image', run: () => chooseCover(list) },
    ...(list.art ? [{ label: 'Remove the cover picture', icon: 'x', run: () => dropCover(list) }] : []),
    { label: 'Rename', icon: 'edit', run: async () => { const name = await L.askText('Rename playlist', list.name, 'Save'); if (!name || name === list.name) return; try { await listCall('PUT', `/api/music/lists/${list.id}`, { name }); render(); } catch (e) { pcNeeded(e); } } },
    { label: 'Delete playlist', icon: 'x', danger: true, run: async () => {
      if (!(await L.showConfirm(`Delete ${list.name}?`, 'The songs stay in your library and on this phone.', 'Delete'))) return;
      try { await listCall('DELETE', `/api/music/lists/${list.id}`); S.detail = null; render(); } catch (e) { pcNeeded(e); }
    } },
  ]);
}

function trackMenu(t) {
  const list = S.detail && S.detail.type === 'list' ? S.lists.find((x) => x.id === S.detail.id) : null;
  const a = [{ label: 'Play next', icon: 'next', run: () => playNext(t.id) }];
  if (current()) a.push({ label: 'Add to Up next', icon: 'down', run: () => playLater([t.id]) });
  if (S.shown.includes(t.id)) a.push({ label: 'Select several songs', icon: 'check', run: () => { startPick(); S.pick.add(t.id); render(); paintPick(); } });
  if (S.pcOn !== false && !L.lookOnly) a.push({ label: 'Add to playlist', icon: 'list', run: () => addToList(t.id) });
  if (canSave) a.push(S.saved.has(t.id)
    ? { label: 'Remove from this phone', icon: 'phone', run: () => unsave([t.id]) }
    : { label: 'Save on this phone', icon: 'save', run: () => (S.pcOn === false ? L.showToast('Your PC needs to be on to save songs.', 'error') : saveTracks([t.id])) });
  if (list && S.pcOn !== false && !L.lookOnly) {
    const i = list.tracks.indexOf(t.id);
    const move = (by) => (x) => { const at = x.indexOf(t.id); if (at < 0 || at + by < 0 || at + by >= x.length) return x; x.splice(at, 1); x.splice(at + by, 0, t.id); return x; };
    if (i > 0) a.push({ label: 'Move up', icon: 'up', run: () => changeList(list, move(-1)) });
    if (i >= 0 && i < list.tracks.length - 1) a.push({ label: 'Move down', icon: 'down', run: () => changeList(list, move(1)) });
    a.push({ label: 'Remove from this playlist', icon: 'x', danger: true, run: () => changeList(list, (x) => x.filter((id) => id !== t.id)) });
  }
  if (S.pcOn !== false && L.alongSongs) a.push({ label: 'Send', icon: 'send', run: () => L.alongSongs([t], true) }, { label: 'Take along', icon: 'stack', run: () => L.alongSongs([t]) });
  if (S.pcOn !== false && !L.lookOnly) a.push({ label: 'Fix song details', icon: 'edit', run: () => editTrack(t) });
  const times = playsOf(t.id);
  L.actionSheet(times.n ? `${t.title} · ${plural(times.n, 'play')}` : t.title, a);
}

// ---------- Fix song details: title, artist, album and cover, when the file has them wrong ----------
// Kept on the PC beside the playlists. The song file itself is never changed.
async function shrinkCover(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!img) throw new Error("That picture can't be read here. Try a JPEG or PNG.");
  const k = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
  if (img.close) img.close();
  if (!blob) throw new Error("That picture can't be read here. Try a JPEG or PNG.");
  return blob;
}
function putTracks(list) { // the PC's new word on some songs
  for (const t of list) { const i = S.tracks.findIndex((x) => x.id === t.id); if (i >= 0) S.tracks[i] = t; S.byId.set(t.id, t); }
  remember({ tracks: S.tracks, lists: S.lists });
  L.$('pb-art').dataset.id = ''; // draw the player's cover again
  render(); paintNow();
  const cur = current(); if (cur && list.some((t) => t.id === cur.id)) setSession(cur);
  // songs kept on this phone keep their new cover here too
  const want = [...new Set(list.filter((t) => t.art && S.saved.has(t.id) && !kept.has(t.art)).map((t) => t.art))];
  if (canSave && want.length) (async () => {
    const cache = await store();
    for (const k of want) { const c = await L.fetchWithAuth(`${L.PC}/api/music/cover?k=${k}`).catch(() => null); if (c && c.ok) { await cache.put(KEY.cover(k), c); await keepCover(cache, k).catch(() => {}); } }
    render(); paintNow();
  })().catch(() => {});
}
function editTrack(t) {
  let picture = null; let preview = '';
  const body = L.openSheet('Fix song details', `<form class="ed-form" id="ed-form">
      <div class="ed-top">
        <span class="ed-art" id="ed-art">${coverUrl(t) ? `<img class="m-art" src="${L.esc(coverUrl(t))}" alt="">` : ''}${L.icon('music')}</span>
        <div class="ed-coverbox"><button type="button" class="btn" id="ed-pick">${L.icon('image')}Change cover</button>
          ${t.album ? `<label class="ed-tick"><input type="checkbox" id="ed-album-wide" checked> Use it for the whole album</label>` : ''}</div>
      </div>
      <label class="field"><span>Song name</span><input type="text" id="ed-title" maxlength="200" value="${L.esc(t.title)}" autocomplete="off"></label>
      <label class="field"><span>Artist</span><input type="text" id="ed-artist" maxlength="200" value="${L.esc(t.artist)}" autocomplete="off"></label>
      <label class="field"><span>Album</span><input type="text" id="ed-albumname" maxlength="200" value="${L.esc(t.album)}" autocomplete="off"></label>
      <input type="file" id="ed-file" accept="image/*" hidden>
      <button type="submit" class="btn btn-primary btn-block" id="ed-save">Save</button>
      ${t.ed ? '<button type="button" class="link-btn" id="ed-reset">Go back to what the song file says</button>' : ''}
      <p class="soft ed-note">This changes how the song shows in The Lair, on every device. The file on your PC stays as it is.</p>
    </form>`);
  const q = (id) => body.querySelector(`#${id}`);
  q('ed-pick').addEventListener('click', () => q('ed-file').click());
  q('ed-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { picture = await shrinkCover(f); if (preview) URL.revokeObjectURL(preview); preview = URL.createObjectURL(picture); q('ed-art').innerHTML = `<img src="${preview}" alt="">`; }
    catch (err) { L.showToast(err.message, 'error'); }
  });
  const finish = (list, msg) => { if (preview) URL.revokeObjectURL(preview); L.closeSheet(); putTracks(list); L.showToast(msg, 'success'); };
  q('ed-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const save = q('ed-save'); save.disabled = true; save.textContent = 'Saving…';
    try {
      const title = q('ed-title').value.trim(); if (!title) throw new Error('Give the song a name.');
      const r = await L.api(`/api/music/tracks/${t.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, artist: q('ed-artist').value, album: q('ed-albumname').value }) });
      let list = [r.track];
      if (picture) {
        const wide = q('ed-album-wide') && q('ed-album-wide').checked && r.track.album;
        const c = await L.api(`/api/music/tracks/${t.id}/cover${wide ? '?album=1' : ''}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: picture });
        list = c.tracks;
      }
      finish(list, 'Song details saved');
    } catch (err) { save.disabled = false; save.textContent = 'Save'; L.showToast(err.offline ? 'Your PC needs to be on to fix song details.' : err.message, 'error'); }
  });
  if (q('ed-reset')) q('ed-reset').addEventListener('click', async () => {
    try { const r = await L.api(`/api/music/tracks/${t.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reset: true }) }); finish([r.track], 'Back to what the file says'); }
    catch (err) { L.showToast(err.offline ? 'Your PC needs to be on for this.' : err.message, 'error'); }
  });
}

// ---------- wiring ----------
function bind() {
  const $ = L.$;
  pickBar(); pinMake();
  $('music-back').addEventListener('click', () => { if (S.pick) return endPick(); if (S.detail) { S.detail = null; S.limit = PAGE; render(); window.scrollTo(0, 0); } else L.openView('home'); });
  $('music-menu').addEventListener('click', () => { const l = S.detail && S.lists.find((x) => x.id === S.detail.id); if (l) listMenu(l); });
  $('music-add').addEventListener('click', () => $('music-input').click());
  $('music-link').addEventListener('click', () => L.getSong && L.getSong());   // search YouTube or paste a link: the PC keeps the sound
  $('music-input').addEventListener('change', (e) => {
    const files = [...e.target.files].filter((f) => /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(f.name)); const all = e.target.files.length; e.target.value = '';
    if (!files.length) { if (all) L.showToast('Those are not songs. Choose MP3, M4A, FLAC, OGG, OPUS or WAV files.', 'error'); return; }
    uploading = true; L.queueUploads(files, 'Music');
  });
  $('music-seg').addEventListener('click', (e) => { const b = e.target.closest('.seg'); if (!b) return; if (S.pick) { S.pick = null; document.body.classList.remove('m-picking'); paintPick(); } S.seg = b.dataset.seg; try { localStorage.setItem('lair.music.seg', S.seg); } catch {} S.limit = PAGE; render(); });
  $('music-search').addEventListener('input', (e) => { S.query = e.target.value.trim().toLowerCase(); S.limit = PAGE; render(); });
  $('music-status-stop').addEventListener('click', () => { dl.stop = true; });

  $('music-body').addEventListener('click', (e) => {
    const el = e.target.closest('[data-tplay],[data-play],[data-more],[data-album],[data-list],[data-auto],[data-act]'); if (!el) return;
    if (el.dataset.tplay) return tilePlay(el);
    if (el.dataset.auto) { S.detail = { type: 'auto', key: el.dataset.auto, title: AUTO[el.dataset.auto] }; S.limit = PAGE; render(); window.scrollTo(0, 0); return; }
    if (el.dataset.play !== undefined && S.pick) { // Select: tap toggles the tick
      const id = S.shown[Number(el.dataset.play)]; if (!id) return;
      if (S.pick.has(id)) S.pick.delete(id); else S.pick.add(id);
      const on = S.pick.has(id); el.closest('.item').classList.toggle('picked', on); el.setAttribute('aria-checked', String(on));
      return paintPick();
    }
    if (el.dataset.play !== undefined) { mark(S.detail); return playList(S.shown, S.shown[Number(el.dataset.play)]); }
    if (el.dataset.more) { const t = S.byId.get(el.dataset.more); if (t) trackMenu(t); return; }
    if (el.dataset.album !== undefined) { S.detail = { type: 'album', key: el.dataset.album, title: el.dataset.title, artist: el.dataset.artist }; S.limit = PAGE; render(); window.scrollTo(0, 0); return; }
    if (el.dataset.list) { S.detail = { type: 'list', id: el.dataset.list }; S.limit = PAGE; render(); window.scrollTo(0, 0); return; }
    const act = el.dataset.act;
    if (act === 'more') { S.limit += PAGE; render(); }
    else if (act === 'retry') load();
    else if (act === 'add') $('music-input').click();
    else if (act === 'play-all') { mark(S.detail); playList(S.shown, S.shown[0]); }
    else if (act === 'shuffle-all') { mark(S.detail); playList(S.shown, null, true); }
    else if (act === 'front-song') { mark(frontOf); playList(frontIds, frontIds[Number(el.dataset.i)]); }
    else if (act.startsWith('flow-')) flowAct(act);
    else if (act === 'front-play' || act === 'front-shuffle') { mark(frontOf); if (act === 'front-play') playList(frontIds, S.pcOn === false ? frontIds.find((id) => S.saved.has(id)) : frontIds[0]); else playList(frontIds, null, true); }
    else if (act === 'shuffle-library') playList(S.tracks.map((t) => t.id), null, true);
    else if (act === 'go') { if (el.dataset.go === 'top') S.detail = { type: 'auto', key: 'top', title: AUTO.top }; else { S.seg = el.dataset.go; try { localStorage.setItem('lair.music.seg', S.seg); } catch {} } S.limit = PAGE; render(); window.scrollTo(0, 0); }
    else if (act === 'row') { const st = el.closest('.m-row').querySelector('.m-strip'); st.scrollBy({ left: Number(el.dataset.dir) * st.clientWidth * 0.8, behavior: calm() ? 'auto' : 'smooth' }); }
    else if (act === 'save-all') saveTracks(S.shown);
    else if (act === 'keep') {
      const keep = keptLists(); const id = S.detail && S.detail.id; if (!id) return;
      if (keep.has(id)) {
        L.actionSheet('Kept on this phone', [
          { label: 'Stop keeping it up to date', icon: 'x', run: () => { keep.delete(id); setKept(keep); render(); L.showToast('Songs already saved stay on this phone'); } },
          { label: 'Stop, and remove its songs from this phone', icon: 'phone', danger: true, run: () => { keep.delete(id); setKept(keep); unsave([...S.shown]); } },
        ]);
      } else { keep.add(id); setKept(keep); render(); keepUp(); L.showToast('New songs in this playlist will be saved too'); }
    }
    else if (act === 'unsave-all') L.showConfirm('Remove these from this phone?', 'They stay on your PC and in your playlists.', 'Remove').then((ok) => { if (ok) unsave([...S.shown]); });
    else if (act === 'unsave-everything') L.showConfirm('Remove all saved songs from this phone?', 'They stay on your PC and in your playlists. Kept playlists stop being kept.', 'Remove').then((ok) => { if (ok) { setKept(new Set()); unsave([...S.saved]); } });
    else if (act === 'new-list') newList();
    else if (act === 'select') startPick();
    else if (act === 'sort') sortMenu(false);
    else if (act === 'sort-albums') sortMenu(true);
    else if (act === 'add-songs') { const l = S.detail && S.lists.find((x) => x.id === S.detail.id); if (l) pickSongs(l); }
    else if (act === 'import') importLists();
    else if (act === 'cover') { const l = S.detail && S.lists.find((x) => x.id === S.detail.id); if (l) coverMenu(l); }
  });
  $('music-cover').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; sendCover(f); });
  document.addEventListener('load', (e) => { if (e.target && e.target.classList && e.target.classList.contains('m-art')) e.target.classList.add('ld'); }, true); // covers fade in as they arrive
  // a cover that cannot load (PC asleep, not saved) just shows the note icon underneath
  document.addEventListener('error', (e) => { if (e.target && e.target.classList && e.target.classList.contains('m-art')) e.target.remove(); }, true);

  $('pb-open').addEventListener('click', openNow);
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) { // a mouse: the cover leans toward the pointer
    const ov = $('now-playing'); let raf = 0; const lim = (v) => Math.max(-1, Math.min(1, v));
    ov.addEventListener('pointermove', (e) => { if (raf || !leaning()) return; raf = requestAnimationFrame(() => { raf = 0; const box = ov.querySelector('.np') || ov; const r = box.getBoundingClientRect(); leanSet(lim((e.clientX - r.left - r.width / 2) / (r.width / 2)), lim((e.clientY - r.top - r.height * 0.3) / (r.height / 2))); }); });
    ov.addEventListener('pointerleave', () => { if (leaning()) leanSet(0, 0); });
  }
  // Phones (22 Dec 2026): pull Now Playing down to close it (not from inside a list that is scrolled, or a slider)
  { const ov = $('now-playing'); const box = ov.querySelector('.np') || ov; let y0 = null; let x0 = 0; let dy = 0; let drag = false; let t0 = 0;
    const inner = (t) => { for (let n = t; n && n !== ov; n = n.parentElement) if (n.scrollTop > 0) return true; return false; };
    ov.addEventListener('touchstart', (e) => { drag = false; dy = 0; t0 = performance.now(); y0 = e.touches.length > 1 || e.target.closest('input, select, textarea, .np-up') || inner(e.target) ? null : e.touches[0].clientY; if (y0 !== null) x0 = e.touches[0].clientX; }, { passive: true });
    ov.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const d = e.touches[0].clientY - y0; const s = Math.abs(e.touches[0].clientX - x0);
      if (!drag) { if (d > 10 && d > s) { drag = true; box.style.transition = 'none'; y0 += 10; } else { if (d < -6 || s > 14) y0 = null; return; } }
      dy = Math.max(0, e.touches[0].clientY - y0); box.style.transform = `translate3d(0, ${dy}px, 0)`; box.style.opacity = String(Math.max(0.4, 1 - dy / 500)); e.preventDefault();
    }, { passive: false });
    const end = () => {
      if (y0 === null || !drag) { y0 = null; return; }
      y0 = null; drag = false;
      const shut = dy > 110 || (dy > 40 && performance.now() - t0 < 260);
      box.style.transition = 'transform .24s ease-out, opacity .24s';
      if (shut) { box.style.transform = 'translate3d(0, 100%, 0)'; box.style.opacity = '0'; setTimeout(() => { closeNow(); setTimeout(() => { box.style.transition = 'none'; box.style.transform = ''; box.style.opacity = ''; setTimeout(() => { box.style.transition = ''; }, 30); }, 200); }, 200); }
      else { box.style.transform = ''; box.style.opacity = ''; setTimeout(() => { box.style.transition = ''; }, 260); }
    };
    ov.addEventListener('touchend', end, { passive: true }); ov.addEventListener('touchcancel', end, { passive: true });
  }
  // Phones (24 Dec 2026): swipe the big cover sideways for the next song or the one before. The cover follows the finger
  // and the neighbour's cover comes in beside it; let go past a quarter of the way, or flick, and it takes its place.
  { const pic = $('np-art'); const box = pic.closest('.np'); let x0 = 0; let y0 = 0; let on = false; let side = false; let dx = 0; let t0 = 0; let w = 0; let ghost = null; let ghostDir = 0; let busy = false;
    const beside = (d) => S.byId.get(d > 0 ? (S.pos + 1 < S.queue.length ? S.queue[S.pos + 1] : S.queue.length > 1 ? S.queue[0] : '') : S.pos > 0 ? S.queue[S.pos - 1] : '') || null;
    const peek = (d) => { // the neighbour's cover, a copy of the cover's own box laid over the same spot
      if (ghostDir === d) return; ghost?.remove(); ghost = null; ghostDir = d;
      const t = beside(d); if (!t) return;
      const url = coverUrl(t);
      ghost = document.createElement('div'); ghost.className = 'np-art np-peek'; ghost.setAttribute('aria-hidden', 'true');
      ghost.innerHTML = (url ? `<img class="m-art" src="${L.esc(url)}" alt="">` : '') + L.icon('music');
      ghost.style.cssText = `position:absolute;margin:0;left:${pic.offsetLeft}px;top:${pic.offsetTop}px;width:${pic.offsetWidth}px;height:${pic.offsetHeight}px`;
      box.appendChild(ghost);
    };
    const place = (x, glide) => {
      const tr = glide ? 'translate .24s cubic-bezier(.2, .8, .2, 1)' : 'none';
      pic.style.transition = tr; pic.style.translate = x ? `${x.toFixed(1)}px 0` : '';
      if (ghost) { ghost.style.transition = tr; ghost.style.translate = `${(x + ghostDir * (w + 28)).toFixed(1)}px 0`; }
    };
    const rest = () => { pic.style.transition = ''; pic.style.translate = ''; ghost?.remove(); ghost = null; ghostDir = 0; busy = false; };
    pic.addEventListener('touchstart', (e) => { on = !busy && e.touches.length === 1 && !!current(); side = false; dx = 0; if (on) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = performance.now(); w = pic.offsetWidth; } }, { passive: true });
    pic.addEventListener('touchmove', (e) => {
      if (!on) return;
      dx = e.touches[0].clientX - x0; const dy = e.touches[0].clientY - y0;
      if (!side) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) { side = true; x0 += dx > 0 ? 10 : -10; dx = e.touches[0].clientX - x0; } else { if (Math.abs(dy) > 12) on = false; return; } }
      e.stopPropagation();                                              // not also a pull down to close
      const d = dx < 0 ? 1 : -1; peek(d);
      place(ghost ? dx : dx * 0.28, false);                             // nothing that way: it gives a little and no more
    }, { passive: true });
    const end = () => {
      if (!on || !side) { on = false; return; }
      on = false;
      const go = !!ghost && (Math.abs(dx) > w * 0.25 || (Math.abs(dx) > 28 && performance.now() - t0 < 260));
      if (!go) { const g = ghost; place(0, true); if (g) g.style.translate = `${(ghostDir * (w + 28)).toFixed(1)}px 0`; busy = true; setTimeout(rest, 260); return; }
      const d = ghostDir; busy = true; L.haptic?.('pick');
      pic.style.transition = ghost.style.transition = 'translate .24s cubic-bezier(.2, .8, .2, 1)';
      pic.style.translate = `${(-d * (w + 28)).toFixed(1)}px 0`; ghost.style.translate = '0px 0';
      setTimeout(() => {
        if (d > 0) next(); else prevSong();
        pic.style.transition = 'none'; pic.style.translate = '';        // the new cover is in the box now, under the copy
        const g = ghost; ghost = null; ghostDir = 0;
        const off = () => { g?.remove(); pic.style.transition = ''; busy = false; };
        const img = pic.querySelector('img.m-art');
        if (img && !img.complete) { img.addEventListener('load', off, { once: true }); img.addEventListener('error', off, { once: true }); setTimeout(off, 700); } else requestAnimationFrame(off);
      }, 250);
    };
    pic.addEventListener('touchend', end, { passive: true }); pic.addEventListener('touchcancel', () => { if (on && side) { on = false; place(0, true); busy = true; setTimeout(rest, 260); } on = false; }, { passive: true });
  }
  // A playlist's songs carried into a new order: press and hold on a touch screen, plain dragging with a mouse
  { const body = $('music-body'); let timer = 0; let hx = 0; let hy = 0;
    const rowAt = (e) => (canSort() && !e.target.closest('.item-more') ? e.target.closest('.m-sortable > .item') : null);
    body.addEventListener('touchstart', (e) => { clearTimeout(timer); timer = 0; const r = e.touches.length === 1 ? rowAt(e) : null; if (!r) return; hx = e.touches[0].clientX; hy = e.touches[0].clientY; timer = setTimeout(() => { timer = 0; sortStart(r, hy); }, 380); }, { passive: true });
    body.addEventListener('touchmove', (e) => {
      if (sorting) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); sortMove(e.touches[0].clientY); return; }
      if (timer && (Math.abs(e.touches[0].clientX - hx) > 8 || Math.abs(e.touches[0].clientY - hy) > 8)) { clearTimeout(timer); timer = 0; }
    }, { passive: false });
    body.addEventListener('touchend', (e) => { clearTimeout(timer); timer = 0; if (sorting) { if (e.cancelable) e.preventDefault(); sortEnd(true); } });
    body.addEventListener('touchcancel', () => { clearTimeout(timer); timer = 0; sortEnd(false); });
    body.addEventListener('contextmenu', (e) => { if (sorting || (e.pointerType === 'touch' && rowAt(e))) e.preventDefault(); });
    body.addEventListener('dragstart', (e) => { if (rowAt(e)) e.preventDefault(); });
    body.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return; const r = rowAt(e); if (!r) return;
      const y1 = e.clientY; let moved = false;
      const move = (m) => { if (!moved && Math.abs(m.clientY - y1) > 6) { moved = true; sortStart(r, y1); } if (moved) { m.preventDefault(); sortMove(m.clientY); } };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        if (!moved) return;
        const eat = (c) => { c.stopPropagation(); c.preventDefault(); }; body.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => body.removeEventListener('click', eat, { capture: true }), 300); // the click a drag ends in
        sortEnd(true); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  // Phones (22 Dec 2026): swipe the small player sideways for the next or the song before, up for Now Playing
  { const bar = $('player-bar'); const main = $('pb-open'); let x0 = 0; let y0 = 0; let on = false; let dx = 0; let dy = 0; let side = false;
    bar.addEventListener('touchstart', (e) => { on = e.touches.length === 1 && !e.target.closest('.pb-btn'); dx = dy = 0; side = false; if (on) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; main.style.transition = 'none'; } }, { passive: true });
    bar.addEventListener('touchmove', (e) => { if (!on || closing) return; dx = e.touches[0].clientX - x0; dy = e.touches[0].clientY - y0; if (!side && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) side = true; if (side) { main.style.transform = `translate3d(${Math.round(dx * 0.6)}px, 0, 0)`; main.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 260)); } else { bar.style.transition = 'none'; bar.style.translate = dy > 6 ? `0 ${Math.round(dy - 6)}px` : ''; bar.style.opacity = dy > 6 ? String(Math.max(0.3, 1 - dy / 120)) : ''; } }, { passive: true });
    const end = () => {
      if (!on) return; on = false;
      main.style.transition = 'transform .22s ease-out, opacity .22s'; main.style.transform = ''; main.style.opacity = '';
      const did = side && Math.abs(dx) > 56 ? (dx < 0 ? 'next' : 'prev') : !side && dy < -34 && Math.abs(dy) > Math.abs(dx) ? 'up' : !side && dy > 34 && dy > Math.abs(dx) ? 'down' : '';
      if (did !== 'down') { bar.style.transition = bar.style.translate ? 'translate .22s ease-out, opacity .22s' : ''; bar.style.translate = bar.style.opacity = ''; setTimeout(() => { if (!closing && !on) bar.style.transition = ''; }, 240); }
      if (!did) return;
      const eat = (e) => { e.stopPropagation(); e.preventDefault(); }; bar.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => bar.removeEventListener('click', eat, { capture: true }), 400); // the tap a swipe may end in
      if (did === 'next') next(); else if (did === 'prev') prevSong(); else if (did === 'down') closePlayer(); else openNow();
      L.tick?.();
    };
    bar.addEventListener('touchend', end, { passive: true }); bar.addEventListener('touchcancel', () => { on = false; main.style.transform = ''; main.style.opacity = ''; if (!closing) bar.style.transition = bar.style.translate = bar.style.opacity = ''; }, { passive: true });
  }
  if (RM.on) lineBind();
  $('pb-play').addEventListener('click', toggle);
  $('pb-next').addEventListener('click', () => next());
  $('pb-close').addEventListener('click', closePlayer);
  $('np-play').addEventListener('click', toggle);
  $('np-next').addEventListener('click', () => next());
  $('np-prev').addEventListener('click', prev);
  $('np-shuffle').addEventListener('click', () => setShuffle(!S.shuffle));
  $('np-repeat').addEventListener('click', () => { S.repeat = !S.repeat; S.ownLoop = false; paintNow(); rememberPlace(true); });
  $('np-close').addEventListener('click', closeNow);
  $('np-queue').addEventListener('click', upOpen); upBind();
  $('np-sleep').addEventListener('click', sleepMenu);
  $('now-playing').addEventListener('click', (e) => { if (e.target.id === 'now-playing') closeNow(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('now-playing').classList.contains('active') && !document.querySelector('#sheet.active, #confirm-modal.active, #prompt-modal.active')) { if (upIsOpen()) upClose(); else closeNow(); } });
  const seek = $('np-seek');
  seek.addEventListener('input', () => { seeking = true; paintTime(); });
  seek.addEventListener('change', () => { const dur = Number.isFinite(audio.duration) ? audio.duration : 0; if (dur) audio.currentTime = (dur * seek.value) / 1000; seeking = false; });

  // after songs are uploaded from here, look at the folder again
  new MutationObserver(() => { if (uploading && $('upload-queue').hidden) { uploading = false; load(true); } }).observe($('upload-queue'), { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('online', () => { if (visible() && S.pcOn === false) load(); });
}
let uploading = false;

export async function init(helpers) {
  L = helpers; carry();
  const waiting = readStore(PEND, []); pending = Array.isArray(waiting) ? waiting.filter((x) => x && typeof x.id === 'string') : [];
  bind();
  try { const p = localStorage.getItem(PASS_KEY); if (p && !S.pass && passGood(p)) S.pass = p; } catch {}
  render(); // the page's shape, before anything is read
  // What is saved on this phone, the last list kept here and the PC are all asked at the same moment (they used to wait
  // for each other). The kept list shows at once; covers the device holds come with it, the rest with the PC's answer.
  savedKnown = false; savedReady = readSaved().then(() => { savedKnown = true; });
  const pc = load();
  if (!S.loaded) { const old = await recall(); if (old && !S.loaded) { apply(old); render(); } }
  await savedReady; if (drewBlind && S.saved.size) render(); // the saved marks, if the list was drawn before they were known
  await pc;
}
// Search everything plays songs it found: the one tapped first, then the rest of what it found
export async function playFound(ids, startId) {
  if (!S.byId.has(startId) && !loading) await load();
  else if (loading) await loading;
  if (!S.byId.has(startId)) return L.showToast(S.pcOn === false ? asleepWords() : 'That song is not in the library any more.', 'error');
  playList(ids, startId);
}
// The iPhone's widget of covers names an album by one of its songs
export async function openAlbum(id) {
  if (!S.byId.has(id) && !loading) await load(); else if (loading) await loading;
  const t = S.byId.get(id); if (!t) return L.showToast(S.pcOn === false ? asleepWords() : 'That album is not in the library any more.', 'error');
  S.detail = { type: 'album', key: albumKey(t), title: t.album, artist: t.aa || t.artist || '' }; S.limit = PAGE; noteJump(S.detail); render(); window.scrollTo(0, 0);
}
// Home's Resume music: carry on with the last song, where it stopped, with what was lined up after it
export async function resume(fresh = false) { // fresh: what another window was playing last, not this one's own song
  if (current() && !fresh) { toggle(); return true; }
  const last = readStore(lastKey(), null);
  if (!last || !Array.isArray(last.queue)) return false;
  if (loading) await loading;
  const q = last.queue.filter((id) => typeof id === 'string' && S.byId.has(id));
  if (!q.length) { L.showToast(S.pcOn === false ? asleepWords() : 'That song is not in the library any more.', 'error'); return false; }
  S.queue = q; S.source = [...q]; S.shuffle = !!last.shuffle; if ('repeat' in last) { S.repeat = !!last.repeat; S.ownLoop = !!last.own; S.from = String(last.from || ''); }
  const pos = Math.max(0, q.indexOf(last.id));
  resumeAt = q[pos] === last.id && Number(last.t) ? { id: last.id, t: Number(last.t) } : null;
  await playAt(pos);
  return true;
}
// The song moves to another window (js/windows.js): this player steps aside. Says whether it was playing.
export function putAway() {
  if (!current()) return false;
  const was = !audio.paused; wantPlay = false; rememberPlace(true); audio.pause();
  S.queue = []; S.source = []; S.pos = -1; audio.removeAttribute('src'); audio.load(); paintNow();
  window.dispatchEvent(new CustomEvent('lair-music', { detail: null }));
  return was;
}
export const close = () => closePlayer(); // the cross on Home's song
export function nextSong() { if (current()) next(); }
// a song the PC just saved from a link: look at the folder again
export function reload() { if (!loading) load(true); }
// a playlist opened from elsewhere (a download that became one)
export async function openList(id) { if (loading) await loading; if (!S.lists.some((l) => l.id === id)) await load(true); if (!S.lists.some((l) => l.id === id)) return; S.detail = { type: 'list', id }; S.limit = PAGE; render(); window.scrollTo(0, 0); }
// lair.js calls this each time Music is opened again
export function shown() {
  render();
  if (!loading && (S.pcOn === false || S.scanning || Date.now() - S.passAt > 5 * 60_000)) load();
}
