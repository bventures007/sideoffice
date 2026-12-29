import { redirect } from "next/navigation";
import { checkoutFinish } from "@/core/ops";
import { requireActive } from "@/lib/session";

/** Where the payment page sends the person back to. Pro is on already, or the payment is still being confirmed. */
export async function GET(req: Request) {
  const { user } = await requireActive();
  const id = new URL(req.url).searchParams.get("session_id") ?? "";
  let on = false;
  try {
    if (/^cs_[A-Za-z0-9_]+$/.test(id)) on = await checkoutFinish(user.id, id);
  } catch (e) {
    console.error("billing return", e); // the provider's own call still switches Pro on
  }
  redirect(`/settings?paid=${on ? "yes" : "soon"}`);
}
