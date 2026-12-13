// Gallery extras (13 Dec 2026, his asks after his iCloud library of 59,000 photos moved in): filter buttons
// (All, Photos, Videos, Screenshots), a year strip down the side like the iPhone's Photos app, and Folders: the
// folders of the Gallery as a tree, each with who it is shared with, and Hidden (a folder named Hidden in Photos
// that only he sees). Loaded by lair.js the first time the Gallery opens. PC side: lair-server photos.js
// (/api/photos/list and /months take ?kind= ?dir= ?view=hidden, /api/photos/folders). An older PC ignores them.
let D; let years = []; let months = []; let scrubKey = ''; let folder = { dir: '', hidden: false };

const KINDS = [['', 'All'], ['photo', 'Photos'], ['video', 'Videos'], ['shot', 'Screenshots']];
const TOP = { Backups: 'Phone backups' };
const nice = (dir) => dir.split('/').slice(dir.startsWith('Photos/') ? 1 : 0).map((x) => TOP[x] || x);
const n = (x) => Number(x || 0).toLocaleString('en-GB');

export function init(deps) {
  D = deps;
  const box = D.$('photos-filters');
  box.innerHTML = KINDS.map(([k, label]) => `<button class="pill-btn${k === D.ph.kind ? ' on' : ''}" data-kind="${k}">${label}</button>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b || b.dataset.kind === D.ph.kind) return;
    D.ph.kind = b.dataset.kind;
    box.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('on', x === b));
    D.setFrom(''); D.reload(); window.scrollTo(0, 0);
  });
  const s = D.$('ph-scrub');
  let dragging = false;
  const yearAt = (y) => { const els = [...s.querySelectorAll('[data-y]')]; return els.find((el) => { const r = el.getBoundingClientRect(); return y >= r.top && y < r.bottom; }) || (els.length && y < els[0].getBoundingClientRect().top ? els[0] : els[els.length - 1]); };
  const mark = (el) => { s.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); if (el) { el.classList.add('on'); const b = D.$('ph-scrub-tip'); b.textContent = el.dataset.y; b.style.top = `${el.getBoundingClientRect().top + el.offsetHeight / 2}px`; b.hidden = false; } };
  s.addEventListener('pointerdown', (e) => { dragging = true; s.setPointerCapture?.(e.pointerId); mark(yearAt(e.clientY)); e.preventDefault(); });
  s.addEventListener('pointermove', (e) => { if (dragging) mark(yearAt(e.clientY)); });
  const end = (e) => {
    if (!dragging) return; dragging = false; D.$('ph-scrub-tip').hidden = true;
    const el = e.type === 'pointerup' ? yearAt(e.clientY) : null; if (!el) return mark(null);
    const first = months.find((m) => m.ym.startsWith(el.dataset.y)); if (!first) return;
    D.setFrom(first.ym === months[0].ym ? '' : first.ym); D.reload(); window.scrollTo(0, 0);
  };
  s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
}

// ---------- the year strip ----------
// Asked for again only when what is shown changes (filter, folder, Hidden), never while scrolling.
export async function scrub(show) {
  const s = D.$('ph-scrub');
  if (!show) { s.hidden = true; scrubKey = ''; return; }
  const q = D.query(); const key = q.toString();
  if (key !== scrubKey) {
    scrubKey = key;
    try { months = (await D.api(`/api/photos/months?${q}`)).months || []; } catch { months = []; }
    if (key !== scrubKey) return;
    years = [...new Set(months.map((m) => m.ym.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))];
    s.innerHTML = years.map((y) => `<span data-y="${y}">${y}</span>`).join('');
  }
  s.hidden = years.length < 2;
  const from = D.from(); const cur = (from || months[0]?.ym || '').slice(0, 4);
  s.querySelectorAll('[data-y]').forEach((el) => el.classList.toggle('on', el.dataset.y === cur));
}

// ---------- Folders ----------
export async function openFolder(dir, hidden = false) {
  folder = { dir, hidden };
  const box = D.$('photos-folders');
  const inside = !!dir || hidden;
  D.ph.dir = dir; D.ph.hidden = hidden; D.setFrom('');
  D.$('photos-grid').hidden = !inside; D.$('photos-filters').hidden = !inside; D.$('photos-jump').hidden = !inside;
  if (!D.isPerson()) D.$('photos-select').hidden = !inside;
  if (inside) D.reload(); else { D.clear(); scrub(false); }
  if (!box.innerHTML) box.innerHTML = '<p class="ph-empty">Loading…</p>';
  let data = { folders: [], parent: '', hidden: null };
  if (!hidden) {
    try { data = await D.api(`/api/photos/folders?dir=${encodeURIComponent(dir)}`); }
    catch (e) {
      if (folder.dir !== dir) return;
      box.innerHTML = `<p class="ph-empty">${D.esc(e.offline ? 'Your PC is asleep. Photos come back when it is on.' : e.status === 404 ? 'Folders arrive with the next update of your PC.' : e.message)}</p>`; return;
    }
  }
  if (folder.dir !== dir || folder.hidden !== hidden) return;
  const parts = hidden ? ['Hidden'] : nice(dir);
  const head = inside ? `<div class="pf-head"><button class="round" id="pf-back" aria-label="Back">${D.icon('back')}</button><span class="pf-crumb">${parts.map((p, i) => `<span${i === parts.length - 1 ? ' class="here"' : ''}>${D.esc(p)}</span>`).join('<i>›</i>')}</span>${!D.isPerson() && dir && !hidden ? `<button class="pill-btn" id="pf-share">${D.icon('face')}Sharing</button>` : ''}</div>${hidden ? '<p class="soft pf-note">Only you see these. They stay out of the Library, On this day and every shared folder.</p>' : ''}` : '';
  const card = (f) => `<button class="pf" data-dir="${D.esc(f.path)}"><span class="pf-art">${D.icon('folder')}${f.cover ? `<img src="${D.esc(D.PC + f.cover)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="pf-name">${D.esc(f.name)}</span><span class="pf-count">${n(f.count)}</span></button>`;
  const hid = data.hidden && !dir ? `<button class="pf pf-hidden" data-hidden="1"><span class="pf-art">${D.icon('eye')}</span><span class="pf-name">Hidden</span><span class="pf-count">${n(data.hidden.count)}</span></button>` : '';
  box.innerHTML = head + (data.folders.length || hid ? `<div class="pf-grid">${data.folders.map(card).join('')}${hid}</div>` : inside ? '' : '<p class="ph-empty">No folders yet.</p>');
  box.querySelector('#pf-back')?.addEventListener('click', () => openFolder(hidden ? '' : data.parent));
  box.querySelector('#pf-share')?.addEventListener('click', () => shareSheet(dir));
  box.querySelectorAll('.pf').forEach((b) => b.addEventListener('click', () => { window.scrollTo(0, 0); b.dataset.hidden ? openFolder('', true) : openFolder(b.dataset.dir); }));
}

// ---------- who sees this folder ----------
// The same shared folders as Settings > People > Share a folder (the helper keeps them, the PC enforces them).
const LEVELS = [['', 'No access'], ['look', 'Look only'], ['add', 'Look and add'], ['edit', 'Full']];
const AREA = { Photos: 'photos', Backups: '' };
async function shareSheet(dir) {
  const body = D.openSheet(`Sharing: ${nice(dir).pop()}`, '<p class="pk-more soft">Loading…</p>');
  let people;
  try { people = (await D.edge('/people')).people || []; }
  catch (e) { body.innerHTML = `<p class="pk-more soft">${D.esc(e.message)}</p>`; return; }
  const low = dir.toLowerCase(); const area = AREA[dir.split('/')[0]];
  const draw = () => {
    if (!people.length) { body.innerHTML = '<p class="sheet-note">Nobody else can sign in yet. Add people in Settings › People, then share folders with them here.</p>'; return; }
    body.innerHTML = `<p class="sheet-note">Who can open <b>${D.esc(nice(dir).join(' › '))}</b> and everything inside it.</p><div class="sheet-group">${people.map((p, i) => {
      const own = (p.folders || []).find((f) => f.path.toLowerCase() === low);
      const up = (p.folders || []).filter((f) => low.startsWith(`${f.path.toLowerCase()}/`)).sort((a, b) => b.path.length - a.path.length)[0];
      const all = area && (p.areas || []).includes(area);
      const why = own ? '' : up ? `Through ${nice(up.path).join(' › ')}: ${LEVELS.find((l) => l[0] === up.can)?.[1] || 'Look only'}` : all ? 'Sees all of Photos (look only)' : '';
      return `<div class="sheet-row"><span class="grow"><b>${D.esc(p.name)}</b>${why ? `<br><span class="soft">${D.esc(why)}</span>` : ''}</span><select data-i="${i}" aria-label="What ${D.esc(p.name)} can do here">${LEVELS.map(([v, label]) => `<option value="${v}"${(own ? own.can : '') === v ? ' selected' : ''}>${v ? label : own || !(up || all) ? label : 'As above'}</option>`).join('')}</select></div>`;
    }).join('')}</div><p class="sheet-note">A change reaches them within 5 minutes. To let someone see only some folders, switch off Photos for them in Settings › People and share the folders here. Hidden is never shared.</p>`;
    body.querySelectorAll('select').forEach((sel) => sel.addEventListener('change', async () => {
      const p = people[Number(sel.dataset.i)];
      const folders = (p.folders || []).filter((f) => f.path.toLowerCase() !== low);
      if (sel.value) folders.push({ path: dir, can: sel.value });
      sel.disabled = true;
      try {
        await D.edge(`/people/${encodeURIComponent(p.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: p.name, areas: p.areas || [], folders, extras: p.extras || [], legacy: p.legacy || null }) });
        p.folders = folders; D.showToast(sel.value ? `Shared with ${p.name}` : `${p.name} no longer has this folder`, 'success');
      } catch (e) { D.showToast(e.message, 'error'); }
      draw();
    }));
  };
  draw();
}
