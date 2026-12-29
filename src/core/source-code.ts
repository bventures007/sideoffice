/**
 * Where the source of what runs here can be had, or null: then no page speaks of it. It is the public repository, unless
 * `SOURCE_URL` names another; set but empty, there is none. For whoever runs a changed version, whose licence may ask
 * them to offer its source to the people using it. Read on the server when asked.
 */
export function sourceUrl(): string | null {
  const given = (process.env.SOURCE_URL ?? "https://github.com/bventures007/sideoffice").trim();
  if (!given || !URL.canParse(given)) return null;
  return ["https:", "http:"].includes(new URL(given).protocol) ? given : null;
}
