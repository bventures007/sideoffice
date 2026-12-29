import { AtSign, LockKeyhole, Wrench } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Empty, Page, Reason } from "@/components/ui";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { ACCOUNT_KINDS, ACCOUNT_SIGN_IN, ACCOUNT_STATUS, ACCOUNTS_FLAT, accountKind, accountSignInOpen, accountView, passwordManagerGet, roleList, toolConnections } from "@/core/ops";
import { TOOLKITS, toolProviderReady } from "@/core/tool-providers";
import { ToolSearch } from "./ToolSearch";
import { PASSWORD_MANAGER_KINDS, passwordManagerGuide, passwordManagerName, vaultPath, vaultReference, type PasswordManager } from "@/core/password-managers";
import type { Locale } from "@/i18n/locales";
import { getI18n, type Dict } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { removeAccount, removeToolConnection, saveAccount, setPasswordManager, setToolGrant } from "../actions";

/** Words people often mean; suggestions for the field only, never a list the platform knows anything about. */
const SERVICES = ["instagram", "tiktok", "facebook", "youtube", "linkedin", "x", "pinterest", "shopify", "amazon", "ebay", "etsy", "google_ads", "meta_ads", "google_analytics", "mailchimp", "klaviyo", "stripe", "paypal"];

type Account = Awaited<ReturnType<typeof accountView>>[number];

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ tools?: string }> }) {
  const { tools: toolsState } = await searchParams;
  const { workspace } = await requireWorkspace();
  const { t, locale } = await getI18n();
  const x = t.accounts;
  // The cupboard is shown only where this server can connect tools at all.
  const cupboard = toolProviderReady();
  const [accounts, roles, pm, tools] = await Promise.all([accountView(workspace.id), roleList(workspace.id), passwordManagerGet(workspace.id), cupboard ? toolConnections(workspace.id) : Promise.resolve([])]);
  const member = (key: string) => roles.find((r) => r.key === key)?.name ?? key;
  const services = new Set(accounts.map((a) => a.service)).size;
  // A few accounts are one list; more are grouped by what they are for, in a fixed order.
  const groups: [string | undefined, Account[]][] = accounts.length <= ACCOUNTS_FLAT
    ? [[undefined, [...accounts].sort((a, b) => a.name.localeCompare(b.name))]]
    : ACCOUNT_KINDS.map((k) => [x.kinds[k], accounts.filter((a) => accountKind(a) === k).sort((a, b) => a.name.localeCompare(b.name))] as [string, Account[]]).filter(([, list]) => list.length);
  const team = roles.map((r) => ({ key: r.key, name: r.name }));

  return (
    <Page
      title={x.title}
      hint={x.hint}
    >
      <datalist id="account-services">{SERVICES.map((v) => <option key={v} value={v} />)}</datalist>
      {!pm && <PasswordManagerCard x={x} pm={pm} />}
      {accounts.length === 0 ? (
        <Empty>{x.empty}</Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Status>{x.status(accounts.length, services, accounts.filter(accountSignInOpen).length)}</Status>
            {pm && <PasswordManagerLine x={x} locale={locale} pm={pm} guideOpen={!accounts.some((a) => a.signIn === "vault" && a.vaultItem)} />}
          </div>
          {groups.map(([title, list]) => (
            <Group key={title ?? "all"} title={title}>
              {list.map((a) => (
                <Row key={a.key} title={a.name} sub={[a.service.replaceAll("_", " "), a.removalProposed ? x.removalProposed : a.purpose || a.handle].filter(Boolean).join(" · ")} right={a.removalProposed ? <Tag tone="soft">{x.removalTag}</Tag> : a.status !== "active" ? <Tag tone="soft">{x.state[a.status]}</Tag> : a.handle ? <Tag tone="strong" icon={<AtSign size={12} aria-hidden />}>{a.handle}</Tag> : undefined}>
                  {/* A removal waiting for the founder's yes: the note may still say "open", so the proposal speaks instead. */}
                  {a.removalProposed && <p className="text-warn">{x.removalProposed} <Link href="/desk?v=need" className="underline underline-offset-4 hover:text-ink">{x.removalDecide}</Link></p>}
                  {a.purpose && !a.removalProposed && <p className="whitespace-pre-wrap text-mute">{a.purpose}</p>}
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Fact label={x.fHandle}>{a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-accent">{a.handle || a.url}</a> : a.handle || "–"}</Fact>
                    <Fact label={x.fSignIn}>{a.signIn === "vault" ? (a.vaultItem ? vaultPath(pm, a.vaultItem) : <>{x.signIn.vault} · <span className="text-warn">{x.vaultItemMissing}</span></>) : x.signIn[a.signIn]}{a.signInNote && <span className="text-mute"> · {a.signInNote}</span>}</Fact>
                    <Fact label={x.usedBy}>{a.roleKeys.length ? a.roleKeys.map(member).join(", ") : <span className="text-mute">{x.wholeTeam}</span>}</Fact>
                    <Fact label={x.inTimetable}>
                      {a.entries.length ? <span className="flex flex-col gap-0.5">{a.entries.map((e) => <span key={e.id} className={e.active ? "" : "text-mute"}>{e.title}{e.roleKey && <span className="text-mute"> · {member(e.roleKey)}</span>}</span>)}</span> : <span className="text-mute">{x.noEntries} <Link href="/schedule" className="underline underline-offset-4 hover:text-ink">{x.toTimetable}</Link></span>}
                    </Fact>
                  </dl>
                  <details className="mt-4">
                    <summary className="btn inline-flex list-none [&::-webkit-details-marker]:hidden">{x.edit}</summary>
                    <ActionForm action={saveAccount} success={t.common.saved} className="mt-3 flex flex-col gap-3">
                      <input type="hidden" name="key" value={a.key} />
                      <AccountFields x={x} team={team} account={a} />
                      <div><button className="btn">{x.save}</button></div>
                    </ActionForm>
                  </details>
                  <Expert label={t.common.expert}>
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
                      <span>{x.key}: <code className="font-mono">{a.key}</code></span>
                      {a.signIn === "vault" && vaultReference(pm, a.vaultItem) && <span>{x.reference}: <code className="font-mono">{vaultReference(pm, a.vaultItem)}</code></span>}
                      <Link href={`/journal?ref=${encodeURIComponent(`account:${a.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.history}</Link>
                    </p>
                    <ActionForm action={removeAccount} success={x.removed} className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
                      <input type="hidden" name="key" value={a.key} />
                      <p className="text-xs text-mute">{x.removeHint}</p>
                      <Reason label={t.common.reason} />
                      <div><button className="btn px-2 py-1 text-xs text-danger">{x.remove}</button></div>
                    </ActionForm>
                  </Expert>
                </Row>
              ))}
            </Group>
          ))}
        </div>
      )}
      {cupboard && <ToolCupboard x={x.tools} t={t} tools={tools} failed={toolsState === "failed"} />}
    </Page>
  );
}

/** The tool cupboard (rule 38): toolkits connected once, which every agent may read once the founder says so. */
function ToolCupboard({ x, t, tools, failed }: { x: X["tools"]; t: Dict; tools: Awaited<ReturnType<typeof toolConnections>>; failed: boolean }) {
  const connected = new Set(tools.filter((c) => c.status === "active").map((c) => c.toolkit));
  return (
    <section id="tools" className="mt-8 flex scroll-mt-20 flex-col gap-3">
      <h2 className="flex items-center gap-2 font-medium"><Wrench size={16} aria-hidden />{x.title}</h2>
      <p className="text-sm text-mute">{x.lead}</p>
      {failed && <p className="text-sm text-warn">{x.failed}</p>}
      {tools.length > 0 && (
        <Group>
          {tools.map((c) => {
            const all = c.grants.some((g) => g.scope === "all");
            return (
              <Row key={c.id} title={c.name} sub={c.status === "active" ? (all ? x.readAll : x.readNone) : x.state[c.status as keyof X["tools"]["state"]] ?? c.status} right={<Tag tone={c.status === "active" ? "strong" : "soft"}>{x.state[c.status as keyof X["tools"]["state"]] ?? c.status}</Tag>}>
                {c.status === "active" && (
                  <ActionForm action={setToolGrant} success={all ? x.ungranted : x.granted} className="flex flex-col gap-2">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="on" value={all ? "0" : "1"} />
                    <p className="text-xs text-mute">{x.readOnly}</p>
                    <div><button className={all ? "btn" : "btn-primary"}>{all ? x.disallow : x.allow}</button></div>
                  </ActionForm>
                )}
                <Expert label={t.common.expert}>
                  <p className="text-xs text-mute"><code className="font-mono">{c.toolkit}</code> · <Link href={`/journal?ref=${encodeURIComponent(`toolkit:${c.toolkit}`)}`} className="underline underline-offset-4 hover:text-ink">{t.accounts.history}</Link></p>
                  <ActionForm action={removeToolConnection} success={x.removed} className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
                    <input type="hidden" name="id" value={c.id} />
                    <p className="text-xs text-mute">{x.removeHint}</p>
                    <div><button className="btn px-2 py-1 text-xs text-danger">{x.remove}</button></div>
                  </ActionForm>
                </Expert>
              </Row>
            );
          })}
        </Group>
      )}
      {/* The provider's catalogue is asked only as the founder types: the page itself costs no call to it. */}
      <ToolSearch
        t={{ search: x.search, searchPh: x.searchPh, searchFailed: x.searchFailed, noneFound: x.noneFound("{q}"), connectShort: x.connectShort, connected: x.state.active, notConnectable: x.notConnectable, notConnectableHint: x.notConnectableHint, searching: x.searching }}
        suggestions={TOOLKITS.filter((k) => !connected.has(k.slug)).map((k) => ({ slug: k.slug, name: k.name }))}
      />
    </section>
  );
}

function AccountFields({ x, team, account }: { x: Dict["accounts"]; team: { key: string; name: string }[]; account?: Account }) {
  const label = "flex flex-col gap-1 text-sm";
  return (
    <>
      <p className="text-xs text-mute">{x.noPassword}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{x.fName}<input name="name" required maxLength={80} defaultValue={account?.name} placeholder={x.fNamePh} className="field" /></label>
        <label className={label}>{x.fService}<input name="service" required maxLength={40} list="account-services" defaultValue={account?.service} placeholder={x.fServicePh} className="field" /></label>
        <label className={label}>{x.fHandle}<input name="handle" maxLength={120} defaultValue={account?.handle} placeholder={x.fHandlePh} autoComplete="off" className="field" /></label>
        <label className={label}>{x.fUrl}<input name="url" type="url" maxLength={300} defaultValue={account?.url} placeholder="https://" className="field" /></label>
      </div>
      <label className={`${label} sm:max-w-xs`}>
        {x.fKind}
        <select name="kind" defaultValue={account?.kind ?? ""} className="field">
          <option value="">{account ? x.kindAuto(x.kinds[accountKind({ kind: "", service: account.service })]) : x.kindAuto(x.kindsAutoHint)}</option>
          {ACCOUNT_KINDS.map((k) => <option key={k} value={k}>{x.kindOne[k]}</option>)}
        </select>
      </label>
      <label className={label}>{x.fPurpose}<textarea name="purpose" rows={2} maxLength={1000} defaultValue={account?.purpose} placeholder={x.fPurposePh} className="field" /></label>
      <div className="group/signin grid gap-3 sm:grid-cols-2">
        <label className={label}>{x.fSignIn}<select name="signIn" defaultValue={account?.signIn ?? "unknown"} className="field">{ACCOUNT_SIGN_IN.map((k) => <option key={k} value={k}>{x.signIn[k]}</option>)}</select></label>
        <label className={`${label} hidden group-has-[option[value=vault]:checked]/signin:flex`}>
          {x.fVaultItem}
          <input name="vaultItem" maxLength={200} defaultValue={account?.vaultItem || account?.name} placeholder={x.fVaultItemPh} autoComplete="off" className="field" />
          <span className="text-xs text-mute">{x.vaultItemHint}</span>
        </label>
        <label className={label}>{x.fSignInNote}<input name="signInNote" maxLength={300} defaultValue={account?.signInNote} placeholder={x.fSignInNotePh} autoComplete="off" className="field" /></label>
      </div>
      {team.length > 0 && (
        <fieldset className="text-sm">
          <legend className="mb-1.5 text-xs text-mute">{x.fUsedBy}</legend>
          <div className="flex flex-wrap gap-1.5">
            {team.map((r) => (
              <label key={r.key} className="cursor-pointer">
                <input type="checkbox" name="role" value={r.key} defaultChecked={account?.roleKeys.includes(r.key)} className="peer sr-only" />
                <span className="block rounded-md border border-line px-2 py-1 text-xs text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{r.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className={`${label} sm:max-w-xs`}>{x.fStatus}<select name="status" defaultValue={account?.status ?? "active"} className="field">{ACCOUNT_STATUS.map((k) => <option key={k} value={k}>{x.state[k]}</option>)}</select></label>
    </>
  );
}

type X = Dict["accounts"];

/** While nobody said where the sign-ins are kept: why passwords are not kept here, and the choice of manager. */
function PasswordManagerCard({ x, pm }: { x: X; pm: PasswordManager | null }) {
  return (
    <section className="card mb-6 flex max-w-3xl flex-col gap-3">
      <h2 className="flex items-center gap-2 font-medium"><LockKeyhole size={16} aria-hidden />{x.pm.title}</h2>
      <p className="text-sm text-mute">{x.pm.why}</p>
      <PasswordManagerForm x={x} pm={pm} />
    </section>
  );
}

/** Once it is said: one line, with the guide and the change behind a click. */
function PasswordManagerLine({ x, locale, pm, guideOpen }: { x: X; locale: Locale; pm: PasswordManager; guideOpen: boolean }) {
  const where = vaultPath(pm, "");
  return (
    <div className="text-sm">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-mute">
        <span className="flex items-center gap-1.5"><LockKeyhole size={14} aria-hidden />{pm.kind === "none" ? x.pm.lineNone : x.pm.line(where)}</span>
      </p>
      <details className="mt-2" open={guideOpen}>
        <summary className="inline cursor-pointer text-mute underline underline-offset-4 hover:text-ink">{x.pm.guide}</summary>
        <Guide x={x} locale={locale} pm={pm} />
      </details>
      <details className="mt-1">
        <summary className="inline cursor-pointer text-mute underline underline-offset-4 hover:text-ink">{x.pm.change}</summary>
        <div className="card mt-2"><PasswordManagerForm x={x} pm={pm} /></div>
      </details>
    </div>
  );
}

function PasswordManagerForm({ x, pm }: { x: X; pm: PasswordManager | null }) {
  const label = "flex flex-col gap-1 text-sm";
  return (
    <ActionForm action={setPasswordManager} success={x.pm.saved} className="group/pm flex flex-col gap-3">
      <fieldset className="text-sm">
        <legend className="mb-1.5 text-xs text-mute">{x.pm.which}</legend>
        <div className="flex flex-wrap gap-1.5">
          {PASSWORD_MANAGER_KINDS.map((k) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="kind" value={k} required defaultChecked={pm?.kind === k} className="peer sr-only" />
              <span className="block rounded-md border border-line px-2.5 py-1 text-sm text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{x.pm.kinds[k]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2 group-has-[input[value=none]:checked]/pm:hidden">
        <label className={`${label} hidden group-has-[input[value=other]:checked]/pm:flex`}>{x.pm.otherName}<input name="name" maxLength={60} defaultValue={pm?.name} placeholder={x.pm.otherNamePh} autoComplete="off" className="field" /></label>
        <label className={label}>{x.pm.vault}<input name="vault" maxLength={80} defaultValue={pm?.vault} placeholder={x.pm.vaultPh} autoComplete="off" className="field" /></label>
      </div>
      <div><button className="btn">{x.pm.save}</button></div>
    </ActionForm>
  );
}

/** The guide for the manager chosen: its steps, and how to pass a password on without it passing through us. */
function Guide({ x, locale, pm }: { x: X; locale: Locale; pm: PasswordManager }) {
  const g = passwordManagerGuide(pm.kind);
  return (
    <div className="card mt-2 flex flex-col gap-3">
      <h3 className="font-medium text-ink">{x.pm.guideTitle(pm.kind === "none" ? "" : passwordManagerName(pm))}</h3>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-ink">{g.steps.map((step, i) => <li key={i}>{step[locale]}</li>)}</ol>
      <div>
        <p className="text-xs text-mute">{x.pm.share}</p>
        <p className="mt-0.5 text-ink">{g.share[locale]}</p>
      </div>
    </div>
  );
}
