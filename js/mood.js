// Moodboard (owner only): a free board for things worth keeping in view. Notes, words, links (a card with the page's own
// picture and title) and pictures sit anywhere on a surface that is dragged around and zoomed; several boards.
// Everything is kept in the helper (one list, doc 'board': the boards themselves are entries too, t: 'board'), so it
// opens with the PC off; pictures are shrunk here first and kept there as board pictures. Changes are sent a moment
// after they are made, item by item, so another device's change to a different thing survives.
// Loaded by lair.js the first time the page is opened.

let D; let wired = false;
let all = [];            // every entry of every board, as last read or changed here
let cur = '';            // the open board's id
let view = { x: 0, y: 0, k: 1 }; // where the board sits in the stage: screen = world * k + (x, y)
let sel = '';            // the chosen thing's id
let editing = '';        // the thing whose words are being typed
const els = new Map();   // id -> its element
const pics = new Map();  // board picture id -> a promise of its address on this device
const put = new Map(); const del = new Set(); // changes not sent yet
const undo = [];         // steps back: lists of [id, what it was (null: it did not exist)]
let saveT = 0; let saving = false; let added = 0; let loaded = false;
let base = [];           // the list as the helper last had it: changes are worked out, and noted with no connection, against this

const MAX = 900; const WORDS = 4000;
const COLOURS = ['sand', 'rose', 'sage', 'sky', 'lilac', 'ink'];
const COLOUR_NAMES = { sand: 'Sand', rose: 'Rose', sage: 'Sage', sky: 'Sky', lilac: 'Lilac', ink: 'Dark' };
const KMIN = 0.15; const KMAX = 3;
const $ = (id) => document.getElementById(id);
const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : null);
const byId = (id) => all.find((x) => x.id === id);
const boards = () => all.filter((x) => x.t === 'board').sort((a, b) => (a.at || 0) - (b.at || 0));
const things = (b = cur) => all.filter((x) => x.t !== 'board' && x.b === b);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const coarse = () => matchMedia('(pointer: coarse)').matches;

export function init(deps) { D = deps; }

// ---------- reading and sending ----------
function mark(id) { const it = byId(id); if (it) { it.at = Date.now(); put.set(id, it); del.delete(id); } else { put.delete(id); del.add(id); } queueSave(); }
function queueSave() { clearTimeout(saveT); saveT = setTimeout(save, 900); D.store.set('lair.mood', all); }
async function save() {
  clearTimeout(saveT); saveT = 0;
  if (saving || (!put.size && !del.size)) return;
  saving = true; const p = new Map(put); const d = new Set(del); put.clear(); del.clear();
  try {
    const next = await D.docChange('board', base, (list) => {
      const out = list.filter((x) => !d.has(x.id)).map((x) => p.get(x.id) || x);
      for (const [id, x] of p) if (!list.some((y) => y.id === id)) out.push(x);
      return out;
    }, MAX);
    all = next.filter((x) => !del.has(x.id)).map((x) => put.get(x.id) || x); // what changed here meanwhile stays as it is here
    for (const [id, x] of put) if (!all.some((y) => y.id === id)) all.push(x);
    base = clone(next); D.store.set('lair.mood', all);
    if (!dragging() && !editing) draw();
  } catch (e) {
    for (const [id, x] of p) if (!put.has(id) && !del.has(id)) put.set(id, x);
    for (const id of d) if (!put.has(id)) del.add(id);
    D.showToast(e.message || 'The board could not be saved.', 'error');
  }
  saving = false;
  if (put.size || del.size) { clearTimeout(saveT); saveT = setTimeout(save, 4000); } else sweep();
}
// Pictures whose thing was removed leave the helper once nothing on any board uses them and no step back can return them
const goneList = () => { const g = D.store.get('lair.mood.gone'); return Array.isArray(g) ? g : []; };
function gone(id, on) { const g = goneList().filter((x) => x !== id); if (on) g.push(id); if (g.length) D.store.set('lair.mood.gone', g); else D.store.del('lair.mood.gone'); }
async function sweep(force) {
  if (!loaded || put.size || del.size || saving || (undo.length && !force)) return;
  const used = new Set(all.map((x) => x.pic).filter(Boolean));
  for (const id of goneList()) {
    if (used.has(id)) { gone(id, false); continue; }
    try { await D.edge(`/board/pic/${encodeURIComponent(id)}`, { method: 'DELETE' }); gone(id, false); pics.delete(id); } catch { return; }
  }
}

export async function show() {
  if (!document.querySelector('link[data-mood]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/mood.css?v=1'; l.dataset.mood = '1'; document.head.append(l); }
  wire(); fit();
  const kept = D.store.get('lair.mood');
  if (!loaded && Array.isArray(kept) && kept.length) { all = kept; pick(); draw(); }
  try {
    const fresh = D.outApply('board', (await D.edge('/data/board')).value?.items, false);
    all = fresh.filter((x) => x && x.id && !del.has(x.id)).map((x) => put.get(x.id) || x);
    for (const [id, x] of put) if (!all.some((y) => y.id === id)) all.push(x);
    base = clone(fresh); loaded = true;
  } catch (e) {
    if (!loaded && (!Array.isArray(kept) || !kept.length)) { const m = $('mb-empty'); m.hidden = false; m.classList.add('fail'); m.innerHTML = D.failHtml(e); m.querySelector('[data-reopen]')?.addEventListener('click', show); return; }
    if (!loaded) base = clone(all); loaded = true; // the device's own copy, with no connection
  }
  if (!boards().length) { const b = { id: D.newId(), t: 'board', name: 'Inspiration', at: Date.now() }; all.push(b); put.set(b.id, b); queueSave(); }
  const first = boards()[0].id; for (const it of all) if (it.t !== 'board' && !boards().some((b) => b.id === it.b)) { it.b = first; put.set(it.id, it); queueSave(); } // its board went on another device
  D.store.set('lair.mood', all);
  pick(); draw(); sweep(true);
  setTimeout(() => { if (D.current() === 'mood') { fit(); place(); } }, 520); // the page has finished arriving
}
export function leave() { endEdit(); choose(''); undo.length = 0; if (put.size || del.size) save(); else sweep(true); }

// ---------- the open board and where it sits ----------
function pick(id) {
  const bs = boards(); const want = id || cur || D.store.get('lair.mood.cur');
  cur = (bs.find((b) => b.id === want) || bs[0] || {}).id || '';
  if (cur) D.store.set('lair.mood.cur', cur);
  const v = (D.store.get('lair.mood.view') || {})[cur]; const st = $('mb-stage');
  view = Array.isArray(v) && v.every(Number.isFinite) ? { x: v[0], y: v[1], k: clamp(v[2], KMIN, KMAX) } : { x: st.clientWidth / 2, y: st.clientHeight / 2, k: 1 };
  sel = ''; editing = '';
}
let viewT = 0;
function keepView() { clearTimeout(viewT); viewT = setTimeout(() => { const o = D.store.get('lair.mood.view') || {}; o[cur] = [Math.round(view.x), Math.round(view.y), Math.round(view.k * 1000) / 1000]; if (loaded) for (const k of Object.keys(o)) if (!byId(k)) delete o[k]; D.store.set('lair.mood.view', o); }, 400); }
function place() {
  const st = $('mb-stage'); const w = $('mb-world');
  w.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`; w.style.setProperty('--mb-k', view.k);
  let g = 28 * view.k; while (g < 16) g *= 2; while (g > 56) g /= 2;
  st.style.backgroundSize = `${g}px ${g}px`; st.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('mb-fit').textContent = `${Math.round(view.k * 100)}%`;
  barAt(); keepView();
}
function zoomAt(k, sx, sy) { k = clamp(k, KMIN, KMAX); const wx = (sx - view.x) / view.k; const wy = (sy - view.y) / view.k; view.k = k; view.x = sx - wx * k; view.y = sy - wy * k; place(); }
function showAll() {
  const st = $('mb-stage'); const list = things();
  if (!list.length) { view = { x: st.clientWidth / 2, y: st.clientHeight / 2, k: 1 }; place(); return; }
  const x0 = Math.min(...list.map((i) => i.x)); const y0 = Math.min(...list.map((i) => i.y)); const x1 = Math.max(...list.map((i) => i.x + i.w)); const y1 = Math.max(...list.map((i) => i.y + i.h));
  const k = clamp(Math.min((st.clientWidth - 60) / Math.max(1, x1 - x0), (st.clientHeight - 90) / Math.max(1, y1 - y0)), KMIN, 1);
  view = { k, x: (st.clientWidth - (x1 - x0) * k) / 2 - x0 * k, y: (st.clientHeight - (y1 - y0) * k) / 2 - y0 * k }; place();
}
// The stage takes what is left of the screen under the page's head, above the bar at the bottom
function fit() {
  const st = $('mb-stage'); if (!st || !st.getClientRects().length) return;
  let low = 14;
  for (const q of ['.tabbar', '.player-bar']) { const b = document.querySelector(q); const r = b?.getBoundingClientRect(); if (r && r.height && r.top > innerHeight * 0.5) low = Math.max(low, innerHeight - r.top + 12); }
  st.style.height = `${Math.max(300, Math.round(innerHeight - (st.getBoundingClientRect().top + scrollY) - low))}px`;
}
const middle = (w, h) => { const st = $('mb-stage'); const n = added++ % 6; return { x: Math.round((st.clientWidth / 2 - view.x) / view.k - w / 2 + n * 22), y: Math.round((st.clientHeight / 2 - view.y) / view.k - h / 2 + n * 22) }; };
const top = () => things().reduce((m, i) => Math.max(m, i.z || 0), 0) + 1;

// ---------- drawing ----------
function picUrl(id) {
  if (!pics.has(id)) pics.set(id, D.fetchWithAuth(`${D.EDGE}/board/pic/${encodeURIComponent(id)}`).then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : '')).catch(() => { pics.delete(id); return ''; }));
  return pics.get(id);
}
function setPic(img, id) { if (img.dataset.pic === id) return; img.dataset.pic = id; img.removeAttribute('src'); picUrl(id).then((u) => { if (u && img.dataset.pic === id) img.src = u; }); }
const letter = (it) => (it.site || it.url || '?').replace(/^https?:\/\/(www\.)?/, '').slice(0, 1);
function paint(it) {
  let el = els.get(it.id);
  if (!el) {
    el = document.createElement('div'); el.dataset.id = it.id; els.set(it.id, el);
    el.innerHTML = it.t === 'pic' ? '<img alt="" draggable="false">'
      : it.t === 'link' ? '<div class="mb-shot"></div><div class="mb-meta"><b class="mb-title"></b><span class="mb-site"></span></div>'
        : '<div class="mb-txt"></div>';
    $('mb-world').append(el);
  }
  el.className = `mb-it mb-${it.t}${it.id === sel ? ' sel' : ''}${it.id === editing ? ' editing' : ''}`;
  el.style.left = `${it.x}px`; el.style.top = `${it.y}px`; el.style.width = `${it.w}px`; el.style.height = `${it.h}px`; el.style.zIndex = String(it.z || 0);
  if (it.t === 'note' || it.t === 'text') { const t = el.querySelector('.mb-txt'); if (t.textContent !== (it.text || '')) t.textContent = it.text || ''; if (it.t === 'note') el.dataset.c = COLOURS.includes(it.c) ? it.c : 'sand'; }
  if (it.t === 'pic' && it.pic) setPic(el.querySelector('img'), it.pic);
  if (it.t === 'link') {
    const shot = el.querySelector('.mb-shot');
    if (it.pic) { let img = shot.querySelector('img'); if (!img) { shot.textContent = ''; img = document.createElement('img'); img.alt = ''; img.draggable = false; shot.append(img); } setPic(img, it.pic); } else shot.textContent = letter(it);
    shot.classList.toggle('bare', !it.pic);
    el.querySelector('.mb-title').textContent = it.title || it.url || ''; el.querySelector('.mb-site').textContent = it.wait ? 'Looking at the page…' : (it.site || '');
  }
  el.setAttribute('aria-label', it.t === 'link' ? `Link: ${it.title || it.url}` : it.t === 'pic' ? 'Picture' : `${it.t === 'note' ? 'Note' : 'Words'}: ${(it.text || '').slice(0, 60)}`);
  let h = el.querySelector('.mb-size');
  if (it.id === sel && !editing) { if (!h) { h = document.createElement('span'); h.className = 'mb-size'; h.setAttribute('aria-hidden', 'true'); el.append(h); } } else h?.remove();
  return el;
}
function draw() {
  const list = things(); const live = new Set(list.map((i) => i.id));
  for (const [id, el] of els) if (!live.has(id)) { el.remove(); els.delete(id); }
  for (const it of list) paint(it);
  if (sel && !live.has(sel)) sel = '';
  const b = byId(cur); $('mb-board').textContent = b ? b.name : 'Board';
  const empty = $('mb-empty'); empty.hidden = list.length > 0; empty.classList.remove('fail');
  if (!list.length) empty.innerHTML = `<strong>Nothing on this board yet</strong><span>${coarse() ? 'Tap + to add a note, a link or a picture.' : 'Paste a link or a picture, drop one in, or press +.'}</span>`;
  $('mb-undo').disabled = !undo.length;
  place(); bar();
}

// ---------- the chosen thing and its small bar ----------
function choose(id) { if (sel === id) return; const was = sel; sel = id; for (const x of [was, id]) { const it = x && byId(x); if (it && it.b === cur) paint(it); } bar(); }
function bar() {
  const box = $('mb-bar'); const it = sel && byId(sel);
  if (!it || editing || dragging()) { box.hidden = true; return; }
  const main = it.t === 'link' ? ['open', 'Open'] : it.t === 'pic' ? ['view', 'View'] : ['edit', 'Edit'];
  box.innerHTML = (it.t === 'note' ? COLOURS.map((c) => `<button class="mb-dot${(it.c || 'sand') === c ? ' on' : ''}" data-c="${c}" aria-label="${COLOUR_NAMES[c]} paper" aria-pressed="${(it.c || 'sand') === c}"></button>`).join('') : '')
    + `<button data-do="${main[0]}">${main[1]}</button><button data-do="more" aria-label="More" aria-haspopup="menu">${D.icon('more')}</button>`;
  box.hidden = false; barAt();
}
function barAt() {
  const box = $('mb-bar'); const it = sel && byId(sel); if (box.hidden || !it) return;
  const st = $('mb-stage'); const w = box.offsetWidth; const x = it.x * view.k + view.x; const y = it.y * view.k + view.y;
  box.style.left = `${Math.round(clamp(x, 6, st.clientWidth - w - 6))}px`;
  box.style.top = `${Math.round(y - 44 < 6 ? Math.min(st.clientHeight - 44, (it.y + it.h) * view.k + view.y + 10) : y - 44)}px`;
}
function more(first, anchor) {
  const id = first.id; const acts = []; let it = first;
  const fresh = (fn) => () => { it = byId(id); if (it) fn(); };
  if (it.t === 'link') { acts.push({ label: 'Copy the link', icon: 'link', run: () => navigator.clipboard?.writeText(it.url).then(() => D.showToast('Link copied', 'success'), () => D.showToast('The link could not be copied.', 'error')) }); acts.push({ label: it.pic ? 'Change its picture' : 'Give it a picture', icon: 'image', run: () => { picFor = id; $('mb-file').multiple = false; $('mb-file').click(); } }); }
  acts.push({ label: 'Bring to the front', icon: 'up', run: fresh(() => step([id], () => { it.z = top(); })) });
  acts.push({ label: 'Send to the back', icon: 'down', run: fresh(() => step([id], () => { it.z = things().reduce((m, i) => Math.min(m, i.z || 0), 0) - 1; })) });
  acts.push({ label: 'Make a copy', icon: 'plus', run: fresh(() => copy(it)) });
  const others = boards().filter((b) => b.id !== cur);
  if (others.length) acts.push({ label: 'Move to another board', icon: 'next', run: () => D.actionSheet('Move to', others.map((b) => ({ label: b.name, icon: 'folder', run: fresh(() => { step([id], () => { it.b = b.id; }); choose(''); D.showToast(`Moved to ${b.name}`, 'success'); }) }))) });
  acts.push({ label: 'Remove', icon: 'x', danger: true, run: () => remove(id) });
  D.actionSheet(it.t === 'link' ? (it.title || 'Link') : it.t === 'pic' ? 'Picture' : it.t === 'note' ? 'Note' : 'Words', acts, anchor);
}

// ---------- changes, each one a step that can be taken back ----------
function step(ids, fn) {
  const was = ids.map((id) => [id, clone(byId(id))]);
  fn(); pushUndo(was);
  for (const id of ids) mark(id);
  draw();
}
function pushUndo(was) { undo.push(was); if (undo.length > 30) undo.shift(); const u = $('mb-undo'); if (u) u.disabled = false; }
function back() {
  const was = undo.pop(); if (!was) return; endEdit();
  for (const [id, it] of was) {
    const i = all.findIndex((x) => x.id === id);
    const now = i >= 0 ? all[i] : null; if (now?.pic && now.pic !== it?.pic) gone(now.pic, true);
    if (!it) { if (i >= 0) all.splice(i, 1); } else { if (i >= 0) all[i] = it; else all.push(it); if (it.pic) gone(it.pic, false); }
    mark(id);
  }
  if (sel && !byId(sel)) sel = '';
  draw(); D.haptic('pick');
}
function add(it, quiet) {
  if (all.length >= MAX) { D.showToast('The boards are full. Remove some things first.', 'error'); return null; }
  Object.assign(it, { id: D.newId(), b: cur, z: top(), at: Date.now() });
  all.push(it); pushUndo([[it.id, null]]); mark(it.id);
  if (!quiet) { draw(); choose(it.id); }
  return it;
}
function remove(id) { const it = byId(id); if (!it) return; if (editing === id) editing = ''; step([id], () => { all.splice(all.indexOf(it), 1); if (it.pic) gone(it.pic, true); }); if (sel === id) { sel = ''; bar(); } D.haptic('pick'); }
function copy(it) { const c = clone(it); delete c.wait; c.x += 24; c.y += 24; const n = add(c); if (n) D.haptic('pick'); }

// ---------- words ----------
function edit(id) {
  const it = byId(id); const el = els.get(id); if (!it || !el || (it.t !== 'note' && it.t !== 'text')) return;
  endEdit(); editing = id; sel = id; paint(it); bar();
  const ta = document.createElement('textarea'); ta.value = it.text || ''; ta.maxLength = WORDS; ta.setAttribute('aria-label', it.t === 'note' ? 'The note' : 'The words'); ta.placeholder = it.t === 'note' ? 'Write a note' : 'Write something';
  ta._was = clone(it); el.append(ta); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); endEdit(); } });
  ta.addEventListener('blur', () => setTimeout(() => { if (editing === id && document.activeElement !== ta) endEdit(); }, 0));
}
function endEdit() {
  const id = editing; if (!id) return; editing = '';
  const it = byId(id); const el = els.get(id); const ta = el?.querySelector('textarea'); if (!it || !ta) { ta?.remove(); return; }
  const was = ta._was; const text = ta.value.replace(/\s+$/, '').slice(0, WORDS); ta.remove();
  if (!text && !was.text) { // a new one left empty goes again, and its step with it
    all.splice(all.indexOf(it), 1); const u = undo.findIndex((s) => s.length === 1 && s[0][0] === id && !s[0][1]); if (u >= 0) undo.splice(u, 1);
    mark(id); if (sel === id) sel = ''; draw(); return;
  }
  it.text = text; paint(it);
  const t = el.querySelector('.mb-txt'); const need = Math.ceil(t.scrollHeight + (it.t === 'note' ? 26 : 10)); // grows to hold what was written
  if (need > it.h || it.t === 'text') it.h = Math.max(it.t === 'text' ? 36 : it.h, need);
  if (JSON.stringify(was) !== JSON.stringify(it)) { pushUndo([[id, was]]); mark(id); }
  draw();
}

// ---------- adding ----------
function addNote(at, text = '') { const p = at || middle(220, 170); const it = add({ t: 'note', x: p.x, y: p.y, w: 220, h: 170, c: D.store.get('lair.mood.c') || 'sand', text }); if (it && !text) edit(it.id); return it; }
function addText(at) { const p = at || middle(320, 44); const it = add({ t: 'text', x: p.x, y: p.y, w: 320, h: 44, text: '' }); if (it) edit(it.id); }
const asUrl = (s) => { s = String(s || '').trim(); if (!s || /\s/.test(s)) return ''; if (!/^https?:\/\//i.test(s)) { if (!/^(www\.[\w-]+(\.[\w-]+)+(\/\S*)?|[\w-]+(\.[\w-]+)+\/\S*|[\w-]+(\.[\w-]+)*\.(com|net|org|io|co|me|app|dev|ae|pk|de|uk|tv|ai|gg|ly|xyz|art|design|studio|gallery))$/i.test(s)) return ''; s = `https://${s}`; } try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : ''; } catch { return ''; } };
function plainName(url) {
  try {
    const u = new URL(url); const h = u.hostname.replace(/^www\./, '');
    if (/instagram\.com$/.test(h)) return /\/reels?\//.test(u.pathname) ? 'Instagram reel' : /\/p\//.test(u.pathname) ? 'Instagram post' : 'Instagram';
    if (/tiktok\.com$/.test(h)) return 'TikTok video';
    const tail = decodeURIComponent(u.pathname.replace(/\/+$/, '').split('/').pop() || '').replace(/[-_]+/g, ' ').replace(/\.\w{2,5}$/, '').trim();
    return tail && tail.length > 2 ? tail.slice(0, 80) : h;
  } catch { return url; }
}
async function addLink(url, at) {
  const p = at || middle(280, 76); const host = new URL(url).hostname.replace(/^www\./, '');
  const it = add({ t: 'link', x: p.x, y: p.y, w: 280, h: 76, url, title: plainName(url), site: host, wait: 1 }); if (!it) return;
  const id = it.id; let info = null;
  try { info = await D.edgeJSON('POST', '/board/peek', { url }); } catch { /* a plain card then */ }
  let me = byId(id); if (!me) return;
  delete me.wait;
  if (info) { if (info.title && !/^(instagram|tiktok|log ?in|sign ?in)\b/i.test(info.title)) me.title = String(info.title).slice(0, 200); if (info.site) me.site = String(info.site).slice(0, 60); }
  mark(id); if (me.b === cur) paint(me);
  if (!info?.image) return;
  try {
    const r = await D.fetchWithAuth(`${D.EDGE}/board/fetch?url=${encodeURIComponent(info.image)}`); if (!r.ok) return;
    const small = await shrink(await r.blob(), [640, 480]); const pic = await sendPic(small.blob);
    me = byId(id); if (!me) { gone(pic, true); return; }
    me.pic = pic; me.h = Math.round(clamp(me.w * small.h / small.w, 110, 340) + 66); mark(id); if (me.b === cur) { paint(me); bar(); }
  } catch { /* stays a plain card */ }
}
// A picture is made small enough for the helper before it goes up (long side 1400 at most, then smaller until it fits)
async function shrink(file, sides = [1400, 1100, 800]) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!img) throw new Error(`${file.name || 'That'} is not a picture this browser can read.`);
  try {
    if (file.type === 'image/gif' && file.size < 850_000) return { blob: file, w: img.width, h: img.height }; // a small moving picture keeps moving
    for (const side of sides) {
      const k = Math.min(1, side / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const alpha = file.type === 'image/png' || file.type === 'image/webp';
      let blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.84));
      if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => c.toBlob(r, alpha ? 'image/png' : 'image/jpeg', 0.86));
      if (blob && blob.size < 850_000) return { blob, w: c.width, h: c.height };
    }
  } finally { img.close?.(); }
  throw new Error(`${file.name || 'That picture'} is too big for the board.`);
}
async function sendPic(blob) {
  const r = await D.fetchWithAuth(`${D.EDGE}/board/pic`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.id) throw new Error(j.error || 'The picture could not be kept.');
  pics.set(j.id, Promise.resolve(URL.createObjectURL(blob)));
  return j.id;
}
async function addPics(files, at) {
  const list = [...files].filter((f) => f.type.startsWith('image/')).slice(0, 12); let n = 0; let why = '';
  for (const f of list) {
    try {
      const s = await shrink(f); const pic = await sendPic(s.blob);
      const w = Math.min(340, s.w); const h = Math.round(w * s.h / s.w); const p = at ? { x: at.x + n * 26, y: at.y + n * 26 } : middle(w, h);
      if (!add({ t: 'pic', x: p.x, y: p.y, w, h, pic })) { gone(pic, true); break; }
      n++;
    } catch (e) { why = e.message; }
  }
  if (why) D.showToast(n ? `${n} of ${list.length} added. ${why}` : why, 'error');
}
let picFor = ''; // a link card waiting for the picture chosen for it
async function chosen(files) {
  const id = picFor; picFor = ''; $('mb-file').multiple = true;
  if (!id) { addPics(files); return; }
  const it = byId(id); const f = [...files][0]; if (!it || !f) return;
  try { const s = await shrink(f, [640, 480]); const pic = await sendPic(s.blob); const me = byId(id); if (!me) { gone(pic, true); return; } step([id], () => { if (me.pic) gone(me.pic, true); me.pic = pic; me.h = Math.round(clamp(me.w * s.h / s.w, 110, 340) + 66); }); } catch (e) { D.showToast(e.message, 'error'); }
}
// What was pasted or dropped: pictures, links (one a line), else a note with the words
function take(files, text, at) {
  const imgs = [...(files || [])].filter((f) => f.type.startsWith('image/'));
  if (imgs.length) { addPics(imgs, at); return true; }
  text = String(text || '').trim(); if (!text) return false;
  const lines = text.split(/\s*\n\s*/).filter(Boolean); const urls = lines.map(asUrl);
  if (lines.length <= 12 && urls.every(Boolean)) { urls.forEach((u, i) => addLink(u, at ? { x: at.x + i * 26, y: at.y + i * 26 } : null)); return true; }
  const it = add({ t: 'note', ...(at || middle(240, 170)), w: 240, h: 170, c: D.store.get('lair.mood.c') || 'sand', text: text.slice(0, WORDS) });
  if (it) { const t = els.get(it.id)?.querySelector('.mb-txt'); if (t && t.scrollHeight + 26 > it.h) { it.h = Math.min(520, t.scrollHeight + 26); paint(it); bar(); } }
  return true;
}
async function askLink() { const s = await D.askText('Add a link', '', 'Add', 'Paste a link'); if (s === null || s === undefined || !String(s).trim()) return; const u = asUrl(s); if (!u) { D.showToast('That is not a link.', 'error'); return; } addLink(u); }
function addMenu(anchor, at) {
  D.actionSheet('Add to the board', [
    { label: 'A note', icon: 'edit', run: () => addNote(at) },
    { label: 'Words', icon: 'doc', run: () => addText(at) },
    { label: 'A link', icon: 'link', run: () => (at ? D.askText('Add a link', '', 'Add', 'Paste a link').then((s) => { const u = asUrl(s); if (u) addLink(u, at); else if (s) D.showToast('That is not a link.', 'error'); }) : askLink()) },
    { label: 'Pictures', icon: 'image', run: () => { picFor = ''; $('mb-file').multiple = true; $('mb-file').click(); } },
  ], anchor);
}

// ---------- boards ----------
function boardMenu(anchor) {
  const bs = boards(); const acts = bs.map((b) => { const n = things(b.id).length; return { label: `${b.id === cur ? '✓ ' : ''}${b.name} · ${n} thing${n === 1 ? '' : 's'}`, icon: 'grid', run: () => { if (b.id !== cur) { endEdit(); pick(b.id); undo.length = 0; draw(); } } }; });
  acts.push({ label: 'New board', icon: 'plus', run: async () => { const name = String((await D.askText('New board', '', 'Create', 'Its name')) || '').trim().slice(0, 40); if (!name) return; endEdit(); const b = { id: D.newId(), t: 'board', name, at: Date.now() }; all.push(b); mark(b.id); pick(b.id); undo.length = 0; draw(); } });
  const b = byId(cur);
  if (b) {
    acts.push({ label: 'Rename this board', icon: 'edit', run: async () => { const name = String((await D.askText('Rename the board', b.name, 'Save')) || '').trim().slice(0, 40); if (!name || name === b.name) return; b.name = name; mark(b.id); draw(); } });
    acts.push({ label: 'Delete this board', icon: 'x', danger: true, run: async () => {
      const n = things().length;
      if (!(await D.showConfirm(`Delete “${b.name}”?`, n ? `Its ${n} thing${n === 1 ? '' : 's'} go with it. This cannot be undone.` : 'This cannot be undone.', 'Delete'))) return;
      endEdit(); undo.length = 0;
      for (const it of things()) { all.splice(all.indexOf(it), 1); if (it.pic) gone(it.pic, true); mark(it.id); }
      all.splice(all.indexOf(b), 1); mark(b.id);
      if (!boards().length) { const nb = { id: D.newId(), t: 'board', name: 'Inspiration', at: Date.now() }; all.push(nb); mark(nb.id); }
      cur = ''; pick(); draw();
    } });
  }
  D.actionSheet('Boards', acts, anchor);
}

// ---------- the big picture ----------
function big(it) {
  if (!it.pic) return;
  const o = document.createElement('div'); o.className = 'mb-big'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Picture'); o.tabIndex = -1;
  const img = document.createElement('img'); img.alt = ''; o.append(img); picUrl(it.pic).then((u) => { if (u) img.src = u; });
  const close = () => { o.remove(); document.removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  o.addEventListener('click', close); document.addEventListener('keydown', key, true); document.body.append(o); o.focus();
}
const open = (it) => { if (asUrl(it.url)) window.open(it.url, '_blank', 'noopener,noreferrer'); };
const act = (it) => { if (it.t === 'link') open(it); else if (it.t === 'pic') big(it); else edit(it.id); };

// ---------- moving about: fingers, mouse, wheel, keys ----------
let g = null; // what the pointers are doing: { mode: 'pan' | 'item' | 'size' | 'pinch', ... }
const ptrs = new Map(); let lastTap = { id: '', at: 0 };
const dragging = () => !!(g && g.moved && (g.mode === 'item' || g.mode === 'size'));
function wire() {
  if (wired) return; wired = true;
  const st = $('mb-stage');
  const at = (e) => { const r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const world = (p) => ({ x: Math.round((p.x - view.x) / view.k), y: Math.round((p.y - view.y) / view.k) });
  const undoDrag = () => { if (g && g.was && g.moved) { const it = byId(g.id); if (it) { Object.assign(it, { x: g.was.x, y: g.was.y, w: g.was.w, h: g.was.h }); paint(it); } } };
  st.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mb-bar, .mb-zoom, .mb-empty.fail, textarea') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (editing) endEdit();
    const p = at(e); ptrs.set(e.pointerId, p); try { st.setPointerCapture(e.pointerId); } catch { /* an old browser */ }
    if (ptrs.size === 2) { // a second finger: the board is pinched, whatever the first one was doing
      undoDrag(); const [a, b] = [...ptrs.values()];
      g = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: view.k, wx: ((a.x + b.x) / 2 - view.x) / view.k, wy: ((a.y + b.y) / 2 - view.y) / view.k, moved: true };
      st.classList.remove('panning'); bar(); return;
    }
    if (ptrs.size > 2) return;
    const el = e.target.closest('.mb-it'); const it = el && byId(el.dataset.id);
    if (it && e.target.closest('.mb-size')) g = { mode: 'size', id: it.id, p, was: clone(it), moved: false, ratio: it.t === 'pic' ? it.h / it.w : 0 };
    else if (it) g = { mode: 'item', id: it.id, p, was: clone(it), moved: false, touch: e.pointerType !== 'mouse' };
    else g = { mode: 'pan', p, x: view.x, y: view.y, moved: false };
    st.focus({ preventScroll: true });
  });
  st.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId) || !g) return;
    const p = at(e); ptrs.set(e.pointerId, p);
    if (g.mode === 'pinch') {
      if (ptrs.size < 2) return; const [a, b] = [...ptrs.values()];
      const k = clamp(g.k * (Math.hypot(a.x - b.x, a.y - b.y) || 1) / g.d, KMIN, KMAX);
      view.k = k; view.x = (a.x + b.x) / 2 - g.wx * k; view.y = (a.y + b.y) / 2 - g.wy * k; place(); return;
    }
    const dx = p.x - g.p.x; const dy = p.y - g.p.y;
    if (!g.moved) { if (Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 4 : 9)) return; g.moved = true; if (g.mode === 'pan') st.classList.add('panning'); else { choose(g.id); $('mb-bar').hidden = true; } }
    if (g.mode === 'pan') { view.x = g.x + dx; view.y = g.y + dy; place(); return; }
    const it = byId(g.id); if (!it) return;
    if (g.mode === 'item') { it.x = Math.round(g.was.x + dx / view.k); it.y = Math.round(g.was.y + dy / view.k); }
    else { it.w = Math.round(Math.max(it.t === 'text' ? 80 : 90, g.was.w + dx / view.k)); it.h = g.ratio ? Math.round(it.w * g.ratio) : Math.round(Math.max(it.t === 'text' ? 30 : 60, g.was.h + dy / view.k)); }
    const el = els.get(it.id); el.style.left = `${it.x}px`; el.style.top = `${it.y}px`; el.style.width = `${it.w}px`; el.style.height = `${it.h}px`;
  });
  const up = (e, cancelled) => {
    if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
    const was = g; if (!was) return;
    if (was.mode === 'pinch') { if (ptrs.size === 0) g = null; return; } // the finger left on the glass does nothing more
    g = null; st.classList.remove('panning');
    if (cancelled) { g = was; undoDrag(); g = null; bar(); return; }
    if (was.mode === 'pan') { if (!was.moved) choose(''); return; }
    const it = byId(was.id); if (!it) return;
    if (was.moved) { pushUndo([[it.id, was.was]]); mark(it.id); $('mb-undo').disabled = false; bar(); return; }
    if (was.mode === 'size') return;
    const twice = lastTap.id === it.id && performance.now() - lastTap.at < 380; lastTap = { id: twice ? '' : it.id, at: performance.now() };
    choose(it.id); bar();
    if (twice) act(it);
  };
  st.addEventListener('pointerup', (e) => up(e, false)); st.addEventListener('pointercancel', (e) => up(e, true));
  st.addEventListener('wheel', (e) => {
    if (e.target.closest('textarea')) return;
    e.preventDefault(); const p = at(e); const unit = e.deltaMode === 1 ? 32 : 1;
    if (e.ctrlKey || e.metaKey) zoomAt(view.k * Math.exp(-clamp(e.deltaY * unit, -60, 60) * 0.0045), p.x, p.y);
    else { view.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit; view.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit; place(); }
  }, { passive: false });
  st.addEventListener('contextmenu', (e) => {
    if (e.target.closest('textarea, .mb-bar, .mb-zoom')) return; e.preventDefault();
    if (e.pointerType === 'touch') return;
    const el = e.target.closest('.mb-it'); const it = el && byId(el.dataset.id);
    if (it) { choose(it.id); more(it); } else addMenu(null, world(at(e)));
  });
  st.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  st.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation(); const dt = e.dataTransfer; if (!dt) return;
    const p = world(at(e)); const link = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#'));
    if (!take(dt.files, link || dt.getData('text/plain'), p)) D.showToast('That cannot go on the board.', 'error');
  });
  $('mb-bar').addEventListener('click', (e) => {
    const b = e.target.closest('button'); const it = sel && byId(sel); if (!b || !it) return;
    if (b.dataset.c) { D.store.set('lair.mood.c', b.dataset.c); step([it.id], () => { it.c = b.dataset.c; }); return; }
    if (b.dataset.do === 'more') more(it, b); else act(it);
  });
  $('mb-add').addEventListener('click', (e) => addMenu(e.currentTarget));
  $('mb-board').addEventListener('click', (e) => boardMenu(e.currentTarget));
  $('mb-in').addEventListener('click', () => zoomAt(view.k * 1.25, st.clientWidth / 2, st.clientHeight / 2));
  $('mb-out').addEventListener('click', () => zoomAt(view.k / 1.25, st.clientWidth / 2, st.clientHeight / 2));
  $('mb-fit').addEventListener('click', showAll);
  $('mb-undo').addEventListener('click', back);
  $('mb-file').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) chosen(f); else picFor = ''; });
  const here = () => D.current() === 'mood' && !document.querySelector('.overlay.active, .mb-big, .popm');
  document.addEventListener('paste', (e) => {
    if (!here() || e.target.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]')) return;
    if (take(e.clipboardData?.files, e.clipboardData?.getData('text/plain'))) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (!here() || e.target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    const it = sel && byId(sel); const cmd = e.ctrlKey || e.metaKey;
    if (cmd && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); return; }
    if (cmd || e.altKey) { if (cmd && it && e.key.toLowerCase() === 'd') { e.preventDefault(); copy(it); } return; }
    if (e.key === '+' || e.key === '=') { zoomAt(view.k * 1.25, st.clientWidth / 2, st.clientHeight / 2); return; }
    if (e.key === '-') { zoomAt(view.k / 1.25, st.clientWidth / 2, st.clientHeight / 2); return; }
    if (!it) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(it.id); }
    else if (e.key === 'Escape') { e.stopPropagation(); choose(''); }
    else if (e.key === 'Enter') { e.preventDefault(); act(it); }
    else if (/^Arrow/.test(e.key)) { e.preventDefault(); const n = e.shiftKey ? 20 : 4; step([it.id], () => { it.x += e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0; it.y += e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0; }); }
  });
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (D.current() === 'mood') { fit(); place(); } }, 120); });
  document.addEventListener('lair-outbox', () => { if (D.current() === 'mood' && !put.size && !del.size) show(); });
  addEventListener('pagehide', () => { if (put.size || del.size) save(); });
}
