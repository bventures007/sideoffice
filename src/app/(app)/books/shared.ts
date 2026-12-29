import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { valueLabel } from "@/core/field-labels";
import type { Locale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";

/** The lists are a page of the Archive and there for every workspace. */
export const requireBooks = requireWorkspace;

/** A contract's readable name: the library's title where it has one, otherwise the contract's own name. */
export const contractTitle = (name: string, locale: Locale) => CONTRACT_TEMPLATES.find((t) => t.name === name)?.title[locale] ?? name;

export const docHref = (contract: string, key: string) => `/books/doc?c=${encodeURIComponent(contract)}&k=${encodeURIComponent(key)}`;

/** One value in one table cell or line. */
export function plain(v: unknown): string {
  if (v == null || v === "") return "";
  if (Array.isArray(v)) return v.every((e) => typeof e !== "object" || e === null) ? v.join(", ") : `${v.length} ×`;
  if (typeof v === "object") return Object.values(v as object).filter((e) => e != null && typeof e !== "object").join(", ");
  return String(v);
}

/** Who the contacts' keys on a page are (`contactNames`), with what to say where a person may not be shown. */
export type People = { names: Map<string, { key: string; name: string | null; hidden: "erased" | "restricted" | null }>; erased: string; restricted: string };

/** A contact's key as its name, or what to say instead; null where the value is no known contact's key. */
export function personOf(v: unknown, people?: People): { key: string; text: string; link: boolean } | null {
  const p = typeof v === "string" ? people?.names.get(v) : undefined;
  if (!p || !people) return null;
  return { key: p.key, text: p.name ?? (p.hidden === "erased" ? people.erased : people.restricted), link: !p.hidden };
}

/**
 * One value as a founder reads it: a fixed value by its meaning (status "spent" is "paid"), an expense's
 * category by the name of its budget, a contact's key by the person's name, anything else as it is.
 */
export function shown(field: string, v: unknown, locale: Locale, categories: Map<string, string>, people?: People): string {
  if (field === "category" && typeof v === "string") return categories.get(v) ?? v;
  const person = personOf(v, people);
  if (person) return person.text;
  if (Array.isArray(v) && people && v.some((e) => personOf(e, people))) return v.map((e) => personOf(e, people)?.text ?? plain(e)).join(", ");
  return valueLabel(field, v, locale) ?? plain(v);
}

/**
 * The order in which a contract names its fields. Postgres does not keep the order of a stored schema, so for
 * contracts from the library the library's order is used; an own contract's fields come as the database has them.
 */
export function fieldOrder(name: string, schema: unknown): string[] {
  const own = (s: unknown) => Object.keys((s as { properties?: object } | null)?.properties ?? {});
  const library = own(CONTRACT_TEMPLATES.find((t) => t.name === name)?.schema);
  const stored = own(schema);
  return [...library.filter((k) => stored.includes(k)), ...stored.filter((k) => !library.includes(k))];
}

/** Sorts an object's fields the way its contract names them; fields the contract does not know come last. */
export function inOrder<T>(entries: [string, T][], order: string[]) {
  const at = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...entries].sort((a, b) => at(a[0]) - at(b[0]));
}
