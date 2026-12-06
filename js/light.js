// Day or night, shared by The Lair, Settings and Phone backup.
// Uses the same switch as the bulb on the homepage, so the whole site stays in one light.
// Loaded in the <head> so the page never flashes the wrong colours.
(function () {
  var root = document.documentElement;
  var KEY = 'os.light';
  function recall() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function set(mode) {
    root.setAttribute('data-light', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === 'night' ? '#463b82' : '#0f55d0';
    var lamps = document.querySelectorAll('[data-lamp]');
    for (var i = 0; i < lamps.length; i++) lamps[i].setAttribute('aria-pressed', String(mode === 'night'));
  }
  set(recall() === 'night' ? 'night' : 'day');
  document.addEventListener('DOMContentLoaded', function () { set(root.getAttribute('data-light')); });
  document.addEventListener('click', function (e) {
    var lamp = e.target && e.target.closest ? e.target.closest('[data-lamp]') : null;
    if (!lamp) return;
    var next = root.getAttribute('data-light') === 'night' ? 'day' : 'night';
    set(next);
    try { localStorage.setItem(KEY, next); } catch (err) {}
  });
  // Another tab (or the homepage) flipped the switch
  window.addEventListener('storage', function (e) { if (e.key === KEY) set(e.newValue === 'night' ? 'night' : 'day'); });
})();
