import Link from "next/link";
import { notFound } from "next/navigation";
import { Mark } from "@/components/Mark";
import { LOGIN, loginInvited } from "@/core/ops";
import { selfHost } from "@/core/self-host";
import { getI18n } from "@/i18n";
import { secureCookies } from "@/lib/session";
import { SelfHostLogin } from "../../SelfHostLogin";

export const metadata = { robots: { index: false }, referrer: "no-referrer" as const };

/** Where a link from the owner of a self-hosted server leads (rule 44): its person sets a password and is signed in. */
export default async function SetPasswordPage({ params }: { params: Promise<{ code: string }> }) {
  if (!selfHost()) notFound();
  const { code } = await params;
  const { t } = await getI18n();
  const x = t.login.selfHost;
  const email = await loginInvited(code);
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-8 flex flex-col items-center gap-3 text-center">
        <Mark size={36} />
        <h1 className="text-xl font-medium">{email ? x.setTitle : x.goneTitle}</h1>
        {!email && <p className="text-sm text-mute">{x.gone}</p>}
      </div>
      {email
        ? <SelfHostLogin set={{ code, email, min: LOGIN.minPassword }} secure={secureCookies()} t={{ email: t.login.email, password: x.setPassword(LOGIN.minPassword), failed: t.login.failed, selfHost: { wrong: x.wrong, wait: x.wait, needsHttps: x.needsHttps, forgot: x.setHint, gone: x.gone }, signIn: x.setButton }} />
        : <Link href="/login" className="btn justify-center">{t.common.signIn}</Link>}
    </main>
  );
}
