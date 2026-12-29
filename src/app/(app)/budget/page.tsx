import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { BudgetEntries } from "@/components/BudgetEntries";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { format, Page, Reason } from "@/components/ui";
import { NewDialog } from "@/components/NewDialog";
import { budgetChoices, budgetView } from "@/core/ops";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";
import { addExpense, saveRule, setBudget } from "../actions";

const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

/** One line that shows a limit and what stands against it: out, promised, planned. Colours are tokens only. */
function Bar({ spent, committed, planned, limit, label }: { spent: number; committed: number; planned: number; limit: number | null; label: string }) {
  const scale = Math.max(limit ?? 0, spent + committed + planned, 1);
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / scale) * 100))}%`;
  const over = limit !== null && spent + committed > limit;
  return (
    <span role="img" aria-label={label} className="relative block h-1.5 w-24 overflow-hidden rounded-full bg-line max-sm:hidden">
      <span className="flex h-full">
        <span className={over ? "bg-danger" : "bg-ink"} style={{ width: pct(spent) }} />
        <span className={`${over ? "bg-danger" : "bg-ink"} opacity-50`} style={{ width: pct(committed) }} />
        <span className="bg-mute opacity-40" style={{ width: pct(planned) }} />
      </span>
      {limit !== null && limit < scale && <span className="absolute inset-y-0 w-px bg-ink" style={{ left: pct(limit) }} />}
    </span>
  );
}

/** What may be spent, what has gone out and what it will come to: in all, per category and per project, for one month. */
export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.budget;
  const wanted = (await searchParams).m;
  const b = await budgetView(workspace.id, { month: wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : undefined });
  const money = f.money;
  const choices = await budgetChoices(workspace.id);
  const unit = b.unit;
  const monthName = new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${b.month}-01T12:00:00Z`));
  const past = b.month < b.thisMonth;
  const nav = "flex h-8 w-7 items-center justify-center rounded-md text-mute hover:bg-panel hover:text-ink";
  /** A budget of zero is not "no money": it says to ask every time. */
  const amount = (limit: number | null, u: string) => (limit === null ? x.noLimit : limit === 0 ? x.alwaysAsk : money(limit, u));
  const facts = (m: { limit: number | null; spent: number; committed: number; planned: number; expected?: number; left?: number | null; forecast: number | null }, u: string, noBudget = false) => (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
      {!noBudget && <Fact label={x.limit}>{amount(m.limit, u)}</Fact>}
      <Fact label={x.spent}>{money(m.spent, u)}</Fact>
      <Fact label={x.committed}>{money(m.committed, u)}</Fact>
      <Fact label={x.planned}>{money(m.planned, u)}</Fact>
      {m.expected ? <Fact label={x.expected}>{money(m.expected, u)}</Fact> : null}
      {m.left != null && m.limit !== 0 && <Fact label={x.left}><span className={m.left < 0 ? "text-danger" : ""}>{money(m.left, u)}</span></Fact>}
      {m.forecast !== null && <Fact label={x.forecast}><span className={m.limit ? (m.forecast > m.limit ? "text-danger" : "") : ""}>{money(m.forecast, u)}</span></Fact>}
    </dl>
  );
  type Line = NonNullable<typeof b.cap>;
  const lines = [...(b.cap ? [b.cap] : []), ...b.budgets];
  // A budget of zero is exceeded by design: everything in it was asked for. It is not counted as a breach.
  const over = lines.filter((p) => p.over && p.limit !== 0).length;
  const willBeOver = lines.filter((p) => p.willBeOver && !p.over && p.limit !== 0).length;
  const head = b.cap ?? b.total;
  const budgetRow = (p: Line, hint: string | null) => {
    const extra = [p.committed > 0 ? x.promisedShort(money(p.committed, p.unit)) : null, p.planned > 0 ? x.plannedShort(money(p.planned, p.unit)) : null].filter(Boolean).join(" · ");
    const ask = p.limit === 0;
    return (
      <Row
        key={p.key}
        title={p.name}
        sub={ask ? x.subAsk(money(p.spent, p.unit), extra || null) : x.sub(money(p.spent, p.unit), amount(p.limit, p.unit), extra || null)}
        right={<>
          {!ask && <Bar spent={p.spent} committed={p.committed} planned={p.planned} limit={p.limit} label={x.barLabel(money(p.spent, p.unit), money(p.committed, p.unit), money(p.planned, p.unit), amount(p.limit, p.unit))} />}
          <span className={`w-28 text-xs tabular-nums ${ask ? "text-mute" : p.left !== null && p.left < 0 ? "font-medium text-danger" : p.willBeOver ? "text-warn" : "text-mute"}`}>
            {ask ? x.alwaysAsk : p.left === null ? "" : p.left < 0 ? x.overShort(money(-p.left, p.unit)) : p.willBeOver && p.forecast !== null ? x.forecastOver(money(p.forecast, p.unit)) : x.leftShort(money(p.left, p.unit))}
          </span>
        </>}
      >
        {facts(p, p.unit)}
        {hint && <p className="mt-3 text-xs text-mute">{hint}</p>}
        {!p.armed && <p className="mt-3 text-xs text-warn">{x.notEnforced}</p>}
        <BudgetEntries budget={p.key} month={b.month} t={{ loading: x.loading, entries: x.entries, none: x.noEntries, history: x.history }} />
        {!past && (
          <ActionForm action={saveRule} success={t.common.saved} className="mt-4 flex flex-wrap items-end gap-2">
            <input type="hidden" name="key" value={p.key} />
            <input type="hidden" name="kind" value="value" />
            <input type="hidden" name="title" value={p.title} />
            <label className="flex w-36 flex-col gap-1 text-xs text-mute">{x.change}<input name="value" inputMode="decimal" defaultValue={p.limit ?? ""} required title={x.changeHint} className="field" /></label>
            <span className="pb-2 text-mute">{p.unit}</span>
            <Reason label={t.common.reason} className="max-w-xs" />
            <button className="btn">{t.common.save}</button>
          </ActionForm>
        )}
        <Expert label={t.common.expert}>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
            <span>{t.rules.key}: <code className="font-mono">{p.key}</code></span>
            {p.category && <span>{x.eCategory}: <code className="font-mono">{p.category}</code></span>}
            <Link href="/rules" className="underline underline-offset-4 hover:text-ink">{x.rule}</Link>
            <Link href={`/journal?ref=${encodeURIComponent(`rule:${p.key}`)}`} className="underline underline-offset-4 hover:text-ink">{t.rules.history}</Link>
          </p>
        </Expert>
      </Row>
    );
  };

  return (
    <Page
      title={x.title}
      hint={x.hint}
      action={
        <NewDialog label={x.new} close={t.common.close} wide>
          <h3 className="text-sm font-medium">{x.nBudget}</h3>
          <p className="mt-1 text-sm text-mute">{x.nBudgetHint}</p>
          <ActionForm action={setBudget} success={t.common.added} reset className="mt-3 flex flex-wrap items-end gap-3 text-sm">
            <label className="flex min-w-48 flex-1 flex-col gap-1">{x.nName}<input name="budget" required maxLength={60} list="budget-suggestions" placeholder={x.nNameHint} className="field" /></label>
            <datalist id="budget-suggestions">{choices.suggestions.map((c) => <option key={c.key} value={c.name} />)}</datalist>
            <label className="flex w-36 flex-col gap-1">{x.nAmount} ({unit})<input name="value" inputMode="decimal" required className="field" /></label>
            <button className="btn-primary">{x.add}</button>
          </ActionForm>

          <h3 className="mt-8 border-t border-line pt-5 text-sm font-medium">{x.nExpense}</h3>
          <p className="mt-1 text-sm text-mute">{x.nExpenseHint}</p>
          <ActionForm action={addExpense} success={t.common.added} reset className="mt-3 flex flex-col gap-3 text-sm">
            <label className="flex flex-col gap-1">{x.eWhat}<input name="what" required maxLength={200} className="field" /></label>
            <div className="flex flex-wrap gap-3">
              <label className="flex min-w-48 flex-1 flex-col gap-1">{x.eCategory}<select name="category" required className="field">{choices.categories.map((c) => <option key={c.value} value={c.value}>{c.name}</option>)}</select></label>
              <label className="flex w-32 flex-col gap-1">{x.eAmount} ({unit})<input name="amount" inputMode="decimal" required className="field" /></label>
              <label className="flex flex-col gap-1">{x.eDay}<input type="date" name="day" defaultValue={b.today} className="field date" /></label>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="flex min-w-48 flex-1 flex-col gap-1">{x.eVendor}<input name="vendor" maxLength={120} className="field" /></label>
              {choices.projects.length > 0 && <label className="flex min-w-48 flex-1 flex-col gap-1">{x.eProject}<select name="project" className="field"><option value="">{x.eNoProject}</option>{choices.projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <label className="flex items-center gap-2"><input type="radio" name="status" value="spent" defaultChecked /> {x.ePaid}</label>
              <label className="flex items-center gap-2"><input type="radio" name="status" value="planned" /> {x.ePlanned}</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="recurring" /> {x.eRecurring}</label>
            </div>
            <div><button className="btn">{x.eSave}</button></div>
          </ActionForm>
          <p className="mt-6 text-sm text-mute">{x.nProject} <Link href="/projects" className="underline underline-offset-4 hover:text-ink">{x.nProjectLink}</Link></p>
        </NewDialog>
      }
    >
      <div className="mb-6 flex">
        <nav className="flex items-center text-sm" aria-label={monthName}>
          <Link href={`/budget?m=${shift(b.month, -1)}`} aria-label={x.prev} title={x.prev} className={nav}><ChevronLeft size={16} /></Link>
          <Link href="/budget" title={x.thisMonth} className="min-w-28 rounded-md px-1 py-1 text-center hover:bg-panel">{monthName}</Link>
          {b.month <= b.thisMonth ? <Link href={`/budget?m=${shift(b.month, 1)}`} aria-label={x.next} title={x.next} className={nav}><ChevronRight size={16} /></Link> : <span className="h-8 w-7" />}
        </nav>
      </div>
      <div className="flex flex-col gap-6">
        <Status alert={over > 0 || willBeOver > 0 || b.unbudgeted.length > 0}>
          {x.status({ spent: money(head.spent, unit), limit: b.cap && b.cap.limit ? money(b.cap.limit, unit) : null, committed: head.committed > 0 ? money(head.committed, unit) : "", over, willBeOver, loose: b.unbudgeted.length, past })}
        </Status>

        {b.cap ? (
          <Group title={x.total}>{budgetRow(b.cap, x.totalHint)}</Group>
        ) : (
          <section>
            <h2 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.total}</h2>
            <div className="card text-sm">
              {facts(b.total, unit, true)}
              {!past && (
                <>
                  <p className="mt-4 font-medium">{x.setTotal}</p>
                  <p className="mt-1 text-mute">{x.setTotalHint}</p>
                  <ActionForm action={setBudget} success={t.common.saved} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="budget" value="total" />
                    <label className="flex w-40 flex-col gap-1 text-xs text-mute">{x.nAmount} ({unit})<input name="value" inputMode="decimal" required className="field" /></label>
                    <button className="btn-primary">{x.add}</button>
                  </ActionForm>
                </>
              )}
            </div>
          </section>
        )}

        {b.budgets.length > 0 ? (
          <Group title={x.budgets}>{b.budgets.map((p) => budgetRow(p, null))}</Group>
        ) : (
          <section>
            <h2 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.budgets}</h2>
            <p className="text-sm text-mute">{x.noBudgets}</p>
          </section>
        )}

        {b.unbudgeted.length > 0 && (
          <Group title={x.unbudgeted}>
            {b.unbudgeted.map((u) => (
              <Row key={u.key} title={u.name} sub={x.subAsk(money(u.spent + u.committed, unit), u.planned > 0 ? x.plannedShort(money(u.planned, unit)) : null)} right={<Tag tone="warn">{x.project.none}</Tag>}>
                {facts({ limit: null, spent: u.spent, committed: u.committed, planned: u.planned, forecast: null }, unit, true)}
                <p className="mt-3 text-xs text-mute">{x.unbudgetedHint}</p>
                <BudgetEntries budget={u.key} month={b.month} t={{ loading: x.loading, entries: x.entries, none: x.noEntries, history: x.history }} />
                {!past && (
                  <ActionForm action={setBudget} success={t.common.saved} className="mt-4 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="budget" value={u.name} />
                    <label className="flex w-44 flex-col gap-1 text-xs text-mute">{x.giveBudget}<input name="value" inputMode="decimal" required className="field" /></label>
                    <span className="pb-2 text-mute">{unit}</span>
                    <button className="btn">{x.add}</button>
                  </ActionForm>
                )}
              </Row>
            ))}
          </Group>
        )}

        {b.projects.length > 0 && (
          <Group title={x.projects}>
            {b.projects.map((p) => {
              const counted = p.spent + p.committed;
              return (
                <Row
                  key={p.id}
                  title={p.title}
                  sub={x.project.sub(money(counted, unit), p.budget === null ? null : money(p.budget, unit))}
                  right={<>
                    <Bar spent={p.spent} committed={p.committed} planned={p.planned} limit={p.budget} label={x.barLabel(money(p.spent, unit), money(p.committed, unit), money(p.planned, unit), p.budget === null ? x.project.none : money(p.budget, unit))} />
                    <span className={`w-28 text-xs tabular-nums ${p.over ? "font-medium text-danger" : "text-mute"}`}>{p.left === null ? x.project.none : p.left < 0 ? x.overShort(money(-p.left, unit)) : x.leftShort(money(p.left, unit))}</span>
                  </>}
                >
                  {facts({ limit: p.budget, spent: p.spent, committed: p.committed, planned: p.planned, left: p.left, forecast: counted + p.planned }, unit, p.budget === null)}
                  <p className="mt-3 text-xs"><Link href="/projects" className="text-mute underline underline-offset-4 hover:text-ink">{x.project.open}</Link></p>
                  <Expert label={t.common.expert}>
                    <p className="text-xs"><Link href={`/journal?ref=${encodeURIComponent(`project:${p.id}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{t.projects.history}</Link></p>
                  </Expert>
                </Row>
              );
            })}
          </Group>
        )}

        {b.day && (
          <Group title={x.safeguard}>
            <Row
              title={x.safeguardName}
              sub={x.safeguardSub(money(b.day.counted, b.day.unit), amount(b.day.limit, b.day.unit))}
              right={b.day.limit !== null && b.day.counted > b.day.limit ? <Tag tone="danger">{x.overShort(money(b.day.counted - b.day.limit, b.day.unit))}</Tag> : undefined}
            >
              <p className="text-mute">{x.safeguardHint}</p>
              {!b.day.armed && <p className="mt-3 text-xs text-warn">{x.notEnforced}</p>}
              <ActionForm action={saveRule} success={t.common.saved} className="mt-4 flex flex-wrap items-end gap-2">
                <input type="hidden" name="key" value={b.day.key} />
                <input type="hidden" name="kind" value="value" />
                <input type="hidden" name="title" value={b.day.title} />
                <label className="flex w-36 flex-col gap-1 text-xs text-mute">{x.changeDay}<input name="value" inputMode="decimal" defaultValue={b.day.limit ?? ""} required className="field" /></label>
                <span className="pb-2 text-mute">{b.day.unit}</span>
                <Reason label={t.common.reason} className="max-w-xs" />
                <button className="btn">{t.common.save}</button>
              </ActionForm>
              <Expert label={t.common.expert}>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                  <span>{t.rules.key}: <code className="font-mono">{b.day.key}</code></span>
                  <Link href={`/journal?ref=${encodeURIComponent(`day:${b.today}`)}`} className="underline underline-offset-4 hover:text-ink">{t.rules.history}</Link>
                </p>
              </Expert>
            </Row>
          </Group>
        )}
        <p className="max-w-3xl text-xs text-mute">{past ? x.seenHint : `${x.forecastHint} ${x.seenHint}`}</p>
      </div>
    </Page>
  );
}
