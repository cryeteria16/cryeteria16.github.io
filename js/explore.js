// Explore and the watchlist (19 Dec 2026, his ask: "an explore page on watchables where users could add any show or movie
// from different genres to a watchlist for which then i'd get the movies and shows").
// Loaded by lair.js the first time Explore is opened. The PC (lair-server explore.js) asks the film list with his own key
// and keeps the one watchlist everybody adds to. Posters come straight from the film list's picture server.
// Nothing here downloads anything: the watchlist is a note for him.
let ctx = null; let root = null;
let home = null; let wl = { items: [], me: '' }; let wlAt = 0;
const st = { tab: 'explore', kind: '', genre: '', gname: '', page: 1, pages: 1, list: [], q: '' };
const byKey = new Map(); // every title seen this visit, for the sheet

const esc = (s) => ctx.esc(s);
const wanted = (key) => wl.items.find((x) => x.key === key && !x.got);
const mine = (it) => it.by.some((y) => y.who === wl.me);
const waiting = () => wl.items.filter((x) => !x.got);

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
    <div class="ex-tabs" role="tablist"><button class="pill-btn${st.tab === 'explore' ? ' on' : ''}" data-tab="explore">Explore</button><button class="pill-btn${st.tab === 'list' ? ' on' : ''}" data-tab="list">Watchlist${n ? ` <b class="dl-n">${n}</b>` : ''}</button></div>
    ${st.tab === 'explore' ? `<input class="ex-q" type="search" placeholder="Find any film or show" value="${esc(st.q)}" aria-label="Find any film or show" enterkeyhint="search">` : ''}
  </div>`;
}

function paint() {
  if (!root || !root.isConnected) return;
  const keepQ = document.activeElement?.classList?.contains('ex-q'); let body = '';
  if (st.tab === 'list') body = listHtml();
  else if (home?.off) body = '<p class="empty">Explore needs the film list switched on at the PC.</p>';
  else if (!home) body = '<p class="empty">Loading…</p>';
  else if (st.q) body = st.list.length ? `<div class="ex-grid" role="list">${st.list.map(card).join('')}</div>` : `<p class="empty">${st.busy ? 'Looking…' : `Nothing called “${esc(st.q)}”.`}</p>`;
  else if (st.kind) {
    body = `<div class="ex-crumb"><button class="btn" data-back>‹ All genres</button><h2 class="section-title tight">${esc(st.gname)} · ${st.kind === 'tv' ? 'Shows' : 'Films'}</h2></div>
      <div class="ex-grid" role="list">${st.list.map(card).join('')}</div>${st.busy ? '<p class="empty">Loading…</p>' : st.page < st.pages ? '<p class="ex-more"><button class="btn" data-more>Show more</button></p>' : ''}`;
  } else {
    body = home.rows.map((r) => row(r.t, r.items)).join('')
      + `<section class="ex-genres"><h2 class="section-title tight">Films by genre</h2>${chips('movie', home.genres.movie)}<h2 class="section-title tight">Shows by genre</h2>${chips('tv', home.genres.tv)}</section>`;
  }
  root.innerHTML = head() + `<p class="ex-note">${st.tab === 'list' ? (ctx.owner ? 'What people would like to watch. Tick one when it is in the Lair.' : 'What you and the others asked for. Ibad adds them when he can.') : 'Tap + on anything you would like to watch here. It goes on the watchlist for Ibad to get.'}</p>` + body;
  if (keepQ) { const q = root.querySelector('.ex-q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
}

function listHtml() {
  const line = (it) => {
    const who = it.by.map((y) => (y.who === wl.me ? 'you' : y.name)).join(', ');
    const here = !it.got && ctx.have(it.title, it.kind);
    return `<div class="ex-li${it.got ? ' got' : ''}" role="listitem"><span class="ex-li-art">${it.poster ? `<img src="${esc(it.poster)}" alt="" loading="lazy">` : ''}</span>
      <span class="ex-li-w"><b>${esc(it.title)}</b><span>${it.kind === 'tv' ? 'Show' : 'Film'}${it.year ? ` · ${it.year}` : ''}${who ? ` · asked by ${esc(who)}` : ''}${here ? ' · looks like it is in the Lair now' : ''}</span></span>
      ${ctx.owner ? `<button class="btn" data-got="${it.key}" data-on="${it.got ? 0 : 1}">${it.got ? 'Not yet' : 'Got it'}</button>` : ''}
      ${ctx.owner || (mine(it) && !it.got) ? `<button class="round" data-rm="${it.key}" aria-label="Remove" title="Remove">✕</button>` : ''}</div>`;
  };
  const open = waiting(); const got = wl.items.filter((x) => x.got).sort((a, b) => b.got - a.got).slice(0, 30);
  if (!open.length && !got.length) return '<p class="empty">Nothing on the watchlist yet. Explore, and tap + on what you would like to watch.</p>';
  return `<div class="ex-list" role="list">${open.map(line).join('') || '<p class="empty">Nothing waiting.</p>'}</div>${got.length ? `<h2 class="section-title tight">Got</h2><div class="ex-list" role="list">${got.map(line).join('')}</div>` : ''}`;
}

async function change(body, okMsg) {
  try { wl = await ctx.post('/api/explore/list', body); wlAt = Date.now(); if (okMsg) ctx.toast(okMsg, 'success'); }
  catch (e) { ctx.toast(e.message, 'error'); }
  paint(); ctx.count(waiting().length);
}
function toggle(key) {
  const x = byKey.get(key) || wl.items.find((i) => i.key === key); if (!x) return;
  const on = wanted(key);
  if (on && mine(on)) return change({ remove: key }, `${x.title} is off the watchlist.`);
  return change({ add: { key, title: x.title, year: x.year, poster: x.poster } }, on ? `Noted: you would like ${x.title} too.` : `${x.title} is on the watchlist.`);
}
function sheet(key) {
  const x = byKey.get(key); if (!x) return;
  const here = ctx.have(x.title, x.kind); const on = wanted(key);
  const body = ctx.sheet(x.title, `<div class="ex-sheet">${x.back || x.poster ? `<img class="ex-sheet-pic${x.back ? '' : ' tall'}" src="${esc(x.back || x.poster)}" alt="">` : ''}
    <p class="ex-sheet-m">${x.kind === 'tv' ? 'Show' : 'Film'}${x.year ? ` · ${x.year}` : ''}${x.rating ? ` · ★ ${x.rating}` : ''}</p>
    <p class="ex-sheet-a">${esc(x.about || 'No description.')}</p>
    ${on ? `<p class="ex-sheet-m">Asked for by ${esc(on.by.map((y) => (y.who === wl.me ? 'you' : y.name)).join(', '))}.</p>` : ''}
    <div class="sheet-group">${here ? '<button class="sheet-btn" data-find>Already in the Lair: show it</button>' : `<button class="sheet-btn" data-tog>${on && mine(on) ? 'Take off the watchlist' : on ? 'I would like this too' : 'Add to the watchlist'}</button>`}</div></div>`);
  body.querySelector('[data-tog]')?.addEventListener('click', () => { ctx.closeSheet(); toggle(key); });
  body.querySelector('[data-find]')?.addEventListener('click', () => { ctx.closeSheet(); ctx.find(x.title); });
}

let qTimer = 0; let ask = 0;
async function load() {
  const n = ++ask; st.busy = true; paint();
  try {
    if (st.q) { const d = await ctx.api(`/api/explore?q=${encodeURIComponent(st.q)}`); if (n !== ask) return; st.list = d.items || []; }
    else if (st.kind) { const d = await ctx.api(`/api/explore?kind=${st.kind}&genre=${st.genre}&page=${st.page}`); if (n !== ask) return; st.list = st.page > 1 ? st.list.concat(d.items.filter((x) => !st.list.some((y) => y.key === x.key))) : d.items; st.pages = d.pages || 1; }
  } catch (e) { if (n === ask) ctx.toast(e.message, 'error'); }
  if (n === ask) { st.busy = false; paint(); }
}

function wire() {
  root.addEventListener('click', (e) => {
    const t = (sel) => e.target.closest(sel);
    let b;
    if ((b = t('[data-tab]'))) { st.tab = b.dataset.tab; paint(); if (st.tab === 'list') fresh(true); return; }
    if ((b = t('[data-add]'))) return toggle(b.dataset.add);
    if ((b = t('[data-open]'))) return sheet(b.dataset.open);
    if ((b = t('[data-genre]'))) { Object.assign(st, { kind: b.dataset.kind, genre: b.dataset.genre, gname: b.dataset.name, page: 1, list: [] }); load(); root.scrollIntoView({ block: 'start' }); return; }
    if (t('[data-back]')) { Object.assign(st, { kind: '', genre: '', list: [] }); ask++; st.busy = false; return paint(); }
    if (t('[data-more]')) { st.page++; return load(); }
    if ((b = t('[data-got]'))) return change({ got: b.dataset.got, on: b.dataset.on === '1' });
    if ((b = t('[data-rm]'))) return change({ remove: b.dataset.rm });
  });
  root.addEventListener('input', (e) => {
    if (!e.target.classList.contains('ex-q')) return;
    st.q = e.target.value.trim(); clearTimeout(qTimer);
    if (!st.q) { ask++; st.busy = false; st.list = []; if (st.kind) { st.page = 1; load(); } else paint(); return; }
    qTimer = setTimeout(load, 450);
  });
}

// the watchlist again, when it is older than a minute (or asked for)
async function fresh(force) {
  if (!force && Date.now() - wlAt < 60000) return;
  try { wl = await ctx.api('/api/explore/list'); wlAt = Date.now(); ctx.count(waiting().length); paint(); } catch { /* the PC is asleep: the last list stays */ }
}

export async function render(el, c) {
  ctx = c;
  if (root !== el || !el.querySelector('.ex-head')) { root = el; if (!el._ex) { el._ex = true; wire(); } paint(); }
  fresh(false);
  if (!home) { try { home = await ctx.api('/api/explore'); } catch (e) { root.innerHTML = head() + `<p class="empty">${esc(e.message)}</p>`; return; } paint(); }
}
export const count = () => waiting().length;
