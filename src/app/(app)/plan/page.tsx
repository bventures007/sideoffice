import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Markdown } from "@/components/Markdown";
import { VoiceField } from "@/components/Voice";
import { Empty, Page, Reason } from "@/components/ui";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { saveMandate } from "../actions";

/**
 * "Our plan": the one page founder and co-founder both go by (the workspace's `mandate`), read first and edited
 * behind a click. It has a place of its own in the sidebar because it matters more to the founder than any rule.
 */
export default async function PlanPage() {
  const { workspace } = await requireWorkspace();
  const { t } = await getI18n();
  const x = t.plan;
  const plan = workspace.mandate?.trim() ?? "";
  return (
    <Page title={x.title} hint={x.hint} read>
      {plan ? <Markdown text={plan} className="text-sm" /> : <Empty>{x.empty}</Empty>}
      <details className="group mt-8 rounded-xl border border-line text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 hover:bg-panel/60 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={14} className="shrink-0 text-mute transition-transform group-open:rotate-90" aria-hidden />
          <span className="font-medium">{x.edit}</span>
        </summary>
        <ActionForm action={saveMandate} success={t.common.saved} className="flex flex-col gap-3 px-3 pb-3">
          <p className="text-mute">{x.editHint}</p>
          <VoiceField multiline name="mandate" required rows={24} defaultValue={workspace.mandate ?? ""} className="field leading-relaxed" aria-label={x.title} t={t.voice} />
          <Reason label={t.common.reason} />
          <div><button className="btn">{t.common.save}</button></div>
        </ActionForm>
      </details>
      <p className="mt-4 text-sm text-mute">
        <Link href="/rules" className="underline underline-offset-4 hover:text-ink">{x.rules} →</Link>
      </p>
    </Page>
  );
}
