// The Lair > Webcam (owner only): this phone's camera and microphone, as a source in OBS on any computer.
// The picture goes straight from the phone to OBS (WebRTC, a fraction of a second behind). OBS opens ibadhasan.com/webcam#<key>
// in a Browser source (js/webcam-view.js); the helper only passes the short notes the two need to find each other.
//   init({ $, esc, edge, edgeJSON, newId, showToast, showConfirm, haptic, current })   show()
let D = null; let root = null; let key = null;
let stream = null; let lock = null; let peer = ''; let ice = null; let timer = 0; let busy = false; let trouble = ''; let flipping = false;
const ends = new Map(); // an OBS page -> { pc, made, since }
const KEEP = 'lair.webcam'; let set = { face: 'environment', size: '1080', mic: true };
try { set = { ...set, ...JSON.parse(localStorage.getItem(KEEP) || '{}') }; } catch { /* first time */ }
const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(set)); } catch { /* private mode */ } };
// A link for others, also when this page was opened at the house address (home.ibadhasan.com leads nowhere outside)
const SITE = location.hostname === 'home.ibadhasan.com' ? 'https://ibadhasan.com' : location.origin;
const link = () => `${SITE}/webcam#${key}`;
const linked = () => [...ends.values()].filter((e) => e.pc.connectionState === 'connected').length;

export function init(deps) {
  D = deps; root = D.$('webcam-body');
  for (const [name, file] of [['live', 'live.css?v=3'], ['webcam', 'webcam.css?v=3']]) if (!document.querySelector(`link[data-${name}-css]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(`../css/${file}`, import.meta.url).href; l.setAttribute(`data-${name}-css`, ''); document.head.appendChild(l); }
  root.addEventListener('click', onClick);
  root.addEventListener('change', (e) => { if (e.target.id === 'wc-size') { set.size = e.target.value; keep(); if (stream) open(true); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && stream) { awake(); if (!stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)) setTimeout(() => { if (stream && !document.hidden && !stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)) open(true); }, 900); } });
  window.addEventListener('pagehide', () => { if (stream) bye(); });
}
export async function show() {
  if (!key) {
    root.innerHTML = '<p class="lv-note">Opening…</p>';
    try { key = (await D.edge('/webcam/key')).token || (await D.edgeJSON('POST', '/webcam/key', {})).token; }
    catch (e) { root.innerHTML = `<div class="card pad lv-wrap"><p class="lv-note">${D.esc(e.message || 'No connection.')}</p><div class="lv-acts"><button class="btn" data-act="again">Try again</button></div></div>`; return; }
  }
  if (!root.querySelector('.wc')) paint();
}
export const running = () => !!stream;

function paint() {
  root.innerHTML = `<div class="card pad lv-wrap wc">
    <div class="wc-pic"><video playsinline muted autoplay></video><em>The camera is off</em></div>
    <p class="lv-state" role="status"><i></i><span></span></p>
    <div class="lv-acts"><button class="btn btn-primary" data-act="go">Start the camera</button><button class="btn" data-act="flip">Other camera</button><button class="btn" data-act="mic" aria-pressed="false"></button>
      <select id="wc-size" aria-label="Picture size"><option value="1080">Full HD</option><option value="720">HD, for a weaker signal</option></select></div>
    <p class="lv-note">Keep this page open while you use it. The screen stays on by itself.</p>
  </div>
  <div class="card pad lv-wrap wc-obs">
    <h2 class="lv-sub">In OBS, once</h2>
    <div class="lv-link"><code>${D.esc(link())}</code><button class="btn" data-act="copy">Copy</button></div>
    <ol class="wc-steps">
      <li>In OBS, under <b>Sources</b>, press <b>+</b> and pick <b>Browser</b>. Name it Phone.</li>
      <li>Paste the link into <b>URL</b>. Width <b>1920</b>, height <b>1080</b> (swap them to hold the phone upright).</li>
      <li>Tick <b>Control audio via OBS</b>, for the phone’s microphone.</li>
    </ol>
    <h2 class="lv-sub">For calls</h2>
    <ol class="wc-steps">
      <li>Once, for the sound: in OBS open <b>Settings › Audio</b> and set <b>Monitoring Device</b> to <b>CABLE Input</b>. Then <b>Edit › Advanced Audio Properties</b>, and set <b>Audio Monitoring</b> for Phone to <b>Monitoring Enabled</b>.</li>
      <li>Each time: press <b>Start Virtual Camera</b> in OBS.</li>
      <li>In Zoom, Teams or Meet, pick <b>OBS Virtual Camera</b> as the camera and <b>CABLE Output</b> as the microphone. Leave the speakers as they are.</li>
    </ol>
    <p class="lv-note">The sound part needs VB-CABLE on the computer (free, already on the home PC). Whoever has the link can see the camera while it is on. <button class="wc-new" data-act="new">Make a new link</button></p>
  </div>`;
  D.$('wc-size').value = set.size; tellState();
}
function tellState() {
  const el = root.querySelector('.wc'); if (!el) return;
  const n = linked(); const s = el.querySelector('.lv-state'); s.classList.toggle('live', n > 0);
  s.lastElementChild.textContent = !stream ? 'Off' : trouble ? trouble : n ? (n > 1 ? `On, in ${n} places` : 'On, OBS has the picture') : ends.size ? 'Connecting to OBS…' : 'On. Waiting for OBS to open the link';
  el.classList.toggle('on', !!stream); el.classList.toggle('mine', set.face === 'user');
  el.querySelector('[data-act="go"]').textContent = stream ? 'Stop' : 'Start the camera';
  const mic = el.querySelector('[data-act="mic"]'); mic.textContent = set.mic ? 'Microphone on' : 'Microphone off'; mic.setAttribute('aria-pressed', String(set.mic));
}
async function onClick(e) {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  if (act === 'again') { show(); return; }
  if (act === 'go') { if (stream) stop(); else start(); return; }
  if (act === 'flip') { set.face = set.face === 'user' ? 'environment' : 'user'; keep(); if (stream) await open(true); tellState(); return; }
  if (act === 'mic') { set.mic = !set.mic; keep(); stream?.getAudioTracks().forEach((t) => { t.enabled = set.mic; }); D.haptic?.('tick'); tellState(); return; }
  if (act === 'copy') { try { await navigator.clipboard.writeText(link()); D.showToast('Copied. Paste it into OBS.', 'ok'); } catch { D.showToast('This browser did not allow copying. Press and hold the link instead.', 'error'); } return; }
  if (act === 'new') {
    if (!await D.showConfirm('Make a new link?', 'The old link stops working. OBS needs the new one.', 'New link')) return;
    try { key = (await D.edgeJSON('POST', '/webcam/key', {})).token; dropAll(); root.querySelector('.lv-link code').textContent = link(); D.showToast('New link made.', 'ok'); } catch (err) { D.showToast(err.message, 'error'); }
  }
}

// ---------- the camera ----------
const why = (e) => (e?.name === 'NotAllowedError' ? 'The camera is not allowed for this page. Allow it in the browser’s settings for ibadhasan.com, then try again.' : e?.name === 'NotFoundError' ? 'No camera was found on this device.' : e?.name === 'NotReadableError' ? 'Another app is using the camera.' : 'The camera could not be opened.');
async function open(again) {
  if (flipping) return; flipping = true;
  try {
    const [w, h] = set.size === '720' ? [1280, 720] : [1920, 1080];
    if (again && stream) stream.getVideoTracks().forEach((t) => t.stop()); // a phone opens only one camera at a time
    const video = { facingMode: { ideal: set.face }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } };
    const fresh = await navigator.mediaDevices.getUserMedia({ video, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      .catch((e) => { if (e.name === 'NotFoundError') return navigator.mediaDevices.getUserMedia({ video }); throw e; }); // no microphone on this one
    const old = stream; stream = fresh; stream.getVideoTracks().forEach((t) => { t.contentHint = 'motion'; }); stream.getAudioTracks().forEach((t) => { t.enabled = set.mic; });
    const v = root.querySelector('.wc-pic video'); if (v) { v.srcObject = stream; v.play().catch(() => {}); }
    for (const { pc } of ends.values()) for (const s of pc.getSenders()) { const t = stream.getTracks().find((x) => x.kind === s.track?.kind); if (t) s.replaceTrack(t).then(() => limit(s)).catch(() => {}); }
    old?.getTracks().forEach((t) => t.stop());
  } finally { flipping = false; }
}
async function awake() { try { if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen'); } catch { /* the phone decides */ } }
async function start() {
  if (busy) return; busy = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw Object.assign(new Error(), { name: 'x' });
    await open(false); awake(); peer = `p${D.newId().replace(/[^\w]/g, '').slice(0, 20)}`; trouble = '';
    ice ||= await D.edge('/webcam/ice').then((r) => r.servers).catch(() => null);
    D.haptic?.('ok'); tellState(); round();
  } catch (e) { stream?.getTracks().forEach((t) => t.stop()); stream = null; D.showToast(why(e), 'error'); tellState(); }
  busy = false;
}
function bye() { const p = peer; peer = ''; if (p) D.edgeJSON('POST', '/webcam/leave', { peer: p }).catch(() => {}); }
function dropAll() { for (const e of ends.values()) e.pc.close(); ends.clear(); tellState(); }
function stop() {
  clearTimeout(timer); timer = 0; bye(); dropAll();
  stream?.getTracks().forEach((t) => t.stop()); stream = null; const v = root.querySelector('.wc-pic video'); if (v) v.srcObject = null;
  lock?.release?.().catch(() => {}); lock = null; tellState();
}

// ---------- finding OBS ----------
async function round() {
  clearTimeout(timer); const me = peer; if (!stream || !me) return;
  try {
    const { others, sig } = await D.edge(`/webcam/poll?peer=${me}`); if (peer !== me) return; trouble = '';
    for (const id of others) if (!ends.has(id)) call(id).catch(() => { ends.get(id)?.pc.close(); ends.delete(id); });
    for (const s of sig) { const e = ends.get(s.from); let d = null; try { d = JSON.parse(s.data); } catch { /* not ours */ } if (e && d?.answer && d.n === e.n && e.pc.signalingState === 'have-local-offer') await e.pc.setRemoteDescription({ type: 'answer', sdp: d.answer }).catch(() => {}); }
    for (const [id, e] of ends) { // gone, stuck or never answered: begin afresh the next round
      const st = e.pc.connectionState; if (st === 'connected') { e.lost = 0; continue; }
      e.lost ||= Date.now(); if (st === 'failed' || st === 'closed' || Date.now() - e.lost > (st === 'disconnected' ? 6000 : 15_000) || !others.includes(id)) { e.pc.close(); ends.delete(id); }
    }
  } catch (e) { if (peer === me) trouble = e.offline || !navigator.onLine ? 'No connection. Trying again…' : e.message || 'Trying again…'; }
  tellState(); if (peer === me) timer = setTimeout(round, linked() ? 4000 : 1200);
}
const limit = (s) => { try { const p = s.getParameters(); if (!p.encodings?.length) return; if (s.track.kind === 'video') { p.encodings[0].maxBitrate = set.size === '720' ? 5_000_000 : 10_000_000; p.degradationPreference = 'maintain-resolution'; } else p.encodings[0].maxBitrate = 128_000; s.setParameters(p).catch(() => {}); } catch { /* older browser */ } };
async function call(id) {
  const pc = new RTCPeerConnection({ iceServers: ice?.length ? ice : [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' });
  const e = { pc, n: D.newId().slice(0, 8), lost: Date.now() }; ends.set(id, e); pc.onconnectionstatechange = tellState; pc.createDataChannel('on'); // closes the moment this side stops, so OBS knows at once
  for (const t of stream.getTracks()) pc.addTrack(t, stream);
  try { // H.264 first: a phone has a chip for it, so it stays cool
    const all = RTCRtpSender.getCapabilities('video').codecs; const h = all.filter((c) => /h264/i.test(c.mimeType)); const tr = pc.getTransceivers().find((x) => x.sender.track?.kind === 'video');
    if (h.length) tr.setCodecPreferences([...h, ...all.filter((c) => !h.includes(c))]);
  } catch { /* the browser's own order */ }
  await pc.setLocalDescription(await pc.createOffer()); pc.getSenders().forEach(limit);
  await gathered(pc); if (ends.get(id) !== e) return;
  await D.edgeJSON('POST', '/webcam/sig', { peer, to: id, data: JSON.stringify({ n: e.n, offer: pc.localDescription.sdp }) });
}
const gathered = (pc) => new Promise((y) => { if (pc.iceGatheringState === 'complete') { y(); return; } const t = setTimeout(y, 1500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); y(); } }); });
