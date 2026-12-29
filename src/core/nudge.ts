import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { publicPost, publicUrlProblem, type JsonPost } from "@/lib/public-fetch";

/**
 * Nudging an AI that is always on (a Grok Bot routine, a Claude Code routine, anything that starts on a webhook):
 * when the human writes on the desk or answers the AI's question, the platform tells the AI at the address the
 * human gave for its access, so it comes and answers instead of waiting for its next round. The platform thinks
 * nothing here: the nudge names the desk item and how to fetch it, and the AI reads and answers through MCP, the
 * one door with the human's yes. What it answers lands on the desk like any answer, and that is the conversation.
 *
 * A secret that starts with `whsec_` signs the delivery the way Standard Webhooks does (Grok's webhook triggers,
 * MCP Events), any other secret goes as a bearer token (a routine's own API), none sends it unsigned.
 */
export const NUDGE = {
  /** Two nudges to one access closer together than this are one: the AI fetches everything open when it comes. */
  gapMs: 20_000,
  timeoutMs: 10_000,
  maxBytes: 64 * 1024,
  /** What of the human's message travels with the nudge; the rest the AI reads on the desk. */
  titleChars: 200,
} as const;

/**
 * What a nudge is about: the human wrote (`desk.message`) or answered the AI's question (`desk.answer`), the
 * platform asks how the work goes (`checkin`), an item is still unanswered (`reminder`), new mail arrived in the
 * co-founder's own mailbox (`mail.new`, with how many and nothing else), someone named the AI in a room (`room.message`,
 * naming the room and never the line), or the human tries the address (`test`).
 */
export type NudgeEvent = "desk.message" | "desk.answer" | "checkin" | "rehearsal" | "reminder" | "mail.new" | "room.message" | "sync.due" | "test";

/** The wire, replaceable in tests. */
export const nudgeWire: { post: JsonPost } = { post: publicPost({ maxBytes: NUDGE.maxBytes, timeoutMs: NUDGE.timeoutMs }) };

/** Why an address cannot take nudges, or null. The same checks as any address this server calls. */
export function nudgeUrlProblem(url: string) {
  return publicUrlProblem(url);
}

/** The headers of one delivery: Standard Webhooks for a `whsec_` secret, a bearer token for any other. */
export function nudgeHeaders(id: string, body: string, secret: string | null, at = new Date()): Record<string, string> {
  const timestamp = String(Math.floor(at.getTime() / 1000));
  const base = { "webhook-id": id, "webhook-timestamp": timestamp };
  if (!secret) return base;
  if (secret.startsWith("whsec_")) {
    const key = Buffer.from(secret.slice("whsec_".length), "base64");
    const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
    return { ...base, "webhook-signature": `v1,${signature}` };
  }
  return { ...base, authorization: `Bearer ${secret}` };
}

export type NudgePayload = { type: "cofounder.nudge"; event: NudgeEvent; id: string; at: string; connector: string; item: { id: string; title: string } | null; count?: number; text: string };

/** Sends one nudge. Never throws: the answer is what is journalled. */
export async function nudgeSend(url: string, secret: string | null, payload: Omit<NudgePayload, "type" | "id" | "at">, at = new Date()): Promise<{ id: string; ok: boolean; status?: number; error?: string }> {
  const id = `nudge_${randomUUID()}`;
  const body: NudgePayload = { type: "cofounder.nudge", id, at: at.toISOString(), ...payload };
  try {
    // The signature is over the exact bytes sent, which publicPost makes with JSON.stringify of the same object.
    const res = await nudgeWire.post(url, nudgeHeaders(id, JSON.stringify(body), secret, at), body);
    return res.status >= 200 && res.status < 300 ? { id, ok: true, status: res.status } : { id, ok: false, status: res.status, error: `the address answered ${res.status}` };
  } catch (e) {
    return { id, ok: false, error: (e as Error).message };
  }
}

/**
 * MCP events (ChatGPT's profile of the events extension): the same nudge, delivered to a
 * callback address the AI's own application subscribed with `events/subscribe`. One event per POST, signed the way
 * Standard Webhooks does with the subscription's `whsec_` secret; as ChatGPT's profile asks, `webhook-id` is the
 * event's id, and `X-MCP-Subscription-Id` names the subscription. The data is what a nudge carries, never more.
 */
export type McpEventBody = { eventId: string; name: string; timestamp: string; data: Omit<NudgePayload, "type" | "id" | "at">; cursor: null };

/** Sends one event to a subscription's callback. Never throws: the answer is what is journalled. */
export async function eventSend(url: string, secret: string, subscriptionId: string, name: string, data: McpEventBody["data"], at = new Date()): Promise<{ id: string; ok: boolean; status?: number; error?: string }> {
  const id = `evt_${randomUUID()}`;
  const body: McpEventBody = { eventId: id, name, timestamp: at.toISOString(), data, cursor: null };
  try {
    const res = await nudgeWire.post(url, { ...nudgeHeaders(id, JSON.stringify(body), secret, at), "x-mcp-subscription-id": subscriptionId }, body);
    return res.status >= 200 && res.status < 300 ? { id, ok: true, status: res.status } : { id, ok: false, status: res.status, error: `the address answered ${res.status}` };
  } catch (e) {
    return { id, ok: false, error: (e as Error).message };
  }
}

/**
 * Before a subscription is kept, its callback must prove it is the subscriber's: a signed verification with a random
 * challenge, answered with 2xx and the same challenge. Never throws: a reason the protocol knows comes back instead.
 */
export async function eventVerify(url: string, secret: string, subscriptionId: string, at = new Date()): Promise<{ ok: true } | { ok: false; reason: "challenge_failed" | "timeout" | "unreachable" | "bad_status" }> {
  const challenge = randomBytes(24).toString("base64url");
  const id = `ver_${randomUUID()}`;
  const body = { type: "verification", challenge };
  try {
    const res = await nudgeWire.post(url, { ...nudgeHeaders(id, JSON.stringify(body), secret, at), "x-mcp-subscription-id": subscriptionId }, body);
    if (res.status < 200 || res.status >= 300) return { ok: false, reason: "bad_status" };
    const echoed = (res.json as { challenge?: unknown } | null)?.challenge;
    const a = Buffer.from(typeof echoed === "string" ? echoed : "");
    const b = Buffer.from(challenge);
    return a.length === b.length && timingSafeEqual(a, b) ? { ok: true } : { ok: false, reason: "challenge_failed" };
  } catch (e) {
    return { ok: false, reason: /timeout|abort/i.test((e as Error).message) ? "timeout" : "unreachable" };
  }
}

/** Whether a secret is one Standard Webhooks can sign with: `whsec_` and 24 to 64 bytes once decoded. */
export function eventSecretOk(secret: string) {
  if (!secret.startsWith("whsec_")) return false;
  const raw = secret.slice("whsec_".length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return false;
  const n = Buffer.from(raw, "base64").byteLength;
  return n >= 24 && n <= 64;
}
