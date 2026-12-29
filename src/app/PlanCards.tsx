import { ArrivalLink } from "@/components/ArrivalLink";
import { Check } from "lucide-react";
import type { Dict } from "@/i18n/en";

/**
 * The two packages side by side, the same on the pricing page and on "How it works": name, price, for whom in one
 * line, a few points and a button. Their numbers come from `PLANS`, so the page says what the platform counts.
 */
export function PlanCards({ t }: { t: Dict["landing"]["pricing"] }) {
  return (
    <ul className="st-plans">
      {(["free", "pro"] as const).map((key) => {
        const o = t.offers[key];
        const most = key === "pro";
        return (
          <li key={key} className={most ? "is-most" : undefined}>
            {most && <span className="st-plan-tag">{t.early}</span>}
            <h3>{o.name}</h3>
            <p className="st-plan-price">{o.price}<span className="h-quiet h-xs"> {o.per}</span></p>
            {o.note && <p className="h-quiet h-xs st-plan-note">{o.note}</p>}
            <p className="h-quiet">{o.who}</p>
            <ul className="st-plan-facts">
              {o.points.map((x) => <li key={x}><Check size={16} strokeWidth={2.6} aria-hidden />{x}</li>)}
            </ul>
            <ArrivalLink href="/login" className={most ? "h-btn" : "h-btn h-btn-ghost"}>{o.cta}</ArrivalLink>
          </li>
        );
      })}
    </ul>
  );
}
