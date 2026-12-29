import { ActionForm } from "@/components/ActionForm";
import { format } from "@/components/ui";
import { getI18n } from "@/i18n";
import { mailImportStatus, MAIL_SCOPES } from "@/core/ops";
import { pauseMailArchive, retryMailArchive, startMailArchive } from "../actions";

/** A mailbox's archive, in the same three steps as every other source: connected, taking over, searchable. */
type ArchiveStatus = Awaited<ReturnType<typeof mailImportStatus>>[number];
type ArchiveText = Awaited<ReturnType<typeof getI18n>>["t"]["sources"]["mail"]["archive"];

function StepDot({ n, done, now }: { n: number; done: boolean; now: boolean }) {
  return <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${done ? "border-accent text-accent" : now ? "border-ink text-ink" : "border-line text-mute"}`}>{done ? "✓" : n}</span>;
}

/**
 * A mailbox's archive in the three steps of a source: connected (how much of the past was chosen), taking over
 * (how many, how much, how far back, the pace, why it waits, and a bar per year) and searchable (how far back).
 */
export function MailArchive({ mailboxId, status, x, f, locale, connect, reconnect }: { mailboxId: string | null; status: ArchiveStatus | null; x: ArchiveText; f: ReturnType<typeof format>; locale: string; connect?: React.ReactNode; reconnect?: React.ReactNode }) {
  const hidden = <input type="hidden" name="id" value={mailboxId ?? ""} />;
  // Before signing in (a new source) and before choosing how much to take over, the same three steps, the open one first.
  if (!mailboxId || !status)
    return (
      <div className="mt-3 flex flex-col gap-4">
        <div className="flex gap-3">
          <StepDot n={1} done={Boolean(mailboxId)} now={!mailboxId} />
          <div className="flex min-w-0 flex-1 flex-col gap-2"><span>{mailboxId ? x.step.connected : x.step.connect}</span>{!mailboxId && connect}</div>
        </div>
        <div className="flex gap-3">
          <StepDot n={2} done={false} now={Boolean(mailboxId)} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <span className={mailboxId ? "" : "text-mute"}>{x.step.taking}</span>
            {mailboxId && (
              <ActionForm action={startMailArchive} className="flex flex-col gap-3">
                {hidden}
                <p>{x.choose}</p>
                <div className="flex flex-col gap-2">
                  {MAIL_SCOPES.map((scope) => (
                    <label key={scope} className="flex cursor-pointer items-start gap-2">
                      <input type="radio" name="scope" value={scope} defaultChecked={scope === "days30"} className="mt-1" />
                      <span><span className="font-medium">{x.scopes[scope].name}</span> <span className="text-mute">· {x.scopes[scope].hint}</span></span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-mute">{x.note}</p>
                <div><button className="btn-primary">{x.start}</button></div>
              </ActionForm>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3"><StepDot n={3} done={false} now={false} /><span className="text-mute">{x.step.searchable}</span></div>
      </div>
    );
  const c = status.counts;
  const settled = c.done + c.gone + c.skipped;
  const pct = status.pct;
  const size = status.bytes >= 1e9 ? `${f.num(Math.round(status.bytes / 1e8) / 10)} GB` : `${f.num(Math.max(1, Math.round(status.bytes / 1e6)))} MB`;
  const month = (d: Date) => f.month(d.toISOString().slice(0, 7));
  const at = (d: Date | null) => (d ? new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(d) : "");
  const reasonKey = status.state === "paused" ? "paused" : status.reason;
  const why = reasonKey ? x.reason[reasonKey] : null;
  const reason = typeof why === "function" ? why(at(status.resumeAt)) : why;
  const last = status.lastStoredAt ? at(status.lastStoredAt) : null;
  // While it runs, one line says what is happening now, so nobody wonders whether anything happens at all.
  const now = status.state !== "running" ? (status.state === "waiting" && last ? x.now.last(last) : null) : !last ? x.now.starting : status.strikes > 0 ? x.now.slow(last) : x.now.running(last);
  const taking = !status.complete;
  // Searchable says one word first: yes once everything chosen is in, partly while some is, not yet before the first.
  const searchState: "yes" | "partly" | "notYet" = status.complete ? "yes" : status.messages > 0 ? "partly" : "notYet";
  const maxYear = Math.max(1, ...status.years.map((y) => y.total));
  const attachments = status.attachments.messages > 0 && (
    <p className="text-mute">
      {status.attachments.read + status.attachments.failed >= status.attachments.messages ? x.attachmentsDone(f.num(status.attachments.read)) : x.attachments(f.num(status.attachments.read), f.num(status.attachments.messages))}
      {status.attachments.failed > 0 && <span className="text-warn"> · {x.attachmentsFailed(f.num(status.attachments.failed))}</span>}
    </p>
  );
  const steps = (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex items-center gap-3"><StepDot n={1} done now={false} /><span>{x.step.connected}</span><span className="text-mute">{x.since(f.when(status.startedAt), x.scopes[status.scope].name)}</span></div>
      <div className="flex gap-3">
        <StepDot n={2} done={!taking} now={taking} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span>{x.step.taking}</span>
          {status.scope !== "none" && (
            <>
              <p className="text-mute">
                {status.phase === "counting" ? (
                  <>
                    {status.state === "running" && <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-ok align-middle" />}
                    {x.counting(f.num(c.total))}
                  </>
                ) : status.phase === "done" ? (
                  <span className="text-ink">{x.finished(f.num(settled), f.when(status.finishedAt ?? status.checkedAt))}</span>
                ) : (
                  <>
                    {status.listing && status.whole ? x.ofAbout(f.num(settled), f.num(status.whole), pct) : x.progress(f.num(settled), f.num(c.total), pct)}
                    {status.listing && <> · {x.listing}</>}
                  </>
                )}
                <br />
                {x.stored(size)}
                {status.oldest && <> · {x.backTo(month(status.oldest))}</>}
                {taking && status.perHour > 0 && <> · {x.pace(f.num(status.perHour))}</>}
                {taking && status.doneAt && <> · {x.doneBy(f.about(status.doneAt))} ({x.left(x.hours(status.hoursLeft ?? 0))})</>}
              </p>
              {status.years.length > 0 && (
                <ul className="flex flex-col gap-1 font-mono text-xs">
                  {status.years.map((y) => (
                    <li key={y.year} className="flex items-center gap-2">
                      <span className="w-10 text-mute">{y.year}</span>
                      <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-line" style={{ maxWidth: `${Math.max(12, (y.total / maxYear) * 100)}%` }}>
                        <span className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${y.total ? ((y.total - y.waiting - y.failed) / y.total) * 100 : 0}%` }} />
                      </span>
                      <span className="w-24 text-right text-mute">{y.waiting === 0 ? x.year.done : `${Math.floor(((y.total - y.waiting - y.failed) / y.total) * 100)} %`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {(reason || (taking && now)) && (
            <p className={status.state === "reconnect" || status.state === "full" ? "text-danger" : status.state === "waiting" || status.strikes > 0 ? "text-warn" : "text-mute"}>
              {taking && status.state === "running" && <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-ok align-middle" />}
              {[reason, taking ? now : null].filter(Boolean).join(" ")}
            </p>
          )}
          {c.failed > 0 && (
            <ActionForm action={retryMailArchive} className="flex flex-wrap items-center gap-3">
              {hidden}
              <span className="text-warn">{x.failed(f.num(c.failed))}</span>
              <button className="btn">{x.retry}</button>
            </ActionForm>
          )}
          <div className="flex flex-wrap gap-2">
            {/* Waiting for a new sign-in: renewing it is the one way on, and it keeps everything (`mailboxReconnect`). */}
            {status.state === "reconnect" && reconnect}
            {status.state !== "reconnect" && (
              <ActionForm action={pauseMailArchive}>
                {hidden}
                <input type="hidden" name="paused" value={status.state === "paused" ? "0" : "1"} />
                <button className="btn">{status.state === "paused" ? x.resume : x.pause}</button>
              </ActionForm>
            )}
            {status.scope !== "all" && (
              <ActionForm action={startMailArchive}>
                {hidden}
                <input type="hidden" name="scope" value="all" />
                <button className="btn">{x.widen}</button>
              </ActionForm>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <StepDot n={3} done={status.complete} now={false} />
        <span>{x.step.searchable}</span>
        <span className={`rounded-full border px-2 py-0.5 text-xs ${searchState === "yes" ? "border-ok/50 text-ok" : searchState === "partly" ? "border-warn/50 text-warn" : "border-line text-mute"}`}>{x.searchState[searchState]}</span>
        <span className="text-mute">{searchState === "yes" ? (status.scope !== "none" ? x.complete : x.searchableAll) : searchState === "partly" && status.searchableFrom ? x.searchableFrom(f.when(status.searchableFrom)) : x.searchableNotYet}</span>
      </div>
      {attachments && <div className="pl-9">{attachments}</div>}
    </div>
  );
  // Once everything chosen is taken over and nothing needs the human, it is business as usual: one line that it is
  // awake, what it holds, and the steps behind a click.
  if (!status.complete || status.state !== "running" || c.failed > 0) return steps;
  return (
    <div className="mt-3 flex flex-col gap-1.5">
      <p>
        <span className="mr-2 inline-block h-2 w-2 rounded-full bg-ok align-middle" />
        <span className="font-medium">{x.live.on}</span> <span className="text-mute">· {x.live.line(f.when(status.checkedAt))}</span>
      </p>
      <p className="text-mute">
        {x.live.messages(f.num(status.messages), size)}
        {status.newest && <> · {x.live.newest(f.when(status.newest))}</>}
        {status.oldest && <> · {x.backTo(month(status.oldest))}</>}
      </p>
      {attachments}
      <details className="mt-1">
        <summary className="cursor-pointer text-mute hover:text-ink">{x.live.details}</summary>
        {steps}
      </details>
    </div>
  );
}
