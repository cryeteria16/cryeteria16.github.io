// Books, owner only: a shelf of the owner's own ebooks (EPUB and PDF) and a reader for the EPUBs.
// Loaded by lair.js the first time Books is opened.
// The books are ordinary files on the PC in Files/Books (covers beside them in Files/Books/Covers), so no
// change was needed on the PC. An EPUB that has been opened is kept on that device (Cache Storage
// "lair-books-v1"), so it opens again with the PC off. Where the owner stopped is kept in the helper (/data/books).
// 15 Dec 2026 (like the Books app on the iPhone): the shelf has Continue reading on top and a sortable
// library; the reader is full screen and turns pages (below).
// 16 Dec 2026: highlights and notes, Scroll instead of turning pages, and the books the owner ticks show on the owner's
// homepage (see "the owner's shelf on the website" at the end).
import * as RM from './rooms.js?v=7'; // Horizon's glass rooms: the shelf of spines, the book on the table
let D; // what lair.js hands over

const DIR = 'Files/Books';
const COVERS = 'Files/Books/Covers';
const KEPT = 'lair-books-v1';
const MARKS = 'lair.books'; // { [file name]: { title, author, ch, frac, pct, at } }, also in the helper
const SIZE = 'lair.books.size'; // the older reader's text size (read once, see getLook)
const SORT = 'lair.books.sort';
const IS_BOOK = /\.(epub|pdf)$/i;
const isEpub = (name) => /\.epub$/i.test(name);
const keptKey = (name) => `/_book/${encodeURIComponent(name)}`;
const tidy = (name) => name.replace(IS_BOOK, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();

let books = null;      // [{ name, path, url, size, modified }] from the PC, or what is kept here when it is asleep
let covers = new Map(); // book file name -> cover picture link on the PC
let marks = {};
let keptNames = new Set();
let pcOff = false;
let pushTimer = 0; let dirty = false;

export function init(deps) {
  D = deps;
  marks = D.store.get(MARKS) || {};
  web = D.store.get(WEB) || {};
  D.$('books-add').addEventListener('click', () => D.$('books-input').click());
  D.$('books-input').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; addBooks(files); });
  D.$('view-books').addEventListener('click', (e) => {
    if (e.target.closest('[data-web]')) { webSheet(); return; }
    if (e.target.closest('[data-find]')) { findSheet(); return; }
    if (e.target.closest('[data-all]')) { D.$('books-seg').querySelector('[data-part="all"]').click(); return; }
    const pick = e.target.closest('[data-stand]'); if (pick) { RM.standOut(pick); return; }
    const sort = e.target.closest('[data-sort]');
    if (sort) { D.store.set(SORT, sort.dataset.sort); paintShelf(); return; }
    const more = e.target.closest('[data-more]'); const open = e.target.closest('[data-open]');
    const b = (books || []).find((x) => x.name === (more || open)?.closest('[data-name]')?.dataset.name); if (!b) return;
    if (more) bookMenu(b); else openBook(b);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (rd) { notePlace(); push(); } pushHl(); } });
  initReader();
}
export function show(view) {
  if (view === 'books') { paintShelf(); loadShelf(); }
  if (view === 'reader' && !rd) D.openView('books'); // nothing open (a reload): back to the shelf
}
export function leave() { if (rd) { endCurl(); notePlace(); push(); showUiReset(); } pushHl(); }
// Search everything opens a book it found in Files/Books
export function openFile(it) { return openBook({ name: it.name, path: it.path, url: it.url, size: it.size, modified: it.modified }); }

// ================= where the owner stopped, shared between the owner's devices =================
function keepMarks() {
  const names = Object.keys(marks);
  if (names.length > 300) for (const n of names.sort((a, b) => (marks[a].at || 0) - (marks[b].at || 0)).slice(0, names.length - 300)) delete marks[n];
  D.store.set(MARKS, marks);
}
// the newer of the two wins, book by book
async function sync(save) {
  const doc = (await D.edge('/data/books')).value || {};
  const theirs = doc.items && typeof doc.items === 'object' ? doc.items : {};
  const theirWeb = doc.web && typeof doc.web === 'object' ? doc.web : {}; // which books show on the owner's website
  let mineNewer = false;
  for (const [name, m] of Object.entries(theirs)) if (!marks[name] || (m.at || 0) > (marks[name].at || 0)) marks[name] = m;
  for (const [name, m] of Object.entries(marks)) if (!theirs[name] || (m.at || 0) > (theirs[name].at || 0)) mineNewer = true;
  for (const [name, w] of Object.entries(theirWeb)) if (!web[name] || (w.at || 0) > (web[name].at || 0)) web[name] = w;
  for (const [name, w] of Object.entries(web)) if (!theirWeb[name] || (w.at || 0) > (theirWeb[name].at || 0)) mineNewer = true;
  keepMarks(); D.store.set(WEB, web);
  if (save && mineNewer) await D.edgeJSON('PUT', '/data/books', { value: { items: marks, web } });
}
function push() {
  if (!dirty) return; dirty = false; clearTimeout(pushTimer);
  sync(true).then(() => { webReady = true; if (webCount() || (D.store.get(WEB_SENT) || {}).sig) publishSoon(); }).catch(() => { dirty = true; }); // no signal: it goes up the next time
}
function mark(name, patch) { marks[name] = { ...(marks[name] || {}), ...patch, at: Date.now() }; keepMarks(); dirty = true; }

// ================= the shelf =================
async function keptList() {
  if (!('caches' in window)) return new Set();
  const cache = await caches.open(KEPT);
  return new Set((await cache.keys()).map((r) => decodeURIComponent(new URL(r.url).pathname.slice('/_book/'.length))));
}
// The last shelf is kept on this device and shown at once (Dec 2026: the shelf sat empty on the owner's work laptop until the PC
// answered). Its links carry the PC's pass, so a copy older than 12 hours is not used.
const SHELF = 'lair.shelf';
function recallShelf() {
  try { const s = JSON.parse(localStorage.getItem(SHELF)); if (s && Array.isArray(s.books) && Date.now() - s.at < 12 * 3600_000) { books = s.books; covers = new Map(s.covers || []); } } catch {}
}
function keepShelf() { try { localStorage.setItem(SHELF, JSON.stringify({ at: Date.now(), books, covers: [...covers] })); } catch {} }
async function loadShelf() {
  if (!books) { recallShelf(); if (books) paintShelf(); }
  keptNames = await keptList().catch(() => new Set());
  sync(false).then(() => { webReady = true; paintShelf(); if (webCount() || (D.store.get(WEB_SENT) || {}).sig) publishSoon(); }).catch(() => {});
  try {
    // both lists at once (the Covers folder may not be there yet)
    const [d, c] = await Promise.all([
      D.api(`/api/drive/list?path=${encodeURIComponent(DIR)}`).catch((e) => { if (e.status === 404) return { items: [] }; throw e; }),
      D.api(`/api/drive/list?path=${encodeURIComponent(COVERS)}`).catch(() => ({ items: [] })),
    ]);
    books = d.items.filter((it) => it.type === 'file' && IS_BOOK.test(it.name));
    pcOff = false;
    coversFrom(c.items);
    keepShelf();
    // what each book is about, and covers: the PC's work when it has that part, else a cover from Open Library by the page
    loadAbout(true).then(() => { if (!pcBooks) setTimeout(() => autoCovers().catch(() => {}), 1500); });
  } catch (e) {
    if (!e.offline) { D.showToast(e.message, 'error'); return; }
    pcOff = true;
    books = [...keptNames].map((name) => ({ name, kept: true }));
  }
  paintShelf();
}
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const SORTS = { recent: 'Recent', title: 'Title', author: 'Author' };
function coverHtml(b, title, author) {
  const cover = covers.get(b.name);
  return cover ? `<img src="${D.esc(cover)}" alt="" loading="lazy">` : `<span class="bk-drawn"><b>${D.esc(title)}</b>${author ? `<i>${D.esc(author)}</i>` : ''}</span>`;
}
function stateHtml(b, m) {
  if (!isEpub(b.name)) return '<span class="bk-kind">PDF</span>';
  if (m.pct >= 0.99) return '<span class="bk-done">Finished</span>';
  if (m.pct > 0) { const p = Math.max(1, Math.round(m.pct * 100)); return `<span class="bk-prog"><span class="bar"><span class="bar-fill" style="width:${p}%"></span></span><span>${p}%</span></span>`; }
  return '<span class="bk-new">New</span>';
}
const wide = document.documentElement.hasAttribute('data-glass') && document.documentElement.hasAttribute('data-velvet'); // Horizon's own layout (css/looks.css)
const onDay = (ms) => { const at = (t) => Date.parse(new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' })); const n = Math.round((at(Date.now()) - at(ms)) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `on ${new Date(ms).toLocaleDateString('en-GB', { ...(n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' }), timeZone: 'Asia/Dubai' })}`; };
function paintShelf() {
  const box = D.$('books-grid'); const note = D.$('books-note'); const now = D.$('books-now'); const head = D.$('books-head');
  note.classList.toggle('gsk-word', !books);
  if (!books) { box.innerHTML = D.shape('books', ''); now.hidden = true; head.hidden = true; note.textContent = 'Opening the shelf…'; note.hidden = false; return; }
  note.hidden = !pcOff && books.length > 0;
  if (pcOff || !pcBooks) note.textContent = pcOff ? (books.length ? 'Your PC is asleep. These are the books kept on this device.' : 'Your PC is asleep, and no book has been opened on this device yet.') : 'No books yet. Press + to add EPUB or PDF files you own.';
  else note.innerHTML = 'No books yet. Press + to add books you own, or <button type="button" class="linkish" data-find>find a free one</button>.';
  if (pcOff) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn shelf-again'; b.dataset.act = 'retry'; b.textContent = 'Try again'; b.onclick = () => { b.disabled = true; loadShelf(); }; note.append(b); }
  const sort = SORTS[D.store.get(SORT)] ? D.store.get(SORT) : 'recent';
  const titleOf = (x) => nameOf(x.name);
  const list = [...books].sort((x, y) => sort === 'title' ? titleOf(x).localeCompare(titleOf(y))
    : sort === 'author' ? (byOf(x.name) || '~').localeCompare(byOf(y.name) || '~') || titleOf(x).localeCompare(titleOf(y))
    : (marks[y.name]?.at || 0) - (marks[x.name]?.at || 0) || titleOf(x).localeCompare(titleOf(y)));
  // Continue reading: the book read last that isn't finished
  const cur = [...books].filter((x) => isEpub(x.name) && marks[x.name]?.pct > 0 && marks[x.name].pct < 0.99).sort((x, y) => (marks[y.name].at || 0) - (marks[x.name].at || 0))[0];
  if (RM.on) { // the books stand on a glass board, the one being read face out (js/rooms.js)
    now.hidden = !list.length; D.$('view-books').classList.remove('none-open');
    RM.shelf(now, list, { cur, esc: D.esc, title: titleOf, sort, by: (x) => byOf(x.name) || '', mark: (x) => marks[x.name] || {}, cover: (x) => covers.get(x.name) || '', hue: (x) => hue(x.name), draw: (x) => coverHtml(x, titleOf(x), byOf(x.name)), epub: (x) => isEpub(x.name) });
  } else { now.hidden = !cur; D.$('view-books').classList.toggle('none-open', !cur); }
  if (cur && !RM.on) {
    const m = marks[cur.name]; const title = titleOf(cur); const p = Math.max(1, Math.round(m.pct * 100));
    if (wide) { const c = covers.get(cur.name); if (c) now.style.setProperty('--m-pic', `url("${c}")`); else now.style.removeProperty('--m-pic'); }
    now.innerHTML = `<div class="bk-now-h">Continue reading</div>
      <div class="bk-now-in" data-name="${D.esc(cur.name)}">
        <button class="bk-cover bk-now-cover" data-open aria-label="Carry on reading ${D.esc(title)}" style="--bk-h:${hue(cur.name)}">${coverHtml(cur, title, m.author)}</button>
        <div class="bk-now-text">
          <span class="bk-now-kicker">Continue reading</span>
          <span class="bk-now-title">${D.esc(title)}</span>
          ${wide ? `<span class="bk-now-author">${D.esc([m.author, m.wh, m.at ? `you stopped ${onDay(m.at)}` : ''].filter(Boolean).join(' · '))}</span>` : m.author ? `<span class="bk-now-author">${D.esc(m.author)}</span>` : ''}
          <span class="bk-now-prog"><span class="bar"><span class="bar-fill" style="width:${p}%"></span></span><span>${p}%</span></span>
          <button class="btn btn-primary bk-now-go" data-open>${wide ? 'Read on' : 'Continue'}</button>
        </div>
      </div>`;
  }
  head.hidden = !books.length;
  head.querySelector('.bk-sort').innerHTML = Object.entries(SORTS).map(([k, label]) => `<button class="pill-btn${k === sort ? ' on' : ''}" data-sort="${k}" aria-pressed="${k === sort}">${label}</button>`).join('')
    + `<button class="pill-btn bk-web-btn" data-web aria-label="Choose the books on your website">${D.icon('globe')}<span>Website${webCount() ? ` · ${webCount()}` : ''}</span></button>`
    + (pcBooks && !pcOff ? `<button class="pill-btn bk-web-btn" data-find aria-label="Find free books">${D.icon('search')}<span>Free books</span></button>` : '');
  box.innerHTML = list.map((x) => {
    const m = { ...(marks[x.name] || {}), author: byOf(x.name) }; const title = titleOf(x);
    return `<div class="bk${x === cur ? ' cur' : ''}" data-name="${D.esc(x.name)}">
      <button class="bk-cover" data-open aria-label="Open ${D.esc(title)}" style="--bk-h:${hue(x.name)}">${coverHtml(x, title, m.author)}${web[x.name]?.on ? `<span class="bk-pub" title="On your website">${D.icon('globe')}</span>` : ''}</button>
      <div class="bk-meta"><span class="bk-text"><span class="bk-title">${D.esc(title)}</span>${m.author ? `<span class="bk-sub">${D.esc(m.author)}</span>` : ''}<span class="bk-state">${stateHtml(x, m)}</span></span>
        <button class="bk-more" data-more aria-label="More for ${D.esc(title)}">${D.icon('more')}</button></div>
    </div>`;
  }).join('');
  D.arriveIn(D.$('view-books'), 'shelf', '#books-now:not([hidden]), #books-grid > .bk', 16);
  D.$('view-books').querySelectorAll('.bk-cover img').forEach((img) => img.addEventListener('error', () => { const el = img.closest('[data-name]'); img.outerHTML = `<span class="bk-drawn"><b>${D.esc(nameOf(el.dataset.name))}</b></span>`; }));
}
function bookMenu(b) {
  const title = nameOf(b.name);
  const acts = [{ label: isEpub(b.name) ? (marks[b.name]?.pct > 0 ? 'Carry on reading' : 'Read') : 'Open', icon: 'book', run: () => openBook(b) }];
  if (isEpub(b.name) && marks[b.name]?.pct > 0) acts.push({ label: 'Start from the beginning', icon: 'undo', run: () => { mark(b.name, { ch: 0, frac: 0, pct: 0 }); push(); openBook(b); } });
  const n = hlList(b.name).length;
  if (n && isEpub(b.name)) acts.push({ label: `Highlights and notes (${n})`, icon: 'edit', run: () => hlSheet(b) });
  if (pcBooks || about[b.name]) acts.push({ label: 'About this book', icon: 'doc', run: () => aboutSheet(b) });
  if (!D.person) acts.push({ label: web[b.name]?.on ? 'On your website…' : 'Show on your website…', icon: 'globe', run: () => webSheet(b.name) });
  if (!pcOff && !D.person) acts.push({ label: 'Choose a cover…', icon: 'image', run: () => coverSheet(b) });
  if (b.download) acts.push({ label: 'Download the file', icon: 'save', run: () => { const a = document.createElement('a'); a.href = D.PC + b.download; a.download = b.name; document.body.appendChild(a); a.click(); a.remove(); } });
  if (keptNames.has(b.name)) acts.push({ label: 'Take off this device', icon: 'x', run: async () => { await (await caches.open(KEPT)).delete(keptKey(b.name)); D.showToast('Taken off this device. It is still on your PC.'); loadShelf(); } });
  if (!pcOff && !D.person) acts.push({ label: 'Delete', icon: 'x', danger: true, run: async () => {
    if (!(await D.showConfirm(`Delete ${title}?`, 'The book goes to the recycle bin on your PC, and off this device.', 'Delete'))) return;
    try {
      await D.postJSON('/api/drive/delete', { path: b.path });
      if (covers.has(b.name)) await D.postJSON('/api/drive/delete', { path: `${COVERS}/${b.name}.jpg` }).catch(() => {});
      if ('caches' in window) await (await caches.open(KEPT)).delete(keptKey(b.name)).catch(() => {});
      // the newest lists first (23 Dec 2026): this device's copy alone was sent, and could miss what another device added
      const [places, notes] = await Promise.allSettled([sync(false), syncHl(false)]);
      delete marks[b.name]; keepMarks();
      if (web[b.name]) { delete web[b.name]; D.store.set(WEB, web); publishSoon(); }
      if (hls[b.name]) { delete hls[b.name]; D.store.set(HL, hls); if (notes.status === 'fulfilled') D.edgeJSON('PUT', '/data/highlights', { value: { items: hls } }).catch(() => {}); }
      if (places.status === 'fulfilled') await D.edgeJSON('PUT', '/data/books', { value: { items: marks, web } }).catch(() => {});
      D.showToast('Moved to the recycle bin', 'success'); loadShelf();
    } catch (e) { D.showToast(e.message, 'error'); }
  } });
  D.actionSheet(title, acts);
}
function hlSheet(b) { // a book's highlights from the shelf: tap one to open the book there
  const list = hlList(b.name).slice().sort((x, y) => x.ch - y.ch || x.s - y.s);
  const body = D.openSheet(`${marks[b.name]?.title || tidy(b.name)}: highlights`, `<div class="bk-hl-list">${list.map((h) => `<button class="rd-hi" data-hl="${D.esc(h.id)}"><span class="rd-hi-bar" data-c="${D.esc(h.color)}"></span><span class="rd-hi-t"><span class="rd-hi-q">${D.esc(h.text)}</span>${h.note ? `<span class="rd-hi-n">${D.esc(h.note)}</span>` : ''}</span></button>`).join('')}</div>`);
  const mine = body.querySelector('.bk-hl-list');
  body.onclick = (e) => { if (!mine.isConnected) return; const x = e.target.closest('[data-hl]'); if (!x) return; D.closeSheet(); openBook(b, { hl: x.dataset.hl }); };
}

// ================= adding books =================
const ensure = (path, name) => D.postJSON('/api/drive/mkdir', { path, name }).catch((e) => { if (e.status !== 409) throw e; });
async function addBooks(files) {
  const good = files.filter((f) => IS_BOOK.test(f.name));
  const other = files.filter((f) => isOther(f.name));
  if (other.length && !canConvert) D.showToast(pcOff ? 'Your PC is asleep. Books can be added when it is on.' : 'MOBI, Kindle, FB2 and Word books need Calibre on your PC (free). EPUB and PDF work without it.', 'error');
  else if (other.length) { await addOther(other); if (!good.length) return; }
  if (!good.length) { if (files.length && !other.length) D.showToast('Books need to be EPUB or PDF files.', 'error'); return; }
  if (good.length + other.length < files.length) D.showToast('Only the book files are being added.');
  try { await ensure('Files', 'Books'); }
  catch (e) { D.showToast(e.offline ? 'Your PC is asleep. Books can be added when it is on.' : e.message, 'error'); return; }
  let added = 0;
  for (const file of good) {
    try {
      await D.sendFile(file, DIR);
      added++;
      if (isEpub(file.name)) {
        // read the real title, writer and cover out of the book, so the shelf shows them on every device
        const book = await openEpub(file).catch(() => null);
        if (book) {
          mark(file.name, { title: book.title || tidy(file.name), author: book.author || '' });
          const cover = book.cover ? await coverJpeg(await book.zip.read(book.cover)).catch(() => null) : null;
          if (cover) { await ensure(DIR, 'Covers'); await D.sendFile(new File([cover], `${file.name}.jpg`, { type: 'image/jpeg' }), COVERS).catch(() => {}); }
        }
      }
    } catch (e) { D.showToast(`${file.name}: ${e.offline ? 'your PC is asleep.' : e.message}`, 'error'); }
  }
  if (added) { D.showToast(added === 1 ? 'Book added' : `${added} books added`, 'success'); push(); }
  loadShelf();
}
async function coverJpeg(blob, max = 480) {
  const img = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
}

// ================= covers from Open Library (16 Dec 2026) =================
// A book with no cover gets one from Open Library (openlibrary.org, free, no key) by itself, only when the title matches.
// Only the book's title and writer are sent, nothing about the owner. ⋯ › Choose a cover shows up to 9 to pick from, with a box
// to look for another title. Saved like an EPUB's own cover (Files/Books/Covers, 480px JPEG), so every device and the
// website shelf get it. Per device, how each cover came (`lair.books.cv`): 'auto' (an EPUB's own cover replaces it when
// the book is opened), 'mine' / 'own' (kept), 'plain' (the owner chose the drawn cover: nothing is looked up again).
const OL = 'https://openlibrary.org/search.json';
const OL_IMG = (id, size) => `https://covers.openlibrary.org/b/id/${encodeURIComponent(id)}-${size}.jpg`;
const CV = 'lair.books.cv'; const CV_TRY = 'lair.books.cvtry';
const cvOf = (name) => (D.store.get(CV) || {})[name];
function cvSet(name, how) { const all = D.store.get(CV) || {}; if (how) all[name] = how; else delete all[name]; D.store.set(CV, all); }
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[:([]/)[0].replace(/[^a-z0-9]+/g, ' ').trim();
// Open Library gets ten seconds for a list and fifteen for a picture, the answer's body included. One that hangs is let
// go and counts as no answer (null), so the sheet says so and the quiet look for covers moves on to the next book.
async function olGet(url, how, ms = 10000) {
  const stop = new AbortController(); const t = setTimeout(() => stop.abort(), ms);
  try { const r = await fetch(url, { signal: stop.signal }); return r.ok ? await r[how]() : null; }
  catch (e) { if (e.name === 'AbortError') return null; throw e; }
  finally { clearTimeout(t); }
}
async function olFind(title, author, n = 9) {
  const ask = async (withAuthor) => {
    const q = new URLSearchParams({ title, limit: '20', fields: 'cover_i,title,author_name,first_publish_year' });
    if (withAuthor) q.set('author', author);
    const d = await olGet(`${OL}?${q}`, 'json');
    if (!d) throw new Error('Open Library did not answer. Try again in a moment.');
    return (d.docs || []).filter((x) => x.cover_i);
  };
  let docs = author ? await ask(true) : [];
  if (!docs.length) docs = await ask(false);
  const seen = new Set();
  return docs.filter((d) => !seen.has(d.cover_i) && seen.add(d.cover_i)).slice(0, n);
}
function coversFrom(items) {
  covers = new Map();
  for (const it of items) if (it.type === 'file' && (it.thumb || it.url)) covers.set(it.name.replace(/\.jpg$/i, ''), D.PC + (it.preview || it.url) + (it.modified ? `&m=${encodeURIComponent(it.modified)}` : ''));
}
async function refreshCovers() {
  const c = await D.api(`/api/drive/list?path=${encodeURIComponent(COVERS)}`).catch(() => null);
  if (!c) return;
  coversFrom(c.items); keepShelf(); paintShelf();
}
async function saveCover(name, blob, how) {
  if (D.person) return; // the shelf is the owner's: somebody else reads it, and changes nothing
  const jpg = await coverJpeg(blob);
  if (covers.has(name)) await D.postJSON('/api/drive/delete', { path: `${COVERS}/${name}.jpg` }).catch(() => {});
  await ensure(DIR, 'Covers');
  await D.sendFile(new File([jpg], `${name}.jpg`, { type: 'image/jpeg' }), COVERS);
  cvSet(name, how);
  const id = await bookId(name); const sent = D.store.get(WEB_SENT) || {}; // the website shelf takes the new one too
  if (sent.covers?.[id]) { delete sent.covers[id]; D.store.set(WEB_SENT, sent); }
}
let autoBusy = false;
async function autoCovers() {
  if (D.person || autoBusy || pcBooks || pcOff || !books?.length || navigator.onLine === false) return;
  autoBusy = true; let changed = false;
  try {
    const tried = D.store.get(CV_TRY) || {}; let asked = 0;
    for (const b of books) {
      if (covers.has(b.name) || cvOf(b.name) === 'plain' || (tried[b.name] && Date.now() - tried[b.name] < 30 * 864e5)) continue;
      if (++asked > 8) break; // a few each time the shelf opens
      tried[b.name] = Date.now(); D.store.set(CV_TRY, tried);
      const title = nameOf(b.name); const want = plain(title);
      if (want.length < 2) continue;
      let docs; try { docs = await olFind(title, byOf(b.name), 20); } catch { delete tried[b.name]; D.store.set(CV_TRY, tried); break; } // no answer: not counted as tried, and no more asking this time
      const hit = docs.find((d) => plain(d.title) === want) || docs.find((d) => { const t = plain(d.title); return t.length > 3 && (t.startsWith(`${want} `) || want.startsWith(`${t} `)); });
      if (!hit) continue;
      try { const pic = await olGet(OL_IMG(hit.cover_i, 'L'), 'blob', 15000); if (!pic) continue; await saveCover(b.name, pic, 'auto'); changed = true; } catch { /* try again in 30 days */ }
    }
  } finally { autoBusy = false; }
  if (changed) { await refreshCovers(); publishSoon(); }
}
async function ownCover(name, book) { // an EPUB's own cover beats one picked by itself
  await saveCover(name, await book.zip.read(book.cover), 'own');
  await refreshCovers(); publishSoon();
}
function coverSheet(b) {
  if (pcOff) { D.showToast('Your PC is asleep. Covers can be changed when it is on.'); return; }
  const title = marks[b.name]?.title || tidy(b.name);
  const body = D.openSheet('Choose a cover', `<form class="bk-cv-q"><input type="search" value="${D.esc(title)}" aria-label="Title to look for" enterkeyhint="search" autocomplete="off"><button class="btn" type="submit">Look</button></form>
    <div class="bk-cv-grid"></div>
    <p class="sheet-note">From Open Library. Only the title${marks[b.name]?.author ? ' and writer are' : ' is'} sent.</p>
    ${covers.has(b.name) ? '<button class="btn btn-block" type="button" data-plain>Use the plain cover</button>' : ''}`);
  const grid = body.querySelector('.bk-cv-grid');
  const look = async (q, author) => {
    grid.innerHTML = '<p class="sheet-note ld-late">Looking…</p>';
    let docs;
    try { docs = await olFind(q, author, 9); } catch (e) { if (grid.isConnected) grid.innerHTML = `<p class="sheet-note">${D.esc(e instanceof TypeError ? 'No internet connection.' : e.message)}</p>`; return; }
    if (!grid.isConnected) return;
    grid.innerHTML = docs.length ? docs.map((d) => `<button type="button" class="bk-cv" data-id="${D.esc(d.cover_i)}" aria-label="${D.esc(d.title)}${d.first_publish_year ? `, ${d.first_publish_year}` : ''}"><img src="${OL_IMG(d.cover_i, 'M')}" alt="" loading="lazy" decoding="async"><small>${D.esc(d.first_publish_year || '')}</small></button>`).join('') : '<p class="sheet-note">No covers found. Try a shorter title.</p>';
    grid.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.closest('.bk-cv')?.remove()));
  };
  look(title, marks[b.name]?.author || '');
  body.querySelector('form').onsubmit = (e) => { e.preventDefault(); const q = body.querySelector('input').value.trim(); if (q) look(q, ''); };
  body.onclick = async (e) => {
    if (!grid.isConnected) return;
    const c = e.target.closest('.bk-cv');
    if (c) {
      if (grid.classList.contains('busy')) return;
      grid.classList.add('busy'); c.classList.add('on');
      try {
        const pic = await olGet(OL_IMG(c.dataset.id, 'L'), 'blob', 15000); if (!pic) throw new Error('That cover could not be fetched. Try another.');
        await saveCover(b.name, pic, 'mine');
        D.closeSheet(); await refreshCovers(); publishSoon(); D.showToast('Cover changed', 'success');
      } catch (err) { D.showToast(err.offline ? 'Your PC is asleep.' : err.message, 'error'); grid.classList.remove('busy'); c.classList.remove('on'); }
      return;
    }
    if (e.target.closest('[data-plain]')) {
      try { await D.postJSON('/api/drive/delete', { path: `${COVERS}/${b.name}.jpg` }); cvSet(b.name, 'plain'); D.closeSheet(); await refreshCovers(); D.showToast('Plain cover'); }
      catch (err) { D.showToast(err.message, 'error'); }
    }
  };
}

// ================= the PC's part: about each book, free books, other formats (25 Dec 2026) =================
// The PC reads every book on the shelf once: its own title, writer, description and cover, and what the book does not
// say it asks Open Library (title and writer only). The page takes that list when the shelf opens, and looks again a few
// times while the PC is still reading. An older PC has no such list and the shelf works as before.
let about = {}; let pcBooks = false; let canConvert = false;
let aboutLooks = 0; let aboutT = 0; let wasBusy = false; const asked = new Set(); // format changes this page asked for
const NAMES = 'lair.books.names'; // { [file]: [title, writer] }, so a shelf shown before the PC answers has its names
const OTHER = ['mobi', 'azw', 'azw3', 'prc', 'fb2', 'fbz', 'lit', 'pdb', 'lrf', 'rb', 'tcr', 'snb', 'docx', 'odt', 'rtf', 'htmlz', 'txtz', 'chm', 'cbz', 'cbr'];
const isOther = (name) => OTHER.includes(((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || '').toLowerCase());
const kept = () => D.store.get(NAMES) || {};
const nameOf = (n) => marks[n]?.title || about[n]?.title || kept()[n]?.[0] || tidy(n);
const byOf = (n) => marks[n]?.author || about[n]?.author || kept()[n]?.[1] || '';
async function loadAbout(first) {
  clearTimeout(aboutT);
  if (first) aboutLooks = 0;
  let d; try { d = await D.api('/api/books/about'); } catch { return; }
  const before = JSON.stringify(Object.entries(about).map(([n, a]) => [n, a.title, a.author]));
  const fresh = !pcBooks;
  pcBooks = true; about = d.items || {}; canConvert = !!d.tools?.convert;
  const names = {}; for (const [n, a] of Object.entries(about)) names[n] = [a.title || '', a.author || ''];
  D.store.set(NAMES, names);
  let landed = false;
  for (const j of d.changing || []) {
    if (!asked.has(j.name) || (j.state !== 'done' && j.state !== 'failed')) continue;
    asked.delete(j.name);
    const nice = tidy(j.name.replace(/\.[a-z0-9]+$/i, '.epub'));
    if (j.state === 'done') { landed = true; D.showToast(`${nice} is on the shelf`, 'success'); } else D.showToast(`${nice}: ${j.error || 'it could not be changed.'}`, 'error');
  }
  if (landed) { loadShelf(); return; }
  const done = wasBusy && !d.busy; wasBusy = !!d.busy;
  if (done) refreshCovers(); // the PC may have found covers meanwhile
  else if (fresh || before !== JSON.stringify(Object.entries(about).map(([n, a]) => [n, a.title, a.author]))) paintShelf();
  const going = (d.changing || []).some((j) => asked.has(j.name));
  if ((d.busy || going) && ++aboutLooks <= (going ? 200 : 10) && D.$('view-books').offsetParent) aboutT = setTimeout(() => loadAbout(false), going ? 3000 : 4000);
}
const FROM = { book: 'From the book itself.', ol: 'From Open Library.' };
function aboutSheet(b) {
  const draw = () => {
    const a = about[b.name] || {}; const title = nameOf(b.name); const by = byOf(b.name);
    const facts = [a.year, isEpub(b.name) ? 'EPUB' : 'PDF', b.size ? `${(b.size / 1048576).toFixed(b.size < 10485760 ? 1 : 0)} MB` : '', marks[b.name]?.pct >= 0.99 ? 'Finished' : marks[b.name]?.pct > 0 ? `${Math.round(marks[b.name].pct * 100)}% read` : ''].filter(Boolean).join(' · ');
    return `<div class="ba"><div class="ba-top"><span class="bk-cover ba-cover" style="--bk-h:${hue(b.name)}">${coverHtml(b, title, by)}</span>
      <div class="ba-text"><b class="ba-title">${D.esc(title)}</b>${by ? `<span class="ba-by">${D.esc(by)}</span>` : ''}<span class="ba-facts">${D.esc(facts)}</span></div></div>
      ${a.about ? a.about.split(/\n+/).map((p) => `<p class="ba-about">${D.esc(p)}</p>`).join('') : '<p class="sheet-note">Nothing is known about this book yet.</p>'}
      ${a.subjects?.length ? `<div class="ba-subjects">${a.subjects.map((s) => `<span>${D.esc(s)}</span>`).join('')}</div>` : ''}
      ${a.about ? `<p class="sheet-note">${FROM[a.from] || (String(a.from).startsWith('pg:') ? 'From Project Gutenberg.' : '')}</p>` : ''}
      ${pcBooks && !pcOff ? '<button class="btn btn-block" type="button" data-again>Look it up again</button>' : ''}</div>`;
  };
  const body = D.openSheet('About this book', draw());
  body.onclick = async (e) => {
    const again = e.target.closest('[data-again]'); if (!again || !body.querySelector('.ba')) return;
    again.disabled = true; again.textContent = 'Looking…';
    try {
      const d = await D.postJSON('/api/books/about', { name: b.name });
      about[b.name] = d.item; await refreshCovers();
      if (body.querySelector('.ba')) body.innerHTML = draw();
    } catch (err) { D.showToast(err.offline ? 'Your PC is asleep.' : err.message, 'error'); again.disabled = false; again.textContent = 'Look it up again'; }
  };
}
// Free books: Project Gutenberg's catalogue of books whose copyright has run out, looked up by the PC, which also fetches
// the one picked straight into Files/Books. Only the words typed go out.
function findSheet() {
  if (pcOff) { D.showToast('Your PC is asleep. Free books can be added when it is on.'); return; }
  const body = D.openSheet('Free books', `<form class="bk-cv-q"><input type="search" placeholder="Title or writer" aria-label="Title or writer" enterkeyhint="search" autocomplete="off"><button class="btn" type="submit">Search</button></form>
    <div class="bf-list"></div>
    <p class="sheet-note">From Project Gutenberg: books old enough to belong to everyone. Only the words you search for are sent.</p>`);
  const list = body.querySelector('.bf-list'); let seq = 0;
  const look = async (q) => {
    const me = ++seq; list.innerHTML = '<p class="sheet-note ld-late">Looking…</p>';
    let d; try { d = await D.api(`/api/books/find${q ? `?q=${encodeURIComponent(q)}` : ''}`); }
    catch (e) { if (me === seq && list.isConnected) list.innerHTML = `<p class="sheet-note">${D.esc(e.offline ? 'Your PC is asleep.' : e.status === 404 ? 'Your PC needs its newest update for this. It gets it by itself within a few minutes.' : e.message)}</p>`; return; }
    if (me !== seq || !list.isConnected) return;
    list.innerHTML = d.items.length ? (q ? '' : '<p class="bf-h">Most read</p>') + d.items.map((x) => `<div class="bf-row" data-id="${D.esc(x.id)}">
      <button type="button" class="bf-main" data-more aria-expanded="false"><span class="bf-cover"><img src="${D.esc(x.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>
        <span class="bf-text"><b>${D.esc(x.title)}</b>${x.author ? `<i>${D.esc(x.author)}</i>` : ''}</span></button>
      <button type="button" class="btn bf-get" data-get${x.have ? ' disabled' : ''}>${x.have ? 'On the shelf' : 'Add'}</button>
      <div class="bf-about" hidden></div></div>`).join('') : '<p class="sheet-note">Nothing found. Try the title alone, or the writer.</p>';
    list.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { img.closest('.bf-cover').classList.add('none'); img.remove(); }));
  };
  look('');
  body.querySelector('form').onsubmit = (e) => { e.preventDefault(); look(body.querySelector('input').value.trim()); };
  body.onclick = async (e) => {
    if (!list.isConnected) return;
    const row = e.target.closest('.bf-row'); if (!row) return;
    const get = e.target.closest('[data-get]');
    if (get) {
      get.disabled = true; get.textContent = 'Adding…';
      try {
        const d = await D.postJSON('/api/books/get', { id: row.dataset.id });
        mark(d.name, { title: d.title || tidy(d.name), author: d.author || '' }); push();
        get.textContent = 'On the shelf';
        D.showToast(d.had ? 'Already on the shelf' : `${d.title || 'The book'} is on the shelf`, 'success');
        loadShelf();
      } catch (err) { D.showToast(err.offline ? 'Your PC is asleep.' : err.message, 'error'); if (get.isConnected) { get.disabled = false; get.textContent = 'Add'; } }
      return;
    }
    const more = e.target.closest('[data-more]'); if (!more) return;
    const box = row.querySelector('.bf-about'); const open = box.hidden;
    box.hidden = !open; more.setAttribute('aria-expanded', String(open));
    if (!open || box.dataset.got) return;
    box.dataset.got = '1'; box.innerHTML = '<p class="sheet-note ld-late">Looking…</p>';
    try {
      const d = await D.api(`/api/books/find/${encodeURIComponent(row.dataset.id)}`);
      box.innerHTML = `${d.about ? `<p class="ba-about">${D.esc(d.about)}</p>` : '<p class="sheet-note">The library says nothing more about this one.</p>'}${d.subjects?.length ? `<div class="ba-subjects">${d.subjects.map((s) => `<span>${D.esc(s)}</span>`).join('')}</div>` : ''}`;
    } catch (err) { delete box.dataset.got; box.innerHTML = `<p class="sheet-note">${D.esc(err.offline ? 'Your PC is asleep.' : err.message)}</p>`; }
  };
}
// Other formats (MOBI, Kindle, FB2, Word…): the file goes to Files/Books as it is and the PC makes an EPUB of it with
// Calibre; the file as it came is kept in Books › Originals. The shelf shows the new book when it is made.
async function addOther(files) {
  try { await ensure('Files', 'Books'); }
  catch (e) { D.showToast(e.offline ? 'Your PC is asleep. Books can be added when it is on.' : e.message, 'error'); return; }
  let sent = 0;
  for (const file of files) {
    try {
      const where = await D.sendFile(file, DIR);
      const name = where ? where.split('/').pop() : file.name;
      asked.add(name);
      await D.postJSON('/api/books/convert', { name });
      sent++;
    } catch (e) { D.showToast(`${file.name}: ${e.offline ? 'your PC is asleep.' : e.message}`, 'error'); }
  }
  if (sent) { D.showToast(sent === 1 ? 'Your PC is making it into a book…' : `Your PC is making ${sent} files into books…`); aboutLooks = 0; clearTimeout(aboutT); aboutT = setTimeout(() => loadAbout(false), 2500); }
}

// ================= reading an EPUB (a zip of small web pages) =================
async function openZip(blob) {
  if (!('DecompressionStream' in window)) throw new Error('This browser is too old to open books. Update it and try again.');
  const tailLen = Math.min(blob.size, 66000);
  const tail = new DataView(await blob.slice(blob.size - tailLen).arrayBuffer());
  let p = tailLen - 22;
  while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error("This file isn't a book this reader can open.");
  const cdSize = tail.getUint32(p + 12, true); const cdOff = tail.getUint32(p + 16, true);
  const cd = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const files = new Map(); const dec = new TextDecoder();
  for (let o = 0; o + 46 <= cd.byteLength && cd.getUint32(o, true) === 0x02014b50;) {
    const n = cd.getUint16(o + 28, true);
    files.set(dec.decode(new Uint8Array(cd.buffer, o + 46, n)), { method: cd.getUint16(o + 10, true), size: cd.getUint32(o + 20, true), usize: cd.getUint32(o + 24, true), at: cd.getUint32(o + 42, true) });
    o += 46 + n + cd.getUint16(o + 30, true) + cd.getUint16(o + 32, true);
  }
  return {
    has: (name) => files.has(name),
    usize: (name) => files.get(name)?.usize || 0,
    async read(name) {
      const f = files.get(name); if (!f) return null;
      const head = new DataView(await blob.slice(f.at, f.at + 30).arrayBuffer());
      const start = f.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const raw = blob.slice(start, start + f.size);
      if (f.method === 0) return raw;
      if (f.method !== 8) throw new Error('This book is packed in a way this reader cannot open.');
      return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    },
    async text(name) { const b = await this.read(name); return b ? b.text() : ''; },
  };
}
// a link inside the book, worked out from the page it is on
function within(base, rel) {
  try { const u = new URL(rel, `http://book/${base.split('/').map(encodeURIComponent).join('/')}`); return [decodeURIComponent(u.pathname.slice(1)), decodeURIComponent(u.hash.slice(1))]; }
  catch { return ['', '']; }
}
const xml = (text, type = 'application/xml') => new DOMParser().parseFromString(text, type);
const firstText = (doc, tag) => (doc.getElementsByTagNameNS('*', tag)[0]?.textContent || '').replace(/\s+/g, ' ').trim();
async function openEpub(blob) {
  const zip = await openZip(blob);
  const opfPath = xml(await zip.text('META-INF/container.xml')).getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath || !zip.has(opfPath)) throw new Error("This file isn't a book this reader can open.");
  if (zip.has('META-INF/encryption.xml') && /EncryptedData/.test(await zip.text('META-INF/encryption.xml')) && zip.has('META-INF/rights.xml')) throw new Error('This book is locked by the shop it came from, so it cannot be opened here.');
  const opf = xml(await zip.text(opfPath));
  const items = new Map();
  for (const it of opf.getElementsByTagNameNS('*', 'item')) items.set(it.getAttribute('id'), { href: within(opfPath, it.getAttribute('href') || '')[0], type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' });
  const spineEl = opf.getElementsByTagNameNS('*', 'spine')[0];
  const spine = [...opf.getElementsByTagNameNS('*', 'itemref')].map((r) => items.get(r.getAttribute('idref'))).filter((it) => it && zip.has(it.href) && /html|xml/.test(it.type)).map((it) => it.href);
  if (!spine.length) throw new Error('This book has no pages this reader can open.');
  const all = [...items.values()];
  const metaCover = [...opf.getElementsByTagNameNS('*', 'meta')].find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const cover = (all.find((it) => /\bcover-image\b/.test(it.props)) || items.get(metaCover) || all.find((it) => /^image\//.test(it.type) && /cover/i.test(it.href)))?.href || '';
  // the contents list: the newer kind (nav) or the older kind (ncx)
  let toc = [];
  const add = (label, href, from) => { const [file, frag] = within(from, href); const idx = spine.indexOf(file); label = (label || '').replace(/\s+/g, ' ').trim(); if (idx >= 0 && label) toc.push({ label: label.slice(0, 120), idx, frag }); };
  const nav = all.find((it) => /\bnav\b/.test(it.props));
  if (nav && zip.has(nav.href)) {
    const doc = xml(await zip.text(nav.href), 'application/xhtml+xml');
    const navs = [...doc.getElementsByTagNameNS('*', 'nav')];
    const main = navs.find((n) => /\btoc\b/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '')) || navs[0];
    if (main) for (const a of main.getElementsByTagNameNS('*', 'a')) add(a.textContent, a.getAttribute('href') || '', nav.href);
  }
  if (!toc.length) {
    const ncx = items.get(spineEl?.getAttribute('toc')) || all.find((it) => /ncx/.test(it.type));
    if (ncx && zip.has(ncx.href)) {
      const doc = xml(await zip.text(ncx.href));
      for (const pt of doc.getElementsByTagNameNS('*', 'navPoint')) add(pt.getElementsByTagNameNS('*', 'text')[0]?.textContent, pt.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src') || '', ncx.href);
    }
  }
  if (!toc.length) toc = spine.map((_, idx) => ({ label: `Part ${idx + 1}`, idx, frag: '' }));
  return { zip, spine, toc, cover, title: firstText(opf, 'title'), author: firstText(opf, 'creator'), lang: firstText(opf, 'language').slice(0, 20) };
}

// Only plain reading matter is copied onto the page: no scripts, styles, forms or anything that could run.
const KEEP = new Set('p div span h1 h2 h3 h4 h5 h6 em i b strong u s small sub sup br hr blockquote ul ol li dl dt dd a img figure figcaption table thead tbody tfoot tr td th caption pre code cite q abbr'.split(' '));
const AS_DIV = new Set('section article aside header footer nav main center body'.split(' '));
const DROP = new Set('script style head title iframe object embed form input button textarea select link meta audio video source track canvas template noscript math'.split(' '));
async function clean(node, out, ctx) {
  for (const child of node.childNodes) {
    if (child.nodeType === 3) { out.appendChild(document.createTextNode(child.nodeValue)); continue; }
    if (child.nodeType !== 1) continue;
    const tag = child.localName.toLowerCase();
    if (DROP.has(tag)) continue;
    if (tag === 'image' || tag === 'img') { // a picture (covers are often an svg with an <image> inside)
      const src = child.getAttribute('src') || child.getAttribute('xlink:href') || child.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || child.getAttribute('href') || '';
      const [file] = within(ctx.file, src);
      const blob = file && ctx.zip.has(file) ? await ctx.zip.read(file).catch(() => null) : null;
      if (!blob) continue;
      const type = /\.svg$/i.test(file) ? '' : /\.png$/i.test(file) ? 'image/png' : /\.gif$/i.test(file) ? 'image/gif' : /\.webp$/i.test(file) ? 'image/webp' : 'image/jpeg';
      if (!type) continue; // drawings that can carry scripts are left out
      const url = URL.createObjectURL(new Blob([blob], { type })); ctx.urls.push(url);
      const img = document.createElement('img'); img.src = url; img.alt = child.getAttribute('alt') || '';
      out.appendChild(img); continue;
    }
    if (!KEEP.has(tag)) { // anything else: keep the words, drop the wrapper
      const box = AS_DIV.has(tag) ? out.appendChild(document.createElement('div')) : out;
      if (box !== out && child.getAttribute('id')) box.id = `bk-${child.getAttribute('id')}`;
      await clean(child, box, ctx); continue;
    }
    const el = document.createElement(tag);
    if (child.getAttribute('id')) el.id = `bk-${child.getAttribute('id')}`;
    if (tag === 'a') {
      const href = child.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) { el.href = href; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      else if (href && !/^[a-z][a-z0-9+.-]*:/i.test(href)) { const [file, frag] = within(ctx.file, href); el.href = '#'; el.dataset.file = file; el.dataset.frag = frag; }
    }
    if (tag === 'td' || tag === 'th') for (const a of ['colspan', 'rowspan']) { const n = parseInt(child.getAttribute(a), 10); if (n > 1 && n < 50) el.setAttribute(a, n); }
    await clean(child, el, ctx);
    out.appendChild(el);
  }
}

// ================= the reader (15 Dec 2026
// ) =================
// Full screen, one page at a time (two side by side on a wide screen). The part of the book being read is laid out in
// columns exactly one page wide, and a page turn slides that strip along (the graphics chip moves it, nothing is
// redrawn), following the finger. The parts before and after are made ready in the background, so turning into the
// next chapter slides on just the same. A tap in the middle shows the controls; Aa has size, themes, fonts, spacing.
// 23 Dec 2026: pages curl like paper ("the page curl" below); Aa has Curl, Slide and Scroll.
// 16 Dec 2026: Aa › Scroll reads a chapter as one long page instead; and highlights with notes (hold a
// sentence, pick a colour), listed under Contents › Highlights, kept in the helper (/data/highlights), private.
let rd = null; // { name, book, cum, total, cur: { idx, el, urls, pages }, page, ui, busy, token, nb: Map(idx -> Promise) }
const L = {}; // the page sizes, worked out from the screen
const LOOK = 'lair.books.look';
const SIZES2 = [14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 31];
const FONTS = {
  original: ['Original', "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif"],
  newyork: ['New York', "ui-serif, 'New York', Georgia, serif"],
  sf: ['San Francisco', "-apple-system, system-ui, 'Segoe UI', Roboto, sans-serif"],
  georgia: ['Georgia', "Georgia, 'Times New Roman', serif"],
  palatino: ['Palatino', "Palatino, 'Palatino Linotype', 'Book Antiqua', serif"],
};
const THEMES = { auto: 'Match The Lair', white: 'White', paper: 'Paper', grey: 'Grey', night: 'Night' };
const SPACING = { tight: ['Tight', 1.4], normal: ['Normal', 1.6], loose: ['Loose', 1.85] };
const MODES = { curl: 'Curl', slide: 'Slide', scroll: 'Scroll' };
const TURN_MS = 300;
const EASE = 'cubic-bezier(.2,.75,.25,1)';
let look = null;

function getLook() {
  if (look) return look;
  const saved = D.store.get(LOOK) || {};
  const old = D.store.get(SIZE); // the older reader's size step (15–27px)
  const fromOld = old != null ? Math.max(0, SIZES2.indexOf([15, 17, 19, 21, 24, 27][old] || 19)) : 5;
  look = { size: Number.isInteger(saved.size) ? saved.size : fromOld, theme: THEMES[saved.theme] ? saved.theme : 'auto', font: FONTS[saved.font] ? saved.font : 'original', space: SPACING[saved.space] ? saved.space : 'normal', justify: saved.justify !== false, mode: MODES[saved.mode] ? saved.mode : 'curl' }; // 'pages' was the older name for turning pages
  return look;
}
function saveLook() { D.store.set(LOOK, look); }
const isScroll = () => getLook().mode === 'scroll';
const themeNow = () => (look.theme === 'auto' ? (document.documentElement.getAttribute('data-light') === 'day' ? (RM.on ? 'paper' : 'white') : 'night') : look.theme);
function applyLook() {
  getLook(); const v = D.$('view-reader');
  v.dataset.theme = themeNow();
  v.style.setProperty('--rd-size', `${SIZES2[Math.min(SIZES2.length - 1, Math.max(0, look.size))]}px`);
  v.style.setProperty('--rd-font', FONTS[look.font][1]);
  v.style.setProperty('--rd-lh', String(SPACING[look.space][1]));
  v.classList.toggle('justify', look.justify);
  v.classList.toggle('scroll', look.mode === 'scroll');
  v.classList.toggle('curl', isCurl());
}

function initReader() {
  getLook(); applyLook();
  const stage = D.$('rd-stage'); const clip = D.$('rd-clip');
  D.$('rd-back').addEventListener('click', () => D.openView('books'));
  D.$('rd-toc').addEventListener('click', (e) => { e.stopPropagation(); togglePanel('toc'); });
  D.$('rd-aa').addEventListener('click', (e) => { e.stopPropagation(); togglePanel('look'); });
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('mousedown', (e) => { if (drag?.touch) e.preventDefault(); }); // taking a page by its margin does not select words
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', () => { if (drag?.moving && rd) { if (crl) releaseCurl(false); else setX(rd.cur.el, xOf(rd.page), true); } drag = null; });
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('click', (e) => {
    if (e.target.closest('a')) e.preventDefault(); // links are handled on pointerup
    const chap = e.target.closest('[data-chap]');
    if (chap && rd) { const ni = rd.cur.idx + Number(chap.dataset.chap); if (ni >= 0 && ni < rd.book.spine.length) jump(ni, 0); }
  });
  let scrollRaf = 0; let noteT = 0;
  clip.addEventListener('scroll', () => {
    if (!rd || !isScroll()) return;
    if (!scrollRaf) scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; paintPlace(); });
    if (rd.ui && !openPanel && !rd.quiet) showUi(false);
    clearTimeout(noteT); noteT = setTimeout(notePlace, 600);
  }, { passive: true });
  const scrub = D.$('rd-scrub');
  scrub.addEventListener('input', () => { if (!rd) return; const t = fromValue(scrub.value / 1000); D.$('rd-where').textContent = labelAt(t.idx); D.$('rd-left').textContent = `${Math.round(scrub.value / 10)}%`; });
  scrub.addEventListener('change', () => { if (!rd) return; const t = fromValue(scrub.value / 1000); jump(t.idx, t.frac); });
  D.$('rd-look').addEventListener('click', onLookClick);
  D.$('rd-tocp').addEventListener('click', onTocClick);
  initHighlights();
  D.$('rd-lamp').addEventListener('click', () => { look.theme = 'auto'; saveLook(); setTimeout(() => { applyLook(); if (openPanel === 'look') paintLookPanel(); }, 0); }); // day or night for all of The Lair; the paper goes with it
  if (RM.on) { // on a computer the two sizes, and the contents stand in one pill (css/rooms.css)
    const by = (label, html, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'round rm-rd'; b.setAttribute('aria-label', label); b.title = label; b.innerHTML = html; b.addEventListener('click', (e) => { e.stopPropagation(); endCurl(); run(); saveLook(); applyLook(); if (rd) relayout(); if (openPanel === 'look') paintLookPanel(); }); return b; };
    const size = (n) => () => { look.size = Math.min(SIZES2.length - 1, Math.max(0, look.size + n)); };
    D.$('rd-aa').before(by('Smaller text', '<span class="rm-a">A</span>', size(-1)), by('Bigger text', '<span class="rm-a big">A</span>', size(1)));
    const top = D.$('rd-back').parentNode; for (const [cls, ids] of [['rd-l', ['rd-back', 'rd-title']], ['rd-r', ['rm-rd', 'rd-lamp', 'rd-aa', 'rd-toc']]]) { const g = document.createElement('div'); g.className = `${cls} rm-g`; top.append(g); for (const id of ids) g.append(...(id === 'rm-rd' ? top.querySelectorAll('.rm-rd') : [D.$(id)])); }
  }
  let rs = 0;
  window.addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if (rd && active()) relayout(); }, 120); });
  new MutationObserver(() => { if (look.theme === 'auto') applyLook(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-light'] });
  document.addEventListener('keydown', (e) => {
    if (!rd || !active() || document.querySelector('.overlay.active') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); isScroll() ? screenful(1) : turn(1, 0, e.repeat); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); isScroll() ? screenful(-1) : turn(-1, 0, e.repeat); }
    else if (isScroll() && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); D.$('rd-clip').scrollBy({ top: e.key === 'ArrowDown' ? 60 : -60 }); }
    else if (e.key === 'Escape') { if (openPanel) togglePanel(null); else D.openView('books'); }
  });
}
const active = () => D.$('view-reader').classList.contains('active');

// ----- sizes -----
function layout() {
  const st = D.$('rd-stage'); const W = st.clientWidth; const H = st.clientHeight;
  const spread = !isScroll() && W >= 900 && W > H * 1.15;
  const padX = W < 500 ? 24 : W < 900 ? 44 : 56;
  let pageW = Math.floor(Math.min(W, spread ? 1180 : 720)); if (spread && pageW % 2) pageW--;
  const colW = spread ? pageW / 2 - 2 * padX : pageW - 2 * padX;
  const top = W < 500 ? 44 : 54; const bottom = W < 500 ? 40 : 48;
  Object.assign(L, { W, H, spread, padX, pageW, colW, gap: 2 * padX, top, h: Math.max(120, H - top - bottom) });
  const clip = D.$('rd-clip');
  clip.style.left = `${Math.round((W - pageW) / 2)}px`; clip.style.width = `${pageW}px`;
  for (const [k, v] of [['--padx', padX], ['--top', top], ['--h', L.h], ['--colw', colW], ['--gap', L.gap], ['--cw', spread ? 2 * colW + L.gap : colW]]) for (const box of [st, curlBox().root]) box.style.setProperty(k, `${v}px`);
}
const xOf = (page) => -page * L.pageW;
function setX(el, x, animate) {
  el.style.transition = animate ? `transform ${TURN_MS}ms ${EASE}` : 'none';
  el.style.transform = isCurl() ? `translate(${x}px,0)` : `translate3d(${x}px,0,0)`;
}
function pagesOf(el) {
  const end = el.querySelector('.rd-end'); if (!end) return 1;
  const left = end.getBoundingClientRect().left - el.getBoundingClientRect().left;
  const col = Math.max(0, Math.floor((left + 1) / (L.colW + L.gap)));
  return Math.floor(col / (L.spread ? 2 : 1)) + 1;
}
function pageOf(el) { // which page an element of the current part is on
  if (!el || !rd) return 0;
  const left = el.getBoundingClientRect().left - rd.cur.el.getBoundingClientRect().left;
  return Math.min(rd.cur.pages - 1, Math.max(0, Math.floor((left + 2) / L.pageW)));
}
function scrollFrac() { const c = D.$('rd-clip'); const max = c.scrollHeight - c.clientHeight; return max > 4 ? Math.min(1, Math.max(0, c.scrollTop / max)) : 0; }
const fracNow = () => (isScroll() ? scrollFrac() : rd.cur.pages > 1 ? rd.page / rd.cur.pages : 0);
function relayout() {
  endCurl();
  const frac = fracNow();
  layout();
  if (isScroll()) { const c = D.$('rd-clip'); c.scrollTop = Math.round(frac * (c.scrollHeight - c.clientHeight)); }
  else { rd.cur.pages = pagesOf(rd.cur.el); rd.page = Math.min(rd.cur.pages - 1, Math.round(frac * rd.cur.pages)); setX(rd.cur.el, xOf(rd.page), false); }
  paintPlace(); twinSoon();
}

// ----- the parts of the book, made into pages -----
async function build(idx) {
  const book = rd.book; const file = book.spine[idx]; const name = rd.name;
  const text = await book.zip.text(file);
  let doc = xml(text, 'application/xhtml+xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.getElementsByTagNameNS('*', 'body')[0]) doc = xml(text, 'text/html');
  const body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
  const urls = []; const el = document.createElement('div'); el.className = 'rd-cols'; el.lang = /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(book.lang || '') ? book.lang : 'en'; // the language lets the browser break long words at line ends
  await clean(body, el, { zip: book.zip, file, urls });
  if (!el.textContent.trim() && !el.querySelector('img')) el.innerHTML = '<p class="rd-empty">This part is empty.</p>';
  for (const h of hlList(name)) if (h.ch === idx) wrapHl(el, h); // the owner's highlights in this part
  const end = document.createElement('span'); end.className = 'rd-end'; el.appendChild(end);
  await Promise.race([Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
  return { idx, el, urls, pages: 1 };
}
function chapter(idx) {
  if (!rd.nb.has(idx)) { const p = build(idx); rd.nb.set(idx, p); const { ready } = rd; p.then((c) => ready.set(idx, c), () => rd?.nb.delete(idx)); }
  return rd.nb.get(idx);
}
function tidyNeighbours() { // keep the part being read and the one on each side
  for (const [idx, p] of rd.nb) if (Math.abs(idx - rd.cur.idx) > 1) { rd.nb.delete(idx); rd.ready.delete(idx); p.then((c) => { c.el.remove(); for (const u of c.urls) URL.revokeObjectURL(u); }).catch(() => {}); }
}
function prefetch() {
  const n = rd.book.spine.length; const at = rd.cur.idx;
  const go = () => { if (!rd || rd.cur.idx !== at) return; if (at + 1 < n) chapter(at + 1); if (at > 0) chapter(at - 1); };
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(go);
}
function chapButtons(idx) { // Scroll: the way to the part before and after
  const n = rd.book.spine.length; const b = (dir, text) => { const x = document.createElement('button'); x.type = 'button'; x.className = `rd-chap rd-chap-${dir < 0 ? 'prev' : 'next'}`; x.dataset.chap = String(dir); x.textContent = text; return x; };
  return [idx > 0 ? b(-1, `‹ ${labelAt(idx - 1)}`) : null, idx < n - 1 ? b(1, `Next: ${labelAt(idx + 1)} ›`) : Object.assign(document.createElement('p'), { className: 'rd-chap rd-fin', textContent: 'The end' })];
}
async function jump(idx, frac = 0, frag = '', hlId = '') {
  endCurl(); const me = ++rd.token;
  let c;
  try { c = await chapter(idx); } catch (e) { D.showToast(e.message, 'error'); return; }
  if (!rd || me !== rd.token) return;
  endCurl();
  const clip = D.$('rd-clip');
  const target = hlId ? c.el.querySelector(`mark.rd-hl[data-hl="${CSS.escape(hlId)}"]`) : frag ? c.el.querySelector(`#bk-${CSS.escape(frag)}`) : null;
  if (isScroll()) {
    const [prev, next] = chapButtons(idx);
    c.el.style.transform = ''; c.el.style.transition = '';
    clip.replaceChildren(...[prev, c.el, next].filter(Boolean));
    layout(); rd.cur = c; c.pages = 1; rd.page = 0;
    rd.quiet = true; // moving there is not the owner scrolling
    if (target) clip.scrollTop += target.getBoundingClientRect().top - clip.getBoundingClientRect().top - L.top - 20;
    else clip.scrollTop = Math.round(frac * (clip.scrollHeight - clip.clientHeight));
    setTimeout(() => { if (rd) rd.quiet = false; }, 120);
  } else {
    clip.replaceChildren(c.el);
    layout(); rd.cur = c; c.pages = pagesOf(c.el);
    rd.page = target ? pageOf(target) : Math.min(c.pages - 1, Math.max(0, Math.round(frac * c.pages)));
    setX(c.el, xOf(rd.page), false);
  }
  rd.busy = false; afterTurn(); prefetch(); tidyNeighbours(); twinSoon();
}
function screenful(dir) { // Scroll: space and Page Down move a screen at a time, then on to the next part
  const c = D.$('rd-clip'); const max = c.scrollHeight - c.clientHeight;
  if (dir > 0 && c.scrollTop >= max - 2) { if (rd.cur.idx + 1 < rd.book.spine.length) jump(rd.cur.idx + 1, 0); else D.showToast('The end of the book'); return; }
  if (dir < 0 && c.scrollTop <= 2) { if (rd.cur.idx > 0) jump(rd.cur.idx - 1, 1); return; }
  c.scrollBy({ top: dir * (c.clientHeight - 80), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
async function turn(dir, dx = 0, held = false) {
  if (!rd || rd.busy) return;
  if (isScroll()) { screenful(dir); return; }
  if (openPanel) togglePanel(null);
  if (isCurl()) { curlTurn(dir, held); return; }
  const np = rd.page + dir;
  if (np >= 0 && np < rd.cur.pages) { rd.page = np; setX(rd.cur.el, xOf(np), true); afterTurn(); return; }
  const ni = rd.cur.idx + dir;
  if (ni < 0 || ni >= rd.book.spine.length) { setX(rd.cur.el, xOf(rd.page), true); if (dir > 0 && ni >= rd.book.spine.length) D.showToast('The end of the book'); return; }
  rd.busy = true; const me = rd.token;
  let c;
  try { c = await chapter(ni); } catch (e) { rd.busy = false; setX(rd.cur.el, xOf(rd.page), true); D.showToast(e.message, 'error'); return; }
  if (!rd || me !== rd.token) return;
  const old = rd.cur; const clip = D.$('rd-clip');
  const base = dir > 0 ? L.pageW : -L.pageW;
  setX(c.el, base, false); clip.appendChild(c.el); c.pages = pagesOf(c.el);
  const to = dir > 0 ? 0 : c.pages - 1;
  setX(c.el, base + xOf(to) + dx, false);
  void c.el.offsetWidth; // start from there
  setX(c.el, xOf(to), true); setX(old.el, xOf(rd.page) - base, true);
  rd.cur = c; rd.page = to;
  await new Promise((r) => setTimeout(r, TURN_MS + 30));
  if (!rd) return;
  if (old.el.parentNode && old !== rd.cur) old.el.remove();
  rd.busy = false; afterTurn(); prefetch(); tidyNeighbours();
}
function afterTurn() { if (rd.ui && !openPanel) showUi(false); hideSel(); paintPlace(); notePlace(); }

// ----- the page curl (23 Dec 2026) -----
// A page lifts by its edge or corner, folds over the finger and lies down on the other side. The words cannot be bent,
// so it is the flat fold that paper makes: the page is cut along the fold line, and its back is laid over the rest,
// mirrored in that line, with light and shade along the fold so it looks round.
// Nothing is drawn again while it moves: the cut is a turned box that hides what is past its edge, and every piece only
// changes its transform. It needs the part being read twice (the page in the air and the one under it), so a copy
// ("twin") is made when nothing else is going on; two pages side by side need a third for the back of the paper.
// One page: forward, the old page lifts off; back, the page before comes down again (`drop`). Two pages: both ways the
// old page lifts from its own side. Off with "reduce motion", which slides as before.
let crl = null; // the page in the air: { dir, spread, drop, held, from, to, u, off, gy }
let box = null; const twins = { a: null, b: null }; let lastTurn = 0;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const isCurl = () => getLook().mode === 'curl' && !calm.matches;
const footEl = () => D.$('rd-ch').parentNode;
const footSay = (foot, words) => [...foot.children].forEach((s, i) => { s.textContent = words[i]; });
function curlBox() { // the pieces, made once: shade under the page, the page itself (cut), its back (cut)
  if (box) return box;
  const root = document.createElement('div'); root.className = 'rd-curl'; root.setAttribute('aria-hidden', 'true'); root.inert = true;
  const foot = '<div class="rd-foot"><span></span><span></span></div>';
  root.innerHTML = `<div class="rdc-under"></div><div class="rdc-cut rdc-k"><div class="rdc-in"><div class="rdc-sheet"><div class="rdc-tw"></div>${foot}</div></div></div><div class="rdc-cut rdc-f"><div class="rdc-in"><div class="rdc-back"><div class="rdc-clip"><div class="rdc-sheet"><div class="rdc-tw"></div>${foot}</div><div class="rdc-shade"></div></div></div></div></div>`;
  footEl().after(root);
  const q = (s) => root.querySelector(s);
  box = { root, under: q('.rdc-under'), k: q('.rdc-k'), ki: q('.rdc-k > .rdc-in'), f: q('.rdc-f'), fi: q('.rdc-f > .rdc-in'), back: q('.rdc-back'), print: q('.rdc-back .rdc-sheet'), shade: q('.rdc-shade'), a: q('.rdc-k .rdc-tw'), b: q('.rdc-f .rdc-tw'), footA: q('.rdc-k .rd-foot'), footB: q('.rdc-f .rd-foot') };
  return box;
}
const sheet = () => D.$(RM.on && RM.table.matches && !isScroll() ? 'rd-stage' : 'view-reader'); // on a computer in Horizon the book lies on the page, elsewhere the paper is the whole screen
function measureCurl() { // the words sit in the paper where they sit on the page below
  const B = curlBox(); const v = sheet(); const r = v.getBoundingClientRect(); const c = D.$('rd-clip').getBoundingClientRect();
  Object.assign(B, { W: r.width, H: r.height, D: Math.ceil(2 * Math.hypot(r.width, r.height)) });
  for (const t of [B.a, B.b]) Object.assign(t.style, { left: `${c.left - r.left}px`, top: `${c.top - r.top}px`, width: `${c.width}px`, height: `${c.height}px` });
  for (const s of B.root.querySelectorAll('.rdc-sheet')) Object.assign(s.style, { width: `${B.W}px`, height: `${B.H}px` });
  for (const s of [B.k, B.f]) Object.assign(s.style, { width: `${B.D}px`, height: `${B.D}px` });
  for (const s of [B.under, B.shade]) s.style.height = `${B.D}px`;
  for (const s of [B.k, B.ki, B.f, B.fi]) s.style.transform = 'none'; // pages are counted from where things sit: nothing may be turned then
}
function twin(c, slot) { // a second copy of a part of the book, to be in two places at once
  if (twins[slot]?.c !== c) {
    const el = c.el.cloneNode(true); el.style.transition = 'none';
    for (const x of el.querySelectorAll('[id]')) x.removeAttribute('id');
    for (const i of el.querySelectorAll('img')) i.decoding = 'sync';
    curlBox()[slot].replaceChildren(el); twins[slot] = { c, el };
  }
  return twins[slot].el;
}
function dropTwins() { for (const s of ['a', 'b']) { twins[s] = null; box?.[s].replaceChildren(); } }
function twinSoon() { // ready before the next turn, when the page is quiet
  if (!isCurl()) { if (!crl) dropTwins(); return; }
  const c = rd?.cur; if (!c) return;
  (window.requestIdleCallback || ((f) => setTimeout(f, 250)))(() => { if (rd?.cur !== c || crl || !isCurl()) return; measureCurl(); twin(c, 'a'); if (L.spread) twin(c, 'b'); else { twins.b = null; box.b.replaceChildren(); } });
}
function lay(c, page) { // put a page on the table, at once
  const clip = D.$('rd-clip'); if (c.el.parentNode !== clip || clip.children.length > 1) { clip.replaceChildren(c.el); c.pages = pagesOf(c.el); }
  setX(c.el, xOf(page), false);
}
function footOf(c, page) { const was = [rd.cur, rd.page]; rd.cur = c; rd.page = page; const words = [labelAt(c.idx, true), `${Math.round(pctNow() * 100)}%`]; [rd.cur, rd.page] = was; return words; }
function aim(dir) { // the page that way: { c, page }, { idx } while its part is not ready, null at the ends of the book
  const p = rd.page + dir; if (p >= 0 && p < rd.cur.pages) return { c: rd.cur, page: p };
  const idx = rd.cur.idx + dir; if (idx < 0 || idx >= rd.book.spine.length) return null;
  const c = rd.ready.get(idx); return c ? { c, page: dir > 0 ? 0 : -1 } : { idx }; // -1: its last page
}
function beginCurl(dir, to, y) {
  endCurl(); measureCurl();
  const B = box; const from = { c: rd.cur, page: rd.page }; const drop = dir < 0 && !L.spread;
  const wordsFrom = footOf(from.c, from.page);
  if (drop) { // the page before comes down over this one
    const el = twin(to.c, 'a');
    if (to.page < 0) { to.c.pages = pagesOf(el); to.page = to.c.pages - 1; }
    setX(el, xOf(to.page), false); footSay(B.footA, footOf(to.c, to.page));
  } else { // this one lifts off the next
    setX(twin(from.c, 'a'), xOf(from.page), false); footSay(B.footA, wordsFrom);
    if (to.c !== rd.cur) lay(to.c, 0);
    if (to.page < 0) to.page = to.c.pages - 1;
    const words = footOf(to.c, to.page); lay(to.c, to.page); footSay(footEl(), words);
    if (L.spread) { setX(twin(to.c, 'b'), xOf(to.page), false); footSay(B.footB, words); }
  }
  const half = L.spread ? B.W / 2 : B.W; const left = L.spread && dir > 0 ? half : 0;
  Object.assign(B.back.style, { left: `${left}px`, width: `${half}px`, height: `${B.H}px` });
  B.print.style.transform = `translate3d(${B.W - left}px,0,0) scale(-1,1)`; // printed on the back, so it reads right once turned over
  B.root.classList.toggle('two', L.spread);
  const r = sheet().getBoundingClientRect();
  crl = { dir, spread: L.spread, drop, held: false, from, to, off: 0, u: 0, left, gx: L.spread && dir < 0 ? 0 : B.W, spine: L.spread ? half : 0, span: L.spread ? B.W : 2 * B.W, side: L.spread && dir < 0 ? -1 : 1, gy: Math.min(B.H * 0.96, Math.max(B.H * 0.04, y - r.top)), runs: null };
  hideSel(); foldAt(drop ? 1 : 0); B.root.classList.add('on');
}
const MOVES = ['k', 'ki', 'f', 'fi', 'shade', 'under'];
function foldAt(u) { crl.u = u; const look = foldLook(u); for (const m of MOVES) Object.assign(box[m].style, look[m]); }
function foldLook(u) { // u: 0 flat, 1 turned over. The edge is held at G and has come to P; the fold is the line halfway between
  const s = crl; const B = box;
  const { W, H } = B; const G = [s.gx, s.gy]; const w = W - s.spine || W;
  const lean = -(s.gy / H - 0.5) * 2 * Math.min(H * 0.3, w * 0.55) * Math.sin(Math.PI * Math.min(1, u * 1.15)); // the nearer corner leads
  let x = s.gx - s.side * Math.max(2 / s.span, u) * s.span; let y = s.gy + lean + s.off;
  for (let i = 0; i < 2; i++) for (const cy of [0, H]) { // paper does not stretch: no corner gets further from the spine than it is
    const far = Math.hypot(G[0] - s.spine, G[1] - cy); const d = Math.hypot(x - s.spine, y - cy);
    if (d > far) { x = s.spine + ((x - s.spine) * far) / d; y = cy + ((y - cy) * far) / d; }
  }
  const len = Math.max(0.5, Math.hypot(G[0] - x, G[1] - y)); const mx = (G[0] + x) / 2; const my = (G[1] + y) / 2;
  const a = Math.atan2(G[1] - y, G[0] - x); const D2 = B.D / 2;
  const on = `translate3d(${mx}px,${my}px,0) rotate(${a}rad)`; const off = `rotate(${-a}rad) translate3d(${-mx}px,${-my}px,0)`;
  const near = Math.min(1, len / 2 / 60); const flat = s.spread ? Math.min(1, (1 - u) * 4) : 1; // the shade goes as the page comes to lie flat
  return {
    k: { transform: `${on} translate3d(${-B.D}px,${-D2}px,0)` },
    ki: { transform: `translate3d(${B.D}px,${D2}px,0) ${off}` },
    f: { transform: `${on} scale(-1,1) translate3d(0,${-D2}px,0)` },
    fi: { transform: `translate3d(0,${D2}px,0) ${off}` },
    shade: { transform: `translate3d(${mx - s.left}px,${my}px,0) rotate(${a}rad) scale(${Math.min(1.6, len / 2 / 100)},1) translate3d(0,${-D2}px,0)`, opacity: String(near * flat) },
    under: { transform: `${on} scale(${Math.min(1, len / 2 / 80)},1) translate3d(0,${-D2}px,0)`, opacity: String(near * Math.min(1, (1 - u) * 5)) },
  };
}
// The rest of the way is worked out beforehand and handed to the graphics chip, so it stays smooth on a slow phone while
// the page is busy. Between two stops every piece is moved in the same proportion, so the cut, the back and the shade
// still meet exactly on the fold.
function runCurl(to, ms, ease) {
  const s = crl; const u0 = s.u; const off0 = s.off; const n = 24; const stops = [];
  for (let i = 0; i <= n; i++) { const k = i / n; s.off = off0 * (1 - k); stops.push(foldLook(u0 + (to - u0) * ease(k))); }
  s.runs = MOVES.map((m) => box[m].animate(stops.map((x) => x[m]), { duration: ms, fill: 'both' }));
  s.runs[0].onfinish = () => { if (crl === s) endCurl(); };
}
function settle() { const s = crl; s.done = true; rd.cur = s.to.c; rd.page = s.to.page; afterTurn(); } // the owner is on the new page from here on; the rest is only the paper
function endCurl() { // the page lies: on its new side, or back where it was
  const s = crl; if (!s) return; crl = null;
  const at = s.done ? s.to : s.from; lay(at.c, at.page); box.root.classList.remove('on');
  for (const r of s.runs || []) r.cancel();
  for (const p of [box.k, box.ki, box.f, box.fi]) p.style.transform = 'none';
  paintPlace(); if (s.done) { prefetch(); tidyNeighbours(); } twinSoon();
}
async function curlTurn(dir, held) {
  endCurl();
  let to = aim(dir); const fast = held || performance.now() - lastTurn < 170; lastTurn = performance.now();
  if (!to) { if (dir > 0) D.showToast('The end of the book'); return; }
  if (!to.c) {
    rd.busy = true; const me = rd.token;
    try { await chapter(to.idx); } catch (e) { if (rd) rd.busy = false; D.showToast(e.message, 'error'); return; }
    if (!rd || me !== rd.token) return;
    rd.busy = false; to = aim(dir); if (!to?.c) return;
  }
  const r = D.$('view-reader').getBoundingClientRect();
  beginCurl(dir, to, r.top + r.height * 0.88); settle();
  if (fast) { endCurl(); return; } // a key held down, or very quick taps: no paper in the way
  runCurl(crl.drop ? 0 : 1, crl.spread ? 700 : 560, (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k)));
}
function dragCurl(dx, dy) { // the page follows the finger
  if (!crl?.held) {
    endCurl(); const dir = dx < 0 ? 1 : -1; const to = aim(dir);
    if (!to) return; if (!to.c) { chapter(to.idx); return; }
    beginCurl(dir, to, drag.y); crl.held = true;
  }
  const go = Math.min(1, Math.max(0, (-crl.dir * dx * 1.6) / crl.span));
  crl.off = dy * Math.min(1, go * 4); foldAt(crl.drop ? 1 - go : go);
}
function releaseCurl(yes) {
  if (yes) settle();
  const to = yes !== crl.drop ? 1 : 0;
  runCurl(to, 170 + 380 * Math.abs(to - crl.u), (k) => 1 - (1 - k) ** 2.4);
}
function inMargin(e) { const r = D.$('rd-clip').getBoundingClientRect(); return e.clientX < r.left + L.padX * 0.9 || e.clientX > r.right - L.padX * 0.9; }

// ----- where the owner is -----
function pctNow() {
  if (!rd) return 0;
  const { idx } = rd.cur; const w = rd.cum[idx + 1] - rd.cum[idx]; const f = fracNow();
  const last = idx === rd.book.spine.length - 1;
  if (last && (isScroll() ? f >= 0.99 : rd.page >= rd.cur.pages - 1)) return 1;
  return Math.min(1, (rd.cum[idx] + w * f) / rd.total);
}
function fromValue(v) { // a spot along the whole book (0–1) -> part and how far into it
  const at = Math.min(0.9999, Math.max(0, v)) * rd.total; let idx = 0;
  while (idx < rd.book.spine.length - 1 && rd.cum[idx + 1] <= at) idx++;
  const w = rd.cum[idx + 1] - rd.cum[idx];
  return { idx, frac: w > 0 ? (at - rd.cum[idx]) / w : 0 };
}
function seen(el) { // is this part of the page already read (at or before where the owner is)?
  if (isScroll()) { const c = D.$('rd-clip'); return el.getBoundingClientRect().top - c.getBoundingClientRect().top <= c.clientHeight * 0.3; }
  return pageOf(el) <= rd.page;
}
function labelAt(idx, live = false) {
  const toc = rd.book.toc; let pick = null;
  for (const t of toc) {
    if (t.idx < idx) pick = t;
    else if (t.idx === idx) {
      if (!t.frag || !live) { pick = pick && pick.idx === idx ? pick : t; if (!live) break; }
      else { const el = rd.cur.idx === idx && rd.cur.el.querySelector(`#bk-${CSS.escape(t.frag)}`); if (el && seen(el)) pick = t; }
    }
  }
  return pick ? pick.label : `Part ${idx + 1}`;
}
function paintPlace() {
  if (!rd) return;
  const pct = pctNow(); const here = labelAt(rd.cur.idx, true);
  if (!crl) footSay(footEl(), [here, `${Math.round(pct * 100)}%`]); // while a page is in the air, the curl looks after both feet
  D.$('rd-where').textContent = here;
  if (isScroll()) { const left = 1 - scrollFrac(); D.$('rd-left').textContent = left < 0.02 ? 'End of this chapter' : `${Math.max(1, Math.round(left * 100))}% of this chapter left`; }
  else { const left = rd.cur.pages - 1 - rd.page; D.$('rd-left').textContent = left > 0 ? `${left} ${left === 1 ? 'page' : 'pages'} left in this chapter` : 'Last page of this chapter'; }
  D.$('rd-scrub').value = String(Math.round(pct * 1000));
}
function notePlace() {
  if (!rd || !active()) return;
  const frac = Math.round(fracNow() * 1000) / 1000; const pct = Math.round(pctNow() * 1000) / 1000;
  const m = marks[rd.name] || {};
  if (m.ch === rd.cur.idx && m.frac === frac) return;
  mark(rd.name, { ch: rd.cur.idx, frac, pct, wh: labelAt(rd.cur.idx, true).slice(0, 60) });
  clearTimeout(pushTimer); pushTimer = setTimeout(push, 20000); // up to the helper now and then, not on every page
}

// ----- fingers, mouse and keys -----
let drag = null; let wheelAt = 0; let wheelSum = 0;
function onDown(e) {
  if (!rd || e.button > 0 || e.target.closest('.rd-panel, .rd-top, .rd-bottom, .rd-sel, button')) return;
  if (String(window.getSelection?.() || '').trim()) { drag = null; return; } // text is selected: leave the finger to the selection
  const grab = e.pointerType !== 'mouse' || (isCurl() && inMargin(e)); // the mouse takes a page by its margin; over the words it selects them
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, moving: false, touch: grab, lastX: e.clientX, lastT: performance.now(), v: 0 };
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id || !drag.touch || rd.busy || isScroll()) return;
  const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
  if (!drag.moving) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return; drag.moving = true; D.$('rd-stage').setPointerCapture?.(e.pointerId); if (openPanel) togglePanel(null); }
  const now = performance.now(); drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT); drag.lastX = e.clientX; drag.lastT = now;
  if (isCurl()) { drag.dx = dx; dragCurl(dx, dy); return; }
  const atEdge = (dx > 0 && rd.page === 0 && rd.cur.idx === 0) || (dx < 0 && rd.page === rd.cur.pages - 1 && rd.cur.idx === rd.book.spine.length - 1);
  const edgeOfPart = (dx > 0 && rd.page === 0) || (dx < 0 && rd.page === rd.cur.pages - 1);
  drag.dx = atEdge ? dx * 0.25 : edgeOfPart ? dx * 0.5 : dx;
  setX(rd.cur.el, xOf(rd.page) + drag.dx, false);
}
function onUp(e) {
  if (!drag || e.pointerId !== drag.id || !rd) return;
  const d = drag; drag = null;
  if (d.moving) {
    if (performance.now() - d.lastT > 90) d.v = 0; // the finger stopped before lifting: no flick
    const far = Math.min(70, L.pageW * 0.18);
    const dir = d.dx < -far || d.v < -0.45 ? 1 : d.dx > far || d.v > 0.45 ? -1 : 0;
    if (crl?.held) { releaseCurl(dir === crl.dir); return; }
    if (dir) turn(dir, d.dx); else setX(rd.cur.el, xOf(rd.page), true);
    return;
  }
  if (Math.abs(e.clientX - d.x) > 10 || Math.abs(e.clientY - d.y) > 10 || performance.now() - d.t > 600) return; // a long press or a scroll: leave it
  if (String(window.getSelection?.() || '').trim()) return;
  const hl = e.target.closest('mark.rd-hl');
  if (hl) { editHl(hl.dataset.hl); return; }
  const a = e.target.closest('a');
  if (a && a.closest('.rd-cols')) { followLink(a); return; }
  if (openPanel) { togglePanel(null); return; }
  if (isScroll()) { showUi(!rd.ui); return; }
  const r = D.$('rd-stage').getBoundingClientRect(); const x = (e.clientX - r.left) / r.width;
  if (x < 0.28) turn(-1); else if (x > 0.72) turn(1); else showUi(!rd.ui);
}
function onWheel(e) {
  if (!rd || isScroll() || e.target.closest('.rd-panel')) return; // Scroll: the page scrolls by itself
  e.preventDefault();
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (performance.now() - wheelAt < 380) return;
  wheelSum += d;
  if (Math.abs(wheelSum) > 40) { turn(wheelSum > 0 ? 1 : -1); wheelSum = 0; wheelAt = performance.now(); }
}
function goTo(target) { // an element of the current part
  endCurl();
  if (isScroll()) { const c = D.$('rd-clip'); c.scrollTop += target.getBoundingClientRect().top - c.getBoundingClientRect().top - L.top - 20; }
  else { rd.page = pageOf(target); setX(rd.cur.el, xOf(rd.page), true); afterTurn(); }
}
function followLink(a) {
  if (a.target === '_blank') { window.open(a.href, '_blank', 'noopener'); return; }
  const idx = rd.book.spine.indexOf(a.dataset.file || rd.book.spine[rd.cur.idx]);
  if (idx < 0) return;
  if (idx === rd.cur.idx) { const t = a.dataset.frag && rd.cur.el.querySelector(`#bk-${CSS.escape(a.dataset.frag)}`); if (t) goTo(t); return; }
  jump(idx, 0, a.dataset.frag || '');
}

// ----- the controls -----
function showUi(on) {
  if (!rd) return; rd.ui = on;
  D.$('view-reader').classList.toggle('ui', on);
  if (!on && openPanel) togglePanel(null);
}
let openPanel = null; let tocTab = 'toc';
function togglePanel(which) {
  const lookP = D.$('rd-look'); const tocP = D.$('rd-tocp');
  openPanel = openPanel === which ? null : which;
  lookP.hidden = openPanel !== 'look'; tocP.hidden = openPanel !== 'toc';
  if (openPanel === 'look') paintLookPanel();
  if (openPanel === 'toc') paintToc();
  if (openPanel) { showUi(true); hideSel(); }
}
function paintLookPanel() {
  const esc = D.esc; getLook();
  D.$('rd-look').innerHTML = `<div class="rd-panel-h"><span>Text and look</span><button class="rd-close" data-close aria-label="Close">×</button></div>
    <div class="rd-panel-b">
      <div class="rd-row rd-size"><button class="pill-btn" data-size="-1" aria-label="Smaller text"${look.size <= 0 ? ' disabled' : ''}><span class="rd-a small">A</span></button>
        <span class="rd-size-n">${SIZES2[look.size]} pt</span>
        <button class="pill-btn" data-size="1" aria-label="Bigger text"${look.size >= SIZES2.length - 1 ? ' disabled' : ''}><span class="rd-a">A</span></button></div>
      <div class="rd-row rd-modes" role="radiogroup" aria-label="How the pages move">${Object.entries(MODES).map(([k, label]) => `<button class="pill-btn${look.mode === k ? ' on' : ''}" data-mode="${k}" role="radio" aria-checked="${look.mode === k}">${esc(label)}</button>`).join('')}</div>
      <div class="rd-row rd-themes" role="radiogroup" aria-label="Theme">${Object.entries(THEMES).map(([k, label]) => `<button class="rd-sw rd-sw-${k}${look.theme === k ? ' on' : ''}" data-theme="${k}" role="radio" aria-checked="${look.theme === k}" title="${esc(label)}"><span>Aa</span><small>${esc(k === 'auto' ? 'Auto' : label)}</small></button>`).join('')}</div>
      <div class="rd-fonts" role="radiogroup" aria-label="Font">${Object.entries(FONTS).map(([k, [label, fam]]) => `<button class="pill-btn${look.font === k ? ' on' : ''}" data-font="${k}" role="radio" aria-checked="${look.font === k}" style="font-family:${esc(fam)}">${esc(label)}</button>`).join('')}</div>
      <div class="rd-row rd-spaces" role="radiogroup" aria-label="Line spacing">${Object.entries(SPACING).map(([k, [label]]) => `<button class="pill-btn${look.space === k ? ' on' : ''}" data-space="${k}" role="radio" aria-checked="${look.space === k}">${esc(label)}</button>`).join('')}</div>
      <label class="rd-row rd-just"><input type="checkbox" data-justify${look.justify ? ' checked' : ''}> <span>Straight edges on both sides</span></label>
    </div>`;
}
function onLookClick(e) {
  e.stopPropagation();
  const b = e.target.closest('button, input'); if (!b) return;
  if (b.dataset.close != null) { togglePanel(null); return; }
  if (b.dataset.mode) { // pages or scroll: the same spot, the other way
    if (look.mode === b.dataset.mode) return;
    const f = rd ? fracNow() : 0;
    look.mode = b.dataset.mode; saveLook(); applyLook(); paintLookPanel();
    if (rd) jump(rd.cur.idx, f);
    return;
  }
  if (b.dataset.size) look.size = Math.min(SIZES2.length - 1, Math.max(0, look.size + Number(b.dataset.size)));
  else if (b.dataset.theme) look.theme = b.dataset.theme;
  else if (b.dataset.font) look.font = b.dataset.font;
  else if (b.dataset.space) look.space = b.dataset.space;
  else if (b.dataset.justify != null) look.justify = b.checked;
  else return;
  saveLook(); applyLook(); paintLookPanel();
  if (rd) { relayout(); if (document.fonts?.ready) document.fonts.ready.then(() => { if (rd) relayout(); }); }
}
function paintToc() {
  const list = hlList(rd.name).slice().sort((a, b) => a.ch - b.ch || a.s - b.s);
  const tabs = `<div class="rd-tabs" role="tablist"><button class="pill-btn${tocTab === 'toc' ? ' on' : ''}" data-tab="toc" role="tab" aria-selected="${tocTab === 'toc'}">Contents</button><button class="pill-btn${tocTab === 'hl' ? ' on' : ''}" data-tab="hl" role="tab" aria-selected="${tocTab === 'hl'}">Highlights${list.length ? ` · ${list.length}` : ''}</button></div>`;
  let inner;
  if (tocTab === 'hl') {
    inner = list.length ? list.map((h) => `<button class="rd-hi" data-hl="${D.esc(h.id)}"><span class="rd-hi-bar" data-c="${D.esc(h.color)}"></span><span class="rd-hi-t"><span class="rd-hi-q">${D.esc(h.text)}</span>${h.note ? `<span class="rd-hi-n">${D.esc(h.note)}</span>` : ''}<small>${D.esc(labelAt(h.ch))} · ${Math.round((rd.cum[h.ch] / rd.total) * 100)}%</small></span></button>`).join('')
      : '<p class="rd-hi-none">Nothing marked yet. Hold your finger on a sentence (or drag over it with the mouse), then pick a colour.</p>';
  } else {
    const here = labelAt(rd.cur.idx, true); let onDone = false;
    inner = rd.book.toc.map((t, i) => { const on = !onDone && t.label === here && t.idx <= rd.cur.idx; if (on) onDone = true; return `<button class="rd-ti${on ? ' on' : ''}" data-i="${i}"><span>${D.esc(t.label)}</span><small>${Math.round((rd.cum[t.idx] / rd.total) * 100)}%</small></button>`; }).join('');
  }
  D.$('rd-tocp').innerHTML = `<div class="rd-panel-h"><span>${tocTab === 'hl' ? 'Highlights and notes' : 'Contents'}</span><button class="rd-close" data-close aria-label="Close">×</button></div>${tabs}<div class="rd-toc-list">${inner}</div>`;
  if (tocTab === 'toc') D.$('rd-tocp').querySelector('.on.rd-ti')?.scrollIntoView({ block: 'center' });
}
function onTocClick(e) {
  e.stopPropagation();
  if (e.target.closest('[data-close]')) { togglePanel(null); return; }
  const tab = e.target.closest('[data-tab]');
  if (tab) { tocTab = tab.dataset.tab; paintToc(); return; }
  const hi = e.target.closest('[data-hl]');
  if (hi) { const h = hlList(rd.name).find((x) => x.id === hi.dataset.hl); togglePanel(null); showUi(false); if (h) jump(h.ch, 0, '', h.id); return; }
  const b = e.target.closest('[data-i]'); if (!b) return;
  const t = rd.book.toc[b.dataset.i]; togglePanel(null); showUi(false); jump(t.idx, 0, t.frag);
}

// ----- highlights and notes -----
// A highlight is kept as where it starts and ends in the words of its part (counted in the cleaned page, which comes
// out the same every time), plus the words themselves for the list. Overlapping ones become one.
const HL = 'lair.books.hl'; // { [file]: { at, list: [{ id, ch, s, e, text, note, color, at }] } }, also in the helper
const HL_COLORS = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink' };
let hls = {}; let hlDirty = false; let hlTimer = 0; let selRange = null; let selT = 0;
const hlList = (name) => (Array.isArray(hls[name]?.list) ? hls[name].list : []);
async function syncHl(save) {
  const remote = (await D.edge('/data/highlights')).value?.items;
  const theirs = remote && typeof remote === 'object' ? remote : {};
  let mineNewer = false;
  for (const [n, h] of Object.entries(theirs)) if (!hls[n] || (h.at || 0) > (hls[n].at || 0)) hls[n] = h;
  for (const [n, h] of Object.entries(hls)) if (!theirs[n] || (h.at || 0) > (theirs[n].at || 0)) mineNewer = true;
  D.store.set(HL, hls);
  if (save && mineNewer) await D.edgeJSON('PUT', '/data/highlights', { value: { items: hls } });
}
function pushHl() { if (!hlDirty) return; hlDirty = false; clearTimeout(hlTimer); syncHl(true).catch(() => { hlDirty = true; }); }
function setHl(name, list) { hls[name] = { at: Date.now(), list }; D.store.set(HL, hls); hlDirty = true; clearTimeout(hlTimer); hlTimer = setTimeout(pushHl, 3000); }
function wrapHl(root, h) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let pos = 0; const hits = [];
  for (let n = walk.nextNode(); n && pos < h.e; n = walk.nextNode()) { const len = n.data.length; const a = Math.max(h.s, pos); const b = Math.min(h.e, pos + len); if (a < b) hits.push([n, a - pos, b - pos]); pos += len; }
  for (const [n, a, b] of hits) {
    let node = n; if (a > 0) node = node.splitText(a); if (b - a < node.data.length) node.splitText(b - a);
    if (!node.data.trim()) continue; // the space between two paragraphs
    const m = document.createElement('mark'); m.className = `rd-hl${h.note ? ' has-note' : ''}`; m.dataset.hl = h.id; m.dataset.c = HL_COLORS[h.color] ? h.color : 'yellow';
    node.replaceWith(m); m.appendChild(node);
  }
}
function unwrapHl(root, id) {
  root.querySelectorAll(`mark.rd-hl[data-hl="${CSS.escape(id)}"]`).forEach((m) => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); m.remove(); p.normalize(); });
}
function offsetsOf(root, range) {
  const pre = document.createRange(); pre.selectNodeContents(root); pre.setEnd(range.startContainer, range.startOffset);
  const s = pre.toString().length; return { s, e: s + range.toString().length };
}
function initHighlights() {
  hls = D.store.get(HL) || {};
  const bar = D.$('rd-sel');
  bar.innerHTML = `${Object.entries(HL_COLORS).map(([c, label]) => `<button type="button" class="rd-dot" data-hlc="${c}" aria-label="${label} highlight"></button>`).join('')}<button type="button" class="pill-btn" data-hlnote>${D.icon('edit')}Note</button>`;
  for (const ev of ['pointerdown', 'mousedown']) bar.addEventListener(ev, (e) => e.preventDefault()); // keep the words selected
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !selRange || !rd) return;
    const h = addHl(selRange, b.dataset.hlc || 'yellow');
    window.getSelection()?.removeAllRanges(); hideSel();
    if (h && b.dataset.hlnote != null) editHl(h.id, true);
  });
  document.addEventListener('selectionchange', () => { clearTimeout(selT); selT = setTimeout(checkSel, 160); });
}
function hideSel() { const bar = D.$('rd-sel'); if (bar) bar.hidden = true; selRange = null; }
function checkSel() {
  const sel = window.getSelection();
  if (!rd || !active() || !sel || sel.isCollapsed || !sel.rangeCount) { hideSel(); return; }
  const r = sel.getRangeAt(0);
  if (!rd.cur.el.contains(r.commonAncestorContainer) || !r.toString().trim()) { hideSel(); return; }
  selRange = r.cloneRange();
  const bar = D.$('rd-sel'); bar.classList.toggle('up', !!rd.ui); bar.hidden = false;
}
function addHl(range, color) {
  endCurl();
  const root = rd.cur.el; const r = range.cloneRange();
  if (!root.contains(r.startContainer)) r.setStart(root, 0);
  if (!root.contains(r.endContainer)) r.setEnd(root, root.childNodes.length);
  let { s, e } = offsetsOf(root, r);
  const words = r.toString(); s += words.length - words.trimStart().length; e -= words.length - words.trimEnd().length;
  if (e <= s) return null;
  let list = hlList(rd.name).slice(); let note = '';
  const over = list.filter((h) => h.ch === rd.cur.idx && h.s < e && h.e > s);
  for (const h of over) { s = Math.min(s, h.s); e = Math.max(e, h.e); if (!note && h.note) note = h.note; unwrapHl(root, h.id); }
  list = list.filter((h) => !over.includes(h));
  const h = { id: `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ch: rd.cur.idx, s, e, text: root.textContent.slice(s, e).replace(/\s+/g, ' ').trim().slice(0, 400), note, color, at: Date.now() };
  list.push(h); setHl(rd.name, list); wrapHl(root, h); dropTwins(); twinSoon();
  return h;
}
function editHl(id, fresh = false) {
  if (!rd) return;
  const name = rd.name; const h = hlList(name).find((x) => x.id === id); if (!h) return;
  let color = HL_COLORS[h.color] ? h.color : 'yellow';
  const body = D.openSheet(fresh ? 'Add a note' : h.note ? 'Note' : 'Highlight', `<blockquote class="bk-quote" data-c="${color}">${D.esc(h.text)}</blockquote>
    <div class="bk-colors" role="radiogroup" aria-label="Colour">${Object.entries(HL_COLORS).map(([c, label]) => `<button type="button" class="bk-color${c === color ? ' on' : ''}" data-c="${c}" role="radio" aria-checked="${c === color}" aria-label="${label}"></button>`).join('')}</div>
    <label class="field"><span>Your note</span><textarea id="bk-note" rows="4" maxlength="2000" placeholder="A thought about this…">${D.esc(h.note || '')}</textarea></label>
    <div class="bk-sheet-btns"><button type="button" class="btn btn-primary" data-save>Save</button><button type="button" class="btn" data-copy>Copy words</button><button type="button" class="btn danger-text" data-del>Remove</button></div>`);
  if (fresh) setTimeout(() => body.querySelector('#bk-note')?.focus(), 250);
  const mine = body.querySelector('.bk-quote'); // the sheet is shared: only act while this one is showing
  body.onclick = async (e) => {
    if (!mine.isConnected) return;
    const c = e.target.closest('[data-c].bk-color');
    if (c) { color = c.dataset.c; body.querySelectorAll('.bk-color').forEach((x) => { x.classList.toggle('on', x === c); x.setAttribute('aria-checked', String(x === c)); }); body.querySelector('.bk-quote').dataset.c = color; return; }
    if (e.target.closest('[data-copy]')) { try { await navigator.clipboard.writeText(h.text); D.showToast('Copied', 'success'); } catch { D.showToast('Could not copy here.', 'error'); } return; }
    const save = e.target.closest('[data-save]'); const del = e.target.closest('[data-del]');
    if (!save && !del) return;
    const list = hlList(name).filter((x) => x.id !== id);
    const on = rd && rd.name === name && rd.cur.idx === h.ch;
    if (on) unwrapHl(rd.cur.el, id);
    if (save) { const nh = { ...h, color, note: body.querySelector('#bk-note').value.trim().slice(0, 2000), at: Date.now() }; list.push(nh); if (on) wrapHl(rd.cur.el, nh); }
    if (on) { dropTwins(); twinSoon(); }
    setHl(name, list); D.closeSheet();
    if (del) D.showToast('Highlight removed');
  };
}

// ----- opening and closing -----
async function bookFile(b) {
  const cache = 'caches' in window ? await caches.open(KEPT).catch(() => null) : null;
  const saved = cache && (await cache.match(keptKey(b.name)));
  if (saved) return saved.blob();
  if (!b.url) throw Object.assign(new Error('Your PC is asleep.'), { offline: true });
  let res;
  try { res = await D.fetchWithAuth(D.PC + b.url); } catch { throw Object.assign(new Error('Your PC is asleep.'), { offline: true }); }
  if (!res.ok) throw new Error('The book could not be fetched from your PC.');
  const blob = await res.blob();
  if (cache) cache.put(keptKey(b.name), new Response(blob, { headers: { 'Content-Type': 'application/epub+zip', 'Content-Length': String(blob.size) } })).then(() => keptNames.add(b.name)).catch(() => {}); // kept here for next time; fine if there is no room
  return blob;
}
async function openBook(b, at = {}) {
  if (!isEpub(b.name)) { // PDFs open in the device's own PDF viewer
    if (!b.url) return D.showToast('Your PC is asleep. PDFs open when it is on.', 'error');
    mark(b.name, { title: marks[b.name]?.title || tidy(b.name) }); push();
    return window.open(D.PC + b.url, '_blank', 'noopener');
  }
  D.showToast('Opening…');
  try {
    const book = await openEpub(await bookFile(b));
    await Promise.all([sync(false).catch(() => {}), syncHl(false).catch(() => {})]); // the owner's place and highlights from the owner's other device, if newer
    closeBook();
    const m = marks[b.name] || {};
    const sizes = book.spine.map((f) => Math.max(1, book.zip.usize(f) || 1)); const cum = [0];
    for (const s of sizes) cum.push(cum[cum.length - 1] + s);
    rd = { name: b.name, book, cum, total: cum[cum.length - 1], cur: null, page: 0, ui: false, busy: false, token: 0, nb: new Map(), ready: new Map() };
    const title = book.title || m.title || tidy(b.name);
    if (m.title !== title || (book.author && m.author !== book.author)) mark(b.name, { title, author: book.author || m.author || '' });
    D.$('rd-title').textContent = title; if (RM.on) RM.back('reader', { url: covers.get(b.name) || '', kind: 'blur', hue: hue(b.name) });
    applyLook(); tocTab = 'toc';
    D.openView('reader');
    const h = at.hl && hlList(b.name).find((x) => x.id === at.hl);
    if (h) await jump(h.ch, 0, '', h.id);
    else await jump(Math.min(Math.max(0, m.ch | 0), book.spine.length - 1), Number(m.frac) || 0);
    if (document.fonts?.ready) document.fonts.ready.then(() => { if (rd && active()) relayout(); });
    if (book.cover && !pcOff && (!covers.has(b.name) || cvOf(b.name) === 'auto')) ownCover(b.name, book).catch(() => {}); // the book's own cover beats one found by itself
    else if (web[b.name]?.on && book.cover) coverFromBook(b.name, book).catch(() => {}); // a cover for the website, if it has none yet
  } catch (e) { D.showToast(e.offline ? 'Your PC is asleep, and this book is not on this device yet.' : e.message, 'error'); }
}
function closeBook() {
  if (!rd) return;
  endCurl(); dropTwins();
  for (const p of rd.nb.values()) p.then((c) => { for (const u of c.urls) URL.revokeObjectURL(u); }).catch(() => {});
  rd = null; D.$('rd-clip').replaceChildren(); showUiReset();
}
function showUiReset() { D.$('view-reader').classList.remove('ui'); openPanel = null; D.$('rd-look').hidden = true; D.$('rd-tocp').hidden = true; hideSel(); }

// ================= the owner's shelf on the website (16 Dec 2026
// ) =================
// What the owner ticks is kept with the owner's places in the helper (/data/books, value.web), so every device knows. The homepage
// only ever gets the title, writer, how far the owner is, and the owner's note (helper /shelf, shown at /public/books), plus a small
// cover. Never the book itself.
const WEB = 'lair.books.web'; // { [file]: { on, note, status, at } }
const WEB_SENT = 'lair.books.websent'; // what was last sent, so nothing goes up when nothing changed
const WEB_STATUS = { auto: 'Follow my reading', reading: 'Reading now', read: 'Read', shelf: 'On my shelf' };
let web = {}; let webReady = false; let pubTimer = 0;
const ids = new Map();
async function bookId(name) {
  if (!ids.has(name)) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`lair-book:${name}`))); ids.set(name, `b${[...h.slice(0, 10)].map((x) => x.toString(16).padStart(2, '0')).join('')}`); }
  return ids.get(name);
}
const webCount = () => Object.values(web).filter((w) => w?.on).length;
async function webItems() {
  const out = [];
  for (const [name, w] of Object.entries(web)) {
    if (!w?.on) continue;
    const m = marks[name] || {};
    const status = WEB_STATUS[w.status] && w.status !== 'auto' ? w.status : m.pct >= 0.99 ? 'read' : m.pct > 0 ? 'reading' : 'shelf';
    const it = { id: await bookId(name), title: m.title || tidy(name), author: m.author || '', status, note: w.note || '', at: Math.max(m.at || 0, w.at || 0) };
    if (status === 'reading' && m.pct > 0) it.pct = Math.min(99, Math.round(m.pct * 100));
    out.push([name, it]);
  }
  return out.sort((a, b) => b[1].at - a[1].at);
}
function publishSoon() { clearTimeout(pubTimer); pubTimer = setTimeout(() => publish().catch(() => {}), 800); }
async function publish() {
  if (!webReady) return; // only once the ticks from the owner's other devices are in, so an empty list never wipes the website
  const pairs = await webItems(); const items = pairs.map(([, it]) => it);
  const sig = JSON.stringify(items.map(({ at, ...x }) => x));
  const sent = D.store.get(WEB_SENT) || {};
  let shown = sent.covers || {};
  if (sig !== sent.sig) { const r = await D.edgeJSON('PUT', '/shelf', { items }); shown = r.covers || {}; D.store.set(WEB_SENT, { sig, covers: shown }); }
  for (const [name, it] of pairs) { // small covers, for books that have one on the PC and none on the website yet
    if (shown[it.id] || !covers.get(name)) continue;
    try {
      const res = await D.fetchWithAuth(covers.get(name)); if (!res.ok) continue;
      const r = await D.edge(`/shelf/cover/${it.id}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: await coverJpeg(await res.blob(), 360) });
      shown[it.id] = r.added; D.store.set(WEB_SENT, { sig, covers: shown });
    } catch {}
  }
}
async function coverFromBook(name, book) {
  const id = await bookId(name); const sent = D.store.get(WEB_SENT) || {};
  if (sent.covers?.[id] || covers.get(name)) return;
  await publish();
  if ((D.store.get(WEB_SENT) || {}).covers?.[id]) return;
  const r = await D.edge(`/shelf/cover/${id}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: await coverJpeg(await book.zip.read(book.cover), 360) });
  const now = D.store.get(WEB_SENT) || {}; D.store.set(WEB_SENT, { ...now, covers: { ...(now.covers || {}), [id]: r.added } });
}
function webSheet(only) {
  const titleOf = (x) => marks[x.name]?.title || tidy(x.name);
  const list = (books || []).filter((x) => !only || x.name === only).sort((x, y) => titleOf(x).localeCompare(titleOf(y)));
  if (!list.length) { D.showToast(pcOff ? 'Your PC is asleep. Try again when it is on.' : 'Add a book first.'); return; }
  const row = (x) => {
    const w = web[x.name] || {}; const m = marks[x.name] || {};
    return `<div class="bk-web-row" data-name="${D.esc(x.name)}">
      <label class="bk-web-top"><input type="checkbox" data-on${w.on ? ' checked' : ''}><span class="bk-web-t"><b>${D.esc(titleOf(x))}</b>${m.author ? `<small>${D.esc(m.author)}</small>` : ''}</span></label>
      <div class="bk-web-more"${w.on ? '' : ' hidden'}>
        <label class="field"><span>Shows as</span><select data-status>${Object.entries(WEB_STATUS).map(([k, label]) => `<option value="${k}"${(w.status || 'auto') === k ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="field"><span>Your note (optional, everyone can read it)</span><textarea data-note rows="2" maxlength="1500" placeholder="What you thought of it…">${D.esc(w.note || '')}</textarea></label>
      </div></div>`;
  };
  const body = D.openSheet(only ? 'On your website' : 'Books on your website', `<p class="sheet-note">Ticked books show on your homepage under Books: the cover, title, writer, how far you are and your note. The book itself never goes there.</p>
    <div class="bk-web-list">${list.map(row).join('')}</div>
    <div class="bk-sheet-btns"><button type="button" class="btn btn-primary" data-websave>Save</button></div>`);
  body.onchange = (e) => { const on = e.target.closest('[data-on]'); if (on) on.closest('.bk-web-row').querySelector('.bk-web-more').hidden = !on.checked; };
  body.querySelector('[data-websave]').addEventListener('click', async () => {
    let changed = false;
    for (const r of body.querySelectorAll('.bk-web-row')) {
      const name = r.dataset.name; const old = web[name] || {};
      const now = { on: r.querySelector('[data-on]').checked, status: r.querySelector('[data-status]').value, note: r.querySelector('[data-note]').value.trim().slice(0, 1500) };
      if (!!old.on !== now.on || (now.on && ((old.status || 'auto') !== now.status || (old.note || '') !== now.note))) { web[name] = { ...now, at: Date.now() }; changed = true; }
    }
    D.closeSheet();
    if (!changed) return;
    D.store.set(WEB, web); dirty = true; paintShelf();
    try { await sync(true); webReady = true; await publish(); D.showToast(webCount() ? `Saved. Your homepage shows ${webCount()} ${webCount() === 1 ? 'book' : 'books'}.` : 'Saved. Books is off your homepage.', 'success'); }
    catch (e) { dirty = true; D.showToast(e.offline ? 'Saved here. It goes to your website when there is a connection.' : e.message, 'error'); }
  });
}
