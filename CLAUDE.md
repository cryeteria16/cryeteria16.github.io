# ibadhasan.com and The Lair

Personal site of Ibad Hasan. The owner is not a developer: keep explanations plain and short. Time zone: Asia/Dubai.

## Hard rules
- This repo is PUBLIC. Never commit passwords, keys, tokens, `.env`, `serviceAccountKey.json` or any of his files (Drive/, Photography/, Movies/). One exception he approved (Dec 2026): the small web copies in `img/` (homepage wallpaper and the Film folder's photos). Ask before adding more photos there; they stay in the public history.
- Personal only. Nothing from his work (Al Ghurair) goes here, and personal work never touches the work hub repo's `hub/`, `receiver/` or workflows. One exception he chose (Dec 2026): the "Hub" shortcut on the desktop (below).
- Pushing to `main` publishes the site within 1-2 minutes (GitHub Pages). No need to show him each change or ask first (his call, Nov 2026): push, then tell him plainly what changed so he can look at it live. Still test at phone, iPad and desktop widths, light and dark mode, before pushing.
- Keep it light on data and battery (his iPhone runs hot): previews not originals, no heavy animation or blur on phones, no constant polling.

## How it fits together
- Website (this repo): static pages. `/` homepage, `/lair` The Lair (his private hub), `admin.html` settings.
- `lair-edge` (private repo `cryeteria16/lair-edge`): Cloudflare Worker + D1 at `api.ibadhasan.com`. Always on. Sign-in, settings, visitor radar, homepage photo previews, PC status. Pushing to its `main` deploys it by GitHub Actions (tests first). Secrets live in that repo's Actions secrets, never in chat.
- `lair-server` (private repo `cryeteria16/admin-dashboard`, folder `lair-server/`): Node server on his home PC at `vault.ibadhasan.com` (Cloudflare tunnel, port 3005). Vault drive, music, phone backups, videos, exhibition previews. Pushing `lair-server/` to that repo's `main` deploys it: the PC updates itself within ~2 minutes. Test first.
- Firebase is retired and nothing uses `serviceAccountKey.json` any more. Fridge Door and Fridge Magnet were removed on purpose.
- Homepage (rebuilt Dec 2026, "IbadOS"): the site dressed as an early-2000s home PC. `index.html`, `css/desktop.css`, `js/desktop.js`. Boot screen (once per visit), a Kleve film photo as wallpaper, desktop icons, windows that move, taskbar, start menu, and a hanging light bulb that switches to a night look (indigo and amber, stars). No Microsoft logos. On phones every window is full screen. After the boot screen it lands on the bare desktop, no window open (his choice, Dec 2026; `?open=` can still open one).
  - Wallpaper (Dec 2026): picked in Settings › Desktop wallpaper: the standard Kleve photo, a Film photo, a homepage photo, a plain colour, or his own photo (shrunk in the browser to a JPEG under 1.9 MB, kept in the helper's `wallpaper` table, served at `/public/wallpaper`), plus a lighter 1280px copy for phones (`/public/wallpaper?size=small`, `profile.wallpaperSmallUrl`; a new full picture drops the old phone copy). Saved as `profile.wallpaper` (`default`, `film-NN`, `photo:<id>`, `color:#rrggbb`, `custom`); the helper only passes on values of those shapes. `js/desktop.js` remembers the last one (`localStorage os.wall`) so it shows at once.
  - Icons can be moved (Dec 2026, his ask): drag with the mouse, or press and hold then drag on a phone. They snap to a grid and swap places; spots are kept per device in `localStorage os.icons.w` (big screens) / `os.icons.s` (phones). Start menu › Line up icons puts them back.
  - Welcome.txt (shows the About text from Settings), Film (his Kleve roll, files in `img/film/`), Photos (whatever is picked in The Lair > Photos > Homepage; the icon hides when there are none), Videos (his YouTube films, listed by hand in `js/desktop.js`; nothing from YouTube loads until the window is opened), The Lair (a link to `/lair`), Hub (a shortcut that opens his work web app, the DD Variable Works hub, in a new tab; no window), Say Hello (a message form, his ask Dec 2026: name and message, Send opens the visitor's own email app with it addressed to the email from Settings; nothing is sent from the page itself. Below it the socials from Settings and Save to contacts; anything blank is hidden. The YouTube row was taken out on his say).
  - Hub: his choice, made knowing the web app opens for anyone with no sign-in, so every visitor can use it. Its link sits in `js/desktop.js` (`APPS.hub.link`); change it there if the web app's address changes.
  - PDF Tool (Dec 2026, his ask): a desktop icon that opens `/pdf` (the file `pdf.html`; links are given without .html, his ask) in a new tab: put PDFs and pictures into one PDF, arrange pages, write/draw/highlight/cover on a page, download. Everything happens in the browser, nothing is uploaded; no sign-in. It is here because the other person's company blocks Google Apps Script links. Second exception to "personal only", his choice. `pdf.html` is a made file: never edit it by hand. It is built in the work repo (`node tools/make-pdf-tool.js --web <path to pdf.html>`), which leaves out work wording and stops if any is left. It loads pdf-lib and pdf.js from cdnjs.
  - Left out for now, on his say: My Story. Music lives inside The Lair, not on the public desktop.
  - Earlier tries are kept on the PC only, in `revamp-mockup/` (a desk scene, then the first IbadOS mock-up).
- The Lair, Settings and Phone backup wear the same IbadOS look since Dec 2026 (it replaced "Night Glass"). It is a re-skin: `css/lair.css`, `css/admin.css`, `css/backup.css` and small markup changes; `js/lair.js`, sign-in and security were not touched. The Lair is one full-screen window: blue title bar (PC status, red lock button), beige body, and a taskbar at the bottom (start = back to the homepage, the tabs, the light switch). Sign-in is a log-on box over the wallpaper. Sheets and dialogs are small windows. No blur anywhere.
  - Day/night is shared with the homepage through `localStorage 'os.light'`; `js/light.js` (loaded in the head of lair, admin and backup) applies it and wires any `[data-lamp]` button.
  - Settings (tidied Dec 2026, his ask): Desktop wallpaper, Homepage, People, Face ID, Security, and the iPhone Shortcut folded away at the bottom. The banner, accent colour and the switches that hid Vault/Videos/Radar were removed (The Lair no longer reads them).

## Where everything is kept on the PC (one folder since Dec 2026, his ask)
One home folder, `D:\IbadPC\Backups`, with a subfolder per area: `Files`, `Photos`, `Movies`, `Music`, `Phones` (phone backups). One shared limit of 300 GB for all of it (the default in `server.js`; `LAIR_QUOTA_GB` in .env overrides it; raised from 200 in Dec 2026, his ask), shown as one status on Home, in the Vault and on the Phone backup page; the Vault's top level shows each folder's size. The server's own hidden notes (`.lair-cache`, `.lair-trash`, `.lair-edge.json`, `.lair-music.json`) sit in the same folder.
- `LAIR_DATA_DIR` in `C:\Lair\lair-server\.env` points at it. To move it: stop the server, move the folder, change that one line, start the server.
- The old folder `D:\The Lair\Lair-Vault` no longer holds his files, but do not delete it: the Cloudflare tunnel service runs `cloudflared.exe` from there, and it also has the old site's leftovers.

## Music (Dec 2026)
Inside The Lair only (Home > Music), never on the public desktop. Only music files he already owns: no ripping or downloading from anywhere.
- The songs live on the PC in `D:\IbadPC\Backups\Music` (shown in the Vault as Music). Server side: `lair-server/music.js` reads title, artist, album, length and cover from each song and keeps the playlists (`.lair-music.json` in the data folder).
- `js/music.js` is loaded by `lair.js` the first time Music is opened: Songs, Albums, Playlists, Saved; a small player above the taskbar; a Now Playing window; lock-screen controls (Media Session).
- "Save on this phone" keeps songs, their covers and the last library list in the browser's storage on that device (Cache Storage `lair-music-v1`). Saved songs play with the PC off and with no signal. Playlists can only be changed with the PC on.
- `sw.js` is registered by `lair.js`. Its only job: keep The Lair's own page, styles and scripts on the device so the app opens with no signal (newest copy from the internet always wins). It never touches sign-in, the helper or the PC. Bump `lair-os-vNN` in it when old saved copies should be dropped; never delete `lair-music-*` there.
- Several songs at once (Dec 2026, his ask): Select on any song list (Songs, an album, Saved, a playlist) ticks songs; a bar above the taskbar then offers Add to playlist, Save on this phone, and in a playlist Remove. Inside a playlist, Add songs opens a searchable tick list of the whole library. Adding skips songs already there.
- Keep on this phone (Dec 2026, his ask): on a playlist, saves every song and keeps it up to date: songs added later are saved the next time Music opens (only while the PC answers). Which playlists: `localStorage 'lair.music.keep'` on that device.
- Import playlists (Dec 2026, his ask): Music › Playlists › Import (owner only), `js/music-import.js`, loaded only when tapped. Reads Spotify account data (Playlist1.json, YourLibrary.json = Liked Songs), CSV from Exportify/TuneMyMusic/Soundiiz, Apple Music text exports, or a pasted list ("Artist - Song"). It only matches songs he already owns (title + artist, ignoring "(feat. …)", "Remastered" and the like) and lists the missing ones; nothing is downloaded. YouTube's own Takeout CSV has only video codes, so the page says to use TuneMyMusic for YouTube Music.
- Up next and sleep timer (Dec 2026, his ask): both in the Now Playing window. Up next lists what plays after this song (move up/down, take out, clear, tap to jump); ⋯ on a song has Play next and Add to Up next. The sleep timer stops the music after 15-90 minutes or when the song ends (checked while the song plays, because phones slow timers down with the screen off).
- Play counts (Dec 2026, his ask): a play counts once 30 seconds (or half a short song) was heard. The owner's counts live on the PC (`plays` in `.lair-music.json`, `POST /api/music/played`), so all his devices agree; plays made with the PC off wait in `localStorage 'lair.music.played'` and go up later. Other people's counts stay on their phone (`lair.music.myplays`). Playlists shows two automatic lists, Recently played and Most played (with the count), top 100 each.
- Fix song details (Dec 2026, his ask): ⋯ on a song (owner, PC on): song name, artist, album and a new cover (optionally for the whole album). Kept as `edits` in `.lair-music.json` and laid over what the file says; the song file is never changed. "Go back to what the song file says" removes the fix. Play counts and fixes follow a renamed song.
- Sorting (Dec 2026, his ask): a Sort button on Songs and Saved (song name, recently added, artist, album, year, most played, recently played) and on Albums (name, recently added, artist, year). The choice is kept per device (`localStorage 'lair.music.sort'`). "Recently added" uses `added` on each song: the day the file arrived in the Music folder (its creation time on the PC), not the file's changed date, which a copied song keeps from long ago.
- Song and cover links carry a signed pass from the PC (runs out after two days); `music.js` asks for a new one after 10 hours, because refused links count toward the PC's lock-out.

## Phone backup (Dec 2026)
`/backup` (backup.html, js/backup.js): Ibad's Samsung sends photos, videos and files to the PC's `D:\IbadPC\Backups\Phones` (shown in the Vault as Backups) so he can free up the phone. On demand only. Checked piece by piece and read back on the PC; "Safe to delete" only after that. Server side: `lair-server/backups.js`. Needs the PC on.
- Home Wi-Fi fast lane (Dec 2026): at home the page sends straight to the PC at home.ibadhasan.com:8443 (a home-network address with a real certificate, `lair-server/lan.js`) instead of out through the internet; it falls back to the internet by itself. It stays off until he puts a Cloudflare DNS token (`LAIR_CF_DNS_TOKEN`) in the PC server .env himself; never ask him to paste it in chat.
- iPhone (Dec 2026): Safari's picker gets every chosen video ready (and downloads iCloud originals) before the page sees anything; with ~50 videos it gave up silently. The page now says when nothing came through or the page was reloaded mid-pick, and tells iPhone users to pick ~10 videos at a time. iPhone photos arrive as JPEG copies (not HEIC originals, Live Photos lose motion); true originals go by cable ("Keep Originals").

## What works with the PC off
Works: homepage, sign-in, settings, visitor radar, PC status, exhibition photo previews, songs and videos saved on that device (The Lair itself opens with no signal once it has been opened before).
Needs the PC: Vault files, videos, picking homepage photos from the Library, the rest of the music, changing or importing playlists, share links and drop boxes.
Books already opened on that device also open with the PC off. Calendar and Journal also work with the PC off (they live in the helper); saving a Whiteboard drawing to the PC needs it on.
Homepage photos can be added and removed with the PC off: The Lair > Photos > Homepage > Add from this phone (shrunk in the browser, stored in the helper).

## Videos (Dec 2026, replaced Theater)
Home > Videos (tab `videos`; old `#theater` links still land there). Lists every video in `D:\IbadPC\Backups\Movies` and folders inside it (`/api/videos` on the PC, newest first), tidies names ("Inception.2010.1080p….mp4" -> "Inception (2010)"). He wanted only his own videos and the device's own player, nothing laggy:
- A plain `<video controls>` with no extra player script. No `playsinline`, so on iPhone it opens in the iPhone's own full-screen player. Seeking works (the PC answers range requests).
- MP4/MOV/WebM play everywhere; MKV/AVI are marked "may not play on iPhone" and give a clear message with Download.
- Save on this device (his ask, like Spotify/YouTube downloads): ••• › Save on this device keeps the video in the browser on that device (Cache Storage `lair-videos-v1`, 8 MB pieces fetched with range requests, so a dropped download carries on; keeps the screen awake while saving; The Lair must stay open). `sw.js` plays saved videos from `/_video/<id>/play`, answering range requests from the pieces. With the PC asleep or no signal, Videos shows only what is saved there. Each person sees only what they saved (`by` in each video's meta). Space: the browser allows a big share of the phone's free space; on iPhone use the Home Screen app so iOS does not clear it.
- Where you stopped is kept on that device (`localStorage 'lair.videoPos'`); Home shows "Continue watching", and Videos has a Continue watching list at the top (up to 5, with a progress line).
- Shows (Dec 2026, his ask): a folder inside Movies is shown as one row; opening it lists its videos in name order (season folders inside it too), and when one ends the next starts by itself. Search looks through everything.
- Subtitles (Dec 2026, his ask): a `.srt` or `.vtt` beside the video with the same name ("Film.srt", "Film.en.srt"). `/api/videos` lists them as `subs`; `lair.js` fetches the text, turns SRT into WebVTT and adds it as a `<track>` (so the device's own player shows it). Saved with the video for offline. Switching them off in the player is remembered (`lair.videoSubs`).
- Owner adds with + (uploads to Movies) and deletes from the ••• menu. People with the Videos area can watch and download only.
- Gone on purpose: Artplayer, YouTube links, the watchlist and TMDB movie search (the helper still holds the old watchlist table, unused; the Settings switch is still stored as `features.theater`).

## Share links and drop boxes (Dec 2026, his ask)
Owner only, made in the Vault: ⋯ on a file or folder › Share link, ⋯ on a folder › Drop-box link (or + inside a folder). Each link works 1, 7 or 30 days or until removed, with an optional password. The Vault's top level has Shared links: copy or remove (stops at once). Server side `lair-server/shares.js` (kept in `.lair-shares.json` in the home folder); public routes `/api/s/<id>` on the PC (30 wrong tries per 15 minutes per address, then a wait). Visitors open `ibadhasan.com/share#<id>` (`share.html`, `js/share.js`, no sign-in): a file downloads; a folder lists its files and offers a .zip (up to 3.9 GB); a drop box takes files in 8 MB pieces that resume, never shows what is in the folder, and counts toward the 300 GB. Links follow a renamed folder and stop when it is deleted. Needs the PC on.

## Clipboard (Dec 2026, his ask)
Home › Clipboard, owner only: text and links passed between his devices (add on the phone, copy on the PC). Kept in the helper as the owner doc `clipboard` (`/data/clipboard`, newest first, last 40, under 100 KB), so it works with the PC off. The device re-reads it before every change, so two devices don't overwrite each other.

## Calendar, Journal, Whiteboard (Dec 2026, his ask)
Three buttons in one row on Home, owner only. All in `js/desk.js` (loaded by `lair.js` a moment after Home opens, so the Calendar button can show what is next); views `calendar`, `journal`, `board`.
- Calendar: a month grid (weeks start Monday), the chosen day's list, and Coming up (next two months). An entry has a name, date, optional time and note, and can repeat every week, month or year; "Birthday" repeats yearly and shows the age. Important dates from Documents show too (amber, read-only). Kept in the helper as the owner doc `calendar` (`/data/calendar`, up to 500 entries), with a copy on the device (`localStorage 'lair.cal'`) so it paints at once. No notifications (he said later).
- Journal: one entry a day (up to 6,000 characters), today or any day gone by, plus one small photo a day. Kept in the helper by month: owner docs `journal-YYYY-MM` (`/data/journal-YYYY-MM`, a month with nothing left is dropped), `/journal/months` lists them, photos in the D1 table `journal_photos` (`/journal/photo/YYYY-MM-DD`, shrunk in the browser to under 550 KB, fetched only when that day is opened). Words not saved yet wait on the device (`lair.journal.draft`).
- Whiteboard: pens (6 colours, 3 widths), eraser, undo/redo, New. The drawing is strokes on a white board, kept on that device only (`localStorage 'lair.board'`); the board takes the shape of the screen it was started on. Save makes a PNG: to the PC (`Files/Whiteboard`, needs the PC on) or to the device (share sheet on phones, download on computers).
- Calendar and Journal work with the PC off; both re-read the helper before every change so two devices don't overwrite each other.

## Wishlist (Dec 2026, his ask)
A fourth button in that Home row (the row is 2 by 2 on phones), owner only, view `wishlist`, also in `js/desk.js`. Things he wants to buy: a name, optional price with currency (AED first), optional link (only http/https links are made clickable) and note. The round tick moves a thing to "Got it" and back. The Home button shows how many are wanted and what they add up to. Kept in the helper as the owner doc `wishlist` (`/data/wishlist`, up to 300), copy on the device in `localStorage 'lair.wish'`; works with the PC off.

## Books (Dec 2026, his ask: "like music, an ebook reader")
Home › Books, owner only, views `books` (the shelf) and `reader`; all in `js/books.js`, loaded the first time Books is opened. Only ebooks he already owns: nothing is downloaded from anywhere.
- No change on the PC: the books are ordinary files in `Files/Books` (EPUB and PDF, added with +), covers beside them in `Files/Books/Covers/<book file name>.jpg`. On adding an EPUB the browser reads its title, writer and cover and sends the cover (480px JPEG) up, so every device shows it.
- The reader is our own, no library: it unzips the EPUB in the browser (`DecompressionStream`), reads the book's contents list and shows one part at a time as plain scrolling text (Back / Next, Contents, text size, left/right arrow keys). Only plain reading matter is copied onto the page (a fixed list of tags; no scripts, styles, forms or SVG), and the book's own ids get a `bk-` prefix. The book's own styling is dropped on purpose so day and night look right.
- PDFs open in the device's own PDF viewer in a new tab (needs the PC on); no place is kept for them.
- Where he stopped (part + how far down) is kept per book in the helper as the owner doc `books` (`/data/books`, the newer of two devices wins book by book, up to 300), copy on the device in `localStorage 'lair.books'`; Home shows "Carry on: <title>".
- An EPUB that has been opened is kept on that device (Cache Storage `lair-books-v1`; `sw.js` never deletes it), so it opens with the PC off; ⋯ › Take off this device removes it. With the PC asleep the shelf shows only those.
- Locked (DRM) books from shops cannot be opened; the reader says so.

## Photos extras (Dec 2026)
Library has Jump to: pick a month (`/api/photos/months`, then `/api/photos/list?from=YYYY-MM`) and the timeline starts there, with "Back to the newest" on top. The viewer shows the date taken.

## Sign-in
Password only. The owner's password is the `LAIR_PASSWORD` secret in `lair-edge`; changing it means updating that secret and re-running the deploy. Sessions last 60 days, can be signed out from settings.
- Refused requests: the PC locks out an address for 15 minutes after too many refused sign-ins. Only requests that sent a sign-in count (expired song/photo links and pages without sign-in don't). Every 401/403/429 is written to `lair.log` as `[refused] ...` (at most 120 an hour).

## People (Dec 2026, his choices)
Other people can sign in to The Lair. He adds them in Settings › People and sets their password himself (8+ characters; a new password signs them out). Stored in the helper (D1 tables `people`, `people_sessions`; PBKDF2 with a salt per person, not the pepper, which changes every deploy).
- Each person gets a private Vault folder, `People/<username>` in the home folder, and can back up their phone into it (`Phone backups` inside). Counts toward the same 300 GB. Only the owner sees `People` (when it isn't empty).
- In the owner's areas he ticks for them (photos, files, videos, documents, music) they can only look and play, always: no delete, rename, upload, playlists, favourites or albums. Music is off unless he ticks it.
- Owner only, always: Settings, Radar, important dates, PC status details, adding or deleting videos, homepage photos, scanning documents, Shortcut keys.
- `/auth/check` on the helper returns `role` (owner/person) and the person's areas; the PC server caches it 5 minutes. The PC server must understand roles before the helper sends them (deploy PC first).

## Not built, on purpose
- Downloading videos from YouTube or similar sites into the Vault (Dec 2026 ask): against YouTube's terms and others' copyright, like the music rule. His own YouTube films can be downloaded from YouTube Studio and uploaded; videos from other sites are not added at all.

## Installing on the PC
`lair-server/setup.cmd` (first time), `boot-start.cmd` (start at Windows boot, needs his Windows password), `stop-lair.cmd`.

## Plan (agreed with Ibad, Oct 2026). Do in this order, show him before publishing each.
1. Face ID sign-in (passkeys): done on branch `face-id`, helper routes `/auth/passkey/*`.
2. Photos library (DONE, live Oct 2026): timeline by date (from the photo itself), albums, favourites, "on this day". No map.
   Phone backup, on demand only (never automatic): (A) "Back up" button with the photo picker, (B) a one-tap iPhone Shortcut with an upload-only key that can be revoked in Settings. Skip duplicates; keep originals; folders Photos/iPhone/YYYY-MM.
3. Documents (DONE, live Oct 2026): camera scanner to PDF, search inside PDFs and scans (text read on the PC), important dates (Emirates ID, passport, visa, car) shown on Home.
4. Safety: app-style install, nightly cloud backup of chosen Vault folders (Cloudflare R2, he sets up the bucket), sign-in activity log in Settings.
5. Share links (expiry, optional password) and a drop-box link: done Dec 2026. (Videos with continue watching: done Dec 2026.)
6. Everyday: notes and lists, search everything, Dubai weather on Home, read-later, trackers. (Clipboard: done Dec 2026.)
Not wanted (don't build): notifications (later), photo map, PC controls, storage cleanup, Fridge Door/Magnet, a recycle-bin screen (Dec 2026: "not needed").
