import { BRAND } from "@/core/brand";
import Link from "next/link";
import { ArrivalLink } from "@/components/ArrivalLink";
import { LegalPage } from "@/components/LegalPage";
import { LIB_TEXT, libFill, libraryIndex } from "@/docs/library";
import { getLocale, localePrefix } from "@/i18n";
import { legal } from "@/i18n/legal";
import { publicMeta } from "@/lib/public";

export async function generateMetadata() {
  const locale = await getLocale();
  return publicMeta("/library", `${LIB_TEXT.title[locale]} · ${BRAND}`, libFill(LIB_TEXT.lead[locale]));
}

export default async function LibraryPage() {
  const locale = await getLocale();
  const p = await localePrefix();
  const x = LIB_TEXT;
  const lib = libraryIndex(locale);
  return (
    <LegalPage title={x.title[locale]} locale={locale} back={legal(locale).back} path="/library">
      <p>{libFill(x.lead[locale])}</p>
      <section>
        <h2>{x.first[locale]}</h2>
        <p className="mt-2 text-sm opacity-70">{x.firstLead[locale]}</p>
        <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5">
          {lib.first.map((st) => <li key={st.key}>{st.text}</li>)}
        </ol>
      </section>
      <section>
        <h2>{x.craft[locale]}</h2>
        <p className="mt-2 text-sm opacity-70">{x.craftLead[locale]}</p>
        <ul className="mt-3 flex flex-col gap-1">
          {lib.craft.map((c) => <li key={c.key} className="font-medium">{c.title}</li>)}
        </ul>
      </section>
      {lib.areas.map((a) => (
        <section key={a.title}>
          <h2>{a.title}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {a.skills.map((s) => (
              <li key={s.key}>
                <Link href={`${p}/library/${s.key}`} className="plain font-medium">{s.name}</Link>
                {s.standard && <span className="ml-2 text-xs opacity-60">{x.standard[locale]}</span>}
                <span className="block text-sm opacity-70">{s.summary}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2>{x.rules[locale]}</h2>
        <p className="mt-2 text-sm opacity-70">{x.rulesLead[locale]}</p>
        <ul className="mt-3 flex flex-col gap-3">
          {lib.rules.map((r) => (
            <li key={r.key}>
              <span className="font-medium">{r.title}{r.value && ` ${r.value}`}</span>
              {r.enforced && <span className="ml-2 text-xs opacity-60">{x.enforced[locale]}</span>}
              <span className="block text-sm opacity-70">{r.text}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>{x.contracts[locale]}</h2>
        <p className="mt-2 text-sm opacity-70">{x.contractsLead[locale]}</p>
        <ul className="mt-3 flex flex-col gap-3">
          {lib.contracts.map((c) => (
            <li key={c.name}>
              <span className="font-medium">{c.title}</span>
              <span className="block text-sm opacity-70">{x.fields[locale]}: {c.fields.join(", ")}</span>
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-6"><ArrivalLink href="/login" className="plain font-medium">{x.cta[locale]}</ArrivalLink></p>
    </LegalPage>
  );
}
