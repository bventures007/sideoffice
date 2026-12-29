import Link from "next/link";
import { Empty, format, Page } from "@/components/ui";
import { JournalLens } from "@/components/JournalLens";
import { ActionForm } from "@/components/ActionForm";
import { rebuildState } from "../actions";
import { lensCheck } from "../lens-check";
import { ArrowDown, ArrowUp } from "lucide-react";
import { budgetChoices, contactNames, contractList, recordCounts, recordPage, recordSaveCounts } from "@/core/ops";
import { fieldLabel } from "@/core/field-labels";
import { getI18n } from "@/i18n";
import { contractTitle, docHref, fieldOrder, requireBooks, shown, type People } from "./shared";

/** The columns of a list come from the contract: its first plain fields, in the order the contract names them. */
function columnsOf(name: string, schema: unknown, rows: { data: unknown }[]) {
  const props = ((schema as { properties?: Record<string, { type?: string; enum?: unknown }> } | null)?.properties ?? {});
  const declared = fieldOrder(name, schema).filter((k) => props[k]?.enum || ["string", "number", "integer", "boolean"].includes(String(props[k]?.type)));
  const used = new Set(rows.flatMap((r) => Object.entries((r.data ?? {}) as Record<string, unknown>).filter(([, v]) => v != null && typeof v !== "object").map(([k]) => k)));
  const columns = declared.filter((k) => used.has(k));
  return (columns.length ? columns : [...used]).slice(0, 5);
}

export default async function BooksPage({ searchParams }: { searchParams: Promise<{ c?: string; q?: string; sort?: string; dir?: string; p?: string; after?: string; before?: string; check?: string }> }) {
  const { workspace } = await requireBooks();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.books;
  const { c, q, sort, dir, p, after, before, check } = await searchParams;
  const checked = check ? await lensCheck("books", workspace.id, t.lens) : null;
  const [contracts, counts, budgets] = await Promise.all([contractList(workspace.id), recordCounts(workspace.id), budgetChoices(workspace.id)]);
  const categories = new Map(budgets.categories.map((b) => [b.value, b.name]));
  const count = (name: string) => counts.find((k) => k.contract === name)?.count ?? 0;
  const current = contracts.find((k) => k.name === c) ?? contracts.find((k) => count(k.name) > 0) ?? contracts[0];
  // Only the contract's own fields can be sorted by; anything else in the address falls back to the newest first.
  const sortable = current ? ["updated", "key", ...fieldOrder(current.name, current.schema)] : [];
  const by = sortable.includes(sort ?? "") ? sort! : "updated";
  const result = current ? await recordPage(workspace.id, current.name, { query: q, sort: { by, dir: dir === "asc" || dir === "desc" ? dir : undefined }, page: Number(p) || 0, after, before }) : null;
  const rows = result?.rows ?? [];
  const href = (next: { sort?: string; dir?: string; p?: number; after?: string; before?: string }) => {
    const merged = { c: current?.name, q, sort: result?.sort.by, dir: result?.sort.dir, ...next };
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && !(k === "p" && v === 0)) params.set(k, String(v));
    return `/books?${params}`;
  };
  const head = (field: string, label: string, right = false) => {
    const on = result?.sort.by === field;
    const nextDir = on ? (result!.sort.dir === "asc" ? "desc" : "asc") : field === "updated" ? "desc" : "asc";
    const Arrow = result?.sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th key={field} aria-sort={on ? (result!.sort.dir === "asc" ? "ascending" : "descending") : undefined} className={`py-2 font-normal ${right ? "text-right" : "pr-4"}`}>
        <Link href={href({ sort: field, dir: nextDir, p: 0 })} title={x.sortBy(label)} className={`inline-flex items-center gap-1 hover:text-ink ${on ? "text-ink" : ""}`}>
          {label}{on && <Arrow size={12} aria-hidden />}
        </Link>
      </th>
    );
  };
  const from = result ? result.page * result.size + 1 : 0;
  const saves = current ? await recordSaveCounts(workspace.id, current.name, rows.map((r) => r.key)) : new Map<string, number>();
  const columns = current ? columnsOf(current.name, current.schema, rows) : [];
  // An object that only points to people (a flat's owner and tenant) shows their names.
  const people: People = { names: await contactNames(workspace.id, rows.map((r) => columns.map((k) => (r.data as Record<string, unknown>)[k]))), erased: x.personErased, restricted: x.personRestricted };

  return (
    <Page title={t.nav.books} hint={x.hint}>
      <div>
        <JournalLens texts={t.lens} what={t.lens.what.books} checkHref={((h) => `${h}${h.endsWith("?") ? "" : "&"}check=1`)(href({ p: Number(p) || 0, after, before }))} findings={checked?.findings}>
          {checked && !checked.stateMatches && <ActionForm action={rebuildState} success={t.data.rebuilt}><button className="cursor-pointer underline underline-offset-4 hover:text-ink">{t.data.rebuild}</button></ActionForm>}
        </JournalLens>
      </div>

      {!current ? (
        <div className="mt-8"><Empty>{x.noContracts}</Empty></div>
      ) : (
        <>
          <nav className="mt-8 flex flex-wrap gap-2 text-sm">
            {contracts.map((k) => (
              <Link key={k.name} href={`/books?c=${encodeURIComponent(k.name)}`} aria-current={k.name === current.name ? "true" : undefined} className={`rounded-full border px-3 py-1 ${k.name === current.name ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`}>
                {contractTitle(k.name, locale)} <span className="ml-1 tabular-nums text-mute">{count(k.name)}</span>
              </Link>
            ))}
          </nav>
          <form className="mt-4 flex gap-2">
            <input type="hidden" name="c" value={current.name} />
            {result && <input type="hidden" name="sort" value={result.sort.by} />}
            {result && <input type="hidden" name="dir" value={result.sort.dir} />}
            <input name="q" defaultValue={q} className="field" placeholder={x.placeholder} aria-label={x.placeholder} />
            <button className="btn shrink-0">{t.common.search}</button>
          </form>

          <div className="mt-6">
            {rows.length === 0 ? (
              <Empty>{q ? x.none : x.empty}</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-mute">
                    <tr>
                      {head("key", x.key)}
                      {columns.map((k) => head(k, fieldLabel(current.name, k, locale)))}
                      <th className="py-2 pr-4 text-right font-normal">{x.changes}</th>
                      {head("updated", x.updated, true)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const changes = Math.max(0, (saves.get(r.key) ?? 1) - 1);
                      return (
                        <tr key={r.id} className="border-t border-line hover:bg-panel/60">
                          <td className="max-w-64 truncate py-2 pr-4"><Link href={docHref(current.name, r.key)} className="font-medium hover:text-accent">{r.key}</Link></td>
                          {columns.map((k) => <td key={k} className="max-w-56 truncate py-2 pr-4 text-mute">{shown(k, (r.data as Record<string, unknown>)[k], locale, categories, people)}</td>)}
                          <td className="py-2 pr-4 text-right tabular-nums text-mute">{changes || "–"}</td>
                          <td className="whitespace-nowrap py-2 text-right text-xs text-mute">{f.when(r.updatedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {result && (result.hasLess || result.hasMore) && (
              <nav className="mt-4 flex items-center justify-between text-sm text-mute">
                <span className="tabular-nums">{rows.length > 0 && x.range(from, from + rows.length - 1, q ? null : count(current.name))}</span>
                <span className="flex gap-2">
                  {result.hasLess ? <Link href={result.page <= 1 ? href({ p: 0 }) : href({ p: result.page - 1, before: result.before ?? undefined })} className="btn px-3 py-1">{x.prev}</Link> : <span className="btn px-3 py-1 opacity-40" aria-disabled="true">{x.prev}</span>}
                  {result.hasMore ? <Link href={href({ p: result.page + 1, after: result.after ?? undefined })} className="btn px-3 py-1">{x.next}</Link> : <span className="btn px-3 py-1 opacity-40" aria-disabled="true">{x.next}</span>}
                </span>
              </nav>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
