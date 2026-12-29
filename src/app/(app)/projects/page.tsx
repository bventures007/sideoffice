import { Check, ListChecks, X } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { DocumentLinks } from "@/components/DocumentLinks";
import { FileLinks } from "@/components/FileLinks";
import { Expert, Group, Row, Status, Tag } from "@/components/List";
import { ProjectSteps } from "@/components/ProjectSteps";
import { Room } from "@/components/Room";
import { UploadButton } from "@/components/UploadButton";
import { Empty, format, Page } from "@/components/ui";
import { documentsAbout, filesAbout, journeyList, kpiOverview, moneyUnit, projectList, projectMoney, projectView, roleList } from "@/core/ops";
import { storageAvailable } from "@/lib/storage";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { lineTasks } from "../tasks/line-tasks";
import { closeProject, dictateProject, setProjectBudget, setProjectStage } from "../actions";
import { NewDialog } from "@/components/NewDialog";
import { VoiceField } from "@/components/Voice";
import { PACK } from "@/core/packs";

/** Work with a beginning and an end: where each project stands, its steps to tick, and what came of the finished ones. `?p=` opens one, `&task=` with the history of a task its room's line became. */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ p?: string; task?: string }> }) {
  const q = await searchParams;
  const { workspace, ctx } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.projects;
  const all = await projectList(workspace.id);
  const open = all.filter((p) => p.status === "open");
  const closed = all.filter((p) => p.status !== "open");
  const day = (d?: string | null) => (d ? new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`)) : "");
  const late = open.reduce((n, p) => n + projectView(p).late.length, 0);
  // What hangs on a project: the material made for it, by the co-founder or uploaded here.
  const [files, documents] = await Promise.all([filesAbout(workspace.id, "project", all.map((p) => p.id)), documentsAbout(workspace.id, "project", all.map((p) => p.id))]);
  // What each running project has cost against its budget, and the figures one can be set to move.
  const [kpis, unit, costs, stages] = await Promise.all([kpiOverview(workspace.id, 1), moneyUnit(workspace.id), Promise.all(open.map((p) => projectMoney(workspace.id, p))), journeyList(workspace.id)]);
  // A line of a goal's room that became a task opens it there.
  const roles = open.length ? await roleList(workspace.id) : [];
  const taskOf = open.length ? await lineTasks({ workspaceId: workspace.id, t, locale, opened: q.task, memberName: (key) => (key ? roles.find((r) => r.key === key)?.name ?? key : t.desk.cofounder) }) : null;
  const stageName = (key: string) => stages.find((st) => st.key === key)?.name ?? key;
  const cost = new Map(open.map((p, i) => [p.id, costs[i]]));
  const money = (n: number) => f.money(n, unit);
  const figure = (key: string) => kpis.find((k) => k.key === key);
  const value = (n: number | null | undefined, u = "") => (n == null ? x.unknown : `${f.num(n)}${u ? ` ${u}` : ""}`);
  const upload = { upload: x.addFile, uploaded: t.data.uploaded, uploadFailed: t.data.uploadFailed };
  const stepTexts = { step: x.stepTitle, day: x.stepDay, add: x.addStep, remove: x.removeStep, up: x.stepUp, down: x.stepDown };

  return (
    <Page
      title={x.title}
      hint={x.hint}
      action={
        // Said in one sentence, by voice or typed, with the area tapped: the AI plans the goal (rule 9, rule 39).
        <NewDialog label={x.new} close={t.common.close}>
          <ActionForm action={dictateProject} success={x.told} reset className="flex flex-col gap-4 text-sm">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-medium">{x.tellArea}</legend>
              <div className="flex flex-wrap gap-2">
                {[...PACK[workspace.pack].areas, ""].map((a) => (
                  <label key={a || "none"} className="cursor-pointer">
                    <input type="radio" name="area" value={a} defaultChecked={a === ""} className="peer sr-only" />
                    <span className="inline-block rounded-full border border-line px-3 py-1 text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:ring-2 peer-focus-visible:ring-accent">{a ? t.kpis.category[a] : x.tellAreaNone}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1">
              <span className="font-medium">{x.tellWhat}</span>
              <span className="text-mute">{x.tellHint}</span>
              <VoiceField t={t.voice} multiline name="words" required minLength={8} maxLength={4000} rows={3} placeholder={x.tellPh} />
            </label>
            <div><button className="btn-primary">{x.tellSend}</button></div>
          </ActionForm>
        </NewDialog>
      }
    >
      {all.length === 0 ? (
        <Empty>{x.empty}</Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <Status alert={late > 0}>{x.status(open.length, late)}</Status>
          {open.length > 0 && (
            <Group title={x.running}>
              {open.map((p) => {
                const v = projectView(p);
                const m = cost.get(p.id)!;
                const counted = m.spent + m.committed;
                return (
                  <Row key={p.id} open={p.id === q.p} title={p.title} sub={v.next ? `${x.next}: ${v.next.title}` : x.allDone} right={<Tag tone={v.late.length || m.over ? "danger" : "strong"} icon={<ListChecks size={12} aria-hidden />}>{m.budget !== null && <>{x.budgetLine(money(counted), money(m.budget))} · </>}{x.progress(v.done, v.of)}{p.due ? ` · ${x.until} ${day(p.due)}` : ""}</Tag>}>
                    {p.goal && <p className="text-mute">{p.goal}</p>}
                    {(p.start || p.kpi || p.stage) && (
                      <p className="mt-1 text-xs text-mute">
                        {[p.stage ? `${x.stage}: ${stageName(p.stage)}` : null, p.start ? `${x.from} ${day(p.start)}` : null, p.kpi ? x.shouldMove(figure(p.kpi)?.name ?? p.kpi, p.kpiTarget == null ? null : value(p.kpiTarget, figure(p.kpi)?.unit)) : null].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <ProjectSteps projectId={p.id} steps={p.steps.map((st) => ({ id: st.id, title: st.title, note: st.note ?? null, due: st.due ?? null, dueLabel: day(st.due), status: st.status, late: st.status === "open" && v.late.some((l) => l.id === st.id) }))} t={{ ...stepTexts, tick: x.tick, untick: x.untick, edit: x.editStep, skip: x.skip, save: t.common.save, saved: t.common.saved, added: x.stepAdded, removed: x.stepRemoved, none: x.noSteps }} />
                    <div className="mt-4">
                      <h3 className="mb-2 text-xs text-mute">{t.rooms.projectRoom}</h3>
                      <Room ctx={ctx} on={{ kind: "project", key: p.id }} t={t} locale={locale} timeZone={workspace.timezone} intro={t.rooms.projectIntro} taskOf={taskOf?.((id) => `/projects?p=${p.id}&task=${id}`)} />
                    </div>
                    <div className="mt-4">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-xs text-mute">{x.files}</h3>
                        {storageAvailable() && <UploadButton small about={{ kind: "project", key: p.id }} t={upload} />}
                      </div>
                      <FileLinks files={files.get(p.id) ?? []} className="mt-2" />
                      <DocumentLinks documents={documents.get(p.id) ?? []} className="mt-2" />
                    </div>
                    <div className="mt-4">
                      <h3 className="text-xs text-mute">{x.budget}</h3>
                      <p className={`mt-1 ${m.over ? "text-danger" : ""}`}>
                        {m.budget === null && counted + m.planned === 0 ? <span className="text-mute">{x.noBudget}</span> : x.money({ spent: money(m.spent), committed: money(m.committed), planned: money(m.planned), left: m.left === null ? null : money(m.left) })}
                        {m.over && ` · ${x.overBudget}`}
                      </p>
                      <ActionForm action={setProjectBudget} success={t.common.saved} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <label className="flex w-36 flex-col gap-1 text-xs text-mute">{x.fBudget} ({unit})<input name="budget" inputMode="decimal" defaultValue={m.budget ?? ""} title={x.fBudgetHint} className="field" /></label>
                        <button className="btn">{x.setBudget}</button>
                      </ActionForm>
                      {stages.length > 0 && (
                        <ActionForm action={setProjectStage} success={t.common.saved} className="mt-2 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="id" value={p.id} />
                          <label className="flex min-w-48 flex-col gap-1 text-xs text-mute">{x.fStage}<select name="stage" defaultValue={p.stage ?? ""} className="field"><option value="">{x.fKpiNone}</option>{stages.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}</select></label>
                          <button className="btn">{x.setStage}</button>
                        </ActionForm>
                      )}
                    </div>
                    <ActionForm action={closeProject} success={x.closed} className="mt-4 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-mute">{x.result}<input name="result" required maxLength={2000} className="field" /></label>
                      <button name="status" value="done" className="btn">{x.finish}</button>
                    </ActionForm>
                    <Expert label={t.common.expert}>
                      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                        <span>{x.plannedBy} {f.actor(p.createdBy)} · {f.when(p.createdAt)}</span>
                        <Link href={`/journal?ref=${encodeURIComponent(`project:${p.id}`)}`} className="underline underline-offset-4 hover:text-ink">{x.history}</Link>
                      </p>
                      <ActionForm action={closeProject} success={x.closed} className="mt-3 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-mute">{x.whyDrop}<input name="result" required maxLength={2000} className="field" /></label>
                        <button name="status" value="dropped" className="btn px-2 py-1 text-xs text-danger">{x.drop}</button>
                      </ActionForm>
                    </Expert>
                  </Row>
                );
              })}
            </Group>
          )}
          {closed.length > 0 && (
            <Group title={x.finished}>
              {closed.map((p) => (
                <Row key={p.id} title={p.title} sub={p.result} right={<Tag icon={p.status === "done" ? <Check size={12} aria-hidden /> : <X size={12} aria-hidden />}>{p.status === "done" ? x.done : x.dropped}{p.closedAt ? ` · ${f.when(p.closedAt)}` : ""}</Tag>}>
                  {p.goal && <p className="text-mute">{p.goal}</p>}
                  <p className="mt-2">{p.result}</p>
                  {p.account && (p.account.budget !== null || p.account.spent + p.account.committed > 0 || p.account.kpi) && (
                    <div className="mt-3">
                      <h3 className="text-xs text-mute">{x.account}</h3>
                      {(p.account.budget !== null || p.account.spent + p.account.committed > 0) && <p className={`mt-1 ${p.account.budget !== null && p.account.spent + p.account.committed > p.account.budget ? "text-danger" : ""}`}>{x.cost(money(p.account.spent + p.account.committed), p.account.budget === null ? null : money(p.account.budget))}</p>}
                      {p.account.kpi && <p className="mt-1">{x.moved(p.account.kpi.name, value(p.account.kpi.atStart, p.account.kpi.unit), value(p.account.kpi.atEnd, p.account.kpi.unit), p.account.kpi.target === null ? null : value(p.account.kpi.target, p.account.kpi.unit))}</p>}
                    </div>
                  )}
                  <FileLinks files={files.get(p.id) ?? []} className="mt-3" />
                  <DocumentLinks documents={documents.get(p.id) ?? []} className="mt-3" />
                  <Expert label={t.common.expert}>
                    <ul className="text-xs text-mute">{p.steps.map((st) => <li key={st.id}>{st.status === "done" ? "✓" : st.status === "skipped" ? "–" : "○"} {st.title}</li>)}</ul>
                    <p className="mt-2 text-xs"><Link href={`/journal?ref=${encodeURIComponent(`project:${p.id}`)}`} className="text-mute underline underline-offset-4 hover:text-ink">{x.history}</Link></p>
                  </Expert>
                </Row>
              ))}
            </Group>
          )}
        </div>
      )}
    </Page>
  );
}
