// Control room › Fix things › Take updates (2 Jan 2027). The owner only; a part of its own that control.js loads by
// itself (PLUGS there): without this file, or with a PC that does not know it yet, nothing shows and nothing changes.
// Switched off, the PC's side of The Lair stays at the version it has; it is still watched and started again as always
// (lair-server updater.js, copies.js): GET /api/control/copies, POST /api/control/updates { paused }.
// The pages of the website are not held back by this: they come from the website itself.
let C = null; let now = null; let busy = false;

const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dubai' });
function words(u) {
  const n = u.waiting > 0 ? ` ${u.waiting} new ${u.waiting === 1 ? 'version is' : 'versions are'} waiting.` : '';
  if (!u.paused) return 'New versions of the PC\'s side install by themselves';
  if (u.by === 'gold') return 'The Gold copy is running. It never updates.';
  if (u.by === 'local') return `A version put in by hand is running.${n} Switch on to follow the newest again.`;
  return `Paused${u.since ? ` since ${day(u.since)}` : ''}. This PC keeps the version it has.${n}`;
}
export function init(deps) {
  C = deps; const box = C.$('ct-slot-freeze'); if (!box || C.person) return;
  box.addEventListener('change', async (e) => {
    const t = e.target; if (t.id !== 'up-take') return;
    busy = true; t.disabled = true;
    try { now = (await C.postJSON('/api/control/updates', { paused: !t.checked })).updates || null; C.showToast(now?.paused ? 'Updates are paused' : 'Updates are on again: what waited comes within minutes', 'success'); } catch (err) { C.showToast(err.message, 'error'); }
    busy = false; paint();
  });
}
export async function show() {
  if (!C || C.person || busy) return;
  // refused, or a PC that does not know it: the row goes; no answer at all: the last one stays
  const d = await C.api('/api/control/copies').then((r) => r.updates || null, (e) => (e.status === 403 || e.status === 404 ? null : now));
  if (busy) return; // changed by hand meanwhile: that answer is the newer one
  now = d; paint();
}
function paint() {
  const box = C.$('ct-slot-freeze'); const had = document.activeElement?.id === 'up-take';
  box.innerHTML = now ? `<label class="ct-act"><span class="tile-icon green"><svg class="ic"><use href="#i-refresh"/></svg></span><span class="ct-app-text"><b>Take updates</b><small>${C.esc(words(now))}</small></span>
    <input type="checkbox" class="switch" id="up-take"${now.paused ? '' : ' checked'}${now.by === 'gold' ? ' disabled' : ''}></label>` : '';
  box.hidden = !now; if (had) C.$('up-take')?.focus({ preventScroll: true });
}
