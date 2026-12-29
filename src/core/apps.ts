/**
 * Apps are views a workspace can switch on. They add no data of their own: an app reads what the platform
 * already holds (journal, current state) and shows it for one purpose. Switched-on apps appear in the sidebar.
 * Names and descriptions are UI texts (`t.apps.items`). The lists of objects (`/books`) were an app once and are now a
 * page of the Archive, because the AI makes them whether or not anyone switched anything on; a workspace that still
 * names `books` among its apps is not shown anything for it. The mail archive (`/mail`) was one too and is a fixed page of
 * Today, because an office without its mail makes little sense.
 */
export const APPS = [
  { key: "sources", href: "/data" },
  { key: "tools", href: "/tools" },
] as const;
export type AppKey = (typeof APPS)[number]["key"];
export const isApp = (key: string): key is AppKey => APPS.some((a) => a.key === key);
