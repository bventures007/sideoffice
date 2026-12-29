import { ProButton } from "@/components/Pro";
import { ProBadge } from "@/components/ProBadge";
import { proHere } from "@/lib/pro";
import { planHasRoom, planUsage } from "@/core/ops";
import Link from "next/link";
import { SettingsTabs } from "@/components/SettingsTabs";
import { ArrowLeft, Check, Inbox, Mail } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { CopyField } from "@/components/CopyField";
import { CopyText } from "@/components/CopyText";
import { Tabs } from "@/components/Tabs";
import { Empty, format, Frame, Page, Reason } from "@/components/ui";
import { Expert, Group, Row, Status, Tag } from "@/components/List";
import { contractList, mailImportStatus, mappingTest, rawCounts, sourceGet, sourceList, sourcePrompt, sourceProgress } from "@/core/ops";
import { googleConfigured, mailboxesOf } from "@/core/mail";
import { LiveRefresh } from "@/components/LiveRefresh";
import { MailArchive } from "./MailArchive";
import type { Expr } from "@/core/mapping";
import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { CUSTOM_STEPS, sourceProvider } from "@/core/source-catalog";
import { getI18n } from "@/i18n";
import { origin } from "@/lib/origin";
import { requireWorkspace } from "@/lib/session";
import { VoiceField } from "@/components/Voice";
import { disconnectMailbox, askAgentForSource, askForMapping, describeSource, removeMapping, removeSource, rotateSource, switchMapping } from "../actions";

/** The marker of one step: its number, or a tick once it is done. */
function Dot({ n, done, now }: { n: number; done: boolean; now: boolean }) {
  return <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${done ? "border-accent text-accent" : now ? "border-ink text-ink" : "border-line text-mute"}`}>{done ? <Check size={14} aria-hidden /> : n}</span>;
}

export default async function SourcesPage({ searchParams }: { searchParams: Promise<{ s?: string; m?: string; mail?: string; new?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.sources;
  const { s: selected, m: mailbox, mail: mailResult, new: adding } = await searchParams;
  const [sources, counts, base, boxes, archives] = await Promise.all([sourceList(workspace.id), rawCounts(workspace.id), origin(), mailboxesOf(workspace.id), mailImportStatus(workspace.id)]);
  const m = x.mail;
  // Whether another mailbox fits, said before the sign-in at Google.
  const room = planHasRoom(await planUsage(workspace.id), "mailboxes");
  const can = room ? null : await proHere();
  // On trial Pro's own room is full: there is nothing more to offer.
  const offer = can && !can.trialUntil;
  // The co-founder's own mailbox is a connection; every other mailbox is a source and listed here.
  const archived = boxes.filter((b) => !b.sends);
  const archiveOf = (id: string) => archives.find((a) => a.mailboxId === id) ?? null;
  /** How far a mailbox's archive is, in a few words for its row. */
  const archiveLine = (id: string) => {
    const a = archiveOf(id);
    if (!a) return m.notStarted;
    if (a.complete) return a.searchableFrom ? m.archive.searchableFrom(f.when(a.searchableFrom)) : m.archive.searchableAll;
    const settled = a.counts.done + a.counts.gone + a.counts.skipped;
    return m.archive.progress(f.num(settled), f.num(a.counts.total), a.counts.total ? Math.floor((settled / a.counts.total) * 100) : 0);
  };

  // A mailbox as a source: a new one before signing in (`?new=mail`), or a connected one with its archive, in the three steps.
  const box = mailbox ? boxes.find((b) => b.id === mailbox) : null;
  if (box || adding === "mail") {
    const status = box ? archiveOf(box.id) : null;
    const again = box && googleConfigured() ? <a href={`/api/google/connect?${box.sends ? "" : "as=archive&"}again=${box.id}`} className="btn-primary">{m.reconnect}</a> : undefined;
    const signIn = googleConfigured() ? <div><p className="mb-2 text-mute">{m.connectStep}. {m.connectHint}</p><a href="/api/google/connect?as=archive" className="btn-primary">{m.googleConnect}</a></div> : <p className="text-mute">{m.googleOff}</p>;
    return (
      <Frame read className="py-8 text-sm">
        <Link href="/sources" className="inline-flex items-center gap-1.5 text-mute hover:text-ink"><ArrowLeft size={14} aria-hidden /> {x.title}</Link>
        <h1 className="mt-3 text-xl font-medium">{box ? box.email : m.tile}</h1>
        <p className="mt-1 text-mute">{box?.sends ? m.own : box ? m.archiveOnly : m.lead}{box && <> <Link href="/channels#mail" className="underline underline-offset-4 hover:text-ink">{t.nav.connect}</Link></>}</p>
        {mailResult === "failed" && <p role="alert" className="mt-4 text-danger">{m.failed}</p>}
        {mailResult === "other" && <p role="alert" className="mt-4 text-danger">{m.reconnectOther}</p>}
        {mailResult === "reconnected" && <p role="status" className="mt-4 text-ok">{m.reconnected}</p>}
        <div className="mt-6"><MailArchive mailboxId={box?.id ?? null} status={status} x={m.archive} f={f} locale={locale} connect={signIn} reconnect={again} /></div>
        {status && (((status.state === "running" || status.state === "waiting") && !status.complete) || status.attachments.read + status.attachments.failed < status.attachments.messages) && <LiveRefresh seconds={20} />}
        {box && (
          <div className="mt-10 flex flex-wrap items-center gap-4">
            {/* Renewing the sign-in keeps the mailbox; only disconnecting ends taking over. */}
            {googleConfigured() && status?.state !== "reconnect" && <a href={`/api/google/connect?${box.sends ? "" : "as=archive&"}again=${box.id}`} className="text-mute underline underline-offset-4 hover:text-ink">{m.reconnect}</a>}
            <ActionForm action={disconnectMailbox} success={t.common.removed}>
              <input type="hidden" name="id" value={box.id} />
              <button className="cursor-pointer text-mute underline underline-offset-4 hover:text-ink">{m.disconnect}</button>
            </ActionForm>
          </div>
        )}
      </Frame>
    );
  }

  const open = selected ? await sourceGet(workspace.id, selected) : null;
  const voice = t.voice;
  const waiting = (name: string) => counts.filter((c) => c.source === name && c.status === "pending").reduce((n, c) => n + c.count, 0);
  const label = (src: { name: string; provider: string | null; label: string | null }) => src.label || sourceProvider(src.provider)?.name || src.name;
  // Shown next to the label where it does not already say it: which system, and the name the journal knows it by.
  const sub = (src: { name: string; provider: string | null; label: string | null }) => [src.label ? sourceProvider(src.provider)?.name : null, src.label || sourceProvider(src.provider) ? src.name : null].filter(Boolean).join(" · ");

  /** Where a value comes from, written the way a human would say it. */
  const from = (e: Expr): string => {
    if (typeof e === "string") return e;
    if ("const" in e) return `„${e.const}“`;
    if ("source" in e) return x.map.sourceName;
    if ("concat" in e) return e.concat.map(from).join(e.sep ? ` + „${e.sep}“ + ` : " + ");
    if ("first" in e) return e.first.map(from).join(` ${x.map.or} `);
    if ("number" in e) return `${from(e.number)} ${x.map.asNumber}`;
    if ("text" in e) return `${from(e.text)} ${x.map.asText}`;
    if ("map" in e) return `${from(e.map)}: ${Object.entries(e.values).map(([k, v]) => `${k} → ${v}`).join(", ")}${e.else !== undefined ? `, ${x.map.otherwise} ${e.else}` : ""}`;
    return `${x.map.each} ${e.each}: ${Object.entries(e.as).map(([k, v]) => `${k} ← ${from(v)}`).join(", ")}`;
  };

  if (open) {
    const [progress, contracts] = await Promise.all([sourceProgress(workspace.id, open.name), contractList(workspace.id)]);
    const { mappings } = progress;
    const trials = new Map(await Promise.all(mappings.map(async (m) => [m.id, await mappingTest(workspace.id, { source: m.source, contract: m.contract, match: m.match ?? undefined, key: m.key, fields: m.fields }).catch(() => null)] as const)));
    const contractTitle = (name: string) => CONTRACT_TEMPLATES.find((c) => c.name === name)?.title[locale] ?? name;
    const provider = sourceProvider(open.provider);
    const viaAgent = provider?.way === "agent";
    const address = open.token ? `${base}/api/in/${open.token}` : null;
    const steps = viaAgent ? [] : (provider?.steps ?? CUSTOM_STEPS);
    const connected = progress.arrived > 0;
    // The task for the person's AI, in words: the first way offered, before doing it by hand.
    const prompt = await sourcePrompt({ workspaceId: workspace.id, actor: "system", locale: workspace.locale }, open.id);
    const translated = mappings.some((m) => m.active);
    // Where the human is: connecting, waiting for what the co-founder does with it, or done.
    const stage = !connected ? 1 : translated ? 3 : 2;
    const head = "flex items-center gap-3";
    const body = "ml-10 mt-2 text-sm";

    return (
      <Frame read>
        <Link href="/sources" className="inline-flex items-center gap-1.5 text-sm text-mute hover:text-ink"><ArrowLeft size={14} aria-hidden /> {x.title}</Link>
        <h1 className="mt-3 text-xl font-medium">{label(open)}{sub(open) && <span className="ml-3 font-mono text-sm font-normal text-mute">{sub(open)}</span>}</h1>
        <p className="mt-1 text-sm text-mute">{x.flow.lead[stage]}</p>

        {/* 1. Connect */}
        <section className="mt-8">
          <div className={head}><Dot n={1} done={connected} now={stage === 1} /><h2 className="font-medium">{viaAgent ? x.flow.fetch : x.flow.connect}</h2>{connected && <span className="text-sm text-mute">{x.flow.connected}</span>}</div>
          <details className={body} open={!connected}>
            <summary className={`cursor-pointer text-mute hover:text-ink ${connected ? "" : "sr-only"}`}>{viaAgent ? x.flow.showFetch : x.flow.showSteps}</summary>
            {viaAgent ? (
              <div className="mt-2">
                <p>{x.agentWhy(provider!.name)}</p>
                <p className="mt-2 text-mute">{x.agentWhat(provider!.fetches?.[locale] ?? "")}</p>
                {progress.fetchAsked ? (
                  <p className="mt-3 rounded-lg border border-line p-3 text-mute">{x.flow.fetchAsked}</p>
                ) : (
                  <ActionForm action={askAgentForSource} success={x.asked} className="mt-3">
                    <input type="hidden" name="id" value={open.id} />
                    <button className={connected ? "btn" : "btn-primary"}>{x.ask}</button>
                  </ActionForm>
                )}
                <p className="mt-3 text-xs text-mute">{x.agentNote}</p>
              </div>
            ) : (
              <div className="mt-3">
                <Tabs
                  tabs={[{ label: x.flow.byAgent, hint: x.flow.byAgentHint }, { label: x.flow.bySelf }]}
                  panels={[
                    <div key="agent" className="flex flex-col gap-3">
                      <CopyText value={prompt} copy={x.flow.copyTask} copied={x.flow.copied} />
                      {progress.fetchAsked ? (
                        <p className="text-mute">{x.flow.fetchAsked}</p>
                      ) : (
                        <ActionForm action={askAgentForSource} success={x.asked} className="flex flex-wrap items-center gap-3">
                          <input type="hidden" name="id" value={open.id} />
                          <span className="text-mute">{x.flow.orTask}</span>
                          <button className="btn">{x.flow.letBuild}</button>
                        </ActionForm>
                      )}
                      <p className="text-xs text-mute">{x.flow.taskNote}</p>
                    </div>,
                    <div key="self">
              <ol className="mt-3 space-y-3">
                {steps.map((step, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span className="mt-0.5 shrink-0 font-mono text-xs text-mute">{i + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <p>{step.text[locale]}</p>
                      {step.address && (
                        <div className="mt-2">
                          {address ? (
                            <CopyField label={x.address} value={address} copy={t.common.copy} />
                          ) : (
                            <ActionForm action={rotateSource} success={x.rotated} className="flex flex-wrap items-center gap-3">
                              <input type="hidden" name="id" value={open.id} />
                              <span className="text-mute">{x.noAddress}</span>
                              <button className="btn">{x.rotate}</button>
                            </ActionForm>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
                    </div>,
                  ]}
                />
              </div>
            )}
            {provider?.note && <p className="mt-3 rounded-lg border border-line p-3 text-mute">{provider.note[locale]}</p>}
          </details>
        </section>

        {/* 2. Deliveries arrive */}
        <section className="mt-8">
          <div className={head}><Dot n={2} done={connected} now={false} /><h2 className={`font-medium ${connected ? "" : "text-mute"}`}>{x.flow.arrive}</h2></div>
          <div className={body}>
            {connected ? (
              <p>
                {x.flow.arrived(progress.arrived)} {open.lastReceivedAt && <span className="text-mute">· {x.lastDelivery} {f.when(open.lastReceivedAt)}</span>}{" "}
                <Link href={`/journal?view=sources&source=${encodeURIComponent(open.name)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.seeArrived}</Link>
              </p>
            ) : (
              <p className="flex items-center gap-2 text-mute"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mute" />{viaAgent ? x.flow.waitFetch : x.stepWait}</p>
            )}
          </div>
        </section>

        {/* 3. They become objects */}
        <section className="mt-8">
          <div className={head}><Dot n={3} done={translated} now={stage === 2} /><h2 className={`font-medium ${connected ? "" : "text-mute"}`}>{x.flow.become}</h2></div>
          <div className={body}>
            {!connected ? (
              <p className="text-mute">{x.flow.later}</p>
            ) : (
              <>
                <p className={translated ? "" : "text-mute"}>{translated ? x.flow.auto : x.flow.byHand(progress.waiting)}</p>
                {mappings.map((m) => {
                  const trial = trials.get(m.id);
                  return (
                    <div key={m.id} className="mt-3 rounded-lg border border-line p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <p className="font-medium">{x.map.into(contractTitle(m.contract))}</p>
                        <span className={`text-xs ${m.active ? "text-accent" : "text-mute"}`}>{m.active ? x.map.on : x.map.off}</span>
                      </div>
                      {trial && <p className="mt-1 text-xs text-mute">{x.map.trial(trial.checked, trial.matched, trial.valid)}{trial.failing[0] && ` ${x.map.firstProblem} ${trial.failing[0].problem}`}</p>}
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs text-mute hover:text-ink">{x.map.show(Object.keys(m.fields).length)}</summary>
                        <dl className="mt-2 grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-5 gap-y-1.5 text-xs">
                          <div className="contents"><dt className="font-mono">{x.map.key}</dt><dd className="min-w-0 break-words text-mute">{from(m.key)}</dd></div>
                          {Object.entries(m.fields).map(([field, e]) => <div key={field} className="contents"><dt className="font-mono">{field}</dt><dd className="min-w-0 break-words text-mute">{from(e)}</dd></div>)}
                        </dl>
                        {trial?.example && <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-panel p-3 font-mono text-xs text-mute">{JSON.stringify(trial.example, null, 2)}</pre>}
                      </details>
                      <div className="mt-3 flex flex-wrap items-center gap-4">
                        <ActionForm action={switchMapping} success={m.active ? x.map.switchedOff : x.map.switchedOn} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="id" value={m.id} />
                          <input type="hidden" name="active" value={m.active ? "0" : "1"} />
                          <button className={`shrink-0 ${m.active ? "btn" : "btn-primary"}`}>{m.active ? x.map.switchOff : x.map.switchOn}</button>
                          <Reason label={t.common.reason} className="max-w-xs" />
                        </ActionForm>
                        <ActionForm action={removeMapping} success={t.common.removed}>
                          <input type="hidden" name="id" value={m.id} />
                          <button className="cursor-pointer text-xs text-mute underline underline-offset-4 hover:text-ink">{x.map.remove}</button>
                        </ActionForm>
                      </div>
                    </div>
                  );
                })}
                {progress.proposalId ? (
                  <p className="mt-3 rounded-lg border border-accent p-3">{x.flow.proposed} <Link href="/desk" className="underline underline-offset-4">{t.nav.desk}</Link></p>
                ) : progress.translationAsked && mappings.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-line p-3 text-mute">{x.flow.asked}</p>
                ) : contracts.length > 0 ? (
                  <ActionForm action={askForMapping} success={x.asked} className="mt-3 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="source" value={open.name} />
                    <label className="flex flex-col gap-1 text-xs text-mute">{mappings.length ? x.flow.another : x.map.askInto}
                      <select name="contract" defaultValue={contracts.some((c) => c.name === "order") ? "order" : undefined} className="field text-sm text-ink">{contracts.map((c) => <option key={c.name} value={c.name}>{contractTitle(c.name)}</option>)}</select>
                    </label>
                    <button className={mappings.length ? "btn" : "btn-primary"}>{x.flow.automate}</button>
                  </ActionForm>
                ) : null}
                {!progress.proposalId && !progress.translationAsked && mappings.length === 0 && <p className="mt-2 text-xs text-mute">{x.flow.automateHint}</p>}
              </>
            )}
          </div>
        </section>

        <details className="mt-10 text-sm text-mute">
          <summary className="cursor-pointer hover:text-ink">{x.flow.settings}</summary>
          <ActionForm action={describeSource} success={t.common.saved} className="mt-3 flex flex-col gap-3 text-ink">
            <input type="hidden" name="id" value={open.id} />
            <label className="flex max-w-sm flex-col gap-1">{x.label}<input name="label" maxLength={60} defaultValue={open.label ?? ""} placeholder={x.labelHint} className="field" /></label>
            <label className="flex flex-col gap-1">{x.note}<VoiceField multiline name="note" rows={3} defaultValue={open.note ?? ""} placeholder={x.noteHint} t={voice} /></label>
            <Reason label={t.common.reason} />
            <div><button className="btn">{t.common.save}</button></div>
          </ActionForm>
        </details>
        {address && (
          <details className="mt-3 text-sm text-mute">
            <summary className="cursor-pointer hover:text-ink">{x.more}</summary>
            <div className="mt-3 flex flex-col gap-4">
              <div>
                <CopyField label={x.strict} value={`${address}/<contract>`} copy={t.common.copy} />
                <p className="mt-1.5 text-xs">{x.strictHint}</p>
              </div>
              <ul className="list-disc space-y-1.5 pl-5">{x.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
              <ActionForm action={rotateSource} success={x.rotated} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="id" value={open.id} />
                <button className="cursor-pointer underline underline-offset-4 hover:text-ink">{x.rotate}</button>
                <span className="text-xs">{x.rotateHint}</span>
              </ActionForm>
            </div>
          </details>
        )}
        <ActionForm action={removeSource} success={t.common.removed} className="mt-6 text-sm">
          <input type="hidden" name="id" value={open.id} />
          <input type="hidden" name="back" value="1" />
          <button className="cursor-pointer text-mute underline underline-offset-4 hover:text-ink">{x.remove}</button>
        </ActionForm>
      </Frame>
    );
  }

  return (
    <Page
      title={x.title}
      hint={x.hint}
      above={<SettingsTabs at="/sources" t={t} />}
      action={offer ? <ProButton reason="mailboxes"><Mail size={14} aria-hidden /> {m.tile} <ProBadge /></ProButton> : <Link href="/sources?new=mail" className="btn"><Mail size={14} aria-hidden /> {m.tile}</Link>}
    >
      {mailResult === "failed" && <p role="alert" className="mb-4 text-sm text-danger">{m.failed}</p>}
      {mailResult === "limit" && !room && <p role="alert" className="mb-4 text-sm text-danger">{offer ? t.pro.limit : t.pro.limitPro}</p>}
      {archived.length > 0 && (
        <div className="mb-6">
          <Group title={m.title}>
            {archived.map((b) => {
              const a = archiveOf(b.id);
              const need = a?.state === "reconnect" || a?.state === "full";
              return (
                <Row
                  key={b.id}
                  title={b.email}
                  sub={archiveLine(b.id)}
                  right={need ? <Tag tone="attention">{m.archive.deskAction(b.email)}</Tag> : <Tag tone={a?.complete ? "strong" : "soft"} icon={<span className={`h-1.5 w-1.5 rounded-full ${a?.complete ? "bg-ok" : "bg-line"}`} aria-hidden />} />}
                >
                  <p className="text-mute">{m.archiveOnly} {t.nav.connect}.</p>
                  <div className="mt-4"><Link href={`/sources?m=${b.id}`} className="btn">{m.open}</Link></div>
                </Row>
              );
            })}
          </Group>
        </div>
      )}
      {sources.length === 0 ? (
        archived.length === 0 && <Empty>{x.empty}</Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <Status alert={sources.some((src) => waiting(src.name) > 0)}>{x.status(sources.length, sources.filter((src) => src.lastReceivedAt).length, sources.reduce((n, src) => n + waiting(src.name), 0))}</Status>
          <Group title={x.yours}>
            {sources.map((src) => (
              <Row
                key={src.id}
                title={label(src)}
                sub={src.lastReceivedAt ? `${x.lastDelivery} ${f.when(src.lastReceivedAt)}` : x.notYet}
                right={<>
                  {waiting(src.name) > 0 ? <Tag tone="attention" icon={<Inbox size={12} aria-hidden />}>{x.waiting(waiting(src.name))}</Tag> : <Tag tone={src.lastReceivedAt ? "strong" : "soft"} icon={<span className={`h-1.5 w-1.5 rounded-full ${src.lastReceivedAt ? "bg-ok" : "bg-line"}`} aria-hidden />} />}
                </>}
              >
                <p className="text-mute">{src.lastReceivedAt ? x.rowDelivers : x.rowNotYet}</p>
                <div className="mt-4"><Link href={`/sources?s=${src.id}`} className="btn">{src.lastReceivedAt ? x.rowOpen : x.rowConnect}</Link></div>
                <Expert label={t.common.expert}>
                  <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                    <span>{t.rules.key}: <code className="font-mono">{src.name}</code></span>
                    <Link href={`/journal?view=sources&source=${encodeURIComponent(src.name)}`} className="underline underline-offset-4 hover:text-ink">{x.seeArrived}</Link>
                  </p>
                </Expert>
              </Row>
            ))}
          </Group>
        </div>
      )}
    </Page>
  );
}
