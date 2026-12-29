import { selfHost } from "@/core/self-host";
import { appUrl } from "@/core/channels";
import { APP_INFO_PATH, storeFor, storeLinks } from "@/core/mobile-apps";

/** The address behind the QR codes: the right store for the phone that opens it, else the part about the app on "How it works". */
export function GET(req: Request) {
  // The app cannot sign in to a self-hosted server yet (rule 44), so none leads there.
  if (selfHost()) return new Response("Not found", { status: 404 });
  // `appUrl`, not the request's own address: behind the host's proxy that one is localhost.
  const to = storeFor(req.headers.get("user-agent") ?? "", storeLinks()) ?? `${appUrl()}${APP_INFO_PATH}`;
  return Response.redirect(to, 302);
}
