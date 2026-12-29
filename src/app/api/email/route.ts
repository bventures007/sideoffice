import { timingSafeEqual } from "node:crypto";
import PostalMime from "postal-mime";
import { emailInbound, type IncomingFile } from "@/core/ops";
import { inboundSecret } from "@/core/mail";
import { openForwarded } from "@/core/mail-providers";

const MAX_TEXT = 200_000;
const MAX_RAW = 26 * 1024 * 1024; // Cloudflare accepts messages up to 25 MB
const strip = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

type Incoming = { to?: string; from?: string; subject?: string; text?: string; html?: string; messageId?: string; date?: string; attachments?: unknown[]; files?: IncomingFile[]; original?: Uint8Array };

/** A raw message from the email worker: the envelope comes in headers, everything else is parsed here. */
async function fromRaw(req: Request): Promise<Incoming | null> {
  const raw = await req.arrayBuffer();
  if (raw.byteLength === 0 || raw.byteLength > MAX_RAW) return null;
  const mail = await PostalMime.parse(raw);
  const forwarded = await openForwarded(mail);
  return {
    to: req.headers.get("x-envelope-to") ?? mail.to?.[0]?.address,
    from: mail.from?.address ?? req.headers.get("x-envelope-from") ?? undefined,
    subject: mail.subject,
    date: mail.date,
    messageId: mail.messageId,
    text: (mail.text || strip(mail.html ?? "")) + forwarded.text,
    html: mail.html,
    original: new Uint8Array(raw),
    files: [...mail.attachments, ...forwarded.attachments].map((a) => ({ name: a.filename || "attachment", mime: a.mimeType, bytes: typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content) })),
  };
}

/** Called for every message that arrives at <slug>@EMAIL_DOMAIN: raw (message/rfc822) or already parsed (JSON). */
export async function POST(req: Request) {
  const secret = inboundSecret();
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    console.warn("email inbound: refused, secret missing or wrong");
    return new Response("Forbidden", { status: 403 });
  }

  const isJson = (req.headers.get("content-type") ?? "").includes("json");
  const m = isJson ? ((await req.json().catch(() => null)) as Incoming | null) : await fromRaw(req).catch(() => null);
  if (!m?.to || !m.from) {
    console.warn("email inbound: unreadable message");
    return new Response("Bad request", { status: 400 });
  }
  const stored = await emailInbound(m.to, {
    from: m.from,
    to: m.to,
    subject: m.subject ?? "",
    date: m.date ?? null,
    messageId: m.messageId ?? null,
    text: (m.text || strip(m.html ?? "")).slice(0, MAX_TEXT),
    attachments: Array.isArray(m.attachments) ? m.attachments.slice(0, 50) : [],
  }, (m.files ?? []).slice(0, 50), m.original);
  // One line per message, without content, so delivery can be followed in the runtime log.
  console.log(`email inbound: ${stored ? "stored" : "unknown address"} for ${m.to}`);
  // 404 lets the worker reject mail to addresses that do not exist, so the sender gets a bounce.
  return stored ? Response.json({ id: stored.id }, { status: 201 }) : new Response("Unknown address", { status: 404 });
}
