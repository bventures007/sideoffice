/**
 * How long a kind of record must be kept, by country. A contract says what kind of record its
 * objects are (`contracts.retention`), never a number of years; the years are here, one line per country and kind,
 * so a change in the law is one line for everyone. Not legal advice: the values are to be checked by someone who
 * knows the law before they are relied on.
 */

export const RETENTION_KINDS = ["booking_record", "business_letter", "annual_accounts"] as const;
export type RetentionKind = (typeof RETENTION_KINDS)[number];

/** Years to keep, counted from the end of the year of the record's date. Germany: AO § 147 and HGB § 257 (booking records 8 years since 2025). */
export const RETENTION: Record<string, Record<RetentionKind, number>> = {
  DE: { booking_record: 8, business_letter: 6, annual_accounts: 10 },
};

/** The country whose periods hold for a company. Only Germany is in the library today; every company is held to it. */
export const RETENTION_COUNTRY = "DE";

export const isRetentionKind = (v: unknown): v is RetentionKind => typeof v === "string" && (RETENTION_KINDS as readonly string[]).includes(v);

/**
 * The last day a record must be kept (YYYY-MM-DD): the end of the year of its date plus the years of its kind. A
 * date that cannot be read counts as today, so nothing is let go too early.
 */
export function keepUntil(kind: RetentionKind, date: string | Date | null | undefined, country = RETENTION_COUNTRY, today = new Date()) {
  const years = (RETENTION[country] ?? RETENTION[RETENTION_COUNTRY])[kind];
  const d = date instanceof Date ? date : typeof date === "string" && /^\d{4}/.test(date) ? new Date(`${date.slice(0, 4)}-01-01T00:00:00Z`) : today;
  const year = Number.isFinite(d.getTime()) ? d.getUTCFullYear() : today.getUTCFullYear();
  return `${year + years}-12-31`;
}
