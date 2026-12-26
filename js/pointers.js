// Windows XP's mouse pointers for the Classic look on a computer (26 Dec 2026, his pick): drawn here as small pixel pictures,
// with the soft shadow XP put under them. Loaded by js/xp.js, never on Horizon and never on a touch screen. Kept per device in
// localStorage os.ptr ('0' = off). Every "cursor: something" in the page's own styles is pointed at a variable, and the
// variables hold the pictures; a browser that cannot use them keeps its own pointer.
(function () {
  var root = document.documentElement; var KEY = 'os.ptr';
  // x = black, o = white, # = 50% grey, s = sand
  var ARROW = 'x|xx|xox|xoox|xooox|xoooox|xooooox|xoooooox|xooooooox|xoooooooox|xoooooxxxxx|xooxoox|xox xoox|xx  xoox|x    xoox|     xoox|      xx';
  var ART = {
    default: [1, 1, ARROW],
    pointer: [7, 1, '      xx|     xoox|     xoox|     xoox|     xoox|     xooxxx|     xooxooxxx|     xooxooxooxx|     xooxooxooxox| xxx xoooooooooox|xooxxooooooooooox|xoooxooooooooooox| xooxooooooooooox|  xxooooooooooox|   xoooooooooox|   xooooooooox|    xoooooooox|    xooooooox|    xxxxxxxxx'],
    text: [4, 9, 'xxx xxx|   x|   x|   x|   x|   x|   x|   x|   x|   x|   x|   x|   x|   x|   x|   x|xxx xxx'],
    wait: [8, 11, 'xxxxxxxxxxxxxxx|xoooooooooooooX|xxxxxxxxxxxxxxx| xooooooooooox| xooooooooooox| xoosososososx| xxoososososxx|  xxoososooxx|   xxoosoxx|    xxoxoxx|     xoox|    xxoooxx|   xxoosooxx|  xxooososooxx| xxooooosoooox| xooooososooox| xoososososoox| xosososososox|xxxxxxxxxxxxxxx|xoooooooooooooX|xxxxxxxxxxxxxxx'],
    move: [11, 11, '          x|         xox|        xooox|       xxxoxxx|         xox|   x     xox     x|  xx     xox     xx| xoxxxxxxxoxxxxxxxox|xoooooooooooooooooooox'],
    crosshair: [9, 9, '        x|        x|        x|        x|        x|        x|        x|        x|xxxxxxxxxxxxxxxxx|        x|        x|        x|        x|        x|        x|        x|        x'],
    'not-allowed': [9, 9, '     xxxxxxx|   xxooooooxxx|  xoooxxxxxoooxx| xoooxx   xoooox| xoxx     xooxox|xoox     xoox xoox|xoox    xoox  xoox|xox    xoox    xox|xox   xoox     xox|xox  xoox      xox|xoox xoox    xoox|xooxxoox     xoox| xoxoox     xxox| xoooox    xxoox|  xxooxxxxxooox|    xxooooooxx|      xxxxxx'],
    'zoom-in': [6, 6, '   xxxxx|  xooooox| xooxxxoox|xooox xooox|xoxxx xxxox|xox     xox|xoxxx xxxox|xooox xooox| xooxxxoox|  xoooooooxx|   xxxxxooox|        xooox|         xooox|          xoox|           xx'],
    grab: [8, 9, '      xx xx|   xxxooxooxx|  xooxooxooxox|  xooxooxooxoxx|   xooooooooxoox| xx xoooooooooox|xooxxooooooooox|xoooxoooooooooox| xooxooooooooox|  xoooooooooox|   xooooooooox|   xoooooooox|    xooooooox|    xooooooox'],
    grabbing: [8, 7, '    xx xx xx|   xooxooxooxx|   xoooooooooox|    xooooooooox|  xxxoooooooooox| xoooooooooooox| xooooooooooox|  xooooooooooox|   xoooooooox|    xooooooox|    xooooooox'],
  };
  // both arrow heads are drawn once and turned
  var LINE = [[0, 'ns-resize'], [90, 'ew-resize'], [45, 'nesw-resize'], [135, 'nwse-resize']];
  function px(rows, fill, shift) { // the pixels of one kind as one path
    var d = ''; rows.forEach(function (r, y) { for (var x = 0; x < r.length; x++) { var c = r[x] === 'X' ? 'x' : r[x]; if (fill === '*' ? c !== ' ' : c === fill) { var n = 1; while (x + n < r.length && (fill === '*' ? r[x + n] !== ' ' : r[x + n] === fill)) n++; d += 'M' + (x + shift) + ' ' + (y + shift) + 'h' + n + 'v1h-' + n + 'z'; x += n - 1; } } });
    return d;
  }
  var svg = function (inner, hot, name) { return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">' + inner + '</svg>') + '") ' + hot[0] + ' ' + hot[1] + ', ' + name; };
  function picture(name) {
    var a = ART[name]; var rows = a[2].split('|');
    if (name === 'move') rows = rows.concat(rows.slice(0, 8).reverse()); // the lower half is the upper one, mirrored
    var soft = name === 'text' || name === 'crosshair' ? [[0, 1], [2, 1], [1, 0], [1, 2]].map(function (s) { return '<path fill="#fff" fill-opacity=".8" transform="translate(' + (s[0] - 1) + ' ' + (s[1] - 1) + ')" d="' + px(rows, '*', 1) + '"/>'; }).join('') : '<path fill="#000" fill-opacity=".13" d="' + px(rows, '*', 3) + '"/><path fill="#000" fill-opacity=".13" d="' + px(rows, '*', 2) + '"/>';
    return svg('<g shape-rendering="crispEdges">' + soft + '<path fill="#fff" d="' + px(rows, 'o', 1) + '"/><path fill="#d9b25c" d="' + px(rows, 's', 1) + '"/><path d="' + px(rows, 'x', 1) + '"/></g>', a, name);
  }
  function line(turn, name) { return svg('<path transform="rotate(' + turn + ' 12 12)" d="M12 1.5l4.5 5h-3v11h3l-4.5 5-4.5-5h3v-11h-3z" fill="#fff" stroke="#000" stroke-linejoin="miter"/>', [12, 12], name); }

  var KNOWN = Object.keys(ART).concat(LINE.map(function (l) { return l[1]; })); var AS = { progress: 'wait', 'all-scroll': 'move', 'col-resize': 'ew-resize', 'row-resize': 'ns-resize', 'zoom-out': 'zoom-in' };
  var done = typeof WeakSet === 'function' ? new WeakSet() : null;
  function walk(rules) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i]; var c = r.style && r.style.cursor;
      if (c && /^[a-z-]+$/.test(c)) { var n = AS[c] || c; if (KNOWN.indexOf(n) >= 0) r.style.setProperty('cursor', 'var(--ptr-' + n + ', ' + c + ')', r.style.getPropertyPriority('cursor')); }
      if (r.cssRules && r.cssRules.length) walk(r.cssRules);
    }
  }
  function sweep() { for (var i = 0; i < document.styleSheets.length; i++) { var s = document.styleSheets[i]; try { if (s.ownerNode && s.ownerNode.id === 'ptr-css') continue; var r = s.cssRules; if (!done || !done.has(s)) { walk(r); if (done) done.add(s); } } catch (e) { /* still loading, or not ours */ } } }
  function wear(on) {
    var st = document.getElementById('ptr-css');
    if (!on) { if (st) st.remove(); return; }
    if (st) return;
    st = document.createElement('style'); st.id = 'ptr-css';
    st.textContent = ':root{' + Object.keys(ART).map(function (n) { return '--ptr-' + n + ':' + picture(n) + ';'; }).join('') + LINE.map(function (l) { return '--ptr-' + l[1] + ':' + line(l[0], l[1]) + ';'; }).join('')
      + 'cursor:var(--ptr-default)}:where(a[href],summary,select){cursor:var(--ptr-pointer)}:where(button,input,label){cursor:var(--ptr-default)}:where(textarea,[contenteditable="true"],input:not([type]),input[type="text"],input[type="search"],input[type="password"],input[type="email"],input[type="url"],input[type="number"]){cursor:var(--ptr-text)}';
    document.head.insertBefore(st, document.head.firstChild); sweep();
  }
  var read = function () { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } };
  window.xpPointers = { on: read, set: function (v) { try { if (v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '0'); } catch (e) {} wear(v); mark(); } };
  function mark() { var b = document.querySelectorAll('[data-ptr]'); for (var i = 0; i < b.length; i++) b[i].checked = read(); }
  wear(read());
  document.addEventListener('change', function (e) { if (e.target && e.target.matches && e.target.matches('[data-ptr]')) window.xpPointers.set(e.target.checked); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) { wear(read()); mark(); } });
  // styles that arrive later (each app brings its own)
  document.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'LINK' && document.getElementById('ptr-css')) sweep(); }, true);
  window.addEventListener('load', function () { if (document.getElementById('ptr-css')) sweep(); });
})();
