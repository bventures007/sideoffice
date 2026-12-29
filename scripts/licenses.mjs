/**
 * Lists what others wrote and SideOffice ships: every production dependency of the web app, the indirect ones included, with
 * its licence, and writes THIRD-PARTY-NOTICES.md with the licence texts. Identical texts stand there once.
 *   pnpm install && node scripts/licenses.mjs            # writes the file and prints what needs a look
 *   node scripts/licenses.mjs --check                    # writes nothing
 *   node scripts/licenses.mjs --modules <node_modules>   # reads the packages from another folder
 * What pnpm leaves out here because it is made for another system (sharp and Next.js in their builds for macOS, Windows, …) is
 * asked for at registry.npmjs.org. The phone app is listed from its lockfile alone, which names licences but holds no texts.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const args = process.argv.slice(2);
const modules = args.includes("--modules") ? path.resolve(args[args.indexOf("--modules") + 1]) : path.join(root, "node_modules");
const out = path.join(root, "THIRD-PARTY-NOTICES.md");

/** Needed only for the build, but part of what it writes: Tailwind's base styles stand in the finished CSS. */
const SHIPPED_BY_THE_BUILD = ["tailwindcss"];
/** Parts that are no package of ours: [name, version, licence, where, file with the text]. */
const PARTS = [["Geist and Geist Mono (fonts)", "", "OFL-1.1", `loaded by \`next/font/google\` while building${existsSync(path.join(root, "public/office/app")) ? ", and in `public/office/app/*.woff2`" : ""}`, "docs/licenses/OFL-Geist.txt"]];

/** Compatible with AGPL-3.0 without a second look. */
const FINE = new Set(["MIT", "MIT-0", "ISC", "0BSD", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "BlueOak-1.0.0", "CC0-1.0", "Unlicense", "Zlib", "Python-2.0", "PostgreSQL"]);
/** Compatible too, with something to keep to. Whatever is in neither list is reported as unclear. */
const WITH_CARE = {
  "OFL-1.1": "fonts: stay under their own licence, whose text goes with the files; not to be sold by themselves",
  "MPL-2.0": "changed files stay under MPL-2.0; whoever hands out a build says where their source is",
  "CC-BY-4.0": "data: name the author",
  "LGPL-3.0-or-later": "a library in binary form: whoever hands out a build (such as a finished image) adds the licence text and says where its source is, and it must stay replaceable",
};

/** "fine", "care" or "unclear" for an SPDX expression: one good side of an OR is enough, an AND needs all of them. */
function judge(licence) {
  const s = String(licence).trim().replace(/^\((.*)\)$/, "$1");
  if (/[()]/.test(s) || !s) return "unclear";
  const rank = ["fine", "care", "unclear"];
  const one = (id) => (FINE.has(id) ? 0 : id in WITH_CARE ? 1 : 2);
  return rank[Math.min(...s.split(/ OR /).map((side) => Math.max(...side.split(/ AND /).map((id) => one(id.trim())))))];
}

/** What the lockfile says is needed: the snapshots (`name@version(peers)`) reached from the production dependencies. */
function fromPnpmLock(text) {
  const bare = (s) => s.replace(/^'(.*)'$/, "$1");
  const direct = [];
  const snapshots = new Map();
  let section = "", block = "", name = "", deps = null, importer = "";
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) { section = line.replace(/:.*$/, ""); block = ""; continue; }
    const m = line.match(/^( +)('[^']+'|[^:\s]+):(?: (.*))?$/);
    if (!m) continue;
    const [depth, key, value] = [m[1].length, bare(m[2]), bare(m[3] ?? "")];
    if (section === "importers") {
      if (depth === 2) importer = key;
      else if (depth === 4) block = key;
      else if (depth === 6) name = key;
      else if (depth === 8 && key === "version" && importer === ".") {
        if (block === "dependencies" || block === "optionalDependencies" || SHIPPED_BY_THE_BUILD.includes(name)) direct.push([name, value]);
      }
    } else if (section === "snapshots") {
      if (depth === 2) { deps = []; snapshots.set(key, deps); block = ""; }
      else if (depth === 4) block = key;
      else if (depth === 6 && (block === "dependencies" || block === "optionalDependencies")) deps.push([key, value]);
    }
  }
  const found = new Map();
  // An alias names the package itself: `string-width-cjs: string-width@4.2.3`.
  const walk = ([dep, version]) => {
    const id = snapshots.has(`${dep}@${version}`) ? `${dep}@${version}` : version;
    if (!snapshots.has(id)) throw new Error(`Not in the lockfile: ${dep} ${version}`);
    if (found.has(id)) return;
    found.set(id, true);
    snapshots.get(id).forEach(walk);
  };
  direct.forEach(walk);
  return [...new Set([...found.keys()].map((id) => id.replace(/\(.*$/, "")))].sort();
}

/** Every package installed here by `name@version`. */
function installed() {
  const store = path.join(modules, ".pnpm");
  if (!existsSync(store)) throw new Error(`No packages in ${modules}. Run pnpm install first, or name a folder with --modules.`);
  const all = new Map();
  for (const dir of readdirSync(store)) {
    const base = path.join(store, dir, "node_modules");
    if (!existsSync(base)) continue;
    for (const n of readdirSync(base).flatMap((n) => (n.startsWith("@") ? readdirSync(path.join(base, n)).map((s) => `${n}/${s}`) : [n]))) {
      const file = path.join(base, n, "package.json");
      if (!existsSync(file)) continue;
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      all.set(`${pkg.name}@${pkg.version}`, { pkg, dir: realpathSync(path.join(base, n)) });
    }
  }
  return all;
}

const licenceOf = (pkg) => {
  const l = pkg.license ?? pkg.licenses;
  return (Array.isArray(l) ? l.map((x) => x.type ?? x).join(" OR ") : (l?.type ?? l)) || "";
};

const LICENCE_FILE = /^(licen[cs]e|copying|copyright|notice|third.?party)/i;
/** The licence files of a package, also of what it carries inside (Next.js brings many packages in `dist/compiled`). */
function texts(dir) {
  const found = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && LICENCE_FILE.test(f.name) && !/\.(c|m)?(j|t)sx?$|\.map$|\.json$/.test(f.name))
    .map((f) => path.join(f.parentPath, f.name))
    .filter((f) => !path.relative(dir, f).split(path.sep).includes("node_modules"))
    .sort();
  if (found.some((f) => path.dirname(f) === dir)) return found.map((f) => [path.relative(dir, f), readFileSync(f, "utf8")]);
  // Without a file of its own the README often says it.
  const readme = readdirSync(dir).find((f) => /^readme(\.|$)/i.test(f));
  const part = readme && readFileSync(path.join(dir, readme), "utf8").match(/^(#+)[^\n]*licen[cs][ei][^\n]*\n([\s\S]*?)(?=^#{1,2} |$(?![\s\S]))/im)?.[2].trim();
  return [...(part ? [[readme, part]] : []), ...found.map((f) => [path.relative(dir, f), readFileSync(f, "utf8")])];
}

/** The copyright lines at the top, which differ, and the rest, which is often word for word the same. */
function split(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const own = [];
  const rest = lines.filter((l, i) => {
    if (i > 14 || !/^\W*(copyright\b.*(\d{4}|\(c\)|©)|\(c\) |© )/i.test(l)) return true;
    own.push(l.replace(/^[\s*/#]+/, "").trim());
    return false;
  });
  const body = rest.join("\n").replace(/^\s*\n/, "").trimEnd();
  const key = body.replace(/^\W*(the )?(mit|isc|bsd)[^\n]{0,30}licen[cs]e[^\n]{0,8}\n/i, "").replace(/[\s*/#]+/g, " ").trim().toLowerCase();
  return { own, body, key };
}

async function atRegistry(id) {
  const at = id.lastIndexOf("@");
  try {
    const res = await fetch(`https://registry.npmjs.org/${id.slice(0, at).replace("/", "%2f")}/${id.slice(at + 1)}`, { signal: AbortSignal.timeout(20_000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

const here = installed();
const rows = await Promise.all(fromPnpmLock(readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8")).map(async (id) => {
  const at = id.lastIndexOf("@");
  const local = here.get(id);
  const pkg = local?.pkg ?? (await atRegistry(id));
  const author = pkg?.author?.name ?? (typeof pkg?.author === "string" ? pkg.author.replace(/\s*<.*$/, "") : "");
  return { id, name: id.slice(0, at), version: id.slice(at + 1), licence: pkg ? licenceOf(pkg) : "", author, local: Boolean(local), texts: local ? texts(local.dir) : [] };
}));

const groups = new Map();
const add = (who, file, text) => {
  const { own, body, key } = split(text);
  if (!key) return;
  if (!groups.has(key)) groups.set(key, { body, from: new Map() });
  const line = `${who}${LICENCE_FILE.test(file) && !file.includes(path.sep) ? "" : ` (${file})`}`;
  groups.get(key).from.set(line, own);
};
for (const r of rows) for (const [file, text] of r.texts) add(r.id, file, text);
for (const [name, , , , file] of PARTS) add(name, "LICENSE", readFileSync(path.join(root, file), "utf8"));

// The phone app may be missing: the public repository starts without it.
const lockfile = path.join(root, "mobile/package-lock.json");
const phone = Object.entries(existsSync(lockfile) ? JSON.parse(readFileSync(lockfile, "utf8")).packages : {}).filter(([k, p]) => k && !p.dev && !p.link)
  .map(([k, p]) => ({ id: `${p.name ?? k.split("node_modules/").pop()}@${p.version}`, licence: p.license ?? "" }));

const look = (list) => list.filter((r) => judge(r.licence) !== "fine").map((r) => `- ${r.id}: ${r.licence || "no licence named"} (${judge(r.licence) === "care" ? "compatible, with care" : "UNCLEAR"})`);
const bare = rows.filter((r) => r.local && !r.texts.length);
const elsewhere = rows.filter((r) => !r.local);
const byLicence = Object.entries(Object.groupBy(phone, (r) => r.licence || "none named")).sort((a, b) => b[1].length - a[1].length);
const FENCE = "``````";

const doc = `# Third-party notices

Made by \`scripts/licenses.mjs\`; do not edit by hand. What SideOffice uses from others, and under which licence. Being
listed here says nothing about SideOffice's own licence.

## Web app: ${rows.length} packages

All production dependencies, the indirect ones included, and Tailwind CSS, whose base styles are part of the finished CSS.

| Package | Version | Licence |
|---|---|---|
${rows.map((r) => `| ${r.name} | ${r.version} | ${r.licence || "**not named**"} |`).join("\n")}

## Other parts

| Part | Licence | Where |
|---|---|---|
${PARTS.map(([name, , licence, where]) => `| ${name} | ${licence} | ${where} |`).join("\n")}

## Licences to keep to

${Object.entries(WITH_CARE).map(([l, what]) => `- **${l}**: ${what}.`).join("\n")}

## Without a licence text

These packages name their licence but bring no text of it. Their author is named as the package names them.

${bare.map((r) => `- ${r.id}: ${r.licence}${r.author ? `, ${r.author}` : ""}`).join("\n") || "None."}

These are builds for other systems and were not installed where this list was made; their texts are those of the build
for Linux on x64, as far as that is installed.

${elsewhere.map((r) => `- ${r.id}: ${r.licence || "not known"}`).join("\n") || "None."}

${phone.length ? `## Phone app: ${new Set(phone.map((r) => r.id)).size} packages

From \`mobile/package-lock.json\`, which also counts the tools Expo builds with, so not all of this is in the app on a phone.
Texts are not included: they need the packages installed.

${byLicence.map(([l, list]) => `- **${l}** (${new Set(list.map((r) => r.id)).size}): ${[...new Set(list.map((r) => r.id))].sort().join(", ")}`).join("\n")}

` : ""}## Licence texts of the web app

Texts that are the same stand here once, below the packages they belong to and those packages' own copyright lines.
A path in brackets is a part the package carries inside.

${[...groups.values()].sort((a, b) => b.from.size - a.from.size).map((g, i) => `### Text ${i + 1}

${[...g.from].map(([who, own]) => `- ${who}${own.length ? `: ${own.join("; ")}` : ""}`).join("\n")}

${FENCE}text
${g.body}
${FENCE}
`).join("\n")}`;

if (!args.includes("--check")) writeFileSync(out, doc);
const count = Object.entries(Object.groupBy(rows, (r) => r.licence || "none named")).map(([l, list]) => `${l} ${list.length}`).join(", ");
console.log(`Web app: ${rows.length} packages (${count}); ${groups.size} different texts.
${look(rows).join("\n") || "Nothing to look at."}
Without a text: ${bare.map((r) => r.id).join(", ") || "none"}
Not installed here: ${elsewhere.length}

Phone app: ${phone.length || "no"} entries.
${[...new Set(look(phone))].join("\n") || "Nothing to look at."}`);
if (args.includes("--check")) console.log("\nNothing written (--check).");
else console.log(`\nWritten: ${path.relative(root, out)}, ${Math.round(Buffer.byteLength(doc) / 1024)} KB`);
