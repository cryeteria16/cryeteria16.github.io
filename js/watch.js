// ibadhasan.com/watch#<link>: the page behind a Watch together link Ibad made in The Lair (Watchables).
// No sign-in. It gets ONE video from the owner's home PC (lair-server together.js) and stays in step with everyone
// else on the link: play, pause or move here and it happens for them, and the other way round (js/together.js).
import { join } from './together.js?v=2';
import { carryOn } from './carry.js?v=1';

const PC = 'https://vault.ibadhasan.com';
const id = (() => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } })();
const $ = (x) => document.getElementById(x);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const video = $('video'); const card = $('card');
// "Show.Name.S02E16.The.Title.1080p.x264.mkv" -> "Show Name · S2 E16", "Inception.2010.1080p.mp4" -> "Inception (2010)"
function nice(name) {
  let s = String(name || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[._]+/g, ' ');
  const ep = s.match(/^(.*?)\bS(\d{1,2})\s*E(\d{1,3})\b/i);
  if (ep) return `${ep[1].replace(/[-\s]+$/, '').trim() || 'Episode'} · S${Number(ep[2])} E${Number(ep[3])}`;
  s = s.replace(/\b(2160p|1080p|720p|480p|4k|uhd|hdr|bluray|blu ray|brrip|bdrip|web ?dl|webrip|hdtv|dvdrip|x26[45]|h ?26[45]|hevc|aac|ac3|dts|10bit|remux|yify|yts|extended|unrated|remastered|imax|repack|proper|theatrical)\b.*$/i, '').trim();
  const y = s.match(/^(.*?)[\s(]+((?:19|20)\d{2})\)?\s*$/);
  return y && y[1].trim() ? `${y[1].trim()} (${y[2]})` : s || 'Video';
}
const say = (title, text, again) => {
  clearInterval(looking); video.hidden = true; card.hidden = false; card.style.backgroundImage = '';
  card.innerHTML = `<div class="words"><h1>${esc(title)}</h1><p>${esc(text)}</p>${again ? '<button class="btn ghost" id="again">Try again</button>' : ''}</div>`;
  if (again) $('again').onclick = start;
};
// subtitles: .srt or .vtt text from the PC, turned into the kind browsers read
const toVtt = (t) => (/^\uFEFF?WEBVTT/.test(t) ? t : `WEBVTT\n\n${t.replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2')}`);
async function subs(list) {
  for (const s of (list || []).slice(0, 4)) {
    try {
      const r = await fetch(PC + s.url); if (!r.ok) continue;
      const tr = document.createElement('track'); tr.kind = 'subtitles'; tr.label = s.label || 'Subtitles'; if (s.lang) tr.srclang = s.lang;
      tr.src = URL.createObjectURL(new Blob([toVtt(await r.text())], { type: 'text/vtt' })); video.appendChild(tr);
    } catch { /* this one is skipped */ }
  }
}

let room = null; let here = []; let flash = 0; let looking = 0;
// before joining: who is there and where in the film they are. How long it is comes from the film's own first bytes.
const names = (l) => (l.length < 2 ? `${l[0]} is here` : `${l.length === 2 ? l.join(' and ') : `${l.slice(0, l.length === 3 ? 2 : 1).join(', ')} and ${l.length === 3 ? l[2] : `${l.length - 1} others`}`} are here`);
const span = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
function paintFilm(d, got) {
  const box = $('film'); if (!box) return;
  const s = d.state || {}; const t = Math.max(0, (Number(s.t) || 0) + (s.playing ? (d.now - s.at + Date.now() - got) / 1000 : 0));
  const len = Number.isFinite(video.duration) ? video.duration : 0; const part = len ? Math.min(1, t / len) : 0; const l = (d.here || []).filter(Boolean);
  box.classList.toggle('bare', !len);
  box.innerHTML = `<i style="width:${(part * 100).toFixed(2)}%"></i>${l.length ? `<b>${esc(names(l))}</b>` : ''}<em>${t < 30 ? 'At the start' : `${span(t)} in`}</em>${len ? `<small>${span(len)}</small>` : ''}`;
  const b = box.querySelector('b'); if (b) b.style.left = `${Math.max(0, Math.min(box.clientWidth - b.offsetWidth, part * box.clientWidth - b.offsetWidth / 2))}px`; // over the spot, never off the screen
}
const who = () => { $('who').hidden = !room; $('who-text').textContent = here.length <= 1 ? 'Only you here yet' : `${here.length} watching`; };
const note = (text) => { $('note').textContent = text; clearTimeout(flash); flash = setTimeout(() => { $('note').textContent = 'Play, pause or move the film: it does the same for everyone on this link.'; }, 4500); };

async function start() {
  if (!/^[A-Za-z0-9_-]{22,40}$/.test(id)) return say('This link is not complete', 'Check that the whole link was copied, including the part after #.');
  card.innerHTML = '<div class="words"><p>Opening…</p></div>';
  let res;
  try { res = await fetch(`${PC}/api/together/${id}`, { cache: 'no-store' }); }
  catch { return navigator.onLine === false ? say('No internet connection', 'This device is not connected to the internet. Connect it, then try again.', true) : say('Can’t reach it right now', 'This video is kept on a home computer that is asleep or offline at the moment. Try again later.', true); }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return say(res.status === 404 ? 'This link is not working any more' : res.status === 429 ? 'Too many tries' : 'This did not open', res.status === 404 ? 'It was closed, or its day is over. Ask for a new link.' : d.error || (res.status === 429 ? 'Wait a few minutes, then try again.' : 'The home computer this video is on answered, but could not open it just now. Try again in a minute.'), res.status >= 500 || res.status === 429);
  const v = d.item; const title = nice(v.name);
  $('name').textContent = title; document.title = `${title} · Watch together`;
  if (v.preview) card.style.backgroundImage = `url("${PC + v.preview}")`;
  let mine = ''; try { mine = localStorage.getItem('wt.name') || ''; } catch { /* private mode */ }
  card.innerHTML = `<div class="words"><h1>${esc(title.replace(/ \(\d{4}\)$/, ''))}</h1><p>Ibad asked you to watch along. No sign-in needed.</p>
    <div class="join"><button class="btn" id="go"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4l14 8-14 8z"/></svg>Join them</button><input id="me" type="text" maxlength="24" autocomplete="given-name" aria-label="Your name" placeholder="Your name" value="${esc(mine)}"></div></div><div class="film" id="film"></div>`;
  let at = d; let got = Date.now(); const paint = () => paintFilm(at, got); paint();
  video.addEventListener('loadedmetadata', paint, { once: true }); window.addEventListener('resize', paint); video.src = PC + (v.play || v.url);
  clearInterval(looking); let turn = 0;
  looking = setInterval(async () => { // the line moves on; who is there is asked every 30 seconds, only while this is on screen
    if (document.hidden || card.hidden) return; if (++turn % 3 === 0) { try { const r = await fetch(`${PC}/api/together/${id}`, { cache: 'no-store' }); if (r.ok) { at = await r.json(); got = Date.now(); } } catch { /* the next time */ } } paint();
  }, 10_000);
  $('go').onclick = () => {
    const name = $('me').value.trim().slice(0, 24); try { localStorage.setItem('wt.name', name); } catch { /* fine */ }
    clearInterval(looking); card.hidden = true; video.hidden = false;
    bgPlay(title, v.preview ? PC + v.preview : '');
    if (v.preview) video.poster = PC + v.preview;
    subs(v.subs);
    room = join({ base: PC, id, video, name: name || 'Guest', onEvent: (e) => {
      if (e.here) { here = e.here; who(); }
      if (e.joined) note(`${e.joined} joined`);
      if (e.left) note(`${e.left} left`);
      if (e.by) note(`${e.by} ${e.playing ? 'pressed play' : 'paused'}`);
      if (e.blocked) note('Tap play to join in.');
      if (e.lost) { $('dot').classList.add('off'); note('Connection lost. Trying again…'); }
      if (e.back) { $('dot').classList.remove('off'); note('Connected again.'); }
      if (e.end) { room = null; who(); video.pause(); video.removeAttribute('src'); video.load(); say('Watching together has ended', e.why || 'The link was closed.'); }
    } });
    who(); note('You are in.');
  };
  $('me').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('go').click(); });
}
carryOn(video, { live: () => room, lost: () => note('Connection lost. The film carries on by itself.'), back: () => note('Playing again.'), failed: (gone) => note(gone ? 'The home computer did not come back. Press Play to try again.' : 'This device could not play the video. Try another browser or device.') });
window.addEventListener('pagehide', () => room?.leave());
start();

// Background play (20 Dec 2026): the film keeps sounding with the phone locked or another app in front. The
// browser pauses a video the moment the page is hidden; that one pause is answered with play again, quickly enough that
// the others in the room are never told of it. The lock screen gets the name and play / pause.
function bgPlay(title, pic) {
  const bg = { hid: 0, was: false, paused: 0 };
  const again = () => { if (!video.ended && !document.pictureInPictureElement) video.play().catch(() => {}); };
  video.addEventListener('play', () => {
    const ms = navigator.mediaSession; if (!ms) return;
    const on = (name, fn) => { try { ms.setActionHandler(name, fn); } catch { /* not this browser */ } };
    try { if (typeof MediaMetadata !== 'undefined') ms.metadata = new MediaMetadata({ title, artist: 'Watch together', artwork: pic ? [{ src: pic, sizes: '640x360' }] : [] }); } catch { /* no card */ }
    on('play', () => video.play().catch(() => {})); on('pause', () => { bg.was = false; video.pause(); });
    on('seekbackward', () => { video.currentTime = Math.max(0, video.currentTime - 10); }); on('seekforward', () => { video.currentTime = Math.min(video.duration || 1e9, video.currentTime + 10); });
    on('seekto', (e) => { if (Number.isFinite(e.seekTime)) video.currentTime = e.seekTime; });
    place();
  });
  const place = () => { const ms = navigator.mediaSession; if (!ms || !ms.setPositionState || !video.duration || !Number.isFinite(video.duration)) return; try { ms.setPositionState({ duration: video.duration, playbackRate: video.playbackRate || 1, position: Math.min(video.currentTime, video.duration) }); } catch { /* not this browser */ } };
  for (const n of ['loadedmetadata', 'seeked', 'ratechange', 'pause', 'playing']) video.addEventListener(n, place);
  video.addEventListener('pause', () => { bg.paused = Date.now(); if (bg.was && document.hidden && Date.now() - bg.hid < 1500) { bg.was = false; again(); } });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { bg.was = false; return; }
    bg.hid = Date.now(); bg.was = !video.paused;
    if (video.paused && video.currentTime > 0 && Date.now() - bg.paused < 250) again();
  });
}
