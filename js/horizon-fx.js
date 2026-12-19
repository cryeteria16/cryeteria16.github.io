// The Horizon look's moving parts, shared by every page that wears it (horizon.html, and The Lair, Settings and
// Phone backup when the visitor chose Horizon): a perspective grid with a horizon behind the page, and with a
// mouse a bubble. On the homepage the bubble is a round lens that bends the grid; over anything clickable it
// stretches around that button like a soap bubble, so the button sits inside it (his ask, Dec 2026).
// Light on purpose: the grid is drawn once; while the bubble moves only the small patch around it is drawn again, on
// its own layer just above the grid (Dec 2026, it lagged on a laptop when the whole screen was redrawn). Phones never run the bubble.
import { openRoom } from './room-open.js?v=1';
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 640px), (max-height: 480px)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const home = document.body.dataset.fx === 'home';      // the homepage: full grid, words on the left, a lens that is always there
// Since Dec 2026 (his ask: the lines move on the homepage too) the homepage on a computer has The Lair's gliding room
// (js/glass.js, loaded first by js/horizon.js); then this file draws no grid of its own, only the bubble, and the bent
// lines inside it follow the room's rows as they move.
const room = home ? window.__room || null : null;
const layer = (z) => {
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = `position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:${z}`;
  return c;
};
const cv = layer(-1); if (!room) document.body.prepend(cv); // the grid, behind everything (not shown when the room is there)
const g = cv.getContext('2d');
// made on the first mouse move: the bubble itself, a layer just above the grid (so the grid is never redrawn while it
// moves, only the small patch of this layer the bubble covers), and its outline, above everything
let lens = null, lg = null, over = null, og = null;

let W = 0, H = 0, hy = 0, dpr = 1, lines = [], verts = [];
function build() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  // (with the room, the grid canvas is not used, so it is not sized)
  for (const c of [room ? null : cv, lens, over]) { if (!c) continue; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); }
  const phone = small.matches;
  hy = Math.round(H * (phone ? 0.17 : 0.24));         // the floor's horizon
  const top = hy - Math.round(H * 0.035);              // the ceiling stops a little above it
  const vx = W * (phone || !home ? 0.5 : 0.6);         // where the lines run to
  const step = 14; lines = [];
  const add = (p) => { if (p.length < 4) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } lines.push({ p, x0, x1, y0, y1 }); };
  const row = (y) => { const p = []; for (let x = -20; x <= W + 20; x += step) p.push(x, y); add(p); };
  if (!room) {                                                                    // (with the room, the rows are worked out each frame)
    for (let gap = 5, y = hy + 2; y < H + 40; gap *= 1.28, y += gap) row(y);     // across: closer together toward the horizon
    for (let gap = 5, y = top - 2; y > -40; gap *= 1.28, y -= gap) row(y);
  }
  verts = lines;
  const spread = Math.max(W, 700) / 7;
  for (let n = -44; n <= 44; n++) {                                               // toward the vanishing point
    const ex = vx + (n + 0.5) * spread; const a = []; const b = [];
    for (let y = hy + 2; y <= H + 20; y += step) { const x = vx + (ex - vx) * (y - hy) / (H - hy); a.push(x, y); if (x < -60 || x > W + 60) break; }
    for (let y = top - 2; y >= -20; y -= step) { const x = vx + (ex - vx) * (top - y) / (H - hy); b.push(x, y); if (x < -60 || x > W + 60) break; }
    add(a); add(b);
  }
}

// The bubble: where it is (x, y), half its width and height (hw, hh, on springs so it wobbles as it settles),
// how hard it bends the grid (k) and twists it (tw). el is the button it is wrapped around, if any.
const b = { x: -400, y: -400, hw: 0, hh: 0, vw: 0, vh: 0, k: 0, tw: 0, mx: -400, my: -400, on: false, el: null };
const IDLE = 58;                                        // away from buttons: a round lens
const CLICKABLE = 'a[href], button, [role="button"], summary, label.btn, .handle';
const wraps = (el) => { if (!el || el.disabled) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.width <= 640 && r.height > 0 && r.height <= 220; };
let looping = false;

function shape(c, grow) { // a pill (a circle when as wide as it is tall)
  const w = Math.max(0, b.hw + grow), h = Math.max(0, b.hh + grow), r = Math.min(w, h);
  c.beginPath();
  c.moveTo(b.x - w + r, b.y - h);
  c.arcTo(b.x + w, b.y - h, b.x + w, b.y + h, r); c.arcTo(b.x + w, b.y + h, b.x - w, b.y + h, r);
  c.arcTo(b.x - w, b.y + h, b.x - w, b.y - h, r); c.arcTo(b.x - w, b.y - h, b.x + w, b.y - h, r);
  c.closePath();
}
let px = 0, py = 0;
function bend(x, y) { // inside the bubble: push outward (a bulge) and twist a little
  const dx = (x - b.x) / b.hw, dy = (y - b.y) / b.hh, n = dx * dx * dx * dx + dy * dy * dy * dy;
  if (n >= 1) { px = x; py = y; return; }
  const q = 1 - n, s = 1 + b.k * q, a = b.tw * q * q, c = Math.cos(a), sn = Math.sin(a), ox = x - b.x, oy = y - b.y;
  px = b.x + (ox * c - oy * sn) * s; py = b.y + (ox * sn + oy * c) * s;
}
// The grid is drawn once (per size or day/night). While the bubble moves only the small patch it covers is cleared and
// drawn again on its own layers, instead of the whole screen twice a frame (his report, Dec 2026: it lagged on a laptop).
// It looks the same as before.
function path(c, ox, warp) {
  c.beginPath();
  if (!warp) {
    for (const l of lines) { const p = l.p; c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); }
    c.stroke(); return;
  }
  // only the short pieces of line that can show inside the bubble (moved sideways by ox); the rest is cut off by it anyway
  const X0 = b.x - b.hw - 3 - Math.abs(ox), X1 = b.x + b.hw + 3 + Math.abs(ox), Y0 = b.y - b.hh - 3, Y1 = b.y + b.hh + 3;
  for (const l of lines) {
    if (l.x1 < b.x - b.hw * 1.5 || l.x0 > b.x + b.hw * 1.5 || l.y1 < b.y - b.hh * 1.5 || l.y0 > b.y + b.hh * 1.5) continue;
    const p = l.p; let pen = false;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
      if ((ax > bx ? ax : bx) < X0 || (ax < bx ? ax : bx) > X1 || (ay > by ? ay : by) < Y0 || (ay < by ? ay : by) > Y1) { pen = false; continue; }
      if (!pen) { bend(ax, ay); c.moveTo(px + ox, py); pen = true; }
      bend(bx, by); c.lineTo(px + ox, py);
    }
  }
  c.stroke();
}
const isNight = () => root.getAttribute('data-light') !== 'day';
function paintGrid() {
  if (room) return;
  g.clearRect(0, 0, W, H);
  const night = isNight();
  const rgb = document.documentElement.hasAttribute('data-velvet') ? (night ? '150,140,190' : '70,62,110') : night ? '64,176,240' : '27,86,166';
  const dim = home ? 1 : 0.34;                             // behind The Lair's pages it stays faint
  const t = hy / H; const fade = g.createLinearGradient(0, 0, 0, H);   // brightest at the horizon
  fade.addColorStop(0, `rgba(${rgb},${(night ? 0.5 : 0.3) * dim})`);
  fade.addColorStop(Math.max(0, t - 0.05), `rgba(${rgb},${(night ? 0.95 : 0.62) * dim})`);
  fade.addColorStop(Math.min(1, t + 0.03), `rgba(${rgb},${(night ? 0.95 : 0.62) * dim})`);
  fade.addColorStop(1, `rgba(${rgb},${(night ? 0.36 : 0.24) * dim})`);
  g.lineWidth = 1; g.strokeStyle = fade; path(g, 0, false);
  if (home) { // the grid steps back behind the words on the left, so they stay easy to read
    const reach = small.matches ? W : Math.min(W * 0.62, 760); const veil = g.createLinearGradient(0, 0, reach, 0);
    const bg = night ? '0,0,0' : '243,241,234';
    veil.addColorStop(0, `rgba(${bg},.86)`); veil.addColorStop(0.55, `rgba(${bg},${small.matches ? 0.7 : 0.62})`); veil.addColorStop(1, `rgba(${bg},${small.matches ? 0.45 : 0})`);
    g.fillStyle = veil; g.fillRect(0, hy + 14, reach, H);
  }
}
let last = null;                                         // the patch the bubble covered last time (CSS pixels)
const patch = () => (b.hw < 1 || b.hh < 1 ? null : [b.x - b.hw - 12, b.y - b.hh - 12, b.x + b.hw + 12, b.y + b.hh + 12]);
// the room's rows near the bubble right now (the same sums as js/glass.js: a row sits at C·R^(i+½) in a picture stretched by s)
function roomRows() {
  const { C, R, SQ } = room; const { hy: h, top: t } = room.geo();
  const s = Math.pow(R, room.phase()) / SQ, lo = b.y - b.hh * 1.5 - 12, hi = b.y + b.hh * 1.5 + 12, out = [];
  const row = (y) => { if (y < lo || y > hi) return; const p = []; for (let x = -20; x <= W + 20; x += 14) p.push(x, y); out.push({ p, x0: -20, x1: W + 20, y0: y, y1: y }); };
  for (let i = 0; ; i++) { const y = h + 2 - C + s * C * Math.pow(R, i + 0.5); if (y > H + 40) break; if (y >= h + 2) row(y); }
  for (let i = 0; ; i++) { const y = t - 2 + C - s * C * Math.pow(R, i + 0.5); if (y < -40) break; if (y <= t - 2) row(y); }
  return out;
}
function draw(full) {
  if (room) lines = verts.concat(roomRows());
  const now = patch();
  const r = full ? [0, 0, W, H] : last && now ? [Math.min(last[0], now[0]), Math.min(last[1], now[1]), Math.max(last[2], now[2]), Math.max(last[3], now[3])] : last || now;
  last = now;
  if (!r) return;
  // wipe that patch of the bubble's layers (in whole device pixels)
  const x0 = Math.max(0, Math.floor(r[0] * dpr)), y0 = Math.max(0, Math.floor(r[1] * dpr));
  const x1 = Math.min(Math.round(W * dpr), Math.ceil(r[2] * dpr)), y1 = Math.min(Math.round(H * dpr), Math.ceil(r[3] * dpr));
  if (x1 > x0 && y1 > y0) {
    const w = x1 - x0, h = y1 - y0;
    for (const c of [lg, og]) { if (!c) continue; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(x0, y0, w, h); c.restore(); }
  }
  if (!now || !lg) return;
  const night = isNight();
  // inside the bubble the grid is redrawn bent, with its colours pulled apart
  lg.save();
  shape(lg, 0); lg.clip();
  lg.fillStyle = night ? '#02050b' : '#fbfaf6'; lg.fill();
  const split = 2 + b.k * 9;
  if (night) lg.globalCompositeOperation = 'lighter';
  lg.lineWidth = 1.2;
  lg.strokeStyle = night ? 'rgba(255,72,48,.85)' : 'rgba(224,64,31,.6)'; path(lg, -split, true);
  lg.strokeStyle = night ? 'rgba(40,255,214,.7)' : 'rgba(14,150,140,.55)'; path(lg, split, true);
  lg.strokeStyle = night ? 'rgba(130,205,255,.95)' : 'rgba(27,86,166,.95)'; path(lg, 0, true);
  lg.restore();
  if (!og) return;
  // its skin, above the page: three thin rings that slide apart while it wobbles, and a small shine
  const wob = Math.min(5, Math.abs(b.vw) + Math.abs(b.vh));
  og.lineWidth = 1.1;
  og.strokeStyle = night ? 'rgba(255,90,60,.8)' : 'rgba(224,64,31,.7)'; og.save(); og.translate(-1.2 - wob, 0); shape(og, 0.5); og.stroke(); og.restore();
  og.strokeStyle = night ? 'rgba(40,255,214,.65)' : 'rgba(14,150,140,.6)'; og.save(); og.translate(1.2 + wob, 0); shape(og, 0.5); og.stroke(); og.restore();
  og.strokeStyle = night ? 'rgba(150,215,255,.95)' : 'rgba(27,86,166,.9)'; shape(og, 0); og.stroke();
  const shine = Math.min(b.hw, b.hh);
  og.beginPath(); og.arc(b.x - b.hw + shine, b.y - b.hh + shine, shine * 0.72, Math.PI * 1.08, Math.PI * 1.42);
  og.lineWidth = 2; og.lineCap = 'round'; og.strokeStyle = night ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.95)'; og.stroke();
}
function frame() {
  let tx = b.mx, ty = b.my, tw = b.on ? IDLE : 0, th = tw, hot = false;
  if (b.el && !b.el.isConnected) b.el = null;
  if (b.el) {
    const r = b.el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    tx = cx + (b.mx - cx) * 0.07; ty = cy + (b.my - cy) * 0.07;   // it leans toward the pointer a little
    tw = r.width / 2 + 13; th = r.height / 2 + 9; hot = true;
  }
  b.x += (tx - b.x) * 0.22; b.y += (ty - b.y) * 0.22;
  b.vw = (b.vw + (tw - b.hw) * 0.2) * 0.7; b.hw += b.vw;           // springs: it overshoots and settles, like a bubble
  b.vh = (b.vh + (th - b.hh) * 0.2) * 0.7; b.hh += b.vh;
  const tk = hot ? 0.3 : 0.18, tt = hot ? 0.22 : 0;
  b.k += (tk - b.k) * 0.1; b.tw += (tt - b.tw) * 0.08;
  draw();
  const still = Math.abs(tx - b.x) < 0.3 && Math.abs(ty - b.y) < 0.3 && Math.abs(tw - b.hw) < 0.3 && Math.abs(th - b.hh) < 0.3
    && Math.abs(b.vw) < 0.05 && Math.abs(b.vh) < 0.05 && Math.abs(tk - b.k) < 0.004 && Math.abs(tt - b.tw) < 0.004;
  // with the room gliding under it, the bubble is drawn every frame while it shows, so its rows keep moving
  if (still && !(room && b.hw > 0.3)) looping = false; else requestAnimationFrame(frame);
}
const wake = () => { if (!looping) { looping = true; requestAnimationFrame(frame); } };

const redo = () => { build(); paintGrid(); draw(true); };
redo();
if (!room) openRoom({ els: [cv], hy, night: isNight() });             // the room opens out of the horizon each time the page loads
addEventListener('resize', redo);
new MutationObserver(() => { paintGrid(); draw(true); }).observe(root, { attributes: true, attributeFilter: ['data-light'] });
if (!calm && home) { // the bubble is for the homepage only (his say, Dec 2026: it looked wrong inside The Lair)
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches) return;
    if (!over) { lens = layer(-1); if (room) room.world.after(lens); else cv.after(lens); lg = lens.getContext('2d'); over = layer(2147483000); document.body.appendChild(over); og = over.getContext('2d'); redo(); }
    b.mx = e.clientX; b.my = e.clientY;
    if (!b.on) { b.on = true; b.x = b.mx; b.y = b.my; }
    const el = e.target.closest?.(CLICKABLE);
    b.el = wraps(el) ? el : null;
    wake();
  }, { passive: true });
  addEventListener('scroll', () => { if (b.el) wake(); }, { passive: true, capture: true });
  root.addEventListener('pointerleave', () => { b.on = false; b.el = null; wake(); });
}
