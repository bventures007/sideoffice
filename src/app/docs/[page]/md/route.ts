import { docFor, docMarkdown } from "@/docs";
import { getLocale } from "@/i18n";

/** One documentation page as plain text, for agents and crawlers that read text better than pages. */
export async function GET(_req: Request, { params }: { params: Promise<{ page: string }> }) {
  const doc = await docFor((await params).page, await getLocale());
  return doc ? new Response(docMarkdown(doc), { headers: { "content-type": "text/markdown; charset=utf-8" } }) : new Response("Not found", { status: 404 });
}
