import { LegalText } from "@/components/LegalText";
import { BRAND } from "@/core/brand";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";
import de from "@/i18n/legal-texts/terms-de";
import en from "@/i18n/legal-texts/terms-en";

export async function generateMetadata() {
  return { title: `${legal(await getLocale()).termsTitle} · ${BRAND}` };
}

export default async function Page() {
  return <LegalText text={(await getLocale()) === "de" ? de : en} path="/terms" />;
}
