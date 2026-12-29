import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

const APP = path.join(process.cwd(), "src/app/(app)");
const files = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
const source = (f: string) => readFileSync(path.join(APP, f), "utf8");

// The first day and the waiting room have no sidebar and no pages yet: their one column stands in the middle.
const WITHOUT_FRAME = ["layout.tsx"];

test("No page of the app sets a width of its own or centres itself: the frame does (rule 28)", () => {
  const own = files.filter((f) => !WITHOUT_FRAME.includes(f)).flatMap((f) =>
    [...source(f).matchAll(/className=(?:"[^"]*"|\{`[^`]*`\})/g)].map((m) => m[0]).filter((c) => /\bmx-auto\b/.test(c) && /\bmax-w-/.test(c)).map((c) => `${f}: ${c}`));
  expect(own).toEqual([]);
});

test("Every page of the app that shows something stands in the frame", () => {
  // A page that only leads on elsewhere shows nothing; the desk's own parts hold its frame.
  const bare = files.filter((f) => path.basename(f) === "page.tsx").filter((f) => /<[a-z]+[ >]/.test(source(f)) && !/<(Page|Frame)[ >\n]/.test(source(f)));
  expect(bare).toEqual([]);
});
