import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

/** The tool rename: run against a database whose skills and open tasks still name the old tools. */
test("migration 0025 brings stored skill texts and open tasks along and leaves a journal entry", async () => {
  const db = new PGlite();
  const tags: string[] = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")).entries.map((e: { tag: string }) => e.tag);
  const run = async (tag: string) => { for (const statement of readFileSync(`drizzle/${tag}.sql`, "utf8").split("--> statement-breakpoint")) await db.exec(statement); };
  const at = tags.findIndex((t) => t.startsWith("0025_"));
  for (const tag of tags.slice(0, at)) await run(tag);
  await db.exec(`insert into users (id, email) values ('u1', 'a@b.c')`);
  const { rows } = await db.query<{ id: string }>(`insert into workspaces (owner_id, name) values ('u1', 'A') returning id`);
  const ws = rows[0].id;
  await db.query(`insert into skills (workspace_id, key, name, category, summary, body, updated_by) values
    ($1, 'a', 'A', 'custom', 's', '1. Read raw_list and raw_get, keep raw_item_id. 2. brain_search, then ask_human. 3. schedule_due and mapping_propose.', 'human:x'),
    ($1, 'b', 'B', 'custom', 's', 'Nothing to rename here.', 'human:x')`, [ws]);
  await db.query(`insert into items (workspace_id, direction, kind, title, body, status, created_by) values ($1, 'to_agent', 'directive', 't', 'Close with directive_resolve.', 'open', 'human:x'), ($1, 'to_agent', 'directive', 't', 'Close with directive_resolve.', 'done', 'human:x')`, [ws]);
  await run(tags[at]);
  const skills = (await db.query<{ key: string; body: string }>(`select key, body from skills order by key`)).rows;
  expect(skills[0].body).toBe("1. Read incoming_list and incoming_get, keep raw_item_id. 2. knowledge_search, then inbox_ask. 3. timetable_due and translation_propose.");
  expect(skills[1].body).toBe("Nothing to rename here.");
  expect((await db.query<{ body: string }>(`select body from items order by status desc`)).rows.map((r) => r.body)).toEqual(["Close with inbox_resolve.", "Close with directive_resolve."]);
  expect((await db.query(`select 1 from journal where type = 'skill.tools_renamed' and workspace_id = $1`, [ws])).rows).toHaveLength(1);
});

/** The inbox's tools became the desk's: the same run for migration 0038. */
test("migration 0038 renames inbox_* to desk_* in stored skill texts and open tasks", async () => {
  const db = new PGlite();
  const tags: string[] = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")).entries.map((e: { tag: string }) => e.tag);
  const run = async (tag: string) => { for (const statement of readFileSync(`drizzle/${tag}.sql`, "utf8").split("--> statement-breakpoint")) await db.exec(statement); };
  const at = tags.findIndex((t) => t.startsWith("0038_"));
  for (const tag of tags.slice(0, at)) await run(tag);
  await db.exec(`insert into users (id, email) values ('u1', 'a@b.c')`);
  const { rows } = await db.query<{ id: string }>(`insert into workspaces (owner_id, name) values ('u1', 'A') returning id`);
  const ws = rows[0].id;
  await db.query(`insert into skills (workspace_id, key, name, category, summary, body, updated_by) values
    ($1, 'a', 'A', 'custom', 's', '1. Ask with inbox_ask, read inbox_list. 2. Hand over with inbox_task_give, check inbox_task_get. 3. Close with inbox_resolve; the inbox slug stays.', 'human:x'),
    ($1, 'b', 'B', 'custom', 's', 'Nothing to rename here.', 'human:x')`, [ws]);
  await db.query(`insert into items (workspace_id, direction, kind, title, body, status, created_by) values ($1, 'to_agent', 'task', 't', 'Close with inbox_resolve.', 'open', 'human:x'), ($1, 'to_agent', 'task', 't', 'Close with inbox_resolve.', 'done', 'human:x')`, [ws]);
  await run(tags[at]);
  const skills = (await db.query<{ key: string; body: string }>(`select key, body from skills order by key`)).rows;
  expect(skills[0].body).toBe("1. Ask with desk_ask, read desk_list. 2. Hand over with desk_task_give, check desk_task_get. 3. Close with desk_resolve; the inbox slug stays.");
  expect(skills[1].body).toBe("Nothing to rename here.");
  expect((await db.query<{ body: string }>(`select body from items order by status desc`)).rows.map((r) => r.body)).toEqual(["Close with desk_resolve.", "Close with inbox_resolve."]);
  expect((await db.query(`select 1 from journal where type = 'skill.tools_renamed' and workspace_id = $1`, [ws])).rows).toHaveLength(1);
});
