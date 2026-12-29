"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** How far a finger must travel sideways, in pixels, and how much more sideways than up or down, to count as a swipe. */
const SWIPE = { distance: 60, ratio: 1.5, wheel: 120, wheelPauseMs: 400 };

/**
 * Something that already uses a sideways gesture keeps it: a part that is dragged (touch-action none), a text field,
 * or a part that can still scroll sideways in that direction.
 */
function claimed(target: EventTarget | null, dx: number, root: HTMLElement) {
  for (let el = target instanceof Element ? target : null; el && el !== root.parentElement; el = el.parentElement) {
    if (el.matches("input, textarea, select, [contenteditable=true], dialog")) return true;
    const style = getComputedStyle(el);
    if (style.touchAction === "none") return true;
    if ((style.overflowX === "auto" || style.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) {
      // A swipe to the left shows what is to the right: it belongs to the part while that part can still go there.
      const canGo = dx < 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0;
      if (canGo) return true;
    }
  }
  return false;
}

/**
 * Moves through time with a sideways swipe, as a calendar on a phone or tablet does: to the left shows the next period,
 * to the right the one before. A finger on a touch screen, or two fingers on a trackpad. The arrows stay; this is the
 * same step by hand.
 */
export function Swipe({ prev, next, children }: { prev: string; next: string; children: React.ReactNode }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let start: { x: number; y: number; target: EventTarget | null } | null = null;
    const go = (dx: number) => router.push(dx < 0 ? next : prev, { scroll: false });

    const onStart = (e: TouchEvent) => {
      start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, target: e.target } : null;
    };
    // Someone else took the gesture: an entry of the calendar is lifted and follows the finger.
    const onMove = (e: TouchEvent) => { if (e.defaultPrevented) start = null; };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const from = start.target;
      start = null;
      if (Math.abs(dx) < SWIPE.distance || Math.abs(dx) < Math.abs(dy) * SWIPE.ratio) return;
      if (claimed(from, dx, el)) return;
      go(dx);
    };

    // A trackpad sends a sideways swipe as wheel events: summed while they come, one step per gesture.
    let sum = 0;
    let quietUntil = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * SWIPE.ratio) return;
      if (claimed(e.target, -e.deltaX, el)) return;
      // The browser's own back and forward on a sideways swipe is kept out of the calendar.
      e.preventDefault();
      clearTimeout(timer);
      timer = setTimeout(() => (sum = 0), SWIPE.wheelPauseMs);
      if (Date.now() < quietUntil) return;
      sum += e.deltaX;
      if (Math.abs(sum) < SWIPE.wheel) return;
      quietUntil = Date.now() + SWIPE.wheelPauseMs * 2;
      go(-sum);
      sum = 0;
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [router, prev, next]);

  return <div ref={root} className="overscroll-x-none">{children}</div>;
}
