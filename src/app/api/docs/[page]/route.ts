import { docFor } from "@/docs";
import { getLocale } from "@/i18n";

/** One documentation page as data, in the reader's language. Public: the documentation holds nothing private. */
export async function GET(_req: Request, { params }: { params: Promise<{ page: string }> }) {
  const doc = await docFor((await params).page, await getLocale());
  return doc ? Response.json(doc) : Response.json({ error: "No such page" }, { status: 404 });
}
