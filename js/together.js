// Watch together (14 Dec 2026
// ). One video, one link; the PC (lair-server together.js) keeps a
// live line open to everyone on it. This file ties one <video> to that line: what is done here is sent out,
// what someone else does is done here. Used by The Lair (js/lair.js) and by the page behind the link (js/watch.js).
// Nothing is asked again and again: one open line (EventSource), and a small note only when someone acts.

const cid = (() => {
  try { let c = sessionStorage.getItem('wt.cid'); if (!c) { c = [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 16); sessionStorage.setItem('wt.cid', c); } return c; }
  catch { return `c${Math.random().toString(36).slice(2, 12)}`; }
})();

// join({ base, id, video, name, onEvent }) -> { leave }
// onEvent gets: { here: [names] }, { joined }, { left }, { by, playing } (someone else acted), { blocked } (the
// browser wants a tap before it plays), { end, why } (the link was ended), { lost } / { back } (the line dropped / came back).
export function join({ base, id, video, name = '', onEvent = () => {} }) {
  let state = null; let offset = 0; let es = null; let closed = false; let hold = 0; let timer = 0; let lost = false;
  const serverNow = () => Date.now() + offset;
  // where the film should be right now, by the last thing anyone did
  const want = () => (state ? Math.max(0, state.playing ? state.t + (serverNow() - state.at) / 1000 : state.t) : 0);

  function apply() {
    if (!state) return;
    if (!video.duration && video.readyState < 1) return; // not loaded yet: loadedmetadata calls this again
    const t = Math.min(want(), Math.max(0, (video.duration || Infinity) - 0.3));
    hold = Date.now() + 900; // what follows is the line's doing, not this person's
    if (Math.abs(video.currentTime - t) > (state.playing ? 1.2 : 0.25)) { try { video.currentTime = t; } catch { /* not ready */ } }
    if (state.playing && video.paused) video.play().catch(() => onEvent({ blocked: true }));
    else if (!state.playing && !video.paused) video.pause();
  }
  // does the player already do what the line says? then there is nothing to tell anyone (also stops echoes)
  const same = () => state && state.playing === !video.paused && Math.abs(video.currentTime - want()) < 1.5;

  function tell() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (closed || !state || cut() || video.seeking || same()) return;
      const mine = { playing: !video.paused && !video.ended, t: video.currentTime };
      state = { ...state, ...mine, at: serverNow(), rev: state.rev + 1 };
      fetch(`${base}/api/together/${id}/state`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ c: cid, ...mine }) }).catch(() => {});
    }, 140);
  }
  const cut = () => !!video.error || !!video.dataset.line; // this device lost its line (js/carry.js): that pause is nobody's choice
  const local = () => { if (cut() || (Date.now() < hold && same())) return; tell(); };
  const loaded = () => apply();
  video.addEventListener('play', local); video.addEventListener('pause', local); video.addEventListener('seeked', local);
  video.addEventListener('loadedmetadata', loaded);

  function open() {
    es = new EventSource(`${base}/api/together/${id}/live?c=${cid}&n=${encodeURIComponent(name)}`);
    es.onmessage = (m) => {
      let d; try { d = JSON.parse(m.data); } catch { return; }
      if (lost) { lost = false; onEvent({ back: true }); }
      if (typeof d.now === 'number') offset = d.now - Date.now();
      if (d.type === 'end') { onEvent({ end: true, why: d.why || '' }); leave(); return; }
      if (d.type !== 'state') return;
      if (d.here) onEvent({ here: d.here });
      if (d.joined && d.joined !== name) onEvent({ joined: d.joined });
      if (d.left) onEvent({ left: d.left });
      const acted = d.from && d.from !== cid;
      if (d.from === cid) return; // my own note coming back
      if (!state || d.state.rev >= state.rev) { state = d.state; if (acted) onEvent({ by: state.by, playing: state.playing }); if (!same()) apply(); }
    };
    es.onerror = () => {
      if (closed) return;
      if (!lost) { lost = true; onEvent({ lost: true }); }
      // the browser tries again by itself; if the link is gone for good the PC answers 404 and it gives up
      if (es.readyState === 2) { fetch(`${base}/api/together/${id}`, { cache: 'no-store' }).then(r => { if (r.status === 404) { onEvent({ end: true, why: 'This link is not working any more.' }); leave(); } else if (!closed) setTimeout(() => { if (!closed) open(); }, 4000); }).catch(() => { if (!closed) setTimeout(() => { if (!closed) open(); }, 8000); }); }
    };
  }
  function leave() {
    if (closed) return; closed = true; clearTimeout(timer);
    try { es?.close(); } catch { /* gone */ }
    video.removeEventListener('play', local); video.removeEventListener('pause', local); video.removeEventListener('seeked', local);
    video.removeEventListener('loadedmetadata', loaded);
  }
  open();
  return { leave, sync: apply };
}
