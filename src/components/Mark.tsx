/**
 * The logo mark, "the pulse": a rounded square, the office, with a heartbeat line through it, the work going on inside.
 * SideOffice is where you see your company breathe. The square is `--mark-tile`, dark in both themes
 * (as `currentColor` it became a bright block in dark mode); the line is the wordmark's green
 * (`--mark`). The public website and phone use the cutout pulse from icon.svg.
 */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden className="shrink-0">
      <rect x="3" y="3" width="42" height="42" rx="11" fill="var(--mark-tile)" />
      <polyline points="10,24 18,24 21.5,16 26.5,32 30,24 38,24" stroke="var(--mark)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
