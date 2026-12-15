// The homepage's Books window, in both looks (16 Dec 2026, his ask: "a books thing on main website so i could choose
// which books are shown to public"). Only the books he ticks in The Lair › Books: cover, title, writer, how far he is
// and his note, from the helper (/public/books). Never the books themselves. Loaded the first time Books is opened.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LABEL = { reading: 'Reading now', read: 'Read', shelf: 'On my shelf' };
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

async function load(EDGE) {
  const res = await fetch(`${EDGE}/public/books`);
  if (!res.ok) throw new Error(`books ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data.items) ? data.items : [])
    .filter((b) => b && typeof b.id === 'string' && typeof b.title === 'string' && b.title)
    .map((b) => ({
      id: b.id, title: b.title, author: typeof b.author === 'string' ? b.author : '', status: LABEL[b.status] ? b.status : 'shelf',
      pct: Number.isFinite(b.pct) ? Math.max(1, Math.min(99, Math.round(b.pct))) : 0, note: typeof b.note === 'string' ? b.note : '',
      cover: typeof b.cover === 'string' && b.cover.startsWith('/public/bookcover/') ? EDGE + b.cover : '',
    }));
}
const cover = (b, big) => `<span class="bs-cover${big ? ' big' : ''}" style="--h:${hue(b.id)}">${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy" decoding="async">` : `<span class="bs-drawn"><b>${esc(b.title)}</b>${b.author ? `<i>${esc(b.author)}</i>` : ''}</span>`}</span>`;
const bar = (b) => (b.status === 'reading' && b.pct ? `<span class="bs-prog"><span class="bs-bar"><span style="width:${b.pct}%"></span></span><span>${b.pct}%</span></span>` : '');

export function mount(el, EDGE) {
  if (!el) return;
  let items = [];
  el.innerHTML = '<p class="bs-wait">Opening the shelf…</p>';
  const paint = () => {
    if (!items.length) { el.innerHTML = '<p class="bs-wait">No books on the shelf just now.</p>'; return; }
    const groups = ['reading', 'read', 'shelf'].map((k) => [k, items.filter((b) => b.status === k)]).filter(([, l]) => l.length);
    el.innerHTML = `<div class="bs">${groups.map(([k, l]) => `<section class="bs-group"><h4 class="bs-h">${LABEL[k]}<small>${l.length}</small></h4><div class="bs-grid">${l.map((b) => `<button class="bs-book" type="button" data-id="${esc(b.id)}" data-bid="${esc(b.id)}" aria-label="${esc(b.title)}">${cover(b)}<span class="bs-t">${esc(b.title)}</span>${b.author ? `<span class="bs-a">${esc(b.author)}</span>` : ''}${bar(b)}${b.note ? '<span class="bs-has">My note</span>' : ''}</button>`).join('')}</div></section>`).join('')}</div>`;
    fixCovers();
  };
  const one = (b) => {
    el.innerHTML = `<div class="bs-one"><button class="bs-back" type="button" data-back>‹ All books</button><div class="bs-one-in" data-bid="${esc(b.id)}">${cover(b, true)}<div class="bs-one-t"><p class="bs-k">${LABEL[b.status]}</p><h4>${esc(b.title)}</h4>${b.author ? `<p class="bs-a">${esc(b.author)}</p>` : ''}${bar(b)}${b.note ? `<blockquote class="bs-note">${esc(b.note)}</blockquote>` : ''}</div></div></div>`;
    fixCovers(); el.scrollTop = 0; el.closest('.wbody, #win-body')?.scrollTo?.(0, 0);
    el.querySelector('[data-back]').focus({ preventScroll: true });
  };
  const fixCovers = () => el.querySelectorAll('.bs-cover img').forEach((img) => img.addEventListener('error', () => { const b = items.find((x) => x.id === img.closest("[data-bid]")?.dataset.bid) || {}; img.outerHTML = `<span class="bs-drawn"><b>${esc(b.title || '')}</b></span>`; }));
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { paint(); return; }
    const b = e.target.closest('[data-id]'); if (!b) return;
    const it = items.find((x) => x.id === b.dataset.id); if (it) one(it);
  });
  load(EDGE).then((list) => { items = list; paint(); }).catch(() => { el.innerHTML = '<p class="bs-wait">The shelf could not be opened just now. Please try again in a moment.</p>'; });
}
