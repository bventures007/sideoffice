// The heart-monitor beat the Pulse draws, shared by the desk and the drawn office on the public pages.

/**
 * One beat as a heart monitor draws it, in pixels, so its shape holds whatever the width: a small rise, a sharp tall
 * spike with a dip on each side, a low wave after. `BEAT.w` wide, its line at `BEAT.base` in a box `BEAT.h` high;
 * the spike rises with what the beat holds. Beats closer than `BEAT.merge` of the width become one, taller.
 */
export const BEAT = { w: 28, h: 40, base: 30, merge: 0.025 };

export function beatPath(n: number) {
  const b = BEAT.base, R = Math.min(b - 4, 10 + 6 * Math.log2(n));
  return `M0 ${b} L2 ${b} Q4 ${b - 4} 6 ${b} L11 ${b} L12.4 ${b + 3} L14 ${b - R} L15.8 ${b + R * 0.3} L17.6 ${b} L20 ${b} Q23.5 ${b - 6} 27 ${b} L28 ${b}`;
}

/** A lane's beats where they stand (0..1), those too close for a shape of their own taken together. */
export function beatsAt(beats: { x: number; n: number }[]) {
  const out: { x: number; n: number }[] = [];
  for (const b of [...beats].sort((a, c) => a.x - c.x)) {
    const last = out.at(-1);
    if (last && b.x - last.x < BEAT.merge) last.n += b.n;
    else out.push({ ...b });
  }
  return out;
}
