// Control room: looking after the PC (25 Dec 2026). Three sections, owner only, loaded by control.js:
//   Disks       what each drive reports about itself, with one verdict: Healthy, Worth watching or Failing
//   Programs    programs with a newer version, updated one at a time on the PC
//   Free space  what the usual leftovers take, and clearing the ticked ones
// The PC side is lair-server pccare.js. Each section hides itself when the PC does not answer it (asleep, or a PC
// that has not updated yet). Asking: once when the Control room opens; again every 3 s only while a program is
// updating or the leftovers are being measured or cleared, and only while the Control room is open and on screen.
// Every action asks first with the page's own dialog. Styles: css/pccare.css, added by this file.

let C; let on = false; let timer = null; let built = false; let gone = false; let lastAsk = 0;
let disks = null; let progs = null; let clean = null;
let ticks = null; // which leftovers are ticked; null until the first answer
let sawClear = 0; // the last finished clean-up already told about

const TERMS = 'lair.pcc.terms'; // set once the note about licence terms has been shown on this device
const VERDICT = { ok: 'Healthy', watch: 'Worth watching', fail: 'Failing' };
const n = (x) => Number(x || 0).toLocaleString('en-GB');
const plural = (x, w) => `${n(x)} ${w}${x === 1 ? '' : 's'}`;
const gb = (b) => (b >= 1e12 ? `${(b / 1e12).toFixed(b >= 1e13 ? 0 : 1)} TB` : `${Math.round(b / 1e9)} GB`); // the size on the drive's own label

export function init(deps) {
  C = deps;
  if (built) return; built = true;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('../css/pccare.css?v=2', import.meta.url).href; document.head.append(css);
  const box = document.createElement('div'); box.id = 'pcc';
  box.innerHTML = `<div id="pcc-disks-wrap" hidden>
      <div class="pm-head"><h2 class="section-title">Disks</h2><span class="pm-head-btns"><button class="pill-btn" id="pcc-disk-more" hidden>Wear and temperature</button></span></div>
      <p class="soft pm-sum" id="pcc-disks-sum"></p>
      <div class="card ct-list pcc-list" id="pcc-disks"></div>
    </div>
    <div id="pcc-progs-wrap" hidden>
      <div class="pm-head"><h2 class="section-title">Program updates</h2><span class="pm-head-btns"><button class="pill-btn" id="pcc-look">Look again</button><button class="pill-btn" id="pcc-all" hidden>Update all</button></span></div>
      <p class="soft pm-sum" id="pcc-progs-sum"></p>
      <div class="card ct-list pcc-list" id="pcc-progs"></div>
    </div>
    <div id="pcc-clean-wrap" hidden>
      <div class="pm-head"><h2 class="section-title">Free space</h2><span class="pm-head-btns"><button class="pill-btn" id="pcc-measure">Measure again</button><button class="pill-btn" id="pcc-clear" hidden>Clear</button></span></div>
      <p class="soft pm-sum" id="pcc-clean-sum"></p>
      <div class="card ct-list pcc-list" id="pcc-clean"></div>
      <p class="soft pcc-foot" id="pcc-clean-how" hidden></p>
    </div>`;
  const before = C.$('ct-net-wrap') || C.$('ct-updated');
  if (before) before.before(box); else C.$('ct-body').append(box);
  C.$('pcc-disk-more').addEventListener('click', diskSetup);
  C.$('pcc-look').addEventListener('click', () => loadProgs(true));
  C.$('pcc-all').addEventListener('click', updateAll);
  C.$('pcc-progs').addEventListener('click', (e) => { const b = e.target.closest('[data-up]'); if (b) updateOne(b.dataset.up); });
  C.$('pcc-measure').addEventListener('click', () => loadClean(true));
  C.$('pcc-clear').addEventListener('click', clearTicked);
  C.$('pcc-clean').addEventListener('change', (e) => { const t = e.target.closest('input[data-tick]'); if (!t) return; ticks[t.dataset.tick] = t.checked; paintCleanHead(); });
}
export function show() {
  on = true;
  if (built && C.may && !C.may('pccare')) { for (const id of ['pcc-disks-wrap', 'pcc-progs-wrap', 'pcc-clean-wrap']) C.$(id).hidden = true; return; } // PC care has a switch of its own
  if (gone || !built) return;
  if (Date.now() - lastAsk < 15000 && !busy()) return; // coming back to the page a moment later asks nothing new
  lastAsk = Date.now();
  loadDisks(); tick(true);
}
export function hide() { on = false; clearTimeout(timer); }

const live = () => on && !gone && C.current() === 'control' && document.visibilityState === 'visible';
const moving = (j) => j && (j.state === 'waiting' || j.state === 'updating');
const old = (e) => { if (e && e.status === 404) { gone = true; for (const id of ['pcc-disks-wrap', 'pcc-progs-wrap', 'pcc-clean-wrap']) C.$(id).hidden = true; } };

const progsBusy = () => !!(progs && (progs.running || progs.state === 'looking' || progs.list.some((p) => moving(p.job))));
const cleanBusy = () => !!(clean && clean.state !== 'ready');
const busy = () => progsBusy() || cleanBusy();
const again = () => { clearTimeout(timer); if (live() && busy()) timer = setTimeout(tick, 3000); };
// Asks for both lists the first time, after that only for the one with something going on
async function tick(first) {
  clearTimeout(timer);
  if (!live()) return;
  const p = first === true || progsBusy(); const c = first === true || cleanBusy();
  const [a, b] = await Promise.allSettled([p ? C.api('/api/pccare/programs') : progs, c ? C.api('/api/pccare/clean') : clean]);
  // an answer that is not a list (an older PC behind something that answers for it) counts as nothing there
  if (a.status === 'fulfilled') progs = Array.isArray(a.value?.list) ? a.value : null; else { progs = null; old(a.reason); }
  if (b.status === 'fulfilled') clean = Array.isArray(b.value?.items) ? b.value : null; else { clean = null; old(b.reason); }
  if (gone) return;
  if (p) paintProgs();
  if (c) paintClean();
  again();
}

// ---------- Disks ----------
function diskRow(d) {
  const esc = C.esc;
  const facts = [d.kind, gb(d.size)];
  if (d.letters && d.letters.length) facts.push(d.letters.join(' '));
  const more = [];
  if (d.wear !== null && d.wear !== undefined) more.push(`${Math.round(d.wear)}% of its life used`);
  if (d.temp !== null && d.temp !== undefined) more.push(`${Math.round(d.temp)}°C`);
  if (d.hours !== null && d.hours !== undefined) more.push(`switched on for ${n(d.hours)} hours`);
  return `<div class="ct-app pcc-row pcc-disk ${esc(d.verdict)}"><span class="pcc-dot ${esc(d.verdict)}"></span><span class="ct-app-text"><b>${esc(d.name)}</b><small>${esc(facts.join(' · '))}</small><small class="pcc-why">${esc(d.why)}</small>${more.length ? `<small>${esc(more.join(' · '))}</small>` : ''}</span><span class="pcc-word ${esc(d.verdict)}">${VERDICT[d.verdict] || ''}</span></div>`;
}
function paintDisks() {
  const wrap = C.$('pcc-disks-wrap');
  wrap.hidden = !disks || !disks.drives.length;
  if (wrap.hidden) return;
  C.$('pcc-disks').innerHTML = disks.drives.map(diskRow).join('');
  const basic = disks.detail !== 'full';
  C.$('pcc-disk-more').hidden = !(basic && disks.setup);
  C.$('pcc-disks-sum').textContent = basic
    ? 'This is what Windows says about each drive. Wear, temperature and hours need a one-time OK at the PC.'
    : `What each drive reports about itself${disks.asOf ? `, read ${C.ago(disks.asOf)}` : ''}.`;
}
async function loadDisks() {
  try { disks = await C.api('/api/pccare/disks'); if (!Array.isArray(disks?.drives)) disks = null; } catch (e) { disks = null; old(e); }
  if (!gone) paintDisks();
}
// The one-time OK for the extra numbers: a small scheduled task on the PC that reads them every six hours.
function diskSetup() {
  const cmd = disks && disks.setup; if (!cmd) return;
  const body = C.openSheet('One-time OK for wear and temperature', `<div class="sheet-group ct-setup"><p>Windows only tells an administrator how worn a drive is, how warm it runs and how long it has been on. Do this once at the PC and Windows reads those numbers every six hours by itself, for the Control room to show. It only reads; nothing on the drives is changed.</p>
    <ol><li>On the PC, right-click Start › <b>Terminal (Admin)</b> and say Yes.</li><li>Paste this and press Enter:</li></ol>
    <pre class="log ct-code">${C.esc(cmd)}</pre><button class="btn" id="pcc-copy">Copy</button><p class="soft">It should say <b>SUCCESS</b> twice. Open the Control room again a minute later.</p></div>`);
  body.querySelector('#pcc-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(cmd); C.showToast('Copied', 'success'); } catch { C.showToast("Couldn't copy. Select the text instead.", 'error'); }
  });
}

// ---------- Programs ----------
const run = '<span class="bar pcc-run"><span class="bar-fill"></span></span>';
function progRow(p) {
  const esc = C.esc; const j = p.job;
  const vers = `${p.version} → ${p.available}`;
  let extra = ''; let btn = ''; let cls = '';
  if (j && j.state === 'updating') { extra = `${run}<small class="pcc-now">Updating on your PC…</small>`; cls = ' going'; }
  else if (j && j.state === 'waiting') { extra = '<small class="pcc-now">Waiting its turn</small>'; cls = ' going'; }
  else if (p.hold) extra = `<small>${esc(p.why)}</small>`;
  else {
    if (j && j.state === 'failed') { extra = `<small class="pcc-bad">Could not update. ${esc(j.note || '')}</small>`; cls = ' failed'; }
    else if (j && j.state === 'needs') { extra = `<small class="pcc-bad">${esc(j.note || 'Update it at the PC.')}</small>`; cls = ' failed'; }
    btn = `<button class="pill-btn" data-up="${esc(p.id)}">${j ? 'Try again' : 'Update'}</button>`;
  }
  return `<div class="ct-app pcc-row pcc-prog${cls}"><span class="ct-app-text"><b>${esc(p.name)}</b><small>${esc(vers)}</small>${extra}</span>${btn}</div>`;
}
function recentRow(j) {
  const esc = C.esc;
  const ok = j.state === 'done';
  return `<div class="ct-app pcc-row pcc-prog pcc-was${ok ? '' : ' failed'}"><span class="ct-app-text"><b>${esc(j.name)}</b><small>${esc(`${j.from} → ${j.to}`)} · ${esc(C.ago(j.at))}</small><small class="${ok ? '' : 'pcc-bad'}">${esc(j.note || (ok ? 'Updated.' : 'Could not update.'))}</small></span><span class="pcc-word ${ok ? 'ok' : 'watch'}">${ok ? 'Updated' : 'Not updated'}</span></div>`;
}
const canUpdate = () => (progs ? progs.list.filter((p) => !p.hold && !moving(p.job)) : []);
function paintProgs() {
  const wrap = C.$('pcc-progs-wrap');
  wrap.hidden = !progs;
  if (!progs) return;
  const sum = C.$('pcc-progs-sum'); const box = C.$('pcc-progs');
  const going = progs.list.filter((p) => moving(p.job)).length;
  C.$('pcc-look').disabled = progs.state === 'looking' || !!going || progs.running;
  C.$('pcc-all').hidden = going > 0 || canUpdate().length < 2;
  if (progs.state === 'missing') { sum.textContent = "Windows' own updater (winget) was not found on your PC."; box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  if (progs.state === 'looking' && !progs.list.length && !progs.recent.length) { sum.textContent = 'Looking for newer versions…'; box.innerHTML = `<div class="ct-app pcc-row">${run}</div>`; return; }
  const held = progs.list.filter((p) => p.hold).length;
  const bits = [];
  if (going) bits.push(`Updating ${plural(going, 'program')}, one at a time. This carries on with the page closed.`);
  else if (progs.list.length) bits.push(`${plural(progs.list.length, 'program')} ${progs.list.length === 1 ? 'has' : 'have'} a newer version${held ? `, ${held} of them left for the PC itself` : ''}.`);
  else bits.push('Every program is up to date.');
  if (!going && progs.at) bits.push(`Looked ${C.ago(progs.at)}.`);
  sum.textContent = bits.join(' ');
  box.innerHTML = (progs.list.map(progRow).join('') + progs.recent.map(recentRow).join('')) || '<p class="empty">Nothing to update.</p>';
}
async function loadProgs(fresh) {
  const b = C.$('pcc-look'); b.disabled = true;
  if (fresh) C.$('pcc-progs-sum').textContent = 'Looking for newer versions…';
  try { progs = await C.api(`/api/pccare/programs${fresh ? '?fresh=1' : ''}`); }
  catch (e) { if (fresh) C.showToast(e.message, 'error'); old(e); }
  if (gone) return;
  paintProgs(); again();
}
// Before the first update on a device the dialog also says what updating accepts.
const terms = () => { try { return localStorage.getItem(TERMS) ? '' : ' Updating a program accepts its own licence terms, the way installing it did.'; } catch { return ''; } };
const termsSeen = () => { try { localStorage.setItem(TERMS, '1'); } catch {} };
async function send(body) {
  try { progs = await C.postJSON('/api/pccare/programs/update', body); termsSeen(); paintProgs(); again(); }
  catch (e) { C.showToast(e.message, 'error'); loadProgs(false); }
}
async function updateOne(id) {
  const p = progs && progs.list.find((x) => x.id === id); if (!p || p.hold) return;
  if (!(await C.showConfirm(`Update ${p.name}?`, `It updates on your PC, quietly, from ${p.version} to ${p.available}. If it asks a question on the PC's own screen it is left for you there.${terms()}`, 'Update'))) return;
  send({ ids: [id] });
}
async function updateAll() {
  const list = canUpdate(); if (!list.length) return;
  const held = progs.list.filter((p) => p.hold).length;
  if (!(await C.showConfirm(`Update ${plural(list.length, 'program')}?`, `They update on your PC one at a time, quietly; it can take a while and carries on with this page closed. A program that asks a question on the PC's own screen is left for you there.${held ? ` ${held === 1 ? 'One is' : `${held} are`} left out because The Lair runs on ${held === 1 ? 'it' : 'them'}.` : ''}${terms()}`, 'Update all'))) return;
  send({ all: true });
}

// ---------- Free space ----------
const tickable = (i) => i.can === 'here' && i.bytes > 0;
function cleanRow(i) {
  const esc = C.esc;
  const size = i.bytes === null || i.bytes === undefined ? 'Not known' : i.bytes > 0 ? C.fmtBytes(i.bytes) : 'Empty';
  const can = tickable(i) && clean.state === 'ready';
  const box = i.can === 'here' ? `<input type="checkbox" data-tick="${esc(i.id)}"${ticks[i.id] && can ? ' checked' : ''}${can ? '' : ' disabled'} aria-label="${esc(i.name)}">` : '<span class="pcc-notick"></span>';
  const text = `<span class="ct-app-text"><b>${esc(i.name)}</b><small>${esc(i.about)}</small>${i.can === 'pc' ? '<small class="pcc-how">Cleared at the PC itself</small>' : ''}</span><span class="pcc-size">${esc(size)}</span>`;
  return i.can === 'here' ? `<label class="ct-app pcc-row pcc-clean${can ? '' : ' off'}">${box}${text}</label>` : `<div class="ct-app pcc-row pcc-clean atpc">${box}${text}</div>`;
}
const picked = () => (clean ? clean.items.filter((i) => tickable(i) && ticks[i.id]) : []);
function paintCleanHead() {
  const list = picked(); const total = list.reduce((a, i) => a + i.bytes, 0);
  const b = C.$('pcc-clear');
  b.hidden = !clean || clean.state !== 'ready' || !list.length;
  b.textContent = list.length ? `Clear ${C.fmtBytes(total)}` : 'Clear';
}
function paintClean() {
  const wrap = C.$('pcc-clean-wrap');
  wrap.hidden = !clean;
  if (!clean) return;
  if (!ticks) ticks = { temp: true, dumps: true, thumbs: true, bin: false }; // the Recycle Bin is never ticked for you
  const sum = C.$('pcc-clean-sum'); const box = C.$('pcc-clean');
  C.$('pcc-measure').disabled = clean.state !== 'ready';
  const last = clean.last;
  if (clean.state === 'ready' && last && last.at > sawClear) { // a clean-up ended (also one started from another device)
    if (sawClear) C.showToast(`${C.fmtBytes(last.freed)} freed on your PC`, 'success');
    sawClear = last.at;
  } else if (!sawClear) sawClear = last ? last.at : 1;
  if (clean.state === 'clearing') {
    const p = clean.progress || {};
    sum.textContent = `Clearing on your PC… ${C.fmtBytes(p.freed || 0)} freed so far. This carries on with the page closed.`;
  } else if (clean.state === 'measuring' && !clean.items.length) {
    sum.textContent = 'Measuring… the first time can take a minute or two.';
    box.innerHTML = `<div class="ct-app pcc-row">${run}</div>`; C.$('pcc-clean-how').hidden = true; paintCleanHead(); return;
  } else {
    const here = clean.items.filter(tickable).reduce((a, i) => a + i.bytes, 0);
    const atPc = clean.items.filter((i) => i.can === 'pc' && i.bytes > 0).reduce((a, i) => a + i.bytes, 0);
    const bits = [here ? `${C.fmtBytes(here)} can be cleared from here` : 'Nothing to clear from here'];
    if (atPc) bits.push(`${C.fmtBytes(atPc)} more at the PC itself`);
    let text = `${bits.join(', ')}.`;
    if (clean.state === 'measuring') text += ' Measuring again…';
    else if (clean.at) text += ` Measured ${C.ago(clean.at)}.`;
    if (last && last.at) text += ` Last cleared ${C.ago(last.at)}: ${C.fmtBytes(last.freed)} freed${last.skipped ? `, ${plural(last.skipped, 'file')} in use left alone` : ''}.`;
    sum.textContent = text;
  }
  const how = (clean.items.find((i) => i.can === 'pc' && i.how) || {}).how || '';
  C.$('pcc-clean-how').hidden = !how; C.$('pcc-clean-how').textContent = how;
  box.innerHTML = (clean.state === 'clearing' ? `<div class="ct-app pcc-row">${run}</div>` : '') + clean.items.map(cleanRow).join('');
  paintCleanHead();
}
async function loadClean(fresh) {
  const b = C.$('pcc-measure'); b.disabled = true;
  try { clean = await C.api(`/api/pccare/clean${fresh ? '?fresh=1' : ''}`); }
  catch (e) { if (fresh) C.showToast(e.message, 'error'); old(e); }
  if (gone) return;
  paintClean(); again();
}
async function clearTicked() {
  const list = picked(); if (!list.length) return;
  const total = list.reduce((a, i) => a + i.bytes, 0);
  const names = list.map((i) => i.name).join(', ');
  const bin = list.some((i) => i.id === 'bin');
  if (!(await C.showConfirm(`Clear ${C.fmtBytes(total)} on your PC?`, `This removes: ${names}. Files a program is using right now are left alone.${bin ? ' What is in the Recycle Bin can no longer be put back.' : ''} It cannot be undone.`, 'Clear'))) return;
  try { clean = await C.postJSON('/api/pccare/clean', { ids: list.map((i) => i.id) }); paintClean(); again(); }
  catch (e) { C.showToast(e.message, 'error'); loadClean(false); }
}
