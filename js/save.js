// The Lair > Download (28 Dec 2026, its own file; before that it sat in lair.js).
// 2 Jan 2027: one Download for everything, from every page. What is found is shown with two buttons, Audibles and Watchables:
// one tap says where it goes and starts it. The likely one is filled (songish below); name, quality and place wait under one line.
// One box. A link from any site is looked at by the PC first (lair-server grab.js, POST /api/grab/look): its picture, name,
// length and sizes come up on a card, where the name can be changed and a place chosen: Stash, Films, or an episode of a
// show. Words are looked up on YouTube (/api/grab/find). Below: what is being saved, and what was saved lately, with Play.
// From Music (song: true): sound only. Everybody has a Stash of their own (2 Jan 2027, kept apart by the PC); only the owner files into Films and shows.
// Since 1 Jan 2027 the box stands on the Stash page itself (dock), so nobody has to look for a button; Get a song is still
// a sheet. Words are searched while they are typed, and a result's card is there at once: what the PC finds out about it
// (sizes, other qualities) is filled in when it comes.
//   init(deps)   open({ song?, link? })   dock(el) -> { show(on), use(link), focus() }
let D = null; let esc; let icon; let $;
export function init(deps) {
  D = deps; ({ esc, icon, $ } = deps);
  if (!document.querySelector('link[data-save-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/save.css?v=6'; l.dataset.saveCss = '1'; document.head.append(l); }
}
const KINDS = [['mp4', 1080], ['mp4-720', 720], ['mp4-480', 480]];
// does it look like a song? what the PC knows first (the site's own kind), then its name, who put it up and its length
export function songish(h) {
  if (h.artist && !h.guess && !(Number(h.secs) > 900)) return true; // an artist's own channel
  if (h.guess) return false; if (typeof h.music === 'boolean') return h.music; const s = Number(h.secs) || 0; if (/(^|\.)(soundcloud|bandcamp|audiomack|mixcloud|music\.youtube)\.com$/i.test(h.site || '')) return true; if (s > 900) return false;
  const t = ` ${h.title || ''} `; if (/trailer|teaser|episode|\bep\.? ?\d|full movie|gameplay|review|tutorial|reaction|interview|vlog|podcast|documentary|how to|behind the scenes|highlights/i.test(t)) return false;
  if (/vevo$| - topic$|\b(records?|music|t-series|saregama|coke studio)\b/i.test(h.by || '')) return true;
  return /official (music |lyric |hd |4k )*(video|audio)|\blyrics?\b|lyrical|\baudio\b|\bsong\b|\bremix\b|slowed|reverb|acoustic|\bcover\b|\bost\b|full album|\bft\.? |\bfeat\.? |\bprod\.? /i.test(t);
}
const SOUND = (k) => k === 'mp3' || k === 'm4a';
const isLinks = (t) => /(^|\s)(https?:\/\/|www\.)\S|(^|\s)[\w-]+(\.[\w-]+)+\/\S*/i.test(t);
const linksIn = (t) => [...new Set((/https?:\/\//i.test(t) ? t.match(/https?:\/\/[^\s<>"']+/gi) : t.split(/\s+/).filter((x) => isLinks(x)).map((x) => `https://${x}`)) || [])]; // the words an app shares round a link are left out
const clock = (s) => { const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const two = (n) => String(n).padStart(2, '0');
const watch = (id) => `https://www.youtube.com/watch?v=${id}`;
const isTube = (l) => /^https?:\/\/((www|m|music)\.)?(youtube\.com\/(watch\?|shorts\/|live\/)|youtu\.be\/)/i.test(l);
const still = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const still2 = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; // the larger one, for the wide page
const FILTERS = [['', 'All'], ['short', 'Under 4 min'], ['mid', '4 to 20 min'], ['long', 'Over 20 min'], ['top', 'Most watched']];
const get = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// ---------- the list on the PC: asked for every 2 s while the panel is open and something moves, every 15 s closed, never when nothing does ----------
let timer = 0; let jobs = []; let pc = null;
const panels = new Set(); // the boxes on screen: { root, song, inline, open, hits }
const isOpen = () => [...panels].some((p) => p.open);
const pics = new Map(); // link -> its picture, for the rows below
const sounds = new Set(); // taken out of a video already here: followed closely, also with the panel closed
const moving = (j) => j.status === 'queued' || j.status === 'running' || j.status === 'paused'; // paused on the Arriving page: still on its way
function schedule() { clearTimeout(timer); if (!jobs.some(moving) || document.visibilityState === 'hidden') return; timer = setTimeout(poll, isOpen() || sounds.size ? 2000 : 4000); }
async function poll() {
  let d;
  try { d = await D.api('/api/grab'); } catch (e) { paintAll(e.message); schedule(); return; }
  const was = new Map(jobs.map((j) => [j.id, j.status])); jobs = d.jobs || []; pc = d;
  const fresh = jobs.filter((j) => j.status === 'done' && was.has(j.id) && was.get(j.id) !== 'done');
  for (const j of jobs) if (sounds.has(j.id) && !moving(j)) { sounds.delete(j.id); if (j.status === 'error' && j.error !== 'Cancelled.') D.showToast(j.error, 'error'); }
  if (fresh.length) {
    D.showToast(fresh.length === 1 && fresh[0].note ? `${fresh[0].note}.` : fresh.length === 1 ? `Downloaded into ${fresh[0].sound ? 'Audibles' : 'Watchables'}: ${plain(fresh[0])}` : `${fresh.length} downloaded`, 'success');
    if (fresh.some((j) => !j.sound)) D.loadVideos(); if (fresh.some((j) => j.sound)) D.reloadMusic();
  }
  paintAll();
  schedule();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && jobs.some(moving)) poll(); });
const plain = (j) => String(j.name || j.want || j.title || '').replace(/\.(mp4|m4v|mov|webm|mkv|mp3|m4a|opus|ogg)$/i, '') || j.url.replace(/^https?:\/\/(www\.)?/, '');
const placeOf = (j) => { if (j.sound) return 'Audibles › From links'; const p = String(j.path || '').split('/'); return p[1] === 'Downloads' || !j.path ? 'Stash' : p.length > 2 ? p[1] : 'Films'; };

function paintAll(err) { document.body.classList.toggle('dl-going', jobs.some(moving)); for (const p of panels) if (p.open) paint(p, err); }
function paint(P, err) {
  const { root, song } = P; const $ = (id) => root.querySelector(`#${id}`);
  const box = $('grab-list'); if (!box) return;
  if (pc) {
    const note = $('grab-ready'); const needs = !pc.ready || !pc.ffmpeg; note.hidden = !needs;
    if (needs) note.innerHTML = !pc.ready ? '<strong>yt-dlp is not on your PC yet.</strong> On the PC, run <code>winget install yt-dlp.yt-dlp</code>, then try again.' : `<strong>FFmpeg is not on your PC.</strong> Audibles need it, and without it most videos come in at up to 720p. On the PC, run <code>winget install Gyan.FFmpeg</code>.`;
    P.hits?.();
  }
  if (err && !jobs.length) { box.innerHTML = `<p class="pk-more soft">${esc(err)}</p>`; return; }
  // on the Stash page only what is on its way, or went wrong: what is done stands on the page itself
  const going = new Set(jobs.filter((j) => j.lid && moving(j)).map((j) => j.lid));
  const list = P.inline ? jobs.filter((j) => moving(j) || (j.lid && going.has(j.lid)) || (j.status === 'error' && j.error !== 'Cancelled.')) : jobs;
  const sets = new Map(); list.forEach((j) => { if (j.lid) sets.set(j.lid, [...(sets.get(j.lid) || []), j]); });
  const row = ({ key, url, name, line, state, pct, acts, sound }) => `<div class="sv-row ${state}" data-row="${esc(key)}">
      <span class="sv-pic">${pics.get(url) ? `<img src="${esc(pics.get(url))}" alt="">` : icon(sound ? 'music' : 'film')}</span>
      <span class="sv-t"><b>${esc(name)}</b><span class="soft">${esc(line)}</span>${pct == null ? '' : `<span class="sv-bar"><i style="width:${Math.max(2, pct)}%"></i></span>`}</span>
      <span class="sv-acts">${acts}</span></div>`;
  const x = (label, attr) => `<button type="button" class="sv-x" ${attr} aria-label="${label}" title="${label}">${icon('x')}</button>`;
  const listBtn = (id) => (id ? `<button type="button" class="sv-act" data-plist="${esc(id)}">Open</button>` : '');
  const setRow = (set) => {                                              // a playlist: one row, one bar for all of it
    const j = set[0]; const of = j.left || j.of || set.length; const pl = (set.find((i) => i.plist) || {}).plist || ''; const ok = set.filter((i) => i.status === 'done').length; const bad = set.filter((i) => i.status === 'error').length; const now = set.find((i) => i.status === 'running'); const go = set.some(moving);
    return row({ key: j.lid, url: '', sound: SOUND(j.as), name: j.list || 'Playlist', state: go ? 'on' : ok ? 'done' : 'failed', pct: go ? (ok + bad + (now ? (now.pct || 0) / 100 : 0)) / of * 100 : null,
      line: `${ok} of ${of} saved${bad ? `, ${bad} could not be` : ''}${go && now ? ` · now: ${plain(now)}` : go ? '' : ` in ${pl ? 'Audibles, as a playlist' : SOUND(j.as) ? 'Audibles › From links' : 'Stash'}`}`, acts: listBtn(pl) + x(go ? 'Stop the rest' : 'Take off the list', `data-set="${esc(j.lid)}" data-moving="${go ? 1 : ''}"`) });
  };
  const one = (j) => {
    const by = j.by ? ` · by ${j.by}` : ''; const go = moving(j); const left = j.eta && !/unknown/i.test(j.eta) ? ` · ${j.eta} left` : '';
    const line = j.status === 'queued' ? 'Waiting its turn' : j.status === 'paused' ? `Paused${j.pct ? ` at ${Math.round(j.pct)}%` : ''}` : j.status === 'running' ? (j.all ? 'Looking at what is in it' : j.pct >= 100 ? 'Almost there, putting it together' : j.pct ? `${Math.round(j.pct)}%${j.size ? ` of ${j.size.replace(/([\d.]+)([KMG])iB/, (m, n, u) => `${Math.round(n * 10) / 10} ${u}B`)}` : ''}${left}` : 'Starting') : j.status === 'done' && j.note ? j.note : j.status === 'done' ? `In ${placeOf(j)} · ${D.ago(j.done || 0)}` : j.error || 'It could not be saved.';
    const acts = `${j.status === 'done' && !j.sound && j.path ? `<button type="button" class="sv-act" data-play="${esc(j.id)}">Play</button>` : ''}${j.status === 'done' && j.sound ? listBtn(j.plist) || '<button type="button" class="sv-act" data-songs>Open</button>' : ''}${j.status === 'error' && !j.all && j.error !== 'Cancelled.' ? `<button type="button" class="sv-act" data-again="${esc(j.id)}">Try again</button>` : ''}${x(go ? 'Stop' : 'Take off the list', `data-job="${esc(j.id)}"`)}`;
    return row({ key: j.id, url: j.url, sound: j.sound, name: j.all ? 'Reading the playlist…' : plain(j), line: line + by, state: go ? 'on' : j.status === 'done' ? 'done' : 'failed', pct: go ? j.pct || 0 : null, acts });
  };
  const seen = new Set();
  const html = list.map((j) => { if (!j.lid) return one(j); if (seen.has(j.lid)) return ''; seen.add(j.lid); return setRow(sets.get(j.lid)); }).join('');
  if (box.dataset.k !== html) { const at = box.contains(document.activeElement) ? document.activeElement.closest('[data-row]')?.dataset.row : ''; box.dataset.k = html; box.innerHTML = html || (P.inline ? '' : EMPTY()); box.classList.toggle('sv-idle', !html); if (at) box.querySelector(`[data-row="${CSS.escape(at)}"] button`)?.focus({ preventScroll: true }); }
  const h = $('gs-what'); if (h && !$('grab-list').hidden) h.hidden = !html || P.inline;
}
const EMPTY = () => '<div class="sv-none"><b>Songs and videos, from almost anywhere</b><p class="soft">Search by name, or paste a link from YouTube, SoundCloud, Instagram, TikTok, X and most other sites. Then say where it goes. Netflix and other copy-protected or private things cannot be downloaded.</p></div>';

// a video that is in The Lair already, also as a sound in Music: the PC takes it out of the file, nothing is fetched again
export async function sound(v) {
  try {
    const d = await D.postJSON('/api/grab/sound', { path: v.path });
    if (d.have) return D.showToast('Its sound is in Audibles already, under From links.');
    D.showToast('Taking out the sound. It comes into Audibles in a moment.');
    sounds.add(d.job.id); jobs = [d.job, ...jobs.filter((j) => j.id !== d.job.id)]; schedule();
  } catch (e) { D.showToast(e.offline ? 'Your PC needs to be on for this.' : e.message, 'error'); }
}

async function stop(id) {
  const j = jobs.find((x) => x.id === id);
  if (j?.status === 'running' && !(await D.showConfirm('Stop this download?', 'What was fetched so far is thrown away.', 'Stop'))) return;
  try { await D.postJSON('/api/grab/cancel', { id }); await poll(); } catch (e) { D.showToast(e.message, 'error'); }
}

// ---------- the panel ----------
export function open(opts = {}) {
  const song = !!opts.song;
  const body = D.openSheet('Download', FORM()); const win = body.closest('.sheet'); win?.classList.add('sv-wide'); win?.scrollTo?.(0, 0);
  const P = panel(body, { song }); P.open = true;
  D.onSheetClose(() => { P.end(); setTimeout(() => { if (!body.querySelector('#grab-f')) win?.classList.remove('sv-wide'); }, 320); panels.delete(P); schedule(); });
  if (opts.link) P.use(opts.link); else if (matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => P.focus(), 60);
}
// the box that stands on the Stash page. Shown and hidden by the page; what was typed or found stays meanwhile
export function dock(el) {
  el.innerHTML = FORM(true); const P = panel(el, { inline: true });
  return { show(on) { if (on === P.open) return; P.open = on; if (on) poll(); else { P.still(); schedule(); } }, use: P.use, focus: P.focus };
}

const FORM = (inline) => `<div class="sv-top"><form class="gs-bar" id="grab-f" role="search">
      <button type="submit" class="gs-in" id="grab-find" aria-label="Look it up" title="Look it up">${icon('search')}</button>
      <input type="text" id="grab-url" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search or paste a link" aria-label="A link to a song or video from any site, or words to search YouTube">
      ${navigator.clipboard?.readText ? '<button type="button" class="gs-paste" id="grab-paste">Paste</button>' : ''}
      <button type="button" class="gs-in" id="grab-clear" aria-label="Clear" title="Clear" hidden>${icon('x')}</button>
    </form>${inline ? '' : '<button type="button" class="sv-act sv-shut" id="grab-shut">Close</button>'}
    <div class="sv-words" id="grab-words" role="listbox" aria-label="Suggestions" hidden></div>
    <div class="sv-chips" id="grab-chips" role="radiogroup" aria-label="Which videos" hidden>${FILTERS.map(([k, n]) => `<button type="button" role="radio" data-f="${k}" aria-checked="${!k}">${n}</button>`).join('')}</div></div>
    <p class="soft clip-note grab-ready" id="grab-ready" hidden></p>
    <div class="sv-card" id="grab-card" aria-live="polite" hidden></div>
    <div class="gs-row"><span class="soft" id="gs-what" hidden>Lately</span></div>
    <div class="gs-hits" id="grab-hits" aria-live="polite" hidden></div>
    <div class="sv-list" id="grab-list">${inline ? '' : '<p class="pk-more soft ld-late">Loading…</p>'}</div>`;

function panel(body, { song = false, inline = false }) {
  const P = { root: body, song, inline, open: false, hits: null }; panels.add(P); pc = null; const pcName = D.isPerson() ? 'The' : 'Your';
  const kinds = KINDS.map((k) => k[0]); let kind = get('lair.grab.as'); if (!kinds.includes(kind)) kind = kinds[0]; // how sharp a video
  let snd = get('lair.grab.sound') === 'm4a' ? 'm4a' : 'mp3'; const likely = (h) => songish(h) || (song && !h.guess && !(Number(h.secs) > 900)); // opened from Audibles: a song unless it is clearly not
  const q = (s) => body.querySelector(s); const input = q('#grab-url'); const card = q('#grab-card'); const hits = q('#grab-hits'); const list = q('#grab-list');
  const words = q('#grab-words'); const chips = q('#grab-chips'); let page = 1; let goesOn = false; let f = ''; let getting = false; let eye = null; let ends = null;
  const roll = () => (inline ? document.scrollingElement : body.closest('.sheet')) || body; // what scrolls
  let turn = 0; let found = []; let back = null; // back: the results a card was opened from
  let asked = ''; const mine = new Set(); let soon = 0; let now = ''; let L = null; // L: what the card shows
  P.end = () => { P.open = false; P.hits = null; turn++; clearTimeout(soon); eye?.disconnect(); card.innerHTML = ''; };
  if (!inline) poll();
  const busy = () => { if (inline) D.onBusy(!card.hidden || !hits.hidden); }; // the page's own tiles step aside for a card or results
  // A still that does not come (the video site's picture server is down, or blocks it) is taken away and not asked for again:
  // a result keeps its name and length, a row or card gets the drawn icon it has without a picture.
  const noStill = (e) => {
    const im = e.target; if (im?.tagName !== 'IMG') return; const box = im.parentElement; const src = im.getAttribute('src');
    for (const [k, v] of pics) if (v === src) pics.delete(k);
    im.remove(); if (box?.matches('.sv-pic, .sv-head .gs-pic')) box.insertAdjacentHTML('afterbegin', icon('film'));
  };
  for (const el of [card, hits, list]) el?.addEventListener('error', noStill, true); // on the panel's own boxes: the sheet's body is shared by every sheet

  const tools = () => { q('#grab-clear').hidden = !input.value; const p = q('#grab-paste'); if (p) p.hidden = !!input.value; };
  const rest = () => { turn++; now = ''; L = null; found = []; asked = ''; back = null; P.hits = null; card.hidden = true; card.innerHTML = ''; hits.hidden = true; hits.innerHTML = ''; chips.hidden = true; eye?.disconnect(); list.hidden = false; q('#gs-what').textContent = 'Lately'; if (inline) q('#gs-what').hidden = true; delete list.dataset.k; paint(P); busy(); };
  const reset = () => { input.value = ''; tools(); rest(); };

  // ----- a link: looked at, then a card -----
  const wait = () => { hint(); card.hidden = false; busy(); card.innerHTML = `<div class="sv-head gs-wait" aria-label="Looking at the link"><span class="gs-pic"></span><span class="gs-t"><i></i><i></i></span></div><p class="soft sv-say">Looking at the link…</p>`; };
  // seed: what a search result says about it already. A YouTube link without one is named by the PC in a moment.
  async function look(link, seed = null, from = null) {
    if (link === now && L) return; rest(); now = link; back = from; const n = turn; const here = () => n === turn && card.isConnected;
    const early = (h) => { if (h && h.title && here() && !L) { if (h.id) pics.set(link, still(h.id)); show({ url: link, title: h.title, name: h.name || h.title, by: h.by || '', site: 'youtube.com', music: h.music, secs: Number(h.secs) || 0, pic: h.id ? still(h.id) : '', heights: [], sizes: {}, guess: h.guess || null, places: !D.isPerson(), shows: [], links: [link], early: true }); } };
    if (seed) { early(seed); view(seed.id); } else { wait(); if (isTube(link)) D.postJSON('/api/grab/look', { url: link, quick: true }).then(early, () => {}); }
    const slow = setTimeout(() => { if (here() && !L) { const s = card.querySelector('.sv-say'); if (s) s.textContent = 'Still looking. Some sites take up to a minute.'; } }, 9000);
    try {
      const d = await D.postJSON('/api/grab/look', { url: link }); if (!here()) return;
      if (d.pic) pics.set(link, d.pic); if (L?.early && !d.list) more(d); else show({ ...d, links: [link] });
    } catch (e) {
      if (!here()) return; L = null;
      card.innerHTML = `${backRow()}<p class="sv-bad">${esc(e.offline ? `${pcName} PC is asleep right now, and it does the saving.` : e.message)}</p><div class="sv-go"><button type="button" class="btn" data-do="look">Try again</button></div>`;
    } finally { clearTimeout(slow); }
  }
  const backRow = () => (back ? `<button type="button" class="sv-act sv-back" data-do="back">${icon('back')}Results</button>` : '');
  // the full answer, put into the card that is there already: nothing typed or chosen meanwhile is lost
  function more(d) {
    const was = L; const ch = choices(d); L = { ...was, ...d, links: was.links, ch, many: false, all: false, place: was.place, early: false };
    if (!ch.some((c) => c.k === kind)) kind = nearest(ch);
    const s = card.querySelector('[aria-label="Quality"]'); const held = s.contains(document.activeElement); s.outerHTML = quality(); if (held) card.querySelector('[aria-label="Quality"] [aria-checked="true"]')?.focus({ preventScroll: true });
    const nm = q('#sv-name'); if (nm && nm.value === was.name) nm.value = d.name || d.title;
    if (typeof d.music === 'boolean' && !card.contains(document.activeElement)) card.querySelector('.sv-two').outerHTML = twoWays();
    const pic = card.querySelector('.gs-pic'); if (d.secs && pic && !pic.querySelector('.gs-len')) pic.insertAdjacentHTML('beforeend', `<span class="gs-len">${clock(d.secs)}</span>`);
    const dl = q('#sv-shows'); if (dl) dl.innerHTML = showOptions(d);
    card.querySelector('.sv-two').insertAdjacentHTML('beforebegin', extras(d)); tune();
  }
  // the choices worth showing: two that would come out the same are one
  const choices = (d) => {
    const top = Math.max(0, ...(d.heights || [])); const out = []; const had = new Set();
    for (const [k, h] of KINDS) {
      if (!kinds.includes(k)) continue;
      const real = Math.max(0, ...(d.heights || []).filter((x) => x <= h)) || (top ? Math.min(...d.heights) : 0);
      if (had.has(real) && top) continue; had.add(real); out.push({ k, name: `${real || h}p`, size: d.sizes?.[k] || 0 });
    }
    return out;
  };
  const nearest = (ch) => { const w = KINDS.findIndex((k) => k[0] === kind); return (ch.filter((c) => KINDS.findIndex((k) => k[0] === c.k) <= w).pop() || ch[0]).k; };
  const seg = (name, items, on) => `<div class="sv-seg" role="radiogroup" aria-label="${name}">${items.map(([v, t, s]) => `<button type="button" role="radio" aria-checked="${v === on}" data-${name === 'Quality' ? 'kind' : 'place'}="${esc(v)}">${esc(t)}${s ? `<small>${esc(s)}</small>` : ''}</button>`).join('')}</div>`;
  const quality = () => seg('Quality', L.ch.map((c) => [c.k, c.name, c.size && !L.list && !L.many ? D.fmtBytes(c.size) : '']), kind);
  // the one question: where does it go
  const twoWays = () => { const a = likely(L); const one = (to, ic, name, sub) => `<button type="button" class="sv-to${(to === 'a') === a ? ' best' : ''}" data-do="save" data-to="${to}">${icon(ic)}<span><b>${name}</b><small>${esc(sub)}</small></span></button>`; const l = L.list || L.many; const sz = (k) => (L.sizes?.[k] && !l ? `, ${D.fmtBytes(L.sizes[k])}` : '');
    const A = one('a', 'music', 'Audibles', L.list && !D.isPerson() ? 'As a playlist' : `Sound${sz(snd)}`); const W = one('w', 'film', 'Watchables', `${L.ch.find((c) => c.k === kind)?.name || 'Video'}${sz(kind)}`); return `<div class="sv-two" role="group" aria-label="Where does it go?">${a ? A + W : W + A}</div>`; };
  const showOptions = (d) => (d.shows || []).map((s) => `<option value="${esc(s)}">`).join('');
  const extras = (d) => `${d.had ? `<p class="soft sv-say">You already have this, as “${esc(d.had.replace(/\.\w{2,4}$/, ''))}”.</p>` : ''}${d.among ? '<label class="sv-line"><span>The whole playlist it is in</span><input type="checkbox" class="switch" id="sv-all"></label>' : ''}`;
  function show(d) {
    const ch = choices(d); if (!ch.some((c) => c.k === kind)) kind = nearest(ch);
    const many = d.links.length > 1; const g = d.guess;
    L = { ...d, ch, many, all: !!d.list, place: g && d.places ? 'show' : 'here' };
    const bits = [d.site, d.by].filter(Boolean).join(' · ');
    const head = many ? `<div class="sv-say sv-count"><b>${d.links.length} links</b><span class="soft">One after another, with the names the sites give them.</span></div>`
      : `<div class="sv-head"><span class="gs-pic"${ytOf(d.url) && !d.list ? ` data-tube="${ytOf(d.url)}" role="button" tabindex="0" aria-label="Watch it here"` : ''}>${d.pic ? `<img src="${esc(d.pic)}" alt="">` : icon(likely(d) ? 'music' : 'film')}${d.secs ? `<span class="gs-len">${clock(d.secs)}</span>` : ''}</span><span class="gs-t"><b>${esc(d.list ? d.list.title : d.title)}</b><span class="gs-by soft">${esc(d.list ? `${d.list.n}${d.list.more ? ' or more' : ''} ${song ? 'songs' : 'items'} · ${d.site}` : bits)}</span></span></div>`;
    card.innerHTML = `${backRow()}${head}${extras(d)}<p class="sv-ask">Where does it go?</p>${twoWays()}<span class="soft" id="sv-as"></span>
      <details class="sv-more"><summary>Change the name, quality or place</summary>
      <div class="sv-f"><span class="sv-l">Video quality</span>${quality()}</div>
      ${!d.list && !many ? `<div class="sv-f" id="sv-where"${d.places ? '' : ' hidden'}><span class="sv-l">In Watchables it is</span>${seg('Where', [['here', 'In the Stash'], ['film', 'A film'], ['show', 'An episode']], L.place)}</div>
      <label class="sv-f" id="sv-named"><span class="sv-l">Name</span><input type="text" id="sv-name" autocomplete="off" maxlength="120" value="${esc(d.name || d.title)}"></label>
      <div class="sv-ep" id="sv-ep" hidden><label class="sv-f"><span class="sv-l">Show</span><input type="text" id="sv-show" autocomplete="off" maxlength="80" list="sv-shows" placeholder="Name of the show" value="${esc(g ? g.show : '')}"></label><datalist id="sv-shows">${showOptions(d)}</datalist>
        <label class="sv-f sv-num"><span class="sv-l">Season</span><input type="text" inputmode="numeric" pattern="[0-9]*" id="sv-s" maxlength="2" autocomplete="off" value="${g ? g.s : 1}"></label><label class="sv-f sv-num"><span class="sv-l">Episode</span><input type="text" inputmode="numeric" pattern="[0-9]*" id="sv-e" maxlength="3" autocomplete="off" value="${g ? g.e : ''}"></label></div>` : ''}
      </details>`;
    card.hidden = false; card.classList.remove('sv-watch'); busy(); tune();
  }
  // watched right here, before it is downloaded: YouTube's own player in the place of the picture
  const ytOf = (u) => (String(u || '').match(/(?:[?&]v=|youtu\.be\/|\/shorts\/)([\w-]{11})(?![\w-])/) || [])[1] || '';
  function view(id) {
    const p = card.querySelector('.sv-head .gs-pic'); if (!p || !/^[\w-]{11}$/.test(id || '')) return; D.hush?.();
    const fr = document.createElement('iframe'); fr.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; fr.allowFullscreen = true; fr.referrerPolicy = 'strict-origin-when-cross-origin'; fr.title = L?.title || 'Video';
    fr.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`; const box = document.createElement('div'); box.className = 'sv-tube'; box.append(fr); p.replaceWith(box); card.classList.add('sv-watch');
  }
  // the page was left: what was being watched stops, its picture is back
  P.still = () => { const b = card.querySelector('.sv-tube'); const id = ytOf(L?.url); if (!b) return; if (id) b.outerHTML = `<span class="gs-pic" data-tube="${id}" role="button" tabindex="0" aria-label="Watch it here"><img src="${still(id)}" alt=""></span>`; else b.remove(); card.classList.remove('sv-watch'); };
  // what fits the choices made: which fields show, what the button says, the name it will get
  function tune() {
    if (!L) return; const whole = L.all || !!q('#sv-all')?.checked; const solo = !whole && !L.many;
    card.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-checked', b.dataset.kind === kind)); card.querySelectorAll('[data-place]').forEach((b) => b.setAttribute('aria-checked', b.dataset.place === L.place));
    const ep = solo && L.places && L.place === 'show';
    if (q('#sv-where')) q('#sv-where').hidden = !(solo && L.places); if (q('#sv-named')) q('#sv-named').hidden = !solo; if (q('#sv-ep')) q('#sv-ep').hidden = !ep;
    const w = card.querySelector('[data-to="w"] small'); const c = L.ch.find((x) => x.k === kind); if (w) w.textContent = `${c?.name || 'Video'}${c?.size && solo && !L.list ? `, ${D.fmtBytes(c.size)}` : ''}`;
    const s = q('#sv-show')?.value.trim(); const e = q('#sv-e')?.value.trim();
    q('#sv-as').textContent = whole ? 'All of it, into a folder of its own' : ep && s && e ? `In Watchables as ${s} S${two(q('#sv-s').value.trim() || 1)}E${two(e)}` : '';
  }
  async function save(btn) {
    if (!L || btn.disabled) return; const aud = btn.dataset.to === 'a'; const all = L.all || !!q('#sv-all')?.checked; const more = {};
    if (!all && !L.many) {
      if (L.places && !aud && L.place === 'show') {
        const s = q('#sv-show').value.trim(); const e = q('#sv-e').value.trim(); const no = !s ? '#sv-show' : !/^\d+$/.test(e) ? '#sv-e' : !/^\d+$/.test(q('#sv-s').value.trim()) ? '#sv-s' : '';
        if (no) { card.querySelector('.sv-more').open = true; D.showToast(no === '#sv-show' ? 'Which show is it?' : no === '#sv-e' ? 'Which episode is it?' : 'Which season is it?'); q(no).focus(); return; }
        more.to = { show: s, s: Number(q('#sv-s').value), e: Number(e) };
      } else { const nm = q('#sv-name').value.trim(); if (!nm) { D.showToast('Give it a name.'); q('#sv-name').focus(); return; } if (!aud || nm !== L.name) more.name = nm; if (L.places && !aud && L.place === 'film') more.to = { film: true }; }
    }
    btn.disabled = true; const left = []; let ok = 0; let dup = 0; let why = '';
    for (const url of L.links) {
      try { const r = await D.postJSON('/api/grab', { url, as: aud ? snd : kind, ...(all ? { all: true } : more) }); if (r.job?.id) mine.add(r.job.id); if (r.already) dup++; else ok++; } catch (e) { left.push(url); why = e.message; }
    }
    if (!card.isConnected) return;
    if (!ok && !dup) { btn.disabled = false; D.showToast(why, 'error'); return; }
    D.haptic?.(); const k = back; if (k && !left.length) goBack(k); else reset(); input.blur();
    if (left.length) { input.value = left.join(' '); tools(); D.showToast(`${left.length} not taken: ${why}`, 'error'); }
    else D.showToast(dup && !ok ? 'That one is on its way already.' : `On its way to ${aud ? 'Audibles' : 'Watchables'}.`, 'success');
    await poll();
  }
  card.addEventListener('click', (e) => {
    const pv = e.target.closest('[data-tube]'); if (pv) return view(pv.dataset.tube);
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.kind) { kind = b.dataset.kind; put('lair.grab.as', kind); tune(); }
    else if (b.dataset.place) { L.place = b.dataset.place; tune(); if (L.place === 'show' && !q('#sv-show').value) q('#sv-show').focus(); }
    else if (b.dataset.do === 'look') { const l = now; now = ''; look(l, null, back); }
    else if (b.dataset.do === 'back') goBack(back);
    else if (b.dataset.do === 'save') save(b);
  });
  function goBack(k) { rest(); input.value = k.words; tools(); f = k.f; page = k.page; goesOn = k.goesOn; results(k.words, k.found); roll().scrollTop = k.y; }
  card.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.tube) { e.preventDefault(); return view(e.target.dataset.tube); }
    if (e.key === 'Enter' && e.target.matches('input[type="text"]')) { e.preventDefault(); save(card.querySelector('.sv-to.best')); }
    const at = e.target.closest?.('[role="radio"]'); const to = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (at && to) { const all = [...at.parentElement.children]; const n = all[(all.indexOf(at) + to + all.length) % all.length]; e.preventDefault(); n.focus(); n.click(); }
  });
  card.addEventListener('input', tune); card.addEventListener('change', tune);

  // ----- words: YouTube's results -----
  const hitState = (h) => {
    const j = jobs.find((x) => x.url === watch(h.id) && !x.all && (mine.has(x.id) || moving(x)));
    if (!j) { const v = !song && D.haveId(h.id); return v ? { v, s: 'have', t: 'In Watchables already' } : { j, s: '', t: '' }; }
    if (moving(j)) return { j, s: 'on', p: Math.round(j.pct || 0), t: j.status === 'queued' ? 'Waiting' : j.status === 'paused' ? 'Paused' : `${j.sound || SOUND(j.as) ? 'Audibles' : 'Watchables'}, ${Math.round(j.pct || 0)}%` };
    return j.status === 'done' ? { j, s: 'ok', t: `In ${placeOf(j)}` } : { j, s: 'bad', t: j.error || 'It could not be saved.' };
  };
  const hitsPaint = () => {
    const by = new Map(found.map((x) => [x.id, x]));
    for (const r of hits.querySelectorAll('[data-hit]')) {
      const h = by.get(r.dataset.hit); if (!h) continue;
      const { j, s, p, t } = hitState(h); const line = [h.by, h.seen, h.ago].filter(Boolean).join(' · '); const b = r.querySelector('.gs-get'); const busy = r.dataset.busy === '1' && !j;
      const key = busy ? 'busy' : `${s}|${p}|${t}`; if (r.dataset.k === key) continue; r.dataset.k = key;
      r.classList.toggle('bad', s === 'bad'); r.querySelector('.gs-by').textContent = busy ? 'One moment…' : t || line;
      b.className = `gs-get${busy || s === 'on' ? ' on' : ''}${s === 'ok' ? ' ok' : ''}`; b.style.setProperty('--p', `${p || 0}%`);
      b.disabled = busy || s === 'ok'; b.innerHTML = icon(s === 'on' ? 'x' : s === 'ok' ? 'check' : s === 'have' ? 'playf' : 'down');
      b.setAttribute('aria-label', `${s === 'on' ? 'Stop downloading' : s === 'ok' ? 'Downloaded:' : s === 'have' ? 'Play' : 'Download'} ${h.title || 'this'}`); b.title = s === 'on' ? 'Stop' : s === 'ok' ? 'Downloaded' : s === 'have' ? 'Play' : 'Download';
    }
  };
  // results already on screen stay while the next ones are looked up: no blinking while typing
  async function find(words) {
    hint();
    const again = found.length > 0 && !hits.hidden; if (!again) rest(); else { turn++; clearTimeout(soon); }
    asked = words; const n = turn; list.hidden = true; hits.hidden = false; busy(); const what = q('#gs-what'); what.hidden = false; what.textContent = 'Searching…';
    if (!again) hits.innerHTML = '<div class="gs-hit gs-wait" aria-hidden="true"><span class="gs-pic"></span><span class="gs-t"><i></i><i></i></span></div>'.repeat(8);
    try {
      const d = await D.api(`/api/grab/find?q=${encodeURIComponent(words.slice(0, 100))}${f ? `&f=${f}` : ''}`); if (n !== turn || !hits.isConnected) return;
      page = 1; goesOn = !!d.more; results(words, good(d.items)); roll().scrollTop = 0;
    } catch (e) { if (n === turn && hits.isConnected) { found = []; asked = ''; what.textContent = 'From YouTube'; hits.innerHTML = `<p class="soft gs-none">${esc(e.offline ? `${pcName} PC is asleep, so it cannot search.` : e.message)}</p>`; } }
  }
  const good = (l) => (l || []).filter((h) => /^[\w-]{11}$/.test(String(h.id || '')) && !h.live); // one that is live now cannot be saved yet
  const row = (h) => `<div class="gs-hit" data-hit="${esc(h.id)}"><button type="button" class="sv-open" aria-label="Watch ${esc(h.title || 'this')}"><span class="gs-pic"><img src="${still2(esc(h.id))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">${h.secs ? `<span class="gs-len">${clock(Number(h.secs) || 0)}</span>` : ''}</span><span class="gs-t"><b>${esc(h.title || 'A video')}</b><span class="gs-by soft">${esc(h.by || '')}</span></span></button><button type="button" class="gs-get"></button></div>`;
  // the next ones, asked for well before the end is reached; it goes on as far as YouTube does
  const sight = () => { eye?.disconnect(); if (!ends?.isConnected || !goesOn) return; eye = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) next(); }, { root: inline ? null : roll(), rootMargin: '0px 0px 1400px 0px' }); eye.observe(ends); };
  async function next() {
    if (getting || !goesOn || !asked || hits.hidden || !P.open) return; getting = true; const n = turn; eye?.disconnect(); ends.textContent = 'More…'; let ok = true;
    try {
      const d = await D.api(`/api/grab/find?q=${encodeURIComponent(asked.slice(0, 100))}&p=${page + 1}${f ? `&f=${f}` : ''}`); if (n !== turn) return;
      page++; goesOn = !!d.more; const had = new Set(found.map((x) => x.id)); const l = good(d.items).filter((h) => !had.has(h.id)); found = found.concat(l); ends.insertAdjacentHTML('beforebegin', l.map(row).join('')); hitsPaint();
    } catch (e) { ok = false; if (n === turn) { ends.innerHTML = `<button type="button" class="sv-act" data-next>${e.offline ? `${pcName} PC is asleep. ` : ''}Show more</button>`; } }
    finally { getting = false; if (n === turn) { if (ok) { ends.textContent = goesOn ? '' : 'That is everything YouTube found.'; sight(); } } else if (P.hits) sight(); }
  }
  function results(words, items) {
    asked = words; found = items; list.hidden = true; hits.hidden = false; busy(); const what = q('#gs-what'); what.hidden = false; what.textContent = 'From YouTube'; P.hits = hitsPaint; chips.hidden = false; for (const c of chips.children) c.setAttribute('aria-checked', String(c.dataset.f === f));
    hits.innerHTML = found.length ? found.map(row).join('') + '<p class="gs-end soft"></p>' : '<p class="soft gs-none">Nothing found for that.</p>'; ends = hits.querySelector('.gs-end'); sight();
    hitsPaint();
  }
  hits.addEventListener('click', async (e) => {
    if (e.target.closest('[data-next]')) return next();
    const r = e.target.closest('[data-hit]'); const h = r && found.find((x) => x.id === r.dataset.hit); if (!h) return;
    if (e.target.closest('.sv-open')) { const from = { words: asked, found, y: roll().scrollTop, page, goesOn, f }; input.value = watch(h.id); tools(); look(input.value, h, from); roll().scrollTop = 0; return; }
    const t = e.target.closest('[data-into]'); if (t) return into(r, h, t.dataset.into);
    const b = e.target.closest('.gs-get'); if (!b || b.disabled) return; const { j, s, v } = hitState(h);
    if (s === 'have') { if (!inline) D.closeSheet(); return D.playVideo(v); }
    if (s === 'on') return stop(j.id);
    const was = r.querySelector('.gs-ask'); hits.querySelectorAll('.gs-ask').forEach((x) => x.remove()); if (was) return;       // pressed again: the question goes
    const a = likely(h); const opt = (to, ic, name) => `<button type="button" class="${(to === 'a') === a ? 'best' : ''}" data-into="${to}">${icon(ic)}${name}</button>`; r.insertAdjacentHTML('beforeend', `<div class="gs-ask" role="group" aria-label="Where does it go?">${a ? opt('a', 'music', 'Audibles') + opt('w', 'film', 'Watchables') : opt('w', 'film', 'Watchables') + opt('a', 'music', 'Audibles')}</div>`); r.querySelector('.gs-ask .best').focus({ preventScroll: true }); r.querySelector('.gs-ask').scrollIntoView({ block: 'nearest' });
  });
  const into = async (r, h, to) => {
    r.querySelector('.gs-ask')?.remove(); D.haptic?.(); r.dataset.busy = '1'; hitsPaint(); pics.set(watch(h.id), still(h.id));
    try { const d = await D.postJSON('/api/grab', { url: watch(h.id), as: to === 'a' ? snd : kind }); if (d.job?.id) { mine.add(d.job.id); if (!jobs.some((x) => x.id === d.job.id)) jobs = [d.job, ...jobs]; } await poll(); }
    catch (err) { D.showToast(err.message, 'error'); } finally { r.dataset.busy = ''; hitsPaint(); }
  };

  // ----- the box -----
  // while typing: how the words usually go on, as on YouTube. Enter, the magnifier or a tap on one searches
  let typed = 0; let picked = -1; function hint(l) { typed++; picked = -1; words.hidden = !l?.length; words.innerHTML = (l || []).map((w) => `<button type="button" role="option" tabindex="-1">${icon('search')}<span>${esc(w)}</span></button>`).join(''); input.setAttribute('aria-expanded', String(!words.hidden)); }
  async function suggest(t) { const n = ++typed; let l = []; try { l = (await D.api(`/api/grab/words?q=${encodeURIComponent(t.slice(0, 80))}`)).words || []; } catch { /* then the results themselves */ } if (n !== typed || input.value.trim() !== t) return; if (l.length && document.activeElement === input) hint(l); else { f = ''; find(t); } }
  words.addEventListener('pointerdown', (e) => e.preventDefault()); // the box keeps the keyboard until one is picked
  words.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; input.value = b.textContent; tools(); act(); });
  input.addEventListener('keydown', (e) => {
    if (words.hidden) return; const l = [...words.children];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); picked = (picked + (e.key === 'ArrowDown' ? 1 : -1) + l.length + 1) % (l.length + 1); if (picked === l.length) picked = -1; l.forEach((x, i) => x.setAttribute('aria-selected', String(i === picked))); if (picked >= 0) { input.value = l[picked].textContent; tools(); } }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hint(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) hint(); }, 150));
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.dataset.f === f || !asked) return; f = b.dataset.f; for (const c of chips.children) c.setAttribute('aria-checked', String(c === b)); find(asked); });
  q('#grab-shut')?.addEventListener('click', () => D.closeSheet());
  const act = () => { const t = input.value.trim(); clearTimeout(soon); hint(); if (!t) return input.focus(); if (!isLinks(t)) { input.blur(); if (t === asked && found.length && !hits.hidden) return; f = ''; return find(t); } const l = linksIn(t); if (l.length > 1) { rest(); show({ links: l, heights: [], sizes: {} }); } else if (l.length) look(l[0]); return undefined; };
  input.addEventListener('input', () => { tools(); clearTimeout(soon); if (!input.value.trim()) { hint(); if (now || L || !hits.hidden) rest(); return; } if (isLinks(input.value)) soon = setTimeout(act, 500); else { const t = input.value.trim(); if (t.length > 1 && t !== asked) soon = setTimeout(() => { if (input.value.trim() === t) suggest(t); }, 140); else hint(); } });
  input.addEventListener('paste', (e) => { const t = (e.clipboardData?.getData('text') || '').trim(); if (!isLinks(t)) return; e.preventDefault(); const l = linksIn(t); const had = linksIn(input.value); input.value = [...new Set([...(L?.many || had.length ? had : []), ...l])].join(' '); tools(); act(); });
  q('#grab-clear').addEventListener('click', () => { reset(); input.focus(); });
  q('#grab-paste')?.addEventListener('click', async () => {
    try { const t = (await navigator.clipboard.readText() || '').trim().replace(/\s+/g, ' '); if (!t) return D.showToast('Nothing was copied yet.'); input.value = isLinks(t) ? linksIn(t).join(' ') : t.slice(0, 200); tools(); act(); }
    catch { D.showToast('This browser did not allow it. Press and hold in the box, then Paste.'); input.focus(); }
  });
  q('#grab-f').addEventListener('submit', (e) => { e.preventDefault(); if (L && isLinks(input.value) && !card.hidden) return save(card.querySelector('.sv-to.best')); act(); });

  // ----- the list -----
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) {
      if (b.dataset.moving && !(await D.showConfirm('Stop this playlist?', 'What is here already stays. The rest is not fetched.', 'Stop'))) return;
      try { await D.postJSON('/api/grab/cancel', { lid: b.dataset.set }); await poll(); } catch (err) { D.showToast(err.message, 'error'); }
    } else if (b.dataset.job) stop(b.dataset.job);
    else if (b.dataset.again) { const j = jobs.find((x) => x.id === b.dataset.again); if (j?.from) D.postJSON('/api/grab/cancel', { id: j.id }).then(() => sound({ path: j.from })).then(poll).catch(() => {}); else if (j) { D.postJSON('/api/grab/cancel', { id: j.id }).then(poll).catch(() => {}); input.value = j.url; tools(); look(j.url); } }
    else if (b.dataset.plist) { D.closeSheet(); D.openSongs(b.dataset.plist); }
    else if ('songs' in b.dataset) { D.closeSheet(); D.openSongs(); }
    else if (b.dataset.play) { const j = jobs.find((x) => x.id === b.dataset.play); if (!j) return; b.disabled = true; const v = await D.findVideo(j.path); if (v) { if (!inline) D.closeSheet(); D.playVideo(v); } else { b.disabled = false; D.showToast('It is not there any more. It may have been moved or renamed.'); } }
  });
  P.use = (link) => { input.value = link; tools(); act(); };
  P.focus = () => { if (input.isConnected) input.focus({ preventScroll: true }); };
  return P;
}
