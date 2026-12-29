import Link from "next/link";
import { FileText, Sheet } from "lucide-react";

/** Documents that hang on something (a desk item, a project): each a link to read and change it on the page Documents. */
export function DocumentLinks({ documents, className = "" }: { documents: { id: string; title: string; kind: string }[]; className?: string }) {
  if (documents.length === 0) return null;
  return (
    <ul className={`flex flex-col gap-1 text-sm ${className}`}>
      {documents.map((d) => {
        const Icon = d.kind === "table" ? Sheet : FileText;
        return (
          <li key={d.id} className="flex min-w-0 items-center gap-1.5">
            <Icon size={13} className="shrink-0 text-mute" aria-hidden />
            <Link href={`/documents?d=${d.id}`} className="min-w-0 truncate underline underline-offset-4 hover:text-accent">{d.title}</Link>
          </li>
        );
      })}
    </ul>
  );
}
