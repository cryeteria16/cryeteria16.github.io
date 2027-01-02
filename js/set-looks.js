// set-looks.js: how Settings opens in Horizon (31 Dec 2026), used by js/admin.js, styles at the end of css/looks.css.
// Six tiles, each showing what it is set to, and a search over every line in Settings. Nothing is changed from here: a tile
// or a found line opens the page it always was on. Classic never runs any of it.
//   init({ panes, open })   panes: [[section, [page ids]]]   open(id): shows a page        front(): the tiles
//   tell(key, value)        what admin.js has read meanwhile: people, me, sessions, passkeys, look, wall
import { small, now } from './places.js?v=3';
import * as RM from './rooms.js?v=8';
const R = document.documentElement;
export const on = R.hasAttribute('data-glass') && R.hasAttribute('data-velvet');
const $ = (id) => document.getElementById(id);
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const S = { people: null, me: null, sessions: null, passkeys: null, look: null, wall: '' };
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
let D = null; let box = null; let find = null;

const night = () => R.dataset.light !== 'day';
const names = (l) => l.map((n) => { const s = document.createElement('span'); s.className = 'st-n'; s.textContent = n; return s; });
const list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const kinds = () => { const n = (S.sessions || []).map((s) => s.device || '').join(' '); return [/iPhone/i.test(n) && 'iPhone', /iPad/i.test(n) && 'iPad', /Android/i.test(n) && 'Android'].filter(Boolean); };
const alerts = () => !!get('lair.push') && (!('Notification' in window) || Notification.permission === 'granted');
const face = () => !!get('lair.faceid');

const TILES = [
  { id: 'device', name: 'Look', say: () => `Horizon, ${night() ? 'night' : 'day'}`, pic: () => { const c = document.createElement('canvas'); small(c, now(), night()); return [c]; }, key: () => `${now()}${night()}` },
  { id: 'look', name: 'Website', say: () => (S.look ? `${S.look === 'horizon' ? 'Horizon' : 'Classic'} first` : ''), key: () => `${S.look}|${S.wall}`,
    pic: () => { const w = make('<i class="st-wall"></i>'); if (/^#/.test(S.wall)) w.style.background = S.wall; else if (S.wall) w.style.backgroundImage = `url("${S.wall}")`; const l = [w]; if (S.look === 'horizon') { const c = document.createElement('canvas'); small(c, 'grid', night()); l[0] = c; } else l.push(make('<i class="st-xp"></i>')); return l; } },
  { id: 'people', name: 'People', say: () => (!S.people ? '' : S.people.length ? `${S.people.length} ${S.people.length === 1 ? 'person' : 'people'}` : 'Only you'), pic: () => names((S.people || []).slice(0, 4).map((p) => p.name)), key: () => (S.people || []).map((p) => p.name).join() },
  { id: 'iphone', name: 'Phones', say: () => (S.sessions ? list(kinds()) || 'The iPhone Shortcut, Android' : ''), pic: () => { const k = kinds(); return [make('<i class="st-ph"></i>'), ...(k.includes('iPad') || !k.length ? [make('<i class="st-pd"></i>')] : [])]; }, key: () => kinds().join() },
  { id: 'alerts', name: 'This device', say: () => `alerts ${alerts() ? 'on' : 'off'}, Face ID ${face() ? 'on' : 'off'}`, pic: () => [alerts(), face()].map((o) => make(`<i class="st-sw${o ? ' on' : ''}"></i>`)), key: () => `${alerts()}${face()}` },
  { id: 'signin', name: 'Sign-in', say: () => { if (!S.sessions) return ''; const n = S.sessions.filter((s) => !s.current && Date.now() - s.lastSeen < 7 * 864e5).length; return `${n ? words[n] || n : 'no'} other device${n === 1 ? '' : 's'} this week`; }, pic: () => names([S.me?.name || 'Ibad']), key: () => S.me?.name || '' },
];
function paint() {
  if (!box) return;
  TILES.forEach((t, i) => { const el = box.querySelector('.st-tiles').children[i]; const k = t.key(); if (el._k !== k) { el._k = k; el.querySelector('.st-pic').replaceChildren(...t.pic()); } const s = t.say(); const sm = el.querySelector('small'); if (sm.textContent !== s) sm.textContent = s; });
}
export function tell(key, value) { S[key] = value; if (on) paint(); }

// ---------- the search: every line of every page, by its own words ----------
let index = null;
function lines() {
  const l = []; const seen = new Set();
  for (const [sec, ids] of D.panes) for (const id of ids) {
    const p = $(`pane-${id}`); if (!p) continue; const where = p.dataset.name === sec ? sec : `${sec} · ${p.dataset.name}`;
    for (const el of p.querySelectorAll('.group-title, .row > span:first-child, .btn[id], summary')) {
      if (el.closest('#person-page, .wall-grid, [hidden]')) continue; const sub = el.querySelector('small'); const all = el.textContent.replace(/\s+/g, ' ').trim(); const s = sub ? sub.textContent.replace(/\s+/g, ' ').trim() : ''; const name = (s ? all.replace(s, '') : all).trim();
      if (!name || name === 'Loading…' || seen.has(id + name)) continue; seen.add(id + name); l.push({ name, sub: s, where, id, el });
    }
  }
  return l;
}
function search(q) {
  const out = $('st-found'); const w = q.toLowerCase().split(/\s+/).filter(Boolean); box.classList.toggle('st-finding', w.length > 0); if (!w.length) return out.replaceChildren();
  index ||= lines(); const hit = index.map((x) => { const n = x.name.toLowerCase(); const all = `${n} ${x.sub.toLowerCase()} ${x.where.toLowerCase()}`; return w.every((k) => all.includes(k)) ? [w.every((k) => n.includes(k)) ? (n.startsWith(w[0]) ? 0 : 1) : 2, x] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]).slice(0, 14);
  out.replaceChildren(...(hit.length ? hit.map(([, x]) => {
    const b = make('<button type="button" class="st-hit"><b></b><small></small></button>'); b.firstChild.textContent = x.name; b.lastChild.textContent = x.where;
    b.addEventListener('click', () => { find.value = ''; search(''); D.open(x.id); setTimeout(() => { const r = x.el.closest('.row, .btn') || x.el; if (!r.getClientRects().length) return; r.scrollIntoView({ block: 'center' }); r.classList.add('st-lit'); setTimeout(() => r.classList.remove('st-lit'), 1600); }, 60); }); return b;
  }) : [make('<p class="st-none">Nothing in Settings goes by that name.</p>')]));
}

const wide = matchMedia('(min-width: 900px)');
function mark(id) { document.body.dataset.pane = id; for (const b of box.querySelectorAll('[data-pane]')) { if (b.dataset.pane === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); } }
export function front() { document.body.classList.add('st-front'); index = null; paint(); if (RM.on && wide.matches) { document.body.classList.remove('st-front'); D.show('device'); } }
export function away() { document.body.classList.remove('st-front'); }
export function init(deps) {
  D = deps; const main = document.querySelector('main'); const h = main.querySelector('h1');
  box = make(`<div class="st" id="st"><div class="st-tiles">${TILES.map((t) => `<button type="button" class="st-t" data-pane="${t.id}"><span class="st-pic"></span><b>${t.name}</b><small></small></button>`).join('')}</div><div id="st-found" aria-live="polite"></div><p class="st-more"><button type="button" data-pane="links">Visitors and links</button><button type="button" data-pane="labs">Labs</button></p></div>`);
  h.after(box); document.addEventListener('set-pane', (e) => mark(e.detail)); wide.addEventListener('change', () => { if (wide.matches && document.body.classList.contains('st-front')) front(); }); RM.settings({ api: D.api, picUrl: D.picUrl, toast: D.toast }); box.addEventListener('click', (e) => { const b = e.target.closest('[data-pane]'); if (b) D.open(b.dataset.pane); });
  const top = document.querySelector('.top'); const back = top.querySelector('.back');
  back.addEventListener('click', (e) => { if (document.body.classList.contains('st-front') || (RM.on && wide.matches)) return; e.preventDefault(); D.front(); }); // from a page back to the tiles, from the tiles to The Lair
  const f = make('<label class="st-find"><svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><input type="search" placeholder="Search Settings" aria-label="Search Settings" autocomplete="off" enterkeyhint="search"></label>');
  top.querySelector('.lamp').before(f); find = f.querySelector('input'); let t = 0;
  find.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { if (find.value.trim() && !document.body.classList.contains('st-front') && !(RM.on && wide.matches)) D.front(); search(find.value); }, 90); });
  find.addEventListener('keydown', (e) => { if (e.key === 'Escape') { find.value = ''; search(''); find.blur(); } if (e.key === 'Enter') $('st-found').querySelector('.st-hit')?.click(); });
  new MutationObserver(paint).observe(R, { attributes: true, attributeFilter: ['data-light'] }); addEventListener('lair-place', paint);
}
