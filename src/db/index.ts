import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import fs from "node:fs";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";

export type DB = PgliteDatabase<typeof schema>;
export { schema };

const migrationsFolder = path.join(process.cwd(), "drizzle");

async function open(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const client = postgres(url);
    const db = drizzle(client, { schema });
    try {
      await migrate(db, { migrationsFolder });
    } catch (e) {
      // Whoever tries again opens connections of their own.
      void client.end({ timeout: 0 }).catch(() => {});
      throw e;
    }
    return db as unknown as DB;
  }
  // Without DATABASE_URL: embedded Postgres (PGlite) for local development and tests.
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data/pg");
  if (dir !== "memory") fs.mkdirSync(path.dirname(dir), { recursive: true });
  // The extensions the indexes of the lists need (migration 0114); production's Postgres has them as contrib.
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const { btree_gin } = await import("@electric-sql/pglite/contrib/btree_gin");
  const extensions = { pg_trgm, btree_gin };
  // The tests hand over a database already migrated (src/test/db.ts): loading it takes a quarter of the time.
  const snapshot = dir === "memory" ? process.env.PGLITE_SNAPSHOT : undefined;
  const loadDataDir = snapshot ? new Blob([fs.readFileSync(snapshot)]) : undefined;
  const client = dir === "memory" ? new PGlite({ extensions, loadDataDir }) : new PGlite(dir, { extensions });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return db;
}

const g = globalThis as unknown as { __db?: Promise<DB> };

/** The transaction an action runs in, what is to happen once it is committed, and the queue its journal entries wait in. */
type Scope = { tx: DB; after: (() => Promise<unknown>)[]; serial: Promise<unknown> };
const scope = new AsyncLocalStorage<Scope>();

/** The database, or inside `atomic` the transaction of the action that is running, so every module takes part in it. */
export function getDb(): Promise<DB> {
  const running = scope.getStore();
  return running ? Promise.resolve(running.tx) : (g.__db ??= open());
}

/**
 * The database once it answers, for a start that comes before it (rule 44): opening and migrating is tried again, with
 * longer and longer waits, until `forMs` have passed; then the last error is thrown. A failed try is not kept.
 */
export async function dbReady(forMs = 60_000, connect: () => Promise<DB> = open): Promise<DB> {
  const until = Date.now() + forMs;
  for (let wait = 1000; ; wait = Math.min(wait * 2, 10_000)) {
    try {
      return await (g.__db ??= connect());
    } catch (e) {
      g.__db = undefined;
      if (Date.now() + wait > until) throw e;
      console.warn(`The database is not ready, trying again in ${wait / 1000} s:`, e instanceof Error ? ((e.cause as Error | undefined)?.message ?? e.message) : e);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/**
 * Runs an action in one transaction: what it changes and the journal entries it writes are committed together or
 * not at all, so a crash between the two can never leave a change without its entry. Inside an action already
 * running it simply takes part. An error that `keep` calls expected (a refusal, which may itself be a journalled
 * fact) commits what was written before it is passed on; any other error rolls everything back.
 */
export async function atomic<T>(fn: () => Promise<T>, keep: (e: unknown) => boolean = () => false): Promise<T> {
  if (scope.getStore()) return fn();
  const db = await (g.__db ??= open());
  const after: Scope["after"] = [];
  let kept: { error: unknown } | null = null;
  const result = await db.transaction((tx) =>
    scope.run({ tx: tx as unknown as DB, after, serial: Promise.resolve() }, async () => {
      try {
        return await fn();
      } catch (e) {
        if (!keep(e)) throw e;
        kept = { error: e };
        return undefined as T;
      }
    }),
  );
  // Outside the transaction now: what reaches the world happens only for what was committed.
  for (const f of after) await f().catch((e) => console.error("after commit", e));
  if (kept) throw (kept as { error: unknown }).error;
  return result;
}

/** Does something once the running action is committed (a message to a phone), or at once outside of one. */
export async function afterCommit(fn: () => Promise<unknown>) {
  const running = scope.getStore();
  if (running) running.after.push(fn);
  else await fn();
}

/** One at a time within the running action, in the order asked: the journal's chain has exactly one next link. */
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const running = scope.getStore();
  if (!running) return fn();
  const next = running.serial.then(fn);
  running.serial = next.catch(() => {});
  return next;
}
