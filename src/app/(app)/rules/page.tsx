import Link from "next/link";
import { Check, Plus, ShieldCheck } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { NewDialog } from "@/components/NewDialog";
import { Tabs } from "@/components/Tabs";
import { VoiceField } from "@/components/Voice";
import { Empty, Reason, Page } from "@/components/ui";
import { Expert, Group, Row, Status, Tag } from "@/components/List";
import { KPI_CATEGORIES } from "@/core/kpi-templates";
import { isCount, isSum, RULE_TEMPLATES } from "@/core/rule-templates";
import { SumRuleFields } from "@/components/SumRuleFields";
import { contractList, journalTypes, ruleList, RULE_CONTROL, skillList } from "@/core/ops";
import { HardRuleFields } from "@/components/HardRuleFields";
import { RuleTrial } from "@/components/RuleTrial";
import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { addRules, armRule, controlRule, dictateRule, removeRule, saveRule } from "../actions";
import { inPack, PACK } from "@/core/packs";

const shown = (v: number | number[] | null) => (v == null ? "" : Array.isArray(v) ? v.join(", ") : String(v));

export default async function RulesPage() {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const x = t.rules;
  const [rules, skills, contracts] = await Promise.all([ruleList(workspace.id), skillList(workspace.id, { activeOnly: true }), contractList(workspace.id)]);
  const contractTitle = (name: string) => CONTRACT_TEMPLATES.find((c) => c.name === name)?.title[locale] ?? name;
  // A hard rule looks at one plain field of an object; lists and nested objects are not offered.
  const choices = contracts.map((c) => ({
    name: c.name,
    title: contractTitle(c.name),
    fields: Object.entries(((c.schema as { properties?: Record<string, { type?: string; enum?: unknown }> }).properties ?? {})).filter(([, p]) => p?.enum || ["string", "number", "integer", "boolean"].includes(String(p?.type))).map(([k]) => k).sort(),
    numbers: Object.entries(((c.schema as { properties?: Record<string, { type?: string }> }).properties ?? {})).filter(([, p]) => ["number", "integer"].includes(String(p?.type))).map(([k]) => k).sort(),
  })).filter((c) => c.fields.length > 0);
  const kinds = [...new Set(["customer", ...contracts.flatMap((c) => Object.keys(c.refs ?? {}))])].sort();
  const types = [...new Set(["email.sent", "invoice.reminded", "order.on_hold", "refund.paid", "claim.filed", ...(await journalTypes(workspace.id))])].sort();
  const sentence = (r: (typeof rules)[number]) => {
    if (isCount(r.check)) return x.count.sentence(shown(r.value), r.check.type, r.check.per, r.check.days, x.count.effect[r.check.effect], r.check.with);
    if (isSum(r.check)) {
      const s = r.check;
      const only = Object.entries(s.over.when ?? {}).map(([f, v]) => `${f} ${x.hard.is} ${(v as unknown[]).join(" / ")}`).join(", ");
      return x.sum.sentence(`${contractTitle(s.contract)} · ${s.field}`, `${contractTitle(s.over.contract)} · ${s.over.field}${only ? ` (${only})` : ""}`, s.per, r.value == null ? null : `${shown(r.value)}${r.unit ? ` ${r.unit}` : ""}`, s.limitFrom ? (s.limitFrom.contract === "project" ? t.budget.projectBudget : `${contractTitle(s.limitFrom.contract)} · ${s.limitFrom.field}`) : null, x.hard.effect[s.effect]);
    }
    const c = r.check!;
    const op = c.op ?? "gt";
    const cond = Object.entries(c.when ?? {}).map(([f, v]) => `${x.hard.and2} ${f} ${x.hard.is} ${(v as unknown[]).join(" / ")}`).concat(Object.entries(c.unless ?? {}).map(([f, v]) => `${x.hard.and2} ${f} ${x.hard.isNot} ${(v as unknown[]).join(" / ")}`)).join(" ");
    const than = op === "missing" ? "" : op === "gt" || op === "lt" ? ` ${shown(r.value)}${r.unit ? ` ${r.unit}` : ""}` : ` ${c.equals}`;
    return `${x.hard.when} ${contractTitle(c.contract)} · ${c.field} ${x.hard.op[op]}${than}${cond ? ` ${cond}` : ""}, ${x.hard.then2} ${x.hard.effect[c.effect ?? "approval"]}.`;
  };
  const have = new Set(rules.map((r) => r.key));
  const skillName = (key: string) => skills.find((k) => k.key === key)?.name;
  const mine = PACK[workspace.pack].areas as (typeof KPI_CATEGORIES)[number][];
  const suggestions = inPack(RULE_TEMPLATES, workspace.pack);
  const areas = [...mine, "custom"] as readonly ((typeof KPI_CATEGORIES)[number] | "custom")[];
  const area = (a: string) => t.kpis.category[a] ?? a;
  const voice = t.voice;

  return (
    <Page
      title={x.title}
      hint={x.hint}
      action={
        <NewDialog label={x.new} close={t.common.close} wide>
          <Tabs
            tabs={[{ label: x.tabs.library, hint: x.libraryHint }, { label: x.tabs.own, hint: x.tabs.ownHint }, { label: x.tabs.checked, hint: x.tabs.checkedHint }]}
            panels={[
              <div key="library"><ActionForm action={addRules} success={t.common.added} stay className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {mine.filter((a) => suggestions.some((r) => r.area === a)).map((a) => (
              <section key={a}>
                <h4 className="mb-2 text-xs uppercase tracking-wider text-mute">{area(a)}</h4>
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {suggestions.filter((r) => r.area === a).map((r) => (
                    <li key={r.key} className="flex items-center justify-between gap-3 py-2">
                      <span>{r.title[locale]}{r.value != null && <span className="ml-1.5 text-xs text-mute">{shown(r.value)} {r.unit}</span>}</span>
                      {have.has(r.key) ? (
                        <span className="flex shrink-0 items-center gap-1 text-xs text-mute"><Check size={13} aria-hidden /> {t.kpis.added}</span>
                      ) : (
                        <button name="key" value={r.key} aria-label={`${t.kpis.add}: ${r.title[locale]}`} className="btn shrink-0 px-2 py-1 text-xs"><Plus size={13} aria-hidden /> {t.kpis.add}</button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </ActionForm></div>,
              <div key="own"><ActionForm action={saveRule} success={t.common.created} reset className="flex flex-col gap-3 text-sm">
            <input type="hidden" name="skillsGiven" value="1" />
            <input type="hidden" name="kind" value="auto" />
            <label className="flex flex-col gap-1">{x.fTitle}<input name="title" required maxLength={120} className="field" placeholder={x.fTitleHint} /></label>
            <label className="flex flex-col gap-1">{x.fText}<VoiceField multiline name="text" rows={2} t={voice} /></label>
            <div className="flex flex-wrap gap-3">
              <label className="flex w-52 flex-col gap-1">{x.fNumber}<input name="value" inputMode="decimal" className="field" placeholder="50" /></label>
              <label className="flex w-28 flex-col gap-1">{x.fUnit}<input name="unit" maxLength={12} className="field" placeholder="€" /></label>
            </div>
            <details className="border-t border-line pt-3">
              <summary className="cursor-pointer text-xs text-mute hover:text-ink">{t.common.expert}</summary>
              <div className="mt-3 flex flex-col gap-3">
                <label className="flex w-52 flex-col gap-1">{x.fArea}<select name="area" defaultValue="custom" className="field">{areas.map((a) => <option key={a} value={a}>{area(a)}</option>)}</select></label>
                {skills.length > 0 && (
                  <fieldset>
                    <legend className="mb-1.5 text-xs text-mute">{x.fSkills}</legend>
                    <div className="flex flex-wrap gap-1.5">
                      {skills.map((k) => (
                        <label key={k.key} className="cursor-pointer">
                          <input type="checkbox" name="skill" value={k.key} className="peer sr-only" />
                          <span className="block rounded-md border border-line px-2 py-1 text-xs text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{k.name}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
              </div>
            </details>
            <div><button className="btn-primary">{x.create}</button></div>
          </ActionForm></div>,
              <div key="checked">
                <Tabs
                  small
                  tabs={[{ label: x.hard.short, hint: choices.length ? x.hard.hint : x.hard.noContracts }, { label: x.sum.short, hint: choices.some((c) => c.numbers.length) ? x.sum.hint : x.hard.noContracts }, { label: x.count.short, hint: x.count.hint }]}
                  panels={[
                    <div key="field">{choices.length > 0 && (
            <ActionForm action={saveRule} success={x.hard.created} reset className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1">{x.fTitle}<input name="title" required maxLength={120} className="field" placeholder={x.hard.titleHint} /></label>
              <HardRuleFields contracts={choices} t={{ when: x.hard.when, contract: x.hard.contract, field: x.hard.field, op: x.hard.op, value: x.hard.value, unit: x.fUnit, and: x.hard.and, none: x.hard.none, is: x.hard.is, isNot: x.hard.isNot, condValue: x.hard.condValue, then: x.hard.then, effect: x.hard.effect }} />
              <label className="flex flex-col gap-1">{x.hard.why}<VoiceField multiline name="text" rows={2} t={voice} /></label>
              <div><button className="btn-primary">{x.hard.create}</button></div>
            </ActionForm>
          )}</div>,
                    <div key="sum">{choices.some((c) => c.numbers.length) && (
            <ActionForm action={saveRule} success={x.hard.created} reset className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1">{x.fTitle}<input name="title" required maxLength={120} className="field" placeholder={x.sum.titleHint} /></label>
              <SumRuleFields contracts={choices} kinds={kinds} t={{ when: x.sum.when, plus: x.sum.plus, of: x.sum.of, onlyIf: x.sum.onlyIf, none: x.hard.none, values: x.sum.values, per: x.sum.per, limit: x.sum.limit, unit: x.fUnit, own: x.sum.own, noOwn: x.sum.noOwn, then: x.sum.then, effect: x.hard.effect }} />
              <label className="flex flex-col gap-1">{x.hard.why}<VoiceField multiline name="text" rows={2} t={voice} /></label>
              <div><button className="btn-primary">{x.hard.create}</button></div>
            </ActionForm>
          )}</div>,
                    <div key="count"><ActionForm action={saveRule} success={x.hard.created} reset className="flex flex-col gap-3 text-sm">
            <input type="hidden" name="counting" value="1" />
            <label className="flex flex-col gap-1">{x.fTitle}<input name="title" required maxLength={120} className="field" placeholder={x.count.titleHint} /></label>
            <div className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3">
              <label className="flex w-24 flex-col gap-1">{x.count.max}<input name="value" required inputMode="numeric" defaultValue="1" className="field" /></label>
              <label className="flex min-w-44 flex-1 flex-col gap-1">{x.count.type}<input name="type" required list="rule-types" className="field font-mono text-[13px]" placeholder="email.sent" /></label>
              <label className="flex w-36 flex-col gap-1">{x.count.per}<input name="per" required list="rule-kinds" className="field font-mono text-[13px]" placeholder="email" /></label>
              <label className="flex w-24 flex-col gap-1">{x.count.days}<input name="days" required inputMode="numeric" defaultValue="7" className="field" /></label>
              <label className="flex flex-col gap-1">{x.hard.then}<select name="effect" className="field"><option value="reject">{x.count.effect.reject}</option><option value="notify">{x.count.effect.notify}</option></select></label>
              <datalist id="rule-types">{types.map((k) => <option key={k} value={k} />)}</datalist>
              <datalist id="rule-kinds">{["email", "customer", "order", "invoice", "supplier", "sku", "thread"].map((k) => <option key={k} value={k} />)}</datalist>
            </div>
            <label className="flex flex-col gap-1">{x.hard.why}<VoiceField multiline name="text" rows={2} t={voice} /></label>
            <div><button className="btn-primary">{x.hard.create}</button></div>
          </ActionForm></div>,
                  ]}
                />
              </div>,
            ]}
          />
        </NewDialog>
      }
    >

      {rules.length > 0 && <div className="mb-3"><Status>{x.status(rules.length, rules.filter((r) => r.check && r.armed).length, rules.filter((r) => r.check && !r.armed).length)}</Status></div>}

      <ActionForm action={dictateRule} success={x.dictate.sent} reset className="max-w-3xl rounded-xl border border-line bg-panel p-3 text-sm">
        <label className="flex flex-col gap-1.5">
          <span className="text-mute">{x.dictate.label}</span>
          <VoiceField multiline name="sentence" required rows={2} placeholder={x.dictate.placeholder} t={voice} />
        </label>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-mute">{x.dictate.hint}</p>
          <button className="btn shrink-0">{x.dictate.send}</button>
        </div>
      </ActionForm>

      {rules.length === 0 ? (
        <div className="mt-8">
          <Empty>
            <span className="block">{x.empty}</span>
            <ActionForm action={addRules} success={t.common.added} className="mt-4">
              <button name="forSkills" value="1" className="btn-primary">{x.load}</button>
            </ActionForm>
          </Empty>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {[...Map.groupBy(rules, (r) => r.area)].sort((a, b) => (areas.indexOf(a[0] as never) + 1 || 99) - (areas.indexOf(b[0] as never) + 1 || 99)).map(([a, list]) => (
            <Group key={a} title={area(a)}>
              {list.map((r) => (
                <Row
                  key={r.id}
                  title={r.title}
                  sub={r.text.split("\n")[0]}
                  right={<>
                    {r.check && <Tag tone={r.armed ? "strong" : "soft"} icon={<ShieldCheck size={12} aria-hidden />} title={r.armed ? x.enforcedHint : x.hard.trialHint}><span className="max-sm:hidden">{r.armed ? x.enforced : x.hard.trial}</span></Tag>}
                    {r.check && r.control && <Tag tone="soft" title={x.hard.control.on(r.control.first, r.control.every)}><span className="max-sm:hidden">{x.hard.control.badge}</span></Tag>}
                    {r.kind === "value" && <span className="font-medium tabular-nums">{shown(r.value)}{r.unit && <span className="ml-1 text-xs font-normal text-mute">{r.unit}</span>}</span>}
                  </>}
                >
                        <ActionForm action={saveRule} success={t.common.saved} className="flex flex-col gap-3">
                          <input type="hidden" name="key" value={r.key} />
                          <input type="hidden" name="kind" value={r.kind} />
                          <input type="hidden" name="title" value={r.title} />
                          {r.kind === "value" && (
                            <div className="flex flex-wrap items-end gap-2">
                              <label className="flex w-44 flex-col gap-1 text-xs text-mute">{x.fValue}<input name="value" inputMode="decimal" defaultValue={shown(r.value)} required className="field" /></label>
                              <span className="pb-2 text-mute">{r.unit}</span>
                            </div>
                          )}
                          <label className="flex flex-col gap-1 text-xs text-mute">{r.kind === "value" ? x.fMeaning : x.fText}<VoiceField multiline name="text" rows={2} defaultValue={r.text} t={voice} /></label>
                          <Reason label={t.common.reason} />
                          <div><button className="btn">{t.common.save}</button></div>
                        </ActionForm>
                        <p className="mt-4 text-xs text-mute">
                          {r.check ? (r.armed ? x.hard.armedHint : x.hard.trialHint) : r.kind === "value" ? x.givenHint : x.behaviourHint}
                        </p>
                        {r.check && (
                          <div className="mt-4 rounded-lg border border-line p-3">
                            <p>{sentence(r)}</p>
                            <RuleTrial ruleKey={r.key} loading={x.hard.trialLoading} />
                            <ActionForm action={armRule} success={r.armed ? x.hard.disarmed : x.hard.armed} className="mt-3 flex flex-wrap items-center gap-2">
                              <input type="hidden" name="key" value={r.key} />
                              <input type="hidden" name="armed" value={r.armed ? "0" : "1"} />
                              <button className={`shrink-0 ${r.armed ? "btn" : "btn-primary"}`}>{r.armed ? x.hard.disarm : x.hard.arm}</button>
                              <Reason label={t.common.reason} className="max-w-xs" />
                            </ActionForm>
                            <div className="mt-4 border-t border-line pt-3">
                              <p className="font-medium">{x.hard.control.title}</p>
                              <p className="mt-0.5 text-xs text-mute">{r.control ? x.hard.control.on(r.control.first, r.control.every) : x.hard.control.hint}</p>
                              <ActionForm action={controlRule} success={x.hard.control.saved} className="mt-2 flex flex-wrap items-end gap-2">
                                <input type="hidden" name="key" value={r.key} />
                                <input type="hidden" name="on" value="1" />
                                <label className="flex flex-col gap-1 text-xs text-mute">{x.hard.control.first}<input name="first" type="number" min={0} max={1000} defaultValue={r.control?.first ?? RULE_CONTROL.first} className="field w-20" /></label>
                                <label className="flex flex-col gap-1 text-xs text-mute">{x.hard.control.every}<input name="every" type="number" min={1} max={1000} defaultValue={r.control?.every ?? RULE_CONTROL.every} className="field w-20" /></label>
                                <button className={r.control ? "btn" : "btn-primary"}>{r.control ? x.hard.control.change : x.hard.control.turnOn}</button>
                              </ActionForm>
                              {r.control && (
                                <ActionForm action={controlRule} success={x.hard.control.saved} className="mt-2">
                                  <input type="hidden" name="key" value={r.key} />
                                  <input type="hidden" name="on" value="0" />
                                  <button className="cursor-pointer text-xs text-mute underline underline-offset-4 hover:text-ink">{x.hard.control.turnOff}</button>
                                </ActionForm>
                              )}
                            </div>
                          </div>
                        )}
                  <Expert label={t.common.expert}>
                    <p className="text-xs text-mute">{x.key}: <code className="font-mono">{r.key}</code></p>
                        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-mute">
                          {x.appliesTo}:
                          {r.skills.filter(skillName).length === 0 ? <span>{r.skills.length === 0 ? x.allWork : x.noActiveSkill}</span> : r.skills.filter(skillName).map((k) => <Link key={k} href={`/skills?s=${k}`} className="rounded-md border border-line px-1.5 py-0.5 hover:border-mute hover:text-ink">{skillName(k)}</Link>)}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                          <Link href={`/journal?ref=${encodeURIComponent(`rule:${r.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.history}</Link>
                          <ActionForm action={removeRule} success={t.common.removed} className="inline">
                            <input type="hidden" name="key" value={r.key} />
                            <button className="cursor-pointer underline underline-offset-4 hover:text-ink">{x.remove}</button>
                          </ActionForm>
                        </div>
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
