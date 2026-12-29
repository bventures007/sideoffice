/**
 * With TEST_DATABASE_URL: gives the test file a database of its own, copied from the migrated template that
 * src/test/db.ts made, and drops it afterwards. Runs in each file before its tests (vitest.config.mts, setupFiles).
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll } from "vitest";

const server = process.env.TEST_DATABASE_URL!;
const template = process.env.TEST_DATABASE_TEMPLATE!;
const name = `${template}_${randomUUID().slice(0, 8)}`;

const admin = async (run: (sql: postgres.Sql) => Promise<unknown>) => {
  const sql = postgres(server, { max: 1 });
  await run(sql).finally(() => sql.end());
};
await admin((sql) => sql`create database ${sql(name)} template ${sql(template)}`);
const url = new URL(server);
url.pathname = `/${name}`;
url.searchParams.set("client_min_messages", "warning"); // not a line for every table the migrator finds in place
process.env.DATABASE_URL = url.href;

afterAll(async () => {
  const opened = (globalThis as unknown as { __db?: Promise<{ $client: postgres.Sql }> }).__db;
  if (opened) await (await opened).$client.end({ timeout: 5 });
  await admin((sql) => sql`drop database if exists ${sql(name)} with (force)`);
});
