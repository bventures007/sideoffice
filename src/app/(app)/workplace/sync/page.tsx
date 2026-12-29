import { redirect } from "next/navigation";
import { format, Page } from "@/components/ui";
import { OfficeTabs } from "@/components/OfficeTabs";
import { accessLabels, journalQuery, mirrorChecksum, mirrorInventory } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { CommandCentre } from "../../desk/Setup";

/**
 * The sync with the AI things were mirrored from, as a tab of the Office: one checksum over the mirror, the pieces per
 * area and the last checks, with "Check sync" (rule 14). It was a chip of the desk; the desk keeps one quiet line
 * that leads here while something differs. Nothing mirrored, nothing to show: the tab is not offered then.
 */
export default async function OfficeSync() {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const sum = await mirrorChecksum(workspace.id);
  if (!sum) redirect("/workplace");
  const [inventory, labels, entries] = await Promise.all([
    mirrorInventory(workspace.id),
    accessLabels(workspace.id),
    journalQuery(workspace.id, { type: "mirror.checked", limit: 6 }),
  ]);
  const checks = entries.map((e) => {
    // Named by the bot that checked, with its AI as the place, where it said which bot it is.
    const who = e.actor.startsWith("agent:") ? labels.get(e.actor.slice("agent:".length)) : undefined;
    const d = e.details as { livesIn: string; items?: unknown[]; counts?: Record<string, number> };
    const c = d.counts ?? {};
    return { id: e.id, at: e.at, livesIn: d.livesIn, by: who && who !== d.livesIn ? who : undefined, count: d.items?.length ?? 0, inStep: c.in_step ?? 0, taken: (c.present ?? 0) + (c.cut_at_source ?? 0) + (c.moved ?? 0), withOthers: c.text_missing ?? 0, off: (c.differs ?? 0) + (c.missing_here ?? 0) + (c.gone_there ?? 0) + (c.truncated ?? 0) + (c.maybe_truncated ?? 0) };
  });
  const nav = Object.fromEntries(Object.entries(t.nav).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  return (
    <Page title={t.desk.officeSync} hint={t.desk.setupLive.centerHint} above={<OfficeTabs at="/workplace/sync" t={t} sync />}>
      <div className="flex flex-col rounded-xl border border-line bg-panel/70">
        <CommandCentre x={t.desk.setupLive} sum={sum} inventory={inventory} checks={checks} nav={nav} when={f.when} />
      </div>
    </Page>
  );
}
