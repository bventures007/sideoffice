import { PUBLIC } from "@/lib/public-paths";
import { STORIES, type Story } from "./story";

/**
 * Where a new account came from (rule 27): the campaign words of the link, the host of the page before, and the public
 * page the visit began on. It travels in the address alone (public page, `/login`, `/accept`), never in a cookie or in
 * the browser's storage, and is cleaned here on arrival, because anybody can write anything into an address.
 */
export type Attribution = { utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; referrerHost: string | null; landingPath: string | null };

export const ATTRIBUTION_PARAMS = { utmSource: "utm_source", utmMedium: "utm_medium", utmCampaign: "utm_campaign", referrerHost: "referrer_host", landingPath: "landing_path" } as const satisfies Record<keyof Attribution, string>;

/** A campaign's word: short and plain. An email address or a link in it is no campaign, and is dropped. */
const word = (v: string | null | undefined) => {
  const t = v?.trim().toLowerCase() ?? "";
  return /^[\p{L}\p{N} ._~+:|-]{1,100}$/u.test(t) ? t : null;
};

/** The host name alone, of a full address or a bare host; never an IP address, a port, a path or a query. */
export function hostOf(v: string | null | undefined): string | null {
  if (!v) return null;
  try {
    const host = new URL(v.includes("://") ? v : `https://${v}`).hostname.toLowerCase().replace(/^www\./, "");
    return host.length <= 200 && /^([a-z0-9_-]+\.)+[a-z][a-z0-9-]*$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/** One of our public pages, without language, query and fragment. */
export function landingOf(v: string | null | undefined): string | null {
  const path = (v ?? "").split(/[?#]/)[0].replace(/^\/(en|de)(?=\/|$)/, "").replace(/\/+$/, "") || (v ? "/" : "");
  return path.length <= 100 && /^\/[a-z0-9/_-]*$/i.test(path) && PUBLIC.test(path) ? path : null;
}

/** Reads and cleans what an address or a form carries. `ref` is the short form of `utm_source`; a story names its own page. */
export function attributionOf(get: (name: string) => unknown, story: Story | null = null): Attribution {
  const text = (name: string) => { const v = get(name); return typeof v === "string" ? v : null; };
  const p = ATTRIBUTION_PARAMS;
  return {
    utmSource: word(text(p.utmSource)) ?? word(text("ref")),
    utmMedium: word(text(p.utmMedium)),
    utmCampaign: word(text(p.utmCampaign)),
    referrerHost: hostOf(text(p.referrerHost)),
    landingPath: landingOf(text(p.landingPath)) ?? (story ? STORIES[story] : null),
  };
}

/** The same as parameters of an address, only what is known. */
export const attributionParams = (a: Attribution): [string, string][] =>
  (Object.keys(ATTRIBUTION_PARAMS) as (keyof Attribution)[]).flatMap((k) => (a[k] ? [[ATTRIBUTION_PARAMS[k], a[k]] as [string, string]] : []));
