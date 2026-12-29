import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { getDb, schema } from "@/db";
import { eq, sql } from "drizzle-orm";
import * as ops from "./ops";

test("Migration 0029 gives an account from before the packages the trial, and leaves a running one alone", async () => {
  const db = await getDb();
  const old = await ops.ensureWorkspace({ id: "u-m29-old" });
  const fresh = await ops.ensureWorkspace({ id: "u-m29-new" });
  await db.update(schema.workspaces).set({ trialUntil: null }).where(eq(schema.workspaces.id, old.id));
  expect((await ops.planUsage(old.id)).plan).toBe("start");
  await db.execute(sql.raw(readFileSync(new URL("../../drizzle/0029_trial_for_existing_accounts.sql", import.meta.url), "utf8")));
  expect(await ops.planUsage(old.id)).toMatchObject({ plan: "pro", ownPlan: "start" });
  expect((await ops.getWorkspace(fresh.id)).trialUntil).toEqual(fresh.trialUntil);
});
