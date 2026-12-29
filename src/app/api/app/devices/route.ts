import { appDeviceForget, appDeviceRegister } from "@/core/ops";
import { appRoute, bodyOf, preflight, text } from "@/lib/app-api";

/**
 * The phone that wants to hear about new decisions (POST { token, platform }) or no longer (DELETE { token }, on
 * signing out). Always kept with the person's own company, whichever one the app looks at; it hears about
 * the further ones they hold as well (`phonesOf`).
 */
export const POST = appRoute(async ({ own, user }, req) => {
  const b = await bodyOf(req);
  return appDeviceRegister(own, user.id, { token: text(b.token, 300), platform: text(b.platform, 20) });
}, { write: true });

export const DELETE = appRoute(async ({ own }, req) => ({ removed: await appDeviceForget(own, text((await bodyOf(req)).token, 300)) }), { write: true });

export const OPTIONS = preflight;
