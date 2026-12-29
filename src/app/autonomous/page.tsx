import { permanentRedirect } from "next/navigation";
import { localePrefix } from "@/i18n";

/** The blueprint page was folded into the landing page; its old address leads there. */
export default async function AutonomousPage() {
  permanentRedirect(`${await localePrefix()}/`);
}
