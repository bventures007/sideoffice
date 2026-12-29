import { oauthRevoke, supportTokenRevoke } from "@/core/ops";
import { json, oauthFailure, preflight } from "@/lib/oauth";

/** An application gives its access back (RFC 7009). Always 200: whether the token existed is nobody's business. */
export async function POST(req: Request) {
  try {
    const token = new URLSearchParams(await req.text()).get("token")?.trim();
    if (token && !(await supportTokenRevoke(token))) await oauthRevoke(token);
    return json({});
  } catch (e) {
    return oauthFailure(e);
  }
}
export { preflight as OPTIONS };
