import { redirect } from "next/navigation";
import { Mark } from "@/components/Mark";
import { getI18n } from "@/i18n";
import { legal } from "@/i18n/legal";
import { devAuth, getUser, secureCookies } from "@/lib/session";
import { safeNext } from "@/lib/next";
import { attributionOf, attributionParams } from "@/core/attribution";
import { STORY_PARAM, storyOf } from "@/core/story";
import { selfHost } from "@/core/self-host";
import { sourceUrl } from "@/core/source-code";
import { LoginForm } from "./LoginForm";
import { SelfHostLogin } from "./SelfHostLogin";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = await searchParams;
  // The story page someone comes from, and how their visit began, go along in the address to the page where the account is made.
  const story = storyOf(typeof asked[STORY_PARAM] === "string" ? asked[STORY_PARAM] : null);
  const came = new URLSearchParams([...(story ? [[STORY_PARAM, story]] : []), ...attributionParams(attributionOf((name) => asked[name], story))]);
  const next = safeNext(asked.next) ?? (came.size ? `/accept?${came}` : null);
  if (await getUser()) redirect(next ?? "/desk");
  const { locale, t } = await getI18n();
  const own = selfHost();
  const source = sourceUrl();
  const { selfHost: ownTexts, ...texts } = t.login;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-8 flex flex-col items-center gap-3 text-center">
        <Mark size={36} />
        <h1 className="text-xl font-medium">{own ? t.common.signIn : t.login.title}</h1>
      </div>
      {own ? <SelfHostLogin next={next} secure={secureCookies()} t={{ email: t.login.email, password: t.login.password, failed: t.login.failed, selfHost: { wrong: ownTexts.wrong, wait: ownTexts.wait, needsHttps: ownTexts.needsHttps, forgot: ownTexts.forgot }, signIn: t.common.signIn }} /> : (
        <LoginForm devAuth={devAuth} next={next} t={{ ...texts, signIn: t.common.signIn }} />
      )}
      {!own && <p className="mt-10 flex justify-center gap-6 text-xs text-mute">
        {/* Plain links, each a full page load: the public pages count visits, and that must not run on into the app. */}
        {(["imprint", "privacy", "terms"] as const).map((key) => <a key={key} href={`/${key}`} className="hover:text-ink">{legal(locale).footer[key]}</a>)}
      </p>}
      {source && <p className="mt-6 text-center text-xs text-mute"><a href={source} target="_blank" rel="noreferrer" className="hover:text-ink">{t.common.source}</a></p>}
    </main>
  );
}
