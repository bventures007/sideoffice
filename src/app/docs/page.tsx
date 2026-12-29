import { BRAND } from "@/core/brand";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { DOC_TEXT, docIndex } from "@/docs";
import { LIB_TEXT } from "@/docs/library";
import { getLocale, localePrefix } from "@/i18n";
import { publicMeta } from "@/lib/public";
import { legal } from "@/i18n/legal";

export async function generateMetadata() {
  const locale = await getLocale();
  return publicMeta("/docs", `${DOC_TEXT.title[locale]} · ${BRAND}`, DOC_TEXT.lead[locale]);
}

export default async function DocsPage() {
  const locale = await getLocale();
  const p = await localePrefix();
  return (
    <LegalPage title={DOC_TEXT.title[locale]} locale={locale} back={legal(locale).back} path="/docs">
      <p>{DOC_TEXT.lead[locale]}</p>
      {docIndex(locale).map((g) => (
        <section key={g.key}>
          <h2>{g.title}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {g.pages.map((page) => (
              <li key={page.key}>
                <Link href={`${p}/docs/${page.key}`} className="plain font-medium">{page.title}</Link>
                <span className="block text-sm opacity-70">{page.lead}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-6"><Link href={`${p}/library`} className="plain font-medium">{LIB_TEXT.link[locale]}</Link></p>
    </LegalPage>
  );
}
