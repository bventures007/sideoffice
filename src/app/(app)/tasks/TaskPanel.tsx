"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

/** One opened task beside the board: a dialog on the right edge, the whole screen on a phone. Closing it leads back to the board (`back`). */
export function TaskPanel({ title, close, back, children }: { title: string; close: string; back: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => {
    const d = dialog.current;
    if (!d?.open) d?.showModal();
    // A form that went through closes it, as in every dialog: its toast would lie under it.
    const done = () => d?.close();
    d?.addEventListener("action-success", done);
    return () => d?.removeEventListener("action-success", done);
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={(e) => e.target === dialog.current && router.push(back, { scroll: false })}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="ml-auto mr-0 my-0 h-dvh max-h-none w-full max-w-none overflow-y-auto border-l border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/30 sm:max-w-lg"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-panel px-5 py-3">
        <h2 className="min-w-0 break-words text-base font-medium">{title}</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label={close} title={close} className="shrink-0 cursor-pointer rounded-md p-1 text-mute hover:text-ink">
          <X size={17} />
        </button>
      </div>
      <div className="p-5 text-sm">{children}</div>
    </dialog>
  );
}
