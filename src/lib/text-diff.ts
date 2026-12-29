/**
 * A line diff of two texts, for showing what changed in a skill, an entry or a document between two versions.
 * The longest common subsequence of lines, kept small: beyond `TEXT_DIFF.cells` it does not compare line by line
 * and shows the whole text before and after instead, so a very long text never costs the page.
 */
export const TEXT_DIFF = { cells: 1_000_000, context: 2 };

export type DiffLine = { op: "same" | "add" | "del"; text: string };
/** A run of lines to show; `skip` stands for unchanged lines left out between two runs. */
export type DiffPart = { lines: DiffLine[] } | { skip: number };

export function lineDiff(before: string, after: string): DiffLine[] {
  // A text sent from a form comes with \r\n: line endings are not a change.
  const a = before.replace(/\r\n?/g, "\n").split("\n");
  const b = after.replace(/\r\n?/g, "\n").split("\n");
  // Common start and end first: most edits touch a few places, and what is left to compare is small.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  const head = a.slice(0, start).map((text) => ({ op: "same" as const, text }));
  const tail = a.slice(a.length - end).map((text) => ({ op: "same" as const, text }));
  if (x.length * y.length > TEXT_DIFF.cells) return [...head, ...x.map((text) => ({ op: "del" as const, text })), ...y.map((text) => ({ op: "add" as const, text })), ...tail];
  // lcs[i][j]: the length of the longest common run of x[i..] and y[j..].
  const lcs = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const mid: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      mid.push({ op: "same", text: x[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) mid.push({ op: "del", text: x[i++] });
    else mid.push({ op: "add", text: y[j++] });
  }
  while (i < x.length) mid.push({ op: "del", text: x[i++] });
  while (j < y.length) mid.push({ op: "add", text: y[j++] });
  return [...head, ...mid, ...tail];
}

/** The changed lines with a little context around them; long unchanged stretches become one `skip`. */
export function diffParts(lines: DiffLine[], context = TEXT_DIFF.context): DiffPart[] {
  const near = lines.map(() => false);
  lines.forEach((l, k) => {
    if (l.op === "same") return;
    for (let d = Math.max(0, k - context); d <= Math.min(lines.length - 1, k + context); d++) near[d] = true;
  });
  const parts: DiffPart[] = [];
  let run: DiffLine[] = [];
  let skipped = 0;
  lines.forEach((l, k) => {
    if (near[k]) {
      if (skipped) parts.push({ skip: skipped });
      skipped = 0;
      run.push(l);
    } else {
      if (run.length) parts.push({ lines: run });
      run = [];
      skipped++;
    }
  });
  if (run.length) parts.push({ lines: run });
  if (skipped) parts.push({ skip: skipped });
  return parts;
}
