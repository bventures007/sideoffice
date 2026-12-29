import { appConversation, itemCreate, OpsError } from "@/core/ops";
import { appRoute, bodyOf, preflight, text } from "@/lib/app-api";

/** What the human asked of the co-founder, newest last; `before` (a date) pages back. */
export const GET = appRoute(async ({ ctx }, req) => {
  const before = new URL(req.url).searchParams.get("before");
  const at = before ? new Date(before) : undefined;
  return appConversation(ctx.workspaceId, { before: at && !Number.isNaN(at.getTime()) ? at : undefined });
});

/** The human writes to the co-founder: a task, its first line the title, as from the desk's field (`createTask`). */
export const POST = appRoute(async ({ ctx }, req) => {
  const words = text((await bodyOf(req)).text, 8000);
  if (!words) throw new OpsError("Write something first.");
  const [title, ...rest] = words.split("\n");
  const item = await itemCreate(ctx, { direction: "to_agent", kind: "task", title: title.slice(0, 200), body: rest.join("\n").trim() });
  return { id: item.id };
}, { write: true });
export const OPTIONS = preflight;
