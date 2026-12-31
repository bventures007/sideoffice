import { APPS, isApp } from "../apps";
import { getDb, schema as s } from "@/db";
import { eq, and, or, ilike, sql, desc, getTableColumns, ne, inArray, gt, isNull, isNotNull, lt, count, gte } from "drizzle-orm";
import { plainStart } from "../lives-in";
import { placesElsewhere } from "../backup-readable";
import { BACKUP_PASSWORD, BackupLocked, keysOpen, keysPack, keysUnpack, sealedBy } from "../backup-keys";
import { type Locale } from "@/i18n/locales";
import { BRAND } from "@/core/brand";
import { thumbKey } from "@/lib/thumbs";
import { deleteObject, deletePrefix } from "@/lib/storage";
import { toolProvider } from "../tool-providers";
import * as mail from "../mail";
import { randomBytes, createHash } from "node:crypto";
import { type Ctx, OpsError, act, hash, msg } from "./base";
import { routineReportStep, routineWording, skillBodiesOf } from "./work-reports";
import { ensureWorkspace, getWorkspace, listAgentTokens } from "./workspace";
import { funnelEvent, funnelForget, productAccount } from "./product";
import { inventoryCounts, accessReach } from "./nudge";
import { MIRROR_CHECK, SYNC_PROMISE, SYNC_RHYTHM, syncOpenPieces, mirrorCompleteCheck, mirrorIgnored, mirrorInventory, mirrorList, syncBacklog, syncDue, syncHistory, takeoverReadiness } from "./mirror";
import { CODE_TTL, type OAuthClient, OAuthError, redirectAllowed } from "./oauth";
import { accountActivate, clock, playgroundRemove, playOwner } from "./operator";
import { companiesLetGo } from "./companies";
import { LOGIN } from "./logins";
import { entryHash, freeText, journalSearch, journalVerify, journalWrite, journalQuery } from "./journal";
import { cofounderPresence } from "./kpis";
import { deskBoard, deskFigures, deskKpiChoices, kpiKeys, companyPulse } from "./pulse";
import { itemList } from "./desk";
import { handoverList, handoversClosed, taskOverdueCount, teamTasks } from "./tasks";
import { workerProgress } from "./workers";
import { advisorTranscript } from "./advisor";
import { subscriptionEnd, subscriptionPaid } from "./billing";
import { advisorBrief } from "./buildouts";
import { briefing, docList, settlingIn } from "./briefing";
import { scheduleList, takenOverView, routineCarriers } from "./timetable";
import { mailImportStatus } from "./mail-archive";
import { documentsAbout, fileList, filesAbout } from "./files";
import { roleList, skillList } from "./skills";
import { subjectErase } from "./contacts";
import { journeyList, journeyView } from "./journey";
import { startState } from "./setup";

// ---------- Apps ----------

/** The apps there are, and which of them this workspace has switched on. */
export async function appList(workspaceId: string) {
  const w = await getWorkspace(workspaceId);
  return APPS.map((a) => ({ ...a, enabled: (w?.apps ?? []).includes(a.key) }));
}

export const appSetEnabled = act(async function appSetEnabled(ctx: Ctx, key: string, enabled: boolean) {
  if (!isApp(key)) throw new OpsError(`App "${key}" does not exist`);
  const db = await getDb();
  const w = await getWorkspace(ctx.workspaceId);
  const current = w?.apps ?? [];
  if (current.includes(key) === enabled) return { key, enabled };
  const next = enabled ? [...current, key] : current.filter((k) => k !== key);
  await db.update(s.workspaces).set({ apps: next }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).appSwitched(key, enabled), { app: key, enabled }, { type: enabled ? "app.enabled" : "app.disabled", refs: [{ kind: "app", key }] });
  return { key, enabled };
});

export type SearchHit = { type: "journal" | "brain" | "record" | "desk" | "schedule" | "file"; title: string; sub: string; href: string };

/** One search across everything a human can open. */
export async function searchAll(workspaceId: string, query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const db = await getDb();
  const like = `%${q}%`;
  const [journal, docs, recs, items, plans, found] = await Promise.all([
    journalSearch(workspaceId, { query: q, limit: 5 }),
    docList(workspaceId, q),
    db
      .select({ contract: s.records.contract, key: s.records.key })
      .from(s.records)
      .where(and(eq(s.records.workspaceId, workspaceId), or(ilike(s.records.key, like), sql`${s.records.data}::text ilike ${like}`)))
      .limit(5),
    db.select().from(s.items).where(and(eq(s.items.workspaceId, workspaceId), or(ilike(s.items.title, like), ilike(s.items.body, like)))).orderBy(desc(s.items.createdAt)).limit(5),
    db.select().from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), or(ilike(s.schedules.title, like), ilike(s.schedules.instructions, like)))).limit(5),
    fileList(workspaceId, { query: q, limit: 5 }),
  ]);
  const enc = encodeURIComponent;
  return [
    ...docs.slice(0, 5).map((d) => ({ type: "brain" as const, title: d.title, sub: plainStart(d.excerpt).slice(0, 80), href: `/brain?doc=${d.id}` })),
    ...recs.map((r) => ({ type: "record" as const, title: r.key, sub: r.contract, href: `/books/doc?c=${enc(r.contract)}&k=${enc(r.key)}` })),
    ...items.map((i) => ({ type: "desk" as const, title: i.title, sub: i.status, href: "/desk" })),
    ...plans.map((p) => ({ type: "schedule" as const, title: p.title, sub: p.agent, href: "/schedule" })),
    ...found.map((f) => ({ type: "file" as const, title: f.name, sub: f.mime, href: `/api/files/${f.id}` })),
    ...journal.map((e) => ({ type: "journal" as const, title: e.summary, sub: e.actor, href: `/journal?q=${enc(q)}` })),
  ];
}

/** What the desk shows about the agents: who is connected, what is running, what is still missing to get going. */
export async function deskStatus(workspaceId: string) {
  const db = await getDb();
  const [agents, running, raw, recs, kpis, plans] = await Promise.all([
    listAgentTokens(workspaceId),
    db
      .select({ id: s.scheduleRuns.id, actor: s.scheduleRuns.actor, title: s.schedules.title })
      .from(s.scheduleRuns)
      .innerJoin(s.schedules, eq(s.schedules.id, s.scheduleRuns.scheduleId))
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), eq(s.scheduleRuns.status, "running"))),
    db.select({ n: sql<number>`count(*)::int` }).from(s.rawItems).where(eq(s.rawItems.workspaceId, workspaceId)),
    db.select({ n: sql<number>`count(*)::int` }).from(s.records).where(eq(s.records.workspaceId, workspaceId)),
    kpiKeys(workspaceId),
    scheduleList(workspaceId),
  ]);
  const fresh = Date.now() - 5 * 60000;
  return {
    agents: agents.map((a) => ({ ...a, activeNow: Boolean(a.lastUsedAt && a.lastUsedAt.getTime() > fresh) })),
    running,
    setup: {
      // "Operations are set up" once skills, KPIs and a timetable exist, however they got there.
      ops: kpis.some((k) => k.active) && plans.length > 0 && (await skillList(workspaceId, { activeOnly: true })).length > 0,
      agent: agents.some((a) => a.lastUsedAt),
      data: raw[0].n + recs[0].n > 0,
    },
  };
}

// ---------- Account ----------

export const setWorkspaceTimezone = act(async function setWorkspaceTimezone(ctx: Ctx, timezone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new OpsError(`Unknown time zone "${timezone}"`);
  }
  const db = await getDb();
  const before = (await getWorkspace(ctx.workspaceId))?.timezone ?? null;
  await db.update(s.workspaces).set({ timezone }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", msg(ctx).timezoneSet(timezone), { timezone, before }, { type: "workspace.timezone_set" });
});

const OWNED = [s.eventSubscriptions, s.toolConnections, s.toolGrants, s.mailRoutes, s.mailImports, s.mailImportQueue, s.mailMessages, s.mailRefs, s.mailAttachments, s.skills, s.roles, s.files, s.documents, s.mailboxes, s.channels, s.channelMessages, s.journalRefs, s.journal, s.rawItems, s.contracts, s.records, s.kpis, s.kpiValues, s.items, s.docs, s.schedules, s.scheduleRuns, s.projects, s.sparrings, s.coachSeats, s.accounts, s.contacts, s.contactIds, s.refTokens, s.subjectKeys, s.entryKeys, s.calendars, s.journeys, s.journeyStages, s.kpiTargets, s.workers, s.workerRuns, s.handoverLinks, s.advisorChats, s.advisorUsage, s.advisorHints, s.appDevices, s.mirrors, s.rooms, s.roomLines, s.roomReads] as const;

/** Everything the workspace holds, for the owner to take away. Agent tokens are left out. */
// ---------- Backup: the whole company as one archive, and back again ----------

/** Everything that makes up a company, by the name it has in a backup. Order matters for the journal only. */
const BACKUP_TABLES = {
  contracts: s.contracts, records: s.records, recordRefs: s.recordRefs, rawItems: s.rawItems, files: s.files, documents: s.documents,
  journal: s.journal, journalRefs: s.journalRefs,
  rules: s.rules, skills: s.skills, roles: s.roles, docs: s.docs, schedules: s.schedules, scheduleRuns: s.scheduleRuns,
  kpis: s.kpis, kpiValues: s.kpiValues, items: s.items, sources: s.sources, mappings: s.mappings, projects: s.projects, sparrings: s.sparrings, calendars: s.calendars,
  accounts: s.accounts, contacts: s.contacts, contactIds: s.contactIds, refTokens: s.refTokens, subjectKeys: s.subjectKeys, entryKeys: s.entryKeys, journeys: s.journeys, journeyStages: s.journeyStages, kpiTargets: s.kpiTargets, mirrors: s.mirrors,
  // A room's lines point at their journal entries; how far each access read is not kept, as accesses are not.
  rooms: s.rooms, roomLines: s.roomLines,
  // Where mail goes is a decision of the company, like a rule; the mail it sorts is not in a backup.
  mailRoutes: s.mailRoutes,
} as const;
type BackupTable = keyof typeof BACKUP_TABLES;
const WORKSPACE_FROM_BACKUP = ["name", "mandate", "locale", "pack", "inboxSlug", "sells", "ships", "timezone", "apps", "createdAt", "shadowSince", "simpleStart", "passwordManager", "contactsMail", "contactsMailFrom"];
// Never follows a rename of the product (`core/brand.ts`): backups made earlier must still restore.
const BACKUP_FORMAT = "cofounder-backup";
/** 1: the keys are sealed with the server's secret. 2: they are under a password (`backup-keys.ts`), which an older server cannot read. */
const BACKUP_VERSION = { server: 1, password: 2 };
/** What a backup leaves behind on purpose, said in the backup itself so nobody has to guess. */
const BACKUP_LEFT_OUT = ["agent accesses and their tokens: connect your agent again", "connected mailboxes: their keys never leave the server, connect them again", "WhatsApp link: link your phone again", "workers and their runs: a worker's key never leaves the server, set it up again; what it did is in the journal", "handover links: secrets that end with the handover; make a new one", "the tool cupboard: its sign-ins stay at the tool provider, connect the tools again", "a coach's seat: it belongs to the coach's account; invite your coach again"];

export type Backup = {
  format: string; version: number; exportedAt: string;
  workspace: Record<string, unknown> & { id: string; name: string };
  journal: { entries: number; head: string | null };
  leftOut: string[];
  /** Without a password: the mark of the server whose secret its keys are sealed with. */
  sealedBy?: string;
  /** With a password: what opens the journal's sealed parts, in a box only the password opens. */
  keys?: { salt: string; box: string };
  tables: Record<string, Record<string, unknown>[]>;
};

/**
 * The whole company as data: every table of the workspace, the journal with its chain, and the list of files
 * whose bytes go into the archive next to it. Taking the company out is itself in the journal, and so in
 * the backup. With a `password` it can be put back on any server (rule 25); the password is kept nowhere.
 */
/** The places that keep things of the company's a backup cannot hold: mirrored pieces that still live there (not moved). */
export async function backupElsewhere(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select({ livesIn: s.mirrors.livesIn, state: s.mirrors.state }).from(s.mirrors).where(eq(s.mirrors.workspaceId, workspaceId)).limit(MIRROR_CHECK.perPlace * 5);
  return placesElsewhere(rows);
}

export async function exportWorkspace(ctx: Ctx, opts: { password?: string } = {}): Promise<Backup> {
  const db = await getDb();
  const { password } = opts;
  if (password !== undefined) {
    if (password.length < BACKUP_PASSWORD.min || password.length > BACKUP_PASSWORD.max) throw new OpsError(`The password of a backup has ${BACKUP_PASSWORD.min} to ${BACKUP_PASSWORD.max} characters.`);
    const [subjectKeys, entryKeys] = [await db.select().from(s.subjectKeys).where(eq(s.subjectKeys.workspaceId, ctx.workspaceId)), await db.select().from(s.entryKeys).where(eq(s.entryKeys.workspaceId, ctx.workspaceId))];
    if (!keysOpen({ subjectKeys, entryKeys })) throw new OpsError("Part of this journal was sealed with another key than this server has, so it cannot be put under a password. Take the backup out without one.");
  }
  await journalWrite(ctx, "action", msg(ctx).backupExported, { password: password !== undefined }, { type: "backup.exported" });
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const [name, table] of Object.entries(BACKUP_TABLES)) {
    const q = db.select().from(table).where(eq(table.workspaceId, ctx.workspaceId));
    tables[name] = (await (name === "journal" ? q.orderBy(s.journal.id) : name === "kpiValues" ? q.orderBy(s.kpiValues.id) : q)) as Record<string, unknown>[];
  }
  const chain = await journalVerify(ctx.workspaceId);
  const ws = await getWorkspace(ctx.workspaceId);
  const plain = JSON.parse(JSON.stringify(tables)) as Backup["tables"];
  const packed = password === undefined ? { sealedBy: sealedBy(), tables: plain } : await keysPack(ctx.workspaceId, plain, password);
  return { format: BACKUP_FORMAT, version: password === undefined ? BACKUP_VERSION.server : BACKUP_VERSION.password, exportedAt: new Date().toISOString(), workspace: { ...ws, ownerId: undefined, heldBy: undefined, takenBy: undefined, signInEmail: undefined } as Backup["workspace"], journal: { entries: chain.entries, head: chain.head }, leftOut: BACKUP_LEFT_OUT, ...packed };
}

const rowsOf = (backup: Backup, name: BackupTable) => (Array.isArray(backup.tables?.[name]) ? backup.tables[name] : []);

/** Is the journal in this backup the chain it claims to be? A backup someone edited is not put back. */
function backupChain(backup: Backup) {
  const refs = Map.groupBy(rowsOf(backup, "journalRefs") as { journalId: number; kind: string; key: string }[], (r) => r.journalId);
  let prev: string | null = null;
  for (const raw of rowsOf(backup, "journal") as { id: number; at: string; actor: string; kind: string; type: string | null; summary: string; details: unknown; prevHash: string | null; hash: string | null }[]) {
    if (!raw.hash) continue;
    const e = { ...raw, workspaceId: backup.workspace.id, at: new Date(raw.at) };
    if (raw.prevHash !== prev || raw.hash !== entryHash(prev, e, refs.get(raw.id) ?? [])) return { intact: false, head: prev };
    prev = raw.hash;
  }
  return { intact: true, head: prev };
}

/**
 * May this backup be put into this person's account? Asked before a single byte is stored: the backup must
 * be ours and unchanged, its keys must open here (else its journal would be put back and never read), the account must be empty, and the company in the backup must not still exist here.
 */
export async function backupCheck(user: { id: string; email?: string | null; name?: string | null }, backup: Backup, locale?: Locale, password?: string) {
  if (backup?.format !== BACKUP_FORMAT || !/^[0-9a-f-]{36}$/.test(String(backup.workspace?.id)) || !backup.tables) throw new OpsError(`This file is not a ${BRAND} backup`);
  if (backup.version !== (backup.keys ? BACKUP_VERSION.password : BACKUP_VERSION.server)) throw new OpsError(`This backup has version ${backup.version}; this server reads up to version ${BACKUP_VERSION.password}`);
  const chain = backupChain(backup);
  if (!chain.intact || chain.head !== backup.journal?.head) throw new OpsError("The journal in this backup is not the chain it was sealed as. The file was changed or is damaged; it is not put back.");
  const opened: Backup = { ...backup, tables: await keysUnpack(backup, password) };
  const db = await getDb();
  const current = await ensureWorkspace(user, locale);
  // Empty means new: nothing has been set up or stored. Putting a backup back replaces the account, so an
  // account in use is never a target, however little it holds.
  const inUse = new OpsError("This account is already in use. A backup can only be put into a new account, before it is set up.");
  if (current.mandate) throw inUse;
  for (const [name, table] of Object.entries(BACKUP_TABLES)) {
    if (name === "contracts" || name === "journal" || name === "journalRefs") continue; // a new account has its starter contracts and the entry that it was created
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.workspaceId, current.id));
    if (row.n > 0) throw inUse;
  }
  if (backup.workspace.id !== current.id && (await getWorkspace(backup.workspace.id))) throw new BackupLocked("exists", "The company in this backup still exists on this server, under the account it was exported from. Sign in to that account to go on with it. To move it here instead, take a new backup there, delete the company there, and then put that backup back here.");
  return { current, opened, files: new Map((rowsOf(backup, "files") as { storageKey: string; mime: string }[]).map((f) => [f.storageKey, f.mime])) };
}

/**
 * Puts a backup into an empty account: the account becomes that company, with its own id, so every key,
 * every file and every hash is what it was. The journal is put back entry by entry in its order and is then
 * checked like any other; the restore itself is the next entry on the same chain. This is the second place,
 * after erasing an account, that touches the journal without `journalWrite`, because it is the journal moving.
 */
export async function backupRestore(user: { id: string; email?: string | null; name?: string | null }, given: Backup, locale?: Locale, password?: string) {
  const { current, opened: backup } = await backupCheck(user, given, locale, password);
  const actor = `human:${user.name ?? user.email ?? user.id}`;
  const db = await getDb();
  const wsId = backup.workspace.id;
  // The empty account makes way; its few entries (created, starter contracts) are recorded as erased.
  // What it pays for goes on: the subscription moves to the company put back.
  await deleteWorkspace(current.id, actor, { keepSubscription: true });
  const revive = (table: (typeof BACKUP_TABLES)[BackupTable], row: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [name, col] of Object.entries(getTableColumns(table))) {
      if (!(name in row)) continue;
      const v = row[name];
      out[name] = v !== null && col.dataType === "date" ? new Date(v as string) : v;
    }
    return { ...out, workspaceId: wsId };
  };
  const counts: Record<string, number> = {};
  await db.transaction(async (tx) => {
    const w = backup.workspace as Record<string, unknown>;
    const slugTaken = w.inboxSlug ? (await tx.select({ id: s.workspaces.id }).from(s.workspaces).where(eq(s.workspaces.inboxSlug, w.inboxSlug as string))).length > 0 : false;
    // Only what describes the company comes from the backup; who owns it, and anything this server decides
    // about an account, does not.
    const wsRow = Object.fromEntries(Object.entries(getTableColumns(s.workspaces)).filter(([name]) => WORKSPACE_FROM_BACKUP.includes(name) && w[name] !== undefined).map(([name, col]) => [name, w[name] !== null && col.dataType === "date" ? new Date(w[name] as string) : w[name]]));
    // The package and the trial belong to the account, not to the company: they stay what this account had.
    await tx.insert(s.workspaces).values({ ...wsRow, id: wsId, ownerId: user.id, plan: current.plan, trialUntil: current.trialUntil, proRequestedAt: current.proRequestedAt, access: current.access, activatedAt: current.activatedAt, story: current.story, ...(slugTaken ? { inboxSlug: null } : {}) } as typeof s.workspaces.$inferInsert);
    await tx.update(s.subscriptions).set({ workspaceId: wsId }).where(eq(s.subscriptions.workspaceId, current.id));
    const put = async (name: BackupTable, rows: Record<string, unknown>[]) => {
      counts[name] = rows.length;
      for (let i = 0; i < rows.length; i += 500) await tx.insert(BACKUP_TABLES[name]).values(rows.slice(i, i + 500) as never);
    };
    // Journal entries get new numbers here, in their old order; the key index follows them.
    const newId = new Map<number, number>();
    const entries = rowsOf(backup, "journal");
    counts.journal = entries.length;
    for (let i = 0; i < entries.length; i += 500) {
      const chunk = entries.slice(i, i + 500);
      const ids = await tx.insert(s.journal).values(chunk.map((e) => ({ ...revive(s.journal, e), id: undefined })) as never).returning({ id: s.journal.id });
      chunk.forEach((e, n) => newId.set(e.id as number, ids[n].id));
    }
    await put("journalRefs", rowsOf(backup, "journalRefs").map((r) => ({ ...revive(s.journalRefs, r), journalId: newId.get(r.journalId as number) })).filter((r) => r.journalId !== undefined));
    for (const name of Object.keys(BACKUP_TABLES) as BackupTable[]) {
      if (name === "journal" || name === "journalRefs") continue;
      await put(name, rowsOf(backup, name).map((r) => ({ ...revive(BACKUP_TABLES[name], r), ...(name === "entryKeys" ? { journalId: newId.get(r.journalId as number) ?? null } : {}), ...(name === "roomLines" ? { journalId: newId.get(r.journalId as number) } : {}), ...(name === "kpiValues" ? { id: undefined } : {}), ...(name === "roles" ? { tokenId: null } : {}), ...(name === "items" && r.kind === "directive" ? { kind: "task" } : {}) })));
    }
  });
  // The person's account goes on as that company, so it still counts as theirs.
  await productAccount({ id: wsId, ownerId: user.id, access: current.access }, { restored: true });
  const chain = await journalVerify(wsId);
  if (!chain.intact || chain.head !== backup.journal.head) throw new Error(`restore: chain of ${wsId} does not verify after putting it back`);
  const ctx: Ctx = { workspaceId: wsId, actor, locale: (backup.workspace.locale as Locale) ?? locale };
  await journalWrite(ctx, "action", msg(ctx).backupRestored(backup.exportedAt.slice(0, 10)), { exportedAt: backup.exportedAt, entries: chain.entries, head: chain.head, counts, leftOut: backup.leftOut }, { type: "workspace.restored" });
  // People erased since the backup was made are erased again: the list of erasures outlives the account.
  const erasures = await db.select({ subject: s.subjectErasures.subject }).from(s.subjectErasures).where(eq(s.subjectErasures.workspaceId, wsId)).limit(10000);
  let erasedAgain = 0;
  for (const e of erasures) {
    const [c] = await db.select({ erasedAt: s.contacts.erasedAt }).from(s.contacts).where(and(eq(s.contacts.workspaceId, wsId), eq(s.contacts.key, e.subject)));
    if (!c || c.erasedAt) continue;
    await subjectErase({ workspaceId: wsId, actor: "system", locale: ctx.locale }, e.subject, { force: true });
    erasedAgain += 1;
  }
  return { workspaceId: wsId, entries: chain.entries, counts, erasedAgain };
}

/**
 * Account deletion: removes the workspace and all its data for good. The only place where journal entries are deleted.
 * The record in `erasures` outlives the account, so it never names a person: a human's own deletion is kept as "system".
 */
export async function deleteWorkspace(workspaceId: string, actor = "system", opts: { keepSubscription?: boolean } = {}) {
  const db = await getDb();
  // Nobody goes on paying for an account that is gone.
  if (!opts.keepSubscription) await subscriptionEnd(workspaceId);
  // The stored bytes go first; a file we cannot delete must not keep the account alive.
  for (const f of await db.select({ key: s.files.storageKey }).from(s.files).where(eq(s.files.workspaceId, workspaceId))) for (const k of [f.key, thumbKey(f.key)]) await deleteObject(k).catch(() => {});
  for (const m of await db.selectDistinct({ key: s.mailMessages.storageKey }).from(s.mailMessages).where(eq(s.mailMessages.workspaceId, workspaceId))) await deleteObject(m.key).catch(() => {});
  // Then the whole folder, so nothing stays that no row names any more (a delete that failed, an upload cut off).
  await deletePrefix(`${workspaceId}/`).catch((e) => console.warn(`storage folder of ${workspaceId} not emptied`, e));
  // Sign-ins in the tool cupboard are withdrawn at the provider, best effort, as the bytes are.
  for (const c of await db.select({ id: s.toolConnections.externalId }).from(s.toolConnections).where(and(eq(s.toolConnections.workspaceId, workspaceId), ne(s.toolConnections.status, "removed")))) await toolProvider().disconnect(c.id).catch(() => {});
  const chain = await journalVerify(workspaceId);
  if (!opts.keepSubscription && (await subscriptionPaid(workspaceId))) await funnelEvent(workspaceId, "pro_canceled");
  await db.transaction(async (tx) => {
    // The database refuses to delete journal entries. This is the one place that may, for this transaction
    // only, and it leaves its own record outside the workspace.
    // The setting's name is read by the triggers of migration 0023 and never follows a rename of the product.
    await tx.execute(sql`select set_config('cofounder.erase', 'on', true)`);
    for (const t of [...OWNED, s.waitlist, s.productEvents, s.productFeedback, s.creditEntries, ...(opts.keepSubscription ? [] : [s.subscriptions]), s.oauthTokens, s.oauthCodes, s.agentTokens, s.invitations, s.sources, s.rules, s.recordRefs, s.mappings]) await tx.delete(t).where(eq(t.workspaceId, workspaceId));
    // The funnel keeps its counts and no longer says whose they are (`funnelForget` does the same for the person).
    await tx.update(s.funnelEvents).set({ workspaceId: null }).where(eq(s.funnelEvents.workspaceId, workspaceId));
    await tx.delete(s.workspaces).where(eq(s.workspaces.id, workspaceId));
    await tx.insert(s.erasures).values({ workspaceId, actor: actor.startsWith("human:") ? "system" : actor, entries: chain.entries, lastHash: chain.head });
  });
}

/**
 * A person deletes their account themselves: the further companies they work in are let go (refused while one would be
 * left without anyone, before anything is erased), their sandbox and their own company are erased whole, and the
 * person's row goes too. What remains is the record in `erasures`, without a name, and the funnel's counts without an identifier. A person without a company
 * (`workspaceId` null) can leave as well. The sign-in at Firebase is the client's to delete.
 */
export async function accountDelete(user: { id: string; email: string | null; name: string | null }, workspaceId: string | null) {
  await companiesLetGo(user);
  await playgroundRemove(user.id);
  if (workspaceId) await deleteWorkspace(workspaceId);
  await funnelForget(user.id, Boolean(workspaceId));
  const db = await getDb();
  await db.delete(s.users).where(eq(s.users.id, user.id));
  // On a self-hosted server the sign-in is ours to delete as well; the owner's comes from the settings and starts anew.
  await db.delete(s.loginTokens).where(eq(s.loginTokens.userId, user.id));
  if (user.id !== LOGIN.owner) await db.delete(s.logins).where(eq(s.logins.userId, user.id));
}

/**
 * Puts an account back to the very start, so its person walks through the first days again (the operator tests
 * with customers): the company is erased whole (as `deleteWorkspace` does, with its record) and a new, empty one
 * is created for the same person, let in at once. It cannot be undone, so it is done only when the account's
 * address is typed as confirmation (`confirm`): a click in the list is never enough.
 */
export async function accountReset(workspaceId: string, actor: string, confirm: string) {
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  const [owner] = ws ? await db.select().from(s.users).where(eq(s.users.id, ws.ownerId)) : [];
  if (!ws || !owner) throw new OpsError("No such account");
  if (!owner.email || confirm.trim().toLowerCase() !== owner.email.toLowerCase()) throw new OpsError("Type the account's address exactly to reset it");
  await deleteWorkspace(workspaceId, actor);
  const fresh = await ensureWorkspace({ id: owner.id, email: owner.email, name: owner.name }, ws.locale);
  return accountActivate(fresh.id, actor);
}

/**
 * For debugging by the operator, read-only, behind its own secret (`/api/admin/debug`): the operator's own
 * companies and their sandboxes in full, and of everyone else's only the advisor conversations they reported.
 * `own` is the operator's addresses (`ADMIN_EMAILS`). Nothing here changes anything, so nothing is journalled.
 */
export async function operatorOwnWorkspaces(own: string[]) {
  const db = await getDb();
  const mails = own.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!mails.length) return [];
  const people = await db.select({ id: s.users.id, email: s.users.email }).from(s.users).where(inArray(sql`lower(${s.users.email})`, mails));
  const owners = people.flatMap((u) => [u.id, playOwner(u.id)]);
  if (!owners.length) return [];
  const rows = await db.select({ id: s.workspaces.id, name: s.workspaces.name, ownerId: s.workspaces.ownerId, pack: s.workspaces.pack, locale: s.workspaces.locale }).from(s.workspaces).where(inArray(s.workspaces.ownerId, owners));
  return rows.map((w) => ({ ...w, sandbox: w.ownerId.startsWith("play-"), email: people.find((u) => w.ownerId === u.id || w.ownerId === playOwner(u.id))?.email ?? null }));
}

/** How long an owner may open their company to the operator's support at once, in days; the choices offered. */
export const SUPPORT_ACCESS = { days: [1, 7, 30] as const };

/**
 * The owner opens their company to the operator's support for some days, or closes it again (`days` null). While it is
 * open, the debug address reads it as it reads the operator's own companies (`operatorReadable`): how it is set up, its
 * journal and how long its pages take. It ends by itself. Only the human, and journalled with what was there before.
 */
export const supportAccessSet = act(async function supportAccessSet(ctx: Ctx, days: number | null) {
  if (!ctx.actor.startsWith("human:")) throw new OpsError("Only the owner opens the company to support.");
  if (days !== null && !(SUPPORT_ACCESS.days as readonly number[]).includes(days)) throw new OpsError(`Open it for ${SUPPORT_ACCESS.days.join(", ")} days.`);
  const db = await getDb();
  const ws = await getWorkspace(ctx.workspaceId);
  const now = clock();
  const before = ws.supportUntil && ws.supportUntil > now ? ws.supportUntil : null;
  const until = days === null ? null : new Date(now.getTime() + days * 86400_000);
  await db.update(s.workspaces).set({ supportUntil: until }).where(eq(s.workspaces.id, ctx.workspaceId));
  await journalWrite(ctx, "decision", until ? msg(ctx).supportOpened(days!) : msg(ctx).supportClosed, { until, days, before }, { type: until ? "support.opened" : "support.closed" });
  return { until };
});

/**
 * The companies the operator's debug address may read: their own companies and sandboxes, and every company whose
 * owner opened it to support and whose time has not run out. Names and ids only.
 */
export async function operatorReadable(own: string[], now = new Date()) {
  const db = await getDb();
  const [mine, opened] = await Promise.all([
    operatorOwnWorkspaces(own),
    db.select({ id: s.workspaces.id, name: s.workspaces.name, until: s.workspaces.supportUntil }).from(s.workspaces).where(gt(s.workspaces.supportUntil, now)).limit(200),
  ]);
  const ids = new Set(mine.map((w) => w.id));
  return [
    ...mine.map((w) => ({ id: w.id, name: w.name, sandbox: w.sandbox, email: w.email, until: null as Date | null })),
    ...opened.filter((w) => !ids.has(w.id)).map((w) => ({ id: w.id, name: w.name, sandbox: false, email: null as string | null, until: w.until })),
  ];
}

/** One of the operator's own companies as text: how it is set up, its journeys, its advisor conversations and its latest journal. */
export async function operatorDebugWorkspace(workspaceId: string, own: string[]) {
  const mine = (await operatorReadable(own)).find((w) => w.id === workspaceId);
  if (!mine) throw new OpsError("Not one of the operator's own companies, nor one opened to support");
  const db = await getDb();
  const [brief, view, chats, journal] = await Promise.all([
    advisorBrief(workspaceId),
    journeyView(workspaceId),
    db.select().from(s.advisorChats).where(eq(s.advisorChats.workspaceId, workspaceId)).orderBy(desc(s.advisorChats.updatedAt)).limit(10),
    journalSearch(workspaceId, { limit: 80 }),
  ]);
  const scene = (st: (typeof view.stages)[number]) => Object.entries(st.scene ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(" | ");
  const domain = mail.emailDomain();
  const slug = domain ? (await getWorkspace(workspaceId)).inboxSlug : null;
  return [
    `Company ${mine.name} (${workspaceId})${mine.sandbox ? " [sandbox]" : ""} · ${mine.email ?? ""}`,
    `Its own address: ${slug ? `${slug}@${domain}` : "none yet"}${mail.outboundConfigured() ? " (sends without a mailbox of its own)" : ""} · tools: ?ws=${workspaceId}&tool=`,
    "", "== Brief ==", brief,
    "", "== Journeys ==",
    ...view.journeys.flatMap((j) => [`# ${j.name} [${j.key}]${j.leadsInto ? ` way in -> ${j.leadsInto}` : ""} · cast: ${j.cast?.who ?? "-"}`, ...j.stages.map((st, i) => `  ${i + 1}. ${st.name} [${st.key}]${st.confirmedAt ? " confirmed" : ""}${st.picture ? " picture" : ""} · ${scene(st)}`)]),
    "", "== Advisor conversations (latest 10) ==",
    ...chats.map((c) => advisorTranscript(c, mine.name)),
    "", "== Journal (latest 80) ==",
    ...journal.map((e) => `${e.at.toISOString()} ${e.type ?? e.kind} ${e.actor}: ${e.summary.slice(0, 300)}`),
  ].join("\n");
}

/**
 * Whether the sync with the AI's own app keeps its promise, for one company the operator may read, as text: the backlog
 * live and as the desk reads it, whether a sync is due, what is open by kind and name with its state and since when,
 * what the founder keeps out, the last comparisons, the rhythm of `sync_check`, and whether the briefing of the AI doing
 * the work carries what it must do. Names of pieces only (the AI's bots, routines, services), never their wording.
 */
export async function operatorDebugSync(workspaceId: string, own: string[], now = clock()) {
  const mine = (await operatorReadable(own)).find((w) => w.id === workspaceId);
  if (!mine) throw new OpsError("Not one of the operator's own companies, nor one opened to support");
  const ws = await getWorkspace(workspaceId);
  const [live, measured, due, past, ready, places, ignored, compared, schedules, skills] = await Promise.all([
    syncBacklog(workspaceId, now),
    syncBacklog(workspaceId, now, { measured: true }),
    syncDue(workspaceId, now),
    syncHistory(workspaceId, SYNC_PROMISE.days, now),
    takeoverReadiness(workspaceId, now),
    mirrorList(workspaceId, undefined, now),
    mirrorIgnored(workspaceId),
    journalQuery(workspaceId, { type: "mirror.*", limit: 15 }),
    scheduleList(workspaceId),
    getDb().then((db) => db.select({ key: s.skills.key, active: s.skills.active, trigger: s.skills.trigger }).from(s.skills).where(and(eq(s.skills.workspaceId, workspaceId), eq(s.skills.key, "sync_check"))).limit(1)),
  ]);
  const t = (d: Date | null | undefined) => (d ? d.toLocaleString("sv-SE", { timeZone: ws.timezone }).slice(5, 16) : "never");
  const back = (b: typeof live) => (!b ? "nothing mirrored" : `${b.minutes === null ? "never clean" : `${b.minutes} min behind (clean ${t(b.cleanAt)})`}, ${b.kept ? "within" : "past"} the promise of ${SYNC_PROMISE.minutes} min; open ${b.open}, only the founder's ${b.onlyThere}, last compared ${t(b.syncedAt)}`);
  const lines = [`Sync of ${mine.name} (${workspaceId}) · ${t(now)} ${ws.timezone}`, ""];
  lines.push("== Backlog ==", `  live:     ${back(live)}`, `  desk:     ${back(measured)}${measured ? ` · measured ${t(measured.measuredAt)}` : ""}`);
  if (past) lines.push(`  ${SYNC_PROMISE.days} days: ${past.share === null ? "nothing measured" : `${Math.round(past.share * 100)} % within the promise`} since ${t(past.from)}`);
  lines.push(`  due now:  ${due ? `yes, ${due.minutesBehind ?? "never clean"} min behind, ${due.open} open, last compared ${t(due.lastCompared)}` : "no"}`);
  lines.push("", "== Gaps (live) ==", ...ready.gaps.map((g) => `  ${g.key}${"count" in g ? ` ${g.count}` : ""}${"pieces" in g ? `: ${g.pieces.map((p) => `${p.kind} ${p.name}${"state" in p ? ` [${p.state}]` : ""}`).join(", ")}` : ""}`));
  const open = places.flatMap((p) => p.pieces.filter((x) => !["in_step", "present", "cut_at_source", "moved", "ignored"].includes(x.state)).map((x) => ({ ...x, livesIn: p.livesIn })));
  lines.push("", `== Open pieces (${open.length}) ==`, ...open.map((x) => `  ${x.livesIn} ${x.kind} "${x.name}" ${x.state}, checked ${t(x.checkedAt)} (${x.daysSinceCheck} d)`));
  // Where each open piece differs, as the last mirror_check found it: the first line there and here.
  const differing = (await syncOpenPieces(workspaceId)).filter((x) => x.differs);
  if (differing.length) lines.push("", "== Where it differs ==", ...differing.flatMap((x) => [`  ${x.kind} "${x.name}" line ${x.differs!.line}:`, `    there: ${x.differs!.there}`, `    here:  ${x.differs!.here}`]));
  lines.push("", `== Kept out by the founder (${ignored.length}) ==`, ...ignored.map((x) => `  ${x.kind} "${x.name}"`));
  lines.push("", "== Last comparisons ==", ...compared.map((e) => `  ${t(e.at)} ${e.type} ${e.actor}: ${e.summary.slice(0, 160)}`));
  const runs = schedules.filter((p) => p.skillKey === "sync_check" || /sync_check/i.test(p.title));
  const every = (r: unknown) => (r && typeof r === "object" && "everyHours" in r ? (r as { everyHours?: number }).everyHours ?? 0 : 0);
  const kept = (r: unknown) => every(r) > 0 && every(r) <= (SYNC_RHYTHM.everyHours ?? 3) && (r as { time?: string }).time! <= "03:00" && ((r as { untilTime?: string }).untilTime ?? "23:59") >= "21:00";
  lines.push("", "== sync_check ==", skills[0] ? `  skill: ${skills[0].active ? "active" : "off"}, trigger ${JSON.stringify(skills[0].trigger)}` : "  skill: missing",
    ...(runs.length ? runs.map((p) => `  entry ${p.id.slice(0, 8)} "${p.title}" ${p.active ? "active" : "off"} ${JSON.stringify(p.recurrence)}${kept(p.recurrence) ? ` (every ${every(p.recurrence)} h)` : ` (NOT every ${SYNC_RHYTHM.everyHours} h or more often round the clock)`}${p.runsIn ? ` runs in ${p.runsIn}` : ""}`) : ["  no timetable entry"]));
  // What the AI doing the work is told: the briefing as its access gets it, before the answer is fitted (`do` texts are never cut).
  const told = await briefing(workspaceId, undefined, ws.primaryAccessId ?? undefined).catch(() => null) as Record<string, unknown> | null;
  const size = told ? Buffer.byteLength(JSON.stringify(told, null, 1), "utf8") : 0;
  const sb = told?.syncBehind as { do?: string; minutesBehind?: number | null } | undefined;
  lines.push("", "== Briefing of the AI doing the work ==", told ? `  ${Math.round(size / 1000)} KB before fitting into 14 KB; syncBehind ${sb ? `present (do ${sb.do?.length ?? 0} chars, kept whole)` : "absent"}; readyToHandOver ${told.readyToHandOver ? "present" : "absent"}` : "  could not be built");
  return lines.join("\n");
}

/**
 * Why routines are missed, for one company the operator may read (`operatorReadable`), as text: every access with when
 * it last called and how it is woken (whether an address is set, never the address), then every active timetable entry
 * with who carries it, where it runs, whether its wording reports here (`routineReportStep`), the last runs and today's
 * times with their state as the pulse reads them, and per member the reports of the last day that named no routine.
 * Read only, nothing journalled beyond what the debug address already notes; no person's data, no routine wording.
 */
export async function operatorDebugRoutines(workspaceId: string, own: string[], now = clock()) {
  const mine = (await operatorReadable(own)).find((w) => w.id === workspaceId);
  if (!mine) throw new OpsError("Not one of the operator's own companies, nor one opened to support");
  const db = await getDb();
  const ws = await getWorkspace(workspaceId);
  const since = new Date(now.getTime() - 86400_000);
  const [tokens, roles, entries, carriers, pulse, runs, reports, reach] = await Promise.all([
    listAgentTokens(workspaceId, { all: true }),
    db.select({ key: s.roles.key, name: s.roles.name, way: s.roles.way }).from(s.roles).where(eq(s.roles.workspaceId, workspaceId)),
    db.select({ id: s.schedules.id, title: s.schedules.title, instructions: s.schedules.instructions, runsIn: s.schedules.runsIn, roleKey: s.schedules.roleKey, skillKey: s.schedules.skillKey, recurrence: s.schedules.recurrence }).from(s.schedules).where(and(eq(s.schedules.workspaceId, workspaceId), eq(s.schedules.active, true))).limit(500),
    routineCarriers(workspaceId),
    companyPulse(workspaceId, now),
    db.select({ scheduleId: s.scheduleRuns.scheduleId, dueAt: s.scheduleRuns.dueAt, status: s.scheduleRuns.status, actor: s.scheduleRuns.actor, finishedAt: s.scheduleRuns.finishedAt }).from(s.scheduleRuns)
      .where(and(eq(s.scheduleRuns.workspaceId, workspaceId), gte(s.scheduleRuns.dueAt, new Date(now.getTime() - 7 * 86400_000)))).orderBy(desc(s.scheduleRuns.dueAt)).limit(1000),
    journalQuery(workspaceId, { type: "work.reported", from: since, limit: 300 }),
    accessReach(workspaceId, now),
  ]);
  const t = (d: Date | null | undefined) => (d ? d.toLocaleString("sv-SE", { timeZone: ws.timezone }).slice(5, 16) : "never");
  const nameOf = new Map(roles.map((r) => [r.key, r.name]));
  const primary = ws.primaryAccessId;
  const todayOf = Map.groupBy(pulse.today, (o) => o.scheduleId);
  const runsOf = Map.groupBy(runs, (r) => r.scheduleId);
  // Reports of the last day per member, and how many of them named a routine (a schedule key).
  const per = new Map<string, { all: number; routine: number }>();
  for (const e of reports) {
    const who = e.refs.find((r) => r.kind === "by")?.key ?? e.refs.find((r) => r.kind === "role")?.key ?? "(co-founder)";
    const c = per.get(who) ?? { all: 0, routine: 0 };
    c.all++;
    if (e.refs.some((r) => r.kind === "schedule")) c.routine++;
    per.set(who, c);
  }
  const bodies = await skillBodiesOf(workspaceId, entries.map((e) => e.skillKey));
  const steps = entries.map((e) => ({ e, step: e.runsIn ? routineReportStep(routineWording(e.instructions, e.skillKey && bodies.get(e.skillKey)), e.id) : "here" as const }));
  const counted = (k: string) => steps.filter((x) => x.step === k).length;
  return [
    `Routines of ${mine.name} (${workspaceId}) · ${t(now)} ${ws.timezone}`,
    `Active entries: ${entries.length} · run elsewhere: ${entries.filter((e) => e.runsIn).length} · report step ok ${counted("ok")}, without routine_id ${counted("no_id")}, missing ${counted("missing")}, prompt unknown ${counted("unknown")}`,
    `Today: done ${pulse.totals.done}, missed ${pulse.totals.missed}, waiting for an AI ${pulse.totals.waiting}, still to come ${pulse.totals.coming}`,
    "", "== Accesses ==",
    ...tokens.map((a) => `  ${a.id.slice(0, 8)} ${a.name}${a.id === primary ? " [primary]" : ""}${a.roleKey ? ` member=${a.roleKey}` : ""}${a.scope ? " [scoped]" : ""} ${a.access} · last call ${t(a.lastUsedAt)}${a.lastTool ? ` (${a.lastTool})` : ""} · client ${a.clientName ?? "-"} · wake: ${a.nudgeUrl ? `address (${reach.get(a.id)?.state ?? "?"})` : "no address"}${a.wakeEveryMinutes ? `, own rhythm every ${a.wakeEveryMinutes} min (${a.wakeWhere ?? "?"})` : ""}`),
    "", "== Reports of the last 24 h per member (all / naming a routine) ==",
    ...[...per].map(([k, c]) => `  ${nameOf.get(k) ?? k}: ${c.all} / ${c.routine}`),
    "", "== Entries (time · member · carrier · runs in · report step) ==",
    ...steps.sort((a, b) => a.e.title.localeCompare(b.e.title)).flatMap(({ e, step }) => {
      const w = carriers.who.get(e.id);
      const last = (runsOf.get(e.id) ?? []).slice(0, 3).map((r) => `${t(r.dueAt)} ${r.status}`).join(", ");
      const today = (todayOf.get(e.id) ?? []).map((o) => `${t(o.at).slice(6)} ${o.state}${o.missed ? `(${o.missed.why}→${o.missed.fix})` : ""}`).join(", ");
      return [`  ${e.id.slice(0, 8)} ${e.title}`, `      ${JSON.stringify(e.recurrence)} · ${e.roleKey ? nameOf.get(e.roleKey) ?? e.roleKey : "co-founder"} · ${w ? `${w.carrier}${w.ai ? ` via ${w.ai}` : ""}, last seen ${t(w.lastSeen)}${w.woken ? ", woken" : ""}` : "-"} · ${e.runsIn ? e.runsIn.split(/[,(]/)[0].trim() : "here"} · step ${step}${e.skillKey ? ` · skill ${e.skillKey}` : ""}`, `      today: ${today || "-"} · last runs: ${last || "none in 7 days"}`];
    }),
  ].join("\n");
}

/**
 * One reading tool of the MCP server called for a company the operator may read (`operatorReadable`), as the
 * co-founder would see it, read-only and without what `supportOffers` holds back. Without a tool, the list of those it
 * may call. Every call is journalled in that company (`support.read`, tool and arguments), so its owner sees what was read.
 */
export async function operatorDebugTool(workspaceId: string, own: string[], tool?: string | null, args: Record<string, unknown> = {}, who?: string) {
  const mine = (await operatorReadable(own)).find((w) => w.id === workspaceId);
  if (!mine) throw new OpsError("Not one of the operator's own companies, nor one opened to support");
  const ws = await getWorkspace(workspaceId);
  // Who read is named in the company's journal: the name the operator gave that person, never their address.
  const ctx: Ctx = { workspaceId, actor: who ? `support:${who}` : "support", locale: ws.locale as Locale, readOnly: true, support: true };
  const { mcpClient } = await import("../mcp");
  const { client, close } = await mcpClient(ctx);
  try {
    if (!tool) {
      const { tools } = await client.listTools();
      return ["Tools support may call (?ws=<id>&tool=<name>&args=<json>):", ...tools.map((t) => `  ${t.name}  ${(t.description ?? "").split(/(?<=\.)\s/)[0].slice(0, 160)}`)].join("\n");
    }
    const r = (await client.callTool({ name: tool, arguments: args })) as { isError?: boolean; content?: { type: string; text?: string }[] };
    const text = (r.content ?? []).map((c) => c.text ?? "").join("\n");
    if (r.isError) throw new OpsError(text || `${tool} failed`);
    await supportRead(ctx, tool, args);
    return text;
  } finally {
    await close();
  }
}

/**
 * Who may use the debug address (`/api/admin/debug`), each with a key of their own (rule 27): the operators
 * (`ADMIN_EMAILS`, passed in as `admins`) and the people they marked for support. A key is made by its person on
 * /admin, signed in with the address the sign-in provider vouches for, shown once and kept only as its hash; it runs
 * out after `days`, can be revoked, and holds only while its person may still do support. A support person reads only
 * companies opened to support; the operators also their own. These rows belong to no workspace and say who did what;
 * what is read is journalled in the company read, under the person's name.
 */
export const SUPPORT_KEYS = { days: 30, perPerson: 5, prefix: "cfs_", /** How recent a sign-in must be to approve the support connector. */ freshMinutes: 10 } as const;

const normalEmail = (e: string) => e.trim().toLowerCase();

export async function supportPeopleList() {
  const db = await getDb();
  return db.select().from(s.supportPeople).orderBy(s.supportPeople.addedAt).limit(200);
}

/** An operator marks someone for support. Only an operator calls it; the caller checks that. */
export async function supportPersonAdd(by: string, email: string, name: string) {
  const mail = normalEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new OpsError("That is not an email address.");
  if (!name.trim()) throw new OpsError("Give the person a name; it is what a company's journal shows when they read.");
  const db = await getDb();
  await db.insert(s.supportPeople).values({ email: mail, name: name.trim().slice(0, 60), addedBy: normalEmail(by) }).onConflictDoUpdate({ target: s.supportPeople.email, set: { name: name.trim().slice(0, 60) } });
}

/** An operator takes someone off support; their keys stop holding at once. */
export async function supportPersonRemove(by: string, email: string) {
  const db = await getDb();
  const mail = normalEmail(email);
  await db.delete(s.supportPeople).where(eq(s.supportPeople.email, mail));
  await db.update(s.supportKeys).set({ revokedAt: new Date(), revokedBy: normalEmail(by) }).where(and(eq(s.supportKeys.email, mail), isNull(s.supportKeys.revokedAt)));
}

/** Whether a signed-in address may do support, and under which name. */
export async function supportPerson(email: string | null | undefined, admins: string[]) {
  if (!email) return null;
  const mail = normalEmail(email);
  const db = await getDb();
  const [row] = await db.select().from(s.supportPeople).where(eq(s.supportPeople.email, mail)).limit(1);
  const admin = admins.map(normalEmail).includes(mail);
  if (!row && !admin) return null;
  return { email: mail, name: row?.name ?? mail.split("@")[0], admin };
}

/** Makes a key for a person who may do support. The key itself is returned once and never kept. */
export async function supportKeyCreate(person: { email: string; name: string }, label: string) {
  const db = await getDb();
  const now = new Date();
  const live = await db.select({ id: s.supportKeys.id }).from(s.supportKeys).where(and(eq(s.supportKeys.email, person.email), isNull(s.supportKeys.revokedAt), gt(s.supportKeys.expiresAt, now))).limit(SUPPORT_KEYS.perPerson);
  if (live.length >= SUPPORT_KEYS.perPerson) throw new OpsError(`At most ${SUPPORT_KEYS.perPerson} keys hold at once. Revoke one first.`);
  const token = `${SUPPORT_KEYS.prefix}${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(now.getTime() + SUPPORT_KEYS.days * 86_400_000);
  const [row] = await db.insert(s.supportKeys).values({ email: person.email, name: person.name, label: label.trim().slice(0, 60) || "key", hash: hash(token), expiresAt }).returning({ id: s.supportKeys.id });
  return { id: row.id, token, expiresAt };
}

/**
 * The person's yes to the support connector on the consent page (`/api/support/mcp`): a key in the making, with a code
 * the application exchanges once within a few minutes, proving with PKCE that it asked. The caller has checked that the
 * person may do support and signed in a moment ago.
 */
export async function supportApprove(person: { email: string; name: string }, input: { client: OAuthClient; redirectUri: string; challenge: string }) {
  if (!redirectAllowed(input.client, input.redirectUri)) throw new OAuthError("invalid_request", "This redirect address does not belong to the application");
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(input.challenge)) throw new OAuthError("invalid_request", "A code challenge (PKCE, S256) is required");
  const db = await getDb();
  const now = new Date();
  // Codes nobody exchanged hold nothing; they go.
  await db.delete(s.supportKeys).where(and(isNotNull(s.supportKeys.codeHash), lt(s.supportKeys.codeExpiresAt, now)));
  // Approving the same application again replaces its key, so a re-added connector does not pile up keys.
  await db.update(s.supportKeys).set({ revokedAt: now, revokedBy: person.email }).where(and(eq(s.supportKeys.email, person.email), eq(s.supportKeys.clientId, input.client.id), isNull(s.supportKeys.revokedAt), isNull(s.supportKeys.codeHash)));
  const live = await db.select({ id: s.supportKeys.id }).from(s.supportKeys).where(and(eq(s.supportKeys.email, person.email), isNull(s.supportKeys.revokedAt), gt(s.supportKeys.expiresAt, now))).limit(SUPPORT_KEYS.perPerson);
  if (live.length >= SUPPORT_KEYS.perPerson) throw new OpsError(`At most ${SUPPORT_KEYS.perPerson} keys hold at once. Revoke one under /admin/keys first.`);
  const code = "cfsc_" + randomBytes(24).toString("hex");
  await db.insert(s.supportKeys).values({ email: person.email, name: person.name, label: input.client.name.slice(0, 60), hash: hash(randomBytes(32).toString("hex")), expiresAt: new Date(now.getTime() + SUPPORT_KEYS.days * 86_400_000), clientId: input.client.id, codeHash: hash(code), challenge: input.challenge, redirectUri: input.redirectUri, codeExpiresAt: new Date(now.getTime() + CODE_TTL * 1000) });
  return code;
}

/** The support connector's application hands in its code once, proves it asked (PKCE), and gets the person's key as its token. */
export async function supportExchange(input: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  const db = await getDb();
  const now = new Date();
  const challenge = createHash("sha256").update(input.verifier).digest("base64url");
  const token = SUPPORT_KEYS.prefix + randomBytes(32).toString("base64url");
  const [row] = await db
    .update(s.supportKeys)
    .set({ hash: hash(token), codeHash: null, challenge: null, codeExpiresAt: null })
    .where(and(eq(s.supportKeys.codeHash, hash(input.code)), gt(s.supportKeys.codeExpiresAt, now), eq(s.supportKeys.clientId, input.clientId), eq(s.supportKeys.redirectUri, input.redirectUri), eq(s.supportKeys.challenge, challenge), isNull(s.supportKeys.revokedAt)))
    .returning({ expiresAt: s.supportKeys.expiresAt });
  if (!row) throw new OAuthError("invalid_grant", "The code is unknown, used, expired, or does not belong to this request");
  return { access_token: token, token_type: "Bearer", expires_in: Math.floor((row.expiresAt.getTime() - now.getTime()) / 1000), scope: "read" };
}

/** The application gives its support key back (the connector was removed on its side). Unknown tokens are no error. */
export async function supportTokenRevoke(token: string) {
  if (!token.startsWith(SUPPORT_KEYS.prefix)) return false;
  const db = await getDb();
  const done = await db.update(s.supportKeys).set({ revokedAt: new Date(), revokedBy: "application" }).where(and(eq(s.supportKeys.hash, hash(token)), isNull(s.supportKeys.revokedAt))).returning({ id: s.supportKeys.id });
  return done.length > 0;
}

/** The keys an operator sees (everyone's) or a support person (their own), newest first, without anything secret. */
export async function supportKeyList(email: string | null) {
  const db = await getDb();
  return db
    .select({ id: s.supportKeys.id, email: s.supportKeys.email, name: s.supportKeys.name, label: s.supportKeys.label, createdAt: s.supportKeys.createdAt, expiresAt: s.supportKeys.expiresAt, lastUsedAt: s.supportKeys.lastUsedAt, revokedAt: s.supportKeys.revokedAt })
    .from(s.supportKeys)
    .where(and(isNull(s.supportKeys.codeHash), email ? eq(s.supportKeys.email, normalEmail(email)) : undefined))
    .orderBy(desc(s.supportKeys.createdAt))
    .limit(100);
}

/** Revokes a key: one's own, or as an operator anyone's. */
export async function supportKeyRevoke(by: { email: string; admin: boolean }, id: string) {
  const db = await getDb();
  const done = await db
    .update(s.supportKeys)
    .set({ revokedAt: new Date(), revokedBy: by.email })
    .where(and(eq(s.supportKeys.id, id), isNull(s.supportKeys.revokedAt), by.admin ? undefined : eq(s.supportKeys.email, by.email)))
    .returning({ id: s.supportKeys.id });
  if (!done.length) throw new OpsError("No such key, or it was revoked already.");
}

/** The person behind a key, while it holds; null otherwise. Notes when it was used last. */
export async function supportKeyResolve(token: string, admins: string[]) {
  if (!token.startsWith(SUPPORT_KEYS.prefix) || token.length > 100) return null;
  const db = await getDb();
  const now = new Date();
  const [key] = await db.select().from(s.supportKeys).where(eq(s.supportKeys.hash, hash(token))).limit(1);
  if (!key || key.revokedAt || key.expiresAt <= now) return null;
  const person = await supportPerson(key.email, admins);
  if (!person) return null;
  await db.update(s.supportKeys).set({ lastUsedAt: now }).where(eq(s.supportKeys.id, key.id));
  return { ...person, keyId: key.id, label: key.label };
}

/** A company an operator may look at in the browser for support: only while its owner keeps it open. */
export async function supportViewable(workspaceId: string) {
  if (!/^[0-9a-f-]{36}$/.test(workspaceId)) return null;
  const db = await getDb();
  const [ws] = await db.select().from(s.workspaces).where(and(eq(s.workspaces.id, workspaceId), gt(s.workspaces.supportUntil, new Date()))).limit(1);
  return ws ?? null;
}

/** An operator opened a company for support in the browser; its owner sees it in the journal under that person's name. */
export const supportViewed = act(async function supportViewed(ctx: Ctx, who: string) {
  await journalWrite(ctx, "observation", msg(ctx).supportViewed(who), { who }, { type: "support.viewed" });
});

/** What support read in a company, kept in its journal. */
export const supportRead = act(async function supportRead(ctx: Ctx, tool: string, args: Record<string, unknown>) {
  await journalWrite(ctx, "observation", msg(ctx).supportRead(tool, ctx.actor.startsWith("support:") ? ctx.actor.slice(8) : undefined), { tool, args: freeText(JSON.stringify(args).slice(0, 2000)) }, { type: "support.read" });
});

/**
 * How long the desk takes for one of the operator's own companies, piece by piece: every read the app layout and the
 * desk page make, each timed alone against the real database, then all of the first round at once as the page asks
 * them. Reads only, and shows times and counts, never content. For finding what makes a page slow.
 */
export async function operatorDebugTiming(workspaceId: string, own: string[]) {
  const mine = (await operatorReadable(own)).find((w) => w.id === workspaceId);
  if (!mine) throw new OpsError("Not one of the operator's own companies, nor one opened to support");
  const { channelsOf } = await import("../channels");
  const { mailboxesOf } = await import("../mail");
  const ws = await getWorkspace(workspaceId);
  const handovers = await handoverList(workspaceId);
  const toHuman = await itemList(workspaceId, "to_human");
  const alongside = startState(ws) === "alongside";
  const parts: [string, () => Promise<unknown>][] = [
    ["layout: itemList open", () => itemList(workspaceId, "to_human", "open")],
    ["layout+desk: cofounderPresence", () => cofounderPresence(workspaceId)],
    ["desk: itemList to_human", () => itemList(workspaceId, "to_human")],
    ["desk: itemList to_agent", () => itemList(workspaceId, "to_agent")],
    ["desk: deskStatus", () => deskStatus(workspaceId)],
    ["desk: settlingIn", () => settlingIn(workspaceId)],
    ["desk: teamTasks", () => teamTasks(workspaceId, { limit: 6 })],
    ["desk: roleList", () => roleList(workspaceId)],
    ["desk: deskBoard", () => deskBoard(workspaceId, { period: "week" })],
    ["desk: deskKpiChoices", () => deskKpiChoices(workspaceId)],
    ["desk: channelsOf", () => channelsOf(workspaceId)],
    ["desk: mailboxesOf", () => mailboxesOf(workspaceId)],
    ["desk: handoverList", () => handoverList(workspaceId)],
    ["desk: handoversClosed", () => handoversClosed(workspaceId)],
    ["desk: mailImportStatus", () => mailImportStatus(workspaceId)],
    ["desk: takenOverView", () => takenOverView(workspaceId)],
    ["desk: taskOverdueCount", () => taskOverdueCount(workspaceId)],
    ["desk 2: workerProgress", () => workerProgress(workspaceId, handovers.map((h) => h.id))],
    ["desk 2: filesAbout items", () => filesAbout(workspaceId, "item", toHuman.map((i) => i.id))],
    ["desk 2: documentsAbout items", () => documentsAbout(workspaceId, "item", toHuman.map((i) => i.id))],
    ["desk 2: inventoryCounts", () => inventoryCounts(workspaceId)],
    ...(alongside ? [["desk 2: mirrorInventory", () => mirrorInventory(workspaceId)] as [string, () => Promise<unknown>]] : []),
    ["inside settlingIn: takeoverReadiness", () => takeoverReadiness(workspaceId)],
    ["inside: mirrorList", () => mirrorList(workspaceId)],
    ["inside: mirrorCompleteCheck", () => mirrorCompleteCheck(workspaceId)],
    ["inside: journeyList", () => journeyList(workspaceId)],
    ["inside: deskFigures", () => deskFigures(workspaceId, { period: "week" })],
    ["inside: listAgentTokens", () => listAgentTokens(workspaceId)],
  ];
  const size = (v: unknown) => (Array.isArray(v) ? `${v.length} rows` : v && typeof v === "object" ? `${JSON.stringify(v).length} chars` : "");
  const lines: string[] = [];
  for (const [name, run] of parts) {
    const t0 = performance.now();
    try {
      const v = await run();
      lines.push(`${(performance.now() - t0).toFixed(0).padStart(6)} ms  ${name}  ${size(v)}`);
    } catch (e) {
      lines.push(`${(performance.now() - t0).toFixed(0).padStart(6)} ms  ${name}  failed: ${(e as Error).message}`);
    }
  }
  const t0 = performance.now();
  await Promise.all(parts.filter(([n]) => n.startsWith("desk:") || n.startsWith("layout")).map(([, run]) => run().catch(() => null)));
  const together = performance.now() - t0;
  const counts = await getDb().then((db) => Promise.all([
    db.select({ n: count() }).from(s.journal).where(eq(s.journal.workspaceId, workspaceId)),
    db.select({ n: count() }).from(s.items).where(eq(s.items.workspaceId, workspaceId)),
    db.select({ n: count() }).from(s.mirrors).where(eq(s.mirrors.workspaceId, workspaceId)),
    db.select({ n: count() }).from(s.records).where(eq(s.records.workspaceId, workspaceId)),
  ]));
  return [
    `Desk timing for ${mine.name} (${workspaceId}) · ${startState(ws)}`,
    `journal ${counts[0][0].n}, items ${counts[1][0].n}, mirrors ${counts[2][0].n}, records ${counts[3][0].n}`,
    "",
    "Each alone:",
    ...lines,
    "",
    `First round all at once (as the page asks it): ${together.toFixed(0)} ms`,
  ].join("\n");
}

/** One advisor conversation by its short code, for the operator: any conversation that was reported, or any in their own companies. */
export async function operatorDebugChat(code: string, own: string[]) {
  const db = await getDb();
  const prefix = code.replace(/[^0-9a-f]/gi, "").toLowerCase().slice(0, 32);
  if (prefix.length < 6) throw new OpsError("A conversation's code has six characters");
  const mine = new Set((await operatorReadable(own)).map((w) => w.id));
  const rows = await db
    .select({ chat: s.advisorChats, company: s.workspaces.name })
    .from(s.advisorChats)
    .innerJoin(s.workspaces, eq(s.workspaces.id, s.advisorChats.workspaceId))
    .where(sql`replace(${s.advisorChats.id}::text, '-', '') like ${`${prefix}%`}`)
    .limit(5);
  const allowed = rows.filter((r) => r.chat.reportedAt || mine.has(r.chat.workspaceId));
  if (!allowed.length) throw new OpsError("No reported conversation, and none in the operator's own companies or one opened to support, has this code");
  return allowed.map((r) => advisorTranscript(r.chat, r.company)).join("\n\n");
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { BACKUP_TABLES, normalEmail };
