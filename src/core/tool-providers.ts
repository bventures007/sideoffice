/**
 * The tool cupboard's provider (rule 38): one generic door to a service that holds the sign-ins of many tools
 * (Composio) and runs their actions for us. The platform holds no code per tool: a toolkit is a word, its tools
 * and their input schemas come from the provider. The platform's key comes from the environment alone
 * (`COMPOSIO_API_KEY`) and never reaches a page, a tool or the journal.
 *
 * Composio's API (`COMPOSIO_API`), as its own client package (@composio/client) calls it: header `x-api-key`; a connection is
 * started with a link (`POST /connected_accounts/link`) for an auth config of the toolkit, the founder signs in at
 * the provider's page, and the connection's status is read back (`GET /connected_accounts/{id}`); tools are
 * listed per toolkit (`GET /tools`), described (`GET /tools/{slug}`) and run (`POST /tools/execute/{slug}`).
 */

export class ToolProviderError extends Error {}

/**
 * Toolkits suggested on the page before anyone searches, in this order. Words, never code per tool: any toolkit of
 * the provider's catalogue works, found with the search (`catalog`).
 */
export const TOOLKITS = [
  { slug: "notion", name: "Notion" },
  { slug: "googledrive", name: "Google Drive" },
] as const;

/**
 * A toolkit of the provider's catalogue. `connectable`: the provider signs the founder in with an app of its own
 * (`composio_managed_auth_schemes`), which is the only way the cupboard connects; others need an app of ours.
 */
export type ToolkitInfo = { slug: string; name: string; description: string; logo: string | null; categories: string[]; connectable: boolean };
export const CATALOG = { limit: 24, searchChars: 60 } as const;

export type ToolInfo = { slug: string; name: string; description: string; toolkit: string; readOnly: boolean };
export type ToolDetail = ToolInfo & { input: Record<string, unknown> };
export type ToolRun = { successful: boolean; data: unknown; error: string | null; logId: string | null };

export interface ToolProvider {
  /** The provider's catalogue of toolkits, most used first, narrowed by a search word. */
  catalog(search: string, limit: number): Promise<ToolkitInfo[]>;
  /** One toolkit of the catalogue, or null when the provider has none by that word. */
  toolkit(slug: string): Promise<ToolkitInfo | null>;
  /** Starts a connection: the address the founder signs in at, and the provider's id for the connection. */
  connect(userId: string, toolkit: string, callbackUrl: string): Promise<{ url: string; externalId: string }>;
  /** Where a connection stands at the provider. */
  status(externalId: string): Promise<{ status: "pending" | "active" | "failed"; toolkit: string | null }>;
  tools(toolkit: string, limit: number): Promise<ToolInfo[]>;
  tool(slug: string): Promise<ToolDetail>;
  run(slug: string, externalId: string, userId: string, args: Record<string, unknown>): Promise<ToolRun>;
  disconnect(externalId: string): Promise<void>;
}

const BASE = () => (process.env.COMPOSIO_URL ?? "https://backend.composio.dev").replace(/\/$/, "");
/**
 * The provider's API version, in one place on purpose: a new version may change the answers' shape, so moving to it
 * is this line and the test that mirrors the answers (src/core/flow/agents.test.ts, "Tool cupboard"), never picked up by itself.
 */
export const COMPOSIO_API = "/api/v3.1";
/** Whether the cupboard can be used at all on this server. */
export const toolProviderReady = () => Boolean(process.env.COMPOSIO_API_KEY);

const READ_ONLY_TAG = "readOnlyHint";
const shortText = (s: unknown, n: number) => (typeof s === "string" ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : "");

type ApiToolkit = { slug: string; name?: string; type?: string; enabled?: boolean; composio_managed_auth_schemes?: string[]; meta?: { description?: string; logo?: string; categories?: { id?: string; name?: string }[] } };
const httpsOrNull = (s: unknown) => (typeof s === "string" && /^https:\/\/[^\s"'<>]+$/.test(s) ? s : null);
const toolkitInfo = (t: ApiToolkit): ToolkitInfo => ({
  slug: t.slug,
  name: t.name ?? t.slug,
  description: shortText(t.meta?.description, 200),
  logo: httpsOrNull(t.meta?.logo),
  categories: (t.meta?.categories ?? []).map((c) => c.name ?? c.id ?? "").filter(Boolean).slice(0, 3),
  connectable: (t.type ?? "native") === "native" && t.enabled !== false && (t.composio_managed_auth_schemes ?? []).length > 0,
});

type ApiTool = { slug: string; name?: string; description?: string; toolkit?: { slug?: string }; tags?: string[]; input_parameters?: Record<string, unknown> };
const info = (t: ApiTool): ToolInfo => ({ slug: t.slug, name: t.name ?? t.slug, description: shortText(t.description, 400), toolkit: t.toolkit?.slug ?? "", readOnly: (t.tags ?? []).includes(READ_ONLY_TAG) });

export function composio(fetcher: typeof fetch = (...a) => fetch(...a)): ToolProvider {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const key = process.env.COMPOSIO_API_KEY;
    if (!key) throw new ToolProviderError("The tool cupboard is not set up on this server.");
    const res = await fetcher(`${BASE()}${path}`, { method, headers: { "x-api-key": key, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) });
    const text = await res.text();
    if (!res.ok) throw new ToolProviderError(`The tool provider answered ${res.status}${text ? `: ${shortText(text, 300)}` : ""}`);
    return (text ? JSON.parse(text) : null) as T;
  };

  /** The toolkit's auth config managed by the provider: the one there is, else made once. */
  const authConfig = async (toolkit: string) => {
    const list = await call<{ items: { id: string; toolkit?: { slug?: string }; status?: string }[] }>("GET", `${COMPOSIO_API}/auth_configs?toolkit_slug=${encodeURIComponent(toolkit)}&is_composio_managed=true&limit=5`);
    const found = list.items.find((c) => c.status !== "DISABLED");
    if (found) return found.id;
    const made = await call<{ auth_config: { id: string } }>("POST", `${COMPOSIO_API}/auth_configs`, { toolkit: { slug: toolkit }, auth_config: { type: "use_composio_managed_auth" } });
    return made.auth_config.id;
  };

  return {
    async catalog(search, limit) {
      const q = new URLSearchParams({ sort_by: "usage", limit: String(limit) });
      if (search) q.set("search", search);
      const page = await call<{ items: ApiToolkit[] }>("GET", `${COMPOSIO_API}/toolkits?${q}`);
      return page.items.map(toolkitInfo);
    },
    async toolkit(slug) {
      try {
        return toolkitInfo(await call<ApiToolkit>("GET", `${COMPOSIO_API}/toolkits/${encodeURIComponent(slug)}`));
      } catch (e) {
        if (e instanceof ToolProviderError && / 404/.test(e.message)) return null;
        throw e;
      }
    },
    async connect(userId, toolkit, callbackUrl) {
      const link = await call<{ redirect_url: string; connected_account_id: string }>("POST", `${COMPOSIO_API}/connected_accounts/link`, { auth_config_id: await authConfig(toolkit), user_id: userId, callback_url: callbackUrl });
      return { url: link.redirect_url, externalId: link.connected_account_id };
    },
    async status(externalId) {
      const a = await call<{ status: string; toolkit?: { slug?: string } }>("GET", `${COMPOSIO_API}/connected_accounts/${encodeURIComponent(externalId)}`);
      return { status: a.status === "ACTIVE" ? "active" : a.status === "INITIALIZING" || a.status === "INITIATED" ? "pending" : "failed", toolkit: a.toolkit?.slug ?? null };
    },
    async tools(toolkit, limit) {
      const page = await call<{ items: ApiTool[] }>("GET", `${COMPOSIO_API}/tools?toolkit_slug=${encodeURIComponent(toolkit)}&limit=${limit}`);
      return page.items.map(info);
    },
    async tool(slug) {
      const t = await call<ApiTool>("GET", `${COMPOSIO_API}/tools/${encodeURIComponent(slug)}`);
      return { ...info(t), input: t.input_parameters ?? {} };
    },
    async run(slug, externalId, userId, args) {
      const r = await call<{ successful: boolean; data: unknown; error: string | null; log_id?: string }>("POST", `${COMPOSIO_API}/tools/execute/${encodeURIComponent(slug)}`, { connected_account_id: externalId, user_id: userId, arguments: args });
      return { successful: Boolean(r.successful), data: r.data ?? null, error: r.error ?? null, logId: r.log_id ?? null };
    },
    async disconnect(externalId) {
      await call("DELETE", `${COMPOSIO_API}/connected_accounts/${encodeURIComponent(externalId)}`);
    },
  };
}

/** The provider the platform uses; tests stub `fetch`. */
export const toolProvider = (): ToolProvider => composio();
