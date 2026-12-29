import Link from "next/link";
import { ArrivalLink } from "@/components/ArrivalLink";
import { ArrowDown, ArrowRight, ArrowUpDown, CalendarDays, ChartNoAxesColumn, Check, MessageSquare, Plus, ScrollText } from "lucide-react";
import type { ReactNode } from "react";
import { Analytics } from "@/components/Analytics";
import { PublicFooter, PublicHeader } from "@/components/Public";
import { BRAND } from "@/core/brand";
import { appUrl } from "@/core/channels";
import { appCode, StoreLine } from "@/components/MobileApps";
import { getI18n, localePrefix } from "@/i18n";
import { publicMeta } from "@/lib/public";
import "../landing.css";
import "../home.css";
import "../story.css";
import { CopyLine } from "../CopyLine";
import { PlanCards } from "../PlanCards";
import { StoryPhone } from "../StoryPhone";

/** Our public Chief of Staff template in Grok Bot: one click imports it there. */
const TEMPLATE_URL = "https://x.ai/bot/adcanoZGoy0YbpIBS7fyP";
/** How many questions of each group of the FAQ stand on this page; the rest is in the documentation. */
const ASKED = [7, 2];
/** The stage drawn as the bottleneck in step 5, counted from 0. */
const BOTTLENECK = 2;

/**
 * "How it works" (rule 23): the playbook. First how someone builds a one-person business with Grok Bot (the trap of too
 * few or too many bots, then five steps, each with a drawn excerpt), then what the office does underneath as the desk the
 * bots share, the price and the questions. The real example is vanmigo, told without figures of its own here; everything
 * else drawn is an invented software company and says so.
 */
export async function generateMetadata() {
  const { t } = await getI18n();
  return publicMeta("/how-it-works", t.story.howPage.meta.title, t.story.howPage.meta.description);
}

/** A section head: kicker and headline on the left, a paragraph on the right. */
function Head({ h2, side, kicker }: { h2: string; side?: string; kicker?: string }) {
  return (
    <div className="h-head">
      <div>
        {kicker && <p className="h-kicker">{kicker}</p>}
        <h2 className="h-h3">{h2}</h2>
      </div>
      {side && <p className="h-side">{side}</p>}
    </div>
  );
}

/** One step of the playbook: its number, a tag where it has one, and the heading. */
function Step({ n, label, tag, h, children }: { n: number; label: string; tag?: string; h: string; children?: ReactNode }) {
  return (
    <div>
      <p className="hw-step-no"><span className="st-no" aria-hidden>{n}</span><span className="sr-only">{label} {n}</span>{tag && <span>{tag}</span>}</p>
      <h3>{h}</h3>
      {children}
    </div>
  );
}

/** The three ways to cut the work, as dots: one bot for all, far too many, a few under one lead. */
function Dots({ kind }: { kind: number }) {
  const few = [40, 100, 160];
  return (
    <svg viewBox="0 0 200 88" className="hw-dots" fill="currentColor" stroke="currentColor" aria-hidden>
      {kind === 0 && <circle cx="100" cy="44" r="30" fillOpacity=".35" strokeDasharray="4 5" />}
      {kind === 1 && Array.from({ length: 18 }, (_, i) => {
        const [x, y] = [20 + (i % 6) * 32, 16 + Math.floor(i / 6) * 28];
        return <g key={i}><circle cx={x} cy={y} r="6" />{i % 6 < 5 && <path d={`M${x + 6} ${y}h20`} strokeOpacity=".5" />}{i < 12 && <path d={`M${x} ${y + 6}v16`} strokeOpacity=".5" />}</g>;
      })}
      {kind === 2 && <>{few.map((x) => <g key={x}><path d={`M100 20L${x} 66`} strokeWidth="2" /><circle cx={x} cy="66" r="13" /></g>)}<circle cx="100" cy="20" r="13" /></>}
    </svg>
  );
}

export default async function HowItWorks() {
  const { t } = await getI18n();
  const p = await localePrefix();
  const s = t.simple;
  const { close, faq } = s;
  const app = t.mobileApp;
  // The questions as structured data too, so search engines and language models read them as questions and answers.
  const asked = faq.groups.flatMap(([, items], i) => items.slice(0, ASKED[i]));
  const faqLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: asked.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };

  const h = t.story.howPage;
  const { stack, trap, own, steps, coach, desk } = h;
  const add = `${p}/with/grok#setup`;

  return (
    <div className="home st">
      <PublicHeader here="how" />

      <section id="top" className="h-wrap st-hero">
        <div>
          <p className="h-kicker">{h.kicker}</p>
          <h1 className="h-h2 st-h1">{h.h1}</h1>
          <p className="h-text st-lead">{h.lead}</p>
          <div className="st-add">
            <Link href={add} className="st-add-btn"><Plus size={20} strokeWidth={2.5} aria-hidden />{t.story.common.add.button}</Link>
            <a href="#steps" className="hw-to">{h.toSteps} <ArrowDown size={16} aria-hidden /></a>
          </div>
        </div>
        <figure className="hw-stack" aria-label={stack.label}>
          <span className="hw-you">{stack.you}</span>
          <ArrowUpDown size={18} aria-hidden />
          <div className="hw-layer">
            <p><b>{t.landing.withAi.names.grok}</b></p>
            <div className="hw-team">
              {[stack.lead, ...stack.bots].map(([name, what]) => <div key={name}><b>{name}</b><small>{what}</small></div>)}
            </div>
          </div>
          <ArrowUpDown size={18} aria-hidden />
          <div className="hw-layer is-desk">
            <p><b>{BRAND}</b> · {stack.desk}</p>
            <ul className="hw-chips">{stack.parts.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </figure>
      </section>

      <section id="sweet-spot" className="h-wrap h-section">
        <Head kicker={trap.kicker} h2={trap.h2} side={trap.side} />
        <div className="hw-three">
          {trap.cards.map(([tag, title, text], i) => (
            <article key={tag} className={`h-card ${i === 2 ? "is-sweet" : ""}`}><Dots kind={i} /><p className="hw-tag">{tag}</p><h3>{title}</h3><p>{text}</p></article>
          ))}
        </div>
      </section>

      <section id="end-to-end" className="h-wrap h-section">
        <Head kicker={own.kicker} h2={own.h2} side={own.side} />
        <div className="hw-versus">
          {[own.people, own.agent].map(([name, what], i) => (
            <figure key={name} className={i ? "is-one" : undefined}>
              <figcaption><b>{name}</b> {what}</figcaption>
              <ol>{own.parts.map((x) => <li key={x}>{x}</li>)}</ol>
            </figure>
          ))}
        </div>
        <div className="hw-doubts">{own.doubts.map(([q, a]) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}</div>
        <div>
          <h3 className="hw-sub">{own.examplesH}</h3>
          <div className="hw-own">
            {own.examples.map(([where, title, does]) => (
              <article key={where} className="h-card"><p className="hw-where">{where}</p><h4>{title}</h4><ol>{does.map((x) => <li key={x}>{x}</li>)}</ol></article>
            ))}
          </div>
        </div>
        <div className="hw-limits"><h3 className="hw-sub">{own.closeH}</h3><p className="h-text">{own.close}</p></div>
      </section>

      <section id="steps" className="h-wrap h-section">
        <Head kicker={steps.kicker} h2={steps.h2} side={steps.side} />
        <ol className="hw-steps">
          <li className="hw-split">
            <Step n={1} label={steps.label} h={steps.staff.h}><p className="h-text">{steps.staff.text}</p></Step>
            <div className="hw-pair">
              <figure className="hw-brief">
                <figcaption><MessageSquare size={16} aria-hidden /> {steps.staff.card}</figcaption>
                <dl>{steps.staff.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              </figure>
              <p className="h-caption">{steps.example}</p>
            </div>
            <aside className="hw-starter">
              <div>
                <p className="h-kicker">{steps.staff.starter.label}</p>
                <h4>{steps.staff.starter.h}</h4>
                <p>{steps.staff.starter.text}</p>
              </div>
              <a href={TEMPLATE_URL} target="_blank" rel="noopener noreferrer" className="h-btn">{steps.staff.starter.button} <ArrowRight size={18} aria-hidden /></a>
            </aside>
          </li>
          <li>
            <Step n={2} label={steps.label} h={steps.process.h}><p className="h-text">{steps.process.text}</p><Link href={`${p}/#case`} className="h-link">{steps.process.link} <ArrowRight size={16} aria-hidden /></Link></Step>
            <div className="hw-three hw-bots">
              {steps.process.bots.map(([name, what, does, why]) => (
                <article key={name} className="h-card">
                  <h4>{name}</h4>
                  <p>{what}</p>
                  <ul>{does.map((x) => <li key={x}><Check size={16} strokeWidth={2.4} aria-hidden /><span>{x}</span></li>)}</ul>
                  <p className="hw-why">{why}</p>
                </article>
              ))}
            </div>
            <aside className="hw-tip">
              <div><p className="h-kicker">{steps.process.tipLabel}</p><h4>{steps.process.tipH}</h4></div>
              <ol>{steps.process.tip.map(([what, how]) => <li key={what}><b>{what}</b> {how}</li>)}</ol>
            </aside>
          </li>
          <li className="hw-split">
            <Step n={3} label={steps.label} h={steps.mail.h}><p className="h-text">{steps.mail.text}</p><p className="h-text">{steps.mail.more}</p></Step>
            <div className="hw-pair">
              <figure className="hw-brief is-times">
                <figcaption><ScrollText size={16} aria-hidden /> {steps.mail.card}</figcaption>
                <dl>{steps.mail.rows.map(([k, v]) => <div key={v}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              </figure>
              <p className="h-caption">{steps.example}</p>
            </div>
          </li>
          <li className="hw-split">
            <Step n={4} label={steps.label} h={steps.numbers.h}><p className="h-text">{steps.numbers.text}</p><p className="h-text">{steps.numbers.more}</p></Step>
            <div className="hw-pair">
              <figure className="hw-brief is-three">
                <figcaption><ChartNoAxesColumn size={16} aria-hidden /> {steps.numbers.figuresCard}</figcaption>
                <dl>{steps.numbers.figures.map(([k, v, goal]) => <div key={k}><dt>{k}</dt><dd><b>{v}</b></dd><dd>{goal}</dd></div>)}</dl>
              </figure>
              <figure className="hw-brief is-three is-cal">
                <figcaption><CalendarDays size={16} aria-hidden /> {steps.numbers.calendarCard}</figcaption>
                <dl>{steps.numbers.calendar.map(([day, what, who]) => <div key={day}><dt>{day}</dt><dd>{what}</dd><dd>{who}</dd></div>)}</dl>
              </figure>
              <p className="h-caption">{steps.example}</p>
            </div>
          </li>
          <li>
            <Step n={5} label={steps.label} tag={steps.journey.tag} h={steps.journey.h}><p className="h-text">{steps.journey.text}</p></Step>
            <ol className="hw-stages" aria-label={steps.journey.card}>
              {steps.journey.stages.map(([name, what], i) => <li key={name} className={i === BOTTLENECK ? "is-narrow" : undefined}><b>{name}</b><small>{what}</small>{i === BOTTLENECK && <em>{steps.journey.narrow}</em>}</li>)}
            </ol>
          </li>
        </ol>
      </section>

      <section id="coach" className="h-wrap">
        <div className="hw-coach hw-split">
          <div>
            <p className="h-kicker">{coach.kicker}</p>
            <h2 className="h-h3">{coach.h2}</h2>
            <p className="h-text">{coach.text}</p>
            <p className="h-text">{coach.more}</p>
          </div>
          <div className="hw-chat">
            <p>{coach.label}</p>
            <ul>{[...coach.says, coach.reply].map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
      </section>

      <section id="desk" className="h-wrap h-section">
        <Head kicker={desk.kicker} h2={desk.h2} side={desk.side} />
        <div className="hw-desk">
          <div className="st-phone-col">
            <StoryPhone start="decide" tabs={s.app.tabs} t={{ ...t.story.phone, ...h.phone }} />
            <p className="h-small st-center">{t.story.common.try}</p>
            <p className="h-caption st-center">{desk.example}</p>
          </div>
          <div className="hw-cards">
            {desk.cards.map(([title, text], i) => (
              <article key={title} className={`h-card ${i === 0 ? "is-wide" : i === 3 ? "is-wide is-now" : ""}`}>
                <h3>{title}</h3>
                <p>{text}</p>
                {i === 0 && <><CopyLine value={`${appUrl()}/api/mcp`} copy={desk.copy} copied={desk.copied} /><Link href={add} className="h-link">{desk.link} <ArrowRight size={16} aria-hidden /></Link></>}
              </article>
            ))}
          </div>
        </div>
        <div id="stays" className="hw-data">
          <div><h3>{desk.data.h}</h3><p className="h-text">{desk.data.text}</p></div>
          <p className="hw-links">
            <Link href={`${p}/dpa`} className="h-link">{desk.data.dpa} <ArrowRight size={16} aria-hidden /></Link>
            <Link href={`${p}/privacy`} className="h-link">{desk.data.privacy} <ArrowRight size={16} aria-hidden /></Link>
          </p>
        </div>
      </section>

      <section id="pricing" className="h-wrap h-section">
        <Head kicker={t.landing.pricing.nav} h2={t.landing.pricing.h2} side={t.landing.pricing.lead} />
        <PlanCards t={t.landing.pricing} />
        <Link href={`${p}/pricing`} className="h-link">{t.landing.pricing.more} <ArrowRight size={14} aria-hidden /></Link>
      </section>

      <section id="pricing-cta" className="h-close">
        <div className="h-wrap h-close-in">
          <div>
            <h2 className="h-h2">{h.close}</h2>
            <p className="h-text">{close.lead}</p>
            <p className="h-small">{close.by}</p>
          </div>
          <div className="h-act">
            <ArrivalLink href="/login" className="h-btn">{h.closeCta}</ArrivalLink>
            <a href={TEMPLATE_URL} target="_blank" rel="noopener noreferrer" className="h-btn h-btn-ghost">{steps.staff.starter.button}</a>
          </div>
          <div id="app" className="h-stores">
            <div className="h-qr" role="img" aria-label={app.scan} dangerouslySetInnerHTML={{ __html: await appCode() }} />
            <p className="h-small">
              {app.scan}<br />
              <StoreLine t={t} className="h-link" />
            </p>
          </div>
        </div>
      </section>

      <section id="faq" className="h-wrap h-section h-faq">
        <h2 className="h-h3">{faq.h2}</h2>
        <div className="st-faq">
          {asked.map(([q, a]) => (
            <details key={q} className="h-faq-item">
              <summary>{q}<Plus size={18} aria-hidden /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <Link href={`${p}/docs`} className="h-link">{t.landing.nav.docsFull} <ArrowRight size={16} aria-hidden /></Link>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd).replace(/</g, "\\u003c") }} />
      </section>

      <div className="landing"><PublicFooter path="/how-it-works" /></div>
      <Analytics />
    </div>
  );
}
