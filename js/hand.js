// Handwriting (20 Dec 2026
// ). Home › Handwriting, owner only, loaded the first time it is opened.
// The owner types; the words are drawn in the owner's own hand (the Ibad Hand font the Horizon homepage uses) on A4 pages or as a
// see-through note, and saved as a picture or a PDF. Everything is made in the browser; nothing is sent anywhere.
// The draft is kept on this device (lair.hand) and forgotten on Lock.
let D;
const KEY = 'lair.hand';
const INKS = [['#15171c', 'Black'], ['#1d3a8a', 'Navy'], ['#1d4ed8', 'Blue'], ['#b3261e', 'Red'], ['#166534', 'Green']];
const PAPERS = [['plain', 'Plain'], ['lined', 'Lined'], ['none', 'No paper']];
const PW = 1240, PH = 1754, DPI = 150, MARGIN = 118, MAX_PAGES = 20; // an A4 page at 150 dots an inch
let st = { text: '', size: 22, ink: INKS[0][0], paper: 'plain', wob: true };
let fontReady = null; let pages = []; let timer = 0; let built = false;

export function init(deps) { D = deps; const kept = D.store.get(KEY); if (kept && typeof kept === 'object') st = { ...st, ...kept, text: String(kept.text || '') }; }

function loadFont() {
  fontReady ||= (async () => {
    if (document.fonts.check('20px "Ibad Hand"')) return true;
    const f = new FontFace('Ibad Hand', 'url(/fonts/ibad-hand.woff2?v=2) format("woff2")');
    await f.load(); document.fonts.add(f); return true;
  })();
  fontReady.catch(() => { fontReady = null; });
  return fontReady;
}

// Natural wobble (20 Dec 2026): every letter gets a tiny tilt, size and height of its own and each line a
// slight slope, worked out from where it sits (line, place, letter), so nothing shimmers while the owner types.
function rnd(a) { a = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); a ^= a >>> 13; a = Math.imul(a, 0xc2b2ae35); a ^= a >>> 16; return (a >>> 0) / 4294967296 - 0.5; }
function write(cx, s, x, y, px, n) {
  if (!st.wob) { cx.fillText(s, x, y); return; }
  cx.save(); cx.translate(x + rnd(n * 13 + 5) * px * 0.12, y + rnd(n * 13 + 6) * px * 0.04); cx.rotate(rnd(n * 13 + 7) * 0.008);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]; if (ch === ' ') continue;
    const k = (n + 1) * 1000003 + i * 97 + ch.charCodeAt(0) * 7, z = 1 + rnd(k + 3) * 0.07;
    cx.save(); cx.translate(cx.measureText(s.slice(0, i)).width + rnd(k) * px * 0.02, rnd(k + 1) * px * 0.05);
    cx.rotate(rnd(k + 2) * 0.08); cx.scale(z, z); cx.fillText(ch, 0, 0); cx.restore();
  }
  cx.restore();
}
const fontOf = (px) => `${px}px "Ibad Hand", "Segoe Script", cursive`;
// the words broken into lines that fit `width`; a word longer than a line is broken by letters
function wrap(cx, text, width) {
  const out = [];
  for (const para of String(text).replace(/\r/g, '').split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (cx.measureText(line + word).width <= width) { line += word; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; }
      if (/^\s+$/.test(word)) continue;
      let w = word;
      while (cx.measureText(w).width > width && w.length > 1) { let n = w.length - 1; while (n > 1 && cx.measureText(w.slice(0, n)).width > width) n--; out.push(w.slice(0, n)); w = w.slice(n); }
      line = w;
    }
    out.push(line.trimEnd());
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

function render() {
  const px = Math.round(st.size * DPI / 72), lh = Math.round(px * 1.5);
  const probe = document.createElement('canvas').getContext('2d'); probe.font = fontOf(px);
  const lines = wrap(probe, st.text, PW - MARGIN * 2);
  pages = [];
  if (st.paper === 'none') { // a note: only as big as the words, see-through around them
    if (!lines.length) return;
    const pad = Math.round(px * 0.6), w = Math.ceil(Math.max(...lines.map(l => probe.measureText(l).width), px)) + pad * 2;
    const cv = document.createElement('canvas'); cv.width = Math.min(PW, w); cv.height = Math.min(PH * 3, lines.length * lh + pad * 2);
    const cx = cv.getContext('2d'); cx.font = fontOf(px); cx.fillStyle = st.ink; cx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => write(cx, l, pad, pad + px + i * lh, px, i));
    pages.push(cv); return;
  }
  const per = Math.max(1, Math.floor((PH - MARGIN * 2) / lh));
  const count = Math.min(MAX_PAGES, Math.max(1, Math.ceil(lines.length / per)));
  for (let p = 0; p < count; p++) {
    const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
    const cx = cv.getContext('2d'); cx.fillStyle = '#fffdf8'; cx.fillRect(0, 0, PW, PH);
    if (st.paper === 'lined') {
      cx.strokeStyle = 'rgba(60, 100, 170, .28)'; cx.lineWidth = 1.5; cx.beginPath();
      for (let i = 0; i < per; i++) { const y = MARGIN + px + i * lh + Math.round(px * 0.18) + 0.5; cx.moveTo(MARGIN * 0.6, y); cx.lineTo(PW - MARGIN * 0.6, y); }
      cx.stroke();
      cx.strokeStyle = 'rgba(200, 60, 60, .3)'; cx.beginPath(); cx.moveTo(MARGIN - 22.5, 0); cx.lineTo(MARGIN - 22.5, PH); cx.stroke();
    }
    cx.font = fontOf(px); cx.fillStyle = st.ink; cx.textBaseline = 'alphabetic';
    lines.slice(p * per, (p + 1) * per).forEach((l, i) => write(cx, l, MARGIN, MARGIN + px + i * lh, px, p * per + i));
    pages.push(cv);
  }
  pages.cut = lines.length > per * MAX_PAGES;
}

function paint() {
  const box = D.$('hw-pages'); if (!box) return;
  render();
  box.classList.toggle('hw-note', st.paper === 'none');
  box.replaceChildren(...pages.map((cv, i) => { cv.className = 'hw-page'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', pages.length > 1 ? `Page ${i + 1} in your handwriting` : 'Your words in your handwriting'); return cv; }));
  if (!pages.length) box.innerHTML = '<p class="soft hw-empty">Type something and it shows here in your handwriting.</p>';
  D.$('hw-count').textContent = !pages.length ? '' : st.paper === 'none' ? 'A note, see-through around the words' : `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}${pages.cut ? ' (the rest does not fit: 20 pages at most)' : ''}`;
  for (const id of ['hw-png', 'hw-pdf', 'hw-copy']) { const b = D.$(id); if (b) b.disabled = !pages.length; }
  const cp = D.$('hw-copy'); if (cp) cp.hidden = !(navigator.clipboard && window.ClipboardItem) || pages.length > 1;
}
const later = () => { clearTimeout(timer); timer = setTimeout(() => { D.store.set(KEY, st); paint(); }, 160); };

const blobOf = (cv, type, q) => new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('The picture could not be made.'))), type, q));
const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`; };
// to the device: the phone's own share sheet (Save Image, Files), a plain download on computers
async function give(files) {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); await new Promise(r => setTimeout(r, 250)); }
}
async function savePng() {
  const name = `Handwriting ${stamp()}`; const files = [];
  for (let i = 0; i < pages.length; i++) files.push(new File([await blobOf(pages[i], 'image/png')], `${name}${pages.length > 1 ? ` - page ${i + 1}` : ''}.png`, { type: 'image/png' }));
  await give(files);
}
// A small PDF written by hand: each A4 page is one JPEG picture of the writing. A note becomes a page of its own size.
async function pdfBlob() {
  const enc = new TextEncoder(); const parts = []; const offs = []; let at = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); at += b.length; };
  const obj = (n, body, bin) => { offs[n] = at; put(`${n} 0 obj\n${body}\n`); if (bin) { put('stream\n'); put(bin); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  const n = pages.length; const kids = [];
  for (let i = 0; i < n; i++) {
    let cv = pages[i];
    if (st.paper === 'none') { const w = document.createElement('canvas'); w.width = cv.width; w.height = cv.height; const c = w.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w.width, w.height); c.drawImage(cv, 0, 0); cv = w; }
    const jpg = new Uint8Array(await (await blobOf(cv, 'image/jpeg', 0.92)).arrayBuffer());
    const wPt = (cv.width * 72 / DPI).toFixed(2), hPt = (cv.height * 72 / DPI).toFixed(2);
    const page = 3 + i * 3, cont = page + 1, img = page + 2; kids.push(`${page} 0 R`);
    const draw = enc.encode(`q ${wPt} 0 0 ${hPt} 0 0 cm /Im0 Do Q`);
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${cont} 0 R >>`);
    obj(cont, `<< /Length ${draw.length} >>`, draw);
    obj(img, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  }
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`);
  const total = 3 + n * 3; const xref = at;
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) put(`${String(offs[i]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
async function busy(btn, job) {
  if (!pages.length) return;
  btn.disabled = true;
  try { await job(); } catch (e) { D.showToast(e.message || 'Could not make it.', 'error'); }
  btn.disabled = !pages.length;
}

function build() {
  const body = D.$('hw-body'); const { esc, icon } = D;
  body.innerHTML = `<div class="hw-side">
      <div class="card hw-card">
        <label class="hw-label" for="hw-text">Type here</label>
        <textarea id="hw-text" rows="7" spellcheck="true" placeholder="Dear…">${esc(st.text)}</textarea>
        <div class="hw-row"><span class="hw-label">Size</span><input type="range" id="hw-size" min="12" max="60" step="1" value="${st.size}" style="--p:${((st.size - 12) / 48) * 100}%" aria-label="Size of the writing"><span class="hw-num" id="hw-size-n">${st.size} pt</span></div>
        <div class="hw-row"><span class="hw-label">Ink</span><div class="hw-inks" id="hw-inks" role="group" aria-label="Ink colour">${INKS.map(([c, n]) => `<button type="button" class="hw-ink${c === st.ink ? ' on' : ''}" data-ink="${c}" title="${n}" aria-label="${n}" aria-pressed="${c === st.ink}" style="--c:${c}"></button>`).join('')}</div></div>
        <div class="hw-row"><span class="hw-label">Paper</span><div class="chips" id="hw-papers" role="group" aria-label="Paper">${PAPERS.map(([k, n]) => `<button type="button" class="pill-btn${k === st.paper ? ' on' : ''}" data-paper="${k}">${n}</button>`).join('')}</div></div>
        <label class="hw-row hw-tick"><input type="checkbox" id="hw-wob"${st.wob ? ' checked' : ''}> <span>Natural: no two letters quite the same</span></label>
      </div>
      <div class="hw-actions">
        <button class="btn btn-primary" id="hw-png">${icon('image')}Save as a picture</button>
        <button class="btn" id="hw-pdf">${icon('doc')}Save as a PDF</button>
        <button class="btn" id="hw-copy" hidden>${icon('clip')}Copy</button>
        <button class="btn danger-text" id="hw-clear">Clear</button>
      </div>
      <p class="soft hw-note-line">Only you see this. Made on this device; nothing is sent anywhere.</p>
    </div>
    <div class="hw-main"><div class="hw-count soft" id="hw-count" aria-live="polite"></div><div class="hw-pages" id="hw-pages"></div></div>`;
  const text = D.$('hw-text');
  text.addEventListener('input', () => { st.text = text.value; later(); });
  D.$('hw-size').addEventListener('input', (e) => { st.size = Number(e.target.value); D.$('hw-size-n').textContent = `${st.size} pt`; later(); });
  D.$('hw-inks').addEventListener('click', (e) => { const b = e.target.closest('[data-ink]'); if (!b) return; st.ink = b.dataset.ink; body.querySelectorAll('[data-ink]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); later(); });
  D.$('hw-papers').addEventListener('click', (e) => { const b = e.target.closest('[data-paper]'); if (!b) return; st.paper = b.dataset.paper; body.querySelectorAll('[data-paper]').forEach(x => x.classList.toggle('on', x === b)); later(); });
  D.$('hw-wob').addEventListener('change', (e) => { st.wob = e.target.checked; later(); });
  D.$('hw-png').addEventListener('click', (e) => busy(e.currentTarget, savePng));
  D.$('hw-pdf').addEventListener('click', (e) => busy(e.currentTarget, async () => give([new File([await pdfBlob()], `Handwriting ${stamp()}.pdf`, { type: 'application/pdf' })])));
  D.$('hw-copy').addEventListener('click', (e) => busy(e.currentTarget, async () => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobOf(pages[0], 'image/png') })]); D.showToast('Copied. Paste it into a chat or a document.', 'success'); }));
  D.$('hw-clear').addEventListener('click', async () => {
    if (st.text.trim() && !(await D.showConfirm('Clear what you typed?', 'The words are removed from this device.', 'Clear'))) return;
    st.text = ''; text.value = ''; D.store.set(KEY, st); paint(); text.focus();
  });
  built = true;
}

export function show() {
  if (!built) build();
  loadFont().then(paint, () => { paint(); D.showToast('Your handwriting could not be loaded. Check your connection.', 'error'); });
}
