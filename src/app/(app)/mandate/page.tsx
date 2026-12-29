import { redirect } from "next/navigation";

/** The plan has a page of its own; this address stays for old links. */
export default function MandatePage() {
  redirect("/plan");
}
