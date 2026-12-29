/**
 * Mail for the co-founder, two ways:
 *  - an inbound address per workspace: forwarded mail lands unchanged in raw data (source "email");
 *  - a dedicated Google account the co-founder reads and sends from, live through the Gmail API.
 * This module owns the mailbox table and the HTTP calls. It does not import ops.
 */
import { randomInt, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { open, seal } from "@/lib/secretbox";

// ---------- Inbound address ----------

export const emailDomain = () => process.env.EMAIL_DOMAIN?.trim().toLowerCase() || null;
export const inboundSecret = () => process.env.EMAIL_INBOUND_SECRET || null;
export const inboundConfigured = () => Boolean(emailDomain() && inboundSecret());

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";

/** The workspace's address, e.g. k7x2m9pq@in.example.com. The random part is the only thing protecting it. */
export async function inboxAddress(workspaceId: string) {
  const domain = emailDomain();
  if (!domain) return null;
  const db = await getDb();
  const [ws] = await db.select({ slug: s.workspaces.inboxSlug }).from(s.workspaces).where(eq(s.workspaces.id, workspaceId));
  let slug = ws?.slug;
  if (!slug) {
    slug = Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
    await db.update(s.workspaces).set({ inboxSlug: slug }).where(eq(s.workspaces.id, workspaceId));
  }
  return `${slug}@${domain}`;
}

// ---------- Sending from the address ----------

/** Sending from the address goes through the email worker (`cloudflare/email-worker`), which holds the provider. */
const sendWorker = () => ({ url: process.env.EMAIL_SEND_URL?.trim() || null, secret: process.env.EMAIL_SEND_SECRET || null });
export const outboundConfigured = () => Boolean(inboundConfigured() && sendWorker().url && sendWorker().secret);

/** `slug+tag@domain` → tag, for the address of this workspace's domain; null when there is none. */
export function addressTag(address: string) {
  const m = /^<?([^@<>\s]+)@([^@<>\s]+?)>?$/.exec(address.trim().toLowerCase());
  if (!m || m[2] !== emailDomain()) return null;
  const tag = m[1].split("+")[1];
  return tag && /^[a-z0-9_-]{4,40}$/.test(tag) ? tag : null;
}

/**
 * Sends one mail from the workspace's own address. Replies go to `slug+<tag>@domain`, so an answer comes back to the
 * address and says which mail it answers. A reply carries In-Reply-To and References, so the recipient's mail program
 * keeps it in its conversation.
 */
export async function addressSend(workspaceId: string, m: { to: string; subject: string; body: string; tag: string; name?: string; inReplyTo?: string; attachments?: { name: string; mime: string; bytes: Uint8Array }[] }) {
  const { url, secret } = sendWorker();
  const from = await inboxAddress(workspaceId);
  if (!url || !secret || !from) throw new MailError("Sending from the co-founder's own address is not set up on this server.");
  const [local, domain] = from.split("@");
  const ref = m.inReplyTo ? clean(m.inReplyTo) : null;
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: m.name ? { email: from, name: clean(m.name).slice(0, 80) } : from,
      to: clean(m.to),
      subject: clean(m.subject),
      text: m.body,
      replyTo: `${local}+${m.tag}@${domain}`,
      headers: ref ? { "In-Reply-To": ref, References: ref } : {},
      attachments: (m.attachments ?? []).map((a) => ({ filename: clean(a.name), type: clean(a.mime) || "application/octet-stream", content: Buffer.from(a.bytes).toString("base64") })),
    }),
  });
  const answer = (await res.json().catch(() => ({}))) as { messageId?: string | null; error?: string; code?: string | null };
  if (!res.ok) throw new MailError(`The mail was not sent: ${answer.code ? `${answer.code} ` : ""}${answer.error ?? `the email worker answered ${res.status}`}`.slice(0, 300));
  return { account: from, messageId: answer.messageId ?? null };
}

/**
 * A note from the office itself to one person (today: a coach invited into a company), sent through the same worker
 * from `office@<domain>`, which takes no mail in. Not the co-founder's mail: no workspace's address, no package, no
 * journal entry of its own (the action that causes it journals that it went out). Without the worker nothing is sent.
 */
export const platformMailConfigured = () => Boolean(emailDomain() && sendWorker().url && sendWorker().secret);
export async function platformSend(m: { to: string; subject: string; body: string; name: string }) {
  const { url, secret } = sendWorker();
  const domain = emailDomain();
  if (!url || !secret || !domain) throw new MailError("Mail from the office is not set up on this server.");
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ from: { email: `office@${domain}`, name: clean(m.name).slice(0, 80) }, to: clean(m.to), subject: clean(m.subject), text: m.body }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new MailError(`The mail was not sent: the email worker answered ${res.status}`);
}

export async function workspaceForAddress(address: string) {
  const m = /^<?([^@<>\s]+)@([^@<>\s]+?)>?$/.exec(address.trim().toLowerCase());
  if (!m || m[2] !== emailDomain()) return null;
  const db = await getDb();
  const [ws] = await db.select().from(s.workspaces).where(eq(s.workspaces.inboxSlug, m[1].split("+")[0]));
  return ws ?? null;
}

// ---------- Google account ----------

const google = () => ({ id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET });
export const googleConfigured = () => Boolean(google().id && google().secret);
/** Read and organise mail, and send. Both are "restricted" scopes: Google reviews the app before it may go public. */
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.modify", "https://www.googleapis.com/auth/gmail.send"];

export function googleAuthUrl(redirectUri: string, state: string) {
  const q = new URLSearchParams({ client_id: google().id!, redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export class MailError extends Error {}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: google().id!, client_secret: google().secret!, ...params }) });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; id_token?: string; error_description?: string; error?: string };
  if (!res.ok || !json.access_token) throw new MailError(`Google refused the sign-in: ${json.error_description ?? json.error ?? res.status}`);
  return json;
}

/** Finishes the OAuth flow: stores the account with its encrypted refresh token. */
/**
 * Stores a Google account's sign-in. With `expect` it renews the sign-in of that mailbox only: an account signed in
 * under another address is refused before anything is stored, so a renewal never connects a second mailbox.
 */
export async function connectGoogle(workspaceId: string, connectedBy: string, code: string, redirectUri: string, sends: boolean, expect?: string) {
  const t = await tokenRequest({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!t.refresh_token) throw new MailError("Google did not return a refresh token. Remove the app's access in the Google account and connect again.");
  const profile = (await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { authorization: `Bearer ${t.access_token}` } })).json()) as { emailAddress?: string };
  if (!profile.emailAddress) throw new MailError("Could not read the Google account's address.");
  if (expect && profile.emailAddress.toLowerCase() !== expect.toLowerCase()) throw new MailError(`Signed in as ${profile.emailAddress.toLowerCase()}, not ${expect.toLowerCase()}. Sign in with the mailbox you want to connect again.`);
  const db = await getDb();
  const values = { provider: "google", email: profile.emailAddress.toLowerCase(), refreshTokenEnc: seal(t.refresh_token), connectedBy, sends };
  // The co-founder has one mailbox of its own; connecting another as its own makes the one before an archive.
  if (sends) await db.update(s.mailboxes).set({ sends: false }).where(and(eq(s.mailboxes.workspaceId, workspaceId), eq(s.mailboxes.sends, true)));
  const [row] = await db
    .insert(s.mailboxes)
    .values({ ...values, workspaceId })
    .onConflictDoUpdate({ target: [s.mailboxes.workspaceId, s.mailboxes.email], set: values })
    .returning();
  return row;
}

export async function mailboxesOf(workspaceId: string) {
  const db = await getDb();
  return db.select({ id: s.mailboxes.id, email: s.mailboxes.email, provider: s.mailboxes.provider, sends: s.mailboxes.sends, createdAt: s.mailboxes.createdAt }).from(s.mailboxes).where(eq(s.mailboxes.workspaceId, workspaceId)).orderBy(s.mailboxes.createdAt);
}

export async function removeMailbox(workspaceId: string, id: string) {
  const db = await getDb();
  const [row] = await db.delete(s.mailboxes).where(and(eq(s.mailboxes.id, id), eq(s.mailboxes.workspaceId, workspaceId))).returning();
  if (row?.provider === "google") {
    // Best effort: also withdraw our access at Google.
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(open(row.refreshTokenEnc))}`, { method: "POST" }).catch(() => {});
  }
  return row ?? null;
}

/** A fresh access token for a connected Google account (they last an hour). */
export async function googleAccessToken(refreshTokenEnc: string) {
  return (await tokenRequest({ refresh_token: open(refreshTokenEnc), grant_type: "refresh_token" })).access_token!;
}

async function gmail(workspaceId: string, account: string | undefined, path: string, init?: RequestInit, send = false) {
  const db = await getDb();
  const all = await db.select().from(s.mailboxes).where(eq(s.mailboxes.workspaceId, workspaceId)).orderBy(s.mailboxes.createdAt);
  // Sending only from a mailbox the human chose for it; reading from any.
  const boxes = send ? all.filter((b) => b.sends) : all;
  const box = account ? boxes.find((b) => b.email === account.toLowerCase()) : boxes[0];
  if (!box && send && all.length) throw new MailError(account && all.some((b) => b.email === account.toLowerCase()) ? `"${account}" is an archive only: you write only from the co-founder's own mailbox, which the human connects under Connections.` : "You have no mailbox of your own to write from. The human connects one under Connections.");
  if (!box) throw new MailError(account ? `No connected mail account "${account}". Use mail_accounts to see which exist.` : "No mail account is connected. Ask the human to connect one under Sources.");
  if (box.provider !== "google") throw new MailError("This mailbox belongs to a demo company: its mail is in the archive (mail_search, mail_read), and nothing is fetched or sent.");
  const { access_token } = await tokenRequest({ refresh_token: open(box.refreshTokenEnc), grant_type: "refresh_token" });
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { ...init, headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json", ...init?.headers } });
  if (!res.ok) throw new MailError(`Gmail answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return { json: (await res.json()) as Record<string, unknown>, account: box.email };
}

type Part = { mimeType?: string; filename?: string; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[]; headers?: { name: string; value: string }[] };
const header = (p: Part | undefined, name: string) => p?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
const decode = (data?: string) => (data ? Buffer.from(data, "base64url").toString("utf8") : "");
const walk = (p: Part | undefined): Part[] => (p ? [p, ...(p.parts ?? []).flatMap(walk)] : []);

export async function mailSearch(workspaceId: string, opts: { query?: string; limit?: number; account?: string }) {
  const q = new URLSearchParams({ maxResults: String(Math.min(opts.limit ?? 10, 25)), ...(opts.query ? { q: opts.query } : {}) });
  const { json, account } = await gmail(workspaceId, opts.account, `messages?${q}`);
  const ids = ((json.messages as { id: string }[]) ?? []).map((m) => m.id);
  const messages = await Promise.all(
    ids.map(async (id) => {
      const m = (await gmail(workspaceId, account, `messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`)).json as { threadId: string; snippet: string; labelIds?: string[]; payload?: Part };
      return { id, threadId: m.threadId, from: header(m.payload, "from"), subject: header(m.payload, "subject"), date: header(m.payload, "date"), unread: m.labelIds?.includes("UNREAD") ?? false, snippet: m.snippet };
    }),
  );
  return { account, messages };
}

export async function mailRead(workspaceId: string, id: string, account?: string) {
  const r = await gmail(workspaceId, account, `messages/${encodeURIComponent(id)}?format=full`);
  const m = r.json as { threadId: string; payload?: Part };
  const parts = walk(m.payload);
  const plain = parts.find((p) => p.mimeType === "text/plain" && !p.filename);
  const html = parts.find((p) => p.mimeType === "text/html" && !p.filename);
  const text = plain ? decode(plain.body?.data) : decode(html?.body?.data).replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return {
    account: r.account,
    id,
    threadId: m.threadId,
    from: header(m.payload, "from"),
    to: header(m.payload, "to"),
    subject: header(m.payload, "subject"),
    date: header(m.payload, "date"),
    messageId: header(m.payload, "message-id"),
    text: text.slice(0, 50000),
    attachments: parts.filter((p) => p.filename).map((p) => ({ filename: p.filename, mimeType: p.mimeType, size: p.body?.size, attachmentId: p.body?.attachmentId })),
  };
}

/** The message exactly as the mailbox holds it (RFC 822). */
export async function mailOriginal(workspaceId: string, id: string, account?: string) {
  const r = await gmail(workspaceId, account, `messages/${encodeURIComponent(id)}?format=raw`);
  const raw = r.json.raw as string | undefined;
  return raw ? new Uint8Array(Buffer.from(raw, "base64url")) : null;
}

/** Fetches one attachment's bytes from the mailbox. */
export async function mailAttachment(workspaceId: string, messageId: string, attachmentId: string, account?: string) {
  const r = await gmail(workspaceId, account, `messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`);
  const data = r.json.data as string | undefined;
  if (!data) throw new MailError("The attachment is empty or no longer available.");
  return new Uint8Array(Buffer.from(data, "base64url"));
}

const encodeHeader = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v).toString("base64")}?=`);
const clean = (v: string) => v.replace(/[\r\n]+/g, " ").trim();

/**
 * The addresses a mailbox may send as: its own and the aliases set up in it ("Send mail as"), each with the name it
 * shows. Read from the provider each time, never stored, so an alias taken away there is gone here too.
 */
export async function sendAsList(workspaceId: string, account?: string) {
  const r = await gmail(workspaceId, account, "settings/sendAs", undefined, true);
  const all = (r.json.sendAs as { sendAsEmail: string; displayName?: string; isPrimary?: boolean; verificationStatus?: string }[] | undefined) ?? [];
  return { account: r.account, addresses: all.filter((a) => a.isPrimary || a.verificationStatus === "accepted").map((a) => ({ email: a.sendAsEmail.toLowerCase(), name: a.displayName ?? "" })) };
}

export async function mailSend(workspaceId: string, m: { to: string; subject: string; body: string; replyTo?: { threadId: string; messageId?: string }; account?: string; from?: { email: string; name: string }; attachments?: { name: string; mime: string; bytes: Uint8Array }[] }) {
  const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64").replace(/(.{76})/g, "$1\r\n");
  const head = [...(m.from ? [`From: ${m.from.name ? `${encodeHeader(clean(m.from.name))} ` : ""}<${clean(m.from.email)}>`] : []), `To: ${clean(m.to)}`, `Subject: ${encodeHeader(clean(m.subject))}`, "MIME-Version: 1.0", ...(m.replyTo?.messageId ? [`In-Reply-To: ${clean(m.replyTo.messageId)}`, `References: ${clean(m.replyTo.messageId)}`] : [])];
  const text = ['Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", b64(new TextEncoder().encode(m.body))];
  const boundary = `cf-${randomUUID()}`;
  // A file's name: plain where it is ASCII, else as RFC 2231 says, which every mail program reads.
  const named = (name: string) => (/^[\x20-\x7e]*$/.test(name) ? `filename="${clean(name).replace(/["\\]/g, "_")}"` : `filename*=UTF-8''${encodeURIComponent(clean(name))}`);
  const lines = !m.attachments?.length
    ? [...head, ...text]
    : [
        ...head,
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        ...text,
        ...m.attachments.flatMap((a) => [`--${boundary}`, `Content-Type: ${clean(a.mime) || "application/octet-stream"}`, `Content-Disposition: attachment; ${named(a.name)}`, "Content-Transfer-Encoding: base64", "", b64(a.bytes)]),
        `--${boundary}--`,
      ];
  const raw = Buffer.from(lines.join("\r\n")).toString("base64url");
  const r = await gmail(workspaceId, m.account, "messages/send", { method: "POST", body: JSON.stringify({ raw, ...(m.replyTo ? { threadId: m.replyTo.threadId } : {}) }) }, true);
  return { account: r.account, id: r.json.id as string, threadId: r.json.threadId as string };
}
