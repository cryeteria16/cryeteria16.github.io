// Day or night, shared by The Lair, Settings and Phone backup.
// Uses the same switch as the bulb on the homepage, so the whole site stays in one light.
// Loaded in the <head> so the page never flashes the wrong colours.
(function () {
  var root = document.documentElement;
  var KEY = 'os.light';
  // A window or one side of two pages (js/windows.js): the real Lair, on this same site, holds this page in a frame of its own
  try { if (window.parent !== window && window.parent.__lairWM && window.frameElement) root.setAttribute('data-framed', window.frameElement.getAttribute('data-kind')); } catch (e) {}
  function recall() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  // Two looks (Dec 2026): Classic, and Horizon for a visitor who switched to it on the homepage (localStorage os.look).
  // Horizon is a skin laid over the page's own styles, plus the grid and the bubble (js/horizon-fx.js).
  var horizon = false;
  var SKIN = '/css/horizon-skin.css?v=5', GLASS_CSS = '/css/glass.css?v=21', GLASS_JS = '/js/glass.js?v=26', FX_JS = '/js/horizon-fx.js?v=6', VELVET = '/css/velvet.css?v=18', LOOKS = '/css/looks.css?v=2', ROOMS = '/css/rooms.css?v=11';
  // Horizon's own files, so The Lair can keep them on the device while it is in Classic (the look switch works offline)
  window.__lookFiles = [SKIN, VELVET, LOOKS, ROOMS, GLASS_CSS, GLASS_JS, FX_JS, '/js/room-open.js?v=1', '/fonts/imperial-script.woff2', '/fonts/inter.woff2?v=1'];
  // The owner's own pick on this device wins (os.look); otherwise the site's default from Settings, as last seen (os.look.default).
  try { var mine = localStorage.getItem('os.look'); horizon = mine === 'horizon' || (!mine && localStorage.getItem('os.look.default') === 'horizon'); } catch (e) {}
  // The Lair's glass look (Dec 2026): frosted glass over a moving grid (css/glass.css, js/glass.js)
  // is how Horizon looks in The Lair, Settings and Phone backup. Per device: Settings › Glass look, or ?look=glass
  // (also with Classic) and ?look=plain (Horizon without glass) on those pages; kept as localStorage lair.look.
  var glass = false;
  if (/^\/(lair|admin|backup)(\.html)?\/?$/.test(location.pathname)) {
    try {
      var ask = /[?&]look=(glass|plain)\b/.exec(location.search);
      if (ask && ask[1] === 'plain') localStorage.setItem('lair.look', 'plain');
      var pick = localStorage.getItem('lair.look');
      // The Lair wears the look of the homepage (13 Dec 2026: Classic opened The Lair in Horizon because an old
      // 'glass' note on the phone won). Glass now only shows with Horizon, or for one page with ?look=glass.
      if (ask && ask[1] === 'glass' && horizon) { localStorage.setItem('lair.look', 'glass'); pick = 'glass'; }
      glass = (ask && ask[1] === 'glass') || (horizon && pick !== 'plain');
    } catch (e) {}
  }
  if (glass) horizon = true;
  if (horizon) {
    root.setAttribute('data-look', 'horizon');
    // Horizon's text font, asked for at once so the words do not change shape after they show
    var face = document.createElement('link'); face.rel = 'preload'; face.as = 'font'; face.type = 'font/woff2'; face.crossOrigin = 'anonymous'; face.href = '/fonts/inter.woff2?v=1';
    document.head.appendChild(face);
    var skin = document.createElement('link'); skin.rel = 'stylesheet'; skin.href = SKIN;
    document.head.appendChild(skin);
    if (glass) {
      root.setAttribute('data-glass', '');
      var gl = document.createElement('link'); gl.rel = 'stylesheet'; gl.href = GLASS_CSS;
      gl.setAttribute('blocking', 'render');                       // the page never shows without its glass
      document.head.appendChild(gl);
      // fetched at once and run as soon as the page is read, so the room is there on the first frame
      var gs = document.createElement('script'); gs.type = 'module'; gs.src = GLASS_JS;
      document.head.appendChild(gs);
    } else document.addEventListener('DOMContentLoaded', function () {
      var fx = document.createElement('script'); fx.type = 'module'; fx.src = FX_JS;
      document.body.appendChild(fx);
    });
    // Velvet (19 Dec 2026): neutral greys with a hint of deep purple, and the menus; last, so it wins
    root.setAttribute('data-velvet', '');
    var vv = document.createElement('link'); vv.rel = 'stylesheet'; vv.href = VELVET; vv.setAttribute('blocking', 'render');
    document.head.appendChild(vv);
    // how The Lair's pages are laid out in Horizon (31 Dec 2026)
    if (glass) { var lk = document.createElement('link'); lk.rel = 'stylesheet'; lk.href = LOOKS; lk.setAttribute('blocking', 'render'); document.head.appendChild(lk);
      var rm = document.createElement('link'); rm.rel = 'stylesheet'; rm.href = ROOMS; rm.setAttribute('blocking', 'render'); document.head.appendChild(rm); } // its glass rooms (2 Jan 2027)
  }
  // Horizon's accent colour (27 Dec 2026): kept per device in localStorage os.tint ('' = the violet it was made with).
  // One colour is picked; its shades are worked out here so that white words on it, and it as words on black, stay easy to
  // read. The stylesheets ask for them as var(--t1, the violet) and the like, so nothing is set for violet.
  var TINT = 'os.tint'; var TINTS = [['', 'Plain', '#8e8e96'], ['#6a3fd6', 'Violet', ''], ['#2f62e0', 'Blue', ''], ['#0f8f86', 'Teal', ''], ['#2f8f46', 'Green', ''], ['#c08a1e', 'Gold', ''], ['#d9601f', 'Orange', ''], ['#d63a6e', 'Rose', ''], ['#6b6b75', 'Graphite', '']];
  function hsl(hex) {
    var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    var hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2, h = 0;
    if (d) h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
  }
  function rgb(h, s, l) {
    var a = s * Math.min(l, 1 - l); var f = function (n) { var k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  function lum(c) { var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
  // the shade of this colour nearest to where it starts that reaches the contrast asked for, on white (darker) or on black (lighter)
  function shade(c, from, need, onWhite) {
    var l = from, v = rgb(c[0], c[1], l);
    for (var i = 0; i < 100; i++) { var k = onWhite ? 1.05 / (lum(v) + 0.05) : (lum(v) + 0.05) / 0.05; if (k >= need) break; l = Math.max(0, Math.min(1, l + (onWhite ? -0.01 : 0.01))); v = rgb(c[0], c[1], l); }
    return v;
  }
  function tintNow() { try { var t = localStorage.getItem(TINT); return /^#[0-9a-f]{6}$/.test(t || '') ? t : ''; } catch (e) { return ''; } }
  function wearTint(t) {
    var names = ['--t1', '--t2', '--t3', '--t4', '--t5', '--g1', '--g2', '--g3'], i;
    if (!t || !horizon) { for (i = 0; i < names.length; i++) root.style.removeProperty(names[i]); root.removeAttribute('data-tint'); }
    else {
      var c = hsl(t), css = function (v) { return 'rgb(' + v.join(', ') + ')'; };
      var t1 = shade(c, Math.min(c[2], 0.5), 4.8, true), t2 = shade(c, 0.68, 8, false), t3 = shade(c, Math.min(c[2], 0.44), 6.4, true), t4 = shade(c, 0.56, 5.6, false), t5 = shade(c, 0.74, 9.6, false);
      var vals = [css(t1), css(t2), css(t3), css(t4), css(t5), t4.join(', '), t2.join(', '), t3.join(', ')];
      for (i = 0; i < names.length; i++) root.style.setProperty(names[i], vals[i]);
      root.setAttribute('data-tint', t);
    }
    var on = document.querySelectorAll('[data-tint-pick]'), known = false;
    for (i = 0; i < TINTS.length; i++) if (TINTS[i][0] === t) known = true;
    for (i = 0; i < on.length; i++) { var v = on[i].getAttribute('data-tint-pick'); on[i].setAttribute('aria-pressed', String(v === 'own' ? !known : v === t)); }
    var own = document.querySelector('.tint-own'); if (own) own.style.setProperty('--dot', known ? '' : t);
  }
  window.tintLook = {
    on: horizon,
    set: function (t) { t = /^#[0-9a-f]{6}$/i.test(t || '') ? t.toLowerCase() : ''; try { if (t) localStorage.setItem(TINT, t); else localStorage.removeItem(TINT); } catch (e) {} wearTint(t); },
    html: function () {
      return '<div class="tint" role="group" aria-label="Accent colour">' + TINTS.map(function (c) { return '<button type="button" data-tint-pick="' + c[0] + '" title="' + c[1] + '" aria-label="' + c[1] + '" style="--dot:' + (c[2] || c[0]) + '"><i></i></button>'; }).join('')
        + '<label class="tint-own" data-tint-pick="own" title="Your own colour"><i></i><input type="color" value="' + (tintNow() || '#6a3fd6') + '" aria-label="Your own colour"></label></div>';
    },
    ready: function () { wearTint(tintNow()); },
  };
  wearTint(tintNow());
  document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('button[data-tint-pick]') : null; if (b) window.tintLook.set(b.getAttribute('data-tint-pick')); });
  document.addEventListener('input', function (e) { if (e.target && e.target.closest && e.target.closest('.tint-own')) window.tintLook.set(e.target.value); });
  // Calm movement (Settings, 2 Jan 2027): this device counts as one that asked for less motion, for scripts and styles alike
  try {
    if (localStorage.getItem('lair.calm') === '1') {
      root.setAttribute('data-calm', ''); var mm = window.matchMedia.bind(window);
      window.matchMedia = function (q) { return mm(String(q).replace(/\(prefers-reduced-motion:\s*reduce\)/g, '(min-width: 0px)').replace(/\(prefers-reduced-motion:\s*no-preference\)/g, '(max-width: 0px)')); };
    }
  } catch (e) {}
  // Day and night by themselves (2 Jan 2027): kept as os.light.sun. The switch then follows sunrise and sunset in Dubai; changing
  // it by hand holds until the sun's next turn (os.light.hold). What it is now is always in os.light, as before.
  var SUN = 'os.light.sun', HOLD = 'os.light.hold';
  function sunTimes(now) { // sunrise and sunset around the noon nearest to now, in ms
    var r = Math.PI / 180, west = -55.27, north = 25.2, j = now / 864e5 + 2440587.5 - 2451545, k = Math.round(j - 0.0009 - west / 360) + 0.0009 + west / 360;
    var m = (357.5291 + 0.98560028 * k) % 360, c = 1.9148 * Math.sin(m * r) + 0.02 * Math.sin(2 * m * r) + 0.0003 * Math.sin(3 * m * r), l = (m + c + 282.9372) % 360;
    var noon = k + 0.0053 * Math.sin(m * r) - 0.0069 * Math.sin(2 * l * r), d = Math.asin(Math.sin(l * r) * Math.sin(23.44 * r));
    var h = Math.acos((Math.sin(-0.833 * r) - Math.sin(north * r) * Math.sin(d)) / (Math.cos(north * r) * Math.cos(d))) / r / 360;
    return [noon - h, noon + h].map(function (x) { return (x + 2451545 - 2440587.5) * 864e5; });
  }
  function sunOn() { try { return localStorage.getItem(SUN) === '1'; } catch (e) { return false; } }
  function sunMode(now) { var t = sunTimes(now); return now >= t[0] && now < t[1] ? 'day' : 'night'; }
  function sunNext(now) { var t = sunTimes(now); return now < t[0] ? t[0] : now < t[1] ? t[1] : t[0] + 864e5; }
  function sunCheck() {
    if (!sunOn()) return;
    try { var now = Date.now(); if (now < Number(localStorage.getItem(HOLD) || 0)) return; var m = sunMode(now); localStorage.setItem(KEY, m); if (root.getAttribute('data-light') !== m) set(m); } catch (e) {}
  }
  function keep(mode) { try { localStorage.setItem(KEY, mode); if (sunOn()) { if (sunMode(Date.now()) === mode) localStorage.removeItem(HOLD); else localStorage.setItem(HOLD, String(Math.round(sunNext(Date.now())))); } } catch (e) {} }
  window.lightLook = {
    sun: sunOn, times: sunTimes, pick: function (m) { set(m); keep(m); },
    follow: function (on) { try { if (on) localStorage.setItem(SUN, '1'); else localStorage.removeItem(SUN); localStorage.removeItem(HOLD); } catch (e) {} sunCheck(); },
  };
  function set(mode) {
    root.setAttribute('data-light', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = horizon ? (mode === 'night' ? '#000000' : '#f3f1ea') : mode === 'night' ? '#000000' : window.xpLook ? window.xpLook.bar() : '#0f55d0';
    var lamps = document.querySelectorAll('[data-lamp]');
    for (var i = 0; i < lamps.length; i++) lamps[i].setAttribute('aria-pressed', String(mode === 'night'));
  }
  set(recall() === 'night' || (horizon && recall() !== 'day') ? 'night' : 'day'); // Horizon starts as the black room
  sunCheck(); setInterval(sunCheck, 60000); document.addEventListener('visibilitychange', function () { if (!document.hidden) sunCheck(); });
  // The look switch (19 Dec 2026): any [data-look-switch] button goes to the
  // other look, for this device, the homepage included (the same note the homepage's own switch keeps). No internet needed.
  function lookLabel() {
    var b = document.querySelectorAll('[data-look-switch]'); var t = horizon ? 'Switch to Classic' : 'Switch to Horizon';
    for (var i = 0; i < b.length; i++) { b[i].setAttribute('aria-label', t); b[i].title = t; }
  }
  function lookSwitch() {
    try { localStorage.setItem('os.look', horizon ? 'classic' : 'horizon'); if (!horizon) localStorage.removeItem('lair.look'); } catch (e) { return; }
    var q = location.search.replace(/([?&])look=[^&]*&?/, '$1').replace(/[?&]$/, '');
    root.style.transition = 'opacity .18s'; root.style.opacity = '0';
    setTimeout(function () { if (q === location.search) location.reload(); else location.replace(location.pathname + q + location.hash); }, 170);
  }
  window.lookSwitch = lookSwitch;
  document.addEventListener('DOMContentLoaded', function () { set(root.getAttribute('data-light')); lookLabel(); });
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('[data-look-switch]')) return lookSwitch();
    var lamp = e.target && e.target.closest ? e.target.closest('[data-lamp]') : null;
    if (!lamp) return;
    var next = root.getAttribute('data-light') === 'night' ? 'day' : 'night';
    set(next);
    keep(next);
  });
  // Another tab (or the homepage) flipped the switch
  window.addEventListener('storage', function (e) { if (e.key === TINT) wearTint(tintNow()); if (e.key === KEY) set(e.newValue === 'night' ? 'night' : 'day'); if (e.key === 'os.look' || e.key === 'os.look.default' || e.key === 'lair.look') location.reload(); });
})();
