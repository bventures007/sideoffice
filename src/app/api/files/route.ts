import { fileStore, OpsError, PlanLimit } from "@/core/ops";
import type { Ref } from "@/core/refs";
import { requireActive } from "@/lib/session";

/** "kind:key" as one form field. A kind never holds a colon, a key may (shopify:1041). */
const refOf = (on: unknown): Ref | null => {
  if (typeof on !== "string") return null;
  const at = on.indexOf(":");
  return at > 0 && at < on.length - 1 ? { kind: on.slice(0, at), key: on.slice(at + 1) } : null;
};

/**
 * Upload by the human, as multipart form data with one field "file". What it belongs to is hung on at once:
 * "on" as "kind:key" (a project, an object), or "kind" and "key" apart.
 */
export async function POST(req: Request) {
  const { ctx } = await requireActive();
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const [kind, key] = [form?.get("kind"), form?.get("key")];
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  const on = refOf(form?.get("on")) ?? (typeof kind === "string" && typeof key === "string" && kind && key ? { kind, key } : null);
  try {
    const stored = await fileStore(ctx, { name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()), origin: "upload", ...(on ? { refs: [on] } : {}) });
    return Response.json({ id: stored.id }, { status: 201 });
  } catch (e) {
    if (e instanceof PlanLimit) return Response.json({ error: e.message, pro: e.limit }, { status: 400 });
    if (e instanceof OpsError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
