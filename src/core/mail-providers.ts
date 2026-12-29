/**
 * The ways into a mailbox, behind one narrow interface, so the archive (`ops.ts`, `mail-archive.ts`) never knows
 * which provider it talks to. Today Gmail; IMAP/SMTP and Microsoft Graph are further implementations of the same
 * interface. Mail is the one exception to "no provider-specific code" (rule 19): a few
 * open protocols, not a connector per shop. This module does not import ops.
 */
import PostalMime from "postal-mime";
import { googleAccessToken, MailError } from "./mail";

/** Why a provider call failed, as the importer must treat it. */
export type ProviderFailure = "throttled" | "gone" | "auth" | "expired" | "other";

export class ProviderError extends MailError {
  constructor(message: string, readonly kind: ProviderFailure, readonly retryAfterMs?: number) {
    super(message);
  }
}

/** One message as the mailbox holds it: the original bytes and what the provider says about it. */
export type RawMessage = { id: string; raw: Uint8Array; threadId: string | null; labels: string[]; date: Date | null; direction: "in" | "out"; skip: boolean };

export type MailboxRow = { id: string; provider: string; email: string; refreshTokenEnc: string; liveCursor: string | null };

export interface MailSession {
  /** Where the live sync goes on from, taken now. */
  cursorNow(): Promise<string>;
  /** One page of the ids of messages in [after, before), newest first; drafts, chats, spam and trash left out. */
  list(after: Date | null, before: Date, page?: string | null): Promise<{ ids: string[]; next: string | null }>;
  /** Whether any message is older than this moment (so "everything" knows where the mailbox begins). */
  anyBefore(before: Date): Promise<boolean>;
  /** About how many messages the mailbox holds, for an estimate of how long taking over takes; null if unknown. */
  size?(): Promise<number | null>;
  /** What was added since the cursor. Throws `expired` when the provider no longer knows the cursor. */
  changesSince(cursor: string): Promise<{ ids: string[]; cursor: string }>;
  /** The message exactly as the mailbox holds it (RFC 822). */
  fetchRaw(id: string): Promise<RawMessage>;
}

export type MailProvider = { open(box: MailboxRow): MailSession };

// ---------- Gmail ----------

const PAGE = 500;
/** Left out of the archive: drafts change until sent, chats are not mail, spam and trash are not wanted. */
const SKIP_LABELS = ["DRAFT", "SPAM", "TRASH", "CHAT"];
const sec = (d: Date) => Math.floor(d.getTime() / 1000);

function gmailSession(box: MailboxRow, fetcher: typeof fetch): MailSession {
  let token: { value: string; until: number } | null = null;
  const access = async () => {
    if (token && token.until > Date.now()) return token.value;
    try {
      token = { value: await googleAccessToken(box.refreshTokenEnc), until: Date.now() + 45 * 60_000 };
    } catch (e) {
      throw new ProviderError(e instanceof Error ? e.message : String(e), /invalid_grant|refused the sign-in/i.test(String(e)) ? "auth" : "other");
    }
    return token.value;
  };
  const call = async (path: string) => {
    const res = await fetcher(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { authorization: `Bearer ${await access()}` } });
    if (res.ok) return (await res.json()) as Record<string, unknown>;
    const body = (await res.text()).slice(0, 300);
    const after = Number(res.headers.get("retry-after"));
    const retryAfterMs = Number.isFinite(after) && after > 0 ? after * 1000 : undefined;
    if (res.status === 429 || res.status >= 500 || (res.status === 403 && /rate ?limit|quota|userRateLimitExceeded/i.test(body))) {
      // Gmail often names the moment in its text ("Retry after 2026-12-04T19:00:00.000Z"); asking earlier only prolongs it.
      const until = Date.parse(/retry after (\S+?)\.?(?:"|\s|$)/i.exec(body)?.[1] ?? "");
      const named = Number.isFinite(until) && until > Date.now() ? until - Date.now() + 60_000 : undefined;
      const said = (/"message"\s*:\s*"([^"]{0,160})/.exec(body)?.[1] ?? "").trim();
      throw new ProviderError(`Gmail answered ${res.status}${said ? `: ${said}` : ""}`, "throttled", retryAfterMs ?? named);
    }
    if (res.status === 401) throw new ProviderError("Gmail no longer accepts the access", "auth");
    if (res.status === 404) throw new ProviderError("Gmail does not know it", path.startsWith("history") ? "expired" : "gone");
    throw new ProviderError(`Gmail answered ${res.status}: ${body}`, "other");
  };
  // One second of overlap at each end: a message right on the border is listed twice rather than never (the queue keeps it once).
  const query = (after: Date | null, before: Date) => [after ? `after:${sec(after) - 1}` : "", `before:${sec(before) + 1}`, "-in:drafts", "-in:chats"].filter(Boolean).join(" ");
  return {
    async cursorNow() {
      return String((await call("profile")).historyId);
    },
    async size() {
      const total = Number((await call("profile")).messagesTotal);
      return Number.isFinite(total) && total > 0 ? total : null;
    },
    async list(after, before, page) {
      const q = new URLSearchParams({ q: query(after, before), maxResults: String(PAGE), ...(page ? { pageToken: page } : {}) });
      const json = await call(`messages?${q}`);
      return { ids: ((json.messages as { id: string }[] | undefined) ?? []).map((m) => m.id), next: (json.nextPageToken as string | undefined) ?? null };
    },
    async anyBefore(before) {
      const json = await call(`messages?${new URLSearchParams({ q: query(null, before), maxResults: "1" })}`);
      return Boolean((json.messages as unknown[] | undefined)?.length);
    },
    async changesSince(cursor) {
      const ids = new Set<string>();
      let page: string | null = null;
      let latest = cursor;
      // A few pages at most per call; what is left comes with the next tick, from the cursor reached.
      for (let i = 0; i < 5; i++) {
        const q = new URLSearchParams({ startHistoryId: cursor, historyTypes: "messageAdded", maxResults: String(PAGE), ...(page ? { pageToken: page } : {}) });
        const json = await call(`history?${q}`);
        for (const h of (json.history as { messagesAdded?: { message: { id: string; labelIds?: string[] } }[] }[] | undefined) ?? [])
          for (const a of h.messagesAdded ?? []) if (!a.message.labelIds?.some((l) => SKIP_LABELS.includes(l))) ids.add(a.message.id);
        latest = String(json.historyId ?? latest);
        page = (json.nextPageToken as string | undefined) ?? null;
        if (!page) break;
      }
      return { ids: [...ids], cursor: latest };
    },
    async fetchRaw(id) {
      const m = await call(`messages/${encodeURIComponent(id)}?format=raw`);
      const labels = (m.labelIds as string[] | undefined) ?? [];
      const internal = Number(m.internalDate);
      return {
        id,
        raw: new Uint8Array(Buffer.from(String(m.raw ?? ""), "base64url")),
        threadId: (m.threadId as string | undefined) ?? null,
        labels,
        date: Number.isFinite(internal) && internal > 0 ? new Date(internal) : null,
        direction: labels.includes("SENT") ? "out" : "in",
        skip: labels.some((l) => SKIP_LABELS.includes(l)),
      };
    },
  };
}

/** The provider for a mailbox row. `fetcher` is replaced in tests. */
export function mailProvider(provider: string, fetcher: typeof fetch = (...a) => fetch(...a)): MailProvider {
  if (provider === "google") return { open: (box) => gmailSession(box, fetcher) };
  throw new MailError(`Mail provider "${provider}" is not supported yet.`);
}

// ---------- Reading a message ----------

type Address = { name?: string; address?: string; group?: Address[] };
const flat = (list: Address[] | Address | undefined): Address[] => (Array.isArray(list) ? list : list ? [list] : []).flatMap((a) => (a.group ? a.group : [a]));
const shown = (a: Address) => (a.name ? `${a.name} <${a.address ?? ""}>` : (a.address ?? ""));

/** Before this no message was sent; a date earlier than it is a broken header, not an old mail. */
const EARLIEST = Date.UTC(1980, 0, 1);

/**
 * The date a message is filed under: the first of the candidates (the provider's, the Date line, the Received line)
 * that lies between 1980 and the moment it was archived. A message is never dated after it reached us; a sender's
 * wrong clock or a broken header ("2611") would otherwise keep it at the top of every list for good. When no
 * candidate holds, the moment it was archived is the one date known to be no later than the truth.
 */
export function mailDate(archivedAt: Date, ...candidates: (Date | null | undefined)[]) {
  return candidates.find((d) => d && !Number.isNaN(d.getTime()) && d.getTime() >= EARLIEST && d.getTime() <= archivedAt.getTime()) ?? archivedAt;
}

type Parsed = Awaited<ReturnType<typeof PostalMime.parse>>;
type Attachment = Parsed["attachments"][number];

/** How deep a message forwarded as an attachment is opened: a forward of a forward, no further. */
export const FORWARDED_DEPTH = 2;

const isMessage = (a: Attachment) => a.mimeType.toLowerCase() === "message/rfc822" || /\.eml$/i.test(a.filename ?? "");
const flatShown = (list: Parsed["to"] | Parsed["from"] | undefined) => flat(list).map(shown).join(", ");

/**
 * A message forwarded as an attachment (an .eml, as mail programs do with "forward as attachment") hides what
 * matters, the first sender's words and photos. Each one is opened: its attachments come after the message's own
 * (so the positions of those never change) and its text is added below the message's text, under the lines a
 * forward carries. The .eml itself stays an attachment, as it arrived. Nothing is read that the original does not hold.
 */
export async function openForwarded(m: Parsed, depth = 0): Promise<{ text: string; attachments: Attachment[] }> {
  const attachments: Attachment[] = [];
  let text = "";
  if (depth >= FORWARDED_DEPTH) return { text, attachments };
  for (const a of m.attachments) {
    if (!isMessage(a)) continue;
    const inner = await PostalMime.parse(typeof a.content === "string" ? new TextEncoder().encode(a.content) : a.content).catch(() => null);
    if (!inner) continue;
    const deeper = await openForwarded(inner, depth + 1);
    const body = inner.text?.trim() || strip(inner.html ?? "");
    text += `\n\n---------- ${a.filename || "message.eml"} ----------\nFrom: ${flatShown(inner.from)}\nTo: ${flatShown(inner.to)}\nDate: ${inner.date ?? ""}\nSubject: ${inner.subject ?? ""}\n\n${body}${deeper.text}`;
    attachments.push(...inner.attachments, ...deeper.attachments);
  }
  return { text, attachments };
}

const strip = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** What the archive keeps about a message, read from its original: never more than the original says. */
export async function parseMessage(raw: Uint8Array) {
  const m = await PostalMime.parse(raw);
  const header = (name: string) => m.headers.find((h) => h.key === name)?.value?.trim() ?? "";
  const from = flat(m.from);
  const to = flat(m.to);
  const cc = flat(m.cc);
  const forwarded = await openForwarded(m);
  const text = (m.text?.trim() || strip(m.html ?? "")) + forwarded.text;
  const auto = header("auto-submitted").toLowerCase();
  const date = m.date ? new Date(m.date) : null;
  // The topmost Received line is written by the server that took the message in; its date ends the line after ";".
  const hop = m.headers.find((h) => h.key === "received")?.value ?? "";
  const received = hop.includes(";") ? new Date(hop.slice(hop.lastIndexOf(";") + 1).replace(/\(.*?\)/g, "").trim()) : null;
  return {
    messageId: m.messageId ?? null,
    from: from.map(shown).join(", "),
    to: to.map(shown).join(", "),
    cc: cc.map(shown).join(", "),
    addresses: [...from, ...to, ...cc].map((a) => a.address?.trim().toLowerCase() ?? "").filter((a) => a.includes("@")),
    subject: m.subject ?? "",
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    /** When the receiving server took it in, from the topmost Received line: a second opinion when the Date line lies. */
    received: received && !Number.isNaN(received.getTime()) ? received : null,
    text,
    attachments: [...m.attachments, ...forwarded.attachments].map((a) => ({ name: a.filename ?? "attachment", mime: a.mimeType || "application/octet-stream", size: typeof a.content === "string" ? a.content.length : a.content.byteLength, content: a.content, inline: a.disposition === "inline" || Boolean(a.related) })),
    /** The program it says it was written with (X-Mailer, User-Agent): a hint on a sent mail, never who wrote it. */
    mailer: header("x-mailer") || header("user-agent") || null,
    /** A newsletter or an automatic message, as its own headers say. */
    bulk: Boolean(header("list-unsubscribe") || header("list-id") || /^(bulk|list|junk)$/i.test(header("precedence")) || (auto && auto !== "no")),
  };
}
