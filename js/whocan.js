// Who can watch this film, or open this folder (31 Dec 2026): the people of Settings > People with a tick or "No", on the
// thing itself. The same lists as there: a film is hidden from somebody who has Watchables, and shared on its own with
// somebody who has not; a folder is shared, look only. The helper keeps it and the PC refuses the rest.
//   open({ name, paths, what: 'watch' | 'open', place }, anchor)
let D = null;
export function init(deps) { D = deps; }

const low = (s) => String(s).toLowerCase(); const top = (p) => low(p).split('/')[0];
const AREA = { movies: 'movies', photos: 'photos', files: 'files', music: 'music' };
const WHOLE = { photos: 'the whole Gallery', files: 'the whole Vault', music: 'all of Audibles' };
const inside = (p, dir) => p === dir || p.startsWith(`${dir}/`);
// A Stash is its owner's alone (2 Jan 2027): switching Watchables on gives nobody a video saved from a link, only a tick here
const STASH = 'movies/downloads/';
const lent = (p, r) => (p.folders || []).some((f) => low(f.path).startsWith(STASH) && inside(r, low(f.path)));
// May this person see it, by what is switched on, shared and hidden (the PC works it out the same way)
export function sees(p, path) {
  const r = low(path);
  if ((p.hide || []).some((h) => inside(r, low(h)))) return false;
  if (r.startsWith(STASH)) return lent(p, r);
  return (p.areas || []).includes(AREA[top(path)]) || (p.folders || []).some((f) => inside(r, low(f.path)));
}
// The person with this one thing given or taken away; words when it cannot be done here
export function given(p, path, on) {
  const r = low(path); const film = top(path) === 'movies'; const own = r.startsWith(STASH); const all = !own && (p.areas || []).includes(AREA[top(path)]);
  let hide = (p.hide || []).filter((h) => !inside(low(h), r)); let folders = [...(p.folders || [])];
  if (on) {
    const over = hide.find((h) => inside(r, low(h))); if (over) return `${over.split('/').pop()} is hidden from ${p.name}. Give them that first.`;
    if (own ? !lent(p, r) : !all && !folders.some((f) => inside(r, low(f.path)))) folders.push({ path, can: 'look' });
    return { hide, folders };
  }
  folders = folders.filter((f) => !inside(low(f.path), r));
  const up = folders.find((f) => inside(r, low(f.path)) && (!own || low(f.path).startsWith(STASH)));
  if (film && (all || up)) { hide = [...hide, path]; return { hide, folders }; }
  if (all) return `${p.name} has ${WHOLE[top(path)]}. Switch that off in Settings › People first.`;
  if (up) return `${p.name} has all of ${up.path.split('/').pop()}. Take that away first.`;
  return { hide, folders };
}

export async function open(t, anchor) {
  const title = `Who can ${t.what} ${t.name}`; let people; let last = null; let box = null; let sent = false; const busy = new Set();
  const can = (p) => t.paths.every((x) => sees(p, x));
  const chat = () => (last && can(last) ? last : people.find(can)); // the one just ticked, else the first who has it
  const line = (id, name, on) => `<button type="button" class="popm-i wc-i${on ? ' on' : ''}" role="menuitemcheckbox" aria-checked="${on}" data-p="${D.esc(id)}"><b>${D.esc(name)}</b>${on ? D.icon('check') : '<small>No</small>'}</button>`;
  const paint = () => {
    const at = box.contains(document.activeElement) ? document.activeElement.dataset.p : null; const to = chat();
    box.innerHTML = people.length ? people.map((p) => line(p.id, p.name, can(p))).join('') + (people.length > 1 ? line('*', 'Everyone', people.every(can)) : '')
      + (to && (to.areas || []).includes('chat') ? `<button type="button" class="wc-send" data-send="${D.esc(to.id)}"${sent ? ' disabled' : ''}>${sent ? 'Sent' : `Send ${D.esc(to.name)} a message about it`}</button>` : '')
      : `<p class="wc-none">Nobody else can sign in yet.</p><button type="button" class="popm-i wc-i" data-people><b>Add somebody in Settings › People</b></button>`;
    if (at) box.querySelector(`[data-p="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
  };
  const save = async (p, on) => {
    if (busy.has(p.id)) return; const was = { hide: p.hide, folders: p.folders };
    for (const x of t.paths) { if (sees(p, x) === on) continue; const n = given(p, x, on); if (typeof n === 'string') { Object.assign(p, was); D.toast(n, 'error'); return; } Object.assign(p, n); }
    if (p.hide === was.hide && p.folders === was.folders) return;
    if (on) { last = p; sent = false; }
    busy.add(p.id); paint();
    try { await D.edgeJSON('PATCH', `/people/${encodeURIComponent(p.id)}`, { hide: p.hide, folders: p.folders }); D.fresh(); } catch (e) { Object.assign(p, was); D.toast(e.message, 'error'); }
    busy.delete(p.id); paint();
  };
  const press = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-people')) { location.href = '/admin#people'; return; }
    D.haptic('pick');
    if (b.dataset.send) {
      const to = people.find((p) => p.id === b.dataset.send); b.disabled = true;
      const room = `dm:${[to.id, 'owner'].sort((x, y) => (x < y ? -1 : 1)).join(':')}`;
      const text = `${t.name} is ${t.what === 'watch' ? 'in Watchables for you' : 'open for you'}: https://ibadhasan.com/lair#${t.place}`;
      try { await D.edgeJSON('POST', '/chat/send', { room, text }); sent = true; paint(); } catch (err) { b.disabled = false; D.toast(err.message, 'error'); }
      return;
    }
    if (b.dataset.p === '*') { const on = !people.every(can); for (const p of people) if (can(p) !== on) await save(p, on); return; }
    const p = people.find((x) => x.id === b.dataset.p); if (p) save(p, !can(p));
  };
  try { people = ((await D.edge('/people')).people || []).filter((p) => !p.legacy); } catch (e) { D.toast(e.message, 'error'); return; }
  const fill = (el) => { box = document.createElement('div'); box.className = 'wc'; el.appendChild(box); box.addEventListener('click', press); paint(); };
  if (!(anchor && D.pop(anchor, title, fill))) fill(D.sheet(title, ''));
}
