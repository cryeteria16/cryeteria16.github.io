// The house (28 Dec 2026, a try-out in Settings > Labs): Horizon's Home as a small house with its front taken off. Each
// room is a page of The Lair and shows what goes on there: a film flickers in the cinema, the record turns, boxes come
// down the chute into the cellar while something arrives, the PC's screens show how hard it works and go dark when it
// sleeps, and the owner's people stand in the room they are using. A tap flies into the room and opens the page.
//
// Drawn with WebGL, no library. The house is built from boxes; how the light of each lamp falls (soft shadows, dark
// corners) is worked out once when it is built and kept in the corners of the boxes, so a frame costs very little
// afterwards. It draws only while something moves, and rests a while after the last touch (phones sooner).

// ---------------------------------------------------------------- small maths
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
function look(eye, at) {
  const f = norm(sub(at, eye)); const s = norm(cross(f, [0, 1, 0])); const u = cross(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
}
function lens(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); }
const lin = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2); };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same house every time

// ---------------------------------------------------------------- the rooms
// Each room: where it is, and its two lights (0 the lamp, 1 the screen or second lamp). OUT is everything outside.
const CINEMA = 0, MUSIC = 1, PC = 2, VAULT = 3, ATTIC = 4, OUT = 5;
const D = 3.4; // how deep the rooms go
const ROOMS = [
  { view: 'videos', area: 'movies', name: 'Watchables', x0: -4.72, x1: -0.09, y0: 0, y1: 2.75, l0: [-2.4, 2.45, -1.0], l1: [-2.4, 1.6, -2.7] },
  { view: 'music', area: 'music', name: 'Audibles', x0: 0.09, x1: 4.72, y0: 0, y1: 2.75, l0: [3.95, 1.72, -2.35], l1: [1.5, 2.5, -0.9] },
  { view: 'control', name: 'Control room', x0: -4.72, x1: -0.09, y0: -3.25, y1: -0.5, l0: [-0.95, -1.5, -2.6], l1: [-2.75, -1.7, -1.75] },
  { view: 'vault', name: 'Vault', x0: 0.09, x1: 4.72, y0: -3.25, y1: -0.5, l0: [2.3, -1.15, -1.35], l1: [4.3, -1.0, -1.0] },
];
const LIGHTS = [...ROOMS.map((r) => [r.l0, r.l1]), [[0, 3.9, -1.2], [0, 3.9, -1.2]], [[-14, 17, 20], [3, 6, 14]]];
const SCREEN = { x: -2.4, y: 1.5, w: 2.75, h: 1.3, z: -3.27 };
const SHELVES = 3, SLOTS = 8;

// ---------------------------------------------------------------- building
function build({ boxes: filled, accent }) {
  seed = 7;
  const P = [], N = [], C = [], B = [], I = []; // B: corner darkness, light 0, light 1, glow; the room is in C[3]
  const occ = [[], [], [], [], [], []];
  // a flat piece cut into cells no larger than `cell`, so shadows have somewhere to land
  function face(o, u, v, n, col, room, glow, cell, turn) {
    const nu = clamp(Math.ceil(Math.hypot(...u) / cell), 1, 40), nv = clamp(Math.ceil(Math.hypot(...v) / cell), 1, 40); const base = P.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      let p = [0, 1, 2].map((k) => o[k] + (u[k] * i) / nu + (v[k] * j) / nv); let m = n;
      if (turn) { p = turn(p); m = turn(n, true); }
      P.push(...p); N.push(...m); C.push(...col, room); B.push(1, 1, 1, glow);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; I.push(a, b, d, a, d, c); }
  }
  function box(room, x, y, z, w, h, d, color, o = {}) { // the corner nearest to left, floor and back wall, then the size
    const col = Array.isArray(color) ? color : lin(color); const k = o.shade ? 1 + (rnd() - 0.5) * o.shade : 1; const c = col.map((v) => v * k); const cell = o.cell || 0.5; const g = o.glow || 0;
    let turn = null;
    if (o.rz || o.ry) { const m = [x + w / 2, y + h / 2, z + d / 2]; const cz = Math.cos(o.rz || 0), sz = Math.sin(o.rz || 0), cy = Math.cos(o.ry || 0), sy = Math.sin(o.ry || 0);
      turn = (p, dir) => { let [a, b, e] = dir ? p : sub(p, m); [a, b] = [a * cz - b * sz, a * sz + b * cz]; [a, e] = [a * cy + e * sy, -a * sy + e * cy]; return dir ? [a, b, e] : [a + m[0], b + m[1], e + m[2]]; }; }
    const X = x + w, Y = y + h, Z = z + d; const skip = o.skip || '';
    if (!skip.includes('f')) face([x, y, Z], [w, 0, 0], [0, h, 0], [0, 0, 1], c, room, g, cell, turn);
    if (!skip.includes('b')) face([X, y, z], [-w, 0, 0], [0, h, 0], [0, 0, -1], c, room, g, cell, turn);
    if (!skip.includes('t')) face([x, Y, Z], [w, 0, 0], [0, 0, -d], [0, 1, 0], o.top ? lin(o.top) : c, room, g, cell, turn);
    if (!skip.includes('u')) face([x, y, z], [w, 0, 0], [0, 0, d], [0, -1, 0], c, room, g, cell, turn);
    if (!skip.includes('r')) face([X, y, Z], [0, 0, -d], [0, h, 0], [1, 0, 0], c, room, g, cell, turn);
    if (!skip.includes('l')) face([x, y, z], [0, 0, d], [0, h, 0], [-1, 0, 0], c, room, g, cell, turn);
    if (!o.ghost && !turn && Math.max(w, h, d) > 0.18 && !g) occ[room].push([x, y, z, X, Y, Z]);
  }
  // something turned on a lathe: rings of [height, radius]
  function lathe(room, x, y, z, rings, color, o = {}) {
    const c = Array.isArray(color) ? color : lin(color); const n = o.n || 14; const base = P.length / 3; const lay = o.flat; let top = 0, wide = 0;
    rings.forEach(([h, r], j) => {
      const a = rings[Math.max(0, j - 1)], b = rings[Math.min(rings.length - 1, j + 1)]; const t = norm([b[0] - a[0], -(b[1] - a[1]), 0]); top = Math.max(top, h); wide = Math.max(wide, r);
      for (let i = 0; i <= n; i++) { const s = (i / n) * Math.PI * 2; const cx = Math.cos(s), cz = Math.sin(s); let p = [cx * r, h, cz * r], m = [cx * t[0], t[1], cz * t[0]]; if (lay) { p = [p[0], -p[2], p[1]]; m = [m[0], -m[2], m[1]]; } P.push(x + p[0], y + p[1], z + p[2]); N.push(...m); C.push(...c, room); B.push(1, 1, 1, o.glow || 0); }
    });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    if (!o.ghost && !o.glow && !lay) occ[room].push([x - wide * 0.75, y, z - wide * 0.75, x + wide * 0.75, y + top, z + wide * 0.75]);
  }
  const disc = (r, h = 0.02) => [[0, 0], [0, r], [h, r], [h, 0]];

  // a room's shell: floor of boards, walls with a skirting, ceiling
  function shell(r, { floor, wall, side, ceil, board = 0.29, skirt, along }) {
    const R = ROOMS[r]; const w = R.x1 - R.x0, h = R.y1 - R.y0; const cell = 0.2;
    const n = Math.round((along ? D : w) / board);
    for (let i = 0; i < n; i++) { const k = 1 + (rnd() - 0.5) * 0.3; const c = lin(floor).map((v) => v * k); const s = (along ? D : w) / n;
      if (along) face([R.x0, R.y0, -i * s], [w, 0, 0], [0, 0, -s + 0.012], [0, 1, 0], c, r, 0, cell); else face([R.x0 + i * s, R.y0, 0], [s - 0.012, 0, 0], [0, 0, -D], [0, 1, 0], c, r, 0, cell); }
    face([R.x0, R.y0 - 0.004, 0], [w, 0, 0], [0, 0, -D], [0, 1, 0], lin(floor).map((v) => v * 0.3), r, 0, 2);
    face([R.x0, R.y0, -D], [w, 0, 0], [0, h, 0], [0, 0, 1], lin(wall), r, 0, cell);
    face([R.x0, R.y0, 0], [0, 0, -D], [0, h, 0], [1, 0, 0], lin(side || wall), r, 0, cell);
    face([R.x1, R.y0, -D], [0, 0, D], [0, h, 0], [-1, 0, 0], lin(side || wall), r, 0, cell);
    face([R.x0, R.y1, -D], [w, 0, 0], [0, 0, D], [0, -1, 0], lin(ceil || wall), r, 0, 0.3);
    if (skirt) { box(r, R.x0, R.y0, -D, w, 0.13, 0.03, skirt, { ghost: 1, cell: 0.4, skip: 'bu' }); box(r, R.x0, R.y0, -D, 0.03, 0.13, D, skirt, { ghost: 1, cell: 0.4, skip: 'lu' }); box(r, R.x1 - 0.03, R.y0, -D, 0.03, 0.13, D, skirt, { ghost: 1, cell: 0.4, skip: 'ru' }); }
  }

  // ---------------- cinema
  shell(CINEMA, { floor: '#3a2630', wall: '#2c1f33', side: '#33243c', ceil: '#1b1522', skirt: '#17111d', board: 0.42 });
  box(CINEMA, SCREEN.x - SCREEN.w / 2 - 0.07, SCREEN.y - SCREEN.h / 2 - 0.07, -D + 0.02, SCREEN.w + 0.14, SCREEN.h + 0.14, 0.09, '#08070a', { ghost: 1 });
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const x = SCREEN.x + s * (1.55 + i * 0.09); lathe(CINEMA, x, 0.12, -3.2 + (i % 2) * 0.06, [[0, 0.075], [2.35, 0.068]], accent.map((v) => v * (0.55 + (i % 2) * 0.35)), { n: 8, ghost: 1 }); }
  box(CINEMA, -4.25, 2.42, -3.2, 3.7, 0.24, 0.14, accent.map((v) => v * 0.7), { ghost: 1 });
  box(CINEMA, -4.4, 0, -0.98, 4.0, 0.22, 0.98, '#241a2b', { cell: 0.25, skip: 'u' });
  for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) { // the seats look at the screen, their backs to us
    const x = -3.95 + i * 0.8, y = row ? 0.22 : 0, z = row ? -0.72 : -1.75; const red = '#7a2233';
    box(CINEMA, x, y + 0.14, z - 0.42, 0.62, 0.17, 0.44, red, { cell: 0.2 }); box(CINEMA, x, y + 0.14, z, 0.62, 0.62, 0.13, red, { cell: 0.2 }); box(CINEMA, x + 0.06, y + 0.76, z + 0.02, 0.5, 0.06, 0.09, red, { ghost: 1 });
    for (const a of [-0.07, 0.62]) box(CINEMA, x + a, y, z - 0.42, 0.07, 0.44, 0.5, '#15101a', { cell: 0.3 });
  }
  for (const x of [-4.72, -0.19]) for (const z of [-2.3, -1.0]) { box(CINEMA, x, 1.55, z, 0.1, 0.3, 0.13, '#ffcf94', { glow: 1 }); box(CINEMA, x, 1.49, z - 0.02, 0.1, 0.05, 0.17, '#5b4326', { ghost: 1 }); }
  box(CINEMA, -2.62, 2.32, -0.62, 0.44, 0.2, 0.5, '#101014'); box(CINEMA, -2.46, 2.52, -0.42, 0.12, 0.23, 0.12, '#101014', { ghost: 1 });
  for (const [z, c] of [[-2.05, '#c9772f'], [-1.65, '#2f6d79']]) { box(CINEMA, -4.7, 0.62, z, 0.03, 0.74, 0.52, '#0f0c12', { ghost: 1 }); }

  // ---------------- listening room
  shell(MUSIC, { floor: '#8a5a36', wall: '#5a6a5f', side: '#4f5e54', ceil: '#cfc6b4', skirt: '#ded5c4' });
  box(MUSIC, 0.95, 0, -2.35, 2.7, 0.025, 1.75, accent.map((v) => v * 0.55 + 0.03), { ghost: 1, cell: 0.2 }); box(MUSIC, 1.08, 0.02, -2.22, 2.44, 0.012, 1.49, '#d9cbb2', { ghost: 1, cell: 0.2 }); box(MUSIC, 1.16, 0.026, -2.14, 2.28, 0.012, 1.33, accent.map((v) => v * 0.4 + 0.05), { ghost: 1, cell: 0.2 });
  box(MUSIC, 1.05, 0.16, -3.3, 2.3, 0.05, 0.55, '#6b4227'); box(MUSIC, 1.05, 0.68, -3.3, 2.3, 0.06, 0.55, '#7a4c2d', { cell: 0.2 }); // the sideboard, records inside
  for (const x of [1.05, 1.79, 2.54, 3.3]) box(MUSIC, x, 0.16, -3.3, 0.05, 0.55, 0.55, '#6b4227'); for (const x of [1.12, 3.2]) box(MUSIC, x, 0, -2.95, 0.07, 0.17, 0.07, '#2a1a10', { ghost: 1 });
  const sleeves = ['#b5533c', '#d8a24a', '#3d6b75', '#e6dcc8', '#7b3f61', '#2f3e4f', '#8fa07a', '#c9c2b6', '#4a2f27'];
  for (const [a, b] of [[1.11, 1.77], [1.85, 2.52], [2.6, 3.28]]) for (let x = a; x < b - 0.05;) { const w = 0.022 + rnd() * 0.028; box(MUSIC, x, 0.21, -3.24, w, 0.4 + rnd() * 0.04, 0.4, sleeves[Math.floor(rnd() * sleeves.length)], { ghost: 1, skip: 'bulr', cell: 1 }); x += w + 0.004; }
  box(MUSIC, 1.45, 0.74, -3.2, 0.62, 0.09, 0.44, '#241a14'); lathe(MUSIC, 1.7, 0.83, -2.98, disc(0.2, 0.012), '#1b1b1f', { ghost: 1, n: 24 }); // the turntable; its record is a moving piece
  box(MUSIC, 2.5, 0.74, -3.18, 0.5, 0.14, 0.36, '#c9c4ba'); for (let i = 0; i < 3; i++) lathe(MUSIC, 2.62 + i * 0.13, 0.81, -2.82, disc(0.035, 0.03), '#6b675f', { flat: 1, n: 10 });
  for (const x of [0.32, 3.62]) { box(MUSIC, x, 0, -3.2, 0.42, 1.12, 0.38, '#3b2618', { cell: 0.25 }); box(MUSIC, x + 0.03, 0.04, -2.83, 0.36, 1.04, 0.02, '#111013', { ghost: 1 }); lathe(MUSIC, x + 0.21, 0.82, -2.81, disc(0.07, 0.015), '#3f3c44', { flat: 1, n: 16 }); }
  box(MUSIC, 1.62, 1.24, -3.38, 1.24, 1.24, 0.05, '#1a120c', { ghost: 1 }); // the frame round the cover
  box(MUSIC, 2.75, 0.18, -1.5, 0.95, 0.26, 0.85, '#a5672f', { cell: 0.2 }); box(MUSIC, 2.75, 0.44, -0.78, 0.95, 0.62, 0.17, '#a5672f', { cell: 0.2 }); for (const x of [2.62, 3.66]) box(MUSIC, x, 0.12, -1.5, 0.15, 0.55, 0.88, '#935a28', { cell: 0.2 }); // the armchair
  lathe(MUSIC, 3.95, 0, -2.35, [[0, 0.17], [0.03, 0.17], [0.04, 0.02], [1.45, 0.02]], '#2b2620', { ghost: 1 }); lathe(MUSIC, 3.95, 1.45, -2.35, [[0, 0.27], [0.34, 0.17]], '#ffdca8', { glow: 1, n: 18 }); // the floor lamp
  lathe(MUSIC, 4.38, 0, -0.75, [[0, 0.17], [0.34, 0.22], [0.36, 0]], '#c7b9a2'); for (let i = 0; i < 11; i++) { const a = i * 2.4, t = 0.35 + rnd() * 0.5; box(MUSIC, 4.33 + Math.cos(a) * 0.14, 0.4, -0.8 + Math.sin(a) * 0.14, 0.1, 0.55 + rnd() * 0.45, 0.02, '#4e7a4a', { rz: -Math.cos(a) * t, ry: a, shade: 0.5, ghost: 1, cell: 0.25 }); }
  box(MUSIC, 0.5, 0, -1.15, 0.55, 0.42, 0.55, '#6b4227', { cell: 0.25 }); lathe(MUSIC, 0.77, 0.42, -0.88, [[0, 0.05], [0.12, 0.06], [0.12, 0]], '#e9e2d4', { n: 12, ghost: 1 });

  // ---------------- control room
  shell(PC, { floor: '#2b2d33', wall: '#23262d', side: '#1f2228', ceil: '#16181c', skirt: '#121317', board: 0.46, along: 1 });
  box(PC, -3.95, -2.46, -2.5, 2.6, 0.07, 1.05, '#5d412b', { cell: 0.18 }); for (const x of [-3.88, -1.49]) for (const z of [-2.42, -1.58]) box(PC, x, -3.25, z, 0.07, 0.79, 0.07, '#101114', { ghost: 1 });
  for (const [x, w] of [[-3.62, 1.0], [-2.5, 0.92]]) { box(PC, x, -2.17, -2.28, w, 0.6, 0.05, '#0a0b0d'); box(PC, x + w / 2 - 0.04, -2.4, -2.27, 0.08, 0.26, 0.04, '#0a0b0d', { ghost: 1 }); box(PC, x + w / 2 - 0.16, -2.39, -2.36, 0.32, 0.02, 0.2, '#0a0b0d', { ghost: 1 }); }
  box(PC, -3.35, -2.385, -1.92, 0.75, 0.025, 0.25, '#e7e7ea', { ghost: 1 }); box(PC, -2.45, -2.385, -1.86, 0.1, 0.03, 0.16, '#e7e7ea', { ghost: 1 });
  box(PC, -1.22, -3.25, -2.75, 0.5, 1.08, 1.0, '#0d0e11', { cell: 0.25 }); // the PC itself; its fans are moving pieces
  box(PC, -4.62, -3.25, -3.2, 0.62, 2.1, 0.75, '#141519', { cell: 0.3 }); for (let i = 0; i < 9; i++) { box(PC, -4.57, -3.12 + i * 0.215, -2.46, 0.52, 0.17, 0.03, '#1f2127', { ghost: 1 }); }
  box(PC, -1.0, -2.17, -2.72, 0.14, 0.03, 0.14, '#2c2f36', { ghost: 1 }); lathe(PC, -0.95, -2.14, -2.6, [[0, 0.02], [0.5, 0.02]], '#3a3d45', { ghost: 1, n: 8 }); lathe(PC, -0.95, -1.7, -2.6, [[0, 0.16], [0.16, 0.05], [0.17, 0]], '#ffd9a0', { glow: 1, n: 16 }); // the desk lamp
  lathe(PC, -2.85, -3.25, -1.0, [[0, 0.3], [0.05, 0.28], [0.07, 0.03], [0.42, 0.03]], '#101114'); box(PC, -3.15, -2.83, -1.3, 0.6, 0.12, 0.58, '#2a2d35', { cell: 0.2 }); box(PC, -3.12, -2.62, -0.78, 0.54, 0.78, 0.1, '#2a2d35', { cell: 0.2 }); // the chair
  box(PC, -4.0, -1.52, -3.38, 2.75, 0.05, 0.26, '#5d412b'); for (let x = -3.9, i = 0; x < -2.5; i++) { const w = 0.05 + rnd() * 0.05; box(PC, x, -1.47, -3.36, w, 0.26 + rnd() * 0.12, 0.2, sleeves[i % sleeves.length], { ghost: 1, skip: 'bu', cell: 1 }); x += w + 0.006; } box(PC, -1.85, -1.47, -3.34, 0.32, 0.3, 0.18, '#a9a294'); lathe(PC, -2.15, -1.47, -3.25, [[0, 0.07], [0.09, 0.08], [0.2, 0]], '#4e7a4a', { n: 10, ghost: 1 });

  // ---------------- the cellar
  shell(VAULT, { floor: '#5c5853', wall: '#6b665e', side: '#5f5a53', ceil: '#3f3a35', board: 0.66, along: 1 });
  for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) { if (rnd() < 0.55) continue; const x = 0.12 + i * 0.51 + (j % 2) * 0.24; if (x > 4.25) continue; box(VAULT, x, -3.2 + j * 0.385, -D, 0.45, 0.33, 0.012 + rnd() * 0.02, '#78736a', { shade: 0.35, ghost: 1, skip: 'b', cell: 0.24 }); } // stones in the wall
  for (const z of [-3.3, -0.4]) box(VAULT, 0.09, -0.68, z, 4.63, 0.18, 0.2, '#3b2a1c', { cell: 0.4 });
  for (let s = 0; s <= SHELVES; s++) box(VAULT, 0.42, -3.1 + s * 0.66, -3.32, 3.1, 0.05, 0.66, '#7a5230', { cell: 0.22 }); for (const x of [0.38, 1.94, 3.5]) for (const z of [-3.32, -2.72]) box(VAULT, x, -3.25, z, 0.07, 2.12, 0.07, '#5d3c22', { ghost: 1, cell: 0.5 });
  let left = filled; for (let s = 0; s < SHELVES; s++) for (let i = 0; i < SLOTS; i++) { if (left-- <= 0) break; const w = 0.3 + rnd() * 0.05, h = 0.32 + rnd() * 0.18; const x = 0.48 + i * 0.382; box(VAULT, x, -3.05 + s * 0.66, -3.2 + rnd() * 0.06, w, h, 0.42, '#b98a55', { shade: 0.35, cell: 0.2 }); box(VAULT, x + w / 2 - 0.03, -3.05 + s * 0.66, -2.765, 0.06, h, 0.004, '#d9c39a', { ghost: 1, cell: 1 }); }
  lathe(VAULT, 2.3, -0.95, -1.35, [[0, 0], [0.03, 0.05], [0.1, 0.06], [0.17, 0.02]], '#ffe0ab', { glow: 1, n: 12 }); box(VAULT, 2.292, -0.78, -1.358, 0.016, 0.28, 0.016, '#15120f', { ghost: 1 }); // the bulb
  lathe(VAULT, 0.62, -3.25, -1.05, [[0, 0.26], [0.35, 0.33], [0.7, 0.26], [0.7, 0]], '#7a4c2d', { n: 16 }); for (const h of [0.12, 0.54]) lathe(VAULT, 0.62, -3.25 + h, -1.05, [[0, 0.315], [0.05, 0.315]], '#2a2622', { n: 16, ghost: 1 });
  box(VAULT, 3.95, -1.62, -1.35, 0.77, 0.06, 0.72, '#8b8f98', { rz: 0.72, cell: 0.2 }); box(VAULT, 4.62, -1.15, -1.45, 0.1, 0.62, 0.92, '#2b2d33'); // the chute
  box(VAULT, 1.35, -3.25, -1.5, 2.55, 0.34, 0.9, '#3a3d45', { cell: 0.2 }); box(VAULT, 1.35, -2.91, -1.42, 2.55, 0.03, 0.74, '#17181c', { ghost: 1, cell: 0.2 }); for (let i = 0; i < 8; i++) lathe(VAULT, 1.52 + i * 0.32, -3.08, -0.6, disc(0.06, 0.02), '#8b8f98', { flat: 1, n: 10 }); // the belt

  // ---------------- under the roof, still empty: rooms to come
  const G = 5.35; const rise = G - 3.05, run = 5.35; const slope = Math.atan2(rise, run), len = Math.hypot(rise, run);
  face([-4.7, 3.05, 0], [9.4, 0, 0], [0, 0, -D], [0, 1, 0], lin('#5b4028'), ATTIC, 0, 0.3); for (let i = 0; i < 40; i++) { const x = -4.95 + i * 0.2475; const h = rise * (1 - Math.min(Math.abs(x), Math.abs(x + 0.2475)) / run); face([x, 3.05, -D + 0.02], [0.2475, 0, 0], [0, h, 0], [0, 0, 1], lin(i % 2 ? '#4a3524' : '#523b29'), ATTIC, 0, 0.3); } // the gable, in planks
  for (const s of [-1, 1]) { const m = [s * run / 2, 3.05 + rise / 2 + 0.06]; box(OUT, m[0] - len / 2 - 0.12, m[1] - 0.08, -D - 0.2, len + 0.24, 0.16, D + 0.42, '#3c3640', { rz: -s * slope, cell: 0.7 }); box(ATTIC, m[0] - len / 2 + 0.2, m[1] - 0.2, -D, len - 0.3, 0.1, D - 0.02, '#6b4a2e', { rz: -s * slope, cell: 0.4, ghost: 1 }); }
  for (const x of [-1.7, 1.7]) box(ATTIC, x - 0.06, 3.05, -1.6, 0.12, 1.5, 0.12, '#5b4028', { ghost: 1, cell: 0.4 }); box(ATTIC, -1.7, 4.42, -1.6, 3.4, 0.12, 0.12, '#5b4028', { ghost: 1, cell: 0.4 });
  box(ATTIC, -1.1, 3.05, -2.4, 0.8, 0.5, 0.6, '#b98a55', { cell: 0.2 }); box(ATTIC, -0.95, 3.55, -2.3, 0.5, 0.35, 0.45, '#a87b49', { cell: 0.2 }); box(ATTIC, 0.35, 3.05, -2.2, 1.0, 0.42, 0.55, '#59402b', { cell: 0.2 }); box(ATTIC, 0.33, 3.47, -2.22, 1.04, 0.1, 0.59, '#6d4f36', { cell: 0.2 }); box(ATTIC, 2.3, 3.05, -2.4, 0.6, 0.42, 0.5, '#b98a55', { cell: 0.2 }); lathe(ATTIC, -2.5, 3.05, -1.9, [[0, 0.24], [0.5, 0.2], [0.72, 0.08], [0.74, 0]], '#cfcac0', { n: 12 });
  lathe(ATTIC, 0, 3.86, -1.2, [[0, 0], [0.02, 0.05], [0.1, 0.05], [0.16, 0.015]], '#ffd9a0', { glow: 1, n: 10 }); box(ATTIC, -0.007, 4.0, -1.207, 0.014, 0.44, 0.014, '#15120f', { ghost: 1 });
  box(OUT, 2.55, 4.14, -2.1, 0.62, 1.66, 0.62, '#6e4a40', { cell: 0.4 }); box(OUT, 2.48, 5.72, -2.17, 0.76, 0.14, 0.76, '#8a8078', { cell: 0.8 }); // the chimney

  // ---------------- the cut through walls and floors, and the ground it stands in
  const cut = '#cfc7ba', slab = '#17161b';
  for (const [x, side] of [[-4.95, 'r'], [4.72, 'l']]) box(OUT, x, -3.25, -D - 0.2, 0.23, 6.3, D + 0.2, cut, { cell: 0.6, ghost: 1, skip: side });
  box(OUT, -0.09, 0, -D, 0.18, 2.75, D, cut, { cell: 0.6, ghost: 1, skip: 'lr' }); box(OUT, -0.09, -3.25, -D, 0.18, 2.75, D, cut, { cell: 0.6, ghost: 1, skip: 'lr' });
  box(OUT, -4.95, -0.5, -D, 9.9, 0.5, D + 0.02, slab, { cell: 1, ghost: 1, skip: 'tu' }); box(OUT, -4.95, 2.75, -D, 9.9, 0.3, D + 0.02, cut, { cell: 1, ghost: 1, skip: 'tu' }); box(OUT, -4.95, -3.75, -D, 9.9, 0.5, D + 0.02, slab, { cell: 1, ghost: 1, skip: 't' });
  box(OUT, -4.95, -3.75, -D - 0.2, 9.9, 6.8, 0.18, '#7d766b', { cell: 1, ghost: 1, skip: 'f' });
  for (const s of [-1, 1]) { const x = s < 0 ? -10.4 : 4.95; let y = -4.5; for (const [h, c] of [[0.9, '#2a2320'], [1.35, '#352a23'], [1.25, '#43342a'], [0.72, '#52402f']]) { box(OUT, x, y, -D - 0.2, 5.45, h, D + 0.22 - rnd() * 0.05, c, { cell: 0.7, ghost: 1, skip: 'ub' }); y += h; } box(OUT, x, y, -D - 0.4, 5.45, 0.13, D + 0.5, '#4f6b43', { cell: 0.6, ghost: 1 });
    for (let i = 0; i < 11; i++) { const r = 0.06 + rnd() * 0.13; box(OUT, x + 0.3 + rnd() * 4.7, -4.2 + rnd() * 3.5, 0.0, r * 1.5, r, 0.05, '#5d5148', { rz: rnd() * 0.6, ghost: 1, cell: 1, shade: 0.5 }); } }
  box(OUT, -4.95, -4.5, -D - 0.2, 9.9, 0.75, D + 0.2, '#2a2320', { cell: 1, ghost: 1, skip: 'tb' });
  // a tree, a lamp by the door and the letter box (its flag goes up for unread mail: a moving piece)
  lathe(OUT, -6.55, -0.15, -1.6, [[0, 0.17], [1.5, 0.1]], '#4a3526', { n: 9 }); for (const [x, y, z, r] of [[-6.55, 2.2, -1.6, 1.05], [-7.2, 1.7, -1.5, 0.72], [-5.95, 1.65, -1.3, 0.62], [-6.4, 3.0, -1.7, 0.7]]) lathe(OUT, x, y - r, z, [[0, 0], [r * 0.16, r * 0.55], [r * 0.55, r * 0.92], [r, r], [r * 1.45, r * 0.9], [r * 1.85, r * 0.5], [r * 2, 0]], '#4f7a4b', { n: 11, ghost: 1 });
  lathe(OUT, 6.7, -0.15, -2.2, [[0, 0.1], [0.5, 0.08]], '#4a3526', { n: 8, ghost: 1 }); lathe(OUT, 6.7, 0.25, -2.2, [[0, 0], [0.05, 0.75], [1.0, 0.45], [1.05, 0.6], [2.4, 0]], '#3f6844', { n: 10, ghost: 1 });
  box(OUT, 5.33, -0.12, -0.55, 0.07, 0.85, 0.07, '#6b4a2e', { ghost: 1 }); box(OUT, 5.18, 0.72, -0.75, 0.37, 0.27, 0.5, accent.map((v) => v * 0.8 + 0.02), { cell: 0.3 });
  return { P, N, C, B, I, occ, n: P.length / 3 };
}

// How dark each corner is, and how much of each lamp reaches it. Rays from every point against the boxes of its room;
// done in short turns so the page never stands still.
async function bake(g, alive) {
  const dirs = []; for (let i = 0; i < 18; i++) { const z = 1 - (i + 0.5) / 18, r = Math.sqrt(1 - z * z), a = i * 2.39996; dirs.push([Math.cos(a) * r, Math.sin(a) * r, z]); }
  const wob = [[0, 0, 0], [0.16, 0.05, 0.1], [-0.14, 0.03, 0.12], [0.05, -0.06, -0.16], [-0.06, 0.08, -0.1]];
  const hit = (list, o, d, far) => {
    for (const b of list) {
      let t0 = 0.012, t1 = far;
      for (let k = 0; k < 3; k++) { const v = d[k] || 1e-9; let a = (b[k] - o[k]) / v, c = (b[k + 3] - o[k]) / v; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 >= t1) break; }
      if (t0 < t1) return t0;
    } return 0;
  };
  let stamp = performance.now();
  for (let i = 0; i < g.n; i++) {
    if ((i & 63) === 0 && performance.now() - stamp > 9) { await new Promise((r) => setTimeout(r, 0)); if (!alive()) return false; stamp = performance.now(); }
    const room = g.C[i * 4 + 3]; if (g.B[i * 4 + 3]) continue; const n = [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]]; const p = [g.P[i * 3] + n[0] * 0.02, g.P[i * 3 + 1] + n[1] * 0.02, g.P[i * 3 + 2] + n[2] * 0.02]; const list = g.occ[room];
    const s = norm(Math.abs(n[1]) > 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])), t = cross(n, s); const R = ROOMS[room]; let open = 0;
    for (const q of dirs) {
      const d = [0, 1, 2].map((k) => s[k] * q[0] + t[k] * q[1] + n[k] * q[2]); let far = 1.5;
      if (R) for (const [k, lo, hi] of [[0, R.x0, R.x1], [1, R.y0, R.y1], [2, -D, 99]]) { const v = d[k]; if (Math.abs(v) > 1e-6) { const w = ((v > 0 ? hi : lo) - p[k]) / v; if (w > 0 && w < far) far = w; } }
      const h = hit(list, p, d, 1.5); if (h && h < far) far = h; open += Math.min(1, far / 1.5) ** 0.7;
    }
    g.B[i * 4] = open / dirs.length;
    if (room !== OUT) for (let l = 0; l < 2; l++) { let seen = 0; for (const w of wob) { const to = [0, 1, 2].map((k) => LIGHTS[room][l][k] + w[k] - p[k]); const len = Math.hypot(...to); const d = to.map((v) => v / len); if (dot(d, n) < -0.2 || !hit(list, p, d, len - 0.08)) seen++; } g.B[i * 4 + 1 + l] = seen / wob.length; }
  }
  return true;
}

// ---------------------------------------------------------------- shaders
const VS = `attribute vec3 p,n;attribute vec4 c,b;uniform mat4 vp;uniform vec4 l0[6],l1[6];uniform vec3 c0[6],c1[6];uniform vec4 at;uniform vec4 spin;uniform vec4 tint;uniform float room;
varying vec3 vn,vc,vp0,a0,a1,k0,k1;varying vec4 vb;varying vec2 vr;varying float vo;
void main(){vec3 q=p,m=n;float r=c.w;vc=c.rgb;vb=b;
if(room>=0.){r=room;float s=sin(spin.w),o=cos(spin.w);vec3 a=spin.xyz;q=q*at.w;q=q*o+cross(a,q)*s+a*dot(a,q)*(1.-o);m=m*o+cross(a,m)*s+a*dot(a,m)*(1.-o);q+=at.xyz;vc=mix(vc,tint.rgb,tint.a);}
int i=int(r+.5);vec4 A,B;for(int j=0;j<6;j++)if(j==i){A=l0[j];B=l1[j];k0=c0[j];k1=c1[j];}
a0=A.xyz;a1=B.xyz;vr=vec2(A.w,B.w);vo=r;vn=m;vp0=q;gl_Position=vp*vec4(q,1.);}`;
const FS = `precision highp float;varying vec3 vn,vc,vp0,a0,a1,k0,k1;varying vec4 vb;varying vec2 vr;varying float vo;uniform vec3 sky,ground,eye;uniform float inside;
vec3 lamp(vec3 n,vec3 at,vec3 k,float r,float v){vec3 d=at-vp0;float q=dot(d,d);d*=inversesqrt(q);float l=max(0.,dot(n,d)*.82+.18);return k*l*v/(1.+q*r);}
void main(){vec3 n=normalize(vn);float ao=vb.x*vb.x;float out0=step(4.5,vo);
vec3 a=mix(ground,sky,n.y*.5+.5)*mix(inside,1.,out0);
vec3 e=a*ao+lamp(n,a0,k0,vr.x,vb.y)+lamp(n,a1,k1,vr.y,vb.z);
e+=(k0*.05+k1*.035)*ao*(1.-out0);
vec3 h=normalize(normalize(a0-vp0)+normalize(eye-vp0));e+=k0*pow(max(0.,dot(n,h)),28.)*.05*vb.y*(1.-out0);
vec3 c=vc*e;c=mix(c,vc*(k0*1.1+.02),vb.w);
c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));
c+=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*.006-.003;gl_FragColor=vec4(c,1.);}`;
const TV = 'attribute vec3 p;attribute vec2 u;uniform mat4 vp;varying vec2 v;void main(){v=u;gl_Position=vp*vec4(p,1.);}';
const TF = `precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec4 k;uniform vec4 beam;uniform float asp;
void main(){if(beam.w>0.){float f=beam.w*(1.-v.y*.75)*smoothstep(0.,.25,v.x)*smoothstep(1.,.75,v.x);gl_FragColor=vec4(beam.rgb*f,0.);return;}
vec2 q=v;if(asp>1.)q.y=(q.y-.5)/1.+.5;vec3 c=texture2D(t,q).rgb*k.rgb;float e=smoothstep(0.,.012,v.x)*smoothstep(0.,.02,v.y)*smoothstep(1.,.988,v.x)*smoothstep(1.,.98,v.y);gl_FragColor=vec4(c*mix(.55,1.,e)*k.w,1.);}`;

// ---------------------------------------------------------------- the house on the page
export function mount(host, o) {
  const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const root = document.documentElement; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const touch = matchMedia('(pointer: coarse)').matches;
  host.classList.add('hs'); host.innerHTML = ''; host.append(cv);
  const rooms = ROOMS.map((r, i) => ({ ...r, i, on: r.view === 'control' ? o.owner : !r.area || o.may(r.area) }));
  // the doors: real buttons over the drawing, so a keyboard and a screen reader find them too
  const doors = rooms.map((r) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'hs-door'; b.innerHTML = '<span class="hs-plate"><b></b><i></i></span>'; b.querySelector('b').textContent = r.name; b.hidden = !r.on; b.addEventListener('click', () => { if (!dragged) enter(r); }); b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { over = r.i; wake(); } }); b.addEventListener('pointerleave', () => { if (over === r.i) { over = -1; wake(); } }); host.append(b); return b; });
  const post = document.createElement('button'); post.type = 'button'; post.className = 'hs-post'; post.hidden = true; post.addEventListener('click', () => o.open('mail')); host.append(post);
  const tags = new Map(); // people: name tags over the figures

  let S = { pc: null, cpu: 0, hist: [], fill: null, music: {}, film: {}, mail: 0, people: [], arriving: false, filmOn: false };
  let alive = true, shown = false, ready = false, lost = false, raf = 0, over = -1, dragged = false; let W = 0, H = 0, dpr = 1; let awake = 0, moving = 0;
  const accent = () => { const c = getComputedStyle(root).getPropertyValue('--t1').trim(); return /^#[0-9a-f]{6}$/i.test(c) ? lin(c) : lin('#6a3fd6'); };
  const dayNow = () => root.dataset.light === 'day';

  // ---------------- to the graphics chip
  const prog = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const q = gl.createShader(k); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); } gl.linkProgram(p); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); } return { p, u, a: (x) => gl.getAttribLocation(p, x) }; };
  let A, T, house = null, bits = {}, quads = null, beamBuf = null; const tex = {};
  const upload = (g) => { const m = { n: g.I.length }; m.v = ['P', 'N', 'C', 'B'].map((k) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g[k]), gl.STATIC_DRAW); return b; }); m.i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.I), gl.STATIC_DRAW); return m; };
  const free = (m) => { if (m) { m.v.forEach((b) => gl.deleteBuffer(b)); gl.deleteBuffer(m.i); } };
  function piece(fn) { // a small moving thing: built the same way, without the light worked out
    const g = { P: [], N: [], C: [], B: [], I: [] };
    const ring = (rings, col, n = 14, flat) => { const c = lin(col); const base = g.P.length / 3; rings.forEach(([h, r], j) => { const a = rings[Math.max(0, j - 1)], b = rings[Math.min(rings.length - 1, j + 1)]; const t = norm([b[0] - a[0], -(b[1] - a[1]), 0]); for (let i = 0; i <= n; i++) { const s = (i / n) * Math.PI * 2, x = Math.cos(s), z = Math.sin(s); const p = [x * r, h, z * r], m = [x * t[0], t[1], z * t[0]]; if (flat) { g.P.push(p[0], -p[2], p[1]); g.N.push(m[0], -m[2], m[1]); } else { g.P.push(...p); g.N.push(...m); } g.C.push(...c, 0); g.B.push(1, 1, 1, 0); } }); for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i; g.I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } };
    const box = (x, y, z, w, h, d, col, glow = 0) => { const c = lin(col); for (const [q, u, v, m] of [[[x, y, z + d], [w, 0, 0], [0, h, 0], [0, 0, 1]], [[x + w, y, z], [-w, 0, 0], [0, h, 0], [0, 0, -1]], [[x, y + h, z + d], [w, 0, 0], [0, 0, -d], [0, 1, 0]], [[x, y, z], [w, 0, 0], [0, 0, d], [0, -1, 0]], [[x + w, y, z + d], [0, 0, -d], [0, h, 0], [1, 0, 0]], [[x, y, z], [0, 0, d], [0, h, 0], [-1, 0, 0]]]) { const b = g.P.length / 3; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { g.P.push(q[0] + u[0] * i + v[0] * j, q[1] + u[1] * i + v[1] * j, q[2] + u[2] * i + v[2] * j); g.N.push(...m); g.C.push(...c, 0); g.B.push(1, 1, 1, glow); } g.I.push(b, b + 1, b + 2, b, b + 2, b + 3); } };
    fn(box, ring); return upload(g);
  }
  function setUp() {
    A = prog(VS, FS); T = prog(TV, TF); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const quad = (x, y, z, w, h) => [x, y, z, 0, 0, x + w, y, z, 1, 0, x + w, y + h, z, 1, 1, x, y, z, 0, 0, x + w, y + h, z, 1, 1, x, y + h, z, 0, 1];
    quads = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quads); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...quad(SCREEN.x - SCREEN.w / 2, SCREEN.y - SCREEN.h / 2, SCREEN.z, SCREEN.w, SCREEN.h), ...quad(1.69, 1.31, -3.325, 1.1, 1.1), ...quad(-3.6, -2.15, -2.225, 0.96, 0.56), ...quad(-2.48, -2.15, -2.225, 0.88, 0.56)]), gl.STATIC_DRAW);
    // the projector's beam: four thin sides from the lens to the screen
    const o0 = [-2.4, 2.42, -0.64], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [SCREEN.x + a * SCREEN.w * 0.49, SCREEN.y + b * SCREEN.h * 0.49, SCREEN.z + 0.02]); const b = []; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; b.push(...o0, 0.5, 0, ...p, 0, 1, ...q, 1, 1); } for (let i = 1; i < 6; i++) { const t = i / 6 - 0.5; b.push(...o0, 0.5, 0, SCREEN.x - SCREEN.w * 0.49, SCREEN.y + t * SCREEN.h, SCREEN.z + 0.02, 0, 1, SCREEN.x + SCREEN.w * 0.49, SCREEN.y + t * SCREEN.h, SCREEN.z + 0.02, 1, 1); }
    beamBuf = gl.createBuffer(); beamBuf.n = b.length / 5; gl.bindBuffer(gl.ARRAY_BUFFER, beamBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b), gl.STATIC_DRAW);
    bits = {
      record: piece((box, ring) => { ring([[0, 0.19], [0.012, 0.19], [0.012, 0]], '#0c0c0e', 28); ring([[0.012, 0.07], [0.016, 0.07], [0.016, 0]], '#c65b3a', 18); box(0.02, 0.0165, -0.012, 0.045, 0.001, 0.024, '#f2e6cf'); box(-0.16, 0.0125, -0.004, 0.07, 0.001, 0.008, '#3a3a42'); }),
      arm: piece((box) => { box(-0.012, 0, 0, 0.024, 0.02, 0.27, '#d8d4cc'); box(-0.022, -0.01, 0.24, 0.044, 0.03, 0.05, '#d8d4cc'); }),
      cone: piece((box, ring) => ring([[0, 0.17], [0.02, 0.165], [0.005, 0.145], [0.03, 0.05], [0.03, 0]], '#6a6672', 20, true)),
      fan: piece((box, ring) => { for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; const x = Math.cos(a), y = Math.sin(a); for (let k = -3; k <= 3; k++) if (k) box(x * k * 0.045 - 0.026, y * k * 0.045 - 0.026, 0, 0.052, 0.052, 0.008, '#8d8f99'); } ring([[0, 0.05], [0.02, 0.05], [0.02, 0]], '#2a2c33', 12, true); }),
      halo: piece((box, ring) => ring([[0, 0.185], [0.014, 0.185], [0.014, 0.15]], '#ffffff', 28, true)),
      led: piece((box) => box(-0.02, -0.02, 0, 0.04, 0.04, 0.012, '#ffffff', 1)),
      parcel: piece((box) => { box(-0.2, 0, -0.2, 0.4, 0.34, 0.4, '#c0925c'); box(-0.035, 0, 0.2, 0.07, 0.34, 0.004, '#e4cfa4'); box(-0.035, 0.34, -0.2, 0.07, 0.004, 0.404, '#e4cfa4'); }),
      body: piece((box, ring) => ring([[0, 0.12], [0.06, 0.15], [0.5, 0.165], [0.72, 0.13], [0.8, 0.06], [0.81, 0]], '#888888', 16)),
      head: piece((box, ring) => { ring([[0.8, 0], [0.82, 0.075], [0.9, 0.125], [1.0, 0.13], [1.08, 0.085], [1.11, 0]], '#e2b48f', 16); }),
      flag: piece((box) => { box(0, 0, -0.012, 0.03, 0.3, 0.024, '#d8d4cc'); box(0.03, 0.17, -0.01, 0.17, 0.13, 0.02, '#e2503a'); }),
    };
    for (const k of Object.keys(tex)) delete tex[k]; picNow = {};
  }
  // ---------------- pictures: the film's frame on the cinema's screen, the song's cover on the wall, the PC's two screens
  let picNow = {};
  function texOf(name, src) { let t = tex[name]; if (!t) { t = tex[name] = gl.createTexture(); } gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); }
  const drawn = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
  const cover = (g, im, w, h) => { const s = Math.max(w / im.naturalWidth, h / im.naturalHeight); const a = im.naturalWidth * s, b = im.naturalHeight * s; g.drawImage(im, (w - a) / 2, (h - b) / 2, a, b); };
  const css = (c, k = 1) => `rgb(${c.map((v) => Math.round(clamp((v * k) ** (1 / 2.2), 0, 1) * 255)).join()})`;
  const blank = {
    film: () => drawn(512, 242, (g, w, h) => { const l = g.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h / 2, w * 0.6); l.addColorStop(0, '#d9d2c6'); l.addColorStop(1, '#6e675f'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(20,16,24,.72)'; g.font = '600 34px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Watchables', w / 2, h / 2 + 12); }),
    song: () => drawn(256, 256, (g, w, h) => { g.fillStyle = css(accent(), 0.5); g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; for (let r = 18; r < 118; r += 9) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); } }),
  };
  function picture(name, url, w, h) {
    const want = url || ''; if (picNow[name] === want) return; const had = name in picNow; picNow[name] = want;
    if (!want) { texOf(name, blank[name]()); wake(); return; } if (!had) texOf(name, blank[name]());
    const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { if (!alive || lost || picNow[name] !== want) return; try { texOf(name, drawn(w, h, (g) => cover(g, im, w, h))); wake(); } catch (e) { /* a picture from somewhere that does not share it: the plain one stays */ } }; im.onerror = () => { /* the plain one stays */ };
    im.src = /^https?:/.test(want) ? want + (want.includes('?') ? '&' : '?') + 'house=1' : want; // its own copy: one kept without the right to be drawn would not do
  }
  function screens() {
    const on = S.pc === true; const a = css(accent(), 1.6);
    texOf('mon1', drawn(256, 150, (g, w, h) => { g.fillStyle = on ? '#0c0f17' : '#020203'; g.fillRect(0, 0, w, h); if (!on) return; g.fillStyle = '#9aa3b5'; g.font = '600 17px Inter, system-ui, sans-serif'; g.fillText('CPU', 14, 28); g.fillStyle = '#fff'; g.font = '600 40px Inter, system-ui, sans-serif'; g.fillText(`${Math.round(S.cpu || 0)}%`, 14, 68); const l = S.hist.length > 1 ? S.hist : [S.cpu || 0, S.cpu || 0]; g.beginPath(); l.forEach((v, i) => { const x = 14 + (i / (l.length - 1)) * (w - 28), y = h - 14 - (clamp(v, 0, 100) / 100) * 56; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.strokeStyle = a; g.lineWidth = 3; g.stroke(); g.lineTo(w - 14, h - 10); g.lineTo(14, h - 10); g.closePath(); g.globalAlpha = 0.3; g.fillStyle = a; g.fill(); }));
    texOf('mon2', drawn(256, 163, (g, w, h) => { g.fillStyle = on ? '#10131b' : '#020203'; g.fillRect(0, 0, w, h); if (!on) return; for (let i = 0; i < 9; i++) { g.fillStyle = i % 4 === 1 ? a : '#48506180'; g.fillRect(14 + (i % 3) * 14, 16 + i * 15, 60 + ((i * 53) % 120), 6); } }));
  }

  // ---------------- light: what each room should look like now, reached gently
  const lev = Array.from({ length: 6 }, () => [0, 0]); let born = 0; let beam = 0; const pop = {};
  const inRoom = (r) => S.people.some((p) => p.room === ROOMS[r].view);
  function aim() {
    const film = S.filmOn, song = !!S.music.playing || inRoom(MUSIC), pc = S.pc === true;
    return [[film ? 0.1 : 0.8, film ? 1 : 0.2], [song ? 1 : 0.5, song ? 0.75 : 0.3], [pc ? 0.75 : 0, pc ? 0.75 : 0], [S.arriving || inRoom(VAULT) ? 1 : S.pc === false ? 0.22 : 0.62, S.arriving ? 0.9 : 0], [0.42, 0], [1, 1]];
  }
  const WARM = [1, 0.66, 0.36];
  function lamps(t) {
    const day = dayNow(); const ac = accent(); const c0 = [], c1 = []; const flick = S.filmOn && !calm ? 0.72 + 0.28 * Math.sin(t * 1.7) * Math.sin(t * 4.1 + 1) + 0.12 * Math.sin(t * 11) : 0.9; const hue = Math.sin(t * 0.45) * 0.25;
    const hot = (r) => (over === r ? 1.35 : 1);
    const cols = [[WARM.map((v) => v * 6), [0.8 + hue * 0.6, 0.85, 1.05 - hue * 0.5].map((v) => v * 9 * flick)], [WARM.map((v) => v * 6.4), [1, 0.78, 0.52].map((v) => v * 3)], [WARM.map((v) => v * 5), [0.5 + ac[0], 0.62 + ac[1], 1.1].map((v) => v * 4.2)], [WARM.map((v) => v * 6.4), [0.75, 0.85, 1].map((v) => v * 4)], [WARM.map((v) => v * 1.7), [0, 0, 0]], day ? [[2.3, 2.15, 1.9], [0.3, 0.3, 0.32]] : [[0.42, 0.5, 0.78], [0.5, 0.4, 0.3]]];
    cols.forEach(([a, b], r) => { const h = r < 4 ? hot(r) : 1; c0.push(...a.map((v) => v * lev[r][0] * h)); c1.push(...b.map((v) => v * lev[r][1] * h)); });
    return { c0, c1, flick };
  }
  const l0 = LIGHTS.flatMap(([a], i) => [...a, i === OUT ? 0 : i === PC ? 0.9 : 0.5]), l1 = LIGHTS.flatMap(([, b], i) => [...b, i === OUT ? 0 : 0.55]);

  // ---------------- the eye: in front of the house, leaning a little with the finger or the mouse; inside a room it is close
  const lean = { x: 0, y: 0, tx: 0, ty: 0 }; let dive = 0, diveTo = 0, diveRoom = 0, diveAt = 0, diveFrom = 0; let vp = null, eye = [0, 0, 20];
  const FOV = 0.42;
  function camera() {
    const asp = W / H; const t = Math.tan(FOV / 2); const wide = asp < 1.25 ? 10.35 : 13.4, tall = 10.7, mid = 0.7;
    const far = Math.max(wide / 2 / (t * asp), tall / 2 / t); const yaw = lean.x * 0.42, pit = 0.05 + lean.y * 0.2;
    const c = [0, mid, -0.6]; const e0 = [c[0] + Math.sin(yaw) * Math.cos(pit) * far, c[1] + Math.sin(pit) * far, c[2] + Math.cos(yaw) * Math.cos(pit) * far];
    const R = ROOMS[diveRoom]; const rc = [(R.x0 + R.x1) / 2, (R.y0 + R.y1) / 2, -2.2]; const k = Math.max((R.x1 - R.x0) * 0.42 / (t * asp), (R.y1 - R.y0) * 0.42 / t); const e1 = [rc[0], rc[1], k * 0.62 - 1.4]; const d = dive;
    eye = e0.map((v, i) => mix(v, e1[i], d)); const at = c.map((v, i) => mix(v, rc[i], Math.min(1, d * 1.15)));
    vp = mul(lens(FOV, asp, 0.4, 90), look(eye, at));
  }
  const px = (p) => { const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15]; return [((vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w * 0.5 + 0.5) * W, (0.5 - (vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w * 0.5) * H]; };

  // ---------------- the plates with names, and the name tags
  let plateKey = '';
  function plates() {
    const key = [W, H, lean.x.toFixed(3), lean.y.toFixed(3), dive.toFixed(3)].join(); if (key !== plateKey) { plateKey = key;
      rooms.forEach((r, i) => { if (!r.on) return; const a = px([r.x0 - (r.x0 < -1 ? 0.2 : 0), r.y1, 0.02]), b = px([r.x1 + (r.x1 > 1 ? 0.2 : 0), r.y0 - 0.5, 0.02]), f = px([r.x0, r.y0, 0.02]); const d = doors[i]; Object.assign(d.style, { left: `${a[0].toFixed(1)}px`, top: `${a[1].toFixed(1)}px`, width: `${(b[0] - a[0]).toFixed(1)}px`, height: `${(b[1] - a[1]).toFixed(1)}px` }); d.style.setProperty('--slab', `${(b[1] - f[1]).toFixed(1)}px`); });
      const m = px([5.36, 0.85, -0.5]); post.style.transform = `translate(${(m[0] - 22).toFixed(1)}px, ${(m[1] - 22).toFixed(1)}px)`; post.style.visibility = m[0] > W - 14 ? 'hidden' : ''; }
    for (const [id, f] of figures) { const t = tags.get(id); if (!t) continue; const p = px([f.x, f.y + 1.42, f.z]); t.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`; t.style.opacity = dive > 0.05 ? 0 : f.k; }
  }
  // ---------------- people: a place for each in every room; they fade in and out
  const figures = new Map(); // id -> where, colour, how much of it is there
  const SPOTS = { videos: [[-3.65, 0.22, -0.92], [-2.85, 0.22, -0.92], [-2.05, 0.22, -0.92], [-1.25, 0.22, -0.92]], music: [[2.1, 0.03, -1.4], [1.45, 0.03, -1.9], [2.6, 0.03, -2.1], [1.2, 0.03, -1.1]], vault: [[1.0, -3.25, -0.7], [4.2, -3.25, -0.5], [0.9, -3.25, -1.9], [4.2, -3.25, -2.2]], out: [[5.95, -0.1, -0.5], [-5.4, -0.1, -0.45], [6.5, -0.1, -0.8], [-6.0, -0.1, -0.5]] };
  const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const hsl = (h, s, l) => [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) ** 2.2; });
  function seat() {
    const used = {}; const now = new Set();
    for (const p of S.people.slice(0, 12)) { const where = SPOTS[p.room] ? p.room : 'out'; const n = used[where] = (used[where] || 0) + 1; const s = SPOTS[where][n - 1]; if (!s) continue; now.add(p.id); const f = figures.get(p.id);
      if (f && f.where === where && !f.gone) { [f.x, f.y, f.z] = s; continue; }
      figures.set(p.id, { x: s[0], y: s[1], z: s[2], where, room: { videos: CINEMA, music: MUSIC, vault: VAULT, out: OUT }[where], c: hsl(hueOf(p.id), 0.5, 0.55), k: 0 });
      if (!tags.has(p.id)) { const t = document.createElement('span'); t.className = 'hs-tag'; host.append(t); tags.set(p.id, t); } tags.get(p.id).textContent = String(p.name || '').split(' ')[0].slice(0, 14); }
    for (const [id, f] of figures) if (!now.has(id)) f.gone = true;
  }

  // ---------------- drawing
  const bind = (m) => { ['p', 'n', 'c', 'b'].forEach((k, i) => { const at = A.a(k); gl.bindBuffer(gl.ARRAY_BUFFER, m.v[i]); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, i < 2 ? 3 : 4, gl.FLOAT, false, 0, 0); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); };
  const put = (m, room, at, size = 1, axis = [0, 1, 0], turn = 0, tint = [0, 0, 0, 0]) => { bind(m); const u = A.u; gl.uniform1f(u.room, room); gl.uniform4f(u.at, ...at, size); gl.uniform4f(u.spin, ...axis, turn); gl.uniform4f(u.tint, ...tint); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); };
  let last = 0, spin = 0, turn = 0, box = 0;
  function frame(ms) {
    raf = 0; if (!alive || !shown || !ready || lost || document.hidden) { last = 0; return; }
    const t = ms / 1000; const dt = last ? Math.min(0.1, (ms - last) / 1000) : 0.016; last = ms; if (!born) born = ms;
    // towards where things should be
    let busy = false; const to = aim(); const age = (ms - born) / 1000;
    lev.forEach((l, r) => l.forEach((v, i) => { const start = calm ? 0 : [0.5, 0.75, 1.0, 0.85, 0.3, 0][r]; const want = age < start ? 0 : to[r][i]; const n = calm ? want : v + (want - v) * Math.min(1, dt * 4.5); if (Math.abs(want - n) > 0.004) busy = true; else l[i] = want; if (Math.abs(want - n) > 0.004) l[i] = n; })); if (age < 1.2) busy = true;
    const bt = S.filmOn ? 1 : 0; beam += (bt - beam) * Math.min(1, dt * 3); if (Math.abs(bt - beam) > 0.01) busy = true;
    for (const k of ['x', 'y']) { const d = lean[`t${k}`] - lean[k]; if (Math.abs(d) > 0.0008) { lean[k] += d * Math.min(1, dt * 7); busy = true; } else lean[k] = lean[`t${k}`]; }
    if (diveAt) { const q = clamp((ms - diveAt) / (diveTo ? 620 : 760), 0, 1); dive = mix(diveFrom, diveTo, diveTo ? q * q * (3 - 2 * q) : ease(q)); if (q < 1) busy = true; else diveAt = 0; }
    for (const [id, f] of figures) { const w = f.gone ? 0 : 1; f.k += (w - f.k) * Math.min(1, dt * 5); if (Math.abs(w - f.k) > 0.01) busy = true; else { f.k = w; if (f.gone) { figures.delete(id); tags.get(id)?.remove(); tags.delete(id); } } }
    const song = !!S.music.playing; const pc = S.pc === true; if (song) spin += dt * 3.5; if (pc) turn += dt * (3 + (S.cpu || 0) * 0.14); if (S.arriving) box += dt / 5.2;
    camera(); const L = lamps(t); const day = dayNow();
    gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.useProgram(A.p); const u = A.u;
    gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform4fv(u.l0, l0); gl.uniform4fv(u.l1, l1); gl.uniform3fv(u.c0, L.c0); gl.uniform3fv(u.c1, L.c1); gl.uniform3fv(u.eye, eye);
    if (day) { gl.uniform3f(u.sky, 0.72, 0.78, 0.86); gl.uniform3f(u.ground, 0.4, 0.36, 0.3); gl.uniform1f(u.inside, 0.55); } else { gl.uniform3f(u.sky, 0.17, 0.2, 0.3); gl.uniform3f(u.ground, 0.07, 0.07, 0.1); gl.uniform1f(u.inside, 0.55); }
    put(house, -1, [0, 0, 0]);
    // the moving pieces
    put(bits.record, MUSIC, [1.7, 0.845, -2.98], 1, [0, 1, 0], -spin); put(bits.arm, MUSIC, [1.98, 0.88, -3.12], 1, [0, 1, 0], song ? -0.85 : -0.12);
    const thump = song && !calm ? Math.max(0, Math.sin(t * 9.4)) ** 6 * 0.05 : 0; for (const x of [0.53, 3.83]) put(bits.cone, MUSIC, [x, 0.38, -2.81], 1 + thump);
    const ac = accent(); const glow = lev[PC][1]; for (let i = 0; i < 2; i++) { const p = [-0.97, -2.92 + i * 0.44, -1.74]; put(bits.fan, PC, p, 1, [0, 0, 1], -turn); put(bits.halo, PC, p, 1, [0, 0, 1], 0, [...ac.map((v) => v * 3.2 * glow + 0.02), 1]); }
    for (let i = 0; i < 9; i++) { const on = pc && (calm || Math.sin(t * (2 + i * 0.7) + i * 2.1) > -0.35); put(bits.led, PC, [-4.13, -3.04 + i * 0.215, -2.43], 0.8, [0, 1, 0], 0, on ? [0.25, 2.6, 0.9, 1] : pc ? [0.02, 0.2, 0.08, 1] : [0.012, 0.012, 0.014, 1]); }
    if (S.arriving) for (let i = 0; i < 3; i++) { const q = (box + i / 3) % 1; let p, z = 0; if (q < 0.16) { const k = q / 0.16; p = [mix(4.55, 3.72, k), mix(-1.05, -1.85, k), -1.0]; z = 0.72; } else if (q < 0.26) { const k = (q - 0.16) / 0.1; p = [mix(3.72, 3.5, k), mix(-1.85, -2.87, k * k), -1.0]; z = 0.72 * (1 - k); } else p = [mix(3.5, 1.5, (q - 0.26) / 0.74), -2.87, -1.0]; put(bits.parcel, VAULT, p, q > 0.93 ? (1 - q) / 0.07 : Math.min(1, q / 0.05 + 0.2), [0, 0, 1], z); }
    for (const f of figures.values()) for (const [m, k] of [[bits.body, 1], [bits.head, 0]]) put(m, f.room, [f.x, f.y + (calm ? 0 : Math.sin(t * 1.6 + f.x * 3) * 0.008), f.z], 0.25 + f.k * 0.75, [0, 1, 0], 0, [...f.c, k]);
    if (S.mail) put(bits.flag, OUT, [5.56, 0.78, -0.42]);
    // the pictures that shine by themselves
    gl.useProgram(T.p); gl.uniformMatrix4fv(T.u.vp, false, vp); gl.uniform4f(T.u.beam, 0, 0, 0, 0); gl.uniform1f(T.u.asp, 1); gl.bindBuffer(gl.ARRAY_BUFFER, quads); const ap = T.a('p'), au = T.a('u'); for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); gl.enableVertexAttribArray(ap); gl.enableVertexAttribArray(au); gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(au, 2, gl.FLOAT, false, 20, 12);
    const wall = clamp(lev[MUSIC][0] * 0.85 + lev[MUSIC][1] * 0.25, 0.08, 1); const fl = lev[CINEMA][1];
    [['film', clamp(0.16 + fl * 0.95 * L.flick + (S.filmOn ? 0 : lev[CINEMA][0] * 0.4), 0, 1.15)], ['song', wall], ['mon1', pc ? 0.35 + lev[PC][1] * 0.8 : 1], ['mon2', pc ? 0.35 + lev[PC][1] * 0.8 : 1]].forEach(([k, v], i) => { if (!tex[k]) return; gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.uniform4f(T.u.k, 1, 1, 1, v); gl.drawArrays(gl.TRIANGLES, i * 6, 6); });
    if (beam > 0.01) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.bindBuffer(gl.ARRAY_BUFFER, beamBuf); gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(au, 2, gl.FLOAT, false, 20, 12); gl.uniform4f(T.u.beam, 0.75, 0.82, 1, 0.075 * beam * L.flick); gl.drawArrays(gl.TRIANGLES, 0, beamBuf.n); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.uniform4f(T.u.beam, 0, 0, 0, 0); }
    gl.disableVertexAttribArray(ap); gl.disableVertexAttribArray(au);
    plates();
    // full speed while the eye or a light moves; the small things go on at a slower beat, and rest after a while
    const small = (S.filmOn || song || pc || S.arriving || figures.size) && !calm && ms < awake;
    moving = busy; if (busy) raf = requestAnimationFrame(frame); else if (small) { beat = setTimeout(() => { beat = 0; if (!raf) raf = requestAnimationFrame(frame); }, S.arriving || song ? 33 : 50); } else last = 0;
  }
  let beat = 0;
  const wake = (long = true) => { if (long) awake = performance.now() + (touch ? 45_000 : 180_000); if (beat) { clearTimeout(beat); beat = 0; } if (!raf && shown && ready && alive) raf = requestAnimationFrame(frame); };

  // ---------------- size, touch
  function fit() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; W = w; H = h; dpr = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); wake(false); }
  const ro = new ResizeObserver(fit); ro.observe(host);
  let drag = null;
  const onDown = (e) => { if (e.button) return; dragged = false; drag = { x: e.clientX, y: e.clientY, lx: lean.tx, ly: lean.ty, id: e.pointerId, touch: e.pointerType !== 'mouse' }; };
  const onMove = (e) => {
    if (drag && e.pointerId === drag.id) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!dragged && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) dragged = true; if (dragged) { lean.tx = clamp(drag.lx - dx / W * 2.2, -1, 1); if (!drag.touch) lean.ty = clamp(drag.ly + dy / H * 1.6, -0.3, 1); wake(); } return; }
    if (e.pointerType === 'mouse' && !drag) { const r = host.getBoundingClientRect(); lean.tx = clamp(((e.clientX - r.left) / r.width - 0.5) * 0.7, -0.4, 0.4); lean.ty = clamp((0.5 - (e.clientY - r.top) / r.height) * 0.5, -0.2, 0.3); wake(); }
  };
  const onUp = () => { if (drag && dragged) { lean.tx *= 0.25; lean.ty *= 0.25; setTimeout(() => { dragged = false; }, 60); } drag = null; wake(); };
  const onLeave = (e) => { if (e.pointerType === 'mouse' && !drag) { lean.tx = lean.ty = 0; wake(); } };
  host.addEventListener('pointerdown', onDown); addEventListener('pointermove', onMove, { passive: true }); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp); host.addEventListener('pointerleave', onLeave);
  const onSeen = () => { if (!document.hidden) { last = 0; wake(); } }; document.addEventListener('visibilitychange', onSeen);
  const lightWatch = new MutationObserver(() => { picNow.song === '' && (picNow = { ...picNow, song: null }); screens0(); wake(); }); lightWatch.observe(root, { attributes: true, attributeFilter: ['data-light'] });
  const screens0 = () => { if (ready && !lost) screens(); };
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  cv.addEventListener('webglcontextrestored', () => { lost = false; house = null; start(); });

  // ---------------- into a room, and back out
  let leaving = false;
  function enter(r) {
    if (leaving) return; if (calm || !ready || lost) return o.open(r.view);
    leaving = true; diveRoom = r.i; diveFrom = dive; diveTo = 1; diveAt = performance.now(); over = -1; host.classList.add('hs-in'); wake();
    const veil = document.createElement('div'); veil.className = 'hs-veil'; document.body.append(veil); veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 230, delay: 380, easing: 'ease-in', fill: 'both' });
    setTimeout(() => { leaving = false; o.open(r.view); const a = veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-out', fill: 'both' }); a.onfinish = a.oncancel = () => veil.remove(); }, 620);
  }

  // ---------------- begin
  const boxesFor = () => (S.fill === null ? 9 : clamp(Math.round(S.fill * SHELVES * SLOTS), 1, SHELVES * SLOTS)); let builtWith = -1, building = 0;
  async function start() {
    const my = ++building; const n = boxesFor(); const g = build({ boxes: n, accent: accent() }); builtWith = n;
    if (g.n > 65535) throw new Error('too many corners'); if (!(await bake(g, () => alive && my === building)) || lost) return;
    if (!house) setUp(); else free(house); house = upload(g); ready = true; host.classList.add('hs-ready'); paint(); wake();
  }
  function paint() {
    if (!ready || lost) return;
    picture('film', S.film.pic, 512, 242); picture('song', S.music.cover, 256, 256); screens(); seat();
    const say = { videos: S.pc === false ? 'PC asleep' : S.filmOn ? 'A film is on' : S.film.title ? `Carry on: ${S.film.title}` : '', music: S.music.title ? `${S.music.playing ? '' : 'Paused: '}${S.music.title}` : '', control: S.pc === null ? '' : S.pc ? `CPU ${Math.round(S.cpu || 0)}%` : 'Asleep', vault: S.arriving ? 'Something is arriving' : S.fillText || '' };
    rooms.forEach((r, i) => { doors[i].querySelector('i').textContent = say[r.view]; doors[i].setAttribute('aria-label', `${r.name}${say[r.view] ? `, ${say[r.view]}` : ''}`); });
    post.hidden = !S.mail; post.setAttribute('aria-label', `Mail, ${S.mail} not read`); post.title = `${S.mail} not read`;
  }
  start().catch((e) => { console.error('house:', e.message); o.failed?.(); });
  return {
    set(next) { S = { ...S, ...next }; if (ready && boxesFor() !== builtWith) start().catch(() => {}); paint(); wake(false); },
    show(on) { if (on === shown) return; shown = on; if (on) { host.classList.remove('hs-in'); if (diveTo) { dive = 1; diveFrom = 1; diveTo = 0; diveAt = calm ? 0 : performance.now() + 60; if (calm) dive = 0; } last = 0; fit(); wake(); } else { cancelAnimationFrame(raf); raf = 0; clearTimeout(beat); beat = 0; } },
    info: () => ({ ready, moving, raf: !!raf, beat: !!beat, W, H, corners: house?.n, people: figures.size, dive }),
    end() { alive = false; building++; cancelAnimationFrame(raf); clearTimeout(beat); ro.disconnect(); lightWatch.disconnect(); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp); document.removeEventListener('visibilitychange', onSeen); host.removeEventListener('pointerdown', onDown); host.removeEventListener('pointerleave', onLeave); gl.getExtension('WEBGL_lose_context')?.loseContext(); host.innerHTML = ''; host.classList.remove('hs', 'hs-ready', 'hs-in'); },
  };
}
