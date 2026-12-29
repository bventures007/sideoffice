import { Fragment } from "react";

/** The words of a consent: bold and links as in markdown. The texts are ours (`src/i18n/legal.ts`), so a link may lead inside the site; it opens beside the form. */
function words(text: string) {
  return [...text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|([^*[]+|[*[])/g)].map((m, i) =>
    m[1] ? <strong key={i} className="font-semibold">{words(m[1])}</strong>
    : m[2] ? <a key={i} href={m[3]} target="_blank" rel="noopener" className="underline underline-offset-2">{m[2]}</a>
    : <Fragment key={i}>{m[0]}</Fragment>);
}

/** A consent the person has to give: never ticked beforehand, and the form does not go off without it. */
export function Consent({ text, name = "agreed", checked, onChange }: { text: string; name?: string; checked?: boolean; onChange?: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-left text-sm">
      <input type="checkbox" name={name} required className="mt-1 shrink-0 accent-[var(--accent)]" {...(onChange ? { checked, onChange: (e) => onChange(e.target.checked) } : {})} />
      <span className="min-w-0">{words(text)}</span>
    </label>
  );
}
