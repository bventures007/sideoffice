import { Fragment, type ReactNode } from "react";

/**
 * Markdown as an agent writes it in a desk item or a message: paragraphs, headings, lists (nested by
 * indentation), quotes, rules, code, bold, italic, inline code and links. Built as React elements, never as
 * HTML, so nothing in the text can inject markup; links open only for http(s) and mailto. What it does not
 * know stays as the text it is. Uses no colour tokens of its own, only the surrounding text colour and `line`.
 */
export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  return <div className={`flex min-w-0 flex-col gap-2 break-words leading-relaxed ${className}`}>{blocks(text.replace(/\r\n?/g, "\n").split("\n"), "b")}</div>;
}

type Line = { indent: number; text: string };
const LIST = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s*```/;

function indentOf(s: string) {
  return s.replace(/\t/g, "  ").match(/^ */)![0].length;
}

function blocks(lines: string[], key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = `${key}-${i}`;
    if (!line.trim()) { i++; continue; }
    if (FENCE.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push(<pre key={k} className="overflow-x-auto rounded-lg border border-line p-2 font-mono text-xs whitespace-pre">{code.join("\n")}</pre>);
      continue;
    }
    const h = line.match(HEADING);
    if (h) {
      out.push(<p key={k} className={h[1].length <= 2 ? "mt-1 font-semibold" : "mt-1 font-medium"}>{inline(h[2], k)}</p>);
      i++;
      continue;
    }
    if (RULE.test(line)) { out.push(<hr key={k} className="border-line" />); i++; continue; }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push(<blockquote key={k} className="border-l-2 border-line pl-3 opacity-80">{blocks(quote, k)}</blockquote>);
      continue;
    }
    if (LIST.test(line)) {
      const items: Line[] = [];
      // A list runs on through its items, the lines indented under them, and single blank lines between them.
      while (i < lines.length) {
        const l = lines[i];
        if (LIST.test(l) || (l.trim() && indentOf(l) > 0 && items.length)) { items.push({ indent: indentOf(l), text: l }); i++; continue; }
        if (!l.trim() && i + 1 < lines.length && (LIST.test(lines[i + 1]) || (lines[i + 1].trim() && indentOf(lines[i + 1]) > 0))) { i++; continue; }
        break;
      }
      out.push(list(items, k));
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !HEADING.test(lines[i]) && !RULE.test(lines[i]) && !/^\s*>/.test(lines[i]) && !LIST.test(lines[i])) para.push(lines[i++].trim());
    out.push(<p key={k}>{para.map((p, n) => <Fragment key={n}>{n > 0 && <br />}{inline(p, `${k}-${n}`)}</Fragment>)}</p>);
  }
  return out;
}

/** One list: its items at the smallest indentation, each with what is indented under it as a list or text of its own. */
function list(lines: Line[], key: string): ReactNode {
  const base = Math.min(...lines.filter((l) => LIST.test(l.text)).map((l) => l.indent));
  const ordered = /^\s*\d/.test(lines.find((l) => l.indent === base && LIST.test(l.text))?.text ?? "");
  const items: { head: string; rest: string[] }[] = [];
  for (const l of lines) {
    const m = l.text.match(LIST);
    if (m && l.indent <= base) items.push({ head: m[3], rest: [] });
    else if (items.length) items[items.length - 1].rest.push(l.text.slice(Math.min(l.indent, base + 2)));
    else items.push({ head: l.text.trim(), rest: [] });
  }
  const Tag = ordered ? "ol" : "ul";
  const start = ordered ? Number(lines[0].text.match(/\d+/)?.[0] ?? 1) : undefined;
  return (
    <Tag key={key} start={start !== 1 ? start : undefined} className={`flex flex-col gap-1 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>
      {items.map((it, n) => {
        const k = `${key}-${n}`;
        // Text indented under an item without a marker is part of the item; it is dedented so it reads as its own lines.
        const rest = it.rest.map((r) => r.replace(/^\s+/, (s) => (LIST.test(r) ? s : "")));
        return (
          <li key={k}>
            {inline(it.head, k)}
            {rest.length > 0 && <div className="mt-1 flex flex-col gap-1">{blocks(rest, k)}</div>}
          </li>
        );
      })}
    </Tag>
  );
}

const SAFE_URL = /^(https?:\/\/|mailto:)/i;
// Order matters: code first (nothing inside it is read), then links, bold, italic. A star or underscore inside a
// word (store_status, tour_clicks) is not emphasis.
const INLINE = /(`[^`]+`)|\[([^\]]+)\]\(([^)\s]+)\)|(\*\*|__)(.+?)\4|(?<![A-Za-z0-9_])(\*|_)([^*_\s](?:.*?[^*_\s])?)\6(?![A-Za-z0-9])|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

export function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of s.matchAll(INLINE)) {
    const at = m.index!;
    if (at > last) out.push(s.slice(last, at));
    const k = `${key}-i${n++}`;
    if (m[1]) out.push(<code key={k} className="rounded border border-line px-1 font-mono text-[0.85em]">{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(SAFE_URL.test(m[3]) ? <a key={k} href={m[3]} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">{inline(m[2], k)}</a> : m[0]);
    else if (m[4]) out.push(<strong key={k} className="font-semibold">{inline(m[5], k)}</strong>);
    else if (m[6]) out.push(<em key={k}>{inline(m[7], k)}</em>);
    else if (m[8]) out.push(<a key={k} href={m[8]} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 break-all">{m[8]}</a>);
    last = at + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
