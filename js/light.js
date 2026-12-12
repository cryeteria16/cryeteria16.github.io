// Day or night, shared by The Lair, Settings and Phone backup.
// Uses the same switch as the bulb on the homepage, so the whole site stays in one light.
// Loaded in the <head> so the page never flashes the wrong colours.
(function () {
  var root = document.documentElement;
  var KEY = 'os.light';
  function recall() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  // Two looks (Dec 2026): Classic, and Horizon for a visitor who switched to it on the homepage (localStorage os.look).
  // Horizon is a skin laid over the page's own styles, plus the grid and the bubble (js/horizon-fx.js).
  var horizon = false;
  // His own pick on this device wins (os.look); otherwise the site's default from Settings, as last seen (os.look.default).
  try { var mine = localStorage.getItem('os.look'); horizon = mine === 'horizon' || (!mine && localStorage.getItem('os.look.default') === 'horizon'); } catch (e) {}
  // The Lair's glass look (Dec 2026, trial): Horizon's colours, then frosted glass over a moving grid (css/glass.css,
  // js/glass.js). Only The Lair, only on a device that switched it on: Settings › The Lair on this device, or
  // /lair?look=glass (/lair?look=plain turns it off again).
  var glass = false;
  if (/^\/lair(\.html)?\/?$/.test(location.pathname)) {
    try {
      var ask = /[?&]look=(glass|plain)\b/.exec(location.search);
      if (ask) { if (ask[1] === 'glass') localStorage.setItem('lair.look', 'glass'); else localStorage.removeItem('lair.look'); }
      glass = localStorage.getItem('lair.look') === 'glass';
    } catch (e) {}
  }
  if (glass) horizon = true;
  if (horizon) {
    root.setAttribute('data-look', 'horizon');
    var skin = document.createElement('link'); skin.rel = 'stylesheet'; skin.href = '/css/horizon-skin.css?v=3';
    document.head.appendChild(skin);
    if (glass) {
      root.setAttribute('data-glass', '');
      var gl = document.createElement('link'); gl.rel = 'stylesheet'; gl.href = '/css/glass.css?v=1';
      document.head.appendChild(gl);
    }
    document.addEventListener('DOMContentLoaded', function () {
      var fx = document.createElement('script'); fx.type = 'module'; fx.src = glass ? '/js/glass.js?v=1' : '/js/horizon-fx.js?v=3';
      document.body.appendChild(fx);
    });
  }
  function set(mode) {
    root.setAttribute('data-light', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = horizon ? (mode === 'night' ? '#000000' : '#f3f1ea') : mode === 'night' ? '#463b82' : '#0f55d0';
    var lamps = document.querySelectorAll('[data-lamp]');
    for (var i = 0; i < lamps.length; i++) lamps[i].setAttribute('aria-pressed', String(mode === 'night'));
  }
  set(recall() === 'night' || (horizon && recall() !== 'day') ? 'night' : 'day'); // Horizon starts as the black room
  document.addEventListener('DOMContentLoaded', function () { set(root.getAttribute('data-light')); });
  document.addEventListener('click', function (e) {
    var lamp = e.target && e.target.closest ? e.target.closest('[data-lamp]') : null;
    if (!lamp) return;
    var next = root.getAttribute('data-light') === 'night' ? 'day' : 'night';
    set(next);
    try { localStorage.setItem(KEY, next); } catch (err) {}
  });
  // Another tab (or the homepage) flipped the switch
  window.addEventListener('storage', function (e) { if (e.key === KEY) set(e.newValue === 'night' ? 'night' : 'day'); if (e.key === 'os.look' || e.key === 'os.look.default' || e.key === 'lair.look') location.reload(); });
})();
