import type { Dict } from "@/i18n";
import type { listAgentTokens, roleList, workerGet } from "@/core/ops";

type Token = Awaited<ReturnType<typeof listAgentTokens>>[number];
type Role = Awaited<ReturnType<typeof roleList>>[number];
type Worker = Awaited<ReturnType<typeof workerGet>>;

/**
 * Who works for a member, said in one line, the same on the Team page, the Office's tiles and a member's own page:
 * the co-founder along, a subscription as a bot of its own, an AI employee of ours or on the human's key, or by hand.
 */
export function memberWho({ t, when, now, tokens, workers }: { t: Dict; when: (d: Date) => string; now: number; tokens: Token[]; workers: Map<string, Worker> }) {
  const x = t.team;
  // The AI subscriptions the human connected, told apart by the name the application gave when it was approved.
  const appOf = (k: { name: string; clientName: string | null }) => {
    const said = `${k.clientName ?? ""} ${k.name}`.toLowerCase();
    const guide = /claude|anthropic/.test(said) ? "claude" as const : /chatgpt|openai/.test(said) ? "chatgpt" as const : /grok|xai/.test(said) ? "grok" as const : null;
    return { key: guide ?? (k.clientName || k.name).toLowerCase(), label: guide ? t.connect.guide.names[guide] : k.clientName || k.name, guide };
  };
  const whoOf = (r: Role) => {
    const wk = workers.get(r.key);
    const wx = x.worker;
    const ownToken = tokens.find((k) => k.roleKey === r.key || k.id === r.tokenId);
    const ownApp = ownToken ? appOf(ownToken) : null;
    const along = r.way === "connected" && !ownToken;
    const ours = r.way === "worker" && wk?.source === "platform";
    const seen = ownToken?.lastUsedAt ? now - ownToken.lastUsedAt.getTime() : null;
    const live = Boolean(ownToken?.lastUsedAt && now - ownToken.lastUsedAt.getTime() < 5 * 60000);
    const who =
      r.way === "by_hand" ? { label: r.thinker ? x.who.byHandIn(r.thinker) : x.who.byHand, tone: "bg-mute", note: x.who.byHandNote }
      : r.way === "worker" ? { label: wk?.source === "platform" && wk.tier ? x.who.ours(wx.tiers[wk.tier].name) : x.who.ownKey(wk?.model ?? ""), tone: "bg-ok", note: wk?.source === "platform" ? x.who.oursNote : x.who.ownKeyNote }
      : ownApp ? { label: x.app.title(ownApp.label), tone: seen === null ? "bg-danger" : seen < 86_400_000 ? "bg-ok" : "bg-warn", note: ownToken?.lastUsedAt ? (live ? x.activeNow : x.app.seen(when(ownToken.lastUsedAt))) : x.app.never }
      : { label: x.who.along, tone: "bg-ok", note: x.who.alongNote };
    return { wk, wx, ownToken, ownApp, along, ours, who };
  };
  return { appOf, whoOf };
}
