/**
 * What an agent mirrors begins with where it lives ("Lives in: <AI> · <kind> <name> · <link>", rule 14), so both
 * sides can be matched. That line is for the agent and the check; a page shows the text without it.
 */
export function withoutLivesIn(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").trim().split("\n");
  const origin = (l: string) => /^\s*(lives in|lebt in):/i.test(l);
  // A one-line description may carry it in front of the rest ("Lives in: … (Grok bot, id 7). Does growth.").
  if (lines.length === 1) return origin(lines[0]) ? lines[0].replace(/^\s*(lives in|lebt in):.*?(\)\.?|\.)(\s+|$)/i, "").replace(/^\s*(lives in|lebt in):.*$/i, "").trim() : lines[0];
  while (lines.length && (!lines[0].trim() || origin(lines[0]))) lines.shift();
  return lines.join("\n").trim();
}

/** A long text cut at a word for a first look, with whether anything was cut. */
export function textStart(text: string, chars: number) {
  if (text.length <= chars) return { start: text, cut: false };
  const at = text.lastIndexOf(" ", chars);
  return { start: `${text.slice(0, at > chars / 2 ? at : chars).trimEnd()} …`, cut: true };
}

/** The beginning of a markdown text as a line of plain words, for a list's preview: marks, links and the origin line left off. */
export function plainStart(text: string) {
  return withoutLivesIn(text)
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|\*|_|`|~~)(?=\S)([^\n]*?\S)\1/g, "$2")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
