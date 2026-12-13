// What is arriving on the home PC, live (13 Dec 2026, his ask: "a live progress bar ... for stuff going on at home pc").
// A card on Home (only while something is coming in) and a list at the top of the Control room. Owner only.
// The PC side is lair-server transfers.js: it watches the home network share and the PC's own jobs (GET /api/transfers).
// The computer sending the files never tells the PC how big the whole copy is, so a bar needs the size typed once
// (POST /api/transfers/target, in GB as a Mac or Windows shows it); without it the card shows what has arrived and how fast.

const GB = 1e9; // as Finder and the Files app count them
export const size = (b) => (b >= 100 * GB ? `${Math.round(b / GB)} GB` : b >= GB ? `${(b / GB).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : "under 1 MB");
const speed = (bps) => (bps >= 1e7 ? `${Math.round(bps / 1e6)} MB/s` : bps >= 1e6 ? `${(bps / 1e6).toFixed(1)} MB/s` : `${Math.round(bps / 1e3)} KB/s`);
function left(s) {
  const m = Math.max(1, Math.ceil(s / 60)); if (m < 60) return `about ${m} min left`;
  const h = Math.floor(m / 60); return `about ${h} h${m % 60 && h < 10 ? ` ${m % 60} min` : ''} left`;
}
const since = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`; };
const STATE = { copying: 'Copying', stalled: 'Stopped', done: 'Finished', quiet: 'Nothing new' };
// Home's small cross (13 Dec 2026, his ask: "click a tiny cross to remove any unwanted notifications of the sort"). The card is a
// button, so the cross is a span; js/lair.js catches it. A copy is hidden on the PC until something new arrives in it; a job
// (converting, saving) is hidden on this device until that kind of job is over.
const cross = (attr, what, esc) => `<span class="tx-x" role="button" tabindex="0" data-tx-x ${attr} aria-label="Remove ${esc(what)} from this card" title="Remove">\u00d7</span>`;
const JOB = { iphone: 'Converting to MP4', link: 'Saving from a link', copy: 'Copying into the Vault' };

// Home's card: files coming in, or only the PC's own jobs (converting films is not a download)?
export const title = (d) => (d && !d.items.some((i) => i.state === 'copying' || i.state === 'stalled') && d.jobs.length ? 'Working on your PC' : 'Arriving on your PC');
// Is there anything worth a card on Home?
export const busy = (d) => !!d && (d.items.some((i) => i.state === 'copying' || i.state === 'stalled') || d.jobs.length > 0);

function line(it) {
  const pct = it.target ? Math.min(100, (it.bytes / it.target) * 100) : null;
  const parts = [it.target ? `${size(it.bytes)} of ${size(it.target)} · ${Math.floor(pct)}%` : `${size(it.bytes)} arrived`];
  if (it.state === 'copying' && it.rate) parts.push(speed(it.rate));
  if (it.eta) parts.push(left(it.eta));
  if (it.state === 'stalled' || it.state === 'quiet') parts.push(`nothing new for ${since(it.last)}`);
  if (it.state === 'done') parts.push(`${it.files.toLocaleString('en-GB')} files`);
  return { pct, text: parts.join(' · ') };
}

// One item. full = the Control room (size box, hide); otherwise the short Home version.
function itemHtml(it, esc, full) {
  const { pct, text } = line(it);
  const bar = pct !== null ? `<span class="bar tx-bar"><span class="bar-fill tx-fill ${it.state}" style="width:${pct.toFixed(1)}%"></span></span>`
    : it.state === 'copying' ? '<span class="bar tx-bar"><span class="tx-flow"></span></span>' : '';
  let extra = '';
  if (full) {
    if (it.current) extra += `<span class="tx-file">Now: ${esc(it.current)}</span>`;
    if (it.state === 'stalled') extra += '<span class="tx-hint">If the copy stopped with a message, fix that file and resume it.</span>';
    extra += `<span class="tx-acts"><button class="pill-btn" data-tx-hide>Hide</button>
      <button class="pill-btn" data-tx-size>${it.target ? 'Change size' : 'Add the size for a progress bar'}</button></span>
      <form class="tx-size" hidden><label>Whole copy is <input type="text" inputmode="decimal" autocomplete="off" placeholder="252" aria-label="Size in GB"> GB</label>
      <button class="btn" type="submit">Set</button>${it.target ? '<button class="pill-btn" type="button" data-tx-clear>Remove</button>' : ''}</form>`;
  }
  return `<div class="tx" data-name="${esc(it.name)}"><div class="tx-top"><b class="tx-name">${esc(it.name)}</b><span class="tx-state ${it.state}">${STATE[it.state] || ''}</span>${full ? '' : cross('', it.name, esc)}</div>
    ${bar}<span class="tx-sub">${esc(text)}</span>${extra}</div>`;
}
function jobHtml(j, esc, full) {
  const pct = j.pct != null ? j.pct : j.size ? (j.done / j.size) * 100 : null;
  const sub = [j.size ? `${size(j.done)} of ${size(j.size)}` : '', pct != null ? `${Math.floor(pct)}%` : 'waiting', j.speed || '', j.eta ? `${j.eta} left` : '', j.left ? `${j.left} more waiting` : ''].filter(Boolean).join(' · ');
  return `<div class="tx job"><div class="tx-top"><b class="tx-name">${esc(j.name || '')}</b><span class="tx-state">${JOB[j.kind] || ''}</span>${full ? '' : cross(`data-kind="${esc(j.kind || '')}"`, JOB[j.kind] || 'this', esc)}</div>
    ${pct != null ? `<span class="bar tx-bar"><span class="bar-fill tx-fill copying" style="width:${Math.min(100, pct).toFixed(1)}%"></span></span>` : ''}<span class="tx-sub">${esc(sub)}</span></div>`;
}

// The Control room's list (everything recent) or Home's card (only what is moving)
export function render(d, esc, full) {
  if (!d) return '';
  const items = full ? d.items : d.items.filter((i) => i.state === 'copying' || i.state === 'stalled');
  const html = items.map((it) => itemHtml(it, esc, full)).join('') + d.jobs.map((j) => jobHtml(j, esc, full)).join('');
  if (html) return html;
  return full ? `<p class="empty">Nothing is arriving right now. Copy files into the <b>${esc(d.folder || 'Incoming')}</b> shared folder from your Mac or iPhone and they show here.</p>` : '';
}

// Buttons in the Control room's list. onData gets the PC's fresh answer after a change.
export function wire(box, { postJSON, showToast, onData }) {
  box.addEventListener('click', async (e) => {
    const tx = e.target.closest('.tx[data-name]'); if (!tx) return;
    const name = tx.dataset.name; const form = tx.querySelector('.tx-size');
    if (e.target.closest('[data-tx-size]')) { form.hidden = !form.hidden; if (!form.hidden) form.querySelector('input').focus(); return; }
    try {
      if (e.target.closest('[data-tx-hide]')) onData(await postJSON('/api/transfers/hide', { name }));
      else if (e.target.closest('[data-tx-clear]')) onData(await postJSON('/api/transfers/target', { name, gb: 0 }));
    } catch (err) { showToast(err.message, 'error'); }
  });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tx = e.target.closest('.tx[data-name]'); if (!tx) return;
    const gb = Number(String(e.target.querySelector('input').value).replace(',', '.').replace(/[^\d.]/g, ''));
    if (!(gb > 0)) return showToast('Type the size in GB, for example 252.', 'error');
    try { onData(await postJSON('/api/transfers/target', { name: tx.dataset.name, gb })); showToast('Size added', 'success'); }
    catch (err) { showToast(err.message, 'error'); }
  });
}
