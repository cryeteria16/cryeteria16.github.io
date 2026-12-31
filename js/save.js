// The Lair > Save a video / Get a song (28 Dec 2026, its own file; before that it sat in lair.js).
// One box. A link from any site is looked at by the PC first (lair-server grab.js, POST /api/grab/look): its picture, name,
// length and sizes come up on a card, where the name can be changed and a place chosen: Saveds, Films, or an episode of a
// show. Words are looked up on YouTube (/api/grab/find). Below: what is being saved, and what was saved lately, with Play.
// From Music (song: true): sound only. People the owner lets in see their own links and always save to Saveds.
//   init(deps)   open({ song?, link? })
let D = null; let esc; let icon; let $;
export function init(deps) {
  D = deps; ({ esc, icon, $ } = deps);
  if (!document.querySelector('link[data-save-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/save.css?v=1'; l.dataset.saveCss = '1'; document.head.append(l); }
}
const KINDS = [['mp4', 1080], ['mp4-720', 720], ['mp4-480', 480], ['mp3', 0], ['m4a', 0]];
const SOUND = (k) => k === 'mp3' || k === 'm4a';
const kindName = (k) => ({ mp4: '1080p', 'mp4-720': '720p', 'mp4-480': '480p', mp3: 'MP3', m4a: 'M4A' }[k] || '');
const isLinks = (t) => /(^|\s)(https?:\/\/|www\.)\S|(^|\s)[\w-]+(\.[\w-]+)+\/\S*/i.test(t);
const linksIn = (t) => [...new Set((/https?:\/\//i.test(t) ? t.match(/https?:\/\/[^\s<>"']+/gi) : t.split(/\s+/).filter((x) => isLinks(x)).map((x) => `https://${x}`)) || [])]; // the words an app shares round a link are left out
const clock = (s) => { const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const two = (n) => String(n).padStart(2, '0');
const watch = (id) => `https://www.youtube.com/watch?v=${id}`;
const get = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// ---------- the list on the PC: asked for every 2 s while the panel is open and something moves, every 15 s closed, never when nothing does ----------
let timer = 0; let isOpen = false; let song = false; let jobs = []; let pc = null; let paintHits = null;
const pics = new Map(); // link -> its picture, for the rows below
const sounds = new Set(); // taken out of a video already here: followed closely, also with the panel closed
const moving = (j) => j.status === 'queued' || j.status === 'running';
function schedule() { clearTimeout(timer); if (!jobs.some(moving) || document.visibilityState === 'hidden') return; timer = setTimeout(poll, isOpen || sounds.size ? 2000 : 15000); }
async function poll() {
  let d;
  try { d = await D.api('/api/grab'); } catch (e) { if (isOpen) paint(e.message); schedule(); return; }
  const was = new Map(jobs.map((j) => [j.id, j.status])); jobs = d.jobs || []; pc = d;
  const fresh = jobs.filter((j) => j.status === 'done' && was.has(j.id) && was.get(j.id) !== 'done');
  for (const j of jobs) if (sounds.has(j.id) && !moving(j)) { sounds.delete(j.id); if (j.status === 'error' && j.error !== 'Cancelled.') D.showToast(j.error, 'error'); }
  if (fresh.length) {
    D.showToast(fresh.length === 1 ? `Saved: ${plain(fresh[0])}` : `${fresh.length} saved`, 'success');
    if (fresh.some((j) => !j.sound)) D.loadVideos(); if (fresh.some((j) => j.sound)) D.reloadMusic();
  }
  if (isOpen) paint();
  schedule();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && jobs.some(moving)) poll(); });
const plain = (j) => String(j.name || j.want || j.title || '').replace(/\.(mp4|m4v|mov|webm|mkv|mp3|m4a|opus|ogg)$/i, '') || j.url.replace(/^https?:\/\/(www\.)?/, '');
const placeOf = (j) => { if (j.sound) return 'Music › From links'; const p = String(j.path || '').split('/'); return p[1] === 'Downloads' || !j.path ? 'Saveds' : p.length > 2 ? p[1] : 'Films'; };

function paint(err) {
  const box = $('grab-list'); if (!box) return;
  if (pc) {
    const note = $('grab-ready'); const needs = !pc.ready || !pc.ffmpeg; note.hidden = !needs;
    if (needs) note.innerHTML = !pc.ready ? '<strong>yt-dlp is not on your PC yet.</strong> On the PC, run <code>winget install yt-dlp.yt-dlp</code>, then try again.' : `${song ? '<strong>Keeping only the sound needs FFmpeg on your PC.</strong>' : 'FFmpeg is not on your PC, so most videos come in at up to 720p.'} On the PC, run <code>winget install Gyan.FFmpeg</code>.`;
    paintHits?.();
  }
  if (err && !jobs.length) { box.innerHTML = `<p class="pk-more soft">${esc(err)}</p>`; return; }
  const list = song ? jobs.filter((j) => j.sound || SOUND(j.as)) : jobs;
  const sets = new Map(); list.forEach((j) => { if (j.lid) sets.set(j.lid, [...(sets.get(j.lid) || []), j]); });
  const row = ({ key, url, name, line, state, pct, acts, sound }) => `<div class="sv-row ${state}" data-row="${esc(key)}">
      <span class="sv-pic">${pics.get(url) ? `<img src="${esc(pics.get(url))}" alt="">` : icon(sound ? 'music' : 'film')}</span>
      <span class="sv-t"><b>${esc(name)}</b><span class="soft">${esc(line)}</span>${pct == null ? '' : `<span class="sv-bar"><i style="width:${Math.max(2, pct)}%"></i></span>`}</span>
      <span class="sv-acts">${acts}</span></div>`;
  const x = (label, attr) => `<button type="button" class="sv-x" ${attr} aria-label="${label}" title="${label}">${icon('x')}</button>`;
  const setRow = (set) => {                                              // a playlist: one row, one bar for all of it
    const j = set[0]; const of = j.of || set.length; const ok = set.filter((i) => i.status === 'done').length; const bad = set.filter((i) => i.status === 'error').length; const now = set.find((i) => i.status === 'running'); const go = set.some(moving);
    return row({ key: j.lid, url: '', sound: SOUND(j.as), name: j.list || 'Playlist', state: go ? 'on' : ok ? 'done' : 'failed', pct: go ? (ok + bad + (now ? (now.pct || 0) / 100 : 0)) / of * 100 : null,
      line: `${ok} of ${of} saved${bad ? `, ${bad} could not be` : ''}${go && now ? ` · now: ${plain(now)}` : go ? '' : ` in ${SOUND(j.as) ? 'Music › From links' : 'Saveds'}`}`, acts: x(go ? 'Stop the rest' : 'Take off the list', `data-set="${esc(j.lid)}" data-moving="${go ? 1 : ''}"`) });
  };
  const one = (j) => {
    const by = j.by ? ` · by ${j.by}` : ''; const go = moving(j); const left = j.eta && !/unknown/i.test(j.eta) ? ` · ${j.eta} left` : '';
    const line = j.status === 'queued' ? 'Waiting its turn' : j.status === 'running' ? (j.all ? 'Looking at what is in it' : j.pct >= 100 ? 'Almost there, putting it together' : j.pct ? `${Math.round(j.pct)}%${j.size ? ` of ${j.size.replace(/([\d.]+)([KMG])iB/, (m, n, u) => `${Math.round(n * 10) / 10} ${u}B`)}` : ''}${left}` : 'Starting') : j.status === 'done' ? `In ${placeOf(j)} · ${D.ago(j.done || 0)}` : j.error || 'It could not be saved.';
    const acts = `${j.status === 'done' && !j.sound && j.path ? `<button type="button" class="sv-act" data-play="${esc(j.id)}">Play</button>` : ''}${j.status === 'error' && !j.all && j.error !== 'Cancelled.' ? `<button type="button" class="sv-act" data-again="${esc(j.id)}">Try again</button>` : ''}${x(go ? 'Stop' : 'Take off the list', `data-job="${esc(j.id)}"`)}`;
    return row({ key: j.id, url: j.url, sound: j.sound, name: j.all ? 'Reading the playlist…' : plain(j), line: line + by, state: go ? 'on' : j.status === 'done' ? 'done' : 'failed', pct: go ? j.pct || 0 : null, acts });
  };
  const seen = new Set();
  const html = list.map((j) => { if (!j.lid) return one(j); if (seen.has(j.lid)) return ''; seen.add(j.lid); return setRow(sets.get(j.lid)); }).join('');
  if (box.dataset.k !== html) { const at = box.contains(document.activeElement) ? document.activeElement.closest('[data-row]')?.dataset.row : ''; box.dataset.k = html; box.innerHTML = html || EMPTY(); box.classList.toggle('sv-idle', !html); if (at) box.querySelector(`[data-row="${CSS.escape(at)}"] button`)?.focus({ preventScroll: true }); }
  const h = $('gs-what'); if (h && !$('grab-list').hidden) h.hidden = !html;
}
const EMPTY = () => `<div class="sv-none"><b>${song ? 'Paste a link to a song, or search for it' : 'Copy a video’s link, then paste it here'}</b><p class="soft">${song ? 'YouTube, SoundCloud and most other sites work.' : 'YouTube, Dailymotion, Vimeo, Instagram, TikTok, Facebook, X and most other sites work. Copy-protected ones, such as Netflix, and private videos cannot be saved.'}</p></div>`;

// a video that is in The Lair already, also as a sound in Music: the PC takes it out of the file, nothing is fetched again
export async function sound(v) {
  try {
    const d = await D.postJSON('/api/grab/sound', { path: v.path });
    if (d.have) return D.showToast('Its sound is in Music already, under From links.');
    D.showToast('Taking out the sound. It comes into Music in a moment.');
    sounds.add(d.job.id); jobs = [d.job, ...jobs.filter((j) => j.id !== d.job.id)]; schedule();
  } catch (e) { D.showToast(e.offline ? 'Your PC needs to be on for this.' : e.message, 'error'); }
}

async function stop(id) {
  const j = jobs.find((x) => x.id === id);
  if (j?.status === 'running' && !(await D.showConfirm('Stop saving this?', 'What was fetched so far is thrown away.', 'Stop'))) return;
  try { await D.postJSON('/api/grab/cancel', { id }); await poll(); } catch (e) { D.showToast(e.message, 'error'); }
}

// ---------- the panel ----------
export function open(opts = {}) {
  song = !!opts.song; pc = null; const pcName = D.isPerson() ? 'The' : 'Your';
  const kindKey = song ? 'lair.grab.sound' : 'lair.grab.as'; const kinds = song ? ['mp3', 'm4a'] : KINDS.map((k) => k[0]);
  let kind = get(kindKey); if (!kinds.includes(kind)) kind = kinds[0];
  const body = D.openSheet(song ? 'Get a song' : 'Save a video', `<form class="gs-bar" id="grab-f" role="search">
      <button type="submit" class="gs-in" id="grab-find" aria-label="Look it up" title="Look it up">${icon('search')}</button>
      <input type="text" id="grab-url" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${song ? 'Link, song or artist' : 'Paste a link, or search'}" aria-label="${song ? 'A link to a song, or a song or artist to search for' : 'A link to a video from any site, or words to search YouTube'}">
      ${navigator.clipboard?.readText ? '<button type="button" class="gs-paste" id="grab-paste">Paste</button>' : ''}
      <button type="button" class="gs-in" id="grab-clear" aria-label="Clear" title="Clear" hidden>${icon('x')}</button>
    </form>
    <p class="soft clip-note grab-ready" id="grab-ready" hidden></p>
    <div class="sv-card" id="grab-card" aria-live="polite" hidden></div>
    <div class="gs-row"><span class="soft" id="gs-what" hidden>Lately</span></div>
    <div class="gs-hits" id="grab-hits" aria-live="polite" hidden></div>
    <div class="sv-list" id="grab-list"><p class="pk-more soft">Loading…</p></div>`);
  isOpen = true;
  const q = (s) => body.querySelector(s); const input = q('#grab-url'); const card = q('#grab-card'); const hits = q('#grab-hits'); const list = q('#grab-list');
  let turn = 0; let found = []; const mine = new Set(); let soon = 0; let now = ''; let L = null; // L: what the card shows
  D.onSheetClose(() => { isOpen = false; paintHits = null; turn++; clearTimeout(soon); schedule(); });
  poll();

  const tools = () => { q('#grab-clear').hidden = !input.value; const p = q('#grab-paste'); if (p) p.hidden = !!input.value; };
  const rest = () => { turn++; now = ''; L = null; found = []; paintHits = null; card.hidden = true; card.innerHTML = ''; hits.hidden = true; hits.innerHTML = ''; list.hidden = false; q('#gs-what').textContent = 'Lately'; delete list.dataset.k; paint(); };
  const reset = () => { input.value = ''; tools(); rest(); };

  // ----- a link: looked at, then a card -----
  const wait = () => { card.hidden = false; card.innerHTML = `<div class="sv-head gs-wait" aria-label="Looking at the link"><span class="gs-pic"></span><span class="gs-t"><i></i><i></i></span></div><p class="soft sv-say">Looking at the link…</p>`; };
  async function look(link) {
    if (link === now && L) return; rest(); now = link; const n = turn; wait();
    const slow = setTimeout(() => { if (n === turn && card.isConnected) { const s = card.querySelector('.sv-say'); if (s) s.textContent = 'Still looking. Some sites take up to a minute.'; } }, 9000);
    try {
      const d = await D.postJSON('/api/grab/look', { url: link }); if (n !== turn || !card.isConnected) return;
      if (d.pic) pics.set(link, d.pic); show({ ...d, links: [link] });
    } catch (e) {
      if (n !== turn || !card.isConnected) return;
      card.innerHTML = `<p class="sv-bad">${esc(e.offline ? `${pcName} PC is asleep right now, and it does the saving.` : e.message)}</p><div class="sv-go"><button type="button" class="btn" data-do="look">Try again</button></div>`;
    } finally { clearTimeout(slow); }
  }
  // the choices worth showing: two that would come out the same are one
  const choices = (d) => {
    const top = Math.max(0, ...(d.heights || [])); const out = []; const had = new Set();
    for (const [k, h] of KINDS) {
      if (!kinds.includes(k)) continue;
      if (SOUND(k)) { if (song || k === 'mp3') out.push({ k, name: song ? kindName(k) : 'Sound', size: d.sizes?.[k] || 0 }); continue; }
      const real = Math.max(0, ...(d.heights || []).filter((x) => x <= h)) || (top ? Math.min(...d.heights) : 0);
      if (had.has(real) && top) continue; had.add(real); out.push({ k, name: `${real || h}p`, size: d.sizes?.[k] || 0 });
    }
    return out;
  };
  function show(d) {
    const ch = choices(d); if (!ch.some((c) => c.k === kind)) { const w = KINDS.findIndex((k) => k[0] === kind); kind = (ch.filter((c) => !SOUND(c.k) && KINDS.findIndex((k) => k[0] === c.k) <= w).pop() || ch[0]).k; }
    const many = d.links.length > 1; const g = d.guess;
    L = { ...d, ch, many, all: !!d.list, place: g && d.places ? 'show' : 'here' };
    const bits = [d.site, d.by].filter(Boolean).join(' · ');
    const head = many ? `<div class="sv-say sv-count"><b>${d.links.length} links</b><span class="soft">Saved one after another, with the names the sites give them.</span></div>`
      : `<div class="sv-head"><span class="gs-pic">${d.pic ? `<img src="${esc(d.pic)}" alt="">` : icon(song ? 'music' : 'film')}${d.secs ? `<span class="gs-len">${clock(d.secs)}</span>` : ''}</span><span class="gs-t"><b>${esc(d.list ? d.list.title : d.title)}</b><span class="gs-by soft">${esc(d.list ? `${d.list.n}${d.list.more ? ' or more' : ''} ${song ? 'songs' : 'videos'} · ${d.site}` : bits)}</span></span></div>`;
    const seg = (name, items, on) => `<div class="sv-seg" role="radiogroup" aria-label="${name}">${items.map(([v, t, s]) => `<button type="button" role="radio" aria-checked="${v === on}" data-${name === 'Quality' ? 'kind' : 'place'}="${esc(v)}">${esc(t)}${s ? `<small>${esc(s)}</small>` : ''}</button>`).join('')}</div>`;
    card.innerHTML = `${head}${d.had ? `<p class="soft sv-say">You already saved this as “${esc(d.had.replace(/\.\w{2,4}$/, ''))}”.</p>` : ''}
      ${d.among ? `<label class="sv-line"><span>Save the whole playlist it is in</span><input type="checkbox" class="switch" id="sv-all"></label>` : ''}
      <div class="sv-f">${seg('Quality', ch.map((c) => [c.k, c.name, c.size && !d.list && !many ? D.fmtBytes(c.size) : '']), kind)}</div>
      ${!d.list && !many ? `<div class="sv-f" id="sv-where"${d.places && !song ? '' : ' hidden'}><span class="sv-l">Put it in</span>${seg('Where', [['here', 'Saveds'], ['film', 'Films'], ['show', 'A show']], L.place)}</div>
      <label class="sv-f" id="sv-named"><span class="sv-l">Name</span><input type="text" id="sv-name" autocomplete="off" maxlength="120" value="${esc(d.name || d.title)}"></label>
      <div class="sv-ep" id="sv-ep" hidden><label class="sv-f"><span class="sv-l">Show</span><input type="text" id="sv-show" autocomplete="off" maxlength="80" list="sv-shows" placeholder="Name of the show" value="${esc(g ? g.show : '')}"></label><datalist id="sv-shows">${(d.shows || []).map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
        <label class="sv-f sv-num"><span class="sv-l">Season</span><input type="text" inputmode="numeric" pattern="[0-9]*" id="sv-s" maxlength="2" autocomplete="off" value="${g ? g.s : 1}"></label><label class="sv-f sv-num"><span class="sv-l">Episode</span><input type="text" inputmode="numeric" pattern="[0-9]*" id="sv-e" maxlength="3" autocomplete="off" value="${g ? g.e : ''}"></label></div>` : ''}
      <div class="sv-go"><button type="button" class="btn btn-primary" id="grab-go" data-do="save"></button><span class="soft" id="sv-as"></span></div>`;
    card.hidden = false; tune();
  }
  // what fits the choices made: which fields show, what the button says, the name it will get
  function tune() {
    if (!L) return; const snd = SOUND(kind); const whole = L.all || !!q('#sv-all')?.checked; const solo = !whole && !L.many;
    card.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-checked', b.dataset.kind === kind)); card.querySelectorAll('[data-place]').forEach((b) => b.setAttribute('aria-checked', b.dataset.place === L.place));
    const ep = solo && !snd && L.places && L.place === 'show';
    if (q('#sv-where')) q('#sv-where').hidden = !(solo && !snd && L.places); if (q('#sv-named')) q('#sv-named').hidden = !solo || ep; if (q('#sv-ep')) q('#sv-ep').hidden = !ep;
    q('#grab-go').textContent = L.many ? `Save all ${L.links.length}` : whole ? (L.list ? `Save all ${L.list.n}` : 'Save the playlist') : snd ? 'Save to Music' : 'Save to Watchables';
    const s = q('#sv-show')?.value.trim(); const e = q('#sv-e')?.value.trim();
    q('#sv-as').textContent = whole ? 'Into a folder of its own' : ep && s && e ? `As ${s} S${two(q('#sv-s').value.trim() || 1)}E${two(e)}` : '';
  }
  async function save(btn) {
    if (!L || btn.disabled) return; const snd = SOUND(kind); const all = L.all || !!q('#sv-all')?.checked; const more = {};
    if (!all && !L.many) {
      if (L.places && !snd && L.place === 'show') {
        const s = q('#sv-show').value.trim(); const e = q('#sv-e').value.trim(); const no = !s ? '#sv-show' : !/^\d+$/.test(e) ? '#sv-e' : !/^\d+$/.test(q('#sv-s').value.trim()) ? '#sv-s' : '';
        if (no) { D.showToast(no === '#sv-show' ? 'Which show is it?' : no === '#sv-e' ? 'Which episode is it?' : 'Which season is it?'); q(no).focus(); return; }
        more.to = { show: s, s: Number(q('#sv-s').value), e: Number(e) };
      } else { const nm = q('#sv-name').value.trim(); if (!nm) { D.showToast('Give it a name.'); q('#sv-name').focus(); return; } if (!snd || nm !== L.name) more.name = nm; if (L.places && !snd && L.place === 'film') more.to = { film: true }; }
    }
    btn.disabled = true; const left = []; let ok = 0; let dup = 0; let why = '';
    for (const url of L.links) {
      try { const r = await D.postJSON('/api/grab', { url, as: kind, ...(all ? { all: true } : more) }); if (r.already) dup++; else ok++; } catch (e) { left.push(url); why = e.message; }
    }
    if (!card.isConnected) return;
    if (!ok && !dup) { btn.disabled = false; D.showToast(why, 'error'); return; }
    D.haptic?.(); reset(); input.blur();
    if (left.length) { input.value = left.join(' '); tools(); D.showToast(`${left.length} not taken: ${why}`, 'error'); }
    else D.showToast(dup && !ok ? 'That one is already being saved.' : all ? `${pcName} PC is reading the playlist, then saves every one.` : `${pcName} PC is saving ${ok > 1 ? 'them' : 'it'}. You can close this.`, 'success');
    await poll();
  }
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.kind) { kind = b.dataset.kind; put(kindKey, kind); tune(); }
    else if (b.dataset.place) { L.place = b.dataset.place; tune(); if (L.place === 'show' && !q('#sv-show').value) q('#sv-show').focus(); }
    else if (b.dataset.do === 'look') { const l = now; now = ''; look(l); }
    else if (b.dataset.do === 'save') save(b);
  });
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[type="text"]')) { e.preventDefault(); save(q('#grab-go')); }
    const at = e.target.closest?.('[role="radio"]'); const to = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (at && to) { const all = [...at.parentElement.children]; const n = all[(all.indexOf(at) + to + all.length) % all.length]; e.preventDefault(); n.focus(); n.click(); }
  });
  card.addEventListener('input', tune); card.addEventListener('change', tune);

  // ----- words: YouTube's results -----
  const hitState = (h) => {
    const j = jobs.find((x) => x.url === watch(h.id) && !x.all && (mine.has(x.id) || moving(x)));
    if (!j) return { j, s: '', t: '' };
    if (moving(j)) return { j, s: 'on', p: Math.round(j.pct || 0), t: j.status === 'queued' ? 'Waiting' : `Saving, ${Math.round(j.pct || 0)}%` };
    return j.status === 'done' ? { j, s: 'ok', t: `Saved in ${placeOf(j)}` } : { j, s: 'bad', t: j.error || 'It could not be saved.' };
  };
  const hitsPaint = () => {
    for (const r of hits.querySelectorAll('[data-hit]')) {
      const h = found.find((x) => x.id === r.dataset.hit); if (!h) continue;
      const { j, s, p, t } = hitState(h); const b = r.querySelector('.gs-get'); const busy = r.dataset.busy === '1' && !j;
      const key = busy ? 'busy' : `${s}|${p}|${t}`; if (r.dataset.k === key) continue; r.dataset.k = key;
      r.classList.toggle('bad', s === 'bad'); r.querySelector('.gs-by').textContent = busy ? 'One moment…' : t || h.by || '';
      b.className = `gs-get${busy || s === 'on' ? ' on' : ''}${s === 'ok' ? ' ok' : ''}`; b.style.setProperty('--p', `${p || 0}%`);
      b.disabled = busy || s === 'ok'; b.innerHTML = icon(s === 'on' ? 'x' : s === 'ok' ? 'check' : 'down');
      b.setAttribute('aria-label', `${s === 'on' ? 'Stop saving' : s === 'ok' ? 'Saved:' : 'Save'} ${h.title || 'this'}`); b.title = s === 'on' ? 'Stop' : s === 'ok' ? 'Saved' : 'Save';
    }
  };
  async function find(words) {
    rest(); const n = turn; list.hidden = true; hits.hidden = false; const what = q('#gs-what'); what.hidden = false; what.textContent = 'Searching…';
    hits.innerHTML = '<div class="gs-hit gs-wait" aria-hidden="true"><span class="gs-pic"></span><span class="gs-t"><i></i><i></i></span></div>'.repeat(4);
    try {
      const d = await D.api(`/api/grab/find?q=${encodeURIComponent(words.slice(0, 100))}`); if (n !== turn || !hits.isConnected) return;
      found = (d.items || []).filter((h) => /^[\w-]{11}$/.test(String(h.id || ''))); what.textContent = 'From YouTube'; paintHits = hitsPaint;
      hits.innerHTML = found.length ? found.map((h) => `<div class="gs-hit" data-hit="${esc(h.id)}"><button type="button" class="sv-open" aria-label="Name, quality and place for ${esc(h.title || 'this')}"><span class="gs-pic"><img src="https://i.ytimg.com/vi/${esc(h.id)}/mqdefault.jpg" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">${h.secs ? `<span class="gs-len">${clock(Number(h.secs) || 0)}</span>` : ''}</span><span class="gs-t"><b>${esc(h.title || 'A video')}</b><span class="gs-by soft">${esc(h.by || '')}</span></span></button><button type="button" class="gs-get"></button></div>`).join('') : '<p class="soft gs-none">Nothing found for that.</p>';
      hitsPaint();
    } catch (e) { if (n === turn && hits.isConnected) { what.textContent = 'From YouTube'; hits.innerHTML = `<p class="soft gs-none">${esc(e.offline ? `${pcName} PC is asleep, so it cannot search.` : e.message)}</p>`; } }
  }
  hits.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-hit]'); const h = r && found.find((x) => x.id === r.dataset.hit); if (!h) return;
    if (e.target.closest('.sv-open')) { input.value = watch(h.id); tools(); look(input.value); body.scrollIntoView?.({ block: 'start' }); return; }
    const b = e.target.closest('.gs-get'); if (!b || b.disabled) return; const { j, s } = hitState(h);
    if (s === 'on') return stop(j.id);
    r.dataset.busy = '1'; hitsPaint(); pics.set(watch(h.id), `https://i.ytimg.com/vi/${h.id}/mqdefault.jpg`);
    try { const d = await D.postJSON('/api/grab', { url: watch(h.id), as: kind }); if (d.job?.id) { mine.add(d.job.id); if (!jobs.some((x) => x.id === d.job.id)) jobs = [d.job, ...jobs]; } await poll(); }
    catch (err) { D.showToast(err.message, 'error'); } finally { r.dataset.busy = ''; hitsPaint(); }
  });

  // ----- the box -----
  const act = () => { const t = input.value.trim(); clearTimeout(soon); if (!t) return input.focus(); if (!isLinks(t)) { input.blur(); return find(t); } const l = linksIn(t); if (l.length > 1) { rest(); show({ links: l, heights: [], sizes: {} }); } else if (l.length) look(l[0]); return undefined; };
  input.addEventListener('input', () => { tools(); clearTimeout(soon); if (!input.value.trim()) { if (now || L || !hits.hidden) rest(); return; } if (isLinks(input.value)) soon = setTimeout(act, 500); });
  input.addEventListener('paste', (e) => { const t = (e.clipboardData?.getData('text') || '').trim(); if (!isLinks(t)) return; e.preventDefault(); const l = linksIn(t); const had = linksIn(input.value); input.value = [...new Set([...(L?.many || had.length ? had : []), ...l])].join(' '); tools(); act(); });
  q('#grab-clear').addEventListener('click', () => { reset(); input.focus(); });
  q('#grab-paste')?.addEventListener('click', async () => {
    try { const t = (await navigator.clipboard.readText() || '').trim().replace(/\s+/g, ' '); if (!t) return D.showToast('Nothing was copied yet.'); input.value = isLinks(t) ? linksIn(t).join(' ') : t.slice(0, 200); tools(); act(); }
    catch { D.showToast('This browser did not allow it. Press and hold in the box, then Paste.'); input.focus(); }
  });
  q('#grab-f').addEventListener('submit', (e) => { e.preventDefault(); if (L && isLinks(input.value) && !card.hidden) return save(q('#grab-go')); act(); });

  // ----- the list -----
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) {
      if (b.dataset.moving && !(await D.showConfirm('Stop saving this playlist?', 'What is already saved stays. The rest is not fetched.', 'Stop'))) return;
      try { await D.postJSON('/api/grab/cancel', { lid: b.dataset.set }); await poll(); } catch (err) { D.showToast(err.message, 'error'); }
    } else if (b.dataset.job) stop(b.dataset.job);
    else if (b.dataset.again) { const j = jobs.find((x) => x.id === b.dataset.again); if (j?.from) D.postJSON('/api/grab/cancel', { id: j.id }).then(() => sound({ path: j.from })).then(poll).catch(() => {}); else if (j) { D.postJSON('/api/grab/cancel', { id: j.id }).then(poll).catch(() => {}); input.value = j.url; tools(); look(j.url); } }
    else if (b.dataset.play) { const j = jobs.find((x) => x.id === b.dataset.play); if (!j) return; b.disabled = true; const v = await D.findVideo(j.path); if (v) { D.closeSheet(); D.playVideo(v); } else { b.disabled = false; D.showToast('It is not there any more. It may have been moved or renamed.'); } }
  });
  if (opts.link) { input.value = opts.link; tools(); act(); }
  else if (matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => input.isConnected && input.focus(), 60);
}
