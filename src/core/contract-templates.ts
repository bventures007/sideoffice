/**
 * The contract library: the kinds of objects a commerce business keeps. A contract is a JSON schema, rules in
 * plain language, and the fields that are business keys in the flight recorder.
 */
import { GROWTH_CONTRACTS } from "./pack-growth";
import type { Packed } from "./packs";
import type { Locale } from "@/i18n/locales";
import type { RetentionKind } from "./retention";
import type { ContractIdentity, RefPaths } from "./refs";

type L = Record<Locale, string>;
export type ContractTemplate = Packed & { name: string; title: L; rules: L; schema: Record<string, unknown>; refs: RefPaths; identity?: ContractIdentity; /** What kind of record its objects are for keeping (`retention.ts`). */ retention?: RetentionKind; starter?: boolean };

const text = { type: "string" };
/** A field that says something about a person: sealed for them in the journal, erased with them. */
const personalText = { type: "string", "x-personal": true } as const;
const num = { type: "number" };

export const CONTRACT_TEMPLATES: ContractTemplate[] = [
  {
    // Someone we give work to: a craftsman, a service, a supplier for a job, an insurer. One kind for every
    // collection, so asking partners by priority and following their answers works the same everywhere.
    pack: "all", name: "partner", title: { en: "Partner", de: "Partner" },
    rules: {
      en: `Someone we give work to or pass a case on to: a craftsman, a service, an insurer, a lawyer.\n- key = a short word for the name (e.g. "moeller").\n- trade = what they do, one word (plumbing, electrics, locksmith, insurance).\n- priority: 1 is asked first; the next is asked when the first does not answer in time or says no.\n- emergency: whether they come at night and on holidays.\n- status: active, paused (not asked for now).\n- Who they are (name, email, phone) is handed to their contact in the address book when it is saved, and the record keeps the contact's key in contact; mail them with that key (mail_send to the contact's key). Give contact where you know it (contact_find).`,
      de: `Jemand, dem wir Arbeit geben oder einen Fall weitergeben: ein Handwerker, ein Dienstleister, ein Versicherer, eine Anwältin.\n- key = ein kurzes Wort für den Namen (z. B. "moeller").\n- trade = was sie machen, ein Wort (sanitaer, elektro, schluesseldienst, versicherung).\n- priority: 1 wird zuerst gefragt; der Nächste, wenn der Erste nicht rechtzeitig antwortet oder absagt.\n- emergency: ob sie nachts und an Feiertagen kommen.\n- status: active, paused (gerade nicht gefragt).\n- Wer sie sind (Name, E-Mail, Telefon), geht beim Speichern an ihren Kontakt im Adressbuch, und der Datensatz behält den Schlüssel des Kontakts in contact; schreib ihnen über diesen Schlüssel (mail_send an den Schlüssel des Kontakts). Gib contact an, wo du ihn kennst (contact_find).`,
    },
    schema: { type: "object", required: ["trade"], anyOf: [{ required: ["name"] }, { required: ["email"] }, { required: ["contact"] }], properties: { contact: text, name: text, trade: text, area: text, priority: num, emergency: { type: "boolean" }, email: personalText, phone: personalText, status: { enum: ["active", "paused"] }, notes: text } },
    refs: {},
    identity: { relation: "partner", kind: "organization", fields: { name: "name", email: "email", phone: "phone" } },
  },
  {
    // Money that leaves the company because the co-founder decided or prepared it. One kind for every collection,
    // so the budgets per category and month and all spending per day (`spend_*`) have one place to add up.
    pack: "all", name: "expense", starter: true, retention: "booking_record", title: { en: "Expense", de: "Ausgabe" },
    rules: {
      en: `Money that goes out: a tool or subscription, a fee, a refund, a reorder, anything else that costs.\n- Save it BEFORE the money is spent, with status planned. A plan is free; from approved on, the budget of its category decides whether it needs the founder's yes, and approval then carries the id of the question they said yes to.\n- key = category and date with a short word (e.g. "tools:2026-12-01-newsletter").\n- category is the kind of spending, one short lower-case word. The company's budgets say which categories it has (budget_read); the usual ones are tools (tools and subscriptions), creators (creators and partners), refunds (refunds and goodwill), reorders (orders placed with suppliers) and other. Use an existing category where one fits; a new word is a category without a budget, which counts against the total budget only. Advertising is not an expense here: it is a campaign.\n- month as YYYY-MM and day as YYYY-MM-DD of when it is spent, so a month's and a day's spending can be added up.\n- A cost that returns every month is saved once per month, each time with recurring true, so the month ahead can count on it.\n- project carries the id of the project it is spent for (project_list), if any: the project's budget is then checked as well.\n- about names what it belongs to (an order, a credit note, a purchase order). Set status spent once it is paid.`,
      de: `Geld, das rausgeht: ein Tool oder Abo, ein Honorar, eine Erstattung, eine Nachbestellung, alles andere, was kostet.\n- Speichere sie, BEVOR das Geld ausgegeben wird, mit Status planned. Ein Plan ist frei; ab approved entscheidet das Budget ihres Bereichs, ob sie das Ja des Gründers braucht, und approval trägt dann die id der Frage, zu der er Ja gesagt hat.\n- key = Bereich und Datum mit einem kurzen Wort (z. B. "tools:2026-12-01-newsletter").\n- category ist die Art der Ausgabe, ein kurzes kleingeschriebenes Wort. Die Budgets der Firma sagen, welche Bereiche es gibt (budget_read); die üblichen sind tools (Tools und Abos), creators (Creator und Partner), refunds (Erstattungen und Kulanz), reorders (Bestellungen bei Lieferanten) und other. Nimm einen vorhandenen Bereich, wo einer passt; ein neues Wort ist ein Bereich ohne Budget, der nur gegen das Gesamtbudget zählt. Werbung ist hier keine Ausgabe: Sie ist eine Kampagne.\n- month als YYYY-MM und day als YYYY-MM-DD, wann sie anfällt, damit sich die Ausgaben eines Monats und eines Tages addieren lassen.\n- Kosten, die jeden Monat wiederkommen, werden je Monat einmal gespeichert, jedes Mal mit recurring true, damit der kommende Monat mit ihnen rechnen kann.\n- project trägt die id des Ziels, für das sie anfällt (project_list), falls es eines gibt: Dann wird auch das Budget des Ziels geprüft.\n- about nennt, wozu sie gehört (ein Auftrag, eine Gutschrift, eine Bestellung). Setze den Status auf spent, sobald bezahlt ist.`,
    },
    schema: { type: "object", required: ["category", "what", "amount", "month", "day", "status"], properties: { category: { type: "string", pattern: "^[a-z][a-z0-9_]{0,39}$" }, what: text, amount: num, currency: text, month: text, day: text, status: { enum: ["planned", "approved", "spent", "cancelled"] }, approval: text, vendor: text, about: text, project: text, recurring: { type: "boolean" } } },
    refs: { month: ["month"], day: ["day"], category: ["category"], vendor: ["vendor"], project: ["project"] },
  },
  {
    // A day in one of the company's own calendars: a fair, a launch day, a holiday, a meeting every other Monday.
    // A date, not work: what is to be done goes into the timetable. One kind for every collection.
    pack: "all", name: "calendar_entry", starter: true, title: { en: "Calendar entry", de: "Termin" },
    rules: {
      en: `A day (or several) in one of the company's calendars: a fair, a launch, a holiday, a meeting. It is a date, not work: work that recurs is a timetable entry.\n- calendar = the key of the calendar it is in (timetable_calendar_list).\n- key = calendar, date and a short word (e.g. "launch:2026-12-01-press").\n- date = the day it begins (YYYY-MM-DD); time HH:MM, left out for all day; endDate and endTime when it lasts longer.\n- To repeat it, set repeat (daily, weekly, monthly, quarterly, yearly). Without more it repeats on the date's own weekday, day or month. weekdays (1 = Monday) for several days a week; nth (1 to 4 or "last") for "the first Monday of the month", on the date's weekday; day "last" for the last day of the month; interval for every n; until or count to end it.\n- To leave out one occurrence, add its day to except. To change only one, leave it out and save a single entry on that day. To change it from one day on, set until to the day before and save a new entry from that day.`,
      de: `Ein Tag (oder mehrere) in einem Kalender der Firma: eine Messe, ein Start, ein Feiertag, ein Treffen. Es ist ein Termin, keine Arbeit: Arbeit, die wiederkehrt, ist ein Eintrag im Zeitplan.\n- calendar = der Schlüssel des Kalenders, in dem er steht (timetable_calendar_list).\n- key = Kalender, Datum und ein kurzes Wort (z. B. "launch:2026-12-01-presse").\n- date = der Tag, an dem er beginnt (JJJJ-MM-TT); time HH:MM, weggelassen für ganztägig; endDate und endTime, wenn er länger dauert.\n- Zum Wiederholen setze repeat (daily, weekly, monthly, quarterly, yearly). Ohne mehr wiederholt er sich am Wochentag, Tag oder Monat des Datums. weekdays (1 = Montag) für mehrere Tage pro Woche; nth (1 bis 4 oder "last") für „den ersten Montag im Monat“, am Wochentag des Datums; day "last" für den letzten Tag des Monats; interval für alle n; until oder count, um ihn enden zu lassen.\n- Um einen einzelnen Termin auszulassen, nimm seinen Tag in except auf. Um nur einen zu ändern, lass ihn aus und speichere an dem Tag einen einzelnen Termin. Um ihn ab einem Tag zu ändern, setze until auf den Tag davor und speichere ab dem Tag einen neuen.`,
    },
    schema: {
      type: "object",
      required: ["calendar", "title", "date"],
      properties: {
        calendar: text,
        title: text,
        date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        time: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
        endDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        endTime: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
        place: text,
        note: text,
        repeat: { enum: ["daily", "weekly", "monthly", "quarterly", "yearly"] },
        weekdays: { type: "array", items: { type: "integer", minimum: 1, maximum: 7 } },
        day: { anyOf: [{ type: "integer", minimum: 1, maximum: 31 }, { const: "last" }] },
        month: { type: "integer", minimum: 1, maximum: 12 },
        nth: { anyOf: [{ type: "integer", minimum: 1, maximum: 4 }, { const: "last" }] },
        interval: { type: "integer", minimum: 1, maximum: 99 },
        until: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        count: { type: "integer", minimum: 1, maximum: 1000 },
        except: { type: "array", items: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } },
        project: text,
      },
    },
    refs: { calendar: ["calendar"] },
  },
  ...GROWTH_CONTRACTS,
  {
    name: "order",
    retention: "booking_record",
    starter: true,
    title: { en: "Order", de: "Auftrag" },
    rules: {
      en: `An order can come from any source (shop, email, phone note).
- key = the source's order number with a source prefix (e.g. "shopify:1001").
- Only save when customer, at least one line and the shipping address are unambiguous.
- If unclear: reject the raw item or ask the human. Never guess.`,
      de: `Ein Auftrag kann aus jeder Quelle kommen (Shop, E-Mail, Telefonnotiz).
- key = Auftragsnummer der Quelle, mit Quell-Präfix (z. B. "shopify:1001").
- Nur speichern, wenn Kunde, mindestens eine Position und Lieferadresse eindeutig sind.
- Bei Unklarheit: Rohdatensatz ablehnen oder den Menschen fragen, nicht raten.`,
    },
    schema: {
      type: "object",
      required: ["source", "customer", "lines", "status"],
      properties: {
        source: text,
        orderedAt: text,
        status: { enum: ["open", "picking", "shipped", "cancelled"] },
        customer: { type: "object", required: ["name"], properties: { name: text, email: text }, "x-personal": true },
        shippingAddress: { ...text, "x-personal": true },
        lines: { type: "array", minItems: 1, items: { type: "object", required: ["sku", "quantity"], properties: { sku: text, title: text, quantity: { type: "number", exclusiveMinimum: 0 }, unitPrice: num } } },
        total: num,
        currency: text,
      },
    },
    refs: { day: ["orderedAt"], sku: ["lines[].sku"], customer: ["customer.email", "customer.name"] },
  },
  {
    name: "stock",
    starter: true,
    title: { en: "Stock", de: "Bestand" },
    rules: { en: "Stock per article. key = SKU. quantity is the physically available stock.", de: "Lagerbestand je Artikel. key = SKU. quantity ist der physisch verfügbare Bestand." },
    schema: { type: "object", required: ["sku", "quantity"], properties: { sku: text, title: text, quantity: num, reorderPoint: num, supplier: text } },
    refs: { sku: ["sku"], supplier: ["supplier"] },
  },
  {
    pack: "all", name: "customer",
    title: { en: "Customer", de: "Kunde" },
    rules: {
      en: "One record per customer: what being our customer is about. key = email address, or the customer number where there is one. Do not create a second record for the same person; update the existing one.\n- Who they are (name, email, phone, company, billing address) is handed to their contact in the address book when it is saved, and the record keeps the contact's key in contact. Give contact where you know it (contact_find); otherwise give who they are and the contact is found by the email or phone, or made.\n- A phone number without its country code stays on the record instead.",
      de: "Ein Datensatz je Kunde: was es ausmacht, unser Kunde zu sein. key = E-Mail-Adresse oder die Kundennummer, wo es eine gibt. Lege für dieselbe Person keinen zweiten Datensatz an; aktualisiere den bestehenden.\n- Wer er ist (Name, E-Mail, Telefon, Firma, Rechnungsadresse), geht beim Speichern an seinen Kontakt im Adressbuch, und der Datensatz behält den Schlüssel des Kontakts in contact. Gib contact an, wo du ihn kennst (contact_find); sonst gib an, wer er ist, und der Kontakt wird über E-Mail oder Telefon gefunden oder angelegt.\n- Eine Telefonnummer ohne Ländervorwahl bleibt stattdessen am Datensatz.",
    },
    schema: { type: "object", anyOf: [{ required: ["name"] }, { required: ["email"] }, { required: ["company"] }, { required: ["contact"] }], properties: { contact: text, name: personalText, email: personalText, phone: personalText, company: text, billingAddress: personalText, shippingAddress: personalText, creditLimit: num, paymentTerms: text, notes: text } },
    refs: {},
    identity: { relation: "customer", kind: "person", fields: { name: "name", email: "email", phone: "phone", organization: "company", address: "billingAddress" } },
  },
  {
    name: "product",
    title: { en: "Product", de: "Produkt" },
    rules: {
      en: "Master data of an article. key = SKU. Prices are net unless the rules of this business say otherwise.",
      de: "Stammdaten eines Artikels. key = SKU. Preise sind netto, sofern die Regeln dieses Geschäfts nichts anderes sagen.",
    },
    schema: { type: "object", required: ["sku", "title"], properties: { sku: text, title: text, price: num, cost: num, currency: text, supplier: text, weightGrams: num, active: { type: "boolean" } } },
    refs: { sku: ["sku"], supplier: ["supplier"] },
  },
  {
    name: "supplier",
    title: { en: "Supplier", de: "Lieferant" },
    rules: {
      en: "One record per supplier. key = the supplier's name as you use it everywhere else. Record lead time and minimum order so reorders can be calculated.\n- Who the supplier is (name, email, phone) is handed to its contact in the address book, an organisation, when it is saved; the record keeps the contact's key in contact. The people you deal with there are contacts of their own with this organisation (contact_save).",
      de: "Ein Datensatz je Lieferant. key = der Name des Lieferanten, wie du ihn überall sonst verwendest. Halte Lieferzeit und Mindestbestellmenge fest, damit Nachbestellungen berechnet werden können.\n- Wer der Lieferant ist (Name, E-Mail, Telefon), geht beim Speichern an seinen Kontakt im Adressbuch, eine Organisation; der Datensatz behält den Schlüssel des Kontakts in contact. Die Menschen, mit denen du dort zu tun hast, sind eigene Kontakte dieser Organisation (contact_save).",
    },
    schema: { type: "object", anyOf: [{ required: ["name"] }, { required: ["contact"] }], properties: { contact: text, name: text, email: text, phone: text, leadTimeDays: num, minimumOrder: num, paymentTerms: text, notes: text } },
    refs: {},
    identity: { relation: "supplier", kind: "organization", fields: { name: "name", email: "email", phone: "phone" } },
  },
  {
    name: "purchase_order",
    retention: "booking_record",
    title: { en: "Purchase order", de: "Bestellung beim Lieferanten" },
    rules: {
      en: "An order placed with a supplier. key = your purchase order number. Only save status \"ordered\" after the human approved it.",
      de: "Eine Bestellung bei einem Lieferanten. key = deine Bestellnummer. Speichere den Status „ordered“ erst, nachdem der Mensch freigegeben hat.",
    },
    schema: {
      type: "object",
      required: ["supplier", "lines", "status"],
      properties: { supplier: text, status: { enum: ["draft", "ordered", "partly_received", "received", "cancelled"] }, orderedAt: text, expectedAt: text, approval: text, lines: { type: "array", minItems: 1, items: { type: "object", required: ["sku", "quantity"], properties: { sku: text, quantity: num, unitCost: num } } }, total: num, currency: text },
    },
    refs: { day: ["orderedAt"], supplier: ["supplier"], sku: ["lines[].sku"] },
  },
  {
    pack: "all", name: "invoice", retention: "booking_record",
    title: { en: "Invoice", de: "Rechnung" },
    rules: {
      en: "An outgoing or incoming invoice. key = invoice number. direction says which. Store the document itself as a file and put its id in fileId.",
      de: "Eine Ausgangs- oder Eingangsrechnung. key = Rechnungsnummer. direction sagt, welche. Lege das Dokument selbst als Datei ab und trage seine Kennung in fileId ein.",
    },
    schema: { type: "object", required: ["direction", "total", "status"], properties: { direction: { enum: ["outgoing", "incoming"] }, status: { enum: ["open", "paid", "overdue", "cancelled"] }, order: text, customer: text, supplier: text, issuedAt: text, dueAt: text, total: num, currency: text, fileId: text } },
    refs: { day: ["issuedAt"], order: ["order"], customer: ["customer"], supplier: ["supplier"] },
  },
  {
    name: "payment",
    title: { en: "Payment", de: "Zahlung" },
    rules: {
      en: "A payment received or made. key = the bank's or payment provider's transaction id. Only set order or invoice when the match is certain.",
      de: "Ein Zahlungseingang oder -ausgang. key = die Transaktionskennung der Bank oder des Zahlungsanbieters. Trage order oder invoice nur ein, wenn die Zuordnung sicher ist.",
    },
    schema: { type: "object", required: ["amount", "direction"], properties: { direction: { enum: ["in", "out"] }, amount: num, currency: text, receivedAt: text, reference: text, payer: text, order: text, invoice: text } },
    refs: { day: ["receivedAt"], order: ["order"], invoice: ["invoice"], customer: ["payer"] },
  },
  {
    name: "shipment",
    title: { en: "Shipment", de: "Sendung" },
    rules: { en: "A parcel or delivery for an order. key = your shipment number or the first tracking number.", de: "Ein Paket oder eine Lieferung zu einem Auftrag. key = deine Sendungsnummer oder die erste Trackingnummer." },
    schema: { type: "object", required: ["order", "status"], properties: { order: text, carrier: text, status: { enum: ["prepared", "handed_over", "in_transit", "delivered", "returned"] }, shippedAt: text, parcels: { type: "array", items: { type: "object", properties: { tracking: text, weightGrams: num } } } } },
    refs: { day: ["shippedAt"], order: ["order"], tracking: ["parcels[].tracking"] },
  },
  {
    name: "return",
    title: { en: "Return", de: "Retoure" },
    rules: {
      en: "A return of goods by a customer. key = your return number. A refund is only recorded after the human approved it.",
      de: "Eine Rücksendung durch einen Kunden. key = deine Retourennummer. Eine Erstattung wird erst festgehalten, nachdem der Mensch freigegeben hat.",
    },
    schema: { type: "object", required: ["order", "status"], properties: { order: text, customer: text, reason: text, status: { enum: ["announced", "received", "refunded", "rejected"] }, lines: { type: "array", items: { type: "object", properties: { sku: text, quantity: num } } }, refund: num } },
    refs: { order: ["order"], customer: ["customer"], sku: ["lines[].sku"] },
  },
  {
    name: "goods_receipt",
    title: { en: "Goods receipt", de: "Wareneingang" },
    rules: {
      en: "A delivery from a supplier as it actually arrived. key = your receipt number, or purchase order number plus date. Record what arrived, not what was ordered; damaged pieces go into damaged, not into received.",
      de: "Eine Lieferung vom Lieferanten, wie sie tatsächlich ankam. key = deine Eingangsnummer oder Bestellnummer plus Datum. Halte fest, was ankam, nicht was bestellt war; Beschädigtes steht in damaged, nicht in received.",
    },
    schema: { type: "object", required: ["supplier", "receivedAt", "lines"], properties: { supplier: text, purchaseOrder: text, receivedAt: text, deliveryNote: text, lines: { type: "array", minItems: 1, items: { type: "object", required: ["sku", "received"], properties: { sku: text, ordered: num, received: num, damaged: num, batch: text, bestBefore: text } } }, discrepancy: { type: "boolean" }, note: text } },
    refs: { day: ["receivedAt"], supplier: ["supplier"], purchase_order: ["purchaseOrder"], sku: ["lines[].sku"] },
  },
  {
    name: "stock_movement",
    title: { en: "Stock movement", de: "Lagerbewegung" },
    rules: {
      en: "One change of stock with its reason. key = a number of your own that is never reused. quantity is positive for goods in and negative for goods out. Never correct a movement; record a new one that reverses it.",
      de: "Eine Bestandsänderung mit ihrem Grund. key = eine eigene Nummer, die nie wiederverwendet wird. quantity ist positiv bei Zugang und negativ bei Abgang. Korrigiere nie eine Bewegung; halte eine neue fest, die sie umkehrt.",
    },
    schema: { type: "object", required: ["sku", "quantity", "reason"], properties: { sku: text, quantity: num, reason: { enum: ["receipt", "shipment", "return", "count", "damage", "transfer", "correction"] }, at: text, location: text, order: text, goodsReceipt: text, note: text } },
    refs: { day: ["at"], sku: ["sku"], order: ["order"], goods_receipt: ["goodsReceipt"] },
  },
  {
    name: "credit_note",
    title: { en: "Credit note", de: "Gutschrift" },
    rules: {
      en: "Money owed back to a customer, or by a supplier to you. key = the credit note number. Only record one after the reason exists in the journal: a return received, an order cancelled, a claim accepted.",
      de: "Geld, das einem Kunden zusteht, oder das ein Lieferant dir schuldet. key = die Gutschriftsnummer. Halte sie erst fest, wenn der Grund im Journal steht: Retoure eingegangen, Auftrag storniert, Reklamation anerkannt.",
    },
    schema: { type: "object", required: ["direction", "amount", "reason", "status"], properties: { direction: { enum: ["outgoing", "incoming"] }, amount: num, currency: text, reason: { enum: ["return", "cancellation", "claim", "goodwill", "price"] }, status: { enum: ["open", "approved", "paid"] }, approval: text, order: text, invoice: text, customer: text, supplier: text, issuedAt: text, paidAt: text } },
    refs: { day: ["issuedAt"], order: ["order"], invoice: ["invoice"], customer: ["customer"], supplier: ["supplier"] },
  },
  {
    name: "ticket",
    title: { en: "Customer request", de: "Kundenanfrage" },
    rules: {
      en: "One matter a customer raised, however many messages it takes. key = your ticket number. A second message on the same matter updates this ticket; it does not open a new one.",
      de: "Ein Anliegen eines Kunden, egal wie viele Nachrichten es braucht. key = deine Ticketnummer. Eine zweite Nachricht in derselben Sache aktualisiert dieses Ticket; sie eröffnet kein neues.",
    },
    schema: { type: "object", required: ["kind", "status", "customer"], properties: { kind: { enum: ["where_is_my_order", "change_or_cancel", "return", "complaint", "refund", "business", "other"] }, status: { enum: ["open", "waiting_for_customer", "waiting_for_us", "closed"] }, customer: text, order: text, channel: text, subject: text, urgent: { type: "boolean" }, openedAt: text, answeredAt: text, closedAt: text } },
    refs: { customer: ["customer"], order: ["order"] },
  },
  {
    name: "payout",
    title: { en: "Payout", de: "Auszahlung" },
    rules: {
      en: "What a marketplace or payment provider paid out for a period. key = the provider's payout or settlement id. net must equal gross minus fees, refunds and chargebacks; if the report says otherwise, record the report's figures and note the difference.",
      de: "Was ein Marktplatz oder Zahlungsanbieter für einen Zeitraum ausgezahlt hat. key = die Auszahlungs- oder Abrechnungskennung des Anbieters. net muss gross minus fees, refunds und chargebacks sein; sagt der Bericht etwas anderes, halte die Zahlen des Berichts fest und vermerke die Differenz.",
    },
    schema: { type: "object", required: ["provider", "net"], properties: { provider: text, periodFrom: text, periodTo: text, paidAt: text, gross: num, fees: num, refunds: num, chargebacks: num, net: num, currency: text, difference: num, payment: text, note: text } },
    refs: { day: ["paidAt"], provider: ["provider"], payment: ["payment"] },
  },
  {
    name: "claim",
    title: { en: "Complaint", de: "Reklamation" },
    rules: {
      en: "Something that went wrong with goods and has to be put right: a customer's complaint, a claim against a supplier or against a carrier. key = your claim number. against says who has to put it right. Keep the evidence as files and name them in files.",
      de: "Etwas, das mit Ware schiefging und in Ordnung gebracht werden muss: die Reklamation eines Kunden, eine Forderung gegen einen Lieferanten oder einen Paketdienst. key = deine Reklamationsnummer. against sagt, wer es in Ordnung bringen muss. Bewahre die Belege als Dateien auf und nenne sie in files.",
    },
    schema: { type: "object", required: ["against", "status", "what"], properties: { against: { enum: ["us", "supplier", "carrier"] }, status: { enum: ["open", "waiting", "accepted", "rejected", "closed"] }, what: text, order: text, purchaseOrder: text, customer: text, supplier: text, carrier: text, tracking: text, lines: { type: "array", items: { type: "object", properties: { sku: text, quantity: num, defect: text } } }, amount: num, dueAt: text, files: { type: "array", items: text } } },
    refs: { order: ["order"], purchase_order: ["purchaseOrder"], customer: ["customer"], supplier: ["supplier"], tracking: ["tracking"], sku: ["lines[].sku"] },
  },
  {
    name: "quote",
    title: { en: "Quote", de: "Angebot" },
    rules: {
      en: "An offer to a business customer. key = your quote number. Prices come from the price rules; a price outside them needs the human's approval before the quote is sent. An accepted quote becomes an order with these prices.",
      de: "Ein Angebot an einen Geschäftskunden. key = deine Angebotsnummer. Preise kommen aus den Preisregeln; ein Preis außerhalb braucht die Freigabe des Menschen, bevor das Angebot rausgeht. Ein angenommenes Angebot wird ein Auftrag mit diesen Preisen.",
    },
    schema: { type: "object", required: ["customer", "status", "lines"], properties: { customer: text, status: { enum: ["draft", "sent", "accepted", "declined", "expired"] }, sentAt: text, validUntil: text, deliveryTime: text, paymentTerms: text, lines: { type: "array", minItems: 1, items: { type: "object", required: ["sku", "quantity", "unitPrice"], properties: { sku: text, title: text, quantity: num, unitPrice: num } } }, total: num, currency: text, order: text } },
    refs: { customer: ["customer"], order: ["order"], sku: ["lines[].sku"] },
  },
  {
    name: "stock_count",
    title: { en: "Stock count", de: "Zählung" },
    rules: {
      en: "What was physically counted on one day. key = your count number, or date plus location. Record what was counted, not what should be there; the difference is booked as a stock movement, not corrected here.",
      de: "Was an einem Tag körperlich gezählt wurde. key = deine Zählnummer oder Datum plus Lagerort. Halte fest, was gezählt wurde, nicht was da sein sollte; die Differenz wird als Lagerbewegung gebucht, nicht hier korrigiert.",
    },
    schema: { type: "object", required: ["countedAt", "lines"], properties: { countedAt: text, countedBy: text, location: text, lines: { type: "array", minItems: 1, items: { type: "object", required: ["sku", "counted"], properties: { sku: text, counted: num, recorded: num } } }, note: text } },
    refs: { sku: ["lines[].sku"] },
  },
];
