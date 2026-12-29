import Link from "next/link";
import { Inbox, Paperclip, Search, Send, SlidersHorizontal, X } from "lucide-react";
import { MailMark, mailState } from "@/components/MailMark";
import { Empty, Page, format } from "@/components/ui";
import { JournalLens } from "@/components/JournalLens";
import { lensCheck } from "../lens-check";
import { mailAppContacts, mailAppList, mailAppThread, mailImportStatus, mailSentBy, type MailSender } from "@/core/ops";
import { ActionForm } from "@/components/ActionForm";
import { sentByMe } from "../actions";
import { mailboxesOf } from "@/core/mail";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { requireWorkspace } from "@/lib/session";

type Params = { a?: string; q?: string; who?: string; after?: string; before?: string; files?: string; bulk?: string; d?: string; v?: string; p?: string; m?: string; check?: string };

/** The part of an address line a person reads: the name if there is one, else the address. */
const nameOf = (line: string) => {
  const first = line.split(",")[0]?.trim() ?? "";
  const named = /^"?([^"<]+?)"?\s*<[^>]+>$/.exec(first);
  return named ? named[1] : first;
};

/**
 * The mail archive: the archived mailboxes, to read. A list with search and filters, the people written with most,
 * and one conversation with what the journal holds about it. No data of its own; the one thing it writes is the
 * founder's "That was me" on a sent mail nobody is known to have sent (`mailSentByFounder`).
 */
export default async function MailAppPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { workspace } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.mailApp;
  const mo = t.desk.mailsOut;
  // Who sent a mail, in everyday words: you, an AI by its name, else unknown with the program the mail names.
  const senderOf = (sd: MailSender | undefined) => (!sd ? "" : sd.by === "unknown" ? (sd.mailer ? mo.unknownWith(sd.mailer) : mo.unknown) : `${x.sentBy} ${sd.by === "you" ? mo.you : sd.name}`);
  const sp = await searchParams;
  const day = new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
  const stamp = new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const [boxes, imports] = await Promise.all([mailboxesOf(workspace.id), mailImportStatus(workspace.id)]);
  const accounts = [...new Set([...imports.map((i) => i.account), ...boxes.map((b) => b.email)])];
  const account = accounts.includes(sp.a ?? "") ? sp.a : undefined;
  const dir = sp.d === "in" || sp.d === "out" || sp.d === "open" ? sp.d : undefined;
  const filters = { a: account, q: sp.q, who: sp.who, after: sp.after, before: sp.before, files: sp.files, bulk: sp.bulk, d: dir };
  const href = (next: Partial<Params>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, v: sp.v, ...next })) if (v) params.set(k, String(v));
    const s = params.toString();
    return s ? `/mail?${s}` : "/mail";
  };

  const checked = sp.check ? await lensCheck("mail", workspace.id, t.lens) : null;
  const withCheck = (h: string) => `${h}${h.includes("?") ? "&" : "?"}check=1`;
  const lens = (here: string) => <JournalLens texts={t.lens} what={t.lens.what.mail} checkHref={withCheck(here)} findings={checked?.findings} />;

  if (!imports.length) return <Page title={t.nav.mail} hint={x.hint}><div className="mt-6"><Empty>{x.noArchive} <Link href="/sources?new=mail" className="underline underline-offset-4">→</Link></Empty></div></Page>;

  // One conversation.
  if (sp.m) {
    const thread = await mailAppThread(workspace.id, sp.m);
    const senders = thread ? await mailSentBy(workspace.id, thread.messages.filter((m) => m.direction === "out").map((m) => m.providerId)) : new Map<string, MailSender>();
    return (
      <Page title={thread?.subject || x.noSubject} hint={thread ? `${thread.account} · ${x.thread(thread.messages.length)}` : undefined}>
        {lens(href({ m: sp.m }))}
        <Link href={href({ m: undefined })} className="text-sm text-mute underline underline-offset-4 hover:text-ink">← {x.back}</Link>
        {!thread ? (
          <div className="mt-6"><Empty>{x.notFound}</Empty></div>
        ) : (
          <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,48rem)_16rem]">
            <div className="flex flex-col gap-3">
              {thread.messages.map((msg) => (
                <article key={msg.id} className={`rounded-xl border border-line p-4 ${msg.direction === "out" ? "bg-mine text-on-mine" : "bg-panel"}`}>
                  <header className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{msg.direction === "out" ? x.to(nameOf(msg.to)) : nameOf(msg.from)}</span>
                    <span className="text-xs text-mute">{stamp.format(msg.date)}</span>
                  </header>
                  <p className="mt-1 break-all text-xs text-mute">{msg.direction === "out" ? msg.to : msg.from}{msg.cc && ` · cc ${msg.cc}`}</p>
                  {msg.direction === "out" && senders.get(msg.providerId) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
                      <span>{senderOf(senders.get(msg.providerId))}</span>
                      {senders.get(msg.providerId)!.by === "unknown" && (
                        <ActionForm action={sentByMe} success={x.byMeDone}>
                          <input type="hidden" name="mail" value={msg.providerId} />
                          <button className="underline underline-offset-4 hover:text-ink">{x.byMe}</button>
                        </ActionForm>
                      )}
                    </div>
                  )}
                  <div className="mt-3 whitespace-pre-wrap break-words text-sm">{msg.text}</div>
                  {msg.attachments.length > 0 && (
                    <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-mute">
                      <Paperclip size={12} aria-hidden /> {x.files}:{" "}
                      {msg.attachments.map((a) => (
                        <a key={a.position} href={`/api/mail/attachment?m=${msg.id}&i=${a.position}`} className="rounded border border-line px-1.5 py-0.5 hover:text-ink" title={x.download}>
                          {a.name} <span className="text-mute">· {a.size >= 1048576 ? `${f.num(Math.round(a.size / 104857.6) / 10)} MB` : `${f.num(Math.max(1, Math.round(a.size / 1024)))} kB`}</span>
                        </a>
                      ))}
                    </p>
                  )}
                </article>
              ))}
              <p className="text-xs text-mute">{x.cut}</p>
            </div>
            <aside className="flex flex-col gap-2 text-sm">
              <h2 className="font-medium">{x.journal}</h2>
              {thread.journal.length === 0 ? (
                <p className="text-mute">{x.journalNone}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {thread.journal.map((e) => (
                    <li key={e.id} className="border-l border-line pl-3">
                      <p>{e.summary}</p>
                      <p className="text-xs text-mute">{f.when(e.at)} · {f.actor(e.actor)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        )}
      </Page>
    );
  }

  const people = sp.v === "people";
  const [list, contacts] = await Promise.all([
    people ? null : mailAppList(workspace.id, { account, q: sp.q, who: sp.who, after: sp.after, before: sp.before, attachments: sp.files === "1", bulk: sp.bulk === "1", direction: dir === "in" || dir === "out" ? dir : undefined, unanswered: dir === "open", page: Number(sp.p) || 0 }),
    people ? mailAppContacts(workspace.id, account) : null,
  ]);
  const own = new Set(boxes.filter((b) => b.sends).map((b) => b.email));
  const listSenders = list ? await mailSentBy(workspace.id, list.messages.filter((m) => m.direction === "out").map((m) => m.providerId)) : new Map<string, MailSender>();
  const tab = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? "border-mute text-ink" : "border-line text-mute hover:text-ink"}`;
  const chip = (on: boolean) => `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${on ? "border-ink bg-ink text-bg" : "border-line text-mute hover:border-mute hover:text-ink"}`;
  const nowAt = new Date();
  const isoDay = (daysAgo: number) => new Date(nowAt.getTime() - daysAgo * 86400000).toISOString().slice(0, 10);
  const shortDay = (iso: string) => day.format(new Date(`${iso}T12:00:00Z`));
  const filtered = Boolean(sp.q || sp.who || sp.after || sp.before || sp.files || sp.bulk || dir);
  const status = imports.filter((i) => !account || i.account === account);

  return (
    <Page title={t.nav.mail} hint={x.hint}>
      {lens(href({ p: sp.p }))}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href={href({ a: undefined, p: undefined })} className={tab(!account)}>{x.all}</Link>
          {accounts.map((a) => (
            <Link key={a} href={href({ a, p: undefined })} className={tab(account === a)}>{a}{own.has(a) && <span className="text-mute"> · {x.own}</span>}</Link>
          ))}
        </div>
        <div className="flex gap-2">
          <Link href={href({ v: undefined, p: undefined })} className={tab(!people)}>{x.messages}</Link>
          <Link href={href({ v: "people", p: undefined })} className={tab(people)}>{x.contacts}</Link>
        </div>
      </div>

      {people ? (
        contacts!.length === 0 ? (
          <div className="mt-6"><Empty>{x.none}</Empty></div>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
            {contacts!.map((c) => (
              <li key={c.address}>
                <Link href={href({ v: undefined, who: c.address, p: undefined })} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 hover:bg-panel">
                  <span className="break-all">{c.address}</span>
                  <span className="text-xs text-mute">{x.contactLine(c.messages, c.sent)} · {x.last(day.format(new Date(c.last)))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          {/* One search field in the manner of a mail client; everything finer sits behind the sliders. */}
          <form action="/mail" className="relative mt-5">
            {account && <input type="hidden" name="a" value={account} />}
            {dir && <input type="hidden" name="d" value={dir} />}
            <div className="flex items-center gap-2 rounded-full border border-line bg-panel py-1 pr-1.5 pl-4 transition focus-within:border-mute">
              <Search size={18} className="shrink-0 text-mute" aria-hidden />
              <input name="q" type="search" defaultValue={sp.q} placeholder={x.searchAll} aria-label={x.searchAll} className="min-w-0 flex-1 bg-transparent py-2 text-base text-ink outline-none placeholder:text-mute" />
              {filtered && (
                <Link href={account ? `/mail?a=${encodeURIComponent(account)}` : "/mail"} title={x.clear} aria-label={x.clear} className="rounded-full p-2 text-mute hover:bg-bg hover:text-ink">
                  <X size={18} aria-hidden />
                </Link>
              )}
              <details className="group">
                <summary title={x.options} aria-label={x.options} className="cursor-pointer list-none rounded-full p-2 text-mute hover:bg-bg hover:text-ink group-open:bg-bg group-open:text-ink [&::-webkit-details-marker]:hidden">
                  <SlidersHorizontal size={18} aria-hidden />
                </summary>
                <div className="absolute inset-x-0 top-full z-20 mt-2 flex flex-col gap-4 rounded-2xl border border-line bg-panel p-5 text-sm shadow-xl">
                  <label className="grid gap-1.5 sm:grid-cols-[8rem_1fr] sm:items-center">
                    <span className="text-mute">{x.person}</span>
                    <input name="who" defaultValue={sp.who} placeholder={x.who} className="field" />
                  </label>
                  <div className="grid gap-1.5 sm:grid-cols-[8rem_1fr] sm:items-start">
                    <span className="text-mute sm:pt-2">{x.period}</span>
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input type="date" name="after" defaultValue={sp.after} aria-label={x.after} className="field date" />
                        <span className="text-mute">–</span>
                        <input type="date" name="before" defaultValue={sp.before} aria-label={x.before} className="field date" />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {([7, 30, 365] as const).map((n) => (
                          <Link key={n} href={href({ after: isoDay(n), before: undefined, p: undefined })} className={chip(sp.after === isoDay(n) && !sp.before)}>{x.lastDays(n)}</Link>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-[8rem_1fr] sm:items-center">
                    <span className="text-mute">{x.show}</span>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      <label className="flex items-center gap-2"><input type="checkbox" name="files" value="1" defaultChecked={sp.files === "1"} />{x.attachments}</label>
                      <label className="flex items-center gap-2"><input type="checkbox" name="bulk" value="1" defaultChecked={sp.bulk === "1"} />{x.bulk}</label>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
                    {filtered && <Link href={account ? `/mail?a=${encodeURIComponent(account)}` : "/mail"} className="text-mute underline underline-offset-4 hover:text-ink">{x.clear}</Link>}
                    <button className="btn-primary">{x.find}</button>
                  </div>
                </div>
              </details>
            </div>
          </form>

          {/* Quick filters and what is set, each one click to switch or take away. */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* Which way the mail went, and what still waits for an answer: one choice at a time. */}
            <span className="inline-flex overflow-hidden rounded-full border border-line text-sm">
              {([[undefined, x.dirAll], ["in", x.dirIn], ["out", x.dirOut], ["open", x.dirOpen]] as const).map(([d, label]) => (
                <Link key={label} href={href({ d, p: undefined })} className={`inline-flex items-center gap-1 px-3 py-1 transition ${dir === d ? "bg-ink text-bg" : "text-mute hover:text-ink"}`}>
                  {d === "in" && <Inbox size={14} aria-hidden />}
                  {d === "out" && <Send size={14} aria-hidden />}
                  {label}
                </Link>
              ))}
            </span>
            <Link href={href({ files: sp.files === "1" ? undefined : "1", p: undefined })} className={chip(sp.files === "1")}><Paperclip size={14} aria-hidden />{x.attachmentsChip}</Link>
            <Link href={href({ bulk: sp.bulk === "1" ? undefined : "1", p: undefined })} className={chip(sp.bulk === "1")}>{x.bulkChip}</Link>
            {sp.who && (
              <Link href={href({ who: undefined, p: undefined })} className={chip(true)} title={x.clear}>{x.personChip(sp.who)}<X size={14} aria-hidden /></Link>
            )}
            {(sp.after || sp.before) && (
              <Link href={href({ after: undefined, before: undefined, p: undefined })} className={chip(true)} title={x.clear}>
                {sp.after && sp.before ? `${shortDay(sp.after)} – ${shortDay(sp.before)}` : sp.after ? x.since(shortDay(sp.after)) : x.until(shortDay(sp.before!))}
                <X size={14} aria-hidden />
              </Link>
            )}
          </div>

          {list!.messages.length === 0 ? (
            <div className="mt-6"><Empty>{x.none}</Empty></div>
          ) : (
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
              {list!.messages.map((msg) => {
                const out = msg.direction === "out";
                // Where the conversation stands: mail in answered or not, mail out answered or not. Newsletters say nothing.
                const state = msg.bulk
                  ? null
                  : out
                    ? msg.replied ? { text: x.replied, tone: "text-ok" } : { text: x.noReply, tone: "text-mute" }
                    : msg.answered ? { text: x.answered, tone: "text-ok" } : { text: msg.readAt ? x.readUnanswered : x.unanswered, tone: "text-warn" };
                return (
                  <li key={msg.id}>
                    <Link href={href({ m: msg.id })} className={`flex gap-3 px-4 py-2.5 hover:bg-panel ${out ? "bg-mine/40" : ""}`}>
                      <MailMark state={mailState(msg)} label={`${out ? x.outgoing : x.incoming}${state ? ` · ${state.text}` : ""}`} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate font-medium">{out ? x.to(nameOf(msg.to)) : nameOf(msg.from)}</span>
                          <span className="shrink-0 text-xs text-mute">{day.format(msg.date)}</span>
                        </span>
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {msg.attachments.length > 0 && <Paperclip size={12} className="shrink-0 text-mute" aria-label={x.files} />}
                            <span className="truncate">{msg.subject || x.noSubject}</span>
                          </span>
                          {state && <span className={`shrink-0 text-xs ${state.tone}`}>{state.text}</span>}
                        </span>
                        <span className="truncate text-xs text-mute">{out && listSenders.get(msg.providerId) ? `${senderOf(listSenders.get(msg.providerId))} · ` : ""}{msg.snippet}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {(list!.page > 0 || list!.more) && (
            <div className="mt-3 flex justify-between text-sm">
              {list!.page > 0 ? <Link href={href({ p: String(list!.page - 1) })} className="text-mute underline underline-offset-4 hover:text-ink">← {x.prev}</Link> : <span />}
              {list!.more && <Link href={href({ p: String(list!.page + 1) })} className="text-mute underline underline-offset-4 hover:text-ink">{x.next} →</Link>}
            </div>
          )}
          <ul className="mt-6 flex flex-col gap-0.5 text-xs text-mute">
            <li>{x.stateNote}</li>
            {status.map((i) => (
              <li key={i.account}>{i.searchableFrom ? x.reaches(i.account, day.format(i.searchableFrom), !i.complete) : x.taking(i.account)}</li>
            ))}
          </ul>
        </>
      )}
    </Page>
  );
}
