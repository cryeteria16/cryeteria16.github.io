// Mail (owner only, 27 Dec 2026): the owner's own post at ibadhasan.com, read and answered here.
// The helper receives it and keeps the words, so it opens with the PC off. The files in an e-mail go into the Vault
// (Files/Mail) once the PC has collected them; until then they are read out of the e-mail itself, here on the page.
//
// What strangers send is never trusted: an e-mail with its own design is shown in a sealed frame in which no script runs,
// nothing is fetched from the internet until "Show pictures" is pressed (a picture tells the sender the e-mail was opened),
// and only ordinary web and e-mail addresses can be followed.
// Any name before the @ arrives; one that was given to a single shop or site can be switched off again (Addresses).
// Loaded by lair.js the first time the page is opened.

let D; let wired = false;
const LIST = 'lair.mail'; const DRAFT = 'lair.mail.draft'; const PICS = 'lair.mail.pics'; // kept on the device; Lock forgets all three
let box = 'inbox'; let query = ''; let only = '';   // which e-mails are listed: a box, words, one address
let items = []; let more = false; let set = { main: 'me', domain: 'ibadhasan.com', canSend: false, block: [] }; let unread = 0;
let open = null;                                    // the conversation that is open: { id, thread, list }
let pane = '';                                      // what the right side holds: '' (nothing), 'read', 'write', 'addrs', 'set'
let asked = 0; let seq = 0; let pollT = 0; let lastSeen = 0; let failed = null; let loading = false;
let draft = null; let files = []; let sending = false; let draftT = 0;
let addrs = null; const raws = new Map(); let urls = [];

const $ = (id) => document.getElementById(id);
const BOXES = { inbox: 'Inbox', star: 'Starred', sent: 'Sent', kept: 'Archive', junk: 'Junk', bin: 'Bin' };
const EMPTY = { inbox: 'No e-mails here yet.', star: 'Star an e-mail to find it here.', sent: 'Nothing sent yet.', kept: 'Nothing archived yet.', junk: 'No junk.', bin: 'The bin is empty.' };
const NAME = /^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/;
const MAIL = /^[^\s@<>"(),:;\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const MAX_FILES = 10_000_000;
const e = (s) => D.esc(String(s ?? ''));
const full = (a) => (a.includes('@') ? a : `${a}@${set.domain}`);
const mine = (a) => String(a || '').toLowerCase().endsWith(`@${set.domain}`);
const nameOf = (p) => p?.name || p?.address || 'Unknown sender';
const wide = () => matchMedia('(min-width: 1000px)').matches;
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1000 ? `${Math.round(n / 1000)} KB` : n ? `${n} B` : '');
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const time = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
function shortWhen(ms) {
  const t = dayOf(Date.now()); const d = dayOf(ms);
  if (d === t) return time(ms);
  if (d === dayOf(Date.now() - 86400e3)) return 'Yesterday';
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.slice(0, 4) === t.slice(0, 4) ? {} : { year: 'numeric' }), timeZone: 'Asia/Dubai' });
}
const longWhen = (ms) => `${new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' })}, ${time(ms)}`;
const say = (er) => D.showToast(er?.message || 'That did not work. Try again.', 'error');

// What was read from the helper stays for this visit (2 Jan 2027): a box opens as it was last, and an e-mail that was opened
// or read ahead is there at once. The newest four of the Inbox are read ahead; reading ahead marks nothing as read.
const boxes = new Map(); const kept = new Map(); // box -> { items, more }   conversation -> { at, list, ask }
function thread(t, id) {
  const k = kept.get(t); if (k?.ask) return k.ask; if (k?.list && Date.now() - k.at < 60_000) return Promise.resolve(k.list);
  const n = { ...(k || {}) }; n.ask = D.edge(`/mail/thread/${encodeURIComponent(id)}`).then(({ items: list }) => { n.list = list; n.at = Date.now(); return list; }).finally(() => { n.ask = null; if (!n.list && kept.get(t) === n) kept.delete(t); });
  kept.delete(t); kept.set(t, n); if (kept.size > 16) kept.delete(kept.keys().next().value); return n.ask;
}
async function ahead() {
  if (navigator.connection?.saveData) return;
  for (const t of threads().slice(0, 4)) { if (D.current() !== 'mail' || document.hidden || box !== 'inbox' || query) return; if (!kept.has(t.m.thread)) try { await thread(t.m.thread, t.m.id); } catch { return; } }
}
export function init(deps) { D = deps; }
export function show(id) {
  if (!document.querySelector('link[data-mail]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/mail.css?v=3'; l.dataset.mail = '1'; document.head.append(l); }
  if (!wired) wire();
  if (!items.length && box === 'inbox' && !query && !only) { const k = D.store.get(LIST); if (k?.items) { items = k.items; set = { ...set, ...k.set }; unread = k.unread || 0; } }
  draft ||= D.store.get(DRAFT);
  paintBar(); paintList(); paintPane();
  if (id) { box = 'inbox'; query = ''; only = ''; $('ml-q').value = ''; paintBar(); openMail(id); }
  else if (pane === 'read' && open?.failed) openMail(open.id); // "Try again" after an e-mail that did not open
  if (id || failed || Date.now() - asked > 20_000) load(); else poll();
}
export function leave() { clearTimeout(pollT); keepDraft(true); dropUrls(); if (pane === 'read') { frames.clear(); } }

// ================= the list =================
async function load(older = false) {
  const n = ++seq; if (!older) asked = Date.now(); loading = true;
  const p = new URLSearchParams(); if (query) p.set('q', query); else p.set('box', box); if (only) p.set('addr', only);
  if (older && items.length) p.set('before', String(items.at(-1).at));
  try {
    const r = await D.edge(`/mail?${p}`); if (n !== seq) return; if (!Array.isArray(r?.items)) throw new Error('Your e-mails could not be read. Try again.');
    items = older ? [...items, ...r.items.filter((x) => !items.some((y) => y.id === x.id))] : r.items; more = r.more; set = r.set; failed = null; setUnread(r.unread); if (pane === 'set' && !setDirty()) paintSet();
    if (!older) lastSeen = Math.max(0, ...r.items.map((x) => x.at));
    if (!query && !only) boxes.set(box, { items, more });
    if (box === 'inbox' && !query && !only && !older) D.store.set(LIST, { items: items.slice(0, 60), set, unread }); // shown at once next time
  } catch (er) { if (n !== seq) return; failed = er; if (items.length) say(er); }
  loading = false; paintList(); poll(); if (box === 'inbox' && !query && !only && !older && !failed) ahead();
}
function setUnread(n) { unread = n; D.onUnread(n); paintBar(); }
// While the page is open and on screen, one small question a minute: is there anything new?
function poll() {
  clearTimeout(pollT); if (D.current() !== 'mail') return;
  pollT = setTimeout(async () => {
    if (D.current() !== 'mail') return; if (document.hidden) return poll();
    try { const r = await D.edge('/mail/unread'); if (r.last > lastSeen) { lastSeen = r.last; if (box === 'inbox' && !query) return load(); } if (r.n !== unread) setUnread(r.n); } catch { /* next time */ }
    poll();
  }, 60_000);
}
// One line a conversation: its newest e-mail, with how many of it are in this list
function threads() {
  const by = new Map(); for (const m of items) { const t = by.get(m.thread); if (t) { t.n++; t.ids.push(m.id); t.fresh ||= !m.seen; t.star ||= m.star; t.files += m.files.length; } else by.set(m.thread, { m, n: 1, ids: [m.id], fresh: !m.seen, star: m.star, files: m.files.length }); }
  return [...by.values()];
}
function paintBar() {
  const v = $('view-mail'); if (!v) return;
  v.querySelectorAll('.seg[data-box]').forEach((b) => { const on = !query && !only && b.dataset.box === box; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  const c = $('ml-n'); c.textContent = unread ? ` ${unread > 99 ? '99+' : unread}` : '';
  const o = $('ml-only'); o.hidden = !only; if (only) o.innerHTML = `<span>To <b>${e(full(only))}</b></span><button class="pill-btn" data-a="only-off">Show all</button>`;
}
function paintList() {
  const el = $('ml-list'); if (!el) return; const list = threads();
  if (!list.length) {
    el.innerHTML = failed ? D.failHtml(failed) : loading || !asked ? D.shape('rows') : query ? `<p class="empty">Nothing found for “${e(query)}”.</p>`
      : `<div class="empty ml-none"><p>${EMPTY[box]}</p>${box === 'inbox' && !only ? `<p class="soft">${D.person ? 'The main address' : 'Yours'} is <b>${e(full(set.main))}</b>. Any other name before the @ arrives here too.</p>` : ''}</div>`;
    return;
  }
  const people = (m) => (box === 'sent' || (m.box === 'sent' && query) ? `To ${m.to.map(nameOf).join(', ')}` : m.box === 'sent' ? 'You' : nameOf(m.from));
  el.innerHTML = `${(box === 'bin' || box === 'junk') && !query && !only ? `<div class="ml-tip"><span>${box === 'bin' ? 'Emptied by itself after 30 days.' : 'Deleted by itself after 30 days.'}</span><button class="pill-btn" data-a="empty">Empty now</button></div>` : ''}
    <div class="drive list ml-rows">${list.map(({ m, n, fresh, star, files: f }) => `<div class="item ml-row${fresh ? ' fresh' : ''}${open?.thread === m.thread && pane === 'read' ? ' on' : ''}" data-id="${e(m.id)}">
      <button class="ml-open" data-a="open"><span class="ml-l1"><b class="ml-who">${e(people(m))}</b>${n > 1 ? `<span class="ml-c">${n}</span>` : ''}<span class="ml-t">${shortWhen(m.at)}</span></span>
        <span class="ml-l2">${e(m.subject || 'No subject')}</span><span class="ml-l3">${m.addr !== set.main && m.box !== 'sent' ? `<span class="ml-to">${e(m.addr)}@</span>` : ''}${e(m.snippet)}</span>${f ? `<span class="ml-f">${f === 1 ? '1 file' : `${f} files`}</span>` : ''}</button>
      <button class="ml-star${star ? ' on' : ''}" data-a="star" aria-label="${star ? 'Take the star off' : 'Star'}" aria-pressed="${star}">${D.icon('star')}</button></div>`).join('')}</div>
    ${more ? '<button class="btn btn-block" data-a="older">Older e-mails</button>' : ''}`;
  D.arriveIn(el, `mail|${box}|${query}|${only}`, '.ml-row');
}
const idsOf = (id) => threads().find((t) => t.ids.includes(id))?.ids || [id];
async function markAll(ids, what, words) {
  if (!('seen' in what) || 'box' in what) kept.clear(); // starred or moved: read again when opened
  try { const r = await D.edgeJSON('POST', '/mail/mark', { ids, ...what }); setUnread(r.unread); if (words) D.showToast(words, 'success'); return true; } catch (er) { say(er); return false; }
}
// Move a conversation, with a way back in the message itself
async function move(ids, to) {
  const was = items; const from = new Map(items.filter((m) => ids.includes(m.id)).map((m) => [m.id, m.box]));
  if (!query && !(box === 'star' && to === 'kept')) items = items.filter((m) => !ids.includes(m.id));
  const closing = pane === 'read' && open?.list?.some((m) => ids.includes(m.id)); if (closing) closePane(); paintList();
  if (!(await markAll(ids, { box: to }))) { items = was; paintList(); return; }
  D.haptic('tap');
  const [word] = { bin: ['Moved to the Bin.'], kept: ['Archived.'], junk: ['Moved to Junk.'], back: ['Put back.'], inbox: ['Moved to the Inbox.'] }[to];
  if (to === 'back') return void (D.showToast(word, 'success'), load());
  undoBar(word, async () => { const by = {}; for (const id of ids) (by[from.get(id) === 'inbox' || from.get(id) === 'sent' || !from.get(id) ? 'back' : from.get(id)] ||= []).push(id); for (const [b, l] of Object.entries(by)) await markAll(l, { box: b }); load(); });
}
let undoT = 0;
function undoBar(words, run) {
  const u = $('ml-undo'); clearTimeout(undoT); u.innerHTML = `<span>${e(words)}</span><button class="pill-btn">Undo</button>`; u.hidden = false;
  u.querySelector('button').onclick = () => { u.hidden = true; run(); }; undoT = setTimeout(() => { u.hidden = true; }, 7000);
}

// ================= the right side =================
function setPane(p) {
  if (pane === 'write' && p !== 'write') { if (draft?.touched === false && !sending) { draft = null; files = []; } keepDraft(true); } // an answer only looked at is not a message waiting
  pane = p; paintPane(); if (!wide() && D.current() === 'mail') scrollTo(0, 0);
}
function closePane() { dropUrls(); frames.clear(); open = null; setPane(''); }
function paintPane() {
  const v = $('view-mail'); v.dataset.pane = pane; const el = $('ml-pane');
  if (pane === 'read') paintRead(); else if (pane === 'write') paintWrite(); else if (pane === 'addrs') paintAddrs(); else if (pane === 'set') paintSet();
  else el.innerHTML = `<div class="ml-blank">${D.icon('mail')}<p>${draft ? 'A message is waiting to be finished.' : 'Pick an e-mail to read it.'}</p>${draft ? '<button class="pill-btn" data-a="draft">Carry on writing</button>' : ''}</div>`;
  $('ml-draft').hidden = !draft || pane === 'write' || wide();
  v.querySelectorAll('.ml-row').forEach((r) => r.classList.toggle('on', pane === 'read' && items.find((m) => m.id === r.dataset.id)?.thread === open?.thread));
}
const paneHead = (title, acts = '') => `<div class="ml-phead"><button class="round ml-x" data-a="close" aria-label="Back">${D.icon('back')}</button><h2>${title}</h2><div class="ml-pacts">${acts}</div></div>`;

// ================= reading =================
const frames = new Map(); // e-mail id -> { html, pics } what its sealed frame shows
async function openMail(id) {
  const m = items.find((x) => x.id === id); dropUrls(); frames.clear();
  open = { id, thread: m?.thread || id, list: null, unfold: new Set([id]) }; setPane('read');
  const put = (list) => {
    const fresh = list.filter((x) => !x.seen).map((x) => x.id); open.thread = list[0].thread; open.list = list; for (const x of fresh) open.unfold.add(x); open.unfold.add(list.at(-1).id); paintRead();
    if (fresh.length) { for (const x of [...items, ...list]) if (fresh.includes(x.id)) x.seen = true; markAll(fresh, { seen: true }); paintList(); }
  };
  const sig = (l) => JSON.stringify(l.map((x) => ({ ...x, seen: 0 }))); const t = m?.thread || id; const k = kept.get(t); const now = k?.list && threads().find((x) => x.ids.includes(id))?.ids.every((i) => k.list.some((y) => y.id === i)) ? k.list : null;
  if (now) put(now);
  else if (k?.list) k.at = 0; // an answer came in since: read again
  try {
    const list = await thread(t, id); if (open?.id !== id || pane !== 'read') return; // something else is there by now
    if (!now || (list !== now && sig(list) !== sig(now))) put(list);
  } catch (er) { if (now) return; if (open?.id !== id || pane !== 'read') return; open.failed = er; paintRead(); }
}
const roundBtn = (a, ic, label, on = false) => `<button class="round${on ? ' on' : ''}" data-a="${a}" aria-label="${label}" title="${label}">${D.icon(ic)}</button>`;
function paintRead() {
  const el = $('ml-pane'); const l = open?.list;
  if (!l) { el.innerHTML = paneHead(e(items.find((x) => x.id === open?.id)?.subject || '')) + (open?.failed ? D.failHtml(open.failed) : '<p class="empty">Opening…</p>'); return; }
  const last = l.at(-1); const inn = l.filter((x) => x.box !== 'sent'); const where = (inn.at(-1) || last).box; const to = [...new Set(inn.map((x) => x.addr))].filter((a) => a !== set.main);
  el.innerHTML = paneHead(e(l[0].subject || 'No subject'), `${where === 'bin' || where === 'junk' ? roundBtn('t-back', 'undo', 'Put back') : where === 'kept' ? roundBtn('t-back', 'undo', 'Back to the Inbox') : where === 'inbox' ? roundBtn('t-keep', 'check', 'Archive') : ''}${where === 'bin' ? '' : roundBtn('t-bin', 'bin', 'Delete')}${roundBtn('t-more', 'more', 'More')}`)
    + (to.length ? `<p class="ml-via">Came to ${to.map((a) => `<b>${e(full(a))}</b>`).join(', ')}. <button class="ml-link" data-a="off" data-addr="${e(to[0])}">Switch ${to.length > 1 ? e(full(to[0])) : 'it'} off</button></p>` : '')
    + l.map((m) => mailHtml(m)).join('')
    + `<div class="ml-answer"><button class="btn btn-primary" data-a="reply">Reply</button>${others(last).length > 1 ? '<button class="btn" data-a="reply-all">Reply to all</button>' : ''}<button class="btn" data-a="forward">Forward</button></div>`;
  for (const m of l) if (open.unfold.has(m.id)) fillBody(m);
}
function mailHtml(m) {
  const on = open.unfold.has(m.id); const sent = m.box === 'sent';
  return `<article class="ml-mail card${on ? ' on' : ''}" data-id="${e(m.id)}"><button class="ml-mhead" data-a="fold" aria-expanded="${on}"><span class="ml-face" aria-hidden="true" style="--h:${hue(m.from.address)}">${e((sent ? 'Y' : nameOf(m.from)).replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 1).toUpperCase() || '?')}</span>
    <span class="ml-mwho"><b>${sent ? 'You' : e(nameOf(m.from))}</b><small>${on ? `${sent ? `from ${e(m.from.address)} ` : m.from.name ? `${e(m.from.address)} ` : ''}to ${e(m.to.map((p) => (mine(p.address) || !p.name ? p.address : p.name)).join(', ') || full(m.addr))}${m.cc.length ? `, copy to ${e(m.cc.map(nameOf).join(', '))}` : ''}` : e(m.snippet)}</small></span><span class="ml-t">${on ? longWhen(m.at) : shortWhen(m.at)}</span></button>
    ${on ? `${m.doubt ? '<p class="ml-warn">This may not be from who it says. The address it uses does not vouch for it. Do not follow links or open files in it unless you expected it.</p>' : ''}<div class="ml-body"></div>${filesHtml(m)}` : ''}</article>`;
}
const hue = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const filesHtml = (m) => (m.files.length ? `<div class="ml-files">${m.files.map((f, i) => `<button class="ml-file" data-a="file" data-i="${i}">${D.icon(/^image\//.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'film' : /^audio\//.test(f.type) ? 'music' : 'doc')}<span><b>${e(f.name)}</b><small>${[size(f.size), f.path ? 'in the Vault' : ''].filter(Boolean).join(' · ')}</small></span></button>`).join('')}</div>` : '');
// The words somebody quoted from before are folded away
function splitQuote(t) {
  const lines = t.split('\n'); let i = lines.length; while (i > 0 && (/^\s*>/.test(lines[i - 1]) || !lines[i - 1].trim())) i--;
  if (i === lines.length || !lines.slice(i).some((x) => /^\s*>/.test(x))) return [t, ''];
  if (i > 0 && /(wrote|schrieb|écrit)\s*:\s*$|:\s*$/i.test(lines[i - 1])) { i--; if (i > 0 && lines[i - 1].trim() && /^On\b/i.test(lines[i - 1])) i--; }
  const head = lines.slice(0, i).join('\n').trimEnd(); return head ? [head, lines.slice(i).join('\n').trim()] : [t, ''];
}
const linked = (t) => t.split(/(\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g).map((p, i) => (i % 2 ? `<a href="${e(p)}" target="_blank" rel="noopener noreferrer nofollow">${e(p)}</a>` : e(p))).join('');
function fillBody(m) {
  const el = $('ml-pane').querySelector(`.ml-mail[data-id="${CSS.escape(m.id)}"] .ml-body`); if (!el) return;
  if (!m.html) { const [a, b] = splitQuote(m.text || ''); el.innerHTML = `<div class="ml-text" dir="auto">${linked(a.trim()) || '<i>There are no words in this e-mail.</i>'}</div>${b ? `<details class="ml-quote"><summary>Earlier words</summary><div class="ml-text" dir="auto">${linked(b)}</div></details>` : ''}`; return; }
  sealed(m, el, picsOk(m));
}
const picsOk = (m) => m.box !== 'junk' && !m.doubt && (D.store.get(PICS) || []).includes(m.from.address.toLowerCase());
const HTTP = /^https?:\/\//i;
// An e-mail with its own design, in a frame of its own: cleaned first, then shown where no script can run and nothing loads
function clean(html, pics, cids) {
  const doc = new DOMParser().parseFromString(html, 'text/html'); let blocked = 0; let inside = false;
  doc.querySelectorAll('script, iframe, frame, frameset, object, embed, applet, base, link, meta, noscript, template, portal, svg, math, dialog, audio, video, source, track').forEach((x) => x.remove());
  doc.querySelectorAll('form').forEach((f) => f.replaceWith(...f.childNodes)); doc.querySelectorAll('input, button, select, textarea').forEach((x) => x.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith('on') || ['srcdoc', 'srcset', 'ping', 'action', 'formaction', 'autofocus', 'popover', 'popovertarget', 'contenteditable', 'xlink:href'].includes(n) || (n === 'target')) el.removeAttribute(a.name);
      else if (n === 'background' && !pics) { if (HTTP.test(a.value)) blocked++; el.removeAttribute(a.name); }
    }
    if (el.localName === 'a' || el.localName === 'area') {
      const h = (el.getAttribute('href') || '').trim();
      if (HTTP.test(h) || /^mailto:/i.test(h)) { el.target = '_blank'; el.rel = 'noopener noreferrer nofollow'; el.title = h.slice(0, 300); } else el.removeAttribute('href');
    }
    if (el.localName === 'img') {
      const s = (el.getAttribute('src') || '').trim(); const cid = /^cid:(.+)$/i.exec(s);
      if (cid) { inside = true; const u = cids?.get(decodeURIComponent(cid[1]).toLowerCase()); if (u) el.src = u; else el.removeAttribute('src'); }
      else if (HTTP.test(s)) { if (!pics) { const tiny = Number(el.getAttribute('width')) === 1 || Number(el.getAttribute('height')) === 1; if (!tiny) blocked++; el.removeAttribute('src'); el.classList.add('no-pic'); } }
      else if (!/^data:image\/(png|jpe?g|gif|webp);/i.test(s)) el.removeAttribute('src');
      el.removeAttribute('loading');
    }
  }
  const css = [...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n') + doc.documentElement.outerHTML; if (!pics && /url\(\s*['"]?https?:/i.test(css)) blocked++;
  doc.querySelectorAll('.gmail_quote, blockquote[type=cite], #appendonsend ~ *').forEach((q) => { if (q.closest('details') || !q.previousSibling && !q.parentElement?.previousElementSibling) return; const d = doc.createElement('details'); d.innerHTML = '<summary>Earlier words</summary>'; q.replaceWith(d); d.append(q); });
  const plain = !/\bbgcolor\b|background(?:-color|-image)?\s*:|[^-]\bcolor\s*[:=]/i.test(html.replace(/<!--[\s\S]*?-->/g, '')); // no colours of its own: it can be shown in the page's
  return { styles: [...doc.querySelectorAll('style')].map((s) => { const t = s.textContent; s.remove(); return t.replace(/<\//g, '<\\/'); }).join('\n'), body: doc.body?.innerHTML || '', bodyStyle: doc.body?.getAttribute('style') || '', bg: doc.body?.getAttribute('bgcolor') || '', blocked, inside, plain };
}
async function sealed(m, el, pics) {
  const cids = frames.get(m.id)?.cids; const c = clean(m.html, pics, cids); const night = c.plain && document.documentElement.dataset.light === 'night'; const ink = getComputedStyle(document.body).color;
  frames.set(m.id, { cids, pics });
  el.innerHTML = `${c.blocked ? `<div class="ml-pics"><span>Pictures are left out, so the sender cannot tell that you opened this.</span><button class="ml-link" data-a="pics">Show pictures</button>${m.doubt || m.box === 'junk' ? '' : '<button class="ml-link" data-a="pics-always">Always from them</button>'}</div>` : ''}`;
  const f = document.createElement('iframe'); f.className = `ml-frame${c.plain ? ' plain' : ''}`; f.title = 'The e-mail'; f.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'); f.referrerPolicy = 'no-referrer';
  f.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:${pics ? ' https: http:' : ''}; form-action 'none'; base-uri 'none'"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="${night ? 'dark' : 'light'}">
<style>html{overflow:hidden}body{margin:0;padding:${c.plain ? '0' : '14px'};font:15px/1.5 -apple-system,"Segoe UI",Arial,sans-serif;overflow-wrap:anywhere;color:${c.plain ? ink : '#1b1b1b'};background:${c.plain ? 'transparent' : '#fff'}}img{max-width:100%;height:auto}img.no-pic{visibility:hidden}pre{white-space:pre-wrap}summary{cursor:pointer;opacity:.65;font-size:13px;padding:6px 0}${c.plain && night ? 'a{color:#b9a4ff}' : ''}</style><style>${c.styles}</style></head><body dir="auto" style="${e(c.bodyStyle)}"${c.bg ? ` bgcolor="${e(c.bg)}"` : ''}>${c.body}</body></html>`;
  f.addEventListener('load', () => {
    const doc = f.contentDocument; if (!doc?.body) return; let was = 0; let ro = null;
    const fit = () => { const b = doc.body; b.style.zoom = ''; const w = f.clientWidth; if (!w) return; const need = Math.max(b.scrollWidth, doc.documentElement.scrollWidth); if (need > w + 2) b.style.zoom = String(Math.max(0.35, w / need)); const h = Math.ceil(Math.max(b.getBoundingClientRect().height, b.offsetHeight * (Number(b.style.zoom) || 1))) + 2; if (Math.abs(h - was) > 1) { was = h; f.style.height = `${Math.min(h, 30_000)}px`; if (ro && Math.abs(b.getBoundingClientRect().height + 2 - h) > 2) { ro.disconnect(); ro = null; } } }; // one that is as tall as its frame would grow for ever
    fit(); doc.querySelectorAll('img').forEach((i) => { i.addEventListener('load', fit); i.addEventListener('error', fit); }); doc.addEventListener('toggle', fit, true); ro = new ResizeObserver(() => fit()); ro.observe(doc.body); let lastW = f.clientWidth; new ResizeObserver(() => { if (f.clientWidth !== lastW) { lastW = f.clientWidth; fit(); } }).observe(f);
    doc.addEventListener('click', (ev) => { const a = ev.target.closest?.('a[href]'); if (a && /^mailto:/i.test(a.getAttribute('href'))) { ev.preventDefault(); let to = ''; try { to = decodeURIComponent(a.getAttribute('href').slice(7).split('?')[0]); } catch { /* a broken address */ } write({ to }); } });
    // the keys that belong to the page still work after a click into the e-mail
    doc.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); closePane(); } });
  });
  el.append(f);
  if (c.inside && !cids && m.raw) { // pictures that came inside the e-mail
    try { const p = await parsed(m); const map = new Map(); for (const a of p.attachments) if (a.contentId && /^image\/(png|jpe?g|gif|webp)$/i.test(a.mimeType)) map.set(a.contentId.replace(/^<|>$/g, '').toLowerCase(), keepUrl(new Blob([a.content], { type: a.mimeType }))); if (!open?.list?.includes(m) || !el.isConnected) return; frames.set(m.id, { cids: map, pics }); if (map.size) sealed(m, el, frames.get(m.id).pics); } catch { /* the PC is asleep: the words are there */ }
  }
}
const keepUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
function dropUrls() { for (const u of urls) URL.revokeObjectURL(u); urls = []; raws.clear(); }
// The whole e-mail, from the helper while it is still there, else from the PC
function parsed(m) {
  if (!raws.has(m.id)) {
    const p = (async () => {
      const get = async (u, words) => { let r; try { r = await D.fetchWithAuth(u); } catch { throw new Error(words); } if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || words), { status: r.status }); return r.arrayBuffer(); };
      const pc = () => get(`${D.PC}/api/mail/raw?id=${encodeURIComponent(m.id)}`, 'Your PC is asleep right now. The file is on it.');
      const bytes = m.raw === 1 ? await get(`${D.EDGE}/mail/${encodeURIComponent(m.id)}/raw`, 'No internet connection.').catch((er) => { if (er.status === 409) return pc(); throw er; }) : await pc();
      const { default: PostalMime } = await import('./vendor/postal-mime/postal-mime.js?v=1'); return PostalMime.parse(bytes);
    })(); raws.set(m.id, p); p.catch(() => raws.delete(m.id));
  }
  return raws.get(m.id);
}
const VIEW = /^image\/(png|jpe?g|gif|webp)$/i;
async function fileOf(m, i) {
  const p = await parsed(m); const list = p.attachments.filter((a) => !(a.related && a.disposition !== 'attachment') && a.filename !== 'smime.p7s'); const f = m.files[i];
  const a = list[i] && (list[i].filename || 'File').slice(0, 160).trim() === f.name ? list[i] : list.find((x) => (x.filename || 'File').slice(0, 160) === f.name) || list[i]; if (!a) throw new Error('That file is not in the e-mail any more.');
  return new Blob([a.content], { type: VIEW.test(a.mimeType) || a.mimeType === 'application/pdf' ? a.mimeType : 'application/octet-stream' });
}
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); }
function fileMenu(m, i, at) {
  const f = m.files[i]; if (!m.raw && !f.path) return D.showToast(m.box === 'sent' ? 'This went out with your e-mail. It is not kept here.' : 'This file was not kept.');
  const save = async () => { D.showToast('Getting the file…'); try { saveBlob(await fileOf(m, i), f.name); } catch (er) { say(er); } };
  const look = async () => { try { const b = await fileOf(m, i); const body = D.openSheet(f.name, `<img class="ml-look" alt="${e(f.name)}">`); const u = URL.createObjectURL(b); body.querySelector('img').src = u; D.onSheetClose(() => setTimeout(() => URL.revokeObjectURL(u), 400)); } catch (er) { say(er); } };
  const acts = [...(VIEW.test(f.type) ? [{ label: 'Look at it', icon: 'eye', run: look }] : []), { label: 'Save on this device', icon: 'save', run: save }, ...(f.path ? [{ label: 'Show in the Vault', icon: 'folder', run: () => D.openFolder(f.path.split('/').slice(0, -1).join('/')) }] : [])];
  if (acts.length === 1) return save(); D.actionSheet(f.name, acts, at);
}
function threadMenu(at) {
  const l = open.list; const ids = l.map((x) => x.id); const from = l.filter((x) => x.box !== 'sent').at(-1); const star = l.some((x) => x.star); const junk = from?.box === 'junk'; const who = from?.from.address.toLowerCase(); const blocked = who && set.block.includes(who);
  D.actionSheet('This conversation', [
    { label: star ? 'Take the star off' : 'Star', icon: 'star', run: () => starIt(ids, !star) },
    ...(from ? [{ label: 'Mark as not read', icon: 'eye', run: async () => { const x = items.find((y) => y.id === from.id); if (x) x.seen = false; closePane(); paintList(); await markAll([from.id], { seen: false }); } }] : []),
    ...(from && !junk ? [{ label: 'This is junk', icon: 'x', run: () => move(from ? l.filter((x) => x.box !== 'sent').map((x) => x.id) : ids, 'junk') }] : []),
    ...(who ? [{ label: blocked ? `Unblock ${who}` : `Block ${who}`, icon: 'lock', danger: !blocked, run: () => block(who, !blocked) }] : []),
    ...(from && from.addr !== set.main ? [{ label: `Switch ${full(from.addr)} off`, icon: 'lock', danger: true, run: () => offAsk(from.addr) }, { label: `Everything sent to ${from.addr}@`, icon: 'search', run: () => showOnly(from.addr) }] : []),
    ...(from?.box === 'bin' || junk ? [{ label: 'Delete for good', icon: 'bin', danger: true, run: () => erase(l.filter((x) => x.box === 'bin' || x.box === 'junk').map((x) => x.id)) }] : []),
  ], at);
}
async function starIt(ids, on) { for (const m of items) if (ids.includes(m.id)) m.star = on; if (open?.list) for (const m of open.list) if (ids.includes(m.id)) m.star = on; paintList(); D.haptic('pick'); await markAll(ids, { star: on }); }
async function block(who, on) {
  if (on && !(await D.showConfirm('Block this sender?', `Whatever ${who} sends from now on goes to Junk.`, 'Block'))) return;
  try { set = await D.edgeJSON('PUT', '/mail/set', { block: on ? [...set.block, who] : set.block.filter((x) => x !== who) }); D.showToast(on ? 'Blocked.' : 'Unblocked.', 'success'); if (pane === 'set') { if (setChanged().length) $('ml-set').querySelector(`[data-a="unblock"][data-who="${CSS.escape(who)}"]`)?.remove(); else paintSet(); } if (on && open?.list) move(open.list.filter((x) => x.box === 'inbox' && x.from.address.toLowerCase() === who).map((x) => x.id), 'junk'); } catch (er) { say(er); }
}
async function erase(ids, all = '') {
  if (!(await D.showConfirm('Delete for good?', `${all ? `Everything in ${BOXES[all]}` : ids.length === 1 ? 'This e-mail' : `These ${ids.length} e-mails`} will be gone. This cannot be undone. Files already in the Vault stay there.`, 'Delete'))) return;
  kept.clear(); boxes.clear(); try { await D.edgeJSON('POST', '/mail/erase', all ? { all } : { ids }); if (pane === 'read') closePane(); D.showToast('Deleted.', 'success'); load(); } catch (er) { say(er); }
}
function showOnly(a) { only = a; query = ''; $('ml-q').value = ''; items = []; box = 'inbox'; if (!wide() || pane !== 'addrs') setPane(''); paintBar(); paintList(); load(); }

// ================= writing =================
const others = (m) => { if (m.box === 'sent') return m.to.map((p) => p.address).concat(m.cc.map((p) => p.address)); const seen = new Set(); return [m.reply ? { address: m.reply } : m.from, ...m.to, ...m.cc].map((p) => p.address).filter((a) => a && !mine(a) && !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase())); };
const quote = (m) => `\n\nOn ${longWhen(m.at)}, ${nameOf(m.from)} wrote:\n${(m.text || plainOf(m.html)).trim().split('\n').slice(0, 400).map((l) => `> ${l}`).join('\n')}`;
function plainOf(html) { const d = new DOMParser().parseFromString(html || '', 'text/html'); d.querySelectorAll('style, script, title').forEach((x) => x.remove()); d.querySelectorAll('br').forEach((x) => x.replaceWith('\n')); d.querySelectorAll('p, div, tr, li, h1, h2, h3').forEach((x) => x.append('\n')); return (d.body?.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n'); }
const re = (s, p) => (new RegExp(`^${p}:`, 'i').test(s) ? s : `${p}: ${s}`);
async function write(o = {}) {
  if (sending) return D.showToast('An e-mail is still going out. One moment.');
  if (draft && draft.touched !== false && (draft.text?.trim() || draft.to || draft.subject) && Object.keys(o).length && !(await D.showConfirm('Another message is not finished', 'Start a new one and throw that one away?', 'Start new'))) return setPane('write');
  if (Object.keys(o).length || !draft) { files = []; draft = { from: set.main, to: '', cc: '', bcc: '', subject: '', text: '', once: D.newId(), touched: false, ...o }; }
  keepDraft(true); setPane('write'); const el = $(draft.to ? 'ml-w-text' : 'ml-w-to'); if (el) { el.focus({ preventScroll: true }); if (el.id === 'ml-w-text') el.setSelectionRange(0, 0); }
}
function answer(all) {
  const m = open.list.at(-1); const sent = m.box === 'sent'; const list = all ? others(m) : sent ? m.to.map((p) => p.address) : [m.reply || m.from.address]; // some ask for the answer at another address
  write({ to: list.slice(0, all ? 1 : undefined).join(', '), cc: all ? list.slice(1).join(', ') : '', subject: re(m.subject, 'Re'), text: quote(m), answers: m.id, from: m.addr });
}
async function forward() {
  const m = open.list.at(-1); const text = `\n\nForwarded message\nFrom: ${m.from.name ? `${m.from.name} <${m.from.address}>` : m.from.address}\nDate: ${longWhen(m.at)}\nSubject: ${m.subject}\n\n${(m.text || plainOf(m.html)).trim()}`; const take = m.files.length && m.raw ? m : null;
  await write({ subject: re(m.subject, 'Fwd'), text, from: m.addr }); if (!take || pane !== 'write') return; const mineNow = draft;
  D.showToast('Adding the files…'); try { for (let i = 0; i < take.files.length; i++) { const f = new File([await fileOf(take, i)], take.files[i].name, { type: take.files[i].type }); if (pane !== 'write' || draft !== mineNow) return; addFiles([f], true); } } catch (er) { say(er); }
}
function keepDraft(now = false) {
  clearTimeout(draftT); const go = () => { if (draft && draft.touched !== false && (draft.to || draft.cc || draft.subject || draft.text?.trim() || draft.names?.length)) D.store.set(DRAFT, draft); else D.store.del(DRAFT); };
  if (now) go(); else draftT = setTimeout(go, 600);
}
const known = () => { const s = new Map(); for (const m of items) for (const p of m.box === 'sent' ? m.to : [m.from]) if (p.address && !/no-?reply|donotreply/i.test(p.address) && !mine(p.address)) s.set(p.address.toLowerCase(), p.name); return [...s].slice(0, 80); };
function paintWrite() {
  const d = draft; const froms = [...new Set([set.main, d.from, ...(addrs || []).filter((a) => !a.off).map((a) => a.addr)])];
  $('ml-pane').innerHTML = `${paneHead(d.answers ? 'Answer' : 'New e-mail', sending ? '' : roundBtn('attach', 'link', 'Add files') + roundBtn('throw', 'bin', 'Throw away'))}
    ${set.canSend ? '' : '<div class="ml-warn">Sending is not set up yet. You can write; it goes once that is done. <button class="ml-link" data-a="set">Set it up</button></div>'}
    <form class="ml-form" id="ml-form" autocomplete="off"${sending ? ' inert' : ''}><label class="ml-line"><span>From</span><select id="ml-w-from">${froms.map((a) => `<option value="${e(a)}"${a === d.from ? ' selected' : ''}>${e(full(a))}</option>`).join('')}</select></label>
      <label class="ml-line"><span>To</span><input type="text" id="ml-w-to" data-k="to" list="ml-known" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="name@example.com" value="${e(d.to)}"></label>
      ${d.cc || d.bcc || d.more ? `<label class="ml-line"><span>Copy</span><input type="text" data-k="cc" inputmode="email" autocapitalize="off" spellcheck="false" value="${e(d.cc)}"></label><label class="ml-line"><span>Hidden copy</span><input type="text" data-k="bcc" inputmode="email" autocapitalize="off" spellcheck="false" value="${e(d.bcc)}"></label>` : '<button type="button" class="ml-link ml-cc" data-a="cc">Copy to someone else</button>'}
      <label class="ml-line"><span>Subject</span><input type="text" data-k="subject" value="${e(d.subject)}"></label>
      <textarea id="ml-w-text" data-k="text" dir="auto" aria-label="The message">${e(d.text)}</textarea><div class="ml-files" id="ml-w-files"></div>
      <div class="ml-answer"><button class="btn btn-primary" type="submit" id="ml-send"${sending ? ' disabled' : ''}>${sending ? 'Sending…' : 'Send'}</button></div><datalist id="ml-known">${known().map(([a, n]) => `<option value="${e(a)}">${e(n)}</option>`).join('')}</datalist></form>`;
  paintFiles(); if (!addrs) loadAddrs().then(() => { if (pane === 'write' && !$('ml-pane').contains(document.activeElement)) paintWrite(); }).catch(() => {});
}
function paintFiles() { const el = $('ml-w-files'); if (el) el.innerHTML = files.map((f, i) => `<button type="button" class="ml-file" data-a="unfile" data-i="${i}" aria-label="Take ${e(f.name)} out">${D.icon('doc')}<span><b>${e(f.name)}</b><small>${size(f.size)}</small></span>${D.icon('x')}</button>`).join('') || (lost() ? `<p class="soft">Add these files again, they were not kept: ${e(draft.names.join(', '))}</p>` : ''); }
const lost = () => !files.length && draft?.names?.length > 0; // the page was closed in between: the words are kept, files are not
const named = () => { if (draft) { draft.names = files.map((f) => f.name); keepDraft(); } };
function addFiles(list, byItself = false) { for (const f of list) { if (files.reduce((n, x) => n + x.size, 0) + f.size > MAX_FILES) { D.showToast('10 MB of files at most. For bigger ones, make a share link in the Vault and paste it here.', 'error'); break; } files.push(f); } if (draft && !byItself) draft.touched = true; named(); paintFiles(); }
const b64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error(`${f.name} could not be read.`)); r.readAsDataURL(f); });
const split = (s) => String(s || '').split(/[,;\n]+/).map((x) => { const m = /<([^>]+)>/.exec(x); return (m ? m[1] : x).trim(); }).filter(Boolean);
const sum = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return `${h}.${s.length}`; };
async function sendIt() {
  if (sending) return; const d = draft; const to = split(d.to); const bad = [...to, ...split(d.cc), ...split(d.bcc)].find((a) => !MAIL.test(a));
  if (!to.length) { $('ml-w-to').focus(); return D.showToast('Who is it to?', 'error'); } if (bad) return D.showToast(`“${bad}” is not an e-mail address.`, 'error');
  d.touched = true; if (!set.canSend) return setPane('set');
  if (lost() && !(await D.showConfirm('Send without the files?', `${d.names.join(', ')} would have to be added again.`, 'Send'))) return;
  if (!d.text.trim() && !(await D.showConfirm('Send without any words?', 'The message is empty.', 'Send'))) return;
  if (!d.subject.trim() && !(await D.showConfirm('Send without a subject?', 'The subject is empty.', 'Send'))) return;
  const what = sum(JSON.stringify([d.from, d.to, d.cc, d.bcc, d.subject, d.text, files.map((f) => [f.name, f.size])]));
  if (d.maybe && d.maybe !== what) { // the last try got no answer, and the words are different now
    if (!(await D.showConfirm('It may have gone already', 'The last try got no answer. Look in Sent first. Send this version as well?', 'Send'))) return;
    d.once = D.newId(); d.maybe = 0;
  }
  if (sending || draft !== d) return; sending = true; paintWrite();
  try {
    const out = []; for (const f of files) out.push({ name: f.name, type: f.type, data: await b64(f) });
    const r = await D.edge('/mail/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: new Blob([JSON.stringify({ from: d.from, to, cc: split(d.cc), bcc: split(d.bcc), subject: d.subject, text: d.text, answers: d.answers, once: d.once, files: out })]) }); // as a file: files on a slow line may take longer than words
    sending = false; if (draft === d) { draft = null; files = []; keepDraft(true); } D.haptic('ok'); D.showToast('Sent.', 'success');
    if (pane === 'write') { if (d.answers && D.current() === 'mail') openMail(r.id); else closePane(); } else paintPane();
    if (box === 'sent') load();
  } catch (er) {
    sending = false; if (er.data?.error && er.status !== 504) d.once = D.newId(); else d.maybe = what; // refused: it did not go. No answer: it may have
    keepDraft(true); if (pane === 'write') paintWrite(); say(er);
  }
}

// ================= addresses =================
async function loadAddrs() { const r = await D.edge('/mail/addrs'); addrs = r.items; return addrs; }
function paintAddrs() {
  $('ml-pane').innerHTML = `${paneHead('Addresses')}<p class="page-sub ml-p">Give every shop or site its own address. If one starts sending rubbish, or is leaked, switch it off and nothing sent to it arrives any more. You do not have to make them here first: any name before the @ works at once.</p>
    <form class="ml-make" id="ml-make"><input type="text" id="ml-make-in" maxlength="40" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="name of the shop" aria-label="The new address"><span>@${e(set.domain)}</span><button class="btn btn-primary">Make</button></form>
    <div id="ml-addrs">${addrs ? addrsHtml() : D.shape('rows')}</div>`;
  loadAddrs().then(() => { const el = $('ml-addrs'); if (el) el.innerHTML = addrsHtml(); }).catch((er) => { const el = $('ml-addrs'); if (el && !addrs) el.innerHTML = D.failHtml(er); });
}
const addrsHtml = () => (addrs.length ? `<div class="drive list">${addrs.map((a) => `<div class="item ml-addr${a.off ? ' off' : ''}" data-addr="${e(a.addr)}"><button class="ml-open" data-a="addr"><b>${e(a.addr)}<i>@${e(set.domain)}</i></b><span class="ml-l3">${e([a.label, a.main ? 'Your own' : a.off ? `Off since ${shortWhen(a.off)}` : '', a.n ? `${a.n} ${a.n === 1 ? 'e-mail' : 'e-mails'}${a.last ? `, last ${shortWhen(a.last)}` : ''}` : 'Nothing has come to it yet'].filter(Boolean).join(' · '))}</span></button>${a.main ? '' : `<input type="checkbox" class="ml-sw" data-a="addr-on" ${a.off ? '' : 'checked'} aria-label="${e(full(a.addr))} on">`}</div>`).join('')}</div>` : '<p class="empty">None yet.</p>');
async function putAddr(a, what) { const r = await D.edgeJSON('PUT', `/mail/addrs/${encodeURIComponent(a)}`, what); addrs = r.items; const el = $('ml-addrs'); if (el) el.innerHTML = addrsHtml(); }
async function copy(t) { try { await navigator.clipboard.writeText(t); D.showToast(`${t} copied.`, 'success'); } catch { D.showToast(t); } }
async function makeAddr() {
  const inp = $('ml-make-in'); const raw = inp.value.trim(); const a = raw.toLowerCase().split('@')[0].normalize('NFKD').replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '').slice(0, 40);
  if (!NAME.test(a)) { inp.focus(); return D.showToast('Type a name first, in letters or numbers.', 'error'); }
  try { await putAddr(a, { fresh: true, label: raw.toLowerCase() === a ? '' : raw }); inp.value = ''; copy(full(a)); } catch (er) { say(er); }
}
async function offAsk(a) { if (!(await D.showConfirm(`Switch ${full(a)} off?`, 'Whoever writes to it is told the address does not exist. What already came stays. You can switch it on again.', 'Switch off'))) return false; try { await putAddr(a, { off: true }); D.showToast(`${full(a)} is off.`, 'success'); return true; } catch (er) { say(er); return false; } }
function addrMenu(a, at) {
  const x = addrs.find((y) => y.addr === a);
  D.actionSheet(full(a), [{ label: 'Copy', icon: 'clip', run: () => copy(full(a)) }, { label: 'Write from it', icon: 'edit', run: () => write({ from: a }) }, ...(x.n ? [{ label: 'E-mails sent to it', icon: 'search', run: () => showOnly(a) }] : []), { label: x.label ? 'Change the note' : 'Add a note', icon: 'edit', run: async () => { const t = await D.askText('What is it for?', x.label, 'Save'); if (t !== null) putAddr(a, { label: t }).catch(say); } }], at);
}

// ================= settings =================
function paintSet() {
  $('ml-pane').innerHTML = `${paneHead('Mail settings')}<form class="ml-set card" id="ml-set" autocomplete="off">
    <label class="field"><span>Your name, as others see it</span><input type="text" data-s="name" maxlength="80" value="${e(set.name)}"></label>
    <label class="field"><span>Your own address</span><span class="ml-at"><input type="text" data-s="main" maxlength="40" autocapitalize="off" spellcheck="false" value="${e(set.main)}"><i>@${e(set.domain)}</i></span></label>
    <h3>A copy to another inbox</h3><p class="soft">Every e-mail that is not junk also goes to this address, as a safety net. It has to be confirmed once in Cloudflare first. Empty: no copy.</p>
    <label class="field"><span>Send a copy to</span><input type="text" inputmode="email" data-s="forward" autocapitalize="off" spellcheck="false" value="${e(set.forward)}"></label>${set.forwardBad ? `<p class="ml-warn">The last copy did not go: ${e(set.forwardBad)}</p>` : ''}
    <h3>Sending</h3><p class="soft">${set.canSend ? 'Sending is set up. To change the key, type the new one here.' : 'Sending goes through Resend, which is free for up to 100 e-mails a day. Make an account at resend.com, add the domain there, make a key and put it here. It is kept safely and never shown again.'}</p>
    <label class="field"><span>Sending key</span><input type="password" data-s="key" autocomplete="off" placeholder="${set.canSend ? 'A key is saved' : 're_…'}"></label>
    <h3>Strangers</h3><label class="ml-check"><input type="checkbox" class="ml-sw" data-s="strict"${set.strict ? ' checked' : ''}><span>Only take e-mails to addresses I already have<small>Off: any name before the @ arrives.</small></span></label>
    ${set.block.length ? `<p class="soft">Blocked, straight to Junk:</p><div class="ml-chips">${set.block.map((b) => `<button type="button" class="pill-btn" data-a="unblock" data-who="${e(b)}" aria-label="Unblock ${e(b)}">${e(b)} ${D.icon('x')}</button>`).join('')}</div>` : ''}
    <div class="ml-answer"><button class="btn btn-primary">Save</button></div></form>`;
}
// only what was changed is sent, so a form drawn before the settings had arrived cannot empty them
const setChanged = () => [...($('ml-set')?.querySelectorAll('[data-s]') || [])].filter((i) => (i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue));
const setDirty = () => setChanged().length > 0 || !!$('ml-set')?.contains(document.activeElement);
async function saveSet() {
  const v = {}; for (const i of setChanged()) { if (i.type === 'checkbox') v[i.dataset.s] = i.checked; else if (i.dataset.s !== 'key' || i.value.trim()) v[i.dataset.s] = i.value.trim(); }
  try { set = await D.edgeJSON('PUT', '/mail/set', v); D.showToast('Saved.', 'success'); paintSet(); } catch (er) { say(er); }
}

// ================= wiring =================
function wire() {
  wired = true; const v = $('view-mail'); let qT = 0;
  v.querySelector('#ml-segs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-box]'); if (!b) return; box = b.dataset.box; query = ''; only = ''; $('ml-q').value = ''; items = boxes.get(box)?.items || []; more = boxes.get(box)?.more || false; if (pane === 'read') closePane(); paintBar(); loading = true; paintList(); load(); });
  $('ml-q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { const q = $('ml-q').value.trim(); if (q === query) return; query = q; items = []; loading = true; paintBar(); paintList(); load(); }, 350); });
  $('ml-new').addEventListener('click', () => { if (draft) setPane('write'); else write(); });
  $('ml-more').addEventListener('click', () => D.actionSheet('Mail', [{ label: 'Addresses', icon: 'link', run: () => setPane('addrs') }, { label: 'Look for new e-mails', icon: 'refresh', run: () => load() }, { label: 'Mail settings', icon: 'settings', run: () => setPane('set') }], $('ml-more')));
  $('ml-file').addEventListener('change', (ev) => { addFiles([...ev.target.files]); ev.target.value = ''; });
  v.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; const id = b.closest('[data-id]')?.dataset.id; const m = open?.list?.find((x) => x.id === id);
    const ids = () => open.list.map((x) => x.id); const inn = () => open.list.filter((x) => x.box !== 'sent').map((x) => x.id);
    if (a === 'open') openMail(id); else if (a === 'star') { const t = threads().find((x) => x.ids.includes(id)); starIt(t.ids, !t.star); }
    else if (a === 'older') { b.disabled = true; load(true); } else if (a === 'only-off') { only = ''; items = []; loading = true; paintBar(); paintList(); load(); } else if (a === 'empty') erase([], box);
    else if (a === 'close') closePane(); else if (a === 'draft') setPane('write');
    else if (a === 'fold') { if (open.unfold.has(id)) open.unfold.delete(id); else open.unfold.add(id); paintRead(); }
    else if (a === 't-keep') move(inn(), 'kept'); else if (a === 't-bin') move(ids(), 'bin'); else if (a === 't-back') move(ids(), 'back'); else if (a === 't-more') threadMenu(b);
    else if (a === 'off') offAsk(b.dataset.addr); else if (a === 'pics' || a === 'pics-always') { if (a === 'pics-always') D.store.set(PICS, [...new Set([...(D.store.get(PICS) || []), m.from.address.toLowerCase()])].slice(-300)); sealed(m, b.closest('.ml-body'), true); }
    else if (a === 'file') fileMenu(m, Number(b.dataset.i), b);
    else if (a === 'reply') answer(false); else if (a === 'reply-all') answer(true); else if (a === 'forward') forward();
    else if (a === 'attach') $('ml-file').click(); else if (a === 'unfile') { files.splice(Number(b.dataset.i), 1); named(); paintFiles(); } else if (a === 'cc') { draft.more = true; paintWrite(); }
    else if (a === 'throw') D.showConfirm('Throw this message away?', 'What you wrote will be gone.', 'Throw away').then((y) => { if (y) { draft = null; files = []; keepDraft(true); closePane(); } });
    else if (a === 'set') setPane('set'); else if (a === 'unblock') block(b.dataset.who, false); else if (a === 'addr') addrMenu(b.closest('[data-addr]').dataset.addr, b);
  });
  v.addEventListener('change', async (ev) => {
    const t = ev.target; if (t.id === 'ml-w-from') { draft.from = t.value; keepDraft(); }
    if (t.dataset.a === 'addr-on') { const a = t.closest('[data-addr]').dataset.addr; if (t.checked) putAddr(a, { off: false }).then(() => D.showToast(`${full(a)} is on again.`, 'success')).catch((er) => { t.checked = false; say(er); }); else if (!(await offAsk(a))) t.checked = true; }
  });
  v.addEventListener('input', (ev) => { const k = ev.target.dataset.k; if (k && draft) { draft[k] = ev.target.value; draft.touched = true; keepDraft(); } });
  // Enter in a line goes on to the next one; only the button sends
  v.addEventListener('keydown', (ev) => { if (ev.key !== 'Enter' || ev.isComposing || !ev.target.matches('#ml-form input')) return; ev.preventDefault(); const l = [...ev.target.form.querySelectorAll('input, textarea')]; l[l.indexOf(ev.target) + 1]?.focus(); });
  v.addEventListener('submit', (ev) => { ev.preventDefault(); if (ev.target.id === 'ml-form') sendIt(); else if (ev.target.id === 'ml-make') makeAddr(); else if (ev.target.id === 'ml-set') saveSet(); });
  // keys, with nothing being typed: Esc closes, R answers, E archives, Delete bins, N writes
  document.addEventListener('keydown', (ev) => {
    if (D.current() !== 'mail' || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector('.overlay.active')) return; const typing = ev.target.closest?.('input, textarea, select');
    if (ev.key === 'Escape' && pane) { ev.preventDefault(); if (typing) ev.target.blur(); else closePane(); return; }
    if (typing) return; const k = ev.key.toLowerCase(); const l = pane === 'read' && open?.list;
    if (k === 'n') { ev.preventDefault(); $('ml-new').click(); } else if (l && k === 'r') { ev.preventDefault(); answer(false); } else if (l && k === 'e') $('ml-pane').querySelector('[data-a="t-keep"]')?.click(); else if (l && ev.key === 'Delete') $('ml-pane').querySelector('[data-a="t-bin"]')?.click();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D.current() === 'mail' && Date.now() - asked > 60_000 && !query) load(); });
}
