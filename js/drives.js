// Drives (12 Dec 2026, his ask: "track how many kms i've driven and in which car ... a map ... my routes").
// Loaded by lair.js the first time Drives is opened (owner only). Kept in the helper, so it works with the PC off:
// the cars are the owner doc 'cars' (/data/cars), each drive a row in the helper's `drives` table (/drives).
// Recording: a website only gets the location while it is open on screen, so Start/Stop is like a sat-nav app
// (screen kept on, phone best on its charger). His iPhone can also start and stop it by itself when it joins
// and leaves the car's Bluetooth (an iPhone Shortcut opens /lair#drive-start:<car> and /lair#drive-stop).
// The route goes up every two minutes while driving and is kept on the device too, so little is lost.
let D;
const LIVE = 'lair.drive.live'; // the drive being recorded, on this device
const LIST = 'lair.drives';     // the last list, so the page paints at once
const CARS = 'lair.cars';
const COLOURS = ['#2f7df6', '#e5484d', '#30a46c', '#f5a524', '#8e4ec6', '#12a5b0', '#6b7280'];
const SPANS = [['month', 'This month'], ['year', 'This year'], ['all', 'All time']];
const PARKED_MS = 15 * 60e3; // no movement this long ends a drive by itself (ended = when it last moved)
const UPLOAD_MS = 120e3;

let carsDoc = { cars: [], last: '' };
let drives = [];
let span = 'month'; let carPick = '';
let rec = null;   // { id, car, started, pts: [[lat, lon, t]], km, top, gaps, moved }
let watchId = null; let wake = null; let lastUp = 0; let keepTimer = 0; let parkTimer = 0; let fix = null;
let L = null; let map = null; let routes = null; let liveLine = null; let liveDot = null; let tiles = null;
let bound = false; let pathsFor = ''; let pathCache = new Map();

export function init(deps) {
  D = deps;
  carsDoc = D.store.get(CARS) || carsDoc;
  drives = D.store.get(LIST) || [];
  const live = D.store.get(LIVE);
  if (live && live.id) rec = live; // a drive still going when the page was closed: carry on with it
}

// ---------- small sums ----------
const R = 6371008.8;
function metres(a, b) {
  const r = Math.PI / 180; const dLat = (b[0] - a[0]) * r; const dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function encode(pts) { // Google's polyline format, 5 decimals (about a metre)
  let out = ''; let pLat = 0; let pLon = 0;
  const one = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [la, lo] of pts) { const a = Math.round(la * 1e5); const b = Math.round(lo * 1e5); one(a - pLat); one(b - pLon); pLat = a; pLon = b; }
  return out;
}
function decode(s) {
  const pts = []; let i = 0; let lat = 0; let lon = 0;
  const one = () => { let r = 0; let sh = 0; let b; do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20 && i <= s.length); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < (s || '').length) { lat += one(); lon += one(); pts.push([lat / 1e5, lon / 1e5]); }
  return pts;
}
const fmtKm = (km) => (km >= 100 ? Math.round(km).toLocaleString('en-GB') : km.toFixed(1));
function fmtTime(secs) {
  const m = Math.round(secs / 60); if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
const dubai = (ms, o) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', ...o });
const carOf = (id) => carsDoc.cars.find((c) => c.id === id) || null;
const carName = (id) => carOf(id)?.name || 'No car';
const carColour = (id) => carOf(id)?.colour || '#6b7280';

function spanStart(s) {
  const now = new Date(); const y = Number(dubai(now, { year: 'numeric' })); const m = Number(dubai(now, { month: 'numeric' }));
  const at = (yy, mm) => Date.parse(`${yy}-${String(mm).padStart(2, '0')}-01T00:00:00+04:00`);
  return s === 'month' ? at(y, m) : s === 'year' ? at(y, 1) : 0;
}
const inSpan = () => { const from = spanStart(span); return drives.filter((d) => d.started >= from && (!carPick || d.car === carPick)); };

// ---------- loading and saving ----------
async function loadCars() {
  const d = await D.edge('/data/cars');
  const v = d.value || {};
  carsDoc = { cars: Array.isArray(v.cars) ? v.cars.slice(0, 30) : [], last: v.last || '' };
  D.store.set(CARS, carsDoc);
}
async function changeCars(change) {
  await loadCars();
  carsDoc = change(carsDoc);
  await D.edgeJSON('PUT', '/data/cars', { value: carsDoc });
  D.store.set(CARS, carsDoc);
}
async function loadDrives() {
  const d = await D.edge('/drives');
  drives = d.drives || [];
  D.store.set(LIST, drives.slice(0, 2000));
}
function payload(r, ended) {
  const pts = r.pts; const end = pts[pts.length - 1];
  return { car: r.car, started: r.started, ended, km: r.km, secs: Math.round((ended - r.started) / 1000),
    info: { start: pts[0] ? [pts[0][0], pts[0][1]] : null, end: end ? [end[0], end[1]] : null, top: Math.round(r.top * 3.6), gaps: r.gaps, points: pts.length },
    path: encode(pts) };
}
async function upload(final) {
  if (!rec) return;
  const ended = final ? (rec.moved || Date.now()) : Date.now();
  lastUp = Date.now();
  await D.edgeJSON('PUT', `/drives/${rec.id}`, payload(rec, Math.max(ended, rec.started)));
}

// ---------- the page ----------
export async function show() {
  if (!bound) bind();
  paint();
  await loadLeaflet().then(() => { makeMap(); paintMap(); }).catch(() => { D.$('dr-map').innerHTML = '<p class="soft pad">The map could not load. Check your connection.</p>'; });
  try { await Promise.all([loadCars(), loadDrives()]); paint(); paintMap(); }
  catch (e) { if (!drives.length) D.showToast(e.message, 'error'); }
  if (rec && watchId === null) offerCarryOn();
}
function bind() {
  bound = true;
  D.$('dr-more').addEventListener('click', () => D.actionSheet('Drives', [
    { label: 'Record in the background (Overland app)', icon: 'phone', run: overlandSheet },
    { label: 'Cars', icon: 'car', run: carsSheet },
    { label: 'Start and stop this page with the car', icon: 'link', run: shortcutSheet },
    { label: 'Import a route (GPX file)', icon: 'upload', run: () => D.$('dr-gpxin').click() },
    { label: 'Download all drives (CSV)', icon: 'save', run: downloadCsv },
  ]));
  D.$('dr-rec').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.car !== undefined) { pickCar(b.dataset.car); return; }
    if (b.id === 'dr-start') start();
    if (b.id === 'dr-stop') stop();
    if (b.id === 'dr-addcar') carSheet(null);
    if (b.id === 'dr-carryon') start(true);
    if (b.id === 'dr-throw') throwAway();
  });
  D.$('dr-span').addEventListener('click', (e) => { const b = e.target.closest('[data-span]'); if (!b) return; span = b.dataset.span; paint(); paintMap(); });
  D.$('dr-carf').addEventListener('change', (e) => { carPick = e.target.value; paint(); paintMap(); });
  D.$('dr-gpxin').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) importGpx(files); });
  D.$('dr-list').addEventListener('click', (e) => { const row = e.target.closest('[data-id]'); if (row) driveSheet(row.dataset.id); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && watchId !== null) { keepAwake(); checkParked(); }
  });
}
function pickCar(id) {
  if (rec && watchId !== null) { rec.car = id; keepLocal(); }
  carsDoc.last = id; D.store.set(CARS, carsDoc);
  changeCars((c) => ({ ...c, last: id })).catch(() => {});
  paintRec();
}
function paint() { paintRec(); paintFilters(); paintStats(); paintList(); paintHome(); }

function carChips(sel) {
  return carsDoc.cars.map((c) => `<button class="dr-car${c.id === sel ? ' on' : ''}" data-car="${D.esc(c.id)}" aria-pressed="${c.id === sel}"><i style="background:${D.esc(c.colour)}"></i>${D.esc(c.name)}</button>`).join('')
    + '<button class="dr-car add" id="dr-addcar">+ Car</button>';
}
let recKey = '';
function liveNums() { // only the numbers change while driving, so a tap on Stop is never lost to a redraw
  if (!rec || watchId === null) return;
  const kmh = fix && fix.speed != null && fix.speed >= 0 ? Math.round(fix.speed * 3.6) : null;
  const set = (id, t) => { const el = D.$(id); if (el && el.textContent !== t) el.textContent = t; };
  set('dr-km', fmtKm(rec.km)); set('dr-secs', fmtTime((Date.now() - rec.started) / 1000));
  set('dr-kmh', kmh === null ? '–' : String(kmh)); set('dr-top', String(Math.round(rec.top * 3.6)));
  set('dr-gps', !fix ? 'Finding you…' : fix.acc > 60 ? `Weak GPS (±${Math.round(fix.acc)} m)` : `GPS ±${Math.round(fix.acc)} m`);
}
function paintRec() {
  const box = D.$('dr-rec');
  const going = rec && watchId !== null;
  box.classList.toggle('live', !!going);
  const key = JSON.stringify([!!going, !!rec, rec?.car, rec?.gaps, !!wake, carsDoc]);
  if (key === recKey && going) { liveNums(); return; }
  recKey = key;
  if (going) {
    box.innerHTML = `
      <div class="dr-live-top"><span class="dr-dot" aria-hidden="true"></span><span>Recording · started ${D.esc(dubai(rec.started, { hour: '2-digit', minute: '2-digit' }))}</span><span class="soft dr-gps" id="dr-gps"></span></div>
      <div class="dr-big"><b id="dr-km"></b><span>km</span></div>
      <div class="dr-nums"><span><b id="dr-secs"></b> driving</span><span><b id="dr-kmh"></b> km/h now</span><span><b id="dr-top"></b> top</span></div>
      <div class="dr-cars" role="group" aria-label="Car">${carChips(rec.car)}</div>
      <button class="btn btn-block dr-stopbtn" id="dr-stop">Stop and save</button>
      <p class="soft dr-hint">${wake ? 'The screen stays on while recording.' : 'Keep The Lair open on screen while you drive.'} Best with the phone on its charger.${rec.gaps ? ` The screen was off ${rec.gaps === 1 ? 'once' : `${rec.gaps} times`}: those parts are joined with a straight line.` : ''}</p>`;
    liveNums();
    return;
  }
  if (rec) { // left from before (page closed during a drive)
    box.innerHTML = `<p><b>A drive was still being recorded</b> (started ${D.esc(dubai(rec.started, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}, ${fmtKm(rec.km)} km so far).</p>
      <div class="dr-row2"><button class="btn btn-primary" id="dr-carryon">Carry on</button><button class="btn" id="dr-stop">Stop and save</button><button class="btn danger-text" id="dr-throw">Throw away</button></div>`;
    return;
  }
  const sel = carOf(carsDoc.last) ? carsDoc.last : carsDoc.cars[0]?.id || '';
  box.innerHTML = carsDoc.cars.length
    ? `<div class="dr-cars" role="group" aria-label="Car">${carChips(sel)}</div>
       <button class="btn btn-primary btn-block dr-startbtn" id="dr-start">${D.icon('car')}Start a drive</button>
       <p class="soft dr-hint">Tap Start when you set off and keep The Lair open on screen, like a sat-nav. To record in the background (other apps, phone locked): ⋯ › Record in the background.</p>`
    : `<p><b>Add your car first</b>, then tap Start when you drive.</p><button class="btn btn-primary btn-block" id="dr-addcar">+ Add a car</button>`;
}
function paintFilters() {
  D.$('dr-span').innerHTML = SPANS.map(([k, t]) => `<button class="chip${k === span ? ' on' : ''}" data-span="${k}" aria-pressed="${k === span}">${t}</button>`).join('');
  const sel = D.$('dr-carf');
  sel.innerHTML = `<option value="">All cars</option>${carsDoc.cars.map((c) => `<option value="${D.esc(c.id)}"${c.id === carPick ? ' selected' : ''}>${D.esc(c.name)}</option>`).join('')}`;
  sel.hidden = carsDoc.cars.length < 2;
}
function paintStats() {
  const list = inSpan();
  const km = list.reduce((n, d) => n + d.km, 0); const secs = list.reduce((n, d) => n + d.secs, 0);
  const byCar = {}; for (const d of list) byCar[d.car] = (byCar[d.car] || 0) + d.km;
  const most = Math.max(1, ...Object.values(byCar));
  D.$('dr-stats').innerHTML = `
    <div class="dr-tiles">
      <div class="dr-tile"><b>${fmtKm(km)}</b><span>km</span></div>
      <div class="dr-tile"><b>${list.length}</b><span>${list.length === 1 ? 'drive' : 'drives'}</span></div>
      <div class="dr-tile"><b>${fmtTime(secs)}</b><span>behind the wheel</span></div>
    </div>
    ${Object.keys(byCar).length > 1 || carPick ? `<div class="dr-bycar">${Object.entries(byCar).sort((a, b) => b[1] - a[1]).map(([id, k]) => `
      <div class="dr-carbar"><span class="dr-cn">${D.esc(carName(id))}</span><span class="dr-bar"><i style="width:${Math.max(3, (k / most) * 100)}%;background:${D.esc(carColour(id))}"></i></span><b>${fmtKm(k)} km</b></div>`).join('')}</div>` : ''}
    ${chart(list)}`;
}
function chart(list) { // km per day this month, else per month (last 12)
  if (!list.length) return '';
  const cols = [];
  if (span === 'month') {
    const now = new Date(); const days = Number(dubai(now, { day: 'numeric' }));
    for (let i = 1; i <= days; i++) cols.push({ k: String(i), label: i === 1 || i % 5 === 0 ? String(i) : '', km: 0 });
    for (const d of list) { const c = cols[Number(dubai(d.started, { day: 'numeric' })) - 1]; if (c) c.km += d.km; }
  } else {
    const key = (ms) => dubai(ms, { year: 'numeric', month: '2-digit' });
    const first = span === 'year' ? spanStart('year') : Math.min(...list.map((d) => d.started));
    let t = new Date(first); const end = new Date();
    const seen = new Map();
    while (t <= end && cols.length < 60) { const k = key(t); if (!seen.has(k)) { const c = { k, label: dubai(t, { month: 'short' }).slice(0, 1), km: 0 }; seen.set(k, c); cols.push(c); } t = new Date(t.getTime() + 27 * 864e5); }
    for (const d of list) { const c = seen.get(key(d.started)); if (c) c.km += d.km; }
    if (cols.length > 12) cols.splice(0, cols.length - 12);
  }
  const top = Math.max(1, ...cols.map((c) => c.km));
  return `<div class="dr-chart" role="img" aria-label="Kilometres ${span === 'month' ? 'per day' : 'per month'}">${cols.map((c) => `<span class="dr-col" title="${D.esc(c.k)}: ${fmtKm(c.km)} km"><i style="height:${c.km ? Math.max(4, (c.km / top) * 100) : 0}%"></i><em>${D.esc(c.label)}</em></span>`).join('')}</div>`;
}
function paintList() {
  const list = inSpan();
  if (!list.length) { D.$('dr-list').innerHTML = `<p class="soft pad">${drives.length ? 'No drives in this time.' : 'No drives yet. Tap Start a drive when you set off.'}</p>`; return; }
  let html = ''; let lastDay = '';
  for (const d of list.slice(0, 300)) {
    const day = dubai(d.started, { weekday: 'long', day: 'numeric', month: 'long' });
    if (day !== lastDay) { html += `<div class="r-day">${D.esc(day)}</div>`; lastDay = day; }
    const note = (d.info?.live ? ' · on the way' : '') + (d.info?.note ? ` · ${d.info.note}` : '');
    html += `<button class="r-row dr-item" data-id="${D.esc(d.id)}"><span class="dr-sw" style="background:${D.esc(carColour(d.car))}"></span>
      <span class="r-text"><span class="r-place">${fmtKm(d.km)} km · ${D.esc(carName(d.car))}</span><span class="r-when">${D.esc(dubai(d.started, { hour: '2-digit', minute: '2-digit' }))}–${D.esc(dubai(d.ended, { hour: '2-digit', minute: '2-digit' }))} · ${fmtTime(d.secs)}${D.esc(note)}</span></span>${D.icon('chev')}</button>`;
  }
  D.$('dr-list').innerHTML = html;
}
export function paintHome() {
  const sub = D.$('dr-sub'); if (!sub) return;
  if (rec && watchId !== null) { sub.textContent = `Recording · ${fmtKm(rec.km)} km`; return; }
  const from = spanStart('month'); const km = drives.filter((d) => d.started >= from).reduce((n, d) => n + d.km, 0);
  sub.textContent = drives.length ? `${fmtKm(km)} km this month` : 'Kilometres and routes';
}

// ---------- the map (Leaflet, kept in this repo in js/vendor/leaflet) ----------
function loadLeaflet() {
  if (window.L) { L = window.L; return Promise.resolve(); }
  return new Promise((ok, no) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './js/vendor/leaflet/leaflet.css'; document.head.append(css);
    const s = document.createElement('script'); s.src = './js/vendor/leaflet/leaflet.js';
    s.onload = () => { L = window.L; ok(); }; s.onerror = no; document.head.append(s);
  });
}
// OpenStreetMap's own map pictures (free, no key; their rules ask for the credit line). Night mode darkens them in css/lair.css.
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
function setTiles() {
  if (!tiles) tiles = L.tileLayer(TILES, { maxZoom: 19, attribution: CREDIT }).addTo(map);
}
function makeMap() {
  if (map) { map.invalidateSize(); return; }
  map = L.map(D.$('dr-map'), { zoomControl: true, attributionControl: true, preferCanvas: true }).setView([25.2, 55.27], 10); // Dubai
  setTiles();
  routes = L.layerGroup().addTo(map);
}
async function paintMap() {
  if (!map) return;
  map.invalidateSize();
  if (rec && watchId !== null) { paintLive(true); return; }
  liveLine?.remove(); liveDot?.remove(); liveLine = liveDot = null;
  const list = inSpan().slice(0, 400);
  const key = `${span}|${carPick}|${list.map((d) => d.id + d.updated).join(',')}`;
  if (key === pathsFor) return;
  pathsFor = key;
  const want = list.filter((d) => !pathCache.has(d.id + d.updated));
  if (want.length) {
    try {
      const from = spanStart(span);
      const got = (await D.edge(`/drives?paths=1&from=${from}`)).drives || [];
      for (const d of got) pathCache.set(d.id + d.updated, decode(d.path || ''));
    } catch { /* drawn with what is known */ }
  }
  if (pathsFor !== key) return;
  routes.clearLayers();
  const all = [];
  for (const d of list) {
    const pts = pathCache.get(d.id + d.updated); if (!pts || pts.length < 2) continue;
    L.polyline(pts, { color: carColour(d.car), weight: 4, opacity: 0.75 }).on('click', () => driveSheet(d.id)).addTo(routes);
    all.push(...pts);
  }
  if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 15 });
}
function paintLive(fit) {
  if (!map || !rec) return;
  routes.clearLayers(); pathsFor = '';
  const pts = rec.pts.map((p) => [p[0], p[1]]);
  if (!liveLine) liveLine = L.polyline(pts, { color: carColour(rec.car), weight: 5, opacity: 0.9 }).addTo(map); else liveLine.setLatLngs(pts);
  const here = fix ? [fix.lat, fix.lon] : pts[pts.length - 1];
  if (here) {
    if (!liveDot) liveDot = L.circleMarker(here, { radius: 7, color: '#fff', weight: 3, fillColor: '#2f7df6', fillOpacity: 1 }).addTo(map); else liveDot.setLatLng(here);
    if (fit) map.setView(here, Math.max(map.getZoom(), 15)); else if (!map.getBounds().pad(-0.2).contains(here)) map.panTo(here);
  }
}

// ---------- recording ----------
function keepLocal() { clearTimeout(keepTimer); keepTimer = setTimeout(() => D.store.set(LIVE, rec), 3000); }
async function keepAwake() {
  try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch { wake = null; }
}
export function start(carryOn = false, carHint = '') {
  if (!('geolocation' in navigator)) { D.showToast("This browser can't give The Lair your location.", 'error'); return; }
  if (watchId !== null) { if (carHint) pickCar(findCar(carHint) || rec.car); return; }
  if (!carryOn && rec && rec.pts.length > 1) { // an old drive left on this phone: saved as it was, not lost
    const old = rec; D.edgeJSON('PUT', `/drives/${old.id}`, payload(old, Math.max(old.moved || old.started, old.started))).then(() => loadDrives()).then(() => { paint(); }).catch(() => {});
  }
  if (!carryOn || !rec) {
    const car = findCar(carHint) || (carOf(carsDoc.last) ? carsDoc.last : carsDoc.cars[0]?.id || '');
    rec = { id: D.newId().slice(0, 20), car, started: Date.now(), pts: [], km: 0, top: 0, gaps: 0, moved: 0 };
    if (car !== carsDoc.last) pickCar(car);
  }
  fix = null;
  D.store.set(LIVE, rec);
  watchId = navigator.geolocation.watchPosition(onFix, onFixError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  keepAwake();
  clearInterval(parkTimer); parkTimer = setInterval(checkParked, 30e3);
  if (D.current() !== 'drives') D.openView('drives');
  paint(); paintMap();
  D.showToast(carryOn ? 'Carrying on with the drive' : `Recording a drive in ${carName(rec.car)}`, 'success');
}
function findCar(hint) {
  const h = String(hint || '').trim().toLowerCase(); if (!h) return '';
  return (carsDoc.cars.find((c) => c.name.toLowerCase() === h) || carsDoc.cars.find((c) => c.name.toLowerCase().includes(h)))?.id || '';
}
function onFix(p) {
  if (!rec) return;
  const c = p.coords; const t = p.timestamp || Date.now();
  fix = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, speed: c.speed };
  if (c.accuracy <= 60) {
    const here = [c.latitude, c.longitude, t];
    const last = rec.pts[rec.pts.length - 1];
    if (!last) { rec.pts.push(here); rec.moved = t; }
    else {
      const d = metres(last, here); const dt = Math.max(0.5, (t - last[2]) / 1000);
      if (d >= Math.max(8, c.accuracy * 0.5) && d / dt < 75) { // a real move, not GPS wobble or a jump
        if (dt > 90) rec.gaps++; // the screen was off: joined with a straight line
        rec.pts.push(here); rec.km += d / 1000; rec.moved = t;
        const v = c.speed != null && c.speed >= 0 ? c.speed : d / dt; if (v < 75 && v > rec.top) rec.top = v;
      }
    }
    keepLocal();
    if (Date.now() - lastUp > UPLOAD_MS && rec.pts.length > 1) upload(false).catch(() => {});
  }
  if (D.current() === 'drives') { paintRec(); paintLive(false); }
  paintHome();
}
function onFixError(e) {
  if (e.code === 1) { // not allowed
    stopWatching();
    D.showToast('The Lair is not allowed your location. On iPhone: Settings › Apps › Safari › Location › Allow.', 'error');
    paint();
  }
}
function checkParked() {
  if (rec && watchId !== null && rec.moved && Date.now() - rec.moved > PARKED_MS) stop(true);
}
function stopWatching() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null; clearInterval(parkTimer);
  try { wake?.release(); } catch {} wake = null;
}
export async function stop(parked = false) {
  if (!rec) return;
  stopWatching(); clearTimeout(keepTimer);
  const r = rec;
  if (r.km < 0.1 && !parked) {
    const keep = await D.showConfirm('Keep this drive?', `It is only ${Math.round(r.km * 1000)} m long.`, 'Keep it');
    if (!keep) { rec = null; D.store.del(LIVE); paint(); paintMap(); return; }
  }
  if (r.pts.length < 2) { rec = null; D.store.del(LIVE); paint(); paintMap(); D.showToast('Nothing was recorded, so nothing was saved.', 'error'); return; }
  try {
    await upload(true);
    rec = null; D.store.del(LIVE);
    D.showToast(`${parked ? 'Parked for 15 minutes, so the drive was saved' : 'Saved'}: ${fmtKm(r.km)} km in ${carName(r.car)}`, 'success');
    await loadDrives().catch(() => {});
  } catch (e) {
    D.store.set(LIVE, r); // kept on the device; Stop and save again later
    D.showToast(`Could not save the drive yet (${e.message}). It is kept on this phone: tap Stop and save again.`, 'error');
  }
  pathsFor = ''; paint(); paintMap();
}
async function throwAway() {
  if (!(await D.showConfirm('Throw this drive away?', 'What was recorded so far goes from this phone.', 'Throw away'))) return;
  const id = rec?.id; rec = null; D.store.del(LIVE);
  if (id) D.edge(`/drives/${id}`, { method: 'DELETE' }).catch(() => {});
  paint(); paintMap();
}
function offerCarryOn() { paintRec(); }

// Commands from the address (#drive-start:<car>, #drive-stop), e.g. from an iPhone Shortcut when the car's Bluetooth joins or leaves.
export async function command(what, car = '') {
  try { await loadCars(); } catch { /* the copy on the device will do */ }
  if (what === 'start') start(!!rec && watchId === null && Date.now() - (rec.moved || rec.started) < 30 * 60e3, car);
  else if (what === 'stop') { if (rec) await stop(); else D.showToast('No drive was being recorded.', 'info'); }
}
export const recording = () => !!rec && watchId !== null;

// ---------- one drive ----------
async function driveSheet(id) {
  const d = drives.find((x) => x.id === id); if (!d) return;
  const avg = d.secs ? (d.km / (d.secs / 3600)) : 0;
  const body = D.openSheet(dubai(d.started, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), `
    <div class="dr-sheetmap" id="dr-one"></div>
    <div class="dr-tiles small">
      <div class="dr-tile"><b>${fmtKm(d.km)}</b><span>km</span></div>
      <div class="dr-tile"><b>${fmtTime(d.secs)}</b><span>${D.esc(dubai(d.started, { hour: '2-digit', minute: '2-digit' }))}–${D.esc(dubai(d.ended, { hour: '2-digit', minute: '2-digit' }))}</span></div>
      <div class="dr-tile"><b>${Math.round(avg)}</b><span>km/h average${d.info?.top ? ` · ${d.info.top} top` : ''}</span></div>
    </div>
    <label class="field"><span>Car</span><select id="dr-onecar">${carsDoc.cars.map((c) => `<option value="${D.esc(c.id)}"${c.id === d.car ? ' selected' : ''}>${D.esc(c.name)}</option>`).join('')}${carOf(d.car) ? '' : '<option selected value="">No car</option>'}</select></label>
    <label class="field"><span>Note (if any)</span><input id="dr-onenote" type="text" maxlength="120" placeholder="Airport run, trip to Abu Dhabi…" value="${D.esc(d.info?.note || '')}"></label>
    <button class="btn btn-primary btn-block" id="dr-onesave">Save</button>
    <button class="btn btn-block" id="dr-gpx">Download the route (GPX)</button>
    <button class="btn btn-block danger-text" id="dr-onedel">Delete this drive</button>`);
  const q = (x) => body.querySelector(`#${x}`);
  let one = null;
  D.onSheetClose(() => { one?.remove(); one = null; });
  try {
    const full = (await D.edge(`/drives/${id}`)).drive; const pts = decode(full.path || '');
    if (L && pts.length > 1 && q('dr-one')) {
      one = L.map(q('dr-one'), { zoomControl: false, attributionControl: true });
      L.tileLayer(TILES, { maxZoom: 19, attribution: CREDIT }).addTo(one);
      const line = L.polyline(pts, { color: carColour(d.car), weight: 5 }).addTo(one);
      L.circleMarker(pts[0], { radius: 6, color: '#fff', weight: 2, fillColor: '#30a46c', fillOpacity: 1 }).addTo(one);
      L.circleMarker(pts[pts.length - 1], { radius: 6, color: '#fff', weight: 2, fillColor: '#e5484d', fillOpacity: 1 }).addTo(one);
      setTimeout(() => { one?.invalidateSize(); one?.fitBounds(line.getBounds(), { padding: [18, 18] }); }, 320);
    } else if (q('dr-one')) q('dr-one').hidden = true;
    q('dr-gpx').addEventListener('click', () => save(`drive-${dubai(d.started, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')}.gpx`, gpx(d, pts), 'application/gpx+xml'));
  } catch (e) { if (q('dr-one')) q('dr-one').hidden = true; q('dr-gpx').disabled = true; }
  q('dr-onesave').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await D.edgeJSON('PATCH', `/drives/${id}`, { car: q('dr-onecar').value, note: q('dr-onenote').value.trim() });
      await loadDrives(); D.closeSheet(); pathsFor = ''; paint(); paintMap(); D.showToast('Saved', 'success');
    } catch (err) { e.currentTarget.disabled = false; D.showToast(err.message, 'error'); }
  });
  q('dr-onedel').addEventListener('click', async () => {
    if (!(await D.showConfirm('Delete this drive?', `${fmtKm(d.km)} km on ${dubai(d.started, { day: 'numeric', month: 'short' })}. It goes from all your devices and cannot be brought back.`, 'Delete'))) return;
    try { await D.edge(`/drives/${id}`, { method: 'DELETE' }); drives = drives.filter((x) => x.id !== id); D.store.set(LIST, drives); D.closeSheet(); pathsFor = ''; paint(); paintMap(); }
    catch (err) { D.showToast(err.message, 'error'); }
  });
}

// ---------- cars ----------
function odometer(c) { // what the car's odometer should read now: the reading he typed plus drives since then
  if (!(c.odo > 0)) return null;
  return c.odo + drives.filter((d) => d.car === c.id && d.started >= (c.odoAt || 0)).reduce((n, d) => n + d.km, 0);
}
function carsSheet() {
  const all = (id) => drives.filter((d) => d.car === id).reduce((n, d) => n + d.km, 0);
  const body = D.openSheet('Cars', `
    <div class="card group">${carsDoc.cars.map((c) => { const o = odometer(c); return `<button class="r-row dr-item" data-car="${D.esc(c.id)}"><span class="dr-sw" style="background:${D.esc(c.colour)}"></span>
      <span class="r-text"><span class="r-place">${D.esc(c.name)}${c.plate ? ` <span class="soft">· ${D.esc(c.plate)}</span>` : ''}</span><span class="r-when">${fmtKm(all(c.id))} km recorded${o ? ` · odometer about ${Math.round(o).toLocaleString('en-GB')} km` : ''}</span></span>${D.icon('chev')}</button>`; }).join('') || '<p class="soft pad">No cars yet.</p>'}</div>
    <button class="btn btn-primary btn-block" id="dr-newcar">+ Add a car</button>`);
  body.addEventListener('click', (e) => {
    const row = e.target.closest('[data-car]'); if (row) carSheet(carOf(row.dataset.car));
    if (e.target.closest('#dr-newcar')) carSheet(null);
  });
}
function carSheet(existing) {
  const c = existing || { colour: COLOURS[carsDoc.cars.length % COLOURS.length] };
  let colour = c.colour;
  const body = D.openSheet(existing ? existing.name : 'Add a car', `
    <label class="field"><span>Name</span><input id="dr-cname" type="text" maxlength="30" placeholder="Patrol, the white Corolla…" value="${D.esc(c.name || '')}"></label>
    <label class="field"><span>Number plate (if you like)</span><input id="dr-cplate" type="text" maxlength="20" autocapitalize="characters" value="${D.esc(c.plate || '')}"></label>
    <label class="field"><span>Odometer now, in km (if you like; then The Lair keeps it up to date)</span><input id="dr-codo" type="text" inputmode="numeric" maxlength="8" value="${c.odo > 0 ? Math.round(odometer(c) || c.odo) : ''}"></label>
    <div class="field"><span>Colour on the map</span><div class="dr-colours">${COLOURS.map((k) => `<button class="dr-colour${k === colour ? ' on' : ''}" data-k="${k}" style="background:${k}" aria-label="Colour ${k}" aria-pressed="${k === colour}"></button>`).join('')}</div></div>
    <button class="btn btn-primary btn-block" id="dr-csave">Save</button>
    ${existing ? '<button class="btn btn-block danger-text" id="dr-cdel">Remove this car</button>' : ''}`);
  const q = (x) => body.querySelector(`#${x}`);
  if (!existing) setTimeout(() => q('dr-cname').focus(), 80);
  body.querySelector('.dr-colours').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return; colour = b.dataset.k;
    body.querySelectorAll('.dr-colour').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  });
  q('dr-csave').addEventListener('click', async (e) => {
    const name = q('dr-cname').value.trim(); if (!name) return D.showToast('Give the car a name.', 'error');
    const odoTyped = q('dr-codo').value.replace(/[,\s]/g, ''); const odo = odoTyped ? Number(odoTyped) : 0;
    if (!Number.isFinite(odo) || odo < 0 || odo > 3e6) return D.showToast('The odometer should be a number of km, like 48200.', 'error');
    const before = existing ? Math.round(odometer(existing) || existing.odo || 0) : 0;
    const car = { id: c.id || D.newId().slice(0, 10), name, plate: q('dr-cplate').value.trim(), colour,
      ...(odo > 0 ? (odo === before && existing?.odo ? { odo: existing.odo, odoAt: existing.odoAt } : { odo, odoAt: Date.now() }) : {}) };
    e.currentTarget.disabled = true;
    try {
      await changeCars((d) => ({ ...d, cars: existing ? d.cars.map((x) => (x.id === car.id ? car : x)) : [...d.cars, car], last: d.last || car.id }));
      D.closeSheet(); paint(); pathsFor = ''; paintMap(); D.showToast('Saved', 'success');
    } catch (err) { e.currentTarget.disabled = false; D.showToast(err.message, 'error'); }
  });
  q('dr-cdel')?.addEventListener('click', async () => {
    const n = drives.filter((d) => d.car === existing.id).length;
    if (!(await D.showConfirm(`Remove ${existing.name}?`, n ? `Its ${n} drives stay, shown as "No car".` : 'It goes from your cars.', 'Remove'))) return;
    try { await changeCars((d) => ({ ...d, cars: d.cars.filter((x) => x.id !== existing.id) })); D.closeSheet(); paint(); }
    catch (err) { D.showToast(err.message, 'error'); }
  });
}

// ---------- your data ----------
function save(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function downloadCsv() {
  if (!drives.length) { D.showToast('No drives yet.', 'info'); return; }
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'Start', 'End', 'Car', 'Km', 'Minutes', 'Average km/h', 'Top km/h', 'Start lat', 'Start lon', 'End lat', 'End lon', 'Note']];
  for (const d of [...drives].reverse()) {
    const i = d.info || {};
    rows.push([dubai(d.started, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-'), dubai(d.started, { hour: '2-digit', minute: '2-digit' }), dubai(d.ended, { hour: '2-digit', minute: '2-digit' }),
      carName(d.car), d.km.toFixed(2), Math.round(d.secs / 60), d.secs ? (d.km / (d.secs / 3600)).toFixed(0) : '', i.top || '', i.start?.[0] ?? '', i.start?.[1] ?? '', i.end?.[0] ?? '', i.end?.[1] ?? '', i.note || '']);
  }
  save('drives.csv', `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`, 'text/csv');
}
function gpx(d, pts) {
  const x = (s) => String(s).replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[ch]);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="The Lair" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${x(`${carName(d.car)} ${new Date(d.started).toISOString().slice(0, 10)}`)}</name><trkseg>\n${pts.map(([a, b]) => `<trkpt lat="${a}" lon="${b}"/>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
}

// ---------- Overland: records in the background and sends the drive to the helper (12 Dec 2026, his ask) ----------
// Overland is a free iPhone app (overland.p3k.app). It posts points to the helper's /drives/in with a key made here;
// each trip it records becomes a drive. A website can't get the location in the background; an app can.
async function overlandSheet() {
  const body = D.openSheet('Record in the background', '<p class="soft">Checking…</p>');
  let k = { on: false };
  try { k = await D.edge('/drives/key'); } catch (e) { body.innerHTML = `<p class="soft">${D.esc(e.message)}</p>`; return; }
  const paint = (fresh) => {
    const setup = fresh ? `overland://setup?url=${encodeURIComponent(fresh.url)}&token=${encodeURIComponent(fresh.token)}` : '';
    body.innerHTML = `
      <p>A website stops getting your location when you switch apps or lock the phone. <b>Overland</b>, a free iPhone app, keeps recording in the background (music, other apps, phone locked) and sends each drive here.</p>
      <ol class="dr-steps">
        <li>Install <a href="https://overland.p3k.app/download" target="_blank" rel="noopener">Overland</a> from the App Store.</li>
        <li>${fresh ? 'On this iPhone, tap <b>Set up Overland</b> below.' : 'Tap <b>Make a key</b> below, then <b>Set up Overland</b> on your iPhone.'} It fills in where to send and the key. Leave <b>Tracking Enabled</b> off in Overland, so only drives are recorded. Allow its location <b>Always</b> when it asks.</li>
        <li>In the Shortcuts app: <b>Automation</b> › <b>+</b> › <b>CarPlay</b> (or <b>Bluetooth</b> › your car) › <b>Connects</b> › <b>Run Immediately</b>, with Overland's action <b>Start Trip</b> (mode Car). A second one: <b>Disconnects</b> › <b>End Trip</b>.</li>
      </ol>
      ${fresh ? `<a class="btn btn-primary btn-block" href="${D.esc(setup)}">Set up Overland</a>
        <p class="soft dr-hint">Not on the iPhone? In Overland › Settings › Server URL, enter these two:</p>
        <div class="card group"><div class="r-row"><span class="r-text"><span class="r-place">Server URL</span><span class="r-when dr-mono">${D.esc(fresh.url)}</span></span><button class="btn" data-copy="${D.esc(fresh.url)}">Copy</button></div>
          <div class="r-row"><span class="r-text"><span class="r-place">Access token</span><span class="r-when dr-mono">${D.esc(fresh.token)}</span></span><button class="btn" data-copy="${D.esc(fresh.token)}">Copy</button></div></div>
        <p class="soft dr-hint">The key is shown only now. Lost it? Make a new one.</p>`
      : k.on ? `<p class="dr-ok">Key is on${k.used ? ` · last heard from ${D.esc(D.ago(k.used))}` : ' · not used yet'}.</p>
        <div class="dr-row2"><button class="btn" id="dr-newkey">Make a new key</button><button class="btn danger-text" id="dr-offkey">Switch off</button></div>`
      : '<button class="btn btn-primary btn-block" id="dr-newkey">Make a key</button>'}
      <p class="soft dr-hint">Drives show up here every couple of minutes while you drive and are finished when the trip ends (or after 10 minutes parked). The car is the one named like the trip mode, else the one you used last; you can change it on the drive. Background GPS uses some battery, less than keeping the screen on. Overland sends your location only to your own Lair.</p>`;
  };
  paint(null);
  body.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) { try { await navigator.clipboard.writeText(c.dataset.copy); D.showToast('Copied', 'success'); } catch { D.showToast(c.dataset.copy, 'info'); } return; }
    if (e.target.closest('#dr-newkey')) {
      if (k.on && !(await D.showConfirm('Make a new key?', 'The old key stops working, so Overland needs the new one.', 'Make a new key'))) return;
      try { const fresh = await D.edgeJSON('POST', '/drives/key', {}); k = { on: true }; paint(fresh); } catch (err) { D.showToast(err.message, 'error'); }
    }
    if (e.target.closest('#dr-offkey')) {
      if (!(await D.showConfirm('Switch off the key?', 'Overland can no longer send drives here until you make a new key.', 'Switch off'))) return;
      try { await D.edge('/drives/key', { method: 'DELETE' }); k = { on: false }; paint(null); D.showToast('Switched off', 'success'); } catch (err) { D.showToast(err.message, 'error'); }
    }
  });
}

// ---------- a route from a GPX file (any GPS app, Overland's own export, a sports watch) ----------
async function importGpx(files) {
  const car = carOf(carsDoc.last) ? carsDoc.last : carsDoc.cars[0]?.id || '';
  let done = 0; let km = 0;
  for (const f of files.slice(0, 20)) {
    try {
      if (f.size > 30e6) throw new Error('too big');
      const xml = new DOMParser().parseFromString(await f.text(), 'application/xml');
      const pts = [...xml.querySelectorAll('trkpt, rtept')].map((p) => [Number(p.getAttribute('lat')), Number(p.getAttribute('lon')), Date.parse(p.querySelector('time')?.textContent || '')])
        .filter((p) => Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && !(p[0] === 0 && p[1] === 0));
      if (pts.length < 2) throw new Error('no route in it');
      const keep = [pts[0]]; let dist = 0; let top = 0;
      for (const p of pts.slice(1)) {
        const last = keep[keep.length - 1]; const d = metres(last, p);
        if (d < 5) continue;
        const dt = Number.isFinite(p[2]) && Number.isFinite(last[2]) ? (p[2] - last[2]) / 1000 : 0;
        if (dt > 0 && d / dt >= 75) continue;
        if (dt > 0 && d / dt > top) top = d / dt;
        dist += d; keep.push(p);
      }
      const times = keep.map((p) => p[2]).filter(Number.isFinite);
      const started = times.length ? times[0] : f.lastModified || Date.now(); const ended = times.length ? times[times.length - 1] : started;
      const id = `gx${D.newId().slice(0, 18)}`;
      await D.edgeJSON('PUT', `/drives/${id}`, { car, started, ended: Math.max(ended, started), km: dist / 1000, secs: Math.round((Math.max(ended, started) - started) / 1000),
        info: { start: keep[0].slice(0, 2), end: keep[keep.length - 1].slice(0, 2), top: Math.round(top * 3.6), gaps: 0, points: keep.length, source: 'gpx', note: f.name.replace(/\.gpx$/i, '').slice(0, 120) },
        path: encode(keep) });
      done++; km += dist / 1000;
    } catch (e) { D.showToast(`${f.name}: could not import (${e.message}).`, 'error'); }
  }
  if (!done) return;
  D.showToast(`Imported ${done === 1 ? 'a route' : `${done} routes`}: ${fmtKm(km)} km in ${carName(car)}. Tap it to change the car.`, 'success');
  await loadDrives().catch(() => {}); pathsFor = ''; span = 'all'; paint(); paintMap();
}

// ---------- the iPhone Shortcut (start and stop with the car's Bluetooth or CarPlay) ----------
function shortcutSheet() {
  const base = `${location.origin}/lair`;
  const startUrl = (c) => `${base}#drive-start:${encodeURIComponent(c.name)}`;
  const body = D.openSheet('Start and stop this page with the car', `
    <p>Your iPhone can open The Lair and start recording when it joins the car's Bluetooth (or CarPlay), and stop when it leaves. This page only records while it is on screen; to record in the background use ⋯ › Record in the background. Set it up once per car in the Shortcuts app:</p>
    <ol class="dr-steps">
      <li>Shortcuts › <b>Automation</b> › <b>+</b> › <b>Bluetooth</b> (or <b>CarPlay</b>) › pick your car › <b>Is Connected</b> › <b>Run Immediately</b>.</li>
      <li>Add the action <b>Open URLs</b> and paste the car's Start link below.</li>
      <li>Make a second automation the same way with <b>Is Disconnected</b> and the Stop link.</li>
    </ol>
    <div class="card group">${carsDoc.cars.map((c) => `<div class="r-row"><span class="dr-sw" style="background:${D.esc(c.colour)}"></span><span class="r-text"><span class="r-place">${D.esc(c.name)}: Start</span></span><button class="btn" data-copy="${D.esc(startUrl(c))}">Copy</button></div>`).join('')}
      <div class="r-row"><span class="dr-sw"></span><span class="r-text"><span class="r-place">Stop (any car)</span></span><button class="btn" data-copy="${D.esc(`${base}#drive-stop`)}">Copy</button></div></div>
    <p class="soft">Good to know: the links open in Safari, so sign in to The Lair in Safari once (the Home Screen app keeps its own sign-in). In Settings › Apps › Safari › Location choose <b>Allow</b>, so it doesn't ask each time. Recording only runs while The Lair is on screen; if the screen goes off, that stretch is joined with a straight line when it comes back. A drive also ends by itself after 15 minutes parked.</p>`);
  body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]'); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); D.showToast('Copied', 'success'); } catch { D.showToast(b.dataset.copy, 'info'); }
  });
}
