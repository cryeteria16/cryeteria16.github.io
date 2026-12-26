// Settings › iPhone › Your own logos (26 Dec 2026, his pick): a picture for each app, drawn with the pen of his own mark: one thin
// line that lands with a dot, swells a little and runs out. The drawings are his site's own; no app's real logo is copied.
// Two ways onto the iPhone: one profile that adds an icon for every ticked app (made by the PC, lair-server logos.js), or the
// pictures by themselves, for a Shortcut per app.
//   mount(el, { pc(path, options) -> JSON, esc, vault })
//
// A drawing is strokes in a 100 x 100 square: an SVG path; "~" in front runs out thin; "." is a dot: x,y,size.
const O = 'M52 25C35 24 25 37 25 50C26 66 38 76 51 75C66 74 76 63 75 49C74 34 64 25 50 25';
export const DRAW = {
  lair: [],
  phone: ['M34 27C26 34 30 47 41 59C53 71 66 74 73 66', 'M34 27L44 39L39 45', 'M73 66L61 56L55 61'],
  messages: ['M50 28C31 28 23 39 25 49C27 60 37 65 46 65C45 71 41 75 36 78C49 77 56 71 60 64C72 60 78 52 76 43C74 33 64 27 52 28'],
  mail: ['M24 35L76 34L75 68L25 69L24 37', '~M25 36C37 48 46 55 50 55C55 55 66 45 75 35'],
  camera: ['M25 41L37 40L42 31L58 31L63 40L75 40L74 70L26 71L25 43', 'M57 49C53 45 44 46 42 53C41 60 47 65 53 63C60 61 61 54 57 49', '.67,47,1.8'],
  photos: ['M25 30L75 29L75 71L26 72L25 32', '~M27 65C35 53 39 48 43 50C48 54 50 61 54 60C58 57 61 53 64 53C68 54 71 59 74 64', '.61,41,3.2'],
  maps: ['M50 76C41 63 32 54 32 43C32 32 41 25 50 25C60 25 68 33 68 43C68 54 59 63 50 74', '.50,43,4.6'],
  calendar: ['M26 35L74 34L74 72L27 73L26 37', '~M27 47L73 46', 'M38 27L38 39', 'M62 26L62 38', '.50,60,3.4'],
  clock: [O, 'M50 36L50 51L61 58'],
  weather: ['M34 69C24 68 22 57 30 53C31 43 42 38 50 44C56 38 67 42 67 52C77 53 77 67 67 69L36 69', '~M58 34C62 28 71 29 74 36C76 41 75 44 73 47', '~M55 25L53 20', '~M72 24L76 20', '~M80 38L85 38'],
  notes: ['M31 25L69 25L69 75L31 75L31 27', '~M39 39C45 35 51 43 61 38', '~M39 51C45 47 52 55 61 50', '~M39 63C43 60 46 65 52 62'],
  reminders: ['.29,34,3.4', '.29,51,3.4', '.29,68,3.4', '~M40 34C52 32 62 35 74 33', '~M40 51C52 49 62 52 74 50', '~M40 68C48 66 54 69 62 67'],
  music: ['M43 67L43 33L70 26L70 60', '~M43 44L70 37', '.37,68,6.2', '.64,61,6.2'],
  files: ['M24 36L42 35L48 42L76 42L74 71L26 72L24 38', '~M31 53L69 52'],
  settings: ['M32 25L32 75', 'M50 25L50 75', 'M68 25L68 75', '.32,59,5.6', '.50,39,5.6', '.68,54,5.6'],
  safari: [O, 'M63 37L45 45L37 63L55 55L63 39', '.50,50,1.8'],
  appstore: ['M50 24L50 58', 'M37 46L50 59L63 46', '~M26 61L27 75L73 75L74 61'],
  calculator: ['M31 24L69 24L69 76L31 76L31 26', '~M39 37L61 36', '.40,51,2.6', '.50,51,2.6', '.60,51,2.6', '.40,64,2.6', '.50,64,2.6', '.60,64,2.6'],
  wallet: ['M70 43L70 33L31 34C25 35 25 42 30 43L75 43L75 71L26 71L26 39', '.64,57,3'],
  health: ['M50 74C36 63 24 54 25 42C27 30 42 28 50 41C58 28 73 30 75 42C76 54 64 63 51 73'],
  contacts: ['M50 26C42 26 38 32 39 40C40 47 45 51 50 51C56 51 61 46 61 39C61 32 57 26 50 26', '~M27 76C29 63 38 58 50 58C62 58 71 63 73 76'],
  facetime: ['M24 36L59 35L59 65L25 66L24 38', '~M59 46L76 36L75 65L60 55'],
  podcasts: ['M50 23C43 23 40 29 40 36L40 46C40 53 44 57 50 57C56 57 60 53 60 46L60 36C60 29 57 23 50 23', '~M30 45C30 60 40 66 50 66C60 66 70 60 70 45', '~M50 66L50 78'],
  voice: ['M25 46L25 54', 'M35 38L35 62', 'M45 26L45 74', 'M55 35L55 65', 'M65 42L65 58', 'M75 47L75 53'],
  books: ['M50 36C42 28 32 28 24 31L24 68C32 65 42 66 50 73C58 66 68 65 76 68L76 31C68 28 58 28 50 36', '~M50 36L50 71'],
  bolt: ['M57 22L33 54L49 54L43 78L68 44L51 44L57 24'],
  findmy: ['.50,50,4.4', '~M39 62C31 54 31 45 39 38', '~M61 38C69 45 69 54 61 62', '~M29 72C17 59 17 41 29 28', '~M71 28C83 41 83 59 71 72'],
  tv: ['M23 32L77 31L77 66L23 67L23 34', '~M38 76L62 76'],
  home: ['M23 51L50 26L77 51', 'M32 45L32 74L68 74L68 45', '~M45 74L45 59L55 59L55 74'],
  translate: ['M24 73L37 38L50 73', '~M29 61L45 60', '~M74 32C63 25 56 35 65 41C54 45 52 58 63 62C69 64 75 60 78 56'],
  chats: ['M42 27C27 27 20 38 25 47C27 51 29 53 32 54L28 63L39 57C52 58 62 51 61 41C60 32 52 27 43 27', '~M69 42C79 46 81 57 74 64L77 73L67 68C58 72 48 69 44 63'],
  polaroid: ['M29 25L70 24L71 75L30 76L29 27', 'M37 33L63 32L63 57L37 58L37 34', '~M42 67L58 66'],
  telly: ['M24 39L76 38L76 73L24 74L24 41', '~M50 38L38 24', '~M50 38L63 23', 'M45 49L58 56L45 64L45 51'],
  record: [O, '.50,50,4.6', '~M35 46C37 39 43 35 49 35', '~M65 54C63 61 57 65 51 65'],
  popcorn: ['M31 45L69 45L63 77L37 77L31 47', 'M31 44C26 35 37 29 41 35C43 25 56 25 58 34C65 29 74 36 69 44', '~M45 53L46 70', '~M56 53L54 70'],
  megaphone: ['M27 44L60 29L60 69L27 57L27 46', '~M36 59L40 74L48 73L45 63', '~M68 40C73 45 73 54 68 59'],
  friends: ['M40 30C33 30 30 36 31 42C32 48 36 51 40 51C45 51 49 47 49 41C49 34 46 30 40 30', '~M21 74C23 62 30 58 40 58C50 58 57 62 59 74', '~M58 31C66 30 70 36 69 43C68 48 64 51 60 51', '~M65 58C73 59 78 64 79 73'],
  typing: ['M50 26C31 26 22 37 24 48C26 58 33 62 39 64L36 76L50 66C68 66 77 57 76 46C74 33 63 26 52 26', '.38,46,3', '.50,46,3', '.62,46,3'],
  bottle: ['M42 23L58 23', 'M45 24L45 36C36 40 34 46 34 52L34 75L66 75L66 52C66 46 64 40 55 36L55 24', 'M43 53L57 52L57 65L43 66L43 54'],
  hourglass: ['M31 25L69 25', 'M31 75L69 75', 'M36 25C36 42 48 44 49 50C48 56 36 58 36 75', 'M64 25C64 42 52 44 51 50C52 56 64 58 64 75', '.50,67,3'],
  dance: ['.54,27,5', 'M52 39L48 57', '~M27 33L51 42L73 31', '~M48 57L34 75', '~M48 57L62 63L59 78'],
  at: ['M60 42C56 35 44 36 41 47C39 58 49 63 56 56C60 52 61 46 61 39C60 54 62 61 68 58C77 53 76 36 64 29C50 21 30 29 26 45C23 62 36 76 52 75C59 75 64 73 68 70'],
  signpost: ['M50 23L50 78', 'M31 31L63 31L71 38L63 45L31 45L31 33', 'M69 52L38 52L30 58L38 64L69 64L69 54'],
  loupe: ['M56 32C48 23 32 26 29 39C27 52 38 61 49 57C60 53 63 41 57 33', 'M57 54L75 75'],
  globe: [O, '~M50 25C37 38 37 62 50 75', '~M50 25C63 38 63 62 50 75', '~M26 50L74 50'],
  cloud: ['M34 67C23 66 21 53 30 49C31 37 44 32 52 39C59 32 71 38 70 49C80 51 79 66 69 67L36 67', '~M50 62L50 48', '~M43 54L50 47L57 54'],
  album: ['M34 37L76 36L75 74L34 75L34 39', '~M24 65L24 26L66 25', '~M36 69C42 59 46 56 49 58C53 62 55 66 58 65C62 61 65 59 67 60C70 62 72 65 74 68'],
  briefcase: ['M24 40L76 39L75 72L25 73L24 42', 'M41 39L41 30L59 30L59 39', '~M25 54L75 53'],
  car: ['M27 62L22 61L25 49L37 47L45 35L62 35L71 47L78 51L78 62L73 62', 'M59 62L42 62', 'M39 59C35 55 28 59 29 64C31 71 41 70 41 64C41 61 40 60 38 59', 'M70 59C66 55 59 59 60 64C62 71 72 70 72 64C72 61 71 60 69 59'],
  key: ['M39 28C28 28 23 39 28 47C33 55 45 54 49 45C52 36 47 29 40 28', 'M46 50L73 77', '~M62 66L69 59', '.37,40,2.4'],
  bowl: ['M23 50L77 50C76 65 66 74 50 74C34 74 24 65 23 51', '~M40 43C35 37 45 33 40 26', '~M52 43C47 37 57 33 52 26', '~M64 43C59 37 69 33 64 26'],
  sunrise: ['M23 63L77 63', 'M33 63C33 43 67 43 67 63', '~M50 38L50 26', '~M31 43L24 35', '~M69 43L76 35', '~M35 74L65 74'],
  parcel: ['M26 38L50 26L74 38L74 64L50 76L26 64L26 40', '~M26 38L50 50L74 38', '~M50 50L50 75', '~M38 32L62 44'],
  reader: ['M31 25L69 24L69 75L31 76L31 27', 'M55 25L55 45L59 40L63 45L63 25', '~M38 56L60 55', '~M38 65L54 64'],
  headset: ['M27 56C24 36 38 25 50 25C62 25 76 36 73 56', 'M27 54L27 69L36 69L36 53L28 54', 'M73 54L73 69L64 69L64 53L72 54', '~M72 69C71 77 62 79 53 78'],
  question: ['M36 39C37 25 63 23 63 39C63 51 50 48 50 61', '.50,74,3.8'],
  pin: ['M39 25L61 25', 'M44 26L42 43C34 47 31 53 31 57L69 57C69 53 66 47 58 43L56 26', '~M50 57L50 79'],
  road: ['~M30 76L43 26', '~M70 76L57 26', 'M50 74L50 64', 'M50 54L50 46', 'M50 37L50 31'],
  webcam: ['M52 24C38 23 30 33 31 44C32 56 41 63 51 62C63 61 70 52 69 42C68 31 60 24 50 24', '.50,43,5.4', '~M42 61L34 76L66 76L58 61'],
  fork: ['M39 23L39 43C39 57 61 57 61 43L61 23', 'M50 54L50 78', '~M29 30C25 36 25 42 29 48', '~M71 30C75 36 75 42 71 48'],
  cap: ['M22 42L50 30L78 42L50 54L24 43', 'M34 48L34 63C42 71 58 71 66 63L66 48', '~M78 42L78 61'],
  braces: ['M43 25C31 25 39 47 27 50C39 53 31 75 43 75', 'M57 25C69 25 61 47 73 50C61 53 69 75 57 75', '.50,50,3'],
  summit: ['M21 74L44 38L54 54L61 45L79 74', 'M44 38L44 22L57 27L45 31'],
  plane: ['M50 23C46 28 45 34 45 42L24 56L24 62L45 55L46 68L39 74L39 77L50 74L61 77L61 74L54 68L55 55L76 62L76 56L55 42C55 34 54 28 51 24'],
  bank: ['M24 42L50 26L76 42L26 42', 'M33 48L33 66', 'M50 48L50 66', 'M67 48L67 66', 'M24 74L76 74'],
  pad: ['M36 38C24 38 20 62 26 68C32 73 37 60 42 60L58 60C63 60 68 73 74 68C80 62 76 38 64 38L38 38', '~M36 44L36 54', '~M31 49L41 49', '.62,46,2.4', '.67,52,2.4'],
  gym: ['M36 50L64 50', 'M36 35L36 65', 'M64 35L64 65', 'M26 41L26 59', 'M74 41L74 59'],
  bag: ['M30 40L70 40L74 76L26 76L30 42', '~M40 49C39 21 61 21 60 49'],
  star: ['M50 23L58 42L78 43L62 56L68 76L50 64L32 76L38 56L22 43L42 42L49 25'],
  cup: ['M29 38L65 38L62 72L33 72L29 40', '~M65 44C78 42 77 60 63 60', '~M42 30C39 26 45 23 42 18', '~M53 30C50 26 56 23 53 18'],
};
// name, drawing, the link that opens it. Links are the ones the apps themselves answer to; each can be tried and changed on the page.
export const APPS = [
  ['The Lair', 'lair', 'https://ibadhasan.com/lair'],
  ['Phone', 'phone', 'mobilephone://'], ['Messages', 'messages', 'messages://'], ['Mail', 'mail', 'message://'], ['Safari', 'safari', 'x-web-search://'], ['Camera', 'camera', ''], ['Photos', 'photos', 'photos-redirect://'],
  ['Maps', 'maps', 'maps://'], ['Calendar', 'calendar', 'calshow://'], ['Clock', 'clock', 'clock-alarm://'], ['Weather', 'weather', 'weather://'], ['Notes', 'notes', 'mobilenotes://'], ['Reminders', 'reminders', 'x-apple-reminderkit://'],
  ['Music', 'music', 'music://'], ['Files', 'files', 'shareddocuments://'], ['Settings', 'settings', 'App-prefs://'], ['App Store', 'appstore', 'itms-apps://'], ['Calculator', 'calculator', 'calc://'], ['Wallet', 'wallet', 'shoebox://'],
  ['Health', 'health', 'x-apple-health://'], ['Contacts', 'contacts', 'contacts://'], ['FaceTime', 'facetime', 'facetime-open-top://'], ['Podcasts', 'podcasts', 'podcasts://'], ['Voice Memos', 'voice', 'voicememos://'], ['Books', 'books', 'ibooks://'],
  ['Shortcuts', 'bolt', 'shortcuts://'], ['Find My', 'findmy', 'findmy://'], ['TV', 'tv', 'videos://'], ['Home', 'home', 'com.apple.home://'], ['Translate', 'translate', 'translate://'],
  ['WhatsApp', 'chats', 'whatsapp://'], ['Instagram', 'polaroid', 'instagram://app'], ['YouTube', 'telly', 'youtube://'], ['Spotify', 'record', 'spotify://'], ['Netflix', 'popcorn', 'nflx://'], ['X', 'megaphone', 'twitter://'],
  ['Facebook', 'friends', 'fb://'], ['Messenger', 'typing', 'fb-messenger://'], ['Telegram', 'bottle', 'tg://'], ['Snapchat', 'hourglass', 'snapchat://'], ['TikTok', 'dance', 'snssdk1233://'], ['Gmail', 'at', 'googlegmail://'],
  ['Google Maps', 'signpost', 'comgooglemaps://'], ['Google', 'loupe', 'google://'], ['Chrome', 'globe', 'googlechrome://'], ['Google Drive', 'cloud', 'googledrive://'], ['Google Photos', 'album', 'googlephotos://'], ['LinkedIn', 'briefcase', 'linkedin://'],
  ['Uber', 'car', 'uber://'], ['Careem', 'key', 'careem://'], ['talabat', 'bowl', 'talabat://'], ['noon', 'sunrise', 'noon://'], ['Amazon', 'parcel', 'com.amazon.mobile.shopping://'], ['Kindle', 'reader', 'kindle://'],
  ['Discord', 'headset', 'discord://'], ['Reddit', 'question', 'reddit://'], ['Pinterest', 'pin', 'pinterest://'], ['Waze', 'road', 'waze://'], ['Zoom', 'webcam', 'zoomus://'], ['Shazam', 'fork', 'shazam://'],
  ['Duolingo', 'cap', 'duolingo://'], ['Scriptable', 'braces', 'scriptable://'], ['Overland', 'summit', 'overland://'],
];
const EXTRA = ['plane', 'bank', 'pad', 'gym', 'bag', 'star', 'cup', 'car', 'bowl', 'globe', 'bolt', 'chats', 'notes', 'music', 'tv', 'key']; // to pick from for an app of his own
const GROUND = { night: ['Night', '#000000', '#ffffff'], paper: ['Paper', '#f3f1ea', '#141210'], sea: ['Deep blue', '#0c1f3f', '#f6ead2'], clay: ['Clay', '#7c2f1d', '#fbeedd'] };

let mark = null;
const markReady = () => (mark ||= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = new URL('../img/mark.png', import.meta.url).href; }));
let ruler = null;
/** Draws one logo, filling the canvas: iOS rounds the corners itself. */
export async function paint(canvas, name, ground, px = 180) {
  const [, back, ink] = GROUND[ground] || GROUND.night; canvas.width = canvas.height = px; const c = canvas.getContext('2d', { alpha: false }); c.fillStyle = back; c.fillRect(0, 0, px, px);
  if (name === 'lair') { // his mark itself: white on nothing, so it is coloured first
    const im = await markReady(); if (!im) return canvas; const t = document.createElement('canvas'); t.width = t.height = px; const x = t.getContext('2d'); const k = px * .8 / Math.max(im.width, im.height); const w = im.width * k; const h = im.height * k;
    x.drawImage(im, (px - w) / 2, (px - h) / 2, w, h); x.globalCompositeOperation = 'source-in'; x.fillStyle = ink; x.fillRect(0, 0, px, px); c.drawImage(t, 0, 0); return canvas;
  }
  c.scale(px / 100, px / 100); c.fillStyle = ink; ruler ||= document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const dot = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  for (const s of DRAW[name] || []) {
    if (s[0] === '.') { const [x, y, r] = s.slice(1).split(',').map(Number); dot(x, y, r); continue; }
    const thin = s[0] === '~'; ruler.setAttribute('d', thin ? s.slice(1) : s); const len = ruler.getTotalLength(); const shut = (() => { const a = ruler.getPointAtLength(0); const b = ruler.getPointAtLength(len); return Math.hypot(a.x - b.x, a.y - b.y) < 6; })();
    for (let d = 0; d <= len; d += .35) {
      const p = ruler.getPointAtLength(d); const u = d / len; let r = 1.62 + .22 * Math.sin(u * Math.PI);
      if (thin) r *= 1 - .62 * Math.max(0, (u - .3) / .7) ** 1.2; // runs out
      if (!shut) { r += Math.max(0, 1 - d / 3) * .95; if (!thin) r += Math.max(0, 1 - (len - d) / 3) * .6; } // lands with a dot
      dot(p.x, p.y, r);
    }
  }
  return canvas;
}

const KEEP = 'lair.logos'; const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
export function mount(el, D) {
  let set = { ground: 'night', on: APPS.slice(0, 30).map((a) => a[0]).filter((n) => n !== 'Camera'), links: {}, mine: [] };
  try { const was = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (was && Array.isArray(was.on) && Array.isArray(was.mine)) set = { ...set, ...was }; } catch { /* first time */ }
  const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(set)); } catch { /* private mode */ } };
  if (!document.querySelector('link[data-logos-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/logos.css?v=1', import.meta.url).href; l.setAttribute('data-logos-css', ''); document.head.append(l); }
  const esc = D.esc; const all = () => [...APPS, ...set.mine.map((m) => [m.n, m.d, m.u])]; const linkOf = ([n, , u]) => set.links[n] ?? u; const picked = () => all().filter((a) => set.on.includes(a[0]));
  const phone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); const inApp = navigator.standalone === true;
  let chosen = EXTRA[0]; let made = '';
  el.innerHTML = `<p>Each one is drawn with the pen of your own mark. Pick a colour and tick the apps you have.</p>
    <div class="lg-ground" role="radiogroup" aria-label="Colour">${Object.entries(GROUND).map(([id, g]) => `<button type="button" role="radio" data-ground="${id}"><canvas></canvas><span>${g[0]}</span></button>`).join('')}</div>
    <div class="lg-head"><b class="lg-n" aria-live="polite"></b><span><button type="button" class="edit" data-all="1">All</button><button type="button" class="edit" data-all="">None</button></span></div>
    <div class="lg-grid"></div>
    <details class="howto"><summary>An app that is not here</summary><div class="lg-own"><label>Name<input type="text" data-own="n" maxlength="30" autocomplete="off"></label><label>Link that opens it <small>if you know it, such as strava://</small><input type="text" data-own="u" maxlength="200" autocapitalize="none" autocomplete="off" spellcheck="false"></label>
      <div class="lg-draw" role="radiogroup" aria-label="Drawing">${EXTRA.map((d) => `<button type="button" role="radio" data-draw="${d}" aria-label="${d}"><canvas></canvas></button>`).join('')}</div><button type="button" class="btn btn-glass" data-add>Add it</button></div></details>
    <details class="howto lg-links"><summary>Check the links</summary><p>An app can change its link. On the iPhone press Try: the app should open. If it does not, put in another link, or untick it and use a Shortcut (below).</p><section class="group lg-rows"></section></details>
    <div class="lg-go"><button type="button" class="btn" data-make>Make the icons</button><button type="button" class="btn btn-glass" data-save>${phone ? 'Save the pictures' : 'Download the pictures'}</button></div>
    <div class="lg-out" role="status"></div>
    <details class="howto"><summary>With a Shortcut instead, one app at a time</summary><ol><li>Press <b>Save the pictures</b> above, on the iPhone, and choose <b>Save Images</b>.</li><li>Shortcuts › <b>+</b> › <b>Open App</b> › the app.</li><li>Its name at the top › <b>Add to Home Screen</b> › tap the small icon › <b>Choose Photo</b> › the logo › <b>Add</b>.</li></ol><p>This works for every app, Camera too, and needs no profile.</p></details>`;
  const grid = el.querySelector('.lg-grid');
  const fill = () => {
    grid.innerHTML = all().map((a, i) => `<button type="button" class="lg-app" role="checkbox" data-i="${i}" aria-checked="${set.on.includes(a[0])}"><canvas></canvas><span>${esc(a[0])}</span></button>`).join('');
    grid.querySelectorAll('.lg-app').forEach((b) => paint(b.querySelector('canvas'), all()[+b.dataset.i][1], set.ground));
    el.querySelectorAll('[data-draw]').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.draw === chosen)); paint(b.querySelector('canvas'), b.dataset.draw, set.ground, 100); });
    el.querySelectorAll('[data-ground]').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.ground === set.ground)); paint(b.querySelector('canvas'), 'lair', b.dataset.ground, 120); }); count();
  };
  const rows = () => { el.querySelector('.lg-rows').innerHTML = picked().map((a) => `<div class="row lg-row"><span class="meta"><span>${esc(a[0])}</span></span><input type="text" data-link="${esc(a[0])}" value="${esc(linkOf(a))}" placeholder="No link: use a Shortcut" aria-label="Link for ${esc(a[0])}" autocapitalize="none" autocomplete="off" spellcheck="false">${/^[a-z][a-z0-9+.-]*:/i.test(linkOf(a)) && !/^(javascript|data|file|blob|vbscript|about):/i.test(linkOf(a)) ? `<a class="edit" href="${esc(linkOf(a))}">Try</a>` : ''}${set.mine.some((m) => m.n === a[0]) ? `<button type="button" class="edit" data-drop="${esc(a[0])}">Remove</button>` : ''}</div>`).join('') || '<p class="note">Nothing ticked yet.</p>'; };
  function count() { const p = picked(); const no = p.filter((a) => !linkOf(a)); el.querySelector('.lg-n').textContent = `${p.length} ticked`; el.querySelector('[data-make]').disabled = p.length === no.length; el.querySelector('[data-save]').disabled = !p.length; if (el.querySelector('.lg-links').open) rows(); if (made) { made = ''; el.querySelector('.lg-out').innerHTML = ''; } }
  const say = (t) => { el.querySelector('.lg-out').innerHTML = t ? `<p class="note">${esc(t)}</p>` : ''; };
  el.querySelector('.lg-links').addEventListener('toggle', (e) => { if (e.target.open) rows(); });
  el.addEventListener('input', (e) => { const n = e.target.dataset?.link; if (n === undefined) return; const v = e.target.value.trim(); const own = set.mine.find((m) => m.n === n); if (own) own.u = v; else set.links[n] = v; keep(); const t = e.target.parentElement.querySelector('a'); if (t && !/^(javascript|data|file|blob|vbscript|about):/i.test(v)) t.href = v; });
  const png = async (a, px) => { const c = await paint(document.createElement('canvas'), a[1], set.ground, px); return new Promise((ok) => c.toBlob(ok, 'image/png')); };
  const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t || !el.contains(t)) return; const d = t.dataset;
    if (d.i !== undefined) { const n = all()[+d.i][0]; set.on = set.on.includes(n) ? set.on.filter((x) => x !== n) : [...set.on, n]; t.setAttribute('aria-checked', String(set.on.includes(n))); keep(); count(); }
    else if (d.ground) { set.ground = d.ground; keep(); fill(); }
    else if (d.all !== undefined) { set.on = d.all ? all().map((a) => a[0]) : []; keep(); fill(); }
    else if (d.draw) { chosen = d.draw; el.querySelectorAll('[data-draw]').forEach((b) => b.setAttribute('aria-checked', String(b === t))); }
    else if ('add' in d) {
      const f = (k) => el.querySelector(`[data-own="${k}"]`); const n = f('n').value.trim(); const u = f('u').value.trim(); if (!n) { f('n').focus(); return; }
      if (all().some((a) => a[0].toLowerCase() === n.toLowerCase())) return say(`${n} is already there.`); if (set.mine.length >= 40) return say('That is as many as fit.');
      set.mine.push({ n, d: chosen, u }); set.on.push(n); f('n').value = f('u').value = ''; keep(); fill();
    } else if (d.drop) { set.mine = set.mine.filter((m) => m.n !== d.drop); set.on = set.on.filter((x) => x !== d.drop); keep(); fill(); }
    else if ('save' in d) {
      t.disabled = true;
      try {
        const files = []; for (const a of picked()) files.push(new File([await png(a, 512)], `${slug(a[0])}.png`, { type: 'image/png' }));
        if (phone && navigator.canShare?.({ files })) await navigator.share({ files });
        else for (const f of files) { const l = document.createElement('a'); l.href = URL.createObjectURL(f); l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 20000); await new Promise((r) => setTimeout(r, 180)); }
      } catch (err) { if (err.name !== 'AbortError') say(err.name === 'NotAllowedError' ? 'Press it once more: the iPhone wants a fresh tap.' : 'The pictures could not be saved here.'); } finally { t.disabled = false; }
    } else if ('make' in d) {
      t.disabled = true; say('Drawing them…');
      try {
        const go = picked().filter((a) => linkOf(a)); const left = picked().filter((a) => !linkOf(a)).map((a) => a[0]); const clips = []; for (const a of go) clips.push({ n: a[0], u: linkOf(a), i: await b64(await png(a, 180)) });
        const r = await D.pc('/api/logos', { method: 'POST', body: JSON.stringify({ clips }) }); made = `${D.vault}${r.path}`;
        el.querySelector('.lg-out').innerHTML = `<p><b>${go.length} icons are ready</b>${left.length ? `; ${esc(left.join(', '))} has no link, so use a Shortcut for that one` : ''}. The link works for ${r.minutes} minutes.</p>
          <section class="group"><div class="row"><span class="meta"><span>The profile</span><small class="ph-mono">${esc(made)}</small></span>${phone && !inApp ? '' : `<button class="edit" type="button" data-copy="${esc(made)}">Copy</button>`}</div></section>
          ${phone && !inApp ? `<a class="btn" href="${esc(made)}">Download the profile</a>` : `<p><b>Open that link in Safari on the iPhone.</b> ${phone ? 'It does not work from the Home Screen app.' : 'The Lair’s Clipboard is the quickest way to send it there.'}</p>`}
          <ol><li>Safari asks about a configuration profile: <b>Allow</b>.</li><li>iPhone Settings › <b>Profile Downloaded</b> › <b>Install</b>. It says <b>Not Signed</b>, because your own PC made it. It holds only these icons.</li><li>The icons appear on the Home Screen. Press and hold the old ones › <b>Remove App</b> › <b>Remove from Home Screen</b> (not Delete App).</li></ol>
          <p>To take them all away: iPhone Settings › General › <b>VPN &amp; Device Management</b> › Lair logos › <b>Remove Profile</b>. Icons made this way have no red number on them.</p>`;
      } catch (err) { say(err.offline ? 'Your PC makes the profile, and it is not answering. Saving the pictures works without it.' : err.message); } finally { t.disabled = false; }
    }
  });
  fill();
}
