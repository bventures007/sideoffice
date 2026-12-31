import { dbReady } from "@/db";
import { clockStart } from "./clock";
import { loginSetup } from "./ops";

/**
 * What a self-hosted server does before it answers anybody (rule 44): wait for its database, make its one account, start
 * its clock. If that fails the process ends: Next would go on running and answer nothing, and Docker starts again only
 * what has ended.
 */
export async function selfHostStart(ready: () => Promise<unknown> = dbReady) {
  try {
    await ready();
    const account = await loginSetup();
    console.log(`Self-hosted: the account of SELF_HOST_ADMIN_EMAIL is ${account === "created" ? "made" : account === "changed" ? "brought in line with the settings" : "unchanged"}.`);
    clockStart();
  } catch (e) {
    console.error("SideOffice could not start:", e);
    process.exit(1);
  }
}
