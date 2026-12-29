import { expect, test } from "vitest";
import { mappingDraft, matches, translate } from "./mapping";

const shopify = {
  id: 5551, order_number: 1001, financial_status: "paid", created_at: "2026-11-24T10:00:00Z", currency: "EUR", total_price: "48.80", note: "",
  customer: { first_name: "Erika", last_name: "Muster", email: "erika@muster.de" },
  shipping_address: { address1: "Hauptstr. 1", zip: "86150", city: "Augsburg", country_code: "DE" },
  line_items: [{ sku: "KF-4", title: "Kaffeefilter", quantity: 2, price: "4.90" }, { sku: "KM-1", title: "Kaffeemühle", quantity: 1, price: "39,00" }],
};
const draft = mappingDraft.parse({
  source: "shopify-2", contract: "order", match: { has: ["order_number", "line_items"] },
  key: { concat: [{ source: true }, { text: "order_number" }], sep: ":" },
  fields: {
    source: { source: true },
    orderedAt: "created_at",
    status: { map: "financial_status", values: { paid: "open", refunded: "cancelled" }, else: "open" },
    "customer.name": { concat: ["customer.first_name", "customer.last_name"], sep: " " },
    "customer.email": "customer.email",
    shippingAddress: { concat: ["shipping_address.address1", { concat: ["shipping_address.zip", "shipping_address.city"], sep: " " }, "shipping_address.country_code"], sep: ", " },
    lines: { each: "line_items", as: { sku: "sku", title: "title", quantity: "quantity", unitPrice: { number: "price" }, currency: "$.currency" } },
    total: { number: "total_price" },
    currency: "currency",
    note: "note",
    phone: { first: ["customer.phone", "shipping_address.phone"] },
  },
});

test("a payload becomes key and object; what is missing is left out", () => {
  expect(matches(draft.match, shopify)).toBe(true);
  expect(matches(draft.match, { id: 1, refund_line_items: [] })).toBe(false);
  expect(matches({ equals: { financial_status: "paid" } }, shopify)).toBe(true);
  expect(matches({}, "text")).toBe(false);
  expect(translate(draft, shopify, "shopify-2")).toEqual({
    key: "shopify-2:1001",
    data: {
      source: "shopify-2", orderedAt: "2026-11-24T10:00:00Z", status: "open", customer: { name: "Erika Muster", email: "erika@muster.de" }, shippingAddress: "Hauptstr. 1, 86150 Augsburg, DE",
      lines: [{ sku: "KF-4", title: "Kaffeefilter", quantity: 2, unitPrice: 4.9, currency: "EUR" }, { sku: "KM-1", title: "Kaffeemühle", quantity: 1, unitPrice: 39, currency: "EUR" }],
      total: 48.8, currency: "EUR",
    },
  });
  expect(translate(draft, { ...shopify, order_number: null, financial_status: "voided", total_price: "1,234.50", customer: {} }, "s")).toMatchObject({ key: "s", data: { status: "open", total: 1234.5 } });
  expect(translate(draft, { ...shopify, customer: {} }, "s").data).not.toHaveProperty("customer");
});

test("a draft with something the language does not know is refused", () => {
  expect(mappingDraft.safeParse({ source: "x", contract: "order", key: "id", fields: { total: { js: "payload.total * 2" } } }).success).toBe(false);
  expect(mappingDraft.safeParse({ source: "x", contract: "order", key: "id", fields: { "a b": "id" } }).success).toBe(false);
});
