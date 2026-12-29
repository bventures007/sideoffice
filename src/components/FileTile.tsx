"use client";

import { File, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo } from "lucide-react";
import { useState } from "react";

/** The symbol of a file that has no preview, by its type. */
function TypeIcon({ mime, name }: { mime: string; name: string }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const Icon = mime.startsWith("image/") ? FileImage
    : mime.startsWith("audio/") ? FileAudio
    : mime.startsWith("video/") ? FileVideo
    : /csv|spreadsheet|excel/.test(mime) || ["csv", "xlsx", "xls", "ods"].includes(ext) ? FileSpreadsheet
    : /zip|compressed|tar|gzip/.test(mime) ? FileArchive
    : mime.startsWith("text/") || /pdf|word|document|markdown|json/.test(mime) ? FileText
    : File;
  return (
    <span className="flex flex-col items-center gap-1 text-mute">
      <Icon size={36} strokeWidth={1.25} aria-hidden />
      {ext && ext !== name.toLowerCase() && <span className="font-mono text-xs uppercase">{ext}</span>}
    </span>
  );
}

/**
 * A file as a tile: a picture shows its small preview (`/api/files/<id>/thumb`), loaded only once the tile comes
 * near the screen, and any other file, or a picture whose preview cannot be made, the symbol of its type.
 * A click downloads the file.
 */
export function FileTile({ id, name, mime, preview }: { id: string; name: string; mime: string; preview: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <a href={`/api/files/${id}`} title={name} className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-line bg-panel hover:border-mute">
      {preview && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored file behind the session, not a static asset
        <img src={`/api/files/${id}/thumb`} alt={name} loading="lazy" decoding="async" width={240} height={240} onError={() => setFailed(true)} className="h-full w-full object-contain" />
      ) : (
        <TypeIcon mime={mime} name={name} />
      )}
    </a>
  );
}
