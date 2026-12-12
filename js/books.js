// Books, owner only: a shelf of his own ebooks (EPUB and PDF) and a reader for the EPUBs.
// Loaded by lair.js the first time Books is opened.
// The books are ordinary files on the PC in Files/Books (covers beside them in Files/Books/Covers), so no
// change was needed on the PC. An EPUB that has been opened is kept on that device (Cache Storage
// "lair-books-v1"), so it opens again with the PC off. Where he stopped is kept in the helper (/data/books).
let D; // what lair.js hands over

const DIR = 'Files/Books';
const COVERS = 'Files/Books/Covers';
const KEPT = 'lair-books-v1';
const MARKS = 'lair.books'; // { [file name]: { title, author, ch, frac, pct, at } }, also in the helper
const SIZE = 'lair.books.size';
const SIZES = [15, 17, 19, 21, 24, 27];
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
  D.$('books-add').addEventListener('click', () => D.$('books-input').click());
  D.$('books-input').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; addBooks(files); });
  D.$('books-grid').addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]'); const open = e.target.closest('[data-open]');
    const b = (books || []).find((x) => x.name === (more || open)?.closest('.bk')?.dataset.name); if (!b) return;
    if (more) bookMenu(b); else openBook(b);
  });
  D.$('rd-back').addEventListener('click', () => D.openView('books'));
  D.$('rd-toc').addEventListener('click', tocSheet);
  D.$('rd-smaller').addEventListener('click', () => resize(-1));
  D.$('rd-bigger').addEventListener('click', () => resize(1));
  D.$('rd-prev').addEventListener('click', () => turn(-1));
  D.$('rd-next').addEventListener('click', () => turn(1));
  D.$('rd-page').addEventListener('click', onPageClick);
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && rd) { notePlace(); push(); } });
  document.addEventListener('keydown', (e) => {
    if (!rd || !D.$('view-reader').classList.contains('active') || document.querySelector('.overlay.active') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight') turn(1); else if (e.key === 'ArrowLeft') turn(-1);
  });
  applySize();
}
export function show(view) {
  if (view === 'books') { paintShelf(); loadShelf(); }
  if (view === 'reader' && !rd) D.openView('books'); // nothing open (a reload): back to the shelf
}
export function leave() { if (rd) { notePlace(); push(); } }
// Search everything opens a book it found in Files/Books
export function openFile(it) { return openBook({ name: it.name, path: it.path, url: it.url, size: it.size, modified: it.modified }); }

// ================= where he stopped, shared between his devices =================
function keepMarks() {
  const names = Object.keys(marks);
  if (names.length > 300) for (const n of names.sort((a, b) => (marks[a].at || 0) - (marks[b].at || 0)).slice(0, names.length - 300)) delete marks[n];
  D.store.set(MARKS, marks);
}
// the newer of the two wins, book by book
async function sync(save) {
  const remote = (await D.edge('/data/books')).value?.items;
  const theirs = remote && typeof remote === 'object' ? remote : {};
  let mineNewer = false;
  for (const [name, m] of Object.entries(theirs)) if (!marks[name] || (m.at || 0) > (marks[name].at || 0)) marks[name] = m;
  for (const [name, m] of Object.entries(marks)) if (!theirs[name] || (m.at || 0) > (theirs[name].at || 0)) mineNewer = true;
  keepMarks();
  if (save && mineNewer) await D.edgeJSON('PUT', '/data/books', { value: { items: marks } });
}
function push() {
  if (!dirty) return; dirty = false; clearTimeout(pushTimer);
  sync(true).catch(() => { dirty = true; }); // no signal: it goes up the next time
}
function mark(name, patch) { marks[name] = { ...(marks[name] || {}), ...patch, at: Date.now() }; keepMarks(); dirty = true; }

// ================= the shelf =================
async function keptList() {
  if (!('caches' in window)) return new Set();
  const cache = await caches.open(KEPT);
  return new Set((await cache.keys()).map((r) => decodeURIComponent(new URL(r.url).pathname.slice('/_book/'.length))));
}
// The last shelf is kept on this device and shown at once (Dec 2026: the shelf sat empty on his work laptop until the PC
// answered). Its links carry the PC's pass, so a copy older than 12 hours is not used.
const SHELF = 'lair.shelf';
function recallShelf() {
  try { const s = JSON.parse(localStorage.getItem(SHELF)); if (s && Array.isArray(s.books) && Date.now() - s.at < 12 * 3600_000) { books = s.books; covers = new Map(s.covers || []); } } catch {}
}
function keepShelf() { try { localStorage.setItem(SHELF, JSON.stringify({ at: Date.now(), books, covers: [...covers] })); } catch {} }
async function loadShelf() {
  if (!books) { recallShelf(); if (books) paintShelf(); }
  keptNames = await keptList().catch(() => new Set());
  sync(false).then(paintShelf).catch(() => {});
  try {
    // both lists at once (the Covers folder may not be there yet)
    const [d, c] = await Promise.all([
      D.api(`/api/drive/list?path=${encodeURIComponent(DIR)}`).catch((e) => { if (e.status === 404) return { items: [] }; throw e; }),
      D.api(`/api/drive/list?path=${encodeURIComponent(COVERS)}`).catch(() => ({ items: [] })),
    ]);
    books = d.items.filter((it) => it.type === 'file' && IS_BOOK.test(it.name));
    pcOff = false;
    covers = new Map();
    for (const it of c.items) if (it.type === 'file' && (it.thumb || it.url)) covers.set(it.name.replace(/\.jpg$/i, ''), D.PC + (it.preview || it.url));
    keepShelf();
  } catch (e) {
    if (!e.offline) { D.showToast(e.message, 'error'); return; }
    pcOff = true;
    books = [...keptNames].map((name) => ({ name, kept: true }));
  }
  paintShelf();
}
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
function paintShelf() {
  const box = D.$('books-grid'); const note = D.$('books-note');
  if (!books) { box.innerHTML = ''; note.textContent = 'Opening the shelf…'; note.hidden = false; return; }
  note.hidden = !pcOff && books.length > 0;
  note.textContent = pcOff ? (books.length ? 'Your PC is asleep. These are the books kept on this device.' : 'Your PC is asleep, and no book has been opened on this device yet.') : 'No books yet. Press + to add EPUB or PDF files you own.';
  const list = [...books].sort((a, b) => (marks[b.name]?.at || 0) - (marks[a.name]?.at || 0) || tidy(a.name).localeCompare(tidy(b.name)));
  box.innerHTML = list.map((b) => {
    const m = marks[b.name] || {}; const title = m.title || tidy(b.name); const cover = covers.get(b.name);
    const pct = isEpub(b.name) && m.pct > 0 ? `${Math.max(1, Math.round(m.pct * 100))}%` : '';
    const sub = [m.author, isEpub(b.name) ? '' : 'PDF'].filter(Boolean).join(' · ');
    return `<div class="bk" data-name="${D.esc(b.name)}">
      <button class="bk-cover" data-open aria-label="Open ${D.esc(title)}" style="--bk-h:${hue(b.name)}">
        ${cover ? `<img src="${D.esc(cover)}" alt="" loading="lazy">` : `<span class="bk-drawn"><b>${D.esc(title)}</b>${m.author ? `<i>${D.esc(m.author)}</i>` : ''}</span>`}
        ${pct ? `<span class="bk-pct">${pct}</span>` : ''}
      </button>
      <div class="bk-meta"><span class="bk-text"><span class="bk-title">${D.esc(title)}</span>${sub ? `<span class="bk-sub">${D.esc(sub)}</span>` : ''}</span>
        <button class="bk-more" data-more aria-label="More for ${D.esc(title)}">${D.icon('more')}</button></div>
    </div>`;
  }).join('');
  box.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { const b = img.closest('.bk'); const m = marks[b.dataset.name] || {}; img.outerHTML = `<span class="bk-drawn"><b>${D.esc(m.title || tidy(b.dataset.name))}</b></span>`; }));
}
function bookMenu(b) {
  const title = marks[b.name]?.title || tidy(b.name);
  const acts = [{ label: isEpub(b.name) ? (marks[b.name]?.pct > 0 ? 'Carry on reading' : 'Read') : 'Open', icon: 'book', run: () => openBook(b) }];
  if (isEpub(b.name) && marks[b.name]?.pct > 0) acts.push({ label: 'Start from the beginning', icon: 'undo', run: () => { mark(b.name, { ch: 0, frac: 0, pct: 0 }); push(); openBook(b); } });
  if (b.download) acts.push({ label: 'Download the file', icon: 'save', run: () => { const a = document.createElement('a'); a.href = D.PC + b.download; a.download = b.name; document.body.appendChild(a); a.click(); a.remove(); } });
  if (keptNames.has(b.name)) acts.push({ label: 'Take off this device', icon: 'x', run: async () => { await (await caches.open(KEPT)).delete(keptKey(b.name)); D.showToast('Taken off this device. It is still on your PC.'); loadShelf(); } });
  if (!pcOff) acts.push({ label: 'Delete', icon: 'x', danger: true, run: async () => {
    if (!(await D.showConfirm(`Delete ${title}?`, 'The book goes to the recycle bin on your PC, and off this device.', 'Delete'))) return;
    try {
      await D.postJSON('/api/drive/delete', { path: b.path });
      if (covers.has(b.name)) await D.postJSON('/api/drive/delete', { path: `${COVERS}/${b.name}.jpg` }).catch(() => {});
      if ('caches' in window) await (await caches.open(KEPT)).delete(keptKey(b.name)).catch(() => {});
      delete marks[b.name]; keepMarks();
      await D.edgeJSON('PUT', '/data/books', { value: { items: marks } }).catch(() => {});
      D.showToast('Moved to the recycle bin', 'success'); loadShelf();
    } catch (e) { D.showToast(e.message, 'error'); }
  } });
  D.actionSheet(title, acts);
}

// ================= adding books =================
const ensure = (path, name) => D.postJSON('/api/drive/mkdir', { path, name }).catch((e) => { if (e.status !== 409) throw e; });
async function addBooks(files) {
  const good = files.filter((f) => IS_BOOK.test(f.name));
  if (!good.length) { if (files.length) D.showToast('Books need to be EPUB or PDF files.', 'error'); return; }
  if (good.length < files.length) D.showToast('Only the EPUB and PDF files are being added.');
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
async function coverJpeg(blob) {
  const img = await createImageBitmap(blob);
  const k = Math.min(1, 480 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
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
    files.set(dec.decode(new Uint8Array(cd.buffer, o + 46, n)), { method: cd.getUint16(o + 10, true), size: cd.getUint32(o + 20, true), at: cd.getUint32(o + 42, true) });
    o += 46 + n + cd.getUint16(o + 30, true) + cd.getUint16(o + 32, true);
  }
  return {
    has: (name) => files.has(name),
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
  return { zip, spine, toc, cover, title: firstText(opf, 'title'), author: firstText(opf, 'creator') };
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

// ================= the reader =================
let rd = null; // { name, book, idx, urls, token }
let scrollTimer = 0;
const scroller = () => document.scrollingElement || document.documentElement;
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
async function openBook(b) {
  if (!isEpub(b.name)) { // PDFs open in the device's own PDF viewer
    if (!b.url) return D.showToast('Your PC is asleep. PDFs open when it is on.', 'error');
    mark(b.name, { title: marks[b.name]?.title || tidy(b.name) }); push();
    return window.open(D.PC + b.url, '_blank', 'noopener');
  }
  D.showToast('Opening…');
  try {
    const book = await openEpub(await bookFile(b));
    await sync(false).catch(() => {}); // the place from his other device, if it is newer
    closeBook();
    const m = marks[b.name] || {};
    rd = { name: b.name, book, idx: Math.min(Math.max(0, m.ch | 0), book.spine.length - 1), urls: [], token: 0 };
    const title = book.title || m.title || tidy(b.name);
    if (m.title !== title || (book.author && m.author !== book.author)) mark(b.name, { title, author: book.author || m.author || '' });
    D.$('rd-title').textContent = title;
    D.openView('reader');
    await paintChapter(Number(m.frac) || 0);
  } catch (e) { D.showToast(e.offline ? 'Your PC is asleep, and this book is not on this device yet.' : e.message, 'error'); }
}
function closeBook() { if (!rd) return; for (const u of rd.urls) URL.revokeObjectURL(u); rd = null; D.$('rd-page').innerHTML = ''; }
async function paintChapter(frac = 0, frag = '') {
  const me = ++rd.token; const book = rd.book; const file = book.spine[rd.idx];
  const page = D.$('rd-page');
  const text = await book.zip.text(file);
  let doc = xml(text, 'application/xhtml+xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.getElementsByTagNameNS('*', 'body')[0]) doc = xml(text, 'text/html');
  const body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
  const urls = []; const fresh = document.createDocumentFragment();
  await clean(body, fresh, { zip: book.zip, file, urls });
  if (!rd || me !== rd.token) { for (const u of urls) URL.revokeObjectURL(u); return; } // he turned again while this loaded
  for (const u of rd.urls) URL.revokeObjectURL(u);
  rd.urls = urls;
  page.innerHTML = ''; page.appendChild(fresh);
  if (!page.textContent.trim() && !page.querySelector('img')) page.innerHTML = '<p class="soft">This part is empty.</p>';
  await Promise.race([Promise.all([...page.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
  if (!rd || me !== rd.token) return;
  const s = scroller(); const target = frag ? document.getElementById(`bk-${frag}`) : null;
  if (target) target.scrollIntoView({ block: 'start' }); else s.scrollTop = frac > 0 ? frac * Math.max(0, s.scrollHeight - window.innerHeight) : 0;
  paintBar(); notePlace();
}
function place() {
  const s = scroller(); const room = s.scrollHeight - window.innerHeight;
  const frac = room > 20 ? Math.min(1, Math.max(0, s.scrollTop / room)) : 0;
  return { frac, pct: Math.min(1, (rd.idx + frac) / rd.book.spine.length) };
}
// which line of the contents he is in: within a part, the last heading he has scrolled to
function whereNow() {
  const mine = rd.book.toc.filter((t) => t.idx === rd.idx); let pick = null;
  for (const t of mine) { const el = t.frag && document.getElementById(`bk-${t.frag}`); if (!t.frag || (el && el.getBoundingClientRect().top < window.innerHeight * 0.4)) pick = t; }
  return pick || [...rd.book.toc].reverse().find((t) => t.idx < rd.idx) || mine[0] || null;
}
function paintBar() {
  const n = rd.book.spine.length; const { pct } = place();
  const here = whereNow();
  D.$('rd-where').textContent = `${here ? here.label : `Part ${rd.idx + 1}`} · ${Math.round(pct * 100)}%`;
  D.$('rd-prev').disabled = rd.idx === 0; D.$('rd-next').disabled = rd.idx >= n - 1;
  D.$('rd-fill').style.width = `${Math.round(pct * 1000) / 10}%`;
}
function notePlace() {
  if (!rd || !D.$('view-reader').classList.contains('active')) return;
  const { frac, pct } = place(); const m = marks[rd.name] || {};
  if (m.ch === rd.idx && Math.abs((m.frac || 0) - frac) < 0.004) return;
  mark(rd.name, { ch: rd.idx, frac: Math.round(frac * 1000) / 1000, pct: Math.round(pct * 1000) / 1000 });
  clearTimeout(pushTimer); pushTimer = setTimeout(push, 20000); // up to the helper now and then, not on every scroll
}
function onScroll() {
  if (!rd || scrollTimer || !D.$('view-reader').classList.contains('active')) return;
  scrollTimer = setTimeout(() => { scrollTimer = 0; if (rd && D.$('view-reader').classList.contains('active')) { paintBar(); notePlace(); } }, 700);
}
async function turn(step, frac = 0, frag = '') {
  if (!rd) return; const to = rd.idx + step;
  if (to < 0 || to >= rd.book.spine.length) return;
  rd.idx = to;
  try { await paintChapter(frac, frag); push(); } catch (e) { D.showToast(e.message, 'error'); }
}
function onPageClick(e) {
  const a = e.target.closest('a'); if (!a || a.target === '_blank') return;
  e.preventDefault(); if (!rd) return;
  const idx = rd.book.spine.indexOf(a.dataset.file || rd.book.spine[rd.idx]);
  if (idx < 0) return;
  if (idx === rd.idx) { const t = a.dataset.frag && document.getElementById(`bk-${a.dataset.frag}`); if (t) t.scrollIntoView({ block: 'start' }); return; }
  turn(idx - rd.idx, 0, a.dataset.frag || '');
}
function tocSheet() {
  if (!rd) return;
  const here = whereNow();
  const body = D.openSheet('Contents', `<div class="sheet-group rd-toc">${rd.book.toc.map((t, i) => `<button class="sheet-btn${t === here ? ' on' : ''}" data-i="${i}">${D.esc(t.label)}</button>`).join('')}</div>`);
  body.querySelector('.on')?.scrollIntoView({ block: 'center' });
  body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { const t = rd.book.toc[b.dataset.i]; D.closeSheet(); turn(t.idx - rd.idx, 0, t.frag).then(() => { if (t.idx === rd.idx && t.frag) document.getElementById(`bk-${t.frag}`)?.scrollIntoView({ block: 'start' }); }); }));
}
function applySize() {
  const i = Math.min(SIZES.length - 1, Math.max(0, Number(D.store.get(SIZE) ?? 2)));
  D.$('rd-page').style.fontSize = `${SIZES[i]}px`;
  D.$('rd-smaller').disabled = i === 0; D.$('rd-bigger').disabled = i === SIZES.length - 1;
  return i;
}
function resize(step) {
  const keep = rd ? place().frac : 0;
  D.store.set(SIZE, Math.min(SIZES.length - 1, Math.max(0, applySize() + step))); applySize();
  const s = scroller(); s.scrollTop = keep * Math.max(0, s.scrollHeight - window.innerHeight); // stay at the same spot in the text
}
