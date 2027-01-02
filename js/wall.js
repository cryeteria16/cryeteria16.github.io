// The wall panel (27 Dec 2026): an iPad on a stand or a wall shows The Lair as large tiles, put in place by the owner.
// Opened from Search ("Wall panel"), the iPad's column, or /lair#wall; once open it comes back by itself after the page is
// loaded again, until it is closed with its X. Arrange: drag a tile, tap its size, take it away, add another; kept per
// person on this device (lair.wall:<who>). The screen stays on (Wake Lock); 22:00 to 06:00 the panel is dim. Quiet on data:
// weather every 30 minutes, dates and photos every 10, a new picture once a minute, the PC's figures with Home's own check.
// The weather, PC, storage, visitors and clipboard tiles are drawn by js/widgets.js, the same as beside Home.
let L = null; let el = null; let grid = null; let tiles = []; let arranging = false; let lock = null; let tick = 0; let ui = 0;
let shots = null; let shotAt = 0; let undoW = [];
const ON = 'lair.wall.on';
const KEY = () => `lair.wall:${L.who}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIZES = ['s', 'w', 'l']; const SAY = { s: 'Small', w: 'Wide', l: 'Large' };
const own = () => !L.isPerson();
const MUTE = '<svg class="ic" viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="m16 9.500 5 5M21 9.500l-5 5"/></svg>';
const KINDS = {
  clock: { name: 'Clock', size: 'w', ok: () => true },
  weather: { name: 'Weather', size: 'w', w: 1, ok: () => true },
  photo: { name: 'Photos', size: 'l', ok: () => L.may('photos') },
  music: { name: 'Audibles', size: 'w', ok: () => !L.$('tile-resume').hidden },
  watch: { name: 'Carry on watching', size: 'w', ok: () => L.may('movies') },
  keys: { name: 'PC buttons', size: 'w', ok: own },
  pc: { name: 'PC', size: 's', w: 1, ok: own },
  storage: { name: 'Storage', size: 'w', w: 1, ok: own },
  clipboard: { name: 'Sent last', size: 's', w: 1, ok: own },
  visitors: { name: 'Visitors', size: 's', w: 1, ok: own },
};
const FIRST = [['clock', 'w'], ['photo', 'l'], ['weather', 'w'], ['keys', 'w'], ['clipboard', 's'], ['music', 's']]; // fills an iPad held wide exactly

export const wasOn = () => { try { return localStorage.getItem(ON) === '1'; } catch { return false; } };
export function open(deps) {
  L = deps; if (el) return;
  const kept = L.store.get(KEY()); tiles = (Array.isArray(kept) && kept.length ? kept : FIRST.map(([k, s]) => ({ k, s }))).filter((t, i, a) => KINDS[t?.k]?.ok() && SIZES.includes(t.s) && a.findIndex((x) => x.k === t.k) === i);
  try { localStorage.setItem(ON, '1'); } catch { /* private mode */ }
  el = document.createElement('div'); el.className = 'wl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Wall panel');
  el.innerHTML = `<div class="wl-bar"><b>Wall panel</b><button type="button" class="btn" data-w="add" hidden>Add a tile</button><button type="button" class="btn" data-w="arrange">Arrange</button><button type="button" class="round" data-w="close" aria-label="Close the wall panel">${L.icon('x')}</button></div><div class="wl-grid"></div>`;
  grid = el.querySelector('.wl-grid'); document.body.appendChild(el); document.body.classList.add('wall-on');
  el.addEventListener('click', press); el.addEventListener('pointerdown', down);
  document.addEventListener('visibilitychange', seen); document.addEventListener('keydown', key);
  draw(); minute(); awake(); bar();
}
export function close() {
  if (!el) return;
  try { localStorage.removeItem(ON); } catch { /* private mode */ }
  clearTimeout(tick); clearTimeout(ui); undoW.forEach((f) => f()); undoW = []; lock?.release?.().catch(() => {}); lock = null; arranging = false; shots = null;
  document.removeEventListener('visibilitychange', seen); document.removeEventListener('keydown', key);
  el.remove(); el = null; document.body.classList.remove('wall-on');
}
const save = () => L.store.set(KEY(), tiles);
const key = (e) => { if (e.key !== 'Escape' || document.querySelector('.overlay.active, .popm')) return; e.preventDefault(); e.stopPropagation(); if (arranging) arrange(false); else close(); };
const seen = () => { if (document.visibilityState === 'visible') { minute(); awake(); } else clearTimeout(tick); };
async function awake() { if (!navigator.wakeLock || lock) return; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; } }
function bar() { el.classList.add('ui'); clearTimeout(ui); ui = setTimeout(() => { if (!arranging) el?.classList.remove('ui'); }, 5000); } // the bar shows after a touch and goes by itself

function draw() {
  undoW.forEach((f) => f()); undoW = []; grid.innerHTML = '';
  for (const t of tiles) {
    const d = document.createElement('section'); d.className = `card wl-t wl-${t.k}`; d.dataset.k = t.k; d.dataset.s = t.s; d.setAttribute('aria-label', KINDS[t.k].name);
    d.innerHTML = `<div class="wl-in${KINDS[t.k].w ? ' widget' : ''}"></div><div class="wl-ed"><button type="button" class="wl-size">${SAY[t.s]}</button><button type="button" class="wl-off" aria-label="Take away ${esc(KINDS[t.k].name)}">–</button></div>`;
    grid.appendChild(d); const box = d.firstChild;
    if (KINDS[t.k].w) { box.innerHTML = `<div class="w-head"><span>${esc(KINDS[t.k].name)}</span></div><div class="w-body"></div>`; const w = L.widgets(); if (w?.lend) undoW.push(w.lend(t.k, box.lastChild)); else setTimeout(() => { if (el && box.isConnected) draw(); }, 1200); } else PAINT[t.k]?.(box);
  }
}
const PAINT = {
  clock: (b) => {
    const n = new Date(); const at = (tz) => n.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });
    b.innerHTML = `<b class="wl-hm">${at('Asia/Dubai')}</b><span class="wl-day">${n.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dubai' })}</span><span class="wl-soft">Pakistan ${at('Asia/Karachi')}</span>`;
  },
  photo: (b) => { if (!b.firstChild) b.innerHTML = '<img class="wl-ph" alt=""><img class="wl-ph" alt=""><button type="button" class="wl-next" aria-label="Another photo"></button>'; nextShot(b); },
  music: (b) => {
    const t = L.music(); const on = !!t?.playing; if (b.dataset.src !== (t?.cover || '') || !b.firstChild) { b.dataset.src = t?.cover || ''; b.innerHTML = `<span class="wl-art">${t?.cover ? `<img src="${esc(t.cover)}" alt="">` : L.icon('music')}</span><span class="wl-w"><small></small><b></b><i></i></span><span class="wl-ctl"><button type="button" class="wl-k" data-m="play"></button><button type="button" class="wl-k" data-m="next" aria-label="Next song">${L.icon('next')}</button></span>`; }
    b.querySelector('small').textContent = on ? 'Now playing' : t ? 'Paused' : 'Audibles'; b.querySelector('b').textContent = t?.title || 'Play something'; b.querySelector('i').textContent = t?.artist || 'Your songs and playlists';
    const p = b.querySelector('[data-m="play"]'); p.innerHTML = on ? L.icon('pause') : L.play; p.setAttribute('aria-label', on ? 'Pause' : 'Play'); b.querySelector('[data-m="next"]').hidden = !L.canNext();
  },
  watch: (b) => {
    const c = L.carry(); if (!c) { b.innerHTML = `<span class="wl-w"><small>Watchables</small><b>Nothing half watched</b></span><span class="wl-ctl"><button type="button" class="btn" data-v="open">Open</button></span>`; return; }
    b.innerHTML = `${c.pic ? `<img class="wl-still" src="${esc(c.pic)}" alt="">` : ''}<span class="wl-w"><small>Carry on</small><b>${esc(c.title)}</b><i>${esc(c.left)}</i></span><span class="wl-ctl"><button type="button" class="wl-k" data-v="play" aria-label="Play">${L.play}</button></span><span class="wl-line"><i style="width:${c.pct}%"></i></span>`;
    b.querySelector('.wl-still')?.addEventListener('error', (e) => e.target.remove());
  },
  keys: (b) => { b.innerHTML = `<div class="w-head"><span>PC buttons</span></div><div class="wl-keys">${[['playpause', 'Play or pause', L.play], ['next', 'Next', L.icon('next')], ['voldown', 'Quieter', '−'], ['volup', 'Louder', '+'], ['mute', 'Mute', MUTE], ['screen', 'Screen', L.icon('pc')]].map(([k, n, i]) => `<button type="button" class="wl-key" data-key="${k}"><span>${i}</span><small>${n}</small></button>`).join('')}</div>`; },
};
const each = (k, fn) => { const b = grid?.querySelector(`.wl-t[data-k="${k}"] > .wl-in`); if (b) fn(b); };
// the page tells when the music or the film being watched changes
export function poke(k) { if (el && PAINT[k]) each(k, PAINT[k]); }

async function nextShot(b) {
  if (!shots?.length || Date.now() - shotAt > 30 * 60e3) {
    shotAt = Date.now(); let l = null; try { l = ((await L.api('/api/photos/list?limit=300')).items || []).filter((p) => p.preview && p.kind !== 'video').map((p) => L.PC + p.preview); } catch { /* the PC is asleep: what is there stays */ }
    if (l) { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } shots = l; } else shots ||= [];
  }
  if (!el || !b.isConnected || !shots.length) { if (b.isConnected && !b.querySelector('.on')) b.dataset.empty = 'Photos show when your PC is on'; return; }
  const [a, c] = b.querySelectorAll('.wl-ph'); const back = a.classList.contains('on') ? c : a; const old = back === a ? c : a;
  for (let n = 0; n < 4; n++) { back.src = shots[0]; shots.push(shots.shift()); try { await back.decode(); delete b.dataset.empty; back.classList.add('on'); old.classList.remove('on'); return; } catch { /* a missing one: the next */ } }
}
function minute() {
  clearTimeout(tick); if (!el) return;
  const h = Number(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', timeZone: 'Asia/Dubai' }).slice(0, 2)); el.classList.toggle('night', h >= 22 || h < 6);
  grid.style.transform = `translate(${Math.round(Math.random() * 6 - 3)}px, ${Math.round(Math.random() * 6 - 3)}px)`; // nothing stays on the same pixels
  each('clock', PAINT.clock); each('photo', nextShot); each('watch', PAINT.watch); L.widgets()?.freshen?.();
  tick = setTimeout(minute, 60000 - (Date.now() % 60000) + 40);
}

async function press(e) {
  const t = (s) => e.target.closest(s); let b;
  bar();
  if ((b = t('[data-w]'))) { if (b.dataset.w === 'close') close(); else if (b.dataset.w === 'arrange') arrange(!arranging); else add(); return; }
  if (arranging) {
    const tile = t('.wl-t'); if (!tile) return; const me = tiles.find((x) => x.k === tile.dataset.k);
    if (t('.wl-off')) { tiles = tiles.filter((x) => x !== me); save(); tile.remove(); } else if ((b = t('.wl-size'))) { me.s = SIZES[(SIZES.indexOf(me.s) + 1) % 3]; tile.dataset.s = me.s; b.textContent = SAY[me.s]; save(); }
    return;
  }
  if (t('.wl-next')) return each('photo', nextShot);
  if ((b = t('[data-m]'))) { L.haptic('tap'); return b.dataset.m === 'play' ? L.playMusic() : L.nextSong(); }
  if ((b = t('[data-v]'))) { close(); return b.dataset.v === 'play' ? L.playCarry() : L.openView('videos'); }
  if ((b = t('[data-key]'))) {
    L.haptic('tap'); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 180);
    try { if (b.dataset.key === 'screen') { const m = await L.api('/api/monitor'); const off = m.on === false || (m.list?.length > 0 && m.list.every((x) => x.on === false)); const r = await L.postJSON('/api/monitor', { on: off }); L.showToast(r.on ? 'The monitor is on' : 'The monitor is off. The PC stays on', 'success'); } else await L.postJSON('/api/hands/key', { k: b.dataset.key }); } catch (x) { L.showToast(x.message, 'error'); }
    return;
  }
  // a tile that opens a page of its own (a date, a visitor, a photo) takes the panel away first
  if (t('.widget .w-list button, .widget .w-tap, .widget .w-remote, .widget .w-more')) close();
}
function arrange(on) {
  arranging = on; el.classList.toggle('arranging', on); el.querySelector('[data-w="arrange"]').textContent = on ? 'Done' : 'Arrange'; el.querySelector('[data-w="add"]').hidden = !on; bar();
}
function add() {
  const l = Object.keys(KINDS).filter((k) => KINDS[k].ok() && !tiles.some((t) => t.k === k)); if (!l.length) return L.showToast('Every tile is already on the panel.');
  L.actionSheet('Add a tile', l.map((k) => ({ label: KINDS[k].name, icon: 'plus', run: () => { tiles.push({ k, s: KINDS[k].size }); save(); draw(); } })));
}
// dragging a tile while arranging: the others make room at once
function down(e) {
  if (!arranging || e.button > 0 || e.target.closest('button')) return; const tile = e.target.closest('.wl-t'); if (!tile) return;
  e.preventDefault(); const r = tile.getBoundingClientRect(); const dx = e.clientX - r.left; const dy = e.clientY - r.top;
  const g = tile.cloneNode(true); g.classList.add('wl-ghost'); g.style.width = `${r.width}px`; g.style.height = `${r.height}px`; el.appendChild(g); tile.classList.add('wl-hole'); let last = 0;
  const move = (v) => {
    g.style.transform = `translate(${v.clientX - dx}px, ${v.clientY - dy}px) scale(1.03)`; if (v.timeStamp - last < 90) return;
    const over = document.elementsFromPoint(v.clientX, v.clientY).find((x) => x.classList?.contains('wl-t') && !x.classList.contains('wl-ghost') && x !== tile); if (!over) return; last = v.timeStamp;
    const all = [...grid.children]; if (all.indexOf(over) > all.indexOf(tile)) over.after(tile); else over.before(tile);
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); g.remove(); tile.classList.remove('wl-hole'); tiles = [...grid.children].map((x) => tiles.find((t) => t.k === x.dataset.k)); save(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); move(e);
}
