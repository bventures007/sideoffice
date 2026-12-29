import { BRAND } from "@/core/brand";
import { ArrivalLink } from "@/components/ArrivalLink";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/LegalPage";
import { LIB_TEXT, skillView } from "@/docs/library";
import { getLocale } from "@/i18n";
import { publicMeta } from "@/lib/public";

type Props = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Props) {
  const { key } = await params;
  const v = skillView(key, await getLocale());
  return v ? publicMeta(`/library/${key}`, `${v.name} · ${BRAND}`, v.summary) : {};
}

export default async function SkillPage({ params }: Props) {
  const { key } = await params;
  const locale = await getLocale();
  const v = skillView(key, locale);
  if (!v) notFound();
  const x = LIB_TEXT;
  return (
    <LegalPage title={v.name} locale={locale} back={x.all[locale]} backHref="/library" path={`/library/${key}`}>
      <p className="text-lg">{v.summary}</p>
      <p className="text-sm opacity-70">{v.area} · {x.runs[locale]}: {v.trigger}{v.standard && ` · ${x.standard[locale]}`}</p>
      <h2>{x.steps[locale]}</h2>
      {v.intro.map((t) => <p key={t}>{t}</p>)}
      <ol className="flex list-decimal flex-col gap-2 pl-5">{v.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p className="text-sm opacity-60">{x.note[locale]}</p>
      {v.rules.length > 0 && (
        <>
          <h2>{x.rulesFor[locale]}</h2>
          <ul className="flex flex-col gap-3">
            {v.rules.map((r) => (
              <li key={r.title}>
                <span className="font-medium">{r.title}{r.value && ` ${r.value}`}</span>
                {r.enforced && <span className="ml-2 text-xs opacity-60">{x.enforced[locale]}</span>}
                <span className="block text-sm opacity-70">{r.text}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {v.kpis.length > 0 && (
        <>
          <h2>{x.kpis[locale]}</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5">{v.kpis.map((k) => <li key={k}>{k}</li>)}</ul>
        </>
      )}
      <p className="mt-6"><ArrivalLink href="/login" className="plain font-medium">{x.cta[locale]}</ArrivalLink></p>
    </LegalPage>
  );
}
