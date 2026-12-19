// The room's opening (Dec 2026, his ask: "some sort of opening animation" for the grid each time the Horizon homepage or
// The Lair opens). A thin light shoots out along the horizon from the middle, then the floor and the ceiling unfold out of
// it. Only stretching and fading, which the graphics chip does by itself, so it costs next to nothing and never holds up
// the page; about 1.3 seconds, once per page load. Skipped when the device asks for less motion.
// Used by js/glass.js (the gliding room) and js/horizon-fx.js (the still grid with the bubble).
export function openRoom({ els, hy, night, z = -1 }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !els.length) return;
  const rgb = document.documentElement.hasAttribute('data-velvet') ? (night ? '150,140,190' : '70,62,110') : night ? '64,176,240' : '27,86,166';
  const beam = document.createElement('div');
  beam.setAttribute('aria-hidden', 'true');
  beam.style.cssText = `position:fixed;left:0;width:100%;top:${hy - 1}px;height:2px;pointer-events:none;z-index:${z};`
    + `background:linear-gradient(90deg,rgba(${rgb},0),rgba(${rgb},.95) 30%,${night ? '#e8f6ff' : `rgb(${rgb})`} 50%,rgba(${rgb},.95) 70%,rgba(${rgb},0));`
    + `box-shadow:0 0 14px 2px rgba(${rgb},${night ? 0.55 : 0.3})`;
  document.body.append(beam);
  beam.animate([
    { transform: 'scaleX(0)', opacity: 1 },
    { transform: 'scaleX(1)', opacity: 1, offset: 0.35 },
    { transform: 'scaleX(1)', opacity: 0 },
  ], { duration: 1300, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.then(() => beam.remove(), () => beam.remove());
  for (const el of els) {
    el.animate([
      { transform: 'scaleY(.02)', opacity: 0, transformOrigin: `50% ${hy}px` },
      { transform: 'scaleY(.02)', opacity: 0.6, transformOrigin: `50% ${hy}px`, offset: 0.2 },
      { transform: 'scaleY(1)', opacity: 1, transformOrigin: `50% ${hy}px` },
    ], { duration: 1300, delay: 120, easing: 'cubic-bezier(.22,.9,.24,1)', fill: 'backwards' });
  }
}
