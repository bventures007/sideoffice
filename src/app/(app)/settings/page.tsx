import { selfHost } from "@/core/self-host";
import { ActionForm } from "@/components/ActionForm";
import { ManagePro, ProButton } from "@/components/Pro";
import { proHere } from "@/lib/pro";
import { Page, SettingRow } from "@/components/ui";
import { LoginLink } from "@/components/LoginLink";
import { ExportBackup } from "@/components/ExportBackup";
import { SettingsTabs } from "@/components/SettingsTabs";
import { getI18n } from "@/i18n";
import { isAdmin, requireWorkspace } from "@/lib/session";
import { aheadCounts, aheadTrust, BACKUP_PASSWORD, backupElsewhere, billingState, BLOCK_KINDS, BLOCKLIST, blocklistGet, companyHolder, CONTACT_MAIL, LOGIN, loginList, planUsage, SUPPORT_ACCESS } from "@/core/ops";
import { intlLocale } from "@/i18n/locales";
import { Download } from "lucide-react";
import { legal } from "@/i18n/legal";
import { Consent } from "@/components/Consent";
import { companyAddress, companyRelease, deleteAccount, loginShut, renameWorkspace, setAdvisorAhead, setBlocklist, setContactMail, setSupportAccess, setTimezone } from "../actions";

/** The company's settings: what holds for the whole company. What concerns only the person is their profile. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { workspace, support, demo, playground, held, user } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const x = t.settings;
  const usage = await planUsage(workspace.id);
  const offer = await proHere();
  const paying = support || demo || playground ? null : await billingState(workspace, user.id);
  // Back from the payment page. "Soon" only while it holds: by a reload the provider's word may have come.
  const back = (await searchParams).paid;
  const paid = back && usage.ownPlan === "pro" ? t.pro.paid : back === "soon" ? t.pro.paidSoon : null;
  const dayOf = (d: Date) => d.toLocaleDateString(intlLocale(locale), { timeZone: workspace.timezone });
  // What must never be written here is the founder's own to see: never shown to support or on the demo.
  const blocked = support || demo ? [] : await blocklistGet(workspace.id);
  const elsewhere = await backupElsewhere(workspace.id);
  // Who opened this company from another account, for its own account to see and end (rule 43).
  const holder = !demo && !playground && (held ? held.taken : workspace.ownerId === user.id) && workspace.heldBy ? await companyHolder(workspace.id) : null;
  // On trial: offered only to the operator, in their own company.
  const ahead = !support && !demo && isAdmin(user) ? await aheadCounts(workspace.id) : null;
  const trust = ahead && workspace.advisorAhead === "auto" ? await aheadTrust(workspace.id) : [];
  const c = t.companies;
  const num = (v: number) => v.toLocaleString(intlLocale(locale));
  const gb = (bytes: number) => (bytes / 1_000_000_000).toLocaleString(intlLocale(locale), { maximumFractionDigits: bytes < 100_000_000 ? 2 : 1 });
  // Without packages (rule 44) only what is used is said; what cannot run out is left away.
  const free = selfHost();
  // Who else has an account here is the server owner's, asked in their own company alone.
  const logins = free && !support && !demo && !playground && !held && user.id === LOGIN.owner ? await loginList(user.id) : null;
  const lines: [string, string, number, ([string, string])[]?][] = [
    [x.plan.objects, free ? num(usage.objects.used) : `${num(usage.objects.used)} / ${num(usage.objects.limit)}`, usage.objects.used / usage.objects.limit],
    [x.plan.sources, free ? num(usage.sources.used) : `${usage.sources.used} / ${usage.sources.limit}`, usage.sources.used / usage.sources.limit],
    [x.plan.agents, usage.agents.limit === null ? free ? num(usage.agents.used) : `${usage.agents.used} (${x.plan.unlimited})` : `${usage.agents.used} / ${usage.agents.limit}`, usage.agents.limit === null ? 0 : usage.agents.used / usage.agents.limit],
    [x.plan.history, usage.historyDays === null ? x.plan.wholeHistory : x.plan.historyDays(usage.historyDays), 0],
    [x.plan.mailboxes, free ? num(usage.mailboxes.used) : `${usage.mailboxes.used} / ${usage.mailboxes.limit}`, usage.mailboxes.limit ? usage.mailboxes.used / usage.mailboxes.limit : 0],
    [x.plan.addressMail, free ? num(usage.addressMail.used) : `${num(usage.addressMail.used)} / ${num(usage.addressMail.limit)}`, usage.addressMail.used / usage.addressMail.limit],
    [
      x.plan.storage,
      free ? `${gb(usage.storage.used)} GB` : `${gb(usage.storage.used)} / ${gb(usage.storage.limit)} GB`,
      usage.storage.used / usage.storage.limit,
      // What takes the room: files, and each mailbox's archive.
      usage.storage.parts.mail.length || usage.storage.parts.elsewhere ? [[x.plan.storageFiles, `${gb(usage.storage.parts.files)} GB`], ...usage.storage.parts.mail.map((m): [string, string] => [x.plan.storageMail(m.account), `${gb(m.bytes)} GB`]), ...(usage.storage.parts.elsewhere ? [[x.plan.storageElsewhere, `${gb(usage.storage.parts.elsewhere)} GB`] as [string, string]] : [])] : undefined,
    ],
    ...(free ? [] : [[x.plan.credits, `${num(usage.credits.left)}${usage.credits.bought ? ` (${x.plan.bought(num(usage.credits.bought))})` : ""}`, 0] as [string, string, number]]),
  ];

  return (
    <Page title={x.title} hint={free ? x.plan.pageHint : x.hint} read above={<SettingsTabs at="/settings" t={t} />}>
      <section className="card mb-8 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">{free ? x.plan.used : `${x.plan.title}: ${x.plan.names[usage.plan]}`}</h2>
          {usage.trialUntil && <p className="text-mute">{x.plan.trial(usage.trialUntil.toLocaleDateString(intlLocale(locale)), x.plan.names[usage.ownPlan])}</p>}
        </div>
        <dl className="mt-3 divide-y divide-line">
          {lines.map(([label, value, share, parts]) => (
            <div key={label} className="py-2">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-mute">{label}</dt>
                <dd className={share >= 1 ? "font-medium text-danger" : ""}>{value}</dd>
              </div>
              {parts?.map(([part, size]) => (
                <div key={part} className="mt-1 flex items-baseline justify-between gap-4 pl-4 text-xs text-mute">
                  <dt>{part}</dt>
                  <dd>{size}</dd>
                </div>
              ))}
            </div>
          ))}
        </dl>
        {paid && <p role="status" className="mt-4 rounded-lg border border-accent p-3">{paid}</p>}
        {paying && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <ManagePro>{t.pro.manage}</ManagePro>
            <span className={paying.status === "past_due" ? "text-danger" : "text-mute"}>{paying.status === "past_due" ? t.pro.pastDue : !paying.live ? t.pro.ended : paying.endsAt ? t.pro.endsOn(dayOf(paying.endsAt)) : paying.paidUntil ? t.pro.renews(dayOf(paying.paidUntil)) : null}</span>
          </div>
        )}
        {offer && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <ProButton reason={offer.trialUntil ? "trial" : "settings"} className={offer.requestedAt ? "btn" : "btn-primary"}>{offer.requestedAt ? t.pro.see : offer.trialUntil ? t.pro.keep : t.pro.activate}</ProButton>
            <span className="text-mute">{offer.requestedAt ? t.pro.requested(offer.requestedAt.toLocaleDateString(intlLocale(locale), { timeZone: workspace.timezone })) : t.pro.price}</span>
          </div>
        )}
        <p className="mt-3 text-xs text-mute">{free ? x.plan.usedHint : <>{usage.companies > 1 && `${x.plan.shared(usage.companies)} `}{x.plan.hint}</>}</p>
      </section>
      <div className="flex flex-col divide-y divide-line border-y border-line">
        <SettingRow title={x.workspace} hint={x.workspaceName}>
          <ActionForm action={renameWorkspace} success={t.common.saved} className="flex gap-2">
            <input name="name" required maxLength={80} defaultValue={workspace.name} aria-label={x.workspaceName} className="field w-56" />
            <button className="btn shrink-0">{t.common.save}</button>
          </ActionForm>
        </SettingRow>
        <SettingRow title={x.timezone} hint={x.timezoneHint}>
          <ActionForm action={setTimezone} success={t.common.saved} className="flex gap-2">
            <select name="timezone" defaultValue={workspace.timezone} aria-label={x.timezone} className="field w-56">
              {Intl.supportedValuesOf("timeZone").map((z) => <option key={z}>{z}</option>)}
            </select>
            <button className="btn shrink-0">{t.common.save}</button>
          </ActionForm>
        </SettingRow>
        <div id="contacts-mail" className="scroll-mt-4"><SettingRow title={x.contactsMail.title} hint={x.contactsMail.hint}>
          <ActionForm action={setContactMail} success={t.common.saved} className="flex gap-2">
            <select name="mode" defaultValue={workspace.contactsMail} aria-label={x.contactsMail.title} className="field w-56">
              {CONTACT_MAIL.modes.map((m) => <option key={m} value={m}>{x.contactsMail.modes[m]}</option>)}
            </select>
            <button className="btn shrink-0">{t.common.save}</button>
          </ActionForm>
        </SettingRow></div>
        {held && !held.claimed && !held.taken && <SettingRow title={c.address.title} hint={c.address.hint}>
          <ActionForm action={companyAddress} success={t.common.saved} className="flex gap-2">
            <input name="email" type="email" autoComplete="off" defaultValue={workspace.signInEmail ?? ""} aria-label={c.address.label} className="field w-56" />
            <button className="btn shrink-0">{t.common.save}</button>
          </ActionForm>
        </SettingRow>}
        {holder && <SettingRow title={c.holder.title} hint={c.holder.hint([holder.name, holder.email].filter(Boolean).join(", "))}>
          <ActionForm action={companyRelease} success={c.holder.ended}><button className="btn shrink-0">{c.holder.end}</button></ActionForm>
        </SettingRow>}
        {!support && <SettingRow title={x.blocklist.title} hint={x.blocklist.hint(BLOCKLIST.max)}>
          <ActionForm action={setBlocklist} success={t.common.saved} className="flex flex-col items-start gap-2">
            <textarea name="entries" rows={4} defaultValue={blocked.map((e) => e.text).join("\n")} placeholder={x.blocklist.placeholder} aria-label={x.blocklist.title} className="field w-72 font-mono text-xs" autoComplete="off" spellCheck={false} />
            {blocked.length > 0 && <p className="text-xs text-mute">{x.blocklist.recognised(BLOCK_KINDS.map((k) => [k, blocked.filter((e) => e.kind === k).length] as const).filter(([, n]) => n).map(([k, n]) => `${n} × ${x.blocklist.kinds[k]}`).join(", "))}</p>}
            <button className="btn shrink-0">{t.common.save}</button>
          </ActionForm>
        </SettingRow>}
        {ahead && <SettingRow title={t.ahead.setting} hint={t.ahead.settingHint}>
          <ActionForm action={setAdvisorAhead} success={t.common.saved} className="flex w-56 shrink-0 flex-col items-start gap-2">
            {ahead.thought > 0 && <p className="text-xs text-mute">{t.ahead.counts(ahead, ahead.cost.toLocaleString(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 3 }))}</p>}
            {ahead.self > 0 && <p className="text-xs text-mute">{t.ahead.countsSelf(ahead.self, ahead.undone)}</p>}
            <div className="flex flex-wrap gap-1.5">
              {(["off", "suggest", "auto"] as const).map((mode) => <button key={mode} name="mode" value={mode} aria-pressed={workspace.advisorAhead === mode} className={workspace.advisorAhead === mode ? "btn-primary" : "btn"}>{t.ahead.modes[mode]}</button>)}
            </div>
            {trust.length > 0 && <div className="text-xs text-mute">
              <p>{t.ahead.trustHead}</p>
              <ul className="mt-1 flex flex-col gap-0.5">{trust.map((k) => <li key={k.name}><span className="text-ink">{t.ahead.trust[k.name]}</span>: {k.may ? t.ahead.may : t.ahead.asks(k.yes, k.of)}</li>)}</ul>
            </div>}
          </ActionForm>
        </SettingRow>}
        {!free && <SettingRow title={x.support.title} hint={x.support.hint}>
          {workspace.supportUntil && workspace.supportUntil > new Date() ? (
            <ActionForm action={setSupportAccess} success={t.common.saved} className="flex flex-col items-start gap-2">
              <p className="text-sm text-mute">{x.support.until(workspace.supportUntil.toLocaleString(intlLocale(locale), { dateStyle: "medium", timeStyle: "short", timeZone: workspace.timezone }))}</p>
              <button className="btn shrink-0">{x.support.close}</button>
            </ActionForm>
          ) : (
            <ActionForm action={setSupportAccess} success={t.common.saved} className="flex gap-2">
              <select name="days" defaultValue={7} aria-label={x.support.title} className="field w-32">
                {SUPPORT_ACCESS.days.map((d) => <option key={d} value={d}>{x.support.days(d)}</option>)}
              </select>
              <button className="btn shrink-0">{x.support.open}</button>
            </ActionForm>
          )}
        </SettingRow>}
        {logins && <SettingRow title={x.logins.title} hint={x.logins.hint}>
          <div className="flex w-72 max-w-full flex-col gap-4">
            {logins.length > 0 && <ul className="flex flex-col divide-y divide-line text-sm">{logins.map((l) => (
              <li key={l.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0"><span className="block truncate">{l.email}</span><span className="text-xs text-mute">{x.logins.state[l.state]}{l.linkUntil && ` · ${x.logins.until(dayOf(l.linkUntil))}`}</span></span>
                {l.state !== "closed" && <ActionForm action={loginShut} success={x.logins.closed}><input type="hidden" name="login" value={l.userId} /><button className="btn px-2 py-1 text-xs">{x.logins.close}</button></ActionForm>}
              </li>
            ))}</ul>}
            <LoginLink t={{ email: x.logins.email, make: x.logins.make, link: x.logins.link, copy: t.common.copy }} />
          </div>
        </SettingRow>}
        <SettingRow title={x.export} hint={[x.exportHint, x.exportReadable, ...(elsewhere.length ? [x.exportElsewhere(elsewhere.map((e) => `${e.place} (${e.pieces})`).join(", "))] : [])].join(" ")}>
          <a href="/api/export" download className="btn"><Download size={15} /> {x.exportButton}</a>
        </SettingRow>
        <SettingRow title={x.exportMove.title} hint={x.exportMove.hint}>
          <ExportBackup min={BACKUP_PASSWORD.min} max={BACKUP_PASSWORD.max} t={{ password: x.exportMove.password(BACKUP_PASSWORD.min), repeat: x.exportMove.repeat, differ: x.exportMove.differ, button: x.exportButton }} />
        </SettingRow>

        <SettingRow title={x.delete} hint={held?.claimed ? c.ownSignIn : x.deleteHint}>
          {!held?.claimed && <details>
            <summary className="btn list-none text-danger [&::-webkit-details-marker]:hidden">{x.delete}</summary>
            <ActionForm action={deleteAccount} className="mt-3 flex max-w-md flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm">
                {x.deleteConfirm(workspace.name)}
                <input name="confirm" required autoComplete="off" className="field w-56" />
              </label>
              <Consent text={legal(locale).consent.remove} />
              <a href="/api/export" download className="btn self-start"><Download size={15} /> {legal(locale).consent.removeExport}</a>
              <button className="btn self-start border-danger text-danger">{x.deleteButton}</button>
            </ActionForm>
          </details>}
        </SettingRow>
      </div>
    </Page>
  );
}
