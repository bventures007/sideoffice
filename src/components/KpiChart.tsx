"use client";

import { useState } from "react";

type Point = { at: string; value: number };

const W = 320;
const H = 96;
const DAY = 86_400_000;

/** A step of 1, 2 or 5 times a power of ten that cuts the span into about `count` parts. */
function niceStep(span: number, count: number) {
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}

/** Value ticks on round numbers; the axis runs from the first to the last, so every value lies inside. */
function valueTicks(min: number, max: number) {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const step = niceStep(max - min, 3);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

/** Time ticks on whole hours, days, weeks or months (at most six); just the one moment when there is only one. */
function timeTicks(t0: number, t1: number) {
  const span = t1 - t0;
  if (!span) return [t0];
  const HOUR = DAY / 24;
  const steps = [HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 28 * DAY, 91 * DAY, 182 * DAY, 364 * DAY];
  const step = steps.find((s) => span / s <= 5) ?? span / 4;
  const first = Math.ceil(t0 / step) * step;
  const ticks: number[] = [];
  for (let t = first; t <= t1; t += step) ticks.push(t);
  return ticks;
}

/** Trend of a single KPI with target line, value axis (with unit) and time axis. One series, so no legend; the card title names it. */
export function KpiChart({ points, target, unit, label, locale }: { points: Point[]; target: number | null; unit: string; label: string; locale: string }) {
  const fmtDate = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const fmtNum = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const fmtTick = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const [hover, setHover] = useState<number | null>(null);

  const times = points.map((p) => new Date(p.at).getTime());
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const tSpan = t1 - t0;
  const values = points.map((p) => p.value).concat(target ?? []);
  const yTicks = valueTicks(Math.min(...values), Math.max(...values));
  const min = yTicks[0];
  const span = yTicks[yTicks.length - 1] - min;
  // Time, not position in the list: values recorded at uneven intervals stand where they belong on the axis.
  const x = (i: number) => (tSpan ? ((times[i] - t0) / tSpan) * W : W / 2);
  const y = (v: number) => (1 - (v - min) / span) * H;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const h = hover === null ? null : points[hover];

  // Time ticks: the first and last day and evenly spaced ones between; hours when it all lies within two days.
  const fmtAxis = new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Berlin",
    ...(tSpan <= 2 * DAY ? { hour: "2-digit", minute: "2-digit" } : tSpan > 400 * DAY ? { month: "2-digit", year: "2-digit" } : { day: "2-digit", month: "2-digit" }),
  });
  const xTicks = timeTicks(t0, t1);
  // A label at the very edge is aligned inwards so it does not stick out of the chart.
  const edge = (t: number) => (!tSpan ? 0 : (t - t0) / tSpan < 0.06 ? -1 : (t - t0) / tSpan > 0.94 ? 1 : 0);
  const tickLabel = (v: number) => `${fmtTick.format(v)}${unit ? ` ${unit}` : ""}`;

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const rel = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - rel) < Math.abs(x(best) - rel)) best = i;
    });
    setHover(best);
  }

  return (
    <div className="flex gap-2 text-[11px] leading-none text-mute tabular-nums">
      {/* Value axis: the hidden copy gives the column the width of its longest label. */}
      <div className="relative shrink-0 pt-7 text-right">
        <div className="invisible h-0 overflow-hidden" aria-hidden>
          {yTicks.map((v) => <div key={v}>{tickLabel(v)}</div>)}
        </div>
        <div className="relative h-24" aria-hidden>
          {yTicks.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(y(v) / H) * 100}%` }}>
              {tickLabel(v)}
            </span>
          ))}
        </div>
      </div>
      <div className="relative min-w-0 flex-1 pt-7">
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-24 w-full touch-none overflow-visible"
            preserveAspectRatio="none"
            role="img"
            aria-label={label}
            onPointerMove={move}
            onPointerLeave={() => setHover(null)}
          >
            {yTicks.map((v) => (
              <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            <line x1={0} x2={0} y1={0} y2={H} stroke="var(--color-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            {target !== null && (
              <line x1={0} x2={W} y1={y(target)} y2={y(target)} stroke="var(--color-mute)" strokeWidth={1} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
            )}
            <path d={path} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="var(--color-mute)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {/* Dots as HTML so they stay round when the SVG is stretched */}
          {(h ? [hover!] : [points.length - 1]).map((i) => (
            <span
              key={i}
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-panel"
              style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(points[i].value) / H) * 100}%` }}
            />
          ))}
        </div>
        {/* Time axis */}
        <div className="relative mt-1.5 h-3" aria-hidden>
          {xTicks.map((t) => (
            <span
              key={t}
              className={`absolute whitespace-nowrap ${edge(t) < 0 ? "" : edge(t) > 0 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: `${tSpan ? ((t - t0) / tSpan) * 100 : 50}%` }}
            >
              {fmtAxis.format(new Date(t))}
            </span>
          ))}
        </div>
        {h && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-bg px-2 py-1 text-xs"
            style={{ left: `${Math.min(85, Math.max(15, (x(hover!) / W) * 100))}%` }}
          >
            <span className="text-ink">{fmtNum.format(h.value)} {unit}</span>
            <span className="ml-2 text-mute">{fmtDate.format(new Date(h.at))}</span>
          </div>
        )}
      </div>
    </div>
  );
}
