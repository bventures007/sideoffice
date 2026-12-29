import Link from "next/link";
import { Mark } from "@/components/Mark";
import { coachInvite, coachInviteRefusal } from "@/core/ops";
import { getI18n } from "@/i18n";
import { getUser } from "@/lib/session";
import { joinSwitch, joinTake } from "./actions";

export const metadata = { robots: { index: false } };

/**
 * The link a coach sends (rule 41): the company prepared for this person, what the coach keeps once it is theirs, and
 * one button to take it over. Signing in comes first and returns here; the code alone opens nothing.
 */
export default async function JoinPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ code }, { error }] = await Promise.all([params, searchParams]);
  const { t } = await getI18n();
  const x = t.coach.join;
  const [inv, user] = await Promise.all([coachInvite(code), getUser()]);
  const shell = (children: React.ReactNode) => (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-6 flex justify-center"><Mark size={36} /></div>
      <div className="card flex flex-col gap-4 text-sm">{children}</div>
    </main>
  );
  if (!inv) return shell(<p>{x.gone}</p>);
  const refusal = user ? coachInviteRefusal(inv.seat, user) : null;
  const hidden = <input type="hidden" name="code" value={code} />;
  return shell(
    <>
      <div>
        <h1 className="text-lg font-medium">{x.title(inv.company)}</h1>
        <p className="mt-2 text-mute">{x.lead(inv.seat.coachName, inv.company)}</p>
      </div>
      <div>
        <p>{x.keeps(inv.seat.coachName)}</p>
        <ul className="mt-2 list-disc pl-5">{inv.seat.areas.map((a) => <li key={a}>{t.accessScope.areas[a] ?? a}</li>)}</ul>
        <p className="mt-2 text-mute">{x.writes}</p>
        <p className="mt-1 text-mute">{x.after}</p>
      </div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!user ? (
        <Link href={`/login?next=${encodeURIComponent(`/join/${code}`)}`} className="btn-primary self-start">{x.signIn}</Link>
      ) : refusal ? (
        <>
          <p role="alert" className="text-danger">{refusal === "other_address" ? x.other(inv.seat.inviteEmail) : x.unverified}</p>
          <form action={joinSwitch}>{hidden}<button className="btn">{t.common.signOut}</button></form>
        </>
      ) : (
        <>
          <p className="text-xs text-mute">{x.newOnly}</p>
          <form action={joinTake}>{hidden}<button className="btn-primary">{x.take}</button></form>
        </>
      )}
    </>,
  );
}
