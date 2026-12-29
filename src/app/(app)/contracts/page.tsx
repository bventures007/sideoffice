import Link from "next/link";
import { SettingsTabs } from "@/components/SettingsTabs";
import { Check, Layers } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { format, Frame, Reason, Page } from "@/components/ui";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { VoiceField } from "@/components/Voice";
import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { contractList, recordCounts } from "@/core/ops";
import { getI18n, type Dict } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { saveContract } from "../actions";

type Schema = { type?: string; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema };

/** A schema's top-level fields in words. Nested structures are named, not expanded: the expert view has the rest. */
function fieldsOf(schema: Schema, types: Dict["contracts"]["types"]) {
  const label = (f: Schema): string =>
    f.enum ? `${types.choice}: ${f.enum.join(", ")}` : f.type === "array" ? `${types.listOf}${f.items?.properties ? ` (${Object.keys(f.items.properties).join(", ")})` : ""}` : f.type === "object" ? `${types.group}${f.properties ? ` (${Object.keys(f.properties).join(", ")})` : ""}` : f.type === "number" || f.type === "integer" ? types.number : f.type === "boolean" ? types.boolean : types.text;
  return Object.entries(schema.properties ?? {}).map(([name, f]) => ({ name, type: label(f), required: schema.required?.includes(name) ?? false }));
}

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.contracts;
  const [contracts, counts] = await Promise.all([contractList(workspace.id), recordCounts(workspace.id)]);
  const count = (name: string) => counts.find((k) => k.contract === name)?.count ?? 0;
  const title = (name: string) => CONTRACT_TEMPLATES.find((k) => k.name === name)?.title[locale];
  const wanted = (await searchParams).c;
  const open = contracts.find((c) => c.name === wanted);
  const keysOf = (refs: Record<string, string[]> | null) => Object.entries(refs ?? {});

  if (open) {
    const fields = fieldsOf(open.schema as Schema, x.types);
    return (
      <Frame read>
        <Link href="/contracts" className="text-sm text-mute hover:text-ink">← {x.back}</Link>
        <h1 className="mt-6 flex flex-wrap items-baseline gap-x-3 text-xl font-medium">
          {title(open.name) ?? open.name} <span className="font-mono text-sm font-normal text-mute">{open.name}</span>
        </h1>
        <p className="mt-1 text-sm text-mute">
          {x.version} {open.version} · {f.when(open.updatedAt)} · <Link href={`/books?c=${encodeURIComponent(open.name)}`} className="underline underline-offset-4 hover:text-ink">{x.objects(count(open.name))}</Link> ·{" "}
          <Link href={`/journal?ref=${encodeURIComponent(`contract:${open.name}`)}`} className="underline underline-offset-4 hover:text-ink">{x.history}</Link>
        </p>

        <ActionForm action={saveContract} success={t.common.saved} className="mt-8 flex flex-col gap-6">
          <input type="hidden" name="name" value={open.name} />
          <label className="flex flex-col gap-1 text-sm">
            {x.rules}
            <VoiceField t={t.voice} multiline name="rules" rows={6} defaultValue={open.rules} className="field leading-relaxed" />
            <span className="text-xs text-mute">{x.rulesHint}</span>
          </label>

          <section>
            <h2 className="mb-2 text-sm font-medium">{x.fields}</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-mute"><tr><th className="py-1.5 font-normal">{x.field}</th><th className="font-normal">{x.type}</th><th className="font-normal">{x.required}</th></tr></thead>
              <tbody>
                {fields.map((fl) => (
                  <tr key={fl.name} className="border-t border-line align-top">
                    <td className="py-1.5 pr-4 font-mono text-xs">{fl.name}</td>
                    <td className="py-1.5 pr-4 text-mute">{fl.type}</td>
                    <td className="py-1.5">{fl.required && <Check size={14} aria-label={x.required} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h2 className="mb-2 text-sm font-medium">{x.keys}</h2>
            {keysOf(open.refs).length === 0 ? (
              <p className="text-sm text-mute">{x.noKeys}</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {keysOf(open.refs).map(([kind, paths]) => <li key={kind} className="rounded-md border border-line px-2 py-1 font-mono text-xs">{kind} ← {paths.join(", ")}</li>)}
              </ul>
            )}
          </section>

          <details className="rounded-xl border border-line p-4">
            <summary className="cursor-pointer text-sm text-mute hover:text-ink">{x.expert}</summary>
            <ExpertFields schema={JSON.stringify(open.schema, null, 2)} refs={JSON.stringify(open.refs ?? {}, null, 2)} labels={{ schema: x.schema, refs: x.refs }} />
          </details>

          <div className="flex flex-wrap items-center gap-4">
            <Reason label={t.common.reason} className="max-w-md" />
            <button className="btn-primary">{x.save}</button>
            <span className="text-xs text-mute">{x.forward}</span>
          </div>
        </ActionForm>
      </Frame>
    );
  }

  return (
    <Page
      title={x.title}
      hint={x.hint}
      above={<SettingsTabs at="/contracts" t={t} />}
      note={x.thumb}
    >

      <div className="flex flex-col gap-6">
        <Status>{x.status(contracts.length, contracts.reduce((n, c) => n + count(c.name), 0))}</Status>
        <Group title={x.title}>
          {contracts.map((c) => {
            const fields = Object.keys((c.schema as { properties?: Record<string, unknown> }).properties ?? {});
            return (
              <Row key={c.name} title={title(c.name) ?? c.name} sub={c.rules.split("\n")[0]} right={<Tag tone={count(c.name) > 0 ? "strong" : "quiet"} icon={<Layers size={12} aria-hidden />}>{x.objects(count(c.name))}</Tag>}>
                <p className="whitespace-pre-wrap text-mute">{c.rules.split("\n").slice(0, 4).join("\n")}</p>
                <dl className="mt-3"><Fact label={x.fields}>{fields.join(", ") || "–"}</Fact></dl>
                <div className="mt-4"><Link href={`/contracts?c=${encodeURIComponent(c.name)}`} className="btn">{x.openContract}</Link></div>
                <Expert label={t.common.expert}>
                  <p className="text-xs text-mute">{t.rules.key}: <code className="font-mono">{c.name}</code> · {x.version} {c.version}</p>
                  <p className="mt-2 text-xs text-mute">{x.keys}</p>
                  {keysOf(c.refs).length === 0 ? <p className="mt-1 text-xs text-mute">{x.noKeys}</p> : <ul className="mt-1 flex flex-wrap gap-1.5">{keysOf(c.refs).map(([kind, paths]) => <li key={kind} className="rounded-md border border-line px-2 py-1 font-mono text-xs">{kind} ← {paths.join(", ")}</li>)}</ul>}
                  <p className="mt-3 text-xs"><Link href={`/journal?ref=${encodeURIComponent(`contract:${c.name}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{t.rules.history}</Link></p>
                </Expert>
              </Row>
            );
          })}
        </Group>
      </div>
    </Page>
  );
}

/** The raw schema and keys. Only sent when the expert section was opened, so a normal save never touches them. */
function ExpertFields({ schema, refs, labels }: { schema: string; refs: string; labels: { schema: string; refs: string } }) {
  return (
    <div className="mt-4 flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">{labels.schema}<textarea name="schema" rows={14} defaultValue={schema} spellCheck={false} className="field font-mono text-xs" /></label>
      <label className="flex flex-col gap-1 text-sm">{labels.refs}<textarea name="refs" rows={5} defaultValue={refs} spellCheck={false} className="field font-mono text-xs" /></label>
    </div>
  );
}
