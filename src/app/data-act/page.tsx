import { LegalPage } from "@/components/LegalPage";
import { Markdown } from "@/components/Markdown";
import { BRAND } from "@/core/brand";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";

export async function generateMetadata() {
  return { title: `${legal(await getLocale()).dataAct.title} · ${BRAND}` };
}

/** What articles 26 and 28 of the EU Data Act ask a provider to say in public; the terms (section 15) lead here. */
export default async function DataActPage() {
  const locale = await getLocale();
  const x = legal(locale).dataAct;
  return (
    <LegalPage title={x.title} locale={locale} back={legal(locale).back} path="/data-act">
      <p className="soft text-sm">{x.updated}</p>
      {x.sections.map((s) => (
        <section key={s.title} className="flex flex-col gap-4">
          <h2>{s.title}</h2>
          {s.body.map((p) => <Markdown key={p} text={p} />)}
        </section>
      ))}
    </LegalPage>
  );
}
