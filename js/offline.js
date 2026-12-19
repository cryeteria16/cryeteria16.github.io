// Keeps the public pages on this device so the site opens with no connection (19 Dec 2026, his ask). Loaded by the
// homepage a moment after it is up. sw.js does the keeping; this hands it the list: this page and what it loaded, the
// other look, the PDF Tool, and (not on mobile data or with data saving on) the Film photos.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
    const c = navigator.connection; const light = !!c && (!!c.saveData || c.type === 'cellular');
    const mine = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin + '/'));
    const keep = [location.pathname, ...mine, '/404.html'];
    if (!light) {
      keep.push('/', '/horizon', '/pdf');
      for (let i = 1; i <= 10; i++) { const n = String(i).padStart(2, '0'); keep.push(`/img/film/kleve-${n}-s.webp`, `/img/film/kleve-${n}.webp`); }
    }
    reg.active?.postMessage({ keep });
  }).catch(() => {});
}
