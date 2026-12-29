"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import { ATTRIBUTION_PARAMS, attributionOf, attributionParams, hostOf, type Attribution } from "@/core/attribution";

/** How this visit began. Kept in the page's memory only: no cookie, no storage, gone with the tab or a reload. */
let arrival: Attribution | null = null;

function arrived(): Attribution {
  if (arrival) return arrival;
  const query = new URLSearchParams(window.location.search);
  const came = hostOf(document.referrer);
  const found: Record<string, string | null> = {
    [ATTRIBUTION_PARAMS.referrerHost]: came === hostOf(window.location.hostname) ? null : came,
    [ATTRIBUTION_PARAMS.landingPath]: window.location.pathname,
  };
  // What the address already carries (a change of language loads the page anew) comes before what this load shows.
  return (arrival = attributionOf((name) => query.get(name) ?? found[name]));
}

function withArrival(href: string, always: boolean) {
  const a = arrived();
  if (!always && !a.utmSource && !a.utmMedium && !a.utmCampaign && !a.referrerHost) return href;
  const [path, query] = href.split("?");
  const params = new URLSearchParams(query);
  for (const [name, value] of attributionParams(a)) if (!params.has(name)) params.set(name, value);
  return params.size ? `${path}?${params}` : href;
}

const never = () => () => {};

/**
 * A link that takes along how the visit began (`core/attribution.ts`): to sign-in, and to the same page in another
 * language (`quiet`: only where there is something to say). A plain link on purpose: it loads a new document, so the
 * visit statistics of the public pages (`Analytics`) never run on into sign-in and the app.
 */
export function ArrivalLink({ href, quiet = false, ...rest }: Omit<ComponentProps<"a">, "href"> & { href: string; quiet?: boolean }) {
  const full = useSyncExternalStore(never, () => withArrival(href, !quiet), () => href);
  return <a {...rest} href={full} />;
}
