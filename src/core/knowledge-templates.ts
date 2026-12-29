/**
 * The knowledge library: the documents a business is usually asked for by its co-founder. What is true about a
 * company only the company knows, so such a template is headings and questions, never content. Each names the
 * skills that look it up, so the document comes along with them once it is filled in.
 *
 * The one exception is craft (`written`, in `craft.ts`): how a kind of work is done well is the same for every
 * company, so those documents come written and count as knowledge from the first day.
 */
import { CRAFT } from "./craft";
import { GROWTH_KNOWLEDGE } from "./pack-growth";
import type { Packed } from "./packs";
import type { Locale } from "@/i18n/locales";
import type { KpiCategory } from "./kpi-templates";

type L = Record<Locale, string>;
/** How a document is used: a guideline is handed over with the skill, facts are looked up, a template is taken when writing, a report is only filed. */
export const DOC_KINDS = ["guideline", "facts", "template", "report"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
/** `written`: craft that comes with its content. Every other template is questions, and a document still equal to it counts as missing. */
export type KnowledgeTemplate = Packed & { key: string; kind: Exclude<DocKind, "report">; area: KpiCategory; title: L; body: L; skills: string[]; written?: true;
  /** Earlier wordings of the body. A document still equal to one of them is as unwritten as one equal to the body. */
  earlier?: L[] };

export const KNOWLEDGE_TEMPLATES: KnowledgeTemplate[] = [
  ...GROWTH_KNOWLEDGE,
  ...CRAFT,
  // The papers of the first days, one per step of settling in. The co-founder writes the first by itself and each
  // of the others after the founder's yes;
  // they belong to no single skill. The concept is a guideline and so comes with every skill from then on.
  {
    // What the AI the founder brought can do, found out by trying. A guideline, so every skill gets it and no
    // piece of work is planned on a hand that is not there.
    pack: "all", key: "abilities", kind: "guideline", area: "steering", skills: [],
    title: { en: "What I can do here", de: "Was ich hier kann" },
    body: {
      en: "## What I tried, and it worked\nEach with what I tried it on.\n\n## What I cannot do here, and what follows for the work\nFor each: who does it instead, or that it stays undone.\n\n## The one thing worth switching on\n\n## Tried on, and in which AI",
      de: "## Was ich ausprobiert habe und was ging\nJeweils mit dem, woran ich es ausprobiert habe.\n\n## Was ich hier nicht kann, und was daraus für die Arbeit folgt\nJeweils: wer es stattdessen tut, oder dass es liegen bleibt.\n\n## Das eine, das sich einzuschalten lohnt\n\n## Ausprobiert am, und in welcher KI",
    },
  },
  {
    // What the founder already built in the AI they brought (its memory, other bots, recurring tasks, files) and
    // where each piece goes here; or that they start fresh. Facts, so it is found by title, not read with every skill.
    pack: "all", key: "inventory", kind: "facts", area: "steering", skills: [],
    title: { en: "What your AI already knew", de: "Was deine KI schon wusste" },
    body: {
      en: "## The way we chose\nFresh start, or taking over what is already there.\n\n## What I found there\nMemory and instructions, other bots or projects, recurring tasks, files, connectors.\n\n## Where each goes here\nPiece, where it goes, why, taken or left.\n\n## What I left out, and why\n\n## Looked at on, and in which AI",
      de: "## Der Weg, den wir gewählt haben\nFrisch anfangen, oder übernehmen, was schon da ist.\n\n## Was ich dort gefunden habe\nGedächtnis und Anweisungen, andere Bots oder Projekte, wiederkehrende Aufgaben, Dateien, Connectors.\n\n## Wohin was hier gehört\nStück, wohin, warum, übernommen oder gelassen.\n\n## Was ich weggelassen habe, und warum\n\n## Angesehen am, und in welcher KI",
    },
  },
  {
    pack: "all", key: "understanding", kind: "facts", area: "steering", skills: [],
    title: { en: "How I understood you", de: "So habe ich dich verstanden" },
    body: {
      en: "## In five sentences\nWhat the business is, who it is for, and what the founder wants.\n\n## Where it should stand in two or three years\n\n## What the founder brings and what is out of the question\n\n## What is still unclear",
      de: "## In fünf Sätzen\nWas das Geschäft ist, für wen es ist und was der Gründer will.\n\n## Wo es in zwei, drei Jahren stehen soll\n\n## Was der Gründer einbringt und was nicht in Frage kommt\n\n## Was noch unklar ist",
    },
  },
  {
    pack: "all", key: "goal", kind: "facts", area: "steering", skills: [],
    title: { en: "Where we want to go, checked", de: "Wohin wir wollen, geprüft" },
    body: {
      en: "## Where we want to go\nWhat is counted, how many, by when. And the milestone in four weeks.\n\n## Why this and not another\nWhat the founder named first, and what changed after checking.\n\n## The calculation behind it\n\n## What is realistic in what time",
      de: "## Wohin wir wollen\nWas gezählt wird, wie viel, bis wann. Und der Meilenstein in vier Wochen.\n\n## Warum dieses und kein anderes\nWas der Gründer zuerst genannt hat, und was sich nach dem Prüfen geändert hat.\n\n## Die Rechnung dahinter\n\n## Was in welcher Zeit realistisch ist",
    },
    earlier: [{
      en: "## The goal\nWhat is counted, how many, by when. And the milestone in four weeks.\n\n## Why this and not another\nWhat the founder named first, and what changed after checking.\n\n## The calculation behind it\n\n## What is realistic in what time",
      de: "## Das Ziel\nWas gezählt wird, wie viel, bis wann. Und das Zwischenziel in vier Wochen.\n\n## Warum dieses und kein anderes\nWas der Gründer zuerst genannt hat, und was sich nach dem Prüfen geändert hat.\n\n## Die Rechnung dahinter\n\n## Was in welcher Zeit realistisch ist",
    }],
  },
  {
    pack: "all", key: "concept", kind: "guideline", area: "steering", skills: [],
    title: { en: "Our concept", de: "Unser Konzept" },
    body: {
      en: "## What we do, in which order\nThe levers chosen for this business, and why these.\n\n## What runs side by side as a test\nEach with its measurement and the date after which it stays or ends.\n\n## What we leave, and why\n\n## How we see whether it works",
      de: "## Was wir tun, in welcher Reihenfolge\nDie Hebel, die für dieses Geschäft gewählt sind, und warum diese.\n\n## Was nebeneinander als Test läuft\nJeder mit seiner Messung und der Frist, nach der er bleibt oder endet.\n\n## Was wir lassen, und warum\n\n## Woran wir sehen, ob es wirkt",
    },
  },
  {
    // The story the customer journey is built from (skill map_journey), in the customer's words.
    pack: "all", key: "buying_timeline", kind: "facts", area: "steering", skills: ["map_journey", "plan_backwards"],
    title: { en: "How our customers buy", de: "Wie unsere Kunden kaufen" },
    body: {
      en: "## One real customer\nWho, and when. In their words where possible.\n\n## What set it off\nThe event or the discontent, and when the first thought came.\n\n## Looking around\nWhat they did without committing: whom they asked, what they read or tried.\n\n## The active search\nWhat happened that they searched in earnest, and what they compared.\n\n## The decision\nWhat made them decide, and what almost held them back.\n\n## The first result\nWhat they felt as progress, and when.\n\n## What was told and what is assumed",
      de: "## Ein echter Kunde\nWer, und wann. Wo möglich in seinen Worten.\n\n## Was es ausgelöst hat\nDas Ereignis oder die Unzufriedenheit, und wann der erste Gedanke kam.\n\n## Das Umschauen\nWas er getan hat, ohne sich festzulegen: wen er gefragt, was er gelesen oder ausprobiert hat.\n\n## Die aktive Suche\nWas passiert ist, dass er ernsthaft gesucht hat, und was er verglichen hat.\n\n## Die Entscheidung\nWas ihn entscheiden ließ, und was ihn fast zurückgehalten hätte.\n\n## Das erste Ergebnis\nWas er als Fortschritt gespürt hat, und wann.\n\n## Was erzählt wurde und was angenommen ist",
    },
  },
  {
    pack: "all", key: "findings", kind: "facts", area: "steering", skills: [],
    title: { en: "What I found", de: "Was ich vorgefunden habe" },
    body: {
      en: "## The findings, by size\nAt most five, each with its evidence.\n\n## What stays and what can go\n\n## What I could not see\n\n## Which access I need, and what for",
      de: "## Die Befunde, der Größe nach\nHöchstens fünf, jeder mit Beleg.\n\n## Was bleibt und was weg kann\n\n## Was ich nicht sehen konnte\n\n## Welchen Zugang ich brauche, und wofür",
    },
  },
  {
    // What a founder and their co-founder agree on in the first week. It belongs to no single skill, so it comes with every one.
    pack: "all", key: "working_agreement", kind: "guideline", area: "steering", skills: [],
    title: { en: "How we work together", de: "So arbeiten wir zusammen" },
    body: {
      en: "## What matters most\nWhen speed, cost and care pull apart: which wins?\n\n## Where it hurts right now\nWhat should be sorted out first?\n\n## What you decide alone\nUp to where without asking, and what always needs my yes?\n\n## How we keep in touch\nHow often do I want to hear from you, and how do you reach me when it is urgent?",
      de: "## Was am wichtigsten ist\nWenn Tempo, Kosten und Sorgfalt gegeneinander stehen: Was gewinnt?\n\n## Wo es gerade brennt\nWas soll zuerst in Ordnung kommen?\n\n## Was du allein entscheidest\nBis wohin ohne Rückfrage, und was braucht immer mein Ja?\n\n## Wie wir uns abstimmen\nWie oft will ich von dir hören, und wie erreichst du mich, wenn es eilt?",
    },
  },
  {
    // The company's experience in words: what the weekly review and the monthly outlook conclude for good.
    pack: "all", key: "lessons", kind: "guideline", area: "steering", skills: [],
    title: { en: "What we have learned", de: "Was wir gelernt haben" },
    body: {
      en: "## What did not work\nWhat we tried and what came of it. With the date and the reason.\n\n## What works well\nWhat we keep doing, and why.\n\n## What to watch\nWhat goes wrong when nobody looks.",
      de: "## Was nicht funktioniert hat\nWas wir versucht haben und was daraus wurde. Mit Datum und Grund.\n\n## Was gut funktioniert\nWas wir beibehalten, und warum.\n\n## Worauf zu achten ist\nWas schiefgeht, wenn niemand hinsieht.",
    },
  },
  {
    // Where the co-founder left off, for whichever AI comes next: kept current at the end of every session, read
    // first after the founder switched the AI it thinks with (`cofounderSwitch`).
    pack: "all", key: "handoff", kind: "facts", area: "steering", skills: [],
    title: { en: "Where I left off", de: "Wo ich stehe" },
    body: {
      en: "## In the middle of\nWhat I am working on right now, and the next step of each.\n\n## Promised\nWhat I told the founder I would do, and by when.\n\n## Waiting on\nWhat waits on the founder, on a team member or on someone outside, since when.\n\n## Said in conversation\nWhat the founder and I agreed in a chat that is not recorded anywhere else.",
      de: "## Gerade dabei\nWoran ich gerade arbeite, und der nächste Schritt dazu.\n\n## Versprochen\nWas ich dem Gründer zugesagt habe, und bis wann.\n\n## Wartet auf\nWas auf den Gründer, ein Teammitglied oder jemanden draußen wartet, seit wann.\n\n## Im Gespräch gesagt\nWas wir in einem Chat vereinbart haben, das sonst nirgends steht.",
    },
  },
  {
    key: "tone", kind: "guideline", area: "customers", skills: ["answer_where_is_my_order", "triage_requests", "handle_complaint", "handle_return", "watch_shipments", "answer_reviews_and_cases"],
    title: { en: "How we write to customers", de: "Wie wir Kunden schreiben" },
    body: {
      en: "## Address\nFirst name or surname? Formal or informal?\n\n## Tone\nThree words that describe how we sound. One sentence we would never write.\n\n## Length\nHow long may an answer be? Do we explain or get to the point?\n\n## Sign-off\nWho signs, and with which name?\n\n## What we never do\nFor example: blame the carrier, promise a date we do not know, use exclamation marks.",
      de: "## Anrede\nDuzen oder siezen wir? Vorname oder Nachname?\n\n## Ton\nDrei Wörter, die beschreiben, wie wir klingen. Ein Satz, den wir nie schreiben würden.\n\n## Länge\nWie lang darf eine Antwort sein? Erklären wir oder kommen wir zur Sache?\n\n## Gruß\nWer unterschreibt, und mit welchem Namen?\n\n## Was wir nie tun\nZum Beispiel: dem Paketdienst die Schuld geben, ein Datum versprechen, das wir nicht kennen, Ausrufezeichen.",
    },
  },
  {
    key: "reply_templates", kind: "template", area: "customers", skills: ["answer_where_is_my_order", "watch_shipments", "handle_return", "change_or_cancel_order"],
    title: { en: "Answers we send often", de: "Antworten, die wir oft schicken" },
    body: {
      en: "Write each answer the way you would send it. Your co-founder adapts names, numbers and dates.\n\n## Where is my order: on its way\n\n## Where is my order: delayed\n\n## The parcel could not be delivered\n\n## How to return something\n\n## The order can no longer be changed\n\n## The refund is on its way",
      de: "Schreibe jede Antwort so, wie du sie schicken würdest. Dein Co-Founder passt Namen, Nummern und Daten an.\n\n## Wo ist mein Paket: unterwegs\n\n## Wo ist mein Paket: verspätet\n\n## Das Paket konnte nicht zugestellt werden\n\n## So schickst du etwas zurück\n\n## Der Auftrag lässt sich nicht mehr ändern\n\n## Die Erstattung ist unterwegs",
    },
  },
  {
    key: "returns_policy", kind: "facts", area: "customers", skills: ["handle_return", "restock_return", "refund_customer"],
    title: { en: "Returns: what applies", de: "Retouren: was gilt" },
    body: {
      en: "## Period\nHow many days may a customer return? From delivery or from order?\n\n## Who pays the return shipping?\n\n## Condition\nWhat do we take back: unopened only, tried on, used? What not at all (hygiene articles, custom-made)?\n\n## How does the customer send it back?\nLabel from us, their own, a returns portal? To which address?\n\n## When is the money refunded?\nOn announcement, on receipt, after inspection?\n\n## Business customers\nDo the same rules apply?",
      de: "## Frist\nWie viele Tage darf ein Kunde zurückschicken? Ab Zustellung oder ab Bestellung?\n\n## Wer zahlt den Rückversand?\n\n## Zustand\nWas nehmen wir zurück: nur ungeöffnet, anprobiert, benutzt? Was gar nicht (Hygieneartikel, Sonderanfertigungen)?\n\n## Wie schickt der Kunde zurück?\nEtikett von uns, eigenes, ein Retourenportal? An welche Adresse?\n\n## Wann wird erstattet?\nBei Ankündigung, bei Eingang, nach Prüfung?\n\n## Geschäftskunden\nGelten dieselben Regeln?",
    },
  },
  {
    key: "goodwill", kind: "guideline", area: "customers", skills: ["handle_complaint", "refund_customer", "answer_reviews_and_cases"],
    title: { en: "When we are generous", de: "Wann wir kulant sind" },
    body: {
      en: "The amounts are rules (Rules page). Here is the thinking behind them.\n\n## When do we give in although we would be in the right?\n\n## When do we not?\nFor example: repeated cases from the same customer, clear misuse.\n\n## What do we offer first?\nReplacement, refund, voucher, a part of the price?\n\n## Regular customers\nAre they treated differently? How do we recognise one?",
      de: "Die Beträge sind Regeln (Seite Regeln). Hier steht die Haltung dahinter.\n\n## Wann geben wir nach, obwohl wir im Recht wären?\n\n## Wann nicht?\nZum Beispiel: wiederholte Fälle desselben Kunden, klarer Missbrauch.\n\n## Was bieten wir zuerst an?\nErsatz, Erstattung, Gutschein, einen Teil des Preises?\n\n## Stammkunden\nWerden sie anders behandelt? Woran erkennen wir einen?",
    },
  },
  {
    key: "shipping_terms", kind: "facts", area: "fulfilment", skills: ["check_new_orders", "answer_where_is_my_order", "split_or_backorder", "close_shipping_day"],
    title: { en: "Shipping: what we promise", de: "Versand: was wir zusagen" },
    body: {
      en: "## Cut-off\nUntil what time does an order ship the same day? On which weekdays do we ship?\n\n## Delivery times we state\nPer country and shipping method.\n\n## Carriers\nWhich carrier for which goods, size or country?\n\n## Shipping costs and free shipping threshold\n\n## Countries we do not ship to\n\n## What the warehouse manages on a normal day\nOrders per day, so a peak is noticed.",
      de: "## Annahmeschluss\nBis wann geht ein Auftrag am selben Tag raus? An welchen Wochentagen versenden wir?\n\n## Lieferzeiten, die wir nennen\nJe Land und Versandart.\n\n## Paketdienste\nWelcher Dienst für welche Ware, Größe oder welches Land?\n\n## Versandkosten und Freigrenze\n\n## Länder, in die wir nicht liefern\n\n## Was das Lager an einem normalen Tag schafft\nAufträge pro Tag, damit eine Spitze auffällt.",
    },
  },
  {
    key: "carrier_deadlines", kind: "facts", area: "fulfilment", skills: ["claim_from_carrier", "watch_shipments"],
    title: { en: "Carriers: claims and deadlines", de: "Paketdienste: Schadensfälle und Fristen" },
    body: {
      en: "One section per carrier.\n\n## Carrier name\n- Deadline to report damage, from delivery:\n- Deadline to report a loss:\n- Where and how a claim is filed:\n- What they demand as proof:\n- Insured up to which value:\n- Our customer number and contact:",
      de: "Ein Abschnitt je Paketdienst.\n\n## Name des Paketdienstes\n- Frist für die Schadensmeldung, ab Zustellung:\n- Frist für die Verlustmeldung:\n- Wo und wie ein Fall gemeldet wird:\n- Was als Nachweis verlangt wird:\n- Versichert bis zu welchem Wert:\n- Unsere Kundennummer und Ansprechpartner:",
    },
  },
  {
    key: "supplier_terms", kind: "facts", area: "purchasing", skills: ["prepare_reorder", "plan_demand", "confirm_purchase_order", "chase_late_delivery", "check_supplier_invoice"],
    title: { en: "Suppliers: terms and lead times", de: "Lieferanten: Konditionen und Lieferzeiten" },
    body: {
      en: "One section per supplier.\n\n## Supplier name\n- Contact, email, language:\n- Lead time from order to arrival:\n- Minimum order quantity or value:\n- Terms of payment and delivery:\n- How we order (email, portal, form):\n- What usually goes wrong, and who to call then:\n- Second source for the same articles:",
      de: "Ein Abschnitt je Lieferant.\n\n## Name des Lieferanten\n- Ansprechpartner, E-Mail, Sprache:\n- Lieferzeit von der Bestellung bis zum Eingang:\n- Mindestbestellmenge oder -wert:\n- Zahlungs- und Lieferbedingungen:\n- Wie wir bestellen (E-Mail, Portal, Formular):\n- Was üblicherweise schiefgeht, und wen man dann anruft:\n- Zweite Quelle für dieselben Artikel:",
    },
  },
  {
    key: "b2b_prices", kind: "facts", area: "customers", skills: ["answer_business_enquiry", "release_order_on_account"],
    title: { en: "Business customers: prices and terms", de: "Geschäftskunden: Preise und Konditionen" },
    body: {
      en: "## Who counts as a business customer?\nWhat do we ask for (VAT id, trade licence)?\n\n## Price lists and volume discounts\nFrom which quantity which discount?\n\n## Payment on account\nFor whom, from when, with which payment term?\n\n## Minimum order value\n\n## What we never agree to without asking you\nFor example: exclusivity, consignment stock, special production.",
      de: "## Wer gilt als Geschäftskunde?\nWas verlangen wir (USt-IdNr., Gewerbenachweis)?\n\n## Preislisten und Mengenrabatte\nAb welcher Menge welcher Rabatt?\n\n## Kauf auf Rechnung\nFür wen, ab wann, mit welchem Zahlungsziel?\n\n## Mindestbestellwert\n\n## Was wir nie ohne Rückfrage zusagen\nZum Beispiel: Exklusivität, Konsignationslager, Sonderanfertigung.",
    },
  },
  {
    key: "marketplace_rules", kind: "facts", area: "channels", skills: ["watch_marketplace_health", "answer_reviews_and_cases", "sync_channels"],
    title: { en: "Marketplaces: their rules and our limits", de: "Marktplätze: ihre Regeln und unsere Grenzen" },
    body: {
      en: "One section per marketplace.\n\n## Marketplace name\n- The figures they measure us by, and their limits (late shipment, cancellation, defect rate):\n- How fast a customer message must be answered:\n- How fast an order must ship:\n- What we may offer a customer in a case without asking you:\n- Which articles we sell there and which not:\n- How prices there relate to our shop's:",
      de: "Ein Abschnitt je Marktplatz.\n\n## Name des Marktplatzes\n- Die Kennzahlen, an denen er uns misst, und ihre Grenzwerte (verspäteter Versand, Stornoquote, Mängelquote):\n- Wie schnell eine Kundennachricht beantwortet sein muss:\n- Wie schnell ein Auftrag versendet sein muss:\n- Was wir einem Kunden in einem Fall ohne Rückfrage anbieten dürfen:\n- Welche Artikel wir dort verkaufen und welche nicht:\n- Wie die Preise dort zu denen im Shop stehen:",
    },
  },
  {
    key: "fixed_costs", kind: "facts", area: "finance", skills: ["forecast_cash", "check_margins"],
    title: { en: "Fixed costs and payment dates", de: "Fixkosten und Zahltermine" },
    body: {
      en: "## What leaves the account every month, and on which day?\nRent, wages, software, loans, leasing.\n\n## What leaves it less often?\nTax prepayments, insurance, annual fees: amount and month.\n\n## Costs per parcel\nShipping, packaging, picking, for the margin per article.\n\n## Where the current bank balance comes from\nWho tells the co-founder, and how often?",
      de: "## Was geht jeden Monat vom Konto, und an welchem Tag?\nMiete, Löhne, Software, Kredite, Leasing.\n\n## Was geht seltener ab?\nSteuervorauszahlungen, Versicherungen, Jahresgebühren: Betrag und Monat.\n\n## Kosten je Paket\nVersand, Verpackung, Kommissionierung, für die Marge je Artikel.\n\n## Woher der aktuelle Kontostand kommt\nWer nennt ihn dem Co-Founder, und wie oft?",
    },
  },
  {
    key: "season_calendar", kind: "facts", area: "steering", skills: ["plan_demand", "prepare_peak"],
    title: { en: "Seasons, campaigns and peaks", de: "Saison, Aktionen und Spitzen" },
    body: {
      en: "## Our strong and weak months\nRoughly how much more or less than an average month?\n\n## Fixed dates\nBlack Friday, Christmas, start of season, trade fairs: date and what we expect.\n\n## Planned campaigns\nWhen, which articles, which discount.\n\n## What went wrong at the last peak",
      de: "## Unsere starken und schwachen Monate\nGrob wie viel mehr oder weniger als ein Durchschnittsmonat?\n\n## Feste Termine\nBlack Friday, Weihnachten, Saisonstart, Messen: Datum und was wir erwarten.\n\n## Geplante Aktionen\nWann, welche Artikel, welcher Rabatt.\n\n## Was bei der letzten Spitze schiefging",
    },
  },
  {
    key: "packaging", kind: "facts", area: "fulfilment", skills: ["close_shipping_day", "receive_goods"],
    title: { en: "Packing and goods-in: how it is done here", de: "Verpacken und Wareneingang: wie es bei uns läuft" },
    body: {
      en: "## How an order is packed\nBox sizes, filling material, what goes into every parcel (flyer, return slip).\n\n## Articles that need special care\nFragile, liquid, heavy, with a best-before date.\n\n## Goods-in\nWho checks a delivery, against what, and where is a discrepancy reported?\n\n## Where what is stored\nOnly as far as it helps to find things.",
      de: "## Wie ein Auftrag verpackt wird\nKartongrößen, Füllmaterial, was in jedes Paket gehört (Flyer, Retourenschein).\n\n## Artikel, die besondere Sorgfalt brauchen\nZerbrechlich, flüssig, schwer, mit Haltbarkeitsdatum.\n\n## Wareneingang\nWer prüft eine Lieferung, wogegen, und wo wird eine Abweichung gemeldet?\n\n## Wo was lagert\nNur so weit, wie es beim Finden hilft.",
    },
  },
  {
    key: "who_decides", kind: "guideline", area: "steering", skills: [],
    title: { en: "Who is responsible for what", de: "Wer wofür zuständig ist" },
    body: {
      en: "## People\nName, what they decide, how to reach them, when not.\n\n## What the co-founder may decide alone\n\n## What always goes to a human\n\n## When it is urgent\nWhat counts as urgent, and who is told how (not only the desk)?\n\n## Holidays and absences\nWho stands in?",
      de: "## Menschen\nName, was sie entscheiden, wie man sie erreicht, wann nicht.\n\n## Was der Co-Founder allein entscheiden darf\n\n## Was immer an einen Menschen geht\n\n## Wenn es eilt\nWas gilt als dringend, und wer erfährt es wie (nicht nur auf dem Schreibtisch)?\n\n## Urlaub und Abwesenheit\nWer vertritt?",
    },
  },
];
