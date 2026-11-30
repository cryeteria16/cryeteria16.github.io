// Homepage data comes from the always-on helper (api.ibadhasan.com), so it works even when
// the home PC is off. No Firebase, no third-party trackers, no fonts to download.
const EDGE = 'https://api.ibadhasan.com';
const $ = (id) => document.getElementById(id);

// Count a visit once per browser session (city and country come from Cloudflare; no IP is kept)
try {
  if (!sessionStorage.getItem('visited')) {
    sessionStorage.setItem('visited', '1');
    fetch(`${EDGE}/public/visit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'Portfolio View' }), keepalive: true }).catch(() => {});
  }
} catch (e) {}

$('year').textContent = new Date().getFullYear();

const vcard = { name: 'Ibad Hasan', phone: '', email: '' };
let photos = [];

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// Only ever link to a normal web address, whatever was typed in Settings
function webLink(v) {
  let s = text(v);
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : '';
  } catch (e) { return ''; }
}

// ---------- Profile (set from The Lair's Settings). Anything left blank is hidden. ----------
function showProfile(p) {
  if (text(p.heroTitle)) $('hero-title').textContent = text(p.heroTitle);
  if (text(p.heroSub)) $('hero-sub').textContent = text(p.heroSub);

  const bio = text(p.bio);
  if (bio) {
    $('bio').textContent = bio;
    $('about').hidden = false;
    $('nav-about').hidden = false;
  }

  const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(text(p.email)) ? text(p.email) : '';
  if (email) {
    $('email-row').href = `mailto:${email}`;
    $('email-text').textContent = email;
    $('email-row').hidden = false;
  }

  const socials = [['ig', 'Instagram'], ['x', 'X'], ['git', 'GitHub']]
    .map(([key, name]) => ({ name, url: webLink(p.socials?.[key]) }))
    .filter((s) => s.url);
  for (const s of socials) {
    const a = document.createElement('a');
    a.className = 'chip';
    a.href = s.url;
    a.target = '_blank';
    a.rel = 'me noopener noreferrer';
    a.textContent = s.name;
    $('socials').appendChild(a);
  }
  $('socials').hidden = !socials.length;

  if (text(p.vcardName)) vcard.name = text(p.vcardName);
  vcard.phone = text(p.vcardPhone);
  vcard.email = email;
  $('vcard').hidden = !(vcard.phone || vcard.email);

  if (email || socials.length || vcard.phone) {
    $('contact').hidden = false;
    $('nav-contact').hidden = false;
  }
}

// ---------- Photos ----------
const tiles = new Map(); // photo -> its button on the page
const tabletUp = matchMedia('(min-width: 700px)');
const desktopUp = matchMedia('(min-width: 1100px)');

// Deal the photos out across the columns: 2 on a phone, 3 on an iPad, 4 on a desktop, and never
// more columns than photos. Each photo goes to whichever column is shortest so far, so the
// columns end up about the same length. A photo's shape is only known once it has loaded, so
// this runs again as they arrive, and only touches the page when the arrangement changes.
let arrangement = '';
function layoutGallery() {
  const gallery = $('gallery');
  const cols = Math.min(photos.length, desktopUp.matches ? 4 : tabletUp.matches ? 3 : 2);
  const heights = new Array(cols).fill(0);
  const places = photos.map((photo) => {
    const c = heights.indexOf(Math.min(...heights));
    heights[c] += (photo.shape || 1.25) + 0.05;
    return c;
  });
  $('gallery-note').hidden = photos.length > 0;
  const next = `${cols}:${places.join('')}:${photos.map((p) => p.url).join('|')}`;
  if (next === arrangement) return;
  arrangement = next;
  const columns = Array.from({ length: cols }, () => {
    const col = document.createElement('div');
    col.className = 'col';
    return col;
  });
  photos.forEach((photo, i) => columns[places[i]].appendChild(tiles.get(photo)));
  gallery.dataset.cols = cols;
  gallery.replaceChildren(...columns);
}
let layoutQueued = false;
function queueLayout() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; layoutGallery(); });
}
tabletUp.addEventListener('change', layoutGallery);
desktopUp.addEventListener('change', layoutGallery);

function renderGallery(emptyMessage) {
  tiles.clear();
  arrangement = '';
  $('gallery-note').textContent = emptyMessage;

  photos.forEach((photo, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shot';
    btn.setAttribute('aria-label', `Open photo${photo.date ? `, ${photo.date}` : ''}`);
    const img = document.createElement('img');
    img.alt = 'Photograph by Ibad Hasan';
    img.decoding = 'async';
    img.loading = i < 4 ? 'eager' : 'lazy';
    img.addEventListener('load', () => {
      img.classList.add('in');
      if (img.naturalWidth) { photo.shape = img.naturalHeight / img.naturalWidth; queueLayout(); }
    });
    // A photo that will not load is taken out rather than left as a broken box
    img.addEventListener('error', () => {
      photos = photos.filter((p) => p !== photo);
      tiles.delete(photo);
      layoutGallery();
    });
    img.src = photo.url;
    btn.appendChild(img);
    btn.addEventListener('click', () => openViewer(photos.indexOf(photo)));
    tiles.set(photo, btn);
  });
  layoutGallery();
}

async function load() {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 10000);
  try {
    const res = await fetch(`${EDGE}/public/site`, { signal: stop.signal });
    if (!res.ok) throw new Error(`site ${res.status}`);
    const data = await res.json();
    showProfile(data.profile || {});
    photos = (Array.isArray(data.exhibition) ? data.exhibition : [])
      .filter((x) => x && typeof x.url === 'string' && x.url.startsWith('/'))
      .map((x) => ({ url: EDGE + x.url, date: text(x.date) }));
    renderGallery('New work is on its way.');
  } catch (e) {
    photos = [];
    renderGallery('Photos can’t load right now. Please try again in a little while.');
  } finally {
    clearTimeout(timer);
    document.body.classList.remove('loading');
  }
}
load();

// ---------- Photo viewer: tap a photo to see it full screen ----------
const viewer = $('viewer');
let current = 0;

function showPhoto(i) {
  if (!photos.length) return;
  current = (i + photos.length) % photos.length;
  const photo = photos[current];
  $('viewer-img').src = photo.url;
  const count = photos.length > 1 ? `${current + 1} of ${photos.length}` : '';
  $('viewer-cap').textContent = [count, photo.date].filter(Boolean).join(' · ');
  $('viewer-prev').hidden = $('viewer-next').hidden = photos.length < 2;
  if (photos.length > 1) new Image().src = photos[(current + 1) % photos.length].url; // have the next one ready
}

function openViewer(i) {
  if (i < 0) return;
  if (typeof viewer.showModal !== 'function') { window.open(photos[i].url, '_blank', 'noopener'); return; } // very old browsers
  showPhoto(i);
  if (!viewer.open) viewer.showModal();
  document.documentElement.classList.add('viewer-open');
}

viewer.addEventListener('close', () => {
  document.documentElement.classList.remove('viewer-open');
  $('viewer-img').removeAttribute('src');
});
$('viewer-close').addEventListener('click', () => viewer.close());
$('viewer-prev').addEventListener('click', () => showPhoto(current - 1));
$('viewer-next').addEventListener('click', () => showPhoto(current + 1));
// Tapping the dark area around the photo closes it
viewer.addEventListener('click', (e) => { if (e.target === viewer || e.target === $('viewer-stage')) viewer.close(); });
viewer.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') showPhoto(current - 1);
  if (e.key === 'ArrowRight') showPhoto(current + 1);
});

// Swipe left or right for the next photo (ignored while pinch-zoomed in)
let swipe = null;
viewer.addEventListener('touchstart', (e) => {
  swipe = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
viewer.addEventListener('touchend', (e) => {
  if (!swipe || photos.length < 2 || (window.visualViewport && window.visualViewport.scale > 1.05)) { swipe = null; return; }
  const dx = e.changedTouches[0].clientX - swipe.x;
  const dy = e.changedTouches[0].clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) showPhoto(current + (dx < 0 ? 1 : -1));
}, { passive: true });

// ---------- Save to contacts ----------
$('vcard').addEventListener('click', () => {
  const oneLine = (v) => v.replace(/[\r\n]+/g, ' ');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${oneLine(vcard.name)}`];
  if (vcard.phone) lines.push(`TEL;TYPE=CELL:${oneLine(vcard.phone)}`);
  if (vcard.email) lines.push(`EMAIL:${vcard.email}`);
  lines.push('URL:https://ibadhasan.com', 'END:VCARD');
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/vcard' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${vcard.name.replace(/[^a-zA-Z0-9]/g, '_')}.vcf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});
