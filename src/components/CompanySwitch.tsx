import { Building2, Check, Plus } from "lucide-react";
import { companyEnter, companyNew } from "@/app/(app)/actions";
import { ActionForm } from "./ActionForm";
import { NewDialog } from "./NewDialog";
import { ProButton } from "./Pro";
import { ProBadge } from "./ProBadge";

export type CompanySwitchData = {
  /** The person's own company first (id ""), then the further ones they opened. */
  list: { id: string; name: string }[];
  /** The one they are in; null while they look at a sandbox or another company. */
  at: string | null;
  /** Another one comes with Pro only: the button opens that window instead of the form. */
  pro?: boolean;
  t: { switch: string; new: string; hint: string; name: string; email: string; emailHint: string; add: string; close: string };
};

/** The person's companies, one click each, and the way to a new one (rule 43): behind the company's name at the top of the sidebar, and at the foot of a first day. */
export function CompanySwitch({ list, at, pro, t }: CompanySwitchData) {
  const row = "flex min-h-9 w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm text-ink transition hover:bg-bg";
  return (
    <div>
      {list.length > 1 && (
        <form action={companyEnter}>
          {list.map((c) => (
            <button key={c.id} name="company" value={c.id} aria-current={c.id === at ? "true" : undefined} className={row}>
              <Building2 size={16} className="shrink-0" /> <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {c.id === at && <Check size={14} className="shrink-0 text-accent" aria-hidden />}
            </button>
          ))}
        </form>
      )}
      {pro ? <ProButton reason="companies" className={row}><Plus size={16} className="shrink-0" /> <span className="flex-1">{t.new}</span> <ProBadge /></ProButton> : <NewDialog label={t.new} close={t.close} trigger={{ content: <><Plus size={16} className="shrink-0" /> {t.new}</>, className: row }}>
        <p className="text-sm text-mute">{t.hint}</p>
        <ActionForm action={companyNew} className="mt-3 flex flex-col gap-3 text-sm">
          <label className="flex flex-col gap-1">{t.name}<input name="name" required maxLength={80} autoComplete="off" className="field" /></label>
          <label className="flex flex-col gap-1">{t.email}<input name="email" type="email" autoComplete="off" className="field" /><span className="text-xs text-mute">{t.emailHint}</span></label>
          <div><button className="btn-primary">{t.add}</button></div>
        </ActionForm>
      </NewDialog>}
    </div>
  );
}
