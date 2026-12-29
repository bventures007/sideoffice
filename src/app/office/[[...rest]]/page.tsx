import { permanentRedirect } from "next/navigation";
import { localePrefix } from "@/i18n";

/** The office pages became the landing page; their old addresses lead there. */
export default async function OfficePage() {
  permanentRedirect(`${await localePrefix()}/`);
}
