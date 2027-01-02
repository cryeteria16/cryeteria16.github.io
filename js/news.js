// What's new (16 Dec 2026
// ). A small popup a moment after The Lair opens, only with things that person hasn't seen on this device
// and may use; tap one to open it. Classic: a yellow Windows XP balloon from the tray above the taskbar. Horizon: a glass
// banner that slides down from the top. All of it again: Search › What's new.
// To announce something new: add it at the TOP of NEWS (a new id, plain words, where a tap goes). Public repo: no
// private details here. New shows and films in Watchables join the popup by themselves (`landed` in js/lair.js).
// who: 'owner' for the owner's things only; area: one of photos/movies/music/chat/files (or a list: any of them);
// mouse: true for things only a computer has (not told to phones).
const NEWS = [
  { id: 'control-phone', date: '2027-01-02', who: 'owner', title: 'Control room on the phone', text: 'Both monitors stand large at the top: slide to dim one, tap to switch it off. Pull up the sheet for everything else.', go: 'control' },
  { id: 'quran-slide', date: '2027-01-02', title: 'Quran: slide or scroll', text: 'Pages follow the finger, on an iPad too. The two small buttons at the top choose between sliding sideways and scrolling down, and the slider beside them goes through the surah in one pull.', go: 'quran' },
  { id: 'lamp', date: '2027-01-02', title: 'Day and night on every section', text: 'The moon or sun at the top right switches all of The Lair on this device.' },
  { id: 'quran-offline', date: '2027-01-02', title: 'The Quran without internet', text: 'Save offline puts every page, both translations and all 114 recitations on this device, 1.5 GB. What is marked without a connection is sent later.', go: 'quran' },
  { id: 'control-one', date: '2027-01-02', who: 'owner', title: 'Control room on one screen', text: 'On a computer, and on an iPad held sideways, everything stands in three panes: how the PC is, what you can do, what is on its way. Each monitor has a brightness of its own.', go: 'control' },
  { id: 'own-stash', date: '2027-01-02', area: 'movies', title: 'A Stash of your own', text: 'What you save from a link is in your Stash only. Nobody else here finds it in theirs.', go: 'videos' },
  { id: 'quran-marks', date: '2027-01-02', title: 'Quran: bookmarks, size and memorized', text: 'Translation sits next to the mushaf, with a slider for the size. Recent pages are kept, bookmarks are seen by everybody here, and ayahs marked as memorized turn green and count up. Hold an ayah for its choices.', go: 'quran' },
  { id: 'quran', date: '2027-01-02', title: 'The Quran', text: 'The 15-line mushaf with the recitation of Abdul Rahman Al-Majid. Tap an ayah to hear it, repeat it with time to recite it back, and read the meaning under every word.', go: 'quran' },
  { id: 'yt-lists', date: '2027-01-02', area: 'music', title: 'Playlists by their link', text: 'Paste a playlist’s link into Download and pick Audibles: it becomes a playlist of the same name, in the same order. Paste it again later and only the new songs are fetched.', go: 'music' },
  { id: 'yt-search', date: '2027-01-02', area: 'movies', title: 'Search like on YouTube', text: 'Download is a wide page now: suggestions while you type, as many results as you scroll, and the arrow on each one downloads it. Tap a picture to watch first.', go: 'videos' },
  { id: 'one-download', date: '2027-01-02', area: 'movies', title: 'One Download for everything', text: 'The arrow at the top right of every page: paste a link or search, then tap Audibles or Watchables and it starts. A song is recognised and offered as a song first. Music is called Audibles now.', go: 'videos' },
  { id: 'free-home', date: '2027-01-02', who: 'owner', horizon: true, title: 'A Home you arrange yourself', text: 'The time stands behind the city of your wallpaper. Press and hold anything to move it, and pull its corner to make it larger or smaller. ••• › Edit Home adds and removes things.', go: 'home' },
  { id: 'rooms', date: '2027-01-02', horizon: true, title: 'Glass rooms in Horizon', text: 'Watchables, Music, Books, the Vault and Settings are drawn anew: one glass menu, and each page stands in its own picture. In Settings › Look: your own photo behind the pages, how clear the glass is, and day and night that follow the sun.', go: 'videos' },
  { id: 'arriving', date: '2027-01-01', who: 'owner', title: 'Everything arriving, on one page', text: 'Torrents, saves from links, the iPhone on the cable and files being sent, with the time each one lands. Pause them, or let one go first. Control room › Arriving.', go: 'arriving' },
  { id: 'stash', date: '2027-01-01', area: 'movies', title: 'Saveds is now Stash', text: 'The shelf in Watchables for videos saved from links has a new name. Your videos are all still there.', go: 'videos' },
  { id: 'anime', date: '2027-01-01', area: 'movies', title: 'Anime has its own place', text: 'Watchables has a part for anime now, beside Shows and Films: the series first, then the films. It fills itself.', go: 'videos' },
  { id: 'looks', date: '2026-12-31', area: ['movies', 'photos', 'music', 'files'], horizon: true, title: 'New pages in Horizon', text: 'Watchables, Gallery, Vault, Music and Books have a new look. Beside a page’s name are its parts; everything else waits under •••. For a film’s own menu, right-click its picture, or press and hold it on a phone.', go: 'home' },
  { id: 'send', date: '2026-12-31', area: 'clip', title: 'One Send for everything', text: 'Choose Take along on photos, files, films or folders, on any page. They wait in a small stack at the bottom. Then send them all at once: to the PC, an iPhone, someone in Chat, or as a link. It took the place of the Clipboard.', go: 'clip' },
  { id: 'save-any', date: '2026-12-28', area: 'movies', title: 'Save a video from any site', text: 'Watchables › the link button: paste a link from YouTube, Dailymotion, Vimeo and most other sites. You see what it is first, then pick the name, the quality and where it goes.', go: 'videos' },
  { id: 'monitors', date: '2026-12-28', who: 'owner', title: 'Each monitor has its own switch', text: 'Control room › Monitors: switch the left or the right one off by itself, or both at once. The PC stays on.', go: 'control' },
  { id: 'get-song', date: '2026-12-28', area: 'movies', title: 'Saving from YouTube, simpler', text: 'Get a song and Youtubed are one search box now. Each result has a small button that saves it and shows how far it is; tap it again to stop.', go: 'music' },
  { id: 'true-black', date: '2026-12-28', title: 'True black', text: 'At night, Horizon in The Lair is fully black: pages, panels and menus, easier on the battery of a phone with an OLED screen.' },
  { id: 'reach', date: '2026-12-28', who: 'owner', title: 'People can write to you', text: 'Your homepage has Reach Out now, in both looks: a visitor writes a message, adds files if they like, and it arrives in Mail with a notification. What looks like a robot goes to Junk.', go: 'mail' },
  { id: 'clipboard2', date: '2026-12-27', who: 'owner', title: 'A Clipboard worth opening', text: 'It has its own page now. What you last copied on the PC is already there, screenshots too: one tap and it is on your phone. One button takes what you copied here, pictures and files included, and anything in the list can be sent back, ready to paste on the PC.', go: 'clip' },
  { id: 'fewer-pages', date: '2026-12-27', who: 'owner', title: 'Fewer apps', text: 'Drives, Documents, Calendar, Wishlist and Create are gone from The Lair. Nothing you put in them was deleted, and your scans are still in the Vault, in Files › Documents.', go: 'home' },
  { id: 'full-pages', date: '2026-12-27', mouse: true, title: 'Big pages, no window', text: 'In the Classic look on a computer, the Gallery, Watchables, the Vault and the other big pages now fill the screen. Small ones like Search and Chat still open in a window on top.', go: 'videos' },
  { id: 'wide', date: '2026-12-27', mouse: true, title: 'The whole screen', text: 'On a computer, every page now runs to the edges: more photos in a row in the Gallery, and room for long messages in Chat and Mail.', go: 'photos' },
  { id: 'apple-keys', date: '2026-12-27', who: 'owner', mouse: true, title: 'Your Magic Keyboard’s own keys', text: 'On the PC, its brightness keys now change both monitors together, and the play and sound keys work. The switch is in the Control room, under Monitors.', go: 'control' },
  { id: 'cable', date: '2026-12-27', who: 'owner', title: 'Plug in, and it’s saved', text: 'Plug your iPhone into the PC and unlock it: new photos and videos copy themselves, each one is checked, and a notification says when they are safe. How it went is in Settings › iPhone.', go: 'photos' },
  { id: 'trailers', date: '2026-12-27', area: 'movies', title: 'Trailers on the poster', text: 'Rest the mouse on a film in Watchables or Explore and its trailer plays; on a phone, press and hold. Carry on shows the very frame you stopped at, and Explore has one search for everything.', go: 'videos' },
  { id: 'columns', date: '2026-12-27', who: 'owner', title: 'The Lair on an iPad', text: 'Held wide, an iPad now has every place in a column at the side, and the Vault opens files beside the list. Search for Wall panel to turn an old iPad into a panel with tiles you arrange.', go: 'home' },
  { id: 'listen', date: '2026-12-27', area: 'movies', title: 'A film in your headphones', text: 'Playing a film on the PC? Press the headphones in the player, then open The Lair on your phone: the film’s sound plays there, in step with the picture.', go: 'videos' },
  { id: 'mail', date: '2026-12-27', who: 'owner', title: 'Mail', text: 'Your own address, me@ibadhasan.com, read and answered here. Give every website an address of its own and switch one off when it starts sending rubbish. Attachments land in the Vault.', go: 'mail' },
  { id: 'tidier', date: '2026-12-27', who: 'owner', title: 'A tidier Lair', text: 'Fewer apps on Home: Camera holds three pages, Backup is in the Vault under +, and Visitors and the Google Hub are in Settings › Website. Search still finds everything by name.' },
  { id: 'feel-weight', date: '2026-12-26', title: 'More to feel', text: 'In Horizon, switches can be dragged and sliders have weight, play melts into pause, a + turns into a cross while its choices are open, and a message flies from where you typed it to its place.' },
  { id: 'vault-simpler', date: '2026-12-26', who: 'owner', title: 'A simpler Vault', text: 'It opens on your own files now, with photos, videos, music and phone backups in a row above them. Select moves or deletes several things at once, and Recently deleted puts back what you did not mean to delete. Its search box looks through every folder.', go: 'vault' },
  { id: 'app-logos', date: '2026-12-26', who: 'owner', title: 'Your own logos for the iPhone’s apps', text: 'Settings › iPhone › Your own logos for the apps: more than 60, drawn with the pen of your mark, in four colours. Tick the apps you have and put them on the Home Screen in one go.', href: '/admin?open=logos#iphone' },
  { id: 'pc-power', date: '2026-12-26', who: 'owner', title: 'What the PC costs, and low power at night', text: 'Control room › Electricity: today, this month and each day in dirhams. From 01:00 to 07:00 the PC now goes on low power while The Lair stays up, and back to normal the moment someone uses it. The hours and the switch are there.', go: 'control' },
  { id: 'folder-looks', date: '2026-12-26', who: 'owner', title: 'Folders with their own colour and picture', text: 'In the Vault, ••• on a folder › Colour and picture.', go: 'vault' },
  { id: 'film-date', date: '2026-12-26', who: 'owner', title: 'Film camera: the orange date', text: 'A button at the top of the camera burns the date into the corner, like cameras in the 90s. For photos you already have there is a tick box on the page.', go: 'filmcam' },
  { id: 'xp-pointers', date: '2026-12-26', mouse: true, title: 'Windows XP’s mouse pointers', text: 'The Classic look now has them, hourglass and all. To switch them off: Search › Window colours.', go: 'home' },
  { id: 'filmcam', date: '2026-12-26', who: 'owner', title: 'Film camera', text: 'A new app on Home (under All apps at first): take photos that look like your own Kleve roll, or develop photos you already have. Every 36 make a roll, a folder in the Gallery.', go: 'filmcam' },
  { id: 'iphone-buttons', date: '2026-12-26', who: 'owner', title: 'On your Lock Screen, and on the Action Button', text: 'Settings › iPhone has two new parts: small widgets for the Lock Screen, and buttons for the Action Button, Control Centre and a double tap on the back of the phone. Copy the script again first, it is a new one.', href: '/admin#iphone' },
  { id: 'alerts', date: '2026-12-25', who: 'owner', title: 'Notifications on your phone', text: 'Settings › Notifications: The Lair can tell this phone or computer when a save finishes, your PC goes off or comes back, the disk is nearly full, or someone adds or asks for something. Tick what you want. On an iPhone, open it from the Home Screen icon.', href: '/admin#alerts' },
  { id: 'widget-buttons', date: '2026-12-25', who: 'owner', title: 'An iPhone widget with buttons', text: 'The Home Screen widget can now do things: quiet your notifications, sort Incoming into the Gallery, choose the car, restart The Lair. Copy the new script from Settings › iPhone › Home Screen widget.', href: '/admin#iphone' },
  { id: 'webcam', date: '2026-12-25', who: 'owner', title: 'Webcam', text: 'A new app on Home (under All apps until you have used it a few times): your phone’s camera and microphone as a source in OBS, almost without delay. The page has the link and the steps for OBS and for calls.', go: 'webcam' },
  { id: 'more-consoles', date: '2026-12-25', who: 'owner', title: 'Games: more consoles, and back in time', text: 'NES, Super Nintendo, Mega Drive and old DOS games join the shelf (a DOS game is a .zip of its folder). Hold the back button, or R, to run the last seconds backwards. Game controllers work, two of them on the television consoles.', go: 'games' },
  { id: 'walk-live', date: '2026-12-25', who: 'owner', title: 'The gallery walk is on Horizon', text: 'On the Horizon homepage, Photos now opens the round room: your homepage photos on a curved wall to walk along. The name at the top comes back. Classic keeps My Pictures.', href: '/walk' },
  { id: 'google-home', date: '2026-12-25', who: 'owner', title: 'Google brought home', text: 'Control room › From Google: your Google Photos and Google Drive copied into the Gallery and the Vault, from the export Google hands over. Photos you already have are skipped. The steps are on the page.', go: 'control' },
  { id: 'labs', date: '2026-12-25', who: 'owner', title: 'Labs', text: 'Settings › Labs: try-outs with a switch each, Off, Only you or Everyone. The first two: the hall (your homepage photos as a gallery to walk through, linked from the homepage’s Photos once switched on) and Free films.', href: '/admin#labs' },
  { id: 'android-app', date: '2026-12-25', who: 'owner', title: 'The Lair as an Android app', text: 'Settings › Android app has the app to download onto an Android phone. Inside it: photo backup that carries on in the background, music with the screen off, and files saved straight into the phone’s Downloads.', href: '/admin#app' },
  { id: 'go-live', date: '2026-12-25', who: 'owner', title: 'Go live', text: 'A new app on Home (under All apps until you have used it a few times): broadcast from a phone’s camera to a link anyone can watch in a browser, a few seconds behind. Add more phones as cameras by link and tap the one viewers should see. It can be kept as a film in the Gallery afterwards.', go: 'live' },
  { id: 'pc-care', date: '2026-12-25', who: 'owner', title: 'Look after the PC', text: 'Three new parts in the Control room: the health of each disk, programs that have a newer version (update one or all), and Free space, which shows what temporary files, crash reports and the Recycle Bin take before anything is cleared.', go: 'control' },
  { id: 'free-films', date: '2026-12-25', who: 'owner', title: 'Free classic films', text: 'Watchables › Explore › Free films: old films, noir, comedies, silents and shorts that the Internet Archive keeps free for everyone. Tap + and your PC saves the film into Watchables.', go: 'videos' },
  { id: 'free-books', date: '2026-12-25', who: 'owner', title: 'Books: free ones, what each is about, real covers', text: 'The Free books button searches Project Gutenberg and puts a book on the shelf with one tap. Your PC now looks up each book’s cover, writer and description by itself (••• › About this book). Kindle, MOBI, FB2 and Word books can be added too once Calibre is on the PC.', go: 'books' },
  { id: 'inside-docs', date: '2026-12-25', area: 'files', title: 'Search inside documents', text: 'The Vault’s search box and Search everything now also look at the words inside PDFs, Word, PowerPoint and Excel files and plain text, and show the line that matches. A PDF opens at the right page.', go: 'vault' },
  { id: 'games', date: '2026-12-25', who: 'owner', title: 'Games', text: 'A new app on Home (under All apps until you have used it a few times): a shelf for Game Boy, Game Boy Color and Game Boy Advance game files you own, with a player. Press + to add them. Buttons on the glass on a phone, the keyboard on a computer, and hold Space to go fast. What you save inside a game is kept on your PC, so every device carries on from the same place; a game played once starts again with the PC off.', go: 'games' },
  { id: 'photo-order', date: '2026-12-24', who: 'owner', title: 'Arrange the homepage photos', text: 'In Gallery › Homepage, drag a photo (press and hold first on a phone) to put them in the order the homepage and the hall show them. A photo added later goes in front until you move it. And in the Library a photo’s own colours now fill its square until the picture arrives.' },
  { id: 'mark-day', date: '2026-12-24', title: 'Your mark, a warmer day look, and the page steps back', text: 'Your calligraphy is now the icon of the site and of The Lair, and sits on the sign-in box. In the Horizon look, day mode is a warm gallery white with fainter lines, and the page steps back a little while a sheet or a question is open.' },
  { id: 'smooth-pc', date: '2026-12-24', title: 'Smoother on a computer, and paste a screenshot', text: 'In the Horizon look the mouse wheel now eases a page to a stop and the page gives a little at its top and bottom (Settings › This device switches it off), the scrollbar is a thin line that shows only while you scroll, the line under the open section slides across, and panels further down a page rise as you reach them. Corners have a softer shape in browsers that can draw it. Ctrl+V puts a copied screenshot or file into the open Vault folder or the open chat. In Chrome or Edge, Search › Install The Lair as an app gives it its own window and taskbar icon.', go: 'home' },
  { id: 'quiet-buttons', date: '2026-12-24', title: 'Quieter buttons in the Horizon look', text: 'In the Horizon look the outlines and pills around buttons are gone. Each page keeps one filled button for its main thing; everything else is plain words or a plain icon that lights up softly under the pointer or your finger. Sections are plain words with a short line under the one you are in. Panels are thin see-through tiles now, with a hairline edge and no shadow, and icons stand alone without circles. In a film, Quality, Subtitles and Speed pop up at their own button. And Horizon has a new, cleaner text font. The Classic look is as it was.', go: 'home' },
  { id: 'music-more', date: '2026-12-24', area: 'music', title: 'Play from the cover, and Up next pulled up', text: 'Every album and playlist tile in Music has a small play button, so it starts without being opened. On an album or playlist page a slim bar with its name and Play stays on top once you scroll down. In Now Playing, pull up from the lower half (or tap Up next) to see what plays next: drag a song by the three lines, or press and hold it, to change the order. A playlist without a picture now gets a cover made for it, its name on colours from its songs.', go: 'music' },
  { id: 'gal-pinch', date: '2026-12-24', area: 'photos', title: 'Photos follow your fingers', text: 'In the Gallery, pinch the photos with two fingers: they now grow and shrink under your fingers instead of jumping in steps, and the photo you pinch stays where it is. Pinch all the way in for Months. The − and + buttons are still there with a mouse.', go: 'photos' },
  { id: 'music-listen', date: '2026-12-24', area: 'music', title: 'Music has a front page', text: 'Music now opens on Listen: what you played last on top, then rows to slide through (Jump back in, Recently added, your playlists, Most played). In Horizon an album or playlist page glows in its cover\'s colours. In Now Playing on a phone, swipe the big cover for the next song or the one before. In a playlist, press and hold a song and carry it to a new place (drag it with a mouse).', go: 'music' },
  { id: 'arrive', date: '2026-12-24', title: 'Pages arrive smoothly, and no white flash', text: 'In Horizon the Gallery, Vault, Books and Chat now show their outline first and fill in one after another, like Music and Watchables. At night every page starts black from its very first frame, and the Home Screen app on an iPhone or iPad has a black opening screen instead of a white one (the iPhone takes it when the icon is added).', go: 'home' },
  { id: 'tilt', date: '2026-12-24', title: 'The Lair moves with your phone', text: 'In Horizon, tilt the phone: a soft light slides across Home\'s tiles, and the cover in Now Playing leans and catches the light like a sleeve in your hand. An iPhone asks once each time The Lair is opened afresh (that question is Apple\'s). Off in Settings › This device › Move with the phone.', go: 'home' },
  { id: 'list-cover', date: '2026-12-24', who: 'owner', area: 'music', title: 'Music: your own picture on a playlist', text: 'Open a playlist and tap its picture (or ⋯ at the top) to choose any picture from your phone or computer. It shows on every device. Without one, a playlist wears the covers of its first songs.', go: 'music' },
  { id: 'music-quick', date: '2026-12-24', area: 'music', title: 'Music opens faster and moves', text: 'The song list is there almost at once, with covers already on the device. Playlists are a wall of covers, an album or playlist opens with its picture and name on top, and in Horizon songs arrive one after another while covers fade in. A song still on its way shows a running line on the small player.', go: 'music' },
  { id: 'song-link', date: '2026-12-24', area: 'movies', title: 'Music: get a song from YouTube', text: 'A link button at the top of Music. Type a song or paste a link, pick MP3 or M4A, and the PC keeps the sound with its name, artist and cover. It shows in Songs when it is done.', go: 'music' },
  { id: 'feel', date: '2026-12-24', title: 'Horizon: glass that answers your hand', text: 'In the Horizon look, panels have a lit edge that glows near a mouse, a tile leans toward where you press it, a soft light sits under your finger, and Home arrives piece by piece. The ticks now differ too: a tap, a choice, a long press, a pull that has gone far enough, done, and something went wrong.', go: 'home' },
  { id: 'study-papers', date: '2026-12-24', who: 'owner', title: 'Study: papers on the units you choose', text: 'On a course’s Exam tab, tap the units a paper should cover, for a mid-term or the whole course. A paper or check now survives the page reloading, keeps the screen on, and asks questions the last paper did not. The formula sheet prints in two columns.', go: 'study' },
  { id: 'study-full', date: '2026-12-24', who: 'owner', title: 'Study: the first course is complete', text: 'All seven units are written: 27 topics, each with its lesson, worked examples, practice and a check, and one formula sheet for the lot.', go: 'study' },
  { id: 'study', date: '2026-12-24', who: 'owner', title: 'Study', text: 'A new page on Home. Each course is a path of topics: learn it, follow worked examples, practise, then sit a short check. It keeps your assignments and exam dates, works out lab readings, sets timed papers and prints a formula sheet.', go: 'study' },
  { id: 'see-as', date: '2026-12-23', who: 'owner', title: 'See The Lair as one of your people', text: 'Settings › People now has “See as” beside each person. It opens The Lair exactly as they get it: their pages, their folders, and none of the titles you hid from them. Nothing can be changed from that view.', href: '/admin#people' },
  { id: 'finish-light', date: '2026-12-23', title: 'More depth and light in Horizon', text: 'The room has haze on its horizon and falls away into shade at the edges. The glass is lit from above, has a fine grain at night, and with a mouse the panel under it catches a soft light.', go: 'home' },
  { id: 'uploads-wait', date: '2026-12-23', title: 'Uploads wait for a lost connection', text: 'If the connection or the PC goes away while files are uploading, they wait and carry on by themselves. If it takes too long, one press on Try again sends the rest: no need to choose the files again.', go: 'vault' },
  { id: 'bad-line', date: '2026-12-23', title: 'Better on a bad connection', text: 'On weak Wi-Fi or signal, pages try again by themselves and say what is wrong instead of loading for ever.', go: 'home' },
  { id: 'carries-on', date: '2026-12-23', area: ['movies', 'music', 'photos'], title: 'Films and songs carry on by themselves', text: 'If the connection drops for a moment, or your phone moves from Wi-Fi to mobile data, what you are playing waits and then goes on from the same second.', go: 'home' },
  { id: 'video-len', date: '2026-12-23', area: 'photos', title: 'How long each video is', text: 'Videos in the Gallery now show their length in the corner, like on an iPhone.', go: 'photos' },
  { id: 'favs-back', date: '2026-12-23', who: 'owner', title: 'Favourites in the Gallery', text: 'A new section beside Library, already holding the favourites from your iCloud library. Tap the heart on an open photo, or press and hold one, to add more.', go: 'photos' },
  { id: 'page-curl', date: '2026-12-23', who: 'owner', title: 'Pages that curl', text: 'In Books, a page now lifts and folds over like paper, following your finger from the corner or the edge. Aa has Curl, Slide and Scroll.', go: 'books' },
  { id: 'player-close', date: '2026-12-23', area: 'music', title: 'Close the music player', text: 'The small player has a cross now, or swipe it down on a phone. Left paused for five minutes, it goes away by itself. Your song keeps its place.', go: 'music' },
  { id: 'right-click', date: '2026-12-22', mouse: true, title: 'Right-click in The Lair', text: 'On a computer, right-click a file, a photo, a song or a film for a small menu: open, save, share, rename, delete. An empty spot in the Vault has one too.', go: 'home' },
  { id: 'drag-pics', date: '2026-12-22', mouse: true, area: 'chat', title: 'Drag pictures into Chat', text: 'On a computer, drag a photo from another window, or straight from your desktop, onto a chat. It asks before sending.', go: 'comms' },
  { id: 'drag-pc', date: '2026-12-22', mouse: true, who: 'owner', title: 'Drag from My Computer into the Vault', text: 'With both open, drag a file or a whole folder onto any Vault folder and it is copied there. The original stays where it is.', go: 'pc' },
  { id: 'xp-colours', date: '2026-12-22', title: 'Olive green and silver', text: 'Classic now comes in the other two Windows XP colours: Search › Window colours, or right-click the desktop on the homepage.', go: 'home' },
  { id: 'grow', date: '2026-12-22', title: 'Pages open from their icon', text: 'In Horizon, tap anything on Home and its page grows out of it, then shrinks back into it when you leave.', go: 'home' },
  { id: 'record-shelf', date: '2026-12-22', area: 'music', title: 'A record shelf in Music', text: 'In Horizon, Music › Albums has a shelf of your records: swipe to flip through, tap the middle one to play it. Turn your phone sideways and it fills the screen.', go: 'music' },
  { id: 'places', date: '2026-12-22', title: 'New places behind Horizon', text: 'Swap the grid for dunes, a sea at night or a sky of stars: Search › Choose the place behind, or More on a phone.', go: 'home' },
  { id: 'side-by-side', date: '2026-12-22', title: 'Two pages side by side', text: 'On an iPad or a computer, tap the two-pages button at the top: a film next to Chat, or the Vault next to the Gallery. Drag the bar between them.', go: 'home' },
  { id: 'windows', date: '2026-12-22', mouse: true, title: 'Real windows in Classic', text: 'On a computer in the Classic look, small pages like Search and Chat open in their own window. Move them, resize them, or push one to the edge for half the screen.', go: 'home' },
  { id: 'comfort-3', date: '2026-12-22', title: 'Small comforts', text: 'A half-typed message or Clipboard line is still there when you come back. Closing a photo leaves the Gallery on the one you finished on.', go: 'home' },
  { id: 'keeps-place', date: '2026-12-22', title: 'Pages keep their place', text: 'Go to another page and back, and you are where you left off, not at the top. Music and the Gallery open on the section you used last.', go: 'home' },
  { id: 'phone-gestures-2', date: '2026-12-22', title: 'More for phones', text: 'Swipe from the left edge to go back. Pull Now Playing down to close it. Press and hold a photo, or a button in the bottom bar, for shortcuts.', go: 'home' },
  { id: 'phone-gestures', date: '2026-12-22', title: 'Easier on a phone', text: 'Pull down at the top of a page to refresh it. Swipe the small music player sideways for the next or the song before, up for Now Playing. The Lair opens where you left off.', go: 'home' },
  { id: 'youtubed-search', date: '2026-12-20', area: 'movies', title: 'Search YouTube in Youtubed', text: 'In Watchables, the Youtubed panel now takes words as well as links: type what you are looking for, then Save on any result.', go: 'videos' },
  { id: 'youtubed', date: '2026-12-20', area: 'movies', title: 'Save from link is now Youtubed', text: 'In Watchables, the videos saved from links and the panel that saves them are both called Youtubed. Nothing else changed.', go: 'videos' },
  { id: 'yt-search', date: '2026-12-20', area: 'chat', title: 'Search YouTube from the Lounge', text: 'In the Lounge, tap the play button and type what you are looking for. Each result can be played for everyone, added to the queue, or saved to The Lair.', go: 'comms' },
  { id: 'yt-queue', date: '2026-12-20', area: 'chat', title: 'A queue for YouTube in the Lounge', text: 'While a YouTube video is on in the Lounge, paste another link and tap Add to queue. Anyone there can line videos up; they play one after another for everyone.', go: 'comms' },
  { id: 'film-series', date: '2026-12-20', area: 'videos', title: 'Film series as one tile', text: 'Films that belong together now sit in Watchables as one tile under Films, and open in the order they came out, one playing after the other.', go: 'videos' },
  { id: 'list-tile', date: '2026-12-20', area: 'movies', title: 'A saved playlist is one tile', text: 'A playlist saved from a link now sits in Watchables › From links as one tile. Open it for its videos in order; the next one plays by itself.', go: 'videos' },
  { id: 'link-list', date: '2026-12-20', area: 'movies', title: 'A whole playlist from one link', text: 'Save from link: tick "The whole playlist or album" and every video or song behind the link is saved, into a folder of its own.', go: 'videos' },
  { id: 'film-chat', date: '2026-12-20', area: 'chat', title: 'Chat over the film', text: 'Watching with others in the Lounge? Tap the speech bubble in the player and your line shows over the picture for everyone.', go: 'videos' },
  { id: 'link-more', date: '2026-12-20', area: 'movies', title: 'Save from link: several at once', text: 'Paste several links, one on each line, and they are saved one after another. A saved song gets its proper name, artist and cover by itself.', go: 'videos' },
  { id: 'pics-link', date: '2026-12-20', who: 'owner', title: 'Share photos as a gallery link', text: 'Gallery › Select › the link button: one link that opens your picks as a photo page. A shared video now plays in the page too.', go: 'photos' },
  { id: 'bg-play', date: '2026-12-20', area: 'movies', title: 'Background play, and more from a link', text: 'A video keeps sounding when you lock your phone. Save from link is open to everyone with Watchables, and can keep a video as MP4 or just its sound as MP3.', go: 'videos' },
  { id: 'wt-tidy', date: '2026-12-20', area: 'movies', title: 'A calmer Watchables', text: 'Fewer rows, and nothing suggested twice. On a phone, press and hold a tile for its menu.', go: 'videos' },
  { id: 'yt-together', date: '2026-12-19', area: 'chat', title: 'YouTube together in the Lounge', text: 'In the Lounge, tap the play button and paste a YouTube link: it plays for everyone there, in step. Also new: a volume slider for each person, and Cut background noise.', go: 'comms' },
  { id: 'dl-size', date: '2026-12-19', area: 'movies', title: 'Smaller downloads', text: 'Watchables › Downloads › Size: pick 720p or 480p and downloads take far less room on your phone.', go: 'videos' },
  { id: 'subs-ready', date: '2026-12-19', area: 'movies', title: 'Subtitles, ready and in time', text: 'New films and episodes get their Auto subtitles written before you press play. Early or late? Subtitles › earlier / later.', go: 'videos' },
  { id: 'subs-english', date: '2026-12-19', area: 'movies', title: 'English subtitles for foreign films', text: 'Playing something in another language? Subtitles › English, and the PC translates it in a few minutes.', go: 'videos' },
  { id: 'screen-share', date: '2026-12-19', area: 'chat', title: 'Share your screen', text: 'In the Lounge on a computer, tap the screen button to show your screen to everyone there. Phones can watch.', go: 'comms' },
  { id: 'hide-titles', date: '2026-12-19', who: 'owner', title: 'Hide titles from one person', text: 'Settings › People › a person › Hidden in Watchables: pick shows and films only they will not see.', go: 'home' },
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
  { id: 'offline', date: '2026-12-19', title: 'More works with no connection', text: 'The homepage and PDF Tool now open offline once visited. Clipboard changes made offline send themselves later. Downloads keep automatic subtitles.', who: 'owner' },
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
const forMe = (n) => (!n.horizon || document.documentElement.hasAttribute('data-velvet')) && (n.who !== 'owner' || !L.isPerson()) && (!n.area || [].concat(n.area).some((a) => L.may(a))) && (!n.mouse || (innerWidth >= 760 && matchMedia('(hover: hover) and (pointer: fine)').matches));
// Someone signing in for the first time on a device: a welcome with what they can open, instead of "and 51 more new things"
// (23 Dec 2026). On a new device of the owner's own: the newest two, without the pile.
function welcome() {
  const has = [['photos', 'the Gallery'], ['movies', 'films and shows in Watchables'], ['music', 'Music'], ['books', 'Books'], ['files', 'Files in the Vault'], ['chat', 'Chat']].filter(([a]) => L.may(a)).map(([, t]) => t);
  const list = has.length > 1 ? `${has.slice(0, -1).join(', ')} and ${has[has.length - 1]}` : has[0] || '';
  return { id: 'welcome', title: `Welcome${L.name?.() ? `, ${L.name()}` : ''}`, text: `${list ? `You can open ${list}. ` : ''}${L.isGuest?.() ? 'You are here as a guest: look around, watch and listen as you like. Nothing can be changed.' : 'My folder in the Vault is your own space for files, and Backup copies the photos on your phone into it.'}`, go: 'home' };
}
const glass = () => document.documentElement.dataset.look === 'horizon';
const dayLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Called by lair.js a moment after The Lair opens
export async function check(deps) {
  L = deps;
  const before = L.store.get(seenKey()); const first = !Array.isArray(before);
  const seen = new Set(before || []);
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  let fresh = NEWS.filter((n) => forMe(n) && !seen.has(n.id) && Date.parse(`${n.date}T23:59:59+04:00`) > cutoff);
  // what has landed in Watchables since this device last said so (worked out by lair.js), first in the same popup
  let land = ''; try { land = (await L.landed?.()) || ''; } catch { /* the PC is asleep */ }
  if (land) fresh.unshift({ id: 'landed', landed: true, title: 'New in Watchables', text: land, go: 'videos' });
  if (!fresh.length && !(first && L.isPerson())) return;
  if (L.busy?.()) return;
  if (first) { markSeen(NEWS.filter((n) => !fresh.slice(0, 2).includes(n))); fresh = L.isPerson() ? [welcome()] : fresh.slice(0, 2); if (L.isPerson()) markSeen(NEWS); }
  show(fresh, first && L.isPerson());
}
// Search › What's new: everything, newest first
export function list(deps) {
  L = deps;
  const all = NEWS.filter(forMe).slice(0, MAX_LIST);
  const body = L.openSheet('What’s new in The Lair', `<div class="nw-list">${all.map((n, i) => `<button type="button" class="nw-row" data-i="${i}"><small>${esc(dayLabel(n.date))}</small><b>${esc(n.title)}</b><span>${esc(n.text)}</span></button>`).join('') || '<p class="sheet-note">Nothing new yet.</p>'}</div>`);
  body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { L.closeSheet(); openItem(all[Number(b.dataset.i)]); }));
  markSeen(all);
}

function show(fresh, hello) {
  pop?.remove();
  const top = fresh.slice(0, 2); const more = fresh.length - top.length;
  pop = document.createElement('div');
  pop.className = `nw ${glass() ? 'nw-glass' : 'nw-xp'}`;
  pop.setAttribute('role', 'status'); pop.setAttribute('aria-live', 'polite');
  pop.innerHTML = `
    <div class="nw-head"><span class="nw-ic" aria-hidden="true">i</span><b>${hello ? 'The Lair' : 'New in The Lair'}</b><button type="button" class="nw-x" aria-label="Close"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9"/></svg></button></div>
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
  else if (n.href) location.href = n.href;
  else if (n.go) L.openView(n.go);
}
