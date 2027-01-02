// Control room on one screen (2 Jan 2027), with css/console.css. On a computer and on an iPad held wide the page stands in
// three panes: how the PC is, what can be done, what is on its way; the parts needed now and then open from a row at the
// foot (Horizon) or from the tree on the left (Classic, a management window of the early 2000s).
// Nothing is made twice: the blocks of lair.html are moved into the panes as they are, each leaves a bookmark, and every
// one goes back to its place when the screen is too small. A phone never leaves the long page, and without this file the
// page is the long page everywhere. Loaded by js/control.js (PLUGS); C.told is what that file last told ('lair-ct').
import { ctWords } from './looks.js?v=13';
import { sum, words, clock, WORK } from './arriving.js?v=2';
import * as mon from './pcscreen.js?v=6';

let C; let sec; let cs = null; let on = false; let dead = false; let part = ''; let css = null; let timer = 0; let shots = null; let asking = false;
const GLASS = document.documentElement.hasAttribute('data-glass'); const FRAMED = document.documentElement.dataset.framed || '';
const q = (s) => cs.querySelector(s);
const icon = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const OWN = { sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/>', bolt: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>', heart: '<path d="M3 12h4l2.5-6 4.5 12 2.5-6H21"/>' };
const ic = (n) => (OWN[n] ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${OWN[n]}</svg>` : icon(n));
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const html = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };

// the parts behind the row or the tree: [name here, what it is called, its block, icon]. Each shows only while its block does.
const PARTS = [
  ['jobs', 'Jobs', 'ct-jobs-wrap', 'refresh'], ['power', 'Electricity', 'ct-pw-wrap', 'bolt'], ['disks', 'Disks', 'pcc-disks-wrap', 'drive'],
  ['programs', 'Program updates', 'pcc-progs-wrap', 'refresh'], ['space', 'Free space', 'pcc-clean-wrap', 'bin'], ['wifi', 'Wi-Fi', 'ct-net-wrap', 'globe'],
  ['home', 'At home', 'ct-house-wrap', 'home'], ['doctor', 'Doctor', 'ct-doctor-wrap', 'heart'], ['google', 'From Google', 'ct-gg-wrap', 'photos'], ['log', 'Lair updates', 'ct-log', 'down'],
];
// Classic's tree: [how deep, name, icon, what it opens: a part, '' the overview, '#id' a place on it, '>' the Arriving page]
const TREE = [[0, 'Control room', 'settings', ''], [1, 'Overview', 'grid', ''], [1, 'This PC', 'pc', null], [2, 'Monitors', 'tv', '#cs-mons'], [2, 'Heavy apps', 'grid', '#cs-apps'],
  [1, 'Looking after it', 'settings', null], [2, 'Disks', 'drive', 'disks'], [2, 'Program updates', 'refresh', 'programs'], [2, 'Free space', 'bin', 'space'], [2, 'Electricity', 'bolt', 'power'], [2, 'Doctor', 'heart', 'doctor'],
  [1, 'Network', 'globe', null], [2, 'Wi-Fi', 'globe', 'wifi'], [2, 'At home', 'home', 'home'], [1, 'The Lair', 'folder', null], [2, 'Jobs', 'refresh', 'jobs'], [2, 'From Google', 'photos', 'google'], [2, 'Lair updates', 'down', 'log'], [1, 'Arriving', 'down', '>']];
// the buttons: [id of the one on the long page, name, icon, who sees it]
const ACTS = [['ct-remote', 'Remote PC', 'pc', 'owner-only'], ['.ct-quick [data-go="pc"]', 'My Computer', 'folder', 'need-pc'], ['ct-scr', 'iPhone’s screen', 'phone', ''], ['screens', 'Screens off', 'tv', ''], ['ct-lair', 'Restart Lair', 'repeat', ''], ['ct-tunnel', 'Restart tunnel', 'globe', '']];
const LOOK = '.pcc-disk:is(.watch, .fail), .pm-job.failed, .pcc-prog.failed:not(.pcc-was), #ct-doctor .warn'; // as in control.js
const source = (id) => (/^[\w-]+$/.test(id) ? C.$(id) : sec.querySelector(id));

export function init(deps) {
  C = deps; sec = C.$('view-control'); if (!sec || cs || C.person) return;
  css = new Promise((res, rej) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/console.css?v=1', import.meta.url).href; l.onload = res; l.onerror = rej; document.head.append(l); });
  css.then(() => { build(); look(); }, () => { dead = true; }); // no styles, no panes
}
export function show() { if (cs) { look(); wish(); pics(); } }
function wish() { const w = sec.dataset.part; if (!w || !on) return; delete sec.dataset.part; if (PARTS.some((p) => p[0] === w)) pick(w, true); }

// ---------- big enough? ----------
const fits = () => (FRAMED ? innerWidth >= 900 && innerHeight >= 560 : innerWidth >= 1000 && innerHeight >= 600 && sec.clientWidth >= 780);
let waiting = 0;
function look() {
  clearTimeout(waiting); if (dead || C.current() !== 'control') return;
  const want = fits() && !C.told.asleep;
  if (want !== on) {
    const f = document.activeElement; if (f && sec.contains(f) && f.matches('input:not([type="checkbox"], [type="range"]), textarea, select')) { waiting = setTimeout(look, 1500); return; } // somebody is typing
    try { if (want) seat(); else unseat(); } catch { dead = true; try { unseat(); } catch { /* as it is */ } return; }
  }
  if (on) height();
}
// from under the page's name down to whatever stands at the foot of the screen: the taskbar, the player
function height() {
  const top = cs.getBoundingClientRect().top + scrollY; let foot = innerHeight;
  for (const e of document.querySelectorAll('.tabbar, #player-bar')) { const r = e.getBoundingClientRect(); if (r.height && r.top > innerHeight / 2 && r.top < foot && getComputedStyle(e).visibility !== 'hidden') foot = r.top; }
  cs.style.height = `${Math.max(420, Math.round(foot - top - (GLASS ? (foot === innerHeight ? 26 : 14) : 10)))}px`;
}

// ---------- moving in and out ----------
const marks = new Map(); // block -> its bookmark
function move(el, to) { if (!el) return; if (!marks.has(el)) { const m = document.createComment('cs'); el.before(m); marks.set(el, m); } to.append(el); }
function seat() {
  const $ = C.$;
  move($('ct-gauges'), q('#cs-meters')); move($('ct-health'), q('#cs-health')); move($('ct-updated'), q('#cs-when'));
  move($('ct-mon'), q('#cs-set')); move($('ct-slot-freeze'), q('#cs-set')); move($('ct-slot-gold'), q('#cs-set')); move($('ct-apps'), q('#cs-apps'));
  move($('ct-in-wrap'), q('#cs-more'));
  for (const [n, , id] of PARTS) move($(id), q(`.cs-part[data-p="${n}"]`));
  on = true; cs.hidden = false; sec.classList.add('cs-on'); document.body.classList.add('cs-page'); scrollTo(0, 0);
  parts(); paint(); wish(); pics();
}
function unseat() {
  for (const [el, m] of marks) { m.replaceWith(el); } marks.clear();
  const was = on; on = false; clearTimeout(timer); if (cs) cs.hidden = true; sec.classList.remove('cs-on'); document.body.classList.remove('cs-page');
  if (was) window.dispatchEvent(new CustomEvent('lair-ct', { detail: { open: true } })); // Horizon's own face asks for the pictures again
}

// ---------- the frame, once ----------
function build() {
  const acts = ACTS.map(([id, name, i, cls]) => `<button type="button" class="cs-act ${cls}" data-act='${id}'><i>${ic(i)}</i><span>${name}</span></button>`).join('');
  const row = GLASS ? `<div class="segmented" id="cs-tabs" role="group" aria-label="More parts">${PARTS.map(([n, name]) => `<button type="button" class="seg" data-part="${n}">${name}<i class="cs-dot" aria-hidden="true"></i></button>`).join('')}</div>` : '';
  const tree = GLASS ? '' : `<nav id="cs-tree" aria-label="Parts">${TREE.map(([d, name, i, to]) => (to === null ? `<span class="cs-t d${d}" data-group>${ic(i)}<span>${name}</span></span>` : `<button type="button" class="cs-t d${d}" data-to="${to}">${ic(i)}<span>${name}</span></button>`)).join('')}</nav>`;
  const t = document.createElement('template');
  t.innerHTML = `<div id="cs" hidden>${GLASS ? '' : `<div id="cs-bar" role="group" aria-label="Commands">${acts}<button type="button" class="cs-act" data-act="ct-refresh"><i>${ic('refresh')}</i><span>Check again</span></button></div>`}${tree}
    <section class="cs-p card" id="cs-state" aria-label="State"><b class="cs-cap">State</b><div class="cs-in"><div class="cs-say"><h2 id="cs-say" aria-live="polite"></h2><p id="cs-sub"></p></div><div id="cs-meters"></div><div id="cs-health"><h3>Health</h3></div>${GLASS ? '<div id="cs-when"></div>' : ''}</div></section>
    <section class="cs-p card" id="cs-cmd" aria-label="Commands"><b class="cs-cap">Commands</b><div class="cs-in" id="cs-home"><div id="cs-mons"></div>${GLASS ? `<div id="cs-acts">${acts}</div>` : ''}<div id="cs-set"></div><div id="cs-apps"><h3>Heavy apps</h3></div></div>
      <div class="cs-in" id="cs-detail" hidden><button type="button" id="cs-back">${icon('back')}<span>Back</span></button>${PARTS.map(([n, name]) => `<div class="cs-part" data-p="${n}" hidden>${n === 'log' ? `<h2 class="section-title">${name}</h2>` : ''}</div>`).join('')}</div></section>
    <section class="cs-p card" id="cs-in" aria-label="Arriving"><b class="cs-cap">Arriving</b><div class="cs-in"><button type="button" class="cs-say" id="cs-arr"><h2 id="cs-big"></h2><p id="cs-small"></p></button><div id="cs-rows"></div><div id="cs-landed"></div><div id="cs-more"></div></div></section>
    ${row}${GLASS ? '' : '<div id="cs-foot"><span id="cs-ready">Ready</span><span>PC online</span><span id="cs-when"></span></div>'}</div>`;
  cs = t.content.firstElementChild; C.$('ct-body').prepend(cs);
  cs.addEventListener('click', press);
  const mons = q('#cs-mons');
  mons.addEventListener('input', (e) => { const m = e.target.closest('[data-m]'); if (!m || e.target.type !== 'range') return; m.dataset.held = '1'; put(m.querySelector('output'), `${e.target.value}%`); fill(e.target); mon.dim(Number(m.dataset.m), Number(e.target.value)); });
  mons.addEventListener('change', (e) => { const m = e.target.closest('[data-m]'); if (m) setTimeout(() => { delete m.dataset.held; }, 1500); });
  window.addEventListener('lair-ct', (e) => { if (C.current() === 'control') heard(e.detail); });
  const eye = new MutationObserver(() => { if (on) parts(); }); for (const [, , id] of PARTS) { const el = C.$(id); if (el) eye.observe(el, { attributes: true, attributeFilter: ['hidden'] }); }
  const eye2 = new MutationObserver(acting); for (const id of ['ct-scr', 'ct-tunnel']) { const el = C.$(id); if (el) eye2.observe(el, { attributes: true, attributeFilter: ['hidden', 'aria-pressed'] }); }
  new ResizeObserver(soon).observe(sec); addEventListener('resize', soon); new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-view'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pics(); });
}
let late = 0; const soon = () => { clearTimeout(late); late = setTimeout(look, 120); };
function heard(x) {
  if (x.data || x.asleep) look(); if (!on) return;
  if (x.look) parts(); if (x.data || x.look) say(); if (x.mon) { monitors(); acting(); } if ('coming' in x) coming();
}
function press(e) {
  const a = e.target.closest('[data-act]'); if (a) { if (a.dataset.act === 'screens') mon.both(); else source(a.dataset.act)?.click(); return; }
  const p = e.target.closest('[data-part]'); if (p) { pick(p.dataset.part === part ? '' : p.dataset.part); return; }
  const t = e.target.closest('[data-to]'); if (t) { const to = t.dataset.to; if (to === '>') return arriving(); pick(to[0] === '#' ? '' : to); if (to[0] === '#') { const el = q(to); el.scrollIntoView({ block: 'nearest' }); el.classList.remove('cs-here'); void el.offsetWidth; el.classList.add('cs-here'); for (const b of cs.querySelectorAll('[data-to]')) b.classList.toggle('on', b === t); } return; }
  if (e.target.closest('#cs-back')) { const was = part; pick(''); q(`[data-part="${was}"]`)?.focus({ preventScroll: true }); return; }
  if (e.target.closest('#cs-arr, #cs-rows')) { arriving(); return; }
  const sw = e.target.closest('[data-flip]'); if (sw) mon.flip(Number(sw.closest('[data-m]').dataset.m), sw.dataset.flip === '1');
}
const arriving = () => sec.querySelector('.ct-quick [data-go="arriving"]').click();

// ---------- the parts behind the row or the tree ----------
const there = (n) => { const id = PARTS.find((p) => p[0] === n)?.[2]; const el = id && C.$(id); return !!el && !el.hidden; };
let hoped = ''; // asked for before its block had anything to show
function pick(n, hope = false) {
  hoped = ''; if (n && !there(n)) { if (hope) hoped = n; n = ''; }
  part = n; cs.classList.toggle('cs-one', !!n); q('#cs-home').hidden = !!n; q('#cs-detail').hidden = !n;
  for (const el of cs.querySelectorAll('.cs-part')) el.hidden = el.dataset.p !== n;
  q('#cs-detail').scrollTop = 0; lit();
}
function lit() {
  for (const b of cs.querySelectorAll('[data-part]')) { b.classList.toggle('active', b.dataset.part === part); b.setAttribute('aria-pressed', String(b.dataset.part === part)); }
  const all = [...cs.querySelectorAll('[data-to]')]; const now = all.find((b) => b.dataset.to === part && (part || b.classList.contains('d1'))); for (const b of all) { b.classList.toggle('on', b === now); if (b === now) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
}
function parts() {
  if (hoped && there(hoped)) pick(hoped); else if (part && !there(part)) pick('');
  for (const [n, name] of PARTS) { const ok = there(n); const bad = ok && !!q(`.cs-part[data-p="${n}"]`).querySelector(LOOK) || (n === 'home' && ok && C.$('ct-house-wrap').classList.contains('warn'));
    for (const b of cs.querySelectorAll(`[data-part="${n}"], [data-to="${n}"]`)) { b.hidden = !ok; b.classList.toggle('look', bad); b.title = bad ? 'Something here needs a look' : ''; } }
  for (const g of cs.querySelectorAll('#cs-tree [data-group]')) { let s = g.nextElementSibling; let any = false; while (s && s.classList.contains('d2')) { any ||= !s.hidden; s = s.nextElementSibling; } g.hidden = !any; }
  lit();
}

// ---------- what stands in the panes ----------
function paint() { say(); monitors(); acting(); coming(); }
function say() {
  const [a, b, bad] = ctWords(C.told, C.fmtBytes, GLASS ? 'Marked in the row below' : 'Marked in the list on the left', 'Press Restart tunnel');
  put(q('#cs-say'), a); put(q('#cs-sub'), b); q('.cs-say').classList.toggle('bad', bad);
}
function acting() {
  for (const b of cs.querySelectorAll('[data-act]')) {
    if (b.dataset.act === 'screens') { const n = mon.all().length; b.hidden = n < 2; put(b.querySelector('span'), mon.anyOn() ? 'Screens off' : 'Screens on'); continue; }
    const s = source(b.dataset.act); b.hidden = !s || s.hidden; if (b.dataset.act === 'ct-scr') { const p = s?.getAttribute('aria-pressed') === 'true'; b.classList.toggle('on', p); b.setAttribute('aria-pressed', String(p)); }
  }
}
const fill = (r) => r.style.setProperty('--at', `${r.value}%`);
function monitors() {
  const box = q('#cs-mons'); const l = mon.all(); box.hidden = !l.length; const sig = l.map((m) => m.id).join();
  if (box.dataset.sig !== sig) { box.dataset.sig = sig; box.innerHTML = l.map((m) => `<div class="cs-m" data-m="${m.id}"><span class="cs-pic"><img alt=""><em></em></span><span class="cs-mt"><b></b><button type="button" class="pill-btn" data-flip></button></span><label class="cs-dim">${ic('sun')}<input type="range" min="0" max="100" step="1"><output></output></label></div>`).join(''); }
  l.forEach((m, i) => {
    const el = box.children[i]; const off = m.on === false; const name = m.name.replace(/ monitor$/i, ''); const s = shots?.list?.find((x) => x.id === m.id) || (l.length === 1 ? shots?.list?.[0] : null);
    put(el.querySelector('b'), name); const sw = el.querySelector('[data-flip]'); put(sw, off ? 'Switch on' : 'Switch off'); sw.dataset.flip = off ? '1' : '0'; sw.setAttribute('aria-label', `Switch the ${m.name.toLowerCase()} ${off ? 'on' : 'off'}`);
    const r = el.querySelector('input'); const has = !off && typeof m.bright === 'number'; el.querySelector('.cs-dim').classList.toggle('none', !has); r.disabled = !has; r.setAttribute('aria-label', `Brightness of the ${m.name.toLowerCase()}`);
    if (has && !el.dataset.held) { r.value = m.bright; fill(r); put(el.querySelector('output'), `${m.bright}%`); } else if (!has) put(el.querySelector('output'), '');
    const im = el.querySelector('img'); const pic = s?.pic && !off ? `data:image/jpeg;base64,${s.pic}` : ''; if (pic) { if (im._p !== pic) { im._p = pic; im.src = pic; } } else { im._p = ''; im.removeAttribute('src'); }
    if (s?.w && s?.h) el.style.setProperty('--r', (s.w / s.h).toFixed(3)); put(el.querySelector('em'), off ? 'Off' : shots?.locked ? 'Locked' : m.seen === false || m.on === null ? 'Not answering' : '');
  });
}
// the pictures of the screens, again every 15 seconds, only while this page is open and on screen
async function pics() {
  clearTimeout(timer); if (!on || asking || C.current() !== 'control' || document.hidden) return; asking = true; let next = 15_000;
  try { shots = await C.api('/api/monitor/shots'); } catch (e) { shots = null; if (e.status === 404 || e.status === 403) next = 0; }
  asking = false; if (!on) return; monitors(); if (next && C.current() === 'control') timer = setTimeout(pics, next);
}
const bar = (p) => `<span class="bar" aria-hidden="true"><span class="bar-fill" style="width:${Math.min(100, p).toFixed(1)}%"></span></span>`;
const MOST = 6;
function coming() {
  const d = C.told.coming; const s = d ? sum(d) : { big: 'Nothing known yet', small: 'Your PC did not answer' }; put(q('#cs-big'), s.big); put(q('#cs-small'), s.small || (d?.items.length ? '' : 'What you save or send shows here, with the time it lands')); q('#cs-arr').title = 'Open Arriving';
  const items = d?.items || []; const rest = items.length - MOST;
  html(q('#cs-rows'), items.slice(0, MOST).map((i) => { const [big, small, how] = words(i); return `<div class="cs-r ${i.state}"><span class="cs-at"><b>${C.esc(big)}</b><small>${C.esc(small)}</small></span><span class="cs-tx"><b>${C.esc(i.name)}</b><small>${C.esc(how)}</small>${i.pct === null || i.pct === undefined ? '' : bar(i.pct)}</span></div>`; }).join('') + (rest > 0 ? `<p class="cs-rest">${rest} more</p>` : ''));
  const landed = (d?.landed || []).slice(0, 5); const jobs = (d?.jobs || []).slice(0, 3);
  html(q('#cs-landed'), (landed.length ? `<h3>Landed</h3>${landed.map((x) => `<div class="kv"><span>${C.esc(x.name)}</span><span>${C.esc(clock(x.at))}</span></div>`).join('')}` : '')
    + (jobs.length ? `<h3>The PC is busy with</h3>${jobs.map((j) => { const p = j.pct != null ? j.pct : j.size ? (j.done / j.size) * 100 : null; return `<div class="kv"><span>${C.esc([WORK[j.kind], j.name].filter(Boolean).join(': '))}</span><span>${p === null ? '' : `${Math.floor(p)}%`}</span></div>`; }).join('')}` : ''));
}
