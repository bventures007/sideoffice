import Link from "next/link";
import { withoutLivesIn } from "@/core/lives-in";
import { ActionForm } from "@/components/ActionForm";
import { NewDialog } from "@/components/NewDialog";
import { RoleAccess } from "@/components/RoleAccess";
import { Empty, format, Page, Reason } from "@/components/ui";
import { Expert, Group, Row, Status, Tag } from "@/components/List";
import { accountList, COFOUNDER_KEY, LEAD_FOUNDER, listAgentTokens, scheduleOccurrences, workerProgress, memberConnectorName, platformWorker, roleList, ruleList, scheduleList, skillList, teamTasks, WORKER, WORKER_TIERS, workerGet } from "@/core/ops";
import { LLM_PROVIDERS, llmProviderOf } from "@/lib/llm";
import { budgetKey } from "@/core/rule-templates";
import { ROLE_TEMPLATES } from "@/core/skill-templates";
import { memberWho } from "./who";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { CREDITS } from "@/core/plans";
import { isAdmin, requireWorkspace } from "@/lib/session";
import { origin } from "@/lib/origin";
import { CopyField } from "@/components/CopyField";
import { AiChoice, type AiOption } from "@/components/AiChoice";
import { addSkills, removeRole, saveWorker, setRoleLead, setRoleWay } from "../actions";

export default async function TeamPage() {
  const { workspace, user, playground } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.team;
  const [roles, skills, tokens, plans, between, accounts, rules] = await Promise.all([roleList(workspace.id), skillList(workspace.id, { activeOnly: true }), listAgentTokens(workspace.id), scheduleList(workspace.id), teamTasks(workspace.id), accountList(workspace.id), ruleList(workspace.id)]);
  // Workers are an experiment: the operator, and anyone in their own sandbox, may set one up.
  const workersAllowed = playground || isAdmin(user);
  const workers = new Map(await Promise.all(roles.filter((r) => r.way === "worker" || workersAllowed).map(async (r) => [r.key, await workerGet(workspace.id, r.key)] as const)));
  // The timetable a week back and a week ahead, and the runs of AI employees on the tasks that lie with someone.
  const nowAt = new Date();
  const [occ, progress] = await Promise.all([
    scheduleOccurrences(workspace.id, new Date(nowAt.getTime() - 7 * 86_400_000), new Date(nowAt.getTime() + 7 * 86_400_000), { now: nowAt }),
    workerProgress(workspace.id, between.filter((b) => roles.some((r) => r.key === b.to && r.way === "worker")).map((b) => b.id)),
  ]);
  const aiBudget = rules.find((r) => r.key === budgetKey(WORKER.category))?.value;
  // Credits in euros for a human to judge by, at the credit pack's price: an estimate, said as one.
  const money = new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency: "EUR" });
  const euro = (credits: number, exact = false) => {
    const v = exact ? credits : (credits * CREDITS.pack.price) / CREDITS.pack.credits;
    return money.format(exact || v < 1 ? Math.round(v * 100) / 100 : Math.round(v * 2) / 2);
  };
  // The AI subscriptions the human connected, told apart by the name the application gave when it was approved:
  // each can work for one member as a bot of its own, at that member's address.
  const base = await origin();
  const GUIDES = ["claude", "chatgpt", "grok"] as const;
  const { appOf, whoOf } = memberWho({ t, when: f.when, now: nowAt.getTime(), tokens, workers });
  const apps = [...new Map(tokens.map((k) => appOf(k)).map((a) => [a.key, a])).values()];
  const missing = GUIDES.filter((g) => !apps.some((a) => a.key === g));
  // A worker on credits needs the platform's own model on this server.
  const platformReady = Boolean(platformWorker("specialist"));
  // A task with no giving member came from the co-founder as a whole.
  const member = (key: string | null) => (key ? roles.find((r) => r.key === key)?.name ?? key : t.desk.cofounder);
  // Whom a member reports to, in words; and who works under it, near or far, and so cannot lead it.
  const leadName = (to: string | null) => (to === LEAD_FOUNDER ? x.org.self : to === COFOUNDER_KEY ? x.office.cofounderName : roles.find((r) => r.key === to)?.name ?? null);
  const below = (key: string, seen = new Set<string>()): Set<string> => { for (const r of roles) if (r.reportsTo === key && !seen.has(r.key)) { seen.add(r.key); below(r.key, seen); } return seen; };
  const skillName = (key: string) => skills.find((k) => k.key === key)?.name;
  // The clock is read once per request; "active now" means seen in the last five minutes.
  const now = nowAt.getTime();
  const access = { createAccess: x.createAccess, renewAccess: x.renewAccess, tokenOnce: x.tokenOnce, token: t.connect.token, copy: t.common.copy };



  return (
    <Page
      title={x.title}
      hint={x.hint}
    >
      {roles.length === 0 ? (
        <div>
          <Empty>
            <span className="block">{x.empty}</span>
            <ActionForm action={addSkills} success={t.common.added} className="mt-4">
              <button name="standard" value="1" className="btn-primary">{x.loadStandard}</button>
            </ActionForm>
          </Empty>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Status>{x.status(roles.length, roles.filter((r) => r.way === "connected" && !tokens.some((k) => k.roleKey === r.key || k.id === r.tokenId)).length, between.filter((b) => b.to).length)}</Status>
          <Group title={x.title}>
            {roles.map((r) => {
              const token = tokens.find((k) => k.id === r.tokenId);
              const live = Boolean(token?.lastUsedAt && now - token.lastUsedAt.getTime() < 5 * 60000);
              const planned = plans.filter((p) => p.roleKey === r.key && p.active);
              const mine = r.skillKeys.filter(skillName);
              const withIt = between.filter((b) => b.to === r.key);
              const gave = between.filter((b) => b.from === r.key);
              const held = accounts.filter((a) => a.roleKeys.includes(r.key));
              // Who works for it, said in one line: the co-founder along, a subscription as a bot of its own, an AI
              // employee of ours or on the human's key, or by hand.
              const { wk, wx, ownToken, ownApp, along, ours, who } = whoOf(r);
              // What lies with it now: its tasks, a run of its AI employee, the next and the last entry of the timetable.
              const runs = withIt.map((b) => progress.get(b.id)?.run).filter((run) => run && (run.status === "running" || run.status === "waiting"));
              const mineOcc = occ.filter((o) => o.roleKey === r.key);
              const next = mineOcc.find((o) => o.dueAt.getTime() > now && !o.run && !o.paused);
              const last = mineOcc.filter((o) => o.run && o.run.status !== "running" && o.dueAt.getTime() <= now).at(-1);
              const brief = [
                withIt.length ? x.now.tasks(withIt.length) : null,
                runs.length ? x.now.working : null,
                next ? x.now.next(f.when(next.dueAt)) : null,
              ].filter(Boolean).join(" · ");
              const leadIs = leadName(r.reportsTo);
              const under = below(r.key);
              const leads = roles.filter((m) => m.reportsTo === r.key).map((m) => m.name);
              const always = ROLE_TEMPLATES.some((tpl) => tpl.always && tpl.key === r.key);
              return (
                <Row key={r.key} title={r.name} sub={[withoutLivesIn(r.description ?? ""), leadIs ? (r.reportsTo === LEAD_FOUNDER ? leadIs : x.org.reportsTo(leadIs)) : "", brief || (always ? x.now.always : "")].filter(Boolean).join(" · ")} right={<Tag icon={<span className={`h-1.5 w-1.5 shrink-0 rounded-full ${who.tone}`} aria-hidden />} title={who.note}>{who.label}</Tag>}>
                  {withoutLivesIn(r.description ?? "") && <p className="text-mute">{withoutLivesIn(r.description ?? "")}{always && <span> {x.now.alwaysLong}</span>}</p>}
                  <section className="mt-4">
                    <h4 className="text-xs text-mute">{x.now.title}</h4>
                    <ul className="mt-1 flex flex-col gap-1">
                      {withIt.map((b) => <li key={b.id}>{b.title} <span className="text-mute">· {x.taskFrom} {member(b.from)} · {f.when(b.since)}</span></li>)}
                      {runs.map((run) => run && <li key={run.id} className="text-mute">{run.status === "waiting" ? x.now.waiting : x.now.running(run.steps)}</li>)}
                      {gave.map((b) => <li key={b.id} className="text-mute">{x.now.waitsOn(b.title, member(b.to))}</li>)}
                      {next && <li><span className="text-mute">{x.now.nextLabel}</span> {next.title}, {f.when(next.dueAt)}</li>}
                      {last && <li><span className="text-mute">{x.now.lastLabel}</span> {last.title}, {f.when(last.dueAt)}{last.run?.status !== "done" && <span className="text-mute"> ({t.schedule.status[last.run!.status]})</span>}</li>}
                      {!withIt.length && !runs.length && !gave.length && !next && !last && <li className="text-mute">{x.now.nothing}</li>}
                    </ul>
                  </section>
                  <section className="mt-4">
                    <h4 className="text-xs text-mute">{x.can}</h4>
                    <p className="mt-1">
                      {mine.length === 0 ? <span className="text-mute">{x.noSkills}</span> : mine.map((k, n) => <span key={k}>{n > 0 && <span className="text-mute"> · </span>}<Link href={`/skills?s=${k}`} className="hover:text-accent">{skillName(k)}</Link></span>)}
                    </p>
                    {held.length > 0 && <p className="mt-1 text-mute">{x.accounts}: <Link href="/accounts" className="text-ink hover:text-accent">{held.map((a) => a.handle ? `${a.name} (${a.handle})` : a.name).join(", ")}</Link></p>}
                    {planned.length > 0 && !next && <p className="mt-1 text-mute">{x.planned}: <span className="text-ink">{planned.map((p) => p.title).join(", ")}</span></p>}
                  </section>
                  <section className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line px-3 py-2">
                    <span className="text-xs text-mute">{x.worksWith}</span>
                    <span className="flex items-center gap-2 font-medium"><span className={`h-1.5 w-1.5 rounded-full ${who.tone}`} aria-hidden />{who.label}</span>
                    <span className="min-w-0 flex-1 text-xs text-mute">{who.note}</span>
                    <NewDialog label={x.whoDoes} wide close={t.common.close} trigger={{ content: x.change, className: "btn shrink-0 px-2.5 py-1 text-xs" }}>
                  {/* Which AI works for this member: going along with the co-founder, one of the subscriptions the human
                      connected (as a bot of its own), or an AI employee of ours; the rarer ways below. One choice, one save. */}
                  {(() => {
                    const address = `${base}/api/mcp/${r.key}`;
                    const keyField = <input type="hidden" name="key" value={r.key} />;
                    const note = (text: string) => <p className="text-xs text-mute">{text}</p>;
                    const canWork = workersAllowed ? null : note(wx.notAllowed);
                    const options: AiOption[] = [
                      {
                        value: "along", title: x.along.title, lines: [x.along.text, x.along.cost], current: along,
                        action: along || (ownToken && r.way === "connected") ? undefined : setRoleWay,
                        panel: along ? note(x.along.set) : ownToken && r.way === "connected" ? note(x.along.ownAccess(ownApp!.label)) : <>{keyField}<input type="hidden" name="way" value="connected" />{note(x.along.set)}</>,
                      },
                      ...apps.map((app): AiOption => {
                        const on = r.way === "connected" && ownApp?.key === app.key;
                        return {
                          value: `app:${app.key}`, title: x.app.title(app.label), current: on,
                          lines: [x.app.text, on && ownToken ? (ownToken.lastUsedAt ? x.app.seen(f.when(ownToken.lastUsedAt)) : x.app.never) : x.app.cost],
                          panel: on ? note(x.app.set(app.label)) : (
                            <>
                              {note(x.app.give(app.label))}
                              <CopyField small label={x.app.name} value={memberConnectorName(r.name)} copy={t.common.copy} />
                              <CopyField small label={x.app.address} value={address} copy={t.common.copy} />
                              {app.guide && <Link href={`/connect?ai=${app.guide}#connect`} className="text-xs underline underline-offset-4 hover:text-ink">{x.app.steps(app.label)}</Link>}
                            </>
                          ),
                        };
                      }),
                      {
                        value: "ours", title: x.ours.title, current: ours,
                        lines: [ours && wk?.tier ? wx.tiers[wk.tier].name : x.ours.text, x.ours.cost(euro(WORKER.tiers.intern.perHour), euro(WORKER.tiers.senior.perHour))],
                        action: workersAllowed && platformReady ? saveWorker : undefined,
                        panel: canWork ?? (!platformReady ? note(x.ours.notReady) : (
                          <>
                            {keyField}
                            <input type="hidden" name="source" value="platform" />
                            {note(wx.modeCreditsHint)}
                            <fieldset className="grid gap-2 sm:grid-cols-3">
                              <legend className="sr-only">{wx.tierLabel}</legend>
                              {WORKER_TIERS.map((tier) => (
                                <label key={tier} className="cursor-pointer">
                                  <input type="radio" name="tier" value={tier} required defaultChecked={(wk?.tier ?? "specialist") === tier} className="peer sr-only" />
                                  <span className="flex h-full flex-col gap-1 rounded-lg border border-line p-3 text-sm peer-checked:border-ink peer-checked:ring-1 peer-checked:ring-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                                    <span className="font-medium">{wx.tiers[tier].name}</span>
                                    <span className="text-xs text-mute">{wx.tiers[tier].does}</span>
                                    <span className="mt-auto pt-1 font-medium">{wx.perHour(euro(WORKER.tiers[tier].perHour))}</span>
                                    <span className="text-xs text-mute">{wx.perHourCredits(WORKER.tiers[tier].perHour)}</span>
                                    <span className="text-xs text-mute">{wx.perHandover(euro(WORKER.tiers[tier].perHandover), WORKER.tiers[tier].perHandover)}</span>
                                  </span>
                                </label>
                              ))}
                            </fieldset>
                            {note(wx.estimate(euro(CREDITS.pack.price, true), CREDITS.pack.credits))}
                            <details className="rounded-lg border border-line px-3 py-2">
                              <summary className="cursor-pointer text-xs text-mute hover:text-ink">{wx.expert}</summary>
                              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <label className="flex flex-col gap-1 text-sm">{wx.hosts}<input name="hosts" defaultValue={wk?.webHosts.join(", ") ?? ""} placeholder="example.com" className="field" /><span className="text-xs text-mute">{wx.hostsHint}</span></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.maxCredits}<input name="maxCredits" type="number" min={1} max={WORKER.creditsCeiling} required defaultValue={wk?.maxCredits ?? 20} className="field" /></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.maxSteps}<input name="maxSteps" type="number" min={1} max={WORKER.stepsCeiling} required defaultValue={wk?.maxSteps ?? WORKER.start.maxSteps} className="field" /></label>
                              </div>
                            </details>
                          </>
                        )),
                      },
                      {
                        value: "own", more: true, title: x.ownKey, lines: [], current: r.way === "worker" && wk?.source === "own",
                        action: workersAllowed ? saveWorker : undefined,
                        panel: canWork ?? (
                          <>
                            {keyField}
                            <input type="hidden" name="source" value="own" />
                            {note(wx.hint)}
                            <div className="grid gap-3 sm:grid-cols-2">
                              <label className="flex flex-col gap-1 text-sm">{wx.provider}
                                <select name="provider" defaultValue={wk ? llmProviderOf(wk.api, wk.baseUrl) : "openai"} className="field">{(Object.keys(LLM_PROVIDERS) as (keyof typeof LLM_PROVIDERS)[]).map((p) => <option key={p} value={p}>{wx.providers[p]}</option>)}</select>
                              </label>
                              <label className="flex flex-col gap-1 text-sm">{wx.model}<input name="model" required defaultValue={wk?.model ?? ""} placeholder={wx.modelHint} className="field" /></label>
                              <label className="flex flex-col gap-1 text-sm">{wx.key}<input name="apiKey" type="password" autoComplete="off" required={wk?.source !== "own"} placeholder={wk?.source === "own" ? wx.keyKept : ""} className="field" /></label>
                              <label className="flex flex-col gap-1 text-sm">{wx.budget}<input name="budget" inputMode="decimal" required={aiBudget === undefined} defaultValue={typeof aiBudget === "number" ? aiBudget : ""} className="field" /><span className="text-xs text-mute">{wx.budgetHint}</span></label>
                            </div>
                            <details className="rounded-lg border border-line px-3 py-2">
                              <summary className="cursor-pointer text-xs text-mute hover:text-ink">{wx.expert}</summary>
                              <p className="mt-2 text-xs text-mute">{wx.expertHint}</p>
                              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <label className="flex flex-col gap-1 text-sm">{wx.hosts}<input name="hosts" defaultValue={wk?.webHosts.join(", ") ?? ""} placeholder="example.com" className="field" /><span className="text-xs text-mute">{wx.hostsHint}</span></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.maxCost}<input name="maxCost" inputMode="decimal" required defaultValue={wk?.maxCost ?? WORKER.start.maxCost} className="field" /></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.priceIn}<input name="priceIn" inputMode="decimal" required defaultValue={wk?.priceIn ?? WORKER.start.priceIn} className="field" /></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.priceOut}<input name="priceOut" inputMode="decimal" required defaultValue={wk?.priceOut ?? WORKER.start.priceOut} className="field" /></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.maxSteps}<input name="maxSteps" type="number" min={1} max={WORKER.stepsCeiling} required defaultValue={wk?.maxSteps ?? WORKER.start.maxSteps} className="field" /></label>
                                <label className="flex flex-col gap-1 text-sm">{wx.baseUrl}<input name="baseUrl" defaultValue={wk && llmProviderOf(wk.api, wk.baseUrl) === "other" ? wk.baseUrl : ""} placeholder="https://" className="field" /><span className="text-xs text-mute">{wx.baseUrlHint}</span></label>
                              </div>
                            </details>
                          </>
                        ),
                      },
                      {
                        value: "by_hand", more: true, title: x.byHand, lines: [], current: r.way === "by_hand", action: setRoleWay,
                        panel: (
                          <>
                            {keyField}
                            <input type="hidden" name="way" value="by_hand" />
                            {note(x.byHandHint)}
                            <label className="flex flex-col gap-1 text-sm">{x.thinker}<input name="thinker" defaultValue={r.thinker} maxLength={80} placeholder={x.thinkerHint} className="field" /></label>
                          </>
                        ),
                      },
                    ];
                    const extra = missing.length > 0 && (
                      <p className="flex flex-wrap items-center gap-2 text-xs text-mute">
                        {x.connectMore}
                        {missing.map((m) => <Link key={m} href={`/connect?ai=${m}#connect`} className="rounded-md border border-line px-2 py-1 hover:border-mute hover:text-ink">{t.connect.guide.names[m]}</Link>)}
                      </p>
                    );
                    return <AiChoice options={options} extra={extra} t={{ current: x.whoCurrent, more: x.moreWays, save: t.common.save, saved: t.common.saved }} />;
                  })()}
                    </NewDialog>
                  </section>
                  {/* Who leads whom is the founder's to say (rule 39, reason 1); agents set it with team_save. */}
                  <ActionForm action={setRoleLead} success={t.common.saved} className="mt-4 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="key" value={r.key} />
                    <label className="flex w-full max-w-xs flex-col gap-1 text-xs text-mute">
                      {x.org.label}
                      <select key={r.reportsTo ?? ""} name="reportsTo" defaultValue={r.reportsTo ?? ""} className="field">
                        <option value="">{x.org.open}</option>
                        <option value={COFOUNDER_KEY}>{x.office.cofounderName}</option>
                        {roles.filter((m) => m.key !== r.key && !under.has(m.key)).map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
                        <option value={LEAD_FOUNDER}>{x.org.self}</option>
                      </select>
                    </label>
                    <button className="btn">{t.common.save}</button>
                  </ActionForm>
                  {leads.length > 0 && <p className="mt-2 text-mute">{x.org.leads}: <span className="text-ink">{leads.join(", ")}</span></p>}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Link href={`/workplace?m=${encodeURIComponent(r.key)}`} className="btn px-2.5 py-1 text-xs">{x.office.open}</Link>
                  </div>
                  <Expert label={t.common.expert}>
                    <p className="text-mute">{x.accessHint}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-mute">
                      <span>{token ? (live ? x.activeNow : token.lastUsedAt ? `${x.lastActive} ${f.when(token.lastUsedAt)}` : x.never) : x.noAccess}</span>
                      <RoleAccess roleKey={r.key} has={Boolean(token)} t={access} />
                    </div>
                    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                      <span>{t.rules.key}: <code className="font-mono">{r.key}</code></span>
                      <Link href={`/journal?ref=${encodeURIComponent(`role:${r.key}`)}`} className="underline underline-offset-4 hover:text-ink">{t.skills.runs}</Link>
                      <Link href="/connect" className="underline underline-offset-4 hover:text-ink">{x.ownChat}</Link>
                    </p>
                    <ActionForm action={removeRole} success={x.removed} className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
                      <input type="hidden" name="key" value={r.key} />
                      <p className="text-xs text-mute">{x.removeHint}</p>
                      <Reason label={t.common.reason} />
                      <div><button className="btn px-2 py-1 text-xs text-danger">{x.remove}</button></div>
                    </ActionForm>
                  </Expert>
                </Row>
              );
            })}
          </Group>
        </div>
      )}
    </Page>
  );
}
