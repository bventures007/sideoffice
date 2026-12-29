import QRCode from "qrcode";
import { GET_APP_PATH, storeLinks } from "@/core/mobile-apps";
import { appUrl } from "@/core/channels";
import { FEEDBACK } from "@/core/ops";
import type { Dict } from "@/i18n";

/** What the feedback form needs, for a page that shows it. */
export const feedbackProps = (t: Dict) => ({ t: { ...t.feedback, close: t.common.close, voice: t.voice }, maxLength: FEEDBACK.maxLength });

/** The code to scan at a desk: `/api/get-app`, which picks the phone's own store. */
export const appCode = () => QRCode.toString(`${appUrl()}${GET_APP_PATH}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" });

/**
 * The way to the phone app: a button per store and a QR code to scan at a desk (`storeLinks`). Store names are
 * written, not drawn: no store's artwork is copied here.
 */
export async function MobileApps({ t }: { t: Dict }) {
  const links = storeLinks();
  const m = t.mobileApp;
  return (
    <div className="flex items-center gap-4">
      <div className="h-20 w-20 shrink-0 rounded-md bg-white p-1.5" aria-label={m.scan} role="img" dangerouslySetInnerHTML={{ __html: await appCode() }} />
      <div className="flex min-w-0 flex-col gap-2">
        <a className="btn justify-center" href={links.ios} target="_blank" rel="noreferrer">{m.ios}</a>
        {links.android && <a className="btn justify-center" href={links.android} target="_blank" rel="noreferrer">{m.android}</a>}
        <span className="text-xs text-mute">{m.scan}</span>
      </div>
    </div>
  );
}

/** The stores in one line of text, for the public pages. */
export function StoreLine({ t, className }: { t: Dict; className?: string }) {
  const links = storeLinks();
  const m = t.mobileApp;
  return (
    <>
      <a className={className} href={links.ios} target="_blank" rel="noreferrer">{m.ios}</a>
      {links.android && <>{" · "}<a className={className} href={links.android} target="_blank" rel="noreferrer">{m.android}</a></>}
    </>
  );
}
