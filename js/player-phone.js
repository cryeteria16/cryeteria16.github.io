// The Watchables player on an iPhone (1 Jan 2027, design A of four). Horizon only; Classic keeps the iPhone's own player.
// Upright: the film on top, under it the name, four buttons and the episodes. Sideways: the film fills the screen, large
// buttons in the middle, every button at the bottom with its name. They fade after 3 s.
// An iPhone lets a page put only the bare video into full screen, without our buttons, so the page itself fills the screen:
// turned sideways it lies down with the phone; the button at the top right lays it down with the phone's rotation locked too
// (the whole player is turned a quarter, class ip-turn).
// Same outside as js/player.js (open, ended, close, strip ...), plus menu() and talk(): lair.js hands its option lists over
// and they open over the film. js/lair.js owns the <video>; this file only drives it. Only opacity and transform move.

import { fineLine, above } from './fine.js?v=1';

const I = {
  back: '<path d="M15 5l-7 7 7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  play: '<path class="f" d="M7.5 4.8v14.4l12-7.2z"/>', pause: '<path class="f" d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/>',
  rew: '<g class="ip-arc"><path d="M12 5a7.5 7.5 0 1 1-7.1 5.1"/><path d="M12 2.2L8.6 5 12 7.8"/></g><text x="12" y="15.7" text-anchor="middle">10</text>',
  fwd: '<g class="ip-arc"><path d="M12 5a7.5 7.5 0 1 0 7.1 5.1"/><path d="M12 2.2L15.4 5 12 7.8"/></g><text x="12" y="15.7" text-anchor="middle">10</text>',
  next: '<path class="f" d="M5.5 5.5v13l9.5-6.5z"/><path d="M18.5 5.5v13"/>',
  talk: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M6.5 14.5h5M14 14.5h3.5M6.5 11h2.5M11.5 11h6"/>',
  air: '<path d="M6 16.5H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1"/><path class="f" d="M12 14l4.5 5.5h-9z"/>',
  side: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>', unfill: '<path d="M8 4v4H4M16 4v4h4M8 20v-4H4M16 20v-4h4"/>',
  more: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" style="stroke-width:3"/>', eps: '<rect x="3.5" y="9" width="17" height="10.5" rx="2"/><path d="M6 6h12M8.5 3.2h7"/>',
  speed: '<path d="M4.8 17a8.5 8.5 0 1 1 14.4 0"/><path d="M12 13.5l3.6-4.4"/>',
  q: '<path d="M4 7h9M18 7h2M4 17h3M12 17h8"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/>',
};
const ic = (n, c = '') => `<svg class="ip-i ${c}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const FILL = 'lair.video.fill'; // '1': a film that is not as wide as the screen is cut a little to fill it
const ease = 'cubic-bezier(.22, .8, .24, 1)';

let P = null; // the one player

export async function attach({ card, video, onClose, onNext, onLounge, onQuality, onTalk, onSpeed, onEar, onEpisode, haptic = () => {}, esc }) {
  if (P) return P;
  if (!document.querySelector('link[data-ip]')) await new Promise((r) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/player-phone.css?v=3'; l.dataset.ip = '1'; l.onload = l.onerror = r; document.head.append(l); });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const act1 = (a, icon, word, cls = '') => `<button class="ip-act ${cls}" data-a="${a}">${ic(icon)}<span>${word}</span></button>`;
  const ui = document.createElement('div'); ui.className = 'pl ip'; ui.innerHTML = `
    <div class="ip-stage">
      <div class="ip-shade"></div>
      <div class="ip-top"><button class="ip-b" data-a="close" aria-label="Back">${ic('back')}</button><div class="ip-names"><b class="ip-t"></b><span class="ip-s"></span></div>
        <button class="ip-b" data-a="air" aria-label="Play on a TV" hidden>${ic('air')}</button><button class="ip-b" data-a="more" aria-label="More" aria-haspopup="menu" hidden>${ic('more')}</button><button class="ip-b" data-a="side"></button></div>
      <div class="ip-mid"><button class="ip-b ip-skip" data-a="rew" aria-label="Back 10 seconds">${ic('rew')}</button><button class="ip-b ip-play" data-a="play" aria-label="Play">${ic('play')}</button><button class="ip-b ip-skip" data-a="fwd" aria-label="On 10 seconds">${ic('fwd')}</button></div>
      <div class="ip-wait" hidden><i></i></div>
      <div class="ip-hop" aria-hidden="true"><b></b></div>
      <div class="ip-bot">
        <div class="ip-time"><span class="ip-now">0:00</span><div class="ip-line" role="slider" tabindex="0" aria-label="Place in the video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="ip-all"></i><i class="ip-buf"></i><i class="ip-done"></i><i class="ip-knob"></i><span class="ip-tip"><i class="ip-tip-pic" hidden></i><b></b><small class="ip-fine"></small></span></div><span class="ip-left">0:00</span></div>
        <div class="ip-row">${act1('speed', 'speed', 'Speed')}${act1('quality', 'q', 'Quality')}${act1('eps', 'eps', 'Episodes', 'ip-eb')}${act1('talk', 'talk', 'Subtitles', 'ip-tb')}${act1('next', 'next', 'Next', 'ip-nb')}</div>
      </div>
      <div class="ip-after" hidden><span class="ip-after-k">Next in <b>8</b></span><b class="ip-after-t"></b><span class="ip-after-b"><button class="ip-go" data-a="next-now"><i></i>${ic('play')}<span>Play now</span></button><button class="ip-go ip-no" data-a="next-stop"><span>Cancel</span></button></span></div>
    </div>
    <div class="ip-under">
      <h2 class="ip-t"></h2><p class="ip-s"></p>
      <div class="ip-acts">${act1('speed', 'speed', 'Speed')}${act1('quality', 'q', 'Quality')}${act1('talk', 'talk', 'Subtitles', 'ip-tb')}${act1('next', 'next', 'Next', 'ip-nb')}</div>
      <div class="ip-list"></div>
    </div>
    <div class="ip-over" role="dialog" aria-modal="true" hidden></div>
    <div class="ip-note" role="status"></div>`;
  card.appendChild(ui); card.classList.add('ip-card');
  const q = (c) => ui.querySelector(c); const all = (c) => ui.querySelectorAll(c);
  const line = q('.ip-line'); const tipPic = q('.ip-tip-pic'); const over = q('.ip-over'); const stage = q('.ip-stage');
  let has = false; let want = false; let hideT = 0; let drag = false; let strip = null; let nextUp = null; let countT = 0; let cutOff = false;
  let info = {}; let ratio = 16 / 9; let fill = false; let season = 0; let redraw = null; let lounge = false; let ear = false; let air = false; let noteT = 0;
  try { fill = localStorage.getItem(FILL) === '1'; } catch { /* not kept */ }

  // ---- upright or lying down ----
  const lying = () => innerWidth > innerHeight; const wide = () => lying() || want;
  // On the Home Screen iOS makes the page shorter than the screen by the status bar's height, and nothing can be drawn in the strip
  // that is left at the bottom. Turned by the button, the player keeps as much free at its other end, so it stands in the middle
  // of the screen itself, and the strip is black like the rest.
  const APP = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const missing = () => { const g = APP && !lying() ? Math.max(screen.width, screen.height) - innerHeight : 0; return g > 0 && g <= 100 ? g : 0; };
  const black = (on) => { const s = document.documentElement.style; if (on) s.setProperty('background', '#000', 'important'); else s.removeProperty('background'); };
  function shape() {
    if (!has) return;
    if (lying()) want = false; // the phone itself was turned: it takes over from the button
    const w = wide(); const turn = want; const gap = turn ? missing() : 0; const W = (turn ? innerHeight : innerWidth) - gap; const H = turn ? innerWidth : innerHeight;
    card.classList.toggle('ip-up', !w); card.classList.toggle('ip-wide', w); card.classList.toggle('ip-turn', turn);
    const loose = w && Math.abs(W / H - ratio) > 0.03; const cut = loose && fill; card.classList.toggle('ip-fill', cut);
    const s = card.style;
    s.setProperty('--ip-w', `${W + gap}px`); s.setProperty('--ip-h', `${H}px`); s.setProperty('--ip-gap', `${gap}px`); black(true);
    s.setProperty('--ip-vh', `${Math.round(Math.min(innerWidth / ratio, innerHeight * 0.58))}px`); // upright: how tall the film stands
    const b = q('[data-a="side"]'); const k = !w ? 'side' : cut ? 'unfill' : 'side'; b.hidden = w && !loose;
    if (b.dataset.k !== k) { b.dataset.k = k; b.innerHTML = ic(k); }
    b.setAttribute('aria-label', !w ? 'Full screen' : cut ? 'Show the whole picture' : 'Fill the screen');
    paint();
  }
  // the film turns on the spot from its place at the top to the whole screen, and back
  function lay(on) {
    if (!has || on === want || lying()) return;
    const top = video.getBoundingClientRect(); closeOver(true); want = on; shape(); show(); haptic('tap');
    if (calm.matches) return;
    const W = innerWidth; const H = innerHeight; const g = missing(); // the turned film stands g / 2 further down
    if (on) {
      const k = W / Math.min(H - g, W * ratio);
      card.animate([{ transform: `translate(-50%, -50%) translate(${-k * g / 2}px, ${top.top + top.height / 2 - H / 2}px) rotate(0deg) scale(${k})` }, { transform: 'translate(-50%, -50%) rotate(90deg) scale(1)' }], { duration: 360, easing: ease });
    } else {
      const r = video.getBoundingClientRect(); const k = Math.min(H - g, W * ratio) / W;
      video.animate([{ transform: `translateY(${(H + g) / 2 - r.top - r.height / 2}px) rotate(90deg) scale(${k})` }, { transform: 'none' }], { duration: 340, easing: ease });
      q('.ip-under').animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: 420 });
    }
  }
  let sizeT = 0; const resized = () => { if (!has) return; shape(); clearTimeout(sizeT); sizeT = setTimeout(shape, 250); }; // an iPhone tells the new size a moment late
  addEventListener('resize', resized); addEventListener('orientationchange', resized);

  // ---- the buttons come and go ----
  const show = () => { card.classList.add('ip-show'); clearTimeout(hideT); if (!video.paused && !drag && over.hidden && q('.ip-after').hidden) hideT = setTimeout(hide, 3000); };
  const hide = () => { clearTimeout(hideT); card.classList.remove('ip-show'); };
  const tracks = () => [...video.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
  const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
  function paint() {
    const d = video.duration || 0; const t = drag ? P._dragT : video.currentTime || 0; const f = d ? Math.min(1, t / d) : 0;
    line.style.setProperty('--f', f);
    let end = 0; for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= t + 1) end = Math.max(end, video.buffered.end(i));
    line.style.setProperty('--b', d ? Math.min(1, end / d) : 0);
    setText(q('.ip-now'), clock(t)); setText(q('.ip-left'), d ? `−${clock(Math.max(0, d - t))}` : '0:00');
    line.setAttribute('aria-valuenow', Math.round(f * 100)); line.setAttribute('aria-valuetext', `${clock(t)} of ${clock(d)}`);
    if (drag) tipAt(f, t);
  }
  let rise = 0; // the picture goes up with a finger that leaves the line, so it is not under it
  function tipAt(f, t) {
    const tip = q('.ip-tip'); setText(tip.querySelector('b'), clock(t));
    const w = strip ? pic.w : 64; const lw = line.clientWidth; const out = 40; // it may stand a little past the line's ends
    tip.style.transform = `translate(${Math.round(Math.max(w / 2 - out, Math.min(lw + out - w / 2, f * lw)) - w / 2)}px, ${-rise}px)`;
    if (!strip) return;
    const i = Math.max(0, Math.min(strip.n - 1, Math.floor(t / strip.every))); tipPic.style.backgroundPosition = `-${(i % strip.cols) * pic.w}px -${Math.floor(i / strip.cols) * pic.h}px`;
  }
  let pic = { w: 0, h: 0 };
  function tipSize() { // larger when there is room for it
    if (!strip) return; const w = wide() ? 224 : 148; const k = w / strip.w; pic = { w, h: Math.round(strip.h * k) };
    tipPic.style.width = `${pic.w}px`; tipPic.style.height = `${pic.h}px`; tipPic.style.backgroundSize = `${strip.cols * pic.w}px ${strip.rows * pic.h}px`;
  }
  function state() {
    const on = !video.paused && !video.ended; const b = q('[data-a="play"]');
    if (!window.lairPlay?.(b, on)) b.innerHTML = ic(on ? 'pause' : 'play');
    b.setAttribute('aria-label', on ? 'Pause' : 'Play'); card.classList.toggle('ip-paused', !on);
    all('[data-a="speed"] span').forEach((x) => setText(x, video.playbackRate === 1 ? 'Speed' : `${video.playbackRate}×`));
    redraw?.(); show();
  }
  const words = () => { const two = card.classList.contains('ip-two'); setText(q('.ip-row .ip-tb span'), two ? 'Sound & subtitles' : 'Subtitles'); setText(q('.ip-acts .ip-tb span'), two ? 'Languages' : 'Subtitles'); };

  // ---- what the buttons do ----
  const to = (t) => { if (video.duration) video.currentTime = Math.max(0, Math.min(video.duration - 0.5, t)); };
  const toggle = () => { if (video.paused || video.ended) video.play().catch(() => {}); else video.pause(); };
  const skip = (dt, b) => {
    if (!video.duration) return; to(video.currentTime + dt); paint(); show();
    if (!calm.matches) b?.querySelector('.ip-arc')?.animate([{ transform: 'none' }, { transform: `rotate(${dt < 0 ? -50 : 50}deg)`, offset: 0.35 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  };
  const stopCount = () => { clearInterval(countT); countT = 0; q('.ip-after').hidden = true; card.classList.remove('ip-count'); };
  const pipOk = () => { try { return !!video.webkitSupportsPresentationMode?.('picture-in-picture') && typeof video.webkitSetPresentationMode === 'function'; } catch { return false; } };
  const moreActs = () => [
    pipOk() && { label: 'Picture in picture · keep watching over other apps', run: () => { try { video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture'); } catch { /* not now */ } } },
    lounge && { label: 'Sit in the Lounge', run: () => onLounge?.() },
    ear && { label: 'Hear it on another phone', run: () => onEar?.() },
  ].filter(Boolean);
  const moreBtn = () => { q('[data-a="more"]').hidden = !moreActs().length; };
  const act = {
    close: () => { if (want) return lay(false); shut(); },
    play: () => { haptic('tap'); toggle(); }, rew: (b) => { haptic('tap'); skip(-10, b); }, fwd: (b) => { haptic('tap'); skip(10, b); },
    side: () => { if (!wide()) return lay(true); fill = !fill; try { localStorage.setItem(FILL, fill ? '1' : '0'); } catch { /* not kept */ } shape(); show(); },
    air: () => { try { video.webkitShowPlaybackTargetPicker(); } catch { /* not this browser */ } },
    more: () => P.menu('More', moreActs()),
    speed: () => onSpeed?.(SPEEDS, video.playbackRate, (r) => { video.playbackRate = r; state(); }),
    quality: () => onQuality?.(), talk: () => onTalk?.(), eps: () => episodesOver(),
    next: () => { if (nextUp) { stopCount(); onNext(nextUp); } }, 'next-now': () => act.next(), 'next-stop': () => { stopCount(); show(); },
  };
  function shut(from = 0) { // it slides down and away
    stopCount(); closeOver(true); clearTimeout(hideT); black(false);
    if (calm.matches || lying()) return onClose();
    const a = card.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${innerHeight}px)` }], { duration: 240, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    let done = false; const end = () => { if (done) return; done = true; onClose(); a.cancel(); card.style.transform = ''; }; a.onfinish = end; setTimeout(end, 400);
  }

  // ---- fingers on the picture: a tap shows or hides the buttons, two taps at a side skip 10 s, more taps keep going ----
  const along = (e, r) => (want ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width); // the player may lie on its side
  let tapT = 0; let tapAt = 0; let tapSide = 0; let hopN = 0; let hopT = 0; let moved = false;
  function hop(side) {
    hopN = hopN * side > 0 ? hopN + side * 10 : side * 10; to(video.currentTime + side * 10); paint(); haptic('tap');
    const h = q('.ip-hop'); h.dataset.side = side; setText(h.firstChild, `${hopN > 0 ? '+' : '−'}${Math.abs(hopN)} s`); h.classList.remove('go'); void h.offsetWidth; h.classList.add('go');
    clearTimeout(hopT); hopT = setTimeout(() => { hopN = 0; }, 900);
  }
  stage.addEventListener('click', (e) => {
    if (moved || e.target.closest('[data-a], .ip-line, .ip-after')) return;
    const one = () => { if (card.classList.contains('ip-show')) hide(); else show(); };
    const f = along(e, stage.getBoundingClientRect()); const side = f < 0.35 ? -1 : f > 0.65 ? 1 : 0; const t = e.timeStamp;
    if (side && tapSide === side && (t - tapAt < 320 || hopN)) { clearTimeout(tapT); tapAt = t; hop(side); return; }
    tapSide = side; tapAt = t; clearTimeout(tapT); if (side) tapT = setTimeout(one, 280); else one();
  });
  ui.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (b && !moved) { act[b.dataset.a]?.(b); return; }
    const ep = e.target.closest('[data-ep]'); if (ep) { const v = list().find((x) => x.path === ep.dataset.ep); closeOver(); if (v && !v.now) { haptic('tap'); onEpisode?.(v.v); } return; }
    const s = e.target.closest('[data-season]'); if (s) { season = Number(s.dataset.season); drawList(); redraw?.(); }
  });
  // upright, the film can be pulled down to close it
  let y0 = null; let x0 = 0; let dy = 0; let yT = 0;
  stage.addEventListener('touchstart', (e) => { moved = false; y0 = !wide() && e.touches.length === 1 && !e.target.closest('.ip-line, .ip-after') ? e.touches[0].clientY : null; x0 = e.touches[0].clientX; dy = 0; yT = e.timeStamp; }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (y0 === null) return; const my = e.touches[0].clientY - y0; const mx = e.touches[0].clientX - x0;
    if (!moved && (Math.abs(mx) > 14 || my < -14) && Math.abs(mx) >= my) { y0 = null; return; }
    if (!moved && my < 12) return; if (!moved) black(false); moved = true; dy = Math.max(0, my - 12); card.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const lift = (e) => {
    if (y0 === null || !moved) { y0 = null; return; } y0 = null; const fast = dy / Math.max(1, e.timeStamp - yT) > 0.6;
    if (e.type === 'touchend' && (dy > 130 || (fast && dy > 40))) return shut(dy);
    card.style.transform = ''; black(true); if (!calm.matches) card.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: ease });
    setTimeout(() => { moved = false; }, 60);
  };
  stage.addEventListener('touchend', lift); stage.addEventListener('touchcancel', lift);

  // ---- the line ----
  const fine = fineLine(); // further from the line: slower (js/fine.js)
  const at = (e, first) => {
    const r = line.getBoundingClientRect(); const f = along(e, r); const word = fine.word;
    const up = want ? e.clientX - (r.left + r.width / 2) : r.top + r.height / 2 - e.clientY; // above the line, as the film is seen
    const out = e.pointerType === 'mouse' || first ? fine.start(f) : fine.move(f, up, want ? r.height : r.width);
    const tip = q('.ip-tip'); const room = Math.max(0, tip.offsetTop + line.offsetTop + q('.ip-bot').offsetTop - 6);
    rise = first ? 0 : above(up, room);
    if (fine.word !== word || first) { setText(q('.ip-fine'), fine.word); tip.classList.toggle('slow', !!fine.word); if (!first) haptic('tap'); }
    return out;
  };
  let tick = -1;
  const move = (e, first = false) => { const f = at(e, first); P._dragT = f * video.duration; const end = f === 0 ? 0 : f === 1 ? 1 : -1; if (end !== tick && end >= 0) haptic('edge'); tick = end; paint(); };
  line.addEventListener('pointerdown', (e) => { if (!video.duration) return; e.preventDefault(); drag = true; try { line.setPointerCapture(e.pointerId); } catch { /* gone already */ } tick = -1; tipSize(); card.classList.add('ip-drag'); haptic('tap'); move(e, true); show(); });
  line.addEventListener('pointermove', (e) => { if (drag) move(e); });
  const drop = (e) => { if (!drag) return; drag = false; card.classList.remove('ip-drag'); if (e.type === 'pointerup') to(P._dragT); paint(); show(); };
  line.addEventListener('pointerup', drop); line.addEventListener('pointercancel', drop);

  // ---- what opens over the film ----
  function openOver(html, cls = '') {
    const was = !over.hidden; over.hidden = false; over.className = `ip-over ${cls}`; over.innerHTML = `<button class="ip-b ip-x" data-x aria-label="Close">${ic('x')}</button>${html}`;
    clearTimeout(hideT); card.classList.add('ip-menu'); if (!was && !calm.matches) { over.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); over.lastElementChild.animate([{ transform: 'translateY(14px)' }, { transform: 'none' }], { duration: 300, easing: ease }); }
  }
  function closeOver(now = false) {
    if (over.hidden) return; redraw = null; card.classList.remove('ip-menu');
    const end = () => { if (!redraw) { over.hidden = true; over.innerHTML = ''; if (has) show(); } };
    if (now || calm.matches) return end();
    over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150 }).onfinish = end;
  }
  over.addEventListener('click', (e) => { if (e.target.closest('[data-x]') || !e.target.closest('button, .ip-strip')) closeOver(); });
  const row = (a, i) => { // "Name · what it means" is the name with a small second line; the chosen one has a tick
    const [main, ...rest] = String(a.label).split(' · '); const on = a.icon === 'check' || a.on; const extra = ['back', 'next', 'refresh'].includes(a.icon);
    return `<button class="ip-pick${on ? ' on' : ''}${extra ? ' ip-extra' : ''}" data-i="${i}" role="menuitemradio" aria-checked="${!!on}"><span class="ip-tick">${on ? ic('check') : ''}</span><span><b>${esc(main)}</b>${rest.length ? `<small>${esc(rest.join(' · '))}</small>` : ''}</span></button>`;
  };
  const col = (c, n) => `<div class="ip-col" role="menu" data-c="${n}"><h3>${esc(c.title)}</h3>${c.acts.map(row).join('')}</div>`;
  function cols(get, stay) { // get(): [{ title, acts }] ; stay: picking keeps it open and moves the tick
    let html = '';
    const draw = () => {
      const list = get(); const now = list.map(col).join(''); if (now === html) return; html = now; // (left alone while nothing changed, so a list being scrolled stays put)
      const tops = [...over.querySelectorAll('.ip-col')].map((x) => x.scrollTop); openOver(`<div class="ip-cols ip-n${list.length}">${html}</div>`);
      over.querySelectorAll('.ip-col').forEach((x, i) => { x.scrollTop = tops[i] || 0; x.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; haptic('tap'); const a = list[i].acts[b.dataset.i]; if (stay) { a.run(); setTimeout(() => redraw?.(), 0); } else { closeOver(); a.run(); } }); });
    };
    redraw = stay ? draw : () => {}; draw();
  }

  // ---- the episodes: under the film, and over it when it lies down ----
  const list = () => (info.items ? info.items() : []);
  const chips = () => (info.seasons?.length > 1 ? `<div class="ip-seasons">${info.seasons.map((n) => `<button class="ip-chip${n === season ? ' on' : ''}" data-season="${n}">${n ? `Season ${n}` : 'Extras'}</button>`).join('')}</div>` : '');
  const epPic = (x) => `<span class="ip-pic">${x.pic ? `<img src="${esc(x.pic)}" alt="" loading="lazy" decoding="async">` : ''}${x.part ? `<i class="ip-part"><i style="width:${Math.round(x.part * 100)}%"></i></i>` : ''}</span>`;
  const epRow = (x) => `<button class="ip-ep${x.now ? ' now' : ''}" data-ep="${esc(x.path)}"${x.now ? ' aria-current="true"' : ''}>${epPic(x)}<span class="ip-ep-w"><b>${esc(`${x.n}. ${x.title}`)}</b><small>${esc(x.now ? 'Playing now' : x.note)}</small></span></button>`;
  const inSeason = () => list().filter((x) => x.s === season);
  function drawList(first) {
    const box = q('.ip-list'); const eps = inSeason();
    box.innerHTML = eps.length ? `${chips()}<div class="ip-eps">${eps.map(epRow).join('')}</div>` : info.about ? `<p class="ip-about">${esc(info.about)}</p>` : '';
    seen(box.querySelector('.ip-seasons'), '.on', true); const s = box.querySelector('.ip-eps'); if (s) { if (first) seen(s, '.now', false); else s.scrollTop = 0; }
  }
  const seen = (box, sel, side) => { const on = box?.querySelector(sel); if (!on) return; if (side) box.scrollLeft = Math.max(0, on.offsetLeft - 20); else box.scrollTop = Math.max(0, on.offsetTop - 4); };
  function episodesOver() {
    const draw = (first) => {
      openOver(`<div class="ip-strip"><h3>${esc(info.name || 'Episodes')}</h3>${chips()}<div class="ip-cards">${inSeason().map(epRow).join('')}</div></div>`, 'ip-side');
      const c = over.querySelector('.ip-cards'); if (first !== false) seen(c, '.now', true); seen(over.querySelector('.ip-seasons'), '.on', true);
    };
    let was = season; redraw = () => { if (season !== was) { was = season; draw(); } }; draw();
  }
  ui.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

  // ---- the film ----
  const on = (evs, fn) => { for (const ev of evs) video.addEventListener(ev, () => { if (has) fn(); }); };
  on(['play', 'pause', 'ended', 'ratechange'], state); on(['timeupdate', 'progress', 'durationchange', 'seeked'], () => { if (card.classList.contains('ip-show') || drag) paint(); });
  on(['loadedmetadata', 'resize'], () => { if (video.videoWidth && video.videoHeight) ratio = video.videoWidth / video.videoHeight; shape(); moreBtn(); });
  let waitT = 0; // the wheel only when it really takes a moment (2 Jan 2027)
  const wait = (w) => { if (w && !cutOff) { if (!waitT && q('.ip-wait').hidden) waitT = setTimeout(() => { waitT = 0; q('.ip-wait').hidden = false; card.classList.toggle('ip-waits', true); }, 450); return; } clearTimeout(waitT); waitT = 0; q('.ip-wait').hidden = !w; card.classList.toggle('ip-waits', w); };
  on(['waiting'], () => wait(true)); on(['playing', 'canplay', 'pause', 'seeked', 'emptied'], () => wait(cutOff));
  video.textTracks.addEventListener?.('addtrack', () => { if (has) redraw?.(); });
  if (window.WebKitPlaybackTargetAvailabilityEvent) video.addEventListener('webkitplaybacktargetavailabilitychanged', (e) => { air = e.availability === 'available'; q('[data-a="air"]').hidden = !air; });
  document.addEventListener('keydown', (e) => { // Escape is also what the swipe from the left edge sends (lair.js goBack)
    if (!has || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.overlay.active') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key; if (k === 'Enter' || (k === ' ' && e.target.closest?.('button'))) return;
    const run = { Escape: () => (over.hidden ? act.close() : closeOver()), ' ': toggle, ArrowLeft: () => skip(-10), ArrowRight: () => skip(10) }[k]; if (!run) return;
    e.preventDefault(); e.stopImmediatePropagation(); run();
  }, true);

  P = {
    _dragT: 0, phone: true,
    // a video starts: its names, the one after it, and what stands under it (the episodes, or what a film is about)
    open({ title, sub, next, more = {} }) {
      const fresh = !has; has = true; stopCount(); nextUp = next || null; info = more; closeOver(true); ratio = video.videoWidth && !fresh ? ratio : 16 / 9;
      season = list().find((x) => x.now)?.s ?? info.seasons?.[0] ?? 0;
      all('.ip-t').forEach((x) => { x.textContent = title || ''; }); all('.ip-s').forEach((x) => { x.textContent = sub || ''; });
      all('.ip-nb').forEach((b) => { b.hidden = !nextUp; }); q('.ip-eb').hidden = list().length < 2;
      video.controls = false; card.classList.add('pl-on'); document.body.classList.add('theatre'); wait(false); if (!video.paused && video.readyState < 3) wait(true);
      words(); moreBtn(); shape(); drawList(true); paint(); state();
      if (fresh && !calm.matches && !lying()) card.animate([{ transform: 'translateY(56px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: ease });
    },
    // the episode ended: count down to the next one. false = there is none, lair.js carries on as before
    ended() {
      if (!has || !nextUp) return false;
      closeOver(true); let n = 8; const num = q('.ip-after-k b'); num.textContent = n; q('.ip-after-t').textContent = nextUp.label || ''; q('.ip-after').hidden = false; card.classList.add('ip-count'); show();
      clearInterval(countT); countT = setInterval(() => { num.textContent = Math.max(0, --n); if (n <= 0) act.next(); }, 1000);
      return true;
    },
    close() {
      has = false; want = false; cutOff = false; black(false); wait(false); stopCount(); closeOver(true); clearTimeout(hideT); clearTimeout(tapT); q('.ip-note').classList.remove('on');
      try { if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode('inline'); } catch { /* not this browser */ }
      card.classList.remove('pl-on', 'ip-show', 'ip-paused', 'ip-drag', 'ip-up', 'ip-wide', 'ip-turn', 'ip-fill', 'ip-two'); card.style.transform = ''; document.body.classList.remove('theatre');
      ui.querySelector('.ip-list').innerHTML = '';
    },
    line(gone) { cutOff = gone; wait(gone); if (gone) show(); },
    lounge(x) { lounge = x; moreBtn(); }, ear(x) { q('[data-a="more"]').classList.toggle('on', x); }, canEar(x) { ear = x; moreBtn(); },
    voices(x) { card.classList.toggle('ip-two', x); words(); redraw?.(); },
    quality(label) { const short = String(label).split(' · ')[0]; all('[data-a="quality"] span').forEach((x) => setText(x, short === 'Auto' || short === 'Original' ? 'Quality' : short)); },
    subs() { redraw?.(); }, hold() {},
    strip(s) { strip = s && s.n ? s : null; tipPic.hidden = !strip; q('.ip-tip').classList.toggle('pic', !!strip); tipPic.style.backgroundImage = strip ? `url("${strip.url}")` : ''; tipSize(); },
    menu(title, acts) { cols(() => [{ title, acts }], false); return true; }, // an option list of lair.js, over the film
    talk(get) { cols(get, true); }, // language and subtitles side by side
    note(text) { if (!has || !want) return false; const n = q('.ip-note'); n.textContent = text; n.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => n.classList.remove('on'), 3200); return true; }, // a message, readable while the player lies on its side
    ratio(r) { if (has && r > 0.2 && r < 5 && video.readyState < 1) { ratio = r; shape(); } }, // from the film's picture, before the film itself says it
    get on() { return has; },
  };
  return P;
}
