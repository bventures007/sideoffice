"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert } from "lucide-react";
import type { ToastAction } from "./ActionForm";

type Toast = { id: number; text: string; kind: "ok" | "error"; action?: ToastAction };

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    let next = 1;
    const onToast = (e: Event) => {
      const t = { id: next++, ...(e as CustomEvent<Omit<Toast, "id">>).detail };
      setToasts((list) => [...list.slice(-2), t]);
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== t.id)), t.action ? 10000 : t.kind === "error" ? 7000 : 3500);
    };
    window.addEventListener("toast", onToast);
    return () => window.removeEventListener("toast", onToast);
  }, []);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 max-sm:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <p key={t.id} className="toast pointer-events-auto flex max-w-md items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-2.5 text-sm shadow-xl">
          {t.kind === "error" ? <CircleAlert size={16} className="shrink-0 text-danger" /> : <Check size={16} className="shrink-0 text-accent" />}
          {t.text}
          {t.action && <button type="button" onClick={() => { setToasts((list) => list.filter((x) => x.id !== t.id)); t.action!.run(); }} className="-my-1 ml-1 shrink-0 cursor-pointer rounded-md px-2 py-1 font-medium text-accent hover:underline">{t.action.label}</button>}
        </p>
      ))}
    </div>
  );
}
