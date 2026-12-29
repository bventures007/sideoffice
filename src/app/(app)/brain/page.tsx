import Link from "next/link";
import { PencilLine } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Markdown } from "@/components/Markdown";
import { plainStart, withoutLivesIn } from "@/core/lives-in";
import { VoiceField } from "@/components/Voice";
import { Empty, format, Page, Reason } from "@/components/ui";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { DOC_KINDS } from "@/core/knowledge-templates";
import { KPI_CATEGORIES } from "@/core/kpi-templates";
import { COFOUNDER_KEY, docCounts, docGet, docList, knowledgeGaps, roleList, skillList } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { saveDoc } from "../actions";
import { PACK } from "@/core/packs";

export default async function BrainPage({ searchParams }: { searchParams: Promise<{ q?: string; doc?: string; kind?: string; p?: string; m?: string; edit?: string }> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.brain;
  const { q, doc: docId, kind: wanted, p: pageParam, m, edit } = await searchParams;
  const skills = await skillList(workspace.id, { activeOnly: true });
  // From a team member's page: only what its skills look up.
  // The co-founder's are the skills no member has.
  const roles = m ? await roleList(workspace.id) : [];
  const member = m === COFOUNDER_KEY
    ? { key: COFOUNDER_KEY, name: "", skillKeys: skills.map((k) => k.key).filter((k) => !roles.some((r) => r.skillKeys.includes(k))) }
    : roles.find((r) => r.key === m);
  const ofMember = member ? `m=${encodeURIComponent(member.key)}` : "";
  const mine = PACK[workspace.pack].areas as (typeof KPI_CATEGORIES)[number][];
  const areas = [...mine, "custom"] as readonly ((typeof KPI_CATEGORIES)[number] | "custom")[];
  const area = (a: string) => t.kpis.category[a] ?? a;

  /** How a document is used and where it belongs: the three choices that make knowledge reach the right work. */
  const usage = (kind: string, inArea: string, chosen: string[]) => (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3 text-sm">
      <input type="hidden" name="skillsGiven" value="1" />
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1">{x.kindLabel}
          <select name="kind" defaultValue={kind} className="field">{DOC_KINDS.map((k) => <option key={k} value={k}>{x.kind[k]}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1">{x.areaLabel}
          <select name="area" defaultValue={inArea} className="field">{areas.map((a) => <option key={a} value={a}>{area(a)}</option>)}</select>
        </label>
      </div>
      {skills.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-xs text-mute">{x.skillsLabel}</legend>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((k) => (
              <label key={k.key} className="cursor-pointer">
                <input type="checkbox" name="skill" value={k.key} defaultChecked={chosen.includes(k.key)} className="peer sr-only" />
                <span className="block rounded-md border border-line px-2 py-1 text-xs text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{k.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="text-xs text-mute">{x.useHint}</p>
    </div>
  );

  if (docId) {
    const doc = docId === "new" ? null : await docGet(workspace.id, docId).catch(() => null);
    // An entry opens to be read; editing is a step of its own, like a document's.
    if (doc && !edit) {
      return (
        <Page title={doc.title} read>
          <div className="flex flex-col gap-4">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-mute">
              <Link href="/brain" className="hover:text-ink">{t.common.back}</Link>
              <span>{x.kind[doc.kind]} · {x.last}: {f.actor(doc.updatedBy)} · {f.when(doc.updatedAt)}</span>
              <Link href={`/brain?doc=${doc.id}&edit=1`} className="btn ml-auto"><PencilLine size={14} aria-hidden /> {x.editShort}</Link>
            </p>
            <Markdown text={withoutLivesIn(doc.body)} />
          </div>
        </Page>
      );
    }
    return (
      <Page title={doc ? x.edit : x.create} read>
        <ActionForm action={saveDoc} success={t.common.saved} className="flex flex-col gap-3">
          {doc && <input type="hidden" name="id" value={doc.id} />}
          <input name="title" required defaultValue={doc?.title} className="field" placeholder={x.titlePlaceholder} aria-label={x.titlePlaceholder} />
          <VoiceField t={t.voice} multiline name="body" rows={18} defaultValue={doc?.body} className="field font-mono" placeholder={x.bodyPlaceholder} aria-label={x.bodyPlaceholder} />
          {usage(doc?.kind ?? "facts", doc?.area ?? "custom", doc?.skills ?? [])}
          <Reason label={t.common.reason} className="max-w-md" />
          <div className="flex items-center gap-3">
            <button className="btn-primary">{t.common.save}</button>
            <Link href="/brain" className="text-sm text-mute hover:text-ink">{t.common.back}</Link>
            {doc && <span className="ml-auto text-xs text-mute">{x.last}: {f.actor(doc.updatedBy)} · {f.when(doc.updatedAt)}</span>}
          </div>
        </ActionForm>
      </Page>
    );
  }

  const kind = DOC_KINDS.find((k) => k === wanted);
  // Entries started from the library and still holding only their questions: one tap away from the status that counts them.
  const toFill = wanted === "unfilled";
  // Reports are what the co-founder files, and they never stop coming: they live in an archive of their own,
  // a page at a time, so the list of what holds stays short however many years of reports there are.
  const PAGE = 60;
  const page = Math.max(0, Number(pageParam) || 0);
  const archive = kind === "report";
  const [docs, gaps, counts, started] = await Promise.all([
    docList(workspace.id, q, { ...(archive ? { kind: "report" as const, limit: PAGE + 1, offset: page * PAGE } : kind ? { kind } : q && !toFill ? {} : { not: "report" as const }), ...(member ? { skills: member.skillKeys } : {}) }).then((list) => (toFill ? list.filter((d) => d.unfilled) : list)),
    knowledgeGaps(workspace.id),
    docCounts(workspace.id),
    docList(workspace.id, undefined, { not: "report" }),
  ]);
  const more = archive && docs.length > PAGE;
  if (more) docs.pop();
  const unfilled = started.filter((d) => d.unfilled).length;
  const skillName = (key: string) => skills.find((k) => k.key === key)?.name;
  const chip = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`;
  const month = (d: Date) => new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { month: "long", year: "numeric" }).format(d);
  const pageLink = (to: number) => `/brain?kind=report${q ? `&q=${encodeURIComponent(q)}` : ""}${to ? `&p=${to}` : ""}${ofMember ? `&${ofMember}` : ""}`;

  return (
    <Page
      title={x.title}
      hint={x.hint}
    >
      {started.length > 0 && !q && !kind && !member && <div className="mb-4"><Status alert={gaps.length > 0}>{x.status(started.length, unfilled, gaps.length)}</Status></div>}
      <form className="flex gap-2">
        {(kind || toFill) && <input type="hidden" name="kind" value={kind ?? "unfilled"} />}
        {member && <input type="hidden" name="m" value={member.key} />}
        <input name="q" defaultValue={q} className="field" placeholder={x.placeholder} aria-label={x.placeholder} />
        <button className="btn shrink-0">{t.common.search}</button>
      </form>
      <nav className="mt-3 flex flex-wrap gap-2 text-xs">
        {member && <Link href={`/brain${kind ? `?kind=${kind}` : toFill ? "?kind=unfilled" : ""}`} title={x.allMembers} className="rounded-full border border-accent px-3 py-1 text-ink">{member.key === COFOUNDER_KEY ? x.forCofounder : x.forMember(member.name)} <span aria-hidden className="ml-1 text-mute">✕</span></Link>}
        <Link href={`/brain${ofMember ? `?${ofMember}` : ""}`} className={chip(!kind && !toFill)}>{x.all}</Link>
        {(unfilled > 0 || toFill) && <Link href={`/brain?kind=unfilled${ofMember ? `&${ofMember}` : ""}`} className={`rounded-full border px-3 py-1 ${toFill ? "border-accent text-ink" : "border-line text-accent hover:border-accent"}`}>{x.toFill} <span className="ml-1 tabular-nums">{unfilled}</span></Link>}
        {DOC_KINDS.map((k) => <Link key={k} href={`/brain?kind=${k}${ofMember ? `&${ofMember}` : ""}`} className={chip(kind === k)}>{x.kinds[k]} <span className="ml-1 tabular-nums text-mute">{counts[k]}</span></Link>)}
      </nav>
      <div className="mt-6">
        {docs.length === 0 ? (
          <Empty>{q || kind || toFill ? x.notFound : x.empty}</Empty>
        ) : (
          <div className="flex flex-col gap-6">
            {(archive ? [...Map.groupBy(docs, (d) => month(d.updatedAt))] : DOC_KINDS.filter((k) => docs.some((d) => d.kind === k)).map((k) => [x.kinds[k], docs.filter((d) => d.kind === k)] as const)).map(([heading, list]) => (
              <Group key={heading} title={heading}>
                {list.map((d) => (
                  <Row key={d.id} title={d.title} sub={d.unfilled ? null : plainStart(d.excerpt)} right={d.unfilled ? <Tag tone="attention" icon={<PencilLine size={12} aria-hidden />}>{x.unfilled}</Tag> : <Tag hideOnPhone>{f.when(d.updatedAt)}</Tag>}>
                    <p className="text-mute">{d.unfilled ? x.unfilledHint : plainStart(d.excerpt)}</p>
                    <div className="mt-4"><Link href={d.unfilled ? `/brain?doc=${d.id}&edit=1` : `/brain?doc=${d.id}`} className="btn">{d.unfilled ? x.fill : x.openDoc}</Link></div>
                    <Expert label={t.common.expert}>
                      <dl className="grid gap-3 sm:grid-cols-2">
                        <Fact label={x.appliesTo}>{d.skills.filter(skillName).length ? <span className="flex flex-wrap gap-1.5">{d.skills.filter(skillName).map((key) => <Link key={key} href={`/skills?s=${key}`} className="rounded-md border border-line px-2 py-1 text-xs hover:border-mute">{skillName(key)}</Link>)}</span> : x.allWork}</Fact>
                        <Fact label={x.last}>{f.actor(d.updatedBy)} · {f.when(d.updatedAt)}</Fact>
                      </dl>
                      <p className="mt-3 text-xs text-mute">{x.kind[d.kind]}{d.area !== "custom" && ` · ${area(d.area)}`} · <Link href={`/journal?ref=${encodeURIComponent(`doc:${d.id}`)}`} className="underline underline-offset-4 hover:text-ink">{t.rules.history}</Link></p>
                    </Expert>
                  </Row>
                ))}
              </Group>
            ))}
            {archive && (page > 0 || more) && (
              <nav className="flex justify-between text-sm">
                {page > 0 ? <Link href={pageLink(page - 1)} className="btn">{x.newer}</Link> : <span />}
                {more && <Link href={pageLink(page + 1)} className="btn">{x.older}</Link>}
              </nav>
            )}
          </div>
        )}
      </div>
    </Page>
  );
}
