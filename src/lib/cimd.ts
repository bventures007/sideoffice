import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { OAuthClient } from "@/core/ops";
import { specialAddress } from "./public-fetch";

/**
 * Client ID Metadata Documents: an application names itself by an https address, and the document found
 * there says what it is called and where a consent may be sent. We fetch an address a stranger gave us, so:
 * https only, never an address inside a private or special network, no redirects, a small body, a short wait.
 */
const MAX_BYTES = 20_000;
const cache = new Map<string, { at: number; client: OAuthClient }>();

export const isCimd = (clientId: string) => clientId.startsWith("https://");

export { specialAddress };

export function cimdUrlProblem(clientId: string): string | null {
  let u: URL;
  try {
    u = new URL(clientId);
  } catch {
    return "not an address";
  }
  if (u.protocol !== "https:" || u.username || u.password || u.hash || u.pathname === "/" || u.href !== clientId || /(^|\/)\.\.?(\/|$)/.test(clientId.slice(8))) return "must be an https address with a path, without fragment, credentials or dot segments";
  if (isIP(u.hostname.replace(/^\[|\]$/g, ""))) return "must name a host, not an IP address";
  return null;
}

/**
 * The application a document describes, or null when it is not about this address or cannot be trusted. No shared
 * secrets with a document anyone can read: only an application that can prove itself by PKCE alone, which it says
 * by naming `none` as its method or among the methods it supports (ChatGPT names `private_key_jwt` and supports
 * `none`; our server metadata offers only `none`, so that is what it uses with us).
 */
export function cimdFromDocument(clientId: string, raw: unknown): OAuthClient | null {
  if (!raw || typeof raw !== "object") return null;
  const doc = raw as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown; token_endpoint_auth_method?: unknown; token_endpoint_auth_methods_supported?: unknown };
  const uris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  const supported = Array.isArray(doc.token_endpoint_auth_methods_supported) ? doc.token_endpoint_auth_methods_supported : [];
  const pkceAlone = (doc.token_endpoint_auth_method ?? "none") === "none" || supported.includes("none");
  if (doc.client_id !== clientId || typeof doc.client_name !== "string" || !doc.client_name.trim() || !uris.length || uris.length > 20 || !pkceAlone) return null;
  return { id: clientId, name: doc.client_name.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80), redirectUris: uris };
}

/** The application behind an address, or null when the document is missing, malformed or not about this address. */
export async function cimdClient(clientId: string): Promise<OAuthClient | null> {
  const hit = cache.get(clientId);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.client;
  if (cimdUrlProblem(clientId)) return null;
  try {
    const addresses = await lookup(new URL(clientId).hostname, { all: true });
    if (!addresses.length || addresses.some((a) => specialAddress(a.address))) return null;
    const res = await fetch(clientId, { redirect: "error", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" } });
    if (res.status !== 200) return null;
    const body = await res.text();
    if (body.length > MAX_BYTES) return null;
    const client = cimdFromDocument(clientId, JSON.parse(body));
    if (!client) return null;
    cache.set(clientId, { at: Date.now(), client });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return client;
  } catch {
    return null;
  }
}
