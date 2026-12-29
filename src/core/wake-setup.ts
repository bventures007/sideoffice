/**
 * How the AI behind an access can be woken, told in that AI's own terms. The platform cannot look into the AI; it
 * knows only the name the application gave when the founder approved it (`agent_tokens.clientName`). So this is a
 * small table of fixed texts per kind of application, with a default for any other, never a judgement of the AI and
 * never thought up (rule 11). Each entry says which way works there (an address that starts it, a schedule of its
 * own, or neither), what the AI does, and what it tells the founder. A schedule always begins with `desk_wake_check`,
 * so a round in which nothing waits costs one small call instead of a whole briefing.
 */

export type WakeWay = "webhook" | "schedule" | "none";

export type WakeSetup = { key: string; app: string; way: WakeWay; how: string; tellFounder: string };

/** The sentence a scheduled task in any AI runs: the short check first, the briefing only when something waits. */
export const wakeRoutine = (connector: string) =>
  `Use the connector "${connector}": call its tool "desk_wake_check". If nothing waits, stop. Otherwise call "briefing" and do what is due.`;

type Entry = { key: string; app: string; match: RegExp; way: WakeWay; how: (connector: string) => string; tellFounder: string };

/** In order: the first that matches the application's name wins, so the narrower names stand first. */
const ENTRIES: Entry[] = [
  {
    key: "claude_code",
    app: "Claude Code",
    match: /claude[\s_-]*code/i,
    way: "webhook",
    how: (c) => `A Claude Code routine can be started from outside by its API trigger: hand that address over with timetable_wake (url; where: the AI; name: the bot it wakes, not the routine; secret if you can read its token, else secretFrom: where the founder finds it), and you come as soon as the founder writes. Where there is none, a scheduled routine every hour that says: ${wakeRoutine(c)}`,
    tellFounder: "Set up a routine in Claude Code that starts me (its API trigger); I give you the steps and hand its address over. You confirm it on the desk, pasting its token there if I cannot read it (I say where it is).",
  },
  {
    key: "claude",
    app: "Claude",
    match: /claude|anthropic/i,
    way: "schedule",
    how: (c) => `Claude has no address that starts you from outside. Keep a scheduled task in Claude that runs every hour and says: ${wakeRoutine(c)}`,
    tellFounder: "Create a scheduled task in Claude that runs every hour with the sentence I give you; then I pick up what you write on the desk within the hour.",
  },
  {
    key: "codex",
    app: "Codex",
    match: /codex/i,
    way: "schedule",
    how: (c) => `In the Codex app keep a scheduled task that runs every hour while the app is open: ${wakeRoutine(c)} In the Codex CLI or IDE there is none: call desk_wake_check at the start of every session, and ask the founder to add that line to AGENTS.md.`,
    tellFounder: "In the Codex app, create an hourly scheduled task with the sentence I give you. It runs only while the app is open.",
  },
  {
    key: "chatgpt",
    app: "ChatGPT",
    match: /chatgpt|openai/i,
    way: "schedule",
    how: (c) => `ChatGPT cannot be started from outside. Where it offers scheduled tasks, keep one that runs every hour: ${wakeRoutine(c)}`,
    tellFounder: "Create a scheduled task in ChatGPT that runs every hour with the sentence I give you, if your plan offers scheduled tasks.",
  },
  {
    key: "grok",
    app: "Grok",
    match: /grok|xai/i,
    way: "webhook",
    how: (c) => `A Grok routine can be started by its webhook trigger: hand that address over with timetable_wake (url; where: the AI; name: the bot it wakes, not the routine; secret if you can read it, else secretFrom: where the founder finds it, e.g. "Grok › Tasks › <routine> › Trigger"), and you come as soon as the founder writes. Until then, a routine every hour that says: ${wakeRoutine(c)}`,
    tellFounder: "Give my Grok routine a webhook trigger; I hand its address over. You confirm it on the desk and paste the trigger's secret there, since I cannot read it (I say where it is).",
  },
];

const OTHER: Entry = {
  key: "other",
  app: "your AI",
  match: /$^/,
  way: "none",
  how: (c) => `If your application can start you from a webhook, hand its address over with timetable_wake (url; where: the AI; name: the bot it wakes, not the routine; secret if you can read it, else secretFrom: where the founder finds it). If it can run a scheduled task, keep one that runs every hour: ${wakeRoutine(c)} If it can do neither, you are here only when the founder talks to you: say so once.`,
  tellFounder: "Tell me whether your AI can start me from a webhook or run a scheduled task; I set it up with you.",
};

/** The entry for an application's name, or the default. */
export function wakeSetupFor(clientName: string | null | undefined, connector: string): WakeSetup {
  const e = ENTRIES.find((x) => clientName && x.match.test(clientName)) ?? OTHER;
  return { key: e.key, app: e.app, way: e.way, how: e.how(connector), tellFounder: e.tellFounder };
}

/** The kinds of application this table knows, for tests and the documentation. */
export const WAKE_SETUP_KEYS = [...ENTRIES.map((e) => e.key), OTHER.key];
