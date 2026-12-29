import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Expert, Fact } from "@/components/List";
import { VoiceField } from "@/components/Voice";
import { format } from "@/components/ui";
import { AheadCard } from "@/components/Ahead";
import type { AheadShown, TaskBoardRow, taskHistory } from "@/core/ops";
import type { Dict, Locale } from "@/i18n";
import { closeTask, noteTask } from "../actions";

/**
 * What an opened task shows, the same wherever its row stands (the page Tasks, an agent's desk, a room): what is asked, the
 * next step, what it waits on, its day and result, whose it is, what the human can do with it, and its history once
 * asked for (`history`, read only for that one; `historyHref` opens it in place).
 */
export function TaskDetail({ task, t, locale, memberName, history, historyHref, projectHref, contactHref, scroll, hint }: {
  task: TaskBoardRow; t: Dict; locale: Locale; memberName: (key: string | null) => string;
  history: Awaited<ReturnType<typeof taskHistory>> | null; historyHref: string;
  projectHref: (id: string) => string; contactHref: (key: string) => string;
  /** What the advisor worked out for this task, if it did. */ hint?: AheadShown;
  /** False where the list scrolls by itself, so opening the history leaves the page where it is. */ scroll?: boolean;
}) {
  const x = t.tasks;
  const f = format(locale, t);
  const dayFmt = new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const day = (d: string) => dayFmt.format(new Date(`${d}T12:00:00Z`));
  return (
    <div id={task.id} className="flex flex-col gap-3">
      {task.body && <p className="whitespace-pre-wrap text-mute">{task.body}</p>}
      <dl className="flex flex-col gap-2">
        {task.next && <Fact label={x.next}>{task.next}</Fact>}
        {task.waitsOn && <Fact label={x.waitsField}>{task.waitsOn.askedOf === "human" ? <Link href="/desk?v=need" className="underline underline-offset-4 hover:text-ink">{task.waitsOn.title}</Link> : task.waitsOn.title}</Fact>}
        {task.due && task.with !== "done" && <Fact label={task.waitingFor === "them" ? x.followUpField : x.dueField}>{day(task.due)}{task.dueDefault ? ` (${x.dueDefault})` : ""}{task.followUp ? ` · ${x.followUpNow}` : ""}{task.postponed ? ` · ${x.postponed(task.postponed)}` : ""}</Fact>}
        {task.mail && <Fact label={x.fromMail}><Link href={`/mail?m=${task.mail.id}`} className="underline underline-offset-4 hover:text-ink">{task.mail.subject || x.noSubject}</Link></Fact>}
        {task.link && <Fact label={x.link}><a href={task.link} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-ink">{task.link}</a></Fact>}
        {task.result && <Fact label={x.result}>{task.result}</Fact>}
      </dl>
      {hint && <div className="max-w-xl"><AheadCard hint={hint} t={t} locale={locale} /></div>}
      <p className="text-xs text-mute">
        {memberName(task.to)} · {x.givenBy} {task.givenBy.startsWith("human:") ? x.you : task.from ? memberName(task.from) : f.actor(task.givenBy)}
        {task.project && <> · <Link href={projectHref(task.project)} className="underline underline-offset-4 hover:text-ink">{task.projectTitle}</Link></>}
        {task.contact && <> · <Link href={contactHref(task.contact)} className="underline underline-offset-4 hover:text-ink">{task.contactName}</Link></>}
      </p>
      {task.with !== "done" && (
        <div className="flex flex-wrap items-center gap-2">
          {task.givenBy.startsWith("human:") && (
            <ActionForm action={closeTask} success={t.common.saved} className="flex gap-2">
              <input type="hidden" name="id" value={task.id} />
              <button name="do" value="done" className="btn btn-primary">{t.desk.taskClose}</button>
              <button name="do" value="cancel" className="btn">{t.desk.taskTakeBack}</button>
            </ActionForm>
          )}
          <details className="group/update open:w-full">
            <summary className="btn inline-flex cursor-pointer list-none [&::-webkit-details-marker]:hidden">{x.update}</summary>
            <ActionForm action={noteTask} success={x.noted} reset className="mt-3 flex flex-col gap-2 text-sm">
              <input type="hidden" name="id" value={task.id} />
              <label className="flex flex-col gap-1 text-xs text-mute">{x.note}<VoiceField name="note" placeholder={x.noteHint} t={t.voice} /></label>
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-mute">{x.nextField}<input name="next" maxLength={300} className="field" /></label>
                <label className="flex flex-col gap-1 text-xs text-mute">{x.dayField}<input type="date" name="due" className="field date" /></label>
                <label className="flex flex-col gap-1 text-xs text-mute">{x.waitsField}
                  <select name="waitsOn" className="field" defaultValue=""><option value="">{x.waitsKeep}</option><option value="us">{x.waitsUs}</option><option value="them">{x.waitsThemShort}</option></select>
                </label>
                <button className="btn">{x.save}</button>
              </div>
            </ActionForm>
          </details>
        </div>
      )}
      {history ? (
        <div>
          <h3 className="text-xs text-mute">{x.history}</h3>
          {history.length === 0 ? <p className="text-mute">{x.noHistory}</p> : (
            <ul className="mt-1 flex flex-col gap-1.5 border-l border-line pl-3">
              {history.map((e, i) => (
                <li key={i}>
                  <span className="text-xs text-mute">{f.when(e.at)} · {f.actor(e.actor)}</span>
                  <p>{e.summary}</p>
                  {e.note && <p className="whitespace-pre-wrap text-mute">{e.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-xs"><Link href={historyHref} scroll={scroll} className="text-mute underline underline-offset-4 hover:text-ink">{x.showHistory}</Link></p>
      )}
      <Expert label={t.common.expert}>
        <p className="text-xs text-mute">#{task.id} · {x.since} {f.when(task.since)}{task.dueDefault ? ` · ${x.dueDefault}` : ""}</p>
        <p className="mt-2 text-xs"><Link href={`/journal?ref=${encodeURIComponent(`item:${task.id}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.journal}</Link></p>
      </Expert>
    </div>
  );
}
