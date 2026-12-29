import type { ProReason } from "@/core/plans";

/**
 * Opens the window for Pro (`ProDialog`) with what led to it. False where there is none (the company has Pro, or it is
 * not this person's to take), and during a trial for a limit: Pro's own limits hold then, so Pro would change nothing.
 */
export function openPro(reason: ProReason): boolean {
  const dialog = document.querySelector<HTMLElement>("dialog[data-pro]");
  if (!dialog || (dialog.dataset.pro === "trial" && reason !== "trial" && reason !== "settings")) return false;
  window.dispatchEvent(new CustomEvent("pro", { detail: reason }));
  return true;
}
