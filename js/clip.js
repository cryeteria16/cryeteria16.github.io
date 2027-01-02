// The Lair > Send (31 Dec 2026; the Clipboard page of 27 Dec grew into it): one place for everything that goes somewhere else.
//  - What goes: the pile that was taken along (js/along.js), and what is pasted, picked or written here.
//  - Where to: the PC (ready to paste), an iPhone or iPad (it waits on this page there, with an alert), someone in Chat,
//    anybody (a link), or a link where others put their files.
//  - Sent last: one list, the same on every device. The helper keeps it (doc 'clipboard', newest first, up to 100, under
//    90 KB), so words work with the PC off.
//    { id, text, at, from, to?, title?, pin?, got?, link?, file?: { path, type, size }, files?: [path] }
//    file: a copy sent up for this list, in Files/Clipboard; it goes to Recently deleted with its line.
//    files: things that live elsewhere in the Vault or Gallery; taking the line away never touches them.
//  Copied on your PC: what was last copied there, asked only while this page is on screen (lair-server hands.js, /api/clip).
//  Copies from password apps are left alone by the PC.
//  Somebody else with Send switched on has a list of their own, their files in their own folder (D.mine), sends to their own
//  devices and to people in Chat, and sees nothing of the PC's clipboard.
//   init(deps)   show()   take(files)
let D = null; let A = null; let root = null; let clips = []; let known = null; let pc = null; let pcPic = ''; let pics = new Map(); let filter = 'all'; let q = '';
let DIR = 'Files/Clipboard'; const MAX = 100; let KEY = 'lair.clip'; const $q = (s) => root.querySelector(s);
const UA = navigator.userAgent; const APPLE = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const HERE = /iPhone/.test(UA) ? 'iPhone' : APPLE ? 'iPad' : /Android/.test(UA) ? 'Android' : /Windows/.test(UA) ? 'Windows' : /Macintosh/.test(UA) ? 'Mac' : 'Computer';
const oneLink = (t) => { const s = String(t || '').trim(); if (!/^https?:\/\/\S+$/i.test(s)) return null; try { return new URL(s); } catch { return null; } };
const host = (u) => u.hostname.replace(/^www\./, '');
const clean = (list) => (Array.isArray(list) ? list : []).filter((c) => c && typeof c.text === 'string').map((c) => { // a picture noted as a line of words, before 27 Dec 2026
  const m = !c.file && /^Picture in the Vault: Files › Clipboard › (.+)$/.exec(c.text); return m ? { ...c, text: m[1], file: { path: `${DIR}/${m[1]}`, type: 'image' } } : c; });
const kind = (c) => (c.files ? 'many' : c.file ? (/^image/.test(c.file.type || '') || /\.(jpe?g|png|gif|webp|avif|heic|heif)$/i.test(c.file.path) ? 'pic' : 'file') : oneLink(c.text) ? 'link' : 'words');
const order = (l) => [...l.filter((c) => c.pin), ...l.filter((c) => !c.pin)];
const say = (e) => D.showToast(e?.offline ? 'Your PC is asleep. Pictures and files need it on; words and links work without it.' : e?.message || 'That did not work.', 'error');

// ---------- the list ----------
let turn = 0; let line = Promise.resolve(); // changes go one after another; a list asked for before a change is old by then
async function load() {
  const t = turn;
  try { const got = order(clean(D.outApply('clipboard', (await D.edge('/data/clipboard')).value?.items))); if (t !== turn) return; clips = got; known = true; D.store.set(KEY, clips); } catch (e) { if (known !== true) known = e; }
  paint(); smallPics();
}
function change(fn) { turn++; const p = line.then(() => changeNow(fn)); line = p.catch(() => {}); return p.finally(() => { turn++; }); }
async function changeNow(fn) {
  clips = await D.docChange('clipboard', clips, (list) => {
    const next = order(fn(clean(list)));
    const last = () => { for (let i = next.length - 1; i > 0; i--) if (!next[i].pin) return i; return next.length - 1; };
    while (next.length > MAX) next.splice(last(), 1);
    while (next.length > 1 && new Blob([JSON.stringify(next)]).size > 90_000) next.splice(last(), 1);
    return next;
  }, MAX);
  known = true; D.store.set(KEY, clips); paint();
}
const WHERE = HERE === 'Windows' ? 'computer' : HERE;
const fresh = (text, more = {}) => ({ id: D.newId().slice(0, 12), text, at: Date.now(), from: HERE, ...more });
async function addWords(t, from = HERE, more = {}) {
  const text = String(t || '').replace(/\r\n/g, '\n').trim().slice(0, 20000); if (!text) return false;
  const one = fresh(text, { from, ...more });
  await change((l) => { const was = l.find((c) => !c.file && c.text === text); return [{ ...one, ...(was?.pin ? { pin: 1 } : {}), ...(was?.title ? { title: was.title } : {}) }, ...l.filter((c) => c !== was)]; });
  if (oneLink(text) && !clips.find((c) => c.id === one.id)?.title) name(one.id, text);
  return true;
}
// a link gets its page's own title a moment later
async function name(id, url) {
  if (D.person) return;
  try { const i = await D.edge('/board/peek', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }); const title = String(i?.title || '').trim().slice(0, 140); if (title) await change((l) => l.map((c) => (c.id === id ? { ...c, title } : c))); } catch { /* the address alone */ }
}
let busy = 0;
export async function take(list) { // pictures and files of this device: a copy to the PC, then on the pile
  const all = [...list].filter((f) => f && f.size); if (!all.length) return;
  busy = all.length; let n = 0; note(); const made = [];
  try {
    if (D.person) await D.api('/api/drive/list?path=').catch(() => {}); // their own folder is made when their Vault is first asked for
    await D.postJSON('/api/drive/mkdir', { path: DIR.slice(0, DIR.lastIndexOf('/')), name: 'Clipboard' }).catch((e) => { if (e.status !== 409) throw e; });
    for (const f of all) { note(++n, all.length); const path = await D.sendFile(f, DIR); if (path) made.push({ path, name: path.split('/').pop(), size: f.size, kind: /^image/.test(f.type) ? 'image' : /^video/.test(f.type) ? 'video' : /^audio/.test(f.type) ? 'audio' : '' }); }
  } catch (e) { say(e); }
  busy = 0; note();
  if (made.length) { A.add(made, true); A.freshen().catch(() => {}); }
}
const note = (i = 0, n = 0) => { const el = root && $q('#cb-busy'); if (!el) return; el.hidden = !busy; el.textContent = busy ? (n > 1 ? `Bringing ${i} of ${n} to the PC…` : 'Bringing it to the PC…') : ''; };

// ---------- what the lines point to on the PC: small pictures and addresses ----------
let asked = new Map();
async function smallPics() {
  const first = clips.slice(0, 40).map((c) => c.file?.path || c.files?.[0]).filter(Boolean); const want = [...new Set(first)].filter((p) => Date.now() - (asked.get(p) || 0) > 600_000); if (!want.length) return;
  try { await look(want); paint(); } catch { /* the PC is asleep: names only */ }
}
async function look(paths) {
  const { items } = await D.postJSON('/api/drive/items', { paths }); for (const p of paths) { asked.set(p, Date.now()); pics.delete(p); } for (const i of items) pics.set(i.path, i); pics.known = true; return items;
}
const gone = (c) => pics.known && asked.has(c.file?.path || c.files?.[0]) && !pics.has(c.file?.path || c.files?.[0]);

// ---------- what is on the PC's clipboard ----------
let pcAsk = false;
async function lookPc() {
  if (pcAsk || D.person) return; pcAsk = true;
  try {
    const r = await D.api(`/api/clip${pc?.seq ? `?seen=${pc.seq}` : ''}`);
    if (!r.same) { pc = r; if (pcPic) URL.revokeObjectURL(pcPic); pcPic = ''; paintPc(); if (r.kind === 'picture') { pcPic = await picture(false).then((b) => URL.createObjectURL(b)); paintPc(); } }
  } catch { if (pc) { pc = null; paintPc(); } }
  pcAsk = false;
}
async function picture(full) { const r = await D.fetchWithAuth(`${D.PC}/api/clip/picture?seq=${pc.seq}${full ? '&full=1' : ''}`); if (!r.ok) throw new Error('Something else has been copied on the PC since.'); return r.blob(); }

// ---------- onto this device's clipboard ----------
async function copyWords(t) { try { await navigator.clipboard.writeText(t); D.haptic('light'); D.showToast('Copied', 'success'); return true; } catch { whole(t); return false; } }
async function png(blob) { // browsers take pictures as PNG only
  if (blob.type === 'image/png') return blob;
  const b = await createImageBitmap(blob); const k = Math.min(1, 4096 / Math.max(b.width, b.height)); const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close?.();
  return new Promise((ok, no) => { c.toBlob((x) => (x ? ok(x) : no(new Error('This picture could not be read.'))), 'image/png'); });
}
async function copyPic(get) {
  if (!window.ClipboardItem || !navigator.clipboard?.write) return D.showToast('This browser cannot copy pictures. Use Download instead.', 'error');
  let why = null; const p = get().then(png).catch((e) => { why = e; throw e; }); p.catch(() => {});
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': p })]); D.haptic('light'); D.showToast('Picture copied', 'success'); } catch { D.showToast(why?.message || 'This browser did not allow copying the picture.', 'error'); }
}
const got = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('The picture could not be read.'); return r.blob(); };
async function onPc(c) { // everything a line stands for, as it is on the PC now
  const paths = c.file ? [c.file.path] : c.files; const had = paths.map((p) => pics.get(p)); if (had.every(Boolean)) return had;
  let items; try { items = await look(paths); } catch (e) { D.showToast(e.offline ? 'Your PC is asleep, and the files are on it.' : e.message, 'error'); return null; }
  if (!items.length) { D.showToast(paths.length > 1 ? 'Those files are not in the Vault any more.' : 'That file is not in the Vault any more.', 'error'); return null; } return items;
}
function whole(t) { const b = D.openSheet('All of it', '<textarea class="cb-all" readonly aria-label="The words"></textarea>'); const a = b.querySelector('textarea'); a.value = t; a.addEventListener('focus', () => a.select()); }
async function getOne(c, btn) { // words are copied; a single picture too where there is a mouse; files are saved to this device
  if (!c.file && !c.files) return copyWords(c.link || c.text);
  if (kind(c) === 'pic' && !D.touch && pics.has(c.file.path)) { const it = pics.get(c.file.path); return copyPic(() => got(D.PC + (/\.(heic|heif|avif)$/i.test(it.name) || it.size > 12e6 ? it.preview || it.url : it.url))); }
  const items = await onPc(c); if (!items) return false; const real = items.filter((i) => i.type !== 'folder');
  if (!real.length) { D.openFolder(items[0].path); return true; }
  if (real.length < items.length) D.showToast('Folders stay in the Vault. The files come along.');
  if (real.length > 20 && !D.touch) { D.showToast('More than 20: open them in the Vault instead.', 'error'); return false; }
  return D.saveToDevice(real, btn);
}
async function openOne(c) {
  const u = !c.file && !c.files && oneLink(c.text); if (u) return window.open(u.href, '_blank', 'noopener');
  if (!c.file && !c.files) return whole(c.text);
  const items = await onPc(c); if (!items) return null; const it = items[0];
  if (it.type === 'folder') return D.openFolder(it.path);
  const seen = items.filter((x) => x.preview || x.kind === 'video'); if (seen.includes(it)) return D.openLightbox(it, seen);
  return window.open(D.PC + it.url, '_blank', 'noopener');
}
const pcSay = (e) => D.showToast(e.offline ? 'Your PC is asleep.' : e.status === 404 && /^Not found|Cannot POST/i.test(e.message) ? 'Your PC does not know this yet. Try again in a few minutes.' : e.message, 'error');
async function toPc(c, open) {
  try { const r = c.file || c.files ? await D.postJSON('/api/clip/put', c.file ? { path: c.file.path } : { paths: c.files }) : await D.postJSON('/api/throw', { text: c.text, ...(open ? {} : { as: 'copy' }) }); D.haptic('light'); D.showToast(r.say || 'Ready to paste on your PC.', 'success'); if (!open) lookPc(); } catch (e) { pcSay(e); }
}
async function drop(gone) {
  const ids = new Set(gone.map((c) => c.id)); await change((l) => l.filter((c) => !ids.has(c.id)));
  const still = new Set([...clips.flatMap((x) => [x.file?.path, ...(x.files || [])]), ...A.list().map((x) => x.path)]);
  for (const c of gone) for (const p of [c.file?.path, ...(c.files || [])]) if (p?.startsWith(`${DIR}/`) && !still.has(p)) { still.add(p); await D.postJSON('/api/drive/delete', { path: p }).catch(() => {}); } // only the copies made for this list, to Recently deleted
}
const again = (c) => { // back on the pile, to send it somewhere else too
  const paths = c.file ? [c.file.path] : c.files; if (!paths) return A.add([{ text: c.text }]);
  A.add(paths.map((p) => pics.get(p) || { path: p })); return A.freshen().catch(() => {});
};
function more(c, at) {
  const k = kind(c); const it = c.file && pics.get(c.file.path); const acts = [{ label: 'Send it somewhere else', icon: 'send', run: () => { again(c); scrollTo({ top: 0, behavior: 'smooth' }); } }];
  if (c.link) acts.push({ label: 'Copy the link', icon: 'link', run: () => copyWords(c.link) });
  if (k === 'link' && !D.person) acts.push({ label: 'Open it on the PC', icon: 'pc', run: () => toPc(c, true) });
  if (!D.person) acts.push({ label: 'Ready to paste on the PC', icon: 'clip', run: () => toPc(c) });
  if (k === 'words') acts.push({ label: 'Show all of it', icon: 'doc', run: () => whole(c.text) });
  if (it) acts.push({ label: 'Download', icon: 'save', run: () => D.downloadItem(it) }, { label: 'Show in the Vault', icon: 'folder', run: () => D.openFolder(DIR) });
  if (c.files) acts.push({ label: 'Show in the Vault', icon: 'folder', run: () => D.openFolder(c.files[0].split('/').slice(0, -1).join('/')) });
  if (navigator.share && !c.file && !c.files) acts.push({ label: 'Share', icon: 'send', run: () => navigator.share(k === 'link' ? { url: c.text.trim() } : { text: c.text }).catch(() => {}) });
  acts.push({ label: c.pin ? 'Let it go from the top' : 'Keep it at the top', icon: 'star', run: () => change((l) => l.map((x) => { if (x.id !== c.id) return x; const { pin, ...rest } = x; return pin ? rest : { ...x, pin: 1 }; })).catch(say) });
  acts.push({ label: 'Remove', icon: 'bin', danger: true, run: () => drop([c]).catch(say) });
  D.actionSheet(k === 'link' ? c.title || host(oneLink(c.text)) : c.text.slice(0, 60), acts, at);
}

// ---------- the pile, and where it can go ----------
const NUM = ['Nothing', 'One thing', 'Two things', 'Three things', 'Four things', 'Five things', 'Six things', 'Seven things', 'Eight things', 'Nine things', 'Ten things', 'Eleven things', 'Twelve things'];
let team = []; let devices = []; // people in Chat; the owner's devices that get alerts
const DL = 7; // days a link made here works
function paintPile() {
  if (!root) return; const l = A.list(); const n = l.length; const what = $q('.sd-what'); what.classList.toggle('none', !n);
  $q('#sd-n').textContent = n ? NUM[n] || `${n.toLocaleString()} things` : 'What goes along?';
  $q('#sd-sum').innerHTML = n ? `${D.esc(n === 1 ? l[0].name || cut(l[0].text, 90) : A.says(l))}` : 'Paste, pick or write something here, or choose Take along anywhere in The Lair.';
  $q('#sd-tools').hidden = !n;
  const top = l.slice(-3); const box = $q('#sd-pile'); const html = top.map((x, i) => `<span class="sd-p sd-p${top.length - 1 - i}">${x.thumb ? `<img src="${D.esc(D.picUrl(x.thumb))}" alt="">` : typeof x.text === 'string' ? `<q>${D.esc(cut(x.text, 160))}</q>` : `<i>${D.icon(x.folder ? 'folder' : { audio: 'music', video: 'film', image: 'image' }[x.kind] || 'doc')}</i><b>${D.esc(x.name)}</b>`}</span>`).join('');
  box.hidden = !n; if (box._h !== html) { box._h = html; box.innerHTML = html; }
  paintTo();
}
function places() {
  const l = A.list(); const files = l.filter((x) => x.path); const dirs = files.filter((x) => x.folder).length; const none = !l.length; const out = [];
  const lone = l.length === 1 && oneLink(l[0].text);
  if (!D.person) out.push({ id: 'pc', icon: 'pc', name: 'The PC', note: lone ? 'opens there' : 'ready to paste there', off: none });
  const names = [...new Set([...(D.person ? [] : ['iPhone', 'iPad']), ...devices.map((d) => d.device.split(',')[0]).filter((d) => !/^Windows/.test(d))])].filter((d) => d !== HERE && !(HERE === 'Android' && /^Android/.test(d)));
  for (const d of names) out.push({ id: `dev:${d}`, icon: /phone/i.test(d) ? 'phone' : /pad|tablet/i.test(d) ? 'tablet' : 'pc', name: d, note: devices.some((x) => x.device.startsWith(d)) ? 'an alert there, one tap saves it' : 'waits on this page there', off: none });
  if (D.person) out.push({ id: 'mine', icon: 'phone', name: 'My other devices', note: 'waits on this page there', off: none });
  for (const p of team) out.push({ id: `chat:${p.room}`, name: p.name, note: 'in Chat', off: none || (D.person && files.some((x) => x.kind !== 'image')) });
  if (D.share) out.push({ id: 'link', icon: 'link', name: 'Anybody', note: dirs && files.length > 1 ? 'a folder goes on its own' : files.length ? 'a link, open for a week' : 'through this device’s Share', off: none || (dirs > 0 && files.length > 1) }, { id: 'ask', icon: 'down', name: 'Ask for files', note: 'a link where others put theirs' });
  return out;
}
function paintTo() {
  const html = places().map((p) => `<button type="button" class="sd-t" data-to="${D.esc(p.id)}"${p.off ? ' disabled' : ''}>${p.icon ? D.icon(p.icon) : `<span class="sd-av" aria-hidden="true">${D.esc(p.name.slice(0, 1).toUpperCase())}</span>`}<b>${D.esc(p.name)}</b><small>${D.esc(p.note)}</small></button>`).join('');
  const box = $q('#sd-to'); if (box._h !== html) { box._h = html; box.innerHTML = html; }
}
// one line in the list for the files, one for each piece of words
async function noted(l, to, more = {}) {
  const files = l.filter((x) => x.path); const made = l.filter((x) => typeof x.text === 'string').map((x) => fresh(x.text.trim(), { to }));
  if (files.length === 1 && files[0].path.startsWith(`${DIR}/`)) made.push(fresh(files[0].name, { to, ...more, file: { path: files[0].path, type: files[0].kind === 'image' ? 'image' : '', size: files[0].size || 0 } }));
  else if (files.length) made.push(fresh(files.length === 1 ? files[0].name : A.says(files), { to, ...more, files: files.map((x) => x.path), ...(files.length === 1 ? { type: files[0].folder ? 'folder' : files[0].kind || 'file' } : {}) }));
  await change((was) => [...made, ...was]); smallPics();
}
function sent(words) {
  const box = $q('#sd-pile'); const fly = document.documentElement.hasAttribute('data-glass') && !matchMedia('(prefers-reduced-motion: reduce)').matches && box.animate && !box.hidden;
  const clear = () => { A.empty(true); }; D.haptic('ok'); if (words) D.showToast(words, 'success');
  if (fly) box.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-46px) scale(.86)', opacity: 0 }], { duration: 240, easing: 'cubic-bezier(.4, 0, 1, 1)' }).finished.then(clear, clear); else clear();
}
let going = false;
async function sendTo(id, btn) {
  if (going) return; const l = A.list(); const files = l.filter((x) => x.path); const words = l.filter((x) => typeof x.text === 'string'); if (!l.length && id !== 'ask') return;
  going = true; btn.classList.add('busy');
  try {
    if (id === 'pc') {
      const lone = l.length === 1 && oneLink(words[0]?.text); let done;
      if (files.length) done = await D.postJSON('/api/clip/put', files.length === 1 ? { path: files[0].path } : { paths: files.map((x) => x.path) });
      else done = await D.postJSON('/api/throw', { text: words.map((x) => x.text).join('\n\n'), ...(lone ? {} : { as: 'copy' }) });
      await noted(l, 'the PC'); sent(files.length && words.length ? 'The files are ready to paste on your PC. The words are in the list here.' : done.say || 'Ready to paste on your PC.'); if (!lone) lookPc();
    } else if (id === 'mine') { await noted(l, 'my devices'); sent('It waits on this page on your other devices.'); }
    else if (id.startsWith('dev:')) {
      const name = id.slice(4); await noted(l, name); const ids = devices.filter((d) => d.device.startsWith(name)).map((d) => d.id); let told = 0;
      if (ids.length) told = (await D.edge('/push/send', { method: 'POST', body: JSON.stringify({ ids, title: l.length === 1 && words.length ? cut(words[0].text, 90) : A.says(l), body: `From your ${WHERE}. Tap to ${files.length ? 'save' : 'copy'} ${l.length === 1 ? 'it' : 'them'}.` }) }).catch(() => ({}))).sent || 0;
      sent(told ? `Sent to your ${name}` : ids.length ? `It waits on your ${name}, but the alert did not get through.` : `It waits in Send on your ${name}`);
    } else if (id.startsWith('chat:')) {
      const room = id.slice(5); const who = team.find((p) => p.room === room)?.name || 'them'; const chat = await D.chat(); const pictures = files.length && files.length <= 10 && files.every((x) => x.kind === 'image'); let ok = true;
      if (pictures) { const items = await look(files.map((x) => x.path)); if (!items.length) throw new Error('Those files are not in the Vault any more.'); for (const i of items) { const r = await fetch(D.PC + (i.preview || i.url)); if (!r.ok) throw new Error('The PC could not send that picture.'); ok = await chat.sendTo(room, { pic: await r.blob() }) && ok; } }
      else if (files.length) { const s = await linkFor(files); ok = await chat.sendTo(room, { text: `${files.length === 1 ? files[0].name : A.says(files)}: ${s}` }); }
      for (const w of words) ok = await chat.sendTo(room, { text: w.text }) && ok;
      if (!ok) return; // Chat has said why; the pile stays
      await noted(l, who); sent(`Sent to ${who}`);
    } else if (id === 'link') {
      if (!files.length) { const text = words.map((x) => x.text).join('\n\n'); if (!navigator.share) { await copyWords(text); return; } try { await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; throw e; } await noted(l, 'someone'); sent(''); return; }
      const one = files.length === 1 ? files[0] : null; const thing = one ? { name: one.name, path: one.path } : { name: A.says(files), paths: files.map((x) => x.path) };
      D.makeShare(thing, one ? (one.folder ? 'folder' : 'file') : 'pics', (url) => { noted(l, 'anybody, a link', { link: url }).catch(say); sent(''); });
    } else if (id === 'ask') {
      const home = D.person ? D.mine : 'Files'; // someone else's files arrive in their own folder
      await D.postJSON('/api/drive/mkdir', { path: home, name: 'Received' }).catch((e) => { if (e.status !== 409) throw e; });
      D.makeShare({ name: 'Received', path: `${home}/Received` }, 'drop', (url) => { addWords(url, HERE, { title: 'A link where others put their files' }).catch(say); });
    }
  } catch (e) { pcSay(e); } finally { going = false; btn.classList.remove('busy'); }
}
// A link for others, also when this page was opened at the house address (home.ibadhasan.com leads nowhere outside)
const SITE = location.hostname === 'home.ibadhasan.com' ? 'https://ibadhasan.com' : location.origin;
async function linkFor(files) {
  if (files.length > 1 && files.some((x) => x.folder)) throw new Error('A folder goes on its own. Take the other things off first.');
  const one = files.length === 1 ? files[0] : null; const { share } = await D.postJSON('/api/shares', one ? { kind: one.folder ? 'folder' : 'file', path: one.path, days: DL, password: '' } : { kind: 'pics', paths: files.map((x) => x.path), name: A.says(files), days: DL, password: '' });
  return `${SITE}/share#${share.id}`;
}
function pileSheet() { // what is on it, each with a cross
  const b = D.openSheet('What goes along', '<div class="sheet-group sd-all"></div>'); const box = b.querySelector('.sd-all');
  const draw = () => { const l = A.list(); if (!l.length) { D.closeSheet(); return; } box.innerHTML = l.map((x) => `<div class="sd-row"><span class="sd-th">${x.thumb ? `<img src="${D.esc(D.picUrl(x.thumb))}" alt="" loading="lazy">` : D.icon(typeof x.text === 'string' ? (oneLink(x.text) ? 'link' : 'clip') : x.folder ? 'folder' : { audio: 'music', video: 'film', image: 'image' }[x.kind] || 'doc')}</span><span class="sd-nm">${D.esc(x.name || cut(x.text, 120))}</span><button type="button" class="round" data-off="${D.esc(x.id)}" aria-label="Take it off">${D.icon('x')}</button></div>`).join(''); };
  box.addEventListener('click', (e) => { const x = e.target.closest('[data-off]'); if (x) { A.out(x.dataset.off); draw(); } }); draw();
}

// ---------- the list ----------
const cut = (t, n) => { t = String(t || ''); return t.length > n ? `${t.slice(0, n)}…` : t; };
const decodeURI2 = (s) => { try { return decodeURI(s); } catch { return s; } };
const day = (ms) => { const d = new Date(ms); const now = new Date(); const gap = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return gap <= 0 ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : gap === 1 ? 'yesterday' : gap < 7 ? d.toLocaleDateString('en-GB', { weekday: 'long' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
const mineHere = (c) => !c.got && c.to === HERE && c.from !== HERE && Date.now() - (c.at || 0) < 7 * 864e5; // sent to this very device and not picked up yet
const lookOf = (c) => { const it = pics.get(c.file?.path || c.files?.[0]); const k = kind(c); const u = k === 'link' && oneLink(c.text);
  return { th: it?.thumb ? `<img src="${D.esc(D.picUrl(it.thumb))}" alt="" loading="lazy" decoding="async">` : D.icon(k === 'link' ? 'link' : k === 'words' ? 'clip' : k === 'pic' ? 'image' : it?.type === 'folder' || c.type === 'folder' ? 'folder' : { image: 'image', video: 'film', audio: 'music' }[c.type] || (c.files?.length > 1 ? 'stack' : 'doc')),
    name: u ? c.title || host(u) : c.text, sub: gone(c) ? 'not in the Vault any more' : u ? (c.title ? host(u) : cut(decodeURI2(`${u.pathname}${u.search}`).replace(/^\/$/, ''), 60)) : '' }; };
function lineOf(c) {
  const k = kind(c); const w = lookOf(c); const files = !!(c.file || c.files); const verb = files ? (k === 'pic' && !D.touch ? 'Copy' : 'Save') : 'Copy';
  return `<article class="cb-i k-${k}" data-id="${D.esc(c.id)}"><button type="button" class="cb-main" data-do="${files || k === 'link' ? 'open' : 'copy'}"><span class="sd-th">${w.th}</span><span class="cb-w"><b>${c.pin ? `<i class="cb-star" title="Kept at the top">${D.icon('star')}</i>` : ''}${D.esc(cut(w.name, 300))}</b>${w.sub ? `<small>${D.esc(w.sub)}</small>` : ''}</span><span class="cb-when">${D.esc(`${c.to ? `to ${c.to}` : c.from ? `from ${c.from === 'PC' ? 'the PC' : c.from === HERE ? `this ${WHERE}` : c.from}` : ''}, ${day(c.at || 0)}`.replace(/^, /, ''))}</span></button>
    <button type="button" class="round" data-do="copy" aria-label="${verb}" title="${verb}">${D.icon(verb === 'Copy' ? 'clip' : 'down')}</button><button type="button" class="round" data-do="more" aria-label="More" title="More">${D.icon('more')}</button></article>`;
}
function paintIn() { // something was sent to this device: on top, with one button
  const l = clips.filter(mineHere); const box = $q('#sd-in'); box.hidden = !l.length;
  const html = l.map((c) => { const w = lookOf(c); const files = !!(c.file || c.files); return `<article class="card sd-in" data-id="${D.esc(c.id)}"><span class="sd-th">${w.th}</span><span class="cb-w"><b>${D.esc(cut(w.name, 160))}</b><small>${D.esc(`from ${c.from === 'PC' || c.from === 'Windows' ? 'the PC' : `your ${c.from}`}, ${day(c.at || 0)}`)}</small></span><button type="button" class="btn btn-primary" data-in="get"><span>${files ? 'Save' : 'Copy'}</span></button><button type="button" class="round" data-in="ok" aria-label="Done with it" title="Done with it">${D.icon('x')}</button></article>`; }).join('');
  if (box._h !== html) { box._h = html; box.innerHTML = html; }
}
const picked = (c) => change((l) => l.map((x) => (x.id === c.id ? { ...x, got: 1 } : x))).catch(() => {});
const FILTERS = [['all', 'All'], ['words', 'Words'], ['link', 'Links'], ['files', 'Files']];
const inFilter = (c, f) => f === 'all' || (f === 'files' ? !!(c.file || c.files) : kind(c) === f);
let drawn = '';
function paint() {
  if (!root) return; paintIn();
  const have = FILTERS.filter(([f]) => clips.some((c) => inFilter(c, f))); if (!have.some(([f]) => f === filter)) filter = 'all';
  $q('#cb-tools').hidden = clips.length < 6;
  $q('#cb-chips').innerHTML = have.length > 2 ? have.map(([k, l]) => `<button type="button" class="pill-btn${k === filter ? ' on' : ''}" aria-pressed="${k === filter}" data-f="${k}">${l}</button>`).join('') : '';
  const want = q.toLowerCase().split(/\s+/).filter(Boolean); const list = clips.filter((c) => inFilter(c, filter) && want.every((w) => `${c.title || ''} ${c.text} ${c.to || ''} ${c.from || ''}`.toLowerCase().includes(w)));
  const html = list.length ? list.map(lineOf).join('') : `<p class="empty${clips.length || known ? '' : ' ld-late'}">${clips.length ? 'Nothing here matches.' : known === true ? 'Nothing yet.' : known ? D.esc(known.message) : 'Loading…'}</p>`;
  if (html !== drawn) { drawn = html; $q('#cb-list').innerHTML = html; }
  $q('#cb-clear').hidden = clips.filter((c) => !c.pin).length < 2;
}
function paintPc() {
  if (!root) return; const box = $q('#cb-pc'); const k = pc?.kind; box.hidden = !k || k === 'none'; if (box.hidden) { box.innerHTML = ''; return; }
  const u = k === 'words' && oneLink(pc.text); const b = (w, l, main) => `<button type="button" class="btn${main ? ' btn-primary' : ''}" data-pc="${w}">${l}</button>`;
  const body = k === 'private' ? '<p class="soft">A password app asked for its copy to be left alone, so it is not shown.</p>'
    : k === 'words' ? `<p class="cb-text">${D.esc(cut(pc.text.trim(), 900))}</p>${pc.n > 20000 ? '<p class="soft">Only the first 20,000 characters come along.</p>' : ''}`
      : k === 'picture' ? (pcPic ? `<img class="cb-pic" src="${pcPic}" alt="The picture copied on the PC">` : '<div class="cb-pic cb-wait"></div>')
        : `<p class="cb-text">${D.esc(pc.names.slice(0, 6).join('\n'))}${pc.n > 6 ? `\nand ${pc.n - 6} more` : ''}</p>`;
  const btns = k === 'private' ? '' : k === 'files' ? b('keep', 'Take along', true) : `${b('copy', 'Copy to this device', true)}${u ? b('open', 'Open') : ''}${b('keep', 'Take along')}`;
  box.innerHTML = `<h3 class="sd-h">Copied on your PC</h3>${body}${btns ? `<div class="cb-btns">${btns}</div>` : ''}`;
}
async function pcDo(what, b) {
  if (!pc) return;
  if (what === 'open') { const u = oneLink(pc.text); if (u) window.open(u.href, '_blank', 'noopener'); return; }
  if (what === 'copy') { if (pc.kind === 'words') copyWords(pc.text); else copyPic(() => picture(true)); return; }
  b.disabled = true;
  try {
    if (pc.kind === 'words') A.add([{ text: pc.text.trim() }]);
    else { const r = await D.postJSON('/api/clip/keep', { seq: pc.seq }); A.add(r.files.map((f) => ({ ...f, kind: pc.kind === 'picture' ? 'image' : '' })), true); A.freshen().catch(() => {}); if (r.left) D.showToast('Folders were left out. The files are here.'); }
    b.textContent = 'On the pile';
  } catch (e) { b.disabled = false; say(e); }
}

// ---------- start ----------
export function init(deps) {
  D = deps; A = D.along; root = D.$('cb-body'); if (D.person) { DIR = `${D.mine}/Clipboard`; KEY = D.mineKey(KEY); }
  if (!document.querySelector('link[data-clip]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/clip.css?v=2'; l.dataset.clip = '1'; document.head.appendChild(l); }
  root.innerHTML = `<div class="sd-ins" id="sd-in" aria-live="polite" hidden></div>
    <section class="sd-what"><h2 class="sd-n" id="sd-n"></h2><p class="sd-sum" id="sd-sum"></p>
      <button type="button" class="sd-pile" id="sd-pile" aria-label="See what goes along" hidden></button>
      <div class="sd-tools" id="sd-tools" hidden><button type="button" class="link-btn" id="sd-see">See all of it</button><button type="button" class="link-btn" id="sd-empty">Empty</button></div>
      <div class="cb-btns sd-add"><button type="button" class="btn" id="cb-paste">${D.icon('clip')}Paste</button><button type="button" class="btn" id="cb-file">${D.icon('image')}Picture or file</button><button type="button" class="btn" id="sd-write" aria-expanded="false">${D.icon('edit')}Write</button></div>
      <div class="sd-type" id="sd-type" hidden><textarea id="cb-words" rows="3" maxlength="20000" placeholder="Type something" aria-label="Words to send"></textarea><button type="button" class="btn" id="cb-add">${D.icon('plus')}Add</button></div>
      <input type="file" id="cb-input" multiple hidden><p class="soft" id="cb-busy" role="status" hidden></p></section>
    <div class="sd-side"><section class="card sd-to" id="sd-to" aria-label="Where to"></section><section class="cb-now" id="cb-pc" aria-live="polite" hidden></section></div>
    <section class="sd-last"><h3 class="sd-h">Sent last, on every device</h3>
      <div class="cb-tools" id="cb-tools" hidden><div class="cb-chips" id="cb-chips"></div><label class="search card">${D.icon('search')}<input type="search" id="cb-q" placeholder="Find" aria-label="Find in what was sent" autocomplete="off" enterkeyhint="search"></label></div>
      <div class="cb-list" id="cb-list"></div><button type="button" class="link-btn" id="cb-clear" hidden>Remove everything that is not kept at the top</button></section>`;
  const words = $q('#cb-words'); const box = $q('#sd-type');
  const write = (on) => { box.hidden = !on; $q('#sd-write').setAttribute('aria-expanded', String(on)); if (on) words.focus(); };
  words.value = D.draftGet('clip'); if (words.value.trim()) box.hidden = false; words.addEventListener('input', () => D.draftSet('clip', words.value));
  const addTyped = () => { const t = words.value.trim(); if (!t) return; A.add([{ text: t }]); words.value = ''; D.draftSet('clip', ''); write(false); };
  $q('#sd-write').addEventListener('click', () => write(box.hidden)); $q('#cb-add').addEventListener('click', addTyped);
  words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addTyped(); } });
  $q('#cb-paste').addEventListener('click', paste);
  $q('#cb-file').addEventListener('click', () => $q('#cb-input').click()); $q('#cb-input').addEventListener('change', (e) => { const l = [...e.target.files]; e.target.value = ''; take(l); });
  $q('#sd-pile').addEventListener('click', pileSheet); $q('#sd-see').addEventListener('click', pileSheet); $q('#sd-empty').addEventListener('click', () => A.empty());
  $q('#sd-to').addEventListener('click', (e) => { const b = e.target.closest('[data-to]'); if (b && !b.disabled) sendTo(b.dataset.to, b); });
  $q('#cb-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; paint(); } });
  $q('#cb-q').addEventListener('input', (e) => { q = e.target.value; paint(); });
  $q('#cb-pc').addEventListener('click', (e) => { const b = e.target.closest('[data-pc]'); if (b) pcDo(b.dataset.pc, b); });
  $q('#sd-in').addEventListener('click', async (e) => { const b = e.target.closest('[data-in]'); const c = b && clips.find((x) => x.id === b.closest('[data-id]').dataset.id); if (!c) return; if (b.dataset.in === 'ok' || await getOne(c, b)) picked(c); });
  $q('#cb-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]'); const c = b && clips.find((x) => x.id === b.closest('.cb-i').dataset.id); if (!c) return;
    if (b.dataset.do === 'copy') getOne(c, b); else if (b.dataset.do === 'open') openOne(c); else more(c, b);
  });
  root.addEventListener('error', (e) => { if (e.target.matches?.('.sd-th img')) e.target.replaceWith(document.createRange().createContextualFragment(D.icon('image'))); }, true);
  $q('#cb-clear').addEventListener('click', async () => {
    const l = clips.filter((c) => !c.pin); const f = l.filter((c) => c.file).length;
    if (!(await D.showConfirm('Clear this list?', `${l.length} lines go from all your devices${clips.length > l.length ? '; what you kept at the top stays' : ''}. Photos and files in the Gallery and the Vault are not touched.${f ? ' Copies that were only made for this list wait in Recently deleted for 30 days.' : ''}`, 'Clear'))) return;
    drop(l).catch(say);
  });
  const view = D.$('view-clip'); const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  view.addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); view.classList.add('cb-over'); } }); view.addEventListener('dragleave', (e) => { if (!view.contains(e.relatedTarget)) view.classList.remove('cb-over'); });
  view.addEventListener('drop', (e) => { view.classList.remove('cb-over'); if (has(e)) { e.preventDefault(); take(e.dataTransfer.files); } });
  // Ctrl+V anywhere on the page; pictures and files come through lair.js's own paste (take)
  document.addEventListener('paste', (e) => {
    if (D.current() !== 'clip' || document.querySelector('.overlay.active') || e.clipboardData?.files.length || e.target.closest?.('input, textarea')) return;
    const t = e.clipboardData?.getData('text/plain'); if (t?.trim()) { e.preventDefault(); A.add([{ text: t.trim() }]); }
  });
  document.addEventListener('lair-along', paintPile);
  document.addEventListener('lair-outbox', () => { clips = order(clean(D.store.get(KEY))); paint(); });
  document.addEventListener('visibilitychange', () => { if (D.current() === 'clip' && D.awake()) show(); });
  clips = order(clean(D.store.get(KEY))); if (clips.length) known = true;

}
async function paste() {
  const c = navigator.clipboard; const box = $q('#cb-words'); const byHand = (why) => { if ($q('#sd-type').hidden) $q('#sd-write').click(); box.focus(); D.showToast(why); };
  if (!c?.read && !c?.readText) return byHand('Press and hold in the box, then Paste.');
  try {
    if (c.read) {
      const items = await c.read(); const got2 = [];
      for (const i of items) { const t = i.types.find((x) => x.startsWith('image/')); if (t && !i.types.includes('text/plain')) { const b = await i.getType(t); const at = new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.'); got2.push(new File([b], `Copied ${at}.${t.split('/')[1].replace('jpeg', 'jpg').replace(/\W.*$/, '')}`, { type: t })); } }
      if (got2.length) return take(got2);
      for (const i of items) { const t = ['text/plain', 'text/uri-list'].find((x) => i.types.includes(x)); const w = t && (await (await i.getType(t)).text()).trim(); if (w) return A.add([{ text: w }]); }
      return D.showToast('Nothing is copied on this device.');
    }
    const w = (await c.readText()).trim(); if (w) A.add([{ text: w }]); else D.showToast('Nothing is copied on this device.');
  } catch (e) { if (e?.name === 'NotAllowedError' || e?.name === 'NotFoundError' || e?.name === 'DataError') byHand('This browser did not allow it. Press and hold in the box, then Paste.'); else say(e); }
  return null;
}
async function who() { // the people in Chat, and which of the owner's devices get alerts: asked when the page opens
  if (D.chatOk()) D.chat().then((m) => m.contacts()).then((l) => { team = l; paintTo(); }).catch(() => {});
  if (!D.person) D.edge('/push').then((d) => { let me = ''; try { me = localStorage.getItem('lair.push') || ''; } catch { /* private mode */ } devices = (d.devices || []).filter((x) => x.id !== me); paintTo(); }).catch(() => {});
}
let beat = 0; let ticks = 0;
export function show() {
  paintPile(); paint(); paintPc(); load(); lookPc(); who(); A.freshen().catch(() => {}); clearInterval(beat); ticks = 0;
  beat = setInterval(() => { if (D.current() !== 'clip' || ++ticks > 60) { clearInterval(beat); return; } if (!D.awake()) return; lookPc(); if (ticks % 3 === 0) load(); }, 10_000); // ten quiet minutes, then it waits for the page to be opened or looked at again
}
