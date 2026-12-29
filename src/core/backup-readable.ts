// Readable copies in a backup: beside backup.json (which only this office reads back), the company's documents,
// knowledge entries and objects as plain files any computer opens, so a small company has its lists without us.
// `backupRestore` ignores them: they are copies, never read back.

import { CONTRACT_TEMPLATES } from "./contract-templates";
import { toCsv, type Table } from "./documents";
import { messages } from "./messages";
import type { Locale } from "@/i18n/locales";

/** The folder in the archive the readable copies stand in. */
export const READABLE = "readable/";

type Row = Record<string, unknown>;

/** A file name that works on every computer: letters, digits and dashes, short, with the id's start to keep it unique. */
const fileName = (title: string, id: string) => {
  const base = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "untitled";
  return `${base}-${id.slice(0, 8)}`;
};

/**
 * A cell as a spreadsheet should read it: numbers and true/false as they are, a list or an object as JSON, and a
 * text that a spreadsheet would take for a formula (=, +, -, @ at its start) with a ' before it, since what is in
 * an object may have come from outside.
 */
function cell(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/**
 * One contract's objects as a table: the key first, then the fields in the library's order (the database keeps no
 * order of its own), then any others alphabetically, so the same company gives the same columns every time.
 */
export function recordsTable(contract: string, rows: { key: string; data: unknown }[]): Table {
  const seen = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r.data && typeof r.data === "object" && !Array.isArray(r.data) ? (r.data as Row) : {})) seen.add(k);
  const library = Object.keys((CONTRACT_TEMPLATES.find((c) => c.name === contract)?.schema as { properties?: object } | undefined)?.properties ?? {});
  const columns = [...library.filter((k) => seen.has(k)), ...[...seen].filter((k) => !library.includes(k)).sort()];
  return {
    columns: ["key", ...columns],
    rows: rows.map((r) => {
      const d = r.data && typeof r.data === "object" && !Array.isArray(r.data) ? (r.data as Row) : {};
      return [cell(r.key), ...columns.map((c) => cell(d[c]))];
    }),
  };
}

/** The places that keep things of the company's that are not in a backup: mirrored pieces not moved into the office. */
export function placesElsewhere(mirrors: { livesIn: string; state: string }[]) {
  const by = new Map<string, number>();
  for (const m of mirrors) if (m.state !== "moved" && m.state !== "gone_there") by.set(m.livesIn, (by.get(m.livesIn) ?? 0) + 1);
  return [...by].map(([place, pieces]) => ({ place, pieces })).sort((a, b) => b.pieces - a.pieces || a.place.localeCompare(b.place));
}

/** Every readable copy of a backup, with a short note on top that says what they are and what is not in them. */
export function readableCopies(backup: { exportedAt: string; workspace: { name: string; locale?: unknown }; leftOut: string[]; tables: Record<string, Row[]> }): { name: string; text: string }[] {
  const m = messages(backup.workspace.locale as Locale | undefined);
  const out: { name: string; text: string }[] = [];
  for (const d of (backup.tables.documents ?? []) as { id: string; title: string; kind: string; body: string; table: Table | null }[]) {
    if (d.kind === "table") out.push({ name: `${READABLE}documents/${fileName(d.title, d.id)}.csv`, text: toCsv({ columns: (d.table?.columns ?? []).map((c) => String(cell(c) ?? "")), rows: (d.table?.rows ?? []).map((r) => r.map(cell)) }) });
    else out.push({ name: `${READABLE}documents/${fileName(d.title, d.id)}.md`, text: `# ${d.title}\n\n${d.body}\n` });
  }
  for (const d of (backup.tables.docs ?? []) as { id: string; title: string; body: string }[]) out.push({ name: `${READABLE}knowledge/${fileName(d.title, d.id)}.md`, text: `# ${d.title}\n\n${d.body}\n` });
  const byContract = new Map<string, { key: string; data: unknown }[]>();
  for (const r of (backup.tables.records ?? []) as { contract: string; key: string; data: unknown }[]) byContract.set(r.contract, [...(byContract.get(r.contract) ?? []), r]);
  for (const [contract, rows] of [...byContract].sort(([a], [b]) => a.localeCompare(b))) out.push({ name: `${READABLE}records/${contract.replace(/[^A-Za-z0-9_]/g, "_")}.csv`, text: toCsv(recordsTable(contract, rows.sort((a, b) => a.key.localeCompare(b.key)))) });
  const elsewhere = placesElsewhere((backup.tables.mirrors ?? []) as { livesIn: string; state: string }[]);
  out.unshift({ name: `${READABLE}${m.backupReadmeName}`, text: m.backupReadme(backup.workspace.name, backup.exportedAt.slice(0, 10), elsewhere) });
  return out;
}
