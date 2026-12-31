// Coming in by a link (31 Dec 2026): the owner sends ibadhasan.com/lair#in=<token>, whoever gets it chooses their own password
// here and is in. The part after # never leaves the browser by itself; it is sent once to the helper and works once.
//   open(token, { EDGE, esc, session, forget, fail })   fail(message): back to the ordinary sign-in
const GONE = 'It works once, and for one week. Ask for a new one.';
export async function open(token, D) {
  const ask = (path, body) => fetch(`${D.EDGE}/auth/invite${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...body }) })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'That did not work. Try again.'), { status: r.status }); return d; }, () => { throw new Error('No internet connection. Try again in a moment.'); });
  const el = document.createElement('main'); el.id = 'invite'; el.innerHTML = '<div class="iv-card"><div class="iv-bar"><b>The Lair</b></div><div class="iv-in" aria-live="polite"><span class="iv-mark" role="img" aria-label="Ibad Hasan"></span><div class="iv-words"></div></div></div>';
  document.body.classList.add('signed-out', 'inviting'); document.body.appendChild(el); const box = el.querySelector('.iv-words');
  const sorry = (msg, again) => {
    box.innerHTML = `<h1>${again ? 'One moment' : 'This link is used up'}</h1><p>${D.esc(msg)}</p><button type="button" class="btn btn-primary btn-block iv-go">${again ? 'Try again' : 'Sign in instead'}</button>`;
    box.querySelector('.iv-go').addEventListener('click', () => { if (again) load(); else { leave(); D.fail(''); } });
  };
  const leave = () => { document.body.classList.remove('inviting'); el.remove(); };
  async function load() {
    let me; try { me = await ask('', {}); } catch (e) { return sorry(e.status === 404 ? GONE : e.message, e.status !== 404); }
    const first = me.from.split(' ')[0]; const other = D.session.get() ? '<p class="iv-small">Somebody is signed in on this device. Coming in here signs them out.</p>' : '';
    box.innerHTML = `<h1>${D.esc(me.name)}, come in</h1><p>${D.esc(first)} opened The Lair for you</p>
      <form class="iv-form"><input type="text" name="username" autocomplete="username" value="${D.esc(me.username)}" readonly tabindex="-1" aria-hidden="true" class="iv-user">
      <div class="iv-field"><input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="200" placeholder="Choose a password" aria-label="Choose a password" aria-describedby="iv-note" required><button type="button" class="iv-eye" aria-pressed="false">Show</button></div>
      <button type="submit" class="btn btn-primary btn-block iv-go">Come in</button></form>
      <p class="iv-small" id="iv-note">8 letters or more. Next time you sign in as <b>${D.esc(me.username)}</b>.</p>${other}<p class="iv-err" role="alert"></p>`;
    const f = box.querySelector('form'); const pass = f.password; const err = box.querySelector('.iv-err'); const go = box.querySelector('.iv-go');
    box.querySelector('.iv-eye').addEventListener('click', (e) => { const on = pass.type === 'password'; pass.type = on ? 'text' : 'password'; e.currentTarget.textContent = on ? 'Hide' : 'Show'; e.currentTarget.setAttribute('aria-pressed', String(on)); pass.focus(); });
    if (matchMedia('(pointer: fine)').matches) pass.focus();
    f.noValidate = true;
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = ''; if (pass.value.length < 8) { err.textContent = 'The password needs 8 letters or more.'; pass.focus(); return; }
      go.disabled = true; go.textContent = 'Opening…';
      try {
        const d = await ask('/accept', { password: pass.value });
        if (d.shut) { box.innerHTML = `<h1>All set, ${D.esc(me.name)}</h1><p>Your password is kept. The Lair opens for you later; until then signing in as <b>${D.esc(me.username)}</b> will not work yet.</p>`; return; }
        if (D.session.get()) D.forget();
        D.session.set(d.token); location.reload(); // a clean start as the new person
      } catch (e2) { if (e2.status === 404) return sorry(GONE); err.textContent = e2.message; go.disabled = false; go.textContent = 'Come in'; }
    });
  }
  await load();
}
