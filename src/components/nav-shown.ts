/**
 * Whether one entry stands in the sidebar. A page a later stage of the company brings (`stage`, see `companyStage` in
 * ops) stands only once the company is in that stage, or the founder unlocked every stage: the stage shows what has
 * something to say. `everything` (the profile's "all pages", a cookie per device) shows every deep page; otherwise they
 * wait in the Archive. `compact` entries (the Archive itself) stand only while the deep pages are folded into it.
 */
export function navShown(link: { key: string; deep?: boolean; compact?: boolean; stage?: 2 | 3 }, view: { everything?: boolean; stage?: 1 | 2 | 3 }) {
  if (link.stage && (view.stage ?? 3) < link.stage) return false;
  if (view.everything) return !link.compact;
  return !link.deep;
}

/**
 * The apps the founder switched on (Settings › Apps) stand under Today in every stage: a stage only holds back what is
 * offered, never what the founder chose.
 */
export function appsShown<T extends { key: string }>(apps: readonly T[], enabled: string[]): T[] {
  return apps.filter((a) => enabled.includes(a.key));
}
