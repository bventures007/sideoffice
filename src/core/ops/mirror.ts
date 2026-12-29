import { toCsv, parseCsv } from "../documents";
import { getDb, schema as s } from "@/db";
import { and, eq, sql, desc, asc, inArray, isNull, gte } from "drizzle-orm";
import { appUrl } from "../channels";
import { type Recurrence } from "../schedule";
import { type DocKind } from "../knowledge-templates";
import { type Trigger } from "../triggers";
import { SKILL_TEMPLATES } from "../skill-templates";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { alongsideLead, cofounderPrimary, cofounderSwitch, getWorkspace, listAgentTokens, revokeAgentToken } from "./workspace";
import { WAKE, accessReach, nudgeAfterCommit, nudgeTargets, reachWoken, wakeState } from "./nudge";
import { clock } from "./operator";
import { freeText, journalQuery, journalWrite, withRefs } from "./journal";
import { kpiRecord, kpiUpsert } from "./kpis";
import { KPI_UNMEASURED_HOW, deskPlumbing, kpiResolve, kpisUnmeasured, skillKpisAdd } from "./pulse";
import { itemCreate, itemList } from "./desk";
import { taskCancel, taskGive } from "./tasks";
import { docWrite } from "./briefing";
import { runsUnfinished, scheduleList, scheduleRemove, scheduleSave, scheduleSetActive, scheduleTwinOf, takenOverView } from "./timetable";
import { agentKey, reportStepGaps } from "./work-reports";
import { projectSave } from "./projects";
import { itemGet } from "./mail";
import { documentCreate, documentEdit } from "./files";
import { botsLeftOut, memberConnectorName, roleEdit, roleList, roleRemove, roleSave, skillSave, skillSetActive } from "./skills";
import { accountSave } from "./accounts";
import { contactResolve, contactSave } from "./contacts";
import { roomCreate } from "./rooms";

// ---------- Mirror check: what lives in the founder's AI, held against what is kept here ----------

/** What a mirrored piece is where it lives. */
export const MIRROR_KINDS = ["routine", "bot", "group", "task", "procedure", "connector", "memory", "project", "page", "file", "contact", "kpi", "other"] as const;
export type MirrorKind = (typeof MIRROR_KINDS)[number];
/** Where a piece of the founder's AI shows in the inventory: the area of the navigation it becomes part of here. */
export const MIRROR_AREAS = ["team", "rooms", "schedule", "desk", "skills", "brain", "accounts", "projects", "documents", "files", "contacts", "kpis", "other"] as const;
export type MirrorArea = (typeof MIRROR_AREAS)[number];
const MIRROR_AREA: Record<MirrorKind, MirrorArea> = { bot: "team", group: "rooms", routine: "schedule", task: "desk", procedure: "skills", memory: "brain", connector: "accounts", project: "projects", page: "documents", file: "files", contact: "contacts", kpi: "kpis", other: "other" };
/** What it became here. Those with text (schedule, skill, knowledge, document) are compared word for word; the rest only for being there. */
export const MIRROR_TARGETS = ["schedule", "skill", "knowledge", "document", "role", "account", "file", "kpi", "task", "project", "room", "contact", "contract"] as const;
export type MirrorTarget = (typeof MIRROR_TARGETS)[number];
export const MIRROR_STATES = ["in_step", "differs", "missing_here", "present", "gone_there", "truncated", "maybe_truncated", "text_missing", "cut_at_source", "moved", "ignored"] as const;
/** Kept out of the office on purpose by the founder (`mirrorIgnore`): never imported, compared or counted again until taken back. */
const IGNORED = "ignored";
/**
 * A state that leaves the mirror open: not the same, not here, only a cut text was delivered (`truncated`), or a text
 * of exactly a round length that may be cut (`maybe_truncated`, settled by the whole text or by `cut: false`), or a
 * routine or procedure whose prompt could not be read there (`text_missing`). Not open: `cut_at_source`, a text the
 * place itself only ever gives cut (a preview field, a tool that shows the first characters), taken as it is.
 */
/**
 * Taken over: in step, there without a text to compare, as whole as its source ever gives it, or moved: it lives in
 * the office now (`mirrorMove`), and the place it came from is left behind with a note, never compared again.
 */
const mirrorTaken = (st: string) => st === "in_step" || st === "present" || st === "cut_at_source" || st === "moved";
const mirrorOpen = (st: string) => st === "differs" || st === "missing_here" || st === "truncated" || st === "maybe_truncated" || st === "text_missing";
/**
 * Whether a delivered text looks cut where it was read: surely ("cut": it ends in an ellipsis or a cut mark), or
 * perhaps ("round": it has exactly a round length an app cuts at, 500, 1000, 1024 …, and may also just end there).
 * Such a text may match here and still not be the whole one.
 */
export function mirrorLooksCut(text: string): "cut" | "round" | null {
  const t = text.trimEnd();
  if (/(…|\.\.\.|\[(truncated|cut|gekürzt)\]|\(truncated\))$/i.test(t)) return "cut";
  const n = text.length;
  return n >= 200 && (n % 500 === 0 || [256, 512, 1024, 2048, 4096, 8192].includes(n)) ? "round" : null;
}
export type MirrorState = (typeof MIRROR_STATES)[number];
/** Ceilings of one check: pieces, characters of one text, characters of all texts together, pieces per AI. */
export const MIRROR_CHECK = { items: 200, textChars: 40_000, totalChars: 600_000, perPlace: 1000 };

export type MirrorItemInput = { kind: string; name: string; link?: string; text?: string; target?: { kind: string; key: string }; /** true: only part of it could be read there; false: the text really ends there. */ cut?: boolean; /** Its id where it lives (from import_batch), so it is found again under another name. */ externalId?: string; /** Its text is what it is (a routine's prompt) and could not be read there: open as text_missing. */ textMissing?: boolean; /** The place itself gives this text only cut, never longer: taken as it is (cut_at_source), not open. */ truncatedAtSource?: boolean };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const oneLine = (t: string) => t.normalize("NFC").replace(/\s+/g, " ").trim();

/**
 * The text both sides are compared by: line ends and trailing blanks evened out, the "Lives in:" line the agent
 * puts on top of what it mirrors left off, and blank lines at either end. Nothing else is forgiven, because the
 * mirror is word for word.
 */
export function mirrorNormal(text: string) {
  const lines = text.normalize("NFC").replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t ]+$/, ""));
  while (lines.length && (!lines[0].trim() || /^\s*lives in:/i.test(lines[0]))) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.join("\n");
}

/** A table's text in one shape whoever wrote it: CSV read in and written out again. */
const mirrorTable = (csv: string) => { try { return toCsv(parseCsv(csv)); } catch { return csv; } };

/** The first line where the two texts part, both cut short, so the agent sees where to put it right. */
function mirrorFirstDifference(there: string, here: string) {
  const a = there.split("\n"), b = here.split("\n");
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return { line: i + 1, there: (a[i] ?? "(ends)").slice(0, 200), here: (b[i] ?? "(ends)").slice(0, 200) };
  }
  return null;
}

/** What is kept here for a target: whether it exists, and its text where it has one to compare. */
async function mirrorLocal(workspaceId: string, target: MirrorTarget, key: string): Promise<{ exists: boolean; text?: string; table?: boolean }> {
  const db = await getDb();
  const byId = UUID_RE.test(key);
  switch (target) {
    case "schedule": {
      if (!byId) return { exists: false };
      const [r] = await db.select({ text: s.schedules.instructions }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.id, key)));
      return r ? { exists: true, text: r.text } : { exists: false };
    }
    case "skill": {
      const [r] = await db.select({ text: s.skills.body }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.key, key)));
      return r ? { exists: true, text: r.text } : { exists: false };
    }
    case "knowledge": {
      if (!byId) return { exists: false };
      const [r] = await db.select({ text: s.docs.body }).from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.id, key)));
      return r ? { exists: true, text: r.text } : { exists: false };
    }
    case "document": {
      if (!byId) return { exists: false };
      const [r] = await db.select({ kind: s.documents.kind, body: s.documents.body, table: s.documents.table }).from(s.documents).where(and(eq(s.documents.workspaceId, workspaceId), eq(s.documents.id, key)));
      if (!r) return { exists: false };
      return r.kind === "table" ? { exists: true, table: true, text: r.table ? toCsv(r.table) : "" } : { exists: true, text: r.body };
    }
    case "role": {
      const [r] = await db.select({ id: s.roles.id }).from(s.roles).where(and(eq(s.roles.workspaceId, workspaceId), eq(s.roles.key, key)));
      return { exists: Boolean(r) };
    }
    case "account": {
      const [r] = await db.select({ id: s.accounts.id }).from(s.accounts).where(and(eq(s.accounts.workspaceId, workspaceId), eq(s.accounts.key, key)));
      return { exists: Boolean(r) };
    }
    case "file": {
      if (!byId) return { exists: false };
      const [r] = await db.select({ id: s.files.id }).from(s.files).where(and(eq(s.files.workspaceId, workspaceId), eq(s.files.id, key)));
      return { exists: Boolean(r) };
    }
    case "kpi": {
      const [r] = await db.select({ id: s.kpis.id }).from(s.kpis).where(and(eq(s.kpis.workspaceId, workspaceId), eq(s.kpis.key, key)));
      return { exists: Boolean(r) };
    }
    case "task": {
      // A task is compared for being there: its state moves on here as the work goes, its words stay the giver's.
      if (!byId) return { exists: false };
      const [r] = await db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, workspaceId), eq(s.items.id, key), eq(s.items.kind, "task")));
      return { exists: Boolean(r) };
    }
    case "project": {
      if (!byId) return { exists: false };
      const [r] = await db.select({ id: s.projects.id }).from(s.projects).where(and(eq(s.projects.workspaceId, workspaceId), eq(s.projects.id, key)));
      return { exists: Boolean(r) };
    }
    case "room": {
      if (!byId) return { exists: false };
      const [r] = await db.select({ id: s.rooms.id }).from(s.rooms).where(and(eq(s.rooms.workspaceId, workspaceId), eq(s.rooms.id, key)));
      return { exists: Boolean(r) };
    }
    case "contact":
      return { exists: Boolean(await contactResolve(workspaceId, key)) };
    case "contract": {
      const [r] = await db.select({ id: s.contracts.id }).from(s.contracts).where(and(eq(s.contracts.workspaceId, workspaceId), eq(s.contracts.name, key)));
      return { exists: Boolean(r) };
    }
  }
}

/** The ref kind a target is found by in the journal. */
const MIRROR_REF: Record<MirrorTarget, string> = { schedule: "schedule", skill: "skill", knowledge: "doc", document: "document", role: "role", account: "account", file: "file", kpi: "kpi", task: "item", project: "project", room: "room", contact: "contact", contract: "contract" };

/**
 * Holds what lives in the founder's AI (or another tool) against what was mirrored here. The agent delivers each
 * piece as it is there, with its full text where it has one, and names what it became here; the platform hashes
 * both sides itself (an AI cannot be trusted to compute a checksum) and says per piece: in step, differs (with the
 * first line where they part), missing here, present (nothing to compare), and with `complete`, which pieces it
 * knew from earlier checks are no longer named there. `totals` is how many of each kind the agent counted there,
 * so pieces it counted and did not deliver show. One journal entry per check (`mirror.checked`), with every
 * piece's hashes and its state before; the texts are not kept, only their hashes.
 */
export const mirrorCheck = act(async function mirrorCheck(ctx: Ctx, input: { livesIn: string; items: MirrorItemInput[]; complete?: boolean; totals?: Record<string, number>; drop?: { kind: string; name: string }[] }) {
  const livesIn = oneLine(input.livesIn ?? "").slice(0, 60);
  if (!livesIn) throw new OpsError("Say where the pieces live (livesIn), e.g. \"Grok\".");
  const items = input.items ?? [];
  const drop = (input.drop ?? []).map((d) => ({ kind: String(d.kind ?? "").trim().toLowerCase(), name: oneLine(d.name ?? "") }));
  if (!items.length && !input.complete && !drop.length) throw new OpsError("Deliver at least one piece (items), or say complete: true for a place that holds nothing any more.");
  if (items.length > MIRROR_CHECK.items) throw new OpsError(`At most ${MIRROR_CHECK.items} pieces in one check; check the rest in a second call (without complete, or with complete only in the last one, carrying every piece).`);
  let total = 0;
  const pieces = items.map((it, i) => {
    const kind = String(it.kind ?? "").trim().toLowerCase();
    if (!(MIRROR_KINDS as readonly string[]).includes(kind)) throw new OpsError(`Piece ${i + 1}: kind is one of ${MIRROR_KINDS.join(", ")}.`);
    const name = oneLine(it.name ?? "").slice(0, 200);
    if (!name) throw new OpsError(`Piece ${i + 1}: give its name there.`);
    const link = (it.link ?? "").trim().slice(0, 500);
    if (link && !/^https?:\/\/\S+$/i.test(link)) throw new OpsError(`Piece ${i + 1} (${name}): a link starts with https://`);
    if (it.text !== undefined && it.text.length > MIRROR_CHECK.textChars) throw new OpsError(`Piece ${i + 1} (${name}): at most ${MIRROR_CHECK.textChars} characters of text; check it alone or file the rest as a file.`);
    total += it.text?.length ?? 0;
    let target: { kind: MirrorTarget; key: string } | null = null;
    if (it.target) {
      const tk = String(it.target.kind ?? "").trim().toLowerCase();
      if (!(MIRROR_TARGETS as readonly string[]).includes(tk)) throw new OpsError(`Piece ${i + 1} (${name}): target.kind is one of ${MIRROR_TARGETS.join(", ")}.`);
      const key = String(it.target.key ?? "").trim();
      if (!key) throw new OpsError(`Piece ${i + 1} (${name}): target.key is the id or key of what it became here.`);
      target = { kind: tk as MirrorTarget, key };
    }
    return { kind: kind as MirrorKind, name, link, text: it.text, target, cut: it.cut, textMissing: Boolean(it.textMissing && !it.text?.trim()), atSource: Boolean(it.truncatedAtSource), externalId: it.externalId ? String(it.externalId).trim().slice(0, 200) || null : null };
  });
  if (total > MIRROR_CHECK.totalChars) throw new OpsError(`At most ${MIRROR_CHECK.totalChars} characters of text in one check; split it into several calls.`);
  const id = (p: { kind: string; name: string }) => `${p.kind}\u0000${p.name.toLowerCase()}`;
  if (new Set(pieces.map(id)).size !== pieces.length) throw new OpsError("A piece is named twice; each piece of one kind needs its own name.");
  if (input.totals) for (const [k, n] of Object.entries(input.totals)) {
    if (!(MIRROR_KINDS as readonly string[]).includes(k)) throw new OpsError(`totals: ${k} is no kind; kinds are ${MIRROR_KINDS.join(", ")}.`);
    if (!Number.isInteger(n) || n < 0) throw new OpsError(`totals: ${k} is a whole number of pieces counted there.`);
  }

  const db = await getDb();
  const known = await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), sql`lower(${s.mirrors.livesIn}) = ${livesIn.toLowerCase()}`)).limit(MIRROR_CHECK.perPlace + 1);
  // The place keeps the spelling it was first checked under.
  const place = known[0]?.livesIn ?? livesIn;
  const byId = new Map(known.map((r) => [id(r), r]));
  const named0 = new Set(pieces.map(id));
  if (known.length + pieces.filter((p) => !byId.has(id(p))).length > MIRROR_CHECK.perPlace) throw new OpsError(`At most ${MIRROR_CHECK.perPlace} pieces are kept per place.`);
  const now = clock();
  type Checked = { kind: string; name: string; externalId?: string; target: { kind: MirrorTarget; key: string } | null; state: MirrorState; sourceHash: string | null; localHash: string | null; firstDifference?: { line: number; there: string; here: string }; before: { state: string; sourceHash: string | null; localHash: string | null; target: string | null; targetKey: string | null } | null };
  const results: Checked[] = [];
  const touched = new Set<string>();
  for (const p of pieces) {
    const was = (p.externalId ? known.find((r) => r.kind === p.kind && r.externalId === p.externalId) : undefined) ?? byId.get(id(p));
    if (was && byId.get(id(p)) && byId.get(id(p))!.id !== was.id) throw new OpsError(`Piece ${p.name}: another piece of this kind there already has this name.`);
    // Moved here for good: what is there now is the copy left behind, never held against the office again.
    if (was?.state === "moved" || was?.state === IGNORED) {
      touched.add(was.id);
      results.push({ kind: p.kind, name: was.name, target: was.target ? { kind: was.target as MirrorTarget, key: was.targetKey! } : null, state: was.state as MirrorState, sourceHash: was.sourceHash, localHash: was.localHash, before: { state: was.state, sourceHash: was.sourceHash, localHash: was.localHash, target: was.target, targetKey: was.targetKey } });
      continue;
    }
    // Named before and not now: what it became here stays what it was.
    const target = p.target ?? (was?.target ? { kind: was.target as MirrorTarget, key: was.targetKey! } : null);
    let state: MirrorState, sourceHash: string | null = null, localHash: string | null = null, firstDifference: ReturnType<typeof mirrorFirstDifference> = null;
    const local = target ? await mirrorLocal(ctx.workspaceId, target.kind, target.key) : { exists: false };
    if (p.textMissing) state = "text_missing";
    else if (!target || !local.exists) state = "missing_here";
    else if (p.text === undefined || local.text === undefined) state = "present";
    else {
      const there = mirrorNormal(local.table ? mirrorTable(p.text) : p.text);
      const here = mirrorNormal(local.text);
      sourceHash = hash(there);
      localHash = hash(here);
      state = sourceHash === localHash ? "in_step" : "differs";
      if (state === "differs") firstDifference = mirrorFirstDifference(there, here);
    }
    // Delivered cut (said so, or looking so): the same here proves nothing, the whole text is still to come.
    if ((state === "in_step" || state === "present") && p.text !== undefined && p.cut !== false) {
      const sign = p.cut ? "cut" : mirrorLooksCut(p.text);
      if (sign) state = p.atSource ? "cut_at_source" : sign === "cut" ? "truncated" : "maybe_truncated";
    }
    if (was) touched.add(was.id);
    const values = { ...(p.externalId ? { externalId: p.externalId, name: p.name } : {}), link: p.link || was?.link || "", target: target?.kind ?? null, targetKey: target?.key ?? null, sourceHash, localHash, state, difference: firstDifference ?? null, checkedAt: now, updatedAt: now };
    if (was) await db.update(s.mirrors).set(values).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.id, was.id)));
    else await db.insert(s.mirrors).values({ ...values, workspaceId: ctx.workspaceId, livesIn: place, kind: p.kind, name: p.name });
    results.push({ kind: p.kind, name: p.externalId ? p.name : was?.name ?? p.name, ...(p.externalId ? { externalId: p.externalId } : {}), target, state, sourceHash, localHash, ...(firstDifference ? { firstDifference } : {}), before: was ? { state: was.state, sourceHash: was.sourceHash, localHash: was.localHash, target: was.target, targetKey: was.targetKey } : null });
  }
  // Pieces settled for good (removed there and dealt with here) leave the mirror; the entry keeps what they were.
  if (drop.some((d) => named0.has(id(d)))) throw new OpsError("A piece cannot be delivered and dropped in the same check.");
  const dropped = drop.map((d) => byId.get(id(d))).filter((r): r is NonNullable<typeof r> => Boolean(r));
  if (dropped.length !== drop.length) throw new OpsError(`Only pieces known from earlier checks can be dropped (mirror_list): ${drop.filter((d) => !byId.has(id(d))).map((d) => d.name).join(", ")}.`);
  for (const r of dropped) await db.delete(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.id, r.id)));
  // A complete list: what was known from earlier checks and is not named now is gone there.
  const named = new Set([...pieces.map(id), ...drop.map(id)]);
  // While a new account is set up, a piece not there yet is still to be made, not gone: it stays as it was.
  const toRebuild = input.complete ? await rebuildOpen(ctx.workspaceId, place) : null;
  const unnamed = input.complete ? known.filter((r) => !touched.has(r.id) && !named.has(id(r)) && r.state !== "gone_there" && r.state !== "moved" && r.state !== IGNORED) : [];
  const notYet = unnamed.filter((r) => toRebuild?.has(id(r)));
  const gone = unnamed.filter((r) => !toRebuild?.has(id(r)));
  for (const r of gone) await db.update(s.mirrors).set({ state: "gone_there", checkedAt: now, updatedAt: now }).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.id, r.id)));
  const goneThere = gone.map((r) => ({ kind: r.kind, name: r.name, target: r.target ? { kind: r.target, key: r.targetKey } : null, before: { state: r.state } }));

  const counts = Object.fromEntries(MIRROR_STATES.map((st) => [st, results.filter((r) => r.state === st).length + (st === "gone_there" ? gone.length : 0)])) as Record<MirrorState, number>;
  // Counted there and not delivered: the pieces the check could not see.
  // Pieces delivered in earlier checks count too, so a move in batches is not told it missed what it sent before.
  const gotKeys = new Set([...known.filter((r) => r.state !== "gone_there" && !drop.some((d) => id(d) === id(r))).map(id), ...pieces.map(id)]);
  const uncounted = Object.fromEntries(Object.entries(input.totals ?? {}).map(([k, n]) => [k, n - [...gotKeys].filter((x) => x.startsWith(`${k}\u0000`)).length]).filter(([, d]) => (d as number) > 0)) as Record<string, number>;
  const off: { target: { kind: string; key: string | null } | null }[] = [...results.filter((r) => mirrorOpen(r.state)), ...goneThere];
  await journalWrite(ctx, "observation", msg(ctx).mirrorChecked(place, pieces.length, counts.in_step, counts.differs + counts.missing_here + counts.gone_there + counts.truncated + counts.maybe_truncated + counts.text_missing), {
    livesIn: place, complete: Boolean(input.complete), totals: input.totals ?? null, counts, uncounted,
    items: results.map((r) => ({ kind: r.kind, name: r.name, ...(r.externalId ? { externalId: r.externalId } : {}), target: r.target, state: r.state, sourceHash: r.sourceHash, localHash: r.localHash, before: r.before })), goneThere,
    dropped: dropped.map((r) => ({ kind: r.kind, name: r.name, target: r.target ? { kind: r.target, key: r.targetKey } : null, before: { state: r.state, sourceHash: r.sourceHash, localHash: r.localHash } })),
  }, {
    type: "mirror.checked",
    refs: [{ kind: "mirror", key: place.toLowerCase() }, ...off.filter((r) => r.target).map((r) => ({ kind: MIRROR_REF[r.target!.kind as MirrorTarget], key: r.target!.key! }))],
  });
  // A routine whose wording there does not report its runs here: said now, with the line, while the AI has it open.
  const reportStep = await reportStepGaps(ctx.workspaceId, pieces.flatMap((p) => (p.target?.kind === "schedule" && p.text !== undefined ? [{ name: p.name, text: p.text, scheduleId: p.target.key }] : [])));
  const next = [
    ...(reportStep.length ? [`${reportStep.length} ${reportStep.length === 1 ? "routine does" : "routines do"} not report ${reportStep.length === 1 ? "its" : "their"} runs here (reportStepMissing), so every run counts as missed here: append the line given (addLine) word for word as the last step of each where it lives, put the new wording in here with mirror_reconcile, and check again; a long list comes ten at a time.`] : []),
    ...(counts.differs ? ["Bring each piece that differs in line with how it is there, word for word (the first line where they part is given), then check it again."] : []),
    ...(counts.truncated ? [`${counts.truncated} ${counts.truncated === 1 ? "piece was" : "pieces were"} delivered cut (truncated: you said so, or it ends in an ellipsis or a cut mark), so being the same here proves nothing: read each whole where it lives (open it on its own, page through it) and deliver and save its full text, then check it again. Name what stays cut to the founder.`] : []),
    ...(counts.maybe_truncated ? [`${counts.maybe_truncated} ${counts.maybe_truncated === 1 ? "piece has" : "pieces have"} exactly a round length (such as 500 or 1024 characters), where apps cut texts (maybe_truncated): look whether it goes on there; deliver the whole text, or check it again with cut: false if it really ends there.`] : []),
    ...(counts.text_missing ? [`${counts.text_missing} ${counts.text_missing === 1 ? "routine or procedure has" : "routines or procedures have"} no prompt you could read (text_missing), so no skill was made of ${counts.text_missing === 1 ? "it" : "them"} (a routine sent with its recurrence has its timetable entry, marked prompt missing): open each where it lives and send its prompt word for word; if you cannot reach it, tell the founder which and ask them to paste it.`] : []),
    ...(counts.missing_here ? ["Put each piece missing here in word for word, beginning with where it lives, then check it again with its target."] : []),
    ...(gone.length ? ["Pieces no longer named there: if they were removed there, remove them here or propose that, and once that is settled (or the founder keeps them here on purpose) take them out of the mirror with drop; if you only left them out, check them again."] : []),
    ...(Object.keys(uncounted).length ? ["You counted more pieces there than you delivered: deliver the rest."] : []),
    ...(notYet.length ? [`${notYet.length} ${notYet.length === 1 ? "piece is" : "pieces are"} not set up in the new account yet (notYetRebuilt), so ${notYet.length === 1 ? "it was" : "they were"} kept, not counted gone: set ${notYet.length === 1 ? "it" : "them"} up with mirror_rebuild and check ${notYet.length === 1 ? "it" : "them"} in.`] : []),
  ];
  return {
    livesIn: place, checked: pieces.length, counts, ...(reportStep.length ? { reportStepMissing: reportStep.slice(0, 10), ...(reportStep.length > 10 ? { reportStepMore: reportStep.length - 10 } : {}) } : {}), ...(dropped.length ? { dropped: dropped.map((r) => ({ kind: r.kind, name: r.name })) } : {}), ...(Object.keys(uncounted).length ? { uncounted } : {}),
    items: results.map((r) => ({ kind: r.kind, name: r.name, target: r.target, state: r.state, ...(r.firstDifference ? { firstDifference: r.firstDifference } : {}) })),
    ...(goneThere.length ? { goneThere: goneThere.map((r) => ({ kind: r.kind, name: r.name, target: r.target })) } : {}),
    ...(notYet.length ? { notYetRebuilt: notYet.map((r) => ({ kind: r.kind, name: r.name })) } : {}),
    next: next.length ? next : ["In step. Nothing to do."],
  };
});

/** Where a target is seen in the office, for the note left where it came from. */
function mirrorTargetHref(target: MirrorTarget, key: string) {
  const q = encodeURIComponent(key);
  const path: Partial<Record<MirrorTarget, string>> = { document: `/documents?d=${q}`, knowledge: `/brain?doc=${q}`, skill: `/skills?s=${q}`, contract: `/contracts?c=${q}`, contact: `/contacts?c=${q}`, project: `/projects`, schedule: `/schedule`, file: `/files`, kpi: `/kpis`, role: `/team`, account: `/accounts`, task: `/tasks`, room: `/rooms?r=${q}` };
  return path[target] ? `${appUrl()}${path[target]}` : "";
}

/**
 * The move mark: a piece lives in the office from now on (a Notion page that became a document, a database that
 * became a kind of data). Only a piece already mirrored and made here can move. From then on `importBatch` refuses
 * it, `mirrorCheck` leaves it as it is, `reconcile` proposes nothing when it is deleted there, and the briefing names
 * it under `movedHere`, so every AI changes it here and never there. The answer carries a fixed note to put where it
 * came from. `back` undoes it: the place is where it lives again, and the next check compares it as before.
 * One journal entry, `mirror.moved` or `mirror.moved_back`, with the state before.
 */
export const mirrorMove = act(async function mirrorMove(ctx: Ctx, input: { livesIn: string; kind: string; name: string; back?: boolean }) {
  const livesIn = oneLine(input.livesIn ?? "").slice(0, 60);
  const kind = String(input.kind ?? "").trim().toLowerCase();
  const name = oneLine(input.name ?? "").slice(0, 200);
  if (!livesIn || !name) throw new OpsError("Say where it lived (livesIn) and its name there (name), as in mirror_list.");
  const db = await getDb();
  const [row] = await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), sql`lower(${s.mirrors.livesIn}) = ${livesIn.toLowerCase()}`, eq(s.mirrors.kind, kind), sql`lower(${s.mirrors.name}) = ${name.toLowerCase()}`)).limit(1);
  if (!row) throw new OpsError(`No ${kind || "piece"} "${name}" from ${livesIn} is known here (mirror_list). Put it in first with import_batch or mirror_check, with what it became here as its target.`);
  const target = row.target && row.targetKey ? { kind: row.target as MirrorTarget, key: row.targetKey } : null;
  const m = msg(ctx);
  const now = clock();
  const refs = [{ kind: "mirror", key: row.livesIn.toLowerCase() }, ...(target ? [{ kind: MIRROR_REF[target.kind], key: target.key }] : [])];
  if (input.back) {
    if (row.state !== "moved") throw new OpsError(`"${row.name}" has not moved into the office; it still lives in ${row.livesIn}.`);
    await db.update(s.mirrors).set({ state: "present", updatedAt: now }).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.id, row.id)));
    await journalWrite(ctx, "action", m.mirrorMovedBack(row.name, row.livesIn), { livesIn: row.livesIn, kind: row.kind, name: row.name, target, before: { state: row.state } }, { type: "mirror.moved_back", refs });
    return { livesIn: row.livesIn, kind: row.kind, name: row.name, target, state: "present" as const, next: [`It lives in ${row.livesIn} again: check it with mirror_check so both sides are compared.`] };
  }
  if (!target || !(await mirrorLocal(ctx.workspaceId, target.kind, target.key)).exists) throw new OpsError(`"${row.name}" has not been made here yet: put it in with import_batch (or save it and name it as the target in mirror_check) before it moves.`);
  if (row.state === "moved") return { livesIn: row.livesIn, kind: row.kind, name: row.name, target, state: "moved" as const, since: row.updatedAt, unchanged: true, notice: m.movedNotice(row.updatedAt.toISOString().slice(0, 10), mirrorTargetHref(target.kind, target.key)) };
  if (mirrorOpen(row.state)) throw new OpsError(`"${row.name}" is not taken over word for word yet (${row.state}): bring it in line and check it again (mirror_check) before it moves, so nothing is lost on the way.`);
  await db.update(s.mirrors).set({ state: "moved", updatedAt: now }).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.id, row.id)));
  await journalWrite(ctx, "action", m.mirrorMoved(row.name, row.livesIn), { livesIn: row.livesIn, kind: row.kind, name: row.name, link: row.link || null, target, before: { state: row.state, sourceHash: row.sourceHash, localHash: row.localHash } }, { type: "mirror.moved", refs });
  const notice = m.movedNotice(now.toISOString().slice(0, 10), mirrorTargetHref(target.kind, target.key));
  return {
    livesIn: row.livesIn, kind: row.kind, name: row.name, target, state: "moved" as const, since: now, notice,
    next: [
      `Put this note at the top of it in ${row.livesIn}${row.link ? ` (${row.link})` : ""}, word for word, and change nothing else there: "${notice}" Where you cannot write there, ask the founder to paste it.`,
      "From now on it is changed here only; import_batch refuses it and mirror_check leaves it as it is.",
    ],
  };
});

/** What lives in the office now, moved from elsewhere: the piece, where it came from and what it is here. */
export async function mirrorsMoved(workspaceId: string, limit = 50) {
  const db = await getDb();
  const rows = await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, workspaceId), eq(s.mirrors.state, "moved"))).orderBy(desc(s.mirrors.updatedAt)).limit(limit);
  return rows.map((r) => ({ from: r.livesIn, kind: r.kind, name: r.name, link: r.link || null, target: r.target ? { kind: r.target, key: r.targetKey } : null, since: r.updatedAt }));
}

/** What is known of the mirror, per place: every piece with its state at the last check and how long ago that was. */
export async function mirrorList(workspaceId: string, livesIn?: string, now = new Date()) {
  const db = await getDb();
  const rows = await db.select().from(s.mirrors)
    .where(and(eq(s.mirrors.workspaceId, workspaceId), ...(livesIn?.trim() ? [sql`lower(${s.mirrors.livesIn}) = ${oneLine(livesIn).toLowerCase()}`] : [])))
    .orderBy(asc(s.mirrors.livesIn), asc(s.mirrors.kind), asc(s.mirrors.name)).limit(MIRROR_CHECK.perPlace * 5);
  const places = [...new Set(rows.map((r) => r.livesIn))];
  return places.map((place) => {
    const mine = rows.filter((r) => r.livesIn === place);
    const last = mine.reduce((m, r) => Math.max(m, r.checkedAt.getTime()), 0);
    return {
      livesIn: place,
      lastCheckedAt: last ? new Date(last) : null,
      counts: Object.fromEntries(MIRROR_STATES.map((st) => [st, mine.filter((r) => r.state === st).length])) as Record<MirrorState, number>,
      pieces: mine.map((r) => ({ kind: r.kind, name: r.name, link: r.link, target: r.target ? { kind: r.target, key: r.targetKey } : null, state: r.state as MirrorState, checkedAt: r.checkedAt, daysSinceCheck: Math.floor((now.getTime() - r.checkedAt.getTime()) / 86400_000) })),
    };
  });
}

/**
 * The latest complete check of the mirror (`mirror.checked` with `complete`), opened, or null. One entry by the
 * type index and the plain flag, never the last checks read whole: each holds every piece with its checksums.
 */
export async function mirrorCompleteCheck(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select().from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.type, "mirror.checked"), sql`(${s.journal.details}->>'complete')::boolean is true`))
    .orderBy(desc(s.journal.at), desc(s.journal.id))
    .limit(1);
  return (await withRefs(workspaceId, rows))[0] ?? null;
}

/**
 * The inventory while moving over: every piece of the mirror (bar those gone there) by the area of the navigation
 * it becomes part of, with its state at its last check, and how many of each the latest complete check counted
 * there (`totals`). Listed first and taken over after, it fills in as the agent goes, so the founder sees at once
 * what was found, what is in step and where something is missing. It counts and never judges.
 */
export async function mirrorInventory(workspaceId: string, now = new Date()) {
  const [places, complete] = await Promise.all([mirrorList(workspaceId, undefined, now), mirrorCompleteCheck(workspaceId)]);
  const pieces = places.flatMap((p) => p.pieces.filter((x) => x.state !== "gone_there" && x.state !== IGNORED).map((x) => ({ livesIn: p.livesIn, kind: x.kind as MirrorKind, name: x.name, link: x.link, state: x.state, checkedAt: x.checkedAt })));
  const totals = (complete?.details as { totals?: Record<string, number> | null } | undefined)?.totals ?? null;
  const open = (st: MirrorState) => mirrorOpen(st);
  const areas = MIRROR_AREAS.map((area) => {
    const kinds = MIRROR_KINDS.filter((k) => MIRROR_AREA[k] === area);
    const mine = pieces.filter((x) => kinds.includes(x.kind));
    const counted = totals ? kinds.reduce((n, k) => n + (totals[k] ?? 0), 0) : null;
    const n = (st: MirrorState) => mine.filter((x) => x.state === st).length;
    return { area, pieces: mine, counted, notListed: counted === null ? 0 : Math.max(0, counted - mine.length), inStep: n("in_step"), open: mine.filter((x) => open(x.state)).length, present: n("present"), cutAtSource: n("cut_at_source"), withOthers: n("text_missing"), off: mine.filter((x) => open(x.state) && x.state !== "text_missing").length };
  });
  return {
    listedAt: complete?.at ?? null,
    listed: pieces.length,
    inStep: pieces.filter((x) => x.state === "in_step").length,
    // A piece whose text cannot be delivered (a bot, a connector, a file) is there but never word for word: taken over all the same.
    present: pieces.filter((x) => x.state === "present").length,
    taken: pieces.filter((x) => mirrorTaken(x.state)).length,
    open: pieces.filter((x) => open(x.state)).length,
    notListed: areas.reduce((n, a) => n + a.notListed, 0),
    areas,
  };
}

/**
 * The further bots of an installation and how far each is taken over. One sync agent per installation takes everything
 * over; what only another bot knows (the wording of its routines, `text_missing`) it asks that teammate for and puts in
 * itself with `member`. Per bot: how many of its routines came word for word, how many still wait on it, whether it
 * connected through its own member's address (`/api/mcp/<key>`, only for a bot in another installation or on another
 * platform) and when it last reported. A bot is a member mirrored from a piece of kind `bot` (by its name); a routine is its own
 * when its timetable entry or its skill belongs to that member. A piece waiting for a bot is "waiting on bot X", never
 * open work of the AI that put it in. Read off what is there, never stored.
 */
export async function botOnboarding(workspaceId: string, since?: Date) {
  const db = await getDb();
  const [roles, pieces, tokens] = await Promise.all([
    roleList(workspaceId),
    db.select({ kind: s.mirrors.kind, name: s.mirrors.name, livesIn: s.mirrors.livesIn, state: s.mirrors.state, target: s.mirrors.target, targetKey: s.mirrors.targetKey }).from(s.mirrors)
      .where(and(eq(s.mirrors.workspaceId, workspaceId), sql`${s.mirrors.state} not in ('gone_there', 'ignored')`, inArray(s.mirrors.kind, ["bot", "routine", "procedure"]))).limit(MIRROR_CHECK.perPlace * 5),
    db.select({ id: s.agentTokens.id, roleKey: s.agentTokens.roleKey, lastUsedAt: s.agentTokens.lastUsedAt }).from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, workspaceId), isNull(s.agentTokens.scope))),
  ]);
  const bots = pieces.filter((p) => p.kind === "bot");
  if (!bots.length) return [];
  const scheduleIds = pieces.filter((p) => p.kind !== "bot" && p.target === "schedule" && p.targetKey).map((p) => p.targetKey!);
  const entries = scheduleIds.length ? await db.select({ id: s.schedules.id, roleKey: s.schedules.roleKey }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), inArray(s.schedules.id, scheduleIds))) : [];
  const entryOwner = new Map(entries.map((e) => [e.id, e.roleKey]));
  const ownerOf = (p: (typeof pieces)[number]) => p.target === "schedule" ? entryOwner.get(p.targetKey ?? "") ?? null : p.target === "skill" ? roles.find((r) => r.skillKeys.includes(p.targetKey ?? ""))?.key ?? null : null;
  const reports = since ? await journalQuery(workspaceId, { type: "work.reported", from: since, limit: 300 }) : [];
  return bots.flatMap((b) => {
    const role = roles.find((r) => r.name.toLowerCase() === b.name.toLowerCase());
    if (!role) return [];
    const mine = pieces.filter((p) => p.kind !== "bot" && ownerOf(p) === role.key);
    // Its own address approved for it, or a key made for it on the Team page.
    const used = tokens.filter((t) => (t.roleKey === role.key || t.id === role.tokenId) && t.lastUsedAt).map((t) => t.lastUsedAt!.getTime());
    const reported = reports.filter((e) => e.refs.some((r) => r.kind === "by" && r.key === role.key)).map((e) => e.at.getTime());
    const waitingNames = mine.filter((p) => p.state === "text_missing").map((p) => p.name);
    const waiting = waitingNames.length;
    const docked = used.length > 0;
    return [{
      key: role.key, name: role.name, livesIn: b.livesIn, connector: memberConnectorName(role.name), path: `/api/mcp/${role.key}`,
      docked, lastSeenAt: docked ? new Date(Math.max(...used)) : null,
      routines: mine.length, inStep: mine.filter((p) => p.state === "in_step").length, waiting, waitingNames,
      lastReportAt: reported.length ? new Date(Math.max(...reported)) : null,
      // Complete once nothing of it waits: the sync agent brought its prompts, or it brought them itself from elsewhere.
      done: waiting === 0,
    }];
  });
}

/** For a piece that waits for a bot (`text_missing`), which bot it waits on: the member its entry or skill belongs to. */
export async function waitingOnBots(workspaceId: string) {
  const bots = await botOnboarding(workspaceId);
  return bots.filter((b) => b.waiting > 0).map((b) => ({ key: b.key, name: b.name, waiting: b.waiting }));
}

/**
 * One checksum over the whole mirror, so "give me checksums" is answered by one value: a hash over every piece's
 * place, kind, name, state and both of its hashes, in a fixed order. It changes whenever a piece is added, dropped,
 * changes there or here, or is found off; the same mirror always gives the same value. Shown as eight hex digits
 * in two groups (`7e2c-91ab`). The platform computes it from its own hashes, never from an AI's.
 */
export async function mirrorChecksum(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ livesIn: s.mirrors.livesIn, kind: s.mirrors.kind, name: s.mirrors.name, state: s.mirrors.state, sourceHash: s.mirrors.sourceHash, localHash: s.mirrors.localHash, checkedAt: s.mirrors.checkedAt })
    .from(s.mirrors).where(and(eq(s.mirrors.workspaceId, workspaceId), sql`${s.mirrors.state} not in ('gone_there', 'ignored')`))
    .orderBy(asc(s.mirrors.livesIn), asc(s.mirrors.kind), asc(s.mirrors.name)).limit(MIRROR_CHECK.perPlace * 5);
  if (!rows.length) return null;
  const h = hash(rows.map((r) => [r.livesIn.toLowerCase(), r.kind, r.name.toLowerCase(), r.state, r.sourceHash ?? "", r.localHash ?? ""].join("\u0000")).join("\n"));
  return {
    sum: `${h.slice(0, 4)}-${h.slice(4, 8)}`,
    pieces: rows.length,
    inStep: rows.filter((r) => r.state === "in_step").length,
    // What has no text of its own to compare (a bot, an account, a contact, a figure) is taken over, never "0 the same".
    present: rows.filter((r) => r.state === "present").length,
    cutAtSource: rows.filter((r) => r.state === "cut_at_source").length,
    // A routine whose prompt lives with another bot is open on purpose: told apart, never counted as off.
    withOthers: rows.filter((r) => r.state === "text_missing").length,
    off: rows.filter((r) => mirrorOpen(r.state) && r.state !== "text_missing").length,
    lastCheckedAt: new Date(Math.max(...rows.map((r) => r.checkedAt.getTime()))),
  };
}

/**
 * The one-time import: what lives in the founder's AI (or another tool) put in here by kind, a batch at a time,
 * instead of a write call per piece and a check after. Each item says what it is there (its id there, `id`, its
 * name, its full text word for word) and the platform makes it here through the ordinary functions (a memory a
 * knowledge entry, a bot a member with its instructions as a guideline, a group a working group, a routine a skill
 * with its prompt as the steps and, with `recurrence`, a timetable entry that runs it, a procedure a skill, a
 * connector an account, open work a task, a project a project with its steps, a page a document, a person or
 * organisation a contact), then checks the whole batch with `mirrorCheck`, so what was cut short there shows as
 * `truncated`. Idempotent: an item is found again by its id there (`mirrors.external_id`), else by kind and name,
 * and changed only where its text changed. A refusal of one item is said for that item and the rest goes on.
 */
export const IMPORT = { items: 50 } as const;
export const IMPORT_TYPES = ["memory", "bot", "group", "routine", "procedure", "connector", "task", "project", "page", "contact", "kpi"] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];
export type ImportItem = {
  /** Its id where it lives, so the same item is found again however its name changes. */
  id?: string; name: string; text?: string; link?: string; cut?: boolean;
  /** The place itself gives this text only cut (a preview), never longer: taken as it is, not open. */
  truncatedAtSource?: boolean;
  /** routine: it has no prompt there at all, by design (only a name and times): its entry is taken as it is, not open. */
  noPrompt?: boolean;
  /** routine: when it runs, so it gets a timetable entry here; paused: it is switched off there. */
  recurrence?: Recurrence; paused?: boolean;
  /** routine without a recurrence: what starts it there (an event such as new mail, or someone asking), the raw
   * sources here that event is (e.g. ["mailbox"]), and in words what starts it there. */
  trigger?: "schedule" | "event" | "manual"; sources?: string[]; on?: string;
  /** group: the bots in it (their names or member keys). task: the member who holds it. routine: the bot it belongs to. */
  members?: string[]; member?: string;
  /** bot: whom it works under there (a bot's name or member key), `cofounder`, or `founder` when it is the main AI itself. */
  reportsTo?: string;
  /** project: its steps in order. */
  steps?: string[];
  /** routine or procedure: the KPIs it measures, by key or name (send the figures first, type kpi). Its skill names them, so
   * every run is told to report them under kpis. */
  kpis?: string[];
  /** connector: the service as one word, the handle there, its address. contact: email, phone, organisation, person or organisation. */
  service?: string; handle?: string; url?: string; email?: string; phone?: string; organization?: string; contactKind?: "person" | "organization";
  /** memory: facts (default) or guideline. page: a table, its text as CSV. */
  docKind?: DocKind; table?: boolean;
  /** kpi: its key here (else made from the name), unit, which way is better, target, and its value now (at: when it was measured).
   * history: earlier values in any order, each recorded once at its own time, so the figure arrives as a series. */
  key?: string; unit?: string; direction?: "up" | "down"; target?: number; value?: number; at?: string; history?: { value: number; at: string }[];
};

/** A KPI's key from a name: lower-case letters, digits and underscores, beginning with a letter. */
const kpiKeyOf = (name: string) => {
  const k = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
  return /^[a-z]/.test(k) ? k : `kpi_${k || "figure"}`;
};

/**
 * The skill a routine or procedure from another AI is taken as when the mirror does not know it yet: one already here
 * whose name is the piece's name (any case) or whose key is that name, and that no other piece of that place points at.
 * So a skill written here by hand, or by the agent before the move, is updated instead of doubled. Null: make a new one.
 */
async function skillAdoptable(workspaceId: string, livesIn: string, kind: MirrorKind, name: string): Promise<string | null> {
  const db = await getDb();
  const lower = name.trim().toLowerCase();
  if (!lower) return null;
  const found = await db.select({ key: s.skills.key, name: s.skills.name }).from(s.skills)
    .where(and(eq(s.skills.workspaceId, workspaceId), sql`(lower(${s.skills.name}) = ${lower} or ${s.skills.key} = ${name.trim()})`)).limit(5);
  if (!found.length) return null;
  const taken = await db.select({ key: s.mirrors.targetKey }).from(s.mirrors)
    .where(and(eq(s.mirrors.workspaceId, workspaceId), eq(s.mirrors.target, "skill"), inArray(s.mirrors.targetKey, found.map((f) => f.key)), sql`not (lower(${s.mirrors.livesIn}) = ${livesIn.toLowerCase()} and ${s.mirrors.kind} = ${kind} and lower(${s.mirrors.name}) = ${lower})`)).limit(5);
  const free = found.filter((f) => !taken.some((t) => t.key === f.key));
  // The key named exactly first, then the name.
  return (free.find((f) => f.key === name.trim()) ?? free[0])?.key ?? null;
}

/**
 * The timetable entry a routine from another AI already has here though the mirror does not link them (made by hand,
 * or by the AI with timetable_save before it mirrored): first the one entry whose id its wording names (the routine
 * reports to it with routine_id), else the one entry of this bot that says it runs that routine there (runsIn), else
 * the one entry of this bot with the same title. Only an answer that is one entry counts; a library skill's own
 * entry (managed) is never taken.
 */
async function entryOfRoutine(workspaceId: string, r: { text: string; name: string; runsIn: string; owner: string | null }) {
  const entries = (await scheduleList(workspaceId)).filter((p) => !p.managed);
  const one = <T,>(list: T[]) => (list.length === 1 ? list[0] : null);
  const named = new Set((r.text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? []).map((x) => x.toLowerCase()));
  const mine = entries.filter((p) => (p.roleKey ?? null) === r.owner);
  const byId = one(mine.filter((p) => named.has(p.id))) ?? one(entries.filter((p) => named.has(p.id)));
  if (byId) return byId;
  const norm = (x: string) => oneLine(x).toLowerCase();
  return one(mine.filter((p) => p.runsIn && norm(p.runsIn) === norm(r.runsIn))) ?? one(mine.filter((p) => norm(p.title) === norm(r.name)));
}

export const importBatch = act(async function importBatch(ctx: Ctx, input: { livesIn: string; type: string; items: ImportItem[]; totals?: Record<string, number>; /** bot: the names of bots there that do not work for the company (the founder's private helpers), left out of the team. */ leftOut?: string[] }) {
  const livesIn = oneLine(input.livesIn ?? "").slice(0, 60);
  if (!livesIn) throw new OpsError("Say where the items live (livesIn), e.g. \"Grok\".");
  const type = String(input.type ?? "").trim().toLowerCase() as ImportType;
  if (!(IMPORT_TYPES as readonly string[]).includes(type)) throw new OpsError(`type is one of ${IMPORT_TYPES.join(", ")}.`);
  let items = input.items ?? [];
  const leftOutGiven = [...new Map((input.leftOut ?? []).map((n) => oneLine(n ?? "").slice(0, 100)).filter(Boolean).map((n) => [agentKey(n), n])).values()];
  if (leftOutGiven.length && type !== "bot") throw new OpsError("leftOut names bots only (type bot).");
  if (leftOutGiven.length > IMPORT.items) throw new OpsError(`At most ${IMPORT.items} names in leftOut.`);
  // Bots that are not the company's are named once and stay outside the team; the founder sees them in the setup.
  const leftOut = leftOutGiven.filter((n) => !items.some((it) => agentKey(it.name ?? "") === agentKey(n)));
  if (leftOut.length) {
    const had = await botsLeftOut(ctx.workspaceId);
    const fresh = leftOut.filter((n) => !had.has(agentKey(n)));
    if (fresh.length) await journalWrite(ctx, "observation", msg(ctx).botsLeftOut(fresh, livesIn), { livesIn, names: fresh }, { type: "import.bots_left_out", refs: [{ kind: "mirror", key: livesIn.toLowerCase() }, ...fresh.map((n) => ({ kind: "agent", key: agentKey(n) }))] });
  }
  if (!items.length && leftOut.length) return { livesIn, type, imported: 0, complete: 0, incomplete: 0, created: 0, updated: 0, unchanged: 0, refused: 0, promptMissing: 0, truncated: 0, maybeTruncated: 0, cutAtSource: 0, items: [], leftOut, next: ["import_status says per kind what is imported, missing and cut."] };
  if (!items.length) throw new OpsError("Give at least one item.");
  // Several kpi items of one figure with different times are its measurement series: one item, the newest its value, the rest its history.
  if (type === "kpi") {
    const by = new Map<string, ImportItem[]>();
    for (const it of items) { const k = oneLine(it.name ?? "").toLowerCase(); by.set(k, [...(by.get(k) ?? []), it]); }
    items = [...by.values()].map((group) => {
      if (group.length === 1) return group[0];
      const timed = group.filter((g) => g.value !== undefined).sort((a, b) => (a.at ? Date.parse(a.at) : Date.now()) - (b.at ? Date.parse(b.at) : Date.now()));
      const newest = timed.at(-1) ?? group[0];
      const earlier = timed.slice(0, -1).filter((g) => g.at).map((g) => ({ value: g.value!, at: g.at! }));
      return { ...Object.assign({}, ...group), value: newest.value, at: newest.at, history: [...group.flatMap((g) => g.history ?? []), ...earlier] } as ImportItem;
    });
  }
  if (items.length > IMPORT.items) throw new OpsError(`At most ${IMPORT.items} items in one batch; send the rest in the next.`);
  const kind: MirrorKind = type === "memory" ? "memory" : type;
  const names = items.map((it) => oneLine(it.name ?? "").slice(0, 200).toLowerCase());
  if (new Set(names).size !== names.length) throw new OpsError("An item is named twice in this batch; each needs its own name.");
  const db = await getDb();
  const known = await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), sql`lower(${s.mirrors.livesIn}) = ${livesIn.toLowerCase()}`, eq(s.mirrors.kind, kind))).limit(MIRROR_CHECK.perPlace);
  const roles = await roleList(ctx.workspaceId);
  const memberKey = (n: string) => { const t = n.trim().toLowerCase(); return roles.find((r) => r.key === t || r.name.toLowerCase() === t)?.key ?? null; };
  type Done = { id?: string; name: string; state: "created" | "updated" | "unchanged" | "refused" | "open"; target?: { kind: MirrorTarget; key: string }; error?: string; note?: string };
  const done: Done[] = [];
  const checks: MirrorItemInput[] = [];
  let batchChars = 0;
  for (const it of items) {
    const name = oneLine(it.name ?? "").slice(0, 200);
    const extId = it.id ? String(it.id).trim().slice(0, 200) : undefined;
    const was = known.find((r) => extId && r.externalId === extId) ?? known.find((r) => r.name.toLowerCase() === name.toLowerCase());
    // Renamed there to the name another piece already has here: say so instead of mixing the two up.
    if (was && name && known.some((r) => r.id !== was.id && r.name.toLowerCase() === name.toLowerCase())) {
      done.push({ ...(extId ? { id: extId } : {}), name, state: "refused", error: `Another ${type} from ${livesIn} already has the name "${name}"; give each its own name.` });
      continue;
    }
    // Moved here for good: the office holds it now, and what is still there is the copy left behind.
    if (was?.state === IGNORED) {
      done.push({ ...(extId ? { id: extId } : {}), name, state: "refused", error: `The founder keeps "${was.name}" out of the office on purpose: never send it again.` });
      continue;
    }
    if (was?.state === "moved") {
      done.push({ ...(extId ? { id: extId } : {}), name, state: "refused", ...(was.target && was.targetKey ? { target: { kind: was.target as MirrorTarget, key: was.targetKey } } : {}), error: `"${was.name}" moved into the office on ${was.updatedAt.toISOString().slice(0, 10)} and lives here now: change it here, never by importing from ${livesIn}.` });
      continue;
    }
    const prior = was?.target && was.targetKey ? { kind: was.target as MirrorTarget, key: was.targetKey } : null;
    const here = prior ? await mirrorLocal(ctx.workspaceId, prior.kind, prior.key) : { exists: false };
    const same = here.exists && it.text !== undefined && here.text !== undefined && mirrorNormal(here.text) === mirrorNormal(it.text);
    const text = it.text ?? "";
    try {
      if (!name) throw new OpsError("Give its name there.");
      // A text too long for one piece, or for what is left of the batch, is refused for that piece alone, with why.
      if (text.length > MIRROR_CHECK.textChars) throw new OpsError(`Its text has ${text.length} characters; at most ${MIRROR_CHECK.textChars} go into one piece. Split it into parts that stand alone (name each "… (1/2)"), or store the whole as a file with file_save and send its first ${MIRROR_CHECK.textChars} characters here.`);
      if (batchChars + text.length > MIRROR_CHECK.totalChars) throw new OpsError(`This batch already carries ${batchChars} characters of text; at most ${MIRROR_CHECK.totalChars} go into one batch. Send this item in the next batch.`);
      batchChars += text.length;
      let target: { kind: MirrorTarget; key: string };
      let state: Done["state"] = here.exists ? (same || it.text === undefined ? "unchanged" : "updated") : "created";
      switch (type) {
        case "memory": {
          if (!text.trim()) throw new OpsError("A memory needs its text.");
          const row = same ? null : await docWrite(ctx, { ...(here.exists ? { id: prior!.key } : {}), title: name, body: text, kind: it.docKind ?? "facts" });
          target = { kind: "knowledge", key: row?.id ?? prior!.key };
          break;
        }
        case "procedure": case "routine": {
          const owner = it.member ? memberKey(it.member) : null;
          if (it.member && !owner) throw new OpsError(`No member "${it.member}": put the bot in first (type bot).`);
          const runsIn = `${livesIn}, routine ${name}`.slice(0, 120);
          // The entry that runs it: made by an earlier import, with or without its skill.
          const entryOf = async (skillKey?: string) => (await scheduleList(ctx.workspaceId)).find((p) => !p.managed && ((prior?.kind === "schedule" && p.id === prior.key) || (skillKey && p.skillKey === skillKey))) ?? null;
          const keepPaused = async (entry: { id: string; active: boolean; managed?: boolean } | null) => { if (entry && !entry.managed && it.paused !== undefined && entry.active === it.paused) { await scheduleSetActive(ctx, entry.id, !it.paused); if (state === "unchanged") state = "updated"; } };
          // A routine without a rhythm there (started by an event such as new mail, or by hand) is a skill with that
          // trigger and no timetable entry; switched off there, its skill is switched off here.
          const unscheduled = type === "routine" && !it.recurrence;
          const startsOn = it.on ? oneLine(it.on).slice(0, 160) : null;
          const how: Trigger | undefined = !unscheduled ? undefined : it.trigger === "event" ? { kind: "event", sources: [...new Set((it.sources ?? []).map((x) => String(x).trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 10) } : { kind: "manual" };
          const summaryOf = () => (type === "routine" ? `Routine from ${livesIn}: ` : `Procedure from ${livesIn}: `) + name + (!unscheduled ? "" : ` (${it.trigger === "event" ? `starts there on ${startsOn ?? "an event"}` : `started by ${startsOn ?? "hand"} there`}${it.paused ? ", paused there" : ""})`);
          const skillPaused = async (key: string, off: boolean) => {
            const [sk] = await db.select({ active: s.skills.active }).from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
            if (sk && sk.active === off) { await skillSetActive(ctx, key, !off); if (state === "unchanged") state = "updated"; }
          };
          // A routine without a rhythm belongs to its bot through its skill: the bot's member carries it.
          const ownSkill = async (key: string) => {
            if (!owner) return;
            const r = (await roleList(ctx.workspaceId)).find((x) => x.key === owner);
            if (r && !r.skillKeys.includes(key)) await roleSave(ctx, { key: r.key, name: r.name, description: r.description, skillKeys: [...r.skillKeys, key] });
          };
          if (!text.trim()) {
            // No prompt readable there: no skill is made (an empty one would look done). A routine that runs on a
            // schedule still gets its timetable entry (name, rhythm, its bot), marked "prompt missing", and stays open.
            // A routine that has no prompt there at all, by design (a reminder carrying only its name and times), is
            // taken as it is: its entry says so, and nothing waits for a prompt that does not exist.
            const none = type === "routine" && it.noPrompt === true;
            if (none && !it.recurrence) {
              done.push({ ...(extId ? { id: extId } : {}), name, state: "refused", error: "noPrompt is for a routine that runs on a schedule there: send its recurrence too. A routine started by hand or by an event without a prompt has nothing to run here." });
              continue;
            }
            if (type === "routine" && it.recurrence) {
              const instructions = none ? `No prompt: in ${livesIn} this routine carries only its name and times.` : `Prompt missing: the prompt of this routine could not be read in ${livesIn}. Read it there and send it again with import_batch (type routine, id ${extId ?? name}).`;
              let entry = here.exists && prior?.kind === "schedule" ? await entryOf() : null;
              if (!entry) entry = await scheduleTwinOf(ctx.workspaceId, { title: name, recurrence: it.recurrence, roleKey: owner ?? null, skillKey: null });
              if (!entry) entry = await entryOfRoutine(ctx.workspaceId, { text: "", name, runsIn, owner: owner ?? null });
              const made = !entry;
              if (!entry) entry = await scheduleSave(ctx, { title: name, recurrence: it.recurrence, instructions, runsIn, ...(owner ? { roleKey: owner } : {}) });
              else if (JSON.stringify(entry.recurrence) !== JSON.stringify(it.recurrence) || (owner && entry.roleKey !== owner) || (none && entry.instructions !== instructions)) entry = await scheduleSave(ctx, { id: entry.id, title: entry.title, recurrence: it.recurrence, instructions: none ? instructions : entry.instructions ?? instructions, runsIn: entry.runsIn ?? runsIn, roleKey: owner ?? entry.roleKey });
              await keepPaused(entry);
              if (none) {
                done.push({ ...(extId ? { id: extId } : {}), name, state: made ? "created" : here.exists ? "updated" : "unchanged", target: { kind: "schedule", key: entry.id } });
                checks.push({ kind, name, ...(extId ? { externalId: extId } : {}), ...(it.link ? { link: it.link } : {}), target: { kind: "schedule", key: entry.id } });
                continue;
              }
              done.push({ ...(extId ? { id: extId } : {}), name, state: "open", target: { kind: "schedule", key: entry.id }, error: "Prompt missing: its timetable entry is here; read the prompt where it lives and send it again, word for word." });
              checks.push({ kind, name, ...(extId ? { externalId: extId } : {}), ...(it.link ? { link: it.link } : {}), textMissing: true, target: { kind: "schedule", key: entry.id } });
              continue;
            }
            if (unscheduled) {
              // No prompt and no rhythm: still made, as a skill that says its prompt is missing, switched off until it comes.
              const placeholder = `Prompt missing: the prompt of this routine could not be read in ${livesIn}. Read it there and send it again with import_batch (type routine, id ${extId ?? name}).`;
              const skillKey = here.exists && prior?.kind === "skill" ? prior.key : (await skillSave(ctx, { name, summary: summaryOf(), body: placeholder, trigger: how })).key;
              await skillPaused(skillKey, true);
              await ownSkill(skillKey);
              done.push({ ...(extId ? { id: extId } : {}), name, state: "open", target: { kind: "skill", key: skillKey }, error: "Prompt missing: its skill is here, switched off until the prompt comes; read it where it lives and send it again, word for word." });
              checks.push({ kind, name, ...(extId ? { externalId: extId } : {}), ...(it.link ? { link: it.link } : {}), textMissing: true, target: { kind: "skill", key: skillKey } });
              continue;
            }
            done.push({ ...(extId ? { id: extId } : {}), name, state: "open", error: "Prompt missing: read it where it lives and send it again, word for word." });
            checks.push({ kind, name, ...(extId ? { externalId: extId } : {}), ...(it.link ? { link: it.link } : {}), textMissing: true });
            continue;
          }
          // Its prompt now comes after an import without it: the skill is made and the entry made then runs it.
          const fromEntry = prior?.kind === "schedule";
          if (fromEntry) state = "updated";
          // Not linked yet, but a skill of that name (or that key) is already here, made by hand or before the mirror knew
          // it: that one is taken, never a second of the same name. A routine that carries a library skill's key only
          // runs that skill, so its one line never replaces the library's steps.
          const adopted = !here.exists && !fromEntry ? await skillAdoptable(ctx.workspaceId, livesIn, kind, name) : null;
          const runsOnly = Boolean(adopted && type === "routine" && SKILL_TEMPLATES.some((t) => t.key === adopted));
          if (adopted) state = "updated";
          const key = here.exists && !fromEntry ? prior!.key : adopted ?? undefined;
          const keep = runsOnly || (same && !fromEntry);
          const row = keep ? null : await skillSave(ctx, { ...(key ? { key } : {}), name, summary: summaryOf(), body: text, ...(how ? { trigger: how } : {}) });
          target = { kind: "skill", key: row?.key ?? key! };
          if (unscheduled) await skillPaused(target.key, Boolean(it.paused));
          await ownSkill(target.key);
          // A library skill on a schedule has its own entry here; the routine there only starts it, so no second entry.
          const ownEntry = runsOnly && (await scheduleList(ctx.workspaceId)).some((p) => p.managed && p.skillKey === target.key);
          if (type === "routine" && (it.recurrence || fromEntry) && !ownEntry) {
            let entry = await entryOf(target.key);
            let adoptedEntry = false;
            const instructions = `Run the skill ${target.key} (skill_get), then work_report.`;
            const recurrence = it.recurrence ?? entry?.recurrence;
            // The same routine there already (an entry of that skill, managed or not, or one of that name) is kept, never made twice.
            if (!entry && recurrence) entry = await scheduleTwinOf(ctx.workspaceId, { title: name, recurrence, roleKey: owner ?? null, skillKey: target.key });
            // An entry made before the mirror knew the routine (by hand, or by the AI with timetable_save): the one its
            // wording reports to, else the one of the same name for the same bot. Taken over, its rhythm and skill set
            // from there, never a second entry beside it whose runs nobody reports.
            const known = entry ? null : await entryOfRoutine(ctx.workspaceId, { text, name, runsIn, owner: owner ?? null });
            if (known) { entry = known; adoptedEntry = true; }
            if (!entry && recurrence) entry = await scheduleSave(ctx, { title: name, recurrence, skillKey: target.key, runsIn, instructions, ...(owner ? { roleKey: owner } : {}) });
            else if (entry && recurrence && (fromEntry || adoptedEntry || entry.skillKey !== target.key || JSON.stringify(entry.recurrence) !== JSON.stringify(recurrence) || (owner && entry.roleKey !== owner))) {
              entry = await scheduleSave(ctx, { id: entry.id, title: entry.title, recurrence, skillKey: target.key, runsIn: entry.runsIn ?? runsIn, instructions: fromEntry || adoptedEntry ? instructions : entry.instructions ?? instructions, roleKey: owner ?? entry.roleKey });
              if (state === "unchanged") state = "updated";
            }
            await keepPaused(entry);
          }
          break;
        }
        case "bot": {
          const role = roles.find((r) => r.name === name) ?? null;
          const r = role ?? await roleSave(ctx, { name, description: text.split("\n").find((l) => l.trim())?.slice(0, 200) ?? "", skillKeys: [] }, { move: true });
          if (!role) roles.push(r);
          if (text.trim()) {
            const docId = prior?.kind === "knowledge" && here.exists ? prior.key : undefined;
            const row = same ? null : await docWrite(ctx, { ...(docId ? { id: docId } : {}), title: name, body: text, kind: "guideline" });
            target = { kind: "knowledge", key: row?.id ?? docId! };
          } else target = it.text === undefined && here.exists ? prior! : { kind: "role", key: r.key };
          if (!role && state !== "created") state = "updated";
          break;
        }
        case "group": {
          if (here.exists) { target = prior!; break; }
          const members = (it.members ?? []).map((m) => memberKey(m));
          if (members.some((m) => !m)) throw new OpsError(`Put the bots of this group in first (type bot): ${(it.members ?? []).filter((m) => !memberKey(m)).join(", ")}.`);
          const room = await roomCreate(ctx, { title: name, members: members as string[] });
          target = { kind: "room", key: room.room };
          break;
        }
        case "connector": {
          const service = (it.service ?? name.split(/\s+/)[0]).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "other";
          const row = await accountSave(ctx, { ...(here.exists ? { key: prior!.key } : { name, service }), ...(it.handle ? { handle: it.handle } : {}), ...(it.url ? { url: it.url } : {}), ...(text ? { purpose: text.slice(0, 500) } : {}) });
          target = { kind: "account", key: row.key };
          break;
        }
        case "task": {
          if (here.exists) { target = prior!; break; }
          const to = it.member ? memberKey(it.member) : null;
          if (it.member && !to) throw new OpsError(`No member "${it.member}": put the bot in first (type bot).`);
          const task = await taskGive(ctx, { ...(to ? { to } : {}), title: name, body: text || name, ...(it.link ? { link: it.link } : {}) });
          target = { kind: "task", key: task.id };
          break;
        }
        case "project": {
          if (here.exists) { target = prior!; break; }
          const row = await projectSave(ctx, { title: name, ...(text ? { goal: text.slice(0, 2000) } : {}), steps: (it.steps ?? []).map((t) => ({ title: oneLine(t).slice(0, 200) })).filter((x) => x.title) });
          target = { kind: "project", key: row.id };
          break;
        }
        case "page": {
          if (!text.trim() && !it.link) throw new OpsError("A page needs its text or its link.");
          const body = text || it.link!;
          if (here.exists) {
            if (!same && it.text !== undefined) await documentEdit(ctx, prior!.key, it.table ? { csv: body } : { text: body });
            target = prior!;
          } else {
            const row = await documentCreate(ctx, it.table ? { title: name, kind: "table", csv: body } : { title: name, text: body });
            target = { kind: "document", key: row.id };
          }
          break;
        }
        case "kpi": {
          const key = here.exists ? prior!.key : (it.key && /^[a-z][a-z0-9_]*$/.test(it.key) ? it.key : kpiKeyOf(name));
          const db2 = await getDb();
          const [had] = await db2.select().from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key)));
          const want = { name, unit: it.unit ?? had?.unit ?? "", direction: it.direction ?? (had?.direction as "up" | "down" | undefined) ?? "up", ...(it.target !== undefined ? { target: it.target } : {}) };
          if (!had || !had.active || had.name !== want.name || had.unit !== want.unit || had.direction !== want.direction || (it.target !== undefined && had.target !== it.target)) {
            await kpiUpsert(ctx, { key, ...want });
            if (state === "unchanged") state = "updated";
          }
          if (it.value !== undefined) {
            if (!Number.isFinite(it.value)) throw new OpsError("value is a number.");
            const at = it.at ? new Date(it.at) : undefined;
            if (at && Number.isNaN(at.getTime())) throw new OpsError("at is a date (ISO), when the value was measured.");
            const [last] = had ? await db2.select({ value: s.kpiValues.value }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, ctx.workspaceId), eq(s.kpiValues.kpiId, had.id))).orderBy(desc(s.kpiValues.at)).limit(1) : [];
            // With its time, a value is recorded once at that time (so several items make a series); without, only when it differs from the latest.
            const [atThatTime] = at && had ? await db2.select({ id: s.kpiValues.id }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, ctx.workspaceId), eq(s.kpiValues.kpiId, had.id), eq(s.kpiValues.at, at))).limit(1) : [];
            if (at ? !atThatTime : !last || last.value !== it.value) { await kpiRecord(ctx, key, it.value, at, "imported"); if (state === "unchanged") state = "updated"; }
          }
          // Earlier values make a series: each recorded once at its own time (a value already there at that time is left).
          if (it.history?.length) {
            const series = it.history.map((h) => ({ value: Number(h.value), at: new Date(h.at) }));
            if (series.some((h) => !Number.isFinite(h.value) || Number.isNaN(h.at.getTime()))) throw new OpsError("history is a list of { value: number, at: ISO date }.");
            const [k] = await db2.select({ id: s.kpis.id }).from(s.kpis).where(and(eq(s.kpis.workspaceId, ctx.workspaceId), eq(s.kpis.key, key)));
            const have = new Set((await db2.select({ at: s.kpiValues.at }).from(s.kpiValues).where(and(eq(s.kpiValues.workspaceId, ctx.workspaceId), eq(s.kpiValues.kpiId, k.id), inArray(s.kpiValues.at, series.map((h) => h.at))))).map((r) => r.at.getTime()));
            for (const h of series.filter((x, i) => !have.has(x.at.getTime()) && series.findIndex((y) => y.at.getTime() === x.at.getTime()) === i)) {
              await kpiRecord(ctx, key, h.value, h.at, "imported");
              if (state === "unchanged") state = "updated";
            }
          }
          target = { kind: "kpi", key };
          break;
        }
        case "contact": {
          const add = [...(it.email ? [{ kind: "email", value: it.email }] : []), ...(it.phone ? [{ kind: "phone", value: it.phone }] : [])];
          const row = await contactSave(ctx, { ...(here.exists ? { key: prior!.key } : { name, kind: it.contactKind ?? "person" }), ...(it.organization ? { organization: it.organization } : {}), ...(text ? { note: text.slice(0, 2000) } : {}), ...(add.length && !here.exists ? { add } : {}) });
          target = { kind: "contact", key: row.key };
          break;
        }
      }
      // What a routine measures: its skill names those KPIs, so a run is told to report them. A figure not here yet is said.
      let note: string | undefined;
      if ((type === "routine" || type === "procedure") && it.kpis?.length && target!.kind === "skill") {
        const { found, unknown } = await kpiResolve(ctx.workspaceId, it.kpis);
        if (found.length && (await skillKpisAdd(ctx, target!.key, found)) && state === "unchanged") state = "updated";
        if (unknown.length) note = `No KPI ${unknown.map((u) => `"${u}"`).join(", ")} here: send the figures first (type kpi), then this ${type} again with kpis.`;
      }
      done.push({ ...(extId ? { id: extId } : {}), name, state, target: target!, ...(note ? { note } : {}) });
      // Only whom a known bot works under: nothing of its text was delivered, so what was checked before stands.
      if (type === "bot" && it.text === undefined && it.reportsTo !== undefined && here.exists && was?.name === name) continue;
      checks.push({ kind, name, ...(extId ? { externalId: extId } : {}), ...(it.link ? { link: it.link } : {}), ...(it.text !== undefined && type !== "connector" && type !== "contact" && type !== "task" && type !== "project" && type !== "group" && type !== "kpi" ? { text: it.text } : {}), ...(it.cut !== undefined ? { cut: it.cut } : {}), ...(it.truncatedAtSource ? { truncatedAtSource: true } : {}), target: target! });
    } catch (e) {
      if (!(e instanceof OpsError)) throw e;
      done.push({ ...(extId ? { id: extId } : {}), name: name || "(no name)", state: "refused", error: e.message });
      if (name) checks.push({ kind, name, ...(extId ? { externalId: extId } : {}), ...(it.link ? { link: it.link } : {}), ...(it.cut !== undefined ? { cut: it.cut } : {}) });
    }
  }
  // Who leads whom once all bots of the batch are there, since one may be named before its lead. A lead that is not here
  // yet does not refuse the bot: it is said on the item.
  if (type === "bot") for (const it of items) {
    const name = oneLine(it.name ?? "").slice(0, 200);
    const d = done.find((x) => x.name === name && x.state !== "refused");
    const r = d && it.reportsTo !== undefined ? (await roleList(ctx.workspaceId)).find((x) => x.name === name) : undefined;
    if (!d || !r) continue;
    try {
      const row = await roleEdit(ctx, { key: r.key, reportsTo: it.reportsTo });
      if (row.reportsTo !== r.reportsTo && d.state === "unchanged") d.state = "updated";
    } catch (e) {
      if (!(e instanceof OpsError)) throw e;
      d.note = `reportsTo was not set: ${e.message}`;
    }
  }
  // Nothing to check when every item had moved here already: the batch only says so.
  const check = checks.length ? await mirrorCheck(ctx, { livesIn, items: checks, ...(input.totals ? { totals: input.totals } : {}) }) : { livesIn: known[0]?.livesIn ?? livesIn, items: [] as { name: string; state: MirrorState }[], counts: { truncated: 0, maybe_truncated: 0, cut_at_source: 0 }, next: [] as string[] };
  const states = new Map<string, MirrorState>(check.items.map((c) => [c.name.toLowerCase(), c.state]));
  const result = done.map((d) => ({ ...d, check: states.get(d.name.toLowerCase()) ?? null }));
  const count = (st: string) => result.filter((r) => r.state === st).length;
  return {
    // Imported is everything made here; incomplete what was made without its prompt (open until it comes).
    livesIn: check.livesIn, type, imported: result.filter((r) => r.state !== "refused" && r.target).length, complete: count("created") + count("updated") + count("unchanged"), incomplete: result.filter((r) => r.state === "open" && r.target).length, created: count("created"), updated: count("updated"), unchanged: count("unchanged"), refused: count("refused"), promptMissing: count("open"),
    truncated: check.counts.truncated, maybeTruncated: check.counts.maybe_truncated, cutAtSource: check.counts.cut_at_source, items: result, ...(leftOut.length ? { leftOut } : {}),
    next: [...(count("refused") ? ["Some items were refused (error on each): put right what it says and send them again."] : []), ...check.next.filter((n) => !n.startsWith("In step")), "import_status says per kind what is imported, missing and cut."],
  };
});

/** How many of each kind the agent last counted there: per kind the newest count of any check, and when that was. */
async function mirrorTotals(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select().from(s.journal)
    .where(and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.type, "mirror.checked"), sql`${s.journal.details}->'totals' is not null and jsonb_typeof(${s.journal.details}->'totals') = 'object'`))
    .orderBy(desc(s.journal.at), desc(s.journal.id)).limit(30);
  const totals: Record<string, number> = {};
  let at: Date | null = null;
  for (const r of await withRefs(workspaceId, rows)) {
    for (const [k, n] of Object.entries((r.details as { totals?: Record<string, number> }).totals ?? {})) if (!(k in totals)) totals[k] = n;
    at ??= r.at;
  }
  return { totals, at };
}

/** The import is through when the agent counted what is there and every piece it counted is made here (none missing, no prompt missing). */
export async function importComplete(workspaceId: string) {
  const [places, counted] = await Promise.all([mirrorList(workspaceId), mirrorTotals(workspaceId)]);
  const kinds = Object.entries(counted.totals);
  if (!kinds.length) return false;
  // Made here: whatever has a place here counts, also a routine whose prompt belongs to another bot and could not be
  // read (made, switched off, open on purpose) or a text cut; only what is missing here is not in yet.
  const pieces = places.flatMap((p) => p.pieces).filter((x) => x.state !== "gone_there" && x.state !== "missing_here" && (x.state !== "text_missing" || x.target));
  // Bots counted there and left out of the team on purpose are not missing.
  const leftOut = kinds.some(([k]) => k === "bot") ? (await botsLeftOut(workspaceId)).size : 0;
  return kinds.every(([k, n]) => pieces.filter((x) => x.kind === k).length >= n - (k === "bot" ? leftOut : 0));
}

/**
 * The day's delta from the one sync agent of an installation (`mirror_reconcile`): what is new there, what changed and
 * what was deleted, per routine, task or other piece, each with where it comes from (`member`: the bot it belongs to).
 * New and changed pieces go in through `importBatch`, so they are made and checked as on the first day; a piece deleted
 * there is marked gone there and put on the desk as a proposal to remove it here as well (never paused, never removed
 * without the founder's yes; `mirror.remove` in `itemResolve`). What waited on a bot and is now word for word is said
 * as complete. One `mirror.reconciled` entry per call. Only one sync agent per place: another access that reconciled
 * the same place within `RECONCILE.days` is the one, and a member's own access never reconciles.
 */
/**
 * Whether `now` is the same AI connected again in place of `before` (its app reconnected, or the office moved to a new
 * address): the same application, the same member, neither narrowed, made after it, and `before` has not called since.
 * Then what belonged to the old connection (being the sync agent of a place) goes on with the new one.
 */
async function sameAiAgain(workspaceId: string, before: string, now: string) {
  const db = await getDb();
  const rows = await db.select({ id: s.agentTokens.id, clientName: s.agentTokens.clientName, roleKey: s.agentTokens.roleKey, scope: s.agentTokens.scope, createdAt: s.agentTokens.createdAt, lastUsedAt: s.agentTokens.lastUsedAt })
    .from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, workspaceId), inArray(s.agentTokens.id, [before, now]))).limit(2);
  const old = rows.find((r) => r.id === before), heir = rows.find((r) => r.id === now);
  // The old access was revoked: its row is gone, and nobody else holds the place.
  if (!old) return true;
  if (!heir || old.scope || heir.scope || !heir.clientName || heir.clientName !== old.clientName || (heir.roleKey ?? null) !== (old.roleKey ?? null)) return false;
  return heir.createdAt > old.createdAt && (!old.lastUsedAt || old.lastUsedAt < heir.createdAt);
}

export const RECONCILE = { days: 14, items: 100 } as const;
export type ReconcileChange = ImportItem & { type: ImportType; change: "new" | "changed" | "deleted" };
export const reconcile = act(async function reconcile(ctx: Ctx, input: { livesIn: string; changes: ReconcileChange[] }) {
  if (!ctx.actor.startsWith("agent:") || !ctx.accessId) throw new OpsError("Only the sync agent reconciles, through its access.");
  if (ctx.roleKey) throw new OpsError("A bot's own access does not reconcile: the one sync agent of its installation does, and asks this bot what it needs.");
  const livesIn = oneLine(input.livesIn ?? "").slice(0, 60);
  if (!livesIn) throw new OpsError("Say where the changes are (livesIn), e.g. \"Grok\".");
  const changes = input.changes ?? [];
  if (changes.length > RECONCILE.items) throw new OpsError(`At most ${RECONCILE.items} changes in one call; send the rest in the next.`);
  for (const [i, c] of changes.entries()) {
    if (!(IMPORT_TYPES as readonly string[]).includes(c.type)) throw new OpsError(`Change ${i + 1}: type is one of ${IMPORT_TYPES.join(", ")}.`);
    if (!["new", "changed", "deleted"].includes(c.change)) throw new OpsError(`Change ${i + 1}: change is new, changed or deleted.`);
  }
  const db = await getDb();
  const since = new Date(clock().getTime() - RECONCILE.days * 86400_000);
  const [other] = (await journalQuery(ctx.workspaceId, { type: "mirror.reconciled", refs: [{ kind: "mirror", key: livesIn.toLowerCase() }], from: since, limit: 1 }));
  const otherAccess = (other?.details as { tokenId?: string } | undefined)?.tokenId;
  if (otherAccess && otherAccess !== ctx.accessId && !(await sameAiAgain(ctx.workspaceId, otherAccess, ctx.accessId))) throw new OpsError(`${livesIn} has its sync agent already (${other!.actor.replace(/^agent:/, "")}): one per installation. Leave the reconciling to it.`);
  const statesOf = async () => new Map((await db.select({ kind: s.mirrors.kind, name: s.mirrors.name, state: s.mirrors.state }).from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), sql`lower(${s.mirrors.livesIn}) = ${livesIn.toLowerCase()}`)).limit(MIRROR_CHECK.perPlace)).map((r) => [`${r.kind}\u0000${r.name.toLowerCase()}`, r.state]));
  const before = await statesOf();
  const results: { type: string; name: string; change: string; member?: string; state: string; error?: string; proposal?: string }[] = [];
  // New and changed, a batch per type, made and checked as on the first day.
  for (const type of IMPORT_TYPES) {
    const items = changes.filter((c) => c.type === type && c.change !== "deleted");
    if (!items.length) continue;
    const out = await importBatch(ctx, { livesIn, type, items: items.map(({ change: _c, type: _t, ...it }) => it) });
    for (const d of out.items as { name: string; state: string; error?: string }[]) {
      const c = items.find((x) => oneLine(x.name).toLowerCase() === d.name.toLowerCase());
      results.push({ type, name: d.name, change: c?.change ?? "changed", ...(c?.member ? { member: c.member } : {}), state: d.state, ...(d.error ? { error: d.error } : {}) });
    }
  }
  // Deleted there: gone there, and a proposal to remove it here too.
  const m = msg(ctx);
  // While a new account is set up, what it does not hold yet is still to be made there, never proposed for removal.
  const toRebuild = changes.some((x) => x.change === "deleted") ? await rebuildOpen(ctx.workspaceId, livesIn) : null;
  for (const c of changes.filter((x) => x.change === "deleted")) {
    const name = oneLine(c.name ?? "").slice(0, 200);
    const extId = c.id ? String(c.id).trim().slice(0, 200) : undefined;
    const rows = await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), sql`lower(${s.mirrors.livesIn}) = ${livesIn.toLowerCase()}`, eq(s.mirrors.kind, c.type))).limit(MIRROR_CHECK.perPlace);
    const row = rows.find((r) => extId && r.externalId === extId) ?? rows.find((r) => r.name.toLowerCase() === name.toLowerCase());
    if (!row) { results.push({ type: c.type, name, change: "deleted", state: "refused", error: "Not known here (mirror_list): nothing to remove." }); continue; }
    // Moved here for good: the copy left behind there may go, the office keeps it.
    if (row.state === "moved") { results.push({ type: c.type, name: row.name, change: "deleted", state: "moved" }); continue; }
    // Kept out on purpose: nothing here to remove.
    if (row.state === IGNORED) { results.push({ type: c.type, name: row.name, change: "deleted", state: IGNORED }); continue; }
    if (toRebuild?.has(`${row.kind}\u0000${row.name.toLowerCase()}`)) { results.push({ type: c.type, name: row.name, change: "deleted", state: "refused", error: "Not set up in the new account yet: set it up there (mirror_rebuild) instead of removing it. Nothing is proposed for removal while it is open." }); continue; }
    await db.update(s.mirrors).set({ state: "gone_there", checkedAt: clock(), updatedAt: clock() }).where(eq(s.mirrors.id, row.id));
    const open = (await itemList(ctx.workspaceId, "to_human", "open")).find((i) => i.setupChange?.kind === "mirror.remove" && i.setupChange.name.toLowerCase() === row.name.toLowerCase() && i.setupChange.piece === row.kind);
    let proposal = open?.id;
    if (!proposal) {
      const what = row.target ? `${row.target} ${row.targetKey}` : row.kind;
      const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: m.mirrorRemoveProposal(row.name, row.livesIn), body: m.mirrorRemoveBody(what), refs: [{ kind: "mirror", key: row.livesIn.toLowerCase() }, ...(row.target ? [{ kind: MIRROR_REF[row.target as MirrorTarget], key: row.targetKey! }] : [])] });
      await db.update(s.items).set({ setupChange: { kind: "mirror.remove", livesIn: row.livesIn, piece: row.kind, name: row.name, target: row.target, targetKey: row.targetKey } }).where(eq(s.items.id, item.id));
      proposal = item.id;
    }
    results.push({ type: c.type, name: row.name, change: "deleted", ...(c.member ? { member: c.member } : {}), state: "proposed", proposal });
  }
  // What waited on a bot and is now word for word.
  const after = await statesOf();
  const complete = [...after].filter(([k, st]) => before.get(k) === "text_missing" && st === "in_step").map(([k]) => k.split("\u0000")[1]);
  const completeNames = results.filter((r) => complete.includes(r.name.toLowerCase())).map((r) => ({ name: r.name, ...(r.member ? { bot: r.member } : {}) }));
  const n = (ch: string) => results.filter((r) => r.change === ch && r.state !== "refused").length;
  await journalWrite(ctx, "observation", m.reconciled(livesIn, n("new"), n("changed"), n("deleted"), completeNames.length), { livesIn, tokenId: ctx.accessId, changes: results, complete: completeNames }, { type: "mirror.reconciled", refs: [{ kind: "mirror", key: livesIn.toLowerCase() }, { kind: "access", key: ctx.accessId }] });
  return {
    livesIn, new: results.filter((r) => r.change === "new"), changed: results.filter((r) => r.change === "changed"), deleted: results.filter((r) => r.change === "deleted"),
    complete: completeNames,
    next: [
      ...(n("deleted") ? ["What was deleted there waits on the founder's yes on the desk; nothing is removed here before it."] : []),
      ...(results.some((r) => r.state === "open" || r.state === "refused") ? ["Some changes are open or refused (error says why): put them right and reconcile again."] : []),
      "Report the reconcile with work_report.",
    ],
  };
});

/**
 * The founder's yes to removing what was deleted there: what it became here goes (a timetable entry removed, a skill
 * switched off with the entries that ran it removed, a task taken back, a bot's member removed), and the piece leaves
 * the mirror. What it was stays in the journal.
 */
async function mirrorRemove(ctx: Ctx, c: { livesIn: string; piece: string; name: string; target: string | null; targetKey: string | null }) {
  const db = await getDb();
  await mirrorTargetRemove(ctx, c);
  const piece = and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.livesIn, c.livesIn), eq(s.mirrors.kind, c.piece), eq(s.mirrors.name, c.name));
  const before = await db.select().from(s.mirrors).where(piece);
  await db.delete(s.mirrors).where(piece);
  await journalWrite(ctx, "action", msg(ctx).mirrorRemoved(c.name, c.livesIn), { livesIn: c.livesIn, piece: c.piece, name: c.name, target: c.target, targetKey: c.targetKey, before }, { type: "mirror.removed", refs: [{ kind: "mirror", key: c.livesIn.toLowerCase() }] });
}

/** What a piece became here goes: a timetable entry removed, a skill switched off with the entries that ran it removed, a task taken back, a bot's member removed. */
async function mirrorTargetRemove(ctx: Ctx, c: { piece: string; target: string | null; targetKey: string | null }) {
  const db = await getDb();
  const key = c.targetKey ?? "";
  if (c.target === "schedule") { if ((await scheduleList(ctx.workspaceId)).some((p) => p.id === key)) await scheduleRemove(ctx, key); }
  else if (c.target === "skill") {
    for (const p of (await scheduleList(ctx.workspaceId)).filter((x) => x.skillKey === key && !x.managed)) await scheduleRemove(ctx, p.id);
    const [sk] = await db.select({ active: s.skills.active }).from(s.skills).where(and(eq(s.skills.workspaceId, ctx.workspaceId), eq(s.skills.key, key)));
    if (sk?.active) await skillSetActive(ctx, key, false);
  }
  else if (c.target === "task") { const t = await itemGet(ctx.workspaceId, key); if (t?.status === "open") await taskCancel(ctx, key, "deleted where it lived"); }
  else if (c.target === "role") { if ((await roleList(ctx.workspaceId)).some((r) => r.key === key)) await roleRemove(ctx, key); }
}

/**
 * The pieces the sync itself runs on, which can never be kept out (or nothing would compare again): the routine
 * `sync_check` (its skill, or a timetable entry that runs it), the member that carries it, and every routine of that
 * member (its wake-up). By kind and name, from the mirror, the members and the timetable.
 */
export async function mirrorSyncPieces(workspaceId: string) {
  return (await syncParts(workspaceId)).pieces;
}

/** What the sync runs on: its pieces (`mirrorSyncPieces`) and the keys of the skills that are the sync itself. */
async function syncParts(workspaceId: string) {
  const db = await getDb();
  const [rows, roles, entries] = await Promise.all([
    db.select({ kind: s.mirrors.kind, name: s.mirrors.name, target: s.mirrors.target, targetKey: s.mirrors.targetKey }).from(s.mirrors).where(eq(s.mirrors.workspaceId, workspaceId)).limit(MIRROR_CHECK.perPlace * 5),
    db.select({ key: s.roles.key, name: s.roles.name, skillKeys: s.roles.skillKeys }).from(s.roles).where(eq(s.roles.workspaceId, workspaceId)),
    db.select({ id: s.schedules.id, skillKey: s.schedules.skillKey, roleKey: s.schedules.roleKey }).from(s.schedules).where(eq(s.schedules.workspaceId, workspaceId)).limit(1000),
  ]);
  const SYNC = "sync_check";
  // Its skill: the one keyed so, or the one the mirrored routine of that name became (a timetable entry's skill).
  const named = rows.filter((r) => r.name.toLowerCase() === SYNC);
  const syncKeys = new Set([SYNC,
    ...named.filter((r) => r.target === "skill" && r.targetKey).map((r) => r.targetKey!),
    ...entries.filter((e) => named.some((r) => r.target === "schedule" && r.targetKey === e.id) && e.skillKey).map((e) => e.skillKey!)]);
  // The member that carries it: one whose skills hold it, or one a timetable entry runs it with.
  const members = new Set([...roles.filter((r) => r.skillKeys.some((k) => syncKeys.has(k))).map((r) => r.key), ...entries.filter((e) => e.skillKey && syncKeys.has(e.skillKey) && e.roleKey).map((e) => e.roleKey!)]);
  const skills = new Set([...syncKeys, ...roles.filter((r) => members.has(r.key)).flatMap((r) => r.skillKeys)]);
  const runs = new Set(entries.filter((e) => (e.skillKey && skills.has(e.skillKey)) || (e.roleKey && members.has(e.roleKey))).map((e) => e.id));
  const pieces = rows.filter((r) =>
    r.name.toLowerCase() === SYNC
    || (r.target === "skill" && skills.has(r.targetKey ?? ""))
    || (r.target === "schedule" && runs.has(r.targetKey ?? ""))
    || (r.target === "role" && members.has(r.targetKey ?? ""))
    || (r.kind === "bot" && roles.some((x) => members.has(x.key) && x.name.toLowerCase() === r.name.toLowerCase())),
  ).map((r) => ({ kind: r.kind, name: r.name }));
  return { pieces, syncKeys };
}

/** The rhythm the sync keeps its promise with: every three hours round the clock, as the library's `sync_check`. */
export const SYNC_RHYTHM: Recurrence = { freq: "daily", time: "00:00", everyHours: 3, untilTime: "21:00" };
/**
 * How the office keeps the sync going by itself: the AI is woken for the sync once nothing was compared for
 * `wakeAfterMinutes` (before the promise runs out), at most every `nudgeEveryMinutes`, and the founder hears of it
 * once when no comparison came for `founderAfterHours` all the same.
 */
export const SYNC_KEEP = { wakeAfterMinutes: 150, nudgeEveryMinutes: 120, founderAfterHours: 6 } as const;
/** The hourly rhythm the office itself set before the promise was three hours: moved to `SYNC_RHYTHM`. */
const oldHourly = (r: Recurrence) => r.everyHours === 1 && r.time === "00:00" && r.untilTime === "23:00";
/**
 * Kept: daily, again every one to three hours round the clock, from no later than the rhythm's step after midnight
 * until no earlier than its step before it (the founder may run it more often than the office asks; a window of a
 * few evening hours is not round the clock).
 */
const rhythmKept = (r: Recurrence | null | undefined) => {
  const step = SYNC_RHYTHM.everyHours ?? 3;
  if (!r || r.freq !== "daily" || !r.everyHours || r.everyHours > step || oldHourly(r)) return false;
  const at = (t: string | undefined) => { const [h, m] = (t ?? "00:00").split(":").map(Number); return h * 60 + (m || 0); };
  return at(r.time) <= step * 60 && at(r.untilTime ?? "23:59") >= (24 - step) * 60;
};

/**
 * The office keeps its own promise instead of waiting for the AI to (called by the tick for every company with a
 * mirror): the timetable entry that runs the sync here is kept at least every three hours (`SYNC_RHYTHM`, through
 * `scheduleSave`, so a skill's entry changes through its trigger and every change is journalled with what it was);
 * once the sync is about to be due (`syncDue` `SYNC_KEEP.wakeAfterMinutes` after the last comparison instead of after
 * the promise) the co-founder's AI is woken for it (`sync.due` with the pieces still open by name, also in quiet
 * hours, which are the founder's), at most every `SYNC_KEEP.nudgeEveryMinutes`; and when no comparison came for `SYNC_KEEP.founderAfterHours` all the same,
 * the founder gets one note on the desk (`sync.stalled`), once until the AI compares again.
 */
export const syncKeep = act(async function syncKeep(ctx: Ctx, now: Date = clock()) {
  const { syncKeys } = await syncParts(ctx.workspaceId);
  let rhythm = 0, woken = false, told = false;
  for (const p of (await scheduleList(ctx.workspaceId)).filter((x) => x.active && !x.runsIn && x.skillKey && syncKeys.has(x.skillKey) && !rhythmKept(x.recurrence))) {
    await scheduleSave(ctx, { id: p.id, title: p.title, instructions: p.instructions, agent: p.agent, recurrence: SYNC_RHYTHM, skillKey: p.skillKey, roleKey: p.roleKey, accountKeys: p.accountKeys, runsIn: p.runsIn });
    rhythm++;
  }
  // Woken before the promise runs out, not after: as the sync would be due that much later.
  const early = (SYNC_PROMISE.minutes - SYNC_KEEP.wakeAfterMinutes) * 60_000;
  const due = await syncDue(ctx.workspaceId, new Date(now.getTime() + early));
  if (!due) return { rhythm, woken, told };
  const since = new Date(now.getTime() - SYNC_KEEP.nudgeEveryMinutes * 60_000);
  const lately = (await journalQuery(ctx.workspaceId, { type: "agent.*", from: since, limit: 300 })).some((e) => (e.details as { event?: string }).event === "sync.due");
  if (!lately) {
    const targets = await nudgeTargets(ctx.workspaceId, { roleKey: null });
    if (targets.length) {
      const since = due.lastCompared ? Math.floor((now.getTime() - due.lastCompared.getTime()) / 60_000) : 0;
      await nudgeAfterCommit(ctx, targets, "sync.due", null, { force: true, ...(since ? { count: since } : {}), open: due.pieces.map((p) => p.name) });
      woken = true;
    }
  }
  const last = due.lastCompared;
  const hours = last ? Math.floor((now.getTime() - last.getTime()) / 3600_000) : null;
  if (last && hours !== null && hours >= SYNC_KEEP.founderAfterHours && !(await journalQuery(ctx.workspaceId, { type: "sync.stalled", from: last, limit: 1 })).length) {
    const m = msg(ctx);
    const note = await itemCreate(ctx, { direction: "to_human", kind: "info", title: m.syncStalled(hours).slice(0, 200), body: m.syncStalledBody, refs: [{ kind: "readiness", key: "sync" }] });
    await journalWrite(ctx, "fact", m.syncStalled(hours), { hours, lastCompared: last.toISOString(), noteId: note.id }, { type: "sync.stalled", refs: [{ kind: "readiness", key: "sync" }, { kind: "item", key: note.id }] });
    told = true;
  }
  return { rhythm, woken, told };
});

/**
 * The founder keeps a piece of their AI out of the office on purpose (a bot that runs there and is none of the
 * company's business): what it became here goes as on removal (for a bot also its member here), and the piece stays
 * in the mirror as `ignored`, never imported, compared or counted again, so the sync is not held up by it. Human only;
 * `mirrorUnignore` takes it back.
 */
export const mirrorIgnore = act(async function mirrorIgnore(ctx: Ctx, input: { kind: string; name: string; livesIn?: string }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder keeps something out of the office.");
  const db = await getDb();
  const name = oneLine(input.name ?? "").slice(0, 200);
  const rows = (await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.kind, input.kind), sql`lower(${s.mirrors.name}) = ${name.toLowerCase()}`)).limit(10))
    .filter((r) => !input.livesIn || r.livesIn.toLowerCase() === input.livesIn.toLowerCase());
  if (!rows.length) throw new OpsError(`"${name}" is not known from your AI.`);
  const sync = await mirrorSyncPieces(ctx.workspaceId);
  if (sync.some((p) => p.kind === input.kind && p.name.toLowerCase() === name.toLowerCase())) throw new OpsError(msg(ctx).mirrorSyncKept(name));
  for (const row of rows.filter((r) => r.state !== IGNORED)) {
    await mirrorTargetRemove(ctx, { piece: row.kind, target: row.target, targetKey: row.targetKey });
    if (row.kind === "bot" && row.target !== "role") {
      const member = (await roleList(ctx.workspaceId)).find((r) => r.name.toLowerCase() === row.name.toLowerCase());
      if (member) await roleRemove(ctx, member.key);
    }
    await db.update(s.mirrors).set({ state: IGNORED, updatedAt: clock() }).where(eq(s.mirrors.id, row.id));
    await journalWrite(ctx, "decision", msg(ctx).mirrorIgnored(row.name, row.livesIn), { livesIn: row.livesIn, piece: row.kind, name: row.name, before: { state: row.state, target: row.target, targetKey: row.targetKey } }, { type: "mirror.ignored", refs: [{ kind: "mirror", key: row.livesIn.toLowerCase() }] });
  }
  return { name, ignored: rows.length };
});

/** Takes back `mirrorIgnore`: the piece counts as not here again, so the next sync brings it in. */
export const mirrorUnignore = act(async function mirrorUnignore(ctx: Ctx, input: { kind: string; name: string }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder takes that back.");
  const db = await getDb();
  const name = oneLine(input.name ?? "").slice(0, 200);
  const rows = await db.select().from(s.mirrors).where(and(eq(s.mirrors.workspaceId, ctx.workspaceId), eq(s.mirrors.kind, input.kind), sql`lower(${s.mirrors.name}) = ${name.toLowerCase()}`, eq(s.mirrors.state, IGNORED))).limit(10);
  if (!rows.length) throw new OpsError(`"${name}" is not kept out of the office.`);
  for (const row of rows) {
    await db.update(s.mirrors).set({ state: "missing_here", target: null, targetKey: null, updatedAt: clock() }).where(eq(s.mirrors.id, row.id));
    await journalWrite(ctx, "decision", msg(ctx).mirrorUnignored(row.name, row.livesIn), { livesIn: row.livesIn, piece: row.kind, name: row.name, before: { state: row.state, target: row.target, targetKey: row.targetKey } }, { type: "mirror.unignored", refs: [{ kind: "mirror", key: row.livesIn.toLowerCase() }] });
  }
  return { name, back: rows.length };
});

/** What the founder keeps out of the office on purpose, by kind and name: a cheap read for the desk. */
export async function mirrorIgnored(workspaceId: string) {
  const db = await getDb();
  return db.selectDistinct({ kind: s.mirrors.kind, name: s.mirrors.name }).from(s.mirrors)
    .where(and(eq(s.mirrors.workspaceId, workspaceId), eq(s.mirrors.state, IGNORED))).orderBy(asc(s.mirrors.name)).limit(50);
}

/** Where the import stands, per place and kind: imported, missing (counted there and not delivered), cut, open, with names. */
export async function importStatus(workspaceId: string, livesIn?: string) {
  const [places, counted, bots, unmeasured, leftOutAll] = await Promise.all([mirrorList(workspaceId, livesIn), mirrorTotals(workspaceId), botOnboarding(workspaceId), kpisUnmeasured(workspaceId), botsLeftOut(workspaceId)]);
  const totals = Object.keys(counted.totals).length ? counted.totals : null;
  const waiting = bots.filter((b) => b.waiting > 0);
  return {
    // Figures taken over that no routine measures: open, listed apart, since they would stay at the value of the move.
    ...(unmeasured.length ? { kpisUnmeasured: { kpis: unmeasured, how: KPI_UNMEASURED_HOW } } : {}),
    // Prompts only another bot can read: not open work of this AI, but waiting on that bot. The one sync agent asks
    // its teammate and puts the answer in itself; only a bot elsewhere connects through its own address.
    ...(waiting.length ? { waitingOnBots: waiting.map((b) => ({ bot: b.name, member: b.key, prompts: b.waiting, names: b.waitingNames.slice(0, 20), how: `Ask ${b.name} for its prompts there and put them in yourself with import_batch (type routine, member: "${b.name}"), word for word.` })) } : {}),
    places: places.map((p) => ({
      livesIn: p.livesIn, lastCheckedAt: p.lastCheckedAt,
      kinds: MIRROR_KINDS.map((k) => {
        const mine = p.pieces.filter((x) => x.kind === k);
        const counted = totals?.[k] ?? null;
        const names = (pred: (st: MirrorState) => boolean) => mine.filter((x) => pred(x.state)).map((x) => x.name);
        // Imported is what was made here, also what is still incomplete (cut, its prompt missing, differing);
        // complete is what was taken word for word or as the place gives it.
        const imported = mine.filter((x) => x.target && x.state !== "missing_here" && x.state !== "gone_there" && x.state !== IGNORED).map((x) => x.name);
        const complete = names((st) => mirrorTaken(st));
        // Each kind of gap by itself, since each asks something else: the whole text, a look whether it ends there,
        // the prompt read where it lives, or a piece that differs or is not here.
        const truncated = names((st) => st === "truncated");
        const maybeTruncated = names((st) => st === "maybe_truncated");
        const cutAtSource = names((st) => st === "cut_at_source");
        const promptMissing = names((st) => st === "text_missing");
        const open = mine.filter((x) => x.state === "differs" || x.state === "missing_here").map((x) => ({ name: x.name, state: x.state }));
        const gone = names((st) => st === "gone_there");
        // Kept out of the office by the founder: never send these again.
        const ignored = names((st) => st === IGNORED);
        const apart = [promptMissing.length && `${promptMissing.length} without prompt`, truncated.length && `${truncated.length} cut`, maybeTruncated.length && `${maybeTruncated.length} maybe cut`].filter(Boolean);
        const line = `${imported.length}${counted !== null ? ` of ${counted}` : ""} imported${apart.length ? ` (${apart.join(", ")})` : ""}`;
        // Bots there that are not the company's were left out on purpose: named, and not missing.
        const leftOut = k === "bot" ? [...leftOutAll.values()].filter((b) => b.livesIn.toLowerCase() === p.livesIn.toLowerCase()).map((b) => b.name) : [];
        const leftOutCount = k === "bot" ? leftOutAll.size : 0;
        return { kind: k, line, imported: imported.length, complete: complete.length, incomplete: imported.length - complete.length, truncated, maybeTruncated, cutAtSource, promptMissing, open, gone, ...(ignored.length ? { ignored } : {}), ...(leftOut.length ? { leftOut } : {}), missing: counted === null ? null : Math.max(0, counted - leftOutCount - mine.filter((x) => x.state !== "gone_there").length), counted };
      }).filter((k) => k.imported || k.truncated.length || k.maybeTruncated.length || k.promptMissing.length || k.open.length || k.gone.length || k.missing || k.leftOut?.length || k.ignored?.length),
    })),
    countedAt: counted.at,
    ...(totals ? {} : { note: "Nothing counted there yet: give totals (how many of each kind there are there) with a batch, so what is missing shows." }),
  };
}

/** How many lines the setup's conversation shows: the newest, oldest first. */
export const SETUP_FEED = { lines: 40, read: 150, offNames: 8 };

export type SetupLine =
  | { kind: "ai"; at: Date; by: string; text: string }
  | { kind: "files"; at: Date; by: string; files: { id: string; name: string; mime: string; size: number }[] }
  | { kind: "founder"; at: Date; text: string }
  | { kind: "knocked"; at: Date; ok: boolean; bot: string | null }
  | { kind: "delivered"; at: Date; by: string; livesIn: string; count: number; complete: boolean }
  | { kind: "checked"; at: Date; livesIn: string; count: number; inStep: number; taken: number; withOthers: number; offCount: number; off: { kind: string; name: string; state: string }[]; gone: string[] };

/**
 * The setup as a conversation for the founder to watch while running alongside: what the AI did (its own journal
 * entries since running alongside began, without the saving of single objects) and, for every `mirror.checked`,
 * what it delivered and what the platform's check found (in step, off by name, gone there). Read off the journal,
 * never stored; the platform writes no sentence of its own, the page words the checks.
 */
/**
 * Whether an access connected before the office was opened is told once that its tool list is out of date: an app
 * keeps the list it loaded first (the move's few tools), so after "Open my office" the first briefing says so. Read
 * off the `shadow.ended` entry and the access's visits (its briefings): true only for the first briefing after it.
 */
export async function toolListOutdated(workspaceId: string, accessId: string) {
  const db = await getDb();
  const [[ended], [tok]] = await Promise.all([
    db.select({ at: s.journal.at }).from(s.journal).where(and(eq(s.journal.workspaceId, workspaceId), eq(s.journal.type, "shadow.ended"))).orderBy(desc(s.journal.at)).limit(1),
    db.select({ createdAt: s.agentTokens.createdAt, visits: s.agentTokens.visits }).from(s.agentTokens).where(and(eq(s.agentTokens.workspaceId, workspaceId), eq(s.agentTokens.id, accessId))),
  ]);
  if (!ended || !tok || tok.createdAt >= ended.at) return false;
  // This briefing's own visit is noted before it is answered, so "first" means at most one visit since.
  return tok.visits.filter((v) => new Date(v) > ended.at).length <= 1;
}

/**
 * How each AI is named for the human: by the bot it said it is (its wake-up's `name`), with the AI as its place
 * ("SideOffice Sync (in Grok)"), else by the access's name. Keyed by the access's name, as actors carry it.
 */
export async function accessLabels(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ name: s.agentTokens.name, bot: s.agentTokens.nudgeBot, wake: s.agentTokens.wakeName }).from(s.agentTokens).where(eq(s.agentTokens.workspaceId, workspaceId)).limit(200);
  return new Map(rows.map((r) => [r.name, (r.bot ?? r.wake) && (r.bot ?? r.wake)!.toLowerCase() !== r.name.toLowerCase() ? `${r.bot ?? r.wake} (in ${r.name})` : r.name]));
}

export async function setupFeed(workspaceId: string, since: Date): Promise<SetupLine[]> {
  const [rows, labels] = await Promise.all([journalQuery(workspaceId, { from: since, limit: SETUP_FEED.read }).then((r) => r.reverse()), accessLabels(workspaceId)]);
  const lines: SetupLine[] = [];
  for (const e of rows) {
    const name = e.actor.startsWith("agent:") ? e.actor.slice("agent:".length) : "";
    const by = labels.get(name) ?? name;
    if (e.type === "mirror.checked") {
      const d = e.details as { livesIn: string; complete?: boolean; items?: { kind: string; name: string; state: string }[]; goneThere?: { name: string }[] };
      const items = d.items ?? [];
      lines.push({ kind: "delivered", at: e.at, by, livesIn: d.livesIn, count: items.length, complete: Boolean(d.complete) });
      lines.push({ kind: "checked", at: e.at, livesIn: d.livesIn, count: items.length, inStep: items.filter((x) => x.state === "in_step").length, taken: items.filter((x) => x.state === "present" || x.state === "cut_at_source").length, withOthers: items.filter((x) => x.state === "text_missing").length, offCount: items.filter((x) => mirrorOpen(x.state) && x.state !== "text_missing").length, off: items.filter((x) => mirrorOpen(x.state) && x.state !== "text_missing").slice(0, SETUP_FEED.offNames).map((x) => ({ kind: x.kind, name: x.name, state: x.state })), gone: (d.goneThere ?? []).slice(0, SETUP_FEED.offNames).map((x) => x.name) });
      continue;
    }
    // What the founder wrote or decided on the desk belongs to the conversation too, and so does the office knocking.
    if (e.type && e.actor.startsWith("human:") && /^inbox\.(task|request|approval)\.(created|done|declined)$/.test(e.type) && !(e.type.endsWith(".created") && !e.type.startsWith("inbox.task"))) {
      lines.push({ kind: "founder", at: e.at, text: e.summary });
      continue;
    }
    if ((e.type === "agent.nudged" || e.type === "agent.nudge_failed") && (e.details as { event?: string }).event !== "test") {
      lines.push({ kind: "knocked", at: e.at, ok: e.type === "agent.nudged", bot: (e.details as { bot?: string | null }).bot ?? null });
      continue;
    }
    if (!by || deskPlumbing(e.type)) continue;
    if (e.type === "file.stored") {
      // Files are shown, not named: pictures as a preview. Files stored one after the other by the same AI are one line.
      const d = e.details as { fileId: string; name: string; mime: string; size: number };
      const file = { id: d.fileId, name: d.name, mime: d.mime, size: d.size };
      const last = lines.at(-1);
      if (last?.kind === "files" && last.by === by) last.files.push(file);
      else lines.push({ kind: "files", at: e.at, by, files: [file] });
      continue;
    }
    // A proposal is two entries, the proposal and the approval it asks for ("Approval request: <the proposal>"): one line.
    const last = lines.at(-1);
    if (last?.kind === "ai" && last.by === by && (last.text.endsWith(`: ${e.summary}`) || e.summary.endsWith(`: ${last.text}`))) {
      if (e.summary.length > last.text.length) last.text = e.summary;
      continue;
    }
    lines.push({ kind: "ai", at: e.at, by, text: e.summary });
  }
  return lines.slice(-SETUP_FEED.lines);
}

/** What the founder can ask of the co-founder's AI with one click: a complete sync check, or to set up its own wake. */
export const SETUP_ASKS = ["sync", "wake"] as const;
export type SetupAsk = (typeof SETUP_ASKS)[number];

/**
 * One click on the desk turns into a task for the co-founder's AI in fixed words (`messages.setupAsk`): "sync" asks
 * for a complete `mirror_check` of every place now (the command centre's "check sync"), "wake" for a recurring task
 * in its own app that looks in hourly (the setup's question when it is not woken). It is an ordinary task
 * (`itemCreate`), so it is journalled, nudged where the AI has an address and shown with its state.
 */
export const setupAsk = act(async function setupAsk(ctx: Ctx, what: SetupAsk) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder asks this, on the desk.");
  if (!(SETUP_ASKS as readonly string[]).includes(what)) throw new OpsError(`Ask one of ${SETUP_ASKS.join(", ")}.`);
  const text = msg(ctx).setupAsk[what];
  return itemCreate(ctx, { direction: "to_agent", kind: "task", title: text.title, body: text.body });
});

/**
 * When the mirror counts as ready for a switch: a piece not checked for more days than `staleDays` (the weekly
 * sync_check and a day's grace), and a handover note not touched for more than `noteDays`, are gaps.
 */
/** staleDays: a piece unchecked this long is stale; noteDays: the handover note's age; lagHours: the longest a place whose routines run there may go without a sync (a daily one with some grace). */
export const READY = { staleDays: 8, noteDays: 1, lagHours: 26 };

export type ReadinessGap =
  | { key: "off"; count: number; pieces: { kind: string; name: string; state: string }[]; byState: Partial<Record<MirrorState, number>> }
  | { key: "waiting_bots"; count: number; bots: { name: string; key: string; waiting: number; docked: boolean }[] }
  | { key: "stale"; count: number }
  | { key: "routines_unchecked"; count: number }
  | { key: "silent"; count: number }
  | { key: "note_missing" }
  | { key: "note_old"; days: number }
  | { key: "unfinished"; count: number }
  | { key: "no_backup" }
  | { key: "not_woken"; silent: boolean }
  | { key: "rehearsal_none" }
  | { key: "rehearsal_old"; days: number }
  | { key: "rehearsal_missing"; count: number; missing: string[] }
  | { key: "rebuilding"; count: number; total: number; livesIn: string }
  | { key: "only_there"; count: number; pieces: { kind: string; name: string }[] }
  | { key: "gone_there"; count: number; pieces: { kind: string; name: string }[] }
  | { key: "sync_lag"; hours: number; livesIn: string };

/**
 * Whether another AI could take over now, read off what is there and never stored: the mirror as the last
 * checks left it (`mirrorList`), routines that run elsewhere and were never checked, routines that fell silent
 * (`takenOverView`), the handover note and its age, runs without a report, and whether a second AI is connected.
 * It counts and never judges; `ready` only means none of these gaps is there.
 */
export async function takeoverReadiness(workspaceId: string, now = new Date()) {
  const db = await getDb();
  const [places, taken, unfinished, tokens, [note], [boxes], ws] = await Promise.all([
    mirrorList(workspaceId, undefined, now),
    takenOverView(workspaceId, now),
    runsUnfinished(workspaceId, now),
    listAgentTokens(workspaceId),
    db.select({ updatedAt: s.docs.updatedAt }).from(s.docs).where(and(eq(s.docs.workspaceId, workspaceId), eq(s.docs.templateKey, "handoff"))).limit(1),
    db.select({ n: sql<number>`count(*)::int` }).from(s.mailboxes).where(eq(s.mailboxes.workspaceId, workspaceId)),
    getWorkspace(workspaceId),
  ]);
  const pieces = places.flatMap((p) => p.pieces).filter((p) => p.state !== "gone_there" && p.state !== IGNORED);
  // A prompt only its own bot can read waits on that bot, which takes itself over through its own address: told apart, never off.
  const bots = await botOnboarding(workspaceId);
  const waitsOnBot = new Set(bots.flatMap((b) => b.waitingNames.map((n) => `${n.toLowerCase()}`)));
  const isWaiting = (p: { state: string; name: string; kind: string }) => p.state === "text_missing" && p.kind !== "bot" && waitsOnBot.has(p.name.toLowerCase());
  const openPieces = places.flatMap((p) => p.pieces).filter((p) => (mirrorOpen(p.state) || p.state === "gone_there") && !isWaiting(p));
  // A service connected there and never made here is lost with that account, and only the founder can connect it: told apart.
  const isOnlyThere = (p: { state: string; kind: string }) => p.state === "missing_here" && p.kind === "connector";
  const onlyThere = openPieces.filter(isOnlyThere);
  // Deleted or switched off there: whether it goes here too is the founder's yes on the desk, so it never holds up the sync.
  const gonePieces = openPieces.filter((p) => p.state === "gone_there");
  const offPieces = openPieces.filter((p) => !isOnlyThere(p) && p.state !== "gone_there");
  const off = offPieces.length;
  // A new account being set up: what is not there again yet.
  const rebuild = await rebuildState(workspaceId);
  // When each place was last compared (any check or reconcile); those whose routines run there go stale, past a day and a bit.
  const synced = await Promise.all(places.map(async (p) => {
    const e = await lastComparison(workspaceId, { refs: [{ kind: "mirror", key: p.livesIn.toLowerCase() }] });
    const at = e?.at ?? p.lastCheckedAt;
    const running = taken.some((r) => r.runsIn.toLowerCase().includes(p.livesIn.toLowerCase()));
    return { livesIn: p.livesIn, at, running, hours: at ? Math.floor((now.getTime() - at.getTime()) / 3600_000) : Infinity };
  }));
  const lag = synced.filter((l) => l.running && l.hours > READY.lagHours).sort((a, b) => b.hours - a.hours)[0];
  // As of when the office holds what runs elsewhere: the oldest sync of a place where routines run, else the latest of any.
  const running = synced.filter((l) => l.running);
  const syncedAt = running.length
    ? (running.some((l) => !l.at) ? null : new Date(Math.min(...running.map((l) => l.at!.getTime()))))
    : synced.some((l) => l.at) ? new Date(Math.max(...synced.filter((l) => l.at).map((l) => l.at!.getTime()))) : null;
  const waitingBots = bots.filter((b) => b.waiting > 0);
  // Only what still runs elsewhere goes stale: what was moved in lives here and needs no check again.
  const elsewhere = new Set(taken.map((r) => r.scheduleId));
  const stale = pieces.filter((p) => p.daysSinceCheck > READY.staleDays && p.target?.kind === "schedule" && elsewhere.has(p.target.key ?? "")).length;
  // An entry is held against its routine when the routine's piece points at it, or at the skill it runs (an imported routine).
  const checkedSchedules = new Set(pieces.filter((p) => p.target?.kind === "schedule").map((p) => p.target!.key));
  const checkedSkills = new Set(pieces.filter((p) => p.target?.kind === "skill").map((p) => p.target!.key));
  const unchecked = taken.filter((r) => !checkedSchedules.has(r.scheduleId) && !(r.skillKey && checkedSkills.has(r.skillKey))).length;
  const silent = taken.filter((r) => r.silentSince).length;
  const noteDays = note ? Math.floor((now.getTime() - note.updatedAt.getTime()) / 86400_000) : null;
  const able = tokens.filter((t) => !t.roleKey && !t.scope && !t.invitationId && t.access === "write");
  // Once a second AI is there, only a rehearsal shows that it could carry on: the latest one counts, and only while fresh.
  const rehearsal = able.length >= 2 ? (await rehearsalList(workspaceId)).find((r) => r.answeredAt) : undefined;
  // The mirror stays fresh only if the AI doing the work comes by itself: a wake it reported, and visits that bear it out.
  const lead = ws.primaryAccessId ? null : await alongsideLead(workspaceId);
  const working = able.filter((t) => (ws.primaryAccessId ? t.id === ws.primaryAccessId : !lead || t.id === lead.id));
  // A wake-up address that answered its last knock counts too: the platform wakes it then, with every message and check-in.
  const reach = places.length ? await accessReach(workspaceId, now) : null;
  const knocked = working.some((t) => reachWoken(reach?.get(t.id)));
  const woken = !places.length ? undefined : knocked ? { state: "nudged" as const } : wakeState(working, null, now);
  const rehearsalDays = rehearsal?.answeredAt ? Math.floor((now.getTime() - rehearsal.answeredAt.getTime()) / 86400_000) : null;
  const gaps: ReadinessGap[] = [
    ...(off ? [(() => {
      // Each kind of gap by itself (cut, perhaps cut, prompt missing, differs, not here, gone there), since each asks something else.
      const byState = Object.fromEntries(MIRROR_STATES.map((st) => [st, offPieces.filter((p) => p.state === st).length]).filter(([, n]) => n)) as Partial<Record<MirrorState, number>>;
      // Every name, so the AI can work through them all (the office shows the first few with the count).
      const shown = offPieces.slice(0, MIRROR_CHECK.perPlace);
      return { key: "off" as const, count: off, pieces: shown.map((p) => ({ kind: p.kind, name: p.name, state: p.state })), byState };
    })()] : []),
    ...(waitingBots.length ? [{ key: "waiting_bots" as const, count: waitingBots.reduce((n, b) => n + b.waiting, 0), bots: waitingBots.map((b) => ({ name: b.name, key: b.key, waiting: b.waiting, docked: b.docked })) }] : []),
    ...(stale ? [{ key: "stale" as const, count: stale }] : []),
    ...(unchecked ? [{ key: "routines_unchecked" as const, count: unchecked }] : []),
    ...(silent ? [{ key: "silent" as const, count: silent }] : []),
    ...(noteDays === null ? [{ key: "note_missing" as const }] : noteDays > READY.noteDays ? [{ key: "note_old" as const, days: noteDays }] : []),
    ...(unfinished.length ? [{ key: "unfinished" as const, count: unfinished.length }] : []),
    ...(able.length < 2 ? [{ key: "no_backup" as const }] : []),
    ...(woken === null || woken?.state === "silent" ? [{ key: "not_woken" as const, silent: Boolean(woken) }] : []),
    ...(rebuild && !rebuild.done ? [{ key: "rebuilding" as const, count: rebuild.open.length, total: rebuild.total, livesIn: rebuild.livesIn }] : []),
    ...(gonePieces.length ? [{ key: "gone_there" as const, count: gonePieces.length, pieces: gonePieces.slice(0, MIRROR_CHECK.perPlace).map((p) => ({ kind: p.kind, name: p.name })) }] : []),
    ...(onlyThere.length ? [{ key: "only_there" as const, count: onlyThere.length, pieces: onlyThere.slice(0, MIRROR_CHECK.perPlace).map((p) => ({ kind: p.kind, name: p.name })) }] : []),
    ...(lag ? [{ key: "sync_lag" as const, hours: Number.isFinite(lag.hours) ? lag.hours : -1, livesIn: lag.livesIn }] : []),
    ...(able.length < 2 ? [] : !rehearsal ? [{ key: "rehearsal_none" as const }] : rehearsalDays! > REHEARSAL.freshDays ? [{ key: "rehearsal_old" as const, days: rehearsalDays! }] : rehearsal.missing.length ? [{ key: "rehearsal_missing" as const, count: rehearsal.missing.length, missing: rehearsal.missing }] : []),
  ];
  return {
    ready: gaps.length === 0,
    gaps,
    places: places.map((p) => ({ livesIn: p.livesIn, lastCheckedAt: p.lastCheckedAt, pieces: p.pieces.filter((x) => x.state !== "gone_there").length, inStep: p.counts.in_step, present: p.counts.present, off: p.counts.differs + p.counts.missing_here + p.counts.gone_there + p.counts.truncated + p.counts.maybe_truncated + p.counts.text_missing })),
    noteUpdatedAt: note?.updatedAt ?? null,
    // As of when the office holds what runs elsewhere (`syncBacklog`); null while nothing was ever compared.
    syncedAt,
    // What a sync has to put right before the office holds everything: pieces off and pieces not set up again in a new account.
    unsynced: off + (rebuild && !rebuild.done ? rebuild.open.length : 0),
    onlyThere: onlyThere.length,
    // Whether mail comes in here directly, without the AI as its messenger: a mailbox connected. Told, never a gap.
    mailDirect: (boxes?.n ?? 0) > 0,
    // Figures nothing is told to measure: told beside the gaps, never one, since an AI that takes over runs the skills and these are in none.
    kpisUnmeasured: await kpisUnmeasured(workspaceId),
  };
}

/** What the agent is told of a gap, so it can close the ones that are its to close. */
const READINESS_DO: Record<ReadinessGap["key"], string> = {
  off: "Put right what import_status lists as missing, differing, cut or perhaps cut: send each again with import_batch, in full. A prompt you cannot read (another bot's): ask that bot for it (it is your teammate in the same app: write to it there) and put its answer in yourself with import_batch (type routine, member: its name), word for word; until then it waits on that bot, is not open and does not hold up the office.",
  waiting_bots: "Prompts only their own bot can read wait on that bot (bots). You are the one sync agent here: ask that bot for it (it is your teammate in the same app: write to it there) and put its answer in yourself with import_batch (type routine, member: its name), word for word; until then it waits on that bot, is not open and does not hold up the office. Only a bot that runs in another installation or on another platform connects through its own address, which the founder gives it on the desk.",
  stale: "Pieces that still run elsewhere were not checked lately: send each again with import_batch (import_status says which).",
  routines_unchecked: "Timetable entries that run elsewhere (runs_in) were never held against their routine: send each routine with import_batch (type routine, its prompt word for word).",
  silent: "Mirrored routines stopped reporting (takenOver, silentSince): make them report again.",
  note_missing: "There is no handover note: add it (knowledge_add handoff) and keep it current.",
  note_old: "The handover note is out of date: bring it up to date now (knowledge_write).",
  unfinished: "Finish the runs left without a report (timetable_due, unfinished).",
  no_backup: "No second AI is connected as a backup; only the founder can connect one. It does not hold up opening the office. Mention it once, not every time.",
  not_woken: "You are not woken regularly, so the mirror goes stale between the founder's messages. Set up a recurring task in your own app that fetches your briefing at least daily, run it once, and report it with timetable_wake. If your app cannot, tell the founder once.",
  rehearsal_none: "The backup AI never rehearsed taking over; only the founder starts a rehearsal (Settings › AI & access). Mention it once, not every time.",
  rehearsal_old: "The last rehearsal is out of date; only the founder starts a new one (Settings › AI & access). Mention it once.",
  rebuilding: "The founder moved this company to a new account (rebuild): set up again there what ran in the old one, with mirror_rebuild, and check each piece in with mirror_check.",
  gone_there: "Pieces deleted or switched off there (gone_there) wait on the founder's yes on the desk to remove them here too; nothing for you to do but not to send them again.",
  only_there: "Services connected there were never made here (only_there): they would be lost with that account. Put each in with import_batch (type connector) so the office knows it; signing in again in a new account is the founder's, so name them to the founder once.",
  sync_lag: "The place whose routines run there was not compared lately (hours, -1 = never): compare now with mirror_reconcile, and keep the sync_check rhythm going.",
  rehearsal_missing: "In its rehearsal the backup AI named what it was missing (missing): put each into this company (Knowledge, the handover note, the timetable, a skill), then tell the founder in one sentence that a new rehearsal can show whether it is enough. Only a rehearsal with nothing missing closes this.",
};
export const readinessTodo = (gaps: ReadinessGap[]) => gaps.map((g) => ({ ...g, do: READINESS_DO[g.key] }));

/**
 * A rehearsal: the founder asks an AI that is not the one doing the work to read everything as if it took over
 * tomorrow, change nothing, and answer in a fixed shape. What it misses is the one check of completeness that does
 * not rest on the AI that mirrored. Fresh for `freshDays`; each list holds at most `items` points of `itemChars`.
 */
export const REHEARSAL = { freshDays: 30, items: 30, itemChars: 500 };

export const REHEARSE = [
  "The founder asks you to rehearse taking over: imagine the AI doing the work is gone tomorrow and you go on in its place.",
  "Read everything as if it were your first day: this briefing, the plan, the handover note, the timetable with its entries (timetable_list), the skills you would run (skill_get), Knowledge, open projects and tasks, the accounts, and what was mirrored from the other AI (mirror_list).",
  "Change nothing: no saving, no runs, no answers on the desk, no mail. The platform counts what your access changes while the rehearsal is open and shows the founder that count.",
  "Then answer once with desk_rehearsal: tomorrow (what you would do tomorrow, in order, each in one sentence), missing (what you would need and could not find here: a fact, a sign-in, a step of a routine, where something lives; empty if nothing) and unclear (what you found but do not understand). Be concrete: name the entry, skill, account or document. Saying nothing is missing when something is helps nobody.",
].join(" ");

/** The rehearsals asked of each access, newest first: when asked, when answered, the three lists, and how much the access changed meanwhile. */
export async function rehearsalList(workspaceId: string) {
  const [asked, answered] = await Promise.all([journalQuery(workspaceId, { type: "rehearsal.asked", limit: 50 }), journalQuery(workspaceId, { type: "rehearsal.answered", limit: 50 })]);
  const answers = new Map(answered.map((e) => [String((e.details as { rehearsal: number }).rehearsal), e]));
  return asked.map((e) => {
    const d = e.details as { tokenId: string; name: string };
    const a = answers.get(String(e.id));
    const x = (a?.details ?? {}) as { tomorrow?: string[]; missing?: string[]; unclear?: string[]; changed?: number };
    return { id: String(e.id), accessId: d.tokenId, name: d.name, askedAt: e.at, answeredAt: a?.at ?? null, tomorrow: x.tomorrow ?? [], missing: x.missing ?? [], unclear: x.unclear ?? [], changed: x.changed ?? 0 };
  });
}

/** The open rehearsal of one access, if there is one. */
export async function rehearsalOpen(workspaceId: string, accessId: string) {
  return (await rehearsalList(workspaceId)).find((r) => r.accessId === accessId && !r.answeredAt) ?? null;
}

/**
 * The founder starts a rehearsal for an AI connected as the co-founder that is not the one it thinks with now.
 * One open per access; it is nudged where it has an address, else the founder tells it in its app.
 */
export const rehearsalStart = act(async function rehearsalStart(ctx: Ctx, accessId: string) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder starts a rehearsal.");
  const tokens = (await listAgentTokens(ctx.workspaceId)).filter((t) => !t.roleKey && !t.scope && !t.invitationId && t.access === "write");
  const t = tokens.find((x) => x.id === accessId);
  if (!t) throw new OpsError("Choose an AI connected as your co-founder with full access.");
  if (tokens.length < 2) throw new OpsError("Connect a second AI first: a rehearsal is for the one that would take over.");
  const primary = await cofounderPrimary(ctx.workspaceId);
  if (primary?.id === accessId) throw new OpsError("This is the AI your co-founder thinks with now; rehearse with the other one.");
  const open = await rehearsalOpen(ctx.workspaceId, accessId);
  if (open) return open;
  const entry = await journalWrite(ctx, "action", msg(ctx).rehearsalAsked(t.name), { tokenId: t.id, name: t.name }, { type: "rehearsal.asked", refs: [{ kind: "access", key: t.id }] });
  const targets = (await nudgeTargets(ctx.workspaceId, {})).filter((x) => x.id === accessId);
  await nudgeAfterCommit(ctx, targets, "rehearsal", { id: String(entry.id), title: msg(ctx).rehearsalAsked(t.name) }, { force: true });
  return { id: String(entry.id), accessId: t.id, name: t.name, askedAt: entry.at, answeredAt: null, tomorrow: [], missing: [], unclear: [], changed: 0 };
});

/**
 * The AI's answer to its rehearsal, in a fixed shape. The platform keeps it without judging it, and counts the
 * entries that access wrote while the rehearsal was open, so the founder sees whether it changed anything.
 */
export const rehearsalAnswer = act(async function rehearsalAnswer(ctx: Ctx, a: { tomorrow: string[]; missing: string[]; unclear: string[] }) {
  if (!ctx.actor.startsWith("agent:") || !ctx.accessId) throw new OpsError("A rehearsal is answered by the AI it was asked of.");
  const open = await rehearsalOpen(ctx.workspaceId, ctx.accessId);
  if (!open) throw new OpsError("No rehearsal is open for you. Only the founder starts one.");
  const clean = (l: string[] | undefined) => (l ?? []).map((x) => String(x).trim()).filter(Boolean);
  const lists = { tomorrow: clean(a.tomorrow), missing: clean(a.missing), unclear: clean(a.unclear) };
  for (const [k, l] of Object.entries(lists)) {
    if (l.length > REHEARSAL.items) throw new OpsError(`At most ${REHEARSAL.items} points in ${k}.`);
    if (l.some((x) => x.length > REHEARSAL.itemChars)) throw new OpsError(`Each point at most ${REHEARSAL.itemChars} characters.`);
  }
  if (!lists.tomorrow.length) throw new OpsError("Say what you would do tomorrow (tomorrow): at least one point.");
  const db = await getDb();
  const wrote = await db.select({ id: s.journal.id }).from(s.journal).where(and(eq(s.journal.workspaceId, ctx.workspaceId), eq(s.journal.actor, ctx.actor), gte(s.journal.at, open.askedAt), sql`not starts_with(coalesce(${s.journal.type}, ''), 'rehearsal.')`)).limit(1000);
  await journalWrite(ctx, "fact", msg(ctx).rehearsalAnswered(open.name, lists.missing.length, lists.unclear.length, wrote.length), { rehearsal: Number(open.id), tokenId: ctx.accessId, tomorrow: lists.tomorrow.map(freeText), missing: lists.missing.map(freeText), unclear: lists.unclear.map(freeText), changed: wrote.length }, { type: "rehearsal.answered", refs: [{ kind: "access", key: ctx.accessId }] });
  return { ack: msg(ctx).rehearsalAck, missing: lists.missing.length, changed: wrote.length };
});

/**
 * The rhythm the co-founder comes in, read off when it fetched its briefing: its latest three visits or more
 * whose gaps are about the same, at most a day apart. Then how often, when it is due next, and whether it is overdue. Null when
 * there is no rhythm: it comes only when someone writes to it. Visits within `WAKE.promptedMs` after something prompted
 * them (a knock, the founder writing to it) do not count: they answer, they are not its pulse.
 */
export function visitRhythm(times: Date[], now = new Date(), prompted: Date[] = []) {
  const seen: number[] = [];
  for (const t of times.map((d) => d.getTime()).sort((a, b) => a - b)) if (!seen.length || t - seen[seen.length - 1] > WAKE.sameVisitMs) seen.push(t);
  // A visit that answered a knock or the founder's message says nothing about the pulse it comes in by itself.
  const asked = prompted.map((d) => d.getTime());
  const visits = seen.filter((v) => !asked.some((a) => v >= a && v - a <= WAKE.promptedMs));
  const latest = seen[seen.length - 1];
  // Only the latest run of gaps about as long as the last one counts: a rhythm begun today is not undone by a visit last week.
  const all = visits.slice(1).map((t, n) => t - visits[n]);
  const last = all[all.length - 1];
  const gaps: number[] = [];
  for (let n = all.length - 1; n >= 0 && gaps.length < 5 && all[n] >= 0.6 * last && all[n] <= 1.6 * last; n--) gaps.push(all[n]);
  if (gaps.length < 2) return null;
  const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  if (median > 26 * 3600_000) return null;
  // A prompted visit in between does not move the pulse: the next beat is the first one after the latest visit.
  const beat = visits[visits.length - 1];
  const next = new Date(beat + median * Math.max(1, Math.ceil((latest - beat + 1) / median)));
  return { everyMinutes: Math.round(median / 60_000), next, late: now.getTime() > next.getTime() + Math.max(median / 2, 10 * 60_000) };
}

// ---------- A new account of the same AI: setting up again what ran there ----------

/**
 * What has to be set up again in a new account of the AI things were mirrored from: what runs there (bots, their
 * groups, routines, procedures and the services connected there), not what was moved in and lives here (tasks,
 * pages, memories, contacts, figures). `page`: at most this many pieces in one answer of `mirror_rebuild`.
 */
export const REBUILD = { kinds: ["bot", "group", "routine", "procedure", "connector"] as readonly string[], page: 25 };
/** A piece counts as set up again once a check after the change found it there as it is here (or present, where nothing is compared). */
const REBUILT_STATES: ReadonlySet<string> = new Set(["in_step", "present", "cut_at_source"]);

/** What the AI of the new account is told to do, in its briefing and with `mirror_rebuild`. */
export const REBUILD_DO = "The founder moved this company to a new account of the AI it ran in (rebuild). Everything the co-founder knows is here; what ran in the old account (bots, their groups, routines, procedures, connected services) has to be set up again in the new one. Fetch it with mirror_rebuild (a page at a time): make each bot, group, routine and procedure in your app word for word as given (a routine with its rhythm and the bot that runs it), then check each in with mirror_check (its text as it now is in your app, and target as given), so the office sees it there again. Connected services only the founder can sign in to again: a task on the desk names them; check each in once it is connected. Nothing is proposed for removal while a piece is still to be set up (refused in mirror_reconcile, kept in a complete mirror_check).";

/**
 * Where setting up a new account stands, read off the latest `cofounder.account_changed` entry and the mirror,
 * never stored: every piece of `REBUILD.kinds` of that place, and whether a check since the change found it again.
 * Null when no account was ever changed; `done` once nothing is open.
 */
export async function rebuildState(workspaceId: string) {
  const [e] = await journalQuery(workspaceId, { type: "cofounder.account_changed", limit: 1 });
  if (!e) return null;
  const d = e.details as { livesIn: string; tokenId: string; name: string };
  const since = e.at;
  const [place] = await mirrorList(workspaceId, d.livesIn);
  const pieces = (place?.pieces ?? []).filter((p) => REBUILD.kinds.includes(p.kind) && p.state !== "gone_there" && p.state !== "moved" && p.state !== IGNORED);
  const open = pieces.filter((p) => !(p.checkedAt >= since && REBUILT_STATES.has(p.state)));
  return { livesIn: place?.livesIn ?? d.livesIn, since, accessId: d.tokenId, name: d.name, total: pieces.length, rebuilt: pieces.length - open.length, open: open.map((p) => ({ kind: p.kind, name: p.name, state: p.state })), done: open.length === 0 };
}

/** The pieces of a place still to be set up in its new account, by kind and name (lower case), or null when none is being set up. */
async function rebuildOpen(workspaceId: string, livesIn: string) {
  const rb = await rebuildState(workspaceId);
  if (!rb || rb.done || rb.livesIn.toLowerCase() !== livesIn.toLowerCase()) return null;
  return new Set(rb.open.map((p) => `${p.kind}\u0000${p.name.toLowerCase()}`));
}

/**
 * The founder says the company moved to a new account of the AI it ran in (the old one is gone, or its allowance
 * moved): the new account's access carries on as the co-founder (`cofounderSwitch`), the old accesses named are
 * revoked, and the services connected there become a task for the founder, since only they can sign in. From then
 * on `rebuildState` counts what is set up again, `mirror_rebuild` hands it over word for word, and nothing still to
 * be set up is proposed for removal. Only a human.
 */
export const aiAccountChange = act(async function aiAccountChange(ctx: Ctx, input: { livesIn: string; to: string; from?: string[] }) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the founder says that the account changed.");
  const livesIn = oneLine(input.livesIn ?? "").slice(0, 60);
  const [place] = livesIn ? await mirrorList(ctx.workspaceId, livesIn) : [];
  if (!place) throw new OpsError("Nothing was mirrored from there: name the place things were mirrored from.");
  const tokens = await listAgentTokens(ctx.workspaceId, { all: true });
  const next = tokens.find((t) => t.id === input.to);
  if (!next) throw new OpsError("Choose the access of the new account.");
  if (next.scope || next.roleKey || next.invitationId || next.access !== "write") throw new OpsError("The new account's access must be one that can be the co-founder: not a member's, not narrowed, allowed to write.");
  const old = [...new Set(input.from ?? [])].filter((id) => id !== next.id).map((id) => tokens.find((t) => t.id === id));
  if (old.some((t) => !t)) throw new OpsError("No such access among the old ones.");
  const gone = old.filter((t): t is NonNullable<typeof t> => Boolean(t));
  const before = await cofounderPrimary(ctx.workspaceId);
  for (const t of gone) await revokeAgentToken(ctx, t.id);
  await cofounderSwitch(ctx, next.id);
  const connectors = place.pieces.filter((p) => p.kind === "connector" && p.state !== "gone_there" && p.state !== "moved" && p.state !== IGNORED).map((p) => p.name);
  const m = msg(ctx);
  const item = connectors.length ? await itemCreate(ctx, { direction: "to_human", kind: "task", title: m.rebuildConnectorsTitle(place.livesIn), body: m.rebuildConnectorsBody(place.livesIn, connectors.slice(0, 40)), refs: [{ kind: "mirror", key: place.livesIn.toLowerCase() }] }) : null;
  await journalWrite(ctx, "decision", m.accountChanged(place.livesIn, next.name, gone.map((t) => t.name)), {
    livesIn: place.livesIn, tokenId: next.id, name: next.name, revoked: gone.map((t) => ({ tokenId: t.id, name: t.name })), connectors, ...(item ? { itemId: item.id } : {}),
    before: { primary: before ? { tokenId: before.id, name: before.name } : null },
  }, { type: "cofounder.account_changed", refs: [{ kind: "mirror", key: place.livesIn.toLowerCase() }, { kind: "access", key: next.id }, ...gone.map((t) => ({ kind: "access", key: t.id })), ...(item ? [{ kind: "item", key: item.id }] : [])] });
  const state = await rebuildState(ctx.workspaceId);
  return { livesIn: place.livesIn, toRebuild: state?.total ?? 0, ...(item ? { itemId: item.id } : {}) };
});

/**
 * What to set up in a new account of a place, word for word: every piece of `REBUILD.kinds` with what it is kept as
 * here, its text from here (never the text the old account had, which may be gone), and for a routine the rhythm
 * and member of its timetable entry; during a rebuild, whether it is set up again. The place is the one being
 * rebuilt, else the one given, else the only one. Only reads.
 */
export async function mirrorRebuildList(workspaceId: string, livesIn?: string) {
  const rb = await rebuildState(workspaceId);
  const all = await mirrorList(workspaceId);
  const want = livesIn?.trim() || (rb && !rb.done ? rb.livesIn : "") || (all.length === 1 ? all[0].livesIn : "");
  const place = all.find((p) => p.livesIn.toLowerCase() === want.toLowerCase());
  if (!place) throw new OpsError(all.length ? `Name the place (livesIn): ${all.map((p) => p.livesIn).join(", ")}.` : "Nothing was mirrored yet.");
  const open = await rebuildOpen(workspaceId, place.livesIn);
  const pieces = place.pieces.filter((p) => REBUILD.kinds.includes(p.kind) && p.state !== "gone_there" && p.state !== "moved" && p.state !== IGNORED);
  const db = await getDb();
  const ids = pieces.filter((p) => p.target?.kind === "schedule" && UUID_RE.test(p.target.key ?? "")).map((p) => p.target!.key!);
  const skills = pieces.filter((p) => p.target?.kind === "skill").map((p) => p.target!.key!);
  const entries = ids.length || skills.length ? await db.select({ id: s.schedules.id, title: s.schedules.title, recurrence: s.schedules.recurrence, skillKey: s.schedules.skillKey, roleKey: s.schedules.roleKey, runsIn: s.schedules.runsIn, active: s.schedules.active }).from(s.schedules)
    .where(and(eq(s.schedules.workspaceId, workspaceId), sql`(${ids.length ? inArray(s.schedules.id, ids) : sql`false`} or ${skills.length ? inArray(s.schedules.skillKey, skills) : sql`false`})`)).limit(MIRROR_CHECK.perPlace) : [];
  const items = [];
  for (const p of pieces) {
    const local = p.target?.key ? await mirrorLocal(workspaceId, p.target.kind as MirrorTarget, p.target.key) : { exists: false };
    const entry = p.target?.kind === "schedule" ? entries.find((e) => e.id === p.target!.key) : p.target?.kind === "skill" ? entries.find((e) => e.skillKey === p.target!.key && e.runsIn) ?? entries.find((e) => e.skillKey === p.target!.key) : undefined;
    items.push({
      kind: p.kind, name: p.name, ...(p.target ? { target: p.target } : {}), ...(local.text !== undefined ? { text: local.text } : {}),
      ...(entry ? { routine: { entryId: entry.id, title: entry.title, rhythm: entry.recurrence, member: entry.roleKey, active: entry.active } } : {}),
      ...(p.kind === "connector" ? { signIn: "founder" } : {}),
      ...(open ? { rebuilt: !open.has(`${p.kind}\u0000${p.name.toLowerCase()}`) } : {}),
    });
  }
  return { livesIn: place.livesIn, ...(rb && !rb.done && open ? { rebuild: { since: rb.since, total: rb.total, rebuilt: rb.rebuilt } } : {}), do: REBUILD_DO, items };
}

// ---------- Measuring whether another AI could take over, over time ----------

/** How far back the history of takeover readiness is shown, and how many entries are read for it at most. */
export const READINESS_HISTORY = { days: 30, entries: 2000 };

/**
 * What a readiness is, for comparing two measurements: ready, or the kinds of gap with their counts, so the latest
 * entry says what is open as of the last measurement (the desk's status reads it instead of measuring live).
 */
/** How many names of open pieces a measured gap keeps, so the founder sees what it hangs on. */
const GAP_NAMES = 5;
/** A gap as the journal keeps it: its kind, its count, and for pieces the first few by kind and name (`names` in older entries). */
type MeasuredGap = { key: string; count?: number; pieces?: { kind: string; name: string }[]; names?: string[] };
const gapMeasured = (g: ReadinessGap): MeasuredGap => ({
  key: g.key,
  ...("count" in g ? { count: g.count } : {}),
  ...("pieces" in g && Array.isArray(g.pieces) ? { pieces: g.pieces.slice(0, GAP_NAMES).map((p) => ({ kind: p.kind, name: p.name })) } : {}),
});
/** The names of a measured gap's pieces, from either shape. */
export const gapNames = (g: MeasuredGap) => g.pieces?.map((p) => p.name) ?? g.names ?? [];
const readinessSig = (r: { ready: boolean; gaps: MeasuredGap[] }) => (r.ready ? "ready" : r.gaps.map((g) => `${g.key}:${g.count ?? ""}:${(g.pieces ?? []).map((p) => `${p.kind}/${p.name}`).join("|")}`).sort().join(","));

/**
 * Measures takeover readiness and journals it (`readiness.changed`) only when it changed: ready or not, or which
 * kinds of gap. Called by the tick for every company with a mirror, so the history shows when the company could
 * be taken over and when not, honestly, also when nobody looked.
 */
export const readinessMeasure = act(async function readinessMeasure(ctx: Ctx, now: Date = new Date()) {
  const r = await takeoverReadiness(ctx.workspaceId, now);
  const [last] = await journalQuery(ctx.workspaceId, { type: "readiness.changed", limit: 1 });
  const before = last?.details as { ready: boolean; gaps: MeasuredGap[] } | undefined;
  const gaps = r.gaps.map(gapMeasured);
  if (before && readinessSig(before) === readinessSig({ ready: r.ready, gaps })) return { changed: false, ready: r.ready };
  await journalWrite(ctx, "observation", msg(ctx).readinessChanged(r.ready, gaps.length), { ready: r.ready, gaps, before: before ? { ready: before.ready, gaps: before.gaps } : null }, { type: "readiness.changed", refs: [{ kind: "readiness", key: "takeover" }] });
  return { changed: true, ready: r.ready };
});

/** Every company with something mirrored: the ones the tick measures. */
export async function readinessWorkspaces() {
  const db = await getDb();
  return (await db.selectDistinct({ id: s.mirrors.workspaceId }).from(s.mirrors).limit(1000)).map((r) => r.id);
}

/** The tick's part: each company with a mirror measured, one after the other; what fails is logged and tried next time. */
export async function readinessTick(now = new Date()) {
  let changed = 0;
  for (const workspaceId of await readinessWorkspaces()) {
    const locale = await getWorkspace(workspaceId).then((w) => w.locale as Ctx["locale"], () => undefined);
    const r = await readinessMeasure({ workspaceId, actor: "system", locale }, now).catch((e) => (console.error("readiness", workspaceId, e), null));
    if (r?.changed) changed++;
    await syncMeasure({ workspaceId, actor: "system", locale }, now).catch((e) => console.error("sync", workspaceId, e));
    await syncKeep({ workspaceId, actor: "system", locale }, now).catch((e) => console.error("sync keep", workspaceId, e));
  }
  return { changed };
}

/**
 * The history of takeover readiness over the last `days`, read off the `readiness.changed` entries: the stretches
 * ready and not, one cell per day (the share of its measured time that was ready, null where nothing was measured
 * yet), the share of the whole measured time, and since when the latest state holds. Null before the first measurement.
 */
export async function readinessHistory(workspaceId: string, days: number = READINESS_HISTORY.days, now = new Date()) {
  const from = new Date(now.getTime() - days * 86400_000);
  const [inside, [prior]] = await Promise.all([
    journalQuery(workspaceId, { type: "readiness.changed", from, limit: READINESS_HISTORY.entries, oldestFirst: true }),
    journalQuery(workspaceId, { type: "readiness.changed", to: from, limit: 1 }),
  ]);
  const marks = [...(prior ? [{ at: from, details: prior.details }] : []), ...inside.map((e) => ({ at: e.at, details: e.details }))]
    .map((e) => ({ at: e.at, ready: Boolean((e.details as { ready?: boolean }).ready), gaps: ((e.details as { gaps?: { key: string; count?: number }[] }).gaps ?? []) }));
  if (!marks.length) return null;
  const stretches = marks.map((m, n) => ({ from: m.at, to: marks[n + 1]?.at ?? now, ready: m.ready, gaps: m.gaps }));
  const overlap = (a: Date, b: Date, c: Date, d: Date) => Math.max(0, Math.min(b.getTime(), d.getTime()) - Math.max(a.getTime(), c.getTime()));
  const cells = Array.from({ length: days }, (_, n) => {
    const start = new Date(from.getTime() + n * 86400_000), end = new Date(start.getTime() + 86400_000);
    const measured = stretches.reduce((t, x) => t + overlap(x.from, x.to, start, end), 0);
    const ready = stretches.filter((x) => x.ready).reduce((t, x) => t + overlap(x.from, x.to, start, end), 0);
    return { end, share: measured ? ready / measured : null, measured: measured / 86400_000 };
  });
  const total = stretches.reduce((t, x) => t + (x.to.getTime() - x.from.getTime()), 0);
  const readyMs = stretches.filter((x) => x.ready).reduce((t, x) => t + (x.to.getTime() - x.from.getTime()), 0);
  const latest = stretches[stretches.length - 1];
  const lastReady = [...stretches].reverse().find((x) => x.ready);
  return {
    measuredSince: marks[0].at, ready: latest.ready, since: latest.from, gaps: latest.gaps, share: total ? readyMs / total : null,
    lastReadyAt: lastReady ? lastReady.to : null, changes: inside.length, days: cells,
    stretches: stretches.map((x) => ({ from: x.from, to: x.to, ready: x.ready, gaps: x.gaps.map((g) => g.key) })),
  };
}

// ---------- How far the office lags behind the AI it mirrors ----------

/**
 * The promise of switching an AI's account: what runs elsewhere is in the office as of at most `minutes` ago, so
 * a new account carries on from there. `days` of history are shown, reading at most `entries` entries.
 */
export const SYNC_PROMISE = { minutes: 180, days: 7, entries: 1000, bucketHours: 3 };

const cleanOf = (e: { details: unknown } | undefined) => {
  const at = (e?.details as { cleanAt?: string } | undefined)?.cleanAt;
  return at ? new Date(at) : null;
};

/**
 * How far the office lags behind what runs in the AI's own app, now, in minutes: the time since the office last
 * held all of it (`cleanAt`), a sync that left nothing open. While a sync leaves pieces open, the backlog goes on
 * growing from the last clean one; while nothing was ever clean it is null. What only the founder can bring over
 * (services connected only there) is told beside it, never part of it. Read live, never stored; null where nothing
 * is mirrored.
 */
export async function syncBacklog(workspaceId: string, now = new Date(), opts: { measured?: boolean } = {}) {
  if (opts.measured) return syncBacklogMeasured(workspaceId, now);
  const [r, [last]] = await Promise.all([
    takeoverReadiness(workspaceId, now),
    journalQuery(workspaceId, { type: "sync.clean", limit: 1 }),
  ]);
  if (!r.places.length) return null;
  const cleanAt = r.unsynced === 0 && r.syncedAt ? r.syncedAt : cleanOf(last);
  const minutes = cleanAt ? Math.max(0, Math.floor((now.getTime() - cleanAt.getTime()) / 60_000)) : null;
  return {
    cleanAt, syncedAt: r.syncedAt, minutes, open: r.unsynced, onlyThere: r.onlyThere,
    kept: minutes !== null && minutes <= SYNC_PROMISE.minutes,
    gaps: r.gaps.map(gapMeasured), measuredAt: now,
  };
}

/**
 * The latest (or, `oldestFirst`, the first) comparison with the AI's app: a check or a reconcile the AI made, never
 * what the founder did to the mirror (kept out, removed, taken back), which compares nothing.
 */
async function lastComparison(workspaceId: string, q: { refs?: { kind: string; key: string }[]; from?: Date; to?: Date; oldestFirst?: boolean } = {}) {
  const found = (await Promise.all(["mirror.checked", "mirror.reconciled"].map((type) => journalQuery(workspaceId, { ...q, type, limit: 1 })))).flat();
  return found.sort((a, b) => (q.oldestFirst ? a.at.getTime() - b.at.getTime() : b.at.getTime() - a.at.getTime()))[0];
}

/** What the AI doing the work is told while the office lags behind it past the promise (`syncDue`). */
export const SYNC_BEHIND_DO = "Sync now and keep it every three hours. 1) Compare: mirror_reconcile with the delta since your last sync (an empty list when nothing changed), or mirror_check for every piece; a bot or routine switched off or replaced there counts as deleted. 2) Put right what is open (pieces names each, with where it differs: send it again in full with mirror_check, and bring what runs there in with import_batch, in full; import_status lists all). 3) Run sync_check every three hours in your own app as well (its scheduled task there), and if its timetable entry here runs less often, set it (timetable_save: daily from 00:00, everyHours 3, untilTime 21:00), or add it with skill_add. Why: the founder is promised the office holds what runs in your app as of at most promiseMinutes ago; it is minutesBehind behind (null: it never held everything at once).";

/**
 * Whether the AI doing the work should sync now: routines of the company run in its app (`runsIn`), it has not
 * compared for longer than the promise (a check or reconcile, `lastComparison`), and the backlog is past the promise or was never
 * clean. Cheap where it holds; read by the wake check every hour and by the briefing. Null when nothing is due.
 */
export async function syncDue(workspaceId: string, now = new Date()) {
  const db = await getDb();
  const [elsewhere] = await db.select({ id: s.schedules.id }).from(s.schedules)
    .where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true), sql`coalesce(${s.schedules.runsIn}, '') <> ''`)).limit(1);
  if (!elsewhere) return null;
  const last = await lastComparison(workspaceId);
  if (last && now.getTime() - last.at.getTime() <= SYNC_PROMISE.minutes * 60_000) return null;
  const b = await syncBacklog(workspaceId, now);
  if (!b || (b.minutes !== null && b.minutes <= SYNC_PROMISE.minutes)) return null;
  return { minutesBehind: b.minutes, promiseMinutes: SYNC_PROMISE.minutes, open: b.open, pieces: await syncOpenPieces(workspaceId), lastCompared: last?.at ?? null };
}

/**
 * The pieces still open in the mirror, by name, with where each differs (`difference`, from the last mirror_check):
 * what the AI is to put right. Connected services only there are the founder's and left out; at most `SYNC_OPEN_MAX`.
 */
export const SYNC_OPEN_MAX = 10;
export async function syncOpenPieces(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ kind: s.mirrors.kind, name: s.mirrors.name, state: s.mirrors.state, difference: s.mirrors.difference }).from(s.mirrors)
    .where(and(eq(s.mirrors.workspaceId, workspaceId), sql`${s.mirrors.state} in ('differs','missing_here','truncated','maybe_truncated','text_missing')`, sql`not (${s.mirrors.kind} = 'connector' and ${s.mirrors.state} = 'missing_here')`))
    .orderBy(s.mirrors.name).limit(SYNC_OPEN_MAX);
  return rows.map((r) => ({ kind: r.kind, name: r.name, state: r.state, ...(r.difference ? { differs: r.difference } : {}) }));
}

/**
 * The backlog as the tick measured it last, for pages read on every click: what is open from the latest
 * `readiness.changed`, the clean time from the latest `sync.clean`, and a sync since then that left nothing open
 * from the latest comparison (`lastComparison`). A few journal reads instead of the whole readiness; null before the first measurement.
 */
async function syncBacklogMeasured(workspaceId: string, now: Date) {
  const [[last], [ready], mirrored] = await Promise.all([
    journalQuery(workspaceId, { type: "sync.clean", limit: 1 }),
    journalQuery(workspaceId, { type: "readiness.changed", limit: 1 }),
    lastComparison(workspaceId),
  ]);
  if (!ready) return null;
  const gaps = ((ready.details as { gaps?: MeasuredGap[] }).gaps ?? []);
  const count = (key: string) => gaps.filter((g) => g.key === key).reduce((n, g) => n + (g.count ?? 1), 0);
  const open = count("off") + count("rebuilding"), onlyThere = count("only_there");
  const syncedAt = mirrored?.at ?? null;
  const clean = cleanOf(last);
  const cleanAt = open === 0 && syncedAt && (!clean || syncedAt > clean) ? syncedAt : clean;
  const minutes = cleanAt ? Math.max(0, Math.floor((now.getTime() - cleanAt.getTime()) / 60_000)) : null;
  return { cleanAt, syncedAt, minutes, open, onlyThere, kept: minutes !== null && minutes <= SYNC_PROMISE.minutes, gaps, measuredAt: ready.at };
}

/**
 * How the sync stands, in a few words' worth, for the timetable entries that run it (`skillKeys`): when the AI last
 * compared, how many pieces are open and which, and what only the founder can connect. From the backlog as the tick
 * measured it (`syncBacklog`, `measured`), so a page may read it on every click; `now` is null before the first measurement.
 */
export async function syncStanding(workspaceId: string, now = new Date()) {
  const [{ syncKeys }, b] = await Promise.all([syncParts(workspaceId), syncBacklogMeasured(workspaceId, now)]);
  return {
    skillKeys: [...syncKeys],
    now: b && { syncedAt: b.syncedAt, open: b.open, kept: b.kept, onlyThere: b.onlyThere, names: b.gaps.filter((g) => g.key === "off" || g.key === "rebuilding").flatMap(gapNames) },
  };
}

/** The places something was mirrored from ("Grok", "Notion"), by name: for the founder's "changed the account" form. */
export async function mirrorPlaces(workspaceId: string) {
  const db = await getDb();
  return (await db.selectDistinct({ livesIn: s.mirrors.livesIn }).from(s.mirrors).where(eq(s.mirrors.workspaceId, workspaceId)).orderBy(asc(s.mirrors.livesIn)).limit(50)).map((r) => r.livesIn);
}

/**
 * Journals the moment the office held everything again (`sync.clean`, with the clean time before it), only when
 * that moment moved on. Called by the tick, so the history of the backlog rests on what the office itself saw.
 */
export const syncMeasure = act(async function syncMeasure(ctx: Ctx, now: Date = new Date()) {
  const b = await syncBacklog(ctx.workspaceId, now);
  if (!b?.cleanAt) return { changed: false };
  const [last] = await journalQuery(ctx.workspaceId, { type: "sync.clean", limit: 1 });
  const before = cleanOf(last);
  if (before && before.getTime() >= b.cleanAt.getTime()) return { changed: false };
  await journalWrite(ctx, "observation", msg(ctx).syncClean, { cleanAt: b.cleanAt.toISOString(), before: before ? { cleanAt: before.toISOString() } : null }, { type: "sync.clean", refs: [{ kind: "readiness", key: "sync" }] });
  return { changed: true };
});

/**
 * The backlog over the last `days`, read off the `sync.clean` entries and the live state: points of a saw-tooth
 * (it grows with the clock, drops at a clean sync), in minutes; the share of the time it stayed within the promise;
 * and since when it was measured. Measured from the first comparison (`lastComparison`): until the office first
 * held everything, that time counts as past the promise. Null before anything was ever compared.
 */
export async function syncHistory(workspaceId: string, days: number = SYNC_PROMISE.days, now = new Date()) {
  const from = new Date(now.getTime() - days * 86400_000);
  const [inside, [prior], live, compared, firstInside] = await Promise.all([
    journalQuery(workspaceId, { type: "sync.clean", from, limit: SYNC_PROMISE.entries, oldestFirst: true }),
    journalQuery(workspaceId, { type: "sync.clean", to: from, limit: 1 }),
    syncBacklog(workspaceId, now, { measured: true }),
    lastComparison(workspaceId, { to: from }),
    lastComparison(workspaceId, { from, oldestFirst: true }),
  ]);
  // Since when it is measured: the first comparison within the window, or its start when one came before.
  const begun = compared ? from : firstInside?.at ?? null;
  const marks = [
    ...(prior ? [{ at: from, clean: cleanOf(prior)! }] : []),
    ...inside.map((e) => ({ at: e.at, clean: cleanOf(e)! })),
  ].filter((m) => m.clean);
  // A clean sync the tick has not journalled yet counts from when it happened.
  if (live?.cleanAt && (!marks.length || live.cleanAt.getTime() > marks[marks.length - 1].clean.getTime())) {
    marks.push({ at: new Date(Math.max(live.cleanAt.getTime(), marks.length ? marks[marks.length - 1].at.getTime() : 0)), clean: live.cleanAt });
  }
  if (!marks.length && !begun) return null;
  const min = (a: Date, b: Date) => Math.max(0, Math.round((a.getTime() - b.getTime()) / 60_000));
  const limit = SYNC_PROMISE.minutes;
  const points: { at: Date; minutes: number }[] = [];
  // Per stretch of `bucketHours`: the share of its measured time within the promise (null where nothing was measured).
  const size = SYNC_PROMISE.bucketHours * 3600_000, start = from.getTime();
  const slots = Array.from({ length: Math.ceil((now.getTime() - start) / size) }, () => ({ measured: 0, kept: 0 }));
  const spread = (a: number, b: number, key: "measured" | "kept") => {
    for (let n = Math.max(0, Math.floor((a - start) / size)); n < slots.length && start + n * size < b; n++) {
      slots[n][key] += Math.max(0, Math.min(b, start + (n + 1) * size) - Math.max(a, start + n * size));
    }
  };
  let kept = 0, total = 0, peak = 0;
  // Compared, but the office never held everything yet: that stretch is all past the promise.
  const firstClean = marks.length ? new Date(Math.max(from.getTime(), Math.min(marks[0].at.getTime(), marks[0].clean.getTime()))) : now;
  if (begun && begun < firstClean) {
    total += (firstClean.getTime() - begun.getTime()) / 60_000;
    spread(begun.getTime(), firstClean.getTime(), "measured");
  }
  marks.forEach((m, n) => {
    const end = marks[n + 1]?.at ?? now;
    const a = min(m.at, m.clean), b = min(end, m.clean);
    points.push({ at: m.at, minutes: a }, { at: end, minutes: b });
    // The backlog grows a minute a minute: the time it stayed within the promise is the part of the stretch below it.
    const span = Math.max(0, (end.getTime() - m.at.getTime()) / 60_000);
    total += span;
    const within = b <= limit ? span : a >= limit ? 0 : limit - a;
    kept += within;
    peak = Math.max(peak, b);
    spread(m.at.getTime(), end.getTime(), "measured");
    spread(m.at.getTime(), m.at.getTime() + within * 60_000, "kept");
  });
  const buckets = slots.map((x, n) => ({ at: new Date(start + n * size), share: x.measured ? Math.min(1, x.kept / x.measured) : null }));
  return { from: begun && (!marks.length || begun < marks[0].at) ? begun : marks[0].at, to: now, points, buckets, share: total ? kept / total : null, peak, promise: limit };
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { UUID_RE, kpiKeyOf, mirrorRemove, oneLine, syncParts };
