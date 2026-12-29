import { LegalText } from "@/components/LegalText";
import { BRAND } from "@/core/brand";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";
import de from "@/i18n/legal-texts/dpa-de";
import en from "@/i18n/legal-texts/dpa-en";

export async function generateMetadata() {
  return { title: `${legal(await getLocale()).dpaTitle} · ${BRAND}` };
}

export default async function Page() {
  return <LegalText text={(await getLocale()) === "de" ? de : en} path="/dpa" />;
}
