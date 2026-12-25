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
  var SKIN = '/css/horizon-skin.css?v=5', GLASS_CSS = '/css/glass.css?v=18', GLASS_JS = '/js/glass.js?v=18', FX_JS = '/js/horizon-fx.js?v=6', VELVET = '/css/velvet.css?v=13';
  // Horizon's own files, so The Lair can keep them on the device while it is in Classic (the look switch works offline)
  window.__lookFiles = [SKIN, VELVET, GLASS_CSS, GLASS_JS, FX_JS, '/js/room-open.js?v=1', '/fonts/imperial-script.woff2', '/fonts/inter.woff2?v=1', '/img/grain.png?v=1'];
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
  }
  function set(mode) {
    root.setAttribute('data-light', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = horizon ? (mode === 'night' ? '#000000' : '#f3f1ea') : mode === 'night' ? '#000000' : window.xpLook ? window.xpLook.bar() : '#0f55d0';
    var lamps = document.querySelectorAll('[data-lamp]');
    for (var i = 0; i < lamps.length; i++) lamps[i].setAttribute('aria-pressed', String(mode === 'night'));
  }
  set(recall() === 'night' || (horizon && recall() !== 'day') ? 'night' : 'day'); // Horizon starts as the black room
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
    try { localStorage.setItem(KEY, next); } catch (err) {}
  });
  // Another tab (or the homepage) flipped the switch
  window.addEventListener('storage', function (e) { if (e.key === KEY) set(e.newValue === 'night' ? 'night' : 'day'); if (e.key === 'os.look' || e.key === 'os.look.default' || e.key === 'lair.look') location.reload(); });
})();
