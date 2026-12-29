import { LegalPage } from "@/components/LegalPage";
import { Markdown } from "@/components/Markdown";
import { OperatorAddress } from "@/components/Operator";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";
import { OPERATOR, operatorComplete } from "@/legal";

export default async function PrivacyPage() {
  const locale = await getLocale();
  const t = legal(locale);
  const x = t.privacy;
  const contact = OPERATOR.privacyEmail || OPERATOR.email;
  return (
    <LegalPage title={x.title} locale={locale} back={t.back} path="/privacy">
      <p className="soft text-sm">{x.updated}</p>
      <Markdown text={x.intro} />
      <h2>{x.controller}</h2>
      {operatorComplete() ? (
        <>
          <OperatorAddress country={locale === "de" ? "Deutschland" : undefined} />
          <p>{[[t.imprint.labels.representedBy, OPERATOR.representedBy], [t.imprint.labels.register, OPERATOR.register]].filter(([, v]) => v).map(([label, v]) => <span key={label} className="block">{label}: {v}</span>)}</p>
          <p>{x.contact}: <a className="plain" href={`mailto:${contact}`}>{contact}</a></p>
        </>
      ) : (
        <p>{x.missing}</p>
      )}
      {x.sections.map((s) => (
        <section key={s.title} className="flex flex-col gap-4">
          <h2>{s.title}</h2>
          {s.body.map((p) => <Markdown key={p} text={p} />)}
        </section>
      ))}
    </LegalPage>
  );
}
