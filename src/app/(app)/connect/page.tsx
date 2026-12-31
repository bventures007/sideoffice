import { ActionForm } from "@/components/ActionForm";
import { Bot, Users } from "lucide-react";
import { mailboxesOf } from "@/core/mail";
import { CopyButton, CopyField } from "@/components/CopyField";
import { ConnectGuide } from "@/components/ConnectGuide";
import { NewDialog } from "@/components/NewDialog";
import { SettingsTabs } from "@/components/SettingsTabs";
import { scopeChoices, ScopeFields } from "@/components/ScopeFields";
import { ACCESS_AREA_KEYS, ACCESS_TEMPLATES, scopeEnded } from "@/core/access-scope";
import Link from "next/link";
import { format, Page } from "@/components/ui";
import { getI18n } from "@/i18n";
import { BRAND } from "@/core/brand";
import { WORK_CONTRACT, accessReach, aiUsage, coachSeatsOf, agentRoom, checkinLatest, connectorName, contractList, invitationList, listAgentTokens, memberConnectorName, membersCarried, rehearsalList, roleList, scheduleList, workDiscipline } from "@/core/ops";
import { Discipline } from "@/components/Discipline";
import { UsageCard } from "@/components/Usage";
import { origin } from "@/lib/origin";
import { noCloudAi } from "@/core/out-of-reach";
import { requireWorkspace } from "@/lib/session";
import { askCheckin, coachAreas, coachEnd, coachInviteSend, createInvitation, endShadow, startRehearsal, switchCofounder, renameToken, revokeInvitation, revokeToken, saveNudge, scopeInvitation, scopeToken, testNudge, toolsToken } from "../actions";
import { Expert, Row, Status, Tag } from "@/components/List";
import { toolsOffered } from "@/core/mcp";
import { buildInfo } from "@/lib/build";

/**
 * AI & access, sorted by the two questions a founder has: which AI my co-founder thinks with, and who else looks
 * in (someone else's AI with a part of the company, invited or narrowed on the consent page). How the two reach
 * each other is the tab Channels. Every access is a row that opens; what is rarely needed is closed.
 */
/** The chat AIs offered to connect next, by their own names. */
const AI_NAMES = { claude: "Claude", chatgpt: "ChatGPT", grok: "Grok" } as const;

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ full?: string; ai?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.connect;
  // How the AI behind an access is reached, in one phrase, with a dot in the state's colour.
  const reachOf = (id: string) => {
    const r = reaches.get(id);
    if (!r) return null;
    const words = r.state === "reachable" || r.state === "slow" ? x.nudge.reachState[r.state](r.minutes) : r.state === "schedule" ? x.nudge.reachState.schedule(r.everyMinutes) : x.nudge.reachState[r.state];
    const tone = r.state === "reachable" || r.state === "schedule" ? "bg-ok" : r.state === "failed" || r.state === "unanswered" ? "bg-danger" : "bg-warn";
    return { words, dot: <span aria-hidden className={`inline-block size-2 rounded-full ${tone}`} /> };
  };
  const [tokens, base, roles, checkins, invitations] = await Promise.all([listAgentTokens(workspace.id, { all: true }), origin(), roleList(workspace.id), checkinLatest(workspace.id), invitationList(workspace.id).then((l) => l.filter((i) => !i.scope.coach))]);
  const [rehearsals, carried, schedules, reaches, discipline, coaches] = await Promise.all([rehearsalList(workspace.id), membersCarried(workspace.id), scheduleList(workspace.id), accessReach(workspace.id), workDiscipline(workspace.id), coachSeatsOf(workspace.id)]);
  const usage = await aiUsage(workspace.id);
  // Which build answers and how many tools each access is offered, to hold against what its AI says it sees.
  const build = buildInfo();
  const toolCount = (scope: (typeof tokens)[number]["scope"]) => toolsOffered({ workspaceId: workspace.id, actor: "system", locale: workspace.locale, ...(scope ? { scope, readOnly: true } : {}) });
  const fullCount = toolCount(null);
  const coreCount = toolsOffered({ workspaceId: workspace.id, actor: "system", locale: workspace.locale, tools: { profile: "core", open: [] } });
  const countFor = (tok: (typeof tokens)[number]) => (tok.tools ? toolsOffered({ workspaceId: workspace.id, actor: "system", locale: workspace.locale, tools: tok.tools }) : fullCount);
  const boxes = await mailboxesOf(workspace.id);
  const contracts = await contractList(workspace.id);
  const full = (await searchParams).full === "agents";
  // After a refusal: which package, how many places, and the accesses never used, by name.
  const room = full ? await agentRoom(workspace.id) : null;
  const fullText = room?.full ? x.agentsFull(t.settings.plan.names[room.plan] ?? room.plan, room.limit!, room.neverUsed) : null;
  // The desk links here with the AI the person tapped, so its steps are open at once.
  const ai = (await searchParams).ai;
  // The connector carries the company's name, so an AI that holds two of them cannot mix them up.
  const connector = connectorName(workspace.name);
  // The co-founder's own accesses; a scoped one is someone else's AI, and an invited one shows with its invitation.
  const cofounder = tokens.filter((tok) => !tok.scope && !tok.invitationId);
  const narrowed = tokens.filter((tok) => tok.scope && !tok.invitationId);
  const byId = new Map(tokens.map((tok) => [tok.id, tok]));
  const day = (d: Date | string) => new Date(d).toLocaleDateString(locale, { timeZone: "UTC" });
  const sees = (sc: { areas: string[]; until?: string }) => `${x.scope.some(sc.areas.length)}${sc.until ? ` · ${scopeEnded(sc as never) ? x.scope.ended : x.scope.until(day(sc.until))}` : ""}`;
  const nowMs = new Date().getTime();
  // Green within a day, orange longer ago: the same dot the desk shows for the co-founder.
  const activity = (at: Date | null) => (at ? <Tag tone={nowMs - at.getTime() < 86400_000 ? "strong" : "quiet"} icon={<span className={`h-1.5 w-1.5 rounded-full ${nowMs - at.getTime() < 86400_000 ? "bg-ok" : "bg-warn"}`} />}>{x.cofounder.active(f.when(at))}</Tag> : <Tag tone="soft">{x.never}</Tag>);
  const lastSeen = cofounder.map((tok) => tok.lastUsedAt).filter((d): d is Date => Boolean(d)).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  // How the first part stands, said in that part: which AI it thinks with, or that none is connected yet.
  // The AI the human chose for the co-founder, if they chose one; the other accesses of the co-founder stand by.
  const primary = cofounder.find((tok) => tok.id === workspace.primaryAccessId && !tok.roleKey && tok.access === "write") ?? null;
  const canSwitch = (tok: (typeof cofounder)[number]) => !tok.roleKey && tok.access === "write";
  const able = cofounder.filter(canSwitch);
  // Which AI leads: the one chosen, or the only one there is. With several and none chosen, all work at once.
  const lead = primary ?? (able.length === 1 ? able[0] : null);
  const roleTag = (tok: (typeof cofounder)[number]) => (!canSwitch(tok) ? null : lead?.id === tok.id ? x.switch.primary : primary ? x.switch.standBy : null);
  // The chat AIs not connected yet, offered by name (the guide opens on the one tapped).
  // Every chat AI is offered, also one already connected: a second account of the same AI is an access of its own.
  const connected = (k: keyof typeof AI_NAMES) => cofounder.some((tok) => `${tok.name} ${tok.clientName ?? ""}`.toLowerCase().includes(k));
  const offers = (["claude", "chatgpt", "grok"] as const).map((k) => ({ k, label: connected(k) ? x.switch.addAnother(AI_NAMES[k]) : x.switch.add(AI_NAMES[k]) }));
  const connectButtons = (
    <div className="flex flex-wrap gap-2">
      {offers.map(({ k, label }) => <Link key={k} href={`/connect?ai=${k}#connect`} className="btn py-1">{label}</Link>)}
      <Link href="/connect?ai=other#connect" className="btn py-1">{x.switch.other}</Link>
    </div>
  );
  const status = primary ? x.switch.status(primary.name) : cofounder.length ? x.status.cofounder([...new Set(cofounder.map((tok) => tok.name))].join(", "), lastSeen ? f.when(lastSeen) : null) : x.status.none;
  const roleName = (key: string | null) => (key ? (roles.find((r) => r.key === key)?.name ?? key) : null);
  const scopeForm = (id: string, sc: Parameters<typeof scopeChoices>[2], action: typeof scopeToken, withAll: false | string) => (
    <ActionForm action={action} success={x.scope.saved} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      {withAll ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 font-medium">{x.scope.change}</legend>
          <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="mode" value="all" defaultChecked={!sc} /> {x.scope.everything} ({withAll})</label>
          <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="mode" value="some" defaultChecked={Boolean(sc)} /> {x.scope.only}</label>
        </fieldset>
      ) : <input type="hidden" name="mode" value="some" />}
      <ScopeFields checked={sc?.areas ?? ACCESS_TEMPLATES.tax} until={sc?.until} from={sc?.from} to={sc?.to} {...scopeChoices(boxes, contracts, sc, locale)} t={{ ...t.accessScope, choose: withAll ? t.accessScope.choose : x.scope.change, hint: sc ? undefined : t.accessScope.preset }} />
      <div><button className="btn py-1">{x.scope.save}</button></div>
    </ActionForm>
  );
  const renameForm = (id: string, name: string) => (
    <ActionForm action={renameToken} success={x.renamed} className="flex flex-wrap gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="name" defaultValue={name} maxLength={60} required aria-label={x.rename} className="field w-auto min-w-0 flex-1 py-1" />
      <button className="btn py-1">{x.rename}</button>
    </ActionForm>
  );
  const revokeButton = (action: typeof revokeToken, id: string, label: string, done: string) => (
    <ActionForm action={action} success={done}>
      <input type="hidden" name="id" value={id} />
      <button className="cursor-pointer text-xs text-danger hover:underline">{label}</button>
    </ActionForm>
  );
  // Each of the two parts opens with a line across, its sign and a title a size above everything inside it, so the page reads as two parts at a glance.
  // What adds to a part stands at its right, so the button sits with what it adds (inviting belongs to those who look in).
  const heading = (id: string, Icon: typeof Bot, title: string, hint: string, action?: React.ReactNode, first = false) => (
    <div id={id} className={`mb-5 flex scroll-mt-6 flex-wrap items-start gap-3 ${first ? "" : "mt-12 border-t border-line pt-8"}`}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-panel text-accent ring-1 ring-line"><Icon size={18} /></span>
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-mute">{hint}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
  const guide = (
    <>
      {connector === BRAND && <p className="mb-3 text-sm text-mute">{x.nameFirst} <Link href="/settings" className="text-ink underline underline-offset-4">{x.nameFirstLink}</Link></p>}
      {/* Keyed by the AI asked for: following a second link on this page opens that AI's steps, not the ones before. */}
      <ConnectGuide
        key={ai ?? "none"}
        initial={ai}
        mcpUrl={`${base}/api/mcp`}
        noCloudAi={noCloudAi(base)}
        connector={connector}
        team={roles.map((r) => ({ name: r.name, connector: memberConnectorName(r.name), url: `${base}/api/mcp/${r.key}` }))}
        t={{ ...x.guide, copy: t.common.copy }}
      />
    </>
  );

  const invite = (
    <NewDialog label={x.invite.new} close={t.common.close}>
      {/* Someone else's AI, decided ahead of time: what it sees, and who may accept it. */}
      <ActionForm action={createInvitation} success={x.invite.created} className="flex flex-col gap-4 text-sm">
        <p className="text-mute">{x.invite.intro}</p>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{x.invite.email}</span>
          <input name="email" type="email" required autoComplete="off" className="field" />
          <span className="text-xs text-mute">{x.invite.emailHint}</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{x.invite.name}</span>
          <input name="name" maxLength={60} placeholder={x.invite.namePlaceholder} className="field" />
        </label>
        <ScopeFields checked={ACCESS_TEMPLATES.tax} {...scopeChoices(boxes, contracts, null, locale)} t={{ ...t.accessScope, hint: t.accessScope.preset }} />
        <div><button className="btn-primary">{x.invite.create}</button></div>
      </ActionForm>
    </NewDialog>
  );

  return (
    <Page title={x.title} hint={x.hint} read above={<SettingsTabs at="/connect" t={t} />}>
      {fullText && <p role="alert" className="card mb-6 border-danger text-sm">{fullText}</p>}

      {/* The coach who prepared this office (rule 41): what they keep, which only the founder changes or ends. */}
      {coaches.map((c) => (
        <section key={c.id} className="card mb-8 flex flex-col gap-3 text-sm">
          <div>
            <h2 className="text-base font-semibold">{t.coach.seat.title}: {c.coachName}</h2>
            <p className="mt-1 text-mute">{c.invitedByFounder ? t.coach.seat.hintInvited : t.coach.seat.hint}{c.claimedAt ? ` (${t.coach.seat.since(f.when(c.claimedAt))})` : ""}</p>
          </div>
          <ActionForm action={coachAreas} success={t.coach.seat.saved} className="flex flex-col gap-3">
            <input type="hidden" name="seat" value={c.id} />
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
              <legend className="mb-2 text-xs text-mute">{t.coach.seat.areas}</legend>
              {ACCESS_AREA_KEYS.filter((a) => a !== "mail" && a !== "sources" && a !== "contracts").map((a) => (
                <label key={a} className="flex items-center gap-1.5"><input type="checkbox" name="area" value={a} defaultChecked={c.areas.includes(a)} />{t.accessScope.areas[a] ?? a}</label>
              ))}
            </fieldset>
            <div><button className="btn">{t.coach.seat.save}</button></div>
          </ActionForm>
          <ActionForm action={coachEnd} success={t.coach.seat.ended}>
            <input type="hidden" name="seat" value={c.id} />
            <button className="text-xs text-danger underline-offset-4 hover:underline">{t.coach.seat.end}</button>
          </ActionForm>
        </section>
      ))}

      {/* 1. The AI the co-founder thinks with: how it stands, its accesses, and the steps to connect one more. */}
      {heading("ai", Bot, x.cofounder.title, x.cofounder.hint, undefined, true)}
      <div className="mb-5"><Status alert={!cofounder.length}>{status}</Status></div>
      {cofounder.length > 0 ? (
        <>
          <ul className="divide-y divide-line border-y border-line">
            {cofounder.map((tok) => {
              const last = checkins.get(tok.id);
              const member = roleName(tok.roleKey);
              return (
                <Row key={tok.id} title={tok.name} sub={[roleTag(tok), x.access[tok.access], member && x.cofounder.member(member), reachOf(tok.id)?.words, tok.nudgeUrl && !tok.nudgeSigned && x.nudge.unprotected].filter(Boolean).join(" · ")} right={activity(tok.lastUsedAt)}>
                  <div className="flex flex-col gap-4">
                    <p className="text-mute">{[x.access[tok.access], member && x.cofounder.member(member)].filter(Boolean).join(" · ")}</p>
                    {reachOf(tok.id) && <p className="flex items-center gap-2 text-xs">{reachOf(tok.id)!.dot}{reachOf(tok.id)!.words}</p>}
                    {/* A wake-up address without a secret: anyone who learns it can knock, so say so where the founder looks. */}
                    {tok.nudgeUrl && !tok.nudgeSigned && <p className="text-xs text-warn">{x.nudge.unprotected}: {x.nudge.unprotectedWhy}</p>}
                    <p className="text-xs text-mute">{x.tools(build.version, countFor(tok))}</p>
                    {/* Which AI carries the routines is chosen on the AI itself, so the box below repeats no list. */}
                    {canSwitch(tok) && able.length > 1 && (
                      <ActionForm action={switchCofounder} success={x.switch.done}>
                        <input type="hidden" name="id" value={primary?.id === tok.id ? "" : tok.id} />
                        {primary?.id === tok.id
                          ? <button className="cursor-pointer text-xs text-mute hover:text-ink hover:underline">{x.switch.all}</button>
                          : <button className="btn-primary py-1">{primary ? x.switch.to(tok.name) : x.switch.lead(tok.name)}</button>}
                      </ActionForm>
                    )}
                    {renameForm(tok.id, tok.name)}
                    <div>{revokeButton(revokeToken, tok.id, x.revoke, t.common.removed)}</div>
                  </div>
                  <Expert label={t.common.expert}>
                    {/* The address it was connected with, to enter again when the AI lost the connector or a second account needs it. */}
                    <div className="mb-3"><CopyField label={x.cofounder.address} value={tok.roleKey ? `${base}/api/mcp/${tok.roleKey}` : `${base}/api/mcp`} copy={t.common.copy} /></div>
                    <p className="mb-3 text-mute">{x.cofounder.how}: {tok.clientId ? `${x.viaConsent} (${tok.clientName})` : x.cofounder.viaToken}, {x.cofounder.since(day(tok.createdAt))}.</p>
                    {/* Waking the AI behind this access: its webhook, a try, a check-in, and what it last said. */}
                    <details className="mb-3 rounded-lg border border-line px-4 py-3">
                      <summary className="cursor-pointer font-medium">{x.cofounder.wake}{tok.nudgeUrl && <span className="font-normal text-mute"> · {x.nudge.on}</span>}{tok.nudgeUrl && !tok.nudgeSigned && <span className="font-normal text-warn"> · {x.nudge.unprotected}</span>}</summary>
                      <div className="mt-3 flex flex-col gap-3">
                        <p className="text-xs text-mute">{x.nudge.intro}</p>
                        <p className="text-xs text-mute">{x.nudge.reachHow}</p>
                        {last && <p className="text-xs">{x.nudge.last}: {x.nudge.states[last.state]}, {f.when(last.at)}. {last.summary}{last.next && ` · ${last.next}`}</p>}
                        <CopyField wrap label={x.nudge.promptLabel} value={x.nudge.prompt(tok.roleKey ? memberConnectorName(member ?? connector) : connector)} copy={t.common.copy} />
                        <p className="-mb-1 border-t border-line pt-3 text-xs text-mute">{x.nudge.yourself}</p>
                        <ActionForm action={saveNudge} success={x.nudge.saved} className="flex flex-col gap-3">
                          <input type="hidden" name="id" value={tok.id} />
                          <label className="flex flex-col gap-1 text-xs text-mute">{x.nudge.url}<input name="url" type="url" inputMode="url" defaultValue={tok.nudgeUrl ?? ""} placeholder="https://" className="field py-1" /></label>
                          <label className="flex flex-col gap-1 text-xs text-mute">
                            {x.nudge.secret}
                            <input name="secret" type="password" autoComplete="off" className="field py-1" placeholder={tok.nudgeSigned ? "••••••••" : ""} />
                            <span>{tok.nudgeSigned ? `${x.nudge.secretKept} ` : ""}{x.nudge.secretHint}</span>
                          </label>
                          <div><button className="btn py-1">{x.nudge.save}</button></div>
                        </ActionForm>
                        {tok.nudgeUrl && (
                          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                            <ActionForm action={testNudge} success={x.nudge.tested}>
                              <input type="hidden" name="id" value={tok.id} />
                              <button className="btn py-1 text-xs">{x.nudge.test}</button>
                            </ActionForm>
                            <ActionForm action={askCheckin} success={x.nudge.asked}>
                              <input type="hidden" name="id" value={tok.id} />
                              <button className="btn py-1 text-xs">{x.nudge.ask}</button>
                            </ActionForm>
                            {tok.nudgedAt && <span className="text-xs text-mute">{x.nudge.lastNudged} {f.when(tok.nudgedAt)}</span>}
                          </div>
                        )}
                      </div>
                    </details>
                    {/* Which tools it is offered: the core profile (it opens more groups itself) or every tool. */}
                    <details className="mb-3 rounded-lg border border-line px-4 py-3">
                      <summary className="cursor-pointer font-medium">{x.cofounder.toolSet}</summary>
                      <ActionForm action={toolsToken} success={x.cofounder.toolSaved} className="mt-3 flex flex-col gap-2 text-sm">
                        <input type="hidden" name="id" value={tok.id} />
                        <p className="text-xs text-mute">{x.cofounder.toolHint}</p>
                        <label className="flex items-center gap-2"><input type="radio" name="tools" value="core" defaultChecked={Boolean(tok.tools)} />{x.cofounder.toolCore(coreCount)}</label>
                        <label className="flex items-center gap-2"><input type="radio" name="tools" value="full" defaultChecked={!tok.tools} />{x.cofounder.toolFull(fullCount)}</label>
                        {tok.tools?.open.length ? <p className="text-xs text-mute">{x.cofounder.toolOpened(tok.tools.open.join(", "))}</p> : null}
                        <div><button className="btn py-1">{x.cofounder.toolSave}</button></div>
                      </ActionForm>
                    </details>
                    <details className="rounded-lg border border-line px-4 py-3">
                      <summary className="cursor-pointer font-medium">{x.cofounder.narrow}</summary>
                      <div className="mt-3">{scopeForm(tok.id, null, scopeToken, x.access[tok.access])}</div>
                    </details>
                  </Expert>
                </Row>
              );
            })}
          </ul>
          {/* Your AIs: with one, why the others help and where to connect them; with several, which carries the routines; and which member thinks with an AI of its own. */}
          {(able.length > 0 || carried.size > 0) && (
            <div className="card mt-4 flex flex-col gap-3 text-sm">
              <p className="font-medium">{x.switch.title}</p>
              {carried.size > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-xs text-mute">{x.switch.carries}</p>
                  <ul className="flex flex-col gap-1">
                    {[...carried].map(([member, ai]) => <li key={member}>{x.switch.carriesMember(ai, roleName(member) ?? member, schedules.filter((e) => e.roleKey === member).length)}</li>)}
                    <li className="text-mute">{lead ? x.switch.carriesRest(lead.name) : x.switch.carriesAll}</li>
                  </ul>
                </div>
              )}
              {able.length === 0 ? null : able.length === 1 ? (
                <>
                  <p className="text-mute">{x.switch.none(able[0].name)}</p>
                  {connectButtons}
                </>
              ) : (
                <>
                  <p className="text-mute">{primary ? x.switch.hint : x.switch.choose}</p>
                  {connectButtons}
                </>
              )}
            </div>
          )}
          {/* How well each AI reports its runs here, read off the runs (`workDiscipline`). */}
          {discipline.length > 0 && <div className="mt-4"><Discipline rows={discipline} t={t.discipline} when={f.when} /></div>}
          {/* What each AI says of its own allowance: the office cannot see it in their apps (`aiUsage`). */}
          {able.length > 0 && <div id="usage" className="mt-4 scroll-mt-4"><UsageCard rows={usage} t={x.usage} when={f.when} /></div>}
          {/* The status of the AI (what is kept in the office, what is open, a changed account) lives in one place: the
              dialog of the main AI on the desk. Here only what a second AI or running alongside asks of the founder. */}
          {(able.length > 0 || workspace.shadowSince) && (
            <div id="ready" className="card mt-4 scroll-mt-4 flex flex-col gap-2 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-mute">{x.ready.statusHint}</p>
                <Link href="/desk#status" className="btn shrink-0 py-1">{x.ready.status}</Link>
              </div>
              {workspace.shadowSince && (
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  <p>{x.ready.shadow(day(workspace.shadowSince))}</p>
                  <p className="text-mute">{x.ready.shadowHint}</p>
                  <ActionForm action={endShadow} success={x.ready.shadowEnded}><button className="btn py-1">{x.ready.shadowEnd}</button></ActionForm>
                </div>
              )}
              {/* The rehearsal: an AI other than the one doing the work reads everything, changes nothing and says what it misses. */}
              {able.length >= 2 && (
                <div className="flex flex-col gap-3 border-t border-line pt-3">
                  <p className="font-medium">{x.rehearse.title}</p>
                  <p className="text-mute">{x.rehearse.hint}</p>
                  {able.filter((tok) => tok.id !== primary?.id).map((tok) => {
                    const mine = rehearsals.filter((r) => r.accessId === tok.id);
                    const open = mine.find((r) => !r.answeredAt);
                    const last = mine.find((r) => r.answeredAt);
                    const list = (title: string, items: string[]) => items.length > 0 && (<div><p className="text-mute">{title}</p><ul className="list-disc pl-5">{items.map((it, n) => <li key={n}>{it}</li>)}</ul></div>);
                    return (
                      <div key={tok.id} className="flex flex-col gap-2">
                        {open ? (
                          <>
                            <p>{x.rehearse.open(tok.name, f.when(open.askedAt))}</p>
                            {!tok.nudgeUrl && <CopyField wrap label={x.rehearse.send} value={x.rehearse.sentence(connector)} copy={t.common.copy} />}
                          </>
                        ) : (
                          <ActionForm action={startRehearsal} success={x.rehearse.started}>
                            <input type="hidden" name="id" value={tok.id} />
                            <button className="btn py-1">{last ? x.rehearse.again(tok.name) : x.rehearse.start(tok.name)}</button>
                          </ActionForm>
                        )}
                        {last && (
                          <details className="rounded-lg border border-line px-4 py-3" open={!open}>
                            <summary className="cursor-pointer">{x.rehearse.answered(tok.name, f.when(last.answeredAt!))}</summary>
                            <div className="mt-3 flex flex-col gap-3">
                              {last.missing.length ? list(x.rehearse.missing, last.missing) : <p>{x.rehearse.nothingMissing}</p>}
                              {list(x.rehearse.unclear, last.unclear)}
                              {list(x.rehearse.tomorrow, last.tomorrow)}
                              <p className={last.changed ? "text-danger" : "text-mute"}>{x.rehearse.changed(last.changed)}</p>
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {/* The contract every AI keeps. The main AI has it from every briefing; only a further bot or routine needs it pasted, so it is one strip that says when, never the text itself. */}
          <div id="contract" className="card mt-4 flex scroll-mt-4 items-center gap-3 text-sm">
            <span className="min-w-0 flex-1"><span className="font-medium">{x.cofounder.contract}</span><span className="block text-mute">{x.cofounder.contractHint}</span></span>
            <CopyButton small value={WORK_CONTRACT} copy={x.cofounder.contractCopy} />
          </div>
          {/* The links that name an AI (here, on the desk, on Team) jump here, so the steps open where they are seen. */}
          <details id="connect" className="mt-3 scroll-mt-6" open={Boolean(ai)}>
            <summary className="cursor-pointer text-sm text-mute hover:text-ink">{x.cofounder.more}</summary>
            <div className="mt-3">{guide}</div>
          </details>
        </>
      ) : (
        <div id="connect" className="scroll-mt-6">{guide}</div>
      )}

      {/* A founder invites a coach they know into this office (rule 41): their decision on an access, so a form here. */}
      <section id="coach" className="card mb-8 mt-8 flex flex-col gap-3 text-sm">
        <div>
          <h2 className="text-base font-semibold">{t.coach.invite.title}</h2>
          <p className="mt-1 text-mute">{t.coach.invite.hint}</p>
        </div>
        <ActionForm action={coachInviteSend} success={t.coach.invite.sent} className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1"><span className="text-xs text-mute">{t.coach.invite.email}</span><input name="email" type="email" required placeholder={t.coach.invite.emailExample} className="field" /></label>
          <button className="btn-primary">{t.coach.invite.send}</button>
        </ActionForm>
      </section>

      {/* 2. Someone else's AI with a part of the company: invited ahead of time, or narrowed when it was let in. */}
      {heading("guests", Users, x.guests.title, x.guests.hint, invite)}
      {invitations.length + narrowed.length === 0 ? (
        <p className="text-sm text-mute">{x.guests.none}</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {invitations.map((inv) => {
            const access = inv.accessId ? byId.get(inv.accessId) : undefined;
            const url = `${base}/api/mcp/i/${inv.code}`;
            // A guest in a room with a contact is invited from that contact's page, and sees that room only.
            const message = <CopyField wrap label={x.invite.message} value={inv.scope.room ? t.contacts.room.text(workspace.name, url, inv.email) : x.invite.text(workspace.name, url, inv.email)} copy={t.common.copy} />;
            return (
              <Row key={inv.id} title={inv.name} sub={`${inv.email} · ${sees(inv.scope)}`} right={scopeEnded(inv.scope) ? <Tag tone="warn">{x.scope.ended}</Tag> : !inv.acceptedAt ? <Tag tone="attention">{x.guests.waiting}</Tag> : access?.lastUsedAt ? activity(access.lastUsedAt) : <Tag tone="soft">{x.guests.notYet}</Tag>} open={!inv.acceptedAt}>
                <div className="flex flex-col gap-4">
                  <p className="text-mute">{inv.email} · {sees(inv.scope)}</p>
                  {!inv.acceptedAt ? (<><p>{x.guests.send}</p>{message}</>) : <p className="text-mute">{x.guests.acceptedOn(day(inv.acceptedAt))}</p>}
                  {!inv.scope.room && (
                    <details className="rounded-lg border border-line px-4 py-3">
                      <summary className="cursor-pointer font-medium">{x.scope.change}</summary>
                      <div className="mt-3">{scopeForm(inv.id, inv.scope, scopeInvitation, false)}</div>
                    </details>
                  )}
                  <div>{revokeButton(revokeInvitation, inv.id, x.invite.revoke, x.invite.revoked)}</div>
                </div>
                <Expert label={t.common.expert}>
                  <div className="flex flex-col gap-3">
                    {inv.acceptedAt && message}
                    <CopyField label={x.invite.address} value={url} copy={t.common.copy} />
                  </div>
                </Expert>
              </Row>
            );
          })}
          {narrowed.map((tok) => (
            <Row key={tok.id} title={tok.name} sub={`${x.guests.viaConsent} · ${sees(tok.scope!)}`} right={activity(tok.lastUsedAt)}>
              <div className="flex flex-col gap-4">
                <p className="text-mute">{x.guests.viaConsent} · {sees(tok.scope!)}</p>
                <p className="text-xs text-mute">{x.tools(build.version, toolCount(tok.scope))}</p>
                {renameForm(tok.id, tok.name)}
                <details className="rounded-lg border border-line px-4 py-3">
                  <summary className="cursor-pointer font-medium">{x.scope.change}</summary>
                  <div className="mt-3">{scopeForm(tok.id, tok.scope, scopeToken, x.access[tok.access])}</div>
                </details>
                <div>{revokeButton(revokeToken, tok.id, x.revoke, t.common.removed)}</div>
              </div>
            </Row>
          ))}
        </ul>
      )}

    </Page>
  );
}
