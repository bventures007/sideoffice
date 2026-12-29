import { expect, test } from "vitest";
import { extractRefs, normalise } from "./refs";

test("keys are pulled from nested lists and plain fields, deduplicated and trimmed", () => {
  const order = { customer: { email: "Jonas@Example.com ", name: "Jonas" }, lines: [{ sku: "KF-4" }, { sku: "KF-4" }, { sku: 12 }, { sku: null }, { sku: { x: 1 } }], total: 9 };
  expect(extractRefs({ sku: ["lines[].sku"], customer: ["customer.email", "customer.missing"], total: ["total"] }, order)).toEqual([
    { kind: "sku", key: "KF-4" },
    { kind: "sku", key: "12" },
    { kind: "customer", key: "jonas@example.com" },
    { kind: "total", key: "9" },
  ]);
  expect(extractRefs({ sku: ["lines[].sku"] }, { lines: "not a list" })).toEqual([]);
  expect(extractRefs(null, order)).toEqual([]);
  expect(normalise([{ kind: "sku", key: "  " }, { kind: "sku", key: "A" }, { kind: "sku", key: "A " }])).toEqual([{ kind: "sku", key: "A" }]);
});
