// ibadhasan.com/share#<link>: opens a share link or a drop-box link that Ibad made in The Lair's Vault.
// The files stay on his home PC; this page asks the PC for them (lair-server/shares.js). The part after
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
    catch { return say('Can’t reach it right now', 'These files are kept on a home computer that is asleep or offline at the moment. Try again later.', true); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.needsPassword) return askPassword();
    if (!res.ok) return say(res.status === 404 ? 'This link has run out' : 'Something went wrong', data.error || `Error ${res.status}`, res.status >= 500 || res.status === 429);
    if (data.kind === 'file') showFile(data);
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
        if (!r.ok) return askPassword(d.error || 'That did not work.');
        key = d.key || ''; try { sessionStorage.setItem(KEY, key); } catch {}
        start();
      } catch { askPassword('Can’t reach it right now. Try again later.'); }
    };
  }

  function showFile(d) {
    bar.textContent = 'A file for you';
    box.innerHTML = `<h1>${esc(d.name)}</h1><p class="soft">${size(d.size)}. ${until(d.expires)}</p>
      <a class="btn primary block" href="${base}/file?${q()}" download>Download</a>
      <footer>Sent from Ibad’s home computer.</footer>`;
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
          catch { if (++tries > 6) throw new Error('Lost the connection. Try this file again.'); await new Promise((ok) => setTimeout(ok, 1500 * tries)); continue; }
          const d = await r.json().catch(() => ({}));
          if (r.status === 409 && Number.isFinite(d.received)) { offset = d.received; continue; }
          if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
          tries = 0; offset = d.received; fill.style.width = `${f.size ? (offset / f.size) * 100 : 100}%`;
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
