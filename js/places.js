// The other places behind Horizon in The Lair, Settings and Phone backup (22 Dec 2026
// ): dunes, a sea at night, stars. The grid itself stays in js/glass.js; this file is
// loaded only when another place is chosen (localStorage lair.place, per device), and nothing is fetched for any of them.
// The same rule as the grid: everything is drawn ONCE, turned into still pictures, and after that the graphics chip only
// slides, stretches and fades those pictures by itself. js/glass.js owns when they move (scroll pushes, resting on phones).
export const PLACES = { grid: 'Grid', dunes: 'Dunes', sea: 'Night sea', stars: 'Stars', pc: 'My PC’s wallpaper' };
// The desktop wallpaper of the PC (2 Jan 2027, owner only): js/rooms.js fetches it and keeps it on this device; lair.wall says it is here.
export const wallBlob = async () => { const r = await (await caches.open('lair-room-v1')).match('/_wall'); return r ? r.blob() : null; };
const wallHere = () => { try { return !!localStorage.getItem('lair.wall'); } catch { return false; } };
const INK = { night: '150,140,190', day: '70,62,110' };
const BG = { night: [0, 0, 0], day: [243, 241, 234] };
function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; } // the same place every time
// the moon: a soft disc, lit from one side, not so bright that words on it are lost. By day a pale sun
function disc(g, { x, y, r }, night, wide) {
  const s = g.createRadialGradient(x, y, r * 0.6, x, y, r * wide); s.addColorStop(0, night ? 'rgba(150,140,190,.3)' : 'rgba(255,255,255,.95)'); s.addColorStop(1, night ? 'rgba(150,140,190,0)' : 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(x - r * wide, y - r * wide, r * wide * 2, r * wide * 2);
  const f = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r); const c = night ? ['196,190,216', '122,115,150'] : ['255,255,255', '250,246,240'];
  f.addColorStop(0, `rgb(${c[0]})`); f.addColorStop(1, `rgb(${c[1]})`); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  if (!night) return; g.save(); g.clip(); g.fillStyle = 'rgba(60,54,84,.22)'; for (const [dx, dy, s] of [[-0.3, -0.15, 0.24], [0.12, 0.3, 0.3], [0.38, -0.28, 0.17], [-0.12, 0.55, 0.13]]) { g.beginPath(); g.arc(x + dx * r, y + dy * r, s * r, 0, 7); g.fill(); } g.restore();
}
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

// ---------- drawing: each gives a list of layers ----------
// { x, y, w, h: where it sits; draw(g): in that box; slide: seconds to cross its own width (minus = the other way); warp: seconds; sway }
function dunes(W, H, night) {
  const m = night ? 'night' : 'day'; const ink = INK[m]; const bg = BG[m]; const far = night ? [30, 27, 41] : [216, 210, 226];
  const big = Math.max(W, 900); const hy = Math.round(H * 0.4); const out = [];
  const moon = { x: W * (W > 900 ? 0.6 : 0.84), y: H * (W > 900 ? 0.12 : 0.135), r: Math.min(34, 18 + W * 0.012) };
  out.push({ x: 0, y: 0, w: W, h: hy + 60, draw(g) {
    const r = dice(7); if (night) for (let i = 0; i < W * H / 9000; i++) { g.fillStyle = `rgba(${ink},${(0.15 + r() * 0.5).toFixed(2)})`; const s = r() < 0.12 ? 1.6 : 1; g.fillRect(r() * W, r() * (hy - 20), s, s); }
    disc(g, moon, night, 5);
  } });
  const N = 4;
  for (let k = 0; k < N; k++) {
    const near = k / (N - 1); const waves = [5, 4, 3, 2][k]; const A = H * (0.035 + near * 0.075); const base = hy + H * (0.02 + 0.44 * near ** 1.35); const r = dice(21 + k * 9);
    const cell = big / waves; const peak = Array.from({ length: waves }, (_, i) => ({ x: (i + 0.36 + r() * 0.28) * cell, a: A * (0.65 + r() * 0.6) }));
    const top = Math.floor(base - A * 1.4); const next = k < N - 1 ? hy + H * (0.02 + 0.44 * ((k + 1) / (N - 1)) ** 1.35) : H; const h = Math.ceil((k < N - 1 ? next + A * 0.9 : H) - top);
    const ridge = (x) => { // a long climb and a shorter fall, one dune after another; the ends meet
      let best = 0; for (const p of peak) for (const o of [-big, 0, big]) { const d = x - p.x - o; const u = d < 0 ? 1 + d / (cell * 0.92) : 1 - d / (cell * 0.62); if (u > 0) best = Math.max(best, p.a * (d < 0 ? u * u * (2.1 - 1.1 * u) : u ** 1.6)); } return base - top - best; };
    out.push({ x: 0, y: top, w: big, h, slide: [190, 130, 88, 58][k], draw(g) {
      const c0 = mix(bg, far, 0.45 + near * 0.55); const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, `rgb(${c0})`); f.addColorStop(Math.min(1, (A * 2.6) / h), `rgb(${mix(bg, c0, 0.25)})`); f.addColorStop(1, `rgb(${bg})`);
      const line = () => { g.beginPath(); g.moveTo(-2, ridge(-2)); for (let x = 0; x <= big + 2; x += 3) g.lineTo(x, ridge(x)); };
      line(); g.lineTo(big + 2, h); g.lineTo(-2, h); g.closePath(); g.fillStyle = f; g.fill();
      g.save(); g.clip();
      for (const p of peak) for (const o of [-big, 0, big]) { // the side away from the moon, in shadow
        const x = p.x + o; const y = base - top - p.a; if (x + cell < 0 || x - cell * 0.1 > big) continue; const tall = p.a * 2.4; const wide = cell * 0.74; const at = x - cell * 0.1;
        const c = document.createElement('canvas'); c.width = Math.ceil(wide); c.height = Math.ceil(tall); const q = c.getContext('2d'); const v = q.createLinearGradient(0, 0, 0, tall); v.addColorStop(0, night ? 'rgba(0,0,0,.88)' : 'rgba(120,110,150,.34)'); v.addColorStop(1, night ? 'rgba(0,0,0,0)' : 'rgba(120,110,150,0)'); q.fillStyle = v; q.fillRect(0, 0, wide, tall); // fades out both downwards and away from the crest
        const s = q.createLinearGradient(cell * 0.1, 0, wide, 0); s.addColorStop(0, '#000'); s.addColorStop(1, 'rgba(0,0,0,0)'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = s; q.fillRect(0, 0, wide, tall);
        g.save(); g.beginPath(); g.moveTo(x, y - 2); g.bezierCurveTo(x + cell * 0.03, y + p.a * 0.7, x - cell * 0.09, y + p.a * 1.3, x + cell * 0.02, y + p.a * 2.4); g.lineTo(x + cell * 0.62, y + p.a * 2.4); g.lineTo(x + cell * 0.62, y - 2); g.closePath(); g.clip(); g.drawImage(c, at, y); g.restore();
      }
      g.restore();
      line(); g.strokeStyle = `rgba(${ink},${((night ? 0.32 : 0.28) + near * 0.4).toFixed(2)})`; g.lineWidth = 1 + near * 0.4; g.stroke();
    } });
  }
  return { hy, layers: out };
}
function sea(W, H, night) {
  const m = night ? 'night' : 'day'; const ink = INK[m]; const big = Math.max(W, 900); const hy = Math.round(H * 0.36); const out = [];
  const moon = { x: W * (W > 900 ? 0.6 : 0.84), y: H * (W > 900 ? 0.13 : 0.135), r: Math.min(38, 20 + W * 0.014) };
  out.push({ x: 0, y: 0, w: W, h: hy + 90, draw(g) {
    const r = dice(5); if (night) for (let i = 0; i < W * H / 12000; i++) { g.fillStyle = `rgba(${ink},${(0.12 + r() * 0.42).toFixed(2)})`; g.fillRect(r() * W, r() * (hy - 14), 1.1, 1.1); }
    disc(g, moon, night, 6); g.clearRect(0, hy, W, 90);
    const l = g.createLinearGradient(0, 0, W, 0); for (const [at, a] of [[0, 0.1], [moon.x / W, 0.85], [1, 0.15]]) l.addColorStop(at, `rgba(${ink},${a})`); g.fillStyle = l; g.fillRect(0, hy, W, 1);
    const b = g.createLinearGradient(0, hy, 0, hy + 90); b.addColorStop(0, `rgba(${ink},.13)`); b.addColorStop(1, `rgba(${ink},0)`); g.fillStyle = b; g.fillRect(0, hy + 1, W, 89);
  } });
  const rows = []; let y = 5; let gap = 4; while (hy + y < H + 8) { rows.push([y, gap]); y += gap; gap *= 1.105; } // closer together towards the horizon
  const bands = 4; const per = Math.ceil(rows.length / bands);
  for (let k = 0; k < bands; k++) {
    const mine = rows.slice(k * per, (k + 1) * per); if (!mine.length) continue; const y0 = mine[0][0] - mine[0][1] * 0.4 - 16; const h = Math.ceil(mine[mine.length - 1][0] + mine[mine.length - 1][1] * 0.4 - y0 + 18); const near = k / (bands - 1);
    out.push({ x: 0, y: hy + y0, w: big, h, slide: [210, -150, 105, -78][k], sway: 1 + near * 5, draw(g) {
      const r = dice(40 + k); g.lineCap = 'round';
      for (const [ry, rg] of mine) { const n = Math.max(3, Math.round(big / (24 + rg * 6))); const amp = Math.min(7, rg * 0.16);
        for (let i = 0; i < n; i++) { const len = (big / n) * (0.35 + r() * 0.75); const x = r() * big; const yy = ry - y0 + (r() - 0.5) * rg * 0.5; const a = (0.12 + r() * 0.42) * (night ? 1 : 0.85);
          g.strokeStyle = `rgba(${ink},${a.toFixed(2)})`; g.lineWidth = 0.8 + near * 0.7; for (const o of [0, -big]) { g.beginPath(); g.moveTo(x + o, yy); g.bezierCurveTo(x + o + len * 0.3, yy - amp * 2, x + o + len * 0.7, yy + amp * 2, x + o + len, yy); g.stroke(); } } }
    } });
  }
  for (let k = 0; k < 2; k++) out.push({ x: Math.round(moon.x - 170), y: hy + 2, w: 340, h: Math.round((H - hy) * 0.8), shimmer: k ? 5.2 : 7.4, draw(g) { // the moon on the water, twice, breathing against each other
    const r = dice(70 + k); const h = (H - hy) * 0.8; for (const [ry, rg] of rows) { if (ry > h - 6) break; const wide = moon.r * 0.55 + ry * 0.2; const n = 3 + Math.round(ry / 60);
      for (let i = 0; i < n; i++) { const c = 170 + (r() - 0.5) * wide * 1.5; const l = wide * (0.25 + r() * 0.5); g.strokeStyle = `rgba(${night ? '214,208,232' : '120,108,170'},${(0.62 * (1 - ry / h) * (0.4 + r() * 0.6)).toFixed(2)})`; g.lineWidth = Math.min(3, 1 + rg * 0.05); g.lineCap = 'round'; g.beginPath(); g.moveTo(c - l / 2, ry); g.lineTo(c + l / 2, ry); g.stroke(); } }
  } });
  return { hy, layers: out };
}
function stars(W, H, night) {
  const ink = night ? '214,208,232' : INK.day; const dust = INK[night ? 'night' : 'day']; const hy = Math.round(H * 0.38);
  // two layers that take turns coming closer, each with its own stars and the same band of dust. Two, not more: every
  // full-screen layer is a full screen of work for the graphics chip
  return { hy, layers: [0, 1].map((k) => ({ x: 0, y: 0, w: W, h: H, warp: 84, phase: k / 2, hy, draw(g) {
    const r = dice(90 + k); g.save(); g.translate(W / 2, hy); g.rotate(-0.5); const R = Math.hypot(W, H) * 0.6; const b = g.createLinearGradient(0, -H * 0.2, 0, H * 0.2); b.addColorStop(0, `rgba(${dust},0)`); b.addColorStop(0.5, `rgba(${dust},${night ? 0.1 : 0.08})`); b.addColorStop(1, `rgba(${dust},0)`); g.fillStyle = b; g.fillRect(-R, -H * 0.2, R * 2, H * 0.4);
    for (let i = 0; i < W * H / 3800; i++) { g.fillStyle = `rgba(${ink},${(0.08 + r() * 0.3).toFixed(2)})`; g.fillRect((r() - 0.5) * R * 2, (r() + r() + r() - 1.5) * H * 0.22, 0.7, 0.7); } g.restore();
    for (let i = 0; i < Math.min(420, W * H / 3400); i++) { const s = 0.35 + r() ** 3 * 0.8; g.fillStyle = `rgba(${ink},${(0.35 + r() * 0.6).toFixed(2)})`; g.beginPath(); g.arc(r() * W, r() * H, s, 0, 7); g.fill(); }
  } })) };
}
const DRAW = { dunes, sea, stars };

// ---------- the pictures, and how the graphics chip moves them ----------
export function make(kind, box, { night, calm }) {
  if (kind === 'pc') {
    const i = new Image(); i.alt = ''; i.draggable = false; i.className = 'gl-wall'; box.append(i); box.classList.add('has-wall'); let u = '';
    return { hy: Math.round(innerHeight * 0.6), els: [i], anims: [], ready: wallBlob().then((b) => { if (!b) throw new Error('no wallpaper'); u = URL.createObjectURL(b); i.src = u; return i.decode(); }), end() { i.remove(); if (!box.querySelector('.gl-wall')) box.classList.remove('has-wall'); if (u) URL.revokeObjectURL(u); } };
  }
  const holders = []; const urls = []; let gone = false;
  const W = innerWidth; const H = innerHeight; const dpr = Math.min(devicePixelRatio || 1, W * H > 600000 ? 1.25 : 2);
  const { hy, layers } = DRAW[kind](W, H, night); const anims = [];
  const add = (el, frames, sec, phase = 0) => { if (calm) return; const ms = Math.abs(sec) * 1000; const a = el.animate(frames, { duration: ms, iterations: Infinity }); a.currentTime = ms * (200 + phase); anims.push(a); }; // far from the start, so it can also play backwards
  const done = layers.map((l) => {
    const cv = document.createElement('canvas'); cv.width = Math.round(l.w * dpr); cv.height = Math.round(l.h * dpr); const g = cv.getContext('2d'); g.scale(cv.width / l.w, cv.height / l.h); l.draw(g);
    const hold = document.createElement('div'); hold.style.cssText = `position:absolute;left:${24 + l.x}px;top:${24 + l.y}px;width:${l.slide ? l.w * 2 : l.w}px;height:${l.h}px;${l.slide || l.warp || l.shimmer ? 'will-change:transform,opacity;' : ''}`;
    const pic = () => { const i = new Image(); i.alt = ''; i.draggable = false; i.style.cssText = `position:absolute;top:0;width:${l.w}px;height:${l.h}px`; hold.append(i); return i; };
    const pics = [pic()]; if (l.slide) { pics.push(pic()); pics[1].style.left = `${l.w}px`; }
    if (l.slide) { const f = []; const N = l.sway ? 16 : 1; for (let k = 0; k <= N; k++) { const p = l.slide > 0 ? k / N : 1 - k / N; f.push({ transform: `translate3d(${(-p * l.w).toFixed(1)}px, ${(l.sway ? Math.sin((k / N) * Math.PI * 8) * l.sway : 0).toFixed(1)}px, 0)` }); } add(hold, f, l.slide); }
    if (l.warp) { hold.style.transformOrigin = `50% ${l.hy}px`; const f = []; for (let k = 0; k <= 16; k++) { const p = k / 16; f.push({ transform: `scale(${(2.5 ** p).toFixed(3)})`, opacity: +(Math.sin(p * Math.PI) ** 0.8).toFixed(3) }); } add(hold, f, l.warp, l.phase); if (calm) hold.style.opacity = l.phase ? 0 : 0.9; }
    if (l.shimmer) add(hold, [{ opacity: 0.35 }, { opacity: 1 }, { opacity: 0.35 }], l.shimmer, l.shimmer % 1);
    holders.push(hold); box.append(hold);
    return new Promise((ok) => cv.toBlob(async (b) => { cv.width = cv.height = 0; if (!b || gone) return ok(); const u = URL.createObjectURL(b); urls.push(u); for (const i of pics) i.src = u; try { await pics[0].decode(); } catch {} ok(); }));
  });
  return { hy, els: holders, anims, ready: Promise.all(done), end() { gone = true; for (const a of anims) a.cancel(); for (const h of holders) h.remove(); for (const u of urls) URL.revokeObjectURL(u); } };
}

// ---------- choosing one: four small pictures, in The Lair and in Settings ----------
export const now = () => { try { const k = localStorage.getItem('lair.place') || (wallHere() ? 'pc' : 'grid'); return PLACES[k] && (k !== 'pc' || wallHere()) ? k : 'grid'; } catch { return 'grid'; } };
export function small(cv, kind, night) {
  const w = 320; const h = 200; cv.width = w * 2; cv.height = h * 2; const g = cv.getContext('2d'); g.scale(2, 2); g.fillStyle = `rgb(${BG[night ? 'night' : 'day']})`; g.fillRect(0, 0, w, h);
  if (kind === 'pc') { wallBlob().then((b) => b && createImageBitmap(b)).then((b) => { if (!b) return; const k = Math.max(w / b.width, h / b.height); g.drawImage(b, (w - b.width * k) / 2, (h - b.height * k) / 2, b.width * k, b.height * k); b.close(); }).catch(() => {}); return; }
  if (kind === 'grid') { const hy = 62; const ink = INK[night ? 'night' : 'day']; const f = g.createLinearGradient(0, hy, 0, h); f.addColorStop(0, `rgba(${ink},.8)`); f.addColorStop(1, `rgba(${ink},.3)`); g.strokeStyle = f; g.beginPath(); for (let n = -14; n <= 14; n++) { g.moveTo(w / 2, hy); g.lineTo(w / 2 + n * 60, h); } for (let d = 4; d < h; d *= 1.36) { g.moveTo(0, hy + d); g.lineTo(w, hy + d); } g.stroke(); return; }
  const z = kind === 'stars' ? 1 : 0.36; g.scale(z, z); for (const l of DRAW[kind](w / z, h / z, night).layers) { g.save(); g.translate(l.x, l.y); g.beginPath(); g.rect(0, 0, l.w, l.h); g.clip(); l.draw(g); g.restore(); }
}
export function picker(box) {
  const night = document.documentElement.dataset.light !== 'day';
  box.classList.add('pl-pick'); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'The place behind the page');
  const paint = () => box.querySelectorAll('[data-place]').forEach((b) => { const on = b.dataset.place === now(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  box.replaceChildren(...Object.entries(PLACES).filter(([k]) => k !== 'pc' || wallHere()).map(([k, name]) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.place = k; b.setAttribute('role', 'radio'); const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); const s = document.createElement('span'); s.textContent = name; b.append(cv, s); small(cv, k, night);
    b.addEventListener('click', () => { try { localStorage.setItem('lair.place', k); } catch {} dispatchEvent(new Event('lair-place')); paint(); }); return b;
  })); paint();
}
