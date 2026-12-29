/**
 * Runs once before all test files (vitest.config.mts, globalSetup): makes one empty database with every migration
 * applied, which each test file then takes a copy of instead of migrating its own. It is made anew on every run,
 * never kept, so it cannot be older than the migrations. Two ways:
 * - by default the embedded Postgres, written to a file that `open` in src/db/index.ts loads;
 * - with TEST_DATABASE_URL (a Postgres server the tests may make databases on, as CI has) a template database there,
 *   copied per file by src/test/own-db.ts. A third faster, and the driver is the one production uses.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { getDb } from "@/db";

export default async function setup() {
  delete process.env.PGLITE_SNAPSHOT;
  const server = process.env.TEST_DATABASE_URL;
  if (server) {
    const name = `test_${process.pid}_${Date.now()}`;
    const admin = postgres(server, { max: 1 });
    await admin`create database ${admin(name)}`;
    const url = new URL(server);
    url.pathname = `/${name}`;
    process.env.DATABASE_URL = url.href;
    // Closed again, because a database somebody is connected to cannot be copied.
    await ((await getDb()) as unknown as { $client: postgres.Sql }).$client.end();
    delete process.env.DATABASE_URL;
    process.env.TEST_DATABASE_TEMPLATE = name;
    return async () => {
      await admin`drop database if exists ${admin(name)} with (force)`;
      await admin.end();
    };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sideoffice-test-"));
  process.env.PGLITE_DIR = "memory";
  const client = ((await getDb()) as unknown as { $client: PGlite }).$client;
  const file = path.join(dir, "db.tar");
  fs.writeFileSync(file, Buffer.from(await (await client.dumpDataDir("none")).arrayBuffer()));
  await client.close();
  process.env.PGLITE_SNAPSHOT = file;
  return () => fs.rmSync(dir, { recursive: true, force: true });
}
