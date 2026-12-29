import { cache } from "react";
import { proOffer } from "@/core/ops";
import { requireWorkspace } from "@/lib/session";

/** Whether the signed-in person can take Pro for the company they are in (`proOffer`); null in the demo, a sandbox and a coach's seat too. */
export const proHere = cache(async () => {
  const { user, workspace, demo, playground, coach } = await requireWorkspace();
  return demo || playground || coach ? null : proOffer(workspace, user.id);
});
