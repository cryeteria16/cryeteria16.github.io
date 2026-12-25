// ibadhasan.com/webcam#<key>: the page OBS opens as a Browser source. It waits for the phone (The Lair > Webcam) and shows
// its picture and sound, straight from the phone. Words are only shown until the first picture: after that a gap stays
// empty, so nothing is ever written over a call.
const EDGE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('edge') || 'https://api.ibadhasan.com';
const $ = (id) => document.getElementById(id); const v = $('v'); let seen = false;
const say = (t) => { $('say').textContent = t; $('say').hidden = !t || seen; };
const key = location.hash.slice(1); const peer = `o${[...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
const ask = async (path, body) => {
  const r = await fetch(EDGE + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'No answer.'), { status: r.status }); return d;
};
let pc = null; let ice = null; let iceAt = 0; const began = Date.now(); let near = 0;
const up = () => pc?.connectionState === 'connected';
const gathered = (c) => new Promise((y) => { if (c.iceGatheringState === 'complete') { y(); return; } const t = setTimeout(y, 1500); c.addEventListener('icegatheringstatechange', () => { if (c.iceGatheringState === 'complete') { clearTimeout(t); y(); } }); });
async function answer(from, d) {
  if (!ice || Date.now() - iceAt > 3_600_000) { ice = await ask('/webcam/ice').then((r) => r.servers).catch(() => null); iceAt = Date.now(); }
  const c = new RTCPeerConnection({ iceServers: ice?.length ? ice : [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' }); const old = pc; pc = c;
  c.ontrack = (e) => { try { e.receiver.jitterBufferTarget = 0; } catch { /* older browser */ } if (v.srcObject !== e.streams[0]) { v.srcObject = e.streams[0]; play(); } };
  c.ondatachannel = (e) => { e.channel.onclose = () => { if (pc === c) { c.close(); blank(); } }; }; // the phone pressed Stop
  c.onconnectionstatechange = () => { if (pc !== c) return; if (c.connectionState === 'connected') { old?.close(); } if (['failed', 'closed'].includes(c.connectionState)) blank(); if (c.connectionState === 'disconnected') setTimeout(() => { if (pc === c && c.connectionState !== 'connected') { c.close(); blank(); } }, 6000); };
  await c.setRemoteDescription({ type: 'offer', sdp: d.offer }); await c.setLocalDescription(await c.createAnswer()); await gathered(c);
  await ask('/webcam/sig', { peer, to: from, data: JSON.stringify({ n: d.n, answer: c.localDescription.sdp }) });
}
function blank() { v.classList.remove('on'); v.srcObject = null; pc = null; $('sound').hidden = true; }
async function play() {
  v.muted = false;
  try { await v.play(); } catch (e) { if (e.name !== 'NotAllowedError') return; v.muted = true; $('sound').hidden = false; await v.play().catch(() => {}); } // an ordinary browser wants a press before sound; OBS does not
}
v.addEventListener('playing', () => { v.classList.add('on'); seen = true; say(''); });
$('sound').onclick = () => { v.muted = false; v.play().catch(() => {}); $('sound').hidden = true; };
async function round() {
  let next = up() ? 10_000 : Date.now() - near < 30_000 ? 1200 : Date.now() - began < 600_000 ? 3000 : 6000;
  try {
    const { others, sig } = await ask(`/webcam/poll?peer=${peer}`);
    if (others.length) { near = Date.now(); if (!up()) next = 1200; }
    say(others.length ? 'Connecting to the phone…' : 'Waiting for the phone. Open The Lair › Webcam on it and start the camera.');
    const last = sig[sig.length - 1]; if (last) { const d = JSON.parse(last.data); if (d.offer) await answer(last.from, d); }
  } catch (e) {
    if (e.status === 401) { seen = false; say(e.message); if (pc) { pc.close(); blank(); } next = 60_000; } else say('No connection. Trying again…');
  }
  setTimeout(round, next);
}
if (/^wc_/.test(key)) round(); else say('This link is not complete. Copy it again from The Lair › Webcam.');
addEventListener('hashchange', () => location.reload());
addEventListener('pagehide', () => { fetch(`${EDGE}/webcam/leave`, { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ peer }) }).catch(() => {}); });
