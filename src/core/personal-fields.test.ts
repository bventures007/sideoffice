import { expect, test } from "vitest";
import { CONTRACT_TEMPLATES } from "./contract-templates";
import { looksPersonal, secretsInTable, unmarkedPersonal } from "./personal-fields";

test("a person's identifiers are recognised by name and format, a business's words are not", () => {
  for (const n of ["email", "tenantEmail", "e_mail", "phone", "mobilePhone", "whatsapp", "fax", "firstName", "last_name", "fullName", "birthday", "dateOfBirth", "iban"]) expect(looksPersonal(n), n).toBe(true);
  for (const n of ["mailbox", "name", "trade", "owner", "telemetry", "property", "number"]) expect(looksPersonal(n), n).toBe(false);
  expect(looksPersonal("emailSent", { type: "boolean" })).toBe(false);
  expect(looksPersonal("phoneCalls", { type: "number" })).toBe(false);
  expect(looksPersonal("contactAddress", { type: "string", format: "email" })).toBe(true);
});

test("a field is declared by its own mark, by an object or list marked around it, or by identity", () => {
  const schema = {
    type: "object",
    anyOf: [{ properties: { altPhone: { type: "string" } } }],
    properties: {
      email: { type: "string" },
      phone: { type: "string", "x-personal": false },
      guest: { type: "object", "x-personal": true, properties: { email: { type: "string" } } },
      lines: { type: "array", items: { type: "object", properties: { contactEmail: { type: "string" } } } },
      company: { type: "object", properties: { firstName: { type: "string" } } },
    },
  };
  expect(unmarkedPersonal(schema).sort()).toEqual(["altPhone", "company.firstName", "email", "lines[].contactEmail"]);
  expect(unmarkedPersonal(schema, { fields: { email: "email", phone: "altPhone" } }).sort()).toEqual(["company.firstName", "lines[].contactEmail"]);
});

test("every contract of the library declares a person's data", () => {
  for (const t of CONTRACT_TEMPLATES) expect(unmarkedPersonal(t.schema, t.identity), t.name).toEqual([]);
});

test("a table's secrets are told apart from contact data", () => {
  expect(secretsInTable({ columns: ["name", "email", "phone", "website"], rows: [["Acme", "info@acme.de", "+49 30 1234567", "acme.de"]] })).toEqual({ columns: [], cells: 0 });
  expect(secretsInTable({ columns: ["Service", "Password", "API key", "Kreditkartennummer", "Ausweisnummer"], rows: [] }).columns).toEqual(["Password", "API key", "Kreditkartennummer", "Ausweisnummer"]);
  expect(secretsInTable({ columns: ["a"], rows: [["password: hunter2"], ["4111-1111-1111-1111"], ["sk-abcdefghijklmnopqrstuvwxyz"], ["Order 1234567890123"]] }).cells).toBe(3);
});
