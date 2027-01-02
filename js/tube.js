// YouTube in Explore (2 Jan 2027): the newest videos of the channels somebody follows; the one that is chosen fills the page.
// The PC keeps the list and asks the channels (lair-server tube.js); there are no Shorts. Everybody has channels of their
// own: found by name or link, or brought in from the Google account they follow them with. Loaded by explore.js.
// Videos play here in YouTube's own player, which is only asked for once Watch is pressed. The arrow opens Download.
//   render(el, ctx)   leave()   ctx: { api, post, esc, icon, toast, sheet, closeSheet, room, grab, hush, haptic, owner, live }
let ctx = null; let root = null; let d = null; let err = ''; let ch = ''; let on = ''; let n = 0; let timer = 0; let at = 0; let x = 0; let all = null;
const esc = (s) => ctx.esc(s); const $ = (s) => root?.querySelector(s);
const wide = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; const old = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; const big = (id) => `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function ago(t) {
  if (!t) return ''; const h = (Date.now() - t) / 3600e3; const say = (k, w) => `${k} ${w}${k === 1 ? '' : 's'} ago`;
  if (h < 1) return 'Just now'; if (h < 24) return say(Math.floor(h), 'hour'); const D = Math.floor(h / 24); if (D < 2) return 'Yesterday';
  return D < 14 ? say(D, 'day') : D < 60 ? say(Math.floor(D / 7), 'week') : D < 365 ? say(Math.floor(D / 30), 'month') : say(Math.floor(D / 365), 'year');
}
const PLUS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const face = (c) => `<span class="tu-f">${esc([...(c.name || '?')][0])}${c.pic ? `<img src="${esc(c.pic)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`;

// ---------- the list ----------
async function load(quiet) {
  const k = ++n; clearTimeout(timer); const was = ch;
  try { const r = await ctx.api(`/api/tube${ch ? `?ch=${ch}` : ''}`); if (k !== n) return; err = ''; at = Date.now(); const before = d; d = r; if (!ch) all = r; if (!quiet || !before || JSON.stringify([before.items, before.channels, before.google]) !== JSON.stringify([r.items, r.channels, r.google])) paint(); if (r.busy) timer = setTimeout(() => { if (root?.isConnected && was === ch) load(true); }, 1500); }
  catch (e) { if (k !== n) return; if (quiet && d) return; err = e.status === 404 ? 'Your PC needs its newest update for this. It gets it by itself within a few minutes.' : e.message; paint(); }
}
async function further() {
  if (!d?.more || d.asking) return; d.asking = true; const mine = d;
  try { const r = await ctx.api(`/api/tube?${ch ? `ch=${ch}&` : ''}skip=${d.items.length}`); if (d !== mine) return; const had = new Set(d.items.map((v) => v.id)); const add = r.items.filter((v) => !had.has(v.id)); d.items.push(...add); d.more = r.more && add.length > 0; $('.tu-strip')?.insertAdjacentHTML('beforeend', add.map(tile).join('')); } catch { /* the next pull asks again */ } finally { mine.asking = false; }
}
const tile = (v) => `<button type="button" role="listitem" class="tu-v${v.id === on ? ' on' : ''}" data-v="${v.id}"><span class="tu-pic"><img src="${wide(v.id)}" alt="" loading="lazy" decoding="async"></span><b>${esc(v.title)}</b><small>${esc([ch ? '' : v.by, v.at ? ago(v.at).toLowerCase() : v.ago].filter(Boolean).join(', '))}</small></button>`;
const faces = () => `<div class="tu-faces" role="group" aria-label="Channels">${(d?.channels || []).slice(0, 200).map((c) => `<button type="button" class="tu-c" data-ch="${c.id}" aria-pressed="${c.id === ch}" title="${esc(c.name)}" aria-label="${esc(c.name)}">${face(c)}</button>`).join('')}<button type="button" class="tu-c tu-plus" data-add aria-label="Add or find channels" title="Add or find channels"><span class="tu-f">${PLUS}</span></button></div>`;

function paint() {
  if (!root?.isConnected) return; const keep = $('.tu-faces')?.scrollLeft || 0;
  if (!d && !err) { root.innerHTML = '<div class="tu tu-wait"><p class="empty ld-late">Loading…</p></div>'; return; }
  if (err) { ctx.room(null); root.innerHTML = `<div class="tu"><p class="empty">${esc(err)} <button type="button" class="btn" data-again>Try again</button></p></div>`; return; }
  if (!d.channels.length) {
    ctx.room(null);
    root.innerHTML = `<div class="tu tu-none"><h2 class="tu-big">Your channels,<br>nothing else</h2><p>The newest videos from the people you like to watch. No Shorts.</p><div class="tu-btns"><button type="button" class="tu-go" data-add>Find a channel</button>${d.google.can || ctx.owner ? `<button type="button" class="tu-ghost" data-google>${d.google.on ? 'Google account' : 'Connect YouTube'}</button>` : ''}</div>${d.google.on && !d.google.n ? '<p class="tu-small">Your Google account is connected, but it follows no channels yet.</p>' : ''}</div>`; return;
  }
  if (!d.items.length) { root.innerHTML = `<div class="tu">${faces()}<p class="empty">${d.busy ? 'Asking your channels…' : 'Nothing here yet. This channel may only put up Shorts.'}</p></div>`; return; }
  if (!d.items.some((v) => v.id === on)) on = d.items[0].id;
  root.innerHTML = `<div class="tu">${d.google.lost ? '<p class="tu-lost">Google asks you to connect your account again. <button type="button" class="btn" data-google>Connect</button></p>' : ''}${faces()}<section class="tu-stage"><div class="tu-words"><div class="tu-say"><p class="tu-by"></p><h2 class="tu-big"></h2></div><div class="tu-btns"><button type="button" class="tu-go" data-watch>${ctx.icon('playf')}<span>Watch</span></button>${ctx.grab ? `<button type="button" class="tu-ghost tu-down" data-down aria-label="Download" title="Download">${ctx.icon('down')}</button>` : ''}</div></div><div class="tu-strip" role="list">${d.items.map(tile).join('')}</div></section></div>`;
  const f = $('.tu-faces'); f.scrollLeft = keep; const s = $('.tu-strip'); if (x) s.scrollLeft = x; s.addEventListener('scroll', () => { x = s.scrollLeft; if (s.scrollWidth - s.clientWidth - x < 900) further(); }, { passive: true }); say();
}
// the chosen one: its name, and its picture behind everything (the large one, where YouTube has it; a missing one answers with a tiny grey picture)
function say() {
  const v = d.items.find((i) => i.id === on); if (!v) return; const h = $('.tu-big'); h.textContent = v.title; h.classList.toggle('long', v.title.length > 34); h.classList.toggle('longer', v.title.length > 62);
  const c = d.channels.find((i) => i.id === v.ch) || { name: v.by }; $('.tu-by').innerHTML = `${face(c)}<b>${esc(v.by || c.name)}</b><span>${esc(ago(v.at))}</span>`;
  const put = (url) => { if (on === v.id && root.isConnected && ctx.live()) { document.body.classList.add('tu-on'); ctx.room({ url, small: wide(v.id), kind: 'film', at: '50% 40%' }); } };
  const i = new Image(); i.onload = () => put(i.naturalWidth > 200 ? big(v.id) : old(v.id)); i.onerror = () => put(old(v.id)); i.src = big(v.id);
}
function pick(b) {
  if (b.dataset.v === on) return watch(d.items.find((v) => v.id === on)); const s = $('.tu-strip'); s.querySelector('.on')?.classList.remove('on'); b.classList.add('on'); on = b.dataset.v; ctx.haptic?.('select');
  const w = $('.tu-words'); w.classList.remove('say'); void w.offsetWidth; w.classList.add('say'); say();
  const pad = parseFloat(getComputedStyle(s).paddingLeft); const to = b.offsetLeft - pad; if (to < s.scrollLeft || b.offsetLeft + b.offsetWidth > s.scrollLeft + s.clientWidth - 30) s.scrollTo({ left: to, behavior: calm() ? 'auto' : 'smooth' });
  return undefined;
}

// ---------- watching, here ----------
const HOST = 'https://www.youtube-nocookie.com'; let now = null;
export function shut() { const w = now; if (!w) return; now = null; window.removeEventListener('message', w.hear); document.removeEventListener('keydown', w.key, true); w.el.remove(); document.documentElement.classList.remove('tu-open'); w.back?.focus?.({ preventScroll: true }); }
export function watch(v) {
  if (!v) return; shut(); ctx.hush?.(); const back = document.activeElement;
  const el = document.createElement('div'); el.className = 'tu-watch'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', v.title);
  el.innerHTML = `<div class="tu-w-v"><iframe allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${esc(v.title)}"></iframe></div><div class="tu-w-t"><div><b>${esc(v.title)}</b><small>${esc([v.by, v.at ? ago(v.at) : v.ago].filter(Boolean).join(', '))}</small></div>${ctx.grab ? `<button type="button" class="tu-ghost" data-d aria-label="Download" title="Download">${ctx.icon('down')}</button>` : ''}<button type="button" class="tu-ghost" data-x aria-label="Close" title="Close">${ctx.icon('x')}</button></div>`;
  const f = el.querySelector('iframe'); f.src = `${HOST}/embed/${v.id}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  const hear = (e) => { if (e.origin !== HOST || e.source !== f.contentWindow) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m.event === 'onError') f.replaceWith(Object.assign(document.createElement('p'), { className: 'tu-w-no', innerHTML: `This one only plays on YouTube itself. <a href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">Open it there</a>` })); };
  f.addEventListener('load', () => { let k = 0; const t = setInterval(() => { if (++k > 12 || !f.isConnected) return clearInterval(t); try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), HOST); } catch { /* gone */ } return undefined; }, 300); });
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } else if (e.key === 'Tab') { const l = [...el.querySelectorAll('button, iframe, a')]; const i = l.indexOf(document.activeElement); if (i < 0 || (e.shiftKey ? i === 0 : i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); } } };
  el.addEventListener('click', (e) => { if (e.target.closest('[data-d]')) { shut(); ctx.grab(`https://www.youtube.com/watch?v=${v.id}`); } else if (e.target === el || e.target.closest('[data-x]')) shut(); });
  window.addEventListener('message', hear); document.addEventListener('keydown', key, true); document.body.append(el); document.documentElement.classList.add('tu-open'); now = { el, hear, key, back }; el.querySelector('[data-x]').focus({ preventScroll: true });
}
window.addEventListener('hashchange', shut); window.addEventListener('popstate', shut);

// ---------- finding, and the list of channels ----------
function finder() {
  const body = ctx.sheet('Channels', `<div class="tu-find"><input class="ex-q" type="search" placeholder="A channel, a video or a link" aria-label="Find a channel or a video" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false"><div class="tu-res" aria-live="polite"></div></div>`);
  const q = body.querySelector('input'); const res = body.querySelector('.tu-res'); let t = 0; let k = 0; let hits = { channels: [], items: [] };
  const line = (c, have) => `<div class="tu-li" data-id="${c.id}">${face(c)}<span class="tu-li-t"><b>${esc(c.name)}</b>${c.note ? `<small>${esc(c.note)}</small>` : ''}</span><button type="button" class="tu-tog${have ? ' have' : ''}" data-tog aria-pressed="${have}">${have ? 'Remove' : 'Add'}</button></div>`;
  const mine = () => { const l = all?.channels || d?.channels || []; const g = d?.google || {}; res.innerHTML = `${g.can || ctx.owner ? `<button type="button" class="tu-gl" data-google><span><b>${g.on ? 'Google account connected' : 'Connect YouTube'}</b><small>${g.on ? `${g.n} ${g.n === 1 ? 'channel' : 'channels'} you follow there` : 'Brings in every channel you follow there'}</small></span></button>` : ''}${l.length ? l.map((c) => line(c, true)).join('') : ''}`; };
  const go = async () => {
    const w = q.value.trim(); const m = ++k; if (w.length < 2) return mine(); res.innerHTML = '<p class="empty ld-late">Looking…</p>';
    try { const r = await ctx.api(`/api/tube/find?q=${encodeURIComponent(w)}`); if (m !== k) return undefined; hits = r; res.innerHTML = r.channels.map((c) => line(c, c.on)).join('') + (r.items.length ? `<h3 class="tu-h">Videos</h3><div class="tu-hits">${r.items.map((v) => `<button type="button" class="tu-v" data-v="${v.id}"><span class="tu-pic"><img src="${wide(v.id)}" alt="" loading="lazy">${v.long ? `<i>${esc(v.long)}</i>` : ''}</span><b>${esc(v.title)}</b><small>${esc([v.by, v.ago].filter(Boolean).join(', '))}</small></button>`).join('')}</div>` : '') || '<p class="empty">Nothing found for that.</p>'; }
    catch (e) { if (m === k) res.innerHTML = `<p class="empty">${esc(e.message)}</p>`; } return undefined;
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(go, 450); }); q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(t); q.blur(); go(); } });
  res.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
  res.addEventListener('click', async (e) => {
    if (e.target.closest('[data-google]')) return google();
    const vb = e.target.closest('[data-v]'); if (vb) return watch(hits.items.find((v) => v.id === vb.dataset.v));
    const b = e.target.closest('[data-tog]'); if (!b || b.disabled) return undefined; const id = b.closest('.tu-li').dataset.id; const have = b.getAttribute('aria-pressed') === 'true'; const c = hits.channels.find((i) => i.id === id) || (all?.channels || []).find((i) => i.id === id) || {};
    b.disabled = true; try { await ctx.post('/api/tube', have ? { remove: id } : { add: { id, name: c.name, pic: c.pic } }); ctx.haptic?.('select'); b.setAttribute('aria-pressed', String(!have)); b.textContent = have ? 'Add' : 'Remove'; b.classList.toggle('have', !have); if (have && ch === id) ch = ''; c.on = !have; await load(true); } catch (x2) { ctx.toast(x2.message, 'error'); } finally { b.disabled = false; } return undefined;
  });
  mine(); if (matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => q.focus(), 60);
}

// ---------- the Google account ----------
async function google() {
  const g = d?.google || {};
  if (!g.can) return ctx.owner ? setup() : undefined;
  if (g.on) {
    const b = ctx.sheet('Google account', `<div class="tu-g"><p>${g.n} ${g.n === 1 ? 'channel comes' : 'channels come'} from your YouTube account. A channel you follow there shows up here within half a day.</p><div class="sheet-group"><button class="sheet-btn" data-off>Disconnect</button></div></div>`);
    b.querySelector('[data-off]').addEventListener('click', async (e) => { e.target.disabled = true; try { await ctx.post('/api/tube/disconnect', {}); ch = ''; ctx.closeSheet(); ctx.toast('Disconnected. The channels you added here stay.', 'success'); load(); } catch (x2) { e.target.disabled = false; ctx.toast(x2.message, 'error'); } }); return undefined;
  }
  const b = ctx.sheet('Connect YouTube', `<div class="tu-g"><p>You sign in at Google, and the channels you follow on YouTube come in here. The Lair can only look at your YouTube account. It cannot change or post anything, and never sees your password.</p><p class="tu-small">Google may say it has not checked this app, because The Lair is private. Press Advanced, then continue.</p><div class="sheet-group"><a class="sheet-btn tu-wait-a" target="_blank" rel="noopener">Getting it ready…</a></div></div>`); const a = b.querySelector('a');
  try { a.href = (await ctx.post('/api/tube/connect', {})).url; a.textContent = 'Continue at Google'; a.classList.remove('tu-wait-a'); } catch (e) { a.textContent = e.message; return undefined; }
  let going = false; a.addEventListener('click', () => { if (going) return; going = true; a.textContent = 'Waiting for Google…'; let k = 0; const look = setInterval(async () => { if (++k > 200 || !a.isConnected) return clearInterval(look); if (document.hidden) return undefined; try { const r = await ctx.api('/api/tube'); if (!r.google.on || !a.isConnected) return undefined; clearInterval(look); ctx.closeSheet(); ch = ''; ctx.toast(`${r.google.n} channels from your YouTube account are here.`, 'success'); load(); } catch { /* once more in a moment */ } return undefined; }, 2500); });
  return undefined;
}
// once, by the owner: the two lines Google gives for an app of one's own
async function setup() {
  const b = ctx.sheet('Set up Google sign-in', '<div class="tu-g"><p class="empty ld-late">Loading…</p></div>'); let s; try { s = await ctx.api('/api/tube/google'); } catch (e) { b.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  b.innerHTML = `<form class="tu-g"><p>Done once, for everybody. Google gives two lines for The Lair; paste them here.</p><ol><li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud</a> and make a project called The Lair.</li><li>Switch on <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a>.</li><li>In <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noopener">Google Auth Platform</a>, press Get started and choose External. Then under Audience, press Publish app.</li><li>Under <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">Clients</a>, create one of the kind Web application, with this as its redirect address: <code>${esc(s.back)}</code></li></ol><label>Client ID<input name="id" autocomplete="off" spellcheck="false" required></label><label>Client secret<input name="secret" type="password" autocomplete="off" required></label><button class="tu-go" type="submit">Save</button></form>`;
  b.querySelector('form').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; const go = f.querySelector('[type=submit]'); go.disabled = true; try { await ctx.post('/api/tube/google', { id: f.elements.id.value, secret: f.elements.secret.value }); if (d) d.google.can = true; ctx.toast('Set up. Everybody can connect now.', 'success'); google(); } catch (x2) { go.disabled = false; ctx.toast(x2.message, 'error'); } });
}

// ---------- the start ----------
export const find = () => finder();
export function leave() { clearTimeout(timer); shut(); document.body.classList.remove('tu-on'); ctx?.room(null); }
export function render(el, c) {
  ctx = c;
  if (root !== el) {
    root = el; root.addEventListener('error', (e) => { if (e.target?.tagName === 'IMG') e.target.remove(); }, true);
    root.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s); let b;
      if ((b = t('[data-v]'))) return pick(b); if (t('[data-watch]')) return watch(d.items.find((v) => v.id === on)); if (t('[data-down]')) return ctx.grab(`https://www.youtube.com/watch?v=${on}`);
      if ((b = t('[data-ch]'))) { ch = ch === b.dataset.ch ? '' : b.dataset.ch; x = 0; on = ''; ctx.haptic?.('select'); for (const o of root.querySelectorAll('[data-ch]')) o.setAttribute('aria-pressed', String(o.dataset.ch === ch)); if (!ch && all) { d = all; paint(); return load(true); } const has = all?.items.filter((v) => v.ch === ch) || []; if (has.length) { d = { ...all, items: has, more: false }; paint(); } return load(!!has.length); }
      if (t('[data-add]')) return finder(); if (t('[data-google]')) return google(); if (t('[data-again]')) { err = ''; d = null; paint(); return load(); } return undefined;
    });
    root.addEventListener('keydown', (e) => { const b = e.target.closest?.('.tu-strip .tu-v'); const to = b && { ArrowRight: b.nextElementSibling, ArrowLeft: b.previousElementSibling }[e.key]; if (to) { e.preventDefault(); to.focus({ preventScroll: true }); pick(to); } });
  }
  paint(); if (!d || Date.now() - at > 60_000) load(!!d);
}
