import { expect, test } from "vitest";
import { diffParts, lineDiff, TEXT_DIFF } from "./text-diff";

test("A line diff shows what was added and removed, and keeps only a little of what stayed", () => {
  const before = ["1. a", "2. b", "3. c", "4. d", "5. e", "6. f", "7. g", "8. h"].join("\n");
  const after = ["1. a", "2. b", "3. C", "4. d", "5. e", "6. f", "7. g", "8. h", "9. i"].join("\n");
  const lines = lineDiff(before, after);
  expect(lines.filter((l) => l.op === "del")).toEqual([{ op: "del", text: "3. c" }]);
  expect(lines.filter((l) => l.op === "add")).toEqual([{ op: "add", text: "3. C" }, { op: "add", text: "9. i" }]);
  const parts = diffParts(lines, 1);
  expect(parts).toEqual([
    { skip: 1 },
    { lines: [{ op: "same", text: "2. b" }, { op: "del", text: "3. c" }, { op: "add", text: "3. C" }, { op: "same", text: "4. d" }] },
    { skip: 3 },
    { lines: [{ op: "same", text: "8. h" }, { op: "add", text: "9. i" }] },
  ]);
  expect(lineDiff("same", "same")).toEqual([{ op: "same", text: "same" }]);
  // A form sends \r\n; that alone changes no line.
  expect(lineDiff("1. a\n2. b", "1. a\r\n2. b").every((l) => l.op === "same")).toBe(true);
});

test("A text too long to compare line by line is shown whole before and after", () => {
  const n = Math.ceil(Math.sqrt(TEXT_DIFF.cells)) + 1;
  const a = Array.from({ length: n }, (_, i) => `a${i}`).join("\n");
  const b = Array.from({ length: n }, (_, i) => `b${i}`).join("\n");
  const lines = lineDiff(a, b);
  expect(lines.filter((l) => l.op === "del")).toHaveLength(n);
  expect(lines.filter((l) => l.op === "add")).toHaveLength(n);
});
