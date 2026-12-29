import Link from "next/link";
import { Empty, format, Page } from "@/components/ui";
import { ProButton } from "@/components/Pro";
import { proHere } from "@/lib/pro";
import { LiveTicker } from "@/components/LiveTicker";
import { liveRefHref, liveRows } from "@/lib/live-rows";
import { JOURNAL_KINDS, historyHidden, journalLive, journalRead, journalSearch, journalTrace, journalVerify, rawByIds, rawCounts, rawVerify, mailVerify, withRefs } from "@/core/ops";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";

/** A key in the address bar: "kind:key", where the key itself may contain colons (shopify:1001). */
function parseRef(value?: string) {
  const m = /^([a-z][a-z0-9_]*):(.+)$/.exec(value ?? "");
  return m ? { kind: m[1], key: m[2] } : null;
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; ref?: string; view?: string; source?: string; verify?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const kindLabel = t.journal.kind;
  const { q, kind, ref, view, source, verify } = await searchParams;
  const [chain, deliveries, archive] = verify ? await Promise.all([journalVerify(workspace.id), rawVerify(workspace.id), mailVerify(workspace.id)]) : [null, null, null];
  const sourcesView = view === "sources";
  // Live is where the journal opens; a search, a filter, a check or a key asks for the entries themselves.
  const liveView = !ref && (view === "live" || (!view && !q && !kind && !verify));
  const activeKind = JOURNAL_KINDS.find((k) => k === kind);
  const about = parseRef(ref);
  // With a key the page is a timeline of that one thing, straight from the key index; otherwise the newest entries.
  const sourceNames = sourcesView ? [...new Set((await rawCounts(workspace.id)).map((r) => r.source))].sort() : [];
  const activeSource = sourceNames.find((n) => n === source);
  const entries = liveView
    ? []
    : about
    ? await journalTrace(workspace.id, about)
    : sourcesView
      ? await journalRead(workspace.id, { type: "source.received", refs: activeSource ? [{ kind: "source", key: activeSource }] : undefined, limit: 200 })
      : await withRefs(workspace.id, await journalSearch(workspace.id, { query: q, kind: activeKind, limit: 200 }));
  const href = (k?: string) => `/journal?${new URLSearchParams({ view: "entries", ...(q ? { q } : {}), ...(k ? { kind: k } : {}) })}`;
  // Entries about something that came in carry its original, unchanged.
  const rawIds = entries.flatMap((e) => (e.type === "source.received" ? e.refs.filter((r) => r.kind === "raw").map((r) => r.key) : []));
  const originals = new Map((await rawByIds(workspace.id, rawIds)).map((r) => [r.id, r]));
  const originalOf = (e: (typeof entries)[number]) => (e.type === "source.received" ? originals.get(e.refs.find((r) => r.kind === "raw")?.key ?? "") : undefined);
  const refHref = liveRefHref;
  const older = about ? null : await historyHidden(workspace.id);
  const offer = older ? await proHere() : null;
  const live = liveView ? liveRows(await journalLive(workspace.id), locale, t, workspace.timezone) : [];

  return (
    <Page title={t.journal.title} hint={about ? t.journal.historyHint : sourcesView ? t.journal.sourcesHint : liveView ? t.journal.liveHint : t.journal.hint}>
      {about ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            {t.journal.historyOf} <span className="ml-1 rounded-md border border-line bg-panel px-2 py-1 font-mono text-xs">{about.kind} · {about.key}</span>
          </p>
          <Link href="/journal?view=entries" className="text-sm text-mute underline underline-offset-4 hover:text-ink">{t.journal.clear}</Link>
        </div>
      ) : (
        <>
          {/* First what to look at: watch live, read every entry, or what came in. The filters belong to the entries alone. */}
          <nav className="flex flex-wrap gap-2 text-xs">
            {([["live", "/journal", t.journal.live], ["entries", "/journal?view=entries", t.journal.entries], ["sources", "/journal?view=sources", t.journal.sources]] as const).map(([v, to, label]) => {
              const on = v === "live" ? liveView : v === "sources" ? sourcesView : !liveView && !sourcesView;
              return (
                <Link key={v} href={to} aria-current={on ? "page" : undefined} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${on ? "border-ink bg-ink text-bg" : "border-line text-mute hover:text-ink"}`}>
                  {v === "live" && <span className={`inline-block h-1.5 w-1.5 rounded-full ${on ? "bg-bg" : "bg-ok"}`} aria-hidden />}
                  {label}
                </Link>
              );
            })}
          </nav>
          {!liveView && !sourcesView && (
            <>
              <form className="mt-4 flex gap-2">
                <input type="hidden" name="view" value="entries" />
                {activeKind && <input type="hidden" name="kind" value={activeKind} />}
                <input name="q" defaultValue={q} className="field" placeholder={t.journal.placeholder} aria-label={t.journal.placeholder} />
                <button className="btn shrink-0">{t.common.search}</button>
              </form>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {[undefined, ...JOURNAL_KINDS].map((k) => (
                  <Link key={k ?? "all"} href={href(k)} className={`rounded-full border px-3 py-1 ${activeKind === k ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`}>
                    {k ? kindLabel[k] : t.journal.all}
                  </Link>
                ))}
              </div>
            </>
          )}
          {sourcesView && sourceNames.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {sourceNames.map((n) => (
                <Link key={n} href={`/journal?view=sources${n === activeSource ? "" : `&source=${encodeURIComponent(n)}`}`} className={`rounded-full border px-3 py-1 font-mono ${n === activeSource ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`}>{n}</Link>
              ))}
            </div>
          )}
        </>
      )}

      {liveView ? (
        <div className="mt-6">
          <LiveTicker rows={live} t={{ live: t.journal.liveNow, fullscreen: t.journal.fullscreen, leave: t.journal.leaveFullscreen, empty: t.journal.empty, reason: t.journal.reason }} />
        </div>
      ) : (<>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute">
        <Link href="/journal?verify=1" className="underline underline-offset-4 hover:text-ink">{t.journal.verify}</Link>
        {chain && <span role="status" className={chain.intact ? "text-ink" : "text-danger"}>{chain.intact ? t.journal.intact(chain.entries) : t.journal.broken(chain.brokenAt ?? 0)}</span>}
        {chain?.head && <span className="font-mono" title={t.journal.headHint}>{chain.head.slice(0, 16)}…</span>}
        {deliveries && (
          <span role="status" className={deliveries.intact ? "text-ink" : "text-danger"}>
            {deliveries.intact ? t.journal.deliveriesIntact(deliveries.checked) : t.journal.deliveriesChanged(deliveries.changedCount)}
            {deliveries.unsealed > 0 && ` ${t.journal.deliveriesUnsealed(deliveries.unsealed)}`}
            {deliveries.erased > 0 && ` ${t.journal.deliveriesErased(deliveries.erased)}`}
          </span>
        )}
        {archive && archive.messages > 0 && (
          <span role="status" className={archive.intact ? "text-ink" : "text-danger"}>
            {archive.intact ? t.journal.mailIntact(archive.messages, archive.batches, archive.originalsChecked) : t.journal.mailChanged(archive.broken.length)}
          </span>
        )}
      </p>

      <div className="mt-6">
        {entries.length === 0 ? (
          <Empty>{t.journal.empty}</Empty>
        ) : (
          <ol className="divide-y divide-line border-y border-line text-sm">
            {entries.map((e) => (
              <li key={e.id} className="py-3">
                <div className="flex items-baseline gap-3">
                  <span className="w-24 shrink-0 font-mono text-xs text-mute">{f.when(e.at)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words">{e.summary}</p>
                    <p className="mt-0.5 text-xs text-mute">
                      {kindLabel[e.kind] ?? e.kind} · {f.actor(e.actor)}
                      {e.type && <span className="ml-2 font-mono">{e.type}</span>}
                    </p>
                    {typeof (e.details as { reason?: unknown } | null)?.reason === "string" && (
                      <p className="mt-1 text-xs"><span className="text-mute">{t.journal.reason}: </span>{(e.details as { reason: string }).reason}</p>
                    )}
                    {typeof (e.details as { because?: unknown } | null)?.because === "string" && (
                      <p className="mt-1 text-xs text-mute">{t.journal.because} <Link href={`/journal?ref=${encodeURIComponent((e.details as { because: string }).because)}`} className="underline underline-offset-4 hover:text-ink">{t.journal.approval}</Link></p>
                    )}
                    {e.refs.length > 0 && (
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {e.refs.map((r) => {
                          const current = about?.kind === r.kind && about.key === r.key;
                          return (
                            <Link key={`${r.kind}:${r.key}`} href={refHref(r)} aria-current={current ? "true" : undefined} className={`max-w-full truncate rounded-md border px-1.5 py-0.5 font-mono text-[11px] ${current ? "border-mute text-ink" : "border-line text-mute hover:border-mute hover:text-ink"}`}>
                              {r.kind} · {r.key}
                            </Link>
                          );
                        })}
                      </p>
                    )}
                    {originalOf(e) && (
                      <details className="mt-1" open={sourcesView && entries.length <= 3}>
                        <summary className="cursor-pointer text-xs text-mute hover:text-ink">{t.journal.original}</summary>
                        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-panel p-3 font-mono text-xs text-mute">{JSON.stringify(originalOf(e)!.payload, null, 2)}</pre>
                        <p className="mt-1.5 flex flex-wrap gap-4 text-xs">
                          {typeof (originalOf(e)!.payload as { originalFileId?: unknown })?.originalFileId === "string" && (
                            <a href={`/api/files/${(originalOf(e)!.payload as { originalFileId: string }).originalFileId}`} className="text-mute underline underline-offset-4 hover:text-ink">{t.journal.openOriginal}</a>
                          )}
                          {workspace.apps.includes("sources") && <Link href={`/data?c=_incoming&source=${encodeURIComponent(originalOf(e)!.source)}`} className="text-mute underline underline-offset-4 hover:text-ink">{t.journal.inData}</Link>}
                        </p>
                      </details>
                    )}
                    {e.details != null && e.type !== "source.received" && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-mute hover:text-ink">{t.journal.details}</summary>
                        <pre className="mt-2 overflow-x-auto rounded-lg bg-panel p-3 font-mono text-xs text-mute">{JSON.stringify(e.details, null, 2)}</pre>
                      </details>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      </>)}
      {/* What the package does not show stands where the list ends: that it is kept, how much it is, and the way to it. */}
      {older && !about && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line p-4 text-sm">
          <p>{(() => { const day = older.start.toLocaleDateString(intlLocale(locale), { timeZone: workspace.timezone }); return older.count === 1 ? t.pro.hiddenOne(day) : t.pro.hidden(f.num(older.count), day); })()}</p>
          {offer && <ProButton reason="history">{t.pro.hiddenShow}</ProButton>}
        </div>
      )}
    </Page>
  );
}

/** The ticker's lines: an event in the journal's own words with who did it, a count where many entries came at once. */
