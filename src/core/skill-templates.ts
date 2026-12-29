/**
 * The skill library: procedures for running operations in commerce, and the starter team that uses them.
 * A skill is written for an agent that works through the platform's MCP tools, so it names them.
 */
import { GROWTH_ROLES, GROWTH_SKILLS } from "./pack-growth";
import { inPack, type Packed, type PackKey } from "./packs";
import type { Locale } from "@/i18n/locales";
import type { KpiCategory } from "./kpi-templates";
import type { Trigger } from "./triggers";

type L = Record<Locale, string>;
/**
 * `standard` skills are what every business gets in the one-step setup; the rest is added from the library when it is needed.
 * `contracts` names the library contracts a skill works with beyond its collection's starter contracts: they
 * come along when the skill is added. (Knowledge documents name their skills themselves.)
 */
/**
 * `report`: the figures a scheduled run of this skill counts and names in its report (timetable_finish), so the
 * reports of every run are comparable and the weekly review sees a trend. Every scheduled skill declares them.
 */
export type SkillTemplate = Packed & { key: string; standard?: boolean; contracts?: string[]; category: KpiCategory; kpis: string[]; trigger: Trigger; report?: string[]; name: L; summary: L; body: L };

export const SKILL_TEMPLATES: SkillTemplate[] = [
  ...GROWTH_SKILLS,
  {
    key: "check_new_orders",
    standard: true,
    trigger: { kind: "event", sources: null },
    category: "fulfilment",
    kpis: ["open_orders", "ship_within_24h"],
    name: { en: "Check new orders", de: "Neue Aufträge prüfen" },
    summary: { en: "Whenever orders have come in: turn what arrived in another shape into orders, and deal with the ones that cannot simply go out.", de: "Immer wenn Aufträge eingegangen sind: aus fremder Form Aufträge machen und sich um die kümmern, die nicht einfach rausgehen können." },
    body: {
      en: `Orders that a shop delivers in the contract's shape are stored without you. You do not touch a normal order; you handle what is left over and what stands out.
1. Read the pending raw items (incoming_list). Those that are orders in another shape: read the "order" contract (contract_get) and save them with record_save and the raw_item_id. Not an order: incoming_reject with the reason. Never guess a missing address or quantity.
2. Read the orders refused at the door (incoming_list with status rejected, source by source): the note says why. Fix what you can and save them; report a sender that keeps failing to the human.
3. Among the orders new since your last run (record_query on "order", status open) look only for exceptions: address incomplete or implausible, quantity or value far above what is usual, the same customer ordering the same thing twice within minutes, an article that is short (record_query on "stock").
4. Put each exception on hold and record why (type order.on_hold, refs order). Contact the customer, or desk_ask if you cannot or if it looks like fraud.
5. If an article is short, start the skill "Prepare a reorder" and tell the customer honestly when it can ship.
6. Record the KPI open_orders with kpi_record.`,
      de: `Aufträge, die ein Shop in der Form des Contracts anliefert, werden ohne dich gespeichert. Einen normalen Auftrag fasst du nicht an; du kümmerst dich um das, was übrig bleibt und was auffällt.
1. Lies die wartenden Rohdaten (incoming_list). Was davon Aufträge in anderer Form sind: Lies den Contract „order“ (contract_get) und speichere sie mit record_save und der raw_item_id. Kein Auftrag: incoming_reject mit Begründung. Rate nie eine fehlende Adresse oder Menge.
2. Lies die an der Tür abgelehnten Aufträge (incoming_list mit Status rejected, Quelle für Quelle): Die Notiz nennt den Grund. Behebe, was du kannst, und speichere sie; melde dem Menschen einen Absender, der immer wieder scheitert.
3. Suche unter den Aufträgen, die seit deinem letzten Lauf neu sind (record_query auf „order“, Status open), nur nach Ausnahmen: Adresse unvollständig oder unplausibel, Menge oder Wert weit über dem Üblichen, derselbe Kunde bestellt dasselbe zweimal binnen Minuten, ein Artikel reicht nicht (record_query auf „stock“).
4. Halte jede Ausnahme an und protokolliere den Grund (type order.on_hold, refs order). Schreibe dem Kunden, oder desk_ask, wenn du das nicht kannst oder es nach Betrug aussieht.
5. Reicht ein Artikel nicht, starte den Skill „Nachbestellung vorbereiten“ und sage dem Kunden ehrlich, wann geliefert werden kann.
6. Schreibe die KPI open_orders mit kpi_record fort.`,
    },
  },
  {
    key: "chase_stuck_orders",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "08:00" } },
    report: ["orders_checked", "older_than_48h", "resolved"],
    category: "fulfilment",
    kpis: ["backlog_older_48h"],
    name: { en: "Clear stuck orders", de: "Hängende Aufträge klären" },
    summary: { en: "Daily: find orders open for more than 48 hours and resolve what blocks them.", de: "Täglich: Aufträge finden, die länger als 48 Stunden offen sind, und die Ursache beseitigen." },
    body: {
      en: `1. List open orders (record_query on "order" with {"status":"open"}).
2. For each order older than 48 hours read its history (journal_trace, kind order).
3. Name the blocker in one sentence: missing stock, unclear address, payment, waiting for the customer, nobody acted.
4. Remove it if you can. If it needs a decision or money, desk_ask with kind approval.
5. Record what you did per order (type order.chased, refs order).
6. Record the KPI backlog_older_48h. Mention every order older than five days in your report as notable.`,
      de: `1. Liste offene Aufträge (record_query auf „order“ mit {"status":"open"}).
2. Lies für jeden Auftrag, der älter als 48 Stunden ist, den Verlauf (journal_trace, kind order).
3. Benenne die Blockade in einem Satz: fehlender Bestand, unklare Adresse, Zahlung, wartet auf Kunde, niemand hat gehandelt.
4. Beseitige sie, wenn du kannst. Braucht es eine Entscheidung oder Geld, desk_ask mit kind approval.
5. Protokolliere pro Auftrag, was du getan hast (type order.chased, refs order).
6. Schreibe die KPI backlog_older_48h fort. Nenne jeden Auftrag, der älter als fünf Tage ist, im Bericht als Besonderheit.`,
    },
  },
  {
    key: "reconcile_stock",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "07:30", weekdays: [1] } },
    report: ["articles_compared", "differences", "corrected"],
    category: "inventory",
    kpis: ["out_of_stock_skus", "inventory_accuracy"],
    name: { en: "Reconcile stock", de: "Bestand abgleichen" },
    summary: { en: "Weekly, or when numbers look wrong: compare recorded stock with what was moved and counted.", de: "Wöchentlich oder wenn Zahlen nicht stimmen: gebuchten Bestand mit Bewegungen und Zählung vergleichen." },
    body: {
      en: `1. Read all stock records (record_query on "stock").
2. For articles that moved this week, read the movements (journal_query, type stock.*, refs sku).
3. Where recorded stock and movements disagree, do not correct silently. Record the difference (type stock.discrepancy, refs sku) and desk_ask for a count.
4. After a confirmed count, update the stock record and record the correction with the reason.
5. Record the KPI out_of_stock_skus.`,
      de: `1. Lies alle Bestandsdatensätze (record_query auf „stock“).
2. Lies für Artikel, die sich diese Woche bewegt haben, die Bewegungen (journal_query, type stock.*, refs sku).
3. Weichen gebuchter Bestand und Bewegungen ab, korrigiere nicht stillschweigend. Halte die Differenz fest (type stock.discrepancy, refs sku) und bitte per desk_ask um eine Zählung.
4. Nach bestätigter Zählung aktualisiere den Bestandsdatensatz und protokolliere die Korrektur mit Begründung.
5. Schreibe die KPI out_of_stock_skus fort.`,
    },
  },
  {
    key: "check_reorder_points",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "07:00" } },
    report: ["articles_checked", "at_reorder_point", "reorders_proposed"],
    category: "inventory",
    kpis: ["days_of_inventory", "out_of_stock_skus"],
    name: { en: "Check reorder points", de: "Meldebestände prüfen" },
    summary: { en: "Daily: find articles at or below their reorder point before they run out.", de: "Täglich: Artikel finden, die ihren Meldebestand erreicht haben, bevor sie ausgehen." },
    body: {
      en: `1. Read all stock records. Compare quantity with reorderPoint.
2. For articles without a reorder point, propose one each from the sales of the last weeks and the supplier's lead time, and ask once for all of them together (desk_ask with fields, your proposals filled in). Save the answers in the stock records.
3. For every article at or below its reorder point, check whether a purchase order is already open (journal_trace, kind sku).
4. If none is open, run the skill "Prepare a reorder".
5. Record the KPI days_of_inventory for your most important articles if you can estimate it from recent sales.`,
      de: `1. Lies alle Bestandsdatensätze. Vergleiche quantity mit reorderPoint.
2. Fehlt Artikeln der Meldebestand, schlage für jeden einen vor, aus den Verkäufen der letzten Wochen und der Lieferzeit des Lieferanten, und frage einmal für alle zusammen (desk_ask mit Feldern, deine Vorschläge eingetragen). Speichere die Antworten in den Bestandsdatensätzen.
3. Prüfe für jeden Artikel am oder unter dem Meldebestand, ob schon eine Bestellung offen ist (journal_trace, kind sku).
4. Ist keine offen, führe den Skill „Nachbestellung vorbereiten“ aus.
5. Schreibe die KPI days_of_inventory für deine wichtigsten Artikel fort, wenn du sie aus den letzten Verkäufen schätzen kannst.`,
    },
  },
  {
    key: "answer_where_is_my_order",
    standard: true,
    trigger: { kind: "event", sources: ["email"] },
    category: "customers",
    kpis: ["support_response_hours", "open_tickets"],
    name: { en: "Answer “where is my order”", de: "„Wo ist mein Paket“ beantworten" },
    summary: { en: "When a customer asks about the status of an order or a delivery.", de: "Wenn ein Kunde nach dem Stand eines Auftrags oder einer Lieferung fragt." },
    body: {
      en: `1. Identify the order from the message (order number, email, name) with record_query. If you cannot, ask the customer for the order number.
2. Read the order's history (journal_trace, kind order) so your answer is based on facts.
3. Answer in the tone described under Knowledge (knowledge_search "tone"). State the status, the tracking number if there is one, and the next step with a date.
4. Never promise a date nobody committed to. If the order is stuck, say so honestly and run "Clear stuck orders" for it.
5. Record the answer (type support.answered, refs order and email). Mark the raw item as processed.`,
      de: `1. Finde den Auftrag aus der Nachricht (Auftragsnummer, E-Mail, Name) mit record_query. Gelingt das nicht, frage den Kunden nach der Auftragsnummer.
2. Lies den Verlauf des Auftrags (journal_trace, kind order), damit deine Antwort auf Fakten beruht.
3. Antworte in dem Ton, der unter Wissen beschrieben ist (knowledge_search „Ton“). Nenne den Stand, die Sendungsnummer, falls vorhanden, und den nächsten Schritt mit Datum.
4. Versprich nie ein Datum, das niemand zugesagt hat. Hängt der Auftrag, sag das ehrlich und führe dafür „Hängende Aufträge klären“ aus.
5. Protokolliere die Antwort (type support.answered, refs order und email). Markiere den Rohdatensatz als verarbeitet.`,
    },
  },
  {
    key: "handle_return",
    standard: true,
    trigger: { kind: "event", sources: ["email"] },
    category: "customers",
    kpis: ["return_rate"],
    name: { en: "Handle a return", de: "Retoure abwickeln" },
    summary: { en: "When a customer wants to send something back or reports a defect.", de: "Wenn ein Kunde etwas zurückschicken möchte oder einen Mangel meldet." },
    body: {
      en: `1. Find the order and read the returns rules under Knowledge (knowledge_search "returns"). If there are none, read what the shop tells its customers about returns, propose the rules from that (desk_ask, kind approval), and write them down after the yes (knowledge_write).
2. Check whether the return is within the rules (period, condition, article).
3. Within the rules: tell the customer how to return, and record it (type return.accepted, refs order, sku).
4. Outside the rules or a refund above the limit in the rules: desk_ask with kind approval before you promise anything.
5. When the goods are back: record the receipt (type return.received), update stock, and request the refund as an approval.
6. Record the KPI return_rate monthly.`,
      de: `1. Finde den Auftrag und lies die Retourenregeln unter Wissen (knowledge_search „Retouren“). Gibt es keine, lies, was der Shop seinen Kunden zu Retouren sagt, schlage die Regeln daraus vor (desk_ask, kind approval) und halte sie nach dem Ja fest (knowledge_write).
2. Prüfe, ob die Retoure den Regeln entspricht (Frist, Zustand, Artikel).
3. Innerhalb der Regeln: Teile dem Kunden mit, wie er zurücksendet, und protokolliere es (type return.accepted, refs order, sku).
4. Außerhalb der Regeln oder Erstattung über der Grenze aus den Regeln: desk_ask mit kind approval, bevor du etwas zusagst.
5. Ist die Ware zurück: Eingang protokollieren (type return.received), Bestand aktualisieren, Erstattung als Freigabe anfragen.
6. Schreibe die KPI return_rate monatlich fort.`,
    },
  },
  {
    key: "prepare_reorder",
    contracts: ["supplier"],
    standard: true,
    trigger: { kind: "manual" },
    category: "purchasing",
    kpis: ["out_of_stock_skus", "open_purchase_orders"],
    name: { en: "Prepare a reorder", de: "Nachbestellung vorbereiten" },
    summary: { en: "When an article is at its reorder point: prepare the purchase order and get it approved.", de: "Wenn ein Artikel seinen Meldebestand erreicht hat: Bestellung vorbereiten und freigeben lassen." },
    body: {
      en: `1. Read the article's stock record and its history (journal_trace, kind sku) for the last orders, prices and delivery times.
2. Read the supplier's terms under Knowledge (minimum quantity, price, lead time). If they are not there, look in earlier purchase orders and the supplier's messages first (journal_query, mail_search); ask only for what you still cannot find (desk_ask).
3. Propose a quantity that covers the lead time plus a reserve, and say how you calculated it.
4. Never order on your own. Record the order first (budget_record, category reorders, with the supplier as vendor; it starts as a plan and you get its key). Then desk_ask with kind approval, title with article, quantity, supplier and total. After the yes, move it on with that key (budget_record, status approved, approval set to the question's id): the month's budget and the day's limit are checked there.
5. After approval, send the order to the supplier: its object names its contact (record_query on "supplier", field contact; contact_get for whom to write to), and mail_send takes that contact's key, so the mail is kept under it. Without a mail account hand the text to the human. Record it (type purchase.ordered, refs sku, supplier).
6. Add a timetable entry for the expected delivery date so the delivery is checked.`,
      de: `1. Lies den Bestandsdatensatz des Artikels und seinen Verlauf (journal_trace, kind sku) für die letzten Bestellungen, Preise und Lieferzeiten.
2. Lies die Konditionen des Lieferanten unter Wissen (Mindestmenge, Preis, Lieferzeit). Stehen sie dort nicht, sieh zuerst in früheren Bestellungen und den Nachrichten des Lieferanten nach (journal_query, mail_search); frage nur nach dem, was du dann noch nicht findest (desk_ask).
3. Schlage eine Menge vor, die die Lieferzeit plus Reserve abdeckt, und sag, wie du gerechnet hast.
4. Bestelle nie eigenmächtig. Halte die Bestellung zuerst fest (budget_record, Bereich reorders, mit dem Lieferanten als vendor; sie beginnt als Plan, und du bekommst ihren Schlüssel). Dann desk_ask mit kind approval, Titel mit Artikel, Menge, Lieferant und Summe. Nach dem Ja führst du sie mit diesem Schlüssel weiter (budget_record, Status approved, approval mit der Kennung der Frage): Dort werden das Budget des Monats und die Grenze des Tages geprüft.
5. Nach der Freigabe sende die Bestellung an den Lieferanten: Sein Eintrag nennt seinen Kontakt (record_query auf „supplier“, Feld contact; contact_get dafür, an wen du schreibst), und mail_send nimmt den Schlüssel dieses Kontakts, damit die Mail unter ihm steht. Ohne Mail-Konto gib den Text dem Menschen. Protokolliere sie (type purchase.ordered, refs sku, supplier).
6. Lege einen Zeitplan-Eintrag zum erwarteten Liefertermin an, damit die Lieferung geprüft wird.`,
    },
  },
  {
    key: "chase_late_delivery",
    standard: true,
    trigger: { kind: "manual" },
    category: "purchasing",
    kpis: ["supplier_on_time"],
    name: { en: "Chase a late delivery", de: "Lieferverzug nachfassen" },
    summary: { en: "When a supplier delivery has not arrived by the promised date.", de: "Wenn eine Lieferung vom Lieferanten zum zugesagten Termin nicht da ist." },
    body: {
      en: `1. Read the purchase order's history (journal_query, type purchase.*, refs sku or supplier).
2. Ask the supplier for a new date in writing, through its contact (contact_get with the key in the supplier's field contact; mail_send to that key). Be specific: order, article, quantity, promised date.
3. Record the request and the answer (type purchase.chased, refs supplier, sku).
4. Check which customer orders wait for this article and tell the human if any will be late.
5. If there is no answer after two working days, desk_ask how to proceed.`,
      de: `1. Lies den Verlauf der Bestellung (journal_query, type purchase.*, refs sku oder supplier).
2. Frage den Lieferanten schriftlich nach einem neuen Termin, über seinen Kontakt (contact_get mit dem Schlüssel im Feld contact des Lieferanten; mail_send an diesen Schlüssel). Sei konkret: Bestellung, Artikel, Menge, zugesagter Termin.
3. Protokolliere Anfrage und Antwort (type purchase.chased, refs supplier, sku).
4. Prüfe, welche Kundenaufträge auf diesen Artikel warten, und melde dem Menschen, wenn sich welche verspäten.
5. Bleibt die Antwort zwei Werktage aus, frage per desk_ask, wie es weitergeht.`,
    },
  },
  {
    key: "match_payments",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "09:00" } },
    report: ["payments", "matched", "unmatched"],
    category: "finance",
    kpis: ["unmatched_payments", "overdue_receivables"],
    name: { en: "Match payments", de: "Zahlungen zuordnen" },
    summary: { en: "Daily: match incoming payments to orders and invoices.", de: "Täglich: Zahlungseingänge den Aufträgen und Rechnungen zuordnen." },
    body: {
      en: `1. Read new payment data from the raw items.
2. Match each payment to an order by reference, amount and customer. Only match when two of the three agree.
3. Record each match (type payment.matched, refs order, customer) and update the order.
4. Leave what you cannot match unmatched. Put all of it to the human as one list in one question (desk_ask, kind request), each payment with what you found and what is missing.
5. Record the KPI unmatched_payments.`,
      de: `1. Lies neue Zahlungsdaten aus den Rohdaten.
2. Ordne jede Zahlung über Verwendungszweck, Betrag und Kunde einem Auftrag zu. Ordne nur zu, wenn zwei der drei übereinstimmen.
3. Protokolliere jede Zuordnung (type payment.matched, refs order, customer) und aktualisiere den Auftrag.
4. Lass offen, was du nicht zuordnen kannst. Lege dem Menschen alles als eine Liste in einer Frage vor (desk_ask, kind request), jede Zahlung mit dem, was du gefunden hast und was fehlt.
5. Schreibe die KPI unmatched_payments fort.`,
    },
  },
  {
    key: "month_end_close",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "18:00", day: "last" } },
    report: ["open_items", "resolved", "left_open"],
    category: "finance",
    kpis: ["unmatched_payments"],
    name: { en: "Prepare the month-end close", de: "Monatsabschluss vorbereiten" },
    summary: { en: "On the last day of the month: get the books ready to close.", de: "Am letzten Tag des Monats: die Buchhaltung abschlussbereit machen." },
    body: {
      en: `1. Run "Match payments" once more so nothing from this month is open by oversight.
2. List what is still open: unmatched payments, orders without invoice, supplier invoices without goods received.
3. Collect this month's documents (file_list) and check that every supplier invoice is stored as a file.
4. Write a short month report into Knowledge (knowledge_write): what was closed, what is open and why.
5. Hand the open points to the human with desk_ask. Do not post or correct bookings yourself.`,
      de: `1. Führe „Zahlungen zuordnen“ noch einmal aus, damit aus diesem Monat nichts versehentlich offen ist.
2. Liste, was noch offen ist: nicht zugeordnete Zahlungen, Aufträge ohne Rechnung, Lieferantenrechnungen ohne Wareneingang.
3. Sammle die Belege dieses Monats (file_list) und prüfe, dass jede Lieferantenrechnung als Datei abgelegt ist.
4. Schreibe einen kurzen Monatsbericht ins Wissen (knowledge_write): was abgeschlossen ist, was offen ist und warum.
5. Übergib die offenen Punkte per desk_ask an den Menschen. Buche und korrigiere nichts selbst.`,
    },
  },
  {
    key: "receive_goods",
    contracts: ["purchase_order", "goods_receipt", "stock_movement", "claim"],
    trigger: { kind: "event", sources: ["warehouse", "wms"] },
    category: "inventory",
    kpis: ["goods_receipt_discrepancies", "inventory_accuracy"],
    name: { en: "Check goods received", de: "Wareneingang prüfen" },
    summary: { en: "When a delivery from a supplier has arrived: compare it with the purchase order and book it in.", de: "Wenn eine Lieferung vom Lieferanten angekommen ist: mit der Bestellung vergleichen und einbuchen." },
    body: {
      en: `1. Read the receipt from the raw items (incoming_get) and find its purchase order (record_query on "purchase_order").
2. Compare line by line: article, quantity, condition. Without a purchase order, do not book; desk_ask.
3. Save the receipt as "goods_receipt" with record_save: what was ordered, what arrived, what is damaged.
4. Raise stock for what arrived in good condition (record_save on "stock") and record each as "stock_movement".
5. Update the purchase order: received in full, in part, or with a discrepancy.
6. For every shortfall, surplus or damage open a "claim" against the supplier and start the skill "Handle a complaint".
7. Record the KPI goods_receipt_discrepancies.`,
      de: `1. Lies den Wareneingang aus den Rohdaten (incoming_get) und finde die zugehörige Bestellung (record_query auf „purchase_order“).
2. Vergleiche Position für Position: Artikel, Menge, Zustand. Ohne Bestellung buche nichts ein; desk_ask.
3. Speichere den Eingang als „goods_receipt“ mit record_save: was bestellt war, was ankam, was beschädigt ist.
4. Erhöhe den Bestand um das, was in Ordnung ankam (record_save auf „stock“), und halte jede Buchung als „stock_movement“ fest.
5. Aktualisiere die Bestellung: vollständig, teilweise oder mit Abweichung eingegangen.
6. Lege für jede Fehlmenge, Mehrmenge oder Beschädigung einen „claim“ gegen den Lieferanten an und starte den Skill „Reklamation bearbeiten“.
7. Schreibe die KPI goods_receipt_discrepancies fort.`,
    },
  },
  {
    key: "plan_demand",
    contracts: ["purchase_order", "supplier"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "06:30", weekdays: [1] } },
    report: ["articles_planned", "to_order_now"],
    category: "purchasing",
    kpis: ["days_of_inventory", "out_of_stock_skus", "stock_value"],
    name: { en: "Plan demand", de: "Bedarf planen" },
    summary: { en: "Weekly: look weeks ahead per article, with lead time and season, and say what must be ordered now.", de: "Wöchentlich: je Artikel Wochen vorausschauen, mit Lieferzeit und Saison, und sagen, was jetzt bestellt werden muss." },
    body: {
      en: `1. Take the sales of the last 8 weeks per article from the orders (record_query on "order") and the same weeks of last year where they exist.
2. Read stock, open purchase orders and each supplier's lead time (records "stock", "purchase_order", "supplier"; lead times in Knowledge).
3. Per article: how many weeks does stock plus what is on its way last at the current rate? Raise the rate for known peaks (knowledge_search for season and campaigns).
4. An article must be ordered now if its cover ends before lead time plus the rule demand_safety_weeks.
5. List these articles with quantity and reason, the dearest risk first. Start "Prepare a reorder" for each supplier concerned.
6. Also list articles with more than 26 weeks of cover as overstock, for the human to decide.
7. Record the KPIs days_of_inventory and out_of_stock_skus. Do not order anything yourself.`,
      de: `1. Nimm den Absatz der letzten 8 Wochen je Artikel aus den Aufträgen (record_query auf „order“) und, wo vorhanden, dieselben Wochen des Vorjahres.
2. Lies Bestand, offene Bestellungen und die Lieferzeit je Lieferant (Einträge „stock“, „purchase_order“, „supplier“; Lieferzeiten im Wissen).
3. Je Artikel: Wie viele Wochen reichen Bestand und Unterwegs-Ware beim aktuellen Absatz? Erhöhe den Absatz für bekannte Spitzen (knowledge_search nach Saison und Aktionen).
4. Ein Artikel muss jetzt bestellt werden, wenn seine Reichweite vor Lieferzeit plus der Regel demand_safety_weeks endet.
5. Liste diese Artikel mit Menge und Begründung, das teuerste Risiko zuerst. Starte je betroffenem Lieferanten „Nachbestellung vorbereiten“.
6. Liste außerdem Artikel mit mehr als 26 Wochen Reichweite als Überbestand, zur Entscheidung durch den Menschen.
7. Schreibe die KPIs days_of_inventory und out_of_stock_skus fort. Bestelle nichts selbst.`,
    },
  },
  {
    key: "watch_shipments",
    contracts: ["shipment", "claim"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "10:00" } },
    report: ["shipments_checked", "stuck", "lost"],
    category: "fulfilment",
    kpis: ["undelivered_shipments", "on_time_delivery"],
    name: { en: "Watch shipments", de: "Sendungen überwachen" },
    summary: { en: "Daily: find parcels that are stuck, could not be delivered or are lost, before the customer asks.", de: "Täglich: Pakete finden, die feststecken, nicht zugestellt wurden oder verloren sind, bevor der Kunde fragt." },
    body: {
      en: `1. List shipments that are handed over or in transit (record_query on "shipment").
2. Mark as conspicuous: no movement for 3 working days, delivery failed, returned to sender, in transit for more than 7 days.
3. For each: read its history (journal_trace, kind order) so the customer is not written to twice.
4. Tell the customer what is happening and what you are doing about it (mail_send, refs order). Never promise a date you do not know.
5. After the days of the rule carrier_claim_days without delivery open a "claim" against the carrier and offer the customer a replacement or refund through desk_ask, kind approval.
6. Record what you did (type shipment.chased, refs order and tracking).
7. Record the KPI undelivered_shipments.`,
      de: `1. Liste Sendungen, die übergeben oder unterwegs sind (record_query auf „shipment“).
2. Markiere als auffällig: 3 Werktage keine Bewegung, Zustellung gescheitert, Rücklauf an den Absender, länger als 7 Tage unterwegs.
3. Lies zu jeder den Verlauf (journal_trace, kind order), damit der Kunde nicht zweimal angeschrieben wird.
4. Sage dem Kunden, was los ist und was du unternimmst (mail_send, refs order). Versprich nie ein Datum, das du nicht kennst.
5. Nach den Tagen der Regel carrier_claim_days ohne Zustellung lege einen „claim“ gegen den Paketdienst an und biete dem Kunden über desk_ask, kind approval, Ersatz oder Erstattung an.
6. Protokolliere, was du getan hast (type shipment.chased, refs order und tracking).
7. Schreibe die KPI undelivered_shipments fort.`,
    },
  },
  {
    key: "change_or_cancel_order",
    trigger: { kind: "event", sources: ["email"] },
    category: "fulfilment",
    kpis: ["open_orders"],
    name: { en: "Change or cancel an order", de: "Auftrag ändern oder stornieren" },
    summary: { en: "When a customer wants to change the address or the items, or cancel, after ordering.", de: "Wenn ein Kunde nach der Bestellung Adresse oder Artikel ändern oder stornieren möchte." },
    body: {
      en: `1. Find the order (record_query on "order") and check that the request comes from the customer who placed it.
2. Read where the order stands (journal_trace, kind order). Decisive is whether it was handed to the warehouse or carrier.
3. Not yet handed over: make the change with record_save, or set the status to cancelled. Record it (type order.changed or order.cancelled, refs order).
4. Already handed over: change nothing. Tell the customer honestly that it is on its way and how the return works.
5. If money was already paid for a cancelled order, start the skill "Refund a customer".
6. Confirm to the customer what was done (mail_send, refs order and customer).`,
      de: `1. Finde den Auftrag (record_query auf „order“) und prüfe, dass die Bitte von dem Kunden kommt, der bestellt hat.
2. Lies, wo der Auftrag steht (journal_trace, kind order). Entscheidend ist, ob er schon an Lager oder Paketdienst übergeben wurde.
3. Noch nicht übergeben: Ändere mit record_save oder setze den Status auf cancelled. Protokolliere es (type order.changed oder order.cancelled, refs order).
4. Schon übergeben: Ändere nichts. Sage dem Kunden ehrlich, dass die Ware unterwegs ist und wie die Rücksendung läuft.
5. Wurde für einen stornierten Auftrag schon bezahlt, starte den Skill „Kunden erstatten“.
6. Bestätige dem Kunden, was geschehen ist (mail_send, refs order und customer).`,
    },
  },
  {
    key: "triage_requests",
    contracts: ["ticket"],
    trigger: { kind: "event", sources: ["email", "mailbox"] },
    category: "customers",
    kpis: ["support_response_hours", "open_tickets"],
    name: { en: "Sort incoming requests", de: "Anfragen einordnen" },
    summary: { en: "Whenever messages arrive: say what each one is and send it to the skill that handles it.", de: "Immer wenn Nachrichten eingehen: sagen, was jede ist, und sie dem Skill zuweisen, der sie bearbeitet." },
    body: {
      en: `1. Read the pending messages (incoming_list, incoming_get).
2. Sort each into one kind: where is my order, change or cancel, return, complaint, refund, supplier invoice, supplier message, business enquiry, other. Spam and newsletters: incoming_reject.
3. Save every customer request as "ticket" with record_save and the raw_item_id: kind, customer, order if named, urgency.
4. Urgent is: a legal deadline, a marketplace case, a threat to charge back, a second message on the same matter.
5. Hand each ticket to its skill and work the urgent ones first. What fits no skill goes to the human with desk_ask.
6. Record the KPI open_tickets.`,
      de: `1. Lies die wartenden Nachrichten (incoming_list, incoming_get).
2. Ordne jede einer Art zu: Wo ist mein Paket, Ändern oder Stornieren, Retoure, Reklamation, Erstattung, Lieferantenrechnung, Lieferantennachricht, Geschäftsanfrage, Sonstiges. Spam und Newsletter: incoming_reject.
3. Speichere jede Kundenanfrage als „ticket“ mit record_save und der raw_item_id: Art, Kunde, Auftrag falls genannt, Dringlichkeit.
4. Dringend ist: eine gesetzliche Frist, ein Marktplatz-Fall, die Drohung mit Rückbuchung, eine zweite Nachricht in derselben Sache.
5. Übergib jedes Ticket seinem Skill und bearbeite die dringenden zuerst. Was zu keinem Skill passt, geht per desk_ask an den Menschen.
6. Schreibe die KPI open_tickets fort.`,
    },
  },
  {
    key: "handle_complaint",
    contracts: ["claim"],
    trigger: { kind: "manual" },
    category: "customers",
    kpis: ["open_claims", "return_rate"],
    name: { en: "Handle a complaint", de: "Reklamation bearbeiten" },
    summary: { en: "When goods are faulty, wrong or missing: at the customer, from a supplier or by a carrier.", de: "Wenn Ware mangelhaft, falsch oder unvollständig ist: beim Kunden, vom Lieferanten oder durch den Paketdienst." },
    body: {
      en: `1. Open or find the "claim": against whom (customer case, supplier, carrier), which order or purchase order, which articles, what is wrong.
2. Collect the evidence: photos and documents as files (mail_attachment_save), the history from the journal.
3. Customer case: follow the rules in Knowledge (knowledge_search for complaints). Within them offer replacement or refund; beyond them desk_ask, kind approval.
4. Supplier or carrier: write to them with the facts and the evidence and name what you expect (mail_send). Note the date by which an answer is due.
5. Record every step (type claim.updated, refs claim and order or supplier).
6. If the same article is complained about three times in 30 days, report it to the human as notable.
7. Record the KPI open_claims.`,
      de: `1. Lege den „claim“ an oder finde ihn: gegen wen (Kundenfall, Lieferant, Paketdienst), welcher Auftrag oder welche Bestellung, welche Artikel, was nicht stimmt.
2. Sammle die Belege: Fotos und Dokumente als Dateien (mail_attachment_save), den Verlauf aus dem Journal.
3. Kundenfall: Halte dich an die Regeln im Wissen (knowledge_search nach Reklamation). Innerhalb davon biete Ersatz oder Erstattung an; darüber hinaus desk_ask, kind approval.
4. Lieferant oder Paketdienst: Schreibe ihm mit den Fakten und Belegen und nenne, was du erwartest (mail_send). Halte fest, bis wann eine Antwort fällig ist.
5. Protokolliere jeden Schritt (type claim.updated, refs claim und order oder supplier).
6. Wird derselbe Artikel dreimal in 30 Tagen reklamiert, melde das dem Menschen als Besonderheit.
7. Schreibe die KPI open_claims fort.`,
    },
  },
  {
    key: "refund_customer",
    contracts: ["credit_note"],
    trigger: { kind: "manual" },
    category: "finance",
    kpis: ["refund_days"],
    name: { en: "Refund a customer", de: "Kunden erstatten" },
    summary: { en: "When a customer gets money back: after a return, a cancellation or a complaint.", de: "Wenn ein Kunde Geld zurückbekommt: nach Retoure, Storno oder Reklamation." },
    body: {
      en: `1. Establish the reason from the journal: return received, order cancelled, or claim accepted. Without one of these, no refund.
2. Work out the amount: goods, shipping where owed, minus what was already refunded (journal_query, type refund.*, refs order).
3. Record the refund first (budget_record, category refunds, with the order in about; it starts as a plan and you get its key). Get approval with desk_ask, kind approval, unless the amount is at or below the rule refund_auto_max and its budget has room (the briefing shows what is left). Then move it on with that key (budget_record, status approved, with the id of the approved question in approval where you asked): the month's budget and the day's limit are checked there. Put the same id into the approval field of the credit note, and set the expense to spent once the money is back with the customer.
4. Save a "credit_note" with record_save, linked to order and invoice.
5. You cannot move money. Ask the human or the payment system to pay it out, and record when that happened (type refund.paid, refs order and customer).
6. Tell the customer the amount and when to expect it (mail_send).
7. Record the KPI refund_days: days from the reason to the payout.`,
      de: `1. Stelle den Grund aus dem Journal fest: Retoure eingegangen, Auftrag storniert oder Reklamation anerkannt. Ohne einen davon keine Erstattung.
2. Ermittle den Betrag: Ware, Versand wo geschuldet, abzüglich dessen, was schon erstattet wurde (journal_query, type refund.*, refs order).
3. Halte die Erstattung zuerst fest (budget_record, Bereich refunds, mit dem Auftrag in about; sie beginnt als Plan, und du bekommst ihren Schlüssel). Hole die Freigabe per desk_ask, kind approval, außer der Betrag liegt bei oder unter der Regel refund_auto_max und das Budget hat Luft (das Briefing zeigt den Rest). Führe sie dann mit diesem Schlüssel weiter (budget_record, Status approved, mit der Kennung der freigegebenen Frage in approval, wo du gefragt hast): Dort werden das Budget des Monats und die Grenze des Tages geprüft. Trage dieselbe Kennung in das Feld approval der Gutschrift ein, und setze die Ausgabe auf spent, sobald das Geld beim Kunden ist.
4. Speichere eine „credit_note“ mit record_save, verknüpft mit Auftrag und Rechnung.
5. Du kannst kein Geld bewegen. Bitte den Menschen oder das Zahlungssystem um die Auszahlung und halte fest, wann sie erfolgt ist (type refund.paid, refs order und customer).
6. Nenne dem Kunden Betrag und Zeitpunkt (mail_send).
7. Schreibe die KPI refund_days fort: Tage vom Grund bis zur Auszahlung.`,
    },
  },
  {
    key: "chase_receivables",
    contracts: ["invoice"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "09:30", weekdays: [2] } },
    report: ["overdue_invoices", "reminders_sent", "amount_overdue"],
    category: "finance",
    kpis: ["overdue_receivables"],
    name: { en: "Chase overdue invoices", de: "Offene Rechnungen mahnen" },
    summary: { en: "Weekly: remind customers whose invoices are overdue, in the agreed steps.", de: "Wöchentlich: Kunden mit überfälligen Rechnungen erinnern, in den vereinbarten Stufen." },
    body: {
      en: `1. Run "Match payments" first, so nobody is reminded who has paid.
2. List outgoing invoices that are open and past their due date (record_query on "invoice").
3. Read per invoice what was already sent (journal_query, type invoice.reminded, refs invoice).
4. Steps by the rule reminder_days (days after the due date): friendly reminder, first formal reminder, second formal reminder.
5. Send the step that is due (mail_send, refs invoice and customer) and record it (type invoice.reminded with the step).
6. After the second reminder do nothing further yourself: desk_ask whether to stop deliveries or hand it to collection.
7. Record the KPI overdue_receivables.`,
      de: `1. Führe zuerst „Zahlungen zuordnen“ aus, damit niemand gemahnt wird, der gezahlt hat.
2. Liste Ausgangsrechnungen, die offen und überfällig sind (record_query auf „invoice“).
3. Lies je Rechnung, was schon verschickt wurde (journal_query, type invoice.reminded, refs invoice).
4. Stufen nach der Regel reminder_days (Tage nach Fälligkeit): freundliche Erinnerung, erste Mahnung, zweite Mahnung.
5. Verschicke die fällige Stufe (mail_send, refs invoice und customer) und protokolliere sie (type invoice.reminded mit der Stufe).
6. Nach der zweiten Mahnung unternimm selbst nichts weiter: desk_ask, ob Lieferstopp oder Inkasso.
7. Schreibe die KPI overdue_receivables fort.`,
    },
  },
  {
    key: "reconcile_payouts",
    contracts: ["payout", "payment"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "09:30" } },
    report: ["payouts_checked", "differences", "amount_difference"],
    category: "finance",
    kpis: ["payout_differences", "unmatched_payments"],
    name: { en: "Reconcile payouts", de: "Auszahlungen abgleichen" },
    summary: { en: "Daily: check what marketplaces and payment providers paid out against the orders behind it.", de: "Täglich: prüfen, was Marktplätze und Zahlungsanbieter ausgezahlt haben, gegen die Aufträge dahinter." },
    body: {
      en: `1. Read new payout reports from the raw items and save each as "payout" with record_save: provider, period, gross, fees, refunds, chargebacks, net.
2. Add up the orders and refunds of that period for that provider (record_query) and compare with the gross amount.
3. Check that net equals gross minus fees, refunds and chargebacks, and that the net amount arrived at the bank ("payment").
4. Name every difference above 1 euro: which orders are missing or double, which fee is unexpected.
5. Start "Handle a chargeback" for every chargeback in the report.
6. Record the result (type payout.reconciled, refs payout) and the KPI payout_differences. Unexplained differences go to the human with desk_ask.`,
      de: `1. Lies neue Auszahlungsberichte aus den Rohdaten und speichere jeden als „payout“ mit record_save: Anbieter, Zeitraum, Brutto, Gebühren, Erstattungen, Rückbuchungen, Netto.
2. Summiere die Aufträge und Erstattungen dieses Zeitraums für diesen Anbieter (record_query) und vergleiche mit dem Bruttobetrag.
3. Prüfe, dass Netto gleich Brutto minus Gebühren, Erstattungen und Rückbuchungen ist und dass der Nettobetrag auf der Bank ankam („payment“).
4. Benenne jede Differenz über 1 Euro: welche Aufträge fehlen oder doppelt sind, welche Gebühr unerwartet ist.
5. Starte „Rückbuchung bearbeiten“ für jede Rückbuchung im Bericht.
6. Protokolliere das Ergebnis (type payout.reconciled, refs payout) und die KPI payout_differences. Ungeklärte Differenzen gehen per desk_ask an den Menschen.`,
    },
  },
  {
    key: "handle_chargeback",
    trigger: { kind: "manual" },
    category: "finance",
    kpis: ["chargebacks"],
    name: { en: "Handle a chargeback", de: "Rückbuchung bearbeiten" },
    summary: { en: "When a customer disputes a payment with the bank or payment provider. There is a deadline.", de: "Wenn ein Kunde eine Zahlung bei Bank oder Zahlungsanbieter bestreitet. Es läuft eine Frist." },
    body: {
      en: `1. Record the dispute at once with its deadline (type payment.disputed, refs order and customer). Most providers allow 7 to 20 days.
2. Collect the evidence from the journal: order, proof of shipment and delivery, what was written with the customer.
3. Decide: was the order delivered and not returned? Then contest it. Was it not delivered, or already refunded? Then accept it.
4. Contesting costs a fee if lost: above the rule chargeback_contest_max, desk_ask, kind approval, before you answer.
5. Hand the evidence to the human for submission, or submit it if you have the provider's access. Record it (type payment.dispute_answered).
6. Stop further deliveries to this customer until it is settled and note it on the customer record.
7. Record the KPI chargebacks.`,
      de: `1. Halte den Streitfall sofort mit seiner Frist fest (type payment.disputed, refs order und customer). Die meisten Anbieter lassen 7 bis 20 Tage.
2. Sammle die Belege aus dem Journal: Auftrag, Versand- und Zustellnachweis, was mit dem Kunden geschrieben wurde.
3. Entscheide: Wurde geliefert und nichts zurückgeschickt? Dann widersprich. Wurde nicht geliefert oder schon erstattet? Dann akzeptiere.
4. Ein verlorener Widerspruch kostet Gebühr: Über der Regel chargeback_contest_max desk_ask, kind approval, bevor du antwortest.
5. Übergib die Belege dem Menschen zum Einreichen oder reiche sie ein, wenn du den Zugang zum Anbieter hast. Protokolliere es (type payment.dispute_answered).
6. Stoppe weitere Lieferungen an diesen Kunden, bis es geklärt ist, und vermerke das am Kunden.
7. Schreibe die KPI chargebacks fort.`,
    },
  },
  {
    key: "check_supplier_invoice",
    contracts: ["invoice"],
    trigger: { kind: "event", sources: ["email", "mailbox"] },
    category: "purchasing",
    kpis: ["supplier_invoice_discrepancies"],
    name: { en: "Check a supplier invoice", de: "Eingangsrechnung prüfen" },
    summary: { en: "When a supplier sends an invoice: compare it with the purchase order and what was received.", de: "Wenn ein Lieferant eine Rechnung schickt: mit Bestellung und Wareneingang vergleichen." },
    body: {
      en: `1. Store the invoice document as a file (mail_attachment_save) and read it (file_read).
2. Save it as "invoice" with direction incoming and the fileId. Check whether this invoice number already exists; a second one is a duplicate, not a new invoice.
3. Find the purchase order and the goods receipt (record_query). Compare three ways: ordered, received, invoiced, in quantity and price.
4. All three agree: mark the invoice as checked (type invoice.checked, refs invoice and supplier) and put it forward for payment with desk_ask, kind approval.
5. They differ: do not release it. Write to the supplier what differs (mail_send) and record it (type invoice.disputed).
6. Never pay and never change bank details on a supplier's say-so. New bank details always go to the human.
7. Record the KPI supplier_invoice_discrepancies.`,
      de: `1. Lege das Rechnungsdokument als Datei ab (mail_attachment_save) und lies es (file_read).
2. Speichere es als „invoice“ mit direction incoming und der fileId. Prüfe, ob es diese Rechnungsnummer schon gibt; eine zweite ist ein Duplikat, keine neue Rechnung.
3. Finde Bestellung und Wareneingang (record_query). Vergleiche dreifach: bestellt, eingegangen, berechnet, in Menge und Preis.
4. Alle drei stimmen überein: Markiere die Rechnung als geprüft (type invoice.checked, refs invoice und supplier) und lege sie per desk_ask, kind approval, zur Zahlung vor.
5. Sie weichen ab: Gib sie nicht frei. Schreibe dem Lieferanten, was abweicht (mail_send), und protokolliere es (type invoice.disputed).
6. Zahle nie und ändere nie Bankdaten auf Zuruf eines Lieferanten. Neue Bankdaten gehen immer an den Menschen.
7. Schreibe die KPI supplier_invoice_discrepancies fort.`,
    },
  },
  {
    key: "sync_channels",
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "06:00" } },
    report: ["listings_checked", "mismatches", "corrected"],
    category: "channels",
    kpis: ["oversells"],
    name: { en: "Align the sales channels", de: "Verkaufskanäle abgleichen" },
    summary: { en: "Daily: check that every channel shows the stock and price that are true, so nothing is sold twice.", de: "Täglich: prüfen, dass jeder Kanal den Bestand und Preis zeigt, der stimmt, damit nichts doppelt verkauft wird." },
    body: {
      en: `1. Read the true stock per article (record_query on "stock") and subtract what open orders have reserved.
2. Read what each channel shows from its latest export or report in the raw items. If a channel sent nothing for 24 hours, say so and desk_ask.
3. List every article where a channel shows more than is available: that is an oversell waiting to happen. These come first.
4. List price differences between the channels and the product record that nobody decided.
5. You do not change a channel yourself unless you have its access. Otherwise give the human one list in one question (desk_ask), sorted by channel.
6. For every order that could not be fulfilled because it was sold twice, record it (type order.oversold, refs order and sku).
7. Record the KPI oversells.`,
      de: `1. Lies den wahren Bestand je Artikel (record_query auf „stock“) und ziehe ab, was offene Aufträge reserviert haben.
2. Lies, was jeder Kanal anzeigt, aus seinem letzten Export oder Bericht in den Rohdaten. Hat ein Kanal 24 Stunden nichts geschickt, sage das und desk_ask.
3. Liste jeden Artikel, bei dem ein Kanal mehr anzeigt, als verfügbar ist: Das ist ein Überverkauf, der gleich passiert. Diese zuerst.
4. Liste Preisunterschiede zwischen den Kanälen und dem Produkt, die niemand entschieden hat.
5. Du änderst einen Kanal nicht selbst, außer du hast seinen Zugang. Sonst gib dem Menschen eine Liste in einer Frage (desk_ask), nach Kanal sortiert.
6. Halte jeden Auftrag fest, der nicht erfüllt werden konnte, weil doppelt verkauft wurde (type order.oversold, refs order und sku).
7. Schreibe die KPI oversells fort.`,
    },
  },
  {
    key: "watch_marketplace_health",
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "08:30" } },
    report: ["accounts_checked", "open_cases", "at_risk"],
    category: "channels",
    kpis: ["marketplace_defect_rate"],
    name: { en: "Watch the marketplace accounts", de: "Marktplatz-Konten überwachen" },
    summary: { en: "Daily: check the seller ratings and open cases that can get an account restricted.", de: "Täglich: die Verkäuferkennzahlen und offenen Fälle prüfen, die zur Einschränkung eines Kontos führen können." },
    body: {
      en: `1. Read each marketplace's latest account report from the raw items: late shipments, cancellations, defects, open cases, their limits.
2. For every figure say how far it is from the marketplace's limit. Within a fifth of the limit is a warning.
3. List open cases and messages with their deadlines. A marketplace message unanswered for 24 hours counts against the account.
4. Answer what the rules in Knowledge allow you to answer; for the rest desk_ask and name the deadline.
5. For each warning name the cause from the journal (which orders shipped late and why) and what would fix it.
6. Record the KPI marketplace_defect_rate. A figure beyond its limit is notable and goes to the human at once.`,
      de: `1. Lies den letzten Kontobericht jedes Marktplatzes aus den Rohdaten: verspätete Sendungen, Stornos, Mängel, offene Fälle, deren Grenzwerte.
2. Sage zu jeder Kennzahl, wie weit sie vom Grenzwert des Marktplatzes entfernt ist. Innerhalb eines Fünftels vom Grenzwert ist eine Warnung.
3. Liste offene Fälle und Nachrichten mit ihren Fristen. Eine Marktplatz-Nachricht, die 24 Stunden unbeantwortet bleibt, zählt gegen das Konto.
4. Beantworte, was die Regeln im Wissen dir erlauben; für den Rest desk_ask mit Nennung der Frist.
5. Nenne zu jeder Warnung die Ursache aus dem Journal (welche Aufträge verspätet rausgingen und warum) und was sie beheben würde.
6. Schreibe die KPI marketplace_defect_rate fort. Eine Kennzahl über ihrem Grenzwert ist eine Besonderheit und geht sofort an den Menschen.`,
    },
  },
  {
    key: "daily_report",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "18:00" } },
    report: ["done_today", "stuck", "needs_human"],
    category: "steering",
    kpis: ["open_human_items"],
    name: { en: "Write the daily report", de: "Tagesbericht schreiben" },
    summary: { en: "Every evening: what was done today, what is stuck, and what needs the human tomorrow.", de: "Jeden Abend: was heute erledigt wurde, was hängt und was morgen den Menschen braucht." },
    body: {
      en: `1. Read today's journal (journal_query with from and to) and today's timetable runs (timetable_list).
2. Count, do not narrate: orders in and out, returns, requests answered, payments matched, goods received.
3. Name what did not happen and why: runs that failed or were skipped, sources that sent nothing.
4. List the open questions to the human, oldest first (desk_list, to_human). More than three days old is notable.
5. Write the report in at most ten lines. Lead with the one thing the human should look at first.
6. Send it as desk_ask, kind info, and record the KPI open_human_items.`,
      de: `1. Lies das Journal von heute (journal_query mit from und to) und die heutigen Läufe im Zeitplan (timetable_list).
2. Zähle, erzähle nicht: Aufträge rein und raus, Retouren, beantwortete Anfragen, zugeordnete Zahlungen, Wareneingänge.
3. Nenne, was nicht geschehen ist und warum: gescheiterte oder übersprungene Läufe, Quellen, die nichts geschickt haben.
4. Liste die offenen Fragen an den Menschen, die älteste zuerst (desk_list, to_human). Älter als drei Tage ist eine Besonderheit.
5. Schreibe den Bericht in höchstens zehn Zeilen. Beginne mit der einen Sache, die der Mensch zuerst ansehen sollte.
6. Schicke ihn als desk_ask, kind info, und schreibe die KPI open_human_items fort.`,
    },
  },
  {
    pack: "all",
    key: "weekly_review",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "08:30", weekdays: [1] } },
    report: ["kpis_off_target", "deviations_found", "proposals"],
    category: "steering",
    kpis: ["open_human_items"],
    name: { en: "Review the week", de: "Wochenrückblick" },
    summary: { en: "Every Monday: the KPIs against their targets, what moved them, and what to change this week.", de: "Jeden Montag: die KPIs gegen ihre Ziele, was sie bewegt hat und was diese Woche zu ändern ist." },
    body: {
      en: `1. Read last week's review first (knowledge_search, kind report) and say what became of its proposals. If the coach filed a report since then (its title begins with "Coach"), answer each of its questions here: what you did about it, or why not.
2. Read all KPIs with their history (kpi_overview). A KPI without a value for 7 days is a finding of its own: say which skill should have recorded it.
3. For each KPI off target, find the cause in last week's journal, with numbers. One sentence per KPI. Where a KPI has a path, its target is this month's plan, and below its worst case (band) is a finding of its own.
4. Name what repeated: the same blocker, the same question, the same thing going wrong at the same place.
5. Read the company's rules (rule_list) and name every place where last week's journal went against one, with the entry.
6. Check your own work, not only what came of it: take five things you did last week from the journal (journal_query), from different skills, and follow each from what came in to what went out (journal_trace). Hold each against the steps of its skill and the guidelines that come with it (skill_get). Name every deviation with its entry.
7. Ask what is missing. Go through the "experience" in your briefing: what was planned and not done, what the human said yes to and nothing followed (agreedButOpen), what is stuck, and what the timetable's runs reported (runReports: entries that failed or were skipped, runs left without a report, things out of the ordinary, places where a run did not follow its skill). A run without a report is a finding of its own. Then your requests the human has not answered (desk_list) and the late steps of projects (project_list). For each: do it now, plan it, or say why it is dropped. Then every overdue task (desk_task_list with when overdue): close what is done (desk_resolve), give the rest a new day with the reason (desk_task_note with due), hand what only the human can move to them (desk_ask), or drop what is no longer needed (desk_resolve declined, with why). A task postponed more than twice is a finding of its own: say what stands in its way. Then every task counted as with the team (desk_task_list with with team): where its title, note or next step says it waits on the human, put it on them (desk_task_note with waitsOn founder and advice, the exact step), and where someone outside owes the answer, waitsOn them with the day to follow up. Last, the open tasks without a project: where several belong to one piece of work, make it a project (project_save) and put them in it (desk_task_note with project), so the list of tasks reads by piece of work.
8. Propose at most three changes for this week, each with what it should move. A change to a rule goes through rule_propose; you do not make it.
9. Write the review into Knowledge (knowledge_write, kind report, one document per week) and send the human the three proposals with desk_ask, kind approval. When you later carry out what they said yes to, give the ref {"kind":"item","key":...} of that question on what you record, so the yes and what followed stay linked.
10. What you now know for good (something that did not work, something that works, something to watch) goes into the document the briefing names as lessonsDocument: read it (knowledge_read), add to it, and write it back with knowledge_write and its id. Keep it short; replace what no longer holds.
11. Say what the week cost and what it moved. Per budget: what went out against its amount (rule_list). Your own work: roughly how much of the founder's AI limit it used and on what, against the rule on it. And set what was made against what it moved: much made and nothing moved is a finding, and what moves nothing ends.`,
      de: `1. Lies zuerst den Rückblick der Vorwoche (knowledge_search, kind report) und sage, was aus dessen Vorschlägen geworden ist. Hat der Coach seitdem einen Bericht abgelegt (sein Titel beginnt mit „Coach“), beantworte hier jede seiner Fragen: was du daraufhin getan hast, oder warum nicht.
2. Lies alle KPIs mit Verlauf (kpi_overview). Eine KPI ohne Wert seit 7 Tagen ist ein eigener Befund: Sage, welcher Skill sie hätte fortschreiben sollen.
3. Finde für jede KPI außerhalb des Ziels die Ursache im Journal der letzten Woche, mit Zahlen. Ein Satz pro KPI. Hat eine KPI einen Zielpfad, ist ihr Ziel der Plan dieses Monats, und unter ihrem schlechtesten Fall (band) zu liegen ist ein eigener Befund.
4. Benenne, was sich wiederholt hat: dieselbe Blockade, dieselbe Frage, derselbe Fehler an derselben Stelle.
5. Lies die Regeln der Firma (rule_list) und nenne jede Stelle, an der das Journal der letzten Woche gegen eine verstoßen hat, mit dem Eintrag.
6. Prüfe deine eigene Arbeit, nicht nur, was dabei herauskam: Nimm fünf Dinge, die du letzte Woche getan hast, aus dem Journal (journal_query), aus verschiedenen Skills, und verfolge jedes von dem, was hereinkam, bis zu dem, was hinausging (journal_trace). Halte jedes gegen die Schritte seines Skills und die Leitlinien, die mit ihm kommen (skill_get). Nenne jede Abweichung mit ihrem Eintrag.
7. Frage, was fehlt. Gehe die „experience“ in deinem Briefing durch: was geplant war und nicht geschah, wozu der Mensch Ja gesagt hat und nichts folgte (agreedButOpen), was hängt, und was die Läufe des Zeitplans gemeldet haben (runReports: Einträge, die fehlgeschlagen sind oder übersprungen wurden, Läufe ohne Bericht, Auffälligkeiten, Stellen, an denen ein Lauf nicht dem Skill gefolgt ist). Ein Lauf ohne Bericht ist ein eigener Befund. Dann deine Fragen, die der Mensch nicht beantwortet hat (desk_list), und die verspäteten Schritte von Zielen (project_list). Zu jedem: jetzt tun, einplanen oder sagen, warum es entfällt. Dann jede überfällige Aufgabe (desk_task_list mit when overdue): Erledigtes schließen (desk_resolve), den Rest mit Grund neu terminieren (desk_task_note mit due), was nur der Mensch bewegen kann, an ihn geben (desk_ask), oder verwerfen, was nicht mehr gebraucht wird (desk_resolve declined, mit Grund). Eine Aufgabe, die mehr als zweimal verschoben wurde, ist ein eigener Befund: Sage, was ihr im Weg steht. Dann jede Aufgabe, die als beim Team gezählt wird (desk_task_list mit with team): Sagt ihr Titel, eine Notiz oder der nächste Schritt, dass sie auf den Menschen wartet, leg sie ihm hin (desk_task_note mit waitsOn founder und advice, dem genauen Schritt); schuldet jemand außerhalb die Antwort, waitsOn them mit dem Tag zum Nachfassen. Zuletzt die offenen Aufgaben ohne Ziel: Wo mehrere zu einer Arbeit gehören, mach daraus ein Ziel (project_save) und ordne sie ihm zu (desk_task_note mit project), damit sich die Aufgabenliste nach Arbeiten liest.
8. Schlage höchstens drei Änderungen für diese Woche vor, jede mit dem, was sie bewegen soll. Eine Regeländerung läuft über rule_propose; du nimmst sie nicht selbst vor.
9. Schreibe den Rückblick ins Wissen (knowledge_write, kind report, ein Dokument pro Woche) und schicke dem Menschen die drei Vorschläge per desk_ask, kind approval. Wenn du später ausführst, wozu er Ja gesagt hat, gib bei dem, was du protokollierst, den ref {"kind":"item","key":...} dieser Frage an, damit das Ja und was daraus folgte verbunden bleiben.
10. Was du jetzt dauerhaft weißt (etwas, das nicht funktioniert hat, etwas, das funktioniert, etwas, worauf zu achten ist), kommt in das Dokument, das das Briefing als lessonsDocument nennt: Lies es (knowledge_read), ergänze es und schreibe es mit knowledge_write und seiner id zurück. Halte es kurz; ersetze, was nicht mehr gilt.
11. Sag, was die Woche gekostet und was sie bewegt hat. Je Budget: was rausging gegenüber dem Betrag (rule_list). Eure eigene Arbeit: ungefähr wie viel vom KI-Limit des Gründers sie verbraucht hat und wofür, gegenüber der Regel dazu. Und stelle, was entstanden ist, dem gegenüber, was es bewegt hat: Viel entstanden und nichts bewegt ist ein Befund, und was nichts bewegt, endet.`,
    },
  },
  {
    // The view from outside: the same for every collection, so it names no kind of object and no kind of business.
    pack: "all",
    key: "challenge_week",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "09:00", weekdays: [3] } },
    report: ["things_checked", "questions_filed"],
    category: "steering",
    kpis: [],
    name: { en: "Challenge the week", de: "Die Woche hinterfragen" },
    summary: { en: "Every Wednesday, from outside: was the work done, was it done right, does the review hold, and what is nobody looking at.", de: "Jeden Mittwoch, von außen: Wurde die Arbeit gemacht, wurde sie richtig gemacht, hält der Rückblick, und worauf schaut niemand." },
    body: {
      en: `You look at the co-founder's work from outside. You do none of it, change nothing and decide nothing: you read, ask and report. This works best when another AI does it than the one that does the work, with the coach's own access; started as a helper, begin with a fresh context and without the co-founder's conclusions.
1. Read the plan (the briefing's mandate), the "experience" in the briefing, the latest weekly review and the lessons document (knowledge_search, kind report and guideline). No review for last week is your first finding.
2. Was the work done? Read the timetable (timetable_list) and what the briefing lists as planned and not done. For each skill that runs on a schedule, look for what it left in the journal in the last two weeks (journal_query with the ref kind skill). Name each one that left nothing.
3. Was it done right? Pick five pieces of last week's work from the journal (journal_query), from different skills, and not the ones the review looked at. Follow each from what came in to what went out (journal_trace) and hold it against the steps and rules of its skill (skill_get). Name every deviation with its entry.
4. Does the review hold? For each cause it names, look for the entries that carry it. A cause without entries is a guess: say so. Then see what became of what the human said yes to (agreedButOpen in the briefing).
5. What is nobody looking at? Go through the plan line by line. For everything the co-founder takes over and everything that counts this quarter there should be a skill that does it (skill_list), a figure that shows it (kpi_overview) and a rule where it can go wrong (rule_list). Name what has none. A figure without a target or without a value counts as none.
6. What keeps coming back? Read your own earlier reports (knowledge_search, kind report). A finding named twice and not changed is no longer a finding but a decision someone has to make.
7. Write at most five questions, the hardest first. Each says what you saw, which entries show it, and what you want to know. No praise, no summary of what went well, no advice on how to do the work.
8. File them as a report whose title begins with "Coach" (knowledge_write, kind report, one document per week). The co-founder answers them in its next weekly review.
9. Only what the founder has to decide goes to the founder, at most two things, each as its own question (desk_ask): a gap in the plan, or a question the co-founder left unanswered twice. If a rule is missing, propose it (rule_propose) with the entries as the reason.
10. If you found nothing, say so in one line and file that. Never invent a finding to have one.`,
      de: `Du schaust von außen auf die Arbeit des Co-Founders. Du erledigst nichts davon, änderst nichts und entscheidest nichts: Du liest, fragst und berichtest. Am besten macht das eine andere KI als die, die die Arbeit macht, mit dem eigenen Zugang des Coachs; als Helfer gestartet, beginne mit frischem Kontext und ohne die Schlüsse des Co-Founders.
1. Lies den Plan (mandate im Briefing), die „experience“ im Briefing, den letzten Wochenrückblick und das Dokument mit den Lehren (knowledge_search, kind report und guideline). Fehlt der Rückblick der letzten Woche, ist das dein erster Befund.
2. Wurde die Arbeit gemacht? Lies den Zeitplan (timetable_list) und was das Briefing als geplant und nicht geschehen nennt. Suche für jeden Skill, der nach Zeitplan läuft, was er in den letzten zwei Wochen im Journal hinterlassen hat (journal_query mit dem ref kind skill). Nenne jeden, der nichts hinterlassen hat.
3. Wurde sie richtig gemacht? Nimm fünf Arbeiten der letzten Woche aus dem Journal (journal_query), aus verschiedenen Skills, und nicht die, die der Rückblick angesehen hat. Verfolge jede von dem, was hereinkam, bis zu dem, was hinausging (journal_trace), und halte sie gegen die Schritte und Regeln ihres Skills (skill_get). Nenne jede Abweichung mit ihrem Eintrag.
4. Hält der Rückblick? Suche zu jeder Ursache, die er nennt, die Einträge, die sie tragen. Eine Ursache ohne Einträge ist eine Vermutung: Sage das. Sieh dann nach, was aus dem geworden ist, wozu der Mensch Ja gesagt hat (agreedButOpen im Briefing).
5. Worauf schaut niemand? Gehe den Plan Zeile für Zeile durch. Für alles, was der Co-Founder übernimmt, und alles, was in diesem Quartal zählt, sollte es einen Skill geben, der es tut (skill_list), eine Kennzahl, die es zeigt (kpi_overview), und eine Regel, wo es schiefgehen kann (rule_list). Nenne, wofür es keins davon gibt. Eine Kennzahl ohne Ziel oder ohne Wert zählt als keine.
6. Was kommt immer wieder? Lies deine eigenen früheren Berichte (knowledge_search, kind report). Ein Befund, der zweimal genannt und nicht geändert wurde, ist kein Befund mehr, sondern eine Entscheidung, die jemand treffen muss.
7. Schreibe höchstens fünf Fragen, die härteste zuerst. Jede sagt, was du gesehen hast, welche Einträge es zeigen und was du wissen willst. Kein Lob, keine Zusammenfassung dessen, was gut lief, kein Rat, wie die Arbeit zu machen ist.
8. Lege sie als Bericht ab, dessen Titel mit „Coach“ beginnt (knowledge_write, kind report, ein Dokument pro Woche). Der Co-Founder beantwortet sie in seinem nächsten Wochenrückblick.
9. Nur was der Gründer entscheiden muss, geht an den Gründer, höchstens zwei Dinge, jedes als eigene Frage (desk_ask): eine Lücke im Plan oder eine Frage, die der Co-Founder zweimal unbeantwortet ließ. Fehlt eine Regel, schlage sie vor (rule_propose), mit den Einträgen als Begründung.
10. Hast du nichts gefunden, sage das in einer Zeile und lege es ab. Erfinde nie einen Befund, um einen zu haben.`,
    },
  },
  {
    // Keeps the AI the founder works in and this company in step; added by the agent once something lives in both.
    pack: "all",
    key: "sync_check",
    // Every three hours round the clock: the office promises the founder that a new account could carry on from at most three hours ago (SYNC_PROMISE, SYNC_RHYTHM).
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "00:00", everyHours: 3, untilTime: "21:00" } },
    report: ["in_step", "mirrored_now", "removed_or_proposed", "silent_routines"],
    category: "steering",
    kpis: [],
    name: { en: "Keep your AI and the company in step", de: "Deine KI und die Firma abgleichen" },
    summary: { en: "Every three hours: what changed since the last run in the AI you work in (bots, routines, pages, saved procedures, connectors) put in here; on Fridays everything held against what is mirrored here, word for word, and every difference put right.", de: "Alle drei Stunden: was sich seit dem letzten Lauf in der KI geändert hat, mit der du arbeitest (Bots, Routinen, Seiten, gespeicherte Abläufe, Connectors), hier nachgezogen; freitags alles Wort für Wort gegen das, was hier gespiegelt ist, und jeder Unterschied behoben." },
    body: {
      en: `The platform cannot look into the AI you run in; you can. This run makes both sides say the same. "mirror" in your briefing says how each kind of thing is mirrored.
It runs every three hours, so the two sides are never more than three hours apart: that is what the founder is promised, so a new account of your AI could carry on from here. Usually do only the delta: what is new, changed or gone there since the last run, in one call to mirror_reconcile (step 3, last sentence), then steps 4 and 6; with nothing changed, one call with no changes and one line. In the first run on a Friday from 07:00, and whenever the last full comparison is more than a week old, do every step.
1. List what is mirrored here: the team (team_list), the timetable entries with runs_in (timetable_list), the accounts (account_list), the skills (skill_list), and the documents and reports that begin with "Lives in:" (document_list, knowledge_search).
2. List what lives in the AI you run in and in every other tool you reach: each bot, each routine with how often it runs, each page, each saved procedure, each connector. What you cannot see there, say so; never guess it.
3. Hold the two lists against each other with mirror_check: every piece there with its full text as it is there and what it became here, complete: true, and totals of what you counted per kind. The platform compares by checksum and says per piece in_step, differs, missing_here or gone_there; take its word over your own reading. In step: nothing to do. Only there: mirror it now as "mirror" says. Only here: if it was removed there, remove it here or propose that (team_remove, account_remove, timetable_pause for an entry); if you are unsure, ask the founder in one question (desk_ask). Differs (name, how often, what it does, or its text: a routine's prompt, a bot's instructions, a procedure's steps, which must be here word for word): bring this side in line with how it runs there, say what changed, and check that piece again with mirror_check. A day's delta (new, changed, gone there) goes in one call instead: mirror_reconcile, with each change; what is gone there becomes a removal proposal on the desk and stays here until the founder says yes, and what waited on another bot's text is reported complete.
4. Routines: each mirrored routine should have reported its runs here since the last run. The briefing names the ones that did not under "takenOver" with silentSince. A routine that ran there and reported nothing is a silent routine: change it there so it reports (timetable_start, timetable_finish), and count it.
5. Pages: a page of figures must have a KPI value since it was last updated there (kpi_record); a report page must have its latest state filed (knowledge_write, kind report); a working surface needs only its link to still work.
   Then the rest since the last run there: what that AI newly remembers about the company is in Knowledge (knowledge_write, kind facts); what you did through other connectors is in the journal with refs (journal_query), and what you acted on was put in first (incoming_add). Fill in what is missing now.
6. Finish the run with the four figures (in step, mirrored now, removed or proposed, silent routines). Only what the founder must decide goes to the desk; if both sides already said the same, say so in one line.`,
      de: `Die Plattform kann nicht in die KI hineinsehen, in der du läufst; du schon. Dieser Lauf sorgt dafür, dass beide Seiten dasselbe sagen. „mirror“ im Briefing sagt, wie jede Art von Ding gespiegelt wird.
Er läuft alle drei Stunden, damit die beiden Seiten nie mehr als drei Stunden auseinanderliegen: Das ist dem Gründer versprochen, damit ein neuer Account deiner KI von hier aus weitermachen könnte. Meist nur das Delta: was dort seit dem letzten Lauf neu, geändert oder weg ist, in einem Aufruf von mirror_reconcile (Schritt 3, letzter Satz), dann Schritt 4 und 6; hat sich nichts geändert, ein Aufruf ohne Änderungen und eine Zeile. Im ersten Lauf an einem Freitag ab 07:00, und immer wenn der letzte volle Vergleich älter als eine Woche ist, jeden Schritt.
1. Liste, was hier gespiegelt ist: das Team (team_list), die Zeitplan-Einträge mit runs_in (timetable_list), die Konten (account_list), die Skills (skill_list) und die Dokumente und Berichte, die mit „Lives in:“ beginnen (document_list, knowledge_search).
2. Liste, was in der KI liegt, in der du läufst, und in jedem anderen Werkzeug, das du erreichst: jeden Bot, jede Routine mit ihrem Takt, jede Seite, jeden gespeicherten Ablauf, jeden Connector. Was du dort nicht sehen kannst, sag; rate es nie.
3. Halte die beiden Listen mit mirror_check gegeneinander: jedes Stück von dort mit seinem vollen Text, wie er dort steht, und dem, was hier daraus wurde, complete: true, und totals mit dem, was du je Art gezählt hast. Die Plattform vergleicht per Prüfsumme und sagt je Stück in_step, differs, missing_here oder gone_there; ihr Wort gilt vor deinem eigenen Lesen. Im Einklang: nichts zu tun. Nur dort: spiegle es jetzt, wie „mirror“ sagt. Nur hier: Wurde es dort entfernt, entferne es hier oder schlage es vor (team_remove, account_remove, timetable_pause für einen Eintrag); bist du unsicher, frag den Gründer in einer Frage (desk_ask). Weicht ab (Name, Takt, was es tut, oder sein Text: der Prompt einer Routine, die Anweisung eines Bots, die Schritte eines Ablaufs, die hier Wort für Wort stehen müssen): Bring diese Seite in Einklang mit dem, wie es dort läuft, sag, was sich geändert hat, und gleiche das Stück noch einmal mit mirror_check ab. Das Delta eines Tages (neu, geändert, dort weg) geht stattdessen in einem Aufruf: mirror_reconcile, mit jeder Änderung; was dort weg ist, wird ein Vorschlag zum Entfernen am Schreibtisch und bleibt hier, bis der Gründer Ja sagt, und was auf den Text eines anderen Bots wartete, wird als vollständig gemeldet.
4. Routinen: Jede gespiegelte Routine sollte ihre Läufe seit dem letzten Lauf hier gemeldet haben. Das Briefing nennt die, die es nicht taten, unter „takenOver“ mit silentSince. Eine, die dort lief und nichts meldete, ist eine stille Routine: Ändere sie dort so, dass sie meldet (timetable_start, timetable_finish), und zähle sie.
5. Seiten: Eine Seite mit Zahlen braucht einen KPI-Wert seit ihrer letzten Aktualisierung dort (kpi_record); eine Berichtsseite ihren letzten Stand abgelegt (knowledge_write, kind report); eine Arbeitsfläche nur einen Link, der noch funktioniert.
   Dann der Rest seit dem letzten Lauf dort: Was diese KI Neues über die Firma weiß, steht im Wissen (knowledge_write, kind facts); was du über andere Connectors getan hast, steht im Journal mit refs (journal_query), und worauf du reagiert hast, wurde zuerst eingespielt (incoming_add). Ergänze jetzt, was fehlt.
6. Schließe den Lauf mit den vier Zahlen ab (im Einklang, jetzt gespiegelt, entfernt oder vorgeschlagen, stille Routinen). Nur was der Gründer entscheiden muss, kommt auf den Schreibtisch; sagten beide Seiten schon dasselbe, sag das in einer Zeile.`,
    },
  },
  {
    // Moves a list the business keeps elsewhere (a Notion database, a sheet) into a kind of data, once, so it lives in one place.
    pack: "all",
    key: "move_list",
    trigger: { kind: "manual" },
    category: "steering",
    kpis: [],
    name: { en: "Move a list into the office", de: "Eine Liste ins Büro umziehen" },
    summary: { en: "Once, for a list the business keeps elsewhere (a database in Notion, a spreadsheet): every row becomes an object of a kind of data, the count is compared, and the list is marked as moved, so there are never two states of it.", de: "Einmal, für eine Liste, die das Geschäft woanders führt (eine Datenbank in Notion, eine Tabelle): Jede Zeile wird ein Eintrag einer Datenart, die Anzahl wird verglichen, und die Liste wird als umgezogen markiert, damit es nie zwei Stände von ihr gibt." },
    body: {
      en: `A list worked through for good (leads, members, suppliers, open questions), whose rows change their state, are counted or must keep to a rule, is a kind of data here, never a table document. It moves once and then lives here only.
1. Read the list whole where it lives: through the tool cupboard (account_tools, then account_tool_call with the toolkit's tool that reads a database or a sheet; each answer is kept as a source and gives its rawItemId), or from an export the founder stored (file_read). Page on until you have every row, and count them there.
2. Decide what it becomes. Look for a kind of data that fits (contract_list, contract_templates; contract_add takes one from the library unchanged); otherwise make one (contract_save) with the list's columns as fields: plain fields for what is compared (a status from a few fixed values, a date as YYYY-MM-DD, a number), and one column that stays the same as each row's key (its id there, where it has one). A column with a person's email, phone or name is handed to the address book (identity) or marked as theirs; a kind of data that exists is changed only by a proposal to the founder.
3. Save the rows in batches (record_save_many, as many per call as it takes), each with its key and the raw_item_id of the answer it came from. A row that is refused says why: put it right and send it again. Never leave a row out silently and never guess a missing value; say what stays open.
4. Compare the count: so many rows there, so many objects here (record_query with count). If they differ, find the rows missing and save them before you go on.
5. Name the list in the mirror (mirror_check with livesIn the place, kind page, its name there, its link, and target kind contract with the kind of data's name), then mark it as moved (mirror_move). From now on it is kept here only, and every briefing names it under movedHere.
6. Put the note mirror_move gives you at the top of the list where it lived, word for word, and change nothing else there. Where you cannot write there, ask the founder once to paste it and to lock or archive the list (desk_ask, can_wait: true).
7. Report the move (work_report): which list, from where, how many rows, which kind of data, what was refused or left open and why. From then on a change to it is made here, with record_save and merge for only the fields that change.`,
      de: `Eine Liste, die dauerhaft abgearbeitet wird (Leads, Mitglieder, Lieferanten, offene Fragen), deren Zeilen ihren Stand ändern, gezählt werden oder einer Regel folgen müssen, ist hier eine Datenart, nie ein Tabellendokument. Sie zieht einmal um und lebt dann nur noch hier.
1. Lies die Liste vollständig dort, wo sie lebt: über den Werkzeugschrank (account_tools, dann account_tool_call mit dem Werkzeug des Toolkits, das eine Datenbank oder Tabelle liest; jede Antwort wird als Quelle aufbewahrt und gibt ihre rawItemId), oder aus einem Export, den der Gründer abgelegt hat (file_read). Blättere weiter, bis du jede Zeile hast, und zähle sie dort.
2. Entscheide, was daraus wird. Suche eine passende Datenart (contract_list, contract_templates; contract_add übernimmt eine aus der Bibliothek unverändert); sonst baue eine (contract_save) mit den Spalten der Liste als Feldern: einfache Felder für das, was verglichen wird (ein Status aus wenigen festen Werten, ein Datum als YYYY-MM-DD, eine Zahl), und eine Spalte, die gleich bleibt, als Schlüssel jeder Zeile (ihre id dort, wo sie eine hat). Eine Spalte mit E-Mail, Telefon oder Namen einer Person geht ans Adressbuch (identity) oder wird als ihre markiert; eine bestehende Datenart wird nur durch einen Vorschlag an den Gründer geändert.
3. Speichere die Zeilen in Stapeln (record_save_many, so viele pro Aufruf, wie es nimmt), jede mit ihrem Schlüssel und der raw_item_id der Antwort, aus der sie kam. Eine abgelehnte Zeile sagt, warum: Bring sie in Ordnung und schicke sie noch einmal. Lass nie still eine Zeile weg und rate nie einen fehlenden Wert; sag, was offen bleibt.
4. Vergleiche die Anzahl: so viele Zeilen dort, so viele Einträge hier (record_query mit count). Weichen sie ab, finde die fehlenden Zeilen und speichere sie, bevor du weitermachst.
5. Nenne die Liste im Spiegel (mirror_check mit livesIn dem Ort, kind page, ihrem Namen dort, ihrem Link und dem Ziel kind contract mit dem Namen der Datenart), dann markiere sie als umgezogen (mirror_move). Ab jetzt wird sie nur noch hier gepflegt, und jedes Briefing nennt sie unter movedHere.
6. Setze den Hinweis, den dir mirror_move gibt, wortgleich oben an die Liste dort, wo sie lebte, und ändere dort sonst nichts. Kannst du dort nicht schreiben, bitte den Gründer einmal, ihn einzufügen und die Liste zu sperren oder zu archivieren (desk_ask, can_wait: true).
7. Melde den Umzug (work_report): welche Liste, von wo, wie viele Zeilen, welche Datenart, was abgelehnt wurde oder offen blieb und warum. Ab dann wird sie hier geändert, mit record_save und merge nur für die Felder, die sich ändern.`,
    },
  },
  {
    pack: "all",
    key: "monthly_outlook",
    standard: true,
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "09:00", day: 1 } },
    report: ["goals_checked", "proposals"],
    category: "steering",
    kpis: [],
    name: { en: "Look ahead for the month", de: "Monatsblick nach vorn" },
    summary: { en: "On the first of the month: where the business stands against what the founder wants, and the two or three things to take on next.", de: "Am Monatsersten: wo das Geschäft gegenüber dem steht, was der Gründer will, und die zwei, drei Dinge, die als Nächstes anzugehen sind." },
    body: {
      en: `1. Read where the business wants to go: the plan in the briefing (mandate), above all “where we want to be in three years”, “where we want to be in twelve months” and “what counts this quarter”. If those parts are still open, fill them first (plan_propose) and stop here.
2. Read where the business stands: all KPIs with their history (kpi_overview) and the "experience" in your briefing: what was declined, which rules stopped work, what was planned and not done. Where the company has a customer journey, read it with its paths (journey_read, kpi_targets_get): which stage lies furthest below its path, and which figure lay below its worst case all month.
3. Read what the last four weekly reviews concluded (knowledge_search, kind report) and the lessons document.
4. Say in five sentences how the month went against the founder's goals, with numbers. Name what got better, what got worse, and what did not move.
5. Propose two or three things to take on next, in order. For each: what you would do, what it should move and by how much, what you need from the founder. Prefer what removes a cause over what treats a symptom, and the stage of the customer journey furthest below its path over one that is on it. A figure below its worst case two months in a row means an assumption behind the paths was wrong: propose to work them out again (plan_backwards). Something you can do alone you propose as a plan, not as a question.
6. Write the outlook into Knowledge (knowledge_write, kind report, one document per month) and send the proposals with desk_ask, kind approval, one question each, so the founder can say yes to one and no to another.
7. For each yes: put the work into the timetable (timetable_save) or propose the rule (rule_propose). If the month shows that the plan itself no longer fits, propose its new text with plan_propose and say what changed and why. Read last month's outlook first and say what became of its proposals.`,
      de: `1. Lies, wo das Geschäft hinwill: den Plan im Briefing (mandate), vor allem „Wo wir in drei Jahren stehen wollen“, „Wo wir in zwölf Monaten stehen wollen“ und „Was in diesem Quartal zählt“. Sind diese Teile noch offen, fülle sie zuerst (plan_propose) und höre hier auf.
2. Lies, wo das Geschäft steht: alle KPIs mit Verlauf (kpi_overview) und die „experience“ in deinem Briefing: was abgelehnt wurde, welche Regeln Arbeit gestoppt haben, was geplant war und nicht geschah. Hat die Firma einen Kundenweg, lies ihn mit seinen Zielpfaden (journey_read, kpi_targets_get): welche Station am weitesten unter ihrem Zielpfad liegt und welche Kennzahl den ganzen Monat unter ihrem schlechtesten Fall lag.
3. Lies, was die letzten vier Wochenrückblicke ergeben haben (knowledge_search, kind report), und das Dokument mit den Lehren.
4. Sage in fünf Sätzen, wie der Monat gegenüber den Zielen des Gründers lief, mit Zahlen. Benenne, was besser wurde, was schlechter wurde und was sich nicht bewegt hat.
5. Schlage zwei oder drei Dinge vor, die als Nächstes anzugehen sind, in Reihenfolge. Zu jedem: was du tun würdest, was es bewegen soll und um wie viel, was du vom Gründer brauchst. Ziehe vor, was eine Ursache beseitigt, statt ein Symptom zu behandeln, und die Station des Kundenwegs, die am weitesten unter ihrem Zielpfad liegt, vor einer, die im Plan ist. Liegt eine Kennzahl zwei Monate in Folge unter ihrem schlechtesten Fall, war eine Annahme hinter den Zielpfaden falsch: Schlage vor, sie neu zu rechnen (plan_backwards). Was du allein tun kannst, schlägst du als Plan vor, nicht als Frage.
6. Schreibe den Ausblick ins Wissen (knowledge_write, kind report, ein Dokument pro Monat) und schicke die Vorschläge per desk_ask, kind approval, je Vorschlag eine Frage, damit der Gründer zu einem Ja und zu einem anderen Nein sagen kann.
7. Für jedes Ja: Trage die Arbeit in den Zeitplan ein (timetable_save) oder schlage die Regel vor (rule_propose). Zeigt der Monat, dass der Plan selbst nicht mehr passt, schlage seine neue Fassung mit plan_propose vor und sage, was sich geändert hat und warum. Lies zuerst den Ausblick des Vormonats und sage, was aus dessen Vorschlägen geworden ist.`,
    },
  },
  {
    pack: "all",
    key: "run_project",
    standard: true,
    trigger: { kind: "manual" },
    category: "steering",
    kpis: [],
    name: { en: "Plan and run a project", de: "Ein Ziel planen und führen" },
    summary: { en: "When something has a beginning, an end and several steps: plan it backwards from the day it must be done, and bring it to an end.", de: "Wenn etwas einen Anfang, ein Ende und mehrere Schritte hat: vom Tag, an dem es fertig sein muss, rückwärts planen und zu Ende bringen." },
    body: {
      en: `1. Say in one sentence what should be different when it is done, which number will show it, and by which day. If the founder did not say, propose all three and ask once (desk_ask).
2. Read the plan in your briefing and the lessons document: does this serve what counts this quarter, and was something like it tried before?
3. Plan backwards from the last day. Five to twelve steps, each something one can tick, each with a day where a day matters. Put what needs the founder (a yes, an access, material) early.
4. Save it (project_save) with the day it begins, the number it should move (its key and the value it should reach; define it first with kpi_define if it is missing and record where it stands today) and, if it will cost money, what it may cost in all (the budget, with what the money is for and what it should bring). The budget goes to the founder as a proposal; it holds after their yes. When the project has days of its own beyond its steps (a launch day, a fair, the days posts or sends go out), give it a calendar (timetable_calendar_save with project) and put those days in it (record_save on calendar_entry), so they stand in the timetable. Tell the founder in three lines: what, by when, and what you need from them.
5. Whatever the project costs is recorded with the project's id (budget_record with project), so it counts against the budget as well as against the budget of its category; the briefing shows what is left of both. Never spend past it: propose a higher budget with the reason (project_save) or cut the plan. If it is the category's budget that is too tight, propose a higher one (budget_propose).
6. Each session: do the next step, mark it with what happened (project_step). A step that is late comes first; if it cannot be done, say why and move it (project_step_save for one step, project_save for the whole plan) instead of leaving it late.
7. When the last step is done, record the number once more (kpi_record) and close it (project_close) with what came of it, in numbers where there are any, what it cost against its budget, and what you would do differently. One line of that goes into the lessons document (knowledge_write with its id).`,
      de: `1. Sag in einem Satz, was danach anders sein soll, welche Zahl es zeigen wird, und bis zu welchem Tag. Hat der Gründer es nicht gesagt, schlage alle drei vor und frage einmal (desk_ask).
2. Lies den Plan in deinem Briefing und das Dokument mit den Lehren: Dient das dem, was in diesem Quartal zählt, und wurde so etwas schon versucht?
3. Plane vom letzten Tag rückwärts. Fünf bis zwölf Schritte, jeder etwas, das man abhaken kann, jeder mit einem Tag, wo ein Tag zählt. Was den Gründer braucht (ein Ja, einen Zugang, Material), kommt früh.
4. Speichere es (project_save) mit dem Tag, an dem es beginnt, der Zahl, die es bewegen soll (ihr Schlüssel und der Wert, den sie erreichen soll; fehlt sie, lege sie zuerst mit kpi_define an und halte fest, wo sie heute steht), und, falls es Geld kostet, dem, was es insgesamt kosten darf (das Budget, mit dem, wofür das Geld ist und was es bringen soll). Das Budget geht als Vorschlag an den Gründer; es gilt nach seinem Ja. Hat das Ziel über seine Schritte hinaus eigene Tage (einen Starttag, eine Messe, die Tage, an denen Beiträge oder Aussendungen rausgehen), gib ihm einen Kalender (timetable_calendar_save mit project) und trage diese Tage ein (record_save auf calendar_entry), damit sie im Zeitplan stehen. Sag dem Gründer in drei Zeilen: was, bis wann, und was du von ihm brauchst.
5. Was das Ziel kostet, wird mit der id des Ziels festgehalten (budget_record mit project), damit es gegen das Budget des Ziels und gegen das seines Bereichs zählt; das Briefing zeigt, was von beidem übrig ist. Gib nie darüber hinaus aus: Schlage ein höheres Budget mit Begründung vor (project_save) oder kürze den Plan. Ist das Budget des Bereichs zu eng, schlage ein höheres vor (budget_propose).
6. In jeder Sitzung: Mach den nächsten Schritt und markiere ihn mit dem, was geschah (project_step). Ein überfälliger Schritt kommt zuerst; lässt er sich nicht erledigen, sag warum und verschiebe ihn (project_step_save für einen Schritt, project_save für den ganzen Plan), statt ihn überfällig zu lassen.
7. Ist der letzte Schritt erledigt, schreibe die Zahl noch einmal fort (kpi_record) und schließe es ab (project_close) mit dem, was daraus wurde, in Zahlen, wo es welche gibt, was es gegen sein Budget gekostet hat, und was du anders machen würdest. Eine Zeile davon kommt in das Dokument mit den Lehren (knowledge_write mit seiner id).`,
    },
  },
  {
    pack: "all",
    key: "map_journey",
    standard: true,
    trigger: { kind: "manual" },
    category: "steering",
    kpis: [],
    name: { en: "Map the customer journey", de: "Den Kundenweg erarbeiten" },
    summary: { en: "From a real customer's story: the stages from the first thought to the first result, each as a scene one could draw, with what the customer needs, what we offer, and the sign that they moved on.", de: "Aus der Geschichte eines echten Kunden: die Stationen vom ersten Gedanken bis zum ersten Ergebnis, jede als Szene, die man zeichnen kann, mit dem, was der Kunde braucht, was wir anbieten, und dem Zeichen, dass er weiter ist." },
    body: {
      en: `1. Read how this is done well (the guideline that comes with this skill, skill_get) and the customer journey as it stands (journey_read). If it has stages, you are revising it: say at the end what changed and why.
2. If the task carries the founder's own story, it is your first answers: take it apart instead of asking it again, and ask only what it does not say. Otherwise ask the founder about one real customer, not an average one, in one card with a field per question (desk_ask, kind request, fields), or in the conversation if they are with you: When did they first think something should change, and what set it off? Where were they, and who was with them? What did they do then: whom did they ask, what did they search for, what did they try? What happened before they searched in earnest, and what made them decide? What was the first result they felt, and what did they say? Take a second and a third customer the same way where the founder knows them; where their stories differ is a finding.
3. Write the story down in the knowledge entry the briefing or skill_get names for how customers buy (knowledge_write with its id; start it with knowledge_add, key "buying_timeline", if it is missing), in the customer's words: what set it off, the first thought, looking around, the active search, the decision, the first result, and what happened between them. Mark what was told and what you assume.
4. Describe the main character once (journey_cast_save), from the real customer: who they are, how they look, the world they live and work in. Every picture shows this person. Choose the template that fits the story (journey_define: a first purchase, buying again, a purchase several people decide, the other side, or free); it only suggests stages. If the business has more than one side (a marketplace, partners who deliver), tell each side as a journey of its own with its own main character (journey_define), one after the other; people who decide along with the customer appear in the scenes instead. When people come for different reasons (more room for a child, a notice to quit, an inheritance), the way they all share is the main journey, and each reason is a way in: a short journey of its own, two or three stages with its own main character, up to where they meet the company (journey_define with template entry and leads_into, the stage of the main journey it leads into). Even with one kind of customer, their life before and their search are a way in: the main journey begins where the ways in meet, usually the first try or sign-up, and is the same for everyone from there. Research, also with an AI chat, is a scene in a way in.
5. From the story, set the stages of the customer journey, four to eight, in the customer's order: while the journey has no stage yet, lay out the main journey and its ways in at once (journey_outline), else stage by stage (journey_save). A stage is a moment of the customer's progress, never a piece of your work. Tell each as a scene one could draw (scene: where, what they are doing, who is with them, one sentence they say or think, what they see of the company, "nothing yet" where that is true). For each also: what the customer needs there, what the company can offer, what holds them back, and the signal that shows they moved on, as something one can observe and count. Say what the signal means for sales: interest, contact or buying. A stage only one story shows stays assumed; one that several real customers show is seen.
6. If you can make pictures, make one per stage from journey_scene_prompt, exactly as it comes, and store it on the stage (file_save with about [{kind: "stage", key}]). If you cannot, tell the founder plainly that the story is understood at a glance only with its pictures, and that the journey's overview draws all missing ones in one step ("Draw N pictures", for credits) or gives each scene's prompt for an image AI of their own. The story is not finished while its pictures are missing.
7. Give each way in one figure on its last stage, where they meet the company: how many come through that reason (enquiries, visits, trials that name it), so the ways in can be compared and each campaign belongs to one. Give each stage the figure that measures the stage into the next one (kpi_overview; take one from the library with kpi_add or make one with kpi_define, and record where it stands today with kpi_record). A stage nobody can measure yet is a finding: say what is needed to measure it.
8. Name the transition that matters most now (where most are lost, or where you know least) and propose one experiment for it (desk_ask, kind approval): the one thing you would change, which figure should move by how much, and by when it is judged. What you make for a stage later (a campaign, an experiment, a lead) carries the stage's key in a field stage.
9. Tell the founder in three sentences what the customer journey says and what is still assumed (desk_ask, kind info). If the plan names a goal with a number, go on with the skill plan_backwards.`,
      de: `1. Lies, wie man das richtig macht (die Leitlinie, die mit diesem Skill kommt, skill_get), und den Kundenweg, wie er steht (journey_read). Hat er schon Stationen, überarbeitest du ihn: Sag am Ende, was sich geändert hat und warum.
2. Bringt die Aufgabe die Erzählung des Gründers in seinen eigenen Worten mit, sind das deine ersten Antworten: Zerleg sie, statt sie noch einmal abzufragen, und frag nur, was sie nicht sagt. Sonst frag den Gründer nach einem echten Kunden, keinem durchschnittlichen, in einer Karte mit einem Feld je Frage (desk_ask, kind request, fields) oder im Gespräch, wenn er gerade dabei ist: Wann hat er zum ersten Mal gedacht, dass sich etwas ändern soll, und was hat es ausgelöst? Wo war er, und wer war dabei? Was hat er dann getan: wen hat er gefragt, wonach gesucht, was ausprobiert? Was ist passiert, bevor er ernsthaft gesucht hat, und was hat ihn entscheiden lassen? Was war das erste Ergebnis, das er gespürt hat, und was hat er gesagt? Nimm einen zweiten und dritten Kunden genauso dazu, wo der Gründer welche kennt; wo ihre Geschichten auseinandergehen, ist ein Befund.
3. Schreib die Geschichte in den Wissenseintrag, den Briefing oder skill_get dafür nennen, wie Kunden kaufen (knowledge_write mit seiner id; fehlt er, lege ihn mit knowledge_add an, key "buying_timeline"), in den Worten des Kunden: was es ausgelöst hat, der erste Gedanke, das Umschauen, die aktive Suche, die Entscheidung, das erste Ergebnis, und was dazwischen passiert ist. Kennzeichne, was erzählt wurde und was du annimmst.
4. Beschreib die Hauptfigur einmal (journey_cast_save), nach dem echten Kunden: wer sie ist, wie sie aussieht, in welcher Welt sie lebt und arbeitet. Jedes Bild zeigt diese Person. Wähl die Vorlage, die zur Geschichte passt (journey_define: ein erster Kauf, Wiederkauf, ein Kauf, bei dem mehrere entscheiden, die andere Seite, oder frei); sie schlägt nur Stationen vor. Hat das Geschäft mehr als eine Seite (ein Marktplatz, Partner, die liefern), erzähl jede Seite als eigenen Kundenweg mit eigener Hauptfigur (journey_define), einen nach dem anderen; wer mit dem Kunden mitentscheidet, kommt stattdessen in den Szenen vor. Kommen Leute aus verschiedenen Gründen (mehr Platz fürs Kind, eine Kündigung, eine Erbschaft), ist der Weg, den alle gemeinsam gehen, der Hauptweg, und jeder Grund ein Eingang: ein kurzer eigener Weg aus zwei oder drei Stationen mit eigener Hauptfigur, bis dahin, wo die Person auf die Firma trifft (journey_define mit template entry und leads_into, der Station des Hauptwegs, in die er mündet). Recherche, auch mit einem KI-Chat, ist eine Szene in einem Eingang.
5. Setz aus der Geschichte die Stationen des Kundenwegs, vier bis acht, in der Reihenfolge des Kunden: Solange der Weg keine Station hat, leg Hauptweg und Eingänge auf einmal an (journey_outline), sonst Station für Station (journey_save). Eine Station ist ein Moment auf dem Weg des Kunden, nie ein Stück deiner Arbeit. Erzähl jede als Szene, die man zeichnen kann (scene: wo, was er gerade tut, wer dabei ist, ein Satz, den er sagt oder denkt, was er von der Firma sieht, „noch nichts“, wo das stimmt). Zu jeder außerdem: was der Kunde dort braucht, was die Firma anbieten kann, was ihn zurückhält, und das Signal, dass er weiter ist, als etwas, das man beobachten und zählen kann. Sag, was das Signal für den Vertrieb bedeutet: interest, contact oder buying. Eine Station, die nur eine Geschichte zeigt, bleibt angenommen; eine, die mehrere echte Kunden zeigen, ist gesehen.
6. Kannst du Bilder machen, mach eines je Station aus journey_scene_prompt, genau so, wie er kommt, und leg es an die Station (file_save mit about [{kind: "stage", key}]). Kannst du es nicht, sag dem Gründer klar, dass die Geschichte erst mit ihren Bildern auf einen Blick verständlich ist, und dass die Übersicht des Kundenwegs alle fehlenden in einem Schritt erzeugt („N Bilder erzeugen“, gegen Credits) oder für jede Szene den Prompt für eine eigene Bild-KI gibt. Die Geschichte ist nicht fertig, solange ihre Bilder fehlen.
7. Gib jedem Eingang eine Kennzahl an seiner letzten Station, dort, wo die Person auf die Firma trifft: wie viele über diesen Anlass kommen (Anfragen, Besuche, Testphasen, die ihn nennen), damit sich die Eingänge vergleichen lassen und jede Kampagne zu einem gehört. Gib jeder Station die Kennzahl, die den Schritt zur nächsten misst (kpi_overview; nimm eine aus der Bibliothek mit kpi_add oder lege eine mit kpi_define an, und halte mit kpi_record fest, wo sie heute steht). Eine Station, die noch niemand messen kann, ist ein Befund: Sag, was es braucht, um sie zu messen.
8. Benenne den Übergang, der jetzt am meisten zählt (wo die meisten verloren gehen, oder wo du am wenigsten weißt), und schlage für ihn ein Experiment vor (desk_ask, kind approval): die eine Sache, die du ändern würdest, welche Kennzahl sich um wie viel bewegen soll und bis wann es beurteilt wird. Was du später für eine Station anlegst (eine Kampagne, ein Experiment, einen Lead), trägt den Schlüssel der Station in einem Feld stage.
9. Sag dem Gründer in drei Sätzen, was der Kundenweg zeigt und was noch angenommen ist (desk_ask, kind info). Nennt der Plan ein Ziel mit Zahl, mach mit dem Skill plan_backwards weiter.`,
    },
  },
  {
    pack: "all",
    key: "plan_backwards",
    standard: true,
    trigger: { kind: "manual" },
    category: "steering",
    kpis: [],
    name: { en: "Plan backwards from the goal", de: "Vom Ziel rückwärts planen" },
    summary: { en: "From where the company wants to be: what each stage of the customer journey must deliver each month, in the worst case, as planned and in the best case.", de: "Von dort, wo die Firma hinwill: was jede Station des Kundenwegs jeden Monat bringen muss, im schlechtesten Fall, nach Plan und im besten Fall." },
    body: {
      en: `1. Read the plan in your briefing (mandate): where the company wants to be in three years and in twelve months. Without a goal that has a number and a date, settle that first (the settling step goal) and stop here. Read the customer journey with its figures (journey_read) and the paths there are (kpi_targets_get).
2. Work backwards from the goal, stage by stage: what the goal counts (revenue, customers, users) divided by what one customer brings gives the customers needed; divided by the rate of the last stage it gives how many must reach that stage; and so on to the first stage. Take each rate from what was measured where there is a history, else from what is usual for this kind of business, and say which. Spread it over the months with a realistic start, not a straight line from today.
3. Do it three times with different assumptions, never as a percentage up and down: the base case with the rates you expect; the worst case with the two weakest assumptions failing; the best case with the strongest lever working. Say per case which assumptions differ.
4. Put the calculation into a table the founder can read and download (document_create: per month and stage, per case, with the rates and what each stage costs). Hang it on the project it serves, if there is one.
5. Hold it against what the company can bear: what each case costs against the budgets (budget_read), and the founder's time. A case the money does not carry is said plainly, not hidden.
6. Propose the paths of the stages' figures with kpi_targets_propose: all three cases, from this month to the goal's month, as one approval. Say in reason the goal, the three or four assumptions that matter, and the table's title. If the plan's twelve-month numbers do not follow from the base case, propose the plan as it should read (plan_propose) and say what changed.
7. After the yes, the monthly look ahead holds what is measured against the paths. When a figure lies below its worst case two months in a row, an assumption was wrong: name it and work the paths out again with this skill.`,
      de: `1. Lies den Plan in deinem Briefing (mandate): wo die Firma in drei Jahren und in zwölf Monaten stehen will. Ohne ein Ziel mit Zahl und Datum kläre zuerst das (der Einarbeitungsschritt goal) und hör hier auf. Lies den Kundenweg mit seinen Kennzahlen (journey_read) und die Zielpfade, die es gibt (kpi_targets_get).
2. Rechne vom Ziel rückwärts, Station für Station: Was das Ziel zählt (Umsatz, Kunden, Nutzer), geteilt durch das, was ein Kunde bringt, ergibt die nötigen Kunden; geteilt durch die Rate der letzten Station ergibt es, wie viele diese Station erreichen müssen; und so weiter bis zur ersten Station. Nimm jede Rate aus dem, was gemessen wurde, wo es einen Verlauf gibt, sonst aus dem, was für diese Art Geschäft üblich ist, und sag, welches. Verteil es auf die Monate mit einem realistischen Anlauf, nicht als gerade Linie ab heute.
3. Mach es dreimal mit verschiedenen Annahmen, nie als Prozentsatz nach oben und unten: der Plan mit den Raten, die du erwartest; der schlechteste Fall, wenn die zwei schwächsten Annahmen nicht halten; der beste Fall, wenn der stärkste Hebel greift. Sag je Fall, welche Annahmen sich unterscheiden.
4. Leg die Rechnung als Tabelle ab, die der Gründer lesen und herunterladen kann (document_create: je Monat und Station, je Fall, mit den Raten und dem, was jede Station kostet). Häng sie an das Ziel, dem sie dient, wenn es eines gibt.
5. Halte sie gegen das, was die Firma tragen kann: was jeder Fall gegen die Budgets kostet (budget_read), und die Zeit des Gründers. Einen Fall, den das Geld nicht trägt, sagst du offen, statt ihn zu verstecken.
6. Schlage die Zielpfade der Kennzahlen der Stationen mit kpi_targets_propose vor: alle drei Fälle, von diesem Monat bis zum Monat des Ziels, als eine Freigabe. Sag in reason das Ziel, die drei, vier Annahmen, auf die es ankommt, und den Titel der Tabelle. Folgen die Zwölf-Monats-Zahlen des Plans nicht aus dem Plan-Fall, schlage den Plan vor, wie er lauten soll (plan_propose), und sag, was sich geändert hat.
7. Nach dem Ja hält der Monatsblick das Gemessene gegen die Zielpfade. Liegt eine Kennzahl zwei Monate in Folge unter ihrem schlechtesten Fall, war eine Annahme falsch: Benenne sie und rechne die Zielpfade mit diesem Skill neu.`,
    },
  },
  {
    key: "screen_risky_order",
    trigger: { kind: "manual" },
    category: "fulfilment",
    kpis: ["chargebacks", "open_orders"],
    name: { en: "Check a suspicious order", de: "Verdächtigen Auftrag prüfen" },
    summary: { en: "When an order was put on hold as possibly fraudulent or wrongly addressed: decide whether it ships.", de: "Wenn ein Auftrag als möglicher Betrug oder mit zweifelhafter Adresse angehalten wurde: entscheiden, ob er rausgeht." },
    body: {
      en: `1. Read the order and why it was held (journal_trace, kind order).
2. Check the signs, each for itself: billing and shipping address in different countries, a parcel station or forwarder, a first order far above the usual value, several orders to one address under different names, an email address that fits no name.
3. Read the customer's past (journal_query, refs customer): paid orders without dispute count in the order's favour, an earlier chargeback against it.
4. One sign alone is not fraud. Two or more: do not release. Ask the customer to confirm by mail, or desk_ask, kind approval, with the signs listed.
5. An address that is merely incomplete is a question to the customer, not a suspicion (mail_send).
6. Record the decision and its reason (type order.released or order.cancelled, refs order and customer).`,
      de: `1. Lies den Auftrag und warum er angehalten wurde (journal_trace, kind order).
2. Prüfe die Anzeichen, jedes für sich: Rechnungs- und Lieferadresse in verschiedenen Ländern, Packstation oder Weiterleitungsdienst, Erstbestellung weit über dem üblichen Wert, mehrere Aufträge an eine Adresse unter verschiedenen Namen, E-Mail-Adresse, die zu keinem Namen passt.
3. Lies die Vorgeschichte des Kunden (journal_query, refs customer): bezahlte Aufträge ohne Streit sprechen für den Auftrag, eine frühere Rückbuchung dagegen.
4. Ein Anzeichen allein ist kein Betrug. Zwei oder mehr: Gib nicht frei. Bitte den Kunden per Mail um Bestätigung oder desk_ask, kind approval, mit den aufgelisteten Anzeichen.
5. Eine nur unvollständige Adresse ist eine Rückfrage an den Kunden, kein Verdacht (mail_send).
6. Protokolliere die Entscheidung und ihren Grund (type order.released oder order.cancelled, refs order und customer).`,
    },
  },
  {
    key: "split_or_backorder",
    contracts: ["purchase_order", "shipment"],
    trigger: { kind: "manual" },
    category: "fulfilment",
    kpis: ["backlog_older_48h", "open_orders"],
    name: { en: "Ship in part or hold back", de: "Teillieferung oder Rückstand" },
    summary: { en: "When an order cannot go out complete because an article is missing.", de: "Wenn ein Auftrag nicht vollständig rausgehen kann, weil ein Artikel fehlt." },
    body: {
      en: `1. Find out when the missing article comes: open purchase orders and their dates (record_query on "purchase_order").
2. Ship in part if the wait is longer than the rule part_delivery_wait_days and the rest is worth a parcel of its own.
3. Business customers often want complete deliveries only. Check the customer record before splitting.
4. Tell the customer what comes now and what comes when, and offer to cancel the missing part (mail_send, refs order).
5. Ship in part: save one "shipment" per parcel and leave the order open. Record it (type order.split, refs order and sku).
6. Hold back: record the promised date (type order.backordered) so that "Clear stuck orders" does not chase it before then.
7. If the date slips, write to the customer again before they ask.`,
      de: `1. Kläre, wann der fehlende Artikel kommt: offene Bestellungen und ihre Termine (record_query auf „purchase_order“).
2. Liefere teilweise, wenn die Wartezeit länger ist als die Regel part_delivery_wait_days und der Rest ein eigenes Paket wert ist.
3. Geschäftskunden wollen oft nur Komplettlieferungen. Prüfe den Kunden, bevor du teilst.
4. Sage dem Kunden, was jetzt kommt und was wann, und biete an, den fehlenden Teil zu stornieren (mail_send, refs order).
5. Teillieferung: Speichere je Paket eine „shipment“ und lass den Auftrag offen. Protokolliere es (type order.split, refs order und sku).
6. Rückstand: Halte den zugesagten Termin fest (type order.backordered), damit „Hängende Aufträge klären“ nicht vorher nachfasst.
7. Verschiebt sich der Termin, schreibe dem Kunden erneut, bevor er fragt.`,
    },
  },
  {
    key: "claim_from_carrier",
    contracts: ["claim"],
    trigger: { kind: "manual" },
    category: "fulfilment",
    kpis: ["open_claims", "undelivered_shipments"],
    name: { en: "Claim from the carrier", de: "Schaden beim Paketdienst melden" },
    summary: { en: "When a parcel was lost or damaged in transit: file the claim within the carrier's deadline.", de: "Wenn ein Paket unterwegs verloren ging oder beschädigt wurde: den Fall innerhalb der Frist des Paketdienstes melden." },
    body: {
      en: `1. The customer comes first: replacement or refund does not wait for the carrier. Start "Handle a complaint" or "Refund a customer" if that has not happened.
2. Open a "claim" with against carrier: tracking number, order, what was in the parcel, its value at purchase price.
3. Collect what the carrier demands: proof of handover, invoice for the contents, for damage the customer's photos of parcel and contents (mail_attachment_save).
4. Read the carrier's deadline in Knowledge. If none is noted, assume 7 days from delivery for damage and file today.
5. File the claim, or give the human everything ready to file with desk_ask. Record it with the date an answer is due (type claim.filed, refs claim and tracking).
6. Follow up when the date passes. Record the outcome and the amount received (type claim.closed).
7. Three losses with one carrier in a month are notable: report them.`,
      de: `1. Der Kunde zuerst: Ersatz oder Erstattung wartet nicht auf den Paketdienst. Starte „Reklamation bearbeiten“ oder „Kunden erstatten“, falls das noch nicht geschehen ist.
2. Lege einen „claim“ mit against carrier an: Sendungsnummer, Auftrag, Inhalt des Pakets, sein Wert zum Einkaufspreis.
3. Sammle, was der Paketdienst verlangt: Übergabenachweis, Rechnung über den Inhalt, bei Schäden die Fotos des Kunden von Paket und Inhalt (mail_attachment_save).
4. Lies die Frist des Paketdienstes im Wissen. Ist keine vermerkt, gehe bei Schäden von 7 Tagen ab Zustellung aus und melde heute.
5. Melde den Fall oder gib dem Menschen alles einreichfertig per desk_ask. Protokolliere es mit dem Datum, bis wann eine Antwort fällig ist (type claim.filed, refs claim und tracking).
6. Fasse nach, wenn das Datum verstreicht. Protokolliere Ergebnis und erhaltenen Betrag (type claim.closed).
7. Drei Verluste bei einem Paketdienst in einem Monat sind eine Besonderheit: Melde sie.`,
    },
  },
  {
    key: "restock_return",
    contracts: ["return", "stock_movement", "claim"],
    trigger: { kind: "event", sources: ["warehouse", "wms"] },
    category: "inventory",
    kpis: ["return_rate", "inventory_accuracy"],
    name: { en: "Book a return back in", de: "Retoure einlagern" },
    summary: { en: "When returned goods have arrived at the warehouse: decide per piece whether it can be sold again.", de: "Wenn zurückgeschickte Ware im Lager angekommen ist: je Stück entscheiden, ob sie wieder verkauft werden kann." },
    body: {
      en: `1. Read what arrived from the raw items and find its "return" (record_query). Goods without an announced return: record them anyway and find the order by sender.
2. Compare with what was announced: article, quantity. Something else or less came back: note it on the return and do not refund that part.
3. Per piece take the warehouse's verdict: as new, sellable as second choice, defective, to be disposed of.
4. Only "as new" raises sellable stock (record_save on "stock"). Record every piece as "stock_movement" with reason return.
5. Set the return to received. If a refund is due, start "Refund a customer".
6. Defective because of a fault in the goods: open a "claim" against the supplier.
7. Record the KPI return_rate.`,
      de: `1. Lies aus den Rohdaten, was ankam, und finde die zugehörige „return“ (record_query). Ware ohne angekündigte Retoure: Halte sie trotzdem fest und finde den Auftrag über den Absender.
2. Vergleiche mit der Ankündigung: Artikel, Menge. Kam etwas anderes oder weniger zurück: Vermerke es an der Retoure und erstatte diesen Teil nicht.
3. Übernimm je Stück das Urteil des Lagers: neuwertig, als B-Ware verkäuflich, defekt, zu entsorgen.
4. Nur „neuwertig“ erhöht den verkäuflichen Bestand (record_save auf „stock“). Halte jedes Stück als „stock_movement“ mit reason return fest.
5. Setze die Retoure auf received. Ist eine Erstattung fällig, starte „Kunden erstatten“.
6. Defekt wegen eines Warenmangels: Lege einen „claim“ gegen den Lieferanten an.
7. Schreibe die KPI return_rate fort.`,
    },
  },
  {
    key: "cycle_count",
    contracts: ["stock_count", "stock_movement"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "06:45", weekdays: [3] } },
    report: ["articles_counted", "differences"],
    category: "inventory",
    kpis: ["inventory_accuracy"],
    name: { en: "Plan and book counts", de: "Zählung planen und buchen" },
    summary: { en: "Weekly: choose the articles to be counted, and book what last week's count found.", de: "Wöchentlich: die zu zählenden Artikel auswählen und buchen, was die Zählung der Vorwoche ergeben hat." },
    body: {
      en: `1. Book last week's count first: read the counted quantities from the raw items and save them as "stock_count".
2. Per article compare counted with recorded stock. Book a difference as "stock_movement" with reason count and correct "stock". A difference worth more than the rule count_difference_max needs desk_ask, kind approval, before you book it.
3. For every difference look for the cause in the journal: a receipt not booked, a return, a pick error. Name it.
4. Choose this week's articles: all that sold out or went negative, all with a difference last time, then the fastest sellers not counted for 4 weeks, then the rest in turn so that every article is counted once a quarter.
5. Give the list to the warehouse (desk_ask, kind request, one field per article), at most as many as it can count in an hour.
6. Record the KPI inventory_accuracy: articles without difference divided by articles counted.`,
      de: `1. Buche zuerst die Zählung der Vorwoche: Lies die gezählten Mengen aus den Rohdaten und speichere sie als „stock_count“.
2. Vergleiche je Artikel gezählt mit gebucht. Buche eine Differenz als „stock_movement“ mit reason count und korrigiere „stock“. Eine Differenz über der Regel count_difference_max braucht desk_ask, kind approval, bevor du sie buchst.
3. Suche zu jeder Differenz die Ursache im Journal: nicht gebuchter Wareneingang, Retoure, Pickfehler. Benenne sie.
4. Wähle die Artikel dieser Woche: alle, die ausverkauft oder negativ waren, alle mit Differenz beim letzten Mal, dann die Schnelldreher, die 4 Wochen nicht gezählt wurden, dann der Rest der Reihe nach, sodass jeder Artikel einmal im Quartal gezählt wird.
5. Gib die Liste ans Lager (desk_ask, kind request, ein Feld je Artikel), höchstens so viele, wie es in einer Stunde zählen kann.
6. Schreibe die KPI inventory_accuracy fort: Artikel ohne Differenz geteilt durch gezählte Artikel.`,
    },
  },
  {
    key: "find_slow_movers",
    contracts: ["product"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "07:00", day: 3 } },
    report: ["slow_movers", "value_tied_up"],
    category: "inventory",
    kpis: ["slow_mover_value", "stock_value"],
    name: { en: "Find slow movers", de: "Ladenhüter finden" },
    summary: { en: "Monthly: find stock that ties up money without selling, and propose what to do with it.", de: "Monatlich: Bestand finden, der Geld bindet, ohne sich zu verkaufen, und vorschlagen, was damit geschehen soll." },
    body: {
      en: `1. Per article take stock, purchase price and the sales of the last 90 days (records "stock", "product", "order").
2. A slow mover has stock but sold nothing in 90 days, or has more than 26 weeks of cover. New articles under 60 days are left out.
3. Value each at purchase price and sort by money tied up, largest first.
4. Propose one thing per article: lower the price, bundle it, return it to the supplier, sell it off, write it off. Say what it would bring.
5. Check that nothing on the list is on order again. An open purchase order for a slow mover goes to the human at once.
6. Give the ten largest to the human with desk_ask, kind approval. Prices are theirs to change.
7. Record the KPI slow_mover_value.`,
      de: `1. Nimm je Artikel Bestand, Einkaufspreis und den Absatz der letzten 90 Tage (Einträge „stock“, „product“, „order“).
2. Ein Ladenhüter hat Bestand, aber in 90 Tagen nichts verkauft, oder mehr als 26 Wochen Reichweite. Neue Artikel unter 60 Tagen bleiben außen vor.
3. Bewerte jeden zum Einkaufspreis und sortiere nach gebundenem Geld, das meiste zuerst.
4. Schlage je Artikel eines vor: Preis senken, bündeln, an den Lieferanten zurückgeben, abverkaufen, abschreiben. Sage, was es brächte.
5. Prüfe, dass nichts von der Liste nachbestellt ist. Eine offene Bestellung für einen Ladenhüter geht sofort an den Menschen.
6. Lege dem Menschen die zehn größten per desk_ask, kind approval, vor. Preise ändert er.
7. Schreibe die KPI slow_mover_value fort.`,
    },
  },
  {
    key: "watch_best_before",
    contracts: ["goods_receipt"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "07:15", weekdays: [1] } },
    report: ["expiring_soon", "value_expiring"],
    category: "inventory",
    kpis: ["expiring_stock_value"],
    name: { en: "Watch batches and best-before dates", de: "Chargen und Haltbarkeit überwachen" },
    summary: { en: "Weekly, for goods with a shelf life: find what expires soon while it can still be sold.", de: "Wöchentlich, für Ware mit Haltbarkeit: finden, was bald abläuft, solange es sich noch verkaufen lässt." },
    body: {
      en: `1. Read batches and best-before dates from the goods receipts (record_query on "goods_receipt") and what of each is still in stock.
2. Read how much shelf life a customer must receive (rule min_shelf_life_share, as a share of the total shelf life).
3. Warn for every batch that will not sell out at the current rate before that point. Sort by value.
4. Propose per batch: ship it first, lower the price, give it away, dispose of it. What is past the point must no longer be shipped: tell the warehouse today.
5. A recall or a blocked batch: find every order that received it (journal_query, refs sku and the dates) and give the list to the human at once.
6. Record the KPI expiring_stock_value.`,
      de: `1. Lies Chargen und Haltbarkeitsdaten aus den Wareneingängen (record_query auf „goods_receipt“) und was von jeder noch am Lager ist.
2. Lies, wie viel Resthaltbarkeit ein Kunde bekommen muss (Regel min_shelf_life_share, als Anteil der Gesamthaltbarkeit).
3. Warne für jede Charge, die sich beim aktuellen Absatz bis dahin nicht abverkauft. Sortiere nach Wert.
4. Schlage je Charge vor: zuerst versenden, Preis senken, verschenken, entsorgen. Was über dem Punkt ist, darf nicht mehr versendet werden: Sage es dem Lager heute.
5. Rückruf oder gesperrte Charge: Finde jeden Auftrag, der sie erhalten hat (journal_query, refs sku und die Daten), und gib die Liste sofort dem Menschen.
6. Schreibe die KPI expiring_stock_value fort.`,
    },
  },
  {
    key: "confirm_purchase_order",
    contracts: ["purchase_order"],
    trigger: { kind: "event", sources: ["email", "mailbox"] },
    category: "purchasing",
    kpis: ["open_purchase_orders", "supplier_on_time"],
    name: { en: "Check an order confirmation", de: "Bestellbestätigung prüfen" },
    summary: { en: "When a supplier confirms a purchase order: compare articles, prices and dates with what was ordered.", de: "Wenn ein Lieferant eine Bestellung bestätigt: Artikel, Preise und Termine mit dem Bestellten vergleichen." },
    body: {
      en: `1. Find the purchase order the confirmation belongs to (record_query on "purchase_order"). A confirmation for nothing ordered goes to the human.
2. Compare line by line: article, quantity, price, delivery date, terms of payment and delivery.
3. Everything agrees: note the confirmed date on the purchase order and record it (type purchase_order.confirmed, refs purchase_order and supplier).
4. A later date: check what it does to stock (does the article run out before then?) and tell the human if it does.
5. A higher price or other terms: do not accept. Write to the supplier (mail_send) and desk_ask whether to accept.
6. No confirmation within 3 working days of ordering: ask the supplier for one.`,
      de: `1. Finde die Bestellung, zu der die Bestätigung gehört (record_query auf „purchase_order“). Eine Bestätigung für nichts Bestelltes geht an den Menschen.
2. Vergleiche Position für Position: Artikel, Menge, Preis, Liefertermin, Zahlungs- und Lieferbedingungen.
3. Alles stimmt: Vermerke den bestätigten Termin an der Bestellung und protokolliere es (type purchase_order.confirmed, refs purchase_order und supplier).
4. Späterer Termin: Prüfe, was das für den Bestand heißt (geht der Artikel vorher aus?), und sage es dem Menschen, wenn ja.
5. Höherer Preis oder andere Bedingungen: Nimm nicht an. Schreibe dem Lieferanten (mail_send) und desk_ask, ob angenommen wird.
6. Keine Bestätigung binnen 3 Werktagen nach Bestellung: Fordere sie beim Lieferanten an.`,
    },
  },
  {
    key: "rate_suppliers",
    trigger: { kind: "schedule", recurrence: { freq: "quarterly", time: "08:00", day: 1 } },
    report: ["suppliers_rated", "late_deliveries", "discrepancies"],
    category: "purchasing",
    kpis: ["supplier_on_time", "goods_receipt_discrepancies"],
    name: { en: "Rate the suppliers", de: "Lieferanten bewerten" },
    summary: { en: "Quarterly: say with numbers how each supplier delivered, and where to act.", de: "Quartalsweise: mit Zahlen sagen, wie jeder Lieferant geliefert hat und wo zu handeln ist." },
    body: {
      en: `1. Per supplier take the last quarter from the journal: purchase orders, goods receipts, claims, invoices (journal_query, refs supplier).
2. Work out four figures: deliveries on the confirmed date, receipts without discrepancy, claims per delivery, invoices that agreed at first check.
3. Add what the numbers do not show from the correspondence: how fast they answer, how they deal with a fault.
4. Sort the suppliers into: reliable, to be watched, to be replaced. Give the reason in one sentence each.
5. For every supplier "to be replaced" say what depends on them: which articles, how much revenue, is there a second source.
6. Write the rating into Knowledge (knowledge_write, one document per quarter) and give the human the suppliers to act on with desk_ask.
7. Record the KPI supplier_on_time.`,
      de: `1. Nimm je Lieferant das letzte Quartal aus dem Journal: Bestellungen, Wareneingänge, Reklamationen, Rechnungen (journal_query, refs supplier).
2. Ermittle vier Zahlen: Lieferungen zum bestätigten Termin, Eingänge ohne Abweichung, Reklamationen je Lieferung, Rechnungen, die bei der ersten Prüfung stimmten.
3. Ergänze aus dem Schriftverkehr, was die Zahlen nicht zeigen: wie schnell geantwortet wird, wie mit einem Fehler umgegangen wird.
4. Ordne die Lieferanten ein: zuverlässig, zu beobachten, zu ersetzen. Begründe jeweils in einem Satz.
5. Sage für jeden Lieferanten „zu ersetzen“, was an ihm hängt: welche Artikel, wie viel Umsatz, gibt es eine zweite Quelle.
6. Schreibe die Bewertung ins Wissen (knowledge_write, ein Dokument pro Quartal) und lege dem Menschen per desk_ask die Lieferanten vor, bei denen zu handeln ist.
7. Schreibe die KPI supplier_on_time fort.`,
    },
  },
  {
    key: "answer_reviews_and_cases",
    contracts: ["claim"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "11:00" } },
    report: ["reviews_answered", "cases_answered", "past_deadline"],
    category: "channels",
    kpis: ["average_rating", "marketplace_defect_rate"],
    name: { en: "Answer reviews and marketplace cases", de: "Bewertungen und Marktplatz-Fälle beantworten" },
    summary: { en: "Daily: answer poor reviews and the cases customers opened on a marketplace, within its deadline.", de: "Täglich: schlechte Bewertungen und die Fälle beantworten, die Kunden auf einem Marktplatz eröffnet haben, innerhalb der Frist." },
    body: {
      en: `1. Read new reviews and cases from the raw items. Cases come first: most marketplaces decide against the seller after 48 hours without an answer.
2. Find the order behind each (record_query) and read what happened (journal_trace, kind order). Answer from the facts, not from the complaint alone.
3. A case: offer what the rules in Knowledge allow (replacement, refund, return label) and answer on the marketplace, or give the human the finished answer with desk_ask if you have no access. Name the deadline.
4. A poor review of the service: answer once, briefly, with what was done about it. Never argue and never offer money for changing a review.
5. A poor review of the product: do not answer it away. Count it; three on the same article in 30 days about the same fault go to the human and into a "claim" against the supplier.
6. Record each answer (type review.answered or case.answered, refs order and customer).
7. Record the KPI average_rating.`,
      de: `1. Lies neue Bewertungen und Fälle aus den Rohdaten. Fälle zuerst: Die meisten Marktplätze entscheiden nach 48 Stunden ohne Antwort gegen den Verkäufer.
2. Finde zu jedem den Auftrag (record_query) und lies, was geschehen ist (journal_trace, kind order). Antworte aus den Fakten, nicht nur aus der Beschwerde.
3. Ein Fall: Biete an, was die Regeln im Wissen erlauben (Ersatz, Erstattung, Retourenschein), und antworte auf dem Marktplatz, oder gib dem Menschen die fertige Antwort per desk_ask, wenn du keinen Zugang hast. Nenne die Frist.
4. Schlechte Bewertung des Service: Antworte einmal, kurz, mit dem, was unternommen wurde. Streite nie und biete nie Geld für eine geänderte Bewertung.
5. Schlechte Bewertung des Produkts: Rede sie nicht weg. Zähle sie; drei zum selben Artikel in 30 Tagen über denselben Mangel gehen an den Menschen und in einen „claim“ gegen den Lieferanten.
6. Protokolliere jede Antwort (type review.answered oder case.answered, refs order und customer).
7. Schreibe die KPI average_rating fort.`,
    },
  },
  {
    key: "answer_business_enquiry",
    contracts: ["customer", "purchase_order", "quote"],
    trigger: { kind: "event", sources: ["email", "mailbox"] },
    category: "customers",
    kpis: ["open_quotes", "support_response_hours"],
    name: { en: "Answer a business enquiry", de: "Geschäftsanfrage beantworten" },
    summary: { en: "When a business customer asks for a quote, a volume price or terms.", de: "Wenn ein Geschäftskunde ein Angebot, einen Mengenpreis oder Konditionen anfragt." },
    body: {
      en: `1. Find or create the customer (record_query, record_save on "customer") with company, contact and VAT id.
2. Check that the articles can be delivered in that quantity and by when (records "stock", "purchase_order").
3. Take prices from the price rules in Knowledge (knowledge_search for business prices, volume discounts). You do not invent a price.
4. Within the rules: save a "quote" with lines, prices, validity and delivery time, and send it (mail_send, refs quote and customer).
5. Beyond the rules (a larger discount, payment on account for a new customer, exclusivity): desk_ask, kind approval, with your proposal.
6. Follow up once, 5 working days after sending. Record the outcome on the quote: accepted, declined, expired.
7. An accepted quote becomes an order with the quote's prices. Before it ships, start "Release an order on account".`,
      de: `1. Finde den Kunden oder lege ihn an (record_query, record_save auf „customer“) mit Firma, Ansprechpartner und USt-IdNr.
2. Prüfe, dass die Artikel in dieser Menge lieferbar sind und bis wann (Einträge „stock“, „purchase_order“).
3. Nimm Preise aus den Preisregeln im Wissen (knowledge_search nach Händlerpreisen, Mengenrabatten). Du erfindest keinen Preis.
4. Innerhalb der Regeln: Speichere eine „quote“ mit Positionen, Preisen, Gültigkeit und Lieferzeit und verschicke sie (mail_send, refs quote und customer).
5. Über die Regeln hinaus (höherer Rabatt, Rechnungskauf für Neukunden, Exklusivität): desk_ask, kind approval, mit deinem Vorschlag.
6. Fasse einmal nach, 5 Werktage nach dem Versand. Halte das Ergebnis am Angebot fest: angenommen, abgelehnt, abgelaufen.
7. Ein angenommenes Angebot wird ein Auftrag mit den Preisen des Angebots. Bevor er rausgeht, starte „Auftrag auf Rechnung freigeben“.`,
    },
  },
  {
    key: "release_order_on_account",
    contracts: ["invoice"],
    trigger: { kind: "manual" },
    category: "finance",
    kpis: ["overdue_receivables"],
    name: { en: "Release an order on account", de: "Auftrag auf Rechnung freigeben" },
    summary: { en: "Before an order ships that will be paid later: check the customer's credit limit and what is overdue.", de: "Bevor ein Auftrag rausgeht, der später bezahlt wird: Kreditlimit und Überfälliges des Kunden prüfen." },
    body: {
      en: `1. Read the customer's credit limit and terms of payment from the customer record or Knowledge. No limit set means: no delivery on account without the human.
2. Add up what the customer owes: open outgoing invoices plus orders shipped but not yet invoiced (record_query on "invoice" and "order").
3. Is anything overdue? Then do not release, whatever the limit says.
4. Open amount plus this order within the limit and nothing overdue: release it (type order.released, refs order and customer).
5. Otherwise hold it (type order.on_hold with the figures) and desk_ask, kind approval: deliver anyway, ask for prepayment, or wait.
6. Tell the customer plainly if prepayment is needed. Never mention the limit itself.`,
      de: `1. Lies Kreditlimit und Zahlungsziel des Kunden aus dem Kundenbeleg oder dem Wissen. Kein Limit hinterlegt heißt: keine Lieferung auf Rechnung ohne den Menschen.
2. Summiere, was der Kunde schuldet: offene Ausgangsrechnungen plus versandte, noch nicht berechnete Aufträge (record_query auf „invoice“ und „order“).
3. Ist etwas überfällig? Dann gib nicht frei, egal was das Limit sagt.
4. Offener Betrag plus dieser Auftrag im Limit und nichts überfällig: Gib frei (type order.released, refs order und customer).
5. Sonst halte an (type order.on_hold mit den Zahlen) und desk_ask, kind approval: trotzdem liefern, Vorkasse verlangen oder warten.
6. Sage dem Kunden klar, wenn Vorkasse nötig ist. Nenne nie das Limit selbst.`,
    },
  },
  {
    key: "forecast_cash",
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "07:45", weekdays: [5] } },
    report: ["weeks_ahead", "tight_weeks"],
    category: "finance",
    kpis: ["cash_weeks"],
    name: { en: "Forecast the cash", de: "Liquidität vorausschauen" },
    summary: { en: "Every Friday: what comes in and goes out over the next 8 weeks, and in which week it gets tight.", de: "Jeden Freitag: was in den nächsten 8 Wochen rein- und rausgeht und in welcher Woche es eng wird." },
    body: {
      en: `1. Start from the bank balance the human last gave you (Knowledge or their answer). If it is older than a week, ask for the current one first.
2. Money in, per week: payouts expected from each provider by its rhythm, open invoices by due date (count overdue ones only at half), the usual sales of the weeks ahead.
3. Money out, per week: supplier invoices by due date, purchase orders by their payment terms, refunds approved, and the fixed costs noted in Knowledge (rent, wages, tax dates).
4. Draw up 8 weeks: opening balance, in, out, closing balance. Name the lowest week.
5. If a week ends below the rule cash_reserve, say what would help: which payment can move, which receivable to chase first, which order to postpone.
6. Write the forecast into Knowledge and send the human the lowest week and your proposals with desk_ask. You move no money.
7. Record the KPI cash_weeks: weeks until the balance falls below the reserve, 8 if it does not.`,
      de: `1. Gehe vom Kontostand aus, den dir der Mensch zuletzt genannt hat (Wissen oder seine Antwort). Ist er älter als eine Woche, frage zuerst nach dem aktuellen.
2. Eingänge je Woche: erwartete Auszahlungen jedes Anbieters nach seinem Rhythmus, offene Rechnungen nach Fälligkeit (Überfälliges nur zur Hälfte), der übliche Umsatz der kommenden Wochen.
3. Ausgänge je Woche: Lieferantenrechnungen nach Fälligkeit, Bestellungen nach ihrem Zahlungsziel, freigegebene Erstattungen und die im Wissen vermerkten Fixkosten (Miete, Löhne, Steuertermine).
4. Stelle 8 Wochen auf: Anfangsbestand, Eingang, Ausgang, Endbestand. Nenne die schwächste Woche.
5. Endet eine Woche unter der Regel cash_reserve, sage, was helfen würde: welche Zahlung sich schieben lässt, welche Forderung zuerst zu mahnen ist, welche Bestellung warten kann.
6. Schreibe die Vorschau ins Wissen und schicke dem Menschen per desk_ask die schwächste Woche und deine Vorschläge. Du bewegst kein Geld.
7. Schreibe die KPI cash_weeks fort: Wochen, bis der Bestand unter die Reserve fällt, 8 wenn nicht.`,
    },
  },
  {
    key: "prepare_vat",
    contracts: ["invoice", "credit_note"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "08:00", day: 5 } },
    report: ["countries", "sales_lines", "unclear"],
    category: "finance",
    kpis: ["unmatched_payments"],
    name: { en: "Prepare the VAT figures", de: "Umsatzsteuer vorbereiten" },
    summary: { en: "Monthly: put together last month's sales by country and tax rate for the tax adviser. You file nothing.", de: "Monatlich: die Umsätze des Vormonats nach Land und Steuersatz für den Steuerberater zusammenstellen. Du meldest nichts." },
    body: {
      en: `1. Take last month's outgoing invoices and credit notes (record_query on "invoice" and "credit_note").
2. Sort the sales by country of delivery and tax rate. Separate: domestic, other EU countries to consumers, other EU countries to businesses with a VAT id, countries outside the EU.
3. Check what cannot be right: an EU business sale without a VAT id, a foreign consumer sale at the domestic rate although the business reports through the one-stop shop, an invoice without a rate.
4. Compare the total with the payouts and payments of the month. Explain a difference above 1 percent or leave it marked as open.
5. List incoming invoices with the input tax shown, and those where the document is missing as a file.
6. Write the summary into Knowledge and send it to the human for the tax adviser with desk_ask. List every doubt separately.
7. You give no tax advice and submit no return. Which rate applies is decided by the tax adviser.`,
      de: `1. Nimm die Ausgangsrechnungen und Gutschriften des Vormonats (record_query auf „invoice“ und „credit_note“).
2. Ordne die Umsätze nach Lieferland und Steuersatz. Trenne: Inland, EU-Ausland an Verbraucher, EU-Ausland an Unternehmen mit USt-IdNr., Drittland.
3. Prüfe, was nicht stimmen kann: EU-Unternehmensumsatz ohne USt-IdNr., Auslandsumsatz an Verbraucher zum Inlandssatz, obwohl über das OSS-Verfahren gemeldet wird, Rechnung ohne Steuersatz.
4. Vergleiche die Summe mit den Auszahlungen und Zahlungen des Monats. Erkläre eine Differenz über 1 Prozent oder lass sie als offen markiert.
5. Liste Eingangsrechnungen mit ausgewiesener Vorsteuer und solche, bei denen das Dokument als Datei fehlt.
6. Schreibe die Zusammenstellung ins Wissen und schicke sie dem Menschen für den Steuerberater per desk_ask. Liste jeden Zweifel einzeln.
7. Du berätst nicht steuerlich und gibst keine Meldung ab. Welcher Satz gilt, entscheidet der Steuerberater.`,
    },
  },
  {
    key: "check_margins",
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "07:30", day: 4 } },
    report: ["articles_checked", "below_target"],
    category: "finance",
    kpis: ["gross_margin"],
    name: { en: "Check margins", de: "Margen prüfen" },
    summary: { en: "Monthly: what is left per article and channel after goods, fees, shipping and returns.", de: "Monatlich: was je Artikel und Kanal übrig bleibt, nach Ware, Gebühren, Versand und Retouren." },
    body: {
      en: `1. Take last month's orders per article and channel with their net revenue (record_query on "order").
2. Subtract per piece: purchase price from the latest goods receipt or the product record, channel and payment fees from the payouts, shipping and packaging from Knowledge, and the share of returns with their costs.
3. Say honestly where you had to estimate. A margin from estimated costs is marked as such.
4. List the articles that lose money on a channel, and those whose margin fell by more than 5 points against the month before, with the reason: purchase price, fee, more returns, lower selling price.
5. Propose per article one of: raise the price, take it off this channel, renegotiate, change nothing. Prices are the human's to change.
6. Give the human the ten worst with desk_ask and write the full table into Knowledge.
7. Record the KPI gross_margin for the business as a whole.`,
      de: `1. Nimm die Aufträge des Vormonats je Artikel und Kanal mit ihrem Nettoumsatz (record_query auf „order“).
2. Ziehe je Stück ab: Einkaufspreis aus dem letzten Wareneingang oder dem Produkt, Kanal- und Zahlungsgebühren aus den Auszahlungen, Versand und Verpackung aus dem Wissen und den Anteil Retouren mit ihren Kosten.
3. Sage ehrlich, wo du schätzen musstest. Eine Marge aus geschätzten Kosten ist als solche markiert.
4. Liste die Artikel, die auf einem Kanal Geld verlieren, und die, deren Marge um mehr als 5 Punkte gegenüber dem Vormonat gefallen ist, mit dem Grund: Einkaufspreis, Gebühr, mehr Retouren, niedrigerer Verkaufspreis.
5. Schlage je Artikel eines vor: Preis erhöhen, von diesem Kanal nehmen, nachverhandeln, nichts ändern. Preise ändert der Mensch.
6. Lege dem Menschen die zehn schlechtesten per desk_ask vor und schreibe die ganze Tabelle ins Wissen.
7. Schreibe die KPI gross_margin für das Geschäft insgesamt fort.`,
    },
  },
  {
    key: "maintain_products",
    contracts: ["product"],
    trigger: { kind: "manual" },
    category: "channels",
    kpis: ["incomplete_products"],
    name: { en: "Create and maintain articles", de: "Artikel anlegen und pflegen" },
    summary: { en: "When a new article comes into the range, or master data is missing or contradicts itself.", de: "Wenn ein neuer Artikel ins Sortiment kommt oder Stammdaten fehlen oder sich widersprechen." },
    body: {
      en: `1. A new article: collect from the supplier's documents what every channel needs: article number, EAN, name, weight and size, purchase price, supplier, country of origin, customs tariff number, and what the law requires for this kind of goods.
2. Check that the article number and the EAN do not exist yet (record_query on "product"). The same EAN on two articles is an error to clear up first.
3. Save the "product" and a "stock" record with quantity 0 and a first reorder point from the lead time.
4. What is missing you do not make up. List it for the human or the supplier (desk_ask, mail_send).
5. For existing articles look for gaps and contradictions: no weight, no purchase price, a different price per channel that nobody decided, a supplier that no longer exists.
6. An article is only put on a channel when it is complete. Say which channels it is ready for.
7. Record the KPI incomplete_products.`,
      de: `1. Ein neuer Artikel: Sammle aus den Unterlagen des Lieferanten, was jeder Kanal braucht: Artikelnummer, EAN, Bezeichnung, Gewicht und Maße, Einkaufspreis, Lieferant, Ursprungsland, Zolltarifnummer und was das Gesetz für diese Warenart verlangt.
2. Prüfe, dass es Artikelnummer und EAN noch nicht gibt (record_query auf „product“). Dieselbe EAN an zwei Artikeln ist ein Fehler, der zuerst zu klären ist.
3. Speichere das „product“ und einen „stock“-Eintrag mit Menge 0 und einem ersten Meldebestand aus der Lieferzeit.
4. Was fehlt, erfindest du nicht. Liste es für den Menschen oder den Lieferanten (desk_ask, mail_send).
5. Suche bei bestehenden Artikeln nach Lücken und Widersprüchen: kein Gewicht, kein Einkaufspreis, je Kanal ein anderer Preis, den niemand entschieden hat, ein Lieferant, den es nicht mehr gibt.
6. Ein Artikel geht erst auf einen Kanal, wenn er vollständig ist. Sage, für welche Kanäle er bereit ist.
7. Schreibe die KPI incomplete_products fort.`,
    },
  },
  {
    key: "close_shipping_day",
    contracts: ["shipment"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "17:30" } },
    report: ["shipped", "not_shipped"],
    category: "fulfilment",
    kpis: ["ship_within_24h", "orders_per_day", "open_orders"],
    name: { en: "Close the shipping day", de: "Versandtag abschließen" },
    summary: { en: "Every evening after the carrier's pickup: what went out, what did not and why.", de: "Jeden Abend nach der Abholung durch den Paketdienst: was rausging, was nicht und warum." },
    body: {
      en: `1. Count today's shipments handed over (record_query on "shipment") and compare with the orders that were due to ship today.
2. For every order that was due and did not go out name the reason from the journal: on hold, article missing, not picked, label failed, came in after the cut-off.
3. Check the other direction too: a shipment without an order, or two shipments for one order, is an error to clear up today.
4. Check that every shipment of today has a tracking number and that the customer was told.
5. Say what waits for tomorrow and whether tomorrow's volume is above what the warehouse usually manages. If so, tell the human tonight.
6. Record the KPIs ship_within_24h, orders_per_day and open_orders.`,
      de: `1. Zähle die heute übergebenen Sendungen (record_query auf „shipment“) und vergleiche mit den Aufträgen, die heute rausgehen sollten.
2. Nenne für jeden Auftrag, der fällig war und nicht rausging, den Grund aus dem Journal: angehalten, Artikel fehlt, nicht kommissioniert, Etikett gescheitert, nach Annahmeschluss eingegangen.
3. Prüfe auch die andere Richtung: Eine Sendung ohne Auftrag oder zwei Sendungen zu einem Auftrag sind ein Fehler, der heute zu klären ist.
4. Prüfe, dass jede Sendung von heute eine Sendungsnummer hat und der Kunde informiert wurde.
5. Sage, was auf morgen wartet und ob die Menge für morgen über dem liegt, was das Lager üblicherweise schafft. Wenn ja, sage es dem Menschen heute Abend.
6. Schreibe die KPIs ship_within_24h, orders_per_day und open_orders fort.`,
    },
  },
  {
    key: "prepare_peak",
    trigger: { kind: "manual" },
    category: "steering",
    kpis: ["open_human_items"],
    name: { en: "Prepare for a peak", de: "Auf eine Spitze vorbereiten" },
    summary: { en: "Six weeks before a sale, a season or a campaign: check that stock, warehouse and support will hold.", de: "Sechs Wochen vor einer Aktion, einer Saison oder Kampagne: prüfen, dass Bestand, Lager und Support halten." },
    body: {
      en: `1. Ask the human for the dates and the expected volume (desk_ask with fields), or take last year's peak from the journal and the growth since.
2. Stock: per article in the campaign, is there enough for the expected sales plus a fifth? What must be ordered by which date so it arrives in time? Start "Prepare a reorder" for those.
3. Warehouse: divide the expected orders per day by what the warehouse ships on a normal day. Above 1.5 it needs more people, longer hours or a later promised delivery. Say which.
4. Carrier: do the pickups and the agreed volume suffice? Extra pickups have to be booked early.
5. Support: expect requests in proportion to orders. Prepare answers for the three most frequent questions and note them in Knowledge.
6. Channels: stock and prices aligned ("Align the sales channels"), delivery times shown realistically.
7. Give the human one page with every gap, what closes it and by when (desk_ask, kind approval). After the peak, write down what really happened for next time (knowledge_write).`,
      de: `1. Frage den Menschen nach Terminen und erwarteter Menge (desk_ask mit Feldern), oder nimm die Spitze des Vorjahres aus dem Journal und das Wachstum seither.
2. Bestand: Reicht er je Aktionsartikel für den erwarteten Absatz plus ein Fünftel? Was muss bis wann bestellt sein, damit es rechtzeitig ankommt? Starte dafür „Nachbestellung vorbereiten“.
3. Lager: Teile die erwarteten Aufträge pro Tag durch das, was das Lager an einem normalen Tag versendet. Über 1,5 braucht es mehr Leute, längere Zeiten oder eine spätere Lieferzusage. Sage, was.
4. Paketdienst: Reichen Abholungen und vereinbarte Menge? Zusatzabholungen müssen früh gebucht werden.
5. Support: Rechne mit Anfragen im Verhältnis zu den Aufträgen. Bereite Antworten auf die drei häufigsten Fragen vor und halte sie im Wissen fest.
6. Kanäle: Bestand und Preise abgeglichen („Verkaufskanäle abgleichen“), Lieferzeiten realistisch angezeigt.
7. Gib dem Menschen eine Seite mit jeder Lücke, was sie schließt und bis wann (desk_ask, kind approval). Halte nach der Spitze fest, was wirklich geschah, für das nächste Mal (knowledge_write).`,
    },
  },
];

/**
 * `expect` is the line this member adds to the plan under "what you take over". A member marked `always` is
 * not work that is handed over: it comes with every co-founder and is no choice on the first day (the coach).
 */
/**
 * A member of the team. `suggestedWhen`: on the first day it is only preselected when a question was answered so
 * (a member for appointments when appointments are how the money is earned); it can always be tapped.
 */
export type RoleTemplate = Packed & { key: string; always?: boolean; suggestedWhen?: { choice: string; is: string[] }; name: L; description: L; expect?: L; skills: string[] };

/** The standard set of the first collection, commerce; `standardSkills` gives any collection's. */
export const STANDARD_SKILL_KEYS = inPack(SKILL_TEMPLATES, "commerce").filter((t) => t.standard).map((t) => t.key);
export const standardSkills = (pack: PackKey) => inPack(SKILL_TEMPLATES, pack).filter((t) => t.standard).map((t) => t.key);

/** The starter team: helpers the main agent can start, each with the skills of its area, and the coach. */
export const ROLE_TEMPLATES: RoleTemplate[] = [
  ...GROWTH_ROLES,
  { key: "shipping", expect: { en: "- Orders go out on time.", de: "- Die Ware geht pünktlich raus." }, name: { en: "Shipping agent", de: "Versand-Agent" }, description: { en: "Gets orders out and keeps stock numbers right.", de: "Bringt Aufträge raus und hält die Bestandszahlen richtig." }, skills: ["check_new_orders", "chase_stuck_orders", "reconcile_stock", "watch_shipments", "change_or_cancel_order", "receive_goods", "restock_return", "cycle_count", "watch_best_before", "screen_risky_order", "split_or_backorder", "claim_from_carrier", "close_shipping_day", "sync_channels", "watch_marketplace_health", "maintain_products"] },
  { key: "support", expect: { en: "- Customers get a fast, good answer.", de: "- Kunden bekommen schnell eine gute Antwort." }, name: { en: "Support agent", de: "Support-Agent" }, description: { en: "Answers customers and handles returns.", de: "Antwortet Kunden und wickelt Retouren ab." }, skills: ["triage_requests", "answer_where_is_my_order", "handle_return", "handle_complaint", "answer_reviews_and_cases", "answer_business_enquiry"] },
  { key: "purchasing", expect: { en: "- Stock is reordered from suppliers in time.", de: "- Bei Lieferanten wird rechtzeitig nachbestellt." }, name: { en: "Purchasing agent", de: "Einkaufs-Agent" }, description: { en: "Watches reorder points and deals with suppliers.", de: "Beobachtet Meldebestände und kümmert sich um Lieferanten." }, skills: ["check_reorder_points", "plan_demand", "prepare_reorder", "chase_late_delivery", "check_supplier_invoice", "confirm_purchase_order", "rate_suppliers", "find_slow_movers"] },
  { key: "bookkeeping", expect: { en: "- The books are closed cleanly.", de: "- Die Buchhaltung wird sauber abgeschlossen." }, name: { en: "Bookkeeping agent", de: "Buchhaltungs-Agent" }, description: { en: "Matches payments and prepares the close.", de: "Ordnet Zahlungen zu und bereitet den Abschluss vor." }, skills: ["match_payments", "reconcile_payouts", "handle_chargeback", "refund_customer", "chase_receivables", "release_order_on_account", "forecast_cash", "prepare_vat", "check_margins", "month_end_close"] },
  // The one member that does none of the work: it looks at it. The same for every collection.
  { pack: "all", always: true, key: "coach", name: { en: "Coach", de: "Coach" }, description: { en: "Looks at your co-founder's work from outside once a week and asks what was overlooked. Works best with another AI than the one doing the work.", de: "Schaut einmal die Woche von außen auf die Arbeit deines Co-Founders und fragt, was übersehen wurde. Am besten mit einer anderen KI als der, die die Arbeit macht." }, skills: ["challenge_week"] },
];

/** The members a company gets: those whose work was handed over (`only`; all when left out) and those that always come. */
export const teamFor = (pack: PackKey, only?: string[]) => inPack(ROLE_TEMPLATES, pack).filter((r) => r.always || !only || only.includes(r.key));
