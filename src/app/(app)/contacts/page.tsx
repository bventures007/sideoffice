import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Empty, Page, Reason } from "@/components/ui";
import { Expert, Fact, Group, Row, Status, Tag } from "@/components/List";
import { NoteToAi } from "@/components/NoteToAi";
import { CopyField } from "@/components/CopyField";
import { Room, type TaskOf } from "@/components/Room";
import { CONTACT_CHANNELS, CONTACT_ID_KINDS, CONTACT_RELATIONS, contactConnected, contactCounts, contactFind, contactList, contactsFromMailRecent, contactSuggestions, roleList, roomGuests, roomRead, subjectMentions, subjectPlan, type ContactBrief, type ContactFull, type Ctx } from "@/core/ops";
import { getI18n, type Dict } from "@/i18n";
import { origin } from "@/lib/origin";
import { requireWorkspace } from "@/lib/session";
import { lineTasks } from "../tasks/line-tasks";
import { dismissSender, eraseContact, inviteToRoom, mergeContacts, removeContact, revokeInvitation, saveContact, saveContactId, shredEntry } from "../actions";

type X = Dict["contacts"];
type Team = { key: string; name: string }[];
const PAGE = 50;

/**
 * The address book: everyone the company deals with, once. A list by name, narrowed by
 * relation or found by a search, never the whole book at once; one contact opens on a page of its own (`?c=`),
 * because what hangs on a person grows and is read rather than configured.
 */
export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; r?: string; c?: string; o?: string; p?: string; task?: string }> }) {
  const { workspace, ctx } = await requireWorkspace();
  const { t } = await getI18n();
  const x = t.contacts;
  const { q, r, c, o, p, task } = await searchParams;
  const roles = await roleList(workspace.id);
  const team = roles.map((m) => ({ key: m.key, name: m.name }));
  if (c) {
    const on = await contactConnected(workspace.id, c).catch(() => null);
    // What erasure would take is worked out only when asked for: it reads across the journal.
    const privacy = p && on?.contact.kind === "person" && !on.contact.erasedAt && !on.contact.restrictedUntil
      ? await Promise.all([subjectPlan(workspace.id, on.contact.key), subjectMentions(workspace.id, on.contact.key)]).then(([plan, mentions]) => ({ plan, mentions }))
      : null;
    // The room on the contact, with whom the founder let in from outside.
    const live = on && !on.contact.erasedAt && !on.contact.restrictedUntil;
    const room = live ? (await roomRead(ctx, { on: { kind: "contact", key: on.contact.key } }, { last: 1 })).room : null;
    const locale = workspace.locale === "de" ? "de" : "en";
    // A line of the room that became a task opens it there.
    const taskOf = room ? await lineTasks({ workspaceId: workspace.id, t, locale, opened: task, memberName: (key) => (key ? team.find((m) => m.key === key)?.name ?? key : t.desk.cofounder) }) : null;
    const roomPart = live ? { taskOf: taskOf?.((id) => `/contacts?c=${encodeURIComponent(on.contact.key)}${p ? "&p=1" : ""}&task=${id}`), ctx, company: workspace.name, base: await origin(), timeZone: workspace.timezone, guests: room ? await roomGuests(workspace.id, room.id) : [] } : null;
    return <ContactPage x={x} t={t} team={team} locale={locale} on={on} privacy={privacy} room={roomPart} />;
  }

  const relation = (CONTACT_RELATIONS as readonly string[]).includes(r ?? "") ? r : undefined;
  // Organisations have no relation of their own as often as not, so they get a filter of their own and are never left uncounted.
  const orgs = r === "orgs";
  const offset = Math.max(Number(o) || 0, 0);
  const query = q?.trim() ?? "";
  const [counts, page, suggested, recent] = await Promise.all([
    contactCounts(workspace.id),
    query ? contactFind(workspace.id, query, { limit: 100 }).then((contacts) => ({ contacts, more: false })) : contactList(workspace.id, { relation, ...(orgs ? { kind: "organization" as const } : {}), offset, limit: PAGE }),
    query || relation || orgs || offset ? null : contactSuggestions(workspace.id),
    query || relation || orgs || offset ? [] : contactsFromMailRecent(workspace.id),
  ]);
  const here = (p: { r?: string; o?: number }) => {
    const sp = new URLSearchParams();
    if (p.r) sp.set("r", p.r);
    if (p.o) sp.set("o", String(p.o));
    const s = sp.toString();
    return s ? `/contacts?${s}` : "/contacts";
  };

  return (
    <Page
      title={x.title}
      hint={x.hint}
    >
      {recent.length > 0 && <FromMail x={x} people={recent} />}
      {suggested && (suggested.unknown.length > 0 || suggested.doubles.length > 0) && <Suggestions x={x} t={t} s={suggested} />}
      {counts.total === 0 ? (
        <Empty>{x.empty}</Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <Status>{query ? x.found(page.contacts.length, query) : x.status(counts.total, counts.organizations)}{!query && counts.restricted > 0 && ` ${x.restrictedCount(counts.restricted)}`}</Status>
          <div className="flex flex-col gap-3">
            <form className="flex min-w-0 gap-2">
              <input name="q" defaultValue={query} className="field" placeholder={x.search} aria-label={x.search} />
              <button className="btn shrink-0">{t.common.search}</button>
            </form>
            <nav className="flex flex-wrap gap-1.5 text-sm">
              <Link href={here({})} aria-current={!relation && !orgs && !query ? "true" : undefined} className={`rounded-md border px-2.5 py-1 ${!relation && !orgs && !query ? "border-ink text-ink" : "border-line text-mute hover:text-ink"}`}>{x.all} <span className="tabular-nums">{counts.total}</span></Link>
              {CONTACT_RELATIONS.filter((k) => counts.byRelation[k]).map((k) => (
                <Link key={k} href={here({ r: k })} aria-current={k === relation ? "true" : undefined} className={`rounded-md border px-2.5 py-1 ${k === relation ? "border-ink text-ink" : "border-line text-mute hover:text-ink"}`}>{x.relation[k]} <span className="tabular-nums">{counts.byRelation[k]}</span></Link>
              ))}
              {counts.organizations > 0 && <Link href={here({ r: "orgs" })} aria-current={orgs ? "true" : undefined} className={`rounded-md border px-2.5 py-1 ${orgs ? "border-ink text-ink" : "border-line text-mute hover:text-ink"}`}>{x.orgs} <span className="tabular-nums">{counts.organizations}</span></Link>}
            </nav>
          </div>
          {page.contacts.length === 0 ? (
            <Empty>{x.found(0, query)}</Empty>
          ) : (
            <Group title={relation ? x.relation[relation] : orgs ? x.orgs : x.all}>
              {page.contacts.map((p) => <ContactRow key={p.key} x={x} p={p} />)}
            </Group>
          )}
          {page.more && <div><Link href={here({ r: orgs ? "orgs" : relation, o: offset + PAGE })} className="btn">{x.more}</Link></div>}
        </div>
      )}
    </Page>
  );
}

/** Who came into the book from mail by themselves this week, behind a click, each to undo: taken out, they do not come back. */
function FromMail({ x, people }: { x: X; people: Awaited<ReturnType<typeof contactsFromMailRecent>> }) {
  return (
    <details className="mb-3 rounded-lg border border-line px-3 py-2">
      <summary className="cursor-pointer text-sm">{x.fromMail(people.length)}</summary>
      <p className="mt-2 text-xs text-mute">{x.fromMailHint} <Link href="/settings#contacts-mail" className="underline underline-offset-4 hover:text-accent">{x.fromMailSettings}</Link></p>
      <ul className="mt-3 max-h-96 divide-y divide-line overflow-y-auto border-y border-line text-sm">
        {people.map((p) => (
          <li key={p.key} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate"><Link href={`/contacts?c=${encodeURIComponent(p.key)}`} className="underline underline-offset-4 hover:text-accent">{p.name}</Link>{p.email && p.email !== p.name && <span className="text-mute"> · {p.email}</span>}</span>
            <ActionForm action={removeContact} success={x.undone}>
              <input type="hidden" name="key" value={p.key} />
              <button className="btn shrink-0">{x.undo}</button>
            </ActionForm>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** What the book could take over, behind a click: counted by the platform, taken over by the human one at a time. */
function Suggestions({ x, t, s }: { x: X; t: Dict; s: Awaited<ReturnType<typeof contactSuggestions>> }) {
  return (
    <details className="mb-6 rounded-lg border border-line px-3 py-2">
      <summary className="cursor-pointer text-sm">{x.suggestions(s.unknown.length + s.doubles.length)}</summary>
      <div className="mt-3 flex flex-col gap-4">
        {s.unknown.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="text-xs font-medium">{x.unknownSenders}</h3>
            <ul className="divide-y divide-line border-y border-line text-sm">
              {s.unknown.map((u) => (
                <li key={u.email} className="flex flex-wrap items-center gap-2 py-2">
                  <ActionForm action={saveContact} success={t.common.created} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{u.email}</span>
                    <span className="text-xs text-mute">{x.mails(u.mails)}</span>
                    <input type="hidden" name="email" value={u.email} />
                    <input name="name" required maxLength={200} defaultValue={u.name} placeholder={x.fName} aria-label={x.fName} className="field w-44" />
                    <button className="btn shrink-0">{x.take}</button>
                  </ActionForm>
                  <ActionForm action={dismissSender} success={t.common.saved}>
                    <input type="hidden" name="email" value={u.email} />
                    <button title={x.neverHint} className="btn shrink-0">{x.never}</button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </div>
        )}
        {s.doubles.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="text-xs font-medium">{x.doubles}</h3>
            <ul className="divide-y divide-line border-y border-line text-sm">
              {s.doubles.map((d) => (
                <li key={`${d.a.key}|${d.b.key}`} className="flex flex-wrap items-center gap-2 py-2">
                  <Link href={`/contacts?c=${encodeURIComponent(d.a.key)}`} className="underline underline-offset-4 hover:text-accent">{d.a.name}</Link>
                  <span className="text-mute">·</span>
                  <Link href={`/contacts?c=${encodeURIComponent(d.b.key)}`} className="underline underline-offset-4 hover:text-accent">{d.b.name}</Link>
                  <span className="flex-1 text-xs text-mute">{x.why[d.why]}</span>
                  <ActionForm action={mergeContacts} success={x.mergedDone}>
                    <input type="hidden" name="keep" value={d.a.key} /><input type="hidden" name="drop" value={d.b.key} />
                    <button className="btn shrink-0">{x.mergeThem}</button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

function ContactRow({ x, p }: { x: X; p: ContactBrief }) {
  const sub = [p.position, "organization" in p ? p.organization : undefined].filter(Boolean).join(" · ") || p.email || p.phone || (p.kind === "organization" ? x.kind.organization : null);
  return <Row title={p.name} sub={sub} href={`/contacts?c=${encodeURIComponent(p.key)}`} right={p.relations.length ? <Tag hideOnPhone>{p.relations.map((r) => x.relation[r] ?? r).join(", ")}</Tag> : undefined} />;
}

type On = Awaited<ReturnType<typeof contactConnected>>;

/**
 * The room on a contact: the team's lines about them, the guests the founder let in from outside with the message
 * to send each, and inviting one more. A guest's AI reads and writes in this room and nowhere else.
 */
function ContactRoom({ x, t, contactKey, locale, part }: { x: X["room"]; t: Dict; contactKey: string; locale: "en" | "de"; part: RoomPart }) {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[11px] uppercase tracking-wider text-mute">{x.title}</h2>
      <Room ctx={part.ctx} on={{ kind: "contact", key: contactKey }} t={t} locale={locale} timeZone={part.timeZone} intro={x.intro} guests={part.guests.map((g) => g.name)} taskOf={part.taskOf} />
      {part.guests.length > 0 && (
        <Group title={x.guests}>
          {part.guests.map((g) => {
            const url = `${part.base}/api/mcp/i/${g.code}`;
            return (
              <Row key={g.id} title={g.name} sub={g.email} right={<span className="text-xs text-mute">{g.acceptedAt ? x.accepted(day(g.acceptedAt)) : x.waiting}</span>}>
                <div className="flex flex-col gap-3 text-sm">
                  <CopyField wrap label={x.message} value={x.text(part.company, url, g.email)} copy={t.common.copy} />
                  {!part.ctx.readOnly && (
                    <ActionForm action={revokeInvitation} success={x.revoked}>
                      <input type="hidden" name="id" value={g.id} />
                      <button className="btn px-2 py-1 text-xs text-danger">{x.revoke}</button>
                    </ActionForm>
                  )}
                </div>
              </Row>
            );
          })}
        </Group>
      )}
      {!part.ctx.readOnly && (
        <details>
          <summary className="btn inline-flex list-none [&::-webkit-details-marker]:hidden">{x.invite}</summary>
          <ActionForm action={inviteToRoom} success={x.created} reset className="mt-3 flex flex-col gap-3 text-sm">
            <input type="hidden" name="contact" value={contactKey} />
            <p className="text-xs text-mute">{x.inviteHint}</p>
            <label className="flex flex-col gap-1">
              <span className="font-medium">{x.email}</span>
              <input name="email" type="email" required maxLength={320} autoComplete="off" className="field" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">{x.name}</span>
              <input name="name" maxLength={60} placeholder={x.namePh} className="field" />
            </label>
            <div><button className="btn-primary">{x.create}</button></div>
          </ActionForm>
        </details>
      )}
    </section>
  );
}

type Privacy = { plan: Awaited<ReturnType<typeof subjectPlan>>; mentions: Awaited<ReturnType<typeof subjectMentions>> };

type RoomPart = { taskOf?: TaskOf; ctx: Ctx; company: string; base: string; timeZone: string; guests: Awaited<ReturnType<typeof roomGuests>> };

function ContactPage({ x, t, team, locale, on, privacy, room }: { x: X; t: Dict; team: Team; locale: "en" | "de"; on: On | null; privacy: Privacy | null; room: RoomPart | null }) {
  const contact = on?.contact;
  const back = <Link href="/contacts" className="text-sm text-mute underline underline-offset-4 hover:text-ink">← {x.back}</Link>;
  if (!contact) return <Page title={x.title} read><div className="flex flex-col gap-4">{back}<Empty>{x.notFound}</Empty></div></Page>;
  if (contact.erasedAt) return <Page title={x.erased} read><div className="flex flex-col gap-4">{back}<Status>{x.erasedOn(contact.erasedAt.toISOString().slice(0, 10))}</Status></div></Page>;
  if (contact.restrictedUntil) {
    return (
      <Page title={contact.name} read>
        <div className="flex flex-col gap-4">
          {back}
          <Status>{x.restrictedTill(contact.restrictedUntil)}</Status>
          <div><a href={`/api/contacts/export?c=${encodeURIComponent(contact.key)}`} className="btn text-xs">{x.exportData}</a></div>
        </div>
      </Page>
    );
  }
  const member = (key: string) => team.find((m) => m.key === key)?.name ?? key;
  const hint = [contact.position, contact.organization?.name].filter(Boolean).join(" · ") || x.kind[contact.kind];
  return (
    <Page title={contact.name} hint={hint} read>
      <div className="flex flex-col gap-6">
        {back}
        <dl className="grid gap-3 sm:grid-cols-2">
          {contact.organization && <Fact label={x.organization}><Link href={`/contacts?c=${encodeURIComponent(contact.organization.key)}`} className="underline underline-offset-4 hover:text-accent">{contact.organization.name}</Link></Fact>}
          <Fact label={x.fRelations}>{contact.relations.length ? contact.relations.map((r) => x.relation[r] ?? r).join(", ") : "–"}</Fact>
          {contact.address && <Fact label={x.fAddress}><span className="whitespace-pre-wrap">{contact.address}</span></Fact>}
          {contact.website && <Fact label={x.fWebsite}><a href={contact.website} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-accent">{contact.website.replace(/^https?:\/\//, "")}</a></Fact>}
          {contact.channel && <Fact label={x.fChannel}>{x.channel[contact.channel] ?? contact.channel}</Fact>}
          <Fact label={x.lookedAfter}>{contact.roleKeys.length ? contact.roleKeys.map(member).join(", ") : <span className="text-mute">{x.nobody}</span>}</Fact>
        </dl>
        {contact.note && <p className="whitespace-pre-wrap text-sm text-mute">{contact.note}</p>}

        <section className="flex flex-col gap-2">
          <h2 className="text-[11px] uppercase tracking-wider text-mute">{x.ids}</h2>
          {contact.ids.length === 0 ? (
            <p className="text-sm text-mute">{x.noIds}</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line text-sm">
              {contact.ids.map((i) => (
                <li key={`${i.kind}:${i.value}`} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="w-20 shrink-0 text-xs text-mute">{x.idKind[i.kind] ?? i.kind}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{i.value}</span>
                  {i.primary ? <Tag tone="strong">{x.primary}</Tag> : (
                    <ActionForm action={saveContactId} success={t.common.saved}>
                      <input type="hidden" name="key" value={contact.key} /><input type="hidden" name="kind" value={i.kind} /><input type="hidden" name="value" value={i.value} /><input type="hidden" name="primary" value="1" />
                      <button className="text-xs text-mute underline underline-offset-4 hover:text-ink">{x.makePrimary}</button>
                    </ActionForm>
                  )}
                  <ActionForm action={saveContactId} success={t.common.removed}>
                    <input type="hidden" name="key" value={contact.key} /><input type="hidden" name="kind" value={i.kind} /><input type="hidden" name="value" value={i.value} /><input type="hidden" name="remove" value="1" />
                    <button className="text-xs text-danger underline underline-offset-4">{x.removeId}</button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={saveContactId} success={t.common.added} reset className="flex flex-wrap gap-2">
            <input type="hidden" name="key" value={contact.key} />
            <select name="kind" defaultValue="email" aria-label={x.ids} className="field w-32">{CONTACT_ID_KINDS.map((k) => <option key={k} value={k}>{x.idKind[k]}</option>)}</select>
            <input name="value" required maxLength={320} placeholder={x.addIdPh} aria-label={x.addIdPh} autoComplete="off" className="field min-w-0 flex-1" />
            <button className="btn shrink-0">{x.addId}</button>
          </ActionForm>
        </section>

        {contact.kind === "organization" && (
          contact.people.length ? (
            <Group title={x.people}>{contact.people.map((p) => <ContactRow key={p.key} x={x} p={p} />)}</Group>
          ) : (
            <p className="text-sm text-mute">{x.noPeople}</p>
          )
        )}

        {on && <Connected x={x} on={on} locale={locale} />}

        {room && <ContactRoom x={x.room} t={t} contactKey={contact.key} locale={locale} part={room} />}

        <NoteToAi about={{ kind: "contact", key: contact.key }} t={t.noteToAi} voice={t.voice} />

        <details>
          <summary className="btn inline-flex list-none [&::-webkit-details-marker]:hidden">{x.edit}</summary>
          <ActionForm action={saveContact} success={t.common.saved} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="key" value={contact.key} />
            <ContactFields x={x} team={team} contact={contact} />
            <div><button className="btn">{x.save}</button></div>
          </ActionForm>
        </details>

        {privacy && <PrivacyPart x={x} t={t} contactKey={contact.key} privacy={privacy} />}

        <Expert label={t.common.expert}>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
            <span>{x.key}: <code className="font-mono">{contact.key}</code></span>
            <Link href={`/journal?ref=${encodeURIComponent(`contact:${contact.key}`)}`} className="underline underline-offset-4 hover:text-ink">{x.history}</Link>
            {contact.kind === "person" && !privacy && <Link href={`/contacts?c=${encodeURIComponent(contact.key)}&p=1`} className="underline underline-offset-4 hover:text-ink">{x.openPrivacy}</Link>}
          </p>
          <ActionForm action={mergeContacts} success={x.mergedDone} reset className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
            <input type="hidden" name="keep" value={contact.key} />
            <p className="text-xs text-mute">{x.mergeHint}</p>
            <div className="flex flex-wrap gap-2">
              <input name="drop" required maxLength={320} placeholder={x.mergePh} aria-label={x.mergePh} autoComplete="off" className="field min-w-0 flex-1" />
              <button className="btn shrink-0 text-xs">{x.mergeInto}</button>
            </div>
          </ActionForm>
          <ActionForm action={removeContact} success={x.removed} className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
            <input type="hidden" name="key" value={contact.key} />
            <p className="text-xs text-mute">{x.removeHint}</p>
            <Reason label={t.common.reason} />
            <div><button className="btn px-2 py-1 text-xs text-danger">{x.remove}</button></div>
          </ActionForm>
        </Expert>
      </div>
    </Page>
  );
}

/** The details of a contact as one flat form (rule 5). A new one also takes its first email and phone; more are added on its page. */
function ContactFields({ x, team, contact }: { x: X; team: Team; contact?: ContactFull }) {
  const label = "flex flex-col gap-1 text-sm";
  const chip = "block rounded-md border border-line px-2 py-1 text-xs text-mute peer-checked:border-ink peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-accent";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{x.fName}<input name="name" required maxLength={200} defaultValue={contact?.name} placeholder={x.fNamePh} className="field" /></label>
        <label className={label}>{x.fKind}<select name="kind" defaultValue={contact?.kind ?? "person"} className="field">{(["person", "organization"] as const).map((k) => <option key={k} value={k}>{x.kind[k]}</option>)}</select></label>
        <label className={label}>{x.fOrganization}<input name="organization" maxLength={200} defaultValue={contact?.organization?.name} placeholder={x.fOrganizationPh} className="field" /></label>
        <label className={label}>{x.fPosition}<input name="position" maxLength={120} defaultValue={contact?.position} placeholder={x.fPositionPh} className="field" /></label>
        {!contact && <label className={label}>{x.fEmail}<input name="email" type="email" maxLength={320} autoComplete="off" className="field" /></label>}
        {!contact && <label className={label}>{x.fPhone}<input name="phone" type="tel" maxLength={40} placeholder={x.fPhonePh} autoComplete="off" className="field" /></label>}
      </div>
      <fieldset className="text-sm">
        <legend className="mb-1.5 text-xs text-mute">{x.fRelations}</legend>
        <div className="flex flex-wrap gap-1.5">
          {CONTACT_RELATIONS.map((k) => (
            <label key={k} className="cursor-pointer">
              <input type="checkbox" name="relation" value={k} defaultChecked={contact?.relations.includes(k)} className="peer sr-only" />
              <span className={chip}>{x.relation[k]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>{x.fAddress}<textarea name="address" rows={2} maxLength={500} defaultValue={contact?.address} className="field" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{x.fWebsite}<input name="website" type="url" maxLength={300} defaultValue={contact?.website} placeholder="https://" className="field" /></label>
        <label className={label}>{x.fChannel}<select name="channel" defaultValue={contact?.channel ?? ""} className="field">{(["", ...CONTACT_CHANNELS] as const).map((k) => <option key={k} value={k}>{x.channel[k]}</option>)}</select></label>
      </div>
      <label className={label}>{x.fNote}<textarea name="note" rows={2} maxLength={4000} defaultValue={contact?.note} className="field" /></label>
      {team.length > 0 && (
        <fieldset className="text-sm">
          <legend className="mb-1.5 text-xs text-mute">{x.fTeam}</legend>
          <div className="flex flex-wrap gap-1.5">
            {team.map((m) => (
              <label key={m.key} className="cursor-pointer">
                <input type="checkbox" name="role" value={m.key} defaultChecked={contact?.roleKeys.includes(m.key)} className="peer sr-only" />
                <span className={chip}>{m.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}

/** What hangs on a contact, each part only where there is something: read, never configured here. */
function Connected({ x, on, locale }: { x: X; on: On; locale: "en" | "de" }) {
  const day = (d: Date) => d.toLocaleDateString(locale === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  const link = "underline underline-offset-4 hover:text-accent";
  const parts = [
    on.roles.length > 0 && (
      <Part key="roles" title={x.roles}>
        {on.roles.map((r) => (
          <li key={`${r.contract}:${r.key}`} className="flex gap-2 py-1.5">
            <span className="w-28 shrink-0 truncate text-xs text-mute">{r.contract}</span>
            <Link href={`/books/doc?c=${encodeURIComponent(r.contract)}&k=${encodeURIComponent(r.key)}`} className={`min-w-0 truncate ${link}`}>{r.key}</Link>
          </li>
        ))}
      </Part>
    ),
    on.items.length > 0 && (
      <Part key="items" title={x.items}>
        {on.items.map((i) => <li key={i.id} className="py-1.5"><Link href={`/desk?v=${i.direction === "to_human" ? "need" : "mine"}`} className={link}>{i.title}</Link></li>)}
      </Part>
    ),
    on.projects.length > 0 && (
      <Part key="projects" title={x.projects}>
        {on.projects.map((p) => <li key={p.id} className="flex gap-2 py-1.5"><Link href="/projects" className={`min-w-0 flex-1 truncate ${link}`}>{p.title}</Link>{p.due && <span className="text-xs text-mute">{p.due}</span>}</li>)}
      </Part>
    ),
    on.mail.length > 0 && (
      <Part key="mail" title={x.mail}>
        {on.mail.map((m) => (
          <li key={m.id} className="flex gap-2 py-1.5">
            <span className="w-24 shrink-0 text-xs text-mute">{day(m.date)}</span>
            <span className="w-8 shrink-0 text-xs text-mute">{m.direction === "in" ? x.mailIn : x.mailOut}</span>
            <Link href={`/mail?m=${encodeURIComponent(m.id)}`} className={`min-w-0 truncate ${link}`}>{m.subject || "–"}</Link>
          </li>
        ))}
      </Part>
    ),
    on.documents.length > 0 && (
      <Part key="documents" title={x.documents}>
        {on.documents.map((d) => <li key={d.id} className="py-1.5"><Link href={`/documents?d=${d.id}`} className={link}>{d.title}</Link></li>)}
      </Part>
    ),
    on.files.length > 0 && (
      <Part key="files" title={x.files}>
        {on.files.map((f) => <li key={f.id} className="py-1.5"><a href={`/api/files/${f.id}`} className={link}>{f.name}</a></li>)}
      </Part>
    ),
  ].filter(Boolean);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[11px] uppercase tracking-wider text-mute">{x.onIt}</h2>
      {parts.length ? <div className="grid gap-4 sm:grid-cols-2">{parts}</div> : <p className="text-sm text-mute">{x.nothingOn}</p>}
    </section>
  );
}

/** A person's rights under data protection law: what is kept about them to hand over, and their erasure. */
function PrivacyPart({ x, t, contactKey, privacy: { plan, mentions } }: { x: X; t: Dict; contactKey: string; privacy: Privacy }) {
  return (
    <Part title={x.privacy}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-mute">{x.privacyHint}</p>
        <div><a href={`/api/contacts/export?c=${encodeURIComponent(contactKey)}`} className="btn text-xs">{x.exportData}</a></div>
        <div className="flex flex-col gap-2">
          <h3 className="text-xs text-mute">{x.mentions}</h3>
          <p className="text-xs text-mute">{x.mentionsHint}</p>
          {mentions.length === 0 ? <p className="text-xs text-mute">{x.noMentions}</p> : (
            <ul className="divide-y divide-line border-y border-line">
              {mentions.map((m) => (
                <li key={`${m.kind}:${m.id}`} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="w-20 shrink-0 text-xs text-mute">{x.mentionKind[m.kind] ?? m.kind}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {m.kind === "document" ? <Link href={`/documents?d=${encodeURIComponent(m.id)}`} className="underline underline-offset-4 hover:text-accent">{m.title}</Link> : m.title}
                  </span>
                  {m.kind === "journal" && (
                    <ActionForm action={shredEntry} success={x.shredded}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="text-xs text-danger underline underline-offset-4">{x.shred}</button>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <ActionForm action={eraseContact} success={plan.restrictUntil ? t.common.saved : x.erased} className="flex flex-col gap-2 border-t border-line pt-3">
          <input type="hidden" name="key" value={contactKey} />
          <input type="hidden" name="word" value={x.eraseWord} />
          <p className="text-xs text-mute">{plan.restrictUntil ? x.eraseKept(plan.kept.length, plan.restrictUntil) : x.erasePlan(plan)}</p>
          <label className="flex flex-col gap-1 text-xs text-mute">
            {x.eraseConfirm(x.eraseWord)}
            <input name="confirm" required autoComplete="off" className="field" />
          </label>
          <div><button className="btn px-2 py-1 text-xs text-danger">{x.erase}</button></div>
        </ActionForm>
      </div>
    </Part>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-xs font-medium">{title}</h3>
      <ul className="divide-y divide-line border-y border-line text-sm">{children}</ul>
    </div>
  );
}
