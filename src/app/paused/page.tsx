import { BRAND } from "@/core/brand";
import { redirect } from "next/navigation";
import { Mark } from "@/components/Mark";
import { ownWorkspace } from "@/core/ops";
import { getI18n } from "@/i18n";
import { getUser } from "@/lib/session";
import { logout } from "../(app)/actions";

export const metadata = { title: BRAND, robots: { index: false, follow: false } };

/**
 * Where someone lands whose account the operator has paused (`requireOwn` sends them here): a notice that
 * maintenance is under way and to get in touch with the operator, nothing of the app. Anyone else is sent on.
 */
export default async function PausedPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const { t } = await getI18n();
  const own = await ownWorkspace(user.id);
  if (!own?.pausedAt) redirect("/desk");
  const x = t.paused;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12 text-center">
      <div className="mb-6 flex justify-center"><Mark size={36} /></div>
      <h1 className="text-xl font-medium">{x.title}</h1>
      <p className="mt-4 text-mute">{x.text}</p>
      <p className="mt-4 text-mute">{x.contact}</p>
      <form action={logout} className="mt-10"><button className="text-sm text-mute hover:text-ink">{x.signOut}</button></form>
    </main>
  );
}
