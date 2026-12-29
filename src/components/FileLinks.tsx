import { Paperclip } from "lucide-react";
import { isRaster } from "@/core/files";

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);

/**
 * Files that hang on something (a desk item, a project, an object). A picture is shown by its small preview and links to
 * its download; anything else is a named link. Only raster pictures are previewed: the download route sends
 * every file as an attachment and never as a page, and an `<img>` runs nothing, whatever the bytes are.
 */
export function FileLinks({ files, className = "" }: { files: { id: string; name: string; mime: string; size: number }[]; className?: string }) {
  if (files.length === 0) return null;
  const pictures = files.filter((f) => isRaster(f.mime));
  const others = files.filter((f) => !isRaster(f.mime));
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {pictures.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pictures.map((f) => (
            <a key={f.id} href={`/api/files/${f.id}`} title={f.name} className="block overflow-hidden rounded-lg border border-line hover:border-mute">
              {/* eslint-disable-next-line @next/next/no-img-element -- a stored file behind the session, not a static asset */}
              <img src={`/api/files/${f.id}/thumb`} alt={f.name} loading="lazy" decoding="async" className="max-h-48 max-w-full object-contain" />
            </a>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {others.map((f) => (
            <li key={f.id} className="flex min-w-0 items-center gap-1.5">
              <Paperclip size={13} className="shrink-0 text-mute" aria-hidden />
              <a href={`/api/files/${f.id}`} className="min-w-0 truncate underline underline-offset-4 hover:text-accent">{f.name}</a>
              <span className="shrink-0 text-xs text-mute">{size(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
