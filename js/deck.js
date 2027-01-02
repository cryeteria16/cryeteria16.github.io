// Control room on a phone (2 Jan 2027), with css/deck.css, Horizon only. The PC's monitors stand large at the top, each with
// its brightness and its own switch; everything else lies in a sheet that is pulled up over them. The sheet is the page's own
// scrolling (the monitors stay where they are, the sheet goes over them), so it moves as softly as any page.
// Nothing is made twice: the long page's blocks (#ct-body) are the sheet. With the PC asleep, one that does not tell its
// monitors, a phone held sideways or this file missing, the long page is there as before. Loaded by js/control.js (PLUGS).
import { ctWords } from './looks.js?v=17';
import * as mon from './pcscreen.js?v=6';

let C; let sec; let dk = null; let on = false; let dead = false; let shots = null; let asking = false; let timer = 0; let opened = 0; let bar = null;
const GLASS = document.documentElement.hasAttribute('data-glass'); const FRAMED = !!document.documentElement.dataset.framed;
const KEY = 'lair.deck'; // how many monitors stand on the desk and their shape, so that the frames are there before the PC answers
const q = (s) => dk.querySelector(s); const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const ic = (n, own) => `<svg class="ic"${own ? ' viewBox="0 0 24 24"' : ''} aria-hidden="true">${own || `<use href="#i-${n}"/>`}</svg>`;
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/>';
const POWER = '<path d="M12 3v8M6.6 6.8a8 8 0 1 0 10.8 0"/>';

export function init(deps) {
  C = deps; sec = C.$('view-control'); if (!sec || dk || !GLASS || FRAMED || C.person) { clear(); return; }
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/deck.css?v=1', import.meta.url).href;
  l.onload = () => { build(); look(); clear(); }; l.onerror = () => { dead = true; clear(); }; document.head.append(l);
}
const clear = () => { if (sec) sec.style.opacity = ''; }; // control.js holds the page back for a moment, so the long one does not flash by
export function show() { opened = Date.now(); if (dk) { look(); pics(); } }

const kept = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l.slice(0, 3) : null; } catch { return null; } };
function desk() {
  const l = mon.all(); if (l.length) return l.slice(0, 3);
  const k = kept(); if (k?.length) return k.map((m) => ({ ...m, on: true, wait: true }));
  return Date.now() - opened < 6000 ? [{ id: 1, name: 'Left', on: true, wait: true }, { id: 2, name: 'Right', on: true, wait: true }] : [];
}
const fits = () => innerWidth < 760 && innerHeight >= 520 && innerHeight > innerWidth;
function look() {
  if (dead || !dk || C.current() !== 'control') return;
  const want = fits() && !C.told.asleep && desk().length > 0;
  if (want !== on) { if (want) seat(); else unseat(); }
  if (on) { paint(); size(); up(); }
}
function seat() {
  on = true; const body = C.$('ct-body'); body.before(dk); body.prepend(bar); sec.classList.add('dk-on'); document.body.classList.add('dk-page'); dk.hidden = bar.hidden = false;
  const b = C.$('lk-btns'); if (b) { const m = document.createComment('dk'); b.before(m); b._dk = m; bar.querySelector('.dk-acts').append(b); } glass(); pics();
}
function unseat() {
  on = false; clearTimeout(timer); const b = C.$('lk-btns'); if (b?._dk) { b._dk.replaceWith(b); b._dk = null; }
  dk.hidden = bar.hidden = true; sec.classList.remove('dk-on'); document.body.classList.remove('dk-page');
  window.dispatchEvent(new CustomEvent('lair-ct', { detail: { open: true } })); // the long page's face asks for the pictures again
}

// The sheet looks like glass over the wallpaper without blurring anything while it moves: a very small copy of it, drawn large
async function glass() {
  const w = document.querySelector('.gl-wall'); const src = w?.currentSrc || w?.src || ''; if (!src || bar._src === src) return; bar._src = src;
  try {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = src; await im.decode(); let a = im; let c;
    for (const [x, y] of [[96, 192], [12, 24], [24, 48], [60, 120], [160, 320]]) { c = document.createElement('canvas'); c.width = x; c.height = y; const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      if (a === im) { const s = Math.min(im.naturalWidth / x, im.naturalHeight / y); g.drawImage(im, (im.naturalWidth - x * s) * 0.36, (im.naturalHeight - y * s) / 2, x * s, y * s, 0, 0, x, y); } else g.drawImage(a, 0, 0, x, y); a = c; }
    const m = document.createElement('canvas'); m.width = c.width; m.height = c.height * 2; const g = m.getContext('2d'); g.drawImage(c, 0, 0); g.translate(0, c.height * 2); g.scale(1, -1); g.drawImage(c, 0, 0); c = m; // once more upside down, so that it repeats without a seam
    C.$('ct-body').style.setProperty('--dk-wall', `url(${c.toDataURL('image/jpeg', 0.9)})`);
  } catch { /* the plain colour stays */ }
}

// ---------- the frame, once ----------
function build() {
  const t = document.createElement('template');
  t.innerHTML = `<div id="dk" hidden></div><div id="dk-bar" hidden><button type="button" class="dk-grip" aria-label="Pull the rest up" aria-expanded="false"></button>
    <div class="dk-top"><div class="dk-say"><h2 id="dk-say" aria-live="polite"></h2><p id="dk-sub"></p></div><button type="button" id="dk-in" hidden></button></div>
    <div class="dk-nums" id="dk-nums"></div><div class="dk-acts"></div><div class="dk-drives" id="dk-drives"></div></div>`;
  [dk, bar] = t.content.children;
  bar.querySelector('#dk-in').addEventListener('click', () => C.$('lk-arr').click());
  bar.addEventListener('click', (e) => { if (e.target.closest('.dk-grip, .dk-say')) pull(); });
  dk.addEventListener('click', (e) => { const b = e.target.closest('.dk-pw'); if (!b) return; const id = Number(b.closest('.dk-m').dataset.m); const go = b.getAttribute('aria-pressed') !== 'true'; if (go && C.told.mon?.on === false) mon.both(); else mon.flip(id, go); setTimeout(pics, go ? 5000 : 1500); });
  drag();
  window.addEventListener('lair-ct', (e) => { const x = e.detail; if (C.current() !== 'control') return; if (x.data || x.asleep || x.mon) look(); else if (on && (x.look || 'coming' in x)) paint(); });
  let late = 0; const soon = () => { clearTimeout(late); late = setTimeout(look, 120); };
  addEventListener('resize', soon); new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-view'] });
  addEventListener('scroll', up, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pics(); });
}
const up = () => { if (!on) return; const o = scrollY > 24; if (bar.classList.contains('up') !== o) { bar.classList.toggle('up', o); bar.firstElementChild.setAttribute('aria-expanded', String(o)); } };
function pull() { // up until a strip of the first monitor is left, or back down
  const rest = bar.getBoundingClientRect().top + scrollY; scrollTo({ top: scrollY > 24 ? 0 : Math.max(0, rest - innerHeight * 0.26), behavior: calm() ? 'auto' : 'smooth' });
}

// ---------- brightness: a finger moves it by as much as it moves itself, so passing over it while scrolling changes nothing ----------
function drag() {
  let g = null;
  const set = (m, v) => { const r = m.querySelector('input'); r.value = v; draw(m, Number(r.value)); mon.dim(Number(m.dataset.m), Number(r.value)); };
  const end = () => { if (!g) return; const { m, pill } = g; pill.classList.remove('held'); setTimeout(() => { delete m.dataset.held; }, 1500); g = null; };
  dk.addEventListener('pointerdown', (e) => { const pill = e.target.closest('.dk-dim'); if (!pill || pill.classList.contains('none') || e.button) return; const m = pill.closest('.dk-m'); g = { m, pill, id: e.pointerId, x: e.clientX, v: Number(pill.querySelector('input').value), w: pill.clientWidth, go: false }; });
  dk.addEventListener('pointermove', (e) => { if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x; if (!g.go) { if (Math.abs(dx) < 5) return; g.go = true; g.x = e.clientX; g.m.dataset.held = '1'; g.pill.classList.add('held'); try { g.pill.setPointerCapture(g.id); } catch { /* gone already */ } return; }
    const v = Math.max(0, Math.min(100, Math.round(g.v + (dx / g.w) * 100))); if (v !== Number(g.m.querySelector('input').value)) set(g.m, v); });
  for (const k of ['pointerup', 'pointercancel']) dk.addEventListener(k, end);
  dk.addEventListener('input', (e) => { const m = e.target.closest('.dk-m'); if (m) { m.dataset.held = '1'; set(m, e.target.value); setTimeout(() => { delete m.dataset.held; }, 1500); } }); // arrow keys, VoiceOver
}
const draw = (m, v) => { m.querySelector('.dk-dim').style.setProperty('--at', v / 100); put(m.querySelector('output'), `${v}%`); };

// ---------- how large: both monitors and the sheet's first lines fit on any phone ----------
let probe = null;
function size() {
  if (!probe) { probe = document.createElement('i'); probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none'; document.body.append(probe); }
  const head = sec.querySelector('.page-head').offsetHeight; let foot = 0;
  for (const e of document.querySelectorAll('.rm-nav, .tabbar, #player-bar')) { const r = e.getBoundingClientRect(); if (r.height && r.height < 200 && r.top > innerHeight / 2 && getComputedStyle(e).visibility !== 'hidden') foot = Math.max(foot, innerHeight - r.top); }
  const all = probe.offsetHeight; const room = Math.max(250, all - head - foot - 26 - bar.querySelector('.dk-top').offsetHeight); const l = [...dk.children]; const W = dk.clientWidth; const each = (room - 14 - (l.length - 1) * 16) / l.length - 48;
  for (const m of l) m.style.setProperty('--w', `${Math.round(Math.min(W, each * Number(m.dataset.r || 1.778)))}px`);
  sec.style.setProperty('--dk-head', `${head}px`); sec.style.setProperty('--dk-room', `${Math.round(room)}px`);
}

// ---------- what it says ----------
const pct = (a, b) => (b > 0 ? Math.min(100, Math.max(0, (a / b) * 100)) : 0);
function paint() {
  const d = C.told.data; const [a, b, bad] = ctWords(C.told, C.fmtBytes, 'Under More, further down', 'Press Restart'); put(bar.querySelector('#dk-say'), a.trim() ? a : 'Asking your PC…'); put(bar.querySelector('#dk-sub'), a.trim() ? b : ''); bar.classList.toggle('bad', bad); const tall = bar.querySelector('.dk-top').offsetHeight; if (tall && tall !== bar._tall) { bar._tall = tall; size(); } // two lines of words push the edge up a little
  const n = (C.told.coming?.items || []).filter((i) => i.state !== 'paused').length; const i = bar.querySelector('#dk-in'); i.hidden = !n; put(i, `${n} arriving`);
  screens(); if (!d) return;
  const used = d.memory.total - d.memory.free; const nums = [['CPU', `${d.cpu ?? '--'}%`, Number(d.cpu) || 0], ['Memory', `${Math.round(pct(used, d.memory.total))}%`, pct(used, d.memory.total)]];
  if (d.gpu) nums.push(['Graphics', d.gpu.temp != null ? `${Math.round(d.gpu.temp)}°` : `${d.gpu.load ?? '--'}%`, Number(d.gpu.load) || 0, d.gpu.temp >= 83]);
  rows(bar.querySelector('#dk-nums'), nums, '<span></span><b></b><i class="dk-l"><i></i></i>', (el, [k, v, p, hot]) => { put(el.children[0], k); put(el.children[1], v); el.classList.toggle('low', !!hot || p >= 92); el.style.setProperty('--p', p / 100); });
  rows(bar.querySelector('#dk-drives'), d.disks, '<span><b></b> <span></span></span><em></em><i class="dk-l"><i></i></i>', (el, k) => { put(el.querySelector('b'), k.id.replace(':', '')); put(el.querySelector('span span'), k.name || (k.id === 'C:' ? 'Windows' : '')); put(el.querySelector('em'), `${C.fmtBytes(k.free)} free`); el.classList.toggle('low', k.size > 0 && k.free / k.size < 0.15); el.style.setProperty('--p', pct(k.size - k.free, k.size) / 100); });
}
function rows(box, l, inner, fill) { while (box.children.length > l.length) box.lastChild.remove(); while (box.children.length < l.length) { const e = document.createElement('div'); e.innerHTML = inner; box.append(e); } l.forEach((x, i) => fill(box.children[i], x)); }
function screens() {
  const l = desk(); const sig = l.map((m) => m.id).join(); const all = C.told.mon;
  if (dk.dataset.sig !== sig) { dk.dataset.sig = sig; dk.innerHTML = l.map((m) => `<div class="dk-m" data-m="${m.id}"><span class="dk-pic" role="img"><img alt=""><em></em></span><div class="dk-row"><b></b><label class="dk-dim">${ic('', SUN)}<input type="range" min="0" max="100" step="1"><output></output></label><button type="button" class="dk-pw">${ic('', POWER)}</button></div></div>`).join(''); size(); }
  let shape = false;
  l.forEach((m, i) => {
    const el = dk.children[i]; const off = m.on === false || all?.on === false; const name = m.name.replace(/ monitor$/i, ''); const s = shots?.list?.find((x) => x.id === m.id) || (l.length === 1 ? shots?.list?.[0] : null);
    put(el.querySelector('.dk-row b'), name); const has = !off && !m.wait && typeof m.bright === 'number'; const pill = el.querySelector('.dk-dim'); pill.classList.toggle('none', !has); const r = pill.querySelector('input'); r.disabled = !has; r.setAttribute('aria-label', `Brightness, ${name.toLowerCase()}`);
    if (has && !el.dataset.held) { r.value = m.bright; draw(el, m.bright); } else if (!has) { put(pill.querySelector('output'), ''); pill.style.setProperty('--at', 0); }
    const pw = el.querySelector('.dk-pw'); pw.disabled = !!m.wait; pw.setAttribute('aria-pressed', String(!off)); pw.setAttribute('aria-label', `Switch the ${name.toLowerCase()} monitor ${off ? 'on' : 'off'}`);
    const im = el.querySelector('img'); const pic = s?.pic && !off ? `data:image/jpeg;base64,${s.pic}` : ''; if (pic) { if (im._p !== pic) { im._p = pic; im.src = pic; im.classList.add('ld'); } } else { im._p = ''; im.classList.remove('ld'); }
    const ratio = s?.w && s?.h ? s.w / s.h : m.r || 1.778; if (Math.abs(ratio - Number(el.dataset.r || 0)) > 0.01) { el.dataset.r = ratio.toFixed(3); el.style.setProperty('--r', ratio.toFixed(3)); shape = true; }
    const say = off ? 'Off' : shots?.locked ? 'Locked' : !m.wait && (m.seen === false || m.on === null) ? 'Not answering' : ''; put(el.querySelector('em'), say); el.querySelector('.dk-pic').setAttribute('aria-label', `${name} screen${say ? `, ${say.toLowerCase()}` : ''}`);
  });
  if (shape) size();
  if (mon.all().length) { const keep = JSON.stringify(l.map((m, i) => ({ id: m.id, name: m.name, r: Number(dk.children[i].dataset.r) || 1.778 }))); if (localStorage.getItem(KEY) !== keep) try { localStorage.setItem(KEY, keep); } catch { /* full or private */ } }
}
// the pictures: again every 30 seconds, only while this page is open, on screen and the monitors are not covered
async function pics() {
  clearTimeout(timer); if (!on || asking || C.current() !== 'control' || document.hidden) return; let next = 30_000;
  if (bar.getBoundingClientRect().top > 120 || !shots) { asking = true; try { shots = await C.api('/api/monitor/shots'); } catch (e) { shots = null; if (e.status === 404 || e.status === 403) next = 0; } asking = false; if (!on) return; screens(); } else next = 4000;
  if (next && C.current() === 'control') timer = setTimeout(pics, next);
}
