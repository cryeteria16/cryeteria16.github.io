// ibadhasan.com/share#<link>: opens a share link or a drop-box link that Ibad made in The Lair's Vault.
// The files stay on the owner's home PC; this page asks the PC for them (lair-server/shares.js). The part after
// the # never leaves this browser except to ask the PC.
(() => {
  const PC = 'https://vault.ibadhasan.com';
  const id = (() => { try { return decodeURIComponent(location.hash.slice(1)); } catch (e) { return ""; } })(); // a damaged link counts as not complete
  const box = document.getElementById('box');
  const bar = document.getElementById('bar');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const size = (n) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
  const until = (ms) => (ms ? `This link works until ${new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.` : '');
  const KEY = `share.key.${id}`;
  let key = ''; try { key = sessionStorage.getItem(KEY) || ''; } catch {}
  const q = (extra = '') => `${key ? `key=${encodeURIComponent(key)}&` : ''}${extra}`;
  const base = `${PC}/api/s/${encodeURIComponent(id)}`;

  function say(title, text, retry) {
    box.innerHTML = `<h1>${esc(title)}</h1><p class="soft">${esc(text)}</p>${retry ? '<button class="btn" id="again">Try again</button>' : ''}`;
    if (retry) document.getElementById('again').onclick = start;
  }

  async function start() {
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(id)) return say('This link is not complete', 'Check that the whole link was copied, including the part after #.');
    box.innerHTML = '<p class="soft">Opening…</p>';
    let res;
    try { res = await fetch(`${base}?${q()}`, { cache: 'no-store' }); }
    catch { return navigator.onLine === false ? say('No internet connection', 'This device is not connected to the internet. Connect it, then try again.', true) : say('Can’t reach it right now', 'These files are kept on a home computer that is asleep or offline at the moment. Try again later.', true); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.needsPassword) return askPassword();
    if (!res.ok) return say(res.status === 404 ? 'This link has run out' : res.status === 429 ? 'Too many tries' : 'This did not open', data.error || (res.status === 404 ? 'It worked for a set time only, or it was removed. Ask for a new link.' : res.status === 429 ? 'Wait a few minutes, then try again.' : 'The home computer these files are on answered, but could not open the link just now. Try again in a minute.'), res.status >= 500 || res.status === 429);
    if (data.kind === 'file') showFile(data);
    else if (data.kind === 'pics') showPics(data);
    else if (data.kind === 'folder') showFolder(data);
    else showDrop(data);
  }

  function askPassword(wrong) {
    bar.textContent = 'Password needed';
    box.innerHTML = `<h1>This link has a password</h1><p class="soft">Ask the person who sent it.</p>
      <form id="pf"><input type="password" id="pw" autocomplete="off" aria-label="Password" placeholder="Password" required>${wrong ? `<p class="bad">${esc(wrong)}</p>` : ''}<button class="btn primary block">Open</button></form>`;
    const pw = document.getElementById('pw'); pw.focus();
    document.getElementById('pf').onsubmit = async (e) => {
      e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true;
      try {
        const r = await fetch(`${base}/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw.value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return askPassword(d.error || (r.status === 429 ? 'Too many tries. Wait a few minutes.' : 'That password did not work.'));
        key = d.key || ''; try { sessionStorage.setItem(KEY, key); } catch {}
        start();
      } catch { askPassword('Can’t reach it right now. Try again later.'); }
    };
  }

  function showFile(d) {
    bar.textContent = 'A file for you';
    // a video plays right here (20 Dec 2026); the PC answers the player's requests for parts of the file
    const player = d.video ? `<video class="play" controls playsinline preload="metadata" ${d.pic ? `poster="${base}/pic?${q('size=preview')}"` : ''} src="${base}/file?${q('view=1')}"></video><p class="soft" id="noplay" hidden>This browser cannot play this video. Download it instead.</p>` : '';
    if (d.video) document.querySelector('.win').classList.add('wide');
    box.innerHTML = `<h1>${esc(d.name)}</h1><p class="soft">${size(d.size)}. ${until(d.expires)}</p>${player}
      <a class="btn ${d.video ? '' : 'primary '}block" href="${base}/file?${q()}" download>Download</a>
      <footer>Sent from Ibad’s home computer.</footer>`;
    const v = box.querySelector('video.play'); if (v) v.onerror = () => { v.hidden = true; document.getElementById('noplay').hidden = false; };
  }

  // ---- a set of photos and videos as a gallery (20 Dec 2026) ----
  function showPics(d) {
    bar.textContent = 'Photos for you';
    document.body.classList.add('ph');
    const files = d.files || [];
    const pic = (f, s) => `${base}/pic?${q(`i=${f.i}&size=${s}`)}`; const raw = (f, view) => `${base}/file?${q(`i=${f.i}${view ? '&view=1' : ''}`)}`;
    const vids = files.filter((f) => f.video).length; const pics = files.length - vids; const n = (k, w) => (k ? `${k} ${w}${k === 1 ? '' : 's'}` : '');
    const what = [n(pics, 'photo'), n(vids, 'video')].filter(Boolean).join(' and ');
    const day = d.expires ? new Date(d.expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';
    const named = d.name && !/^\d+ (photo|video|item|file|picture)/i.test(d.name) && d.name !== 'Photos'; // a count is not a name, and the line under it says it anyway
    const first = files.find((f) => f.pic && !f.video) || files.find((f) => f.pic); const all = d.size <= 3.9 * 1024 ** 3;
    const save = files.length === 1 ? raw(files[0]) : all ? `${base}/zip?${q()}` : '';
    box.innerHTML = `<div class="first">${first ? `<button class="big" data-n="${files.indexOf(first)}" aria-label="Open ${esc(first.name)}"><img src="${pic(first, 'preview')}" alt="" decoding="async"></button>` : ''}<img class="mark" src="/img/mark.png?v=1" alt="">
      <div class="words"><h1>${esc(named ? d.name : 'For you')}</h1><p>${what} from Ibad${day ? ` · open until ${day.replace(" ", "\u00a0")}` : ''}</p>${save ? `<a class="go" href="${save}" download><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/></svg>${files.length === 1 ? 'Save' : 'Save all'}</a>` : '<p>Too big to save all at once: open one and press Download.</p>'}</div></div>
      <div class="pics">${files.map((f, i) => (f === first ? '' : `<button class="pic" data-n="${i}" aria-label="${esc(f.name)}">${f.pic ? `<img src="${pic(f, 'row')}" alt="" loading="lazy" decoding="async">` : `<span>${esc(f.name)}</span>`}${f.video ? '<i>▶</i>' : ''}</button>`)).join('')}</div>
      <p class="end">${size(d.size)}, sent from Ibad’s home computer.</p>`;
    const shape = (im) => { if (im.naturalHeight) im.parentNode.style.setProperty('--r', Math.min(2.4, Math.max(0.6, im.naturalWidth / im.naturalHeight)).toFixed(3)); };
    for (const im of box.querySelectorAll('.pic img')) { if (im.complete) shape(im); im.onload = () => shape(im); }
    let at = -1; let view = null;
    const close = () => { if (view) { view.remove(); view = null; at = -1; document.body.style.overflow = ''; } };
    const show = (n) => {
      at = (n + files.length) % files.length; const f = files[at];
      if (!view) { view = document.createElement('div'); view.className = 'viewer'; document.body.appendChild(view); document.body.style.overflow = 'hidden'; }
      view.innerHTML = `<div class="v-top"><span>${at + 1} of ${files.length}</span><a class="btn" href="${raw(f)}" download>Download</a><button class="btn" data-v="x" aria-label="Close">✕</button></div>
        <div class="v-stage">${f.video ? `<video controls playsinline autoplay ${f.pic ? `poster="${pic(f, 'preview')}"` : ''} src="${raw(f, true)}"></video>` : f.pic ? `<img src="${pic(f, 'preview')}" alt="${esc(f.name)}">` : `<p>${esc(f.name)}</p>`}</div>
        ${files.length > 1 ? '<button class="v-nav v-prev" data-v="-1" aria-label="Before">‹</button><button class="v-nav v-next" data-v="1" aria-label="Next">›</button>' : ''}`;
    };
    box.onclick = (e) => { const b = e.target.closest('.pic, .big'); if (b) show(Number(b.dataset.n)); };
    document.addEventListener('click', (e) => { if (!view) return; const b = e.target.closest('[data-v]'); if (b) return b.dataset.v === 'x' ? close() : show(at + Number(b.dataset.v)); if (e.target.classList.contains('v-stage')) close(); });
    document.addEventListener('keydown', (e) => { if (!view) return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(at + 1); else if (e.key === 'ArrowLeft') show(at - 1); });
    let x0 = null; document.addEventListener('touchstart', (e) => { x0 = view && !e.target.closest('video') ? e.touches[0].clientX : null; }, { passive: true });
    document.addEventListener('touchend', (e) => { if (x0 === null || !view) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1)); }, { passive: true });
  }

  function showFolder(d) {
    bar.textContent = 'A folder for you';
    const files = d.files || []; let shown = 200;
    const draw = () => {
      box.innerHTML = `<h1>${esc(d.name)}</h1><p class="soft">${files.length} file${files.length === 1 ? '' : 's'}, ${size(d.size)}. ${until(d.expires)}</p>
        ${files.length && d.size <= 3.9 * 1024 ** 3 ? `<a class="btn primary block" href="${base}/zip?${q()}" download>Download everything (.zip)</a>` : files.length ? '<p class="soft">Too big for one .zip: download the files one by one.</p>' : '<p>This folder is empty.</p>'}
        ${files.length ? `<div class="list">${files.slice(0, shown).map((f) => `<div class="row"><span class="name">${esc(f.path.split('/').pop())}<small>${f.path.includes('/') ? `${esc(f.path.split('/').slice(0, -1).join(' › '))} · ` : ''}${size(f.size)}</small></span><a href="${base}/file?${q(`f=${encodeURIComponent(f.path)}`)}" download>Download</a></div>`).join('')}</div>` : ''}
        ${files.length > shown ? `<button class="btn block" id="more">Show more (${files.length - shown} left)</button>` : ''}
        <footer>Sent from Ibad’s home computer.</footer>`;
      const more = document.getElementById('more'); if (more) more.onclick = () => { shown += 200; draw(); };
    };
    draw();
  }

  // ---- drop box: send files, in 8 MB pieces that carry on after a hiccup ----
  function showDrop(d) {
    bar.textContent = 'Send files to Ibad';
    box.innerHTML = `<h1>Send files to Ibad</h1><p class="soft">They go straight to his computer, into “${esc(d.name)}”. You can’t see what others sent. ${until(d.expires)}</p>
      <div class="drop" id="zone"><p>Drag files here, or</p><label class="btn primary">Choose files<input type="file" id="pick" multiple hidden></label></div>
      <div class="list" id="sent" hidden></div>
      <footer>Keep this page open until every file says Sent.</footer>`;
    const zone = document.getElementById('zone');
    document.getElementById('pick').onchange = (e) => { add([...e.target.files]); e.target.value = ''; };
    ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, () => zone.classList.remove('over')));
    zone.addEventListener('drop', (e) => { e.preventDefault(); add([...e.dataTransfer.files]); });
  }
  const queue = []; let busy = false;
  function add(files) {
    const list = document.getElementById('sent'); list.hidden = false;
    for (const f of files) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<span class="name">${esc(f.name)}<small>${size(f.size)} · waiting</small><span class="meter"><i></i></span></span>`;
      list.appendChild(row); queue.push({ f, row });
    }
    run();
  }
  const uid = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function run() {
    if (busy) return; busy = true;
    let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    while (queue.length) {
      const { f, row } = queue.shift();
      const note = row.querySelector('small'); const fill = row.querySelector('.meter i');
      const name = f.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[. ]+|[. ]+$/g, '') || 'file';
      const u = uid(); const CHUNK = 8 * 1024 * 1024; let offset = 0; let tries = 0;
      try {
        while (offset < f.size || (f.size === 0 && offset === 0 && tries === 0)) {
          note.textContent = `${size(f.size)} · sending ${f.size ? Math.floor((offset / f.size) * 100) : 0}%`;
          const url = `${base}/upload?${q(`u=${u}&name=${encodeURIComponent(name)}&size=${f.size}&offset=${offset}`)}`;
          let r;
          try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f.slice(offset, offset + CHUNK) }); }
          catch { r = null; }
          // no answer, or the computer saying "not now" (it may be restarting): wait and send that piece again, for about four minutes
          if (!r || r.status >= 500 || r.status === 408 || r.status === 429) { if (++tries > 20) throw new Error(r ? 'Not sent: the computer could not take it just now. Choose this file again in a minute.' : 'Lost the connection. Try this file again.'); note.textContent = `${size(f.size)} · reconnecting…`; await new Promise((ok) => setTimeout(ok, Math.min(15000, 1500 * tries))); continue; }
          const d = await r.json().catch(() => ({}));
          if (r.status === 409 && Number.isFinite(d.received)) { offset = d.received; continue; }
          if (!r.ok) throw new Error(d.error || (r.status === 413 || r.status === 507 ? 'No room left for this file.' : r.status === 404 ? 'This link has run out. Ask for a new one.' : 'Not sent: the computer could not take it just now. Choose this file again in a minute.'));
          if (!d.done && !Number.isFinite(d.received)) { if (++tries > 20) throw new Error('Not sent: the computer could not take it just now. Choose this file again in a minute.'); await new Promise((ok) => setTimeout(ok, 3000)); continue; } // the answer came in half
          tries = 0; offset = d.done ? f.size : d.received; fill.style.width = `${f.size ? (offset / f.size) * 100 : 100}%`;
          if (d.done) break;
        }
        note.innerHTML = `${size(f.size)} · <span class="done">Sent ✓</span>`; fill.style.width = '100%';
      } catch (e) { note.innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
    }
    try { await lock?.release(); } catch {}
    busy = false;
  }

  addEventListener('hashchange', () => location.reload());
  start();
})();
