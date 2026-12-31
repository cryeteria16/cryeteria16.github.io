// The Lair > take along (31 Dec 2026): a pile that goes with the owner from page to page. Photos, videos, files, folders,
// songs and words are put on it from their own menus; a small stack above the taskbar shows how much there is.
// Its menu: Send (js/clip.js), Put here (into the open Vault folder), Empty. Nothing is copied or moved by taking it along.
//   init(deps)   add(things, own)   list()   out(id)   empty(forget)   freshen()   paint()
// One thing: { id, path, name, kind, folder?, size?, thumb?, own? } or { id, text }. own: a copy sent up for this pile only,
// put in Recently deleted again when it is taken off without having been sent.
let D = null; let chip = null; const KEY = 'lair.along'; const MAX = 200;
export const list = () => (D.store.get(KEY) || []).filter((x) => x && x.id && (typeof x.path === 'string' || typeof x.text === 'string'));
const put = (l) => { if (l.length) D.store.set(KEY, l); else D.store.del(KEY); paint(); document.dispatchEvent(new Event('lair-along')); };
const slim = (i, own) => ({ id: D.newId().slice(0, 12), path: i.path, name: i.name || i.path.split('/').pop(), kind: i.kind || '', ...(i.type === 'folder' || i.folder ? { folder: 1 } : {}), ...(i.size ? { size: i.size } : {}), ...(i.thumb ? { thumb: i.thumb } : {}), ...(own ? { own: 1 } : {}) });
const plural = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const KINDS = [['image', 'photo', 'photos'], ['video', 'video', 'videos'], ['audio', 'song', 'songs'], ['folder', 'folder', 'folders'], ['words', 'note', 'notes'], ['link', 'link', 'links'], ['file', 'file', 'files']];
export const isLink = (t) => /^https?:\/\/\S+$/i.test(String(t || '').trim());
const sort = (x) => (typeof x.text === 'string' ? (isLink(x.text) ? 'link' : 'words') : x.folder ? 'folder' : ['image', 'video', 'audio'].includes(x.kind) ? x.kind : 'file');
export function says(l) { // "4 photos, 2 files and a song"
  const parts = KINDS.map(([k, one, many]) => [l.filter((x) => sort(x) === k).length, one, many]).filter(([n]) => n).map(([n, one, many]) => (n === 1 ? `1 ${one}` : plural(n, one, many)));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
}
export function add(things, own) {
  const had = list(); const now = [...had]; let n = 0; let full = false;
  for (const i of things) {
    const same = now.find((x) => (typeof i.text === 'string' ? x.text === i.text : x.path === i.path)); if (same) continue;
    if (now.length >= MAX) { full = true; break; }
    now.push(typeof i.text === 'string' ? { id: D.newId().slice(0, 12), text: i.text.slice(0, 20000) } : slim(i, own)); n++;
  }
  if (n) { put(now); D.haptic('pick'); if (chip && !chip.hidden) chip.animate?.([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); }
  if (full) D.showToast(`${MAX} things is the most you can take along.`, 'error');
  return n;
}
const binned = (l) => { for (const x of l) if (x.own) D.postJSON('/api/drive/delete', { path: x.path }).catch(() => {}); }; // to Recently deleted
export function out(id) { const l = list(); const x = l.find((y) => y.id === id); if (x) { put(l.filter((y) => y !== x)); binned([x]); } }
export function empty(sent) { const l = list(); put([]); if (!sent) binned(l); }
// The small pictures' addresses run out after a day or two, and a file may be gone: asked again when Send is opened
export async function freshen() {
  const l = list(); const paths = l.filter((x) => x.path).map((x) => x.path); if (!paths.length) return [];
  const { items } = await D.postJSON('/api/drive/items', { paths }); const by = new Map(items.map((i) => [i.path, i])); const asked = new Set(paths);
  const now = list(); const next = now.filter((x) => !x.path || !asked.has(x.path) || by.has(x.path)).map((x) => (by.has(x.path) ? { ...slim(by.get(x.path), x.own), id: x.id } : x));
  if (JSON.stringify(next) !== JSON.stringify(now)) { put(next); if (next.length < now.length) D.showToast(`${plural(now.length - next.length, 'thing is', 'things are')} not in the Vault any more.`); }
  return items;
}
async function putHere(at) {
  const l = list().filter((x) => x.path); const where = at.name;
  try {
    const r = await D.postJSON('/api/drive/move', { paths: l.map((x) => x.path), to: at.path }); const left = new Set((r.left || []).map((x) => x.name));
    put(list().filter((x) => !x.path || left.has(x.name))); D.changed(); D.haptic('ok');
    D.showToast(r.missed ? `${r.done} moved to ${where}. ${r.left[0].name}: ${r.left[0].why}` : `Moved to ${where}`, r.missed ? 'error' : 'success');
  } catch (e) { D.showToast(e.offline ? 'Your PC is asleep, and the files are on it.' : e.message, 'error'); }
}
function menu() {
  const l = list(); const at = D.here(); const files = l.filter((x) => x.path);
  D.actionSheet(says(l), [
    { label: 'Send', icon: 'send', run: () => D.openView('clip') },
    ...(at && files.length ? [{ label: `Put here · moves ${files.length === 1 ? 'it' : 'them'} into ${at.name}`, icon: 'folder', run: () => putHere(at) }] : []),
    { label: 'Empty', icon: 'x', run: () => empty() },
  ], chip);
}
export function paint() {
  const l = list(); const show = l.length > 0 && D.may() && D.shows();
  if (!chip) {
    if (!show) return;
    chip = document.createElement('button'); chip.type = 'button'; chip.className = 'along app-only'; chip.id = 'along'; chip.setAttribute('aria-haspopup', 'menu'); chip.addEventListener('click', menu); document.body.appendChild(chip);
  }
  chip.hidden = !show; if (!show) return;
  const pics = l.filter((x) => x.thumb).slice(-2); const sig = `${l.length}|${pics.map((x) => x.id)}`; if (chip._sig === sig) return; chip._sig = sig;
  chip.setAttribute('aria-label', `You took along ${says(l)}`); chip.title = says(l);
  chip.innerHTML = `<span class="al-st">${pics.length ? pics.map((x) => `<img src="${D.esc(D.picUrl(x.thumb))}" alt="">`).join('') : D.icon('stack')}</span><b>${l.length}</b>`;
}
export function init(deps) {
  D = deps; paint();
  window.addEventListener('storage', (e) => { if (e.key === null || String(e.key).startsWith(KEY)) { paint(); document.dispatchEvent(new Event('lair-along')); } }); // another window of The Lair
}
