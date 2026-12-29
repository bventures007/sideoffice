/**
 * What the fields of the library's contracts are called for a human, and what their fixed values mean. A
 * contract's schema names a field for the agent and the database (`shippedAt`); a page that shows objects to
 * the founder shows this name instead. A field of a company's own contract that is not listed here is shown
 * under its own name: nothing is guessed. Labels are by field name, the same word in every contract; where one
 * contract means something else by it, `"<contract>.<field>"` says so.
 */
import type { Locale } from "@/i18n/locales";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

export const FIELD_LABELS: Record<string, L> = {
  // money and expenses
  category: l("Category", "Bereich"), what: l("What for", "Wofür"), amount: l("Amount", "Betrag"), currency: l("Currency", "Währung"),
  month: l("Month", "Monat"), day: l("Day", "Tag"), status: l("Status", "Status"), approval: l("Approval", "Freigabe"),
  vendor: l("Paid to", "Bezahlt an"), about: l("Belongs to", "Gehört zu"), project: l("Goal", "Ziel"), stage: l("Stage of the customer journey", "Station im Kundenweg"), recurring: l("Recurring", "Wiederkehrend"),
  // content, community, growth
  channel: l("Channel", "Kanal"), subject: l("Subject", "Betreff"), text: l("Text", "Text"), media: l("Media", "Medien"),
  plannedFor: l("Planned for", "Geplant für"), publishedAt: l("Published", "Veröffentlicht"), link: l("Link", "Link"), reach: l("Reach", "Reichweite"),
  clicks: l("Clicks", "Klicks"), installs: l("Installs", "Installationen"), place: l("Place", "Ort"), who: l("Who", "Wer"), said: l("Said", "Gesagt"),
  answer: l("Answer", "Antwort"), store: l("Store", "Store"), stars: l("Stars", "Sterne"), version: l("Version", "Version"), answeredAt: l("Answered", "Beantwortet"),
  kind: l("Kind", "Art"), from: l("From", "Von"), idea: l("Idea", "Idee"), measure: l("Measured by", "Gemessen an"), start: l("Start", "Beginn"), end: l("End", "Ende"),
  result: l("Result", "Ergebnis"), name: l("Name", "Name"), audience: l("Audience", "Zielgruppe"), offered: l("Offered", "Angeboten"), followUp: l("Follow up on", "Nachfassen am"),
  sentAt: l("Sent", "Gesendet"), budget: l("Budget", "Budget"), spent: l("Spent", "Ausgegeben"), recipients: l("Recipients", "Empfänger"), opens: l("Opens", "Öffnungen"),
  unsubscribes: l("Unsubscribes", "Abmeldungen"), format: l("Format", "Format"), variants: l("Variants", "Varianten"), differs: l("What differs", "Was anders ist"), seen: l("Seen by", "Gesehen von"),
  converted: l("Did what counts", "Haben getan, was zählt"), minPerVariant: l("People per variant before deciding", "Menschen je Variante vor der Entscheidung"), winner: l("Winner", "Gewinner"), campaign: l("Campaign", "Kampagne"), utmCampaign: l("Word in the links (utm_campaign)", "Wort in den Links (utm_campaign)"), visits: l("Visits", "Besuche"),
  signups: l("Sign-ups", "Anmeldungen"), organization: l("Organisation", "Organisation"), website: l("Website", "Website"), program: l("Programme", "Programm"),
  wave: l("Wave", "Welle"), lastTouch: l("Last written", "Zuletzt angeschrieben"), nextStep: l("Next step", "Nächster Schritt"), sentFrom: l("Sent from", "Gesendet von"),
  // enquiries and offers
  asks: l("Asks for", "Fragt nach"), value: l("Expected value", "Erwarteter Wert"), offer: l("Offer", "Angebot"), referredBy: l("Recommended by", "Empfohlen von"),
  owner: l("Offered by", "Auftraggeber"), object: l("What it is about", "Gegenstand"), address: l("Address", "Adresse"), askingPrice: l("Asking price", "Angebotspreis"),
  commission: l("Commission", "Provision"), signedAt: l("Signed", "Unterschrieben am"), endsOn: l("Ends on", "Endet am"), listing: l("Where it is presented", "Wo vorgestellt"),
  mandate: l("Mandate", "Auftrag"), startsOn: l("Starts on", "Beginnt am"), renewsOn: l("Renews on", "Verlängert sich am"), noticeDays: l("Notice (days)", "Kündigungsfrist (Tage)"),
  agreement: l("Contract", "Vertrag"),
  property: l("Property", "Objekt"), units: l("Units", "Einheiten"), access: l("Keys and access", "Schlüssel und Zugang"), plannedOn: l("Planned on", "Geplant am"),
  assignedTo: l("Done by", "Erledigt von"), report: l("Record", "Protokoll"), doneAt: l("Done", "Erledigt am"), case: l("Case", "Fall"), "work_order.cost": l("Cost", "Kosten"),
  with: l("With", "Bei"), "appointment.kind": l("Kind of appointment", "Art des Termins"),
  enquiry: l("Enquiry", "Anfrage"), scope: l("What is offered", "Leistung"), followUpOn: l("Follow up on", "Nachfassen am"), lostReason: l("Reason for a no", "Grund für ein Nein"),
  // units, partners and the cases they take
  number: l("Unit", "Einheit"), "unit.owner": l("Owner", "Eigentümer"), tenant: l("Tenant", "Mieter"),
  unit: l("Unit", "Einheit"), trade: l("Trade", "Gewerk"), area: l("Area", "Gebiet"),
  priority: l("Priority", "Priorität"), emergency: l("Emergency service", "Notdienst"), reporter: l("Reported by", "Gemeldet von"), affected: l("Affected", "Betroffen"),
  missing: l("Still missing", "Fehlt noch"), urgency: l("Urgency", "Dringlichkeit"), insured: l("Insured", "Versichert"), ownerShare: l("Owner pays a share", "Eigentümer trägt Anteil"),
  threads: l("Mail conversations", "Mail-Verläufe"), partner: l("Partner", "Partner"), askedAt: l("Asked", "Angefragt am"), consent: l("Owner's consent", "Zustimmung des Eigentümers"),
  // orders, customers, products
  source: l("Source", "Quelle"), orderedAt: l("Ordered", "Bestellt am"), customer: l("Customer", "Kunde"), email: l("Email", "E-Mail"),
  shippingAddress: l("Shipping address", "Lieferadresse"), lines: l("Lines", "Positionen"), sku: l("Article", "Artikel"), title: l("Title", "Bezeichnung"),
  quantity: l("Quantity", "Menge"), unitPrice: l("Unit price", "Einzelpreis"), total: l("Total", "Summe"), reorderPoint: l("Reorder point", "Meldebestand"),
  supplier: l("Supplier", "Lieferant"), phone: l("Phone", "Telefon"), company: l("Company", "Firma"), billingAddress: l("Billing address", "Rechnungsadresse"), contact: l("Contact", "Kontakt"), handle: l("Handle", "Handle"),
  creditLimit: l("Credit limit", "Kreditlimit"), paymentTerms: l("Payment terms", "Zahlungsbedingungen"), notes: l("Notes", "Notizen"), price: l("Price", "Preis"),
  cost: l("Cost", "Einkaufspreis"), weightGrams: l("Weight (g)", "Gewicht (g)"), active: l("Active", "Aktiv"), leadTimeDays: l("Lead time (days)", "Lieferzeit (Tage)"),
  minimumOrder: l("Minimum order", "Mindestbestellung"), expectedAt: l("Expected", "Erwartet am"), unitCost: l("Unit cost", "Stückkosten"),
  // invoices, payments, shipping
  direction: l("Direction", "Richtung"), order: l("Order", "Auftrag"), issuedAt: l("Issued", "Ausgestellt am"), dueAt: l("Due", "Fällig am"), fileId: l("File", "Datei"),
  receivedAt: l("Received", "Eingegangen am"), reference: l("Reference", "Verwendungszweck"), payer: l("Payer", "Zahler"), invoice: l("Invoice", "Rechnung"),
  carrier: l("Carrier", "Versender"), shippedAt: l("Shipped", "Versendet am"), parcels: l("Parcels", "Pakete"), tracking: l("Tracking number", "Sendungsnummer"),
  reason: l("Reason", "Grund"), refund: l("Refund", "Erstattung"), purchaseOrder: l("Purchase order", "Bestellung"), deliveryNote: l("Delivery note", "Lieferschein"),
  ordered: l("Ordered", "Bestellt"), received: l("Received", "Erhalten"), damaged: l("Damaged", "Beschädigt"), batch: l("Batch", "Charge"), bestBefore: l("Best before", "Mindestens haltbar bis"),
  discrepancy: l("Discrepancy", "Abweichung"), note: l("Note", "Notiz"), at: l("At", "Zeitpunkt"), location: l("Location", "Lagerort"), goodsReceipt: l("Goods receipt", "Wareneingang"),
  paidAt: l("Paid", "Bezahlt am"), urgent: l("Urgent", "Dringend"), openedAt: l("Opened", "Eröffnet am"), closedAt: l("Closed", "Geschlossen am"), provider: l("Provider", "Anbieter"),
  periodFrom: l("Period from", "Zeitraum von"), periodTo: l("Period to", "Zeitraum bis"), gross: l("Gross", "Brutto"), fees: l("Fees", "Gebühren"), refunds: l("Refunds", "Erstattungen"),
  chargebacks: l("Chargebacks", "Rückbuchungen"), net: l("Net", "Netto"), difference: l("Difference", "Differenz"), payment: l("Payment", "Zahlung"), against: l("Against", "Gegenüber"),
  defect: l("Defect", "Mangel"), files: l("Files", "Dateien"), validUntil: l("Valid until", "Gültig bis"), deliveryTime: l("Delivery time", "Lieferzeit"),
  countedAt: l("Counted", "Gezählt am"), countedBy: l("Counted by", "Gezählt von"), counted: l("Counted", "Gezählt"), recorded: l("Recorded", "Gebucht"),
  // calendars
  calendar: l("Calendar", "Kalender"), date: l("Date", "Datum"), time: l("Time", "Uhrzeit"), endDate: l("Ends on", "Endet am"), endTime: l("Ends at", "Endet um"),
  repeat: l("Repeats", "Wiederholung"), weekdays: l("Weekdays", "Wochentage"), nth: l("Which weekday of the month", "Welcher Wochentag im Monat"),
  interval: l("Every", "Alle"), until: l("Until", "Bis"), count: l("Times", "Anzahl"), except: l("Left out on", "Ausgelassen am"),
  // where one contract means something else by a shared word
  "calendar_entry.title": l("Title", "Titel"), "calendar_entry.day": l("Day of the month", "Tag im Monat"),
  "campaign.budget": l("Budget", "Budget"), "stock.quantity": l("In stock", "Bestand"), "return.refund": l("Refund", "Erstattung"),
};

/** What a fixed value means. By field; a value that is not listed is shown as it is. */
export const VALUE_LABELS: Record<string, Record<string, L>> = {
  repeat: { daily: l("every day", "täglich"), weekly: l("weekly", "wöchentlich"), monthly: l("monthly", "monatlich"), quarterly: l("quarterly", "vierteljährlich"), yearly: l("yearly", "jährlich") },
  status: {
    planned: l("planned", "geplant"), approved: l("approved", "freigegeben"), spent: l("paid", "bezahlt"), cancelled: l("cancelled", "gestrichen"),
    draft: l("draft", "Entwurf"), published: l("published", "veröffentlicht"), dropped: l("dropped", "verworfen"), open: l("open", "offen"),
    answered: l("answered", "beantwortet"), ignored: l("ignored", "ignoriert"), passed_on: l("passed on", "weitergegeben"), running: l("running", "läuft"),
    kept: l("kept", "behalten"), undecided: l("undecided", "unentschieden"), found: l("found", "gefunden"), written: l("written to", "angeschrieben"),
    working: l("working together", "in Zusammenarbeit"), declined: l("declined", "abgelehnt"), done: l("done", "erledigt"), stopped: l("stopped", "gestoppt"),
    picking: l("being picked", "in Kommissionierung"), shipped: l("shipped", "versendet"), ordered: l("ordered", "bestellt"), partly_received: l("partly received", "teilweise erhalten"),
    received: l("received", "erhalten"), paid: l("paid", "bezahlt"), overdue: l("overdue", "überfällig"), prepared: l("prepared", "vorbereitet"),
    handed_over: l("handed over", "übergeben"), in_transit: l("in transit", "unterwegs"), delivered: l("delivered", "zugestellt"), returned: l("returned", "zurückgekommen"),
    announced: l("announced", "angekündigt"), refunded: l("refunded", "erstattet"), rejected: l("rejected", "abgelehnt"), waiting_for_customer: l("waiting for the customer", "wartet auf Kunden"),
    waiting_for_us: l("waiting for us", "wartet auf uns"), closed: l("closed", "geschlossen"), waiting: l("waiting", "wartet"), accepted: l("accepted", "angenommen"),
    sent: l("sent", "gesendet"), expired: l("expired", "abgelaufen"), drafted: l("drafted", "Entwurf"), followed_up: l("followed up", "nachgefasst"), bounced: l("bounced", "unzustellbar"),
    paused: l("paused", "pausiert"), missed: l("missed", "verpasst"),
    talking: l("in talks", "im Gespräch"), signed: l("signed", "unterschrieben"), active: l("active", "aktiv"), reserved: l("reserved", "reserviert"), withdrawn: l("withdrawn", "zurückgezogen"),
    renewal_due: l("renewal due", "Verlängerung steht an"), renewed: l("renewed", "verlängert"), ending: l("ending", "läuft aus"), ended: l("ended", "beendet"),
    settled: l("settled", "erledigt"), waiting_for_partner: l("waiting for the partner", "wartet auf den Partner"),
    requested: l("requested", "angefragt"), confirmed: l("confirmed", "bestätigt"), reminded: l("reminded", "erinnert"), no_show: l("did not come", "nicht erschienen"),
    new: l("new", "neu"), offered: l("offer sent", "Angebot verschickt"), won: l("won", "gewonnen"), lost: l("lost", "verloren"), not_a_fit: l("not a fit", "passt nicht"),
  },
  kind: {
    sale: l("sale", "Verkauf"), rent: l("letting", "Vermietung"), insurance: l("insurance", "Versicherung"), placement: l("placement", "Vermittlung"),
    claim: l("claim", "Schaden"), defect: l("defect", "Mangel"), question: l("question", "Frage"), change: l("change", "Änderung"),
    broken: l("broken", "defekt"), missing: l("missing", "fehlt"), unclear: l("unclear", "unklar"), ads: l("ads", "Anzeigen"), newsletter: l("newsletter", "Newsletter"), social: l("social channel", "Social-Kanal"), partner: l("partner", "Partner"),
    where_is_my_order: l("where is my order", "Wo ist mein Paket"), change_or_cancel: l("change or cancel", "ändern oder stornieren"), return: l("return", "Retoure"),
    complaint: l("complaint", "Reklamation"), refund: l("refund", "Erstattung"), business: l("business", "Geschäftskunde"), other: l("other", "Sonstiges"),
  },
  urgency: { normal: l("normal", "normal"), urgent: l("urgent", "dringend"), emergency: l("emergency", "Notfall") },
  direction: { outgoing: l("outgoing", "ausgehend"), incoming: l("incoming", "eingehend"), in: l("in", "Zugang"), out: l("out", "Abgang") },
  reason: {
    receipt: l("goods receipt", "Wareneingang"), shipment: l("shipment", "Versand"), return: l("return", "Retoure"), count: l("count", "Zählung"), damage: l("damage", "Schaden"),
    transfer: l("transfer", "Umlagerung"), correction: l("correction", "Korrektur"), cancellation: l("cancellation", "Storno"), claim: l("claim", "Reklamation"),
    goodwill: l("goodwill", "Kulanz"), price: l("price", "Preis"),
  },
  against: { us: l("us", "uns"), supplier: l("supplier", "Lieferant"), carrier: l("carrier", "Versender") },
};

/** A field's name for a human; the field's own name where the library has none. */
export const fieldLabel = (contract: string, field: string, locale: Locale) => (FIELD_LABELS[`${contract}.${field}`] ?? FIELD_LABELS[field])?.[locale] ?? field;

/** A fixed value's meaning for a human, or null where it has none and is shown as it is. */
export const valueLabel = (field: string, value: unknown, locale: Locale) =>
  typeof value === "boolean" ? (value ? YES : NO)[locale] : typeof value === "string" ? (VALUE_LABELS[field]?.[value]?.[locale] ?? null) : null;
const YES = l("yes", "ja");
const NO = l("no", "nein");
