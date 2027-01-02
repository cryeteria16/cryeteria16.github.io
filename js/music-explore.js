// Music Explore and the songs wishlist (19 Dec 2026
// ).
// Loaded by music.js the first time Explore is opened. The PC (lair-server music-explore.js) reads Apple's free public
// charts and search (no key) and keeps the one list everybody with Music adds to. Covers come straight from Apple's
// picture server. Nothing here downloads or plays anything: the list is a note for the owner. Same shapes as js/explore.js.
let ctx = null; let root = null;
let home = null; let wl = { items: [], me: '' }; let wlAt = 0;
const st = { tab: 'explore', genre: '', gname: '', kind: 'song', list: [], q: '', busy: false };
const byKey = new Map();

const esc = (s) => ctx.esc(s);
const wanted = (key) => wl.items.find((x) => x.key === key && !x.got);
const mine = (it) => it.by.some((y) => y.who === wl.me);
const waiting = () => wl.items.filter((x) => !x.got);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const kindOf = (x) => (x.kind === 'album' ? 'Album' : 'Song');
// The PC marks an answer "old" when Apple did not answer and this is what it said last
const oldLine = () => ((st.tab === 'explore' && (st.q || st.genre ? st.old : home?.old)) ? '<p class="ex-note">Apple’s lists are not answering. This is what they said last.</p>' : '');

function card(x) {
  byKey.set(x.key, x);
  const here = ctx.have(x); const on = wanted(x.key); const lab = on && mine(on) ? 'Take off the list' : 'Add to the list';
  return `<div class="ex-c${here ? ' here' : on ? ' on' : ''}" role="listitem" data-key="${x.key}">
    <button class="ex-main" data-open="${x.key}" title="${esc(x.title)}"><span class="ex-art">${x.art ? `<img src="${esc(x.art)}" alt="" loading="lazy" decoding="async">` : ''}${here ? '<b class="ex-tag">In the Lair</b>' : on ? '<b class="ex-tag">On the list</b>' : ''}</span>
    <span class="ex-t">${esc(x.title)}</span><span class="ex-m">${esc(x.artist || kindOf(x))}${x.kind === 'album' ? ' · Album' : ''}</span></button>
    ${here ? '' : `<button class="ex-add" data-add="${x.key}" aria-label="${lab}" title="${lab}">${on && mine(on) ? '✓' : '+'}</button>`}
  </div>`;
}
const row = (t, items) => (items.length ? `<section class="ex-row"><h2 class="section-title tight">${esc(t)}</h2><div class="ex-track" role="list">${items.map(card).join('')}</div></section>` : '');

function head() {
  const n = waiting().length;
  return `<div class="ex-head">
    <div class="ex-tabs" role="tablist"><button class="pill-btn${st.tab === 'explore' ? ' on' : ''}" data-tab="explore">Explore</button><button class="pill-btn${st.tab === 'list' ? ' on' : ''}" data-tab="list">Wanted${n ? ` <b class="dl-n">${n}</b>` : ''}</button></div>
    ${st.tab === 'explore' ? `<input class="ex-q" type="search" placeholder="Find any song, album or artist" value="${esc(st.q)}" aria-label="Find any song, album or artist" enterkeyhint="search">` : ''}
  </div>`;
}

function paint(arrive) {
  if (!root || !root.isConnected) return;
  root.classList.toggle('ex-arrive', !!arrive);
  const keepQ = document.activeElement?.classList?.contains('ex-q'); let body = '';
  if (st.tab === 'list') body = listHtml();
  else if (!home) body = '<p class="empty ld-late">Loading…</p>';
  else if (st.q) body = st.list.length ? `<div class="ex-grid" role="list">${st.list.map(card).join('')}</div>` : `<p class="empty${st.busy ? ' ld-late' : ''}">${st.busy ? 'Looking…' : `Nothing called “${esc(st.q)}”.`}</p>`;
  else if (st.genre) {
    body = `<div class="ex-crumb"><button class="btn" data-back>‹ All genres</button><h2 class="section-title tight">${esc(st.gname)}</h2>
      <span class="ex-kinds"><button class="pill-btn${st.kind === 'song' ? ' on' : ''}" data-kind="song">Songs</button><button class="pill-btn${st.kind === 'album' ? ' on' : ''}" data-kind="album">Albums</button></span></div>
      <div class="ex-grid" role="list">${st.list.map(card).join('')}</div>${st.busy ? '<p class="empty ld-late">Loading…</p>' : st.list.length ? '' : '<p class="empty">Nothing in this one right now.</p>'}`;
  } else {
    body = home.rows.map((r) => row(r.t, r.items)).join('')
      + `<section class="ex-genres"><h2 class="section-title tight">By genre</h2><div class="ex-chips">${home.genres.map((g) => `<button class="pill-btn" data-genre="${g.id}" data-name="${esc(g.name)}">${esc(g.name)}</button>`).join('')}</div></section>`;
  }
  root.innerHTML = head() + `<p class="ex-note">${st.tab === 'list' ? (ctx.owner ? 'Songs and albums to get. Tick one when it is in the Music folder.' : 'What you and the others asked for. Ibad adds them when he can.') : (ctx.owner ? 'Tap + on anything you want. It goes on your Wanted list, to get later.' : 'Tap + on anything you would like to hear here. It goes on the list for Ibad to get.')}</p>` + oldLine() + body;
  if (keepQ) { const q = root.querySelector('.ex-q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
}

function listHtml() {
  const line = (it) => {
    const who = it.by.map((y) => (y.who === wl.me ? 'you' : y.name)).join(', ');
    const here = !it.got && ctx.have(it);
    return `<div class="ex-li${it.got ? ' got' : ''}" role="listitem" data-key="${it.key}"><span class="ex-li-art">${it.art ? `<img src="${esc(it.art)}" alt="" loading="lazy">` : ''}</span>
      <span class="ex-li-w"><b>${esc(it.title)}</b><span>${esc([it.artist, kindOf(it), it.year].filter(Boolean).join(' · '))}${who && !(ctx.owner && who === 'you') ? ` · asked by ${esc(who)}` : ''}${here ? ' · looks like it is in the Lair now' : ''}</span></span>
      ${ctx.owner ? `<button class="btn" data-got="${it.key}" data-on="${it.got ? 0 : 1}">${it.got ? 'Not yet' : 'Got it'}</button>` : ''}
      ${ctx.owner || (mine(it) && !it.got) ? `<button class="round" data-rm="${it.key}" aria-label="Remove" title="Remove">✕</button>` : ''}</div>`;
  };
  const open = waiting(); const got = wl.items.filter((x) => x.got).sort((a, b) => b.got - a.got).slice(0, 30);
  if (!open.length && !got.length) return '<p class="empty">Nothing on the list yet. Explore, and tap + on what you want.</p>';
  return `${ctx.owner && open.length ? '<p class="ex-more"><button class="btn" data-copy>Copy the list as text</button></p>' : ''}<div class="ex-list" role="list">${open.map(line).join('') || '<p class="empty">Nothing waiting.</p>'}</div>${got.length ? `<h2 class="section-title tight">Got</h2><div class="ex-list" role="list">${got.map(line).join('')}</div>` : ''}`;
}

function tabsPaint(bump) {
  const t = root?.querySelector('.ex-tabs [data-tab="list"]'); if (!t) return;
  const n = waiting().length; t.innerHTML = `Wanted${n ? ` <b class="dl-n${bump ? ' ex-bump' : ''}">${n}</b>` : ''}`;
}
function cardSync(key, lively) {
  if (!root) return;
  const on = wanted(key); const isMine = !!on && mine(on);
  for (const el of root.querySelectorAll(`.ex-c[data-key="${key}"]`)) {
    if (el.classList.contains('here')) continue;
    el.classList.toggle('on', !!on);
    const b = el.querySelector('.ex-add'); const label = isMine ? 'Take off the list' : 'Add to the list';
    if (b) { b.textContent = isMine ? '✓' : '+'; b.title = label; b.setAttribute('aria-label', label); if (lively && !calm()) { b.classList.remove('ex-pop'); void b.offsetWidth; b.classList.add('ex-pop'); } }
    const art = el.querySelector('.ex-art'); let tag = art.querySelector('.ex-tag');
    if (on && !tag) { tag = document.createElement('b'); tag.className = `ex-tag${lively ? ' ex-tag-in' : ''}`; tag.textContent = 'On the list'; art.appendChild(tag); }
    else if (!on && tag) { if (lively && !calm()) { tag.classList.add('ex-tag-out'); setTimeout(() => tag.remove(), 220); } else tag.remove(); }
  }
}
async function send(body, okMsg, key) {
  try { wl = await ctx.post('/api/music/explore/list', body); wlAt = Date.now(); if (okMsg) ctx.toast(okMsg, 'success'); }
  catch (e) { ctx.toast(e.message, 'error'); try { wl = await ctx.api('/api/music/explore/list'); } catch { /* keeps what it had */ } }
  if (st.tab === 'list') paint(); else { if (key) cardSync(key, false); tabsPaint(false); }
}
function change(body) {
  const key = body.remove || body.got; const line = root?.querySelector(`.ex-li[data-key="${key}"]`);
  if (!line || calm()) return send(body);
  line.style.height = `${line.offsetHeight}px`; void line.offsetHeight; line.classList.add('ex-li-out'); line.style.height = '0px';
  return new Promise((r) => setTimeout(r, 260)).then(() => send(body));
}
function toggle(key) {
  const x = byKey.get(key) || wl.items.find((i) => i.key === key); if (!x) return;
  const on = wanted(key); const me = wl.me || 'me';
  if (on && mine(on)) {
    on.by = on.by.filter((y) => y.who !== wl.me); if (!on.by.length) wl.items = wl.items.filter((i) => i !== on);
    cardSync(key, true); tabsPaint(true);
    return send({ remove: key }, `${x.title} is off the list.`, key);
  }
  if (on) on.by.push({ who: me, name: 'you', at: Date.now() }); else wl.items.unshift({ key, kind: x.kind, title: x.title, artist: x.artist, album: x.album, year: x.year, art: x.art, by: [{ who: me, name: 'you', at: Date.now() }], got: 0 });
  if (!wl.me) wl.me = me;
  cardSync(key, true); tabsPaint(true);
  return send({ add: { key, title: x.title, artist: x.artist, album: x.album, year: x.year, art: x.art } }, on ? `Noted: you would like ${x.title} too.` : `${x.title} is on the list.`, key);
}
function sheet(key) {
  const x = byKey.get(key); if (!x) return;
  const here = ctx.have(x); const on = wanted(key);
  const body = ctx.sheet(x.title, `<div class="ex-sheet">${x.art ? `<img class="ex-sheet-pic sq" src="${esc(x.art.replace('/300x300bb.', '/600x600bb.'))}" alt="">` : ''}
    <p class="ex-sheet-m">${esc([kindOf(x), x.artist, x.kind === 'song' ? x.album : (x.n ? `${x.n} songs` : ''), x.year, x.genre].filter(Boolean).join(' · '))}</p>
    ${on ? `<p class="ex-sheet-m">Asked for by ${esc(on.by.map((y) => (y.who === wl.me ? 'you' : y.name)).join(', '))}.</p>` : ''}
    <div class="sheet-group">${here ? '<button class="sheet-btn" data-find>Already in the Lair: show it</button>' : `<button class="sheet-btn" data-tog>${on && mine(on) ? 'Take off the list' : on ? 'I would like this too' : 'Add to the list'}</button>`}
    ${x.artist ? '<button class="sheet-btn" data-more>More by this artist</button>' : ''}</div></div>`);
  body.querySelector('[data-tog]')?.addEventListener('click', () => { ctx.closeSheet(); toggle(key); });
  body.querySelector('.ex-sheet-pic')?.addEventListener('error', (e) => e.target.remove(), { once: true });
  body.querySelector('[data-find]')?.addEventListener('click', () => { ctx.closeSheet(); ctx.find(x); });
  body.querySelector('[data-more]')?.addEventListener('click', () => { ctx.closeSheet(); st.tab = 'explore'; st.q = x.artist.split(/,| & | feat/i)[0].trim(); load(); });
}

let qTimer = 0; let ask = 0;
async function load() {
  const n = ++ask; st.busy = true; st.old = false; paint();
  try {
    if (st.q) { const d = await ctx.api(`/api/music/explore?q=${encodeURIComponent(st.q)}`); if (n !== ask) return; st.list = d.items || []; st.old = !!d.old; }
    else if (st.genre) { const d = await ctx.api(`/api/music/explore?genre=${st.genre}&kind=${st.kind}`); if (n !== ask) return; st.list = d.items || []; st.old = !!d.old; }
  } catch (e) { if (n === ask) ctx.toast(e.message, 'error'); }
  if (n === ask) { st.busy = false; paint(!st.q); }
}

function wire() {
  // a cover that does not come (Apple's picture server is down) is taken away: the tile keeps its name on its plain back
  root.addEventListener('error', (e) => { if (e.target?.tagName === 'IMG') e.target.remove(); }, true);
  root.addEventListener('click', (e) => {
    const t = (sel) => e.target.closest(sel);
    let b;
    if ((b = t('[data-tab]'))) { if (st.tab === b.dataset.tab) return; st.tab = b.dataset.tab; paint(true); if (st.tab === 'list') fresh(true); return; }
    if ((b = t('[data-add]'))) return toggle(b.dataset.add);
    if ((b = t('[data-open]'))) return sheet(b.dataset.open);
    if ((b = t('[data-genre]'))) { Object.assign(st, { genre: b.dataset.genre, gname: b.dataset.name, kind: 'song', list: [] }); load(); root.scrollIntoView({ block: 'start' }); return; }
    if ((b = t('[data-kind]'))) { if (st.kind === b.dataset.kind) return; st.kind = b.dataset.kind; st.list = []; return load(); }
    if (t('[data-back]')) { Object.assign(st, { genre: '', list: [] }); ask++; st.busy = false; return paint(true); }
    if ((b = t('[data-got]'))) return change({ got: b.dataset.got, on: b.dataset.on === '1' });
    if ((b = t('[data-rm]'))) return change({ remove: b.dataset.rm });
    if (t('[data-copy]')) { const text = waiting().map((x) => `${x.artist ? `${x.artist} - ` : ''}${x.title}${x.kind === 'album' ? ' (album)' : ''}`).join('\n'); return navigator.clipboard.writeText(text).then(() => ctx.toast('Copied', 'success'), () => ctx.toast('Could not copy.', 'error')); }
  });
  root.addEventListener('input', (e) => {
    if (!e.target.classList.contains('ex-q')) return;
    st.q = e.target.value.trim(); clearTimeout(qTimer);
    if (!st.q) { ask++; st.busy = false; st.list = []; if (st.genre) load(); else paint(); return; }
    qTimer = setTimeout(load, 450);
  });
}

async function fresh(force) {
  if (!force && Date.now() - wlAt < 60000) return;
  try { wl = await ctx.api('/api/music/explore/list'); wlAt = Date.now(); paint(); } catch { /* the PC is asleep: the last list stays */ }
}

export async function render(el, c) {
  ctx = c;
  if (root !== el || !el.querySelector('.ex-head')) { root = el; if (!el._ex) { el._ex = true; wire(); } paint(); }
  fresh(false);
  if (!home) { try { home = await ctx.api('/api/music/explore'); } catch (e) { if (root.isConnected) root.innerHTML = `<p class="empty">${esc(e.offline ? 'Explore needs your PC to be on.' : /404|not found/i.test(e.message) ? 'Explore is getting ready on the PC. Try again in a few minutes.' : e.message)}</p>`; return; } paint(true); }
}
// the best cover for an album the owner owns, for music.js (owner): '' when nothing matches well
export async function findCover(api, artist, album, norm) {
  const d = await api(`/api/music/explore?q=${encodeURIComponent(`${artist} ${album}`.trim().slice(0, 80))}`);
  const a = norm(album); const who = norm(artist);
  const hit = (d.items || []).find((x) => x.kind === 'album' && x.art && norm(x.title) === a && (!who || norm(x.artist).includes(who) || who.includes(norm(x.artist))));
  return hit ? hit.art : '';
}
