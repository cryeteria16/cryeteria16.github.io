// What's new (16 Dec 2026, his ask: "whenever a user opens the lair they get a little smooth popup notification telling
// them whats new"). A small popup a moment after The Lair opens, only with things that person hasn't seen on this device
// and may use; tap one to open it. Classic: a yellow Windows XP balloon from the tray above the taskbar. Horizon: a glass
// banner that slides down from the top. All of it again: Search › What's new.
// To announce something new: add it at the TOP of NEWS (a new id, plain words, where a tap goes). Public repo: no
// private details here. New shows and films in Watchables join the popup by themselves (`landed` in js/lair.js).
// who: 'owner' for his things only; area: one of photos/movies/music/documents/chat/files.
const NEWS = [
  { id: 'landed-news', date: '2026-12-19', area: 'movies', title: 'New arrivals, here', text: 'This popup now also tells you when new shows, episodes and films land in Watchables.', go: 'videos' },
  { id: 'settings-sections', date: '2026-12-19', who: 'owner', title: 'Settings in sections', text: 'Settings is split into sections you pick from a list, switches save by themselves, and you choose who shows on the sign-in screen (People).', go: 'home' },
  { id: 'profiles', date: '2026-12-19', title: 'Pick your profile', text: 'After a Lock, the sign-in screen shows everyone’s profile: tap yours and type only your password.', go: 'home' },
  { id: 'music-explore', date: '2026-12-19', area: 'music', title: 'Explore music', text: 'Music has an Explore section: look up any song or album and put it on the Wanted list. The player has a new look in Horizon too.', go: 'music' },
  { id: 'wt-own', date: '2026-12-19', area: 'movies', title: 'Watchables has its own button', text: 'It sits in the bar at the bottom now, beside the Gallery, with new “Because you watched” rows.', go: 'videos' },
  { id: 'velvet', date: '2026-12-19', title: 'A calmer Horizon', text: 'The blue is gone: Horizon in The Lair is now neutral with a hint of deep purple, and every menu has the new look.', go: 'home' },
  { id: 'hover-peek', date: '2026-12-19', area: 'movies', title: 'Hover previews in Watchables', text: 'On a computer in Horizon, rest the pointer on a title to see what it is about, with Play and Download.', go: 'videos' },
  { id: 'cinema', date: '2026-12-19', area: 'movies', title: 'Watchables goes cinematic', text: 'In Horizon at night the big picture now fills the screen edge to edge and fades into the rows.', go: 'videos' },
  { id: 'look-switch', date: '2026-12-19', title: 'Switch look from the taskbar', text: 'The new button beside the light switch flips The Lair between Classic and Horizon. It works with no connection too.', go: 'home' },
  { id: 'smooth', date: '2026-12-19', area: 'movies', title: 'Smoother Watchables', text: 'Pages open faster and fade into each other, going back is instant, and adding to the watchlist answers at once with a little spring.', go: 'videos' },
  { id: 'offline', date: '2026-12-19', title: 'More works with no connection', text: 'The homepage and PDF Tool now open offline once visited. Calendar, Wishlist and Clipboard changes made offline send themselves later. Downloads keep automatic subtitles.', who: 'owner' },
  { id: 'autosubs', date: '2026-12-19', area: 'movies', title: 'Subtitles for everything', text: 'No subtitles on a film? Tap the Subtitles button in the player and pick Auto: the PC writes them in a few minutes. Off switches them off again.', go: 'videos' },
  { id: 'explore', date: '2026-12-19', area: 'movies', title: 'Explore, and a watchlist', text: 'Watchables has an Explore button: browse films and shows by genre and tap + on what you’d like to watch. It goes on a watchlist for Ibad to get.', go: 'videos' },
  { id: 'quality', date: '2026-12-19', area: 'movies', title: 'Pick the quality', text: 'The player has a Quality button: Auto, Original, 720p or 480p. Lighter copies save mobile data; the PC makes one the first time, in a few minutes.', go: 'videos' },
  { id: 'scrub-pics', date: '2026-12-19', area: 'movies', title: 'See where you’ll land in a film', text: 'In the Horizon player, move along the line and a small picture shows that moment. A film gets its pictures the first time it’s played.', go: 'videos' },
  { id: 'watched-ticks', date: '2026-12-19', area: 'movies', title: 'Watched ticks, genres and Surprise me', text: 'Watchables now ticks what you finish, has rows like Top rated and Comedy, and a Surprise me button for something you haven’t seen. The player also has a picture-in-picture button.', go: 'videos' },
  { id: 'walkie', date: '2026-12-17', area: 'chat', title: 'Walkie-talkie in the Lounge', text: 'Tick Walkie-talkie in Chat’s Lounge box, then hold Talk to speak and let go to stop. Handy on a phone.', go: 'comms' },
  { id: 'google-hub', date: '2026-12-17', who: 'owner', title: 'Google Hub on Home', text: 'Home has a Google Hub app now: it opens the Hub’s Google link in a new tab. It’s also in Search.', go: 'home' },
  { id: 'photo-zoom', date: '2026-12-16', area: 'photos', title: 'Zoom into your photos', text: 'Open a photo and pinch, double-tap or use the slider under it to look closer (up to 6×). The Gallery also has a slider for picture size.', go: 'photos' },
  { id: 'downloads-tiles', date: '2026-12-16', area: 'movies', title: 'Downloads, tidier and quicker', text: 'Watchables › Downloads now shows your films and shows as tiles (a show once, with how many episodes are here), and Watchables opens faster when lots is downloaded.', go: 'videos' },
  { id: 'gallery-fast', date: '2026-12-16', area: 'photos', title: 'A quicker Gallery', text: 'Pictures you’ve seen stay on this device and show at once. At home they come straight from the PC over Wi-Fi.', go: 'photos' },
  { id: 'book-covers', date: '2026-12-16', who: 'owner', title: 'Covers for every book', text: 'Books with no cover now get one by themselves. To pick a different one: ⋯ on a book › Choose a cover.', go: 'books' },
  { id: 'standby', date: '2026-12-16', title: 'StandBy', text: 'Tap the big clock on Home: a bedside clock with the weather, what’s next and your photos. Red at night.', run: 'standby' },
  { id: 'book-highlights', date: '2026-12-16', who: 'owner', title: 'Highlights and notes in Books', text: 'Select words while reading to highlight them in a colour or add a note. They’re listed under Contents.', go: 'books' },
  { id: 'book-scroll', date: '2026-12-16', who: 'owner', title: 'Scroll or turn pages', text: 'In a book, Aa now lets you scroll through a chapter instead of turning pages.', go: 'books' },
  { id: 'book-website', date: '2026-12-16', who: 'owner', title: 'Your books on the homepage', text: 'Books › Website: tick the books visitors can see, with a note for each.', go: 'books' },
  { id: 'books-v2', date: '2026-12-15', who: 'owner', title: 'A new Books', text: 'A Continue reading card, a sorted Library, and full-screen pages that turn like a real book.', go: 'books' },
  { id: 'lounge', date: '2026-12-16', area: 'chat', title: 'The Lounge', text: 'The voice room is now the Lounge. Sit in it from any video, and join what the others are watching.', go: 'comms' },
  { id: 'comms', date: '2026-12-15', area: 'chat', title: 'Chat and a voice room', text: 'Home › Chat: message everyone or one person, or join the Lounge to talk.', go: 'comms' },
  { id: 'year-chips', date: '2026-12-15', area: 'photos', title: 'Jump to a year in the Gallery', text: 'A row of years under the filters takes you straight to any year.', go: 'photos' },
  { id: 'tidy-home', date: '2026-12-15', title: 'A tidier Home', text: 'Your most-used apps first, with All apps under them for the rest.', go: 'home' },
];
const KEEP_DAYS = 14; // older news never pops up (still in the list)
const MAX_LIST = 20;
let L = null;
let pop = null; let hideTimer = 0;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const seenKey = () => `lair.news.seen:${L.who()}`;
const forMe = (n) => (n.who !== 'owner' || !L.isPerson()) && (!n.area || L.may(n.area));
const glass = () => document.documentElement.dataset.look === 'horizon';
const dayLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Called by lair.js a moment after The Lair opens
export async function check(deps) {
  L = deps;
  const seen = new Set(L.store.get(seenKey()) || []);
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  const fresh = NEWS.filter((n) => forMe(n) && !seen.has(n.id) && Date.parse(`${n.date}T23:59:59+04:00`) > cutoff);
  // what has landed in Watchables since this device last said so (worked out by lair.js), first in the same popup
  let land = ''; try { land = (await L.landed?.()) || ''; } catch { /* the PC is asleep */ }
  if (land) fresh.unshift({ id: 'landed', landed: true, title: 'New in Watchables', text: land, go: 'videos' });
  if (!fresh.length || L.busy?.()) return;
  show(fresh);
}
// Search › What's new: everything, newest first
export function list(deps) {
  L = deps;
  const all = NEWS.filter(forMe).slice(0, MAX_LIST);
  const body = L.openSheet('What’s new in The Lair', `<div class="nw-list">${all.map((n, i) => `<button type="button" class="nw-row" data-i="${i}"><small>${esc(dayLabel(n.date))}</small><b>${esc(n.title)}</b><span>${esc(n.text)}</span></button>`).join('') || '<p class="sheet-note">Nothing new yet.</p>'}</div>`);
  body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { L.closeSheet(); openItem(all[Number(b.dataset.i)]); }));
  markSeen(all);
}

function show(fresh) {
  pop?.remove();
  const top = fresh.slice(0, 2); const more = fresh.length - top.length;
  pop = document.createElement('div');
  pop.className = `nw ${glass() ? 'nw-glass' : 'nw-xp'}`;
  pop.setAttribute('role', 'status'); pop.setAttribute('aria-live', 'polite');
  pop.innerHTML = `
    <div class="nw-head"><span class="nw-ic" aria-hidden="true">i</span><b>New in The Lair</b><button type="button" class="nw-x" aria-label="Close"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"/></svg></button></div>
    ${top.map((n, i) => `<button type="button" class="nw-item" data-i="${i}"><b>${esc(n.title)}</b><span>${esc(n.text)}</span></button>`).join('')}
    ${more > 0 ? `<button type="button" class="nw-more">and ${more} more new ${more === 1 ? 'thing' : 'things'} ›</button>` : ''}`;
  document.body.appendChild(pop);
  requestAnimationFrame(() => requestAnimationFrame(() => pop?.classList.add('in')));
  const done = () => { markSeen(fresh); hide(); };
  pop.querySelector('.nw-x').addEventListener('click', done);
  pop.querySelectorAll('.nw-item').forEach((b) => b.addEventListener('click', () => { done(); openItem(top[Number(b.dataset.i)]); }));
  pop.querySelector('.nw-more')?.addEventListener('click', () => { done(); list(L); });
  // Stays 12 s, longer while a finger or the mouse is on it; flick it away (up in Horizon, sideways in Classic)
  const wait = (ms) => { clearTimeout(hideTimer); hideTimer = setTimeout(done, ms); };
  wait(12000);
  pop.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  pop.addEventListener('pointerleave', () => wait(5000));
  let y0 = null; let x0 = 0;
  pop.addEventListener('pointerdown', (e) => { y0 = e.clientY; x0 = e.clientX; clearTimeout(hideTimer); });
  pop.addEventListener('pointerup', (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0; const dx = e.clientX - x0; y0 = null;
    if ((glass() && dy < -30) || (!glass() && Math.abs(dx) > 60)) done(); else wait(5000);
  });
}
function hide() {
  clearTimeout(hideTimer);
  const p = pop; pop = null; if (!p) return;
  p.classList.remove('in'); p.classList.add('out');
  setTimeout(() => p.remove(), 450);
}
function markSeen(items) {
  const seen = new Set(L.store.get(seenKey()) || []);
  for (const n of items) { if (n.landed) L.landedSeen?.(); else seen.add(n.id); }
  L.store.set(seenKey(), [...seen].slice(-200));
}
function openItem(n) {
  if (!n) return;
  if (n.run === 'standby') L.openStandby();
  else if (n.go) L.openView(n.go);
}
