// The form visitors write to the owner with (28 Dec 2026), in both looks of the homepage. What is sent goes to the
// site's helper (POST /public/reach) and arrives in The Lair › Mail like any other e-mail, files too. Each look brings
// its own styles for these classes. Half-written words and picked files stay while the page is open, also when the
// window is closed; the words also survive a reload.
const TO = ['me', 'ibadhasan.com'].join('@');
const MAX = 10_000_000, MANY = 6, WORDS = 5000, DRAFT = 'os.reach';
const PROGRAM = /\.(exe|msi|msix|appx|bat|cmd|com|scr|pif|cpl|ps1|psm1|vbs|vbe|js|jse|mjs|wsf|wsh|hta|lnk|url|reg|jar|dll|sys|inf|iso|img|vhdx?|apk|dmg|pkg|sh|chm|scf)$/i;
const ADDRESS = /^[^\s@<>"(),:;\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
const size = (n) => (n < 1000 ? `${n} B` : n < 950_000 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);

let draft = { name: '', email: '', msg: '' }; let kept = false;
try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); if (d) { for (const k of Object.keys(draft)) draft[k] = String(d[k] || ''); kept = !!draft.msg; } } catch (e) {}
let files = []; let once = newId(); let busy = null; const begun = Date.now(); let sent = false; let seen = false; let told = ['', '']; let host = null;
const keepDraft = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify(draft)); } catch (e) {} };

const $ = (sel) => host?.querySelector(sel);
const say = (text = '', kind = '') => { told = [text, kind]; const n = $('.rc-note'); if (n) { n.textContent = text; n.dataset.kind = kind; } };
const fileList = () => files.map((f, i) => `<li><span>${esc(f.name)}</span><small>${size(f.size)}</small><button type="button" data-drop="${i}" aria-label="Take out ${esc(f.name)}"${busy ? ' disabled' : ''}>×</button></li>`).join('');

function paint() {
  if (!host) return;
  if (sent) {
    seen = host.isConnected;
    host.innerHTML = '<div class="rc-done" tabindex="-1"><h4>Sent. Thank you.</h4><p>It is with me now. If you left your e-mail address, I will write back there.</p><button type="button" class="rc-again">Write another</button></div>';
    return;
  }
  host.innerHTML = `<form class="reach" novalidate>
    <p class="rc-lead">Write to me, or send me something: a photo, a file, a link. It comes straight to me.</p>
    <div class="rc-two">
      <label><span>Your name</span><input name="name" type="text" maxlength="80" autocomplete="name" value="${esc(draft.name)}"></label>
      <label><span>Your e-mail <i>if you want an answer</i></span><input name="email" type="email" inputmode="email" maxlength="200" autocomplete="email" autocapitalize="off" spellcheck="false" value="${esc(draft.email)}"></label>
    </div>
    <label><span>Message</span><textarea name="msg" rows="5" maxlength="${WORDS}">${esc(draft.msg)}</textarea></label>
    <ul class="rc-files"${files.length ? '' : ' hidden'}>${fileList()}</ul>
    <label class="rc-trap" aria-hidden="true">Leave this empty<input name="website" type="text" tabindex="-1" autocomplete="off"></label>
    <div class="rc-foot"><button type="button" class="rc-add">Add files</button><input type="file" class="rc-pick" multiple hidden><button type="submit" class="rc-send">Send</button></div>
    <p class="rc-note" role="status" aria-live="polite" data-kind="${told[1]}">${esc(told[0])}</p>
    <p class="rc-mail"><span>Or write to <a href="mailto:${TO}">${TO}</a></span><button type="button" class="rc-copy">Copy</button></p>
  </form>`;
  lock();
}
function lock(text) { // while it is going, nothing in the form can change
  const f = $('form'); if (!f) return;
  for (const el of f.querySelectorAll('input, textarea, .rc-add, .rc-send, [data-drop]')) el.disabled = !!busy;
  $('.rc-send').textContent = busy ? text || 'Sending…' : 'Send';
}
function repaintFiles() { const l = $('.rc-files'); if (!l) return; l.innerHTML = fileList(); l.hidden = !files.length; }
function add(list) {
  if (busy || sent) return;
  let why = '';
  for (const f of list) {
    if (files.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) continue;
    if (!f.size) why = `“${f.name}” is empty, or a folder. Folders cannot be sent.`;
    else if (PROGRAM.test(f.name)) why = `“${f.name}” is a program. Those cannot be sent here.`;
    else if (files.length >= MANY) why = `${MANY} files at most.`;
    else if (files.reduce((n, x) => n + x.size, f.size) > MAX) why = `“${f.name}” does not fit: 10 MB at most, together. For something bigger, put a link in the message.`;
    else { files.push(f); once = newId(); }
  }
  repaintFiles(); say(why, why ? 'bad' : '');
}
// a file as base64 in lines, the way e-mail carries it
const inLines = (file) => new Promise((done, fail) => {
  const r = new FileReader(); r.onerror = () => fail(new Error(`“${file.name}” could not be read. Take it out and add it again.`));
  r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1).replace(/.{76}(?=.)/g, '$&\r\n')); r.readAsDataURL(file);
});
function post(url, body) {
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.timeout = 180_000;
    x.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 400_000) lock(e.loaded < e.total ? `Sending ${Math.floor((e.loaded / e.total) * 100)}%` : 'Sending…'); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch (e) {} if (x.status === 200 && d.ok) done(); else fail(new Error(x.status < 500 || x.status === 507 ? d.error || 'It did not go. Please try again.' : 'Something went wrong on my side. Your words are still here: try again in a moment.')); };
    x.onerror = x.ontimeout = () => fail(new Error('It did not go. Check your internet connection and press Send again. Your words are still here.'));
    x.send(body);
  });
}
async function send(edge) {
  if (busy) return;
  const msg = draft.msg.trim(), email = draft.email.trim(), trap = $('[name="website"]').value;
  if (!msg && !files.length) { say('Write a message first, or add a file.', 'bad'); $('[name="msg"]').focus(); return; }
  if (email && !ADDRESS.test(email)) { say('That e-mail address does not look right.', 'bad'); $('[name="email"]').focus(); return; }
  busy = true; say(); lock(files.length ? 'Reading…' : '');
  try {
    const body = new FormData();
    for (const [k, v] of Object.entries({ name: draft.name.trim(), email, msg, website: trap, once, took: kept ? 60_000 : Date.now() - begun })) body.append(k, v);
    for (const f of files) body.append('file', new Blob([await inLines(f)], { type: f.type || 'application/octet-stream' }), f.name);
    lock(); await post(`${edge}/public/reach`, body);
    busy = null; sent = true; draft = { ...draft, msg: '' }; files = []; once = newId(); kept = false; told = ['', '']; keepDraft();
    paint(); $('.rc-done')?.focus({ preventScroll: true }); $('.rc-done')?.scrollIntoView({ block: 'nearest' });
  } catch (e) { busy = null; lock(); repaintFiles(); say(e.message, 'bad'); $('.rc-note')?.scrollIntoView({ block: 'nearest' }); }
}
async function copy(b) {
  try { await navigator.clipboard.writeText(TO); b.textContent = 'Copied'; } catch (e) {
    const r = document.createRange(); r.selectNodeContents($('.rc-mail a')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected';
  }
  setTimeout(() => { b.textContent = 'Copy'; }, 1800);
}

export function mount(el, edge) {
  host = el; if (sent && seen) sent = false; // opened again: a new message (or the thank-you, if it went while the window was closed)
  paint();
  el.addEventListener('input', (e) => { const k = e.target.name; if (k in draft) { draft[k] = e.target.value; once = newId(); keepDraft(); if (told[0]) say(); } });
  el.addEventListener('change', (e) => { if (e.target.matches('.rc-pick')) { add([...e.target.files]); e.target.value = ''; } });
  el.addEventListener('submit', (e) => { e.preventDefault(); send(edge); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('.rc-add')) $('.rc-pick').click();
    else if (b.matches('.rc-copy')) copy(b);
    else if (b.matches('.rc-again')) { sent = false; paint(); $('[name="msg"]').focus(); }
    else if (b.dataset.drop) { files.splice(Number(b.dataset.drop), 1); once = newId(); repaintFiles(); say(); $('.rc-add').focus(); }
  });
  // files dropped on the form, or a picture pasted into it
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  el.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); $('form')?.classList.add('over'); } });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) $('form')?.classList.remove('over'); });
  el.addEventListener('drop', (e) => { if (hasFiles(e)) { e.preventDefault(); $('form')?.classList.remove('over'); add([...e.dataTransfer.files]); } });
  el.addEventListener('paste', (e) => { const l = [...(e.clipboardData?.files || [])]; if (l.length && !e.clipboardData.types.includes('text/plain')) { e.preventDefault(); add(l); } });
}
