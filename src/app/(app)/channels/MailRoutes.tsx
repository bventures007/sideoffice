import Link from "next/link";
import { ArrowDown, ArrowUp, Split } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { NewDialog } from "@/components/NewDialog";
import { Group, Row, Tag } from "@/components/List";
import { CONTACT_RELATIONS, MAIL_ROUTE, mailRouteList, mailRouteTrials, mailWithTeam, roleList } from "@/core/ops";
import type { Dict } from "@/i18n";
import { moveMailRoute, removeMailRoute, saveMailRoute } from "../actions";

type Route = Awaited<ReturnType<typeof mailRouteList>>[number];
type X = Dict["connect"]["mail"]["post"];

/**
 * Mail distribution (rule 12) for the mailbox the co-founder sends from: the routes in the order they are asked, each
 * with what it would have taken lately, and the fixed last line that everything else goes to the co-founder.
 */
export async function MailRoutes({ workspaceId, t, when }: { workspaceId: string; t: Dict; when: (d: Date) => string }) {
  const x = t.connect.mail.post;
  const [routes, roles, trials, team] = await Promise.all([mailRouteList(workspaceId), roleList(workspaceId), mailRouteTrials(workspaceId), mailWithTeam(workspaceId)]);
  const member = (key: string) => roles.find((r) => r.key === key)?.name ?? key;
  const relations = t.contacts.relation;
  const lying = team.reduce((n, m) => n + m.count, 0);
  return (
    <section id="post" className="card mt-4 flex scroll-mt-6 flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-lg">
          <h3 className="flex items-center gap-2 font-medium"><Split size={16} aria-hidden /> {x.title}</h3>
          <p className="mt-1 text-mute">{x.lead}</p>
        </div>
        {roles.length > 0 && (
          <NewDialog label={x.add} close={t.common.close}>
            <ActionForm action={saveMailRoute} success={t.common.created} reset className="flex flex-col gap-3">
              <RouteFields x={x} roles={roles} relations={relations} />
              <div><button className="btn-primary">{x.save}</button></div>
            </ActionForm>
          </NewDialog>
        )}
      </div>
      {roles.length === 0 ? (
        <p className="text-mute">{x.noMembers} <Link href="/team" className="underline underline-offset-4 hover:text-ink">{t.nav.team}</Link></p>
      ) : (
        <>
          {routes.length > 0 && (
            <Group>
              {routes.map((r, i) => {
                const trial = trials.get(r.id);
                return (
                  <Row key={r.id} title={x.words(r, r.relation ? (relations[r.relation] ?? r.relation) : undefined)} sub={trial ? x.trial(trial.matched, MAIL_ROUTE.trialDays) : undefined} right={<span className="flex items-center gap-1.5">{!r.active && <Tag tone="soft">{x.off}</Tag>}<Tag tone={r.active ? "strong" : "quiet"}>{member(r.roleKey)}</Tag></span>}>
                    {trial && trial.examples.length > 0 && (
                      <div className="text-xs text-mute">
                        <p>{x.examples}:</p>
                        <ul className="mt-1 flex flex-col gap-0.5">{trial.examples.map((m) => <li key={m.id} className="truncate">{when(m.date)} · {m.from} · {m.subject}</li>)}</ul>
                      </div>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {i > 0 && <ActionForm action={moveMailRoute}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="by" value="-1" /><button className="btn px-2 py-1 text-xs" aria-label={x.up}><ArrowUp size={12} aria-hidden /></button></ActionForm>}
                      {i < routes.length - 1 && <ActionForm action={moveMailRoute}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="by" value="1" /><button className="btn px-2 py-1 text-xs" aria-label={x.down}><ArrowDown size={12} aria-hidden /></button></ActionForm>}
                      <ActionForm action={saveMailRoute} success={t.common.saved}>
                        <Hidden r={r} />
                        <input type="hidden" name="active" value={r.active ? "0" : "1"} />
                        <button className="btn px-2 py-1 text-xs">{r.active ? x.turnOff : x.turnOn}</button>
                      </ActionForm>
                      <ActionForm action={removeMailRoute} success={x.removed}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="btn px-2 py-1 text-xs text-danger">{x.remove}</button>
                      </ActionForm>
                    </div>
                    <details className="mt-3">
                      <summary className="inline cursor-pointer text-xs text-mute underline underline-offset-4 hover:text-ink">{t.accounts.edit}</summary>
                      <ActionForm action={saveMailRoute} success={t.common.saved} className="mt-3 flex flex-col gap-3">
                        <input type="hidden" name="id" value={r.id} />
                        <RouteFields x={x} roles={roles} relations={relations} route={r} />
                        <div><button className="btn">{x.save}</button></div>
                      </ActionForm>
                    </details>
                  </Row>
                );
              })}
            </Group>
          )}
          <p className="text-mute">{x.rest}</p>
          {lying > 0 && <p className="text-xs text-mute">{x.withTeam(lying)}</p>}
        </>
      )}
    </section>
  );
}

/** A route's fields as they are, for a button that changes one thing (on/off) and keeps the rest. */
function Hidden({ r }: { r: Route }) {
  return (
    <>
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="from" value={r.from} />
      <input type="hidden" name="to" value={r.to} />
      <input type="hidden" name="subject" value={r.subject} />
      <input type="hidden" name="attachment" value={r.attachment === true ? "yes" : r.attachment === false ? "no" : ""} />
      <input type="hidden" name="relation" value={r.relation} />
      <input type="hidden" name="roleKey" value={r.roleKey} />
    </>
  );
}

function RouteFields({ x, roles, relations, route }: { x: X; roles: { key: string; name: string }[]; relations: Record<string, string>; route?: Route }) {
  const label = "flex flex-col gap-1 text-sm";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{x.from}<input name="from" maxLength={200} defaultValue={route?.from} placeholder={x.fromPh} autoComplete="off" className="field" /></label>
        <label className={label}>{x.to}<input name="to" type="email" maxLength={200} defaultValue={route?.to} placeholder={x.toPh} autoComplete="off" className="field" /></label>
        <label className={label}>{x.subject}<input name="subject" maxLength={MAIL_ROUTE.subjectChars} defaultValue={route?.subject} placeholder={x.subjectPh} autoComplete="off" className="field" /></label>
        <label className={label}>{x.attachment}
          <select name="attachment" defaultValue={route?.attachment === true ? "yes" : route?.attachment === false ? "no" : ""} className="field">
            <option value="">{x.attachmentAny}</option>
            <option value="yes">{x.attachmentYes}</option>
            <option value="no">{x.attachmentNo}</option>
          </select>
        </label>
      </div>
      <label className={label}>{x.relation}
        <select name="relation" defaultValue={route?.relation ?? ""} className="field sm:max-w-xs">
          <option value="">{x.relationAny}</option>
          {CONTACT_RELATIONS.map((k) => <option key={k} value={k}>{relations[k] ?? k}</option>)}
        </select>
        <span className="text-xs text-mute">{x.relationHint}</span>
      </label>
      <label className={`${label} sm:max-w-xs`}>{x.member}
        <select name="roleKey" required defaultValue={route?.roleKey ?? ""} className="field">
          <option value="" disabled>–</option>
          {roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
        </select>
      </label>
    </>
  );
}
