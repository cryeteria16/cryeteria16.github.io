// A film's sound through the phone's headphones (27 Dec 2026). Loaded by lair.js when first needed; the PC side is
// lair-server listen.js. Two sides, on two devices signed in as the same person:
//   film  the screen that plays: says now and then where it is, and does what the phone asks (pause, skip)
//   ear   the phone: plays the film's sound as a file of its own and keeps itself where the film is
// "Where" is told by the PC's clock; each side first measures how far its own clock is from it.
let C;
const $ = (id) => document.getElementById(id);
const post = (base, id, what, body) => fetch(`${base}/api/listen/${id}/${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).then((r) => (r.ok ? r.json() : null), () => null);
export function init(deps) {
  C = deps;
  if (!document.querySelector('link[data-listen]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/listen.css?v=1'; l.dataset.listen = '1'; document.head.appendChild(l); }
}
// this device's clock against the PC's: a few quick questions, the fastest answer is the truest
async function clockOf(base) {
  let best = null;
  for (let i = 0; i < 6; i++) { const a = Date.now(); try { const { now } = await (await fetch(`${base}/api/listen/clock`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })).json(); const b = Date.now(); if (!best || b - a < best.took) best = { took: b - a, off: now - (a + b) / 2 }; } catch { /* the next one */ } }
  if (!best) throw new Error('Your PC did not answer.'); return best.off;
}

// ================= the screen that plays =================
let F = null; // { id, path, base, off, es, video, ears, muted, timer }
export const filming = () => !!F;
export const filmPath = () => F?.path || '';
export async function filmStart(path, video, first = true) {
  const keep = F; if (keep) { clearInterval(keep.timer); keep.es?.close(); }
  F = { path, video, ears: 0, muted: keep?.muted ?? null, undo: keep?.undo, born: Date.now() }; const f = F;
  try {
    f.id = (await C.postJSON('/api/listen', { path, voice: C.voiceOf?.(path) || '' })).id; f.base = await C.lane(); f.off = await clockOf(f.base).catch(() => 0);
  } catch (e) { if (F === f) { filmOff(f); F = null; C.onFilm(); } C.showToast(e.status === 404 ? 'Your PC is still getting this update. Try again in a few minutes.' : e.message, 'error'); return; }
  if (F !== f) { post(f.base, f.id, 'beat', { end: true }); return; } // closed meanwhile
  const tell = () => beat(f); f.undo?.(); const evs = ['play', 'playing', 'pause', 'waiting', 'seeked', 'ratechange']; evs.forEach((n) => video.addEventListener(n, tell)); f.undo = () => evs.forEach((n) => video.removeEventListener(n, tell));
  f.es = new EventSource(`${f.base}/api/listen/${f.id}/live?role=film`);
  f.es.onmessage = (e) => { const d = JSON.parse(e.data); if (F !== f) return; if (d.type === 'ears') ears(f, d.n); else if (d.type === 'act') { if (typeof d.playing === 'boolean') { if (d.playing) video.play().catch(() => {}); else video.pause(); } else if (d.by) video.currentTime = Math.max(0, Math.min((video.duration || 1e9) - 1, video.currentTime + d.by)); } else if (d.type === 'end') filmStop(false); };
  // the PC started again and forgot the room: a new one, once, and the phone finds it. If that fails the sound comes back here.
  f.es.onerror = () => { if (F !== f || f.es.readyState !== 2) return; if (Date.now() - f.born > 20_000) filmStart(f.path, f.video, false); else filmStop(false); };
  f.timer = setInterval(() => { if (f.ears) beat(f); }, 4000); tell(); C.onFilm();
  if (f.muted) setTimeout(() => { if (F === f && !f.ears) { back(f); f.muted = null; } }, 15_000); // the next episode, and the phone did not come along
  if (first) C.showToast('Now open The Lair on your phone: “Listen here” is on Home.', 'success');
}
function beat(f) { const v = f.video; if (!f.id || F !== f) return; post(f.base, f.id, 'beat', { t: v.currentTime, at: Date.now() + f.off, playing: !v.paused && !v.ended && !v.seeking && v.readyState >= 3, rate: v.playbackRate }); }
function ears(f, n) {
  if (n && !f.ears && f.muted === null) { f.muted = !f.video.muted; if (f.muted) { f.video.muted = true; C.showToast('Your phone has the sound. It is off here.'); } }
  if (!n && f.ears) { back(f); f.muted = null; }
  f.ears = n; if (n) beat(f); C.onFilm();
}
const back = (f) => { if (f.muted) f.video.muted = false; f.muted = false; };
const filmOff = (f) => { clearInterval(f.timer); f.es?.close(); f.undo?.(); back(f); };
export function filmStop(tell = true) { const f = F; if (!f) return; F = null; filmOff(f); if (tell && f.id) post(f.base, f.id, 'beat', { end: true }); C.onFilm(); }
export const filmState = () => (F ? { ears: F.ears, muted: F.video.muted } : null);
export function filmHere(on) { if (F) { F.video.muted = !on; F.muted = !on; } }

// ================= the phone =================
let E = null; // { id, name, base, off, es, audio, beat, mine, ready, lead }
const nudge = () => Number(C.store.get('lair.listen.nudge')) || 0;
export const listening = () => !!E;
export async function earOpen(room) {
  if (E) return; document.documentElement.classList.add('ls-open');
  const el = document.createElement('div'); el.className = 'ls'; el.id = 'ls'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Listening to the film');
  el.innerHTML = `<div class="ls-in"><span class="ls-k">Listening on this device</span><h2 class="ls-name"></h2><p class="ls-say" role="status">One moment…</p>
    <div class="ls-row"><button class="round" data-l="-10" aria-label="Back 10 seconds">−10</button><button class="ls-play" data-l="play" disabled aria-label="Listen"></button><button class="round" data-l="10" aria-label="On 10 seconds">+10</button></div>
    <div class="ls-nudge"><span>Lips and words</span><button class="pill-btn" data-l="late">Sound is late</button><b id="ls-n"></b><button class="pill-btn" data-l="early">Sound is early</button></div>
    <button class="btn" data-l="stop">Stop listening</button><p class="ls-note">Lock the phone if you like, it keeps going. Pausing here pauses the film.</p></div>`;
  document.body.appendChild(el); const audio = new Audio(); audio.preload = 'auto'; audio.preservesPitch = true;
  E = { ...room, el, audio, beat: null, on: false, mine: 0, lead: .15, jumped: 0 };
  el.addEventListener('click', press); wireAudio(E); paint(); await join(E, room);
}
async function join(e, room) {
  e.id = room.id; e.name = room.name; e.ready = false; e.el.querySelector('.ls-name').textContent = C.nameOf(room.path) || room.name;
  try { e.base ||= await C.lane(); e.off ??= await clockOf(e.base); } catch (x) { if (E === e) say(x.message); return; }
  if (E !== e) return; e.es?.close(); const es = new EventSource(`${e.base}/api/listen/${e.id}/live?role=ear`); e.es = es;
  es.onmessage = (m) => { const d = JSON.parse(m.data); if (E !== e || e.es !== es) return; if (d.type === 'beat') { e.beat = d.beat; follow(e); paint(); } else if (d.type === 'sound') look(e); else if (d.type === 'end') ended(e); };
  es.onerror = () => { if (E === e && e.es === es && es.readyState === 2) ended(e, true); };
  look(e);
}
// is the sound ready? The PC takes it out of the film the first time: seconds, or a minute or two for a long film
async function look(e) {
  clearTimeout(e.t); let s; try { s = await (await fetch(`${e.base}/api/listen/${e.id}/sound?info=1`, { cache: 'no-store' })).json(); } catch { s = {}; }
  if (E !== e || e.ready) return;
  if (s.state === 'ready') { e.ready = true; e.audio.src = `${e.base}/api/listen/${e.id}/sound`; e.audio.load(); media(e); if (e.on) begin(e); paint(); } else if (s.state === 'failed') say('Your PC could not take the sound out of this film.'); else { say(`Getting the sound ready${s.pct ? `, ${s.pct}%` : '…'}`); e.t = setTimeout(() => look(e), 2000); }
}
// where the film is at this moment
const place = (e) => { const b = e.beat; return b.t + (b.playing ? ((Date.now() + e.off - b.at) / 1000) * b.rate : 0) + nudge() * b.rate; };
function jump(e) { e.jumped = Date.now(); try { e.audio.currentTime = Math.max(0, place(e) + (e.beat.playing ? e.lead * e.beat.rate : 0)); } catch { /* not loaded yet */ } }
function begin(e) { e.on = true; if (e.beat) jump(e); e.mine++; e.audio.play().then(() => { e.mine--; if (E === e) { follow(e); paint(); } }, () => { e.mine--; if (E === e && e.audio.paused && e.beat?.playing) { e.on = false; paint(); } }); }
function follow(e) {
  const a = e.audio; const b = e.beat; if (!e.on || !e.ready || !b) return;
  if (!b.playing) { if (!a.paused) { e.mine++; a.pause(); setTimeout(() => { e.mine--; }, 120); } if (Math.abs(a.currentTime - place(e)) > .05) jump(e); return; }
  if (a.paused) { begin(e); return; }
  if (a.seeking || a.readyState < 3 || Date.now() - e.jumped < 1200) return;
  const off = a.currentTime - place(e); // more than nothing: the sound is ahead
  if (e.fresh !== e.jumped) { e.fresh = e.jumped; if (Math.abs(off) < 2) e.lead = Math.max(0, Math.min(1.5, e.lead - off)); } // how long a jump takes on this phone
  if (Math.abs(off) > .35) { jump(e); return; }
  if (Math.abs(off) > .06) e.fix = true; else if (Math.abs(off) < .02) e.fix = false;
  const want = b.rate * (e.fix ? 1 - Math.max(-.05, Math.min(.05, off * .5)) : 1); if (Math.abs(a.playbackRate - want) > .002) a.playbackRate = want;
}
function wireAudio(e) {
  e.tick = setInterval(() => follow(e), 700); e.audio.addEventListener('timeupdate', () => { if (Date.now() - (e.last || 0) > 600) { e.last = Date.now(); follow(e); } });
  e.audio.addEventListener('pause', () => { if (E === e && !e.mine && e.on && e.beat?.playing && !e.audio.ended) { act(e, { playing: false }); } }); // headphones taken out, a call: the film waits too
  e.vis = () => { if (document.visibilityState === 'visible' && E === e) { clockOf(e.base).then((o) => { e.off = o; follow(e); }, () => {}); } }; document.addEventListener('visibilitychange', e.vis);
}
const act = (e, b) => post(e.base, e.id, 'act', b);
function toggle(e) { if (!e.on) { if (!e.ready) return; begin(e); if (!e.beat?.playing) act(e, { playing: true }); paint(); return; } const go = !e.beat?.playing; if (go) { e.mine++; e.audio.play().catch(() => {}).finally(() => { e.mine--; }); } act(e, { playing: go }); }
function media(e) {
  if (!('mediaSession' in navigator)) return; const s = navigator.mediaSession; try { s.metadata = new MediaMetadata({ title: C.nameOf(E.path) || e.name, artist: 'Playing on your other screen' }); } catch { /* fine without */ }
  for (const [k, fn] of [['play', () => toggle(e)], ['pause', () => toggle(e)], ['seekbackward', () => act(e, { by: -10 })], ['seekforward', () => act(e, { by: 10 })]]) try { s.setActionHandler(k, fn); } catch { /* not this browser */ }
}
function press(ev) {
  const k = ev.target.closest('[data-l]')?.dataset.l; const e = E; if (!k || !e) return; C.haptic?.('tap');
  if (k === 'play') toggle(e); else if (k === 'stop') earClose(); else if (k === 'late' || k === 'early') { C.store.set('lair.listen.nudge', String(Math.max(-1, Math.min(1, Math.round((nudge() + (k === 'late' ? .05 : -.05)) * 100) / 100)))); if (e.on && e.beat?.playing) jump(e); paint(); } else act(e, { by: Number(k) });
}
const say = (t) => { const s = E?.el.querySelector('.ls-say'); if (s && s.textContent !== t) s.textContent = t; };
function paint() {
  const e = E; if (!e) return; const go = e.on && e.beat?.playing; const b = e.el.querySelector('.ls-play'); b.disabled = !e.ready; b.innerHTML = C.icon(go ? 'pause' : 'playf'); b.setAttribute('aria-label', go ? 'Pause the film' : e.on ? 'Play the film' : 'Listen');
  const n = nudge(); $('ls-n').textContent = n ? `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(2)} s` : '0'; e.el.classList.toggle('go', !!go);
  if (e.ready) say(!e.on ? 'Put your headphones on and press play' : go ? 'In step with the film' : 'The film is paused');
}
// The film was closed, or the next episode began: the next one is looked for, a few times
// again: only the line broke, so the same film may still be running
async function ended(e, again = false) {
  e.es?.close(); e.mine++; e.audio.pause(); setTimeout(() => { e.mine--; }, 120); say('Waiting for the film…');
  for (let i = 0; i < 6; i++) { await new Promise((r) => { setTimeout(r, 1500); }); if (E !== e) return; const r = await C.api('/api/listen').catch(() => null); if (E !== e) return; if (r?.id && (again || r.id !== e.id)) { e.path = r.path; e.beat = null; join(e, r); return; } }
  earClose(); C.showToast('The film was closed.');
}
export function earClose() {
  const e = E; if (!e) return; E = null; clearInterval(e.tick); clearTimeout(e.t); e.es?.close(); document.removeEventListener('visibilitychange', e.vis); e.audio.pause(); e.audio.removeAttribute('src'); e.audio.load(); e.el.remove(); document.documentElement.classList.remove('ls-open');
  if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; for (const k of ['play', 'pause', 'seekbackward', 'seekforward']) try { navigator.mediaSession.setActionHandler(k, null); } catch { /* fine */ } }
  C.onEar?.();
}
// for tests: how far the sound is from the film
export const gap = () => (E?.beat ? { off: E.audio.currentTime - place(E), rate: E.audio.playbackRate, paused: E.audio.paused, lead: E.lead } : null);
