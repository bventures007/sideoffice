import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PAGE_WRAP, PublicFooter, PublicHeader } from "@/components/Public";
import { getI18n, localePrefix } from "@/i18n";
import "./landing.css";

/** An address that leads nowhere: the public header and footer, one sentence and the way home, in the landing page's look. */
export default async function NotFound() {
  const { t } = await getI18n();
  const p = await localePrefix();
  const x = t.simple.notFound;
  return (
    <div className="landing">
      <PublicHeader />
      <main className={`${PAGE_WRAP} pb-32 pt-24`}>
        <p className="soft text-sm">404</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{x.title}</h1>
        <p className="mt-5 max-w-[34em] text-lg leading-relaxed soft">{x.text}</p>
        <p className="mt-10 flex flex-wrap items-center gap-6">
          <Link href={`${p}/`} className="cta">{x.home} <ArrowRight size={18} strokeWidth={2.25} /></Link>
          <Link href={`${p}/docs`} className="plain">{x.docs}</Link>
        </p>
      </main>
      <PublicFooter path="/" />
    </div>
  );
}
