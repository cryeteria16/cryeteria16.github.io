// Control room › Monitor (27 Dec 2026): the PC's monitor off and on while the PC stays on, and how bright it is.
// Owner only, loaded by control.js. The PC side: lair-server hands.js (/api/monitor). Asked when the Control room opens
// and after each change, not again and again: asking wakes the monitor's own little computer.
let C; let d = null; let bound = false; let busy = false; let held = false; let next = null; let t = 0;
export function init(deps) {
  C = deps; if (bound) return; bound = true; const box = C.$('ct-mon');
  box.addEventListener('click', (e) => { if (e.target.closest('#mon-sw')) power(!d.on); });
  box.addEventListener('input', (e) => { if (e.target.id !== 'mon-b') return; held = true; C.$('mon-n').textContent = `${e.target.value}%`; next = Number(e.target.value); clearTimeout(t); t = setTimeout(bright, 180); });
  box.addEventListener('change', (e) => { if (e.target.id === 'mon-b') held = false; });
}
export async function show() { try { d = await C.api('/api/monitor'); paint(); } catch { d = null; C.$('ct-mon').hidden = true; } }
async function power(on) {
  if (busy) return; busy = true; paint();
  try { d = await C.postJSON('/api/monitor', { on }); C.showToast(d.on ? 'The monitor is on' : 'The monitor is off. The PC stays on', 'success'); if (d.on) setTimeout(show, 4000); } catch (e) { C.showToast(e.message, 'error'); }
  busy = false; paint();
}
// one at a time, always ending on the last place of the slider
async function bright() {
  if (busy) { t = setTimeout(bright, 120); return; } busy = true; const v = next;
  try { d = await C.postJSON('/api/monitor', { bright: v }); } catch (e) { C.showToast(e.message, 'error'); }
  busy = false; if (next !== v) bright(); else if (!held) paint();
}
function paint() {
  if (!d) return; const box = C.$('ct-mon'); box.hidden = false; const slider = d.on && typeof d.bright === 'number';
  const say = !d.on ? 'Off. The PC is still on' : d.seen ? 'On' : 'The PC cannot see it. If its own button switched it off, press that button';
  if (!box.firstElementChild) box.innerHTML = '<div class="mon-top"><span class="tile-icon blue"><svg class="ic"><use href="#i-tv"/></svg></span><span class="ct-app-text"><b>Monitor</b><small id="mon-s"></small></span><button class="pill-btn" id="mon-sw"></button></div><label class="mon-b" id="mon-row"><span>Brightness</span><input type="range" id="mon-b" min="0" max="100" step="1"><b id="mon-n"></b></label>';
  C.$('mon-s').textContent = say; const b = C.$('mon-sw'); b.textContent = d.on ? 'Switch off' : 'Switch on'; b.disabled = busy; C.$('mon-row').hidden = !slider;
  if (slider && !held) { C.$('mon-b').value = d.bright; C.$('mon-n').textContent = `${d.bright}%`; }
}
