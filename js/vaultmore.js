// The Vault's bigger jobs, loaded when first used: moving things to another folder, Recently deleted, deleting several.
//   init({ $, esc, icon, api, postJSON, openSheet, closeSheet, askText, showConfirm, showToast, fmtBytes, whenLabel, folderArt, unpack, places, home, title, isPerson, changed, haptic })
let D;
export const init = (deps) => { D ||= deps; };
const dirOf = (p) => p.split('/').slice(0, -1).join('/');
const things = (list) => (list.length === 1 ? `“${list[0].name}”` : `${list.length} things`);

// ---- Move to: a small folder browser in a sheet. It starts where the things are; "Vault" goes to the top. ----
let ask = 0;
export function move(list) {
  const from = new Set(list.map((i) => dirOf(i.path).toLowerCase()));
  const inside = (p) => list.some((i) => i.type === 'folder' && (`${p}/`).toLowerCase().startsWith(`${i.path}/`.toLowerCase())); // a folder cannot go into itself
  const body = D.openSheet(`Move ${things(list)}`, '<div class="mv"><nav class="mv-path" aria-label="Folder"></nav><div class="mv-list" aria-live="polite"></div><div class="mv-foot"><button type="button" class="btn" data-new></button><button type="button" class="btn btn-primary" data-here>Move here</button></div></div>');
  const box = body.querySelector('.mv'); const rows = box.querySelector('.mv-list'); const here = box.querySelector('[data-here]'); const fresh = box.querySelector('[data-new]');
  fresh.innerHTML = `${D.icon('newfolder')}New folder`;
  let at = ''; let busy = false;
  const row = (it) => `<button type="button" class="mv-row" data-p="${D.esc(it.path)}">${D.folderArt(it)}<span>${D.esc(it.name)}</span>${D.icon('chev', 'chev')}</button>`;
  const crumbs = () => {
    const t = at ? D.title(at) : []; // [{ name, path }]
    box.querySelector('.mv-path').innerHTML = [{ name: 'Vault', path: '' }, ...t].map((c, i, a) => (i === a.length - 1 ? `<b>${D.esc(c.name)}</b>` : `<button type="button" data-p="${D.esc(c.path)}">${D.esc(c.name)}</button>`)).join(`<i>${D.icon('chev')}</i>`);
    here.disabled = busy || !at || from.has(at.toLowerCase()) && from.size === 1 || inside(at); fresh.disabled = busy || !at;
  };
  async function go(path) {
    const me = ++ask; at = path; crumbs(); rows.classList.add('going');
    let items = []; let can = true; let err = '';
    try {
      if (!path) items = (await D.places(true)).filter((i) => i.path !== 'Backups');
      else { const d = await D.api(`/api/drive/list?v=2&path=${encodeURIComponent(path)}`); items = D.unpack(d).filter((i) => i.type === 'folder'); can = d.readOnly === false || d.can === 'add' || !D.isPerson(); }
    } catch (e) { err = e.message; }
    if (me !== ask || !box.isConnected) return;
    rows.classList.remove('going');
    items = items.filter((i) => !list.some((x) => x.path === i.path));
    if (path) items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    rows.innerHTML = err ? `<p class="sheet-note">${D.esc(err)}</p>` : items.slice(0, 400).map(row).join('') || '<p class="sheet-note">No folders in here. “Move here” puts them in this one.</p>';
    rows.scrollTop = 0;
    if (!can) here.disabled = fresh.disabled = true;
  }
  box.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-p]'); if (p && !busy) return go(p.dataset.p);
    if (e.target.closest('[data-new]') && !fresh.disabled) {
      const into = at; const name = await D.askText('New folder', '', 'Create', 'Folder name'); if (!name) return;
      try { const r = await D.postJSON('/api/drive/mkdir', { path: into, name }); D.changed(into); go(r.path); } catch (x) { D.showToast(x.message, 'error'); }
      return;
    }
    if (e.target.closest('[data-here]') && !here.disabled) {
      busy = true; crumbs(); here.textContent = 'Moving…'; const to = at;
      try {
        let done = 0; let missed = 0; let why = '';
        for (let i = 0; i < list.length; i += 500) { const r = await D.postJSON('/api/drive/move', { paths: list.slice(i, i + 500).map((x) => x.path), to }); done += r.done; missed += r.missed; why ||= r.left?.[0] ? `${r.left[0].name}: ${r.left[0].why}` : ''; }
        if (box.isConnected) D.closeSheet();
        const name = to === D.home() ? 'the Vault' : `“${D.title(to).pop().name}”`;
        D.showToast(missed ? `${done} moved to ${name}, ${missed} not. ${why}` : `Moved to ${name}`, missed ? 'error' : 'success');
        D.changed();
      } catch (x) { busy = false; here.textContent = 'Move here'; crumbs(); D.showToast(x.message, 'error'); D.changed(); }
    }
  });
  go(list.length && dirOf(list[0].path) ? dirOf(list[0].path) : D.home());
}

// ---- several at once: to the recycle bin ----
export async function remove(list) {
  if (list.length === 1 ? !(await D.showConfirm(`Delete ${list[0].name}?`, 'It goes to Recently deleted, where you can put it back for 30 days.', 'Delete')) : !(await D.showConfirm(`Delete ${list.length} things?`, 'They go to Recently deleted, where you can put them back for 30 days. A folder goes with everything in it.', 'Delete'))) return false;
  let done = 0; let bad = null;
  for (const it of list) { try { await D.postJSON('/api/drive/delete', { path: it.path }); done++; } catch (e) { bad ||= e; if (e.offline) break; } }
  D.showToast(bad ? `${done} of ${list.length} deleted. ${bad.message}` : `${done} deleted`, bad ? 'error' : 'success');
  D.changed(); return true;
}

// ---- Recently deleted ----
const left = (goes) => { const d = Math.max(0, Math.ceil((goes - Date.now()) / 864e5)); return d <= 0 ? 'goes today' : d === 1 ? '1 day left' : `${d} days left`; };
export async function bin() {
  const body = D.openSheet('Recently deleted', '<p class="sheet-note ld-late">Loading…</p>'); const wait = body.firstElementChild;
  let d; try { d = await D.api('/api/drive/bin'); } catch (e) { if (wait.isConnected) body.innerHTML = `<p class="sheet-note">${D.esc(e.status === 404 ? 'Your PC needs its update first. It does that by itself within a few minutes.' : e.message)}</p>`; return; }
  if (!wait.isConnected) return; // another sheet is there by now
  if (!d.items.length) { body.innerHTML = '<p class="sheet-note">Nothing here. What you delete stays for 30 days, so you can put it back.</p>'; return; }
  const where = (p) => (dirOf(p) === D.home() ? 'Vault' : D.title(dirOf(p)).map((c) => c.name).join(' › ') || 'Vault');
  body.innerHTML = `<p class="sheet-note">Kept for ${d.days} days, then gone for good.</p><div class="bn">${d.items.map((it, i) => `<div class="bn-row"><span class="bn-ic">${D.icon({ folder: 'folder', image: 'image', video: 'film', audio: 'music', pdf: 'doc', text: 'doc' }[it.kind] || 'box')}</span><span class="bn-text"><b>${D.esc(it.name)}</b><span class="soft">${D.esc([where(it.from), D.fmtBytes(it.size), left(it.goes)].join(' · '))}</span></span><button type="button" class="btn" data-i="${i}" aria-label="Put back ${D.esc(it.name)}">Put back</button></div>`).join('')}</div>${d.more ? `<p class="sheet-note">And ${d.more} older ones.</p>` : ''}`;
  body.querySelector('.bn').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-i]'); if (!b || b.disabled) return; const it = d.items[b.dataset.i]; b.disabled = true; b.textContent = 'Putting back…';
    try {
      const r = await D.postJSON('/api/drive/restore', { id: it.id }); const row = b.closest('.bn-row'); D.showToast(`${r.path.split('/').pop()} is back in ${where(r.path)}`, 'success'); D.changed();
      row.remove(); if (!body.querySelector('.bn-row')) body.innerHTML = '<p class="sheet-note">Nothing left here.</p>';
    } catch (x) { b.disabled = false; b.textContent = 'Put back'; D.showToast(x.message, 'error'); }
  });
}
