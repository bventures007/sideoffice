import { strFromU8, unzipSync } from "fflate";
import { expect, test } from "vitest";
import { applyTextEdits, checkTable, DOCUMENT, downloadName, parseCsv, toCsv, toXlsx } from "./documents";

test("CSV goes out and comes back the same, quotes, commas and line breaks included", () => {
  const t = { columns: ["name", "note"], rows: [["A, B", 'says "hi"'], ["line\nbreak", null]] };
  expect(toCsv(t)).toBe('name,note\r\n"A, B","says ""hi"""\r\n"line\nbreak",\r\n');
  expect(parseCsv(toCsv(t))).toEqual({ columns: ["name", "note"], rows: [["A, B", 'says "hi"'], ["line\nbreak", null]] });
  // A spreadsheet in German writes a semicolon; a copied range is separated by tabs.
  expect(parseCsv("a;b\n1;4,99").rows).toEqual([[1, "4,99"]]);
  expect(parseCsv("a\tb\n007\t-2.5").rows).toEqual([["007", -2.5]]);
  expect(() => parseCsv("\n\n")).toThrow(/empty/);
});

test("An Excel workbook is a zip of a sheet with the header row bold and numbers as numbers", () => {
  const files = unzipSync(toXlsx({ columns: ["name", "price"], rows: [["Mill <A> & co", 49], [null, true]] }, "Price/list"));
  expect(Object.keys(files).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]);
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  expect(sheet).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">name</t></is></c>');
  expect(sheet).toContain("Mill &lt;A&gt; &amp; co");
  expect(sheet).toContain('<c r="B2"><v>49</v></c>');
  expect(sheet).toContain('<c r="B3" t="b"><v>1</v></c>');
  expect(strFromU8(files["xl/workbook.xml"])).toContain('name="Price list"');
});

test("Edits land exactly once, and the limits hold", () => {
  expect(applyTextEdits("a b c", [{ find: "b", with: "B" }])).toBe("a B c");
  expect(() => applyTextEdits("a a", [{ find: "a", with: "b" }])).toThrow(/more than once/);
  expect(() => checkTable({ columns: Array.from({ length: DOCUMENT.columns + 1 }, (_, i) => `c${i}`), rows: [] })).toThrow(/at most/);
  expect(() => checkTable({ columns: ["a"], rows: [["x", "y"]] })).toThrow(/2 cells/);
  expect(downloadName('Q4: "plan"/draft', "csv")).toBe("Q4 plan draft.csv");
});
