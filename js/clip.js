// The Lair > Clipboard (27 Dec 2026): copy on one device, paste on another.
//  - On your PC now: what was last copied on the PC (words, a picture, files), without doing anything there. Asked only
//    while this page is on screen (lair-server hands.js, /api/clip). Copies from password apps are left alone by the PC.
//  - Kept: the list in the helper (doc 'clipboard', newest first, up to 100, under 90 KB), so words work with the PC off.
//    { id, text, at, from, title?, pin?, file?: { path, type, size } }   a picture or file lies in Files/Clipboard on the PC
//  Somebody else with the Clipboard switched on has a list of their own, their pictures in their own folder (D.mine), and
//  nothing of the PC's clipboard.
//   init(deps)   show()   take(files)
let D = null; let root = null; let clips = []; let known = null; let pc = null; let pcPic = ''; let pics = new Map(); let filter = 'all'; let q = '';
let DIR = 'Files/Clipboard'; const MAX = 100; let KEY = 'lair.clip'; const $q = (s) => root.querySelector(s);
const UA = navigator.userAgent; const APPLE = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const HERE = /iPhone/.test(UA) ? 'iPhone' : APPLE ? 'iPad' : /Android/.test(UA) ? 'Android' : /Windows/.test(UA) ? 'Windows' : /Macintosh/.test(UA) ? 'Mac' : 'Computer';
const oneLink = (t) => { const s = String(t || '').trim(); if (!/^https?:\/\/\S+$/i.test(s)) return null; try { return new URL(s); } catch { return null; } };
const host = (u) => u.hostname.replace(/^www\./, '');
const clean = (list) => (Array.isArray(list) ? list : []).filter((c) => c && typeof c.text === 'string').map((c) => { // a picture noted as a line of words, before 27 Dec 2026
  const m = !c.file && /^Picture in the Vault: Files › Clipboard › (.+)$/.exec(c.text); return m ? { ...c, text: m[1], file: { path: `${DIR}/${m[1]}`, type: 'image' } } : c; });
const kind = (c) => (c.file ? (/^image/.test(c.file.type || '') || /\.(jpe?g|png|gif|webp|avif|heic|heif)$/i.test(c.file.path) ? 'pic' : 'file') : oneLink(c.text) ? 'link' : 'words');
const order = (l) => [...l.filter((c) => c.pin), ...l.filter((c) => !c.pin)];
const say = (e) => D.showToast(e?.offline ? 'Your PC is asleep. Pictures and files need it on; words and links work without it.' : e?.message || 'That did not work.', 'error');

// ---------- the list ----------
let turn = 0; let line = Promise.resolve(); // changes go one after another; a list asked for before a change is old by then
async function load() {
  const t = turn;
  try { const got = order(clean(D.outApply('clipboard', (await D.edge('/data/clipboard')).value?.items))); if (t !== turn) return; clips = got; known = true; D.store.set(KEY, clips); } catch (e) { if (known !== true) known = e; }
  paint(); files();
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
const fresh = (text, more = {}) => ({ id: D.newId().slice(0, 12), text, at: Date.now(), from: HERE, ...more });
async function addWords(t, from = HERE) {
  const text = String(t || '').replace(/\r\n/g, '\n').trim().slice(0, 20000); if (!text) return false;
  const one = fresh(text, { from });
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
export async function take(list) { // pictures and files: to the PC, with a line here
  const all = [...list].filter((f) => f && f.size); if (!all.length) return;
  busy = all.length; let n = 0; note(); const made = [];
  try {
    await D.postJSON('/api/drive/mkdir', { path: DIR.slice(0, DIR.lastIndexOf('/')), name: 'Clipboard' }).catch((e) => { if (e.status !== 409) throw e; });
    for (const f of all) { note(++n, all.length); const path = await D.sendFile(f, DIR); if (path) made.push(fresh(path.split('/').pop(), { file: { path, type: f.type || '', size: f.size } })); }
  } catch (e) { say(e); }
  busy = 0; note();
  if (made.length) { try { await change((l) => [...made.reverse(), ...l]); files(true); D.haptic('light'); } catch (e) { say(e); } }
}
const note = (i = 0, n = 0) => { const el = root && $q('#cb-busy'); if (!el) return; el.hidden = !busy; el.textContent = busy ? (n > 1 ? `Sending ${i} of ${n} to the PC…` : 'Sending it to the PC…') : ''; };

// ---------- pictures and files on the PC: their small pictures and addresses ----------
let filesAt = 0;
async function files(now) {
  if (!clips.some((c) => c.file) || (!now && Date.now() - filesAt < 60_000 && clips.every((c) => !c.file || pics.has(c.file.path)))) return;
  filesAt = Date.now();
  try { const d = await D.api(`/api/drive/list?v=2&path=${encodeURIComponent(DIR)}`); pics = new Map((d.items || []).map((i) => [i.path, i])); pics.known = true; paint(); } catch { /* the PC is asleep: names only */ }
}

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
const onPc = (c) => { const it = pics.get(c.file.path); if (!it) D.showToast(pics.known ? 'That file is not in the Vault any more.' : 'Your PC is asleep, and the file is on it.', 'error'); return it; };
function whole(t) { const b = D.openSheet('All of it', '<textarea class="cb-all" readonly aria-label="The words"></textarea>'); const a = b.querySelector('textarea'); a.value = t; a.addEventListener('focus', () => a.select()); }
function copyOne(c) {
  if (!c.file) return copyWords(c.text);
  const it = onPc(c); if (!it) return null;
  if (kind(c) === 'pic') return copyPic(() => got(D.PC + (/\.(heic|heif|avif)$/i.test(it.name) || it.size > 12e6 ? it.preview || it.url : it.url)));
  return D.downloadItem(it);
}
function openOne(c) {
  const u = !c.file && oneLink(c.text); if (u) return window.open(u.href, '_blank', 'noopener');
  if (!c.file) return whole(c.text);
  const it = onPc(c); if (!it) return null;
  if (it.preview || it.kind === 'video') return D.openLightbox(it, clips.filter((x) => x.file).map((x) => pics.get(x.file.path)).filter(Boolean));
  return window.open(D.PC + it.url, '_blank', 'noopener');
}
async function toPc(c, open) {
  try { const r = c.file ? await D.postJSON('/api/clip/put', { path: c.file.path }) : await D.postJSON('/api/throw', { text: c.text, ...(open ? {} : { as: 'copy' }) }); D.haptic('light'); D.showToast(r.say || 'Ready to paste on your PC.', 'success'); if (!open) lookPc(); } catch (e) { D.showToast(e.offline ? 'Your PC is asleep.' : e.status === 404 && !c.file ? 'Your PC does not know this yet. Try again in a few minutes.' : e.message, 'error'); }
}
async function drop(gone) {
  const ids = new Set(gone.map((c) => c.id)); await change((l) => l.filter((c) => !ids.has(c.id)));
  for (const c of gone) if (c.file && !clips.some((x) => x.file?.path === c.file.path)) await D.postJSON('/api/drive/delete', { path: c.file.path }).catch(() => {}); // to Recently deleted
}
function more(c, at) {
  const k = kind(c); const it = c.file && pics.get(c.file.path); const acts = [];
  if (k === 'link' && !D.person) acts.push({ label: 'Open it on the PC', icon: 'pc', run: () => toPc(c, true) });
  if (!D.person) acts.push({ label: 'Ready to paste on the PC', icon: 'clip', run: () => toPc(c) });
  if (k === 'words') acts.push({ label: 'Show all of it', icon: 'doc', run: () => whole(c.text) });
  if (it) acts.push({ label: 'Download', icon: 'save', run: () => D.downloadItem(it) }, { label: 'Show in the Vault', icon: 'folder', run: () => D.openFolder(DIR) });
  if (navigator.share && !c.file) acts.push({ label: 'Share', icon: 'send', run: () => navigator.share(k === 'link' ? { url: c.text.trim() } : { text: c.text }).catch(() => {}) });
  acts.push({ label: c.pin ? 'Let it go from the top' : 'Keep it at the top', icon: 'star', run: () => change((l) => l.map((x) => { if (x.id !== c.id) return x; const { pin, ...rest } = x; return pin ? rest : { ...x, pin: 1 }; })).catch(say) });
  acts.push({ label: 'Remove', icon: 'bin', danger: true, run: () => drop([c]).catch(say) });
  D.actionSheet(k === 'link' ? c.title || host(oneLink(c.text)) : c.text.slice(0, 60), acts, at);
}

// ---------- drawing ----------
const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
function inside(c) {
  const k = kind(c);
  if (k === 'link') { const u = oneLink(c.text); const rest = `${u.pathname}${u.search}`.replace(/^\/$/, ''); return `<span class="cb-link">${D.icon('link')}<span><b>${D.esc(c.title || host(u))}</b><small>${D.esc(c.title ? host(u) : cut(decodeURI2(rest) || host(u), 90))}</small></span></span>`; }
  if (k === 'pic' || k === 'file') {
    const it = pics.get(c.file.path); const size = it?.size || c.file.size;
    if (k === 'pic' && it?.thumb) return `<img class="cb-pic" src="${D.esc(D.picUrl(it.preview || it.thumb))}" alt="${D.esc(c.text)}" loading="lazy" decoding="async">`;
    return `<span class="cb-link">${D.icon(k === 'pic' ? 'image' : 'doc')}<span><b>${D.esc(c.text)}</b><small>${pics.known && !it ? 'Not in the Vault any more' : [k === 'pic' ? 'Picture' : 'File', size ? D.fmtBytes(size) : ''].filter(Boolean).join(' · ')}</small></span></span>`;
  }
  return `<span class="cb-text">${D.esc(cut(c.text, 900))}</span>`;
}
const decodeURI2 = (s) => { try { return decodeURI(s); } catch { return s; } };
const VERB = { words: 'Copy', link: 'Copy', pic: 'Copy', file: 'Download' };
function card(c) {
  const k = kind(c); const btn = (w, l, ic = '') => `<button type="button" class="${ic ? 'round' : 'pill-btn'}" data-do="${w}"${ic ? ` aria-label="${l}" title="${l}"` : ''}>${ic ? D.icon(ic) : l}</button>`;
  return `<article class="card cb-i k-${k}" data-id="${D.esc(c.id)}"><button type="button" class="cb-main" data-do="copy" aria-label="${VERB[k]}: ${D.esc(cut(c.title || c.text, 80))}">${inside(c)}</button>
    <div class="cb-foot"><span class="soft">${c.pin ? `<i class="cb-star" title="Kept at the top">${D.icon('star')}</i>` : ''}${D.esc([c.from, D.ago(c.at || 0)].filter(Boolean).join(' · '))}</span>${btn('copy', VERB[k])}${k === 'words' ? '' : btn('open', 'Open')}${D.person ? '' : btn('pc', 'Ready to paste on the PC', 'pc')}${btn('more', 'More', 'more')}</div></article>`;
}
const FILTERS = [['all', 'All'], ['words', 'Words'], ['link', 'Links'], ['pic', 'Pictures'], ['file', 'Files']];
let drawn = '';
function paint() {
  if (!root) return;
  const have = new Set(clips.map(kind)); if (filter !== 'all' && !have.has(filter)) filter = 'all';
  $q('#cb-tools').hidden = clips.length < 6;
  $q('#cb-chips').innerHTML = have.size > 1 ? FILTERS.filter(([k]) => k === 'all' || have.has(k)).map(([k, l]) => `<button type="button" class="pill-btn${k === filter ? ' on' : ''}" aria-pressed="${k === filter}" data-f="${k}">${l}</button>`).join('') : '';
  const want = q.toLowerCase().split(/\s+/).filter(Boolean); const list = clips.filter((c) => (filter === 'all' || kind(c) === filter) && want.every((w) => `${c.title || ''} ${c.text}`.toLowerCase().includes(w)));
  const html = list.length ? list.map(card).join('') : `<p class="empty">${clips.length ? 'Nothing here matches.' : known === true ? `Nothing yet. Paste something above${D.person ? '' : ', or copy something on the PC'}.` : known ? D.esc(known.message) : 'Loading…'}</p>`;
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
  const btns = k === 'private' ? '' : k === 'files' ? b('keep', pc.n === 1 ? 'Bring it here' : 'Bring them here', true) : `${b('copy', 'Copy to this device', true)}${u ? b('open', 'Open') : ''}${b('keep', 'Keep in the list')}`;
  box.innerHTML = `<h2>${D.icon('pc')}Copied on your PC</h2>${body}${btns ? `<div class="cb-btns">${btns}</div>` : ''}`;
}
async function pcDo(what, b) {
  if (!pc) return;
  if (what === 'open') { const u = oneLink(pc.text); if (u) window.open(u.href, '_blank', 'noopener'); return; }
  if (what === 'copy') { if (pc.kind === 'words') copyWords(pc.text); else copyPic(() => picture(true)); return; }
  b.disabled = true;
  try {
    if (pc.kind === 'words') await addWords(pc.text, 'PC');
    else { const r = await D.postJSON('/api/clip/keep', { seq: pc.seq }); const made = r.files.map((f) => fresh(f.name, { from: 'PC', file: { path: f.path, type: pc.kind === 'picture' ? 'image/png' : '', size: f.size } })); await change((l) => [...made, ...l]); files(true); if (r.left) D.showToast('Folders were left out. The files are here.'); }
    b.textContent = 'In the list'; D.haptic('light');
  } catch (e) { b.disabled = false; say(e); }
}

// ---------- start ----------
export function init(deps) {
  D = deps; root = D.$('cb-body'); if (D.person) { DIR = `${D.mine}/Clipboard`; KEY = D.mineKey(KEY); }
  if (!document.querySelector('link[data-clip]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/clip.css?v=1'; l.dataset.clip = '1'; document.head.appendChild(l); }
  const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
  root.innerHTML = `<div class="cb-side"><section class="card cb-now" id="cb-pc" aria-live="polite" hidden></section>
      <section class="card cb-in"><button type="button" class="btn btn-primary" id="cb-paste">${D.icon('clip')}Paste</button>
        <textarea id="cb-words" rows="2" maxlength="20000" placeholder="Or type something here" aria-label="Words to keep"></textarea>
        <div class="cb-btns"><button type="button" class="btn" id="cb-file">${D.icon('image')}Picture or file</button></div><button type="button" class="btn" id="cb-add" hidden>${D.icon('plus')}Add</button>
        <input type="file" id="cb-input" multiple hidden><p class="soft" id="cb-busy" role="status" hidden></p><p class="soft cb-tip">${mouse ? 'Ctrl+V works anywhere on this page, and files can be dropped on it.' : 'It is on your other devices right away.'}</p></section></div>
    <div class="cb-kept"><div class="cb-tools" id="cb-tools" hidden><div class="cb-chips" id="cb-chips"></div><label class="search card">${D.icon('search')}<input type="search" id="cb-q" placeholder="Find" aria-label="Find in the Clipboard" autocomplete="off" enterkeyhint="search"></label></div>
      <div class="cb-list" id="cb-list"></div><button type="button" class="link-btn" id="cb-clear" hidden>Remove everything that is not kept at the top</button></div>`;
  const words = $q('#cb-words'); const add = $q('#cb-add'); const typed = () => { add.hidden = !words.value.trim(); D.draftSet('clip', words.value); };
  words.value = D.draftGet('clip'); add.hidden = !words.value.trim(); words.addEventListener('input', typed);
  const send = async () => { if (!words.value.trim()) return; add.disabled = true; try { await addWords(words.value); words.value = ''; typed(); D.haptic('light'); } catch (e) { say(e); } add.disabled = false; };
  add.addEventListener('click', send); words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
  $q('#cb-paste').addEventListener('click', paste);
  $q('#cb-file').addEventListener('click', () => $q('#cb-input').click()); $q('#cb-input').addEventListener('change', (e) => { const l = [...e.target.files]; e.target.value = ''; take(l); });
  $q('#cb-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; paint(); } });
  $q('#cb-q').addEventListener('input', (e) => { q = e.target.value; paint(); });
  $q('#cb-pc').addEventListener('click', (e) => { const b = e.target.closest('[data-pc]'); if (b) pcDo(b.dataset.pc, b); });
  $q('#cb-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]'); const c = b && clips.find((x) => x.id === b.closest('.cb-i').dataset.id); if (!c) return;
    if (b.dataset.do === 'copy') copyOne(c); else if (b.dataset.do === 'open') openOne(c); else if (b.dataset.do === 'pc') toPc(c); else more(c, b);
  });
  $q('#cb-list').addEventListener('error', (e) => { if (e.target.classList?.contains('cb-pic')) { const p = clips.find((c) => c.id === e.target.closest('.cb-i')?.dataset.id); e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'cb-text', textContent: p?.text || 'Picture' })); } }, true);
  $q('#cb-clear').addEventListener('click', async () => {
    const gone = clips.filter((c) => !c.pin); const f = gone.filter((c) => c.file).length;
    if (!(await D.showConfirm('Remove everything from the Clipboard?', `${gone.length} things go from all your devices${clips.length > gone.length ? '; what you kept at the top stays' : ''}.${f ? ' Pictures and files wait in Recently deleted for 30 days.' : ''}`, 'Remove'))) return;
    drop(gone).catch(say);
  });
  const view = D.$('view-clip'); const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  view.addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); view.classList.add('cb-over'); } }); view.addEventListener('dragleave', (e) => { if (!view.contains(e.relatedTarget)) view.classList.remove('cb-over'); });
  view.addEventListener('drop', (e) => { view.classList.remove('cb-over'); if (has(e)) { e.preventDefault(); take(e.dataTransfer.files); } });
  // Ctrl+V anywhere on the page; pictures and files come through lair.js's own paste (take)
  document.addEventListener('paste', async (e) => {
    if (D.current() !== 'clip' || document.querySelector('.overlay.active') || e.clipboardData?.files.length || e.target.closest?.('input, textarea')) return;
    const t = e.clipboardData?.getData('text/plain'); if (t?.trim()) { e.preventDefault(); try { await addWords(t); D.haptic('light'); } catch (err) { say(err); } }
  });
  document.addEventListener('lair-outbox', () => { clips = order(clean(D.store.get(KEY))); paint(); });
  document.addEventListener('visibilitychange', () => { if (D.current() === 'clip' && D.awake()) show(); });
  clips = order(clean(D.store.get(KEY))); if (clips.length) known = true;
}
async function paste() {
  const c = navigator.clipboard; const box = $q('#cb-words');
  if (!c?.read && !c?.readText) { box.focus(); return D.showToast('Press and hold in the box, then Paste.'); }
  try {
    if (c.read) {
      const items = await c.read(); const got2 = [];
      for (const i of items) { const t = i.types.find((x) => x.startsWith('image/')); if (t && !i.types.includes('text/plain')) { const b = await i.getType(t); const at = new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.'); got2.push(new File([b], `Copied ${at}.${t.split('/')[1].replace('jpeg', 'jpg').replace(/\W.*$/, '')}`, { type: t })); } }
      if (got2.length) return take(got2);
      for (const i of items) { const t = ['text/plain', 'text/uri-list'].find((x) => i.types.includes(x)); if (t && await addWords(await (await i.getType(t)).text())) return D.haptic('light'); }
      return D.showToast('Nothing is copied on this device.');
    }
    if (!(await addWords(await c.readText()))) D.showToast('Nothing is copied on this device.');
  } catch (e) { if (e?.name === 'NotAllowedError' || e?.name === 'NotFoundError' || e?.name === 'DataError') { box.focus(); D.showToast('This browser did not allow it. Press and hold in the box, then Paste.'); } else say(e); }
  return null;
}
let beat = 0; let ticks = 0;
export function show() {
  paint(); paintPc(); load(); lookPc(); clearInterval(beat); ticks = 0;
  beat = setInterval(() => { if (D.current() !== 'clip' || ++ticks > 60) { clearInterval(beat); return; } if (!D.awake()) return; lookPc(); if (ticks % 3 === 0) load(); }, 10_000); // ten quiet minutes, then it waits for the page to be opened or looked at again
}
