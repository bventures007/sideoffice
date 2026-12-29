import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { CopyText } from "@/components/CopyText";
import { Group, Row, Status, Tag } from "@/components/List";
import { NewDialog } from "@/components/NewDialog";
import { Empty, Page } from "@/components/ui";
import { coachOf, coachSeats } from "@/core/ops";
import { getI18n } from "@/i18n";
import { intlLocale } from "@/i18n/locales";
import { origin } from "@/lib/origin";
import { getUser } from "@/lib/session";
import { coachClient, coachClientDrop, coachEnter } from "../actions";

/**
 * A coach's companies (rule 41): those being prepared, with the link that takes one over, and those taken over, which
 * the coach opens to read and to spar in. Only a coach the operator added sees it; to anyone else the address does not exist.
 */
export default async function CoachPage() {
  const user = await getUser();
  if (!user || !(await coachOf(user))) notFound();
  const { locale, t } = await getI18n();
  const x = t.coach;
  const [seats, base] = await Promise.all([coachSeats(user.id), origin()]);
  const when = (d: Date | string) => new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
  const preparing = seats.filter((s) => s.status === "preparing");
  const active = seats.filter((s) => s.status === "active");
  const open = (seat: string) => (
    <form action={coachEnter}><input type="hidden" name="seat" value={seat} /><button className="btn-primary">{x.open}</button></form>
  );
  const next = (s: (typeof seats)[number]) => (s.nextSparring ? `${x.next}: ${when(s.nextSparring.at)}` : x.noNext);

  return (
    <Page
      title={x.title}
      hint={x.hint}
      action={
        <NewDialog label={x.new} close={t.common.close}>
          <p className="text-sm text-mute">{x.nHint}</p>
          <ActionForm action={coachClient} success={x.added} reset className="mt-3 flex flex-col gap-3 text-sm">
            <label className="flex flex-col gap-1">{x.fCompany}<input name="company" required maxLength={80} className="field" /></label>
            <label className="flex flex-col gap-1">{x.fEmail}<input name="email" type="email" required className="field" /></label>
            <label className="flex flex-col gap-1">{x.fLocale}
              <select name="locale" defaultValue={locale} className="field">
                {Object.entries(x.locales).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <div><button className="btn-primary">{x.add}</button></div>
          </ActionForm>
        </NewDialog>
      }
    >
      {seats.length === 0 ? <Empty>{x.empty}</Empty> : (
        <div className="flex flex-col gap-8">
          <Status>{[`${active.length} ${x.status.active}`, `${preparing.length} ${x.status.preparing}`].join(" · ")}</Status>
          {preparing.length > 0 && (
            <Group title={x.status.preparing}>
              {preparing.map((s) => (
                <Row key={s.id} title={s.company} sub={`${s.inviteEmail} · ${next(s)}`} right={s.expired ? <Tag tone="quiet">{x.expired}</Tag> : <Tag tone="quiet">{x.status.preparing}</Tag>}>
                  <div className="flex flex-col gap-4 text-sm">
                    {s.expired ? <p className="text-warn">{x.expired}</p> : (
                      <div>
                        <h3 className="text-xs text-mute">{x.link}</h3>
                        <p className="mt-1 text-mute">{x.linkHint(s.inviteEmail)}</p>
                        <p className="mt-2 break-all font-mono text-xs">{`${base}/join/${s.code}`}</p>
                        <div className="mt-2"><CopyText value={`${base}/join/${s.code}`} copy={t.common.copy} copied={x.copied} /></div>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      {open(s.id)}
                      <ActionForm action={coachClientDrop} success={x.removed}>
                        <input type="hidden" name="seat" value={s.id} />
                        <button className="btn">{x.remove}</button>
                      </ActionForm>
                    </div>
                    <p className="text-xs text-mute">{x.removeHint}</p>
                  </div>
                </Row>
              ))}
            </Group>
          )}
          {active.length > 0 && (
            <Group title={x.status.active}>
              {active.map((s) => (
                <Row key={s.id} title={s.company} sub={next(s)} right={<Tag tone="strong">{x.status.active}</Tag>}>
                  <div className="flex flex-col gap-3 text-sm">
                    <p className="text-mute">{x.keeps}: {s.areas.map((a) => t.accessScope.areas[a] ?? a).join(", ")}</p>
                    <div>{open(s.id)}</div>
                  </div>
                </Row>
              ))}
            </Group>
          )}
        </div>
      )}
    </Page>
  );
}
