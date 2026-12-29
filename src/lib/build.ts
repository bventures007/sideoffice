import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Which build of the server is running: the commit it was made from and when it was deployed. The deploy job writes
 * `build-info.json` next to the app before it uploads it (`.github/workflows/ci.yml`); an environment variable wins
 * where a host sets one. Without either it is a local build ("dev"). Read once.
 */
export type BuildInfo = { version: string; commit: string | null; deployedAt: string | null };

let cached: BuildInfo | null = null;

export function buildInfo(): BuildInfo {
  if (cached) return cached;
  let commit = process.env.BUILD_COMMIT || process.env.RAILWAY_GIT_COMMIT_SHA || null;
  let deployedAt = process.env.BUILD_AT || null;
  if (!commit) {
    try {
      const file = JSON.parse(readFileSync(join(process.cwd(), "build-info.json"), "utf8")) as { commit?: unknown; at?: unknown };
      if (typeof file.commit === "string" && /^[0-9a-f]{7,40}$/.test(file.commit)) commit = file.commit;
      if (typeof file.at === "string") deployedAt = file.at;
    } catch {
      // No file: a local build.
    }
  }
  const short = commit ? commit.slice(0, 7) : null;
  cached = { version: short ? `${deployedAt ? `${deployedAt.slice(0, 10)}.` : ""}${short}` : "dev", commit, deployedAt };
  return cached;
}
