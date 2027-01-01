// TV mode for Videos (13 Dec 2026): the same films and shows, laid out for a TV or a laptop on HDMI.
// Big pictures in rows, driven with the arrow keys or a remote (Enter opens, Escape or Backspace goes back), the mouse
// works too. A show opens its episodes; when one ends the next starts by itself. Where the owner stopped is the same note the
// Videos page keeps, so Continue watching agrees everywhere. Loaded by lair.js the first time TV mode is opened.
// Nothing here moves by itself and there is no blur: a TV's browser is slow.
let D; let root = null; let screen = 'home'; let show = ''; let playing = null; let saveTimer = null; let hideTimer = null; let subUrls = [];
let back = []; // where Escape goes

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const left = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`; };

export function open(deps) {
  D = deps;
  if (root) return;
  root = el('<div class="tv" role="dialog" aria-label="TV mode"><div class="tv-top"><b class="tv-brand">Videos</b><span class="tv-hint">Arrows to move · Enter to play · Esc to go back</span><span class="tv-clock"></span><button class="tv-x" aria-label="Leave TV mode">Leave</button></div><div class="tv-body"></div><div class="tv-stage" hidden><video class="tv-video" controls preload="metadata"></video><div class="tv-now"></div></div></div>');
  document.body.appendChild(root); document.body.classList.add('tv-on');
  root.querySelector('.tv-x').addEventListener('click', close);
  root.addEventListener('click', onClick);
  root.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true); // no picture: the plain tile
  document.addEventListener('keydown', onKey, true);
  const v = root.querySelector('.tv-video');
  D.carryOn(v, { live: () => playing, lost: () => D.showToast('Lost your PC for a moment. The video carries on by itself.'), failed: (gone) => D.showToast(gone ? 'Your PC did not come back. Press Play to try again.' : 'This video could not play here.', 'error') });
  v.addEventListener('loadedmetadata', () => { const t = Number(v.dataset.resume); if (t > 0 && t < v.duration - 30) v.currentTime = t; });
  v.addEventListener('ended', onEnded);
  v.addEventListener('pause', keep);
  root.requestFullscreen?.().catch(() => {});
  tick(); home();
}
export function close() {
  if (!root) return;
  stop();
  document.removeEventListener('keydown', onKey, true);
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  clearTimeout(hideTimer);
  root.remove(); root = null; document.body.classList.remove('tv-on');
  D.onClose?.();
}
function tick() {
  if (!root) return;
  root.querySelector('.tv-clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
  hideTimer = setTimeout(tick, 30000);
}

// ---------- the rows ----------
function card(v, progress = true) {
  const p = progress ? D.positions()[v.path] : null; const title = v.title || D.videoTitle(v.name);
  const pic = D.wideOf(v);
  return `<button class="tv-card" data-path="${D.esc(v.path)}"><span class="tv-art">${pic ? `<img src="${D.esc(pic)}" alt="" loading="lazy" decoding="async">` : ''}${p && p.d ? `<span class="tv-prog"><i style="width:${Math.min(100, (p.t / p.d) * 100).toFixed(1)}%"></i></span>` : ''}</span><span class="tv-title">${D.esc(title)}</span><span class="tv-meta">${D.esc(p ? left(p.d - p.t) : D.fmtBytes(v.size))}</span></button>`;
}
function showCard(name, eps) {
  const pic = D.wideOf(eps.find((v) => v.thumb));
  return `<button class="tv-card" data-show="${D.esc(name)}"><span class="tv-art">${pic ? `<img src="${D.esc(pic)}" alt="" loading="lazy" decoding="async">` : ''}<span class="tv-count">${eps.length}</span></span><span class="tv-title">${D.esc(name)}</span><span class="tv-meta">${eps.length} ${eps.length === 1 ? 'video' : 'videos'}</span></button>`;
}
const row = (title, cards) => (cards.length ? `<section class="tv-row"><h2>${D.esc(title)}</h2><div class="tv-track">${cards.join('')}</div></section>` : '');
function home(focusPath) {
  screen = 'home'; show = ''; back = [];
  const videos = D.videos() || []; const pos = D.positions();
  const going = videos.filter((v) => pos[v.path]).sort((a, b) => pos[b.path].at - pos[a.path].at).slice(0, 12);
  const newest = [...videos].sort((a, b) => (b.modified || 0) - (a.modified || 0));
  const shows = new Map();
  for (const v of videos) { const s = D.showOf(v); if (!s || s === D.LINKS) continue; if (!shows.has(s)) shows.set(s, D.episodes(s)); }
  const anime = (n) => D.isAnime(shows.get(n)[0]); const all = [...shows.keys()];
  const films = newest.filter((v) => !D.showOf(v) && !D.isAnime(v));
  const links = newest.filter((v) => D.showOf(v) === D.LINKS);
  const body = root.querySelector('.tv-body');
  body.innerHTML = videos.length ? row('Continue watching', going.map((v) => card(v))) + row('Shows', all.filter((n) => !anime(n)).map((n) => showCard(n, shows.get(n))))
    + row('Films', films.map((v) => card(v))) + row('Anime', [...all.filter(anime).map((n) => showCard(n, shows.get(n))), ...newest.filter((v) => !D.showOf(v) && D.isAnime(v)).map((v) => card(v))]) + row('Saveds', links.map((v) => card(v)))
    : '<p class="tv-empty">No videos to show. They live on your PC, so it has to be on.</p>';
  focus(focusPath);
}
function openShow(name, focusPath) {
  const eps = D.episodes(name); if (!eps.length) return home();
  screen = 'show'; show = name; back = [() => home()];
  root.querySelector('.tv-body').innerHTML = `<section class="tv-row tv-eps"><h2>${D.esc(name)}</h2><div class="tv-grid">${eps.map((v) => card(v)).join('')}</div></section>`;
  const pos = D.positions(); const last = eps.filter((v) => pos[v.path]).sort((a, b) => pos[b.path].at - pos[a.path].at)[0];
  focus(focusPath || last?.path);
}
function focus(path) {
  const cards = [...root.querySelectorAll('.tv-card')];
  const want = (path && cards.find((c) => c.dataset.path === path || c.dataset.show === path)) || cards[0];
  want?.focus({ preventScroll: true }); want?.scrollIntoView({ block: 'center', inline: 'center' });
}

// ---------- moving with the arrows ----------
function move(dx, dy) {
  const cur = document.activeElement?.classList?.contains('tv-card') ? document.activeElement : null;
  const cards = [...root.querySelectorAll('.tv-card')]; if (!cards.length) return;
  if (!cur) return focus();
  const a = cur.getBoundingClientRect(); const ax = a.left + a.width / 2; const ay = a.top + a.height / 2;
  let best = null; let score = Infinity;
  for (const c of cards) {
    if (c === cur) continue;
    const b = c.getBoundingClientRect(); const bx = b.left + b.width / 2; const by = b.top + b.height / 2;
    const ddx = bx - ax; const ddy = by - ay;
    if (dx && (Math.sign(ddx) !== dx || Math.abs(ddy) > a.height / 2)) continue; // sideways: the same line only
    if (dy && (Math.sign(ddy) !== dy || Math.abs(ddy) < a.height / 2)) continue; // up / down: another line
    const s = dx ? Math.abs(ddx) : Math.abs(ddy) * 4 + Math.abs(ddx);
    if (s < score) { score = s; best = c; }
  }
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }
}
function goBack() {
  if (playing) { const p = playing.path; stop(); return show ? openShow(show, p) : home(p); }
  const b = back.pop(); if (b) b(); else close();
}
function onKey(e) {
  if (!root) return;
  const k = e.key; const v = root.querySelector('.tv-video');
  if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') { e.preventDefault(); e.stopPropagation(); return goBack(); }
  if (playing) {
    if (k === ' ' || k === 'Enter' || k === 'MediaPlayPause') { e.preventDefault(); e.stopPropagation(); v.paused ? v.play().catch(() => {}) : v.pause(); }
    else if (k === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); }
    else if (k === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); v.currentTime = Math.max(0, v.currentTime - 10); }
    return;
  }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (dir) { e.preventDefault(); e.stopPropagation(); move(dir[0], dir[1]); }
  else if (k !== 'Enter' && k !== ' ' && k !== 'Tab') e.stopPropagation(); // The Lair's own shortcuts stay quiet underneath
}
function onClick(e) {
  const c = e.target.closest('.tv-card'); if (!c) return;
  if (c.dataset.show) return openShow(c.dataset.show);
  const v = (D.videos() || []).find((x) => x.path === c.dataset.path); if (v) play(v);
}

// ---------- playing ----------
async function play(v) {
  const vid = root.querySelector('.tv-video');
  keep(); clearSubs();
  let src; try { src = await D.srcOf(v); } catch { src = null; }
  if (!src) return D.showToast(navigator.onLine === false ? 'No internet connection, so that video cannot play.' : 'That video needs your PC, and it is not answering.', 'error');
  playing = { path: v.path, title: v.title || D.videoTitle(v.name) };
  root.querySelector('.tv-stage').hidden = false; root.querySelector('.tv-body').hidden = true; root.querySelector('.tv-top').hidden = true;
  root.querySelector('.tv-now').textContent = playing.title;
  vid.dataset.resume = D.positions()[v.path]?.t || '';
  vid.src = src; vid.play().catch(() => {}); vid.focus();
  clearInterval(saveTimer); saveTimer = setInterval(keep, 10000);
  D.subsOf(v).then((list) => { // subtitle files beside the film, as the Videos page shows them
    if (!playing || playing.path !== v.path) return;
    list.forEach((s, i) => { const url = URL.createObjectURL(new Blob([s.vtt], { type: 'text/vtt' })); subUrls.push(url); const t = document.createElement('track'); t.kind = 'subtitles'; t.label = s.label; t.srclang = s.lang; t.src = url; if (i === 0 && D.subsOn()) t.default = true; vid.appendChild(t); });
  }).catch(() => {});
}
function keep() { const vid = root?.querySelector('.tv-video'); if (playing && vid?.duration) D.savePos(playing.path, vid.currentTime, vid.duration, playing.title); }
function clearSubs() { root?.querySelectorAll('.tv-video track').forEach((t) => t.remove()); subUrls.forEach((u) => URL.revokeObjectURL(u)); subUrls = []; }
function stop() {
  if (!root) return;
  const vid = root.querySelector('.tv-video');
  keep(); clearInterval(saveTimer); clearSubs();
  vid.pause(); if (vid.src.startsWith('blob:')) URL.revokeObjectURL(vid.src); vid.removeAttribute('src'); vid.load();
  playing = null;
  root.querySelector('.tv-stage').hidden = true; root.querySelector('.tv-body').hidden = false; root.querySelector('.tv-top').hidden = false;
}
function onEnded() {
  if (!playing) return;
  const done = playing.path; D.savePos(done, 0, 0);
  const v = (D.videos() || []).find((x) => x.path === done); const s = v && D.showOf(v);
  if (s && s !== D.LINKS) { const eps = D.episodes(s); const next = eps[eps.findIndex((x) => x.path === done) + 1]; if (next) return play(next); }
  goBack();
}
