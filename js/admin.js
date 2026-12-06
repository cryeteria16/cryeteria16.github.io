// Settings for The Lair and the homepage. Everything is stored in the always-on helper.
import { passkeySupported, registerPasskey } from './passkey.js?v=1';

const EDGE = 'https://api.ibadhasan.com';
const $ = (id) => document.getElementById(id);
const token = (() => { try { return localStorage.getItem('lair.session'); } catch { return null; } })();
if (!token) location.replace('/lair');

async function edge(path, options = {}) {
  const res = await fetch(EDGE + path, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) } });
  if (res.status === 401) { location.replace('/lair'); throw new Error('Signed out'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}
const getValue = async (key) => (await edge(`/data/${key}`)).value || {};
async function merge(key, patch, button) {
  const label = button.textContent; button.disabled = true; button.textContent = 'Saving…';
  try {
    const current = await getValue(key);
    await edge(`/data/${key}`, { method: 'PUT', body: JSON.stringify({ value: { ...current, ...patch } }) });
    button.textContent = 'Saved';
  } catch (e) { button.textContent = 'Not saved'; alert(e.message); }
  setTimeout(() => { button.textContent = label; button.disabled = false; }, 1600);
}

(async () => {
  // Settings are only for the owner; someone else he let in is sent back
  const me = await edge('/auth/check');
  if (me.role === 'person') {
    document.querySelector('main').innerHTML = '<p class="note owner-note">Settings are only for the owner of The Lair.</p><a class="btn" href="/lair">Back to The Lair</a>';
    return;
  }
  loadPeople();
  const [config, profile] = await Promise.all([getValue('config'), getValue('profile')]);
  if (config.accentColor && /^#[0-9a-f]{6}$/i.test(config.accentColor)) { $('config-accent').value = config.accentColor; document.documentElement.style.setProperty('--accent', config.accentColor); }
  $('edit-broadcast').value = config.broadcast || '';
  const f = config.features || {};
  for (const k of ['drop', 'theater', 'radar']) $(`toggle-${k}`).checked = f[k] !== false;
  $('edit-hero-title').value = profile.heroTitle || '';
  $('edit-hero-sub').value = profile.heroSub || '';
  $('edit-bio').value = profile.bio || '';
  $('edit-email').value = profile.email || '';
  $('edit-vcard-phone').value = profile.vcardPhone || '';
  $('edit-social-ig').value = profile.socials?.ig || '';
  $('edit-social-x').value = profile.socials?.x || '';
  $('edit-social-git').value = profile.socials?.git || '';
  loadSessions();
  loadPasskeys();
  loadKeys();
})().catch(() => {});

async function loadSessions() {
  const box = $('session-list');
  try {
    const { sessions } = await edge('/auth/sessions');
    box.innerHTML = '';
    sessions.forEach((s) => {
      const row = document.createElement('div'); row.className = 'row';
      const name = document.createElement('span'); name.textContent = `${s.device}${s.current ? ' (this device)' : ''}`;
      const when = document.createElement('small');
      when.textContent = new Date(s.lastSeen).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      row.append(name, when); box.appendChild(row);
    });
  } catch { box.innerHTML = '<div class="row"><span class="soft">Could not load.</span></div>'; }
}

$('btn-save-os').addEventListener('click', (e) => merge('config', {
  broadcast: $('edit-broadcast').value.trim(),
  accentColor: $('config-accent').value,
  features: Object.fromEntries(['drop', 'theater', 'radar'].map((k) => [k, $(`toggle-${k}`).checked])),
}, e.currentTarget));

$('btn-save-profile').addEventListener('click', (e) => merge('profile', {
  heroTitle: $('edit-hero-title').value.trim(), heroSub: $('edit-hero-sub').value.trim(), bio: $('edit-bio').value.trim(),
  email: $('edit-email').value.trim(), vcardPhone: $('edit-vcard-phone').value.trim(),
  socials: { ig: $('edit-social-ig').value.trim(), x: $('edit-social-x').value.trim(), git: $('edit-social-git').value.trim() },
}, e.currentTarget));

$('btn-logout-others').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  if (!confirm('Sign out every other phone, tablet and computer?')) return;
  try { await edge('/auth/logout-others', { method: 'POST', body: '{}' }); loadSessions(); btn.textContent = 'Done'; } catch (err) { alert(err.message); }
});

// ---- People: others the owner lets into The Lair ----
const AREA_NAMES = { photos: 'Photos', files: 'Files', movies: 'Movies', documents: 'Documents', music: 'Music' };
let people = []; let editing = null; // the person being changed, or null when adding
async function loadPeople() {
  const box = $('people-list');
  try { people = (await edge('/people')).people || []; } catch { box.innerHTML = '<div class="row"><span class="soft">Could not load.</span></div>'; return; }
  box.innerHTML = '';
  if (!people.length) box.innerHTML = '<div class="row"><span class="soft">Only you for now.</span></div>';
  people.forEach((p) => {
    const row = document.createElement('div'); row.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = `${p.name} (${p.username})`;
    const what = document.createElement('small');
    const areas = p.areas.map((a) => AREA_NAMES[a]).filter(Boolean);
    what.textContent = `${areas.length ? areas.join(', ') : 'Only their own folder'} · ${p.devices ? `signed in on ${p.devices} ${p.devices === 1 ? 'device' : 'devices'}` : p.lastSeen ? `last in ${fmtDate(p.lastSeen)}` : 'not signed in yet'}`;
    meta.append(name, what);
    const ed = document.createElement('button'); ed.className = 'edit'; ed.textContent = 'Change';
    ed.addEventListener('click', () => openPersonForm(p));
    row.append(meta, ed); box.appendChild(row);
  });
}
function openPersonForm(p = null) {
  editing = p;
  $('person-form-title').textContent = p ? `Change ${p.name}` : 'Add a person';
  $('person-name').value = p ? p.name : '';
  $('person-username').value = p ? p.username : '';
  $('person-username').disabled = !!p; // a username stays the same (it names their folder on the PC)
  $('person-password').value = '';
  $('person-password').required = !p;
  $('person-pass-label').textContent = p ? 'New password (leave blank to keep theirs)' : 'Password (8 or more characters)';
  document.querySelectorAll('#person-areas input').forEach((c) => { c.checked = p ? p.areas.includes(c.value) : false; });
  $('person-save').textContent = p ? 'Save' : 'Add';
  $('person-more').hidden = !p;
  $('person-error').textContent = '';
  $('person-form').hidden = false; $('btn-add-person').hidden = true;
  $('person-name').focus();
}
function closePersonForm() { $('person-form').hidden = true; $('btn-add-person').hidden = false; editing = null; }
$('btn-add-person').addEventListener('click', () => openPersonForm());
$('person-cancel').addEventListener('click', closePersonForm);
$('person-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('person-save'); const err = $('person-error'); err.textContent = '';
  const areas = [...document.querySelectorAll('#person-areas input:checked')].map((c) => c.value);
  const password = $('person-password').value;
  if (password && password.length < 8) { err.textContent = 'The password must be at least 8 characters.'; return; }
  btn.disabled = true;
  try {
    if (editing) {
      const body = { name: $('person-name').value.trim(), areas };
      if (password) body.password = password;
      await edge(`/people/${encodeURIComponent(editing.id)}`, { method: 'PATCH', body: JSON.stringify(body) });
    } else {
      await edge('/people', { method: 'POST', body: JSON.stringify({ name: $('person-name').value.trim(), username: $('person-username').value.trim(), password, areas }) });
    }
    closePersonForm(); loadPeople();
  } catch (e2) { err.textContent = e2.message; }
  btn.disabled = false;
});
$('person-signout').addEventListener('click', async () => {
  if (!editing || !confirm(`Sign ${editing.name} out on every device? They can sign in again with their password.`)) return;
  try { await edge(`/people/${encodeURIComponent(editing.id)}/logout`, { method: 'POST', body: '{}' }); closePersonForm(); loadPeople(); } catch (e) { alert(e.message); }
});
$('person-remove').addEventListener('click', async () => {
  if (!editing || !confirm(`Remove ${editing.name} from The Lair? They are signed out and can't come back in. Their folder stays on your PC (Vault › People) until you delete it.`)) return;
  try { await edge(`/people/${encodeURIComponent(editing.id)}`, { method: 'DELETE' }); closePersonForm(); loadPeople(); } catch (e) { alert(e.message); }
});

// ---- Face ID devices ----
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
async function loadPasskeys() {
  const box = $('passkey-list');
  let passkeys;
  try { passkeys = (await edge('/auth/passkeys')).passkeys || []; } catch { box.innerHTML = '<div class="row"><span class="soft">Could not load.</span></div>'; return; }
  box.innerHTML = '';
  if (!passkeys.length) box.innerHTML = '<div class="row"><span class="soft">Not set up on any device yet.</span></div>';
  passkeys.forEach((p) => {
    const row = document.createElement('div'); row.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = p.device || 'Device';
    const when = document.createElement('small'); when.textContent = `Added ${fmtDate(p.created)}${p.lastUsed ? ` · last used ${fmtDate(p.lastUsed)}` : ''}`;
    meta.append(name, when);
    const rm = document.createElement('button'); rm.className = 'remove'; rm.textContent = 'Remove';
    rm.addEventListener('click', async () => {
      if (!confirm(`Remove Face ID for ${p.device}? That device will need the password next time.`)) return;
      try { await edge(`/auth/passkeys/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); loadPasskeys(); } catch (e) { alert(e.message); }
    });
    row.append(meta, rm); box.appendChild(row);
  });
  $('btn-add-passkey').hidden = !(await passkeySupported());
}
$('btn-add-passkey').addEventListener('click', async (e) => {
  const btn = e.currentTarget; btn.disabled = true; const label = btn.textContent; btn.textContent = 'Waiting for Face ID…';
  try {
    await registerPasskey(token);
    try { localStorage.setItem('lair.faceid', 'true'); } catch {}
    btn.textContent = 'Face ID is ready'; loadPasskeys();
  } catch (err) { btn.textContent = label; if (!err.cancelled) alert(err.message); }
  setTimeout(() => { btn.textContent = label; btn.disabled = false; }, 1800);
});

// ---- iPhone backup Shortcut keys (stored on the PC) ----
const PC = 'https://vault.ibadhasan.com';
async function pc(path, options = {}) {
  let res;
  try { res = await fetch(PC + path, { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${token}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) } }); }
  catch { throw Object.assign(new Error('Your PC is asleep. Turn it on to manage Shortcut keys.'), { offline: true }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}
async function loadKeys() {
  const box = $('key-list');
  let data;
  try { data = await pc('/api/photos/backup/keys'); data.keys = Array.isArray(data.keys) ? data.keys : []; } catch (e) { box.innerHTML = `<div class="row"><span class="soft">${e.message}</span></div>`; $('btn-new-key').disabled = !!e.offline; return; }
  $('btn-new-key').disabled = false;
  box.innerHTML = '';
  if (!data.keys.length) box.innerHTML = '<div class="row"><span class="soft">No Shortcut keys yet.</span></div>';
  data.keys.forEach((k) => {
    const row = document.createElement('div'); row.className = 'row';
    const meta = document.createElement('span'); meta.className = 'meta';
    const name = document.createElement('span'); name.textContent = k.name;
    const when = document.createElement('small'); when.textContent = `Made ${fmtDate(k.created)}${k.lastUsed ? ` · last used ${fmtDate(k.lastUsed)}` : ' · not used yet'}`;
    meta.append(name, when);
    const rm = document.createElement('button'); rm.className = 'remove'; rm.textContent = 'Remove';
    rm.addEventListener('click', async () => {
      if (!confirm('Remove this key? The Shortcut using it will stop working until you give it a new key.')) return;
      try { await pc(`/api/photos/backup/keys/${encodeURIComponent(k.id)}`, { method: 'DELETE' }); loadKeys(); } catch (e) { alert(e.message); }
    });
    row.append(meta, rm); box.appendChild(row);
  });
}
$('btn-new-key').addEventListener('click', async (e) => {
  const btn = e.currentTarget; btn.disabled = true;
  try {
    const { key } = await pc('/api/photos/backup/keys', { method: 'POST', body: JSON.stringify({ name: 'iPhone Shortcut' }) });
    $('new-key-text').textContent = key; $('new-key').hidden = false;
    loadKeys();
  } catch (err) { alert(err.message); }
  btn.disabled = false;
});
$('btn-copy-key').addEventListener('click', async (e) => {
  try { await navigator.clipboard.writeText($('new-key-text').textContent); e.currentTarget.textContent = 'Copied'; }
  catch { const r = document.createRange(); r.selectNodeContents($('new-key-text')); getSelection().removeAllRanges(); getSelection().addRange(r); e.currentTarget.textContent = 'Selected: tap Copy'; }
});
