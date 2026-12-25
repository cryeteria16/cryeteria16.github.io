// Old DOS games for the Games room (js/games.js), loaded with the first one. A game is a .zip of the folder it lives in.
// DOSBox runs it (the "emulators" package of js-dos, open source, from jsDelivr at a fixed version; sw.js keeps it).
//   list(blob)            what is in a .zip: [{ name, size, ... }], read from its own contents table
//   unpack(blob, entry)   one file out of it
//   starters(list)        the programs that could start it, the likeliest first
//   launch({ canvas, zip, save, run })   -> the same few handles the console player has (pressDown, pause, saveSRAM...)
// What a game writes to its disk is its save: every changed file, as a small .zip laid over the game the next time.
const FROM = 'https://cdn.jsdelivr.net/npm/emulators@8.5.3/dist/';

// ---------- reading a .zip ----------
export async function list(blob) {
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 66_000)).arrayBuffer());
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This .zip could not be read.');
  const size = tail.getUint32(e + 12, true); const start = tail.getUint32(e + 16, true);
  const raw = await blob.slice(start, start + size).arrayBuffer(); const v = new DataView(raw); const out = [];
  for (let i = 0; i + 46 <= raw.byteLength && v.getUint32(i, true) === 0x02014b50;) {
    const n = v.getUint16(i + 28, true); const flags = v.getUint16(i + 8, true);
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'windows-1252').decode(new Uint8Array(raw, i + 46, n)).replace(/\\/g, '/');
    if (!name.endsWith('/') && !name.startsWith('__MACOSX/')) out.push({ name, how: v.getUint16(i + 10, true), locked: !!(flags & 1), packed: v.getUint32(i + 20, true), size: v.getUint32(i + 24, true), at: v.getUint32(i + 42, true) });
    i += 46 + n + v.getUint16(i + 30, true) + v.getUint16(i + 32, true);
  }
  return out;
}
export async function unpack(blob, it) {
  if (it.locked || (it.how !== 0 && it.how !== 8)) throw new Error('This .zip is packed in a way that cannot be opened here.');
  const h = new DataView(await blob.slice(it.at, it.at + 30).arrayBuffer());
  const from = it.at + 30 + h.getUint16(26, true) + h.getUint16(28, true); const part = blob.slice(from, from + it.packed);
  return it.how === 0 ? part : new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}
const HELPERS = /^(setup|install|config|setsound|sndsetup|soundset|uninstal|dos4gw|dos32a|cwsdpmi|pkunzip|unzip|readme|order|help|catalog|uvconfig|univbe|deice)\b/i;
export function starters(all) {
  const mark = (x) => { const parts = x.name.split('/'); const file = parts.pop(); const stem = file.replace(/\.\w+$/, '').toLowerCase(); const dir = (parts.pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return (HELPERS.test(stem) ? 100 : 0) + parts.length * 10 + (dir && (dir.startsWith(stem) || stem.startsWith(dir.slice(0, 4))) ? -5 : 0) + (/\.bat$/i.test(file) ? 0 : 1); };
  return all.filter((x) => /\.(exe|com|bat)$/i.test(x.name)).sort((a, b) => mark(a) - mark(b) || b.size - a.size);
}

// ---------- the keyboard: a browser's name for a key -> DOSBox's number ----------
const CODE = { Enter: 257, NumpadEnter: 335, Escape: 256, Tab: 258, Backspace: 259, Insert: 260, Delete: 261, ArrowRight: 262, ArrowLeft: 263, ArrowDown: 264, ArrowUp: 265, PageUp: 266, PageDown: 267, Home: 268, End: 269, CapsLock: 280, Space: 32,
  ShiftLeft: 340, ShiftRight: 344, ControlLeft: 341, ControlRight: 345, AltLeft: 342, AltRight: 346, Minus: 45, Equal: 61, BracketLeft: 91, BracketRight: 93, Backslash: 92, Semicolon: 59, Quote: 39, Backquote: 96, Comma: 44, Period: 46, Slash: 47,
  NumpadDecimal: 330, NumpadDivide: 331, NumpadMultiply: 332, NumpadSubtract: 333, NumpadAdd: 334 };
for (let i = 0; i < 26; i++) CODE[`Key${String.fromCharCode(65 + i)}`] = 65 + i;
for (let i = 0; i < 10; i++) { CODE[`Digit${i}`] = 48 + i; CODE[`Numpad${i}`] = 320 + i; }
for (let i = 1; i < 13; i++) CODE[`F${i}`] = 289 + i;
const BUTTON = { up: 265, down: 264, left: 263, right: 262, ctrl: 341, alt: 342, space: 32, enter: 257, esc: 256, y: 89, n: 78, shift: 340 };
const ROWS = [['Esc:Escape', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10'], [...'1234567890'].map((d) => `${d}:Digit${d}`), [...'QWERTYUIOP'].map((c) => `${c}:Key${c}`), [...'ASDFGHJKL'].map((c) => `${c}:Key${c}`).concat('⌫:Backspace'),
  ['Shift:ShiftLeft', ...[...'ZXCVBNM'].map((c) => `${c}:Key${c}`), '.:Period', '-:Minus'], ['Tab:Tab', 'Ctrl:ControlLeft', 'Alt:AltLeft', 'Space:Space', ',:Comma', 'Enter:Enter']];

let engine = null;
function load() {
  engine ||= new Promise((yes, no) => {
    const s = document.createElement('script'); s.src = `${FROM}emulators.js`; s.onload = () => { window.emulators.pathPrefix = FROM; yes(window.emulators); }; s.onerror = () => no(new TypeError('no engine')); document.head.append(s);
  });
  engine.catch(() => { engine = null; });
  return engine;
}
// the sound: DOSBox hands over short runs of it; they are played one after another, never more than a third of a second behind
function speaker(rate) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)(); const out = ctx.createGain(); out.connect(ctx.destination); let next = 0;
  const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, wake, true);
  wake();
  return {
    push(run) {
      if (!run.length || ctx.state !== 'running') return;
      const t = ctx.currentTime; if (next < t + 0.01) next = t + 0.06; if (next > t + 0.35) return;
      const b = ctx.createBuffer(1, run.length, rate); b.getChannelData(0).set(run); const s = ctx.createBufferSource(); s.buffer = b; s.connect(out); s.start(next); next += b.duration;
    },
    quiet(on) { out.gain.value = on ? 0 : 1; },
    close() { for (const ev of ['pointerdown', 'keydown']) removeEventListener(ev, wake, true); ctx.close().catch(() => {}); },
  };
}
const short = (part) => /^[^\s.]{1,8}(\.[^\s.]{1,3})?$/.test(part);
function confFor(run) {
  const parts = run.split('/'); const file = parts.pop();
  // a folder with a long name is made drive C itself: DOS could not say its name
  const plain = parts.every(short); const go = plain ? ['mount c .', 'c:', ...parts.map((x) => `cd ${x}`)] : [`mount c "./${parts.join('/')}"`, 'c:'];
  const stem = short(file) ? file : `${file.replace(/\.\w+$/, '').replace(/[\s.]/g, '').slice(0, 6)}~1${/\.\w+$/.exec(file)[0]}`;
  return ['[dosbox]', 'machine=svga_s3', 'memsize=16', '[cpu]', 'core=auto', 'cputype=auto', 'cycles=auto', '[mixer]', 'nosound=false', 'rate=44100', '[sblaster]', 'sbtype=sb16', 'oplmode=auto', '[dos]', 'xms=true', 'ems=true', 'umb=true', '[autoexec]', '@echo off', ...go, `${/\.bat$/i.test(file) ? 'call ' : ''}${stem}`, ''].join('\n');
}
export async function launch({ canvas, zip, save, run }) {
  const em = await load(); const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
  const init = [...(run ? [{ dosboxConf: confFor(run), jsdosConf: { version: '8.5.3' } }] : []), await bytes(zip), ...(save ? [await bytes(save)] : [])];
  const ci = await em.dosboxWorker(init);
  const g = canvas.getContext('2d', { alpha: false }); let pic = null; let gone = false; const sound = speaker(ci.soundFrequency() || 44100);
  const size = (w, h) => { canvas.width = w; canvas.height = h; pic = g.createImageData(w, h); pic.data.fill(255); };
  size(ci.width() || 320, ci.height() || 200);
  ci.events().onFrameSize(size);
  ci.events().onFrame((rgb, rgba) => {
    if (gone || !pic) return; const d = pic.data;
    if (rgba) { if (rgba.length === d.length) { d.set(rgba); for (let i = 3; i < d.length; i += 4) d[i] = 255; } }
    else if (rgb && rgb.length * 4 === d.length * 3) for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { d[j] = rgb[i]; d[j + 1] = rgb[i + 1]; d[j + 2] = rgb[i + 2]; }
    g.putImageData(pic, 0, 0);
  });
  ci.events().onSoundPush((x) => sound.push(x));
  // the mouse, or a finger on the picture
  const off = []; const on = (t, ev, fn) => { t.addEventListener(ev, fn); off.push(() => t.removeEventListener(ev, fn)); };
  const spot = (e) => { const r = canvas.getBoundingClientRect(); ci.sendMouseMotion(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))); };
  on(canvas, 'pointermove', spot);
  on(canvas, 'pointerdown', (e) => { e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch {} spot(e); ci.sendMouseButton(e.button === 2 ? 1 : 0, true); });
  on(canvas, 'pointerup', (e) => ci.sendMouseButton(e.button === 2 ? 1 : 0, false));
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  const down = new Set(); const send = (n, yes) => { if (yes === down.has(n)) return; if (yes) down.add(n); else down.delete(n); ci.sendKeyEvent(n, yes); };
  let quiet = false; let board = null;
  return {
    pressDown: (b) => { const n = BUTTON[b]; if (n) send(n, true); }, pressUp: (b) => { const n = BUTTON[b]; if (n) send(n, false); },
    key(code, yes) { if (!code) { for (const n of [...down]) send(n, false); return true; } const n = CODE[code]; if (!n) return false; send(n, yes); return true; },
    // the whole keyboard, on the glass
    keyboard(el, btn) {
      if (board) { for (const n of [...down]) send(n, false); board.remove(); board = null; el.classList.remove('with-kb'); btn?.setAttribute('aria-pressed', 'false'); return; }
      board = document.createElement('div'); board.className = 'gm-kb'; board.setAttribute('role', 'group'); board.setAttribute('aria-label', 'Keyboard');
      board.innerHTML = ROWS.map((r) => `<div>${r.map((k) => { const [t, c = t] = k.split(/:(?=\w)/); return `<button type="button" data-code="${c}"${c === 'Space' ? ' class="wide"' : ''}>${t}</button>`; }).join('')}</div>`).join('');
      const up = (b) => { b.classList.remove('down'); send(CODE[b.dataset.code], false); };
      for (const b of board.querySelectorAll('button')) {
        const stays = /^(Shift|Control|Alt)/.test(b.dataset.code); // these stay down until the next key
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (stays && b.classList.contains('down')) { up(b); return; } b.classList.add('down'); send(CODE[b.dataset.code], true); });
        const end = () => { if (stays || !b.classList.contains('down')) return; setTimeout(() => { up(b); board?.querySelectorAll('.down').forEach(up); }, 60); };
        b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('pointerleave', end);
      }
      el.append(board); el.classList.add('with-kb'); btn?.setAttribute('aria-pressed', 'true');
    },
    pause: () => { ci.pause(); sound.quiet(true); }, resume: () => { ci.resume(); sound.quiet(quiet); },
    sendCommand: (c) => { if (c === 'MUTE') { quiet = !quiet; sound.quiet(quiet); } },
    resize() {},
    async saveSRAM() { const u = await ci.persist(true); return new Blob(u ? [u] : [], { type: 'application/zip' }); },
    exit() { gone = true; off.forEach((fn) => fn()); board?.remove(); sound.close(); return ci.exit().catch(() => {}); },
  };
}
