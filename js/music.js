// Music in The Lair. The songs live on the home PC (lair-server/music.js); this is the library,
// playlists, the player, and "Save on this phone" for listening with the PC off or with no signal.
//
// Saved songs are kept by the browser on this device (Cache Storage, "lair-music-v1"), together
// with the last library list, so Music still opens and plays when the PC cannot be reached.
// Loaded by lair.js the first time Music is opened; lair.js hands over its helpers in init().

const CACHE = 'lair-music-v1';
const KEY = { lib: '/_music/library', track: (id) => `/_music/track/${id}`, cover: (k) => `/_music/cover/${k}` };
const PASS_FRESH_MS = 10 * 3600_000; // links to songs and covers are refreshed well before they run out
const PAGE = 300;                    // rows drawn at a time

let L; // helpers from lair.js: $, esc, icon, api, postJSON, fetchWithAuth, PC, showToast, showConfirm, askText, openSheet, closeSheet, actionSheet, openView, queueUploads, fmtBytes
const canSave = typeof caches !== 'undefined';

const S = {
  tracks: [], byId: new Map(), lists: [], pass: '', passAt: 0,
  pcOn: null, problem: '', scanning: null, loaded: false,
  saved: new Set(),
  seg: 'songs', detail: null, query: '', limit: PAGE, shown: [],
  source: [], queue: [], pos: -1, shuffle: false, repeat: false,
  pick: null, // songs ticked in Select mode (a Set), or null
};
const dl = { queue: [], active: false, done: 0, failed: 0, total: 0, stop: false };

// ---------- small helpers ----------
const fmtDur = (s) => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return `${m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const byText = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const artistOf = (t) => t.artist || 'Unknown artist';
const albumKey = (t) => `${(t.aa || t.artist || '').toLowerCase()}|${(t.album || '').toLowerCase()}`;
// a cover kept on this phone is shown from the phone; otherwise it comes from the PC, when the PC is on
const kept = new Map(); // cover key -> local address
const coverUrl = (t) => (!t || !t.art ? '' : kept.get(t.art) || (S.pcOn ? `${L.PC}/api/music/cover?k=${t.art}&t=${encodeURIComponent(S.pass)}` : ''));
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
  const want = S.lists.filter((l) => keep.has(l.id)).flatMap((l) => l.tracks).filter((id) => S.byId.has(id) && !S.saved.has(id));
  if (want.length) saveTracks([...new Set(want)]);
}
const store = async () => caches.open(CACHE);

// ---------- loading the library ----------
function apply(data) {
  S.tracks = Array.isArray(data.tracks) ? data.tracks : [];
  S.byId = new Map(S.tracks.map((t) => [t.id, t]));
  S.lists = Array.isArray(data.lists) ? data.lists : [];
  S.scanning = data.scanning || null;
  if (data.pass) { S.pass = data.pass; S.passAt = Date.now(); }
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
  try { await (await store()).put(KEY.lib, new Response(JSON.stringify({ tracks: data.tracks, lists: data.lists }), { headers: { 'Content-Type': 'application/json' } })); } catch {}
}
async function recall() {
  if (!canSave) return null;
  try { const r = await (await store()).match(KEY.lib); return r ? await r.json() : null; } catch { return null; }
}

let loading = null; let pollTimer = null;
function load(fresh = false) {
  if (loading) return loading;
  loading = (async () => {
    try {
      const data = await L.api(`/api/music/library${fresh ? '?fresh=1' : ''}`);
      apply(data); S.pcOn = true; S.problem = '';
      remember(data); keepUp();
      clearTimeout(pollTimer);
      if (data.scanning && visible()) pollTimer = setTimeout(() => load(), 3000);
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
  let items = S.seg === 'saved' ? S.tracks.filter((t) => S.saved.has(t.id)) : [...S.tracks];
  const q = S.query;
  if (q) items = items.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  return items.sort((a, b) => byText(a.title, b.title) || byText(a.artist, b.artist));
}

function art(t, cls = 'thumb') {
  const url = coverUrl(t);
  return `<span class="${cls}">${url ? `<img class="m-art" src="${L.esc(url)}" alt="" loading="lazy" decoding="async">` : ''}${L.icon('music')}</span>`;
}
function row(t, i) {
  const playing = current() && current().id === t.id;
  const off = S.pcOn === false && !S.saved.has(t.id);
  const meta = [artistOf(t), t.dur ? fmtDur(t.dur) : ''].filter(Boolean).join(' · ');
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
function rows(items) {
  S.shown = items.map((t) => t.id);
  if (!items.length) return '';
  const part = items.slice(0, S.limit);
  return `<div class="drive list m-list">${part.map(row).join('')}</div>${items.length > part.length ? `<button class="btn btn-block m-more" data-act="more">Show ${Math.min(PAGE, items.length - part.length)} more</button>` : ''}`;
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

function render() {
  if (!L || !visible()) return;
  const $ = L.$; const d = S.detail;
  const list = d && d.type === 'list' ? S.lists.find((x) => x.id === d.id) : null;
  if (d && d.type === 'list' && !list) { S.detail = null; return render(); }
  $('music-title').textContent = d ? (list ? list.name : d.title) : 'Music';
  $('music-seg').hidden = !!d;
  $('music-menu').hidden = !list || !!L.lookOnly;
  $('music-add').hidden = !!d || !!L.lookOnly;
  $('music-add').disabled = S.pcOn === false;
  $('music-search-box').hidden = !!d || (S.seg !== 'songs' && S.seg !== 'saved') || !S.tracks.length;
  document.querySelectorAll('#music-seg .seg').forEach((b) => { const on = b.dataset.seg === S.seg; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  const body = $('music-body'); const sub = $('music-sub');

  if (!S.loaded) { sub.textContent = ''; body.innerHTML = '<p class="ph-empty">Loading…</p>'; return; }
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
    sub.textContent = d.type === 'album' ? `${d.artist} · ${plural(items.length, 'song')}` : plural(items.length, 'song');
    body.innerHTML = note + (items.length ? actions(items) + rows(items) : empty('list', 'blue', 'Nothing here yet', d.type === 'list' && canEditLists() ? 'Pick songs from your library to put in it.' : 'Open Songs, tap ⋯ next to a song and choose Add to playlist.', d.type === 'list' && canEditLists() ? `<button class="btn btn-primary" data-act="add-songs">${L.icon('plus')}Add songs</button>` : ''));
    return;
  }
  if (S.seg === 'songs' || S.seg === 'saved') {
    const items = listFor();
    if (S.seg === 'saved') {
      const all = S.tracks.filter((t) => S.saved.has(t.id));
      sub.textContent = all.length ? `${plural(all.length, 'song')} · ${L.fmtBytes(all.reduce((n, t) => n + (t.size || 0), 0))} on this phone` : '';
      body.innerHTML = note + (all.length
        ? actions(items, '<button class="btn danger-text" data-act="unsave-everything">Remove all</button>') + (rows(items) || '<p class="ph-empty">No saved song matches.</p>')
        : empty('phone', 'teal', 'Nothing saved yet', canSave ? 'Open a playlist or an album and choose Save on this phone. Saved songs play with the PC off, and with no signal.' : 'This browser cannot keep songs for offline.'));
    } else {
      sub.textContent = `${plural(S.tracks.length, 'song')}${reading}`;
      body.innerHTML = note + (items.length ? `<div class="m-actions"><button class="btn" data-act="select">${L.icon('check')}Select</button></div>` : '') + (rows(items) || '<p class="ph-empty">No song matches.</p>');
    }
    return;
  }
  if (S.seg === 'albums') {
    const groups = new Map();
    for (const t of S.tracks) { const k = albumKey(t); if (!groups.has(k)) groups.set(k, { key: k, title: t.album || 'Other songs', artist: t.aa || t.artist || 'Various', cover: t, n: 0 }); const g = groups.get(k); g.n++; if (!g.cover.art && t.art) g.cover = t; }
    const albums = [...groups.values()].sort((a, b) => byText(a.title, b.title));
    sub.textContent = plural(albums.length, 'album');
    S.shown = [];
    body.innerHTML = note + `<div class="albums">${albums.map((a) => `<button class="album" data-album="${L.esc(a.key)}" data-title="${L.esc(a.title)}" data-artist="${L.esc(a.artist)}">${art(a.cover, 'album-cover')}<span class="album-name">${L.esc(a.title)}</span><span class="album-count">${L.esc(a.artist)} · ${a.n}</span></button>`).join('')}</div>`;
    return;
  }
  // playlists
  sub.textContent = S.lists.length ? plural(S.lists.length, 'playlist') : '';
  S.shown = [];
  const lists = [...S.lists].sort((a, b) => byText(a.name, b.name)); const keep = keptLists();
  body.innerHTML = note + (L.lookOnly ? '' : `<div class="m-actions"><button class="btn btn-primary" data-act="new-list"${asleep ? ' disabled' : ''}>${L.icon('plus')}New playlist</button><button class="btn" data-act="import"${asleep ? ' disabled' : ''}>${L.icon('upload')}Import</button></div>`)
    + (lists.length ? `<div class="drive list m-list">${lists.map((l) => {
      const have = l.tracks.filter((id) => S.byId.has(id)); const saved = have.filter((id) => S.saved.has(id)).length;
      const isKept = keep.has(l.id);
      return `<div class="item"><button class="item-main" data-list="${L.esc(l.id)}"><span class="thumb m-listicon">${L.icon('list')}</span><span class="item-text"><span class="item-name">${L.esc(l.name)}</span><span class="item-meta">${isKept ? `<span class="m-saved" title="Kept on this phone">${L.icon('check')}</span>` : ''}${plural(have.length, 'song')}${isKept ? ' · kept on this phone' : saved ? ` · ${saved} on this phone` : ''}</span></span></button><span class="item-more">${L.icon('chev')}</span></div>`;
    }).join('')}</div>` : empty('list', 'blue', 'No playlists yet', 'Make one, then add songs to it from Songs.'));
}

// ---------- the player ----------
const audio = new Audio();
audio.preload = 'auto';
let blobUrl = null;
let wantPlay = false;
const ASLEEP = 'Your PC is asleep. Only songs saved on this phone play right now.';

async function playAt(pos) {
  const t = S.byId.get(S.queue[pos]);
  if (!t) return;
  S.pos = pos; wantPlay = true;
  paintNow(); markPlaying();
  let src = '';
  if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  if (S.saved.has(t.id)) {
    try { const r = await (await store()).match(KEY.track(t.id)); if (r) { blobUrl = URL.createObjectURL(await r.blob()); src = blobUrl; } } catch {}
  }
  if (!src) {
    await freshPass();
    if (S.pcOn === false) {
      // the PC went to sleep: carry on with the next song that is on this phone, if there is one
      const later = S.queue.findIndex((id, i) => i > pos && S.saved.has(id));
      if (later >= 0) return playAt(later);
      wantPlay = false; audio.pause(); audio.removeAttribute('src'); audio.load(); paintNow();
      return L.showToast(ASLEEP, 'error');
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
    if (startId && !S.saved.has(startId)) return L.showToast(ASLEEP, 'error');
    have = have.filter((id) => S.saved.has(id));
    if (!have.length) return L.showToast(ASLEEP, 'error');
  }
  if (!have.length) return;
  S.source = have; S.shuffle = shuffle;
  if (shuffle) { S.queue = mix(have); if (startId) { S.queue = [startId, ...S.queue.filter((id) => id !== startId)]; } playAt(0); }
  else { S.queue = [...have]; playAt(Math.max(0, have.indexOf(startId))); }
}
function mix(ids) { const a = [...ids]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function next(auto = false) {
  if (S.pos + 1 < S.queue.length) return playAt(S.pos + 1);
  if (S.repeat || !auto) return playAt(0);
  wantPlay = false; paintNow();
}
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

audio.addEventListener('ended', () => next(true));
audio.addEventListener('play', paintNow);
audio.addEventListener('pause', paintNow);
audio.addEventListener('timeupdate', paintTime);
audio.addEventListener('loadedmetadata', () => { paintTime(); positionState(); });
audio.addEventListener('seeked', positionState);
audio.addEventListener('error', () => {
  if (!audio.getAttribute('src') || !wantPlay) return;
  wantPlay = false; paintNow();
  L.showToast(navigator.onLine === false ? 'No connection. Songs saved on this phone still play.' : 'That song could not be played. Is the PC on?', 'error');
  if (S.pcOn) load(); // the PC may have gone to sleep: find out, so the list shows it
});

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

function paintNow() {
  if (!L) return;
  const $ = L.$; const t = current();
  const bar = $('player-bar');
  bar.hidden = !t; document.body.classList.toggle('has-player', !!t);
  if (!t) { closeNow(); return; }
  const playing = !audio.paused || (wantPlay && audio.readyState < 3);
  const url = coverUrl(t);
  const pic = url ? `<img class="m-art" src="${L.esc(url)}" alt="">` : '';
  if ($('pb-art').dataset.id !== t.id) { $('pb-art').dataset.id = t.id; $('pb-art').innerHTML = pic + L.icon('music'); $('np-art').innerHTML = pic + L.icon('music'); }
  $('pb-title').textContent = $('np-title').textContent = t.title;
  $('pb-artist').textContent = $('np-artist').textContent = artistOf(t);
  $('np-album').textContent = [t.album, S.saved.has(t.id) ? 'on this phone' : ''].filter(Boolean).join(' · ');
  for (const id of ['pb-play', 'np-play']) { $(id).innerHTML = playing ? L.icon('pause') : L.icon('playf', 'fill'); $(id).setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
  $('np-shuffle').classList.toggle('on', S.shuffle); $('np-shuffle').setAttribute('aria-pressed', String(S.shuffle));
  $('np-repeat').classList.toggle('on', S.repeat); $('np-repeat').setAttribute('aria-pressed', String(S.repeat));
  $('np-count').textContent = `${S.pos + 1} of ${S.queue.length}`;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  paintTime();
}
let seeking = false;
function paintTime() {
  if (!L) return;
  const $ = L.$; const t = current(); if (!t) return;
  const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (t.dur || 0);
  const cur = audio.currentTime || 0;
  $('pb-fill').style.width = `${dur ? Math.min(100, (cur / dur) * 100) : 0}%`;
  if (!$('now-playing').classList.contains('active')) return;
  if (!seeking) $('np-seek').value = dur ? Math.round((cur / dur) * 1000) : 0;
  $('np-cur').textContent = fmtDur(seeking ? (dur * $('np-seek').value) / 1000 : cur);
  $('np-dur').textContent = fmtDur(dur);
}
function markPlaying() {
  const id = S.queue[S.pos];
  document.querySelectorAll('#music-body .item.playing').forEach((el) => el.classList.remove('playing'));
  const i = S.shown.indexOf(id);
  if (i >= 0) document.querySelector(`#music-body [data-play="${i}"]`)?.closest('.item')?.classList.add('playing');
}
function openNow() { const el = L.$('now-playing'); el.classList.add('active'); el.setAttribute('aria-hidden', 'false'); paintTime(); }
function closeNow() { const el = L.$('now-playing'); el.classList.remove('active'); el.setAttribute('aria-hidden', 'true'); }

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
  for (const r of await cache.keys()) { const p = new URL(r.url).pathname; const k = p.split('/').pop(); if (p.startsWith('/_music/cover/') && !used.has(k)) { await cache.delete(r).catch(() => {}); if (kept.has(k)) { URL.revokeObjectURL(kept.get(k)); kept.delete(k); } } }
  render(); paintNow();
}

// ---------- playlists ----------
async function listCall(method, path, body) {
  const data = await L.api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (Array.isArray(data.lists)) { S.lists = data.lists; remember({ tracks: S.tracks, lists: S.lists }); }
  return data;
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
      const l = S.lists.find((x) => x.id === S.detail.id); if (!l) return endPick();
      if (!(await L.showConfirm(`Remove ${plural(ids.length, 'song')} from ${l.name}?`, 'They stay in your library and on this phone.', 'Remove'))) return;
      const gone = new Set(ids);
      try { await listCall('PUT', `/api/music/lists/${l.id}`, { tracks: l.tracks.filter((id) => !gone.has(id)) }); L.showToast(`${plural(ids.length, 'song')} removed`, 'success'); endPick(); } catch (err) { pcNeeded(err); }
    }
  });
}
async function changeList(list, tracks) {
  try { await listCall('PUT', `/api/music/lists/${list.id}`, { tracks }); render(); } catch (e) { pcNeeded(e); }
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
  if (S.shown.includes(t.id)) a.push({ label: 'Select several songs', icon: 'check', run: () => { startPick(); S.pick.add(t.id); render(); paintPick(); } });
  if (S.pcOn !== false && !L.lookOnly) a.push({ label: 'Add to playlist', icon: 'list', run: () => addToList(t.id) });
  if (canSave) a.push(S.saved.has(t.id)
    ? { label: 'Remove from this phone', icon: 'phone', run: () => unsave([t.id]) }
    : { label: 'Save on this phone', icon: 'save', run: () => (S.pcOn === false ? L.showToast('Your PC needs to be on to save songs.', 'error') : saveTracks([t.id])) });
  if (list && S.pcOn !== false && !L.lookOnly) {
    const i = list.tracks.indexOf(t.id);
    const moved = (to) => { const x = [...list.tracks]; x.splice(i, 1); x.splice(to, 0, t.id); return x; };
    if (i > 0) a.push({ label: 'Move up', icon: 'up', run: () => changeList(list, moved(i - 1)) });
    if (i >= 0 && i < list.tracks.length - 1) a.push({ label: 'Move down', icon: 'down', run: () => changeList(list, moved(i + 1)) });
    a.push({ label: 'Remove from this playlist', icon: 'x', danger: true, run: () => changeList(list, list.tracks.filter((id) => id !== t.id)) });
  }
  L.actionSheet(t.title, a);
}

// ---------- wiring ----------
function bind() {
  const $ = L.$;
  pickBar();
  $('music-back').addEventListener('click', () => { if (S.pick) return endPick(); if (S.detail) { S.detail = null; S.limit = PAGE; render(); window.scrollTo(0, 0); } else L.openView('home'); });
  $('music-menu').addEventListener('click', () => { const l = S.detail && S.lists.find((x) => x.id === S.detail.id); if (l) listMenu(l); });
  $('music-add').addEventListener('click', () => $('music-input').click());
  $('music-input').addEventListener('change', (e) => {
    const files = [...e.target.files].filter((f) => /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(f.name)); const all = e.target.files.length; e.target.value = '';
    if (!files.length) { if (all) L.showToast('Those are not songs. Choose MP3, M4A, FLAC, OGG, OPUS or WAV files.', 'error'); return; }
    uploading = true; L.queueUploads(files, 'Music');
  });
  $('music-seg').addEventListener('click', (e) => { const b = e.target.closest('.seg'); if (!b) return; if (S.pick) { S.pick = null; document.body.classList.remove('m-picking'); paintPick(); } S.seg = b.dataset.seg; S.limit = PAGE; render(); });
  $('music-search').addEventListener('input', (e) => { S.query = e.target.value.trim().toLowerCase(); S.limit = PAGE; render(); });
  $('music-status-stop').addEventListener('click', () => { dl.stop = true; });

  $('music-body').addEventListener('click', (e) => {
    const el = e.target.closest('[data-play],[data-more],[data-album],[data-list],[data-act]'); if (!el) return;
    if (el.dataset.play !== undefined && S.pick) { // Select: tap toggles the tick
      const id = S.shown[Number(el.dataset.play)]; if (!id) return;
      if (S.pick.has(id)) S.pick.delete(id); else S.pick.add(id);
      const on = S.pick.has(id); el.closest('.item').classList.toggle('picked', on); el.setAttribute('aria-checked', String(on));
      return paintPick();
    }
    if (el.dataset.play !== undefined) return playList(S.shown, S.shown[Number(el.dataset.play)]);
    if (el.dataset.more) { const t = S.byId.get(el.dataset.more); if (t) trackMenu(t); return; }
    if (el.dataset.album !== undefined) { S.detail = { type: 'album', key: el.dataset.album, title: el.dataset.title, artist: el.dataset.artist }; S.limit = PAGE; render(); window.scrollTo(0, 0); return; }
    if (el.dataset.list) { S.detail = { type: 'list', id: el.dataset.list }; S.limit = PAGE; render(); window.scrollTo(0, 0); return; }
    const act = el.dataset.act;
    if (act === 'more') { S.limit += PAGE; render(); }
    else if (act === 'retry') load();
    else if (act === 'add') $('music-input').click();
    else if (act === 'play-all') playList(S.shown, S.shown[0]);
    else if (act === 'shuffle-all') playList(S.shown, null, true);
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
    else if (act === 'add-songs') { const l = S.detail && S.lists.find((x) => x.id === S.detail.id); if (l) pickSongs(l); }
    else if (act === 'import') importLists();
  });
  // a cover that cannot load (PC asleep, not saved) just shows the note icon underneath
  document.addEventListener('error', (e) => { if (e.target && e.target.classList && e.target.classList.contains('m-art')) e.target.remove(); }, true);

  $('pb-open').addEventListener('click', openNow);
  $('pb-play').addEventListener('click', toggle);
  $('pb-next').addEventListener('click', () => next());
  $('np-play').addEventListener('click', toggle);
  $('np-next').addEventListener('click', () => next());
  $('np-prev').addEventListener('click', prev);
  $('np-shuffle').addEventListener('click', () => setShuffle(!S.shuffle));
  $('np-repeat').addEventListener('click', () => { S.repeat = !S.repeat; paintNow(); });
  $('np-close').addEventListener('click', closeNow);
  $('now-playing').addEventListener('click', (e) => { if (e.target.id === 'now-playing') closeNow(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('now-playing').classList.contains('active') && !document.querySelector('#sheet.active, #confirm-modal.active, #prompt-modal.active')) closeNow(); });
  const seek = $('np-seek');
  seek.addEventListener('input', () => { seeking = true; paintTime(); });
  seek.addEventListener('change', () => { const dur = Number.isFinite(audio.duration) ? audio.duration : 0; if (dur) audio.currentTime = (dur * seek.value) / 1000; seeking = false; });

  // after songs are uploaded from here, look at the folder again
  new MutationObserver(() => { if (uploading && $('upload-queue').hidden) { uploading = false; load(true); } }).observe($('upload-queue'), { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('online', () => { if (visible() && S.pcOn === false) load(); });
}
let uploading = false;

export async function init(helpers) {
  L = helpers;
  bind();
  await readSaved();
  render();
  await load();
}
// lair.js calls this each time Music is opened again
export function shown() {
  render();
  if (!loading && (S.pcOn === false || S.scanning || Date.now() - S.passAt > 5 * 60_000)) load();
}
