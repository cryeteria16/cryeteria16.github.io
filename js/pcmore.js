// Control room extras (13 Dec 2026, his picks): Incoming (sort what arrived into the Gallery), the Jobs board and
// Who's on your Wi-Fi. Owner only, loaded by control.js. The PC side: lair-server incoming.js, jobs.js, network.js.
// Each part hides itself when the PC does not answer it (asleep, or a PC that has not updated yet).
// Asking: once when the Control room opens; Incoming and Jobs again every 3 s only while something of theirs is running;
// the Wi-Fi list only when opened or on "Look again" (the PC pings the network for it).
import { size } from './transfers.js?v=2';

let C; let on = false; let timer = null;
let inc = null; let jobs = null; let net = null; let speed = null;

const n = (x) => Number(x || 0).toLocaleString('en-GB');
const plural = (x, w) => `${n(x)} ${w}${x === 1 ? '' : 's'}`;

export function init(deps) {
  C = deps;
  C.$('ct-in').addEventListener('click', onIncoming);
  C.$('ct-jobs').addEventListener('click', onJob);
  C.$('ct-net').addEventListener('click', onNet);
  C.$('ct-net-again').addEventListener('click', () => loadNet(true));
  C.$('ct-net-speed').addEventListener('click', testSpeed);
}
export function show() { on = true; tick(); loadNet(false); }
export function hide() { on = false; clearTimeout(timer); }

const busy = () => (inc?.items || []).some((i) => i.state === 'sorting' || i.state === 'waiting') || (jobs?.jobs || []).some((j) => j.state === 'running');
async function tick() {
  clearTimeout(timer);
  if (!on || C.current() !== 'control') return;
  const [a, b] = await Promise.allSettled([C.api('/api/incoming'), C.api('/api/jobs')]);
  inc = a.status === 'fulfilled' ? a.value : null; jobs = b.status === 'fulfilled' ? b.value : null;
  paintIncoming(); paintJobs();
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
