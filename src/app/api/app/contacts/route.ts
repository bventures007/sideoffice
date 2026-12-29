import { contactFind, contactList } from "@/core/ops";
import { appRoute, preflight } from "@/lib/app-api";

/** The address book: found by what one has at hand (`q`), else in order of names, paged by `offset`. */
export const GET = appRoute(async ({ ctx }, req) => {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (q) return { contacts: await contactFind(ctx.workspaceId, q), more: false };
  const offset = Number(url.searchParams.get("offset"));
  return contactList(ctx.workspaceId, { offset: Number.isInteger(offset) && offset > 0 ? offset : 0 });
});
export const OPTIONS = preflight;
