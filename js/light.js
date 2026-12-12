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
  // The Lair's glass look (Dec 2026, his OK after the trial): frosted glass over a moving grid (css/glass.css, js/glass.js)
  // is how Horizon looks in The Lair, Settings and Phone backup. Per device: Settings › Glass look, or ?look=glass
  // (also with Classic) and ?look=plain (Horizon without glass) on those pages; kept as localStorage lair.look.
  var glass = false;
  if (/^\/(lair|admin|backup)(\.html)?\/?$/.test(location.pathname)) {
    try {
      var ask = /[?&]look=(glass|plain)\b/.exec(location.search);
      if (ask) localStorage.setItem('lair.look', ask[1]);
      var pick = localStorage.getItem('lair.look');
      glass = pick === 'glass' || (horizon && pick !== 'plain');
    } catch (e) {}
  }
  if (glass) horizon = true;
  if (horizon) {
    root.setAttribute('data-look', 'horizon');
    var skin = document.createElement('link'); skin.rel = 'stylesheet'; skin.href = '/css/horizon-skin.css?v=3';
    document.head.appendChild(skin);
    if (glass) {
      root.setAttribute('data-glass', '');
      var gl = document.createElement('link'); gl.rel = 'stylesheet'; gl.href = '/css/glass.css?v=5';
      gl.setAttribute('blocking', 'render');                       // the page never shows without its glass
      document.head.appendChild(gl);
      // fetched at once and run as soon as the page is read, so the room is there on the first frame
      var gs = document.createElement('script'); gs.type = 'module'; gs.src = '/js/glass.js?v=5';
      document.head.appendChild(gs);
    } else document.addEventListener('DOMContentLoaded', function () {
      var fx = document.createElement('script'); fx.type = 'module'; fx.src = '/js/horizon-fx.js?v=3';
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
