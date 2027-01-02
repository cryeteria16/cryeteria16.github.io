// Settings > People (31 Dec 2026): one person at a time, as a wall of tiles. A lit tile is on, a dark one is off; a tap changes
// it at once. Everybody new starts with everything off. Each lit tile can end by itself (the small words on it).
// The helper keeps the switches and the PC refuses what is off, so nothing here is only hidden.
//   init({ $, edge, pc, toast, ask, seeAs, changed })   wall(person)   invite(person, link)   summary(person)
let D = null; let P = null; let saving = Promise.resolve(); let dirty = false;

const I = {
  photos: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM12 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0z"/>',
  movies: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9v6l5-3z"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  books: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
  files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  games: '<rect x="2.5" y="7" width="19" height="10.5" rx="5.2"/><path d="M7.2 10.2v4.1M5.1 12.25h4.2"/><circle cx="15.1" cy="13.6" r=".9"/><circle cx="18" cy="11" r=".9"/>',
  study: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.2V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.8M22 9v6"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4M9 10h6M9 14h6"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  backup: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18"/><path d="M12 20v-8M9 15l3-3 3 3"/>',
  control: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="13" cy="17" r="2"/>',
  save: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  pad: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 15h16M12 15v5"/>',
  pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6.5L20 7"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 12 18 6"/>',
  share: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.2-1.2"/>',
  pccare: '<path d="M14.5 6.5a4 4 0 0 0-5.2 5.2L3.5 17.5l3 3 5.8-5.8a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  network: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  power: '<path d="M13 2 5 13.5h6L10 22l8-11.5h-6z"/>',
  screen: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  jobs: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="m3 5.5 1.2 1.2L6 4.8M3 11.5l1.2 1.2L6 10.8M3 17.5l1.2 1.2L6 16.8"/>',
  takeout: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18"/><path d="M12 12v8M9 17l3 3 3-3"/>',
  tv: '<rect x="2.5" y="5" width="19" height="12.5" rx="2"/><path d="M8 21h8"/>',
};
const WALL = [['photos', 'Gallery'], ['movies', 'Watchables'], ['music', 'Audibles'], ['books', 'Books'], ['files', 'Vault'], ['chat', 'Chat'], ['games', 'Games'], ['study', 'Study'], ['clip', 'Send'], ['camera', 'Camera'], ['backup', 'Backup'], ['control', 'Control room'], ['save', 'Save from link'], ['pad', 'Trackpad'], ['pc', 'My Computer'], ['mail', 'Mail'], ['radar', 'Visitors'], ['share', 'Share links'],
  ['pccare', 'PC care'], ['network', 'Network'], ['power', 'Power'], ['jobs', 'Jobs'], ['screen', 'iPhone screen'], ['takeout', 'Google import'], ['tv', 'Connect a TV']];
// These show inside the Control room, so that switch goes on with them, and they go off with it
const IN_CONTROL = ['pccare', 'network', 'power', 'jobs', 'screen', 'takeout'];
const NAME = Object.fromEntries(WALL);
// These reach the PC itself or the owner's letters, so switching one on asks twice
const TWICE = {
  pccare: (n) => [`Give ${n} PC care? They can update programs on your PC and clear files to free space.`, 'This changes things on your own PC. Really let them?'],
  network: (n) => [`Give ${n} Network? They can see every device on your home Wi-Fi, name them and test the speed.`, 'That shows who is at home and when. Really let them?'],
  power: (n) => [`Give ${n} Power? They can see your PC's electricity use and change how it saves power.`, 'This changes how your own PC behaves. Really let them?'],
  jobs: (n) => [`Give ${n} Jobs? They can start the PC's jobs, like sorting new files, by hand.`, 'These jobs work on your whole library. Really let them?'],
  screen: (n) => [`Give ${n} iPhone screen? They can switch on the part that lets a phone on your Wi-Fi show its screen on the PC.`, 'While it is on, any phone at home can send its screen. Really let them?'],
  takeout: (n) => [`Give ${n} Google import? They can start, stop and remove the import of your Google photos and files.`, 'That is your own library coming in. Really let them?'],
  tv: (n) => [`Give ${n} Connect a TV? A TV they connect shows all your videos, also ones you hid from ${n}.`, 'They can also remove TVs you connected. Really let them?'],
  share: (n) => [`Give ${n} Share links? They can send anybody a link to files they can open, and to folders in their own folder.`, `Whoever gets such a link needs no sign-in. You see ${n}'s links in the Vault under Shared links and can remove them. Really let them?`],
  control: (n) => [`Give ${n} the Control room? They can restart The Lair, close programs and turn off the screens.`, 'This is your own PC. Really let them?'],
  pad: (n) => [`Give ${n} the Trackpad? They can see your screen and use your mouse and keyboard from anywhere.`, `With this ${n} can do on your PC whatever you can. Really let them?`],
  pc: (n) => [`Give ${n} My Computer? They can look through every folder on your PC and take files from it.`, 'That is far more than the Vault. Really let them?'],
  mail: (n) => [`Give ${n} your Mail? They can read and answer what is sent to your address on the website.`, 'Those are your letters. Really let them?'],
};

// ---- endings: every one falls at 5 in the morning in Dubai, so "tonight" is the whole night ----
const DAY = 86_400_000; const OFF = 4 * 3_600_000; const FIVE = 5 * 3_600_000;
const morning = (now, days) => { const day = Math.floor((now + OFF - FIVE) / DAY); return (day + 1 + days) * DAY + FIVE - OFF; }; // the morning after the night `days` from now
const nightOf = (ms) => new Date(ms - FIVE - 1); // the day whose night ends then
const weekday = (d) => ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Asia/Dubai' })]);
export function endings(now = Date.now()) {
  const tonight = morning(now, 0);
  return { tonight, sunday: morning(now, (7 - weekday(nightOf(tonight))) % 7), week: morning(now, 7) };
}
export const dateEnd = (ymd) => Date.parse(`${ymd}T00:00:00Z`) + DAY + FIVE - OFF;
export function endName(ms, now = Date.now()) {
  if (!ms) return 'Always';
  const e = endings(now); if (ms <= e.tonight) return 'Tonight';
  const d = nightOf(ms); const o = { timeZone: 'Asia/Dubai' };
  return ms - now < 6.5 * DAY ? `Until ${d.toLocaleDateString('en-GB', { weekday: 'long', ...o })}` : `Until ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...o })}`;
}

export function summary(p) {
  const on = WALL.filter(([a]) => p.areas.includes(a)).map(([, n]) => n);
  const nf = (p.folders || []).length + (p.albums || []).length;
  if (nf) on.push(`${nf} single ${nf === 1 ? 'thing' : 'things'}`);
  return !on.length ? 'Nothing switched on yet' : on.length > 4 ? `${on.slice(0, 3).join(', ')} and ${on.length - 3} more` : on.join(', ');
}
const count = () => { const n = WALL.filter(([a]) => P.areas.includes(a)).length; return n === 0 ? 'Nothing on' : n === WALL.length ? 'Everything on' : `${n} ${n === 1 ? 'thing' : 'things'} on`; };

export function init(deps) {
  D = deps; const box = D.$('pw-tiles');
  box.innerHTML = WALL.map(([a, n]) => `<div class="pw-tile" data-area="${a}"><button type="button" class="pw-on" aria-pressed="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${I[a]}</svg><span>${n}</span></button><button type="button" class="pw-end" aria-haspopup="menu" hidden></button></div>`).join('');
  box.addEventListener('click', (e) => {
    const t = e.target.closest('.pw-tile'); if (!t || !P) return;
    if (e.target.closest('.pw-end')) menu(t); else if (e.target.closest('.pw-on')) flip(t.dataset.area);
  });
  D.$('pw-see').addEventListener('click', () => P && D.seeAs(P));
  D.$('pw-copy').addEventListener('click', async () => {
    const url = D.$('pw-link').value;
    try { await navigator.clipboard.writeText(url); D.toast('Copied', 'ok'); } catch { D.$('pw-link').select(); D.toast('Press and hold the link to copy it.'); }
  });
  D.$('pw-send').addEventListener('click', () => navigator.share({ text: `${P.name}, come in: The Lair is open for you.`, url: D.$('pw-link').value }).catch(() => { /* closed again */ }));
  D.$('pw-newlink').addEventListener('click', async (e) => {
    if (!P.waiting && !await D.ask(`Make a link for ${P.name} to choose a new password? The old password works until they use the link.`, 'Make it')) return;
    const b = e.currentTarget; b.disabled = true;
    try { const r = await D.edge(`/people/${encodeURIComponent(P.id)}/invite`, { method: 'POST', body: '{}' }); link(r.invite); } catch (err) { D.toast(err.message); }
    b.disabled = false;
  });
}
export function wall(p, inv = null) {
  P = { ...p, areas: [...p.areas], until: { ...(p.until || {}) } }; shut();
  D.$('pw-initial').textContent = (p.name.trim()[0] || '?').toUpperCase(); D.$('pw-name').textContent = p.name;
  D.$('pw-see').textContent = `See it as ${p.name}`;
  D.$('pw-newlink').textContent = p.waiting ? 'Make a new link' : 'They forgot their password';
  D.$('pw-linkbox').hidden = true; if (inv) link(inv); else D.$('pw-newlink').hidden = false;
  paint();
}
export const current = () => P;
function link(inv) {
  D.$('pw-link').value = `https://ibadhasan.com/lair#in=${inv.token}`;
  D.$('pw-link-note').textContent = `Send this to ${P.name}. It works once, until ${new Date(inv.until).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dubai' })}, and they choose their own password there. You will not see this link again.`;
  D.$('pw-linkbox').hidden = false; D.$('pw-newlink').hidden = true; D.$('pw-send').hidden = !navigator.share;
}
function paint() {
  D.$('pw-count').textContent = count();
  for (const t of D.$('pw-tiles').children) {
    const a = t.dataset.area; const on = P.areas.includes(a); const end = t.querySelector('.pw-end');
    t.classList.toggle('on', on); t.querySelector('.pw-on').setAttribute('aria-pressed', String(on));
    end.hidden = !on; end.textContent = endName(P.until[a]); end.setAttribute('aria-label', `${NAME[a]}: ${endName(P.until[a])}. Change when it ends`);
  }
}
async function flip(a) {
  const who = P; const on = P.areas.includes(a);
  if (!on && TWICE[a]) for (const q of TWICE[a](P.name)) if (!await D.ask(q, 'Let them')) return;
  if (P !== who) return; // another person was opened meanwhile
  P.areas = on ? P.areas.filter((x) => x !== a) : [...P.areas, a]; delete P.until[a];
  if (!on && IN_CONTROL.includes(a) && !P.areas.includes('control')) { P.areas.push('control'); D.toast('It shows in the Control room, so that is switched on too.'); }
  if (on && a === 'control') { const gone = IN_CONTROL.filter((x) => P.areas.includes(x)); if (gone.length) { P.areas = P.areas.filter((x) => !gone.includes(x)); for (const x of gone) delete P.until[x]; D.toast('Its parts are switched off with it.'); } }
  paint(); save();
  if (!on && a === 'save' && !P.areas.some((x) => x === 'movies' || x === 'music')) D.toast('Its button is in Watchables and in Audibles, so switch one of those on too.');
}
// One save at a time, always the newest state; a failed one puts back what the helper has
function save() {
  dirty = true; const who = P;
  saving = saving.then(async () => {
    if (!dirty && P === who) return; dirty = false;
    const body = { areas: who.areas, until: who.until };
    try {
      await D.edge(`/people/${encodeURIComponent(who.id)}`, { method: 'PATCH', body: JSON.stringify(body) });
      D.changed(who.id, { areas: [...body.areas], until: { ...body.until } });
      D.pc('/api/people/fresh', { method: 'POST', body: '{}' }).catch(() => { /* asleep: it asks the helper again when it wakes */ });
    } catch (e) { D.toast(e.message); const was = D.changed(who.id); if (was && P === who) { P.areas = [...was.areas]; P.until = { ...(was.until || {}) }; paint(); } }
  });
}

// ---- the small menu: when it ends ----
let open = null;
function shut(back) { if (!open) return; const o = open; open = null; o.el.remove(); document.removeEventListener('pointerdown', away, true); removeEventListener('resize', shutNow); if (back) o.by.focus({ preventScroll: true }); }
const shutNow = () => shut(); const away = (e) => { if (open && !open.el.contains(e.target) && !open.by.contains(e.target)) shut(); };
function menu(tile) {
  const by = tile.querySelector('.pw-end'); if (open?.by === by) return shut(true); shut();
  const a = tile.dataset.area; const e = endings(); const now = P.until[a] || 0;
  // on a Sunday "until Sunday night" is tonight, so it is left out
  const opts = [['always', 'Always', 0], ['tonight', 'Tonight only', e.tonight], ...(e.sunday === e.tonight ? [] : [['sunday', 'Until Sunday night', e.sunday]]), ['week', 'For a week', e.week]];
  const known = opts.some((o) => o[2] === now);
  const el = document.createElement('div'); el.className = 'pw-menu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', `When ${NAME[a]} ends`);
  el.innerHTML = opts.map(([k, t, ms]) => `<button type="button" role="menuitemradio" data-ms="${ms}" aria-checked="${ms === now}">${t}</button>`).join('')
    + `<label class="pw-date" aria-current="${!known}"><span>${known ? 'Until a date' : endName(now)}</span><input type="date" aria-label="Until a date"></label>`;
  const inp = el.querySelector('input'); inp.min = new Date(Date.now() + OFF).toISOString().slice(0, 10); if (!known) inp.value = new Date(nightOf(now).getTime() + OFF).toISOString().slice(0, 10);
  const set = (ms) => { if (ms) P.until[a] = ms; else delete P.until[a]; shut(true); paint(); save(); };
  el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-ms]'); if (b) set(Number(b.dataset.ms)); });
  el.querySelector('.pw-date').addEventListener('click', () => { try { inp.showPicker(); } catch { /* the field itself opens it */ } });
  inp.addEventListener('change', () => { if (inp.value && inp.value >= inp.min) set(dateEnd(inp.value)); });
  el.addEventListener('keydown', (ev) => {
    const all = [...el.querySelectorAll('button, input')]; const i = all.indexOf(document.activeElement);
    if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); shut(true); } else if (ev.target !== inp && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); all[(i + (ev.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); }
  });
  const host = D.$('person-page'); host.appendChild(el);
  const r = by.getBoundingClientRect(); const h = host.getBoundingClientRect();
  el.style.left = `${Math.max(0, Math.min(r.right - h.left - el.offsetWidth, h.width - el.offsetWidth))}px`;
  el.style.top = `${r.bottom - h.top + 4}px`;
  open = { el, by }; document.addEventListener('pointerdown', away, true); addEventListener('resize', shutNow);
  (el.querySelector('[aria-checked="true"]') || inp).focus({ preventScroll: true });
}
