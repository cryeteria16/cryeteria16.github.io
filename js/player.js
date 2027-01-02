// The Watchables player (13 Dec 2026).
// Horizon only, and not on an iPhone (js/player-phone.js there; Classic keeps the plain one).
// The video fills the window on black. Over it: the name and Back at the top; at the bottom a line to drag through the
// film, play, 10 s back and on, sound, the time, subtitles, speed, next episode, full screen. They fade after 3 s
// without the pointer. Keys: Space or K play, arrows 10 s and sound, F full screen, M mute, C subtitles, N next,
// Esc leaves. When an episode ends the next one counts down from 8 and can be stopped.
// Only opacity moves. No blur. js/lair.js owns the <video> (source, subtitles, saving the place); this file only drives it.

import { fineLine, above } from './fine.js?v=1';

const I = {
  play: '<svg viewBox="0 0 24 24" class="pl-i fill"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="pl-i fill"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/></svg>',
  back: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M15 5l-7 7 7 7"/></svg>',
  rew: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M12 5a7.5 7.5 0 1 1-7.1 5.1"/><path d="M12 2.2L8.6 5 12 7.8"/><text x="12" y="15.6" text-anchor="middle" class="pl-n">10</text></svg>',
  fwd: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M12 5a7.5 7.5 0 1 0 7.1 5.1"/><path d="M12 2.2L15.4 5 12 7.8"/><text x="12" y="15.6" text-anchor="middle" class="pl-n">10</text></svg>',
  vol: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  lang: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M3.5 6.5h9M8 4v2.5M10.7 6.5c-.7 3.6-3 6.3-6.7 8M5.6 9.5c1 2.3 2.9 4 5.4 5"/><path d="M12.5 20l4-9.5 4 9.5M13.9 17h5.2"/></svg>',
  cc: '<svg viewBox="0 0 24 24" class="pl-i"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10.5 10.6a2.2 2.2 0 1 0 0 2.8M17 10.6a2.2 2.2 0 1 0 0 2.8"/></svg>',
  next: '<svg viewBox="0 0 24 24" class="pl-i fill"><path d="M5 5v14l10-7zM17 5h2.5v14H17z"/></svg>',
  full: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  small: '<svg viewBox="0 0 24 24" class="pl-i"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
  pip: '<svg viewBox="0 0 24 24" class="pl-i"><rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" class="fill"/></svg>',
};
I.ear = '<svg viewBox="0 0 24 24" class="pl-i"><path d="M4.5 17v-4.5a7.5 7.5 0 0 1 15 0V17"/><rect x="3.5" y="14" width="4" height="6" rx="1.6"/><rect x="16.5" y="14" width="4" height="6" rx="1.6"/></svg>';
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

// Can this device use it? (lair.js asks before loading nothing more)
export const fits = () => document.documentElement.hasAttribute('data-glass') && !/iPhone|iPod/.test(navigator.userAgent);

let P = null; // the one player

export function attach({ card, video, onClose, onNext, onLounge, onQuality, onSubs, onVoice, onSpeed, onEar, esc }) {
  if (P) return P;
  const ui = document.createElement('div'); ui.className = 'pl'; ui.innerHTML = `
    <div class="pl-top"><button class="pl-b pl-back" data-a="close" aria-label="Back to Watchables">${I.back}</button><div class="pl-names"><b class="pl-title"></b><span class="pl-sub"></span></div><button class="pl-pill pl-lounge" data-a="lounge" hidden><svg viewBox="0 0 24 24" class="pl-i"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/></svg>Sit in the Lounge</button></div>
    <button class="pl-big" data-a="play" aria-label="Play or pause">${I.play}</button>
    <div class="pl-wait" hidden><i></i></div>
    <div class="pl-flash" aria-hidden="true"></div>
    <div class="pl-next" hidden><span class="pl-next-k">Next episode in <b class="pl-next-n">8</b></span><b class="pl-next-t"></b><span class="pl-next-b"><button class="pl-pill on" data-a="next-now">${I.play}Play now</button><button class="pl-pill" data-a="next-stop">Cancel</button></span></div>
    <div class="pl-bot">
      <div class="pl-line" role="slider" tabindex="0" aria-label="Place in the video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="pl-buf"></i><i class="pl-done"></i><i class="pl-knob"></i><span class="pl-tip" hidden><i class="pl-tip-pic" hidden></i><b class="pl-tip-t"></b><small class="pl-fine"></small></span></div>
      <div class="pl-row">
        <button class="pl-b" data-a="play" aria-label="Play or pause">${I.play}</button>
        <button class="pl-b" data-a="rew" aria-label="Back 10 seconds">${I.rew}</button>
        <button class="pl-b" data-a="fwd" aria-label="On 10 seconds">${I.fwd}</button>
        <span class="pl-vol"><button class="pl-b" data-a="mute" aria-label="Sound">${I.vol}</button><input class="pl-vol-in" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume"></span>
        <span class="pl-time"><b class="pl-now">0:00</b> / <span class="pl-all">0:00</span></span>
        <span class="pl-gap"></span>
        <button class="pl-b pl-nextb" data-a="next" aria-label="Next episode" hidden>${I.next}</button>
        <button class="pl-b pl-ccb" data-a="subs" aria-label="Subtitles" title="Subtitles" hidden>${I.cc}</button>
        <button class="pl-b pl-vob" data-a="voice" aria-label="Language" title="Language" hidden>${I.lang}</button>
        <button class="pl-b pl-ear" data-a="ear" aria-label="Hear it on your phone" title="Hear it on your phone"${onEar ? '' : ' hidden'}>${I.ear}</button>
        <button class="pl-b pl-speed pl-q" data-a="quality" aria-label="Quality" title="Quality">Auto</button>
        <button class="pl-b pl-speed" data-a="speed" aria-label="Speed">1×</button>
        <button class="pl-b pl-pipb" data-a="pip" aria-label="Picture in picture" title="Picture in picture (P)"${document.pictureInPictureEnabled ? '' : ' hidden'}>${I.pip}</button>
        <button class="pl-b" data-a="full" aria-label="Full screen">${I.full}</button>
      </div>
    </div>`;
  card.appendChild(ui);
  const q = (c) => ui.querySelector(c);
  const line = q('.pl-line'); const tip = q('.pl-tip'); const tipPic = q('.pl-tip-pic'); const tipT = q('.pl-tip-t');
  let strip = null; // the film's sheet of preview pictures, once the PC has made it: { url, every, n, cols, rows, w, h }
  let hideT = 0; let dragging = false; let countT = 0; let nextUp = null; let has = false; let held = false; // held: a menu is open on one of the buttons

  const show = () => { card.classList.add('pl-show'); clearTimeout(hideT); if (!video.paused && !dragging && !held && q('.pl-next').hidden) hideT = setTimeout(() => card.classList.remove('pl-show'), 3000); };
  let tapT = 0; let tapAt = 0; let tapSide = 0; let flashSide = 0;
  const flash = (html) => { const f = q('.pl-flash'); f.innerHTML = html; f.dataset.side = flashSide ? String(flashSide) : ''; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); };
  const paint = () => {
    const d = video.duration || 0; const t = dragging ? P._dragT : video.currentTime || 0;
    q('.pl-done').style.width = q('.pl-knob').style.left = d ? `${Math.min(100, (t / d) * 100)}%` : '0%';
    let end = 0; for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= t + 1) end = Math.max(end, video.buffered.end(i));
    q('.pl-buf').style.width = d ? `${Math.min(100, (end / d) * 100)}%` : '0%';
    q('.pl-now').textContent = clock(t); q('.pl-all').textContent = clock(d);
    line.setAttribute('aria-valuenow', d ? Math.round((t / d) * 100) : 0); line.setAttribute('aria-valuetext', `${clock(t)} of ${clock(d)}`);
  };
  const state = () => {
    const on = !video.paused && !video.ended;
    ui.querySelectorAll('[data-a="play"]').forEach((b) => { if (!window.lairPlay?.(b, on)) b.innerHTML = on ? I.pause : I.play; });
    card.classList.toggle('pl-paused', !on);
    q('[data-a="mute"]').innerHTML = video.muted || !video.volume ? I.mute : I.vol; q('.pl-vol-in').value = video.muted ? 0 : video.volume;
    q('[data-a="full"]').innerHTML = isFull() ? I.small : I.full;
    const tracks = [...video.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
    q('.pl-ccb').hidden = !tracks.length && !onSubs; q('.pl-ccb').classList.toggle('on', tracks.some((t) => t.mode === 'showing'));
    q('.pl-speed:not(.pl-q)').textContent = `${video.playbackRate}×`;
    show();
  };
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const full = () => { if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else (card.requestFullscreen || card.webkitRequestFullscreen)?.call(card)?.catch?.(() => {}); };
  const seek = (dt) => { if (!video.duration) return; video.currentTime = Math.max(0, Math.min(video.duration - 0.5, video.currentTime + dt)); flash(dt < 0 ? I.rew : I.fwd); paint(); show(); };
  const toggle = () => { if (video.paused || video.ended) video.play().catch(() => {}); else video.pause(); };
  const cc = () => { const tracks = [...video.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions'); if (!tracks.length) return; const on = tracks.some((t) => t.mode === 'showing'); tracks.forEach((t, i) => { t.mode = !on && i === 0 ? 'showing' : 'hidden'; }); state(); };
  // Speed: a small menu on the button when the page offers one, else each press steps to the next speed
  const speed = () => { if (onSpeed?.(SPEEDS, video.playbackRate, (r) => { video.playbackRate = r; state(); })) return; video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length] || 1; state(); };
  const stopCount = () => { clearInterval(countT); countT = 0; q('.pl-next').hidden = true; card.classList.remove('pl-count'); };
  const act = {
    close: () => { stopCount(); if (isFull()) full(); onClose(); },
    play: toggle, rew: () => seek(-10), fwd: () => seek(10),
    lounge: () => onLounge?.(),
    quality: () => onQuality?.(),
    ear: () => onEar?.(),
    subs: () => (onSubs ? onSubs() : cc()),
    voice: () => onVoice?.(),
    mute: () => { video.muted = !video.muted; if (!video.muted && !video.volume) video.volume = 0.6; state(); },
    cc, speed, full,
    pip: () => { if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); else { if (isFull()) full(); video.requestPictureInPicture?.().catch(() => {}); } },
    next: () => { if (nextUp) { stopCount(); onNext(nextUp); } },
    'next-now': () => { if (nextUp) { stopCount(); onNext(nextUp); } },
    'next-stop': () => { stopCount(); show(); },
  };
  ui.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (b) { e.stopPropagation(); act[b.dataset.a]?.(); return; }
    if (e.target.closest('.pl-bot, .pl-top, .pl-next')) return;
    if (matchMedia('(hover: none)').matches) {
      // a finger: show or hide. Two quick taps on the left or right third skip 10 s (22 Dec 2026); more taps keep going
      const one = () => { if (card.classList.contains('pl-show') && !video.paused) card.classList.remove('pl-show'); else show(); };
      const r = ui.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width; const side = fx < 0.35 ? -1 : fx > 0.65 ? 1 : 0;
      if (side && tapSide === side && e.timeStamp - tapAt < 340) { clearTimeout(tapT); tapAt = e.timeStamp; flashSide = side; seek(side * 10); flashSide = 0; return; }
      tapSide = side; tapAt = e.timeStamp; clearTimeout(tapT);
      if (side) tapT = setTimeout(one, 300); else one();
    }
    else toggle();
  });
  ui.addEventListener('dblclick', (e) => { if (matchMedia('(hover: none)').matches) return; if (!e.target.closest('.pl-bot, .pl-top, .pl-next, [data-a]')) full(); }); // a finger's double tap skips instead
  ui.addEventListener('pointermove', show);
  // Phones (22 Dec 2026): turned sideways while a video is on, it goes full screen; upright again, it comes back.
  // Only undone if this is what made it full. A browser that refuses (it wants a tap first) is left alone.
  { let mine = false; const so = screen.orientation;
    const turned = () => {
      if (!matchMedia('(hover: none)').matches || !document.body.classList.contains('theatre') || !ui.isConnected) return;
      const wide = so ? so.type.startsWith('landscape') : innerWidth > innerHeight;
      if (wide && !isFull() && !video.paused) { try { const p = (card.requestFullscreen || card.webkitRequestFullscreen)?.call(card); mine = true; p?.catch?.(() => { mine = false; }); } catch { mine = false; } }
      else if (!wide && isFull() && mine) { mine = false; full(); }
    };
    if (so?.addEventListener) so.addEventListener('change', turned); else addEventListener('orientationchange', () => setTimeout(turned, 150));
    document.addEventListener('fullscreenchange', () => { if (!isFull()) mine = false; });
  }
  q('.pl-vol-in').addEventListener('input', (e) => { video.muted = false; video.volume = Number(e.target.value); state(); });
  // the line: drag, or hover for the time
  const fine = fineLine(); let lift = 0; // a finger further from the line moves slower (js/fine.js), and the picture goes up with it
  const at = (e, first) => {
    const r = line.getBoundingClientRect(); const f = (e.clientX - r.left) / r.width; const word = fine.word;
    const slow = dragging && !first && e.pointerType !== 'mouse'; const out = slow ? fine.move(f, r.top + r.height / 2 - e.clientY, r.width) : fine.start(f);
    const up = r.top + r.height / 2 - e.clientY; lift = slow ? above(up + 6, Math.max(0, r.top - tip.offsetHeight - 40)) : 0;
    if (fine.word !== word || first) q('.pl-fine').textContent = fine.word;
    return out;
  };
  line.addEventListener('pointerdown', (e) => { if (!video.duration) return; dragging = true; line.setPointerCapture(e.pointerId); P._dragT = at(e, true) * video.duration; card.classList.add('pl-drag'); paint(); });
  line.addEventListener('pointermove', (e) => {
    if (!video.duration) return; const f = at(e);
    tip.hidden = false; tipT.textContent = clock(f * video.duration);
    if (strip) { // the picture of that moment: one tile of the sheet
      const i = Math.max(0, Math.min(strip.n - 1, Math.floor((f * video.duration) / strip.every)));
      tipPic.style.backgroundPosition = `-${(i % strip.cols) * strip.w}px -${Math.floor(i / strip.cols) * strip.h}px`;
    }
    const lw = line.clientWidth; const half = (strip ? strip.w + 8 : 56) / 2; // kept inside the line's two ends
    tip.style.left = `${Math.max(half, Math.min(lw - half, f * lw))}px`;
    tip.style.translate = lift ? `0 ${-lift}px` : '';
    if (dragging) { P._dragT = f * video.duration; paint(); }
  });
  const drop = () => { if (!dragging) return; dragging = false; card.classList.remove('pl-drag'); q('.pl-fine').textContent = ''; tip.style.translate = ''; video.currentTime = Math.min(video.duration - 0.5, P._dragT); paint(); show(); };
  line.addEventListener('pointerup', drop); line.addEventListener('pointercancel', drop);
  line.addEventListener('pointerleave', () => { tip.hidden = true; });
  line.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); seek(-10); } else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); seek(10); } });

  for (const ev of ['play', 'pause', 'ended', 'volumechange', 'ratechange', 'loadedmetadata']) video.addEventListener(ev, () => { if (has) state(); });
  for (const ev of ['timeupdate', 'progress', 'durationchange', 'seeked']) video.addEventListener(ev, () => { if (has) paint(); });
  let cutOff = false; // the line to the PC is gone and being tried again (js/carry.js): the ring keeps turning
  let waitT = 0; // the wheel only when it really takes a moment (2 Jan 2027)
  const wait = (w) => { if (w && !cutOff) { if (!waitT && q('.pl-wait').hidden) waitT = setTimeout(() => { waitT = 0; q('.pl-wait').hidden = false; }, 450); return; } clearTimeout(waitT); waitT = 0; q('.pl-wait').hidden = !w; };
  video.addEventListener('waiting', () => wait(true));
  for (const ev of ['playing', 'canplay', 'pause', 'seeked', 'emptied']) video.addEventListener(ev, () => wait(cutOff));
  video.textTracks.addEventListener?.('addtrack', () => { if (has) state(); });
  document.addEventListener('fullscreenchange', () => { if (has) state(); });
  document.addEventListener('webkitfullscreenchange', () => { if (has) state(); });
  document.addEventListener('keydown', (e) => {
    if (!has || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.overlay.active')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.classList.contains('pl-vol-in')) return;
    const k = e.key.toLowerCase();
    const run = { ' ': toggle, k: toggle, arrowleft: () => seek(-10), arrowright: () => seek(10), j: () => seek(-10), l: () => seek(10),
      arrowup: () => { video.muted = false; video.volume = Math.min(1, video.volume + 0.1); state(); }, arrowdown: () => { video.volume = Math.max(0, video.volume - 0.1); state(); },
      f: full, m: act.mute, c: cc, n: act.next, p: act.pip, escape: () => { if (!isFull()) act.close(); } }[k];
    if (!run) return;
    if (k === ' ' && e.target.closest?.('button')) return; // Space on a button presses that button
    e.preventDefault(); e.stopImmediatePropagation(); run();
  }, true);

  P = {
    _dragT: 0,
    // a video starts: its names, and the episode after it (or null)
    open({ title, sub, next }) {
      has = true; stopCount(); nextUp = next || null;
      q('.pl-title').textContent = title || ''; q('.pl-sub').textContent = sub || '';
      q('.pl-nextb').hidden = !nextUp;
      video.controls = false; card.classList.add('pl-on'); document.body.classList.add('theatre');
      paint(); state();
    },
    // the episode ended: count down to the next one. false = there is none, lair.js carries on as before
    ended() {
      if (!has || !nextUp) return false;
      let n = 8; const box = q('.pl-next'); box.hidden = false; q('.pl-next-n').textContent = n; q('.pl-next-t').textContent = nextUp.label || '';
      card.classList.add('pl-show', 'pl-count'); clearTimeout(hideT); tip.hidden = true;
      clearInterval(countT); countT = setInterval(() => { n--; q('.pl-next-n').textContent = n; if (n <= 0) act['next-now'](); }, 1000);
      return true;
    },
    close() {
      has = false; cutOff = false; wait(false); stopCount(); clearTimeout(hideT);
      if (isFull()) full();
      card.classList.remove('pl-on', 'pl-show', 'pl-paused', 'pl-drag'); document.body.classList.remove('theatre'); video.controls = true;
    },
    line(gone) { cutOff = gone; wait(gone); if (gone) card.classList.add('pl-show'); },
    lounge(show) { q('.pl-lounge').hidden = !show; },
    ear(on) { q('.pl-ear').classList.toggle('on', on); }, // the phone has the sound, or may come for it
    voices(on) { q('.pl-vob').hidden = !on; }, // more than one language in this film
    quality(label) { q('.pl-q').textContent = label; }, // what the quality button says
    subs() { state(); }, // subtitles were switched from outside: light the button
    hold(on) { held = !!on; show(); }, // keep the buttons up while a menu is open on one of them
    // preview pictures for the line (null: none for this video)
    strip(s) {
      strip = s && s.n ? s : null; tipPic.hidden = !strip; tip.classList.toggle('has-pic', !!strip);
      if (strip) { tipPic.style.width = `${strip.w}px`; tipPic.style.height = `${strip.h}px`; tipPic.style.backgroundSize = `${strip.cols * strip.w}px ${strip.rows * strip.h}px`; tipPic.style.backgroundImage = `url("${strip.url}")`; } else tipPic.style.backgroundImage = '';
    }, // Sit in the Lounge, while the owner may and is not in it yet
    get on() { return has; },
  };
  void esc;
  return P;
}
