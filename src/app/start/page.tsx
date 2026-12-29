import { redirect } from "next/navigation";

/** The first day now happens on the Desk; this address stays for old links. */
export default function StartPage() {
  redirect("/desk");
}
