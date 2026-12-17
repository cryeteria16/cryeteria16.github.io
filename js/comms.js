// Communication (15 Dec 2026, his ask: "people could chat or voice chat ... joining a voice chat room").
// For the owner and the people he ticked Communication for (Settings › People). Everything is kept by the
// always-on helper (lair-edge /chat/*, /voice/*), so it works with his PC off.
//   Chat: one chat with everyone, and one with each person. Words, links and pictures; kept 30 days.
//   Voice room: one room. Join and you are in; the others see who is sitting there. The sound goes straight
//   between the devices (WebRTC); the helper only passes the connection notes along.
// The Lounge (16 Dec 2026, his ask: "a simple button to sit in lounge (connect to voice chat) while watching stuff.
// Anyone in the room can pause scrub"): the voice room is called the Lounge everywhere he sees it. The video player
// has Sit in the Lounge (js/lair.js sitInLounge -> joinVoice, microphone off until tapped). Whoever sits in it and
// plays a video tells the helper (/voice/watch); the others see "<name> is watching <title>" with Join, in the strip
// for 15 s and in the Lounge's box for as long as it lasts. Join opens the same video in step (lair.js loungeJoin).
// While someone talks, the film on this device goes quieter (not on iPhone, which does not let a page do that).
// Light on purpose: the helper is asked every few seconds ONLY while this page is open and on screen (slower
// when nothing is said); in the voice room once a second while connecting, then every three. No notifications.
let D; // what js/lair.js hands over

// The helper hands out the servers when joining (/voice/ice): Cloudflare's relay (TURN) when its key is set, for networks
// where two devices cannot reach each other straight. This list is only used when the helper cannot be asked.
const ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const S = { me: null, people: [], voice: [], rooms: new Map(), last: {}, unread: {}, top: 0, cur: '', open: false, days: 30, max: 6, quietSince: 0 };
let timer = 0; let shown = false; let busy = false;
const pics = new Map(); // picture id -> a link the page can show

const esc = (s) => D.esc(s);
const dm = (id) => `dm:${[S.me.id, id].sort().join(':')}`;
const otherOf = (room) => { const p = room.split(':'); return p[1] === S.me.id ? p[2] : p[1]; };
const nameOf = (room) => (room === 'all' ? 'Everyone' : S.people.find(p => p.id === otherOf(room))?.name || 'Someone');
const room = (r) => { if (!S.rooms.has(r)) S.rooms.set(r, { msgs: [], loaded: false, more: false }); return S.rooms.get(r); };
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
const dayOf = (ms) => { const d = new Date(ms); const t = new Date(); const y = new Date(Date.now() - 864e5); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }); };
const initials = (n) => String(n || '?').trim().slice(0, 1).toUpperCase();
// links become clickable (http and https only); everything else stays plain text
const rich = (t) => esc(t).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

export function init(deps) {
  D = deps;
  const v = D.$('view-comms');
  v.addEventListener('click', onClick);
  document.addEventListener('visibilitychange', () => { if (shown) { if (document.hidden) stop(); else { tick(); } } });
  window.addEventListener('pagehide', () => voice.leave(true));
  // walkie-talkie (17 Dec 2026, his ask): any button marked data-ptt (the Lounge box, the strip) talks while held.
  // Letting go is heard on the whole window, so a repaint or a finger sliding off never leaves the microphone on.
  document.addEventListener('pointerdown', (e) => { if (e.button > 0 || !e.target.closest?.('[data-ptt]')) return; e.preventDefault(); voice.press(); }, true);
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => voice.release(), true);
  document.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('[data-ptt]')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) voice.press(); } }, true);
  document.addEventListener('keyup', (e) => { if ((e.key === ' ' || e.key === 'Enter') && voice.holding) { e.preventDefault(); voice.release(); } }, true);
  document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('[data-ptt]')) e.preventDefault(); }, true);
  window.addEventListener('blur', () => voice.release());
  document.addEventListener('visibilitychange', () => { if (document.hidden) voice.release(); });
}
export async function show() {
  shown = true;
  const had = D.store.get('lair.comms'); // the last list, at once
  if (!S.me && had?.me) { S.me = had.me; S.people = had.people || []; S.last = had.last || {}; }
  paint();
  try {
    const o = await D.edge('/chat/open');
    S.me = o.me; S.people = o.people; S.voice = o.voice; S.unread = o.unread || {}; S.top = Math.max(S.top, o.top); S.days = o.days; S.max = o.voiceMax;
    S.last = Object.fromEntries(o.last.map(m => [m.room, m]));
    D.store.set('lair.comms', { me: S.me, people: S.people, last: S.last });
    S.quietSince = Date.now();
    paint(); if (S.cur) openRoom(S.cur, false);
    else if (window.innerWidth >= 900) openRoom('all', false); // computers: something open beside the list
  } catch (e) { D.$('cm-list').innerHTML = `<p class="empty">${esc(e.offline ? 'No internet connection.' : e.message)}</p>`; return; }
  loop();
}
export function hidden() { shown = false; stop(); } // the page was left (the voice room carries on)
const stop = () => { clearTimeout(timer); timer = 0; };
function loop() { stop(); if (!shown || document.hidden) return; timer = setTimeout(tick, Date.now() - S.quietSince > 120_000 ? 7000 : 3000); }
async function tick() {
  stop(); if (!shown || document.hidden || busy) return loop();
  busy = true;
  try {
    const p = await D.edge(`/chat/poll?after=${S.top}`);
    const changed = JSON.stringify([p.people, p.voice]) !== JSON.stringify([S.people, S.voice]);
    S.people = p.people; if (!voice.on) S.voice = p.voice; // in the room, the room's own list is the fresher one
    if (p.msgs.length) { S.quietSince = Date.now(); p.msgs.forEach(take); }
    if (changed || p.msgs.length) paintList();
    if (changed) paintHead();
  } catch { /* next time */ }
  busy = false; loop();
}
// a message that just arrived (from anyone, me on another device included)
function take(m) {
  S.top = Math.max(S.top, m.id); S.last[m.room] = m;
  const r = room(m.room);
  if (r.loaded && !r.msgs.some(x => x.id === m.id)) { const i = r.msgs.findIndex(x => x.pending && x.text === m.text && m.who === S.me.id); if (i >= 0) r.msgs.splice(i, 1); r.msgs.push(m); }
  if (m.room === S.cur && S.open && !document.hidden) { addBubble(m); seen(m.room, m.id); }
  else if (m.who !== S.me.id) S.unread[m.room] = (S.unread[m.room] || 0) + 1;
}
const seen = (r, id) => { delete S.unread[r]; D.edgeJSON('POST', '/chat/seen', { room: r, id }).catch(() => {}); badge(); };
// Home's button: the count only while this page is open (afterwards Home asks the helper itself); who is in the room also while he sits in it
const badge = () => { if (shown || voice.on) D.onUnread?.(shown ? Object.values(S.unread).reduce((a, n) => a + n, 0) : null, [...new Set(S.voice.map(v => v.name))]); };

// ---------------- the page ----------------
function paint() {
  const v = D.$('view-comms');
  if (!v.querySelector('.cm')) {
    v.querySelector('#cm-body').innerHTML = `<div class="cm"><div class="cm-side"><div class="cm-voice card" id="cm-voice"></div><div class="cm-list card" id="cm-list" role="list"></div><p class="soft cm-note" id="cm-note"></p></div>
      <div class="cm-chat card" id="cm-chat" hidden><div class="cm-head" id="cm-head"></div><div class="cm-msgs" id="cm-msgs" aria-live="polite"></div>
      <form class="cm-write" id="cm-write"><input type="file" id="cm-file" accept="image/*" hidden><button type="button" class="round" id="cm-pic" aria-label="Send a picture" title="Send a picture">${D.icon('image')}</button><textarea id="cm-text" rows="1" maxlength="2000" placeholder="Message" aria-label="Message"></textarea><button class="round accent" id="cm-send" aria-label="Send" title="Send">${D.icon('send')}</button></form></div></div>`;
    const ta = D.$('cm-text');
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(hover: hover)').matches) { e.preventDefault(); send(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });
    D.$('cm-write').addEventListener('submit', (e) => { e.preventDefault(); send(); });
    D.$('cm-pic').addEventListener('click', () => D.$('cm-file').click());
    D.$('cm-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) sendPicture(f); });
  }
  paintList();
}
function paintList() {
  if (!S.me) return;
  paintVoice();
  const rows = [{ room: 'all', name: 'Everyone', group: true }, ...S.people.filter(p => !p.me).map(p => ({ room: dm(p.id), name: p.name, on: p.on }))];
  D.$('cm-list').innerHTML = rows.map(r => {
    const l = S.last[r.room]; const n = S.unread[r.room] || 0;
    const what = l ? `${l.who === S.me.id ? 'You: ' : r.group ? `${l.name}: ` : ''}${l.photo && !l.text ? 'Picture' : l.text}` : r.group ? 'Everyone in Communication' : 'Say hello';
    return `<button class="cm-row${r.room === S.cur ? ' on' : ''}" data-room="${esc(r.room)}" role="listitem"><span class="cm-av${r.group ? ' cm-av-all' : ''}">${r.group ? D.icon('chat') : esc(initials(r.name))}${r.on ? '<i class="cm-on" title="Here now"></i>' : ''}</span>
      <span class="cm-row-text"><span class="cm-row-name">${esc(r.name)}</span><span class="cm-row-last">${esc(what)}</span></span>${l ? `<span class="cm-row-time">${esc(clock(l.at))}</span>` : ''}${n ? `<b class="cm-n">${n > 99 ? '99+' : n}</b>` : ''}</button>`;
  }).join('') + (S.people.length < 2 ? '<p class="empty cm-alone">Nobody else is in Communication yet.' + (S.me.owner ? ' Tick Communication for someone in Settings › People.' : '') + '</p>' : '');
  D.$('cm-note').textContent = `Messages are kept ${S.days} days. There are no notifications: new messages show when The Lair is open.`;
  badge();
}
function paintHead() {
  if (!S.cur) return;
  const on = S.cur !== 'all' && S.people.find(p => p.id === otherOf(S.cur))?.on;
  D.$('cm-head').innerHTML = `<button class="round cm-back" data-cm="back" aria-label="Back to the chats">${D.icon('back')}</button><span class="cm-av${S.cur === 'all' ? ' cm-av-all' : ''}">${S.cur === 'all' ? D.icon('chat') : esc(initials(nameOf(S.cur)))}</span>
    <span class="cm-head-text"><b>${esc(nameOf(S.cur))}</b><span class="soft">${S.cur === 'all' ? esc(S.people.map(p => (p.me ? 'You' : p.name)).join(', ')) : on ? 'Here now' : 'Not here right now'}</span></span>`;
}
async function openRoom(r, focus = true) {
  S.cur = r; S.open = true;
  D.$('view-comms').classList.add('cm-open');
  D.$('cm-chat').hidden = false; paintHead(); paintList();
  const box = D.$('cm-msgs'); const st = room(r);
  if (!st.loaded) {
    box.innerHTML = '<p class="empty">Loading…</p>';
    try { const a = await D.edge(`/chat/room/${encodeURIComponent(r)}`); st.msgs = a.msgs; st.more = a.more; st.loaded = true; }
    catch (e) { if (S.cur === r) box.innerHTML = `<p class="empty">${esc(e.offline ? 'No internet connection.' : e.message)}</p>`; return; }
    if (S.cur !== r) return;
  }
  drawMsgs();
  const top = st.msgs.filter(m => m.id).pop(); if (top && (S.unread[r] || 0) > 0) seen(r, top.id); else if (top) { delete S.unread[r]; badge(); }
  paintList();
  if (focus && window.matchMedia('(hover: hover)').matches) D.$('cm-text').focus();
}
function drawMsgs() {
  const box = D.$('cm-msgs'); const st = room(S.cur); box.innerHTML = '';
  if (st.more) { const b = document.createElement('button'); b.className = 'btn cm-older'; b.dataset.cm = 'older'; b.textContent = 'Earlier messages'; box.appendChild(b); }
  if (!st.msgs.length) box.insertAdjacentHTML('beforeend', `<p class="empty cm-first">${S.cur === 'all' ? 'Nothing said yet. This chat is for everyone in Communication.' : `Nothing said yet. Only you and ${esc(nameOf(S.cur))} can read this chat.`}</p>`);
  let day = ''; let prev = null;
  for (const m of st.msgs) { const d = dayOf(m.at); if (d !== day) { day = d; box.insertAdjacentHTML('beforeend', `<div class="cm-day"><span>${esc(d)}</span></div>`); prev = null; } box.appendChild(bubble(m, prev)); prev = m; }
  box.scrollTop = box.scrollHeight;
}
function bubble(m, prev) {
  const mine = m.who === S.me.id; const el = document.createElement('div');
  const joined = prev && prev.who === m.who && m.at - prev.at < 300_000;
  el.className = `cm-msg${mine ? ' mine' : ''}${joined ? ' joined' : ''}${m.pending ? ' pending' : ''}${m.failed ? ' failed' : ''}`; if (m.id) el.dataset.id = m.id;
  el.innerHTML = `${!mine && S.cur === 'all' && !joined ? `<span class="cm-who">${esc(m.name)}</span>` : ''}<div class="cm-bub">${m.photo ? `<button class="cm-photo" data-cm="photo" data-photo="${esc(m.photo)}" aria-label="Open the picture"></button>` : ''}${m.text ? `<span class="cm-t">${rich(m.text)}</span>` : ''}<span class="cm-at">${m.failed ? 'Not sent. Tap to try again.' : m.pending ? 'Sending…' : esc(clock(m.at))}</span></div>`;
  if (m.photo) picture(m.photo, m.blob).then((u) => { const b = el.querySelector('.cm-photo'); if (b && u) b.innerHTML = `<img src="${u}" alt="Picture" decoding="async">`; });
  if (m.failed) el.addEventListener('click', () => { const st = room(S.cur); st.msgs = st.msgs.filter(x => x !== m); el.remove(); post(S.cur, m.text, m.file); });
  else if (m.id && (mine || S.me.owner)) el.querySelector('.cm-bub').addEventListener('contextmenu', (e) => { e.preventDefault(); removeMsg(m, el); });
  return el;
}
function addBubble(m) {
  const box = D.$('cm-msgs'); const st = room(S.cur);
  box.querySelector('.cm-first')?.remove();
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  const before = st.msgs[st.msgs.indexOf(m) - 1];
  if (!before || dayOf(before.at) !== dayOf(m.at)) box.insertAdjacentHTML('beforeend', `<div class="cm-day"><span>${esc(dayOf(m.at))}</span></div>`);
  box.querySelectorAll('.cm-msg.pending').forEach(p => { if (!st.msgs.some(x => x.pending && x.el === p)) p.remove(); });
  const el = bubble(m, before && dayOf(before.at) === dayOf(m.at) ? before : null); m.el = el; box.appendChild(el);
  if (near || m.who === S.me.id) box.scrollTop = box.scrollHeight;
}
async function picture(id, blob) {
  if (blob) return URL.createObjectURL(blob);
  if (pics.has(id)) return pics.get(id);
  try { const r = await D.authFetch(`${D.EDGE}/chat/photo/${encodeURIComponent(id)}`); if (!r.ok) return ''; const u = URL.createObjectURL(await r.blob()); pics.set(id, u); return u; } catch { return ''; }
}
function removeMsg(m, el) {
  D.actionSheet(m.text ? m.text.slice(0, 60) : 'Picture', [{ label: 'Remove this message', icon: 'x', danger: true, run: async () => {
    try { await D.edge(`/chat/msg/${m.id}`, { method: 'DELETE' }); const st = room(m.room); st.msgs = st.msgs.filter(x => x.id !== m.id); el.remove(); if (S.last[m.room]?.id === m.id) { S.last[m.room] = st.msgs.filter(x => x.id).pop(); if (!S.last[m.room]) delete S.last[m.room]; paintList(); } }
    catch (e) { D.showToast(e.message, 'error'); }
  } }]);
}

// ---------------- sending ----------------
function send() {
  const ta = D.$('cm-text'); const text = ta.value.trim(); if (!text || !S.cur) return;
  ta.value = ''; ta.style.height = 'auto'; post(S.cur, text);
}
async function post(r, text, file) {
  const st = room(r); const m = { room: r, who: S.me.id, name: S.me.name, at: Date.now(), text, pending: true, ...(file ? { photo: 'new', blob: file, file } : {}) };
  st.msgs.push(m); if (S.cur === r) addBubble(m);
  try {
    let photo;
    if (file) { const up = await D.authFetch(`${D.EDGE}/chat/photo?room=${encodeURIComponent(r)}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file }); const j = await up.json().catch(() => ({})); if (!up.ok) throw new Error(j.error || 'The picture could not be sent.'); photo = j.id; pics.set(photo, URL.createObjectURL(file)); }
    const { msg } = await D.edgeJSON('POST', '/chat/send', { room: r, text, photo });
    const i = st.msgs.indexOf(m); if (i >= 0) st.msgs.splice(i, 1);
    if (!st.msgs.some(x => x.id === msg.id)) st.msgs.push(msg);
    S.top = Math.max(S.top, msg.id); S.last[r] = msg; S.quietSince = Date.now();
    if (S.cur === r) { m.el?.remove(); if (!D.$('cm-msgs').querySelector(`[data-id="${msg.id}"]`)) addBubble(msg); }
    paintList(); loop();
  } catch (e) {
    m.pending = false; m.failed = true;
    if (S.cur === r && m.el) { const fresh = bubble(m, null); m.el.replaceWith(fresh); m.el = fresh; }
    D.showToast(e.offline ? 'No internet connection. The message was not sent.' : e.message, 'error');
  }
}
// pictures are made small in the browser first (longest side 1600, about 300 KB), so they are light for everyone
async function sendPicture(file) {
  if (!S.cur) return;
  try {
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) return D.showToast('That file is not a picture this device can read.', 'error');
    let side = 1600; let q = 0.82; let out = null;
    for (let i = 0; i < 5; i++) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      out = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
      if (out && out.size <= 650_000) break;
      side = Math.round(side * 0.75); q -= 0.06;
    }
    if (!out || out.size > 650_000) return D.showToast('That picture is too big to send.', 'error');
    post(S.cur, D.$('cm-text').value.trim(), out); D.$('cm-text').value = '';
  } catch { D.showToast('The picture could not be sent.', 'error'); }
}

// ---------------- clicks ----------------
async function onClick(e) {
  const row = e.target.closest('[data-room]'); if (row) return openRoom(row.dataset.room);
  const b = e.target.closest('[data-cm]'); if (!b) return;
  const what = b.dataset.cm;
  if (what === 'back') { S.open = false; S.cur = window.innerWidth >= 900 ? S.cur : ''; D.$('view-comms').classList.remove('cm-open'); if (window.innerWidth < 900) D.$('cm-chat').hidden = true; paintList(); }
  if (what === 'older') {
    const st = room(S.cur); const first = st.msgs.find(m => m.id); if (!first) return;
    b.disabled = true;
    try { const a = await D.edge(`/chat/room/${encodeURIComponent(S.cur)}?before=${first.id}`); st.msgs = [...a.msgs, ...st.msgs]; st.more = a.more; const box = D.$('cm-msgs'); const h = box.scrollHeight; drawMsgs(); box.scrollTop = box.scrollHeight - h; }
    catch (err) { b.disabled = false; D.showToast(err.message, 'error'); }
  }
  if (what === 'photo') { const u = pics.get(b.dataset.photo) || b.querySelector('img')?.src; if (u) window.open(u, '_blank', 'noopener'); }
  if (what === 'join') voice.join();
  if (what === 'watch') { const p = S.voice.find(x => x.watch?.id === b.dataset.w); if (p) D.watchJoin?.(p.watch); }
  if (what === 'leave') voice.leave();
  if (what === 'mute') voice.mute();
  if (what === 'pttmode') voice.setPtt(b.checked);
}

// ---------------- the voice room ----------------
function paintVoice() {
  const box = D.$('cm-voice'); if (!box) return;
  const list = S.voice; const inIt = voice.on;
  box.innerHTML = `<div class="cm-v-head"><span class="cm-v-ic${list.length ? ' live' : ''}">${D.icon('mic')}</span><span class="cm-v-text"><b>Lounge</b><span class="soft">${list.length ? `${list.length} in the Lounge` : 'Nobody is in the Lounge'}</span></span>
    ${inIt ? `${voice.ptt ? `<button class="btn cm-v-ptt${voice.holding ? ' held' : ''}" data-cm="ptt" data-ptt aria-label="Hold to talk" title="Hold to talk, let go to stop">${D.icon('mic')}<span>Hold to talk</span></button>` : `<button class="round cm-v-mute${voice.muted ? ' off' : ''}" data-cm="mute" aria-label="${voice.muted ? 'Switch your microphone on' : 'Mute your microphone'}" title="${voice.muted ? 'Your microphone is off' : 'Mute'}">${D.icon(voice.muted ? 'micoff' : 'mic')}</button>`}<button class="btn cm-v-leave" data-cm="leave">Leave</button>`
    : `<button class="btn btn-primary cm-v-join" data-cm="join"${list.length >= S.max || voice.joining ? ' disabled' : ''}>${voice.joining ? 'Joining…' : list.length >= S.max ? 'Full' : 'Join'}</button>`}</div>
    ${list.length ? `<div class="cm-v-people">${list.map(p => `<span class="cm-v-p${p.muted ? ' muted' : ''}" data-peer="${esc(p.peer)}"><span class="cm-av">${esc(initials(p.name))}</span><span class="cm-v-name">${esc(p.peer === voice.peer ? 'You' : p.name)}</span>${p.muted ? D.icon('micoff') : ''}</span>`).join('')}</div>` : ''}
    ${watching(list)}
    <label class="cm-v-mode"><input type="checkbox" data-cm="pttmode"${voice.ptt ? ' checked' : ''}> <span><b>Walkie-talkie</b> <span class="soft">hold a button to talk, let go to stop</span></span></label>
    ${inIt ? `<p class="soft cm-v-note">${esc(voice.note || (voice.ptt ? 'Hold to talk here or on the Lounge strip. Keep The Lair open on screen: a locked phone usually cuts the sound.' : voice.muted ? 'You are in, with your microphone off. Tap the microphone to talk.' : 'You are in. Keep The Lair open on screen: a locked phone usually cuts the sound.'))}</p>` : ''}`;
  voice.ring();
}
// what the people in the Lounge are watching, one line per video, with Join for someone who may open Watchables
function watching(list) {
  const groups = new Map();
  for (const p of list) { if (!p.watch?.title) continue; const k = p.watch.id || p.watch.title; const g = groups.get(k) || { w: p.watch, names: [], me: false }; if (p.peer === voice.peer) g.me = true; else g.names.push(p.name); groups.set(k, g); }
  const rows = [...groups.values()].filter(g => g.names.length).map(g => `<div class="cm-v-w">${D.icon('film')}<span class="cm-v-wt"><b>${esc(g.names.join(', '))}</b> ${g.names.length > 1 ? 'are' : 'is'} watching <b>${esc(g.w.title)}</b></span>${g.me ? '<span class="soft cm-v-wy">You too</span>' : g.w.id && D.canWatch?.() ? `<button class="btn cm-v-wj" data-cm="watch" data-w="${esc(g.w.id)}">Join</button>` : ''}</div>`);
  return rows.length ? `<div class="cm-v-watch">${rows.join('')}</div>` : '';
}
const voice = {
  on: false, joining: false, muted: false, peer: '', servers: null, stream: null, pcs: new Map(), timer: 0, fastUntil: 0, note: '', ctx: null, meters: new Map(), meterTimer: 0, ice: new Map(), iceTimer: 0, watch: null, offer: null, seen: new Set(), offerTimer: 0, ducked: null, holding: false,
  async join(opts = {}) {
    if (this.on || this.joining) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return D.showToast('This browser cannot do voice.', 'error');
    this.joining = true; paintVoice();
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* no rings then */ } // made inside the tap, or the browser keeps it asleep
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); }
    catch (e) { this.joining = false; try { this.ctx?.close(); } catch { /* gone */ } this.ctx = null; paintVoice(); return D.showToast(e.name === 'NotAllowedError' ? 'The microphone was not allowed. Allow it for this site, then tap Join again.' : 'No microphone was found on this device.', 'error'); }
    this.peer = `v${D.newId().slice(0, 20)}`; this.muted = !!opts.muted || this.ptt; this.note = ''; this.holding = false;
    this.stream.getAudioTracks().forEach(t => { t.enabled = !this.muted; });
    try { const r = await D.edge('/voice/ice'); this.servers = r.servers?.length ? r.servers : ICE; } catch { this.servers = ICE; }
    try {
      const { peers } = await D.edgeJSON('POST', '/voice/join', { peer: this.peer, muted: this.muted });
      this.on = true; this.joining = false; S.voice = peers; this.fastUntil = Date.now() + 20_000;
      this.ctx?.resume?.().catch(() => {}); this.meter(this.peer, this.stream);
      for (const p of peers) if (p.peer !== this.peer) this.call(p.peer, true); // the newcomer rings everyone already there
      this.meterTimer = setInterval(() => this.ring(), 250);
      this.offers(peers); if (this.watch) this.tellWatch();
      paintVoice(); this.pill(); this.loop();
      try { D.onVoice?.(true); } catch { /* the page's own business */ }
    } catch (e) { this.stop(); paintVoice(); D.showToast(e.message, 'error'); }
  },
  loop() { clearTimeout(this.timer); if (this.on) this.timer = setTimeout(() => this.poll(), Date.now() < this.fastUntil ? 1000 : 3000); },
  async poll() {
    if (!this.on) return;
    try {
      const r = await D.edge(`/voice/poll?peer=${this.peer}&muted=${this.muted ? 1 : 0}`);
      const before = JSON.stringify(S.voice); S.voice = r.peers;
      const here = new Set(r.peers.map(p => p.peer));
      for (const id of [...this.pcs.keys()]) if (!here.has(id)) this.drop(id);
      for (const s of r.sig) { this.fastUntil = Date.now() + 8000; await this.heard(s.from, JSON.parse(s.data)).catch(() => {}); }
      this.offers(r.peers);
      if (before !== JSON.stringify(S.voice)) { this.fastUntil = Date.now() + 12_000; paintVoice(); this.pill(); badge(); }
      this.fails = 0;
    } catch (e) {
      if (e.status === 409 || e.status === 403) { this.stop(); paintVoice(); D.showToast('You were away too long and left the Lounge. Tap Join to come back.'); return; }
      if ((this.fails = (this.fails || 0) + 1) > 12) { this.stop(); paintVoice(); D.showToast('The connection was lost. You left the Lounge.', 'error'); return; }
    }
    this.loop();
  },
  // what this device is watching (js/lair.js says so): { id, path, title } or null. Told to the helper only while in the Lounge.
  setWatch(w) { const was = JSON.stringify(this.watch); this.watch = w || null; if (this.on && was !== JSON.stringify(this.watch)) { this.tellWatch(); this.pill(); paintVoice(); } },
  tellWatch() { D.edgeJSON('POST', '/voice/watch', { peer: this.peer, watch: this.watch }).then(() => { this.fastUntil = Date.now() + 3000; }).catch(() => {}); },
  // someone else started a video this device is not on: the strip offers it once, for 15 seconds
  offers(peers) {
    for (const p of peers) {
      if (p.peer === this.peer || !p.watch?.id || p.watch.id === this.watch?.id || this.seen.has(p.peer + p.watch.id)) continue;
      this.seen.add(p.peer + p.watch.id);
      if (!D.canWatch?.()) continue;
      this.offer = { ...p.watch, name: p.name, until: Date.now() + 15_000 };
      clearTimeout(this.offerTimer); this.offerTimer = setTimeout(() => this.pill(), 15_200); this.pill();
    }
  },
  // the film goes quieter while someone else talks, and comes back after
  duck(loud) {
    if (loud && !this.ducked) { const v = document.getElementById('video-el'); if (!v || v.paused || v.muted || v.volume < 0.1) return; this.ducked = { v, was: v.volume, to: Math.round(v.volume * 35) / 100 }; v.volume = this.ducked.to; }
    else if (!loud && this.ducked) { const d = this.ducked; this.ducked = null; if (Math.abs(d.v.volume - d.to) < 0.02) d.v.volume = d.was; } // he moved the volume himself meanwhile: leave it
  },
  sig(to, data) { return D.edgeJSON('POST', '/voice/sig', { peer: this.peer, to, data }).catch(() => {}); },
  call(id, offer) {
    this.drop(id);
    const pc = new RTCPeerConnection({ iceServers: this.servers || ICE }); this.pcs.set(id, pc);
    this.stream.getTracks().forEach(t => pc.addTrack(t, this.stream));
    pc.onicecandidate = (e) => { if (!e.candidate) return; const q = this.ice.get(id) || []; q.push(e.candidate.toJSON()); this.ice.set(id, q); clearTimeout(this.iceTimer); this.iceTimer = setTimeout(() => { for (const [to, list] of this.ice) this.sig(to, { ice: list }); this.ice.clear(); }, 300); };
    pc.ontrack = (e) => {
      let a = document.getElementById(`cm-a-${id}`);
      if (!a) { a = document.createElement('audio'); a.id = `cm-a-${id}`; a.autoplay = true; a.setAttribute('playsinline', ''); document.body.appendChild(a); }
      a.srcObject = e.streams[0]; a.play().catch(() => { this.note = 'Tap anywhere to hear the others.'; paintVoice(); document.addEventListener('click', () => { a.play().catch(() => {}); this.note = ''; paintVoice(); }, { once: true }); });
      this.meter(id, e.streams[0]);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && this.pcs.get(id) === pc) { // try once more; the device with the later id rings
        if (this.peer > id) this.call(id, true); else this.drop(id);
        this.fastUntil = Date.now() + 15_000;
      }
    };
    if (offer) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.sig(id, { sdp: pc.localDescription })).catch(() => {});
    return pc;
  },
  async heard(from, d) {
    if (!d) return;
    let pc = this.pcs.get(from);
    if (d.sdp?.type === 'offer') { pc = this.call(from, false); await pc.setRemoteDescription(d.sdp); await pc.setLocalDescription(await pc.createAnswer()); await this.sig(from, { sdp: pc.localDescription }); for (const c of pc._early || []) await pc.addIceCandidate(c).catch(() => {}); return; }
    if (!pc) return;
    if (d.sdp?.type === 'answer') { if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(d.sdp); for (const c of pc._early || []) await pc.addIceCandidate(c).catch(() => {}); pc._early = []; }
    if (d.ice) for (const c of d.ice) { if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else (pc._early ||= []).push(c); }
  },
  drop(id) { const pc = this.pcs.get(id); if (pc) { try { pc.close(); } catch { /* gone */ } this.pcs.delete(id); } document.getElementById(`cm-a-${id}`)?.remove(); this.meters.delete(id); },
  // who is talking: a small listener on each sound, read four times a second while in the room
  meter(id, stream) { if (!this.ctx) return; try { const an = this.ctx.createAnalyser(); an.fftSize = 256; this.ctx.createMediaStreamSource(stream).connect(an); this.meters.set(id, { an, buf: new Uint8Array(an.frequencyBinCount) }); } catch { /* no ring for this one */ } },
  ring() {
    if (!this.on) return;
    let others = false;
    for (const [id, m] of this.meters) {
      m.an.getByteFrequencyData(m.buf); let sum = 0; let peak = 0; for (let i = 2; i < 40; i++) { sum += m.buf[i]; if (m.buf[i] > peak) peak = m.buf[i]; }
      if (sum / 38 > 28 || peak > 120) m.until = Date.now() + 900; // the ring stays a moment, so it does not flicker between words
      const loud = Date.now() < (m.until || 0) && !(id === this.peer && this.muted);
      document.querySelectorAll(`[data-peer="${id}"]`).forEach(el => el.classList.toggle('talking', loud));
      if (loud && id !== this.peer) others = true;
    }
    this.duck(others);
  },
  setMuted(m) { this.muted = m; this.stream?.getAudioTracks().forEach(t => { t.enabled = !m; }); const me = S.voice.find(p => p.peer === this.peer); if (me) me.muted = m; },
  mute() { if (!this.on) return; this.ctx?.resume?.().catch(() => {}); this.setMuted(!this.muted); this.fastUntil = Date.now() + 3000; paintVoice(); this.pill(); if (!this.muted) this.hint(); },
  hint() { const v = document.getElementById('video-el'); if (v && !v.paused && !D.store.get('lair.lounge.hint')) { D.store.set('lair.lounge.hint', 1); D.showToast('Headphones keep the film from echoing to the others.'); } }, // said once per device
  // walkie-talkie: kept per device; with it on the microphone is off except while a talk button is held
  get ptt() { return D.store.get('lair.lounge.ptt') === 1; },
  setPtt(on) {
    D.store.set('lair.lounge.ptt', on ? 1 : 0); this.holding = false;
    if (this.on) { this.setMuted(true); this.fastUntil = Date.now() + 3000; }
    paintVoice(); this.pill();
  },
  press() {
    if (!this.on || !this.ptt || this.holding) return;
    this.holding = true; this.ctx?.resume?.().catch(() => {}); this.setMuted(false); this.held(); this.chirp(true);
    try { navigator.vibrate?.(12); } catch { /* no buzz here */ }
    this.hint();
  },
  release() { if (!this.holding) return; this.holding = false; this.setMuted(true); this.held(); this.chirp(false); },
  held() { document.querySelectorAll('[data-ptt]').forEach(b => b.classList.toggle('held', this.holding)); },
  // a short soft click like a radio, heard on this device only (it never goes into the microphone's sound)
  chirp(down) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    try { const o = c.createOscillator(); const g = c.createGain(); const t = c.currentTime; o.frequency.value = down ? 1150 : 760; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.08); } catch { /* silent then */ }
  },
  stop() {
    const was = this.on; this.holding = false; this.duck(false); clearTimeout(this.offerTimer); this.offer = null; this.seen.clear();
    clearTimeout(this.timer); clearInterval(this.meterTimer); clearTimeout(this.iceTimer); this.ice.clear();
    for (const id of [...this.pcs.keys()]) this.drop(id);
    try { this.stream?.getTracks().forEach(t => t.stop()); } catch { /* gone */ } this.stream = null;
    try { this.ctx?.close(); } catch { /* gone */ } this.ctx = null; this.meters.clear();
    S.voice = S.voice.filter(p => p.peer !== this.peer);
    this.on = false; this.joining = false; this.note = ''; this.pill(); badge();
    if (was) { try { D.onVoice?.(false); } catch { /* the page's own business */ } }
  },
  leave(closing) {
    if (!this.on) return; const peer = this.peer; this.stop();
    try { D.authFetch(`${D.EDGE}/voice/leave`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ peer }) }).catch(() => {}); } catch { /* the room forgets him in 12 seconds anyway */ }
    if (!closing) paintVoice();
  },
  // a small strip while he is in the room, on every page of The Lair
  pill() {
    let el = document.getElementById('vr-pill');
    if (!this.on) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'vr-pill'; el.className = 'tg-pill vr-pill';
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-vr]'); if (!b) return D.openView('comms'); if (b.dataset.vr === 'ptt') return; if (b.dataset.vr === 'mute') this.mute(); else if (b.dataset.vr === 'watch') { const o = this.offer; this.offer = null; this.pill(); if (o) D.watchJoin?.(o); } else { this.leave(); } });
      document.body.appendChild(el);
    }
    const n = S.voice.length;
    let o = this.offer; if (o && (Date.now() > o.until || o.id === this.watch?.id || !S.voice.some(p => p.watch?.id === o.id))) o = this.offer = null;
    el.innerHTML = `<i class="tg-dot"></i><span class="tg-text">${o ? `${esc(o.name)} is watching ${esc(o.title)}` : `Lounge · ${n > 1 ? `${n} here` : 'only you'}`}</span>${o ? '<button class="tg-btn tg-join" data-vr="watch">Join</button>' : ''}${this.ptt ? `<button class="tg-btn tg-ptt${this.holding ? ' held' : ''}" data-vr="ptt" data-ptt aria-label="Hold to talk" title="Hold to talk, let go to stop">${D.icon('mic')}<span>Talk</span></button>` : `<button class="tg-btn${this.muted ? ' off' : ''}" data-vr="mute" aria-label="${this.muted ? 'Switch your microphone on' : 'Mute'}" title="${this.muted ? 'Your microphone is off' : 'Mute'}">${D.icon(this.muted ? 'micoff' : 'mic')}</button>`}<button class="tg-btn" data-vr="leave" aria-label="Leave the Lounge" title="Leave">${D.icon('x')}</button>`;
  },
};
export const inVoice = () => voice.on;
export const leaveVoice = () => voice.leave();
export const joinVoice = (opts) => voice.join(opts); // { muted: true } from the video player
export const setWatch = (w) => voice.setWatch(w);
