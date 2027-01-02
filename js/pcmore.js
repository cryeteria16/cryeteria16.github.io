// Control room extras (13 Dec 2026): Incoming (sort what arrived into the Gallery), From Google (25 Dec 2026: the
// archives Google hands over, brought into the Gallery and the Vault), the Jobs board and Who's on your Wi-Fi.
// Owner only, loaded by control.js. The PC side: lair-server incoming.js, takeout.js, jobs.js, network.js.
// Each part hides itself when the PC does not answer it (asleep, or a PC that has not updated yet).
// Asking: once when the Control room opens; Incoming and Jobs again every 3 s only while something of theirs is running;
// the Wi-Fi list only when opened or on "Look again" (the PC pings the network for it).
import { size } from './transfers.js?v=6';

let C; let on = false; let timer = null;
let inc = null; let jobs = null; let net = null; let speed = null; let gg = null; let ggHtml = ''; let scr = null;

const n = (x) => Number(x || 0).toLocaleString('en-GB');
const plural = (x, w) => `${n(x)} ${w}${x === 1 ? '' : 's'}`;

export function init(deps) {
  C = deps;
  C.$('ct-in').addEventListener('click', onIncoming);
  C.$('ct-gg').addEventListener('click', onGoogle);
  C.$('ct-jobs').addEventListener('click', onJob);
  C.$('ct-scr').addEventListener('click', onScreen);
  C.$('ct-net').addEventListener('click', onNet);
  C.$('ct-net-again').addEventListener('click', () => loadNet(true));
  C.$('ct-net-speed').addEventListener('click', testSpeed);
}
// Each part has a switch per person (1 Jan 2027): what someone was not given is not asked for, so its card stays away
const may = (a) => !C.may || C.may(a); const ask = (a, p) => (may(a) ? C.api(p) : Promise.reject(new Error('off')));
export function show() { on = true; tick(); if (may('network')) loadNet(false); else C.$('ct-net-wrap').hidden = true; }
export function hide() { on = false; clearTimeout(timer); }

const GG_BUSY = ['reading', 'bringing', 'finishing'];
const ggGoing = () => !!gg?.job && GG_BUSY.includes(gg.job.state);
const busy = () => (inc?.items || []).some((i) => i.state === 'sorting' || i.state === 'waiting') || (jobs?.jobs || []).some((j) => j.state === 'running') || ggGoing();
async function tick() {
  clearTimeout(timer);
  if (!on || C.current() !== 'control') return;
  const [a, b, g, s] = await Promise.allSettled([C.api('/api/incoming'), ask('jobs', '/api/jobs'), ask('takeout', '/api/takeout'), ask('screen', '/api/screen')]);
  scr = s.status === 'fulfilled' && s.value?.installed ? s.value : null; paintScreen();
  inc = a.status === 'fulfilled' ? a.value : null; jobs = b.status === 'fulfilled' ? b.value : null; gg = g.status === 'fulfilled' && Array.isArray(g.value?.items) ? g.value : null;
  paintIncoming(); paintGoogle(); paintJobs();
  if (on && document.visibilityState === 'visible') timer = setTimeout(tick, busy() ? 3000 : 20000);
}

// ---------- Incoming ----------
function incomingRow(it) {
  const j = it.job; const last = it.last; const esc = C.esc;
  let sub = `${it.label} · ${it.media ? `${plural(it.media, 'photo or video').replace('photo or videos', 'photos and videos')}, ` : ''}${size(it.bytes)}`;
  let extra = ''; let btn = '';
  if (it.state === 'arriving') sub += ' · still arriving';
  else if (it.state === 'sorting' || it.state === 'waiting') {
    const pct = j.total ? (j.done / j.total) * 100 : 0;
    extra = `<span class="bar tx-bar"><span class="bar-fill" style="width:${pct.toFixed(1)}%"></span></span><span class="tx-sub">Filing ${n(j.done)} of ${n(j.total)} into the Gallery</span>`;
  } else {
    if (last) {
      const bits = [`${n(last.moved)} filed into the Gallery`];
      if (last.dups) bits.push(`${n(last.dups)} already there`);
      if (last.failed) bits.push(`${n(last.failed)} could not be filed`);
      extra = `<span class="tx-sub">${esc(bits.join(' · '))}. ${last.left ? `${plural(last.left, 'other file')} left here.` : 'Nothing is left here.'}</span>`;
    }
    if (it.media) btn += `<button class="btn" data-sort>${last ? 'Sort the rest' : 'Sort into the Gallery'}</button>`;
    if (last) btn += '<button class="pill-btn" data-remove>Remove what is left</button>';
    if (!it.media && !last) sub += ' · nothing to sort';
  }
  return `<div class="tx pm-in" data-name="${esc(it.name)}"><div class="tx-top"><b class="tx-name">${esc(it.name)}</b></div><span class="tx-sub">${esc(sub)}</span>${extra}${btn ? `<span class="tx-acts">${btn}</span>` : ''}</div>`;
}
function paintIncoming() {
  const wrap = C.$('ct-in-wrap');
  wrap.hidden = !inc || !inc.items.length;
  if (!wrap.hidden) C.$('ct-in').innerHTML = inc.items.map(incomingRow).join('');
}
async function onIncoming(e) {
  const row = e.target.closest('.pm-in'); if (!row) return;
  const name = row.dataset.name; const it = inc?.items.find((i) => i.name === name); if (!it) return;
  try {
    if (e.target.closest('[data-sort]')) {
      if (!(await C.showConfirm(`Sort ${name} into the Gallery?`, `${plural(it.media, 'photo or video').replace('photo or videos', 'photos and videos')} (${size(it.mediaBytes)}) move into Photos › Imported › ${name}, in a folder per month, dated by when each was taken. Ones already in the Gallery are skipped. Other files stay where they are.`, 'Sort'))) return;
      inc = await C.postJSON('/api/incoming/sort', { name }); paintIncoming(); tick();
    } else if (e.target.closest('[data-remove]')) {
      const left = it.last?.left ?? it.files;
      if (!(await C.showConfirm(`Remove what is left of ${name}?`, `${plural(left, 'file')} still in Incoming ${left === 1 ? 'is' : 'are'} deleted from the PC for good: things that are not photos or videos, and copies of ones already in the Gallery. What was filed into the Gallery stays.`, 'Remove'))) return;
      inc = await C.postJSON('/api/incoming/remove', { name }); paintIncoming(); C.showToast('Removed from Incoming', 'success');
    }
  } catch (err) { C.showToast(err.message, 'error'); tick(); }
}

// ---------- From Google ----------
// One row for the whole export, however many parts it came in. The steps for asking Google stay folded under it.
const GG_HOW = '<details class="gg-how"><summary>How to get your files from Google</summary><ol>'
  + '<li>On the PC, open <a href="https://takeout.google.com" target="_blank" rel="noopener">takeout.google.com</a> and sign in to Google.</li>'
  + '<li>Press “Deselect all”, then tick only Google Photos and Drive.</li>'
  + '<li>On the next step choose file type .zip and file size 50 GB, keep “Export once”, and press “Create export”.</li>'
  + '<li>Google sends an e-mail when the export is ready, hours or sometimes days later. Download every part into the PC’s Downloads folder.</li>'
  + '<li>Come back here. The files show up by themselves, and one button brings them in.</li></ol></details>';
const ggBytes = (l) => l.reduce((a, i) => a + i.bytes, 0);
function ggSum(l) {
  const bits = [`${n(l.photos)} photos and videos into the Gallery (Photos › Google)`];
  if (l.dups + l.same) bits.push(`${n(l.dups + l.same)} you already had`);
  if (l.bin) bits.push(`${n(l.bin)} from Google’s bin left out`);
  if (l.files) bits.push(`${plural(l.files, 'file')} into the Vault (Files › Google)`);
  if (l.had) bits.push(`${plural(l.had, 'file')} already there`);
  if (l.favs) bits.push(`${plural(l.favs, 'favourite')} marked`);
  if (l.failed) bits.push(`${n(l.failed)} could not be read`);
  return `${bits.join(' · ')}.`;
}
function paintGoogle() {
  const wrap = C.$('ct-gg-wrap'); wrap.hidden = !gg; if (!gg) return;
  if (!wrap.closest('#cs') && ggGoing() !== (wrap.parentElement === C.$('ct-body'))) { if (ggGoing()) C.$('ct-in-wrap').after(wrap); else C.$('ct-net-wrap').after(wrap); }
  const esc = C.esc; const j = gg.job; const zips = gg.items.filter((i) => i.state !== 'other');
  const ready = zips.filter((i) => i.state === 'ready'); const coming = zips.filter((i) => i.state === 'arriving'); const brought = zips.filter((i) => i.state === 'brought');
  let sub; let extra = ''; let btn = '';
  if (!zips.length) sub = gg.items.length ? 'These are .tgz files. Ask Google for the export again and choose .zip.' : 'Nothing from Google is on the PC yet.';
  else sub = `${plural(zips.length, 'file')} from Google on the PC · ${size(ggBytes(zips))}${coming.length ? ' · still arriving' : ''}`;
  if (ggGoing()) {
    const pct = j.all ? Math.min(100, (j.now / j.all) * 100) : 0;
    const what = j.state === 'reading' ? `Reading Google’s notes: ${n(j.read)}` : j.state === 'finishing' ? 'Finishing' : `Part ${n(Math.min(j.parts, j.partsDone + 1))} of ${n(j.parts)} · ${n(j.photos)} photos and videos in, ${n(j.dups + j.same)} already here · ${plural(j.files, 'file')}`;
    extra = `<span class="bar tx-bar"><span class="bar-fill" style="width:${pct.toFixed(1)}%"></span></span><span class="tx-sub">${esc(what)}</span>`;
    btn = '<button class="pill-btn" data-stop>Stop</button>';
  } else {
    const paused = !!j && (j.state === 'stopped' || j.state === 'failed');
    if (j && j.state === 'failed') extra = `<span class="tx-sub">${esc(j.error || 'It stopped.')}</span>`;
    else if (j && j.state === 'stopped') extra = '<span class="tx-sub">Stopped part of the way. It carries on from where it was.</span>';
    else if (gg.last) extra = `<span class="tx-sub">${esc(ggSum(gg.last))}</span>`;
    if (ready.length && !coming.length) btn += `<button class="btn" data-bring>${paused ? 'Carry on' : 'Bring into The Lair'}</button>`;
    if (brought.length) btn += `<button class="pill-btn" data-clear>Remove Google’s files from the PC (${size(ggBytes(brought))})</button>`;
  }
  const html = `<div class="tx pm-in"><div class="tx-top"><b class="tx-name">Google Photos and Drive</b></div><span class="tx-sub">${esc(sub)}</span>${extra}${btn ? `<span class="tx-acts">${btn}</span>` : ''}${ggGoing() ? '' : GG_HOW}</div>`;
  if (html === ggHtml) return; // the same as on screen: the steps stay open while they are being read
  const open = !!C.$('ct-gg').querySelector('details[open]');
  ggHtml = html; C.$('ct-gg').innerHTML = html;
  if (open) C.$('ct-gg').querySelector('details')?.setAttribute('open', '');
}
async function onGoogle(e) {
  if (!gg) return;
  const zips = gg.items.filter((i) => i.state !== 'other');
  try {
    if (e.target.closest('[data-bring]')) {
      const ready = zips.filter((i) => i.state === 'ready');
      if (!(await C.showConfirm('Bring Google’s files into The Lair?', `${plural(ready.length, 'file')} (${size(ggBytes(ready))}) ${ready.length === 1 ? 'is' : 'are'} read where ${ready.length === 1 ? 'it lies' : 'they lie'} on the PC. Photos and videos go into the Gallery under Photos › Google, a folder per month; the ones you already have are skipped. Everything else goes into the Vault under Files › Google. Google’s files are not changed. A big export takes hours, and it carries on by itself if the PC restarts.`, 'Bring in'))) return;
      gg = await C.postJSON('/api/takeout/start', {}); paintGoogle(); tick();
    } else if (e.target.closest('[data-stop]')) {
      gg = await C.postJSON('/api/takeout/stop', {}); paintGoogle(); tick();
    } else if (e.target.closest('[data-clear]')) {
      const brought = zips.filter((i) => i.state === 'brought');
      if (!(await C.showConfirm('Remove Google’s files from the PC?', `${plural(brought.length, 'file')} (${size(ggBytes(brought))}) that ${brought.length === 1 ? 'has' : 'have'} been brought in ${brought.length === 1 ? 'is' : 'are'} deleted from the PC for good. What ${brought.length === 1 ? 'it' : 'they'} held stays in The Lair, and Google keeps its own copy.`, 'Remove'))) return;
      gg = await C.postJSON('/api/takeout/remove', {}); paintGoogle(); C.showToast('Removed from the PC', 'success');
    }
  } catch (err) { C.showToast(err.message, 'error'); tick(); }
}

// ---------- The iPhone's screen in a window on the PC (26 Dec 2026; PC side screen.js, the free uxplay-windows) ----------
function paintScreen() {
  const b = C.$('ct-scr'); b.hidden = !scr; if (!scr) return;
  b.setAttribute('aria-pressed', String(!!scr.on));
  C.$('ct-scr-sub').textContent = scr.on ? `Ready. On the iPhone: Control Centre, Screen Mirroring, ${scr.name}. Press here to switch it off` : 'Off. Press to get the PC ready, on your home Wi-Fi';
}
async function onScreen() {
  const b = C.$('ct-scr'); if (b.disabled) return; b.disabled = true;
  try { scr = await C.postJSON('/api/screen', { on: !scr.on }); paintScreen(); }
  catch (e) { C.showToast(e.message, 'error'); }
  finally { b.disabled = false; }
}

// ---------- Jobs board ----------
function jobRow(j) {
  const esc = C.esc; const b = j.busy;
  const running = j.state === 'running' || !!b;
  let sub = j.about;
  if (b && b.total) sub = `Working: ${n(b.done)} of ${n(b.total)}${b.name ? ` · ${b.name}` : ''}`;
  else if (b && b.pct != null) sub = `Working: ${Math.floor(b.pct)}%${b.name ? ` · ${b.name}` : ''}`;
  else if (j.state === 'running') sub = 'Running…';
  else if (j.last) sub = `${j.last.ok ? '' : 'Did not work: '}${j.last.note || (j.last.ok ? 'Done' : '')} · ${C.ago(j.last.at)}`;
  return `<div class="ct-app pm-job${j.last && !j.last.ok && !running ? ' failed' : ''}"><span class="ct-app-text"><b>${esc(j.name)}</b><small>${esc(sub)}</small></span>
    <button class="btn" data-job="${esc(j.id)}"${running ? ' disabled' : ''}>${running ? 'Running' : 'Run'}</button></div>`;
}
function paintJobs() {
  C.$('ct-jobs-wrap').hidden = !jobs;
  if (jobs) C.$('ct-jobs').innerHTML = jobs.jobs.map(jobRow).join('');
}
async function onJob(e) {
  const b = e.target.closest('[data-job]'); if (!b) return;
  b.disabled = true;
  try { jobs = await C.postJSON('/api/jobs/run', { id: b.dataset.job }); paintJobs(); setTimeout(tick, 800); }
  catch (err) { C.showToast(err.message, 'error'); tick(); }
}

// ---------- Who's on your Wi-Fi ----------
const mbps = (bps) => (bps >= 1e8 ? `${Math.round(bps / 1e6)}` : `${(bps / 1e6).toFixed(1)}`);
function deviceRow(d) {
  const esc = C.esc;
  const title = d.name || d.host || (d.role === 'router' ? 'Router' : 'Unnamed device');
  const bits = [d.ip];
  if (d.name && d.host) bits.push(d.host);
  if (d.role === 'router' && d.name) bits.push('router');
  if (d.private) bits.push('private address');
  bits.push(d.around ? 'on now' : d.last ? `last seen ${C.ago(d.last)}` : 'not seen');
  return `<div class="ct-app pm-dev${d.around ? '' : ' away'}" data-mac="${esc(d.mac)}"><span class="pm-dot ${d.around ? 'on' : ''}"></span><span class="ct-app-text"><b>${esc(title)}${d.isNew ? '<span class="pm-new">New</span>' : ''}</b><small>${esc(bits.join(' · '))}</small></span>
    <button class="pill-btn" data-name>${d.name ? 'Rename' : 'Name'}</button>${d.around ? '' : '<button class="pill-btn" data-forget>Forget</button>'}</div>`;
}
function paintNet() {
  C.$('ct-net-wrap').hidden = !net;
  if (!net) return;
  const here = net.devices.filter((d) => d.around).length; const fresh = net.devices.filter((d) => d.isNew).length;
  const link = [`${plural(here, 'device')} on now`];
  if (fresh) link.push(`${fresh} not seen before`);
  if (net.link.internet != null) link.push(`internet answers in ${net.link.internet} ms`);
  if (speed) link.push(`${mbps(speed.down)} Mbps down, ${mbps(speed.up)} Mbps up`);
  C.$('ct-net-sum').textContent = link.join(' · ');
  C.$('ct-net').innerHTML = net.devices.length ? net.devices.map(deviceRow).join('') : '<p class="empty">No devices found.</p>';
}
async function loadNet(fresh) {
  const b = C.$('ct-net-again'); b.disabled = true;
  if (fresh || !net) { C.$('ct-net-wrap').hidden = false; C.$('ct-net-sum').textContent = 'Looking around the network…'; } // the first look takes a few seconds
  try { net = await C.api(`/api/network${fresh ? '?fresh=1' : ''}`); }
  catch (e) { if (fresh) C.showToast(e.message, 'error'); else net = null; }
  finally { b.disabled = false; paintNet(); }
}
async function testSpeed() {
  const b = C.$('ct-net-speed'); b.disabled = true; b.textContent = 'Testing…';
  try { speed = await C.postJSON('/api/network/speed', {}); paintNet(); }
  catch (e) { C.showToast(e.message, 'error'); }
  finally { b.disabled = false; b.textContent = 'Test speed'; }
}
async function onNet(e) {
  const row = e.target.closest('.pm-dev'); if (!row) return;
  const mac = row.dataset.mac; const d = net?.devices.find((x) => x.mac === mac); if (!d) return;
  try {
    if (e.target.closest('[data-name]')) {
      const name = await C.askText('Name this device', d.name || d.host || '', 'Save', 'For example: My iPhone');
      if (name === null || name === undefined) return;
      net = await C.postJSON('/api/network/name', { mac, name: String(name).trim() }); paintNet();
    } else if (e.target.closest('[data-forget]')) {
      net = await C.postJSON('/api/network/forget', { mac }); paintNet();
    }
  } catch (err) { C.showToast(err.message, 'error'); }
}
