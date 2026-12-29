/**
 * The rule library: what a business decides for itself. A value is a number (or a row of numbers) with a unit;
 * a behaviour is a sentence that holds. Skills from the library say how work is done; rules say what this
 * company wants. They are kept apart so that a skill's text can follow the library while the company's
 * decisions stay its own. A rule comes along with the skills that name it.
 */
import { GROWTH_RULES } from "./pack-growth";
import type { Packed } from "./packs";
import type { Locale } from "@/i18n/locales";
import type { KpiCategory } from "./kpi-templates";

type L = Record<Locale, string>;

/**
 * A hard rule: a condition on one field of the objects of one contract, and what follows when it is met.
 * `gt` and `lt` compare with the rule's own value, so changing the value moves the limit; `eq` and `ne` compare
 * with `equals`; `missing` needs nothing. `when` narrows the rule to some objects, `unless` exempts some.
 * What follows: the object is refused (`reject`), it needs the id of an approval the human said yes to in
 * `approvalField` (`approval`), or it is stored and the human is told (`notify`).
 */
export const RULE_OPS = ["gt", "lt", "eq", "ne", "missing"] as const;
export const RULE_EFFECTS = ["approval", "reject", "notify"] as const;
/**
 * A counting rule: at most as many journal entries of one type (a name, or a family ending in ".*") about the
 * same key of kind `per` within `days` as the rule's value says. Because every action is a journal entry with
 * its keys, this limits actions: the next one is refused (`reject`), or done and the human told (`notify`).
 */
/**
 * A counting rule: at most `value` entries of `type` about the same key of kind `per` within `days`. With `with`, it
 * holds only for an action that also carries a key of that kind and counts only entries that carried one (mails that
 * name an outreach, not every answer in a conversation).
 */
export type CountCheck = { count: true; type: string; per: string; days: number; effect: "reject" | "notify"; with?: string };
export const isCount = (check: AnyCheck | null | undefined): check is CountCheck => Boolean(check && "count" in check);
export const typeMatches = (pattern: string, type: string) => (pattern.endsWith(".*") ? type.startsWith(pattern.slice(0, -1)) : pattern === type);

/**
 * A sum rule: when an object of `contract` is saved, add its `field` to the same-named amounts of the objects
 * of `over.contract` that share a key of kind `per` with it (open invoices of the same customer), and compare
 * with a limit. The limit is the rule's value for everyone, unless the object of `limitFrom.contract` with that
 * key carries its own in `limitFrom.field` (the customer's credit limit).
 */
export type SumCheck = {
  sum: true;
  contract: string;
  field: string;
  over: { contract: string; field: string; when?: Record<string, unknown[]> };
  per: string;
  limitFrom?: { contract: string; field: string };
  when?: Record<string, unknown[]>;
  unless?: Record<string, unknown[]>;
  effect: (typeof RULE_EFFECTS)[number];
  approvalField?: string;
  /** How the budget view reads what this rule adds up; changes nothing about what is enforced. */
  view?: MoneyView;
};
/**
 * What a budget view needs to tell apart in the amounts a sum rule counts. `spent`: which of them have gone
 * out (a condition on the object, or a field of its own holding the amount paid so far); the rest of what
 * counts is committed. `planned`: the objects that are only a plan and do not count yet.
 */
export type MoneyView = { spent?: { when?: Record<string, unknown[]>; field?: string }; planned?: Record<string, unknown[]>; /** Spans the categories: a ceiling on the month as a whole, shown above them and never added to them. */ all?: true };
/** A stored rule from before the view existed reads like the library's rule of the same key. */
export const moneyView = (key: string, check: SumCheck): MoneyView => {
  const lib = RULE_TEMPLATES.find((t) => t.key === key)?.check;
  return check.view ?? (isSum(lib) ? lib.view : undefined) ?? {};
};
/** The key of the rule that is the budget of one category of expenses. */
export const budgetKey = (category: string) => `spend_${category}_month`;
/** The check of a budget for one category: the expenses of that category in one month, added up. */
export const categoryCheck = (category: string): SumCheck => ({ sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { category: [category], status: ["approved", "spent"] } }, per: "month", when: { category: [category] }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: { spent: { when: { status: ["spent"] } }, planned: { status: ["planned"] } } });
/** The category a budget's check is about, where it is about one. */
export const categoryOf = (check: AnyCheck | null | undefined) => (isSum(check) && check.when?.category?.length === 1 ? String(check.when.category[0]) : null);

/** The rule that holds a project to its budget: its limit is on the project, not in the rule. */
export const PROJECT_BUDGET_RULE = "spend_project";
/** The rule that caps a month as a whole, across the categories. */
export const MONTH_CAP_RULE = "spend_month";
export const isSum = (check: AnyCheck | null | undefined): check is SumCheck => Boolean(check && "sum" in check);
export type AnyCheck = RuleCheck | CountCheck | SumCheck;

export type RuleCheck = {
  contract: string;
  field: string;
  op?: (typeof RULE_OPS)[number];
  equals?: string;
  when?: Record<string, unknown[]>;
  unless?: Record<string, unknown[]>;
  effect?: (typeof RULE_EFFECTS)[number];
  approvalField?: string;
};

export const among = (data: Record<string, unknown>, cond?: Record<string, unknown[]>) => Object.entries(cond ?? {}).every(([field, values]) => values.some((v) => String(v) === String(data[field] ?? "")));
export const exempt = (data: Record<string, unknown>, cond?: Record<string, unknown[]>) => Object.entries(cond ?? {}).some(([field, values]) => values.some((v) => String(v) === String(data[field] ?? "")));

/** Does this object meet the rule's condition? Pure, so the same test serves saving and the trial run. */
export function ruleMet(check: RuleCheck, value: RuleValue | null | undefined, data: unknown): boolean {
  const d = (data ?? {}) as Record<string, unknown>;
  if (!among(d, check.when) || exempt(d, check.unless)) return false;
  const v = d[check.field];
  const limit = typeof value === "number" ? value : Number(check.equals);
  switch (check.op ?? "gt") {
    case "gt": return typeof v === "number" && Number.isFinite(limit) && v > limit;
    case "lt": return typeof v === "number" && Number.isFinite(limit) && v < limit;
    case "eq": return v != null && String(v) === String(check.equals ?? "");
    case "ne": return String(v ?? "") !== String(check.equals ?? "");
    case "missing": return v == null || v === "" || (Array.isArray(v) && v.length === 0);
  }
}

export type RuleValue = number | number[];
export type RuleTemplate = Packed & { key: string; area: KpiCategory; kind: "value" | "behaviour"; title: L; text: L; value?: RuleValue; unit?: string; skills: string[]; check?: AnyCheck; /** A budget's short name on the Budget page; the title says the rule. */ label?: L; /** Never comes by itself, also when it is for all work: a company takes it on purpose. */ onRequest?: true };

/** An expense is a plan, then approved, then spent: what counts against a category is the last two. */
const EXPENSE_VIEW: MoneyView = { spent: { when: { status: ["spent"] } }, planned: { status: ["planned"] } };

export const RULE_TEMPLATES: RuleTemplate[] = [
  ...GROWTH_RULES,
  // Money. A category is a sum rule over the expenses of one month: what takes the month above the value needs the
  // human's yes. Zero means nothing is spent without asking. A co-founder is a team of agents and can decide a
  // hundred small things in a night, so a limit per case is not enough: the budgets cap the month, the limit per day stops a bad night.
  {
    pack: "all", key: "spend_tools_month", label: { en: "Tools and subscriptions", de: "Tools und Abos" }, area: "steering", kind: "value", value: 0, unit: "€", skills: [],
    title: { en: "Tools and subscriptions per month, at most", de: "Tools und Abos im Monat, höchstens" },
    text: { en: "Before a tool, a subscription or a domain costs money, it is saved as an expense (category tools). The expenses of one month together stay below this unless you said yes to the one that goes above. Zero means: nothing is spent without asking you.", de: "Bevor ein Tool, ein Abo oder eine Domain Geld kostet, wird es als Ausgabe gespeichert (Bereich tools). Die Ausgaben eines Monats bleiben zusammen darunter, außer du hast zu der Ja gesagt, die darüber geht. Null heißt: Nichts wird ausgegeben, ohne dich zu fragen." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { category: ["tools"], status: ["approved", "spent"] } }, per: "month", when: { category: ["tools"] }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: EXPENSE_VIEW },
  },
  {
    pack: "all", key: "spend_other_month", label: { en: "Other", de: "Sonstiges" }, area: "steering", kind: "value", value: 0, unit: "€", skills: [],
    title: { en: "Other spending per month, at most", de: "Sonstige Ausgaben im Monat, höchstens" },
    text: { en: "Whatever costs money and belongs to no other category is saved as an expense (category other) before it is spent. Zero means: nothing is spent without asking you.", de: "Was Geld kostet und in keinen anderen Bereich gehört, wird als Ausgabe gespeichert (Bereich other), bevor es ausgegeben wird. Null heißt: Nichts wird ausgegeben, ohne dich zu fragen." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { category: ["other"], status: ["approved", "spent"] } }, per: "month", when: { category: ["other"] }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: EXPENSE_VIEW },
  },
  // Handovers: work a member does by hand, carried by the human into another AI. They come with the first such
  // member (`roleSave`), never by themselves.
  {
    pack: "all", key: "handover_no_personal_data", area: "steering", kind: "behaviour", skills: [], onRequest: true,
    title: { en: "No personal data of customers in a handover", de: "Keine persönlichen Daten von Kunden in einer Übergabe" },
    text: { en: "A handover is pasted into another AI, at another provider. Names, addresses, emails and orders of customers stay out of it; describe a case without them, or do that work with an access of its own.", de: "Eine Übergabe wird in ein anderes AI kopiert, bei einem anderen Anbieter. Namen, Adressen, E-Mails und Bestellungen von Kunden bleiben draußen; beschreibe einen Fall ohne sie, oder lass die Arbeit von einem Mitglied mit eigenem Zugang machen." },
  },
  {
    pack: "all", key: "handovers_per_day", area: "steering", kind: "value", value: 3, unit: "", skills: [], onRequest: true,
    title: { en: "Handovers per member and day, at most", de: "Übergaben je Mitglied und Tag, höchstens" },
    text: { en: "Each handover by hand costs you the time to carry it. Your co-founder bundles work instead of making you its messenger.", de: "Jede Übergabe von Hand kostet dich die Zeit, sie zu tragen. Dein Co-Founder bündelt die Arbeit, statt dich zum Boten zu machen." },
    check: { count: true, type: "inbox.task.created", per: "handover", days: 1, effect: "reject" },
  },
  // Rooms: agents that keep naming each other could talk in circles. Comes with the first line
  // written in a room (`roomPost`), never by itself.
  {
    pack: "all", key: "room_lines_per_day", area: "steering", kind: "value", value: 200, unit: "", skills: [], onRequest: true,
    title: { en: "Lines per AI and day in the rooms, at most", de: "Zeilen je KI und Tag in den Räumen, höchstens" },
    text: { en: "AIs that keep naming each other can talk in circles. An AI that has written this many lines in the rooms today writes no more there until tomorrow; what is urgent goes to the desk.", de: "KIs, die einander immer wieder nennen, können sich im Kreis unterhalten. Eine KI, die heute so viele Zeilen in die Räume geschrieben hat, schreibt dort bis morgen keine mehr; was dringend ist, kommt auf den Desk." },
    check: { count: true, type: "room.posted", per: "access", days: 1, effect: "reject" },
  },
  // Open work that piles up: more overdue tasks than this, and a member is told to tidy up before anything new.
  // Never comes by itself; until the company sets it, the library's value holds.
  {
    pack: "all", key: "tasks_overdue_max", area: "steering", kind: "value", value: 5, unit: "", skills: [], onRequest: true,
    title: { en: "Overdue tasks per team member, at most", de: "Überfällige Aufgaben pro Teammitglied, höchstens" },
    text: { en: "A team member (or your co-founder itself) with more overdue tasks than this is told first, before anything new, to go through them: close, give a new day with the reason, hand to you, or drop. New tasks still come in; nothing is refused.", de: "Ein Teammitglied (oder dein Co-Founder selbst) mit mehr überfälligen Aufgaben als diesen wird zuerst, vor allem Neuen, angewiesen, sie durchzugehen: erledigen, mit Grund neu terminieren, an dich geben oder verwerfen. Neue Aufgaben kommen trotzdem an; nichts wird abgewiesen." },
  },
  // Nudging an AI that is always on (`core/nudge.ts`): how often your co-founder knocks and when it keeps quiet.
  // They come with the first nudge address (`agentNudgeSet`), never by themselves; until then the library's values hold.
  {
    pack: "all", key: "nudge_checkin_after_hours", area: "steering", kind: "value", value: 4, unit: "h", skills: [], onRequest: true,
    title: { en: "Ask how the work goes after this much silence", de: "Nachfragen, wie die Arbeit läuft, nach so viel Stille" },
    text: { en: "An AI with a nudge address and open work that has not been heard from for this long is asked how it goes. Whoever is at work is not disturbed; each question starts a run that costs your AI's own allowance.", de: "Eine KI mit Weck-Adresse und offener Arbeit, von der so lange nichts kam, wird gefragt, wie es läuft. Wer gerade arbeitet, wird nicht gestört; jede Nachfrage startet einen Lauf, der vom Kontingent deiner KI abgeht." },
  },
  {
    pack: "all", key: "nudge_checkins_per_day", area: "steering", kind: "value", value: 3, unit: "", skills: [], onRequest: true,
    title: { en: "Check-ins per AI and day, at most", de: "Nachfragen je KI und Tag, höchstens" },
    text: { en: "More questions are noise and tell you little that is new.", de: "Mehr Nachfragen sind Lärm und bringen kaum Neues." },
  },
  {
    pack: "all", key: "nudge_quiet_hours", area: "steering", kind: "value", value: [20, 8], unit: "h", skills: [], onRequest: true,
    title: { en: "No check-ins between these hours, nor at the weekend", de: "Keine Nachfragen zwischen diesen Uhrzeiten und nicht am Wochenende" },
    text: { en: "From the first hour to the second, in the company's time zone, and all Saturday and Sunday, your co-founder asks nobody how things go. When you write to an AI yourself, it is nudged at once whatever the hour: then you are there and waiting. New mail in your co-founder's own mailbox knocks at any hour as well; whether it waits until morning is for its skill to say.", de: "Von der ersten bis zur zweiten Uhrzeit, in der Zeitzone der Firma, und den ganzen Samstag und Sonntag fragt dein Co-Founder niemanden, wie es läuft. Schreibst du selbst einer KI, wird sie zu jeder Stunde sofort angestupst: Dann bist du da und wartest. Auch neue Mail im eigenen Postfach deines Co-Founders klopft zu jeder Stunde an; ob sie bis morgen wartet, sagt ihr Skill." },
  },
  {
    pack: "all", key: "nudge_retry_minutes", area: "steering", kind: "value", value: 15, unit: "min", skills: [], onRequest: true,
    title: { en: "Nudge again after this long without an answer", de: "Nach so langer Zeit ohne Antwort erneut anstupsen" },
    text: { en: "An AI needs seconds to a minute to start; this much time also covers a run that waits in a queue.", de: "Eine KI braucht Sekunden bis eine Minute zum Starten; so viel Zeit deckt auch einen Lauf ab, der in einer Warteschlange steckt." },
  },
  {
    pack: "all", key: "nudge_retries", area: "steering", kind: "value", value: 2, unit: "", skills: [], onRequest: true,
    title: { en: "Nudge again at most this often, then tell you", de: "Höchstens so oft erneut anstupsen, dann dir Bescheid geben" },
    text: { en: "After the last try without an answer something is wrong (an address, a used-up allowance), and you hear of it on the desk.", de: "Nach dem letzten Versuch ohne Antwort stimmt etwas nicht (eine Adresse, ein aufgebrauchtes Kontingent), und du erfährst es auf dem Desk." },
  },
  {
    pack: "all", key: "spend_day", label: { en: "All spending on one day", de: "Alle Ausgaben an einem Tag" }, area: "steering", kind: "value", value: 200, unit: "€", skills: [],
    title: { en: "Spending on one day without asking, at most", de: "Ausgaben an einem Tag ohne Rückfrage, höchstens" },
    text: { en: "The brake. If the expenses of one day, across all budgets, go above this, your co-founder stops and asks, also when the month still has room. So a mistake in a rule or in the data stays small.", de: "Die Notbremse. Gehen die Ausgaben eines Tages über alle Budgets darüber, hält dein Co-Founder an und fragt, auch wenn der Monat noch Luft hat. So bleibt ein Fehler in einer Regel oder in den Daten klein." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { status: ["approved", "spent"] } }, per: "day", unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: EXPENSE_VIEW },
  },
  {
    // The ceiling on a month as a whole. The budgets together may allow more than the company wants to spend;
    // this caps all expenses of a month, whatever their category. Taken on purpose (the Budget page), with its number.
    pack: "all", key: MONTH_CAP_RULE, label: { en: "Total budget", de: "Gesamtbudget" }, area: "steering", kind: "value", value: 0, unit: "€", skills: [], onRequest: true,
    title: { en: "All spending per month, at most", de: "Alle Ausgaben im Monat, höchstens" },
    text: { en: "The expenses of one month across all budgets stay below this unless you said yes to the one that goes above, also when the budget of its category still has room. Advertising campaigns are not expenses and are not counted here; they have their own limit.", de: "Die Ausgaben eines Monats über alle Budgets bleiben zusammen darunter, außer du hast zu der Ja gesagt, die darüber geht, auch wenn das Budget ihres Bereichs noch Luft hat. Anzeigenkampagnen sind keine Ausgaben und zählen hier nicht mit; sie haben ihre eigene Grenze." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { status: ["approved", "spent"] } }, per: "month", unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: { ...EXPENSE_VIEW, all: true } },
  },
  {
    // A project's budget. The limit is the project's own (`limitFrom`); a project without one has no limit
    // here, and the budgets hold for its expenses as for all others.
    pack: "all", key: PROJECT_BUDGET_RULE, area: "steering", kind: "behaviour", skills: [],
    title: { en: "A goal stays within its budget", de: "Ein Ziel bleibt in seinem Budget" },
    text: { en: "An expense that names a goal is added to that goal's other expenses. What takes them above the budget you gave the goal needs your yes. A goal without a budget has no limit of its own; the budgets hold for it as for everything else.", de: "Eine Ausgabe, die ein Ziel nennt, wird zu den anderen Ausgaben dieses Ziels addiert. Was sie über das Budget hebt, das du dem Ziel gegeben hast, braucht dein Ja. Ein Ziel ohne Budget hat keine eigene Grenze; für es gelten die Budgets wie für alles andere." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { status: ["approved", "spent"] } }, per: "project", limitFrom: { contract: "project", field: "budget" }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: EXPENSE_VIEW },
  },
  {
    // Not enforced: the AI runs on the human's own account, and only the agent can read what it used.
    pack: "all", key: "own_usage_share", area: "steering", kind: "value", value: 50, unit: "%", skills: [],
    title: { en: "Share of my AI's limit that work in the background may use, at most", de: "Anteil am Limit meiner KI, den Arbeit im Hintergrund nutzen darf, höchstens" },
    text: { en: "Your co-founder runs on your AI account and its limit. Before a large run it says roughly what it will use and spreads it over days if needed. In every weekly review it says how much of the limit went to what. What you ask for directly always comes first.", de: "Dein Co-Founder läuft auf deinem KI-Konto und dessen Limit. Vor einem großen Lauf sagt er ungefähr, was der verbraucht, und verteilt ihn bei Bedarf über Tage. In jedem Wochenrückblick sagt er, wie viel des Limits wofür draufging. Was du direkt verlangst, geht immer vor." },
  },
  {
    key: "spend_refunds_month", label: { en: "Refunds and goodwill", de: "Erstattungen und Kulanz" }, area: "finance", kind: "value", value: 500, unit: "€", skills: ["refund_customer", "handle_return", "handle_complaint"],
    title: { en: "Refunds and goodwill per month, at most", de: "Erstattungen und Kulanz im Monat, höchstens" },
    text: { en: "Every refund and every goodwill payment is saved as an expense (category refunds) before it is approved. Each one still has its own limit; this caps what they add up to in a month. What goes above needs your yes.", de: "Jede Erstattung und jede Kulanzzahlung wird als Ausgabe gespeichert (Bereich refunds), bevor sie freigegeben wird. Jede einzelne hat weiter ihre eigene Grenze; diese hier deckelt, was im Monat zusammenkommt. Was darüber geht, braucht dein Ja." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { category: ["refunds"], status: ["approved", "spent"] } }, per: "month", when: { category: ["refunds"] }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: EXPENSE_VIEW },
  },
  {
    key: "spend_reorders_month", label: { en: "Orders with suppliers", de: "Bestellungen bei Lieferanten" }, area: "purchasing", kind: "value", value: 0, unit: "€", skills: ["prepare_reorder", "plan_demand"],
    title: { en: "Orders placed with suppliers per month, at most", de: "Bestellungen bei Lieferanten im Monat, höchstens" },
    text: { en: "Every order placed with a supplier is saved as an expense (category reorders) before it is placed. This caps what they add up to in a month. Zero means: nothing is ordered without asking you.", de: "Jede Bestellung bei einem Lieferanten wird als Ausgabe gespeichert (Bereich reorders), bevor sie ausgelöst wird. Diese Regel deckelt, was im Monat zusammenkommt. Null heißt: Nichts wird bestellt, ohne dich zu fragen." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { category: ["reorders"], status: ["approved", "spent"] } }, per: "month", when: { category: ["reorders"] }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: EXPENSE_VIEW },
  },
  {
    key: "refund_auto_max", area: "finance", kind: "value", value: 50, unit: "€", skills: ["refund_customer", "handle_return", "handle_complaint"],
    title: { en: "Refund without approval up to", de: "Erstattung ohne Freigabe bis" },
    text: { en: "A refund or credit note to a customer above this amount needs your approval first.", de: "Eine Erstattung oder Gutschrift an einen Kunden über diesem Betrag braucht vorher deine Freigabe." },
    check: { contract: "credit_note", field: "amount", op: "gt", effect: "approval", when: { direction: ["outgoing"] }, unless: { status: ["open"] }, approvalField: "approval" },
  },
  {
    key: "purchase_auto_max", area: "purchasing", kind: "value", value: 0, unit: "€", skills: ["prepare_reorder", "plan_demand"],
    title: { en: "Purchase order without approval up to", de: "Bestellung ohne Freigabe bis" },
    text: { en: "A purchase order above this total is only placed after your approval. 0 means every order.", de: "Eine Bestellung über dieser Summe wird erst nach deiner Freigabe ausgelöst. 0 heißt: jede Bestellung." },
    check: { contract: "purchase_order", field: "total", op: "gt", effect: "approval", unless: { status: ["draft", "cancelled"] }, approvalField: "approval" },
  },
  {
    key: "order_stuck_hours", area: "fulfilment", kind: "value", value: 48, unit: "h", skills: ["chase_stuck_orders"],
    title: { en: "An order counts as stuck after", de: "Ein Auftrag gilt als hängend nach" },
    text: { en: "Open orders older than this are looked into.", de: "Offene Aufträge, die älter sind, werden geklärt." },
  },
  {
    key: "shipment_stuck_days", area: "fulfilment", kind: "value", value: 3, unit: "d", skills: ["watch_shipments"],
    title: { en: "A parcel counts as stuck after", de: "Ein Paket gilt als feststeckend nach" },
    text: { en: "Working days without movement before the customer is told.", de: "Werktage ohne Bewegung, bevor der Kunde informiert wird." },
  },
  {
    key: "carrier_claim_days", area: "fulfilment", kind: "value", value: 10, unit: "d", skills: ["watch_shipments", "claim_from_carrier"],
    title: { en: "Treat a parcel as lost after", de: "Paket gilt als verloren nach" },
    text: { en: "Days without delivery after which a claim is opened and the customer is offered replacement or refund.", de: "Tage ohne Zustellung, nach denen ein Fall eröffnet und dem Kunden Ersatz oder Erstattung angeboten wird." },
  },
  {
    key: "part_delivery_wait_days", area: "fulfilment", kind: "value", value: 5, unit: "d", skills: ["split_or_backorder"],
    title: { en: "Ship in part if the wait is longer than", de: "Teillieferung, wenn die Wartezeit länger ist als" },
    text: { en: "Working days a customer may wait for a missing article before the rest ships alone.", de: "Werktage, die ein Kunde auf einen fehlenden Artikel warten darf, bevor der Rest allein rausgeht." },
  },
  {
    key: "demand_safety_weeks", area: "purchasing", kind: "value", value: 2, unit: "wk", skills: ["plan_demand"],
    title: { en: "Safety on top of the lead time", de: "Sicherheit zusätzlich zur Lieferzeit" },
    text: { en: "Weeks of sales kept as a buffer when deciding what to order now.", de: "Wochen Absatz, die als Puffer gelten, wenn entschieden wird, was jetzt zu bestellen ist." },
  },
  {
    key: "overstock_weeks", area: "inventory", kind: "value", value: 26, unit: "wk", skills: ["plan_demand", "find_slow_movers"],
    title: { en: "Overstock from a cover of", de: "Überbestand ab einer Reichweite von" },
    text: { en: "More weeks of cover than this ties up money and is put to you.", de: "Mehr Wochen Reichweite binden Geld und werden dir vorgelegt." },
  },
  {
    key: "slow_mover_days", area: "inventory", kind: "value", value: 90, unit: "d", skills: ["find_slow_movers"],
    title: { en: "Slow mover after days without a sale", de: "Ladenhüter nach Tagen ohne Verkauf" },
    text: { en: "An article with stock that did not sell for this long.", de: "Ein Artikel mit Bestand, der so lange nicht verkauft wurde." },
  },
  {
    key: "count_difference_max", area: "inventory", kind: "value", value: 100, unit: "€", skills: ["cycle_count"],
    title: { en: "Book a count difference without approval up to", de: "Zähldifferenz ohne Freigabe buchen bis" },
    text: { en: "A difference between counted and recorded stock worth more than this needs your approval before it is booked.", de: "Eine Differenz zwischen gezähltem und gebuchtem Bestand über diesem Wert braucht deine Freigabe, bevor sie gebucht wird." },
  },
  {
    key: "min_shelf_life_share", area: "inventory", kind: "value", value: 33, unit: "%", skills: ["watch_best_before"],
    title: { en: "Shelf life a customer must receive", de: "Resthaltbarkeit, die ein Kunde bekommen muss" },
    text: { en: "Share of the total shelf life that must be left when goods ship.", de: "Anteil der Gesamthaltbarkeit, der beim Versand noch übrig sein muss." },
  },
  {
    key: "supplier_confirmation_days", area: "purchasing", kind: "value", value: 3, unit: "d", skills: ["confirm_purchase_order"],
    title: { en: "Ask for an order confirmation after", de: "Bestellbestätigung anfordern nach" },
    text: { en: "Working days without confirmation from the supplier.", de: "Werktage ohne Bestätigung vom Lieferanten." },
  },
  {
    pack: "all", key: "reminder_days", area: "finance", kind: "value", value: [7, 21, 35], unit: "d", skills: ["chase_receivables", "chase_payments"],
    title: { en: "Reminder steps, days after the due date", de: "Mahnstufen, Tage nach Fälligkeit" },
    text: { en: "Three numbers: friendly reminder, first formal reminder, second formal reminder.", de: "Drei Zahlen: freundliche Erinnerung, erste Mahnung, zweite Mahnung." },
  },
  {
    key: "chargeback_contest_max", area: "finance", kind: "value", value: 100, unit: "€", skills: ["handle_chargeback"],
    title: { en: "Contest a chargeback without approval up to", de: "Rückbuchung ohne Freigabe widersprechen bis" },
    text: { en: "Above this amount you decide whether to contest, because a lost dispute costs a fee.", de: "Über diesem Betrag entscheidest du, ob widersprochen wird, weil ein verlorener Streit Gebühr kostet." },
  },
  {
    key: "payout_tolerance", area: "finance", kind: "value", value: 1, unit: "€", skills: ["reconcile_payouts"],
    title: { en: "Payout difference that needs no explanation", de: "Auszahlungsdifferenz, die keine Erklärung braucht" },
    text: { en: "Differences up to this amount per payout are accepted as rounding.", de: "Differenzen bis zu diesem Betrag je Auszahlung gelten als Rundung." },
  },
  {
    key: "cash_reserve", area: "finance", kind: "value", value: 0, unit: "€", skills: ["forecast_cash"],
    title: { en: "Cash reserve that must stay", de: "Liquiditätsreserve, die bleiben muss" },
    text: { en: "The forecast warns when a week ends below this balance.", de: "Die Vorschau warnt, wenn eine Woche unter diesem Kontostand endet." },
  },
  {
    key: "quote_followup_days", area: "customers", kind: "value", value: 5, unit: "d", skills: ["answer_business_enquiry"],
    title: { en: "Follow up a quote after", de: "Angebot nachfassen nach" },
    text: { en: "Working days after sending, once.", de: "Werktage nach dem Versand, einmal." },
  },
  {
    key: "never_guess", area: "steering", kind: "behaviour", skills: [],
    title: { en: "Nothing is guessed", de: "Es wird nichts geraten" },
    text: { en: "A missing address, quantity, price or date is asked for, never assumed.", de: "Eine fehlende Adresse, Menge, ein Preis oder Termin wird erfragt, nie angenommen." },
  },
  {
    key: "no_money_moved", area: "finance", kind: "behaviour", skills: ["refund_customer", "forecast_cash", "check_supplier_invoice"],
    title: { en: "The co-founder moves no money", de: "Der Co-Founder bewegt kein Geld" },
    text: { en: "Payments, refunds and transfers are prepared and put to you; you or the payment system carry them out.", de: "Zahlungen, Erstattungen und Überweisungen werden vorbereitet und dir vorgelegt; du oder das Zahlungssystem führen sie aus." },
  },
  {
    key: "supplier_bank_details", area: "purchasing", kind: "behaviour", skills: ["check_supplier_invoice"],
    title: { en: "New bank details always go to you", de: "Neue Bankdaten gehen immer an dich" },
    text: { en: "New or changed bank details of a supplier are never taken over on the supplier's say-so.", de: "Neue oder geänderte Bankdaten eines Lieferanten werden nie auf dessen Zuruf übernommen." },
  },
  {
    key: "prices_are_yours", area: "steering", kind: "behaviour", skills: ["find_slow_movers", "check_margins", "answer_business_enquiry"],
    title: { en: "Prices are yours to change", de: "Preise änderst nur du" },
    text: { en: "The co-founder proposes prices and discounts and changes none.", de: "Der Co-Founder schlägt Preise und Rabatte vor und ändert keine." },
  },
  {
    key: "customer_first_on_loss", area: "customers", kind: "behaviour", skills: ["claim_from_carrier", "watch_shipments"],
    title: { en: "The customer does not wait for the carrier", de: "Der Kunde wartet nicht auf den Paketdienst" },
    text: { en: "With a lost or damaged parcel the customer gets replacement or refund before the carrier has answered.", de: "Bei einem verlorenen oder beschädigten Paket bekommt der Kunde Ersatz oder Erstattung, bevor der Paketdienst geantwortet hat." },
  },
  {
    key: "b2b_complete_deliveries", area: "fulfilment", kind: "behaviour", skills: ["split_or_backorder"],
    title: { en: "Business customers get complete deliveries", de: "Geschäftskunden bekommen Komplettlieferungen" },
    text: { en: "An order of a business customer is not split unless that customer asked for it.", de: "Ein Auftrag eines Geschäftskunden wird nicht geteilt, außer der Kunde hat es gewünscht." },
  },
  {
    key: "reviews_never_bought", area: "channels", kind: "behaviour", skills: ["answer_reviews_and_cases"],
    title: { en: "No reward for a changed review", de: "Keine Gegenleistung für eine geänderte Bewertung" },
    text: { en: "No money, discount or gift is offered for changing or removing a review, and reviews are not argued with.", de: "Für das Ändern oder Löschen einer Bewertung wird weder Geld noch Rabatt noch Geschenk angeboten, und mit Bewertungen wird nicht gestritten." },
  },
  {
    key: "no_tax_advice", area: "finance", kind: "behaviour", skills: ["prepare_vat"],
    title: { en: "Tax is decided by the tax adviser", de: "Steuerfragen entscheidet der Steuerberater" },
    text: { en: "The co-founder prepares figures and files no return and decides no tax rate.", de: "Der Co-Founder bereitet Zahlen vor, gibt keine Meldung ab und entscheidet keinen Steuersatz." },
  },
];
