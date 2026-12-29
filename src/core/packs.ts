/**
 * Collections: what makes a co-founder one for a kind of business. The engine (journal, desk, rules,
 * timetable, knowledge, plan, settling in) is the same for all; a collection is the libraries on top of it:
 * team, procedures, KPIs, rule suggestions, knowledge, kinds of objects, the systems it works with, and the
 * questions of the first day. A company has exactly one, chosen as the first answer of the first day.
 *
 * Library entries carry `pack` (none means commerce, the first collection; "all" belongs to every one). The
 * global libraries hold every collection's entries with keys that are unique across them, so what a company
 * has stays valid by key; what a company is OFFERED is narrowed with `inPack`.
 */
import type { Locale } from "@/i18n/locales";

type L = Record<Locale, string>;
export const PACKS = ["commerce", "growth"] as const;
export type PackKey = (typeof PACKS)[number];
export type Packed = { pack?: PackKey | "all" };
export const isPack = (v: unknown): v is PackKey => (PACKS as readonly string[]).includes(String(v));
export const inPack = <T extends Packed>(list: readonly T[], pack: PackKey): T[] => list.filter((t) => (t.pack ?? "commerce") === pack || t.pack === "all");
/** The collection the public pages (library, documentation facts, sitemap, llms.txt) describe: the one on offer to everyone, never commerce. */
export const PUBLIC_PACK: PackKey = "growth";

/**
 * The steps of the one-sentence start (`workspaces.simpleStart`): everything put in
 * and checked, the first finished piece of work reported, and woken without the founder. What each means and when it
 * is done is said once, in `ops.settlingIn`. No hire and no settling-in after it: the desk's build-outs offer the rest.
 */
export const FIRST_STEPS = ["taken", "reported", "woken"] as const;
export type FirstStep = (typeof FIRST_STEPS)[number];
export const SIMPLE_STEPS: FirstStep[] = [...FIRST_STEPS];

/**
 * One question of the first day. Its answer is kept with the plan and may shape what is set up. Most are one
 * tap (`one`, the default); some take several taps (`many`, the answer kept as keys joined by commas) or one
 * sentence (`text`, which may be spoken). A `many` or `text` answer goes into the plan after its `fact`.
 */
export type FirstDayChoice = {
  key: string; title: L; hint: L; options: { key: string; name: L; description: L }[];
  kind?: "one" | "many" | "text";
  placeholder?: L;
  /** The words the answer of a `many` or `text` question follows in the plan. */
  fact?: L;
  /** A `text` answer that tells who the customer is: it becomes the customer journey's main character. */
  cast?: boolean;
  /** For a `one` answer: which template of the customer journey (`journey-templates.ts`) each option starts it with. */
  template?: Record<string, string>;
};

export type Pack = {
  key: PackKey;
  name: L;
  tagline: L;
  /** The areas its rules, knowledge and KPIs are sorted by, in order. */
  areas: string[];
  /** The one sentence the human writes on the first day. */
  /** The first question; `starters` begin the sentence with one tap, for the founder to finish in their own words. */
  what: { title: L; hint: L; placeholder: L; starters?: { label: L; text: L }[] };
  choices: FirstDayChoice[];
  takes: { title: L; hint: L };
  /** The systems to tap on the first day; a collection that asks where customers come from instead has none. */
  systems?: { title: L; hint: L };
  /** Lines of the plan's first part that follow from the choices: `{choice key: {option key: line}}`. */
  facts: Record<string, Record<string, L>>;
  /** The key of the knowledge document that says how this kind of work is done well (`craft.ts`). The co-founder reads it before it shows its concept. */
  playbook: string;
  /** Not on offer to everyone yet: only the operators can choose it on the first day. */
  preview?: boolean;
  /**
   * How the first day's answers shape what is set up, on top of the standard set. Each line is a condition
   * and what it adds or leaves out. A skill only comes if the team member it belongs to was hired.
   */
  shape: Shaping[];
};

/**
 * One line of a collection's shaping. The condition is one of: a tap question answered with one of the given
 * options; a system of the given group was tapped; systems were tapped but none of the given group (someone
 * who tapped nothing has not said they have none, so that never counts).
 */
export type Shaping = { when: { choice: string; is: string[] } | { choice: string; lacks: string[] } | { system: string } | { noSystem: string }; add?: string[]; drop?: string[] };

/** What the first day's answers add to and take from a collection's standard set. */
export function shaped(pack: PackKey, answers: { choices?: Record<string, string>; groups?: string[] } = {}) {
  const groups = answers.groups ?? [];
  // A question answered with several taps holds them joined by commas; one not answered has said nothing.
  const said = (choice: string) => (answers.choices?.[choice] ?? "").split(",").filter(Boolean);
  const holds = (w: Shaping["when"]) =>
    "is" in w ? said(w.choice).some((v) => w.is.includes(v)) : "lacks" in w ? said(w.choice).length > 0 && !said(w.choice).some((v) => w.lacks.includes(v)) : "system" in w ? groups.includes(w.system) : groups.length > 0 && !groups.includes(w.noSystem);
  const lines = PACK[pack].shape.filter((line) => holds(line.when));
  return { add: lines.flatMap((line) => line.add ?? []), drop: new Set(lines.flatMap((line) => line.drop ?? [])) };
}

const l = (en: string, de: string): L => ({ en, de });

export const PACK: Record<PackKey, Pack> = {
  commerce: {
    key: "commerce",
    // Operations for a trade stays the operators' while the co-founder is offered for growing any business.
    preview: true,
    name: l("Operations for your trade", "Operations für deinen Handel"),
    tagline: l("Shipping, customers, purchasing, bookkeeping: your AI runs the daily business of your shop or wholesale trade.", "Versand, Kunden, Einkauf, Buchhaltung: Deine KI führt das Tagesgeschäft deines Shops oder Großhandels."),
    areas: ["fulfilment", "inventory", "customers", "purchasing", "finance", "channels", "steering"],
    what: { title: l("What do you sell?", "Was verkaufst du?"), hint: l("One sentence is enough. You can also say it.", "Ein Satz reicht. Du kannst ihn auch sprechen."), placeholder: l("e.g. coffee and accessories, in our own shop and on Amazon", "z. B. Kaffee und Zubehör, im eigenen Shop und auf Amazon") },
    choices: [
      { key: "to", title: l("Who do you sell to?", "An wen verkaufst du?"), hint: l("Tap what fits best.", "Tippe an, was am besten passt."), options: [
        { key: "d2c", name: l("Consumers", "Endkunden"), description: l("People buying for themselves.", "Menschen, die für sich selbst kaufen.") },
        { key: "b2b", name: l("Business customers", "Firmenkunden"), description: l("Retailers, cafés, offices: with quote and invoice.", "Händler, Cafés, Büros: mit Angebot und Rechnung.") },
        { key: "mixed", name: l("Both", "Beides"), description: l("Consumers and business customers.", "Endkunden und Firmenkunden.") },
      ] },
      { key: "ships", title: l("Who ships the goods?", "Wer verschickt die Ware?"), hint: l("This decides whether stock and goods receipt are your AI's work.", "Davon hängt ab, ob Lager und Wareneingang Arbeit deiner KI sind."), options: [
        { key: "own", name: l("We do", "Wir selbst"), description: l("From our own warehouse.", "Aus dem eigenen Lager.") },
        { key: "3pl", name: l("A provider", "Ein Dienstleister"), description: l("A fulfilment warehouse packs and ships.", "Ein Fulfillment-Lager packt und verschickt.") },
        { key: "dropship", name: l("The supplier", "Der Lieferant"), description: l("Ships straight to the customer.", "Er schickt direkt an den Kunden.") },
      ] },
    ],
    takes: { title: l("What should your AI take over?", "Was soll deine KI übernehmen?"), hint: l("Everything is selected. Take out what you want to do yourself.", "Alles ist ausgewählt. Nimm heraus, was du selbst machen willst.") },
    systems: { title: l("What do you work with?", "Womit arbeitest du?"), hint: l("Tap what you use. Your AI then connects it by itself where it can.", "Tippe an, was du nutzt. Deine KI schließt es dann selbst an, wo sie kann.") },
    facts: {
      to: { d2c: l("We sell to: consumers.", "Wir verkaufen an: Endkunden."), b2b: l("We sell to: business customers.", "Wir verkaufen an: Firmenkunden."), mixed: l("We sell to: consumers and business customers.", "Wir verkaufen an: Endkunden und Firmenkunden.") },
      ships: { own: l("Shipping is done by: ourselves, from our own warehouse.", "Den Versand macht: wir selbst, aus eigenem Lager."), "3pl": l("Shipping is done by: a fulfilment provider.", "Den Versand macht: ein Fulfillment-Dienstleister."), dropship: l("Shipping is done by: the supplier, directly.", "Den Versand macht: der Lieferant direkt.") },
    },
    playbook: "how_commerce",
    // A shop cannot be judged from outside alone: the data comes in before the findings.
    shape: [
      { when: { choice: "to", is: ["b2b", "mixed"] }, add: ["answer_business_enquiry", "release_order_on_account", "chase_receivables"] }, // quotes, orders on account, dunning
      { when: { choice: "ships", is: ["own"] }, add: ["receive_goods", "cycle_count"] }, // a warehouse of one's own
      { when: { choice: "ships", is: ["dropship"] }, drop: ["reconcile_stock", "check_reorder_points", "prepare_reorder"] }, // no stock of one's own
      { when: { system: "marketplace" }, add: ["sync_channels", "watch_marketplace_health"] },
    ],
  },
  growth: {
    key: "growth",
    name: l("Growth for your business", "Wachstum für dein Geschäft"),
    tagline: l("Content, enquiries, visibility, numbers: your AI brings what you offer to the people who need it and knows what worked.", "Inhalte, Anfragen, Sichtbarkeit, Zahlen: Deine KI bringt dein Angebot zu den Menschen, die es brauchen, und weiß, was gewirkt hat."),
    areas: ["content", "customers", "community", "visibility", "numbers", "finance", "steering"],
    what: {
      title: l("What do you do, in one sentence?", "Was machst du, in einem Satz?"),
      hint: l("What you offer and for whom. Tell it as you would to a friend, or just say it.", "Was du anbietest und für wen. Erzähl es, wie du es einem Freund erzählen würdest, oder sprich es einfach."),
      placeholder: l("e.g. I run a campsite by a lake and want families to come outside the summer holidays too.", "z. B. Ich habe einen Campingplatz am See und will, dass Familien auch außerhalb der Sommerferien kommen."),
      starters: [
        { label: l("An app", "Eine App"), text: l("I have an app for ", "Ich habe eine App für ") },
        { label: l("A trade in the region", "Ein Handwerk in der Region"), text: l("I run a trade business in the region and sell ", "Ich habe einen Handwerksbetrieb in der Region und verkaufe ") },
        { label: l("A shop or practice on site", "Ein Laden oder eine Praxis vor Ort"), text: l("We have a place on site and want more people for ", "Wir sind vor Ort für unsere Kunden da und wollen mehr Menschen gewinnen für ") },
        { label: l("Courses or a community", "Kurse oder eine Community"), text: l("I offer courses and a community online for ", "Ich biete online Kurse und eine Community für ") },
        { label: l("An agency or advice", "Eine Agentur oder Beratung"), text: l("I advise businesses and sell them ", "Ich berate Betriebe und verkaufe ihnen ") },
      ],
    },
    // Each answer changes which work exists: what comes first, whose story the customer journey tells, how it is
    // shaped, where new customers are looked for and what the year is measured by.
    choices: [
      { key: "stage", title: l("Where do you stand with it?", "Wo stehst du damit?"), hint: l("This decides what comes first.", "Davon hängt ab, was zuerst kommt."), options: [
        { key: "running", name: l("It runs", "Es läuft"), description: l("There are customers, it should become more.", "Es gibt Kunden, es soll mehr werden.") },
        { key: "starting", name: l("I am starting", "Ich fange gerade an"), description: l("Nobody knows it yet.", "Noch kennt es niemand.") },
        { key: "adding", name: l("It runs, and I add something new", "Es läuft, und ich baue Neues dazu"), description: l("A new offer beside what exists.", "Ein neues Angebot neben dem, was es gibt.") },
      ] },
      { key: "earns", kind: "many", title: l("How do you earn your money?", "Womit verdienst du dein Geld?"), hint: l("Tap all that apply. This decides which work your AI takes on.", "Tippe alles an, was zutrifft. Davon hängt ab, welche Arbeit deine KI übernimmt."), fact: l("We earn our money with: ", "Wir verdienen unser Geld mit: "), options: [
        { key: "goods", name: l("Selling goods", "Verkauf von Waren"), description: l("", "") },
        { key: "time", name: l("Appointments or hours", "Terminen oder Stunden"), description: l("", "") },
        { key: "projects", name: l("Projects", "Projekten"), description: l("", "") },
        { key: "commission", name: l("Commission", "Provision"), description: l("", "") },
        { key: "subscription", name: l("Subscriptions or contracts", "Abos oder Verträgen"), description: l("", "") },
        { key: "onsite", name: l("Care or maintenance on site", "Betreuung oder Wartung vor Ort"), description: l("", "") },
      ] },
      { key: "customer", kind: "text", cast: true, title: l("Describe a typical customer, in one sentence.", "Beschreib einen typischen Kunden, in einem Satz."), hint: l("A real person rather than a group. This becomes the main character of your customer journey.", "Lieber eine echte Person als eine Gruppe. Daraus wird die Hauptfigur deines Kundenwegs."), placeholder: l("e.g. a mother in her mid-thirties looking for something gentle for her child", "z. B. eine Mutter Mitte 30, die für ihr Kind etwas Schonendes sucht"), fact: l("A typical customer: ", "Ein typischer Kunde: "), options: [] },
      { key: "side", title: l("Is there a second side you have to win?", "Gibt es eine zweite Seite, die du gewinnen musst?"), hint: l("Someone besides the customer without whom it does not work.", "Jemand außer dem Kunden, ohne den es nicht geht."), options: [
        { key: "none", name: l("No", "Nein"), description: l("Only the customer.", "Nur den Kunden.") },
        { key: "partners", name: l("Yes, partners", "Ja, Partner"), description: l("Owners, suppliers, banks, referrers.", "Eigentümer, Lieferanten, Banken, Vermittler.") },
        { key: "team", name: l("Yes, a team that decides", "Ja, ein Team, das mitentscheidet"), description: l("Several people at the customer's.", "Mehrere Leute beim Kunden.") },
      ] },
      { key: "buys", title: l("How do customers buy from you?", "Wie kaufen Kunden bei dir?"), hint: l("This shapes your customer journey.", "Danach richtet sich dein Kundenweg."), template: { once: "purchase", again: "repeat", long: "b2b", contract: "repeat" }, options: [
        { key: "once", name: l("Once and quickly", "Einmal und schnell"), description: l("They need it, they buy it.", "Sie brauchen es, sie kaufen es.") },
        { key: "again", name: l("Again and again", "Immer wieder"), description: l("They come back.", "Sie kommen wieder.") },
        { key: "long", name: l("After a long decision", "Nach langer Entscheidung"), description: l("Several people talk along.", "Mehrere reden mit.") },
        { key: "contract", name: l("With a running contract", "Mit einem laufenden Vertrag"), description: l("Once won, they stay for years.", "Einmal gewonnen, bleiben sie Jahre.") },
      ] },
      { key: "found", kind: "many", title: l("How do new customers find you today?", "Wie finden dich neue Kunden heute?"), hint: l("Tap all that apply.", "Tippe alles an, was zutrifft."), fact: l("New customers find us through: ", "Neue Kunden finden uns über: "), options: [
        { key: "referral", name: l("Recommendation", "Empfehlung"), description: l("", "") },
        { key: "local", name: l("On site", "Vor Ort"), description: l("", "") },
        { key: "search", name: l("Google or our website", "Google oder Website"), description: l("", "") },
        { key: "social", name: l("Social media", "Social Media"), description: l("", "") },
        { key: "community", name: l("Forums and groups", "Foren und Gruppen"), description: l("", "") },
        { key: "portals", name: l("Portals or app stores", "Portale oder App-Stores"), description: l("", "") },
        { key: "partners", name: l("Partners or agents", "Partner oder Makler"), description: l("", "") },
        { key: "ads", name: l("Advertising", "Werbung"), description: l("", "") },
        { key: "nothing", name: l("Not at all yet", "Noch gar nicht"), description: l("", "") },
      ] },
      { key: "goal", title: l("What should be different in a year?", "Was soll in einem Jahr anders sein?"), hint: l("The one that matters most.", "Das, was am meisten zählt."), options: [
        { key: "more_customers", name: l("More new customers", "Mehr neue Kunden"), description: l("", "") },
        { key: "more_per_customer", name: l("More per customer", "Mehr pro Kunde"), description: l("They buy more often or more.", "Sie kaufen öfter oder mehr.") },
        { key: "less_work", name: l("Less work for me", "Weniger Arbeit für mich"), description: l("", "") },
        { key: "new_runs", name: l("The new thing runs", "Das Neue läuft"), description: l("", "") },
      ] },
    ],
    takes: { title: l("What should your AI take over?", "Was soll deine KI übernehmen?"), hint: l("Everything is selected. Take out what you want to do yourself.", "Alles ist ausgewählt. Nimm heraus, was du selbst machen willst.") },
    facts: {
      stage: { running: l("Where we stand: it runs and should grow.", "Wo wir stehen: Es läuft und soll wachsen."), starting: l("Where we stand: just starting, nobody knows it yet.", "Wo wir stehen: am Anfang, noch kennt es niemand."), adding: l("Where we stand: it runs, and something new is added beside it.", "Wo wir stehen: Es läuft, und daneben entsteht etwas Neues.") },
      side: { partners: l("There is a second side to win: partners without whom it does not work.", "Es gibt eine zweite Seite zu gewinnen: Partner, ohne die es nicht geht."), team: l("At the customer's, a team decides along.", "Beim Kunden entscheidet ein Team mit.") },
      buys: { once: l("Customers buy once and quickly.", "Kunden kaufen einmal und schnell."), again: l("Customers come back again and again.", "Kunden kommen immer wieder."), long: l("Customers decide over a long time, several people talk along.", "Kunden entscheiden lange, mehrere reden mit."), contract: l("Customers stay for years on a running contract.", "Kunden bleiben über einen laufenden Vertrag jahrelang.") },
      goal: { more_customers: l("In a year: more new customers.", "In einem Jahr: mehr neue Kunden."), more_per_customer: l("In a year: more per customer.", "In einem Jahr: mehr pro Kunde."), less_work: l("In a year: less work for the founder.", "In einem Jahr: weniger Arbeit für mich."), new_runs: l("In a year: the new thing runs.", "In einem Jahr: Das Neue läuft.") },
    },
    playbook: "how_growth",
    // A product can be looked at from outside, and nothing delivers by itself: no steps about deliveries.
    shape: [
      { when: { noSystem: "store" }, drop: ["answer_store_reviews", "check_store_listing"] }, // not in an app store
      { when: { noSystem: "community" }, drop: ["watch_forums"] }, // no forums or groups named
      { when: { choice: "found", lacks: ["portals"] }, drop: ["answer_store_reviews", "check_store_listing"] }, // found in no store or portal
      { when: { choice: "found", lacks: ["community"] }, drop: ["watch_forums"] }, // not found in forums or groups
      { when: { choice: "stage", is: ["starting", "adding"] }, add: ["plan_launch"] }, // nobody knows it yet, or the new thing
      { when: { choice: "stage", is: ["running", "adding"] }, add: ["welcome_new_users"] }, // there are new customers to look after
      { when: { choice: "stage", is: ["running"] }, add: ["win_back_inactive"] }, // enough customers that some have left
    ],
  },
};
