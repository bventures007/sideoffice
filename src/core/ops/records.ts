import { getDb, schema as s } from "@/db";
import { eq, and, sql, desc, gt, type SQL, or, count, inArray, ilike, getTableColumns } from "drizzle-orm";
import { type ContractIdentity, type RefPaths, objectRefs, type Ref, normalise } from "../refs";
import { unmarkedPersonal } from "../personal-fields";
import { CONTRACT_TEMPLATES } from "../contract-templates";
import { inPack } from "../packs";
import { type AccessScope, scopeContract } from "../access-scope";
import { type Ctx, OpsError, act, ajv, msg } from "./base";
import { historyStart, journalRead, planGate } from "./plans";
import { freeText, journalOpen, journalQuery, journalWrite, personalFields } from "./journal";
import { rawGet, schemaProblem } from "./sources";
import { kpiRecount } from "./kpis";
import { itemCreate } from "./desk";
import { allowedRefs, countGate, enforceRules, plainChanges, ruleControlSample, tellAboutCounts } from "./rules";
import { packOf } from "./skills";
import { type ContactBrief, contactBriefs, contactFromRole } from "./contacts";

// ---------- Contracts & Records ----------

export async function contractList(workspaceId: string) {
  const db = await getDb();
  return db.select().from(s.contracts).where(eq(s.contracts.workspaceId, workspaceId)).orderBy(s.contracts.name);
}

export async function contractGet(workspaceId: string, name: string) {
  const db = await getDb();
  const [c] = await db.select().from(s.contracts).where(and(eq(s.contracts.workspaceId, workspaceId), eq(s.contracts.name, name)));
  if (!c) throw new OpsError(`Contract "${name}" does not exist. Use contract_list to see existing contracts.`);
  return c;
}

/**
 * A contract may only be set when every field that looks like a person's data is declared: handed to the address
 * book by `identity`, sealed per person by `"x-personal": true`, or said not to be a person's by `false` (rule 2).
 * The journal never forgets, so this is asked before the first object, on every way a contract comes in.
 */
export function assertPersonalMarked(name: string, schema: unknown, identity?: ContractIdentity | null) {
  const open = unmarkedPersonal(schema, identity);
  if (!open.length) return;
  throw new OpsError(
    `Contract "${name}": ${open.map((f) => `"${f}"`).join(", ")} ${open.length === 1 ? "looks" : "look"} like a person's data (an email, a phone number, a name). ` +
      `The journal keeps every saved object for good, so say what each is before anything is saved: "x-personal": true on the field seals it per person; ` +
      `naming it in identity hands who it is to the address book (rule: the object keeps the contact's key); "x-personal": false says it is no person's (a company's general address).`,
  );
}

export const contractUpsert = act(async function contractUpsert(ctx: Ctx, name: string, schema: object, rules: string, refs?: RefPaths, identity?: ContractIdentity | null) {
  try {
    ajv.compile(schema);
  } catch (e) {
    throw new OpsError(`Invalid JSON schema: ${(e as Error).message}`);
  }
  const db = await getDb();
  const [was] = await db.select().from(s.contracts).where(and(eq(s.contracts.workspaceId, ctx.workspaceId), eq(s.contracts.name, name)));
  // Asked for a new contract and for a changed shape; a change of the rules' wording alone leaves what is stored as it was.
  const nextIdentity = identity !== undefined ? identity : (was?.identity ?? null);
  if (!was || !same(was.schema, schema) || !same(was.identity ?? null, nextIdentity)) assertPersonalMarked(name, schema, nextIdentity);
  const [c] = await db
    .insert(s.contracts)
    .values({ workspaceId: ctx.workspaceId, name, schema, rules, refs: refs ?? null, identity: identity ?? null })
    .onConflictDoUpdate({
      target: [s.contracts.workspaceId, s.contracts.name],
      set: { schema, rules, ...(refs ? { refs } : {}), ...(identity !== undefined ? { identity } : {}), version: sql`${s.contracts.version} + 1`, updatedAt: new Date() },
    })
    .returning();
  await journalWrite(ctx, "decision", msg(ctx).contractSet(name, c.version), { schema, rules, refs: c.refs, identity: c.identity, ...(was ? { before: { schema: was.schema, rules: was.rules, refs: was.refs, identity: was.identity, version: was.version } } : {}) }, { type: "contract.saved", refs: [{ kind: "contract", key: name }] });
  return c;
});

/**
 * An agent's way to change a contract that exists: a contract decides what gets in, so loosening or tightening
 * one is the human's call. The proposal says in words what changes and how many existing objects would no
 * longer satisfy it; with the human's yes the platform sets it (`itemResolve`). A new contract needs no approval.
 */
export const contractPropose = act(async function contractPropose(ctx: Ctx, name: string, schema: Record<string, unknown>, rules: string, refs: RefPaths | undefined, reason: string, identity?: ContractIdentity | null) {
  const current = await contractGet(ctx.workspaceId, name);
  try {
    ajv.compile(schema);
  } catch (e) {
    throw new OpsError(`Invalid JSON schema: ${(e as Error).message}`);
  }
  // Refused before the human is asked: a yes could not set it.
  const nextIdentity = identity !== undefined ? identity : (current.identity ?? null);
  if (!same(current.schema, schema) || !same(current.identity ?? null, nextIdentity)) assertPersonalMarked(name, schema, nextIdentity);
  const props = (sc: unknown) => ((sc as { properties?: Record<string, unknown> } | null)?.properties ?? {});
  const required = (sc: unknown) => new Set(((sc as { required?: string[] } | null)?.required ?? []));
  const [before, after] = [props(current.schema), props(schema)];
  const [reqBefore, reqAfter] = [required(current.schema), required(schema)];
  const diff = {
    added: Object.keys(after).filter((k) => !(k in before)),
    removed: Object.keys(before).filter((k) => !(k in after)),
    nowRequired: [...reqAfter].filter((k) => !reqBefore.has(k)),
    noLongerRequired: [...reqBefore].filter((k) => !reqAfter.has(k)),
    changed: Object.keys(after).filter((k) => k in before && !same(before[k], after[k])),
    rules: rules.trim() !== current.rules.trim(),
    refs: refs !== undefined && !same(refs, current.refs ?? {}),
    identity: identity !== undefined && !same(identity, current.identity ?? null),
  };
  const db = await getDb();
  const existing = await db.select({ data: s.records.data }).from(s.records).where(and(eq(s.records.workspaceId, ctx.workspaceId), eq(s.records.contract, name))).orderBy(desc(s.records.updatedAt)).limit(2000);
  const failing = existing.filter((r) => schemaProblem(schema, r.data)).length;
  const body = [msg(ctx).contractDiff(diff), msg(ctx).contractFit(existing.length, failing), reason, msg(ctx).contractApprove].join("\n\n");
  const item = await itemCreate(ctx, { direction: "to_human", kind: "approval", title: msg(ctx).contractProposal(name), body, refs: [{ kind: "contract", key: name }] });
  await db.update(s.items).set({ contractChange: { name, schema, rules, ...(refs ? { refs } : {}), ...(identity !== undefined ? { identity } : {}) } }).where(eq(s.items.id, item.id));
  await journalWrite(ctx, "action", item.title, { itemId: item.id, name, schema, rules, refs: refs ?? null, ...(identity !== undefined ? { identity } : {}), diff, existing: existing.length, failing, reason }, { type: "contract.proposed", refs: [{ kind: "item", key: item.id }, { kind: "contract", key: name }] });
  return { ...item, diff, existing: existing.length, failing };
});

/** What an agent's contract_save does: a new contract is set, a change to an existing one is proposed. */
export const contractSaveByAgent = act(async function contractSaveByAgent(ctx: Ctx, name: string, schema: Record<string, unknown>, rules: string, refs: RefPaths | undefined, reason?: string, identity?: ContractIdentity | null) {
  const exists = await contractGet(ctx.workspaceId, name).catch(() => null);
  if (!exists || ctx.actor.startsWith("human:")) return { saved: true as const, contract: await contractUpsert(ctx, name, schema, rules, refs, identity) };
  if (!reason?.trim()) throw new OpsError(`The contract "${name}" exists. Changing it needs the human's approval: call again with reason, saying what the change is for.`);
  const item = await contractPropose(ctx, name, schema, rules, refs, reason, identity);
  return { saved: false as const, proposed: true, id: item.id, status: item.status, note: "Put to the human. The contract is unchanged until they approve." };
});

export const recordUpsert = act(async function recordUpsert(ctx: Ctx, contract: string, key: string, data: unknown, rawItemId?: string, via?: string) {
  const c = await contractGet(ctx.workspaceId, contract);
  const validate = ajv.compile(c.schema as object);
  if (!validate(data)) {
    throw new OpsError(`Data does not satisfy contract "${contract}": ${ajv.errorsText(validate.errors)}`);
  }
  const db = await getDb();
  if (rawItemId) await rawGet(ctx.workspaceId, rawItemId);
  const { notices, allowed: ruled } = await enforceRules(ctx, contract, key, data, objectRefs(contract, c.refs, data));
  // Who someone is goes to their contact; the object keeps the contact's key (rule 35, `ContractIdentity`).
  if (c.identity && data && typeof data === "object" && !Array.isArray(data)) data = (await contactFromRole(ctx, c.identity, data as Record<string, unknown>)).data;
  // Saving what is already there is not a change: no new version, no journal entry that looks like one. This is
  // what makes repeated deliveries harmless. A source that led here is still closed and leaves its trace.
  const existing = await recordGet(ctx.workspaceId, contract, key);
  if (existing && same(existing.data, data)) {
    if (rawItemId && rawItemId !== existing.rawItemId) {
      await db.update(s.rawItems).set({ status: "processed", note: `${contract}/${key}` }).where(eq(s.rawItems.id, rawItemId));
      await journalWrite(ctx, "fact", msg(ctx).recordUnchanged(contract, key), { record: `${contract}/${key}`, rawItemId }, { type: "source.unchanged", refs: [{ kind: contract, key }, { kind: "raw", key: rawItemId }] });
    }
    return { ...existing, unchanged: true };
  }
  // A new object counts against the monthly volume; changing one that exists never does.
  if (!existing) await planGate(ctx, "objects");
  const { notices: counted, allowed: countedOk } = await countGate(ctx, `${contract}.saved`, [{ kind: contract, key }, ...objectRefs(contract, c.refs, data)]);
  const allowed = [...ruled, ...countedOk.filter((r) => !ruled.some((o) => o.key === r.key))];
  const [r] = await db
    .insert(s.records)
    .values({ workspaceId: ctx.workspaceId, contract, key, data, rawItemId: rawItemId ?? null })
    .onConflictDoUpdate({
      target: [s.records.workspaceId, s.records.contract, s.records.key],
      set: { data, updatedAt: new Date(), ...(rawItemId ? { rawItemId } : {}) },
    })
    .returning();
  if (rawItemId) {
    await db.update(s.rawItems).set({ status: "processed", note: `${contract}/${key}` }).where(eq(s.rawItems.id, rawItemId));
  }
  // The record's own key, the keys its contract declares, and where it came from: this is what makes it traceable.
  const keys = [{ kind: contract, key }, ...objectRefs(contract, c.refs, data), ...(rawItemId ? [{ kind: "raw", key: rawItemId }] : [])];
  // What moved in its plain fields (a status from → to), with what was a person's left out, and the rules it ran under.
  const personalKeys = new Set(Object.entries(((c.schema as { properties?: Record<string, { "x-personal"?: unknown }> }).properties ?? {})).filter(([, p]) => p?.["x-personal"] === true).map(([k]) => k));
  const changed = existing ? Object.fromEntries(Object.entries(plainChanges(existing.data, data)).filter(([k]) => !personalKeys.has(k))) : {};
  const entry = await journalWrite(ctx, "action", msg(ctx).recordSaved(contract, key), { contract, key, data: personalFields(c.schema, data), rawItemId, ...(via ? { via } : {}), ...(Object.keys(changed).length ? { changed } : {}), ...(allowed.length ? { allowedBy: allowed.map((r) => r.key) } : {}) }, { type: `${contract}.saved`, refs: [...keys, ...allowedRefs(allowed)] });
  await indexRecord(ctx.workspaceId, contract, key, keys.filter((k) => k.kind !== "raw"));
  await kpiRecount(ctx, contract);
  await ruleControlSample(ctx, allowed, { id: entry.id, summary: entry.summary, type: entry.type }, [{ kind: contract, key }]);
  await tellAboutCounts(ctx, counted);
  // Rules that only want the human told: one open note per rule and object, however often it is saved.
  for (const rule of notices) {
    const title = msg(ctx).ruleNotice(rule.title, contract, key);
    const [open] = await db.select({ id: s.items.id }).from(s.items).where(and(eq(s.items.workspaceId, ctx.workspaceId), eq(s.items.title, title), eq(s.items.status, "open"))).limit(1);
    if (!open) await itemCreate(ctx, { direction: "to_human", kind: "info", title, body: rule.text, refs: [{ kind: contract, key }, { kind: "rule", key: rule.key }] });
  }
  return { ...r, unchanged: false };
});

/**
 * Changes only the fields given (rule 39: the agent's tool for correcting, never a form): `data` is laid over the
 * object that is there, `unset` takes fields away, and the whole goes through `recordUpsert`, so schema, rules,
 * contacts and journal hold as for any save. An object not there yet is made from `data` alone.
 */
export const recordPatch = act(async function recordPatch(ctx: Ctx, contract: string, key: string, data: Record<string, unknown>, opts: { unset?: string[]; rawItemId?: string; via?: string } = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new OpsError("data is an object of the fields that change.");
  const existing = await recordGet(ctx.workspaceId, contract, key);
  const was = existing && existing.data && typeof existing.data === "object" && !Array.isArray(existing.data) ? (existing.data as Record<string, unknown>) : {};
  const merged: Record<string, unknown> = { ...was, ...data };
  for (const f of opts.unset ?? []) {
    if (f in data) throw new OpsError(`"${f}" is both set and taken away.`);
    delete merged[f];
  }
  return recordUpsert(ctx, contract, key, merged, opts.rawItemId, opts.via);
});

/** Ceiling of one call of `recordSaveMany`. */
export const RECORD_MANY = { items: 100 } as const;

/**
 * Many objects of one contract in one call, each saved by itself through `recordUpsert` (or `recordPatch` with
 * `merge`), so each is checked, counted and journalled as one save. A refusal (`OpsError`: the schema, a rule, a
 * ceiling) is that item's alone and is answered with why; anything else stops the call and nothing of it stays.
 */
export const recordSaveMany = act(async function recordSaveMany(ctx: Ctx, contract: string, items: { key: string; data: Record<string, unknown>; merge?: boolean; unset?: string[]; raw_item_id?: string }[]) {
  if (!items?.length) throw new OpsError("Give at least one item.");
  if (items.length > RECORD_MANY.items) throw new OpsError(`At most ${RECORD_MANY.items} items in one call; send the rest in the next.`);
  const keys = items.map((it) => String(it.key ?? "").trim());
  if (keys.some((k) => !k)) throw new OpsError("Every item needs its key.");
  if (new Set(keys).size !== keys.length) throw new OpsError("A key is given twice in this call; each object once.");
  await contractGet(ctx.workspaceId, contract);
  const out: { key: string; state: "created" | "updated" | "unchanged" | "refused"; error?: string }[] = [];
  for (const [i, it] of items.entries()) {
    try {
      const before = await recordGet(ctx.workspaceId, contract, keys[i]);
      const r = it.merge || it.unset?.length
        ? await recordPatch(ctx, contract, keys[i], it.data, { unset: it.unset, rawItemId: it.raw_item_id })
        : await recordUpsert(ctx, contract, keys[i], it.data, it.raw_item_id);
      out.push({ key: keys[i], state: r.unchanged ? "unchanged" : before ? "updated" : "created" });
    } catch (e) {
      if (!(e instanceof OpsError)) throw e;
      out.push({ key: keys[i], state: "refused", error: e.message });
    }
  }
  const count = (st: string) => out.filter((r) => r.state === st).length;
  return { contract, created: count("created"), updated: count("updated"), unchanged: count("unchanged"), refused: count("refused"), items: out };
});

/** Adds contracts from the library. One that already exists is left as it is. */
export const contractAddTemplates = act(async function contractAddTemplates(ctx: Ctx, names: string[]) {
  const db = await getDb();
  const locale = msg(ctx).locale;
  const added = [];
  for (const t of CONTRACT_TEMPLATES.filter((t) => names.includes(t.name))) {
    assertPersonalMarked(t.name, t.schema, t.identity);
    const [row] = await db
      .insert(s.contracts)
      .values({ workspaceId: ctx.workspaceId, name: t.name, schema: t.schema, rules: t.rules[locale], refs: t.refs, identity: t.identity ?? null, retention: t.retention ?? null })
      .onConflictDoNothing()
      .returning();
    if (!row) continue;
    await journalWrite(ctx, "decision", msg(ctx).contractSet(row.name, row.version), { schema: row.schema, rules: row.rules, refs: row.refs, ...(row.identity ? { identity: row.identity } : {}) }, { type: "contract.saved", refs: [{ kind: "contract", key: row.name }] });
    added.push(row);
  }
  return added;
});

/** The library's kinds of objects on offer to this company (its collection's), each with one line and whether it is already there. */
export async function contractLibrary(ctx: Ctx) {
  const locale = msg(ctx).locale;
  const [have, pack] = await Promise.all([contractList(ctx.workspaceId), packOf(ctx.workspaceId)]);
  const there = new Set(have.map((c) => c.name));
  return inPack(CONTRACT_TEMPLATES, pack).map((t) => ({ name: t.name, title: t.title[locale], about: t.rules[locale].split(/(?<=\.)\s/)[0], fields: Object.keys((t.schema as { properties?: object }).properties ?? {}), added: there.has(t.name) }));
}

/** Adds one kind of object from the library, unchanged. One that exists is left alone, whoever asks: changing it is `contractPropose`. */
export const contractAdd = act(async function contractAdd(ctx: Ctx, name: string) {
  const offered = inPack(CONTRACT_TEMPLATES, await packOf(ctx.workspaceId));
  if (!offered.some((t) => t.name === name)) throw new OpsError(`The library has no contract "${name}". On offer: ${offered.map((t) => t.name).join(", ")}`);
  const [added] = await contractAddTemplates(ctx, [name]);
  if (!added) return { added: false as const, name, note: "This contract already exists and was left as it is. Read it with contract_get; a change to it is proposed with contract_save." };
  return { added: true as const, name, contract: added };
});

/** Keeps the current-state key index in step with one object: which keys it carries now. Empty takes it out. */
async function indexRecord(workspaceId: string, contract: string, key: string, refs: Ref[]) {
  const db = await getDb();
  await db.delete(s.recordRefs).where(and(eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.contract, contract), eq(s.recordRefs.recordKey, key)));
  const rows = normalise(refs).map((r) => ({ workspaceId, kind: r.kind, key: r.key, contract, recordKey: key }));
  if (rows.length) await db.insert(s.recordRefs).values(rows).onConflictDoNothing();
}

/** The objects of one contract that carry a key, as they are now: the open invoices of a customer. */
export async function recordsByRef(workspaceId: string, contract: string, ref: Ref, limit = 500) {
  const db = await getDb();
  const [r] = normalise([ref]);
  if (!r) return [];
  const rows = await db
    .select({ key: s.records.key, data: s.records.data })
    .from(s.recordRefs)
    .innerJoin(s.records, and(eq(s.records.workspaceId, s.recordRefs.workspaceId), eq(s.records.contract, s.recordRefs.contract), eq(s.records.key, s.recordRefs.recordKey)))
    .where(and(eq(s.recordRefs.workspaceId, workspaceId), eq(s.recordRefs.kind, r.kind), eq(s.recordRefs.key, r.key), eq(s.recordRefs.contract, contract)))
    .limit(limit);
  return rows.map((row) => ({ key: row.key, data: (row.data ?? {}) as Record<string, unknown> }));
}

/**
 * Takes an object out of the current state. The journal keeps everything that was ever recorded about it and
 * gets a `<contract>.removed` entry, so the removal itself is a fact.
 */
export const recordRemove = act(async function recordRemove(ctx: Ctx, contract: string, key: string, reason: string) {
  const db = await getDb();
  const [row] = await db.delete(s.records).where(and(eq(s.records.workspaceId, ctx.workspaceId), eq(s.records.contract, contract), eq(s.records.key, key))).returning();
  if (!row) throw new OpsError(`${contract} "${key}" does not exist`);
  await indexRecord(ctx.workspaceId, contract, key, []);
  const c = await contractGet(ctx.workspaceId, contract).catch(() => null);
  await journalWrite(ctx, "decision", msg(ctx).recordRemoved(contract, key, reason), { contract, key, removed: true, reason: freeText(reason) }, { type: `${contract}.removed`, refs: [{ kind: contract, key }, ...objectRefs(contract, c?.refs, row.data)] });
  await kpiRecount(ctx, contract);
  return { contract, key };
});

/**
 * The current state as the journal alone tells it: every object's last saved version, minus what was removed.
 * Walks the workspace's entries in order, a page at a time. This is the proof that the records table is only a
 * view: it can be thrown away and built again from here.
 */
export async function stateFromJournal(workspaceId: string) {
  const db = await getDb();
  const state = new Map<string, { contract: string; key: string; data: unknown; rawItemId: string | null }>();
  for (let after = 0; ; ) {
    const page = await db
      .select({ id: s.journal.id, details: s.journal.details })
      .from(s.journal)
      .where(and(eq(s.journal.workspaceId, workspaceId), gt(s.journal.id, after), sql`jsonb_exists(${s.journal.details}, 'contract') and jsonb_exists(${s.journal.details}, 'key')`))
      .orderBy(s.journal.id)
      .limit(1000);
    if (!page.length) break;
    for (const e of await journalOpen(workspaceId, page)) {
      const d = e.details as { contract: string; key: string; data?: unknown; removed?: boolean; rawItemId?: string | null };
      const id = `${d.contract}\u0000${d.key}`;
      if (d.removed) state.delete(id);
      else if (d.data !== undefined) state.set(id, { contract: d.contract, key: d.key, data: d.data, rawItemId: d.rawItemId ?? state.get(id)?.rawItemId ?? null });
    }
    after = page.at(-1)!.id;
  }
  return [...state.values()];
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

/** Compares the current state with what the journal says it should be. */
export async function stateCheck(workspaceId: string) {
  const db = await getDb();
  const [expected, actual] = await Promise.all([stateFromJournal(workspaceId), db.select().from(s.records).where(eq(s.records.workspaceId, workspaceId))]);
  const have = new Map(actual.map((r) => [`${r.contract}\u0000${r.key}`, r]));
  const differing = expected.filter((e) => !same(have.get(`${e.contract}\u0000${e.key}`)?.data, e.data)).map((e) => `${e.contract}/${e.key}`);
  const want = new Set(expected.map((e) => `${e.contract}\u0000${e.key}`));
  const extra = actual.filter((r) => !want.has(`${r.contract}\u0000${r.key}`)).map((r) => `${r.contract}/${r.key}`);
  return { objects: expected.length, matches: differing.length === 0 && extra.length === 0, differing, extra };
}

/** Throws the current state away and builds it again from the journal. */
export const stateRebuild = act(async function stateRebuild(ctx: Ctx) {
  const db = await getDb();
  const state = await stateFromJournal(ctx.workspaceId);
  await db.delete(s.records).where(eq(s.records.workspaceId, ctx.workspaceId));
  for (let i = 0; i < state.length; i += 500) {
    await db.insert(s.records).values(state.slice(i, i + 500).map((r) => ({ ...r, workspaceId: ctx.workspaceId })));
  }
  // The key index of the current state is a view too: built again from the objects and their contracts.
  await db.delete(s.recordRefs).where(eq(s.recordRefs.workspaceId, ctx.workspaceId));
  const paths = new Map((await contractList(ctx.workspaceId)).map((c) => [c.name, c.refs]));
  for (const r of state) await indexRecord(ctx.workspaceId, r.contract, r.key, [{ kind: r.contract, key: r.key }, ...objectRefs(r.contract, paths.get(r.contract), r.data)]);
  await journalWrite(ctx, "action", msg(ctx).stateRebuilt(state.length), { objects: state.length }, { type: "state.rebuilt" });
  return { objects: state.length };
});

/**
 * Whether an object falls within an access's period, by the date that counts for it: the contract's key `day`
 * (an invoice's issue date, an expense's day), else its key `month`, else the day it was made here. The keys are
 * read from the index of the current state (`record_refs`), so which date counts is the contract's to say,
 * never code that names a contract. A key that is no date is passed over.
 */
function recordInPeriod(workspaceId: string, scope: AccessScope | undefined) {
  if (!scope?.from && !scope?.to) return undefined;
  const from = scope.from ?? "0000-01-01";
  const to = scope.to ?? "9999-12-31";
  const key = (kind: string, pattern: string, len: number) =>
    sql`(select min(left(rr.key, ${len})) from ${s.recordRefs} rr where rr.workspace_id = ${workspaceId} and rr.contract = ${s.records.contract} and rr.record_key = ${s.records.key} and rr.kind = ${kind} and rr.key ~ ${pattern})`;
  const day = key("day", "^\\d{4}-\\d{2}-\\d{2}", 10);
  const month = key("month", "^\\d{4}-\\d{2}", 7);
  return sql`(case
    when ${day} is not null then ${day} between ${from} and ${to}
    when ${month} is not null then ${month} between ${from.slice(0, 7)} and ${to.slice(0, 7)}
    else to_char(${s.records.createdAt} at time zone 'UTC', 'YYYY-MM-DD') between ${from} and ${to}
  end)`;
}

export async function recordQuery(workspaceId: string, contract: string, filter?: object, limit = 50, scope?: AccessScope) {
  // An access narrowed to some contracts or a period sees only those objects; the rest is as if it were not there.
  if (!scopeContract(scope, contract)) return [];
  const db = await getDb();
  const rows = await db
    .select({ key: s.records.key, data: s.records.data, updatedAt: s.records.updatedAt })
    .from(s.records)
    .where(
      and(
        eq(s.records.workspaceId, workspaceId),
        eq(s.records.contract, contract),
        filter ? sql`${s.records.data} @> ${JSON.stringify(filter)}::jsonb` : undefined,
        recordInPeriod(workspaceId, scope),
      ),
    )
    .orderBy(desc(s.records.updatedAt))
    .limit(Math.min(limit, 500));
  return withContacts(workspaceId, rows);
}

/** How objects are compared by a field in `recordFind`: above, below, from, until, not, and whether the field is there. */
export const RECORD_OPS = ["gt", "gte", "lt", "lte", "ne", "missing", "present"] as const;
export type RecordWhere = { field: string; op: (typeof RECORD_OPS)[number]; value?: string | number | boolean };
export const RECORD_FIND = { limit: 200, where: 5, countMax: 10_000 } as const;

/**
 * Paging a list by where the last page ended instead of by how many to skip, so the thousandth page costs what the
 * first does, whatever a contract's fields are. A list is ordered by columns (`expr`, ascending or descending, missing
 * values last), the last of them unique; a cursor is their values of one row, as Postgres wrote them as text, so a
 * time keeps its microseconds. `keysetAfter` is the condition for the rows after that row in that order.
 */
type KeyCol = { expr: SQL; desc: boolean; cast: "jsonb" | "timestamptz" | "text"; nullable: boolean; nullsFirst?: boolean };

const keyVal = (c: KeyCol, v: string) => (c.cast === "jsonb" ? sql`${v}::jsonb` : c.cast === "timestamptz" ? sql`${v}::timestamptz` : sql`${v}`);

function keysetAfter(cols: KeyCol[], vals: (string | null)[]): SQL {
  const branches: SQL[] = [];
  cols.forEach((c, i) => {
    const same = cols.slice(0, i).map((p, j) => (vals[j] === null ? sql`${p.expr} IS NULL` : sql`${p.expr} = ${keyVal(p, vals[j]!)}`));
    const v = vals[i];
    let after: SQL | null;
    if (v === null) after = c.nullsFirst ? sql`${c.expr} IS NOT NULL` : null;
    else {
      const cmp = c.desc ? sql`${c.expr} < ${keyVal(c, v)}` : sql`${c.expr} > ${keyVal(c, v)}`;
      after = c.nullable && !c.nullsFirst ? sql`(${cmp} OR ${c.expr} IS NULL)` : cmp;
    }
    if (after) branches.push(and(...same, after)!);
  });
  return branches.length ? sql`(${or(...branches)})` : sql`false`;
}

/** The order the columns stand for, and the same columns turned round (for the page before). */
const keyOrder = (cols: KeyCol[]) => cols.map((c) => sql`${c.expr} ${c.desc ? sql`DESC` : sql`ASC`} ${c.nullsFirst ? sql`NULLS FIRST` : sql`NULLS LAST`}`);
const keyBack = (cols: KeyCol[]): KeyCol[] => cols.map((c) => ({ ...c, desc: !c.desc, nullsFirst: !c.nullsFirst }));
/** The values of one row as text, selected beside it, and the cursor made of them. */
const keyText = (cols: KeyCol[]) => sql<string>`json_build_array(${sql.join(cols.map((c) => sql`(${c.expr})::text`), sql`, `)})::text`;
const keyCursor = (text: string) => Buffer.from(text).toString("base64url");
function keyRead(cursor: string, cols: KeyCol[]): (string | null)[] {
  let vals: unknown;
  try {
    vals = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new OpsError("This cursor cannot be read: pass nextCursor as it came.");
  }
  if (!Array.isArray(vals) || vals.length !== cols.length || !vals.every((v) => v === null || typeof v === "string")) throw new OpsError("This cursor belongs to another order: pass nextCursor with the same sort it came with.");
  return vals as (string | null)[];
}

/**
 * The current state read like a list one works through: besides containing a partial object (`filter`), compared
 * by plain fields (`where`: a date as YYYY-MM-DD compares as text, so "next step until today" is `lte` today),
 * sorted by one field (missing last), a page at a time (`offset`), and with the number of all that match, so a
 * list of hundreds (places written to, creators, blogs) can be worked through without reading it whole. A value
 * is only compared with values of its own kind: a number with numbers, a text with texts.
 */
export async function recordFind(workspaceId: string, contract: string, o: { filter?: object; where?: RecordWhere[]; sort?: { field: string; desc?: boolean }; offset?: number; cursor?: string; limit?: number } = {}, scope?: AccessScope) {
  if (!scopeContract(scope, contract)) return { total: 0, totalCapped: false, objects: [], nextCursor: null };
  const plain = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
  const where = o.where ?? [];
  if (where.length > RECORD_FIND.where) throw new OpsError(`At most ${RECORD_FIND.where} conditions in where.`);
  for (const w of [...where, ...(o.sort ? [o.sort] : [])]) if (!plain.test(w.field)) throw new OpsError(`"${w.field}" is no plain field: compare and sort by a field at the top of the object.`);
  const conds = where.map((w) => {
    const at = sql`${s.records.data} -> ${w.field}`;
    if (w.op === "missing") return sql`(${at} IS NULL OR ${at} = 'null'::jsonb)`;
    if (w.op === "present") return sql`(${at} IS NOT NULL AND ${at} <> 'null'::jsonb)`;
    if (w.value === undefined || w.value === null) throw new OpsError(`"${w.field}": ${w.op} needs a value.`);
    const kind = typeof w.value === "number" ? "number" : typeof w.value === "boolean" ? "boolean" : "string";
    const v = sql`${JSON.stringify(w.value)}::jsonb`;
    const cmp = { gt: sql`>`, gte: sql`>=`, lt: sql`<`, lte: sql`<=`, ne: sql`<>` }[w.op];
    return sql`(jsonb_typeof(${at}) = ${kind} AND ${at} ${cmp} ${v})`;
  });
  const db = await getDb();
  const match = and(
    eq(s.records.workspaceId, workspaceId),
    eq(s.records.contract, contract),
    o.filter ? sql`${s.records.data} @> ${JSON.stringify(o.filter)}::jsonb` : undefined,
    recordInPeriod(workspaceId, scope),
    ...conds,
  );
  // The sorted field (missing last), then the newest first, then the key, which is unique: a cursor goes on exactly there.
  const cols: KeyCol[] = [
    ...(o.sort ? [{ expr: sql`${s.records.data} -> ${o.sort.field}`, desc: Boolean(o.sort.desc), cast: "jsonb" as const, nullable: true }] : []),
    { expr: sql`${s.records.updatedAt}`, desc: true, cast: "timestamptz", nullable: false },
    { expr: sql`${s.records.key}`, desc: false, cast: "text", nullable: false },
  ];
  const limit = Math.min(Math.max(1, o.limit ?? 50), RECORD_FIND.limit);
  // Counting a long list costs a pass over it, so it stops at a ceiling and says so.
  const counted = db.select({ one: sql`1` }).from(s.records).where(match).limit(RECORD_FIND.countMax + 1).as("counted");
  const [[{ n }], rows] = await Promise.all([
    db.select({ n: count() }).from(counted),
    db
      .select({ key: s.records.key, data: s.records.data, updatedAt: s.records.updatedAt, at: keyText(cols) })
      .from(s.records)
      .where(and(match, o.cursor ? keysetAfter(cols, keyRead(o.cursor, cols)) : undefined))
      .orderBy(...keyOrder(cols))
      .limit(limit + 1)
      .offset(o.cursor ? 0 : Math.max(0, o.offset ?? 0)),
  ]);
  const page = rows.slice(0, limit);
  const nextCursor = rows.length > limit ? keyCursor(page[page.length - 1].at) : null;
  const total = Math.min(Number(n), RECORD_FIND.countMax);
  return { total, totalCapped: Number(n) > RECORD_FIND.countMax, objects: await withContacts(workspaceId, page.map(({ at: _at, ...r }) => r)), nextCursor };
}

/**
 * Objects that point to a contact are read with who that is beside them (name, organisation, first address and
 * number), since what says who someone is lives on the contact (rule 35). One query for all of them.
 */
async function withContacts<T extends { data: unknown }>(workspaceId: string, rows: T[]): Promise<(T & { who?: ContactBrief })[]> {
  const keyOf = (r: T) => { const k = (r.data as { contact?: unknown } | null)?.contact; return typeof k === "string" ? k : null; };
  const keys = [...new Set(rows.map(keyOf).filter((k): k is string => Boolean(k)))];
  if (!keys.length) return rows;
  const db = await getDb();
  const found = await db.select().from(s.contacts).where(and(eq(s.contacts.workspaceId, workspaceId), inArray(s.contacts.key, keys)));
  const briefs = new Map((await contactBriefs(workspaceId, found)).map((b) => [b.key, b]));
  return rows.map((r) => { const b = briefs.get(keyOf(r) ?? ""); return b ? { ...r, who: b } : r; });
}

// ---------- Data browser, search, status ----------

/** Incoming raw data for the human to look through, newest first. */
export async function rawBrowse(workspaceId: string, opts: { source?: string; status?: string; query?: string; limit?: number } = {}) {
  const db = await getDb();
  const q = opts.query?.trim();
  return db
    .select()
    .from(s.rawItems)
    .where(
      and(
        eq(s.rawItems.workspaceId, workspaceId),
        opts.source ? eq(s.rawItems.source, opts.source) : undefined,
        opts.status ? eq(s.rawItems.status, opts.status) : undefined,
        q ? sql`${s.rawItems.payload}::text ilike ${`%${q}%`}` : undefined,
      ),
    )
    .orderBy(desc(s.rawItems.receivedAt))
    .limit(Math.min(opts.limit ?? 200, 500));
}

export async function recordCounts(workspaceId: string) {
  const db = await getDb();
  return db.select({ contract: s.records.contract, count: sql<number>`count(*)::int` }).from(s.records).where(eq(s.records.workspaceId, workspaceId)).groupBy(s.records.contract);
}

export async function recordBrowse(workspaceId: string, contract: string, query?: string, limit = 200) {
  const db = await getDb();
  const q = query?.trim();
  return db
    .select()
    .from(s.records)
    .where(
      and(
        eq(s.records.workspaceId, workspaceId),
        eq(s.records.contract, contract),
        q ? or(ilike(s.records.key, `%${q}%`), sql`${s.records.data}::text ilike ${`%${q}%`}`) : undefined,
      ),
    )
    .orderBy(desc(s.records.updatedAt))
    .limit(limit);
}

/**
 * The objects last changed, a few per contract, for choosing one by hand (what an uploaded file hangs on).
 * One query per contract of this workspace, each served by the index on contract and time.
 */
export async function recordRecent(workspaceId: string, perContract = 15) {
  const db = await getDb();
  const contracts = (await contractList(workspaceId)).slice(0, 40);
  const lists = await Promise.all(
    contracts.map((c) =>
      db
        .select({ contract: s.records.contract, key: s.records.key, data: s.records.data })
        .from(s.records)
        .where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, c.name)))
        .orderBy(desc(s.records.updatedAt))
        .limit(Math.min(perContract, 50)),
    ),
  );
  return lists.flat();
}

// ---------- Records: one object, its versions and what it is connected to ----------

export type RecordSort = { by?: string; dir?: "asc" | "desc" };

/**
 * One page of a contract's objects, sorted. "updated" (the default, newest first) and "key" are served from an
 * index; any other name sorts by that field of the object, which reads this workspace's objects of the one
 * contract and nothing else. Asks for one row more than the page holds, so "is there a next page" costs no count.
 */
/**
 * One page of a contract's objects for the page Lists: searched in the key and anywhere in the content (both through
 * trigram indexes), sorted by a column, and paged by cursor (`after` the last row shown, `before` the first), so a long
 * list pages as fast at its end as at its start; `page` without a cursor still skips, and only numbers the page.
 */
export async function recordPage(workspaceId: string, contract: string, opts: { query?: string; sort?: RecordSort; page?: number; size?: number; after?: string; before?: string } = {}) {
  const db = await getDb();
  const q = opts.query?.trim();
  const size = Math.min(Math.max(opts.size ?? 50, 1), 200);
  const page = Math.max(Math.floor(opts.page ?? 0), 0);
  const by = opts.sort?.by || "updated";
  const down = (opts.sort?.dir ?? (by === "updated" ? "desc" : "asc")) === "desc";
  const keyCol: KeyCol = { expr: sql`${s.records.key}`, desc: false, cast: "text", nullable: false };
  const cols: KeyCol[] =
    by === "key"
      ? [{ ...keyCol, desc: down }]
      : [by === "updated" ? { expr: sql`${s.records.updatedAt}`, desc: down, cast: "timestamptz", nullable: false } : { expr: sql`${s.records.data} -> ${by}`, desc: down, cast: "jsonb", nullable: true }, keyCol];
  const back = Boolean(opts.before) && !opts.after;
  const order = back ? keyBack(cols) : cols;
  const cursor = opts.after ?? opts.before;
  const rows = await db
    .select({ ...getTableColumns(s.records), at: keyText(cols) })
    .from(s.records)
    .where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, contract), q ? or(ilike(s.records.key, `%${q}%`), sql`${s.records.data}::text ilike ${`%${q}%`}`) : undefined, cursor ? keysetAfter(order, keyRead(cursor, cols)) : undefined))
    .orderBy(...keyOrder(order))
    .limit(size + 1)
    .offset(cursor ? 0 : page * size);
  const more = rows.length > size;
  const shown = rows.slice(0, size);
  if (back) shown.reverse();
  // Going back, there is a page after this one (the one we came from) and one before it only if more were found.
  const hasMore = back ? true : more;
  const hasLess = back ? more : Boolean(opts.after) || page > 0;
  return {
    rows: shown.map(({ at: _at, ...r }) => r),
    page,
    size,
    hasMore,
    hasLess,
    after: shown.length ? keyCursor(shown[shown.length - 1].at) : null,
    before: shown.length ? keyCursor(shown[0].at) : null,
    sort: { by, dir: down ? ("desc" as const) : ("asc" as const) },
  };
}

/** One object in its current version, or null when it does not exist (any more). */
export async function recordGet(workspaceId: string, contract: string, key: string) {
  const db = await getDb();
  const [r] = await db.select().from(s.records).where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, contract), eq(s.records.key, key)));
  return r ?? null;
}

/** How often each of the given objects was saved, from the key index. One save is the creation; the rest are changes. */
export async function recordSaveCounts(workspaceId: string, contract: string, keys: string[]) {
  const counts = new Map<string, number>();
  if (!keys.length) return counts;
  const db = await getDb();
  const r = s.journalRefs;
  const indexed = new Map(keys.map((k) => [normalise([{ kind: contract, key: k }])[0]?.key ?? k, k]));
  const rows = await db
    .select({ key: r.key, n: sql<number>`count(*)::int` })
    .from(r)
    .innerJoin(s.journal, eq(s.journal.id, r.journalId))
    .where(and(eq(r.workspaceId, workspaceId), eq(r.kind, contract), inArray(r.key, [...indexed.keys()]), eq(s.journal.workspaceId, workspaceId), eq(s.journal.type, `${contract}.saved`)))
    .groupBy(r.key)
    .limit(keys.length);
  for (const row of rows) counts.set(indexed.get(row.key) ?? row.key, row.n);
  return counts;
}

export type FieldChange = { field: string; before: unknown; after: unknown };

/** Which top-level fields differ between two versions of an object. */
export function changedFields(before: unknown, after: unknown): FieldChange[] {
  const a = (before ?? {}) as Record<string, unknown>;
  const b = (after ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k])).map((field) => ({ field, before: a[field], after: b[field] }));
}

/**
 * Every version of one object, newest first, straight from the journal: who saved it, when, and what changed
 * against the version before. A removal is a version too.
 */
export async function recordHistory(workspaceId: string, contract: string, key: string, limit = 100) {
  type Details = { contract?: string; key?: string; data?: unknown; removed?: boolean; reason?: string; rawItemId?: string | null };
  const start = await historyStart(workspaceId);
  const entries = (await journalQuery(workspaceId, { refs: [{ kind: contract, key }], type: `${contract}.*`, limit: Math.min(limit, 500) + 1 })).filter((e) => {
    const d = e.details as Details | null;
    return d?.contract === contract && d.key === key;
  });
  return entries.slice(0, limit).map((e, i) => {
    const d = e.details as Details;
    const prev = entries[i + 1]?.details as Details | undefined;
    const created = !d.removed && (!prev || Boolean(prev.removed));
    return {
      id: e.id,
      at: e.at,
      actor: e.actor,
      removed: Boolean(d.removed),
      reason: d.reason ?? null,
      created,
      changes: d.removed || created ? [] : changedFields(prev!.data, d.data),
      data: d.data ?? null,
      rawItemId: d.rawItemId ?? null,
    };
    // Cut only here: the oldest version shown still says what changed, not that the object was new.
  }).filter((v) => !start || v.at >= start);
}

/**
 * What a kind of thing's history is read from: the kind of its key, the entry types that change it and the fields
 * that make it up. A new kind of thing gets its line here (and a page shows it with `ChangeLog`), never a second store.
 */
export const CHANGE_SUBJECTS = {
  skill: { types: ["skill.saved", "skill.activated", "skill.deactivated", "skill.trigger_set", "skill.kpis_set", "skill.tools_renamed"], fields: ["name", "summary", "body", "kpis", "trigger", "category"] },
  schedule: { types: ["schedule.saved", "schedule.moved", "schedule.paused", "schedule.resumed", "schedule.removed"], fields: ["title", "instructions", "recurrence", "agent", "roleKey", "skillKey", "accountKeys", "runsIn", "active"] },
} satisfies Record<string, { types: string[]; fields: string[] }>;
export type ChangeSubject = keyof typeof CHANGE_SUBJECTS;
export const CHANGE_HISTORY = { page: 30, max: 200 };

/**
 * One entry read as a change: the fields it changed, each with what it was and what it became. An entry keeps what
 * was there before in `before`: either the fields that changed (a save), or the one value it is about (a trigger
 * set). `before: null` beside several fields is the thing coming into being. An entry without `before` (switched
 * on or off, tools renamed) is an event whose own summary says what happened. Each entry is compared with its own
 * `before`, never with the entry before it, so a change made outside the editor (a migration) is never shown as
 * someone's edit.
 */
function changeOf(details: unknown, fields: readonly string[]): { created: boolean; changes: FieldChange[] } {
  const d = (details ?? {}) as Record<string, unknown>;
  if (!("before" in d)) return { created: false, changes: [] };
  const own = fields.filter((f) => f in d);
  const b = d.before;
  const plain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (plain(b) && own.some((f) => f in b)) return { created: false, changes: own.filter((f) => f in b && !same(b[f], d[f])).map((field) => ({ field, before: b[field], after: d[field] })) };
  if (own.length === 1) return { created: false, changes: same(b ?? null, d[own[0]] ?? null) ? [] : [{ field: own[0], before: b ?? null, after: d[own[0]] }] };
  if (b == null) return { created: true, changes: own.filter((f) => d[f] != null).map((field) => ({ field, before: undefined, after: d[field] })) };
  return { created: false, changes: [] };
}

/**
 * The history of one thing, newest first, read off the journal by its key: who changed it (and as which team member),
 * when, why, and what each field was and became. A page at a time (`beforeId`), `more` when there is more.
 */
export async function changeHistory(workspaceId: string, subject: ChangeSubject, key: string, opts: { limit?: number; beforeId?: number } = {}) {
  const { types, fields } = CHANGE_SUBJECTS[subject];
  const limit = Math.min(opts.limit ?? CHANGE_HISTORY.page, CHANGE_HISTORY.max);
  const found = await Promise.all(types.map((type) => journalRead(workspaceId, { refs: [{ kind: subject, key }], type, beforeId: opts.beforeId, limit: limit + 1 })));
  const entries = found.flat().sort((a, b) => b.id - a.id);
  return {
    more: entries.length > limit,
    changes: entries.slice(0, limit).map((e) => {
      const d = (e.details ?? {}) as { reason?: unknown; because?: unknown };
      return {
        id: e.id,
        at: e.at,
        actor: e.actor,
        by: e.refs.find((r) => r.kind === "by")?.key ?? null,
        type: e.type ?? "",
        summary: e.summary,
        reason: typeof d.reason === "string" ? d.reason : null,
        because: typeof d.because === "string" ? d.because : null,
        ...changeOf(e.details, fields),
      };
    }),
  };
}

/**
 * The objects of other contracts that share a key with this one: the invoice and shipment of an order, the
 * customer behind it, the stock of its articles. Found through the key index, so it works for any contract.
 */
export async function recordLinked(workspaceId: string, contract: string, key: string, limit = 60) {
  const rec = await recordGet(workspaceId, contract, key);
  const c = await contractGet(workspaceId, contract).catch(() => null);
  const refs = normalise([{ kind: contract, key }, ...(rec ? objectRefs(contract, c?.refs, rec.data) : [])]).slice(0, 12);
  const found = new Map<string, { contract: string; key: string; via: Ref }>();
  const hits = await Promise.all(refs.map((r) => journalQuery(workspaceId, { refs: [r], limit: 200 })));
  hits.forEach((entries, i) => {
    for (const e of entries) {
      const d = e.details as { contract?: string; key?: string } | null;
      if (!e.type?.endsWith(".saved") || !d?.contract || !d.key || d.contract === contract) continue;
      const id = `${d.contract}\u0000${d.key}`;
      if (!found.has(id)) found.set(id, { contract: d.contract, key: d.key, via: refs[i] });
    }
  });
  if (!found.size) return [];
  // Only what still exists counts as connected.
  const db = await getDb();
  const byContract = Map.groupBy([...found.values()], (f) => f.contract);
  const alive = new Set<string>();
  for (const [name, list] of byContract) {
    const rows = await db.select({ key: s.records.key }).from(s.records).where(and(eq(s.records.workspaceId, workspaceId), eq(s.records.contract, name), inArray(s.records.key, list.map((l) => l.key)))).limit(list.length);
    for (const row of rows) alive.add(`${name}\u0000${row.key}`);
  }
  return [...found.values()].filter((f) => alive.has(`${f.contract}\u0000${f.key}`)).sort((a, b) => a.contract.localeCompare(b.contract) || a.key.localeCompare(b.key)).slice(0, limit);
}

// Used by the other parts of the business layer; not part of what ops.ts exports.
export { indexRecord, recordInPeriod, same };
