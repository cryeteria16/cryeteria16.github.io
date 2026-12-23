// Right-click menus, and dragging things from one page to another (22 Dec 2026). Computers only: js/lair.js loads
// this where there is a mouse. Every window and side of js/windows.js is a page of its own and loads its own copy; the
// browser carries a drag from one to the other.
//   Menus: a right-click (or the Menu key) on a file, a photo, a song, a film… gives what its ••• button gives, as a small
//   menu at the pointer: actionSheet in lair.js asks menu here first. Photos, the open photo, several ticked photos and an
//   empty spot in the Vault have menus of their own. Text boxes, links and picked words keep the browser's menu.
//   Dragging: a photo from the Gallery, the Vault or My Computer (or a picture file from the computer itself) onto a chat
//   sends it, after a question; a file or folder from My Computer onto the Vault is copied into the folder it is dropped on.
//   Nothing is ever moved or removed by a drag.
let D; // what lair.js hands over
const T_PICS = 'application/x-lair-pics'; const T_PC = 'application/x-lair-pc';
const PICS_MAX = 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- the menu ----------------
let at = null; // where the right-click under way was; only for as long as it takes to open its menu
let box = null; let items = []; let marked = null; let back = null; let lastPointer = 'mouse';
const SEP = { sep: true };
function shut() {
  if (!box || box.hidden) return; const inside = box.contains(document.activeElement);
  box.hidden = true; items = []; marked?.classList.remove('ctx-on'); marked = null; if (inside) back?.focus?.({ preventScroll: true }); back = null;
}
function open(list, p) {
  if (!box) {
    box = document.createElement('div'); box.className = 'ctx app-only'; box.tabIndex = -1; box.setAttribute('role', 'menu'); box.hidden = true; document.body.append(box);
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b || b.disabled) return; const it = items[b.dataset.i]; shut(); it.run(); });
    box.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
  }
  shut(); back = document.activeElement;
  // a line before the first thing that removes something, as Windows sets Delete apart
  const bad = list.findIndex((x) => x.danger); if (bad > 0 && !list[bad - 1].sep) list = [...list.slice(0, bad), SEP, ...list.slice(bad)];
  items = list; const main = /^(Open|Play|Resume|Read|Carry on (reading|watching))$/.test(list[0]?.label || '');
  box.innerHTML = list.map((x, i) => (x.sep ? '<hr>' : `<button type="button" role="menuitem" tabindex="-1" data-i="${i}"${main && i === 0 ? ' class="main"' : ''}${x.off ? ' disabled' : ''}>${x.on ? D.icon('check') : ''}<span>${D.esc(x.label)}</span></button>`)).join('');
  box.hidden = false; box.scrollTop = 0;
  box.style.left = `${Math.max(4, Math.min(innerWidth - box.offsetWidth - 4, p.x))}px`; box.style.top = `${Math.max(4, Math.min(innerHeight - box.offsetHeight - 4, p.y))}px`;
  marked = p.el || null; marked?.classList.add('ctx-on');
  if (p.key) box.querySelector('button:not([disabled])')?.focus({ preventScroll: true }); else box.focus({ preventScroll: true });
}
// js/lair.js › actionSheet asks this first: true when the buttons were shown as a menu at the pointer
export function menu(actions) {
  if (!at || Date.now() - at.t > 500) return false;
  const p = at; at = null; open(actions, p); return true;
}
function keys(e) {
  if (!box || box.hidden) return;
  const list = [...box.querySelectorAll('button:not([disabled])')]; const i = list.indexOf(document.activeElement); const k = e.key;
  if (k === 'ArrowDown') list[(i + 1) % list.length]?.focus(); else if (k === 'ArrowUp') list[(i <= 0 ? list.length : i) - 1]?.focus();
  else if (k === 'Home') list[0]?.focus(); else if (k === 'End') list[list.length - 1]?.focus();
  else if (k === 'Escape' || k === 'Tab') shut(); else if (k !== 'Enter' && k !== ' ') { if (k.length === 1) list.find((b, n) => n > i && b.textContent.trim().toLowerCase().startsWith(k.toLowerCase()))?.focus(); else return; } else { e.stopImmediatePropagation(); return; } // Enter and Space press the button by themselves
  e.preventDefault(); e.stopImmediatePropagation(); // Esc closes the menu and nothing else
}
// the browser's own menu stays where it is the useful one
const theirs = (t) => t.closest('input, textarea, select, [contenteditable="true"], a[href], video, iframe, .leaflet-container, canvas') || (String(getSelection()) && getSelection().containsNode(t, true));
function onMenu(e) {
  if (e.defaultPrevented) return; // a tile with a menu of its own has answered
  answer(e); if (!e.defaultPrevented) at = null;
}
function answer(e) {
  const p = at; if (!p) return;
  const t = e.target; if (!t.closest || (theirs(t) && !t.closest('#photo-lightbox'))) return;
  const give = (el, list) => { e.preventDefault(); at = null; if (list?.length) open(list, { ...p, el }); };
  const press = (el, b) => { e.preventDefault(); p.el = el; b.click(); }; // its own button gives the menu, through menu
  if (t.closest('.lb-stage')) return t.closest('video') ? undefined : give(null, D.lightboxActs());
  if (D.topModal()) return;
  const ph = t.closest('#photos-grid .ph[data-path]'); if (ph?._it) return give(ph, D.photoActs(ph._it, ph));
  const site = t.closest('#site-grid .ph'); if (site) return press(site, site);
  const dir = t.closest('.pf[data-dir]'); if (dir) return give(dir, [{ label: 'Open', run: () => dir.click() }, ...(D.isPerson() ? [] : [{ label: 'Show in the Vault', run: () => D.openFolder(dir.dataset.dir) }])]);
  const row = t.closest('.item, .bk') || t.closest('div:has(> button[aria-label^="More for"])');
  if (row) {
    const more = row.querySelector('button.item-more, button[aria-label^="More for"]'); if (more) return press(row, more);
    const main = row.querySelector('.item-main'); if (main) return give(row, [{ label: 'Open', run: () => main.click() }]);
  }
  if (t.closest('.topbar, .tabbar, .player-bar, .lw-layer, .nw')) return; // the empty part of a page
  if (D.current() === 'vault') return give(null, D.vaultActs());
  if (D.current() === 'pc') return give(null, D.pcActs());
}
function wireMenu() {
  addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; if (box && !box.hidden && !box.contains(e.target)) shut(); }, true);
  addEventListener('contextmenu', (e) => {
    shut(); if (e.pointerType ? e.pointerType !== 'mouse' : e.pointerType === undefined && lastPointer !== 'mouse') return; // Safari does not say what pressed
    let { clientX: x, clientY: y } = e; const key = e.pointerType === '' || (!x && !y); // the Menu key has no pointer
    if (!x && !y) { const r = (e.target.getBoundingClientRect ? e.target : document.body).getBoundingClientRect(); x = r.left + Math.min(r.width / 2, 60); y = r.top + Math.min(r.height / 2, 40); }
    at = { x, y, t: Date.now(), el: e.target.closest?.('.vc, .item'), key };
  }, true);
  document.addEventListener('contextmenu', onMenu);
  addEventListener('keydown', keys, true);
  for (const ev of ['resize', 'blur']) addEventListener(ev, shut); addEventListener('scroll', (e) => { if (box && !box.contains(e.target)) shut(); }, true);
}

// ---------------- dragging ----------------
let tip = null; let lit = null; let chip = null;
const isPic = (it) => it && it.type !== 'folder' && it.kind === 'image' && it.preview;
function dragged(t) {
  const el = t.closest?.('#photos-grid .ph[data-path], #drive-list .item, #pc-list .item'); const it = el?._it; if (!it || D.topModal()) return null;
  if (el.classList.contains('ph')) { const many = (D.ticked(it.path) || [it]).filter(isPic); return { el, pics: many, n: many.length }; }
  if (el.closest('#pc-list')) return it.type === 'drive' || D.isPerson() ? null : { el, pc: it, pics: isPic(it) ? [it] : [], n: 1 };
  return { el, pics: isPic(it) ? [it] : [], n: 1 };
}
// what travels under the pointer: the picture or the icon, and the name or how many
function ghost(d) {
  chip = document.createElement('div'); chip.className = 'drag-chip';
  const th = d.el.querySelector('img'); const ic = d.el.querySelector('.thumb .ic');
  if (th?.complete && th.naturalWidth) chip.append(Object.assign(new Image(), { src: th.currentSrc || th.src })); else if (ic) chip.append(ic.cloneNode(true));
  chip.append(Object.assign(document.createElement('span'), { textContent: d.n > 1 ? `${d.n} photos` : d.pc?.name || d.pics[0]?.name || '' }));
  document.body.append(chip); return chip;
}
const has = (e, t) => [...(e.dataTransfer?.types || [])].includes(t);
// what a drag over this spot would do: { el, words, … } or null
function target(e) {
  const t = e.target; if (!t.closest || D.topModal()) return null;
  if (has(e, T_PC) && t.closest('#view-vault')) {
    if (D.isPerson()) return null;
    const row = t.closest('#drive-list .item'); const into = row?._it?.type === 'folder' ? row._it.path : D.drivePath();
    if (!into || /^(Backups|People)$/.test(into) || into.startsWith('Backups/')) return null;
    return { el: into === D.drivePath() ? D.$('view-vault') : row, words: `Copy to ${into.split('/').pop() === 'Movies' ? 'Videos' : into.split('/').pop()}`, into };
  }
  if ((has(e, T_PICS) || (has(e, 'Files') && !has(e, T_PC))) && t.closest('#view-comms')) { const c = D.comms()?.dropAt(t); return c && { ...c, words: `Send to ${c.name}` }; }
  return null;
}
function light(d) {
  if (lit !== (d?.el || null)) { lit?.classList.remove('drop-on'); lit = d?.el || null; lit?.classList.add('drop-on'); }
  if (!d) { if (tip) tip.hidden = true; return; }
  if (!tip) { tip = document.createElement('div'); tip.className = 'drop-tip'; tip.setAttribute('role', 'status'); document.body.append(tip); }
  if (tip.textContent !== d.words) tip.textContent = d.words; tip.hidden = false;
}
function wireDrag() {
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button) return; const d = dragged(e.target); if (d) d.el.draggable = !!(d.pc || d.pics.length); }, true);
  document.addEventListener('dragstart', (e) => {
    const d = dragged(e.target); if (!d) return;
    if (!d.pc && !d.pics.length) { e.preventDefault(); return; }
    const dt = e.dataTransfer; dt.clearData(); dt.effectAllowed = 'copy';
    if (d.pc) dt.setData(T_PC, JSON.stringify({ path: d.pc.path, name: d.pc.name }));
    if (d.pics.length) dt.setData(T_PICS, JSON.stringify(d.pics.slice(0, 100).map((p) => ({ u: p.preview, n: p.name }))));
    const c = ghost(d); dt.setDragImage(c, -12, -8); setTimeout(() => c.remove(), 0);
    if (d.pc) d.el.addEventListener('dragend', () => setTimeout(() => D.pcJobs(), 700), { once: true });
  });
  document.addEventListener('dragover', (e) => {
    const d = target(e); light(d);
    if (d) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; return; }
    // a file from the computer let go in the wrong place would open in the browser instead of The Lair
    if (!e.defaultPrevented && has(e, 'Files') && !e.target.closest?.('input[type="file"]')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; }
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) light(null); });
  document.addEventListener('dragend', () => light(null));
  document.addEventListener('drop', (e) => {
    const d = target(e); light(null); if (!d) return; e.preventDefault(); D.front();
    if (d.into) { let it; try { it = JSON.parse(e.dataTransfer.getData(T_PC)); } catch { return; } copyIn(String(it.path || ''), String(it.name || ''), d.into); return; }
    const own = has(e, T_PICS); let list = [];
    if (own) { try { list = JSON.parse(e.dataTransfer.getData(T_PICS)).filter((p) => typeof p.u === 'string' && p.u.startsWith('/api/')); } catch { return; } } // only pictures of the owner's own PC
    else list = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    toChat(list, own, d);
  });
}
async function toChat(list, own, d) {
  if (!list.length) return D.showToast('Only pictures can be sent in Chat.', 'error');
  if (list.length > PICS_MAX) return D.showToast(`That is ${list.length} pictures. Chat takes up to ${PICS_MAX} at a time.`, 'error');
  const what = list.length === 1 ? 'this picture' : `these ${list.length} pictures`;
  if (!(await D.showConfirm(`Send to ${d.name}?`, d.room === 'all' ? `Everyone in Communication will see ${what}.` : `${d.name} will see ${what}.`, 'Send'))) return;
  const got = []; let lost = 0;
  for (const p of list) {
    if (!own) { got.push(p); continue; }
    try { const r = await fetch(D.PC + p.u, { cache: 'no-store' }); if (!r.ok) throw 0; got.push(await r.blob()); } catch { lost++; }
  }
  if (lost) D.showToast(got.length ? `${lost} of ${list.length} could not be read from your PC.` : 'The pictures could not be read. Your PC may be asleep.', 'error');
  if (got.length) await D.comms().sendPictures(got, d.room);
}
async function copyIn(path, name, into) {
  let job;
  try { job = (await D.postJSON('/api/pc/copy', { path, to: into })).job; } catch (e) { return D.showToast(e.message, 'error'); }
  const words = (p) => p.split('/').map((x, i) => (i === 0 && x === 'Movies' ? 'Videos' : x)).join(' › ');
  const to = job?.to || 'Files/From PC'; D.showToast(`Copying ${name} to Vault › ${words(to)}`, 'success');
  if (!job?.id) return;
  for (let wait = 1200, miss = 0; ; wait = Math.min(5000, wait * 1.3)) {
    await sleep(wait); if (document.hidden) continue;
    let j; try { j = ((await D.api('/api/pc/copies')).items || []).find((x) => x.id === job.id); miss = 0; } catch { if (++miss > 4) return; continue; }
    if (!j) return;
    if (j.state === 'failed') return D.showToast(`${name}: ${j.error || 'the copy stopped.'}`, 'error');
    if (j.state === 'done') { D.showToast(`${name} is in Vault › ${words(to)}${j.skipped ? ` (${j.skipped === 1 ? 'one file in use was' : `${j.skipped} files in use were`} left out)` : ''}`, 'success'); if (D.drivePath() === to) D.loadDrive(); return; }
  }
}
export function init(deps) { if (D) return; D = deps; wireMenu(); wireDrag(); }
