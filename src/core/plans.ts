import { selfHost } from "./self-host";

/**
 * The packages: Free and Pro. One list for what the pricing page says and for what the platform enforces, so the two
 * cannot drift apart. Enforced in `ops/plans.ts` (`planUsage`, `planGate`, `historyStart`) and `companyOpen`; the
 * advisor's monthly amount by `advisorAllowance`. Set by the owner on 2026-12-22 (before: Start, Solo 29 and Pro 79).
 * What is the same in both (every procedure, any AI, all rules, writing the journal, the manual backup) is
 * deliberately not a field: it must never become a limit.
 */
/** Every amount below is the account's: all companies of one person share it (`planAccount`). */
export type Plan = {
  key: "start" | "pro";
  /** What people and agents read; `key` is only what is stored. */
  name: string;
  /** Per month, net: this many euro in the euro area, this many US dollars everywhere else. 0 is free for good. */
  price: number;
  /** Companies of one person, their own included. Null here and below: no limit. */
  workspaces: number | null;
  /** How many days back the journal and histories can be read. What is older is kept and is in every backup. */
  historyDays: number | null;
  /** AIs let in at a time. */
  agents: number | null;
  /** New objects (orders, invoices, …) per month. At the ceiling deliveries are still stored; only turning them into objects pauses. */
  objects: number;
  sources: number;
  mailboxes: number;
  /** Credits that come with the package every month and lapse at its end. See `CREDITS`. */
  credits: number;
  storageGb: number;
  /**
   * The most the advisor may cost us per calendar month, in US dollars at the provider's prices (`ADVISOR`). It thinks
   * on the platform's key, so this is our purchase cost; above it the advisor rests until the next month.
   */
  advisorMonthly: number;
  /** Thorough checks of the whole setup per day, on the larger model; ordinary questions are not counted here. */
  advisorChecks: number;
  /**
   * Mails a month the co-founder sends from its own address (`mail.addressSend`) at no charge; beyond them credits
   * pay (`CREDITS.uses.address_mail`). An answer to a mail that came in never counts; a connected mailbox never does.
   */
  addressMails: number;
};

/**
 * What Pro costs once early pricing ends, in euro or US dollars as `Plan.price`. `price` is the early price, and whoever takes Pro at it keeps it
 * (promised on the pricing page; set by the owner on 2026-12-22, before: 29 euro).
 */
export const PRO_REGULAR_PRICE = 29;

export const PLANS: Plan[] = [
  // Free is the whole office with every AI, for one company: one grows into Pro by using it, not by hitting a locked door.
  { key: "start", name: "Free", price: 0, workspaces: 1, historyDays: 14, agents: null, objects: 200, sources: 1, mailboxes: 1, credits: 10, storageGb: 1, advisorMonthly: 0.5, advisorChecks: 1, addressMails: 100 },
  // Sized so that an account using all of it costs us less than the early price: at most about 3 dollars of credits, 2 of
  // the advisor and well under 1 of storage. Set by the owner on 2026-12-22. Shared by all companies of the account.
  { key: "pro", name: "Pro", price: 9, workspaces: null, historyDays: null, agents: null, objects: 5000, sources: 5, mailboxes: 3, credits: 75, storageGb: 25, advisorMonthly: 2, advisorChecks: 2, addressMails: 1000 },
];

/**
 * Credits pay for what the co-founder sends out or buys in for the human and that costs us money per piece,
 * and for nothing else. One currency for all of it, so a new service is a new line in `uses` and not a new
 * kind of limit. Among them: a WhatsApp message the platform sends of its own accord (an answer
 * within 24 hours of the human's own message is free, because it is free for us), and a picture of a stage of
 * the customer journey drawn by an image model (two credits: at medium quality with a reference picture it costs
 * us several cents). Never for volume,
 * features, rules or the journal. Bought credits do not lapse and are used after the monthly ones. With
 * none left nothing is lost: what would have gone out waits on the desk.
 * A credit is worth about 8 cents at the pack's price; price a new service from what it costs us.
 * The credit account is `credit_entries` (`ops.creditSpend`, `ops.creditGrant`); there is no payment yet.
 * Some services cost what they use rather than a fixed amount (`byCost`): a worker on the platform's key pays one
 * credit for every `usdPerCredit` US dollars the model cost us, rounded up per run, which at the pack's price
 * leaves about half for us.
 * Mail from the co-founder's own address costs us a fraction of a cent, so beyond the package's `addressMails` one
 * credit pays for `mailsPerCredit` of them, booked with the first of each lot (about half is ours again).
 */
export const CREDITS = { uses: { whatsapp: 1, journey_picture: 2, address_mail: 1 }, mailsPerCredit: 100, byCost: { worker: { usdPerCredit: 0.04 } }, pack: { credits: 500, price: 39 } };
export type CreditUse = keyof typeof CREDITS.uses | keyof typeof CREDITS.byCost;

/**
 * A new account tries Pro for a while, without payment details, and then falls back to its own package. Nothing is
 * taken away when it does: only new things above the smaller package's limits wait. The credits of the trial are
 * fewer than Pro's own, because every one of them costs us money.
 */
export const TRIAL = { plan: "pro" as const, days: 14, credits: 25 };

/** What brings a person to Pro: a limit they met, or a place that offers it. Each has its words in `t.pro.reasons`. */
export const PRO_REASONS = ["companies", "mailboxes", "sources", "storage", "objects", "history", "credits", "agents", "trial", "settings"] as const;
export type ProReason = (typeof PRO_REASONS)[number];
export const proReasonOf = (value: unknown): ProReason | null => (PRO_REASONS as readonly unknown[]).includes(value) ? (value as ProReason) : null;

/** From which share of a month's objects or of the storage on Free says so, and how many days before its end a trial does. */
export const PRO_NOTICE = { nearShare: 0.8, trialDays: 3 };

/** The package behind a stored key. `solo` is the 29 euro package from before 2026-12-22: those accounts have Pro. */
export const planOf = (key: string) => PLANS.find((p) => p.key === (key === "solo" ? "pro" : key)) ?? PLANS[0];

/**
 * A self-hosted server (rule 44) has no packages: whoever runs it pays for what it uses. Everything that asks for an
 * amount gets no end here, in one place; as JSON that reads `null`, which has always meant no limit.
 */
const SELF_HOSTED: Plan = { key: "pro", name: "Self-hosted, no limits", price: 0, workspaces: null, historyDays: null, agents: null, objects: Infinity, sources: Infinity, mailboxes: Infinity, credits: Infinity, storageGb: Infinity, advisorMonthly: Infinity, advisorChecks: Infinity, addressMails: Infinity };

/** The package that holds for an account right now: the trial while it runs, else its own. */
export function effectivePlan(ws: { plan: string; trialUntil: Date | null }, now = new Date()): Plan & { trialUntil: Date | null } {
  if (selfHost()) return { ...SELF_HOSTED, trialUntil: null };
  const own = planOf(ws.plan);
  const trial = planOf(TRIAL.plan);
  if (ws.trialUntil && ws.trialUntil > now && trial.key !== own.key) return { ...trial, credits: Math.max(TRIAL.credits, own.credits), trialUntil: ws.trialUntil };
  return { ...own, trialUntil: null };
}
