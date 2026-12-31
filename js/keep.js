// The Lair > Home: one line that keeps everything (28 Dec 2026, Settings > Labs, owner only). A thing to do, a date in plain
// words, a link, a picture: it goes in here (or from the iPhone, js/phone.js) and the helper sorts it, so it works with the PC off.
// Under the line are the next three; the rest is one tap away in a sheet, and in Search. There is no page of its own.
//   init(deps, host)   shown()   open(id)   hide()
let D = null; let host = null; let S = null; let at = 0; let busy = false; let toldT = 0; let sheetOn = false; let want = false;
const KEY = 'lair.keep'; const OUT = 'lair.keep.out'; // what was last seen; lines written with no connection, still to be sent
const ticked = new Map(); // ticked off a moment ago: the row stays, struck through, so a wrong tap can be taken back
const esc = (s) => D.esc(s); const all = () => (S ? [...S.next, ...S.finds] : []); const byId = (id) => all().find((x) => x.id === id) || S?.done.find((x) => x.id === id);
const send = (m, path, body) => D.edge(path, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const waiting = () => D.store.get(OUT) || [];
const fail = (e) => D.showToast(e?.offline ? 'No connection. Try again when you are back online.' : e?.message || 'That did not work.', 'error');

async function load(now) {
  if (busy || (!now && Date.now() - at < 30_000)) return; busy = true;
  try { await flush(); S = await D.edge('/keep'); at = Date.now(); D.store.set(KEY, S); } catch (e) { if (e.status === 404) { hide(); busy = false; return; } S ||= D.store.get(KEY) || { next: [], finds: [], done: [] }; }
  busy = false; paint(); if (sheetOn) paintAll();
}
// lines written without a connection go up in the order they were written; each has its own id, so none is kept twice
async function flush() {
  for (const b of waiting()) {
    try { await send('POST', '/keep', b); } catch (e) { if (e.offline || !e.status || e.status >= 500) return; D.showToast(`Not kept: ${b.text.slice(0, 60)}. ${e.message}`, 'error'); }
    D.store.set(OUT, waiting().filter((x) => x.id !== b.id));
  }
}
async function keep(text) {
  const b = { id: D.newId().slice(0, 20), text: text.trim().slice(0, 4000), t: Date.now(), src: 'The Lair' }; if (!b.text) return true;
  try { say((await send('POST', '/keep', b)).say); D.haptic('light'); await load(true); if (/https?:\/\//i.test(b.text)) setTimeout(() => load(true), 4000); return true; }
  catch (e) { if (!e.offline) { fail(e); return false; } D.store.set(OUT, [...waiting(), b].slice(-100)); say('Kept on this device. It goes up when you are back online.'); paint(); return true; }
}
// a picture is made smaller here first: 1600 on its long side is plenty to read a screenshot
async function small(file) {
  const u = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = u; await i.decode(); const k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.7, 0.5]) { const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); if (b && b.size < 1_700_000) return b; }
  } catch { /* not a picture this browser can open */ } finally { URL.revokeObjectURL(u); }
  throw new Error('That picture could not be opened here.');
}
async function keepPics(files) {
  const pics = [...files].filter((f) => /^image\//.test(f.type)); if (!pics.length) { D.showToast('Only pictures go in here. Files belong in the Vault.', 'error'); return; }
  const box = host.querySelector('#kp-in'); const words = box.value.trim().slice(0, 300); say('Sending the picture\u2026', true);
  try { for (const f of pics.slice(0, 10)) { const body = await small(f); const r = await D.edge(`/keep?src=The%20Lair&id=${D.newId().slice(0, 20)}&text=${encodeURIComponent(words)}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body }); say(r.say); } box.value = ''; grow(); line(false); D.haptic('light'); }
  catch (e) { say(''); fail(e); }
  load(true);
}
// The line itself is folded into Home's search bar: + opens it, and it folds back once something is kept (31 Dec 2026).
// Folded, the card is there only while it has something to show.
const barEl = () => document.getElementById('home-bar'); const plus = () => document.getElementById('kp-add');
const fit = () => host.classList.toggle('has', !!host.querySelector('#kp-next').children.length || !!host.querySelector('#kp-ask').children.length || !host.querySelector('#kp-more').hidden || !host.querySelector('#kp-say').hidden);
function line(on) { host.classList.toggle('open', on); barEl().classList.toggle('away', on); if (on) host.querySelector('#kp-in').focus(); }
function say(t, stay) { clearTimeout(toldT); const el = host.querySelector('#kp-say'); el.textContent = t; el.hidden = !t; fit(); if (t && !stay) toldT = setTimeout(() => say(''), 7000); }
const grow = () => { const b = host.querySelector('#kp-in'); host.classList.toggle('typing', !!b.value.trim()); };

// ---------- a row, on Home and in the sheet ----------
const row = (x) => { const off = ticked.has(x.id); const under = off ? '' : [x.when, x.every, !x.when && x.kind === 'find' ? x.site : ''].filter(Boolean).join(' \u00b7 ');
  return `<li class="kp-row${x.late ? ' late' : ''}${off || x.done ? ' off' : ''}" data-id="${esc(x.id)}"><button type="button" class="kp-tick" role="checkbox" aria-checked="${off || !!x.done}" aria-label="Done: ${esc(x.title)}">${D.icon('check')}</button><button type="button" class="kp-main"><span class="kp-t">${esc(x.title)}</span>${under ? `<small>${esc(under)}</small>` : ''}</button>${x.pic ? `<span class="kp-pic" data-pic="${esc(x.id)}" aria-hidden="true"></span>` : ''}</li>`; };
function paint() {
  if (!S || host.hidden) return; const old = S.next.concat(S.finds).filter((x) => x.ask && !ticked.has(x.id)); const o = old[0]; const out = waiting();
  const three = S.next.filter((x) => x !== o).slice(0, 3); const rest = S.next.filter((x) => x !== o).length - three.length;
  host.querySelector('#kp-ask').innerHTML = o ? `<div class="kp-ask"><span><small>Still matters?</small>${esc(o.title)}</span><button type="button" class="pill-btn" data-stay="${esc(o.id)}">Keep</button><button type="button" class="pill-btn" data-letgo="${esc(o.id)}">Let go</button></div>` : '';
  host.querySelector('#kp-next').innerHTML = three.map(row).join('') + out.map((b) => `<li class="kp-row wait"><span class="kp-main"><span class="kp-t">${esc(b.text.slice(0, 120))}</span><small>Waiting for a connection</small></span></li>`).join('');
  const bits = [rest > 0 ? `${rest} more to do` : '', S.finds.length ? `${S.finds.length} find${S.finds.length === 1 ? '' : 's'}` : '', !rest && !S.finds.length && S.done.length && !three.length ? 'Ticked off' : ''].filter(Boolean);
  const more = host.querySelector('#kp-more'); more.hidden = !bits.length; more.querySelector('span').textContent = bits.join(' \u00b7 '); fit();
  pics(host);
}

// ---------- everything, in a sheet ----------
let sheet = null;
function openAll() { sheetOn = true; sheet = D.openSheet('Kept', '<div class="kp-all" id="kp-all"></div>'); D.onSheetClose(() => { sheetOn = false; }); paintAll(); sheet.addEventListener('click', click); load(true); }
function paintAll() {
  const box = document.getElementById('kp-all'); if (!box || !S) return;
  const part = (t, l, cls = '') => (l.length ? `<h3>${t}</h3><ul class="kp-list ${cls}">${l.map(row).join('')}</ul>` : '');
  box.innerHTML = part('To do', S.next) + part('Finds', S.finds, 'kp-finds') + part('Ticked off', S.done.slice(0, 30)) || '<p class="note">Nothing kept yet.</p>';
  if (S.done.length) box.insertAdjacentHTML('beforeend', '<p class="note">What is ticked off goes by itself after 30 days.</p>'); pics(box);
}

// ---------- pictures: the owner's own, so they are fetched with the sign-in; only the ones on screen ----------
const urls = new Map();
async function picOf(id) { if (!urls.has(id)) urls.set(id, D.fetchWithAuth(`${D.EDGE}/keep/${id}/pic`).then((r) => { if (!r.ok) throw new Error('gone'); return r.blob(); }).then((b) => URL.createObjectURL(b)).catch((e) => { urls.delete(id); throw e; })); return urls.get(id); }
const eye = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { eye.unobserve(e.target); picOf(e.target.dataset.pic).then((u) => { e.target.style.backgroundImage = `url("${u}")`; }).catch(() => {}); } }, { rootMargin: '200px' });
const pics = (root) => root.querySelectorAll('.kp-pic').forEach((p) => eye.observe(p));

// ---------- ticking, putting off, changing ----------
async function tick(id) {
  const x = byId(id); if (!x) return;
  if (x.done || ticked.has(id)) { // taken back
    clearTimeout(ticked.get(id)); ticked.delete(id); try { await send('PATCH', `/keep/${id}`, { done: false }); } catch (e) { fail(e); } load(true); return;
  }
  D.haptic('light'); const again = () => { paint(); if (sheetOn) paintAll(); };
  ticked.set(id, x.rep ? 0 : setTimeout(() => { ticked.delete(id); load(true); }, 3500)); again();
  try { const r = await send('PATCH', `/keep/${id}`, { done: true }); if (x.rep) { say(`Next: ${r.item.when}`); setTimeout(() => { ticked.delete(id); load(true); }, 900); } }
  catch (e) { clearTimeout(ticked.get(id)); ticked.delete(id); again(); fail(e); }
}
const change = async (id, body, words) => { try { const r = await send('PATCH', `/keep/${id}`, body); if (words) D.showToast(typeof words === 'function' ? words(r.item) : words, 'success'); } catch (e) { fail(e); } load(true); };
const DAY = 86_400_000; const DXB = 4 * 3_600_000; const today = () => Math.floor((Date.now() + DXB) / DAY) * DAY - DXB; // Dubai's midnight
function menu(id, anchor) {
  const x = byId(id); if (!x) { D.showToast('That one is gone already.'); return; }
  const h = (n) => n * 3_600_000; const later = (label, t) => ({ label, icon: 'cal', run: () => change(id, { at: t }, (i) => `I will tell you: ${i.when}`) }); const week = ((8 - new Date(today() + DXB).getUTCDay()) % 7) || 7;
  const list = x.done ? [{ label: 'Put it back', icon: 'undo', run: () => tick(id) }] : [
    ...(x.url ? [{ label: 'Open the link', icon: 'link', run: () => window.open(x.url, '_blank', 'noopener') }] : []), ...(x.pic && !x.url ? [{ label: 'Look at the picture', icon: 'image', run: () => look(x) }] : []),
    { label: 'Done', icon: 'check', run: () => tick(id) }, later('In an hour', Date.now() + h(1)), ...(Date.now() < today() + h(18) ? [later('This evening at 7', today() + h(19))] : []), later('Tomorrow at 9', today() + DAY + h(9)), later('Next Monday at 9', today() + week * DAY + h(9)),
    { label: 'Change the words or the time', icon: 'edit', run: async () => { const line = await D.askText('Change it', x.title, 'Save', 'Call the garage Thursday at 5'); if (line && line !== x.title) change(id, { line }, (i) => (i.when ? `${i.when}: ${i.title}` : 'Changed')); } },
    ...(x.at ? [{ label: 'Take the time away', icon: 'x', run: () => change(id, { at: null }, 'It stays, without a time') }] : []),
  ];
  list.push({ label: 'Copy', icon: 'clip', run: () => navigator.clipboard.writeText(x.url || x.text || x.title).then(() => D.showToast('Copied', 'success'), () => D.showToast('Could not copy here.', 'error')) }, { label: 'Delete', icon: 'bin', danger: true, run: async () => { try { await D.edge(`/keep/${id}`, { method: 'DELETE' }); } catch (e) { fail(e); } load(true); } });
  D.actionSheet(x.when ? `${x.title} \u00b7 ${x.when}` : x.title, list, anchor);
}
async function look(x) {
  const body = D.openSheet(x.title, '<p class="note">Loading\u2026</p>'); try { const u = await picOf(x.id); body.innerHTML = `<img class="kp-big" alt="${esc(x.title)}" src="${u}"><a class="btn" download="${esc(x.title.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60))}.jpg" href="${u}">Save it to this device</a>`; } catch { body.innerHTML = '<p class="note">The picture could not be loaded. Check your connection.</p>'; }
}
function click(e) {
  const stay = e.target.closest('[data-stay]'); if (stay) { change(stay.dataset.stay, { stay: true }, 'It stays'); return; }
  const go = e.target.closest("[data-letgo]"); if (go) { change(go.dataset.letgo, { done: true }, 'Let go'); return; }
  const r = e.target.closest('.kp-row[data-id]'); if (!r) return; if (e.target.closest('.kp-tick')) { tick(r.dataset.id); return; }
  const x = byId(r.dataset.id); if (e.target.closest('.kp-pic') && x?.pic) { if (x.url) window.open(x.url, '_blank', 'noopener'); else look(x); return; } menu(r.dataset.id, e.target.closest('.kp-main'));
}

export function init(deps, el) {
  D = deps; host = el;
  if (!document.querySelector('link[data-keep]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/keep.css?v=2'; l.dataset.keep = '1'; l.onload = l.onerror = () => { if (want) there(); paint(); }; document.head.append(l); }
  host.innerHTML = `<form class="kp-line" id="kp-form"><label class="sr" for="kp-in">Keep something</label><button type="button" class="kp-b kp-shut" id="kp-shut" aria-label="Back to search">${D.icon('x')}</button><input id="kp-in" type="text" maxlength="4000" autocomplete="off" enterkeyhint="done" placeholder="Keep a task, a date, a link">
    <button type="button" class="kp-b" id="kp-pic" aria-label="Keep a picture">${D.icon('image')}</button><button type="submit" class="kp-go">Keep</button><input type="file" id="kp-file" accept="image/*" multiple hidden></form>
    <p class="kp-say" id="kp-say" role="status" hidden></p><div id="kp-ask"></div><ul class="kp-list" id="kp-next" aria-label="Next"></ul><button type="button" class="kp-more" id="kp-more" hidden><span></span>${D.icon('chev')}</button>`;
  const q = (s) => host.querySelector(s); const box = q('#kp-in');
  box.addEventListener('input', grow); q('#kp-form').addEventListener('submit', async (e) => { e.preventDefault(); const v = box.value; if (!v.trim()) return; box.value = ''; grow(); if (await keep(v)) line(!!box.value); else if (!box.value) { box.value = v; grow(); } });
  plus().addEventListener('click', () => line(true)); q('#kp-shut').addEventListener('click', () => { line(false); plus().focus(); });
  box.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); line(false); plus().focus(); });
  q('#kp-pic').addEventListener('click', () => q('#kp-file').click()); q('#kp-file').addEventListener('change', (e) => { keepPics(e.target.files); e.target.value = ''; });
  box.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); e.stopPropagation(); keepPics(f); return; } const t = e.clipboardData?.getData('text/plain') || ''; if (t.includes('\n')) { e.preventDefault(); const a = box.selectionStart; const b = box.selectionEnd; box.setRangeText(t.replace(/\s*\n\s*/g, ' '), a, b, 'end'); grow(); } });
  const has = (e) => [...(e.dataTransfer?.types || [])].some((t) => t === 'Files' || t === 'text/uri-list' || t === 'text/plain');
  for (const at of [host, barEl()]) for (const ev of ['dragenter', 'dragover']) at.addEventListener(ev, (e) => { if (has(e)) { e.preventDefault(); e.stopPropagation(); at.classList.add('over'); } });
  for (const at of [host, barEl()]) at.addEventListener('dragleave', (e) => { if (!at.contains(e.relatedTarget)) at.classList.remove('over'); });
  for (const at of [host, barEl()]) at.addEventListener('drop', (e) => { if (!has(e)) return; e.preventDefault(); e.stopPropagation(); at.classList.remove('over'); if (e.dataTransfer.files.length) keepPics(e.dataTransfer.files); else keep(e.dataTransfer.getData('text/uri-list').split('\n').find((l) => l && !l.startsWith('#')) || e.dataTransfer.getData('text/plain')); });
  host.addEventListener('click', click); q('#kp-more').addEventListener('click', openAll);
  addEventListener('online', () => { if (waiting().length) load(true); }); document.addEventListener('visibilitychange', () => { if (!document.hidden && !host.hidden && D.current() === 'home' && Date.now() - at > 60_000) load(); });
  S = D.store.get(KEY) || null;
}
function there() { host.hidden = false; plus().hidden = false; }
export function shown() { want = true; if (document.querySelector('link[data-keep]')?.sheet) there(); paint(); load(); }
export function hide() { want = false; line(false); host.hidden = true; plus().hidden = true; }
// from a notification, a widget or Search: that one, or all of them
export async function open(id) { await load(true); if (id) menu(id); else openAll(); }
export function focus() { line(true); host.querySelector('#kp-in').scrollIntoView({ block: 'center' }); }
