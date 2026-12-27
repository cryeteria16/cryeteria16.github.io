// Search everything, in The Lair (view "search"). Loaded by lair.js the first time Search is opened.
// One box looks through:
//   - on the PC (/api/search): names of files and folders in every area the user may see, songs (title,
//     artist, album), and (/api/docs/search) the words inside documents and scans
//   - in the always-on helper (owner only, works with the PC off): calendar, wishlist, clipboard
//   - The Lair itself: its places and quick actions ("scan", "settings", "calendar")
// Smart bits: typos and word starts are fine, words in any order; "photos", "videos", "songs", "pdf",
// "folders" narrow the search; dates like "march 2024", "last month", "yesterday", "photos 2023" too.
// Results come grouped, the best group first. Arrow keys and Enter work; Ctrl+K or / opens it anywhere.
let L; // what lair.js hands over

const RECENT = 'lair.search.recent';
const DUBAI = 4 * 3600_000;
const dubaiDay = (ms) => new Date(ms + DUBAI).toISOString().slice(0, 10);
const today = () => dubaiDay(Date.now());

// ================= matching (the same rules as lair-server/search.js) =================
const norm = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9À-￿]+/g, ' ').trim();
function within(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev2 = null; let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v; if (v < low) low = v;
    }
    if (low > max) return false;
    prev2 = prev; prev = cur;
  }
  return prev[b.length] <= max;
}
function wordScore(t, w) {
  if (w === t) return 100;
  if (w.startsWith(t)) return 84 - Math.min(14, w.length - t.length);
  if (t.length >= 3 && w.includes(t)) return 58;
  if (t.length >= 4 && (w[0] === t[0] || w[1] === t[1])) {
    const max = t.length >= 8 ? 2 : 1;
    if (within(t, w, max) || (w.length > t.length && within(t, w.slice(0, t.length), max))) return 42;
  }
  return 0;
}
function bestIn(t, words) { let best = 0; for (const w of words) { const s = wordScore(t, w); if (s > best) { best = s; if (s === 100) break; } } return best; }
// For longer text (a note, a calendar entry): every typed word must be in it somewhere
function scoreText(tokens, phrase, text, nameBoost = '') {
  const name = norm(nameBoost); const body = norm(text);
  const nw = name ? name.split(' ') : []; const bw = body.split(' ');
  let total = 0;
  for (const t of tokens) {
    const a = nw.length ? bestIn(t, nw) : 0; const b = bestIn(t, bw) * 0.8;
    const s = Math.max(a, b); if (!s) return 0; total += s;
  }
  let score = total / tokens.length;
  if (tokens.length > 1 && (name.includes(phrase) || body.includes(phrase))) score += 30;
  if (name && name.startsWith(tokens[0])) score += 10;
  return score;
}
// Mark the words that matched, for the result rows
function highlight(text, tokens) {
  const s = String(text || ''); if (!tokens.length) return L.esc(s);
  const low = norm(s); // same length only when nothing changed; fall back to a simple word match
  if (low.length !== s.length) {
    const re = new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    return s.split(re).map((part, i) => (i % 2 ? `<mark>${L.esc(part)}</mark>` : L.esc(part))).join('');
  }
  const on = new Array(s.length).fill(false);
  for (const t of tokens) { let i = low.indexOf(t); while (i >= 0) { for (let k = i; k < i + t.length; k++) on[k] = true; i = low.indexOf(t, i + t.length); } }
  let out = ''; let open = false;
  for (let i = 0; i < s.length; i++) {
    if (on[i] && !open) { out += '<mark>'; open = true; } else if (!on[i] && open) { out += '</mark>'; open = false; }
    out += L.esc(s[i]);
  }
  return out + (open ? '</mark>' : '');
}
function snippet(text, tokens, room = 110) {
  const s = String(text || '').replace(/\s+/g, ' ').trim(); const low = s.toLowerCase();
  let at = -1; for (const t of tokens) { const i = low.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0) return s.slice(0, room) + (s.length > room ? '…' : '');
  const from = Math.max(0, at - 36); const to = Math.min(s.length, from + room);
  return (from ? '…' : '') + s.slice(from, to) + (to < s.length ? '…' : '');
}

// ================= reading what was typed: words, kind and dates =================
const KIND_WORDS = {
  image: ['photo', 'photos', 'pic', 'pics', 'picture', 'pictures', 'image', 'images', 'img'],
  video: ['video', 'videos', 'vid', 'vids', 'movie', 'movies'],
  audio: ['song', 'songs', 'music', 'track', 'tracks'],
  pdf: ['pdf', 'pdfs'],
  doc: ['doc', 'docs', 'document', 'documents', 'scan', 'scans'],
  folder: ['folder', 'folders'],
};
const KIND_NAME = { image: 'Photos', video: 'Videos', audio: 'Songs', pdf: 'PDFs', doc: 'Documents', folder: 'Folders' };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthOf = (w) => { if (w.length < 3) return -1; if (w === 'sept') return 8; return MONTHS.findIndex((m) => m.startsWith(w) && (w.length >= 3)); };
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const fmtDay = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });

function parse(raw) {
  let words = norm(raw).split(' ').filter(Boolean);
  let kind = ''; let date = null;
  const has = (w) => words.includes(w);
  const drop = (...ws) => { words = words.filter((w) => !ws.includes(w)); };
  const t = today(); const [ty, tm] = t.split('-').map(Number);
  const shift = (days) => dubaiDay(Date.parse(`${t}T00:00:00Z`) - DUBAI + days * 864e5 + DUBAI);

  // relative days
  if (has('today')) { date = { from: t, to: t, label: 'Today' }; drop('today'); }
  else if (has('yesterday')) { const y = shift(-1); date = { from: y, to: y, label: 'Yesterday' }; drop('yesterday'); }
  for (const [a, unit] of [['this', 'week'], ['last', 'week'], ['this', 'month'], ['last', 'month'], ['this', 'year'], ['last', 'year']]) {
    const i = words.findIndex((w, k) => w === a && words[k + 1] === unit);
    if (i < 0 || date) continue;
    if (unit === 'week') { const back = (new Date(`${t}T00:00:00Z`).getUTCDay() + 6) % 7; const mon = shift(-back - (a === 'last' ? 7 : 0)); date = { from: mon, to: a === 'last' ? shift(-back - 1) : t, label: a === 'last' ? 'Last week' : 'This week' }; }
    if (unit === 'month') { let y = ty; let m = tm - 1; if (a === 'last') { m -= 1; if (m < 0) { m = 11; y -= 1; } } date = { from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(lastDay(y, m))}`, label: a === 'last' ? 'Last month' : 'This month', ym: `${y}-${pad(m + 1)}` }; }
    if (unit === 'year') { const y = a === 'last' ? ty - 1 : ty; date = { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y), year: y }; }
    words.splice(i, 2);
  }
  // kind words narrow the search when there is something else to look for
  for (const [k, list] of Object.entries(KIND_WORDS)) {
    const hit = words.find((w) => list.includes(w));
    if (hit && !kind && (words.length > 1 || date)) { kind = k; words = words.filter((w) => w !== hit); }
  }
  // "march 2024", "mar 2024", "2024 march", "photos 2023", "march" (with a kind): dates
  if (!date) {
    const yi = words.findIndex((w) => /^(19|20)\d\d$/.test(w));
    const mi = words.findIndex((w) => monthOf(w) >= 0 && !/^\d/.test(w));
    const y = yi >= 0 ? Number(words[yi]) : 0; const m = mi >= 0 ? monthOf(words[mi]) : -1;
    if (m >= 0 && (y || kind)) { // a month name alone stays a word ("may" is a word too) unless it comes with a year or a kind
      const yy = y || (m + 1 > tm ? ty - 1 : ty);
      date = { from: `${yy}-${pad(m + 1)}-01`, to: `${yy}-${pad(m + 1)}-${pad(lastDay(yy, m))}`, label: fmtDay(`${yy}-${pad(m + 1)}-01`, { month: 'long', year: 'numeric' }), ym: `${yy}-${pad(m + 1)}` };
      words = words.filter((_, k) => k !== yi && k !== mi);
    } else if (y && (kind || words.length === 1)) { // "2023" alone, or "photos 2023"; "inception 2010" stays words
      date = { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y), year: y };
      words.splice(yi, 1);
    }
  }
  if (date) drop('from', 'in', 'on', 'during', 'taken');
  if (words.length > 1) drop('my', 'the', 'a', 'of');
  const tokens = [...new Set(words)].slice(0, 8);
  return { raw: raw.trim(), tokens, phrase: tokens.join(' '), kind, date };
}

// ================= places and quick actions in The Lair =================
function places() {
  const p = L.isPerson(); const may = L.may;
  const list = [
    { label: 'Home', words: 'home start dashboard', icon: 'home', go: 'home' },
    { label: 'Gallery', words: 'gallery photos pictures library albums videos camera roll', icon: 'photos', go: 'photos', ok: may('photos') },
    { label: 'Favourites', words: 'favourites favorites favourite favorite photos hearts loved best gallery', icon: 'heart', run: () => L.openFavs(), ok: !p && may('photos') && !!L.openFavs },
    { label: 'Vault', words: 'vault files folders drive storage', icon: 'folder', go: 'vault' },
    { label: 'Watchables', words: 'watchables videos movies films shows watch series episodes', icon: 'play', go: 'videos', ok: may('movies') },
    { label: 'Music', words: 'music songs playlists albums listen', icon: 'music', go: 'music', ok: may('music') },
    { label: 'Documents', words: 'documents docs scans pdf important dates passport emirates id visa', icon: 'doc', go: 'documents', ok: may('documents') },
    { label: 'Scan a document', words: 'scan camera document pdf new', icon: 'camera', run: () => { L.openView('documents'); setTimeout(() => (L.main$ || L.$)('docs-scan')?.click(), 250); }, ok: !p },
    { label: 'Books', words: 'books ebooks read reader epub', icon: 'book', go: 'books', ok: !p },
    { label: 'Go live', words: 'go live broadcast stream streaming camera cameras film event family watch link director', icon: 'camera', go: 'live', ok: !p },
    { label: 'Mail', words: 'mail email e-mail emails inbox post letters write send addresses address alias junk spam', icon: 'mail', go: 'mail', ok: !p },
    { label: 'Moodboard', words: 'moodboard create mood board boards inspiration ideas links pictures notes pin canvas freeform reels instagram references', icon: 'mood', go: 'mood', ok: !p },
    { label: 'Games', words: 'games game play gameboy game boy color advance gba gbc nes nintendo super snes sega mega drive genesis dos cartridge emulator arcade saves controller', icon: 'pad', go: 'games', ok: !p },
    { label: 'Study', words: 'study courses course university college engineering assignments exams labs formula sheet revision heat transfer', icon: 'cap', go: 'study', ok: !p },
    { label: 'Calendar', words: 'calendar dates events birthdays reminders', icon: 'cal', go: 'calendar', ok: !p },
    { label: 'From Google', words: 'google photos drive takeout export import bring home account gallery vault', icon: 'pc', run: () => { try { sessionStorage.setItem('lair.ct.more', '1'); } catch { /* private mode */ } L.openView('control'); }, ok: !p },
    { label: 'Electricity and low power at night', words: 'electricity power cost price dirhams aed watts kwh dewa bill low power night saver energy', icon: 'bulb', run: () => { try { sessionStorage.setItem('lair.ct.more', '1'); } catch { /* private mode */ } L.openView('control'); }, ok: !p },
    { label: 'Trackpad', words: 'trackpad touchpad mouse keyboard remote control pc type pointer cursor', icon: 'mouse', go: 'pad', ok: !p },
    { label: 'Monitor', words: 'monitor screen display off on brightness dim bright pc magic keyboard keys', icon: 'tv', go: 'control', ok: !p },
    { label: 'Control room', words: 'control room iphone screen mirroring airplay pc computer health restart tunnel lair apps memory ram cpu disk drive temperature gpu', icon: 'pc', go: 'control', ok: !p },
    { label: 'My Computer', words: 'my computer pc files grab desktop downloads drive c: d: explorer copy from pc', icon: 'drive', go: 'pc', ok: !p },
    { label: 'Whiteboard', words: 'whiteboard create draw sketch board', icon: 'edit', go: 'board', ok: !p },
    { label: 'Handwriting', words: 'handwriting create write type my hand font letter note signature', icon: 'edit', go: 'hand', ok: !p },
    { label: 'Drives', words: 'drives driving car cars km kilometres mileage odometer map routes trips', icon: 'car', go: 'drives', ok: !p },
    { label: 'Start a drive', words: 'start drive record driving trip car', icon: 'car', run: () => L.openView('drives#start'), ok: !p },
    { label: 'Android app', words: 'android app samsung phone apk install download backup photos drives background', icon: 'phone', run: () => { location.href = '/admin#app'; }, ok: !p },
    { label: 'Labs', words: 'labs lab try out tryout experiment switch hall walk free films unfinished', icon: 'settings', run: () => { location.href = '/admin#labs'; }, ok: !p },
    { label: 'Film camera', words: 'film camera photo picture take analog analogue 35mm roll kleve grain filter emulation develop black and white light leak selfie', icon: 'aperture', go: 'filmcam', ok: !p },
    { label: 'Webcam', words: 'webcam camera obs phone microphone mic virtual camera zoom teams meet call stream', icon: 'camera', go: 'webcam', ok: !p },
    { label: 'Notifications', words: 'notifications notification alerts alert push quiet do not disturb tell me iphone pc off back disk full reminder', icon: 'phone', run: () => { location.href = '/admin#alerts'; }, ok: !p },
    { label: 'Logos for the iPhone’s apps', words: 'logos logo icons icon pack iphone apps custom home screen theme mark', icon: 'phone', run: () => { location.href = '/admin?open=logos#iphone'; }, ok: !p },
    { label: 'iPhone Shortcuts and widget', words: 'iphone shortcut shortcuts share sheet send widget home screen key overland scriptable background car bluetooth lock screen action button control centre center back tap', icon: 'phone', run: () => { location.href = '/admin#iphone'; }, ok: !p },
    { label: 'Wishlist', words: 'wishlist wish buy shopping want', icon: 'gift', go: 'wishlist', ok: !p },
    { label: 'Clipboard', words: 'clipboard copy paste text links', icon: 'clip', run: () => L.clipSheet(), ok: !p },
    { label: 'Visitors', words: 'visitors radar website who visited', icon: 'radar', go: 'radar', ok: !p },
    { label: 'What’s new', words: 'whats new what\'s new news updates changes features latest new in the lair', icon: 'star', run: () => L.openNews() },
    { label: 'Choose the place behind', words: 'place background room grid dunes desert sea ocean stars space sky moon horizon theme wallpaper', icon: 'image', run: () => L.openPlaces(), ok: !!L.openPlaces },
    { label: 'Window colours', words: 'window colours colors mouse pointer pointers cursor cursors xp theme olive green silver blue scheme appearance', icon: 'pc', run: () => L.openXp(), ok: !!window.xpLook?.classic },
    { label: 'Wall panel', words: 'wall panel ipad tablet stand kiosk tiles dashboard screen', icon: 'grid', run: () => L.openWall(), ok: !!L.openWall },
    { label: 'StandBy', words: 'standby stand by bedside clock night charger photo frame screensaver big clock', icon: 'moon', run: () => L.openStandby() },
    { label: 'Remote PC', words: 'remote desktop pc computer access control chrome screen', icon: 'pc', run: () => L.openRemote(), ok: !p },
    { label: 'Google Hub', words: 'google hub web app script work', icon: 'grid', run: () => window.open('https://script.google.com/macros/s/AKfycbzDN2HIu0VYA1UJBJ_1YKBCj8MSAF0sUC-WGwuRYzAQ6vlJIWVU3-307tbiemi9KIMRiQ/exec', '_blank', 'noopener'), ok: !p },
    { label: 'Install The Lair as an app', words: 'install app application window taskbar desktop start menu pin own window', icon: 'pc', run: () => window.lairInstall(), ok: !!window.lairInstall?.ready() },
    { label: 'Phone backup', words: 'phone backup back up upload samsung iphone', icon: 'cloudup', href: '/backup' },
    { label: 'Settings', words: 'settings wallpaper people password face id security homepage', icon: 'settings', href: '/admin', ok: !p },
    { label: document.documentElement.dataset.look === 'horizon' ? 'Switch to Classic look' : 'Switch to Horizon look', words: 'switch look classic horizon modern xp glass theme style', icon: 'pc', run: () => window.lookSwitch && window.lookSwitch() },
    { label: 'Back to the desktop', words: 'desktop homepage website ibadhasan start', icon: 'globe', href: '/' },
  ];
  return list.filter((x) => x.ok !== false);
}

// ================= the helper's data (owner only), read once and kept for a few minutes =================
let notes = null; let notesAt = 0; let notesLoading = null;
async function loadNotes() {
  if (L.isPerson()) return null;
  if (notes && Date.now() - notesAt < 5 * 60_000) return notes;
  if (notesLoading) return notesLoading;
  notesLoading = (async () => {
    const get = (p) => L.edge(p).then((d) => d.value || {}).catch(() => ({}));
    const [cal, wish, clip] = await Promise.all([get('/data/calendar'), get('/data/wishlist'), get('/data/clipboard')]);
    notes = {
      cal: Array.isArray(cal.items) ? cal.items.filter((e) => e && e.title && e.date) : [],
      wish: Array.isArray(wish.items) ? wish.items.filter((w) => w && w.name) : [],
      clip: Array.isArray(clip.items) ? clip.items.filter((c) => c && typeof c.text === 'string') : [],
    };
    notesAt = Date.now();
    return notes;
  })().finally(() => { notesLoading = null; });
  return notesLoading;
}

// ================= state =================
const S = { q: null, filter: 'all', seq: 0, groups: [], flat: [], sel: -1, open: {}, pcNote: '', busy: false };
let ctrl = null; let timer = 0;
// which groups each filter button keeps
const TAB_GROUPS = { image: ['photos', 'jump'], video: ['videos'], audio: ['songs', 'files'], files: ['folders', 'files', 'books'], doc: ['docs', 'files'], notes: ['cal', 'wish', 'clip'] };
const FILTERS = [['all', 'All'], ['image', 'Photos'], ['video', 'Videos'], ['audio', 'Music'], ['files', 'Files'], ['doc', 'Documents'], ['notes', 'Notes']];

export function init(deps) {
  L = deps;
  const box = L.$('sx-q');
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 160); L.$('sx-clear').hidden = !box.value; });
  box.addEventListener('keydown', onKey);
  L.$('sx-form').addEventListener('submit', (e) => {
    e.preventDefault(); clearTimeout(timer);
    if (!window.matchMedia('(hover: hover)').matches) { box.blur(); remember(); return; } // a phone's Search key: put the keyboard away and show the results
    if (S.flat[S.sel]) openHit(S.flat[S.sel]); else run();
  });
  L.$('sx-clear').addEventListener('click', () => { box.value = ''; L.$('sx-clear').hidden = true; run(); box.focus(); });
  L.$('sx-filters').innerHTML = FILTERS.filter(([k]) => k !== 'notes' || !L.isPerson()).filter(([k]) => ({ image: L.may('photos'), video: L.may('movies'), audio: L.may('music'), doc: L.may('documents') }[k] ?? true))
    .map(([k, label]) => `<button type="button" class="pill-btn${k === 'all' ? ' on' : ''}" data-f="${k}">${label}</button>`).join('');
  L.$('sx-filters').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (!b) return; S.filter = b.dataset.f; paintFilters(); run(); });
  L.$('sx-results').addEventListener('click', onClick);
  L.$('sx-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-unset]'); if (!b) return; box.value = b.dataset.unset; run(); box.focus(); });
  L.$('sx-empty').addEventListener('click', (e) => {
    const r = e.target.closest('[data-q]'); const x = e.target.closest('[data-forget]');
    if (x) { L.store.set(RECENT, (L.store.get(RECENT) || []).filter((q) => q !== x.dataset.forget)); paintEmpty(); return; }
    if (r) { box.value = r.dataset.q; L.$('sx-clear').hidden = false; run(); }
  });
  loadNotes().catch(() => {});
}
export function show(q) {
  const box = L.$('sx-q');
  if (typeof q === 'string') { box.value = q; L.$('sx-clear').hidden = !q; }
  run();
  if (window.matchMedia('(hover: hover)').matches || typeof q === 'string' || !box.value) setTimeout(() => box.focus({ preventScroll: true }), 60);
}
function paintFilters() { L.$('sx-filters').querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === S.filter)); }

// ================= running a search =================
async function run() {
  const raw = L.$('sx-q').value;
  const p = parse(raw);
  const me = ++S.seq;
  if (ctrl) ctrl.abort(); ctrl = new AbortController(); const signal = ctrl.signal;
  paintChips(p);
  if (!p.tokens.length && !p.date && !(p.kind && S.filter === 'all')) { S.groups = []; S.flat = []; L.$('sx-results').innerHTML = ''; L.$('sx-status').textContent = ''; paintEmpty(); return; }
  L.$('sx-empty').hidden = true;
  const f = S.filter;
  const kind = f === 'all' || f === 'files' || f === 'notes' ? p.kind : f;
  const wantPc = f !== 'notes';
  const wantNotes = !L.isPerson() && (f === 'all' || f === 'notes') && !p.kind;
  L.$('sx-status').textContent = 'Searching…';

  const pc = wantPc && (p.tokens.length || p.date)
    ? L.api(`/api/search?${new URLSearchParams({ q: p.tokens.join(' '), ...(kind ? { kind } : {}), ...(p.date ? { from: p.date.from, to: p.date.to } : {}), limit: f === 'all' ? '40' : '80' })}`, { signal }).catch((e) => ({ error: e }))
    : Promise.resolve(null);
  // the words inside documents: every PDF, Word, PowerPoint, Excel and text file the user may see (an older PC only knows the Documents folder)
  const inDocs = `q=${encodeURIComponent(p.tokens.join(' '))}`;
  const docs = wantPc && p.tokens.length && !p.date && (!kind || kind === 'doc' || kind === 'pdf') && f !== 'files'
    ? L.api(`/api/words?${inDocs}`, { signal }).catch((e) => (e && e.status === 404 && L.may('documents') ? L.api(`/api/docs/search?${inDocs}`, { signal }).catch(() => null) : null))
    : Promise.resolve(null);
  const nts = wantNotes ? loadNotes().catch(() => null) : Promise.resolve(null);

  // places answer at once, before the PC does
  const groups = [];
  const placeHits = f === 'all' && p.tokens.length && !p.date ? places().map((x) => ({ x, s: scoreText(p.tokens, p.phrase, x.words, x.label) })).filter((h) => h.s >= 60).sort((a, b) => b.s - a.s).slice(0, 3) : [];
  if (placeHits.length) groups.push({ key: 'places', title: 'In The Lair', top: placeHits[0].s + 5, hits: placeHits.map(({ x, s }) => ({ type: 'place', x, s })) });
  if (p.date?.ym || p.date?.year) {
    if (L.may('photos') && (f === 'all' || f === 'image') && (!p.kind || p.kind === 'image') && !p.tokens.length) {
      const ym = p.date.ym || `${p.date.year}-12`;
      groups.push({ key: 'jump', title: 'Photos library', top: 200, hits: [{ type: 'jump', ym, label: p.date.label, s: 200 }] });
    }
  }
  S.groups = groups; paint(p, true);

  const [r, d, n] = await Promise.all([pc, docs, nts]);
  if (me !== S.seq) return;
  const snips = new Map((d?.items || []).filter((i) => i.snippet).map((i) => [i.path, i.snippet])); // words found inside a file that is also found by name
  S.pcNote = '';
  if (r?.error) S.pcNote = r.error.offline ? 'Your PC is asleep, so files, photos, videos and songs could not be searched.' : r.error.message;
  if (r && !r.error) {
    const items = r.items || [];
    const isBook = (it) => it.type === 'file' && /^Files\/Books\/[^/]+\.(epub|pdf)$/i.test(it.path) && !L.isPerson();
    const by = { image: [], video: [], audio: [], book: [], folder: [], file: [] };
    for (const it of items) {
      if (it.kind === 'audio' && it.path.startsWith('Music/') && L.may('music') && f !== 'files') continue; // the same thing is under Songs
      const k = it.type === 'folder' ? 'folder' : isBook(it) ? 'book' : it.kind === 'image' && it.preview ? 'image' : it.kind === 'video' ? 'video' : it.kind === 'audio' ? 'audio' : 'file';
      by[k].push({ type: k === 'folder' ? 'folder' : 'file', it, s: (it.score || 0) + (snips.has(it.path) ? 15 : 0), k, snip: snips.get(it.path) });
    }
    const songs = (r.songs || []).map((t) => ({ type: 'song', t, s: t.score || 0 }));
    S.songPass = r.pass || '';
    if (songs.length) groups.push({ key: 'songs', title: 'Songs', hits: songs });
    if (by.image.length) groups.push({ key: 'photos', title: 'Photos', hits: by.image, grid: true });
    if (by.video.length) groups.push({ key: 'videos', title: 'Videos', hits: by.video });
    if (by.book.length) groups.push({ key: 'books', title: 'Books', hits: by.book });
    if (by.folder.length) groups.push({ key: 'folders', title: 'Folders', hits: by.folder });
    if (by.file.length || by.audio.length) groups.push({ key: 'files', title: 'Files', hits: [...by.file, ...by.audio] });
    if (r.indexing) S.pcNote = 'The PC is still making its list of files. Try again in a few seconds.';
  }
  if (d?.items?.length) {
    const seen = new Set((r?.items || []).map((i) => i.path));
    const hits = d.items.filter((i) => i.snippet && !seen.has(i.path)).slice(0, 30).map((it) => ({ type: 'doc', it, s: Math.min(140, 50 + (it.score || 0)) }));
    if (hits.length) groups.push({ key: 'docs', title: 'Inside documents', hits });
  }
  if (n && p.tokens.length) {
    const cal = n.cal.filter((e) => !p.date || (e.date >= p.date.from && e.date <= p.date.to) || e.every)
      .map((e) => ({ type: 'cal', e, s: scoreText(p.tokens, p.phrase, `${e.note || ''}`, e.title) })).filter((h) => h.s >= 40).sort((a, b) => b.s - a.s);
    if (cal.length) groups.push({ key: 'cal', title: 'Calendar', hits: cal });
    const wl = n.wish.map((w) => ({ type: 'wish', w, s: scoreText(p.tokens, p.phrase, `${w.note || ''} ${w.link || ''}`, w.name) })).filter((h) => h.s >= 40).sort((a, b) => b.s - a.s);
    if (wl.length) groups.push({ key: 'wish', title: 'Wishlist', hits: wl });
    const cl = n.clip.map((c) => ({ type: 'clip', c, s: scoreText(p.tokens, p.phrase, c.text) })).filter((h) => h.s >= 40).sort((a, b) => b.s - a.s);
    if (cl.length) groups.push({ key: 'clip', title: 'Clipboard', hits: cl });
  } else if (n && p.date && !p.tokens.length && !p.kind) {
    const cal = n.cal.filter((e) => e.date >= p.date.from && e.date <= p.date.to).sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ type: 'cal', e, s: 60 }));
    if (cal.length) groups.push({ key: 'cal', title: 'Calendar', hits: cal });
  }
  for (const g of groups) if (g.top == null) g.top = Math.max(...g.hits.map((h) => h.s));
  const keep = TAB_GROUPS[f];
  S.groups = keep ? groups.filter((g) => keep.includes(g.key)) : groups; paint(p, false);
}

// ================= showing results =================
const SHOW = { photos: 8, songs: 5 };
const shown = (g) => (S.open[g.key] ? g.hits.length : SHOW[g.key] || 4);
const short = (path) => { const parts = path.split('/'); parts.pop(); return parts.join(' › ') || 'Vault'; };
const when = (ms) => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const KIND_ICON = { image: 'image', video: 'film', audio: 'music', pdf: 'doc', text: 'doc', other: 'doc' };
const fmtDur = (s) => { s = Math.round(s || 0); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };

function row(h, tokens, i) {
  const hl = (t) => highlight(t, tokens);
  let thumb = ''; let title = ''; let meta = ''; let extra = ''; let side = '';
  if (h.type === 'place') { thumb = `<span class="thumb sx-place">${L.icon(h.x.icon)}</span>`; title = hl(h.x.label); meta = h.x.href ? 'Opens a page' : 'Go there'; }
  else if (h.type === 'jump') { thumb = `<span class="thumb k-image">${L.icon('photos')}</span>`; title = `Photos from ${L.esc(/^(Last|This) /.test(h.label) ? h.label.toLowerCase() : h.label)}`; meta = 'Open the Library at that time'; }
  else if (h.type === 'song') {
    const t = h.t; const art = t.art && S.songPass ? `${L.PC}/api/music/cover?k=${t.art}&t=${encodeURIComponent(S.songPass)}` : '';
    thumb = art ? `<span class="thumb"><img src="${L.esc(art)}" alt="" loading="lazy" decoding="async"></span>` : `<span class="thumb k-audio">${L.icon('music')}</span>`;
    title = hl(t.title); meta = hl([t.artist, t.album && t.album !== t.artist ? t.album : ''].filter(Boolean).join(' · ')); side = t.dur ? `<span class="sx-side">${fmtDur(t.dur)}</span>` : '';
  } else if (h.type === 'file' || h.type === 'folder') {
    const it = h.it;
    if (h.type === 'folder') thumb = `<span class="thumb folder">${L.icon('folder')}</span>`;
    else if (it.thumb) thumb = `<span class="thumb"><img src="${L.esc(L.PC + it.thumb)}" alt="" loading="lazy" decoding="async"></span>`;
    else thumb = `<span class="thumb k-${L.esc(it.kind || 'other')}">${L.icon(h.k === 'book' ? 'book' : KIND_ICON[it.kind] || 'doc')}</span>`;
    title = hl(h.k === 'video' ? L.videoTitle(it.name) : it.name);
    meta = L.esc([short(it.path), it.taken ? fmtDay(it.taken.slice(0, 10)) : when(it.modified), it.type === 'file' && it.size != null ? L.fmtBytes(it.size) : ''].filter(Boolean).join(' · '));
    if (h.type === 'file' && !it.path.startsWith('Music/')) extra = `<button type="button" class="item-more" data-reveal="${i}" aria-label="Show in its folder" title="Show in its folder">${L.icon('folder')}</button>`;
    if (h.snip) return wrapRow(i, thumb, title, meta, `<span class="item-snip">${hl(h.snip)}</span>`, extra, side);
  } else if (h.type === 'doc') {
    const it = h.it;
    thumb = it.thumb ? `<span class="thumb"><img src="${L.esc(L.PC + it.thumb)}" alt="" loading="lazy" decoding="async"></span>` : `<span class="thumb k-pdf">${L.icon('doc')}</span>`;
    title = hl(it.name); meta = L.esc([it.folder != null ? it.folder || 'Documents' : short(it.path), it.page ? `page ${it.page}` : '', when(it.modified)].filter(Boolean).join(' · '));
    extra = ''; side = '';
    return wrapRow(i, thumb, title, meta, `<span class="item-snip">${hl(it.snippet)}</span>`, extra, side);
  } else if (h.type === 'cal') {
    const e = h.e; thumb = `<span class="thumb sx-blue">${L.icon('cal')}</span>`;
    title = hl(e.title);
    meta = L.esc([fmtDay(e.date), e.time || '', e.bday || e.every ? { week: 'every week', month: 'every month', year: 'every year' }[e.every] || (e.bday ? 'birthday' : '') : ''].filter(Boolean).join(' · '));
    if (e.note) return wrapRow(i, thumb, title, meta, `<span class="item-snip">${hl(snippet(e.note, tokens))}</span>`, '', '');
  } else if (h.type === 'wish') {
    const w = h.w; thumb = `<span class="thumb sx-rose">${L.icon('gift')}</span>`;
    title = hl(w.name); meta = L.esc([w.price > 0 ? `${w.cur || 'AED'} ${w.price.toLocaleString()}` : '', w.got ? 'Got it' : 'Still wanted'].filter(Boolean).join(' · '));
  } else if (h.type === 'clip') {
    thumb = `<span class="thumb sx-blue">${L.icon('clip')}</span>`;
    title = hl(snippet(h.c.text, tokens, 90)); meta = `Clipboard · tap to copy${h.c.at ? ` · ${L.ago(h.c.at)}` : ''}`;
    if (/^https?:\/\/\S+$/.test(h.c.text.trim())) extra = `<button type="button" class="item-more" data-link="${i}" aria-label="Open the link">${L.icon('link')}</button>`;
  }
  return wrapRow(i, thumb, title, meta, '', extra, side);
}
const wrapRow = (i, thumb, title, meta, snip, extra, side) => `<div class="item sx-row" data-i="${i}" role="option" id="sx-o${i}"><button type="button" class="item-main" data-open="${i}" tabindex="-1">${thumb}<span class="item-text"><span class="item-name">${title}</span>${meta ? `<span class="item-meta">${meta}</span>` : ''}${snip}</span>${side}</button>${extra}</div>`;

function paint(p, early) {
  const list = L.$('sx-results');
  const g = [...S.groups].sort((a, b) => b.top - a.top);
  S.flat = [];
  let html = '';
  for (const grp of g) {
    const n = shown(grp); const hits = grp.hits.slice(0, n);
    const more = grp.hits.length > n ? `<button type="button" class="link sx-more" data-more="${grp.key}">Show all ${grp.hits.length}</button>` : (S.open[grp.key] && grp.hits.length > (SHOW[grp.key] || 4) ? `<button type="button" class="link sx-more" data-less="${grp.key}">Show fewer</button>` : '');
    html += `<div class="sx-group"><div class="toolbar sx-head"><h2 class="section-title tight">${L.esc(grp.title)}</h2>${more}</div>`;
    if (grp.grid) {
      html += `<div class="sx-photos">${hits.map((h) => { const i = S.flat.push(h) - 1; return `<button type="button" class="sx-ph" data-open="${i}" id="sx-o${i}" title="${L.esc(h.it.name)}"><img src="${L.esc(L.PC + h.it.thumb)}" alt="${L.esc(h.it.name)}" loading="lazy" decoding="async"></button>`; }).join('')}</div>`;
    } else {
      html += `<div class="drive list sx-list" role="listbox">${hits.map((h) => row(h, p.tokens, S.flat.push(h) - 1)).join('')}</div>`;
    }
    html += '</div>';
  }
  list.innerHTML = html;
  list.querySelectorAll('img').forEach((im) => im.addEventListener('error', () => { im.closest('.thumb')?.classList.add('k-image'); im.remove(); }, { once: true }));
  S.sel = S.flat.length ? 0 : -1; paintSel();
  const count = S.flat.length;
  const status = L.$('sx-status');
  if (early) status.textContent = 'Searching…';
  else if (!count) status.innerHTML = `${S.pcNote ? `${L.esc(S.pcNote)}<br>` : ''}Nothing found${p.tokens.length ? ` for “${L.esc(p.raw)}”` : ''}. Try fewer words, or another spelling.`;
  else status.textContent = S.pcNote;
}
function paintChips(p) {
  const chips = [];
  if (p.kind) chips.push([KIND_NAME[p.kind], L.$('sx-q').value.replace(new RegExp(`\\b(${KIND_WORDS[p.kind].join('|')})\\b`, 'i'), '').replace(/\s+/g, ' ').trim()]);
  if (p.date) chips.push([p.date.label, '']);
  L.$('sx-chips').innerHTML = chips.length ? `<span class="soft">Looking at</span>${chips.map(([label, without]) => `<span class="sx-chip">${L.esc(label)}${without ? `<button type="button" data-unset="${L.esc(without)}" aria-label="Remove ${L.esc(label)}">${L.icon('x')}</button>` : ''}</span>`).join('')}` : '';
  L.$('sx-chips').hidden = !chips.length;
}
function paintEmpty() {
  const recent = L.store.get(RECENT) || [];
  const tips = L.isPerson() ? ['photos 2024', 'pdf', 'last month'] : ['passport', 'photos march 2024', 'songs drake', 'last month', 'pdf receipt'];
  L.$('sx-empty').innerHTML = `${recent.length ? `<div class="toolbar"><h2 class="section-title tight">Recent</h2></div><div class="drive list">${recent.map((q) => `<div class="item"><button type="button" class="item-main" data-q="${L.esc(q)}"><span class="thumb">${L.icon('search')}</span><span class="item-text"><span class="item-name">${L.esc(q)}</span></span></button><button type="button" class="item-more" data-forget="${L.esc(q)}" aria-label="Forget ${L.esc(q)}">${L.icon('x')}</button></div>`).join('')}</div>` : ''}
    <div class="toolbar"><h2 class="section-title tight">Try</h2></div>
    <div class="sx-tips">${tips.map((t) => `<button type="button" class="chip" data-q="${L.esc(t)}">${L.esc(t)}</button>`).join('')}</div>
    <p class="sx-help soft">Searches file and folder names in the Vault, your photos, videos and songs, the words inside documents${L.isPerson() ? '' : ', and your calendar, wishlist and clipboard'}. Small typos are fine. Add “photos”, “videos”, “songs”, “pdf” or a date (“march 2024”, “last week”) to narrow it down.${window.matchMedia('(hover: hover)').matches ? ' Press Ctrl+K or / to search from anywhere in The Lair.' : ''}</p>`;
  L.$('sx-empty').hidden = false;
}
function paintSel() {
  L.$('sx-results').querySelectorAll('.sel-on').forEach((el) => el.classList.remove('sel-on'));
  const el = S.sel >= 0 ? L.$(`sx-o${S.sel}`) : null;
  if (el) { el.classList.add('sel-on'); L.$('sx-q').setAttribute('aria-activedescendant', el.id); } else L.$('sx-q').removeAttribute('aria-activedescendant');
}
function onKey(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!S.flat.length) return; e.preventDefault();
    S.sel = (S.sel + (e.key === 'ArrowDown' ? 1 : -1) + S.flat.length) % S.flat.length; paintSel();
    L.$(`sx-o${S.sel}`)?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Escape') { if (L.$('sx-q').value) { L.$('sx-q').value = ''; L.$('sx-clear').hidden = true; run(); } else L.openView('home'); }
}
function onClick(e) {
  const more = e.target.closest('[data-more]'); const less = e.target.closest('[data-less]');
  if (more || less) { S.open[(more || less).dataset[more ? 'more' : 'less']] = !!more; paint(parse(L.$('sx-q').value), false); return; }
  const rev = e.target.closest('[data-reveal]'); if (rev) { remember(); const it = S.flat[rev.dataset.reveal].it; L.openFolder(it.path.split('/').slice(0, -1).join('/')); return; }
  const lnk = e.target.closest('[data-link]'); if (lnk) { window.open(S.flat[lnk.dataset.link].c.text.trim(), '_blank', 'noopener'); return; }
  const o = e.target.closest('[data-open]'); if (o) openHit(S.flat[o.dataset.open]);
}
function remember() {
  const q = L.$('sx-q').value.trim(); if (!q) return;
  L.store.set(RECENT, [q, ...(L.store.get(RECENT) || []).filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8));
}

// ================= opening a result =================
async function openHit(h) {
  if (!h) return;
  remember();
  switch (h.type) {
    case 'place': if (h.x.href) location.href = h.x.href; else if (h.x.run) h.x.run(); else L.openView(h.x.go); return;
    case 'jump': return L.photosFrom(h.ym);
    case 'folder': return L.openFolder(h.it.path);
    case 'file': {
      const it = h.it;
      if (h.k === 'image') return L.openLightbox(it, S.groups.find((g) => g.key === 'photos')?.hits.map((x) => x.it) || [it], 'search');
      if (h.k === 'video') return L.playVideo(it);
      if (h.k === 'book') return L.openBook(it);
      return L.openItem(it);
    }
    case 'song': {
      const ids = (S.groups.find((g) => g.key === 'songs')?.hits || []).map((x) => x.t.id);
      return L.playSongs(ids, h.t.id);
    }
    case 'doc': return window.open(L.PC + h.it.url + (h.it.page && /\.pdf$/i.test(h.it.name) ? `#page=${h.it.page}` : ''), '_blank', 'noopener');
    case 'cal': return L.openDesk('calendar', h.e.date);
    case 'wish': return L.openView('wishlist');
    case 'clip': {
      try { await navigator.clipboard.writeText(h.c.text); L.showToast('Copied', 'success'); } catch { L.showToast('Could not copy here. Open Clipboard instead.', 'error'); }
      return;
    }
  }
}
