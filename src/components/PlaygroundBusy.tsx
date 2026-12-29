"use client";

import { createPortal, useFormStatus } from "react-dom";

/**
 * Placed inside a form that enters, rebuilds, removes or leaves the sandbox. Building one takes seconds, so while
 * the form is sent the whole screen says what is happening instead of the page seeming to do nothing.
 * `texts` holds one sentence per value of the pressed button (`do`).
 */
export function PlaygroundBusy({ texts }: { texts: Record<string, string> }) {
  const { pending, data } = useFormStatus();
  // Pending is only ever true in the browser, after a submit, so document.body is there.
  if (!pending) return null;
  const what = String(data?.get("do") ?? "");
  // A modal dialog lies above everything else on the page, whatever its layer: inside one, the notice goes into it.
  const host = document.querySelector<HTMLDialogElement>("dialog[open]") ?? document.body;
  return createPortal(
    <div role="status" aria-live="polite" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-bg/85 backdrop-blur-sm">
      <span className="size-10 animate-spin rounded-full border-4 border-line border-t-accent" />
      <p className="max-w-xs text-center text-sm text-ink">{texts[what] ?? texts.enter}</p>
    </div>,
    host,
  );
}
