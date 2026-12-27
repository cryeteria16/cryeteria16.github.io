// The Lair on an iPad, in columns (27 Dec 2026). On a tablet held wide (1000px and more) the places stand in a column on
// the left: Horizon puts its dock there, Classic an early-2000s folder window's blue task pane, with the taskbar kept for
// Start. The list is Home's own (its tabs, then the apps in the order they were put in on Home), so what somebody may
// open, the badges and the order stay the same; a tap here presses the button on Home. The Vault adds a third column with
// the file that was tapped (peek in js/lair.js). Held tall, in a split, or switched off in Settings (this device): as before.
let S = null; let el = null; let on = false;
const wide = matchMedia('(min-width: 1000px) and (min-height: 560px)');
const coarse = matchMedia('(pointer: coarse)');
export const tablet = () => (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) >= 700 && (coarse.matches || /Mac/.test(navigator.platform || '')));
const wanted = () => { try { return localStorage.getItem('lair.columns') !== '0'; } catch { return true; } };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const active = () => on;

export function init(deps) {
  S = deps; if (!tablet()) return;
  wide.addEventListener('change', look); window.addEventListener('lair-edit', (e) => { if (!e.detail?.on) setTimeout(build, 60); });
  new MutationObserver(mark).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  look();
}
function look() {
  on = wide.matches && wanted();
  document.body.classList.toggle('sd-on', on);
  if (on) { build(); return; }
  el?.remove(); el = null; S.closed?.();
}
const NEED = /^(owner-only|need-.+)$/;
const row = (src, view, name, ic) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = ['sd-b', ...[...src.classList].filter((c) => NEED.test(c))].join(' '); if (view) b.dataset.view = view; b.hidden = src.hidden;
  b.innerHTML = `<span class="sd-i">${ic}</span><span class="sd-n">${esc(name)}</span>`;
  const badge = src.querySelector('.app-badge');
  if (badge) { const c = document.createElement('b'); c.className = 'sd-c'; b.appendChild(c); const copy = () => { c.hidden = badge.hidden; c.textContent = badge.textContent; }; copy(); const o = new MutationObserver(copy); o.observe(badge, { attributes: true, childList: true, characterData: true, subtree: true }); watch.push(o); }
  b.addEventListener('click', () => (src.dataset.group ? S.group(src.dataset.group, b) : src.click()));
  return b;
};
let watch = [];
function build() {
  if (!on) return;
  watch.forEach((o) => o.disconnect()); watch = [];
  const top = el?.querySelector('.sd-list')?.scrollTop || 0; el?.remove();
  el = document.createElement('nav'); el.className = 'sd app-only'; el.setAttribute('aria-label', 'Places');
  const part = (name, rows) => { const s = document.createElement('section'); s.className = 'sd-part'; s.innerHTML = `<h2>${name}</h2>`; const d = document.createElement('div'); d.append(...rows); s.append(d); return s; };
  const svg = (n) => n.querySelector('svg')?.outerHTML || '';
  const tabs = [...document.querySelectorAll('.tabbar .tab[data-target]')].map((t) => row(t, t.dataset.target, t.querySelector('span')?.textContent || '', svg(t)));
  const apps = [...document.querySelectorAll('#view-home .apps > .app')].map((a) => row(a, a.dataset.go || a.dataset.group || '', a.querySelector('.app-name')?.textContent || '', a.querySelector('.cal-leaf') ? S.icon('cal') : svg(a.querySelector('.tile-icon') || a)));
  const pc = document.querySelector('#tile-pc'); if (pc) apps.push(row(pc, 'control', 'Control room', svg(pc)));
  const list = document.createElement('div'); list.className = 'sd-list'; list.append(part('Places', tabs), part('Apps', apps));
  const wall = document.createElement('button'); wall.type = 'button'; wall.className = 'sd-b'; wall.innerHTML = `<span class="sd-i">${S.icon('grid')}</span><span class="sd-n">Wall panel</span>`; wall.addEventListener('click', () => S.wall());
  const set = document.querySelector('#tab-settings'); const st = row(set, 'settings', 'Settings', svg(set));
  list.append(part('This iPad', [wall, st]));
  el.append(list); document.body.appendChild(el); list.scrollTop = top; mark();
}
// which place is open: a page in a group lights the group
function mark() {
  if (!el) return; const v = document.body.dataset.view; const g = S.groupOf(v);
  el.querySelectorAll('.sd-b').forEach((b) => { const is = !!b.dataset.view && (b.dataset.view === v || b.dataset.view === g); b.classList.toggle('on', is); if (is) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
