import { BRAND } from "@/core/brand";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SUPPORT_KEYS, supportKeyList, supportPeopleList, supportPerson } from "@/core/ops";
import { SupportKeyMaker } from "@/components/SupportKeyMaker";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { origin } from "@/lib/origin";
import { adminEmails, getUser } from "@/lib/session";
import { supportKeyDrop, supportMark, supportUnmark } from "../actions";

export const metadata = { title: `Support keys · ${BRAND}`, robots: { index: false, follow: false } };

/**
 * Keys for the debug address (rule 27): for the operators, and for the people they marked for support. Each makes their
 * own here, signed in with an address the sign-in provider vouches for. To anyone else this address does not exist.
 */
export default async function SupportKeysPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getUser();
  const me = user?.verified ? await supportPerson(user.email, adminEmails()) : null;
  if (!me) notFound();
  const { locale, t } = await getI18n();
  const x = t.admin.keys;
  const [keys, people, base] = await Promise.all([supportKeyList(me.admin ? null : me.email), me.admin ? supportPeopleList() : Promise.resolve([]), origin()]);
  const error = (await searchParams).error;
  const day = (d: Date | null) => (d ? d.toLocaleString(intlLocale(locale), { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }) : "–");
  const now = new Date();

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10 text-sm">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-medium">{x.title}</h1>
        <Link href={me.admin ? "/admin" : "/desk"} className="text-mute hover:text-ink">{t.admin.back}</Link>
      </div>
      <p className="mt-1 text-mute">{x.hint(me.name, SUPPORT_KEYS.days)}</p>

      <section className="mt-8 flex flex-col gap-3">
        <h2 className="text-base font-medium">{x.yours}</h2>
        <SupportKeyMaker t={{ label: x.label, labelHint: x.labelHint, make: x.make, once: x.once, key: x.key, copy: x.copy }} />
        <p className="text-mute">{x.use}</p>
        <code className="block overflow-x-auto rounded-lg border border-line bg-panel p-3 text-xs">{`curl -H "X-Support-Key: ${SUPPORT_KEYS.prefix}…" ${base}/api/admin/debug`}</code>
      </section>

      <section className="mt-10 flex flex-col gap-3">
        <h2 className="text-base font-medium">{me.admin ? x.allKeys : x.yourKeys} ({keys.length})</h2>
        {keys.length === 0 ? <p className="text-mute">{x.noKeys}</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {keys.map((k) => {
              const holds = !k.revokedAt && k.expiresAt > now;
              return (
                <li key={k.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{k.label} <span className="font-normal text-mute">· {k.name}{me.admin ? ` · ${k.email}` : ""}</span></p>
                    <p className="text-mute">{x.line(day(k.createdAt), day(k.expiresAt), day(k.lastUsedAt))}</p>
                  </div>
                  {holds ? (
                    <form action={supportKeyDrop}>
                      <input type="hidden" name="id" value={k.id} />
                      <button className="btn text-danger">{x.revoke}</button>
                    </form>
                  ) : <span className="text-mute">{k.revokedAt ? x.revoked(day(k.revokedAt)) : x.expired}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {me.admin && (
        <section className="mt-10 flex flex-col gap-3">
          <h2 className="text-base font-medium">{x.people} ({people.length})</h2>
          <p className="text-mute">{x.peopleHint}</p>
          {error && <p role="alert" className="text-danger">{error}</p>}
          {people.length > 0 && (
            <ul className="divide-y divide-line border-y border-line">
              {people.map((p) => (
                <li key={p.email} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2">
                  <p className="min-w-0 truncate"><span className="font-medium">{p.name}</span> <span className="text-mute">· {p.email} · {x.addedBy(p.addedBy, day(p.addedAt))}</span></p>
                  <form action={supportUnmark}>
                    <input type="hidden" name="email" value={p.email} />
                    <button className="btn text-danger">{x.unmark}</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={supportMark} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1"><span className="text-mute">{x.email}</span><input name="email" type="email" required className="field py-1" /></label>
            <label className="flex flex-col gap-1"><span className="text-mute">{x.name}</span><input name="name" required maxLength={60} className="field py-1" /></label>
            <button className="btn-primary">{x.mark}</button>
          </form>
        </section>
      )}
    </main>
  );
}
