import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Consent } from "@/components/Consent";
import { Mark } from "@/components/Mark";
import { Toaster } from "@/components/Toaster";
import { companyOffer, termsAccepted } from "@/core/ops";
import { attributionOf, attributionParams } from "@/core/attribution";
import { STORY_PARAM, storyOf } from "@/core/story";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";
import { safeNext } from "@/lib/next";
import { getUser } from "@/lib/session";
import { logout } from "../(app)/actions";
import { acceptTerms } from "./actions";

export const metadata = { robots: { index: false } };

/**
 * The one step between signing in and the account: the person says they act for a business and agrees to the terms and
 * the data processing agreement (`requireOwn` sends everyone here who has not). The account is made with that yes.
 */
export default async function AcceptPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getUser();
  if (!user) redirect("/login");
  const asked = await searchParams;
  const next = safeNext(asked.next);
  const story = storyOf(typeof asked[STORY_PARAM] === "string" ? asked[STORY_PARAM] : null);
  if (await termsAccepted(user.id)) redirect(next ?? "/desk");
  const offer = await companyOffer(user);
  if (offer && !offer.adds) redirect("/join/mine");
  const x = legal(await getLocale()).consent;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-6 flex justify-center"><Mark size={36} /></div>
      <div className="card flex flex-col gap-4 text-sm">
        <h1 className="text-lg font-medium">{x.title}</h1>
        <p className="text-mute">{x.lead}</p>
        <ActionForm action={acceptTerms} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <input type="hidden" name={STORY_PARAM} value={story ?? ""} />
          {attributionParams(attributionOf((name) => asked[name], story)).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <Consent text={x.account} />
          <button className="btn-primary justify-center">{x.go}</button>
        </ActionForm>
      </div>
      <form action={logout} className="mt-6 text-center"><button className="text-sm text-mute hover:text-ink">{x.signOut}</button></form>
      <Toaster />
    </main>
  );
}
