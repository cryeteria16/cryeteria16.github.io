// Communication (15 Dec 2026).
// For the owner and the people the owner ticked Communication for (Settings › People). Everything is kept by the
// always-on helper (lair-edge /chat/*, /voice/*), so it works with the owner's PC off.
//   Chat: one chat with everyone, and one with each person. Words, links and pictures; kept 30 days.
//   Voice room: one room. Join and you are in; the others see who is sitting there. The sound goes straight
//   between the devices (WebRTC); the helper only passes the connection notes along.
// The Lounge (16 Dec 2026
// ): the voice room is called the Lounge everywhere the owner sees it. The video player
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
// The last messages of each chat are kept on the device (2 Jan 2027), so a chat opens at once and the helper's answer comes
// in behind. Thirty a chat, eight chats, forgotten on Lock ('lair.comms.msgs' in lair.js forgetDevice).
const KEEP = 'lair.comms.msgs'; let keepT = 0;
function keepMsgs() {
  clearTimeout(keepT); keepT = setTimeout(() => {
    if (!S.me) return; const was = D.store.get(KEEP); const rooms = was?.me === S.me.id ? { ...was.rooms } : {};
    for (const [r, st] of S.rooms) if (st.loaded) rooms[r] = { at: st.msgs.at(-1)?.at || 0, msgs: st.msgs.filter((m) => m.id).slice(-30).map(({ el, ...m }) => m) };
    const next = { me: S.me.id, rooms: Object.fromEntries(Object.entries(rooms).sort((a, b) => b[1].at - a[1].at).slice(0, 8)) };
    if (JSON.stringify(next).length < 250_000) D.store.set(KEEP, next); else D.store.del?.(KEEP);
  }, 700);
}
const lastMsgs = (r) => { const k = D.store.get(KEEP); const l = k && k.me === S.me?.id ? k.rooms?.[r]?.msgs : null; return Array.isArray(l) ? l.filter((m) => m && m.at > Date.now() - S.days * 864e5) : []; };
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
const dayOf = (ms) => { const d = new Date(ms); const t = new Date(); const y = new Date(Date.now() - 864e5); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }); };
const initials = (n) => String(n || '?').trim().slice(0, 1).toUpperCase();
// links become clickable (http and https only); everything else stays plain text
const rich = (t) => esc(t).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

export function init(deps) {
  D = deps;
  const v = D.$('view-comms');
  v.addEventListener('click', onClick);
  v.addEventListener('input', (e) => { const r = e.target.closest?.('[data-vol]'); if (r) voice.setVol(r.dataset.vol, Number(r.value), r); });
  v.addEventListener('change', (e) => { if (e.target.closest?.('[data-vol]') && voice.later) { voice.later = false; paintVoice(); } });
  v.addEventListener('submit', (e) => { const fm = e.target.closest?.('.cm-v-ytf'); if (!fm) return; e.preventDefault(); voice.ytGo(fm.querySelector('input').value); });
  document.addEventListener('visibilitychange', () => { if (shown) { if (document.hidden) stop(); else { tick(); } } });
  window.addEventListener('pagehide', () => voice.leave(true));
  // walkie-talkie (17 Dec 2026): any button marked data-ptt (the Lounge box, the strip) talks while held.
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
  if (!S.me && had?.me) { S.me = had.me; S.people = had.people || []; S.last = had.last || {}; S.days = had.days || S.days; }
  paint();
  try {
    const o = await D.edge('/chat/open');
    S.me = o.me; S.people = o.people; S.voice = o.voice; S.unread = o.unread || {};
    if (o.top > S.top) for (const r of S.rooms.values()) r.loaded = false; // something was written while this page was closed: the chats are read again
    S.top = Math.max(S.top, o.top); S.days = o.days; S.max = o.voiceMax;
    S.last = Object.fromEntries(o.last.map(m => [m.room, m]));
    D.store.set('lair.comms', { me: S.me, people: S.people, last: S.last, days: S.days });
    S.quietSince = Date.now();
    paint(); if (S.cur) openRoom(S.cur, false);
    else if (window.innerWidth >= 900) openRoom('all', false); // computers: something open beside the list
  } catch (e) { // what was there last time stays on the page; asked again in a moment
    if (!S.me) { D.$('cm-list').innerHTML = D.failHtml(e); return; }
    D.$('cm-note').textContent = e.offline ? 'No internet connection. This is how it was last time.' : e.message; stop(); timer = setTimeout(() => { if (shown && !document.hidden) show(); }, 8000); return;
  }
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
  if ((r.loaded || r.msgs.length) && !r.msgs.some(x => x.id === m.id)) { const i = r.msgs.findIndex(x => x.pending && x.text === m.text && m.who === S.me.id); if (i >= 0) { const [p] = r.msgs.splice(i, 1); swap(p, m); } r.msgs.push(m); keepMsgs(); }
  if (m.room === S.cur && S.open && !document.hidden) { if (!m.el?.isConnected) addBubble(m); seen(m.room, m.id); }
  else if (m.who !== S.me.id) S.unread[m.room] = (S.unread[m.room] || 0) + 1;
}
const seen = (r, id) => { delete S.unread[r]; D.edgeJSON('POST', '/chat/seen', { room: r, id }).catch(() => {}); badge(); };
// Home's button: the count only while this page is open (afterwards Home asks the helper itself); who is in the room also while the owner sits in it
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
    ta.addEventListener('input', () => { if (S.cur) window.lairDraft?.set(`chat:${S.cur}`, ta.value); ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });
    D.$('cm-write').addEventListener('submit', (e) => { e.preventDefault(); send(); });
    D.$('cm-write').addEventListener('mousedown', (e) => { if (e.target.closest('#cm-send')) e.preventDefault(); }); // sending leaves the phone's keyboard up
    D.$('cm-pic').addEventListener('click', () => D.$('cm-file').click());
    window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit); window.addEventListener('resize', fit);
    ta.addEventListener('focus', fitSoon); ta.addEventListener('blur', () => { fitSoon(); setTimeout(mend, 180); setTimeout(mend, 700); });
    D.$('cm-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) sendPicture(f); });
  }
  paintList();
}
// On a phone an open chat is the whole screen and ends where the keyboard begins; the newest message stays in sight.
// An iPhone can leave a Home Screen app about 59 px too short once the keyboard has been up, and report it as moved
// (WebKit 300523, 301857): so its numbers count only while typing, and mend() makes it measure the page again after.
const tall = {}; // the most this screen has shown, per width
const APP = navigator.standalone === true;
const chatUp = () => window.innerWidth < 900 && D.$('view-comms').matches('.active.cm-open');
function fit() {
  tall[window.innerWidth] = Math.max(tall[window.innerWidth] || 0, window.innerHeight);
  const c = D.$('cm-chat'); if (!c || !chatUp()) return;
  const v = window.visualViewport; if (v && v.scale > 1.02) return; // looked at closer with two fingers
  const box = D.$('cm-msgs'); const low = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const full = tall[window.innerWidth]; const h = Math.round(v ? v.height : window.innerHeight);
  const up = document.activeElement === D.$('cm-text') && full - h > 120;
  if (up) { c.style.setProperty('--cm-h', `${h}px`); c.style.setProperty('--cm-y', `${Math.round(v ? v.offsetTop : 0)}px`); }
  else { c.style.removeProperty('--cm-h'); c.style.removeProperty('--cm-y'); }
  c.classList.toggle('typing', up); c.classList.toggle('short', APP && !up && full - window.innerHeight > 20);
  if (low) box.scrollTop = box.scrollHeight;
}
let fits = [];
const fitSoon = () => { fits.forEach(clearTimeout); fits = [0, 60, 160, 320, 520, 850].map((ms) => setTimeout(fit, ms)); }; // the phone does not always tell when its keyboard has settled
function mend() {
  if (!APP || !chatUp() || document.activeElement === D.$('cm-text') || (tall[window.innerWidth] || 0) - window.innerHeight <= 4) return;
  const m = D.$('main'); const box = D.$('cm-msgs'); const at = box.scrollTop; const low = box.scrollHeight - at - box.clientHeight < 60;
  m.style.display = 'none'; void m.offsetHeight; m.style.display = ''; void m.offsetHeight;
  window.scrollTo(0, 0); box.scrollTop = low ? box.scrollHeight : at; fitSoon();
}
function paintList() {
  if (!D.$('cm-list')) return; // a message sent from the Send page, with Chat not opened yet
  if (!S.me) { D.$('cm-list').innerHTML = D.shape('rows'); return; }
  paintVoice();
  const rows = [{ room: 'all', name: 'Everyone', group: true }, ...S.people.filter(p => !p.me).map(p => ({ room: dm(p.id), name: p.name, on: p.on }))];
  D.$('cm-list').innerHTML = rows.map(r => {
    const l = S.last[r.room]; const n = S.unread[r.room] || 0;
    const what = l ? `${l.who === S.me.id ? 'You: ' : r.group ? `${l.name}: ` : ''}${l.photo && !l.text ? 'Picture' : l.text}` : r.group ? 'Everyone in Communication' : 'Say hello';
    return `<button class="cm-row${r.room === S.cur ? ' on' : ''}" data-room="${esc(r.room)}" role="listitem"><span class="cm-av${r.group ? ' cm-av-all' : ''}">${r.group ? D.icon('chat') : esc(initials(r.name))}${r.on ? '<i class="cm-on" title="Here now"></i>' : ''}</span>
      <span class="cm-row-text"><span class="cm-row-name">${esc(r.name)}</span><span class="cm-row-last">${esc(what)}</span></span>${l ? `<span class="cm-row-time">${esc(clock(l.at))}</span>` : ''}${n ? `<b class="cm-n">${n > 99 ? '99+' : n}</b>` : ''}</button>`;
  }).join('') + (S.people.length < 2 ? '<p class="empty cm-alone">Nobody else is in Communication yet.' + (S.me.owner ? ' Tick Communication for someone in Settings › People.' : '') + '</p>' : '');
  D.arriveIn(D.$('cm-list'), 'chats', '.cm-row', 14);
  D.$('cm-note').textContent = `Messages are kept ${S.days} days. New messages show when The Lair is open.`;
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
  { const ta = D.$('cm-text'); if (ta) { ta.value = window.lairDraft?.get(`chat:${r}`) || ''; ta.style.height = 'auto'; if (ta.value) requestAnimationFrame(() => { ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; }); } } // what was half typed in this chat
  D.$('view-comms').classList.add('cm-open');
  D.$('cm-chat').hidden = false; fit(); setTimeout(mend, 60); paintHead(); paintList();
  const box = D.$('cm-msgs'); const st = room(r);
  let same = false;
  if (!st.loaded) {
    if (!st.msgs.length) st.msgs = lastMsgs(r);
    const had = st.msgs.length > 0; const sig = () => st.msgs.map((m) => `${m.id || m.at}|${m.text}|${m.photo || ''}`).join('\n'); const was = had ? sig() : ''; const from = Math.max(S.top, 0, ...st.msgs.map((m) => m.id || 0));
    if (had) { st.more = false; if (focus || !box.querySelector('.cm-msg')) { drawMsgs(); D.arriveIn(box, `room|${r}`, '.cm-msg', 12, true); } } else box.innerHTML = D.shape('chat');
    try { // what was said or sent while the answer was on its way is kept behind it
      const a = await D.edge(`/chat/room/${encodeURIComponent(r)}`); const ids = new Set(a.msgs.map((m) => m.id));
      st.msgs = [...a.msgs, ...st.msgs.filter((m) => !ids.has(m.id) && (m.pending || m.failed || m.id > from))]; st.more = a.more; st.loaded = true; same = had && !a.more && was === sig(); keepMsgs();
    } catch (e) { if (had) return; if (S.cur === r) box.innerHTML = `<p class="empty">${esc(e.offline ? 'No internet connection.' : e.message)}</p>`; return; }
    if (S.cur !== r) return;
  }
  if (!same) { drawMsgs(); D.arriveIn(box, `room|${r}`, '.cm-msg', 12, true); }
  const top = st.msgs.filter(m => m.id).pop(); if (top && (S.unread[r] || 0) > 0) seen(r, top.id); else if (top) { delete S.unread[r]; badge(); }
  paintList();
  if (focus && window.matchMedia('(hover: hover)').matches) D.$('cm-text').focus();
}
function drawMsgs() {
  const box = D.$('cm-msgs'); const st = room(S.cur); box.innerHTML = '';
  if (st.more) { const b = document.createElement('button'); b.className = 'btn cm-older'; b.dataset.cm = 'older'; b.textContent = 'Earlier messages'; box.appendChild(b); }
  if (!st.msgs.length) box.insertAdjacentHTML('beforeend', `<p class="empty cm-first">${S.cur === 'all' ? 'Nothing said yet. This chat is for everyone in Communication.' : `Nothing said yet. Only you and ${esc(nameOf(S.cur))} can read this chat.`}</p>`);
  let day = ''; let prev = null;
  for (const m of st.msgs) { const d = dayOf(m.at); if (d !== day) { day = d; box.insertAdjacentHTML('beforeend', `<div class="cm-day"><span>${esc(d)}</span></div>`); prev = null; } const el = bubble(m, prev); if (m.pending || m.failed) m.el = el; box.appendChild(el); prev = m; }
  box.scrollTop = box.scrollHeight;
}
// A picture's place is held before it arrives, so the chat does not jump: 4 by 3 the first time, its own shape after
// that (kept on the device, the last 300).
let picAr = {}; try { picAr = JSON.parse(localStorage.getItem('lair.chat.ar') || '{}') || {}; } catch { picAr = {}; }
function arKeep(id, img) {
  if (!img.naturalWidth || !img.naturalHeight) return;
  picAr[id] = Math.min(1.8, Math.max(0.6, img.naturalWidth / img.naturalHeight)).toFixed(2);
  const k = Object.keys(picAr); if (k.length > 300) for (const x of k.slice(0, k.length - 300)) delete picAr[x];
  try { localStorage.setItem('lair.chat.ar', JSON.stringify(picAr)); } catch { /* full */ }
}
function bubble(m, prev) {
  const mine = m.who === S.me.id; const el = document.createElement('div');
  const joined = prev && prev.who === m.who && m.at - prev.at < 300_000;
  el.className = `cm-msg${mine ? ' mine' : ''}${joined ? ' joined' : ''}${m.pending ? ' pending' : ''}${m.failed ? ' failed' : ''}`; if (m.id) el.dataset.id = m.id;
  el.innerHTML = `${!mine && S.cur === 'all' && !joined ? `<span class="cm-who">${esc(m.name)}</span>` : ''}<div class="cm-bub">${m.photo ? `<button class="cm-photo" data-cm="photo" data-photo="${esc(m.photo)}" aria-label="Open the picture"${picAr[m.photo] ? ` style="aspect-ratio:${picAr[m.photo]}"` : ''}></button>` : ''}${m.text ? `<span class="cm-t">${rich(m.text)}</span>` : ''}<span class="cm-at">${m.failed ? 'Not sent. Tap to try again.' : m.pending ? 'Sending…' : esc(clock(m.at))}</span></div>`;
  if (m.photo) picture(m.photo, m.blob).then((u) => { const b = el.querySelector('.cm-photo'); if (b && u) { b.innerHTML = `<img src="${u}" alt="Picture" decoding="async">`; if (!picAr[m.photo]) b.firstChild.addEventListener('load', (e) => arKeep(m.photo, e.target)); } });
  if (m.failed) el.addEventListener('click', () => { const st = room(S.cur); st.msgs = st.msgs.filter(x => x !== m); el.remove(); post(S.cur, m.text, m.file); });
  else if (m.id && (mine || S.me.owner)) el.querySelector('.cm-bub').addEventListener('contextmenu', (e) => { e.preventDefault(); removeMsg(m, el); });
  return el;
}
// In Horizon a message flies from the typing box to its place, the ones above make room, and one from someone else rises in.
const lively = () => document.documentElement.hasAttribute('data-velvet') && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const SOFT = 'cubic-bezier(.22, 1.12, .36, 1)';
function fly(m, el, from) {
  const bub = el.querySelector('.cm-bub'); const to = bub.getBoundingClientRect(); if (!to.width || to.height > innerHeight * 0.45) return false;
  const g = document.createElement('div'); g.className = 'cm-fly cm-msg mine'; g.setAttribute('aria-hidden', 'true');
  Object.assign(g.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px` });
  const inner = document.createElement('div'); const copy = bub.cloneNode(true); inner.append(copy); g.append(inner); document.body.append(g);
  const look = getComputedStyle(copy); const t = { duration: 400, fill: 'both' };
  m.fly = { el }; el.style.visibility = 'hidden';
  copy.animate([{ backgroundColor: 'transparent', color: from.ink }, { backgroundColor: look.backgroundColor, color: look.color, offset: 0.45 }, { backgroundColor: look.backgroundColor, color: look.color }], t);
  copy.querySelector('.cm-at')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, {}], t);
  g.animate([{ transform: `translateX(${from.x - to.left - 13}px)` }, { transform: 'none' }], { ...t, easing: 'cubic-bezier(.3, .1, .2, 1)' });
  const up = inner.animate([{ transform: `translateY(${from.y - to.top - 8}px)` }, { transform: 'none' }], { ...t, easing: SOFT });
  const land = () => { g.remove(); if (!m.fly) return; m.fly.el.style.visibility = ''; m.fly = null; window.lairHaptic?.('tap'); };
  up.onfinish = land; up.oncancel = land; return true;
}
// the message as the helper keeps it takes the place of the one on its way, without a jump
function swap(p, m) {
  if (!p?.el?.isConnected || S.cur !== m.room) return false;
  const el = bubble(m, null); el.classList.toggle('joined', p.el.classList.contains('joined')); if (p.fly) { el.style.visibility = 'hidden'; p.fly.el = el; }
  p.el.replaceWith(el); m.el = el; return true;
}
function addBubble(m, from) {
  const box = D.$('cm-msgs'); const st = room(S.cur); const live = lively();
  const olds = live ? [...box.children].slice(-16).map((x) => [x, x.getBoundingClientRect().top]) : [];
  box.querySelector('.cm-first')?.remove();
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  const before = st.msgs[st.msgs.indexOf(m) - 1];
  if (!before || dayOf(before.at) !== dayOf(m.at)) box.insertAdjacentHTML('beforeend', `<div class="cm-day"><span>${esc(dayOf(m.at))}</span></div>`);
  box.querySelectorAll('.cm-msg.pending').forEach(p => { if (!st.msgs.some(x => x.pending && x.el === p)) p.remove(); });
  const el = bubble(m, before && dayOf(before.at) === dayOf(m.at) ? before : null); m.el = el; box.appendChild(el);
  if (near || m.who === S.me.id) box.scrollTop = box.scrollHeight;
  if (!live) return;
  for (const [x, y] of olds) { const d = x.isConnected ? y - x.getBoundingClientRect().top : 0; if (Math.abs(d) > 1 && Math.abs(d) < 600) x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 400, easing: SOFT }); }
  if ((from && fly(m, el, from)) || !(near || m.who === S.me.id)) return;
  el.style.transformOrigin = m.who === S.me.id ? '100% 100%' : '0 100%'; el.animate([{ opacity: 0, transform: 'translateY(14px) scale(.94)' }, { opacity: 1, offset: 0.5 }, { transform: 'none' }], { duration: 400, easing: SOFT });
}
async function picture(id, blob) {
  if (blob) return URL.createObjectURL(blob);
  if (pics.has(id)) return pics.get(id);
  try { const r = await D.authFetch(`${D.EDGE}/chat/photo/${encodeURIComponent(id)}`); if (!r.ok) return ''; const u = URL.createObjectURL(await r.blob()); pics.set(id, u); return u; } catch { return ''; }
}
function removeMsg(m, el) {
  D.actionSheet(m.text ? m.text.slice(0, 60) : 'Picture', [{ label: 'Remove this message', icon: 'x', danger: true, run: async () => {
    try { await D.edge(`/chat/msg/${m.id}`, { method: 'DELETE' }); const st = room(m.room); st.msgs = st.msgs.filter(x => x.id !== m.id); keepMsgs(); el.remove(); if (S.last[m.room]?.id === m.id) { S.last[m.room] = st.msgs.filter(x => x.id).pop(); if (!S.last[m.room]) delete S.last[m.room]; paintList(); } }
    catch (e) { D.showToast(e.message, 'error'); }
  } }]);
}

// ---------------- sending ----------------
function send() {
  const ta = D.$('cm-text'); const text = ta.value.trim(); if (!text || !S.cur) return;
  const r = ta.getBoundingClientRect(); const cs = getComputedStyle(ta); const from = { x: r.left + parseFloat(cs.paddingLeft), y: r.top + parseFloat(cs.paddingTop), ink: cs.color };
  ta.value = ''; ta.style.height = 'auto'; window.lairDraft?.set(`chat:${S.cur}`, ''); post(S.cur, text, null, from);
}
async function post(r, text, file, from) {
  const st = room(r); const m = { room: r, who: S.me.id, name: S.me.name, at: Date.now(), text, pending: true, ...(file ? { photo: 'new', blob: file, file } : {}) };
  st.msgs.push(m); if (S.cur === r) addBubble(m, from);
  try {
    let photo;
    if (file) { const up = await D.authFetch(`${D.EDGE}/chat/photo?room=${encodeURIComponent(r)}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file }); const j = await up.json().catch(() => ({})); if (!up.ok) throw new Error(j.error || 'The picture could not be sent.'); photo = j.id; pics.set(photo, URL.createObjectURL(file)); }
    const { msg } = await D.edgeJSON('POST', '/chat/send', { room: r, text, photo });
    const i = st.msgs.indexOf(m); if (i >= 0) st.msgs.splice(i, 1);
    if (!st.msgs.some(x => x.id === msg.id)) st.msgs.push(msg); keepMsgs();
    S.top = Math.max(S.top, msg.id); S.last[r] = msg; S.quietSince = Date.now();
    if (S.cur === r && !swap(m, msg)) { m.el?.remove(); if (!D.$('cm-msgs').querySelector(`[data-id="${msg.id}"]`)) addBubble(msg); }
    paintList(); loop(); return true;
  } catch (e) {
    m.pending = false; m.failed = true;
    if (S.cur === r && m.el) { const fresh = bubble(m, null); if (m.fly) { fresh.style.visibility = 'hidden'; m.fly.el = fresh; } m.el.replaceWith(fresh); m.el = fresh; }
    D.showToast(e.offline || e instanceof TypeError ? 'No internet connection. The message was not sent.' : e.message, 'error');
  }
}
// pictures are made small in the browser first (longest side 1600, about 300 KB), so they are light for everyone
async function sendPicture(file, r = S.cur, words = true) {
  if (!r) return;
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
    if (!words || r !== S.cur) return post(r, '', out);
    post(r, D.$('cm-text').value.trim(), out); D.$('cm-text').value = ''; window.lairDraft?.set(`chat:${r}`, '');
  } catch { D.showToast('The picture could not be sent.', 'error'); }
}

// Pictures dragged here from another page or from the computer (js/mouse.js, 22 Dec 2026): a chat's own row, or the open chat
export function dropAt(t) {
  if (!S.me) return null;
  const row = t.closest('.cm-row[data-room]'); if (row) return { el: row, room: row.dataset.room, name: nameOf(row.dataset.room) };
  const chat = S.cur && t.closest('#cm-chat'); return chat ? { el: chat, room: S.cur, name: nameOf(S.cur) } : null;
}
// The Send page (js/clip.js): who there is to send to, and one message to one of them. True when it went.
export async function contacts() {
  if (!S.me) { const had = D.store.get('lair.comms'); if (had?.me && had.people?.length) { S.me = had.me; S.people = had.people; S.last = had.last || {}; S.days = had.days || S.days; } } // who was there last time, at once
  if (!S.me) { const o = await D.edge('/chat/open'); S.me = o.me; S.people = o.people; S.days = o.days; S.max = o.voiceMax; S.voice = o.voice; S.unread = o.unread || {}; S.last = Object.fromEntries(o.last.map(m => [m.room, m])); }
  return S.people.filter(p => !p.me).map(p => ({ name: p.name, room: dm(p.id) }));
}
export async function sendTo(r, { text = '', pic = null }) {
  if (!pic) return !!(await post(r, text.slice(0, 4000), null)); return !!(await sendPicture(pic, r, false));
}
export async function sendPictures(files, r) {
  if (S.cur !== r) await openRoom(r, false);
  for (const f of files) await sendPicture(f, r, false);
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
  if (what === 'share') voice.share();
  if (what === 'pttmode') setTimeout(() => voice.setPtt(b.checked), lively() ? 300 : 0); // the panel is drawn afresh: once the knob has arrived
  if (what === 'gate') setTimeout(() => voice.setGate(b.checked), lively() ? 300 : 0);
  if (what === 'yt') { voice.ytAsk = !voice.ytAsk; paintVoice(); if (voice.ytAsk) D.$('cm-yt-link')?.focus(); }
  if (what === 'ytopen') voice.ytOpen();
  if (what === 'ytadd') { const val = D.$('cm-yt-link')?.value; if (ytLink(val)) voice.ytAdd(val); else voice.ytFind(val); }
  if (what === 'hitplay') voice.ytStart(b.dataset.q);
  if (what === 'hitq') voice.ytAdd(b.dataset.q, voice.ytHits?.find(h => h.id === b.dataset.q)?.title || '');
  if (what === 'hitsave') { const h = voice.ytHits?.find(x => x.id === b.dataset.q); const url = `https://www.youtube.com/watch?v=${b.dataset.q}`;
    const save = async (as) => { try { const d = await D.saveLink(url, as); D.showToast(d?.already ? 'That one is already being saved.' : as === 'mp3' ? 'Saving it. It will be in Audibles › From links.' : 'Saving it. It will be in Watchables › Stash.', 'success'); } catch (err) { D.showToast(err.message || 'Could not save it.', 'error'); } };
    D.actionSheet(h?.title || 'Save to The Lair', [{ label: 'Save as a video', icon: 'film', run: () => save('mp4') }, { label: 'Save as a smaller video (720p)', icon: 'film', run: () => save('mp4-720') }, { label: 'Save the sound only (MP3)', icon: 'music', run: () => save('mp3') }]); }
  if (what === 'hitshut') { voice.ytHits = null; voice.ytErr = ''; voice.ytWords = ''; paintVoice(); }
  if (what === 'ytnext') voice.ytNext();
  if (what === 'ytdrop') voice.ytDrop(b.dataset.q);
}

// ---------------- the voice room ----------------
function paintVoice() {
  const box = D.$('cm-voice'); if (!box) return;
  const list = S.voice; const inIt = voice.on;
  if (box.querySelector('input[type=range]:active')) { voice.later = true; return; } // a slider is being dragged: paint when it is let go
  const typed = D.$('cm-yt-link'); const keep = typed ? { v: typed.value, f: document.activeElement === typed } : null;
  const others = inIt ? list.filter(p => p.peer !== voice.peer) : [];
  box.innerHTML = `<div class="cm-v-head"><span class="cm-v-ic${list.length ? ' live' : ''}">${D.icon('mic')}</span><span class="cm-v-text"><b>Lounge</b><span class="soft">${list.length ? `${list.length} in the Lounge` : 'Nobody is in the Lounge'}</span></span>
    ${inIt ? `${voice.ptt ? `<button class="btn cm-v-ptt${voice.holding ? ' held' : ''}" data-cm="ptt" data-ptt aria-label="Hold to talk" title="Hold to talk, let go to stop">${D.icon('mic')}<span>Hold to talk</span></button>` : `<button class="round cm-v-mute${voice.muted ? ' off' : ''}" data-cm="mute" aria-label="${voice.muted ? 'Switch your microphone on' : 'Mute your microphone'}" title="${voice.muted ? 'Your microphone is off' : 'Mute'}">${D.icon(voice.muted ? 'micoff' : 'mic')}</button>`}${voice.canShare() ? `<button class="round cm-v-share${voice.scr ? ' on' : ''}" data-cm="share" aria-label="${voice.scr ? 'Stop sharing your screen' : 'Share your screen'}" title="${voice.scr ? 'Stop sharing your screen' : 'Share your screen'}">${D.icon('pc')}</button>` : ''}<button class="round cm-v-yt${voice.ytAsk ? ' on' : ''}" data-cm="yt" aria-label="Watch a YouTube video together" title="Watch a YouTube video together">${D.icon('play')}</button><button class="btn cm-v-leave" data-cm="leave">Leave</button>`
    : `<button class="btn btn-primary cm-v-join" data-cm="join"${list.length >= S.max || voice.joining ? ' disabled' : ''}>${voice.joining ? 'Joining…' : list.length >= S.max ? 'Full' : 'Join'}</button>`}</div>
    ${list.length ? `<div class="cm-v-people">${list.map(p => `<span class="cm-v-p${p.muted ? ' muted' : ''}" data-peer="${esc(p.peer)}"><span class="cm-av">${esc(initials(p.name))}</span><span class="cm-v-name">${esc(p.peer === voice.peer ? 'You' : p.name)}</span>${p.muted ? D.icon('micoff') : ''}</span>`).join('')}</div>` : ''}
    ${watching(list)}
    ${inIt && voice.ytAsk ? `<form class="cm-v-ytf"><input id="cm-yt-link" type="text" autocomplete="off" enterkeyhint="search" placeholder="Search YouTube, or paste a link" aria-label="Search YouTube, or paste a link" value="${esc(voice.ytWords || '')}"><button class="btn btn-primary" type="submit">Search or play</button>${voice.yt ? '<button class="btn" type="button" data-cm="ytadd">Add to queue</button>' : ''}</form>` : ''}
    ${inIt && voice.ytAsk && (voice.ytBusy || voice.ytHits || voice.ytErr) ? `<div class="cm-v-hits" aria-live="polite">${voice.ytBusy ? '<p class="soft cm-v-hn">Searching YouTube…</p>' : voice.ytErr ? `<p class="soft cm-v-hn">${esc(voice.ytErr)}</p>` : !voice.ytHits.length ? '<p class="soft cm-v-hn">Nothing found for that.</p>' : `<div class="cm-v-hh"><span class="soft">From YouTube</span><button type="button" class="cm-v-qx" data-cm="hitshut" aria-label="Close the results" title="Close the results">${D.icon('x')}</button></div>` + voice.ytHits.map(h => `<div class="cm-v-hit"><span class="cm-v-hp"><img src="https://i.ytimg.com/vi/${esc(h.id)}/mqdefault.jpg" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">${h.secs ? `<span class="cm-v-hd">${ytClock(h.secs)}</span>` : ''}</span><span class="cm-v-ht"><b>${esc(h.title)}</b><span class="soft">${esc(h.by)}</span></span><span class="cm-v-hb"><button type="button" class="btn btn-primary" data-cm="hitplay" data-q="${esc(h.id)}">Play</button>${voice.yt ? `<button type="button" class="btn" data-cm="hitq" data-q="${esc(h.id)}">Queue</button>` : ''}${D.canWatch?.() && D.saveLink ? `<button type="button" class="btn" data-cm="hitsave" data-q="${esc(h.id)}">Save</button>` : ''}</span></div>`).join('')}</div>` : ''}
    ${inIt && voice.yt && (voice.ytP || voice.ytWho.size) ? `<div class="cm-v-watch"><div class="cm-v-w">${D.icon('play')}<span class="cm-v-wt">YouTube in the Lounge: <b>${esc(voice.yt.title || 'a video')}</b></span>${voice.ytP ? '<span class="soft cm-v-wy">On your screen</span>' : '<button class="btn cm-v-wj" data-cm="ytopen">Open</button>'}</div>${voice.ytQ.length ? `<div class="cm-v-q"><div class="cm-v-qh"><span class="soft">Up next · ${voice.ytQ.length}</span><button class="btn cm-v-wj" data-cm="ytnext">Play next now</button></div>${voice.ytQ.map((q, i) => `<div class="cm-v-qi"><span class="cm-v-qn">${i + 1}.</span><span class="cm-v-qt">${esc(q.title || `youtu.be/${q.id}`)}</span><span class="soft cm-v-qb">${esc(q.by)}</span><button type="button" class="cm-v-qx" data-cm="ytdrop" data-q="${esc(q.id)}" aria-label="Take out of the queue" title="Take out of the queue">${D.icon('x')}</button></div>`).join('')}</div>` : ''}</div>` : ''}
    ${others.length && voice.canVol() ? `<div class="cm-v-vols"><span class="soft">How loud each person is for you</span>${others.map(p => { const n = voice.vol(p.name); return `<label class="cm-v-vol"><span class="cm-v-vn">${esc(p.name)}</span><input type="range" min="0" max="100" step="5" value="${n}" style="--p:${n}%" data-vol="${esc(p.peer)}" aria-label="How loud ${esc(p.name)} is"><span class="cm-v-vp">${n}%</span></label>`; }).join('')}</div>` : ''}
    <label class="cm-v-mode"><input type="checkbox" data-cm="pttmode"${voice.ptt ? ' checked' : ''}> <span><b>Walkie-talkie</b> <span class="soft">hold a button to talk, let go to stop</span></span></label>
    <label class="cm-v-mode cm-v-gate"><input type="checkbox" data-cm="gate"${voice.gate ? ' checked' : ''}> <span><b>Cut background noise</b> <span class="soft">your microphone opens only while you speak</span></span></label>
    ${inIt ? `<p class="soft cm-v-note">${esc(voice.note || (voice.scr ? 'You are sharing your screen with everyone in the Lounge. Tap the screen button to stop.' : voice.ptt ? 'Hold to talk here or on the Lounge strip. Keep The Lair open on screen: a locked phone usually cuts the sound.' : voice.muted ? 'You are in, with your microphone off. Tap the microphone to talk.' : 'You are in. Keep The Lair open on screen: a locked phone usually cuts the sound.'))}</p>` : ''}`;
  if (keep) { const t = D.$('cm-yt-link'); if (t) { t.value = keep.v; if (keep.f) t.focus(); } }
  voice.ring();
}
// a YouTube link (or its 11-letter code) -> { id, t }
const ytClock = (s) => { const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
function ytLink(s) {
  s = String(s || '').trim(); if (/^[\w-]{11}$/.test(s)) return { id: s, t: 0 };
  let u; try { u = new URL(/^https?:/i.test(s) ? s : `https://${s}`); } catch { return null; }
  const h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''); let id = '';
  if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/) || [])[1] || '';
  if (!/^[\w-]{11}$/.test(id)) return null;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?$/.exec(u.searchParams.get('t') || u.searchParams.get('start') || '');
  return { id, t: m ? (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) : 0 };
}
// a small window dragged by its bar on computers
function dragByBar(el) {
  const bar = el.querySelector('.vr-s-bar'); let drag = null;
  bar.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || innerWidth <= 700 || el.classList.contains('min')) return; const r = el.getBoundingClientRect(); drag = { x: e.clientX - r.left, y: e.clientY - r.top }; bar.setPointerCapture(e.pointerId); });
  bar.addEventListener('pointermove', (e) => { if (!drag) return; const r = el.getBoundingClientRect(); el.style.left = `${Math.max(4, Math.min(innerWidth - r.width - 4, e.clientX - drag.x))}px`; el.style.top = `${Math.max(4, Math.min(innerHeight - r.height - 4, e.clientY - drag.y))}px`; el.style.right = 'auto'; el.style.bottom = 'auto'; });
  const drop = () => { drag = null; }; bar.addEventListener('pointerup', drop); bar.addEventListener('pointercancel', drop);
  addEventListener('resize', () => { if (!el.isConnected) return; const r = el.getBoundingClientRect(); if (innerWidth <= 700 || r.right > innerWidth || r.bottom > innerHeight) el.style.cssText = ''; });
}
// what the people in the Lounge are watching, one line per video, with Join for someone who may open Watchables
function watching(list) {
  const groups = new Map();
  for (const p of list) { if (!p.watch?.title) continue; const k = p.watch.id || p.watch.title; const g = groups.get(k) || { w: p.watch, names: [], me: false }; if (p.peer === voice.peer) g.me = true; else g.names.push(p.name); groups.set(k, g); }
  const rows = [...groups.values()].filter(g => g.names.length).map(g => `<div class="cm-v-w">${D.icon('film')}<span class="cm-v-wt"><b>${esc(g.names.join(', '))}</b> ${g.names.length > 1 ? 'are' : 'is'} watching <b>${esc(g.w.title)}</b></span>${g.me ? '<span class="soft cm-v-wy">You too</span>' : g.w.id && D.canWatch?.() ? `<button class="btn cm-v-wj" data-cm="watch" data-w="${esc(g.w.id)}">Join</button>` : ''}</div>`);
  return rows.length ? `<div class="cm-v-watch">${rows.join('')}</div>` : '';
}
const voice = {
  on: false, joining: false, muted: false, peer: '', servers: null, stream: null, pcs: new Map(), timer: 0, fastUntil: 0, note: '', ctx: null, meters: new Map(), meterTimer: 0, ice: new Map(), iceTimer: 0, watch: null, offer: null, seen: new Set(), offerTimer: 0, ducked: null, holding: false, scr: null, scrOut: new Map(), scrIn: new Map(),
  later: false, gateOn: false, gateOpen: false, gateTimer: 0, gateUntil: 0, floor: 0.008, tap: null, gateAn: null,
  ytQ: [], ytQRev: 0, ytWords: '', ytHits: null, ytErr: '', ytBusy: false, ytAskN: 0,
  yt: null, ytP: null, ytAsk: false, ytShut: '', ytWho: new Set(), ytHold: 0, ytFresh: false, ytLast: null, ytTimer: 0, ytN: 0, ytDuck: null,
  async join(opts = {}) {
    if (this.on || this.joining) return;
    try { (window.parent.__lairWM || window.__lairWM)?.takeVoice(window); } catch { /* not in a window */ } // sitting there in another window: one place at a time
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return D.showToast('This browser cannot do voice.', 'error');
    this.joining = true; paintVoice();
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* no rings then */ } // made inside the tap, or the browser keeps it asleep
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); }
    catch (e) { this.joining = false; try { this.ctx?.close(); } catch { /* gone */ } this.ctx = null; paintVoice(); return D.showToast(e.name === 'NotAllowedError' ? 'The microphone was not allowed. Allow it for this site, then tap Join again.' : e.name === 'NotReadableError' ? 'The microphone is busy in another app. Close that app, then tap Join again.' : 'No microphone was found on this device.', 'error'); }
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
      this.gateSet();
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
      for (const id of this.pcs.keys()) this.applyVol(id);
      for (const s of r.sig) { this.fastUntil = Date.now() + 8000; await this.heard(s.from, JSON.parse(s.data)).catch(() => {}); }
      if (this.scr) for (const p of r.peers) if (p.peer !== this.peer && !this.scrOut.has(p.peer)) this.scrCall(p.peer); // someone joined, or their picture failed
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
    else if (!loud && this.ducked) { const d = this.ducked; this.ducked = null; if (Math.abs(d.v.volume - d.to) < 0.02) d.v.volume = d.was; } // the owner moved the volume the owner meanwhile: leave it
  },
  ytQuiet(loud) {
    const p = this.ytP; if (!p?.getVolume) return;
    try {
      if (loud && !this.ytDuck) { if (p.getPlayerState() !== 1 || p.isMuted()) return; const was = p.getVolume(); this.ytDuck = { was, to: Math.round(was * 0.35) }; p.setVolume(this.ytDuck.to); }
      else if (!loud && this.ytDuck) { const d = this.ytDuck; this.ytDuck = null; if (Math.abs(p.getVolume() - d.to) < 3) p.setVolume(d.was); }
    } catch { /* the player is not ready */ }
  },
  sig(to, data) { return D.edgeJSON('POST', '/voice/sig', { peer: this.peer, to, data }).catch(() => {}); },
  call(id, offer) {
    this.drop(id);
    const pc = new RTCPeerConnection({ iceServers: this.servers || ICE }); this.pcs.set(id, pc);
    this.stream.getTracks().forEach(t => pc.addTrack(t, this.stream));
    if (offer) this.wire(id, pc, pc.createDataChannel('lounge')); else pc.ondatachannel = (e) => this.wire(id, pc, e.channel);
    pc.onicecandidate = (e) => { if (!e.candidate) return; const q = this.ice.get(id) || []; q.push(e.candidate.toJSON()); this.ice.set(id, q); clearTimeout(this.iceTimer); this.iceTimer = setTimeout(() => { for (const [to, list] of this.ice) this.sig(to, { ice: list }); this.ice.clear(); }, 300); };
    pc.ontrack = (e) => {
      let a = document.getElementById(`cm-a-${id}`);
      if (!a) { a = document.createElement('audio'); a.id = `cm-a-${id}`; a.autoplay = true; a.setAttribute('playsinline', ''); document.body.appendChild(a); }
      a.srcObject = e.streams[0]; a.play().catch(() => { this.note = 'Tap anywhere to hear the others.'; paintVoice(); document.addEventListener('click', () => { a.play().catch(() => {}); this.note = ''; paintVoice(); }, { once: true }); });
      this.meter(id, e.streams[0]); this.applyVol(id);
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
    if (d.scr) return this.scrHeard(from, d.scr);
    let pc = this.pcs.get(from);
    if (d.sdp?.type === 'offer') { pc = this.call(from, false); await pc.setRemoteDescription(d.sdp); await pc.setLocalDescription(await pc.createAnswer()); await this.sig(from, { sdp: pc.localDescription }); for (const c of pc._early || []) await pc.addIceCandidate(c).catch(() => {}); return; }
    if (!pc) return;
    if (d.sdp?.type === 'answer') { if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(d.sdp); for (const c of pc._early || []) await pc.addIceCandidate(c).catch(() => {}); pc._early = []; }
    if (d.ice) for (const c of d.ice) { if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else (pc._early ||= []).push(c); }
  },
  drop(id) { this.scrDrop(id, 'out'); if (this.scrIn.has(id)) { this.scrDrop(id, 'in'); this.screenPaint(); } const pc = this.pcs.get(id); if (pc) { try { pc.close(); } catch { /* gone */ } this.pcs.delete(id); } document.getElementById(`cm-a-${id}`)?.remove(); this.meters.delete(id); if (this.ytWho.delete(id)) this.ytGone(); },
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
    this.duck(others); this.ytQuiet(others);
  },
  setMuted(m) { this.muted = m; this.mic(); const me = S.voice.find(p => p.peer === this.peer); if (me) me.muted = m; },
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
  // ---- Sound controls (19 Dec 2026). How loud each person is, for this device only, kept by name
  // (lair.lounge.vol). An iPhone does not let a page set a sound's loudness, so the sliders are not shown there.
  canVol() { if (this._cv == null) { try { const a = document.createElement('audio'); a.volume = 0.5; this._cv = a.volume === 0.5; } catch { this._cv = false; } } return this._cv; },
  vol(name) { const all = D.store.get('lair.lounge.vol'); const n = all && typeof all === 'object' ? all[String(name || '').toLowerCase()] : null; return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 100; },
  setVol(peer, n, input) {
    const p = S.voice.find(x => x.peer === peer); if (!p) return;
    const all = D.store.get('lair.lounge.vol'); const next = all && typeof all === 'object' ? { ...all } : {};
    const k = String(p.name || '').toLowerCase(); if (n >= 100) delete next[k]; else next[k] = Math.max(0, Math.round(n));
    D.store.set('lair.lounge.vol', next); this.applyVol(peer);
    const out = input?.parentElement?.querySelector('.cm-v-vp'); if (out) out.textContent = `${Math.round(n)}%`;
  },
  applyVol(id) { const a = document.getElementById(`cm-a-${id}`); const p = S.voice.find(x => x.peer === id); if (a && p && this.canVol()) { try { a.volume = this.vol(p.name) / 100; } catch { /* fixed on this device */ } } },
  // Cut background noise: the browser's own noise filter is always on; this adds a gate. A second ear on the microphone
  // (a copy of its sound, never sent) listens for the owner's voice, and what is sent is switched off between the words.
  get gate() { return D.store.get('lair.lounge.gate') === 1; },
  setGate(on) { D.store.set('lair.lounge.gate', on ? 1 : 0); this.gateSet(); paintVoice(); },
  mic() { const open = !this.muted && (!this.gateOn || this.gateOpen); this.stream?.getAudioTracks().forEach(t => { t.enabled = open; }); },
  gateSet() {
    clearInterval(this.gateTimer); this.gateTimer = 0; const was = this.gateOn; this.gateOn = false;
    try { this.tap?.getTracks().forEach(t => t.stop()); } catch { /* gone */ } this.tap = null; this.gateAn = null;
    if (this.on && this.gate && this.ctx && this.stream) {
      try {
        this.tap = this.stream.clone(); this.tap.getAudioTracks().forEach(t => { t.enabled = true; });
        const an = this.ctx.createAnalyser(); an.fftSize = 512; this.ctx.createMediaStreamSource(this.tap).connect(an);
        this.gateAn = { an, buf: new Float32Array(an.fftSize) }; this.meter(this.peer, this.tap);
        this.gateOn = true; this.gateOpen = false; this.gateUntil = 0; this.floor = 0.008;
        this.gateTimer = setInterval(() => this.gateTick(), 50);
      } catch { this.gateOn = false; }
    }
    if (was && !this.gateOn && this.on && this.stream) this.meter(this.peer, this.stream);
    this.mic();
  },
  gateTick() {
    const g = this.gateAn; if (!g) return;
    let open = true;
    if (!document.hidden) { // a hidden page's timers are too slow to follow speech: the microphone just stays open
      g.an.getFloatTimeDomainData(g.buf); let s = 0; for (let i = 0; i < g.buf.length; i++) s += g.buf[i] * g.buf[i];
      const rms = Math.sqrt(s / g.buf.length);
      if (rms < this.floor) this.floor = this.floor * 0.8 + rms * 0.2; else if (!this.gateOpen) this.floor += (rms - this.floor) * 0.01; // the room's own hum
      if (rms > Math.max(0.012, this.floor * 3)) this.gateUntil = Date.now() + 700;
      open = Date.now() < this.gateUntil;
    }
    if (open !== this.gateOpen) { this.gateOpen = open; this.mic(); }
  },
  // ---- A line of its own between every two people in the Lounge (a data channel on the voice connection): small
  // notes go straight from device to device, at once, without the helper. Used by YouTube together.
  wire(id, pc, dc) {
    pc._dc = dc;
    dc.onopen = () => { if (this.yt && this.ytP) { try { dc.send(JSON.stringify({ yt: this.ytNote() })); if (this.ytQ.length) dc.send(JSON.stringify({ ytq: { rev: this.ytQRev, list: this.ytQ } })); } catch { /* closed again */ } } };
    dc.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m && m.yt && this.pcs.get(id) === pc) this.ytHeard(id, m.yt);
      if (m && m.ytq && this.pcs.get(id) === pc) this.ytQHeard(id, m.ytq);
      // a line typed over a film (20 Dec 2026): shown for a moment on every device in the Lounge, kept nowhere
      if (m && m.ch && typeof m.ch.t === 'string' && this.pcs.get(id) === pc) { try { D.onLine?.({ name: String((S.voice.find(v => v.id === id) || {}).name || m.ch.n || 'Someone').slice(0, 40), text: m.ch.t.slice(0, 300) }); } catch { /* the page's own business */ } }
    };
  },
  say(m) { const s = JSON.stringify(m); for (const pc of this.pcs.values()) { try { if (pc._dc?.readyState === 'open') pc._dc.send(s); } catch { /* that one misses it */ } } },
  // ---- YouTube together (19 Dec 2026). Someone in the Lounge pastes a YouTube link; it opens for everyone
  // there in a small window (YouTube's own player in a frame, nothing is downloaded) and play, pause and moving are
  // done for everyone. this.yt = { id, playing, t, at, rev, title }: where the video was (t) at the moment (at, this
  // device's clock) of the last thing anyone did. Closing the window is for this device only.
  ytWant() { const y = this.yt; return y ? Math.max(0, y.playing ? y.t + (Date.now() - y.at) / 1000 : y.t) : 0; },
  ytNote(extra) { const y = this.yt; return { id: y.id, playing: y.playing, t: Math.round(this.ytWant() * 10) / 10, rev: y.rev, title: y.title || '', ...extra }; },
  ytStart(link) {
    if (!this.on) return;
    const l = ytLink(link); if (!l) return D.showToast('That does not look like a YouTube link.', 'error');
    this.yt = { id: l.id, playing: true, t: l.t, at: Date.now(), rev: (this.yt?.rev || 0) + 1, title: '' };
    this.ytAsk = false; this.ytHits = null; this.ytErr = ''; this.ytWords = ''; this.ytShut = ''; this.say({ yt: this.ytNote({ start: 1 }) });
    this.ytShow(); paintVoice();
  },
  // The queue (20 Dec 2026): anyone in the Lounge lines up the next YouTube videos and they play one after
  // another for everyone. this.ytQ = [{ id, by, title }], sent whole with a count (ytQRev) that goes up with every
  // change; the higher count wins, and two changes made at the same moment are joined. Kept nowhere.
  // Search (20 Dec 2026): words typed in the
  // link box are looked up by the PC (its downloader's own search, no key; /api/grab/find, people with Watchables), and
  // each result can be played for everyone, put in the queue, or saved to The Lair like Save from link.
  ytGo(v) { v = String(v || '').trim(); if (!v) return; if (ytLink(v)) { this.ytWords = ''; return this.ytStart(v); } this.ytFind(v); },
  async ytFind(q) {
    q = String(q || '').trim(); if (q.length < 2) return D.showToast('Type a few letters to search.');
    const n = ++this.ytAskN; this.ytWords = q; this.ytHits = null; this.ytErr = ''; this.ytBusy = true; paintVoice();
    try { const d = await D.pc(`/api/grab/find?q=${encodeURIComponent(q)}`); if (n !== this.ytAskN) return; this.ytHits = (d.items || []).filter(h => /^[\w-]{11}$/.test(String(h.id || ''))).map(h => ({ id: h.id, title: String(h.title || 'A video').slice(0, 160), by: String(h.by || '').slice(0, 80), secs: Number(h.secs) || 0 })); }
    catch (e) { if (n !== this.ytAskN) return; this.ytErr = e.offline ? 'The PC is asleep, so it cannot search. A pasted link still plays.' : (e.message || 'The search did not work.'); }
    this.ytBusy = false; paintVoice();
  },
  ytQSay() { this.say({ ytq: { rev: this.ytQRev, list: this.ytQ } }); },
  ytAdd(link, title = '') {
    if (!this.on) return;
    const l = ytLink(link); if (!l) return D.showToast('That does not look like a YouTube link.', 'error');
    if (!this.yt) return this.ytStart(link);
    if (this.yt.id === l.id || this.ytQ.some(x => x.id === l.id)) return D.showToast('That video is already lined up.');
    if (this.ytQ.length >= 30) return D.showToast('The queue is full (30 videos).', 'error');
    this.ytQ = [...this.ytQ, { id: l.id, by: String(S.me?.name || '').slice(0, 40), title: String(title).slice(0, 100) }]; this.ytQRev++; if (!title) this.ytAsk = false;
    this.ytQSay(); paintVoice(); D.showToast('Added to the queue.', 'success');
    if (title) return;
    // its name, from YouTube's own public card for the video
    fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${l.id}`)}`).then(x => (x.ok ? x.json() : null)).then(d => { const q = this.ytQ.find(x => x.id === l.id); if (d?.title && q && !q.title) { q.title = String(d.title).slice(0, 100); this.ytQRev++; this.ytQSay(); paintVoice(); } }).catch(() => { /* it shows as its link */ });
  },
  ytQHeard(from, m) {
    if (!m || !Array.isArray(m.list)) return;
    const list = m.list.filter(x => x && /^[\w-]{11}$/.test(String(x.id || ''))).slice(0, 30).map(x => ({ id: String(x.id), by: String(x.by || '').slice(0, 40), title: String(x.title || '').slice(0, 100) }));
    const rev = Number(m.rev) || 0; if (rev < this.ytQRev) return;
    if (rev === this.ytQRev) { // both changed it at once: one list, the same on both sides
      if (JSON.stringify(list) === JSON.stringify(this.ytQ)) return;
      const [a, b] = String(from) < String(this.peer) ? [list, this.ytQ] : [this.ytQ, list];
      this.ytQ = [...a, ...b.filter(x => !a.some(y => y.id === x.id))].slice(0, 30); this.ytQRev = rev + 1;
    } else { this.ytQ = list; this.ytQRev = rev; }
    paintVoice();
  },
  ytDrop(id) { const n = this.ytQ.filter(x => x.id !== id); if (n.length === this.ytQ.length) return; this.ytQ = n; this.ytQRev++; this.ytQSay(); paintVoice(); },
  ytNext(auto) {
    const nx = this.ytQ[0]; if (!nx || !this.on) return;
    this.ytQ = this.ytQ.slice(1); this.ytQRev++; this.ytQSay();
    this.yt = { id: nx.id, playing: true, t: 0, at: Date.now(), rev: (this.yt?.rev || 0) + 1, title: nx.title || '' };
    this.ytShut = ''; this.say({ yt: this.ytNote({ start: 1, ...(auto ? { next: 1 } : {}) }) });
    this.ytShow(); paintVoice();
  },
  ytHeard(from, m) {
    if (!m || !/^[\w-]{11}$/.test(String(m.id || ''))) return;
    if (m.shut) { if (this.ytWho.delete(from)) this.ytGone(); return; }
    this.ytWho.add(from);
    if (m.here) { paintVoice(); return; }
    const cur = this.yt; if (!m.start && cur && (Number(m.rev) || 0) < cur.rev) return;
    if (m.start && m.next && cur && cur.id === m.id) return; // two devices went on to the next one at the same moment
    const closed = m.start && m.next && cur && this.ytShut === cur.id; // closed here: the next one stays closed too
    this.yt = { id: m.id, playing: !!m.playing, t: Math.max(0, Number(m.t) || 0), at: Date.now(), rev: Number(m.rev) || 0, title: String(m.title || cur?.title || '').slice(0, 140) };
    if (closed) this.ytShut = m.id;
    else if (m.start) { this.ytShut = ''; if (!m.next) D.showToast(`${S.voice.find(p => p.peer === from)?.name || 'Someone'} put a YouTube video on in the Lounge.`); }
    if (this.ytShut === m.id) { paintVoice(); return; }
    if (this.ytP && this.ytVid === m.id) this.ytApply(); else this.ytShow();
    paintVoice();
  },
  ytGone() { if (!this.ytWho.size && !this.ytP) { this.yt = null; this.ytQ = []; this.ytQRev = 0; } paintVoice(); },
  ytOpen() { if (!this.yt) return; this.ytShut = ''; this.ytShow(); paintVoice(); },
  ytApi() {
    return this._ytApi ||= new Promise((res, rej) => {
      if (window.YT?.Player) return res();
      const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch { /* someone else's */ } res(); };
      const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { this._ytApi = null; rej(new Error('blocked')); }; document.head.appendChild(s);
    });
  },
  async ytShow() {
    const y = this.yt; if (!y || !this.on) return;
    let el = document.getElementById('vr-yt');
    if (!el) {
      el = document.createElement('div'); el.id = 'vr-yt'; el.className = 'vr-screen vr-yt';
      el.innerHTML = `<div class="vr-s-bar"><span class="vr-s-name">YouTube</span><button type="button" data-s="fold" aria-label="Fold away" title="Fold away">${D.icon('chev')}</button><button type="button" data-s="shut" aria-label="Close for me" title="Close for me">${D.icon('x')}</button></div><div class="vr-yt-box"><div id="vr-yt-p"></div></div>`;
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b?.dataset.s === 'shut') return this.ytClose(); if (b?.dataset.s === 'fold' || (!b && el.classList.contains('min'))) el.classList.toggle('min'); });
      dragByBar(el); document.body.appendChild(el);
      if (innerWidth <= 700) document.getElementById('vr-screen')?.classList.add('min'); // a phone has room for one
    }
    if (this.ytP?.loadVideoById) { if (this.ytVid !== y.id) { this.ytVid = y.id; this.ytFresh = true; this.ytLast = null; this.ytHold = Date.now() + 1500; this.ytP.loadVideoById(y.id, this.ytWant()); this.say({ yt: { id: y.id, here: 1 } }); } else this.ytApply(); return; }
    if (this.ytMaking) return; this.ytMaking = true;
    try { await this.ytApi(); } catch { this.ytMaking = false; el.remove(); D.showToast('YouTube could not be reached from this device.', 'error'); return; }
    this.ytMaking = false; const now = this.yt; if (!now || !this.on || !document.getElementById('vr-yt-p')) return;
    this.ytVid = now.id; this.ytFresh = true; this.ytLast = null;
    this.ytP = new window.YT.Player('vr-yt-p', {
      host: 'https://www.youtube-nocookie.com', videoId: now.id, width: '640', height: '360',
      playerVars: { playsinline: 1, rel: 0, origin: location.origin, start: Math.floor(this.ytWant()), autoplay: now.playing ? 1 : 0 },
      events: { onReady: () => { this.ytApply(); clearInterval(this.ytTimer); this.ytTimer = setInterval(() => this.ytTick(), 1000); }, onStateChange: (e) => this.ytState(e.data), onError: () => D.showToast('YouTube will not play this video outside its own site.', 'error') },
    });
    this.say({ yt: { id: now.id, here: 1 } });
  },
  ytName() { const y = this.yt; const p = this.ytP; if (!y || !p) return; let t = ''; try { t = p.getVideoData?.().title || ''; } catch { /* not yet */ } if (t && t !== y.title) { y.title = t.slice(0, 140); paintVoice(); } const n = document.querySelector('#vr-yt .vr-s-name'); if (n) n.textContent = y.title || 'YouTube'; },
  // something this person did in the player goes to everyone
  ytTell(playing, t) { const y = this.yt; if (!y) return; this.yt = { ...y, playing, t: Math.max(0, t || 0), at: Date.now(), rev: y.rev + 1 }; this.say({ yt: this.ytNote() }); },
  ytState(s) {
    const y = this.yt; const p = this.ytP; if (!y || !p) return;
    if (s === 1) {
      this.ytName();
      if (this.ytFresh) { this.ytFresh = false; if (!y.playing) this.ytTell(true, y.t); this.ytApply(); return; } // the first play only lines this device up
      if (Date.now() >= this.ytHold && !y.playing) this.ytTell(true, p.getCurrentTime());
    } else if (s === 2) { if (Date.now() >= this.ytHold && !this.ytFresh && y.playing) this.ytTell(false, p.getCurrentTime()); }
    // it ended: on to the next one in the queue. Every device sees the end, so each waits a different moment and the first one moves all
    else if (s === 0 && this.ytQ.length) { const ended = y.id; setTimeout(() => { if (this.yt?.id === ended && this.ytQ.length && this.ytP) this.ytNext(true); }, 200 + Math.random() * 700); }
  },
  // the player is made to do what the line says
  ytApply() {
    const y = this.yt; const p = this.ytP; if (!y || !p?.getPlayerState) return;
    let st; let cur; try { st = p.getPlayerState(); cur = p.getCurrentTime() || 0; } catch { return; }
    const want = this.ytWant(); const dur = p.getDuration?.() || 0; if (dur && want > dur - 0.5) return; // it has ended
    this.ytHold = Date.now() + 1500; this.ytLast = null;
    if (y.playing) { if (Math.abs(cur - want) > 1.5) p.seekTo(want, true); if (st !== 1 && st !== 3) p.playVideo(); }
    else if (st !== -1 && st !== 5) { if (Math.abs(cur - y.t) > 0.5) p.seekTo(y.t, true); if (st !== 2) p.pauseVideo(); }
  },
  // once a second while the window is open: a jump in the time is this person moving the video (YouTube has no event
  // for that); a device that fell behind is pulled back now and then
  ytTick() {
    const y = this.yt; const p = this.ytP; if (!y || !p?.getPlayerState) return;
    let st; let cur; try { st = p.getPlayerState(); cur = p.getCurrentTime() || 0; } catch { return; }
    const now = Date.now(); if (now < this.ytHold || this.ytFresh) { this.ytLast = null; return; }
    const last = this.ytLast; const live = (x) => x === 1 || x === 2 || x === 3;
    if (last && live(st) && live(last.st)) { const exp = last.cur + (st === 1 && last.st === 1 ? (now - last.at) / 1000 : 0); if (Math.abs(cur - exp) > 1.6) { this.ytTell(y.playing, cur); this.ytLast = { cur, at: now, st }; return; } }
    this.ytLast = { cur, at: now, st };
    if (++this.ytN % 8 === 0 && y.playing && st === 1 && Math.abs(cur - this.ytWant()) > 3) this.ytApply();
  },
  ytKill() { clearInterval(this.ytTimer); this.ytTimer = 0; try { this.ytP?.destroy?.(); } catch { /* gone */ } this.ytP = null; this.ytVid = ''; this.ytDuck = null; this.ytLast = null; document.getElementById('vr-yt')?.remove(); },
  ytClose() { const y = this.yt; if (y) { this.ytShut = y.id; this.say({ yt: { id: y.id, shut: 1 } }); } this.ytKill(); this.ytGone(); },
  stop() {
    this.ytKill(); this.yt = null; this.ytWho.clear(); this.ytAsk = false; this.ytShut = ''; this.ytQ = []; this.ytQRev = 0; this.ytHits = null; this.ytErr = ''; this.ytWords = ''; this.ytBusy = false; this.ytAskN++;
    clearInterval(this.gateTimer); this.gateTimer = 0; this.gateOn = false; try { this.tap?.getTracks().forEach(t => t.stop()); } catch { /* gone */ } this.tap = null; this.gateAn = null;
    const was = this.on; this.holding = false; this.duck(false); clearTimeout(this.offerTimer); this.offer = null; this.seen.clear();
    clearTimeout(this.timer); clearInterval(this.meterTimer); clearTimeout(this.iceTimer); this.ice.clear();
    this.unshare(true); for (const id of [...this.scrIn.keys()]) this.scrDrop(id, 'in'); this.screenPaint();
    for (const id of [...this.pcs.keys()]) this.drop(id);
    try { this.stream?.getTracks().forEach(t => t.stop()); } catch { /* gone */ } this.stream = null;
    try { this.ctx?.close(); } catch { /* gone */ } this.ctx = null; this.meters.clear();
    S.voice = S.voice.filter(p => p.peer !== this.peer);
    this.on = false; this.joining = false; this.note = ''; this.pill(); badge();
    if (was) { try { D.onVoice?.(false); } catch { /* the page's own business */ } }
  },
  leave(closing) {
    if (!this.on) return; const peer = this.peer; this.stop();
    try { D.authFetch(`${D.EDGE}/voice/leave`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ peer }) }).catch(() => {}); } catch { /* the room forgets the owner in 12 seconds anyway */ }
    if (!closing) paintVoice();
  },
  // ---- Screen share (19 Dec 2026). Someone in the Lounge on a computer shows
  // their screen (a window, a tab or all of it: the browser's own picker asks) to everyone else there. It is a second,
  // picture-only connection beside the sound, each to each like the voices, so the voices never drop when it starts or
  // stops; its notes ride on the same /voice/sig as { scr: { r, sdp | ice | stop } } (r 's' = from the one sharing, 'v' =
  // from someone viewing). Phones and tablets can watch but not share (their browsers have no screen capture).
  // The viewer is a small window on every page of The Lair (#vr-screen): full screen, fold away. Nothing is recorded.
  canShare() { return !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent); },
  async share() {
    if (!this.on) return;
    if (this.scr) return this.unshare();
    if (!this.canShare()) return D.showToast('This device cannot share its screen. A computer can; here you can watch.');
    let s; try { s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 24 } }, audio: false }); } catch { return; } // the owner closed the picker
    if (!this.on) { s.getTracks().forEach(t => t.stop()); return; }
    this.scr = s; const t = s.getVideoTracks()[0]; try { t.contentHint = 'detail'; } catch { /* older browser */ }
    t?.addEventListener('ended', () => this.unshare()); // the browser's own "Stop sharing" bar
    for (const p of S.voice) if (p.peer !== this.peer) this.scrCall(p.peer);
    this.fastUntil = Date.now() + 15_000; paintVoice(); this.pill();
  },
  unshare(quiet) {
    if (!this.scr) return;
    try { this.scr.getTracks().forEach(t => t.stop()); } catch { /* gone */ } this.scr = null;
    for (const id of [...this.scrOut.keys()]) { if (!quiet) this.sig(id, { scr: { r: 's', stop: 1 } }); this.scrDrop(id, 'out'); }
    if (!quiet) { paintVoice(); this.pill(); }
  },
  scrPc(id, dir) {
    this.scrDrop(id, dir);
    const pc = new RTCPeerConnection({ iceServers: this.servers || ICE }); (dir === 'out' ? this.scrOut : this.scrIn).set(id, pc);
    const r = dir === 'out' ? 's' : 'v'; let q = []; let t = 0;
    pc.onicecandidate = (e) => { if (!e.candidate) return; q.push(e.candidate.toJSON()); clearTimeout(t); t = setTimeout(() => { const list = q; q = []; this.sig(id, { scr: { r, ice: list } }); }, 300); };
    pc.onconnectionstatechange = () => { if (pc.connectionState !== 'failed') return; const map = dir === 'out' ? this.scrOut : this.scrIn; if (map.get(id) === pc) { this.scrDrop(id, dir); if (dir === 'in') this.screenPaint(); this.fastUntil = Date.now() + 10_000; } }; // the one sharing rings again on the next look
    return pc;
  },
  scrCall(id) {
    if (!this.scr) return;
    const pc = this.scrPc(id, 'out');
    this.scr.getTracks().forEach(t => pc.addTrack(t, this.scr));
    pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.sig(id, { scr: { r: 's', sdp: pc.localDescription } })).catch(() => {});
  },
  async scrHeard(from, m) {
    if (m.r === 's') { // from the one sharing
      if (m.stop) { this.scrDrop(from, 'in'); this.screenPaint(); return; }
      if (m.sdp?.type === 'offer') {
        const pc = this.scrPc(from, 'in');
        pc.ontrack = (e) => { pc._stream = e.streams[0] || new MediaStream([e.track]); pc._at = Date.now(); this.screenPaint(); };
        await pc.setRemoteDescription(m.sdp); await pc.setLocalDescription(await pc.createAnswer());
        await this.sig(from, { scr: { r: 'v', sdp: pc.localDescription } }); return;
      }
      const pc = this.scrIn.get(from); if (pc && m.ice) for (const c of m.ice) await pc.addIceCandidate(c).catch(() => {});
      return;
    }
    const pc = this.scrOut.get(from); if (!pc) return; // from someone viewing
    if (m.sdp?.type === 'answer') { if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(m.sdp); for (const c of pc._early || []) await pc.addIceCandidate(c).catch(() => {}); pc._early = []; }
    if (m.ice) for (const c of m.ice) { if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else (pc._early ||= []).push(c); }
  },
  scrDrop(id, dir) { const map = dir === 'out' ? this.scrOut : this.scrIn; const pc = map.get(id); if (pc) { try { pc.close(); } catch { /* gone */ } map.delete(id); } },
  // the window that shows someone's screen: the newest one when two people share
  screenPaint() {
    let el = document.getElementById('vr-screen');
    const live = [...this.scrIn].filter(([, pc]) => pc._stream).sort((a, b) => b[1]._at - a[1]._at)[0];
    if (!live) { if (document.fullscreenElement && el?.contains(document.fullscreenElement)) document.exitFullscreen?.().catch(() => {}); el?.remove(); return; }
    const [id, pc] = live; const who = S.voice.find(p => p.peer === id)?.name || 'Someone';
    if (!el) {
      el = document.createElement('div'); el.id = 'vr-screen'; el.className = 'vr-screen';
      el.innerHTML = `<div class="vr-s-bar"><span class="vr-s-name"></span><button type="button" data-s="full" aria-label="Full screen" title="Full screen">${D.icon('full')}</button><button type="button" data-s="fold" aria-label="Fold away" title="Fold away">${D.icon('chev')}</button></div><video autoplay playsinline muted></video>`;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-s]'); const v = el.querySelector('video');
        if (b?.dataset.s === 'fold' || (!b && el.classList.contains('min'))) { el.classList.toggle('min'); if (!el.classList.contains('min')) v.play().catch(() => {}); return; }
        if (b?.dataset.s === 'full' || e.target === v) { if (document.fullscreenElement) document.exitFullscreen?.(); else if (v.requestFullscreen) v.requestFullscreen().catch(() => {}); else v.webkitEnterFullscreen?.(); }
      });
      // on a computer the window can be dragged by its bar (it sat on the Send button); phones keep it across the top
      const bar = el.querySelector('.vr-s-bar'); let drag = null;
      bar.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || innerWidth <= 700 || el.classList.contains('min')) return; const r = el.getBoundingClientRect(); drag = { x: e.clientX - r.left, y: e.clientY - r.top, moved: false }; bar.setPointerCapture(e.pointerId); });
      bar.addEventListener('pointermove', (e) => { if (!drag) return; drag.moved = true; const r = el.getBoundingClientRect(); const x = Math.max(4, Math.min(innerWidth - r.width - 4, e.clientX - drag.x)); const y = Math.max(4, Math.min(innerHeight - r.height - 4, e.clientY - drag.y)); el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.right = 'auto'; el.style.bottom = 'auto'; });
      const drop = () => { drag = null; }; bar.addEventListener('pointerup', drop); bar.addEventListener('pointercancel', drop);
      addEventListener('resize', () => { if (innerWidth <= 700 || el.getBoundingClientRect().right > innerWidth || el.getBoundingClientRect().bottom > innerHeight) el.style.cssText = ''; });
      document.body.appendChild(el);
    }
    el.querySelector('.vr-s-name').textContent = `${who}’s screen`;
    const v = el.querySelector('video'); if (v.srcObject !== pc._stream) { v.srcObject = pc._stream; v.play().catch(() => {}); }
  },
  // a small strip while the owner is in the room, on every page of The Lair
  pill() {
    let el = document.getElementById('vr-pill');
    if (!this.on) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'vr-pill'; el.className = 'tg-pill vr-pill';
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-vr]'); if (!b) return D.openView('comms'); if (b.dataset.vr === 'ptt') return; if (b.dataset.vr === 'mute') this.mute(); else if (b.dataset.vr === 'share') this.unshare(); else if (b.dataset.vr === 'watch') { const o = this.offer; this.offer = null; this.pill(); if (o) D.watchJoin?.(o); } else { this.leave(); } });
      document.body.appendChild(el);
    }
    const n = S.voice.length;
    let o = this.offer; if (o && (Date.now() > o.until || o.id === this.watch?.id || !S.voice.some(p => p.watch?.id === o.id))) o = this.offer = null;
    el.innerHTML = `<i class="tg-dot"></i><span class="tg-text">${o ? `${esc(o.name)} is watching ${esc(o.title)}` : this.scr ? 'Sharing your screen' : `Lounge · ${n > 1 ? `${n} here` : 'only you'}`}</span>${o ? '<button class="tg-btn tg-join" data-vr="watch">Join</button>' : ''}${this.ptt ? `<button class="tg-btn tg-ptt${this.holding ? ' held' : ''}" data-vr="ptt" data-ptt aria-label="Hold to talk" title="Hold to talk, let go to stop">${D.icon('mic')}<span>Talk</span></button>` : `<button class="tg-btn${this.muted ? ' off' : ''}" data-vr="mute" aria-label="${this.muted ? 'Switch your microphone on' : 'Mute'}" title="${this.muted ? 'Your microphone is off' : 'Mute'}">${D.icon(this.muted ? 'micoff' : 'mic')}</button>`}${this.scr ? '<button class="tg-btn tg-join" data-vr="share" title="Stop sharing your screen">Stop sharing</button>' : ''}<button class="tg-btn" data-vr="leave" aria-label="Leave the Lounge" title="Leave">${D.icon('x')}</button>`;
  },
};
export const inVoice = () => voice.on;
// a line for everyone in the Lounge: how many devices it went to (0: nobody else is there, or their Lair is an older one)
export const sayLine = (text) => { const t = String(text || '').trim().slice(0, 300); if (!t || !voice.on) return 0; voice.say({ ch: { t, n: S.me?.name || '' } }); return [...voice.pcs.values()].filter(pc => pc._dc?.readyState === 'open').length; };
export const leaveVoice = () => voice.leave();
export const joinVoice = (opts) => voice.join(opts); // { muted: true } from the video player
export const setWatch = (w) => voice.setWatch(w);
