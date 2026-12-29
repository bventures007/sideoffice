"use client";

import { useEffect, useRef } from "react";
import { Plus, X } from "lucide-react";

/**
 * The one way to add something: a button at the top right of a page that opens a dialog.
 * The dialog closes when a form inside it reports success (ActionForm does, unless told to stay).
 */
export function NewDialog({ label, title, close, wide, quiet, tile, trigger, openOn, children }: { label: string; title?: string; close: string; wide?: boolean; /** A small button for a place inside a page, where the page's own "New" would be too loud. */ quiet?: boolean; /** The button as an empty tile at the end of a row of tiles: "slim" shows only the plus. */ tile?: "full" | "slim"; /** Something of the page itself that opens the dialog (a name to tap for its card): its content and classes. */ trigger?: { content: React.ReactNode; className: string }; /** Opens at once when the page is reached with this hash (a link to "/desk#status"). */ openOn?: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    const done = () => d?.close();
    d?.addEventListener("action-success", done);
    return () => d?.removeEventListener("action-success", done);
  }, []);
  useEffect(() => {
    if (openOn && window.location.hash === `#${openOn}` && !dialog.current?.open) dialog.current?.showModal();
  }, [openOn]);

  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={tile === "slim" ? label : undefined}
        className={trigger ? trigger.className : tile ? `flex h-full min-h-16 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-xs text-mute hover:border-mute hover:text-ink ${tile === "slim" ? "px-2.5" : "px-3"}` : quiet ? "btn shrink-0 px-2.5 py-1 text-xs" : "btn-primary shrink-0"}
        onClick={() => dialog.current?.showModal()}
      >
        {trigger ? trigger.content : <><Plus size={quiet || tile ? 14 : 15} aria-hidden /> {tile === "slim" ? null : label}</>}
      </button>
      <dialog
        ref={dialog}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className={`m-auto max-h-[88vh] w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/50 ${wide ? "max-w-3xl" : "max-w-xl"}`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-panel px-5 py-3">
          <h2 className="text-base font-medium">{title ?? label}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={close} title={close} className="cursor-pointer rounded-md p-1 text-mute hover:text-ink">
            <X size={17} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </dialog>
    </>
  );
}
