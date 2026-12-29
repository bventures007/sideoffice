/**
 * The examples one can look at before setting up one's own company: a sandbox is built as one of them. Each is a
 * month of an invented company whose co-founder has settled in, told from its customer journey in
 * `demo-stories.ts` (same key), so the story, the figures, the projects and the desk speak of the same people. The coffee shop is built by its own seed in `ops.ts` (texts in `messages.ts`);
 * the others are data here and are built by `demoSeedFrom` through the ordinary functions.
 *
 * Every figure, name and number here must agree with the rest of its company: the plan's goals are the KPI
 * paths, the projects work on the stages that are furthest behind, the night's work is what the timetable's
 * runs report.
 */
import type { Locale } from "@/i18n/locales";
import { JOURNEY_EXAMPLES, type ExampleStage } from "./journey-examples";
import type { StageFacts } from "./demo-stories";
import { CLUB_APP } from "./demos/club_app";
import { HEATING } from "./demos/heating";
import { PHARMACY } from "./demos/pharmacy";
import { CAMPSITE } from "./demos/campsite";
import { AI_AGENCY } from "./demos/ai_agency";
import { LANGUAGE_SCHOOL } from "./demos/language_school";
import { CAMPER_APP } from "./demos/camper_app";
import { POTTERY_SCHOOL } from "./demos/pottery_school";
import { BUILDER } from "./demos/builder";
import { PROPERTY_MANAGEMENT } from "./demos/property_management";
import { PHOTO_CHANNEL } from "./demos/photo_channel";
import type { PackKey } from "./packs";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** One of the examples a sandbox can be built as. */
export const DEMO_EXAMPLES = ["coffee", "photo_channel", "club_app", "ai_agency", "heating", "pharmacy", "language_school", "campsite", "camper_app", "pottery_school", "builder", "property_management"] as const;
export type DemoExample = (typeof DEMO_EXAMPLES)[number];
export const isDemoExample = (v: unknown): v is DemoExample => DEMO_EXAMPLES.includes(v as DemoExample);
/**
 * What a sandbox can be built as: the companies of the journey examples that have a demo, in the examples'
 * order, so the page and the sandbox offer one list; the first is the one offered first. The photography channel
 * (Brennweite, the company of the public pages) is also the one a sandbox is built as when none is asked for.
 */
/** Examples that trade in goods are never offered as a sandbox (the roastery, the pharmacy); they are built only when asked for by name. */
export const SANDBOX_HELD_BACK: readonly string[] = ["coffee", "pharmacy"];
export const SANDBOX_CHOICES = JOURNEY_EXAMPLES.map((e) => e.key).filter((k): k is Exclude<DemoExample, "coffee"> => !SANDBOX_HELD_BACK.includes(k) && isDemoExample(k));

/** What each example is, for the choice: a name, the kind of business and what one sees in it. */
export const DEMO_CHOICES: Record<DemoExample, { name: L; kind: L; shows: L }> = {
  coffee: {
    name: l("Coffee Corner", "Kaffeekontor"),
    kind: l("Coffee roastery with a shop and an online shop", "Kaffeerösterei mit Laden und Onlineshop"),
    shows: l("Orders, stock, support and the books of a small roastery, and how someone whose coffee never tasted right becomes a regular who reorders online.", "Aufträge, Lager, Kundenanfragen und Buchhaltung einer kleinen Rösterei, und wie aus jemandem, dem sein Kaffee nie schmeckte, ein Stammkunde wird, der online nachbestellt."),
  },
  photo_channel: {
    name: l("Brennweite", "Brennweite"),
    kind: l("Photography channel with a newsletter and a membership", "Fotografie-Kanal mit Newsletter und Mitgliedschaft"),
    shows: l("Sponsor requests checked against your rules, comments answered overnight, a newsletter every morning, members on photo walks, and what waits for your yes.", "Sponsor-Anfragen, geprüft an deinen Regeln, Kommentare über Nacht beantwortet, jeden Morgen ein Newsletter, Mitglieder auf Fotowalks, und was auf dein Ja wartet."),
  },
  club_app: {
    name: l("Vereinsfunk", "Vereinsfunk"),
    kind: l("App for sports clubs", "App für Sportvereine"),
    shows: l("Trials, a board that decides together, subscriptions per club and clubs that bring other clubs.", "Testphasen, ein Vorstand, der gemeinsam entscheidet, Abos pro Verein und Vereine, die andere Vereine bringen."),
  },
  heating: {
    name: l("Meier Heating", "Meier Heizungsbau"),
    kind: l("Regional heating installer", "Heizungsbauer aus der Region"),
    shows: l("Enquiries, visits on site, offers with the subsidy, fitting dates and neighbours who recommend.", "Anfragen, Termine vor Ort, Angebote mit Förderung, Einbautermine und Nachbarn, die weiterempfehlen."),
  },
  pharmacy: {
    name: l("Market Pharmacy", "Apotheke am Markt"),
    kind: l("Pharmacy with a prevention package", "Apotheke mit Vorsorge-Paket"),
    shows: l("Regulars spoken to at the counter, checks, packages, follow-up appointments and a team that asks.", "Stammkunden, am Tresen angesprochen, Checks, Pakete, Folgetermine und ein Team, das nachfragt."),
  },
  ai_agency: {
    name: l("Klarwerk", "Klarwerk"),
    kind: l("AI agency for small businesses", "KI-Agentur für kleine Betriebe"),
    shows: l("First conversations, pilots, fixed-price packages and businesses that recommend the next one.", "Erstgespräche, Piloten, Pakete zum Festpreis und Betriebe, die den nächsten empfehlen."),
  },
  language_school: {
    name: l("Sprachraum", "Sprachraum"),
    kind: l("Language school in a small town", "Sprachschule in einer Kleinstadt"),
    shows: l("Trial lessons, employers who pay half, evening courses, exams and learners who bring colleagues.", "Probestunden, Arbeitgeber, die die Hälfte zahlen, Abendkurse, Prüfungen und Lernende, die Kollegen mitbringen."),
  },
  camper_app: {
    name: l("Weitblick", "Weitblick"),
    kind: l("App for camper van travellers", "App für Wohnmobil-Reisende"),
    shows: l("Tours planned, recorded and shared, premium on the road, and shared tours that bring the next travellers.", "Touren planen, festhalten und teilen, Premium unterwegs, und geteilte Touren, die die nächsten Reisenden bringen."),
  },
  pottery_school: {
    name: l("Drehscheibe", "Drehscheibe"),
    kind: l("Online pottery school with a community", "Online-Töpferschule mit Community"),
    shows: l("Free lessons, members, monthly live lessons and a community where beginners help beginners.", "Gratis-Lektionen, Mitglieder, monatliche Live-Stunden und eine Community, in der Einsteiger Einsteigern helfen."),
  },
  builder: {
    name: l("Bau Weber", "Bau Weber"),
    kind: l("Family builder of new flats", "Bauunternehmen in Familienhand"),
    shows: l("Viewings of the show flat, financing, reservations, the notary and buyers who tell colleagues.", "Besichtigungen der Musterwohnung, Finanzierung, Reservierungen, Notar und Käufer, die es Kollegen erzählen."),
  },
  property_management: {
    name: l("Krüger Hausverwaltung", "Krüger Hausverwaltung"),
    kind: l("Property management for owners' associations", "Hausverwaltung für Eigentümergemeinschaften"),
    shows: l("Offers, walks through buildings, owners' votes, damage reported by app and statements on time.", "Angebote, Rundgänge, Beschlüsse der Eigentümer, Schäden per App und pünktliche Abrechnungen."),
  },
  campsite: {
    name: l("Lakeside Campsite", "Campingplatz am See"),
    kind: l("Family campsite", "Familien-Campingplatz"),
    shows: l("Videos that bring families, bookings by season, quiet weeks to fill and guests who book again.", "Videos, die Familien bringen, Buchungen nach Saison, ruhige Wochen zum Füllen und Gäste, die wieder buchen."),
  },
};

/** A figure counted every day of the month: where it stood a month ago and where it stands now, with a little noise. */
export type DemoSeries = { kpi: string; from: number; to: number; noise?: number; digits?: number; weekly?: boolean; by: string };
export type DemoFigure = { key: string; name: L; unit?: string; direction?: "up" | "down"; target: number };
export type DemoProject = {
  title: L; goal: L; steps: L[]; by: string;
  /** The day it was begun, counted back from today; and when it is due, counted forward (negative: in the past). */
  begun: number; due: number;
  /** For each step, the day it was done, counted back from today; steps without one are open. */
  done?: number[];
  /** Closed with this sentence on what came of it, the day after its last step. */
  result?: L;
  stage?: number; kpi?: string; kpiTarget?: number; budget?: number;
};
/** A person an object points to: the demo puts them in the address book and the field gets their contact's key. */
export type DemoThread<L> = {
  key: string; name: string; email: string; subject: L; newsletter?: true; read?: true;
  mails: { daysAgo: number; time: string; by: string; text: L; file?: { name: string; text: L } }[];
};
export type DemoContact = { name: string; email?: string; relation?: string };
export type DemoRecord = { daysAgo: number; by: string; contract: string; key: string; data: Record<string, unknown> };
export type DemoItem = { title: L; body: L; by: string; answer?: L; kind: "approval" | "request"; refs?: { kind: string; key: string }[] };
/** A task of the team at work in a demo company: who has it, who gave it (else the founder), and whether it is worked on now. */
export type DemoAtWork<T> = { by: string; from?: string; working?: boolean; title: T; next: T };
/**
 * A line in a room of a demo company, written hours ago by a member (its key), the co-founder ("cofounder") or the
 * founder ("founder"); `@key` in the text names whom it wakes. With `task`, the founder made it a task for that member.
 */
/** A line in a demo room; `reply` is the number of the line in the same room it answers, so it joins that thread. */
export type DemoTalk = { hoursAgo: number; by: string; text: L; task?: string; reply?: number; wake?: "thread" };
/** Two members working something out between themselves, in a room of two the founder reads along in. */
export type DemoPair = { with: [string, string]; lines: DemoTalk[] };
/**
 * A room besides the team's and the project's, made by the co-founder this many hours ago, before its first line:
 * a standing working group (`title`), never an occasion, which is a project, or the room on a contact (`contact`, found by its email or put in the
 * address book), for the members it names. `wakeAll`: every line wakes everyone in it. `guest`: someone from outside
 * the founder invited into the contact's room; their AI writes the lines `by: "guest"`.
 */
/**
 * What a room shows besides its conversation, as its desk does: the board ("Tafel") as its keeper left it this many
 * hours ago, what is pinned on its wall (lines by their number in the room, counted in the order of time from 1, and
 * the task made of a line where there is one; figures by key; a stage of the main journey by its position), and a
 * working document written for the room, hanging on it and pinned.
 */
export type DemoWall = {
  board: { hoursAgo: number; by: string; agreed: L[]; open: L[]; next: L[] };
  lines?: number[];
  kpis?: string[];
  stage?: number;
  document?: { hoursAgo: number; by: string; title: L; text: L };
};
export type DemoRoom = {
  hoursAgo: number;
  wall: DemoWall;
  title?: L;
  contact?: { name: string; email: string; relation: string };
  members: string[];
  wakeAll?: true;
  guest?: { name: string; email: string; app: "Claude" | "ChatGPT" };
  lines: DemoTalk[];
};

export type DemoCompany = {
  key: Exclude<DemoExample, "coffee">;
  pack: PackKey;
  owner: string;
  /** What the founder answered on the first day. */
  hire: { sells: L; choices: Record<string, string>; systems: string[]; template: string; takes?: string[] };
  /** Members the company calls by names of its own (Partnerships for enquiries and offers), by role key; their work stays the same. */
  team?: Record<string, { name: L; description: L }>;
  /** Rules the founder wrote down in the first days, besides those its skills brought from the library. */
  rules?: { kind: "value" | "behaviour"; title: L; text: L; value?: number; unit?: L; skills?: string[] }[];
  /** Rules its skills brought from the library that the founder set to a value of their own, by key. */
  ruleValues?: Record<string, number>;
  company: L;
  mandate: L;
  /** Knowledge the founder wrote in the first days, by template key. */
  knowledge: Record<string, L>;
  /** The papers of the first days, written by the co-founder after the founder's yes. */
  papers: Record<string, L>;
  contracts: string[];
  accounts: { key: string; name: L; service: string; handle: string; purpose: L; signIn: "agent" | "vault" | "founder" | "unknown"; roleKeys: string[] }[];
  /** The name of the first journey, where "the customer" would be unclear beside a second one. */
  journeyName?: L;
  /** A second side of the business with a journey of its own (a marketplace's other side, a broker's buyers). */
  secondJourney?: { name: L; template: string; cast: { who: L; look: L; world: L }; stages: ExampleStage[]; stageFigures: (DemoFigure | string)[] };
  /**
   * Where the company is built from an example on the Customer journey page (same key): per stage, in order, what
   * the customer needs, what is offered, the signal and what holds them back, which the example does not tell.
   */
  stages?: StageFacts[];
  /**
   * One figure per way in of the example, in the order of its doors: how many come through that reason, counted
   * where they meet the company (its last stage). Its values come from `series` like any other.
   */
  doorFigures?: DemoFigure[];
  /** One figure per stage of the journey, measuring the step into the next one; in the order of the stages. */
  stageFigures: (DemoFigure | string)[];
  /** Library KPIs the company counts beside the ones its skills brought. */
  libraryKpis: string[];
  targets: Record<string, number>;
  desk: string[];
  /** The plan's revenue or growth path for the next twelve months: worst, base, best, from now to then. */
  path: { kpi: string; worst: [number, number]; base: [number, number]; best: [number, number] };
  series: DemoSeries[];
  /** Limit per budget; one of a word of its own gets the name people read. */
  budgets: [string, number, L?][];
  projects: DemoProject[];
  records: DemoRecord[];
  expenses: { daysAgo: number; by: string; category: string; slug: string; what: L; amount: number; status: "spent" | "planned"; vendor?: string; recurring?: boolean; project?: number }[];
  calendar: { name: L; weekly: L; weeklyTime: string; event: L; eventIn: number; place: L };
  document: { project: number; title: L; csv?: string; text?: L };
  /** What the human asked earlier and how it was done; and what the human decided earlier. */
  oldTask: { title: L; done: L; by: string };
  closed: DemoItem[];
  /** Last night's work, as journal entries of the members. */
  night: { hour: number; minute: number; by: string; text: L; type: string; refs?: { kind: string; key: string }[]; records?: DemoRecord[]; deliveries?: { source: string; contract: string; key: string; data: Record<string, unknown> }[] }[];
  /** The doors its systems deliver through, set up in the first days: a name and the system from the catalogue. */
  sources: { name: string; provider: string }[];
  /** What waits for the founder this morning. */
  open: DemoItem[];
  /** The figure each of the timetable's runs reports, by skill. */
  runs: Record<string, { by: string; summary: L; figures: Record<string, number> }>;
  /** Recurring work the company put on its timetable itself, besides what its skills brought: whose it is, when it is done every day and what its last run reports. Without a summary its run was never reported, so the timetable shows one that was missed. */
  timetable?: { by: string; title: L; time: string; summary?: L }[];
  /**
   * The company's archived mailbox: its conversations of the last weeks, so the mail archive shows what waits for an
   * answer, what was answered and who sent it. A mail is by them, by a member (its key) or by the founder; a day and
   * a time back from this morning (07:00). `read`: the member read what came in last and left it open. `log`: what each member's journal says about the mails it sent.
   */
  mails?: { account: string; threads: DemoThread<L>[]; log: Record<string, L> };
  /** The team is placed under the main AI, so the Office opens as an organigram. */
  placed?: true;
  /** The team at work this morning: a task each member sits at now, given by the founder or by another member (who then waits on it). */
  atWork?: DemoAtWork<L>[];
  /**
   * The team room's last days, a few lines in the room of a project still open (by its position), and the rooms
   * the co-founder made besides: standing working groups for some of the team, and one with a guest from outside on a contact;
   * each with its board and wall (`DemoWall`).
   */
  talk: { team: DemoTalk[]; teamWall: DemoWall; project: { project: number; lines: DemoTalk[]; wall: DemoWall }; rooms: DemoRoom[]; pairs?: DemoPair[] };
  task: L;
  /** What the founder asked for the stage furthest from its target, by its position. */
  journeyTask: { stage: number; text: L };
  access: string;
};

export const DEMO_COMPANIES: Record<Exclude<DemoExample, "coffee">, DemoCompany> = { photo_channel: PHOTO_CHANNEL, club_app: CLUB_APP, ai_agency: AI_AGENCY, heating: HEATING, pharmacy: PHARMACY, language_school: LANGUAGE_SCHOOL, campsite: CAMPSITE, camper_app: CAMPER_APP, pottery_school: POTTERY_SCHOOL, builder: BUILDER, property_management: PROPERTY_MANAGEMENT };
