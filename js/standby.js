// StandBy (16 Dec 2026, his ask, from a list of ideas): the phone or iPad on its charger becomes a bedside clock, like
// the iPhone's StandBy. Opened by tapping the big clock on Home, from Search ("StandBy"), or /lair#standby.
// Three pages, swiped sideways (or arrow keys): the clock with the weather and what's next, his photos one at a time
// with a small clock, and a big clock alone. Classic draws it as an early-2000s screensaver (the clock wanders over the
// black screen), Horizon as thin modern numerals. Light on battery: the clock changes once a minute, a photo changes
// once a minute with a fade, nothing else moves; the weather is looked at every 30 minutes. 22:00 to 06:00 it turns a
// dim red so it doesn't light the room. The screen is kept on (Wake Lock) while it shows.
let L = null;
let el = null;
let page = 'clock';
let tickTimer = 0; let uiTimer = 0; let lock = null; let wentFull = false;
let photos = null; let pi = 0; let front = 0; let slowAt = 0; let wxTries = 0;
const PAGES = ['clock', 'photos', 'big'];
const PAGE_KEY = 'lair.standby.page';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const classic = () => document.documentElement.dataset.look !== 'horizon';

export function open(deps) {
  L = deps;
  if (el) return;
  page = PAGES.includes(L.store.get(PAGE_KEY)) ? L.store.get(PAGE_KEY) : 'clock';
  el = document.createElement('div');
  el.className = 'sb';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'StandBy');
  el.innerHTML = `
    <section class="sb-pg sb-pg-clock" data-pg="clock"><div class="sb-drift">
      <div class="sb-main"><b class="sb-hm">--:--</b><span class="sb-bar" aria-hidden="true"></span><span class="sb-date"></span></div>
      <div class="sb-side"><div class="sb-wx"></div><div class="sb-next"></div></div>
    </div></section>
    <section class="sb-pg sb-pg-photos" data-pg="photos">
      <img class="sb-ph" alt=""><img class="sb-ph" alt="">
      <p class="sb-none" hidden>No photos to show yet.</p>
      <div class="sb-corner"><b class="sb-hm">--:--</b><span class="sb-date"></span></div>
    </section>
    <section class="sb-pg sb-pg-big" data-pg="big"><div class="sb-drift"><b class="sb-hm">--:--</b></div></section>
    <div class="sb-ui">
      <button type="button" class="sb-x" aria-label="Close StandBy"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <div class="sb-dots" role="tablist" aria-label="StandBy pages">${PAGES.map((p) => `<button type="button" role="tab" data-to="${p}" aria-label="${{ clock: 'Clock and weather', photos: 'Photos', big: 'Big clock' }[p]}"></button>`).join('')}</div>
      <p class="sb-hint">Swipe for photos and a big clock · tap to hide this</p>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('standby-on');
  bind();
  goTo(page, true);
  tick(); slow();
  showUi();
  keepAwake();
  if (document.fullscreenEnabled && !matchMedia('(display-mode: standalone)').matches && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => { wentFull = true; }).catch(() => {});
  }
}

export function close() {
  if (!el) return;
  clearTimeout(tickTimer); clearTimeout(uiTimer);
  lock?.release?.().catch(() => {}); lock = null;
  document.removeEventListener('visibilitychange', onVis);
  document.removeEventListener('keydown', onKey);
  document.removeEventListener('fullscreenchange', onFull);
  if (wentFull && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  wentFull = false;
  el.remove(); el = null;
  document.body.classList.remove('standby-on');
}

function bind() {
  let x0 = null; let y0 = 0;
  el.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; });
  el.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0; const dy = e.clientY - y0; x0 = null;
    if (e.target.closest('.sb-x, .sb-dots')) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { step(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { if (el.classList.contains('ui')) hideUi(); else showUi(); }
  });
  el.addEventListener('pointercancel', () => { x0 = null; });
  el.querySelector('.sb-x').addEventListener('click', close);
  el.querySelector('.sb-dots').addEventListener('click', (e) => { const b = e.target.closest('[data-to]'); if (b) { goTo(b.dataset.to); showUi(); } });
  el.querySelectorAll('.sb-ph').forEach((img) => img.addEventListener('error', () => { if (img.classList.contains('on')) nextPhoto(); }));
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('keydown', onKey);
  document.addEventListener('fullscreenchange', onFull);
}
function onKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); close(); }
  else if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else return;
  e.stopPropagation();
}
function onFull() { if (wentFull && !document.fullscreenElement) { wentFull = false; close(); } } // Esc left full screen: leave StandBy too
function onVis() {
  if (!el) return;
  if (document.visibilityState === 'visible') { tick(); keepAwake(); if (Date.now() - slowAt > 30 * 60e3) slow(); }
  else clearTimeout(tickTimer);
}
async function keepAwake() {
  if (!navigator.wakeLock || lock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
}
function showUi() { el.classList.add('ui'); clearTimeout(uiTimer); uiTimer = setTimeout(hideUi, 4000); }
function hideUi() { el?.classList.remove('ui'); clearTimeout(uiTimer); }

function shown() { return PAGES.filter((p) => p !== 'photos' || photos === null || photos.length); }
function step(dir) { const list = shown(); const i = list.indexOf(page); goTo(list[(i + dir + list.length) % list.length]); }
function goTo(p, first = false) {
  page = p; L.store.set(PAGE_KEY, p);
  el.dataset.page = p;
  el.querySelectorAll('.sb-pg').forEach((s) => s.classList.toggle('on', s.dataset.pg === p));
  el.querySelectorAll('.sb-dots [data-to]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.to === p)));
  if (p === 'photos') loadPhotos().then(() => { if (page === 'photos' && !el.querySelector('.sb-ph.on')) nextPhoto(); });
  if (!first) drift();
}

// ---- the clock: once a minute, on the minute ----
function tick() {
  clearTimeout(tickTimer);
  if (!el) return;
  const now = new Date();
  const hm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  el.querySelectorAll('.sb-hm').forEach((b) => { b.textContent = hm; });
  el.querySelectorAll('.sb-date').forEach((b) => { b.textContent = day; });
  const h = now.getHours();
  el.classList.toggle('night', h >= 22 || h < 6);
  drift();
  if (page === 'photos' && photos?.length > 1) nextPhoto();
  if (Date.now() - slowAt > 30 * 60e3) slow();
  tickTimer = setTimeout(tick, 60000 - (Date.now() % 60000) + 40);
}
// Nothing stays on the same pixels for long (OLED screens). Classic: the screensaver wanders anywhere on the screen.
function drift() {
  el.querySelectorAll('.sb-pg.on .sb-drift').forEach((d) => {
    if (classic()) {
      const free = { x: Math.max(0, el.clientWidth - d.offsetWidth - 32), y: Math.max(0, el.clientHeight - d.offsetHeight - 32) };
      d.style.transform = `translate(${Math.round(16 + Math.random() * free.x)}px, ${Math.round(16 + Math.random() * free.y)}px)`;
    } else d.style.transform = `translate(${Math.round(Math.random() * 20 - 10)}px, ${Math.round(Math.random() * 14 - 7)}px)`;
  });
}

// ---- weather and what's next: every 30 minutes ----
async function slow() {
  slowAt = Date.now();
  const wxBox = el?.querySelector('.sb-wx'); const nextBox = el?.querySelector('.sb-next');
  const w = L.widgets();
  if (!w && wxTries++ < 6) setTimeout(() => { if (el) slow(); }, 2500); // opened straight from a link: the weather part is still loading
  if (w?.weatherNow) {
    const wx = await w.weatherNow();
    if (wx && el) {
      const c = wx.d.current; const dd = wx.d.daily;
      wxBox.innerHTML = `<span class="sb-wx-now">${w.wxIcon(c.weather_code, c.is_day, 'sb-wx-ic')}<b>${Math.round(c.temperature_2m)}°</b></span><span class="sb-soft">${esc(w.WX_TEXT[c.weather_code] || '')} · H ${Math.round(dd.temperature_2m_max[0])}° L ${Math.round(dd.temperature_2m_min[0])}°</span>`;
    }
  }
  if (!L.isPerson()) {
    try {
      const desk = await L.loadDesk();
      const list = desk.comingUp(14, 2);
      if (el) nextBox.innerHTML = list.length ? `<span class="sb-k">Up next</span>${list.map((o) => `<span class="sb-ev"><i>${esc(o.when)}</i> ${esc(o.title)}</span>`).join('')}` : '<span class="sb-soft">Nothing in the next two weeks</span>';
    } catch { /* the calendar couldn't be read: leave it out */ }
  }
}

// ---- photos: the Library (PC on), else the homepage photos (kept by the helper, so they show with the PC off) ----
async function loadPhotos() {
  if (photos) return;
  let list = [];
  if (L.may('photos')) {
    try { list = ((await L.api('/api/photos/list?limit=300')).items || []).filter((p) => p.preview && p.kind !== 'video').map((p) => L.PC + p.preview); } catch { /* PC asleep */ }
  }
  if (!list.length && !L.isPerson()) {
    try { list = ((await L.edge('/exhibition')).items || []).map(L.sitePhotoUrl); } catch { /* none */ }
  }
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  photos = list;
  if (el) el.querySelector('.sb-none').hidden = photos.length > 0;
}
async function nextPhoto(tries = 0) {
  if (!el || !photos?.length) return;
  const imgs = el.querySelectorAll('.sb-ph');
  const back = imgs[1 - front];
  back.src = photos[pi % photos.length]; pi++;
  try { await back.decode(); } catch { if (el && tries < 5 && !el.querySelector('.sb-ph.on')) nextPhoto(tries + 1); return; } // a missing one: try the next
  if (!el) return;
  imgs[front].classList.remove('on'); back.classList.add('on'); front = 1 - front;
}
