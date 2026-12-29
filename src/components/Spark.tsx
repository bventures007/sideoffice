/** The trend at a glance, small enough for a list line or a tile. The full chart is behind a click. */
export function Spark({ values, className = "h-6 w-24" }: { values: number[]; className?: string }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 96).toFixed(1)},${(22 - ((v - min) / span) * 20).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 96 24" preserveAspectRatio="none" className={className} aria-hidden>
      <polyline points={points} fill="none" stroke="var(--color-accent)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
