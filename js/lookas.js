// lookas.js
// See as (23 Dec 2026, the owner's pick): the owner opens The Lair as one of his people, to see exactly what they get.
// Settings › People › "See as" hands the person over (localStorage 'lair.look') and opens /lair?as=<id>. From then on, in
// that tab only (sessionStorage), this file stands between the page and everything it talks to:
//   - The PC: every request carries X-Lair-As. The PC checks the owner's own sign-in, then answers as it would answer that
//     person (their areas, their shared folders, the titles hidden from them), and changes nothing.
//   - The helper: "who am I?" is answered with that person, so the page builds itself as theirs. What the helper keeps
//     for the owner alone is refused, as it would be for them. Their chats stay private: not shown here.
//   - This device: the page gets a memory of its own for the visit (a stand-in for localStorage, kept in this tab's
//     sessionStorage under "look:"), so nothing the owner has kept on this device shows up in the person's view, and
//     nothing from the visit is left in his. Films, songs and books kept for offline are left out the same way.
// It runs before every other script of the page. Without a hand-over it does nothing at all.
(function () {
  'use strict';
  var ss, real;
  try { ss = window.sessionStorage; real = window.localStorage; ss.getItem('x'); real.getItem('x'); } catch (e) { return; }
  var id = null, rec = null;
  var PRE = 'look:';
  function wipe() { try { for (var i = ss.length - 1; i >= 0; i--) { var k = ss.key(i); if (k && (k.indexOf(PRE) === 0 || k.indexOf('lair.as') === 0)) ss.removeItem(k); } } catch (e) { /* gone anyway */ } }
  try {
    var q = new URLSearchParams(location.search).get('as');
    if (q) {
      if (/^[\w-]{1,64}$/.test(q)) {
        var hand = JSON.parse(real.getItem('lair.look') || 'null');
        if (hand && String(hand.id) === q && hand.who && Date.now() - hand.at < 60000) { wipe(); ss.setItem('lair.as', q); ss.setItem('lair.as.who', JSON.stringify(hand.who)); ss.setItem('lair.as.new', '1'); }
      }
      real.removeItem('lair.look');
      history.replaceState(null, '', location.pathname + location.hash);
    }
    id = ss.getItem('lair.as');
    rec = id ? JSON.parse(ss.getItem('lair.as.who') || 'null') : null;
  } catch (e) { id = null; }
  if (!id) return;
  var out = function (to) { wipe(); if (to) (window.top || window).location.replace(to); };
  if (!rec || typeof rec.username !== 'string') { out(); return; }

  // What the helper would say about this person to their own sign-in
  var personOf = function (p) {
    var o = { id: p.id, username: p.username, name: p.name, areas: p.areas || [], folders: p.folders || [], extras: p.extras || [], hide: p.hide || [], until: p.until || {}, albums: p.albums || [] };
    if (p.legacy && p.legacy.note) o.letter = p.legacy.note;
    return o;
  };
  // ...and what the page keeps of that answer (lair.js, checkWho)
  var whoOf = function (p) {
    var o = { role: 'person', username: p.username, name: p.name, areas: p.areas || [], folders: p.folders || [], extras: p.extras || [], albums: p.albums || [] };
    if (p.legacy && p.legacy.note) o.letter = String(p.legacy.note);
    return o;
  };

  // ---- a memory of its own for the visit ----
  // The sign-in is always the owner's real one and is never written; everything else lives under "look:" in this tab.
  var SIGN = 'lair.session';
  try {
    if (ss.getItem('lair.as.new')) { // just handed over: start from how this device looks (day or night, which look), and nothing of the owner's own
      for (var i = 0; i < real.length; i++) { var k = real.key(i); var v = k ? real.getItem(k) : null; if (k && v != null && v.length < 4000 && (!/^lair\./.test(k) || k === 'lair.winmode')) ss.setItem(PRE + k, v); }
      ss.setItem(PRE + 'lair.who', JSON.stringify(whoOf(rec)));
      ss.removeItem('lair.as.new');
    }
  } catch (e) { out(); return; }
  var names = function () { var ks = []; try { for (var i = 0; i < ss.length; i++) { var k = ss.key(i); if (k && k.indexOf(PRE) === 0) ks.push(k.slice(PRE.length)); } if (real.getItem(SIGN) != null) ks.push(SIGN); } catch (e) { /* none */ } return ks; };
  var api = {
    getItem: function (k) { k = String(k); try { return k === SIGN ? real.getItem(SIGN) : ss.getItem(PRE + k); } catch (e) { return null; } },
    setItem: function (k, v) { k = String(k); if (k === SIGN) return; try { ss.setItem(PRE + k, String(v)); } catch (e) { /* full: the visit goes on without it */ } },
    removeItem: function (k) { k = String(k); if (k === SIGN) return; try { ss.removeItem(PRE + k); } catch (e) { /* gone anyway */ } },
    clear: function () { names().forEach(function (k) { api.removeItem(k); }); },
    key: function (n) { var ks = names(); return n < ks.length ? ks[n] : null; },
  };
  var shim = new Proxy(api, {
    get: function (t, p) { if (p === 'length') return names().length; if (p in t) return t[p]; if (typeof p !== 'string') return undefined; var v = api.getItem(p); return v === null ? undefined : v; },
    set: function (t, p, v) { api.setItem(p, v); return true; },
    has: function (t, p) { return p in t || (typeof p === 'string' && api.getItem(p) !== null); },
    deleteProperty: function (t, p) { api.removeItem(p); return true; },
    ownKeys: function () { return names(); },
    getOwnPropertyDescriptor: function (t, p) { var v = typeof p === 'string' ? api.getItem(p) : null; return v === null ? undefined : { value: v, enumerable: true, configurable: true, writable: true }; },
  });
  try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return shim; } }); } catch (e) { /* checked below */ }
  if (window.localStorage !== shim) { out('/lair'); return; } // this browser will not give the page a memory of its own: no look, rather than a mixed one
  // What the owner kept on this device for offline (films, songs, books) is his, not theirs: the page finds none, and keeps none
  var empty = { match: function () { return Promise.resolve(undefined); }, matchAll: function () { return Promise.resolve([]); }, put: function () { return Promise.resolve(); }, add: function () { return Promise.resolve(); }, addAll: function () { return Promise.resolve(); }, delete: function () { return Promise.resolve(false); }, keys: function () { return Promise.resolve([]); } };
  try { Object.defineProperty(window, 'caches', { configurable: true, get: function () { return { open: function () { return Promise.resolve(empty); }, has: function () { return Promise.resolve(false); }, delete: function () { return Promise.resolve(false); }, keys: function () { return Promise.resolve([]); }, match: function () { return Promise.resolve(undefined); } }; } }); } catch (e) { /* older browser: nothing kept there to begin with */ }

  // ---- between the page and what it talks to ----
  var EDGE = 'https://api.ibadhasan.com';
  var PC = /^https:\/\/(vault|home)\.ibadhasan\.com(:\d+)?(\/|$)/;
  var net = window.fetch.bind(window);
  var J = function (o, st) { return new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }); };
  var withAs = function (h) {
    if (typeof Headers !== 'undefined' && h instanceof Headers) { var c = new Headers(h); c.set('X-Lair-As', id); return c; }
    var o = {}; for (var k in (h || {})) o[k] = h[k]; o['X-Lair-As'] = id; return o;
  };
  var LOOK_ONLY = 'Nothing can be changed while you look as someone else.';
  window.fetch = function (input, opt) {
    opt = opt || {};
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var m = String(opt.method || (input && input.method) || 'GET').toUpperCase();
    if (PC.test(url)) {
      if (m !== 'GET' && m !== 'HEAD') return Promise.resolve(J({ error: LOOK_ONLY }, 403)); // the PC would say the same
      return net(input, Object.assign({}, opt, { headers: withAs(opt.headers || (input && input.headers)) }));
    }
    if (url.indexOf(EDGE + '/') !== 0) return net(input, opt);
    var p = url.slice(EDGE.length).split('?')[0];
    if (p === '/auth/logout') { leave(); return new Promise(function () {}); } // "Sign out" in their view: that ends the look, the owner stays signed in
    if (p === '/auth/check') {
      // the people list is the owner's alone: getting it proves this is still his sign-in, and brings the person as they are now
      return net(EDGE + '/people', { headers: opt.headers, signal: opt.signal }).then(function (r) {
        if (r.status === 401) return r;
        if (r.status === 403) { out('/lair'); return J({}, 503); }
        if (!r.ok) return J({}, 503);
        return r.json().then(function (d) {
          var now = (d.people || []).filter(function (x) { return x && String(x.id) === id; })[0];
          if (!now) { out('/admin#people'); return J({}, 503); }
          rec = now; try { ss.setItem('lair.as.who', JSON.stringify(now)); } catch (e) { /* full */ }
          paint();
          return J({ ok: true, role: 'person', person: personOf(now) });
        }, function () { return J({}, 503); });
      });
    }
    if (m === 'GET' && p === '/pc/status') return net(input, opt).then(function (r) { return r.ok ? r.json().then(function (d) { return J({ paired: !!d.paired, online: !!d.online }); }) : r; });
    if (m === 'GET' && (p === '/auth/profiles' || p === '/health' || p.indexOf('/public/') === 0)) return net(input, opt);
    if (m === 'GET' && p === '/watchlist' && (rec.areas || []).indexOf('movies') >= 0) return net(input, opt);
    if (p.indexOf('/chat') === 0 || p.indexOf('/voice') === 0) return Promise.resolve(J({ error: 'Their chats are private, so they are not shown while you look as them.' }, 403));
    if (m !== 'GET') return Promise.resolve(J({ error: LOOK_ONLY }, 403));
    return Promise.resolve(J({ error: 'Only the owner can do that.' }, 403));
  };

  // ---- the strip that says whose view this is ----
  window.lairLookAs = { id: id, name: function () { return rec.name; } };
  var bar = null;
  function paint() { if (bar) bar.querySelector('b').textContent = rec.name || rec.username; }
  function leave() {
    out();
    try { window.close(); } catch (e) { /* not ours to close */ }
    setTimeout(function () { (window.top || window).location.replace('/admin#people'); }, 150);
  }
  function show() {
    if (window.top !== window || bar) return; // a page in a window of its own (Classic): the strip is on the main page
    var st = document.createElement('style');
    st.textContent = '#look-bar{position:fixed;z-index:2147483000;right:8px;bottom:calc(var(--tb,44px) + var(--safe-b,0px) + 8px);display:flex;align-items:center;gap:10px;max-width:calc(100vw - 20px);box-sizing:border-box;padding:5px 6px 5px 12px;font:13px/1.25 Tahoma,"Segoe UI",system-ui,sans-serif;color:#000;background:#ffffe1;border:1px solid #000;box-shadow:2px 2px 0 rgba(0,0,0,.35)}'
      + '#look-bar span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#look-bar small{display:none;font-size:12px;white-space:normal}#look-bar.more{flex-wrap:wrap;width:min(420px,calc(100vw - 16px))}#look-bar.more small{display:block;flex-basis:100%;order:3;padding:2px 0 4px}'
      + '#look-bar button{flex:none;font:inherit;cursor:pointer;min-height:26px;padding:2px 10px;color:#000;background:#ece9d8;border:1px solid #003c74;border-radius:3px}#look-bar .why{padding:2px 8px;background:none;border-color:transparent;text-decoration:underline}'
      + 'html[data-look="horizon"] #look-bar{left:0;right:0;bottom:auto;top:calc(env(safe-area-inset-top,0px) + 8px);margin:0 auto;width:fit-content;max-width:calc(100vw - 16px);font:500 13px/1.25 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:#f4f4f5;background:rgba(22,22,26,.94);border:1px solid rgba(255,255,255,.16);border-radius:999px;box-shadow:0 8px 28px rgba(0,0,0,.35);padding:5px 5px 5px 14px}'
      + 'html[data-look="horizon"] #look-bar.more{border-radius:18px;width:min(420px,calc(100vw - 16px))}html[data-look="horizon"] #look-bar button{color:#111;background:#f4f4f5;border:0;border-radius:999px;font-weight:600}html[data-look="horizon"] #look-bar .why{color:#f4f4f5;background:none}'
      + '@media (max-width:640px){html[data-look="horizon"] #look-bar{top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 96px)}}'
      // the welcome note they get on a first visit shows here too: it makes room for the strip
      + 'html:not([data-look="horizon"]) .nw.nw-xp{bottom:calc(var(--tb) + var(--safe-b) + 58px)}@media (min-width:641px){html[data-look="horizon"] .nw{margin-top:48px}}';
    document.head.appendChild(st);
    bar = document.createElement('div'); bar.id = 'look-bar'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>Looking as <b></b></span><button type="button" class="why" aria-expanded="false">What is this?</button><button type="button" class="go">Leave</button><small>This is The Lair as they see it: their pages, their folders, and none of the titles you hid from them. Their own chats and where they stopped a film stay private, so those are empty here. Nothing can be changed from this view.</small>';
    paint();
    bar.querySelector('.why').addEventListener('click', function () { var on = bar.classList.toggle('more'); this.setAttribute('aria-expanded', String(on)); });
    bar.querySelector('.go').addEventListener('click', leave);
    document.body.appendChild(bar);
  }
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
