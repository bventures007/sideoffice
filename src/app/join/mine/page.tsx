import { redirect } from "next/navigation";
import { Mark } from "@/components/Mark";
import { companyOffer } from "@/core/ops";
import { getI18n } from "@/i18n";
import { getUser } from "@/lib/session";
import { mineDecline, mineTake } from "./actions";

export const metadata = { robots: { index: false } };

/**
 * Someone signed in with the address a further company was opened for (rule 43): who opened it, that they keep full
 * access, and a yes or no. Never taken over unasked: the address was typed by someone else.
 */
export default async function MinePage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const offer = await companyOffer(user);
  if (!offer) redirect("/desk");
  const { t } = await getI18n();
  const x = t.companies.join;
  const by = offer.byEmail && offer.by ? `${offer.by} (${offer.byEmail})` : (offer.byEmail ?? offer.by ?? "?");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-6 flex justify-center"><Mark size={36} /></div>
      <div className="card flex flex-col gap-4 text-sm">
        <h1 className="text-lg font-medium">{x.title(offer.company)}</h1>
        <p>{x.lead(by, user.email ?? "")}</p>
        <p className="text-mute">{offer.adds ? x.adds : x.keeps}</p>
        <div className="flex flex-wrap gap-2">
          <form action={mineTake}><input type="hidden" name="company" value={offer.workspaceId} /><button className="btn-primary">{x.take}</button></form>
          <form action={mineDecline}><input type="hidden" name="company" value={offer.workspaceId} /><button className="btn">{x.decline}</button></form>
        </div>
      </div>
    </main>
  );
}
