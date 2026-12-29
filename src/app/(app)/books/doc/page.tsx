import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { format, Frame } from "@/components/ui";
import { JournalLens } from "@/components/JournalLens";
import { lensCheck } from "../../lens-check";
import { budgetChoices, contactNames, contractGet, fileList, recordGet, recordHistory, recordLinked, recordSaveCounts } from "@/core/ops";
import { FileLinks } from "@/components/FileLinks";
import { NoteToAi } from "@/components/NoteToAi";
import { getI18n } from "@/i18n";
import { removeRecord } from "../../actions";
import { contractTitle, docHref, fieldOrder, inOrder, personOf, requireBooks, shown, type People } from "../shared";
import { fieldLabel } from "@/core/field-labels";

const isRows = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.length > 0 && v.every((e) => e && typeof e === "object" && !Array.isArray(e));

/** A document's content the way a form would show it: plain fields as lines, lists of positions as a table. */
function Fields({ data, order, name, show, people }: { data: Record<string, unknown>; order: string[]; /** A field's name for a human. */ name: (field: string) => string; /** A value as a human reads it. */ show: (field: string, v: unknown) => string; /** Who the contacts' keys are: a person opens in Contacts. */ people: People }) {
  const entries = inOrder(Object.entries(data), order).filter(([, v]) => v != null && v !== "");
  const lines = entries.filter(([, v]) => !isRows(v));
  const tables = entries.filter((e): e is [string, Record<string, unknown>[]] => isRows(e[1]));
  return (
    <>
      <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-2 text-sm">
        {lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-mute">{name(k)}</dt>
            <dd className="min-w-0 break-words">
              {v && typeof v === "object" && !Array.isArray(v)
                ? Object.entries(v as Record<string, unknown>).filter(([, e]) => e != null && e !== "").map(([kk, e]) => <span key={kk} className="mr-4 inline-block"><span className="text-mute">{name(kk)}</span> {show(kk, e)}</span>)
                : (() => {
                    const person = personOf(v, people);
                    return person?.link ? <Link href={`/contacts?c=${encodeURIComponent(person.key)}`} className="underline underline-offset-4 hover:text-accent">{person.text}</Link> : show(k, v);
                  })()}
            </dd>
          </div>
        ))}
      </dl>
      {tables.map(([k, list]) => {
        const columns = [...new Set(list.flatMap((row) => Object.keys(row)))];
        return (
          <div key={k} className="mt-6 overflow-x-auto">
            <p className="text-sm text-mute">{name(k)}</p>
            <table className="mt-1 w-full text-sm">
              <thead className="text-left text-xs text-mute"><tr>{columns.map((col) => <th key={col} className="py-1.5 pr-4 font-normal">{name(col)}</th>)}</tr></thead>
              <tbody>
                {list.map((row, i) => <tr key={i} className="border-t border-line">{columns.map((col) => <td key={col} className="py-1.5 pr-4">{show(col, row[col])}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

export default async function DocPage({ searchParams }: { searchParams: Promise<{ c?: string; k?: string; check?: string }> }) {
  const { workspace } = await requireBooks();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.books;
  const { c: contract, k: key, check } = await searchParams;
  if (!contract || !key) notFound();
  const checked = check ? await lensCheck("books", workspace.id, t.lens) : null;
  const [record, history, linked, saves, files] = await Promise.all([recordGet(workspace.id, contract, key), recordHistory(workspace.id, contract, key), recordLinked(workspace.id, contract, key), recordSaveCounts(workspace.id, contract, [key]), fileList(workspace.id, { about: { kind: contract, key }, limit: 50 })]);
  if (!record && history.length === 0) notFound();
  const changes = Math.max(0, (saves.get(key) ?? 1) - 1);
  const order = fieldOrder(contract, (await contractGet(workspace.id, contract).catch(() => null))?.schema);
  const source = record?.rawItemId ?? history.find((v) => v.rawItemId)?.rawItemId;
  const title = contractTitle(contract, locale);
  const groups = Map.groupBy(linked, (l) => l.contract);
  const categories = new Map((await budgetChoices(workspace.id)).categories.map((b) => [b.value, b.name]));
  const name = (field: string) => fieldLabel(contract, field, locale);
  // Who the contacts' keys in the content and its versions are: a flat names its owner and tenant only by key.
  const people: People = { names: await contactNames(workspace.id, [record?.data, ...history.flatMap((v) => v.changes.flatMap((ch) => [ch.before, ch.after]))]), erased: x.personErased, restricted: x.personRestricted };
  const show = (field: string, v: unknown) => shown(field, v, locale, categories, people);
  const short = (field: string, v: unknown) => show(field, v).slice(0, 80) || x.empty_value;
  const h2 = "text-xs uppercase tracking-wider text-mute";

  return (
    <Frame>
      <Link href={`/books?c=${encodeURIComponent(contract)}`} className="text-sm text-mute hover:text-ink">← {title}</Link>
      <h1 className="mt-3 break-words text-xl font-medium"><span className="text-mute">{title}</span> {key}</h1>
      <p className="mt-1 text-sm text-mute">
        {record ? [x.current, `${x.updated.toLowerCase()} ${f.when(record.updatedAt)}`, x.changeCount(changes)].join(" · ") : x.gone}
      </p>
      <div className="mt-6">
        <JournalLens texts={t.lens} what={t.lens.what.books} checkHref={`${docHref(contract, key)}&check=1`} findings={checked?.findings} />
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {record && (
            <section>
              <h2 className={h2}>{x.fields}</h2>
              <div className="mt-3 rounded-xl border border-line bg-panel p-4"><Fields data={(record.data ?? {}) as Record<string, unknown>} order={order} name={name} show={show} people={people} /></div>
              <NoteToAi about={{ kind: "record", contract, key }} t={t.noteToAi} voice={t.voice} className="mt-3" />
            </section>
          )}

          <section className={record ? "mt-10" : ""}>
            <h2 className={h2}>{x.linked}</h2>
            {linked.length === 0 ? (
              <p className="mt-3 text-sm text-mute">{x.noLinked}</p>
            ) : (
              <dl className="mt-3 grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-3 text-sm">
                {[...groups].map(([name, list]) => (
                  <div key={name} className="contents">
                    <dt className="text-mute">{contractTitle(name, locale)}</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {list.map((l) => <Link key={l.key} href={docHref(l.contract, l.key)} title={`${l.via.kind} · ${l.via.key}`} className="max-w-full truncate rounded-md border border-line px-2 py-0.5 hover:border-mute">{l.key}</Link>)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs">
              {source && <Link href={`/journal?ref=${encodeURIComponent(`raw:${source}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.source}</Link>}
              <Link href={`/journal?ref=${encodeURIComponent(`${contract}:${key}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.inJournal}</Link>
            </p>
          </section>

          {files.length > 0 && (
            <section className="mt-10">
              <h2 className={h2}>{t.data.filesHere}</h2>
              <FileLinks files={files} className="mt-3" />
            </section>
          )}

          {record && (
            <details className="mt-10 text-sm text-mute">
              <summary className="cursor-pointer hover:text-ink">{x.remove}</summary>
              <ActionForm action={removeRecord} success={x.removed} className="mt-2 flex max-w-md gap-2">
                <input type="hidden" name="contract" value={contract} />
                <input type="hidden" name="key" value={key} />
                <input name="reason" required placeholder={x.removeReason} aria-label={x.removeReason} className="field" />
                <button className="btn shrink-0">{x.remove}</button>
              </ActionForm>
            </details>
          )}
        </div>

        <aside className="min-w-0">
          <h2 className={h2}>{x.history}</h2>
          <ol className="mt-3 border-l border-line text-sm">
            {history.map((v) => (
              <li key={v.id} className="relative pb-5 pl-4">
                <span className={`absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full ${v.removed ? "bg-danger" : v.created ? "bg-accent" : "bg-mute"}`} />
                <p>{v.removed ? x.removedEvent : v.created ? x.created : x.changed}</p>
                <p className="text-xs text-mute">{f.when(v.at)} · {f.actor(v.actor)}</p>
                {v.removed && v.reason && <p className="mt-1 break-words text-xs">{v.reason}</p>}
                {v.changes.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-xs">
                    {v.changes.map((ch) => (
                      <li key={ch.field} className="break-words">
                        <span className="text-mute">{name(ch.field)}:</span> {short(ch.field, ch.after)} <span className="text-mute">({x.was} {short(ch.field, ch.before)})</span>
                      </li>
                    ))}
                  </ul>
                )}
                {v.data != null && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-mute hover:text-ink">{x.version}</summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-panel p-3 font-mono text-xs text-mute">{JSON.stringify(v.data, null, 2)}</pre>
                  </details>
                )}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </Frame>
  );
}
