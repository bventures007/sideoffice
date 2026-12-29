import { LegalPage } from "@/components/LegalPage";
import { OperatorAddress } from "@/components/Operator";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";
import { OPERATOR, operatorComplete } from "@/legal";

export default async function ImprintPage() {
  const locale = await getLocale();
  const t = legal(locale);
  const x = t.imprint;
  const rows: [string, string][] = [
    [x.labels.representedBy, OPERATOR.representedBy],
    [x.labels.register, OPERATOR.register],
    [x.labels.vatId, OPERATOR.vatId],
    [x.labels.contentResponsible, OPERATOR.contentResponsible],
  ];
  return (
    <LegalPage title={x.title} locale={locale} back={t.back} path="/imprint">
      {operatorComplete() ? (
        <>
          <OperatorAddress country={locale === "de" ? "Deutschland" : undefined} />
          <h2>{x.labels.contact}</h2>
          <p>
            {x.labels.email}: <a className="plain" href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
            {OPERATOR.phone && <><br />{x.labels.phone}: {OPERATOR.phone}</>}
          </p>
          {rows.filter(([, v]) => v).map(([label, value]) => (
            <div key={label}><h2>{label}</h2><p>{value}</p></div>
          ))}
          <h2>{x.disputes.title}</h2>
          {x.disputes.body.map((p) => <p key={p}>{p}</p>)}
        </>
      ) : (
        <p>{x.missing}</p>
      )}
    </LegalPage>
  );
}
