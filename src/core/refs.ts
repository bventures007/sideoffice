/** Business keys ("refs") of journal entries: how they are written, normalised and pulled out of records. */
import { z } from "zod";

export const ref = z.object({
  kind: z.string().regex(/^[a-z][a-z0-9_]*$/).describe("what kind of key: order, sku, customer, supplier, …"),
  key: z.string().min(1).max(200).describe("the key itself, e.g. shopify:1001 or KF-4"),
});
export type Ref = z.infer<typeof ref>;

/** Which record fields are keys: kind -> paths. A path is dotted; `[]` walks every element of a list. */
export const refPaths = z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), z.array(z.string().regex(/^[A-Za-z0-9_]+(\[\])?(\.[A-Za-z0-9_]+(\[\])?)*$/)).min(1).max(8));
export type RefPaths = z.infer<typeof refPaths>;

/** Keys are matched exactly, so they are stored trimmed; emails and the like are lower-cased by kind convention. */
export function normalise(refs: Ref[]): Ref[] {
  const seen = new Set<string>();
  const out: Ref[] = [];
  for (const r of refs) {
    const key = String(r.key).trim().slice(0, 200);
    const clean = { kind: r.kind, key: key.includes("@") ? key.toLowerCase() : key };
    const id = `${clean.kind}\u0000${clean.key}`;
    if (!key || seen.has(id)) continue;
    seen.add(id);
    out.push(clean);
  }
  return out.slice(0, 50);
}

function walk(value: unknown, parts: string[]): unknown[] {
  if (value == null) return [];
  if (parts.length === 0) return Array.isArray(value) ? value : [value];
  const [head, ...rest] = parts;
  const many = head.endsWith("[]");
  const next = (value as Record<string, unknown>)[many ? head.slice(0, -2) : head];
  if (many) return Array.isArray(next) ? next.flatMap((v) => walk(v, rest)) : [];
  return walk(next, rest);
}

/** Pulls the keys a contract declares out of a record. Only plain values become keys. */
export function extractRefs(paths: RefPaths | null | undefined, data: unknown): Ref[] {
  if (!paths) return [];
  return normalise(
    Object.entries(paths).flatMap(([kind, list]) =>
      list.flatMap((path) => walk(data, path.split(".")).filter((v) => typeof v === "string" || typeof v === "number").map((v) => ({ kind, key: String(v) }))),
    ),
  );
}

/** Keys for the starter contracts, also applied to contracts created before keys existed. */
export const DEFAULT_REF_PATHS: Record<string, RefPaths> = {
  order: { sku: ["lines[].sku"], customer: ["customer.email", "customer.name"] },
  stock: { sku: ["sku"], supplier: ["supplier"] },
};

/**
 * Keys every object may carry whatever its contract declares: the project it belongs to, and the step of the
 * journey it works on (`stage`, a key of `journey_stages`). So an expense, a campaign, a lead or anything else is
 * found by its project and its step without each contract having to say so.
 */
export const SHARED_REF_PATHS: RefPaths = { project: ["project"], stage: ["stage"], contact: ["contact"] };

/** What of a contact a contract's field can carry (`ContractIdentity.fields`). */
export const IDENTITY_FIELDS = ["name", "email", "phone", "handle", "address", "website", "organization", "position"] as const;
const identityRelations = ["customer", "supplier", "partner", "service", "advisor", "investor", "press", "authority", "team", "other"] as const;

/**
 * Which fields of a contract say who someone is. On save they are handed to the contact,
 * found again by its email, phone or handle or made anew, and the object keeps the contact's key in `contact`
 * instead. A field is a top-level name of the contract's schema. `relation` is added to the contact; `kind` says
 * whether the contact is a person or an organisation (a person with only an organisation becomes that organisation).
 */
export const contractIdentity = z.object({
  relation: z.enum(identityRelations).optional(),
  kind: z.enum(["person", "organization"]).default("person"),
  fields: z.partialRecord(z.enum(IDENTITY_FIELDS), z.string().regex(/^[A-Za-z0-9_]+$/)),
});
export type ContractIdentity = z.infer<typeof contractIdentity>;

/** The keys of one object: what its contract declares (or the starter default) plus the shared ones. */
export function objectRefs(contract: string, declared: RefPaths | null | undefined, data: unknown): Ref[] {
  return normalise([...extractRefs(declared ?? DEFAULT_REF_PATHS[contract], data), ...extractRefs(SHARED_REF_PATHS, data)]);
}
