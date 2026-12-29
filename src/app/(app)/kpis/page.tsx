import { ActionForm } from "@/components/ActionForm";
import Link from "next/link";
import { CircleAlert, Star } from "lucide-react";
import { KpiChart } from "@/components/KpiChart";
import { Spark } from "@/components/Spark";
import { Empty, format, Page } from "@/components/ui";
import { Expert, Group, Row, Status } from "@/components/List";
import { aheadView, kpiOverview, skillList } from "@/core/ops";
import { AheadCard } from "@/components/Ahead";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";
import { addKpis, deskKpi, removeKpi, setKpiTarget } from "../actions";

const RANGES = ["30", "90", "365", "all"] as const;

export default async function KpisPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.kpis;
  const wanted = (await searchParams).range;
  const range = RANGES.find((r) => r === wanted) ?? "90";
  const kpis = await kpiOverview(workspace.id, 2000, { days: range === "all" ? undefined : Number(range) });
  const skills = await skillList(workspace.id, { activeOnly: true });
  const ahead = await aheadView(workspace.id);
  const hit = (k: (typeof kpis)[number]) => { const latest = k.history.at(-1); return latest && k.target !== null ? (k.direction === "up" ? latest.value >= k.target : latest.value <= k.target) : null; };
  const missed = kpis.filter((k) => hit(k) === false).length;

  return (
    <Page
      title={x.title}
      hint={x.hint}
    >
      <div className="mb-6 flex justify-end">
          <nav className="inline-flex rounded-lg border border-line bg-panel p-1 text-sm">
          {RANGES.map((r) => (
            <Link key={r} href={`/kpis?range=${r}`} aria-current={r === range ? "true" : undefined} className={`rounded-md px-3 py-1 ${r === range ? "bg-bg text-ink" : "text-mute hover:text-ink"}`}>
              {x.range[r]}
            </Link>
          ))}
        </nav>
      </div>

      {kpis.length === 0 ? (
        <div>
          <Empty>
            <span className="block">{x.empty}</span>
            <ActionForm action={addKpis} success={t.common.added} className="mt-4">
              <button name="standard" value="1" className="btn-primary">{x.loadStandard}</button>
            </ActionForm>
          </Empty>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Status alert={missed > 0}>{x.status(kpis.length, kpis.filter((k) => k.history.length > 0).length, missed)}</Status>
          <p className="-mt-3 text-xs text-mute">{x.deskHint}</p>
          {[...Map.groupBy(kpis, (k) => k.category ?? "custom")].map(([category, list]) => (
            <Group key={category} title={x.category[category] ?? category}>
              {list.map((k) => {
                const latest = k.history.at(-1);
                const onTarget = hit(k);
                const goal = k.target === null ? null : `${k.direction === "up" ? "≥" : "≤"} ${f.num(k.target)}${k.unit ? ` ${k.unit}` : ""}`;
                const hint = ahead?.hints.find((h) => h.about.kind === "kpi" && h.about.key === k.key);
                const used = skills.filter((sk) => sk.kpis.includes(k.key));
                return (
                  <Row
                    key={k.id}
                    title={k.name}
                    sub={hint?.state === "ready" ? <span className="text-accent">{t.ahead.from}</span> : goal ? `${x.target} ${goal}${onTarget === null ? "" : ` · ${onTarget ? x.hit : x.miss}`}` : <><CircleAlert size={13} className="mr-1 inline-block -translate-y-px text-warn" aria-hidden />{x.noTarget}</>}
                    right={<>
                      {/* Three fixed columns, the same in every row: the trend, the number right-aligned, its unit. */}
                      <span className="block h-6 w-24 max-sm:hidden">{k.history.length > 1 && <Spark values={k.history.map((p) => p.value)} />}</span>
                      <span className={`w-16 text-right tabular-nums ${latest ? (onTarget === false ? "font-medium text-danger" : "font-medium") : "text-mute"}`}>{latest ? f.num(latest.value) : "–"}</span>
                      <span title={k.unit || undefined} className="w-24 truncate text-left text-xs text-mute max-sm:w-16">{latest ? k.unit : ""}</span>
                      {/* The star marks what lies on the desk, one click in the line itself. */}
                      <ActionForm action={deskKpi} success={t.common.saved} className="flex">
                        <input type="hidden" name="key" value={k.key} />
                        <input type="hidden" name="on" value={k.onDesk ? "0" : "1"} />
                        <button aria-pressed={k.onDesk} aria-label={`${k.name}: ${k.onDesk ? x.offDesk : x.onDesk}`} title={k.onDesk ? x.offDesk : x.onDesk} className={`cursor-pointer p-1.5 ${k.onDesk ? "text-accent" : "text-mute hover:text-ink"}`}><Star size={15} aria-hidden className={k.onDesk ? "fill-current" : ""} /></button>
                      </ActionForm>
                    </>}
                  >
                    {hint && <div className="mb-4 max-w-xl"><AheadCard hint={hint} t={t} locale={locale} /></div>}
                    <p className="text-mute">
                      {onTarget === null ? (latest ? x.noTarget : x.noValue) : onTarget ? x.hit : x.miss}
                      {latest && ` · ${x.asOf} ${f.when(latest.at)}`}
                      {latest && ` · ${x.origin[latest.origin === "reported" ? (latest.actor?.startsWith("human:") ? "reportedYou" : "reportedAi") : latest.origin]}`}
                    </p>
                    {k.counts && <p className="mt-1 text-xs text-mute">{x.counts(k.counts.contract, k.counts.field, k.counts.is.join(" / "))}</p>}
                            {k.history.length > 1 ? (
                              <KpiChart label={x.chartLabel(k.name, k.history.length)} locale={intlLocale(locale)} unit={k.unit} target={k.target} points={k.history.map((p) => ({ at: p.at.toISOString(), value: p.value }))} />
                            ) : (
                              <p className="mt-2 text-xs text-mute">{x.chartEmpty}</p>
                            )}
                    <div className="mt-4 text-mute">
                            <ActionForm action={setKpiTarget} success={t.common.saved} className="flex flex-wrap items-center gap-2">
                              <input type="hidden" name="key" value={k.key} />
                              <label htmlFor={`t-${k.key}`}>{x.target} ({k.direction === "up" ? x.atLeast : x.atMost})</label>
                              <input id={`t-${k.key}`} name="target" inputMode="decimal" defaultValue={k.ownTarget ?? ""} className="field w-16 px-2 py-1 text-xs" />
                              {k.unit}
                              <button className="btn px-2 py-1 text-xs">{t.common.save}</button>
                            </ActionForm>
                            {k.band && <p className="mt-2 text-xs">{x.pathNow(k.band.worst === null ? "–" : f.num(k.band.worst), k.band.base === null ? "–" : f.num(k.band.base), k.band.best === null ? "–" : f.num(k.band.best))} · <Link href="/journey?v=paths" className="underline underline-offset-4 hover:text-ink">{x.toPaths}</Link></p>}
                    </div>
                    <Expert label={t.common.expert}>
                      <div className="flex flex-col gap-3 text-xs text-mute">
                            {used.length > 0 && (
                              <p>{x.skills}: {used.map((sk, i) => <span key={sk.key}>{i > 0 && ", "}<Link href={`/skills?s=${sk.key}`} className="underline underline-offset-4 hover:text-ink">{sk.name}</Link></span>)}</p>
                            )}
                        {k.history.length > 1 && (
                          <details>
                            <summary className="cursor-pointer hover:text-ink">{x.table}</summary>
                                <table className="mt-2 w-full tabular-nums">
                                  <tbody>
                                    {k.history.slice().reverse().map((p, i) => (
                                      <tr key={i} className="border-t border-line">
                                        <td className="py-1">{f.when(p.at)}</td>
                                        <td className="py-1 text-right text-ink">{f.num(p.value)} {k.unit}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                          </details>
                        )}
                        <span>{t.rules.key}: <code className="font-mono">{k.key}</code></span>
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <Link href={`/journal?ref=${encodeURIComponent(`kpi:${k.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.inJournal}</Link>
                              <ActionForm action={removeKpi} success={t.common.removed} className="inline">
                                <input type="hidden" name="key" value={k.key} />
                                <button className="cursor-pointer underline underline-offset-4 hover:text-ink">{x.remove}</button>
                              </ActionForm>
                            </div>
                      </div>
                    </Expert>
                  </Row>
                );
              })}
            </Group>
          ))}
        </div>
      )}
    </Page>
  );
}
