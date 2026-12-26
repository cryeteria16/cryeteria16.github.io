// Windows XP came in three colours: blue, olive green and silver (22 Dec 2026). Classic look only, by day; the
// night look stays black. Kept per device in localStorage os.xp ('' = blue), shared by the homepage, The Lair, Settings and
// Phone backup, like the day / night switch. A plain script in the <head>, after js/light.js where the page has it, so the
// page never flashes blue first. The colours themselves are css/xp.css, loaded only when another one than blue is chosen.
(function () {
  var root = document.documentElement; var KEY = 'os.xp'; var CSS = '/css/xp.css?v=2';
  var LIST = [['', 'Blue', '#0f55d0'], ['olive', 'Olive green', '#8c9d5e'], ['silver', 'Silver', '#8587a3']];
  var classic = root.getAttribute('data-look') !== 'horizon';
  var mouse = classic && !!window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var known = function (v) { return v === 'olive' || v === 'silver' ? v : ''; };
  var read = function () { try { return known(localStorage.getItem(KEY)); } catch (e) { return ''; } };
  function sheet() {
    if (document.getElementById('xp-css')) return;
    var l = document.createElement('link'); l.id = 'xp-css'; l.rel = 'stylesheet'; l.href = CSS; l.setAttribute('blocking', 'render'); document.head.appendChild(l);
  }
  function wear(v) {
    if (!classic) return;
    if (v) { sheet(); root.setAttribute('data-xp', v); } else root.removeAttribute('data-xp');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && root.getAttribute('data-light') !== 'night') meta.content = window.xpLook.bar();
    var on = document.querySelectorAll('[data-xpc]'); for (var i = 0; i < on.length; i++) on[i].setAttribute('aria-pressed', String(on[i].getAttribute('data-xpc') === v));
  }
  window.xpLook = {
    classic: classic,
    // the browser's own bar on a phone, by day
    bar: function () { var v = read(); for (var i = 0; i < LIST.length; i++) if (LIST[i][0] === v) return LIST[i][2]; return LIST[0][2]; },
    set: function (v) { v = known(v); try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) {} wear(v); },
    // three small windows to pick from
    html: function () {
      sheet(); var now = read();
      return '<div class="xpc" role="group" aria-label="Window colours">' + LIST.map(function (c) { return '<button type="button" class="xpc-b" data-xpc="' + c[0] + '" aria-pressed="' + (c[0] === now) + '"><span class="xpc-w xpc-' + (c[0] || 'blue') + '" aria-hidden="true"><i></i><b></b></span><span>' + c[1] + '</span></button>'; }).join('') + '</div>'
        + (mouse ? '<label class="xpc-p"><input type="checkbox" data-ptr' + (!window.xpPointers || window.xpPointers.on() ? ' checked' : '') + '><span>Windows XP mouse pointers</span></label>' : '');
    },
  };
  wear(read());
  // XP's mouse pointers (js/pointers.js, 26 Dec 2026): Classic, and only where there is a mouse
  if (mouse) { var p = document.createElement('script'); p.src = '/js/pointers.js?v=1'; p.async = false; document.head.appendChild(p); }
  document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('[data-xpc]') : null; if (b) window.xpLook.set(b.getAttribute('data-xpc')); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) wear(read()); });
})();
