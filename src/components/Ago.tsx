"use client";

import { useEffect, useState } from "react";

/**
 * How long ago something happened, counted up every second while the page is open, so a founder sees that
 * time passes and whether anything moved. Texts come as plain templates with {n}.
 */
export function Ago({ at, seconds, minutes, hours }: { at: string; seconds: string; minutes: string; hours: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);
  // Before the first tick on the client, nothing: the server's clock and the browser's need not agree.
  if (now === null) return null;
  const s = Math.max(0, Math.round((now - new Date(at).getTime()) / 1000));
  const text = s < 120 ? seconds.replace("{n}", String(s)) : s < 7200 ? minutes.replace("{n}", String(Math.floor(s / 60))) : hours.replace("{n}", String(Math.floor(s / 3600)));
  return <span className="tabular-nums">{text}</span>;
}
