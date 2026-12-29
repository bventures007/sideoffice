/** What happens when a WhatsApp message arrives. Returns the replies to send; the route does the sending. */
import { appUrl, channelByAddress, itemForMessage, linkByCode, touchInbound, type Outgoing } from "./channels";
import { messages } from "./messages";
import * as ops from "./ops";

export type Inbound = {
  from: string;
  id: string;
  type: string;
  text?: { body: string };
  interactive?: { button_reply?: { id: string } };
  button?: { payload?: string };
  context?: { id?: string };
};

/** Pulls the messages out of a webhook body. Delivery receipts and everything else are ignored. */
export function inboundMessages(body: unknown): Inbound[] {
  const entries = (body as { entry?: { changes?: { value?: { messages?: Inbound[] } }[] }[] })?.entry ?? [];
  return entries.flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.messages ?? []);
}

export async function handleInbound(m: Inbound): Promise<Outgoing[]> {
  const text = m.text?.body?.trim() ?? "";

  // 1. A linking code connects this number, whoever it belonged to before.
  if (text) {
    const linked = await linkByCode(text, m.from);
    if (linked) {
      const ctx = await ops.ctxForUser(linked.workspaceId, linked.userId);
      await ops.channelLinked(ctx, linked.left);
      return [{ text: messages(ctx.locale).waLinked }];
    }
  }

  const channel = await channelByAddress(m.from);
  if (!channel) return [{ text: messages().waUnknown(appUrl()) }];
  await touchInbound(channel.id);
  const ctx = await ops.ctxForUser(channel.workspaceId, channel.userId);
  const t = messages(ctx.locale);
  // The message itself is a source like any other, kept as it arrived. The platform acts on it right away
  // (task, answer, approval), so it does not wait in the co-founder's intake.
  await ops.rawIngest({ ...ctx, actor: "source:whatsapp" }, "whatsapp", m, { note: m.type });

  // 2. A button: approve or decline a specific desk item.
  const pressed = m.interactive?.button_reply?.id ?? m.button?.payload;
  if (pressed) {
    const [status, itemId] = pressed.split(":");
    if ((status === "done" || status === "declined") && itemId) return [{ text: await resolve(ctx, itemId, status, "", t) }];
  }
  if (m.type === "audio") return [{ text: t.waVoice }];
  if (!text) return [];

  // 3. A reply to one of our messages answers that desk item.
  const itemId = m.context?.id ? await itemForMessage(m.context.id, channel.workspaceId) : null;
  if (itemId) {
    const item = await ops.itemGet(channel.workspaceId, itemId);
    if (item?.form) return [{ text: `${t.waAnswerInApp} ${appUrl()}/desk` }];
    return [{ text: await resolve(ctx, itemId, "done", text, t) }];
  }

  // 4. Anything else is a task for the co-founder.
  const [title, ...rest] = text.split("\n");
  await ops.itemCreate(ctx, { direction: "to_agent", kind: "task", title: title.slice(0, 200), body: rest.join("\n").trim() });
  return [{ text: t.waReceived }];
}

async function resolve(ctx: ops.Ctx, itemId: string, status: "done" | "declined", response: string, t: ReturnType<typeof messages>) {
  try {
    const item = await ops.itemResolve(ctx, itemId, status, response);
    return status === "done" ? t.waDone(item.title) : t.waDeclined(item.title);
  } catch (e) {
    if (e instanceof ops.OpsError) return t.waGone;
    throw e;
  }
}
