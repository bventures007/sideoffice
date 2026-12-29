import Link from "next/link";
import QRCode from "qrcode";
import { Mail, MessageCircle } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { CopyField } from "@/components/CopyField";
import { LiveRefresh } from "@/components/LiveRefresh";
import { ProButton } from "@/components/Pro";
import { ProBadge } from "@/components/ProBadge";
import { proHere } from "@/lib/pro";
import { SettingsTabs } from "@/components/SettingsTabs";
import { Tabs } from "@/components/Tabs";
import { format, Page } from "@/components/ui";
import { channelsOf, linkUrl, whatsappConfigured } from "@/core/channels";
import { googleConfigured, inboundConfigured, inboxAddress, mailboxesOf, outboundConfigured } from "@/core/mail";
import { mailImportStatus, planHasRoom, planUsage } from "@/core/ops";
import { getI18n } from "@/i18n";
import { requireWorkspace } from "@/lib/session";
import { MailArchive } from "../sources/MailArchive";
import { MailRoutes } from "./MailRoutes";
import { connectWhatsApp, disconnectChannel, disconnectMailbox } from "../actions";

/**
 * How the founder and the co-founder reach each other outside the app: WhatsApp on the phone, and the
 * co-founder's own email (forwarding to it, or a mailbox it reads and writes from). Every other mailbox is a source.
 */
export default async function ChannelsPage({ searchParams }: { searchParams: Promise<{ mail?: string }> }) {
  const { workspace, user } = await requireWorkspace();
  const { locale, t } = await getI18n();
  const f = format(locale, t);
  const x = t.connect;
  const [inbox, boxes, archives] = await Promise.all([inboundConfigured() ? inboxAddress(workspace.id) : null, mailboxesOf(workspace.id), mailImportStatus(workspace.id)]);
  const own = boxes.find((b) => b.sends) ?? null;
  const ownArchive = own ? (archives.find((a) => a.mailboxId === own.id) ?? null) : null;
  const result = (await searchParams).mail;
  const failed = result === "failed";
  // Whether another mailbox fits, said before the sign-in at Google.
  const room = planHasRoom(await planUsage(workspace.id), "mailboxes");
  const can = room ? null : await proHere();
  // On trial Pro's own room is full: there is nothing more to offer.
  const offer = can && !can.trialUntil;
  const pro = offer && <ProButton reason="mailboxes">{x.mail.googleConnect} <ProBadge /></ProButton>;
  const waOn = whatsappConfigured();
  const mine = (await channelsOf(workspace.id)).find((c) => c.kind === "whatsapp" && c.userId === user.id);
  const wa = mine?.linkedAt ? mine : null;
  const pending = mine && !mine.linkedAt && mine.linkCode && mine.codeExpiresAt && mine.codeExpiresAt > new Date() ? mine : null;
  const link = pending ? linkUrl(pending.linkCode!, locale) : null;
  // Our own QR code as inline SVG; black on white regardless of theme so every camera reads it.
  const qr = link ? await QRCode.toString(link, { type: "svg", margin: 0 }) : null;

  return (
    <Page title={t.nav.channels} hint={x.reachHint} read above={<SettingsTabs at="/channels" t={t} />}>
      {/* 3. How the two reach each other: WhatsApp, and the co-founder's own email. */}
      <section id="whatsapp" className="card scroll-mt-6 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-md">
            <h3 className="flex items-center gap-2 font-medium"><MessageCircle size={16} /> {x.wa.title}</h3>
            <p className="mt-1 text-mute">{x.wa.intro}</p>
          </div>
          {!waOn ? (
            <p className="text-mute">{x.wa.off}</p>
          ) : wa?.linkedAt ? (
            <ActionForm action={disconnectChannel} success={t.common.removed} className="flex items-center gap-3">
              <input type="hidden" name="id" value={wa.id} />
              <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> {x.wa.connected(wa.address ?? "")}</span>
              <button className="btn px-2 py-1 text-xs">{x.wa.disconnect}</button>
            </ActionForm>
          ) : (
            !pending && <ActionForm action={connectWhatsApp}><button className="btn-primary">{x.wa.start}</button></ActionForm>
          )}
        </div>
        {waOn && pending && qr && (
          <div className="mt-5 flex flex-wrap items-center gap-6 border-t border-line pt-5">
            <div role="img" aria-label={x.wa.qrAlt} className="h-40 w-40 shrink-0 rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="flex min-w-56 flex-1 flex-col gap-3">
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-mute">
                <li>{x.wa.step1}</li>
                <li>{x.wa.step2}</li>
              </ol>
              <div className="flex flex-wrap items-center gap-3">
                <a href={link!} target="_blank" rel="noreferrer" className="btn-primary">{x.wa.open}</a>
                <ActionForm action={connectWhatsApp}><button className="btn">{x.wa.again}</button></ActionForm>
              </div>
              <p className="text-xs text-mute">{x.wa.valid} <code className="font-mono">{pending.linkCode}</code></p>
            </div>
          </div>
        )}
      </section>

      {/* The co-founder's own mailbox: a step of its own, with what connecting means before the jump to Google. */}
      <section id="mail" className="card mt-4 flex scroll-mt-6 flex-col gap-4 text-sm">
        <div className="max-w-xl">
          <h3 className="flex items-center gap-2 font-medium"><Mail size={16} /> {x.mail.own.name}</h3>
          <p className="mt-1 text-mute">{x.mail.own.can}</p>
        </div>
        {failed && <p role="alert" className="text-danger">{x.mail.failed}</p>}
        {result === "limit" && !room && <p role="alert" className="text-danger">{offer ? t.pro.limit : t.pro.limitPro}</p>}
        {result === "other" && <p role="alert" className="text-danger">{t.sources.mail.reconnectOther}</p>}
        {result === "reconnected" && <p role="status" className="text-ok">{t.sources.mail.reconnected}</p>}
        {own && (
          <div>
            <div className="flex items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              <span className="flex-1"><span className="text-mute">{x.mail.connected}: </span><span className="font-medium">{own.email}</span></span>
              {googleConfigured() && ownArchive?.state !== "reconnect" && <a href={`/api/google/connect?again=${own.id}`} className="text-xs text-mute hover:text-ink">{t.sources.mail.reconnect}</a>}
              <ActionForm action={disconnectMailbox} success={t.common.removed}>
                <input type="hidden" name="id" value={own.id} />
                <input type="hidden" name="back" value="channels" />
                <button className="cursor-pointer text-xs text-mute hover:text-ink">{x.mail.disconnect}</button>
              </ActionForm>
            </div>
            <MailArchive mailboxId={own.id} status={ownArchive} x={t.sources.mail.archive} f={f} locale={locale} reconnect={googleConfigured() ? <a href={`/api/google/connect?again=${own.id}`} className="btn-primary">{t.sources.mail.reconnect}</a> : undefined} />
            {ownArchive && (((ownArchive.state === "running" || ownArchive.state === "waiting") && !ownArchive.complete) || ownArchive.attachments.read + ownArchive.attachments.failed < ownArchive.attachments.messages) && <LiveRefresh seconds={20} />}
          </div>
        )}
        {own ? (
          <details>
            <summary className="cursor-pointer text-mute hover:text-ink">{x.mail.replaceOpen}</summary>
            <div className="mt-3 flex flex-col gap-3">
              <p className="text-xs text-mute">{x.mail.replace}</p>
              {googleConfigured() && <div>{pro || <a href="/api/google/connect" className="btn">{x.mail.googleConnect}</a>}</div>}
            </div>
          </details>
        ) : (
          <>
            <ol className="flex list-decimal flex-col gap-3 pl-5">{x.mail.own.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            <div className="rounded-lg border border-line bg-bg p-4">
              <p className="font-medium">{x.mail.own.before.title}</p>
              <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-mute">
                <li>{x.mail.own.before.read}</li>
                <li>{x.mail.own.before.nothing}</li>
                <li>{x.mail.own.before.send}</li>
              </ul>
              <p className="mt-3 text-xs text-mute">{x.mail.own.before.unverified}</p>
            </div>
            <div>{googleConfigured() ? pro || <a href="/api/google/connect" className="btn-primary">{x.mail.googleConnect}</a> : <p className="text-mute">{x.mail.googleOff}</p>}</div>
          </>
        )}
        <p className="text-xs text-mute">{x.mail.own.note} <Link href="/sources" className="underline underline-offset-4 hover:text-ink">{t.nav.sources}</Link></p>
      </section>

      {/* Forwarding: a door of its own, apart from the mailbox, never side by side with it. */}
      <section id="forward" className="card mt-4 flex scroll-mt-6 flex-col gap-4 text-sm">
        <div className="max-w-xl">
          <h3 className="font-medium">{x.mail.forward.name}</h3>
          <p className="mt-1 text-mute">{x.mail.forward.alone} {outboundConfigured() ? x.mail.forward.canSend : x.mail.forward.can}</p>
        </div>
        {inbox ? (
          <details open={!own}>
            <summary className="cursor-pointer text-mute hover:text-ink">{x.mail.forward.how}</summary>
            <ol className="mt-3 flex list-decimal flex-col gap-3 pl-5">
              <li>{x.mail.forward.steps[0]}<div className="mt-2 max-w-xl"><CopyField value={inbox} label={x.mail.forward.address} copy={t.common.copy} /></div></li>
              <li>{x.mail.forward.steps[1]}</li>
              <li>
                {x.mail.forward.steps[2]}
                <div className="mt-3">
                  <Tabs small tabs={x.mail.forward.auto.map((a) => ({ label: a.name }))} panels={x.mail.forward.auto.map((a) => <ol key={a.name} className="flex list-[lower-alpha] flex-col gap-2 pl-5 text-mute">{a.steps.map((step) => <li key={step}>{step}</li>)}</ol>)} />
                </div>
              </li>
            </ol>
          </details>
        ) : (
          <p className="text-mute">{x.mail.forwardOff}</p>
        )}
      </section>

      {/* Mail distribution: only for the mailbox the co-founder sends from, once there is one. */}
      {own && <MailRoutes workspaceId={workspace.id} t={t} when={f.when} />}

      <p className="mt-10 text-sm text-mute">
        {x.sourcesMoved} <Link href="/sources" className="underline underline-offset-4 hover:text-ink">{t.nav.sources}</Link>
      </p>

    </Page>
  );
}
