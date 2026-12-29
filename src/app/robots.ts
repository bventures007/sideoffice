import { selfHost } from "@/core/self-host";
import type { MetadataRoute } from "next";
import { origin } from "@/lib/origin";

/** Public pages are open to every crawler, AI crawlers included; the app and its interfaces are not for indexing. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  // Somebody's own office is nobody's to find.
  if (selfHost()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  const base = await origin();
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/desk", "/settings", "/login", "/start", "/oauth/"] }], sitemap: `${base}/sitemap.xml` };
}
