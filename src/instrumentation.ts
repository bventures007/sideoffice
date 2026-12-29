import { selfHost } from "@/core/self-host";

/**
 * Runs once when a server starts. Today it only settles, once, the customer journeys the journey coach laid out
 * before the founder's click on its summary counted as their yes (`ops.journeyCoachSettle`): each through the
 * ordinary action, journalled, and idempotent, so a second server or a restart finds nothing left to do. It runs
 * in the background and never holds up the server; what fails is logged and tried again at the next start.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // A self-hosted server (rule 44) makes its one account before it answers anybody, and is its own scheduler.
  if (selfHost()) {
    const { loginSetup } = await import("@/core/ops");
    const { clockStart } = await import("@/core/clock");
    const account = await loginSetup();
    console.log(`Self-hosted: the account of SELF_HOST_ADMIN_EMAIL is ${account === "created" ? "made" : account === "changed" ? "brought in line with the settings" : "unchanged"}.`);
    clockStart();
  }
  void (async () => {
    const ops = await import("@/core/ops");
    for (const workspaceId of await ops.journeyUnsettledWorkspaces()) {
      await ops.journeyCoachSettle({ workspaceId, actor: "system" }).catch((e) => console.error("journeyCoachSettle", workspaceId, e));
    }
  })().catch((e) => console.error("startup", e));
}
