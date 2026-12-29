import type { Dict } from "@/i18n";
import { intlLocale, type Locale } from "@/i18n/locales";

/**
 * The one frame every page of the app stands in (rule 28): as wide on each page, so the left edge, the title and the
 * button at the top right stand still from one page to the next. What is read or filled in, not looked over, is `read`:
 * its content keeps the width of a readable line and starts at that same left edge. No page sets a width of its own
 * (`frame.test.ts`). The margin at the sides leaves the adviser's button in the corner clear of what stands there. A page with a header of its own uses this; every other one uses `Page`.
 */
export function Frame({ read = false, className = "py-8", children }: { read?: boolean; /** Its room above and below, and the layout inside. */ className?: string; children: React.ReactNode }) {
  return <div className={`mx-auto w-full max-w-[96rem] px-6 sm:px-12 ${className}`}>{read ? <div className="max-w-3xl">{children}</div> : children}</div>;
}

/**
 * A page with its title and one sentence at the top left and, where something can be added, the button for it at the
 * top right. Whatever switches the view (a period, a month, week or month) goes in a row below, above the content.
 */
export function Page({ title, hint, note, action, read, above, children }: { title: string; hint?: string; /** A second, shorter paragraph under the hint. */ note?: string; action?: React.ReactNode; /** Texts and forms: the content keeps the width of a readable line. Lists, tables and boards take the whole frame. */ read?: boolean; /** What stands above the title: the tabs of a page that is one of several (Settings). */ above?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Frame>
      {above}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-lg">
          <h1 className="text-xl font-medium">{title}</h1>
          {hint && <p className="mt-1 text-sm text-mute">{hint}</p>}
          {note && <p className="mt-2 text-sm text-mute">{note}</p>}
        </div>
        {action}
      </div>
      <div className={`mt-6 ${read ? "max-w-3xl" : ""}`}>{children}</div>
    </Frame>
  );
}

/**
 * The row under a page's header (rule 16): what narrows the content on the left, the choice of view (`ViewSwitch`) on
 * the right. The right side keeps its place whatever stands on the left, so it never moves from one view to the next; on
 * a phone it stands above.
 */
export function Toolbar({ children, right }: { children?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:min-h-11">{children}</div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

/** One setting in a list of settings: its name and a sentence on the left, the control on the right. */
export function SettingRow({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-mute">{hint}</p>}
      </div>
      <div>{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-mute">{children}</div>;
}

/** Locale-bound formatters for dates and actor names. */
export function format(locale: Locale, t: Dict) {
  const dt = new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const num = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 2 });
  const cents = new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const aboutFmt = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const monthFmt = new Intl.DateTimeFormat(intlLocale(locale), { month: "short", year: "numeric", timeZone: "UTC" });
  const dayFmt = new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
  return {
    /** A month written as YYYY-MM, as a person reads it. */
    month: (period: string) => monthFmt.format(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)) - 1, 1))),
    when: (d: Date) => dt.format(d),
    /** A day without the time, short, as on a tile. */
    day: (d: Date) => dayFmt.format(d),
    /** A moment that is only estimated: with the weekday, rounded to the hour. */
    about: (d: Date) => aboutFmt.format(new Date(Math.round(d.getTime() / 3_600_000) * 3_600_000)),
    num: (n: number) => num.format(n),
    /** An amount of money: whole where it is whole, otherwise with two decimals. */
    money: (n: number, unit = "") => `${Number.isInteger(n) ? num.format(n) : cents.format(n)}${unit ? ` ${unit}` : ""}`,
    /** Who acted, as a person reads it. The main AI is "Your AI"; its role's name stays inside (rule 23). */
    actor: (a: string) => {
      const [type, ...rest] = a.split(":");
      const n = rest.join(":");
      return type === "human" ? n || t.common.you : type === "agent" ? (n === "Co-Founder" ? t.actor.main : t.actor.agent(n)) : type === "source" ? t.actor.source(n) : type === "advisor" ? t.actor.advisor : type === "coach" ? t.actor.coach(n) : t.common.system;
    },
  };
}

/** Why a setting is being changed. Optional, one line; the journal keeps it with the change. */
export function Reason({ label, className = "" }: { label: string; className?: string }) {
  return <input name="reason" maxLength={2000} placeholder={label} aria-label={label} className={`field text-sm ${className}`} />;
}
