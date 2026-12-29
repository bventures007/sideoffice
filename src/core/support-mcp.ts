import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { BRAND_SLUG } from "@/core/brand";
import { buildInfo } from "@/lib/build";
import * as ops from "./ops";

/**
 * The support connector (`/api/support/mcp`, rule 27): a person the operator lets do support adds it to the AI they
 * use (on an iPad: Claude or Grok) and approves it on the consent page with their own sign-in. Its access is that
 * person's support key, so everything the debug address reads it reads, and nothing more: companies opened to support
 * (an operator also their own), read-only, never what is a person's, and every tool call journalled in that company
 * under the person's name.
 */
export type SupportPerson = NonNullable<Awaited<ReturnType<typeof ops.supportKeyResolve>>>;

const INSTRUCTIONS = `You are reading ${BRAND_SLUG} companies for support, read-only. Start with support_companies. A company is readable only while its owner opened it to support (an operator also reads their own). support_overview shows how one is set up and its latest journal; support_tools lists the reading tools you may call there and support_read calls one, as that company's co-founder would see it. Every call is recorded in that company's journal under your person's name. You cannot change anything and you do not see personal data (contacts, mail, objects, deliveries, file and document content).`;

function build(person: SupportPerson, own: string[]) {
  const server = new McpServer({ name: `${BRAND_SLUG}-support`, version: buildInfo().version }, { instructions: INSTRUCTIONS });
  const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
  const run = (fn: () => Promise<string>) => async () => {
    try {
      return text(await fn());
    } catch (e) {
      if (e instanceof ops.OpsError) return { ...text(e.message), isError: true };
      throw e;
    }
  };
  const ro = { readOnlyHint: true };
  server.registerTool("support_companies", { description: "The companies you may read now: the operator's own (for an operator) and every company whose owner opened it to support, with the day that ends.", inputSchema: z.object({}), annotations: ro }, () =>
    run(async () => {
      const rows = await ops.operatorReadable(own);
      return JSON.stringify(rows.map((w) => ({ id: w.id, name: w.name, ...(w.sandbox ? { sandbox: true } : {}), ...(w.until ? { openUntil: w.until } : { own: true }) })), null, 1);
    })(),
  );
  server.registerTool("support_overview", { description: "One readable company as text: its plan and setup, customer journeys, latest advisor conversations and its latest journal.", inputSchema: z.object({ workspace: z.string().describe("The company's id from support_companies") }), annotations: ro }, (a) =>
    run(() => ops.operatorDebugWorkspace(a.workspace, own))(),
  );
  server.registerTool("support_tools", { description: "The reading tools you may call in one company with support_read, each with its first sentence.", inputSchema: z.object({ workspace: z.string() }), annotations: ro }, (a) =>
    run(() => ops.operatorDebugTool(a.workspace, own, null, {}, person.name))(),
  );
  server.registerTool(
    "support_read",
    { description: "Calls one reading tool in a company, as its co-founder sees it (for example briefing, desk_task_list, journal_query, team_list). Recorded in that company's journal under your name.", inputSchema: z.object({ workspace: z.string(), tool: z.string(), args: z.record(z.string(), z.unknown()).optional().describe("The tool's arguments") }), annotations: ro },
    (a) => run(() => ops.operatorDebugTool(a.workspace, own, a.tool, a.args ?? {}, person.name))(),
  );
  return server;
}

const handler = createMcpHandler(
  ({ authInfo }) => {
    const given = authInfo?.extra as { person: SupportPerson; own: string[] } | undefined;
    if (!given) throw new Error("The support MCP handler was called without a person");
    return build(given.person, given.own);
  },
  { responseMode: "json" },
);

/** Serves the support connector for a person whose key was resolved already. */
export const serveSupportMcp = (request: Request, person: SupportPerson, own: string[]) => handler.fetch(request, { authInfo: { token: "", clientId: `support:${person.name}`, scopes: [], extra: { person, own } } });

/** A client talking to the support connector without a network, for tests. */
export async function supportMcpClient(person: SupportPerson, own: string[]) {
  const { Client, StreamableHTTPClientTransport } = await import("@modelcontextprotocol/client");
  const transport = new StreamableHTTPClientTransport(new URL("http://local/api/support/mcp"), { fetch: (url, init) => serveSupportMcp(new Request(url, init), person, own) });
  const client = new Client({ name: `${BRAND_SLUG}-support-local`, version: "0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(transport);
  return { client, close: () => client.close() };
}
