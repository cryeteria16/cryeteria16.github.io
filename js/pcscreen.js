// Control room › Monitor (27 Dec 2026): the PC's monitor off and on while the PC stays on, and how bright it is.
// Owner only, loaded by control.js. The PC side: lair-server hands.js (/api/monitor). Asked when the Control room opens
// and after each change, not again and again: asking wakes the monitor's own little computer.
// With two monitors the slider moves both and they keep the distance they had. Below it: the Apple keyboard's own keys
// (/api/hands/keys), shown when such a keyboard is connected; an older PC has no such address and the row stays away.
let C; let d = null; let keys = null; let bound = false; let busy = false; let held = false; let next = null; let t = 0;
export function init(deps) {
  C = deps; if (bound) return; bound = true; const box = C.$('ct-mon');
  box.addEventListener('click', (e) => { if (e.target.closest('#mon-sw')) power(!d.on); });
  box.addEventListener('input', (e) => { if (e.target.id !== 'mon-b') return; held = true; C.$('mon-n').textContent = `${e.target.value}%`; next = Number(e.target.value); clearTimeout(t); t = setTimeout(bright, 180); });
  box.addEventListener('change', (e) => { if (e.target.id === 'mon-b') held = false; if (e.target.id === 'mon-keys') setKeys(e.target.checked); });
}
export async function show() {
  const k = C.api('/api/hands/keys').catch(() => null);
  try { d = await C.api('/api/monitor'); keys = await k; paint(); } catch { d = null; C.$('ct-mon').hidden = true; }
}
async function setKeys(on) {
  try { keys = await C.postJSON('/api/hands/keys', { on }); C.showToast(on ? 'The keyboard’s own keys work' : 'They are plain F keys again', 'success'); } catch (e) { C.showToast(e.message, 'error'); }
  paint();
}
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
  if (!box.firstElementChild) box.innerHTML = '<div class="mon-top"><span class="tile-icon blue"><svg class="ic"><use href="#i-tv"/></svg></span><span class="ct-app-text"><b>Monitor</b><small id="mon-s"></small></span><button class="pill-btn" id="mon-sw"></button></div><label class="mon-b" id="mon-row"><span>Brightness</span><input type="range" id="mon-b" min="0" max="100" step="1"><b id="mon-n"></b></label><label class="mon-top mon-k" id="mon-krow" hidden><span class="ct-app-text"><b>Magic Keyboard keys</b><small>F1 and F2 change the brightness, F7 to F9 play, F10 to F12 are the sound. For a plain F key, hold Control and Option with it.</small></span><input type="checkbox" class="switch" id="mon-keys"></label>';
  C.$('mon-s').textContent = say; const b = C.$('mon-sw'); b.textContent = d.on ? 'Switch off' : 'Switch on'; b.disabled = busy; C.$('mon-row').hidden = !slider;
  C.$('mon-krow').hidden = !(keys && (keys.there || !keys.on)); if (keys) C.$('mon-keys').checked = !!keys.on;
  if (slider && !held) { C.$('mon-b').value = d.bright; C.$('mon-n').textContent = `${d.bright}%`; }
}
