"use client";

import { useState } from "react";
import type { ActionResult } from "@/app/(app)/actions";
import type { ProReason } from "@/core/plans";
import { openPro } from "./pro-open";

/** A button on a toast, such as "Undo"; the toast stays longer with one and goes when it is pressed. */
export type ToastAction = { label: string; run: () => void };

export function toast(text: string, kind: "ok" | "error" = "ok", action?: ToastAction) {
  window.dispatchEvent(new CustomEvent("toast", { detail: { text, kind, action } }));
}

/** A refusal, shown: a limit of the package opens the window for Pro where there is one, everything else is a toast. */
export function refused({ error, pro }: { error: string; pro?: ProReason }) {
  if (!pro || !openPro(pro)) toast(error, "error");
}

/** In the demo company nothing can be changed: the message to show instead of sending, or null outside the demo. */
export const demoNotice = () => document.querySelector("[data-demo]")?.getAttribute("data-demo") ?? null;

type Props = Omit<React.ComponentProps<"form">, "action"> & {
  action: (form: FormData) => Promise<ActionResult>;
  /** Shown as a toast when the action succeeds. */
  success?: string;
  /** Clear the fields after a successful save. */
  reset?: boolean;
  /** Inside a dialog: keep it open after success (for adding several things in a row). */
  stay?: boolean;
};

/** A form that tells the human what happened: busy while saving, a toast on success, the reason on failure. */
export function ActionForm({ action, success, reset, stay, children, ...rest }: Props) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      {...rest}
      aria-busy={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        // Forms beside the page (an aside) belong to the person, not to the company they look at, and go through.
        const demo = form.closest("aside") ? null : demoNotice();
        if (demo) return toast(demo, "error");
        // The pressed button's name and value belong to the submission (approve vs. decline, which KPI to add).
        const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
        setBusy(true);
        try {
          const result = await action(data);
          if (result?.error) refused(result);
          else {
            if (success) toast(success);
            if (reset) form.reset();
            // A surrounding dialog listens for this and closes.
            if (!stay) form.dispatchEvent(new CustomEvent("action-success", { bubbles: true }));
          }
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
    </form>
  );
}
