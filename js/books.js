// Books, owner only: a shelf of his own ebooks (EPUB and PDF) and a reader for the EPUBs.
// Loaded by lair.js the first time Books is opened.
// The books are ordinary files on the PC in Files/Books (covers beside them in Files/Books/Covers), so no
// change was needed on the PC. An EPUB that has been opened is kept on that device (Cache Storage
// "lair-books-v1"), so it opens again with the PC off. Where he stopped is kept in the helper (/data/books).
// 15 Dec 2026 (his ask: like the Books app on the iPhone): the shelf has Continue reading on top and a sortable
// library; the reader is full screen and turns pages (below).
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
  D.$('books-add').addEventListener('click', () => D.$('books-input').click());
  D.$('books-input').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; addBooks(files); });
  D.$('view-books').addEventListener('click', (e) => {
    const sort = e.target.closest('[data-sort]');
    if (sort) { D.store.set(SORT, sort.dataset.sort); paintShelf(); return; }
    const more = e.target.closest('[data-more]'); const open = e.target.closest('[data-open]');
    const b = (books || []).find((x) => x.name === (more || open)?.closest('[data-name]')?.dataset.name); if (!b) return;
    if (more) bookMenu(b); else openBook(b);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && rd) { notePlace(); push(); } });
  initReader();
}
export function show(view) {
  if (view === 'books') { paintShelf(); loadShelf(); }
  if (view === 'reader' && !rd) D.openView('books'); // nothing open (a reload): back to the shelf
}
export function leave() { if (rd) { notePlace(); push(); showUiReset(); } }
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
function paintShelf() {
  const box = D.$('books-grid'); const note = D.$('books-note'); const now = D.$('books-now'); const head = D.$('books-head');
  if (!books) { box.innerHTML = ''; now.hidden = true; head.hidden = true; note.textContent = 'Opening the shelf…'; note.hidden = false; return; }
  note.hidden = !pcOff && books.length > 0;
  note.textContent = pcOff ? (books.length ? 'Your PC is asleep. These are the books kept on this device.' : 'Your PC is asleep, and no book has been opened on this device yet.') : 'No books yet. Press + to add EPUB or PDF files you own.';
  const sort = SORTS[D.store.get(SORT)] ? D.store.get(SORT) : 'recent';
  const titleOf = (x) => marks[x.name]?.title || tidy(x.name);
  const list = [...books].sort((x, y) => sort === 'title' ? titleOf(x).localeCompare(titleOf(y))
    : sort === 'author' ? (marks[x.name]?.author || '~').localeCompare(marks[y.name]?.author || '~') || titleOf(x).localeCompare(titleOf(y))
    : (marks[y.name]?.at || 0) - (marks[x.name]?.at || 0) || titleOf(x).localeCompare(titleOf(y)));
  // Continue reading: the book read last that isn't finished
  const cur = [...books].filter((x) => isEpub(x.name) && marks[x.name]?.pct > 0 && marks[x.name].pct < 0.99).sort((x, y) => (marks[y.name].at || 0) - (marks[x.name].at || 0))[0];
  now.hidden = !cur;
  if (cur) {
    const m = marks[cur.name]; const title = titleOf(cur); const p = Math.max(1, Math.round(m.pct * 100));
    now.innerHTML = `<div class="bk-now-h">Continue reading</div>
      <div class="bk-now-in" data-name="${D.esc(cur.name)}">
        <button class="bk-cover bk-now-cover" data-open aria-label="Carry on reading ${D.esc(title)}" style="--bk-h:${hue(cur.name)}">${coverHtml(cur, title, m.author)}</button>
        <div class="bk-now-text">
          <span class="bk-now-kicker">Continue reading</span>
          <span class="bk-now-title">${D.esc(title)}</span>
          ${m.author ? `<span class="bk-now-author">${D.esc(m.author)}</span>` : ''}
          <span class="bk-now-prog"><span class="bar"><span class="bar-fill" style="width:${p}%"></span></span><span>${p}%</span></span>
          <button class="btn btn-primary bk-now-go" data-open>Continue</button>
        </div>
      </div>`;
  }
  head.hidden = !books.length;
  head.querySelector('.bk-sort').innerHTML = Object.entries(SORTS).map(([k, label]) => `<button class="pill-btn${k === sort ? ' on' : ''}" data-sort="${k}" aria-pressed="${k === sort}">${label}</button>`).join('');
  box.innerHTML = list.map((x) => {
    const m = marks[x.name] || {}; const title = titleOf(x);
    return `<div class="bk" data-name="${D.esc(x.name)}">
      <button class="bk-cover" data-open aria-label="Open ${D.esc(title)}" style="--bk-h:${hue(x.name)}">${coverHtml(x, title, m.author)}</button>
      <div class="bk-meta"><span class="bk-text"><span class="bk-title">${D.esc(title)}</span>${m.author ? `<span class="bk-sub">${D.esc(m.author)}</span>` : ''}<span class="bk-state">${stateHtml(x, m)}</span></span>
        <button class="bk-more" data-more aria-label="More for ${D.esc(title)}">${D.icon('more')}</button></div>
    </div>`;
  }).join('');
  D.$('view-books').querySelectorAll('.bk-cover img').forEach((img) => img.addEventListener('error', () => { const el = img.closest('[data-name]'); const m = marks[el.dataset.name] || {}; img.outerHTML = `<span class="bk-drawn"><b>${D.esc(m.title || tidy(el.dataset.name))}</b></span>`; }));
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

// ================= the reader (15 Dec 2026, his ask: "a nicer smoother layout and reading experience like that of
// books app on the iphone") =================
// Full screen, one page at a time (two side by side on a wide screen). The part of the book being read is laid out in
// columns exactly one page wide, and a page turn slides that strip along (the graphics chip moves it, nothing is
// redrawn), following the finger. The parts before and after are made ready in the background, so turning into the
// next chapter slides on just the same. A tap in the middle shows the controls; Aa has size, themes, fonts, spacing.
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
const TURN_MS = 300;
const EASE = 'cubic-bezier(.2,.75,.25,1)';
let look = null;

function getLook() {
  if (look) return look;
  const saved = D.store.get(LOOK) || {};
  const old = D.store.get(SIZE); // the older reader's size step (15–27px)
  const fromOld = old != null ? Math.max(0, SIZES2.indexOf([15, 17, 19, 21, 24, 27][old] || 19)) : 5;
  look = { size: Number.isInteger(saved.size) ? saved.size : fromOld, theme: THEMES[saved.theme] ? saved.theme : 'auto', font: FONTS[saved.font] ? saved.font : 'original', space: SPACING[saved.space] ? saved.space : 'normal', justify: saved.justify !== false };
  return look;
}
function saveLook() { D.store.set(LOOK, look); }
const themeNow = () => (look.theme === 'auto' ? (document.documentElement.getAttribute('data-light') === 'day' ? 'white' : 'night') : look.theme);
function applyLook() {
  getLook(); const v = D.$('view-reader');
  v.dataset.theme = themeNow();
  v.style.setProperty('--rd-size', `${SIZES2[Math.min(SIZES2.length - 1, Math.max(0, look.size))]}px`);
  v.style.setProperty('--rd-font', FONTS[look.font][1]);
  v.style.setProperty('--rd-lh', String(SPACING[look.space][1]));
  v.classList.toggle('justify', look.justify);
}

function initReader() {
  getLook(); applyLook();
  const stage = D.$('rd-stage');
  D.$('rd-back').addEventListener('click', () => D.openView('books'));
  D.$('rd-toc').addEventListener('click', (e) => { e.stopPropagation(); togglePanel('toc'); });
  D.$('rd-aa').addEventListener('click', (e) => { e.stopPropagation(); togglePanel('look'); });
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', () => { if (drag?.moving && rd) setX(rd.cur.el, xOf(rd.page), true); drag = null; });
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); }); // links are handled on pointerup
  const scrub = D.$('rd-scrub');
  scrub.addEventListener('input', () => { if (!rd) return; const t = fromValue(scrub.value / 1000); D.$('rd-where').textContent = labelAt(t.idx); D.$('rd-left').textContent = `${Math.round(scrub.value / 10)}%`; });
  scrub.addEventListener('change', () => { if (!rd) return; const t = fromValue(scrub.value / 1000); jump(t.idx, t.frac); });
  D.$('rd-look').addEventListener('click', onLookClick);
  D.$('rd-tocp').addEventListener('click', onTocClick);
  let rs = 0;
  window.addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if (rd && active()) relayout(); }, 120); });
  new MutationObserver(() => { if (look.theme === 'auto') applyLook(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-light'] });
  document.addEventListener('keydown', (e) => {
    if (!rd || !active() || document.querySelector('.overlay.active') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); turn(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); turn(-1); }
    else if (e.key === 'Escape') { if (openPanel) togglePanel(null); else D.openView('books'); }
  });
}
const active = () => D.$('view-reader').classList.contains('active');

// ----- sizes -----
function layout() {
  const st = D.$('rd-stage'); const W = st.clientWidth; const H = st.clientHeight;
  const spread = W >= 900 && W > H * 1.15;
  const padX = W < 500 ? 24 : W < 900 ? 44 : 56;
  let pageW = Math.floor(Math.min(W, spread ? 1180 : 720)); if (spread && pageW % 2) pageW--;
  const colW = spread ? pageW / 2 - 2 * padX : pageW - 2 * padX;
  const top = W < 500 ? 44 : 54; const bottom = W < 500 ? 40 : 48;
  Object.assign(L, { W, H, spread, padX, pageW, colW, gap: 2 * padX, top, h: Math.max(120, H - top - bottom) });
  const clip = D.$('rd-clip');
  clip.style.left = `${Math.round((W - pageW) / 2)}px`; clip.style.width = `${pageW}px`;
  for (const [k, v] of [['--padx', padX], ['--top', top], ['--h', L.h], ['--colw', colW], ['--gap', L.gap], ['--cw', spread ? 2 * colW + L.gap : colW]]) clip.style.setProperty(k, `${v}px`);
}
const xOf = (page) => -page * L.pageW;
function setX(el, x, animate) {
  el.style.transition = animate ? `transform ${TURN_MS}ms ${EASE}` : 'none';
  el.style.transform = `translate3d(${x}px,0,0)`;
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
function relayout() {
  const frac = rd.cur.pages > 1 ? rd.page / rd.cur.pages : 0;
  layout(); rd.cur.pages = pagesOf(rd.cur.el);
  rd.page = Math.min(rd.cur.pages - 1, Math.round(frac * rd.cur.pages));
  setX(rd.cur.el, xOf(rd.page), false); paintPlace();
}

// ----- the parts of the book, made into pages -----
async function build(idx) {
  const book = rd.book; const file = book.spine[idx];
  const text = await book.zip.text(file);
  let doc = xml(text, 'application/xhtml+xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.getElementsByTagNameNS('*', 'body')[0]) doc = xml(text, 'text/html');
  const body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
  const urls = []; const el = document.createElement('div'); el.className = 'rd-cols'; el.lang = /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(book.lang || '') ? book.lang : 'en'; // the language lets the browser break long words at line ends
  await clean(body, el, { zip: book.zip, file, urls });
  if (!el.textContent.trim() && !el.querySelector('img')) el.innerHTML = '<p class="rd-empty">This part is empty.</p>';
  const end = document.createElement('span'); end.className = 'rd-end'; el.appendChild(end);
  await Promise.race([Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
  return { idx, el, urls, pages: 1 };
}
function chapter(idx) {
  if (!rd.nb.has(idx)) { const p = build(idx); rd.nb.set(idx, p); p.catch(() => rd?.nb.delete(idx)); }
  return rd.nb.get(idx);
}
function tidyNeighbours() { // keep the part being read and the one on each side
  for (const [idx, p] of rd.nb) if (Math.abs(idx - rd.cur.idx) > 1) { rd.nb.delete(idx); p.then((c) => { c.el.remove(); for (const u of c.urls) URL.revokeObjectURL(u); }).catch(() => {}); }
}
function prefetch() {
  const n = rd.book.spine.length; const at = rd.cur.idx;
  const go = () => { if (!rd || rd.cur.idx !== at) return; if (at + 1 < n) chapter(at + 1); if (at > 0) chapter(at - 1); };
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(go);
}
async function jump(idx, frac = 0, frag = '') {
  const me = ++rd.token;
  let c;
  try { c = await chapter(idx); } catch (e) { D.showToast(e.message, 'error'); return; }
  if (!rd || me !== rd.token) return;
  const clip = D.$('rd-clip'); clip.replaceChildren(c.el);
  layout(); rd.cur = c; c.pages = pagesOf(c.el);
  const target = frag ? c.el.querySelector(`#bk-${CSS.escape(frag)}`) : null;
  rd.page = target ? pageOf(target) : Math.min(c.pages - 1, Math.max(0, Math.round(frac * c.pages)));
  setX(c.el, xOf(rd.page), false);
  rd.busy = false; afterTurn(); prefetch(); tidyNeighbours();
}
async function turn(dir, dx = 0) {
  if (!rd || rd.busy) return;
  if (openPanel) togglePanel(null);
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
  setX(c.el, xOf(to), true); setX(old.el, xOf(rd.page) - base + dx * 0, true);
  rd.cur = c; rd.page = to;
  await new Promise((r) => setTimeout(r, TURN_MS + 30));
  if (!rd) return;
  if (old.el.parentNode && old !== rd.cur) old.el.remove();
  rd.busy = false; afterTurn(); prefetch(); tidyNeighbours();
}
function afterTurn() { if (rd.ui && !openPanel) showUi(false); paintPlace(); notePlace(); }

// ----- where he is -----
function pctNow() {
  if (!rd) return 0;
  const { idx, pages } = rd.cur; const w = rd.cum[idx + 1] - rd.cum[idx];
  if (idx === rd.book.spine.length - 1 && rd.page >= pages - 1) return 1;
  return Math.min(1, (rd.cum[idx] + w * (rd.page / Math.max(1, pages))) / rd.total);
}
function fromValue(v) { // a spot along the whole book (0–1) -> part and how far into it
  const at = Math.min(0.9999, Math.max(0, v)) * rd.total; let idx = 0;
  while (idx < rd.book.spine.length - 1 && rd.cum[idx + 1] <= at) idx++;
  const w = rd.cum[idx + 1] - rd.cum[idx];
  return { idx, frac: w > 0 ? (at - rd.cum[idx]) / w : 0 };
}
function labelAt(idx, page = null) {
  const toc = rd.book.toc; let pick = null;
  for (const t of toc) {
    if (t.idx < idx) pick = t;
    else if (t.idx === idx) { if (!t.frag || page == null) { pick = pick && pick.idx === idx ? pick : t; if (page == null) break; } else { const el = rd.cur.el.querySelector(`#bk-${CSS.escape(t.frag)}`); if (el && pageOf(el) <= page) pick = t; } }
  }
  return pick ? pick.label : `Part ${idx + 1}`;
}
function paintPlace() {
  if (!rd) return;
  const pct = pctNow(); const left = rd.cur.pages - 1 - rd.page;
  const here = labelAt(rd.cur.idx, rd.page);
  D.$('rd-ch').textContent = here;
  D.$('rd-pct').textContent = `${Math.round(pct * 100)}%`;
  D.$('rd-where').textContent = here;
  D.$('rd-left').textContent = left > 0 ? `${left} ${left === 1 ? 'page' : 'pages'} left in this chapter` : 'Last page of this chapter';
  D.$('rd-scrub').value = String(Math.round(pct * 1000));
}
function notePlace() {
  if (!rd || !active()) return;
  const frac = rd.cur.pages > 1 ? Math.round((rd.page / rd.cur.pages) * 1000) / 1000 : 0; const pct = Math.round(pctNow() * 1000) / 1000;
  const m = marks[rd.name] || {};
  if (m.ch === rd.cur.idx && m.frac === frac) return;
  mark(rd.name, { ch: rd.cur.idx, frac, pct });
  clearTimeout(pushTimer); pushTimer = setTimeout(push, 20000); // up to the helper now and then, not on every page
}

// ----- fingers, mouse and keys -----
let drag = null; let wheelAt = 0; let wheelSum = 0;
function onDown(e) {
  if (!rd || e.button > 0 || e.target.closest('.rd-panel, .rd-top, .rd-bottom')) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, moving: false, touch: e.pointerType !== 'mouse', lastX: e.clientX, lastT: performance.now(), v: 0 };
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id || !drag.touch || rd.busy) return;
  const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
  if (!drag.moving) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return; drag.moving = true; D.$('rd-stage').setPointerCapture?.(e.pointerId); if (openPanel) togglePanel(null); }
  const now = performance.now(); drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT); drag.lastX = e.clientX; drag.lastT = now;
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
    if (dir) turn(dir, d.dx); else setX(rd.cur.el, xOf(rd.page), true);
    return;
  }
  if (Math.abs(e.clientX - d.x) > 10 || Math.abs(e.clientY - d.y) > 10 || performance.now() - d.t > 600) return; // a long press: leave it to text selection
  if (String(window.getSelection?.() || '').trim()) return;
  const a = e.target.closest('a');
  if (a && a.closest('.rd-cols')) { followLink(a); return; }
  if (openPanel) { togglePanel(null); return; }
  const r = D.$('rd-stage').getBoundingClientRect(); const x = (e.clientX - r.left) / r.width;
  if (x < 0.28) turn(-1); else if (x > 0.72) turn(1); else showUi(!rd.ui);
}
function onWheel(e) {
  if (!rd || e.target.closest('.rd-panel')) return;
  e.preventDefault();
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (performance.now() - wheelAt < 380) return;
  wheelSum += d;
  if (Math.abs(wheelSum) > 40) { turn(wheelSum > 0 ? 1 : -1); wheelSum = 0; wheelAt = performance.now(); }
}
function followLink(a) {
  if (a.target === '_blank') { window.open(a.href, '_blank', 'noopener'); return; }
  const idx = rd.book.spine.indexOf(a.dataset.file || rd.book.spine[rd.cur.idx]);
  if (idx < 0) return;
  if (idx === rd.cur.idx) { const t = a.dataset.frag && rd.cur.el.querySelector(`#bk-${CSS.escape(a.dataset.frag)}`); if (t) { rd.page = pageOf(t); setX(rd.cur.el, xOf(rd.page), true); afterTurn(); } return; }
  jump(idx, 0, a.dataset.frag || '');
}

// ----- the controls -----
function showUi(on) {
  if (!rd) return; rd.ui = on;
  D.$('view-reader').classList.toggle('ui', on);
  if (!on && openPanel) togglePanel(null);
}
let openPanel = null;
function togglePanel(which) {
  const lookP = D.$('rd-look'); const tocP = D.$('rd-tocp');
  openPanel = openPanel === which ? null : which;
  lookP.hidden = openPanel !== 'look'; tocP.hidden = openPanel !== 'toc';
  if (openPanel === 'look') paintLookPanel();
  if (openPanel === 'toc') paintToc();
  if (openPanel) showUi(true);
}
function paintLookPanel() {
  const esc = D.esc; getLook();
  D.$('rd-look').innerHTML = `<div class="rd-panel-h"><span>Text and look</span><button class="rd-close" data-close aria-label="Close">×</button></div>
    <div class="rd-panel-b">
      <div class="rd-row rd-size"><button class="pill-btn" data-size="-1" aria-label="Smaller text"${look.size <= 0 ? ' disabled' : ''}><span class="rd-a small">A</span></button>
        <span class="rd-size-n">${SIZES2[look.size]} pt</span>
        <button class="pill-btn" data-size="1" aria-label="Bigger text"${look.size >= SIZES2.length - 1 ? ' disabled' : ''}><span class="rd-a">A</span></button></div>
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
  const here = labelAt(rd.cur.idx, rd.page); let onDone = false;
  D.$('rd-tocp').innerHTML = `<div class="rd-panel-h"><span>Contents</span><button class="rd-close" data-close aria-label="Close">×</button></div>
    <div class="rd-toc-list">${rd.book.toc.map((t, i) => { const on = !onDone && t.label === here && t.idx <= rd.cur.idx; if (on) onDone = true; return `<button class="rd-ti${on ? ' on' : ''}" data-i="${i}"><span>${D.esc(t.label)}</span><small>${Math.round((rd.cum[t.idx] / rd.total) * 100)}%</small></button>`; }).join('')}</div>`;
  D.$('rd-tocp').querySelector('.on')?.scrollIntoView({ block: 'center' });
}
function onTocClick(e) {
  e.stopPropagation();
  if (e.target.closest('[data-close]')) { togglePanel(null); return; }
  const b = e.target.closest('[data-i]'); if (!b) return;
  const t = rd.book.toc[b.dataset.i]; togglePanel(null); showUi(false); jump(t.idx, 0, t.frag);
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
    const sizes = book.spine.map((f) => Math.max(1, book.zip.usize(f) || 1)); const cum = [0];
    for (const s of sizes) cum.push(cum[cum.length - 1] + s);
    rd = { name: b.name, book, cum, total: cum[cum.length - 1], cur: null, page: 0, ui: false, busy: false, token: 0, nb: new Map() };
    const title = book.title || m.title || tidy(b.name);
    if (m.title !== title || (book.author && m.author !== book.author)) mark(b.name, { title, author: book.author || m.author || '' });
    D.$('rd-title').textContent = title;
    applyLook();
    D.openView('reader');
    await jump(Math.min(Math.max(0, m.ch | 0), book.spine.length - 1), Number(m.frac) || 0);
    if (document.fonts?.ready) document.fonts.ready.then(() => { if (rd && active()) relayout(); });
  } catch (e) { D.showToast(e.offline ? 'Your PC is asleep, and this book is not on this device yet.' : e.message, 'error'); }
}
function closeBook() {
  if (!rd) return;
  for (const p of rd.nb.values()) p.then((c) => { for (const u of c.urls) URL.revokeObjectURL(u); }).catch(() => {});
  rd = null; D.$('rd-clip').replaceChildren(); showUiReset();
}
function showUiReset() { D.$('view-reader').classList.remove('ui'); openPanel = null; D.$('rd-look').hidden = true; D.$('rd-tocp').hidden = true; }
