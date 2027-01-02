// The Lair › Go live (owner only): start a live broadcast, film with this device or with other phones by link,
// see every camera small, and choose which one viewers get. Loaded the first time the page is opened.
// The PC does the work (lair-server live.js); viewers and other cameras use ibadhasan.com/live (js/live.js).
//   init({ $, esc, icon, api, postJSON, showToast, showConfirm, haptic, PC, current })   show()
import { play, TYPE_V } from './live-play.js?v=1';
import { camera, canBroadcast } from './live-cam.js?v=1';

let D = null; let root = null;
let now = null; let ready = true; let last = null; // the broadcast, whether the PC can, what the last one left
let built = ''; // the id the page is laid out for
let mine = null; let mineN = 0; let mineState = null; // this device as a camera
const tiles = new Map(); // camera number -> { el, video, player, run }
let timer = 0; let asking = false; let going = 0;
const KEEP = 'lair.live.keep'; const MINE = 'lair.live.cam';
// A link for others, also when this page was opened at the house address (home.ibadhasan.com leads nowhere outside)
const SITE = location.hostname === 'home.ibadhasan.com' ? 'https://ibadhasan.com' : location.origin;
const site = () => `${SITE}/live`;
const people = (n) => (n === 1 ? '1 watching' : `${n} watching`);
const mins = (ms) => { const m = Math.floor(ms / 60_000); return m < 1 ? 'just started' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const here = () => D.current() === 'live' && !document.hidden;

export function init(deps) {
  D = deps; root = D.$('live-body');
  if (!document.querySelector('link[data-live-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/live.css?v=3', import.meta.url).href; l.dataset.liveCss = '1'; document.head.appendChild(l); }
  root.addEventListener('click', onClick);
  root.addEventListener('submit', (e) => { e.preventDefault(); start(); });
  document.addEventListener('visibilitychange', () => { if (here()) watch(); });
  window.addEventListener('beforeunload', (e) => { if (mine && mine.info().going) { e.preventDefault(); e.returnValue = ''; } });
}
export async function show() {
  if (!root.firstChild) root.innerHTML = '<p class="lv-note">Asking your PC…</p>';
  await load(); watch();
}

async function load() {
  try { const d = await D.api('/api/live'); ready = d.ready !== false; now = d.now; last = d.last || null; }
  catch (e) { stopAll(); built = ''; root.innerHTML = `<div class="card pad lv-wrap"><p class="lv-note">${D.esc(e.message || 'Your PC is not answering.')}</p><div class="lv-acts"><button class="btn" data-act="again">Try again</button></div></div>`; return; }
  paint();
}
function stopAll() { for (const t of tiles.values()) t.player?.stop(); tiles.clear(); clearTimeout(timer); timer = 0; }
function stopMine() { const c = mine; mine = null; mineN = 0; mineState = null; if (c) c.stop(); }

// ---------- nothing on: the start form ----------
function paintStart() {
  stopAll(); stopMine(); built = '';
  const keep = !D.person && localStorage.getItem(KEEP) !== '0';
  const was = !last ? '' : last.state === 'joining' ? `The film of “${D.esc(last.title)}” is being put together on your PC.`
    : last.state === 'kept' ? `The last broadcast was kept in Photos › Live as “${D.esc(last.file)}”.`
      : last.state === 'failed' ? `The film of “${D.esc(last.title)}” could not be put together. Its pieces stay on the PC for a day.` : '';
  root.innerHTML = `<div class="card pad lv-wrap"><form class="lv-start">
    <label class="field"><span>What is it called?</span><input type="text" id="lv-title" maxlength="80" autocomplete="off" placeholder="Eid dinner, the school play…"></label>
    <label class="lv-tick"${D.person ? ' style="display:none"' : ''}><input type="checkbox" id="lv-keep"${keep ? ' checked' : ''}><span>Keep a copy<small>The whole broadcast as one video in Photos › Live when it ends.</small></span></label>
    <div class="lv-acts"><button class="btn btn-primary" type="submit"${ready ? '' : ' disabled'}>Start a broadcast</button></div>
    </form>
    <p class="lv-note">${ready ? 'Anyone with the link watches in a browser, no sign-in. Phones film; your PC sends it out, so it must stay on. Viewers are about ten seconds behind.' : 'FFmpeg is missing on your PC, so it cannot broadcast yet.'}</p>
    ${was ? `<p class="lv-note" id="lv-was">${was}</p>` : ''}</div>`;
}
async function start() {
  if (going) return; going = 1;
  const title = D.$('lv-title').value.trim(); const keep = D.$('lv-keep').checked;
  localStorage.setItem(KEEP, keep ? '1' : '0');
  try { const d = await D.postJSON('/api/live', { title, keep }); now = d.now; D.haptic?.('ok'); paint(); watch(); }
  catch (e) { D.showToast(e.message, 'error'); }
  going = 0;
}

// ---------- a broadcast is on ----------
function paint() {
  if (!now) { paintStart(); return; }
  if (built !== now.id) {
    stopAll(); built = now.id;
    const link = `${site()}#${now.id}`;
    root.innerHTML = `<div class="lv-wrap">
      <div class="card pad lv-wrap">
        <div class="lv-head"><h2>${D.esc(now.title)}</h2><span class="lv-state" id="lv-state"><i></i><span></span></span></div>
        <div class="lv-link"><code id="lv-url">${D.esc(link)}</code><button class="btn" data-act="copy">Copy</button>${navigator.share ? '<button class="btn" data-act="share">Share</button>' : ''}</div>
        <p class="lv-note">Send this link to the people who should watch. ${now.keep ? 'A copy is kept in Photos › Live when it ends.' : 'Nothing is kept when it ends.'}</p>
      </div>
      <div class="card pad lv-wrap">
        <p class="lv-sub">Cameras</p>
        <div class="lv-cams" id="lv-cams"></div>
        <p class="lv-note" id="lv-hint"></p>
        <div class="lv-acts"><button class="btn btn-primary" data-act="mine" id="lv-mine">Film with this device</button><button class="btn" data-act="add" id="lv-add">Add a camera</button><button class="btn danger-text lv-end" data-act="end">End</button></div>
      </div></div>`;
    if (!canBroadcast()) D.$('lv-mine').hidden = true;
  }
  sync();
}
function sync() {
  if (!now || built !== now.id) return;
  const st = D.$('lv-state'); const live = !!now.started;
  st.classList.toggle('live', live);
  st.lastElementChild.textContent = live ? `LIVE · ${people(now.viewers || 0)} · ${mins((now.now || Date.now()) - now.started)}` : 'Waiting for a camera';
  const box = D.$('lv-cams'); const seen = new Set();
  for (const c of now.cams) {
    seen.add(c.n); let t = tiles.get(c.n);
    if (!t) {
      const el = document.createElement('div'); el.className = 'lv-tile'; el.dataset.n = c.n;
      el.innerHTML = `<button class="lv-cam" data-cut="${c.n}"><span class="lv-pic"><video muted playsinline disablepictureinpicture></video><em></em></span><span class="lv-cap"><b></b><span></span></span></button><div class="lv-tools"></div>`;
      box.appendChild(el); t = { el, video: el.querySelector('video'), player: null, run: '', tools: '' }; tiles.set(c.n, t);
    }
    const own = c.n === mineN; const btn = t.el.firstElementChild;
    btn.classList.toggle('air', !!c.air); if (c.air) btn.classList.remove('going');
    btn.setAttribute('aria-label', `${c.label}${c.air ? ', on air' : ', put on air'}`);
    t.el.querySelector('.lv-cap b').textContent = own ? `${c.label} · this device` : c.label;
    t.el.querySelector('.lv-cap span').textContent = c.air ? 'On air' : c.ready && c.sending ? 'Ready' : c.sending ? 'Starting…' : '';
    t.el.querySelector('em').textContent = own ? (mineState && mineState.text) || '' : c.sending ? (c.ready ? '' : 'Starting…') : 'Not sending. Open its link on the phone that will film.';
    const tools = own ? `<button data-act="flip">Flip</button><button data-act="mic">${mine && mine.info().muted ? 'Unmute' : 'Mute'}</button><button data-act="stopmine">Stop filming</button>`
      : `<button data-act="camlink" data-n="${c.n}">Copy its link</button>${navigator.share ? `<button data-act="camshare" data-n="${c.n}">Share</button>` : ''}${c.air ? '' : `<button data-act="drop" data-n="${c.n}">Remove</button>`}`;
    if (tools !== t.tools) { t.tools = tools; t.el.querySelector('.lv-tools').innerHTML = tools; }
    // the small picture of another camera, from the PC; this device's own comes straight from its camera
    const want = !own && c.ready && c.sending && here() ? c.run : '';
    if (want !== t.run) {
      t.player?.stop(); t.player = null; t.run = want;
      if (want) t.player = play(t.video, `${D.PC}/api/live/${now.id}/cam/${c.n}.m3u8?key=${now.dkey}`, { type: TYPE_V, back: 1 });
    }
  }
  for (const [n, t] of tiles) if (!seen.has(n)) { t.player?.stop(); t.el.remove(); tiles.delete(n); }
  const others = now.cams.some((c) => c.n !== mineN);
  D.$('lv-hint').textContent = !now.cams.length ? 'No camera yet. Film with this device, or add a camera and open its link on another phone.'
    : now.cams.length > 1 ? `Tap a camera to put it on air: viewers change over about two seconds later.${others ? ' The small pictures of other cameras are a few seconds behind.' : ''}` : 'The first camera that sends goes on air by itself.';
  D.$('lv-add').hidden = now.cams.length >= 4;
  D.$('lv-mine').hidden = !!mine || !canBroadcast() || (now.cams.length >= 4 && !saved());
}
// asked while this page is on screen and a broadcast is on (or its film is being put together), never otherwise
function watch() {
  clearTimeout(timer); timer = 0;
  if (!here()) { for (const t of tiles.values()) { t.player?.stop(); t.player = null; t.run = ''; } return; }
  if (!now && !(last && last.state === 'joining')) return;
  timer = setTimeout(async () => {
    if (asking) return; asking = true;
    try {
      if (!now) { const was = last && last.state; const d = await D.api('/api/live'); if (d.now || (d.last && d.last.state) !== was) { ready = d.ready !== false; now = d.now; last = d.last || null; paint(); } } // the form is left alone while someone may be typing in it
      else {
        const r = await fetch(`${D.PC}/api/live/${now.id}/state?key=${now.dkey}`, { cache: 'no-store' });
        if (r.status === 410 || r.status === 404) { await load(); }
        else if (r.ok) { const d = await r.json(); if (now && d.id === now.id) { if (d.ended) await load(); else { now = { ...now, ...d }; sync(); } } }
      }
    } catch { /* the next look tries again */ }
    asking = false; watch();
  }, now ? 4000 : 6000);
}

// ---------- this device as a camera ----------
const saved = () => { try { const s = JSON.parse(localStorage.getItem(MINE)); return s && now && s.id === now.id && now.cams.some((c) => c.n === s.n && c.key === s.key) ? s : null; } catch { return null; } };
async function filmHere() {
  if (mine || going) return; going = 1;
  try {
    let s = saved();
    if (!s) { const c = await D.postJSON(`/api/live/${now.id}/camera`, { label: 'Camera' }); s = { id: now.id, n: c.n, key: c.key }; localStorage.setItem(MINE, JSON.stringify(s)); now.cams.push({ n: c.n, key: c.key, label: c.label, sending: false, ready: false, air: false, run: '' }); }
    mineN = s.n; sync();
    const t = tiles.get(s.n);
    mine = camera({ base: D.PC, id: now.id, n: s.n, key: s.key, video: t.video, on: (st) => {
      mineState = st;
      if (st.state === 'ended') { stopMine(); load(); }
      else if (st.state === 'error' || st.state === 'stopped') { if (st.text) D.showToast(st.text, 'error'); mine = null; mineN = 0; sync(); }
      else { const em = t.el.querySelector('em'); if (em) em.textContent = st.state === 'slow' ? st.text || 'The line is slow.' : ''; }
    } });
    sync();
    if (await mine?.start()) { D.haptic?.('ok'); setTimeout(() => { if (here()) { clearTimeout(timer); timer = 0; watch(); } }, 500); }
  } catch (e) { D.showToast(e.message, 'error'); }
  going = 0; sync();
}

// ---------- taps ----------
async function copy(text, said) {
  try { await navigator.clipboard.writeText(text); D.showToast(said, 'success'); return true; }
  catch { D.showToast('Could not copy. Press and hold the link to copy it.', 'error'); return false; }
}
const camLink = (n) => { const c = now.cams.find((x) => x.n === n); return c && c.key ? `${site()}#cam-${now.id}-${c.key}` : ''; };
async function onClick(e) {
  const cut = e.target.closest('[data-cut]');
  if (cut && now) {
    const n = Number(cut.dataset.cut); const c = now.cams.find((x) => x.n === n);
    if (!c || c.air) return;
    if (!c.ready || !c.sending) { D.showToast('That camera is not sending yet.', 'error'); return; }
    cut.classList.add('going'); D.haptic?.('pick');
    try { await D.postJSON(`/api/live/${now.id}/cut`, { cam: n }); } catch (err) { cut.classList.remove('going'); D.showToast(err.message, 'error'); }
    return;
  }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act; const n = Number(b.dataset.n);
  if (act === 'again') return show();
  if (!now) return;
  if (act === 'copy') copy(`${site()}#${now.id}`, 'Link copied');
  else if (act === 'share') navigator.share({ title: now.title, url: `${site()}#${now.id}` }).catch(() => {});
  else if (act === 'camlink') copy(camLink(n), 'Camera link copied. Open it on the phone that will film.');
  else if (act === 'camshare') navigator.share({ title: `${now.title} · camera`, url: camLink(n) }).catch(() => {});
  else if (act === 'mine') filmHere();
  else if (act === 'flip') mine?.flip();
  else if (act === 'mic') { if (mine) { mine.mute(!mine.info().muted); sync(); } }
  else if (act === 'stopmine') { stopMine(); sync(); }
  else if (act === 'add') {
    if (going) return; going = 1;
    try {
      const c = await D.postJSON(`/api/live/${now.id}/camera`, {});
      now.cams.push({ n: c.n, key: c.key, label: c.label, sending: false, ready: false, air: false, run: '' }); sync();
      if (!(await copy(camLink(c.n), `${c.label} added and its link copied. Open it on the phone that will film.`))) D.showToast(`${c.label} added. Use “Copy its link” under it.`, 'success');
    } catch (err) { D.showToast(err.message, 'error'); }
    going = 0;
  } else if (act === 'drop') {
    const c = now.cams.find((x) => x.n === n); if (!c) return;
    if (!(await D.showConfirm(`Remove ${c.label}?`, 'Its link stops working at once.', 'Remove'))) return;
    try { await D.postJSON(`/api/live/${now.id}/camera/${n}/drop`, {}); now.cams = now.cams.filter((x) => x.n !== n); sync(); } catch (err) { D.showToast(err.message, 'error'); }
  } else if (act === 'end') {
    if (!(await D.showConfirm('End the broadcast?', now.keep ? 'Everyone watching sees that it has ended. Your PC then puts the film together in Photos › Live.' : 'Everyone watching sees that it has ended. Nothing is kept.', 'End'))) return;
    try { await D.postJSON(`/api/live/${now.id}/end`, {}); stopMine(); localStorage.removeItem(MINE); D.showToast('The broadcast has ended', 'success'); await load(); watch(); }
    catch (err) { D.showToast(err.message, 'error'); }
  }
}
