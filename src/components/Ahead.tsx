import Link from "next/link";
import { Compass } from "lucide-react";
import { aheadAnswer } from "@/app/(app)/actions";
import type { AheadShown } from "@/core/ops";
import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";
import { ActionForm } from "./ActionForm";

/** What the advisor worked out for one problem, shown where the problem is: its words, the change exactly as it will run, and the founder's yes or no. */
export function AheadCard({ hint, t, locale, titled = false }: { hint: AheadShown; t: Dict; locale: Locale; /** With the problem's title, where the page does not say it already. */ titled?: boolean }) {
  const x = t.ahead, c = hint.change;
  return (
    <div className={`rounded-lg border p-3 text-sm ${hint.state === "ready" ? "border-accent" : "border-line"}`}>
      <p className="flex items-center gap-1.5 text-xs text-mute"><Compass size={13} aria-hidden className="shrink-0" />{hint.state === "ready" ? x.from : hint.state === "done" ? (hint.auto ? x.doneSelf : x.done) : x.brokeState}</p>
      {titled && <p className="mt-1.5 font-medium">{hint.title}</p>}
      <p className="mt-1 whitespace-pre-line break-words">{hint.text}</p>
      {c && (
        <details open={hint.about.kind === "item"} className="mt-2 text-xs text-mute">
          <summary className="cursor-pointer hover:text-ink">{x.exactly}</summary>
          <dl className="mt-1.5 space-y-1.5">
            {(hint.about.kind !== "item" || c.name === "close_task") && <div><dt>{x.changes[c.name]}</dt><dd className="text-ink">{c.target}</dd></div>}
            {c.find && <div><dt>{x.find}</dt><dd className="whitespace-pre-line break-words text-ink">{c.find}</dd></div>}
            {c.put && <div><dt>{x.put}</dt><dd className="whitespace-pre-line break-words text-ink">{c.put}</dd></div>}
            {c.add && <div><dt>{c.name in x.adds ? x.adds[c.name as keyof typeof x.adds] : x.add}</dt><dd className="whitespace-pre-line break-words text-ink">{c.add}</dd></div>}
            {c.due && <div><dt>{x.due}</dt><dd className="text-ink">{new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${c.due}T12:00:00Z`))}</dd></div>}
            {c.to && <div><dt>{x.to}</dt><dd className="text-ink">{c.to}</dd></div>}
            {c.measures && <div><dt>{x.measures}</dt><dd className="text-ink">{c.measures}</dd></div>}
          </dl>
        </details>
      )}
      {hint.state === "ready" && (
        <ActionForm action={aheadAnswer} success={c ? x.ran : t.common.saved} className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={hint.id} />
          {c ? <>
            <button name="how" value="run" className="btn-primary">{c.name === "answer_question" ? x.sendAnswer : x.yes}</button>
            <button name="how" value="no" className="btn">{x.no}</button>
            {!titled && c.name === "answer_question" && <span className="text-xs text-mute">{x.answerHint}</span>}
          </> : <>
            <button name="how" value="seen" className="btn">{x.seen}</button>
            {hint.about.kind === "ai" && <Link href="/connect" className="text-xs text-mute underline underline-offset-4 hover:text-ink">{t.nav.connect}</Link>}
          </>}
        </ActionForm>
      )}
      {hint.undo && (
        <ActionForm action={aheadAnswer} success={x.undone} className="mt-3">
          <input type="hidden" name="id" value={hint.id} />
          <button name="how" value="undo" className="btn">{x.undo}</button>
        </ActionForm>
      )}
    </div>
  );
}

/** On the desk: one quiet line saying how many problems stand and for how many the advisor has a proposal, and one for what it did itself; opened, the cards. Nothing while there is none. */
export function AheadBand({ ahead, t, locale }: { ahead: { problems: number; ready: number; hints: AheadShown[]; own: AheadShown[] } | null; t: Dict; locale: Locale }) {
  if (!ahead) return null;
  const line = (title: string, list: AheadShown[]) => list.length > 0 && (
    <details className="shrink-0 rounded-xl border border-line bg-panel/70 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2">{list.map((h) => <AheadCard key={h.id} hint={h} t={t} locale={locale} titled />)}</div>
    </details>
  );
  return <>
    {line(t.ahead.band(ahead.problems, ahead.ready), ahead.hints.filter((h) => h.state === "ready"))}
    {line(t.ahead.own(ahead.own.length), ahead.own)}
  </>;
}
