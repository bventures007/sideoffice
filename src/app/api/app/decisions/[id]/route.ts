import { appAnswer, decisionWhole } from "@/core/ops";
import { appRoute, bodyOf, preflight, reasoned, text } from "@/lib/app-api";

/**
 * The human answers one thing that waits for them: `status` done (yes, or the answer) or declined (no), the
 * words they wrote or spoke in `response`, a form's answers in `answers`, and why in `reason`. A task
 * that waits on them is answered here too: done, or declined to give it back; so is a handover they carry: the other AI's answer, or declined to take it back. `appAnswer` calls what the desk calls.
 */
export const POST = appRoute<{ id: string }>(async ({ ctx }, req, { id }) => {
  const b = await bodyOf(req);
  const answers = b.answers && typeof b.answers === "object" && !Array.isArray(b.answers) ? Object.fromEntries(Object.entries(b.answers).map(([k, v]) => [k, String(v)])) : undefined;
  await appAnswer(reasoned(ctx, b.reason), id, b.status === "declined" ? "declined" : "done", text(b.response), answers);
  return { ok: true };
}, { write: true });
/** One decision whole, open or decided: what was asked, how it ended, who decided and why, and what came of it. Only read. */
export const GET = appRoute<{ id: string }>(async ({ ctx }, _req, { id }) => decisionWhole(ctx.workspaceId, id));
export const OPTIONS = preflight;
