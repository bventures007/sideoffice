import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text }));

describe("Markdown", () => {
  it("renders what an agent writes on a desk item", () => {
    const out = html([
      "Damit wir messen können, fehlen noch diese **vier Zugänge**:",
      "",
      "1. **Firebase Analytics:**",
      "   - *Wofür im Konzept:* Grundlage aller KPIs (`visitors_per_week`, `tour_clicks_per_week`).",
      "2. **App Store Connect** (`ASC_API_KEY_P8`):",
      "   - *Wofür:* Store-Listing und store_status.json",
      "",
      "*Hinweis: niemals Passwörter in den Chat.*",
    ].join("\n"));
    expect(out).toContain("<strong class=\"font-semibold\">vier Zugänge</strong>");
    expect(out).toMatch(/<ol[^>]*list-decimal[^>]*><li><strong[^>]*>Firebase Analytics:<\/strong><div[^>]*><ul/);
    expect(out).toContain("<em>Wofür im Konzept:</em>");
    expect(out).toContain(">visitors_per_week</code>");
    expect(out).toContain("store_status.json");
    expect(out).toContain("<em>Hinweis: niemals Passwörter in den Chat.</em>");
    expect(out.match(/<li>/g)).toHaveLength(4);
    expect(out).not.toContain("**");
  });

  it("never lets the text become markup, and links only to the web or mail", () => {
    const out = html("<script>alert(1)</script> [x](javascript:alert(1)) [y](https://example.com)");
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("href=\"javascript");
    expect(out).toContain("href=\"https://example.com\"");
  });

  it("keeps headings, quotes, code and line breaks", () => {
    const out = html("## Plan\nerste Zeile\nzweite Zeile\n\n> zitiert\n\n```\na *b*\n```");
    expect(out).toContain("font-semibold\">Plan</p>");
    expect(out).toContain("erste Zeile<br/>zweite Zeile");
    expect(out).toContain("<blockquote");
    expect(out).toContain(">a *b*</pre>");
  });
});
