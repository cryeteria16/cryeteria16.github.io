// Explore and the watchlist (19 Dec 2026
// ).
// Loaded by lair.js the first time Explore is opened. The PC (lair-server explore.js) asks the film list with the owner's own key
// and keeps the one watchlist everybody adds to. Posters come straight from the film list's picture server.
// Nothing here downloads anything: the watchlist is a note for the owner.
// The one exception is the Free films tab (25 Dec 2026, at the end; a try-out switched in Settings > Labs): old films the Internet Archive keeps free
// for everyone, which the PC saves into Watchables.
let ctx = null; let root = null;
let home = null; let wl = { items: [], me: '' }; let wlAt = 0;
// Since 2 Jan 2027 Explore opens on YouTube (js/tube.js: the newest videos of the channels somebody follows), or where it was left.
// Put away the same day at the owner's wish: TUBE = true brings it back, everything else is still here.
const TUBE = false; let tube = null; const remember = (t) => { try { localStorage.setItem('lair.explore', t); } catch { /* private mode */ } };
const st = { tab: (() => { if (!TUBE) return 'explore'; try { return localStorage.getItem('lair.explore') === 'explore' ? 'explore' : 'tube'; } catch { return 'tube'; } })(), kind: '', genre: '', gname: '', page: 1, pages: 1, list: [], q: '' };
const byKey = new Map(); // every title seen this visit, for the sheet

const esc = (s) => ctx.esc(s);
const wanted = (key) => wl.items.find((x) => x.key === key && !x.got);
const mine = (it) => it.by.some((y) => y.who === wl.me);
const waiting = () => wl.items.filter((x) => !x.got);
// A picture that does not come (the film list's or the archive's picture server is down) is taken out of the way, so its
// tile or sheet shows the title on its plain back, as one without a poster does, and never a broken-picture mark.
const noPic = (box) => box?.querySelectorAll('img').forEach((im) => im.addEventListener('error', () => { im.style.display = 'none'; }, { once: true }));
// The PC marks an answer "old" when the service did not answer and this is what it said last
const oldLine = () => {
  const o = st.tab === 'free' ? (fr.q ? fr.old : fr.home?.old) : st.tab === 'explore' ? (st.q || st.kind ? st.old : home?.old) : 0;
  return o ? `<p class="ex-note">${st.tab === 'free' ? 'The Internet Archive is not answering. This is what it said last.' : 'The film list is not answering. This is what it said last.'}</p>` : '';
};

function card(x) {
  byKey.set(x.key, x);
  const here = ctx.have(x.title, x.kind); const on = wanted(x.key);
  return `<div class="ex-c${here ? ' here' : on ? ' on' : ''}" role="listitem" data-key="${x.key}">
    <button class="ex-main" data-open="${x.key}" title="${esc(x.title)}"><span class="ex-art">${x.poster ? `<img src="${esc(x.poster)}" alt="" loading="lazy" decoding="async">` : ''}${here ? '<b class="ex-tag">In the Lair</b>' : on ? '<b class="ex-tag">On the watchlist</b>' : ''}</span>
    <span class="ex-t">${esc(x.title)}</span><span class="ex-m">${x.kind === 'tv' ? 'Show' : 'Film'}${x.year ? ` · ${x.year}` : ''}${x.rating ? ` · ★ ${x.rating}` : ''}</span></button>
    ${here ? '' : `<button class="ex-add" data-add="${x.key}" aria-label="${on && mine(on) ? 'Take off the watchlist' : 'Add to the watchlist'}" title="${on && mine(on) ? 'Take off the watchlist' : 'Add to the watchlist'}">${on && mine(on) ? '✓' : '+'}</button>`}
  </div>`;
}
const row = (t, items) => (items.length ? `<section class="ex-row"><h2 class="section-title tight">${esc(t)}</h2><div class="ex-track" role="list">${items.map(card).join('')}</div></section>` : '');
const chips = (kind, list) => `<div class="ex-chips">${list.map((g) => `<button class="pill-btn" data-genre="${g.id}" data-kind="${kind}" data-name="${esc(g.name)}">${esc(g.name)}</button>`).join('')}</div>`;

function head() {
  const n = waiting().length;
  return `<div class="ex-head">
    <div class="ex-tabs" role="tablist">${TUBE ? `<button class="pill-btn${st.tab === 'tube' ? ' on' : ''}" data-tab="tube">YouTube</button>` : ''}<button class="pill-btn${st.tab === 'explore' ? ' on' : ''}" data-tab="explore">${TUBE ? 'Films and shows' : 'Explore'}</button>${ctx.free ? `<button class="pill-btn${st.tab === 'free' ? ' on' : ''}" data-tab="free">Free films</button>` : ''}<button class="pill-btn${st.tab === 'list' ? ' on' : ''}" data-tab="list">Watchlist${n ? ` <b class="dl-n">${n}</b>` : ''}</button></div>
    ${st.tab === 'explore' ? `<input class="ex-q" type="search" placeholder="Find any film or show" value="${esc(st.q)}" aria-label="Find any film or show" enterkeyhint="search">` : ''}${st.tab === 'free' ? `<input class="ex-q" type="search" placeholder="Find a free film" value="${esc(fr.q)}" aria-label="Find a free film" enterkeyhint="search">` : ''}
  </div>`;
}

function paint(arrive) {
  if (!root || !root.isConnected) return;
  root.classList.toggle('ex-tube', st.tab === 'tube'); if (st.tab === 'tube') return tubeOpen();
  root.classList.toggle('ex-arrive', !!arrive); // the new page's pieces rise in, once
  const keepQ = document.activeElement?.classList?.contains('ex-q'); let body = '';
  if (st.tab === 'list') body = listHtml();
  else if (st.tab === 'free') body = freeHtml();
  else if (home?.off) body = '<p class="empty">Explore needs the film list switched on at the PC.</p>';
  else if (!home) body = '<p class="empty ld-late">Loading…</p>';
  else if (st.q) body = foundHtml();
  else if (st.kind) {
    body = `<div class="ex-crumb"><button class="btn" data-back>‹ All genres</button><h2 class="section-title tight">${esc(st.gname)} · ${st.kind === 'tv' ? 'Shows' : 'Films'}</h2></div>
      <div class="ex-grid" role="list">${st.list.map(card).join('')}</div>${st.busy ? '<p class="empty ld-late">Loading…</p>' : st.page < st.pages ? '<p class="ex-more"><button class="btn" data-more>Show more</button></p>' : ''}`;
  } else {
    body = home.rows.map((r) => row(r.t, r.items)).join('')
      + `<section class="ex-genres"><h2 class="section-title tight">Films by genre</h2>${chips('movie', home.genres.movie)}<h2 class="section-title tight">Shows by genre</h2>${chips('tv', home.genres.tv)}</section>`;
  }
  root.innerHTML = head() + `<p class="ex-note">${st.tab === 'list' ? (ctx.owner ? 'What people would like to watch. Tick one when it is in the Lair.' : 'What you and the others asked for. Ibad adds them when he can.') : st.tab === 'free' ? 'Old films and shorts the Internet Archive keeps free for everyone. Tap + and your PC saves it into Watchables.' : 'Tap + on anything you would like to watch here. It goes on the watchlist for Ibad to get.'}</p>` + oldLine() + body;
  if (keepQ) { const q = root.querySelector('.ex-q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
}
// the YouTube part has a place of its own under the same buttons, and keeps it while it is open
async function tubeOpen() {
  let el = root.querySelector('.tu-at');
  if (!el) { root.innerHTML = head() + '<div class="tu-at"></div>'; el = root.querySelector('.tu-at'); }
  try { [tube] = await Promise.all([tube || import('./tube.js?v=2'), css()]); } catch { el.innerHTML = '<p class="empty">This could not load. Check the connection.</p>'; return; }
  if (st.tab === 'tube' && el.isConnected) tube.render(el, { ...ctx, live: () => st.tab === 'tube' && el.isConnected });
}
// its styles, also for the row of buttons above every part; waited for a moment so nothing shows without them
let dress = null; const css = () => dress ||= new Promise((y) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/tube.css?v=1'; l.onload = y; l.onerror = y; document.head.append(l); setTimeout(y, 2500); });
export const onTube = () => st.tab === 'tube';

// One search (27 Dec 2026): what is in the library already, what the PC can add for free, and what can be asked for,
// one under the other. The library answers at once from this device; the other two come when they come.
const lib = { list: [] }; const found = { free: [], freeBusy: false };
const libCard = (x, i) => `<div class="ex-c ex-lib" role="listitem" data-lib="${i}"><button class="ex-main" data-lopen="${i}" title="${esc(x.title)}"><span class="ex-art">${x.pic ? `<img src="${esc(x.pic)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="ex-t">${esc(x.title)}</span><span class="ex-m">${esc(x.sub)}</span></button></div>`;
function foundHtml() {
  lib.list = ctx.lib?.(st.q) || []; const ask = st.list.filter((x) => !ctx.have(x.title, x.kind)); const busy = st.busy || found.freeBusy;
  const part = (t, note, items, cls = '') => (items ? `<section class="ex-found"><h2 class="section-title tight">${t} <small>${note}</small></h2><div class="ex-grid${cls}" role="list">${items}</div></section>` : '');
  const html = part('In your library', 'tap to watch', lib.list.map(libCard).join('')) + part('Free to add', 'the PC saves it into Watchables', found.free.map(frCard).join(''), ' ex-free')
    + part('Ask for it', ctx.owner ? '+ puts it on your watchlist' : '+ puts it on the watchlist for Ibad', ask.map(card).join(''));
  return (html ? `<div class="ex-jobs">${stripHtml()}</div>${html}` : '') + (busy ? '<p class="empty ld-late">Looking…</p>' : html ? '' : `<p class="empty">Nothing called “${esc(st.q)}”.</p>`);
}
async function findFree(n) {
  found.free = []; found.freeBusy = !!ctx.free; if (!ctx.free) return;
  let l = []; try { l = (await ctx.api(`/api/classics?q=${encodeURIComponent(st.q)}`)).items || []; } catch { /* the archive is slow or the PC older: the other parts still show */ }
  if (n !== ask) return; found.free = l.filter((x) => !x.have).slice(0, 12); found.freeBusy = false; paint();
}
export function search(q) { if (st.tab === 'tube') tube?.leave(); st.tab = 'explore'; st.q = q; load(); }

function listHtml() {
  const line = (it) => {
    const who = it.by.map((y) => (y.who === wl.me ? 'you' : y.name)).join(', ');
    const here = !it.got && ctx.have(it.title, it.kind);
    return `<div class="ex-li${it.got ? ' got' : ''}" role="listitem" data-key="${it.key}"><span class="ex-li-art">${it.poster ? `<img src="${esc(it.poster)}" alt="" loading="lazy">` : ''}</span>
      <span class="ex-li-w"><b>${esc(it.title)}</b><span>${it.kind === 'tv' ? 'Show' : 'Film'}${it.year ? ` · ${it.year}` : ''}${who ? ` · asked by ${esc(who)}` : ''}${here ? ' · looks like it is in the Lair now' : ''}</span></span>
      ${ctx.owner ? `<button class="btn" data-got="${it.key}" data-on="${it.got ? 0 : 1}">${it.got ? 'Not yet' : 'Got it'}</button>` : ''}
      ${ctx.owner || (mine(it) && !it.got) ? `<button class="round" data-rm="${it.key}" aria-label="Remove" title="Remove">✕</button>` : ''}</div>`;
  };
  const open = waiting(); const got = wl.items.filter((x) => x.got).sort((a, b) => b.got - a.got).slice(0, 30);
  if (!open.length && !got.length) return '<p class="empty">Nothing on the watchlist yet. Explore, and tap + on what you would like to watch.</p>';
  return `<div class="ex-list" role="list">${open.map(line).join('') || '<p class="empty">Nothing waiting.</p>'}</div>${got.length ? `<h2 class="section-title tight">Got</h2><div class="ex-list" role="list">${got.map(line).join('')}</div>` : ''}`;
}

// Smooth (19 Dec 2026): a tap shows at once
// on the poster itself (the + turns into a tick with a little spring, the label slides up) and the PC is told behind it;
// nothing else on the page is redrawn, so rows stay where they are. If the PC says no, it is put back.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function tabsPaint(bump) {
  const t = root?.querySelector('.ex-tabs [data-tab="list"]'); if (!t) return;
  const n = waiting().length; t.innerHTML = `Watchlist${n ? ` <b class="dl-n${bump ? ' ex-bump' : ''}">${n}</b>` : ''}`;
}
// one title's posters, wherever they are on the page, brought in line with the watchlist
function cardSync(key, lively) {
  if (!root) return;
  const x = byKey.get(key); const on = wanted(key); const isMine = !!on && mine(on);
  for (const el of root.querySelectorAll(`.ex-c[data-key="${key}"]`)) {
    if (el.classList.contains('here')) continue;
    el.classList.toggle('on', !!on);
    const b = el.querySelector('.ex-add'); const label = isMine ? 'Take off the watchlist' : 'Add to the watchlist';
    if (b) { b.textContent = isMine ? '✓' : '+'; b.title = label; b.setAttribute('aria-label', label); if (lively && !calm()) { b.classList.remove('ex-pop'); void b.offsetWidth; b.classList.add('ex-pop'); } }
    const art = el.querySelector('.ex-art'); let tag = art.querySelector('.ex-tag');
    if (on && !tag) { tag = document.createElement('b'); tag.className = `ex-tag${lively ? ' ex-tag-in' : ''}`; tag.textContent = 'On the watchlist'; art.appendChild(tag); }
    else if (!on && tag) { if (lively && !calm()) { tag.classList.add('ex-tag-out'); setTimeout(() => tag.remove(), 220); } else tag.remove(); }
  }
  void x;
}
async function send(body, okMsg, key) {
  try { wl = await ctx.post('/api/explore/list', body); wlAt = Date.now(); if (okMsg) ctx.toast(okMsg, 'success'); }
  catch (e) { ctx.toast(e.message, 'error'); try { wl = await ctx.api('/api/explore/list'); } catch { /* keeps what it had */ } }
  if (st.tab === 'list') paint(); else { if (key) cardSync(key, false); tabsPaint(false); }
  ctx.count(waiting().length);
}
// a line of the watchlist folds away, then the list is told
function change(body) {
  const key = body.remove || body.got; const row = root?.querySelector(`.ex-li[data-key="${key}"]`);
  if (!row || calm()) return send(body);
  row.style.height = `${row.offsetHeight}px`; void row.offsetHeight; row.classList.add('ex-li-out'); row.style.height = '0px';
  return new Promise((r) => setTimeout(r, 260)).then(() => send(body));
}
function toggle(key) {
  const x = byKey.get(key) || wl.items.find((i) => i.key === key); if (!x) return;
  const on = wanted(key); const me = wl.me || 'me';
  if (on && mine(on)) { // shown at once: my name comes off
    on.by = on.by.filter((y) => y.who !== wl.me); if (!on.by.length) wl.items = wl.items.filter((i) => i !== on);
    cardSync(key, true); tabsPaint(true);
    return send({ remove: key }, `${x.title} is off the watchlist.`, key);
  }
  if (on) on.by.push({ who: me, name: 'you', at: Date.now() }); else wl.items.unshift({ key, id: x.id, kind: x.kind, title: x.title, year: x.year, poster: x.poster, by: [{ who: me, name: 'you', at: Date.now() }], got: 0 });
  if (!wl.me) wl.me = me;
  cardSync(key, true); tabsPaint(true);
  return send({ add: { key, title: x.title, year: x.year, poster: x.poster } }, on ? `Noted: you would like ${x.title} too.` : `${x.title} is on the watchlist.`, key);
}
function sheet(key) {
  const x = byKey.get(key); if (!x) return;
  const here = ctx.have(x.title, x.kind); const on = wanted(key);
  const body = ctx.sheet(x.title, `<div class="ex-sheet">${x.back || x.poster ? `<img class="ex-sheet-pic${x.back ? '' : ' tall'}" src="${esc(x.back || x.poster)}" alt="">` : ''}
    <p class="ex-sheet-m">${x.kind === 'tv' ? 'Show' : 'Film'}${x.year ? ` · ${x.year}` : ''}${x.rating ? ` · ★ ${x.rating}` : ''}</p>
    <p class="ex-sheet-a">${esc(x.about || 'No description.')}</p>
    ${on ? `<p class="ex-sheet-m">Asked for by ${esc(on.by.map((y) => (y.who === wl.me ? 'you' : y.name)).join(', '))}.</p>` : ''}
    <div class="sheet-group">${here ? '<button class="sheet-btn" data-find>Already in the Lair: show it</button>' : `<button class="sheet-btn" data-tog>${on && mine(on) ? 'Take off the watchlist' : on ? 'I would like this too' : 'Add to the watchlist'}</button>`}</div></div>`);
  noPic(body);
  body.querySelector('[data-tog]')?.addEventListener('click', () => { ctx.closeSheet(); toggle(key); });
  body.querySelector('[data-find]')?.addEventListener('click', () => { ctx.closeSheet(); ctx.find(x.title); });
}

let qTimer = 0; let ask = 0;
async function load() {
  const n = ++ask; st.busy = true; st.old = false; if (st.q) { st.list = []; findFree(n); } paint();
  try {
    if (st.q) { const d = await ctx.api(`/api/explore?q=${encodeURIComponent(st.q)}`); if (n !== ask) return; st.list = d.items || []; st.old = !!d.old; }
    else if (st.kind) { const d = await ctx.api(`/api/explore?kind=${st.kind}&genre=${st.genre}&page=${st.page}`); if (n !== ask) return; st.old = !!d.old; st.list = st.page > 1 ? st.list.concat(d.items.filter((x) => !st.list.some((y) => y.key === x.key))) : d.items; st.pages = d.pages || 1; }
  } catch (e) { if (n === ask) ctx.toast(e.message, 'error'); }
    if (n === ask) { st.busy = false; paint(st.page === 1 && !st.q); }
}

// what a tile's trailer card says (js/trailer.js); the card also opens for a title without a trailer, with what it is about
function about(c) {
  if (c.dataset.lib) { const x = lib.list[c.dataset.lib]; return x?.what ? { what: x.what, title: x.title, facts: x.sub, about: x.about, pic: x.pic, run: x.run, buttons: [{ label: x.show ? 'Episodes' : 'Play', run: x.run }], none: () => {} } : null; }
  const x = byKey.get(c.dataset.key); if (!x) return null;
  const on = wanted(x.key); const here = ctx.have(x.title, x.kind); const isMine = on && mine(on);
  return { what: { key: x.key }, title: x.title, facts: [x.kind === 'tv' ? 'Show' : 'Film', x.year, x.rating ? `★ ${x.rating}` : ''].filter(Boolean).join('  ·  '), about: x.about, pic: x.back || x.poster, run: () => sheet(x.key), none: () => sheet(x.key),
    buttons: [here ? { label: 'In the Lair: show it', run: () => ctx.find(x.title) } : { label: isMine ? 'Take off the watchlist' : '+ Watchlist', run: () => toggle(x.key) }, { label: 'More', run: () => sheet(x.key) }] };
}
function wire() {
  root.addEventListener('error', (e) => { if (e.target?.tagName === 'IMG') e.target.remove(); }, true); // pictures do not bubble: caught on the way down
  ctx.trailer?.attach(root, '.ex-c[data-key], .ex-c[data-lib]', about, { always: true, hover: () => root.classList.contains('ex'), hold: true });
  root.addEventListener('click', (e) => {
    const t = (sel) => e.target.closest(sel);
    let b;
    if ((b = t('[data-tab]'))) { if (st.tab === b.dataset.tab) return; if (st.tab === 'tube') tube?.leave(); st.tab = b.dataset.tab; if (st.tab === 'tube' || st.tab === 'explore') remember(st.tab); ctx.swap(() => paint(true)); if (st.tab === 'list') fresh(true); if (st.tab === 'free') freeOpen(); if (st.tab === 'explore') films(); return; }
    if ((b = t('[data-lopen]'))) return lib.list[b.dataset.lopen]?.run();
    if ((b = t('[data-fsave]'))) return freeSave(b.dataset.fsave);
    if ((b = t('[data-fopen]'))) return freeSheet(b.dataset.fopen);
    if ((b = t('[data-fstop]'))) return freeStop(b.dataset.fstop);
    if (t('[data-fagain]')) { fr.home = null; fr.err = ''; return freeOpen(); }
    if ((b = t('[data-add]'))) return toggle(b.dataset.add);
    if ((b = t('[data-open]'))) return sheet(b.dataset.open);
    if ((b = t('[data-genre]'))) { Object.assign(st, { kind: b.dataset.kind, genre: b.dataset.genre, gname: b.dataset.name, page: 1, list: [] }); load(); root.scrollIntoView({ block: 'start' }); return; }
    if (t('[data-back]')) { Object.assign(st, { kind: '', genre: '', list: [] }); ask++; st.busy = false; return ctx.swap(() => paint(true)); }
    if (t('[data-more]')) { st.page++; return load(); }
    if ((b = t('[data-got]'))) return change({ got: b.dataset.got, on: b.dataset.on === '1' });
    if ((b = t('[data-rm]'))) return change({ remove: b.dataset.rm });
  });
  root.addEventListener('input', (e) => {
    if (!e.target.classList.contains('ex-q')) return;
    if (st.tab === 'free') { fr.q = e.target.value.trim(); clearTimeout(qTimer); if (!fr.q) { frAsk++; fr.busy = false; fr.list = []; paint(); return; } qTimer = setTimeout(freeFind, 450); return; }
    st.q = e.target.value.trim(); clearTimeout(qTimer);
    if (!st.q) { ask++; st.busy = false; st.list = []; if (st.kind) { st.page = 1; load(); } else paint(); return; }
    qTimer = setTimeout(load, 450);
  });
}

// the watchlist again, when it is older than a minute (or asked for)
async function fresh(force) {
  if (!force && Date.now() - wlAt < 60000) return;
  try { wl = await ctx.api('/api/explore/list'); wlAt = Date.now(); ctx.count(waiting().length); if (st.tab === 'tube') tabsPaint(false); else paint(); } catch { /* the PC is asleep: the last list stays */ }
}

export async function render(el, c) {
  ctx = c; if (TUBE) css();
  if (st.tab === 'free' && !ctx.free) st.tab = 'explore'; // the try-out was switched off
  if (root !== el || !el.querySelector('.ex-head')) { root = el; if (!el._ex) { el._ex = true; wire(); } paint(); }
  else if (st.tab === 'tube') tubeOpen();
  fresh(false);
  if (st.tab === 'free') freeOpen();
  if (st.tab !== 'tube') films();
}
async function films() {
  if (!home) { try { home = await ctx.api('/api/explore'); } catch (e) { if (st.tab !== 'explore') return; root.innerHTML = head() + `<p class="empty">${esc(e.message)}</p>`; return; } paint(true); }
}
export const count = () => waiting().length;

// ================= Free films (25 Dec 2026), shown while its try-out is on for this viewer =================
// Rows of old films, and a search, from the Internet Archive's free collections, asked through the PC. + (or the button
// on a film's sheet) has the PC fetch the film into Movies; a strip on top says how far it is, looked at every 3 s only
// while something is being saved and this tab is on screen. Pictures come straight from the archive.
const fr = { home: null, q: '', list: [], busy: false, err: '', jobs: [], timer: 0 };
const frKey = new Map(); let frAsk = 0;
const live = (j) => j.state === 'waiting' || j.state === 'going';
const jobOf = (id) => fr.jobs.find((j) => j.id === id && live(j));
const pct = (j) => (j.size ? Math.min(99, Math.round((j.got / j.size) * 100)) : 0);
const frTag = (x) => { const j = jobOf(x.id); return x.have ? 'In the Lair' : j ? (j.state === 'going' ? `Saving · ${pct(j)}%` : 'Waiting') : ''; };
function frCard(x) {
  frKey.set(x.id, x); const tag = frTag(x);
  return `<div class="ex-c${x.have ? ' here' : tag ? ' on' : ''}" role="listitem" data-fid="${esc(x.id)}">
    <button class="ex-main" data-fopen="${esc(x.id)}" title="${esc(x.title)}"><span class="ex-art"><img src="${esc(x.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">${tag ? `<b class="ex-tag">${tag}</b>` : ''}</span>
    <span class="ex-t">${esc(x.title)}</span><span class="ex-m">${esc([x.year, x.mins ? `${x.mins} min` : '', x.rating ? `★ ${x.rating}` : ''].filter(Boolean).join(' · '))}</span></button>
    ${tag ? '' : `<button class="ex-add" data-fsave="${esc(x.id)}" aria-label="Save to Watchables" title="Save to Watchables">+</button>`}
  </div>`;
}
const mb = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1048576))} MB`);
function stripHtml() {
  const rows = fr.jobs.filter((j) => live(j) || j.state === 'failed');
  return rows.map((j) => `<div class="ex-job${j.state === 'failed' ? ' bad' : ''}" data-job="${esc(j.id)}"><span class="ex-job-t"><b>${esc(j.title)}</b><span>${j.state === 'failed' ? esc(j.error || 'It could not be saved.') : j.state === 'waiting' ? 'Waiting' : `Saving${j.size ? ` · ${pct(j)}% of ${mb(j.size)}` : '…'}`}</span></span>${j.state === 'going' ? `<span class="bar"><span class="bar-fill" style="width:${pct(j)}%"></span></span>` : ''}${live(j) ? `<button class="btn" data-fstop="${esc(j.id)}">Cancel</button>` : ''}</div>`).join('');
}
function freeHtml() {
  const strip = `<div class="ex-jobs">${stripHtml()}</div>`;
  if (fr.q) return strip + (fr.list.length ? `<div class="ex-grid ex-free" role="list">${fr.list.map(frCard).join('')}</div>` : `<p class="empty${fr.busy ? ' ld-late' : ''}">${fr.busy ? 'Looking…' : `No free film called “${esc(fr.q)}”.`}</p>`);
  if (fr.err) return strip + `<p class="empty">${esc(fr.err)} <button class="btn" data-fagain>Try again</button></p>`;
  if (!fr.home) return strip + '<p class="empty ld-late">Loading…</p>';
  return strip + `<div class="ex-free">${fr.home.rows.map((r) => `<section class="ex-row"><h2 class="section-title tight">${esc(r.t)}</h2><div class="ex-track" role="list">${r.items.map(frCard).join('')}</div></section>`).join('')}</div>`;
}
// one film's tiles and the strip brought in line, without redrawing the rows
function frSync() {
  if (!root || (st.tab !== 'free' && !(st.tab === 'explore' && st.q))) return;
  const box = root.querySelector('.ex-jobs'); if (box) box.innerHTML = stripHtml();
  for (const el of root.querySelectorAll('.ex-c[data-fid]')) {
    const x = frKey.get(el.dataset.fid); if (!x) continue; const tag = frTag(x);
    el.classList.toggle('here', !!x.have); el.classList.toggle('on', !!tag && !x.have);
    const art = el.querySelector('.ex-art'); let b = art.querySelector('.ex-tag');
    if (tag) { if (!b) { b = document.createElement('b'); b.className = 'ex-tag'; art.appendChild(b); } if (b.textContent !== tag) b.textContent = tag; } else b?.remove();
    const add = el.querySelector('.ex-add');
    if (tag && add) add.remove();
    else if (!tag && !add) el.insertAdjacentHTML('beforeend', `<button class="ex-add" data-fsave="${esc(x.id)}" aria-label="Save to Watchables" title="Save to Watchables">+</button>`);
  }
}
function frTake(jobs) {
  const before = fr.jobs; fr.jobs = jobs || [];
  let landed = false;
  for (const j of fr.jobs) {
    const was = before.find((b) => b.id === j.id);
    if (j.state === 'done' && (!was || was.state !== 'done')) { const x = frKey.get(j.id); if (x) x.have = j.name || 'yes'; if (was) { landed = true; ctx.toast(`${j.title} is in Watchables`, 'success'); } }
    if (j.state === 'failed' && was && live(was)) ctx.toast(`${j.title}: ${j.error || 'it could not be saved.'}`, 'error');
  }
  if (landed) ctx.reload?.();
  frSync();
  clearTimeout(fr.timer);
  if (fr.jobs.some(live) && root?.isConnected && (st.tab === 'free' || st.q)) fr.timer = setTimeout(frJobs, 3000);
}
async function frJobs() { try { frTake((await ctx.api('/api/classics/jobs')).jobs); } catch { /* the PC is asleep: the strip stays as it was */ } }
async function freeOpen() {
  frJobs();
  if (fr.home || fr.q) return;
  try { fr.home = await ctx.api('/api/classics'); fr.err = ''; }
  catch (e) { fr.err = e.status === 404 ? 'Your PC needs its newest update for this. It gets it by itself within a few minutes.' : e.message; }
  if (st.tab === 'free') paint(true);
}
async function freeFind() {
  const n = ++frAsk; fr.busy = true; fr.old = false; paint();
  try { const d = await ctx.api(`/api/classics?q=${encodeURIComponent(fr.q)}`); if (n !== frAsk) return; fr.list = d.items || []; fr.old = !!d.old; }
  catch (e) { if (n === frAsk) { fr.list = []; ctx.toast(e.message, 'error'); } }
  if (n === frAsk) { fr.busy = false; paint(); }
}
async function freeSave(id) {
  const x = frKey.get(id); if (!x || x.have || jobOf(id)) return;
  fr.jobs = fr.jobs.filter((j) => j.id !== id).concat({ id, title: x.title, state: 'waiting', got: 0, size: 0 }); frSync(); // shown at once
  try { const d = await ctx.post('/api/classics/save', { id, title: x.title }); if (d.had) { x.have = 'yes'; ctx.toast('Already in Watchables'); } frTake(d.jobs); }
  catch (e) { fr.jobs = fr.jobs.filter((j) => j.id !== id); frSync(); ctx.toast(e.message, 'error'); }
}
async function freeStop(id) { try { frTake((await ctx.post('/api/classics/cancel', { id })).jobs); } catch (e) { ctx.toast(e.message, 'error'); } }
async function freeSheet(id) {
  const x = frKey.get(id); if (!x) return;
  const draw = (d) => `<div class="ex-sheet"><img class="ex-sheet-pic ex-sheet-free" src="${esc(x.cover)}" alt="" referrerpolicy="no-referrer">
    <p class="ex-sheet-m">${esc([x.year || d?.year, (x.mins || d?.mins) ? `${x.mins || d.mins} min` : '', x.rating ? `★ ${x.rating}` : '', d?.size ? mb(d.size) : ''].filter(Boolean).join(' · '))}</p>
    <p class="ex-sheet-a">${d ? esc(d.about || 'The archive says nothing more about this one.').replace(/\n+/g, '<br><br>') : 'Looking…'}</p>
    <div class="sheet-group">${x.have ? '<button class="sheet-btn" data-find>In the Lair: show it</button>' : jobOf(id) ? '<button class="sheet-btn" disabled>Being saved to Watchables</button>' : `<button class="sheet-btn" data-save${d && !d.size ? ' disabled' : ''}>${d && !d.size ? 'The archive has no copy that plays here' : 'Save to Watchables'}</button>`}</div></div>`;
  const body = ctx.sheet(x.title, draw(null));
  const hook = () => {
    noPic(body); // hidden, not removed: the lines below tell by this picture whether the sheet still shows this film
    body.querySelector('[data-save]')?.addEventListener('click', () => { ctx.closeSheet(); freeSave(id); });
    body.querySelector('[data-find]')?.addEventListener('click', () => { ctx.closeSheet(); ctx.find(x.title); });
  };
  hook();
  try { const d = await ctx.api(`/api/classics/item/${encodeURIComponent(id)}`); if (body.querySelector('.ex-sheet-free')?.getAttribute('src') === x.cover) { body.innerHTML = draw(d); hook(); } }
  catch (e) { const a = body.querySelector('.ex-sheet-a'); if (a && body.querySelector('.ex-sheet-free')?.getAttribute('src') === x.cover) a.textContent = e.message; }
}
