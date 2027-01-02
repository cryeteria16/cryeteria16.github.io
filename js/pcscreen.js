// Control room › Monitors (27 Dec 2026): the PC's monitors off and on while the PC stays on, and how bright they are.
// With two or more, each also has a switch of its own (28 Dec 2026). The button for all goes through Windows, so the mouse
// wakes them; one switched off by itself stays dark until it is switched on here or by its own button.
// Owner only, loaded by control.js. The PC side: lair-server hands.js (/api/monitor). Asked when the Control room opens
// and after each change, not again and again: asking wakes the monitor's own little computer.
// With two monitors the slider moves both and they keep the distance they had. Below it: the Apple keyboard's own keys
// (/api/hands/keys), shown when such a keyboard is connected; an older PC has no such address and the row stays away.
let C; let d = null; let keys = null; let bound = false; let busy = false; let held = false; let next = null; let t = 0; let again = 0;
export function init(deps) {
  C = deps; if (bound) return; bound = true; const box = C.$('ct-mon');
  box.addEventListener('click', (e) => { if (e.target.closest('#mon-sw')) power(!lit()); });
  box.addEventListener('input', (e) => { if (e.target.id !== 'mon-b') return; held = true; C.$('mon-n').textContent = `${e.target.value}%`; next = Number(e.target.value); clearTimeout(t); t = setTimeout(bright, 180); });
  box.addEventListener('change', (e) => { if (e.target.id === 'mon-b') held = false; if (e.target.id === 'mon-keys') setKeys(e.target.checked); if (e.target.dataset.mon) one(Number(e.target.dataset.mon), e.target.checked); });
}
export async function show() {
  const k = C.person ? null : C.api('/api/hands/keys').catch(() => null);
  try { d = await C.api('/api/monitor'); keys = await k; paint(); } catch { d = null; C.$('ct-mon').hidden = true; }
}
const list = () => (d?.list?.length > 1 ? d.list : []);
const lit = () => d.on && (!list().length || list().some((m) => m.on !== false)); // is anything on
// what they are called: by where they stand on the desk
function named() {
  const l = list().slice().sort((a, b) => a.left - b.left); const two = l.length === 2 && l[0].left !== l[1].left;
  return l.map((m, i) => ({ ...m, name: two ? ['Left monitor', 'Right monitor'][i] : m.main ? 'Main monitor' : l.length === 2 ? 'Second monitor' : `Monitor ${i + 1}` }));
}
// For the Control room on one screen (js/console.js): each monitor with a name, a switch and a brightness of its own. With
// one monitor, or a PC that does not tell them apart, both go through the monitor as a whole.
export const all = () => (!d ? [] : list().length ? named() : [{ id: 0, name: 'Monitor', left: 0, on: d.on && d.seen !== false, bright: d.bright, seen: d.seen }]);
export const anyOn = () => !!d && lit();
export const both = () => power(!lit());
export const flip = (which, on) => (which ? one(which, on) : power(on));
const due = new Map(); let dimming = false;
export async function dim(which, v) { // one at a time, always ending on the last place of each slider
  due.set(which, v); if (dimming) return; dimming = true;
  while (due.size) { const [w, n] = due.entries().next().value; due.delete(w); try { const r = await C.postJSON('/api/monitor', w ? { which: w, bright: n } : { bright: n }); if (!due.size) d = r; } catch (e) { C.showToast(e.message, 'error'); } }
  dimming = false; paint();
}
function later() { clearTimeout(again); again = setTimeout(show, 4000); } // a waking monitor needs a moment before it says so
async function one(which, on) {
  if (busy) { paint(); return; } busy = true; const m = named().find((x) => x.id === which); m && (d.list.find((x) => x.id === which).on = on); paint();
  try { d = await C.postJSON('/api/monitor', { which, on }); C.showToast(`${m?.name || 'The monitor'} is ${on ? 'on' : 'off'}`, 'success'); if (on) later(); } catch (e) { C.showToast(e.message, 'error'); busy = false; await show(); return; }
  busy = false; paint();
}
async function setKeys(on) {
  try { keys = await C.postJSON('/api/hands/keys', { on }); C.showToast(on ? 'The keyboard’s own keys work' : 'They are plain F keys again', 'success'); } catch (e) { C.showToast(e.message, 'error'); }
  paint();
}
async function power(on) {
  if (busy) return; busy = true; paint();
  try { d = await C.postJSON('/api/monitor', { on }); const s = list().length ? 'The monitors are' : 'The monitor is'; C.showToast(d.on ? `${s} on` : `${s} off. The PC stays on`, 'success'); if (d.on) later(); } catch (e) { C.showToast(e.message, 'error'); }
  busy = false; paint();
}
// one at a time, always ending on the last place of the slider
async function bright() {
  if (busy) { t = setTimeout(bright, 120); return; } busy = true; const v = next;
  try { d = await C.postJSON('/api/monitor', { bright: v }); } catch (e) { C.showToast(e.message, 'error'); }
  busy = false; if (next !== v) bright(); else if (!held) paint();
}
function paint() {
  if (!d) return; window.dispatchEvent(new CustomEvent('lair-ct', { detail: { mon: d } })); const box = C.$('ct-mon'); box.hidden = false; const slider = d.on && lit() && typeof d.bright === 'number'; const l = named(); const many = l.length > 0; const off = l.filter((m) => m.on === false);
  const say = many ? (!lit() ? 'All off. The PC is still on' : off.length ? `${off.map((m) => m.name).join(', ')} off` : 'All on') : !d.on ? 'Off. The PC is still on' : d.seen ? 'On' : 'The PC cannot see it. If its own button switched it off, press that button';
  if (!box.firstElementChild) box.innerHTML = '<div class="mon-top"><span class="tile-icon blue"><svg class="ic"><use href="#i-tv"/></svg></span><span class="ct-app-text"><b id="mon-t"></b><small id="mon-s"></small></span><button class="pill-btn" id="mon-sw"></button></div><div id="mon-each"></div><label class="mon-b" id="mon-row"><span>Brightness</span><input type="range" id="mon-b" min="0" max="100" step="1"><b id="mon-n"></b></label><label class="mon-top mon-k" id="mon-krow" hidden><span class="ct-app-text"><b>Magic Keyboard keys</b><small>F1 and F2 change the brightness, F7 to F9 play, F10 to F12 are the sound. For a plain F key, hold Control and Option with it.</small></span><input type="checkbox" class="switch" id="mon-keys"></label>';
  C.$('mon-s').textContent = say; const b = C.$('mon-sw'); C.$('mon-t').textContent = many ? 'Monitors' : 'Monitor'; b.textContent = `Switch ${l.length === 2 ? 'both ' : many ? 'all ' : ''}${lit() ? 'off' : 'on'}`; b.disabled = busy;
  // the rows stay the same ones, so a switch keeps its place under the finger; all off through Windows wakes only as a whole
  const each = C.$('mon-each'); each.hidden = !d.on || !many; const ids = l.map((m) => `${m.id}:${m.name}`).join();
  if (each.dataset.ids !== ids) { each.dataset.ids = ids; each.innerHTML = l.map((m) => `<label class="mon-top mon-k"><span class="ct-app-text"><b>${m.name}</b><small></small></span><input type="checkbox" class="switch" data-mon="${m.id}"></label>`).join(''); }
  l.forEach((m, i) => { const row = each.children[i]; row.querySelector('input').checked = m.on !== false; row.querySelector('small').textContent = m.on === null ? 'Not answering. If it is dark, press its own button' : m.on ? 'On' : 'Off until you switch it on here or press its own button'; });
  C.$('mon-row').hidden = !slider;
  C.$('mon-krow').hidden = !(keys && (keys.there || !keys.on)); if (keys) C.$('mon-keys').checked = !!keys.on;
  if (slider && !held) { C.$('mon-b').value = d.bright; C.$('mon-n').textContent = `${d.bright}%`; }
}
