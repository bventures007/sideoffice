import { ArrowDown, ArrowRight, Plus, Star } from "lucide-react";
import { notFound } from "next/navigation";
import { Analytics } from "@/components/Analytics";
import { PublicFooter, PublicHeader } from "@/components/Public";
import { sourceUrl } from "@/core/source-code";
import { getI18n } from "@/i18n";
import { publicMeta } from "@/lib/public";
import "../landing.css";
import "../home.css";
import "../story.css";
import { CopyLine } from "../CopyLine";
import "./open-source.css";

export async function generateMetadata() {
  const { t } = await getI18n();
  return sourceUrl() ? publicMeta("/open-source", t.openSource.meta.title, t.openSource.meta.description) : {};
}

/** Running the office oneself: how to start it, what differs from the hosted one, and the way to the code. There only while `SOURCE_URL` says where that is. */
export default async function OpenSourcePage() {
  const { t } = await getI18n();
  const source = sourceUrl()?.replace(/\/$/, "");
  if (!source) notFound();
  const o = t.openSource;
  const { start, compare } = o;
  const star = <a href={source} target="_blank" rel="noreferrer" className="h-btn"><Star size={18} aria-hidden />{o.star}</a>;
  return (
    <div className="home st os">
      <PublicHeader here="source" />
      <main>
        <section className="h-wrap os-hero">
          <p className="h-kicker">{o.nav} · AGPL-3.0</p>
          <h1 className="h-h2">{o.h1}</h1>
          <p className="h-text">{o.lead}</p>
          <div className="h-act">{star}<a href="#start" className="h-btn h-btn-ghost">{o.toStart}<ArrowDown size={16} aria-hidden /></a></div>
        </section>

        <section id="start" className="h-wrap h-section">
          <div className="h-head"><div><p className="h-kicker">{start.kicker}</p><h2 className="h-h3">{start.h2}</h2></div><p className="h-side">{start.side}</p></div>
          <CopyLine wrap value={`git clone ${source} sideoffice\ncd sideoffice\n./docker/start.sh`} copy={start.copy} copied={start.copied} />
          <ol className="os-steps">{start.steps.map(([name, text], i) => <li key={name} className="h-card"><span aria-hidden>{i + 1}</span><h3>{name}</h3><p>{text}</p></li>)}</ol>
          <a href={`${source}/blob/main/docs/SELF-HOSTING.md`} target="_blank" rel="noreferrer" className="h-link">{start.guide}<ArrowRight size={16} aria-hidden /></a>
        </section>

        <section className="h-wrap h-section">
          <div className="h-head"><div><p className="h-kicker">{compare.kicker}</p><h2 className="h-h3">{compare.h2}</h2></div><p className="h-side">{compare.side}</p></div>
          <table className="os-table">
            <thead><tr><td /><th scope="col">{compare.here}</th><th scope="col">{compare.own}</th></tr></thead>
            <tbody>{compare.rows.map(([what, here, own]) => <tr key={what}><th scope="row">{what}</th><td data-label={compare.here}>{here}</td><td data-label={compare.own}>{own}</td></tr>)}</tbody>
          </table>
          <div><h3 className="os-move">{o.move.h2}</h3><p className="h-text">{o.move.text}</p></div>
        </section>

        <section className="h-wrap h-section h-faq">
          <h2 className="h-h3">{o.faq.h2}</h2>
          <div>{o.faq.items.map(([q, a]) => <details key={q} className="h-faq-item"><summary>{q}<Plus size={18} aria-hidden /></summary><p>{a}</p></details>)}</div>
        </section>

        <section className="h-close os-close">
          <div className="h-wrap h-close-in">
            <h2 className="h-h2">{o.close.h2}</h2>
            <div className="h-act">{star}<a href={`${source}/issues`} target="_blank" rel="noreferrer" className="h-btn h-btn-ghost">{o.close.issues}</a></div>
          </div>
        </section>
      </main>
      <div className="landing"><PublicFooter path="/open-source" /></div>
      <Analytics />
    </div>
  );
}
