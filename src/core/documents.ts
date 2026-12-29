/**
 * Documents are what the co-founder and the human make while working: a text (markdown) or a table (columns
 * and rows), written, changed and used again. Not knowledge (what is true about the company), not a file (bytes
 * that arrive finished). This module holds what needs no database: the limits, how an edit is applied, and the
 * ways a document leaves as a file (markdown, CSV, an Excel workbook).
 */
import { strToU8, zipSync } from "fflate";

export const DOCUMENT_KINDS = ["text", "table"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type Cell = string | number | boolean | null;
export type Table = { columns: string[]; rows: Cell[][] };

/**
 * How large a document may grow. Every change is journalled with the state before it in full, so a document's
 * size is paid for on every save: these ceilings keep a busy table from swelling the journal.
 */
export const DOCUMENT = {
  textChars: 200_000,
  columns: 50,
  rows: 5_000,
  cellChars: 5_000,
  tableChars: 500_000,
  titleChars: 200,
  /** Rows `document_read` hands over at once when no range is asked for. */
  readRows: 500,
  /** How many things a document hangs on. */
  refs: 20,
};

export class DocumentError extends Error {}

/** Replaces text in place: each `find` must occur exactly once, so an edit never lands in the wrong spot. */
export function applyTextEdits(text: string, edits: { find: string; with: string }[]) {
  let out = text;
  for (const e of edits) {
    if (!e.find) throw new DocumentError("An edit needs the text to find.");
    const at = out.indexOf(e.find);
    if (at < 0) throw new DocumentError(`Not found in the document: "${e.find.slice(0, 80)}". Read it again with document_read; it may have changed.`);
    if (out.indexOf(e.find, at + 1) >= 0) throw new DocumentError(`Found more than once: "${e.find.slice(0, 80)}". Give more of the surrounding text so it is found once.`);
    out = out.slice(0, at) + e.with + out.slice(at + e.find.length);
  }
  return out;
}

const cell = (v: unknown): Cell => (v === undefined || v === null || v === "" ? null : typeof v === "number" ? (Number.isFinite(v) ? v : null) : typeof v === "boolean" ? v : String(v));

/** A row given as a list of cells (in the order of the columns) or as an object by column name. */
export function rowOf(columns: string[], given: unknown): Cell[] {
  if (Array.isArray(given)) {
    if (given.length > columns.length) throw new DocumentError(`A row has ${given.length} cells, the table ${columns.length} columns.`);
    return columns.map((_, i) => cell(given[i]));
  }
  if (given && typeof given === "object") {
    const o = given as Record<string, unknown>;
    const unknown = Object.keys(o).filter((k) => !columns.includes(k));
    if (unknown.length) throw new DocumentError(`No such column: ${unknown.join(", ")}. The columns are: ${columns.join(", ")}.`);
    return columns.map((c) => cell(o[c]));
  }
  throw new DocumentError("A row is a list of cells or an object by column name.");
}

/** Checks a table against the limits and returns it clean. */
export function checkTable(t: { columns: string[]; rows: unknown[] }): Table {
  const columns = t.columns.map((c) => String(c).trim());
  if (columns.length === 0) throw new DocumentError("A table needs at least one column.");
  if (columns.length > DOCUMENT.columns) throw new DocumentError(`A table has at most ${DOCUMENT.columns} columns.`);
  if (columns.some((c) => !c)) throw new DocumentError("Every column needs a name.");
  if (new Set(columns).size !== columns.length) throw new DocumentError("Column names must be different from each other.");
  if (t.rows.length > DOCUMENT.rows) throw new DocumentError(`A table has at most ${DOCUMENT.rows.toLocaleString("en")} rows.`);
  const rows = t.rows.map((r) => rowOf(columns, r));
  if (rows.some((r) => r.some((c) => typeof c === "string" && c.length > DOCUMENT.cellChars))) throw new DocumentError(`A cell holds at most ${DOCUMENT.cellChars.toLocaleString("en")} characters.`);
  if (JSON.stringify(rows).length > DOCUMENT.tableChars) throw new DocumentError(`A table holds at most ${DOCUMENT.tableChars.toLocaleString("en")} characters in all. Split it into several documents.`);
  return { columns, rows };
}

export function checkText(text: string) {
  if (text.length > DOCUMENT.textChars) throw new DocumentError(`A text document holds at most ${DOCUMENT.textChars.toLocaleString("en")} characters.`);
  return text;
}

export type TableEdit = {
  columns?: string[];
  rows?: unknown[];
  appendRows?: unknown[];
  setCells?: { row: number; column: string; value: unknown }[];
  removeRows?: number[];
};

/**
 * Applies a change to a table, in this order: a whole new table (columns and/or rows), cells set, rows
 * removed, rows appended. Rows are counted from 0 as `document_read` shows them, before any are removed.
 */
export function applyTableEdit(t: Table, e: TableEdit): Table {
  let columns = t.columns;
  let rows: Cell[][] = t.rows;
  if (e.columns) {
    // New columns keep the cells of the columns that keep their name; renaming is done by replacing the rows too.
    const next = e.columns.map((c) => String(c).trim());
    rows = rows.map((r) => next.map((c) => (columns.indexOf(c) >= 0 ? r[columns.indexOf(c)] : null)));
    columns = next;
  }
  if (e.rows) rows = e.rows.map((r) => rowOf(columns, r));
  if (e.setCells?.length) {
    rows = rows.map((r) => [...r]);
    for (const c of e.setCells) {
      const col = columns.indexOf(c.column);
      if (col < 0) throw new DocumentError(`No such column: ${c.column}. The columns are: ${columns.join(", ")}.`);
      if (!Number.isInteger(c.row) || c.row < 0 || c.row >= rows.length) throw new DocumentError(`Row ${c.row} does not exist; the table has ${rows.length} rows, counted from 0.`);
      rows[c.row][col] = cell(c.value);
    }
  }
  if (e.removeRows?.length) {
    const gone = new Set(e.removeRows);
    for (const i of gone) if (!Number.isInteger(i) || i < 0 || i >= rows.length) throw new DocumentError(`Row ${i} does not exist; the table has ${rows.length} rows, counted from 0.`);
    rows = rows.filter((_, i) => !gone.has(i));
  }
  if (e.appendRows?.length) rows = [...rows, ...e.appendRows.map((r) => rowOf(columns, r))];
  return checkTable({ columns, rows });
}

/** Reads CSV (comma or semicolon, quotes as in RFC 4180). The first line names the columns. */
export function parseCsv(input: string): Table {
  const text = input.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("\t") && !first.includes(",") ? "\t" : ",";
  const lines: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === sep) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); lines.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); lines.push(row); }
  const filled = lines.filter((l) => l.some((c) => c.trim() !== ""));
  if (filled.length === 0) throw new DocumentError("The table is empty: the first line names the columns.");
  const [head, ...body] = filled;
  // A plain number becomes a number, so a spreadsheet can count with it; "4,99" and "007" stay text, because they are ambiguous.
  const value = (v: string | undefined) => (v !== undefined && /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : (v ?? null));
  return checkTable({ columns: head.map((c) => c.trim()), rows: body.map((r) => head.map((_, i) => value(r[i]))) });
}

/** A table as CSV with a comma, every field quoted where it must be. */
export function toCsv(t: Table) {
  const q = (v: Cell) => {
    const s = v === null ? "" : String(v);
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [t.columns, ...t.rows].map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const colName = (i: number) => { let n = i + 1, s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** A table as an Excel workbook (one sheet, the header row bold), built by hand: a zip of a few XML files. */
export function toXlsx(t: Table, sheetName = "Sheet1"): Uint8Array {
  const cellXml = (v: Cell, ref: string, bold = false) => {
    if (v === null) return "";
    if (typeof v === "number") return `<c r="${ref}"${bold ? ' s="1"' : ""}><v>${v}</v></c>`;
    if (typeof v === "boolean") return `<c r="${ref}" t="b"${bold ? ' s="1"' : ""}><v>${v ? 1 : 0}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${bold ? ' s="1"' : ""}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const rows = [t.columns as Cell[], ...t.rows].map((r, y) => `<row r="${y + 1}">${r.map((v, x) => cellXml(v, `${colName(x)}${y + 1}`, y === 0)).join("")}</row>`).join("");
  const sheet = xml(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim() || "Sheet1");
  return zipSync({
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    "xl/styles.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font/><font><b/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'),
    "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`),
  });
}

/** A file name for a document's download, from its title. */
export const downloadName = (title: string, ext: string) => `${title.replace(/[\\/:*?"<>|\u0000-\u001F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "document"}.${ext}`;
