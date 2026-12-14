// ibadhasan.com/watch#<link>: the page behind a Watch together link Ibad made in The Lair (Watchables).
// No sign-in. It gets ONE video from his home PC (lair-server together.js) and stays in step with everyone
// else on the link: play, pause or move here and it happens for them, and the other way round (js/together.js).
import { join } from './together.js?v=1';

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
  s = s.replace(/\b(2160p|1080p|720p|480p|4k|uhd|hdr|bluray|blu ray|brrip|bdrip|web ?dl|webrip|hdtv|dvdrip|x26[45]|h ?26[45]|hevc|aac|ac3|dts|10bit|remux|yify|yts)\b.*$/i, '').trim();
  const y = s.match(/^(.*?)[\s(]+((?:19|20)\d{2})\)?\s*$/);
  return y && y[1].trim() ? `${y[1].trim()} (${y[2]})` : s || 'Video';
}
const say = (title, text, again) => {
  video.hidden = true; card.hidden = false; card.style.backgroundImage = '';
  card.innerHTML = `<h1>${esc(title)}</h1><p>${esc(text)}</p>${again ? '<button class="btn ghost" id="again">Try again</button>' : ''}`;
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

let room = null; let here = []; let flash = 0;
const who = () => { $('who').hidden = !room; $('who-text').textContent = here.length <= 1 ? 'Only you here yet' : `${here.length} watching`; };
const note = (text) => { $('note').textContent = text; clearTimeout(flash); flash = setTimeout(() => { $('note').textContent = 'Play, pause or move the film: it does the same for everyone on this link.'; }, 4500); };

async function start() {
  if (!/^[A-Za-z0-9_-]{22,40}$/.test(id)) return say('This link is not complete', 'Check that the whole link was copied, including the part after #.');
  card.innerHTML = '<p>Opening…</p>';
  let res;
  try { res = await fetch(`${PC}/api/together/${id}`, { cache: 'no-store' }); }
  catch { return say('Can’t reach it right now', 'This video is kept on a home computer that is asleep or offline at the moment. Try again later.', true); }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return say(res.status === 404 ? 'This link is not working any more' : 'Something went wrong', res.status === 404 ? 'Ask for a new link.' : d.error || `Error ${res.status}`, res.status >= 500 || res.status === 429);
  const v = d.item; const title = nice(v.name);
  $('name').textContent = title; document.title = `${title} · Watch together`;
  if (v.preview) card.style.backgroundImage = `url("${PC + v.preview}")`;
  let mine = ''; try { mine = localStorage.getItem('wt.name') || ''; } catch { /* private mode */ }
  card.innerHTML = `<h1>${esc(title)}</h1><p>You are invited to watch this together. When anyone plays, pauses or moves the film, it does the same for everyone.</p>
    <input id="me" type="text" maxlength="24" autocomplete="given-name" placeholder="Your name (optional)" value="${esc(mine)}"><button class="btn" id="go">Join</button>`;
  $('go').onclick = () => {
    const name = $('me').value.trim().slice(0, 24); try { localStorage.setItem('wt.name', name); } catch { /* fine */ }
    card.hidden = true; video.hidden = false;
    if (v.preview) video.poster = PC + v.preview;
    video.src = PC + (v.play || v.url); subs(v.subs);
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
video.addEventListener('error', () => { if (video.getAttribute('src') && room) note('This device could not play the video. Try another browser or device.'); });
window.addEventListener('pagehide', () => room?.leave());
start();
