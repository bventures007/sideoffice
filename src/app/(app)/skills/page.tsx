import Link from "next/link";
import { Clock, Hand, Inbox } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { ChangeLog } from "@/components/ChangeLog";
import { Empty, format, Frame, Reason, Page } from "@/components/ui";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { VoiceField } from "@/components/Voice";
import { KPI_CATEGORIES, KPI_TEMPLATES } from "@/core/kpi-templates";
import { changeHistory, kpiOverview, roleList, skillGet, skillList } from "@/core/ops";
import { SKILL_TEMPLATES } from "@/core/skill-templates";
import { TriggerForm } from "@/components/TriggerForm";
import { getI18n } from "@/i18n";
import { calendarNames, describeTrigger } from "@/lib/describe";
import { requireWorkspace } from "@/lib/session";
import { addSkills, deactivateSkill, saveSkill } from "../actions";
import { inPack, PACK } from "@/core/packs";
import type { Trigger } from "@/core/triggers";
import type { Dict } from "@/i18n/en";
import type { Locale } from "@/i18n/locales";

export default async function SkillsPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.skills;
  const { s: openKey } = await searchParams;
  const [all, roles, kpis] = await Promise.all([skillList(workspace.id), roleList(workspace.id), kpiOverview(workspace.id, 1)]);
  const active = all.filter((k) => k.active);
  const activeKeys = new Set(active.map((k) => k.key));
  // A skill may name a KPI that is not on the dashboard yet: show its library name, never the technical key.
  const kpiName = (key: string) => kpis.find((k) => k.key === key)?.name ?? KPI_TEMPLATES.find((k) => k.key === key)?.name[locale] ?? key;
  const usedBy = (key: string) => roles.filter((r) => r.skillKeys.includes(key)).map((r) => r.name);
  const mine = PACK[workspace.pack].areas as (typeof KPI_CATEGORIES)[number][];
  const library = inPack(SKILL_TEMPLATES, workspace.pack);
  const categories = [...mine, "custom"] as readonly ((typeof KPI_CATEGORIES)[number] | "custom")[];

  if (openKey) {
    const [skill, history] = await Promise.all([skillGet(workspace.id, openKey).catch(() => null), changeHistory(workspace.id, "skill", openKey)]);
    if (skill) {
      const showValue = (field: string, v: unknown) =>
        field === "trigger" ? describeTrigger((v ?? null) as Trigger | null, t, locale)
        : field === "kpis" ? (Array.isArray(v) && v.length ? v.map((k) => kpiName(String(k))).join(", ") : t.changeLog.none)
        : field === "category" ? (v === "custom" ? x.custom : (t.kpis.category as Record<string, string>)[String(v)] ?? String(v ?? t.changeLog.none))
        : String(v ?? t.changeLog.none);
      return (
        <Frame read>
          <Link href="/skills" className="text-sm text-mute hover:text-ink">← {x.back}</Link>
          <ActionForm action={saveSkill} success={t.common.saved} className="mt-6 flex flex-col gap-4">
            <input type="hidden" name="key" value={skill.key} />
            <input name="name" required defaultValue={skill.name} aria-label={x.cName} className="field text-lg font-medium" />
            <label className="flex flex-col gap-1 text-sm">{x.whenToUse}<input name="summary" required defaultValue={skill.summary} className="field" /></label>
            <label className="flex flex-col gap-1 text-sm">{x.steps}<VoiceField t={t.voice} multiline name="body" required rows={16} defaultValue={skill.body} className="field leading-relaxed" /></label>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-mute">
              <Reason label={t.common.reason} className="max-w-md" />
              <button className="btn-primary">{x.saveSkill}</button>
              <Link href={`/journal?ref=${encodeURIComponent(`skill:${skill.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.runs}</Link>
              <span className="ml-auto text-xs">{x.editedBy} {f.actor(skill.updatedBy)} · {f.when(skill.updatedAt)}</span>
            </div>
          </ActionForm>
          <section className="mt-10 border-t border-line pt-6">
            <h2 className="text-sm font-medium">{x.trigger}</h2>
            <p className="mb-4 mt-1 text-sm text-mute">{x.triggerHint}</p>
            <TriggerForm
              skillKey={skill.key}
              initial={skill.trigger}
              {...calendarNames(locale)}
              t={{ kind: x.kind, sources: x.sources, sourcesHint: x.sourcesHint, saveTrigger: x.saveTrigger, saved: t.common.saved, recurrence: { fFreq: t.schedule.fFreq, freq: t.schedule.freq, fTime: t.schedule.fTime, fWeekdays: t.schedule.fWeekdays, fDay: t.schedule.fDay, lastDay: t.schedule.lastDay, quarterStart: t.schedule.quarterStart, quarterEnd: t.schedule.quarterEnd, fMonth: t.schedule.fMonth, fDate: t.schedule.fDate, rec: t.schedule.rec } }}
            />
          </section>
          <dl className="mt-8 grid gap-4 border-t border-line pt-6 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-mute">{x.moves}</dt><dd className="mt-1">{skill.kpis.length ? skill.kpis.map(kpiName).join(", ") : "–"}</dd></div>
            <div><dt className="text-xs text-mute">{x.usedBy}</dt><dd className="mt-1">{usedBy(skill.key).join(", ") || x.nobody}</dd></div>
          </dl>
          <div className="mt-10 border-t border-line pt-6">
            <ChangeLog
              history={history}
              t={t.changeLog}
              labels={{ name: x.cName, summary: x.whenToUse, body: x.steps, kpis: x.moves, trigger: x.trigger, category: x.cCategory }}
              texts={["body"]}
              show={showValue}
              when={f.when}
              actor={f.actor}
              member={(key) => roles.find((r) => r.key === key)?.name ?? key}
              moreHref={`/journal?ref=${encodeURIComponent(`skill:${skill.key}`)}`}
            />
          </div>
        </Frame>
      );
    }
  }

  return (
    <Page
      title={x.title}
      hint={x.hint}
    >

      {active.length === 0 ? (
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
          <Status>{x.status(active.length, library.filter((k) => !activeKeys.has(k.key)).length)}</Status>
          {categories.filter((c) => active.some((k) => k.category === c)).map((c) => (
            <Group key={c} title={t.kpis.category[c]}>
              {active.filter((k) => k.category === c).map((k) => (
                <Row key={k.key} title={k.name} sub={k.summary} right={<When trigger={k.trigger} t={t} locale={locale} />}>
                  <p className="text-mute">{k.summary}</p>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Fact label={x.runsWhen}>{describeTrigger(k.trigger, t, locale)}</Fact>
                    <Fact label={x.usedBy}>{usedBy(k.key).join(", ") || x.nobody}</Fact>
                    <Fact label={x.moves}>{k.kpis.length ? k.kpis.map(kpiName).join(", ") : "–"}</Fact>
                  </dl>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Link href={`/skills?s=${k.key}`} className="btn">{x.edit}</Link>
                    <ActionForm action={deactivateSkill} success={t.common.removed}>
                      <input type="hidden" name="key" value={k.key} />
                      <button className="btn">{x.deactivate}</button>
                    </ActionForm>
                  </div>
                  <Expert label={t.common.expert}>
                    <p className="text-xs text-mute">{x.stepsRead}</p>
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed text-mute">{k.body}</p>
                    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                      <span>{t.rules.key}: <code className="font-mono">{k.key}</code></span>
                      <Link href={`/journal?ref=${encodeURIComponent(`skill:${k.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.runs}</Link>
                    </p>
                  </Expert>
                </Row>
              ))}
            </Group>
          ))}
        </div>
      )}

    </Page>
  );
}

/**
 * Trial: when a skill runs, as its own column. What runs by itself on a clock stands out as a chip, what waits
 * for something arriving gets a quieter chip with its sources, and "on request" stays a muted word, because a
 * list is mostly read for what happens without being asked.
 */
function When({ trigger, t, locale }: { trigger: Trigger | null; t: Dict; locale: Locale }) {
  const full = describeTrigger(trigger, t, locale);
  if (trigger?.kind === "schedule") return <Tag tone="strong" icon={<Clock size={12} aria-hidden />} title={full} hideOnPhone>{full}</Tag>;
  if (trigger?.kind === "event") return <Tag tone="soft" icon={<Inbox size={12} aria-hidden />} title={full} hideOnPhone>{trigger.sources?.join(", ") ?? full}</Tag>;
  return <Tag icon={<Hand size={12} aria-hidden />} title={full} hideOnPhone>{full}</Tag>;
}
