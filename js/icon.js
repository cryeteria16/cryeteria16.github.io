// The site's icon in the browser tab and on a phone's home screen (Dec 2026): the owner's own picture if the owner uploaded one
// in Settings › Website, else the standard icon in /icons (the owner's mark). Loaded in the <head> of every page (not pdf.html, a made
// file). The last answer is remembered (localStorage os.icon) so it shows at once; the helper is asked once per visit.
(function () {
  var EDGE = 'https://api.ibadhasan.com', KEY = 'os.icon';
  var links = [].slice.call(document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]'));
  links.forEach(function (l) { l.setAttribute('data-standard', l.getAttribute('href')); });
  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    var t = document.createElement('link'); t.rel = 'apple-touch-icon'; t.setAttribute('data-standard', '/icons/apple-touch-icon.png'); t.href = '/icons/apple-touch-icon.png';
    document.head.appendChild(t); links.push(t);
  }
  function use(url) {
    links.forEach(function (l) {
      if (url) { l.href = url; l.type = 'image/png'; l.removeAttribute('sizes'); }
      else l.href = l.getAttribute('data-standard');
    });
  }
  var mine = null;
  try { mine = localStorage.getItem(KEY); } catch (e) {}
  if (mine) use(mine);
  window.siteIcon = function (url) { // Settings calls this after a change, so the tab shows it straight away
    try { if (url) localStorage.setItem(KEY, url); else localStorage.removeItem(KEY); } catch (e) {}
    use(url || '');
  };
  try { if (sessionStorage.getItem(KEY + '.asked')) return; } catch (e) {}
  // The homepage reads the same answer (window.siteData), so it is asked for once. The visit only counts as asked once an
  // answer came (Dec 2026: going on to /horizon cut the request short, and the icon then never updated there).
  window.siteData = fetch(EDGE + '/public/site').then(function (r) { if (!r.ok) throw new Error('site ' + r.status); return r.json(); });
  window.siteData.then(function (d) {
    try { sessionStorage.setItem(KEY + '.asked', '1'); } catch (e) {}
    if (!d || !d.profile) return;
    var url = typeof d.profile.iconUrl === 'string' && d.profile.iconUrl.indexOf('/public/icon') === 0 ? EDGE + d.profile.iconUrl : '';
    if (url !== (mine || '')) window.siteIcon(url);
  }).catch(function () {});
})();
