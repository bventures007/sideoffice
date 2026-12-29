import { CalendarClock, Check, CircleDot, Eye, ListChecks, NotebookPen, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Expert, Group, Row, Status, Tag } from "@/components/List";
import { NewDialog } from "@/components/NewDialog";
import { Empty, format, Page } from "@/components/ui";
import { coachSeatsOf, roleList, sparringList, sparringTaskStates, sparringView, type TaskState, coachContact } from "@/core/ops";
import type { SparringAction, SparringPoint } from "@/db/schema";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";
import { dictateSparring, planSparring } from "../actions";
import { VoiceField } from "@/components/Voice";

type Carried = { id: string; title: string; outcome?: string; note?: string; answered: boolean };
const OPEN: (TaskState | null | undefined)[] = ["working", "input_required"];

/**
 * The founder's sparrings with their sparring partner, each in the same fixed shape: what was said, decided and parked,
 * what happens now (actions, read off their tasks), what became of the last one's actions, and the next date. The AI
 * keeps the record through the sparring_* tools; the founder looks in, and plans a date.
 */
export default async function SparringPage() {
  const { workspace, coach, support } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.sparring;
  const tz = workspace.timezone;
  const all = await sparringList(workspace.id);
  // A founder without a coach is shown what a sparring with one is, and where to get one (rule 41).
  const offer = !coach && !support && (await coachSeatsOf(workspace.id)).length === 0 ? { contact: await coachContact() } : null;
  const [states, roles] = await Promise.all([sparringTaskStates(workspace.id, all), roleList(workspace.id)]);
  // Soonest first for what is coming; the latest first for what is done.
  const upcoming = all.filter((r) => r.status !== "closed").reverse();
  const earlier = all.filter((r) => r.status === "closed");
  const views = new Map((await Promise.all(upcoming.map((r) => sparringView(workspace.id, r)))).map((v) => [v.id, v]));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const when = (d: Date | string) => new Intl.DateTimeFormat(intlLocale(locale), { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
  const day = (d: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const who = (key: string) => x.who[key] ?? roles.find((r) => r.key === key)?.name ?? key;
  const stateOf = (a: SparringAction) => (a.taskId ? states.get(a.taskId) : undefined);
  // The thread: every action of a closed sparring whose task is still open.
  const thread = earlier.flatMap((r) => r.actions.filter((a) => OPEN.includes(stateOf(a))).map((a) => ({ ...a, from: r })));
  const late = thread.filter((a) => a.due && a.due < today).length;

  const actionsList = (actions: SparringAction[]) =>
    actions.length === 0 ? <p className="text-mute">{x.noActions}</p> : (
      <ul className="flex flex-col gap-2">
        {actions.map((a) => {
          const state = stateOf(a);
          const isLate = OPEN.includes(state) && a.due && a.due < today;
          return (
            <li key={a.id} className="flex items-start gap-2">
              {state === "completed" ? <Check size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden /> : <CircleDot size={14} className={`mt-0.5 shrink-0 ${isLate ? "text-danger" : "text-mute"}`} aria-hidden />}
              <span className="min-w-0">
                <span>{a.title}</span>
                <span className="block text-xs text-mute">
                  {[who(a.who), a.due ? `${x.until} ${day(a.due)}` : null, `${x.doneWhen}: ${a.doneWhen}`, state ? x.taskState[state] : null].filter(Boolean).join(" · ")}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    );

  const points = (list: SparringPoint[]) =>
    (["decision", "insight", "idea", "question"] as const).map((kind) => {
      const of = list.filter((p) => p.kind === kind);
      return of.length ? (
        <div key={kind} className="mt-4">
          <h3 className="text-xs text-mute">{x.kinds[kind]}</h3>
          <ul className="mt-1 list-disc pl-5">
            {of.map((p) => <li key={p.id}>{p.text}{p.why && <span className="text-mute"> · {x.because} {p.why}</span>}</li>)}
          </ul>
        </div>
      ) : null;
    });

  // What a running sparring still needs before it can be closed, in the founder's words (the AI is told in its own).
  const missingOf = (r: (typeof all)[number], carried: Carried[]) => [!r.summary.trim() ? x.parts.summary : null, carried.some((c) => !c.answered) ? x.parts.review : null, r.actions.length === 0 ? x.parts.actions : null].filter((m): m is string => Boolean(m));
  const record = (r: (typeof all)[number], carried: Carried[], missing: string[] = []) => (
    <>
      <p className="text-xs text-mute">{[when(r.at), r.place, r.people].filter(Boolean).join(" · ")}</p>
      {r.focus && <p className="mt-1 text-mute">{r.focus}</p>}
      <div className="mt-4">
        <h3 className="text-xs text-mute">{x.summary}</h3>
        <p className="mt-1 whitespace-pre-line">{r.summary || <span className="text-mute">{x.noSummary}</span>}</p>
      </div>
      {carried.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs text-mute">{x.review}</h3>
          <ul className="mt-1 flex flex-col gap-1">
            {carried.map((c) => <li key={c.id}>{c.title} <span className={c.answered ? "text-mute" : "text-warn"}>· {c.outcome ? x.outcome[c.outcome] : x.unanswered}{c.note ? ` (${c.note})` : ""}</span></li>)}
          </ul>
        </div>
      )}
      {points(r.points)}
      <div className="mt-4">
        <h3 className="mb-1 text-xs text-mute">{x.actions}</h3>
        {actionsList(r.actions)}
      </div>
      {r.next && (
        <div className="mt-4">
          <h3 className="text-xs text-mute">{"none" in r.next ? x.noNext : x.next}</h3>
          <p className="mt-1">{"none" in r.next ? r.next.why : <>{when(r.next.at)} · {r.next.focus}{r.next.ready && <span className="block text-xs text-mute">{x.ready}: {r.next.ready}</span>}</>}</p>
        </div>
      )}
      {missing.length > 0 && r.notes.length + r.points.length + r.actions.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs text-warn">{x.missing}</h3>
          <ul className="mt-1 list-disc pl-5 text-xs text-mute">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      <Expert label={t.common.expert}>
        {r.notes.length > 0 && (
          <>
            <h3 className="text-xs text-mute">{x.notes(r.notes.length)}</h3>
            <ul className="mt-1 flex flex-col gap-1 text-xs">{r.notes.map((n) => <li key={n.id} className="whitespace-pre-line"><span className="text-mute">{f.when(new Date(n.at))} · </span>{n.text}</li>)}</ul>
          </>
        )}
        <p className="mt-3 text-xs"><Link href={`/journal?ref=${encodeURIComponent(`sparring:${r.id}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.history}</Link></p>
      </Expert>
    </>
  );

  // Without a coach and without a sparring, the page is only what coaching is (reached through "Find a coach" in the
  // account menu); Sparring itself comes into the sidebar once there is a coach or a sparring (rule 40).
  const promoOnly = Boolean(offer) && all.length === 0;
  return (
    <Page
      title={promoOnly ? t.coach.find : x.title}
      hint={promoOnly ? undefined : x.hint}
      note={promoOnly ? undefined : x.note}
      action={promoOnly ? undefined :
        <NewDialog label={x.new} close={t.common.close}>
          {!coach && (
            // Said in one's own words, by voice or typed: the AI sorts it into a sparring (rule 9, rule 39).
            <ActionForm action={dictateSparring} success={x.told} reset className="mb-6 flex flex-col gap-2 text-sm">
              <h3 className="font-medium">{x.tell}</h3>
              <p className="text-mute">{x.tellHint}</p>
              <VoiceField t={t.voice} multiline name="words" required minLength={8} maxLength={4000} rows={4} placeholder={x.tellField} />
              <div><button className="btn-primary">{x.tellSend}</button></div>
            </ActionForm>
          )}
          {!coach && <h3 className="border-t border-line pt-4 text-sm font-medium">{x.orByHand}</h3>}
          <p className="text-sm text-mute">{x.nHint}</p>
          <ActionForm action={planSparring} success={x.planned} reset className="mt-3 flex flex-col gap-3 text-sm">
            <label className="flex flex-col gap-1">{x.fTitle}<input name="title" maxLength={160} placeholder={t.nav.sparring} className="field" /></label>
            <label className="flex flex-col gap-1">{x.fAt}<input name="at" type="datetime-local" required className="field" /></label>
            <label className="flex flex-col gap-1">{x.fPlace}<input name="place" maxLength={500} className="field" /></label>
            <label className="flex flex-col gap-1">{x.fPeople}<input name="people" maxLength={500} className="field" /></label>
            <label className="flex flex-col gap-1">{x.fFocus}<VoiceField t={t.voice} multiline name="focus" maxLength={500} rows={2} /></label>
            <div><button className={coach ? "btn-primary" : "btn"}>{x.plan}</button></div>
          </ActionForm>
        </NewDialog>
      }
    >
      {offer && (
        // A founder without a coach: what coaching here is and what it brings (rule 41). Only advertising for now; the one
        // way out is the operator's contact address, where one is set.
        <section className="card mb-8 flex max-w-3xl flex-col gap-5 text-sm">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-accent">{x.offer.eyebrow}</span>
            <h2 className="text-lg font-semibold">{x.offer.title}</h2>
            <p className="max-w-xl text-mute">{x.offer.lead}</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {x.offer.benefits.map((b, i) => {
              const Icon = [Eye, NotebookPen, ListChecks, ShieldCheck][i] ?? Eye;
              return (
                <li key={b.title} className="flex gap-3 rounded-lg border border-line bg-bg p-3">
                  <Icon size={18} className="mt-0.5 shrink-0 text-accent" />
                  <span className="flex flex-col gap-0.5"><span className="font-medium">{b.title}</span><span className="text-mute">{b.body}</span></span>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-2">
            <h3 className="font-medium">{x.offer.howTitle}</h3>
            <ol className="list-decimal space-y-1 pl-5 text-mute">{x.offer.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            <p className="text-mute">{x.offer.prepared}</p>
          </div>
          <p className="text-mute">{x.offer.already} <Link href="/connect#coach" className="text-accent underline-offset-4 hover:underline">{x.offer.alreadyLink}</Link></p>
          {offer.contact && <div><a href={offer.contact} target="_blank" rel="noreferrer" className="btn-primary inline-block">{x.offer.cta}</a></div>}
        </section>
      )}
      {promoOnly ? null : all.length === 0 ? (
        <Empty>{x.empty}</Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <Status alert={late > 0}>{x.status(upcoming[0] ? `${when(upcoming[0].at)} · ${upcoming[0].title}` : null, thread.length, late)}</Status>
          {upcoming.length > 0 && (
            <Group title={x.upcoming}>
              {upcoming.map((r, i) => {
                const v = views.get(r.id)!;
                return (
                  <Row key={r.id} open={i === 0 && r.status === "running"} title={r.title} sub={[when(r.at), r.place].filter(Boolean).join(" · ")} right={<Tag tone={r.status === "running" ? "strong" : "quiet"} icon={<CalendarClock size={12} aria-hidden />}>{x.state[r.status]}</Tag>}>
                    {record(r, v.carriedOver, missingOf(r, v.carriedOver))}
                  </Row>
                );
              })}
            </Group>
          )}
          {thread.length > 0 && (
            <Group title={x.thread}>
              <Row title={x.threadHint} right={<Tag tone={late ? "danger" : "strong"}>{thread.length}</Tag>}>
                <ul className="flex flex-col gap-3">
                  {earlier.filter((r) => thread.some((a) => a.from.id === r.id)).map((r) => (
                    <li key={r.id}>
                      <p className="mb-1 text-xs text-mute">{x.from} {r.title} · {when(r.at)}</p>
                      {actionsList(r.actions.filter((a) => OPEN.includes(stateOf(a))))}
                    </li>
                  ))}
                </ul>
              </Row>
            </Group>
          )}
          {earlier.length > 0 && (
            <Group title={x.earlier}>
              {earlier.map((r) => (
                <Row key={r.id} title={r.title} sub={[when(r.at), r.summary.split("\n")[0]].filter(Boolean).join(" · ")} right={<Tag icon={<Check size={12} aria-hidden />}>{x.actionsCount(r.actions.length, r.actions.filter((a) => stateOf(a) === "completed").length)}</Tag>}>
                  {record(r, r.review.map((c) => ({ id: c.actionId, title: c.title, outcome: c.outcome, note: c.note, answered: true })))}
                </Row>
              ))}
            </Group>
          )}
        </div>
      )}
    </Page>
  );
}
