// Control room › Electricity (26 Dec 2026): what the PC costs, and low power at night. Owner only, loaded by control.js.
// The PC side: lair-server power.js (GET and POST /api/power). Hides itself when the PC does not answer it.
let C; let d = null; let timer = null; let bound = false; let drawn = '';
const aed = (v) => `AED ${v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v)}`;
const units = (k) => `${k < 10 ? k.toFixed(2) : k.toFixed(1)} units`;
const dayName = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function init(deps) {
  C = deps; if (bound) return; bound = true; const box = C.$('ct-pw');
  box.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'pw-on') save({ night: { on: t.checked } }, t.checked ? `Low power from ${C.$('pw-from').value} to ${C.$('pw-to').value}` : 'Low power at night is off');
    else if (t.id === 'pw-from' || t.id === 'pw-to') { if (t.value) save({ night: { [t.id.slice(3)]: t.value } }, 'Hours kept'); }
    else if (t.id === 'pw-price') save({ price: Number(t.value.replace(',', '.')) }, 'Price kept');
  });
  const point = (e) => { const b = e.target.closest?.('[data-day]'); tell(b ? +b.dataset.day : -1); };
  box.addEventListener('pointerover', point); box.addEventListener('focusin', point); box.addEventListener('pointerleave', () => tell(-1)); box.addEventListener('focusout', () => tell(-1));
}
export async function show() {
  clearTimeout(timer); if (C.current() !== 'control') return;
  if (C.may && !C.may('power')) { C.$('ct-pw-wrap').hidden = true; return; } // Power has a switch of its own
  try { d = await C.api('/api/power'); paint(); } catch { d = null; C.$('ct-pw-wrap').hidden = true; }
  if (C.current() === 'control' && document.visibilityState === 'visible') timer = setTimeout(show, 30000);
}
async function save(body, said) {
  try { d = await C.postJSON('/api/power', body); C.showToast(said, 'success'); } catch (e) { C.showToast(e.message, 'error'); }
  if (d) paint(true);
}
function tell(i) {
  const p = C.$('pw-day'); if (!p || !d) return; const x = d.days[i];
  p.textContent = x ? (x.hours ? `${dayName(x.d)}: ${aed(x.kwh * d.price)} · ${units(x.kwh)} · on for ${x.hours} hours` : `${dayName(x.d)}: nothing measured`) : 'Each bar is a day. Point at one, or tap it.';
}
function paint(force) {
  const box = C.$('ct-pw'); C.$('ct-pw-wrap').hidden = false;
  if (!force && box.contains(document.activeElement) && document.activeElement.matches('input')) return; // not under his fingers
  const first = Math.max(0, Math.min(d.days.findIndex((x) => x.hours > 0), d.days.length - 7)); const top = Math.max(.001, ...d.days.map((x) => x.kwh)); const n = d.now;
  const html = `<div class="pw-sums"><div><span class="ct-label">Today</span><b class="ct-big">${aed(d.today * d.price)}</b></div><div><span class="ct-label">This month</span><b class="ct-big">${aed(d.month * d.price)}</b></div><div><span class="ct-label">${d.guess === null ? 'A usual month' : 'About, a month'}</span><b class="ct-big">${d.guess === null ? 'From tomorrow' : aed(d.guess * d.price)}</b></div></div>
    <div class="pw-bars" role="group" aria-label="Dirhams a day, the last 30 days">${d.days.map((x, i) => `<button type="button" data-day="${i}" aria-label="${C.esc(dayName(x.d))}, ${aed(x.kwh * d.price)}"${i < first ? ' tabindex="-1"' : ''}><i style="height:${x.kwh ? Math.max(3, x.kwh / top * 100).toFixed(1) : 0}%"></i></button>`).join('')}</div>
    <div class="pw-axis"><span>${C.esc(dayName(d.days[0].d))}</span><span>highest ${aed(top < .002 ? 0 : top * d.price)}</span><span>Today</span></div><p class="pw-day" id="pw-day" role="status"></p>
    <div class="kv"><span>Right now</span><span>${n ? `${n.watts} watts · processor ${n.cpu}, ${n.gpu === null ? '' : `graphics card ${n.gpu}, `}the rest ${n.rest}` : 'Measuring…'}</span></div>
    ${d.last ? `<div class="kv"><span>Last month</span><span>${aed(d.last * d.price)} · ${units(d.last)}</span></div>` : ''}
    <label class="kv pw-row"><span>Price of a unit (kWh) in dirhams</span><input type="text" inputmode="decimal" id="pw-price" value="${d.price}" autocomplete="off"></label>
    <label class="kv pw-row"><span class="pw-t"><b>Low power at night</b><small>${C.esc(d.night.trouble || (d.night.low ? 'Low now. It goes back to normal the moment someone uses the PC' : 'The Lair stays up; the screen goes off and the processor slows down, once nobody has used the PC for 10 minutes'))}</small></span><input type="checkbox" class="switch" id="pw-on"${d.night.on ? ' checked' : ''}></label>
    <div class="kv pw-row"><label for="pw-from">From</label><input type="time" id="pw-from" value="${C.esc(d.night.from)}"><label for="pw-to">to</label><input type="time" id="pw-to" value="${C.esc(d.night.to)}"></div>
    <p class="soft pw-note">The processor and the graphics card are measured. The rest of the PC has no meter, so 30 watts and the power supply’s own loss are assumed; the monitor is not counted. The price starts as DEWA’s lowest band with fuel surcharge and VAT: put in the one on your bill.</p>`;
  if (html === drawn && !force) return; drawn = html; box.innerHTML = html; tell(-1);
}
