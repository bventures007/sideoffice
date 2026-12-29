import { type FormField } from "../forms";
import { type Ref } from "../refs";
import { getDb, schema as s, afterCommit } from "@/db";
import { notifyItem, notifyText } from "../channels";
import { and, eq, desc } from "drizzle-orm";
import { open as unseal } from "@/lib/secretbox";
import { type Ctx, OpsError, act, msg, parseAnswers } from "./base";
import { setMandate } from "./workspace";
import { agentNudgeSet, nudgeAfterCommit, nudgeTargets, roleNamed } from "./nudge";
import { mirrorRemove } from "./mirror";
import { clock } from "./operator";
import { whatsappPay } from "./plans";
import { freeText, journalWrite } from "./journal";
import { mappingList, mappingRemove, mappingRunWaiting, mappingSave, mappingSetActive, sourceRemove } from "./sources";
import { contractUpsert, same } from "./records";
import { appPushItem } from "./pulse";
import { HANDOVER, type HandoverVerdict, type TaskPlace, isTeamTask, kickWorker, taskDefaultDue, taskViews } from "./tasks";
import { scheduleRemove } from "./timetable";
import { memberNamed } from "./work-reports";
import { calendarRemove } from "./calendars";
import { ruleControlSet, ruleSave } from "./rules";
import { projectSetBudget } from "./projects";
import { itemGet, mailRouteSave } from "./mail";
import { mailLink, mailSource } from "./mail-archive";
import { documentAttach, documentGet, fileAttach, fileGet } from "./files";
import { roleList, roleRemove, roleSave } from "./skills";
import { accountRemove, blockOpen, blocklistGet, blocklistSet } from "./accounts";
import { contactMerge, contactRemove, contactResolve, subjectErase } from "./contacts";
import { journeyStageRemove, kpiTargetsSet } from "./journey";

// ---------- Desk human <-> co-founder ----------

const MAX_ITEM_FILES = 10;

/**
 * Puts something onto the desk. `files` are ids of stored files that belong to the question (the picture of
 * a post to approve, the document a decision is about): each is hung on the item by the key `item`, so the
 * desk shows it, and one that is not this workspace's is refused before anything is created.
 */
export const itemCreate = act(async function itemCreate(
  ctx: Ctx,
  i: { direction: "to_human" | "to_agent"; kind: "task" | "request" | "approval" | "info"; title: string; body?: string; fields?: FormField[]; refs?: Ref[]; files?: string[]; documents?: string[]; fromRole?: string; toRole?: string; taskId?: string; /** A task's place in the work, checked by its giver (`taskPlace`). */ place?: TaskPlace; /** false: the caller nudges itself (a check-in names its one access). */ nudge?: false; /** A question the agent goes on without meanwhile (`items.canWait`). */ canWait?: boolean; /** The mail it came from (`mailSource`): its keys join the entry's, and the item shows it. */ mail?: string },
) {
  // The mail it came from: only one that is in the archive, never a guess.
  const fromMail = i.mail ? await mailSource(ctx.workspaceId, i.mail) : null;
  if (fromMail) i = { ...i, refs: [...(i.refs ?? []), ...fromMail.refs.filter((r) => !(i.refs ?? []).some((x) => x.kind === r.kind && x.key === r.key))] };
  // A contact it is about is named by the key it goes by now.
  if (i.refs?.some((r) => r.kind === "contact")) {
    i = { ...i, refs: await Promise.all(i.refs.map(async (r) => {
      if (r.kind !== "contact") return r;
      const key = await contactResolve(ctx.workspaceId, r.key);
      if (!key) throw new OpsError(`No contact "${r.key}". Use contact_find to look someone up.`);
      return { kind: "contact", key };
    })) };
  }
  // A question that a task waits on names that task; it must be an open task of this workspace.
  if (i.taskId) {
    const task = await itemGet(ctx.workspaceId, i.taskId);
    if (!task || task.kind !== "task" || task.status !== "open") throw new OpsError(`Open task ${i.taskId} not found`);
  }
  if (i.fields && new Set(i.fields.map((f) => f.name)).size !== i.fields.length) throw new OpsError("Field names must be unique");
  // A question a member puts to the human names that member, so its page shows what it needs from them.
  if (i.direction === "to_human" && !i.fromRole && ctx.roleKey) i = { ...i, fromRole: ctx.roleKey };
  const fileIds = [...new Set(i.files ?? [])];
  if (fileIds.length > MAX_ITEM_FILES) throw new OpsError(`An desk item carries at most ${MAX_ITEM_FILES} files.`);
  const files = [];
  for (const id of fileIds) files.push(await fileGet(ctx.workspaceId, id));
  const documentIds = [...new Set(i.documents ?? [])];
  if (documentIds.length > MAX_ITEM_FILES) throw new OpsError(`An desk item carries at most ${MAX_ITEM_FILES} documents.`);
  const docs = [];
  for (const id of documentIds) docs.push(await documentGet(ctx.workspaceId, id));
  const db = await getDb();
  const [row] = await db
    .insert(s.items)
    .values({ workspaceId: ctx.workspaceId, createdBy: ctx.actor, direction: i.direction, kind: i.kind, title: i.title, body: i.body ?? "", form: i.fields?.length ? i.fields : null, canWait: Boolean(i.canWait && i.direction === "to_human" && i.kind !== "info"), fromRole: i.fromRole ?? null, toRole: i.toRole ?? null, taskId: i.taskId ?? null, sourceMail: fromMail?.id ?? null, ...(i.place ?? {}), ...(i.kind === "task" && !i.place?.due ? { due: await taskDefaultDue(ctx.workspaceId, i.toRole ?? null), dueDefault: true } : {}), ...(i.place && (i.place.next !== undefined || i.place.waitsOn !== undefined) ? { notedAt: clock() } : {}), createdAt: clock() })
    .returning();
  await journalWrite(ctx, "action", `${msg(ctx).item[i.kind]}: ${i.title}`, { itemId: row.id, body: freeText(i.body), fields: i.fields, ...(fromMail ? { mail: fromMail.id } : {}), ...(row.canWait ? { canWait: true } : {}), ...(row.kind === "task" ? { due: row.due, dueDefault: row.dueDefault } : {}), ...(i.place ? { place: { ...i.place, next: freeText(i.place.next ?? null), ...(i.place.advice ? { advice: { ...i.place.advice, text: freeText(i.place.advice.text) } } : {}) } } : {}), ...(files.length ? { files: files.map((f) => ({ id: f.id, name: f.name, sha256: f.sha256 })) } : {}), ...(docs.length ? { documents: docs.map((d) => ({ id: d.id, title: d.title, version: d.version })) } : {}) }, { type: `inbox.${i.kind}.created`, refs: [{ kind: "item", key: row.id }, ...files.map((f) => ({ kind: "file", key: f.id })), ...docs.map((d) => ({ kind: "document", key: d.id })), ...[i.fromRole, i.toRole].filter((k): k is string => Boolean(k)).map((key) => ({ kind: "role", key })), ...(i.taskId ? [{ kind: "item", key: i.taskId }] : []), ...(i.refs ?? [])] });
  for (const f of files) await fileAttach(ctx, f.id, [{ kind: "item", key: row.id }]);
  for (const d of docs) await documentAttach(ctx, d.id, [{ kind: "item", key: row.id }]);
  // The human hears about it on their connected channels. A failed notification never fails the agent's call.
  // A channel shows no pictures: it says that files are attached and where to see them.
  const told = files.length || docs.length ? { ...row, body: [row.body, files.length ? msg(ctx).filesAttached(files.length) : "", docs.length ? msg(ctx).documentsAttached(docs.length) : ""].filter(Boolean).join("\n\n") } : row;
  // Only once the item is committed, so no phone hears of something that was then not kept.
  if (i.direction === "to_human") {
    await afterCommit(async () => {
      if ((await notifyItem(told, ctx.locale, whatsappPay(ctx)).catch(() => 0)) > 0) {
        await journalWrite({ ...ctx, actor: "system" }, "action", msg(ctx).waNotified(row.title), { itemId: row.id }, { type: "channel.notified", refs: [{ kind: "item", key: row.id }] });
      }
    });
    await afterCommit(() => appPushItem(ctx, row).catch((e) => console.error("push", e)));
  }
  // The human wrote to the co-founder (or one member): the AI behind it is nudged, where the human set that up.
  if (i.direction === "to_agent" && i.kind === "task" && i.nudge !== false && ctx.actor.startsWith("human:")) await nudgeAfterCommit(ctx, await nudgeTargets(ctx.workspaceId, { roleKey: i.toRole ?? null }), "desk.message", row);
  return { ...row, ...(files.length ? { files: files.map((f) => ({ id: f.id, name: f.name, mime: f.mime })) } : {}), ...(docs.length ? { documents: docs.map((d) => ({ id: d.id, title: d.title, kind: d.kind })) } : {}) };
});

/** How many items `desk_list` reads at most for one direction; it hands them over a page at a time, never cut silently. */
export const DESK_LIST = { max: 1000 } as const;

/**
 * The desk in the order to work it off: open items that cannot wait first, then those that can, each the oldest
 * first; closed ones after them, newest first.
 */
export function deskWorkOrder<T extends { status: string; canWait: boolean | null; createdAt: Date }>(rows: T[]): T[] {
  const rank = (i: T) => (i.status === "open" ? (i.canWait ? 1 : 0) : 2);
  return [...rows].sort((x, y) => rank(x) - rank(y) || (rank(x) < 2 ? x.createdAt.getTime() - y.createdAt.getTime() : y.createdAt.getTime() - x.createdAt.getTime()));
}

export async function itemList(workspaceId: string, direction: "to_human" | "to_agent", status?: string, limit = 50) {
  const db = await getDb();
  return db
    .select()
    .from(s.items)
    .where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.direction, direction), status ? eq(s.items.status, status) : undefined))
    .orderBy(desc(s.items.createdAt))
    .limit(limit);
}

export const itemResolve = act(async function itemResolve(ctx: Ctx, id: string, status: "done" | "declined", response: string, rawAnswers?: Record<string, unknown>, opts: { /** Not now: a bot outside the team is asked about again after `BOT_ASK.laterDays`. */ later?: boolean; verdict?: HandoverVerdict; /** Not reported to the human's phone: a check-in's answer is kept, not announced. */ quiet?: boolean; /** The secret the founder pasted for a proposed nudge address that came without one; never journalled. */ nudgeSecret?: string; /** "Change": not this way, but this way (the response); nothing proposed is run, and the asker gets a task to ask again. */ change?: boolean } = {}) {
  const db = await getDb();
  const [item] = await db.select().from(s.items).where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId)));
  // What was asked of the human is answered by the human. Otherwise an agent could say yes to its own approval.
  if (item?.direction === "to_human" && !ctx.actor.startsWith("human:")) throw new OpsError("Only the human answers a question that was put to them. Wait for their answer (desk_list, direction to_human).");
  // A handover's member never comes to the platform: its giver checks the answer the human brought back and closes it.
  const handover = item?.kind === "task" && item.status === "open" && item.toRole ? (await taskViews(ctx.workspaceId, [item]))[0].handover : undefined;
  // A task for one member of the team is closed by that member (or by the co-founder as a whole, or the human).
  if (item?.kind === "task" && item.toRole && ctx.roleKey && ctx.roleKey !== item.toRole && !(handover && ctx.roleKey === item.fromRole)) throw new OpsError(`This task is for the team member "${item.toRole}". Only that member, the co-founder without a role or the human closes it.`);
  if (handover && ctx.actor.startsWith("agent:")) {
    if (!handover.answered && status === "done") throw new OpsError("This handover has no answer yet: the human still has to carry it. Wait for the answer, or take it back with desk_task_cancel.");
    if (handover.answered && !opts.verdict) throw new OpsError(`Say what you made of the answer: verdict ${HANDOVER.verdicts.join(", ")} (accepted: used as it came; reworked: used after you changed it; rejected: not used).`);
  }
  if (opts.later && (status !== "declined" || item?.setupChange?.kind !== "team.add")) throw new OpsError("Later is an answer only to whether a bot joins the team.");
  if (opts.change && (status !== "declined" || item?.kind !== "approval" || !ctx.actor.startsWith("human:") || !response.trim())) throw new OpsError("A change is the human's answer to an approval, and says what should be different.");
  const answers = status === "done" && item?.form ? parseAnswers(item.form, rawAnswers ?? {}, ctx.locale) : null;
  const [row] = await db
    .update(s.items)
    .set({ status, response, answers, resolvedAt: clock(), ...(opts.later && item?.setupChange?.kind === "team.add" ? { setupChange: { ...item.setupChange, later: true } } : {}) })
    .where(and(eq(s.items.id, id), eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.status, "open")))
    .returning();
  if (!row) throw new OpsError(`Open item ${id} not found`);
  const outcome = status === "done" ? msg(ctx).itemDone(row.title) : opts.change ? msg(ctx).itemChangeWanted(row.title) : msg(ctx).itemDeclined(row.title);
  await journalWrite(ctx, "decision", outcome, { itemId: id, response: freeText(response), answers: freeText(answers), ...(opts.later ? { later: true } : {}), ...(opts.change ? { change: true } : {}) }, { type: `inbox.${row.kind}.${status}`, refs: [{ kind: "item", key: id }, ...[row.fromRole, row.toRole].filter((k): k is string => Boolean(k)).map((key) => ({ kind: "role", key }))] });
  // A change wanted: what was proposed is not run, and whoever asked gets a task to change it and ask again.
  if (opts.change) {
    const asker = row.fromRole && (await roleList(ctx.workspaceId)).some((r) => r.key === row.fromRole) ? row.fromRole : undefined;
    await itemCreate(ctx, { direction: "to_agent", kind: "task", title: msg(ctx).changeTask(row.title).slice(0, 200), body: response.trim(), refs: [{ kind: "item", key: id }], ...(asker ? { toRole: asker } : {}) });
  }
  // A worker that asked goes on once its question is answered (or declined).
  if (row.kind === "request" && row.direction === "to_agent" && row.taskId) {
    const taskId = row.taskId;
    await afterCommit(() => kickWorker(ctx.workspaceId, taskId));
  }
  // What the giver made of a handover's answer, counted per member in experience.
  if (handover?.answered && opts.verdict) await journalWrite(ctx, "decision", msg(ctx).handoverChecked(row.title, opts.verdict), { itemId: id, verdict: opts.verdict, rawItemId: handover.raw }, { type: "handover.checked", refs: [{ kind: "item", key: id }, { kind: "role", key: row.toRole! }, { kind: "raw", key: handover.raw }] });
  // When the co-founder closes one of the human's tasks, the report goes back to where the human is.
  // A task between team members is their own business while it goes well; only a refusal reaches the human.
  const toldDeclined = isTeamTask(row) && status === "declined" && ctx.actor.startsWith("agent:");
  if (toldDeclined) {
    await itemCreate({ ...ctx, actor: "system" }, { direction: "to_human", kind: "info", title: msg(ctx).teamTaskDeclined(row.toRole ?? "", row.title), body: response, refs: [{ kind: "item", key: id }] });
  }
  // A handover whose answer was not used is work the human carried for nothing: they hear of it, with the reason.
  else if (handover?.answered && opts.verdict === "rejected") {
    await itemCreate({ ...ctx, actor: "system" }, { direction: "to_human", kind: "info", title: msg(ctx).handoverRejected((await roleNamed(ctx.workspaceId, row.toRole ?? ""))?.name ?? row.toRole ?? "", row.title), body: response, refs: [{ kind: "item", key: id }] });
  }
  if (row.direction === "to_agent" && ctx.actor.startsWith("agent:") && !isTeamTask(row) && !opts.quiet) {
    const text = `*${outcome}*${response ? `\n\n${response}` : ""}`;
    // Once the closing is committed; what went out to the human's phone is in the journal, as the item's notice is.
    await afterCommit(async () => {
      if ((await notifyText(ctx.workspaceId, text, row.title, ctx.locale, whatsappPay(ctx)).catch(() => 0)) > 0) {
        await journalWrite({ ...ctx, actor: "system" }, "action", msg(ctx).waNotified(row.title), { itemId: id, text }, { type: "channel.notified", refs: [{ kind: "item", key: id }] });
      }
    });
  }
  // A proposed rule the human said yes to is set here, by the platform and in the human's name.
  // What the human approved is set in their name, and every entry it produces points back at this approval.
  const approved: Ctx = { ...ctx, because: { kind: "item", key: id }, ...(response.trim() ? { reason: response.trim() } : {}) };
  if (row.proposal && status === "done" && ctx.actor.startsWith("human:")) {
    const { control, ...rule } = row.proposal;
    const saved = await ruleSave(approved, rule);
    // Proposed to run under control: with the yes it holds at once, and the founder sees samples of what it let through.
    if (control && rule.check) await ruleControlSet(approved, saved.key, {});
  }
  if (row.planChange && status === "done" && ctx.actor.startsWith("human:")) await setMandate(approved, row.planChange);
  if (row.budgetChange && status === "done" && ctx.actor.startsWith("human:")) await projectSetBudget(approved, row.budgetChange.projectId, row.budgetChange.budget);
  if (row.roleRemoval && status === "done" && ctx.actor.startsWith("human:")) await roleRemove(approved, row.roleRemoval.key);
  if (row.setupChange && status === "done" && ctx.actor.startsWith("human:")) {
    const c = row.setupChange;
    if (c.kind === "source.remove") await sourceRemove(approved, c.id);
    else if (c.kind === "account.remove") await accountRemove(approved, c.key);
    else if (c.kind === "schedule.remove") await scheduleRemove(approved, c.id);
    else if (c.kind === "mail.link") await mailLink(approved, c.mail, c.target);
    else if (c.kind === "contact.remove") await contactRemove(approved, c.key);
    else if (c.kind === "subject.erase") await subjectErase(approved, c.key);
    else if (c.kind === "contact.merge") await contactMerge(approved, c.keep, c.drop);
    else if (c.kind === "translation.remove") await mappingRemove(approved, c.id);
    else if (c.kind === "calendar.remove") await calendarRemove(approved, c.key);
    else if (c.kind === "journey.remove") await journeyStageRemove(approved, c.key);
    else if (c.kind === "kpi.targets") await kpiTargetsSet(approved, c.targets);
    // Asked for a day, before the figures were read off the skills: a yes to one still open changes nothing.
    else if (c.kind === "agent.kpis") {}
    else if (c.kind === "mail_route.save") await mailRouteSave(approved, c.route);
    else if (c.kind === "mirror.remove") await mirrorRemove(approved, c);
    else if (c.kind === "team.add") { if (!memberNamed(await roleList(ctx.workspaceId), c.name)) await roleSave(approved, { name: c.name, description: c.description, skillKeys: [] }); }
    else if (c.kind === "blocklist.add") await blocklistSet(approved, [...(await blocklistGet(ctx.workspaceId)).map((e) => e.text), ...blockOpen(c.sealed).map((e) => e.text)]);
    else if (c.kind === "access.nudge") {
      const [tok] = await db.select({ offer: s.agentTokens.nudgeOffer }).from(s.agentTokens).where(and(eq(s.agentTokens.id, c.id), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
      if (c.signed && !tok?.offer) throw new OpsError("The secret that came with this address was replaced by a newer proposal; answer that one.");
      // A proposal without a secret takes the one the founder pasted on the desk, where the AI could not hand it over.
      await agentNudgeSet(approved, c.id, c.url, c.signed ? unseal(tok!.offer!) : opts.nudgeSecret?.trim() || undefined, c.bot);
    }
    else {
      const m = await mappingSetActive(approved, c.id, c.active);
      if (c.active) await mappingRunWaiting(ctx, m.source);
    }
  }
  if (row.contractChange && status === "done" && ctx.actor.startsWith("human:")) {
    const c = row.contractChange;
    await contractUpsert(approved, c.name, c.schema, c.rules, c.refs, c.identity);
  }
  if (row.mapping && status === "done" && ctx.actor.startsWith("human:")) {
    // A proposal for deliveries that already have a translation replaces it; two for the same kind would
    // leave the older one in charge.
    const existing = (await mappingList(ctx.workspaceId, row.mapping.source)).find((m) => m.contract === row.mapping!.contract && same(m.match ?? {}, row.mapping!.match ?? {}));
    await mappingSave(approved, { ...row.mapping, id: existing?.id, active: true });
    await mappingRunWaiting(ctx, row.mapping.source);
  }
  // A proposed nudge secret is not kept once the proposal is answered, whatever the answer.
  if (row.setupChange?.kind === "access.nudge") await db.update(s.agentTokens).set({ nudgeOffer: null }).where(and(eq(s.agentTokens.id, row.setupChange.id), eq(s.agentTokens.workspaceId, ctx.workspaceId)));
  // The yes to an AI's own wake-up address knocks there once at once, as a test: nothing waits to be answered, so the
  // knock asks only for a sign of life, and whether it got through is journalled like any nudge.
  const woken = row.setupChange?.kind === "access.nudge" && status === "done" && ctx.actor.startsWith("human:") ? row.setupChange.id : null;
  if (woken) await nudgeAfterCommit(ctx, (await nudgeTargets(ctx.workspaceId, {})).filter((t) => t.id === woken), "test", null, { force: true });
  // The human answered what an AI asked: that AI is nudged, so it goes on now and not at its next round.
  else if (row.direction === "to_human" && ctx.actor.startsWith("human:") && row.createdBy.startsWith("agent:")) await nudgeAfterCommit(ctx, await nudgeTargets(ctx.workspaceId, { actor: row.createdBy }), "desk.answer", row);
  return row;
});
