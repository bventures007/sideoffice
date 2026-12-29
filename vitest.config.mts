import path from "node:path";
import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * The files that build whole demo companies take longest though they are short, so they start first. Vitest goes by
 * file size where it has no earlier run to go by (always so in CI) and would leave them for last, one worker idle.
 */
class SlowestFirst extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    const slow = (f: TestSpecification) => (/\/flow\/demo[^/]*\.test\.ts$/.test(f.moduleId) ? 0 : 1);
    return (await super.sort(files)).sort((a, b) => slow(a) - slow(b));
  }
}

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    env: { PGLITE_DIR: "memory" },
    testTimeout: 30000,
    // Every CPU gets a worker. Vitest's default leaves one free, which on the two of a CI runner means one file at a time.
    maxWorkers: "100%",
    // Threads share the compiled WebAssembly of the embedded Postgres; every forked process would compile it again.
    pool: "threads",
    sequence: { sequencer: SlowestFirst },
    // One migrated database, copied for each file. With DATABASE_URL set all files share that one, as it is.
    globalSetup: process.env.DATABASE_URL ? [] : ["src/test/db.ts"],
    setupFiles: process.env.TEST_DATABASE_URL && !process.env.DATABASE_URL ? ["src/test/own-db.ts"] : [],
  },
});
