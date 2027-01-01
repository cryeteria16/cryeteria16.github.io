// js/phone.js
// Settings › iPhone (Dec 2026): ONE key for everything the owner's
// iPhone does with The Lair, kept by the helper (doc 'drivekey'): Share to The Lair (the share sheet), the photo backup Shortcut, and a Home Screen
// widget (the free Scriptable app). The owner can see the key again here, switch it off or make a new one.
// Photo backup runs by itself (15 Dec 2026): two
// automations (charger connected, Camera closed) run the Shortcut; the PC keeps where it got to (/api/photos/backup/auto).
// Drawn with the Settings page's own styles (css/admin.css).
const API = 'https://api.ibadhasan.com';
const VAULT = 'https://vault.ibadhasan.com';
const HOME = 'https://home.ibadhasan.com:8443'; // the PC's home Wi-Fi door (lair-server lan.js): no 95 MB limit there

// el: where to draw. D: { edge(path, options) -> JSON, pc(path, options) -> JSON (the PC), esc, ago(ms) }.
export async function mount(el, D, { section = '' } = {}) {
  el.innerHTML = '<p class="note">Checking…</p>';
  let k = { on: false };
  try { k = await D.edge('/drives/key'); } catch (e) { el.innerHTML = `<p class="note">${D.esc(e.message)}</p>`; return; }
  let openSec = section;
  const esc = D.esc;
  const copyRow = (label, value, note = '') => `<div class="row"><span class="meta"><span>${esc(label)}</span><small class="ph-mono">${esc(value)}</small>${note ? `<small>${note}</small>` : ''}</span><button class="edit" type="button" data-copy="${esc(value)}">Copy</button></div>`;

  const paint = () => {
    const tok = k.token || '';
    const auth = tok ? `Bearer ${tok}` : 'Bearer (your key)';
    const keyBox = !k.on ? `<p class="note">One key lets your iPhone send shared things, new photos and widget questions to The Lair. It can't open or delete anything.</p><button class="btn" type="button" id="ph-new">Make the key</button>`
      : `<section class="group">${tok ? copyRow('Your key', tok, k.used ? `last used ${esc(D.ago(k.used))}` : 'not used yet') : '<div class="row"><span class="meta"><span>Key is on</span><small>Made before it could be shown again: make a new key to see it here.</small></span></div>'}</section>
        <div class="ph-two"><button class="btn btn-glass" type="button" id="ph-new">Make a new key</button><button class="btn btn-glass danger" type="button" id="ph-off">Switch off</button></div>`;
    const sec = (id, title, inner) => `<details class="howto ph-sec" data-sec="${id}"${openSec === id ? ' open' : ''}><summary>${esc(title)}</summary>${inner}</details>`;
    const need = k.on && tok ? '' : '<p><i>Make the key above first: the steps then show it filled in.</i></p>';

    const share = `${need}<p>One Shortcut in the iPhone's share sheet: a link or text goes to <b>Send</b> (the list there); a photo, PDF or any file goes to the Vault, in <b>Files › From iPhone</b> (that one needs the PC on). Up to about 95 MB a file.</p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>The Lair</b>. Tap <b>ⓘ</b>: turn on <b>Show in Share Sheet</b>. Tap the input line: <b>Text, URLs, Images, Media, Files</b>; if there's no input: <b>Get Clipboard</b>.</li>
        <li>Add <b>Choose from Menu</b> with two items: <b>Clipboard</b>, <b>Vault</b>.</li>
        <li>Under <b>Clipboard</b>: <b>Get Contents of URL</b> with the Clipboard URL below. Method <b>POST</b>, Header <b>Authorization</b> = the value below, Request Body <b>JSON</b>, a <b>Text</b> field named <b>text</b> = <b>Shortcut Input</b>.</li>
        <li>Under <b>Vault</b>: <b>Get Contents of URL</b> with the Vault URL, then put <b>Shortcut Input</b> right after it and tap it › <b>Name</b>. Method <b>POST</b>, the same header, Request Body <b>File</b> = <b>Shortcut Input</b>.</li>
        <li>After the menu: <b>Show Notification</b> "Sent to The Lair".</li>
      </ol>
      <section class="group">${copyRow('Clipboard URL', `${API}/phone/note?to=clipboard`)}${copyRow('Vault URL', `${VAULT}/api/phone/file?name=`)}${copyRow('Authorization', auth)}</section>
      <p>Then in any app: Share › <b>The Lair</b> › pick where. Clipboard (the list on the Send page) works with the PC off.</p>`;

    // Save from link, from the share sheet (20 Dec 2026): the PC fetches it; a video shows in Watchables, sound in Music
    const grab = `${need}<p>In YouTube, Instagram, Safari or any app: Share › <b>Save to Lair</b>, pick video or MP3, and your PC saves it: a video shows in Watchables › Stash, a song in Music. Needs the PC on.</p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>Save to Lair</b>. Tap <b>ⓘ</b>: turn on <b>Show in Share Sheet</b>. Tap the input line: <b>URLs, Text</b>; if there's no input: <b>Get Clipboard</b>.</li>
        <li>Add <b>Choose from Menu</b> with the items <b>Video</b>, <b>Video 720p</b>, <b>MP3</b>.</li>
        <li>Under each: <b>Get Contents of URL</b> with the Save URL below. Method <b>POST</b>, Header <b>Authorization</b> = the value below, Request Body <b>JSON</b> with two <b>Text</b> fields: <b>url</b> = <b>Shortcut Input</b>, and <b>as</b> = <b>mp4</b> under Video, <b>mp4-720</b> under Video 720p, <b>mp3</b> under MP3.</li>
        <li>After the menu: <b>Show Notification</b> with <b>Contents of URL</b>, so it says "Your PC is saving it."</li>
      </ol>
      <section class="group">${copyRow('Save URL', `${VAULT}/api/phone/grab`)}${copyRow('Authorization', auth)}</section>
      <p>One video or song per share; a playlist link saves only the one video it points at.</p>`;

    // Throw to the PC (27 Dec 2026): what was copied opens on the PC, or waits on its clipboard; an NFC tag can start it
    const toss = `${need}<p>Copy something on your iPhone, touch the tag by your PC, and it is there: a link opens in the PC's browser, words are ready to paste (Ctrl+V). Needs the PC on. For pictures and files use <b>Share to The Lair</b> above.</p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>Throw to PC</b>. Add <b>Get Clipboard</b>.</li>
        <li>Add <b>Get Contents of URL</b> with the Throw URL below. Tap <b>›</b>: Method <b>POST</b>, Header <b>Authorization</b> = the value below, Request Body <b>JSON</b>, a <b>Text</b> field named <b>text</b> = <b>Clipboard</b>.</li>
        <li>Add <b>Show Notification</b> with <b>Contents of URL</b>, so it says "Opened on your PC."</li>
        <li>The tag: Shortcuts › <b>Automation</b> › <b>+</b> › <b>NFC</b> › <b>Scan</b>, hold the top of the phone to the tag, name it. <b>Run Immediately</b> › <b>Next</b> › <b>Run Shortcut</b> › <b>Throw to PC</b>. Any empty tag works, nothing is written on it.</li>
      </ol>
      <section class="group">${copyRow('Throw URL', `${VAULT}/api/phone/throw`)}${copyRow('Authorization', auth)}</section>
      <p>No tag yet? Run it from the Action Button, Control Centre or Back Tap. The first run asks to allow the clipboard and the address: choose <b>Always Allow</b>. The phone has to be unlocked, and a tag does not read through a metal desk or case.</p>`;

    const backup = `${need}<p>New photos and videos go to your PC by themselves, into Photos › iPhone › their month, at full quality: whenever you plug in to charge and whenever you close the Camera, on Wi-Fi only. Your PC remembers where it got to, so if it was off, the next time catches up. Ones already there are skipped.</p>
      <div id="ab-status" class="ab-status"></div>
      <p><b>1. The Shortcut</b></p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>Back up to Lair</b>.</li>
        <li>Add <b>Get Network Details</b> (Wi-Fi, <b>Network Name</b>). Add <b>If</b>: Network Details <b>does not have any value</b>; inside it <b>Stop This Shortcut</b>. (So it never uses mobile data.)</li>
        <li>Add another <b>If</b>: Network Details <b>is</b> your home Wi-Fi's name. Inside it a <b>Text</b> with the Home address below; under <b>Otherwise</b> a <b>Text</b> with the Internet address. After <b>End If</b>, the right address for where you are is the <i>If Result</i>. (At home big videos go straight to the PC over Wi-Fi.)</li>
        <li>Add <b>Get Contents of URL</b>: the <i>If Result</i>, then the Since path below. Tap <b>›</b>, Headers: <b>Authorization</b> = the value below.</li>
        <li>Add <b>Adjust Date</b>: <b>Subtract</b>, the <i>Contents of URL</i>, <b>seconds</b>, from <b>Current Date</b>.</li>
        <li>Add <b>Find Photos</b>: <b>All Photos</b> where <b>Date Taken is after</b> the <i>Adjusted Date</i>. Sort by <b>Date Taken</b>, <b>Oldest First</b>.</li>
        <li>Add <b>Repeat with Each</b> (Photos). Inside it:
          <br>a. <b>Format Date</b>: Repeat Item › <b>Date Taken</b>, format <b>ISO 8601</b>, <b>Include Time</b> on.
          <br>b. <b>Get Contents of URL</b>: the <i>If Result</i>, the Note path, then Repeat Item › <i>Name</i>, then <code>&amp;taken=</code>, then the <i>Formatted Date</i>. Method <b>POST</b>, the same header. (The PC answers <b>send</b>, or <b>skip</b> when it already has it.)
          <br>c. <b>If</b>: Contents of URL <b>is</b> <code>send</code>. Inside it <b>Get Contents of URL</b>: the <i>If Result</i>, the Upload path, then Repeat Item › <i>Name</i>, then <code>&amp;taken=</code>, then the <i>Formatted Date</i>. Method <b>POST</b>, the same header, Request Body <b>File</b> = Repeat Item.
        </li>
        <li>Wherever a step says <i>If Result</i>, pick the one from the second If (the address).</li>
      </ol>
      <section class="group">${copyRow('Home address', HOME, 'only works on your home Wi-Fi')}${copyRow('Internet address', VAULT)}${copyRow('Since path', '/api/photos/backup/since?as=seconds')}${copyRow('Note path', '/api/photos/backup/expect?name=')}${copyRow('Upload path', '/api/photos/backup/upload?name=')}${copyRow('Authorization', auth)}</section>
      <p><b>2. Make it run by itself</b></p>
      <ol>
        <li>Shortcuts › <b>Automation</b> › <b>+</b> › <b>Charger</b> › <b>Is Connected</b> › <b>Run Immediately</b>, and turn <b>Notify When Run</b> off › <b>Next</b> › <b>Run Shortcut</b> › <b>Back up to Lair</b>.</li>
        <li>A second one the same way: <b>App</b> › <b>Camera</b> › <b>Is Closed</b> (only that) › <b>Run Immediately</b> › Run Shortcut › <b>Back up to Lair</b>.</li>
      </ol>
      <p>You can still run it by hand from Shortcuts. The iPhone gives a run a limited time, so after a busy day it can take a couple of runs to finish; each run picks up where the last stopped. Live Photos arrive as still photos. Videos of any size go at home. Away from home, ones over about 95 MB can't go through the internet: they wait and go by themselves the next time it runs at home (listed above meanwhile).</p>`;

    // Plug the iPhone into the PC and its new photos copy themselves (27 Dec 2026; the PC side is lair-server iphone.js)
    const cable = `<p>Plug this iPhone into your PC with the cable and unlock it. New photos and videos copy to the Gallery by themselves, each one is checked, and you get a notification when they are safe. Nothing on the iPhone is changed or deleted. What is already on the PC is not copied again.</p><div id="pc-status"></div>`;

    const widget = `${need}<p>A widget for your iPhone's Home Screen: whether the PC is on, and how full its storage is. The medium and large sizes also have <b>buttons that work right there</b>: Quiet (notifications off and on), Sort Incoming into the Gallery, and on the large one Restart The Lair (it asks for a second tap). A tap anywhere else opens The Lair. iOS decides when it refreshes by itself (about every half hour).</p>
      <ol>
        <li>Install <a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a> (free) from the App Store.</li>
        <li>Tap <b>Copy the script</b> below. In Scriptable tap <b>+</b>, paste, and name it <b>The Lair</b> (tap the title).</li>
        <li>On the Home Screen: press and hold › <b>Edit</b> › <b>Add Widget</b> › <b>Scriptable</b> › a size › add it. Press and hold it › <b>Edit Widget</b> › Script: <b>The Lair</b>.</li>
      </ol>
      ${tok ? '<button class="btn" type="button" id="ph-script">Copy the script</button>' : ''}
      <p><b>A widget of album covers.</b> Add another Scriptable widget (the wide or the large one), choose Script: <b>The Lair</b>, and type this in its <b>Parameter</b>. It shows the albums you played last; tap a cover to open that album. The small size shows one cover.</p>
      <section class="group">${copyRow('Album covers', 'covers')}</section>
      <p>Have the widget already? Open <b>The Lair</b> in Scriptable, select everything, and paste the new script over it. The buttons need the newest Scriptable, so update it in the App Store if they don't show.</p>
      <p>The script holds your key. A new key means pasting the script again.</p>`;

    // The Lock Screen, the Action Button, Control Centre and Back Tap (26 Dec 2026): the same script does all of it
    const lockHtml = `${need}<p>Small widgets under the clock, and a line above it: whether the PC is on, and how full its storage is. They use the same script as the Home Screen widget, so copy that one first (above).</p>
      <ol>
        <li>Press and hold the Lock Screen › <b>Customise</b> › <b>Lock Screen</b>. Tap the space under the clock, or the date above it.</li>
        <li>Pick <b>Scriptable</b>: the round one, the wide one, or the line. Then tap the widget and choose Script: <b>The Lair</b>.</li>
        <li>Left as it is, it says whether the PC is on. For the round one to show the storage instead, type this in its <b>Parameter</b>:</li>
      </ol>
      <section class="group">${copyRow('Storage used', 'storage')}</section>
      <p>iOS refreshes these when it likes, about every half hour.</p>`;

    const buttons = `${need}<p>One press for something in The Lair, without opening anything. Copy the script first (Home Screen widget, above). Then each button is a Shortcut with two steps.</p>
      <ol>
        <li>Shortcuts › <b>+</b>. Add Scriptable’s <b>Run Script</b>. Script: <b>The Lair</b>. Parameter: one of the words below. If it shows <b>Run In App</b>, switch that off.</li>
        <li>Add <b>Show Notification</b>, with the result of Run Script as its text. Give the Shortcut a name, such as Quiet.</li>
        <li><b>Action Button</b>: iPhone Settings › Action Button › swipe to <b>Shortcut</b> › choose it.<br><b>Control Centre</b> (iOS 18 or newer): open it, press and hold an empty spot › <b>Add a Control</b> › <b>Shortcut</b> › choose it.<br><b>Back Tap</b>: iPhone Settings › Accessibility › Touch › <b>Back Tap</b> › Double Tap › choose it.</li>
      </ol>
      <section class="group">${copyRow('Notifications quiet, or on again', 'Quiet')}${copyRow('File what is waiting into the Gallery', 'Sort Incoming')}${copyRow('Get the PC ready for this iPhone’s screen', 'Screen')}${copyRow('Switch the PC’s monitor off', 'Monitor off')}${copyRow('Switch the monitor on', 'Monitor on')}${copyRow('Is the PC on, and how full is it', 'Status')}</section>
      <p><b>One button for all of them:</b> in a new Shortcut add <b>List</b> with the words you want, then <b>Choose from List</b>, then <b>Run Script</b> with <i>Chosen Item</i> as the Parameter, then <b>Show Notification</b>.</p>`;

    // The Vault in the iPhone's own Files app (31 Dec 2026): Windows' file sharing, home network only, with a sign-in of its own
    const filesHtml = `<p>Your Files folder from the Vault, in the iPhone’s own <b>Files</b> app beside iCloud Drive. Most apps can then open from it and save into it. At home on Wi-Fi only, with the PC on.</p>
      <ol>
        <li>Open <b>Files</b> › <b>Browse</b>. Tap <b>•••</b> at the top › <b>Connect to Server</b>.</li>
        <li>Server: the address below. Tap <b>Connect</b>.</li>
        <li>Choose <b>Registered User</b>, and type the name and password made on the PC for file sharing. They are not your Lair sign-in. The iPhone remembers them.</li>
        <li>Open <b>Files</b>. It now stays in Browse, under Shared.</li>
      </ol>
      <section class="group">${copyRow('Server', 'smb://home.ibadhasan.com')}</section>
      <p><b>Deleting there is for good.</b> Something deleted in the Files app does not go to Recently deleted in the Vault.</p>`;

    // Keep (28 Dec 2026, a try-out in Labs, js/keep.js): the line on Home, from anywhere on the iPhone. The same script does it.
    const keepOn = (() => { try { return JSON.parse(localStorage.getItem('lair.labs') || '[]').includes('keep'); } catch { return false; } })();
    const keepHtml = `${need}<p>Say it, share it or type it, and it is in Keep on Home. “Call the garage Thursday at 5” comes back as a notification on Thursday at 5. Works with the PC off, and without signal it waits on the phone and goes the next time.</p>
      <p><b>1. The script.</b> It is the same one as the Home Screen widget. Copied it before 28 December? Copy it again: open <b>The Lair</b> in Scriptable, select everything and paste the new one over it.</p>
      ${tok ? '<button class="btn" type="button" data-script>Copy the script</button>' : ''}
      <p><b>2. Say it, with the Action Button</b></p>
      <ol>
        <li>Shortcuts › <b>+</b>, name it <b>Keep</b>. Add <b>Dictate Text</b>. Tap its arrow and set <b>Stop Listening</b> to <b>After Pause</b>.</li>
        <li>Add Scriptable’s <b>Run Script</b>. Script: <b>The Lair</b>. Parameter: type <b>Keep</b> and a space, then pick <i>Dictated Text</i>. If it shows <b>Run In App</b>, switch that off.</li>
        <li>Add <b>Show Notification</b> with the result of Run Script, so it tells you what it understood.</li>
        <li>iPhone Settings › Action Button › <b>Shortcut</b> › <b>Keep</b>.</li>
      </ol>
      <p><b>3. Share it, from any app</b></p>
      <ol>
        <li>In Scriptable, open <b>The Lair</b>, tap the settings button at the bottom › <b>Share Sheet Inputs</b> › turn on <b>Text</b>, <b>URLs</b> and <b>Images</b>.</li>
        <li>Then in any app: Share › <b>Run Script</b> › <b>The Lair</b>. To have it near the top: Share › <b>Edit Actions</b> › the green plus at Run Script.</li>
      </ol>
      <p><b>4. The widget.</b> Add a Scriptable widget, choose Script: <b>The Lair</b>, and type this in its <b>Parameter</b>. It shows the next things: tap a circle to tick one off, tap + to type something in (it opens Scriptable for a moment). It also fits under the clock on the Lock Screen.</p>
      <section class="group">${copyRow('Next things', 'next')}</section>
      <p>The notifications come to every device that has them on: Settings › Notifications.</p>`;

    el.innerHTML = `${keyBox}
      ${keepOn ? sec('keep', 'Keep: say it, share it, tick it off', keepHtml) : ''}
      ${sec('share', 'Share to The Lair', share)}
      ${sec('grab', 'Save a video or song from a link', grab)}
      ${sec('files', 'The Vault in the Files app', filesHtml)}
      ${sec('throw', 'Throw to the PC', toss)}
      ${sec('backup', 'Back up photos by itself', backup)}
      ${sec('cable', 'Plug in, and it’s saved', cable)}
      ${sec('widget', 'Home Screen widget', widget)}
      ${sec('lock', 'Lock Screen widgets', lockHtml)}
      ${sec('buttons', 'Action Button, Control Centre and Back Tap', buttons)}
      ${sec('logos', 'Your own logos for the apps', '<div id="ph-logos"><p class="note">Loading…</p></div>')}`;
  };
  // How the automatic backup is doing, from the PC (only asked when that part is opened)
  const fmtWhen = (t) => { const d = new Date(`${t}+04:00`); return isNaN(d) ? t : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' }); };
  async function autoStatus() {
    const box = el.querySelector('#ab-status'); if (!box || !D.pc) return;
    box.innerHTML = '<p class="note">Asking your PC…</p>';
    let a;
    try { a = await D.pc('/api/photos/backup/auto'); } catch (e) { box.innerHTML = `<p class="note">${esc(e.offline ? 'Your PC is off, so the backup status can’t be shown. It backs up again once the PC is on.' : e.message)}</p>`; return; }
    const today = new Date().toISOString().slice(0, 10);
    const rows = [
      `<div class="row"><span class="meta"><span>${a.checked ? `Last checked ${esc(D.ago(a.checked))}` : 'Not run yet'}</span><small>${a.today ? `${a.today} sent today` : a.last ? `Last sent ${esc(D.ago(a.last))}` : 'Nothing sent yet'}</small></span></div>`,
      `<label class="row field"><span>${a.started ? 'Next run sends photos taken after' : 'The first run sends photos taken after'} ${esc(fmtWhen(a.after))}. To start from another day, pick it:</span><span class="ab-from"><input type="date" id="ab-day" max="${today}" value="${esc(a.after.slice(0, 10))}"><button class="edit" type="button" id="ab-set">Start from this day</button></span></label>`,
    ];
    if (!a.home) rows.push('<div class="row"><span class="meta"><span>Home Wi-Fi lane is off</span><small>Your PC isn\u2019t opening its home Wi-Fi door right now, so at home the Shortcut can\u2019t reach the Home address. Until it\u2019s back, use the Internet address in both Texts.</small></span></div>');
    const names = (list) => `${list.slice(0, 8).map((w) => esc(`${w.name}${w.taken ? ` (${fmtWhen(w.taken)})` : ''}`)).join(', ')}${list.length > 8 ? ` and ${list.length - 8} more` : ''}`;
    const files = (n) => `${n} ${n === 1 ? 'file' : 'files'}`;
    const later = a.home ? a.wait.filter((w) => w.away) : []; const lost = a.wait.filter((w) => !later.includes(w));
    if (later.length) rows.push(`<div class="row"><span class="meta"><span>Waiting for home Wi-Fi: ${files(later.length)}</span><small>Too big for the internet, or the run was cut short. They go by themselves the next time it runs at home: ${names(later)}.</small></span></div>`);
    if (lost.length) rows.push(`<div class="row"><span class="meta"><span>Not sent: ${files(lost.length)}</span><small>Too big for the internet, or the run was cut short. Send ${lost.length === 1 ? 'it' : 'them'} with <a href="/backup">Phone backup</a>: ${names(lost)}.</small></span><button class="edit" type="button" id="ab-clear">Clear</button></div>`);
    box.innerHTML = `<section class="group">${rows.join('')}</section>`;
  }
  async function cableStatus() {
    const box = el.querySelector('#pc-status'); if (!box || !D.pc) return; box.innerHTML = '<p class="note">Asking your PC…</p>';
    let a; try { a = await D.pc('/api/iphone'); } catch (e) { box.innerHTML = `<p class="note">${esc(e.offline ? 'Your PC is off.' : e.message)}</p>`; return; }
    const l = a.last; const many = l ? [l.photos && `${l.photos} photo${l.photos === 1 ? '' : 's'}`, l.videos && `${l.videos} video${l.videos === 1 ? '' : 's'}`].filter(Boolean).join(' and ') : '';
    const line = a.state === 'copying' ? `Copying: ${a.done} of ${a.total}` : a.state === 'locked' ? 'Waiting for you to unlock the iPhone' : a.state === 'looking' ? 'Looking at what is new' : !l ? 'Not used yet' : l.locked ? 'Last time the iPhone stayed locked' : many ? `${many} copied and checked` : l.ok ? 'Nothing was new' : 'It did not finish';
    const rest = l ? (l.left || 0) + (l.bad || 0) : 0;
    box.innerHTML = `<section class="group"><div class="row"><span class="meta"><span>${esc(line)}</span><small>${typeof a.plugged === 'boolean' ? (a.plugged ? 'The iPhone is plugged in now. ' : 'The iPhone is not plugged in. ') : ''}${l ? `Last copy ${esc(D.ago(l.at))}${rest ? `. ${rest} still to go: plug it in again` : ''}` : 'It starts the next time you plug the iPhone in'}</small></span></div><label class="row"><span>Copy when plugged in</span><input type="checkbox" class="switch" id="pc-cable"${a.on ? ' checked' : ''}></label></section>`;
    box.querySelector('#pc-cable').addEventListener('change', async (e) => { const c = e.target; try { await D.pc('/api/iphone', { method: 'POST', body: JSON.stringify({ on: c.checked }) }); } catch (err) { c.checked = !c.checked; (window.lairToast || alert)(err.message); } });
  }
  // Your own logos for the apps (js/logos.js, 26 Dec 2026): drawn here, turned into icons by the PC; no key needed
  const drawLogos = () => { const box = el.querySelector('#ph-logos'); if (!box || box.dataset.on) return; box.dataset.on = '1'; import('./logos.js?v=1').then((m) => m.mount(box, { pc: D.pc, esc, vault: VAULT })).catch(() => { delete box.dataset.on; box.innerHTML = '<p class="note">Could not load. Close this part and open it again.</p>'; }); };
  paint();
  if (openSec === 'logos') drawLogos();
  if (openSec === 'backup') autoStatus();
  if (openSec === 'cable') cableStatus();
  el.addEventListener('toggle', (e) => { const d = e.target.closest?.('.ph-sec'); if (d?.open) { openSec = d.dataset.sec; if (d.dataset.sec === 'backup') autoStatus(); if (d.dataset.sec === 'cable') cableStatus(); if (d.dataset.sec === 'logos') drawLogos(); } }, true);
  const copy = async (text, btn, done = 'Copied') => {
    try { await navigator.clipboard.writeText(text); const was = btn.textContent; btn.textContent = done; setTimeout(() => { btn.textContent = was; }, 1500); }
    catch { (window.lairToast || alert)('This browser did not allow copying.'); }
  };
  el.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) return copy(c.dataset.copy, c);
    if (e.target.closest('#ab-set')) {
      const day = el.querySelector('#ab-day')?.value; if (!day) return;
      try { await D.pc('/api/photos/backup/auto', { method: 'POST', body: JSON.stringify({ from: day }) }); autoStatus(); } catch (err) { (window.lairToast || alert)(err.message); }
      return;
    }
    if (e.target.closest('#ab-clear')) {
      try { await D.pc('/api/photos/backup/auto', { method: 'POST', body: JSON.stringify({ clear: true }) }); autoStatus(); } catch (err) { (window.lairToast || alert)(err.message); }
      return;
    }
    const s = e.target.closest('#ph-script, [data-script]');
    if (s) return copy(widgetScript(k.token), s, 'Copied. Paste it in Scriptable.');
    if (e.target.closest('#ph-new')) {
      if (k.on && !await (window.lairAsk || ((m) => Promise.resolve(confirm(m))))('Make a new key? The old key stops working: the Shortcuts and the widget all need the new one.')) return;
      try { const fresh = await D.edge('/drives/key', { method: 'POST', body: '{}' }); k = { on: true, token: fresh.token, used: 0 }; paint(); if (openSec === 'backup') autoStatus(); if (openSec === 'logos') drawLogos(); } catch (err) { (window.lairToast || alert)(err.message); }
    }
    if (e.target.closest('#ph-off')) {
      if (!await (window.lairAsk || ((m) => Promise.resolve(confirm(m))))('Switch off the key? The Shortcuts and the widget stop working until you make a new key.')) return;
      try { await D.edge('/drives/key', { method: 'DELETE' }); k = { on: false }; paint(); } catch (err) { (window.lairToast || alert)(err.message); }
    }
  });
}

// The widget, for Scriptable (plain JavaScript that runs on the iPhone). The key is put in when copied.
function widgetScript(key) {
  return `// The Lair: Home Screen and Lock Screen widgets, and what the Shortcuts buttons run (Scriptable). Made in The Lair › Settings › iPhone.
// Whether the PC is on, how full its storage is, and buttons that work in place.
const KEY = ${JSON.stringify(key || '')};
const API = "${API}/phone/widget";
const PC = "${VAULT}/api/phone/do";
const fm = FileManager.local();
// from a Shortcut (Action Button, Control Centre, Back Tap): one word says what to do. From a widget: which one to show
const ASKED = String((typeof args !== "undefined" && args.shortcutParameter) || "").trim();
const SHOW = String((typeof args !== "undefined" && args.widgetParameter) || "").trim().toLowerCase();
// the widget of covers (Parameter: covers): the albums played last, tap one to open it. Kept on the phone, so it also shows with the PC off
async function covers() {
  const fam = config.widgetFamily || "large", n = fam === "small" ? 1 : fam === "medium" ? 8 : 16, file = fm.joinPath(fm.documentsDirectory(), "lair-covers.json");
  let c = null; try { c = JSON.parse(fm.readString(file)); } catch (e) {}
  if (!c || !c.items || c.items.length < n || Date.now() - c.at > 3 * 3600000) {
    try {
      const r = new Request("${VAULT}/api/phone/covers?n=16"); r.headers = { Authorization: "Bearer " + KEY }; r.timeoutInterval = 20;
      const got = await r.loadJSON(); if (r.response.statusCode === 200 && got.items.length) { c = { at: Date.now(), items: got.items }; fm.writeString(file, JSON.stringify(c)); }
    } catch (e) {}
  }
  const w = new ListWidget(); w.refreshAfterDate = new Date(Date.now() + 3 * 3600000); w.url = "https://ibadhasan.com/lair#music";
  const items = ((c && c.items) || []).slice(0, n);
  if (!items.length) { w.addText("No covers yet. Your PC has to be on once.").font = Font.systemFont(13); return w; }
  const pic = (x) => Image.fromData(Data.fromBase64String(x.img)), link = (x) => "https://ibadhasan.com/lair#album-" + x.id;
  if (fam === "small") { w.setPadding(0, 0, 0, 0); w.backgroundImage = pic(items[0]); w.url = link(items[0]); return w; }
  w.backgroundColor = new Color("#0a0a0c"); w.setPadding(8, 8, 8, 8);
  const wide = Device.screenSize().width, size = Math.floor(((wide >= 428 ? 364 : wide >= 390 ? 338 : 321) - 16 - 18) / 4);
  for (let i = 0; i < items.length; i += 4) {
    if (i) w.addSpacer(6);
    const row = w.addStack(); row.spacing = 6;
    for (const x of items.slice(i, i + 4)) { const s = row.addStack(); s.url = link(x); const im = s.addImage(pic(x)); im.imageSize = new Size(size, fam === "medium" ? Math.min(size, 66) : size); im.cornerRadius = 8; im.applyFillingContentMode(); }
  }
  return w;
}
// ---- Keep: one line for anything. Said (a Shortcut: Keep and the words), shared from another app, typed from the widget, and the widget of what is next (Parameter: next) ----
const KEEP = "${API}/phone/keep", OUTBOX = fm.joinPath(fm.documentsDirectory(), "lair-keep.json"), NEXT = fm.joinPath(fm.documentsDirectory(), "lair-next.json");
const got = typeof args !== "undefined" ? args : {};
const typing = !config.runsInWidget && !!got.queryParameters && got.queryParameters.do === "keep";
const words = [], shots = [];
if (!config.runsInWidget) {
  for (const s of [].concat(got.plainTexts || [], got.urls || [])) if (s && !words.some((x) => x.indexOf(s) >= 0)) words.push(String(s));
  for (const i of got.images || []) shots.push(i);
}
const keeping = /^keep\\b/i.test(ASKED) || typing || (!ASKED && (words.length > 0 || shots.length > 0));
const waiting = () => { try { return JSON.parse(fm.readString(OUTBOX)) || []; } catch (e) { return []; } };
async function tell(body, type, more) {
  const r = new Request(KEEP + (more || "")); r.timeoutInterval = 20; r.headers = { Authorization: "Bearer " + KEY };
  if (body !== undefined) { r.method = "POST"; r.headers = { Authorization: "Bearer " + KEY, "Content-Type": type || "application/json" }; r.body = type ? body : JSON.stringify(body); }
  const a = JSON.parse(await r.loadString()); if (r.response.statusCode !== 200) { const e = new Error(a.error || "The Lair did not take it"); e.said = r.response.statusCode < 500; throw e; }
  fm.writeString(NEXT, JSON.stringify({ at: Date.now(), next: a.next, more: a.more })); return a;
}
const newId = () => "ph" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
// what waited without signal goes first
async function flush() { for (const b of waiting()) { try { await tell(b); } catch (e) { if (!e.said) throw e; } fm.writeString(OUTBOX, JSON.stringify(waiting().filter((x) => x.id !== b.id))); } }
async function keepText(text) {
  const b = { id: newId(), text: text.slice(0, 4000), t: Date.now() };
  try { await flush(); return (await tell(b)).say; }
  catch (e) { if (e.said) return "Not kept. " + e.message; fm.writeString(OUTBOX, JSON.stringify(waiting().concat([b]).slice(-100))); return "No signal. It waits here and goes the next time."; }
}
async function keepShot(img, text) {
  let data = null;
  for (const most of [1600, 1200, 800]) {
    const k = Math.min(1, most / Math.max(img.size.width, img.size.height)), c = new DrawContext();
    c.size = new Size(Math.round(img.size.width * k), Math.round(img.size.height * k)); c.respectScreenScale = false; c.opaque = true;
    c.drawImageInRect(img, new Rect(0, 0, c.size.width, c.size.height)); data = Data.fromJPEG(c.getImage());
    if (data.toBase64String().length < 2200000) break;
  }
  try { return (await tell(data, "image/jpeg", "?id=" + newId() + "&text=" + encodeURIComponent(text.slice(0, 300)))).say; } catch (e) { return "Not kept. " + (e.said ? e.message : "No connection."); }
}
async function keepIt() {
  let text = [ASKED.replace(/^keep\\b[:,]?\\s*/i, "")].concat(words).filter((x) => x).join(" "), said = "";
  if (typing) {
    const a = new Alert(); a.title = "Keep"; a.addTextField("Call the garage Thursday at 5"); a.addAction("Keep"); a.addCancelAction("Cancel");
    if ((await a.presentAlert()) !== 0) return; text = a.textFieldValue(0).trim(); if (!text) return;
  }
  if (shots.length) { for (const i of shots.slice(0, 10)) said = await keepShot(i, text); if (shots.length > 1 && !/^Not/.test(said)) said = shots.length + " pictures kept"; }
  else said = text ? await keepText(text) : "Nothing was heard";
  if (ASKED) { Script.setShortcutOutput(said); return; }
  if (/^(Not|No |Nothing)/.test(said) || typing) { const a = new Alert(); a.title = /^No/.test(said) ? "The Lair" : "Kept"; a.message = said; a.addAction("OK"); await a.presentAlert(); }
  else { const n = new Notification(); n.title = "The Lair"; n.body = said; await n.schedule(); }
}
async function nextUp() {
  const fam = config.widgetFamily || "medium", dark = Device.isUsingDarkAppearance(), tap = got.widgetAction || null; let note = "", d = null, old = false;
  try { await flush(); d = tap && /^done-/.test(tap.id) ? await tell({ done: tap.id.slice(5) }) : await tell(); if (tap) note = d.say || ""; }
  catch (e) { old = true; note = e.said ? e.message : tap ? "No connection, nothing changed" : ""; try { d = JSON.parse(fm.readString(NEXT)); } catch (x) {} }
  const list = (d && d.next) || [], w = new ListWidget(); w.refreshAfterDate = new Date(Date.now() + 30 * 60000); w.url = "https://ibadhasan.com/lair#keep";
  const put = (s, t, size, color, bold) => { const x = s.addText(t); x.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size); if (color) x.textColor = color; x.lineLimit = 1; return x; };
  if (/^accessory/.test(fam)) {
    const a = list[0]; w.setPadding(0, 0, 0, 0);
    if (fam === "accessoryCircular") { w.addAccessoryWidgetBackground = true; put(w, d ? String(list.length + (d.more || 0)) : "?", 20, null, true).centerAlignText(); put(w, "to do", 10).centerAlignText(); }
    else if (fam === "accessoryInline") put(w, a ? a.title + (a.when ? " \\u00B7 " + a.when : "") : d ? "Nothing next" : "The Lair ?", 12);
    else for (const x of a ? list.slice(0, 2) : [{ title: d ? "Nothing next" : "Couldn't reach The Lair" }]) { put(w, x.title, 14, null, true); if (x.when) put(w, x.when, 12); }
    return w;
  }
  const ink = new Color(dark ? "#f2f5ff" : "#111726"), soft = new Color(dark ? "#8f9ab5" : "#5d667a"), blue = new Color("#4d8dff"), red = new Color("#ff5a52");
  w.backgroundColor = new Color(dark ? "#0b1020" : "#f3f5fb"); w.setPadding(12, 14, 12, 14);
  const head = w.addStack(); head.centerAlignContent(); put(head, "NEXT", 11, blue, true); head.addSpacer();
  if (fam !== "small") { const p = head.addStack(), u = URLScheme.forRunningScript(); p.setPadding(0, 14, 0, 2); p.url = u + (u.indexOf("?") < 0 ? "?" : "&") + "do=keep"; put(p, "+", 22, blue, true); }
  w.addSpacer(fam === "small" ? 6 : 2);
  const n = fam === "large" ? 7 : 3;
  for (const x of list.slice(0, n)) {
    const row = w.addStack(); row.centerAlignContent(); row.spacing = 8;
    const c = row.addStack(); c.setPadding(5, 0, 5, 4); const o = SFSymbol.named("circle"); o.applyFont(Font.systemFont(18));
    const im = c.addImage(o.image); im.imageSize = new Size(20, 20); im.tintColor = x.late ? red : soft;
    if (typeof c.setAction === "function") c.setAction("Done: " + x.title, { id: "done-" + x.id }); else if (typeof row.addButton === "function") row.addButton("Done", { id: "done-" + x.id });
    const s = row.addStack(); s.layoutVertically(); s.url = "https://ibadhasan.com/lair#keep-" + x.id; put(s, x.title, 14, ink); if (x.when) put(s, x.when, 11, x.late ? red : soft); row.addSpacer();
  }
  if (!list.length) put(w, d ? "Nothing to do" : "Couldn't reach The Lair", 14, soft);
  w.addSpacer(); const left = d ? Math.max(0, list.length - n) + (d.more || 0) : 0;
  if (note || old || left) put(w, note || (old ? "As it was " + (d ? new Date(d.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") : left + " more"), 11, note ? blue : soft);
  return w;
}
if (keeping) await keepIt();
else if (SHOW === "next" && !ASKED) { const w = await nextUp(); if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium(); }
else if (SHOW === "covers" && !ASKED) { const w = await covers(); if (config.runsInWidget) Script.setWidget(w); else await w.presentLarge(); } else {
const CACHE = fm.joinPath(fm.documentsDirectory(), "lair-widget.json");
const ASK = fm.joinPath(fm.documentsDirectory(), "lair-widget-ask.json");
let d = null, stale = false, say = "", sure = false;
async function send(url, body, okSay, offSay) {
  try {
    const r = new Request(url);
    r.method = "POST"; r.timeoutInterval = 12;
    r.headers = { Authorization: "Bearer " + KEY, "Content-Type": "application/json" };
    r.body = JSON.stringify(body);
    const text = await r.loadString();
    if (r.response.statusCode === 200) { say = okSay; return; }
    let why = ""; try { why = JSON.parse(text).error || ""; } catch (e) {}
    say = r.response.statusCode >= 500 ? offSay : (why || offSay);
  } catch (e) { say = offSay; }
}
// a button was tapped
let tap = (typeof args !== "undefined" && args.widgetAction) || null;
const word = ASKED.toLowerCase();
if (ASKED) tap = { id: /incoming/.test(word) ? "incoming" : /restart/.test(word) ? "restart" : /monitor/.test(word) ? (/off/.test(word) ? "monitor-off" : "monitor-on") : /screen/.test(word) ? "screen" : "" };
if (tap && tap.id === "quiet") await send("${API}/phone/do", { quiet: !!tap.isOn }, tap.isOn ? "Notifications are quiet" : "Notifications are on", "No connection, nothing changed");
else if (tap && tap.id === "screen") await send(PC, { do: "screen" }, "Now swipe to Control Centre, tap Screen Mirroring, pick Lair", "Your PC is not answering");
else if (tap && (tap.id === "monitor-off" || tap.id === "monitor-on")) await send(PC, { do: tap.id }, tap.id === "monitor-on" ? "The monitor is on" : "The monitor is off", "Your PC is not answering");
else if (tap && tap.id === "incoming") await send(PC, { do: "incoming" }, "Sorting Incoming", "Your PC is not answering");
else if (tap && tap.id === "restart") {
  let at = 0; try { at = JSON.parse(fm.readString(ASK)).at || 0; } catch (e) {}
  if (Date.now() - at < 60000) { fm.writeString(ASK, "{}"); await send(PC, { do: "restart-lair" }, "Restarting, back in 10 seconds", "Your PC is not answering"); }
  else { fm.writeString(ASK, JSON.stringify({ at: Date.now() })); sure = true; say = "Tap again within a minute to restart"; }
}
try {
  const r = new Request(API);
  r.headers = { Authorization: "Bearer " + KEY };
  r.timeoutInterval = 15;
  d = await r.loadJSON();
  if (r.response.statusCode !== 200) throw new Error((d && d.error) || "error");
  fm.writeString(CACHE, JSON.stringify(d));
} catch (e) {
  d = fm.fileExists(CACHE) ? JSON.parse(fm.readString(CACHE)) : null;
  stale = true;
}
if (/quiet/.test(word)) {
  const on = !(d && d.quiet);
  if (!d || stale) say = "No connection, nothing changed";
  else await send("${API}/phone/do", { quiet: on }, on ? "Notifications are quiet" : "Notifications are on", "No connection, nothing changed");
}
const dark = Device.isUsingDarkAppearance();
const C = {
  bg: new Color(dark ? "#0b1020" : "#f3f5fb"), ink: new Color(dark ? "#f2f5ff" : "#111726"),
  soft: new Color(dark ? "#8f9ab5" : "#5d667a"), blue: new Color("#4d8dff"), green: new Color("#34c759"), grey: new Color("#8e8e93"),
};
const fam = config.widgetFamily || "medium";
const w = new ListWidget();
w.backgroundColor = C.bg;
w.url = "https://ibadhasan.com/lair";
w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
w.setPadding(14, 14, 14, 14);
function line(stack, s, size, color, weight) {
  const t = stack.addText(s);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "medium" ? Font.mediumSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = 0.7;
  return t;
}
const pc = !d || stale ? "PC ?" : d.pc.online ? "PC on" : "PC off";
const share = d && d.pc.used != null && d.pc.quota ? Math.round((d.pc.used / d.pc.quota) * 100) : null;
const full = share == null ? "" : share + "% of " + Math.round(d.pc.quota / 1073741824) + " GB used";
if (/status/.test(word)) say = d ? pc + (full ? ". " + full + "." : ".") : "Couldn't reach The Lair";
// the Lock Screen: one colour, very little room
function lock() {
  w.setPadding(0, 0, 0, 0);
  const put = (s, size, weight) => { const t = w.addText(s); t.font = weight ? Font.boldSystemFont(size) : Font.systemFont(size); t.lineLimit = 1; t.minimumScaleFactor = 0.6; return t; };
  if (fam === "accessoryInline") { put(!d ? "The Lair ?" : pc + (share == null ? "" : " \\u00B7 " + share + "% full"), 12); return; }
  if (fam === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true;
    const mid = (t) => t.centerAlignText();
    if (SHOW === "storage") { mid(put(share == null ? "?" : share + "%", 17, true)); mid(put("full", 10)); return; }
    const sym = SFSymbol.named(d && !stale && d.pc.online ? "desktopcomputer" : "moon.zzz"); sym.applyFont(Font.systemFont(20));
    const img = w.addImage(sym.image); img.imageSize = new Size(24, 22); img.centerAlignImage();
    mid(put(!d || stale ? "?" : d.pc.online ? "On" : "Off", 11, true)); return;
  }
  if (!d) { put("Couldn't reach The Lair", 13, true); put("Check the key in the script", 11); return; }
  put(pc, 17, true); if (full) put(full, 12);
}
if (ASKED) { Script.setShortcutOutput(say); } else if (/^accessory/.test(fam)) { lock(); Script.setWidget(w); } else {
const head = w.addStack();
head.centerAlignContent();
line(head, "THE LAIR", 11, C.blue, "bold");
head.addSpacer();
if (d) { const dot = head.addText("\\u25CF"); dot.font = Font.systemFont(9); dot.textColor = d.pc.online && !stale ? C.green : C.grey; }
w.addSpacer(6);
if (!d) {
  line(w, "Couldn't reach The Lair", 13, C.ink, "medium");
  line(w, "Check the key in the script.", 11, C.soft);
} else {
  line(w, pc, fam === "small" ? 26 : 30, C.ink, "bold");
  if (full) line(w, full, fam === "small" ? 11 : 13, C.soft);
  if (fam === "small") w.addSpacer();
  if (fam !== "small") {
    w.addSpacer();
    if (say) line(w, say, 11, C.blue, "medium");
    if (typeof w.addButton === "function") {
      const row = () => { const s = w.addStack(); s.spacing = 6; return typeof s.addButton === "function" ? s : w; };
      const a = row();
      a.addToggle("Quiet", !!d.quiet, { id: "quiet" });
      a.addButton("Sort Incoming", { id: "incoming" });
      if (fam === "large") {
        const e = row();
        e.addButton(sure ? "Tap again to restart" : "Restart The Lair", { id: "restart" });
        if (typeof e.addRefreshButton === "function") e.addRefreshButton("Refresh");
      }
    } else line(w, "Update Scriptable for the buttons", 10, C.soft);
  }
  if (stale) line(w, "as of " + new Date(d.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), 9, C.soft);
}
if (config.runsInWidget) Script.setWidget(w);
else if (fam === "small") await w.presentSmall();
else if (fam === "large") await w.presentLarge();
else await w.presentMedium();
}
}
Script.complete();
`;
}
