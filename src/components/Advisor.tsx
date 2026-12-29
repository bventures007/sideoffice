"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, Check, Compass, History, ListChecks, Plus, X } from "lucide-react";
import type { DocView } from "@/docs";
import { DocBody, type DocLabels } from "./DocBody";
import { advisorAsk, advisorCoach, advisorDecide, advisorOpenChat, advisorReportProblem, type ActionResult } from "@/app/(app)/actions";
import { demoNotice, toast } from "./ActionForm";
import { ChatField, type VoiceTexts } from "./Voice";

export type AdvisorTexts = {
  open: string; title: string; lead: string; close: string; fresh: string; placeholder: string; send: string; thinking: string;
  checkPrompt: string; checkLabel: string; empty: string; counted: string; nothing: string; proposal: string; run: string; decline: string;
  ran: string; failed: string; notRun: string; looked: string; voice: VoiceTexts;
  /** The journey coach: its title in the panel and the first thing the founder says to it. */
  coachTitle: string; coachStart: string; coachPlaceholder: string;
  /** Reporting a problem with the conversation: `{code}` in `reported` and `code` is its short code. */
  report: string; reportNote: string; reportSend: string; reportCancel: string; reported: string; code: string;
  /** The list of earlier conversations. */
  history: string; historyEmpty: string; historyCoach: string; historyCurrent: string;
  /** The guide to the page one is on, inside the panel: its button, the way back, and the labels of the page itself. */
  guide: string; guideBack: string; docs: DocLabels & { full: string; all: string };
  /** The answers to tap under a question, and the hint on the first one. */
  suggestions: string; suggestTab: string;
  /** What a proposed change's arguments are called, where the founder should read them in words. */
  argNames: Record<string, string>;
  /** The areas it looks into, by the names the navigation gives them. */
  areas: Record<string, string>;
};

/** A text the advisor wrote, split into paragraphs and lists; `**…**` is bold. Nothing else is read as markup. */
function Answer({ text }: { text: string }) {
  type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };
  const blocks: Block[] = [];
  let current = null as Block | null;
  // An empty line ends a paragraph; between items of a list it only spaces them, so a list goes on across it.
  let gap = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) {
      if (current?.kind === "p") current = null;
      gap = true;
      continue;
    }
    const after = gap;
    gap = false;
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      if (current?.kind !== kind) blocks.push((current = { kind, items: [] }));
      current.items.push((bullet ?? numbered)![1]);
    } else if (current && current.kind !== "p" && !after) current.items[current.items.length - 1] += ` ${line}`;
    else {
      if (current?.kind !== "p") current = null;
      if (!current) blocks.push((current = { kind: "p", lines: [] }));
      current.lines.push(heading ? `**${heading[1]}**` : line);
    }
  }
  const inline = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : part));
  return (
    <div className="space-y-3 leading-relaxed">
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>{inline(b.lines.join(" "))}</p>
        ) : b.kind === "ul" ? (
          <ul key={i} className="list-disc space-y-2 pl-5 marker:text-mute">{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>
        ) : (
          <ol key={i} className="list-decimal space-y-2 pl-5 marker:text-mute">{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ol>
        ),
      )}
    </div>
  );
}

type Entry =
  | { kind: "human"; text: string }
  | { kind: "advisor"; text: string; suggest?: string[] }
  | { kind: "looked"; tools: string[] }
  | { kind: "change"; id: string; tool: string; args: [string, string][]; state: "pending" | "done" | "failed" | "not_run" };

export type AdvisorData = {
  available: boolean;
  /** Why it cannot be asked right now (switched off, or today's allowance used), or null. */
  blocked: string | null;
  chatId: string | null;
  /** The conversation's short code, shown only where something went wrong or was reported. */
  code: string | null;
  /** Earlier conversations, newest first, to open again: what was asked first, and when. */
  history: { id: string; title: string; when: string; coach: boolean }[];
  /** The conversation is a coach's. */
  coach: boolean;
  /** That coach's name, for the panel's title. */
  coachTitle?: string;
  entries: Entry[];
  usage: string;
  /** What the thorough check is and how many are left today (its button's hint), or null when none is left. */
  check: string | null;
  findings: { text: string; href: string }[];
};

const COOKIE = "advisor";

/**
 * The advisor beside every page: a button at the top right opens a panel that stays while the human moves
 * through the app. What it shows is loaded on the server only while it is open (a cookie says so).
 */
export function Advisor({ t, data, initialOpen, pages }: { t: AdvisorTexts; data: AdvisorData | null; initialOpen: boolean; /** App path (first segment) to its documentation page. */ pages: Record<string, string> }) {
  const [open, setOpen] = useState(initialOpen);
  // "New conversation" holds until an answer to another conversation than the one open then arrives.
  const [freshFrom, setFreshFrom] = useState<string | null | undefined>(undefined);
  const router = useRouter();
  const page = usePathname();
  const scroller = useRef<HTMLDivElement>(null);
  const fresh = freshFrom !== undefined && freshFrom === (data?.chatId ?? null);
  const entries = fresh ? [] : (data?.entries ?? []);
  // While the advisor works: what the human just sent, shown at once as their message, with dots below it.
  const [waiting, setWaiting] = useState<{ text: string | null } | null>(null);
  const [reporting, setReporting] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  // The guide to the page one is on: read in the panel, without a model, so help is there even when the advisor rests.
  const guideKey = pages[`/${page.split("/")[1] ?? ""}`];
  const [reading, setReading] = useState(false);
  const [doc, setDoc] = useState<DocView | null>(null);
  async function openGuide() {
    setBrowsing(false);
    setReading(true);
    if (!guideKey || doc?.key === guideKey) return;
    setDoc(null);
    const res = await fetch(`/api/docs/${guideKey}`);
    if (res.ok) setDoc(await res.json());
  }

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [entries.length, open, waiting]);

  /**
   * Sends a form the way a chat does: the message appears and the field is empty at once, the dots show that
   * the advisor works, and on a refusal the text comes back into the field with the reason as a toast.
   */
  async function send(e: FormEvent<HTMLFormElement>, action: (form: FormData) => Promise<ActionResult>, shown: (form: FormData) => string | null) {
    e.preventDefault();
    if (waiting) return;
    const demo = demoNotice();
    if (demo) return toast(demo, "error");
    const form = e.currentTarget;
    const body = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
    const field = form.querySelector("textarea");
    const typed = field?.value ?? "";
    if (field && !typed.trim()) return;
    if (field) {
      field.value = "";
      field.style.height = "";
    }
    setWaiting({ text: shown(body) });
    try {
      const result = await action(body);
      if (result?.error) {
        toast(result.error, "error");
        if (field) field.value = typed;
      }
    } finally {
      setWaiting(null);
    }
  }

  function toggle(next: boolean) {
    setOpen(next);
    document.cookie = `${COOKIE}=${next ? "1" : ""}; path=/; max-age=${next ? 60 * 60 * 24 * 30 : 0}; samesite=lax`;
    if (next && !data) router.refresh();
  }

  // A page asks for a coach (the journey's, the team's or the plan's): the panel opens and the coach begins.
  useEffect(() => {
    const begin = async (ev: Event) => {
      const detail = (ev as CustomEvent<{ text?: string; purpose?: "growth" | "team" | "plan" } | undefined>).detail;
      const said = detail?.text || t.coachStart;
      setOpen(true);
      document.cookie = `${COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
      const demo = demoNotice();
      if (demo) return toast(demo, "error");
      const body = new FormData();
      body.set("text", said);
      if (detail?.purpose) body.set("purpose", detail.purpose);
      setFreshFrom(undefined);
      setBrowsing(false);
      setReading(false);
      setWaiting({ text: said });
      try {
        const result = await advisorCoach(body);
        if (result?.error) toast(result.error, "error");
      } finally {
        setWaiting(null);
        router.refresh();
      }
    };
    window.addEventListener("advisor:coach", begin);
    return () => window.removeEventListener("advisor:coach", begin);
  }, [t.coachStart, router]);

  const pending = entries.some((e) => e.kind === "change" && e.state === "pending");
  // Answers to tap under the advisor's last question: a click sends one, Tab puts the first into the field.
  const lastEntry = entries.at(-1);
  const suggestions = !waiting && !pending && !reading && !browsing && lastEntry?.kind === "advisor" ? (lastEntry.suggest ?? []) : [];
  const answerForm = useRef<HTMLFormElement>(null);
  function pick(text: string) {
    const form = answerForm.current;
    const field = form?.querySelector("textarea");
    if (!form || !field) return;
    field.value = text;
    form.requestSubmit();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => toggle(!open)}
        aria-expanded={open}
        title={t.open}
        aria-label={t.open}
        className={`fixed right-3 top-2 z-10 cursor-pointer rounded-full p-1.5 ${open ? "bg-panel text-accent" : "text-mute hover:bg-panel hover:text-ink"}`}
      >
        <Compass size={18} />
      </button>
      {open && (
        <aside aria-label={t.title} className="fixed inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-l border-line bg-panel text-ink shadow-xl">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h2 className="flex items-center gap-2 font-medium"><Compass size={18} className="text-accent" />{data?.coach && !fresh ? (data.coachTitle ?? t.coachTitle) : t.title}</h2>
            <div className="flex items-center gap-1">
              {guideKey && <button type="button" onClick={() => (reading ? setReading(false) : openGuide())} title={t.guide} aria-label={t.guide} aria-pressed={reading} className={`cursor-pointer rounded-md p-1 hover:text-ink ${reading ? "text-accent" : "text-mute"}`}><BookOpen size={18} /></button>}
              <button type="button" onClick={() => { setReading(false); setBrowsing(!browsing); }} title={t.history} aria-label={t.history} aria-pressed={browsing} className={`cursor-pointer rounded-md p-1 hover:text-ink ${browsing ? "text-accent" : "text-mute"}`}><History size={18} /></button>
              <button type="button" onClick={() => { setBrowsing(false); setReading(false); setFreshFrom(data?.chatId ?? null); }} title={t.fresh} aria-label={t.fresh} className="cursor-pointer rounded-md p-1 text-mute hover:text-ink"><Plus size={18} /></button>
              <button type="button" onClick={() => toggle(false)} title={t.close} aria-label={t.close} className="cursor-pointer rounded-md p-1 text-mute hover:text-ink"><X size={18} /></button>
            </div>
          </div>

          <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm">
            {reading ? (
              // The guide to this page, in the panel: the same page the advisor reads, and the way back to the conversation.
              <div className="flex flex-col gap-4">
                <button type="button" onClick={() => setReading(false)} className="flex cursor-pointer items-center gap-1 self-start text-mute hover:text-ink"><ArrowLeft size={14} />{t.guideBack}</button>
                {doc ? <><h3 className="text-base font-medium">{doc.title}</h3><DocBody doc={doc} labels={t.docs} /></> : <p className="text-mute">…</p>}
                {guideKey && (
                  <div className="flex justify-between gap-4 border-t border-line pt-3">
                    <a href={`/docs/${guideKey}`} target="_blank" rel="noreferrer" className="text-mute underline underline-offset-4 hover:text-ink">{t.docs.full}</a>
                    <a href="/docs" target="_blank" rel="noreferrer" className="text-mute underline underline-offset-4 hover:text-ink">{t.docs.all}</a>
                  </div>
                )}
              </div>
            ) : browsing && data ? (
              // Earlier conversations: a click opens one again, and it goes on from where it was.
              <div className="flex flex-col gap-1">
                <h3 className="mb-1 text-xs uppercase tracking-wide text-mute">{t.history}</h3>
                {data.history.length === 0 ? <p className="text-mute">{t.historyEmpty}</p> : data.history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    disabled={Boolean(waiting)}
                    onClick={async () => {
                      if (h.id === data.chatId && !fresh) return setBrowsing(false);
                      const body = new FormData();
                      body.set("chat", h.id);
                      const result = await advisorOpenChat(body);
                      if (result?.error) return toast(result.error, "error");
                      setFreshFrom(undefined);
                      setBrowsing(false);
                      router.refresh();
                    }}
                    className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left hover:border-mute ${h.id === data.chatId && !fresh ? "border-accent" : "border-line"}`}
                  >
                    <span className="line-clamp-2">{h.title || "…"}</span>
                    <span className="text-xs text-mute">{h.when}{h.coach ? ` · ${t.historyCoach}` : ""}{h.id === data.chatId && !fresh ? ` · ${t.historyCurrent}` : ""}</span>
                  </button>
                ))}
              </div>
            ) : !data ? (
              <p className="text-mute">…</p>
            ) : (
              <>
                {entries.length === 0 && !waiting && (
                  <>
                    {guideKey && <button type="button" onClick={openGuide} className="flex cursor-pointer items-center gap-2 self-start rounded-lg border border-line px-3 py-2 text-left hover:border-mute"><BookOpen size={15} className="text-accent" />{t.guide}</button>}
                    <p className="text-mute">{t.lead}</p>
                    <div className="rounded-lg border border-line p-3">
                      <h3 className="mb-2 text-xs uppercase tracking-wide text-mute">{t.counted}</h3>
                      {data.findings.length ? (
                        <ul className="space-y-1">
                          {data.findings.map((f) => (
                            <li key={f.text}><a href={f.href} className="text-warn underline-offset-4 hover:underline">{f.text}</a></li>
                          ))}
                        </ul>
                      ) : (
                        <p className="flex items-center gap-1.5 text-ok"><Check size={14} />{t.nothing}</p>
                      )}
                    </div>
                    <p className="text-mute">{t.empty}</p>
                  </>
                )}
                {entries.map((e, i) =>
                  e.kind === "human" ? (
                    <p key={i} className="ml-8 whitespace-pre-wrap rounded-lg bg-bg px-3 py-2">{e.text}</p>
                  ) : e.kind === "advisor" ? (
                    <Answer key={i} text={e.text} />
                  ) : e.kind === "looked" ? (
                    <p key={i} className="text-xs text-mute">{t.looked}: {e.tools.map((a) => t.areas[a]).filter(Boolean).join(", ")}</p>
                  ) : (
                    <div key={e.id} className={`rounded-lg border p-3 ${e.state === "pending" ? "border-accent" : "border-line"}`}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-mute">
                        <span>{t.proposal} · <code>{e.tool}</code></span>
                        {e.state !== "pending" && <span className={e.state === "done" ? "text-ok" : e.state === "failed" ? "text-danger" : ""}>{e.state === "done" ? t.ran : e.state === "failed" ? `${t.failed} · ${t.code.replace("{code}", data.code ?? "")}` : t.notRun}</span>}
                      </div>
                      {e.args.length > 0 && (
                        <dl className="space-y-0.5 text-xs">
                          {e.args.map(([k, v]) => (
                            <div key={k} className="flex gap-2"><dt className="shrink-0 text-mute">{t.argNames[k] ?? k}</dt><dd className="min-w-0 whitespace-pre-line break-words">{v}</dd></div>
                          ))}
                        </dl>
                      )}
                      {e.state === "pending" && data.chatId && (
                        <form onSubmit={(ev) => send(ev, advisorDecide, () => null)} className="mt-3 flex items-center gap-2">
                          <input type="hidden" name="chat" value={data.chatId} />
                          <input type="hidden" name="call" value={e.id} />
                          <button name="do" value="run" disabled={Boolean(waiting)} className="btn-primary">{t.run}</button>
                          <button name="do" value="decline" disabled={Boolean(waiting)} className="btn">{t.decline}</button>
                        </form>
                      )}
                    </div>
                  ),
                )}
                {waiting?.text && <p className="ml-8 whitespace-pre-wrap rounded-lg bg-bg px-3 py-2">{waiting.text}</p>}
                {waiting && (
                  <div role="status" aria-label={t.thinking} className="flex items-center gap-1 py-1">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="size-1.5 animate-bounce rounded-full bg-mute" style={{ animationDelay: `${i * 150}ms` }} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="border-t border-line px-5 py-3">
            {data?.blocked ? (
              <p className="text-sm text-mute">{data.blocked}</p>
            ) : (
              <>
                {data?.check && !pending && !waiting && !(data.coach && !fresh) && (
                  <form onSubmit={(ev) => send(ev, advisorAsk, () => t.checkPrompt)} className="mb-2 flex">
                    <input type="hidden" name="text" value={t.checkPrompt} />
                    <input type="hidden" name="mode" value="check" />
                    <input type="hidden" name="page" value={page} />
                    {fresh && <input type="hidden" name="fresh" value="1" />}
                    <button title={data.check} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-mute hover:border-mute hover:text-ink">
                      <ListChecks size={13} />
                      {t.checkLabel}
                    </button>
                  </form>
                )}
                {suggestions.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5" aria-label={t.suggestions}>
                    {suggestions.map((v, i) => (
                      <button key={v} type="button" onClick={() => pick(v)} title={i === 0 ? t.suggestTab : undefined} className={`cursor-pointer rounded-full border px-3 py-1 text-left text-xs hover:border-mute hover:text-ink ${i === 0 ? "border-accent text-ink" : "border-line text-mute"}`}>{v}</button>
                    ))}
                  </div>
                )}
                <form
                  ref={answerForm}
                  onSubmit={(ev) => send(ev, advisorAsk, (body) => String(body.get("text") ?? ""))}
                  onKeyDown={(ev) => {
                    const field = ev.target as HTMLElement;
                    if (ev.key !== "Tab" || ev.shiftKey || field.tagName !== "TEXTAREA" || (field as HTMLTextAreaElement).value || !suggestions[0]) return;
                    ev.preventDefault();
                    (field as HTMLTextAreaElement).value = suggestions[0];
                  }}
                >
                  <input type="hidden" name="page" value={page} />
                  {fresh && <input type="hidden" name="fresh" value="1" />}
                  <ChatField
                    t={t.voice}
                    name="text"
                    required
                    maxLength={4000}
                    placeholder={data?.coach && !fresh ? t.coachPlaceholder : t.placeholder}
                    aria-label={data?.coach && !fresh ? t.coachPlaceholder : t.placeholder}
                    send={t.send}
                    disabled={Boolean(waiting)}
                    hint={waiting ? t.thinking : data?.usage}
                  />
                </form>
                {data?.chatId && entries.length > 0 && !fresh && (
                  reporting ? (
                    <form
                      className="mt-2 flex flex-col gap-2"
                      onSubmit={async (ev) => {
                        ev.preventDefault();
                        const body = new FormData(ev.currentTarget);
                        const result = await advisorReportProblem(body);
                        if (result?.error) return toast(result.error, "error");
                        setReporting(false);
                        toast(t.reported.replace("{code}", data.code ?? ""));
                      }}
                    >
                      <input type="hidden" name="chat" value={data.chatId} />
                      <textarea name="note" rows={2} maxLength={1000} placeholder={t.reportNote} aria-label={t.reportNote} className="field text-xs" />
                      <div className="flex justify-end gap-2 text-xs">
                        <button type="button" onClick={() => setReporting(false)} className="cursor-pointer text-mute hover:text-ink">{t.reportCancel}</button>
                        <button className="btn px-2 py-1 text-xs">{t.reportSend}</button>
                      </div>
                    </form>
                  ) : (
                    <div className="mt-1 flex justify-end">
                      <button type="button" onClick={() => setReporting(true)} className="cursor-pointer text-xs text-mute underline-offset-4 hover:text-ink hover:underline">{t.report}</button>
                    </div>
                  )
                )}
              </>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
