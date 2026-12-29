import { redirect } from "next/navigation";
import { Mark } from "@/components/Mark";
import { scopeChoices, ScopeFields } from "@/components/ScopeFields";
import { mailboxesOf } from "@/core/mail";
import { ACCESS_TEMPLATES } from "@/core/access-scope";
import { agentRoom, companiesHeld, contractList, invitationByCode, invitationRefusal, roleNamed, connectorName, memberConnectorName, SUPPORT_KEYS, supportPerson } from "@/core/ops";
import { CONTRACT_TEMPLATES } from "@/core/contract-templates";
import { getI18n } from "@/i18n";
import { isCimd } from "@/lib/cimd";
import { adminEmails, getUser, requireWorkspace } from "@/lib/session";
import { companyEnter } from "@/app/(app)/actions";
import { decide, decideInvite, decideSupport, switchAccount } from "./actions";
import { checkRequest, FIELDS, freshSignIn, readRequest } from "./request";

export const metadata = { robots: { index: false } };

/**
 * The consent page: an application asks to work as this person's co-founder, and the person says how much
 * it may do, or no. Signing in comes first and returns here.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const r = readRequest((name) => q[name]);
  const { t } = await getI18n();
  const x = t.oauth;
  const checked = await checkRequest(r);
  const shell = (children: React.ReactNode) => (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-6 flex justify-center"><Mark size={36} /></div>
      {children}
    </main>
  );
  if ("stop" in checked) return shell(<div className="card text-sm"><h1 className="text-lg font-medium">{x.badTitle}</h1><p className="mt-2 text-mute">{x.badText}</p></div>);
  if ("back" in checked) redirect(checked.back);
  if (!(await getUser())) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(Object.entries(r).filter(([, v]) => v)).toString()}`)}`);
  if (checked.support) {
    // The support connector: who the person is decides it, never a company. A fresh sign-in, so an open tab is not enough.
    const me = (await getUser())!;
    const person = me.verified ? await supportPerson(me.email, adminEmails()) : null;
    const fresh = freshSignIn(me.signedInAt);
    const hidden = FIELDS.map((f) => <input key={f} type="hidden" name={f} value={r[f]} />);
    const y = x.support;
    return shell(
      <div className="card flex flex-col gap-5 text-sm">
        <div>
          <h1 className="text-lg font-medium">{y.title(checked.client.name)}</h1>
          <p className="mt-2 text-mute">{y.intro(SUPPORT_KEYS.days)}</p>
        </div>
        <dl className="flex flex-col gap-2 border-y border-line py-3">
          <div className="flex justify-between gap-4"><dt className="text-mute">{x.account}</dt><dd className="truncate">{me.email ?? me.name}</dd></div>
          {person && <div className="flex justify-between gap-4"><dt className="text-mute">{y.as}</dt><dd className="truncate font-medium">{person.name}</dd></div>}
          <div className="flex justify-between gap-4"><dt className="text-mute">{x.sentTo}</dt><dd className="truncate">{new URL(r.redirect_uri).host}</dd></div>
        </dl>
        {!person ? (
          <>
            <p role="alert" className="text-danger">{y.notSupport}</p>
            <form action={switchAccount}>{hidden}<button className="btn">{x.invite.switch}</button></form>
          </>
        ) : !fresh ? (
          <>
            <p className="text-mute">{y.fresh(SUPPORT_KEYS.freshMinutes)}</p>
            <form action={switchAccount}>{hidden}<button className="btn-primary">{y.signIn}</button></form>
          </>
        ) : (
          <form action={decideSupport} className="flex flex-col gap-4">
            {hidden}
            <p className="text-xs text-mute">{y.revoke}</p>
            <div className="flex justify-end gap-2">
              <button name="decision" value="deny" className="btn">{x.deny}</button>
              <button name="decision" value="allow" className="btn-primary">{x.allow}</button>
            </div>
          </form>
        )}
      </div>,
    );
  }
  if (checked.invite) {
    // An invitation: the person has no company here, and needs none. Who they are is the sign-in; what they see is the founder's.
    const inv = await invitationByCode(checked.invite);
    if (!inv) return shell(<div className="card text-sm"><h1 className="text-lg font-medium">{x.invite.goneTitle}</h1><p className="mt-2 text-mute">{x.invite.goneText}</p></div>);
    const guest = (await getUser())!;
    const refusal = invitationRefusal(inv, guest);
    const { locale } = await getI18n();
    const sc = inv.scope;
    const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC" });
    const hidden = FIELDS.map((f) => <input key={f} type="hidden" name={f} value={r[f]} />);
    const rows: [string, string][] = [
      ...(sc.mailboxes ? [[x.invite.mailboxes, sc.mailboxes.join(", ") || "–"] as [string, string]] : []),
      ...(sc.contracts ? [[x.invite.contracts, sc.contracts.map((c) => CONTRACT_TEMPLATES.find((k) => k.name === c)?.title[locale] ?? c).join(", ") || "–"] as [string, string]] : []),
      ...(sc.from || sc.to ? [[x.invite.period, `${sc.from ? day(sc.from) : "…"} – ${sc.to ? day(sc.to) : "…"}`] as [string, string]] : []),
      ...(sc.until ? [[x.invite.until, day(sc.until)] as [string, string]] : []),
    ];
    return shell(
      <div className="card flex flex-col gap-5 text-sm">
        <div>
          <h1 className="text-lg font-medium">{x.invite.title(inv.company)}</h1>
          <p className="mt-2 text-mute">{sc.room ? x.invite.guestIntro : x.invite.intro}</p>
        </div>
        <div className="rounded-lg border border-accent px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-mute">{sc.room ? x.invite.room : x.invite.sees}</p>
          <p className="mt-1 font-medium">{sc.room ? `${inv.roomName ?? ""} · ${inv.company}` : sc.areas.map((a) => t.accessScope.areas[a]).join(", ")}</p>
          {rows.length > 0 && (
            <dl className="mt-2 flex flex-col gap-1">
              {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-mute">{k}</dt><dd className="break-all text-right">{v}</dd></div>)}
            </dl>
          )}
        </div>
        <dl className="flex flex-col gap-2 border-y border-line py-3">
          <div className="flex justify-between gap-4"><dt className="text-mute">{x.invite.account}</dt><dd className="truncate">{guest.email ?? guest.name}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-mute">{x.sentTo}</dt><dd className="truncate">{new URL(r.redirect_uri).host}</dd></div>
        </dl>
        {refusal ? (
          <>
            <p role="alert" className="text-danger">{refusal === "ended" ? x.invite.ended : refusal === "unverified" ? x.invite.unverified(inv.email) : x.invite.otherAddress(inv.email)}</p>
            {refusal !== "ended" && (
              <form action={switchAccount}>
                {hidden}
                <button className="btn">{x.invite.switch}</button>
              </form>
            )}
          </>
        ) : (
          <form action={decideInvite} className="flex flex-col gap-4">
            {hidden}
            <p className="text-xs text-mute">{x.invite.revoke}</p>
            <div className="flex justify-end gap-2">
              <button name="decision" value="deny" className="btn">{x.invite.decline}</button>
              <button name="decision" value="allow" className="btn-primary">{x.invite.accept}</button>
            </div>
          </form>
        )}
      </div>,
    );
  }
  const { workspace, user, demo, own, held, playground } = await requireWorkspace();
  // Looking at a company for support or as its coach (read-only) lets no agent into it.
  if (demo) return shell(<div className="card text-sm"><h1 className="text-lg font-medium">{x.lookOnlyTitle}</h1><p className="mt-2 text-mute">{x.lookOnlyText}</p></div>);
  const role = checked.roleKey ? await roleNamed(workspace.id, checked.roleKey) : null;
  const choices = scopeChoices(await mailboxesOf(workspace.id), await contractList(workspace.id), null, workspace.locale);
  if (checked.roleKey && !role) return shell(<div className="card text-sm"><h1 className="text-lg font-medium">{x.noRoleTitle}</h1><p className="mt-2 text-mute">{x.noRoleText(checked.roleKey)}</p></div>);
  const sentTo = new URL(r.redirect_uri);
  const local = sentTo.protocol === "http:";
  const readOnly = r.scope.split(/\s+/).includes("read") && !r.scope.split(/\s+/).includes("write");
  const scopeError = q.scope_error === "1";
  // A full package is said before the yes, with the accesses to choose from: the yes then makes the room itself.
  const room = await agentRoom(workspace.id);
  const { locale } = await getI18n();
  const planName = t.settings.plan.names[room.plan] ?? room.plan;

  // Someone with several companies can change here which one this AI gets, and comes back to this request.
  const others = role ? [] : [{ id: "", name: own.name }, ...(await companiesHeld(user.id))].filter((c) => c.id !== (held ? workspace.id : playground ? null : ""));
  const next = `/oauth/authorize?${new URLSearchParams(Object.entries(r).filter(([, v]) => v)).toString()}`;

  return shell(
    <>
    {others.length > 0 && (
      <form action={companyEnter} className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <input type="hidden" name="next" value={next} />
        <span className="text-mute">{t.companies.consentSwitch}</span>
        {others.map((c) => <button key={c.id} name="company" value={c.id} className="btn px-2.5 py-1 text-xs">{c.name}</button>)}
      </form>
    )}
    <form action={decide} className="card flex flex-col gap-5 text-sm">
      {FIELDS.map((f) => <input key={f} type="hidden" name={f} value={r[f]} />)}
      <input type="hidden" name="company" value={workspace.id} />
      <div>
        <h1 className="text-lg font-medium">{x.title(checked.client.name)}</h1>
        <p className="mt-2 text-mute">{x.intro}</p>
      </div>
      {/* Which company this access is for, large: a founder with two businesses must not connect the wrong one. */}
      <div className="rounded-lg border border-accent px-4 py-3">
        <p className="text-xs uppercase tracking-wider text-mute">{x.company}</p>
        <p className="mt-1 text-xl font-medium">{workspace.name}</p>
        <p className="mt-2 text-mute">{x.companyCheck} <span className="font-medium text-ink">{role ? memberConnectorName(role.name) : connectorName(workspace.name)}</span></p>
      </div>
      <dl className="flex flex-col gap-2 border-y border-line py-3">
        <div className="flex justify-between gap-4"><dt className="text-mute">{x.account}</dt><dd className="truncate">{user.email ?? user.name}</dd></div>
        {role && <div className="flex justify-between gap-4"><dt className="text-mute">{x.as}</dt><dd className="truncate font-medium">{role.name}</dd></div>}
        <div className="flex justify-between gap-4"><dt className="text-mute">{x.sentTo}</dt><dd className="truncate">{sentTo.host}</dd></div>
        {isCimd(checked.client.id) && <div className="flex justify-between gap-4"><dt className="text-mute">{x.identifiedBy}</dt><dd className="truncate">{new URL(checked.client.id).host}</dd></div>}
      </dl>
      {local && <p className="text-mute">{x.local}</p>}
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-medium">{x.choose}</legend>
        {(["write", "read", "scoped"] as const).map((a) => (
          <label key={a} className="flex cursor-pointer items-start gap-3">
            <input type="radio" name="access" value={a} defaultChecked={scopeError ? a === "scoped" : readOnly ? a === "read" : a === "write"} className="mt-1" />
            <span><span className="block">{x.access[a]}</span><span className="block text-mute">{x.accessHint[a]}</span></span>
          </label>
        ))}
      </fieldset>
      {/* Only read when "Only some areas" is chosen; shown always, because the page works without script. */}
      <details open={scopeError} className="rounded-lg border border-line px-4 py-3">
        <summary className="cursor-pointer">{x.access.scoped}</summary>
        <div className="mt-3">
          {scopeError && <p role="alert" className="mb-3 text-danger">{x.scopeError}</p>}
          <ScopeFields checked={ACCESS_TEMPLATES.tax} {...choices} t={{ ...t.accessScope, hint: t.accessScope.preset }} />
        </div>
      </details>
      {room.full && (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-danger px-4 py-3">
          <legend className="px-1 font-medium">{x.full.title(planName, room.limit!)}</legend>
          <p className="text-mute">{x.full.hint}</p>
          {room.accesses.map((a, i) => (
            <label key={a.id} className="flex cursor-pointer items-start gap-3">
              <input type="radio" name="replace" value={a.id} defaultChecked={i === 0} required className="mt-1" />
              <span><span className="block">{a.name}</span><span className="block text-mute">{a.lastUsedAt ? x.full.last(a.lastUsedAt.toLocaleString(locale, { dateStyle: "short", timeStyle: "short", timeZone: workspace.timezone })) : x.full.never}</span></span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="text-xs text-mute">{x.revoke}</p>
      <div className="flex justify-end gap-2">
        <button name="decision" value="deny" className="btn" formNoValidate>{x.deny}</button>
        <button name="decision" value="allow" className="btn-primary">{room.full ? x.full.allow : x.allow}</button>
      </div>
    </form>
    </>,
  );
}
