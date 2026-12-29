import { LegalPage } from "./LegalPage";
import { inline, Markdown } from "./Markdown";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";

/** A row of a markdown table as its cells. */
const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/** A legal text written in markdown as a public page: its first heading is the page's title, the others are headings of the page, tables scroll on a phone. */
export async function LegalText({ text, path }: { text: string; path: string }) {
  const locale = await getLocale();
  const [first, ...lines] = text.trim().split("\n");
  const parts: { kind: "h2" | "h3" | "table" | "text"; lines: string[] }[] = [];
  for (const line of lines) {
    if (/^-{3,}$/.test(line)) continue;
    const h = /^(#{2,3}) (.*)$/.exec(line);
    if (h) { parts.push({ kind: h[1].length === 2 ? "h2" : "h3", lines: [h[2]] }); continue; }
    const kind = line.startsWith("|") ? "table" : "text";
    const last = parts.at(-1);
    if (last?.kind === kind) last.lines.push(line);
    else parts.push({ kind, lines: [line] });
  }
  return (
    <LegalPage title={first.replace(/^# /, "")} locale={locale} back={legal(locale).back} path={path}>
      {parts.map((p, i) => {
        if (p.kind === "h2") return <h2 key={i}>{inline(p.lines[0], `h${i}`)}</h2>;
        if (p.kind === "h3") return <h3 key={i} className="mt-2 font-medium">{inline(p.lines[0], `h${i}`)}</h3>;
        if (p.kind === "text") return p.lines.some((l) => l.trim()) ? <Markdown key={i} text={p.lines.join("\n")} className="!gap-4" /> : null;
        const [head, , ...rows] = p.lines.map(cells);
        return (
          <div key={i} className="overflow-x-auto xl:w-[66rem]" tabIndex={0}>
            <table className="w-full min-w-[52rem] border-collapse text-left text-sm">
              <thead><tr>{head.map((c, n) => <th key={n} scope="col" className="border-b border-current/30 py-2 pr-4 align-bottom font-medium">{inline(c, `t${i}-${n}`)}</th>)}</tr></thead>
              <tbody>{rows.map((r, y) => <tr key={y}>{r.map((c, n) => <td key={n} className="border-b border-current/15 py-3 pr-4 align-top">{inline(c, `t${i}-${y}-${n}`)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
    </LegalPage>
  );
}
