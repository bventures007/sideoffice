import { permanentRedirect } from "next/navigation";
import { localePrefix } from "@/i18n";

/** The office as one picture became the landing page; its old address leads there. */
export default async function SimplePage() {
  permanentRedirect(`${await localePrefix()}/`);
}
