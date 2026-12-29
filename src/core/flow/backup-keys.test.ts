import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getDb, schema as s } from "@/db";
import { backupArchive, readBackupArchive } from "@/lib/backup";
import { digest, open } from "@/lib/secretbox";
import * as ops from "../ops";

const PASSWORD = "a password for the move";
const A = "the key of server A", B = "the key of server B";
let n = 0;

beforeEach(() => vi.stubEnv("SECRETS_KEY", A));
afterEach(() => vi.unstubAllEnvs());

/** A company with everything that hangs on the server's key: a person's data, free text, an address in the index, a source, a proposal. */
async function company() {
  n += 1;
  const owner = { id: `bk-${n}`, email: `bk${n}@b.c`, name: "Sam" };
  const ws = await ops.ensureWorkspace(owner);
  const ctx = { workspaceId: ws.id, actor: "human:Sam" };
  const erika = await ops.contactSave(ctx, { name: "Erika Beispiel", add: [{ kind: "email", value: "erika@kunde.example" }, { kind: "phone", value: "+49 171 2345678" }] });
  await ops.journalWrite({ ...ctx, reason: "she asked for it" }, "fact", "Mail came in", { from: ops.personal(erika.key, "erika@kunde.example"), text: ops.freeText("Please call me") }, { type: "test.mail", refs: [{ kind: "email", key: "erika@kunde.example" }, { kind: "phone", key: "+491712345678" }] });
  const source = await ops.sourceCreate(ctx, "shop");
  await ops.blocklistPropose(ctx, ["12.03.1980"]);
  return { owner, ws, ctx, erika, source };
}
const fresh = () => { n += 1; return { id: `bk-new-${n}`, email: `bknew${n}@b.c`, name: "Sam" }; };
const mail = async (id: string) => (await ops.journalQuery(id, { type: "test.mail" }))[0]?.details;
const READABLE = { from: "erika@kunde.example", text: "Please call me", reason: "she asked for it" };
/** Through the archive, as a person carries it. */
const carried = async (b: ops.Backup) => readBackupArchive(backupArchive(b), async () => ({ files: new Map(), workspaceId: b.workspace.id }));

test("With a password a company moves to a server with another key: journal, search by address, source and proposal work there", async () => {
  const { ws, ctx, erika, source } = await company();
  const [tokenOf] = await (await getDb()).select().from(s.sources).where(eq(s.sources.id, source.id));
  const token = open(tokenOf.tokenSealed!);
  await expect(ops.exportWorkspace(ctx, { password: "short" })).rejects.toThrow(/12 to 200/);
  await expect(ops.exportWorkspace(ctx, { password: "" })).rejects.toThrow(/12 to 200/);
  const backup = await carried(await ops.exportWorkspace(ctx, { password: PASSWORD }));
  expect(backup.version).toBe(2);
  // Nothing in it opens without the password, nor says the password; the journal says only that there was one.
  expect(JSON.stringify(backup)).not.toContain(PASSWORD);
  for (const t of ["subjectKeys", "entryKeys"]) { expect(backup.tables[t].length).toBeGreaterThan(0); expect(backup.tables[t].every((r) => r.key === "boxed"), t).toBe(true); }
  expect((await ops.journalQuery(ws.id, { type: "backup.exported" }))[0].details).toEqual({ password: true });
  await ops.deleteWorkspace(ws.id);

  vi.stubEnv("SECRETS_KEY", B);
  const to = fresh();
  const done = await ops.backupRestore(to, backup, undefined, PASSWORD);
  expect(done.workspaceId).toBe(ws.id);
  expect((await ops.journalVerify(ws.id)).intact).toBe(true);
  expect(await mail(ws.id)).toMatchObject(READABLE);
  for (const ref of [{ kind: "email", key: "Erika@Kunde.example" }, { kind: "phone", key: "+49 171 2345678" }]) expect((await ops.journalQuery(ws.id, { refs: [ref] })).map((e) => e.type), ref.kind).toContain("test.mail");
  expect((await ops.sourceGet(ws.id, source.id))?.token).toBe(token);
  const items = await (await getDb()).select().from(s.items).where(eq(s.items.workspaceId, ws.id));
  expect(items.flatMap((i) => ops.blocklistProposalOpen(i.setupChange)).map((e) => e.text)).toEqual(["12.03.1980"]);

  // It lives on there: new entries about her use the same key, and erasing her still reaches the old ones.
  await ops.journalWrite(ctx, "fact", "Again", { from: ops.personal(erika.key, "later") }, { type: "test.later" });
  expect((await ops.journalQuery(ws.id, { type: "test.later" }))[0].details).toEqual({ from: "later" });
  await ops.subjectErase(ctx, erika.key, { force: true });
  expect(await mail(ws.id)).toMatchObject({ from: ops.ERASED });
  expect((await ops.journalVerify(ws.id)).intact).toBe(true);
});

test("Who was erased before the backup stays erased on the other server", async () => {
  const { ws, ctx, erika } = await company();
  await ops.subjectErase(ctx, erika.key, { force: true });
  const backup = await carried(await ops.exportWorkspace(ctx, { password: PASSWORD }));
  expect(JSON.stringify(backup)).not.toContain("erika@kunde.example");
  await ops.deleteWorkspace(ws.id);
  vi.stubEnv("SECRETS_KEY", B);
  await ops.backupRestore(fresh(), backup, undefined, PASSWORD);
  expect(await mail(ws.id)).toMatchObject({ from: ops.ERASED });
  expect((await ops.journalQuery(ws.id, { refs: [{ kind: "email", key: "erika@kunde.example" }] })).map((e) => e.type)).not.toContain("test.mail");
  const [key] = await (await getDb()).select().from(s.subjectKeys).where(and(eq(s.subjectKeys.workspaceId, ws.id), eq(s.subjectKeys.subject, erika.key)));
  expect(key.key).toBeNull();
});

test("A wrong or missing password, another server's key or a lost key is refused before anything changes", async () => {
  const { ws, ctx } = await company();
  const open1 = await ops.exportWorkspace(ctx), shut = await ops.exportWorkspace(ctx, { password: PASSWORD });
  await ops.deleteWorkspace(ws.id);
  vi.stubEnv("SECRETS_KEY", B);
  const to = fresh();
  const mine = await ops.ensureWorkspace(to);
  await expect(ops.backupRestore(to, shut)).rejects.toMatchObject({ reason: "password" });
  await expect(ops.backupRestore(to, shut, undefined, "not the right one")).rejects.toMatchObject({ reason: "wrong" });
  await expect(ops.backupRestore(to, open1)).rejects.toMatchObject({ reason: "foreign" });
  // By its mark, also where nothing is sealed yet; an older backup without the mark by its keys.
  const { sealedBy, ...older } = open1;
  expect(sealedBy).toBeTruthy();
  await expect(ops.backupRestore(to, older)).rejects.toMatchObject({ reason: "foreign" });
  await expect(ops.backupRestore(to, { ...open1, tables: { ...open1.tables, subjectKeys: [], entryKeys: [] } })).rejects.toMatchObject({ reason: "foreign" });
  await expect(ops.backupCheck(to, open1)).rejects.toBeInstanceOf(ops.BackupLocked);
  const more = { ...shut, tables: { ...shut.tables, entryKeys: [...shut.tables.entryKeys, { ...shut.tables.entryKeys[0], id: "k_other" }] } };
  await expect(ops.backupRestore(to, more, undefined, PASSWORD)).rejects.toThrow(/lacks a key/);
  expect((await ops.getWorkspace(mine.id))?.ownerId).toBe(to.id);
  expect(await ops.getWorkspace(ws.id)).toBeFalsy();

  // At home the one without a password goes back in as it always did, also from before there were passwords.
  vi.stubEnv("SECRETS_KEY", A);
  expect(open1.version).toBe(1);
  expect(open1).not.toHaveProperty("keys");
  await ops.backupRestore(to, older);
  expect(await mail(ws.id)).toMatchObject(READABLE);
  expect((await ops.journalQuery(ws.id, { refs: [{ kind: "email", key: "erika@kunde.example" }] })).map((e) => e.type)).toContain("test.mail");
});

test("A digest follows the server's key, so one server's index says nothing on another", () => {
  const here = digest("erika@kunde.example");
  vi.stubEnv("SECRETS_KEY", B);
  expect(digest("erika@kunde.example")).not.toBe(here);
  vi.stubEnv("SECRETS_KEY", A);
  expect(digest("erika@kunde.example")).toBe(here);
});
