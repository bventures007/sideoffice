import { ACCESS_AREA_KEYS, type AccessScope } from "@/core/access-scope";
import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import type { Locale } from "@/i18n/locales";

type Choice = { value: string; label: string };
export type ScopeFieldsText = {
  choose: string;
  hint?: string;
  areas: Record<string, string>;
  until: string;
  untilHint: string;
  period: string;
  periodHint: string;
  from: string;
  to: string;
  mailboxes: string;
  mailboxesHint: string;
  contracts: string;
  contractsHint: string;
  within: string;
  journal: string;
};

/**
 * What an access may see: the areas, within Mail the mailboxes, within Records the kinds of objects, the period,
 * and the day the access ends. The same fields on the consent page and under Connections. Plain inputs, so the
 * form works without script; the server reads them with `scopeInput` and checks them with `scopeFrom`. A list
 * travels with a marker (`mailboxGiven`, `contractGiven`), so ticking none means none and not "all".
 */
export function ScopeFields({ checked, until, from, to, mailboxes, contracts, t }: { checked: readonly string[]; until?: string | null; from?: string | null; to?: string | null; mailboxes: (Choice & { on: boolean })[]; contracts: (Choice & { on: boolean })[]; t: ScopeFieldsText }) {
  // Addresses are long: mailboxes stand one below the other, kinds of records in two columns.
  const list = (name: string, items: (Choice & { on: boolean })[], wide = false) => (
    <div className={`grid grid-cols-1 gap-x-4 gap-y-1 ${wide ? "" : "sm:grid-cols-2"}`}>
      <input type="hidden" name={`${name}Given`} value="1" />
      {items.map((i) => (
        <label key={i.value} className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" name={name} value={i.value} defaultChecked={i.on} />
          <span className="[overflow-wrap:anywhere]">{i.label}</span>
        </label>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="mb-1 font-medium">{t.choose}</legend>
        {t.hint && <p className="mb-2 text-xs text-mute">{t.hint}</p>}
        <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {ACCESS_AREA_KEYS.map((a) => (
            <label key={a} className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" name="area" value={a} defaultChecked={checked.includes(a)} />
              <span>{t.areas[a]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {mailboxes.length > 0 && (
        <fieldset>
          <legend className="mb-1 font-medium">{t.mailboxes}</legend>
          <p className="mb-2 text-xs text-mute">{t.mailboxesHint}</p>
          {list("mailbox", mailboxes, true)}
        </fieldset>
      )}
      {contracts.length > 0 && (
        <fieldset>
          <legend className="mb-1 font-medium">{t.contracts}</legend>
          <p className="mb-2 text-xs text-mute">{t.contractsHint}</p>
          {list("contract", contracts)}
        </fieldset>
      )}
      <fieldset>
        <legend className="mb-1 font-medium">{t.period}</legend>
        <p className="mb-2 text-xs text-mute">{t.periodHint}</p>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1"><span className="text-xs text-mute">{t.from}</span><input type="date" name="from" defaultValue={from ?? ""} className="field date" /></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-mute">{t.to}</span><input type="date" name="to" defaultValue={to ?? ""} className="field date" /></label>
        </div>
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t.until}</span>
        <input type="date" name="until" defaultValue={until ? until.slice(0, 10) : ""} className="field date" />
        <span className="text-xs text-mute">{t.untilHint}</span>
      </label>
      <p className="text-xs text-mute">{t.within} {t.journal}</p>
    </div>
  );
}

/**
 * The mailboxes and kinds of records to choose from, ticked as the scope has them; for a new scope or one that
 * named none, all of them, so the human unticks what it must not see.
 */
export function scopeChoices(mailboxes: { email: string }[], contracts: { name: string }[], scope: AccessScope | null, locale: Locale) {
  return {
    mailboxes: mailboxes.map((b) => ({ value: b.email.toLowerCase(), label: b.email, on: !scope?.mailboxes || scope.mailboxes.includes(b.email.toLowerCase()) })),
    contracts: contracts.map((c) => ({ value: c.name, label: CONTRACT_TEMPLATES.find((k) => k.name === c.name)?.title[locale] ?? c.name, on: !scope?.contracts || scope.contracts.includes(c.name) })),
  };
}

/** What the fields above send, as the business layer takes it. */
export function scopeInput(form: FormData) {
  const day = (name: string) => String(form.get(name) ?? "");
  return {
    areas: form.getAll("area").map(String),
    until: day("until"),
    from: day("from"),
    to: day("to"),
    mailboxes: form.has("mailboxGiven") ? form.getAll("mailbox").map(String) : undefined,
    contracts: form.has("contractGiven") ? form.getAll("contract").map(String) : undefined,
  };
}
