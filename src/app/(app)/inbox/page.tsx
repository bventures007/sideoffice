import { redirect } from "next/navigation";

/** The inbox became part of the desk; old links (a WhatsApp message, a question in a chat) still arrive. */
export default function InboxPage() {
  redirect("/desk");
}
