import { advisorReports, mailHealth, operatorDebugChat, operatorDebugCheck, operatorDebugRoutines, operatorDebugSync, operatorDebugTiming, operatorDebugTool, operatorDebugWorkspace, operatorReadable, OpsError, supportKeyResolve } from "@/core/ops";
import { adminEmails } from "@/lib/session";

/**
 * Reading for debugging and support, each person with a key of their own (rule 27, `supportKeyResolve`): the operators
 * (ADMIN_EMAILS) and the people they marked for support, who make their keys on /admin. The key goes in the header
 * `X-Support-Key` (or `Authorization: Bearer`); without one that holds this address does not exist. It changes nothing;
 * what it reads through a tool is noted in that company's journal under the person's name (support.read).
 * An operator reads their own companies and sandboxes in full; everyone with a key reads companies whose owner opened
 * them to support under Settings (until that runs out), and of everyone else only the advisor conversations they
 * reported, the same promise the privacy page makes.
 *   GET                 the companies it may read (own, and opened to support), and the reported conversations
 *   GET ?ws=<id>        one of those companies: brief, journeys, advisor conversations, journal
 *   GET ?ws=<id>&time=desk  how long each read of the desk takes for one of them, times and counts only
 *   GET ?ws=<id>&diag=routines  why routines are missed: accesses and how they are woken, each entry with who carries it,
 *                       where it runs, whether its wording reports here, today's times and its last runs (`operatorDebugRoutines`)
 *   GET ?ws=<id>&diag=sync  whether the sync with the AI's app keeps its promise: backlog live and as the desk reads it,
 *                       gaps and open pieces by name, what the founder keeps out, the last comparisons, the rhythm of
 *                       sync_check, and what the briefing tells the AI (`operatorDebugSync`)
 *   GET ?ws=<id>&tool=  the reading tools support may call there; &tool=<name>&args=<json> calls one, as the co-founder sees it,
 *                       without what is a person's (contacts, mail, objects, deliveries, file and document content)
 *   GET ?check=1        what the office check finds now in every company it may read (`operatorDebugCheck`, rule 42); files nothing
 *   GET ?chat=<code>    one advisor conversation by its short code
 *   GET ?mail=1         every mailbox import across accounts, as states and counts (`mailHealth`), problems first; operators only
 */
export async function GET(req: Request) {
  const given = req.headers.get("x-support-key")?.trim() || (/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "");
  const person = given ? await supportKeyResolve(given, adminEmails()) : null;
  if (!person) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  // A support person reads only what was opened to support; an operator also their own companies.
  const own = person.admin ? adminEmails() : [];
  const text = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  try {
    const ws = url.searchParams.get("ws");
    const chat = url.searchParams.get("chat");
    if (ws && url.searchParams.get("time") === "desk") return text(await operatorDebugTiming(ws, own));
    if (ws && url.searchParams.get("diag") === "routines") return text(await operatorDebugRoutines(ws, own));
    if (ws && url.searchParams.get("diag") === "sync") return text(await operatorDebugSync(ws, own));
    if (ws && url.searchParams.has("tool")) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(url.searchParams.get("args") || "{}");
      } catch {
        return text("args is not JSON", 400);
      }
      return text(await operatorDebugTool(ws, own, url.searchParams.get("tool"), args, person.name));
    }
    if (ws) return text(await operatorDebugWorkspace(ws, own));
    if (url.searchParams.get("check")) return text(await operatorDebugCheck(own));
    if (chat) return text(await operatorDebugChat(chat, own));
    if (url.searchParams.get("mail") && person.admin) return text(mailHealthText(await mailHealth()));
    const [mine, reported] = await Promise.all([operatorReadable(own), advisorReports(30)]);
    return text([
      `Signed as ${person.name} (${person.admin ? "operator" : "support"}), key "${person.label}".`,
      "",
      "Companies it may read (?ws=<id>, ?ws=<id>&time=desk, ?ws=<id>&diag=routines, ?ws=<id>&diag=sync; ?check=1 checks them all):",
      ...mine.map((w) => `  ${w.id}  ${w.name}${w.sandbox ? " [sandbox]" : ""}${w.until ? ` [opened to support until ${w.until.toISOString().slice(0, 16)}]` : ""}  ${w.email ?? ""}`),
      "",
      "Reported advisor conversations (?chat=<code>):",
      ...reported.map((r) => `  ${r.code}  ${r.company}  ${r.mode}  ${r.reportedAt.toISOString()}  ${r.note ?? ""}`),
    ].join("\n"));
  } catch (e) {
    if (e instanceof OpsError) return text(e.message, 404);
    throw e;
  }
}

/** The mail imports as lines: never an address or a message, only the company, states and counts. */
function mailHealthText(h: Awaited<ReturnType<typeof mailHealth>>) {
  const at = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") : "-");
  return [
    `Mail imports: ${h.imports.length}, problems: ${h.problems}, tick last worked ${at(h.lastWorkedAt)}${h.tickSilent ? "  TICK SILENT: imports are due but nothing was worked on" : ""}`,
    "",
    ...h.imports.map((r) =>
      [
        `${r.verdict.toUpperCase().padEnd(11)} ${r.company}  (${r.workspaceId})`,
        `  scope ${r.scope}, state ${r.state}${r.reason ? ` (${r.reason})` : ""}${r.resumeAt ? `, resumes ${at(r.resumeAt)}` : ""}${r.strikes ? `, strikes ${r.strikes}` : ""}${r.listing ? ", still listing" : ""}`,
        `  stored ${r.counts.done}, waiting ${r.counts.waiting}, failed ${r.counts.failed}, gone ${r.counts.gone}, skipped ${r.counts.skipped}; ${r.perHour}/h; ${(r.bytes / 1e6).toFixed(1)} MB`,
        `  last stored ${at(r.lastArchivedAt)}, last worked ${at(r.lastWorkedAt)}`,
      ].join("\n"),
    ),
  ].join("\n");
}
