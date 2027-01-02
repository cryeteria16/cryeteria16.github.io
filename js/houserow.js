// Control room › When you are at home (2 Jan 2027). The owner only; a part of its own that control.js loads by itself
// (PLUGS there): without this file, or with a PC that does not know these two yet, nothing shows and nothing changes.
//   Pages kept on this PC   the whole website as this PC has it, handed out at home (lair-server sitecopy.js, sitedoor.js):
//                           GET, POST /api/site-copy, POST /api/site-copy/check
//   House mode              the whole Lair straight over the home Wi-Fi, for everyone (lair-server direct.js):
//                           GET, POST /api/direct/setting
// Asked once each time the Control room opens; nothing here goes round by itself.
let C = null; let pages = null; let mode = null; let busy = false;

const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dubai' });
const stop = (s) => { const t = String(s || '').trim(); return !t || /[.!?]$/.test(t) ? t : `${t}.`; };
const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function init(deps) {
  C = deps; const box = C.$('ct-house'); if (!box || C.person) return;
  box.addEventListener('click', (e) => { if (e.target.closest('#hr-check')) look(); });
  box.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'hr-serve') save(t, '/api/site-copy', { serve: t.checked }, (d) => { pages = d; }, t.checked ? 'The pages are handed out at home' : 'The pages are not handed out now');
    else if (t.id === 'hr-whole') save(t, '/api/direct/setting', { whole: t.checked }, (d) => { mode = d; }, t.checked ? 'House mode is on' : 'House mode is off');
  });
}
export async function show() {
  if (!C || C.person || busy) return;
  // a row whose question is refused or not known to the PC goes; with no answer at all the last one stays
  const ask = (path, was) => C.api(path).catch((e) => (e.status === 403 || e.status === 404 ? null : was));
  const [p, m] = await Promise.all([ask('/api/site-copy', pages), ask('/api/direct/setting', mode)]);
  if (busy) return; // changed by hand meanwhile: that answer is the newer one
  pages = p; mode = m; paint();
}
async function save(t, path, body, take, said) {
  busy = true; t.disabled = true;
  try { take(await C.postJSON(path, body)); C.showToast(said, 'success'); } catch (e) { C.showToast(e.message, 'error'); }
  busy = false; paint();
  if (path.startsWith('/api/direct')) import('./direct.js?v=1').then((m) => m.probe()).catch(() => { /* the page finds out by itself within 2 minutes */ });
}
async function look() {
  const b = C.$('hr-check'); busy = true; b.disabled = true; b.textContent = 'Checking…';
  try { pages = await C.postJSON('/api/site-copy/check', {}); C.showToast(pages.problem ? 'Checked: something is not right, see the line' : 'Checked: the pages are in order', pages.problem ? 'error' : 'success'); } catch (e) { C.showToast(e.message, 'error'); }
  busy = false; paint();
}

// What the kept pages are doing, in words, and whether that needs a look
function words(d) {
  const of = d.copy?.ok && d.copy.at ? d.copy.at : d.loadedAt; // the daily copy went well: that day's. Else the day the kept one was read
  const which = of ? `The copy of ${day(of)}` : 'The copy';
  const late = d.ready && d.copy && !d.copy.ok && d.copy.note ? ` The last daily copy did not finish: ${stop(d.copy.note)}` : '';
  if (!d.serve) return [d.ready ? `Switched off. ${which} is kept, but not handed out.` : 'Switched off.', false];
  if (d.problem) return [stop(big(d.problem)), true];
  if (!d.ready) return ['Reading the copy. Open this page again in a minute.', false];
  if (d.house && !d.house.open && d.house.problem) return [`${which} is ready, but the address at home is shut: ${stop(d.house.problem)}`, true];
  return [`${which}, ready. At home it opens even when the website is away.${late}`, false];
}
function paint() {
  const wrap = C.$('ct-house-wrap'); const box = C.$('ct-house'); const had = document.activeElement?.id || '';
  let html = ''; let bad = false;
  if (pages) {
    const [text, look] = words(pages); bad = look;
    const at = pages.serve && pages.ready && pages.house?.open && /^https:\/\/[\w.-]+(:\d+)?$/.test(pages.house.address || '') ? pages.house.address : '';
    html += `<div class="mon-top"><span class="ct-app-text"><b>Pages kept on this PC</b><small>${C.esc(text)}</small>
        <span class="pm-head-btns">${at ? `<a class="pill-btn" href="${C.esc(at)}/lair" target="_blank" rel="noopener" title="${C.esc(at.replace('https://', ''))}, on the home Wi-Fi">Open</a>` : ''}<button type="button" class="pill-btn" id="hr-check">Check now</button></span></span>
      <input type="checkbox" class="switch" id="hr-serve" aria-label="Hand the pages out at home"${pages.serve ? ' checked' : ''}></div>`;
  }
  if (mode) {
    html += `<label class="mon-top${pages ? ' mon-k' : ''}"><span class="ct-app-text"><b>House mode</b><small>On your Wi-Fi, films and lists come straight from this PC instead of over the internet. For everyone; each still signs in.</small></span>
      <input type="checkbox" class="switch" id="hr-whole"${mode.whole ? ' checked' : ''}></label>`;
  }
  box.innerHTML = html; wrap.classList.toggle('warn', bad); wrap.hidden = !html;
  if (had.startsWith('hr-')) C.$(had)?.focus({ preventScroll: true });
}
