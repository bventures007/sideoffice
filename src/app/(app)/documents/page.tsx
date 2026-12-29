import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { HangOn, type HangOnGroup } from "@/components/FileUpload";
import { Markdown } from "@/components/Markdown";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { VoiceField } from "@/components/Voice";
import { Empty, format, Page, Reason } from "@/components/ui";
import { contractTitle } from "../books/shared";
import { DOCUMENT_KINDS, toCsv, type Cell, type Table } from "@/core/documents";
import { contractList, documentGet, documentList, fileHomes, projectList, recordRecent, skillList } from "@/core/ops";
import type { Ref } from "@/core/refs";
import { getI18n } from "@/i18n";
import { NoteToAi } from "@/components/NoteToAi";
import { requireWorkspace } from "@/lib/session";
import { attachDocument, removeDocument, saveDocument } from "../actions";

const GROUPS = ["project", "item", "object", "skill", "none"] as const;
const groupOf = (r: Ref): (typeof GROUPS)[number] => (r.kind === "project" || r.kind === "item" || r.kind === "skill" ? r.kind : "object");
/** Rows a page shows of a table; the download holds all of them. */
const SHOWN_ROWS = 200;

/**
 * A table as it is read on the page, in the shape a spreadsheet has: a grid of narrow rows, one line each,
 * the header row and the row numbers kept in view, numbers to the right. A long cell is cut off; clicked (or
 * reached with the keyboard) its whole text opens above the grid, which never moves, and its title shows it on hover.
 */
function TableView({ table, more, num, yes, no }: { table: Table; more: (shown: number, of: number) => string; num: (n: number) => string; yes: string; no: string }) {
  const rows = table.rows.slice(0, SHOWN_ROWS);
  // A column whose filled cells are all numbers is read like one: aligned right, header included.
  const numeric = table.columns.map((_, j) => rows.some((r) => r[j] != null && r[j] !== "") && rows.every((r) => r[j] == null || r[j] === "" || typeof r[j] === "number"));
  const show = (v: Cell) => (v === null ? "" : typeof v === "boolean" ? (v ? yes : no) : typeof v === "number" ? num(v) : v);
  const cell = "h-7 border-b border-r border-line px-2 whitespace-nowrap";
  return (
    <div>
      <div className="max-h-[75vh] overflow-auto rounded-md border border-line bg-panel">
        <table className="w-max min-w-full border-separate border-spacing-0 text-[13px] leading-none">
          <thead>
            <tr>
              <th className={`${cell} sticky left-0 top-0 z-20 w-10 min-w-10 bg-bg`} aria-hidden />
              {table.columns.map((c, j) => <th key={c} className={`${cell} sticky top-0 z-10 bg-bg font-medium ${numeric[j] ? "text-right" : "text-left"}`}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="hover:bg-bg/50">
                <td className={`${cell} sticky left-0 bg-bg text-center text-xs text-mute tabular-nums`}>{i + 1}</td>
                {table.columns.map((_, j) => {
                  const v = show(r[j] ?? null);
                  const long = v.length > 40;
                  return (
                    <td key={j} tabIndex={0} title={long ? v : undefined} className={`${cell} group relative focus:outline-2 focus:-outline-offset-2 focus:outline-accent ${numeric[j] ? "text-right tabular-nums" : ""}`}>
                      <span className="block max-w-64 overflow-hidden text-ellipsis">{v}</span>
                      {long && <span className={`absolute top-0 z-30 hidden min-w-full w-max max-w-md ${j >= table.columns.length - 2 ? "right-0" : "left-0"} whitespace-normal rounded-sm border-2 border-accent bg-panel px-2 py-1.5 leading-snug shadow-lg group-focus:block`}>{v}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.rows.length > SHOWN_ROWS && <p className="mt-2 text-xs text-mute">{more(SHOWN_ROWS, table.rows.length)}</p>}
    </div>
  );
}

/**
 * Documents: what the co-founder and the human write while working and use again, as a text or a table.
 * Sorted by what each belongs to, like files. Opened, a document is first read: what is in it fills the page,
 * because the co-founder writes and the human checks. Changing it is a step of its own (`&edit=1`).
 */
export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; d?: string; kind?: string; edit?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.documents;
  const { q, d: docId, kind: wanted, edit } = await searchParams;
  const [projects, contracts, recent, skills] = await Promise.all([projectList(workspace.id, "open"), contractList(workspace.id), recordRecent(workspace.id), skillList(workspace.id, { activeOnly: true })]);
  const isContract = new Set(contracts.map((c) => c.name));
  // What a document can be hung on by hand: an open project, an active skill, or one of the objects last changed.
  const choices: HangOnGroup[] = [
    { label: t.data.hangOnProjects, options: projects.map((p) => ({ value: `project:${p.id}`, label: p.title })) },
    { label: t.nav.skills, options: skills.map((k) => ({ value: `skill:${k.key}`, label: k.name })) },
    ...Array.from(Map.groupBy(recent, (r) => r.contract), ([contract, rows]) => ({ label: contractTitle(contract, locale), options: rows.map((r) => ({ value: `${contract}:${r.key}`, label: r.key })) })),
  ];
  const skillName = (key: string) => skills.find((k) => k.key === key)?.name ?? key;

  const homeOf = (homes: Awaited<ReturnType<typeof fileHomes>>) => (r: Ref) => {
    if (r.kind === "project") return { label: `${t.data.fileKinds.project}: ${homes.projects.get(r.key) ?? r.key}`, href: "/projects" };
    if (r.kind === "item") return { label: `${t.data.fileKinds.item}: ${homes.items.get(r.key) ?? r.key}`, href: "/desk" };
    if (r.kind === "skill") return { label: `${t.nav.skills}: ${skillName(r.key)}`, href: `/skills?s=${encodeURIComponent(r.key)}` };
    return { label: `${r.kind}: ${r.key}`, href: isContract.has(r.kind) ? `/books/doc?c=${encodeURIComponent(r.kind)}&k=${encodeURIComponent(r.key)}` : `/journal?ref=${encodeURIComponent(`${r.kind}:${r.key}`)}` };
  };
  const downloads = (id: string, kind: string) => (
    <span className="flex flex-wrap items-center gap-2 text-xs text-mute">
      {x.download}:
      {(kind === "text" ? ["md"] : ["csv", "xlsx"]).map((as) => <a key={as} href={`/api/documents/${id}${as === "xlsx" ? "?as=xlsx" : ""}`} className="underline underline-offset-4 hover:text-ink">{x.downloadAs[as]}</a>)}
    </span>
  );

  if (docId) {
    const doc = await documentGet(workspace.id, docId).catch(() => null);
    if (!doc) return <Page title={t.nav.documents} read><Empty>{x.notFound}</Empty></Page>;
    const homes = await fileHomes(workspace.id, [doc]);
    const home = homeOf(homes);
    const table = doc.table ?? { columns: [], rows: [] };
    const reading = `/documents?d=${doc.id}`;
    const meta = `${x.kind[doc.kind]} · ${doc.kind === "table" ? x.rows(table.rows.length, table.columns.length) : x.chars(doc.body.length)} · ${x.last}: ${f.actor(doc.updatedBy)} · ${f.when(doc.updatedAt)}`;
    const history = <p className="mt-3 text-xs"><Link href={`/journal?ref=${encodeURIComponent(`document:${doc.id}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{t.data.history}</Link></p>;
    const facts = (
      <dl className="grid gap-3 sm:grid-cols-3">
        <Fact label={x.id}><span className="break-all font-mono text-xs">{doc.id}</span></Fact>
        <Fact label={x.version}>{doc.version}</Fact>
        <Fact label={t.data.fileFrom}>{f.actor(doc.createdBy)} · {f.when(doc.createdAt)}</Fact>
      </dl>
    );

    if (edit) {
      return (
        <Page title={doc.title} hint={x.editHint} read>
          <ActionForm action={saveDocument} success={t.common.saved} className="flex flex-col gap-3">
            <input type="hidden" name="id" value={doc.id} />
            <input type="hidden" name="version" value={doc.version} />
            <input name="title" required defaultValue={doc.title} className="field" aria-label={x.titlePlaceholder} />
            {doc.kind === "text" ? (
              <VoiceField t={t.voice} multiline name="content" rows={18} defaultValue={doc.body} className="field font-mono" placeholder={x.textPlaceholder} aria-label={x.textPlaceholder} />
            ) : (
              <>
                <textarea name="content" rows={16} defaultValue={toCsv(table)} className="field font-mono text-xs" aria-label={x.csvHint} spellCheck={false} />
                <p className="text-xs text-mute">{x.csvHint}</p>
              </>
            )}
            <Reason label={t.common.reason} className="max-w-md" />
            <div className="flex items-center gap-3">
              <button className="btn-primary">{t.common.save}</button>
              <Link href={reading} className="text-sm text-mute hover:text-ink">{x.cancel}</Link>
            </div>
          </ActionForm>

          <dl className="mt-8 grid gap-3 text-sm sm:grid-cols-2">
            <Fact label={t.data.belongsTo}>
              {doc.refs.length === 0 ? (
                <span className="text-mute">{t.data.fileGroups.none}</span>
              ) : (
                <ul className="flex flex-col gap-1">
                  {doc.refs.map((r) => (
                    <li key={`${r.kind}:${r.key}`} className="flex min-w-0 items-center gap-2">
                      <Link href={home(r).href} className="min-w-0 truncate underline underline-offset-4 hover:text-accent">{home(r).label}</Link>
                      <ActionForm action={attachDocument} success={t.data.detached} className="shrink-0">
                        <input type="hidden" name="id" value={doc.id} />
                        <input type="hidden" name="kind" value={r.kind} />
                        <input type="hidden" name="key" value={r.key} />
                        <button name="detach" value="1" className="text-xs text-mute underline underline-offset-4 hover:text-ink">{t.data.detach}</button>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}
            </Fact>
            {choices.some((g) => g.options.length > 0) && (
              <ActionForm action={attachDocument} success={t.data.attached} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={doc.id} />
                <HangOn label={t.data.attachTo} groups={choices} className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-mute" />
                <button className="btn">{t.data.attach}</button>
              </ActionForm>
            )}
          </dl>

          <Expert label={t.common.expert}>
            {facts}
            {history}
            <ActionForm action={removeDocument} className="mt-4 flex flex-wrap items-center gap-3">
              <input type="hidden" name="id" value={doc.id} />
              <button className="btn text-danger">{x.remove}</button>
              <span className="text-xs text-mute">{x.removeHint}</span>
            </ActionForm>
          </Expert>
        </Page>
      );
    }

    // Reading: the content first and in full; what it hangs on, the downloads and "Edit" in one quiet line above it.
    return (
      <Page title={doc.title} hint={meta} read={doc.kind !== "table" || table.columns.length <= 4}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-mute">
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <Link href="/documents" className="hover:text-ink">← {t.nav.documents}</Link>
            {doc.refs.map((r) => <Link key={`${r.kind}:${r.key}`} href={home(r).href} className="min-w-0 truncate underline underline-offset-4 hover:text-ink">{home(r).label}</Link>)}
          </span>
          <span className="flex flex-wrap items-center gap-4">
            {downloads(doc.id, doc.kind)}
            <Link href={`${reading}&edit=1`} className="btn px-2.5 py-1 text-xs">{x.edit}</Link>
          </span>
        </div>
        {doc.kind === "table" ? (
          table.columns.length > 0 ? <TableView table={table} more={x.moreRows} num={f.num} yes={x.yes} no={x.no} /> : <Empty>{x.emptyText}</Empty>
        ) : doc.body.trim() ? (
          <article className="card px-6 py-5 text-[15px]"><Markdown text={doc.body} /></article>
        ) : (
          <Empty>{x.emptyText}</Empty>
        )}
        <NoteToAi about={{ kind: "document", id: doc.id }} t={t.noteToAi} voice={t.voice} className="mt-4" />
        <Expert label={t.common.expert}>
          {facts}
          {history}
        </Expert>
      </Page>
    );
  }

  const kind = DOCUMENT_KINDS.find((k) => k === wanted);
  const docs = await documentList(workspace.id, { query: q, kind, limit: 200 });
  const home = homeOf(await fileHomes(workspace.id, docs));
  const first = (d: { refs: Ref[] }) => GROUPS.map((g) => d.refs.find((r) => groupOf(r) === g)).find(Boolean);
  const grouped = Map.groupBy(docs, (d) => { const r = first(d); return r ? groupOf(r) : "none"; });
  const groupTitle = (g: (typeof GROUPS)[number]) => (g === "skill" ? t.nav.skills : t.data.fileGroups[g]);
  const chip = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`;
  const here = (k?: string) => `/documents?${new URLSearchParams({ ...(q ? { q } : {}), ...(k ? { kind: k } : {}) })}`;

  return (
    <Page title={t.nav.documents} hint={x.hint}>
      {docs.length > 0 && !q && !kind && <div className="mb-6"><Status>{x.status(docs.length, docs.filter((d) => d.kind === "table").length)}</Status></div>}
      <form className="flex gap-2">
        {kind && <input type="hidden" name="kind" value={kind} />}
        <input name="q" defaultValue={q} className="field" placeholder={x.placeholder} aria-label={x.placeholder} />
        <button className="btn shrink-0">{t.common.search}</button>
      </form>
      <nav className="mt-3 flex flex-wrap gap-2 text-xs">
        <Link href={here()} className={chip(!kind)}>{t.brain.all}</Link>
        {DOCUMENT_KINDS.map((k) => <Link key={k} href={here(k)} className={chip(kind === k)}>{x.kind[k]}</Link>)}
      </nav>
      <div className="mt-6">
        {docs.length === 0 ? (
          <Empty>{q || kind ? x.notFound : x.empty}</Empty>
        ) : (
          <div className="flex flex-col gap-6">
            {GROUPS.filter((g) => grouped.has(g)).map((g) => (
              <Group key={g} title={groupTitle(g)}>
                {grouped.get(g)!.map((d) => {
                  const at = first(d);
                  const size = d.kind === "table" ? x.rows(d.rowCount ?? 0, d.columns?.length ?? 0) : d.excerpt.replace(/^[#>*\s-]+|[*_`#]+/gm, "").replace(/\s+/g, " ").trim() || x.emptyText;
                  return (
                    <Row key={d.id} href={`/documents?d=${d.id}`} title={d.title} sub={[at ? home(at).label : null, x.kind[d.kind], size].filter(Boolean).join(" · ")} right={<Tag hideOnPhone>{f.when(d.updatedAt)}</Tag>} />
                  );
                })}
              </Group>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
