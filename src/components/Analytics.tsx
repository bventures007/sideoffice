import Script from "next/script";
import { selfHost } from "@/core/self-host";

/** This site's token at Cloudflare Web Analytics, taken in while building (`.env` holds the cloud's). Public by nature: it stands in every page's source. */
const TOKEN = process.env.NEXT_PUBLIC_VISITS_TOKEN;

/**
 * Visit statistics for the public pages only (never the app): Cloudflare Web Analytics, which sets no cookie
 * and stores nothing on the visitor's device. Only in production and with a token, never on a self-hosted server. It keeps counting while one moves inside the same
 * document, so every way from a public page to sign-in is a full page load (`ArrivalLink`).
 */
export function Analytics() {
  if (process.env.NODE_ENV !== "production" || !TOKEN || selfHost()) return null;
  return <Script defer strategy="afterInteractive" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: TOKEN })} />;
}
