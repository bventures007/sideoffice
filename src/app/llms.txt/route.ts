import { selfHost } from "@/core/self-host";
import { BRAND } from "@/core/brand";
import { storeLinks } from "@/core/mobile-apps";
import { DOC_GROUPS, DOC_PAGES } from "@/docs";
import { AREAS } from "@/docs/library";
import { SKILL_TEMPLATES as ALL_SKILL_TEMPLATES, STANDARD_SKILL_KEYS } from "@/core/skill-templates";
import { KPI_CATEGORIES } from "@/core/kpi-templates";
import { sourceUrl } from "@/core/source-code";
import { origin } from "@/lib/origin";
import { inPack, PUBLIC_PACK } from "@/core/packs";

// The public pages describe the collection on offer to everyone (PUBLIC_PACK), never commerce.
const SKILL_TEMPLATES = inPack(ALL_SKILL_TEMPLATES, PUBLIC_PACK);

/**
 * The site for language models, in the llms.txt convention: what this is, who it is for, and links to every
 * documentation page and procedure as plain text. Written from the same data as the pages.
 */
export async function GET() {
  if (selfHost()) return new Response("Not found", { status: 404 });
  const base = await origin();
  const stores = storeLinks();
  const source = sourceUrl();
  const text = [
    `# ${BRAND}`,
    "> An office for a founder and their AI agents that lasts while the AI tools change: projects, knowledge, rules and a journal of every step have a fixed home, and the founder plugs in the AI they already use (Grok, Claude or ChatGPT) through one MCP connection. Each agent has a desk, each topic a room with a board, and all work from one plan and one memory.",
    [
      "For whom: someone who builds a company alone or with a small team, such as software, an agency, courses or a trade, and wants their AI agents to work together instead of in ten separate chats.",
      `What it brings: ${SKILL_TEMPLATES.length} ready-made procedures (about ${STANDARD_SKILL_KEYS.length} to start with, chosen by the work handed over and the kind of business), rules the founder sets (some enforced on every save), data templates for what the company keeps track of, a timetable, KPIs and an append-only journal.`,
      `How it connects: the MCP address is ${base}/api/mcp (Streamable HTTP, protocol 2026-07-28 and earlier revisions; the active skills are also served through the skills extension). Add it to the AI as a custom connector; it answers 401 with OAuth metadata (PKCE, client id metadata documents and dynamic registration), the founder signs in and says whether the AI may read and change or only read. Agents that take a static token instead get one under Settings › AI & access. The AI then calls \`briefing\` first. There is no AI model of ${BRAND}'s own.`,
      "Data comes in from the tools the company already uses by webhook to an address per source, or the AI fetches it. There are no provider-specific connectors.",
      `For coaches: a coach can prepare an office for a client, hand it over with a link and keep a seat in it to spar with them, reading only the areas the client allows (sparring, plan, rules, tasks, figures, the customer journey), which the client changes or ends at any time. See ${base}/en/coaches.`,
      `The public pages tell it as three stories, each a page of its own: control, the journal against the chat (${base}/en), heartbeat, the company's pulse on the phone (${base}/en/heartbeat), and decide, the agents work and the founder approves (${base}/en/decide); how to build a one-person business with Grok Bot in five steps, with the office as the desk underneath, is ${base}/en/how-it-works.`,
      `Phone app: what waits for a decision, the company's day and the conversation with the AI, on iPhone (${stores.ios})${stores.android ? ` and Android (${stores.android})` : ""}. The company is set up on the web first.`,
      ...(source ? [`Open source: the whole office can be run on one's own server, free and without limits, under the AGPL-3.0: ${source} (${base}/en/open-source).`] : []),
      "What it does not do: move money, set its own rules, or change the journal.",
      `Getting in: anyone can sign up at ${base}/login (Google, Apple, or email and password), has a company of their own at once on the Free package, and can connect an agent right away.`,
    ].join("\n\n"),
    ...DOC_GROUPS.map((g) => [`## Documentation: ${g.title.en}`, ...DOC_PAGES.filter((p) => p.group === g.key).map((p) => `- [${p.title.en}](${base}/en/docs/${p.key}/md): ${p.lead.en.replace(/\{\w+\}/g, "").replace(/\s+/g, " ")}`)].join("\n")),
    ...KPI_CATEGORIES.filter((c) => SKILL_TEMPLATES.some((s) => s.category === c)).map((c) => [`## Procedures: ${AREAS[c].en}`, ...SKILL_TEMPLATES.filter((s) => s.category === c).map((s) => `- [${s.name.en}](${base}/en/library/${s.key}/md): ${s.summary.en}`)].join("\n")),
    `## Other languages\n- German: the same pages under ${base}/de/docs and ${base}/de/library`,
  ].join("\n\n");
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
