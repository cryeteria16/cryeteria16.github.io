// Arriving (1 Jan 2027): everything on its way to the PC on one board, the next to land first. Owner only for the buttons.
// The PC side is lair-server arriving.js (GET /api/arriving): torrents, saves from links, the iPhone on the cable, files being
// sent into The Lair, phone backups, copies into the Incoming share, and games. The big number is the time each one lands.
// A row keeps its place on the page while it lives, so a press never lands on something that just changed.
import { size } from './transfers.js?v=6';

let C; let bound = false; let timer = null; let data = null; let busy = false; let asked = 0;
const FAST = 2500; const SLOW = 10_000;
const FROM = { torrent: 'qBittorrent', save: 'From a link', phone: 'iPhone on the cable', upload: 'Sent to The Lair', backup: 'Phone backup', share: 'Incoming', steam: 'Steam' };
export const WORK = { iphone: 'Making a copy for the iPhone', copy: 'Copying into the Vault', subs: 'Writing subtitles', subsen: 'Translating subtitles', incoming: 'Sorting into the Gallery' };
export const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const speed = (b) => (b >= 1e7 ? `${Math.round(b / 1e6)} MB/s` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : b >= 1e3 ? `${Math.round(b / 1e3)} KB/s` : '');
const late = (s) => s > 20 * 3600; // further off than the clock can say
function wait(s) { const m = Math.max(1, Math.ceil(s / 60)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 48 ? `${h} h${m % 60 && h < 10 ? ` ${m % 60} min` : ''}` : `${Math.round(h / 24)} days`; }
const WORD = { waiting: 'Next', held: 'Waits', paused: 'Paused', stalled: 'Stuck', checking: 'Checking', trouble: 'Look', moving: 'On its way' };

// what stands on a row: [the big word, the small one under it, the line under the name]
export function words(i) {
  const pct = i.pct === null ? null : Math.floor(i.pct);
  const big = i.state === 'moving' && i.eta !== null ? (late(i.eta) ? wait(i.eta) : clock(Date.now() + i.eta * 1000)) : i.state === 'moving' && pct !== null ? `${pct}%` : i.state === 'moving' && i.done ? size(i.done) : WORD[i.state] || '';
  const small = i.state === 'moving' && i.eta !== null ? (late(i.eta) ? 'left' : `in ${wait(i.eta)}`) : '';
  const how = i.count ? `${i.count[0].toLocaleString('en-GB')} of ${i.count[1].toLocaleString('en-GB')} photos and videos` : i.size ? `${size(i.done)} of ${size(i.size)}` : i.done ? (i.state === 'moving' ? 'so far' : `${size(i.done)} so far`) : '';
  return [big, small, [FROM[i.from] || '', how, i.state === 'moving' ? speed(i.rate) : ''].filter(Boolean).join(' · ')];
}
// the line at the top, also for the Control room
export function sum(d) {
  const on = d.items.filter((i) => i.state === 'moving' || i.state === 'checking'); const rest = d.items.filter((i) => i.state === 'waiting' || i.state === 'held').length; const still = d.items.length - on.length - rest;
  if (!d.items.length) return { big: 'Nothing on its way', small: '' };
  const r = on.reduce((n, i) => n + i.rate, 0); const known = on.length > 0 && !rest && on.every((i) => i.eta !== null) ? Math.max(...on.map((i) => i.eta)) : null;
  const n = on.length + rest;
  return { big: n ? `${n} on ${n === 1 ? 'its' : 'their'} way` : `${still} standing still`, small: [speed(r), known !== null ? (late(known) ? `${n > 1 ? 'all ' : ''}here in ${wait(known)}` : `${n > 1 ? 'all ' : ''}here by ${clock(Date.now() + known * 1000)}`) : '', rest && on.length ? `${rest} waiting` : '', n && still ? `${still} standing still` : ''].filter(Boolean).join(' · ') };
}

export function init(deps) {
  C = deps; if (bound) return; bound = true;
  C.$('ar-board').addEventListener('click', press);
  C.$('ar-all').addEventListener('click', () => send({ do: C.$('ar-all').dataset.do }));
  C.$('ar-qb').addEventListener('click', (e) => { const b = e.target.closest('[data-qb]'); if (b) qb(b.dataset.qb, b); });
  C.$('ar-landed').addEventListener('click', (e) => { const b = e.target.closest('[data-hide]'); if (b) C.postJSON('/api/transfers/hide', { name: b.dataset.hide }).then(load, (err) => C.showToast(err.message, 'error')); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && C.current() === 'arriving') load(); });
}
export function show() { if (!data) C.$('ar-say').textContent = 'Asking your PC…'; load(); }

async function load() {
  clearTimeout(timer); if (C.current() !== 'arriving') return;
  const n = ++asked;
  try { const d = await C.api('/api/arriving'); if (n === asked && !busy) { data = d; paint(); } }
  catch (e) { if (n === asked) asleep(e); }
  finally { if (n === asked && C.current() === 'arriving' && !document.hidden) timer = setTimeout(load, data?.items.some((i) => i.state === 'moving' || i.state === 'checking') ? FAST : SLOW); }
}
function asleep(e) {
  const old = e.status === 404; data = null; C.$('ar-say').textContent = old ? 'Almost there' : e.offline || e.status >= 500 ? 'Your PC is asleep' : 'It did not load';
  C.$('ar-sub').textContent = old ? 'The PC is fetching its update. Try again in a few minutes.' : e.offline || e.status >= 500 ? 'What was on its way goes on when it is back.' : e.message;
  for (const id of ['ar-board', 'ar-qb', 'ar-landed-wrap', 'ar-work-wrap', 'ar-all', 'ar-how']) C.$(id).hidden = true;
}

// ---------- the board ----------
const rows = new Map();
function make(i) {
  const el = document.createElement('div'); el.className = 'ar-row'; el.dataset.id = i.id; el.setAttribute('role', 'listitem');
  el.innerHTML = `<span class="ar-when"><b></b><small></small></span><span class="ar-text"><b class="ar-name"></b><span class="ar-how"></span><span class="ar-note"></span></span><span class="ar-btns"></span><span class="bar ar-bar" aria-hidden="true"><span class="bar-fill"></span></span>`;
  return el;
}
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const BTN = { pause: ['pause', 'Pause'], go: ['playf', 'Go on'], first: ['up', 'First'], together: ['up', 'First, the others wait. Press to let them go on too'] };
function fill(el, i) {
  const [big, small, how] = words(i); el.className = `ar-row ${i.state}${i.first ? ' first' : ''}`;
  put(el.querySelector('.ar-when b'), big); put(el.querySelector('.ar-when small'), small); put(el.querySelector('.ar-name'), i.name); put(el.querySelector('.ar-how'), how); put(el.querySelector('.ar-note'), i.note || '');
  const bar = el.querySelector('.ar-bar'); bar.hidden = i.pct === null; bar.firstChild.style.width = `${Math.min(100, i.pct || 0).toFixed(1)}%`;
  const btns = el.querySelector('.ar-btns'); const want = i.can.join(' '); if (btns.dataset.can === want) return; btns.dataset.can = want;
  btns.innerHTML = [...i.can].sort((a, b) => /^(first|together)$/.test(b) - /^(first|together)$/.test(a)).filter((k) => BTN[k]).map((k) => `<button class="round ar-${k}" data-do="${k}" aria-label="${C.esc(BTN[k][1])}" title="${C.esc(BTN[k][1])}"${k === 'together' ? ' aria-pressed="true"' : ''}>${C.icon(BTN[k][0])}</button>`).join('')
    + (i.can.some((k) => k === 'cancel' || k === 'size') ? `<button class="round ar-more" data-do="more" aria-label="More for this one" title="More">${C.icon('more')}</button>` : '');
}
function paint() {
  const d = data; const s = sum(d); put(C.$('ar-say'), s.big); put(C.$('ar-sub'), s.small);
  const board = C.$('ar-board'); board.hidden = !d.items.length; const ids = new Set(d.items.map((i) => i.id));
  for (const [id, el] of rows) if (!ids.has(id)) { el.remove(); rows.delete(id); }
  d.items.forEach((i, n) => { let el = rows.get(i.id); if (!el) { el = make(i); rows.set(i.id, el); } fill(el, i); if (board.children[n] !== el) board.insertBefore(el, board.children[n] || null); });
  const can = d.items.filter((i) => i.can.includes('pause')).length; const all = C.$('ar-all'); const go = d.paused > 0 && !can; all.hidden = !go && can < 2; all.dataset.do = go ? 'go' : 'pause'; put(all, go ? 'Go on with all' : 'Pause all');
  // qBittorrent: not connected, or not open
  const q = C.$('ar-qb'); q.hidden = !['off', 'closed'].includes(d.qb.state);
  const html = d.qb.state === 'off' ? `<span class="ct-app-text"><b>See your torrents here too</b><small>Connects qBittorrent to this page, on your PC only. Nothing else can reach it.${d.qb.open ? ' Close qBittorrent on the PC first.' : ''}</small></span><button class="btn" data-qb="connect">Connect</button>`
    : d.qb.state === 'closed' ? '<span class="ct-app-text"><b>qBittorrent is closed</b><small>Its downloads stand still until it is open</small></span><button class="btn" data-qb="open">Open it</button>' : '';
  if (q._html !== html) { q._html = html; q.innerHTML = html; }
  // landed, and what the PC is busy with itself
  C.$('ar-landed-wrap').hidden = !d.landed.length; C.$('ar-landed').innerHTML = d.landed.map((x) => `<div class="ar-in"><span class="ar-at">${C.esc(clock(x.at))}</span><span class="ar-text"><b class="ar-name">${C.esc(x.name)}</b><span class="ar-how">${C.esc([FROM[x.from] || '', x.size ? size(x.size) : ''].filter(Boolean).join(' · '))}</span></span>${x.hide && C.owner ? `<button class="pill-btn" data-hide="${C.esc(x.name)}">Hide</button>` : ''}</div>`).join('');
  C.$('ar-work-wrap').hidden = !d.jobs.length; C.$('ar-work').innerHTML = d.jobs.map((j) => { const p = j.pct != null ? j.pct : j.size ? (j.done / j.size) * 100 : null; return `<div class="ar-in"><span class="ar-at">${p === null ? '' : `${Math.floor(p)}%`}</span><span class="ar-text"><b class="ar-name">${C.esc(j.name || '')}</b><span class="ar-how">${C.esc([WORK[j.kind] || '', j.left ? `${j.left} more waiting` : ''].filter(Boolean).join(' · '))}</span></span></div>`; }).join('');
  const how = C.$('ar-how'); how.hidden = d.items.length > 0; put(how, `Save a video from a link, send something into The Lair, or copy files into the ${d.folder} shared folder from your Mac. It shows here, with the time it lands.`);
}

// ---------- the buttons ----------
async function send(body, path = '/api/arriving') {
  if (busy) return false; busy = true; C.$('ar-board').classList.add('busy');
  try { const d = await C.postJSON(path, body); asked++; data = d; paint(); C.haptic?.(); return true; }
  catch (e) { C.showToast(e.message, 'error'); return false; }
  finally { busy = false; C.$('ar-board').classList.remove('busy'); clearTimeout(timer); timer = setTimeout(load, 900); } // what was pressed needs a moment on the PC
}
function press(e) {
  const b = e.target.closest('[data-do]'); const row = b?.closest('.ar-row'); const i = row && data?.items.find((x) => x.id === row.dataset.id); if (!i) return;
  const what = b.dataset.do;
  if (what !== 'more') { send({ id: i.id, do: what }).then((ok) => { if (ok && what === 'first') C.showToast('The others wait until this one is here'); }); return; }
  const list = [];
  if (i.can.includes('size')) list.push({ label: i.size ? 'Change its size' : 'Tell how big it is, to see the time left', icon: 'edit', run: () => big(i) });
  if (i.can.includes('cancel')) list.push({ label: 'Cancel this save', icon: 'x', danger: true, run: async () => { if (await C.showConfirm('Cancel this save?', `${i.name} is not saved. What came in so far is thrown away.`, 'Cancel it')) send({ id: i.id, do: 'cancel' }); } });
  C.actionSheet(i.name, list, b);
}
// The computer that sends never says how big the whole copy is, so the time left needs it typed once
async function big(i) {
  const t = await C.askText('How big is the whole copy, in GB?', i.size ? String(Math.round(i.size / 1e7) / 100) : '', 'Set', '252'); if (t === null || t === undefined) return;
  const gb = Number(String(t).replace(',', '.').replace(/[^\d.]/g, '')); if (!(gb > 0)) return C.showToast('Type the size in GB, for example 252.', 'error');
  try { await C.postJSON('/api/transfers/target', { name: i.name, gb }); load(); } catch (e) { C.showToast(e.message, 'error'); }
}
async function qb(what, b) {
  if (what === 'connect' && !(await C.showConfirm('Connect qBittorrent?', 'This switches on qBittorrent’s own remote control, for this PC only, with a password only The Lair has. Then it opens qBittorrent. You can pause and order your torrents here after that.', 'Connect'))) return;
  b.disabled = true; put(b, what === 'connect' ? 'Connecting…' : 'Opening…');
  const ok = await send({ do: what }, '/api/arriving/qb'); C.$('ar-qb')._html = ''; if (data) paint(); if (ok) C.showToast(what === 'connect' ? 'qBittorrent is connected' : 'qBittorrent is open', 'success');
}
