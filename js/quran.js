// quran.js: the Quran in The Lair (2 Jan 2027). The 15-line mushaf as it is printed, read by Abdul Rahman Al-Majid.
//   home   where somebody stopped, written large from the print itself, and the surahs
//   read   the pages: an open book on a computer, one page on a phone; an ayah is tapped to hear it, or repeated to learn it
//   word   the same lines, larger, the meaning of every word below it
//   ayah   each ayah and its translation
// The pages, the places of the words and the recitation are on the PC (lair-server quran.js); nothing of them is in this repo.
// A page that was opened stays on the device, so it is there at once and with the PC off. The place is kept per person.
let D; const $ = (id) => document.getElementById(id);
const KEEP = 'lair-quran-v1'; const NOTE = 'lair.quran'; const MOST = 70; // pages kept on the device
const small = matchMedia('(max-width: 759.98px)'); const calm = matchMedia('(prefers-reduced-motion: reduce)');
let I = null; let pass = ''; let W = 1940; let H = 2717; let F = [190, 105, 1560, 2547]; // the lists; a page and its frame, in points of the picture
let st = { page: 1, key: '1:1', mode: 'home', tr: 'word', at: 0 };
let R = { s: 0, from: 1, to: 1, times: 0, pause: false, page: 0, first: '' }; // repeat: times 0 = off, 99 = until stopped; page = a whole page, from its first ayah
const mem = { page: new Map(), times: new Map(), pic: new Map() };
const esc = (v) => D.esc(v); const sur = (key) => I.surahs[Number(String(key).split(':')[0]) - 1]; const num = (key) => Number(String(key).split(':')[1]);
const nameOf = (key) => `${sur(key).name}, ayah ${num(key)}`; const shown = (p) => p + 1; // the number printed on the page
const clampPage = (p) => Math.max(1, Math.min(610, p));
const svg = (d, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
const PLAY = svg('<path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.700 4.100a.8.8 0 0 0-1.2.7z"/>', 1); const STOP = svg('<rect x="6.2" y="4.5" width="4" height="15" rx="1.2"/><rect x="13.800" y="4.5" width="4" height="15" rx="1.2"/>', 1); const BACK = svg('<path d="m15 6-6 6 6 6"/>');

// ---------- what comes from the PC, and what is kept here ----------
const store = { get: () => { try { return JSON.parse(localStorage.getItem(NOTE) || 'null') || {}; } catch { return {}; } }, set: (v) => { try { localStorage.setItem(NOTE, JSON.stringify(v)); } catch { /* full or private */ } } };
const box = () => caches.open(KEEP).catch(() => null);
const urlOf = (path) => `/quran-kept/${I?.v || 1}${path}`;
async function kept(path, as) { // pages do not change: the kept one is used first
  const c = await box(); const k = urlOf(path); const have = c && await c.match(k).catch(() => null); if (have) return have[as]();
  const r = await D.fetchWithAuth(`${D.PC}/api/quran${path}`); if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || 'The PC did not answer.'), { status: r.status });
  const body = await r.blob(); if (c) c.put(k, new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })).then(() => trim(c)).catch(() => {});
  return as === 'json' ? JSON.parse(await body.text()) : body;
}
let trimAt = 0;
async function trim(c) { if (Date.now() - trimAt < 20_000) return; trimAt = Date.now(); const l = (await c.keys()).filter((k) => /\/pic\//.test(k.url)); for (const k of l.slice(0, Math.max(0, l.length - MOST))) await c.delete(k); }
const once = (map, k, make) => { if (!map.has(k)) { const p = make(); map.set(k, p); p.catch(() => map.delete(k)); } return map.get(k); };
const page = (p) => once(mem.page, p, () => kept(`/page/${p}`, 'json').then((d) => { d.lines.forEach((l) => l.w.sort((a, b) => b[1] - a[1])); return d; }));
const times = (s) => once(mem.times, s, () => kept(`/times/${s}${I.tv ? `?t=${I.tv}` : ''}`, 'json'));
function pic(p) {
  const had = mem.pic.get(p); if (had) { mem.pic.delete(p); mem.pic.set(p, had); return had; }
  const got = once(mem.pic, p, () => kept(`/pic/${p}`, 'blob').then((b) => URL.createObjectURL(b)));
  for (const k of [...mem.pic.keys()].slice(0, Math.max(0, mem.pic.size - 12))) { if (document.querySelector(`#view-quran img[data-pic="${k}"]`)) continue; mem.pic.get(k).then((u) => URL.revokeObjectURL(u)).catch(() => {}); mem.pic.delete(k); }
  return got;
}
async function load(again) {
  if (I && !again) return; const c = await box(); let d = null;
  try { d = await D.api('/api/quran'); c?.put('/quran-kept/index', new Response(JSON.stringify({ ...d, pass: '', me: null }))).catch(() => {}); } catch (e) { const r = c && await c.match('/quran-kept/index').catch(() => null); if (!r) throw e; d = await r.json(); }
  if (I && I.v !== d.v) { mem.page.clear(); mem.times.clear(); mem.pic.clear(); } I = d; pass = d.pass; [W, H] = d.size; F = d.frame;
  if (again) return; const mine = store.get(); const last = [mine, d.me || {}].filter((x) => x.page).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  if (last) { st.page = clampPage(last.page); st.key = last.key || '1:1'; st.at = last.at || 0; if (last.tab === 'word' || last.tab === 'ayah') st.tr = last.tab; } if (mine.tr === 'word' || mine.tr === 'ayah') st.tr = mine.tr; if (mine.rep) R = { ...R, pause: !!mine.rep.pause };
}
let saveT = 0;
function save() {
  st.at = Date.now(); const tab = st.mode === 'home' ? store.get().tab || 'read' : st.mode; const v = { page: st.page, key: st.key, tab, tr: st.tr, at: st.at, rep: { pause: R.pause } }; store.set(v);
  clearTimeout(saveT); if (D.isGuest()) return; saveT = setTimeout(() => { D.postJSON('/api/quran/place', { page: v.page, key: v.key, tab }).catch(() => { /* kept here; sent with the next one */ }); }, 1500);
}

// ---------- pieces of a page ----------
const frameBox = [F[0] - 22, F[1] - 22, F[2] + 44, F[3] + 44];
const cut = (p, x0, x1, y0, y1, more = '') => { const w = x1 - x0; const h = y1 - y0; return `<span class="qr-cut" style="aspect-ratio:${w}/${h};${more}"><img data-pic="${p}" alt="" draggable="false" style="width:${(W / w * 100).toFixed(3)}%;left:${(-x0 / w * 100).toFixed(3)}%;top:${(-y0 / h * 100).toFixed(3)}%"></span>`; };
function fill(root) { for (const im of root.querySelectorAll('img[data-pic]:not([src])')) pic(Number(im.dataset.pic)).then((u) => { im.src = u; im.onload = () => im.classList.add('in'); }).catch(() => im.closest('.qr-page')?.classList.add('lost')); }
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
const trTabs = () => `<div class="qr-tabs rm-g" role="group" aria-label="Translation">${[['word', 'Word by word'], ['ayah', 'Ayah by ayah']].map(([k, n]) => `<button type="button" data-tab="${k}" aria-pressed="${k === st.mode}">${n}</button>`).join('')}</div>`;
let homeTab = 'read';
const rowOf = (s, now) => `<button type="button" class="qr-s" data-surah="${s.n}"${now ? ' aria-current="true"' : ''}><i>${s.n}</i><b>${esc(s.name)}</b><span>${esc(s.en)}, ${s.ayahs}<em> ayahs</em></span></button>`;
const rowsOf = (q) => { const t = (v) => String(v).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').replace(/^(al|an|ar|as|at|az|ad|ash|adh)(?=.{3})/, ''); const k = t(q || ''); const l = k ? I.surahs.filter((s) => String(s.n) === k || t(s.name).includes(k) || t(s.en).includes(k)) : I.surahs; return l.map((s) => rowOf(s, s.n === sur(st.key).n)).join('') || '<p class="qr-none">No surah with that name.</p>'; };
const juzOf = () => I.juz.map((j) => `<button type="button" class="qr-s" data-at="${j.key}" data-page="${j.page}"><i>${j.n}</i><b>Juz ${j.n}</b><span>${esc(nameOf(j.key))}, page ${shown(j.page)}</span></button>`).join('');
const finder = () => `<div class="qr-finder"><input class="qr-find" type="search" placeholder="Find a surah" aria-label="Find a surah" autocomplete="off" enterkeyhint="search"><div class="qr-tabs qr-what" role="group" aria-label="List"><button type="button" data-list="s" aria-pressed="true">Surahs</button><button type="button" data-list="j" aria-pressed="false">Juz</button></div></div><div class="qr-rows">${rowsOf()}</div>`;
async function home() {
  const B = $('qr-body'); const s = sur(st.key); const first = !st.at; const list = small.matches || !D.glass();
  B.innerHTML = `<div class="qr-home"><div class="qr-top">${tabs(homeTab)}</div><button type="button" class="qr-say" data-do="open" aria-label="Open ${esc(nameOf(st.key))}"></button>
    <div class="qr-now"><div><h2>${esc(nameOf(st.key))}</h2><p>Page ${shown(st.page)}. ${first ? 'Start here.' : ago(st.at)}</p></div><div class="qr-acts"><button type="button" class="qr-go" data-do="listen">${PLAY}<span>Listen from here</span></button><button type="button" class="qr-b rm-g" data-do="open">Open the page</button>${list ? '' : '<button type="button" class="qr-b rm-g" data-do="all">All surahs</button>'}</div></div>
    ${list ? `<div class="qr-list rm-g">${finder()}</div>` : `<div class="qr-cards">${I.surahs.map((x) => rowOf(x, x === s)).join('')}</div>`}</div>`;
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
const pageHtml = (p, c) => `<div class="qr-page" data-p="${p}" style="aspect-ratio:${c[2]}/${c[3]}" data-c="${c.join()}"><div class="qr-marks"></div><img data-pic="${p}" alt="Page ${shown(p)} of the mushaf" draggable="false" style="width:${W / c[2] * 100}%;left:${-c[0] / c[2] * 100}%;top:${-c[1] / c[3] * 100}%"><p class="qr-lost">This page could not be fetched. The PC may be off.</p></div>`;
const full = [0, 0, W, H]; let two = false;
const leftLeaf = [34, 0, 1776, 2717]; const rightLeaf = [130, 0, 1776, 2717]; // side by side the inner margins are narrower
function fits() { // how tall the book may be, and whether both pages have room
  const g = D.glass(); const tall = Math.max(440, innerHeight - (g ? 56 : 190)); const room = $('qr-body').clientWidth - 346; const both = room / 2 * H / rightLeaf[2]; two = !small.matches && Math.min(tall, both) >= 520; $('qr-body').style.setProperty('--bh', `${Math.floor(two ? Math.min(tall, both) : Math.min(tall, room * H / W))}px`); return two;
}
const rightOf = (p) => (two && p % 2 === 0 ? p - 1 : p); // odd on the right, even on the left, as the book lies open
const visible = (p) => (st.mode === 'read' && two ? rightOf(st.page) === rightOf(p) : st.page === p);
function marks(root = $('qr-body')) { // the ayah being read, in gold below the ink
  for (const el of root.querySelectorAll('.qr-page')) {
    const m = el.querySelector('.qr-marks'); const p = Number(el.dataset.p); const c = el.dataset.c.split(',').map(Number);
    page(p).then((d) => { const key = st.key; const sig = lit() ? key : ''; if (m.dataset.k === sig) return; m.dataset.k = sig; m.innerHTML = sig ? runs(d, sig).map((r) => `<i style="left:${((r.x0 - c[0]) / c[2] * 100).toFixed(2)}%;width:${((r.x1 - r.x0) / c[2] * 100).toFixed(2)}%;top:${((r.y0 - c[1]) / c[3] * 100).toFixed(2)}%;height:${((r.y1 - r.y0) / c[3] * 100).toFixed(2)}%"></i>`).join('') : ''; }).catch(() => {});
  }
}
const lit = () => on || T !== null || R.times > 0; // nothing is marked until something is played
async function keyAt(el, e) {
  const p = Number(el.dataset.p); const c = el.dataset.c.split(',').map(Number); const b = el.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width * c[2] + c[0]; const y = (e.clientY - b.top) / b.height * c[3] + c[1];
  const d = await page(p); const l = d.lines.find((q) => y >= q.y[0] - 8 && y <= q.y[1] + 8); if (!l) return null; let best = null; let far = 90; for (const w of l.w) { const q = x < w[1] ? w[1] - x : x > w[2] ? x - w[2] : 0; if (q < far) { far = q; best = w[0]; } } return best;
}
function pickers() { const s = sur(st.key); const opt = (v) => Array.from({ length: s.ayahs }, (_, i) => `<option value="${i + 1}"${i + 1 === v ? ' selected' : ''}>Ayah ${i + 1}</option>`).join(''); const same = R.s === s.n && R.times && !R.page; const a = same ? R.from : num(st.key); const b = same ? R.to : Math.max(a, R.s === s.n ? R.to : a); return [opt(a), opt(same ? b : a)]; }
const chips = () => { const two_ = st.mode === 'read' && two; const r = rightOf(st.page); const l = two_ ? [r, r + 1].filter((p) => p <= 610) : [st.page]; return l.map((p) => `<button type="button" class="qr-c" data-whole="${p}" title="Repeat the whole page" aria-pressed="${!!R.times && R.page === p}">${two_ ? `Page ${shown(p)}` : 'This whole page'}</button>`).join(''); };
function controls(where) {
  const often = [[0, 'Off'], [3, '3'], [5, '5'], [10, '10'], [99, 'Non-stop']]; const [a, b] = pickers();
  return `<div class="qr-ctl" data-where="${where}"><div class="qr-play"><button type="button" class="qr-pp" data-do="toggle" aria-label="Play">${PLAY}</button><div><b class="qr-w1"></b><span class="qr-w2"></span></div></div><div class="qr-bar"><i></i></div>
    <h3>Repeat</h3><div class="qr-row qr-whole">${chips()}</div><div class="qr-row"><select class="qr-sel" data-r="from" aria-label="From">${a}</select><span>to</span><select class="qr-sel" data-r="to" aria-label="To">${b}</select></div>
    <h3>How often</h3><div class="qr-row">${often.map(([v, n]) => `<button type="button" class="qr-c" data-times="${v}" aria-pressed="${R.times === v}">${n}</button>`).join('')}</div>
    <h3>Pause after each, to recite it back</h3><div class="qr-row"><button type="button" class="qr-c" data-pause="0" aria-pressed="${!R.pause}">Off</button><button type="button" class="qr-c" data-pause="1" aria-pressed="${R.pause}">As long as the ayah</button></div></div>`;
}
const pagesLine = () => { if (!two || st.mode !== 'read') return `Page ${shown(st.page)}`; const r = rightOf(st.page); return `${shown(r)} and ${shown(r + 1)}`; };
const foot = () => `<div class="qr-foot rm-g"><button type="button" data-do="next">Next page</button><button type="button" class="qr-where" data-do="goto">${pagesLine()}</button><button type="button" data-do="prev">Previous</button></div>`;
const pill = () => `<div class="qr-pill rm-g"><button type="button" class="qr-pp" data-do="toggle" aria-label="Play">${PLAY}</button><div><b class="qr-w1"></b><span class="qr-w2"></span></div><button type="button" class="qr-rep" data-do="repeat">Repeat</button></div>`;
function read() {
  const B = $('qr-body'); two = fits();
  if (small.matches) { const old = B.querySelector('.qr-track'); if (!old) { B.innerHTML = `<div class="qr-one"><div class="qr-track"></div></div>`; swipes(B.querySelector('.qr-track')); } track(); paintPlay(); return; }
  const r = rightOf(st.page); const had = B.querySelector('.qr-book'); const html = (two ? [r + 1, r] : [st.page]).filter((p) => p <= 610).map((p) => pageHtml(p, !two ? full : p % 2 ? rightLeaf : leftLeaf)).join('');
  if (had && B.querySelector('.qr-side')) { const book = document.createElement('div'); book.className = `qr-book${two ? ' two' : ''}`; book.innerHTML = html; const at = ++turn; fill(book); const ready = Promise.race([Promise.all([...book.querySelectorAll('img')].map((im) => pic(Number(im.dataset.pic)).then((u) => { im.src = u; im.classList.add('in'); return im.decode().catch(() => {}); }).catch(() => {}))), new Promise((ok) => setTimeout(ok, 2500))]); ready.then(() => { if (at !== turn || !had.isConnected) return; had.replaceWith(book); marks(); if (!calm.matches) book.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); }); side(); } else {
    B.innerHTML = `<div class="qr-read"><div class="qr-book${two ? ' two' : ''}">${html}</div><aside class="qr-side"></aside></div>`; side(true); fill(B); marks();
  }
  for (const p of two ? [r + 2, r + 3, r - 1] : [st.page + 1, st.page - 1]) if (p >= 1 && p <= 610) { pic(p).catch(() => {}); page(p).catch(() => {}); }
}
let turn = 0; let turnedByHand = false;
function side(all) {
  const el = $('qr-body').querySelector('.qr-side'); if (!el) return; const s = sur(st.key);
  if (all || el.dataset.s !== String(s.n)) { el.dataset.s = s.n; el.innerHTML = `<div class="qr-panel rm-g"><div class="qr-head"><button type="button" class="qr-x" id="qr-back" aria-label="Back to the surahs">${BACK}</button>${tabs('read')}</div><button type="button" class="qr-name" data-do="all"><b>${esc(s.name)}</b><span>${esc(I.reader)}</span></button>${controls('side')}</div>${foot()}`; }
  el.querySelector('.qr-where').textContent = pagesLine(); paintPlay();
}
// the phone: three pages in a row, the next one on the left as in the book
function track() {
  const t = $('qr-body').querySelector('.qr-track'); const want = [st.page - 1, st.page, st.page + 1].filter((p) => p >= 1 && p <= 610);
  for (const el of [...t.children]) if (!want.includes(Number(el.dataset.p))) el.remove();
  for (const p of want) { let el = [...t.children].find((x) => Number(x.dataset.p) === p); if (!el) { t.insertAdjacentHTML('beforeend', pageHtml(p, frameBox)); el = t.lastElementChild; } el.style.setProperty('--x', String(st.page - p)); el.toggleAttribute('inert', p !== st.page); el.setAttribute('aria-hidden', String(p !== st.page)); }
  t.style.transition = 'none'; t.style.transform = ''; fill(t); marks();
}
let dragged = 0;
function swipes(t) {
  let x0 = null; let y0 = 0; let dx = 0; let side_ = 0; let at = 0; let busy = false;
  t.addEventListener('touchstart', (e) => { if (busy || e.touches.length > 1 || e.touches[0].clientX < 26) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; side_ = 0; at = Date.now(); t.style.transition = 'none'; }, { passive: true });
  t.addEventListener('touchmove', (e) => { if (x0 === null) return; if (e.touches.length > 1) { x0 = null; t.style.transform = ''; return; } dx = e.touches[0].clientX - x0; const dy = e.touches[0].clientY - y0; if (!side_ && Math.hypot(dx, dy) > 9) side_ = Math.abs(dx) > Math.abs(dy) ? 1 : -1; if (side_ !== 1) return; e.preventDefault(); const end = (dx > 0 && st.page >= 610) || (dx < 0 && st.page <= 1); t.style.transform = `translateX(${end ? dx * 0.25 : dx}px)`; }, { passive: false });
  const done = () => {
    if (x0 === null) return; x0 = null; if (side_ !== 1) return; dragged = Date.now(); const w = t.clientWidth; const quick = Math.abs(dx) > 36 && Date.now() - at < 260; const by = dx > 0 ? 1 : -1; const p = st.page + by; const go_ = (Math.abs(dx) > w * 0.28 || quick) && p >= 1 && p <= 610;
    t.style.transition = calm.matches ? 'none' : 'transform .3s cubic-bezier(.2,.8,.2,1)'; t.style.transform = go_ ? `translateX(${by * (w + 14)}px)` : ''; if (!go_) return; busy = true; setTimeout(() => { busy = false; turnTo(p, true); }, calm.matches ? 0 : 300);
  };
  t.addEventListener('touchend', done, { passive: true }); t.addEventListener('touchcancel', done, { passive: true });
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
async function words() {
  const B = $('qr-body'); const p = st.page; const at = ++turn; if (!B.querySelector('.qr-words')) B.innerHTML = '<div class="qr-wait" aria-busy="true"></div>';
  let d; try { d = await page(p); } catch (e) { if (at === turn) lost(e); return; } if (at !== turn || st.mode !== 'word') return;
  const L = F[0] + 26; const X = F[0] + F[2] - 26; const parts = [];
  for (const l of [...d.lines.map((q) => ({ ...q, k: 1 })), ...(d.rest || [])].sort((a, b) => a.n - b.n)) {
    if (!l.k) { parts.push({ rest: l }); continue; } const r = { l, x0: Math.max(F[0] + 32, Math.min(...l.w.map((w) => w[1])) - 6), x1: Math.min(F[0] + F[2] - 34, Math.max(...l.w.map((w) => w[2])) + 6), y0: l.y[0], y1: l.y[1], w: l.w };
    parts.push(...(small.matches ? halves(r) : [r]));
  }
  const most = small.matches ? Math.max(...parts.filter((r) => !r.rest).map((r) => r.x1 - r.x0), F[2] * 0.5) : X - L + 40;
  B.innerHTML = `<div class="qr-bartop">${small.matches ? '' : tabs('tr')}${small.matches ? '' : pill()}${trTabs()}</div><div class="qr-words" data-p="${p}">${parts.map((r) => (r.rest ? `<div class="qr-rest">${cut(p, p < 3 ? F[0] + 190 : F[0] + 34, p < 3 ? F[0] + F[2] - 190 : F[0] + F[2] - 36, p < 3 ? r.rest.y[1] - 520 : r.rest.y[0] + 8, r.rest.y[1] - 6)}</div>` : lineHtml(p, r, most))).join('')}</div>${foot()}`;
  fill(B); layAll(); document.fonts?.ready.then(() => { if (at === turn) layAll(); }); gold(true); paintPlay(); ahead(p);
}
const ahead = (p) => { if (p < 610) { page(p + 1).catch(() => {}); pic(p + 1).catch(() => {}); } };

// ---------- ayah by ayah ----------
async function ayahs() {
  const B = $('qr-body'); const p = st.page; const at = ++turn; if (!B.querySelector('.qr-ayahs')) B.innerHTML = '<div class="qr-wait" aria-busy="true"></div>';
  let d; try { d = await page(p); } catch (e) { if (at === turn) lost(e); return; } if (at !== turn || st.mode !== 'ayah') return;
  const keys = [...new Set(d.lines.flatMap((l) => l.w.map((w) => w[0])))]; let was = 0;
  const item = (k) => { const s = sur(k); const head = s.n !== was ? `<h3>${esc(s.name)}</h3>` : ''; was = s.n; let ar = ''; if (small.matches) { const r = runs(d, k).flatMap(halves); const most = Math.max(F[2] * 0.52, ...r.map((x) => x.x1 - x.x0)); ar = `<div class="qr-arab">${r.map((x) => cut(p, x.x0 - 2, x.x1 + 2, x.y0 + 4, x.y1 - 4, `width:${((x.x1 - x.x0) / most * 100).toFixed(2)}%`)).join('')}</div>`; } return `${head}<button type="button" class="qr-a" data-key="${k}">${ar}<i>${num(k)}</i><span>${esc(d.tr[k] || '')}</span><em>${PLAY}</em></button>`; };
  B.innerHTML = `<div class="qr-bartop">${small.matches ? '' : `<button type="button" class="qr-x rm-g" id="qr-back" aria-label="Back to the surahs">${BACK}</button>${tabs('tr')}`}${trTabs()}</div><div class="qr-both"><div class="qr-ayahs rm-g" data-p="${p}">${keys.map(item).join('')}</div>${small.matches ? '' : `<div class="qr-leaf">${pageHtml(p, full)}</div>`}</div><div class="qr-under">${small.matches ? '' : pill()}${foot()}</div>`;
  fill(B); marks(); gold(true); paintPlay(); ahead(p);
}
// the ayah being read, in the two translations; it is brought into view while the recitation is followed
function gold(first) {
  const B = $('qr-body'); const key = lit() ? st.key : ''; let hit = null; for (const el of B.querySelectorAll('.qr-ar u, .qr-a')) { el.classList.toggle('on', el.dataset.key === key); if (!hit && el.dataset.key === st.key) hit = el; } for (const el of B.querySelectorAll('.qr-en [data-key]')) el.classList.toggle('on', el.dataset.key === key);
  if (!hit || !(follow || first) || (first && turnedByHand)) return; const r = hit.getBoundingClientRect(); const list = B.querySelector('.qr-ayahs'); const how = calm.matches || first ? 'auto' : 'smooth';
  if (list && list.scrollHeight > list.clientHeight + 4 && getComputedStyle(list).overflowY !== 'visible') { const q = list.getBoundingClientRect(); if (r.top < q.top + 10 || r.bottom > q.bottom - 10) list.scrollTo({ top: list.scrollTop + r.top - q.top - q.height * 0.25, behavior: how }); return; }
  if (r.top < 120 || r.bottom > innerHeight - 170) scrollTo({ top: scrollY + r.top - innerHeight * 0.28, behavior: how });
}
function lost(e) { $('qr-body').innerHTML = `<div class="qr-off"><p>${esc(e?.status ? e.message : 'The PC is not answering, and this page is not on this device yet.')}</p><button type="button" class="btn" data-do="again">Try again</button></div>`; }

// ---------- going about ----------
function draw() {
  const m = st.mode; document.body.dataset.qr = m; const s = I ? sur(st.key) : null; const inn = m !== 'home'; $('qr-title').textContent = inn && small.matches ? s.name : 'Quran'; $('qr-page').textContent = inn && small.matches ? `Page ${shown(st.page)}` : ''; $('qr-up').hidden = !inn; D.sub?.(inn && small.matches);
  if (m === 'home') home(); else if (m === 'read') read(); else if (m === 'word') words(); else ayahs(); D.room?.(m === 'home' ? 'wall' : 'soft'); paintMini();
}
function open(mode, p, key) { if (p) st.page = clampPage(p); if (key) st.key = key; if (mode === 'tr') mode = st.tr; if (mode === 'word' || mode === 'ayah') st.tr = mode; const fresh = st.mode !== mode; st.mode = mode; turnedByHand = false; if (fresh) $('qr-body').innerHTML = ''; follow = true; if (mode !== 'home') save(); draw(); if (fresh || p) scrollTo(0, 0); }
async function turnTo(p, byHand) { // another page; the place goes with it unless something is being read out
  p = clampPage(p); if (p === st.page && st.mode !== 'read') return; st.page = p; turnedByHand = !!byHand; if (byHand) follow = on && visible(pageNow());
  if (!on) { const d = await page(p).catch(() => null); if (d && st.page === p && d.lines[0]) { const had = d.lines.some((l) => l.w.some((w) => w[0] === st.key)); if (!had) { st.key = d.lines[0].w[0][0]; T = null; if (R.times) setTimes(0, true); } } }
  save(); const s = sur(st.key); if (small.matches) { $('qr-title').textContent = s.name; $('qr-page').textContent = `Page ${shown(p)}`; }
  if (st.mode === 'read') read(); else if (st.mode === 'word') { words(); if (byHand) scrollTo(0, 0); } else if (st.mode === 'ayah') { ayahs(); if (byHand) scrollTo(0, 0); }
}
const step = (by) => { if (st.mode === 'read' && two) { const r = rightOf(st.page) + by * 2; if (r >= 1 && r <= 610) turnTo(r, true); } else turnTo(st.page + by, true); };
function allSurahs() { const el = D.openSheet('Surahs', `<div class="qr-sheet">${finder()}</div>`); wire(el); setTimeout(() => el.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }), 60); }
function toPage() { const el = D.openSheet('Go to a page', '<form class="qr-to"><label>Page, 2 to 611<input inputmode="numeric" pattern="[0-9]*" autocomplete="off" required></label><button class="btn primary">Open</button></form>'); const f = el.querySelector('form'); const i = f.querySelector('input'); i.value = shown(st.page); setTimeout(() => i.select(), 80); f.addEventListener('submit', (e) => { e.preventDefault(); const n = parseInt(i.value, 10); if (!(n >= 2 && n <= 611)) { i.select(); return; } D.closeSheet(); turnTo(n - 1, true); }); }
async function go(key, p) { // a surah or a juz from a list
  const mode = st.mode === 'home' ? homeTab : st.mode; if (!on) T = null; else if (key !== st.key) hold(); if (!p) { p = I.surahs[Number(key.split(':')[0]) - 1].page; } if (R.times && R.s !== Number(key.split(':')[0])) R.times = 0; D.closeSheet(); T = null; open(mode, p, key);
}
function onClick(e) {
  const b = e.target.closest('button, .qr-page, .qr-ar, .qr-en [data-key]'); if (!b) return; const d = b.dataset;
  if (d.tab) { const m = d.tab; if (st.mode === 'home') { homeTab = m === 'tr' ? 'tr' : 'read'; b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); return; } if (m === 'tr' ? st.mode === 'word' || st.mode === 'ayah' : st.mode === m) return; open(m); return; }
  if (d.surah) { go(`${d.surah}:1`); return; } if (d.at) { go(d.at, Number(d.page)); return; }
  if (d.list) { const el = b.closest('.qr-list, .qr-sheet'); b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); el.querySelector('.qr-find').value = ''; el.querySelector('.qr-find').hidden = d.list === 'j'; el.querySelector('.qr-rows').innerHTML = d.list === 'j' ? juzOf() : rowsOf(); return; }
  if (d.times) { setTimes(Number(d.times)); return; } if (d.whole) { const p = Number(d.whole); if (R.times && R.page === p) setTimes(0); else wholePage(p); return; } if (d.pause) { R.pause = d.pause === '1'; save(); paintPlay(); return; }
  if (b.id === 'qr-back') { open('home'); return; }
  if (b.classList.contains('qr-a')) { if (d.key === st.key && T) toggle(); else play(d.key); return; }
  if (b.classList.contains('qr-page')) { if (Date.now() - dragged < 350) return; keyAt(b, e).then((k) => { if (k) play(k); }).catch(() => {}); return; }
  if (b.classList.contains('qr-ar')) { const r = b.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * 100; const u = [...b.querySelectorAll('u')].find((q) => x >= parseFloat(q.style.left) && x <= parseFloat(q.style.left) + parseFloat(q.style.width)); if (u) play(u.dataset.key); return; } if (d.key) { play(d.key); return; }
  const act = { listen: () => { const k = st.key; open(homeTab); play(k); }, open: () => open(homeTab), all: allSurahs, goto: toPage, next: () => step(1), prev: () => step(-1), toggle, again: () => show(), repeat: () => { const el = D.openSheet('Repeat', controls('sheet')); wire(el); paintPlay(); } }[d.do]; act?.();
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
const au = new Audio(); au.preload = 'auto'; let on = false; let T = null; let S = 0; let cur = 0; let turns = 1; let yours = false; let gen = 0; let busy = false; let follow = true; let timer = 0; let retried = 0;
const wait = (ev, ms) => new Promise((ok, no) => { const t = setTimeout(() => { off(); no(new Error('slow')); }, ms); const yes = () => { off(); ok(); }; const bad = () => { off(); no(new Error('sound')); }; const off = () => { clearTimeout(t); au.removeEventListener(ev, yes); au.removeEventListener('error', bad); }; au.addEventListener(ev, yes); au.addEventListener('error', bad); });
const pageNow = () => { const k = st.key; const t = T?.[cur]; if (!t) return st.page; let p = t[2]; const f = spread.get(k); if (f !== undefined && (au.currentTime * 1000 - t[0]) / (t[1] - t[0]) > f) p++; return p; };
const spread = new Map(); // ayahs that go on over the page: how much of them is on the first one
async function over(k, p) { if (spread.has(k) || p >= 610) return; try { const [a, b] = await Promise.all([page(p), page(p + 1)]); const n = (d) => d.lines.reduce((s, l) => s + l.w.filter((w) => w[0] === k).reduce((q, w) => q + w[2] - w[1], 0), 0); const y = n(b); if (y) { const x = n(a); spread.set(k, x / (x + y)); } } catch { /* turned at the next ayah */ } }
// A speaker, and headphones even more, need a moment to wake up and swallow what is played in it. So a tap first plays a
// second of near silence; the voice waits until that has run for WAKE ms and then begins in the pause before the ayah.
const WAKE = 500; let warm = null; let warmAt = -1e9;
function wake() {
  if (performance.now() - warmAt < 700) return; if (!warm) { const n = 9600; const b = new DataView(new ArrayBuffer(44 + n * 2)); const s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, i % 97 ? 0 : 1, true); warm = new Audio(URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }))); }
  warmAt = performance.now(); try { warm.currentTime = 0; } catch { /* not there yet */ } warm.play().catch(() => {});
}
const awake = () => new Promise((ok) => setTimeout(ok, Math.max(0, WAKE - (performance.now() - warmAt))));
async function seek(ms, my, still) { busy = true; au.muted = true; try { if (au.readyState < 1) await wait('loadedmetadata', 25_000); if (my !== gen) return; if (still) au.pause(); if (Math.abs(au.currentTime * 1000 - ms) > 25) { const w = wait('seeked', 25_000); au.currentTime = ms / 1000; await w; } if (still) await awake(); } finally { if (my === gen) { busy = false; au.muted = yours; if (!yours && au.currentTime * 1000 - ms > 120 && au.currentTime * 1000 - ms < 3000) au.currentTime = ms / 1000; } } } // it ran on unheard while it was looking for the place: once more from there
const startOf = (k) => (k === 0 && S !== 1 && S !== 9 && (R.page || !R.times) ? 0 : T[k][3] ?? Math.max(0, T[k][0] - 20)); // a little before the ayah, in the pause; a surah from its bismillah
async function play(key, keep) {
  wake(); const my = ++gen; const [s, a] = key.split(':').map(Number); mine = true; D.hush(); mine = false;
  if (R.times && !R.page) { if (R.s !== s) R = { ...R, s, from: a, to: a }; else if (a < R.from || a > R.to) { const n = R.to - R.from; R.from = a; R.to = Math.min(I.surahs[s - 1].ayahs, a + n); } }
  if (!keep) { turns = 1; follow = true; } yours = false; st.key = key; on = true; au.muted = true; busy = true;
  if (S !== s || !au.src || au.error) { S = s; au.src = `${D.PC}/api/quran/sound/${s}?t=${encodeURIComponent(pass)}`; } au.play().catch(() => {}); told(); paintPlay(); marks(); gold();
  try { const t = await times(s); if (my !== gen) return; T = t; cur = a - 1; over(key, t[cur][2]); if (R.times && R.page && t[cur][2] !== R.page) { const p = t[cur][2]; const d = await page(p); if (my !== gen) return; R.page = p; R.first = d.lines.find((l) => l.w.length).w[0][0]; } await seek(startOf(cur), my, !keep); if (my !== gen) return; if (au.paused && on) await au.play(); retried = 0; } catch (e) { if (my !== gen) return; busy = false;
    if (e?.name === 'NotAllowedError') { hold(); return; } if (!retried) { retried = 1; S = 0; try { await load(true); if (my === gen) play(key, true); return; } catch { /* said below */ } } retried = 0; hold(); D.showToast('The recitation could not be fetched. The PC may be off.', 'error'); return; }
  clearInterval(timer); timer = setInterval(tick, 60); at(true);
}
function hold() { on = false; au.pause(); clearInterval(timer); timer = 0; told(); paintPlay(); }
function toggle() { if (on) { hold(); return; } if (T && S === sur(st.key).n && !au.error) { on = true; mine = true; D.hush(); mine = false; wake(); const my = ++gen; au.play().catch(() => {}); seek(Math.max(startOf(cur), au.currentTime * 1000 - 700), my, true).then(() => { if (my === gen && on && au.paused) return au.play(); }).catch(() => { if (my === gen) hold(); }); clearInterval(timer); timer = setInterval(tick, 60); told(); paintPlay(); } else play(st.key); }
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
  const p = pageNow(); if (changed && T && cur >= T.length - 2 && S < 114) times(S + 1).catch(() => {}); if (changed) { told(); save(); marks(); gold(); paintPlay(); } if (st.mode !== 'home' && D.here() && follow && (changed || p !== pageWas) && !visible(p)) turnTo(p); else if (follow && p !== st.page && (!D.here() || st.mode === 'home' || visible(p))) { st.page = p; } pageWas = p;
  if (Date.now() - barAt > 110 && T?.[cur]) { barAt = Date.now(); const [a, b] = T[cur]; const k = Math.max(0, Math.min(1, (au.currentTime * 1000 - a) / (b - a))); document.querySelectorAll('.qr-bar i').forEach((i) => { i.style.transform = `scaleX(${k.toFixed(3)})`; }); }
}
function words2() { const s = sur(st.key); if (yours && on) return 'Your turn'; if (R.times && (R.page || R.s === s.n)) { const many = R.page ? `Page ${shown(R.page)}, ` : R.from === R.to ? '' : `Ayah ${R.from} to ${R.to}, `; return R.times === 99 ? `${many}${many ? 'time' : 'Time'} ${turns}` : `${many}${many ? 'time' : 'Time'} ${turns} of ${R.times}`; } return `Page ${shown(pageNow())}`; }
function paintPlay() {
  if (!I) return; const s = sur(st.key); if (st.mode !== 'home') for (const el of document.querySelectorAll(`${small.matches ? '#qr-title, ' : ''}.qr-name b`)) if (el.textContent !== s.name) el.textContent = s.name; for (const el of document.querySelectorAll('.qr-pp')) { const k = on ? 'stop' : 'play'; if (el.dataset.k !== k) { el.dataset.k = k; el.innerHTML = on ? STOP : PLAY; el.setAttribute('aria-label', on ? 'Pause' : 'Play'); } } for (const el of document.querySelectorAll('.qr-a')) { const m = el.querySelector('em'); const k = on && el.dataset.key === st.key ? 'stop' : 'play'; if (m.dataset.k !== k) { m.dataset.k = k; m.innerHTML = k === 'stop' ? STOP : PLAY; } }
  for (const el of document.querySelectorAll('.qr-w1')) { const t = el.closest('.qr-ctl') || (small.matches && !el.closest('.qr-mini')) ? `Ayah ${num(st.key)}` : nameOf(st.key); if (el.textContent !== t) el.textContent = t; } for (const el of document.querySelectorAll('.qr-w2')) { const t = words2(); if (el.textContent !== t) el.textContent = t; }
  for (const c of document.querySelectorAll('.qr-ctl')) { c.querySelectorAll('[data-times]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.times) === R.times))); c.querySelectorAll('[data-pause]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.pause === '1') === R.pause))); const wh = c.querySelector('.qr-whole'); const ch = chips(); if (wh._h !== ch) { wh._h = ch; wh.innerHTML = ch; } const same = R.times && !R.page && R.s === s.n; const f = c.querySelector('[data-r="from"]'); const t = c.querySelector('[data-r="to"]'); if (f.options.length !== s.ayahs) { const [x, y] = pickers(); f.innerHTML = x; t.innerHTML = y; } else if (document.activeElement !== f && document.activeElement !== t) { f.value = String(same ? R.from : num(st.key)); t.value = String(same ? R.to : num(st.key)); } }
  for (const b of document.querySelectorAll('.qr-rep')) b.setAttribute('aria-pressed', String(R.times > 0)); paintMini();
}
// while it is read on another page of The Lair: one small line to stop it or come back
// on a phone the line with play and Repeat lies over the page, outside what moves
function dock() { let d = $('qr-dock'); const want = small.matches && I && D.here() && st.mode !== 'home'; if (!want) { d?.remove(); return; } if (d) return; const t = document.createElement('template'); t.innerHTML = pill(); d = t.content.firstElementChild; d.id = 'qr-dock'; d.classList.add('qr-dock'); d.addEventListener('click', onClick); document.body.append(d); paintPlay(); }
function paintMini() { dock(); const away = on && !D.here(); let m = $('qr-mini'); if (!away) { m?.remove(); return; } if (m) return; m = document.createElement('div'); m.id = 'qr-mini'; m.className = 'qr-pill qr-mini rm-g'; m.innerHTML = `<button type="button" class="qr-pp" aria-label="Pause">${STOP}</button><button type="button" class="qr-mid"><b class="qr-w1"></b><span class="qr-w2"></span></button>`; document.body.append(m); m.firstChild.addEventListener('click', hold); m.lastChild.addEventListener('click', () => D.openView('quran')); paintPlay(); }
let setUp = false; let mine = false;
function told() { // the lock screen
  const m = navigator.mediaSession; if (!m || typeof MediaMetadata === 'undefined') return; if (!on) { if (setUp) m.playbackState = 'paused'; return; }
  m.metadata = new MediaMetadata({ title: nameOf(st.key), artist: I.reader, album: 'Quran' }); m.playbackState = 'playing'; setUp = true; const set = (k, f) => { try { m.setActionHandler(k, f); } catch { /* not this browser */ } };
  const by = (n) => () => { const k = cur + n; if (T && k >= 0 && k < T.length) play(`${S}:${k + 1}`); }; set('play', () => { if (!on) toggle(); }); set('pause', () => hold()); set('previoustrack', by(-1)); set('nexttrack', by(1)); set('seekbackward', null); set('seekforward', null); set('seekto', null); try { m.setPositionState?.(); } catch { /* as before */ }
}
export function quiet() { if (on && !mine) hold(); } // something else starts to sound
export const sounding = () => on;

// ---------- the start ----------
export function init(d) {
  D = d; document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/css/quran.css?v=2">');
  const B = $('qr-body'); B.addEventListener('click', onClick); B.addEventListener('input', onInput); B.addEventListener('change', onChange); $('qr-up').addEventListener('click', () => open('home'));
  B.addEventListener('wheel', (e) => { const r = e.target.closest('.qr-cards'); if (!r || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; const was = r.scrollLeft; r.scrollLeft += e.deltaY; if (r.scrollLeft !== was) e.preventDefault(); }, { passive: false });
  addEventListener('keydown', (e) => { if (!D.here() || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.querySelector('#sheet.active')) return; if (st.mode === 'home') return; if (e.key === 'ArrowLeft' || e.key === 'PageDown' && st.mode === 'read') { e.preventDefault(); step(1); } else if (e.key === 'ArrowRight' || e.key === 'PageUp' && st.mode === 'read') { e.preventDefault(); step(-1); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } else if (e.key === 'Escape') open('home'); });
  let wasSmall = small.matches; let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!D.here() || !I) return; const turnOver = wasSmall !== small.matches; wasSmall = small.matches; if (turnOver) { $('qr-body').innerHTML = ''; draw(); } else if (st.mode === 'read') { const was = two; if (!small.matches && fits() !== was) { $('qr-body').innerHTML = ''; draw(); } } else if (st.mode === 'word') layAll(); else if (st.mode === 'home') sayHome(); }, 160); });
  document.addEventListener('play', (e) => { if (e.target.tagName === 'VIDEO' && !e.target.muted) quiet(); }, true);
}
export async function show() {
  const B = $('qr-body'); if (!I) B.innerHTML = '<div class="qr-wait" aria-busy="true"></div>'; try { await load(); } catch (e) { document.body.dataset.qr = 'home'; B.innerHTML = `<div class="qr-off"><p>${esc(e?.message || 'The PC is not answering right now.')}</p><button type="button" class="btn" data-do="again">Try again</button></div>`; return; } if (!D.here()) return;
  if (!B.querySelector('.qr-home, .qr-read, .qr-one, .qr-words, .qr-ayahs')) { st.mode = 'home'; homeTab = store.get().tab && store.get().tab !== 'read' ? 'tr' : 'read'; } draw();
}
export function leave() { $('qr-dock')?.remove(); if (st.mode === 'home') $('qr-body').innerHTML = ''; setTimeout(paintMini, 0); }
