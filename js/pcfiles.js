// My Computer, "Grab from PC" (13 Dec 2026). Owner only. Loaded by lair.js the first time it opens.
// Look through the whole PC like Windows Explorer and take a file with you: open it, download it to this device, or copy
// it (or a whole folder) into the Vault, Files › From PC. Nothing on the PC is changed from here (lair-server pcfiles.js).
// While a copy runs it asks how it is going every 2 seconds, only while this page is open and on screen.
let C; // what lair.js hands over
let bound = false; let here = ''; let data = null; let query = ''; let sort = 'name'; let jobTimer = null; let shown = [];
const SHOW_MAX = 1000;
const KIND_ICON = { image: 'image', video: 'film', audio: 'music', pdf: 'doc', text: 'doc', other: 'box' };
const winPath = (p) => (p ? p.replace(/\//g, '\\') + (/^[A-Za-z]:$/.test(p) ? '\\' : '') : 'My Computer');
const leaf = (p) => (/^[A-Za-z]:$/.test(p) ? `${p.toUpperCase()}\\` : p.split('/').pop());

export function init(deps) {
  C = deps;
  if (bound) return; bound = true;
  C.$('pc-up').addEventListener('click', () => { if (data && here) load(data.parent || ''); });
  C.$('pc-refresh').addEventListener('click', () => load(here));
  C.$('pc-search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); paint(); });
  C.$('pc-sort').addEventListener('change', (e) => { sort = e.target.value; paint(); });
  C.$('pc-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-i]'); if (!row) return;
    const item = shown[Number(row.dataset.i)]; if (!item) return;
    if (e.target.closest('.item-more')) actions(item); else open(item);
  });
  C.$('pc-jobs').addEventListener('click', (e) => { const b = e.target.closest('[data-show]'); if (b) C.openFolder(b.dataset.show); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && C.current() === 'pc') pollJobs(); });
}
export function show() { load(here); pollJobs(); }

async function load(p) {
  const list = C.$('pc-list');
  if (!data) list.innerHTML = '<p class="empty">Asking your PC…</p>';
  C.$('pc-refresh').disabled = true;
  try {
    const d = await C.api(`/api/pc/list?path=${encodeURIComponent(p)}`);
    data = d; here = d.path || '';
    C.$('pc-asleep').hidden = true;
    if (C.$('pc-search').value) { C.$('pc-search').value = ''; query = ''; }
    paint(); window.scrollTo(0, 0);
  } catch (e) {
    if (e.offline || e.status >= 502) { C.$('pc-asleep').hidden = false; if (!data) list.innerHTML = ''; }
    else C.showToast(e.message, 'error');
  } finally { C.$('pc-refresh').disabled = false; }
}

function paint() {
  if (!data) return;
  const root = !here;
  C.$('pc-title').textContent = root ? 'My Computer' : leaf(here);
  C.$('pc-addr-text').textContent = winPath(here);
  C.$('pc-addr-ic').innerHTML = C.icon(root ? 'pc' : /^[A-Za-z]:$/.test(here) ? 'drive' : 'folder');
  C.$('pc-up').disabled = root;
  C.$('pc-tools').hidden = root;
  const list = C.$('pc-list');
  if (root) {
    shown = [...data.places, ...data.drives];
    list.innerHTML = (data.places.length ? `<h2 class="pc-group">Places</h2>${data.places.map((it, i) => row(it, i)).join('')}` : '')
      + `<h2 class="pc-group">Hard Disk Drives</h2>${data.drives.map((it, i) => row(it, data.places.length + i)).join('') || '<p class="empty">No drives found.</p>'}`;
    link(list); return;
  }
  let items = data.items.filter((it) => !query || it.name.toLowerCase().includes(query));
  const by = { name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }), new: (a, b) => b.modified - a.modified, size: (a, b) => (b.size || 0) - (a.size || 0) }[sort];
  items = items.sort((a, b) => (a.type === b.type ? by(a, b) : a.type === 'folder' ? -1 : 1));
  shown = items.slice(0, SHOW_MAX);
  if (!items.length) { list.innerHTML = `<p class="empty">${query ? 'Nothing here matches that.' : 'This folder is empty.'}</p>`; return; }
  const cut = items.length > SHOW_MAX || data.more;
  list.innerHTML = shown.map((it, i) => row(it, i)).join('') + (cut ? `<p class="empty">Showing the first ${shown.length} of ${data.more ? 'more than ' : ''}${items.length}. Search to find the rest.</p>` : '');
  link(list);
  list.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { const t = img.parentElement; t.className = 'thumb k-image'; img.remove(); }, { once: true }));
}

const link = (list) => list.querySelectorAll('[data-i]').forEach((el) => { el._it = shown[Number(el.dataset.i)]; }); // js/mouse.js drags them

function row(it, i) {
  const { esc, icon, fmtBytes, when } = C;
  let thumb; let meta; let more = true;
  if (it.type === 'drive') {
    const used = it.size ? Math.min(100, ((it.size - it.free) / it.size) * 100) : 0;
    thumb = `<span class="thumb pc-drive">${icon('drive')}</span>`;
    meta = `<span class="item-meta">${esc(fmtBytes(it.free))} free of ${esc(fmtBytes(it.size))}</span><span class="bar pc-dbar${used >= 90 ? ' full' : ''}"><span class="bar-fill" style="width:${used.toFixed(1)}%"></span></span>`;
    more = false;
  } else if (it.type === 'folder') {
    thumb = `<span class="thumb folder">${icon('folder')}</span>`;
    meta = `<span class="item-meta">${esc(it.place ? winPath(it.path) : it.modified ? when(it.modified) : 'Folder')}</span>`;
    if (it.place) more = false;
  } else {
    thumb = it.thumb ? `<span class="thumb"><img src="${esc(C.PC + it.thumb)}" alt="" loading="lazy" decoding="async"></span>` : `<span class="thumb k-${esc(it.kind)}">${icon(KIND_ICON[it.kind] || 'box')}</span>`;
    meta = `<span class="item-meta">${esc([fmtBytes(it.size), it.modified ? when(it.modified) : ''].filter(Boolean).join(' · '))}</span>`;
  }
  return `<div class="item" data-i="${i}"><button class="item-main" title="${esc(it.name)}">${thumb}<span class="item-text"><span class="item-name">${esc(it.name)}</span>${meta}</span></button>${more ? `<button class="item-more" aria-label="More for ${esc(it.name)}">${icon('more')}</button>` : `<span class="item-more" aria-hidden="true">${icon('chev', 'chev')}</span>`}</div>`;
}

const viewable = (it) => it.preview || it.kind === 'video';
function open(it) {
  if (it.type !== 'file') return load(it.path);
  if (viewable(it)) return C.openLightbox(it, shown.filter(viewable), 'pc');
  if (['pdf', 'text', 'audio'].includes(it.kind)) return window.open(C.PC + it.url, '_blank', 'noopener');
  actions(it);
}
function download(it) {
  const a = document.createElement('a'); a.href = C.PC + it.download; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
function actions(it) {
  const acts = [];
  if (it.type === 'folder') acts.push({ label: 'Open', icon: 'folder', run: () => load(it.path) });
  else {
    if (viewable(it) || ['pdf', 'text', 'audio'].includes(it.kind)) acts.push({ label: 'Open', icon: KIND_ICON[it.kind] || 'doc', run: () => open(it) });
    acts.push({ label: 'Download to this device', icon: 'down', run: () => download(it) });
  }
  if (!C.person) acts.push({ label: it.type === 'folder' ? 'Copy folder to the Vault' : 'Copy to the Vault', icon: 'cloudup', run: () => copy(it) });
  C.actionSheet(it.name, acts);
}

async function copy(it) {
  try {
    await C.postJSON('/api/pc/copy', { path: it.path });
    C.showToast(`Copying ${it.name} to Vault › Files › From PC`, 'success');
    pollJobs();
  } catch (e) { C.showToast(e.message, 'error'); }
}

// Copies running on the PC: shown above the list until an hour after they finish
export async function pollJobs() {
  clearTimeout(jobTimer);
  if (C.current() !== 'pc' || C.person) return;
  let items = [];
  try { items = (await C.api('/api/pc/copies')).items || []; } catch { return; }
  paintJobs(items);
  if (items.some((j) => j.state === 'waiting' || j.state === 'copying') && document.visibilityState === 'visible') jobTimer = setTimeout(pollJobs, 2000);
}
function paintJobs(items) {
  const { esc, icon, fmtBytes } = C;
  const box = C.$('pc-jobs');
  box.hidden = !items.length;
  box.innerHTML = items.length ? `<div class="pc-jobs-head">${icon('cloudup')}Copying to the Vault</div>` + items.map((j) => {
    const pct = j.size ? Math.min(100, (j.done / j.size) * 100) : j.state === 'done' ? 100 : 0;
    const text = j.state === 'waiting' ? 'Waiting for the copy before it'
      : j.state === 'copying' ? `${Math.floor(pct)}% · ${fmtBytes(j.done)} of ${fmtBytes(j.size)}`
      : j.state === 'done' ? `Done · ${fmtBytes(j.size)}${j.folder ? ` · ${j.copied} files` : ''}${j.skipped ? ` · ${j.skipped} in use, left out` : ''}`
      : j.error || 'The copy stopped.';
    return `<div class="pc-job ${esc(j.state)}"><span class="thumb ${j.folder ? 'folder' : 'k-other'}">${icon(j.folder ? 'folder' : 'box')}</span><span class="pc-job-text"><span class="item-name">${esc(j.name)}</span><span class="item-meta">${esc(text)}</span>${j.state === 'copying' || j.state === 'waiting' ? `<span class="bar"><span class="bar-fill" style="width:${pct.toFixed(1)}%"></span></span>` : ''}</span>${j.state === 'done' && j.path ? `<button class="btn" data-show="${esc(j.path.split('/').slice(0, -1).join('/'))}">Show</button>` : ''}</div>`;
  }).join('') : '';
}
