// ibadhasan.com/live#<link>: the page behind a live broadcast started in The Lair. No sign-in.
//   #<link>               watch: the programme as it happens, from the owner's home PC (lair-server live.js)
//   #cam-<link>-<key>     be one of its cameras: this device films and sends (js/live-cam.js)
import { play } from './live-play.js?v=1';
import { camera, canBroadcast } from './live-cam.js?v=1';

// on a computer used for building the site, ?pc= may point at a copy of the PC's program
const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
const PC = (local && new URLSearchParams(location.search).get('pc')) || 'https://vault.ibadhasan.com';
const hash = (() => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } })();
const cam = /^cam-([A-Za-z0-9]{24})-([A-Za-z0-9]{20})$/.exec(hash);
const id = cam ? cam[1] : /^[A-Za-z0-9]{24}$/.test(hash) ? hash : '';
const $ = (x) => document.getElementById(x);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const video = $('video'); const card = $('card'); const bar = $('bar');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (title, text, button) => {
  card.hidden = false;
  card.innerHTML = `<h1>${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}${button ? `<button class="lvp-btn" id="go">${esc(button)}</button>` : ''}`;
  return $('go');
};
const pill = (text, kind) => { $('pill').hidden = !text; $('pill-text').textContent = text || ''; $('dot').className = `lvp-dot ${kind || ''}`; };
const people = (n) => (n === 1 ? '1 watching' : `${n} watching`);
async function ask(path) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12_000);
  try { const r = await fetch(PC + path, { cache: 'no-store', signal: ctl.signal }); let d = {}; try { d = await r.json(); } catch { /* no words */ } return { status: r.status, ...d }; }
  catch { return { status: 0 }; } finally { clearTimeout(t); }
}
const wrong = (a) => {
  if (a.status === 429) return say('Too many tries', 'Wait 15 minutes, then open the link again.');
  if (a.status === 410) return say('The broadcast has ended', 'Thank you for watching.');
  if (a.status === 404 || a.status === 401) return say('This link does not work', 'It may have been typed wrong, or the broadcast is long over.');
  return null;
};

// ---------- watching ----------
async function watch() {
  const me = Math.random().toString(36).slice(2, 14);
  let player = null; let title = 'Live'; let seen = false;
  const full = $('full'); const sound = $('sound');
  const canFull = !!(document.fullscreenEnabled || video.webkitEnterFullscreen);
  full.onclick = () => {
    const box = $('stage');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (box.requestFullscreen) box.requestFullscreen().catch(() => {});
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
  };
  sound.onclick = () => { video.muted = false; video.play().catch(() => {}); sound.hidden = true; };
  video.addEventListener('volumechange', () => { if (!video.muted) sound.hidden = true; });
  video.addEventListener('click', () => { if (video.paused) video.play().catch(() => {}); });
  const over = () => { player?.stop(); player = null; video.hidden = true; bar.hidden = true; pill(''); document.title = `${title} · ended`; say('The broadcast has ended', 'Thank you for watching.'); };
  // before the first picture: the PC is asked now and then, nothing else runs
  for (let n = 0; ; n++) {
    const a = await ask(`/api/live/${id}/info`);
    if (a.title) { title = a.title; $('name').textContent = title; document.title = `${title} · Live`; }
    if (a.state === 'ended') return over();
    if (a.state === 'live') break;
    if (wrong(a)) return;
    if (a.status === 0 || a.status >= 500) { say(seen ? title : 'Live', 'The line to the broadcast is not answering. Trying again…'); await sleep(Math.min(15_000, 3000 + n * 1000)); continue; }
    seen = true; pill('Starting soon', 'soon');
    say(title, 'Starting soon. Keep this page open: the picture comes by itself.');
    await sleep(document.hidden ? 12_000 : 4000);
  }
  card.hidden = true; card.innerHTML = ''; video.hidden = false; bar.hidden = false; sound.hidden = false; full.hidden = !canFull;
  pill('LIVE', 'live');
  let count = -1;
  const watching = (n) => { if (n !== count) { count = n; pill(n > 0 ? `LIVE · ${people(n)}` : 'LIVE', 'live'); } };
  player = play(video, `${PC}/api/live/${id}/live.m3u8?v=${me}`, {
    watching,
    on: (s) => {
      if (s === 'ended' || s === 'gone') over();
      else if (s === 'wait') $('note').textContent = 'Waiting for the picture…';
      else if (s === 'live') $('note').textContent = '';
      else if (s === 'error') { video.hidden = true; bar.hidden = true; pill(''); const b = say(title, 'The picture stopped coming. The line may be down.', 'Try again'); if (b) b.onclick = () => location.reload(); }
    },
  });
  if (player.native) {
    // the phone plays the list itself, with its own buttons; the count and the end are asked for now and then
    video.controls = true; full.hidden = true;
    (async () => { while (player) { await sleep(20_000); if (!player || document.hidden) continue; const a = await ask(`/api/live/${id}/info`); if (!player) return; if (a.state === 'ended' && (video.ended || video.paused)) return over(); if (typeof a.viewers === 'number') watching(a.viewers); } })();
  }
}

// ---------- being a camera ----------
async function film() {
  const key = cam[2];
  const a = await ask(`/api/live/${id}/state?key=${key}`);
  if (wrong(a)) return;
  if (!a.me) return say('The broadcast is not answering', 'Check the connection, then open the link again.', 'Try again')?.addEventListener('click', () => location.reload());
  const mine = (a.cams || []).find((c) => c.n === a.me) || {};
  $('name').textContent = `${a.title} · ${mine.label || `Camera ${a.me}`}`; document.title = `${mine.label || 'Camera'} · Live`;
  if (!canBroadcast()) return say('This browser cannot film', 'Open the link in Safari on an iPhone, or in Chrome on an Android phone.');
  document.body.classList.add('lvp-cam');
  bar.innerHTML = '<button class="lvp-btn ghost" id="flip">Flip</button><button class="lvp-btn ghost" id="mic">Mute</button><span class="lvp-gap"></span><button class="lvp-btn ghost" id="stop">Stop</button>';
  let c = null;
  const paint = (s) => {
    if (s.state === 'live' || s.state === 'slow') {
      pill(s.air ? 'ON AIR' : 'Standing by', s.air ? 'live' : 'soon');
      $('note').textContent = s.text || (s.state === 'slow' ? 'The line is slow. The picture is sent lighter.' : s.air ? `Viewers see this camera${s.viewers ? ` · ${people(s.viewers)}` : ''}.` : 'Sending. The director chooses when this camera is on air.');
    } else if (s.state === 'asking') { pill(''); $('note').textContent = 'Allow the camera and the microphone when the phone asks.'; }
    else {
      pill(''); video.hidden = true; bar.hidden = true; $('note').textContent = '';
      if (s.state === 'ended') say('The broadcast has ended', 'This camera has stopped.');
      else begin(s.state === 'error' ? s.text : '');
    }
  };
  function begin(text) {
    const b = say(a.title, text || 'This phone becomes a camera of the broadcast. Hold it sideways for a wide picture, and keep this page open and the screen on.', 'Start the camera');
    b.onclick = async () => {
      card.hidden = true; video.hidden = false;
      c = camera({ base: PC, id, n: a.me, key, video, on: paint });
      if (await c.start()) bar.hidden = false;
    };
  }
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !c) return;
    if (b.id === 'flip') c.flip();
    else if (b.id === 'mic') { const m = c.mute(!c.info().muted); b.textContent = m ? 'Unmute' : 'Mute'; b.classList.toggle('on', m); }
    else if (b.id === 'stop') c.stop();
  });
  // leaving with the camera going asks first
  window.addEventListener('beforeunload', (e) => { if (c && c.info().going) { e.preventDefault(); e.returnValue = ''; } });
  begin('');
}

if (!id) say('This link does not work', 'It may have been typed wrong.');
else if (cam) film();
else watch();
window.addEventListener('hashchange', () => location.reload());
