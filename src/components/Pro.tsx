"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { managePro, payPro, requestPro } from "@/app/(app)/actions";
import { proReasonOf, type ProReason } from "@/core/plans";
import { demoNotice, toast } from "./ActionForm";
import { Consent } from "./Consent";
import { openPro } from "./pro-open";

export type ProData = {
  /** When Pro was asked for, in words; null while it was not. */
  requested: string | null;
  /** Pro is paid here: the button leads to the payment page. Otherwise it sends a request. */
  pay: boolean;
  /** On trial already: the window is about keeping Pro. */
  trial: boolean;
  t: {
    price: string; priceNote: string; activate: string; /** What the person confirms with the order. */ consent: string; close: string; now: string; then: string; gets: readonly string[]; getsTitle: string; how: string; lost: string;
    sentTitle: string; sent: string; reasons: Record<ProReason, { title: string; now: string; then: string }>;
  };
};

/**
 * The one window for Pro, whatever led to it: what stands in the way right now, what Pro changes about it, what it costs
 * and the button that leads to paying for it (or asks for it, where nothing can be paid online). It stands once in the layout, and only for someone who can take Pro; `openPro`,
 * `ProButton`, a refused form and an address ending in `#pro-<reason>` open it.
 */
export function ProDialog({ requested, pay, trial, t }: ProData) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ProReason>("settings");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    const show = (value: unknown) => {
      if (!proReasonOf(value)) return;
      setReason(value as ProReason);
      setAgreed(false);
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    const onOpen = (e: Event) => show((e as CustomEvent).detail);
    const onHash = () => {
      const m = /^#pro-([a-z]+)$/.exec(window.location.hash);
      if (!m) return;
      // Gone from the address at once (null, so Next takes the new address over), so a reload does not open it again.
      history.replaceState(null, "", window.location.pathname + window.location.search);
      const r = proReasonOf(m[1]);
      if (r) openPro(r);
    };
    window.addEventListener("pro", onOpen);
    // After the router has taken over the address, or it would put the old one back at the next refresh.
    const first = setTimeout(onHash, 0);
    window.addEventListener("hashchange", onHash);
    return () => {
      clearTimeout(first);
      window.removeEventListener("pro", onOpen);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const demo = demoNotice();
    if (demo) return toast(demo, "error");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("why", reason);
      if (pay) {
        if (agreed) form.set("agreed", "on");
        const page = await payPro(form);
        if ("error" in page) toast(page.error, "error");
        else window.location.assign(page.url);
        return;
      }
      const result = await requestPro(form);
      if (result?.error) toast(result.error, "error");
      else setSent(true);
    } finally {
      setBusy(false);
    }
  }

  const r = t.reasons[reason];
  const asked = sent || Boolean(requested);
  return (
    <dialog
      ref={dialog}
      data-pro={trial ? "trial" : "free"}
      aria-labelledby="pro-title"
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto max-h-[88vh] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-xl border border-line bg-panel p-0 text-left text-sm font-normal text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 id="pro-title" className="text-lg font-medium">{r.title}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={t.close} title={t.close} className="-mr-1 cursor-pointer rounded-md p-1 text-mute hover:text-ink"><X size={17} /></button>
        </div>
        <dl className="flex flex-col gap-3 rounded-lg border border-line bg-bg p-4">
          <div><dt className="text-xs text-mute">{t.now}</dt><dd className="mt-0.5">{r.now}</dd></div>
          <div><dt className="text-xs text-mute">{t.then}</dt><dd className="mt-0.5 font-medium">{r.then}</dd></div>
        </dl>
        <div>
          <p className="text-xs text-mute">{t.getsTitle}</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {t.gets.map((g) => <li key={g} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden /> {g}</li>)}
          </ul>
        </div>
        {asked ? (
          <div role="status" className="rounded-lg border border-accent p-4">
            <p className="font-medium">{sent || !requested ? t.sentTitle : requested}</p>
            <p className="mt-1 text-mute">{t.sent}</p>
          </div>
        ) : (
          <form onSubmit={ask} className="flex flex-col gap-3">
            <p><span className="block font-medium">{t.price}</span><span className="text-xs text-mute">{t.priceNote}</span></p>
            {pay && <Consent text={t.consent} checked={agreed} onChange={setAgreed} />}
            <button disabled={busy} aria-busy={busy} className="btn-primary justify-center">{t.activate}</button>
            <p className="text-xs text-mute">{t.how}</p>
          </form>
        )}
        <p className="text-xs text-mute">{t.lost}</p>
      </div>
    </dialog>
  );
}

/** Opens the payment provider's portal: how one pays, the invoices, ending the subscription. */
export function ManagePro({ children }: { children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const page = await managePro();
      if ("error" in page) toast(page.error, "error");
      else window.location.assign(page.url);
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" onClick={go} disabled={busy} aria-busy={busy} className="btn">{children}</button>;
}

/** Opens the window for Pro with what led here. Rendered only where Pro can be taken (`proHere`). */
export function ProButton({ reason, className = "btn", children }: { reason: ProReason; className?: string; children: React.ReactNode }) {
  return <button type="button" aria-haspopup="dialog" className={className} onClick={() => openPro(reason)}>{children}</button>;
}
