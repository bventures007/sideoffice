import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Status } from "@/components/List";
import { Empty, format, Frame, Page, Toolbar } from "@/components/ui";
import { ViewSwitch } from "@/components/ViewSwitch";
import { OfficeTabs } from "@/components/OfficeTabs";
import { kpiSources, MEMBER_VIEW, chatThreads, chatsUnfiled, COFOUNDER_KEY, FEED_FILTERS, listAgentTokens, mailPost, memberFeed, memberView, mirrorChecksum, officeAtWork, OpsError, roleList, taskHistory, teamOffice, teamTree, workDiscipline, workerGet, type FeedFilter } from "@/core/ops";
import { Discipline } from "@/components/Discipline";
import { calTone } from "@/components/calendar-tones";
import { Member, MEMBER_DESK_VIEWS, type MemberDeskView } from "../team/Member";
import { Office } from "../team/Office";
import { officeViewOf, OFFICE_VIEW } from "../team/office-view";
import { OrgChart } from "../team/OrgChart";
import { memberWho } from "../team/who";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";

/**
 * The office: the team at work as an organigram (`OrgChart`, once anyone is placed) or as tiles, the founder's own desk and the co-founder first, and one page per member
 * behind each tile (`?m=<key>`, the co-founder's under `cofounder`), and beside the tiles the team room (`?v=talk`), where
 * the team keeps each other up to date. Setting members up stays on the Team page.
 */
export default async function OfficePage({ searchParams }: { searchParams: Promise<{ m?: string; v?: string; f?: string; t?: string }> }) {
  const { m: memberKey, v, f: feedFilter, t: taskId } = await searchParams;
  const { workspace, support } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.team;
  const dayFmt = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  const nowAt = new Date();
  const [roles, tokens] = await Promise.all([roleList(workspace.id), listAgentTokens(workspace.id)]);
  const workers = new Map(await Promise.all(roles.filter((r) => r.way === "worker").map(async (r) => [r.key, await workerGet(workspace.id, r.key)] as const)));
  const { whoOf } = memberWho({ t, when: f.when, now: nowAt.getTime(), tokens, workers });
  // A member's colour is its place in the team, as in the timetable and the task list.
  const toneOf = (key: string) => calTone(roles.findIndex((r) => r.key === key));
  // A task with no giving member came from the co-founder as a whole.
  const member = (key: string | null) => (key ? roles.find((r) => r.key === key)?.name ?? key : t.desk.cofounder);
  // The co-founder on its own tile and page: the AI it thinks with, and whether it came in lately.
  const coWho = (o: { presence: string; thinksWith: string | null }) => ({
    name: x.office.cofounderName,
    label: o.thinksWith ? x.office.thinksWith(o.thinksWith) : x.office.noAi,
    tone: o.presence === "now" || o.presence === "recent" ? "bg-ok" : o.presence === "away" ? "bg-warn" : "bg-danger",
  });

  if (memberKey) {
    const co = memberKey === COFOUNDER_KEY;
    const role = co ? null : roles.find((r) => r.key === memberKey);
    if (!co && !role) notFound();
    const [view, feed, office, post, chats, unfiled] = await Promise.all([
      memberView(workspace.id, memberKey, nowAt).catch((e) => { if (e instanceof OpsError) notFound(); throw e; }),
      memberFeed(workspace.id, memberKey, { now: nowAt }).catch((e) => { if (e instanceof OpsError) notFound(); throw e; }),
      co ? teamOffice(workspace.id, nowAt) : null,
      co ? Promise.resolve([]) : mailPost(workspace.id, memberKey, nowAt),
      // The founder's chats with it in its AI's own app (work_chat); the co-founder's are those filed for no member.
      support ? null : chatThreads(workspace.id, { member: memberKey }),
      co && !support ? chatsUnfiled(workspace.id, nowAt) : Promise.resolve([]),
    ]);
    const sources = await kpiSources(workspace.id, view.figures.slice(0, MEMBER_VIEW.tiles).map((k) => k.key));
    const onDesk = taskId && [...view.tasks, ...view.done, ...view.gave].some((task) => task.id === taskId);
    const history = onDesk ? await taskHistory(workspace.id, taskId).catch(() => null) : null;
    const who = office ? { ...coWho(office.cofounder), note: "" } : whoOf(role!).who;
    const deskView: MemberDeskView = MEMBER_DESK_VIEWS.includes(v as MemberDeskView) ? (v as MemberDeskView) : "feed";
    const filter: FeedFilter = feedFilter && feedFilter in FEED_FILTERS ? (feedFilter as FeedFilter) : "all";
    return (
      // Its own header, with the member's square beside the name, and less room above than `Page` gives, so the desk fits the
      // screen. No rail of rooms and other desks beside it: here the founder looks at this one member only.
      <Frame className="py-4">
        <Member
          view={office ? { ...view, role: { ...view.role, name: x.office.cofounderName } } : view}
          sources={sources} feed={feed} post={post} chats={chats?.threads ?? []} unfiled={unfiled} v={deskView} f={filter} opened={onDesk && history ? { id: taskId, history } : null}
          short={co ? x.office.cofounderShort : undefined}
          t={t} locale={locale} timeZone={workspace.timezone} tone={co ? "bg-ink" : toneOf(memberKey)}
          who={who} nameOf={member} now={nowAt}
        />
      </Frame>
    );
  }

  // The team room moved to the Rooms page with the others; an old link to the talk lands there.
  if (v === "talk") redirect("/rooms?r=team");

  const [office, discipline, mirrored] = await Promise.all([teamOffice(workspace.id, nowAt), workDiscipline(workspace.id, nowAt), mirrorChecksum(workspace.id)]);
  // An organigram once anyone is placed, unless this device chose the tiles; before that there is nothing to choose.
  const { known } = teamTree(roles);
  const view = known ? officeViewOf((await cookies()).get(OFFICE_VIEW)?.value) ?? "chart" : "tiles";
  const shared = { office, cofounder: coWho(office.cofounder), t: x, toneOf, whoOf: (key: string) => whoOf(roles.find((r) => r.key === key)!).who };
  return (
    <Page title={x.office.page} hint={view === "chart" ? x.org.hint : x.office.hint} above={<OfficeTabs at="/workplace" t={t} sync={Boolean(mirrored)} />}>
      <div className="mb-6">
        <Toolbar right={known && <ViewSwitch cookie={OFFICE_VIEW} current={view} label={x.org.view} options={[{ key: "chart", label: x.org.chart }, { key: "tiles", label: x.org.tiles }]} />}>
          <Status alert={office.you.needsYou > 0}>{x.office.status(officeAtWork(office).length, office.you.needsYou)}</Status>
        </Toolbar>
      </div>
      {view === "chart" ? <OrgChart {...shared} /> : <Office {...shared} when={f.when} day={(d) => dayFmt.format(new Date(`${d}T12:00:00Z`))} />}
      {discipline.length > 0 && <div className="mt-6"><Discipline rows={discipline} t={t.discipline} when={f.when} /></div>}
      {roles.length === 0 && (
        <div className="mt-6">
          <Empty>{x.office.noMembers} <Link href="/team" className="underline underline-offset-4 hover:text-ink">{t.nav.team}</Link></Empty>
        </div>
      )}
    </Page>
  );
}
