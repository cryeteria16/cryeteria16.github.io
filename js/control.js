// Control room (Dec 2026). Owner only. Loaded by lair.js the first time it opens.
// How the home PC is doing (lair-server control.js, GET /api/control) and the three things the owner chose to be able to do
// from anywhere: Restart Lair, Restart tunnel, Close a heavy app. No remote restart, sleep or shut down of the PC itself
// (13 Dec 2026): it cannot be switched back on from outside.
// It asks the PC again every 15 seconds, only while this page is open and on screen.
import * as more from './pcmore.js?v=8';
import * as care from './pccare.js?v=3';
import * as power from './pcpower.js?v=2';
import * as screen from './pcscreen.js?v=6';
import { sum } from './arriving.js?v=2';

// Parts that may be missing (1 Jan 2027). Everything above is needed for the Control room to open at all. A part listed
// here is fetched on its own after the page is up, so one that is not there, does not load or breaks while starting is
// simply left out and the rest works as before. A new part is one line here, './name.js?v=1', never an import above.
// The part gives init(C) (once, with what lair.js hands over) and may give show() (each time the page opens or comes back
// on screen). It has these places in lair.html, each hidden until the part fills it and sets hidden = false:
//   #ct-slot-freeze, #ct-slot-gold  rows in the Fix things card, after Restart tunnel. A row is a .ct-app or .ct-act with
//                                   .ct-app-text (<b> name, <small> state in words). Class 'warn' on the place itself
//                                   puts its <b> (or data-name) on the line under More.
//   #ct-doctor-wrap / #ct-doctor    a list of its own before Wi-Fi. A row that fails carries class 'warn'; its <b>
//                                   (or data-name) is what the line under More says.
//   #ct-house-wrap / #ct-house      js/houserow.js alone: the pages this PC keeps and house mode, under the Doctor.
const PLUGS = [
  './houserow.js?v=2', // the pages this PC keeps, and house mode
  './console.js?v=6', // the whole page on one screen, on a computer and an iPad held wide
  './deck.js?v=1', // on a phone: the monitors large, the rest in a sheet over them (Horizon)
  './updrow.js?v=1', // Take updates: new versions of the PC's side can be held back
];
const plugs = []; // those that started
const shown = (m) => { try { Promise.resolve(m.show?.()).catch(() => { /* its own trouble */ }); } catch { /* its own trouble */ } };
const plug = (p) => import(p).then((m) => { m.init(C); plugs.push(m); if (C.current() === 'control') shown(m); }).catch(() => { /* left out */ });
function plugShow() { for (const m of plugs) shown(m); }

const told = { data: null, asleep: false, seen: '', look: [], mon: null, coming: null }; // the last of each, for a part that started later (C.told)
const tell = (detail) => window.dispatchEvent(new CustomEvent('lair-ct', { detail })); // Horizon's big words at the top (js/looks.js)
let C; // what lair.js hands over
let timer = null; let data = null; let bound = false;

const REFRESH_MS = 15000;
// What is on its way to the PC, in one line; the line opens the Arriving page (js/arriving.js). Only while something is.
const COMING_MS = 5000;
let xTimer = null;
const pct = (used, total) => (total > 0 ? Math.min(100, Math.max(0, (used / total) * 100)) : 0);
const level = (p) => (p >= 90 ? 'bad' : p >= 75 ? 'warn' : '');
function span(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60); if (h < 48) return `${h} hour${h === 1 ? '' : 's'}${h < 10 && m % 60 ? ` ${m % 60} min` : ''}`;
  return `${Math.floor(h / 24)} days`;
}
// When something was mended: "today 14:02", "yesterday 14:02", else the day
const when = (ms) => {
  const d = (x) => new Date(x).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }); const t = new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
  return d(ms) === d(Date.now()) ? `Today ${t}` : d(ms) === d(Date.now() - 864e5) ? `Yesterday ${t}` : day(ms);
};
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dubai' });
// The tunnel's one-time OK (see lair-server control.js), pasted into PowerShell run as administrator on the PC. It names the
// Windows user The Lair runs as (sent by the PC), so it is right even when the admin window belongs to another account.
const tunnelOk = (sid) => `$sd = ((sc.exe sdshow Cloudflared) -join '').Trim(); sc.exe sdset Cloudflared ($sd -replace '^D:', 'D:(A;;LCRPWPRC;;;${sid})')`;

export function init(deps) {
  C = deps; C.told = told;
  if (bound) return; bound = true;
  window.addEventListener('lair-ct', (e) => { const x = e.detail; if (x.data) told.asleep = false; if (x.asleep) told.data = null; for (const k of Object.keys(told)) if (k in x) told[k] = x[k]; });
  C.$('ct-refresh').addEventListener('click', () => load(true));
  C.$('ct-lair').addEventListener('click', restartLair);
  C.$('ct-tunnel').addEventListener('click', restartTunnel);
  C.$('ct-remote').addEventListener('click', () => C.openRemote());
  C.$('ct-remote-asleep').addEventListener('click', () => C.openRemote());
  more.init(C); care.init(C); power.init(C); screen.init(C);
  // on a phone the page waits a moment for its own frame (js/deck.js), so the long one does not flash by
  if (!C.person && innerWidth < 760 && document.documentElement.hasAttribute('data-glass')) { const s = C.$('view-control').style; s.opacity = '0'; setTimeout(() => { s.opacity = ''; }, 1200); }
  for (const p of PLUGS) plug(p);
  C.$('ct-apps').addEventListener('click', (e) => { const b = e.target.closest('[data-close]'); if (b) closeApp(b.dataset.close); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && C.current() === 'control') { load(); loadComing(); more.show(); care.show(); power.show(); screen.show(); plugShow(); } });
}
export function show() {
  try { const want = sessionStorage.getItem('lair.ct.more'); if (want) { sessionStorage.removeItem('lair.ct.more'); C.$('ct-fold').open = true; C.$('view-control').dataset.part = want; } } catch { /* private mode */ } // Search › Electricity and the like are in there
  tell({ open: true }); foldWatch(); paintFromHelper(); load(); loadComing(); more.show(); care.show(); power.show(); screen.show(); plugShow(); }

// More (27 Dec 2026): the parts needed now and then are folded away. What needs a look is still said, on the line under
// More: a drive that is not healthy, a job or a program update that failed, the tunnel not running.
// 1 Jan 2027: the whole Control room is watched and searched, not the fold alone, so this holds wherever a block sits on
// the page, and a part's own place (see PLUGS above) can say it needs a look too.
const LOOK = '.pcc-disk:is(.watch, .fail) b, .pm-job.failed b, .pcc-prog.failed:not(.pcc-was) b, #ct-doctor .warn, .ct-slot.warn';
let foldT = null; let foldOn = false; let foldWas = null;
function foldWatch() {
  foldWas = null; // every opening says it afresh
  if (foldOn) return; foldOn = true;
  new MutationObserver(() => { foldT ||= setTimeout(foldSay, 150); }).observe(C.$('view-control'), { childList: true, subtree: true });
}
function foldSay() {
  foldT = null; const box = C.$('ct-fold'); const sub = C.$('ct-fold-sub');
  const names = [...C.$('view-control').querySelectorAll(LOOK)].map((x) => (x.dataset.name || (x.matches('b') ? x : x.querySelector('b') || x).textContent).trim()).filter(Boolean);
  if (data && data.tunnel.state !== 'Running') names.unshift('the tunnel');
  const text = names.length ? `Needs a look: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''}` : 'Restarts, open apps, electricity, disks, updates, Wi-Fi';
  // told only when it differs: the page outside the fold changes every few seconds, and a listener that writes to the
  // page on hearing it would bring this round again without end
  const now = names.join('\n'); if (now !== foldWas) { foldWas = now; tell({ look: names }); }
  if (sub.textContent !== text) sub.textContent = text; // only when it differs: writing it is itself a change here
  box.classList.toggle('look', names.length > 0);
}

async function loadComing() {
  clearTimeout(xTimer);
  if (C.current() !== 'control') return;
  const line = C.$('ct-arr'); let on = false;
  try {
    const d = await C.api('/api/arriving'); tell({ coming: d }); on = d.items.some((i) => i.state !== 'paused'); line.hidden = !on;
    if (on) { const s = sum(d); C.$('ct-arr-big').textContent = s.big; C.$('ct-arr-sub').textContent = s.small || 'See what it is'; }
  } catch { line.hidden = true; tell({ coming: null }); } // PC asleep, or not updated yet
  finally { if (C.current() === 'control' && document.visibilityState === 'visible') xTimer = setTimeout(loadComing, on ? COMING_MS : REFRESH_MS); }
}

async function load(byHand = false) {
  clearTimeout(timer);
  if (C.current() !== 'control') return;
  const btn = C.$('ct-refresh'); if (byHand) btn.disabled = true;
  try {
    data = await C.api('/api/control');
    paint();
  } catch (e) {
    if (e.offline || e.status >= 500) paintAsleep(); else C.showToast(e.message, 'error');
  } finally {
    btn.disabled = false;
    if (C.current() === 'control' && document.visibilityState === 'visible') timer = setTimeout(load, REFRESH_MS);
  }
}

// What the always-on helper knows (last seen, recent updates), shown at once and when the PC does not answer
function paintFromHelper() {
  const st = C.status()?.status;
  const log = st?.log?.length ? st.log.map((l) => l.replace(/^\S+T(\d\d:\d\d)\S* \[updater\] /, '$1  ')).join('\n') : 'No updates yet.';
  C.$('ct-log').textContent = log;
  if (!data) C.$('ct-gauges').innerHTML = '<p class="empty">Asking your PC…</p>';
}
function paintAsleep() {
  const r = C.status(); const st = r?.status;
  C.$('ct-asleep').hidden = false; tell({ asleep: true, seen: st?.lastSeen ? C.ago(st.lastSeen) : '' });
  C.$('ct-asleep-text').textContent = st?.lastSeen ? `Last seen ${C.ago(st.lastSeen)}. Everything here comes back when it's on.` : "Everything here comes back when it's on.";
  C.$('ct-body').hidden = true;
  C.$('ct-remote-asleep').hidden = false;
}

function gauge(label, big, p, sub, cls = '') {
  return `<div class="card ct-g ${cls}"><span class="ct-label">${C.esc(label)}</span><span class="ct-big">${C.esc(big)}</span>
    <span class="bar"><span class="bar-fill ct-fill ${level(p)}" style="width:${p.toFixed(1)}%"></span></span><span class="ct-sub">${C.esc(sub)}</span></div>`;
}
function row(k, v, cls = '') { return `<div class="kv ${cls}"><span>${C.esc(k)}</span><span>${C.esc(v)}</span></div>`; }

function paint() {
  const d = data;
  C.$('ct-asleep').hidden = true; C.$('ct-body').hidden = false; tell({ data: d });
  paintFromHelper();
  const memUsed = d.memory.total - d.memory.free;
  const g = [gauge('CPU', `${d.cpu ?? '--'}%`, Number(d.cpu) || 0, 'In use right now'),
    gauge('Memory', `${Math.round(pct(memUsed, d.memory.total))}%`, pct(memUsed, d.memory.total), `${C.fmtBytes(memUsed)} of ${C.fmtBytes(d.memory.total)}`)];
  if (d.gpu) g.push(gauge('Graphics', d.gpu.temp != null ? `${Math.round(d.gpu.temp)}°C` : `${d.gpu.load ?? '--'}%`, Number(d.gpu.load) || 0, `${d.gpu.load ?? '--'}% busy · ${C.fmtBytes(d.gpu.memUsed || 0)} / ${C.fmtBytes(d.gpu.memTotal || 0)}`, d.gpu.temp >= 83 ? 'hot' : ''));
  for (const k of d.disks) g.push(gauge(`Free on ${k.id}${k.name ? ` (${k.name})` : ''}`, C.fmtBytes(k.free), pct(k.size - k.free, k.size), `${Math.round(pct(k.size - k.free, k.size))}% full of ${C.fmtBytes(k.size)}`, 'ct-disk'));
  C.$('ct-gauges').innerHTML = g.join('');

  const t = d.tunnel; const lr = t.lastRestart;
  const tunnel = `${t.state === 'Running' ? 'Running' : t.state}${lr?.at ? ` · restarted ${C.ago(lr.at)}${lr.ok ? '' : ' (did not come back by itself)'}` : ''}`;
  const sd = d.shutdowns;
  const rows = [
    ...(d.early ? [row('Signed in', 'Nobody yet, The Lair runs all the same. Remote PC works once you sign in')] : []),
    row('Windows running for', d.boot ? span(Date.now() - d.boot) : 'unknown'),
    row('Unexpected shutdowns', sd.count ? `${sd.count} in 30 days · last on ${day(sd.last)}` : 'None in 30 days', sd.count && Date.now() - sd.last < 7 * 864e5 ? 'warn' : ''),
    row('Windows updates', d.updatesWaiting ? 'Waiting for a restart' : 'No restart needed', d.updatesWaiting ? 'warn' : ''),
    row('Tunnel', tunnel, t.state !== 'Running' ? 'warn' : ''),
    row('Lair server', `Running for ${span(d.lair.uptime * 1000)} · ${C.fmtBytes(d.lair.memory)}${d.lair.version ? ` · ${d.lair.version}` : ''}`),
    row('Last phone backup', d.lastBackup?.at ? `${C.ago(d.lastBackup.at)}${d.lastBackup.phone ? ` · ${d.lastBackup.phone}` : ''}` : 'None yet'),
  ];
  if (d.usage) rows.push(row('Lair storage', `${C.fmtBytes(d.usage.used)} of ${C.fmtBytes(d.usage.quota)}`, pct(d.usage.used, d.usage.quota) > 90 ? 'warn' : ''));
  // The Lair looks after itself (lair-server heal.js): what it could not mend, and the last thing it did mend
  if (d.heal) {
    for (const x of d.heal.now) rows.unshift(row(x.title, x.text, 'warn'));
    const m = d.heal.mended.find((x) => Date.now() - x.at < 30 * 864e5); rows.push(row('Mended by itself', m ? `${when(m.at)}: ${m.text}` : 'Nothing needed it in 30 days'));
  }
  C.$('ct-health').innerHTML = rows.join('');

  C.$('ct-apps').innerHTML = d.apps.length ? d.apps.map((a) => `<div class="ct-app"><span class="ct-app-text"><b>${C.esc(a.label)}</b><small>${C.esc(C.fmtBytes(a.mem))} of memory${a.count > 1 ? ` · ${a.count} parts` : ''}</small></span>
      <button class="btn" data-close="${C.esc(a.name)}">Close</button></div>`).join('')
    : '<p class="empty">No apps open on the PC.</p>';
  C.$('ct-tunnel-sub').textContent = t.canRestart ? 'If The Lair is slow or keeps dropping from outside' : 'Needs a one-time OK on the PC';
  C.$('ct-updated').textContent = `Updated ${new Date(d.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Dubai' })}`;
}

// After a restart The Lair is away for a few seconds: ask again once it should be back
function comeBack(seconds) {
  clearTimeout(timer); data = null;
  C.$('ct-gauges').innerHTML = `<p class="empty">Back in about ${seconds} seconds…</p>`;
  timer = setTimeout(load, seconds * 1000);
}
async function restartLair() {
  if (!(await C.showConfirm('Restart The Lair?', 'The Lair server on your PC starts again. Music, videos and uploads pause for about 10 seconds; a video being saved from a link stops.', 'Restart'))) return;
  try { const r = await C.postJSON('/api/control/restart-lair', {}); C.showToast('Restarting The Lair…'); comeBack(r.back || 10); }
  catch (e) { C.showToast(e.message, 'error'); }
}
async function restartTunnel() {
  if (data && !data.tunnel.canRestart) return tunnelSetup();
  if (!(await C.showConfirm('Restart the tunnel?', 'The tunnel connects your PC to the internet. The Lair is away for about 15 seconds while it starts again.', 'Restart'))) return;
  try { const r = await C.postJSON('/api/control/restart-tunnel', {}); C.showToast('Restarting the tunnel…'); comeBack(r.back || 15); }
  catch (e) { if (e.status === 409) tunnelSetup(); else C.showToast(e.message, 'error'); }
}
function tunnelSetup() {
  const sid = data?.tunnel?.user; if (!/^S-1-[0-9-]+$/.test(sid || '')) return C.showToast('Open the Control room again while the PC is on.', 'error');
  const cmd = tunnelOk(sid);
  const body = C.openSheet('One-time OK for the tunnel', `<div class="sheet-group ct-setup"><p>Windows only lets an administrator restart the tunnel. Do this once at the PC, and the button works from anywhere after that. It only allows starting and stopping the tunnel, nothing else.</p>
    <ol><li>On the PC, right-click Start › <b>Terminal (Admin)</b> and say Yes.</li><li>Paste this and press Enter:</li></ol>
    <pre class="log ct-code">${C.esc(cmd)}</pre><button class="btn" id="ct-copy">Copy</button><p class="soft">It should say <b>SUCCESS</b>. Then open the Control room again.</p></div>`);
  body.querySelector('#ct-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(cmd); C.showToast('Copied', 'success'); } catch { C.showToast("Couldn't copy. Select the text instead.", 'error'); }
  });
}
async function closeApp(name) {
  const a = data?.apps.find((x) => x.name === name); if (!a) return;
  if (!(await C.showConfirm(`Close ${a.label}?`, 'It closes on the PC straight away. Anything not saved in it is lost.', 'Close'))) return;
  try { const r = await C.postJSON('/api/control/close-app', { name }); C.showToast(`Closed ${a.label} · ${C.fmtBytes(r.freed || a.mem)} freed`, 'success'); load(); }
  catch (e) { C.showToast(e.message, 'error'); load(); }
}
