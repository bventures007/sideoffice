import { BRAND } from "@/core/brand";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocBody } from "@/components/DocBody";
import { LegalPage } from "@/components/LegalPage";
import { DOC_TEXT, docFor } from "@/docs";
import { getLocale } from "@/i18n";
import { publicMeta } from "@/lib/public";

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props) {
  const { page } = await params;
  const doc = await docFor(page, await getLocale());
  return doc ? publicMeta(`/docs/${page}`, `${doc.title} · ${BRAND}`, doc.lead) : {};
}

export default async function DocPage({ params }: Props) {
  const locale = await getLocale();
  const doc = await docFor((await params).page, locale);
  if (!doc) notFound();
  const x = DOC_TEXT;
  return (
    <LegalPage title={doc.title} locale={locale} back={x.all[locale]} backHref="/docs" path={`/docs/${doc.key}`}>
      <DocBody doc={doc} open labels={{ short: x.short[locale], detail: x.detail[locale], detailHint: x.detailHint[locale], tools: x.tools[locale], reads: x.reads[locale], changes: x.changes[locale] }} />
      {doc.path && <p className="mt-4 text-sm"><Link href={doc.path} className="plain">{x.openInApp[locale]}</Link></p>}
    </LegalPage>
  );
}
