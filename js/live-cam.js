// A camera for a live broadcast: this device's camera and microphone, recorded by the browser's own recorder in
// pieces of about a second and posted to the home PC in order (lair-server live.js). Used by the public camera
// page (js/live.js) and by The Lair (js/golive.js).
// A piece that did not arrive is sent again. When the line cannot keep up, the queue is dropped and the recording
// begins afresh at a lower picture quality; when it has been fine for a while it steps back up.
const RATES = [2_500_000, 1_200_000, 600_000];
// Safari (every browser on an iPhone) records MP4 with the phone's own H.264 chip and gives a piece each second.
// Chrome's MP4 only gives a piece at each key picture, seconds apart, so there and elsewhere WebM comes first.
const APPLE = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\/|OPR\/|Android/.test(navigator.userAgent);
const MP4 = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4'];
const WEBM = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const KINDS = APPLE ? [...MP4, ...WEBM] : [...WEBM, ...MP4];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const canBroadcast = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

// camera({ base, id, n, key, video, on }) -> { start(), stop(), flip(), mute(on), info() }
//   on({ state, air, viewers, waiting, rate, text }): state is 'asking' | 'live' | 'slow' | 'ended' | 'stopped' | 'error'
export function camera({ base, id, n, key, video, on = () => {} }) {
  let stream = null; let rec = null; let run = ''; let seq = 0; let queue = []; let pumping = false; let going = false;
  let facing = 'environment'; let muted = false; let sound = true; let level = 0; let goodSince = 0; let lock = null; let runs = 0;
  const st = { state: 'stopped', air: false, viewers: 0, waiting: 0, rate: RATES[0], text: '' };
  const tell = (more) => { Object.assign(st, more); st.waiting = queue.length; st.rate = RATES[level]; on({ ...st }); };
  const kind = () => KINDS.find((k) => { try { return MediaRecorder.isTypeSupported(k); } catch { return false; } }) || '';

  async function open() {
    const v = { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
    try { stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); sound = stream.getAudioTracks().length > 0; }
    catch (e) {
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') throw e;
      stream = await navigator.mediaDevices.getUserMedia({ video: v }); sound = false; // no microphone here: picture only
    }
    for (const t of stream.getAudioTracks()) t.enabled = !muted;
    for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => { if (going) reopen(); });
    if (video) { video.muted = true; video.playsInline = true; video.srcObject = stream; video.play().catch(() => {}); }
  }
  const close = () => { if (stream) for (const t of stream.getTracks()) { try { t.stop(); } catch { /* gone */ } } stream = null; if (video) video.srcObject = null; };
  function begin() {
    // a recording always starts with what a player needs to read it, so every fresh start is a new numbered run
    run = String(Date.now() + runs++); seq = 0; queue = [];
    const mine = run; const k = kind();
    rec = new MediaRecorder(stream, { ...(k ? { mimeType: k } : {}), videoBitsPerSecond: RATES[level], audioBitsPerSecond: 128_000 });
    rec.ondataavailable = (e) => { if (!going || mine !== run || !e.data || !e.data.size) return; queue.push({ run: mine, seq: seq++, data: e.data }); pump(); };
    rec.onerror = () => { if (going && mine === run) again(); };
    rec.start(1000);
    goodSince = Date.now();
  }
  function halt() { const r = rec; rec = null; if (r) { r.ondataavailable = null; r.onerror = null; try { if (r.state !== 'inactive') r.stop(); } catch { /* stopped */ } } }
  function again() { if (!going) return; halt(); queue = []; if (stream && stream.getVideoTracks().some((t) => t.readyState === 'live')) begin(); else reopen(); }
  async function reopen() {
    if (!going) return; halt(); queue = []; close();
    try { await open(); begin(); } catch { tell({ state: 'error', text: 'The camera stopped. Start it again.' }); going = false; }
  }
  async function send(p) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12_000);
    try {
      // text/plain keeps this a plain request: the browser sends it without asking the PC first, a piece a second
      const r = await fetch(`${base}/api/live/${id}/cam/${n}/in?key=${key}&run=${p.run}&seq=${p.seq}&a=${sound ? 1 : 0}`, { method: 'POST', body: new Blob([p.data], { type: 'text/plain' }), signal: ctl.signal });
      let d = {}; try { d = await r.json(); } catch { /* no words */ }
      return { status: r.status, ...d };
    } finally { clearTimeout(t); }
  }
  async function pump() {
    if (pumping) return; pumping = true; let wait = 400;
    try {
      while (going && queue.length) {
        const p = queue[0]; if (p.run !== run) { queue.shift(); continue; }
        let a; try { a = await send(p); } catch { a = { status: 0 }; }
        if (!going) break;
        if (a.status === 200) {
          if (queue[0] === p) queue.shift(); wait = 400;
          tell({ state: queue.length > 3 ? 'slow' : 'live', air: !!a.air, viewers: a.viewers || 0, text: '' });
          if (level && queue.length <= 1 && Date.now() - goodSince > 90_000) { level--; again(); } // fine for a while: a step back up
        } else if (a.status === 409 && typeof a.want === 'number' && a.want > p.seq) { while (queue.length && queue[0].run === run && queue[0].seq < a.want) queue.shift(); }
        else if (a.status === 409) { again(); }
        else if (a.status === 410 || a.status === 404 || a.status === 401) { stop(a.status === 410 ? 'ended' : 'error', a.status === 410 ? 'The broadcast has ended.' : a.error || 'This camera link no longer works.'); break; }
        else if (a.status === 429) { stop('error', 'Too many tries from here. Wait 15 minutes.'); break; }
        else { tell({ state: 'slow', text: 'The line is slow or gone. Trying again…' }); await sleep(wait); wait = Math.min(3000, wait * 1.6); }
        // too far behind to ever catch up: begin again, lighter
        if (going && queue.length > 8) { if (level < RATES.length - 1) level++; goodSince = Date.now(); again(); }
      }
    } finally { pumping = false; }
  }
  async function wake() { try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* the screen may dim */ } }
  const seen = () => { if (document.visibilityState !== 'visible' || !going) return; wake(); if (!stream || !stream.getVideoTracks().some((t) => t.readyState === 'live')) reopen(); else if (!rec || rec.state === 'inactive') again(); };
  function stop(state = 'stopped', text = '') {
    going = false; halt(); queue = []; close();
    document.removeEventListener('visibilitychange', seen);
    try { lock?.release(); } catch { /* released */ } lock = null;
    tell({ state, air: false, text });
  }
  return {
    async start() {
      if (going) return true;
      if (!canBroadcast()) { tell({ state: 'error', text: 'This browser cannot record its camera.' }); return false; }
      tell({ state: 'asking', text: '' });
      try { await open(); }
      catch (e) { tell({ state: 'error', text: e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'The camera was not allowed. Allow it for this page in the browser, then try again.' : 'No camera could be opened on this device.' }); return false; }
      going = true; level = 0; begin(); wake(); document.addEventListener('visibilitychange', seen);
      tell({ state: 'live', text: '' });
      return true;
    },
    stop: () => stop(),
    async flip() { if (!going) return; facing = facing === 'user' ? 'environment' : 'user'; await reopen(); },
    mute(on) { muted = !!on; if (stream) for (const t of stream.getAudioTracks()) t.enabled = !muted; return muted; },
    info: () => ({ ...st, going, muted, sound, facing }),
  };
}
