import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { FileLinks } from "@/components/FileLinks";
import { FileTile } from "@/components/FileTile";
import { FileUpload, HangOn, type HangOnGroup } from "@/components/FileUpload";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { NewDialog } from "@/components/NewDialog";
import { Empty, format, Page } from "@/components/ui";
import { contractTitle } from "../books/shared";
import { fileHomes, fileList, projectList, recordRecent, contractList, type FileInfo } from "@/core/ops";
import type { Ref } from "@/core/refs";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { storageAvailable } from "@/lib/storage";
import { attachFile } from "../actions";
import { isRaster } from "@/core/files";

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const GROUPS = ["project", "item", "object", "source", "none"] as const;
/** Which group a key puts a file in. Anything that is not a project, a desk item or where it came from is an object's key. */
const groupOf = (r: Ref): (typeof GROUPS)[number] => (r.kind === "project" || r.kind === "item" ? r.kind : r.kind === "raw" || r.kind === "mail" ? "source" : "object");

/** An object as a human tells it apart in a list: its name or title where it has one, otherwise its key. */
const objectName = (key: string, data: unknown) => {
  const d = (data ?? {}) as Record<string, unknown>;
  const name = [d.name, d.title, d.subject, d.email].find((v) => typeof v === "string" && v.trim());
  return name ? `${name as string} (${key})` : key;
};

/**
 * The stored files, sorted by what they belong to (a project, a question on the desk, an object, or nothing
 * yet), or as tiles, the default: a picture by its small preview, anything else by the symbol of its type. A
 * file is uploaded with what it belongs to and can be hung on more later.
 */
export default async function FilesPage({ searchParams }: { searchParams: Promise<{ q?: string; v?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.data;
  const { q, v } = await searchParams;
  // Tiles first: files are told apart at a glance by what they show. The old address of the pictures leads there.
  const view = v === "list" ? "list" : "tiles";
  const files = await fileList(workspace.id, { query: q, limit: 200 });
  const [homes, projects, contracts, recent] = await Promise.all([fileHomes(workspace.id, files), projectList(workspace.id, "open"), contractList(workspace.id), recordRecent(workspace.id)]);
  const isContract = new Set(contracts.map((c) => c.name));
  // What a file can be hung on by hand: an open project, or one of the objects last changed, by kind.
  const choices: HangOnGroup[] = [
    { label: x.hangOnProjects, options: projects.map((p) => ({ value: `project:${p.id}`, label: p.title })) },
    ...Array.from(Map.groupBy(recent, (r) => r.contract), ([contract, rows]) => ({ label: contractTitle(contract, locale), options: rows.map((r) => ({ value: `${contract}:${r.key}`, label: objectName(r.key, r.data) })) })),
  ];
  const here = (to: "tiles" | "list") => `/files?${new URLSearchParams({ ...(q ? { q } : {}), ...(to === "list" ? { v: to } : {}) })}`;

  /** A key in words a human knows, and where a click on it leads. */
  const home = (r: Ref) => {
    if (r.kind === "project") return { label: `${x.fileKinds.project}: ${homes.projects.get(r.key) ?? r.key}`, href: "/projects" };
    if (r.kind === "item") return { label: `${x.fileKinds.item}: ${homes.items.get(r.key) ?? r.key}`, href: "/desk" };
    if (r.kind === "raw" || r.kind === "mail") return { label: x.fileKinds[r.kind], href: `/journal?ref=${encodeURIComponent(`${r.kind}:${r.key}`)}` };
    return { label: `${r.kind}: ${r.key}`, href: isContract.has(r.kind) ? `/books/doc?c=${encodeURIComponent(r.kind)}&k=${encodeURIComponent(r.key)}` : `/journal?ref=${encodeURIComponent(`${r.kind}:${r.key}`)}` };
  };
  // A file that hangs on several things is listed once, under the first of project, desk, object, source.
  const first = (file: FileInfo) => GROUPS.map((g) => file.refs.find((r) => groupOf(r) === g)).find(Boolean);
  const grouped = Map.groupBy(files, (file) => { const r = first(file); return r ? groupOf(r) : "none"; });

  return (
    <Page title={t.nav.files} hint={x.filesHint} action={storageAvailable() ? (
      <NewDialog label={x.upload} close={t.common.close}>
        <FileUpload t={{ pick: x.uploadPick, hangOn: x.hangOn, nothing: x.hangOnNothing, send: x.uploadSend, uploaded: x.uploaded, uploadFailed: x.uploadFailed }} groups={choices} />
      </NewDialog>
    ) : undefined}>
      {!storageAvailable() && <p className="mb-6 text-sm text-mute">{x.filesOff}</p>}
      {files.length > 0 && !q && <div className="mb-6"><Status>{x.filesStatus(files.length, grouped.get("none")?.length ?? 0)}</Status></div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form className="flex min-w-0 flex-1 basis-64 gap-2">
          {view === "list" && <input type="hidden" name="v" value="list" />}
          <input name="q" defaultValue={q} className="field" placeholder={x.filesPlaceholder} aria-label={x.filesPlaceholder} />
          <button className="btn shrink-0">{t.common.search}</button>
        </form>
        <nav className="inline-flex rounded-lg border border-line bg-panel p-1 text-sm">
          {(["tiles", "list"] as const).map((k) => <Link key={k} href={here(k)} aria-current={k === view ? "true" : undefined} className={`rounded-md px-3 py-1 ${k === view ? "bg-bg text-ink" : "text-mute hover:text-ink"}`}>{x.fileView[k]}</Link>)}
        </nav>
      </div>
      <div className="mt-6">
        {files.length === 0 ? (
          <Empty>{q ? x.none : x.filesEmpty}</Empty>
        ) : view === "tiles" ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {files.map((file) => {
              const at = first(file);
              return (
                <li key={file.id} className="flex min-w-0 flex-col gap-1.5">
                  <FileTile id={file.id} name={file.name} mime={file.mime} preview={isRaster(file.mime)} />
                  <p className="truncate text-xs" title={file.name}>{file.name}</p>
                  <p className="truncate text-xs text-mute">{at ? <Link href={home(at).href} className="underline-offset-4 hover:text-ink hover:underline">{home(at).label}</Link> : x.fileGroups.none}</p>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col gap-6">
            {GROUPS.filter((g) => grouped.has(g)).map((g) => (
              <Group key={g} title={x.fileGroups[g]}>
                {grouped.get(g)!.map((file) => {
                  const at = first(file);
                  return (
                    <Row key={file.id} title={file.name} sub={[at ? home(at).label : null, x.origin[file.origin] ?? file.origin, size(file.size)].filter(Boolean).join(" · ")} right={<Tag>{f.when(file.createdAt)}</Tag>}>
                      <FileLinks files={[file]} />
                      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                        <Fact label={x.belongsTo}>
                          {file.refs.length === 0 ? (
                            <span className="text-mute">{x.fileGroups.none}</span>
                          ) : (
                            <ul className="flex flex-col gap-1">
                              {file.refs.map((r) => (
                                <li key={`${r.kind}:${r.key}`} className="flex min-w-0 items-center gap-2">
                                  <Link href={home(r).href} className="min-w-0 truncate underline underline-offset-4 hover:text-accent">{home(r).label}</Link>
                                  <ActionForm action={attachFile} success={x.detached} className="shrink-0">
                                    <input type="hidden" name="id" value={file.id} />
                                    <input type="hidden" name="kind" value={r.kind} />
                                    <input type="hidden" name="key" value={r.key} />
                                    <button name="detach" value="1" className="text-xs text-mute underline underline-offset-4 hover:text-ink">{x.detach}</button>
                                  </ActionForm>
                                </li>
                              ))}
                            </ul>
                          )}
                        </Fact>
                        <Fact label={x.fileFrom}>{file.origin === "agent" || file.origin === "upload" ? "" : `${x.origin[file.origin] ?? file.origin} · `}{f.actor(file.createdBy)} · {f.when(file.createdAt)}</Fact>
                      </dl>
                      {choices.some((g) => g.options.length > 0) && (
                        <ActionForm action={attachFile} success={x.attached} className="mt-4 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="id" value={file.id} />
                          <HangOn label={x.attachTo} groups={choices} className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-mute" />
                          <button className="btn">{x.attach}</button>
                        </ActionForm>
                      )}
                      <Expert label={t.common.expert}>
                        <dl className="grid gap-3 sm:grid-cols-3">
                          <Fact label={x.fileType}>{file.mime}{file.hasText ? "" : ` · ${x.noText}`}</Fact>
                          <Fact label={x.fileSize}>{size(file.size)}</Fact>
                          <Fact label={x.fileId}><span className="break-all font-mono text-xs">{file.id}</span></Fact>
                        </dl>
                        <p className="mt-3 text-xs"><Link href={`/journal?ref=${encodeURIComponent(`file:${file.id}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.history}</Link></p>
                      </Expert>
                    </Row>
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
