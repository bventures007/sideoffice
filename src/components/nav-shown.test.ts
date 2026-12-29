import { expect, test } from "vitest";
import { appsShown, navShown } from "./nav-shown";

test("the sidebar: the deep pages wait in the Archive, every page once asked for", () => {
  const desk = { key: "desk" }, office = { key: "office" }, rules = { key: "rules", deep: true }, archive = { key: "archive", compact: true };
  const pages = (view: { everything?: boolean }) => [desk, office, rules, archive].filter((l) => navShown(l, view)).map((l) => l.key);
  expect(pages({})).toEqual(["desk", "office", "archive"]);
  expect(pages({ everything: true })).toEqual(["desk", "office", "rules"]);
});

test("an app the founder switched on stands in the sidebar in every stage", () => {
  const apps = [{ key: "sources" }, { key: "tools" }];
  // The stage does not enter: in stage 1 an app, once switched on, is there.
  expect(appsShown(apps, ["tools"]).map((a) => a.key)).toEqual(["tools"]);
  expect(appsShown(apps, []).map((a) => a.key)).toEqual([]);
  expect(navShown({ key: "projects", stage: 2 }, { stage: 1 })).toBe(false);
});
