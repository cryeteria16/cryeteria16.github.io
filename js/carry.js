// A film or song that loses its line carries on by itself (23 Dec 2026, found while checking the players).
// When the PC restarts (its own updates do that) or a phone goes from Wi-Fi to mobile data, the browser gives the video
// up with an error, and from then on Play does nothing: the button says playing and the picture stands still until the
// video is closed and opened again. Here the PC is asked for two bytes of the same file now and then; the moment it
// answers, the file is loaded again at the same second and plays on.
//
// carryOn(el, { live, lost, back, failed })
//   live    true while this player has something on (closed: everything here stops)
//   lost    the line went and the PC does not answer yet; it is being tried again (said once, not for a short hiccup)
//   back    it plays again
//   failed(gone)  given up: gone = true when it had played and the PC did not come back (Play tries again), false when the
//             file itself cannot be played or is refused
// Only for files that come from the PC: a copy kept on the device has no line to lose.
const WAITS = [1500, 2500, 4000, 6000, 8000]; const LONG = 10000; const GIVE_UP = 4 * 60_000;
const STUCK = 20_000; // no sound, no bytes for this long: the line is dead although the browser has not said so

export function carryOn(el, { live, lost = () => {}, back = () => {}, failed = () => {} }) {
  let on = false; let n = 0; let since = 0; let timer = 0; let stuck = 0; let asking = null;
  let src = ''; let at = 0; let play = false; let good = ''; let pausedAt = 0; let errAt = 0; let reloads = 0; let told = false; let going = false;
  const now = () => el.currentSrc || el.src || '';
  const remote = () => /^https?:/.test(now()) && !/\/_video\//.test(now());
  const quiet = () => { clearTimeout(timer); clearTimeout(stuck); asking?.abort(); asking = null; };
  const stop = () => { quiet(); on = false; n = 0; delete el.dataset.line; };

  // does the PC hand this file out right now? 'yes', 'no' (not for us, or gone) or 'later'
  async function ask() {
    asking?.abort(); const mine = asking = new AbortController(); const cut = setTimeout(() => mine.abort(), 8000);
    try {
      const r = await fetch(src, { headers: { Range: 'bytes=0-1' }, cache: 'no-store', signal: mine.signal });
      r.body?.cancel().catch(() => {});
      return r.ok ? 'yes' : r.status >= 500 || r.status === 408 || r.status === 429 ? 'later' : 'no';
    } catch { return 'later'; } finally { clearTimeout(cut); if (asking === mine) asking = null; }
  }
  function begin() {
    if (on) return;
    on = true; told = false; n = 0; since = Date.now(); src = now(); el.dataset.line = 'lost'; // (js/together.js tells a room nothing meanwhile)
    if (el.currentTime > 0) at = el.currentTime;
    clearTimeout(timer); timer = setTimeout(tryNow, 400);
  }
  async function tryNow() {
    clearTimeout(timer);
    if (!on) return;
    if (!live() || now() !== src) return stop();
    const a = await ask();
    if (!on || !live() || now() !== src) return;
    if (a === 'yes') return again();
    if (a === 'no') { stop(); return failed(false); }
    if (!told) { told = true; lost(); }
    if (Date.now() - since > GIVE_UP) { stop(); el.pause(); return failed(true); } // (paused, so the next press is Play)
    timer = setTimeout(tryNow, WAITS[n++] || LONG);
  }
  function again() {
    const rate = el.playbackRate; const t = at; reloads++;
    // subtitles that were on stay on: loading again leaves the <track>s, but some browsers forget which one showed
    const showing = [...el.textTracks].map((x) => x.mode);
    const ready = () => {
      el.removeEventListener('loadedmetadata', ready);
      if (t > 0.5 && t < (el.duration || Infinity) - 1) el.currentTime = t;
      el.playbackRate = rate; showing.forEach((m, i) => { if (el.textTracks[i] && el.textTracks[i].mode !== m) el.textTracks[i].mode = m; });
    };
    el.addEventListener('loadedmetadata', ready);
    errAt = Date.now(); // the pause that loading causes is not the owner's
    el.load();
    if (play) el.play().catch(() => {}); else { stop(); back(); }
    // loaded, yet nothing comes: look again
    clearTimeout(timer); timer = setTimeout(() => { if (on) tryNow(); }, 15000);
  }

  el.addEventListener('loadedmetadata', () => { good = now(); });
  el.addEventListener('pause', () => { going = false; if (Date.now() - errAt < 500) return; pausedAt = Date.now(); clearTimeout(stuck); if (on) play = false; });
  el.addEventListener('timeupdate', () => {
    if (el.error || el.seeking || !el.currentTime) return;
    if (on && !el.paused && el.readyState > 2 && Math.abs(el.currentTime - at) < 600 && el.currentTime > at + 0.1) { stop(); back(); }
    if (!on) { at = el.currentTime; if (reloads && el.readyState > 2) reloads = 0; }
  });
  // Play after it was given up, or while it waits: try at once
  el.addEventListener('play', () => { going = true; play = true; if (el.error && good === now() && remote() && live()) { if (on) { n = 0; if (!asking) tryNow(); } else begin(); } });
  el.addEventListener('error', () => {
    errAt = Date.now();
    if (!el.getAttribute('src') || !live()) return;
    const wasPlaying = going || Date.now() - pausedAt < 400; // (el.paused already says yes here: the browser pauses a video it gives up)
    if (!on) play = wasPlaying;
    if (!remote()) return failed(false);
    if (on) { clearTimeout(timer); if (reloads > 6) { stop(); el.pause(); return failed(true); } timer = setTimeout(tryNow, 2500); return; }
    if (good === now()) { reloads = 0; if (play) begin(); return; } // it did play here: only the line is gone (paused: Play tries again)
    // never got going: is the PC away, or can this device not play the file?
    src = now(); ask().then((a) => {
      if (now() !== src || !live()) return;
      if (a === 'later') { at = 0; const t = Number(el.dataset.resume) || 0; begin(); at = t; } else failed(false);
    });
  });
  const watch = () => { clearTimeout(stuck); if (!el.paused && !on && remote() && live()) stuck = setTimeout(() => { if (!el.paused && !on && el.readyState < 3 && live()) { play = true; begin(); } }, STUCK); };
  el.addEventListener('waiting', watch); el.addEventListener('progress', () => { if (el.readyState < 3) watch(); }); el.addEventListener('playing', () => clearTimeout(stuck));
  el.addEventListener('emptied', () => { if (!el.getAttribute('src')) stop(); });
  addEventListener('online', () => { if (on && !asking) { n = 0; tryNow(); } });
  return { get waiting() { return on; }, stop };
}
