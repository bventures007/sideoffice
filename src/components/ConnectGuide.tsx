"use client";

import { useActionState, useState } from "react";
import { createToken } from "@/app/(app)/actions";
import { demoNotice, toast } from "./ActionForm";
import { Check, Copy } from "lucide-react";
import { CopyButton, CopyField } from "./CopyField";

/** Chat apps: the human adds the connector in the app's settings, which no chat can do for them. */
const CHATS = ["claude", "chatgpt", "grok"] as const;
/** Agents with a computer of their own: they take one prompt with address and key and set themselves up. */
const AGENTS = ["openclaw", "claudecode", "codex", "hermes", "agent"] as const;
type Chat = (typeof CHATS)[number];
type Agent = (typeof AGENTS)[number];
type Kind = Chat | Agent;

/**
 * Where each chat app keeps its connectors, and a new chat in it. Addresses, not words: the menu path in words
 * is beside the button, because the providers move their settings around.
 */
const LINKS: Record<Chat, { settings: string; chat: string }> = {
  claude: { settings: "https://claude.ai/settings/connectors", chat: "https://claude.ai/new" },
  chatgpt: { settings: "https://chatgpt.com/#settings/Connectors/Advanced", chat: "https://chatgpt.com/" },
  grok: { settings: "https://grok.com/connectors", chat: "https://grok.com/" },
};

type Texts = {
  pick: string;
  chatTitle: string;
  agentTitle: string;
  names: Record<Kind, string>;
  subs: Record<Agent, string>;
  noConnectors: string;
  noConnectorsFirstDay: string;
  open: string;
  stepOpen: string;
  menus: Record<Chat, string>;
  chatgptNote: string;
  stepConnect: string;
  stepSay: string;
  openChat: string;
  agentLead: string;
  makePrompt: string;
  agentNote: string;
  agentPrompt: string;
  startFirst: string;
  startRegular: string;
  nextTitle: string;
  sendThis: string;
  sentDone: string;
  briefStuckShort: string;
  answerThere: string;
  toDesk: string;
  toDeskLocked: string;
  yourAi: string;
  showSteps: string;
  trouble: string;
  copySentence: string;
  showSentence: string;
  switchOn: string;
  briefWait: string;
  briefStuck: string;
  briefed: string;
  working: string;
  waiting: string;
  agentWaiting: string;
  connected: string;
  address: string;
  regular: string;
  note: string;
  worked: string;
  copy: string;
  teamTitle: string;
  teamHint: string;
  teamNone: string;
  /** Instead of the steps, where an AI in the cloud cannot reach the address. */
  outOfReach: { title: string; why: string; tunnel: string; domain: string; guide: string; own: string };
  /** Label of the name to give a member's connector in the AI. */
  teamName: string;
};

/**
 * Connecting, starting from what the person has in their head: which AI they use. A chat app gets its three
 * steps with a button straight to its connectors; an agent with a computer of its own gets one prompt with the
 * address and a key made on the spot, and sets itself up. On the first day (`live`) the page re-reads itself
 * and says when the AI has come.
 */
export function ConnectGuide({ mcpUrl, connector, t, team, initial, firstDay, live, start: given, setup, noCloudAi }: {
  mcpUrl: string;
  /** The connector's name in the AI; it replaces "{connector}" in the texts. */
  connector: string;
  /** The AI to open with, as the desk passes it. */
  initial?: string;
  t: Texts;
  /** The team members, each with its own address. */
  team: { name: string; connector: string; url: string }[];
  /** On the first day: there is no team yet and no list of accesses below, and the sentence to send asks for the setup. */
  firstDay?: boolean;
  /**
   * How far the founder's AI has come, for a status that changes while the page is open: an access exists
   * (`connected`), it has fetched its briefing (`briefed`), it called within the last minutes (`working`).
   */
  live?: { connected: boolean; briefed: boolean; working: boolean };
  /** The sentence to send instead of the first day's or the regular one (the setup while running alongside). */
  start?: string;
  /** While running alongside: no desk to unlock at the end, the desk is where the setup is watched. */
  setup?: boolean;
  /** Set where an AI in the cloud cannot reach this address (`noCloudAi`): the chat apps then say what is missing instead of their steps. */
  noCloudAi?: { guide: string | null } | null;
}) {
  const [kind, setKind] = useState<Kind | null>(([...CHATS, ...AGENTS] as string[]).includes(initial ?? "") ? (initial as Kind) : null);
  const fill = (text: string, ai?: string) => text.replaceAll("{connector}", connector).replaceAll("{ai}", ai ?? "");
  const start = given ?? fill(firstDay ? t.startFirst : t.startRegular);
  const [steps, setSteps] = useState(false);

  // Once the AI is connected, what is left is a short list with ticks: send the sentence, answer in the chat, then
  // the desk, which stays locked until the proposal is here and the founder said yes (the page then changes by
  // itself). It holds after a reload too, when the page no longer knows which AI was picked. A key made for an
  // agent keeps its prompt in view until the agent has come.
  if (live && live.connected && (live.briefed || !kind || (CHATS as readonly string[]).includes(kind)) && !steps) {
    const ai = kind ? t.names[kind] : t.yourAi;
    return (
      <div className="card flex flex-col gap-4 text-sm">
        <p className="text-base font-medium">{t.nextTitle}</p>
        <ol className="flex flex-col">
          <Step n={1} done>
            <p>{t.connected.replace(/\s*✓$/, "")}</p>
          </Step>
          <Step n={2} done={live.briefed}>
            {live.briefed ? <p>{t.sentDone}</p> : (
              <>
                <p>{t.sendThis}</p>
                <p className="whitespace-pre-wrap rounded-xl bg-mine p-3 text-on-mine">{start}</p>
                <CopyButton value={start} copy={t.copy} className="self-start" />
                <p className="text-xs text-mute">{t.briefStuckShort}</p>
              </>
            )}
          </Step>
          <Step n={3}>
            <p>{t.answerThere}</p>
            {live.briefed && <Live tone="ok" pulse={live.working} text={fill(live.working ? t.working : t.briefed, ai)} />}
          </Step>
          {!setup && <Step n={4}>
            <button type="button" disabled className="btn-primary self-start">{t.toDesk}</button>
            <p className="text-xs text-mute">{t.toDeskLocked}</p>
          </Step>}
        </ol>
        <button type="button" onClick={() => setSteps(true)} className="cursor-pointer self-start text-xs text-mute underline underline-offset-4 hover:text-ink">{t.showSteps}</button>
      </div>
    );
  }

  const agents = (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {AGENTS.map((k) => (
        <Tile key={k} onClick={() => setKind(k)} name={t.names[k]} sub={t.subs[k]} />
      ))}
    </div>
  );

  if (!kind) {
    // Simple first: the subscription most people already have. Agents that run on a computer of their own are
    // for those who know them, behind a click.
    return (
      <div className="flex flex-col gap-4 text-sm">
        <div>
          <p className="text-base font-medium">{t.pick}</p>
          <p className="mt-1 text-mute">{t.chatTitle}</p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {CHATS.map((k) => (
            <Tile key={k} onClick={() => setKind(k)} name={t.names[k]} />
          ))}
        </div>
        <p className="text-mute">{t.noConnectors}{firstDay && ` ${t.noConnectorsFirstDay}`}</p>
        <details className="border-t border-line pt-4">
          <summary className="cursor-pointer text-mute hover:text-ink">{t.agentTitle}</summary>
          {agents}
        </details>
      </div>
    );
  }

  const name = t.names[kind];
  const chat = (CHATS as readonly string[]).includes(kind);
  if (chat && noCloudAi) {
    return (
      <div className="card flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base font-medium">{name}</p>
          <button type="button" onClick={() => setKind(null)} className="cursor-pointer text-mute hover:text-ink">← {t.pick}</button>
        </div>
        <div role="status" className="flex flex-col gap-2 rounded-xl border border-warn p-3">
          <p className="font-medium">{fill(t.outOfReach.title, name)}</p>
          <p className="break-words">{fill(t.outOfReach.why, name).replaceAll("{address}", mcpUrl)}</p>
          <p>{t.outOfReach.tunnel}</p>
          <code className="self-start rounded-lg bg-mine px-2 py-1 text-xs text-on-mine">./docker/start.sh --tunnel</code>
          <p>{t.outOfReach.domain}</p>
          {noCloudAi.guide && <a href={noCloudAi.guide} target="_blank" rel="noreferrer" className="self-start underline underline-offset-4">{t.outOfReach.guide} ↗</a>}
        </div>
        <div>
          <p>{t.outOfReach.own}</p>
          {agents}
        </div>
      </div>
    );
  }
  const status = live && <Status connected={live.connected} t={t} waiting={fill(chat ? t.waiting : t.agentWaiting, name)} />;
  // After the sentence is sent: does the AI fetch its briefing, is it at it, or did it answer without the connector.
  const progress = live && (live.connected || !chat) && (
    live.briefed
      ? <Live tone="ok" pulse={live.working} text={fill(live.working ? t.working : t.briefed, name)} />
      : <div className="flex flex-col gap-1"><Live tone="warn" pulse text={fill(t.briefWait, name)} /><p className="text-xs text-mute">{fill(t.briefStuck, name)}</p></div>
  );
  return (
    <div className="card flex flex-col gap-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-medium">{name}</p>
        <button type="button" onClick={() => setKind(null)} className="cursor-pointer text-mute hover:text-ink">← {t.pick}</button>
      </div>
      {chat && setup ? (
        // While setting up, three lines: the button, the address, the sentence; everything that helps when it does not work behind one click.
        <ol className="flex flex-col">
          <Step n={1}>
            <p>{fill(t.stepOpen, name)}</p>
            <a href={LINKS[kind as Chat].settings} target="_blank" rel="noreferrer" className="btn-primary self-start">{fill(t.open, name)} ↗</a>
            <CopyField label={t.address} value={mcpUrl} copy={t.copy} />
          </Step>
          <Step n={2}>
            <p>{t.stepConnect}</p>
            {status}
          </Step>
          <Step n={3}>
            <p>{fill(t.stepSay, name)}</p>
            <SentenceCopy value={start} t={t} open={{ href: LINKS[kind as Chat].chat, label: fill(t.openChat, name) }} />
          </Step>
          <li>
            <details className="border-t border-line pt-3 text-xs text-mute">
              <summary className="cursor-pointer hover:text-ink">{t.trouble}</summary>
              <div className="mt-2 flex flex-col gap-2">
                <p>{t.menus[kind as Chat]}</p>
                {kind === "chatgpt" && <p className="text-warn">{t.chatgptNote}</p>}
                <p>{t.switchOn}</p>
                <p>{t.note}</p>
              </div>
            </details>
          </li>
        </ol>
      ) : (CHATS as readonly string[]).includes(kind) ? (
        <ol className="flex flex-col">
          <Step n={1}>
            <p>{fill(t.stepOpen, name)}</p>
            <a href={LINKS[kind as Chat].settings} target="_blank" rel="noreferrer" className="btn-primary self-start">{fill(t.open, name)} ↗</a>
            <CopyField label={t.address} value={mcpUrl} copy={t.copy} />
            <p className="text-xs text-mute">{t.menus[kind as Chat]}</p>
            {kind === "chatgpt" && <p className="text-xs text-warn">{t.chatgptNote}</p>}
          </Step>
          <Step n={2}>
            <p>{t.stepConnect}</p>
            {status}
          </Step>
          <Step n={3}>
            <p>{fill(t.stepSay, name)}</p>
            <p className="whitespace-pre-wrap rounded-xl bg-mine p-3 text-on-mine">{start}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={start} copy={t.copy} />
              <a href={LINKS[kind as Chat].chat} target="_blank" rel="noreferrer" className="btn">{fill(t.openChat, name)} ↗</a>
            </div>
            <p className="text-xs text-mute">{t.switchOn}</p>
            {progress}
          </Step>
        </ol>
      ) : (
        <AgentPrompt key={kind} name={name} mcpUrl={mcpUrl} start={start} t={t} fill={fill} status={live && (live.connected ? progress : status)} />
      )}
      {!firstDay && <details className="border-t border-line pt-4">
        <summary className="cursor-pointer font-medium">{t.teamTitle}</summary>
        <p className="mt-2 text-mute">{t.teamHint}</p>
        {team.length === 0 ? <p className="mt-2 text-mute">{t.teamNone}</p> : (
          <div className="mt-3 flex flex-col gap-3">
            {team.map((m) => (
              <div key={m.url} className="flex flex-col gap-2">
                <p className="font-medium">{m.name}</p>
                <CopyField label={t.teamName} value={m.connector} copy={t.copy} />
                <CopyField label={t.address} value={m.url} copy={t.copy} />
              </div>
            ))}
          </div>
        )}
      </details>}
      {(!firstDay || (chat && !setup)) && <div className="flex flex-col gap-2 border-t border-line pt-4 text-mute">
        {!firstDay && <p>{t.worked}</p>}
        {!firstDay && <p>{fill(t.regular)}</p>}
        {(CHATS as readonly string[]).includes(kind) && <p className="text-xs">{t.note}</p>}
      </div>}
    </div>
  );
}

/** One prompt for an agent that configures itself: the address, a key made for it on the spot, and what to do then. */
function AgentPrompt({ name, mcpUrl, start, t, fill, status }: { name: string; mcpUrl: string; start: string; t: Texts; fill: (text: string, ai?: string) => string; status: React.ReactNode }) {
  const [result, action, pending] = useActionState(createToken, null);
  const token = typeof result === "string" ? result : null;
  const prompt = token ? fill(t.agentPrompt).replaceAll("{address}", mcpUrl).replaceAll("{token}", token).replaceAll("{start}", start) : null;
  return (
    <div className="flex flex-col gap-3">
      <p>{fill(t.agentLead, name)}</p>
      {prompt ? (
        <>
          <p className="whitespace-pre-wrap break-words rounded-xl bg-mine p-3 font-mono text-xs text-on-mine">{prompt}</p>
          <CopyButton value={prompt} copy={t.copy} className="self-start" />
          <p className="text-xs text-mute">{t.agentNote}</p>
          {status}
        </>
      ) : (
        <form action={action} onSubmit={(e) => { const demo = demoNotice(); if (demo) { e.preventDefault(); toast(demo, "error"); } }} className="flex flex-col gap-2">
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="access" value="write" />
          <button className="btn-primary self-start" disabled={pending}>{t.makePrompt}</button>
          {result && typeof result === "object" && <p role="alert" className="text-danger">{result.error}</p>}
        </form>
      )}
    </div>
  );
}

function Tile({ name, sub, tag, onClick }: { name: string; sub?: string; tag?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="card flex cursor-pointer flex-col items-start gap-1 p-3 text-left hover:border-mute">
      <span className="font-medium">{name}</span>
      {sub && <span className="text-xs text-mute">{sub}</span>}
      {tag && <span className="mt-1 rounded-full bg-warn/15 px-2 py-0.5 text-[11px] text-warn">{tag}</span>}
    </button>
  );
}

function Step({ n, done, children }: { n: number; done?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 border-t border-line py-4 first:border-t-0 first:pt-0 last:pb-0">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${done ? "bg-ok/15 text-ok" : "bg-mine text-on-mine"}`}>{done ? "✓" : n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </li>
  );
}

function Status({ connected, waiting, t }: { connected: boolean; waiting: string; t: Texts }) {
  return connected ? <Live tone="ok" text={t.connected} /> : <Live tone="warn" pulse text={waiting} />;
}

function Live({ tone, pulse, text }: { tone: "ok" | "warn"; pulse?: boolean; text: string }) {
  return (
    <p className={`flex items-start gap-2 ${tone === "ok" ? "text-ok" : "text-mute"}`}>
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone === "ok" ? "bg-ok" : "bg-warn"} ${pulse ? "animate-pulse" : ""}`} />
      {text}
    </p>
  );
}

/**
 * The sentence the founder sends to their AI, as one big button: they need to copy it, not read it, so its text
 * waits behind a click.
 */
export function SentenceCopy({ value, t, open }: { value: string; t: Pick<Texts, "copySentence" | "showSentence">; open?: { href: string; label: string } }) {
  const [done, setDone] = useState(false);
  const write = () => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={write} className="btn-primary">{done ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {t.copySentence}</button>
        {open && <a href={open.href} target="_blank" rel="noreferrer" className="btn">{open.label} ↗</a>}
      </div>
      <details className="text-xs text-mute">
        <summary className="cursor-pointer hover:text-ink">{t.showSentence}</summary>
        <p className="mt-2 whitespace-pre-wrap rounded-xl bg-mine p-3 text-on-mine">{value}</p>
      </details>
    </div>
  );
}
