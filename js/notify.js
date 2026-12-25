// Settings > Notifications (owner only, loaded when opened): this device on or off, which kinds, every device that has them.
// The helper keeps the list and sends (lair-edge src/push.js); sw.js shows them. On an iPhone they only work in The Lair
// on the Home Screen, never in a Safari tab (Apple's rule), and they carry no buttons there.
//   drawPanel(box, { edge, esc, ago, toast, ask })    refresh(edge): called when The Lair opens, keeps the address current
const MINE = 'lair.push'; // this device's id in the helper's list
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const get = () => { try { return localStorage.getItem(MINE); } catch { return null; } };
const put = (v) => { try { if (v) localStorage.setItem(MINE, v); else localStorage.removeItem(MINE); } catch { /* private mode */ } };
const deviceName = () => {
  const what = /iPhone/.test(UA) ? 'iPhone' : IOS ? 'iPad' : /Android/.test(UA) ? (/Mobile/.test(UA) ? 'Android phone' : 'Android tablet') : /Windows/.test(UA) ? 'Windows PC' : /Mac/.test(UA) ? 'Mac' : 'Computer';
  const by = IOS ? '' : /Edg\//.test(UA) ? 'Edge' : /OPR\//.test(UA) ? 'Opera' : /Chrome\//.test(UA) ? 'Chrome' : /Firefox\//.test(UA) ? 'Firefox' : /Safari\//.test(UA) ? 'Safari' : '';
  return by ? `${what}, ${by}` : what;
};
async function worker() { await navigator.serviceWorker.register('/sw.js'); return navigator.serviceWorker.ready; }
async function sign(edge, key) {
  const reg = await worker(); let sub = await reg.pushManager.getSubscription();
  const same = sub && sub.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))) === btoa(String.fromCharCode(...bytes(key)));
  if (sub && !same) { await sub.unsubscribe().catch(() => {}); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  const j = sub.toJSON(); const r = await edge('/push/on', { method: 'POST', body: JSON.stringify({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName(), old: get() || undefined }) });
  put(r.id); return r.id;
}
// A push service may change a device's address by itself: looked at now and then, quietly.
export async function refresh(edge) {
  if (!get() || !can() || Notification.permission !== 'granted') return;
  const d = await edge('/push'); if (!d.devices.some((x) => x.id === get())) { put(null); return; } // removed from another device
  await sign(edge, d.key);
}

export async function drawPanel(box, D) {
  let d; try { d = await D.edge('/push'); } catch (e) { box.innerHTML = `<p class="note">${D.esc(e.message)}</p>`; return; }
  const paint = () => {
    const mine = d.devices.find((x) => x.id === get()); const on = !!mine && can() && Notification.permission === 'granted';
    const here = IOS && !APP ? `<section class="group"><div class="row"><span class="meta"><span>Open The Lair from your Home Screen first</span><small>An iPhone only allows notifications from an app on the Home Screen, not from a Safari tab. In Safari open ibadhasan.com/lair, tap Share, then <b>Add to Home Screen</b>. Open The Lair from its new icon and come back to this page.</small></span></div></section>`
      : !can() ? `<section class="group"><div class="row"><span class="meta"><span>This browser has no notifications</span><small>${IOS ? 'They need iOS 16.4 or newer.' : /TheLairApp/.test(UA) ? 'The Android app cannot get them yet. Chrome on the same phone can.' : 'Chrome, Edge, Firefox and Safari have them.'}</small></span></div></section>`
        : `<section class="group"><label class="row"><span>On this ${/iPhone/.test(UA) ? 'iPhone' : IOS ? 'iPad' : /Android/.test(UA) ? 'device' : 'computer'} <small>${Notification.permission === 'denied' ? 'Blocked at the moment. Allow notifications for The Lair in this device’s own settings, then come back' : on ? 'they arrive even with The Lair closed' : 'it asks for permission once'}</small></span><input type="checkbox" class="switch" id="nt-here"${on ? ' checked' : ''}${Notification.permission === 'denied' ? ' disabled' : ''}></label>
          ${on ? '<div class="row"><span>See one now <small>it can take a few seconds</small></span><button type="button" class="btn" id="nt-test">Send a test</button></div>' : ''}</section>`;
    const list = d.devices.filter((x) => x.id !== mine?.id);
    box.innerHTML = `${here}
      <h2 class="group-title">What to tell you</h2>
      <section class="group">${d.kinds.map((k) => `<label class="row"><span>${D.esc(k.say)}</span><input type="checkbox" class="switch" data-kind="${D.esc(k.id)}"${d.on[k.id] ? ' checked' : ''}></label>`).join('')}
        <label class="row"><span>Quiet <small>nothing is sent to any device until you switch this off; the iPhone widget has the same switch</small></span><input type="checkbox" class="switch" id="nt-quiet"${d.quiet ? ' checked' : ''}></label></section>
      ${list.length ? `<h2 class="group-title">Other devices</h2><section class="group">${list.map((x) => `<div class="row"><span class="meta"><span>${D.esc(x.device)}</span><small>added ${D.esc(D.ago(x.added))}</small></span><button type="button" class="edit" data-off="${D.esc(x.id)}">Remove</button></div>`).join('')}</section>` : ''}
      <p class="note">Only your devices get these, never your people’s. Calendar entries with a time are told half an hour before, birthdays at nine in the morning.</p>`;
  };
  paint();
  const save = async (body, el) => { try { const r = await D.edge('/push/set', { method: 'PUT', body: JSON.stringify(body) }); d.on = r.on; d.quiet = r.quiet; } catch (e) { el.checked = !el.checked; D.toast(e.message); } };
  box.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.kind) { save({ on: { [t.dataset.kind]: t.checked } }, t); return; }
    if (t.id === 'nt-quiet') { save({ quiet: t.checked }, t); return; }
    if (t.id !== 'nt-here') return;
    t.disabled = true;
    try {
      if (t.checked) {
        if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications were not allowed on this device.');
        await sign(D.edge, d.key); D.toast('On. This device gets them from now.', 'ok');
      } else {
        const id = get(); put(null); await D.edge(`/push/${id}`, { method: 'DELETE' }).catch(() => {});
        const reg = await navigator.serviceWorker.getRegistration(); await (await reg?.pushManager.getSubscription())?.unsubscribe();
      }
      d = await D.edge('/push');
    } catch (err) { D.toast(err.name === 'AbortError' ? 'The browser could not reach its notification service. Try again in a moment.' : err.message); }
    paint();
  };
  box.onclick = async (e) => {
    const off = e.target.closest('[data-off]');
    if (off) { try { await D.edge(`/push/${off.dataset.off}`, { method: 'DELETE' }); d = await D.edge('/push'); paint(); } catch (err) { D.toast(err.message); } return; }
    if (e.target.closest('#nt-test')) { try { const r = await D.edge('/push/test', { method: 'POST', body: JSON.stringify({ id: get() }) }); if (!r.sent) throw new Error('It could not be delivered. Switch this device off and on again.'); D.toast('Sent.', 'ok'); } catch (err) { D.toast(err.message); } }
  };
}
