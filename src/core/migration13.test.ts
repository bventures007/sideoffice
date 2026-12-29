import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

/** The one-time refresh of "Check new orders": run against a database that holds the earlier text. */
test("migration 0013 replaces the text by workspace language and leaves a journal entry with its key", async () => {
  const db = new PGlite();
  for (let i = 0; i <= 12; i++) {
    const name = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")).entries[i].tag;
    for (const statement of readFileSync(`drizzle/${name}.sql`, "utf8").split("--> statement-breakpoint")) await db.exec(statement);
  }
  await db.exec(`insert into users (id, email) values ('u1', 'a@b.c'), ('u2', 'c@d.e')`);
  const { rows } = await db.query<{ id: string }>(`insert into workspaces (owner_id, name, locale) values ('u1', 'A', 'de'), ('u2', 'B', 'en') returning id`);
  for (const w of rows) await db.query(`insert into skills (workspace_id, key, name, category, summary, body, updated_by) values ($1, 'check_new_orders', 'x', 'fulfilment', 'old', 'old', 'human:x'), ($1, 'other', 'y', 'custom', 'keep', 'keep', 'human:x')`, [w.id]);
  for (const statement of readFileSync("drizzle/0013_refresh_check_new_orders.sql", "utf8").split("--> statement-breakpoint")) await db.exec(statement);
  const skills = (await db.query<{ key: string; body: string; summary: string; locale: string }>(`select s.key, s.body, s.summary, w.locale from skills s join workspaces w on w.id = s.workspace_id order by w.locale, s.key`)).rows;
  expect(skills.map((s) => [s.locale, s.key, s.body.slice(0, 22)])).toEqual([["de", "check_new_orders", "Aufträge, die ein Shop"], ["de", "other", "keep"], ["en", "check_new_orders", "Orders that a shop del"], ["en", "other", "keep"]]);
  expect(skills[0].body).toContain("record_query auf „order“");
  expect((await db.query(`select 1 from journal j join journal_refs r on r.journal_id = j.id where j.type = 'skill.saved' and r.kind = 'skill' and r.key = 'check_new_orders'`)).rows).toHaveLength(2);
});
