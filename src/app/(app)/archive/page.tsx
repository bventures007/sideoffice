import Link from "next/link";
import { Group, Row } from "@/components/List";
import { Page } from "@/components/ui";
import { cookies } from "next/headers";
import { STAGE_VIEW, stageViewOf } from "@/components/nav-all";
import { archiveCounts, companyStage } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";

/**
 * The Archive: the pages the tool needs more than the founder does, one row each with the count that says whether
 * a look is worth it. Nothing lives here; each row leads to the page it stands for. Every page of the sidebar's
 * `deep` entries has its row (rule 15); Team only from the stage that brings it, as the sidebar would show it.
 */
export default async function ArchivePage() {
  const { workspace, demo, playground } = await requireWorkspace();
  const { t } = await getI18n();
  const x = t.archive;
  const jar = await cookies();
  const [c, level] = await Promise.all([archiveCounts(workspace.id), companyStage(workspace.id, { view: playground || demo ? stageViewOf(jar.get(STAGE_VIEW)?.value) : null })]);
  const row = (key: keyof typeof x.items, href: string, n: number) => {
    const it = x.items[key];
    return <Row key={key} title={it.title} sub={it.sub} href={href} right={<span className="text-mute">{it.n(n)}</span>} />;
  };
  return (
    <Page title={x.title} hint={x.hint}>
      <div className="space-y-8">
        <Group title={x.made}>
          {row("documents", "/documents", c.documents)}
          {row("files", "/files", c.files)}
          {row("books", "/books", c.records)}
          {row("journal", "/journal", c.journalWeek)}
        </Group>
        <Group title={x.how}>
          {row("brain", "/brain", c.knowledgeGaps)}
          {row("rules", "/rules", c.rules)}
          {row("skills", "/skills", c.skills)}
          {level.shown >= 3 && row("team", "/team", c.team)}
          {row("accounts", "/accounts", c.accounts)}
        </Group>
        <p className="text-sm text-mute">
          <Link href="/profile" className="underline underline-offset-4 hover:text-ink">{x.all}</Link>
        </p>
      </div>
    </Page>
  );
}
