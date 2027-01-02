// The time line of both players, moved finely (2 Jan 2027): the further the finger is from the line, above or below it, the
// slower the film moves along under it. Back on the line the knob comes back under the finger by itself, without a jump.
// Places are parts of the line, 0 to 1. Fingers and the Pencil only; a mouse is exact as it is.
const STEPS = [[44, 1, ''], [95, 0.5, 'Half speed'], [150, 0.25, 'Quarter speed'], [Infinity, 0.1, 'Fine']];
const cut = (f) => Math.max(0, Math.min(1, f));

// how high the picture over the line goes with a finger that is above the line: just over it, from a little way up on, without a jump
export const above = (up, room) => Math.round(Math.max(0, Math.min(room, up - 6, (up - 22) * 1.6)));

export function fineLine() {
  let off = 0; let last = 0; let word = ''; // off: how far the film is from the finger
  return {
    start(raw) { off = 0; last = raw; word = ''; return cut(raw); },
    // raw: the finger's place along the line. away: how far it is from the line, px. len: the line's length, px
    move(raw, away, len) {
      const [, k, w] = STEPS.find(([to]) => Math.abs(away) < to); const d = raw - last; last = raw; word = w;
      if (k < 1) off += d * (k - 1); else off *= Math.max(0, 1 - (Math.abs(d) * len) / 55);
      const f = cut(raw + off); off = f - raw; return f;
    },
    get word() { return word; },
  };
}
