// Gallery extras (13 Dec 2026): filter buttons
// (All, Photos, Videos, Screenshots), a row of year chips (15 Dec 2026; a year strip down the side until then), and Folders: the
// folders of the Gallery as a tree, each with who it is shared with, and Hidden (a folder named Hidden in Photos
// that only the owner sees). Loaded by lair.js the first time the Gallery opens. PC side: lair-server photos.js
// (/api/photos/list and /months take ?kind= ?dir= ?view=hidden, /api/photos/folders). An older PC ignores them.
let D; let level = 'all'; let size = 50; let cardsToken = 0; let years = []; let months = []; let scrubKey = ''; let folder = { dir: '', hidden: false }; let shownYear = '';

const KINDS = [['', 'All'], ['photo', 'Photos'], ['video', 'Videos'], ['shot', 'Screenshots']];
const TOP = { Backups: 'Phone backups' };
const nice = (dir) => dir.split('/').slice(dir.startsWith('Photos/') ? 1 : 0).map((x) => TOP[x] || x);
const n = (x) => Number(x || 0).toLocaleString('en-GB');

export function init(deps) {
  D = deps;
  const box = D.$('photos-filters');
  box.innerHTML = KINDS.map(([k, label]) => `<button class="pill-btn${k === D.ph.kind ? ' on' : ''}" data-kind="${k}">${label}</button>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b || b.dataset.kind === D.ph.kind) return;
    D.ph.kind = b.dataset.kind;
    box.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('on', x === b));
    if (D.ph.cards) drawCards(); else { D.setFrom(''); D.reload(); }
    window.scrollTo(0, 0);
  });
  initZoom(box);
  const row = D.$('ph-years');
  row.addEventListener('click', (e) => {
    const b = e.target.closest('[data-y]'); if (!b) return;
    const y = b.dataset.y; const first = months.find((m) => m.ym.startsWith(y)); if (!first) return;
    markYear(y, true);
    if (D.ph.cards) { document.getElementById(`phy-${y}`)?.scrollIntoView({ block: 'start' }); return; }
    D.setFrom(first.ym === months[0].ym ? '' : first.ym); D.reload(); window.scrollTo(0, 0);
  });
  // the chip follows the year at the top of the screen while scrolling (looked up once per frame at most)
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking || row.hidden || !row.offsetParent) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; const y = yearOnScreen(); if (y) markYear(y); });
  }, { passive: true });
}

// ---------- the year chips (15 Dec 2026) ----------
// The years with photos, newest first, in a row under the filters; a tap goes to that year (the Library starts at its
// newest month; in Months it scrolls to the year). Asked for again only when what is shown changes (filter, folder,
// Hidden), never while scrolling. Hidden in Years, where every card is a year already.
function markYear(y, byHand = false) {
  if (!y || (y === shownYear && !byHand)) return;
  shownYear = y;
  const row = D.$('ph-years'); let on = null;
  row.querySelectorAll('[data-y]').forEach((b) => { const is = b.dataset.y === y; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); if (is) on = b; });
  if (!on) return;
  const l = on.offsetLeft; const r = l + on.offsetWidth; // keep the chip in sight without moving the page
  if (l < row.scrollLeft || r > row.scrollLeft + row.clientWidth) row.scrollTo({ left: Math.max(0, l - 24), behavior: byHand ? 'smooth' : 'auto' });
}
function yearOnScreen() {
  const line = 150;
  const heads = D.ph.cards ? [...document.querySelectorAll('#ph-levels .phc-y')] : [...document.querySelectorAll('#photos-grid .ph-grid[data-month]')];
  let y = '';
  for (const el of heads) { if (el.getBoundingClientRect().top > line) break; y = (D.ph.cards ? el.id.replace('phy-', '') : el.dataset.month).slice(0, 4); }
  if (!y && heads[0]) y = (D.ph.cards ? heads[0].id.replace('phy-', '') : heads[0].dataset.month).slice(0, 4);
  return /^\d{4}$/.test(y) ? y : '';
}
export async function scrub(show) {
  const s = D.$('ph-years');
  if (!show) { s.hidden = true; scrubKey = ''; return; }
  const q = D.query(); const key = q.toString();
  if (key !== scrubKey) {
    scrubKey = key;
    try { months = (await D.api(`/api/photos/months?${q}`)).months || []; } catch { if (key === scrubKey) { scrubKey = ''; months = []; s.hidden = true; } return; } // asked again next time
    if (key !== scrubKey) return;
    years = [...new Set(months.map((m) => m.ym.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))];
    s.innerHTML = years.map((y) => `<button type="button" class="pill-btn" data-y="${y}" aria-pressed="false">${y}</button>`).join('');
    shownYear = '';
  }
  s.hidden = years.length < 2 || level === 'years';
  const from = D.from(); markYear((from || months[0]?.ym || '').slice(0, 4), true);
}

// ---------- zoom: Years, Months, Days, All (13 Dec 2026) ----------
// Years and Months are big cards (a picture, the name, how many) drawn from /api/photos/months, which gives each month a
// cover since that day (an older PC gives none: the cards are plain). Days and All are the grid itself: a heading per
// day or per month, and four tile sizes. − and + (also a pinch, or Ctrl + the wheel) walk through all of it in one line:
// Years · Months · All tiny ... All large.
// The size slider (16 Dec 2026): between − and +, it sets the picture size
// smoothly, 0 (10 across on a phone, about 48px on a computer) to 100 (2 across on a phone, about 340px). The size is kept
// per device (`lair.gal.size`); − / + and a pinch jump between five stops on it. Dragging it from Years or Months opens All.
const LEVELS_Z = [['years', 'Years'], ['months', 'Months'], ['days', 'Days'], ['all', 'All']];
const STOPS = [0, 25, 50, 75, 100];
const monthOf = (ym, month = 'long') => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)).toLocaleDateString('en-GB', { month, timeZone: 'UTC' });
// the picture size in px for a slider value: phones by how many fit across, bigger screens by a fixed range
function tilePx(v) {
  const phone = window.innerWidth < 760; const gap = phone ? 2 : 4;
  // on phones the grid runs 12px past each side of the page (.ph-grid margin)
  const g = D.$('photos-grid'); const w = g.querySelector('.ph-grid')?.clientWidth || (g.clientWidth ? g.clientWidth + (phone ? 24 : 0) : window.innerWidth);
  const lo = phone ? (w - 9 * gap) / 10 - 0.5 : 48; const hi = phone ? (w - gap) / 2 - 0.5 : 340;
  return lo * (hi / lo) ** (v / 100);
}
function paintSize() {
  const g = D.$('photos-grid'); const px = tilePx(size); const phone = window.innerWidth < 760;
  g.style.setProperty('--ph-tile', `${px.toFixed(1)}px`);
  g.style.setProperty('--ph-gap', `${phone ? (px < 50 ? 1 : 2) : px < 70 ? 2 : px < 110 ? 3 : 4}px`);
  // badges and headings follow the size (z0 large ... z3 tiny, as before the slider)
  const z = px >= 150 ? 0 : px >= 90 ? 1 : px >= 56 ? 2 : 3;
  g.classList.remove('z0', 'z1', 'z2', 'z3'); g.classList.add(`z${z}`);
  const r = document.querySelector('#ph-zoom .ph-size');
  if (r) { r.value = String(size); r.style.setProperty('--p', `calc(9px + (100% - 18px) * ${size / 100})`); r.setAttribute('aria-valuetext', `${Math.round(size)}%`); }
}
function paintZoom() {
  document.querySelectorAll('#ph-zoom [data-level]').forEach((b) => { const on = b.dataset.level === level; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const g = D.$('photos-grid'); g.classList.add('sized'); g.classList.toggle('days', level === 'days');
  paintSize();
  const out = document.querySelector('#ph-zoom [data-z="-1"]'); const inn = document.querySelector('#ph-zoom [data-z="1"]');
  if (out) out.disabled = level === 'years'; if (inn) inn.disabled = !D.ph.cards && size >= 100;
  document.querySelector('#ph-zoom .ph-size')?.classList.toggle('dim', D.ph.cards);
}
// a new size, with the photo at the top of the screen kept where it is while the tiles change
function resize(v) {
  const mark = [...document.querySelectorAll('#photos-grid .ph')].find((t) => t.getBoundingClientRect().bottom > 120); const was = mark?.getBoundingClientRect().top;
  size = Math.max(0, Math.min(100, v)); paintZoom();
  if (mark) window.scrollBy(0, mark.getBoundingClientRect().top - was);
}
// back to the plain Library without loading anything (another section, a folder)
export function reset() {
  if (!D) return;
  level = 'all'; D.ph.zoom = 'all'; D.ph.cards = false; cardsToken++;
  D.$('ph-levels').hidden = true; D.$('ph-levels').innerHTML = '';
  paintZoom();
}
const again = (el) => { el.classList.remove('zin'); void el.offsetWidth; el.classList.add('zin'); };
export function setLevel(l, from = '', year = '') {
  level = l; D.ph.zoom = l; D.ph.cards = l === 'years' || l === 'months';
  const grid = D.$('photos-grid'); const box = D.$('ph-levels');
  grid.hidden = D.ph.cards; box.hidden = !D.ph.cards;
  D.$('photos-jump').hidden = D.ph.cards; if (!D.isPerson()) D.$('photos-select').hidden = D.ph.cards;
  paintZoom();
  if (D.ph.cards) { D.cancelSelect(); D.$('photos-foot').hidden = true; again(box); drawCards(year); }
  else { cardsToken++; D.setFrom(from); again(grid); D.reload(); window.scrollTo(0, 0); }
}
// a picture from the PC: over home Wi-Fi when at home (lair.js picUrl), else through the internet
const gPic = (u) => (D.pic ? D.pic(u) : D.PC + u);
async function drawCards(year = '') {
  const box = D.$('ph-levels'); const mine = ++cardsToken;
  if (!box.innerHTML) box.innerHTML = '<p class="ph-empty">Loading…</p>';
  await scrub(true);
  if (mine !== cardsToken || !D.ph.cards) return;
  D.$('ph-years').hidden = level === 'years' || years.length < 2;
  const ms = months.filter((m) => /^\d{4}-\d{2}$/.test(m.ym));
  if (!ms.length) { box.innerHTML = '<p class="ph-empty">Nothing here.</p>'; return; }
  const pic = (m, big) => (m && (m.big || m.cover) ? `<img src="${D.esc(gPic((big ? m.big : m.cover) || m.cover || m.big))}" alt="" loading="lazy" decoding="async">` : '');
  const byYear = new Map(); for (const m of ms) { const y = m.ym.slice(0, 4); (byYear.get(y) || byYear.set(y, []).get(y)).push(m); }
  if (level === 'years') {
    box.innerHTML = `<div class="phc-grid phc-years">${[...byYear].map(([y, list]) => `<button class="phc" data-year="${y}" aria-label="${y}, ${n(list.reduce((a, m) => a + m.n, 0))} items">${D.icon('photos')}${pic(list.find((m) => m.big || m.cover), true)}<span class="phc-t">${y}</span><span class="phc-n">${n(list.reduce((a, m) => a + m.n, 0))}</span></button>`).join('')}</div>`;
  } else {
    box.innerHTML = [...byYear].map(([y, list]) => `<h2 class="ph-month phc-y" id="phy-${y}">${y}<small>${n(list.reduce((a, m) => a + m.n, 0))}</small></h2><div class="phc-grid phc-months">${list.map((m) => `<button class="phc" data-ym="${m.ym}" aria-label="${monthOf(m.ym)} ${y}, ${n(m.n)} items">${D.icon('photos')}${pic(m)}<span class="phc-t">${monthOf(m.ym)}</span><span class="phc-n">${n(m.n)}</span></button>`).join('')}</div>`).join('');
  }
  const at = year && document.getElementById(`phy-${year}`);
  if (at) at.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0);
}
// one step closer (+1) or further away (−1)
function step(dir) {
  if (level === 'years') { if (dir > 0) setLevel('months'); return; }
  if (level === 'months') { if (dir > 0) { size = 0; keep(); setLevel('all'); } else setLevel('years'); return; }
  const next = dir > 0 ? STOPS.find((s) => s > size + 1) : [...STOPS].reverse().find((s) => s < size - 1);
  if (next === undefined) {
    if (dir > 0) return;
    const top = [...document.querySelectorAll('#photos-grid .ph-grid')].find((g) => g.getBoundingClientRect().bottom > 140); setLevel('months', '', (top?.dataset.month || '').slice(0, 4)); return;
  }
  resize(next); keep();
}
const keep = () => { try { localStorage.setItem('lair.gal.size', String(Math.round(size))); } catch { /* private mode */ } };
function initZoom(box) {
  // the size kept on this device; before the slider it was one of four steps (lair.gal.z: 0 large ... 3 tiny)
  const kept = localStorage.getItem('lair.gal.size'); const old = localStorage.getItem('lair.gal.z');
  if (kept !== null && Number.isFinite(Number(kept))) size = Math.max(0, Math.min(100, Number(kept)));
  else if (old !== null && [0, 1, 2, 3].includes(Number(old))) size = [75, 50, 25, 0][Number(old)];
  const z = document.createElement('span'); z.className = 'ph-zoom'; z.id = 'ph-zoom';
  z.innerHTML = `${LEVELS_Z.map(([k, label]) => `<button class="pill-btn" data-level="${k}">${label}</button>`).join('')}<span class="ph-sz"><button class="pill-btn ph-zb" data-z="-1" aria-label="Zoom out" title="Zoom out">−</button><input class="ph-size" type="range" min="0" max="100" step="1" value="${size}" aria-label="Picture size" title="Picture size"><button class="pill-btn ph-zb" data-z="1" aria-label="Zoom in" title="Zoom in">+</button></span>`;
  box.appendChild(z);
  z.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.z) step(Number(b.dataset.z)); else if (b.dataset.level !== level) setLevel(b.dataset.level);
  });
  // the slider: drawn once a frame while it moves, kept when let go
  const r = z.querySelector('.ph-size'); let want = null;
  r.addEventListener('input', () => {
    if (D.ph.cards) { size = Number(r.value); setLevel('all'); return; }
    const first = want === null; want = Number(r.value);
    if (first) requestAnimationFrame(() => { const v = want; want = null; resize(v); });
  });
  r.addEventListener('change', () => { size = Number(r.value); keep(); });
  // phones turned sideways: the same slider place, the new width
  let rz = 0; window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!D.ph.cards) paintSize(); }); });
  D.$('ph-levels').addEventListener('click', (e) => {
    const b = e.target.closest('.phc'); if (!b) return;
    if (b.dataset.year) setLevel('months', '', b.dataset.year);
    else setLevel('days', b.dataset.ym === months[0]?.ym ? '' : b.dataset.ym);
  });
  // A pinch (two fingers) or Ctrl + the wheel (a trackpad pinch on a computer) zooms the Gallery, not the page.
  // Since 24 Dec 2026 the photos follow the fingers: while they move the grid is only stretched (no new layout), from
  // the spot between the fingers; each time it has grown or shrunk by about a quarter the tiles are laid out again at
  // that size with the photo under the fingers kept under them, and once more when the fingers lift. Pinching in past
  // the smallest size goes on to Months. On the Years and Months cards a pinch still moves a whole step.
  let d0 = 0; let last = 0; let pz = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const grid = D.$('photos-grid');
  const span = () => { const phone = window.innerWidth < 760; const w = grid.querySelector('.ph-grid')?.clientWidth || window.innerWidth; const gap = phone ? 2 : 4; return Math.log(phone ? ((w - gap) / 2 - 0.5) / ((w - 9 * gap) / 10 - 0.5) : 340 / 48); };
  // the tiles at a new size, with the photo that was under (x, y) still under it
  const settle = (v, x, y) => {
    const el = document.elementFromPoint(x, y)?.closest?.('#photos-grid .ph'); const r = el?.getBoundingClientRect(); const part = r ? (y - r.top) / (r.height || 1) : 0;
    grid.style.transform = ''; grid.style.transformOrigin = '';
    size = Math.max(0, Math.min(100, v)); paintZoom();
    if (el) { const n = el.getBoundingClientRect(); window.scrollBy(0, n.top + part * n.height - y); }
  };
  const pinchEnd = () => { if (!pz) return; const p = pz; pz = null; grid.style.transition = ''; settle(p.v, p.x, p.y); keep(); };
  for (const el of [grid, D.$('ph-levels')]) {
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2) return;
      d0 = dist(e.touches);
      if (el === grid && !D.ph.cards) pz = { base: size, v: size, k: span(), x: (e.touches[0].clientX + e.touches[1].clientX) / 2, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 };
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !d0) return;
      e.preventDefault();
      const r = dist(e.touches) / d0;
      if (pz && el === grid) {
        const want = pz.base + (100 * Math.log(r)) / pz.k;
        if (want < -22 && Date.now() - last > 320) { last = Date.now(); pz = null; d0 = 0; grid.style.transform = ''; grid.style.transformOrigin = ''; D.haptic?.('pick'); size = 0; keep(); step(-1); return; }   // past the smallest: Months
        pz.v = Math.max(0, Math.min(100, want));
        const over = want - pz.v;                                        // pulled past an end: it gives a little
        const s = Math.exp(((pz.v - size + over * 0.25) / 100) * pz.k);
        const g = grid.getBoundingClientRect();
        grid.style.transformOrigin = `${(pz.x - g.left).toFixed(0)}px ${(pz.y - g.top).toFixed(0)}px`;
        grid.style.transform = Math.abs(s - 1) < 0.004 ? '' : `scale(${s.toFixed(4)})`;
        if ((s > 1.26 || s < 0.8) && !over) { settle(pz.v, pz.x, pz.y); D.haptic?.('pick'); }
        return;
      }
      if (Date.now() - last < 320) return;
      if (r > 1.3) { last = Date.now(); d0 = dist(e.touches); step(1); } else if (r < 0.77) { last = Date.now(); d0 = dist(e.touches); step(-1); }
    }, { passive: false });
    el.addEventListener('touchend', () => { d0 = 0; pinchEnd(); }, { passive: true });
    el.addEventListener('touchcancel', () => { d0 = 0; pinchEnd(); }, { passive: true });
    el.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (Date.now() - last < 260) return; last = Date.now(); step(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  }
  paintZoom();
}

// ---------- Folders ----------
export async function openFolder(dir, hidden = false) {
  folder = { dir, hidden };
  reset();
  const box = D.$('photos-folders');
  const inside = !!dir || hidden;
  D.ph.dir = dir; D.ph.hidden = hidden; D.setFrom('');
  D.$('photos-grid').hidden = !inside; D.$('photos-filters').hidden = !inside; D.$('photos-jump').hidden = !inside;
  if (!D.isPerson()) D.$('photos-select').hidden = !inside;
  if (inside) D.reload(); else { D.clear(); scrub(false); }
  if (!box.innerHTML) box.innerHTML = '<p class="ph-empty">Loading…</p>';
  let data = { folders: [], parent: '', hidden: null };
  if (!hidden) {
    try { data = await D.api(`/api/photos/folders?dir=${encodeURIComponent(dir)}`); }
    catch (e) {
      if (folder.dir !== dir) return;
      box.innerHTML = `<p class="ph-empty">${D.esc(e.offline ? 'Your PC is asleep. Photos come back when it is on.' : e.status === 404 ? 'Folders arrive with the next update of your PC.' : e.message)}</p>`; return;
    }
  }
  if (folder.dir !== dir || folder.hidden !== hidden) return;
  const parts = hidden ? ['Hidden'] : nice(dir);
  const head = inside ? `<div class="pf-head"><button class="round" id="pf-back" aria-label="Back">${D.icon('back')}</button><span class="pf-crumb">${parts.map((p, i) => `<span${i === parts.length - 1 ? ' class="here"' : ''}>${D.esc(p)}</span>`).join('<i>›</i>')}</span>${!D.isPerson() && dir && !hidden ? `<button class="pill-btn" id="pf-share">${D.icon('face')}Sharing</button>` : ''}</div>${hidden ? '<p class="soft pf-note">Only you see these. They stay out of the Library, On this day and every shared folder.</p>' : ''}` : '';
  const card = (f) => `<button class="pf" data-dir="${D.esc(f.path)}"><span class="pf-art">${D.icon('folder')}${f.cover ? `<img src="${D.esc(gPic(f.cover))}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="pf-name">${D.esc(f.name)}</span><span class="pf-count">${n(f.count)}</span></button>`;
  const hid = data.hidden && !dir ? `<button class="pf pf-hidden" data-hidden="1"><span class="pf-art">${D.icon('eye')}</span><span class="pf-name">Hidden</span><span class="pf-count">${n(data.hidden.count)}</span></button>` : '';
  box.innerHTML = head + (data.folders.length || hid ? `<div class="pf-grid">${data.folders.map(card).join('')}${hid}</div>` : inside ? '' : '<p class="ph-empty">No folders yet.</p>');
  box.querySelector('#pf-back')?.addEventListener('click', () => openFolder(hidden ? '' : data.parent));
  box.querySelector('#pf-share')?.addEventListener('click', () => shareSheet(dir));
  box.querySelectorAll('.pf').forEach((b) => b.addEventListener('click', () => { window.scrollTo(0, 0); b.dataset.hidden ? openFolder('', true) : openFolder(b.dataset.dir); }));
}

// ---------- who sees this folder ----------
// The same shared folders as Settings > People > Share a folder (the helper keeps them, the PC enforces them).
const LEVELS = [['', 'No access'], ['look', 'Look only'], ['add', 'Look and add'], ['edit', 'Full']];
const AREA = { Photos: 'photos', Backups: '' };
async function shareSheet(dir) {
  const body = D.openSheet(`Sharing: ${nice(dir).pop()}`, '<p class="pk-more soft">Loading…</p>');
  let people;
  try { people = (await D.edge('/people')).people || []; }
  catch (e) { body.innerHTML = `<p class="pk-more soft">${D.esc(e.message)}</p>`; return; }
  const low = dir.toLowerCase(); const area = AREA[dir.split('/')[0]];
  const draw = () => {
    if (!people.length) { body.innerHTML = '<p class="sheet-note">Nobody else can sign in yet. Add people in Settings › People, then share folders with them here.</p>'; return; }
    body.innerHTML = `<p class="sheet-note">Who can open <b>${D.esc(nice(dir).join(' › '))}</b> and everything inside it.</p><div class="sheet-group">${people.map((p, i) => {
      const own = (p.folders || []).find((f) => f.path.toLowerCase() === low);
      const up = (p.folders || []).filter((f) => low.startsWith(`${f.path.toLowerCase()}/`)).sort((a, b) => b.path.length - a.path.length)[0];
      const all = area && (p.areas || []).includes(area);
      const why = own ? '' : up ? `Through ${nice(up.path).join(' › ')}: ${LEVELS.find((l) => l[0] === up.can)?.[1] || 'Look only'}` : all ? 'Sees all of Photos (look only)' : '';
      return `<div class="sheet-row"><span class="grow"><b>${D.esc(p.name)}</b>${why ? `<br><span class="soft">${D.esc(why)}</span>` : ''}</span><select data-i="${i}" aria-label="What ${D.esc(p.name)} can do here">${LEVELS.map(([v, label]) => `<option value="${v}"${(own ? own.can : '') === v ? ' selected' : ''}>${v ? label : own || !(up || all) ? label : 'As above'}</option>`).join('')}</select></div>`;
    }).join('')}</div><p class="sheet-note">A change reaches them within 5 minutes. To let someone see only some folders, switch off Photos for them in Settings › People and share the folders here. Hidden is never shared.</p>`;
    body.querySelectorAll('select').forEach((sel) => sel.addEventListener('change', async () => {
      const p = people[Number(sel.dataset.i)];
      const folders = (p.folders || []).filter((f) => f.path.toLowerCase() !== low);
      if (sel.value) folders.push({ path: dir, can: sel.value });
      sel.disabled = true;
      try {
        await D.edge(`/people/${encodeURIComponent(p.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: p.name, areas: p.areas || [], folders, extras: p.extras || [], legacy: p.legacy || null }) });
        p.folders = folders; D.showToast(sel.value ? `Shared with ${p.name}` : `${p.name} no longer has this folder`, 'success');
      } catch (e) { D.showToast(e.message, 'error'); }
      draw();
    }));
  };
  draw();
}
