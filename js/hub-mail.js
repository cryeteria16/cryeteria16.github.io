// Horizon Hub: the Inbox (his ask, Dec 2026: "replicating my outlook inbox within horizon hub").
// Laid out like Outlook: folders on the left, the list in the middle, the reading pane on the right; on a phone the
// list fills the screen and an e-mail opens over it. This file is public, so it holds nothing about the Hub or his
// work: the e-mails and every word about them come from the private add-on (its `mail` part) after sign-in.
// Speed: the last list is kept on this device (Cache Storage, removed on signing out) and shows at once. While the
// Inbox is on screen it asks a tiny "anything new?" once a minute (every 15 s for two minutes after ↻) and loads the
// list again only when the answer changed; nothing is asked while the page is hidden.
// Read / unread, flags and folders follow the source when it gives them (the add-on's `unread`, `flag`, `folder`,
// `gone`); opening an e-mail here marks it read on this device only, and never changes the source.
// Buttons on an e-mail (the add-on's `acts`, `pick` and `act()`): the add-on says what each does. One that needs a yes first
// answers with `ask` (shown here, then asked again with { sure: true }); one that continues in the Hub view answers with `hub`
// (a message for that view); `watch` = the list is read again every 20 s for 10 minutes while the work moves on elsewhere.
const CACHE = 'hub-v1', COPY_URL = '/hub-mail', READ = 'hubmail.read', MARKS = 'hubmail.marks';
const EVERY = 180_000, POLL = 60_000, FAST = 15_000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function initMail(o) {
  const $ = (id) => document.getElementById(id);
  const esc = o.esc;
  const root = $('mail'), rail = $('m-rail'), list = $('m-items'), pane = $('m-read'), qBox = $('m-q');
  let A = null, data = null, err = '', busy = false, timer = 0, shown = false, days = 7;
  let folder = 'inbox', q = '', openT = '', pushed = false, setting = false, fastUntil = 0, note = '';
  let watchUntil = 0, acting = '', sure = null, said = null;     // buttons: busy one, the yes / no question, the last answer
  let picking = '', jobList = null;                              // the job picker opened on a quiet e-mail; the full job list once asked
  const full = {}, asking = {};
  let read = new Set();
  let readKnown = false;
  try { const v = JSON.parse(localStorage.getItem(READ) || 'null'); if (Array.isArray(v)) { read = new Set(v); readKnown = true; } } catch (e) {}
  const saveRead = () => { try { localStorage.setItem(READ, JSON.stringify([...read].slice(-4000))); } catch (e) {} };
  // a read / unread made here: { r: 1 read | 0 unread, o: what the source said then }. It stands until the source changes.
  let marks = {};
  try { marks = JSON.parse(localStorage.getItem(MARKS) || '{}') || {}; } catch (e) {}
  const saveMarks = () => { try { const k = Object.keys(marks); if (k.length > 3000) k.slice(0, k.length - 3000).forEach((x) => delete marks[x]); localStorage.setItem(MARKS, JSON.stringify(marks)); } catch (e) {} };
  const known = (m) => m.unread === true || m.unread === false;
  function isUnread(m) {
    const l = marks[m.key];
    if (l && l.o === (known(m) ? m.unread : null)) return !l.r;
    return known(m) ? m.unread : !read.has(m.key);
  }
  function setRead(m, r) {
    if (isUnread(m) === !r) return false;
    marks[m.key] = { r: r ? 1 : 0, o: known(m) ? m.unread : null };
    if (r) read.add(m.key); else read.delete(m.key);
    return true;
  }

  // ---------- data ----------
  async function addon() { if (A) return A; const a = await o.addon(); A = a && a.mail && typeof a.mail.list === 'function' ? a.mail : null; return A; }
  const ctx = { run: (fn, args) => o.run(fn, args || []) };
  async function copyGet() { try { const c = await caches.open(CACHE); const r = await c.match(COPY_URL); return r ? await r.json() : null; } catch (e) { return null; } }
  async function copyPut(d) { try { const c = await caches.open(CACHE); await c.put(COPY_URL, new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } })); } catch (e) {} }
  function take(d) {
    data = d;
    if (!readKnown && d && d.mails) { // the first time on this device: what came before today counts as read
      const today = ymd(new Date());
      d.mails.forEach((m) => { if (String(m.at).slice(0, 10) < today) read.add(m.key); });
      readKnown = true; saveRead();
    }
  }
  // back on screen: with a list under 10 minutes old only the small "anything new?" look; the whole list otherwise
  function wake() {
    const live = A && typeof A.changed === 'function';
    if (!data || Date.now() - (data.at || 0) > (live ? 600_000 : 60_000)) refresh(); else if (live) poll(); else schedule();
  }
  async function refresh() {
    if (busy) return; busy = true; err = ''; drawStatus();
    try {
      const a = await addon();
      if (!a) throw new Error('The Inbox is not available for this sign-in.');
      const d = await a.list(ctx, { days });
      d.at = Date.now(); take(d); copyPut(d);
    } catch (e) { err = e.message || 'The Inbox could not be read.'; }
    busy = false; draw();
    schedule();
  }
  // the next look: the cheap "anything new?" when the add-on has it, else the whole list every 3 minutes
  function schedule() {
    clearTimeout(timer);
    if (!shown || document.hidden) return;
    const live = A && typeof A.changed === 'function';
    if (Date.now() < watchUntil) { timer = setTimeout(refresh, 20_000); return; }      // a button's work is moving on: the whole list
    timer = setTimeout(live ? poll : refresh, live ? (Date.now() < fastUntil ? FAST : POLL) : EVERY);
  }
  async function poll() {
    if (busy || !shown || document.hidden) { schedule(); return; }
    try {
      const c = await A.changed(ctx);
      if (data && c && c.status) data.status = c.status;
      if (!data || (c && c.stamp && c.stamp !== data.stamp) || Date.now() - (data.at || 0) > 600_000) { await refresh(); return; }
      drawStatus();
    } catch (e) { /* a missed look is tried again at the next one */ }
    schedule();
  }
  // ↻: ask the source to look now, load the list, then look every 15 s for two minutes
  async function lookNow() {
    fastUntil = Date.now() + 120_000;
    note = '';
    try { const a = await addon(); if (a && typeof a.ask === 'function') { await a.ask(ctx); note = 'Asked Outlook to look now'; } } catch (e) { note = ''; }
    await refresh();
  }

  // ---------- helpers ----------
  function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function parse(at) { const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(at || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; }
  function dayLabel(at) {
    const d = parse(at); if (!d) return 'Undated';
    const t = new Date(); t.setHours(0, 0, 0, 0); const x = new Date(d); x.setHours(0, 0, 0, 0);
    const n = Math.round((t - x) / 864e5);
    return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? DAY[x.getDay()] : `${DAY[x.getDay()].slice(0, 3)} ${x.getDate()} ${MON[x.getMonth()]}${x.getFullYear() !== t.getFullYear() ? ' ' + x.getFullYear() : ''}`;
  }
  function shortTime(at) {
    const d = parse(at); if (!d) return '';
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const t = new Date(); t.setHours(0, 0, 0, 0); const x = new Date(d); x.setHours(0, 0, 0, 0);
    const n = Math.round((t - x) / 864e5);
    return n === 0 ? hm : n < 7 ? `${DAY[x.getDay()].slice(0, 3)} ${hm}` : `${x.getDate()} ${MON[x.getMonth()]}`;
  }
  function longTime(at) { const d = parse(at); if (!d) return at || ''; return `${DAY[d.getDay()].slice(0, 3)} ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
  function initials(name) { const w = String(name || '?').replace(/[<(].*$/, '').split(/[\s._@-]+/).filter(Boolean); return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); }
  function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  function size(n) { return !n ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`; }
  const norm = (s) => String(s || '').toLowerCase();
  function linkify(t) { return esc(t).replace(/https?:\/\/[^\s<"]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`); }
  function tagHtml(tags, max) { return (tags || []).slice(0, max || 9).map((g) => `<i class="m-tag ${['accent', 'warn', 'ok'].includes(g.tone) ? g.tone : ''}">${esc(g.t)}</i>`).join(''); }
  const flagIcon = '<svg class="m-flag" viewBox="0 0 24 24" aria-label="Flagged"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>';
  const clip = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l8-8"/></svg>';

  // ---------- folders and threads ----------
  // Inbox = the source's own Inbox (not its sub folders, not what was deleted or moved out of it there); each sub folder
  // has its own line; the add-on's lists after them; what left the source's Inbox stays findable at the bottom
  const box = () => (data && data.box) || 'Inbox';
  const subOf = (m) => (m.folder && m.folder !== box() ? m.folder : '');
  function folders() {
    const add = (A && A.folders) || [], mails = (data && data.mails) || [];
    const subs = [...new Set(mails.filter((m) => !m.gone && subOf(m)).map(subOf))].sort((a, b) => a.localeCompare(b));
    return [{ id: 'inbox', label: 'Inbox', unread: true }, { id: 'unread', label: 'Unread' },
      ...(mails.some((m) => !m.gone && m.flag) ? [{ id: 'flag', label: 'Flagged', count: true }] : []),
      ...subs.map((n) => ({ id: 'f:' + n, label: n, unread: true, sub: true })),
      ...add.map((f) => ({ id: 'x:' + f.id, label: f.label, count: f.count, gap: true })).map((f, i) => (i ? { ...f, gap: false } : f)),
      { id: 'files', label: 'With files', gap: !add.length },
      ...(mails.some((m) => m.gone) ? [{ id: 'gone', label: 'Removed in Outlook' }] : [])];
  }
  function inFolder(m, f) {
    if (f === 'gone') return !!m.gone;
    if (m.gone) return false;
    if (f === 'inbox') return !subOf(m);
    if (f === 'unread') return isUnread(m);
    if (f === 'flag') return !!m.flag;
    if (f === 'files') return (m.files || []).length > 0;
    if (f.startsWith('f:')) return subOf(m) === f.slice(2);
    return (m.in || []).includes(f.slice(2));
  }
  function matches(m, words) {
    if (!words.length) return true;
    const hay = norm([m.name, m.from, m.subject, m.preview, full[m.key] || '', (m.tags || []).map((t) => t.t).join(' '), (m.facts || []).map((f) => f.v).join(' '), (m.files || []).map((f) => f.name).join(' ')].join(' '));
    return words.every((w) => hay.includes(w));
  }
  function threads() {
    const mails = (data && data.mails) || [];
    const words = norm(q).split(/\s+/).filter(Boolean);
    const by = new Map();
    mails.forEach((m) => { const k = m.thread || m.key; if (!by.has(k)) by.set(k, []); by.get(k).push(m); });
    const out = [];
    by.forEach((ms, k) => {
      ms.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      const hit = ms.filter((m) => inFolder(m, folder) && matches(m, words));
      if (!hit.length) return;
      out.push({ k, ms, top: hit[0], unread: hit.some(isUnread), files: ms.some((m) => (m.files || []).length), flag: hit.some((m) => m.flag && !m.gone) });
    });
    out.sort((a, b) => String(b.top.at).localeCompare(String(a.top.at)));
    return out;
  }
  // unread = the unread threads there (as Outlook counts); count = every thread there
  function countIn(f, unread) {
    const mails = (data && data.mails) || [];
    const ts = new Set(); mails.forEach((m) => { if (inFolder(m, f) && (!unread || isUnread(m))) ts.add(m.thread || m.key); });
    return ts.size;
  }

  // ---------- drawing ----------
  function drawRail() {
    const html = folders().map((f) => {
      const n = f.unread ? countIn(f.id, true) : f.count || f.id === 'unread' ? countIn(f.id) : 0;
      return `<button type="button" class="m-f${f.id === folder ? ' on' : ''}${f.sub ? ' sub' : ''}${f.gap ? ' gap' : ''}" data-f="${esc(f.id)}" aria-pressed="${f.id === folder}"><span>${esc(f.label)}</span>${n ? `<b>${n}</b>` : ''}</button>`;
    }).join('');
    if (rail.innerHTML !== html) rail.innerHTML = html;
  }
  function drawStatus() {
    const s = $('m-status'); const st = (data && data.status) || null;
    const parts = [];
    if (busy) parts.push('<span class="m-busy">Checking…</span>');
    if (err) parts.push(`<span class="bad">${esc(err)}</span>`);
    else if (st) parts.push(`<span class="${st.bad ? 'bad' : ''}"><i></i>${esc(st.text)}</span>`);
    if (note && !err && Date.now() < fastUntil) parts.push(`<span class="m-note">${esc(note)}</span>`);
    s.innerHTML = parts.join('');
    $('m-refresh').classList.toggle('spin', busy);
  }
  function drawList() {
    if (!data) {
      list.innerHTML = err ? `<p class="m-none">${esc(err)}<br><button type="button" class="btn" data-retry>Try again</button></p>` : Array.from({ length: 7 }, () => '<div class="m-it ghost"></div>').join('');
      return;
    }
    const ts = threads();
    let last = '', html = '';
    ts.forEach((t) => {
      const day = dayLabel(t.top.at);
      if (day !== last) { html += `<div class="m-day" role="presentation">${esc(day)}</div>`; last = day; }
      const m = t.top, n = t.ms.length;
      const name = t.ms.length > 1 ? [...new Set(t.ms.map((x) => (x.name || '').split(/[\s,]+/)[0]))].slice(0, 3).join(', ') : m.name;
      html += `<button type="button" class="m-it${t.unread ? ' unread' : ''}${t.k === openT ? ' on' : ''}" data-t="${esc(t.k)}" role="option" aria-selected="${t.k === openT}">` +
        `<span class="m-av" style="--h:${hue(m.from || m.name)}" aria-hidden="true">${esc(initials(m.name))}</span>` +
        `<span class="m-nm">${esc(name)}${n > 1 ? ` <small>${n}</small>` : ''}</span>` +
        `<time>${t.flag ? flagIcon : ''}${esc(shortTime(m.at))}</time>` +
        `<span class="m-sj">${t.files ? clip : ''}${esc(m.subject || '(no subject)')}</span>` +
        `<span class="m-pv">${esc(String(m.preview || '').replace(/\s+/g, ' ').slice(0, 160))}</span>` +
        ((m.tags || []).length ? `<span class="m-tags">${tagHtml(m.tags, 3)}</span>` : '') + '</button>';
    });
    if (!ts.length) html = `<p class="m-none">${q ? 'No e-mail matches.' : folder === 'unread' ? 'Nothing unread.' : 'Nothing here.'}</p>`;
    if (folder === 'gone' && ts.length) html = '<p class="m-hint">Deleted in Outlook, or moved out of its Inbox. Kept here so nothing is lost.</p>' + html;
    if (data.older && days < 120) html += `<button type="button" class="btn m-older" data-older>${days < 30 ? 'Show the last 30 days' : 'Show the last 4 months'}</button>`;
    list.innerHTML = html;
  }
  function msgHtml(m, open) {
    const body = full[m.key] !== undefined ? full[m.key] : m.preview || '';
    const waiting = open && m.more && full[m.key] === undefined;
    const files = (m.files || []).map((f) => f.url
      ? `<a class="m-file" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${clip}<span>${esc(f.name)}</span><small>${esc(size(f.size))}</small></a>`
      : `<span class="m-file waiting">${clip}<span>${esc(f.name)}</span><small>still in Outlook</small></span>`).join('');
    return `<section class="r-msg${open ? ' open' : ''}" data-k="${esc(m.key)}">
      <button type="button" class="r-mh" data-toggle aria-expanded="${open}">
        <span class="m-av" style="--h:${hue(m.from || m.name)}" aria-hidden="true">${esc(initials(m.name))}</span>
        <span class="r-who"><b>${esc(m.name || m.from)}</b>${m.from && m.from !== m.name ? `<small>${esc(m.from)}</small>` : ''}</span>
        <time>${esc(open ? longTime(m.at) : shortTime(m.at))}</time>
        ${open ? '' : `<span class="r-pv">${esc(String(m.preview || '').replace(/\s+/g, ' ').slice(0, 140))}</span>`}
      </button>
      ${open && (m.to || m.cc) ? `<p class="r-to">${m.to ? `<span>To</span> ${esc(m.to)}` : ''}${m.cc ? `${m.to ? '<br>' : ''}<span>Cc</span> ${esc(m.cc)}` : ''}</p>` : ''}
      ${open ? `<div class="r-body">${linkify(body)}${waiting ? '<span class="r-more">Loading the rest…</span>' : ''}</div>${files ? `<div class="r-files">${files}</div>` : ''}` : ''}
    </section>`;
  }
  const expanded = new Set();
  function drawRead() {
    if (setting) { drawSettings(); return; }
    const t = threads().find((x) => x.k === openT) || (openT && data ? (() => { const ms = data.mails.filter((m) => (m.thread || m.key) === openT).sort((a, b) => String(b.at).localeCompare(String(a.at))); return ms.length ? { k: openT, ms, top: ms[0] } : null; })() : null);
    root.classList.toggle('reading', !!t);
    if (!t) { pane.innerHTML = `<div class="r-empty"><p class="eyebrow">${esc((A && A.title) || 'Inbox')}</p><p class="soft">${data ? 'Choose an e-mail to read it.' : 'Reading the inbox…'}</p></div>`; return; }
    const newest = t.ms[0];
    const tags = newest.tags || [];
    const withFacts = t.ms.find((m) => (m.facts || []).length);
    const hint = (t.ms.find((m) => m.hint) || {}).hint || '';
    const unreadNow = isUnread(newest);
    const where = newest.gone ? 'Removed in Outlook' : subOf(newest);
    pane.innerHTML = `<header class="r-h">
        <button type="button" class="r-back" data-back aria-label="Back to the list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg><span>${esc(folders().find((f) => f.id === folder)?.label || 'Inbox')}</span></button>
        <button type="button" class="r-unread" data-unread>${unreadNow ? 'Mark as read' : 'Mark as unread'}</button>
        <h2>${esc(newest.subject || '(no subject)')}</h2>
        ${tags.length || where || newest.flag ? `<div class="r-tags">${where ? `<i class="m-tag">${esc(where)}</i>` : ''}${newest.flag && !newest.gone ? `<i class="m-tag warn">Flagged</i>` : ''}${tagHtml(tags)}</div>` : ''}
      </header>
      ${hint ? `<p class="r-hint">${esc(hint)}</p>` : ''}
      ${actsHtml(t)}
      ${withFacts ? `<dl class="r-facts">${withFacts.facts.map((f) => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v).replace(/\n/g, '<br>')}</dd></div>`).join('')}</dl>` : ''}
      <div class="r-msgs">${t.ms.map((m, i) => msgHtml(m, i === 0 || expanded.has(m.key))).join('')}</div>`;
    t.ms.forEach((m, i) => { if ((i === 0 || expanded.has(m.key)) && m.more && full[m.key] === undefined) loadText(m); });
  }
  // ---------- buttons on the open e-mail ----------
  const doer = (t) => t.ms.find((m) => !m.gone && ((m.acts || []).length || m.pick)) || null;
  function actsHtml(t) {
    const m = doer(t);
    if (!m || !A || typeof A.act !== 'function') return '';
    const mine = said && said.key === m.key ? said : null;
    if (sure && sure.key === m.key) {
      const a = sure.ask;
      return `<div class="r-acts ask${a.danger ? ' danger' : ''}" role="alertdialog" aria-label="${esc(a.title)}"><b>${esc(a.title)}</b>
        <ul>${(a.lines || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        <div class="r-btns"><button type="button" class="btn${a.danger ? ' danger' : ' primary'}" data-sure ${acting ? 'disabled' : ''}>${esc(acting ? 'Asking…' : a.ok || 'Yes')}</button><button type="button" class="btn" data-nope>Cancel</button></div></div>`;
    }
    let h = '';
    if (m.pick && m.pick.quiet && picking !== m.key) {
      h += '<button type="button" class="btn" data-pickopen>Link to a job</button>';
    } else if (m.pick) {
      const p = m.pick, top = (p.choices || []).slice(0, p.top || 0);
      const ch = p.more && jobList ? [...top.map((x) => jobList.find((c) => c.v === x.v) || x), ...jobList.filter((c) => !top.some((x) => x.v === c.v))] : p.choices || [];
      if (p.more && !jobList) loadJobs();
      h += `<label class="r-pick"><span>${esc(p.label)}</span><select data-pickv>${ch.map((c, i) => `${i === p.top && p.top ? '<option disabled>──────────</option>' : ''}<option value="${esc(c.v)}">${esc(c.label)}</option>`).join('')}</select></label>
        <button type="button" class="btn" data-act="job" ${acting || !ch.length ? 'disabled' : ''}>${acting === 'job' ? 'Saving…' : 'Use this job'}</button>`;
    }
    h += (m.acts || []).map((b) => `<button type="button" class="btn${b.main ? ' primary' : ''}${b.warn ? ' warnb' : ''}" data-act="${esc(b.id)}" ${acting ? 'disabled' : ''}>${esc(acting === b.id ? 'Working…' : b.label)}</button>`).join('');
    return `<div class="r-acts" data-key="${esc(m.key)}"><div class="r-btns">${h}</div>${mine ? `<p class="r-said${mine.bad ? ' bad' : ''}" role="status">${esc(mine.text)}</p>` : ''}</div>`;
  }
  async function loadJobs() {
    if (loadJobs.busy || !A) return; loadJobs.busy = true;
    try { const r = await A.act(ctx, (doer(threads().find((x) => x.k === openT)) || {}).key, 'jobs'); jobList = r.choices || []; }
    catch (e) { jobList = []; }
    loadJobs.busy = false; drawRead();
  }
  async function doAct(id, extra) {
    const t = threads().find((x) => x.k === openT); const m = t && doer(t);
    if (!m || acting) return;
    acting = id; said = null; drawRead();
    try {
      const r = await A.act(ctx, m.key, id, extra || {});
      acting = '';
      if (r && r.ask) { sure = { key: m.key, id, ask: r.ask }; drawRead(); return; }
      sure = null;
      said = { key: m.key, text: (r && r.text) || 'Done.' };
      if (r && r.watch) watchUntil = Date.now() + 600_000;
      if (r && r.hub && o.toHub) o.toHub(r.hub);
      await refresh();
    } catch (e) { acting = ''; sure = null; said = { key: m.key, text: e.message || 'That did not work.', bad: true }; drawRead(); }
  }

  // ---------- settings: which e-mails come in, from when, how often (the source itself is never changed) ----------
  function drawSettings() {
    const s = (data && data.settings) || null;
    root.classList.add('reading');
    if (!s || !A || typeof A.save !== 'function') { pane.innerHTML = `<div class="r-empty"><p class="soft">${data ? 'These settings are not available here.' : 'Reading the inbox…'}</p></div>`; return; }
    const every = (s.choices || [1, 5, 15, 30, 60]).map((n) => `<option value="${n}"${n === s.every ? ' selected' : ''}>${n === 1 ? 'every minute' : `every ${n} minutes`}</option>`).join('');
    pane.innerHTML = `<header class="r-h">
        <button type="button" class="r-back" data-back aria-label="Back to the list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg><span>Inbox</span></button>
        <h2>Inbox settings</h2>
      </header>
      <form class="m-set" id="m-set" novalidate>
        <label class="m-check"><input type="checkbox" name="all"${s.all ? ' checked' : ''}><span><b>Bring in every e-mail</b><small>Everything that arrives in the Outlook Inbox shows here. Off: only the senders below.</small></span></label>
        <label class="m-fld"><span id="m-who">${s.all ? 'Senders whose files come in at once' : 'Only e-mails from these senders'}</span>
          <textarea name="senders" rows="6" spellcheck="false" autocapitalize="none" placeholder="name@company.com">${esc((s.senders || []).join('\n'))}</textarea>
          <small>One per line. <code>@company.com</code> = everyone there.${s.custom ? '' : ' This is the usual list.'}</small></label>
        <label class="m-fld"><span>Also bring in older e-mails from</span><input type="date" name="since" value="${esc(s.since || '')}"><small>Leave empty to start from when it was set up. Up to 60 days back.</small></label>
        <label class="m-fld"><span>Look for new e-mail</span><select name="every">${every}</select><small>Read, flagged, moved and deleted e-mails follow Outlook every 2 minutes.</small></label>
        <p class="m-safe">Outlook itself is never changed from here: nothing is sent, moved, marked or deleted.</p>
        <div class="m-act"><button type="submit" class="btn primary">Save</button><span class="m-said" role="status"></span></div>
      </form>`;
  }
  async function saveSettings(form) {
    const said = form.querySelector('.m-said'), b = form.querySelector('[type=submit]');
    const v = { all: form.all.checked, senders: form.senders.value.split(/[\s,;]+/).filter(Boolean).join(', '), since: form.since.value, every: Number(form.every.value) };
    b.disabled = true; said.textContent = 'Saving…'; said.className = 'm-said';
    try {
      const s = await A.save(ctx, v);
      if (data) data.settings = s;
      said.textContent = 'Saved. The laptop takes it at its next look (within a minute).';
      fastUntil = Date.now() + 120_000; schedule();
    } catch (e) { said.textContent = e.message || 'Not saved.'; said.className = 'm-said bad'; }
    b.disabled = false;
  }
  function openSettings() {
    setting = true; openT = '';
    drawList(); drawRead(); pane.scrollTop = 0;
    if (narrow.matches && !pushed) { history.pushState({ hubMail: 1 }, ''); pushed = true; }
  }

  async function loadText(m) {
    if (asking[m.key]) return; asking[m.key] = 1;
    try { const a = await addon(); full[m.key] = a && a.text ? await a.text(ctx, m.key) : m.preview; }
    catch (e) { full[m.key] = (m.preview || '') + '\n\n(The rest could not be read: ' + e.message + ')'; }
    delete asking[m.key];
    if ((m.thread || m.key) === openT) drawRead();
  }
  function draw() { drawRail(); drawStatus(); drawList(); drawRead(); }

  // ---------- doing ----------
  const narrow = matchMedia('(max-width: 760px)');
  function openThread(k) {
    if (k !== openT) { sure = null; said = null; picking = ''; }
    openT = k; setting = false; expanded.clear();
    const t = threads().find((x) => x.k === k);
    if (t) { let changed = false; t.ms.forEach((m) => { if (setRead(m, true)) changed = true; }); if (changed) { saveRead(); saveMarks(); } }
    drawRail(); drawList(); drawRead();
    pane.scrollTop = 0;
    if (narrow.matches && !pushed) { history.pushState({ hubMail: 1 }, ''); pushed = true; }
    const b = list.querySelector(`.m-it[data-t="${CSS.escape(k)}"]`); if (b && !narrow.matches) b.scrollIntoView({ block: 'nearest' });
  }
  function closeThread(fromHistory) {
    const was = openT; openT = ''; setting = false; root.classList.remove('reading');
    if (pushed && !fromHistory) { pushed = false; history.back(); }
    pushed = false;
    drawList(); drawRead();
    const b = was && list.querySelector(`.m-it[data-t="${CSS.escape(was)}"]`); if (b) b.focus({ preventScroll: false });
  }
  addEventListener('popstate', () => { if (pushed) { pushed = false; closeThread(true); } });
  rail.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (!b) return; folder = b.dataset.f; drawRail(); drawList(); if (!narrow.matches) drawRead(); list.scrollTop = 0; });
  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-retry]')) { refresh(); return; }
    if (e.target.closest('[data-older]')) { days = days < 30 ? 30 : 120; refresh(); return; }
    const b = e.target.closest('.m-it[data-t]'); if (b) openThread(b.dataset.t);
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...list.querySelectorAll('.m-it[data-t]')]; if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    const next = items[Math.max(0, Math.min(items.length - 1, i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)))];
    next.focus(); if (!narrow.matches) openThread(next.dataset.t);
  });
  pane.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { closeThread(); return; }
    const ab = e.target.closest('[data-act]');
    if (ab) { const id = ab.dataset.act; doAct(id, id === 'job' ? { v: (pane.querySelector('[data-pickv]') || {}).value } : null); return; }
    if (e.target.closest('[data-sure]') && sure) { doAct(sure.id, { sure: true }); return; }
    if (e.target.closest('[data-nope]')) { sure = null; drawRead(); return; }
    if (e.target.closest('[data-pickopen]')) { const b = pane.querySelector('.r-acts'); picking = b ? b.dataset.key : ''; drawRead(); return; }
    if (e.target.closest('[data-unread]')) {
      const t = threads().find((x) => x.k === openT) || null; const ms = t ? t.ms : (data.mails || []).filter((m) => (m.thread || m.key) === openT);
      const isRead = ms.length && !isUnread(ms[0]);
      ms.forEach((m) => setRead(m, !isRead)); saveRead(); saveMarks();
      drawRail(); drawList(); drawRead(); return;
    }
    const h = e.target.closest('[data-toggle]'); if (!h) return;
    const k = h.closest('.r-msg').dataset.k;
    const first = pane.querySelector('.r-msg');
    if (first && first.dataset.k === k) return; // the newest stays open
    if (expanded.has(k)) expanded.delete(k); else expanded.add(k);
    drawRead();
  });
  let qT = 0;
  qBox.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { q = qBox.value.trim(); drawList(); }, 120); });
  qBox.addEventListener('keydown', (e) => { if (e.key === 'Escape' && qBox.value) { e.stopPropagation(); qBox.value = ''; q = ''; drawList(); } else if (e.key === 'ArrowDown') { const b = list.querySelector('.m-it[data-t]'); if (b) { e.preventDefault(); b.focus(); } } });
  pane.addEventListener('submit', (e) => { if (e.target.id !== 'm-set') return; e.preventDefault(); saveSettings(e.target); });
  pane.addEventListener('change', (e) => { if (e.target.name === 'all') { const w = pane.querySelector('#m-who'); if (w) w.textContent = e.target.checked ? 'Senders whose files come in at once' : 'Only e-mails from these senders'; } });
  $('m-refresh').addEventListener('click', () => lookNow());
  $('m-gear').addEventListener('click', () => (setting ? closeThread() : openSettings()));
  document.addEventListener('visibilitychange', () => { if (!shown) return; if (document.hidden) clearTimeout(timer); else wake(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown && (openT || setting) && narrow.matches && !e.defaultPrevented && document.querySelector('.qs[hidden]')) closeThread(); });

  // ---------- from hub.js ----------
  return {
    async show() {
      shown = true; root.hidden = false;
      // the list kept on the device first, at once; the add-on (a request) after it
      if (!data) { const c = await copyGet(); if (c && c.mails && !data) take(c); }
      if (!shown) return;
      draw();
      if (!A) { await addon(); if (!shown) return; draw(); }
      const ph = A && A.search; if (ph) qBox.placeholder = ph;
      wake();
    },
    hide() { shown = false; root.hidden = true; clearTimeout(timer); if (pushed) { pushed = false; openT = ''; setting = false; } },
    reset() { data = null; A = null; openT = ''; setting = false; folder = 'inbox'; q = ''; qBox.value = ''; days = 7; read = new Set(); readKnown = false; marks = {}; Object.keys(full).forEach((k) => delete full[k]); try { localStorage.removeItem(READ); localStorage.removeItem(MARKS); } catch (e) {} clearTimeout(timer); },
  };
}
