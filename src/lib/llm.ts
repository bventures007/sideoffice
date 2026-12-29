import { publicPost, type JsonPost } from "./public-fetch";

/**
 * Talking to a model provider with the human's own key, in two wire formats and nothing more: `openai` for
 * every OpenAI-compatible chat completions API (OpenAI, xAI and others), `anthropic` for the Messages API.
 * The conversation is kept in one neutral shape (`LlmMessage`) so a run can be stored, continued and shown
 * whichever provider it runs on. Nothing here knows what the worker does; that is `core/worker.ts`.
 */

export const LLM_APIS = ["openai", "anthropic"] as const;
export type LlmApi = (typeof LLM_APIS)[number];
/** Where each wire format is usually served; the human may name another address. */
export const LLM_DEFAULT_URL: Record<LlmApi, string> = { openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com" };
/**
 * The providers a human picks by name, each a wire format and its usual address. "other" is any further
 * OpenAI-compatible API, whose address the human types. Names only, never a price or a model list.
 */
export const LLM_PROVIDERS = {
  openai: { api: "openai", url: "https://api.openai.com/v1" },
  anthropic: { api: "anthropic", url: "https://api.anthropic.com" },
  xai: { api: "openai", url: "https://api.x.ai/v1" },
  other: { api: "openai", url: "" },
} as const satisfies Record<string, { api: LlmApi; url: string }>;
export type LlmProvider = keyof typeof LLM_PROVIDERS;
export const isLlmProvider = (v: string): v is LlmProvider => v in LLM_PROVIDERS;
/** Which provider a stored wire format and address are, for showing the choice again. */
export const llmProviderOf = (api: LlmApi, url: string): LlmProvider =>
  (Object.entries(LLM_PROVIDERS).find(([k, p]) => k !== "other" && p.api === api && p.url === url)?.[0] as LlmProvider | undefined) ?? (api === "anthropic" ? "anthropic" : "other");

export type LlmCall = { id: string; name: string; args: Record<string, unknown> };
export type LlmMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; calls: LlmCall[] }
  | { role: "tool"; callId: string; name: string; result: string };
export type LlmTool = { name: string; description: string; schema: Record<string, unknown> };
/** `tokensIn` is input read at the full price; `cacheWrite` and `cacheRead` are input written to and read from the provider's cache. */
export type LlmReply = { text: string; calls: LlmCall[]; tokensIn: number; tokensOut: number; cacheWrite?: number; cacheRead?: number; /** The answer stopped at the cap, so its text or a call may be incomplete. */ cut?: boolean };
/**
 * `maxTokens` caps what the model may write in one step; `cache` asks the provider to cache the stable beginning
 * (Anthropic); `think: false` asks a model that thinks by default not to, so the cap is spent on the answer.
 */
export type LlmConfig = { api: LlmApi; baseUrl: string; model: string; key: string; maxTokens?: number; cache?: boolean; think?: false };

/** What one step cost at a price per million tokens: cache writes at 1.25 and cache reads at 0.1 of the input price, as Anthropic bills them. */
export const llmCost = (r: Pick<LlmReply, "tokensIn" | "tokensOut" | "cacheWrite" | "cacheRead">, priceIn: number, priceOut: number) =>
  ((r.tokensIn + 1.25 * (r.cacheWrite ?? 0) + 0.1 * (r.cacheRead ?? 0)) * priceIn + r.tokensOut * priceOut) / 1_000_000;
export type LlmAsk = (cfg: LlmConfig, system: string, messages: LlmMessage[], tools: LlmTool[]) => Promise<LlmReply>;

export class LlmError extends Error {}

/** The most a model may write in one step. */
const MAX_OUTPUT_TOKENS = 4096;
const post = publicPost({ maxBytes: 4 * 1048576, timeoutMs: 120_000 });

/** One step of the conversation: the model's text and the tools it wants called, with what it counted. */
export const llmAsk = (send: JsonPost = post): LlmAsk => async (cfg, system, messages, tools) => {
  const base = cfg.baseUrl.replace(/\/+$/, "");
  const anthropic = (thinking?: string) => send(`${base}/v1/messages`, { "x-api-key": cfg.key, "anthropic-version": "2023-06-01" }, { ...anthropicBody(cfg, system, messages, tools), ...(thinking ? { thinking: { type: thinking } } : {}) });
  let { status, json } = cfg.api === "anthropic"
    ? await anthropic(cfg.think === false ? "disabled" : undefined)
    : await send(`${base}/chat/completions`, { authorization: `Bearer ${cfg.key}` }, openaiBody(cfg, system, messages, tools));
  // Some models turn thinking off by another name, and say so: asked once more in their words.
  if (cfg.api === "anthropic" && cfg.think === false && status === 400 && JSON.stringify(json).includes("between_tools")) ({ status, json } = await anthropic("between_tools"));
  if (status !== 200) {
    const said = (json as { error?: { message?: string } | string } | null)?.error;
    throw new LlmError(`The provider answered ${status}${said ? `: ${typeof said === "string" ? said : said.message ?? ""}`.slice(0, 300) : ""}`);
  }
  return cfg.api === "anthropic" ? anthropicReply(json) : openaiReply(json);
};

function openaiBody(cfg: LlmConfig, system: string, messages: LlmMessage[], tools: LlmTool[]) {
  return {
    model: cfg.model,
    max_tokens: cfg.maxTokens ?? MAX_OUTPUT_TOKENS,
    messages: [
      { role: "system", content: system },
      ...messages.map((m) =>
        m.role === "user" ? { role: "user", content: m.text }
        : m.role === "assistant" ? { role: "assistant", content: m.text || null, ...(m.calls.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) }
        : { role: "tool", tool_call_id: m.callId, content: m.result }),
    ],
    ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}),
  };
}

function openaiReply(json: unknown): LlmReply {
  const j = json as { choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const m = j.choices?.[0]?.message;
  if (!m) throw new LlmError("The provider's answer had no message");
  return {
    text: m.content ?? "",
    calls: (m.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, args: parseArgs(c.function.arguments) })),
    tokensIn: j.usage?.prompt_tokens ?? 0,
    tokensOut: j.usage?.completion_tokens ?? 0,
    ...(j.choices?.[0]?.finish_reason === "length" ? { cut: true } : {}),
  };
}

function anthropicBody(cfg: LlmConfig, system: string, messages: LlmMessage[], tools: LlmTool[]) {
  // Tool results go back as one user turn; consecutive ones are joined, as the API requires alternating turns.
  const out: { role: "user" | "assistant"; content: unknown }[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.text });
    else if (m.role === "assistant") out.push({ role: "assistant", content: [...(m.text ? [{ type: "text", text: m.text }] : []), ...m.calls.map((c) => ({ type: "tool_use", id: c.id, name: c.name, input: c.args }))] });
    else {
      const block = { type: "tool_result", tool_use_id: m.callId, content: m.result };
      const last = out.at(-1);
      if (last?.role === "user" && Array.isArray(last.content)) (last.content as unknown[]).push(block);
      else out.push({ role: "user", content: [block] });
    }
  }
  const tooled = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
  if (!cfg.cache) return { model: cfg.model, max_tokens: cfg.maxTokens ?? MAX_OUTPUT_TOKENS, system, messages: out, ...(tools.length ? { tools: tooled } : {}) };
  // Two marks: the end of the system text (which comes after the tools, so both are cached) and the end of the
  // conversation, so the next step and the next question read everything before it from the cache.
  const mark = { cache_control: { type: "ephemeral" } };
  const last = out.at(-1);
  if (last) {
    const blocks = typeof last.content === "string" ? [{ type: "text", text: last.content }] : (last.content as Record<string, unknown>[]);
    last.content = [...blocks.slice(0, -1), { ...blocks.at(-1), ...mark }];
  }
  return { model: cfg.model, max_tokens: cfg.maxTokens ?? MAX_OUTPUT_TOKENS, system: [{ type: "text", text: system, ...mark }], messages: out, ...(tools.length ? { tools: tooled } : {}) };
}

function anthropicReply(json: unknown): LlmReply {
  const j = json as { stop_reason?: string; content?: ({ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> })[]; usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number } };
  if (!Array.isArray(j.content)) throw new LlmError("The provider's answer had no content");
  return {
    // An answer cut off at the cap says so, rather than ending mid-sentence as if it were whole.
    text: j.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n") + (j.stop_reason === "max_tokens" ? " …" : ""),
    calls: j.content.filter((b) => b.type === "tool_use").map((b) => { const u = b as { id: string; name: string; input: Record<string, unknown> }; return { id: u.id, name: u.name, args: u.input ?? {} }; }),
    tokensIn: j.usage?.input_tokens ?? 0,
    tokensOut: j.usage?.output_tokens ?? 0,
    cacheWrite: j.usage?.cache_creation_input_tokens ?? 0,
    cacheRead: j.usage?.cache_read_input_tokens ?? 0,
    ...(j.stop_reason === "max_tokens" ? { cut: true } : {}),
  };
}

function parseArgs(text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
