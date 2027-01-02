// looks.js: how Horizon's pages in The Lair are laid out (31 Dec 2026), with css/looks.css. Classic never runs any of it.
// Every page gets one line at the top: its name, its sections beside the name, a magnifier, and ••• with everything else.
// The buttons themselves are the page's own, only moved, so each does what it always did.
//   Watchables  the big picture says one line; what is on the go stands right under it
//   Gallery     the newest month opens with one of its photographs; whole photographs in rows, never cut
//   Vault       the last files used as pictures, and folders that show what is in them
import * as HF from './home-free.js?v=9'; // the owner's Home, where everything can be moved
import * as RM from './rooms.js?v=9'; // the glass rooms: the menu, the picture behind a page
export { RM };
const R = document.documentElement;
export const on = R.hasAttribute('data-glass') && R.hasAttribute('data-velvet');
const $ = (id) => document.getElementById(id);
const ic = (n) => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
let D = {};
export const init = (deps) => { D = deps; RM.init(deps); HF.init(deps); };

// ---------- the line at the top ----------
let openPanel = null;
const shut = () => { if (!openPanel) return; const p = openPanel; openPanel = null; p.hidden = true; p._b.setAttribute('aria-expanded', 'false'); };
const small = matchMedia('(max-width: 759.98px)');
function top(view, { seg = null, find = null, search = null, away = [], rows = null, ready = null } = {}) {
  const sec = $(view); const h = sec.querySelector('.page-head'); const acts = h.querySelector('.head-actions');
  sec.classList.add('lk'); h.classList.add('lk-head');
  if (find || search) {
    const b = make(`<button class="round lk-find" aria-label="Search" title="Search">${ic('search')}</button>`); acts.prepend(b);
    if (find) {
      acts.before(find); find.classList.add('lk-field'); const box = find.querySelector('input');
      const set = (o) => { h.classList.toggle('lk-finding', o); };
      b.addEventListener('click', () => { const o = !h.classList.contains('lk-finding'); if (o) ready?.(); set(o); if (o) box.focus(); else if (box.value) { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); } });
      box.addEventListener('focus', () => set(true));
      box.addEventListener('blur', () => setTimeout(() => { if (!box.value && document.activeElement !== box) set(false); }, 180));
    } else b.addEventListener('click', search);
  }
  const b = make(`<button class="round lk-more" aria-label="More" title="More" aria-expanded="false">${ic('more')}</button>`);
  const p = make('<div class="lk-panel" hidden><div class="lk-dyn"></div></div>'); p._b = b;
  acts.append(b, p); away.filter(Boolean).forEach((n) => p.append(n));
  if (seg) { // the sections: beside the name; on a phone in the ••• list, with the open one named at the top when it is not the first
    seg.classList.add('lk-seg'); acts.before(seg);
    const now = make('<button type="button" class="lk-now" hidden></button>'); h.querySelector('.page-title-wrap').append(now); now.addEventListener('click', () => b.click());
    const say = () => { const a = seg.querySelector('.active, .on'); const t = a && a !== seg.firstElementChild && !seg.hidden ? a.textContent.replace(/(\D)\d+$/, '$1').trim() : ''; if (now.textContent !== t) now.textContent = t; now.hidden = !t; };
    new MutationObserver(say).observe(seg, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] }); say();
  }
  b.addEventListener('click', () => {
    const was = openPanel === p; shut(); if (was) return;
    const dyn = p.querySelector('.lk-dyn'); dyn.replaceChildren(...(rows ? rows() : []).map((r) => { const x = make(`<button type="button" class="lk-row">${ic(r.icon)}<span></span></button>`); x.lastChild.textContent = r.label; x.addEventListener('click', r.run); return x; }));
    openPanel = p; p.hidden = false; b.setAttribute('aria-expanded', 'true');
  });
  // a choice that stays on the page (a size, a kind) leaves it open; a button that goes somewhere closes it
  p.addEventListener('click', (e) => { if (e.target.closest('.lk-row, .round, .btn, .seg, .v-cats .pill-btn, #photos-jump, #photos-select')) setTimeout(shut, 0); });
  return h;
}
if (on) {
  document.addEventListener('pointerdown', (e) => { if (openPanel && !openPanel.contains(e.target) && !openPanel._b.contains(e.target)) shut(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openPanel) { e.stopPropagation(); const b = openPanel._b; shut(); b.focus(); } }, true);
  window.addEventListener('lair-view', shut);

  // ---- Watchables: Downloads, Explore and the like wait under ••• ----
  { const cats = $('videos-cats'); const acts = $('view-videos').querySelector('.head-actions');
    const LOOK = { mine: 'down', explore: 'globe', '?': 'star' };
    top('view-videos', { seg: cats, find: $('view-videos').querySelector('.wt-search'), away: [...acts.children],
      rows: () => [...cats.querySelectorAll('[data-cat]')].filter((b) => b.dataset.cat in LOOK && !b.classList.contains('on')).map((b) => ({ icon: LOOK[b.dataset.cat], label: b.textContent.replace(/(\D)(\d+)$/, '$1 · $2').trim(), run: () => b.click() })) }); }

  // ---- Gallery ----
  { const years = $('ph-years'); const sec = $('view-photos');
    const h = top('view-photos', { seg: $('photos-seg'), search: () => D.openSearch(), away: [$('photos-filters'), $('photos-jump'), $('photos-select'), $('photos-backup')] });
    const hero = make('<div class="lk-hero" id="lk-hero" hidden><button class="lk-hero-pic" aria-label="Open this photo"></button><div class="lk-hero-t"><h2></h2><p></p></div></div>');
    h.after(hero); hero.querySelector('.lk-hero-pic').addEventListener('click', () => { if (hero._it) D.openPhoto(hero._it); });
    // the years: down the side of the big photograph; on a phone in the ••• panel
    const put = () => { if (small.matches) sec.querySelector('.lk-panel').append(years); else hero.append(years); }; put(); small.addEventListener('change', put); }

  // ---- Music: Saved and Explore wait under •••, the magnifier goes to Songs ----
  { const seg = $('music-seg'); const MORE = { saved: 'phone', explore: 'globe' }; const sec = $('view-music');
    top('view-music', { seg, find: $('music-search-box'), away: [$('music-menu'), $('music-link'), $('music-add')], ready: () => { if (seg.hidden) $('music-back').click(); if (!seg.querySelector('[data-seg="songs"].active, [data-seg="saved"].active')) seg.querySelector('[data-seg="songs"]').click(); },
      rows: () => (seg.hidden ? [] : [...seg.querySelectorAll('[data-seg]')].filter((b) => b.dataset.seg in MORE && !b.classList.contains('active')).map((b) => ({ icon: MORE[b.dataset.seg], label: b.textContent.trim(), run: () => b.click() }))) });
    sec.classList.add('lk-music'); }

  // ---- Books: the one being read, every book, free ones ----
  { const sec = $('view-books'); const seg = make('<div class="segmented" id="books-seg"><button class="seg active" data-part="reading">Reading</button><button class="seg" data-part="all">All</button><button class="seg" data-part="free">Free books</button></div>'); sec.dataset.part = 'reading';
    const show = (p) => { sec.dataset.part = p; for (const b of seg.children) b.classList.toggle('active', b.dataset.part === p); window.scrollTo(0, 0); };
    seg.addEventListener('click', (e) => { const p = e.target.closest('[data-part]')?.dataset.part; if (!p) return; if (p !== 'free') return show(p); const f = $('books-head').querySelector('[data-find]') || $('books-note').querySelector('[data-find]'); if (f) f.click(); else D.toast('Your PC is asleep. Free books can be added when it is on.'); });
    top('view-books', { seg, search: () => D.openSearch(), away: [$('books-add')], rows: () => { const w = $('books-head').querySelector('[data-web]'); return w ? [{ icon: 'globe', label: 'Books on your website', run: () => w.click() }] : []; } }); }

  // ---- signing in: the names stay, the chosen one bright, one line under them ----
  $('signin-pass').placeholder = 'Password'; $('signin-user').placeholder = 'Name'; $('signin-btn').setAttribute('aria-label', 'Sign in'); $('btn-faceid').setAttribute('aria-label', 'Sign in with Face ID');

  // ---- Vault ----
  { const sec = $('view-vault'); const seg = make('<div class="segmented owner-only" id="vault-seg"><button class="seg active" data-v="">Files</button><button class="seg" data-v="links">Shared</button><button class="seg" data-v="bin">Deleted</button></div>');
    seg.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) D.vault(v); });
    top('view-vault', { seg, find: sec.querySelector('.search'), away: [sec.querySelector('.drive-tools .sort'), $('drive-view-toggle'), $('drive-select')], rows: () => [{ icon: 'image', label: 'Background picture', run: () => RM.chooser() }] });
    $('drive-drop-hint').before($('drive-usage')); // the space line stands at the end of the page
    const add = $('drive-add'); add.parentElement.insertBefore(add, add.parentElement.querySelector('.lk-more'));
    sec.querySelector('.page-head').after(make('<div class="lk-last" id="lk-last" aria-label="Used last" hidden></div>')); }
}

// ---------- Control room ----------
// Whether all is well, in words: [the big line, the small one, is something wrong]. s: { data, asleep, seen, look }, as told
// by js/control.js ('lair-ct'). Also for the Control room on one screen in both looks (js/console.js).
const zone = (ms, o) => new Date(ms).toLocaleString('en-GB', { ...o, timeZone: 'Asia/Dubai' });
export function ctWords(s, bytes, under = 'Under More, further down', again = 'Restart it with the button below') {
  if (s.asleep) return ['Your PC is asleep', s.seen ? `Last seen ${s.seen}` : 'Everything here comes back when it is on', false];
  const d = s.data; if (!d) return ['\u00a0', 'Asking your PC…', false];
  const l = []; // what is not as it should be, worst first
  if (d.tunnel.state !== 'Running') l.push(['The tunnel is down', again]);
  for (const x of d.heal?.now || []) if (x.id !== 'tunnel' || d.tunnel.state === 'Running') l.push([x.title, x.text]);
  if (d.gpu?.temp >= 85) l.push(['The PC is hot', `${Math.round(d.gpu.temp)} degrees`]);
  for (const k of d.disks) if (k.size && k.free / k.size < 0.1) l.push([`${k.name || k.id} is nearly full`, `${bytes(k.free)} left`]);
  if (d.shutdowns?.count && Date.now() - d.shutdowns.last < 2 * 864e5) l.push(['The PC went off by itself', zone(d.shutdowns.last, { weekday: 'long', hour: '2-digit', minute: '2-digit' })]);
  for (const n of s.look) if (n !== 'the tunnel') l.push([`${n} needs a look`, under]);
  if (l.length) return l.length === 1 ? [...l[0], true] : [`${l.length} things need a look`, l.map((x) => x[0]).join(' · '), true];
  const m = d.heal?.mended?.[0]; if (m && Date.now() - m.at < 864e5) return ['All is well', m.text, false]; // mended by itself in the last day
  const b = d.lastBackup?.at; const w = b ? day(b) : ''; const backed = !b ? '' : w === 'today' ? `Backed up at ${zone(b, { hour: '2-digit', minute: '2-digit' })}` : `Backed up ${w === 'yesterday' ? w : `on ${w}`}`;
  return ['All is well', [backed, d.gpu?.temp != null ? `${Math.round(d.gpu.temp)} degrees` : '', d.updatesWaiting ? 'Windows waits for a restart' : ''].filter(Boolean).join(' · '), false];
}

// In big words whether all is well, what is on the PC's screens right now, and the buttons used most. The numbers and the
// rest of the page stay under it.
if (on) {
  const sec = $('view-control'); const quick = sec.querySelector('.ct-quick'); quick.hidden = true; const scr = $('ct-scr');
  top('view-control', { away: [$('ct-refresh')], rows: () => [{ icon: 'pc', label: 'Remote PC', run: () => $('ct-remote').click() }, ...(sec.classList.contains('dk-on') && $('mon-sw') ? [{ icon: 'tv', label: $('mon-sw').textContent, run: () => $('mon-sw').click() }] : [])] });
  const btn = (id, icon, label, cls = '') => `<button type="button" class="${cls}" id="${id}"><i>${ic(icon)}</i><span>${label}</span></button>`;
  const face = make(`<div class="lk-ct"><h2 id="lk-say" aria-live="polite"></h2><p id="lk-sub"></p><div class="lk-scr" id="lk-scr" hidden></div><div class="lk-btns" id="lk-btns">${btn('lk-arr', 'down', 'Arriving')}${btn('lk-mon', 'tv', 'Monitors')}${btn('lk-pc', 'drive', 'Files', 'need-pc')}${btn('lk-phone', 'phone', 'Phone')}${btn('lk-again', 'repeat', 'Restart')}</div></div>`);
  sec.querySelector('.page-head').after(face); const go = (id, f) => $(id).addEventListener('click', f);
  go('lk-arr', () => D.openView('arriving')); go('lk-pc', () => D.openView('pc')); go('lk-phone', () => scr.click());
  go('lk-mon', () => $('ct-mon').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }));
  go('lk-again', () => D.menu('Restart', [{ label: 'The Lair · if music, videos or files stop answering', icon: 'repeat', run: () => $('ct-lair').click() }, { label: 'The tunnel · if it is slow or drops from outside', icon: 'globe', run: () => $('ct-tunnel').click() }], $('lk-again')));
  const same = () => { $('lk-phone').hidden = scr.hidden; $('lk-phone').classList.toggle('on', scr.getAttribute('aria-pressed') === 'true'); $('lk-mon').hidden = $('ct-mon').hidden; };
  const eye = new MutationObserver(same); for (const x of [scr, $('ct-mon')]) eye.observe(x, { attributes: true, attributeFilter: ['hidden', 'aria-pressed'] }); same();

  const S = { data: null, asleep: false, seen: '', look: [], mon: null, shots: null }; let timer = 0; let asking = false;
  function say() {
    const h = $('lk-say'); const p = $('lk-sub'); const [a, b, bad] = ctWords(S, D.fmtBytes);
    face.classList.toggle('off', S.asleep); face.classList.toggle('bad', bad); if (h.textContent !== a) h.textContent = a; if (p.textContent !== b) p.textContent = b;
  }
  function screens() {
    const box = $('lk-scr'); const s = S.shots; const ms = S.mon?.list || []; if (!s || S.asleep) { box.hidden = true; return; }
    const l = (s.list.length ? s.list : s.locked ? ms.map((m) => ({ ...m, w: 16, h: 9 })) : []).slice().sort((a, b) => a.left - b.left); box.hidden = !l.length; if (!l.length) return;
    while (box.children.length > l.length) box.lastChild.remove();
    while (box.children.length < l.length) { const b = make('<span class="lk-sc" role="img"><span class="lk-pic"><img alt=""><em></em></span><span class="lk-st"><b></b><small></small></span></span>'); box.append(b); }
    l.forEach((m, i) => {
      const el = box.children[i]; const of = ms.find((x) => x.id === m.id); const off = S.mon?.on === false || of?.on === false; const br = of?.bright ?? (l.length === 1 ? S.mon?.bright : null);
      const name = l.length === 2 && l[0].left !== l[1].left ? ['Left', 'Right'][i] : l.length === 1 ? 'Screen' : m.main ? 'Main' : `Screen ${i + 1}`;
      el.style.setProperty('--r', (m.w / m.h || 16 / 9).toFixed(3)); el.classList.toggle('dark', off || !m.pic); const im = el.querySelector('img'); if (m.pic && !off) im.src = `data:image/jpeg;base64,${m.pic}`; else im.removeAttribute('src');
      el.querySelector('em').textContent = off ? '' : s.locked ? 'Locked' : ''; el.querySelector('b').textContent = name; el.querySelector('small').textContent = off ? ' · off' : typeof br === 'number' ? ` · ${br}% bright` : ''; el.setAttribute('aria-label', `${name} screen${off ? ', off' : ''}`);
    });
  }
  // the pictures: again every 15 seconds (30 on a phone), only while this page is open and on screen. On one screen js/console.js shows them, on a phone js/deck.js
  async function look() {
    clearTimeout(timer); if (asking || D.view?.() !== 'control' || document.hidden || sec.matches('.cs-on, .dk-on')) return; asking = true; let next = small.matches ? 30_000 : 15_000;
    try { S.shots = await D.api('/api/monitor/shots'); screens(); } catch (e) { if (e.status === 404) next = 0; if (e.offline || e.status >= 500) { S.shots = null; screens(); } }
    asking = false; if (next && D.view() === 'control') timer = setTimeout(look, next);
  }
  window.addEventListener('lair-ct', (e) => { const x = e.detail; if (x.data) S.asleep = false; if (x.asleep) S.data = null; const { open, ...rest } = x; Object.assign(S, rest); say(); if (x.mon || x.asleep || x.data) screens(); if (open) setTimeout(look, 0); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(look, 200); });
}

// ---------- Gallery ----------
export const shapeOf = (it) => (it.r > 0 ? Math.min(3.2, Math.max(0.45, it.r)) : it.kind === 'video' ? 0.75 : 0.75);
export const rowPic = (it) => (it.thumb ? it.thumb.replace('size=thumb', 'size=row') : '');
let months = [];
export function setMonths(l) { months = l || []; }
// The picture at the top: a lying photograph of the newest month shown, a favourite before the others
export function photoTop(items, { show, kind }) {
  const hero = $('lk-hero'); const it0 = show && items.find((i) => i.taken); const sec = $('view-photos');
  sec.classList.toggle('lk-top', !!it0); hero.hidden = !it0; if (!it0) { hero._ym = ''; return; }
  const ym = it0.taken.slice(0, 7); const l = items.filter((i) => i.taken?.startsWith(ym) && i.kind === 'image' && i.preview && !/\.png$/i.test(i.path));
  const lying = l.filter((i) => i.r >= 1.2); const it = lying.find((i) => i.fav) || lying[0] || l.find((i) => i.fav) || l[0] || null;
  const d = new Date(`${ym}-15T00:00:00Z`); const name = d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
  hero.querySelector('h2').textContent = d.getUTCFullYear() === new Date().getFullYear() ? name : `${name} ${d.getUTCFullYear()}`;
  const m = months.find((x) => x.ym === ym); const say = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
  hero.querySelector('p').textContent = !m ? '' : kind ? say(m.n, kind === 'video' ? 'video' : kind === 'shot' ? 'screenshot' : 'photo') : m.v === undefined ? say(m.n, 'item') : [m.n - m.v ? say(m.n - m.v, 'photo') : '', m.v ? say(m.v, 'video') : ''].filter(Boolean).join(', ');
  const key = it ? it.path : ''; if (hero._ym === ym && hero._it?.path === key) { hero._it = it; return; }
  hero._ym = ym; hero._it = it; const box = hero.querySelector('.lk-hero-pic'); box.replaceChildren(); if (!it) return;
  if (it.c) box.style.backgroundImage = D.tint(it.c);
  const img = new Image(); img.alt = ''; img.decoding = 'async'; img.onload = () => img.classList.add('ld'); img.src = D.picUrl(it.preview); box.append(img);
}
// Small squares are enough while the rows are low; the whole pictures are asked for once they stand taller
export function sharper(grid, tall) {
  grid.dataset.tall = tall ? '1' : ''; if (!tall) return;
  for (const i of grid.querySelectorAll('img[data-row]')) { i.src = i.dataset.row; i.removeAttribute('data-row'); }
}

// ---------- Vault ----------
const DOC = /\.(pdf|docx|pptx|xlsx|odt|odp|ods|rtf|txt|md|csv|log)$/i;
export const pageOf = (it) => (it.type !== 'folder' && !it.thumb && it.url?.startsWith('/api/drive/file?') && DOC.test(it.name) ? it.url.replace('/api/drive/file?', '/api/drive/page?') : '');
const known = new Map(); // what is in the folders of one place: { at, folders }
export const peekLast = (path) => known.get(path)?.folders || D.lastGet?.(`p:${path}`) || null; // as last seen, from the device
export async function peeks(path) {
  const k = known.get(path); if (k && Date.now() - k.at < 60_000) return k.folders;
  const { folders } = await D.api(`/api/drive/peeks?path=${encodeURIComponent(path)}`); known.set(path, { at: Date.now(), folders }); D.lastSet?.(`p:${path}`, folders); if (known.size > 30) known.delete(known.keys().next().value); return folders;
}
export const forget = () => { known.clear(); };
export const folderPeek = (art) => `<span class="lk-pk">${art}</span>`;
function fill(el, f, word) {
  if (!f) return; const box = el.querySelector('.lk-pk'); const sub = el.querySelector('.item-meta, .dp-s');
  const key = (f.pics || []).map((u) => String(u).split('&')[0]).join('|'); // the links change every day, the pictures do not
  if (f.pics?.length && box._pk !== key) {
    box._pk = key; box.querySelectorAll('img').forEach((i) => i.remove()); box.classList.add('has'); const art = box.querySelector('.thumb'); if (art && !art.className.includes('fl-')) art.remove();
    for (const p of f.pics) { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.decoding = 'async'; i.onload = () => i.classList.add('ld'); i.onerror = () => { i.className = 'no'; box._pk = ''; }; i.src = D.picUrl(p); box.append(i); }
  }
  if (sub) sub.textContent = f.n ? `${f.n.toLocaleString()} ${word || 'file'}${f.n === 1 ? '' : 's'}` : 'Empty';
}
const WORD = { Photos: 'photo', Movies: 'file', Music: 'song' };
export async function look(path, list, places) { // the folders on the page show three things from inside them
  const all = [...list.querySelectorAll('.item.lk-f')]; const mine = [...list.querySelectorAll('.lk-place')];
  const put = (f, old) => all.forEach((el) => { const k = el._it.path.split('/').pop(); if (el.isConnected && (f[k] || !old)) fill(el, f[k] || { n: 0 }, path === 'Files' && el._it.name === 'Books' ? 'book' : ''); });
  const put2 = (f) => mine.forEach((el) => { if (el.isConnected && f[el.dataset.p]) fill(el, f[el.dataset.p], WORD[el.dataset.p]); });
  const was = all.length && peekLast(path); if (was) put(was, true); const was2 = mine.length && places && peekLast(''); if (was2) put2(was2);
  try { if (all.length) put(await peeks(path)); } catch { /* an older PC: plain folders */ }
  try { if (mine.length && places) put2(await peeks('')); } catch { /* the same */ }
}
export const place = (p, name, icon) => { const el = make(`<button type="button" class="lk-place" data-p=""><span class="lk-pk"><span class="thumb">${ic(icon)}</span></span><span class="item-text"><span class="item-name"></span><span class="dp-s"></span></span></button>`); el.dataset.p = p.path; el.querySelector('.item-name').textContent = name; el.querySelector('.dp-s').textContent = p.shared ? 'Shared with you' : p.used != null ? D.fmtBytes(p.used) : 'Look only'; return el; };

// The files used last: opened here on any of this person's visits, or new on the PC
export function used(item) { const l = (D.store.get('lair.vault.used') || []).filter((x) => x.p !== item.path); l.unshift({ p: item.path, at: Date.now() }); lastAt = 0; D.store.set('lair.vault.used', l.slice(0, 12)); }
const day = (ms) => { const at = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }); const n = Math.round((Date.parse(at(Date.now())) - Date.parse(at(ms))) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? new Date(ms).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Asia/Dubai' }) : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(n > 300 ? { year: 'numeric' } : {}), timeZone: 'Asia/Dubai' }); };
let lastAsk = 0; let lastShown = ''; let lastAt = 0;
export async function last(show) {
  if (!$('lk-last')) return; // Classic has no such row
  if (show && !$('lk-last').childElementCount) { const l = D.lastGet?.('used'); if (Array.isArray(l) && l.length) lastDraw($('lk-last'), l); } // as last seen, until the PC answers
  const box = $('lk-last'); if (!show) { box.hidden = true; return; } box.hidden = !box.childElementCount; if (Date.now() - lastAt < 20_000) return; lastAt = Date.now(); const me = ++lastAsk;
  try {
    const mine = D.store.get('lair.vault.used') || [];
    const [a, b] = await Promise.all([D.api('/api/drive/recent'), mine.length ? D.postJSON('/api/drive/items', { paths: mine.map((x) => x.p) }).catch(() => ({ items: [] })) : { items: [] }]);
    if (me !== lastAsk) return; const by = new Map();
    for (const i of a.items) by.set(i.path, { ...i, at: i.modified }); for (const i of b.items) if (i.type !== 'folder') by.set(i.path, { ...i, at: Math.max(i.modified || 0, mine.find((x) => x.p === i.path)?.at || 0) });
    const l = [...by.values()].filter((i) => i.thumb || pageOf(i)).sort((x, y) => y.at - x.at).slice(0, 4); D.lastSet?.('used', l); lastDraw(box, l);
    box.hidden = !l.length;
  } catch { lastAt = 0; if (me === lastAsk) box.hidden = !box.childElementCount; }
}
function lastDraw(box, l) {
    const key = l.map((i) => `${i.path}|${i.modified}|${day(i.at)}`).join('\n');
    if (key !== lastShown || !box.childElementCount || box.querySelector('.no')) { lastShown = key;
      box.replaceChildren(...l.map((i) => { const el = make('<button type="button" class="lk-l"><span class="lk-lp"></span><b></b><small></small></button>'); const doc = !i.thumb; el.classList.toggle('doc', doc); el.querySelector('b').textContent = i.name; el.querySelector('small').textContent = day(i.at); el.title = i.name;
        const im = new Image(); im.alt = ''; im.decoding = 'async'; im.onload = () => im.classList.add('ld'); im.onerror = () => { im.remove(); el.querySelector('.lk-lp').innerHTML = ic(doc ? 'doc' : 'image'); el.classList.add('no'); }; im.src = D.picUrl(doc ? pageOf(i) : i.thumb.replace('size=thumb', 'size=wide')); el.querySelector('.lk-lp').append(im);
        el.addEventListener('click', () => D.openItem(i)); el.addEventListener('contextmenu', (e) => { e.preventDefault(); D.showActions(i); }); return el; })); }
}
