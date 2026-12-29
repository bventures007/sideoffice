import { journalVerify, mailVerify, rawVerify, stateCheck } from "@/core/ops";
import type { LensFinding } from "@/components/JournalLens";
import type { getI18n } from "@/i18n";

type Lens = Awaited<ReturnType<typeof getI18n>>["t"]["lens"];

/**
 * What the frame of a journal view checks when asked: the journal's own chain first, then what that view shows
 * against its seals (the mail archive against its batches and originals, records against the journal, deliveries
 * against their checksums). Reads only; the same functions "Check that nothing was changed" uses in the journal.
 */
export async function lensCheck(view: "mail" | "books" | "sources", workspaceId: string, x: Lens): Promise<{ findings: LensFinding[]; stateMatches: boolean }> {
  const [chain, mail, state, raw] = await Promise.all([
    journalVerify(workspaceId),
    view === "mail" ? mailVerify(workspaceId) : null,
    view !== "mail" ? stateCheck(workspaceId) : null,
    view === "sources" ? rawVerify(workspaceId) : null,
  ]);
  const findings: LensFinding[] = [{ ok: chain.intact, text: chain.intact ? x.chainOk(chain.entries) : x.chainBad(chain.brokenAt ?? 0) }];
  if (mail) findings.push({ ok: mail.intact, text: mail.intact ? x.mailOk(mail.messages, mail.originalsChecked) : x.mailBad(mail.broken.length) });
  if (raw) findings.push({ ok: raw.intact, text: raw.intact ? x.rawOk(raw.checked) : x.rawBad(raw.changedCount) });
  if (state) findings.push({ ok: state.matches, text: state.matches ? x.stateOk(state.objects) : x.stateBad(state.differing.length + state.extra.length) });
  return { findings, stateMatches: state?.matches ?? true };
}
