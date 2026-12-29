import Link from "next/link";
import { PAGE_WRAP, PublicFooter, PublicHeader } from "@/components/Public";
import { Analytics } from "@/components/Analytics";
import { localePrefix } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import "@/app/landing.css";

/** A plain reading page in the landing page's paper palette, for legal texts and the public documentation. */
export async function LegalPage({ title, back, backHref, path, children }: { title: string; locale: Locale; back: string; /** Without the language prefix. */ backHref?: string; /** This page's own path, for the language links. */ path: string; children: React.ReactNode }) {
  const p = await localePrefix();
  return (
    <div className="landing">
      <PublicHeader />
      <main className={`${PAGE_WRAP} pb-24 pt-12`}>
        <h1 className="text-3xl font-medium">{title}</h1>
        <div className="mt-8 flex max-w-[68ch] flex-col gap-4 leading-relaxed [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-medium">{children}</div>
        <p className="mt-14"><Link href={`${p}${backHref ?? ""}` || "/"} className="plain text-sm">{back}</Link></p>
      </main>
      <PublicFooter path={path} />
      <Analytics />
    </div>
  );
}
