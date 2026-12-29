/**
 * Which fields of a contract's schema look like a person's data and are not declared either way (rule 2: a
 * person's data is never written into an entry unmarked). A field is declared when it, or an object or list it
 * sits in, carries `"x-personal"` (`true`: sealed per person; `false`: said not to be a person's, e.g. a company's
 * general address), or when it is one of the fields the contract's `identity` hands to the address book.
 *
 * What "looks like" is a rule of thumb on the field's name and format: an email, a phone number, a person's first,
 * last or full name, a birthday, a bank account. It catches the usual identifiers; a field it misses is still the
 * author's to mark. No dependencies, so the contract builder in the browser uses the same test.
 */

const WORDS = new Set(["email", "mail", "phone", "mobile", "telephone", "tel", "fax", "whatsapp", "iban", "telefon", "handy", "mobil", "telefonnummer", "handynummer", "mobilnummer"]);
const JOINED = /^(first|last|full|sur|given|family|maiden)name$|^(birthday|birthdate|dateofbirth|dob)$|^(vor|nach|familien)name$|^(geburtstag|geburtsdatum)$/;

const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").split(/[^a-z0-9]+/).filter(Boolean);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether a field of this name (and schema) looks like a person's data. */
export function looksPersonal(name: string, prop?: unknown): boolean {
  if (isObj(prop) && prop.format === "email") return true;
  // A yes or no, or a count, holds no one's identifier (emailSent, phoneCalls).
  if (isObj(prop) && ["boolean", "number", "integer"].includes(String(prop.type))) return false;
  const w = words(name);
  return w.some((x) => WORDS.has(x)) || JOINED.test(w.join(""));
}

/** The paths (`a`, `a.b`, `a[].b`) of fields that look like a person's data and are declared neither way. */
export function unmarkedPersonal(schema: unknown, identity?: { fields?: Record<string, string | undefined> } | null): string[] {
  const handed = new Set(Object.values(identity?.fields ?? {}).filter((v): v is string => typeof v === "string"));
  const out = new Set<string>();
  const walk = (node: unknown, path: string, covered: boolean) => {
    if (!isObj(node)) return;
    for (const alt of [node.anyOf, node.oneOf, node.allOf]) if (Array.isArray(alt)) for (const a of alt) walk(a, path, covered);
    if (isObj(node.items)) walk(node.items, `${path}[]`, covered || "x-personal" in node.items);
    if (!isObj(node.properties)) return;
    for (const [k, p] of Object.entries(node.properties)) {
      const here = path ? `${path}.${k}` : k;
      const marked = covered || (isObj(p) && "x-personal" in p) || (!path && handed.has(k));
      if (!marked && looksPersonal(k, p)) out.add(here);
      walk(p, here, marked);
    }
  };
  walk(schema, "", false);
  return [...out];
}

const EMAIL = /[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}/i;

/**
 * Where a table (a document's columns and rows) holds people's data: the columns whose name looks like a person's
 * (`looksPersonal`) and how many cells carry an email address. A table document is never erasable per person, so such
 * a table is kept with a notice that a list worked through is better a kind of data with its personal fields marked.
 */
export function personalInTable(t: { columns: string[]; rows: unknown[][] }): { columns: string[]; emails: number } {
  const columns = t.columns.filter((c) => looksPersonal(c));
  let emails = 0;
  for (const row of t.rows) for (const cell of row) if (typeof cell === "string" && EMAIL.test(cell)) emails++;
  return { columns, emails };
}

/** Column names that name a secret or a highly sensitive number, never a business's contact data. */
const SECRET_COLUMN = /^(password|passwort|passwd|pwd|kennwort|pin|secret|token|apikey|apitoken|accesstoken|privatekey|clientsecret|creditcard|creditcardnumber|cardnumber|kreditkarte|kreditkartennummer|kartennummer|cvv|cvc|passport|passportnumber|reisepass|reisepassnummer|ausweis|ausweisnummer|personalausweis|personalausweisnummer|idnumber|idcardnumber|ssn|socialsecuritynumber|sozialversicherungsnummer)$/;
/** A secret written into a cell: "password: …", or the shape of a well-known kind of key. */
const SECRET_CELL = /\b(pass(wor[dt])?|pwd|kennwort|secret|token|api[_ -]?key)\s*[:=]|\b(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|xox[abposr]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

/** Whether a run of 13 to 19 digits (spaces and dashes allowed between) passes the card check (Luhn). */
function cardNumberIn(s: string): boolean {
  for (const m of s.matchAll(/\b\d(?:[ -]?\d){12,18}\b/g)) {
    const d = m[0].replace(/\D/g, "");
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2 === 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
      sum += n;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

/**
 * Where a table holds secrets or highly sensitive numbers: columns named for a password, key, card or identity
 * document, and how many cells carry a password or key, or a card number. Unlike contact data, these are never kept.
 */
export function secretsInTable(t: { columns: string[]; rows: unknown[][] }): { columns: string[]; cells: number } {
  const columns = t.columns.filter((c) => SECRET_COLUMN.test(words(c).join("")));
  let cells = 0;
  for (const row of t.rows) for (const cell of row) if (typeof cell === "string" && (SECRET_CELL.test(cell) || cardNumberIn(cell))) cells++;
  return { columns, cells };
}
