import { lookup as dnsLookup } from "node:dns";
import { Agent, request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { BRAND_SLUG } from "@/core/brand";

/**
 * Fetching an address a stranger (or an agent) gave us, from the public internet only: https, a host by
 * name, never an address inside a private or special network, redirects only to addresses that pass the same
 * test, a ceiling on the size and on the time. The address a name resolves to is checked by the very lookup
 * the connection is made with, so a name cannot answer "public" to the check and "private" to the connection.
 */

/** Addresses that are not the public internet (RFC 6890): loopback, private, link-local, carrier NAT and the like. */
export function specialAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return specialAddress(mapped[1]);
  // Everything that begins with "::" is unspecified, loopback or an IPv4 address in IPv6 clothing; 2002: is 6to4, which can carry one too.
  return v6.startsWith("::") || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff") || v6.startsWith("2001:db8") || v6.startsWith("64:ff9b") || v6.startsWith("2002:");
}

export class PublicFetchError extends Error {}

/** Why an address is not one we fetch, or null. Checked for the first address and for every redirect. */
export function publicUrlProblem(address: string): string | null {
  let u: URL;
  try {
    u = new URL(address);
  } catch {
    return "not an address";
  }
  if (u.protocol !== "https:") return "only https addresses are fetched";
  if (u.username || u.password) return "an address with credentials in it is not fetched";
  if (u.port && u.port !== "443") return "only the standard https port is fetched";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return "the address must name a host, not an IP address";
  if (!host.includes(".") || /(^|\.)(localhost|local|internal|lan|home|intranet)$/i.test(host)) return "the address is not on the public internet";
  return null;
}

/**
 * A lookup that refuses a name as soon as one of its addresses is not public. Handed to the connection
 * itself, so what is checked is what is connected to.
 */
export function guardedLookup(lookup: typeof dnsLookup = dnsLookup): LookupFunction {
  return ((hostname: string, options: object, callback: (err: Error | null, address?: unknown, family?: number) => void) => {
    lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err);
      const list = addresses as { address: string; family: number }[];
      if (!list.length || list.some((a) => specialAddress(a.address))) return callback(new PublicFetchError("the address is not on the public internet"));
      if ((options as { all?: boolean }).all) callback(null, list);
      else callback(null, list[0].address, list[0].family);
    });
  }) as unknown as LookupFunction;
}

export type PublicResponse = { status: number; headers: Record<string, string | undefined>; body: AsyncIterable<Uint8Array> };
/** One GET without following anything. The real one connects through `guardedLookup`; tests hand in their own. */
export type PublicGet = (url: URL, signal: AbortSignal) => Promise<PublicResponse>;

/** The real GET: node's https over a connection that resolves the name through `guardedLookup`. `lookup` is for tests. */
export const publicGet = (lookup: typeof dnsLookup = dnsLookup): PublicGet => (url, signal) =>
  new Promise((resolve, reject) => {
    // A connection of its own each time: nothing is reused, so every request is looked up and checked.
    const agent = new Agent({ keepAlive: false, maxSockets: 1 });
    const req = request(url, { method: "GET", agent, lookup: guardedLookup(lookup), signal, headers: { accept: "*/*", "user-agent": `${BRAND_SLUG}-file-fetch`, "accept-encoding": "identity" } }, (res) => {
      resolve({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])), body: res });
    });
    req.on("error", reject);
    req.end();
  });

export type PublicFetchLimits = { maxBytes: number; timeoutMs?: number; maxRedirects?: number };

/** The bytes behind a public https address. Throws `PublicFetchError` with a reason a human can read. */
export async function fetchPublic(address: string, limits: PublicFetchLimits, get: PublicGet = publicGet()): Promise<{ bytes: Uint8Array; contentType: string | null; url: string }> {
  const signal = AbortSignal.timeout(limits.timeoutMs ?? 20_000);
  let current = address;
  try {
    for (let hop = 0; ; hop++) {
      const problem = publicUrlProblem(current);
      if (problem) throw new PublicFetchError(hop === 0 ? problem : `it redirects to an address that is refused (${problem})`);
      const res = await get(new URL(current), signal);
      if (res.status >= 300 && res.status < 400 && res.headers.location) {
        drain(res.body);
        if (hop >= (limits.maxRedirects ?? 3)) throw new PublicFetchError("too many redirects");
        current = new URL(res.headers.location, current).href;
        continue;
      }
      if (res.status !== 200) {
        drain(res.body);
        throw new PublicFetchError(`the address answered with status ${res.status}`);
      }
      const tooLarge = new PublicFetchError(`the file is larger than ${Math.round(limits.maxBytes / 1048576)} MB`);
      if (Number(res.headers["content-length"] ?? 0) > limits.maxBytes) {
        drain(res.body);
        throw tooLarge;
      }
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.byteLength;
        if (size > limits.maxBytes) {
          drain(res.body);
          throw tooLarge;
        }
        chunks.push(chunk);
      }
      return { bytes: new Uint8Array(Buffer.concat(chunks)), contentType: res.headers["content-type"]?.split(";")[0].trim().toLowerCase() || null, url: current };
    }
  } catch (e) {
    if (e instanceof PublicFetchError) throw e;
    if (signal.aborted) throw new PublicFetchError("the address did not answer in time");
    throw new PublicFetchError(`the address could not be fetched (${(e as { code?: string }).code ?? (e as Error).message})`);
  }
}

/** Lets go of a response we will not read. */
function drain(body: AsyncIterable<Uint8Array>) {
  (body as { destroy?: () => void }).destroy?.();
}

/** A POST that answers with JSON. The real one is `publicPost`; tests hand in their own. */
export type JsonPost = (address: string, headers: Record<string, string>, body: unknown) => Promise<{ status: number; json: unknown }>;

/**
 * One POST of JSON to a public https address, under the same checks as a GET: the address must pass
 * `publicUrlProblem`, the name is resolved by `guardedLookup`, redirects are not followed, and the answer has a
 * ceiling on size and time. For calling an API the human named (a model provider), never for anything else.
 */
export const publicPost = (limits: { maxBytes: number; timeoutMs: number }, lookup: typeof dnsLookup = dnsLookup): JsonPost => async (address, headers, body) => {
  const problem = publicUrlProblem(address);
  if (problem) throw new PublicFetchError(problem);
  const payload = Buffer.from(JSON.stringify(body));
  const signal = AbortSignal.timeout(limits.timeoutMs);
  try {
    return await new Promise((resolve, reject) => {
      const agent = new Agent({ keepAlive: false, maxSockets: 1 });
      const req = request(new URL(address), { method: "POST", agent, lookup: guardedLookup(lookup), signal, headers: { ...headers, "content-type": "application/json", "content-length": String(payload.byteLength), "user-agent": `${BRAND_SLUG}-worker`, "accept-encoding": "identity" } }, async (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        try {
          for await (const chunk of res) {
            size += (chunk as Buffer).byteLength;
            if (size > limits.maxBytes) {
              res.destroy();
              return reject(new PublicFetchError("the answer is too large"));
            }
            chunks.push(chunk as Buffer);
          }
          const text = Buffer.concat(chunks).toString("utf8");
          let json: unknown = null;
          try { json = JSON.parse(text); } catch { json = { error: { message: text.slice(0, 500) } }; }
          resolve({ status: res.statusCode ?? 0, json });
        } catch (e) {
          reject(e);
        }
      });
      req.on("error", reject);
      req.end(payload);
    });
  } catch (e) {
    if (e instanceof PublicFetchError) throw e;
    if (signal.aborted) throw new PublicFetchError("the address did not answer in time");
    throw new PublicFetchError(`the address could not be reached (${(e as { code?: string }).code ?? (e as Error).message})`);
  }
};
