import { skillMarkdown, skillView } from "@/docs/library";
import { getLocale } from "@/i18n";

/** One procedure as plain text, for agents and crawlers that read text better than pages. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const locale = await getLocale();
  const v = skillView((await params).key, locale);
  return v ? new Response(skillMarkdown(v, locale), { headers: { "content-type": "text/markdown; charset=utf-8" } }) : new Response("Not found", { status: 404 });
}
