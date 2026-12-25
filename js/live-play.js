// Plays a live list of two-second pieces (HLS with fMP4 pieces, written by lair-server live.js) in a <video>.
// Safari (iPhone, iPad, Mac) plays such a list by itself. Everywhere else the pieces are fetched here and handed to the browser's
// MediaSource: one buffer in "sequence" mode, so pieces from different cameras simply follow one another, with the
// new camera's start piece put in at every break.
export const TYPE_AV = 'video/mp4; codecs="avc1.640028,mp4a.40.2"'; // the programme: picture and sound
export const TYPE_V = 'video/mp4; codecs="avc1.42c01e"'; // a camera's small preview: picture only

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the list as the server writes it -> [{ seq, uri, map, cut, dur }]
export function parse(text) {
  const out = []; let seq = 0; let map = ''; let cut = false; let dur = 2; let ended = false; let watching = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = Number(line.slice(22)) || 0;
    else if (line.startsWith('#EXT-X-MAP:')) map = (line.match(/URI="([^"]+)"/) || [])[1] || '';
    else if (line === '#EXT-X-DISCONTINUITY') cut = true;
    else if (line.startsWith('#EXTINF:')) dur = parseFloat(line.slice(8)) || 2;
    else if (line === '#EXT-X-ENDLIST') ended = true;
    else if (line.startsWith('#WATCHING:')) watching = Number(line.slice(10)) || 0;
    else if (!line.startsWith('#')) { out.push({ seq, uri: line, map, cut, dur }); seq++; cut = false; }
  }
  return { list: out, ended, watching };
}

// play(video, url, { type, back, on, watching }) -> { stop(), delay(), native }
//   back: how many pieces behind the newest it begins (2 = about five seconds behind the camera)
//   on(state): 'wait' (no picture yet), 'live', 'ended', 'gone' (the link no longer answers), 'error'
//   watching(n): how many are watching, read from the list (not told where the browser plays the list by itself)
export function play(video, url, { type = TYPE_AV, back = 2, on = () => {}, watching = () => {} } = {}) {
  let stopped = false; let state = ''; let timer = 0; let ms = null; let src = '';
  const say = (s) => { if (!stopped && s !== state) { state = s; on(s); } };
  // Safari plays such a list by itself and does it well, so there it is left to it (an iPhone has no other way)
  const apple = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\/|OPR\/|Android/.test(navigator.userAgent) && !!video.canPlayType('application/vnd.apple.mpegurl');
  const MS = !apple && window.MediaSource && MediaSource.isTypeSupported(type) ? window.MediaSource : null;

  // ---- the browser plays the list by itself (iPhone) ----
  if (!MS) {
    let tries = 0;
    const begin = () => { if (stopped) return; video.src = url; video.load(); video.play().catch(() => {}); };
    const onPlaying = () => { tries = 0; say('live'); };
    const onEnded = () => say('ended');
    const onError = () => { if (stopped) return; say('wait'); tries++; timer = setTimeout(begin, Math.min(8000, 1500 * tries)); };
    video.addEventListener('playing', onPlaying); video.addEventListener('ended', onEnded); video.addEventListener('error', onError);
    say('wait'); begin();
    return {
      stop() { stopped = true; clearTimeout(timer); video.removeEventListener('playing', onPlaying); video.removeEventListener('ended', onEnded); video.removeEventListener('error', onError); video.removeAttribute('src'); video.load(); },
      delay: () => null, native: true,
    };
  }

  // ---- the pieces are fetched here ----
  let sb = null; let last = -1; let curMap = ''; let got = 0; let done = false; let lastT = -1; let stuck = 0; let fails = 0; let hold = false;
  const ctl = new AbortController();
  const idle = () => (sb.updating ? new Promise((r) => sb.addEventListener('updateend', r, { once: true })) : Promise.resolve());
  const bytes = async (u) => { const r = await fetch(u, { signal: ctl.signal }); if (!r.ok) throw Object.assign(new Error('piece'), { status: r.status }); return r.arrayBuffer(); };
  const end = () => { const b = sb.buffered; return b.length ? b.end(b.length - 1) : 0; };
  async function put(buf) {
    for (let n = 0; n < 2; n++) {
      await idle();
      try { sb.appendBuffer(buf); await idle(); return; }
      catch (e) {
        if (e.name !== 'QuotaExceededError' || n) throw e;
        // full: what was already watched goes
        const b = sb.buffered; if (b.length && video.currentTime - b.start(0) > 4) { sb.remove(b.start(0), video.currentTime - 3); await idle(); }
      }
    }
  }
  async function round() {
    const r = await fetch(url, { cache: 'no-store', signal: ctl.signal });
    if (r.status === 404 || r.status === 410 || r.status === 401) { say(got ? 'ended' : 'gone'); done = true; return; }
    if (!r.ok) throw new Error('list');
    const { list, ended, watching: n } = parse(await r.text());
    if (n !== null) watching(n);
    if (!list.length) { if (ended) { say('ended'); done = true; } else say('wait'); return; }
    let from = list.findIndex((e) => e.seq > last);
    if (last < 0) from = Math.max(0, list.length - Math.max(1, back)); // a newcomer begins near the newest piece
    let jumped = last >= 0 && from >= 0 && list[from].seq > last + 1; // fell so far behind that pieces were missed
    for (let i = from; i >= 0 && i < list.length && !stopped; i++) {
      const e = list[i];
      if (e.map !== curMap || e.cut || jumped) {
        await idle();
        if (got) { try { sb.abort(); } catch { /* nothing was being read */ } }
        await put(await bytes(new URL(e.map, r.url || url).href));
        curMap = e.map; jumped = false;
      }
      let piece;
      try { piece = await bytes(new URL(e.uri, r.url || url).href); }
      catch (err) { if (err.status !== 410 && err.status !== 404) throw err; last = e.seq; jumped = true; continue; } // it went before it was fetched: on to the next
      await put(piece);
      last = e.seq; got++;
      if (got === 1) { const b = sb.buffered; if (b.length) video.currentTime = b.start(0); video.play().catch(() => {}); }
    }
    if (ended) { await idle(); try { ms.endOfStream(); } catch { /* closed already */ } done = true; hold = false; video.playbackRate = 1; return; }
    if (hold && end() - video.currentTime >= 3) { hold = false; video.playbackRate = 1; } // enough again: on it goes
    // kept near the newest piece, and tidy behind
    const b = sb.buffered;
    if (b.length) {
      const e = end(); const t = video.currentTime;
      if (e - t > 12) video.currentTime = e - 4;
      else if (!video.paused && t === lastT && e - t > 0.3) { if (++stuck >= 2) { for (let i = 0; i < b.length; i++) if (b.start(i) > t) { video.currentTime = b.start(i) + 0.05; break; } stuck = 0; } }
      else stuck = 0;
      lastT = video.currentTime;
      if (t - b.start(0) > 40 && !sb.updating) { sb.remove(b.start(0), t - 20); await idle(); }
    }
  }
  async function loop() {
    while (!stopped && !done) {
      try { await round(); fails = 0; }
      catch (e) { if (stopped) return; if (++fails > 20) { say('error'); return; } }
      await sleep(fails ? Math.min(6000, 1200 * fails) : 1500);
    }
  }
  const onPlaying = () => say('live');
  const onEnded = () => say('ended');
  // the picture stopped: over a small hole between two cameras it steps across; with nothing left it waits until
  // three seconds are there again, so that it does not stop at every piece from then on
  const onWaiting = () => {
    if (!sb || stopped || done) return;
    const b = video.buffered; const t = video.currentTime;
    for (let i = 0; i < b.length; i++) if (b.start(i) > t && b.start(i) - t < 1.5) { video.currentTime = b.start(i) + 0.02; return; }
    if (got && end() - t < 0.4) { hold = true; video.playbackRate = 0; }
  };
  video.addEventListener('playing', onPlaying); video.addEventListener('ended', onEnded); video.addEventListener('waiting', onWaiting);
  ms = new MS(); src = URL.createObjectURL(ms); video.src = src;
  say('wait');
  ms.addEventListener('sourceopen', () => {
    if (stopped || sb) return;
    try { sb = ms.addSourceBuffer(type); sb.mode = 'sequence'; } catch { say('error'); return; }
    loop();
  }, { once: true });
  return {
    stop() { stopped = true; ctl.abort(); video.removeEventListener('playing', onPlaying); video.removeEventListener('ended', onEnded); video.removeEventListener('waiting', onWaiting); video.playbackRate = 1; try { video.removeAttribute('src'); video.load(); } catch { /* gone */ } try { URL.revokeObjectURL(src); } catch { /* gone */ } },
    // seconds of film waiting to be shown (how far behind the newest fetched piece the picture is)
    delay: () => (sb && sb.buffered.length ? end() - video.currentTime : null), native: false,
  };
}
