// Games, owner only: a shelf of the owner's own game files (Game Boy, Game Boy Color, Game Boy Advance, NES, Super
// Nintendo, Mega Drive and old DOS games), and a player.
// Loaded by lair.js the first time Games is opened.
// Only game files the owner already has: nothing is fetched from anywhere. They are ordinary files on the PC in
// Files/Games, so no change was needed on the PC. A game that has been played is kept on that device (Cache Storage
// "lair-games-v1"), so it starts again with the PC off.
// Saving: what a game saves by itself (the cartridge's battery memory) is read out of the player every few seconds and
// when the player closes. It is kept on the device first, then sent to the PC as Files/Games/Saves/<game file>.sav, so
// every device carries on from the same save. A save that has not reached the PC yet is never replaced by an older
// one from the PC.
// The consoles run in RetroArch cores (mGBA, FCEUmm, Snes9x, Genesis Plus GX) through Nostalgist.js; DOS games run in
// DOSBox (js/games-dos.js). All open source, fetched from jsDelivr at fixed versions the first time a game of that kind
// is started; sw.js keeps them after that.
// A console game can be run backwards for as long as a key is held (the last seconds are kept in memory). Going back to
// before a save was made undoes that save too. Two controllers work: the first is player 1, the second player 2.
let D; // what lair.js hands over

const DIR = 'Files/Games';
let SAVES = 'Files/Games/Saves'; // somebody else's saves lie in their own folder (init)
const KEPT = 'lair-games-v1';
const META = 'lair.games'; // { [file name]: { at } }: when each game was last played on this device
const ENGINE = 'https://cdn.jsdelivr.net/npm/nostalgist@0.23.0/dist/nostalgist.js';
const DOS_JS = './games-dos.js?v=1';
const IS_GAME = /\.(gb|gbc|gba|nes|sfc|smc|md|gen|smd|zip|jsdos)$/i;
const EXT = { gb: 'gb', gbc: 'gbc', gba: 'gba', nes: 'nes', sfc: 'snes', smc: 'snes', md: 'md', gen: 'md', smd: 'md', zip: 'dos', jsdos: 'dos' };
const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();
const kindOf = (name) => EXT[extOf(name)] || 'gb';
// screen: the shape it is shown in (a television set was 4 by 3); say: the keys, for the line under the picture
const MOVE = 'Arrows move'; const REST = 'hold <b>R</b> to go back in time · hold <b>Space</b> to go fast · <b>Esc</b> leaves';
const AB = '<b>X</b> is A · <b>Z</b> is B · <b>Enter</b> is Start · <b>Shift</b> is Select';
const SYS = {
  gb: { name: 'Game Boy', core: 'mgba', screen: [160, 144], say: `${MOVE} · ${AB} · ${REST}` },
  gbc: { name: 'Game Boy Color', core: 'mgba', screen: [160, 144], say: `${MOVE} · ${AB} · ${REST}` },
  gba: { name: 'Game Boy Advance', core: 'mgba', screen: [240, 160], say: `${MOVE} · ${AB} · <b>A</b> and <b>S</b> are L and R · ${REST}` },
  nes: { name: 'NES', core: 'fceumm', screen: [320, 240], two: true, say: `${MOVE} · ${AB} · ${REST}` },
  snes: { name: 'Super Nintendo', core: 'snes9x', screen: [320, 240], two: true, keys: { KeyS: 'x', KeyA: 'y', KeyQ: 'l', KeyW: 'r' }, say: `${MOVE} · ${AB} · <b>S</b> is X · <b>A</b> is Y · <b>Q</b> and <b>W</b> are L and R · ${REST}` },
  md: { name: 'Mega Drive', core: 'genesis_plus_gx', screen: [320, 240], two: true, keys: { KeyZ: 'y', KeyX: 'b', KeyC: 'a' }, say: `${MOVE} · <b>Z</b>, <b>X</b> and <b>C</b> are A, B and C · <b>Enter</b> is Start · ${REST}` },
  dos: { name: 'DOS', screen: [320, 240], say: 'The whole keyboard and the mouse belong to the game · leave with the arrow at the top' },
};
const ACCEPTS = 'gb, .gbc, .gba, .nes, .sfc, .smc, .md or .zip';
const gameKey = (name) => `/_game/${encodeURIComponent(name)}`;
const saveRoot = () => (D.person ? `/_save@${encodeURIComponent(D.mine)}/` : '/_save/');
const saveKey = (name) => `${saveRoot()}${encodeURIComponent(name)}`;
// "Some Game (USA, Europe) (Rev 1) [!].gba" -> "Some Game"
const tidy = (name) => name.replace(IS_GAME, '').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim() || name.replace(IS_GAME, '');
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const offline = (msg = 'Your PC is asleep.') => Object.assign(new Error(msg), { offline: true });
const $ = (id) => document.getElementById(id);

let games = null;        // [{ name, path, url, size, modified }] from the PC, or what is kept here when it is asleep
let keptNames = new Set();
let pcOff = false;
let meta = {};
let pl = null;           // the game being played

export function init(deps) {
  D = deps; if (D.person) SAVES = `${D.mine}/Game saves`;
  meta = D.store.get(META) || {};
  $('games-add').addEventListener('click', () => $('games-input').click());
  $('games-input').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; addGames(files); });
  $('games-save-input').addEventListener('change', (e) => { const f = e.target.files[0]; const name = e.target.dataset.name; e.target.value = ''; if (f && name) putSaveIn(name, f); });
  $('view-games').addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]'); const open = e.target.closest('[data-open]');
    const g = (games || []).find((x) => x.name === (more || open)?.closest('[data-name]')?.dataset.name); if (!g) return;
    if (more) gameMenu(g); else play(g);
  });
  document.addEventListener('visibilitychange', () => { if (!pl) return; if (document.visibilityState === 'hidden') { hold(true); look(); } else if (!pl.menu) hold(false); });
  addEventListener('pagehide', () => { if (pl) look(); });
}
export function show() {
  if (!document.querySelector('link[data-games]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/games.css?v=3'; l.dataset.games = '1'; document.head.append(l); }
  paintShelf(); loadShelf();
}
export function leave() { if (pl) stop(); }
export const playing = () => !!pl;

// ================= what is kept on this device =================
const box = () => ('caches' in window ? caches.open(KEPT).catch(() => null) : Promise.resolve(null));
async function keptList() {
  const c = await box(); if (!c) return new Set();
  return new Set((await c.keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith('/_game/')).map((p) => decodeURIComponent(p.slice(7))));
}
// a save kept here: { blob, at (when it was last changed), sent (it is on the PC too), pc (the PC file's time when they last matched) }
async function localSave(name) {
  const c = await box(); const r = c && (await c.match(saveKey(name))); if (!r) return null;
  return { blob: await r.blob(), at: Number(r.headers.get('X-At')) || 0, sent: r.headers.get('X-Sent') === '1', pc: r.headers.get('X-Pc') || '' };
}
async function keepSave(name, rec) {
  const c = await box(); if (!c) return false;
  await c.put(saveKey(name), new Response(rec.blob, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(rec.blob.size), 'X-At': String(rec.at), 'X-Sent': rec.sent ? '1' : '0', 'X-Pc': rec.pc || '' } }));
  return true;
}

// ================= the shelf =================
const SHELF = 'lair.games.shelf'; // the last list, shown at once; its links carry the PC's pass, so not used after 12 hours
function recallShelf() { try { const s = JSON.parse(localStorage.getItem(SHELF)); if (s && Array.isArray(s.games) && Date.now() - s.at < 12 * 3600_000) games = s.games; } catch {} }
function keepShelf() { try { localStorage.setItem(SHELF, JSON.stringify({ at: Date.now(), games })); } catch {} }
async function loadShelf() {
  if (!games) { recallShelf(); if (games) paintShelf(); }
  keptNames = await keptList().catch(() => new Set());
  try {
    const d = await D.api(`/api/drive/list?path=${encodeURIComponent(DIR)}`).catch((e) => { if (e.status === 404) return { items: [] }; throw e; });
    games = d.items.filter((it) => it.type === 'file' && IS_GAME.test(it.name));
    pcOff = false; keepShelf();
    sendWaiting(); // saves made while the PC was asleep go up now
  } catch (e) {
    if (!e.offline) { D.showToast(e.message, 'error'); if (!games) { games = []; paintShelf(); } return; }
    pcOff = true;
    games = [...keptNames].map((name) => ({ name, kept: true }));
  }
  paintShelf();
}
function cartHtml(g) {
  const k = kindOf(g.name);
  return `<span class="gm-cart gm-${k}" style="--gm-h:${hue(tidy(g.name))}"><span class="gm-ridge"></span><span class="gm-label"><b>${D.esc(tidy(g.name))}</b></span><span class="gm-kind">${SYS[k].name}</span></span>`;
}
function paintShelf() {
  const grid = $('games-grid'); const note = $('games-note'); const now = $('games-now');
  if (!games) { grid.innerHTML = ''; now.hidden = true; note.textContent = 'Opening the shelf…'; note.hidden = false; return; }
  note.hidden = !pcOff && games.length > 0;
  note.textContent = pcOff ? (games.length ? 'Your PC is asleep. These are the games kept on this device.' : 'Your PC is asleep, and no game has been played on this device yet.')
    : 'No games yet. Press + to add game files you own: Game Boy, Color and Advance (.gb, .gbc, .gba), NES (.nes), Super Nintendo (.sfc, .smc), Mega Drive (.md, .gen), or an old DOS game as a .zip.';
  if (pcOff) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn shelf-again'; b.dataset.act = 'retry'; b.textContent = 'Try again'; b.onclick = () => { b.disabled = true; loadShelf(); }; note.append(b); }
  const list = [...games].sort((x, y) => (meta[y.name]?.at || 0) - (meta[x.name]?.at || 0) || tidy(x.name).localeCompare(tidy(y.name)));
  const last = list.find((g) => meta[g.name]?.at);
  now.hidden = !last;
  if (last) now.innerHTML = `<div class="gm-now-in" data-name="${D.esc(last.name)}"><button class="gm-now-cart" data-open aria-label="Carry on with ${D.esc(tidy(last.name))}">${cartHtml(last)}</button><div class="gm-now-text"><span class="gm-now-kicker">Carry on</span><span class="gm-now-title">${D.esc(tidy(last.name))}</span><span class="gm-now-sub">${SYS[kindOf(last.name)].name} · played ${D.ago(meta[last.name].at)}</span><button class="pill-btn gm-go" data-open>${D.icon('playf')}Play</button></div></div>`;
  grid.innerHTML = list.map((g) => `<div class="gm-item" data-name="${D.esc(g.name)}"><button class="gm-open" data-open aria-label="Play ${D.esc(tidy(g.name))}">${cartHtml(g)}</button><div class="gm-meta"><span class="gm-t"><span class="gm-title">${D.esc(tidy(g.name))}</span><span class="gm-sub">${keptNames.has(g.name) ? '<span class="gm-here" title="Kept on this device"></span>' : ''}${meta[g.name]?.at ? `Played ${D.ago(meta[g.name].at)}` : 'Not played yet'}</span></span><button class="gm-more" data-more aria-label="More for ${D.esc(tidy(g.name))}">${D.icon('more')}</button></div></div>`).join('');
}
function gameMenu(g) {
  const acts = [{ label: 'Play', icon: 'playf', run: () => play(g) }];
  acts.push({ label: 'Save a copy of its save file', icon: 'save', run: () => saveOut(g) });
  acts.push({ label: 'Put a save file in', icon: 'upload', run: () => { const i = $('games-save-input'); i.dataset.name = g.name; i.click(); } });
  if (kindOf(g.name) === 'dos' && meta[g.name]?.run) acts.push({ label: 'Choose what starts it', icon: 'refresh', run: () => { delete meta[g.name].run; D.store.set(META, meta); play(g); } });
  if (keptNames.has(g.name)) acts.push({ label: 'Take off this device', icon: 'x', run: async () => {
    const rec = await localSave(g.name);
    if (rec && !rec.sent) return D.showToast('Its save has not reached your PC yet. Open Games with the PC on first.', 'error');
    const c = await box(); await c?.delete(gameKey(g.name)); await c?.delete(saveKey(g.name));
    D.showToast('Taken off this device. The game and its save are still on your PC.'); loadShelf();
  } });
  if (g.path && !D.person) acts.push({ label: 'Delete', icon: 'x', danger: true, run: async () => {
    if (!(await D.showConfirm('Delete this game?', `${tidy(g.name)} goes from your PC and this device. Its save file stays in Files › Games › Saves.`, 'Delete'))) return;
    try {
      await D.postJSON('/api/drive/delete', { path: g.path });
      const c = await box(); await c?.delete(gameKey(g.name));
      delete meta[g.name]; D.store.set(META, meta);
      D.showToast('Deleted'); loadShelf();
    } catch (e) { D.showToast(e.offline ? 'Your PC is asleep. Games can be deleted when it is on.' : e.message, 'error'); }
  } });
  D.actionSheet(tidy(g.name), acts);
}

// ================= adding games =================
const ensure = (path, name) => D.postJSON('/api/drive/mkdir', { path, name }).catch((e) => { if (e.status !== 409) throw e; });
// What was picked, as games: a .zip with a console game inside gives that game, a .zip with a DOS program stays a .zip,
// and a Mega Drive game that calls itself .bin gets a name the shelf knows.
async function gamesIn(files) {
  const good = []; let left = 0;
  const sega = async (f) => /SEGA/.test(await f.slice(0x100, 0x110).text().catch(() => ''));
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      try {
        const { list, unpack, starters } = await import(DOS_JS); const all = await list(f); let n = 0;
        for (const e of all.filter((x) => (IS_GAME.test(x.name) && kindOf(x.name) !== 'dos') || /\.bin$/i.test(x.name))) {
          if (e.size > 64 * 1024 * 1024) continue;
          let one = new File([await unpack(f, e)], e.name.split('/').pop());
          if (/\.bin$/i.test(one.name)) { if (!(await sega(one))) continue; one = new File([one], one.name.replace(/\.bin$/i, '.md')); }
          good.push(one); n++;
        }
        if (!n) { if (starters(all).length || all.some((x) => x.name === '.jsdos/dosbox.conf')) good.push(f); else left++; }
      } catch { left++; }
    } else if (/\.bin$/i.test(f.name) && await sega(f)) good.push(new File([f], f.name.replace(/\.bin$/i, '.md')));
    else if (IS_GAME.test(f.name)) good.push(f);
    else left++;
  }
  return { good, left };
}
async function addGames(files) {
  if (!files.length) return;
  const { good, left } = await gamesIn(files);
  if (!good.length) { D.showToast(`No game was found in what you picked. Games are .${ACCEPTS} files.`, 'error'); return; }
  if (left) D.showToast(left === 1 ? 'One of the files is not a game and was left out.' : `${left} of the files are not games and were left out.`);
  try { await ensure('Files', 'Games'); }
  catch (e) { D.showToast(e.offline ? 'Your PC is asleep. Games can be added when it is on.' : e.message, 'error'); return; }
  let added = 0;
  for (const file of good) {
    try { await D.sendFile(file, DIR); added++; }
    catch (e) { D.showToast(`${file.name}: ${e.offline ? 'your PC is asleep.' : e.message}`, 'error'); }
  }
  if (added) D.showToast(added === 1 ? 'Game added' : `${added} games added`, 'success');
  loadShelf();
}

// ================= saves: this device first, then the PC =================
async function pcSaves() {
  const d = await D.api(`/api/drive/list?path=${encodeURIComponent(SAVES)}`).catch((e) => { if (e.status === 404) return { items: [] }; throw e; });
  return new Map(d.items.filter((it) => it.type === 'file').map((it) => [it.name, it]));
}
// The save the game should start from: the PC's when it is newer than what this device has, else this device's.
async function saveFor(g) {
  let rec = await localSave(g.name).catch(() => null);
  if (pcOff) return rec;
  try {
    const it = (await pcSaves()).get(`${g.name}.sav`); if (!it) return rec;
    const stamp = String(it.modified); const when = new Date(it.modified).getTime() || Date.now();
    if (!rec || (rec.sent && rec.pc !== stamp) || (!rec.sent && when > rec.at)) {
      const res = await D.fetchWithAuth(D.PC + it.url);
      if (res.ok) { rec = { blob: await res.blob(), at: when, sent: true, pc: stamp }; await keepSave(g.name, rec).catch(() => {}); }
    }
  } catch { /* the PC did not answer: carry on with what is here */ }
  return rec;
}
// One save to the PC. The new file goes up beside the old one and takes its place only once it has fully arrived.
let sending = Promise.resolve();
function sendSave(name) {
  sending = sending.then(async () => {
    const rec = await localSave(name); if (!rec || rec.sent) return;
    if (D.person) await ensure(D.mine, 'Game saves'); else { await ensure('Files', 'Games'); await ensure(DIR, 'Saves'); }
    const fin = `${name}.sav`; const part = `${name}.sav.new`;
    let have = await pcSaves();
    if (have.has(part)) await D.postJSON('/api/drive/delete', { path: `${SAVES}/${part}` });
    await D.sendFile(new File([rec.blob], part, { type: 'application/octet-stream', lastModified: rec.at }), SAVES);
    if (have.has(fin)) await D.postJSON('/api/drive/delete', { path: `${SAVES}/${fin}` });
    await D.postJSON('/api/drive/rename', { path: `${SAVES}/${part}`, name: fin });
    have = await pcSaves().catch(() => new Map());
    const now = await localSave(name);
    if (now && now.at === rec.at) await keepSave(name, { ...now, sent: true, pc: String(have.get(fin)?.modified || '') });
  }).catch(() => { /* still marked as not sent: it goes up the next time Games opens with the PC on */ });
  return sending;
}
async function sendWaiting() {
  const c = await box(); if (!c) return;
  for (const r of await c.keys()) {
    const p = new URL(r.url).pathname; if (!p.startsWith(saveRoot())) continue;
    const name = decodeURIComponent(p.slice(saveRoot().length)); if (pl?.g.name === name) continue;
    const rec = await localSave(name); if (rec && !rec.sent) await sendSave(name);
  }
}
async function saveOut(g) {
  if (pl?.g.name === g.name) await look();
  const rec = await saveFor(g);
  if (!rec) return D.showToast('This game has no save yet. Save inside the game first.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(rec.blob); a.download = `${g.name.replace(IS_GAME, '')}${kindOf(g.name) === 'dos' ? ' save.zip' : '.sav'}`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20_000);
}
async function putSaveIn(name, file) {
  if (file.size < 1 || file.size > (kindOf(name) === 'dos' ? 64 : 4) * 1024 * 1024) return D.showToast('That does not look like a save file.', 'error');
  const had = await saveFor({ name });
  if (had && !(await D.showConfirm('Replace the save?', `${tidy(name)} already has a save. The one you picked takes its place${pcOff ? '' : '; the old one goes to the PC’s deleted files'}.`, 'Replace'))) return;
  if (!(await keepSave(name, { blob: file, at: Date.now(), sent: false, pc: '' }).catch(() => false))) return D.showToast('This device could not keep the save file.', 'error');
  D.showToast('Save file put in', 'success');
  if (!pcOff) sendSave(name);
}

// ================= the player =================
let engine = null;
function loadEngine() {
  engine ||= import(ENGINE).then((m) => m.Nostalgist);
  engine.catch(() => { engine = null; });
  return engine;
}
async function gameFile(g) {
  const c = await box();
  const saved = c && (await c.match(gameKey(g.name)));
  if (saved) return saved.blob();
  if (!g.url) throw offline();
  let res;
  try { res = await D.fetchWithAuth(D.PC + g.url); } catch { throw offline(); }
  if (!res.ok) throw new Error('The game could not be fetched from your PC.');
  const blob = await res.blob();
  if (c) c.put(gameKey(g.name), new Response(blob, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(blob.size) } })).then(() => keptNames.add(g.name)).catch(() => {}); // kept here for next time; fine if there is no room
  return blob;
}
// keyboard: what each key presses
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyX: 'a', KeyZ: 'b', Enter: 'start', ShiftRight: 'select', ShiftLeft: 'select', Backspace: 'select', KeyA: 'l', KeyS: 'r', KeyQ: 'l', KeyW: 'r' };
// (inside the engine every button is a key of its own; the second player's are letters nobody presses there)
const CONFIG = { rewind_enable: true, rewind_granularity: 2, rewind_buffer_size: 20, input_rewind: 'r', input_joypad_driver: 'null', video_force_aspect: false,
  input_player1_x: 's', input_player1_y: 'a', input_player2_up: 't', input_player2_down: 'g', input_player2_left: 'f', input_player2_right: 'h', input_player2_a: 'k', input_player2_b: 'j', input_player2_x: 'i', input_player2_y: 'u', input_player2_l: 'o', input_player2_r: 'p', input_player2_start: 'v', input_player2_select: 'b',
  input_player1_up: 'up', input_player1_down: 'down', input_player1_left: 'left', input_player1_right: 'right', input_player1_a: 'x', input_player1_b: 'z', input_player1_start: 'enter', input_player1_select: 'rshift', input_player1_l: 'q', input_player1_r: 'w', savestate_auto_load: false, savestate_thumbnail_enable: false, video_font_enable: false, menu_enable_widgets: false };
const TOUCH = matchMedia('(hover: none), (pointer: coarse)').matches;

function build(g) {
  const k = kindOf(g.name);
  const el = document.createElement('div');
  const dos = k === 'dos';
  el.className = `gm-play gm-is-${k}${TOUCH ? ' touch' : ''}`; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `Playing ${tidy(g.name)}`);
  const b = (cls, key, label, text = '') => `<button type="button" class="${cls}" data-key="${key}" aria-label="${label}">${text}</button>`;
  el.innerHTML = `<div class="gm-top"><button type="button" class="gm-tb" data-act="back" aria-label="Back to the shelf">${D.icon('back')}</button><span class="gm-name">${D.esc(tidy(g.name))}</span><span class="gm-said" aria-live="polite"></span>
      ${dos ? '' : `<button type="button" class="gm-tb" data-act="back-in-time" title="Go back in time: hold it (R)" aria-label="Go back in time, while held"><svg class="ic" viewBox="0 0 24 24"><path d="M20 6.5L12.5 12l7.5 5.5zM11.5 6.5L4 12l7.5 5.5z"/></svg></button>
      <button type="button" class="gm-tb" data-act="fast" aria-pressed="false" title="Fast forward (hold Space)" aria-label="Fast forward"><svg class="ic" viewBox="0 0 24 24"><path d="M4 6.5l7.5 5.5L4 17.5zM12.5 6.5L20 12l-7.5 5.5z"/></svg></button>`}
      <button type="button" class="gm-tb gm-txt" data-act="sound" aria-pressed="true" title="Sound (M)" aria-label="Sound">♪</button>
      <button type="button" class="gm-tb" data-act="full" aria-label="Full screen" title="Full screen (F)">${D.icon('full')}</button>
      <button type="button" class="gm-tb" data-act="more" aria-label="More">${D.icon('more')}</button></div>
    <div class="gm-screen"><canvas class="gm-canvas" aria-label="The game's screen"></canvas><div class="gm-wait"><span class="gm-wait-t">Starting…</span></div></div>
    ${b('gm-btn gm-sh gm-l', 'l', 'L', 'L')}${b('gm-btn gm-sh gm-r', 'r', 'R', 'R')}
    <div class="gm-dpad" aria-label="Direction pad"><span class="gm-dp-u"></span><span class="gm-dp-d"></span><span class="gm-dp-l"></span><span class="gm-dp-r"></span><span class="gm-dp-c"></span></div>
    <div class="gm-ab">${(k === 'snes' ? [['gd-l', 'y', 'Y'], ['gd-d', 'b', 'B'], ['gd-u', 'x', 'X'], ['gd-r', 'a', 'A']] : k === 'md' ? [['gt-a', 'y', 'A'], ['gt-b', 'b', 'B'], ['gt-c', 'a', 'C']]
    : dos ? [['gd-l', 'space', 'Space'], ['gd-d', 'ctrl', 'Ctrl'], ['gd-u', 'alt', 'Alt'], ['gd-r', 'enter', 'Enter']] : [['gm-bb', 'b', 'B'], ['gm-ba', 'a', 'A']]).map(([c, key, t]) => b(`gm-btn gm-rnd ${c}`, key, t, t)).join('')}</div>
    ${dos ? `${b('gm-btn gm-pill gm-sel', 'esc', 'Escape', 'Esc')}<button type="button" class="gm-tb gm-pill gm-sta gm-kbb" data-act="keys" aria-pressed="false">Keyboard</button>` : `${b('gm-btn gm-pill gm-sel', 'select', 'Select', 'Select')}${b('gm-btn gm-pill gm-sta', 'start', 'Start', 'Start')}`}
    <p class="gm-keys">${SYS[k].say}</p>`;
  return el;
}
// the screen as large as fits, in the console's own shape; whole steps on an ordinary-sharpness screen so the dots stay even
function fit() {
  if (!pl) return;
  const kind = kindOf(pl.g.name); const [w, h] = SYS[kind].screen; const area = pl.el.querySelector('.gm-screen');
  const aw = area.clientWidth; const ah = area.clientHeight; if (!aw || !ah) return;
  let k = Math.min(aw / w, ah / h); const dpr = Math.min(3, devicePixelRatio || 1);
  if (dpr < 2 && k >= 2 && w < 300) k = Math.floor(k); // the small consoles; a television picture fills what there is
  const cw = Math.max(1, Math.round(w * k)); const ch = Math.max(1, Math.round(h * k));
  pl.canvas.style.width = `${cw}px`; pl.canvas.style.height = `${ch}px`;
  try { pl.n?.resize({ width: Math.round(cw * dpr), height: Math.round(ch * dpr) }); } catch { /* the engine keeps its last size */ }
}
const say = (text, ms = 1600) => { if (!pl) return; const s = pl.el.querySelector('.gm-said'); s.textContent = text; clearTimeout(pl.sayT); if (ms) pl.sayT = setTimeout(() => { s.textContent = ''; }, ms); };
function press(key, down, player = 1) {
  if (!pl?.n) return;
  const id = player === 2 ? `2${key}` : key;
  if (down === !!pl.held[id]) return; pl.held[id] = down;
  const what = player === 2 ? { button: key, player } : key;
  try { if (down) pl.n.pressDown(what); else pl.n.pressUp(what); } catch { /* not started yet */ }
}
const letGo = () => { for (const id of Object.keys(pl.held)) if (pl.held[id]) press(id.replace(/^2/, ''), false, id[0] === '2' ? 2 : 1); };
// Backwards, for as long as it is held.
function back(on) {
  if (!pl?.n || pl.dos || !!pl.back === on || (on && pl.paused)) return; pl.back = on;
  if (on && pl.fast) fast(false);
  try { const e = pl.n.getEmulator(); if (on) e.keyboardDown('KeyR'); else e.keyboardUp('KeyR'); } catch {}
  pl.el.querySelector('[data-act="back-in-time"]')?.classList.toggle('on', on);
  say(on ? 'Going back…' : '', on ? 0 : 1);
}
// Game controllers, looked at once per picture. The places of the buttons count, not their letters: right is A, bottom is B.
// The two triggers are back in time and fast. The first controller is player 1, the second player 2 (consoles with two).
const PAD = ['b', 'a', 'y', 'x', 'l', 'r', null, null, 'select', 'start', null, null, 'up', 'down', 'left', 'right'];
const PAD_TWO = { y: 'b', x: 'a' }; // consoles with only A and B
const PAD_DOS = { b: 'ctrl', a: 'alt', y: 'space', x: 'enter', select: 'esc', start: 'enter', l: 'y', r: 'n' };
function pads() {
  const p = pl; if (!p?.n) return;
  const kind = kindOf(p.g.name); const list = [...(navigator.getGamepads?.() || [])].filter((g) => g && g.connected && g.buttons.length >= 8).slice(0, SYS[kind].two ? 2 : 1);
  if (list.length !== (p.padCount || 0)) { if (list.length > (p.padCount || 0)) say(list.length > 1 ? 'Second controller: player 2' : 'Controller connected', 2400); p.padCount = list.length; }
  const want = {}; let rew = false; let quick = false;
  list.forEach((g, i) => {
    g.buttons.forEach((bt, n) => { if (!bt.pressed) return; if (n === 6) rew = true; if (n === 7) quick = true; let key = PAD[n]; if (!key) return; if (kind === 'dos') key = PAD_DOS[key] || key; else if (kind === 'gb' || kind === 'gbc' || kind === 'nes' || kind === 'gba') key = PAD_TWO[key] || key; want[`${i + 1}${key}`] = true; });
    const [x = 0, y = 0] = g.axes; if (x < -0.5) want[`${i + 1}left`] = true; if (x > 0.5) want[`${i + 1}right`] = true; if (y < -0.5) want[`${i + 1}up`] = true; if (y > 0.5) want[`${i + 1}down`] = true;
  });
  const had = p.pad || {}; p.pad = want;
  if (p.paused || p.menu) return;
  for (const id of new Set([...Object.keys(had), ...Object.keys(want)])) if (!!had[id] !== !!want[id]) press(id.slice(1), !!want[id], Number(id[0]));
  if (rew !== !!p.padRew) { p.padRew = rew; back(rew); }
  if (quick !== !!p.padFast) { p.padFast = quick; if (!p.dos) fast(quick); }
}
function hold(on) { // pause and carry on (a menu, another app in front)
  if (!pl?.n || pl.paused === on) return; pl.paused = on;
  if (on) { back(false); letGo(); }
  try { if (on) pl.n.pause(); else pl.n.resume(); } catch {}
}
// Fast forward and sound are switches inside the engine, and it takes one order at a time: two sent together count as
// one. So orders wait in a line, a fifth of a second apart, and two of the same that are both still waiting cancel out
// (a quick tap of Space leaves the speed as it was).
function order(cmd) {
  const p = pl; if (!p?.n) return;
  const i = p.orders.indexOf(cmd);
  if (i >= 0) { p.orders.splice(i, 1); return; }
  p.orders.push(cmd);
  if (p.ordering) return; p.ordering = true;
  const step = () => {
    if (pl !== p || !p.orders.length) { p.ordering = false; return; }
    try { p.n.sendCommand(p.orders.shift()); } catch {}
    setTimeout(step, 200);
  };
  step();
}
function fast(on) {
  if (!pl?.n || pl.dos || pl.fast === on) return; pl.fast = on;
  order('FAST_FORWARD');
  const b = pl.el.querySelector('[data-act="fast"]'); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
}
function sound(on) {
  if (!pl?.n || pl.sound === on) return; pl.sound = on;
  order('MUTE');
  const b = pl.el.querySelector('[data-act="sound"]'); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('off', !on);
  D.store.set('lair.games.quiet', !on);
}
const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const blank = (a) => { const v = a[0]; for (let i = 1; i < a.length; i++) if (a[i] !== v) return false; return true; };
// Look at what the game has saved; when it changed, keep it here and send it to the PC.
async function look() {
  const p = pl; if (!p?.n || p.noSave || p.looking) return p?.looking;
  p.looking = (async () => {
    try {
      const blob = await Promise.race([p.n.saveSRAM(), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (!bytes.length || same(bytes, p.last) || (!p.last && blank(bytes))) return;
      p.last = bytes;
      if (await keepSave(p.g.name, { blob: new Blob([bytes], { type: 'application/octet-stream' }), at: Date.now(), sent: false, pc: '' }).catch(() => false)) {
        if (pl === p) say('Saved');
        if (!pcOff) sendSave(p.g.name);
      }
    } catch (e) { if (e?.message !== 'slow') p.misses = (p.misses || 0) + 1; if (p.misses > 3) p.noSave = true; } // a game with nothing to save
    finally { p.looking = null; }
  })();
  return p.looking;
}
async function play(g) {
  if (pl) return;
  const el = build(g); document.body.append(el); document.body.classList.add('gaming');
  const kind = kindOf(g.name); const keyMap = { ...KEYS, ...(SYS[kind].keys || {}) };
  const p = pl = { g, el, dos: kind === 'dos', canvas: el.querySelector('.gm-canvas'), n: null, held: {}, orders: [], paused: false, fast: false, sound: true, last: null, off: [] };
  const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); p.off.push(() => t.removeEventListener(ev, fn, opt)); };
  fit();
  on(window, 'resize', fit);
  const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null; ro?.observe(el.querySelector('.gm-screen')); p.off.push(() => ro?.disconnect());
  // ---- the top bar ----
  on(el.querySelector('.gm-top'), 'click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    if (act === 'back') stop();
    if (act === 'fast') fast(!p.fast);
    if (act === 'keys') p.n?.keyboard?.(el, e.target.closest('[data-act]'));
    if (act === 'sound') sound(!p.sound);
    if (act === 'full') full();
    if (act === 'more') menu();
  });
  const rw = el.querySelector('[data-act="back-in-time"]'); // held, not pressed
  if (rw) {
    on(rw, 'pointerdown', (e) => { e.preventDefault(); try { rw.setPointerCapture(e.pointerId); } catch {} back(true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(rw, ev, () => back(false));
    on(rw, 'contextmenu', (e) => e.preventDefault());
  }
  on(el, 'click', (e) => { if (e.target.closest('.gm-kbb') && p.n) p.n.keyboard?.(el, e.target.closest('.gm-kbb')); });
  let looks = 0; const eye = () => { if (pl !== p) return; pads(); looks = requestAnimationFrame(eye); }; looks = requestAnimationFrame(eye); p.off.push(() => cancelAnimationFrame(looks));
  // ---- keys ----
  on(window, 'keydown', (e) => {
    if (pl !== p || p.menu || !e.isTrusted) return;
    if (e.target.closest?.('input, textarea, select')) return;
    if (p.dos) { if (p.n?.key(e.code, true)) { e.preventDefault(); e.stopPropagation(); } return; } // every key is the game's
    if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); if (document.fullscreenElement) document.exitFullscreen?.(); else stop(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) fast(true); return; }
    if (e.code === 'KeyF') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) full(); return; }
    if (e.code === 'KeyM') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) sound(!p.sound); return; }
    if (e.code === 'KeyR') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) back(true); return; }
    const key = keyMap[e.code]; if (!key) return;
    e.preventDefault(); e.stopPropagation(); press(key, true);
  }, true);
  on(window, 'keyup', (e) => {
    if (pl !== p || !e.isTrusted) return;
    if (p.dos) { p.n?.key(e.code, false); return; }
    if (e.code === 'Space') { fast(false); return; }
    if (e.code === 'KeyR') { back(false); return; }
    const key = keyMap[e.code]; if (key) { e.stopPropagation(); press(key, false); }
  }, true);
  on(window, 'blur', () => { if (pl !== p) return; back(false); letGo(); p.n?.key?.('', false); if (p.fast) fast(false); });
  // ---- buttons on the glass ----
  for (const btn of el.querySelectorAll('.gm-btn')) {
    const key = btn.dataset.key;
    const up = () => { btn.classList.remove('down'); press(key, false); };
    on(btn, 'pointerdown', (e) => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch {} btn.classList.add('down'); press(key, true); });
    on(btn, 'pointerup', up); on(btn, 'pointercancel', up); on(btn, 'lostpointercapture', up);
    on(btn, 'contextmenu', (e) => e.preventDefault());
  }
  // the direction pad is one piece: the thumb can slide from one way to the next, and the corners press two at once
  const pad = el.querySelector('.gm-dpad'); let padId = null;
  const aim = (e) => {
    const r = pad.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5;
    const dead = 0.12; const far = Math.hypot(x, y) > dead; const a = Math.atan2(y, x) * 180 / Math.PI; // 0 right, 90 down
    const want = { right: far && Math.abs(a) < 67.5, left: far && Math.abs(a) > 112.5, down: far && a > 22.5 && a < 157.5, up: far && a < -22.5 && a > -157.5 };
    for (const d of ['up', 'down', 'left', 'right']) { press(d, want[d]); pad.classList.toggle(`go-${d}`, want[d]); }
  };
  const rest = () => { padId = null; for (const d of ['up', 'down', 'left', 'right']) { press(d, false); pad.classList.remove(`go-${d}`); } };
  on(pad, 'pointerdown', (e) => { e.preventDefault(); padId = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch {} aim(e); });
  on(pad, 'pointermove', (e) => { if (e.pointerId === padId) aim(e); });
  on(pad, 'pointerup', (e) => { if (e.pointerId === padId) rest(); }); on(pad, 'pointercancel', rest); on(pad, 'lostpointercapture', (e) => { if (e.pointerId === padId) rest(); });
  on(el, 'contextmenu', (e) => { if (TOUCH) e.preventDefault(); });

  // ---- start ----
  try {
    const [rom, rec, engineOf] = await Promise.all([gameFile(g), saveFor(g).catch(() => null), p.dos ? import(DOS_JS) : loadEngine()]);
    if (pl !== p) return; // closed while it was getting ready
    if (rec) p.last = new Uint8Array(await rec.blob.arrayBuffer());
    const [w, h] = SYS[kind].screen;
    const n = p.dos ? await startDos(engineOf, p, g, rom, rec) : await engineOf.launch({
      core: SYS[kind].core, element: p.canvas, respondToGlobalEvents: false, size: { width: w * 2, height: h * 2 },
      rom: { fileName: `game.${extOf(g.name)}`, fileContent: rom },
      ...(rec ? { sram: { fileName: 'game.srm', fileContent: rec.blob } } : {}),
      retroarchConfig: CONFIG, ...(SYS[kind].core === 'mgba' ? { retroarchCoreConfig: { mgba_sgb_borders: 'OFF' } } : {}),
    });
    if (pl !== p) { try { n?.exit({ removeCanvas: false }); } catch {} return; }
    if (!n) return stop(); // nothing was chosen to start
    p.n = n; el.classList.add('on'); fit();
    if (D.store.get('lair.games.quiet')) sound(false);
    meta[g.name] = { ...(meta[g.name] || {}), at: Date.now() }; D.store.set(META, meta);
    p.timer = setInterval(() => { if (!p.paused && !p.back) look(); }, p.dos ? 20_000 : 8000);
    try { p.lock = await navigator.wakeLock?.request('screen'); } catch { /* not on this browser */ }
    if (document.visibilityState === 'hidden') hold(true);
  } catch (e) {
    if (pl !== p) return;
    const t = el.querySelector('.gm-wait-t');
    t.textContent = e?.offline ? 'Your PC is asleep, and this game is not kept on this device yet.' : e instanceof TypeError ? 'The player could not be fetched. Check your connection and try again.' : (e?.message || 'This game could not be started.');
    el.classList.add('failed');
  }
}
// A DOS game is a folder of programs in a .zip; which one starts it is asked once and remembered on this device.
async function startDos(m, p, g, rom, rec) {
  const all = await m.list(rom); const own = all.some((x) => x.name === '.jsdos/dosbox.conf'); const can = m.starters(all);
  let run = meta[g.name]?.run;
  if (!own && !can.some((x) => x.name === run)) {
    if (!can.length) throw new Error('There is no program in this .zip that DOS could start (.exe, .com or .bat).');
    run = can.length === 1 ? can[0].name : await new Promise((yes) => {
      p.menu = true; const end = (v) => { p.menu = false; yes(v); };
      D.actionSheet('What starts this game?', can.slice(0, 14).map((x) => ({ label: x.name.replaceAll('/', ' › '), icon: 'playf', run: () => end(x.name) })));
      D.onSheetClose(() => setTimeout(() => end(null), 60));
    });
    if (!run) return null;
    meta[g.name] = { ...(meta[g.name] || {}), run }; D.store.set(META, meta);
  }
  if (pl !== p) return null;
  return m.launch({ canvas: p.canvas, zip: rom, save: rec?.blob || null, run: own ? null : run });
}
function full() {
  if (!pl) return;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (pl.el.requestFullscreen?.() || Promise.reject()).catch(() => say('Full screen is not there on this device'));
}
function menu() {
  const p = pl; if (!p) return;
  p.menu = true; hold(true);
  const done = () => { if (pl === p) { p.menu = false; if (document.visibilityState !== 'hidden') hold(false); } };
  D.actionSheet(tidy(p.g.name), [
    { label: 'Carry on', icon: 'playf', run: () => {} },
    { label: 'Start the game again', icon: 'refresh', run: async () => { if (!(await D.showConfirm('Start again?', 'The game goes back to its title screen. What you saved inside the game stays.', 'Start again'))) return; if (p.dos) { const { g } = p; await stop(); play(g); return; } try { p.n?.restart(); p.paused = false; } catch {} } },
    { label: 'Save a copy of its save file', icon: 'save', run: () => saveOut(p.g) },
    { label: 'Leave the game', icon: 'x', run: () => stop() },
  ]);
  D.onSheetClose?.(() => setTimeout(done, 0));
  if (!D.onSheetClose) setTimeout(done, 0);
}
// Close the player: the last save is read out first, then goes to the PC.
async function stop() {
  const p = pl; if (!p || p.stopping) return; p.stopping = true;
  clearInterval(p.timer);
  if (p.n) { try { await look(); } catch {} }
  pl = null;
  for (const fn of p.off) { try { fn(); } catch {} }
  try { p.lock?.release(); } catch {}
  if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch {} }
  try { p.n?.exit({ removeCanvas: false }); } catch { /* already gone */ }
  p.el.remove(); document.body.classList.remove('gaming');
  if (!pcOff) sendSave(p.g.name);
  if (D.current() === 'games') { paintShelf(); keptList().then((s) => { keptNames = s; paintShelf(); }).catch(() => {}); }
}
