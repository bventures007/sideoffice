/**
 * Shown at once while a page of the app is worked out on the server, so a click in the navigation answers
 * right away instead of leaving the page before it standing until the next one is ready. No words: only the
 * shape of a page (a header, a few rows), in the theme's tokens.
 */
import { Frame } from "@/components/ui";

export default function Loading() {
  return (
    <Frame><div aria-busy className="animate-pulse">
      <div className="h-6 w-48 rounded-md bg-line" />
      <div className="mt-2 h-4 w-72 max-w-full rounded-md bg-line/60" />
      <div className="mt-8 space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-14 rounded-xl border border-line bg-panel" />
        ))}
      </div>
    </div></Frame>
  );
}
