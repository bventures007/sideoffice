/**
 * Where the phone app can be had: the one place for both stores' addresses, read by the website, the app and the QR
 * code. No setting on the server. A store whose page is not public yet is never linked, since the visitor would land
 * on "not found". TestFlight is for the operator's own tests (`mobile/README.md`) and is never offered to anyone here.
 */
export type StoreLinks = { ios: string; android: string | null };

/** The App Store id, also for Safari's own banner on the iPhone; the same as `ascAppId` in `mobile/eas.json`. */
export const APP_STORE_ID = "6843341892";
/** Names no country: Apple opens the visitor's own store. */
export const APP_STORE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`;
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.bventures.cofounder";
/** Set to true once `PLAY_STORE_URL` opens for everyone (2026-12-25: 404, only Google Play's internal test has the app). */
const PLAY_STORE_PUBLIC: boolean = false;

export const storeLinks = (): StoreLinks => ({ ios: APP_STORE_URL, android: PLAY_STORE_PUBLIC ? PLAY_STORE_URL : null });

/**
 * The one address a QR code carries: it sends an iPhone to the App Store, an Android phone to Google Play and
 * anything else to `APP_INFO_PATH`, the part about the app on "How it works".
 */
export const GET_APP_PATH = "/api/get-app";
export const APP_INFO_PATH = "/how-it-works#app";

export function storeFor(userAgent: string, l: StoreLinks): string | null {
  // A phone whose store does not have the app yet goes to the part about the app, not to a store it cannot use.
  if (/iPhone|iPad|iPod/i.test(userAgent)) return l.ios;
  if (/Android/i.test(userAgent)) return l.android;
  return null;
}
