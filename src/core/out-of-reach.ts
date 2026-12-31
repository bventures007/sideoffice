import { isIP } from "node:net";
import { selfHost } from "./self-host";
import { sourceUrl } from "./source-code";

/** Whether an AI in the cloud can never reach this address: it has no https, or it lies on this machine or in a private network. */
export function outOfReach(address: string): boolean {
  if (!URL.canParse(address)) return true;
  const { protocol, hostname } = new URL(address);
  if (protocol !== "https:") return true;
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (isIP(host) === 4) {
    const [a, b] = host.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  }
  // Loopback, unique local, link-local, and an IPv4 address written as IPv6.
  if (isIP(host) === 6) return /^::1?$|^f[cd]|^fe[89ab]|^::ffff:/.test(host);
  return !host.includes(".") || /\.(localhost|local|internal|lan|home|home\.arpa)$/.test(host);
}

/**
 * What the connect guide says instead of its steps for an AI in the cloud, on a self-hosted server (rule 44) such an AI
 * cannot reach: where the way to a public address is explained, if the source has a link. Null: nothing to say.
 */
export function noCloudAi(address: string): { guide: string | null } | null {
  if (!selfHost() || !outOfReach(address)) return null;
  const source = sourceUrl()?.replace(/\/+$|\.git$/g, "");
  return { guide: source ? (/^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(source) ? `${source}/blob/HEAD/docs/SELF-HOSTING.md#address-and-https` : source) : null };
}
