// Small things for the desk, owner only: Calendar, Journal, Whiteboard, Wishlist.
// Loaded by lair.js. Calendar, Journal and Wishlist are kept in the always-on helper, so they work with the PC off.
// The Whiteboard's drawing stays on this device until he saves it as a picture (to the PC, or to the device).
let D; // what lair.js hands over

const pad = (n) => String(n).padStart(2, '0');
const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (s, n) => { const t = utc(s); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((utc(a) - utc(b)) / 864e5);
const fmt = (s, opts) => utc(s).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
const today = () => D.dayKey(Date.now());
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const monthTitle = (ym) => fmt(`${ym}-01`, { month: 'long', year: 'numeric' });
const stepMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7); };
const rel = (day) => { const n = diffDays(day, today()); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? fmt(day, { weekday: 'long' }) : fmt(day, { weekday: 'short', day: 'numeric', month: 'short' }); };

export function init(deps) {
  D = deps;
  events = clean(D.store.get(CAL_CACHE));
  wishes = cleanWish(D.store.get(WISH_CACHE));
  paintHome();
  loadCal().then(paintHome).catch(() => {});
  loadWish().then(paintHome).catch(() => {});
}
const bound = {};
const askedDay = {}; // a day Search asked for: the next time that view is shown, it opens there
export function wantDay(view, day) { if (isDay(day)) askedDay[view] = day; }
export function show(view) {
  const first = !bound[view]; bound[view] = true;
  if (view === 'calendar') showCalendar(first);
  if (view === 'journal') showJournal(first);
  if (view === 'board') showBoard(first);
  if (view === 'wishlist') showWishlist(first);
  const day = askedDay[view]; delete askedDay[view];
  if (day && view === 'calendar') { calSel = day; calYm = day.slice(0, 7); paintCal(); }
  if (day && view === 'journal' && day <= today()) openDay(day);
}

// ================= Calendar =================
// One list in the helper: { items: [{ id, title, date, time, every: '' | 'week' | 'month' | 'year', bday, note }] }
const CAL_CACHE = 'lair.cal';
const EVERY = { '': "Doesn't repeat", week: 'Every week', month: 'Every month', year: 'Every year', bday: 'Birthday (every year)' };
let events = [];
let calYm = ''; let calSel = '';
const clean = (list) => (Array.isArray(list) ? list.filter((e) => e && typeof e.title === 'string' && isDay(e.date)) : []);
async function loadCal() {
  const d = await D.edge('/data/calendar');
  events = clean(d.value?.items); D.store.set(CAL_CACHE, events);
}
// read the newest list first, so two devices don't overwrite each other
async function changeCal(change) {
  await loadCal();
  events = change(events).slice(0, 500);
  await D.edgeJSON('PUT', '/data/calendar', { value: { items: events } });
  D.store.set(CAL_CACHE, events);
  paintCal(); paintHome();
}
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
function happens(ev, day) {
  if (day < ev.date) return false;
  if (day === ev.date) return true;
  const [y, m, d] = day.split('-').map(Number); const [, em, ed] = ev.date.split('-').map(Number);
  if (ev.every === 'year') return (em === m && ed === d) || (em === 2 && ed === 29 && m === 2 && d === 28 && !leap(y));
  if (ev.every === 'month') return ed === d;
  if (ev.every === 'week') return diffDays(day, ev.date) % 7 === 0;
  return false;
}
// everything on one day: his own entries, then the document dates (Emirates ID, passport…) from Documents
function onDay(day) {
  const mine = events.filter((ev) => happens(ev, day)).sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title))
    .map((ev) => ({ kind: ev.bday ? 'bday' : 'ev', ev, title: ev.title, day }));
  const docs = (D.dates() || []).filter((it) => it.date === day).map((it) => ({ kind: 'doc', title: `${it.label} expires`, day }));
  return [...mine, ...docs];
}
const clock = (t) => { if (!/^\d{2}:\d{2}$/.test(t || '')) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`; };
function detail(o) {
  if (o.kind === 'doc') return 'From Documents';
  const ev = o.ev; const bits = [];
  if (ev.time) bits.push(clock(ev.time));
  if (ev.bday) { const age = Number(o.day.slice(0, 4)) - Number(ev.date.slice(0, 4)); bits.push(age > 0 ? `Birthday, turns ${age}` : 'Birthday'); }
  else if (ev.every) bits.push(EVERY[ev.every]);
  if (ev.note) bits.push(ev.note);
  return bits.join(' · ');
}
const FLAG = { ev: ['blue', 'cal'], bday: ['rose', 'heart'], doc: ['amber', 'doc'] };
const eventRow = (o, when = '') => `<button class="r-row cal-row" ${o.ev ? `data-id="${D.esc(o.ev.id)}"` : 'data-doc="1"'}>
    <span class="r-flag ${FLAG[o.kind][0]}">${D.icon(FLAG[o.kind][1])}</span>
    <span class="r-text"><span class="r-place">${D.esc(o.title)}</span><span class="r-when">${D.esc([when, detail(o)].filter(Boolean).join(' · '))}</span></span>
  </button>`;
function upcoming(days, max) {
  const out = []; let day = today();
  for (let i = 0; i <= days && out.length < max; i++, day = addDays(day, 1)) out.push(...onDay(day));
  return out.slice(0, max);
}
function paintHome() {
  const t = today();
  D.$('leaf-mon').textContent = fmt(t, { month: 'short' });
  D.$('leaf-day').textContent = String(Number(t.slice(8)));
  const next = upcoming(14, 1)[0];
  D.$('cal-sub').textContent = next ? `${rel(next.day)}: ${next.title}` : 'Nothing coming up';
  const want = wanted();
  window.dispatchEvent(new Event('lair-desk'));
  D.$('wl-sub').textContent = want.length ? [things(want.length), wishTotal(want)].filter(Boolean).join(' · ') : 'Things to buy';
}
// The Coming up widget on Home (js/widgets.js): what is next, already worded ("Tomorrow", "Fri 18 Dec")
export function comingUp(days = 60, max = 5) { return upcoming(days, max).map((o) => ({ day: o.day, title: o.title, when: rel(o.day), kind: o.kind })); }
function showCalendar(first) {
  if (first) {
    calSel = today(); calYm = calSel.slice(0, 7);
    D.$('cal-prev').addEventListener('click', () => { calYm = stepMonth(calYm, -1); paintCal(); });
    D.$('cal-next').addEventListener('click', () => { calYm = stepMonth(calYm, 1); paintCal(); });
    D.$('cal-today').addEventListener('click', () => { calSel = today(); calYm = calSel.slice(0, 7); paintCal(); });
    D.$('cal-add').addEventListener('click', () => eventSheet(null, calSel));
    D.$('cal-grid').addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]'); if (!b) return;
      calSel = b.dataset.day; calYm = calSel.slice(0, 7); paintCal();
    });
    for (const id of ['cal-day-list', 'cal-soon']) D.$(id).addEventListener('click', (e) => {
      const b = e.target.closest('.cal-row'); if (!b) return;
      if (b.dataset.doc) return D.openView('documents');
      const ev = events.find((x) => x.id === b.dataset.id); if (ev) eventSheet(ev);
    });
  }
  paintCal();
  loadCal().then(() => { paintCal(); paintHome(); }).catch((e) => { if (!events.length) D.showToast(e.message, 'error'); });
}
function paintCal() {
  if (!bound.calendar) return;
  const t = today();
  D.$('cal-month').textContent = monthTitle(calYm);
  const first = `${calYm}-01`;
  let day = addDays(first, -((utc(first).getUTCDay() + 6) % 7)); // weeks start on Monday
  const last = addDays(stepMonth(calYm, 1) + '-01', -1);
  let html = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span class="cal-wd">${d}</span>`).join('');
  while (day <= last || utc(day).getUTCDay() !== 1) {
    const things = onDay(day);
    const cls = ['cal-day', day.slice(0, 7) !== calYm ? 'out' : '', day === t ? 'today' : '', day === calSel ? 'sel' : ''].filter(Boolean).join(' ');
    const label = fmt(day, { weekday: 'long', day: 'numeric', month: 'long' }) + (things.length ? `, ${things.length} thing${things.length > 1 ? 's' : ''}` : '');
    html += `<button class="${cls}" data-day="${day}" aria-label="${D.esc(label)}"${day === calSel ? ' aria-pressed="true"' : ''}><span class="cal-n">${Number(day.slice(8))}</span><span class="cal-dots">${things.slice(0, 3).map((o) => `<i class="${o.kind}"></i>`).join('')}</span></button>`;
    day = addDays(day, 1);
  }
  D.$('cal-grid').innerHTML = html;
  const sel = onDay(calSel);
  D.$('cal-day-title').textContent = calSel === t ? `Today, ${fmt(calSel, { day: 'numeric', month: 'long' })}` : fmt(calSel, { weekday: 'long', day: 'numeric', month: 'long', ...(calSel.slice(0, 4) !== t.slice(0, 4) ? { year: 'numeric' } : {}) });
  D.$('cal-day-list').innerHTML = sel.length ? sel.map((o) => eventRow(o)).join('') : '<p class="soft pad">Nothing on this day. Press + to add something.</p>';
  const soon = upcoming(60, 8);
  D.$('cal-soon').innerHTML = soon.length ? soon.map((o) => eventRow(o, rel(o.day))).join('') : '<p class="soft pad">Nothing in the next two months.</p>';
}
function eventSheet(existing, day = today()) {
  const it = existing || {};
  const every = it.bday ? 'bday' : it.every || '';
  const body = D.openSheet(existing ? 'Change this' : 'Add to the calendar', `
    <label class="field"><span>What</span><input id="ev-title" type="text" maxlength="80" placeholder="Dentist, Sara's birthday…" value="${D.esc(it.title || '')}"></label>
    <div class="ev-two">
      <label class="field"><span>Date</span><input id="ev-date" type="date" value="${D.esc(it.date || day)}"></label>
      <label class="field"><span>Time (if any)</span><input id="ev-time" type="time" value="${D.esc(it.time || '')}"></label>
    </div>
    <label class="field"><span>Repeats</span><select id="ev-every">${Object.entries(EVERY).map(([k, v]) => `<option value="${k}"${k === every ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="field"><span>Note (if any)</span><input id="ev-note" type="text" maxlength="200" value="${D.esc(it.note || '')}"></label>
    <p class="soft ev-hint" id="ev-hint" hidden>For a birthday, pick the day they were born and the calendar shows their age each year.</p>
    <button class="btn btn-primary btn-block" id="ev-save">Save</button>
    ${existing ? '<button class="btn btn-block danger-text" id="ev-del">Remove</button>' : ''}`);
  const q = (id) => body.querySelector(`#${id}`);
  const hint = () => { q('ev-hint').hidden = q('ev-every').value !== 'bday'; };
  q('ev-every').addEventListener('change', hint); hint();
  if (!existing) setTimeout(() => q('ev-title').focus(), 80);
  q('ev-save').addEventListener('click', async (e) => {
    const title = q('ev-title').value.trim(); const date = q('ev-date').value; const rep = q('ev-every').value;
    if (!title) return D.showToast('Say what it is.', 'error');
    if (!isDay(date) || +date.slice(0, 4) < 1900 || +date.slice(0, 4) > 2100) return D.showToast('Pick the date.', 'error');
    const ev = { id: it.id || D.newId().slice(0, 12), title, date, time: rep === 'bday' ? '' : q('ev-time').value || '', every: rep === 'bday' ? 'year' : rep, note: q('ev-note').value.trim() };
    if (rep === 'bday') ev.bday = 1;
    e.currentTarget.disabled = true;
    try {
      await changeCal((list) => (existing ? list.map((x) => (x.id === ev.id ? ev : x)) : [...list, ev]));
      // show the day it lands on: for a birthday from years ago, this year's
      calSel = ev.every && date < today() ? calSel : date; calYm = calSel.slice(0, 7); paintCal();
      D.closeSheet(); D.showToast('Saved', 'success');
    } catch (err) { e.currentTarget.disabled = false; D.showToast(err.message, 'error'); }
  });
  q('ev-del')?.addEventListener('click', async () => {
    if (!(await D.showConfirm(`Remove ${existing.title}?`, existing.every ? 'It goes from every day it repeats on.' : 'It goes from the calendar on all your devices.', 'Remove'))) return;
    try { await changeCal((list) => list.filter((x) => x.id !== existing.id)); D.closeSheet(); } catch (err) { D.showToast(err.message, 'error'); }
  });
}

// ================= Journal =================
// One entry a day. Kept by month in the helper: journal-YYYY-MM = { days: { 'YYYY-MM-DD': { text, at, photo } } }.
// One small photo a day, kept beside it (/journal/photo/<day>), fetched only when that day is opened.
// What he typed and has not saved yet, on this device, one per day (Dec 2026: there was one slot, so typing on another
// day lost the first day's unsaved words). The old single slot is read once and moved over.
const DRAFT = 'lair.journal.drafts';
function drafts() {
  const all = D.store.get(DRAFT) || {};
  const old = D.store.get('lair.journal.draft');
  if (old?.day && old.text && !all[old.day]) { all[old.day] = old.text; D.store.set(DRAFT, all); }
  if (old) D.store.del('lair.journal.draft');
  return all;
}
const draftOf = (day) => drafts()[day] || '';
function setDraft(day, text) { const all = drafts(); if (text) all[day] = text; else delete all[day]; D.store.set(DRAFT, all); }
const jrMonths = new Map(); // ym -> { days }
let jrDay = ''; let jrYm = ''; let jrKnown = [];
let jrPic = { blob: null, gone: false, url: '' }; // a new photo waiting for Save, or the saved one taken off
const jrUrls = new Map(); // `${day}:${version}` -> a link to the photo on this device
async function jrMonth(ym, fresh = false) {
  if (!fresh && jrMonths.has(ym)) return jrMonths.get(ym);
  const d = await D.edge(`/data/journal-${ym}`);
  const v = { days: d.value?.days && typeof d.value.days === 'object' ? d.value.days : {} };
  jrMonths.set(ym, v); return v;
}
async function jrPhotoUrl(day, version) {
  const key = `${day}:${version}`;
  if (jrUrls.has(key)) return jrUrls.get(key);
  const r = await D.fetchWithAuth(`${D.EDGE}/journal/photo/${day}`);
  if (!r.ok) throw new Error('The photo could not be opened.');
  const url = URL.createObjectURL(await r.blob()); jrUrls.set(key, url); return url;
}
function showJournal(first) {
  if (first) {
    D.$('jr-date').addEventListener('change', (e) => { const v = e.target.value; if (isDay(v) && v <= today()) openDay(v); else { e.target.value = jrDay; D.showToast('The journal is for today and days gone by.'); } });
    D.$('jr-today').addEventListener('click', () => openDay(today()));
    D.$('jr-text').addEventListener('input', () => { setDraft(jrDay, D.$('jr-text').value); jrNote('Not saved yet'); });
    D.$('jr-save').addEventListener('click', saveDay);
    D.$('jr-addpic').addEventListener('click', () => D.$('jr-file').click());
    D.$('jr-file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const blob = await shrink(f); if (jrPic.url) URL.revokeObjectURL(jrPic.url); jrPic = { blob, gone: false, url: URL.createObjectURL(blob) }; paintPic(jrPic.url); jrNote('Not saved yet'); }
      catch (err) { D.showToast(err.message, 'error'); }
    });
    D.$('jr-droppic').addEventListener('click', () => { if (jrPic.url) URL.revokeObjectURL(jrPic.url); jrPic = { blob: null, gone: true, url: '' }; paintPic(''); jrNote('Not saved yet'); });
    D.$('jr-months').addEventListener('change', (e) => { jrYm = e.target.value; paintList(); });
    D.$('jr-list').addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) { openDay(b.dataset.day); window.scrollTo({ top: 0 }); } });
    jrYm = today().slice(0, 7);
    openDay(today());
    D.edge('/journal/months').then((d) => { jrKnown = Array.isArray(d.months) ? d.months : []; paintMonths(); }).catch(() => {});
    return;
  }
  if (jrDay !== today() && !D.$('jr-text').value.trim()) openDay(today()); // a new day since it was last open
}
const jrNote = (t) => { D.$('jr-note').textContent = t; };
function paintPic(url) {
  D.$('jr-pic').hidden = !url;
  if (url) D.$('jr-img').src = url; else D.$('jr-img').removeAttribute('src');
  D.$('jr-addpic').lastChild.textContent = url ? 'Change photo' : 'Add a photo';
}
async function openDay(day) {
  jrDay = day; const t = today();
  D.$('jr-date').value = day; D.$('jr-date').max = t;
  D.$('jr-day').textContent = day === t ? `Today, ${fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}` : fmt(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  D.$('jr-today').hidden = day === t;
  if (jrPic.url) URL.revokeObjectURL(jrPic.url);
  jrPic = { blob: null, gone: false, url: '' }; paintPic('');
  const ta = D.$('jr-text'); const draft = draftOf(day);
  ta.value = draft; ta.disabled = true; jrNote('Opening…');
  try {
    const m = await jrMonth(day.slice(0, 7));
    if (jrDay !== day) return; // he moved on while it loaded
    const entry = m.days[day];
    const saved = entry?.text || '';
    if (draft && draft !== saved) { ta.value = draft; jrNote('Not saved yet'); }
    else { ta.value = saved; jrNote(entry ? `Saved ${D.ago(entry.at || 0)}` : day === t ? 'Nothing written today yet' : 'Nothing written on this day'); }
    if (entry?.photo) jrPhotoUrl(day, entry.photo).then((url) => { if (jrDay === day && !jrPic.blob && !jrPic.gone) paintPic(url); }).catch(() => {});
  } catch (e) { if (jrDay === day) jrNote(e.message); }
  finally { if (jrDay === day) ta.disabled = false; }
  if (day.slice(0, 7) !== jrYm) { jrYm = day.slice(0, 7); paintMonths(); } else paintList();
}
async function saveDay() {
  const day = jrDay; const ym = day.slice(0, 7); const btn = D.$('jr-save');
  const text = D.$('jr-text').value.trim().slice(0, 6000);
  btn.disabled = true;
  try {
    const m = await jrMonth(ym, true);
    const had = m.days[day];
    const pic = jrPic.blob ? Date.now() : had?.photo && !jrPic.gone ? had.photo : 0;
    if (!text && !pic) {
      if (!had) { D.showToast('Write something first.'); return; }
      if (!(await D.showConfirm('Remove this entry?', `${fmt(day, { day: 'numeric', month: 'long', year: 'numeric' })} will be empty again.`, 'Remove'))) return;
      delete m.days[day];
    } else m.days[day] = { text, at: Date.now(), ...(pic ? { photo: pic } : {}) };
    if (jrPic.blob) await D.edge(`/journal/photo/${day}`, { method: 'POST', headers: { 'Content-Type': jrPic.blob.type }, body: jrPic.blob });
    else if (had?.photo && !pic) await D.edge(`/journal/photo/${day}`, { method: 'DELETE' });
    await D.edgeJSON('PUT', `/data/journal-${ym}`, { value: { days: m.days } });
    if (jrPic.blob) { jrUrls.set(`${day}:${pic}`, jrPic.url); jrPic = { blob: null, gone: false, url: '' }; }
    setDraft(day, '');
    if (m.days[day] && !jrKnown.includes(ym)) jrKnown.push(ym);
    jrNote(m.days[day] ? 'Saved just now' : 'Removed'); D.showToast(m.days[day] ? 'Saved' : 'Removed', 'success');
    paintMonths();
  } catch (e) { D.showToast(e.offline ? 'No internet. Your words are kept on this device; press Save again later.' : e.message, 'error'); }
  finally { btn.disabled = false; }
}
function paintMonths() {
  const all = [...new Set([...jrKnown, today().slice(0, 7), jrYm])].sort().reverse();
  D.$('jr-months').innerHTML = all.map((ym) => `<option value="${ym}"${ym === jrYm ? ' selected' : ''}>${monthTitle(ym)}</option>`).join('');
  paintList();
}
async function paintList() {
  const ym = jrYm; const box = D.$('jr-list');
  try {
    const m = await jrMonth(ym);
    if (ym !== jrYm) return;
    const days = Object.keys(m.days).filter(isDay).sort().reverse();
    box.innerHTML = days.length ? days.map((day) => { const en = m.days[day]; return `<button class="card jr-entry${day === jrDay ? ' on' : ''}" data-day="${day}">
        <span class="jr-when"><b>${Number(day.slice(8))}</b>${fmt(day, { weekday: 'short' })}</span>
        <span class="jr-words">${en.text ? D.esc(en.text.length > 400 ? `${en.text.slice(0, 400)}…` : en.text) : '<i class="soft">A photo</i>'}</span>
        ${en.photo ? `<span class="jr-haspic" aria-label="Has a photo">${D.icon('image')}</span>` : ''}</button>`; }).join('')
      : `<p class="empty">Nothing written in ${monthTitle(ym)}.</p>`;
  } catch (e) { if (ym === jrYm) box.innerHTML = `<p class="empty">${D.esc(e.message)}</p>`; }
}
// a photo small enough for the helper (under 550 KB)
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!img) throw new Error("That isn't a photo this browser can read.");
  for (const [side, q] of [[1280, 0.8], [1000, 0.76], [800, 0.7], [640, 0.6]]) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size < 550_000) { img.close?.(); return blob; }
  }
  img.close?.();
  throw new Error('That photo is too big for the journal.');
}

// ================= Wishlist =================
// One list in the helper: { items: [{ id, name, price, cur, link, note, added, got }] }; got = when he bought it (0 while he still wants it)
const WISH_CACHE = 'lair.wish';
const CURS = ['AED', 'USD', 'EUR', 'GBP', 'SAR'];
let wishes = [];
const cleanWish = (list) => (Array.isArray(list) ? list.filter((w) => w && typeof w.name === 'string' && w.name && typeof w.id === 'string') : []);
async function loadWish() {
  const d = await D.edge('/data/wishlist');
  wishes = cleanWish(d.value?.items); D.store.set(WISH_CACHE, wishes);
}
async function changeWish(change) {
  await loadWish();
  wishes = change(wishes).slice(0, 300);
  await D.edgeJSON('PUT', '/data/wishlist', { value: { items: wishes } });
  D.store.set(WISH_CACHE, wishes);
  paintWish(); paintHome();
}
const money = (n, cur) => `${cur} ${Number(n).toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;
function wishTotal(list) {
  const by = {};
  for (const w of list) if (w.price > 0) by[w.cur || 'AED'] = (by[w.cur || 'AED'] || 0) + w.price;
  return Object.entries(by).map(([c, n]) => money(n, c)).join(' + ');
}
const things = (n) => `${n} thing${n === 1 ? '' : 's'}`;
// only ordinary web links are ever made clickable
function webLink(s) {
  let t = String(s || '').trim(); if (!t) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
  try { const u = new URL(t); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : ''; } catch { return ''; }
}
const wanted = () => wishes.filter((w) => !w.got).sort((a, b) => (b.added || 0) - (a.added || 0));
const bought = () => wishes.filter((w) => w.got).sort((a, b) => b.got - a.got);
function wishRow(w) {
  const link = webLink(w.link);
  const sub = [w.price > 0 ? money(w.price, w.cur || 'AED') : '', w.got ? `Got it ${D.ago(w.got)}` : '', w.note].filter(Boolean).join(' · ');
  return `<div class="r-row wl-row${w.got ? ' got' : ''}" data-id="${D.esc(w.id)}">
    <button class="wl-tick" data-tick aria-pressed="${w.got ? 'true' : 'false'}" aria-label="${w.got ? 'Put back on the list' : 'Got it'}: ${D.esc(w.name)}">${D.icon('check')}</button>
    <button class="wl-main" data-open><span class="r-text"><span class="r-place">${D.esc(w.name)}</span>${sub ? `<span class="r-when">${D.esc(sub)}</span>` : ''}</span></button>
    ${link ? `<a class="round wl-link" href="${D.esc(link)}" target="_blank" rel="noopener noreferrer" aria-label="Open the link for ${D.esc(w.name)}">${D.icon('link')}</a>` : ''}
  </div>`;
}
function showWishlist(first) {
  if (first) {
    D.$('wl-add').addEventListener('click', () => wishSheet(null));
    for (const id of ['wl-want', 'wl-got']) D.$(id).addEventListener('click', async (e) => {
      const row = e.target.closest('.wl-row'); if (!row || e.target.closest('a')) return;
      const w = wishes.find((x) => x.id === row.dataset.id); if (!w) return;
      if (e.target.closest('[data-tick]')) {
        try { await changeWish((list) => list.map((x) => (x.id === w.id ? { ...x, got: x.got ? 0 : Date.now() } : x))); if (!w.got) D.showToast('Nice. Moved to Got it.', 'success'); }
        catch (err) { D.showToast(err.message, 'error'); }
      } else if (e.target.closest('[data-open]')) wishSheet(w);
    });
  }
  paintWish();
  loadWish().then(() => { paintWish(); paintHome(); }).catch((e) => { if (!wishes.length) D.showToast(e.message, 'error'); });
}
function paintWish() {
  if (!bound.wishlist) return;
  const want = wanted(); const got = bought(); const sum = wishTotal(want);
  D.$('wl-sum').textContent = want.length ? [things(want.length), sum ? `${sum} in all` : ''].filter(Boolean).join(' · ') : '';
  D.$('wl-want').innerHTML = want.length ? want.map(wishRow).join('') : '<p class="soft pad">Nothing on the list. Press + to add something you want.</p>';
  D.$('wl-got-title').hidden = D.$('wl-got').hidden = !got.length;
  D.$('wl-got').innerHTML = got.map(wishRow).join('');
}
function wishSheet(existing) {
  const it = existing || {};
  const body = D.openSheet(existing ? 'Change this' : 'Add to the wishlist', `
    <label class="field"><span>What</span><input id="wl-name" type="text" maxlength="80" placeholder="Headphones, a book, a jacket…" value="${D.esc(it.name || '')}"></label>
    <div class="ev-two">
      <label class="field"><span>Price (if you know it)</span><input id="wl-price" type="text" inputmode="decimal" maxlength="12" value="${it.price > 0 ? D.esc(it.price) : ''}"></label>
      <label class="field"><span>In</span><select id="wl-cur">${CURS.map((c) => `<option${c === (it.cur || 'AED') ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span>Link to it (if any)</span><input id="wl-link" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="600" placeholder="Paste the page it is on" value="${D.esc(it.link || '')}"></label>
    <label class="field"><span>Note (if any)</span><input id="wl-note" type="text" maxlength="200" placeholder="Size, colour, where to get it…" value="${D.esc(it.note || '')}"></label>
    <button class="btn btn-primary btn-block" id="wl-save">Save</button>
    ${existing ? '<button class="btn btn-block danger-text" id="wl-del">Remove</button>' : ''}`);
  const q = (id) => body.querySelector(`#${id}`);
  if (!existing) setTimeout(() => q('wl-name').focus(), 80);
  q('wl-save').addEventListener('click', async (e) => {
    const name = q('wl-name').value.trim(); const raw = q('wl-price').value.replace(/[,\s]/g, ''); const typed = q('wl-link').value.trim();
    if (!name) return D.showToast('Say what it is.', 'error');
    const price = raw ? Number(raw) : 0;
    if (!Number.isFinite(price) || price < 0 || price > 1e9) return D.showToast('The price should be a number, like 249 or 249.50.', 'error');
    const link = webLink(typed);
    if (typed && !link) return D.showToast("That link doesn't look right. Paste it again, or leave it empty.", 'error');
    const w = { id: it.id || D.newId().slice(0, 12), name, price: Math.round(price * 100) / 100, cur: q('wl-cur').value, link, note: q('wl-note').value.trim(), added: it.added || Date.now(), got: it.got || 0 };
    e.currentTarget.disabled = true;
    try {
      await changeWish((list) => (existing ? list.map((x) => (x.id === w.id ? w : x)) : [...list, w]));
      D.closeSheet(); D.showToast('Saved', 'success');
    } catch (err) { e.currentTarget.disabled = false; D.showToast(err.message, 'error'); }
  });
  q('wl-del')?.addEventListener('click', async () => {
    if (!(await D.showConfirm(`Remove ${existing.name}?`, 'It goes from the wishlist on all your devices.', 'Remove'))) return;
    try { await changeWish((list) => list.filter((x) => x.id !== existing.id)); D.closeSheet(); } catch (err) { D.showToast(err.message, 'error'); }
  });
}

// ================= Whiteboard =================
// Strokes on a white board: [{ c: colour, s: width, p: [x, y, x, y, …] }], in the board's own units (1600 wide).
// Kept on this device (localStorage 'lair.board') so the drawing is still there next time.
const BOARD = 'lair.board';
const INKS = [['#1b1b1b', 'Black'], ['#d2342a', 'Red'], ['#1f5fd8', 'Blue'], ['#1e8e3e', 'Green'], ['#f08a24', 'Orange'], ['#6a4fc4', 'Purple']];
const NIBS = [[5, 'Thin'], [11, 'Medium'], [24, 'Thick']];
const PAPER = '#ffffff';
let wb = null; // { w, h, strokes }
let wbUndone = []; let wbInk = INKS[0][0]; let wbNib = NIBS[1][0]; let wbRub = false;
let wbLive = null; let wbPointer = null; let wbSaveTimer = 0;
const cv = () => D.$('wb-canvas');
function room() { // how much space the board may take on screen
  const stage = D.$('wb-stage'); const top = stage.getBoundingClientRect().top;
  const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tb')) || 44;
  return { w: Math.max(200, stage.clientWidth), h: Math.max(240, window.innerHeight - top - bar - 26) };
}
function newBoard() {
  const r = room();
  wb = { w: 1600, h: Math.round(Math.min(2600, Math.max(900, 1600 * r.h / r.w))), strokes: [] };
  wbUndone = [];
}
function fit() {
  if (!wb) return;
  const c = cv(); const r = room(); const k = Math.min(r.w / wb.w, r.h / wb.h);
  c.style.width = `${Math.floor(wb.w * k)}px`; c.style.height = `${Math.floor(wb.h * k)}px`;
}
function strokeOn(ctx, s, from = 0) {
  const p = s.p; if (p.length < 2) return;
  ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = s.s; ctx.lineCap = ctx.lineJoin = 'round';
  if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], s.s / 2, 0, Math.PI * 2); ctx.fill(); return; }
  const i0 = Math.max(0, from - 2);
  ctx.beginPath(); ctx.moveTo(p[i0], p[i0 + 1]);
  for (let i = i0 + 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.stroke();
}
function redraw() {
  const c = cv(); if (c.width !== wb.w || c.height !== wb.h) { c.width = wb.w; c.height = wb.h; }
  const ctx = c.getContext('2d');
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, wb.w, wb.h);
  for (const s of wb.strokes) strokeOn(ctx, s);
  paintTools();
}
function keepBoard() {
  clearTimeout(wbSaveTimer);
  wbSaveTimer = setTimeout(() => { try { localStorage.setItem(BOARD, JSON.stringify(wb)); } catch { D.showToast('This drawing is too big to keep on this device. Save it as a picture.', 'error'); } }, 500);
}
function paintTools() {
  D.$('wb-undo').disabled = !wb.strokes.length; D.$('wb-redo').disabled = !wbUndone.length;
  document.querySelectorAll('#wb-inks [data-ink]').forEach((b) => { const on = !wbRub && b.dataset.ink === wbInk; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  document.querySelectorAll('#wb-nibs [data-nib]').forEach((b) => { const on = Number(b.dataset.nib) === wbNib; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  D.$('wb-rub').classList.toggle('on', wbRub); D.$('wb-rub').setAttribute('aria-pressed', wbRub);
}
function at(e) { const c = cv(); const r = c.getBoundingClientRect(); const k = wb.w / r.width; return [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k)]; }
function undo() { if (!wb.strokes.length) return; wbUndone.push(wb.strokes.pop()); redraw(); keepBoard(); }
function redo() { if (!wbUndone.length) return; wb.strokes.push(wbUndone.pop()); redraw(); keepBoard(); }
function showBoard(first) {
  if (first) {
    D.$('wb-inks').innerHTML = INKS.map(([c, n]) => `<button class="wb-ink" data-ink="${c}" aria-label="${n}" style="--ink-c:${c}"></button>`).join('');
    D.$('wb-nibs').innerHTML = NIBS.map(([s, n]) => `<button class="wb-nib" data-nib="${s}" aria-label="${n} line"><i style="height:${Math.max(2, Math.round(s / 2.2))}px"></i></button>`).join('');
    D.$('wb-inks').addEventListener('click', (e) => { const b = e.target.closest('[data-ink]'); if (b) { wbInk = b.dataset.ink; wbRub = false; paintTools(); } });
    D.$('wb-nibs').addEventListener('click', (e) => { const b = e.target.closest('[data-nib]'); if (b) { wbNib = Number(b.dataset.nib); paintTools(); } });
    D.$('wb-rub').addEventListener('click', () => { wbRub = !wbRub; paintTools(); });
    D.$('wb-undo').addEventListener('click', undo); D.$('wb-redo').addEventListener('click', redo);
    D.$('wb-save').addEventListener('click', saveMenu);
    D.$('wb-new').addEventListener('click', async () => {
      if (wb.strokes.length && !(await D.showConfirm('Start a new board?', 'This drawing is wiped. Save it as a picture first if you want to keep it.', 'New board'))) return;
      newBoard(); fit(); redraw(); keepBoard();
    });
    document.addEventListener('keydown', (e) => {
      if (!D.$('view-board').classList.contains('active') || !(e.ctrlKey || e.metaKey) || document.querySelector('.overlay.active')) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); } else if (k === 'y') { e.preventDefault(); redo(); }
    });
    window.addEventListener('resize', () => { if (D.$('view-board').classList.contains('active')) fit(); });
    const c = cv();
    c.addEventListener('pointerdown', (e) => {
      if (wbPointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); wbPointer = e.pointerId; try { c.setPointerCapture(e.pointerId); } catch {}
      const [x, y] = at(e);
      wbLive = { c: wbRub ? PAPER : wbInk, s: wbRub ? wbNib * 4 : wbNib, p: [x, y] };
      strokeOn(c.getContext('2d'), wbLive);
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerId !== wbPointer || !wbLive) return;
      const p = wbLive.p; const from = p.length;
      for (const ev of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) {
        const [x, y] = at(ev); const lx = p[p.length - 2]; const ly = p[p.length - 1];
        if ((x - lx) ** 2 + (y - ly) ** 2 >= 9) p.push(x, y);
      }
      if (p.length > from) strokeOn(c.getContext('2d'), wbLive, from);
    });
    const end = (e) => {
      if (e.pointerId !== wbPointer) return;
      wbPointer = null;
      if (wbLive) { wb.strokes.push(wbLive); wbLive = null; wbUndone = []; paintTools(); keepBoard(); }
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    const saved = D.store.get(BOARD);
    if (saved && saved.w > 0 && saved.h > 0 && Array.isArray(saved.strokes)) { wb = saved; wbUndone = []; } else newBoard();
  }
  fit(); redraw();
}
const boardBlob = () => new Promise((resolve, reject) => cv().toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be made.'))), 'image/png'));
function boardName() {
  const n = new Date(); const t = n.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/:/g, '.');
  return `Whiteboard ${today()} ${t}.png`;
}
function saveMenu() {
  if (!wb.strokes.length) return D.showToast('Draw something first.');
  D.actionSheet('Save this drawing', [
    { label: 'Save to my PC', icon: 'pc', run: async () => {
      D.showToast('Saving to your PC…');
      try {
        const file = new File([await boardBlob()], boardName(), { type: 'image/png' });
        await D.postJSON('/api/drive/mkdir', { path: 'Files', name: 'Whiteboard' }).catch((e) => { if (e.offline || e.status >= 500) throw Object.assign(e, { offline: true }); }); // "already there" is fine; no answer from the PC is not
        await D.sendFile(file, 'Files/Whiteboard');
        D.showToast('Saved in Vault › Files › Whiteboard', 'success');
      } catch (e) { D.showToast(e.offline ? 'Your PC is asleep. Save it on this device for now.' : e.message, 'error'); }
    } },
    { label: 'Save on this device', icon: 'save', run: async () => {
      try {
        const file = new File([await boardBlob()], boardName(), { type: 'image/png' });
        if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      } catch (e) { D.showToast(e.message, 'error'); }
    } },
  ]);
}
