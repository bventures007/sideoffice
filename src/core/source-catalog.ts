/**
 * The systems a commerce business in Europe typically gets its data from, and how each one can deliver.
 * This is guidance, not connectors: the platform holds no provider code. `webhook` systems can call an address
 * by themselves, so their steps say where to enter it. `agent` systems cannot; for those the connected agent
 * fetches with its own connector and puts the data in with `incoming_add` under the same source name.
 * Menu names follow the providers' own interfaces and change with them; keep the steps short and checkable.
 */
import type { Locale } from "@/i18n/locales";
import { GROWTH_SOURCES } from "./pack-growth";
import type { Packed } from "./packs";

type L = Record<Locale, string>;
export const SOURCE_GROUPS = ["shop", "marketplace", "payment", "shipping", "erp", "accounting", "social", "store", "community", "analytics", "other"] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number];
/** One step of setting a sender up. The step with `address` is the one the source's address belongs to. */
export type SourceStep = { text: L; address?: boolean };
export type SourceProvider = Packed & { key: string; name: string; group: SourceGroup; way: "webhook" | "agent"; steps?: SourceStep[]; note?: L; fetches?: L };

const fetch = {
  marketplace: { en: "orders, returns, payout reports and the account's seller figures", de: "Bestellungen, Retouren, Auszahlungsberichte und die Verkäuferkennzahlen des Kontos" },
  payment: { en: "payments, payouts, refunds and disputes", de: "Zahlungen, Auszahlungen, Erstattungen und Streitfälle" },
  shipping: { en: "the status of every shipment", de: "den Status jeder Sendung" },
  erp: { en: "orders, stock levels, articles and deliveries", de: "Aufträge, Bestände, Artikel und Lieferungen" },
  accounting: { en: "invoices, payments and open items", de: "Rechnungen, Zahlungen und offene Posten" },
};

export const SOURCE_PROVIDERS: SourceProvider[] = [
  ...GROWTH_SOURCES,
  {
    key: "shopify", name: "Shopify", group: "shop", way: "webhook",
    steps: [
      { text: { en: "In Shopify open Settings → Notifications → Webhooks.", de: "Öffne in Shopify: Einstellungen → Benachrichtigungen → Webhooks." } },
      { text: { en: "Click “Create webhook”, choose the format JSON and paste this address:", de: "Klicke auf „Webhook erstellen“, wähle das Format JSON und füge diese Adresse ein:" }, address: true },
      { text: { en: "Create one webhook per event: order creation, order update, order cancellation, refund create, fulfillment creation.", de: "Lege je Ereignis einen Webhook an: Bestellung erstellt, Bestellung aktualisiert, Bestellung storniert, Rückerstattung erstellt, Fulfillment erstellt." } },
    ],
  },
  {
    key: "woocommerce", name: "WooCommerce", group: "shop", way: "webhook",
    steps: [
      { text: { en: "In WordPress open WooCommerce → Settings → Advanced → Webhooks and click “Add webhook”.", de: "Öffne in WordPress: WooCommerce → Einstellungen → Erweitert → Webhooks und klicke auf „Webhook hinzufügen“." } },
      { text: { en: "Set the status to active, choose a topic such as “Order created”, and paste this address as the delivery URL:", de: "Setze den Status auf Aktiv, wähle ein Thema wie „Bestellung erstellt“ und füge als Auslieferungs-URL diese Adresse ein:" }, address: true },
      { text: { en: "Create one webhook per topic: order created, order updated, product updated.", de: "Lege je Thema einen Webhook an: Bestellung erstellt, Bestellung aktualisiert, Produkt aktualisiert." } },
    ],
  },
  {
    key: "shopware", name: "Shopware", group: "shop", way: "webhook",
    steps: [
      { text: { en: "In the Shopware administration open Settings → Flow Builder and create a flow, for example with the trigger “Order placed”.", de: "Öffne in der Shopware-Administration: Einstellungen → Flow Builder und lege einen Flow an, zum Beispiel mit dem Auslöser „Bestellung eingegangen“." } },
      { text: { en: "Add the action “Call webhook”, method POST, with this address:", de: "Füge die Aktion „Webhook aufrufen“ hinzu, Methode POST, mit dieser Adresse:" }, address: true },
      { text: { en: "Add further flows for cancellations, payment status and shipping status as you need them.", de: "Lege weitere Flows für Stornierungen, Zahlungsstatus und Versandstatus an, soweit du sie brauchst." } },
    ],
    note: { en: "The webhook action is part of the plans Evolve and Beyond. On Rise or the Community Edition, use an extension from the Shopware Store or let your co-founder fetch the data.", de: "Die Webhook-Aktion gehört zu den Tarifen Evolve und Beyond. Im Tarif Rise oder in der Community Edition: eine Erweiterung aus dem Shopware Store nutzen oder den Co-Founder abholen lassen." },
  },
  { key: "amazon", name: "Amazon", group: "marketplace", way: "agent", fetches: fetch.marketplace },
  { key: "ebay", name: "eBay", group: "marketplace", way: "agent", fetches: fetch.marketplace },
  { key: "otto", name: "OTTO Market", group: "marketplace", way: "agent", fetches: fetch.marketplace },
  { key: "kaufland", name: "Kaufland", group: "marketplace", way: "agent", fetches: fetch.marketplace },
  { key: "zalando", name: "Zalando", group: "marketplace", way: "agent", fetches: fetch.marketplace },
  {
    pack: "all", key: "stripe", name: "Stripe", group: "payment", way: "webhook",
    steps: [
      { text: { en: "In the Stripe dashboard open Developers → Webhooks and add an endpoint.", de: "Öffne im Stripe-Dashboard: Entwickler → Webhooks und füge einen Endpoint hinzu." } },
      { text: { en: "Paste this address as the endpoint URL:", de: "Füge als Endpoint-URL diese Adresse ein:" }, address: true },
      { text: { en: "Select the events payment_intent.succeeded, charge.refunded, charge.dispute.created and payout.paid.", de: "Wähle die Ereignisse payment_intent.succeeded, charge.refunded, charge.dispute.created und payout.paid." } },
    ],
  },
  {
    pack: "all", key: "paypal", name: "PayPal", group: "payment", way: "webhook",
    steps: [
      { text: { en: "Open developer.paypal.com → Apps & Credentials, switch to Live and open your app (create one if there is none).", de: "Öffne developer.paypal.com → Apps & Credentials, wechsle auf Live und öffne deine App (lege eine an, falls es keine gibt)." } },
      { text: { en: "Under “Webhooks” click “Add Webhook” and paste this address:", de: "Klicke unter „Webhooks“ auf „Add Webhook“ und füge diese Adresse ein:" }, address: true },
      { text: { en: "Select the events for completed and refunded payment captures and for customer disputes.", de: "Wähle die Ereignisse für abgeschlossene und erstattete Zahlungen (Payment capture) und für Kundenkonflikte (Customer dispute)." } },
    ],
  },
  { key: "mollie", name: "Mollie", group: "payment", way: "agent", fetches: fetch.payment },
  { key: "klarna", name: "Klarna", group: "payment", way: "agent", fetches: fetch.payment },
  {
    key: "sendcloud", name: "Sendcloud", group: "shipping", way: "webhook",
    steps: [
      { text: { en: "In Sendcloud open Settings → Integrations and click “Configure” on your integration.", de: "Öffne in Sendcloud: Einstellungen → Integrationen und klicke bei deiner Integration auf „Konfigurieren“." } },
      { text: { en: "Tick “Webhook feedback enabled” and enter this address as the webhook URL:", de: "Aktiviere „Webhook-Feedback“ und trage als Webhook-URL diese Adresse ein:" }, address: true },
      { text: { en: "Save. From then on Sendcloud reports every change of a parcel's status.", de: "Speichere. Ab dann meldet Sendcloud jede Statusänderung eines Pakets." } },
    ],
  },
  { key: "dhl", name: "DHL", group: "shipping", way: "agent", fetches: fetch.shipping },
  { key: "dpd", name: "DPD", group: "shipping", way: "agent", fetches: fetch.shipping },
  { key: "gls", name: "GLS", group: "shipping", way: "agent", fetches: fetch.shipping },
  {
    key: "xentral", name: "Xentral", group: "erp", way: "webhook",
    steps: [
      { text: { en: "In Xentral create a webhook. You need administrator rights for this.", de: "Lege in Xentral einen Webhook an. Dafür brauchst du Administratorrechte." } },
      { text: { en: "Enter this address as the target:", de: "Trage als Ziel diese Adresse ein:" }, address: true },
      { text: { en: "Select the events you want delivered, for example new sales orders, deliveries and invoices. One webhook can carry several events.", de: "Wähle die Ereignisse, die geliefert werden sollen, zum Beispiel neue Aufträge, Lieferscheine und Rechnungen. Ein Webhook kann mehrere Ereignisse tragen." } },
    ],
    note: { en: "Where the menu item is depends on your Xentral version; the Xentral help describes it under “Creating webhooks”.", de: "Wo der Menüpunkt liegt, hängt von deiner Xentral-Version ab; die Xentral-Hilfe beschreibt es unter „Webhooks erstellen“." },
  },
  {
    key: "jtl", name: "JTL-Wawi", group: "erp", way: "webhook",
    steps: [
      { text: { en: "In JTL-Wawi open the workflows and create one for the event you want, for example an order being created or a shipment going out.", de: "Öffne in JTL-Wawi die Workflows und lege einen für das gewünschte Ereignis an, zum Beispiel wenn ein Auftrag erstellt wird oder eine Sendung rausgeht." } },
      { text: { en: "Add the action “Web-Request”, method POST, with this address:", de: "Füge die Aktion „Web-Request“ hinzu, Methode POST, mit dieser Adresse:" }, address: true },
      { text: { en: "In the request's body put together, as JSON, the fields that should come along (order number, customer, positions).", de: "Stelle im Inhalt des Requests als JSON die Felder zusammen, die mitkommen sollen (Auftragsnummer, Kunde, Positionen)." } },
    ],
  },
  { key: "billbee", name: "Billbee", group: "erp", way: "agent", fetches: fetch.erp },
  { key: "plentymarkets", name: "plentymarkets", group: "erp", way: "agent", fetches: fetch.erp },
  { key: "weclapp", name: "weclapp", group: "erp", way: "agent", fetches: fetch.erp },
  { key: "lexware", name: "Lexware Office", group: "accounting", way: "agent", fetches: fetch.accounting },
  { key: "sevdesk", name: "sevDesk", group: "accounting", way: "agent", fetches: fetch.accounting },
  { key: "datev", name: "DATEV", group: "accounting", way: "agent", fetches: fetch.accounting },
  {
    pack: "all", key: "zapier", name: "Zapier", group: "other", way: "webhook",
    steps: [
      { text: { en: "In Zapier create a Zap with the trigger of your choice.", de: "Lege in Zapier einen Zap mit dem Auslöser deiner Wahl an." } },
      { text: { en: "As the action choose “Webhooks by Zapier” → “POST”, payload type “json”, with this address:", de: "Wähle als Aktion „Webhooks by Zapier“ → „POST“, Payload Type „json“, mit dieser Adresse:" }, address: true },
    ],
  },
  {
    pack: "all", key: "make", name: "Make", group: "other", way: "webhook",
    steps: [
      { text: { en: "In your scenario add the module “HTTP” → “Make a request”.", de: "Füge in deinem Szenario das Modul „HTTP“ → „Make a request“ hinzu." } },
      { text: { en: "Method POST, body type raw with content type JSON, with this address:", de: "Methode POST, Body type Raw mit Content type JSON, mit dieser Adresse:" }, address: true },
    ],
  },
  {
    pack: "all", key: "n8n", name: "n8n", group: "other", way: "webhook",
    steps: [
      { text: { en: "In your workflow add an “HTTP Request” node.", de: "Füge in deinem Workflow einen Knoten „HTTP Request“ hinzu." } },
      { text: { en: "Method POST, send the body as JSON, with this address:", de: "Methode POST, Body als JSON senden, mit dieser Adresse:" }, address: true },
    ],
  },
];

/** A system of your own, or one not in the list: whoever can send an HTTP request can deliver. */
export const CUSTOM_STEPS: SourceStep[] = [
  { text: { en: "Have the system send an HTTP POST with a JSON body to this address, whenever something happens:", de: "Lass das System bei jedem Ereignis einen HTTP POST mit JSON-Inhalt an diese Adresse senden:" }, address: true },
  { text: { en: "Any shape is fine. It is kept unchanged and your co-founder reads it against your contracts.", de: "Die Form ist egal. Sie wird unverändert aufbewahrt, und dein Co-Founder liest sie gegen deine Datenarten." } },
];

export const sourceProvider = (key: string | null | undefined) => SOURCE_PROVIDERS.find((p) => p.key === key);
