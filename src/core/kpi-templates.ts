/** The KPI library: what an operations lead in commerce typically steers by. */
import type { Locale } from "@/i18n/locales";

import { GROWTH_KPIS } from "./pack-growth";
import { inPack, type Packed, type PackKey } from "./packs";

/** Every area of every collection; which of them a company sees comes from its collection (`PACK[...].areas`). */
export const KPI_CATEGORIES = ["fulfilment", "inventory", "customers", "purchasing", "finance", "channels", "content", "community", "visibility", "numbers", "steering"] as const;
export type KpiCategory = (typeof KPI_CATEGORIES)[number];

export type KpiTemplate = Packed & { key: string; category: KpiCategory; unit: string; direction: "up" | "down"; standard?: boolean; name: Record<Locale, string> };

export const KPI_TEMPLATES: KpiTemplate[] = [
  ...GROWTH_KPIS,
  { key: "open_orders", category: "fulfilment", unit: "", direction: "down", standard: true, name: { en: "Open orders", de: "Offene Aufträge" } },
  { key: "orders_per_day", category: "fulfilment", unit: "", direction: "up", name: { en: "Orders per day", de: "Aufträge pro Tag" } },
  { key: "ship_within_24h", category: "fulfilment", unit: "%", direction: "up", standard: true, name: { en: "Shipped within 24 h", de: "Versand innerhalb 24 h" } },
  { key: "shipped_as_promised", category: "fulfilment", unit: "%", direction: "up", name: { en: "Shipped on time, against our own promise", de: "Pünktlich versandt, gemessen am eigenen Versprechen" } },
  { key: "backlog_older_48h", category: "fulfilment", unit: "", direction: "down", standard: true, name: { en: "Orders open longer than 48 h", de: "Aufträge länger als 48 h offen" } },
  { key: "order_cycle_hours", category: "fulfilment", unit: "h", direction: "down", name: { en: "Order to shipment time", de: "Zeit von Auftrag bis Versand" } },
  { key: "on_time_delivery", category: "fulfilment", unit: "%", direction: "up", name: { en: "Delivered on time", de: "Pünktlich zugestellt" } },
  { key: "pick_error_rate", category: "fulfilment", unit: "%", direction: "down", name: { en: "Picking error rate", de: "Fehlerquote Kommissionierung" } },
  { key: "out_of_stock_skus", category: "inventory", unit: "", direction: "down", standard: true, name: { en: "Items out of stock", de: "Artikel ohne Bestand" } },
  { key: "days_of_inventory", category: "inventory", unit: "d", direction: "up", standard: true, name: { en: "Days of inventory", de: "Lagerreichweite" } },
  { key: "stock_value", category: "inventory", unit: "€", direction: "down", name: { en: "Stock value", de: "Lagerwert" } },
  { key: "inventory_accuracy", category: "inventory", unit: "%", direction: "up", name: { en: "Inventory accuracy", de: "Bestandsgenauigkeit" } },
  { key: "support_response_hours", category: "customers", unit: "h", direction: "down", standard: true, name: { en: "Support response time", de: "Antwortzeit Support" } },
  { key: "open_tickets", category: "customers", unit: "", direction: "down", name: { en: "Open support requests", de: "Offene Support-Anfragen" } },
  { key: "return_rate", category: "customers", unit: "%", direction: "down", standard: true, name: { en: "Return rate", de: "Retourenquote" } },
  { key: "open_purchase_orders", category: "purchasing", unit: "", direction: "down", name: { en: "Open purchase orders", de: "Offene Bestellungen" } },
  { key: "supplier_on_time", category: "purchasing", unit: "%", direction: "up", name: { en: "Supplier deliveries on time", de: "Pünktliche Lieferantenlieferungen" } },
  { key: "revenue_per_day", category: "finance", unit: "€", direction: "up", name: { en: "Revenue per day", de: "Umsatz pro Tag" } },
  { key: "gross_margin", category: "finance", unit: "%", direction: "up", name: { en: "Gross margin", de: "Rohmarge" } },
  { key: "cost_per_order", category: "finance", unit: "€", direction: "down", name: { en: "Cost per order: shipping, returns and requests", de: "Kosten je Auftrag: Versand, Retouren und Anfragen" } },
  { key: "unmatched_payments", category: "finance", unit: "", direction: "down", standard: true, name: { en: "Unmatched payments", de: "Nicht zugeordnete Zahlungen" } },
  { pack: "all", key: "overdue_receivables", category: "finance", unit: "€", direction: "down", name: { en: "Overdue receivables", de: "Überfällige Forderungen" } },
  { key: "undelivered_shipments", category: "fulfilment", unit: "", direction: "down", name: { en: "Shipments stuck or undelivered", de: "Sendungen ohne Zustellung" } },
  { key: "goods_receipt_discrepancies", category: "inventory", unit: "", direction: "down", name: { en: "Goods receipts with discrepancies", de: "Wareneingänge mit Abweichung" } },
  { key: "open_claims", category: "customers", unit: "", direction: "down", name: { en: "Open complaints", de: "Offene Reklamationen" } },
  { key: "refund_days", category: "customers", unit: "d", direction: "down", name: { en: "Days until refund", de: "Tage bis zur Erstattung" } },
  { key: "supplier_invoice_discrepancies", category: "purchasing", unit: "", direction: "down", name: { en: "Supplier invoices with discrepancies", de: "Eingangsrechnungen mit Abweichung" } },
  { key: "payout_differences", category: "finance", unit: "€", direction: "down", name: { en: "Unexplained payout differences", de: "Ungeklärte Auszahlungsdifferenzen" } },
  { key: "chargebacks", category: "finance", unit: "", direction: "down", name: { en: "Open chargebacks", de: "Offene Rückbuchungen" } },
  { key: "oversells", category: "channels", unit: "", direction: "down", name: { en: "Oversold orders", de: "Überverkaufte Aufträge" } },
  { key: "marketplace_defect_rate", category: "channels", unit: "%", direction: "down", name: { en: "Marketplace defect rate", de: "Mängelquote Marktplatz" } },
  { pack: "all", key: "open_human_items", category: "steering", unit: "", direction: "down", name: { en: "Questions waiting for you", de: "Offene Rückfragen an dich" } },
  { key: "slow_mover_value", category: "inventory", unit: "€", direction: "down", name: { en: "Money tied up in slow movers", de: "Gebundenes Geld in Ladenhütern" } },
  { key: "expiring_stock_value", category: "inventory", unit: "€", direction: "down", name: { en: "Stock about to expire", de: "Bald ablaufender Bestand" } },
  { key: "open_quotes", category: "customers", unit: "", direction: "down", name: { en: "Open quotes", de: "Offene Angebote" } },
  { key: "cash_weeks", category: "finance", unit: "wk", direction: "up", name: { en: "Weeks of cash above the reserve", de: "Wochen Liquidität über der Reserve" } },
  { key: "average_rating", category: "channels", unit: "★", direction: "up", name: { en: "Average rating", de: "Durchschnittliche Bewertung" } },
  { key: "incomplete_products", category: "channels", unit: "", direction: "down", name: { en: "Articles with incomplete data", de: "Artikel mit unvollständigen Daten" } },
];

/** The standard KPIs of the first collection, commerce; `standardKpis` gives any collection's. */
export const STANDARD_KPI_KEYS = inPack(KPI_TEMPLATES, "commerce").filter((t) => t.standard).map((t) => t.key);
export const standardKpis = (pack: PackKey) => inPack(KPI_TEMPLATES, pack).filter((t) => t.standard).map((t) => t.key);
