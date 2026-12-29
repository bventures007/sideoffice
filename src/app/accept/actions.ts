"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/(app)/actions";
import { companyOffer, termsAccept } from "@/core/ops";
import { attributionOf } from "@/core/attribution";
import { STORY_PARAM, storyOf } from "@/core/story";
import { getLocale } from "@/i18n";
import { legal } from "@/i18n/legal";
import { requestLocale } from "@/i18n";
import { safeNext } from "@/lib/next";
import { getUser } from "@/lib/session";

/** The person agrees to the terms; their account is made with it if they have none. Rule 39: a contract is the human's to make. */
export async function acceptTerms(form: FormData): Promise<ActionResult> {
  const user = await getUser();
  if (!user) redirect("/login");
  if (form.get("agreed") !== "on") return { error: legal(await getLocale()).consent.missing };
  const offer = await companyOffer(user);
  if (offer && !offer.adds) redirect("/join/mine");
  const story = storyOf(String(form.get(STORY_PARAM) ?? ""));
  await termsAccept(user, { locale: await requestLocale(), story, attribution: attributionOf((name) => form.get(name), story) });
  redirect(safeNext(form.get("next")) ?? "/desk");
}
