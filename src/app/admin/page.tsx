import { BRAND } from "@/core/brand";
import { STORY_KEYS } from "@/core/story";
import Link from "next/link";
import { notFound } from "next/navigation";
import { advisorReports, feedbackList, productFunnel, coachContact, coachList, mailHealth, operatorOverview, operatorReadable } from "@/core/ops";
import { CopyText } from "@/components/CopyText";
import { planOf, PLANS } from "@/core/plans";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { origin } from "@/lib/origin";
import { adminEmails, getUser, isAdmin } from "@/lib/session";
import { activate, coachContactSave, coachMark, coachUnmark, pause, resetAccount, setPackage, supportLook, testMail } from "./actions";

export const metadata = { title: `Operator · ${BRAND}`, robots: { index: false, follow: false } };

/**
 * For the people who run this server, and nobody else: who waits, what they said about their business, and
 * what became of those let in. To everyone else this address does not exist.
 */
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ show?: string; mail?: string; reset?: string; error?: string }> }) {
  const user = await getUser();
  if (!isAdmin(user)) notFound();
  const { locale, t } = await getI18n();
  const x = t.admin;
  const [{ accounts, numbers }, reports, health, readable, coaches, contact, funnel, feedback] = await Promise.all([operatorOverview(), advisorReports(), mailHealth(), operatorReadable([]), coachList(), coachContact(), productFunnel(), feedbackList()]);
  const coachEmails = new Set(coaches.map((c) => c.email.toLowerCase()));
  const error = (await searchParams).error;
  const mail = (await searchParams).mail;
  const reset = (await searchParams).reset;
  const mine = adminEmails();
  const show = (await searchParams).show === "waiting" ? "waiting" : "active";
  const rows = accounts.filter((a) => a.access === show);
  const base = await origin();
  const asking = accounts.filter((a) => a.proRequestedAt).sort((a, b) => a.proRequestedAt!.getTime() - b.proRequestedAt!.getTime());
  const n = (v: number) => v.toLocaleString(intlLocale(locale));
  const day = (d: Date | null) => (d ? d.toLocaleDateString(intlLocale(locale)) : "");
  // The server's clock is UTC; the operator reads the time of day where the business is run.
  const moment = (d: Date) => d.toLocaleString(intlLocale(locale), { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
  const dollars = (v: number) => `${v.toLocaleString(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
  const share = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)} %` : "–");
  const tiles: [string, string, string?][] = [
    [x.signedUp, n(numbers.signedUp), x.lastWeek(n(numbers.signedUpLastWeek))],
    [x.waiting, n(numbers.waiting)],
    [x.answered, share(numbers.answered, numbers.signedUp), `${n(numbers.answered)} / ${n(numbers.signedUp)}`],
    [x.orders, n(numbers.ordersPerMonth), x.ordersHint],
    [x.stories, [...STORY_KEYS, "none" as const].map((k) => `${x.storyNames[k]} ${numbers.stories[k]}`).join(" · "), x.storiesHint],
    [x.wants, PLANS.map((p) => `${t.settings.plan.names[p.key]} ${numbers.wants[p.key]}`).join(" · ")],
    [x.active, n(numbers.active), `${x.withAgent(n(numbers.activeWithAgent))}${numbers.activeUnstaffed ? ` · ${x.unstaffedAccounts(n(numbers.activeUnstaffed))}` : ""}`],
    [x.objects, n(numbers.objectsLastWeek)],
    [x.advisor, dollars(numbers.advisorMonth), x.advisorHint(dollars(numbers.advisorToday), n(numbers.advisorCalls))],
  ];
  const tab = (key: string, label: string, count: number) => <Link href={`/admin?show=${key}`} className={`rounded-full border px-3 py-1 ${show === key ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`}>{label} ({count})</Link>;

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-medium">{x.title}</h1>
        <span className="flex gap-4">
          <Link href="/admin/keys" className="text-mute hover:text-ink">{x.keysLink}</Link>
          <Link href="/desk" className="text-mute hover:text-ink">{x.back}</Link>
        </span>
      </div>
      <p className="mt-1 text-mute">{x.hint}</p>
      <form action={testMail} className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-mute">{x.mail}</span>
        <button className="btn px-2 py-1 text-xs">{x.mailTest}</button>
        {mail && <span className={mail === "sent" ? "text-accent" : "text-danger"}>{mail === "sent" ? x.mailSent : `${x.mailFailed} ${mail}`}</span>}
      </form>
      {error && <p className="mt-3 text-danger" role="alert">{error}</p>}
      {/* Who asked for Pro (rule 26): before it could be paid online, agreed by mail and switched on here. */}
      {asking.length > 0 && (
        <section className="card mt-6 flex flex-col gap-2">
          <h2 className="text-base font-medium">{x.proAsks} ({asking.length})</h2>
          <p className="text-mute">{x.proAsksHint}</p>
          <ul className="divide-y divide-line border-y border-line">
            {asking.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2">
                <p className="min-w-0 truncate"><span className="font-medium">{a.email ?? a.person ?? a.id}</span> <span className="text-mute">· {x.proSince(moment(a.proRequestedAt!))}</span></p>
                <div className="flex gap-2">
                  {a.email && <a className="btn" href={`mailto:${a.email}?subject=${encodeURIComponent(x.proMailSubject)}&body=${encodeURIComponent(x.proMailBody(a.person ?? ""))}`}>{x.write}</a>}
                  <form action={setPackage}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="plan" value="pro" /><button className="btn-primary">{x.proOn}</button></form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Coaches (rule 41): who may prepare companies for others and spar with them. */}
      <section className="mt-6 flex flex-col gap-2">
        <h2 className="text-base font-medium">{x.coaches.title} ({coaches.length})</h2>
        <p className="text-mute">{x.coaches.hint}</p>
        {coaches.length > 0 && (
          <ul className="flex flex-col divide-y divide-line">
            {coaches.map((c) => (
              <li key={c.email} className="flex items-center justify-between gap-3 py-1.5">
                <span>{c.name} <span className="text-mute">· {c.email}</span></span>
                <form action={coachUnmark}><input type="hidden" name="email" value={c.email} /><button className="btn px-2 py-1 text-xs text-danger">{x.coaches.remove}</button></form>
              </li>
            ))}
          </ul>
        )}
        <form action={coachMark} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className="text-mute">{x.coaches.email}</span><input name="email" type="email" required className="field py-1" /></label>
          <label className="flex flex-col gap-1"><span className="text-mute">{x.coaches.name}</span><input name="name" required maxLength={60} className="field py-1" /></label>
          <button className="btn-primary">{x.coaches.add}</button>
        </form>
        {/* Where a founder without a coach gets one: the button "Find a coach" on the Sparring page. */}
        <form action={coachContactSave} className="mt-2 flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="font-medium">{x.coaches.contact}</span>
            <span className="text-mute">{x.coaches.contactHint}</span>
            <span className="flex flex-wrap items-center gap-2">
              <input name="contact" defaultValue={contact ?? ""} placeholder="https://… / mailto:…" className="field min-w-0 flex-1 py-1" />
              <button className="btn">{x.coaches.contactSave}</button>
            </span>
          </label>
          <span className="text-mute">{contact ? x.coaches.contactNow(contact) : x.coaches.contactNone}</span>
        </form>
      </section>
      {/* Companies opened to support: one tap to look at one as its owner does, read-only (rule 27). */}
      <section className="mt-6 flex flex-col gap-2">
        <h2 className="text-base font-medium">{x.view.title} ({readable.length})</h2>
        <p className="text-mute">{x.view.hint}</p>
        {readable.length === 0 ? <p className="text-mute">{x.view.none}</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {readable.map((w) => (
              <li key={w.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2">
                <p className="min-w-0 truncate"><span className="font-medium">{w.name}</span> <span className="text-mute">· {w.until ? x.view.until(moment(w.until)) : ""}</span></p>
                <form action={supportLook}>
                  <input type="hidden" name="id" value={w.id} />
                  <button className="btn-primary">{x.view.open}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="card">
            <dt className="text-xs text-mute">{label}</dt>
            <dd className="mt-1 text-lg font-medium">{value}</dd>
            {sub && <dd className="text-xs text-mute">{sub}</dd>}
          </div>
        ))}
      </dl>
      {/* The steps from a sign-up to a paying account, counted in people (rule 27); the payment provider confirms the last one. */}
      <section className="mt-8 flex flex-col gap-2">
        <h2 className="text-base font-medium">{x.funnel.title}</h2>
        <p className="text-mute">{x.funnel.hint}</p>
        <table className="w-full max-w-xl text-left tabular-nums">
          <thead><tr className="text-xs text-mute"><th className="py-1 font-normal">{x.funnel.step}</th><th className="py-1 text-right font-normal">{x.funnel.week}</th><th className="py-1 text-right font-normal">{x.funnel.all}</th><th className="py-1 text-right font-normal">{x.funnel.share}</th></tr></thead>
          <tbody className="divide-y divide-line border-y border-line">
            {funnel.map((f) => <tr key={f.event}><td className="py-1.5">{x.funnel.events[f.event]}</td><td className="py-1.5 text-right">{n(f.recent)}</td><td className="py-1.5 text-right">{n(f.people)}</td><td className="py-1.5 text-right text-mute">{share(f.people, funnel[0].people)}</td></tr>)}
          </tbody>
        </table>
      </section>
      <section className="mt-8 flex flex-col gap-2">
        <h2 className="text-base font-medium">{x.feedback.title}</h2>
        <p className="text-mute">{x.feedback.hint}</p>
        {feedback.length === 0 ? <p className="text-mute">{x.feedback.none}</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {feedback.map((f) => (
              <li key={f.id} className="flex flex-col gap-1 py-2">
                <p className="text-mute"><span className="font-medium text-ink">{f.category ? t.feedback.categories[f.category] : t.feedback.label}</span> · {f.email ?? "–"} · {f.company} · {moment(f.createdAt)}</p>
                <p className="whitespace-pre-wrap break-words">{f.text}</p>
                <p className="break-all text-xs text-mute">{f.url ?? "–"} · {f.workspaceId}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {reset && <p role="status" className={`mt-4 ${reset === "done" ? "text-accent" : "text-danger"}`}>{reset === "done" ? x.resetDone : reset === "unsure" ? x.resetUnsure : reset}</p>}
      <nav className="mt-8 flex gap-2">{tab("waiting", x.waiting, numbers.waiting)}{tab("active", x.active, numbers.active)}</nav>
      {rows.length === 0 ? (
        <p className="mt-6 text-mute">{x.none}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {rows.map((a) => {
            const isCoach = Boolean(a.email && coachEmails.has(a.email.toLowerCase()));
            return (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{a.email ?? a.person ?? a.id}{a.person && a.email ? <span className="font-normal text-mute"> · {a.person}</span> : null}{isCoach && <span className="ml-2 rounded-full border border-accent px-2 py-0.5 text-xs font-normal text-accent">{x.coaches.badge}</span>}</p>
                <p className="text-mute">
                  {x.since(day(a.createdAt))}
                  {a.access === "active" ? ` · ${x.activeSince(day(a.activatedAt ?? a.createdAt))}` : ""}
                  {" · "}<span className={a.lastSeenAt ? "text-ink" : undefined}>{a.lastSeenAt ? x.lastSeen(moment(a.lastSeenAt)) : x.neverSeen}</span>
                </p>
                <p className="text-mute">
                  {a.answeredAt ? `${t.settings.plan.names[a.wants ?? ""] ?? a.wants}${a.orders != null ? ` · ${x.perMonth(n(a.orders))}` : ""}${a.systems ? ` · ${a.systems}` : ""}` : x.notAnswered}
                </p>
                {a.note && <p className="text-mute">{a.note}</p>}
                {a.pausedAt && <p className="text-danger">{x.pausedSince(day(a.pausedAt))}</p>}
                {a.access === "active" && <p className="text-mute">{t.settings.plan.names[a.plan]} · {a.agentConnected ? x.agentYes : x.agentNo} · {x.objectsWeek(n(a.objectsLastWeek))}{a.unstaffed > 0 && <span className="text-warn"> · {x.unstaffed(n(a.unstaffed))}</span>}{a.advisorMonth > 0 ? ` · ${x.advisorAccount(dollars(a.advisorMonth), dollars(a.advisorToday))}` : ""}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {a.email && <a className="btn" href={`mailto:${a.email}?subject=${encodeURIComponent(x.mailSubject)}&body=${encodeURIComponent(x.mailBody(a.person ?? "", `${base}/login`))}`}>{x.write}</a>}
                {a.access === "active" && a.email && (
                  <details className="relative">
                    <summary className="btn cursor-pointer list-none [&::-webkit-details-marker]:hidden">{x.reset}</summary>
                    <form action={resetAccount} className="card absolute right-0 z-10 mt-2 flex w-72 flex-col gap-3">
                      <input type="hidden" name="id" value={a.id} />
                      <p className="text-mute">{x.resetHint}</p>
                      <label className="flex flex-col gap-1">{x.resetSure}<input name="confirm" required autoComplete="off" placeholder={a.email} className="field py-1" /></label>
                      <div><button className="btn text-danger">{x.resetDo}</button></div>
                    </form>
                  </details>
                )}
                {!(a.email && mine.includes(a.email.toLowerCase())) && (
                  <form action={pause}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="paused" value={a.pausedAt ? "0" : "1"} />
                    <button className="btn">{a.pausedAt ? x.resume : x.pause}</button>
                  </form>
                )}
                {a.access === "active" && (
                  <form action={setPackage}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="plan" value={planOf(a.plan).key === "pro" ? "start" : "pro"} />
                    <button className="btn">{planOf(a.plan).key === "pro" ? x.proOff : x.proOn}</button>
                  </form>
                )}
                {/* One tap makes an account a coach (rule 41): "Coaching" then appears in its account menu. */}
                {a.access === "active" && a.email && (
                  <form action={isCoach ? coachUnmark : coachMark}>
                    <input type="hidden" name="email" value={a.email} />
                    {!isCoach && <input type="hidden" name="name" value={a.person || a.email.split("@")[0]} />}
                    <button className={isCoach ? "btn text-danger" : "btn"}>{isCoach ? x.coaches.unmake : x.coaches.make}</button>
                  </form>
                )}
                {a.access === "waiting" && (
                  <form action={activate}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn-primary">{x.letIn}</button>
                  </form>
                )}
              </div>
            </li>
            );
          })}
        </ul>
      )}

      {/* Every mailbox import, so a stuck one is seen before its owner calls: states and counts only (rule 27). */}
      <section className="mt-10 flex flex-col gap-3">
        <h2 className="text-base font-medium">{x.imports} ({health.imports.length}{health.problems ? ` · ${health.problems} !` : ""})</h2>
        <p className="text-mute">{x.importsHint}</p>
        {health.tickSilent && <p role="alert" className="text-danger">{x.importsTickSilent(health.lastWorkedAt ? moment(health.lastWorkedAt) : "–")}</p>}
        {health.imports.length === 0 ? <p className="text-mute">{x.importsNone}</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {health.imports.map((r) => {
              const bad = ["needs_human", "stalled", "errors", "failed"].includes(r.verdict);
              return (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.company} <span className="font-normal text-mute">· {r.scope}{r.reason ? ` · ${r.reason}` : ""}{r.listing ? ` · ${x.importsListing}` : ""}</span></p>
                    <p className="text-mute">{x.importsLine(n(r.counts.done), n(r.counts.waiting), n(r.counts.failed), n(r.perHour))} · {r.lastArchivedAt ? x.importsLast(moment(r.lastArchivedAt)) : x.importsNever}</p>
                  </div>
                  <span className={bad ? "text-danger" : r.verdict === "throttled" || r.verdict === "paused" ? "text-warn" : "text-ok"}>{x.verdicts[r.verdict]}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Conversations with the advisor that people reported, to be debugged: only these, never the others. */}
      <section className="mt-10 flex flex-col gap-3">
        <h2 className="text-base font-medium">{x.reports} ({reports.length})</h2>
        <p className="text-mute">{x.reportsHint}</p>
        {reports.length === 0 ? <p className="text-mute">{x.reportsNone}</p> : (
          <ul className="flex flex-col gap-3">
            {reports.map((r) => (
              <li key={r.id} className="card flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{r.code} · {r.company} · {r.mode}</span>
                  <span className="text-mute">{moment(r.reportedAt)} · {dollars(r.cost)}</span>
                </div>
                {r.note && <p>{r.note}</p>}
                <details>
                  <summary className="cursor-pointer text-mute hover:text-ink">{x.reportsOpen}</summary>
                  <div className="mt-2"><CopyText value={r.transcript} copy={x.reportsCopy} copied={x.reportsCopied} /></div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
