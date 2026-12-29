import Link from "next/link";
import { Empty, format, Page } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { rebuildState } from "../actions";
import { rawBrowse, rawCounts, skillList, skillsForSource } from "@/core/ops";
import { JournalLens } from "@/components/JournalLens";
import { lensCheck } from "../lens-check";
import { getI18n } from "@/i18n";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/session";

const INBOX = "_incoming";
const tone: Record<string, string> = { pending: "text-accent", processed: "text-mute", rejected: "text-danger" };

type Attachment = { filename?: string; fileId?: string };
const attachmentsOf = (payload: unknown): Attachment[] => {
  const list = (payload as { attachments?: unknown } | null)?.attachments;
  return Array.isArray(list) ? (list as Attachment[]).filter((a) => a && typeof a.filename === "string") : [];
};

/** One readable line for a raw item: emails by subject and sender, everything else by its first fields. */
function gist(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  if (typeof p.subject === "string" || typeof p.from === "string") return { title: String(p.subject || "–"), sub: String(p.from ?? "") };
  if (typeof p.text === "string") return { title: p.text.slice(0, 120), sub: "" };
  const plain = Object.entries(p).filter(([, v]) => v != null && typeof v !== "object").slice(0, 4);
  return { title: plain.map(([k, v]) => `${k}: ${v}`).join(" · ").slice(0, 160) || "…", sub: "" };
}

export default async function DataPage({ searchParams }: { searchParams: Promise<{ c?: string; q?: string; source?: string; status?: string; check?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.data;
  if (!workspace.apps.includes("sources")) redirect("/apps");
  const { q, source, status, check } = await searchParams;
  const rawCount = await rawCounts(workspace.id);
  const checked = check ? await lensCheck("sources", workspace.id, t.lens) : null;
  const chip = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`;

  return (
    <Page title={t.apps.items.sources.name} hint={x.incomingHint}>
      <div>
        <JournalLens texts={t.lens} what={t.lens.what.sources} checkHref={`/data?${new URLSearchParams({ ...(q ? { q } : {}), ...(source ? { source } : {}), ...(status ? { status } : {}), check: "1" })}`} findings={checked?.findings}>
          {checked && !checked.stateMatches && (
            <ActionForm action={rebuildState} success={x.rebuilt}><button className="cursor-pointer underline underline-offset-4 hover:text-ink">{x.rebuild}</button></ActionForm>
          )}
        </JournalLens>
      </div>


      <Incoming workspaceId={workspace.id} counts={rawCount} source={source} status={status} q={q} x={x} search={t.common.search} when={f.when} chip={chip} />
    </Page>
  );
}

type Texts = Awaited<ReturnType<typeof getI18n>>["t"]["data"];

async function Incoming({ workspaceId, counts, source, status, q, x, search, when, chip }: { workspaceId: string; counts: Awaited<ReturnType<typeof rawCounts>>; source?: string; status?: string; q?: string; x: Texts; search: string; when: (d: Date) => string; chip: (on: boolean) => string }) {
  const sources = [...new Set(counts.map((r) => r.source))].sort();
  const activeSource = sources.find((s) => s === source);
  const activeStatus = ["pending", "processed", "rejected"].find((s) => s === status);
  const [items, skills] = await Promise.all([rawBrowse(workspaceId, { source: activeSource, status: activeStatus, query: q }), skillList(workspaceId, { activeOnly: true })]);
  const href = (next: { source?: string; status?: string }) => {
    const p = new URLSearchParams({ c: INBOX });
    const merged = { source: activeSource, status: activeStatus, q, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/data?${p}`;
  };
  const n = (s?: string, st?: string) => counts.filter((r) => (!s || r.source === s) && (!st || r.status === st)).reduce((sum, r) => sum + r.count, 0);

  return (
    <>
      <form className="mt-4 flex gap-2">
        <input type="hidden" name="c" value={INBOX} />
        {activeSource && <input type="hidden" name="source" value={activeSource} />}
        {activeStatus && <input type="hidden" name="status" value={activeStatus} />}
        <input name="q" defaultValue={q} className="field" placeholder={x.placeholder} aria-label={x.placeholder} />
        <button className="btn shrink-0">{search}</button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        <div className="flex flex-wrap gap-2">
          <Link href={href({ source: undefined })} className={chip(!activeSource)}>{x.allSources}</Link>
          {sources.map((s) => <Link key={s} href={href({ source: s })} className={chip(s === activeSource)}>{s} <span className="ml-1 tabular-nums">{n(s, activeStatus)}</span></Link>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={href({ status: undefined })} className={chip(!activeStatus)}>{x.allStatus}</Link>
          {["pending", "processed", "rejected"].map((s) => <Link key={s} href={href({ status: s })} className={chip(s === activeStatus)}>{x.status[s]} <span className="ml-1 tabular-nums">{n(activeSource, s)}</span></Link>)}
        </div>
      </div>

      <div className="mt-6">
        {items.length === 0 ? (
          <Empty>{q || activeSource || activeStatus ? x.none : x.incomingEmpty}</Empty>
        ) : (
          <ul className="divide-y divide-line border-y border-line text-sm">
            {items.map((r) => {
              const g = gist(r.payload);
              return (
                <li key={r.id} className="py-3">
                  <details>
                    <summary className="flex cursor-pointer list-none items-baseline gap-3 [&::-webkit-details-marker]:hidden">
                      <span className="w-24 shrink-0 font-mono text-xs text-mute">{when(r.receivedAt)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{g.title}</span>
                        <span className="block truncate text-xs text-mute">{[r.source, g.sub, r.note].filter(Boolean).join(" · ")}</span>
                        {r.status === "pending" && skillsForSource(skills, r.source).length > 0 && (
                          <span className="block truncate text-xs text-mute">{x.handledBy}: {skillsForSource(skills, r.source).map((k) => k.name).join(", ")}</span>
                        )}
                      </span>
                      <span className={`shrink-0 text-xs ${tone[r.status] ?? "text-mute"}`}>{x.status[r.status] ?? r.status}</span>
                    </summary>
                    {attachmentsOf(r.payload).length > 0 && (
                      <p className="mt-3 flex flex-wrap gap-2 text-xs">
                        {attachmentsOf(r.payload).map((a, i) =>
                          a.fileId ? <a key={i} href={`/api/files/${a.fileId}`} className="rounded-md border border-line px-2 py-1 hover:border-mute">{a.filename}</a> : <span key={i} className="rounded-md border border-dashed border-line px-2 py-1 text-mute">{a.filename}</span>,
                        )}
                      </p>
                    )}
                    <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-panel p-3 font-mono text-xs text-mute">{JSON.stringify(r.payload, null, 2)}</pre>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
