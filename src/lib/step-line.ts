/** One line of a pasted or dictated list as a step: a bullet or number in front is dropped, a day at the end (YYYY-MM-DD or DD.MM.YYYY) is the step's day. */
export function stepFromLine(raw: string): { title: string; due: string } | null {
  const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
  if (!line) return null;
  const iso = /\s(\d{4}-\d{2}-\d{2})$/.exec(line);
  const de = /\s(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(line);
  const hit = iso ?? de;
  const due = iso ? iso[1] : de ? `${de[3]}-${de[2].padStart(2, "0")}-${de[1].padStart(2, "0")}` : "";
  return { title: (hit ? line.slice(0, hit.index) : line).trim(), due };
}
