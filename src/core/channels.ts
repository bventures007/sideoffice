/**
 * Messaging channels: the human talks to the co-founder's desk from outside the app.
 * This module owns the channel tables and the WhatsApp Cloud API calls. It does not import ops.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNotNull } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import type { Locale } from "@/i18n/locales";
import { messages } from "./messages";

const env = () => ({
  phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  token: process.env.WHATSAPP_ACCESS_TOKEN,
  appSecret: process.env.WHATSAPP_APP_SECRET,
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
  number: process.env.WHATSAPP_NUMBER?.replace(/\D/g, ""),
  template: process.env.WHATSAPP_TEMPLATE,
  api: process.env.WHATSAPP_API_VERSION ?? "v21.0",
});

export const whatsappConfigured = () => {
  const e = env();
  return Boolean(e.phoneId && e.token && e.appSecret && e.verifyToken && e.number);
};
export const whatsappVerifyToken = () => env().verifyToken;
/** The number humans write to, digits only, for a link that opens the chat. */
export const whatsappNumber = () => env().number ?? null;

export const appUrl = () => process.env.APP_URL ?? (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000");

/** Meta signs every webhook body with the app secret. */
export function validSignature(body: string, header: string | null) {
  const secret = env().appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(body).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return want.length === got.length && timingSafeEqual(want, got);
}

// ---------- Linking ----------

const CODE = /CF-[A-HJ-NP-Z2-9]{6}/;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes

/** Starts (or restarts) linking: a short code the human sends from their phone within 15 minutes. */
export async function startLink(workspaceId: string, userId: string, kind = "whatsapp") {
  const db = await getDb();
  const code = "CF-" + Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  await db.delete(s.channels).where(and(eq(s.channels.workspaceId, workspaceId), eq(s.channels.userId, userId), eq(s.channels.kind, kind)));
  await db.insert(s.channels).values({ workspaceId, userId, kind, linkCode: code, codeExpiresAt: new Date(Date.now() + 15 * 60000) });
  return code;
}

export const linkUrl = (code: string, locale?: Locale | null) => `https://wa.me/${env().number}?text=${encodeURIComponent(`${messages(locale).waConnect} ${code}`)}`;

/** Completes linking when a message carrying a valid code arrives. One phone number belongs to one workspace. */
export async function linkByCode(text: string, address: string, kind = "whatsapp") {
  const code = CODE.exec(text.toUpperCase())?.[0];
  if (!code) return null;
  const db = await getDb();
  const [pending] = await db.select().from(s.channels).where(and(eq(s.channels.kind, kind), eq(s.channels.linkCode, code), gt(s.channels.codeExpiresAt, new Date())));
  if (!pending) return null;
  // The number leaves wherever it was linked before; the caller journals that in each workspace it left.
  const left = await db.delete(s.channels).where(and(eq(s.channels.kind, kind), eq(s.channels.address, address))).returning({ workspaceId: s.channels.workspaceId });
  const [row] = await db
    .update(s.channels)
    .set({ address, linkCode: null, codeExpiresAt: null, linkedAt: new Date(), lastInboundAt: new Date() })
    .where(eq(s.channels.id, pending.id))
    .returning();
  return row && { ...row, left: [...new Set(left.map((l) => l.workspaceId))].filter((w) => w !== row.workspaceId) };
}

export async function channelByAddress(address: string, kind = "whatsapp") {
  const db = await getDb();
  const [row] = await db.select().from(s.channels).where(and(eq(s.channels.kind, kind), eq(s.channels.address, address), isNotNull(s.channels.linkedAt)));
  return row ?? null;
}

export async function channelsOf(workspaceId: string) {
  const db = await getDb();
  return db.select().from(s.channels).where(eq(s.channels.workspaceId, workspaceId));
}

export async function removeChannel(workspaceId: string, id: string) {
  const db = await getDb();
  const [row] = await db.delete(s.channels).where(and(eq(s.channels.id, id), eq(s.channels.workspaceId, workspaceId))).returning();
  return row ?? null;
}

export async function touchInbound(id: string) {
  const db = await getDb();
  await db.update(s.channels).set({ lastInboundAt: new Date() }).where(eq(s.channels.id, id));
}

export async function itemForMessage(externalId: string, workspaceId: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.channelMessages).where(and(eq(s.channelMessages.externalId, externalId), eq(s.channelMessages.workspaceId, workspaceId)));
  return row?.itemId ?? null;
}

// ---------- Sending ----------

export type Outgoing = { text: string; buttons?: { id: string; title: string }[] } | { template: string; language: string; param: string };

async function send(to: string, msg: Outgoing): Promise<string | null> {
  const e = env();
  const payload =
    "template" in msg
      ? { type: "template", template: { name: msg.template, language: { code: msg.language }, components: [{ type: "body", parameters: [{ type: "text", text: msg.param.slice(0, 200) }] }] } }
      : msg.buttons?.length
        ? {
            type: "interactive",
            interactive: {
              type: "button",
              body: { text: msg.text.slice(0, 1024) },
              action: { buttons: msg.buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) },
            },
          }
        : { type: "text", text: { body: msg.text.slice(0, 4096) } };
  const res = await fetch(`https://graph.facebook.com/${e.api}/${e.phoneId}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${e.token}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, ...payload }),
  });
  if (!res.ok) {
    console.error("whatsapp send failed", res.status, (await res.text()).slice(0, 300));
    return null;
  }
  const json = (await res.json()) as { messages?: { id: string }[] };
  return json.messages?.[0]?.id ?? null;
}

export async function sendWhatsApp(to: string, msg: Outgoing) {
  if (!whatsappConfigured()) return null;
  try {
    return await send(to, msg);
  } catch (e) {
    console.error("whatsapp send failed", e);
    return null;
  }
}

/** A plain message to every linked human of the workspace, e.g. the co-founder's result report. */
/** A message outside the 24-hour window is a template, and a template costs money: `can` is asked before, `paid` books it after. */
export type Pay = { can: () => Promise<boolean>; paid: () => Promise<unknown> };

export async function notifyText(workspaceId: string, text: string, title: string, locale?: Locale | null, pay?: Pay) {
  if (!whatsappConfigured()) return 0;
  let reached = 0;
  for (const ch of (await channelsOf(workspaceId)).filter((c) => c.kind === "whatsapp" && c.address && c.linkedAt)) {
    const open = ch.lastInboundAt && ch.lastInboundAt.getTime() > Date.now() - 24 * 3600000;
    const msg: Outgoing | null = open ? { text } : env().template && (!pay || (await pay.can())) ? { template: env().template!, language: messages(locale).locale, param: title } : null;
    if (!msg || !(await sendWhatsApp(ch.address!, msg))) continue;
    reached++;
    if (!open) await pay?.paid();
  }
  return reached;
}

type Item = { id: string; workspaceId: string; kind: string; title: string; body: string; form: unknown };

/**
 * Tells the linked humans about a new desk item. Approvals get buttons; anything with a form links to the app.
 * Outside WhatsApp's 24-hour window only the approved template may be sent. Returns how many were reached.
 */
export async function notifyItem(item: Item, locale?: Locale | null, pay?: Pay) {
  if (!whatsappConfigured()) return 0;
  const m = messages(locale);
  let reached = 0;
  for (const ch of (await channelsOf(item.workspaceId)).filter((c) => c.kind === "whatsapp" && c.address && c.linkedAt)) {
    const open = ch.lastInboundAt && ch.lastInboundAt.getTime() > Date.now() - 24 * 3600000;
    const head = `*${m.item[item.kind as keyof typeof m.item] ?? item.kind}*\n${item.title}${item.body ? `\n\n${item.body}` : ""}`;
    let msg: Outgoing | null;
    if (!open) msg = env().template && (!pay || (await pay.can())) ? { template: env().template!, language: m.locale, param: item.title } : null;
    else if (item.form) msg = { text: `${head}\n\n${m.waAnswerInApp} ${appUrl()}/desk` };
    else if (item.kind === "approval") msg = { text: head, buttons: [{ id: `done:${item.id}`, title: m.waApprove }, { id: `declined:${item.id}`, title: m.waDecline }] };
    else if (item.kind === "request") msg = { text: `${head}\n\n${m.waReplyHint}` };
    else msg = { text: head };
    const sentId = msg && (await sendWhatsApp(ch.address!, msg));
    if (!sentId) continue;
    reached++;
    if (!open) await pay?.paid();
    const db = await getDb();
    await db.insert(s.channelMessages).values({ externalId: sentId, workspaceId: item.workspaceId, itemId: item.id }).onConflictDoNothing();
  }
  return reached;
}
