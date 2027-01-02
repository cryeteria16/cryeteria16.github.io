// Study, owner only (24 Dec 2026): a path through each course of the owner's degree, with assignments, labs and exams.
// Loaded by lair.js the first time Study is opened.
// The courses are ordinary files on the PC in Files/Study (study.json = the list, <course>/course.json = one course,
// slides and past papers beside it), so nothing here holds course material and nothing changed on the PC. A course that
// has been opened is kept on the device (Cache Storage "lair-study-v1"), so it opens with the PC off.
// Progress, assignments, exam dates and lab readings are one note in the helper (/data/study), newest wins item by item.
let D; // what lair.js hands over

const DIR = 'Files/Study';
const KEPT = 'lair-study-v1';
const KEY = 'lair.study';        // { t, a, x, m, l } below, also in the helper
const DATES = 'lair.study.dates'; // [{ date, title }] for Home
const AT = 'lair.study.at';       // where the owner is in Study, for a reload (this tab only)
const RUN = 'lair.study.run';     // a check or paper being answered: a phone may drop the page while it is worked on paper
const USED = 'lair.study.used';   // { course: [question keys] } the last papers drew, so the next one asks others
const KATEX = '/js/vendor/katex/';
const PASS = 0.7;                 // a check is passed at 70%
const DAY = 86400000;
const GAPS = [3, 7, 16, 35, 75];  // days until a passed topic comes back

let P = { t: {}, a: {}, x: {}, m: {}, l: {} }; // topics, assignments, exam dates, papers sat, lab readings
let index = null; let indexErr = null; const courses = new Map(); const courseErr = new Map(); // id -> course file, or why it could not be read
let route = { p: 'home', tab: 'today' };
let dirty = false; let pushTimer = 0; let run = null; // run: a check, review or paper being answered
let built = false; let tick = 0; let runTimer = 0; let wake = null;

const $ = (id) => D.$(id);
const esc = (v) => D.esc(v);
const today = () => D.dayKey(Date.now());
const pad = (n) => String(n).padStart(2, '0');
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const dayMs = (day) => Date.parse(`${day}T00:00:00+04:00`);
const daysTo = (day) => Math.round((dayMs(day) - dayMs(today())) / DAY);
const niceDay = (day) => new Date(dayMs(day)).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short' });
function inDays(n) { return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? `${-n} days ago` : `in ${n} days`; }

// ================= what is kept: on the device, and in the helper =================
function keep() {
  D.store.set(KEY, P);
  if (!index?.courses?.length) return; // the dates are named by course, so they wait for the list of courses
  const out = [];
  for (const a of Object.values(P.a)) if (!a.gone && isDay(a.due) && a.st !== 'sent' && a.st !== 'marked') out.push({ date: a.due, title: `Due: ${a.title}` });
  for (const [c, x] of Object.entries(P.x)) if (isDay(x.date)) out.push({ date: x.date, title: `Exam: ${nameOf(c)}` });
  D.store.set(DATES, out);
}
// newest wins, item by item
function merge(theirs) {
  let mineNewer = false;
  for (const b of ['t', 'a', 'x', 'm', 'l']) {
    const th = theirs && typeof theirs[b] === 'object' && theirs[b] ? theirs[b] : {};
    for (const [k, v] of Object.entries(th)) if (v && (!P[b][k] || (v.at || 0) > (P[b][k].at || 0))) P[b][k] = v;
    for (const [k, v] of Object.entries(P[b])) if (!th[k] || (v.at || 0) > (th[k].at || 0)) mineNewer = true;
  }
  const papers = Object.keys(P.m); // only the last 40 papers are kept
  if (papers.length > 40) for (const k of papers.sort((a, b) => (P.m[a].at || 0) - (P.m[b].at || 0)).slice(0, papers.length - 40)) delete P.m[k];
  return mineNewer;
}
async function sync(save) {
  const doc = (await D.edge('/data/study')).value || {};
  const mineNewer = merge(doc); keep();
  if (save && mineNewer) await D.edgeJSON('PUT', '/data/study', { value: P });
}
function push(now) {
  clearTimeout(pushTimer);
  if (!dirty) return;
  pushTimer = setTimeout(() => { dirty = false; sync(true).catch(() => { dirty = true; }); }, now ? 0 : 1500); // no signal: it goes up the next time
}
function changed() { keep(); dirty = true; push(); }
const tKey = (c, t) => `${c}/${t}`;
const tGet = (c, t) => P.t[tKey(c, t)] || {};
function tSet(c, t, patch) { P.t[tKey(c, t)] = { ...tGet(c, t), ...patch, at: Date.now() }; changed(); }

// ================= the course files, from the PC or from this device =================
async function kept(rel) {
  if (!('caches' in window)) return null;
  try { const c = await caches.open(KEPT); const r = await c.match(`/_study/${rel}`); return r ? await r.text() : null; } catch { return null; }
}
async function keepFile(rel, text) {
  try { const c = await caches.open(KEPT); await c.put(`/_study/${rel}`, new Response(text, { headers: { 'Content-Type': 'application/json' } })); } catch { /* no room: read again next time */ }
}
async function fromPc(rel) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const res = await D.fetchWithAuth(`${D.PC}/api/drive/file?p=${encodeURIComponent(`${DIR}/${rel}`)}`, { cache: 'no-store', signal: ctl.signal });
    if (res.status === 404) return { missing: true };
    if (!res.ok) throw new Error('Your PC could not send that course.');
    const text = await res.text(); JSON.parse(text); // a cut-off answer is not kept
    return { text };
  } catch (e) { if (e instanceof SyntaxError || /could not send/.test(e.message)) throw e; throw Object.assign(new Error('Your PC is asleep.'), { offline: true }); } finally { clearTimeout(timer); }
}
// the copy on the device at once, then the PC's own if it differs
async function readFile(rel, onFresh) {
  const old = await kept(rel);
  const fresh = fromPc(rel).then((r) => {
    if (r.missing) return null;
    if (r.text !== old) { keepFile(rel, r.text); return JSON.parse(r.text); }
    return undefined; // the same as the copy
  });
  if (old != null) {
    fresh.then((j) => { if (j) onFresh?.(j); }).catch(() => {});
    try { return JSON.parse(old); } catch { /* a broken copy: wait for the PC */ }
  }
  const j = await fresh;
  if (j === undefined && old != null) return JSON.parse(old);
  return j;
}
async function loadIndex() {
  try {
    const j = await readFile('study.json', (fresh) => { index = fresh; indexErr = null; keep(); if (active()) paint(); });
    index = j || { courses: [] }; indexErr = null; keep();
  } catch (e) { indexErr = e; }
}
async function loadCourse(id) {
  const meta = courseMeta(id);
  if (!meta || !meta.file) return null;
  if (courses.has(id)) return courses.get(id);
  try {
    const j = await readFile(meta.file, (fresh) => { courses.set(id, fresh); if (active() && route.c === id && !run) paint(); });
    if (j) courses.set(id, j); else throw new Error('That course is not on your PC any more.');
    courseErr.delete(id); return j;
  } catch (e) { courseErr.set(id, e); throw e; }
}
const courseMeta = (id) => (index?.courses || []).find((c) => c.id === id);
const nameOf = (id) => courseMeta(id)?.name || id;
const topicsOf = (c) => (c?.units || []).flatMap((u) => u.topics.map((t) => ({ ...t, unit: u })));
const written = (t) => !!(t.learn && t.learn.length);

// ================= maths and words =================
let katexReady = null;
function needKatex() {
  katexReady ||= new Promise((resolve, reject) => {
    if (window.katex) return resolve();
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = `${KATEX}katex.min.css?v=1`; document.head.append(css);
    const s = document.createElement('script'); s.src = `${KATEX}katex.min.js?v=1`; s.onload = () => resolve(); s.onerror = () => reject(new Error('The maths could not be loaded.'));
    document.head.append(s);
  });
  katexReady.catch(() => { katexReady = null; });
  return katexReady;
}
function tex(src, block) {
  if (!window.katex) return `<code>${esc(src)}</code>`;
  try { return window.katex.renderToString(src, { displayMode: !!block, throwOnError: false, strict: 'ignore', output: 'html' }); } catch { return `<code>${esc(src)}</code>`; }
}
// a line of words: $maths$, **bold**, *slanted*
function line(s) {
  const maths = []; // set aside first, so bold or slanted words may have maths inside them
  const words = String(s ?? '').split('$').map((part, i) => (i % 2 ? `\u0001${maths.push(part) - 1}\u0002` : part)).join('');
  return esc(words).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\u0001(\d+)\u0002/g, (_, n) => tex(maths[n]));
}
// a drawing from the course file: only plain shapes are let through
const SVG_OK = new Set(['svg', 'g', 'path', 'line', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'marker', 'title']);
function drawing(src) {
  try {
    const doc = new DOMParser().parseFromString(String(src), 'image/svg+xml'); const root = doc.documentElement;
    if (!root || root.nodeName !== 'svg' || doc.querySelector('parsererror')) return '';
    for (const el of [...root.querySelectorAll('*')]) {
      if (!SVG_OK.has(el.nodeName)) { el.remove(); continue; }
      for (const a of [...el.attributes]) if (/^on/i.test(a.name) || /^(href|xlink:href|style)$/i.test(a.name)) el.removeAttribute(a.name);
    }
    for (const a of [...root.attributes]) if (/^on/i.test(a.name) || a.name === 'style') root.removeAttribute(a.name);
    return new XMLSerializer().serializeToString(root);
  } catch { return ''; }
}
function blocks(list) {
  return (list || []).map((b) => {
    if (typeof b === 'string') return `<p>${line(b)}</p>`;
    if (b.h) return `<h3>${line(b.h)}</h3>`;
    if (b.eq) { // on a narrow screen, equations written side by side go one under the other
      const parts = narrow() ? b.eq.split(/\s*,?\s*\\qquad\s*/).filter(Boolean) : [b.eq];
      return parts.map((p, i) => `<div class="st-eq">${tex(p, true)}${b.tag && i === parts.length - 1 ? `<span class="st-tag">${esc(b.tag)}</span>` : ''}</div>`).join('');
    }
    if (b.ul) return `<ul>${b.ul.map((x) => `<li>${line(x)}</li>`).join('')}</ul>`;
    if (b.ol) return `<ol>${b.ol.map((x) => `<li>${line(x)}</li>`).join('')}</ol>`;
    if (b.note) return `<p class="st-note">${line(b.note)}</p>`;
    if (b.fig) return `<figure class="st-fig">${drawing(b.fig)}${b.cap ? `<figcaption>${line(b.cap)}</figcaption>` : ''}</figure>`;
    if (b.table) return `<div class="st-tablewrap"><table class="st-table">${b.table.head ? `<thead><tr>${b.table.head.map((x) => `<th>${line(x)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.table.rows.map((r) => `<tr>${r.map((x) => `<td>${line(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return '';
  }).join('');
}
// a typed number: "1,250.5", "3.2e4", "3.2 x 10^4"
function num(s) {
  const t = String(s || '').trim().replace(/,/g, '').replace(/\s*[x×*]\s*10\s*\^?\s*\(?(-?\d+)\)?/i, 'e$1').replace(/−/g, '-');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;
  return Number(t);
}
const near = (got, want, tol = 0.02) => Number.isFinite(got) && (want === 0 ? Math.abs(got) < 1e-9 : Math.abs(got - want) <= Math.abs(want) * tol + 1e-12);

const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
// ================= sums for the lab tables: + - * / ^ ( ), a few functions, and avg / sum / min / max over a column =================
function calc(src, vars, cols) {
  const s = String(src); let i = 0;
  const ws = () => { while (s[i] === ' ') i++; };
  const lg = (f) => (v) => (v > 0 && Number.isFinite(v) ? f(v) : NaN);
  const FN = { sqrt: Math.sqrt, ln: lg(Math.log), log: lg(Math.log10), exp: Math.exp, sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs, ifpos: (x, a, b) => (x > 0 ? a : b) }; // ifpos(x, a, b): a when x is above zero, else b
  const AGG = { avg: (a) => a.reduce((x, y) => x + y, 0) / a.length, sum: (a) => a.reduce((x, y) => x + y, 0), min: (a) => Math.min(...a), max: (a) => Math.max(...a) };
  function atom() {
    ws();
    if (s[i] === '(') { i++; const v = expr(); ws(); if (s[i] === ')') i++; return v; }
    if (s[i] === '-') { i++; return -power(); }
    const m = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i));
    if (m) { i += m[0].length; return Number(m[0]); }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (!id) return NaN;
    i += id[0].length; ws();
    if (s[i] === '(') {
      i++;
      if (AGG[id[0]]) { ws(); const c = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); i += c ? c[0].length : 0; ws(); if (s[i] === ')') i++; const list = (cols?.[c?.[0]] || []).filter(Number.isFinite); return list.length ? AGG[id[0]](list) : NaN; }
      const args = [expr()]; ws(); while (s[i] === ',') { i++; args.push(expr()); ws(); } if (s[i] === ')') i++;
      return FN[id[0]] ? FN[id[0]](...args) : NaN;
    }
    if (id[0] === 'pi') return Math.PI;
    const v = vars?.[id[0]]; return typeof v === 'number' ? v : NaN;
  }
  function power() { const b = atom(); ws(); if (s[i] === '^') { i++; return b ** power(); } return b; }
  function term() { let v = power(); for (;;) { ws(); if (s[i] === '*') { i++; v *= power(); } else if (s[i] === '/') { i++; v /= power(); } else return v; } }
  function expr() { let v = term(); for (;;) { ws(); if (s[i] === '+') { i++; v += term(); } else if (s[i] === '-') { i++; v -= term(); } else return v; } }
  try { const v = expr(); ws(); return i < s.length ? NaN : v; } catch { return NaN; }
}
function fmt(v) {
  if (!Number.isFinite(v)) return '';
  const a = Math.abs(v);
  if (a !== 0 && (a < 0.001 || a >= 1e6)) return v.toExponential(3).replace(/e\+?/, ' × 10^');
  return String(Number(v.toPrecision(4)));
}

// ================= how far along =================
function state(c, t) {
  const p = tGet(c, t.id);
  if (!written(t)) return { k: 'none', label: 'Not written yet' };
  if (p.done && p.due && p.due <= Date.now()) return { k: 'due', label: 'Review due' };
  if (p.done) return { k: 'done', label: p.c ? `Passed · ${Math.round((p.c.score / p.c.of) * 100)}%` : 'Passed' };
  const steps = (p.s?.l ? 1 : 0) + (p.s?.e ? 1 : 0) + (p.p && Object.keys(p.p).length ? 1 : 0);
  if (steps || p.c) return { k: 'going', label: p.c ? `Check not passed yet · ${Math.round((p.c.score / p.c.of) * 100)}%` : `In progress · step ${Math.min(4, steps + 1)} of 4` };
  return { k: 'new', label: 'Not started' };
}
function progress(id) {
  const c = courses.get(id); const meta = courseMeta(id) || {};
  if (!c) { // from the list alone, until the course is opened
    const done = Object.keys(P.t).filter((k) => k.startsWith(`${id}/`) && P.t[k].done).length;
    return { done, of: meta.topics || 0, written: meta.written || 0 };
  }
  const all = c.kind === 'lab' ? [] : topicsOf(c);
  return { done: all.filter((t) => tGet(id, t.id).done).length, of: all.length, written: all.filter(written).length };
}
function nextTopic(id) {
  const c = courses.get(id); if (!c) return null;
  return topicsOf(c).find((t) => written(t) && !tGet(id, t.id).done) || null;
}
// the units a paper draws from: the ones chosen on the Exam tab, else the whole course
const coverOf = (id, c) => { const all = (c?.units || []).map((u) => u.id); const pick = (P.x[id]?.units || []).filter((u) => all.includes(u)); return pick.length ? pick : all; };
const weakOf = (id) => { const c = courses.get(id); if (!c) return []; return topicsOf(c).filter((t) => (tGet(id, t.id).weak || 0) > 0).sort((a, b) => tGet(id, b.id).weak - tGet(id, a.id).weak); };
function dueReviews() {
  const now = Date.now(); const out = [];
  for (const [k, v] of Object.entries(P.t)) if (v.done && v.due && v.due <= now) { const [c, t] = k.split('/'); out.push({ c, t, due: v.due }); }
  return out.sort((a, b) => a.due - b.due);
}
const asgList = () => Object.values(P.a).filter((a) => !a.gone);
const openAsg = () => asgList().filter((a) => a.st !== 'sent' && a.st !== 'marked').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
const ST = { todo: 'To do', doing: 'Working on it', sent: 'Submitted', marked: 'Marked' };

// ================= the page =================
export { labVals };
export function init(deps) {
  D = deps;
  const k = D.store.get(KEY); if (k && typeof k === 'object') for (const b of ['t', 'a', 'x', 'm', 'l']) if (k[b] && typeof k[b] === 'object') P[b] = k[b];
  try { const at = JSON.parse(sessionStorage.getItem(AT) || 'null'); if (at && at.p) route = at; } catch { /* start at Today */ }
  backRun();
  if (!document.querySelector('link[data-study]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/study.css?v=5'; l.dataset.study = '1'; document.head.append(l); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { push(true); saveRun(); } else if (run && !run.marked && active()) screenOn(true); });
  window.addEventListener('online', () => { if (dirty) push(true); });
}
const active = () => D.current() === 'study';
export function leave() { saveRun(); screenOn(false); } // another page of The Lair is opened: the screen may sleep again
export async function show() {
  if (!built) { built = true; wire(); }
  paint(); if (run && !run.marked) screenOn(true);
  sync(true).then(() => { if (active() && !run) paint(); if (dirty) push(true); }).catch(() => {});
  await Promise.all([loadIndex(), needKatex().catch(() => {})]);
  if (!active()) return;
  if (route.c) { courseErr.delete(route.c); await loadCourse(route.c).catch(() => {}); }
  else warm();
  if (run?.c && run.c !== route.c) await loadCourse(run.c).catch(() => {});
  if (active()) paint();
}
// the courses the owner has begun are read ahead, so Today can name the next topic
function warm() {
  const begun = new Set(Object.keys(P.t).map((k) => k.split('/')[0]));
  for (const c of index?.courses || []) if (c.file && begun.has(c.id) && !courses.has(c.id)) loadCourse(c.id).then(() => { if (active() && route.p === 'home' && !run) paint(); }).catch(() => {});
}
function go(r) {
  if (run && !r.keepRun) endRun();
  route = r; try { sessionStorage.setItem(AT, JSON.stringify(r)); } catch { /* private mode */ }
  paint(); window.scrollTo(0, 0);
  if (r.c && !courses.has(r.c) && courseMeta(r.c)?.file) { courseErr.delete(r.c); loadCourse(r.c).catch(() => {}).then(() => { if (active() && route === r) paint(); }); }
}
function back() {
  const r = route;
  if (run) { leaveRun(); return; }
  if (r.p === 'topic' || r.p === 'lab' || r.p === 'paper') return go({ p: 'course', c: r.c, tab: r.p === 'paper' ? 'exam' : 'path' });
  if (r.p === 'asg') return go(r.from === 'course' ? { p: 'course', c: r.c, tab: 'asg' } : { p: 'home', tab: 'asg' });
  if (r.p === 'course') return go({ p: 'home', tab: 'courses' });
  D.openView('home');
}
async function leaveRun() {
  if (run.marked || !Object.keys(run.ans).length || (await D.showConfirm('Leave this?', 'Your answers so far are not kept.', 'Leave'))) { const r = run; endRun(); go(r.back); }
}
function wire() {
  $('st-back').addEventListener('click', back);
  const body = $('st-body');
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = ACTS[b.dataset.act]; if (a) a(b, e);
  });
  body.addEventListener('input', (e) => { const f = e.target.closest('[data-in]'); if (f) INS[f.dataset.in]?.(f); });
  body.addEventListener('change', (e) => { const f = e.target.closest('[data-ch]'); if (f) INS[f.dataset.ch]?.(f); });
  body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.st-ans input')) { e.preventDefault(); e.target.closest('.st-ans').querySelector('[data-act]')?.click(); } });
}
function title(t) { $('st-title').textContent = t; $('st-back').classList.toggle('to-home', t === 'Study'); }
function paint() {
  const body = $('st-body'); if (!body) return;
  document.getElementById('view-study').dataset.at = run ? 'run' : route.p;
  if (run) return paintRun();
  if (route.p === 'home') return paintHome();
  if (indexErr && !index) { title('Study'); body.innerHTML = indexFail(); return; }
  if (!index) { title('Study'); body.innerHTML = '<p class="soft pad ld-late">Loading…</p>'; return; }
  const meta = courseMeta(route.c);
  if (!meta) return go({ p: 'home', tab: 'courses' });
  if (route.p === 'asg') return paintAsg();
  const c = courses.get(route.c);
  if (meta.file && !c) { title(meta.name); body.innerHTML = courseErr.has(meta.id) ? D.failHtml(courseErr.get(meta.id).offline ? new Error('Your PC is asleep, and this course is not on this device yet.') : courseErr.get(meta.id)) : '<p class="soft pad">Opening the course…</p>'; return; }
  if (route.p === 'course') return paintCourse(meta, c);
  if (route.p === 'topic') return paintTopic(meta, c);
  if (route.p === 'lab') return paintLab(meta, c);
  go({ p: 'course', c: route.c, tab: 'path' });
}
const tabs = (list, on, act) => `<div class="segmented st-tabs" role="tablist">${list.map(([k, label, n]) => `<button role="tab" class="seg${k === on ? ' active' : ''}" aria-selected="${k === on}" data-act="${act}" data-k="${k}">${esc(label)}${n ? ` <span class="st-n">${n}</span>` : ''}</button>`).join('')}</div>`;
const bar = (done, of) => `<span class="st-bar" role="img" aria-label="${done} of ${of} topics passed"><i style="width:${of ? Math.round((done / of) * 100) : 0}%"></i></span>`;
const row = (act, attrs, flag, main, sub, right = '') => `<button class="r-row st-row" data-act="${act}" ${attrs}><span class="r-flag ${flag[0]}">${D.icon(flag[1])}</span><span class="r-text"><span class="r-place">${main}</span><span class="r-when">${sub}</span></span>${right}</button>`;

// ---------------- Today · Courses · Assignments · Exams ----------------
const indexFail = () => D.failHtml(indexErr.offline ? new Error('Your PC is asleep, and Study has not been opened on this device yet. Open it once while the PC is on and it works here from then on.') : indexErr);
function paintHome() {
  title('Study');
  const body = $('st-body');
  const list = index?.courses || [];
  const tab = route.tab || 'today';
  let html = tabs([['today', 'Today'], ['courses', 'Courses'], ['asg', 'Assignments', openAsg().length], ['exams', 'Exams']], tab, 'tab');
  if (indexErr && !index) html += indexFail();
  else if (!index) html += '<p class="soft pad ld-late">Loading…</p>';
  else if (tab === 'today') html += todayHtml(list);
  else if (tab === 'courses') html += list.length ? `<div class="st-grid">${list.map(courseCard).join('')}</div>` : '<p class="soft pad">No courses yet. They appear here once their files are in Files › Study on your PC.</p>';
  else if (tab === 'asg') html += asgHtml(asgList(), true);
  else html += examsHtml(list);
  body.innerHTML = html;
}
function courseCard(c) {
  const p = progress(c.id); const nx = nextTopic(c.id);
  const sub = c.kind === 'lab' ? `${c.labs || 0} experiments` : !c.file ? 'Waiting for its syllabus' : nx ? `Next: ${nx.name}` : p.of && p.done >= p.written && p.written ? (p.written < p.of ? 'All written topics passed' : 'Every topic passed') : `${p.written || 0} of ${p.of || 0} topics written`;
  return `<button class="card st-course${c.file ? '' : ' bare'}" data-act="course" data-c="${esc(c.id)}">
    <span class="st-code">${esc(c.code || '')}</span><span class="st-cname">${esc(c.name)}</span>
    ${c.kind !== 'lab' && c.file ? `${bar(p.done, p.of)}<span class="st-csub">${p.done} of ${p.of} passed · ${esc(sub)}</span>` : `<span class="st-csub">${esc(sub)}</span>`}
  </button>`;
}
function todayHtml(list) {
  const parts = []; const t = today();
  const due = openAsg().filter((a) => isDay(a.due) && daysTo(a.due) <= 14);
  if (due.length) parts.push(`<h2 class="section-title">Due</h2><div class="card st-list">${due.slice(0, 6).map((a) => asgRow(a)).join('')}</div>`);
  const rev = dueReviews().filter((r) => courseMeta(r.c));
  if (rev.length) parts.push(`<h2 class="section-title">Come back to</h2><div class="card st-list">${rev.slice(0, 6).map((r) => {
    const tp = topicsOf(courses.get(r.c)).find((x) => x.id === r.t);
    return row('review', `data-c="${esc(r.c)}" data-t="${esc(r.t)}"`, ['amber', 'refresh'], esc(tp?.name || 'A topic you passed'), `${esc(nameOf(r.c))} · three questions`);
  }).join('')}</div>`);
  const begun = list.filter((c) => c.file && c.kind !== 'lab' && Object.keys(P.t).some((k) => k.startsWith(`${c.id}/`)));
  const carry = begun.map((c) => ({ c, nx: nextTopic(c.id), at: Math.max(0, ...Object.entries(P.t).filter(([k]) => k.startsWith(`${c.id}/`)).map(([, v]) => v.at || 0)) })).filter((x) => x.nx).sort((a, b) => b.at - a.at);
  if (carry.length) parts.push(`<h2 class="section-title">Carry on</h2><div class="card st-list">${carry.slice(0, 4).map(({ c, nx }) => row('topic', `data-c="${esc(c.id)}" data-t="${esc(nx.id)}"`, ['violet', 'book'], esc(nx.name), `${esc(c.name)} · ${esc(state(c.id, nx).label)}`)).join('')}</div>`);
  else {
    const first = list.find((c) => c.file && c.kind !== 'lab' && (c.written || 0) > 0);
    if (first) parts.push(`<h2 class="section-title">Start here</h2><div class="card st-list">${row('course', `data-c="${esc(first.id)}"`, ['violet', 'book'], esc(first.name), 'Open its path and begin with the first topic')}</div>`);
  }
  const exams = Object.entries(P.x).filter(([c, x]) => isDay(x.date) && x.date >= t && daysTo(x.date) <= 45 && courseMeta(c)).sort((a, b) => a[1].date.localeCompare(b[1].date));
  if (exams.length) parts.push(`<h2 class="section-title">Exams</h2><div class="card st-list">${exams.map(([c, x]) => row('course', `data-c="${esc(c)}" data-k="exam"`, ['rose', 'cal'], esc(nameOf(c)), `${esc(niceDay(x.date))} · ${inDays(daysTo(x.date))}`)).join('')}</div>`);
  if (!list.length) return '<p class="soft pad">No courses yet. They appear here once their files are in Files › Study on your PC.</p>';
  return `<p class="st-term">${esc(index.term || '')}</p>${parts.join('') || '<p class="soft pad">Nothing is due today.</p>'}`;
}
function asgRow(a, withCourse = true) {
  const n = isDay(a.due) ? daysTo(a.due) : null; const open = a.st !== 'sent' && a.st !== 'marked';
  const when = n == null ? 'No date' : `${niceDay(a.due)} · ${inDays(n)}`;
  const flag = !open ? ['teal', 'check'] : n != null && n < 0 ? ['rose', 'doc'] : n != null && n <= 3 ? ['amber', 'doc'] : ['blue', 'doc'];
  return row('asg', `data-a="${esc(a.id)}"`, flag, esc(a.title), `${withCourse ? `${esc(nameOf(a.course))} · ` : ''}${esc(open ? when : `${ST[a.st]}${a.got ? ` · ${a.got}${a.of ? ` / ${a.of}` : ''}` : ''}`)}`);
}
function asgHtml(list, withCourse, course) {
  const open = list.filter((a) => a.st !== 'sent' && a.st !== 'marked').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const done = list.filter((a) => a.st === 'sent' || a.st === 'marked').sort((a, b) => (b.at || 0) - (a.at || 0));
  return `<div class="st-actions"><button class="btn btn-primary" data-act="asg-new" ${course ? `data-c="${esc(course)}"` : ''}>${D.icon('plus')}Add an assignment</button></div>
    ${open.length ? `<div class="card st-list">${open.map((a) => asgRow(a, withCourse)).join('')}</div>` : '<p class="soft pad">Nothing to hand in. Add an assignment when you are given one, with its due date.</p>'}
    ${done.length ? `<h2 class="section-title">Handed in</h2><div class="card st-list">${done.map((a) => asgRow(a, withCourse)).join('')}</div>` : ''}`;
}
function examsHtml(list) {
  if (!list.length) return '<p class="soft pad">No courses yet.</p>';
  return `<div class="card st-list">${list.filter((c) => c.kind !== 'lab').map((c) => {
    const x = P.x[c.id]; const p = progress(c.id);
    const when = x && isDay(x.date) ? `${niceDay(x.date)} · ${inDays(daysTo(x.date))}` : 'No exam date yet';
    return row('course', `data-c="${esc(c.id)}" data-k="exam"`, ['rose', 'cal'], esc(c.name), `${esc(when)}${c.file ? ` · ${p.done} of ${p.of} topics passed` : ''}`);
  }).join('')}</div>`;
}

// ---------------- one course ----------------
function paintCourse(meta, c) {
  title(meta.name);
  const body = $('st-body');
  const lab = meta.kind === 'lab'; const tab = route.tab || 'path';
  const mine = asgList().filter((a) => a.course === meta.id);
  const list = [['path', lab ? 'Experiments' : 'Path'], ...(lab || !c ? [] : [['sheet', 'Formula sheet']]), ['asg', 'Assignments', mine.filter((a) => a.st !== 'sent' && a.st !== 'marked').length], ...(lab ? [] : [['exam', 'Exam']]), ['files', 'Files']];
  let html = `<p class="st-term">${esc([meta.code, c?.book].filter(Boolean).join(' · '))}</p>${tabs(list, tab, 'ctab')}`;
  if (tab === 'path') html += !c ? `<div class="card pad st-wait"><p><b>This course is waiting for its syllabus.</b></p><p class="soft">Once the syllabus, slides and past papers are in, its path is written here topic by topic. Assignments, the exam date and its files already work.</p></div>` : lab ? labsHtml(meta, c) : pathHtml(meta, c);
  else if (tab === 'sheet') html += sheetHtml(meta, c);
  else if (tab === 'asg') html += asgHtml(mine, false, meta.id);
  else if (tab === 'exam') html += examHtml(meta, c);
  else html += `<div id="st-files"><p class="soft pad">Looking in the folder on your PC…</p></div>`;
  body.innerHTML = html;
  if (tab === 'files') paintFiles(meta);
}
const MARK = { none: ['', 'x'], new: ['', 'chev'], going: ['blue', 'chev'], done: ['teal', 'check'], due: ['amber', 'refresh'] };
function pathHtml(meta, c) {
  const p = progress(meta.id); let n = 0;
  return `<div class="st-prog">${bar(p.done, p.of)}<span class="soft">${p.done} of ${p.of} topics passed${p.written < p.of ? ` · ${p.written} written so far` : ''}</span></div>
    ${c.note ? `<p class="st-note">${line(c.note)}</p>` : ''}
    ${(c.units || []).map((u, ui) => `<h2 class="section-title st-unit"><span>Unit ${ui + 1}</span> ${esc(u.name)}</h2><div class="card st-list">${u.topics.map((t) => {
    n++; const s = state(meta.id, t);
    return `<button class="r-row st-row st-topic ${s.k}" data-act="topic" data-c="${esc(meta.id)}" data-t="${esc(t.id)}" ${s.k === 'none' ? 'disabled' : ''}><span class="st-num">${n}</span><span class="r-text"><span class="r-place">${esc(t.name)}</span><span class="r-when">${esc(s.label)}${t.mins && s.k !== 'none' ? ` · about ${t.mins} min` : ''}</span></span><span class="st-mark ${MARK[s.k][0]}">${s.k === 'none' ? '' : D.icon(MARK[s.k][1])}</span></button>`;
  }).join('')}</div>`).join('')}`;
}
function sheetHtml(meta, c) {
  const all = route.all;
  const units = (c.units || []).map((u) => ({ u, ts: u.topics.filter((t) => (t.formulas || []).length && (all || tGet(meta.id, t.id).s?.l || tGet(meta.id, t.id).done)) })).filter((x) => x.ts.length);
  const any = (c.units || []).some((u) => u.topics.some((t) => (t.formulas || []).length));
  return `<div class="st-actions"><button class="pill-btn${all ? '' : ' on'}" data-act="sheet-mode" data-k="">What I have learned</button><button class="pill-btn${all ? ' on' : ''}" data-act="sheet-mode" data-k="1">Whole course</button>${units.length ? `<button class="pill-btn" data-act="print">Print</button>` : ''}</div>
    ${units.length ? `<div class="card st-sheet" id="st-sheet"><h2 class="st-sheet-title">${esc(meta.name)} <span>${esc(meta.code || '')} · formula sheet</span></h2>${units.map(({ u, ts }) => `<h3>${esc(u.name)}</h3>${ts.map((t) => `<div class="st-fgroup"><h4>${esc(t.name)}</h4>${t.formulas.map((f) => `<div class="st-f"><span class="st-fname">${line(f.name)}</span><span class="st-ftex">${tex(f.tex, true)}</span>${f.note ? `<span class="st-fnote">${line(f.note)}</span>` : ''}</div>`).join('')}</div>`).join('')}`).join('')}</div>`
    : `<p class="soft pad">${any ? 'The sheet fills in as you go: a topic\'s formulas are added once you have read it. Whole course shows all of them now.' : 'No formulas are written for this course yet.'}</p>`}`;
}
function examHtml(meta, c) {
  const x = P.x[meta.id]; const p = progress(meta.id); const weak = weakOf(meta.id);
  const papers = Object.values(P.m).filter((m) => m.course === meta.id).sort((a, b) => b.at - a.at);
  const pool = c ? paperPool(meta.id, c).length : 0;
  const units = c?.units || []; const cover = new Set(coverOf(meta.id, c)); const whole = cover.size === units.length;
  const inCover = c ? topicsOf(c).filter((t) => cover.has(t.unit.id)) : [];
  return `<div class="card pad st-exam">
      <label class="field st-date"><span>Exam date</span><input type="date" data-ch="exam-date" value="${esc(x?.date || '')}"></label>
      <p class="soft">${x && isDay(x.date) ? `${esc(niceDay(x.date))}, ${inDays(daysTo(x.date))}.` : 'Set the date and it shows on Today.'}${c ? ` ${p.done} of ${p.of} topics passed.` : ''}</p>
    </div>
    ${c ? `<h2 class="section-title">Sit a paper</h2><div class="card pad"><p class="soft">Questions in the style of the exam: derive, explain and solve. Sit it on paper with the clock running, then mark it against the full solutions.</p>
      ${units.length > 1 ? `<p class="st-covers">What it covers</p><div class="st-actions st-cover">${units.map((u, i) => `<button class="pill-btn${cover.has(u.id) ? ' on' : ''}" data-act="cover" data-u="${esc(u.id)}" aria-pressed="${cover.has(u.id)}" title="${esc(u.name)}">Unit ${i + 1}</button>`).join('')}${whole ? '' : '<button class="pill-btn" data-act="cover" data-u="">All</button>'}</div>
      <p class="soft st-hint">${whole ? 'The whole course' : esc(units.filter((u) => cover.has(u.id)).map((u) => u.name).join(', '))} · ${inCover.filter((t) => tGet(meta.id, t.id).done).length} of ${inCover.length} topics passed · ${pool} questions to draw from. Tap a unit to leave it out or put it back.</p>` : ''}
      <div class="st-actions">${[[5, 'Short · 5 questions'], [8, 'Full · 8 questions']].map(([n, label]) => `<button class="btn" data-act="paper" data-n="${n}" ${pool >= n ? '' : 'disabled'}>${label}</button>`).join('')}<button class="btn" data-act="paper" data-n="5" data-weak="1" ${weak.length ? '' : 'disabled'}>Weak spots only</button></div>
      ${pool < 5 ? '<p class="soft">There are not enough questions written yet for a paper.</p>' : ''}</div>` : ''}
    ${weak.length ? `<h2 class="section-title">Weak spots</h2><div class="card st-list">${weak.slice(0, 8).map((t) => row('topic', `data-c="${esc(meta.id)}" data-t="${esc(t.id)}"`, ['rose', 'refresh'], esc(t.name), `${esc(t.unit.name)} · missed ${tGet(meta.id, t.id).weak} ${tGet(meta.id, t.id).weak === 1 ? 'time' : 'times'}`)).join('')}</div>` : ''}
    ${papers.length ? `<h2 class="section-title">Papers you sat</h2><div class="card st-list">${papers.slice(0, 8).map((m) => `<div class="r-row st-row"><span class="r-flag ${m.score / m.of >= PASS ? 'teal' : 'amber'}">${D.icon('doc')}</span><span class="r-text"><span class="r-place">${m.score} / ${m.of} · ${Math.round((m.score / m.of) * 100)}%</span><span class="r-when">${esc(niceDay(D.dayKey(m.at)))} · ${m.mins} min</span></span></div>`).join('')}</div>` : ''}
    <p class="soft st-hint">Past papers go in this course's folder on your PC, in a folder called Past papers. They are listed under Files.</p>`;
}
async function paintFiles(meta) {
  const where = `${DIR}/${meta.folder || meta.id}`;
  const box = () => (active() && route.p === 'course' && route.c === meta.id && route.tab === 'files' ? $('st-files') : null);
  const walk = async (path, depth) => {
    const d = await D.api(`/api/drive/list?path=${encodeURIComponent(path)}`);
    const out = [];
    for (const it of d.items.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.type === 'folder' ? -1 : 1))) {
      if (it.type === 'folder') { if (depth < 2) out.push({ folder: it.name, items: await walk(`${path}/${it.name}`, depth + 1) }); } else if (it.name !== 'course.json') out.push(it);
    }
    return out;
  };
  const draw = (items) => items.map((it) => (it.folder ? `<h3 class="st-fold">${esc(it.folder)}</h3>${it.items.length ? draw(it.items) : '<p class="soft st-empty">Empty</p>'}` : `<a class="r-row st-row" href="${esc(D.PC + it.url)}" target="_blank" rel="noopener"><span class="r-flag blue">${D.icon('doc')}</span><span class="r-text"><span class="r-place">${esc(it.name)}</span><span class="r-when">${esc(D.fmtBytes(it.size))}</span></span></a>`)).join('');
  const open = `<div class="st-actions"><button class="btn" data-act="vault" data-path="${esc(where)}">${D.icon('folder')}Open this folder in the Vault</button></div>`;
  try {
    const items = await walk(where, 0); const el = box(); if (!el) return;
    el.innerHTML = `${open}${items.length ? `<div class="card st-list st-files">${draw(items)}</div>` : '<p class="soft pad">Nothing here yet. Slides, notes, assignment briefs and past papers put in this folder show up here.</p>'}`;
  } catch (e) { const el = box(); if (el) el.innerHTML = e.status === 404 ? '<p class="soft pad">This course has no folder on your PC yet.</p>' : D.failHtml(e); }
}

// ---------------- one topic: learn, worked examples, practice, check ----------------
const STEPS = [['learn', 'Learn'], ['ex', 'Worked examples'], ['pr', 'Practice'], ['check', 'Check']];
function paintTopic(meta, c) {
  const t = topicsOf(c).find((x) => x.id === route.t);
  if (!t || !written(t)) return go({ p: 'course', c: meta.id, tab: 'path' });
  title(t.name);
  const p = tGet(meta.id, t.id); const step = route.step || firstStep(p, t);
  const done = { learn: !!p.s?.l, ex: !!p.s?.e, pr: !!(p.p && Object.keys(p.p).length >= Math.min(2, (t.practice || []).length)), check: !!p.done };
  let html = `<p class="st-term">${esc(meta.name)} · ${esc(t.unit.name)}</p>
    <div class="st-steps" role="tablist">${STEPS.map(([k, label], i) => `<button role="tab" class="st-step${k === step ? ' on' : ''}${done[k] ? ' done' : ''}" aria-selected="${k === step}" data-act="step" data-k="${k}"><b>${done[k] ? D.icon('check') : i + 1}</b><span>${label}</span></button>`).join('')}</div>`;
  if (step === 'learn') html += `<article class="card st-read">${blocks(t.learn)}${(t.formulas || []).length ? `<h3>To remember</h3><div class="st-keep">${t.formulas.map((f) => `<div class="st-f"><span class="st-fname">${line(f.name)}</span><span class="st-ftex">${tex(f.tex, true)}</span>${f.note ? `<span class="st-fnote">${line(f.note)}</span>` : ''}</div>`).join('')}</div>` : ''}</article>
      <div class="st-actions end"><button class="btn btn-primary" data-act="read">I have read this · on to the worked examples</button></div>`;
  else if (step === 'ex') html += exHtml(t);
  else if (step === 'pr') html += prHtml(meta, t, p);
  else html += checkIntro(meta, t, p);
  $('st-body').innerHTML = html;
}
const firstStep = (p, t) => (!p.s?.l ? 'learn' : !p.s?.e && (t.examples || []).length ? 'ex' : !p.done && (t.practice || []).some((q) => !(p.p || {})[q.id]) ? 'pr' : 'check');
function exHtml(t) {
  const list = t.examples || []; const seen = route.seen || {};
  if (!list.length) return '<p class="soft pad">No worked examples for this topic.</p><div class="st-actions end"><button class="btn btn-primary" data-act="ex-done">On to practice</button></div>';
  return `${list.map((x, i) => {
    const n = seen[i] || 0; const all = n >= x.steps.length;
    return `<article class="card st-read st-ex"><h3>Example ${i + 1}${x.title ? ` · ${line(x.title)}` : ''}</h3>${blocks(x.q)}
      <div class="st-sol">${x.steps.slice(0, n).map((s, k) => `<div class="st-solstep"><span class="st-k">${k + 1}</span><div>${blocks(Array.isArray(s) ? s : [s])}</div></div>`).join('')}${all && x.ans ? `<p class="st-answer">${line(x.ans)}</p>` : ''}</div>
      ${all ? '' : `<div class="st-actions"><button class="btn btn-primary" data-act="ex-step" data-i="${i}">${n ? 'Next step' : 'Show the first step'}</button><button class="btn" data-act="ex-all" data-i="${i}">Show it all</button></div><p class="soft st-hint">Try the next step yourself before you look.</p>`}</article>`;
  }).join('')}<div class="st-actions end"><button class="btn btn-primary" data-act="ex-done">On to practice</button></div>`;
}
const LEVEL = ['', 'Warm-up', 'Standard', 'Exam level'];
function prHtml(meta, t, p) {
  const list = t.practice || []; const got = p.p || {}; const openq = route.open || {};
  if (!list.length) return '<p class="soft pad">No practice problems for this topic yet.</p><div class="st-actions end"><button class="btn btn-primary" data-act="step" data-k="check">On to the check</button></div>';
  const right = list.filter((q) => got[q.id] === 1).length;
  return `<p class="soft st-hint">Work each one on paper first. ${right} of ${list.length} right so far.</p>${list.map((q, i) => {
    const o = openq[q.id] || {}; const st = got[q.id];
    return `<article class="card st-read st-q${st === 1 ? ' right' : st === 0 ? ' seen' : ''}" data-q="${esc(q.id)}"><h3><span>Problem ${i + 1}</span><em class="st-level l${q.level || 2}">${LEVEL[q.level || 2]}</em>${st === 1 ? `<span class="st-ok">${D.icon('check')}Right</span>` : ''}</h3>${blocks(q.q)}
      ${q.ans ? `<div class="st-ans"><input type="text" inputmode="decimal" autocomplete="off" aria-label="Your answer" placeholder="Your answer" value="${esc(o.val || '')}"><span class="st-unit-of">${line(q.ans.unit || '')}</span><button class="btn" data-act="pr-check" data-q="${esc(q.id)}">Check</button></div>${o.msg ? `<p class="st-msg ${o.ok ? 'ok' : 'no'}">${esc(o.msg)}</p>` : ''}` : ''}
      <div class="st-actions">${q.hint && !o.hint ? `<button class="btn" data-act="pr-hint" data-q="${esc(q.id)}">Hint</button>` : ''}${o.sol ? '' : `<button class="btn" data-act="pr-sol" data-q="${esc(q.id)}">${q.ans ? 'Show the solution' : 'Show the model answer'}</button>`}</div>
      ${o.hint && q.hint ? `<p class="st-note">${line(q.hint)}</p>` : ''}
      ${o.sol ? `<div class="st-sol">${blocks(q.sol)}</div>${q.ans ? '' : `<div class="st-actions"><span class="soft">Did you have it?</span><button class="btn" data-act="pr-self" data-q="${esc(q.id)}" data-v="1">Yes</button><button class="btn" data-act="pr-self" data-q="${esc(q.id)}" data-v="0">Not yet</button></div>`}` : ''}</article>`;
  }).join('')}<div class="st-actions end"><button class="btn btn-primary" data-act="step" data-k="check">On to the check</button></div>`;
}
function checkIntro(meta, t, p) {
  const n = (t.check || []).length; const marks = (t.check || []).reduce((s, q) => s + (q.marks || 1), 0);
  if (!n) return '<p class="soft pad">No check is written for this topic yet.</p>';
  const last = p.c ? `<p class="st-msg ${p.done ? 'ok' : 'no'}">${p.done ? 'Passed' : 'Last try'}: ${p.c.score} of ${p.c.of} (${Math.round((p.c.score / p.c.of) * 100)}%)${p.done && p.due ? `. It comes back for a short review ${inDays(Math.max(0, Math.round((p.due - Date.now()) / DAY)))}.` : '.'}</p>` : '';
  return `<div class="card pad st-checkin"><h3>Check: ${esc(t.name)}</h3><p>${n} questions, ${marks} marks. ${Math.round(PASS * 100)}% passes the topic. Close your notes, work on paper, then mark it.</p>${last}
    <div class="st-actions"><button class="btn btn-primary" data-act="check-go">${p.c ? 'Sit the check again' : 'Start the check'}</button></div></div>`;
}

// ---------------- a check, a review or a paper being answered ----------------
// run = { kind, c, t, qs: [{ q, topic }], ans: { i: value }, self: { i: marks }, marked, started, mins, back }
function shuffle(a, seed) { const r = [...a]; let s = seed >>> 0; for (let i = r.length - 1; i > 0; i--) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const j = s % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; }
// questions a paper may draw: the checks' sums and written answers, and the harder practice problems
function paperPool(id, c, weakOnly) {
  const weak = new Set(weakOf(id).map((t) => t.id)); const out = [];
  const cover = new Set(coverOf(id, c));
  for (const t of topicsOf(c)) {
    if (!written(t) || (weakOnly ? !weak.has(t.id) : !cover.has(t.unit.id))) continue;
    (t.check || []).forEach((q, i) => { if (q.type !== 'mc') out.push({ q, topic: t.id, unit: t.unit.id, key: `${t.id}/c${i}` }); });
    for (const q of t.practice || []) if ((q.level || 2) >= 3) out.push({ key: `${t.id}/${q.id}`, unit: t.unit.id, q: q.ans ? { type: 'num', q: q.q, v: q.ans.v, unit: q.ans.unit, tol: q.ans.tol, sol: q.sol, marks: 4 } : { type: 'write', q: q.q, model: q.sol, marks: 4 }, topic: t.id });
  }
  return out;
}
function startRun(r) { run = { ans: {}, self: {}, marked: false, started: Date.now(), ...r }; clearInterval(tick); if (r.mins) tick = setInterval(clock, 1000); saveRun(); screenOn(true); paint(); window.scrollTo(0, 0); }
// A run is kept on the device while it is open, and the screen stays on until it is marked.
function saveRun(soon) {
  clearTimeout(runTimer);
  const write = () => { if (run && !run.result) D.store.set(RUN, run); else D.store.del(RUN); };
  if (soon) runTimer = setTimeout(write, 500); else write();
}
function endRun() { run = null; clearInterval(tick); clearTimeout(runTimer); D.store.del(RUN); screenOn(false); }
function backRun() {
  const r = D.store.get(RUN); if (!r) return;
  const age = Date.now() - (r.started || 0); const limit = r.mins ? (r.mins + 90) * 60000 : 12 * 3600000;
  if (!Array.isArray(r.qs) || !r.qs.length || r.result || !(age >= 0 && age < limit)) { D.store.del(RUN); return; }
  run = { ...r, ans: r.ans || {}, self: r.self || {} };
  if (run.mins && !run.marked) tick = setInterval(clock, 1000);
}
async function screenOn(on) {
  try {
    if (!on) { const w = wake; wake = null; await w?.release(); return; }
    if (!wake && document.visibilityState === 'visible' && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
  } catch { wake = null; }
}
function clock() {
  const el = document.getElementById('st-clock'); if (!el || !run || run.marked) { if (!run || run.marked) clearInterval(tick); return; }
  const left = run.mins * 60 - Math.floor((Date.now() - run.started) / 1000);
  el.textContent = left >= 0 ? `${Math.floor(left / 60)}:${pad(left % 60)} left` : `${Math.floor(-left / 60)}:${pad(-left % 60)} over`;
  el.classList.toggle('over', left < 0);
}
const qMarks = (q) => q.marks || 1;
function auto(q, a) { return q.type === 'mc' ? (a === q.a ? qMarks(q) : 0) : q.type === 'num' ? (near(num(a), q.v, q.tol) ? qMarks(q) : 0) : null; }
function paintRun() {
  const r = run; const names = { check: 'Check', review: 'Review', paper: 'Paper' };
  title(`${names[r.kind]}: ${r.name}`);
  const total = r.qs.reduce((s, x) => s + qMarks(x.q), 0);
  const head = r.marked ? '' : `<div class="st-runhead"><span class="soft">${r.qs.length} questions · ${total} marks${r.kind === 'paper' ? '' : ` · ${Math.round(PASS * 100)}% to pass`}</span>${r.mins ? '<b id="st-clock"></b>' : ''}</div>`;
  const qs = r.qs.map(({ q }, i) => {
    const a = r.ans[i]; const m = qMarks(q);
    let inner = `<h3><span>Question ${i + 1}</span><em class="st-level">${m} ${m === 1 ? 'mark' : 'marks'}</em></h3>${blocks(typeof q.q === 'string' ? [q.q] : q.q)}`;
    if (q.type === 'mc') inner += `<div class="st-opts">${q.opts.map((o, k) => `<label class="st-opt${r.marked ? (k === q.a ? ' is' : a === k ? ' was' : '') : ''}"><input type="radio" name="st-q${i}" data-ch="mc" data-i="${i}" value="${k}" ${a === k ? 'checked' : ''} ${r.marked ? 'disabled' : ''}><span>${line(o)}</span></label>`).join('')}</div>`;
    else if (q.type === 'num') inner += `<div class="st-ans"><input type="text" inputmode="decimal" autocomplete="off" aria-label="Your answer" placeholder="Your answer" data-in="num" data-i="${i}" value="${esc(a ?? '')}" ${r.marked ? 'disabled' : ''}><span class="st-unit-of">${line(q.unit || '')}</span></div>`;
    else inner += r.marked ? '' : '<p class="soft st-hint">Write this one out on paper. You mark it against the model answer at the end.</p>';
    if (r.marked) {
      const got = auto(q, a);
      if (got != null) inner += `<p class="st-msg ${got ? 'ok' : 'no'}">${got ? 'Right' : q.type === 'num' ? `Not right. The answer is ${fmt(q.v)}` : 'Not right.'}${got ? '' : q.type === 'num' && q.unit ? ` <span class="st-unit-of">${line(q.unit)}</span>` : ''} · ${got} / ${m}</p>`;
      if (q.why) inner += `<p class="st-note">${line(q.why)}</p>`;
      if (q.sol || q.model) inner += `<div class="st-sol">${blocks(q.sol || q.model)}</div>`;
      if (got == null) inner += `<div class="st-actions st-self"><span class="soft">Marks you give yourself:</span>${Array.from({ length: m + 1 }, (_, k) => `<button class="pill-btn${r.self[i] === k ? ' on' : ''}" data-act="self" data-i="${i}" data-v="${k}">${k}</button>`).join('')}</div>`;
    }
    return `<article class="card st-read st-q" data-i="${i}">${inner}</article>`;
  }).join('');
  let foot;
  if (!r.marked) foot = `<div class="st-actions end"><button class="btn btn-primary" data-act="mark">Mark it</button></div>`;
  else {
    const open = r.qs.some(({ q }, i) => auto(q, r.ans[i]) == null && r.self[i] == null);
    foot = r.result ? resultHtml(r) : `<div class="st-actions end"><button class="btn btn-primary" data-act="finish" ${open ? 'disabled' : ''}>Finish</button>${open ? '<span class="soft">Give yourself marks for the written answers first.</span>' : ''}</div>`;
  }
  $('st-body').innerHTML = `${head}${r.result ? resultHtml(r) : ''}${qs}${r.result ? '' : foot}`;
  if (r.mins && !r.marked) clock();
}
function resultHtml(r) {
  const { score, of, pass } = r.result; const pc = Math.round((score / of) * 100);
  const next = r.kind === 'paper' ? '' : pass ? (r.kind === 'check' ? `It is passed, and comes back for a short review ${inDays(GAPS[0])}.` : 'Still solid. It comes back again later.') : (r.kind === 'check' ? 'Not passed yet. Go over the solutions below, do the practice problems you skipped, then sit it again.' : 'It has slipped. It is marked as a weak spot and comes back in two days.');
  return `<div class="card pad st-result ${pass ? 'ok' : 'no'}"><h3>${score} of ${of} · ${pc}%</h3><p>${r.kind === 'paper' ? (r.missed.length ? `Topics to go over: ${r.missed.map(esc).join(', ')}.` : 'Nothing missed.') : next}</p>
    <div class="st-actions"><button class="btn btn-primary" data-act="run-done">${r.kind === 'check' && pass ? 'Back to the path' : 'Done'}</button>${r.kind === 'check' && !pass ? '<button class="btn" data-act="check-go">Sit it again</button>' : ''}</div></div>`;
}
function finishRun() {
  const r = run; let score = 0; let of = 0; const missed = new Map();
  r.qs.forEach(({ q, topic }, i) => { const m = qMarks(q); const got = auto(q, r.ans[i]) ?? (r.self[i] || 0); score += got; of += m; if (got < m * 0.5) missed.set(topic, (missed.get(topic) || 0) + 1); });
  const pass = score / of >= (r.kind === 'review' ? 0.6 : PASS); const now = Date.now();
  if (r.kind === 'check') {
    const p = tGet(r.c, r.t);
    tSet(r.c, r.t, { c: { score, of, at: now, n: (p.c?.n || 0) + 1 }, ...(pass ? { done: p.done || now, iv: 0, due: now + GAPS[0] * DAY, weak: Math.max(0, (p.weak || 0) - 1) } : { weak: (p.weak || 0) + 1 }) });
  } else if (r.kind === 'review') {
    const p = tGet(r.c, r.t); const iv = pass ? Math.min(GAPS.length - 1, (p.iv || 0) + 1) : 0;
    tSet(r.c, r.t, { iv, due: now + (pass ? GAPS[iv] : 2) * DAY, weak: pass ? Math.max(0, (p.weak || 0) - 1) : (p.weak || 0) + 1, rv: now });
  } else {
    const c = courses.get(r.c); const names = [];
    for (const [topic] of missed) { const p = tGet(r.c, topic); tSet(r.c, topic, { weak: (p.weak || 0) + 1 }); names.push(topicsOf(c).find((t) => t.id === topic)?.name || topic); }
    r.missed = names; const id = D.newId().slice(0, 10);
    P.m[id] = { course: r.c, at: now, score, of, mins: Math.max(1, Math.round((now - r.started) / 60000)), wrong: [...missed.keys()] }; changed();
  }
  r.result = { score, of, pass }; saveRun(); screenOn(false); push(true); paint(); window.scrollTo(0, 0);
}

// ---------------- assignments ----------------
function asgSheet(existing, course) {
  const it = existing || { course: course || index.courses[0]?.id };
  const body = D.openSheet(existing ? 'Change this assignment' : 'Add an assignment', `
    <label class="field"><span>Course</span><select id="sa-course">${index.courses.map((c) => `<option value="${esc(c.id)}"${c.id === it.course ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Name</span><input id="sa-title" type="text" maxlength="80" placeholder="Assignment 1" value="${esc(it.title || '')}"></label>
    <div class="ev-two"><label class="field"><span>Due</span><input id="sa-due" type="date" value="${esc(it.due || '')}"></label><label class="field"><span>Marks (if you know)</span><input id="sa-of" type="text" inputmode="decimal" maxlength="6" value="${esc(it.of || '')}"></label></div>
    <label class="field"><span>What it asks (paste the questions)</span><textarea id="sa-brief" rows="5" maxlength="6000">${esc(it.brief || '')}</textarea></label>
    <button class="btn btn-primary btn-block" id="sa-save">Save</button>
    ${existing ? '<button class="btn btn-block danger-text" id="sa-del">Remove</button>' : ''}`);
  const q = (id) => body.querySelector(`#${id}`);
  if (!existing) setTimeout(() => q('sa-title').focus(), 80);
  q('sa-save').addEventListener('click', () => {
    const titleV = q('sa-title').value.trim(); const due = q('sa-due').value;
    if (!titleV) return D.showToast('Give it a name.', 'error');
    if (due && !isDay(due)) return D.showToast('Pick the date.', 'error');
    const id = it.id || D.newId().slice(0, 12);
    P.a[id] = { st: 'todo', ...it, id, course: q('sa-course').value, title: titleV, due, of: q('sa-of').value.trim(), brief: q('sa-brief').value.trim(), at: Date.now() };
    changed(); D.closeSheet(); D.showToast('Saved', 'success');
    if (existing) paint(); else go({ p: 'asg', a: id, c: P.a[id].course, from: route.p === 'course' ? 'course' : 'home' });
  });
  q('sa-del')?.addEventListener('click', async () => {
    if (!(await D.showConfirm(`Remove ${existing.title}?`, 'It goes from Study on all your devices.', 'Remove'))) return;
    P.a[existing.id] = { id: existing.id, gone: 1, at: Date.now() }; changed(); D.closeSheet(); back();
  });
}
function paintAsg() {
  const a = P.a[route.a]; if (!a || a.gone) return go({ p: 'home', tab: 'asg' });
  title(a.title);
  const c = courses.get(a.course); const meta = courseMeta(a.course);
  const all = c ? topicsOf(c).filter(written) : []; const picked = new Set(a.topics || []);
  const n = isDay(a.due) ? daysTo(a.due) : null;
  $('st-body').innerHTML = `<p class="st-term">${esc(meta?.name || '')}${n == null ? '' : ` · due ${esc(niceDay(a.due))}, ${inDays(n)}`}${a.of ? ` · ${esc(a.of)} marks` : ''}</p>
    <div class="st-actions">${Object.entries(ST).map(([k, label]) => `<button class="pill-btn${a.st === k ? ' on' : ''}" data-act="asg-st" data-k="${k}">${label}</button>`).join('')}<button class="pill-btn" data-act="asg-edit">Change</button></div>
    ${a.st === 'marked' ? `<label class="field st-date"><span>Marks you got</span><input type="text" inputmode="decimal" maxlength="6" data-ch="asg-got" value="${esc(a.got || '')}"></label>` : ''}
    <h2 class="section-title">What it asks</h2><div class="card pad st-brief">${a.brief ? esc(a.brief).replace(/\n/g, '<br>') : '<span class="soft">Nothing pasted yet. Change › paste the questions here, so they sit beside your working.</span>'}</div>
    ${all.length ? `<h2 class="section-title">Topics it leans on</h2><div class="card pad"><div class="chips st-chips">${all.filter((t) => picked.has(t.id)).map((t) => `<button class="chip on" data-act="topic" data-c="${esc(a.course)}" data-t="${esc(t.id)}">${esc(t.name)}</button>`).join('') || '<span class="soft">None picked yet.</span>'}</div><div class="st-actions"><button class="btn" data-act="asg-topics">Pick the topics</button></div><p class="soft st-hint">Each one opens its worked examples: the method for a question of that kind.</p></div>` : ''}
    <h2 class="section-title">Your working notes</h2><textarea class="st-notes" rows="8" maxlength="12000" data-in="asg-notes" placeholder="Method, numbers, what is left to do…">${esc(a.notes || '')}</textarea>
    <div class="st-actions"><button class="btn" data-act="vault" data-path="${esc(`${DIR}/${meta?.folder || a.course}`)}">${D.icon('folder')}The course folder in the Vault</button></div>`;
  if (!c && meta?.file) loadCourse(a.course).then(() => { if (active() && route.p === 'asg' && route.a === a.id) paint(); }).catch(() => {});
}
function topicsSheet(a) {
  const c = courses.get(a.course); const picked = new Set(a.topics || []);
  const body = D.openSheet('Topics it leans on', `<div class="st-pick">${(c.units || []).map((u) => { const ts = u.topics.filter(written); return ts.length ? `<h3>${esc(u.name)}</h3>${ts.map((t) => `<label class="st-opt"><input type="checkbox" value="${esc(t.id)}" ${picked.has(t.id) ? 'checked' : ''}><span>${esc(t.name)}</span></label>`).join('')}` : ''; }).join('')}</div><button class="btn btn-primary btn-block" id="st-pick-ok">Done</button>`);
  body.querySelector('#st-pick-ok').addEventListener('click', () => { P.a[a.id] = { ...a, topics: [...body.querySelectorAll('input:checked')].map((x) => x.value), at: Date.now() }; changed(); D.closeSheet(); paint(); });
}

// ---------------- labs ----------------
function labsHtml(meta, c) {
  const list = c.labs || [];
  return `${c.note ? `<p class="st-note">${line(c.note)}</p>` : ''}${list.length ? `<div class="card st-list">${list.map((x, i) => { const l = P.l[tKey(meta.id, x.id)]; const rows = (l?.rows || x.table?.sample || []).filter((r) => r.some((v) => v !== '' && v != null)).length;
    return `<button class="r-row st-row st-topic" data-act="lab" data-c="${esc(meta.id)}" data-t="${esc(x.id)}"><span class="st-num">${i + 1}</span><span class="r-text"><span class="r-place">${esc(x.name)}</span><span class="r-when">${rows ? `${rows} ${rows === 1 ? 'reading' : 'readings'} entered` : 'No readings yet'}${l?.ticks?.length ? ` · ${l.ticks.length} of ${(x.checklist || []).length} ticked` : ''}</span></span><span class="st-mark">${D.icon('chev')}</span></button>`; }).join('')}</div>` : '<p class="soft pad">No experiments are written yet.</p>'}`;
}
const typed = (x, l, r, k) => (l.rows?.[r] || [])[k] ?? x.table?.sample?.[r]?.[k] ?? '';
function labVals(x, l) {
  const consts = {}; for (const k of x.table?.consts || []) { const v = l.consts?.[k.k]; consts[k.k] = v !== undefined && v !== '' ? num(v) : k.v; }
  const cols = x.table?.cols || []; const rows = []; const byCol = {};
  for (let r = 0; r < (x.table?.rows || 0); r++) {
    const vars = { ...consts, n: r + 1 }; const outRow = [];
    for (let k = 0; k < cols.length; k++) {
      const col = cols[k]; const v = col.calc ? calc(col.calc, vars) : num(typed(x, l, r, k));
      vars[col.k] = v; outRow.push(v); (byCol[col.k] ||= []).push(v);
    }
    rows.push(outRow);
  }
  const res = {}; for (const r of x.results || []) { res[r.k || r.name] = calc(r.expr, { ...consts, ...res }, byCol); }
  return { consts, rows, res };
}
function paintLab(meta, c) {
  const x = (c.labs || []).find((e) => e.id === route.t); if (!x) return go({ p: 'course', c: meta.id, tab: 'path' });
  title(x.name);
  const l = P.l[tKey(meta.id, x.id)] || {}; const v = labVals(x, l); const cols = x.table?.cols || [];
  const sec = (name, inner) => (inner ? `<h2 class="section-title">${name}</h2>${inner}` : '');
  const cell = (col, k, r, ri) => (col.calc ? `<td class="st-calc" data-cell="${ri}-${k}">${esc(fmt(r[k]))}</td>` : `<td><input type="text" inputmode="decimal" aria-label="${esc(col.k)} ${ri + 1}" data-in="lab-cell" data-r="${ri}" data-k="${k}" value="${esc(typed(x, l, ri, k))}"></td>`);
  $('st-body').innerHTML = `<p class="st-term">${esc(meta.name)}</p>
    ${sec('Aim', x.aim ? `<div class="card pad st-read"><p>${line(x.aim)}</p></div>` : '')}
    ${sec('Apparatus', (x.apparatus || []).length ? `<div class="card pad st-read"><ul>${x.apparatus.map((s) => `<li>${line(s)}</li>`).join('')}</ul></div>` : '')}
    ${sec('Theory', (x.theory || []).length ? `<article class="card st-read">${blocks(x.theory)}</article>` : '')}
    ${sec('Procedure', (x.procedure || []).length ? `<div class="card pad st-read"><ol>${x.procedure.map((s) => `<li>${line(s)}</li>`).join('')}</ol></div>` : '')}
    ${x.table ? `<h2 class="section-title">Your readings</h2><div class="card pad st-lab">
      ${(x.table.consts || []).length ? `<details class="st-fixed" ${x.table.consts.length > 4 && narrow() ? '' : 'open'}><summary>Fixed values of the rig</summary><div class="st-consts">${x.table.consts.map((k) => `<label class="st-field"><div class="st-lbl">${line(k.name)}${k.unit ? ` (${line(k.unit)})` : ''}</div><input type="text" inputmode="decimal" data-in="lab-const" data-k="${esc(k.k)}" value="${esc(l.consts?.[k.k] ?? (k.v ?? ''))}"></label>`).join('')}</div></details>` : ''}
      <div class="st-tablewrap">${x.table.flip
    ? `<table class="st-table st-readings st-flip"><thead><tr><th>${esc(x.table.each || 'Reading')}</th>${v.rows.map((_, ri) => `<th>${ri + 1}</th>`).join('')}</tr></thead><tbody>
      ${cols.map((col, k) => (col.hide ? '' : `<tr><th scope="row">${line(col.name)}${col.unit ? `<small>${line(col.unit)}</small>` : ''}</th>${v.rows.map((r, ri) => cell(col, k, r, ri)).join('')}</tr>`)).join('')}
      </tbody></table>`
    : `<table class="st-table st-readings"><thead><tr><th>No.</th>${cols.map((col) => (col.hide ? '' : `<th>${line(col.name)}${col.unit ? `<small>${line(col.unit)}</small>` : ''}</th>`)).join('')}</tr></thead><tbody>
      ${v.rows.map((r, ri) => `<tr><td>${ri + 1}</td>${cols.map((col, k) => (col.hide ? '' : cell(col, k, r, ri))).join('')}</tr>`).join('')}
      </tbody></table>`}</div><p class="soft st-hint">${x.table.sample ? 'These are the readings from your observation book. Change any of them and' : 'Type what you measured;'} the shaded ${x.table.flip ? 'rows' : 'columns'} and the results work themselves out.</p></div>` : ''}
    ${(x.results || []).length ? `<h2 class="section-title">Results</h2><div class="card st-list st-results">${x.results.map((r) => `<div class="r-row st-row"><span class="r-text"><span class="r-place">${line(r.name)}</span></span><b class="st-res" data-res="${esc(r.k || r.name)}">${esc(fmt(v.res[r.k || r.name])) || '–'}</b><span class="st-unit-of">${line(r.unit || '')}</span></div>`).join('')}</div>` : ''}
    ${sec('Calculations', (x.calcs || []).length ? `<article class="card st-read">${blocks(x.calcs)}</article>` : '')}
    ${(x.viva || []).length ? `<h2 class="section-title">Viva questions</h2><div class="card st-list">${x.viva.map((q, i) => `<div class="st-viva"><button class="r-row st-row" data-act="viva" data-i="${i}"><span class="r-text"><span class="r-place st-wrap-ok">${line(q.q)}</span></span><span class="st-mark">${D.icon('chev')}</span></button>${route.viva?.[i] ? `<p class="st-note">${line(q.a)}</p>` : ''}</div>`).join('')}</div>` : ''}
    ${(x.checklist || []).length ? `<h2 class="section-title">Before you hand in the report</h2><div class="card pad">${x.checklist.map((s, i) => `<label class="st-opt"><input type="checkbox" data-ch="lab-tick" value="${i}" ${(l.ticks || []).includes(i) ? 'checked' : ''}><span>${line(s)}</span></label>`).join('')}</div>` : ''}`;
}
function labRepaint(meta, x) { // only the worked-out cells, so typing keeps its place
  const l = P.l[tKey(meta, x.id)] || {}; const v = labVals(x, l); const cols = x.table?.cols || [];
  v.rows.forEach((r, ri) => cols.forEach((col, k) => { if (col.calc) { const el = document.querySelector(`[data-cell="${ri}-${k}"]`); if (el) el.textContent = fmt(r[k]); } }));
  for (const r of x.results || []) { const el = document.querySelector(`[data-res="${CSS.escape(r.k || r.name)}"]`); if (el) el.textContent = fmt(v.res[r.k || r.name]) || '–'; }
}
const labNow = () => { const c = courses.get(route.c); return (c?.labs || []).find((e) => e.id === route.t); };
function labSet(patch) { const k = tKey(route.c, route.t); P.l[k] = { ...(P.l[k] || {}), ...patch, at: Date.now() }; changed(); }

// ---------------- what the buttons do ----------------
const topicNow = () => topicsOf(courses.get(route.c)).find((x) => x.id === route.t);
const reroute = (patch) => { route = { ...route, ...patch }; paint(); };
const ACTS = {
  tab: (b) => go({ p: 'home', tab: b.dataset.k }),
  ctab: (b) => go({ p: 'course', c: route.c, tab: b.dataset.k }),
  course: (b) => go({ p: 'course', c: b.dataset.c, tab: b.dataset.k || 'path' }),
  topic: (b) => go({ p: 'topic', c: b.dataset.c, t: b.dataset.t }),
  lab: (b) => go({ p: 'lab', c: b.dataset.c, t: b.dataset.t }),
  step: (b) => { reroute({ step: b.dataset.k }); window.scrollTo(0, 0); },
  read: () => { const p = tGet(route.c, route.t); tSet(route.c, route.t, { s: { ...(p.s || {}), l: p.s?.l || Date.now() } }); reroute({ step: 'ex' }); window.scrollTo(0, 0); },
  'ex-step': (b) => reroute({ seen: { ...(route.seen || {}), [b.dataset.i]: ((route.seen || {})[b.dataset.i] || 0) + 1 } }),
  'ex-all': (b) => reroute({ seen: { ...(route.seen || {}), [b.dataset.i]: 99 } }),
  'ex-done': () => { const p = tGet(route.c, route.t); tSet(route.c, route.t, { s: { ...(p.s || {}), e: p.s?.e || Date.now() } }); reroute({ step: 'pr' }); window.scrollTo(0, 0); },
  'pr-check': (b) => {
    const t = topicNow(); const q = t.practice.find((x) => x.id === b.dataset.q); const card = b.closest('.st-q'); const val = card.querySelector('input').value;
    const o = { ...((route.open || {})[q.id] || {}), val }; const got = num(val);
    if (!Number.isFinite(got)) { o.msg = 'Type a number, like 1250 or 3.2e4.'; o.ok = false; } else if (near(got, q.ans.v, q.ans.tol)) { o.msg = 'Right.'; o.ok = true; setPr(q.id, 1); } else {
      o.tries = (o.tries || 0) + 1; o.ok = false;
      const ratio = got / q.ans.v; const pow = Math.round(Math.log10(Math.abs(ratio)));
      o.msg = pow !== 0 && near(got / 10 ** pow, q.ans.v, 0.02) ? 'The digits are right but the size is off by a power of ten. Check the units.' : near(-got, q.ans.v, q.ans.tol) ? 'Right size, wrong sign.' : o.tries >= 2 ? 'Not yet. Look at the hint or the solution, then try the next one cold.' : 'Not yet. Check your working and try once more.';
    }
    reroute({ open: { ...(route.open || {}), [q.id]: o } });
  },
  'pr-hint': (b) => reroute({ open: { ...(route.open || {}), [b.dataset.q]: { ...((route.open || {})[b.dataset.q] || {}), hint: 1 } } }),
  'pr-sol': (b) => { const id = b.dataset.q; const val = b.closest('.st-q').querySelector('input')?.value || ''; const t = topicNow(); const q = t.practice.find((x) => x.id === id); if (q.ans && tGet(route.c, route.t).p?.[id] !== 1) setPr(id, 0); reroute({ open: { ...(route.open || {}), [id]: { ...((route.open || {})[id] || {}), val, sol: 1 } } }); },
  'pr-self': (b) => { setPr(b.dataset.q, Number(b.dataset.v)); paint(); },
  'check-go': () => { const t = (run ? topicsOf(courses.get(run.c)).find((x) => x.id === run.t) : null) || topicNow(); if (!t) return D.showToast('That course could not be opened. Your PC may be asleep.', 'error'); const c = run?.c || route.c; startRun({ kind: 'check', c, t: t.id, name: t.name, qs: shuffle(t.check, Date.now()).map((q) => ({ q, topic: t.id })), back: { p: 'topic', c, t: t.id, step: 'check' } }); },
  review: async (b) => {
    const c = await loadCourse(b.dataset.c).catch(() => null); const t = c && topicsOf(c).find((x) => x.id === b.dataset.t);
    if (!t) return D.showToast('That course could not be opened. Your PC may be asleep.', 'error');
    const pool = [...(t.check || []), ...(t.practice || []).filter((q) => q.ans).map((q) => ({ type: 'num', q: q.q, v: q.ans.v, unit: q.ans.unit, tol: q.ans.tol, sol: q.sol, marks: 1 }))];
    startRun({ kind: 'review', c: b.dataset.c, t: t.id, name: t.name, qs: shuffle(pool, Date.now()).slice(0, 3).map((q) => ({ q, topic: t.id })), back: { p: 'home', tab: 'today' } });
  },
  paper: (b) => {
    const c = courses.get(route.c); const n = Number(b.dataset.n); const mixed = shuffle(paperPool(route.c, c, !!b.dataset.weak), Date.now());
    const used = D.store.get(USED) || {}; const before = new Set(used[route.c] || []);
    const pool = [...mixed.filter((x) => !before.has(x.key)), ...mixed.filter((x) => before.has(x.key))]; // what the last papers did not ask comes first
    const lanes = new Map(); for (const x of pool) { if (!lanes.has(x.unit)) lanes.set(x.unit, []); lanes.get(x.unit).push(x); }
    const seen = new Set(); const qs = []; // a question from each unit in turn, from a topic not asked yet where there is one
    for (let more = true; more && qs.length < n;) {
      more = false;
      for (const lane of lanes.values()) {
        if (qs.length >= n || !lane.length) continue;
        const i = Math.max(0, lane.findIndex((x) => !seen.has(x.topic))); const x = lane.splice(i, 1)[0]; qs.push(x); seen.add(x.topic); more = true;
      }
    }
    const keys = qs.map((x) => x.key); used[route.c] = [...keys, ...(used[route.c] || []).filter((k) => !keys.includes(k))].slice(0, Math.min(80, Math.floor(mixed.length / 2))); D.store.set(USED, used);
    const marks = qs.reduce((s, x) => s + qMarks(x.q), 0);
    startRun({ kind: 'paper', c: route.c, name: nameOf(route.c), qs, mins: Math.max(10, Math.round(marks * 1.8)), back: { p: 'course', c: route.c, tab: 'exam' } });
  },
  mark: async () => {
    const blank = run.qs.filter(({ q }, i) => q.type !== 'write' && (run.ans[i] == null || run.ans[i] === '')).length;
    if (blank && !(await D.showConfirm('Mark it now?', `${blank} ${blank === 1 ? 'question has' : 'questions have'} no answer yet.`, 'Mark it'))) return;
    run.marked = true; clearInterval(tick); saveRun(); screenOn(false); paint(); window.scrollTo(0, 0);
  },
  self: (b) => { run.self[b.dataset.i] = Number(b.dataset.v); saveRun(); const y = scrollY; paint(); window.scrollTo(0, y); },
  finish: () => finishRun(),
  'run-done': () => { const r = run; endRun(); go(r.kind === 'check' && r.result.pass ? { p: 'course', c: r.c, tab: 'path' } : r.back); },
  'sheet-mode': (b) => reroute({ all: !!b.dataset.k }),
  cover: (b) => {
    const c = courses.get(route.c); const all = (c?.units || []).map((u) => u.id); const on = new Set(b.dataset.u ? coverOf(route.c, c) : all);
    if (b.dataset.u) { if (on.has(b.dataset.u)) on.delete(b.dataset.u); else on.add(b.dataset.u); }
    if (!on.size) return D.showToast('A paper needs at least one unit.', 'error');
    const x = { ...(P.x[route.c] || {}), at: Date.now() }; if (on.size === all.length) delete x.units; else x.units = all.filter((u) => on.has(u));
    P.x[route.c] = x; changed(); const y = scrollY; paint(); window.scrollTo(0, y);
  },
  print: () => { document.body.classList.add('st-printing'); const done = () => { document.body.classList.remove('st-printing'); window.removeEventListener('afterprint', done); }; window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50); setTimeout(done, 60000); },
  vault: (b) => D.openFolder(b.dataset.path),
  asg: (b) => { const a = P.a[b.dataset.a]; if (a) go({ p: 'asg', a: a.id, c: a.course, from: route.p === 'course' ? 'course' : 'home' }); },
  'asg-new': (b) => asgSheet(null, b.dataset.c),
  'asg-edit': () => asgSheet(P.a[route.a]),
  'asg-st': (b) => { P.a[route.a] = { ...P.a[route.a], st: b.dataset.k, at: Date.now() }; changed(); paint(); },
  'asg-topics': () => topicsSheet(P.a[route.a]),
  viva: (b) => reroute({ viva: { ...(route.viva || {}), [b.dataset.i]: !(route.viva || {})[b.dataset.i] } }),
};
function setPr(id, v) { const p = tGet(route.c, route.t); tSet(route.c, route.t, { p: { ...(p.p || {}), [id]: v } }); }
const INS = {
  mc: (f) => { run.ans[f.dataset.i] = Number(f.value); saveRun(true); },
  num: (f) => { run.ans[f.dataset.i] = f.value; saveRun(true); },
  'exam-date': (f) => { if (f.value && !isDay(f.value)) return; P.x[route.c] = { ...(P.x[route.c] || {}), date: f.value, at: Date.now() }; changed(); paint(); },
  'asg-got': (f) => { P.a[route.a] = { ...P.a[route.a], got: f.value.trim(), at: Date.now() }; changed(); },
  'asg-notes': (f) => { P.a[route.a] = { ...P.a[route.a], notes: f.value, at: Date.now() }; changed(); },
  'lab-cell': (f) => { const x = labNow(); if (!x) return; const l = P.l[tKey(route.c, route.t)] || {}; const rows = Array.from({ length: x.table.rows }, (_, r) => x.table.cols.map((col, k) => (col.calc ? '' : typed(x, l, r, k)))); rows[f.dataset.r][f.dataset.k] = f.value; labSet({ rows }); labRepaint(route.c, x); },
  'lab-const': (f) => { const x = labNow(); if (!x) return; const l = P.l[tKey(route.c, route.t)] || {}; labSet({ consts: { ...(l.consts || {}), [f.dataset.k]: f.value } }); labRepaint(route.c, x); },
  'lab-tick': () => { labSet({ ticks: [...document.querySelectorAll('[data-ch="lab-tick"]:checked')].map((x) => Number(x.value)) }); },
};
