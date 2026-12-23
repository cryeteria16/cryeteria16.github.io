// Import playlists from Spotify, YouTube Music, Apple Music and others into The Lair's Music.
// Nothing is downloaded from anywhere: each song in the file is matched against the songs the owner already
// owns on the owner's PC, and the ones the owner doesn't have are listed so the owner knows what's missing.
// Loaded by music.js only when Import is tapped.
//
// Files it understands:
//   - Spotify account data (Settings › Privacy › Download your data): Playlist1.json, YourLibrary.json
//   - CSV from Exportify, TuneMyMusic, Soundiiz and the like (title and artist columns, optional playlist column)
//   - Apple Music / iTunes "Export playlist" text (tab-separated, Name and Artist columns)
//   - plain text, one song per line: "Artist - Song", "Song - Artist" or "Song by Artist"

// ---------- reading the files ----------
function csvRows(text) {
  const sep = (text.split('\n', 1)[0].match(/\t/g) || []).length > (text.split('\n', 1)[0].match(/,/g) || []).length ? '\t'
    : (text.split('\n', 1)[0].match(/;/g) || []).length > (text.split('\n', 1)[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

function fromTable(text, fallbackName) {
  const rows = csvRows(text); if (rows.length < 2) return null;
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/^﻿/, ''));
  const find = (...tests) => { for (const t of tests) { const i = head.findIndex((h) => t.test(h)); if (i >= 0) return i; } return -1; }; // first test wins
  const ti = find(/^(track ?name|song ?name|track ?title|song ?title|title|name|song|track)$/);
  const ai = find(/^(artist ?name\(s\)|artist ?names?|artists?|album artist)$/, /artist/);
  const pi = find(/^playlist( ?name)?$/);
  if (ti < 0) {
    if (head.some((h) => /video id/.test(h))) throw new Error('This YouTube file only has video codes, no song names. Use TuneMyMusic or a similar site to turn the playlist into a CSV with titles first.');
    return null;
  }
  const lists = new Map();
  for (const r of rows.slice(1)) {
    const title = (r[ti] || '').trim(); if (!title) continue;
    const name = (pi >= 0 && (r[pi] || '').trim()) || fallbackName;
    if (!lists.has(name)) lists.set(name, []);
    lists.get(name).push({ title, artist: ai >= 0 ? (r[ai] || '').trim() : '' });
  }
  return [...lists].map(([name, songs]) => ({ name, songs }));
}

function fromJSON(data, fallbackName) {
  const song = (o) => {
    if (!o || typeof o !== 'object') return null;
    const t = o.track && typeof o.track === 'object' ? o.track : o;
    const title = t.trackName || t.track || t.title || t.name || t.songName || '';
    const artist = t.artistName || t.artist || (Array.isArray(t.artists) ? t.artists.map((a) => a.name || a).join(', ') : '') || '';
    return typeof title === 'string' && title.trim() ? { title: title.trim(), artist: String(artist).trim() } : null;
  };
  const out = [];
  if (Array.isArray(data.playlists)) { // Spotify Playlist1.json
    for (const p of data.playlists) {
      const songs = (p.items || p.tracks || []).map(song).filter(Boolean);
      if (songs.length) out.push({ name: String(p.name || 'Playlist').trim() || 'Playlist', songs });
    }
  }
  if (Array.isArray(data.tracks)) { // Spotify YourLibrary.json (Liked Songs)
    const songs = data.tracks.map(song).filter(Boolean);
    if (songs.length) out.push({ name: data.playlists ? 'Liked Songs' : (data.name || fallbackName), songs });
  }
  if (!out.length && Array.isArray(data)) {
    const songs = data.map(song).filter(Boolean);
    if (songs.length) out.push({ name: fallbackName, songs });
  }
  return out;
}

function fromLines(text, name) {
  const songs = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/^\s*(\d+[.)]\s*|[-•*]\s+)/, '').trim(); // "1. ", "- "
    if (!line || line.length > 300) continue;
    let m = line.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (m) { songs.push({ a: m[1], b: m[2] }); continue; }
    m = line.match(/^(.+?)\s+by\s+(.+)$/i);
    if (m) { songs.push({ title: m[1], artist: m[2] }); continue; }
    songs.push({ title: line, artist: '' });
  }
  return songs.length ? [{ name, songs }] : [];
}

export function parse(text, fileName = '') {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim();
  const squashed = base.replace(/\s/g, '');
  const fallback = /^yourlibrary\d*$/i.test(squashed) ? 'Liked Songs' : /^playlist\d*$/i.test(squashed) || !base ? 'Imported playlist' : base;
  const t = text.replace(/^﻿/, '').trim();
  if (!t) return [];
  if (t[0] === '{' || t[0] === '[') {
    let data; try { data = JSON.parse(t); } catch { throw new Error(`${fileName || 'That'} is not a file I can read.`); }
    return fromJSON(data, fallback);
  }
  const firstLine = t.split('\n', 1)[0];
  if (/video id/i.test(firstLine)) throw new Error('This YouTube file only has video codes, no song names. Use TuneMyMusic or a similar site to turn the playlist into a CSV with titles first.');
  if (/[,\t;]/.test(firstLine) && /(title|name|track|song)/i.test(firstLine)) {
    const table = fromTable(t, fallback);
    if (table) return table;
  }
  return fromLines(t, fallback);
}

// ---------- matching against the songs the owner owns ----------
const plain = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
function cleanTitle(s) {
  return plain(s)
    .replace(/\.(mp3|m4a|flac|wav|ogg|opus|aac)$/, '')
    .replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ') // (feat. x), [Official Video], (Remastered 2011)
    .replace(/\s+[-–—]\s+.*\b(remaster(ed)?|live|version|edit|mix|mono|stereo|acoustic|demo|single)\b.*$/, '')
    .replace(/\s+(feat|ft|featuring)\.?\s.*$/, '')
    .replace(/\b(official|music|lyric|lyrics|audio|video|hd|hq|4k)\b/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const artistWords = (s) => plain(s).split(/\s*(?:,|;|&|\/|\band\b|\bx\b|\bfeat\.?|\bft\.?|\bwith\b|\bvs\.?)\s*/).map((a) => a.replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()).filter(Boolean);
const sameArtist = (a, b) => {
  const x = artistWords(a); const y = artistWords(b);
  if (!x.length || !y.length) return false;
  return x.some((p) => y.some((q) => p === q || (p.length > 3 && q.includes(p)) || (q.length > 3 && p.includes(q))));
};

export function matcher(tracks) {
  const byTitle = new Map();
  const add = (key, t, artist) => { if (!key) return; if (!byTitle.has(key)) byTitle.set(key, []); byTitle.get(key).push({ t, artist }); };
  for (const t of tracks) {
    add(cleanTitle(t.title), t, t.artist || t.aa || '');
    // untagged songs are often named "Artist - Song" (or "01 Artist - Song")
    const m = String(t.title || '').replace(/^\d{1,3}[\s.-]+/, '').match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (m) { add(cleanTitle(m[2]), t, m[1]); add(cleanTitle(m[1]), t, m[2]); }
  }
  const pick = (title, artist) => {
    const list = byTitle.get(cleanTitle(title)); if (!list) return null;
    if (artist) { const hit = list.find((c) => sameArtist(c.artist, artist)); if (hit) return hit.t; }
    // no artist to go on: only when there is no doubt
    if (!artist && list.length === 1) return list[0].t;
    if (artist && list.length === 1 && !list[0].artist) return list[0].t;
    return null;
  };
  return (song) => {
    if (song.a !== undefined) return pick(song.b, song.a) || pick(song.a, song.b); // "X - Y": either way round
    return pick(song.title, song.artist);
  };
}
export const label = (song) => (song.a !== undefined ? `${song.a} - ${song.b}` : song.artist ? `${song.title} - ${song.artist}` : song.title);

// ---------- the window ----------
const HOWTO = `<details class="imp-how"><summary>How to get a playlist file</summary>
<p><b>Spotify, everything at once:</b> Spotify app › Settings › Privacy › <i>Download your data</i> (Account data). Spotify emails a zip in a few days. Open it and pick <i>Playlist1.json</i> (and <i>YourLibrary.json</i> for Liked Songs).</p>
<p><b>Spotify, right now:</b> on a computer, open <i>exportify.net</i>, sign in with Spotify and export a playlist as CSV.</p>
<p><b>YouTube Music, Apple Music, others:</b> use a site like <i>TuneMyMusic</i> or <i>Soundiiz</i>: choose the playlist, then export it to a CSV file.</p>
<p><b>Any list at all:</b> paste it below, one song per line, like <i>Artist - Song</i>.</p></details>`;

export function open(ctx) {
  const { L } = ctx;
  const body = L.openSheet('Import playlists', `<p class="sheet-note">Matches the songs in a playlist file with the songs you already have on your PC. Nothing is downloaded; you'll see which songs you don't have.</p>
    <label class="btn btn-block imp-file">${L.icon('folder')}Choose playlist files<input type="file" id="imp-files" accept=".json,.csv,.tsv,.txt,text/plain,text/csv,application/json" multiple hidden></label>
    <label class="field"><span>Or paste a list</span><textarea id="imp-text" rows="5" placeholder="Artist - Song&#10;Artist - Song"></textarea></label>
    <button class="btn btn-primary btn-block" id="imp-go">Find my songs</button>
    ${HOWTO}`);
  const go = async (files) => {
    let lists = [];
    try {
      for (const f of files) {
        if (f.size > 30 * 1024 * 1024) throw new Error(`${f.name} is too big to be a playlist file.`);
        lists.push(...parse(await f.text(), f.name));
      }
      const pasted = body.querySelector('#imp-text').value;
      if (!files.length && pasted.trim()) lists.push(...parse(pasted, 'Imported playlist'));
    } catch (e) { return L.showToast(e.message, 'error'); }
    lists = lists.filter((l) => l.songs.length);
    if (!lists.length) return L.showToast(files.length ? 'No songs found in that file.' : 'Choose a file or paste a list first.', 'error');
    results(ctx, lists);
  };
  body.querySelector('#imp-files').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) go(f); });
  body.querySelector('#imp-go').addEventListener('click', () => go([]));
}

function results(ctx, lists) {
  const { L } = ctx;
  const match = matcher(ctx.tracks);
  const taken = new Set(ctx.lists.map((l) => l.name.toLowerCase()));
  const res = lists.slice(0, 200).map((l) => {
    const found = []; const missing = [];
    for (const s of l.songs.slice(0, 5000)) { const t = match(s); if (t) found.push(t.id); else missing.push(label(s)); }
    let name = l.name.slice(0, 80); let n = 2;
    while (taken.has(name.toLowerCase())) name = `${l.name.slice(0, 74)} (${n++})`;
    taken.add(name.toLowerCase());
    return { name, total: l.songs.length, found: [...new Set(found)], missing };
  });
  const any = res.some((r) => r.found.length);
  const body = L.openSheet(res.length === 1 ? 'Import playlist' : `Import ${res.length} playlists`, `
    <p class="sheet-note">${any ? 'Untick any you don’t want. Only songs you already have are added.' : 'None of these songs are on your PC yet. Add the music files you own to the Music folder, then try again.'}</p>
    <div class="sheet-group imp-list">${res.map((r, i) => `<div class="imp-row">
      <label class="imp-pick"><input type="checkbox" data-i="${i}"${r.found.length ? ' checked' : ' disabled'}><span><b>${L.esc(r.name)}</b><span class="soft">${r.found.length} of ${r.total} found</span></span></label>
      ${r.missing.length ? `<details class="imp-miss"><summary>${r.missing.length} not on your PC</summary><ul>${r.missing.slice(0, 500).map((m) => `<li>${L.esc(m)}</li>`).join('')}${r.missing.length > 500 ? `<li>…and ${r.missing.length - 500} more</li>` : ''}</ul></details>` : ''}
    </div>`).join('')}</div>
    ${any ? '<button class="btn btn-primary btn-block" id="imp-add">Add playlists</button>' : ''}`);
  const btn = body.querySelector('#imp-add'); if (!btn) return;
  const count = () => { const n = body.querySelectorAll('.imp-pick input:checked').length; btn.disabled = !n; btn.textContent = n === 1 ? 'Add 1 playlist' : `Add ${n} playlists`; };
  body.querySelectorAll('.imp-pick input').forEach((c) => c.addEventListener('change', count)); count();
  btn.addEventListener('click', async () => {
    const chosen = [...body.querySelectorAll('.imp-pick input:checked')].map((c) => res[Number(c.dataset.i)]);
    btn.disabled = true; let made = 0;
    try {
      for (const r of chosen) { btn.textContent = `Adding ${made + 1} of ${chosen.length}…`; await ctx.create(r.name, r.found); made++; }
      L.closeSheet(); L.showToast(made === 1 ? `${chosen[0].name} added` : `${made} playlists added`, 'success');
    } catch (e) {
      L.showToast(e.offline ? 'Your PC needs to be on to add playlists.' : e.message, 'error');
      if (made) L.closeSheet();
      else count();
    }
    ctx.done();
  });
}
