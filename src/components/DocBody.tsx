import type { DocSectionView, DocView } from "@/docs";

export type DocLabels = { short: string; detail: string; detailHint: string; tools: string; reads: string; changes: string };
type Labels = DocLabels;

function Section({ s }: { s: DocSectionView }) {
  return (
    <section className="mt-6">
      <h3 className="font-medium">{s.title}</h3>
      {s.text.map((p) => <p key={p} className="mt-2 leading-relaxed">{p}</p>)}
      {s.steps.length > 0 && <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 leading-relaxed">{s.steps.map((p) => <li key={p}>{p}</li>)}</ol>}
      {s.bullets.length > 0 && <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 leading-relaxed">{s.bullets.map((p) => <li key={p}>{p}</li>)}</ul>}
    </section>
  );
}

/**
 * One documentation page: the short part open, the detailed part behind one click (open on the public page).
 * Uses no colour tokens, only the surrounding text colour, so it reads the same in the app's theme and in the
 * landing page's palette.
 */
export function DocBody({ doc, labels, open = false }: { doc: DocView; labels: Labels; open?: boolean }) {
  return (
    <div className="text-sm">
      <p className="text-base leading-relaxed">{doc.lead}</p>
      {doc.short.length > 0 && <p className="mt-8 text-xs uppercase tracking-wider opacity-60">{labels.short}</p>}
      {doc.short.map((s) => <Section key={s.title} s={s} />)}
      {(doc.detail.length > 0 || doc.tools.length > 0) && (
        <details open={open} className="mt-10 border-t border-current/15 pt-6">
          <summary className="cursor-pointer">
            <span className="text-xs uppercase tracking-wider opacity-60">{labels.detail}</span>
            <span className="ml-2 opacity-60">{labels.detailHint}</span>
          </summary>
          {doc.detail.map((s) => <Section key={s.title} s={s} />)}
          {doc.tools.length > 0 && (
            <section className="mt-6">
              <h3 className="font-medium">{labels.tools}</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {doc.tools.map((tool) => (
                  <li key={tool.name}>
                    <code className="font-mono text-[13px]">{tool.name}</code> <span className="text-xs opacity-60">{tool.readOnly ? labels.reads : labels.changes}</span>
                    <span className="block leading-relaxed opacity-75">{tool.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </details>
      )}
    </div>
  );
}
