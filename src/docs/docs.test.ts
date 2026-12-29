import { readdirSync, readFileSync, statSync } from "node:fs";
import { expect, test } from "vitest";
import { APPS } from "@/core/apps";
import { toolCatalog } from "@/core/mcp";
import { LOCALES } from "@/i18n/locales";
import { TOOLS_DE } from "./tools-de";
import { DOC_GROUPS, DOC_PAGES, docFor, docIndex, docKeyFor, docMarkdown } from "./index";

test("Every page of the navigation and every app has a documentation page", () => {
  const sidebar = readFileSync("src/components/Sidebar.tsx", "utf8");
  const nav = [...sidebar.matchAll(/\{ href: "(\/[a-z]+)", key:/g)].map((m) => m[1]);
  expect(nav.length).toBeGreaterThan(10);
  for (const href of [...nav, ...APPS.map((a) => a.href)]) expect(docKeyFor(href), href).not.toBeNull();
  expect(docKeyFor("/books/doc")).toBe("archive");
  expect(docKeyFor("/settings")).toBe("settings");
  expect(docKeyFor("/profile")).toBeNull();
  expect(new Set(DOC_PAGES.map((p) => p.key)).size).toBe(DOC_PAGES.length);
});

test("Every documentation page is complete in both languages, with its facts filled in and its tools existing", async () => {
  const names = (await toolCatalog()).map((tool) => tool.name);
  // Every tool is explained in German, and no explanation is left behind for a tool that is gone.
  expect(Object.keys(TOOLS_DE).sort()).toEqual([...names].sort());
  for (const page of DOC_PAGES) {
    expect(DOC_GROUPS.some((g) => g.key === page.group), page.key).toBe(true);
    // A tool or prefix a page names must exist, or the page promises something the agent does not have.
    for (const want of page.tools ?? []) expect(names.some((n) => (want.endsWith("_") ? n.startsWith(want) : n === want)), `${page.key}: ${want}`).toBe(true);
    const views = await Promise.all(LOCALES.map((locale) => docFor(page.key, locale)));
    for (const doc of views) {
      const text = docMarkdown(doc!);
      expect(text, page.key).not.toMatch(/\{\w+\}/);
      expect(doc!.title && doc!.lead, page.key).toBeTruthy();
      expect(doc!.short.length, page.key).toBeGreaterThan(0);
      for (const s of [...doc!.short, ...doc!.detail]) expect(s.title && s.text.length + s.steps.length + s.bullets.length, `${page.key}: ${s.title}`).toBeTruthy();
    }
    // Same structure in every language: a section added in one must be added in the other.
    const shape = (d: (typeof views)[number]) => [...d!.short, ...d!.detail].map((s) => [s.text.length, s.steps.length, s.bullets.length]);
    expect(shape(views[0])).toEqual(shape(views[1]));
    // An area page says what the platform enforces and where its limits are.
    if (page.path) expect(page.detail.length, page.key).toBeGreaterThanOrEqual(3);
  }
  expect(docIndex("de").flatMap((g) => g.pages).length).toBe(DOC_PAGES.length);
  expect(await docFor("nope", "en")).toBeNull();
});

test("The public library shows every skill with its steps in both languages", async () => {
  const { SKILL_TEMPLATES } = await import("@/core/skill-templates");
  const { libraryIndex, skillMarkdown, skillView } = await import("./library");
  const { inPack, PUBLIC_PACK, SIMPLE_STEPS } = await import("@/core/packs");
  for (const locale of LOCALES) {
    const index = libraryIndex(locale);
    // The public library is the collection on offer to everyone, never commerce.
    expect(PUBLIC_PACK).not.toBe("commerce");
    expect(index.areas.flatMap((a) => a.skills).length).toBe(inPack(SKILL_TEMPLATES, PUBLIC_PACK).length);
    expect(index.rules.length).toBeGreaterThan(0);
    // It also says how the co-founder begins (the Desk's steps, each with its text) and names the craft that comes written.
    expect(index.first.map((st) => st.key)).toEqual(SIMPLE_STEPS);
    expect(index.first.every((st) => st.text)).toBe(true);
    expect(index.craft.map((c) => c.key)).toContain("how_growth");
    expect(index.craft.some((c) => c.key === "how_commerce" || c.key === "craft_returns")).toBe(false);
    expect(index.contracts.every((c) => c.fields.length > 0)).toBe(true);
    expect(skillView("handle_return", locale)).toBeNull(); // a commerce skill has no public page
    for (const s of inPack(SKILL_TEMPLATES, PUBLIC_PACK)) {
      const v = skillView(s.key, locale)!;
      expect(v.steps.length, s.key).toBeGreaterThan(1);
      expect(skillMarkdown(v, locale)).toContain(v.name);
    }
  }
  expect(skillView("nope", "en")).toBeNull();
});

test("Only public pages have a language in their address", async () => {
  const { proxy } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  const go = (path: string) => proxy(new NextRequest(`http://x.test${path}`));
  for (const path of ["/de", "/de/pricing", "/de/coaches", "/en/docs", "/de/docs/rules", "/de/docs/rules/md", "/en/library/handle_return", "/de/imprint"]) {
    const res = go(path);
    expect(res.headers.get("x-middleware-rewrite"), path).toBe(`http://x.test${path.slice(3) || "/"}`);
    expect(res.headers.get("x-middleware-request-x-lang"), path).toBe(path.slice(1, 3));
  }
  // The app follows the person's own choice: its pages are sent to their one address.
  for (const path of ["/de/desk", "/en/api/mcp", "/de/settings"]) expect(go(path).headers.get("location"), path).toBe(`http://x.test${path.slice(3)}`);
});

test("With a public host set, pages for humans move there and interfaces stay where they are", async () => {
  const { proxy, config } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  const matched = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
  for (const path of ["/", "/de", "/desk", "/login", "/oauth/authorize", "/de/docs/rules"]) expect(matched(path), path).toBe(true);
  for (const path of ["/api/mcp", "/api/in/abc/order", "/.well-known/oauth-authorization-server", "/llms.txt", "/sitemap.xml", "/founder.webp", "/_next/static/x.js"]) expect(matched(path), path).toBe(false);
  process.env.PUBLIC_HOST = "cofounder.example";
  try {
    const at = (host: string, path: string) => proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
    expect(at("old.up.railway.app", "/de/docs/rules?x=1").headers.get("location")).toBe("https://cofounder.example/de/docs/rules?x=1");
    expect(at("old.up.railway.app", "/desk").status).toBe(308);
    expect(at("cofounder.example", "/desk").headers.get("location")).toBeNull();
    expect(at("cofounder.example", "/de/docs").headers.get("x-middleware-rewrite")).toBe("https://cofounder.example/docs");
  } finally {
    delete process.env.PUBLIC_HOST;
  }
});

test("Nothing that changes a company can be reached from the demo", () => {
  // Server actions: every exported one asks for a session that refuses the demo, or is one of the few that
  // concern the person's own account (or read only).
  // A coach's own companies are theirs to prepare (rule 41): coachOf decides inside, on their own session.
  const own = ["search", "ruleTrial", "budgetEntries", "decidedMore", "decisionOpen", "toolSearch", "setLanguage", "setTheme", "closeStart", "logout", "playground", "coachClient", "coachEnter", "coachClientDrop",
    // Opening a further company and switching between one's own (rule 43): companyHeld decides inside.
    "companyNew", "companyEnter",
    // Feedback goes to the operator and is kept with the person's own company, never the demo.
    "sendFeedback"];
  const actions = readFileSync("src/app/(app)/actions.ts", "utf8").split(/\n(?=export async function )/).slice(1);
  const open = actions.filter((a) => !/ctxOf\(|requireChange\(|requireSparring\(/.test(a)).map((a) => /^export async function (\w+)/.exec(a)![1]);
  expect(open.sort()).toEqual(own.sort());
  expect(readFileSync("src/app/oauth/authorize/actions.ts", "utf8")).toMatch(/requireActive\(/);
  // Route handlers: none takes the plain session, which would hand out the demo company; the five that only
  // serve a file, its preview (a copy made again from the original whenever it is missing), a document, a
  // mail attachment for reading or the live ticker's new lines are the exceptions.
  const routes: string[] = [];
  const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = `${dir}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (f === "route.ts") routes.push(p); } };
  walk("src/app/api");
  const plain = routes.filter((r) => /requireWorkspace\(/.test(readFileSync(r, "utf8")));
  expect(plain.sort()).toEqual(["src/app/api/documents/[id]/route.ts", "src/app/api/files/[id]/route.ts", "src/app/api/files/[id]/thumb/route.ts", "src/app/api/live/route.ts", "src/app/api/mail/attachment/route.ts"]);
  // The phone app's door signs in by token and has no plain session: every handler there that changes something
  // says so (`write: true`), which refuses it while the person only looks at the demo.
  for (const r of routes.filter((r) => r.startsWith("src/app/api/app/"))) {
    const src = readFileSync(r, "utf8");
    expect(src, r).not.toMatch(/requireWorkspace\(|requireActive\(|requireChange\(/);
    for (const m of src.matchAll(/export const (POST|DELETE|PUT|PATCH) = appRoute[\s\S]*?\n\}, (\{[^}]*\})\);/g)) expect(m[2], `${r} ${m[1]}`).toContain("write: true");
    expect(src.match(/export const (POST|DELETE|PUT|PATCH) =/g)?.length ?? 0, r).toBe([...src.matchAll(/write: true/g)].length);
  }
});

test("With a site code set, pages for humans ask for it once; interfaces and the consent page never do", async () => {
  const { proxy, config } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  const matched = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
  const get = (path: string, cookie?: string) => proxy(new NextRequest(`https://cofounder.example${path}`, { headers: { host: "cofounder.example", "accept-language": "de", ...(cookie ? { cookie } : {}) } }));
  // Without a code nothing changes.
  expect(get("/").status).toBe(200);
  process.env.SITE_PIN = "4711";
  try {
    for (const path of ["/", "/de", "/desk", "/login", "/de/docs/rules", "/pricing"]) expect(get(path).status, path).toBe(401);
    const closed = get("/de");
    expect(await closed.text()).toContain("noch nicht öffentlich");
    expect(closed.headers.get("x-robots-tag")).toContain("noindex");
    // A wrong code stays out and is told so; the right one is remembered and the code leaves the address.
    expect(await get("/?pin=0000").text()).toContain("stimmt nicht");
    const opened = get("/de/pricing?pin=4711&x=1");
    expect(opened.status).toBe(307);
    expect(opened.headers.get("location")).toBe("https://cofounder.example/de/pricing?x=1");
    expect(opened.headers.get("set-cookie")).toMatch(/^pin=4711;.*HttpOnly/i);
    expect(get("/desk", "pin=4711").status).toBe(200);
    expect(get("/desk", "pin=1234").status).toBe(401);
    // What an AI or a sender calls is never behind the curtain, nor is the page it sends its human to.
    for (const path of ["/api/mcp", "/api/mcp/support", "/api/in/abc", "/api/oauth/token", "/.well-known/oauth-authorization-server", "/__/auth/handler", "/llms.txt"]) expect(matched(path), path).toBe(false);
    expect(get("/oauth/authorize?client_id=x").status).toBe(200);
  } finally {
    delete process.env.SITE_PIN;
  }
});
