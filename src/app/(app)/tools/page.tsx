import { Page } from "@/components/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { toolCatalog } from "@/core/mcp";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";

/** Tools are grouped by the first part of their name; the few without a family are sorted in by hand. */
const FAMILY: Record<string, string> = { briefing: "general", help_read: "general", team: "skill" };
const ORDER = ["general", "desk", "journal", "source", "incoming", "translation", "contract", "record", "kpi", "rule", "knowledge", "timetable", "skill", "mail", "document", "file"];
const familyOf = (name: string) => FAMILY[name] ?? name.split("_")[0];

export default async function ToolsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { workspace } = await requireWorkspace();
  if (!workspace.apps.includes("tools")) redirect("/apps");
  const { t } = await getI18n();
  const x = t.tools;
  const { show } = await searchParams;
  const filter = show === "reads" || show === "changes" ? show : null;
  const all = await toolCatalog();
  const tools = all.filter((tool) => !filter || (filter === "reads") === tool.readOnly);
  const groups = [...Map.groupBy(tools, (tool) => familyOf(tool.name))].sort((a, b) => (ORDER.indexOf(a[0]) + 1 || 99) - (ORDER.indexOf(b[0]) + 1 || 99));
  const chip = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`;
  const n = (reads: boolean) => all.filter((tool) => tool.readOnly === reads).length;

  return (
    <Page title={t.apps.items.tools.name} hint={x.hint}>
      <nav className="flex flex-wrap gap-2 text-sm">
        <Link href="/tools" className={chip(!filter)}>{x.all} <span className="ml-1 tabular-nums text-mute">{all.length}</span></Link>
        <Link href="/tools?show=reads" title={x.readsHint} className={chip(filter === "reads")}>{x.reads} <span className="ml-1 tabular-nums text-mute">{n(true)}</span></Link>
        <Link href="/tools?show=changes" className={chip(filter === "changes")}>{x.changes} <span className="ml-1 tabular-nums text-mute">{n(false)}</span></Link>
      </nav>

      <div className="mt-8 space-y-8">
        {groups.map(([family, list]) => (
          <section key={family}>
            <h2 className="mb-2 text-xs uppercase tracking-wider text-mute">{x.groups[family] ?? family}</h2>
            <ul className="divide-y divide-line border-y border-line">
              {list.map((tool) => (
                <li key={tool.name}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-baseline gap-3 py-2.5 text-sm hover:bg-panel/60 [&::-webkit-details-marker]:hidden">
                      <ChevronRight size={14} className="shrink-0 self-center text-mute transition-transform group-open:rotate-90" aria-hidden />
                      <span className="w-44 shrink-0 truncate font-mono text-[13px]">{tool.name}</span>
                      <span className="min-w-0 flex-1 truncate text-mute group-open:whitespace-normal">{tool.description}</span>
                      <span className={`shrink-0 text-xs ${tool.readOnly ? "text-mute" : "text-accent"}`} title={tool.readOnly ? x.readsHint : undefined}>{tool.readOnly ? x.reads : x.changes}</span>
                    </summary>
                    <div className="max-w-3xl pb-4 pl-[26px] text-sm">
                      {tool.fields.length === 0 ? (
                        <p className="text-xs text-mute">{x.noInputs}</p>
                      ) : (
                        <>
                          <p className="text-xs text-mute">{x.inputs}</p>
                          <dl className="mt-1.5 grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-5 gap-y-1.5 text-xs">
                            {tool.fields.map((field) => (
                              <div key={field.name} className="contents">
                                <dt className="font-mono">{field.name}{field.required && <span className="ml-1.5 font-sans text-mute">{x.required}</span>}</dt>
                                <dd className="min-w-0 break-words text-mute"><span className="font-mono">{field.type}</span>{field.description && ` · ${field.description}`}</dd>
                              </div>
                            ))}
                          </dl>
                        </>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Page>
  );
}
