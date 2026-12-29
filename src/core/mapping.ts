/**
 * A translation: how a source's payload becomes an object of a contract, written down as data. The platform
 * applies it by itself when a delivery arrives, so the thousandth order from a shop needs no agent. It is
 * deliberately small: take a field, join texts, make a number, translate a value, walk a list. What it cannot
 * express stays with the agent. No code per provider.
 */
import { z } from "zod";

/**
 * Where a value comes from. A plain string is a path into the payload ("customer.email", "line_items.0.sku");
 * inside `each` a path is relative to the list's element, and "$.x" reaches back to the whole payload.
 */
export type Expr =
  | string
  | { const: string | number | boolean }
  | { source: true }
  | { concat: Expr[]; sep?: string }
  | { first: Expr[] }
  | { number: Expr }
  | { text: Expr }
  | { map: Expr; values: Record<string, string | number | boolean>; else?: string | number | boolean }
  | { each: string; as: Record<string, Expr> };

export const expr: z.ZodType<Expr> = z.lazy(() =>
  z.union([
    z.string().min(1).max(200).describe("a path into the payload, e.g. customer.email or line_items.0.sku"),
    z.object({ const: z.union([z.string(), z.number(), z.boolean()]) }).strict().describe("a fixed value"),
    z.object({ source: z.literal(true) }).strict().describe("the name of the source the delivery came from"),
    z.object({ concat: z.array(expr).min(1).max(8), sep: z.string().max(10).optional() }).strict().describe("texts joined, empty parts left out"),
    z.object({ first: z.array(expr).min(1).max(8) }).strict().describe("the first of these that is not empty"),
    z.object({ number: expr }).strict().describe("as a number: \"12.50\" becomes 12.5"),
    z.object({ text: expr }).strict().describe("as text: 1001 becomes \"1001\""),
    z.object({ map: expr, values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), else: z.union([z.string(), z.number(), z.boolean()]).optional() }).strict().describe("a value translated: paid -> open; else is used for anything not listed"),
    z.object({ each: z.string().min(1).max(200), as: z.record(z.string(), expr) }).strict().describe("a list in the payload turned into a list of objects; paths inside are relative to the element"),
  ]),
);

/** Which deliveries a translation is for: paths that must be present, and values that must match. */
export const match = z.object({ has: z.array(z.string().min(1).max(200)).max(8).optional(), equals: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional() }).strict();
export type Match = z.infer<typeof match>;

export const mappingDraft = z.object({
  source: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/).describe("name of the source, as in briefing.sources"),
  contract: z.string().min(1),
  match: match.optional().describe("only deliveries like this are translated; give it when a source sends more than one kind of thing"),
  key: expr.describe("the object's key; start it with the source so numbers from two shops cannot collide"),
  fields: z.record(z.string().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/), expr).describe("contract field (dotted for nested) -> where its value comes from"),
});
export type MappingDraft = z.infer<typeof mappingDraft>;

const empty = (v: unknown) => v === undefined || v === null || v === "";

function at(root: unknown, scope: unknown, path: string): unknown {
  let value: unknown = path.startsWith("$.") ? root : scope;
  for (const part of (path.startsWith("$.") ? path.slice(2) : path).split(".")) {
    if (value == null || typeof value !== "object") return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

function evaluate(e: Expr, root: unknown, scope: unknown, source: string): unknown {
  if (typeof e === "string") return at(root, scope, e);
  if ("const" in e) return e.const;
  if ("source" in e) return source;
  if ("concat" in e) {
    const parts = e.concat.map((p) => evaluate(p, root, scope, source)).filter((p) => !empty(p) && typeof p !== "object");
    return parts.length ? parts.join(e.sep ?? "") : undefined;
  }
  if ("first" in e) return e.first.map((p) => evaluate(p, root, scope, source)).find((p) => !empty(p));
  if ("number" in e) {
    const v = evaluate(e.number, root, scope, source);
    if (typeof v === "number") return v;
    // Money and quantities arrive as text; a comma is a decimal point only where no point is there.
    const n = typeof v === "string" && v.trim() ? Number(v.includes(".") ? v.replace(/,/g, "") : v.replace(",", ".")) : NaN;
    return Number.isFinite(n) ? n : undefined;
  }
  if ("text" in e) {
    const v = evaluate(e.text, root, scope, source);
    return empty(v) || typeof v === "object" ? undefined : String(v);
  }
  if ("map" in e) {
    const v = evaluate(e.map, root, scope, source);
    const hit = empty(v) ? undefined : e.values[String(v)];
    return hit !== undefined ? hit : e.else;
  }
  const list = at(root, scope, e.each);
  if (!Array.isArray(list)) return undefined;
  return list.map((item) => build(e.as, root, item, source));
}

function build(fields: Record<string, Expr>, root: unknown, scope: unknown, source: string) {
  const out: Record<string, unknown> = {};
  for (const [target, e] of Object.entries(fields)) {
    const value = evaluate(e, root, scope, source);
    if (empty(value)) continue; // a missing value is left out, so the contract can say that it is required
    const parts = target.split(".");
    let node = out;
    for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as Record<string, unknown>;
    node[parts.at(-1)!] = value;
  }
  return out;
}

/** Is this delivery one the translation is for? */
export function matches(m: Match | null | undefined, payload: unknown) {
  if (payload == null || typeof payload !== "object") return false;
  return (m?.has ?? []).every((p) => !empty(at(payload, payload, p))) && Object.entries(m?.equals ?? {}).every(([p, v]) => String(at(payload, payload, p) ?? "") === String(v));
}

/** Turns a payload into key and object. Pure: the same payload always gives the same object. */
export function translate(m: Pick<MappingDraft, "key" | "fields">, payload: unknown, source: string) {
  const key = evaluate(m.key, payload, payload, source);
  return { key: empty(key) || typeof key === "object" ? null : String(key), data: build(m.fields, payload, payload, source) };
}
