// js/phone.js
// Settings › iPhone (Dec 2026, his ask; moved here from Drives when The Lair was tidied): ONE key for everything his
// iPhone does with The Lair, kept by the helper (doc 'drivekey'): Overland (drives in the background), one Shortcut per
// car (its Bluetooth names the car), Share to The Lair (the share sheet), the photo backup Shortcut, and a Home Screen
// widget (the free Scriptable app). The owner can see the key again here, switch it off or make a new one.
// Drawn with the Settings page's own styles (css/admin.css).
const API = 'https://api.ibadhasan.com';
const VAULT = 'https://vault.ibadhasan.com';

// el: where to draw. D: { edge(path, options) -> JSON, esc, ago(ms) }. cars: [{ name }]
export async function mount(el, D, { cars = [], section = '' } = {}) {
  el.innerHTML = '<p class="note">Checking…</p>';
  let k = { on: false };
  try { k = await D.edge('/drives/key'); } catch (e) { el.innerHTML = `<p class="note">${D.esc(e.message)}</p>`; return; }
  let openSec = section;
  const esc = D.esc;
  const copyRow = (label, value, note = '') => `<div class="row"><span class="meta"><span>${esc(label)}</span><small class="ph-mono">${esc(value)}</small>${note ? `<small>${note}</small>` : ''}</span><button class="edit" type="button" data-copy="${esc(value)}">Copy</button></div>`;

  const paint = () => {
    const tok = k.token || '';
    const auth = tok ? `Bearer ${tok}` : 'Bearer (your key)';
    const keyBox = !k.on ? `<p class="note">One key lets your iPhone send drives, shared things, new photos and widget questions to The Lair. It can't open or delete anything.</p><button class="btn" type="button" id="ph-new">Make the key</button>`
      : `<section class="group">${tok ? copyRow('Your key', tok, k.used ? `last used ${esc(D.ago(k.used))}` : 'not used yet') : '<div class="row"><span class="meta"><span>Key is on</span><small>Made before it could be shown again: make a new key to see it here.</small></span></div>'}</section>
        <div class="ph-two"><button class="btn btn-glass" type="button" id="ph-new">Make a new key</button><button class="btn btn-glass danger" type="button" id="ph-off">Switch off</button></div>`;
    const sec = (id, title, inner) => `<details class="howto ph-sec" data-sec="${id}"${openSec === id ? ' open' : ''}><summary>${esc(title)}</summary>${inner}</details>`;
    const need = k.on && tok ? '' : '<p><i>Make the key above first: the steps then show it filled in.</i></p>';

    const setup = tok ? `overland://setup?url=${encodeURIComponent(`${API}/drives/in`)}&token=${encodeURIComponent(tok)}` : '';
    const overland = `${need}<p>A website stops getting your location when you switch apps or lock the phone. <b>Overland</b>, a free iPhone app, keeps recording in the background (music, other apps, phone locked) and sends each drive to Drives.</p>
      <ol>
        <li>Install <a href="https://overland.p3k.app/download" target="_blank" rel="noopener">Overland</a> from the App Store.</li>
        <li>On your iPhone, tap <b>Set up Overland</b> below. It fills in where to send and the key. Leave <b>Tracking Enabled</b> off, so only drives are recorded. Allow its location <b>Always</b>.</li>
        <li>Then set up <b>The right car by itself</b> below: it starts and ends the trip with the car.</li>
      </ol>
      ${tok ? `<a class="btn" href="${esc(setup)}">Set up Overland</a>
        <section class="group">${copyRow('Server URL', `${API}/drives/in`)}${copyRow('Access token', tok)}</section>` : ''}
      <p>Drives show up every couple of minutes while you drive and are finished when the trip ends. Background GPS uses some battery, less than keeping the screen on.</p>`;

    const names = cars.length ? cars : [{ name: 'Your car' }];
    const carsHtml = `${need}<p>Overland can't tell your cars apart by itself. One automation per car fixes it: when that car's Bluetooth connects, the phone names the car, then starts the trip. Use <b>Bluetooth</b> (not CarPlay), so each car has its own.</p>
      <ol>
        <li>Shortcuts › <b>Automation</b> › <b>+</b> › <b>Bluetooth</b> › pick the car › <b>Is Connected</b> › <b>Run Immediately</b> › <b>New Blank Automation</b>.</li>
        <li>Add <b>Get Contents of URL</b>. URL: the one below. Tap <b>›</b>: Method <b>POST</b>, Headers: <b>Authorization</b> = the value below, Request Body <b>JSON</b>, add a <b>Text</b> field named <b>car</b> with the car's name.</li>
        <li>Add Overland's <b>Start Trip</b> (mode <b>Car</b>).</li>
        <li>A second automation for the same car: <b>Is Disconnected</b> › Overland's <b>End Trip</b>.</li>
        <li>The same for each car.</li>
      </ol>
      <section class="group">${copyRow('URL', `${API}/phone/car`)}${copyRow('Authorization', auth)}</section>
      <p>Car names (as in Drives › Cars; the plate works too):</p>
      <section class="group">${names.map((c) => copyRow(c.name, c.name)).join('')}</section>
      <p>If a trip starts first, it still moves to the car named a moment later. Without these, drives go to the car you used last.</p>`;

    const share = `${need}<p>One Shortcut in the iPhone's share sheet: a link or text goes to <b>Clipboard</b> or onto today's <b>Journal</b> page; a photo, PDF or any file goes to the Vault, in <b>Files › From iPhone</b> (that one needs the PC on). Up to about 95 MB a file.</p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>The Lair</b>. Tap <b>ⓘ</b>: turn on <b>Show in Share Sheet</b>. Tap the input line: <b>Text, URLs, Images, Media, Files</b>; if there's no input: <b>Get Clipboard</b>.</li>
        <li>Add <b>Choose from Menu</b> with three items: <b>Clipboard</b>, <b>Journal</b>, <b>Vault</b>.</li>
        <li>Under <b>Clipboard</b>: <b>Get Contents of URL</b> with the Clipboard URL below. Method <b>POST</b>, Header <b>Authorization</b> = the value below, Request Body <b>JSON</b>, a <b>Text</b> field named <b>text</b> = <b>Shortcut Input</b>.</li>
        <li>Under <b>Journal</b>: the same, with the Journal URL.</li>
        <li>Under <b>Vault</b>: <b>Get Contents of URL</b> with the Vault URL, then put <b>Shortcut Input</b> right after it and tap it › <b>Name</b>. Method <b>POST</b>, the same header, Request Body <b>File</b> = <b>Shortcut Input</b>.</li>
        <li>After the menu: <b>Show Notification</b> "Sent to The Lair".</li>
      </ol>
      <section class="group">${copyRow('Clipboard URL', `${API}/phone/note?to=clipboard`)}${copyRow('Journal URL', `${API}/phone/note?to=journal`)}${copyRow('Vault URL', `${VAULT}/api/phone/file?name=`)}${copyRow('Authorization', auth)}</section>
      <p>Then in any app: Share › <b>The Lair</b> › pick where. Clipboard and Journal work with the PC off.</p>`;

    const backup = `${need}<p>A one-tap Shortcut that sends every photo taken since its last run to your PC, into Photos › iPhone › its month, at full quality. Ones already there are skipped. Your PC needs to be on.</p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>Back up to Lair</b>.</li>
        <li>Add <b>Get Contents of URL</b> with the Since URL below. Show More, Headers: <b>Authorization</b> = the value below.</li>
        <li>Add <b>Get Dates from Input</b> (input: Contents of URL).</li>
        <li>Add <b>Find Photos</b> with the filter <b>Date Taken is after</b> the <i>Dates</i> variable, sorted by Date Taken.</li>
        <li>Add <b>Repeat with Each</b> (Photos). Inside it: <b>Format Date</b> (Repeat Item's Date Taken, <b>ISO 8601</b>, include time), then <b>Get Contents of URL</b> with the Upload URL, then Repeat Item's <i>Name</i>, then <code>&amp;taken=</code>, then the Formatted Date. Method <b>POST</b>, the same header, Request Body <b>File</b> = Repeat Item.</li>
        <li>After the repeat: <b>Get Contents of URL</b> with the Finish URL, method <b>POST</b>, the same header.</li>
        <li>Add <b>Show Notification</b> "Backed up to The Lair". Then share › <b>Add to Home Screen</b>.</li>
      </ol>
      <section class="group">${copyRow('Since URL', `${VAULT}/api/photos/backup/since`)}${copyRow('Upload URL', `${VAULT}/api/photos/backup/upload?name=`)}${copyRow('Finish URL', `${VAULT}/api/photos/backup/finish`)}${copyRow('Authorization', auth)}</section>
      <p>Videos over about 95 MB can't go through the Shortcut: use Back up in The Lair for those.</p>`;

    const widget = `${need}<p>A widget for your iPhone's Home Screen: km driven this month, what's next in your Calendar, and whether the PC is on. A tap opens The Lair. It only reads, and iOS decides when it refreshes (about every half hour), so it's light on battery.</p>
      <ol>
        <li>Install <a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a> (free) from the App Store.</li>
        <li>Tap <b>Copy the script</b> below. In Scriptable tap <b>+</b>, paste, and name it <b>The Lair</b> (tap the title).</li>
        <li>On the Home Screen: press and hold › <b>Edit</b> › <b>Add Widget</b> › <b>Scriptable</b> › a size › add it. Press and hold it › <b>Edit Widget</b> › Script: <b>The Lair</b>.</li>
      </ol>
      ${tok ? '<button class="btn" type="button" id="ph-script">Copy the script</button>' : ''}
      <p>The script holds your key. A new key means pasting the script again.</p>`;

    el.innerHTML = `${keyBox}
      ${sec('overland', 'Record drives in the background', overland)}
      ${sec('cars', 'The right car by itself', carsHtml)}
      ${sec('share', 'Share to The Lair', share)}
      ${sec('backup', 'Back up new photos', backup)}
      ${sec('widget', 'Home Screen widget', widget)}`;
  };
  paint();
  el.addEventListener('toggle', (e) => { const d = e.target.closest?.('.ph-sec'); if (d?.open) openSec = d.dataset.sec; }, true);
  const copy = async (text, btn, done = 'Copied') => {
    try { await navigator.clipboard.writeText(text); const was = btn.textContent; btn.textContent = done; setTimeout(() => { btn.textContent = was; }, 1500); }
    catch { alert('This browser did not allow copying.'); }
  };
  el.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) return copy(c.dataset.copy, c);
    const s = e.target.closest('#ph-script');
    if (s) return copy(widgetScript(k.token), s, 'Copied. Paste it in Scriptable.');
    if (e.target.closest('#ph-new')) {
      if (k.on && !confirm('Make a new key? The old key stops working: Overland, the Shortcuts and the widget all need the new one.')) return;
      try { const fresh = await D.edge('/drives/key', { method: 'POST', body: '{}' }); k = { on: true, token: fresh.token, used: 0 }; paint(); } catch (err) { alert(err.message); }
    }
    if (e.target.closest('#ph-off')) {
      if (!confirm('Switch off the key? Overland, the Shortcuts and the widget stop working until you make a new key.')) return;
      try { await D.edge('/drives/key', { method: 'DELETE' }); k = { on: false }; paint(); } catch (err) { alert(err.message); }
    }
  });
}

// The widget, for Scriptable (plain JavaScript that runs on the iPhone). The key is put in when copied.
function widgetScript(key) {
  return `// The Lair: a Home Screen widget (Scriptable). Made in The Lair › Settings › iPhone.
// Read only: km driven this month, what is next in your Calendar, and whether the PC is on. A tap opens The Lair.
const KEY = ${JSON.stringify(key || '')};
const API = "${API}/phone/widget";
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), "lair-widget.json");
let d = null, stale = false;
try {
  const r = new Request(API);
  r.headers = { Authorization: "Bearer " + KEY };
  r.timeoutInterval = 15;
  d = await r.loadJSON();
  if (r.response.statusCode !== 200) throw new Error((d && d.error) || "error");
  fm.writeString(CACHE, JSON.stringify(d));
} catch (e) {
  d = fm.fileExists(CACHE) ? JSON.parse(fm.readString(CACHE)) : null;
  stale = true;
}
const dark = Device.isUsingDarkAppearance();
const C = {
  bg: new Color(dark ? "#0b1020" : "#f3f5fb"), ink: new Color(dark ? "#f2f5ff" : "#111726"),
  soft: new Color(dark ? "#8f9ab5" : "#5d667a"), blue: new Color("#4d8dff"), green: new Color("#34c759"), grey: new Color("#8e8e93"),
};
const fam = config.widgetFamily || "medium";
const w = new ListWidget();
w.backgroundColor = C.bg;
w.url = "https://ibadhasan.com/lair";
w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
w.setPadding(14, 14, 14, 14);
function line(stack, s, size, color, weight) {
  const t = stack.addText(s);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "medium" ? Font.mediumSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = 0.7;
  return t;
}
function clock(t) { if (!/^\\d{2}:\\d{2}$/.test(t || "")) return ""; const h = Number(t.slice(0, 2)), m = t.slice(3); return (h % 12 || 12) + (m === "00" ? "" : ":" + m) + (h < 12 ? "am" : "pm"); }
function whenOf(n) {
  const next = new Date(Date.parse(d.today) + 86400000).toISOString().slice(0, 10);
  const day = n.day === d.today ? "Today" : n.day === next ? "Tomorrow" : new Date(n.day + "T12:00:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const c = clock(n.time);
  return c ? day + " " + c : day;
}
const kms = (n) => (n >= 10000 ? (n / 1000).toFixed(1) + "k" : String(Math.round(n)));
const head = w.addStack();
head.centerAlignContent();
line(head, "THE LAIR", 11, C.blue, "bold");
head.addSpacer();
if (d) { const dot = head.addText("\\u25CF"); dot.font = Font.systemFont(9); dot.textColor = d.pc.online ? C.green : C.grey; line(head, d.pc.online ? " PC on" : " PC off", 11, C.soft); }
w.addSpacer(6);
if (!d) {
  line(w, "Couldn't reach The Lair", 13, C.ink, "medium");
  line(w, "Check the key in the script.", 11, C.soft);
} else {
  line(w, kms(d.drives.monthKm) + " km", fam === "small" ? 28 : 30, C.ink, "bold");
  line(w, "this month \\u00B7 " + d.drives.month + (d.drives.month === 1 ? " drive" : " drives"), 11, C.soft);
  if (fam === "small") w.addSpacer(); else w.addSpacer(8);
  const list = (d.next || []).slice(0, fam === "large" ? 3 : 1);
  if (!list.length && fam !== "small") line(w, "Nothing coming up", 13, C.soft, "medium");
  for (const n of list) line(w, whenOf(n) + " \\u00B7 " + n.title, fam === "small" ? 11 : 13, fam === "small" ? C.soft : C.ink, fam === "small" ? null : "medium");
  if (fam === "large" && d.drives.last) {
    const car = (d.cars || []).find((c) => c.id === d.drives.last.car);
    w.addSpacer(8);
    line(w, "Last drive: " + d.drives.last.km + " km" + (car ? " in the " + car.name : "") + (d.drives.last.live ? " (on the way)" : ""), 12, C.soft);
    line(w, kms(d.drives.yearKm) + " km this year", 12, C.soft);
  }
  if (fam !== "small" && d.pc.used != null && d.pc.quota) { w.addSpacer(4); line(w, "Storage " + Math.round((d.pc.used / d.pc.quota) * 100) + "% of " + Math.round(d.pc.quota / 1073741824) + " GB", 11, C.soft); }
  if (fam !== "small") w.addSpacer();
  if (stale) line(w, "as of " + new Date(d.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), 9, C.soft);
}
if (config.runsInWidget) Script.setWidget(w);
else if (fam === "small") await w.presentSmall();
else if (fam === "large") await w.presentLarge();
else await w.presentMedium();
Script.complete();
`;
}
